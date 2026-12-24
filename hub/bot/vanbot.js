// VanBot 个人助手前端：侧边抽屉（#vanbot-drawer-root）+ 双栏工作台（#vanbot-page-root）。
// 双模驱动：OpenAI 兼容接口（OpenAI / DeepSeek / OpenRouter / 本地网关）或 Google Gemini，以及零配置本地指令引擎。
import { detectIntent, flavor, systemPrompt, buildDigestMarkdown, PERSONAS, TOOLS, SITES, THEMES, APPS, LABS } from './intent-engine.mjs';

const LS = { hist: 'vanbot_history_v1', set: 'vanbot_settings_v1', persona: 'vanbot_persona_v1', notes: 'vanbot_garden_notes', todos: 'vanbot_todos', links: 'vanbot_shortlinks' };
const PROVIDERS = {
  openai: { name: 'OpenAI', base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  deepseek: { name: 'DeepSeek', base: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  openrouter: { name: 'OpenRouter', base: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
  custom: { name: '本地网关 / 自定义', base: 'http://127.0.0.1:11434/v1', model: 'llama3.2' },
  gemini: { name: 'Google Gemini', base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash' }
};
const ALLOWED_BASE_URL = /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$))/i;

// ---------------- 工具函数 ----------------
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const md = (s) => esc(s).replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/`([^`\n]+)`/g, '<code>$1</code>');
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 隐私模式/配额满时忽略 */ } };
const uid = () => Math.random().toString(36).slice(2, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const B = () => window.VanHubBridge || null;
const P = () => window.VanProbe || null;
const siteInfo = (slug) => SITES.find((s) => s.slug === slug);
const siteName = (slug) => siteInfo(slug)?.name || slug;
const siteOnlineUrl = (slug) => siteInfo(slug)?.onlineUrl || (slug === 'hub' ? 'https://vancats.me' : `https://${slug}.vancats.me`);
const sitePath = (slug) => (slug === 'hub' ? '/' : `/${slug}/`);
const fmt = (n) => (n == null || Number.isNaN(n) ? '-' : typeof n === 'number' ? (Math.abs(n) >= 1000 ? n.toLocaleString('zh-CN') : String(Math.round(n * 100) / 100)) : String(n));
async function safe(fn) { try { return await fn(); } catch { return undefined; } }
async function api(path, opts = {}, timeout = 8000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(path, { ...opts, signal: ctl.signal, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (!/json/.test(r.headers.get('content-type') || '')) throw new Error('非 JSON 响应');
    return await r.json();
  } finally { clearTimeout(t); }
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    try { const ta = Object.assign(document.createElement('textarea'), { value: text }); ta.style.cssText = 'position:fixed;opacity:0'; document.body.append(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch { return false; }
  }
}
const notify = (msg, type = 'info') => { safe(() => B()?.notify?.(msg, type)); };

// 本页真实 JS 异常环形缓冲
const caught = [];
const pushErr = (e) => { caught.push({ ...e, ts: Date.now(), site: 'hub' }); if (caught.length > 30) caught.shift(); };
window.addEventListener('error', (ev) => pushErr({ message: ev.message || String(ev.error), stack: ev.error?.stack || `${ev.filename}:${ev.lineno}:${ev.colno}`, source: 'window.onerror' }));
window.addEventListener('unhandledrejection', (ev) => pushErr({ message: `Unhandled rejection: ${ev.reason?.message || ev.reason}`, stack: ev.reason?.stack || '', source: 'unhandledrejection' }));

// ---------------- 状态 ----------------
const savedPersona = load(LS.persona, 'assistant');
const state = {
  persona: PERSONAS[savedPersona] ? savedPersona : 'assistant',
  settings: { provider: 'auto', apiKey: '', model: '', baseUrl: '', ...load(LS.set, {}) },
  messages: load(LS.hist, []).filter((m) => m && m.id).slice(-60),
  busy: false,
  serverLlm: false,
  pvSamples: [],
  lastProbe: null
};
const views = new Set();
const persist = () => save(LS.hist, state.messages.slice(-60).map((m) => ({ ...m, streaming: false })));

function addMessage(m) { const msg = { id: uid(), ts: Date.now(), receipts: [], chips: [], ...m }; state.messages.push(msg); views.forEach((v) => v.append(msg)); persist(); return msg; }
function patch(msg) { views.forEach((v) => v.patch(msg)); if (!msg.streaming) persist(); }
function setBusy(b) { state.busy = b; views.forEach((v) => v.busy(b)); }

function modeLabel() {
  const s = state.settings;
  if (s.provider === 'local') return { llm: false, text: '本地指令引擎' };
  const conf = PROVIDERS[s.provider];
  const isLocalGw = s.provider === 'custom' && ALLOWED_BASE_URL.test(s.baseUrl || conf?.base || '');
  if (conf && (s.apiKey || isLocalGw)) return { llm: true, text: `${conf.name} · ${s.model || conf.model}` };
  if (state.serverLlm) return { llm: true, text: '服务端大模型' };
  return { llm: false, text: '本地指令引擎' };
}

// ---------------- 回执渲染 ----------------
const kv = (pairs) => `<div class="vg-kv">${pairs.map(([k, v, cls = '']) => `<div><span>${esc(k)}</span><strong class="${cls}">${esc(fmt(v))}</strong></div>`).join('')}</div>`;
const table = (head, rows) => `<table class="vg-table"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const bar = (v, max) => `<div class="vg-bar"><i style="width:${Math.max(3, Math.min(100, (v / (max || 1)) * 100))}%"></i></div>`;
const lcpCls = (v) => (v == null || v === 0 ? '' : v <= 2500 ? 'vg-ok' : v <= 4000 ? 'vg-warn' : 'vg-bad');

function receiptHtml(r) {
  const tool = TOOLS.find((t) => t.name === r.tool) || { icon: '·', label: r.tool };
  const badge = r.status === 'run' ? '<span class="vg-badge run">执行中</span>' : r.ok ? '<span class="vg-badge ok">完成</span>' : '<span class="vg-badge fail">失败</span>';
  return `<div class="vg-receipt" data-rid="${r.id}"><div class="vg-receipt-head"><span>${tool.icon}</span><b>${esc(r.title || tool.label)}</b><code>${esc(r.tool)}</code>${badge}</div>${r.html ? `<div class="vg-receipt-body">${r.html}</div>` : ''}</div>`;
}
function chipsHtml(chips) {
  if (!chips?.length) return '';
  return `<div class="vg-chips">${chips.map((c, i) => `<button type="button" class="vg-chip" data-chip="${i}">${esc(c.label)}</button>`).join('')}</div>`;
}
function messageHtml(m) {
  const p = PERSONAS[m.persona] || PERSONAS[state.persona] || PERSONAS.assistant;
  const avatar = m.role === 'user' ? 'U' : p.avatar;
  const text = m.text ? `<div class="vg-text${m.streaming ? ' vg-cursor' : ''}">${md(m.text)}</div>` : (m.streaming ? '<div class="vg-text vg-typing"><i></i><i></i><i></i></div>' : '');
  const meta = m.role === 'bot' && !m.streaming ? `<div class="vg-meta">${esc(p.name)} · ${m.mode === 'llm' ? '模型' : '本地'} · ${new Date(m.ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</div>` : '';
  return `<div class="vg-avatar" aria-hidden="true">${avatar}</div><div class="vg-bubble">${text}${(m.receipts || []).map(receiptHtml).join('')}${chipsHtml(m.chips)}${meta}</div>`;
}

// ---------------- 遥测与拨测读取 ----------------
async function getSummary() {
  const local = await safe(() => P()?.getLocalSnapshot?.());
  const server = await safe(() => api('/api/telemetry', {}, 5000));
  const primary = server?.totals ? server : local?.totals ? local : null;
  return { primary, local, server, source: server?.totals ? '/api/telemetry' : local?.totals ? 'VanProbe 本地' : '无数据' };
}
const totalsNow = async () => (await getSummary()).primary?.totals || {};

async function browserProbe() {
  return Promise.all(SITES.map(async (s) => {
    const t0 = performance.now();
    try { const r = await fetch(sitePath(s.slug), { cache: 'no-store' }); return { slug: s.slug, name: s.name, url: sitePath(s.slug), ok: r.ok, status: r.status, latencyMs: Math.round(performance.now() - t0) }; }
    catch (e) { return { slug: s.slug, name: s.name, url: sitePath(s.slug), ok: false, status: 0, latencyMs: Math.round(performance.now() - t0), error: String(e.message || e) }; }
  }));
}

async function fetchProbeResults() {
  let results; let source;
  const viaBridge = await safe(() => B()?.probeAllSites?.());
  const arr = Array.isArray(viaBridge) ? viaBridge : viaBridge?.results;
  if (arr?.length) { results = arr; source = 'VanHubBridge'; }
  if (!results) { const j = await safe(() => api('/api/probe', {}, 9000)); if (j?.results?.length) { results = j.results; source = '/api/probe'; } }
  if (!results) { results = await browserProbe(); source = '浏览器直连'; }
  state.lastProbe = { at: Date.now(), source, results };
  return state.lastProbe;
}

const ROOT_CAUSES = [
  [/cannot read propert|undefined is not an object|of undefined|of null|is not a function/i, '空值/未定义访问：对象未初始化或接口字段变更。', '补充可选链 `obj?.prop` 与空值守卫，核对响应结构。'],
  [/is not defined|referenceerror/i, '引用了未声明变量或脚本顺序错误。', '检查 `<script defer>` 与 `import` 路径。'],
  [/failed to fetch|networkerror|load failed|err_connection|timeout/i, '网络请求失败：后端不可达、CORS 拦截或超时。', '为 fetch 增加超时与错误提示，检查 `/api/*` 与 CORS 头。'],
  [/chunk|loading module|dynamically imported module/i, '模块加载失败：旧缓存指向已更新的资源。', '刷新 CDN 缓存或对动态 import 做失败重试。'],
  [/script error/i, '跨域脚本报错详情被浏览器隐藏。', '为外部脚本添加 `crossorigin="anonymous"` 并配置 CORS。'],
  [/quota|storage/i, 'localStorage 配额满或隐私模式不可写。', '写入时使用 try/catch 并限制缓存条目数。']
];
const diagnose = (msg) => ROOT_CAUSES.find(([re]) => re.test(msg || '')) || [null, '未知类型异常。', '定位堆栈首行代码帧并补充边界校验。'];

// ---------------- 工具执行器 ----------------
const EXEC = {
  async probe_sites() {
    const { results, source } = await fetchProbeResults();
    const up = results.filter((r) => r.ok).length;
    const max = Math.max(...results.map((r) => r.latencyMs || 0), 1);
    const avg = results.length ? Math.round(results.reduce((a, r) => a + (r.latencyMs || 0), 0) / results.length) : 0;
    const slow = results.filter((r) => r.ok).sort((a, b) => (b.latencyMs || 0) - (a.latencyMs || 0))[0];
    return {
      ok: true, title: `全站拨测 · ${up}/${results.length} 在线`,
      html: kv([['在线', `${up}/${results.length}`, up === results.length ? 'vg-ok' : 'vg-warn'], ['平均延迟', `${avg}ms`], ['最慢节点', slow ? `${slow.latencyMs}ms` : '-']]) +
        table(['站点', '状态', '延迟', ''], results.map((r) => [esc(r.name || siteName(r.slug)), r.ok ? `<span class="vg-ok">● ${r.status}</span>` : `<span class="vg-bad">● ${esc(r.error || r.status || 'down')}</span>`, `${r.latencyMs ?? '-'}ms`, bar(r.latencyMs || 0, max)])) +
        `<div class="vg-note">来源：${esc(source)}</div>`,
      summary: `拨测 ${results.length} 个目标，${up} 个在线，平均 ${avg}ms${slow ? `，最慢 ${slow.name || slow.slug} (${slow.latencyMs}ms)` : ''}`,
      chips: [{ label: '生成运维简报', cmd: '/digest' }, { label: '查看真实遥测', cmd: '/stats' }, { label: '安全体检', cmd: '/audit hub' }]
    };
  },

  async audit_site(args = {}) {
    const target = SITES.some((s) => s.slug === args.target) ? args.target : 'hub';
    const r = await safe(() => api(`/api/audit?target=${encodeURIComponent(target)}`, {}, 8000));
    await safe(() => window.VanPlusBridge?.runSiteAudit?.(target));
    if (!r || r.error) return { ok: false, title: `安全体检失败 · ${target}`, html: `<div class="vg-note vg-bad">${esc(r?.error || '请求 /api/audit 失败')}</div>`, summary: r?.error || '体检接口不可用' };
    const cls = r.score >= 80 ? 'vg-ok' : r.score >= 55 ? 'vg-warn' : 'vg-bad';
    const h = r.headers || {}, s = r.seo || {};
    const flag = (v) => v ? '<span class="vg-ok">✓</span>' : '<span class="vg-warn">缺失</span>';
    return {
      ok: true, title: `安全与 SEO 体检 · ${siteName(target)} (${r.score}/100)`,
      html: kv([['综合得分', `${r.score}/100`, cls], ['HTTP', `${r.status} · ${r.latencyMs}ms`, r.ok ? 'vg-ok' : 'vg-bad'], ['体积', `${(r.sizeBytes / 1024).toFixed(1)} KB`]]) +
        table(['检查项', '状态'], [['CSP 安全策略', flag(h.csp)], ['X-Content-Type-Options', flag(h.xContentTypeOptions)], ['Referrer-Policy', flag(h.referrerPolicy)], ['<title>', s.title ? esc(s.title.slice(0, 32)) : flag(false)], ['Meta Description', flag(s.hasDescription)], ['VanProbe 探针', flag(s.hasVanProbe)]]) +
        (r.recommendations?.length ? `<div class="vg-note">待优化：${esc(r.recommendations.slice(0, 3).join('；'))}</div>` : '<div class="vg-note vg-ok">全部检查项均已通过。</div>'),
      summary: `${siteName(target)} 体检得分 ${r.score}/100（HTTP ${r.status}，${r.latencyMs}ms）`,
      chips: [{ label: '体检 arcade', cmd: '/audit arcade' }, { label: '体检 lawn-defense', cmd: '/audit lawn-defense' }, { label: '全站拨测', cmd: '/probe' }]
    };
  },

  async analyze_telemetry(args = {}) {
    const { primary, local, server, source } = await getSummary();
    if (!primary) return { ok: false, title: '真实遥测', html: '<div class="vg-note">尚未采集到遥测数据。确认页面已引入 /sdk/van-probe.js。</div>', summary: '暂无遥测数据' };
    const t = primary.totals || {};
    const by = Object.entries(primary.bySite || {}).filter(([k]) => !args.site || k === args.site);
    const hot = by.slice().sort((a, b) => (b[1].pv || 0) - (a[1].pv || 0));
    const alerts = primary.alerts || [];
    const maxPv = Math.max(hot[0]?.[1].pv || 0, 1);
    return {
      ok: true, title: `真实遥测 · ${args.site ? siteName(args.site) : '全站'}`,
      html: kv([['PV', t.pv], ['UV', t.uv], ['在线', t.online, t.online ? 'vg-ok' : ''], ['错误', t.errors, t.errors ? 'vg-bad' : ''], ['平均 LCP', t.avgLcpMs ? `${Math.round(t.avgLcpMs)}ms` : '-', lcpCls(t.avgLcpMs)], ['告警', alerts.length, alerts.length ? 'vg-warn' : '']]) +
        table(['子站', 'PV', 'UV', 'LCP', '错误', '占比'], hot.slice(0, 8).map(([k, s]) => [esc(siteName(k)), fmt(s.pv), fmt(s.uv), `<span class="${lcpCls(s.vitals?.lcp)}">${s.vitals?.lcp ? Math.round(s.vitals.lcp) + 'ms' : '-'}</span>`, s.errors ? `<span class="vg-bad">${s.errors}</span>` : '0', bar(s.pv || 0, maxPv)])) +
        (alerts.length ? `<div class="vg-note">告警：${alerts.slice(0, 4).map((a) => esc(a.message || a.rule)).join('；')}</div>` : '') +
        `<div class="vg-note">来源：${esc(source)}（零假种子）${server?.totals && local?.totals ? ` · 本机探针 PV ${fmt(local.totals.pv)}` : ''}</div>`,
      summary: `真实遥测：PV ${t.pv}、UV ${t.uv}、在线 ${t.online}、错误 ${t.errors}、告警 ${alerts.length} 条`,
      chips: [{ label: '生成运维简报', cmd: '/digest' }, { label: '报错诊断', cmd: '/errors' }, { label: '全站拨测', cmd: '/probe' }]
    };
  },

  async diagnose_errors() {
    const { local, server } = await getSummary();
    const pool = [...caught, ...((local?.recentEvents || []).filter((e) => e.type === 'error')), ...((server?.recentEvents || []).filter((e) => e.type === 'error'))];
    const seen = new Map();
    for (const e of pool) {
      const msg = e.message || e.payload?.message || e.error || '未知错误';
      const key = `${e.site || 'hub'}|${msg}`;
      const cur = seen.get(key);
      if (cur) cur.count++; else seen.set(key, { msg, site: e.site || 'hub', stack: e.stack || e.payload?.stack || '', count: 1 });
    }
    const list = [...seen.values()].sort((a, b) => b.count - a.count).slice(0, 5);
    if (!list.length) return { ok: true, title: '报错诊断 · 零报错', html: '<div class="vg-note">当前窗口内未捕获到真实前端报错或未处理 Promise 拒绝。</div>', summary: '当前零报错', chips: [{ label: '全站拨测', cmd: '/probe' }, { label: '安全体检', cmd: '/audit hub' }] };
    return {
      ok: true, title: `报错诊断 · ${list.length} 类问题`,
      html: list.map((e) => { const [, cause, fix] = diagnose(e.msg); return `<div><div><b class="vg-bad">×${e.count}</b> <b>${esc(siteName(e.site))}</b> · <code>${esc(e.msg.slice(0, 140))}</code></div>${e.stack ? `<pre class="vg-pre">${esc(String(e.stack).slice(0, 500))}</pre>` : ''}<div class="vg-note">原因：${esc(cause)}\n建议：${esc(fix)}</div></div>`; }).join(''),
      summary: list.map((e) => `${siteName(e.site)}: ${e.msg.slice(0, 80)}`).join('；'),
      chips: [{ label: '生成运维简报', cmd: '/digest' }]
    };
  },

  async open_subsite(args = {}) {
    const slug = args.slug || 'arcade';
    const mode = args.mode === 'tab' ? 'tab' : 'split';
    const url = sitePath(slug);
    const online = siteOnlineUrl(slug);
    let via = '抽屉预览';
    const r = await safe(() => B()?.openSite ? Promise.resolve(B().openSite(slug, { mode })).then(() => true) : false);
    if (!r) { via = '新标签页'; window.open(online, '_blank', 'noopener'); }
    else if (mode === 'tab') via = '新标签页';
    return {
      ok: true, title: `${via} · ${siteName(slug)}`,
      html: `<div class="vg-note">本地：<a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a> · 线上：<a href="${esc(online)}" target="_blank" rel="noopener">${esc(online.replace(/^https?:\/\//, ''))}</a></div>`,
      summary: `已通过${via}打开 ${siteName(slug)}`,
      chips: [{ label: '新标签打开线上', href: online }, { label: '安全体检', cmd: `/audit ${slug}` }]
    };
  },

  async create_garden_note(args = {}) {
    const title = args.title || `随记 · ${new Date().toLocaleDateString('zh-CN')}`;
    const recent = state.messages.filter((m) => m.role === 'user').slice(-5).map((m) => `- ${m.text}`).join('\n');
    const t = await totalsNow();
    const content = args.content || `# ${title}\n\n> 生成时间：${new Date().toLocaleString('zh-CN')}\n\n## 当前真实遥测\n- PV ${fmt(t.pv)} / UV ${fmt(t.uv)} / 在线 ${fmt(t.online)} / 错误 ${fmt(t.errors)}\n\n## 上下文\n${recent || '- （暂无）'}\n`;
    const tags = args.tags || ['VanBot'];
    const note = { id: uid(), title, content, tags, createdAt: new Date().toISOString() };
    const bridgeRes = await safe(() => B()?.addNote ? Promise.resolve(B().addNote({ title, content, tags })) : null);
    const viaBridge = Boolean(bridgeRes);
    if (!viaBridge) save(LS.notes, [note, ...load(LS.notes, [])].slice(0, 100));
    const authLocked = Boolean(window.VanHubCtx?.auth?.configured && !window.VanHubCtx?.auth?.authenticated);
    return {
      ok: true, title: viaBridge ? `笔记已写入云端 ·《${title}》` : `本地草稿已保存 ·《${title}》`,
      html: `<pre class="vg-pre">${esc(content)}</pre><div class="vg-note">目标：${viaBridge ? '主站云端笔记库' : (authLocked ? '本地草稿（未登录站长控制台，未写入云端）' : '本地存储 vanbot_garden_notes')} · 标签：${esc(tags.join(', '))}</div>`,
      summary: viaBridge ? `笔记《${title}》已写入云端` : `笔记《${title}》已保存为本地草稿`,
      chips: [{ label: '复制 Markdown', copy: content }, { label: '打开文章页', nav: 'notes' }]
    };
  },

  async manage_todo(args = {}) {
    const text = String(args.text || '待办事项').slice(0, 120);
    const bridgeRes = await safe(() => B()?.addTodo ? Promise.resolve(B().addTodo(text)) : null);
    const viaBridge = Boolean(bridgeRes);
    if (!viaBridge) save(LS.todos, [{ id: uid(), text, done: false, ts: Date.now() }, ...load(LS.todos, [])].slice(0, 200));
    const authLocked = Boolean(window.VanHubCtx?.auth?.configured && !window.VanHubCtx?.auth?.authenticated);
    return {
      ok: true, title: viaBridge ? '已添加云端待办' : '已添加本地待办',
      html: `<div>☐ ${esc(text)}</div><div class="vg-note">保存至：${viaBridge ? '主站云端待办清单' : (authLocked ? '本地待办（未登录站长控制台，未同步云端）' : '本地存储 vanbot_todos')}</div>`,
      summary: `待办「${text}」已添加`
    };
  },

  async create_shortlink(args = {}) {
    const slug = String(args.slug || uid().slice(0, 5)).toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 32);
    const target = args.target || '/';
    const bridgeRes = await safe(() => B()?.createShortlink ? Promise.resolve(B().createShortlink({ slug, target })) : null);
    const viaBridge = Boolean(bridgeRes);
    if (!viaBridge) save(LS.links, { ...load(LS.links, {}), [slug]: { target, clicks: 0, createdAt: Date.now() } });
    const authLocked = Boolean(window.VanHubCtx?.auth?.configured && !window.VanHubCtx?.auth?.authenticated);
    const full = `${location.origin}/go/${slug}`;
    return {
      ok: viaBridge || !authLocked, title: viaBridge ? `云端短链 · /go/${slug}` : (authLocked ? `需要站长登录 · /go/${slug}` : `本地短链 · /go/${slug}`),
      html: kv([['短链', `/go/${slug}`], ['目标', target]]) + `<div class="vg-note">${viaBridge ? '保存至：主站云端短链库（边缘 302 生效）' : (authLocked ? '未登录站长控制台，仅记录于本机缓存，线上 /go 跳转不会生效。请先登录「控制台」。' : '保存至：本地存储 vanbot_shortlinks')}</div>`,
      summary: viaBridge ? `/go/${slug} → ${target}` : (authLocked ? '创建云端短链需先登录站长控制台' : `/go/${slug} → ${target}`),
      chips: viaBridge ? [{ label: '复制短链', copy: full }] : [{ label: '前往控制台登录', nav: 'admin' }]
    };
  },

  async generate_digest() {
    const [{ primary }, probe] = await Promise.all([
      getSummary(),
      state.lastProbe && Date.now() - state.lastProbe.at < 60_000 ? Promise.resolve(state.lastProbe) : fetchProbeResults()
    ]);
    const markdown = buildDigestMarkdown(primary, probe);
    const title = `运维简报 · ${new Date().toISOString().slice(0, 10)}`;
    const up = probe.results.filter((r) => r.ok).length;
    const t = primary?.totals || { pv: 0, errors: 0 };
    return {
      ok: true, title: `运维简报 · ${up}/${probe.results.length} 在线`,
      html: `<pre class="vg-pre">${esc(markdown)}</pre>`,
      summary: `已基于真实拨测（${up}/${probe.results.length} 在线）与遥测（PV ${t.pv ?? 0}，错误 ${t.errors ?? 0}）生成 Markdown 简报`,
      chips: [
        { label: '复制 Markdown', copy: markdown },
        { label: '一键写入笔记', saveNote: { title, content: markdown, tags: ['运维简报', 'VanBot'] } }
      ]
    };
  },

  async get_app_install(args = {}) {
    const apps = args.app && args.app !== 'all' ? [...APPS, ...LABS].filter((a) => a.id === args.app) : APPS;
    const copied = apps.length === 1 ? await copy(apps[0].install) : false;
    return {
      ok: true, title: `macOS 工具安装 · ${apps.map((a) => a.name).join(' / ')}`,
      html: apps.map((a) => `<div><b>${esc(a.name)}</b> <span class="vg-note">— ${esc(a.desc)}</span><pre class="vg-pre">${esc(a.install)}</pre></div>`).join('') + `<div class="vg-note">${copied ? '安装命令已复制到剪贴板。' : '点击下方按钮复制安装命令。'}</div>`,
      summary: apps.map((a) => `${a.name}: ${a.install}`).join('\n'),
      chips: apps.flatMap((a) => [{ label: `复制 ${a.name}`, copy: a.install }, ...(a.repo ? [{ label: '仓库', href: a.repo }] : [])])
    };
  },

  async github_repos() {
    let data = await safe(() => api('/api/github', {}, 6000));
    if (!data?.repos) { const list = await safe(() => fetch('https://api.github.com/users/vancats/repos?sort=updated').then((r) => (r.ok ? r.json() : null))); if (Array.isArray(list)) data = { repos: list, source: 'github-direct' }; }
    if (!data?.repos) data = { repos: APPS.map((a) => ({ name: a.repo.split('/').pop(), html_url: a.repo, description: a.desc, language: 'Swift', stargazers_count: 0 })), source: 'snapshot' };
    const repos = data.repos.slice(0, 8);
    return {
      ok: true, title: `开源更新 · ${data.repos.length} 个仓库`,
      html: table(['仓库', '语言', '★', '更新'], repos.map((r) => [`<a href="${esc(r.html_url)}" target="_blank" rel="noopener">${esc(r.name)}</a>`, esc(r.language || '-'), fmt(r.stargazers_count || 0), r.updated_at ? esc(r.updated_at.slice(0, 10)) : '-'])) + `<div class="vg-note">来源：${esc(data.source || 'api')}</div>`,
      summary: `${data.repos.length} 个仓库，最近更新：${repos.slice(0, 3).map((r) => r.name).join('、')}`,
      chips: [{ label: '打开 GitHub', href: 'https://github.com/vancats' }]
    };
  },

  async switch_theme(args = {}) {
    const theme = THEMES.find((t) => t.id === args.theme) || THEMES[0];
    const viaBridge = await safe(() => B()?.setTheme ? Promise.resolve(B().setTheme(theme.id)).then(() => true) : false);
    if (!viaBridge) document.documentElement.dataset.theme = theme.id;
    const other = THEMES.find((t) => t.id !== theme.id);
    return {
      ok: true, title: `主题 · ${theme.name}`,
      html: `<div class="vg-note">已切换为「${esc(theme.name)}」。</div>`,
      summary: `主题已切换为 ${theme.name}`,
      chips: other ? [{ label: `切换至${other.name}`, cmd: `/theme ${other.id}` }] : []
    };
  },

  async help() {
    return {
      ok: true, title: 'VanBot 指令清单',
      html: table(['指令', '说明'], TOOLS.map((t) => [`<code>${esc(t.cmd)}</code>`, esc(t.desc)])) + '<div class="vg-note">也支持自然语言，如「拨测全部站点」「打开草坪保卫战」「生成运维简报」。</div>',
      summary: '已列出全部 13 项指令',
      chips: [{ label: '/probe', cmd: '/probe' }, { label: '/stats', cmd: '/stats' }, { label: '/audit hub', cmd: '/audit hub' }, { label: '/digest', cmd: '/digest' }]
    };
  }
};

/** 执行单个工具调用，返回回执对象 */
export async function executeAction(action) {
  const a = typeof action === 'string' ? { tool: action, args: {} } : (action || {});
  const fn = EXEC[a.tool];
  if (!fn) return { id: uid(), tool: a.tool, ok: false, title: `未知工具 ${a.tool}`, html: '', summary: `未知工具 ${a.tool}` };
  try { return { id: uid(), tool: a.tool, args: a.args || {}, ...(await fn(a.args || {})) }; }
  catch (e) { return { id: uid(), tool: a.tool, ok: false, title: '执行失败', html: `<div class="vg-note vg-bad">${esc(e.message || e)}</div>`, summary: `执行失败：${e.message || e}` }; }
}

// ---------------- 回复生成 ----------------
function composeReply(tool, r) {
  if (r.reply) return r.reply;
  const p = state.persona;
  if (!r.ok) return `${flavor(p, 'fail')}${r.summary}`;
  const tail = p === 'architect'
    ? ({ probe_sites: '建议重点关注高延迟或离线节点。', analyze_telemetry: '建议结合 LCP 与错误分布定位瓶颈。', diagnose_errors: '建议按出现频次逐项修复。' }[tool] || '')
    : '';
  return `${flavor(p, 'ok', tool.length)}${r.summary ? ` ${r.summary}。` : ''}${tail ? `\n${tail}` : ''}`;
}

async function typewrite(msg, text) {
  msg.streaming = true; const step = Math.max(1, Math.ceil(text.length / 48));
  for (let i = 0; i < text.length; i += step) { msg.text = text.slice(0, i + step); patch(msg); await sleep(12); }
  msg.text = text; msg.streaming = false; patch(msg);
}

// SSE 解析（OpenAI 兼容 chat.completions 流）
async function readSSE(response, onDelta) {
  const reader = response.body.getReader(); const dec = new TextDecoder(); let buf = '';
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop();
    for (const line of lines) {
      const s = line.trim(); if (!s.startsWith('data:')) continue;
      const data = s.slice(5).trim(); if (data === '[DONE]') return;
      try { const d = JSON.parse(data).choices?.[0]?.delta?.content; if (d) onDelta(d); } catch { /* 忽略心跳 */ }
    }
  }
}

async function askLLM(text, msg, receipt) {
  const s = state.settings;
  const history = state.messages.filter((m) => m !== msg && m.text && !m.streaming).slice(-11, -1).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text }));
  const message = receipt ? `${text}\n\n[系统：已在平台上执行工具 ${receipt.tool}，结果摘要：${receipt.summary}。请基于真实结果简短回应，不要编造数据。]` : text;
  const provider = PROVIDERS[s.provider] ? s.provider : undefined;
  const probeSnapshot = state.lastProbe?.results ? { results: state.lastProbe.results } : undefined;
  const body = { message, persona: state.persona, history, stream: true, provider, apiKey: s.apiKey || undefined, model: s.model || undefined, baseUrl: s.baseUrl || undefined, probeSnapshot };
  const onDelta = (d) => { msg.text += d; patch(msg); };
  msg.text = ''; msg.streaming = true;

  // 1) 经服务端代理
  let r = await safe(() => fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  if (r?.ok && /event-stream/.test(r.headers.get('content-type') || '')) { await readSSE(r, onDelta); return true; }
  if (r?.ok && /json/.test(r.headers.get('content-type') || '')) { const j = await r.json(); if (j.mode === 'llm') { await typewrite(msg, j.reply); return true; } }

  // 2) 纯静态托管或本地网关：浏览器直连 OpenAI 兼容接口
  const conf = provider && PROVIDERS[provider];
  const base = (s.baseUrl || conf?.base || '').replace(/\/+$/, '');
  const isLocalGw = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(base);
  if (conf && base && (s.apiKey || isLocalGw)) {
    const { primary } = await getSummary();
    r = await safe(() => fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${s.apiKey || 'local'}` },
      body: JSON.stringify({ model: s.model || conf.model, stream: true, messages: [{ role: 'system', content: systemPrompt(state.persona, primary, probeSnapshot) }, ...history, { role: 'user', content: message }] })
    }));
    if (r?.ok && r.body) { await readSSE(r, onDelta); return true; }
  }
  return false;
}

// ---------------- 主入口 ----------------
export async function ask(input, opts = {}) {
  const text = String(input || '').trim();
  if (!text || state.busy) return null;
  if (!opts.silent) openDrawerIfNoPage();
  addMessage({ role: 'user', text });
  setBusy(true);
  const msg = addMessage({ role: 'bot', text: '', persona: state.persona, streaming: true, mode: 'local' });
  try {
    const intent = detectIntent(text);
    let receipt = null;
    if (intent.tool) {
      const placeholder = { id: uid(), tool: intent.tool, status: 'run', title: `${TOOLS.find((t) => t.name === intent.tool)?.label || intent.tool} · 执行中…` };
      msg.receipts = [placeholder]; patch(msg);
      receipt = await executeAction({ tool: intent.tool, args: intent.args });
      msg.receipts = [receipt]; msg.chips = receipt.chips || []; patch(msg);
    }
    const ml = modeLabel();
    let done = false;
    if (ml.llm) { msg.mode = 'llm'; done = await safe(() => askLLM(text, msg, receipt)); if (!done) msg.mode = 'local'; }
    if (!done) {
      if (receipt) await typewrite(msg, composeReply(intent.tool, receipt));
      else {
        const j = await safe(() => api('/api/chat', { method: 'POST', body: JSON.stringify({ message: text, persona: state.persona, probeSnapshot: state.lastProbe?.results ? { results: state.lastProbe.results } : undefined }) }, 15000));
        if (j?.mode === 'llm' && j.reply) {
          msg.mode = 'llm'; await typewrite(msg, j.reply);
          for (const a of j.actions || []) { const r = await executeAction(a); msg.receipts.push(r); msg.chips = r.chips || []; patch(msg); }
        } else if (/^(你好|hi|hello|嗨|在吗)/i.test(text)) {
          await typewrite(msg, PERSONAS[state.persona].greet);
        } else {
          msg.chips = [{ label: '/probe 拨测', cmd: '/probe' }, { label: '/stats 遥测', cmd: '/stats' }, { label: '/digest 简报', cmd: '/digest' }, { label: '/help 全部指令', cmd: '/help' }];
          await typewrite(msg, flavor(state.persona, 'none'));
        }
      }
    }
    msg.streaming = false; patch(msg);
    return { reply: msg.text, receipts: msg.receipts };
  } catch (e) {
    msg.streaming = false; msg.text = `${flavor(state.persona, 'fail')}${e.message || e}`; patch(msg);
    return null;
  } finally { setBusy(false); }
}

export function setPersona(id) {
  if (!PERSONAS[id] || id === state.persona) return state.persona;
  state.persona = id; save(LS.persona, id);
  views.forEach((v) => v.persona(id));
  return id;
}

async function runChip(chip) {
  if (!chip) return;
  if (chip.cmd) return ask(chip.cmd);
  if (chip.copy) return copy(chip.copy).then((ok) => notify(ok ? '已复制到剪贴板' : '复制失败，请手动选择', ok ? 'success' : 'error'));
  if (chip.saveNote) {
    const r = await executeAction({ tool: 'create_garden_note', args: chip.saveNote });
    addMessage({ role: 'bot', text: r.ok ? `已写入笔记库：《${chip.saveNote.title}》。` : `写入失败：${r.summary}`, persona: state.persona, mode: 'local', receipts: [r], chips: r.chips || [] });
    notify(r.ok ? '运维简报已写入笔记库' : '写入失败', r.ok ? 'success' : 'error');
    return;
  }
  if (chip.href) window.open(chip.href, '_blank', 'noopener');
  else if (chip.nav) { closeDrawer(); safe(() => B()?.navigateView?.(chip.nav)); }
}

// ---------------- 视图 ----------------
function chatPanel(variant) {
  const el = document.createElement('section');
  el.className = 'vg-chat'; el.setAttribute('aria-label', 'VanBot 对话');
  const suggestions = ['/probe', '/stats', '/audit hub', '/digest', '/open lawn-defense', '/help'];
  el.innerHTML = `
    <header class="vg-head">
      <div class="vg-avatar" data-r="avatar">✦</div>
      <div class="vg-title"><strong>VanBot</strong><small><i class="vg-dot" data-r="dot"></i><span data-r="mode"></span></small></div>
      <div class="vg-seg" role="group" aria-label="模式切换">${Object.values(PERSONAS).map((p) => `<button type="button" class="vg-persona" data-persona="${p.id}" title="${esc(p.title)}">${esc(p.name)}</button>`).join('')}</div>
      <button type="button" class="vg-iconbtn" data-act="clear" title="清空对话" aria-label="清空对话">⌫</button>
      <button type="button" class="vg-iconbtn" data-act="settings" title="模型设置" aria-label="模型设置" aria-expanded="false">⚙</button>
      ${variant === 'drawer' ? '<button type="button" class="vg-iconbtn" data-act="close" title="关闭 (Esc)" aria-label="关闭">✕</button>' : ''}
    </header>
    <form class="vg-settings" data-r="settings" hidden>
      <div class="vg-row">
        <label>接口预设<select name="provider">
          <option value="auto">自动（服务端 / 本地引擎）</option>
          <option value="local">仅本地指令引擎</option>
          <option value="openai">OpenAI 兼容</option>
          <option value="deepseek">DeepSeek</option>
          <option value="openrouter">OpenRouter</option>
          <option value="custom">本地网关 / 自定义</option>
          <option value="gemini">Google Gemini</option>
        </select></label>
        <label>模型名称<input name="model" placeholder="留空使用默认模型" autocomplete="off"></label>
      </div>
      <label>Base URL（OpenAI 兼容地址或本地网关）<input name="baseUrl" placeholder="https://api.openai.com/v1" autocomplete="off"></label>
      <label>API Key（仅存本机浏览器，本地网关可留空）<input name="apiKey" type="password" placeholder="sk-… / AIza…" autocomplete="off"></label>
      <div class="vg-actions"><span class="vg-tip">自动注入实时拨测与真实遥测上下文</span><button type="button" class="vg-btn" data-act="clearkey">清除 Key</button><button type="submit" class="vg-btn primary">保存</button></div>
    </form>
    <div class="vg-log" data-r="log" role="log" aria-live="polite"></div>
    <div class="vg-suggest">${suggestions.map((s) => `<button type="button" class="vg-chip" data-cmd="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    <form class="vg-form" data-r="form">
      <div class="vg-inputwrap"><textarea class="vg-input" rows="1" placeholder="输入需求或 / 指令（/probe /audit /stats /digest）…" aria-label="输入消息"></textarea><button class="vg-send" type="submit" aria-label="发送">↑</button></div>
      <div class="vg-hint"><span>Enter 发送 · Shift+Enter 换行</span><span>${variant === 'drawer' ? '⌘/Ctrl + J 开关' : '工作台'}</span></div>
    </form>`;
  const log = $('[data-r=log]', el); const input = $('.vg-input', el); const send = $('.vg-send', el); const sf = $('[data-r=settings]', el);

  const node = (m) => { const d = document.createElement('div'); d.className = `vg-msg ${m.role}`; d.dataset.mid = m.id; d.innerHTML = messageHtml(m); return d; };
  const nearBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 120;
  const toBottom = () => { log.scrollTop = log.scrollHeight; };
  const syncHeader = () => {
    const p = PERSONAS[state.persona] || PERSONAS.assistant; const ml = modeLabel();
    $('[data-r=avatar]', el).textContent = p.avatar;
    $('[data-r=mode]', el).textContent = ml.text;
    $('[data-r=dot]', el).classList.toggle('llm', ml.llm);
    el.querySelectorAll('.vg-persona').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.persona === state.persona)));
  };
  const syncPlaceholders = (prov) => {
    const conf = PROVIDERS[prov];
    sf.elements.baseUrl.placeholder = conf ? conf.base : 'https://api.openai.com/v1';
    sf.elements.model.placeholder = conf ? conf.model : '默认模型';
  };
  const fillSettings = () => {
    for (const k of ['provider', 'model', 'apiKey', 'baseUrl']) sf.elements[k].value = state.settings[k] || (k === 'provider' ? 'auto' : '');
    syncPlaceholders(sf.elements.provider.value);
  };
  sf.elements.provider.addEventListener('change', () => {
    const prov = sf.elements.provider.value;
    syncPlaceholders(prov);
    const conf = PROVIDERS[prov];
    if (conf) { sf.elements.baseUrl.value = conf.base; if (!sf.elements.model.value) sf.elements.model.value = conf.model; }
  });

  const view = {
    el,
    append(m) { const stick = nearBottom(); log.append(node(m)); if (stick || m.role === 'user') toBottom(); },
    patch(m) { const d = log.querySelector(`[data-mid="${m.id}"]`); if (!d) return; const stick = nearBottom(); d.innerHTML = messageHtml(m); if (stick) toBottom(); },
    busy(b) { send.disabled = b; },
    persona: syncHeader,
    sync: syncHeader,
    reset() { log.innerHTML = ''; state.messages.forEach((m) => log.append(node(m))); toBottom(); },
    focus() { setTimeout(() => input.focus(), 50); }
  };

  el.addEventListener('click', (ev) => {
    const t = ev.target.closest('button, a'); if (!t || !el.contains(t)) return;
    if (t.dataset.cmd) return ask(t.dataset.cmd);
    if (t.dataset.persona) return setPersona(t.dataset.persona);
    if (t.dataset.chip != null) { const mid = t.closest('[data-mid]')?.dataset.mid; const m = state.messages.find((x) => x.id === mid); return runChip(m?.chips?.[Number(t.dataset.chip)]); }
    const act = t.dataset.act;
    if (act === 'close') closeDrawer();
    if (act === 'settings') { sf.hidden = !sf.hidden; t.setAttribute('aria-expanded', String(!sf.hidden)); if (!sf.hidden) fillSettings(); }
    if (act === 'clearkey') { state.settings.apiKey = ''; save(LS.set, state.settings); fillSettings(); views.forEach((v) => v.sync()); }
    if (act === 'clear') { state.messages = []; persist(); addMessage({ role: 'bot', text: PERSONAS[state.persona].greet, persona: state.persona }); views.forEach((v) => v.reset()); }
  });
  sf.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const baseUrl = sf.elements.baseUrl.value.trim();
    if (baseUrl && !ALLOWED_BASE_URL.test(baseUrl)) { notify('Base URL 需为 https:// 或本地 http://localhost 地址', 'error'); return; }
    state.settings = { provider: sf.elements.provider.value, model: sf.elements.model.value.trim(), apiKey: sf.elements.apiKey.value.trim(), baseUrl };
    save(LS.set, state.settings); sf.hidden = true; views.forEach((v) => v.sync()); notify('VanBot 模型设置已保存', 'success');
  });
  $('[data-r=form]', el).addEventListener('submit', (ev) => { ev.preventDefault(); const v = input.value; if (!v.trim() || state.busy) return; input.value = ''; input.style.height = ''; ask(v, { silent: true }); });
  input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); $('[data-r=form]', el).requestSubmit(); } });
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = `${Math.min(140, input.scrollHeight)}px`; });

  syncHeader(); view.reset();
  views.add(view);
  return view;
}

