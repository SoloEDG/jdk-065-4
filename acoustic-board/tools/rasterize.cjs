/* rasterize.cjs — QA 用：把 SVG 栅格化为 PNG（依赖装在 tools/verify-pkg） */
const path = require('path');
const fs = require('fs');
const { Resvg } = require(path.join(__dirname, 'verify-pkg', 'node_modules', '@resvg', 'resvg-js'));
const [,, inFile, outFile, scaleArg] = process.argv;
const svg = fs.readFileSync(inFile, 'utf8');
const fontOpt = { loadSystemFonts: true };
if (process.env.QA_FONT) fontOpt.fontFiles = [process.env.QA_FONT];
const resvg = new Resvg(svg, { fitTo: { mode: 'zoom', value: +(scaleArg || 1.5) }, font: fontOpt });
const png = resvg.render().asPng();
fs.writeFileSync(outFile, png);
console.log('wrote', outFile, png.length, 'bytes');
