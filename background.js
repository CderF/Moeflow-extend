/**
 * Background Service Worker (Manifest V3)
 * Handles background statistics sync, message handling, and token management.
 */

import { AuthError, AUTH_COOKIE_NAME, getAuthToken, checkConnection, getUserInfo, getUserProjects, getUserProjectsFirstPage, getTeamProjects, calculateWorkStats, getPlantationTeamMemberRole, normalizeTeamRole, getSingleProjectDetail, isPlantationProject, getProjectMembers, TEAM_PLANTATION_ID, buildFeishuRowsFromProjects, extractMangaName } from "./utils/moetranApi.js";
import { saveFeishuConfig, getFeishuConfig, getOrCreateFeishuSyncContext, batchUpsertMangasToFeishu } from "./utils/feishuSync.js";
import { parseProjectUrl, resolveProjectId } from "./utils/moetranApi.js";

async function injectContentScriptToAllTabs() {
  try {
    const tabs = await chrome.tabs.query({ url: ["https://moetran.com/*", "https://*.moetran.com/*"] });
    for (const tab of tabs) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ["content.js"]
        });
      } catch (e) {
        console.warn(`[Background] Failed to inject content.js into tab ${tab.id}:`, e);
      }
    }
  } catch (err) {
    console.warn("[Background] Tab query for auto-injection error:", err);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  console.log("[种植园尨译助手] Background service worker initialized.");
  injectContentScriptToAllTabs();
  chrome.storage.local.remove("userToken"); // 旧版本缓存的 Token 副本
  clearAccountDataIfSignedOut();
});

chrome.runtime.onStartup.addListener(() => {
  injectContentScriptToAllTabs();
  clearAccountDataIfSignedOut();
});

const STATS_ALARM = "refreshStatsAlarm";
const STATS_ALARM_MINUTES = 30;
const AUTH_REJECTED_KEY = "authRejected"; // session storage: the current token was answered with 401

// Alarms may be lost on browser restarts, so check on every service worker start
async function ensureStatsAlarm() {
  const alarm = await chrome.alarms.get(STATS_ALARM);
  if (alarm?.periodInMinutes !== STATS_ALARM_MINUTES) {
    await chrome.alarms.create(STATS_ALARM, { periodInMinutes: STATS_ALARM_MINUTES });
  }
}
ensureStatsAlarm();

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== STATS_ALARM) return;
  const { [AUTH_REJECTED_KEY]: rejected } = await chrome.storage.session.get(AUTH_REJECTED_KEY);
  if (rejected || !(await getAuthToken())) return;
  await refreshUserStats();
});

/**
 * Forget everything that belongs to the signed-in Moetran account
 */
async function clearAccountData() {
  _teamProjCache = null;
  _teamProjCacheAt = 0;
  await chrome.storage.local.remove(["userProfile", "workStats", "lastSyncTime"]);
  await chrome.action.setBadgeText({ text: "" });
}

// 会话 Cookie 会随浏览器关闭而消失，此时收不到变化事件
async function clearAccountDataIfSignedOut() {
  if (!(await getAuthToken())) await clearAccountData();
}

// Follow sign-in, sign-out and account switches on moetran.com
chrome.cookies.onChanged.addListener(async ({ cookie, removed, cause }) => {
  if (cookie.name !== AUTH_COOKIE_NAME || cookie.domain.replace(/^\./, "") !== "moetran.com") return;
  if (removed && cause === "overwrite") return; // followed by an event for the new value
  await chrome.storage.session.remove(AUTH_REJECTED_KEY);
  await clearAccountData();
  if (!removed) await refreshUserStats();
});

let refreshRun = null; // { token, promise }

/**
 * Refresh stats & user info. Concurrent calls for the same token share one run.
 */
async function refreshUserStats() {
  const token = await getAuthToken();
  if (refreshRun && refreshRun.token === token) return refreshRun.promise;

  const run = { token, promise: runStatsRefresh(token) };
  refreshRun = run;
  try {
    return await run.promise;
  } finally {
    if (refreshRun === run) refreshRun = null;
  }
}

/**
 * Perform stats & user info refresh from Moetran API (Recent items)
 */
