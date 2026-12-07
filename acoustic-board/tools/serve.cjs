#!/usr/bin/env node
/* serve.cjs — 零依赖静态服务器，根目录为 acoustic-board，便于试听/打开报告 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const PORT = process.env.PORT ? +process.env.PORT : 8090;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.png': 'image/png', '.ico': 'image/x-icon',
};
http.createServer((req, res) => {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);
  if (urlPath === '/') urlPath = '/report/index.html';
  let fp = path.normalize(path.join(root, urlPath));
  if (!fp.startsWith(root)) { res.writeHead(403); res.end('forbidden'); return; }
  fs.stat(fp, (err, st) => {
    if (!err && st.isDirectory()) fp = path.join(fp, 'index.html');
    fs.stat(fp, (err2, st2) => {
    if (err2 || !st2.isFile()) { res.writeHead(404); res.end('not found: ' + urlPath); return; }
    const ext = path.extname(fp).toLowerCase();
    res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
    res.setHeader('Accept-Ranges', 'bytes');
    const range = req.headers.range;
    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range);
      let start = m && m[1] ? +m[1] : 0;
      let end = m && m[2] ? +m[2] : st2.size - 1;
      if (start >= st2.size) { res.writeHead(416); res.end(); return; }
      res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${st2.size}`, 'Content-Length': end - start + 1 });
      fs.createReadStream(fp, { start, end }).pipe(res);
    } else {
      res.writeHead(200, { 'Content-Length': st2.size });
      fs.createReadStream(fp).pipe(res);
    }
    });
  });
}).listen(PORT, '127.0.0.1', () => {
  console.log(`声学样板服务已启动：\n  报告 http://127.0.0.1:${PORT}/report/\n  音频 http://127.0.0.1:${PORT}/out/audio/\n  拼装 http://127.0.0.1:${PORT}/fabrication/assembly-guide.md`);
});
