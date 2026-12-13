#!/usr/bin/env node
// 跨云统一构建器：零依赖，幂等。用法：node build-dist.mjs
import { cpSync, rmSync, mkdirSync, existsSync, readdirSync, statSync, writeFileSync, copyFileSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DIST = join(ROOT, 'dist');
const P = (...s) => join(ROOT, ...s);
const SKIP = new Set(['.DS_Store', 'node_modules', '.git']);
// hub 中仅服务端/部署用的文件，不发布到静态站点根
const HUB_EXCLUDE = new Set(['functions', 'netlify', 'server.mjs', 'netlify.toml', 'wrangler.toml']);
const LAWN_LOCAL = P('lawn-defense');
const SUBSITES = [
  ['travel', P('travel')], ['pbz', P('pbz')], ['arcade', P('arcade')],
  ['pixel', P('pixel')], ['synth', P('synth')], ['oracle', P('oracle')],
  ['lawn-defense', existsSync(LAWN_LOCAL) ? LAWN_LOCAL : resolve(ROOT, '..', 'van-miniprogram', 'lawn-defense')],
];
const SUB_EXCLUDE = new Set(['netlify.toml', 'wrangler.toml', '.gitignore']);

const copyDir = (src, dest, exclude = new Set()) =>
  cpSync(src, dest, { recursive: true, filter: (s) => {
    const name = s.split('/').pop();
    return !SKIP.has(name) && !(dirname(s) === src && exclude.has(name));
  } });

const countFiles = (dir) => {
  let n = 0;
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    n += statSync(p).isDirectory() ? countFiles(p) : 1;
  }
  return n;
};

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
const sites = [];
const probe = P('sdk', 'van-probe.js');

// 1) 主站
if (existsSync(P('hub'))) {
  copyDir(P('hub'), DIST, HUB_EXCLUDE);
  sites.push({ slug: 'hub', path: '/', status: 'ok', files: null });
} else console.warn('⚠ 缺少 hub/，主站未打包');

// 2) SDK
if (existsSync(P('sdk'))) {
  copyDir(P('sdk'), join(DIST, 'sdk'), new Set(['test-telemetry.mjs']));
  console.log('✓ sdk → dist/sdk/');
} else console.warn('⚠ 缺少 sdk/，探针不可用');

// 3) 子站（缺失则跳过）+ 探针兜底
for (const [slug, src] of SUBSITES) {
  if (!existsSync(src)) { console.log(`… ${slug} 尚未生成，跳过`); sites.push({ slug, path: `/${slug}/`, status: 'missing', files: 0 }); continue; }
  const dest = join(DIST, slug);
  copyDir(src, dest, SUB_EXCLUDE);
  if (existsSync(probe)) { mkdirSync(join(dest, 'sdk'), { recursive: true }); copyFileSync(probe, join(dest, 'sdk', 'van-probe.js')); }
  console.log(`✓ ${slug} → dist/${slug}/`);
  sites.push({ slug, path: `/${slug}/`, status: 'ok', files: countFiles(dest) });
}

// 4) Cloudflare Pages Functions：必须位于项目根 functions/（与 dist 同级）
const fnSrc = P('hub', 'functions');
const fnDest = P('functions');
rmSync(fnDest, { recursive: true, force: true });
let functions = false;
if (existsSync(fnSrc)) {
  copyDir(fnSrc, fnDest);
  // 根目录下少了一层 hub/，修正相对导入（源文件保持不变以兼容 hub/ 单目录部署）
  const route = join(fnDest, 'api', '[[route]].js');
  if (existsSync(route)) {
    writeFileSync(route, readFileSync(route, 'utf8').replaceAll("'../../bot/api-handler.mjs'", "'../../hub/bot/api-handler.mjs'"));
    const mod = await import(pathToFileURL(route).href);
    if (typeof mod.onRequest !== 'function') throw new Error('functions/api/[[route]].js 缺少 onRequest');
  }
  functions = true; console.log('✓ hub/functions → functions/ (Pages Functions，导入路径已校验)');
}
else console.warn('⚠ 缺少 hub/functions，/api/* 在 Cloudflare 上不可用');

const hub = sites.find((s) => s.slug === 'hub');
// 5) 静态订阅源：/feed.xml 与 /feed.json 在纯静态托管下也直接 200
let feeds = false;
if (hub) {
  const { buildRss, buildJsonFeed } = await import(pathToFileURL(P('hub', 'bot', 'api-handler.mjs')).href);
  writeFileSync(join(DIST, 'feed.xml'), buildRss());
  writeFileSync(join(DIST, 'feed.json'), JSON.stringify(buildJsonFeed(), null, 2) + '\n');
  feeds = true; console.log('✓ feed.xml / feed.json → dist/');
}
if (hub) {
  const subDirs = new Set(SUBSITES.map(([s]) => s).concat('sdk'));
  hub.files = readdirSync(DIST).filter((e) => !subDirs.has(e) && e !== 'manifest.json')
    .reduce((n, e) => n + (statSync(join(DIST, e)).isDirectory() ? countFiles(join(DIST, e)) : 1), 0);
}
const manifest = {
  builtAt: new Date().toISOString(),
  sites,
  sdk: existsSync(join(DIST, 'sdk')) ? countFiles(join(DIST, 'sdk')) : 0,
  functions: { pagesFunctions: functions, netlifyFunctions: existsSync(P('hub', 'netlify', 'functions')) },
  feeds,
  totalFiles: countFiles(DIST),
};
writeFileSync(join(DIST, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`\n构建完成：${manifest.totalFiles} 个文件 → ${DIST}`);
