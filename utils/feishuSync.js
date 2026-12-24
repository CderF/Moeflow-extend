/**
 * Feishu (Lark) Bitable Integration Utility Module
 * Automates project progress status syncing to Feishu Bitable tables.
 */

const DEFAULT_APP_TOKEN = ""; // 请在 Popup 飞书配置面板中填写
const DEFAULT_TABLE_ID = "";  // 请在 Popup 飞书配置面板中填写

// In-memory cache for the shared sync context (token + field schema + record snapshot)
// Cleared whenever Feishu credentials are updated via saveFeishuConfig().
let _syncCtxCache = null;
let _syncCtxCacheAt = 0;
const SYNC_CTX_TTL = 60_000; // 60 seconds

// Columns the manga name is written to, in the order they are preferred when reading it back
const MANGA_NAME_ALIASES = ["漫画名", "漫画名称", "漫画", "项目名称", "项目名"];
const mangaNameAliasIndex = (name) => MANGA_NAME_ALIASES.indexOf(name.replace(/\s+/g, ""));

/**
 * Read Feishu credentials & target table settings from chrome.storage.local
 */
export async function getFeishuConfig() {
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    const { feishuConfig } = await chrome.storage.local.get("feishuConfig");
    return {
      appId: feishuConfig?.appId || "",
      appSecret: feishuConfig?.appSecret || "",
      appToken: feishuConfig?.appToken || DEFAULT_APP_TOKEN,
      tableId: feishuConfig?.tableId || DEFAULT_TABLE_ID
    };
  }
  return {
    appId: "",
    appSecret: "",
    appToken: DEFAULT_APP_TOKEN,
    tableId: DEFAULT_TABLE_ID
  };
}

/**
 * Save Feishu credentials to chrome.storage.local
 */
export async function saveFeishuConfig(config) {
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    await chrome.storage.local.set({ feishuConfig: config });
    // Invalidate cached token AND in-memory sync context on credential change
    await chrome.storage.local.remove("feishuTenantToken");
    invalidateSyncContext();
  }
}

/**
 * Fetch tenant_access_token using appId & appSecret
 */
export async function getFeishuTenantToken() {
  const config = await getFeishuConfig();
  if (!config.appId || !config.appSecret) {
    throw new Error("未配置飞书 App ID 和 App Secret，请先在插件 Popup 的飞书配置中保存凭证");
  }

  // 1. Check local cache
  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    const { feishuTenantToken } = await chrome.storage.local.get("feishuTenantToken");
    if (feishuTenantToken && feishuTenantToken.expireTime > Date.now() + 60000) {
      return feishuTenantToken.token;
    }
  }

  // 2. Request new tenant_access_token
  const response = await fetch("https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal", {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8"
    },
    body: JSON.stringify({
      app_id: config.appId.trim(),
      app_secret: config.appSecret.trim()
    })
  });

  if (!response.ok) {
    throw new Error(`请求飞书鉴权接口失败 (HTTP ${response.status})`);
  }

  const resJson = await response.json();
  if (resJson.code !== 0 || !resJson.tenant_access_token) {
    throw new Error(`飞书 Token 获取失败 (错误码 ${resJson.code}): ${resJson.msg || "请检查 App ID 和 App Secret 是否填写正确"}`);
  }

  const token = resJson.tenant_access_token;
  const expireTime = Date.now() + ((resJson.expire || 7200) * 1000);

  if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
    await chrome.storage.local.set({
      feishuTenantToken: { token, expireTime }
    });
  }

  return token;
}

/**
 * GET one page from the Bitable API. Throws on any failure, so that a partial read
 * is never mistaken for an empty table (which would insert duplicate rows).
 */
async function readBitablePage(url, token, label) {
  const abort = (reason) => new Error(`读取飞书${label}失败 (${reason})，已中止同步，未写入任何记录`);

  let res;
  let data;
  try {
    res = await fetch(url, {
      method: "GET",
      headers: { "Authorization": `Bearer ${token}` }
    });
    data = await res.json().catch(() => null);
  } catch (e) {
    throw abort("网络错误");
  }

  if (res.ok && data && data.code === 0 && data.data) return data.data;

  // 99991663: tenant_access_token 失效，清除缓存以便下次重新鉴权
  if (res.status === 401 || data?.code === 99991663) {
    await chrome.storage.local.remove("feishuTenantToken");
  }
  throw abort(data?.code ? `错误码 ${data.code}: ${data.msg || "未知错误"}` : `HTTP ${res.status}`);
}