// ---- 抽屉（主站存在 #summon-bot 时不显示右下角悬浮按钮） ----
let drawer = null;
function mountDrawer(root) {
  if (drawer || !root || root.dataset.vgMounted) return;
  root.dataset.vgMounted = '1';
  const scope = document.createElement('div'); scope.className = 'vg-scope';
  const hasTopbarTrigger = Boolean(document.getElementById('summon-bot'));
  scope.innerHTML = `${hasTopbarTrigger ? '' : '<button type="button" class="vg-fab" aria-label="打开 VanBot（⌘/Ctrl + J）" title="VanBot · ⌘/Ctrl + J"><span>✦ VanBot</span><kbd>⌘J</kbd></button>'}<div class="vg-backdrop"></div><aside class="vg-drawer" role="dialog" aria-modal="false" aria-label="VanBot 侧边抽屉"></aside>`;
  const view = chatPanel('drawer');
  $('.vg-drawer', scope).append(view.el);
  const fab = $('.vg-fab', scope);
  if (fab) fab.addEventListener('click', () => openDrawer());
  $('.vg-backdrop', scope).addEventListener('click', () => closeDrawer());
  root.replaceChildren(scope);
  drawer = { scope, view, root };
}
export function openDrawer() { if (!drawer) mountDrawer(ensureDrawerRoot()); drawer.scope.classList.add('vg-open'); drawer.view.focus(); }
export function closeDrawer() { drawer?.scope.classList.remove('vg-open'); }
export function toggleDrawer() { if (drawer?.scope.classList.contains('vg-open')) closeDrawer(); else openDrawer(); }
function openDrawerIfNoPage() { if (!page || !page.root.isConnected || page.root.offsetParent === null) openDrawer(); }
function ensureDrawerRoot() {
  let root = document.getElementById('vanbot-drawer-root');
  if (!root) { root = document.createElement('div'); root.id = 'vanbot-drawer-root'; document.body.append(root); }
  return root;
}

