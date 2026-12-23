// VanCats 统一后端 API：Web Fetch 标准 Request -> Response。
// 同时供 Cloudflare Pages Functions、Netlify Functions v2 与本地 Node server.mjs 使用。
import { detectIntent, flavor, systemPrompt, buildDigestMarkdown, HELP_TEXT, SITES, APPS, LABS, THEMES, TOOLS, PERSONAS } from './intent-engine.mjs';
import * as bundledTelemetryCore from '../../sdk/telemetry-core.mjs';
import { SEED_NOTES, TIMELINE, APPS as CATALOG_APPS } from '../js/catalog.js';
export { systemPrompt };

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization',
  'cache-control': 'no-store'
};
const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...extra } });
const STARTED = Date.now();

// ---------------- 遥测核心：优先复用 sdk/telemetry-core.mjs，失败则内置兜底 ----------------
async function loadCore(injected) {
  const m = injected || bundledTelemetryCore;
  return m?.createTelemetryStore ? m : null;
}

const SEED_SITES = SITES.map((s) => s.slug);
function createFallbackStore(seed = false) {
  const events = [];
  const rnd = (a, b) => Math.round(a + Math.random() * (b - a));
  if (seed) {
    const now = Date.now();
    SEED_SITES.forEach((site, i) => {
      for (let k = 0; k < 6 + (8 - i) * 2; k++) events.push({ type: 'pageview', site, sessionId: `seed-${site}-${k % 5}`, ts: now - rnd(0, 3600e3), seed: true });
      events.push({ type: 'vitals', site, metrics: { ttfb: rnd(60, 400), fcp: rnd(300, 1500), lcp: rnd(900, 3200), cls: Math.random() * 0.15 }, ts: now - rnd(0, 600e3), seed: true });
    });
  }
  const norm = (e) => ({ ts: Date.now(), ...e, site: String(e?.site || 'hub').slice(0, 40), type: String(e?.type || 'custom').slice(0, 40) });
  return {
    fallback: true,
    ingest(input) {
      const list = (Array.isArray(input) ? input : [input]).filter((e) => e && typeof e === 'object').slice(0, 200).map(norm);
      events.push(...list); if (events.length > 5000) events.splice(0, events.length - 5000);
      return { accepted: list.length };
    },
    getSummary({ site } = {}) {
      const by = {}; const now = Date.now(); const sessions = new Set(); const online = new Set();
      for (const sSlug of (site ? [site] : SEED_SITES)) {
        by[sSlug] = { pv: 0, uv: 0, online: 0, errors: 0, customEvents: 0, vitals: { ttfb: null, fcp: null, lcp: null, cls: null }, status: 'unknown', latencyMs: null, lastSeen: null, topEvents: {}, _u: new Set(), _o: new Set() };
      }
      for (const e of events) {
        if (site && e.site !== site) continue;
        const s = by[e.site] ||= { pv: 0, uv: 0, online: 0, errors: 0, customEvents: 0, vitals: { ttfb: null, fcp: null, lcp: null, cls: null }, status: 'unknown', latencyMs: null, lastSeen: null, topEvents: {}, _u: new Set(), _o: new Set() };
        if (e.type === 'pageview') { s.pv++; s._u.add(e.sessionId || e.sid || 'anon'); sessions.add(e.sessionId || e.sid || 'anon'); }
        if (e.type === 'error') s.errors++;
        if (e.type === 'custom' || e.name) { s.customEvents++; const n = e.name || e.type; s.topEvents[n] = (s.topEvents[n] || 0) + 1; }
        const vit = e.vitals || e.metrics;
        if (e.type === 'vitals' && vit) Object.assign(s.vitals, Object.fromEntries(Object.entries(vit).filter(([, v]) => typeof v === 'number')));
        if (now - e.ts < 120e3) { s._o.add(e.sessionId || e.sid || 'anon'); online.add(e.sessionId || e.sid || 'anon'); }
        s.lastSeen = Math.max(s.lastSeen || 0, e.ts);
      }
      const bySite = {}; let lcpSum = 0; let lcpN = 0;
      for (const [k, s] of Object.entries(by)) {
        const { _u, _o, ...rest } = s; rest.uv = _u.size; rest.online = _o.size;
        rest.topEvents = Object.entries(rest.topEvents).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, count]) => ({ name, count }));
        if (rest.vitals.lcp) { lcpSum += rest.vitals.lcp; lcpN++; }
        if (rest.lastSeen) rest.status = rest.errors > 5 ? 'degraded' : 'up';
        bySite[k] = rest;
      }
      const totals = Object.values(bySite).reduce((t, s) => ({ pv: t.pv + s.pv, uv: t.uv, online: t.online, errors: t.errors + s.errors, customEvents: t.customEvents + s.customEvents, avgLcpMs: t.avgLcpMs }), { pv: 0, uv: sessions.size, online: online.size, errors: 0, customEvents: 0, avgLcpMs: lcpN ? Math.round(lcpSum / lcpN) : 0 });
      const alerts = Object.entries(bySite).filter(([, s]) => s.errors > 5 || (s.vitals.lcp || 0) > 4000).map(([k, s]) => ({ site: k, level: 'warn', message: s.errors > 5 ? `${k} 错误数 ${s.errors} 超过阈值` : `${k} LCP ${Math.round(s.vitals.lcp)}ms 过慢` }));
      return { totals, bySite, recentEvents: events.slice(-30).reverse(), alerts, timeline: [], seeded: !!seed, source: 'fallback' };
    },
    simulate({ mode = 'spike', count = 25 } = {}) {
      const n = Math.min(500, Math.max(1, Number(count) || 25)); const list = [];
      for (let i = 0; i < n; i++) {
        const site = SEED_SITES[rnd(0, SEED_SITES.length - 1)];
        list.push(mode === 'errors' && i % 2 ? { type: 'error', site, message: 'Simulated TypeError: Cannot read properties of undefined', simulated: true } : { type: 'pageview', site, sessionId: `sim-${rnd(1, 1e6)}`, simulated: true });
      }
      this.ingest(list); return { generated: n, mode };
    },
    evaluateAlerts(rules = []) { const sum = this.getSummary(); return rules.filter((r) => { const s = sum.bySite[r.site] || {}; return r.metric === 'errors' ? (s.errors || 0) > r.threshold : (s.latencyMs || 0) > r.threshold; }); }
  };
}

