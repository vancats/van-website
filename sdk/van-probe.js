/*! VanPulse Probe v1 — 零依赖浏览器遥测探针。任何环境下不抛未捕获异常。
 * <script defer src="/sdk/van-probe.js" data-site="arcade" data-endpoint="/api/telemetry"></script>
 * 或手动：VanProbe.init({ site, endpoint })
 */
(function (root) {
  'use strict';
  if (!root || root.VanProbe) return;

  var LS_KEY = 'vancats_telemetry_v1', SID_KEY = 'vancats_sid', CH = 'vancats-telemetry';
  var RING = 400, ONLINE_MS = 60000, BEAT_MS = 15000, FLUSH_MS = 5000, BUCKETS = 30;
  var SITES = ['hub', 'travel', 'pbz', 'arcade', 'pixel', 'synth', 'oracle', 'lawn-defense'];
  var WINDOWS = { '15m': 9e5, '1h': 36e5, '6h': 216e5, '24h': 864e5, '7d': 6048e5 };
  // 与 telemetry-core.mjs 保持一致的种子参数
  var SEED_RATE = { hub: 3, travel: 1.6, pbz: 1, arcade: 2.2, pixel: 1.3, synth: 0.9, oracle: 1.1, 'lawn-defense': 0.7 };
  var SEED_EVENT = { arcade: 'arcade_highscore', pixel: 'pixel_artwork_saved', synth: 'synth_beat_created', oracle: 'oracle_interaction', hub: 'hub_nav' };
  var SEED_VITALS = { ttfb: 180, fcp: 1100, lcp: 1900, cls: 0.03 };

  var cfg = { site: null, endpoint: null, heartbeat: true, network: true };
  var started = false, sid = null, listeners = [], bc = null, seen = {}, seenN = 0;
  var queue = [], failures = 0, mutedUntil = 0, errCount = 0, lastErr = '', lastErrAt = 0;
  var visMs = 0, visSince = 0, vit = {}, vitSent = '', memRing = [];
  var scriptEl = null;
  try { scriptEl = document.currentScript; } catch (e) {}

  function safe(fn, dflt) { return function () { try { return fn.apply(this, arguments); } catch (e) { return typeof dflt === 'function' ? dflt() : dflt; } }; }
  function now() { return Date.now(); }
  function rid() { return now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function clip(s, n) { s = s == null ? '' : String(s); return s.length > n ? s.slice(0, n) : s; }
  function lsGet() { try { return JSON.parse(root.localStorage.getItem(LS_KEY)) || []; } catch (e) { return memRing; } }
  function lsSet(arr) {
    memRing = arr;
    try { root.localStorage.setItem(LS_KEY, JSON.stringify(arr)); }
    catch (e) { try { root.localStorage.setItem(LS_KEY, JSON.stringify(arr.slice(-Math.floor(RING / 4)))); } catch (e2) { /* 存储已满或被禁用：仅保留内存 */ } }
  }
  function getSid() {
    if (sid) return sid;
    try { sid = root.localStorage.getItem(SID_KEY); } catch (e) {}
    if (!sid) { sid = 'v' + rid(); try { root.localStorage.setItem(SID_KEY, sid); } catch (e) {} }
    return sid;
  }
  function detectSite() {
    var h = (root.location && root.location.hostname) || '', p = (root.location && root.location.pathname) || '';
    var sub = h.split('.')[0], seg = p.split('/')[1];
    if (SITES.indexOf(sub) > -1 && h.split('.').length > 2) return sub;
    if (SITES.indexOf(seg) > -1) return seg;
    return 'hub';
  }
  function defaultEndpoint() {
    // 独立静态子域（arcade.vancats.me 等）没有函数，统一上报主站
    try { var h = root.location.hostname; if (/\.vancats\.me$/.test(h) && h !== 'www.vancats.me') return 'https://vancats.me/api/telemetry'; } catch (e) {}
    try { if (scriptEl && scriptEl.src) return new URL('/api/telemetry', scriptEl.src).href; } catch (e) {}
    return '/api/telemetry';
  }

  // ---------- 事件分发 ----------
  function remember(id) { if (seen[id]) return false; seen[id] = 1; if (++seenN > 800) { seen = {}; seenN = 0; } return true; }
  function notify(ev) { for (var i = 0; i < listeners.length; i++) { try { listeners[i](ev); } catch (e) {} } }
  function persist(evs) {
    var arr = lsGet().filter(function (e) {
      // 心跳只保留每个 site+sid 的最新一条，避免挤爆环形缓冲
      return !evs.some(function (n) { return n.type === 'heartbeat' && e.type === 'heartbeat' && e.site === n.site && e.sid === n.sid; });
    });
    arr = arr.concat(evs);
    lsSet(arr.length > RING ? arr.slice(arr.length - RING) : arr);
  }
  function build(type, extra) {
    var ev = { id: rid(), type: type, site: cfg.site || detectSite(), sid: getSid(), ts: now(), path: clip(root.location && root.location.pathname, 200) };
    if (extra) for (var k in extra) if (extra[k] !== undefined) ev[k] = extra[k];
    if (ev.payload) { try { if (JSON.stringify(ev.payload).length > 1000) ev.payload = { truncated: true }; } catch (e) { ev.payload = undefined; } }
    return ev;
  }
  function publish(evs, remote) {
    persist(evs);
    ensureChannel();
    for (var i = 0; i < evs.length; i++) { remember(evs[i].id); }
    try { bc && bc.postMessage(evs); } catch (e) {}
    try { if (root.parent && root.parent !== root) root.parent.postMessage({ __vanpulse: 1, events: evs }, '*'); } catch (e) {}
    for (var j = 0; j < evs.length; j++) notify(evs[j]);
    if (remote !== false && cfg.network) { queue.push.apply(queue, evs); if (queue.length > 200) queue.splice(0, queue.length - 200); }
  }
  function emit(type, extra) { var ev = build(type, extra); publish([ev]); return ev; }

  var pmBound = false;
  function trustedOrigin(o) {
    try { if (o === root.location.origin) return true; var h = new URL(o).hostname; return h === 'localhost' || h === '127.0.0.1' || h === 'vancats.me' || /\.vancats\.me$/.test(h); } catch (e) { return false; }
  }
  function ensureChannel() {
    if (!pmBound && root.addEventListener) {
      pmBound = true;
      // 主站分屏 iframe 预览子域：接收子窗口事件（子窗口已自行上报，这里不再入网络队列）
      try {
        root.addEventListener('message', safe(function (e) {
          var d = e && e.data;
          if (!d || d.__vanpulse !== 1 || !Array.isArray(d.events) || !trustedOrigin(e.origin)) return;
          var fresh = d.events.filter(function (ev) { return ev && typeof ev === 'object' && ev.id && ev.type && remember(ev.id); }).slice(0, 50);
          if (!fresh.length) return;
          persist(fresh);
          for (var i = 0; i < fresh.length; i++) notify(fresh[i]);
        }));
      } catch (e) {}
    }
    if (bc !== null || root.__vpNoBC) return;
    bc = false;
    try {
      if (typeof root.BroadcastChannel === 'function') {
        bc = new root.BroadcastChannel(CH);
        bc.onmessage = safe(function (m) { var d = m.data; (Array.isArray(d) ? d : [d]).forEach(function (e) { if (e && e.id && remember(e.id)) notify(e); }); });
      }
    } catch (e) { bc = false; }
    try {
      root.addEventListener('storage', safe(function (e) {
        if (e.key !== LS_KEY || !e.newValue) return;
        JSON.parse(e.newValue).forEach(function (ev) { if (ev && ev.id && remember(ev.id)) notify(ev); });
      }));
    } catch (e) {}
  }

  // ---------- 网络上报（失败静默，指数退避） ----------
  function flush(final) {
    if (!queue.length || !cfg.network || now() < mutedUntil) return;
    if (root.navigator && root.navigator.onLine === false) return;
    var batch = queue.splice(0, 50), body = JSON.stringify(batch.map(function (e) { var c = {}; for (var k in e) if (k !== 'id') c[k] = e[k]; return c; }));
    var url = cfg.endpoint || defaultEndpoint();
    function fail() { if (++failures >= 3) { mutedUntil = now() + 60000; failures = 0; queue.length = 0; } }
    try {
      // text/plain 避免跨域预检；服务端用 request.json() 解析即可
      if (final && root.navigator && root.navigator.sendBeacon) { if (!root.navigator.sendBeacon(url, new Blob([body], { type: 'text/plain;charset=UTF-8' }))) fail(); return; }
      if (typeof root.fetch !== 'function') return;
      root.fetch(url, { method: 'POST', body: body, keepalive: true, headers: { 'content-type': 'text/plain;charset=UTF-8' } })
        .then(function (r) { if (r && r.ok) failures = 0; else fail(); }, fail);
    } catch (e) { fail(); }
  }

  // ---------- Web Vitals ----------
  function observe(type, cb) {
    try {
      if (!root.PerformanceObserver) return;
      var po = new root.PerformanceObserver(function (l) { try { l.getEntries().forEach(cb); } catch (e) {} });
      po.observe({ type: type, buffered: true });
    } catch (e) {}
  }
  function initVitals() {
    try {
      var nav = root.performance && root.performance.getEntriesByType && root.performance.getEntriesByType('navigation')[0];
      if (nav && nav.responseStart > 0) vit.ttfb = Math.round(nav.responseStart);
    } catch (e) {}
    observe('paint', function (e) { if (e.name === 'first-contentful-paint') vit.fcp = Math.round(e.startTime); });
    observe('largest-contentful-paint', function (e) { vit.lcp = Math.round(e.startTime); });
    // shortcut: CLS 取累计和（非会话窗口最大值），偏保守；需严格对齐 Chrome 时再改
    observe('layout-shift', function (e) { if (!e.hadRecentInput) vit.cls = Math.round(((vit.cls || 0) + e.value) * 1000) / 1000; });
  }
  function reportVitals() {
    var s = JSON.stringify(vit);
    if (s === '{}' || s === vitSent) return;
    vitSent = s;
    var v = {}; for (var k in vit) v[k] = vit[k];
    emit('vitals', { vitals: v });
  }

  // ---------- 生命周期 ----------
  function visibleMs() { return visMs + (visSince ? now() - visSince : 0); }
  function onVis() {
    var vis = !root.document || root.document.visibilityState !== 'hidden';
    if (vis) { if (!visSince) visSince = now(); }
    else { if (visSince) { visMs += now() - visSince; visSince = 0; } reportVitals(); flush(true); }
  }
  var left = false;
  function onLeave() {
    if (left) return; left = true;
    reportVitals();
    emit('leave', { dur: visibleMs() });
    flush(true);
  }
  function onError(e) {
    try {
      var msg = e && (e.message || (e.error && e.error.message)) || 'Script error.';
      reportError(e && e.error ? e.error : msg, { src: clip(e && e.filename, 120), line: e && e.lineno, col: e && e.colno });
    } catch (x) {}
  }
  function onRejection(e) { try { var r = e && e.reason; reportError(r instanceof Error ? r : 'Unhandled rejection: ' + clip(typeof r === 'object' ? safeStr(r) : r, 200), { kind: 'unhandledrejection' }); } catch (x) {} }
  function safeStr(o) { try { return JSON.stringify(o); } catch (e) { return String(o); } }

  // ---------- 公共 API ----------
  function init(opts) {
    opts = opts || {};
    if (opts.site) cfg.site = clip(opts.site, 40).toLowerCase().replace(/[^a-z0-9-]/g, '') || cfg.site;
    if (opts.endpoint) cfg.endpoint = String(opts.endpoint);
    if (opts.heartbeat === false) cfg.heartbeat = false;
    if (opts.network === false) cfg.network = false;
    if (!cfg.site) cfg.site = detectSite();
    if (started) return api;
    started = true;
    ensureChannel();
    var d = root.document;
    visSince = !d || d.visibilityState !== 'hidden' ? now() : 0;
    var ref = ''; try { ref = d.referrer || ''; } catch (e) {}
    emit('pageview', { ref: clip(ref, 200), vw: root.innerWidth, vh: root.innerHeight, payload: { dpr: root.devicePixelRatio || 1, lang: root.navigator && root.navigator.language, title: clip(d && d.title, 80) } });
    initVitals();
    root.addEventListener('load', function () { setTimeout(safe(reportVitals), 4000); });
    root.addEventListener('error', onError);
    root.addEventListener('unhandledrejection', onRejection);
    if (d) d.addEventListener('visibilitychange', safe(onVis));
    root.addEventListener('pagehide', safe(onLeave));
    root.addEventListener('online', safe(function () { flush(); }));
    if (cfg.heartbeat) setInterval(safe(function () { if (!d || d.visibilityState !== 'hidden') emit('heartbeat'); }), BEAT_MS);
    setInterval(safe(function () { flush(); }), FLUSH_MS);
    return api;
  }

  function track(name, payload) {
    if (typeof name !== 'string' || !name) return null;
    return emit('custom', { name: clip(name, 64), payload: payload && typeof payload === 'object' ? payload : undefined });
  }

  function reportError(err, meta) {
    var msg = err && err.message ? err.message : clip(err, 300);
    var key = msg + (err && err.stack ? '' : ''), t = now();
    if (errCount >= 30 || (key === lastErr && t - lastErrAt < 3000)) return null; // 限流 + 去重，防止错误风暴
    errCount++; lastErr = key; lastErrAt = t;
    return emit('error', { message: clip(msg, 300), stack: clip(err && err.stack, 1000), payload: meta && typeof meta === 'object' ? meta : undefined });
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return function () {};
    ensureChannel();
    listeners.push(fn);
    return function () { var i = listeners.indexOf(fn); if (i > -1) listeners.splice(i, 1); };
  }

  // ---------- 本地聚合（与 /api/telemetry 同构） ----------
  function hash01(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
    return ((h >>> 0) % 100000) / 100000;
  }
  function seedBucket(site, start, bucketMs, frac) {
    var hour = new Date(start).getUTCHours();
    var diurnal = 1 + 0.4 * Math.sin(((hour - 8) / 24) * 2 * Math.PI);
    var noise = 0.8 + 0.4 * hash01(site + ':' + start);
    var pv = Math.round((SEED_RATE[site] || 0.5) * diurnal * noise * (bucketMs / 6e4) * frac);
    return { pv: pv, errors: pv && hash01(site + 'e' + start) < 0.12 ? 1 : 0, custom: Math.round(pv * 0.15) };
  }
  function mean(a) { if (!a.length) return null; var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s / a.length; }

  function getLocalSnapshot(opts) {
    opts = opts || {};
    var t = now(), span = typeof opts.window === 'number' && opts.window > 0 ? Math.min(opts.window, WINDOWS['7d']) : WINDOWS[opts.window] || WINDOWS['1h'];
    var bucketMs = span / BUCKETS, since = t - span, first = Math.floor(t / bucketMs) * bucketMs - (BUCKETS - 1) * bucketMs;
    var seedOn = opts.seed !== false, events = lsGet().filter(function (e) { return e && e.ts >= since; });
    var only = opts.site ? String(opts.site).toLowerCase() : null, names = SITES.slice();
    events.forEach(function (e) { if (e.site && names.indexOf(e.site) < 0) names.push(e.site); });
    if (only) names = [only];
    var timeline = [], bySite = {}, i;
    for (i = 0; i < BUCKETS; i++) timeline.push({ t: first + i * bucketMs, pv: 0, errors: 0, customEvents: 0, seed: 0 });
    function bucketOf(ts) { return timeline[Math.min(BUCKETS - 1, Math.max(0, Math.floor((ts - first) / bucketMs)))]; }
    names.forEach(function (n) {
      var s = bySite[n] = { pv: 0, uv: 0, online: 0, errors: 0, customEvents: 0, vitals: { ttfb: null, fcp: null, lcp: null, cls: null }, status: 'unknown', latencyMs: null, lastSeen: null, topEvents: [], _uv: {}, _ev: {}, _vit: { ttfb: [], fcp: [], lcp: [], cls: [] } };
      if (!seedOn) return;
      var ssum = 0;
      timeline.forEach(function (b, k) {
        var g = seedBucket(n, b.t, bucketMs, k === BUCKETS - 1 ? Math.min(1, (t - b.t) / bucketMs) : 1);
        s.pv += g.pv; s.errors += g.errors; s.customEvents += g.custom; ssum += g.custom;
        b.pv += g.pv; b.errors += g.errors; b.customEvents += g.custom; b.seed += g.pv;
      });
      s.uv = Math.round(s.pv * 0.4);
      if (ssum) s._ev[SEED_EVENT[n] || 'custom'] = ssum;
      for (var v in SEED_VITALS) s._vit[v].push(SEED_VITALS[v] * (0.85 + 0.3 * hash01(n + v)));
    });
    var recent = [], beats = {};
    events.forEach(function (e) {
      var s = bySite[e.site]; if (!s) return;
      s.lastSeen = Math.max(s.lastSeen || 0, e.ts);
      if (e.type === 'pageview') { s.pv++; s._uv[e.sid] = 1; bucketOf(e.ts).pv++; }
      else if (e.type === 'error') { s.errors++; bucketOf(e.ts).errors++; }
      else if (e.type === 'custom') { s.customEvents++; bucketOf(e.ts).customEvents++; s._ev[e.name] = (s._ev[e.name] || 0) + 1; }
      else if (e.type === 'vitals' && e.vitals) for (var k in e.vitals) if (s._vit[k]) s._vit[k].push(e.vitals[k]);
      if (e.type === 'leave') delete beats[e.site + '|' + e.sid]; else if (e.type !== 'probe') beats[e.site + '|' + e.sid] = e.ts;
      if (e.type === 'pageview' || e.type === 'error' || e.type === 'custom') recent.push(e);
    });
    for (var key in beats) { var st = key.split('|')[0]; if (bySite[st] && t - beats[key] <= ONLINE_MS) bySite[st].online++; }
    var totals = { pv: 0, uv: 0, online: 0, errors: 0, customEvents: 0, avgLcpMs: 0 }, lcps = [], recentErr = {};
    events.forEach(function (e) { if (e.type === 'error' && e.ts >= t - 3e5) recentErr[e.site] = (recentErr[e.site] || 0) + 1; });
    var alerts = [];
    names.forEach(function (n) {
      var s = bySite[n];
      s.uv += Object.keys(s._uv).length;
      ['ttfb', 'fcp', 'lcp'].forEach(function (k) { var m = mean(s._vit[k]); s.vitals[k] = m == null ? null : Math.round(m); });
      var c = mean(s._vit.cls); s.vitals.cls = c == null ? null : Math.round(c * 1000) / 1000;
      if (seedOn || s.lastSeen) { s.status = 'up'; if (seedOn) s.latencyMs = Math.round(60 + 140 * hash01(n + 'lat')); }
      s.topEvents = Object.keys(s._ev).map(function (k) { return { name: k, count: s._ev[k] }; }).sort(function (a, b) { return b.count - a.count; }).slice(0, 5);
      if (s.vitals.lcp != null) lcps.push(s.vitals.lcp);
      totals.pv += s.pv; totals.uv += s.uv; totals.online += s.online; totals.errors += s.errors; totals.customEvents += s.customEvents;
      var checks = [
        ['error-rate', 'critical', s.pv >= 20 ? s.errors / s.pv : null, 0.05], ['errors-burst', 'critical', recentErr[n] || 0, 10],
        ['lcp-slow', 'warning', s.vitals.lcp, 4000], ['cls-high', 'warning', s.vitals.cls, 0.25]
      ];
      checks.forEach(function (c2) {
        if (c2[2] != null && c2[2] > c2[3]) alerts.push({ id: c2[0] + ':' + n, rule: c2[0], severity: c2[1], site: n, value: Math.round(c2[2] * 1000) / 1000, threshold: c2[3], message: n + ' 的 ' + c2[0] + ' = ' + Math.round(c2[2] * 1000) / 1000 + ' > ' + c2[3], ts: t });
      });
      delete s._uv; delete s._ev; delete s._vit;
    });
    totals.avgLcpMs = Math.round(mean(lcps) || 0);
    return {
      totals: totals, bySite: bySite,
      recentEvents: recent.slice(-50).reverse().map(function (e) { return { ts: e.ts, type: e.type, site: e.site, name: e.name, message: e.message, path: e.path, sim: e.sim || undefined }; }),
      alerts: alerts, timeline: timeline, seeded: seedOn, generatedAt: t, source: 'local'
    };
  }

  // 混沌演练：默认只写本机（本地分屏/多标签页立即可见）；传 remote:true 同时上报后端
  function simulateBurst(opts) {
    opts = opts || {};
    var mode = ['spike', 'errors', 'slow', 'chaos'].indexOf(opts.mode) > -1 ? opts.mode : 'spike';
    var n = Math.min(500, Math.max(1, Math.floor(Number(opts.count)) || 25)), t = now(), batch = [], used = {};
    var target = SITES[1 + Math.floor(Math.random() * (SITES.length - 1))];
    function mk(type, site, extra) {
      var ev = { id: rid(), type: type, site: site, sid: 'sim-' + Math.floor(Math.random() * Math.max(5, n / 2)), ts: t - Math.floor(Math.random() * 3e4), path: '/', sim: true };
      for (var k in extra) ev[k] = extra[k];
      batch.push(ev); used[site] = 1;
    }
    for (var i = 0; i < n; i++) {
      var site = mode === 'errors' || mode === 'slow' ? target : SITES[Math.floor(Math.random() * SITES.length)];
      if (mode === 'spike' || mode === 'chaos' || i % 4 === 0) {
        mk('pageview', site, { ref: 'https://news.ycombinator.com/' });
        mk('custom', site, { name: SEED_EVENT[site] || 'sim_event', payload: { score: Math.floor(Math.random() * 9999) } });
      }
      if (mode === 'errors' || mode === 'chaos') mk('error', site, { message: ['TypeError: x is undefined', 'ReferenceError: foo is not defined', 'Unhandled rejection: 503'][i % 3], stack: 'at sim (演练)' });
      if (mode === 'slow' || mode === 'chaos') mk('vitals', site, { vitals: { ttfb: 900, fcp: 3200, lcp: 5200 + Math.random() * 1500, cls: 0.31 } });
      if (mode === 'spike') mk('vitals', site, { vitals: { ttfb: 150 + Math.random() * 100, fcp: 1000 + Math.random() * 500, lcp: 1800 + Math.random() * 800, cls: Math.random() * 0.1 } });
    }
    publish(batch, opts.remote === true);
    return { mode: mode, generated: batch.length, sites: Object.keys(used), targetSite: target };
  }

  function getEmbedSnippet(siteSlug, domain) {
    var s = clip(siteSlug, 40).toLowerCase().replace(/[^a-z0-9-]/g, '') || 'my-site';
    var d = String(domain || 'https://vancats.me').replace(/\/+$/, '');
    return '<script defer src="' + d + '/sdk/van-probe.js" data-site="' + s + '" data-endpoint="' + d + '/api/telemetry"></script>\n' +
      '<script>window.VanProbe?.track("' + s.replace(/-/g, '_') + '_action", { detail: "demo" });</script>';
  }

  var api = {
    version: 1,
    init: safe(init, function () { return api; }),
    track: safe(track, null),
    reportError: safe(reportError, null),
    getLocalSnapshot: safe(getLocalSnapshot, function () { return { totals: { pv: 0, uv: 0, online: 0, errors: 0, customEvents: 0, avgLcpMs: 0 }, bySite: {}, recentEvents: [], alerts: [], timeline: [] }; }),
    subscribe: safe(subscribe, function () { return function () {}; }),
    simulateBurst: safe(simulateBurst, null),
    getEmbedSnippet: safe(getEmbedSnippet, '')
  };
  root.VanProbe = api;

  // 自动初始化：脚本标签带 data-site 或 data-endpoint，或未带任何属性（仍按路径推断站点）
  try {
    var ds = scriptEl && scriptEl.dataset ? scriptEl.dataset : {};
    if (!ds.manual) init({ site: ds.site, endpoint: ds.endpoint });
  } catch (e) {}
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : null);
