// VanPulse 自测：node sdk/test-telemetry.mjs（0 错误通过）
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createTelemetryStore, probeSites, normalizeEvent, SITES, DEFAULT_PROBE_TARGETS, localTargets } from './telemetry-core.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
const t = async (name, fn) => { await fn(); passed++; console.log('  ✓', name); };
const SNAP_KEYS = ['totals', 'bySite', 'recentEvents', 'alerts', 'timeline'];
const TOTAL_KEYS = ['pv', 'uv', 'online', 'errors', 'customEvents', 'avgLcpMs'];
const SITE_KEYS = ['pv', 'uv', 'online', 'errors', 'customEvents', 'vitals', 'status', 'latencyMs', 'lastSeen', 'topEvents'];
const checkShape = (s) => {
  for (const k of SNAP_KEYS) assert.ok(k in s, 'missing ' + k);
  for (const k of TOTAL_KEYS) assert.equal(typeof s.totals[k], 'number', 'totals.' + k);
  for (const site of SITES) for (const k of SITE_KEYS) assert.ok(k in s.bySite[site], `bySite.${site}.${k}`);
  assert.deepEqual(Object.keys(s.bySite.hub.vitals).sort(), ['cls', 'fcp', 'lcp', 'ttfb']);
  assert.equal(s.timeline.length, 30);
};

console.log('telemetry-core.mjs');
await t('默认零种子：无访问时为真实 0，无伪造数据', () => {
  const st = createTelemetryStore();
  const s = st.getSummary();
  checkShape(s);
  assert.equal(s.seeded, false);
  assert.deepEqual(s.totals, { pv: 0, uv: 0, online: 0, errors: 0, customEvents: 0, avgLcpMs: 0 });
  assert.ok(Object.values(s.bySite).every((x) => x.pv === 0 && x.status === 'unknown' && x.latencyMs === null));
});

await t('ingest：单条/批量/非法/过量', () => {
  const st = createTelemetryStore(false);
  assert.deepEqual(st.ingest({ type: 'pageview', site: 'arcade', sid: 'a' }), { accepted: 1, rejected: 0 });
  assert.deepEqual(st.ingest([{ type: 'pageview', site: 'pixel', sid: 'b' }, { type: 'nope', site: 'x' }, null, 'str', { type: 'custom', site: 'pixel' }]), { accepted: 1, rejected: 4 });
  assert.equal(st.ingest(Array.from({ length: 300 }, () => ({ type: 'pageview', site: 'hub', sid: 'z' }))).accepted, 200);
  assert.equal(normalizeEvent({ type: 'pageview', site: '<script>' }).site, 'script', '站点代号被清洗');
  assert.equal(normalizeEvent({ type: 'custom', site: 'hub', name: 'x'.repeat(500) }).name.length, 64);
  assert.equal(normalizeEvent({ type: 'vitals', site: 'hub', vitals: { lcp: 'abc' } }), null);
});