/**
 * Fetch table fields schema to map and validate actual column names & types
 */
export async function getTableFields(token, appToken, tableId) {
  const url = `https://open.feishu.cn/open-apis/bitable/v1/apps/${appToken}/tables/${tableId}/fields?page_size=100`;
  const data = await readBitablePage(url, token, "列信息");
  return Array.isArray(data.items) ? data.items : []; // List of { field_id, field_name, type }
}

/**
 * Create a missing field in Bitable
 */
export async function createTableField(token, appToken, tableId, fieldName, fieldType = 1) {
  try {
    const url = `https://open.feishu.cn/open-apis/bitable/v1/apps/${appToken}/tables/${tableId}/fields`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json; charset=utf-8"
      },
      body: JSON.stringify({
        field_name: fieldName,
        type: fieldType
      })
    });

    if (!res.ok) return null;
    const data = await res.json();
    if (data.code === 0 && data.data && data.data.field) {
      return data.data.field;
    }
  } catch (e) {
    console.warn(`[FeishuSync] Create field '${fieldName}' warning:`, e);
  }
  return null;
}

/**
 * Auto-ensure all required 10 standard columns exist in the target Bitable table
 */
export async function ensureRequiredFieldsExist(token, appToken, tableId) {
  const existingFields = await getTableFields(token, appToken, tableId);

  const requiredColumns = [
    { name: "漫画名", type: 1 },
    { name: "最新话数", type: 2 },
    { name: "当前进行话数", type: 2 },
    { name: "状态", type: 1 },
    { name: "图源", type: 1 },
    { name: "参与人员 1", type: 1 },
    { name: "参与人员 2", type: 1 },
    { name: "参与人员 3", type: 1 },
    { name: "参与人员 4", type: 1 },
    { name: "最后编辑日期", type: 5 }
  ];

  const existingNameSet = new Set(existingFields.map(f => f.field_name.replace(/\s+/g, "").toLowerCase()));

  for (const col of requiredColumns) {
    const cleanName = col.name.replace(/\s+/g, "").toLowerCase();
    if (!existingNameSet.has(cleanName)) {
      console.log(`[FeishuSync] Auto creating missing field: ${col.name}`);
      const newField = await createTableField(token, appToken, tableId, col.name, col.type);
      if (newField) {
        existingFields.push(newField);
        existingNameSet.add(cleanName);
      }
    }
  }

  // Rows written without a manga name can never be matched again
  if (!existingFields.some(f => mangaNameAliasIndex(f.field_name) >= 0)) {
    throw new Error("飞书表格缺少「漫画名」列且自动创建失败，已中止同步，请检查应用的编辑权限");
  }

  return existingFields;
}

/**
 * Fetch ALL records of a Bitable table with page_token pagination (500 per page, capped at 100 pages).
 * Throws unless the whole table was read.
 */
export async function listAllRecords(token, appToken, tableId, maxPages = 100) {
  const allItems = [];
  let pageToken = "";

  for (let page = 0; page < maxPages; page++) {
    const url = new URL(`https://open.feishu.cn/open-apis/bitable/v1/apps/${appToken}/tables/${tableId}/records`);
    url.searchParams.set("page_size", "500");
    if (pageToken) url.searchParams.set("page_token", pageToken);

    const data = await readBitablePage(url.toString(), token, "表格记录");
    if (Array.isArray(data.items)) allItems.push(...data.items);

    if (!data.has_more) return allItems;
    if (!data.page_token) break;
    pageToken = data.page_token;
  }

  throw new Error("飞书表格记录未能完整读取，已中止同步，未写入任何记录");
}

/**
 * Extract the manga-name cell value from a record's fields.
 * Prefers exact 漫画名/名称 columns, then the other columns the name is written to,
 * then any column containing 漫画, then 项目
 */
