import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../docs/', import.meta.url));
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

export async function serve({ port = 0, base = '/' } = {}) {
  const server = createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (base !== '/' && pathname + '/' === base) {
        res.writeHead(308, { Location: base }).end();
        return;
      }
      if (!pathname.startsWith(base) || !['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(404).end();
        return;
      }
      const asset = resolve(root, pathname.slice(base.length) || 'index.html');
      if (!asset.startsWith(resolve(root) + sep)) {
        res.writeHead(404).end();
        return;
      }
      const info = await stat(asset);
      if (!info.isFile()) {
        res.writeHead(404).end();
        return;
      }

      res.writeHead(200, {
        'Content-Type': mime[extname(asset)] ?? 'application/octet-stream',
        'Content-Length': info.size,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': /\/(vendor|models)\//.test(asset) ? 'public, max-age=86400' : 'no-store',
      });
      if (req.method === 'HEAD') res.end();
      else createReadStream(asset).on('error', error => res.destroy(error)).pipe(res);
    } catch {
      res.writeHead(404).end();
    }
  });

  await new Promise((ready, reject) => server.once('error', reject).listen(port, '127.0.0.1', ready));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return { server, origin, url: origin + base };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await serve({ port: Number(process.env.PORT ?? 4173) });
  console.log(`Quasi-ID Redactor is available at ${url}`);
}
