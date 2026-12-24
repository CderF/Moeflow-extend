/**
 * Node checks for the Feishu sync write path, run against an in-memory fake Bitable (no network).
 * Run: node tests/feishu-sync-check.mjs
 */
import assert from "node:assert/strict";
import { saveFeishuConfig, getOrCreateFeishuSyncContext, batchUpsertMangasToFeishu } from "../utils/feishuSync.js";

const COLUMNS = ["漫画名", "最新话数", "当前进行话数", "状态", "图源", "参与人员 1", "参与人员 2", "参与人员 3", "参与人员 4", "最后编辑日期"];
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

let store, table, fault, writes, authCount;

globalThis.chrome = {
  storage: {
    local: {
      get: async (key) => ({ [key]: store[key] }),
      set: async (obj) => { Object.assign(store, obj); },
      remove: async (key) => { delete store[key]; }
    }
  }
};

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  const op = url.pathname.split("/").pop();
  const isWrite = init.method === "POST" && op !== "internal";
  const target = isWrite ? op : (op === "internal" ? "auth" : `list-${op}`);
  if (isWrite) writes.push(op);
  if (target === "auth") {
    authCount++;
    return json({ code: 0, tenant_access_token: `token-${authCount}`, expire: 7200 });
  }

  const hit = fault && fault.on === target && (fault.page === undefined || fault.page === Number(url.searchParams.get("page_token") || 0));
  if (hit && !fault.afterWrite) {
    if (fault.offline) throw new TypeError("Failed to fetch");
    return json(fault.body, fault.status);
  }

  if (target === "list-fields") {
    return json({ code: 0, data: { items: table.columns.map((name) => ({ field_name: name, type: name.includes("话数") ? 2 : name.includes("日期") ? 5 : 1 })) } });
  }
  if (target === "list-records") {
    const page = Number(url.searchParams.get("page_token") || 0);
    const size = table.pageSize;
    const items = table.rows.slice(page * size, (page + 1) * size).map((r) => ({ ...r }));
    const has_more = (page + 1) * size < table.rows.length;
    return json({ code: 0, data: { items: items.length ? items : undefined, has_more, page_token: has_more ? String(page + 1) : undefined } });
  }

  const body = JSON.parse(init.body);
  if (op === "fields") {
    table.columns.push(body.field_name);
    return json({ code: 0, data: { field: { field_name: body.field_name, type: body.type } } });
  }
  const records = body.records.map((r) => {
    if (op === "batch_update") return Object.assign(table.rows.find((x) => x.record_id === r.record_id), { fields: r.fields });
    const row = { record_id: `new${table.rows.length}`, fields: r.fields };
    table.rows.push(row);
    return row;
  });
  if (hit && fault.afterWrite) throw new TypeError("Failed to fetch");
  return json({ code: 0, data: { records } });
};

const manga = (name) => ({ record_id: `id-${name}`, fields: { "漫画名": name } });
const row = (mangaName) => ({ mangaName, latestChapter: 2, currentChapter: 1, status: "翻译中", creator: "", participants: [] });
const sync = async (...names) => batchUpsertMangasToFeishu(names.map(row), await getOrCreateFeishuSyncContext());
const countRows = (name) => table.rows.filter((r) => r.fields["漫画名"] === name).length;

let passed = 0;
async function check(name, rows, fn) {
  store = {};
  table = { columns: [...COLUMNS], rows, pageSize: 500 };
  fault = null;
  writes = [];
  authCount = 0;
  await saveFeishuConfig({ appId: "a", appSecret: "b", appToken: "c", tableId: "d" });
  await fn();
  passed++;
  console.log(`✓ ${name}`);
}

const READ_FAULTS = {
  "限流": { status: 429, body: { code: 99991400, msg: "request trigger frequency limit" } },
  "权限错误": { status: 200, body: { code: 1254302, msg: "The role has no permissions" } },
  "断网": { offline: true }
};
for (const [label, f] of Object.entries(READ_FAULTS)) {
  await check(`读取记录${label}: 中止且不写入, 恢复后不产生重复行`, [manga("甲")], async () => {
    fault = { on: "list-records", ...f };
    await assert.rejects(sync("甲", "乙"), /读取飞书.*失败.*中止/);
    assert.deepEqual(writes, []);
    fault = null;
    assert.equal((await sync("甲", "乙")).successCount, 2);
    assert.equal(countRows("甲"), 1);
    assert.equal(countRows("乙"), 1);
  });
}

await check("第二页读取失败: 中止且不写入", [manga("甲"), manga("乙")], async () => {
  table.pageSize = 1;
  fault = { on: "list-records", page: 1, ...READ_FAULTS["限流"] };
  await assert.rejects(sync("乙"), /中止/);
  assert.deepEqual(writes, []);
});

