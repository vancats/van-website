// VanCats 主站主程序：状态、路由、VanHubBridge 契约、⌘K 命令面板、分屏预览、真实遥测与拨测。
import { SITES, APPS, LABS, THEMES, SEED_NOTES, siteUrl, isLocalEnv } from './catalog.js';
import { esc, uid, slugify, copyText, webhookPayload, beep } from './tools.js';
import { VIEWS, renderView, cleanupView, evRow } from './views.js';

const KEY = 'vanhub_state_v1';
const $ = (s, r = document) => r.querySelector(s);

function normalizeTheme(val) {
  if (val === 'light' || val === 'paper') return 'light';
  if (val === 'dark' || ['obsidian', 'neon', 'catppuccin', 'cli', 'mocha', 'cyber', 'terminal', 'matrix'].includes(val)) return 'dark';
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

const defaults = () => ({
  v: 2,
  theme: normalizeTheme(null),
  urlMode: 'auto',
  notes: SEED_NOTES.map((n) => ({ ...n })),
  todos: [
    { id: 't1', text: '检查 7 座子站探针与响应延迟', done: false },
    { id: 't2', text: '整理本周技术复盘笔记', done: false },
  ],
  shortlinks: SITES.map((s) => ({ slug: s.subdomain || s.slug, target: siteUrl(s, 'online'), clicks: 0, ts: Date.now() })),
  alertRules: [
    { id: 'r1', site: '*', metric: 'latency', threshold: 1500, channel: 'feishu', webhook: '' },
    { id: 'r2', site: '*', metric: 'errors', threshold: 5, channel: 'discord', webhook: '' },
  ],
  alertLog: [],
  errors: [],
  probe: null,
  pomodoro: { done: 0, minutes: 25 },
});

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw || typeof raw !== 'object') return defaults();
    const base = defaults();
    const merged = { ...base, ...raw, theme: normalizeTheme(raw.theme) };
    // 更新旧版 lawn-defense 短链目标到独立子域名
    if (Array.isArray(merged.shortlinks)) {
      merged.shortlinks = merged.shortlinks.map((l) => (
        l.slug === 'lawn' && l.target === 'https://vancats.me/lawn-defense/'
          ? { ...l, target: 'https://lawn.vancats.me' }
          : l
      ));
    }
    return merged;
  } catch {
    return defaults();
  }
}

let state = loadState();
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { toast('本地存储写入失败：' + e.message, 'warn'); }
};

// ---------- 提示 ----------
function toast(msg, type = 'info') {
  const box = $('#toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = String(msg);
  box.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity 0.25s'; }, 2800);
  setTimeout(() => el.remove(), 3200);
}

// ---------- 主题 ----------
function applyTheme(id) {
  const t = id === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t === 'light' ? '#fafafa' : '#0b0c0e');
  const btn = $('#theme-toggle');
  if (btn) {
    btn.textContent = t === 'dark' ? '☀' : '☾';
    btn.title = t === 'dark' ? '切换至浅色模式' : '切换至深色模式';
    btn.setAttribute('aria-label', btn.title);
  }
}

// ---------- 路由与历史别名兼容 ----------
const ROUTE_ALIAS = {
  pulse: ['monitor'],
  uptime: ['monitor'],
  audit: ['monitor'],
  garden: ['notes', 'notes'],
  links: ['notes', 'links'],
  rss: ['notes', 'notes'],
  digest: ['notes', 'notes'],
  toolbox: ['tools', 'dev'],
  vault: ['tools', 'vault'],
  scratch: ['tools', 'clip'],
  nomad: ['tools', 'nomad'],
  focus: ['tools', 'pomo'],
};

let current = 'home';
const timers = {};
const every = (view, fn, ms) => {
  clearInterval(timers[view]);
  timers[view] = setInterval(() => (current === view ? fn() : clearInterval(timers[view])), ms);
};