function extractRecordMangaName(fields) {
  const entries = Object.entries(fields || {});
  const scoreOf = (key) => {
    if (key === "名称") return 0;
    const aliasIndex = mangaNameAliasIndex(key);
    if (aliasIndex >= 0) return aliasIndex;
    if (key.includes("漫画")) return 10;
    if (key.includes("项目")) return 11;
    return Infinity;
  };

  const candidates = entries
    .filter(([key]) => scoreOf(key) < Infinity)
    .sort((a, b) => scoreOf(a[0]) - scoreOf(b[0]));

  for (const [, val] of candidates) {
    let strVal = "";
    if (typeof val === "string") strVal = val;
    else if (Array.isArray(val) && val[0]) strVal = String(val[0].text || val[0]);
    else if (val && typeof val === "object" && val.text) strVal = String(val.text);
    if (strVal.trim()) return strVal.trim();
  }
  return "";
}

/**
 * Build a shared context for one sync run: tenant token, ensured field schema,
 * and a full snapshot of existing records indexed by manga name (+ queue of empty rows).
 * Sharing the snapshot across rows avoids re-fetching schema/records per manga,
 * and in-run bookkeeping prevents empty-row collisions and duplicate inserts.
 */
export async function createFeishuSyncContext() {
  const token = await getFeishuTenantToken();
  const config = await getFeishuConfig();
  const { appToken, tableId } = config;

  if (!appToken || !tableId) {
    throw new Error("缺少 app_token 或 table_id，请检查设置");
  }

  // Read the records first: missing columns are only created once the table is known to be readable
  const records = await listAllRecords(token, appToken, tableId);
  const actualFields = await ensureRequiredFieldsExist(token, appToken, tableId);

  const byMangaName = new Map();
  const emptyQueue = [];

  for (const item of records) {
    const fields = item.fields || {};
    if (Object.keys(fields).length === 0) {
      emptyQueue.push(item.record_id);
      continue;
    }
    const nameVal = extractRecordMangaName(fields);
    if (nameVal) {
      const clean = nameVal.trim().toLowerCase();
      if (clean && !byMangaName.has(clean)) {
        byMangaName.set(clean, item.record_id);
      }
    }
  }

  return { token, appToken, tableId, actualFields, byMangaName, emptyQueue };
}

/**
 * Cached variant of createFeishuSyncContext().
 * Reuses the in-memory context for up to 60 seconds to avoid re-fetching
 * the token, field schema, and full record snapshot on every sync run.
 * Automatically invalidated when saveFeishuConfig() is called.
 */
export async function getOrCreateFeishuSyncContext() {
  if (_syncCtxCache && Date.now() - _syncCtxCacheAt < SYNC_CTX_TTL) {
    return _syncCtxCache;
  }
  _syncCtxCache = await createFeishuSyncContext();
  _syncCtxCacheAt = Date.now();
  return _syncCtxCache;
}

/**
 * Drop the cached snapshot so the next sync re-reads the table.
 * Needed after a failed write: the row may be gone, or the write may have landed anyway.
 */
function invalidateSyncContext() {
  _syncCtxCache = null;
  _syncCtxCacheAt = 0;
}

/**
 * Query existing records in Bitable to find row by manga name or locate an unused empty row
 */
export async function findRecordTarget(token, appToken, tableId, mangaName) {
  if (!mangaName) return { matchRecordId: null, emptyRecordId: null };

  const items = await listAllRecords(token, appToken, tableId);
  const cleanTarget = mangaName.trim().toLowerCase();

  let matchRecordId = null;
  let emptyRecordId = null;

  for (const item of items) {
    const fields = item.fields || {};

    if (Object.keys(fields).length === 0) {
      if (!emptyRecordId) emptyRecordId = item.record_id;
      continue;
    }

    const nameVal = extractRecordMangaName(fields);
    if (nameVal && nameVal.trim().toLowerCase() === cleanTarget) {
      matchRecordId = item.record_id;
      break;
    }
  }

  return { matchRecordId, emptyRecordId };
}

/**
 * Backward compatible export helper
 */
