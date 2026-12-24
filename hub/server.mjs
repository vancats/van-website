#!/usr/bin/env node
// VanCats 本地全栈预览服务器：零依赖，静态托管主站/子站/SDK，并把 /api/* 交给 bot/api-handler.mjs。
// 用法：node hub/server.mjs [--port 4321]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { createApiHandler } from './bot/api-handler.mjs';
import { SITES } from './js/catalog.js';

const HUB = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.resolve(HUB, '..');
const PROJECT = path.resolve(WEB, '..');

const LAWN_LOCAL = path.join(WEB, 'lawn-defense');
export const MOUNTS = [
  ['/sdk/', path.join(WEB, 'sdk')],
  ['/travel/', path.join(WEB, 'travel')],
  ['/pbz/', path.join(WEB, 'pbz')],
  ['/arcade/', path.join(WEB, 'arcade')],
  ['/pixel/', path.join(WEB, 'pixel')],
  ['/synth/', path.join(WEB, 'synth')],
  ['/oracle/', path.join(WEB, 'oracle')],
  ['/lawn-defense/', fs.existsSync(LAWN_LOCAL) ? LAWN_LOCAL : path.join(PROJECT, 'van-miniprogram', 'lawn-defense')],
  ['/', HUB]
];

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };
// 服务端源码与配置不对外暴露
const DENY = [/^\/(server\.mjs|functions\/|netlify\/|netlify\.toml|wrangler\.toml)/, /\/\.(git|env)/];

async function loadTelemetryCore() {
  try { return await import(pathToFileURL(path.join(WEB, 'sdk', 'telemetry-core.mjs')).href); } catch { return undefined; }
}

/** 解析请求路径到磁盘文件；越界返回 null（防路径穿越） */
export function resolveStatic(pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  if (decoded.includes('\0')) return null;
  for (const [prefix, root] of MOUNTS) {
    const bare = prefix.slice(0, -1);
    if (prefix !== '/' && decoded === bare) return { redirect: prefix };
    if (!decoded.startsWith(prefix)) continue;
    if (prefix === '/' && DENY.some((re) => re.test(decoded))) return null;
    const file = path.resolve(root, '.' + decoded.slice(prefix.length - 1));
    if (file !== root && !file.startsWith(root + path.sep)) return null;
    return { file, root, cors: prefix === '/sdk/' };
  }
  return null;
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', ...headers });
  res.end(body);
}

export async function startServer({ port = 4321, host = '127.0.0.1', quiet = false } = {}) {
  const telemetryCore = await loadTelemetryCore();
  const api = createApiHandler({ telemetryCore, env: process.env });

  const server = http.createServer(async (req, res) => {
    const origin = `http://${req.headers.host || `${host}:${port}`}`;
    let url;
    try { url = new URL(req.url, origin); } catch { return send(res, 400, 'Bad Request'); }
    try {
      if (url.pathname === '/feed.xml' || url.pathname === '/feed.json') url.pathname = '/api' + url.pathname; // 与线上静态 feed 一致
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        const chunks = [];
        if (!['GET', 'HEAD'].includes(req.method)) {
          let size = 0;
          for await (const c of req) { size += c.length; if (size > 1e6) return send(res, 413, 'Payload Too Large'); chunks.push(c); }
        }
        const request = new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
        const response = await api(request);
        res.writeHead(response.status, Object.fromEntries(response.headers));
        if (response.body) Readable.fromWeb(response.body).pipe(res); else res.end();
        return;
      }
      if (!['GET', 'HEAD'].includes(req.method)) return send(res, 405, 'Method Not Allowed');
      if (url.pathname === '/favicon.ico') {
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#111113"/><text x="32" y="45" font-size="36" text-anchor="middle" fill="#e8c26a">⚡</text></svg>';
        res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400' });
        return req.method === 'HEAD' ? res.end() : res.end(svg);
      }
      // 短链 /go/<slug>：优先服务端 302 跳转（与线上 Worker 一致，不走鉴权接口）
      const goMatch = url.pathname.match(/^\/go\/([^/]+)\/?$/);
      if (goMatch) {
        const slug = decodeURIComponent(goMatch[1]).toLowerCase().replace(/[^a-z0-9-]/g, '');
        const link = await api.db?.getShortlink?.(slug);
        if (link?.target) {
          const target = link.target.startsWith('/') ? new URL(link.target, origin).href : link.target;
          api.db?.incrementShortlinkClick?.(slug).catch(() => {});
          return send(res, 302, '', { location: target });
        }
        const site = SITES.find((s) => s.slug === slug || s.subdomain === slug);
        if (site) return send(res, 302, '', { location: `/${site.slug}/` });
        const html = fs.readFileSync(path.join(HUB, 'index.html'));
        res.writeHead(404, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' });
        return req.method === 'HEAD' ? res.end() : res.end(html);
      }
      // 清洁路由：/p/:slug, /app/:id, /d/:code, /play, /notes, /tools, /admin, /bot
      if (/^\/(p\/[^/]+|app\/[^/]+|d\/[A-Za-z0-9]+|play|notes|tools|admin|bot)\/?$/.test(url.pathname)) {
        const html = fs.readFileSync(path.join(HUB, 'index.html'));
        res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' });
        return req.method === 'HEAD' ? res.end() : res.end(html);
      }
      const hit = resolveStatic(url.pathname);
      if (!hit) return send(res, 403, 'Forbidden');
      if (hit.redirect) return send(res, 301, '', { location: hit.redirect + url.search });
      let file = hit.file;
      let stat = await fs.promises.stat(file).catch(() => null);
      if (stat?.isDirectory()) {
        if (!url.pathname.endsWith('/')) return send(res, 301, '', { location: url.pathname + '/' + url.search });
        file = path.join(file, 'index.html'); stat = await fs.promises.stat(file).catch(() => null);
      }
      if (!stat?.isFile()) {
        const notFound = path.join(HUB, '404.html');
        return fs.existsSync(notFound) ? send(res, 404, fs.readFileSync(notFound), { 'content-type': MIME['.html'] }) : send(res, 404, `404 未找到：${url.pathname}`);
      }
      const headers = { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'content-length': stat.size, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' };
      if (hit.cors) headers['access-control-allow-origin'] = '*';
      res.writeHead(200, headers);
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).pipe(res);
    } catch (e) {
      if (!res.headersSent) send(res, 500, `服务器错误：${e?.message || e}`); else res.end();
    }
  });

  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
  const actual = server.address().port;
  if (!quiet) {
    console.log(`\n⚡ VanCats 本地全栈服务器已启动：http://${host === '0.0.0.0' ? 'localhost' : host}:${actual}/`);
    console.log(`   遥测核心：${telemetryCore ? 'sdk/telemetry-core.mjs' : '内置兜底存储'}`);
    for (const [p, root] of MOUNTS) console.log(`   ${p.padEnd(15)} -> ${path.relative(PROJECT, root) || '.'}${fs.existsSync(root) ? '' : '（尚未创建）'}`);
  }
  return { server, port: actual, close: () => new Promise((r) => server.close(r)) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--port');
  const port = Number(i > -1 ? process.argv[i + 1] : process.env.PORT) || 4321;
  const host = process.argv.includes('--host') ? process.argv[process.argv.indexOf('--host') + 1] : (process.env.HOST || '127.0.0.1');
  startServer({ port, host }).catch((e) => { console.error(`启动失败：${e.message}`); process.exit(1); });
}