async function runStatsRefresh(token) {
  // The account changed while loading: drop these results and load the current account instead
  const isOutdated = async () => (await getAuthToken()) !== token;

  try {
    // 1. Fetch user info for username, avatar and official team role
    const userInfo = await getUserInfo();
    let profile = null;
    if (userInfo) {
      let officialTeamRole = "";
      try {
        officialTeamRole = await getPlantationTeamMemberRole(userInfo.id);
      } catch (e) {
        console.warn("[Background] Team member role fetch warning:", e);
      }

      profile = {
        name: userInfo.name || "尨译用户",
        email: userInfo.email || "",
        avatar: userInfo.avatar || "",
        teamRole: officialTeamRole ? normalizeTeamRole(officialTeamRole) : (userInfo.teamRole ? normalizeTeamRole(userInfo.teamRole) : "")
      };
    } else {
      const stored = await chrome.storage.local.get("userProfile");
      profile = stored.userProfile || null;
    }

    // 2. Fetch user participated project list (with pagination to fetch all items) and calculate statistics
    const projects = await getUserProjects(1, 100);
    const stats = calculateWorkStats(Array.isArray(projects) ? projects : []);

    if (await isOutdated()) return await refreshUserStats();

    if (projects.incomplete && (await chrome.storage.local.get("workStats")).workStats) {
      throw new Error("项目列表未能完整读取，已保留上次的数据");
    }
    await chrome.storage.session.remove(AUTH_REJECTED_KEY);

    if (profile) {
      if (!profile.teamRole) {
        profile.teamRole = normalizeTeamRole(stats.plantationRole);
      }
      await chrome.storage.local.set({ userProfile: profile });
    }
    await chrome.storage.local.set({ workStats: stats, lastSyncTime: Date.now() });

    // Update badge with plantation project count
    if (stats.plantationProjects > 0) {
      await chrome.action.setBadgeText({ text: String(stats.plantationProjects) });
      await chrome.action.setBadgeBackgroundColor({ color: "#2563EB" });
    } else {
      await chrome.action.setBadgeText({ text: "" });
    }

    return { success: true, stats, userProfile: profile };
  } catch (error) {
    if (await isOutdated()) return await refreshUserStats();
    if (error instanceof AuthError) {
      if (token) await chrome.storage.session.set({ [AUTH_REJECTED_KEY]: true });
      await clearAccountData();
      return { success: false, needLogin: true, error: error.message, stats: null, userProfile: null };
    }
    console.error("[Background] Failed to refresh stats:", error);
    const stored = await chrome.storage.local.get(["workStats", "userProfile"]);
    return { success: false, error: error.message, stats: stored.workStats || null, userProfile: stored.userProfile || null };
  }
}

// Serialize all Feishu sync runs to prevent concurrent empty-row collisions / duplicate inserts
let feishuSyncQueue = Promise.resolve();
function enqueueFeishuSync(task) {
  const run = feishuSyncQueue.then(task, task);
  feishuSyncQueue = run.catch(() => {});
  return run;
}

// 30-second in-memory cache for team projects list.
// Invalidated automatically when the service worker restarts or the TTL expires.
let _teamProjCache = null;
let _teamProjCacheAt = 0;
const TEAM_PROJ_TTL = 30_000;

async function getCachedTeamProjects(onProgress = null) {
  if (_teamProjCache && Date.now() - _teamProjCacheAt < TEAM_PROJ_TTL) {
    return _teamProjCache;
  }
  _teamProjCache = await getTeamProjects(TEAM_PLANTATION_ID, 1, 100, "", onProgress);
  _teamProjCacheAt = Date.now();
  return _teamProjCache;
}

/**
 * Fail fast when Feishu credentials are missing, before any expensive Moetran fetching
 */
async function assertFeishuConfigured() {
  const cfg = await getFeishuConfig();
  if (!cfg.appId || !cfg.appSecret) {
    throw new Error("未配置飞书 App ID 和 App Secret，请先在插件 Popup 的飞书配置中保存凭证");
  }
}

/**
 * Build Feishu rows from team projects, then enrich each row with the
 * creator (图源) & participants of its current-in-progress chapter project.
 * Member fetches run in parallel to minimise wall-clock time.
 */
