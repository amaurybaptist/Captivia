/**
 * Sert l'export de l'app (`out/`) comme la WebView de Capacitor : les fichiers tels quels, et
 * `index.html` RACINE (l'amorce) pour toute URL sans extension.
 *
 * Prérequis : `NEXT_PUBLIC_API_URL=http://127.0.0.1:4010 npm run build:mobile`.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const OUT = path.resolve(import.meta.dirname, '..', '..', process.env.MOBILE_OUT || 'out');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
};

if (!fs.existsSync(path.join(OUT, 'index.html'))) {
  console.error('[e2e] Export absent : lancez NEXT_PUBLIC_API_URL=http://127.0.0.1:4010 npm run build:mobile');
  process.exit(1);
}

http
  .createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const extension = path.extname(pathname);
    const file = path.join(OUT, extension ? pathname : 'index.html');
    if (!file.startsWith(OUT) || !fs.existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  })
  .listen(Number(process.env.PORT || 3110), '127.0.0.1');