await t('聚合：PV/UV/在线/错误/自定义事件/Vitals', () => {
  const st = createTelemetryStore(false);
  st.ingest([
    { type: 'pageview', site: 'arcade', sid: 'a' }, { type: 'pageview', site: 'arcade', sid: 'a' }, { type: 'pageview', site: 'arcade', sid: 'b' },
    { type: 'heartbeat', site: 'arcade', sid: 'a' },
    { type: 'custom', site: 'arcade', sid: 'a', name: 'arcade_highscore', payload: { score: 9 } },
    { type: 'custom', site: 'arcade', sid: 'b', name: 'arcade_highscore' }, { type: 'custom', site: 'arcade', sid: 'b', name: 'other' },
    { type: 'error', site: 'arcade', sid: 'a', message: 'boom' },
    { type: 'vitals', site: 'arcade', sid: 'a', vitals: { ttfb: 100, fcp: 1000, lcp: 2000, cls: 0.1 } },
    { type: 'vitals', site: 'arcade', sid: 'b', vitals: { ttfb: 300, fcp: 2000, lcp: 4000, cls: 0.3 } },
    { type: 'pageview', site: 'pixel', sid: 'c' }, { type: 'leave', site: 'pixel', sid: 'c' },
  ]);
  const s = st.getSummary();
  checkShape(s);
  const a = s.bySite.arcade;
  assert.equal(a.pv, 3); assert.equal(a.uv, 2); assert.equal(a.online, 2); assert.equal(a.errors, 1); assert.equal(a.customEvents, 3);
  assert.deepEqual(a.vitals, { ttfb: 200, fcp: 1500, lcp: 3000, cls: 0.2 });
  assert.deepEqual(a.topEvents[0], { name: 'arcade_highscore', count: 2 });
  assert.equal(s.bySite.pixel.online, 0, 'leave 后不在线');
  assert.equal(s.totals.pv, 4); assert.equal(s.totals.errors, 1); assert.equal(s.totals.avgLcpMs, 3000);
  assert.equal(s.recentEvents[0].site, 'pixel'); assert.ok(s.recentEvents.length <= 50);
  assert.equal(s.seeded, false); assert.equal(s.bySite.hub.pv, 0);
  assert.equal(st.getSummary({ site: 'arcade' }).totals.pv, 3, 'site 过滤');
  assert.equal(Object.keys(st.getSummary({ site: 'arcade' }).bySite).length, 1);
});

await t('种子趋势：带标记、确定性、叠加真实数据', () => {
  const st = createTelemetryStore(true);
  const s1 = st.getSummary(), s2 = st.getSummary();
  checkShape(s1);
  assert.equal(s1.seeded, true); assert.ok(s1.totals.pv > 50, '种子应提供基础流量');
  assert.ok(s1.timeline.every((b) => b.seed === b.pv), '无真实数据时 timeline 全为种子');
  assert.equal(s1.timeline[0].t, s2.timeline[0].t);
  assert.equal(s1.timeline[0].pv, s2.timeline[0].pv, '种子确定性');
  const before = s1.bySite.synth.pv;
  st.ingest({ type: 'pageview', site: 'synth', sid: 'real' });
  const s3 = st.getSummary();
  assert.equal(s3.bySite.synth.pv, before + 1);
  assert.ok(s3.timeline.some((b) => b.pv > b.seed), '真实 PV 叠加在种子之上');
  for (const w of ['15m', '1h', '6h', '24h', '7d']) checkShape(st.getSummary({ window: w }));
  assert.ok(st.getSummary({ window: '7d' }).totals.pv > st.getSummary({ window: '15m' }).totals.pv);
});

await t('告警：错误风暴 / 慢 LCP / CLS / 自定义规则 / 宕机', () => {
  const st = createTelemetryStore(false);
  assert.equal(st.getSummary().alerts.length, 0);
  st.ingest(Array.from({ length: 12 }, (_, i) => ({ type: 'error', site: 'pbz', sid: 's' + i, message: 'x' })));
  st.ingest({ type: 'vitals', site: 'pbz', sid: 'a', vitals: { lcp: 5000, cls: 0.4 } });
  const al = st.getSummary().alerts;
  assert.ok(al.some((a) => a.rule === 'errors-burst' && a.site === 'pbz' && a.severity === 'critical'));
  assert.ok(al.some((a) => a.rule === 'lcp-slow')); assert.ok(al.some((a) => a.rule === 'cls-high'));
  assert.equal(st.evaluateAlerts([{ id: 'strict', metric: 'errors', op: '>', threshold: 100 }]).length, 0);
  const custom = st.evaluateAlerts([{ id: 'c1', metric: 'errors', op: '>', threshold: 5, site: 'pbz', severity: 'warning' }]);
  assert.equal(custom.length, 1); assert.equal(custom[0].rule, 'c1'); assert.equal(custom[0].value, 12);
  st.ingest({ type: 'probe', site: 'travel', ok: false, status: 503, latencyMs: 3000 });
  const s = st.getSummary();
  assert.equal(s.bySite.travel.status, 'down'); assert.ok(s.alerts.some((a) => a.rule === 'site-down' && a.site === 'travel'));
  st.ingest({ type: 'probe', site: 'travel', ok: true, status: 200, latencyMs: 2000 });
  const s2 = st.getSummary();
  assert.equal(s2.bySite.travel.status, 'degraded'); assert.ok(s2.alerts.some((a) => a.rule === 'latency-high'));
  assert.ok(!s2.alerts.some((a) => a.rule === 'site-down'));
  const low = st.evaluateAlerts([{ id: 'low-online', metric: 'online', op: '<', threshold: 1, site: 'hub' }]);
  assert.equal(low.length, 1, '< 运算符');
});