function resolveRoute(raw) {
  const v = String(raw || '').replace(/^#/, '').split(/[?/]/)[0].toLowerCase();
  if (v === 'palette') return { palette: true };
  if (ROUTE_ALIAS[v]) {
    const [target, sub] = ROUTE_ALIAS[v];
    return { view: target, sub };
  }
  return { view: VIEWS.some((x) => x.id === v) ? v : 'home' };
}

function show(rawId) {
  const res = resolveRoute(rawId);
  if (res.palette) return openPalette();
  const id = res.view;
  if (id === 'notes' && res.sub) ctx.ui.notesTab = res.sub;
  if (id === 'tools' && res.sub) ctx.ui.toolTab = res.sub;

  current = id;
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.dataset.view === id));
  document.querySelectorAll('#nav [data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === id));

  if (id === 'bot') cleanupView();
  else rerender();

  window.scrollTo({ top: 0 });
  if (id === 'monitor') {
    refreshTelemetry();
    every('monitor', () => refreshTelemetry(), 8000);
    if (!state.probe) act.probeAllSites({ silent: true });
  }
}

function rerender() {
  const el = $(`.view[data-view="${current}"]`);
  if (el && current !== 'bot') renderView(current, el, ctx);
}

function navigateView(id) {
  const res = resolveRoute(id);
  if (res.palette) return openPalette();
  if (res.view === 'notes' && res.sub) ctx.ui.notesTab = res.sub;
  if (res.view === 'tools' && res.sub) ctx.ui.toolTab = res.sub;
  show(res.view);
  if (location.hash !== '#' + res.view) location.hash = res.view;
}

// ---------- 真实遥测（零假种子） ----------
function emptySnapshot() {
  return {
    totals: { pv: 0, uv: 0, online: 0, errors: 0, customEvents: 0, avgLcpMs: null },
    bySite: {},
    recentEvents: [],
    alerts: [],
    source: '离线',
    generatedAt: Date.now(),
  };
}

const maxNums = (a = {}, b = {}) => {
  const o = { ...a };
  for (const k in b) {
    if (typeof b[k] === 'number' && (typeof o[k] !== 'number' || b[k] > o[k])) o[k] = b[k];
    else if (o[k] == null) o[k] = b[k];
  }
  return o;
};

function mergeSnapshots(local, remote) {
  if (!remote?.totals) return local;
  if (!local?.totals) return remote;
  const bySite = { ...local.bySite };
  for (const k in remote.bySite || {}) bySite[k] = maxNums(bySite[k], remote.bySite[k]);
  const seen = new Set();
  const recentEvents = [...(local.recentEvents || []), ...(remote.recentEvents || [])]
    .filter((e) => {
      const key = e.id || `${e.type}|${e.site}|${e.sid || e.sessionId}|${e.ts}|${e.name || ''}`;
      return seen.has(key) ? false : (seen.add(key), true);
    })
    .sort((a, b) => (b.ts || 0) - (a.ts || 0))
    .slice(0, 50);
  return {
    ...local,
    totals: maxNums(local.totals, remote.totals),
    bySite,
    recentEvents,
    alerts: [...(local.alerts || []), ...(remote.alerts || [])],
    source: 'VanProbe + /api/telemetry',
  };
}

async function getTelemetry() {
  let local = null, remote = null;
  try {
    const s = window.VanProbe?.getLocalSnapshot?.();
    if (s?.totals) local = { ...s, source: s.source || 'VanProbe 本地流' };
  } catch {}
  try {
    const r = await fetch('/api/telemetry', { cache: 'no-store' });
    if (r.ok) {
      const j = await r.json();
      const s = j.summary || j.data || j;
      if (s?.totals) remote = { ...s, source: 'GET /api/telemetry' };
    }
  } catch {}
  return mergeSnapshots(local, remote) || emptySnapshot();
}

async function refreshTelemetry() {
  ctx.lastSnapshot = await getTelemetry();
  if (current === 'monitor') rerender();
  return ctx.lastSnapshot;
}

function collectErrors() {
  const remote = (ctx.lastSnapshot?.recentEvents || []).filter((e) => e.type === 'error');
  const seen = new Set();
  return [...state.errors, ...remote]
    .filter((e) => {
      const k = `${e.site || 'hub'}|${e.message || ''}|${Math.floor((e.ts || 0) / 1000)}`;
      return seen.has(k) ? false : (seen.add(k), true);
    })
    .sort((a, b) => (b.ts || 0) - (a.ts || 0));
}

function recordError(message, stack) {
  state.errors.unshift({
    ts: Date.now(), site: 'hub', type: 'error',
    message: String(message).slice(0, 300),
    stack: String(stack || '').slice(0, 1500),
  });
  state.errors = state.errors.slice(0, 50);
  save();
  if (current === 'monitor') rerender();
}