// ---- 双栏工作台（#vanbot-page-root） ----
let page = null;
function mountPage(root) {
  if (!root || root.dataset.vgMounted) return;
  root.dataset.vgMounted = '1';
  const scope = document.createElement('div'); scope.className = 'vg-scope';
  scope.innerHTML = `<div class="vg-page"><aside class="vg-side">
      <div class="vg-card"><h4>真实遥测 <span data-r="src" style="text-transform:none;letter-spacing:0"></span></h4><div class="vg-live" data-r="live"></div><svg class="vg-spark" data-r="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"></svg></div>
      <div class="vg-card"><h4>快捷指令 · ${TOOLS.length}</h4><div class="vg-tools">${TOOLS.map((t) => `<button type="button" class="vg-tool" data-cmd="${esc(t.cmd)}" title="${esc(t.desc)}"><span>${t.icon}</span>${esc(t.label)}</button>`).join('')}</div></div>
    </aside></div>`;
  const view = chatPanel('page');
  $('.vg-page', scope).prepend(view.el);
  scope.addEventListener('click', (ev) => { const b = ev.target.closest('.vg-side [data-cmd]'); if (b) ask(b.dataset.cmd, { silent: true }); });
  root.replaceChildren(scope);
  page = { scope, view, root };
  refreshLive();
}