await t('混沌模拟：spike / errors / slow / chaos', () => {
  for (const mode of ['spike', 'errors', 'slow', 'chaos']) {
    const st = createTelemetryStore(false);
    const r = st.simulate({ mode, count: 40 });
    assert.equal(r.mode, mode); assert.ok(r.generated >= 10, mode); assert.ok(r.sites.length >= 1);
    const s = st.getSummary(); checkShape(s);
    assert.ok(s.recentEvents.some((e) => e.sim), mode);
    if (mode === 'spike') { assert.ok(s.totals.pv >= 40); assert.ok(s.totals.customEvents >= 40); assert.ok(s.bySite.hub.pv + s.bySite.arcade.pv > 0 || s.totals.pv > 0); }
    if (mode === 'errors') assert.ok(s.alerts.some((a) => a.severity === 'critical'), '异常风暴应触发告警');
    if (mode === 'slow') assert.ok(s.alerts.some((a) => a.rule === 'lcp-slow'));
    if (mode === 'chaos') { assert.ok(s.alerts.length >= 2); assert.ok(Object.values(s.bySite).some((x) => x.status === 'down')); }
  }
  const st = createTelemetryStore(false);
  assert.equal(st.simulate({ mode: 'bogus', count: 99999 }).mode, 'spike');
  assert.ok(st.simulate().generated > 0, '默认参数可用');
  assert.ok(st.getSummary().totals.pv <= 500 + 25, 'count 上限 500');
});

await t('probeSites：成功 / HTTP 错误 / 抛错 / 超时 / 并发 / 非法目标', async () => {
  const fake = async (url, { signal } = {}) => {
    if (url.includes('ok')) return { ok: true, status: 200, body: null };
    if (url.includes('bad')) return { ok: false, status: 502, body: null };
    if (url.includes('boom')) throw new Error('ECONNREFUSED');
    return new Promise((res, rej) => signal?.addEventListener('abort', () => rej(new Error('aborted')))); // 挂起直到被中止
  };
  const started = Date.now();
  const r = await probeSites([
    { slug: 'a', name: 'A', url: 'https://ok.test' }, { slug: 'b', url: 'https://bad.test' },
    { slug: 'c', url: 'https://boom.test' }, { slug: 'd', url: 'https://hang.test' }, { slug: 'e', url: 'ftp://nope' }, null,
  ], fake, { timeoutMs: 150 });
  assert.equal(r.length, 4, '非法目标被过滤');
  assert.deepEqual([r[0].ok, r[0].status], [true, 200]); assert.equal(r[0].error, undefined);
  assert.deepEqual([r[1].ok, r[1].status, r[1].error], [false, 502, 'HTTP 502']);
  assert.equal(r[2].ok, false); assert.match(r[2].error, /ECONNREFUSED/);
  assert.equal(r[3].error, 'timeout'); assert.ok(r[3].latencyMs >= 140);
  assert.ok(Date.now() - started < 1500, '并发而非串行');
  for (const x of r) for (const k of ['slug', 'name', 'url', 'ok', 'status', 'latencyMs', 'checkedAt']) assert.ok(k in x, k);
  // 完全忽略 signal 的 fetch 也必须超时返回
  const r2 = await probeSites([{ slug: 'h', url: 'https://x.test' }], () => new Promise(() => {}), { timeoutMs: 80 });
  assert.equal(r2[0].error, 'timeout');
  assert.equal((await probeSites([{ slug: 'z', url: 'https://x.test' }], null))[0].error, 'fetch unavailable');
  // 默认清单
  const slugs = DEFAULT_PROBE_TARGETS.map((x) => x.slug);
  assert.ok(DEFAULT_PROBE_TARGETS.some((x) => x.url === 'https://travel.vancats.me') && DEFAULT_PROBE_TARGETS.some((x) => x.url === 'https://pbz.vancats.me'));
  assert.ok(slugs.includes('github') && localTargets().length === SITES.length);
  const dr = await probeSites(undefined, async () => ({ ok: true, status: 200 }));
  assert.equal(dr.length, DEFAULT_PROBE_TARGETS.length + SITES.length); assert.ok(dr.every((x) => x.ok));
  // 拨测结果写回存储：本地失败不计宕机
  const st = createTelemetryStore(false);
  st.ingestProbe([{ slug: 'arcade', ok: false, status: 0, latencyMs: 5, local: true, checkedAt: Date.now() }, { slug: 'pbz', ok: true, status: 200, latencyMs: 90, checkedAt: Date.now() }]);
  const s = st.getSummary();
  assert.equal(s.bySite.arcade.status, 'unknown'); assert.equal(s.bySite.pbz.status, 'up'); assert.equal(s.bySite.pbz.latencyMs, 90);
});