window.addEventListener('error', (e) => recordError(e.message || '资源加载失败', e.error?.stack || `${e.filename || ''}:${e.lineno || ''}`));
window.addEventListener('unhandledrejection', (e) => recordError('Promise 拒绝：' + (e.reason?.message || e.reason), e.reason?.stack));

let subscribed = false;
function subscribeProbe() {
  if (subscribed || !window.VanProbe?.subscribe) return;
  subscribed = true;
  try {
    window.VanProbe.subscribe((payload) => {
      const list = (Array.isArray(payload) ? payload : payload?.events || (payload?.type ? [payload] : [])).filter(Boolean);
      if (current === 'monitor' && list.length) {
        const ul = $('#event-stream');
        if (ul) {
          ul.insertAdjacentHTML('afterbegin', list.slice(0, 5).map(evRow).join(''));
          while (ul.children.length > 30) ul.lastChild.remove();
        }
      }
    });
  } catch { subscribed = false; }
}

// ---------- 告警 ----------
function fireAlert(rule, alert, test = false) {
  const last = state.alertLog.find((x) => x.rule === rule.id && x.site === alert.site);
  if (!test && last && Date.now() - last.ts < 60000) return;
  state.alertLog.unshift({ ...alert, rule: rule.id, channel: rule.channel, test, ts: Date.now() });
  state.alertLog = state.alertLog.slice(0, 100);
  save();
  const msg = `告警：${alert.site} ${alert.metric === 'errors' ? '错误数' : '延迟'} ${alert.value} > ${alert.threshold}`;
  toast(msg + (test ? '（测试）' : ''), 'warn');
  if (rule.webhook && /^https:\/\//.test(rule.webhook)) {
    fetch(rule.webhook, {
      method: 'POST', mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(webhookPayload(rule.channel, alert)),
    }).catch(() => {});
  }
}

function evaluateRules({ probe = state.probe?.results || [], snap = ctx.lastSnapshot } = {}) {
  for (const r of state.alertRules) {
    const sites = r.site === '*' ? ['hub', ...SITES.map((s) => s.slug)] : [r.site];
    for (const site of sites) {
      const v = r.metric === 'latency'
        ? probe.find((p) => p.slug === site && p.ok)?.latencyMs
        : snap?.bySite?.[site]?.errors;
      if (v != null && v > r.threshold) fireAlert(r, { site, metric: r.metric, value: v, threshold: r.threshold, ts: Date.now() });
    }
  }
}

// ---------- 右侧分屏预览抽屉 ----------
let splitSlug = null;
function openSplit(site) {
  const url = siteUrl(site, state.urlMode);
  const abs = new URL(url, location.href).href;
  splitSlug = site.slug;
  $('#split-title').textContent = `${site.name} · ${site.subdomain}.vancats.me`;
  $('#split-frame').src = url;
  $('#split-open').href = url;
  $('#split').dataset.abs = abs;
  $('#split').hidden = false;
}
function closeSplit() {
  const el = $('#split');
  if (!el) return false;
  el.hidden = true;
  $('#split-frame').src = 'about:blank';
  splitSlug = null;
  return true;
}

// ---------- 极简番茄钟 ----------
const pomo = { remaining: 0, total: 0, running: false, mode: 'focus', timer: 0 };
const fmtClock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

function tickPomo() {
  const shown = pomo.total ? pomo.remaining : (state.pomodoro.minutes || 25) * 60;
  const clock = $('#pomo-clock');
  if (clock) clock.textContent = fmtClock(shown);
  const mode = $('#pomo-mode');
  if (mode) mode.textContent = pomo.mode === 'break' ? '休息' : '专注';
  const btn = $('#pomo-toggle');
  if (btn) btn.textContent = pomo.running ? '暂停' : pomo.remaining ? '继续' : '开始专注';
  document.title = pomo.running ? `${fmtClock(pomo.remaining)} · ${pomo.mode === 'break' ? '休息' : '专注'} · vancats.me` : 'vancats.me';
}

