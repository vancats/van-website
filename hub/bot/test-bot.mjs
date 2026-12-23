// VanBot / 统一 API 自测：node hub/bot/test-bot.mjs
import assert from 'node:assert/strict';
import { startServer, resolveStatic } from '../server.mjs';
import { detectIntent, SITES, PERSONAS, TOOLS } from './intent-engine.mjs';
import { createApiHandler, escapeHtml, auditUrls } from './api-handler.mjs';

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

console.log('\n🧪 意图引擎与配置');
await test('精简为 2 个人格（assistant / architect）且 lawn-defense 域名正确', () => {
  assert.deepEqual(Object.keys(PERSONAS), ['assistant', 'architect']);
  assert.equal(SITES.find((s) => s.slug === 'lawn-defense')?.onlineUrl, 'https://lawn.vancats.me');
  assert.ok(auditUrls('lawn-defense', 'https://vancats.me').includes('https://lawn.vancats.me/'));
  assert.equal(TOOLS.length, 13);
});

const cases = [
  ['帮我巡检所有网站延迟', 'probe_sites'],
  ['分屏打开街机厅', 'open_subsite', { slug: 'arcade', mode: 'split' }],
  ['打开草坪保卫战', 'open_subsite', { slug: 'lawn-defense', mode: 'split' }],
  ['新标签打开土耳其旅行站', 'open_subsite', { slug: 'travel', mode: 'tab' }],
  ['写一篇开发笔记', 'create_garden_note'],
  ['看看全站流量数据和 LCP', 'analyze_telemetry'],
  ['最近有什么报错吗', 'diagnose_errors'],
  ['加个待办：修复 LCP', 'manage_todo'],
  ['切换到浅色模式', 'switch_theme', { theme: 'light' }],
  ['切换到深色模式', 'switch_theme', { theme: 'dark' }],
  ['安装 QuickBar', 'get_app_install', { app: 'quickbar' }],
  ['看看我的 GitHub 仓库', 'github_repos'],
  ['生成一份运维简报', 'generate_digest'],
  ['/probe', 'probe_sites'],
  ['/audit arcade', 'audit_site', { target: 'arcade' }],
  ['/stats', 'analyze_telemetry'],
  ['/errors', 'diagnose_errors'],
  ['/open synth', 'open_subsite', { slug: 'synth' }],
  ['/note 部署复盘', 'create_garden_note', { title: '部署复盘' }],
  ['/todo 买猫粮', 'manage_todo', { text: '买猫粮' }],
  ['/shortlink lawn https://lawn.vancats.me', 'create_shortlink', { slug: 'lawn', target: 'https://lawn.vancats.me' }],
  ['/digest', 'generate_digest'],
  ['/install snapflow', 'get_app_install', { app: 'snapflow' }],
  ['/github', 'github_repos'],
  ['/theme light', 'switch_theme', { theme: 'light' }],
  ['/theme dark', 'switch_theme', { theme: 'dark' }],
  ['/help', 'help']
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
const chat = async (message, persona = 'assistant') => { const r = await post('/api/chat', { message, persona }); assert.equal(r.status, 200); return r.json(); };

try {
  await test('GET /api/health', async () => { const r = await get('/api/health'); assert.equal(r.status, 200); const j = await r.json(); assert.equal(j.ok, true); assert.ok(['sdk', 'fallback'].includes(j.telemetryCore)); });
  await test('GET /api/telemetry 默认零种子（无访问时诚实为 0）', async () => {
    const j = await (await get('/api/telemetry')).json();
    assert.equal(j.seeded, false);
    assert.equal(j.totals.pv, 0);
    assert.equal(j.totals.uv, 0);
    assert.equal(typeof j.bySite, 'object');
    assert.ok(Array.isArray(j.alerts));
  });
  await test('POST /api/telemetry 写入后真实 PV 精准累加', async () => {
    const before = (await (await get('/api/telemetry')).json()).totals.pv;
    const r = await post('/api/telemetry', [
      { type: 'pageview', site: 'arcade', sid: 'test-s1', path: '/arcade/', ts: Date.now() },
      { type: 'pageview', site: 'arcade', sid: 'test-s2', path: '/arcade/', ts: Date.now() }
    ]);
    assert.ok(r.status >= 200 && r.status < 300);
    const after = (await (await get('/api/telemetry')).json()).totals.pv;
    assert.equal(after, before + 2);
  });
  await test('POST /api/telemetry 非法 JSON 返回 400', async () => { const r = await realFetch(base + '/api/telemetry', { method: 'POST', body: '{bad' }); assert.equal(r.status, 400); });
  await test('GET /api/probe 返回延迟并包含 lawn-defense 线上目标', async () => {
    const j = await (await get('/api/probe')).json();
    assert.ok(j.results.length >= 8);
    assert.ok(j.results.some((x) => x.url === 'https://lawn.vancats.me'));
    const hub = j.results.find((x) => x.slug === 'hub');
    assert.ok(hub && typeof hub.latencyMs === 'number');
  });
  await test('GET /api/github 限流时返回快照而非 500', async () => { const r = await get('/api/github'); assert.equal(r.status, 200); const j = await r.json(); assert.equal(j.source, 'snapshot'); assert.ok(j.repos.some((x) => x.name === 'van-quick-bar')); });
  await test('/api/chat「帮我巡检所有网站延迟」', async () => { const j = await chat('帮我巡检所有网站延迟'); assert.equal(j.mode, 'local'); assert.equal(j.persona, 'assistant'); assert.equal(j.actions[0].tool, 'probe_sites'); assert.ok(j.actions[0].result.results.length > 0); });
  await test('/api/chat「/digest」生成 Markdown 运维简报', async () => {
    const j = await chat('/digest', 'architect');
    assert.equal(j.persona, 'architect');
    assert.equal(j.actions[0].tool, 'generate_digest');
    assert.match(j.actions[0].result.markdown, /# VanCats 运维简报/);
    assert.match(j.actions[0].result.markdown, /## 站点实时拨测/);
  });
  await test('/api/chat「分屏打开街机厅」', async () => { const j = await chat('分屏打开街机厅'); assert.deepEqual([j.actions[0].tool, j.actions[0].args.slug, j.actions[0].args.mode], ['open_subsite', 'arcade', 'split']); assert.match(j.reply, /喵星街机厅/); });
  await test('/api/chat「写一篇开发笔记」', async () => { const j = await chat('写一篇开发笔记', 'architect'); assert.equal(j.actions[0].tool, 'create_garden_note'); assert.match(j.actions[0].args.title, /开发笔记/); });
  await test('/api/chat 空消息 400', async () => { const r = await post('/api/chat', { message: '' }); assert.equal(r.status, 400); });
  await test('/api/guestbook XSS 过滤与长度校验', async () => {
    const r = await post('/api/guestbook', { name: '<b>hacker</b>', message: '<script>alert(1)</script>你好' });
    assert.equal(r.status, 201);
    const { entry } = await r.json();
    assert.ok(!entry.message.includes('<script>') && entry.message.includes('&lt;script&gt;'));
    assert.equal((await post('/api/guestbook', { name: 'a', message: '' })).status, 400);
    assert.equal((await post('/api/guestbook', { name: 'a', message: 'x'.repeat(281) })).status, 400);
    assert.equal((await post('/api/guestbook', { name: 'n'.repeat(25), message: 'hi' })).status, 400);
  });
  await test('未知接口 404', async () => assert.equal((await get('/api/nope')).status, 404));
  await test('订阅源 /feed.xml 与 /feed.json 返回 200', async () => {
    const rx = await get('/feed.xml'); assert.equal(rx.status, 200); assert.match(await rx.text(), /<rss version="2\.0"/);
    const rj = await get('/feed.json'); assert.equal(rj.status, 200); assert.equal((await rj.json()).version, 'https://jsonfeed.org/version/1.1');
  });
  await test('GET /api/audit 现场体检 + SSRF 防护', async () => {
    const r = await get('/api/audit?target=hub'); assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.target, 'hub'); assert.equal(j.ok, true); assert.ok(j.score >= 0 && j.score <= 100);
    for (const bad of ['http://169.254.169.254/latest/meta-data', 'https://evil.com', '../etc/passwd']) {
      assert.equal((await get(`/api/audit?target=${encodeURIComponent(bad)}`)).status, 400);
    }
    let hitEvil = false;
    const h = createApiHandler({ env: {}, fetch: async (u) => { if (String(u).includes('169.254')) hitEvil = true; return new Response('<title>ok</title><script src="/sdk/van-probe.js"></script>', { status: 200 }); } });
    assert.equal((await h(new Request('http://169.254.169.254/api/audit?target=hub'))).status, 200);
    assert.equal(hitEvil, false);
  });
  await test('LLM 代理：OpenAI 兼容自定义 Base URL + 真实上下文注入', async () => {
    let called = null;
    const mock = async (u, init) => {
      if (String(u).endsWith('/chat/completions')) {
        called = { u: String(u), body: JSON.parse(init.body), auth: init.headers.authorization };
        return new Response(JSON.stringify({ choices: [{ message: { content: '收到', tool_calls: [{ function: { name: 'open_subsite', arguments: '{"slug":"pixel","mode":"split"}' } }] } }] }), { status: 200 });
      }
      return fakeFetch(u, init);
    };
    const h = createApiHandler({ env: {}, fetch: mock });
    const j = await (await h(new Request('http://l/api/chat', {
      method: 'POST',
      body: JSON.stringify({ message: '打开像素', provider: 'deepseek', apiKey: 'sk-ds', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', probeSnapshot: { results: [{ slug: 'hub', ok: true, status: 200, latencyMs: 42 }] } })
    }))).json();
    assert.equal(j.mode, 'llm');
    assert.equal(called.u, 'https://api.deepseek.com/v1/chat/completions');
    assert.equal(called.auth, 'Bearer sk-ds');
    assert.match(called.body.messages[0].content, /hub:200\/42ms/, '真实拨测应注入上下文');
    assert.equal(j.actions[0].args.slug, 'pixel');
  });
  await test('LLM 代理：本地网关无需 Key 也可调用，失败自动降级本地引擎', async () => {
    let calledUrl = null;
    const h = createApiHandler({
      env: {},
      fetch: async (u, i) => {
        if (String(u).includes('/chat/completions')) { calledUrl = String(u); return new Response('nope', { status: 503 }); }
        return fakeFetch(u, i);
      }
    });
    const j = await (await h(new Request('http://l/api/chat', { method: 'POST', body: JSON.stringify({ message: '/stats', provider: 'custom', baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.2' }) }))).json();
    assert.equal(calledUrl, 'http://127.0.0.1:11434/v1/chat/completions');
    assert.equal(j.mode, 'local');
    assert.ok(j.llmError);
    assert.equal(j.actions[0].tool, 'analyze_telemetry');
  });
} finally {
  await srv.close();
  globalThis.fetch = realFetch;
}

console.log(`\n${process.exitCode ? '❌ 存在失败用例' : '✅ 全部通过'}（通过 ${passed} 项）\n`);