async function fallbackProbe(targets, fetchImpl = fetch) {
  return Promise.all(targets.map(async (t) => {
    const t0 = Date.now(); const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 3500);
    try {
      const r = await fetchImpl(t.url, { method: 'GET', signal: ctl.signal, redirect: 'follow' });
      return { slug: t.slug, name: t.name, url: t.url, ok: r.ok, status: r.status, latencyMs: Date.now() - t0, checkedAt: new Date().toISOString() };
    } catch (e) {
      return { slug: t.slug, name: t.name, url: t.url, ok: false, status: 0, latencyMs: Date.now() - t0, checkedAt: new Date().toISOString(), error: e?.name === 'AbortError' ? 'timeout' : String(e?.message || e) };
    } finally { clearTimeout(timer); }
  }));
}

// ---------------- GitHub 快照兜底 ----------------
const GITHUB_SNAPSHOT = [
  ...APPS.map((a, i) => ({ name: a.repo.split('/').pop(), full_name: `vancats/${a.repo.split('/').pop()}`, html_url: a.repo, description: a.desc, language: 'Swift', stargazers_count: 0, forks_count: 0, updated_at: new Date(Date.UTC(2026, 11, 12 - i)).toISOString() })),
  { name: 'van-website', full_name: 'vancats/van-website', html_url: 'https://github.com/vancats/van-website', description: 'VanCats 个人平台：主站、VanBot、VanPulse 遥测与子站矩阵', language: 'JavaScript', stargazers_count: 0, forks_count: 0, updated_at: '2026-12-13T00:00:00Z' },
  { name: 'lawn-defense', full_name: 'vancats/lawn-defense', html_url: 'https://github.com/vancats/lawn-defense', description: '草坪保卫战 Web 小游戏', language: 'JavaScript', stargazers_count: 0, forks_count: 0, updated_at: '2026-12-07T00:00:00Z' }
];
const slimRepo = (r) => ({ name: r.name, full_name: r.full_name, html_url: r.html_url, description: r.description, language: r.language, stargazers_count: r.stargazers_count, forks_count: r.forks_count, updated_at: r.updated_at });