console.log('van-probe.js');
const src = fs.readFileSync(path.join(dir, 'van-probe.js'), 'utf8');
await t('语法有效且体积精简', () => {
  new vm.Script(src, { filename: 'van-probe.js' });
  assert.ok(src.length < 30000, '体积 ' + src.length);
});

const shared = new Map(); // 两个「标签页」共享的 localStorage
const makeTab = (opts = {}) => {
  const handlers = {}, fetches = [], beacons = [];
  const ls = opts.brokenLS
    ? { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } }
    : { getItem: (k) => (shared.has(k) ? shared.get(k) : null), setItem: (k, v) => shared.set(k, String(v)) };
  const sb = {
    console, Math, JSON, Date, URL, Blob, Promise, Error, Object, Array, String, Number, Set, Map, setTimeout: () => 0, setInterval: () => 0,
    BroadcastChannel: opts.noBC ? undefined : BroadcastChannel,
    localStorage: ls, innerWidth: 1280, innerHeight: 720, devicePixelRatio: 2,
    location: { hostname: 'localhost', pathname: '/arcade/' },
    navigator: { language: 'zh-CN', onLine: true, sendBeacon: (u, b) => (beacons.push([u, b]), true) },
    document: { currentScript: opts.script === undefined ? { src: 'https://vancats.me/sdk/van-probe.js', dataset: { site: 'arcade' } } : opts.script, referrer: 'https://google.com/', visibilityState: 'visible', title: 'T', addEventListener(e, h) { (handlers['d:' + e] ||= []).push(h); } },
    fetch: opts.fetch || (async (u, o) => { fetches.push([u, o]); return { ok: true, status: 204 }; }),
    addEventListener(e, h) { (handlers[e] ||= []).push(h); },
  };
  sb.window = sb;
  vm.createContext(sb);
  vm.runInContext(src, sb);
  return { sb, handlers, fetches, beacons, P: sb.VanProbe };
};

