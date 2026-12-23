// VanPulse 遥测聚合核心：纯 ESM、零依赖、无 Node 专有 API，
// 可同时运行于 Cloudflare Pages Functions / Netlify Functions / Node server.mjs。
// 种子趋势按「站点 + 时间桶」确定性生成（无状态），真实事件叠加其上。

export const SITES = ['hub', 'travel', 'pbz', 'arcade', 'pixel', 'synth', 'oracle', 'lawn-defense'];
export const EVENT_TYPES = ['pageview', 'heartbeat', 'leave', 'vitals', 'error', 'custom', 'probe'];
export const ONLINE_MS = 60_000;
const MAX_EVENTS = 2000, MAX_BATCH = 200, MAX_SESSIONS = 5000, BUCKETS = 30;
const WINDOWS = { '15m': 9e5, '1h': 36e5, '6h': 216e5, '24h': 864e5, '7d': 6048e5 };
// 种子流量权重（PV/分钟）与各子站代表性自定义事件
const SEED_RATE = { hub: 3, travel: 1.6, pbz: 1, arcade: 2.2, pixel: 1.3, synth: 0.9, oracle: 1.1, 'lawn-defense': 0.7 };
const SEED_EVENT = { arcade: 'arcade_highscore', pixel: 'pixel_artwork_saved', synth: 'synth_beat_created', oracle: 'oracle_interaction', hub: 'hub_nav' };
const SEED_VITALS = { ttfb: 180, fcp: 1100, lcp: 1900, cls: 0.03 };

export const DEFAULT_RULES = [
  { id: 'error-rate', metric: 'errorRate', op: '>', threshold: 0.05, severity: 'critical', minPv: 20 },
  { id: 'errors-burst', metric: 'recentErrors', op: '>', threshold: 10, severity: 'critical' },
  { id: 'lcp-slow', metric: 'lcp', op: '>', threshold: 4000, severity: 'warning' },
  { id: 'cls-high', metric: 'cls', op: '>', threshold: 0.25, severity: 'warning' },
  { id: 'latency-high', metric: 'latency', op: '>', threshold: 1500, severity: 'warning' },
  { id: 'site-down', metric: 'down', op: '>', threshold: 0, severity: 'critical' },
];

