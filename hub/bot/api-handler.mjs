// VanCats 统一后端 API：Web Fetch 标准 Request -> Response。
// 支持 Cloudflare Workers + D1、Pages Functions、Netlify Functions 与本地 Node server.mjs。
import { detectIntent, flavor, systemPrompt, buildDigestMarkdown, HELP_TEXT, SITES, APPS, LABS, THEMES, TOOLS, PERSONAS } from './intent-engine.mjs';
import * as bundledTelemetryCore from '../../sdk/telemetry-core.mjs';
import { SEED_NOTES, TIMELINE, APPS as CATALOG_APPS } from '../js/catalog.js';
import { createDbAdapter } from './db-adapter.mjs';
export { systemPrompt };

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization',
  'cache-control': 'no-store',
};
const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...extra } });

export const escapeHtml = (s) => String(s).replace(/[&<>"'`/]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;', '/': '&#47;' }[c]));

// ---------------- 轻量站长鉴权（HMAC-SHA256 Cookie + Bearer） ----------------
const COOKIE_NAME = 'van_admin';

async function sha256Bytes(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(str || '')));
  return new Uint8Array(buf);
}

async function constantTimeEqual(a, b) {
  const [ha, hb] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha[i] ^ hb[i];
  return diff === 0;
}

async function signSessionToken(secret, ttlSec = 7 * 86400) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const payload = String(exp);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${payload}.${hex}`;
}

async function verifySessionToken(token, secret) {
  if (!token || !secret) return false;
  const [expStr, hex] = String(token).split('.');
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000) || !hex || !/^[0-9a-f]{64}$/i.test(hex)) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(expStr));
  const expected = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return constantTimeEqual(hex.toLowerCase(), expected);
}

function parseCookie(header, name) {
  if (!header) return '';
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return '';
}

export async function isAdminRequest(request, env) {
  const secret = String(env?.ADMIN_TOKEN || '').trim();
  if (!secret) return true; // 未配置 ADMIN_TOKEN 时为本地开发/测试免鉴权模式
  const auth = request.headers.get('authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    if (await constantTimeEqual(token, secret)) return true;
  }
  const cookieToken = parseCookie(request.headers.get('cookie'), COOKIE_NAME);
  if (cookieToken && await verifySessionToken(cookieToken, secret)) return true;
  return false;
}

// ---------------- 拨测与 GitHub 快照 ----------------
async function fallbackProbe(targets, fetchImpl = fetch) {
  return Promise.all(targets.map(async (t) => {
    const t0 = Date.now();
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 3500);
    try {
      const r = await fetchImpl(t.url, { method: 'GET', signal: ctl.signal, redirect: 'follow' });
      return { slug: t.slug, name: t.name, url: t.url, ok: r.ok, status: r.status, latencyMs: Date.now() - t0, checkedAt: new Date().toISOString() };
    } catch (e) {
      return { slug: t.slug, name: t.name, url: t.url, ok: false, status: 0, latencyMs: Date.now() - t0, checkedAt: new Date().toISOString(), error: e?.name === 'AbortError' ? 'timeout' : String(e?.message || e) };
    } finally { clearTimeout(timer); }
  }));
}

const GITHUB_SNAPSHOT = [
  ...APPS.map((a, i) => ({ name: a.repo.split('/').pop(), full_name: `vancats/${a.repo.split('/').pop()}`, html_url: a.repo, description: a.desc, language: 'Swift', stargazers_count: 0, forks_count: 0, updated_at: new Date(Date.UTC(2026, 11, 12 - i)).toISOString() })),
  { name: 'van-website', full_name: 'vancats/van-website', html_url: 'https://github.com/vancats/van-website', description: 'VanCats 个人平台：主站、VanBot、VanPulse 遥测与子站矩阵', language: 'JavaScript', stargazers_count: 0, forks_count: 0, updated_at: '2026-12-24T00:00:00Z' },
  { name: 'lawn-defense', full_name: 'vancats/lawn-defense', html_url: 'https://github.com/vancats/lawn-defense', description: '草坪保卫战 Web 小游戏', language: 'JavaScript', stargazers_count: 0, forks_count: 0, updated_at: '2026-12-07T00:00:00Z' },
];
const slimRepo = (r) => ({ name: r.name, full_name: r.full_name, html_url: r.html_url, description: r.description, language: r.language, stargazers_count: r.stargazers_count, forks_count: r.forks_count, updated_at: r.updated_at });

// ---------------- LLM 代理 ----------------
const PROVIDERS = {
  openai: { base: 'https://api.openai.com/v1', model: 'gpt-4o-mini', env: 'OPENAI_API_KEY' },
  deepseek: { base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', env: 'DEEPSEEK_API_KEY' },
  openrouter: { base: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini', env: 'OPENROUTER_API_KEY' },
  custom: { base: 'http://127.0.0.1:11434/v1', model: 'llama3.2', env: 'CUSTOM_LLM_API_KEY' },
  gemini: { base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash', env: 'GEMINI_API_KEY' },
};
const TOOL_SCHEMAS = TOOLS.filter((x) => x.name !== 'help').map((x) => ({
  type: 'function',
  function: {
    name: x.name,
    description: x.desc,
    parameters: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: `子站 slug：${SITES.map((s) => s.slug).join('/')}` },
        mode: { type: 'string', enum: ['split', 'tab'] },
        title: { type: 'string' },
        content: { type: 'string' },
        text: { type: 'string' },
        target: { type: 'string' },
        site: { type: 'string' },
        theme: { type: 'string', enum: THEMES.map((t) => t.id) },
        app: { type: 'string', enum: [...APPS.map((a) => a.id), ...LABS.map((a) => a.id), 'all'] },
      },
    },
  },
}));

const ALLOWED_LLM_URL = /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$))/i;
function resolveLlm(body, env, allowServerKeys = true) {
  const provider = PROVIDERS[body?.provider]
    ? body.provider
    : (allowServerKeys && env.OPENAI_API_KEY ? 'openai' : allowServerKeys && env.DEEPSEEK_API_KEY ? 'deepseek' : allowServerKeys && env.OPENROUTER_API_KEY ? 'openrouter' : allowServerKeys && env.GEMINI_API_KEY ? 'gemini' : (body?.provider || 'openai'));
  const conf = PROVIDERS[provider] || PROVIDERS.openai;
  const customBase = typeof body?.baseUrl === 'string' && ALLOWED_LLM_URL.test(body.baseUrl.trim()) ? body.baseUrl.trim() : null;
  const base = (customBase || conf.base).replace(/\/+$/, '');
  const isLocalGateway = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(base);
  const clientKey = typeof body?.apiKey === 'string' && body.apiKey.trim();
  const serverKey = allowServerKeys ? env[conf.env] : '';
  const apiKey = clientKey || serverKey || (isLocalGateway ? 'local' : '');
  if (!apiKey) return null;
  return { provider, apiKey, base, model: (typeof body?.model === 'string' && body.model.trim()) || env[`${provider.toUpperCase()}_MODEL`] || conf.model };
}

// ---------------- 订阅源：RSS 2.0 + JSON Feed 1.1 ----------------
const xmlEsc = (s) => String(s ?? '').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const feedDate = (d) => new Date(/^\d{4}-\d{2}$/.test(d) ? `${d}-01T00:00:00Z` : `${d}T00:00:00Z`);

export function feedItems(origin = 'https://vancats.me', notes = SEED_NOTES) {
  const items = [
    ...notes.filter((n) => n.is_public !== 0).map((n) => ({
      id: `${origin}/p/${n.slug || n.id}`,
      url: `${origin}/p/${n.slug || n.id}`,
      title: n.title,
      content_text: n.body,
      date: n.date || new Date(n.updated_at || Date.now()).toISOString().slice(0, 10),
      tags: n.tags || [],
    })),
    ...TIMELINE.map((t, i) => ({ id: `${origin}/#timeline/${t.date}-${i}`, url: `${origin}/#home`, title: `${t.kind === 'site' ? '子站上线' : '软件发版'} · ${t.title}`, content_text: t.desc, date: t.date, tags: [t.kind] })),
    ...CATALOG_APPS.map((a) => ({ id: `${a.repo}/releases/tag/v${a.version}`, url: `${origin}/app/${a.id}`, title: `${a.name} v${a.version} 发布`, content_text: `${a.desc}\n安装：${a.install}`, date: '2026-12-11', tags: ['macOS', 'release'] })),
  ];
  return items.map((x) => ({ ...x, date_published: feedDate(x.date).toISOString() })).sort((a, b) => b.date_published.localeCompare(a.date_published));
}