await t('自动初始化 + PV + track + 本地快照同构', () => {
  shared.clear();
  const { P } = makeTab();
  assert.ok(P, 'window.VanProbe');
  for (const m of ['init', 'track', 'reportError', 'getLocalSnapshot', 'subscribe', 'simulateBurst', 'getEmbedSnippet']) assert.equal(typeof P[m], 'function', m);
  P.track('arcade_highscore', { game: 'runner', score: 1200 });
  P.reportError(new Error('boom'), { where: 'test' });
  const s = P.getLocalSnapshot({ window: '15m' });
  checkShape(s);
  assert.equal(s.seeded, false, '默认零种子，无伪造流量');
  assert.equal(s.bySite.arcade.pv, 1);
  assert.equal(s.bySite.arcade.uv, 1);
  assert.equal(s.bySite.arcade.online, 1);
  assert.equal(s.bySite.hub.pv, 0, '未访问站点保持诚实的 0');
  assert.ok(s.bySite.arcade.topEvents.some((e) => e.name === 'arcade_highscore'));
  assert.ok(s.recentEvents.some((e) => e.type === 'error' && e.message === 'boom'));
  const stored = JSON.parse(shared.get('vancats_telemetry_v1'));
  assert.ok(stored.some((e) => e.type === 'pageview' && e.vw === 1280 && e.ref === 'https://google.com/'));
});

await t('全局 error / unhandledrejection 捕获与限流', () => {
  shared.clear();
  const { P, handlers } = makeTab();
  handlers.error[0]({ message: 'Uncaught X', error: new Error('X'), filename: 'a.js', lineno: 3 });
  handlers.unhandledrejection[0]({ reason: new Error('rej') });
  handlers.unhandledrejection[0]({ reason: { code: 5 } });
  for (let i = 0; i < 100; i++) P.reportError('flood ' + i);
  const errs = P.getLocalSnapshot({ seed: false }).recentEvents.filter((e) => e.type === 'error');
  assert.ok(errs.some((e) => e.message === 'X') && errs.some((e) => e.message === 'rej') && errs.some((e) => /Unhandled rejection/.test(e.message)));
  assert.ok(errs.length <= 30, '错误限流');
});

await t('订阅：本页 + 跨标签页 BroadcastChannel（含取消订阅）', async () => {
  shared.clear();
  const A = makeTab(), B = makeTab();
  const gotA = [], gotB = [];
  const offB = B.P.subscribe((e) => gotB.push(e)); A.P.subscribe((e) => gotA.push(e));
  A.P.track('synth_beat_created', { bpm: 120 });
  assert.equal(gotA.length, 1, '本页同步通知');
  await sleep(60);
  assert.ok(gotB.some((e) => e.name === 'synth_beat_created'), '另一标签页毫秒级收到');
  assert.equal(gotB.filter((e) => e.name === 'synth_beat_created').length, 1, '去重');
  offB(); const n = gotB.length; A.P.track('x'); await sleep(40);
  assert.equal(gotB.length, n, '取消订阅后不再收到');
  assert.equal(typeof A.P.subscribe(null), 'function');
  // storage 通道（无 BroadcastChannel 的环境）
  const C = makeTab({ noBC: true }), got = [];
  C.P.subscribe((e) => got.push(e));
  C.handlers.storage[0]({ key: 'vancats_telemetry_v1', newValue: JSON.stringify([{ id: 'zz1', type: 'custom', site: 'pixel', name: 'pixel_artwork_saved', sid: 'q', ts: Date.now() }]) });
  assert.equal(got[0]?.name, 'pixel_artwork_saved');
});

await t('simulateBurst：跨 8 个子站 + 异常告警', () => {
  shared.clear();
  const { P, fetches } = makeTab();
  const r = P.simulateBurst({ mode: 'chaos', count: 60 });
  assert.equal(r.mode, 'chaos'); assert.ok(r.generated > 100);
  const s = P.getLocalSnapshot({ seed: false });
  checkShape(s);
  assert.ok(Object.values(s.bySite).filter((x) => x.pv > 0).length >= 5, '覆盖多数子站');
  assert.ok(s.alerts.length >= 1 && s.totals.errors >= 20);
  assert.ok(s.recentEvents.some((e) => e.sim));
  assert.equal(P.simulateBurst().mode, 'spike'); assert.equal(P.simulateBurst({ mode: '??', count: -5 }).mode, 'spike');
  assert.ok(JSON.parse(shared.get('vancats_telemetry_v1')).length <= 400, '环形缓冲限流');
  for (let i = 0; i < 5; i++) P.simulateBurst({ mode: 'spike', count: 500 });
  assert.ok(JSON.parse(shared.get('vancats_telemetry_v1')).length <= 400);
});