// ---------------- 留言板 ----------------
export const escapeHtml = (s) => String(s).replace(/[&<>"'`/]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;', '/': '&#47;' }[c]));

// ---------------- LLM 代理（OpenAI 兼容：OpenAI / DeepSeek / OpenRouter / 本地网关 / Gemini） ----------------
const PROVIDERS = {
  openai: { base: 'https://api.openai.com/v1', model: 'gpt-4o-mini', env: 'OPENAI_API_KEY' },
  deepseek: { base: 'https://api.deepseek.com/v1', model: 'deepseek-chat', env: 'DEEPSEEK_API_KEY' },
  openrouter: { base: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini', env: 'OPENROUTER_API_KEY' },
  custom: { base: 'http://127.0.0.1:11434/v1', model: 'llama3.2', env: 'CUSTOM_LLM_API_KEY' },
  gemini: { base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash', env: 'GEMINI_API_KEY' }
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
        app: { type: 'string', enum: [...APPS.map((a) => a.id), ...LABS.map((a) => a.id), 'all'] }
      }
    }
  }
}));

const ALLOWED_LLM_URL = /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$))/i;
function resolveLlm(body, env) {
  const provider = PROVIDERS[body?.provider]
    ? body.provider
    : (env.OPENAI_API_KEY ? 'openai' : env.DEEPSEEK_API_KEY ? 'deepseek' : env.OPENROUTER_API_KEY ? 'openrouter' : env.GEMINI_API_KEY ? 'gemini' : (body?.provider || 'openai'));
  const conf = PROVIDERS[provider] || PROVIDERS.openai;
  const customBase = typeof body?.baseUrl === 'string' && ALLOWED_LLM_URL.test(body.baseUrl.trim()) ? body.baseUrl.trim() : null;
  const base = (customBase || conf.base).replace(/\/+$/, '');
  const isLocalGateway = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(base);
  const apiKey = (typeof body?.apiKey === 'string' && body.apiKey.trim()) || env[conf.env] || (isLocalGateway ? 'local' : '');
  if (!apiKey) return null;
  return { provider, apiKey, base, model: (typeof body?.model === 'string' && body.model.trim()) || env[`${provider.toUpperCase()}_MODEL`] || conf.model };
}