export async function findRecordByMangaName(token, appToken, tableId, mangaName) {
  const { matchRecordId } = await findRecordTarget(token, appToken, tableId, mangaName);
  return matchRecordId;
}

/**
 * Build dynamic Bitable fields payload matching real table schema
 */
export function buildSmartFieldsPayload(rowData, actualFields = null) {
  const participants = Array.isArray(rowData.participants) ? rowData.participants : [];
  // Member columns are only written when member data was actually loaded,
  // so a failed member fetch never blanks out existing 图源/参与人员 values
  const includeMembers = rowData.membersLoaded !== false;

  const defaultPayload = {
    "漫画名": String(rowData.mangaName || "").trim(),
    "最新话数": Number(rowData.latestChapter) || 0,
    "当前进行话数": Number(rowData.currentChapter) || 0,
    "状态": String(rowData.status || "待翻译"),
    "最后编辑日期": new Date(rowData.lastEditDate || Date.now()).getTime()
  };
  if (includeMembers) {
    defaultPayload["图源"] = String(rowData.creator || "");
    defaultPayload["参与人员 1"] = String(participants[0] || "");
    defaultPayload["参与人员 2"] = String(participants[1] || "");
    defaultPayload["参与人员 3"] = String(participants[2] || "");
    defaultPayload["参与人员 4"] = String(participants[3] || "");
  }

  if (!actualFields || !Array.isArray(actualFields) || actualFields.length === 0) {
    return defaultPayload;
  }

  const matchedPayload = {};

  const canonicalMap = [
    { key: "mangaName", aliases: MANGA_NAME_ALIASES, typeDefault: 1 },
    { key: "latestChapter", aliases: ["最新话数", "最新话", "上传最新话数"], typeDefault: 2 },
    { key: "currentChapter", aliases: ["当前进行话数", "进行中话数", "当前话数", "进行话数"], typeDefault: 2 },
    { key: "status", aliases: ["状态", "进度状态", "目前状态", "项目状态"], typeDefault: 1 },
    { key: "creator", aliases: ["图源", "创建人", "图源担当"], typeDefault: 1 },
    { key: "p1", aliases: ["参与人员 1", "参与人员1", "参与人员一"], typeDefault: 1 },
    { key: "p2", aliases: ["参与人员 2", "参与人员2", "参与人员二"], typeDefault: 1 },
    { key: "p3", aliases: ["参与人员 3", "参与人员3", "参与人员三"], typeDefault: 1 },
    { key: "p4", aliases: ["参与人员 4", "参与人员4", "参与人员四"], typeDefault: 1 },
    { key: "date", aliases: ["最后编辑日期", "编辑日期", "更新日期", "最后更新时间"], typeDefault: 5 }
  ];

  const getValueForCanonicalKey = (cKey) => {
    switch (cKey) {
      case "mangaName": return String(rowData.mangaName || "").trim();
      case "latestChapter": return rowData.latestChapter ?? 0;
      case "currentChapter": return rowData.currentChapter ?? 0;
      case "status": return String(rowData.status || "待翻译");
      case "creator": return includeMembers ? String(rowData.creator || "") : undefined;
      case "p1": return includeMembers ? String(participants[0] || "") : undefined;
      case "p2": return includeMembers ? String(participants[1] || "") : undefined;
      case "p3": return includeMembers ? String(participants[2] || "") : undefined;
      case "p4": return includeMembers ? String(participants[3] || "") : undefined;
      case "date": {
        const d = new Date(rowData.lastEditDate || Date.now());
        return isNaN(d.getTime()) ? Date.now() : d.getTime();
      }
      default: return "";
    }
  };

  for (const fieldSchema of actualFields) {
    const fname = fieldSchema.field_name;
    const ftype = fieldSchema.type;
    const fnameClean = fname.replace(/\s+/g, "").toLowerCase();

    for (const cGroup of canonicalMap) {
      const isMatch = cGroup.aliases.some(alias => {
        const aliasClean = alias.replace(/\s+/g, "").toLowerCase();
        return fnameClean === aliasClean;
      });

      if (isMatch) {
        let val = getValueForCanonicalKey(cGroup.key);
        if (val === undefined) break; // members not loaded -> keep the existing cell value untouched
        if (ftype === 2) {
          val = Number(val) || 0;
        } else if (ftype === 5) {
          if (typeof val === "string") {
            const parsed = new Date(val).getTime();
            val = isNaN(parsed) ? Date.now() : parsed;
          }
        } else if (ftype === 1) {
          val = String(val);
        }
        matchedPayload[fname] = val;
        break;
      }
    }
  }

  return Object.keys(matchedPayload).length > 0 ? matchedPayload : defaultPayload;
}