await t('网络上报：fetch / sendBeacon / 失败静默 / 退避', async () => {
  shared.clear();
  const A = makeTab({ script: { src: 'https://vancats.me/sdk/van-probe.js', dataset: { site: 'arcade', endpoint: '/api/telemetry' } } });
  A.handlers.pagehide[0]();
  assert.equal(A.beacons.length, 1); assert.equal(A.beacons[0][0], '/api/telemetry');
  const body = JSON.parse(await A.beacons[0][1].text());
  assert.ok(Array.isArray(body) && body[0].type === 'pageview' && body.some((e) => e.type === 'leave') && !('id' in body[0]));
  const core = createTelemetryStore(false);
  assert.ok(core.ingest(body).accepted >= 2, '探针载荷可直接被 core 接收');
  // 默认端点取自脚本来源
  const B = makeTab({ script: { src: 'https://vancats.me/sdk/van-probe.js', dataset: { site: 'hub' } }, fetch: () => Promise.reject(new Error('offline')) });
  B.P.track('a'); B.handlers.pagehide[0]();
  assert.equal(B.beacons[0][0], 'https://vancats.me/api/telemetry');
  // sendBeacon 缺失 → fetch；fetch 抛错 → 静默
  const C = makeTab({ fetch: () => { throw new Error('sync boom'); } }); C.sb.navigator.sendBeacon = undefined;
  C.P.track('b'); C.handlers.pagehide[0]();
});

await t('极端环境：localStorage 被禁 / 无 BroadcastChannel / 无 script 标签 / 手动 init', () => {
  shared.clear();
  const A = makeTab({ brokenLS: true, noBC: true, script: null });
  assert.ok(A.P.track('x')); checkShape(A.P.getLocalSnapshot());
  assert.doesNotThrow(() => { A.P.reportError(null); A.P.reportError({ weird: 1 }); A.P.track(); A.P.track(123); A.P.subscribe(() => { throw new Error('listener'); }); A.P.track('y'); });
  const M = makeTab({ script: { src: '', dataset: { manual: '1' } } });
  assert.equal(M.P.getLocalSnapshot({ seed: false }).totals.pv, 0, 'data-manual 时不自动 PV');
  M.P.init({ site: 'oracle', endpoint: '/e' }); M.P.init({ site: 'oracle' });
  const s = M.P.getLocalSnapshot({ seed: false });
  assert.equal(s.bySite.oracle.pv, 1, '重复 init 不重复统计');
  assert.equal(makeTab({ script: null }).P.getLocalSnapshot().bySite.arcade.pv >= 0, true);
  assert.equal(M.P.getLocalSnapshot({ site: 'oracle' }).bySite.oracle !== undefined, true);
});

await t('getEmbedSnippet', () => {
  const { P } = makeTab();
  const s = P.getEmbedSnippet('lawn-defense');
  assert.match(s, /^<script defer src="https:\/\/vancats\.me\/sdk\/van-probe\.js" data-site="lawn-defense" data-endpoint="https:\/\/vancats\.me\/api\/telemetry"><\/script>/);
  assert.match(s, /VanProbe\?\.track\("lawn_defense_action"/);
  assert.match(P.getEmbedSnippet('A b<c>', 'https://x.io/'), /data-site="abc" data-endpoint="https:\/\/x\.io\/api\/telemetry"/);
  assert.match(P.getEmbedSnippet(), /data-site="my-site"/);
});

console.log(`\n全部通过：${passed} 组用例，0 失败`);
process.exit(0); // BroadcastChannel 句柄会让进程挂起
