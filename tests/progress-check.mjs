/**
 * Node assertion checks for progress and finished-status rules (no browser required).
 * Run: node tests/progress-check.mjs
 */
import assert from "node:assert/strict";
import {
  buildFeishuRowsFromProjects,
  calculateWorkStats,
  determineChapterStatus,
  formatSingleProjectStats
} from "../utils/moetranApi.js";

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`✓ ${name}`);
}

const mkProject = (source, translated, checked) => ({
  id: `${source}-${translated}-${checked}`,
  name: "第1话",
  sourceCount: source,
  translatedSourceCount: translated,
  checkedSourceCount: checked,
  status: 0,
  project_set: { name: "测试漫画" }
});

const cases = [
  { name: "996/1000 显示 99%，进行中", counts: [1000, 996, 996], progress: [99, 99], finished: false },
  { name: "翻译完成、校对 996/1000 仍为进行中", counts: [1000, 1000, 996], progress: [100, 99], finished: false },
  { name: "校对完成、翻译 996/1000 仍为进行中", counts: [1000, 996, 1000], progress: [99, 100], finished: false },
  { name: "1000/1000 显示 100%，已完成", counts: [1000, 1000, 1000], progress: [100, 100], finished: true },
  { name: "句数为 0 仍为进行中", counts: [0, 0, 0], progress: [0, 0], finished: false },
  { name: "29/100 不受浮点误差影响", counts: [100, 29, 29], progress: [29, 29], finished: false }
];

for (const { name, counts, progress, finished } of cases) {
  check(`单项目统计: ${name}`, () => {
    const stats = formatSingleProjectStats(mkProject(...counts));
    assert.deepEqual([stats.translationProgress, stats.proofreadProgress], progress);
    assert.equal(stats.isFinished, finished);
  });

  check(`统计面板与总体完成率: ${name}`, () => {
    const stats = calculateWorkStats([mkProject(...counts)]);
    const [item] = stats.projectList;
    assert.deepEqual([item.translationProgress, item.proofreadProgress], progress);
    assert.deepEqual([stats.overallTranslationProgress, stats.overallProofreadProgress], progress);
    assert.deepEqual([stats.finishedProjects, stats.activeProjects], finished ? [1, 0] : [0, 1]);
  });
}

check("飞书同步: 差几句时不会提前进入下一状态", () => {
  assert.equal(determineChapterStatus(1000, 996, 0), "翻译中");
  assert.equal(determineChapterStatus(1000, 1000, 996), "校对中");
  assert.equal(determineChapterStatus(1000, 1000, 1000), "已完成");

  const [row] = buildFeishuRowsFromProjects([mkProject(1000, 1000, 996)]);
  assert.equal(row.status, "校对中");
});

console.log(`\n全部 ${passed} 项进度与完成状态检查通过 ✅`);