// ---------- 小工具 ----------
const clip = (v, n = 200) => (typeof v === 'string' ? v.slice(0, n) : v == null ? '' : String(v).slice(0, n));
const num = (v, min = 0, max = 1e9) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : null; };
const slug = (v) => { const s = clip(v, 40).toLowerCase().replace(/[^a-z0-9-]/g, ''); return s || null; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
// 确定性哈希 → [0,1)
function hash01(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
  return ((h >>> 0) % 100000) / 100000;
}
export function parseWindow(w) {
  if (typeof w === 'number' && w > 0) return Math.min(w, WINDOWS['7d']);
  return WINDOWS[w] || WINDOWS['1h'];
}
// 某站点某时间桶的种子 PV（含昼夜节律与抖动）
function seedBucket(site, start, bucketMs, frac = 1) {
  const hour = new Date(start).getUTCHours();
  const diurnal = 1 + 0.4 * Math.sin(((hour - 8) / 24) * 2 * Math.PI);
  const noise = 0.8 + 0.4 * hash01(site + ':' + start);
  const pv = Math.round((SEED_RATE[site] || 0.5) * diurnal * noise * (bucketMs / 6e4) * frac);
  const errors = hash01(site + 'e' + start) < 0.12 ? 1 : 0;
  return { pv, errors: pv ? errors : 0, custom: Math.round(pv * 0.15) };
}

// ---------- 事件清洗 ----------
export function normalizeEvent(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object') return null;
  const type = EVENT_TYPES.includes(raw.type) ? raw.type : null;
  const site = slug(raw.site);
  if (!type || !site) return null;
  let ts = num(raw.ts, 0, 8.64e15);
  if (ts == null || ts > now + 6e4 || ts < now - WINDOWS['7d']) ts = now;
  const ev = { type, site, ts, sid: clip(raw.sid, 64) || 'anon', path: clip(raw.path, 200) };
  if (raw.name != null) ev.name = clip(raw.name, 64);
  if (raw.message != null) ev.message = clip(raw.message, 300);
  if (raw.stack != null) ev.stack = clip(raw.stack, 1000);
  if (raw.ref != null) ev.ref = clip(raw.ref, 200);
  if (raw.dur != null) ev.dur = num(raw.dur, 0, 864e5);
  if (raw.vw != null) ev.vw = num(raw.vw, 0, 20000);
  if (raw.vh != null) ev.vh = num(raw.vh, 0, 20000);
  if (raw.sim) ev.sim = true;
  if (type === 'custom' && !ev.name) return null;
  if (raw.payload && typeof raw.payload === 'object') {
    try { const s = JSON.stringify(raw.payload); if (s.length <= 1000) ev.payload = JSON.parse(s); } catch { /* 忽略不可序列化载荷 */ }
  }
  if (type === 'vitals' || type === 'probe') {
    const src = type === 'vitals' ? raw.vitals : raw;
    if (type === 'vitals') {
      const v = {};
      for (const k of ['ttfb', 'fcp', 'lcp', 'cls']) { const n = num(src && src[k], 0, k === 'cls' ? 100 : 6e5); if (n != null) v[k] = n; }
      if (!Object.keys(v).length) return null;
      ev.vitals = v;
    } else {
      ev.ok = raw.ok !== false; ev.status = num(raw.status, 0, 999) || 0;
      ev.latencyMs = num(raw.latencyMs, 0, 6e5);
    }
  }
  return ev;
}

// ---------- 存储与聚合 ----------
export function createTelemetryStore(initialSeed = false) {
  const events = [];                 // 环形缓冲
  const sessions = new Map();        // `${site}|${sid}` → lastTs（在线判定）
  const probes = new Map();          // site → { latencyMs, ok, status, ts }
  const state = { seed: !!initialSeed, rules: [] };

  function ingest(input) {
    const list = Array.isArray(input) ? input.slice(0, MAX_BATCH) : [input];
    const now = Date.now();
    let accepted = 0, rejected = Array.isArray(input) ? Math.max(0, input.length - MAX_BATCH) : 0;
    for (const raw of list) {
      const ev = normalizeEvent(raw, now);
      if (!ev) { rejected++; continue; }
      accepted++;
      if (ev.type === 'probe') { probes.set(ev.site, { latencyMs: ev.latencyMs, ok: ev.ok, status: ev.status, ts: ev.ts }); }
      else if (ev.type === 'leave') sessions.delete(ev.site + '|' + ev.sid);
      else {
        sessions.set(ev.site + '|' + ev.sid, ev.ts);
        if (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
      }
      events.push(ev);
      if (events.length > MAX_EVENTS) events.shift();
    }
    return { accepted, rejected };
  }

  // 把 probeSites 的结果写入（本地目标失败不计入，避免无本地服务时误报宕机）
  function ingestProbe(results) {
    return ingest((results || []).filter((r) => r && !(r.local && !r.ok)).map((r) => (
      { type: 'probe', site: r.slug, ok: r.ok, status: r.status, latencyMs: r.latencyMs, ts: r.checkedAt })));
  }

  function getSummary({ site, window: win = '1h' } = {}) {
    const now = Date.now(), span = parseWindow(win), bucketMs = span / BUCKETS;
    const since = now - span, first = Math.floor(now / bucketMs) * bucketMs - (BUCKETS - 1) * bucketMs;
    const names = site ? [slug(site)].filter(Boolean) : [...new Set([...SITES, ...events.map((e) => e.site)])];
    const timeline = Array.from({ length: BUCKETS }, (_, i) => ({ t: first + i * bucketMs, pv: 0, errors: 0, customEvents: 0, seed: 0 }));
    const bySite = {};
    for (const n of names) bySite[n] = { pv: 0, uv: 0, online: 0, errors: 0, customEvents: 0, vitals: { ttfb: null, fcp: null, lcp: null, cls: null }, status: 'unknown', latencyMs: null, lastSeen: null, topEvents: [], _uv: new Set(), _ev: new Map(), _vit: { ttfb: [], fcp: [], lcp: [], cls: [] } };
    const bucketOf = (ts) => timeline[Math.min(BUCKETS - 1, Math.max(0, Math.floor((ts - first) / bucketMs)))];

    // 1) 种子趋势（可关闭）
    if (state.seed) {
      for (const n of names) {
        const s = bySite[n], ev = SEED_EVENT[n] || 'custom';
        let ssum = 0;
        timeline.forEach((b, i) => {
          const frac = i === BUCKETS - 1 ? Math.min(1, (now - b.t) / bucketMs) : 1;
          const g = seedBucket(n, b.t, bucketMs, frac);
          s.pv += g.pv; s.errors += g.errors; s.customEvents += g.custom; ssum += g.custom;
          b.pv += g.pv; b.errors += g.errors; b.customEvents += g.custom; b.seed += g.pv;
        });
        s.uv = Math.round(s.pv * 0.4);
        if (ssum) s._ev.set(ev, ssum);
        for (const k of Object.keys(SEED_VITALS)) s._vit[k].push(SEED_VITALS[k] * (0.85 + 0.3 * hash01(n + k)));
      }
    }

    // 2) 叠加真实事件
    const recent = [];
    for (const e of events) {
      if (e.ts < since || !bySite[e.site]) continue;
      const s = bySite[e.site];
      s.lastSeen = Math.max(s.lastSeen || 0, e.ts);
      if (e.type === 'pageview') { s.pv++; s._uv.add(e.sid); bucketOf(e.ts).pv++; }
      else if (e.type === 'error') { s.errors++; bucketOf(e.ts).errors++; }
      else if (e.type === 'custom') { s.customEvents++; bucketOf(e.ts).customEvents++; s._ev.set(e.name, (s._ev.get(e.name) || 0) + 1); }
      else if (e.type === 'vitals') for (const k in e.vitals) s._vit[k].push(e.vitals[k]);
      if (e.type !== 'heartbeat' && e.type !== 'probe' && e.type !== 'leave') recent.push(e);
    }
    for (const [key, ts] of sessions) {
      const [st] = key.split('|');
      if (bySite[st] && now - ts <= ONLINE_MS) bySite[st].online++;
    }

    // 3) 收尾：UV、vitals 均值、状态、topEvents
    const totals = { pv: 0, uv: 0, online: 0, errors: 0, customEvents: 0, avgLcpMs: 0 };
    const lcps = [];
    for (const [n, s] of Object.entries(bySite)) {
      s.uv += s._uv.size;
      for (const k of ['ttfb', 'fcp', 'lcp']) { const m = mean(s._vit[k]); s.vitals[k] = m == null ? null : Math.round(m); }
      const c = mean(s._vit.cls); s.vitals.cls = c == null ? null : Math.round(c * 1000) / 1000;
      const p = probes.get(n);
      if (p) { s.latencyMs = p.latencyMs == null ? null : Math.round(p.latencyMs); s.status = !p.ok ? 'down' : p.latencyMs > 1500 ? 'degraded' : 'up'; }
      else if (state.seed || s.lastSeen) { s.status = 'up'; if (state.seed) s.latencyMs = Math.round(60 + 140 * hash01(n + 'lat')); }
      s.topEvents = [...s._ev].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, count]) => ({ name, count }));
      if (s.vitals.lcp != null) lcps.push(s.vitals.lcp);
      totals.pv += s.pv; totals.uv += s.uv; totals.online += s.online; totals.errors += s.errors; totals.customEvents += s.customEvents;
      delete s._uv; delete s._ev; delete s._vit;
    }
    totals.avgLcpMs = Math.round(mean(lcps) || 0);
    const recentEvents = recent.slice(-50).reverse().map((e) => ({ ts: e.ts, type: e.type, site: e.site, name: e.name, message: e.message, path: e.path, sim: e.sim || undefined }));
    const out = { totals, bySite, recentEvents, alerts: [], timeline, seeded: state.seed, generatedAt: now, window: typeof win === 'string' ? win : 'custom' };
    out.alerts = evaluateAlerts([], out);
    return out;
  }

  // 规则：{ id, metric, op('>'|'<'), threshold, severity, site?, minPv? }。无规则时使用 DEFAULT_RULES
  function evaluateAlerts(rules = [], summary) {
    const sum = summary || getSummary();
    const active = rules && rules.length ? rules : state.rules.length ? state.rules : DEFAULT_RULES;
    const since = Date.now() - 5 * 6e4;
    const recentErr = {};
    for (const e of events) if (e.type === 'error' && e.ts >= since) recentErr[e.site] = (recentErr[e.site] || 0) + 1;
    const alerts = [];
    for (const r of active) {
      if (!r || !r.metric) continue;
      for (const [n, s] of Object.entries(sum.bySite)) {
        if (r.site && r.site !== n) continue;
        const v = {
          errorRate: s.pv >= (r.minPv ?? 0) && s.pv ? s.errors / s.pv : null,
          recentErrors: recentErr[n] || 0,
          errors: s.errors, pv: s.pv, online: s.online,
          lcp: s.vitals.lcp, cls: s.vitals.cls, ttfb: s.vitals.ttfb, fcp: s.vitals.fcp,
          latency: s.latencyMs, down: s.status === 'down' ? 1 : 0,
        }[r.metric];
        if (v == null) continue;
        const hit = r.op === '<' ? v < r.threshold : v > r.threshold;
        if (hit) alerts.push({ id: `${r.id || r.metric}:${n}`, rule: r.id || r.metric, severity: r.severity || 'warning', site: n, metric: r.metric, value: Math.round(v * 1000) / 1000, threshold: r.threshold, message: `${n} 的 ${r.metric} = ${Math.round(v * 1000) / 1000} ${r.op === '<' ? '<' : '>'} ${r.threshold}`, ts: Date.now() });
      }
    }
    return alerts;
  }

  // 混沌演练：spike（流量洪峰）、errors（异常风暴）、slow（性能劣化）、chaos（全部叠加 + 一个站点宕机）
  function simulate({ mode = 'spike', count = 25 } = {}) {
    const n = Math.min(500, Math.max(1, Math.floor(Number(count)) || 25));
    const m = ['spike', 'errors', 'slow', 'chaos'].includes(mode) ? mode : 'spike';
    const now = Date.now(), batch = [], sites = new Set();
    const pick = () => SITES[Math.floor(Math.random() * SITES.length)];
    const target = SITES[1 + Math.floor(Math.random() * (SITES.length - 1))];
    for (let i = 0; i < n; i++) {
      const site = m === 'errors' || m === 'slow' ? target : pick();
      const sid = 'sim-' + Math.floor(Math.random() * Math.max(5, n / 2));
      const base = { site, sid, sim: true, ts: now - Math.floor(Math.random() * 3e4), path: '/' };
      sites.add(site);
      if (m === 'spike' || m === 'chaos' || i % 4 === 0) {
        batch.push({ ...base, type: 'pageview', ref: 'https://news.ycombinator.com/' });
        batch.push({ ...base, type: 'custom', name: SEED_EVENT[site] || 'sim_event', payload: { score: Math.floor(Math.random() * 9999) } });
      }
      if (m === 'errors' || m === 'chaos') batch.push({ ...base, type: 'error', message: ['TypeError: x is undefined', 'ReferenceError: foo is not defined', 'Unhandled rejection: 503'][i % 3], stack: 'at sim (演练)' });
      if (m === 'slow' || m === 'chaos') batch.push({ ...base, type: 'vitals', vitals: { ttfb: 900, fcp: 3200, lcp: 5200 + Math.random() * 1500, cls: 0.31 } });
      if (m === 'spike') batch.push({ ...base, type: 'vitals', vitals: { ttfb: 150 + Math.random() * 100, fcp: 1000 + Math.random() * 500, lcp: 1800 + Math.random() * 800, cls: Math.random() * 0.1 } });
    }
    if (m === 'chaos') batch.push({ type: 'probe', site: target, ok: false, status: 503, latencyMs: 3500, sim: true });
    if (m === 'slow') batch.push({ type: 'probe', site: target, ok: true, status: 200, latencyMs: 2400, sim: true });
    const r = ingest(batch);
    return { mode: m, requested: n, generated: r.accepted, sites: [...sites], targetSite: target };
  }

  function reset() { events.length = 0; sessions.clear(); probes.clear(); }
  function setRules(rules) { state.rules = Array.isArray(rules) ? rules : []; }
  return { ingest, ingestProbe, getSummary, simulate, evaluateAlerts, reset, setRules, get size() { return events.length; } };
}