async function buildRowsWithMembers(projects, onProgress = null) {
  const initialRows = buildFeishuRowsFromProjects(projects);
  const targetIds = [...new Set(initialRows.map(r => r.targetProjectId).filter(Boolean))];

  let finished = 0;
  onProgress?.(finished, targetIds.length);

  // Fetch all project members concurrently instead of serially
  const entries = await Promise.all(
    targetIds.map(async pid => {
      try {
        const members = await getProjectMembers(pid);
        return [pid, members];
      } catch (e) {
        console.warn(`[Background] Fetch members for project ${pid} failed:`, e);
        return [pid, null];
      } finally {
        onProgress?.(++finished, targetIds.length);
      }
    })
  );
  const membersMap = {};
  for (const [pid, members] of entries) {
    if (members) membersMap[pid] = members;
  }

  return buildFeishuRowsFromProjects(projects, membersMap);
}

/**
 * Batch-upsert rows into Feishu within one shared context.
 * Uses at most 2 HTTP requests (batch_update + batch_create) regardless of row count.
 */
async function upsertRowsToFeishu(rows, report = null) {
  report?.("table");
  const ctx = await getOrCreateFeishuSyncContext();
  report?.("write");
  return await batchUpsertMangasToFeishu(rows, ctx);
}

// State of the manual sync started from the popup. Kept in session storage so that a popup opened
// later can pick up the progress, or show a result that finished while it was closed.
const MANUAL_SYNC_KEY = "manualSync";
let manualSync = null; // only set while this service worker is running the sync

function saveManualSync(changes) {
  manualSync = { ...manualSync, ...changes, seq: manualSync.seq + 1 };
  return chrome.storage.session.set({ [MANUAL_SYNC_KEY]: manualSync });
}

/**
 * Run a manual sync and publish its progress and result.
 * `task` receives report(step, done, total) and returns { error } or the batch upsert result.
 */
async function runManualSync(kind, task) {
  if (manualSync) return { success: false, error: "已有同步正在进行" };
  manualSync = { id: Date.now(), seq: 0, kind, status: "running", step: "queued" };

  const report = (step, done = null, total = null) => { saveManualSync({ step, done, total }); };
  let response;
  let result = {};
  try {
    saveManualSync({});
    result = await enqueueFeishuSync(async () => {
      report("projects");
      await assertFeishuConfigured();
      return await task(report);
    });
  } catch (err) {
    console.error(`[Background] Manual sync (${kind}) to Feishu failed:`, err);
    result = { error: err.message };
  }

  const { successCount = 0, results = [] } = result;
  const error = result.error || result.firstErrorMsg || "";
  if (successCount > 0) {
    response = { success: true, syncedCount: successCount, totalCount: results.length, results };
  } else {
    response = { success: false, error: error || "同步失败，无法写入飞书表格", results };
  }

  try {
    await saveManualSync({
      status: "done",
      outcome: !response.success ? "failed" : successCount < results.length ? "partial" : "success",
      successCount,
      totalCount: results.length,
      error: response.success ? error : response.error
    });
  } finally {
    manualSync = null;
  }
  return response;
}

/**
 * Current manual sync, or null. A sync stored as running that this worker knows nothing about
 * was cut off when the browser stopped the previous worker.
 */
async function getManualSync() {
  const { [MANUAL_SYNC_KEY]: stored } = await chrome.storage.session.get(MANUAL_SYNC_KEY);
  if (manualSync) return manualSync;
  if (stored?.status !== "running") return stored || null;
  const interrupted = { ...stored, seq: stored.seq + 1, status: "done", outcome: "interrupted" };
  await chrome.storage.session.set({ [MANUAL_SYNC_KEY]: interrupted });
  return interrupted;
}

// The popup keeps a port open during a sync: its disconnection tells that this worker was stopped
chrome.runtime.onConnect.addListener(() => {});

/**
 * Sync the mangas of the 10 most recently touched projects
 */
