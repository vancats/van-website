// VanBot / 统一 API 自测：node hub/bot/test-bot.mjs
import assert from 'node:assert/strict';
import { startServer, resolveStatic } from '../server.mjs';
import { detectIntent, SITES, PERSONAS, TOOLS } from './intent-engine.mjs';
import { createApiHandler, escapeHtml, auditUrls } from './api-handler.mjs';
import { APPS as CAT_APPS, LABS as CAT_LABS } from '../js/catalog.js';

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

  await test('目录校验：5 款 macOS 工具完整且已移除 todo-demo', () => {
    assert.equal(CAT_APPS.length, 5);
    assert.deepEqual(
      CAT_APPS.map((a) => `${a.name}@${a.version}`).sort(),
      ['Van CleanBar@0.1.4', 'Van QuickBar@1.0.12', 'Van RightClick@0.1.5', 'Van Shortcut Launcher@0.1.3', 'Van SnapFlow@0.1.12']
    );
    assert.ok(!CAT_LABS.some((l) => l.id === 'todo-demo'));
  });

  await test('跨设备云端速传 /api/drop：创建、预览锁定、阅后即焚销毁与异常校验', async () => {
    assert.equal((await post('/api/drop', { content: '   ' })).status, 400);
    assert.equal((await get('/api/drop/NOTEXIST')).status, 404);
    const created = await (await post('/api/drop', { title: '密钥', content: 'hello-drop', burnAfterRead: true, ttlMinutes: 10 })).json();
    assert.equal(created.ok, true);
    assert.equal(created.code.length, 6);
    const peek = await (await get(`/api/drop/${created.code}`)).json();
    assert.equal(peek.locked, true);
    assert.equal(peek.content, undefined, '阅后即焚未 claim 前不泄露内容');
    const claimed = await (await post(`/api/drop/${created.code}/claim`, {})).json();
    assert.equal(claimed.content, 'hello-drop');
    assert.equal((await get(`/api/drop/${created.code}`)).status, 404, '阅后即焚提取后立即销毁');
  });

  await test('小游戏全球排行榜 /api/game/scores：写入与降序查询', async () => {
    assert.equal((await post('/api/game/scores', { game: 'orbital', score: -5 })).status, 400);
    await post('/api/game/scores', { game: 'orbital', nick: 'Alice', score: 120, combo: 4 });
    await post('/api/game/scores', { game: 'orbital', nick: 'Bob', score: 360, combo: 12 });
    const board = await (await get('/api/game/scores?game=orbital')).json();
    assert.equal(board.scores[0].nick, 'Bob');
    assert.equal(board.scores[0].score, 360);
  });

  await test('云端短链与服务端 HTTP 302 跳转 /go/:slug（含 404 与 ADMIN_TOKEN 启用场景）', async () => {
    const cr = await post('/api/shortlinks', { slug: 'demo-go', target: 'https://vancats.me/#play', title: '测试' });
    assert.equal(cr.status, 201);
    const redir = await realFetch(`${base}/go/demo-go`, { redirect: 'manual' });
    assert.equal(redir.status, 302);
    assert.equal(redir.headers.get('location'), 'https://vancats.me/#play');
    const missing = await realFetch(`${base}/go/not-exist-xyz`, { redirect: 'manual' });
    assert.equal(missing.status, 404);
    const del = await realFetch(`${base}/api/shortlinks/demo-go`, { method: 'DELETE' });
    assert.equal(del.status, 200);

    // 验证配置 ADMIN_TOKEN 后本地 server /go/:slug 仍可免鉴权 302 跳转
    const prevToken = process.env.ADMIN_TOKEN;
    process.env.ADMIN_TOKEN = 'lock-token-xyz';
    const srvAuth = await startServer({ port: 0, quiet: true });
    try {
      const r302 = await realFetch(`http://127.0.0.1:${srvAuth.port}/go/cleanbar`, { redirect: 'manual' });
      assert.equal(r302.status, 302);
      assert.equal(r302.headers.get('location'), 'https://github.com/vancats/van-cleanbar');
    } finally {
      await srvAuth.close();
      if (prevToken === undefined) delete process.env.ADMIN_TOKEN;
      else process.env.ADMIN_TOKEN = prevToken;
    }
  });

  await test('同 Zone ASSETS 体检与 /public-status 缓存命中验证', async () => {
    let networkCalls = 0;
    const h = createApiHandler({
      env: {
        ASSETS: {
          fetch: async () => new Response('<html><head><title>VanCats</title><meta name="description" content="ok"><meta name="viewport" content="width=device-width"><link rel="icon" href="/favicon.ico"><script src="/sdk/van-probe.js"></script></head><body></body></html>', { status: 200, headers: { 'content-type': 'text/html' } }),
        },
      },
      fetch: async () => { networkCalls++; return new Response('ok', { status: 200 }); },
    });
    const auditRes = await (await h(new Request('https://vancats.me/api/audit?target=hub'))).json();
    assert.equal(auditRes.ok, true);
    assert.equal(auditRes.status, 200);
    assert.equal(auditRes.seo.title, 'VanCats');
    assert.equal(auditRes.headers.xContentTypeOptions, 'nosniff');
    assert.equal(networkCalls, 0, '同 Zone 体检应走 ASSETS 而非外网自调用');

    await h(new Request('https://vancats.me/api/public-status'));
    const callsAfterFirst = networkCalls;
    await h(new Request('https://vancats.me/api/public-status'));
    assert.equal(networkCalls, callsAfterFirst, '5 分钟内第二次 /public-status 应命中探测缓存');
  });

  await test('站长鉴权与公私分层：未登录拦截私密接口，登录后凭 Cookie 解锁', async () => {
    const h = createApiHandler({ env: { ADMIN_TOKEN: 'super-secret-token' }, fetch: fakeFetch, skipAutoProbe: true });
    assert.equal((await h(new Request('http://l/api/auth/status'))).status, 200);
    assert.equal((await h(new Request('http://l/api/telemetry'))).status, 401);
    assert.equal((await h(new Request('http://l/api/shortlinks', { method: 'POST', body: JSON.stringify({ slug: 'x', target: 'https://vancats.me' }) }))).status, 401);
    assert.equal((await h(new Request('http://l/api/todos'))).status, 401);
    assert.equal((await h(new Request('http://l/api/audit?target=hub'))).status, 401);

    // 未登录访客触发运维指令被拦截
    const chatDeny = await (await h(new Request('http://l/api/chat', { method: 'POST', body: JSON.stringify({ message: '/probe' }) }))).json();
    assert.equal(chatDeny.authRequired, true);

    // 错误口令返回 401
    const badLogin = await h(new Request('http://l/api/auth/login', { method: 'POST', body: JSON.stringify({ token: 'wrong' }) }));
    assert.equal(badLogin.status, 401);

    // 正确口令登录签发 HttpOnly Cookie
    const okLogin = await h(new Request('http://l/api/auth/login', { method: 'POST', body: JSON.stringify({ token: 'super-secret-token' }) }));
    assert.equal(okLogin.status, 200);
    const setCookie = okLogin.headers.get('set-cookie') || '';
    assert.match(setCookie, /van_admin=.*HttpOnly/i);
    const cookieVal = setCookie.split(';')[0];

    // 携带 Cookie 访问私密接口及发布私有文章
    assert.equal((await h(new Request('http://l/api/telemetry', { headers: { cookie: cookieVal } }))).status, 200);
    const privNote = await h(new Request('http://l/api/notes', {
      method: 'POST',
      headers: { cookie: cookieVal, 'content-type': 'application/json' },
      body: JSON.stringify({ title: '私密日记', body: '仅站长可见', is_public: 0 }),
    }));
    assert.equal(privNote.status, 201);
    const pubList = await (await h(new Request('http://l/api/notes'))).json();
    assert.ok(!pubList.notes.some((n) => n.title === '私密日记'), '公开列表不应返回私有文章');
    const adminList = await (await h(new Request('http://l/api/notes', { headers: { cookie: cookieVal } }))).json();
    assert.ok(adminList.notes.some((n) => n.title === '私密日记'), '站长列表应包含私有文章');
  });
} finally {
  await srv.close();
  globalThis.fetch = realFetch;
}

console.log(`\n${process.exitCode ? '❌ 存在失败用例' : '✅ 全部通过'}（通过 ${passed} 项）\n`);
