import assert from "node:assert/strict";
import { parseProjectUrl, resolveProjectId } from "../utils/moetranApi.js";

const P = "a".repeat(24);
const FILE = "c".repeat(24);
const FILE_2 = "e".repeat(24);
const TARGET = "d".repeat(24);
const SITE = "https://moetran.com";
let passed = 0;
const check = (actual, expected, name) => {
  assert.deepEqual(actual, expected, name);
  passed++;
};

// 项目页
check(parseProjectUrl(`${SITE}/dashboard/projects/${P}`), { projectId: P }, "项目页");
check(parseProjectUrl(`${SITE}/dashboard/projects/${P}/setting/base`), { projectId: P }, "项目设置页");
check(parseProjectUrl(`${SITE}/dashboard/teams/${FILE}/projects/${P}?page=2`), { projectId: P }, "团队下的项目页");
check(parseProjectUrl(`${SITE}/workspace/${P}`), { projectId: P }, "workspace");
check(parseProjectUrl(`${SITE}/editor/${P}`), { projectId: P }, "editor");
check(parseProjectUrl(`https://www.moetran.com/dashboard/projects/${P}`), { projectId: P }, "子域名");
// 翻译页
check(parseProjectUrl(`${SITE}/image-translator/${FILE}-${TARGET}`), { fileId: FILE, targetId: TARGET }, "翻译页");
// 不属于任何项目
for (const url of [null, "", "about:blank", `${SITE}/`, `${SITE}/dashboard/projects`, `${SITE}/image-translator/123-456`,
  `https://example.com/projects/${P}`, `https://notmoetran.com/projects/${P}`]) {
  check(parseProjectUrl(url), null, `不是项目页: ${url}`);
}

// 翻译页查询所属项目
const session = {};
const requests = [];
let status = 200;
globalThis.chrome = {
  cookies: { get: async () => ({ value: "t" }) },
  storage: { session: { get: async (key) => ({ [key]: session[key] }), set: async (items) => { Object.assign(session, items); } } }
};
globalThis.fetch = async (url) => {
  requests.push(new URL(url).pathname);
  return new Response(JSON.stringify(status === 200 ? { id: FILE, project_id: P } : {}), { status });
};

check(await resolveProjectId(`${SITE}/dashboard/projects/${P}`), P, "项目页不需要查询");
check(requests, [], "项目页没有请求");
status = 500;
await assert.rejects(resolveProjectId(`${SITE}/image-translator/${FILE}-${TARGET}`)); passed++;
status = 200;
check(await resolveProjectId(`${SITE}/image-translator/${FILE}-${TARGET}`), P, "失败后可以重新查询");
check(await resolveProjectId(`${SITE}/image-translator/${FILE_2}-${TARGET}`), P, "切换图片");
check(requests, [`/v1/files/${FILE}`, `/v1/files/${FILE}`], "切换图片不再请求");
check(await resolveProjectId(`${SITE}/dashboard`), null, "其他页面");

console.log(`全部 ${passed} 项项目地址识别检查通过 ✅`);
