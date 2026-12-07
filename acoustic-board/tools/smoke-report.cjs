/*
 * smoke-report.cjs — 用 jsdom 加载 report/ 真实产物，验证：
 *  数据/引擎加载、各区块渲染、网络边数、音频条目、扫频表 48 行、
 *  点击边触发自定义实时求解并更新徽章。
 * 用法：先 node tools/build-report.cjs，再 node tools/smoke-report.cjs
 */
const path = require('path');
const fs = require('fs');
const { JSDOM, VirtualConsole } = require(path.join(__dirname, 'verify-pkg', 'node_modules', 'jsdom'));

const repDir = path.join(__dirname, '..', 'report');
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => errors.push('jsdomError: ' + (e.detail && e.detail.stack ? e.detail.stack : e.message)));
vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));

const html = fs.readFileSync(path.join(repDir, 'index.html'), 'utf8');
const dom = new JSDOM(html, { url: 'file://' + path.join(repDir, 'index.html'), runScripts: 'outside-only', virtualConsole: vc });
const { window } = dom;
window.addEventListener('error', e => errors.push('window.error: ' + e.message));

function evalFile(f) { window.eval(fs.readFileSync(path.join(repDir, f), 'utf8')); }
evalFile('acoustic-engine.js');
evalFile('report-data.js');
evalFile('app.js');

const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  if (window.document.readyState === 'loading') {
    await new Promise(res => window.document.addEventListener('DOMContentLoaded', res));
  }
  await sleep(300);

  const doc = window.document;
  const checks = [];
  const check = (name, cond, info) => { checks.push({ name, pass: !!cond, info: info || '' }); if (!cond) errors.push('CHECK FAIL: ' + name + ' ' + (info || '')); };

  check('REPORT_DATA loaded', !!window.REPORT_DATA && !!window.REPORT_DATA.curves.A2);
  check('AcousticEngine loaded', !!window.AcousticEngine && typeof window.AcousticEngine.solveTransfer === 'function');
  check('metrics rows', doc.querySelectorAll('#metrics-table tbody tr').length >= 3, doc.querySelectorAll('#metrics-table tbody tr').length + ' rows');
  check('network svg', !!doc.querySelector('#network-svg svg'));
  check('edge elements = 205', doc.querySelectorAll('#network-svg .edge').length === 205, doc.querySelectorAll('#network-svg .edge').length + '');
  check('node dots', doc.querySelectorAll('#network-svg .node-dot').length >= 70, doc.querySelectorAll('#network-svg .node-dot').length + '');
  check('loop options >= 260', doc.querySelectorAll('#loop-select option').length >= 260, doc.querySelectorAll('#loop-select option').length + '');
  check('audio items', doc.querySelectorAll('#audio-groups audio').length >= 14, doc.querySelectorAll('#audio-groups audio').length + '');
  check('response chart paths', doc.querySelectorAll('#resp-chart path').length >= 2, doc.querySelectorAll('#resp-chart path').length + '');
  check('uncertainty band polygon', !!doc.querySelector('#unc-chart polygon'));
  check('sweep table 48 rows', doc.querySelectorAll('#sweep-table tbody tr').length === 48, doc.querySelectorAll('#sweep-table tbody tr').length + '');
  check('build links', doc.querySelectorAll('#build-content a').length >= 10, doc.querySelectorAll('#build-content a').length + '');
  check('kpi cards', doc.querySelectorAll('#summary-cards .kpi').length === 5);
  check('loop rank items', doc.querySelectorAll('#loop-rank .rank-item').length >= 8, doc.querySelectorAll('#loop-rank .rank-item').length + '');

  // 交互：点击第一条边（H->D），触发自定义实时求解
  const edge = doc.querySelector('#network-svg .edge[data-edge]');
  const eid = edge.getAttribute('data-edge');
  const before = window.REPORT_DATA.network.edges[+eid];
  edge.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  await sleep(500); // debounce 120ms + 求解
  const badgeText = doc.querySelector('#resp-badges').textContent;
  check('edge click -> custom live badge', /自定义/.test(badgeText), badgeText.slice(0, 80));
  check('arr button custom active', !!doc.querySelector('#resp-arr-buttons .btn.active[data-arr="custom"]'));

  // 交互：选择一个回路
  const sel = doc.querySelector('#loop-select');
  sel.value = 'face:T0';
  sel.dispatchEvent(new window.Event('change', { bubbles: true }));
  await sleep(100);
  check('loop chart rendered', doc.querySelectorAll('#loop-chart svg').length === 2, doc.querySelectorAll('#loop-chart svg').length + '');
  check('loop highlight lines', doc.querySelectorAll('#network-svg line[stroke="#d63384"]').length >= 2);

  // 节点选择 -> kit 面板
  const node = doc.querySelector('#network-svg .node-dot[data-node]');
  node.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  await sleep(50);
  check('node kit buttons', doc.querySelectorAll('#node-panel [data-kit]').length === 4, doc.querySelectorAll('#node-panel [data-kit]').length + '');

  console.log('\n=== report smoke checks ===');
  for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'}  ${c.name}${c.info ? '  [' + c.info + ']' : ''}`);
  if (errors.length) { console.log('\n--- errors ---'); errors.slice(0, 20).forEach(e => console.log(e)); }
  const failed = checks.filter(c => !c.pass).length;
  console.log(`\n${checks.length - failed}/${checks.length} checks passed; ${errors.length} runtime errors`);
  process.exit(failed === 0 && errors.length === 0 ? 0 : 1);
})().catch(e => { console.error('smoke crashed', e); process.exit(2); });