/**
 * Upsert a single manga status row to Feishu Bitable
 * @param {Object} rowData - Formatted row data object
 * @param {Object|null} ctx - Shared context from createFeishuSyncContext(); built on demand when omitted
 */
export async function syncMangaToFeishu(rowData, ctx = null) {
  if (!rowData || !rowData.mangaName) {
    throw new Error("缺少有效的漫画数据，无法同步到飞书");
  }

  const context = ctx || await createFeishuSyncContext();
  const { token, appToken, tableId, actualFields } = context;

  const fieldsPayload = buildSmartFieldsPayload(rowData, actualFields);

  // Match by manga name first, otherwise reuse a pre-allocated empty row
  const cleanTarget = rowData.mangaName.trim().toLowerCase();
  const matchRecordId = context.byMangaName.get(cleanTarget) || null;
  const emptyRecordId = (!matchRecordId && context.emptyQueue.length > 0) ? context.emptyQueue[0] : null;
  const targetRecordId = matchRecordId || emptyRecordId;

  if (targetRecordId) {
    // Update existing or overwrite pre-allocated empty row
    const updateUrl = `https://open.feishu.cn/open-apis/bitable/v1/apps/${appToken}/tables/${tableId}/records/${targetRecordId}`;
    const res = await fetch(updateUrl, {
      method: "PUT",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json; charset=utf-8"
      },
      body: JSON.stringify({ fields: fieldsPayload })
    });

    const resJson = await res.json();
    if (resJson.code !== 0) {
      throw new Error(`飞书更新记录失败 (错误码 ${resJson.code}): ${resJson.msg || "未知错误"}`);
    }
    // Register the write so later rows in the same run never reuse this row
    if (!matchRecordId) {
      context.emptyQueue.shift();
      context.byMangaName.set(cleanTarget, targetRecordId);
    }
    return { action: "updated", recordId: targetRecordId, mangaName: rowData.mangaName };
  } else {
    // Insert new row if no empty rows left
    const insertUrl = `https://open.feishu.cn/open-apis/bitable/v1/apps/${appToken}/tables/${tableId}/records`;
    const res = await fetch(insertUrl, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json; charset=utf-8"
      },
      body: JSON.stringify({ fields: fieldsPayload })
    });

    const resJson = await res.json();
    if (resJson.code !== 0) {
      throw new Error(`飞书新增记录失败 (错误码 ${resJson.code}): ${resJson.msg || "未知错误"}`);
    }
    const newRecordId = resJson.data?.record?.record_id;
    if (newRecordId) {
      context.byMangaName.set(cleanTarget, newRecordId);
    }
    return { action: "created", recordId: newRecordId, mangaName: rowData.mangaName };
  }
}

/**
 * Batch upsert all manga rows into Feishu Bitable in at most 2 HTTP requests
 * (one batch_update for existing/empty rows, one batch_create for brand-new rows).
 *
 * @param {Array}  rows - Manga row objects produced by buildFeishuRowsFromProjects()
 * @param {Object} ctx  - Shared sync context from getOrCreateFeishuSyncContext()
 * @returns {{ successCount: number, firstErrorMsg: string, results: Array }}
 */