await check("表格超过读取上限: 中止而不是忽略剩余行", Array.from({ length: 101 }, (_, i) => manga(`漫画${i}`)), async () => {
  table.pageSize = 1;
  await assert.rejects(sync("漫画100"), /中止/);
  assert.deepEqual(writes, []);
});

await check("读取列信息失败: 中止且不新建列", [manga("甲")], async () => {
  fault = { on: "list-fields", ...READ_FAULTS["限流"] };
  await assert.rejects(sync("甲"), /中止/);
  assert.deepEqual(writes, []);
});

await check("无法创建漫画名列: 中止且不写入记录", [], async () => {
  table.columns = table.columns.filter((c) => c !== "漫画名");
  fault = { on: "fields", status: 200, body: { code: 1254302, msg: "no permission" } };
  await assert.rejects(sync("甲"), /漫画名/);
  assert.ok(!writes.includes("batch_create"));
});

const NO_PERMISSION = { on: "fields", status: 200, body: { code: 1254302, msg: "no permission" } };
for (const alias of ["漫画名称", "漫画", "项目名称", "项目名"]) {
  await check(`漫画名使用别名列「${alias}」且无法建列: 正常同步, 不产生重复行`, [{ record_id: "id-甲", fields: { "项目状态": "翻译中", "漫画链接": "x", [alias]: "甲" } }], async () => {
    table.columns = ["项目状态", "漫画链接", alias, ...COLUMNS.filter((c) => c !== "漫画名")];
    fault = NO_PERMISSION;
    for (let i = 0; i < 2; i++) {
      assert.equal((await sync("甲", "乙")).successCount, 2);
      await saveFeishuConfig(store.feishuConfig); // drop the snapshot so the names are read back from the table
    }
    assert.deepEqual(table.rows.map((r) => r.fields[alias]), ["甲", "乙"]);
  });
}

await check("只有不会写入漫画名的「名称」列且无法建列: 中止且不写入记录", [], async () => {
  table.columns = table.columns.map((c) => (c === "漫画名" ? "名称" : c));
  fault = NO_PERMISSION;
  await assert.rejects(sync("甲"), /漫画名/);
  assert.ok(!writes.includes("batch_create"));
});

await check("Token 失效: 中止并在下次同步时重新鉴权", [manga("甲")], async () => {
  fault = { on: "list-records", status: 400, body: { code: 99991663, msg: "Invalid access token" } };
  await assert.rejects(sync("甲"), /中止/);
  fault = null;
  await sync("甲");
  assert.equal(authCount, 2);
  assert.equal(countRows("甲"), 1);
});

await check("表格为空: 正常新增, 连续同步两次仍只有一行", [], async () => {
  assert.equal((await sync("甲")).results[0].action, "created");
  assert.equal((await sync("甲")).results[0].action, "updated");
  assert.equal(countRows("甲"), 1);
});

await check("占用空行失败: 不记入快照, 下次重试成功", [{ record_id: "empty", fields: {} }], async () => {
  fault = { on: "batch_update", status: 200, body: { code: 1254043, msg: "RecordIdNotFound" } };
  const ctx = await getOrCreateFeishuSyncContext();
  const failed = await batchUpsertMangasToFeishu([row("甲")], ctx);
  assert.equal(failed.successCount, 0);
  assert.equal(ctx.byMangaName.has("甲"), false);
  assert.deepEqual(ctx.emptyQueue, ["empty"]);
  fault = null;
  assert.equal((await sync("甲")).successCount, 1);
  assert.equal(table.rows.length, 1);
  assert.equal(countRows("甲"), 1);
});

await check("目标行已被删除: 首次失败, 下次重新读取表格后新增", [manga("甲")], async () => {
  await getOrCreateFeishuSyncContext();
  table.rows = [];
  fault = { on: "batch_update", status: 200, body: { code: 1254043, msg: "RecordIdNotFound" } };
  assert.equal((await sync("甲")).successCount, 0);
  fault = null;
  assert.equal((await sync("甲")).results[0].action, "created");
  assert.equal(countRows("甲"), 1);
});

await check("新增已写入但响应丢失: 下次同步不重复新增", [], async () => {
  fault = { on: "batch_create", afterWrite: true };
  assert.equal((await sync("甲")).successCount, 0);
  fault = null;
  assert.equal((await sync("甲")).results[0].action, "updated");
  assert.equal(countRows("甲"), 1);
});

await check("同一批次中的同名漫画只写入一行", [], async () => {
  await sync("ABC", "abc");
  assert.equal(table.rows.length, 1);
});

console.log(`\n全部 ${passed} 项飞书同步检查通过 ✅`);