async function refreshLive() {
  if (!page) return;
  const { primary, source } = await getSummary();
  const t = primary?.totals || { pv: 0, uv: 0, online: 0, errors: 0 };
  state.pvSamples.push(t.pv || 0); if (state.pvSamples.length > 30) state.pvSamples.shift();
  $('[data-r=src]', page.scope).textContent = source;
  $('[data-r=live]', page.scope).innerHTML = [['PV', t.pv ?? 0], ['UV', t.uv ?? 0], ['在线', t.online ?? 0], ['错误', t.errors ?? 0]].map(([k, v]) => `<div><span>${k}</span><strong>${esc(fmt(v))}</strong></div>`).join('');
  const s = state.pvSamples; const min = Math.min(...s); const max = Math.max(...s); const pts = s.map((v, i) => `${(i / Math.max(1, s.length - 1)) * 100},${28 - ((v - min) / Math.max(1, max - min)) * 26}`).join(' ');
  $('[data-r=spark]', page.scope).innerHTML = s.length > 1 ? `<polyline points="${pts}" fill="none" stroke="var(--vg-text)" stroke-opacity="0.55" stroke-width="1.2" vector-effect="non-scaling-stroke"/>` : '';
}

// ---------------- 启动 ----------------
function scan() {
  const d = document.getElementById('vanbot-drawer-root'); if (d) mountDrawer(d);
  const p = document.getElementById('vanbot-page-root'); if (p) mountPage(p);
}
function boot() {
  if (!state.messages.length) state.messages.push({ id: uid(), role: 'bot', text: PERSONAS[state.persona].greet, persona: state.persona, ts: Date.now(), receipts: [], chips: [] });
  scan();
  new MutationObserver(() => { if (!drawer || !page) scan(); }).observe(document.body, { childList: true, subtree: true });
  setTimeout(() => { if (!drawer) mountDrawer(ensureDrawerRoot()); }, 2000);
  document.addEventListener('keydown', (ev) => {
    if ((ev.metaKey || ev.ctrlKey) && !ev.shiftKey && !ev.altKey && ev.key.toLowerCase() === 'j') { ev.preventDefault(); toggleDrawer(); }
    else if (ev.key === 'Escape' && drawer?.scope.classList.contains('vg-open')) closeDrawer();
  });
  window.addEventListener('vanhub:ready', () => { scan(); refreshLive(); });
  setInterval(refreshLive, 5000);
  safe(() => P()?.subscribe?.(() => { clearTimeout(boot.t); boot.t = setTimeout(refreshLive, 400); }));
  safe(async () => { const h = await api('/api/health', {}, 4000); state.serverLlm = Object.values(h?.llm || {}).some(Boolean); views.forEach((v) => v.sync()); });
  window.dispatchEvent(new CustomEvent('vanbot:ready'));
}

window.VanBot = { ask, openDrawer, closeDrawer, toggleDrawer, setPersona, executeAction, tools: TOOLS.map((t) => t.name), get persona() { return state.persona; }, version: '2.0.0' };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