export async function batchUpsertMangasToFeishu(rows, ctx) {
  if (!rows || rows.length === 0) {
    return { successCount: 0, firstErrorMsg: "", results: [] };
  }

  const { token, appToken, tableId, actualFields } = ctx;

  // Partition rows into those with an existing record and those that need creation
  const toUpdate = []; // { record_id, fields, mangaName, cleanTarget }
  const toCreate = []; // { fields, mangaName, cleanTarget }
  const pending = new Map(); // cleanTarget -> entry, so one batch never writes the same manga twice
  let usedEmptyCount = 0;

  for (const row of rows) {
    if (!row || !row.mangaName) continue;
    const fieldsPayload = buildSmartFieldsPayload(row, actualFields);
    const cleanTarget = row.mangaName.trim().toLowerCase();

    if (pending.has(cleanTarget)) {
      pending.get(cleanTarget).fields = fieldsPayload;
      continue;
    }

    const entry = { fields: fieldsPayload, mangaName: row.mangaName, cleanTarget };
    pending.set(cleanTarget, entry);

    // Match by manga name first, otherwise reuse a pre-allocated empty row.
    // The snapshot itself is only updated after the write succeeds.
    const recordId = ctx.byMangaName.get(cleanTarget) || ctx.emptyQueue[usedEmptyCount];
    if (!recordId) {
      toCreate.push(entry);
      continue;
    }
    if (!ctx.byMangaName.has(cleanTarget)) usedEmptyCount++;
    entry.record_id = recordId;
    toUpdate.push(entry);
  }

  const results = [];
  let successCount = 0;
  let firstErrorMsg = "";

  // ── Batch update (existing rows + empty-row rewrites) ──────────────────────
  if (toUpdate.length > 0) {
    try {
      const updateUrl = `https://open.feishu.cn/open-apis/bitable/v1/apps/${appToken}/tables/${tableId}/records/batch_update`;
      const res = await fetch(updateUrl, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json; charset=utf-8"
        },
        body: JSON.stringify({
          records: toUpdate.map(r => ({ record_id: r.record_id, fields: r.fields }))
        })
      });
      const resJson = await res.json();
      if (resJson.code !== 0) {
        const errMsg = `飞书批量更新失败 (错误码 ${resJson.code}): ${resJson.msg || "未知错误"}`;
        if (!firstErrorMsg) firstErrorMsg = errMsg;
        for (const r of toUpdate) results.push({ success: false, mangaName: r.mangaName, error: errMsg });
      } else {
        successCount += toUpdate.length;
        ctx.emptyQueue.splice(0, usedEmptyCount);
        for (const r of toUpdate) {
          ctx.byMangaName.set(r.cleanTarget, r.record_id);
          results.push({ action: "updated", success: true, recordId: r.record_id, mangaName: r.mangaName });
        }
      }
    } catch (e) {
      if (!firstErrorMsg) firstErrorMsg = e.message;
      for (const r of toUpdate) results.push({ success: false, mangaName: r.mangaName, error: e.message });
    }
  }

  // ── Batch create (brand-new rows) ──────────────────────────────────────────
  if (toCreate.length > 0) {
    try {
      const createUrl = `https://open.feishu.cn/open-apis/bitable/v1/apps/${appToken}/tables/${tableId}/records/batch_create`;
      const res = await fetch(createUrl, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json; charset=utf-8"
        },
        body: JSON.stringify({
          records: toCreate.map(r => ({ fields: r.fields }))
        })
      });
      const resJson = await res.json();
      if (resJson.code !== 0) {
        const errMsg = `飞书批量新建失败 (错误码 ${resJson.code}): ${resJson.msg || "未知错误"}`;
        if (!firstErrorMsg) firstErrorMsg = errMsg;
        for (const r of toCreate) results.push({ success: false, mangaName: r.mangaName, error: errMsg });
      } else {
        const createdRecords = resJson.data?.records || [];
        successCount += toCreate.length;
        toCreate.forEach((r, i) => {
          const newRecordId = createdRecords[i]?.record_id;
          if (newRecordId) ctx.byMangaName.set(r.cleanTarget, newRecordId);
          else invalidateSyncContext();
          results.push({ action: "created", success: true, recordId: newRecordId, mangaName: r.mangaName });
        });
      }
    } catch (e) {
      if (!firstErrorMsg) firstErrorMsg = e.message;
      for (const r of toCreate) results.push({ success: false, mangaName: r.mangaName, error: e.message });
    }
  }

  if (firstErrorMsg) invalidateSyncContext();

  return { successCount, firstErrorMsg, results };
}