function resumePomo() {
  clearInterval(pomo.timer);
  pomo.running = true;
  pomo.timer = setInterval(() => {
    pomo.remaining--;
    if (pomo.remaining <= 0) {
      clearInterval(pomo.timer);
      pomo.running = false;
      beep();
      if (pomo.mode === 'focus') {
        state.pomodoro.done++;
        save();
        toast('专注完成，休息 5 分钟', 'ok');
        pomo.mode = 'break';
        pomo.total = pomo.remaining = 300;
      } else {
        toast('休息结束，可以开始下一轮专注', 'info');
        pomo.mode = 'focus';
        pomo.total = pomo.remaining = (state.pomodoro.minutes || 25) * 60;
      }
      if (current === 'tools' && ctx.ui.toolTab === 'pomo') rerender();
    }
    tickPomo();
  }, 1000);
  tickPomo();
}
const pausePomo = () => { clearInterval(pomo.timer); pomo.running = false; tickPomo(); };
const resetPomo = () => { pausePomo(); pomo.remaining = pomo.total = 0; pomo.mode = 'focus'; tickPomo(); };

// ---------- GitHub 动态 ----------
const GH_FALLBACK = [
  { name: 'van-website', html_url: 'https://github.com/vancats/van-website', description: 'vancats.me 主站与全部子站', language: 'JavaScript' },
  ...APPS.map((a) => ({ name: a.repo.split('/').pop(), html_url: a.repo, description: a.desc, language: 'Swift' })),
  { name: 'learn-agent', html_url: 'https://github.com/vancats/learn-agent', description: LABS[2].desc, language: 'TypeScript' },
];

async function loadGithub(force = false) {
  const cacheKey = 'vanhub_github_cache';
  const norm = (j) => (Array.isArray(j) ? j : j?.repos || j?.data || [])
    .filter((r) => r && r.name && !r.fork)
    .sort((a, b) => new Date(b.pushed_at || b.updated_at || 0) - new Date(a.pushed_at || a.updated_at || 0));

  if (!force) {
    try {
      const c = JSON.parse(localStorage.getItem(cacheKey) || 'null');
      if (c && Date.now() - c.at < 600000 && c.repos?.length) {
        ctx.github = c;
        if (current === 'home') rerender();
        return;
      }
    } catch {}
  }

  for (const [url, source] of [['/api/github', '来自 /api/github'], ['https://api.github.com/users/vancats/repos?sort=updated&per_page=20', '来自 GitHub API']]) {
    try {
      const r = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
      if (!r.ok) continue;
      const repos = norm(await r.json());
      if (!repos.length) continue;
      ctx.github = { repos, source, at: Date.now() };
      try { localStorage.setItem(cacheKey, JSON.stringify(ctx.github)); } catch {}
      break;
    } catch {}
  }
  ctx.github ||= { repos: GH_FALLBACK, source: '离线仓库清单', at: Date.now() };
  if (current === 'home') rerender();
}

// ---------- 备份恢复 ----------
function importBackup(file) {
  const fr = new FileReader();
  fr.onload = () => {
    try {
      const j = JSON.parse(fr.result);
      const data = j.app === 'vancats-nexus' || j.app === 'vancats-hub' ? j.state : j;
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('格式不正确');
      const base = defaults();
      for (const k of Object.keys(base)) if (k in data && typeof data[k] === typeof base[k]) base[k] = data[k];
      base.theme = normalizeTheme(base.theme);
      state = base;
      ctx.state = state;
      save();
      applyTheme(state.theme);
      toast('数据快照已恢复', 'ok');
      rerender();
    } catch (e) {
      toast('导入失败：' + e.message, 'warn');
    }
  };
  fr.readAsText(file);
}

// ---------- VanBot ----------
function ask(text) {
  if (window.VanBot?.ask) {
    window.VanBot.openDrawer?.();
    window.VanBot.ask(text);
    return true;
  }
  copyText(text);
  toast('VanBot 尚未就绪，内容已复制', 'warn');
  return false;
}

// ---------- 全局桥接契约 window.VanHubBridge ----------
const findSite = (slug) => {
  const q = String(slug || '').toLowerCase().trim();
  return SITES.find((s) => s.slug === q || s.subdomain === q || s.name.includes(slug) || s.en.toLowerCase() === q);
};