async function syncRecentToFeishu(report) {
  // getUserProjectsFirstPage fetches only 1 page (no multi-page loop)
  // which is sufficient to identify the most-recently-touched manga names.
  const recentProjects = await getUserProjectsFirstPage(20);
  const mangaNames = new Set(
    (Array.isArray(recentProjects) ? recentProjects : []).slice(0, 10)
      .map(p => extractMangaName(p)).filter(Boolean)
  );
  if (mangaNames.size === 0) {
    return { error: "未找到任何待同步的项目" };
  }

  const teamProjects = await getCachedTeamProjects((done, total) => report("projects", done, total));
  const matchedProjects = teamProjects.filter(p => mangaNames.has(extractMangaName(p)));
  if (matchedProjects.length === 0) {
    return { error: "最近参与的项目均不在种植园汉化组，没有可同步的漫画" };
  }

  const rows = await buildRowsWithMembers(matchedProjects, (done, total) => report("members", done, total));
  if (rows.length === 0) {
    return { error: "构建飞书行数据失败" };
  }
  return await upsertRowsToFeishu(rows, report);
}

/**
 * Sync every manga of the plantation team
 */
async function syncAllToFeishu(report) {
  const teamProjects = await getCachedTeamProjects((done, total) => report("projects", done, total));
  const rows = await buildRowsWithMembers(teamProjects || [], (done, total) => report("members", done, total));
  if (rows.length === 0) {
    return { error: "未在种植园汉化组找到任何项目" };
  }
  return await upsertRowsToFeishu(rows, report);
}

/**
 * Sync the manga that a project belongs to into Feishu
 */
async function syncProjectToFeishu(projectId) {
  try {
    const result = await enqueueFeishuSync(async () => {
      await assertFeishuConfigured();

      // 1. Fetch team-wide project list (uses 30s in-memory cache)
      const teamProjects = await getCachedTeamProjects();
      if (!teamProjects || teamProjects.length === 0) {
        return { error: "未在种植园汉化组找到任何项目" };
      }

      // 2. Locate target project to verify team membership and extract manga name
      const targetProj = teamProjects.find(p => String(p.id || p._id) === String(projectId));
      if (!targetProj) {
        return { skipped: true };
      }

      // 3. Extract manga name and filter ALL chapter projects belonging to this manga
      const mangaName = extractMangaName(targetProj);
      if (!mangaName) {
        return { error: "无法从项目名称中解析漫画名" };
      }

      const mangaProjects = teamProjects.filter(p => extractMangaName(p) === mangaName);
      if (mangaProjects.length === 0) {
        return { error: "未找到该漫画的相关章节" };
      }

      // 4. Build Feishu row using ALL chapters of this manga for 100% consistent latest/current calculation
      const rows = await buildRowsWithMembers(mangaProjects);
      if (rows.length === 0) {
        return { error: "构建飞书行数据失败" };
      }

      // 5. Upsert ONLY this manga's row into Feishu Bitable
      const { successCount, firstErrorMsg, results } = await upsertRowsToFeishu(rows);
      if (successCount > 0) {
        return { result: results.find(r => r.success) || results[0] };
      }
      return { error: firstErrorMsg || "同步失败，无法写入飞书表格" };
    });

    if (result.skipped) {
      return { success: true, skipped: true, message: "该项目不属于种植园汉化组，已跳过飞书同步" };
    } else if (result.result) {
      return { success: true, result: result.result };
    } else {
      return { success: false, error: result.error || "同步失败" };
    }
  } catch (syncErr) {
    console.warn("[Background] Sync single project to Feishu failed:", syncErr);
    return { success: false, error: syncErr.message };
  }
}

// Automatic Feishu sync when a tab leaves a project. Tab events are used instead of page events
// because a message sent by a closing page is lost while the service worker is asleep.
const OPEN_PROJECTS_KEY = "openProjects"; // { [tabId]: projectId }
const UNRESOLVED_TABS_KEY = "unresolvedTabs"; // { [tabId]: url } translator pages whose project lookup failed
let openProjectsQueue = Promise.resolve();

/**
 * Record what a tab shows now, and sync the projects it has left.
 * @param {number} tabId
 * @param {string|null} [url] New URL of the tab, or null when it was closed.
 *   Omit it to only look up again a translator page whose lookup failed before.
 */
