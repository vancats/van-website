// VanCats Nexus 主程序：状态、路由、桥接契约 window.VanHubBridge、命令面板、分屏实验室、遥测与告警。
import { SITES, APPS, LABS, FEATURES, THEMES, SEED_NOTES, ACHIEVEMENTS, siteUrl, isLocalEnv } from './catalog.js';
import { esc, uid, slugify, copyText, qrSvg, fmtTime, webhookPayload, beep } from './tools.js';
import { VIEWS, renderView, evRow } from './views.js';

const KEY = 'vanhub_state_v1';
const THEME_ALIAS = { mocha: 'catppuccin', paper: 'light', dark: 'obsidian', cyber: 'neon', terminal: 'cli', matrix: 'cli' };
const defaults = () => ({
  v: 1, theme: 'obsidian', urlMode: 'auto', favorites: ['arcade', 'quickbar'], notes: SEED_NOTES.map((n) => ({ ...n })),
  todos: [{ id: 't1', text: '给新子站接入 VanProbe 探针', done: true }, { id: 't2', text: '绑定 arcade / pixel / synth / oracle 子域名', done: false }],
  shortlinks: SITES.map((s) => ({ slug: s.slug === 'lawn-defense' ? 'lawn' : s.slug, target: siteUrl(s, 'online'), clicks: 0, ts: Date.now() })),
  alertRules: [{ id: 'r1', site: '*', metric: 'latency', threshold: 1500, channel: 'feishu', webhook: '' }, { id: 'r2', site: '*', metric: 'errors', threshold: 5, channel: 'discord', webhook: '' }],
  alertLog: [], achievements: {}, visited: [], maintenance: [], uptime: {}, guestbook: [], errors: [], probe: null, danmaku: true, pomodoro: { done: 0, minutes: 25 },
});
function load() { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s && typeof s === 'object' ? { ...defaults(), ...s } : defaults(); } catch { return defaults(); } }
let state = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('本地存储写入失败：' + e.message, 'warn'); } };
const $ = (s, r = document) => r.querySelector(s);

// ---------- 提示 ----------
function toast(msg, type = 'info') {
  const el = document.createElement('div'); el.className = `toast ${type}`; el.textContent = String(msg);
  $('#toasts').appendChild(el); setTimeout(() => el.classList.add('out'), 3200); setTimeout(() => el.remove(), 3700);
}

// ---------- 路由 ----------
let current = 'home';
const timers = {};
const every = (view, fn, ms) => { clearInterval(timers[view]); timers[view] = setInterval(() => current === view ? fn() : clearInterval(timers[view]), ms); };
function show(id) {
  if (!VIEWS.some((v) => v.id === id)) id = 'home';
  current = id;
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.dataset.view === id));
  document.querySelectorAll('#nav [data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === id));
  rerender(); window.scrollTo({ top: 0 });
  if (id === 'pulse') every('pulse', () => refreshTelemetry(), 5000);
  if (id === 'uptime' && !state.probe) act.probeAllSites();
}
function rerender() { const el = $(`.view[data-view="${current}"]`); if (el && current !== 'bot') renderView(current, el, ctx); }
function navigateView(id) {
  const v = String(id || '').replace(/^#/, '');
  if (v === 'palette') return openPalette();
  const target = VIEWS.some((x) => x.id === v) ? v : 'home';
  show(target);
  if (location.hash !== '#' + target) location.hash = target;
}

// ---------- 遥测 ----------
const synth = () => {
  const now = Date.now(), bySite = {};
  ['hub', ...SITES.map((s) => s.slug)].forEach((k, i) => { bySite[k] = { pv: 0, uv: 0, online: 0, errors: 0, customEvents: 0, vitals: {}, status: 'unknown', topEvents: [] }; });
  return { totals: { pv: 0, uv: 0, online: 0, errors: 0, customEvents: 0, avgLcpMs: null }, bySite, recentEvents: [], alerts: [], timeline: Array.from({ length: 30 }, (_, i) => ({ t: now - (30 - i) * 60000, pv: 0, errors: 0 })), source: '离线（探针与 API 均未就绪）', generatedAt: now };
};
// 本地与服务端的事件有重叠（本机上报的也在服务端），计数取较大值而非相加，避免重复计数
const maxNums = (a = {}, b = {}) => { const o = { ...a }; for (const k in b) if (typeof b[k] === 'number' && (typeof o[k] !== 'number' || b[k] > o[k])) o[k] = b[k]; else if (o[k] == null) o[k] = b[k]; return o; };
function mergeSnapshots(local, remote) {
  if (!remote?.totals) return local;
  if (!local?.totals) return remote;
  const bySite = { ...local.bySite };
  for (const k in remote.bySite || {}) bySite[k] = maxNums(bySite[k], remote.bySite[k]);
  const seen = new Set();
  const recentEvents = [...(local.recentEvents || []), ...(remote.recentEvents || [])]
    .filter((e) => { const key = e.id || `${e.type}|${e.site}|${e.sid || e.sessionId}|${e.ts}|${e.name || ''}`; return seen.has(key) ? false : seen.add(key); })
    .sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, Math.max(local.recentEvents?.length || 0, remote.recentEvents?.length || 0, 50));
  return { ...local, totals: maxNums(local.totals, remote.totals), bySite, recentEvents, alerts: [...(local.alerts || []), ...(remote.alerts || [])], source: 'VanProbe 本地 + GET /api/telemetry' };
}
async function getTelemetry() {
  let local = null, remote = null;
  try { const s = window.VanProbe?.getLocalSnapshot?.(); if (s?.totals) local = { ...s, source: s.source || 'VanProbe 本地实时流' }; } catch {}
  try { const r = await fetch('/api/telemetry', { cache: 'no-store' }); if (r.ok) { const j = await r.json(); const s = j.summary || j.data || j; if (s?.totals) remote = { ...s, source: 'GET /api/telemetry' }; } } catch {}
  return mergeSnapshots(local, remote) || synth();
}
async function refreshTelemetry() {
  ctx.lastSnapshot = await getTelemetry();
  if (current === 'pulse') rerender();
  return ctx.lastSnapshot;
}
function collectErrors() {
  const remote = (ctx.lastSnapshot?.recentEvents || []).filter((e) => e.type === 'error');
  return [...state.errors, ...remote].sort((a, b) => (b.ts || 0) - (a.ts || 0));
}
function recordError(message, stack) {
  state.errors.unshift({ ts: Date.now(), site: 'hub', type: 'error', message: String(message).slice(0, 300), stack: String(stack || '').slice(0, 1500) });
  state.errors = state.errors.slice(0, 50); save();
  if (current === 'pulse') rerender();
}
window.addEventListener('error', (e) => recordError(e.message || '资源加载失败', e.error?.stack || `${e.filename || ''}:${e.lineno || ''}`));
window.addEventListener('unhandledrejection', (e) => recordError('Promise 拒绝：' + (e.reason?.message || e.reason), e.reason?.stack));