const act = {
  getCatalog: () => ({
    sites: SITES.map((s) => ({ ...s, url: siteUrl(s, state.urlMode), onlineUrl: siteUrl(s, 'online') })),
    apps: APPS,
    labs: LABS,
    themes: THEMES,
    views: VIEWS,
  }),
  getState: () => JSON.parse(JSON.stringify({
    ...state,
    currentView: current,
    pomodoro: { ...state.pomodoro, running: pomo.running, remaining: pomo.remaining, mode: pomo.mode },
    splitSite: splitSlug,
  })),
  navigateView: (id) => { navigateView(id); return true; },
  openSite(slug, { mode = 'split' } = {}) {
    if (slug === 'hub') { navigateView('home'); return { ok: true, url: location.origin + '/' }; }
    const site = findSite(slug);
    if (!site) { toast(`未找到子站：${slug}`, 'warn'); return { ok: false, error: 'not_found' }; }
    const url = siteUrl(site, state.urlMode);
    if (mode === 'tab') window.open(url, '_blank', 'noopener');
    else openSplit(site);
    return { ok: true, slug: site.slug, url, mode };
  },
  closeSplit,
  async probeAllSites({ silent = false } = {}) {
    const targets = [
      { slug: 'hub', name: '主站 Hub', url: isLocalEnv() ? '/' : 'https://vancats.me/' },
      ...SITES.map((s) => ({ slug: s.slug, name: s.name, url: siteUrl(s, state.urlMode) })),
    ];
    let server = [];
    try {
      const r = await fetch('/api/probe', { cache: 'no-store' });
      if (r.ok) {
        const j = await r.json();
        server = Array.isArray(j) ? j : j.results || j.data || [];
      }
    } catch {}

    const results = await Promise.all(targets.map(async (t) => {
      const srv = server.find((x) => x.slug === t.slug && (!x.local === !isLocalEnv())) || server.find((x) => x.slug === t.slug);
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 5000);
      const t0 = performance.now();
      let ok = false, status = 0;
      try {
        const sameOrigin = new URL(t.url, location.href).origin === location.origin;
        const r = await fetch(t.url, { cache: 'no-store', signal: ctl.signal, mode: sameOrigin ? 'same-origin' : 'no-cors' });
        ok = r.type === 'opaque' || r.ok;
        status = r.status;
      } catch {}
      clearTimeout(timer);

      const finalOk = ok || !!srv?.ok;
      const finalStatus = status || srv?.status || (finalOk ? 200 : 0);
      const finalLat = ok ? Math.round(performance.now() - t0) : (srv?.ok && typeof srv.latencyMs === 'number' ? Math.round(srv.latencyMs) : null);
      return {
        slug: t.slug, name: t.name, url: t.url,
        ok: finalOk, status: finalStatus, latencyMs: finalLat,
        checkedAt: Date.now(),
        server: srv ? { ok: srv.ok, status: srv.status, latencyMs: srv.latencyMs } : null,
      };
    }));

    state.probe = { at: Date.now(), results };
    save();
    evaluateRules({ probe: results });
    if (!silent) {
      const down = results.filter((r) => !r.ok).length;
      toast(down ? `拨测完成：${down} 个站点异常` : `拨测完成：${results.length} 个站点全部在线`, down ? 'warn' : 'ok');
    }
    if (current === 'monitor' || current === 'home') rerender();
    return results;
  },
  addNote({ title, content, body, tags = [] } = {}) {
    const t = String(title || '').trim().slice(0, 80) || '未命名笔记';
    const b = String(content ?? body ?? '').slice(0, 20000);
    const n = {
      id: uid('n'), title: t, body: b,
      tags: (Array.isArray(tags) ? tags : String(tags).split(/[,，]/)).map((x) => String(x).trim()).filter(Boolean).slice(0, 6),
      date: new Date().toISOString().slice(0, 10),
    };
    state.notes.unshift(n);
    save();
    toast(`已保存笔记：${t}`, 'ok');
    if (current === 'notes') rerender();
    return n;
  },
  addTodo(text) {
    const t = String(text?.text ?? text ?? '').trim().slice(0, 120);
    if (!t) return null;
    const item = { id: uid('t'), text: t, done: false };
    state.todos.unshift(item);
    save();
    toast(`已添加待办：${t}`, 'ok');
    if (current === 'notes' && ctx.ui.notesTab === 'todos') rerender();
    return item;
  },
  toggleTodo(id) {
    const t = state.todos.find((x) => x.id === id);
    if (!t) return null;
    t.done = !t.done;
    save();
    if (current === 'notes' && ctx.ui.notesTab === 'todos') rerender();
    return t;
  },
  startPomodoro(minutes = 25) {
    const m = Math.min(180, Math.max(1, Math.round(+minutes || 25)));
    state.pomodoro.minutes = m;
    save();
    pomo.mode = 'focus';
    pomo.total = pomo.remaining = m * 60;
    resumePomo();
    toast(`专注 ${m} 分钟开始`, 'ok');
    return { minutes: m, endsAt: Date.now() + m * 60000 };
  },
  createShortlink({ slug, target } = {}) {
    const s = slugify(slug), tg = String(target || '').trim();
    if (!s) { toast('短链代号仅支持字母、数字与短横线', 'warn'); return null; }
    const site = findSite(tg);
    const finalTarget = site ? siteUrl(site, 'online') : tg;
    if (!/^(https?:\/\/[^\s]+|\/[^\s]*)$/i.test(finalTarget)) {
      toast('目标必须是 http(s):// 地址或以 / 开头的站内路径', 'warn');
      return null;
    }
    state.shortlinks = state.shortlinks.filter((l) => l.slug !== s);
    const link = { slug: s, target: finalTarget, clicks: 0, ts: Date.now() };
    state.shortlinks.unshift(link);
    save();
    toast(`短链已创建：/go/${s}`, 'ok');
    if (current === 'notes' && ctx.ui.notesTab === 'links') rerender();
    return { ...link, url: `${isLocalEnv() ? location.origin : 'https://vancats.me'}/go/${s}` };
  },
  addAlertRule({ site = '*', metric = 'latency', threshold, channel = 'feishu', webhook = '' } = {}) {
    const m = metric === 'errors' ? 'errors' : 'latency';
    const th = Number(threshold ?? (m === 'latency' ? 1000 : 5));
    if (!isFinite(th) || th < 0) { toast('阈值必须是非负数字', 'warn'); return null; }
    const r = {
      id: uid('r'),
      site: site === 'all' ? '*' : site,
      metric: m,
      threshold: th,
      channel: ['feishu', 'telegram', 'discord'].includes(channel) ? channel : 'feishu',
      webhook: /^https:\/\//.test(webhook) ? webhook : '',
    };
    state.alertRules.push(r);
    save();
    toast(`告警规则已添加：${m === 'latency' ? '延迟' : '错误'} > ${th}`, 'ok');
    if (current === 'monitor') rerender();
    return r;
  },
  setTheme(id) {
    const t = id === 'light' || id === 'paper' ? 'light' : 'dark';
    state.theme = t;
    save();
    applyTheme(t);
    toast(`已切换至${t === 'dark' ? '深色' : '浅色'}模式`);
    return t;
  },
  exportBackup() {
    const data = { app: 'vancats-hub', version: 2, exportedAt: new Date().toISOString(), state };
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })),
      download: `vancats-backup-${new Date().toISOString().slice(0, 10)}.json`,
    });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('数据快照已导出', 'ok');
    return data;
  },
  notify: (msg, type = 'info') => {
    toast(msg, ({ success: 'ok', error: 'warn', warning: 'warn' })[type] || type);
    return true;
  },
};

