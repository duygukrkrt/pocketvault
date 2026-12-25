// Bağımlılıksız küçük statik sunucu: uçtan uca testler uygulamayı buradan açar.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const port = Number(process.env.PORT) || 4173;
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.png': 'image/png',
};
// Yalnızca uygulamanın kendi dosyaları sunulur (testler, node_modules vb. değil)
const allowed = new Set(['index.html', 'style.css', 'theme.js', 'logic.js', 'app.js', 'sw.js', 'manifest.webmanifest', 'icon.svg']);
const fontFile = /^fonts\/[\w-]+\.woff2$/;
const iconFile = /^icons\/[\w-]+\.png$/;

http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html';
  if (!allowed.has(name) && !fontFile.test(name) && !iconFile.test(name)) { res.writeHead(404); res.end('Bulunamadı'); return; }
  fs.readFile(path.join(root, name), (err, data) => {
    if (err) { res.writeHead(404); res.end('Bulunamadı'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(name)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(port, () => console.log(`http://localhost:${port}`));
