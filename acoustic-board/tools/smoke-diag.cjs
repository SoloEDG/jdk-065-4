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
window.addEventListener('error', e => errors.push('window.error: ' + e.message + ' @ ' + (e.error && e.error.stack)));
try { window.eval(fs.readFileSync(path.join(repDir, 'acoustic-engine.js'), 'utf8')); console.log('engine eval ok', !!window.AcousticEngine); } catch (e) { errors.push('engine eval threw: ' + e.stack); }
try { window.eval(fs.readFileSync(path.join(repDir, 'report-data.js'), 'utf8')); console.log('data eval ok', !!window.REPORT_DATA, 'curves', Object.keys(window.REPORT_DATA.curves)); } catch (e) { errors.push('data eval threw: ' + e.stack); }
try { window.eval(fs.readFileSync(path.join(repDir, 'app.js'), 'utf8')); console.log('app eval ok'); } catch (e) { errors.push('app eval threw: ' + e.stack); }
setTimeout(() => {
  const doc = window.document;
  console.log('readyState', doc.readyState);
  console.log('metrics rows', doc.querySelectorAll('#metrics-table tbody tr').length);
  console.log('routes rows', doc.querySelectorAll('#routes-table tbody tr').length);
  console.log('network svg', !!doc.querySelector('#network-svg svg'), 'edges', doc.querySelectorAll('#network-svg .edge').length);
  console.log('loop options', doc.querySelectorAll('#loop-select option').length);
  console.log('audio', doc.querySelectorAll('#audio-groups audio').length);
  console.log('resp paths', doc.querySelectorAll('#resp-chart path').length);
  console.log('sweep rows', doc.querySelectorAll('#sweep-table tbody tr').length);
  console.log('kpi', doc.querySelectorAll('#summary-cards .kpi').length);
  console.log('rank items', doc.querySelectorAll('#loop-rank .rank-item').length);
  console.log('build links', doc.querySelectorAll('#build-content a').length);
  console.log('\nERRORS:\n' + (errors.join('\n---\n') || 'none'));
  process.exit(0);
}, 500);
