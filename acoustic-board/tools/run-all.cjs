#!/usr/bin/env node
/* run-all.cjs — 一键复现整条管线（搜索耗时较长） */
const { execSync } = require('child_process');
const path = require('path');
const root = path.resolve(__dirname, '..');
const steps = [
  ['extract-network', 'node tools/extract-network.cjs'],
  ['design-search', 'node tools/design-search.cjs'],
  ['polish-design', 'node tools/polish-design.cjs'],
  ['final-feasibility', 'node tools/final-feasibility.cjs'],
  ['make-demo-a3', 'node tools/make-demo-a3.cjs'],
  ['solve-final', 'node tools/solve-final.cjs'],
  ['render-audio', 'node tools/render-audio.cjs'],
  ['make-figures', 'node tools/make-figures.cjs'],
  ['make-fabrication', 'node tools/make-fabrication.cjs'],
  ['build-report', 'node tools/build-report.cjs'],
];
for (const [name, cmd] of steps) {
  console.log(`\n========== ${name} ==========`);
  try { execSync(cmd, { cwd: root, stdio: 'inherit', env: process.env }); }
  catch (e) { console.error(`步骤 ${name} 失败:`, e.message); process.exit(1); }
}
console.log('\n全部完成。打开 report/index.html 或运行 node tools/serve.cjs');
