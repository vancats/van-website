// VanBot / 统一 API 自测：node van-website/hub/bot/test-bot.mjs
import assert from 'node:assert/strict';
import { startServer, resolveStatic } from '../server.mjs';
import { detectIntent } from './intent-engine.mjs';
import { createApiHandler, escapeHtml } from './api-handler.mjs';

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log(`  ✓ ${name}`); } catch (e) { console.error(`  ✗ ${name}\n    ${e.stack || e}`); process.exitCode = 1; } };

// 离线测试时不访问外网：远程拨测/GitHub 走注入的假 fetch
const realFetch = globalThis.fetch;
const fakeFetch = (input, init) => {
  const u = String(input?.url || input);
  if (u.includes('api.github.com')) return Promise.resolve(new Response('rate limited', { status: 403 }));
  if (/^https:\/\//.test(u)) return Promise.resolve(new Response('ok', { status: 200 }));
  return realFetch(input, init);
};

console.log('\n🧪 意图引擎');
const cases = [
  ['帮我巡检所有网站延迟', 'probe_sites'],
  ['分屏打开街机厅', 'open_subsite', { slug: 'arcade', mode: 'split' }],
  ['分屏看看土耳其旅行站', 'open_subsite', { slug: 'travel' }],
  ['打开像素画工坊', 'open_subsite', { slug: 'pixel' }],
  ['写一篇开发笔记', 'create_garden_note'],
  ['毒舌点评我的网站数据', 'roast_my_stack'],
  ['看看全站流量数据和 LCP', 'analyze_telemetry'],
  ['最近有什么报错吗', 'diagnose_errors'],
  ['来一次流量洪峰演练', 'trigger_chaos_drill'],
  ['开一个 45 分钟番茄钟', 'manage_todo_focus', { kind: 'focus', minutes: 45 }],
  ['加个待办：修复 LCP', 'manage_todo_focus', { kind: 'todo' }],
  ['延迟超过 1200ms 就告警', 'configure_alert', { metric: 'latency', threshold: 1200 }],
  ['切换到霓虹主题', 'switch_theme', { theme: 'neon' }],
  ['安装 QuickBar', 'get_app_install', { app: 'quickbar' }],
  ['看看我的 GitHub 仓库', 'github_repos'],
  ['/probe', 'probe_sites'], ['/stats', 'analyze_telemetry'], ['/errors', 'diagnose_errors'],
  ['/open synth', 'open_subsite', { slug: 'synth' }], ['/simulate', 'trigger_chaos_drill'],
  ['/note 部署复盘', 'create_garden_note', { title: '部署复盘' }], ['/todo 买猫粮', 'manage_todo_focus', { kind: 'todo', text: '买猫粮' }],
  ['/focus 10', 'manage_todo_focus', { minutes: 10 }], ['/shortlink arcade', 'create_shortlink', { slug: 'arcade', target: '/arcade/' }],
  ['/theme light', 'switch_theme', { theme: 'light' }], ['/roast', 'roast_my_stack'], ['/github', 'github_repos'], ['/help', 'help'],
  ['/topology', 'open_hub_view', { view: 'topology' }], ['/digest', 'open_hub_view', { view: 'digest' }],
  ['/vault', 'open_hub_view', { view: 'vault' }], ['/poster', 'open_hub_view', { view: 'poster' }],
  ['/rss', 'open_hub_view', { view: 'rss' }], ['/nomad', 'open_hub_view', { view: 'nomad' }],
  ['看看伊斯坦布尔时间和里拉汇率', 'open_hub_view', { view: 'nomad' }],
  ['/audit arcade', 'audit_site', { target: 'arcade' }]
];
for (const [text, tool, args] of cases) {
  await test(`「${text}」→ ${tool}`, () => {
    const r = detectIntent(text);
    assert.equal(r.tool, tool);
    if (args) for (const [k, v] of Object.entries(args)) assert.equal(r.args[k], v, `${k}`);
  });
}
await test('无意义输入不触发动作', () => assert.equal(detectIntent('今天天气不错').tool, null));

console.log('\n🛡️ 静态路由与安全');
await test('路径穿越被拦截', () => {
  assert.equal(resolveStatic('/../../etc/passwd'), null);
  assert.equal(resolveStatic('/sdk/..%2f..%2fserver.mjs'), null);
  assert.equal(resolveStatic('/travel/%2e%2e/%2e%2e/package.json'), null);
  assert.equal(resolveStatic('/server.mjs'), null);
  assert.ok(resolveStatic('/lawn-defense/index.html')?.file.endsWith('lawn-defense/index.html'));
});
await test('escapeHtml 转义', () => assert.equal(escapeHtml('<img src=x onerror="a">'), '&lt;img src=x onerror=&quot;a&quot;&gt;'));

console.log('\n🌐 HTTP 集成（server.mjs 随机端口）');
globalThis.fetch = fakeFetch;
const srv = await startServer({ port: 0, quiet: true });
const base = `http://127.0.0.1:${srv.port}`;
const get = (p) => realFetch(base + p);
const post = (p, body) => realFetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const chat = async (message, persona = 'vanbot') => { const r = await post('/api/chat', { message, persona }); assert.equal(r.status, 200); return r.json(); };

try {
  await test('GET /api/health', async () => { const r = await get('/api/health'); assert.equal(r.status, 200); const j = await r.json(); assert.equal(j.ok, true); assert.ok(['sdk', 'fallback'].includes(j.telemetryCore)); });
  await test('GET /api/telemetry 结构', async () => { const j = await (await get('/api/telemetry')).json(); for (const k of ['pv', 'uv', 'online', 'errors']) assert.equal(typeof j.totals[k], 'number'); assert.equal(typeof j.bySite, 'object'); assert.ok(Array.isArray(j.alerts)); });
  await test('POST /api/telemetry 写入后 PV 增加', async () => {
    const before = (await (await get('/api/telemetry')).json()).totals.pv;
    const r = await post('/api/telemetry', [{ type: 'pageview', site: 'arcade', sessionId: 'test-s1', url: '/arcade/', ts: Date.now() }, { type: 'pageview', site: 'arcade', sessionId: 'test-s2', url: '/arcade/', ts: Date.now() }]);
    assert.ok(r.status >= 200 && r.status < 300);
    const after = (await (await get('/api/telemetry')).json()).totals.pv;
    assert.ok(after >= before + 2, `${before} -> ${after}`);
  });
  await test('POST /api/telemetry 非法 JSON 返回 400', async () => { const r = await realFetch(base + '/api/telemetry', { method: 'POST', body: '{bad' }); assert.equal(r.status, 400); });
  await test('POST /api/telemetry/simulate', async () => { const r = await post('/api/telemetry/simulate', { mode: 'spike', count: 30 }); assert.equal(r.status, 200); const j = await r.json(); assert.equal(j.ok, true); assert.ok(j.summary.totals.pv > 0); });
  await test('GET /api/probe 返回延迟', async () => { const j = await (await get('/api/probe')).json(); assert.ok(j.results.length >= 8); const hub = j.results.find((x) => x.slug === 'hub'); assert.ok(hub); assert.equal(typeof hub.latencyMs, 'number'); });
  await test('GET /api/github 限流时返回快照而非 500', async () => { const r = await get('/api/github'); assert.equal(r.status, 200); const j = await r.json(); assert.equal(j.source, 'snapshot'); assert.ok(j.repos.some((x) => x.name === 'van-quick-bar')); });
  await test('/api/chat「帮我巡检所有网站延迟」', async () => { const j = await chat('帮我巡检所有网站延迟'); assert.equal(j.mode, 'local'); assert.equal(j.actions[0].tool, 'probe_sites'); assert.ok(j.actions[0].result.results.length > 0); assert.ok(j.metricsSnapshot.totals); });
  await test('/api/chat「分屏打开街机厅」', async () => { const j = await chat('分屏打开街机厅'); assert.deepEqual([j.actions[0].tool, j.actions[0].args.slug, j.actions[0].args.mode], ['open_subsite', 'arcade', 'split']); assert.match(j.reply, /喵星街机厅/); });
  await test('/api/chat「写一篇开发笔记」', async () => { const j = await chat('写一篇开发笔记', 'architect'); assert.equal(j.actions[0].tool, 'create_garden_note'); assert.match(j.actions[0].args.title, /开发笔记/); });
  await test('/api/chat「毒舌点评我的网站数据」', async () => { const j = await chat('毒舌点评我的网站数据'); assert.equal(j.actions[0].tool, 'roast_my_stack'); assert.match(j.reply, /PV/); });
  await test('/api/chat 猫娘人格 + 混沌演练', async () => { const j = await chat('来一次流量洪峰演练', 'neko'); assert.equal(j.actions[0].tool, 'trigger_chaos_drill'); assert.ok(j.actions[0].result.after.pv > j.actions[0].result.before.pv); assert.match(j.reply, /喵|本喵/); });
  await test('/api/chat 空消息 400', async () => { const r = await post('/api/chat', { message: '' }); assert.equal(r.status, 400); });
  await test('/api/guestbook XSS 过滤', async () => {
    const r = await post('/api/guestbook', { name: '<b>hacker</b>', message: '<script>alert(1)</script>你好' });
    assert.equal(r.status, 201);
    const { entry } = await r.json();
    assert.ok(!entry.message.includes('<script>') && entry.message.includes('&lt;script&gt;'));
    assert.ok(!entry.name.includes('<b>'));
    const list = await (await get('/api/guestbook')).json();
    assert.equal(list.entries[0].id, entry.id);
  });
  await test('/api/guestbook 长度校验', async () => {
    assert.equal((await post('/api/guestbook', { name: 'a', message: '' })).status, 400);
    assert.equal((await post('/api/guestbook', { name: 'a', message: 'x'.repeat(281) })).status, 400);
    assert.equal((await post('/api/guestbook', { name: 'n'.repeat(25), message: 'hi' })).status, 400);
  });
  await test('未知接口 404', async () => assert.equal((await get('/api/nope')).status, 404));
  await test('订阅源 /feed.xml 与 /feed.json（含 /api/* 路径）返回 200 有效内容', async () => {
    for (const p of ['/feed.xml', '/api/feed.xml']) {
      const r = await get(p); assert.equal(r.status, 200);
      assert.match(r.headers.get('content-type'), /rss\+xml/);
      const xml = await r.text(); assert.match(xml, /<rss version="2\.0"/); assert.match(xml, /<item>/);
    }
    for (const p of ['/feed.json', '/api/feed.json']) {
      const r = await get(p); assert.equal(r.status, 200);
      assert.match(r.headers.get('content-type'), /feed\+json|json/);
      const jf = await r.json(); assert.equal(jf.version, 'https://jsonfeed.org/version/1.1'); assert.ok(jf.items.length >= 10);
    }
  });
  await test('GET /api/audit 现场安全头与 SEO 体检 + 非法外部/内网 SSRF 拦截', async () => {
    const r = await get('/api/audit?target=hub'); assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.target, 'hub'); assert.equal(j.ok, true); assert.ok(j.score >= 0 && j.score <= 100);
    assert.equal(j.seo.hasVanProbe, true); assert.ok(j.seo.title); assert.ok(Array.isArray(j.recommendations));
    const travel = await (await get('/api/audit?target=travel')).json();
    assert.equal(travel.ok, true); assert.equal(travel.seo.hasVanProbe, true);
    // SSRF 防护：非白名单 target 一律 400，且伪造 Host 也绝不探测内网或第三方域名
    for (const bad of ['http://169.254.169.254/latest/meta-data', 'https://evil.com', '127.0.0.1:6379', '../etc/passwd']) {
      const br = await get(`/api/audit?target=${encodeURIComponent(bad)}`);
      assert.equal(br.status, 400);
    }
    let hitEvil = false;
    const h = createApiHandler({ env: {}, fetch: async (u) => { if (String(u).includes('169.254') || String(u).includes('evil.internal')) hitEvil = true; return new Response('<title>ok</title><script src="/sdk/van-probe.js"></script>', { status: 200 }); } });
    const sr = await h(new Request('http://169.254.169.254/api/audit?target=hub'));
    assert.equal(sr.status, 200); assert.equal(hitEvil, false, '不可信请求 Host 绝不能被用于同源回连');
  });
  await test('短链 /go/arcade 返回根绝对路径 HTML，不污染 /js/app.js 解析', async () => {
    const r = await get('/go/arcade'); assert.equal(r.status, 200);
    const html = await r.text();
    assert.match(html, /src="\/js\/app\.js"/); assert.doesNotMatch(html, /src="\.\/js\/app\.js"/);
  });
  await test('静态：主站与 SDK CORS、路径穿越 403', async () => {
    const r = await realFetch(base + '/%2e%2e/%2e%2e/etc/passwd'); assert.ok([403, 404].includes(r.status));
    assert.equal((await get('/server.mjs')).status, 403);
    const bot = await get('/bot/vanbot.js'); assert.equal(bot.status, 200); assert.match(bot.headers.get('content-type'), /javascript/);
    const fav = await get('/favicon.ico'); assert.equal(fav.status, 200); assert.match(fav.headers.get('content-type'), /svg/);
    const sdk = await get('/sdk/'); if (sdk.status === 200) assert.equal(sdk.headers.get('access-control-allow-origin'), '*');
  });
  await test('Netlify 路径前缀兼容', async () => {
    const h = createApiHandler({ env: {}, fetch: fakeFetch });
    const r = await h(new Request('https://x.netlify.app/.netlify/functions/api/health')); assert.equal(r.status, 200);
  });
  await test('LLM 代理：带 key 时调用 OpenAI 兼容接口并解析 tool_calls', async () => {
    let called = null;
    const mock = async (u, init) => { if (String(u).endsWith('/chat/completions')) { called = { u: String(u), body: JSON.parse(init.body), auth: init.headers.authorization }; return new Response(JSON.stringify({ choices: [{ message: { content: '收到', tool_calls: [{ function: { name: 'open_subsite', arguments: '{"slug":"pixel","mode":"split"}' } }] } }] }), { status: 200 }); } return fakeFetch(u, init); };
    const h = createApiHandler({ env: { OPENAI_API_KEY: 'sk-test' }, fetch: mock });
    const j = await (await h(new Request('http://l/api/chat', { method: 'POST', body: JSON.stringify({ message: '打开像素' }) }))).json();
    assert.equal(j.mode, 'llm'); assert.equal(called.u, 'https://api.openai.com/v1/chat/completions'); assert.equal(called.auth, 'Bearer sk-test'); assert.ok(called.body.tools.length >= 12);
    assert.equal(j.actions[0].args.slug, 'pixel');
  });
  await test('LLM 失败自动降级本地引擎', async () => {
    const h = createApiHandler({ env: { OPENAI_API_KEY: 'bad' }, fetch: async (u, i) => String(u).includes('/chat/completions') ? new Response('nope', { status: 401 }) : fakeFetch(u, i) });
    const j = await (await h(new Request('http://l/api/chat', { method: 'POST', body: JSON.stringify({ message: '/roast' }) }))).json();
    assert.equal(j.mode, 'local'); assert.ok(j.llmError); assert.equal(j.actions[0].tool, 'roast_my_stack');
  });
} finally {
  await srv.close();
  globalThis.fetch = realFetch;
}

console.log(`\n${process.exitCode ? '❌ 存在失败用例' : '✅ 全部通过'}（通过 ${passed} 项）\n`);
