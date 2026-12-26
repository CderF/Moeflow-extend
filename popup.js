

document.addEventListener("DOMContentLoaded", () => {
  const btnRefresh = document.getElementById("btn-refresh-popup");
  const btnCopyReport = document.getElementById("btn-copy-report");
  const copyBtnText = document.getElementById("copy-btn-text");
  const btnToggleDiag = document.getElementById("btn-toggle-diagnostic");
  const btnRunDiag = document.getElementById("btn-run-diagnostic");
  const diagBox = document.getElementById("diagnostic-panel-box");
  const diagArrow = document.getElementById("diagnostic-arrow");

  // Initial load
  loadStats();

  // Real-time Theme Storage Synchronization
  function getEffectiveTheme(mode) {
    if (mode === "dark") return "dark";
    if (mode === "light") return "light";
    const isSysDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    return isSysDark ? "dark" : "light";
  }

  function applyTheme(mode) {
    const theme = getEffectiveTheme(mode);
    if (document.documentElement) {
      document.documentElement.setAttribute("data-mt-theme", theme);
      document.documentElement.setAttribute("data-mt-mode", mode || "system");
    }
  }

  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes["mt-theme-mode"]) {
        applyTheme(changes["mt-theme-mode"].newValue);
      }
    });
  }

  // Diagnostic toggle
  if (btnToggleDiag && diagBox) {
    btnToggleDiag.addEventListener("click", () => {
      const isHidden = diagBox.style.display === "none";
      diagBox.style.display = isHidden ? "flex" : "none";
      if (diagArrow) {
        if (isHidden) {
          diagArrow.classList.add("is-open");
        } else {
          diagArrow.classList.remove("is-open");
        }
      }
    });
  }

  if (btnRunDiag) {
    btnRunDiag.addEventListener("click", () => {
      runDiagnosticSuite();
    });
  }

  // Refresh handler
  btnRefresh.addEventListener("click", () => {
    btnRefresh.classList.add("is-refreshing");
    btnRefresh.disabled = true;

    if (chrome.runtime && chrome.runtime.id) {
      chrome.runtime.sendMessage({ type: "FETCH_STATS" }, (res) => {
        if (chrome.runtime.lastError) console.warn(chrome.runtime.lastError.message);
        btnRefresh.classList.remove("is-refreshing");
        btnRefresh.disabled = false;

        if (res && res.success && res.stats) {
          renderStats(res.stats, res.userProfile);
        } else {
          console.warn("Refresh stats error:", res ? res.error : "Unknown error");
          chrome.runtime.sendMessage({ type: "GET_CACHED_STATS" }, (cacheRes) => {
            if (chrome.runtime.lastError) console.warn(chrome.runtime.lastError.message);
            if (cacheRes && cacheRes.stats && cacheRes.userProfile) {
              renderStats(cacheRes.stats, cacheRes.userProfile);
            } else {
              renderErrorState(res ? res.error : "未检测到登录状态");
            }
          });
        }
      });
    } else {
      btnRefresh.classList.remove("is-refreshing");
      btnRefresh.disabled = false;
    }
  });

  // Feishu Settings Elements & Handlers
  const btnToggleFeishuConfig = document.getElementById("btn-toggle-feishu-config");
  const feishuConfigBox = document.getElementById("feishu-config-box");
  const feishuConfigArrow = document.getElementById("feishu-config-arrow");
  const btnImportFeishuCfg = document.getElementById("btn-import-feishu-cfg");
  const feishuCfgFileInput = document.getElementById("feishu-cfg-file-input");
  const btnClearFeishuCfg = document.getElementById("btn-clear-feishu-cfg");
  const btnBulkSyncPlantation = document.getElementById("btn-bulk-sync-plantation");
  const feishuCfgStatus = document.getElementById("feishu-cfg-status");

  /**
   * Render the four field status badges based on current saved config.
   * Fetches fresh from storage each time so the display always reflects reality.
   */
  function renderFeishuConfigStatus() {
    if (!(typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id)) return;
    chrome.runtime.sendMessage({ type: "GET_FEISHU_CONFIG" }, (res) => {
      if (chrome.runtime.lastError) return;
      const cfg = (res && res.success && res.config) ? res.config : {};
      const fields = [
        { id: "feishu-status-appid",     val: cfg.appId },
        { id: "feishu-status-appsecret", val: cfg.appSecret },
        { id: "feishu-status-apptoken",  val: cfg.appToken },
        { id: "feishu-status-tableid",   val: cfg.tableId },
      ];
      fields.forEach(({ id, val }) => {
        const el = document.getElementById(id);
        if (!el) return;
        const isSet = val && val.trim().length > 0;
        el.textContent = isSet ? "已设置 ✓" : "未设置";
        el.classList.toggle("feishu-badge-set", isSet);
        el.classList.toggle("feishu-badge-unset", !isSet);
      });
    });
  }

  // Fetch initial status when popup opens
  renderFeishuConfigStatus();

  // Toggle config panel visibility
  function setFeishuConfigOpen(open) {
    feishuConfigBox.style.display = open ? "flex" : "none";
    if (feishuConfigArrow) feishuConfigArrow.classList.toggle("is-open", open);
  }

  if (btnToggleFeishuConfig && feishuConfigBox) {
    btnToggleFeishuConfig.addEventListener("click", () => {
      const isHidden = feishuConfigBox.style.display === "none";
      setFeishuConfigOpen(isHidden);
      if (isHidden) renderFeishuConfigStatus();
    });
  }

  // Import config file button → trigger hidden file input
  if (btnImportFeishuCfg && feishuCfgFileInput) {
    btnImportFeishuCfg.addEventListener("click", () => {
      feishuCfgFileInput.value = ""; // reset so same file can be re-selected
      feishuCfgFileInput.click();
    });

    feishuCfgFileInput.addEventListener("change", () => {
      const file = feishuCfgFileInput.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (e) => {
        let parsed;
        try {
          parsed = JSON.parse(e.target.result);
        } catch {
          if (feishuCfgStatus) feishuCfgStatus.textContent = "❌ 文件格式错误，请选择有效的 JSON 文件";
          return;
        }

        if (typeof parsed !== "object" || Array.isArray(parsed) || parsed === null) {
          if (feishuCfgStatus) feishuCfgStatus.textContent = "❌ JSON 内容无效，需为对象格式";
          return;
        }

        // Merge: only overwrite fields present and non-empty in the file
        const allowedKeys = ["appId", "appSecret", "appToken", "tableId"];
        const incoming = {};
        allowedKeys.forEach(k => {
          if (parsed[k] !== undefined && String(parsed[k]).trim().length > 0) {
            incoming[k] = String(parsed[k]).trim();
          }
        });

        if (Object.keys(incoming).length === 0) {
          if (feishuCfgStatus) feishuCfgStatus.textContent = "⚠️ 文件中未找到有效的配置字段";
          return;
        }

        if (feishuCfgStatus) feishuCfgStatus.textContent = "保存中...";

        // Fetch current config, merge, then save
        chrome.runtime.sendMessage({ type: "GET_FEISHU_CONFIG" }, (res) => {
          if (chrome.runtime.lastError) return;
          const current = (res && res.success && res.config) ? res.config : {};
          const merged = { ...current, ...incoming };

          chrome.runtime.sendMessage({ type: "SAVE_FEISHU_CONFIG", config: merged }, (saveRes) => {
            if (saveRes && saveRes.success) {
              const count = Object.keys(incoming).length;
              if (feishuCfgStatus) feishuCfgStatus.textContent = `✅ 已导入并保存 ${count} 项配置`;
              setTimeout(() => { if (feishuCfgStatus) feishuCfgStatus.textContent = ""; }, 3500);
              renderFeishuConfigStatus();
            } else {
              if (feishuCfgStatus) feishuCfgStatus.textContent = "❌ 保存失败: " + (saveRes?.error || "未知错误");
            }
          });
        });
      };

      reader.onerror = () => {
        if (feishuCfgStatus) feishuCfgStatus.textContent = "❌ 文件读取失败";
      };

      reader.readAsText(file, "utf-8");
    });
  }

  // Clear all Feishu credentials
  if (btnClearFeishuCfg) {
    btnClearFeishuCfg.addEventListener("click", () => {
      if (!confirm("确定清除全部飞书凭证配置吗？")) return;

      chrome.runtime.sendMessage({
        type: "SAVE_FEISHU_CONFIG",
        config: { appId: "", appSecret: "", appToken: "", tableId: "" }
      }, (res) => {
        if (res && res.success) {
          if (feishuCfgStatus) feishuCfgStatus.textContent = "🗑️ 配置已清除";
          setTimeout(() => { if (feishuCfgStatus) feishuCfgStatus.textContent = ""; }, 2500);
          renderFeishuConfigStatus();
        } else {
          if (feishuCfgStatus) feishuCfgStatus.textContent = "❌ 清除失败: " + (res?.error || "未知错误");
        }
      });
    });
  }

  // Manual Feishu sync: the background publishes progress and result to session storage
  const MANUAL_SYNC_KEY = "manualSync";
  const syncButtons = {
    recent: {
      button: document.getElementById("btn-sync-feishu"),
      label: document.getElementById("sync-feishu-btn-text"),
      reason: document.getElementById("sync-feishu-reason"),
      message: "SYNC_RECENT_TO_FEISHU"
    },
    bulk: {
      button: btnBulkSyncPlantation,
      label: btnBulkSyncPlantation,
      reason: document.getElementById("bulk-sync-reason"),
      message: "BULK_SYNC_PLANTATION_TO_FEISHU"
    }
  };
  for (const item of Object.values(syncButtons)) item.idleText = item.label.textContent;

  // Share of the bar already filled when a step starts, and the share the step itself takes
  const SYNC_STEPS = {
    queued: { text: "排队中", from: 0, share: 0 },
    projects: { text: "读取项目", from: 0, share: 40 },
    members: { text: "获取成员", from: 40, share: 40 },
    table: { text: "读取飞书表格", from: 80, share: 10 },
    write: { text: "写入飞书", from: 90, share: 10 }
  };

  let shownSync = null; // what the buttons currently show; null = initial state
  let lastSyncId = 0;
  let lastSyncSeq = -1;
  let syncPort = null;

  function renderSync(sync) {
    shownSync = sync;
    const running = sync?.status === "running";

    for (const [kind, { button, label, reason, idleText }] of Object.entries(syncButtons)) {
      const active = sync?.kind === kind;
      button.disabled = running;
      button.classList.toggle("is-syncing", active && running);
      button.classList.toggle("is-sync-success", active && sync.outcome === "success");
      button.classList.toggle("is-sync-partial", active && sync.outcome === "partial");
      button.classList.toggle("is-sync-failed", active && ["failed", "interrupted"].includes(sync.outcome));
      reason.textContent = active && !running ? sync.error || "" : "";

      if (!active) {
        label.textContent = idleText;
      } else if (running) {
        const { text, from, share } = SYNC_STEPS[sync.step];
        label.textContent = sync.total ? `${text} ${sync.done}/${sync.total}` : text;
        button.style.setProperty("--sync-progress", `${from + (sync.total ? share * sync.done / sync.total : 0)}%`);
      } else {
        label.textContent = {
          success: "同步成功",
          partial: `已同步 ${sync.successCount}/${sync.totalCount}`,
          failed: "同步失败",
          interrupted: "同步中断，请重试"
        }[sync.outcome];
      }
    }
  }

  function receiveSync(sync) {
    // Replies and storage events can arrive out of order
    if (!sync || (sync.id === lastSyncId && sync.seq <= lastSyncSeq)) return;
    lastSyncId = sync.id;
    lastSyncSeq = sync.seq;

    if (sync.kind === "bulk" && shownSync?.kind !== "bulk") setFeishuConfigOpen(true);
    renderSync(sync);

    if (sync.status === "running") {
      watchBackground();
    } else {
      // The result has been seen, so the next popup starts from the initial state
      chrome.storage.session.remove(MANUAL_SYNC_KEY);
    }
  }

  function refreshSync() {
    chrome.runtime.sendMessage({ type: "GET_MANUAL_SYNC" }, (res) => {
      if (chrome.runtime.lastError) console.warn(chrome.runtime.lastError.message);
      if (res?.sync) receiveSync(res.sync);
      else if (shownSync?.status === "running") renderSync(null);
    });
  }

  // The port disconnects when the browser stops the background; asking again reveals the interruption
  function watchBackground() {
    if (syncPort) return;
    syncPort = chrome.runtime.connect({ name: "manual-sync" });
    syncPort.onDisconnect.addListener(() => {
      syncPort = null;
      if (shownSync?.status === "running") refreshSync();
    });
  }

  chrome.storage.session.onChanged.addListener((changes) => {
    receiveSync(changes[MANUAL_SYNC_KEY]?.newValue);
  });

  // Any click dismisses a result. Clicking the result button itself must not start a new sync.
  document.addEventListener("click", (e) => {
    if (shownSync?.status !== "done") return;
    const { button } = syncButtons[shownSync.kind];
    renderSync(null);
    if (button.contains(e.target)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  function startSync(kind) {
    renderSync({ kind, status: "running", step: "projects" });
    chrome.runtime.sendMessage({ type: syncButtons[kind].message }, () => {
      if (chrome.runtime.lastError) console.warn(chrome.runtime.lastError.message);
      if (shownSync?.status === "running") refreshSync();
    });
  }

  syncButtons.recent.button.addEventListener("click", () => startSync("recent"));
  syncButtons.bulk.button.addEventListener("click", () => {
    if (!confirm("确定抓取种植园汉化组的所有项目全量同步到飞书表格吗？")) return;
    startSync("bulk");
  });

  refreshSync();

  // Project item card click delegation
  const projectListContainer = document.getElementById("project-list-container");
  if (projectListContainer) {
    projectListContainer.addEventListener("click", (e) => {
      const card = e.target.closest(".clickable-project-card");
      if (!card) return;
      const projId = card.getAttribute("data-project-id");
      if (!projId) return;

      const targetUrl = `https://moetran.com/dashboard/projects/${projId}`;
      if (typeof chrome !== "undefined" && chrome.tabs) {
        chrome.tabs.query({ url: ["https://moetran.com/*", "https://*.moetran.com/*"] }, (tabs) => {
          if (tabs && tabs.length > 0) {
            chrome.tabs.update(tabs[0].id, { url: targetUrl, active: true }, () => {
              if (chrome.windows) {
                chrome.windows.update(tabs[0].windowId, { focused: true });
              }
            });
          } else {
            chrome.tabs.create({ url: targetUrl });
          }
        });
      } else {
        window.open(targetUrl, "_blank");
      }
    });
  }

  // Copy report handler
  btnCopyReport.addEventListener("click", () => {
    if (chrome.runtime && chrome.runtime.id) {
      chrome.runtime.sendMessage({ type: "GET_CACHED_STATS" }, (res) => {
        if (chrome.runtime.lastError) {
          console.warn(chrome.runtime.lastError.message);
          return;
        }
        if (res && res.stats) {
          const text = generateReportText(res.stats, res.userProfile);
          navigator.clipboard.writeText(text).then(() => {
            const targetElem = copyBtnText || btnCopyReport;
            const origText = targetElem.innerText;
            targetElem.innerText = "已复制简报！";
            setTimeout(() => {
              targetElem.innerText = origText;
            }, 2000);
          });
        }
      });
    }
  });
});

function loadStats() {
  if (chrome.runtime && chrome.runtime.id) {
    chrome.runtime.sendMessage({ type: "GET_CACHED_STATS" }, (res) => {
      if (chrome.runtime.lastError) console.warn(chrome.runtime.lastError.message);
      if (res && res.stats && res.userProfile) {
        renderStats(res.stats, res.userProfile);
      } else {
        // Trigger fresh fetch
        chrome.runtime.sendMessage({ type: "FETCH_STATS" }, (fetchRes) => {
          if (chrome.runtime.lastError) console.warn(chrome.runtime.lastError.message);
          if (fetchRes && fetchRes.success && fetchRes.stats) {
            renderStats(fetchRes.stats, fetchRes.userProfile);
          } else if (res && res.stats && res.userProfile) {
            renderStats(res.stats, res.userProfile);
          } else {
            renderErrorState(fetchRes ? fetchRes.error : "未检测到登录状态");
          }
        });
      }
    });
  } else {
    renderErrorState("扩展上下文已失效，请刷新页面");
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getSafeAvatarSrc(avatar) {
  if (typeof avatar !== "string") return "";
  const src = avatar.trim();
  if (/^data:image\/[a-z0-9.+-]+[;,]/i.test(src)) return src;
  try {
    const { protocol, hostname } = new URL(src);
    const trusted = ["moetran.com", "m-t.pics"].some(h => hostname === h || hostname.endsWith("." + h));
    return protocol === "https:" && trusted ? src : "";
  } catch (e) {
    return "";
  }
}

function renderErrorState(errorMessage = "未检测到登录状态") {
  const userNameElem = document.getElementById("user-name-text");
  const userAvatarElem = document.getElementById("user-avatar-text");
  const container = document.getElementById("project-list-container");

  if (userNameElem) userNameElem.innerText = "未登录 Moetran 账号";
  if (userAvatarElem) {
    userAvatarElem.innerHTML = `
      <svg class="sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M21 2l-2 2m-2-2l2 2M3 7v6h6"></path>
        <circle cx="7.5" cy="7.5" r="4.5"></circle>
      </svg>
    `;
  }

  document.getElementById("stat-total-projects").innerText = "0";
  document.getElementById("stat-plantation-projects").innerText = "种植园 0 个";
  document.getElementById("stat-translated-count").innerText = "0";
  document.getElementById("stat-translation-rate").innerText = "完成率 0%";
  document.getElementById("stat-checked-count").innerText = "0";
  document.getElementById("stat-checked-rate").innerText = "完成率 0%";
  document.getElementById("stat-active-projects").innerText = "0";
  document.getElementById("stat-finished-projects").innerText = "进行中 / 已完成 0";

  container.innerHTML = `
    <div style="text-align:center; padding: 20px 14px; background: var(--sf-card-bg); border-radius: 14px; border: 1px solid var(--sf-border); box-shadow: var(--sf-shadow);">
      <div style="font-size: 13px; font-weight: 600; color: var(--sf-text-primary); margin-bottom: 4px;">${escapeHtml(errorMessage)}</div>
      <div style="font-size: 11px; color: var(--sf-text-secondary); margin-bottom: 12px; line-height: 1.5;">
        请先在浏览器中打开并登录 <b style="color:var(--sf-blue);">moetran.com</b> 网页。
      </div>
      <button id="btn-login-now" class="btn btn-primary" style="margin: 0 auto; width: fit-content; padding: 8px 16px;">
        <svg class="sf-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="2" y1="12" x2="22" y2="12"></line>
        </svg>
        打开 Moetran 网页登录
      </button>
    </div>
  `;

  const btnLogin = document.getElementById("btn-login-now");
  if (btnLogin) {
    btnLogin.addEventListener("click", () => {
      chrome.tabs.create({ url: "https://moetran.com/login" });
    });
  }
}

function renderStats(stats, userProfile) {
  const userNameElem = document.getElementById("user-name-text");
  const userAvatarElem = document.getElementById("user-avatar-text");

  if (userProfile && userProfile.name) {
    const roleText = userProfile.teamRole || stats.plantationRole || "成员";
    userNameElem.innerHTML = `
      <span>${escapeHtml(userProfile.name)}</span>
      <span class="user-role-badge">${escapeHtml(roleText)}</span>
    `;
    const avatarSrc = getSafeAvatarSrc(userProfile.avatar);
    if (avatarSrc) {
      userAvatarElem.innerHTML = `<img src="${escapeHtml(avatarSrc)}" alt="Avatar" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" />`;
      const imgElem = userAvatarElem.querySelector('img');
      if (imgElem) {
        imgElem.addEventListener("error", function() {
          userAvatarElem.innerHTML = `<img class="icon-light" src="img/icon.png" alt="Icon" /><img class="icon-dark" src="img/icon-white.png" alt="Icon White" />`;
        }, { once: true });
      }
    } else {
      userAvatarElem.innerHTML = `<img class="icon-light" src="img/icon.png" alt="Icon" /><img class="icon-dark" src="img/icon-white.png" alt="Icon White" />`;
    }
  } else {
    userNameElem.innerText = "未登录 / 游客";
    userAvatarElem.innerHTML = `<img class="icon-light" src="img/icon.png" alt="Icon" /><img class="icon-dark" src="img/icon-white.png" alt="Icon White" />`;
  }

  document.getElementById("stat-total-projects").innerText = stats.totalProjects || 0;
  document.getElementById("stat-plantation-projects").innerText = `种植园 ${stats.plantationProjects || 0} 个`;
  
  document.getElementById("stat-translated-count").innerText = stats.totalTranslated || 0;
  document.getElementById("stat-translation-rate").innerText = `完成率 ${stats.overallTranslationProgress || 0}%`;
  
  document.getElementById("stat-checked-count").innerText = stats.totalChecked || 0;
  document.getElementById("stat-checked-rate").innerText = `完成率 ${stats.overallProofreadProgress || 0}%`;
  
  document.getElementById("stat-active-projects").innerText = `${stats.activeProjects || 0}`;
  document.getElementById("stat-finished-projects").innerText = `进行中 / 已完成 ${stats.finishedProjects || 0}`;

  if (stats.lastRefreshedAt) {
    const timeStr = new Date(stats.lastRefreshedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    document.getElementById("last-sync-label").innerText = `更新于 ${timeStr}`;
  }

  // Render project list
  const container = document.getElementById("project-list-container");
  if (!stats.projectList || stats.projectList.length === 0) {
    container.innerHTML = `<div style="text-align:center; color:var(--sf-text-tertiary); padding:16px 0; font-size:12px;">暂无参与的项目数据</div>`;
    return;
  }

  container.innerHTML = stats.projectList.map(proj => {
    const displayTitle = escapeHtml(proj.fullTitle || `${proj.teamName || '个人项目'} - ${proj.name}`);
    return `
    <div class="project-item clickable-project-card" data-project-id="${escapeHtml(proj.id)}" title="点击在网页中打开该项目：${displayTitle}">
      <div class="project-header">
        <span class="project-name" title="${displayTitle}">${displayTitle}</span>
        ${proj.isPlantation ? '<span class="p-tag p-tag-plantation">🌱 种植园</span>' : ''}
      </div>

      <div class="progress-group">
        <div class="progress-label">
          <span>翻译进度 (${escapeHtml(proj.translatedCount)}/${escapeHtml(proj.sourceCount)})</span>
          <span>${escapeHtml(proj.translationProgress)}%</span>
        </div>
        <div class="progress-bg">
          <div class="progress-fill" style="width: ${escapeHtml(proj.translationProgress)}%;"></div>
        </div>
      </div>

      <div class="progress-group">
        <div class="progress-label">
          <span>校对进度 (${escapeHtml(proj.checkedCount)}/${escapeHtml(proj.sourceCount)})</span>
          <span>${escapeHtml(proj.proofreadProgress)}%</span>
        </div>
        <div class="progress-bg">
          <div class="progress-fill progress-fill-proofread" style="width: ${escapeHtml(proj.proofreadProgress)}%;"></div>
        </div>
      </div>
    </div>
  `;
  }).join("");
}

function generateReportText(stats, userProfile) {
  const nameStr = userProfile && userProfile.name ? ` (${userProfile.name})` : "";
  return `【🌱 种植园汉化组 - 个人工作简报${nameStr}】\n` +
         `------------------------------\n` +
         `📊 参与项目总数：${stats.totalProjects} 个 (种植园项目 ${stats.plantationProjects} 个)\n` +
         `🟢 进行中项目：${stats.activeProjects} | 🏁 已完成项目：${stats.finishedProjects}\n` +
         `📝 翻译总句数：${stats.totalTranslated} / ${stats.totalSources} (${stats.overallTranslationProgress}%)\n` +
         `🔍 校对总句数：${stats.totalChecked} / ${stats.totalSources} (${stats.overallProofreadProgress}%)\n` +
         `------------------------------\n` +
         `发送自：种植园尨译助手 🚀`;
}

const DIAGNOSTIC_TEXT = {
  login: {
    "ok": ["diag-pass", "已登录"],
    "signed-out": ["diag-fail", "未登录，请先在 moetran.com 登录"],
    "expired": ["diag-fail", "登录已失效，请在 moetran.com 重新登录"],
    "unknown": ["diag-info", "接口不可用，暂时无法确认"]
  },
  api: {
    "ok": ["diag-pass", "正常"],
    "skipped": ["diag-info", "未登录，没有检查"],
    "http-error": ["diag-fail", "接口返回错误"],
    "bad-response": ["diag-fail", "已收到响应，但内容异常，可能是网站维护或当前网络需要登录"],
    "network-error": ["diag-fail", "网络错误，无法连接接口，请检查网络后重试"]
  }
};

function runDiagnosticSuite() {
  const output = document.getElementById("diagnostic-log-container");
  const runBtn = document.getElementById("btn-run-diagnostic");
  if (!output) return;
  const line = (check, className, text) => `<div class="diag-item ${className}" data-check="${check}">${escapeHtml(text)}</div>`;

  output.innerHTML = line("running", "diag-info", "正在运行诊断...");
  if (typeof chrome === "undefined" || !chrome.runtime || !chrome.runtime.id) {
    output.innerHTML = line("error", "diag-fail", "扩展上下文失效，请重新打开弹窗。");
    return;
  }

  runBtn.disabled = true;
  chrome.runtime.sendMessage({ type: "RUN_DIAGNOSTICS" }, (res) => {
    runBtn.disabled = false;
    if (chrome.runtime.lastError || !res || !res.success) {
      const reason = chrome.runtime.lastError?.message || res?.error || "后台没有响应";
      output.innerHTML = line("error", "diag-fail", `诊断失败: ${reason}`);
      return;
    }

    const [loginClass, loginText] = DIAGNOSTIC_TEXT.login[res.login];
    const [apiClass, apiText] = DIAGNOSTIC_TEXT.api[res.api];
    const updatedAt = res.cache?.lastSyncTime ? new Date(res.cache.lastSyncTime).toLocaleString("zh-CN", { hour12: false }) : "未知";
    output.innerHTML = [
      line("login", loginClass, `登录状态: ${loginText}${res.userName ? ` (${res.userName})` : ""}`),
      line("api", apiClass, `接口状态: ${apiText}${res.status ? ` (HTTP ${res.status})` : ""}`),
      line("cache", "diag-info", res.cache
        ? `缓存数据: ${res.cache.totalProjects} 个项目${res.cache.userName ? `，用户 ${res.cache.userName}` : ""}，上次更新 ${updatedAt}`
        : "缓存数据: 无"),
      line("done", "diag-info", "诊断完成")
    ].join("");
  });
}