// ---------------- 订阅源：RSS 2.0 + JSON Feed 1.1 ----------------
const xmlEsc = (s) => String(s ?? '').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const feedDate = (d) => new Date(/^\d{4}-\d{2}$/.test(d) ? `${d}-01T00:00:00Z` : `${d}T00:00:00Z`);
export function feedItems(origin = 'https://vancats.me') {
  const items = [
    ...SEED_NOTES.map((n) => ({ id: `${origin}/#garden/${n.id}`, url: `${origin}/#garden`, title: n.title, content_text: n.body, date: n.date, tags: n.tags })),
    ...TIMELINE.map((t, i) => ({ id: `${origin}/#timeline/${t.date}-${i}`, url: `${origin}/#timeline`, title: `${t.kind === 'site' ? '子站上线' : t.kind === 'app' ? '软件发版' : '实验动态'} · ${t.title}`, content_text: t.desc, date: t.date, tags: [t.kind] })),
    ...CATALOG_APPS.map((a) => ({ id: `${a.repo}/releases/tag/v${a.version}`, url: `${a.repo}/releases`, title: `${a.name} v${a.version} 发布`, content_text: `${a.desc}\n安装：${a.install}`, date: '2026-12-11', tags: ['macOS', 'release'] }))
  ];
  return items.map((x) => ({ ...x, date_published: feedDate(x.date).toISOString() })).sort((a, b) => b.date_published.localeCompare(a.date_published));
}
export function buildRss(origin = 'https://vancats.me') {
  const items = feedItems(origin).map((x) => `    <item>\n      <title>${xmlEsc(x.title)}</title>\n      <link>${xmlEsc(x.url)}</link>\n      <guid isPermaLink="false">${xmlEsc(x.id)}</guid>\n      <pubDate>${new Date(x.date_published).toUTCString()}</pubDate>\n${x.tags.map((t) => `      <category>${xmlEsc(t)}</category>\n`).join('')}      <description>${xmlEsc(x.content_text)}</description>\n    </item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n  <channel>\n    <title>VanCats Nexus</title>\n    <link>${xmlEsc(origin)}/</link>\n    <atom:link href="${xmlEsc(origin)}/feed.xml" rel="self" type="application/rss+xml"/>\n    <description>数字花园精选、macOS 软件发版与子站上线动态</description>\n    <language>zh-CN</language>\n    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>\n${items}\n  </channel>\n</rss>\n`;
}
export function buildJsonFeed(origin = 'https://vancats.me') {
  return { version: 'https://jsonfeed.org/version/1.1', title: 'VanCats Nexus', home_page_url: `${origin}/`, feed_url: `${origin}/feed.json`, description: '数字花园精选、macOS 软件发版与子站上线动态', language: 'zh-CN', authors: [{ name: 'VanCats', url: `${origin}/` }], items: feedItems(origin).map(({ date, ...x }) => x) };
}

// ---------------- 安全头与 SEO 体检：仅白名单站点 + 可信同源，防 SSRF ----------------
const AUDIT_TRUSTED_HOST = /^(localhost|127\.0\.0\.1|\[::1\]|vancats\.me|[a-z0-9-]+\.vancats\.me|[a-z0-9-]+\.pages\.dev|[a-z0-9-]+\.netlify\.app)$/i;
export function auditUrls(target, origin) {
  const site = SITES.find((s) => s.slug === target);
  if (!site) return null;
  const urls = [];
  try { const o = new URL(origin); if (/^https?:$/.test(o.protocol) && AUDIT_TRUSTED_HOST.test(o.hostname)) urls.push(new URL(target === 'hub' ? '/' : `/${target}/`, o.origin).href); } catch { /* origin 不可信则只探测线上 */ }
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
    [seo.hasVanProbe, 10, '接入 /sdk/van-probe.js 探针以纳入 VanPulse 监控']
  ];
  return { target, url, ok: res.ok, status: res.status, latencyMs, sizeBytes: new TextEncoder().encode(html).length, score: checks.reduce((s, [pass, w]) => s + (pass ? w : 0), 0), headers, seo, recommendations: checks.filter(([pass]) => !pass).map(([, , tip]) => tip), checkedAt: new Date().toISOString() };
}

