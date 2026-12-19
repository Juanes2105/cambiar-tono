// Servidor estático mínimo que publica dist/ dentro de una subcarpeta, como GitHub Pages.
const http = require('http'), fs = require('fs'), path = require('path');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
module.exports = function servir(dir, puerto, prefijo = '/cambiar-tono/') {
  return new Promise((ok) => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent(req.url.split('?')[0]);
      if (!u.startsWith(prefijo)) { res.writeHead(404); return res.end(); }
      let f = path.join(dir, u.slice(prefijo.length));
      if (f.endsWith(path.sep) || u === prefijo) f = path.join(f, 'index.html');
      fs.readFile(f, (err, data) => {
        if (err) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' });
        res.end(data);
      });
    }).listen(puerto, () => ok(srv));
  });
};