function trackTabProject(tabId, url) {
  const run = openProjectsQueue.then(async () => {
    const { [OPEN_PROJECTS_KEY]: openProjects = {}, [UNRESOLVED_TABS_KEY]: unresolvedTabs = {} } =
      await chrome.storage.session.get([OPEN_PROJECTS_KEY, UNRESOLVED_TABS_KEY]);
    const unresolved = unresolvedTabs[tabId];
    const left = [];
    const visit = async (pageUrl) => {
      let current;
      try {
        current = await resolveProjectId(pageUrl);
      } catch (e) {
        console.warn("[Background] Failed to identify the project of a translator page:", e);
        unresolvedTabs[tabId] = pageUrl; // 无法确认是否已离开，保持原来的记录，之后再查
        return;
      }
      delete unresolvedTabs[tabId];
      const previous = openProjects[tabId] || null;
      if (current === previous) return;
      if (previous) left.push(previous);
      if (current) openProjects[tabId] = current;
      else delete openProjects[tabId];
    };

    // 离开之前没能识别的翻译页时再查一次，否则会漏掉它所属的项目
    if (unresolved && unresolved !== url) await visit(unresolved);
    if (url !== undefined) await visit(url);
    await chrome.storage.session.set({ [OPEN_PROJECTS_KEY]: openProjects, [UNRESOLVED_TABS_KEY]: unresolvedTabs });
    return left;
  });
  openProjectsQueue = run.catch(() => {});

  return run.then(async (leftProjectIds) => {
    for (const projectId of leftProjectIds) {
      // 离开后不会再有下一次同步，不能使用缓存中的旧进度
      _teamProjCache = null;
      await syncProjectToFeishu(projectId);
    }
  }).catch((e) => console.warn("[Background] Leave-project sync failed:", e));
}

async function trackOpenTabs() {
  const tabs = await chrome.tabs.query({ url: ["https://moetran.com/*", "https://*.moetran.com/*"] });
  for (const tab of tabs) trackTabProject(tab.id, tab.url);
}

chrome.runtime.onInstalled.addListener(trackOpenTabs);
chrome.runtime.onStartup.addListener(trackOpenTabs);
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url) trackTabProject(tabId, changeInfo.url);
  else if (changeInfo.status === "complete") trackTabProject(tabId); // 刷新页面时网址不变
});
chrome.tabs.onRemoved.addListener((tabId) => trackTabProject(tabId, null));