export function buildRss(origin = 'https://vancats.me', notes = SEED_NOTES) {
  const items = feedItems(origin, notes).map((x) => `    <item>\n      <title>${xmlEsc(x.title)}</title>\n      <link>${xmlEsc(x.url)}</link>\n      <guid isPermaLink="false">${xmlEsc(x.id)}</guid>\n      <pubDate>${new Date(x.date_published).toUTCString()}</pubDate>\n${(x.tags || []).map((t) => `      <category>${xmlEsc(t)}</category>\n`).join('')}      <description>${xmlEsc(x.content_text)}</description>\n    </item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n  <channel>\n    <title>VanCats</title>\n    <link>${xmlEsc(origin)}/</link>\n    <atom:link href="${xmlEsc(origin)}/feed.xml" rel="self" type="application/rss+xml"/>\n    <description>独立开发者作品集、技术随笔与 macOS 软件发版动态</description>\n    <language>zh-CN</language>\n    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>\n${items}\n  </channel>\n</rss>\n`;
}

export function buildJsonFeed(origin = 'https://vancats.me', notes = SEED_NOTES) {
  return { version: 'https://jsonfeed.org/version/1.1', title: 'VanCats', home_page_url: `${origin}/`, feed_url: `${origin}/feed.json`, description: '独立开发者作品集、技术随笔与 macOS 软件发版动态', language: 'zh-CN', authors: [{ name: 'VanCats', url: `${origin}/` }], items: feedItems(origin, notes).map(({ date, ...x }) => x) };
}

// ---------------- 安全头与 SEO 体检（仅白名单站点，防 SSRF） ----------------
const AUDIT_TRUSTED_HOST = /^(localhost|127\.0\.0\.1|\[::1\]|vancats\.me|[a-z0-9-]+\.vancats\.me|[a-z0-9-]+\.pages\.dev|[a-z0-9-]+\.netlify\.app)$/i;
export function auditUrls(target, origin) {
  const site = SITES.find((s) => s.slug === target);
  if (!site) return null;
  const urls = [];
  try { const o = new URL(origin); if (/^https?:$/.test(o.protocol) && AUDIT_TRUSTED_HOST.test(o.hostname)) urls.push(new URL(target === 'hub' ? '/' : `/${target}/`, o.origin).href); } catch {}
  const online = `${site.onlineUrl.replace(/\/+$/, '')}/`;
  if (!urls.includes(online)) urls.push(online);
  return urls;
}

export function analyzeAudit(target, url, res, html, latencyMs) {
  const h = (k) => res.headers.get(k) || null;
  const headers = { csp: h('content-security-policy'), xContentTypeOptions: h('x-content-type-options'), referrerPolicy: h('referrer-policy'), cors: h('access-control-allow-origin') };
  const title = (html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] || '').trim() || null;
  const seo = { title, hasDescription: /<meta[^>]+name=["']description["']/i.test(html), hasIcon: /<link[^>]+rel=["'][^"']*icon/i.test(html), hasViewport: /<meta[^>]+name=["']viewport["']/i.test(html), hasVanProbe: /van-probe\.js/.test(html) };
  const checks = [
    [res.ok, 20, `HTTP ${res.status}：确认站点可正常访问`],
    [headers.csp, 10, '添加 Content-Security-Policy，限制脚本与资源来源以防 XSS'],
    [/nosniff/i.test(headers.xContentTypeOptions || ''), 10, '添加 X-Content-Type-Options: nosniff'],
    [headers.referrerPolicy, 10, '添加 Referrer-Policy: strict-origin-when-cross-origin'],
    [headers.cors, 5, '如需被主站跨域拉取，配置 Access-Control-Allow-Origin'],
    [title, 10, '补充 <title> 标题'],
    [seo.hasDescription, 10, '补充 <meta name="description"> 站点描述'],
    [seo.hasIcon, 5, '补充 favicon（<link rel="icon">）'],
    [seo.hasViewport, 10, '补充 <meta name="viewport"> 以适配移动端'],
    [seo.hasVanProbe, 10, '接入 /sdk/van-probe.js 探针以纳入 VanPulse 监控'],
  ];
  return { target, url, ok: res.ok, status: res.status, latencyMs, sizeBytes: new TextEncoder().encode(html).length, score: checks.reduce((s, [pass, w]) => s + (pass ? w : 0), 0), headers, seo, recommendations: checks.filter(([pass]) => !pass).map(([, , tip]) => tip), checkedAt: new Date().toISOString() };
}