function onProbeEvents(payload) {
  const list = (Array.isArray(payload) ? payload : payload?.events || (payload?.type ? [payload] : [])).filter(Boolean);
  for (const ev of list) {
    if (ev.sim) continue;
    const a = ACHIEVEMENTS.find((x) => x.event && (ev.name === x.event || (ev.site === x.site && ev.type === 'custom')));
    if (a) unlockAchievement(a.id);
  }
  if (current === 'pulse' && list.length) { const ul = $('#event-stream'); if (ul) { ul.insertAdjacentHTML('afterbegin', list.slice(0, 5).map(evRow).join('')); while (ul.children.length > 40) ul.lastChild.remove(); } }
}
let subscribed = false;
function subscribeProbe() {
  if (subscribed || !window.VanProbe?.subscribe) return;
  subscribed = true;
  try { window.VanProbe.subscribe(onProbeEvents); } catch { subscribed = false; }
  try { onProbeEvents((window.VanProbe.getLocalSnapshot?.()?.recentEvents || []).filter((e) => e.type === 'custom')); } catch {}
}

// ---------- 成就 ----------
function unlockAchievement(id) {
  const a = ACHIEVEMENTS.find((x) => x.id === id); if (!a || state.achievements[id]) return false;
  state.achievements[id] = Date.now(); save(); toast(`🏅 护照盖章：${a.icon} ${a.name}`, 'ok');
  if (current === 'passport' || current === 'home') rerender();
  return true;
}
function markVisited(slug) {
  if (!state.visited.includes(slug)) { state.visited.push(slug); save(); }
  if (state.visited.length >= 4) unlockAchievement('explorer');
}