// Message Listener for Extension Communication
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      switch (message.type) {
        case "PAGE_LOADED": {
          if (message.userProfile && await getAuthToken()) {
            await chrome.storage.local.set({ userProfile: message.userProfile });
          }
          sendResponse(await refreshUserStats());
          break;
        }

        case "FETCH_STATS": {
          const refreshResult = await refreshUserStats();
          sendResponse(refreshResult);
          break;
        }

        case "FETCH_SINGLE_PROJECT": {
          const { userProfile } = await chrome.storage.local.get("userProfile");
          if (!parseProjectUrl(message.url)) {
            sendResponse({ success: false, noProject: true, userProfile: userProfile || null });
            break;
          }
          const projectId = await resolveProjectId(message.url);
          trackTabProject(sender.tab?.id);
          const singleStats = await getSingleProjectDetail(projectId);
          if (singleStats) {
            sendResponse({ success: true, projectStats: singleStats, userProfile: userProfile || null });
          } else {
            sendResponse({ success: false, projectId, error: "无法获取该项目数据", userProfile: userProfile || null });
          }
          break;
        }

        case "RUN_DIAGNOSTICS": {
          const connection = await checkConnection();
          const { workStats, lastSyncTime, userProfile } = await chrome.storage.local.get(["workStats", "lastSyncTime", "userProfile"]);
          sendResponse({
            success: true,
            ...connection,
            cache: workStats ? { totalProjects: workStats.totalProjects, userName: userProfile?.name || "", lastSyncTime: lastSyncTime || null } : null
          });
          break;
        }

        case "GET_CACHED_STATS": {
          const { workStats, lastSyncTime, userProfile } = await chrome.storage.local.get([
            "workStats",
            "lastSyncTime",
            "userProfile"
          ]);
          sendResponse({
            success: true,
            stats: workStats || null,
            lastSyncTime: lastSyncTime || null,
            userProfile: userProfile || null
          });
          break;
        }

        case "FETCH_WEBLIO":
        case "FETCH_DICT": {
          const { query, dictType } = message;
          if (!query || typeof query !== "string") {
            sendResponse({ success: false, error: "请输入需要查询的词汇" });
            break;
          }
          const trimmed = query.trim();

          if (dictType === "ja") {
            // Weblio 日日 (国語)
            sendResponse(await fetchWeblio(trimmed));
          } else {
            // MOJi 辞書 (日中 / 中日)
            const mojiResult = await fetchMojiDict(trimmed);
            sendResponse(mojiResult);
          }
          break;
        }

        case "FETCH_MEME_WIKI": {
          const { query, wikiType } = message;
          if (!query || typeof query !== "string") {
            sendResponse({ success: false, error: "请输入需要查询的词汇" });
            break;
          }
          const trimmed = query.trim();
          if (wikiType === "pixiv") {
            const pixivResult = await fetchPixivDic(trimmed);
            sendResponse(pixivResult);
          } else {
            const moegirlResult = await fetchMoegirlWiki(trimmed);
            sendResponse(moegirlResult);
          }
          break;
        }

        case "SAVE_FEISHU_CONFIG": {
          const { config } = message;
          if (config) {
            await saveFeishuConfig(config);
            sendResponse({ success: true });
          } else {
            sendResponse({ success: false, error: "未接收到有效的配置对象" });
          }
          break;
        }

        case "GET_FEISHU_CONFIG": {
          const cfg = await getFeishuConfig();
          sendResponse({ success: true, config: cfg });
          break;
        }

        case "SYNC_PROJECT_TO_FEISHU": {
          const projectId = await resolveProjectId(message.url);
          if (!projectId) {
            sendResponse({ success: false, error: "当前页面不属于任何项目" });
            break;
          }
          trackTabProject(sender.tab?.id);
          sendResponse(await syncProjectToFeishu(projectId));
          break;
        }

        case "SYNC_RECENT_TO_FEISHU": {
          sendResponse(await runManualSync("recent", syncRecentToFeishu));
          break;
        }

        case "BULK_SYNC_PLANTATION_TO_FEISHU": {
          sendResponse(await runManualSync("bulk", syncAllToFeishu));
          break;
        }

        case "GET_MANUAL_SYNC": {
          sendResponse({ success: true, sync: await getManualSync() });
          break;
        }

        default:
          sendResponse({ success: false, error: "Unknown message type" });
          break;
      }
    } catch (err) {
      console.error("[Background] Error handling message:", err);
      try {
        sendResponse({ success: false, needLogin: err instanceof AuthError, error: err.message });
      } catch (e) {
        // sender might have already closed
      }
    }
  })();

  return true; // Keep message channel open for async response
});

// Moegirl regularly needs 5-6 seconds, so anything much shorter would cut off valid answers
const LOOKUP_TIMEOUT = 12_000;

/**
 * Failure response for a dictionary / wiki lookup, telling timeouts, rejections and network errors apart
 */
function lookupFailure({ source, name, targetUrl, signal, status, err }) {
  let error = `${name}网络请求失败，请检查网络连接后重试`;
  if (signal.aborted) error = `${name}响应超时，请稍后重试`;
  else if (status === 429) error = `${name}请求过于频繁，请稍后重试`;
  else if (status) error = `${name}请求失败 (HTTP ${status})`;
  console.warn(`[Background] ${source} lookup failed:`, err || status);
  return { success: false, error, targetUrl, source };
}

/**
 * Fetch entry HTML from Weblio 国語
 */
async function fetchWeblio(query) {
  const targetUrl = `https://www.weblio.jp/content/${encodeURIComponent(query)}`;
  const signal = AbortSignal.timeout(LOOKUP_TIMEOUT);
  const failure = (reason) => lookupFailure({ source: "weblio", name: "Weblio ", targetUrl, signal, ...reason });

  try {
    const res = await fetch(targetUrl, {
      headers: {
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ja,zh-CN,zh;q=0.9,en;q=0.8"
      },
      signal
    });
    // Weblio answers unknown words with 404
    if (res.status === 404) return { success: true, source: "weblio", notFound: true, targetUrl, query, dictType: "ja" };
    if (!res.ok) return failure({ status: res.status });

    return { success: true, source: "weblio", html: await res.text(), targetUrl, query, dictType: "ja" };
  } catch (err) {
    return failure({ err });
  }
}