// ---------------- 工厂 ----------------
const STARTED = Date.now();

export function createApiHandler(options = {}) {
  const env = options.env || (typeof process !== 'undefined' ? process.env : {}) || {};
  const fetchImpl = options.fetch || ((...a) => fetch(...a));
  const db = options.db || createDbAdapter(env.DB, { telemetryCore: options.telemetryCore || bundledTelemetryCore });
  const probeFn = options.telemetryCore?.probeSites || bundledTelemetryCore?.probeSites || fallbackProbe;
  let lastProbe = null;
  let ghCache = null;

  function probeTargets(origin, scope) {
    const local = origin ? SITES.map((s) => ({ slug: s.slug, name: s.name, url: `${origin}/${s.slug === 'hub' ? '' : s.slug + '/'}`, assetPath: s.slug === 'hub' ? '/' : `/${s.slug}/` })) : [];
    const remote = [
      { slug: 'hub', name: '主站 vancats.me', url: 'https://vancats.me', assetPath: '/' },
      { slug: 'arcade', name: '喵星街机厅', url: 'https://arcade.vancats.me', assetPath: '/arcade/' },
      { slug: 'pixel', name: '像素猫宇宙工坊', url: 'https://pixel.vancats.me', assetPath: '/pixel/' },
      { slug: 'synth', name: '喵波音序实验室', url: 'https://synth.vancats.me', assetPath: '/synth/' },
      { slug: 'oracle', name: '赛博玄学与时空胶囊', url: 'https://oracle.vancats.me', assetPath: '/oracle/' },
      { slug: 'lawn-defense', name: '草坪保卫战', url: 'https://lawn.vancats.me', assetPath: '/lawn-defense/' },
      { slug: 'travel', name: '土耳其旅行站（线上）', url: 'https://travel.vancats.me' },
      { slug: 'pbz', name: '影之刃零图鉴（线上）', url: 'https://pbz.vancats.me' },
      { slug: 'github', name: 'GitHub', url: 'https://github.com/vancats' },
    ];
    return scope === 'local' ? local : scope === 'remote' ? remote : [...local, ...remote];
  }

  async function runProbe(origin, scope) {
    const targets = probeTargets(origin, scope);
    const hasAssets = Boolean(env?.ASSETS && typeof env.ASSETS.fetch === 'function');
    // 在 Cloudflare Worker 中，同 Zone 资源通过 env.ASSETS 直检，规避自调用 522/530 环路限制
    const effectiveFetch = async (u, init) => {
      if (hasAssets) {
        const t = targets.find((x) => x.url === u && x.assetPath);
        if (t) return env.ASSETS.fetch(new Request(new URL(t.assetPath, 'https://vancats.me'), { method: 'GET' }));
      }
      return fetchImpl(u, init);
    };
    let results;
    try { results = await probeFn(targets, effectiveFetch); } catch { results = await fallbackProbe(targets, effectiveFetch); }
    results = Array.isArray(results) ? results : (results?.results || []);
    try { await db.saveProbeResults(results); } catch {}
    const up = results.filter((r) => r.ok).length;
    lastProbe = { checkedAt: new Date().toISOString(), up, total: results.length, avgLatencyMs: results.length ? Math.round(results.reduce((a, r) => a + (r.latencyMs || 0), 0) / results.length) : null, results };
    return lastProbe;
  }

  async function getGithub() {
    if (ghCache && Date.now() - ghCache.at < 5 * 60e3) return { ...ghCache.data, source: 'cache' };
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 4000);
      const r = await fetchImpl('https://api.github.com/users/vancats/repos?sort=updated&per_page=30', { headers: { 'user-agent': 'vancats-hub', accept: 'application/vnd.github+json' }, signal: ctl.signal }).finally(() => clearTimeout(timer));
      if (!r.ok) throw new Error(`GitHub ${r.status}`);
      const list = await r.json();
      if (!Array.isArray(list)) throw new Error('bad payload');
      const data = { repos: list.map(slimRepo), fetchedAt: new Date().toISOString() };
      ghCache = { at: Date.now(), data };
      return { ...data, source: 'live' };
    } catch (e) {
      return { repos: GITHUB_SNAPSHOT, fetchedAt: new Date().toISOString(), source: 'snapshot', note: `GitHub 不可用，返回静态快照（${e?.message || e}）` };
    }
  }

  async function runAudit(target, origin) {
    const urls = auditUrls(target, origin);
    if (!urls) return null;
    const hasAssets = Boolean(env?.ASSETS && typeof env.ASSETS.fetch === 'function');
    const sameZoneAssetPath = { hub: '/', arcade: '/arcade/', pixel: '/pixel/', synth: '/synth/', oracle: '/oracle/', 'lawn-defense': '/lawn-defense/' }[target];
    if (hasAssets && sameZoneAssetPath) {
      const t0 = Date.now();
      try {
        const assetRes = await env.ASSETS.fetch(new Request(new URL(sameZoneAssetPath, 'https://vancats.me'), { method: 'GET' }));
        // 补齐 Worker 统一安全响应头以反映真实线上响应
        const h = new Headers(assetRes.headers);
        h.set('x-content-type-options', 'nosniff');
        h.set('referrer-policy', 'strict-origin-when-cross-origin');
        if (target !== 'hub') h.set('content-security-policy', "frame-ancestors 'self' https://vancats.me https://*.vancats.me");
        const wrapped = new Response(assetRes.body, { status: assetRes.status, statusText: assetRes.statusText, headers: h });
        const html = (await wrapped.text()).slice(0, 2e6);
        const siteObj = SITES.find((s) => s.slug === target);
        return analyzeAudit(target, siteObj?.onlineUrl ? `${siteObj.onlineUrl}/` : urls[0], wrapped, html, Date.now() - t0);
      } catch (e) {
        return { target, url: urls[0], ok: false, status: 0, latencyMs: Date.now() - t0, sizeBytes: 0, score: 0, headers: { csp: null, xContentTypeOptions: null, referrerPolicy: null, cors: null }, seo: { title: null, hasDescription: false, hasIcon: false, hasViewport: false, hasVanProbe: false }, recommendations: ['同 Zone 资产读取失败'], error: String(e?.message || e), checkedAt: new Date().toISOString() };
      }
    }
    let last = null;
    for (const u of urls) {
      const t0 = Date.now();
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 5000);
      try {
        let r = null, cur = u;
        for (let hop = 0; hop < 4; hop++) {
          r = await fetchImpl(cur, { method: 'GET', signal: ctl.signal, redirect: 'manual', headers: { 'user-agent': 'vancats-audit' } });
          const loc = r.status >= 300 && r.status < 400 && r.headers.get('location');
          if (!loc) break;
          const next = new URL(loc, cur);
          if (!/^https?:$/.test(next.protocol) || !(next.hostname === new URL(cur).hostname || /(^|\.)vancats\.me$/i.test(next.hostname))) break;
          cur = next.href;
        }
        const html = (await r.text()).slice(0, 2e6);
        last = analyzeAudit(target, cur, r, html, Date.now() - t0);
        if (r.ok) return last;
      } catch (e) {
        last = { target, url: u, ok: false, status: 0, latencyMs: Date.now() - t0, sizeBytes: 0, score: 0, headers: { csp: null, xContentTypeOptions: null, referrerPolicy: null, cors: null }, seo: { title: null, hasDescription: false, hasIcon: false, hasViewport: false, hasVanProbe: false }, recommendations: ['站点不可达，请先排查部署与 DNS'], error: e?.name === 'AbortError' ? 'timeout' : String(e?.message || e), checkedAt: new Date().toISOString() };
      } finally { clearTimeout(timer); }
    }
    return last;
  }

  async function serverExecute(intent, ctx) {
    const { tool, args } = intent;
    switch (tool) {
      case 'probe_sites': return runProbe(ctx.origin, ctx.probeScope);
      case 'analyze_telemetry': return db.getTelemetrySummary(args.site ? { site: args.site } : {});
      case 'generate_digest': {
        const [snap, probe] = await Promise.all([db.getTelemetrySummary(), lastProbe ? Promise.resolve(lastProbe) : runProbe(ctx.origin, ctx.probeScope)]);
        return { markdown: buildDigestMarkdown(snap, probe), summary: snap.totals, probe: { up: probe.up, total: probe.total, avgLatencyMs: probe.avgLatencyMs } };
      }
      case 'github_repos': return getGithub();
      case 'get_app_install': return { apps: args.app && args.app !== 'all' ? [...APPS, ...LABS].filter((a) => a.id === args.app) : APPS };
      case 'diagnose_errors': {
        const s = await db.getTelemetrySummary();
        return { errors: (s.recentEvents || []).filter((e) => e.type === 'error').slice(0, 10), totalErrors: s.totals?.errors || 0 };
      }
      case 'audit_site': return (await runAudit(args.target || 'hub', ctx.origin)) || { error: `不支持的站点 ${args.target}` };
      case 'help': return { text: HELP_TEXT };
      default: return null;
    }
  }

  function localReply(intent, result, persona) {
    if (!intent.tool) return flavor(persona, 'none');
    const ok = flavor(persona, 'ok', intent.tool.length);
    const a = intent.args || {};
    const site = SITES.find((s) => s.slug === a.slug)?.name || a.slug;
    switch (intent.tool) {
      case 'probe_sites': return `${ok} 拨测 ${result.total} 个目标，${result.up} 个在线，平均延迟 ${result.avgLatencyMs}ms。`;
      case 'analyze_telemetry': { const t = result.totals || {}; return `${ok} 真实遥测：PV ${t.pv}、UV ${t.uv}、在线 ${t.online}、错误 ${t.errors}，平均 LCP ${t.avgLcpMs || '-'}ms，告警 ${(result.alerts || []).length} 条。`; }
      case 'generate_digest': return result.markdown || `${ok} 运维简报已生成。`;
      case 'github_repos': return `${ok} 拉取到 ${result.repos.length} 个仓库（来源：${result.source}）。最近更新：${result.repos.slice(0, 3).map((r) => r.name).join('、')}。`;
      case 'open_subsite': return `${ok} 正在${a.mode === 'tab' ? '新标签' : '抽屉预览'}打开「${site}」。`;
      case 'create_garden_note': return `${ok} 笔记《${a.title}》已写入笔记库。`;
      case 'manage_todo': return `${ok} 待办「${a.text}」已加入清单。`;
      case 'create_shortlink': return `${ok} 短链 /go/${a.slug} → ${a.target} 已创建。`;
      case 'switch_theme': return `${ok} 主题已切换为「${THEMES.find((t) => t.id === a.theme)?.name || a.theme}」。`;
      case 'get_app_install': return `${ok} 安装命令：\n${result.apps.map((x) => `${x.name}: ${x.install}`).join('\n')}`;
      case 'diagnose_errors': return result.errors.length ? `${ok} 服务端记录到 ${result.totalErrors} 个错误，最近一条：${result.errors[0].message || result.errors[0].type}。` : `${ok} 服务端暂无错误记录。`;
      case 'audit_site': return `${ok} 「${result.target}」安全与 SEO 体检得分 ${result.score}/100（HTTP ${result.status}，${result.latencyMs}ms），待优化 ${(result.recommendations || []).length} 项。`;
      case 'help': return `可用指令：\n${HELP_TEXT}`;
      default: return ok;
    }
  }

  async function handleChat(request, ctx, authed) {
    let body = {};
    try { body = await request.json(); } catch { return json({ error: '请求体必须是 JSON' }, 400); }
    const message = typeof body.message === 'string' ? body.message.slice(0, 4000) : '';
    if (!message.trim()) return json({ error: 'message 不能为空' }, 400);
    const persona = PERSONAS[body.persona] ? body.persona : 'assistant';
    const intent = detectIntent(message);

    // 未鉴权访客仅允许非敏感公共查询，不消耗服务端 API Key
    const adminTools = new Set(['probe_sites', 'analyze_telemetry', 'generate_digest', 'diagnose_errors', 'audit_site', 'create_garden_note', 'manage_todo', 'create_shortlink']);
    if (!authed && intent.tool && adminTools.has(intent.tool)) {
      return json({ reply: '该运维指令仅对站长开放，请在右下角「控制台」完成站长登录后执行。', actions: [], persona, mode: 'local', authRequired: true });
    }

    const snap = authed ? await db.getTelemetrySummary() : { totals: { pv: 0, uv: 0, online: 0, errors: 0, avgLcpMs: 0 }, alerts: [] };
    const probeCtx = body.probeSnapshot || lastProbe;
    const metricsSnapshot = { totals: snap.totals, alerts: (snap.alerts || []).slice(0, 5) };
    const llm = resolveLlm(body, env, authed);

    if (llm) {
      const history = (Array.isArray(body.history) ? body.history : []).slice(-10).filter((m) => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string').map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
      const messages = [{ role: 'system', content: systemPrompt(persona, snap, probeCtx) }, ...history, { role: 'user', content: message }];
      const actions = intent.tool && intent.tool !== 'help' ? [{ tool: intent.tool, args: intent.args, via: 'local-nlu' }] : [];
      try {
        const r = await fetchImpl(`${llm.base}/chat/completions`, {
          method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${llm.apiKey}` },
          body: JSON.stringify(body.stream ? { model: llm.model, messages, stream: true } : { model: llm.model, messages, tools: TOOL_SCHEMAS, tool_choice: 'auto' }),
        });
        if (!r.ok) throw new Error(`${llm.provider} ${r.status}: ${(await r.text()).slice(0, 200)}`);
        if (body.stream && r.body) {
          return new Response(r.body, { status: 200, headers: { ...JSON_HEADERS, 'content-type': 'text/event-stream; charset=utf-8', 'x-vanbot-actions': encodeURIComponent(JSON.stringify(actions)), 'access-control-expose-headers': 'x-vanbot-actions' } });
        }
        const data = await r.json();
        const msg = data?.choices?.[0]?.message || {};
        const llmActions = (msg.tool_calls || []).map((c) => { let args = {}; try { args = JSON.parse(c.function?.arguments || '{}'); } catch {} return { tool: c.function?.name, args, via: 'llm' }; }).filter((x) => TOOLS.some((t) => t.name === x.tool));
        return json({ reply: msg.content || localReply(intent, null, persona), actions: llmActions.length ? llmActions : actions, metricsSnapshot, persona, mode: 'llm', provider: llm.provider, model: llm.model, intent });
      } catch (e) {
        ctx.llmError = String(e?.message || e);
      }
    }

    let result = null;
    try { result = intent.tool ? await serverExecute(intent, { ...ctx, persona }) : null; } catch (e) { result = { error: String(e?.message || e) }; }
    const reply = result?.error ? `${flavor(persona, 'fail')}${result.error}` : localReply(intent, result || {}, persona);
    const actions = intent.tool ? [{ tool: intent.tool, args: intent.args, via: intent.via, result }] : [];
    return json({ reply, actions, metricsSnapshot, persona, mode: 'local', intent: { tool: intent.tool, confidence: intent.confidence, via: intent.via }, ...(ctx.llmError ? { llmError: ctx.llmError } : {}) });
  }

  const handle = async function handle(request) {
    const url = new URL(request.url);
    const m = url.pathname.match(/\/api(\/.*)?$/);
    const route = (m?.[1] || '/').replace(/\/+$/, '') || '/';
    const method = request.method.toUpperCase();
    const ctx = { origin: options.origin || url.origin, probeScope: url.searchParams.get('scope') || options.probeScope };
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: JSON_HEADERS });

    const authConfigured = Boolean(env?.ADMIN_TOKEN && String(env.ADMIN_TOKEN).trim());
    const authed = await isAdminRequest(request, env);
    const requireAdmin = () => (authed ? null : json({ error: '需要站长身份验证', authRequired: true }, 401));

    try {
      // ---------- 健康与鉴权 ----------
      if (route === '/' || route === '/health') {
        return json({
          ok: true, service: 'vancats-api', version: '3.0.0',
          storage: db.isD1 ? 'd1' : 'memory',
          telemetryCore: db.isD1 ? 'd1' : 'sdk',
          authConfigured, authenticated: authed,
          llm: authed ? Object.fromEntries(Object.entries(PROVIDERS).map(([k, v]) => [k, Boolean(env[v.env])])) : {},
          uptimeSec: Math.round((Date.now() - STARTED) / 1000),
          time: new Date().toISOString(),
          routes: ['/api/health', '/api/auth/status', '/api/auth/login', '/api/public-status', '/api/drop', '/api/game/scores', '/api/notes', '/api/shortlinks', '/api/todos', '/api/telemetry', '/api/probe', '/api/chat', '/api/github', '/api/guestbook', '/api/feed.xml', '/api/feed.json', '/api/audit'],
        });
      }

      if (route === '/auth/status' && method === 'GET') {
        return json({ configured: authConfigured, authenticated: authed });
      }
      if (route === '/auth/login' && method === 'POST') {
        let body; try { body = await request.json(); } catch { return json({ error: '无效 JSON' }, 400); }
        const token = String(body?.token || '').trim();
        if (!authConfigured) return json({ ok: true, configured: false, authenticated: true });
        if (!token || !(await constantTimeEqual(token, String(env.ADMIN_TOKEN).trim()))) {
          return json({ error: '口令不正确' }, 401);
        }
        const sessionVal = await signSessionToken(String(env.ADMIN_TOKEN).trim());
        const secure = url.protocol === 'https:' ? '; Secure' : '';
        return json({ ok: true, authenticated: true }, 200, {
          'set-cookie': `${COOKIE_NAME}=${encodeURIComponent(sessionVal)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 86400}${secure}`,
        });
      }
      if (route === '/auth/logout' && method === 'POST') {
        return json({ ok: true, authenticated: false }, 200, {
          'set-cookie': `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
        });
      }

      // ---------- 公开脱敏站点状态 ----------
      if (route === '/public-status' && method === 'GET') {
        let cached = await db.getProbeCache();
        const tsOf = (c) => (typeof c.checkedAt === 'number' ? c.checkedAt : Date.parse(c.checkedAt) || 0);
        const freshEnough = cached.length && cached.some((c) => Date.now() - tsOf(c) < 5 * 60_000);
        if (!freshEnough && !options.skipAutoProbe) {
          // 线上仅探测 8 个子站/主站，避免慢阻塞
          const r = await runProbe(ctx.origin, isLocalUrl(ctx.origin) ? 'local' : 'remote');
          cached = r.results || [];
        }
        const sites = cached.filter((c) => c.slug !== 'github').map((c) => ({ slug: c.slug, name: c.name, ok: Boolean(c.ok), latencyMs: c.latencyMs ?? null }));
        const up = sites.filter((s) => s.ok).length;
        const lats = sites.filter((s) => s.ok && typeof s.latencyMs === 'number').map((s) => s.latencyMs);
        return json({
          ok: up > 0, up, total: sites.length,
          avgLatencyMs: lats.length ? Math.round(lats.reduce((a, b) => a + b, 0) / lats.length) : null,
          sites,
        });
      }

      // ---------- 跨设备云端速传 (Cloud Drop) ----------
      if (route === '/drop' && method === 'POST') {
        let body; try { body = await request.json(); } catch { return json({ error: '无效 JSON' }, 400); }
        const content = String(body?.content || '');
        if (!content.trim() || content.length > 60000) return json({ error: '内容长度需在 1 - 60000 字符之间' }, 400);
        const drop = await db.createDrop({
          content,
          title: body?.title,
          burnAfterRead: Boolean(body?.burnAfterRead),
          ttlMinutes: body?.ttlMinutes,
        });
        if (!drop) return json({ error: '创建速传失败' }, 400);
        return json({ ok: true, ...drop, url: `${ctx.origin}/d/${drop.code}` }, 201);
      }
      const dropMatch = route.match(/^\/drop\/([A-Za-z0-9]{4,12})(\/claim)?$/);
      if (dropMatch) {
        const code = dropMatch[1];
        const isClaim = Boolean(dropMatch[2]) || url.searchParams.get('claim') === '1';
        if (method === 'GET' || (method === 'POST' && dropMatch[2])) {
          const drop = await db.getDrop(code, { claim: isClaim });
          if (!drop) return json({ error: '提取码无效或已过期销毁' }, 404);
          return json({ ok: true, ...drop });
        }
      }

      // ---------- 小游戏全球排行榜 ----------
      if (route === '/game/scores' && method === 'GET') {
        const game = url.searchParams.get('game') || 'orbital';
        return json({ game, scores: await db.listGameScores(game, 10) });
      }
      if (route === '/game/scores' && method === 'POST') {
        let body; try { body = await request.json(); } catch { return json({ error: '无效 JSON' }, 400); }
        const game = String(body?.game || '').trim();
        const score = Number(body?.score);
        if (!game || !Number.isFinite(score) || score < 0) return json({ error: '无效游戏成绩' }, 400);
        const entry = await db.submitGameScore({ game, nick: body?.nick, score, combo: body?.combo, meta: body?.meta });
        const scores = await db.listGameScores(game, 10);
        return json({ ok: true, entry, scores }, 201);
      }

      // ---------- 云端文章笔记 ----------
      if (route === '/notes' && method === 'GET') {
        return json({ notes: await db.listNotes({ includePrivate: authed }) });
      }
      if (route === '/notes' && method === 'POST') {
        const denied = requireAdmin(); if (denied) return denied;
        let body; try { body = await request.json(); } catch { return json({ error: '无效 JSON' }, 400); }
        const note = await db.upsertNote({
          id: body?.id, slug: body?.slug, title: body?.title, summary: body?.summary,
          body: body?.body ?? body?.content ?? '', tags: body?.tags, is_public: body?.is_public ?? 1,
        });
        return json({ ok: true, note }, 201);
      }
      const noteMatch = route.match(/^\/notes\/([^/]+)$/);
      if (noteMatch) {
        const key = decodeURIComponent(noteMatch[1]);
        if (method === 'GET') {
          const note = await db.getNoteBySlug(key, { includePrivate: authed });
          return note ? json({ note }) : json({ error: '文章不存在' }, 404);
        }
        if (method === 'DELETE') {
          const denied = requireAdmin(); if (denied) return denied;
          const ok = await db.deleteNote(key);
          return ok ? json({ ok: true }) : json({ error: '未找到该文章' }, 404);
        }
      }

      // ---------- 云端短链管理（跳转在 worker/server 层公开执行） ----------
      if (route === '/shortlinks' && method === 'GET') {
        const denied = requireAdmin(); if (denied) return denied;
        return json({ shortlinks: await db.listShortlinks() });
      }
      if (route === '/shortlinks' && method === 'POST') {
        const denied = requireAdmin(); if (denied) return denied;
        let body; try { body = await request.json(); } catch { return json({ error: '无效 JSON' }, 400); }
        const link = await db.upsertShortlink({ slug: body?.slug, target: body?.target, title: body?.title });
        if (!link) return json({ error: '短链代号或目标地址格式不正确' }, 400);
        return json({ ok: true, link }, 201);
      }
      const linkMatch = route.match(/^\/shortlinks\/([^/]+)$/);
      if (linkMatch && method === 'DELETE') {
        const denied = requireAdmin(); if (denied) return denied;
        const ok = await db.deleteShortlink(decodeURIComponent(linkMatch[1]));
        return ok ? json({ ok: true }) : json({ error: '短链不存在' }, 404);
      }

      // ---------- 站长云端待办 ----------
      if (route === '/todos') {
        const denied = requireAdmin(); if (denied) return denied;
        if (method === 'GET') return json({ todos: await db.listTodos() });
        if (method === 'POST') {
          let body; try { body = await request.json(); } catch { return json({ error: '无效 JSON' }, 400); }
          if (body?.action === 'clear_completed') { await db.clearCompletedTodos(); return json({ ok: true }); }
          const todo = await db.upsertTodo({ id: body?.id, text: body?.text, done: body?.done });
          return todo ? json({ ok: true, todo }, 201) : json({ error: '待办内容不能为空' }, 400);
        }
      }
      const todoMatch = route.match(/^\/todos\/([^/]+)$/);
      if (todoMatch) {
        const denied = requireAdmin(); if (denied) return denied;
        const tid = decodeURIComponent(todoMatch[1]);
        if (method === 'PATCH' || method === 'POST') {
          const todo = await db.toggleTodo(tid);
          return todo ? json({ ok: true, todo }) : json({ error: '待办不存在' }, 404);
        }
        if (method === 'DELETE') {
          const ok = await db.deleteTodo(tid);
          return ok ? json({ ok: true }) : json({ error: '待办不存在' }, 404);
        }
      }

      // ---------- 告警规则 ----------
      if (route === '/alerts') {
        const denied = requireAdmin(); if (denied) return denied;
        if (method === 'GET') return json({ rules: await db.listAlertRules() });
        if (method === 'POST') {
          let body; try { body = await request.json(); } catch { return json({ error: '无效 JSON' }, 400); }
          const rule = await db.upsertAlertRule(body || {});
          return rule ? json({ ok: true, rule }, 201) : json({ error: '告警参数无效' }, 400);
        }
      }
      const alertMatch = route.match(/^\/alerts\/([^/]+)$/);
      if (alertMatch && method === 'DELETE') {
        const denied = requireAdmin(); if (denied) return denied;
        const ok = await db.deleteAlertRule(decodeURIComponent(alertMatch[1]));
        return ok ? json({ ok: true }) : json({ error: '规则不存在' }, 404);
      }

      // ---------- 遥测 / 拨测 / 体检 ----------
      if (route === '/telemetry' && method === 'GET') {
        const denied = requireAdmin(); if (denied) return denied;
        return json(await db.getTelemetrySummary({ site: url.searchParams.get('site') || undefined, window: url.searchParams.get('window') || undefined }));
      }
      if (route === '/telemetry' && method === 'POST') {
        let body;
        try { body = await request.json(); } catch { try { body = JSON.parse(await request.text()); } catch { return json({ error: '无效 JSON' }, 400); } }
        const r = await db.ingestTelemetry(body?.events || body);
        return json({ ok: true, ...(r && typeof r === 'object' ? r : { accepted: r }) }, 202);
      }
      if (route === '/telemetry/simulate' && method === 'POST') {
        const denied = requireAdmin(); if (denied) return denied;
        let body = {}; try { body = await request.json(); } catch {}
        const r = await db.simulateTelemetry({ mode: body.mode || 'spike', count: Math.min(200, Number(body.count) || 25) });
        return json({ ok: true, result: r, summary: await db.getTelemetrySummary() });
      }
      if (route === '/probe' && method === 'GET') {
        const denied = requireAdmin(); if (denied) return denied;
        return json(await runProbe(ctx.origin, ctx.probeScope));
      }
      if (route === '/audit' && method === 'GET') {
        const denied = requireAdmin(); if (denied) return denied;
        const target = (url.searchParams.get('target') || 'hub').trim().toLowerCase();
        const r = await runAudit(target, ctx.origin);
        return r ? json(r) : json({ error: `target 必须是白名单站点之一：${SITES.map((s) => s.slug).join(' / ')}` }, 400);
      }

      // ---------- VanBot / GitHub / Feeds / Guestbook ----------
      if (route === '/chat' && method === 'POST') return await handleChat(request, ctx, authed);
      if (route === '/github' && method === 'GET') return json(await getGithub());
      if (route === '/feed.xml' && method === 'GET') {
        const notes = await db.listNotes({ includePrivate: false });
        return new Response(buildRss(ctx.origin, notes), { headers: { ...JSON_HEADERS, 'content-type': 'application/rss+xml; charset=utf-8', 'cache-control': 'public, max-age=600' } });
      }
      if (route === '/feed.json' && method === 'GET') {
        const notes = await db.listNotes({ includePrivate: false });
        return json(buildJsonFeed(ctx.origin, notes), 200, { 'content-type': 'application/feed+json; charset=utf-8', 'cache-control': 'public, max-age=600' });
      }
      if (route === '/guestbook' && method === 'GET') return json({ entries: await db.listGuestbook(100) });
      if (route === '/guestbook' && method === 'POST') {
        let body; try { body = await request.json(); } catch { return json({ error: '无效 JSON' }, 400); }
        const name = String(body?.name ?? '').trim();
        const message = String(body?.message ?? '').trim();
        if (!message || message.length > 280) return json({ error: '留言长度需在 1-280 字之间' }, 400);
        if (name.length > 24) return json({ error: '昵称不能超过 24 字' }, 400);
        const entry = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: escapeHtml(name || '匿名访客'), message: escapeHtml(message), ts: Date.now() };
        await db.addGuestbookEntry(entry);
        return json({ ok: true, entry }, 201);
      }
      return json({ error: `未找到接口 ${method} ${route}` }, 404);
    } catch (e) {
      return json({ error: '服务器内部错误', detail: String(e?.message || e) }, 500);
    }
  };
  handle.db = db;
  return handle;
}

function isLocalUrl(origin) {
  try {
    const h = new URL(origin).hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0';
  } catch { return false; }
}

let cachedEnvRef = null;
let singleton = null;
export default function handleRequest(request, env) {
  const mergedEnv = { ...(typeof process !== 'undefined' ? process.env : {}), ...(env || {}) };
  if (!singleton || cachedEnvRef !== env) {
    cachedEnvRef = env;
    singleton = createApiHandler({ env: mergedEnv });
  }
  return singleton(request);
}