// ---------- 告警 ----------
function fireAlert(rule, alert, test = false) {
  const last = state.alertLog.find((x) => x.rule === rule.id && x.site === alert.site);
  if (!test && last && Date.now() - last.ts < 60000) return;
  state.alertLog.unshift({ ...alert, rule: rule.id, channel: rule.channel, test, ts: Date.now() }); state.alertLog = state.alertLog.slice(0, 100); save();
  const msg = `🚨 ${alert.site} ${alert.metric === 'errors' ? '错误数' : '延迟'} ${alert.value} > ${alert.threshold}`;
  toast(msg + (test ? '（测试）' : ''), 'warn');
  if (window.Notification?.permission === 'granted') try { new Notification('VanPulse 告警', { body: msg }); } catch {}
  if (rule.webhook && /^https:\/\//.test(rule.webhook)) fetch(rule.webhook, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(webhookPayload(rule.channel, alert)) }).catch(() => {});
  if (current === 'uptime' && !test) rerender();
}
function evaluateRules({ probe = state.probe?.results || [], snap = ctx.lastSnapshot } = {}) {
  for (const r of state.alertRules) {
    const sites = r.site === '*' ? ['hub', ...SITES.map((s) => s.slug)] : [r.site];
    for (const site of sites) {
      const v = r.metric === 'latency' ? probe.find((p) => p.slug === site && p.ok)?.latencyMs : snap?.bySite?.[site]?.errors;
      if (v != null && v > r.threshold) fireAlert(r, { site, metric: r.metric, value: v, threshold: r.threshold, ts: Date.now() });
    }
  }
}

// ---------- 分屏实验室 ----------
let splitSlug = null;
function openSplit(site) {
  const url = siteUrl(site, state.urlMode), abs = new URL(url, location.href).href;
  splitSlug = site.slug; $('#split-title').textContent = `${site.icon} ${site.name}`;
  $('#split-frame').src = url; $('#split-open').href = url; $('#qr-pop').hidden = true;
  $('#split').hidden = false; document.body.classList.add('split-open'); $('#split').dataset.abs = abs;
  unlockAchievement('split');
}
function closeSplit() { $('#split').hidden = true; $('#split-frame').src = 'about:blank'; document.body.classList.remove('split-open'); splitSlug = null; return true; }

// ---------- 番茄钟 ----------
const pomo = { remaining: 0, total: 0, running: false, mode: 'focus', timer: 0 };
const fmtClock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
function tickPomo() {
  const clock = $('#pomo-clock'), ring = $('#pomo-ring'), shown = pomo.total ? pomo.remaining : (state.pomodoro.minutes || 25) * 60;
  if (clock) clock.textContent = fmtClock(shown);
  if (ring) ring.style.strokeDashoffset = pomo.total ? String(100 - (pomo.remaining / pomo.total) * 100) : '0';
  const m = $('#pomo-mode'); if (m) m.textContent = pomo.mode === 'break' ? '休息' : '专注';
  const btn = $('#pomo-toggle'); if (btn) btn.textContent = pomo.running ? '暂停' : pomo.remaining ? '继续' : '开始专注';
  document.title = pomo.running ? `${fmtClock(pomo.remaining)} · ${pomo.mode === 'break' ? '休息' : '专注'} · VanCats` : 'VanCats Nexus · 个人操作系统';
}
function resumePomo() {
  clearInterval(pomo.timer); pomo.running = true;
  pomo.timer = setInterval(() => {
    pomo.remaining--; if (pomo.remaining <= 0) {
      clearInterval(pomo.timer); pomo.running = false; beep();
      if (pomo.mode === 'focus') { state.pomodoro.done++; save(); unlockAchievement('focus'); toast('🍅 番茄完成！休息 5 分钟吧', 'ok'); if (window.Notification?.permission === 'granted') try { new Notification('番茄钟完成', { body: '休息 5 分钟' }); } catch {} pomo.mode = 'break'; pomo.total = pomo.remaining = 300; }
      else { toast('休息结束，开始下一个番茄', 'info'); pomo.mode = 'focus'; pomo.total = pomo.remaining = (state.pomodoro.minutes || 25) * 60; }
      if (current === 'focus') rerender();
    }
    tickPomo();
  }, 1000);
  tickPomo();
}
const pausePomo = () => { clearInterval(pomo.timer); pomo.running = false; tickPomo(); };
const resetPomo = () => { pausePomo(); pomo.remaining = pomo.total = 0; pomo.mode = 'focus'; tickPomo(); };

// ---------- GitHub ----------
const GH_FALLBACK = [...APPS.map((a) => ({ name: a.repo.split('/').pop(), html_url: a.repo, description: a.desc, language: 'Swift' })),
  { name: 'van-website', html_url: 'https://github.com/vancats/van-website', description: 'vancats.me 主站与全部子站', language: 'HTML' },
  { name: 'learn-agent', html_url: 'https://github.com/vancats/learn-agent', description: LABS[2].desc, language: 'TypeScript' }];
async function loadGithub(force = false) {
  const cacheKey = 'vanhub_github_cache';
  const norm = (j) => (Array.isArray(j) ? j : j?.repos || j?.data || []).filter((r) => r && r.name && !r.fork).sort((a, b) => new Date(b.pushed_at || b.updated_at || 0) - new Date(a.pushed_at || a.updated_at || 0));
  const tries = [['/api/github', 'GET /api/github'], ['https://api.github.com/users/vancats/repos?sort=updated&per_page=100', 'api.github.com']];
  if (!force) { try { const c = JSON.parse(localStorage.getItem(cacheKey) || 'null'); if (c && Date.now() - c.at < 600000) { ctx.github = c; if (current === 'github') rerender(); return; } } catch {} }
  for (const [url, source] of tries) {
    try { const r = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } }); if (!r.ok) continue; const repos = norm(await r.json()); if (!repos.length) continue;
      ctx.github = { repos, source, at: Date.now() }; localStorage.setItem(cacheKey, JSON.stringify(ctx.github)); break; } catch {}
  }
  if (!ctx.github) { try { const c = JSON.parse(localStorage.getItem(cacheKey) || 'null'); if (c) ctx.github = { ...c, source: c.source + '（本地缓存）' }; } catch {} }
  ctx.github ||= { repos: GH_FALLBACK, source: '内置静态快照（离线兜底）', at: Date.now() };
  if (current === 'github') rerender();
}

