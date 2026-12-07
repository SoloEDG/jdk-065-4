/*
 * verify-fidelity.cjs — 用 esbuild 打包工坊项目【原始】seed.ts/subdivide.ts，
 * 与 acoustic-board/src/quasi-network.js 的移植逐砖比对（id/kind/depth/坐标/边键多重集）。
 * 结果写 out/data/network-fidelity.json。
 */
const path = require('path');
const fs = require('fs');
const esbuild = require(path.join(__dirname, 'verify-pkg', 'node_modules', 'esbuild'));
const QN = require(path.join(__dirname, '..', 'src', 'quasi-network.js'));

const projectRoot = path.resolve(__dirname, '..', '..'); // jdk-065-0-1代码生成-4/
const entry = path.join(__dirname, 'verify-entry.ts');
const out = path.join(__dirname, 'verify-pkg', 'original-tiling.mjs');

const redirectBarrel = {
  name: 'redirect-tiles-barrel-to-leaf',
  setup(build) {
    build.onResolve({ filter: /^\.\.\/\.\.\/tiles$/ }, args => {
      if (args.importer.replace(/\\/g, '/').includes('features/growth/model/seed.ts')) {
        return { path: path.join(projectRoot, 'src', 'features', 'tiles', 'lib', 'subdivide.ts') };
      }
      return undefined;
    });
  },
};

function edgeKeys(tiles) {
  const out = [];
  for (const t of tiles) {
    for (let i = 0; i < 3; i++) {
      const a = t.points[i], b = t.points[(i + 1) % 3];
      const ka = a.x.toFixed(6) + ',' + a.y.toFixed(6);
      const kb = b.x.toFixed(6) + ',' + b.y.toFixed(6);
      out.push([ka, kb].sort().join('|'));
    }
  }
  return out.sort();
}

(async () => {
  await esbuild.build({
    entryPoints: [entry], bundle: true, format: 'esm', platform: 'node',
    outfile: out, plugins: [redirectBarrel], logLevel: 'warning',
  });
  const orig = await import('file://' + out.replace(/\\/g, '/'));
  const reports = [];
  let allOk = true;
  for (const gen of [2, 3]) {
    const tOrig = orig.makeTiling(gen);
    const tPort = QN.makeTiling(gen);
    let pointMismatch = 0, idMismatch = 0, kindMismatch = 0, depthMismatch = 0;
    const n = Math.max(tOrig.length, tPort.length);
    for (let i = 0; i < n; i++) {
      const a = tOrig[i], b = tPort[i];
      if (!a || !b) { pointMismatch += 99; continue; }
      if (a.id !== b.id) idMismatch++;
      if (a.kind !== b.kind) kindMismatch++;
      if (a.depth !== b.depth) depthMismatch++;
      for (let j = 0; j < 3; j++) {
        if (Math.abs(a.points[j].x - b.points[j].x) > 1e-12 || Math.abs(a.points[j].y - b.points[j].y) > 1e-12) pointMismatch++;
      }
    }
    const ko = edgeKeys(tOrig), kp = edgeKeys(tPort);
    const edgeMultisetIdentical = ko.length === kp.length && ko.every((k, i) => k === kp[i]);
    const ok = pointMismatch === 0 && idMismatch === 0 && kindMismatch === 0 && depthMismatch === 0 && edgeMultisetIdentical;
    allOk = allOk && ok;
    const rep = {
      generation: gen, sourceTiles: tOrig.length, portTiles: tPort.length,
      idMismatch, kindMismatch, depthMismatch, pointCoordinateMismatches: pointMismatch,
      rawEdgeKeyMultisetIdentical: edgeMultisetIdentical, rawEdgeCount: ko.length,
      identical: ok,
    };
    reports.push(rep);
    console.log(`gen${gen}: tiles=${tOrig.length} identical=${ok} (id=${idMismatch} kind=${kindMismatch} depth=${depthMismatch} points=${pointMismatch} edges=${edgeMultisetIdentical})`);
  }
  fs.writeFileSync(path.join(__dirname, '..', 'out', 'data', 'network-fidelity.json'),
    JSON.stringify({ verifiedAt: new Date().toISOString(), projectRoot, method: 'esbuild bundle original seed.ts with barrel redirected to subdivide.ts; tile-by-tile comparison', allIdentical: allOk, reports }, null, 1));
  console.log('fidelity report -> out/data/network-fidelity.json ; ALL IDENTICAL =', allOk);
  process.exit(allOk ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