// ---------- 站点拨测 ----------
export const DEFAULT_PROBE_TARGETS = [
  { slug: 'hub', name: '主站 VanCats Nexus', url: 'https://vancats.me' },
  { slug: 'travel', name: '土耳其旅行站', url: 'https://travel.vancats.me' },
  { slug: 'pbz', name: 'PBZ 站点', url: 'https://pbz.vancats.me' },
  { slug: 'arcade', name: '喵星街机厅', url: 'https://arcade.vancats.me' },
  { slug: 'pixel', name: '像素猫宇宙工坊', url: 'https://pixel.vancats.me' },
  { slug: 'synth', name: '喵波音序实验室', url: 'https://synth.vancats.me' },
  { slug: 'oracle', name: '赛博玄学与时空胶囊', url: 'https://oracle.vancats.me' },
  { slug: 'lawn-defense', name: '草坪保卫战', url: 'https://lawn.vancats.me' },
  { slug: 'github', name: 'GitHub 仓库主页', url: 'https://github.com/vancats' },
];
export function localTargets(base = 'http://127.0.0.1:4321') {
  const b = base.replace(/\/$/, '');
  return SITES.map((s) => ({ slug: s, name: `本地 ${s}`, url: s === 'hub' ? b + '/' : `${b}/${s}/`, local: true }));
}
export const DEFAULT_TARGETS_ALL = [...DEFAULT_PROBE_TARGETS, ...localTargets()];

