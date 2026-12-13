// VanBot 可执行 AI 智能体前端：抽屉驾驶舱（#vanbot-drawer-root）+ 全屏指挥中心（#vanbot-page-root）。
// 双模驱动：外部大模型（xAI / OpenAI 兼容 / Gemini，流式）或零配置本地意图引擎 + Tool-Calling。
import { detectIntent, roast, flavor, systemPrompt, PERSONAS, TOOLS, SITES, THEMES, APPS, LABS } from './intent-engine.mjs';

const LS = { hist: 'vanbot_history_v1', set: 'vanbot_settings_v1', persona: 'vanbot_persona_v1', notes: 'vanbot_garden_notes', todos: 'vanbot_todos', links: 'vanbot_shortlinks', alerts: 'vanbot_alert_rules' };
const PROVIDERS = {
  openai: { name: 'OpenAI 兼容', base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  gemini: { name: 'Google Gemini', base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash' }
};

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
const siteName = (slug) => SITES.find((s) => s.slug === slug)?.name || slug;
const sitePath = (slug) => (slug === 'hub' ? '/' : `/${slug}/`);
const fmt = (n) => (n == null || Number.isNaN(n) ? '-' : typeof n === 'number' ? (Math.abs(n) >= 1000 ? n.toLocaleString('zh-CN') : String(Math.round(n * 100) / 100)) : String(n));
async function safe(fn) { try { return await fn(); } catch { return undefined; } }
async function api(path, opts = {}, timeout = 8000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(path, { ...opts, signal: ctl.signal, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (!/json/.test(r.headers.get('content-type') || '')) throw new Error('非 JSON 响应（可能是纯静态托管）');
    return await r.json();
  } finally { clearTimeout(t); }
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    try { const ta = Object.assign(document.createElement('textarea'), { value: text }); ta.style.cssText = 'position:fixed;opacity:0'; document.body.append(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch { return false; }
  }
}
const notify = (msg, type = 'info') => { safe(() => B()?.notify?.(msg, type)); };

// 本页 JS 异常环形缓冲（diagnose_errors 用）
const caught = [];
const pushErr = (e) => { caught.push({ ...e, ts: Date.now(), site: 'hub' }); if (caught.length > 30) caught.shift(); };
window.addEventListener('error', (ev) => pushErr({ message: ev.message || String(ev.error), stack: ev.error?.stack || `${ev.filename}:${ev.lineno}:${ev.colno}`, source: 'window.onerror' }));
window.addEventListener('unhandledrejection', (ev) => pushErr({ message: `Unhandled rejection: ${ev.reason?.message || ev.reason}`, stack: ev.reason?.stack || '', source: 'unhandledrejection' }));

// ---------------- 状态 ----------------
const state = {
  persona: PERSONAS[load(LS.persona, 'vanbot')] ? load(LS.persona, 'vanbot') : 'vanbot',
  settings: { provider: 'auto', apiKey: '', model: '', baseUrl: '', ...load(LS.set, {}) },
  messages: load(LS.hist, []).filter((m) => m && m.id).slice(-60),
  busy: false,
  serverLlm: false,
  pvSamples: []
};
const views = new Set();
const persist = () => save(LS.hist, state.messages.slice(-60).map((m) => ({ ...m, streaming: false })));

function addMessage(m) { const msg = { id: uid(), ts: Date.now(), receipts: [], chips: [], ...m }; state.messages.push(msg); views.forEach((v) => v.append(msg)); persist(); return msg; }
function patch(msg) { views.forEach((v) => v.patch(msg)); if (!msg.streaming) persist(); }
function setBusy(b) { state.busy = b; views.forEach((v) => v.busy(b)); }

function modeLabel() {
  const s = state.settings;
  if (s.provider === 'local') return { llm: false, text: '本地智能引擎 · 零配置' };
  if (s.apiKey && PROVIDERS[s.provider]) return { llm: true, text: `${PROVIDERS[s.provider].name} · ${s.model || PROVIDERS[s.provider].model}` };
  if (state.serverLlm) return { llm: true, text: '后端大模型 · /api/chat' };
  return { llm: false, text: '本地智能引擎 · 零配置' };
}

// ---------------- 回执渲染 ----------------
const kv = (pairs) => `<div class="vg-kv">${pairs.map(([k, v, cls = '']) => `<div><span>${esc(k)}</span><strong class="${cls}">${esc(fmt(v))}</strong></div>`).join('')}</div>`;
const table = (head, rows) => `<table class="vg-table"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const bar = (v, max) => `<div class="vg-bar"><i style="width:${Math.max(3, Math.min(100, (v / (max || 1)) * 100))}%"></i></div>`;
const lcpCls = (v) => (v == null ? '' : v <= 2500 ? 'vg-ok' : v <= 4000 ? 'vg-warn' : 'vg-bad');

function receiptHtml(r) {
  const tool = TOOLS.find((t) => t.name === r.tool) || { icon: '⚙️', label: r.tool };
  const badge = r.status === 'run' ? '<span class="vg-badge run">执行中</span>' : r.ok ? '<span class="vg-badge ok">✓ 已执行</span>' : '<span class="vg-badge fail">✗ 失败</span>';
  return `<div class="vg-receipt" data-rid="${r.id}"><div class="vg-receipt-head"><span>${tool.icon}</span><b>${esc(r.title || tool.label)}</b><code>${esc(r.tool)}</code>${badge}</div>${r.html ? `<div class="vg-receipt-body">${r.html}</div>` : ''}</div>`;
}
function chipsHtml(chips) {
  if (!chips?.length) return '';
  return `<div class="vg-chips">${chips.map((c, i) => `<button type="button" class="vg-chip" data-chip="${i}">${esc(c.label)}</button>`).join('')}</div>`;
}
function messageHtml(m) {
  const p = PERSONAS[m.persona] || PERSONAS[state.persona];
  const avatar = m.role === 'user' ? '🧑‍💻' : p.avatar;
  const text = m.text ? `<div class="vg-text${m.streaming ? ' vg-cursor' : ''}">${md(m.text)}</div>` : (m.streaming ? '<div class="vg-text vg-typing"><i></i><i></i><i></i></div>' : '');
  const meta = m.role === 'bot' && !m.streaming ? `<div class="vg-meta">${esc(p.name)} · ${m.mode === 'llm' ? '大模型' : '本地引擎'} · ${new Date(m.ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</div>` : '';
  return `<div class="vg-avatar" aria-hidden="true">${avatar}</div><div class="vg-bubble">${text}${(m.receipts || []).map(receiptHtml).join('')}${chipsHtml(m.chips)}${meta}</div>`;
}

// 番茄钟倒计时（回执中 data-end 元素，全局刷新，重渲染也不丢）
setInterval(() => {
  document.querySelectorAll('.vg-countdown[data-end]').forEach((el) => {
    const left = Math.max(0, Number(el.dataset.end) - Date.now());
    el.textContent = `${String(Math.floor(left / 60000)).padStart(2, '0')}:${String(Math.floor(left / 1000) % 60).padStart(2, '0')}`;
    if (!left && !el.dataset.done) {
      el.dataset.done = '1';
      if (!B()?.startPomodoro) { notify('番茄钟结束，休息一下！', 'success'); safe(() => Notification.permission === 'granted' && new Notification('VanBot 番茄钟', { body: '专注时间结束，起来走走 🍅' })); }
    }
  });
}, 1000);

// ---------------- 遥测读取 ----------------
async function getSummary() {
  const local = await safe(() => P()?.getLocalSnapshot?.());
  const server = await safe(() => api('/api/telemetry', {}, 5000));
  const primary = server?.totals ? server : local?.totals ? local : null;
  return { primary, local, server, source: server?.totals ? '/api/telemetry' : local?.totals ? 'VanProbe 本地快照' : '无数据' };
}
const totalsNow = async () => (await safe(() => P()?.getLocalSnapshot?.()))?.totals || (await safe(() => api('/api/telemetry', {}, 4000)))?.totals || {};

async function browserProbe() {
  return Promise.all(SITES.map(async (s) => {
    const t0 = performance.now();
    try { const r = await fetch(sitePath(s.slug), { cache: 'no-store' }); return { slug: s.slug, name: s.name, url: sitePath(s.slug), ok: r.ok, status: r.status, latencyMs: Math.round(performance.now() - t0) }; } catch (e) { return { slug: s.slug, name: s.name, url: sitePath(s.slug), ok: false, status: 0, latencyMs: Math.round(performance.now() - t0), error: String(e.message || e) }; }
  }));
}

const ROOT_CAUSES = [
  [/cannot read propert|undefined is not an object|of undefined|of null|is not a function/i, '空值/未定义访问：对象在使用前未初始化或接口返回结构变化。', '使用可选链 `obj?.prop`、为异步数据加载态做守卫，并核对接口字段。'],
  [/is not defined|referenceerror/i, '引用了未声明的变量或脚本加载顺序错误。', '检查 `<script>` 加载顺序/`defer`，或模块是否正确 `import`。'],
  [/failed to fetch|networkerror|load failed|err_connection|timeout/i, '网络请求失败：后端不可达、CORS 拦截或离线。', '为 fetch 增加超时与重试，确认 `/api/*` 已部署、CORS 头 `Access-Control-Allow-Origin` 正确。'],
  [/chunk|loading module|dynamically imported module/i, '模块/分包加载失败：发布后旧缓存引用了已删除的文件。', '为静态资源加内容哈希，部署后刷新 CDN 缓存，并对动态 import 做失败重试。'],
  [/script error/i, '跨域脚本错误被浏览器屏蔽了详情。', '为第三方脚本加 `crossorigin="anonymous"` 并在源站返回 CORS 头。'],
  [/resizeobserver/i, 'ResizeObserver 循环通知，一般无害。', '可在上报端过滤该噪音。'],
  [/quota|storage/i, 'localStorage 配额溢出或隐私模式不可写。', '写入时 try/catch，并对环形缓冲做容量上限。'],
  [/simulat/i, '这是混沌演练注入的模拟异常。', '无需修复，可用于验证告警链路是否生效。']
];
const diagnose = (msg) => ROOT_CAUSES.find(([re]) => re.test(msg || '')) || [null, '未知类型异常。', '根据堆栈定位首个业务代码帧，补充边界校验与错误上报上下文。'];

// ---------------- 工具执行器 ----------------
const EXEC = {
  async probe_sites() {
    let results; let source;
    const viaBridge = await safe(() => B()?.probeAllSites?.());
    const arr = Array.isArray(viaBridge) ? viaBridge : viaBridge?.results;
    if (arr?.length) { results = arr; source = 'VanHubBridge'; }
    if (!results) { const j = await safe(() => api('/api/probe', {}, 9000)); if (j?.results?.length) { results = j.results; source = '/api/probe'; } }
    if (!results) { results = await browserProbe(); source = '浏览器直连测速'; }
    const up = results.filter((r) => r.ok).length; const max = Math.max(...results.map((r) => r.latencyMs || 0), 1);
    const slow = results.filter((r) => r.ok).sort((a, b) => (b.latencyMs || 0) - (a.latencyMs || 0))[0];
    return {
      ok: true, title: `全站拨测 · ${up}/${results.length} 在线`,
      html: kv([['在线', `${up}/${results.length}`, up === results.length ? 'vg-ok' : 'vg-warn'], ['平均延迟', `${Math.round(results.reduce((a, r) => a + (r.latencyMs || 0), 0) / results.length)}ms`], ['最慢', slow ? `${slow.latencyMs}ms` : '-']]) +
        table(['站点', '状态', '延迟', ''], results.map((r) => [esc(r.name || siteName(r.slug)), r.ok ? `<span class="vg-ok">● ${r.status}</span>` : `<span class="vg-bad">● ${esc(r.error || r.status || 'down')}</span>`, `${r.latencyMs ?? '-'}ms`, bar(r.latencyMs || 0, max)])) + `<div class="vg-note">数据源：${esc(source)}</div>`,
      summary: `拨测 ${results.length} 个目标，${up} 个在线${slow ? `，最慢 ${slow.name || slow.slug} ${slow.latencyMs}ms` : ''}${up < results.length ? `，离线：${results.filter((r) => !r.ok).map((r) => r.name || r.slug).join('、')}` : ''}`,
      chips: [{ label: `🚨 延迟超 ${Math.max(800, Math.round((slow?.latencyMs || 600) * 1.5))}ms 告警`, cmd: `延迟超过 ${Math.max(800, Math.round((slow?.latencyMs || 600) * 1.5))}ms 告警` }, { label: '📊 看遥测数据', cmd: '/stats' }, { label: '🔥 毒舌点评', cmd: '/roast' }]
    };
  },

  async analyze_telemetry(args = {}) {
    const { primary, local, server, source } = await getSummary();
    if (!primary) return { ok: false, title: '遥测分析', html: '<div class="vg-note">VanProbe 探针与 /api/telemetry 都没有数据。确认已引入 /sdk/van-probe.js。</div>', summary: '暂无遥测数据' };
    const t = primary.totals || {}; const by = Object.entries(primary.bySite || {}).filter(([k]) => !args.site || k === args.site);
    const hot = by.slice().sort((a, b) => (b[1].pv || 0) - (a[1].pv || 0));
    const slow = by.filter(([, s]) => s.vitals?.lcp).sort((a, b) => b[1].vitals.lcp - a[1].vitals.lcp)[0];
    const alerts = primary.alerts || []; const maxPv = hot[0]?.[1].pv || 1;
    return {
      ok: true, title: `遥测分析 · ${args.site ? siteName(args.site) : '全站'}`,
      html: kv([['PV', t.pv], ['UV', t.uv], ['在线', t.online, 'vg-ok'], ['错误', t.errors, t.errors ? 'vg-bad' : ''], ['平均 LCP', t.avgLcpMs != null ? `${Math.round(t.avgLcpMs)}ms` : '-', lcpCls(t.avgLcpMs)], ['告警', alerts.length, alerts.length ? 'vg-warn' : '']]) +
        table(['子站', 'PV', 'UV', 'LCP', '错误', '热度'], hot.slice(0, 8).map(([k, s]) => [esc(siteName(k)), fmt(s.pv), fmt(s.uv), `<span class="${lcpCls(s.vitals?.lcp)}">${s.vitals?.lcp ? Math.round(s.vitals.lcp) + 'ms' : '-'}</span>`, s.errors ? `<span class="vg-bad">${s.errors}</span>` : '0', bar(s.pv || 0, maxPv)])) +
        (alerts.length ? `<div class="vg-note">⚠️ ${alerts.slice(0, 4).map((a) => esc(a.message || a.title || JSON.stringify(a))).join('\n⚠️ ')}</div>` : '') +
        `<div class="vg-note">数据源：${esc(source)}${server?.totals && local?.totals ? `（本地探针快照 PV ${fmt(local.totals.pv)}）` : ''}</div>`,
      summary: `PV ${t.pv}、UV ${t.uv}、在线 ${t.online}、错误 ${t.errors}；最火子站 ${hot[0] ? siteName(hot[0][0]) + `（${hot[0][1].pv} PV）` : '无'}；LCP 瓶颈 ${slow ? siteName(slow[0]) + ` ${Math.round(slow[1].vitals.lcp)}ms` : '无'}；告警 ${alerts.length} 条`,
      chips: [slow && { label: `🪟 分屏检查 ${siteName(slow[0])}`, cmd: `分屏打开 ${slow[0]}` }, { label: '🩺 诊断报错', cmd: '/errors' }, { label: '🌪️ 混沌演练', cmd: '/simulate' }].filter(Boolean)
    };
  },

  async diagnose_errors() {
    const { local, server } = await getSummary();
    const pool = [...caught, ...((local?.recentEvents || []).filter((e) => e.type === 'error')), ...((server?.recentEvents || []).filter((e) => e.type === 'error'))];
    const seen = new Map();
    for (const e of pool) { const msg = e.message || e.payload?.message || e.error || '未知错误'; const key = `${e.site}|${msg}`; const cur = seen.get(key); if (cur) cur.count++; else seen.set(key, { msg, site: e.site || 'hub', stack: e.stack || e.payload?.stack || '', count: 1 }); }
    const list = [...seen.values()].sort((a, b) => b.count - a.count).slice(0, 5);
    if (!list.length) return { ok: true, title: '异常诊断 · 零报错', html: '<div class="vg-note">最近没有捕获到 JS 报错或 Promise 拒绝。干净得可疑——可以跑一次异常演练验证告警链路。</div>', summary: '最近零报错', chips: [{ label: '🌪️ 注入异常演练', cmd: '/simulate 异常' }] };
    return {
      ok: true, title: `异常诊断 · ${list.length} 类问题`,
      html: list.map((e) => { const [, cause, fix] = diagnose(e.msg); return `<div><div><b class="vg-bad">✗</b> <b>${esc(siteName(e.site))}</b> ×${e.count} · <code>${esc(e.msg.slice(0, 140))}</code></div>${e.stack ? `<pre class="vg-pre">${esc(String(e.stack).slice(0, 600))}</pre>` : ''}<div class="vg-note">根因：${esc(cause)}\n修复：${esc(fix)}</div></div>`; }).join(''),
      summary: list.map((e) => `${siteName(e.site)}: ${e.msg.slice(0, 80)}（${diagnose(e.msg)[1]}）`).join('；'),
      chips: [{ label: '🚨 错误数超 5 告警', cmd: '错误数超过 5 个告警' }]
    };
  },

  async open_subsite(args = {}) {
    const slug = args.slug || 'arcade'; const mode = args.mode === 'tab' ? 'tab' : 'split';
    const url = sitePath(slug);
    let via = 'VanHubBridge';
    const r = await safe(() => B()?.openSite ? Promise.resolve(B().openSite(slug, { mode })).then(() => true) : false);
    if (!r) { via = '新标签页'; window.open(url, '_blank', 'noopener'); }
    return { ok: true, title: `${mode === 'split' && r ? '分屏沙盒' : '新标签'}打开 · ${siteName(slug)}`, html: `<div class="vg-note">路径：<a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a> · 线上：<a href="https://${esc(slug)}.vancats.me" target="_blank" rel="noopener">${esc(slug)}.vancats.me</a> · 方式：${esc(via)}</div>`, summary: `已通过${via}打开 ${siteName(slug)}`, chips: [{ label: '↗ 新标签打开', href: url }, { label: '📡 拨测它', cmd: '/probe' }] };
  },

  async trigger_chaos_drill(args = {}) {
    const mode = args.mode || 'spike'; const count = Math.min(200, args.count || 25);
    const before = await totalsNow();
    let events = 0; const unsub = await safe(() => P()?.subscribe?.(() => { events++; }));
    const used = [];
    if (await safe(() => B()?.simulateTraffic ? Promise.resolve(B().simulateTraffic({ mode, count })).then(() => true) : false)) used.push('VanHubBridge.simulateTraffic');
    else if (await safe(() => P()?.simulateBurst ? Promise.resolve(P().simulateBurst({ mode, count })).then(() => true) : false)) used.push('VanProbe.simulateBurst');
    const srv = await safe(() => api('/api/telemetry/simulate', { method: 'POST', body: JSON.stringify({ mode, count }) }, 5000));
    if (srv?.ok) used.push('POST /api/telemetry/simulate');
    await sleep(1500);
    if (typeof unsub === 'function') unsub();
    const after = await totalsNow();
    const d = (k) => (after[k] ?? 0) - (before[k] ?? 0);
    return {
      ok: used.length > 0, title: `混沌演练 · ${mode === 'errors' ? '异常注入' : '流量洪峰'} ×${count}`,
      html: kv([['PV', `${fmt(before.pv)} → ${fmt(after.pv)}`, 'vg-ok'], ['在线', `${fmt(before.online)} → ${fmt(after.online)}`], ['错误', `${fmt(before.errors)} → ${fmt(after.errors)}`, d('errors') > 0 ? 'vg-bad' : ''], ['实时事件', events]]) + `<div class="vg-note">通道：${esc(used.join(' + ') || '无可用通道（探针与后端均未就绪）')}</div>`,
      summary: `演练完成，PV +${d('pv')}，错误 +${d('errors')}，实时事件 ${events} 条`,
      chips: [{ label: '📊 查看大盘', cmd: '/stats' }, { label: '🩺 诊断异常', cmd: '/errors' }, { label: '🪟 打开监控大盘', nav: 'pulse' }]
    };
  },

  async create_garden_note(args = {}) {
    const title = args.title || `VanBot 随记 · ${new Date().toLocaleDateString('zh-CN')}`;
    const recent = state.messages.filter((m) => m.role === 'user').slice(-5).map((m) => `- ${m.text}`).join('\n');
    const t = await totalsNow();
    const content = args.content || `# ${title}\n\n> 由 VanBot（${PERSONAS[state.persona].name}）于 ${new Date().toLocaleString('zh-CN')} 自动生成\n\n## 平台快照\n- PV ${fmt(t.pv)} / UV ${fmt(t.uv)} / 在线 ${fmt(t.online)} / 错误 ${fmt(t.errors)}\n\n## 最近的对话线索\n${recent || '- （暂无）'}\n\n## 待补充\n- [ ] 结论与下一步\n`;
    const tags = args.tags || ['VanBot'];
    const note = { id: uid(), title, content, tags, createdAt: new Date().toISOString() };
    const viaBridge = await safe(() => B()?.addNote ? Promise.resolve(B().addNote({ title, content, tags })).then(() => true) : false);
    if (!viaBridge) save(LS.notes, [note, ...load(LS.notes, [])].slice(0, 100));
    return { ok: true, title: `花园笔记 ·《${title}》`, html: `<pre class="vg-pre">${esc(content)}</pre><div class="vg-note">写入：${viaBridge ? '数字花园（VanHubBridge.addNote）' : '本地存储 vanbot_garden_notes'} · 标签：${esc(tags.join(', '))}</div>`, summary: `笔记《${title}》已写入`, chips: [{ label: '📋 复制 Markdown', copy: content }, { label: '🌱 打开数字花园', nav: 'garden' }] };
  },

  async manage_todo_focus(args = {}) {
    if (args.kind === 'focus') {
      const minutes = Math.min(180, Math.max(1, Number(args.minutes) || 25));
      const viaBridge = await safe(() => B()?.startPomodoro ? Promise.resolve(B().startPomodoro(minutes)).then(() => true) : false);
      safe(() => Notification.permission === 'default' && Notification.requestPermission());
      return { ok: true, title: `番茄钟 · ${minutes} 分钟`, html: `<div class="vg-countdown" data-end="${Date.now() + minutes * 60000}">${String(minutes).padStart(2, '0')}:00</div><div class="vg-note">${viaBridge ? '已同步到专注工作台（VanHubBridge.startPomodoro）' : '已在 VanBot 内启动倒计时'}，结束时提醒你。</div>`, summary: `${minutes} 分钟番茄钟已启动`, chips: [{ label: '🌧️ 去专注工作台', nav: 'focus' }] };
    }
    const text = String(args.text || '待办事项').slice(0, 120);
    const viaBridge = await safe(() => B()?.addTodo ? Promise.resolve(B().addTodo(text)).then(() => true) : false);
    if (!viaBridge) save(LS.todos, [{ id: uid(), text, done: false, ts: Date.now() }, ...load(LS.todos, [])].slice(0, 200));
    return { ok: true, title: '新增待办', html: `<div>☐ ${esc(text)}</div><div class="vg-note">写入：${viaBridge ? 'VanHubBridge.addTodo' : '本地存储 vanbot_todos'}</div>`, summary: `待办「${text}」已添加`, chips: [{ label: '🍅 开 25 分钟专注', cmd: '/focus 25' }] };
  },

  async create_shortlink(args = {}) {
    const slug = String(args.slug || uid().slice(0, 5)).toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 32);
    const target = args.target || '/';
    const viaBridge = await safe(() => B()?.createShortlink ? Promise.resolve(B().createShortlink({ slug, target })).then(() => true) : false);
    if (!viaBridge) save(LS.links, { ...load(LS.links, {}), [slug]: { target, clicks: 0, createdAt: Date.now() } });
    const full = `${location.origin}/go/${slug}`;
    return { ok: true, title: `短链 · /go/${slug}`, html: kv([['短链', `/go/${slug}`], ['目标', target]]) + `<div class="vg-note">写入：${viaBridge ? 'VanHubBridge.createShortlink' : '本地存储 vanbot_shortlinks'}</div>`, summary: `/go/${slug} → ${target}`, chips: [{ label: '📋 复制短链', copy: full }] };
  },

  async configure_alert(args = {}) {
    const rule = { id: uid(), site: args.site || '*', metric: args.metric === 'errors' ? 'errors' : 'latency', threshold: Number(args.threshold) || (args.metric === 'errors' ? 5 : 800), channel: args.channel || 'browser', enabled: true, createdAt: new Date().toISOString() };
    const viaBridge = await safe(() => B()?.addAlertRule ? Promise.resolve(B().addAlertRule(rule)).then(() => true) : false);
    if (!viaBridge) save(LS.alerts, [rule, ...load(LS.alerts, [])].slice(0, 50));
    const desc = `${rule.site === '*' ? '全站' : siteName(rule.site)} ${rule.metric === 'errors' ? '错误数' : '延迟'} > ${rule.threshold}${rule.metric === 'errors' ? ' 个' : 'ms'}`;
    return { ok: true, title: '告警规则已添加', html: kv([['范围', rule.site === '*' ? '全站' : siteName(rule.site)], ['指标', rule.metric === 'errors' ? '错误数' : '延迟'], ['阈值', `${rule.threshold}${rule.metric === 'errors' ? '' : 'ms'}`], ['通知', rule.channel]]) + `<div class="vg-note">写入：${viaBridge ? 'VanHubBridge.addAlertRule' : '本地存储 vanbot_alert_rules'}</div>`, summary: `规则：${desc}，通知渠道 ${rule.channel}`, chips: [{ label: '📡 立即拨测验证', cmd: '/probe' }, { label: '🌪️ 演练触发告警', cmd: '/simulate 异常' }] };
  },

  async switch_theme(args = {}) {
    const theme = THEMES.find((t) => t.id === args.theme) || THEMES[0];
    const viaBridge = await safe(() => B()?.setTheme ? Promise.resolve(B().setTheme(theme.id)).then(() => true) : false);
    if (!viaBridge) document.documentElement.dataset.theme = theme.id;
    return { ok: true, title: `主题 · ${theme.name}`, html: `<div class="vg-note">已切换为「${esc(theme.name)}」${viaBridge ? '' : '（直接写入 html[data-theme]）'}</div>`, summary: `主题已切换为 ${theme.name}`, chips: THEMES.filter((t) => t.id !== theme.id).map((t) => ({ label: `🎨 ${t.name}`, cmd: `/theme ${t.id}` })) };
  },

  async get_app_install(args = {}) {
    const apps = args.app && args.app !== 'all' ? [...APPS, ...LABS].filter((a) => a.id === args.app) : APPS;
    const copied = apps.length === 1 ? await copy(apps[0].install) : false;
    return { ok: true, title: `macOS 软件安装 · ${apps.map((a) => a.name).join(' / ')}`, html: apps.map((a) => `<div><b>${esc(a.name)}</b> <span class="vg-note">— ${esc(a.desc)}</span><pre class="vg-pre">${esc(a.install)}</pre></div>`).join('') + `<div class="vg-note">${copied ? '✓ 安装命令已复制到剪贴板，粘贴到终端即可。' : '点击下方芯片复制安装命令。'}</div>`, summary: apps.map((a) => `${a.name}: ${a.install}`).join('\n'), chips: apps.flatMap((a) => [{ label: `📋 复制 ${a.name}`, copy: a.install }, ...(a.repo ? [{ label: '🐙 仓库', href: a.repo }] : [])]) };
  },

  async roast_my_stack() {
    const { primary } = await getSummary();
    const text = roast(primary || {}, state.persona);
    const t = primary?.totals || {};
    return { ok: true, title: '毒舌点评 · 全站体检', html: kv([['子站', Object.keys(primary?.bySite || {}).length], ['PV', t.pv], ['错误', t.errors, t.errors ? 'vg-bad' : ''], ['平均 LCP', t.avgLcpMs != null ? `${Math.round(t.avgLcpMs)}ms` : '-', lcpCls(t.avgLcpMs)]]), summary: text, reply: text, chips: [{ label: '🩺 先修报错', cmd: '/errors' }, { label: '📡 全站拨测', cmd: '/probe' }] };
  },

  async github_repos() {
    let data = await safe(() => api('/api/github', {}, 6000));
    if (!data?.repos) { const list = await safe(() => fetch('https://api.github.com/users/vancats/repos?sort=updated').then((r) => (r.ok ? r.json() : null))); if (Array.isArray(list)) data = { repos: list, source: 'github-direct' }; }
    if (!data?.repos) data = { repos: APPS.map((a) => ({ name: a.repo.split('/').pop(), html_url: a.repo, description: a.desc, language: 'Swift', stargazers_count: 0 })), source: 'builtin-snapshot' };
    const repos = data.repos.slice(0, 8);
    return { ok: true, title: `GitHub 动态 · ${data.repos.length} 个仓库`, html: table(['仓库', '语言', '★', '更新'], repos.map((r) => [`<a href="${esc(r.html_url)}" target="_blank" rel="noopener">${esc(r.name)}</a>`, esc(r.language || '-'), fmt(r.stargazers_count || 0), r.updated_at ? esc(r.updated_at.slice(0, 10)) : '-'])) + `<div class="vg-note">来源：${esc(data.source || 'api')}</div>`, summary: `${data.repos.length} 个仓库，最近更新：${repos.slice(0, 3).map((r) => r.name).join('、')}`, chips: [{ label: '🐙 打开 GitHub', href: 'https://github.com/vancats' }] };
  },

  async open_hub_view(args = {}) {
    const view = args.view || 'topology';
    const label = args.label || view;
    await safe(() => B()?.navigateView?.(view));
    if (view === 'digest') await safe(() => window.VanPlusBridge?.generateDigest?.());
    return { ok: true, title: `已打开 · ${label}`, html: `<div class="vg-note">已切换至 <code>#${esc(view)}</code> 工作区。</div>`, summary: `已打开「${label}」`, chips: [{ label: '🌌 星系拓扑', cmd: '/topology' }, { label: '🌍 旅居汇率', cmd: '/nomad' }, { label: '🛡️ 安全体检', cmd: '/audit hub' }] };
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
      html: kv([['综合得分', `${r.score}/100`, cls], ['HTTP', `${r.status} · ${r.latencyMs}ms`, r.ok ? 'vg-ok' : 'vg-bad'], ['HTML 体积', `${(r.sizeBytes / 1024).toFixed(1)} KB`]]) +
        table(['检查项', '状态'], [['CSP 安全策略', flag(h.csp)], ['X-Content-Type-Options', flag(h.xContentTypeOptions)], ['Referrer-Policy', flag(h.referrerPolicy)], ['<title>', s.title ? esc(s.title.slice(0, 32)) : flag(false)], ['Meta Description', flag(s.hasDescription)], ['VanProbe 探针', flag(s.hasVanProbe)]]) +
        (r.recommendations?.length ? `<div class="vg-note">建议：${esc(r.recommendations.slice(0, 3).join('；'))}</div>` : '<div class="vg-note vg-ok">全部检查项均已通过！</div>'),
      summary: `${siteName(target)} 体检得分 ${r.score}/100（HTTP ${r.status}，${r.latencyMs}ms）`,
      chips: [{ label: '🛡️ 打开体检仪面板', cmd: '/open_view_audit' }].filter(() => false).concat([{ label: '🛡️ 体检 arcade', cmd: '/audit arcade' }, { label: '🛡️ 体检 travel', cmd: '/audit travel' }, { label: '📡 全站拨测', cmd: '/probe' }])
    };
  },

  async help() {
    return { ok: true, title: 'VanBot 可执行指令', html: table(['指令', '能力'], TOOLS.map((t) => [`<code>${esc(t.cmd)}</code>`, `${t.icon} ${esc(t.desc)}`])) + '<div class="vg-note">也可以直接说人话：「帮我巡检所有网站延迟」「分屏打开街机厅」「写一篇开发笔记」「毒舌点评我的网站数据」。</div>', summary: '已列出全部指令', chips: TOOLS.slice(0, 8).map((t) => ({ label: `${t.icon} ${t.label}`, cmd: t.cmd })) };
  }
};

/** 执行单个工具调用，返回回执对象 */
export async function executeAction(action) {
  const a = typeof action === 'string' ? { tool: action, args: {} } : (action || {});
  const fn = EXEC[a.tool];
  if (!fn) return { id: uid(), tool: a.tool, ok: false, title: `未知工具 ${a.tool}`, html: '', summary: `未知工具 ${a.tool}` };
  try { return { id: uid(), tool: a.tool, args: a.args || {}, ...(await fn(a.args || {})) }; } catch (e) { return { id: uid(), tool: a.tool, ok: false, title: '执行失败', html: `<div class="vg-note vg-bad">${esc(e.message || e)}</div>`, summary: `执行失败：${e.message || e}` }; }
}

// ---------------- 回复生成 ----------------
function composeReply(tool, r) {
  if (r.reply) return r.reply;
  const p = state.persona;
  if (!r.ok) return `${flavor(p, 'fail')}${r.summary}`;
  const tail = {
    vanbot: { probe_sites: '慢的那个自己心里有数。', analyze_telemetry: '数据摆这了，别装看不见。', diagnose_errors: '修完再来找我。', trigger_chaos_drill: '大盘抖了一下，没塌，算你架构还行。', create_garden_note: '写完记得真去补结论，别又是半成品。', help: '' },
    architect: { probe_sites: '建议对高延迟节点配置阈值告警。', analyze_telemetry: '建议优先优化 LCP 最高的子站。', diagnose_errors: '建议按出现频次排序修复。', trigger_chaos_drill: '监控链路响应正常。' },
    neko: { probe_sites: '本喵巡逻完毕，大家都很乖喵～', analyze_telemetry: '数据都给你叼回来啦 🐟', create_garden_note: '笔记藏进花园里啦～', manage_todo_focus: '本喵会陪你专注的喵！' }
  }[p]?.[tool] || '';
  return `${flavor(p, 'ok', tool.length + Date.now() % 7)}${r.summary ? ` ${r.summary}。` : ''}${tail ? `\n${tail}` : ''}`;
}

async function typewrite(msg, text) {
  msg.streaming = true; const step = Math.max(1, Math.ceil(text.length / 60));
  for (let i = 0; i < text.length; i += step) { msg.text = text.slice(0, i + step); patch(msg); await sleep(14); }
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
      try { const d = JSON.parse(data).choices?.[0]?.delta?.content; if (d) onDelta(d); } catch { /* 忽略心跳等非 JSON 行 */ }
    }
  }
}

async function askLLM(text, msg, receipt) {
  const s = state.settings;
  const history = state.messages.filter((m) => m !== msg && m.text && !m.streaming).slice(-11, -1).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text }));
  const message = receipt ? `${text}\n\n[系统：已在平台上执行工具 ${receipt.tool}，结果摘要：${receipt.summary}。请基于此结果用当前人格简短回应，不要编造数据。]` : text;
  const provider = PROVIDERS[s.provider] ? s.provider : undefined;
  const body = { message, persona: state.persona, history, stream: true, provider, apiKey: s.apiKey || undefined, model: s.model || undefined, baseUrl: s.baseUrl || undefined };
  const onDelta = (d) => { msg.text += d; patch(msg); };
  msg.text = ''; msg.streaming = true;
  // 1) 经后端代理（Key 不落第三方 CORS 限制）
  let r = await safe(() => fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  if (r?.ok && /event-stream/.test(r.headers.get('content-type') || '')) { await readSSE(r, onDelta); return true; }
  if (r?.ok && /json/.test(r.headers.get('content-type') || '')) { const j = await r.json(); if (j.mode === 'llm') { await typewrite(msg, j.reply); return true; } }
  // 2) 纯静态托管：浏览器直连提供商
  if (s.apiKey && provider) {
    const conf = PROVIDERS[provider];
    const snap = await safe(() => P()?.getLocalSnapshot?.());
    r = await safe(() => fetch(`${(s.baseUrl || conf.base).replace(/\/+$/, '')}/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${s.apiKey}` }, body: JSON.stringify({ model: s.model || conf.model, stream: true, messages: [{ role: 'system', content: systemPrompt(state.persona, snap) }, ...history, { role: 'user', content: message }] }) }));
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
        // 未识别意图：问后端（可能配置了环境变量大模型），否则人格化兜底
        const j = await safe(() => api('/api/chat', { method: 'POST', body: JSON.stringify({ message: text, persona: state.persona }) }, 15000));
        if (j?.mode === 'llm' && j.reply) { msg.mode = 'llm'; await typewrite(msg, j.reply); for (const a of j.actions || []) { const r = await executeAction(a); msg.receipts.push(r); msg.chips = r.chips || []; patch(msg); } }
        else if (/^(你好|hi|hello|嗨|在吗|哈喽|喵)/i.test(text)) await typewrite(msg, PERSONAS[state.persona].greet);
        else { msg.chips = [{ label: '📡 全站拨测', cmd: '/probe' }, { label: '📊 遥测分析', cmd: '/stats' }, { label: '🔥 毒舌点评', cmd: '/roast' }, { label: '❓ 全部指令', cmd: '/help' }]; await typewrite(msg, flavor(state.persona, 'none')); }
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
  document.querySelectorAll('.vg-scope').forEach((el) => { el.dataset.persona = id; });
  views.forEach((v) => v.persona(id));
  addMessage({ role: 'bot', text: PERSONAS[id].greet, persona: id, mode: 'local' });
  return id;
}

function runChip(chip) {
  if (!chip) return;
  if (chip.cmd) ask(chip.cmd);
  else if (chip.copy) copy(chip.copy).then((ok) => notify(ok ? '已复制到剪贴板' : '复制失败，请手动选择', ok ? 'success' : 'error'));
  else if (chip.href) window.open(chip.href, '_blank', 'noopener');
  else if (chip.nav) { closeDrawer(); safe(() => B()?.navigateView?.(chip.nav)); }
}

// ---------------- 视图 ----------------
function chatPanel(variant) {
  const el = document.createElement('section');
  el.className = 'vg-chat'; el.setAttribute('aria-label', 'VanBot 对话');
  const suggestions = ['帮我巡检所有网站延迟', '分屏打开街机厅', '毒舌点评我的网站数据', '写一篇开发笔记', '/simulate', '/help'];
  el.innerHTML = `
    <header class="vg-head">
      <div class="vg-avatar" data-r="avatar"></div>
      <div class="vg-title"><strong>VanBot <span data-r="pname"></span></strong><small><i class="vg-dot" data-r="dot"></i><span data-r="mode"></span></small></div>
      <button type="button" class="vg-iconbtn" data-act="clear" title="清空对话" aria-label="清空对话">⌫</button>
      <button type="button" class="vg-iconbtn" data-act="settings" title="模型设置" aria-label="模型设置" aria-expanded="false">⚙</button>
      ${variant === 'drawer' ? '<button type="button" class="vg-iconbtn" data-act="close" title="关闭 (Esc)" aria-label="关闭">✕</button>' : ''}
    </header>
    <form class="vg-settings" data-r="settings" hidden>
      <div class="vg-row">
        <label>驱动模式<select name="provider"><option value="auto">自动（后端环境变量 / 本地引擎）</option><option value="local">仅本地智能引擎</option><option value="openai">OpenAI 兼容</option><option value="gemini">Google Gemini</option></select></label>
        <label>模型<input name="model" placeholder="默认" autocomplete="off"></label>
      </div>
      <label>API Key（仅保存在本机浏览器 localStorage）<input name="apiKey" type="password" placeholder="sk-… / AIza…" autocomplete="off"></label>
      <label>Base URL（可选，OpenAI 兼容网关）<input name="baseUrl" placeholder="https://api.openai.com/v1" autocomplete="off"></label>
      <div class="vg-actions"><button type="button" class="vg-btn" data-act="clearkey">清除 Key</button><button type="submit" class="vg-btn primary">保存</button></div>
    </form>
    ${variant === 'drawer' ? `<div class="vg-personas" role="group" aria-label="切换人格">${Object.values(PERSONAS).map((p) => `<button type="button" class="vg-persona" data-persona="${p.id}">${p.avatar} ${esc(p.name)}</button>`).join('')}</div>` : ''}
    <div class="vg-log" data-r="log" role="log" aria-live="polite"></div>
    <div class="vg-suggest">${suggestions.map((s) => `<button type="button" class="vg-chip" data-cmd="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    <form class="vg-form" data-r="form">
      <div class="vg-inputwrap"><textarea class="vg-input" rows="1" placeholder="说点什么，或输入 / 查看指令…" aria-label="输入消息"></textarea><button class="vg-send" type="submit" aria-label="发送">↑</button></div>
      <div class="vg-hint"><span>Enter 发送 · Shift+Enter 换行</span><span>${variant === 'drawer' ? '⌘/Ctrl + J 开关' : '指挥中心'}</span></div>
    </form>`;
  const log = $('[data-r=log]', el); const input = $('.vg-input', el); const send = $('.vg-send', el); const sf = $('[data-r=settings]', el);
  const byId = new Map(state.messages.map((m) => [m.id, m]));

  const node = (m) => { const d = document.createElement('div'); d.className = `vg-msg ${m.role}`; d.dataset.mid = m.id; d.innerHTML = messageHtml(m); return d; };
  const nearBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 120;
  const toBottom = () => { log.scrollTop = log.scrollHeight; };
  const syncHeader = () => {
    const p = PERSONAS[state.persona]; const ml = modeLabel();
    $('[data-r=avatar]', el).textContent = p.avatar; $('[data-r=pname]', el).textContent = `· ${p.title}`;
    $('[data-r=mode]', el).textContent = ml.text; $('[data-r=dot]', el).classList.toggle('llm', ml.llm);
    el.querySelectorAll('.vg-persona').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.persona === state.persona)));
  };
  const fillSettings = () => { for (const k of ['provider', 'model', 'apiKey', 'baseUrl']) sf.elements[k].value = state.settings[k] || (k === 'provider' ? 'auto' : ''); };

  const view = {
    el,
    append(m) { byId.set(m.id, m); const stick = nearBottom(); log.append(node(m)); if (stick || m.role === 'user') toBottom(); },
    patch(m) { const d = log.querySelector(`[data-mid="${m.id}"]`); if (!d) return; const stick = nearBottom(); d.innerHTML = messageHtml(m); if (stick) toBottom(); },
    busy(b) { send.disabled = b; },
    persona: syncHeader,
    sync: syncHeader,
    reset() { log.innerHTML = ''; byId.clear(); state.messages.forEach((m) => { byId.set(m.id, m); log.append(node(m)); }); toBottom(); },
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
    state.settings = { provider: sf.elements.provider.value, model: sf.elements.model.value.trim(), apiKey: sf.elements.apiKey.value.trim(), baseUrl: sf.elements.baseUrl.value.trim() };
    if (state.settings.baseUrl && !/^https:\/\//.test(state.settings.baseUrl)) { state.settings.baseUrl = ''; notify('Base URL 必须是 https:// 地址', 'error'); }
    save(LS.set, state.settings); sf.hidden = true; views.forEach((v) => v.sync()); notify('VanBot 模型设置已保存', 'success');
  });
  $('[data-r=form]', el).addEventListener('submit', (ev) => { ev.preventDefault(); const v = input.value; if (!v.trim() || state.busy) return; input.value = ''; input.style.height = ''; ask(v, { silent: true }); });
  input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); $('[data-r=form]', el).requestSubmit(); } });
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = `${Math.min(140, input.scrollHeight)}px`; });

  syncHeader(); view.reset();
  views.add(view);
  return view;
}

// ---- 抽屉 ----
let drawer = null;
function mountDrawer(root) {
  if (drawer || !root || root.dataset.vgMounted) return;
  root.dataset.vgMounted = '1';
  const scope = document.createElement('div'); scope.className = 'vg-scope'; scope.dataset.persona = state.persona;
  scope.innerHTML = `<button type="button" class="vg-orb" aria-label="召唤 VanBot（⌘/Ctrl + J）" title="VanBot · ⌘/Ctrl + J">⚡<span class="vg-orb-kbd">⌘J</span></button><div class="vg-backdrop"></div><aside class="vg-drawer" role="dialog" aria-modal="false" aria-label="VanBot 驾驶舱"></aside>`;
  const view = chatPanel('drawer');
  $('.vg-drawer', scope).append(view.el);
  $('.vg-orb', scope).addEventListener('click', () => openDrawer());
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

// ---- 全屏指挥中心 ----
let page = null;
function mountPage(root) {
  if (!root || root.dataset.vgMounted) return;
  root.dataset.vgMounted = '1';
  const scope = document.createElement('div'); scope.className = 'vg-scope'; scope.dataset.persona = state.persona;
  scope.innerHTML = `<div class="vg-page"><aside class="vg-side">
      <div class="vg-card"><h4>人格切换</h4><div class="vg-personacards" role="group" aria-label="切换人格">${Object.values(PERSONAS).map((p) => `<button type="button" class="vg-persona" data-persona="${p.id}">${p.avatar}<span><b>${esc(p.name)}</b><small>${esc(p.title)}</small></span></button>`).join('')}</div></div>
      <div class="vg-card"><h4>实时脉搏 <span data-r="src" style="text-transform:none;letter-spacing:0"></span></h4><div class="vg-live" data-r="live"></div><svg class="vg-spark" data-r="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"></svg></div>
      <div class="vg-card"><h4>一键执行 · ${TOOLS.length} 项工具</h4><div class="vg-tools">${TOOLS.map((t) => `<button type="button" class="vg-tool" data-cmd="${esc(t.cmd)}" title="${esc(t.desc)}"><span>${t.icon}</span>${esc(t.label)}</button>`).join('')}</div></div>
    </aside></div>`;
  const view = chatPanel('page');
  $('.vg-page', scope).prepend(view.el);
  scope.addEventListener('click', (ev) => { const b = ev.target.closest('.vg-side [data-cmd], .vg-side [data-persona]'); if (!b) return; if (b.dataset.cmd) ask(b.dataset.cmd, { silent: true }); else setPersona(b.dataset.persona); });
  root.replaceChildren(scope);
  page = { scope, view, root };
  const syncPersona = () => scope.querySelectorAll('.vg-side .vg-persona').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.persona === state.persona)));
  views.add({ append() {}, patch() {}, busy() {}, sync() {}, reset() {}, persona: syncPersona });
  syncPersona(); refreshLive();
}

async function refreshLive() {
  if (!page) return;
  const snap = await safe(() => P()?.getLocalSnapshot?.());
  const t = snap?.totals || (await safe(() => api('/api/telemetry', {}, 4000)))?.totals || {};
  state.pvSamples.push(t.pv || 0); if (state.pvSamples.length > 30) state.pvSamples.shift();
  $('[data-r=src]', page.scope).textContent = snap ? 'VanProbe' : t.pv != null ? 'API' : '离线';
  $('[data-r=live]', page.scope).innerHTML = [['PV', t.pv], ['UV', t.uv], ['在线', t.online], ['错误', t.errors]].map(([k, v]) => `<div><span>${k}</span><strong>${esc(fmt(v))}</strong></div>`).join('');
  const s = state.pvSamples; const min = Math.min(...s); const max = Math.max(...s); const pts = s.map((v, i) => `${(i / Math.max(1, s.length - 1)) * 100},${28 - ((v - min) / Math.max(1, max - min)) * 26}`).join(' ');
  $('[data-r=spark]', page.scope).innerHTML = s.length > 1 ? `<polyline points="${pts}" fill="none" stroke="var(--vg-accent)" stroke-width="1.2" vector-effect="non-scaling-stroke"/>` : '';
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
  // 主站没有预留容器时，2 秒后自建抽屉根节点，保证任意页面可用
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

window.VanBot = { ask, openDrawer, closeDrawer, toggleDrawer, setPersona, executeAction, tools: TOOLS.map((t) => t.name), get persona() { return state.persona; }, version: '1.0.0' };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true }); else boot();