// ---------- 短链跳转 ----------
function followShortlink(slug, newTab = false) {
  const l = state.shortlinks.find((x) => x.slug === slug);
  const site = !l && findSite(slug);
  const target = l?.target || (site && siteUrl(site, state.urlMode));
  if (!target) return false;
  if (l) { l.clicks = (l.clicks || 0) + 1; save(); }
  try { window.VanProbe?.track?.('shortlink_click', { slug }); } catch {}
  if (newTab) {
    window.open(target, '_blank', 'noopener');
    if (current === 'notes' && ctx.ui.notesTab === 'links') rerender();
  } else {
    location.replace(target);
  }
  return true;
}

// ---------- ⌘K 命令面板 ----------
let palItems = [], palIdx = 0;
function paletteSource() {
  return [
    ...SITES.flatMap((s) => [
      { title: `预览 · ${s.name}`, sub: `${s.subdomain}.vancats.me`, k: `${s.slug} ${s.subdomain} ${s.en} ${s.tag} 预览`, run: () => act.openSite(s.slug) },
      { title: `访问 · ${s.name}`, sub: '新标签打开', k: `${s.slug} ${s.subdomain} ${s.en} open`, run: () => act.openSite(s.slug, { mode: 'tab' }) },
    ]),
    ...APPS.map((a) => ({
      title: `复制安装命令 · ${a.name}`, sub: `v${a.version}`, k: `${a.id} install curl macos 安装`,
      run: () => copyText(a.install).then(() => toast('安装命令已复制', 'ok')),
    })),
    ...state.notes.map((n) => ({
      title: `笔记 · ${n.title}`, sub: n.date || '', k: `note ${(n.tags || []).join(' ')}`,
      run: () => { ctx.ui.notesTab = 'notes'; ctx.ui.noteId = n.id; ctx.ui.editingNote = false; ctx.ui.creatingNote = false; navigateView('notes'); },
    })),
    ...[
      ['dev', '开发编解码'], ['vault', '加密保险箱'], ['clip', '随手剪贴板'], ['nomad', '时区与汇率'], ['pomo', '极简番茄钟'],
    ].map(([id, name]) => ({
      title: `工具 · ${name}`, sub: '#tools', k: `tool ${id} ${name}`,
      run: () => { ctx.ui.toolTab = id; navigateView('tools'); },
    })),
    ...VIEWS.map((v) => ({
      title: `前往 · ${v.name}`, sub: `#${v.id}`, k: `go view ${v.id}`,
      run: () => navigateView(v.id),
    })),
    {
      title: `切换主题 · ${state.theme === 'dark' ? '浅色模式' : '深色模式'}`, sub: 'Dark / Light', k: 'theme dark light 主题 浅色 深色',
      run: () => act.setTheme(state.theme === 'dark' ? 'light' : 'dark'),
    },
    { title: '立即拨测全部站点', sub: '/api/probe', k: 'probe monitor 拨测 监控', run: () => act.probeAllSites() },
    { title: '开始 25 分钟专注', sub: '番茄钟', k: 'focus pomo pomodoro 番茄', run: () => act.startPomodoro(25) },
    { title: '导出数据快照', sub: 'JSON', k: 'export backup 备份', run: () => act.exportBackup() },
  ];
}