async function probeOne(t, fetchImpl, timeoutMs) {
  const base = { slug: t.slug, name: t.name || t.slug, url: t.url, local: t.local || undefined };
  const t0 = Date.now(), ac = typeof AbortController === 'function' ? new AbortController() : null;
  let timer;
  try {
    const timeout = new Promise((_, rej) => { timer = setTimeout(() => { ac && ac.abort(); rej(new Error('timeout')); }, timeoutMs); });
    const res = await Promise.race([fetchImpl(t.url, { method: 'GET', redirect: 'follow', signal: ac && ac.signal, headers: { 'user-agent': 'VanPulse-Probe/1.0' } }), timeout]);
    try { res.body && res.body.cancel && res.body.cancel().catch(() => {}); } catch { /* 丢弃响应体 */ }
    return { ...base, ok: !!res.ok, status: res.status, latencyMs: Date.now() - t0, checkedAt: Date.now(), ...(res.ok ? {} : { error: `HTTP ${res.status}` }) };
  } catch (err) {
    const msg = err && err.message === 'timeout' ? 'timeout' : clip((err && (err.cause?.code || err.message)) || 'fetch failed', 120);
    return { ...base, ok: false, status: 0, latencyMs: Date.now() - t0, checkedAt: Date.now(), error: msg };
  } finally { clearTimeout(timer); }
}

export async function probeSites(targets = DEFAULT_TARGETS_ALL, fetchImpl = globalThis.fetch, { timeoutMs = 3500 } = {}) {
  const list = (Array.isArray(targets) && targets.length ? targets : DEFAULT_TARGETS_ALL)
    .filter((t) => t && typeof t.url === 'string' && /^https?:\/\//i.test(t.url)).map((t) => ({ ...t, slug: slug(t.slug) || 'site' }));
  if (typeof fetchImpl !== 'function') return list.map((t) => ({ slug: t.slug, name: t.name || t.slug, url: t.url, ok: false, status: 0, latencyMs: 0, checkedAt: Date.now(), error: 'fetch unavailable' }));
  return Promise.all(list.map((t) => probeOne(t, fetchImpl, timeoutMs)));
}