// ---------- 留言板 + 弹幕 ----------
const normGuest = (g) => ({ name: g.name || g.nick || g.author || '匿名', message: g.message || g.text || g.content || '', ts: g.ts || g.time || g.createdAt || g.created_at, id: g.id });
function guestItems() {
  const seen = new Set(); return [...(ctx.remoteGuest || []), ...state.guestbook.map((g) => ({ ...g, local: true }))]
    .filter((g) => { const k = g.name + '|' + g.message; if (seen.has(k)) return false; seen.add(k); return g.message; })
    .sort((a, b) => new Date(b.ts || 0) - new Date(a.ts || 0));
}
async function loadGuest() {
  ctx.guestLoaded = true;
  try { const r = await fetch('/api/guestbook'); if (r.ok) { const j = await r.json(); ctx.remoteGuest = (Array.isArray(j) ? j : j.items || j.messages || j.data || []).map(normGuest); } } catch {}
  if (current === 'guestbook') rerender();
}
async function postGuest(name, message) {
  name = name.trim().slice(0, 24); message = message.trim().slice(0, 140); if (!name || !message) return;
  const entry = { name, message, ts: Date.now() }; state.guestbook.unshift(entry); state.guestbook = state.guestbook.slice(0, 100); save();
  try { const r = await fetch('/api/guestbook', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, message }) }); if (r.ok) await loadGuest(); else throw 0; toast('留言已发送', 'ok'); }
  catch { toast('后端不可用，留言已保存在本地', 'warn'); }
  unlockAchievement('guest'); spawnDanmaku(entry); if (current === 'guestbook') rerender();
}
function spawnDanmaku(g) {
  if (!state.danmaku || document.hidden) return; const box = $('#danmaku'); if (!box || box.childElementCount > 6) return;
  const el = document.createElement('span'); el.className = 'dm'; el.textContent = `${g.name}：${g.message}`;
  el.style.top = `${8 + Math.random() * 64}px`; el.style.animationDuration = `${12 + Math.random() * 6}s`;
  el.onanimationend = () => el.remove(); box.appendChild(el);
}
const DM_SEED = [{ name: 'VanBot', message: '欢迎来到 VanCats Nexus ✦' }, { name: '喵星旅人', message: '街机厅的跑酷太上头了' }, { name: 'Pixel', message: '像素猫工坊画了只招财猫 🐱' }];
setInterval(() => { const pool = guestItems(); const list = pool.length ? pool : DM_SEED; spawnDanmaku(list[Math.floor(Math.random() * list.length)]); }, 5200);
function setDanmaku(on) { state.danmaku = !!on; save(); if (!on) $('#danmaku').innerHTML = ''; toast(on ? '弹幕已开启' : '弹幕已关闭'); }

// ---------- 双云配置检查 ----------
async function runInfraCheck() {
  const check = async (u) => { try { const r = await fetch(u, { method: 'GET', cache: 'no-store' }); return r.ok; } catch { return false; } };
  const out = {}; const keys = [['hub', '/'], ...SITES.map((s) => [s.slug, `/${s.slug}/`]), ['api/health', '/api/health'], ['sdk/van-probe.js', '/sdk/van-probe.js']];
  await Promise.all(keys.map(async ([k, u]) => { out[k] = await check(u); }));
  ctx.infraCheck = out; const bad = Object.values(out).filter((x) => !x).length;
  toast(bad ? `配置检查：${bad} 项不可达` : '配置检查全部通过 ✓', bad ? 'warn' : 'ok'); if (current === 'infra') rerender();
}

// ---------- 备份 ----------
function importBackup(file) {
  const fr = new FileReader();
  fr.onload = () => { try { const j = JSON.parse(fr.result); const data = j.app === 'vancats-nexus' ? j.state : j;
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('格式不正确');
      const base = defaults(); for (const k of Object.keys(base)) if (k in data && typeof data[k] === typeof base[k]) base[k] = data[k];
      state = base; ctx.state = state; save(); applyTheme(state.theme); toast('数据快照已恢复', 'ok'); rerender(); }
    catch (e) { toast('导入失败：' + e.message, 'warn'); } };
  fr.readAsText(file);
}
function resetState() { state = defaults(); ctx.state = state; save(); applyTheme(state.theme); toast('已恢复默认数据', 'ok'); rerender(); }

// ---------- 主题 ----------
function applyTheme(id) { document.documentElement.dataset.theme = id; const sel = $('#theme-select'); if (sel) sel.value = id; }

// ---------- VanBot ----------
function ask(text) {
  if (window.VanBot?.ask) { window.VanBot.openDrawer?.(); window.VanBot.ask(text); return true; }
  copyText(text); toast('VanBot 尚未加载，指令已复制到剪贴板', 'warn'); return false;
}

