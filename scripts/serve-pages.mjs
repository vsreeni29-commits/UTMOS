#!/usr/bin/env node
/**
 * Serve the browser-only build (web/dist-pages) the way GitHub Pages does, to try it locally:
 * files under /UTMOS/, and 404.html (a copy of the app) for any other path, with status 404.
 *
 *   npm run build:pages && npm run serve:pages     # then open http://127.0.0.1:4173/UTMOS/
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../web/dist-pages/', import.meta.url));
const base = process.env.UTMOS_BASE ?? '/UTMOS/';
const port = Number(process.env.PORT ?? 4173);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.map': 'application/json',
};

async function fileFor(urlPath) {
  if (!urlPath.startsWith(base)) return null;
  let rel = decodeURIComponent(urlPath.slice(base.length)) || 'index.html';
  if (rel.endsWith('/')) rel += 'index.html';
  const full = path.join(root, rel);
  if (!full.startsWith(root)) return null;
  try {
    return (await stat(full)).isFile() ? full : null;
  } catch {
    return null;
  }
}

createServer(async (req, res) => {
  const urlPath = new URL(req.url ?? '/', 'http://local').pathname;
  const file = await fileFor(urlPath);
  const target = file ?? path.join(root, '404.html');
  try {
    const body = await readFile(target);
    res.writeHead(file ? 200 : 404, { 'Content-Type': TYPES[path.extname(target)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Build web/dist-pages first: npm run build:pages');
  }
}).listen(port, '127.0.0.1', () => console.log(`Browser-only build at http://127.0.0.1:${port}${base}`));