// ---------------- 工厂 ----------------
export function createApiHandler(options = {}) {
  const env = options.env || (typeof process !== 'undefined' ? process.env : {}) || {};
  const fetchImpl = options.fetch || ((...a) => fetch(...a));
  let store = null; let probeFn = null; let lastProbe = null;
  const guestbook = [{ id: 'seed-1', name: 'VanBot', message: '欢迎来到 VanCats 留言板，留下你的足迹。', ts: STARTED }];
  let ghCache = null;

  async function getStore() {
    if (store) return store;
    const core = await loadCore(options.telemetryCore);
    try { if (core) { store = core.createTelemetryStore(false); probeFn = core.probeSites; } } catch { store = null; }
    if (!store) store = createFallbackStore(false);
    if (!probeFn) probeFn = fallbackProbe;
    return store;
  }
  const summary = async (q = {}) => { const s = await getStore(); try { return await s.getSummary(q); } catch { return createFallbackStore(false).getSummary(q); } };

  function probeTargets(origin, scope) {
    const local = origin ? SITES.map((s) => ({ slug: s.slug, name: s.name, url: `${origin}/${s.slug === 'hub' ? '' : s.slug + '/'}` })) : [];
    const remote = [
      { slug: 'travel-live', name: '土耳其旅行站（线上）', url: 'https://travel.vancats.me' },
      { slug: 'pbz-live', name: '影之刃零图鉴（线上）', url: 'https://pbz.vancats.me' },
      { slug: 'lawn-live', name: '草坪保卫战（线上）', url: 'https://lawn.vancats.me' },
      { slug: 'github', name: 'GitHub', url: 'https://github.com/vancats' }
    ];
    return scope === 'local' ? local : scope === 'remote' ? remote : [...local, ...remote];
  }
  async function runProbe(origin, scope) {
    await getStore();
    const targets = probeTargets(origin, scope);
    let results;
    try { results = await probeFn(targets, fetchImpl); } catch { results = await fallbackProbe(targets, fetchImpl); }
    results = Array.isArray(results) ? results : (results?.results || []);
    try { await store.ingestProbe?.(results); } catch { /* 写回延迟失败不影响拨测结果 */ }
    const up = results.filter((r) => r.ok).length;
    lastProbe = { checkedAt: new Date().toISOString(), up, total: results.length, avgLatencyMs: results.length ? Math.round(results.reduce((a, r) => a + (r.latencyMs || 0), 0) / results.length) : null, results };
    return lastProbe;
  }

  async function getGithub() {
    if (ghCache && Date.now() - ghCache.at < 5 * 60e3) return { ...ghCache.data, source: 'cache' };
    try {
      const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 4000);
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
    let last = null;
    for (const u of urls) {
      const t0 = Date.now(); const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 5000);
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

  // 服务端可直接完成的工具
  async function serverExecute(intent, ctx) {
    const { tool, args } = intent;
    switch (tool) {
      case 'probe_sites': return runProbe(ctx.origin, ctx.probeScope);
      case 'analyze_telemetry': return summary(args.site ? { site: args.site } : {});
      case 'generate_digest': {
        const [snap, probe] = await Promise.all([summary(), lastProbe ? Promise.resolve(lastProbe) : runProbe(ctx.origin, ctx.probeScope)]);
        return { markdown: buildDigestMarkdown(snap, probe), summary: snap.totals, probe: { up: probe.up, total: probe.total, avgLatencyMs: probe.avgLatencyMs } };
      }
      case 'github_repos': return getGithub();
      case 'get_app_install': return { apps: args.app && args.app !== 'all' ? [...APPS, ...LABS].filter((a) => a.id === args.app) : APPS };
      case 'diagnose_errors': { const s = await summary(); return { errors: (s.recentEvents || []).filter((e) => e.type === 'error').slice(0, 10), totalErrors: s.totals?.errors || 0 }; }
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

  async function handleChat(request, ctx) {
    let body = {};
    try { body = await request.json(); } catch { return json({ error: '请求体必须是 JSON' }, 400); }
    const message = typeof body.message === 'string' ? body.message.slice(0, 4000) : '';
    if (!message.trim()) return json({ error: 'message 不能为空' }, 400);
    const persona = PERSONAS[body.persona] ? body.persona : 'assistant';
    const intent = detectIntent(message);
    const snap = await summary();
    const probeCtx = body.probeSnapshot || lastProbe;
    const metricsSnapshot = { totals: snap.totals, alerts: (snap.alerts || []).slice(0, 5) };
    const llm = resolveLlm(body, env);

    if (llm) {
      const history = (Array.isArray(body.history) ? body.history : []).slice(-10).filter((m) => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string').map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
      const messages = [{ role: 'system', content: systemPrompt(persona, snap, probeCtx) }, ...history, { role: 'user', content: message }];
      const actions = intent.tool && intent.tool !== 'help' ? [{ tool: intent.tool, args: intent.args, via: 'local-nlu' }] : [];
      try {
        const r = await fetchImpl(`${llm.base}/chat/completions`, {
          method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${llm.apiKey}` },
          body: JSON.stringify(body.stream ? { model: llm.model, messages, stream: true } : { model: llm.model, messages, tools: TOOL_SCHEMAS, tool_choice: 'auto' })
        });
        if (!r.ok) throw new Error(`${llm.provider} ${r.status}: ${(await r.text()).slice(0, 200)}`);
        if (body.stream && r.body) {
          return new Response(r.body, { status: 200, headers: { ...JSON_HEADERS, 'content-type': 'text/event-stream; charset=utf-8', 'x-vanbot-actions': encodeURIComponent(JSON.stringify(actions)), 'access-control-expose-headers': 'x-vanbot-actions' } });
        }
        const data = await r.json();
        const msg = data?.choices?.[0]?.message || {};
        const llmActions = (msg.tool_calls || []).map((c) => { let args = {}; try { args = JSON.parse(c.function?.arguments || '{}'); } catch { /* 忽略 */ } return { tool: c.function?.name, args, via: 'llm' }; }).filter((x) => TOOLS.some((t) => t.name === x.tool));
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

  return async function handle(request) {
    const url = new URL(request.url);
    const m = url.pathname.match(/\/api(\/.*)?$/);
    const route = (m?.[1] || '/').replace(/\/+$/, '') || '/';
    const method = request.method.toUpperCase();
    const ctx = { origin: options.origin || url.origin, probeScope: url.searchParams.get('scope') || options.probeScope };
    if (method === 'OPTIONS') return new Response(null, { status: 204, headers: JSON_HEADERS });
    try {
      if (route === '/' || route === '/health') {
        const s = await getStore();
        return json({ ok: true, service: 'vancats-api', version: '2.0.0', telemetryCore: s.fallback ? 'fallback' : 'sdk', llm: Object.fromEntries(Object.entries(PROVIDERS).map(([k, v]) => [k, Boolean(env[v.env])])), uptimeSec: Math.round((Date.now() - STARTED) / 1000), time: new Date().toISOString(), routes: ['/api/health', '/api/telemetry', '/api/telemetry/simulate', '/api/probe', '/api/chat', '/api/github', '/api/guestbook', '/api/feed.xml', '/api/feed.json', '/api/audit'] });
      }
      if (route === '/telemetry' && method === 'GET') return json(await summary({ site: url.searchParams.get('site') || undefined, window: url.searchParams.get('window') || undefined }));
      if (route === '/telemetry' && method === 'POST') {
        let body; try { body = await request.json(); } catch { try { body = JSON.parse(await request.text()); } catch { return json({ error: '无效 JSON' }, 400); } }
        const s = await getStore(); const r = await s.ingest(body?.events || body);
        return json({ ok: true, ...(r && typeof r === 'object' ? r : { accepted: r }) }, 202);
      }
      if (route === '/telemetry/simulate' && method === 'POST') {
        let body = {}; try { body = await request.json(); } catch { /* 允许空体 */ }
        const s = await getStore(); const r = await s.simulate({ mode: body.mode || 'spike', count: Math.min(500, Number(body.count) || 25) });
        return json({ ok: true, result: r, summary: await summary() });
      }
      if (route === '/probe' && method === 'GET') return json(await runProbe(ctx.origin, ctx.probeScope));
      if (route === '/chat' && method === 'POST') return await handleChat(request, ctx);
      if (route === '/github' && method === 'GET') return json(await getGithub());
      if (route === '/feed.xml' && method === 'GET') return new Response(buildRss(ctx.origin), { headers: { ...JSON_HEADERS, 'content-type': 'application/rss+xml; charset=utf-8', 'cache-control': 'public, max-age=600' } });
      if (route === '/feed.json' && method === 'GET') return json(buildJsonFeed(ctx.origin), 200, { 'content-type': 'application/feed+json; charset=utf-8', 'cache-control': 'public, max-age=600' });
      if (route === '/audit' && method === 'GET') {
        const target = (url.searchParams.get('target') || 'hub').trim().toLowerCase();
        const r = await runAudit(target, ctx.origin);
        return r ? json(r) : json({ error: `target 必须是白名单站点之一：${SITES.map((s) => s.slug).join(' / ')}` }, 400);
      }
      if (route === '/guestbook' && method === 'GET') return json({ entries: guestbook.slice(-100).reverse() });
      if (route === '/guestbook' && method === 'POST') {
        let body; try { body = await request.json(); } catch { return json({ error: '无效 JSON' }, 400); }
        const name = String(body?.name ?? '').trim(); const message = String(body?.message ?? '').trim();
        if (!message || message.length > 280) return json({ error: '留言长度需在 1-280 字之间' }, 400);
        if (name.length > 24) return json({ error: '昵称不能超过 24 字' }, 400);
        const entry = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: escapeHtml(name || '匿名访客'), message: escapeHtml(message), ts: Date.now() };
        guestbook.push(entry); if (guestbook.length > 500) guestbook.shift();
        return json({ ok: true, entry }, 201);
      }
      return json({ error: `未找到接口 ${method} ${route}` }, 404);
    } catch (e) {
      return json({ error: '服务器内部错误', detail: String(e?.message || e) }, 500);
    }
  };
}

let singleton = null;
export default function handleRequest(request, env) {
  if (!singleton) singleton = createApiHandler({ env: { ...(typeof process !== 'undefined' ? process.env : {}), ...(env || {}) } });
  return singleton(request);
}