/**
 * Fetch word details from MOJi 辞書 REST API
 */
async function fetchMojiDict(query) {
  const targetUrl = `https://www.mojidict.com/search/${encodeURIComponent(query)}`;
  const headers = {
    "x-MOJI-APP-ID": "com.mojitec.mojidict",
    "X-MOJI-OS": "PCWeb",
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
  };
  const signal = AbortSignal.timeout(LOOKUP_TIMEOUT);
  const failure = (reason) => lookupFailure({ source: "moji", name: "MOJi 辞書", targetUrl, signal, ...reason });

  try {
    const searchUrl = `https://api.mojidict.com/app/mojidict/api/v2/search/all?text=${encodeURIComponent(query)}&types=102`;
    const searchRes = await fetch(searchUrl, { headers, signal });

    if (!searchRes.ok) {
      return failure({ status: searchRes.status });
    }

    const searchData = await searchRes.json();
    const list = (searchData.word && searchData.word.list) ? searchData.word.list.slice(0, 3) : [];

    if (!list || list.length === 0) {
      return { success: true, source: "moji", query, targetUrl, words: [] };
    }

    const wordsDetailList = [];
    let detailStatus;

    for (const item of list) {
      const targetId = item.targetId;
      if (!targetId) continue;

      try {
        const detailUrl = `https://api.mojidict.com/app/mojidict/api/v1/word/detailInfo?wordId=${targetId}`;
        const detailRes = await fetch(detailUrl, { headers, signal });

        if (!detailRes.ok) {
          detailStatus = detailRes.status;
        } else {
          const detailData = await detailRes.json();
          const wObj = detailData.word || {};
          const detailsArr = detailData.details || [];
          const subdetailsArr = detailData.subdetails || [];
          const examplesArr = detailData.examples || [];

          const zhSubdetails = subdetailsArr.filter(s => s.lang === "zh-CN" || s.lang === "zh");
          const formattedDetails = (zhSubdetails.length > 0)
            ? zhSubdetails.map(s => ({ title: "", text: s.title }))
            : (detailsArr.length > 0
                ? detailsArr.map(d => ({ title: d.title || "", text: d.detail || "" }))
                : [{ title: "", text: wObj.excerpt || item.excerpt || "" }]
              );

          const exampleMap = new Map();
          examplesArr.forEach(ex => {
            const relId = ex.relaId || ex._id;
            if (!exampleMap.has(relId)) {
              exampleMap.set(relId, { ja: "", zh: "" });
            }
            const pair = exampleMap.get(relId);
            if (ex.lang === "ja") pair.ja = ex.title;
            else pair.zh = ex.title;
          });

          const formattedExamples = Array.from(exampleMap.values())
            .filter(ex => ex.ja)
            .map(ex => ({ title: ex.ja, trans: ex.zh }));

          wordsDetailList.push({
            spell: wObj.spell || item.title || query,
            pronunc: wObj.pron || "",
            accent: wObj.accent || "",
            excerpt: wObj.excerpt || item.excerpt || "",
            details: formattedDetails,
            examples: formattedExamples.slice(0, 3)
          });
        }
      } catch (dErr) {
        console.warn("[Background] Fetch word detail error:", dErr);
        if (signal.aborted) break;
      }
    }

    // The word exists but none of its details could be loaded
    if (wordsDetailList.length === 0) return failure({ status: detailStatus });

    return { success: true, source: "moji", query, targetUrl, words: wordsDetailList };
  } catch (err) {
    return failure({ err });
  }
}

/**
 * Fetch entry summary & OGP from 萌娘百科 (Moegirl Wiki)
 */