function scoreItem(item, q) {
  if (!q) return 1;
  const hay = (item.title + ' ' + item.sub + ' ' + item.k).toLowerCase();
  if (hay.includes(q)) return 100 - hay.indexOf(q) / 10;
  let i = 0;
  for (const ch of hay) if (ch === q[i]) i++;
  return i === q.length ? 10 : 0;
}

function drawPalette() {
  const raw = $('#palette-input').value.trim();
  const q = raw.replace(/^>\s*/, '').toLowerCase();
  palItems = raw.startsWith('>')
    ? []
    : paletteSource().map((it) => ({ it, s: scoreItem(it, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 30).map((x) => x.it);
  if (q) palItems.push({ title: `问 VanBot：${raw.replace(/^>\s*/, '')}`, sub: '✦ AI', run: () => ask(raw.replace(/^>\s*/, '')) });
  palIdx = Math.min(palIdx, Math.max(0, palItems.length - 1));
  $('#palette-list').innerHTML = palItems.map((it, i) =>
    `<li role="option" aria-selected="${i === palIdx}" class="${i === palIdx ? 'on' : ''}" data-i="${i}"><span>${esc(it.title)}</span><small>${esc(it.sub || '')}</small></li>`
  ).join('') || '<li class="muted">无匹配结果</li>';
  $('#palette-list .on')?.scrollIntoView({ block: 'nearest' });
}

function openPalette() {
  const el = $('#palette');
  if (!el) return false;
  el.hidden = false;
  const inp = $('#palette-input');
  inp.value = '';
  palIdx = 0;
  drawPalette();
  setTimeout(() => inp.focus(), 10);
  return true;
}
const closePalette = () => { const el = $('#palette'); if (el) el.hidden = true; };
function runPalette(i) { const it = palItems[i]; if (!it) return; closePalette(); it.run(); }

// ---------- 上下文 ----------
const ctx = {
  state, save, act,
  ui: { siteFilter: '全部', notesTab: 'notes', toolTab: 'dev', noteId: state.notes[0]?.id || null, noteQ: '', noteTag: '', editingNote: false, creatingNote: false, audits: {} },
  lastSnapshot: null,
  github: null,
  pomo,
  rerender, refreshTelemetry, collectErrors, fireAlert, importBackup,
  tickPomo, resumePomo, pausePomo, resetPomo, followShortlink, ask,
};

// ---------- 初始化 ----------
function init() {
  window.VanHubBridge = act;
  window.VanHubCtx = ctx;

  // 顶栏 5 项单行导航
  $('#nav').innerHTML = VIEWS.map((v) => `<a href="#${v.id}" data-nav="${v.id}">${v.name}</a>`).join('');

  // 明暗双主题
  applyTheme(state.theme);
  $('#theme-toggle').onclick = () => act.setTheme(state.theme === 'dark' ? 'light' : 'dark');

  $('#foot-env').textContent = isLocalEnv() ? '本地预览 · /<slug>/' : '线上 · *.vancats.me';

  // 全局点击委托
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-go],[data-palette],[data-bot],[data-split],[data-copy],[data-ask]');
    if (!t) return;
    if (t.dataset.go) navigateView(t.dataset.go);
    else if (t.hasAttribute('data-palette')) openPalette();
    else if (t.hasAttribute('data-bot')) {
      if (window.VanBot?.openDrawer) window.VanBot.openDrawer();
      else navigateView('bot');
    } else if (t.dataset.split) act.openSite(t.dataset.split);
    else if (t.dataset.copy) copyText(t.dataset.copy).then((ok) => toast(ok ? '已复制到剪贴板' : '复制失败', ok ? 'ok' : 'warn'));
    else if (t.dataset.ask) ask(t.dataset.ask);
  });

  $('#open-palette').onclick = openPalette;
  $('#summon-bot').onclick = () => (window.VanBot?.toggleDrawer ? window.VanBot.toggleDrawer() : navigateView('bot'));

  // 命令面板交互
  $('#palette-input').oninput = () => { palIdx = 0; drawPalette(); };
  $('#palette-input').onkeydown = (e) => {
    if (e.key === 'ArrowDown') { palIdx = Math.min(palItems.length - 1, palIdx + 1); drawPalette(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { palIdx = Math.max(0, palIdx - 1); drawPalette(); e.preventDefault(); }
    else if (e.key === 'Enter') { runPalette(palIdx); e.preventDefault(); }
  };
  $('#palette-list').onclick = (e) => { const li = e.target.closest('[data-i]'); if (li) runPalette(+li.dataset.i); };
  $('#palette').onclick = (e) => { if (e.target.id === 'palette') closePalette(); };

  // 分屏预览抽屉交互
  $('#split-close').onclick = closeSplit;
  $('#split-reload').onclick = () => {
    const f = $('#split-frame'), s = f.src;
    f.src = 'about:blank';
    setTimeout(() => { f.src = s; }, 30);
  };
  $('#split-copy').onclick = () => copyText($('#split').dataset.abs || '').then(() => toast('链接已复制', 'ok'));
  document.querySelectorAll('#split [data-vp]').forEach((b) => {
    b.onclick = () => {
      document.querySelectorAll('#split [data-vp]').forEach((x) => x.classList.toggle('on', x === b));
      $('#split-frame-wrap').classList.toggle('mobile', b.dataset.vp === 'mobile');
    };
  });

  // 键盘快捷键
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      $('#palette').hidden ? openPalette() : closePalette();
    } else if (e.key === 'Escape') {
      if (!$('#palette').hidden) closePalette();
      else if (!$('#split').hidden) closeSplit();
    }
  });

  window.addEventListener('hashchange', () => {
    const h = location.hash.slice(1) || 'home';
    const res = resolveRoute(h);
    if (!res.palette && current !== res.view) show(h);
  });

  // 短链 /go/<slug> 或 ?go=<slug> 跳转
  const go = new URLSearchParams(location.search).get('go') || (location.pathname.match(/^\/go\/([^/]+)/) || [])[1];
  if (go && followShortlink(slugify(go))) return;

  subscribeProbe();
  window.addEventListener('load', subscribeProbe);
  show(location.hash.slice(1) || 'home');

  // 启动后台真实探测与 GitHub 动态拉取
  act.probeAllSites({ silent: true });
  loadGithub();
  refreshTelemetry();

  window.dispatchEvent(new CustomEvent('vanhub:ready', { detail: { version: 2 } }));
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