// ---------- 桥接 API（对外契约） ----------
const findSite = (slug) => SITES.find((s) => s.slug === String(slug || '').toLowerCase().trim() || s.name.includes(slug) || s.en.toLowerCase() === String(slug).toLowerCase());
const act = {
  getCatalog: () => ({ sites: SITES.map((s) => ({ ...s, url: siteUrl(s, state.urlMode), onlineUrl: siteUrl(s, 'online') })), apps: APPS, labs: LABS, features: FEATURES, themes: THEMES, views: VIEWS }),
  getState: () => JSON.parse(JSON.stringify({ ...state, currentView: current, pomodoro: { ...state.pomodoro, running: pomo.running, remaining: pomo.remaining, mode: pomo.mode }, splitSite: splitSlug })),
  navigateView: (id) => { navigateView(id); return true; },
  openSite(slug, { mode = 'split' } = {}) {
    if (slug === 'hub') { navigateView('home'); return { ok: true, url: location.origin + '/' }; }
    const site = findSite(slug); if (!site) { toast(`未找到子站：${slug}`, 'warn'); return { ok: false, error: 'not_found' }; }
    markVisited(site.slug); const url = siteUrl(site, state.urlMode);
    if (mode === 'tab') window.open(url, '_blank', 'noopener'); else openSplit(site);
    return { ok: true, slug: site.slug, url, mode };
  },
  closeSplit,
  async probeAllSites() {
    const targets = [{ slug: 'hub', name: '主站 Hub', url: isLocalEnv() || state.urlMode === 'local' ? '/' : 'https://vancats.me/' }, ...SITES.map((s) => ({ slug: s.slug, name: s.name, url: siteUrl(s, state.urlMode) }))];
    let server = [];
    try { const r = await fetch('/api/probe', { cache: 'no-store' }); if (r.ok) { const j = await r.json(); server = Array.isArray(j) ? j : j.results || j.data || []; } } catch {}
    const results = await Promise.all(targets.map(async (t) => {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 5000), t0 = performance.now();
      let ok = false, status = 0;
      try { const sameOrigin = new URL(t.url, location.href).origin === location.origin; const r = await fetch(t.url, { cache: 'no-store', signal: ctl.signal, mode: sameOrigin ? 'same-origin' : 'no-cors' }); ok = r.type === 'opaque' || r.ok; status = r.status; } catch {}
      clearTimeout(timer);
      const srv = server.find((x) => x.slug === t.slug && (!x.local === !isLocalEnv())) || server.find((x) => x.slug === t.slug);
      return { slug: t.slug, name: t.name, url: t.url, ok, status: status || (ok ? (srv?.status || 200) : 0), latencyMs: ok ? Math.round(performance.now() - t0) : null, checkedAt: Date.now(), server: srv ? { ok: srv.ok, status: srv.status, latencyMs: srv.latencyMs } : null };
    }));
    results.forEach((r) => { (state.uptime[r.slug] ||= []).push(r.ok); state.uptime[r.slug] = state.uptime[r.slug].slice(-30); try { window.VanProbe?.track?.('probe_result', { slug: r.slug, ok: r.ok, latencyMs: r.latencyMs }); } catch {} });
    state.probe = { at: Date.now(), results }; save(); evaluateRules({ probe: results });
    const down = results.filter((r) => !r.ok).length; toast(down ? `拨测完成：${down} 个站点不可达` : `拨测完成：${results.length} 个站点全部在线`, down ? 'warn' : 'ok');
    if (current === 'uptime' || current === 'home') rerender();
    return results;
  },
  addNote({ title, content, body, tags = [] } = {}) {
    const t = String(title || '').trim().slice(0, 80) || '未命名笔记', b = String(content ?? body ?? '').slice(0, 20000);
    const n = { id: uid('n'), title: t, body: b, tags: (Array.isArray(tags) ? tags : String(tags).split(/[,，]/)).map((x) => String(x).trim()).filter(Boolean).slice(0, 6), date: new Date().toISOString().slice(0, 10), user: true };
    state.notes.unshift(n); save(); unlockAchievement('writer'); toast(`笔记已发布：${t}`, 'ok'); if (current === 'garden') rerender(); return n;
  },
  addTodo(text) { const t = String(text?.text ?? text ?? '').trim().slice(0, 120); if (!t) return null; const item = { id: uid('t'), text: t, done: false }; state.todos.unshift(item); save(); if (current === 'focus') rerender(); toast(`已添加待办：${t}`, 'ok'); return item; },
  toggleTodo(id) { const t = state.todos.find((x) => x.id === id); if (!t) return null; t.done = !t.done; save(); if (current === 'focus') rerender(); return t; },
  startPomodoro(minutes = 25) { const m = Math.min(180, Math.max(1, Math.round(+minutes || 25))); state.pomodoro.minutes = m; save(); pomo.mode = 'focus'; pomo.total = pomo.remaining = m * 60; resumePomo(); toast(`🍅 专注 ${m} 分钟开始`, 'ok'); return { minutes: m, endsAt: Date.now() + m * 60000 }; },
  createShortlink({ slug, target } = {}) {
    const s = slugify(slug), tg = String(target || '').trim();
    if (!s) { toast('短链代号只能包含字母、数字和 -', 'warn'); return null; }
    const site = findSite(tg); const finalTarget = site ? siteUrl(site, 'online') : tg;
    if (!/^(https?:\/\/[^\s]+|\/[^\s]*)$/i.test(finalTarget)) { toast('目标必须是 http(s):// 地址或以 / 开头的站内路径', 'warn'); return null; }
    state.shortlinks = state.shortlinks.filter((l) => l.slug !== s); const link = { slug: s, target: finalTarget, clicks: 0, ts: Date.now() };
    state.shortlinks.unshift(link); save(); toast(`短链已创建：/go/${s}`, 'ok'); if (current === 'links') rerender();
    return { ...link, url: `${isLocalEnv() ? location.origin : 'https://vancats.me'}/go/${s}` };
  },
  addAlertRule({ site = '*', metric = 'latency', threshold, channel = 'feishu', webhook = '' } = {}) {
    const m = metric === 'errors' ? 'errors' : 'latency', th = Number(threshold ?? (m === 'latency' ? 1000 : 5));
    if (!isFinite(th) || th < 0) { toast('阈值必须是非负数字', 'warn'); return null; }
    const r = { id: uid('r'), site: site === 'all' ? '*' : site, metric: m, threshold: th, channel: ['feishu', 'telegram', 'discord', 'browser'].includes(channel) ? channel : 'feishu', webhook: /^https:\/\//.test(webhook) ? webhook : '' };
    state.alertRules.push(r); save(); toast(`告警规则已添加：${m === 'latency' ? '延迟' : '错误'} > ${th}`, 'ok'); if (current === 'uptime') rerender(); return r;
  },
  async simulateTraffic({ mode = 'spike', count = 30 } = {}) {
    let local = null; try { local = window.VanProbe?.simulateBurst?.({ mode, count }); } catch {}
    try { await fetch('/api/telemetry/simulate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode, count }) }); } catch {}
    unlockAchievement('chaos'); toast(`🌪 混沌演练已触发：${mode} × ${count}`, 'warn');
    const snap = await refreshTelemetry(); evaluateRules({ snap });
    return { mode, count, local: !!local, totals: snap.totals, alerts: snap.alerts || [] };
  },
  setTheme(id) { const t = THEME_ALIAS[id] || id; if (!THEMES.some((x) => x.id === t)) { toast(`未知主题：${id}`, 'warn'); return false; } state.theme = t; save(); applyTheme(t); toast(`主题：${THEMES.find((x) => x.id === t).name}`); return t; },
  unlockAchievement,
  exportBackup() {
    const data = { app: 'vancats-nexus', version: 1, exportedAt: new Date().toISOString(), state };
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })), download: `vancats-nexus-backup-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); toast('数据快照已导出', 'ok'); return data;
  },
  notify: (msg, type = 'info') => { toast(msg, ({ success: 'ok', error: 'warn', warning: 'warn' })[type] || type); return true; },
};

// ---------- CLI 终端命令 ----------
async function runCommand(line) {
  unlockAchievement('terminal');
  const [cmd, ...rest] = line.split(/\s+/); const arg = rest.join(' ');
  const C = {
    help: () => ['可用命令：', '  ls                    列出全部站点与软件', '  open <站点> [tab]     分屏/新标签打开子站', '  go <视图>             跳转视图（home pulse uptime garden …）', '  probe                 拨测全部站点', '  stats                 遥测汇总', '  simulate [mode]       混沌演练', '  theme <id>            ' + THEMES.map((t) => t.id).join(' / '), '  todo <事项>  note <标题>  focus [分钟]', '  install <软件>        输出安装命令', '  ask <问题>            交给 VanBot', '  export  whoami  date  clear'].join('\n'),
    ls: () => [...SITES.map((s) => `site  ${s.slug.padEnd(14)} ${s.name}`), ...APPS.map((a) => `app   ${a.id.padEnd(14)} ${a.name} v${a.version}`), ...LABS.map((l) => `lab   ${l.id.padEnd(14)} ${l.name}`)].join('\n'),
    open: () => { const [s, m] = rest; const r = act.openSite(s, { mode: m === 'tab' ? 'tab' : 'split' }); return r.ok ? `已打开 ${r.url}` : `未找到：${esc(s || '')}`; },
    go: () => { navigateView(arg); return `→ ${esc(arg)}`; },
    probe: async () => (await act.probeAllSites()).map((r) => `${r.ok ? '●' : '○'} ${r.slug.padEnd(14)} ${r.ok ? r.latencyMs + 'ms' : 'DOWN'}`).join('\n'),
    stats: async () => { const t = (await refreshTelemetry()).totals || {}; return Object.entries(t).map(([k, v]) => `${k.padEnd(14)} ${v ?? '—'}`).join('\n'); },
    simulate: async () => { const r = await act.simulateTraffic({ mode: arg || 'spike', count: 40 }); return `演练完成 · PV ${r.totals?.pv ?? '—'} · 告警 ${r.alerts.length}`; },
    theme: () => act.setTheme(arg) ? `主题已切换为 ${esc(arg)}` : '用法：theme ' + THEMES.map((t) => t.id).join('|'),
    todo: () => act.addTodo(arg) ? `✓ 待办：${esc(arg)}` : '用法：todo <事项>',
    note: () => { const n = act.addNote({ title: arg, content: `# ${arg}\n\n由 CLI 终端创建于 ${new Date().toLocaleString('zh-CN')}` }); return `✓ 笔记：${esc(n.title)}`; },
    focus: () => `🍅 ${act.startPomodoro(+arg || 25).minutes} 分钟专注开始`,
    install: () => { const a = APPS.find((x) => (x.id + x.name).toLowerCase().includes(arg.toLowerCase())) || null; if (!a) return '可选：' + APPS.map((x) => x.id).join(' '); copyText(a.install); return `${esc(a.install)}\n（已复制）`; },
    ask: () => { ask(arg); return '已交给 VanBot ✦'; },
    export: () => { act.exportBackup(); return '快照已导出'; },
    whoami: () => `vancats · ${isLocalEnv() ? '本地预览' : 'vancats.me'} · 主题 ${state.theme} · 徽章 ${Object.keys(state.achievements).length}/${ACHIEVEMENTS.length}`,
    date: () => new Date().toString(),
    clear: () => '__clear__',
  };
  try { return C[cmd] ? await C[cmd]() : `命令未找到：${esc(cmd)}，输入 help 查看帮助`; } catch (e) { return '错误：' + esc(e.message); }
}