async function fetchMoegirlWiki(query) {
  const targetUrl = `https://zh.moegirl.org.cn/index.php?search=${encodeURIComponent(query)}`;
  const headers = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8"
  };
  const signal = AbortSignal.timeout(LOOKUP_TIMEOUT);
  const failure = (reason) => lookupFailure({ source: "moegirl", name: "萌娘百科", targetUrl, signal, ...reason });

  try {
    const res = await fetch(targetUrl, { headers, signal });
    if (!res.ok) {
      return failure({ status: res.status });
    }

    const finalUrl = res.url || targetUrl;
    const htmlText = await res.text();

    // An exact match redirects to the entry; otherwise MediaWiki stays on its search page
    if (/"wgCanonicalSpecialPageName":\s*"Search"/.test(htmlText)) {
      return { success: true, source: "moegirl", query, targetUrl: finalUrl, results: [] };
    }

    // Extract title from <h1 id="firstHeading"> or <title>
    const titleMatch = htmlText.match(/<h1[^>]*id=["']firstHeading["'][^>]*>([\s\S]*?)<\/h1>/i) || htmlText.match(/<title>([\s\S]*?)<\/title>/i);
    let title = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, "").trim() : query;
    title = title.replace(/ - 萌娘百科.*$/, "").trim();

    // Extract OGP description or meta description
    const descMatch = htmlText.match(/<meta\s+(?:property|name)=["'](?:og:description|description)["']\s+content=["']([^"']+)["']/i);
    let extractText = descMatch ? descMatch[1].trim() : "";

    // Extract OGP image
    const imgMatch = htmlText.match(/<meta\s+(?:property|name)=["']og:image["']\s+content=["']([^"']+)["']/i);
    let thumbnailUrl = imgMatch ? imgMatch[1].trim() : "";

    return {
      success: true,
      source: "moegirl",
      query,
      targetUrl: finalUrl,
      title: title || query,
      extract: extractText,
      thumbnail: thumbnailUrl,
      results: [{ title: title || query, url: finalUrl }]
    };
  } catch (err) {
    return failure({ err });
  }
}

/**
 * Fetch article HTML & OGP from ピクシブ百科事典 (Pixiv Dic)
 */
async function fetchPixivDic(query) {
  const targetUrl = `https://dic.pixiv.net/a/${encodeURIComponent(query)}`;
  const searchUrl = `https://dic.pixiv.net/search?query=${encodeURIComponent(query)}`;
  const headers = {
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "ja,zh-CN,zh;q=0.9,en;q=0.8",
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
  };
  const signal = AbortSignal.timeout(LOOKUP_TIMEOUT);
  const failure = (reason) => lookupFailure({ source: "pixiv", name: "Pixiv 百科", targetUrl, signal, ...reason });

  try {
    const res = await fetch(targetUrl, { headers, signal });
    // The search page lists related entries, so link there when the entry itself is missing
    if (res.status === 404) return { success: true, source: "pixiv", notFound: true, targetUrl: searchUrl, query };
    if (!res.ok) return failure({ status: res.status });

    const htmlText = await res.text();
    const finalUrl = res.url || targetUrl;

    // Extract OGP title
    const titleMatch = htmlText.match(/<meta\s+(?:property|name)=["']og:title["']\s+content=["']([^"']+)["']/i) || htmlText.match(/<title>([\s\S]*?)<\/title>/i);
    let title = titleMatch ? titleMatch[1].replace(/ - 【ピクシブ百科事典】.*$/, "").trim() : query;

    // Extract OGP description
    const descMatch = htmlText.match(/<meta\s+(?:property|name)=["'](?:og:description|description)["']\s+content=["']([^"']+)["']/i);
    let description = descMatch ? descMatch[1].trim() : "";

    // Extract OGP image
    const imgMatch = htmlText.match(/<meta\s+(?:property|name)=["']og:image["']\s+content=["']([^"']+)["']/i);
    let imageUrl = imgMatch ? imgMatch[1].replace(/&amp;/g, "&").trim() : "";

    return {
      success: true,
      source: "pixiv",
      html: htmlText,
      query,
      targetUrl: finalUrl,
      title: title || query,
      extract: description,
      thumbnail: imageUrl
    };
  } catch (err) {
    return failure({ err });
  }
}