// ---------- 24 项能力直达 ----------
function runFeature(n) {
  const f = FEATURES.find((x) => x.n === n); if (!f) return;
  if (n === 2) { window.VanBot?.openDrawer ? window.VanBot.openDrawer() : navigateView('bot'); return; }
  if (n === 7) { act.openSite('arcade'); return; }
  if (n === 8) { openPalette(); return; }
  if (n === 22) { navigateView('pulse'); act.simulateTraffic({ mode: 'spike', count: 40 }); return; }
  if (n === 26) { if (window.VanPlusBridge?.startVoiceInput) window.VanPlusBridge.startVoiceInput(); else navigateView('bot'); return; }
  if (n === 34) { if (window.VanPlusBridge?.toggleShortcutsModal) window.VanPlusBridge.toggleShortcutsModal(); else navigateView('home'); return; }
  navigateView(f.view);
}

// ---------- 短链跳转 ----------
function followShortlink(slug, newTab = false) {
  const l = state.shortlinks.find((x) => x.slug === slug); const site = !l && findSite(slug);
  const target = l?.target || (site && siteUrl(site, state.urlMode)); if (!target) return false;
  if (l) { l.clicks = (l.clicks || 0) + 1; save(); }
  try { window.VanProbe?.track?.('shortlink_click', { slug }); } catch {}
  if (newTab) { window.open(target, '_blank', 'noopener'); if (current === 'links') rerender(); } else location.replace(target);
  return true;
}

// ---------- 命令面板 ----------
let palItems = [], palIdx = 0;
function paletteSource() {
  return [
    ...SITES.flatMap((s) => [{ icon: s.icon, title: `分屏预览 · ${s.name}`, sub: siteUrl(s, state.urlMode), k: `${s.slug} ${s.en} ${s.tag} 分屏`, run: () => act.openSite(s.slug) },
      { icon: '↗', title: `新标签打开 · ${s.name}`, sub: siteUrl(s, 'online'), k: `${s.slug} ${s.en} open`, run: () => act.openSite(s.slug, { mode: 'tab' }) }]),
    ...APPS.map((a) => ({ icon: a.icon, title: `复制安装命令 · ${a.name}`, sub: a.install, k: `${a.id} ${a.bundleId} install curl 安装`, run: () => copyText(a.install).then(() => toast('安装命令已复制', 'ok')) })),
    ...LABS.map((l) => ({ icon: l.icon, title: `AI 实验 · ${l.name}`, sub: l.install, k: `${l.id} lab`, run: () => copyText(l.install).then(() => toast('命令已复制', 'ok')) })),
    ...FEATURES.map((f) => ({ icon: f.icon, title: `${String(f.n).padStart(2, '0')} · ${f.title}`, sub: f.desc, k: `${f.view} 功能`, run: () => runFeature(f.n) })),
    ...VIEWS.map((v) => ({ icon: v.icon, title: `跳转 · ${v.name}`, sub: `#${v.id}`, k: `${v.id} go view`, run: () => navigateView(v.id) })),
    ...THEMES.map((t) => ({ icon: '◐', title: `主题 · ${t.name}`, sub: t.id, k: `theme ${t.id} 主题`, run: () => act.setTheme(t.id) })),
    { icon: '⚡', title: '立即拨测全部站点', sub: '/api/probe + 浏览器测速', k: 'probe uptime 拨测', run: () => act.probeAllSites() },
    { icon: '🌪', title: '混沌演练 · 流量洪峰', sub: 'VanProbe.simulateBurst', k: 'chaos simulate 演练', run: () => { navigateView('pulse'); act.simulateTraffic({ mode: 'spike', count: 40 }); } },
    { icon: '🍅', title: '开始 25 分钟专注', sub: '番茄钟', k: 'focus pomodoro 番茄', run: () => act.startPomodoro(25) },
    { icon: '💾', title: '导出数据快照', sub: 'JSON', k: 'export backup 备份', run: () => act.exportBackup() },
    { icon: '💬', title: `${state.danmaku ? '关闭' : '开启'}顶部弹幕`, sub: '留言飘屏', k: 'danmaku 弹幕', run: () => setDanmaku(!state.danmaku) },
  ];
}
function score(item, q) {
  if (!q) return 1; const hay = (item.title + ' ' + item.sub + ' ' + item.k).toLowerCase(); if (hay.includes(q)) return 100 - hay.indexOf(q) / 10;
  let i = 0; for (const ch of hay) if (ch === q[i]) i++; return i === q.length ? 10 : 0;
}
function drawPalette() {
  const raw = $('#palette-input').value.trim(), q = raw.replace(/^>\s*/, '').toLowerCase();
  palItems = raw.startsWith('>') ? [] : paletteSource().map((it) => ({ it, s: score(it, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 40).map((x) => x.it);
  if (q) palItems.push({ icon: '✦', title: `问 VanBot：${raw.replace(/^>\s*/, '')}`, sub: 'AI 指令', run: () => ask(raw.replace(/^>\s*/, '')) });
  palIdx = Math.min(palIdx, Math.max(0, palItems.length - 1));
  $('#palette-list').innerHTML = palItems.map((it, i) => `<li role="option" aria-selected="${i === palIdx}" class="${i === palIdx ? 'on' : ''}" data-i="${i}"><span class="p-ico">${it.icon}</span><span><b>${esc(it.title)}</b><small>${esc(it.sub || '')}</small></span></li>`).join('') || '<li class="muted">无结果</li>';
  $('#palette-list .on')?.scrollIntoView({ block: 'nearest' });
}
function openPalette() { $('#palette').hidden = false; const i = $('#palette-input'); i.value = ''; palIdx = 0; drawPalette(); setTimeout(() => i.focus(), 10); return true; }
const closePalette = () => { $('#palette').hidden = true; };
function runPalette(i) { const it = palItems[i]; if (!it) return; closePalette(); it.run(); }

// ---------- 上下文 ----------
const ctx = {
  state, save, act, ui: { filter: 'all', q: '', tag: '', note: SEED_NOTES[0].id, composing: false }, lastSnapshot: null, github: null, remoteGuest: [], guestLoaded: false, infraCheck: null,
  pomo, termLog: ['<pre>VanCats Nexus CLI v1.0 —— 输入 help 开始。</pre>'], termHist: [],
  rerender, every, refreshTelemetry, collectErrors, markVisited, fireAlert, loadGithub, guestItems, loadGuest, postGuest, setDanmaku, runInfraCheck, importBackup, resetState,
  tickPomo, resumePomo, pausePomo, resetPomo, runCommand, runFeature, followShortlink, ask,
};

// ---------- 初始化 ----------
function init() {
  window.VanHubBridge = act;
  window.VanHubCtx = ctx;
  // 导航
  const groups = [...new Set(VIEWS.map((v) => v.group))];
  $('#nav').innerHTML = groups.map((g) => `<div class="dock-group"><span>${g}</span>${VIEWS.filter((v) => v.group === g).map((v) => `<a href="#${v.id}" data-nav="${v.id}"><i>${v.icon}</i><b>${v.name}</b></a>`).join('')}</div>`).join('');
  $('#theme-select').innerHTML = THEMES.map((t) => `<option value="${t.id}">${t.name}</option>`).join('');
  if (THEME_ALIAS[state.theme]) state.theme = THEME_ALIAS[state.theme];
  applyTheme(state.theme);
  $('#theme-select').onchange = (e) => act.setTheme(e.target.value);
  $('#foot-env').textContent = isLocalEnv() ? '本地预览模式 · 子站走 /<slug>/' : '线上模式 · 子站走 *.vancats.me';

  // 全局委托
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-go],[data-palette],[data-bot],[data-split],[data-copy],[data-ask]'); if (!t) return;
    if (t.dataset.go) navigateView(t.dataset.go);
    else if (t.hasAttribute('data-palette')) openPalette();
    else if (t.hasAttribute('data-bot')) runFeature(2);
    else if (t.dataset.split) act.openSite(t.dataset.split);
    else if (t.dataset.copy) copyText(t.dataset.copy).then((ok) => toast(ok ? '已复制到剪贴板' : '复制失败', ok ? 'ok' : 'warn'));
    else if (t.dataset.ask) ask(t.dataset.ask);
  });
  $('#open-palette').onclick = openPalette;
  $('#summon-bot').onclick = () => window.VanBot?.toggleDrawer ? window.VanBot.toggleDrawer() : navigateView('bot');

  // 命令面板
  $('#palette-input').oninput = () => { palIdx = 0; drawPalette(); };
  $('#palette-input').onkeydown = (e) => {
    if (e.key === 'ArrowDown') { palIdx = Math.min(palItems.length - 1, palIdx + 1); drawPalette(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { palIdx = Math.max(0, palIdx - 1); drawPalette(); e.preventDefault(); }
    else if (e.key === 'Enter') { runPalette(palIdx); e.preventDefault(); }
  };
  $('#palette-list').onclick = (e) => { const li = e.target.closest('[data-i]'); if (li) runPalette(+li.dataset.i); };
  $('#palette').onclick = (e) => { if (e.target.id === 'palette') closePalette(); };

  // 分屏
  $('#split-close').onclick = closeSplit;
  $('#split-reload').onclick = () => { const f = $('#split-frame'); const s = f.src; f.src = 'about:blank'; setTimeout(() => { f.src = s; }, 30); };
  $('#split-copy').onclick = () => copyText($('#split').dataset.abs).then(() => toast('链接已复制', 'ok'));
  $('#split-qr').onclick = () => { const p = $('#qr-pop'); if (!p.hidden) { p.hidden = true; return; } const abs = $('#split').dataset.abs, site = SITES.find((s) => s.slug === splitSlug);
    const online = site ? siteUrl(site, 'online') : abs; const useUrl = /localhost|127\.0\.0\.1/.test(abs) ? online : abs;
    p.innerHTML = `${qrSvg(useUrl)}<small>${esc(useUrl)}</small>${useUrl !== abs ? '<small class="muted">本地地址手机不可达，已改用线上地址</small>' : ''}`; p.hidden = false; };
  document.querySelectorAll('#split [data-vp]').forEach((b) => b.onclick = () => { document.querySelectorAll('#split [data-vp]').forEach((x) => x.classList.toggle('on', x === b)); $('#split-frame-wrap').classList.toggle('mobile', b.dataset.vp === 'mobile'); });

  // 键盘
  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#palette').hidden ? openPalette() : closePalette(); }
    else if (e.key === 'Escape') { if (!$('#palette').hidden) closePalette(); else if (!$('#split').hidden) closeSplit(); }
    else if (e.key === '`' && !typing) { e.preventDefault(); navigateView('terminal'); }
  });

  window.addEventListener('hashchange', () => { const h = location.hash.slice(1) || 'home'; if (current !== h) show(h); });
  window.addEventListener('vanplus:ready', () => rerender());

  // 短链 ?go=slug（由 _redirects 把 /go/* 改写过来）
  const go = new URLSearchParams(location.search).get('go') || (location.pathname.match(/^\/go\/([^/]+)/) || [])[1];
  if (go && followShortlink(slugify(go))) return;

  unlockAchievement('first-visit');
  subscribeProbe(); window.addEventListener('load', subscribeProbe);
  show(location.hash.slice(1) || 'home');
  refreshTelemetry().then(() => { if (current === 'home') rerender(); });

  window.dispatchEvent(new CustomEvent('vanhub:ready', { detail: { version: 1 } }));
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
