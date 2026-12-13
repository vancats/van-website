// 各视图渲染：每个 render 函数接收 (el, ctx)，写入 HTML 并绑定本视图事件。
import { SITES, APPS, LABS, FEATURES, THEMES, TIMELINE, SNIPPETS, ACHIEVEMENTS, siteUrl, isLocalEnv } from './catalog.js';
import { esc, md, readingMinutes, fmtTime, fmtDate, ago, copyText, b64encode, b64decode, digest, uuid, webhookPayload, toggleAmbient, setAmbientVolume, ambientOn, slugify } from './tools.js';

export const VIEWS = [
  { id: 'home', name: '启动台', icon: '◎', group: '核心' },
  { id: 'matrix', name: `${FEATURES.length} 项能力`, icon: '▦', group: '核心' },
  { id: 'bot', name: 'VanBot', icon: '✦', group: '核心' },
  { id: 'pulse', name: 'VanPulse 大盘', icon: '∿', group: '监控' },
  { id: 'uptime', name: '状态与告警', icon: '◉', group: '监控' },
  { id: 'github', name: 'GitHub 动态', icon: '⌥', group: '监控' },
  { id: 'garden', name: '数字花园', icon: '❦', group: '创作' },
  { id: 'focus', name: '专注工作台', icon: '◷', group: '创作' },
  { id: 'toolbox', name: '开发工具箱', icon: '⚒', group: '创作' },
  { id: 'links', name: '短链路由', icon: '⇢', group: '平台' },
  { id: 'passport', name: '喵星护照', icon: '✪', group: '平台' },
  { id: 'timeline', name: '数字编年史', icon: '⋮', group: '平台' },
  { id: 'guestbook', name: '留言弹幕', icon: '❝', group: '平台' },
  { id: 'terminal', name: 'CLI 终端', icon: '›_', group: '平台' },
  { id: 'infra', name: '双云与数据', icon: '☁', group: '平台' },
  { id: 'topology', name: '星系拓扑', icon: '✵', group: '监控' },
  { id: 'audit', name: '安全与 SEO 体检', icon: '⛨', group: '监控' },
  { id: 'digest', name: '运维周报', icon: '☷', group: '创作' },
  { id: 'poster', name: 'OG 海报工坊', icon: '▣', group: '创作' },
  { id: 'scratch', name: '灵感剪贴板', icon: '⎘', group: '效率' },
  { id: 'nomad', name: '旅居与汇率', icon: '♁', group: '效率' },
  { id: 'vault', name: '加密保险箱', icon: '⚿', group: '系统' },
  { id: 'rss', name: 'RSS 订阅源', icon: '⌁', group: '系统' },
];

const head = (no, title, lead, extra = '') => `<div class="view-head"><div><p class="eyebrow">${no}</p><h1>${title}</h1><p class="lead">${lead}</p></div>${extra}</div>`;
const metricName = { ttfb: 'TTFB', fcp: 'FCP', lcp: 'LCP', cls: 'CLS' };
const VITAL_LIMITS = { ttfb: [800, 1800], fcp: [1800, 3000], lcp: [2500, 4000], cls: [0.1, 0.25] };
export const rate = (k, v) => v == null || isNaN(v) ? 'na' : v <= VITAL_LIMITS[k][0] ? 'good' : v <= VITAL_LIMITS[k][1] ? 'mid' : 'poor';
const rateText = { good: '良好', mid: '待改进', poor: '较差', na: '无数据' };
const siteName = (slug) => slug === 'hub' ? '主站 Hub' : SITES.find((s) => s.slug === slug)?.name || slug;

// ---------- 01 启动台 + 07 分屏 ----------
function home(el, ctx) {
  const { state } = ctx; const t = ctx.lastSnapshot?.totals || {};
  const filters = [['all', '全部'], ['site', '网站'], ['app', 'macOS 软件'], ['lab', 'AI 实验'], ['fav', '★ 收藏']];
  el.innerHTML = `
  <div class="hero">
    <div>
      <p class="eyebrow">VANCATS NEXUS · PERSONAL OS</p>
      <h1 class="hero-title">把每一个作品，<br><span>装进同一台操作系统。</span></h1>
      <p class="lead">${SITES.length} 个网站 · ${APPS.length} 款原生 macOS 软件 · ${LABS.length} 个 AI 实验，由 VanPulse 实时监控、VanBot 随时调度。</p>
      <div class="hero-actions"><button class="btn primary" data-go="matrix">浏览 ${FEATURES.length} 项能力</button><button class="btn" data-palette>⌘K 命令面板</button><button class="btn ghost" data-bot>✦ 问问 VanBot</button></div>
    </div>
    <div class="hero-stats">
      <div><b>${t.online ?? '—'}</b><span>实时在线</span></div>
      <div><b>${t.pv ?? '—'}</b><span>今日 PV</span></div>
      <div><b>${t.errors ?? '—'}</b><span>异常</span></div>
      <div><b>${Object.keys(state.achievements).length}/${ACHIEVEMENTS.length}</b><span>护照徽章</span></div>
    </div>
  </div>
  <div class="toolbar">
    <input type="search" id="launch-q" placeholder="搜索站点、软件、Bundle ID…" value="${esc(ctx.ui.q || '')}" aria-label="搜索资产">
    <div class="chips" role="tablist">${filters.map(([k, n]) => `<button class="chip ${ctx.ui.filter === k ? 'on' : ''}" data-filter="${k}">${n}</button>`).join('')}</div>
  </div>
  <div class="grid cards" id="launch-grid"></div>`;
  const draw = () => {
    const q = (ctx.ui.q || '').toLowerCase(), f = ctx.ui.filter || 'all', fav = new Set(state.favorites);
    const items = [...SITES.map((s) => ({ kind: 'site', id: s.slug, s })), ...APPS.map((s) => ({ kind: 'app', id: s.id, s })), ...LABS.map((s) => ({ kind: 'lab', id: s.id, s }))]
      .filter((it) => (f === 'all' || f === it.kind || (f === 'fav' && fav.has(it.id))) && JSON.stringify(it.s).toLowerCase().includes(q))
      .sort((a, b) => fav.has(b.id) - fav.has(a.id));
    el.querySelector('#launch-grid').innerHTML = items.map(({ kind, id, s }) => {
      const star = `<button class="star ${fav.has(id) ? 'on' : ''}" data-fav="${id}" aria-label="收藏">${fav.has(id) ? '★' : '☆'}</button>`;
      if (kind === 'site') return `<article class="card site-card">${star}<div class="card-top"><span class="ico">${s.icon}</span><div><h3>${esc(s.name)}</h3><small>${esc(s.en)} · ${s.tag}</small></div>${s.status === 'new' ? '<em class="badge">NEW</em>' : ''}</div>
        <p>${esc(s.desc)}</p><code class="url">${esc(siteUrl(s, state.urlMode).replace(/^https?:\/\//, ''))}</code>
        <div class="card-actions"><button class="btn sm primary" data-split="${s.slug}">分屏预览</button><a class="btn sm" href="${siteUrl(s, state.urlMode)}" target="_blank" rel="noopener" data-visit="${s.slug}">打开 ↗</a>${s.repo ? `<a class="btn sm ghost" href="${s.repo}" target="_blank" rel="noopener">源码</a>` : ''}</div></article>`;
      if (kind === 'app') return `<article class="card app-card">${star}<div class="card-top"><span class="ico">${s.icon}</span><div><h3>${esc(s.name)}</h3><small>v${s.version} · <code>${s.bundleId}</code></small></div><em class="badge mono">macOS</em></div>
        <p>${esc(s.desc)}</p><ul class="ticks">${s.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
        <div class="cmd"><code>${esc(s.install)}</code><button class="btn sm" data-copy="${esc(s.install)}">复制</button></div>
        <div class="card-actions"><a class="btn sm" href="${s.repo}" target="_blank" rel="noopener">GitHub ↗</a><button class="btn sm ghost" data-ask="帮我安装 ${esc(s.name)}">让 VanBot 安装</button></div></article>`;
      return `<article class="card lab-card">${star}<div class="card-top"><span class="ico">${s.icon}</span><div><h3>${esc(s.name)}</h3><small>${s.tag}</small></div><em class="badge mono">LAB</em></div>
        <p>${esc(s.desc)}</p><div class="cmd"><code>${esc(s.install)}</code><button class="btn sm" data-copy="${esc(s.install)}">复制</button></div>
        <div class="card-actions">${s.repo ? `<a class="btn sm" href="${s.repo}" target="_blank" rel="noopener">GitHub ↗</a>` : '<span class="muted sm">本地私有项目</span>'}</div></article>`;
    }).join('') || '<p class="empty">没有匹配的资产。</p>';
  };
  draw();
  el.querySelector('#launch-q').oninput = (e) => { ctx.ui.q = e.target.value; draw(); };
  el.querySelectorAll('[data-filter]').forEach((b) => b.onclick = () => { ctx.ui.filter = b.dataset.filter; el.querySelectorAll('[data-filter]').forEach((x) => x.classList.toggle('on', x === b)); draw(); });
  el.querySelector('#launch-grid').addEventListener('click', (e) => {
    const fav = e.target.closest('[data-fav]'); if (fav) { const id = fav.dataset.fav; state.favorites = state.favorites.includes(id) ? state.favorites.filter((x) => x !== id) : [id, ...state.favorites]; ctx.save(); draw(); }
    const v = e.target.closest('[data-visit]'); if (v) ctx.markVisited(v.dataset.visit);
  });
}

// ---------- 24 项能力矩阵 ----------
function matrix(el, ctx) {
  el.innerHTML = head('NEXUS CAPABILITY MATRIX', `${FEATURES.length} 项能力全景矩阵`, '每一项都已在本站落地。点击卡片直接体验或跳转到对应工作区。') +
    `<div class="grid matrix">${FEATURES.map((f) => `<button class="feat" data-feat="${f.n}"><span class="feat-no">${String(f.n).padStart(2, '0')}</span><span class="feat-ico">${f.icon}</span><b>${f.title}</b><small>${f.desc}</small><i>体验 →</i></button>`).join('')}</div>`;
  el.querySelectorAll('[data-feat]').forEach((b) => b.onclick = () => ctx.runFeature(+b.dataset.feat));
}

// ---------- 03/04/05/22 VanPulse ----------
function pulse(el, ctx) {
  const s = ctx.lastSnapshot; if (!s) { el.innerHTML = head('03 · VANPULSE', 'VanPulse 实时遥测大盘', '正在连接遥测流…'); ctx.refreshTelemetry(); return; }
  const t = s.totals || {}, by = s.bySite || {}, tl = (s.timeline || []).slice(-40);
  const W = 640, H = 180, maxPv = Math.max(1, ...tl.map((b) => b.pv || 0)), maxE = Math.max(1, ...tl.map((b) => b.errors || 0));
  const pts = (key, max) => tl.map((b, i) => `${(i / Math.max(1, tl.length - 1)) * W},${H - 12 - ((b[key] || 0) / max) * (H - 30)}`).join(' ');
  const rank = Object.entries(by).sort((a, b) => (b[1].pv || 0) - (a[1].pv || 0)); const maxRank = Math.max(1, ...rank.map(([, v]) => v.pv || 0));
  const errs = ctx.collectErrors();
  el.innerHTML = head('03 · VANPULSE', 'VanPulse 实时遥测大盘', `数据源：<b>${esc(s.source || 'VanProbe')}</b>${s.seeded ? ' · 含标记的基础种子趋势' : ''} · 更新于 ${fmtTime(s.generatedAt || Date.now())}`,
    `<div class="head-actions"><button class="btn danger" data-chaos="spike">🌪 流量洪峰</button><button class="btn" data-chaos="errors">注入异常</button><button class="btn ghost" data-chaos="mixed">混合演练</button></div>`) + `
  <div class="kpis">${[['PV', t.pv], ['UV', t.uv], ['在线', t.online], ['异常', t.errors], ['自定义事件', t.customEvents], ['平均 LCP', t.avgLcpMs != null ? Math.round(t.avgLcpMs) + ' ms' : '—']]
    .map(([k, v]) => `<div class="kpi ${k === '异常' && v > 0 ? 'warn' : ''}"><span>${k}</span><b>${v ?? '—'}</b></div>`).join('')}</div>
  <div class="grid two">
    <section class="panel"><div class="panel-head"><h2>实时流量曲线</h2><span class="legend"><i class="l-pv"></i>PV <i class="l-err"></i>异常</span></div>
      <svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="流量曲线">
        ${[0.25, 0.5, 0.75].map((g) => `<line x1="0" x2="${W}" y1="${H * g}" y2="${H * g}" class="grid-line"/>`).join('')}
        <polygon class="area" points="0,${H} ${pts('pv', maxPv)} ${W},${H}"/><polyline class="line-pv" points="${pts('pv', maxPv)}"/><polyline class="line-err" points="${pts('errors', maxE)}"/>
      </svg></section>
    <section class="panel"><div class="panel-head"><h2>站点热度排行</h2><small>按 PV</small></div>
      <ol class="rank">${rank.map(([k, v]) => `<li><span>${esc(siteName(k))}</span><div class="bar"><i style="width:${((v.pv || 0) / maxRank) * 100}%"></i></div><b>${v.pv || 0}</b><em class="dot ${v.status === 'down' ? 'bad' : v.online ? 'ok' : ''}"></em></li>`).join('')}</ol></section>
  </div>
  <div class="grid two">
    <section class="panel"><div class="panel-head"><h2>04 · Core Web Vitals</h2><small>良好 / 待改进 / 较差</small></div>
      <div class="vitals"><div class="vrow vhead"><span>站点</span>${Object.values(metricName).map((m) => `<span>${m}</span>`).join('')}</div>
      ${rank.map(([k, v]) => `<div class="vrow"><span>${esc(siteName(k))}</span>${Object.keys(metricName).map((m) => { const val = v.vitals?.[m]; const r = rate(m, val); const pct = val == null ? 0 : Math.min(100, (val / (VITAL_LIMITS[m][1] * 1.3)) * 100);
        return `<span class="vcell ${r}" title="${rateText[r]}"><i style="width:${pct}%"></i><b>${val == null ? '—' : m === 'cls' ? (+val).toFixed(3) : Math.round(val) + 'ms'}</b></span>`; }).join('')}</div>`).join('')}</div></section>
    <section class="panel"><div class="panel-head"><h2>实时事件流</h2><small>${(s.recentEvents || []).length} 条</small></div>
      <ul class="stream" id="event-stream">${(s.recentEvents || []).slice(0, 30).map(evRow).join('') || '<li class="muted">等待事件…</li>'}</ul></section>
  </div>
  <section class="panel"><div class="panel-head"><h2>05 · 前端异常雷达</h2><small>JS Error / Promise 拒绝</small><button class="btn sm ghost" data-test-error>制造一个测试异常</button></div>
    <ul class="errors">${errs.slice(0, 20).map((e, i) => `<li><div><b>${esc(e.message || '未知错误')}</b><small>${esc(siteName(e.site || 'hub'))} · ${fmtTime(e.ts)}${e.sim ? ' · 演练' : ''}</small>${e.stack ? `<pre>${esc(String(e.stack).slice(0, 600))}</pre>` : ''}</div><button class="btn sm" data-diag="${i}">交给 VanBot 诊断</button></li>`).join('') || '<li class="muted">雷达静默：暂无异常 🎉</li>'}</ul></section>
  ${(s.alerts || []).length ? `<section class="panel alert-panel"><div class="panel-head"><h2>🚨 当前告警</h2></div><ul class="stream">${s.alerts.map((a) => `<li><b class="sev-${a.severity}">${esc(a.severity)}</b> ${esc(a.message)}</li>`).join('')}</ul></section>` : ''}`;
  el.querySelectorAll('[data-chaos]').forEach((b) => b.onclick = () => ctx.act.simulateTraffic({ mode: b.dataset.chaos, count: 40 }));
  el.querySelectorAll('[data-diag]').forEach((b) => b.onclick = () => { const e = errs[+b.dataset.diag]; ctx.ask(`诊断这个前端异常并给出修复建议：\n站点：${e.site || 'hub'}\n错误：${e.message}\n堆栈：${String(e.stack || '无').slice(0, 800)}`); });
  el.querySelector('[data-test-error]').onclick = () => setTimeout(() => { throw new Error('VanPulse 测试异常：undefined is not a function (演示)'); });
}
export const evRow = (e) => `<li><time>${fmtTime(e.ts)}</time><span class="tag t-${esc(e.type)}">${esc(e.type)}</span><b>${esc(siteName(e.site))}</b><span class="muted">${esc(e.name || e.message || e.path || '')}${e.sim ? ' · 演练' : ''}</span></li>`;

// ---------- 06/10/13 状态与告警 ----------
function uptime(el, ctx) {
  const { state } = ctx; const res = state.probe?.results || [];
  const targets = [{ slug: 'hub', name: '主站 Hub' }, ...SITES.map((s) => ({ slug: s.slug, name: s.name }))];
  const all = targets.flatMap((t) => state.uptime[t.slug] || []).filter((x) => x != null);
  const sla = all.length ? (all.filter(Boolean).length / all.length * 100).toFixed(2) : '—';
  const down = res.filter((r) => !r.ok).length;
  el.innerHTML = head('06 · 13 · 10', '状态页 · 拨测 · 告警中心', '服务端 <code>/api/probe</code> + 浏览器端并发测速，结果写入 30 格历史可用性条并驱动告警规则。',
    `<div class="head-actions"><button class="btn primary" id="probe-now">⚡ 立即拨测</button></div>`) + `
  <section class="panel status-hero ${down ? 'degraded' : 'ok'}"><div><span class="big-dot"></span><div><h2>${res.length ? (down ? `${down} 个服务异常` : '全部系统运行正常') : '尚未拨测'}</h2><small>${state.probe ? '最近检查：' + fmtDate(state.probe.at) : '点击「立即拨测」开始'}</small></div></div><div class="sla"><b>${sla}${sla === '—' ? '' : '%'}</b><span>系统总体 SLA</span></div></section>
  <section class="panel"><div class="panel-head"><h2>status.vancats.me · 30 次历史可用性</h2><small><i class="sq ok"></i>正常 <i class="sq bad"></i>故障 <i class="sq"></i>无数据</small></div>
    <div class="uptime">${targets.map((t) => { const h = state.uptime[t.slug] || []; const r = res.find((x) => x.slug === t.slug);
      return `<div class="urow"><span>${esc(t.name)}</span><div class="cells">${Array.from({ length: 30 }, (_, i) => { const v = h[h.length - 30 + i]; return `<i class="${v == null ? '' : v ? 'ok' : 'bad'}"></i>`; }).join('')}</div><b class="${r ? (r.ok ? 'ok' : 'bad') : ''}">${r ? (r.ok ? r.latencyMs + ' ms' : '离线') : '—'}</b></div>`; }).join('')}</div></section>
  <div class="grid two">
    <section class="panel"><div class="panel-head"><h2>拨测明细</h2></div>
      <table class="table"><thead><tr><th>站点</th><th>状态</th><th>浏览器延迟</th><th>服务端</th></tr></thead><tbody>${res.map((r) => `<tr><td>${esc(r.name)}</td><td><span class="pill ${r.ok ? 'ok' : 'bad'}">${r.ok ? '在线' : '离线'}</span></td><td>${r.latencyMs != null ? r.latencyMs + ' ms' : '—'}</td><td>${r.server ? `${r.server.status || '-'} · ${r.server.latencyMs ?? '-'}ms` : '<span class="muted">—</span>'}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">暂无数据</td></tr>'}</tbody></table></section>
    <section class="panel"><div class="panel-head"><h2>维护公告</h2></div>
      <form class="form" id="maint-form"><input name="title" placeholder="公告标题，如：今晚 23:00 迁移 Cloudflare" required maxlength="80"><textarea name="body" rows="2" placeholder="详情（可选）" maxlength="400"></textarea><button class="btn sm primary">发布公告</button></form>
      <ul class="notices">${state.maintenance.map((m) => `<li><b>${esc(m.title)}</b><small>${fmtDate(m.ts)}</small>${m.body ? `<p>${esc(m.body)}</p>` : ''}<button class="x" data-del-maint="${m.id}" aria-label="删除">×</button></li>`).join('') || '<li class="muted">暂无维护计划</li>'}</ul></section>
  </div>
  <div class="grid two">
    <section class="panel"><div class="panel-head"><h2>10 · 告警规则引擎</h2></div>
      <form class="form row" id="rule-form">
        <select name="site"><option value="*">全部站点</option>${targets.map((t) => `<option value="${t.slug}">${esc(t.name)}</option>`).join('')}</select>
        <select name="metric"><option value="latency">延迟 &gt; (ms)</option><option value="errors">错误数 &gt;</option></select>
        <input name="threshold" type="number" min="0" value="800" required aria-label="阈值">
        <select name="channel"><option value="feishu">飞书</option><option value="telegram">Telegram</option><option value="discord">Discord</option><option value="browser">浏览器通知</option></select>
        <input name="webhook" type="url" placeholder="Webhook URL（可选）"><button class="btn sm primary">添加规则</button></form>
      <ul class="rules">${state.alertRules.map((r) => `<li><span>${esc(r.site === '*' ? '全部站点' : siteName(r.site))}</span><code>${r.metric === 'latency' ? '延迟' : '错误'} &gt; ${r.threshold}</code><em>${r.channel}</em><button class="btn sm" data-test-rule="${r.id}">测试触发</button><button class="x" data-del-rule="${r.id}" aria-label="删除">×</button></li>`).join('') || '<li class="muted">暂无规则</li>'}</ul>
      <pre class="payload" id="payload-preview">点击「测试触发」预览 Webhook 消息体</pre></section>
    <section class="panel"><div class="panel-head"><h2>告警记录</h2><button class="btn sm ghost" id="notif-perm">开启浏览器通知</button></div>
      <ul class="stream">${state.alertLog.slice(0, 30).map((a) => `<li><time>${fmtTime(a.ts)}</time><span class="tag t-error">${a.metric}</span><b>${esc(siteName(a.site))}</b><span class="muted">${a.value} &gt; ${a.threshold}${a.test ? ' · 测试' : ''}</span></li>`).join('') || '<li class="muted">暂无告警</li>'}</ul></section>
  </div>`;
  el.querySelector('#probe-now').onclick = async (e) => { e.target.disabled = true; e.target.textContent = '拨测中…'; await ctx.act.probeAllSites(); };
  el.querySelector('#maint-form').onsubmit = (e) => { e.preventDefault(); const f = new FormData(e.target); state.maintenance.unshift({ id: Date.now().toString(36), title: f.get('title').trim(), body: f.get('body').trim(), ts: Date.now() }); ctx.save(); ctx.act.notify('维护公告已发布', 'ok'); ctx.rerender(); };
  el.querySelectorAll('[data-del-maint]').forEach((b) => b.onclick = () => { state.maintenance = state.maintenance.filter((m) => m.id !== b.dataset.delMaint); ctx.save(); ctx.rerender(); });
  el.querySelector('#rule-form').onsubmit = (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); ctx.act.addAlertRule({ ...f, threshold: +f.threshold }); };
  el.querySelectorAll('[data-del-rule]').forEach((b) => b.onclick = () => { state.alertRules = state.alertRules.filter((r) => r.id !== b.dataset.delRule); ctx.save(); ctx.rerender(); });
  el.querySelectorAll('[data-test-rule]').forEach((b) => b.onclick = () => { const r = state.alertRules.find((x) => x.id === b.dataset.testRule); const site = r.site === '*' ? 'arcade' : r.site;
    const alert = { site, metric: r.metric, value: r.metric === 'latency' ? r.threshold + 321 : r.threshold + 3, threshold: r.threshold, ts: Date.now() };
    el.querySelector('#payload-preview').textContent = `POST ${r.webhook || '<' + r.channel + ' webhook>'}\n` + JSON.stringify(webhookPayload(r.channel, alert), null, 2);
    ctx.fireAlert(r, alert, true); });
  el.querySelector('#notif-perm').onclick = () => window.Notification?.requestPermission().then((p) => ctx.act.notify(p === 'granted' ? '浏览器通知已开启' : '通知权限未授予', p === 'granted' ? 'ok' : 'warn'));
}

// ---------- 09 GitHub ----------
function github(el, ctx) {
  const g = ctx.github;
  el.innerHTML = head('09 · OPEN SOURCE', 'GitHub 开源动态追踪', `数据源：${esc(g?.source || '加载中…')}${g?.at ? ' · ' + ago(g.at) : ''}`, '<div class="head-actions"><button class="btn" id="gh-refresh">↻ 刷新</button></div>') +
    (!g ? '<p class="muted">正在拉取仓库…</p>' : `
    <div class="kpis">${[['仓库', g.repos.length], ['Stars', g.repos.reduce((a, r) => a + (r.stargazers_count || 0), 0)], ['Forks', g.repos.reduce((a, r) => a + (r.forks_count || 0), 0)], ['语言', new Set(g.repos.map((r) => r.language).filter(Boolean)).size]].map(([k, v]) => `<div class="kpi"><span>${k}</span><b>${v}</b></div>`).join('')}</div>
    <div class="grid cards">${g.repos.map((r) => `<a class="card repo" href="${esc(r.html_url)}" target="_blank" rel="noopener"><h3>${esc(r.name)}</h3><p>${esc(r.description || '暂无描述')}</p><div class="repo-meta">${r.language ? `<span>● ${esc(r.language)}</span>` : ''}<span>★ ${r.stargazers_count || 0}</span><span>⑂ ${r.forks_count || 0}</span><span>${r.pushed_at || r.updated_at ? '更新于 ' + ago(r.pushed_at || r.updated_at) : ''}</span></div></a>`).join('')}</div>`);
  el.querySelector('#gh-refresh').onclick = () => ctx.loadGithub(true);
  if (!g) ctx.loadGithub();
}

// ---------- 12 数字花园 ----------
function garden(el, ctx) {
  const { state, ui } = ctx; const tags = [...new Set(state.notes.flatMap((n) => n.tags || []))];
  const open = state.notes.find((n) => n.id === ui.note);
  const list = state.notes.filter((n) => !ui.tag || (n.tags || []).includes(ui.tag));
  el.innerHTML = head('12 · DIGITAL GARDEN', '数字花园 · 技术专栏', '项目复盘与技术笔记。支持 Markdown 在线写作，自动估算阅读耗时并持久化到本地。', '<div class="head-actions"><button class="btn primary" id="new-note">✍ 新建文章</button></div>') + `
  <div class="chips">${['', ...tags].map((t) => `<button class="chip ${ui.tag === t || (!ui.tag && !t) ? 'on' : ''}" data-tag="${esc(t)}">${t ? '#' + esc(t) : '全部'}</button>`).join('')}</div>
  <div class="garden">
    <ul class="note-list">${list.map((n) => `<li class="${n.id === ui.note ? 'on' : ''}" data-note="${n.id}"><b>${esc(n.title)}</b><small>${esc(n.date || '')} · ${readingMinutes(n.body)} 分钟阅读</small><span>${(n.tags || []).map((t) => `<em>#${esc(t)}</em>`).join('')}</span></li>`).join('') || '<li class="muted">暂无文章</li>'}</ul>
    <article class="panel note-view">${ui.composing ? `
      <form id="note-form" class="form"><input name="title" placeholder="文章标题" required maxlength="80"><input name="tags" placeholder="标签，用逗号分隔"><div class="md-split"><textarea name="body" rows="14" placeholder="# 支持 Markdown" required></textarea><div class="md md-preview" id="md-preview"><p class="muted">实时预览</p></div></div><div class="card-actions"><button class="btn primary">发布</button><button class="btn ghost" type="button" id="cancel-note">取消</button></div></form>`
      : open ? `<header><h2>${esc(open.title)}</h2><small>${esc(open.date || '')} · ${readingMinutes(open.body)} 分钟阅读 · ${(open.tags || []).map((t) => '#' + esc(t)).join(' ')}</small></header><div class="md">${md(open.body)}</div>
        <div class="card-actions"><button class="btn sm ghost" data-ask-note>让 VanBot 总结</button>${open.user ? `<button class="btn sm danger" data-del-note="${open.id}">删除</button>` : ''}</div>`
      : '<p class="muted">从左侧选择一篇文章开始阅读。</p>'}</article>
  </div>`;
  el.querySelectorAll('[data-tag]').forEach((b) => b.onclick = () => { ui.tag = b.dataset.tag; ctx.rerender(); });
  el.querySelectorAll('[data-note]').forEach((b) => b.onclick = () => { ui.note = b.dataset.note; ui.composing = false; ctx.rerender(); });
  el.querySelector('#new-note').onclick = () => { ui.composing = true; ctx.rerender(); };
  const form = el.querySelector('#note-form');
  if (form) { form.body.oninput = () => { el.querySelector('#md-preview').innerHTML = md(form.body.value); };
    form.onsubmit = (e) => { e.preventDefault(); const n = ctx.act.addNote({ title: form.title.value, content: form.body.value, tags: form.tags.value.split(/[,，]/) }); ui.composing = false; ui.note = n.id; ctx.rerender(); };
    el.querySelector('#cancel-note').onclick = () => { ui.composing = false; ctx.rerender(); }; }
  el.querySelector('[data-del-note]')?.addEventListener('click', (e) => { state.notes = state.notes.filter((n) => n.id !== e.target.dataset.delNote); ui.note = null; ctx.save(); ctx.rerender(); });
  el.querySelector('[data-ask-note]')?.addEventListener('click', () => ctx.ask(`用三句话总结这篇笔记并给出延伸阅读建议：\n${open.title}\n${open.body}`));
}

// ---------- 16 专注 ----------
function focus(el, ctx) {
  const { state } = ctx; const p = ctx.pomo;
  el.innerHTML = head('16 · DEEP FOCUS', '番茄钟专注工作台', `已完成 ${state.pomodoro.done} 个番茄。倒计时、待办清单与 WebAudio 程序化环境白噪音。`) + `
  <div class="grid two">
    <section class="panel pomo"><div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="ring-bg"/><circle cx="60" cy="60" r="52" class="ring-fg" id="pomo-ring" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0"/></svg>
      <div class="ring-text"><b id="pomo-clock">--:--</b><small id="pomo-mode">${p.mode === 'break' ? '休息' : '专注'}</small></div></div>
      <div class="card-actions center">${[25, 50, 5].map((m) => `<button class="chip" data-min="${m}">${m} 分钟</button>`).join('')}</div>
      <div class="card-actions center"><button class="btn primary" id="pomo-toggle">${p.running ? '暂停' : '开始专注'}</button><button class="btn ghost" id="pomo-reset">重置</button></div></section>
    <section class="panel"><div class="panel-head"><h2>待办清单</h2><small>${state.todos.filter((t) => !t.done).length} 项未完成</small></div>
      <form class="form row" id="todo-form"><input name="text" placeholder="添加待办，回车保存" required maxlength="120"><button class="btn sm primary">添加</button></form>
      <ul class="todos">${state.todos.map((t) => `<li class="${t.done ? 'done' : ''}"><label><input type="checkbox" data-todo="${t.id}" ${t.done ? 'checked' : ''}><span>${esc(t.text)}</span></label><button class="x" data-del-todo="${t.id}" aria-label="删除">×</button></li>`).join('') || '<li class="muted">清单为空，享受当下。</li>'}</ul></section>
  </div>
  <section class="panel"><div class="panel-head"><h2>环境白噪音合成器</h2><small>纯 WebAudio 实时程序化合成，零音频文件</small></div>
    <div class="mixer">${[['rain', '🌧 雨声'], ['brown', '🟤 棕噪音'], ['fire', '🔥 篝火']].map(([k, n]) => `<div class="mix ${ambientOn(k) ? 'on' : ''}"><button class="btn" data-amb="${k}">${n}</button><input type="range" min="0" max="1" step="0.01" value="0.5" data-vol="${k}" aria-label="${n} 音量"></div>`).join('')}</div></section>`;
  ctx.tickPomo();
  el.querySelectorAll('[data-min]').forEach((b) => b.onclick = () => ctx.act.startPomodoro(+b.dataset.min));
  el.querySelector('#pomo-toggle').onclick = () => p.running ? ctx.pausePomo() : (p.remaining > 0 ? ctx.resumePomo() : ctx.act.startPomodoro(state.pomodoro.minutes || 25));
  el.querySelector('#pomo-reset').onclick = () => ctx.resetPomo();
  el.querySelector('#todo-form').onsubmit = (e) => { e.preventDefault(); ctx.act.addTodo(e.target.text.value); };
  el.querySelectorAll('[data-todo]').forEach((c) => c.onchange = () => ctx.act.toggleTodo(c.dataset.todo));
  el.querySelectorAll('[data-del-todo]').forEach((b) => b.onclick = () => { state.todos = state.todos.filter((t) => t.id !== b.dataset.delTodo); ctx.save(); ctx.rerender(); });
  el.querySelectorAll('[data-amb]').forEach((b) => b.onclick = () => { const on = toggleAmbient(b.dataset.amb, +el.querySelector(`[data-vol="${b.dataset.amb}"]`).value); b.parentElement.classList.toggle('on', on); });
  el.querySelectorAll('[data-vol]').forEach((r) => r.oninput = () => setAmbientVolume(r.dataset.vol, +r.value));
}

// ---------- 11/17/18 工具箱 ----------
function toolbox(el, ctx) {
  el.innerHTML = head('11 · 17 · 18', '开发者工具箱', '瑞士军刀、探针接入代码生成器与 Prompt 百宝箱，全部在浏览器本地运行。') + `
  <div class="grid two">
    <section class="panel"><div class="panel-head"><h2>JSON 格式化 / 校验</h2></div><textarea id="json-in" rows="6" placeholder='{"hello":"vancats"}'></textarea>
      <div class="card-actions"><button class="btn sm primary" data-json="2">格式化</button><button class="btn sm" data-json="0">压缩</button><span id="json-msg" class="muted sm"></span></div></section>
    <section class="panel"><div class="panel-head"><h2>时间戳转换</h2><small id="now-ts"></small></div>
      <div class="form row"><input id="ts-in" placeholder="时间戳（秒/毫秒）或日期 2026-12-31 23:59"><button class="btn sm primary" id="ts-go">转换</button></div><pre class="out" id="ts-out">—</pre></section>
    <section class="panel"><div class="panel-head"><h2>Base64 / URL 编解码</h2></div><textarea id="enc-in" rows="3" placeholder="输入文本"></textarea>
      <div class="card-actions">${[['b64e', 'Base64 编码'], ['b64d', 'Base64 解码'], ['urle', 'URL 编码'], ['urld', 'URL 解码']].map(([k, n]) => `<button class="btn sm" data-enc="${k}">${n}</button>`).join('')}</div><pre class="out" id="enc-out">—</pre></section>
    <section class="panel"><div class="panel-head"><h2>Hash / UUID 生成</h2></div><input id="hash-in" placeholder="输入要计算摘要的文本">
      <div class="card-actions"><button class="btn sm" data-hash="SHA-1">SHA-1</button><button class="btn sm" data-hash="SHA-256">SHA-256</button><button class="btn sm" data-hash="SHA-512">SHA-512</button><button class="btn sm primary" id="uuid-go">UUID v4</button></div><pre class="out" id="hash-out">—</pre></section>
  </div>
  <section class="panel"><div class="panel-head"><h2>11 · 一行式探针接入生成器</h2><small>新子站 30 秒接入 VanPulse</small></div>
    <div class="form row"><input id="probe-slug" placeholder="子站代号，如 blog" value="blog" maxlength="40"><input id="probe-event" placeholder="自定义事件名" value="cta_click" maxlength="40"></div>
    <pre class="out code" id="probe-code"></pre><div class="card-actions"><button class="btn sm primary" id="probe-copy">复制接入代码</button></div></section>
  <section class="panel"><div class="panel-head"><h2>17 · 代码片段与 Prompt 百宝箱</h2></div>
    <div class="grid cards snippets">${SNIPPETS.map((s, i) => `<div class="snippet"><div><b>${esc(s.title)}</b><em class="badge mono">${s.kind === 'prompt' ? 'PROMPT' : 'CODE'}</em></div><code>${esc(s.text)}</code><div class="card-actions"><button class="btn sm" data-snip-copy="${i}">复制</button>${s.kind === 'prompt' ? `<button class="btn sm primary" data-snip-ask="${i}">发送至 VanBot</button>` : ''}</div></div>`).join('')}</div></section>`;
  const $ = (s) => el.querySelector(s);
  const nowTick = () => { const n = $('#now-ts'); if (n) n.textContent = `当前 ${Math.floor(Date.now() / 1000)}`; }; nowTick(); ctx.every('toolbox', nowTick, 1000);
  el.querySelectorAll('[data-json]').forEach((b) => b.onclick = () => { const i = $('#json-in'); try { i.value = JSON.stringify(JSON.parse(i.value), null, +b.dataset.json || undefined); $('#json-msg').textContent = '✓ 合法 JSON'; } catch (e) { $('#json-msg').textContent = '✗ ' + e.message; } });
  $('#ts-go').onclick = () => { const v = $('#ts-in').value.trim(); const n = /^\d+$/.test(v) ? (v.length <= 10 ? +v * 1000 : +v) : Date.parse(v.replace(' ', 'T')); const d = new Date(n);
    $('#ts-out').textContent = isNaN(d) ? '无法解析' : `本地时间：${d.toLocaleString('zh-CN', { hour12: false })}\nISO 8601：${d.toISOString()}\n秒：${Math.floor(n / 1000)}\n毫秒：${n}`; };
  el.querySelectorAll('[data-enc]').forEach((b) => b.onclick = () => { const v = $('#enc-in').value; try { $('#enc-out').textContent = { b64e: () => b64encode(v), b64d: () => b64decode(v), urle: () => encodeURIComponent(v), urld: () => decodeURIComponent(v) }[b.dataset.enc](); } catch (e) { $('#enc-out').textContent = '✗ ' + e.message; } });
  el.querySelectorAll('[data-hash]').forEach((b) => b.onclick = async () => { $('#hash-out').textContent = `${b.dataset.hash}\n${await digest(b.dataset.hash, $('#hash-in').value)}`; });
  $('#uuid-go').onclick = () => { $('#hash-out').textContent = Array.from({ length: 3 }, uuid).join('\n'); };
  const gen = () => { const slug = slugify($('#probe-slug').value) || 'my-site', ev = slugify($('#probe-event').value).replace(/-/g, '_') || 'custom_event';
    $('#probe-code').textContent = window.VanProbe?.getEmbedSnippet?.(slug) || `<!-- VanPulse 探针：放进 ${slug} 的 <head> -->\n<script defer src="https://vancats.me/sdk/van-probe.js" data-site="${slug}" data-endpoint="https://vancats.me/api/telemetry"></script>\n\n<!-- 自定义埋点 -->\n<script>\n  document.addEventListener('click', (e) => {\n    if (e.target.closest('[data-track]')) window.VanProbe?.track('${ev}', { label: e.target.textContent.trim() });\n  });\n</script>`;
    if (window.VanProbe?.getEmbedSnippet) $('#probe-code').textContent += `\n\n// 自定义事件\nwindow.VanProbe?.track('${ev}', { from: '${slug}' });`; };
  gen(); $('#probe-slug').oninput = gen; $('#probe-event').oninput = gen;
  $('#probe-copy').onclick = () => copyText($('#probe-code').textContent).then(() => ctx.act.notify('接入代码已复制', 'ok'));
  el.querySelectorAll('[data-snip-copy]').forEach((b) => b.onclick = () => copyText(SNIPPETS[+b.dataset.snipCopy].text).then(() => ctx.act.notify('已复制', 'ok')));
  el.querySelectorAll('[data-snip-ask]').forEach((b) => b.onclick = () => ctx.ask(SNIPPETS[+b.dataset.snipAsk].text));
}

// ---------- 14 短链 ----------
function links(el, ctx) {
  const { state } = ctx; const base = isLocalEnv() ? location.origin : 'https://vancats.me';
  el.innerHTML = head('14 · ROUTER', '短链与子站路由中心', `<code>${esc(base)}/go/&lt;slug&gt;</code> 映射到任意子站或外部地址，统计点击次数。`) + `
  <section class="panel"><form class="form row" id="link-form"><input name="slug" placeholder="短链代号，如 cat" required maxlength="40" pattern="[A-Za-z0-9-]+"><input name="target" placeholder="目标：https://… 或 /arcade/" required list="link-targets"><datalist id="link-targets">${SITES.map((s) => `<option value="${siteUrl(s, 'online')}">${esc(s.name)}</option>`).join('')}</datalist><button class="btn sm primary">创建短链</button></form></section>
  <section class="panel"><table class="table"><thead><tr><th>短链</th><th>目标</th><th>点击</th><th></th></tr></thead><tbody>
    ${state.shortlinks.map((l) => `<tr><td><code>/go/${esc(l.slug)}</code></td><td class="ellipsis">${esc(l.target)}</td><td>${l.clicks || 0}</td><td class="actions"><button class="btn sm" data-lcopy="${esc(l.slug)}">复制</button><button class="btn sm ghost" data-lopen="${esc(l.slug)}">访问</button><button class="x" data-ldel="${esc(l.slug)}" aria-label="删除">×</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">暂无短链</td></tr>'}</tbody></table></section>`;
  el.querySelector('#link-form').onsubmit = (e) => { e.preventDefault(); const f = new FormData(e.target); if (ctx.act.createShortlink({ slug: f.get('slug'), target: f.get('target') })) ctx.rerender(); };
  el.querySelectorAll('[data-lcopy]').forEach((b) => b.onclick = () => copyText(`${base}/go/${b.dataset.lcopy}`).then(() => ctx.act.notify('短链已复制', 'ok')));
  el.querySelectorAll('[data-lopen]').forEach((b) => b.onclick = () => ctx.followShortlink(b.dataset.lopen, true));
  el.querySelectorAll('[data-ldel]').forEach((b) => b.onclick = () => { state.shortlinks = state.shortlinks.filter((l) => l.slug !== b.dataset.ldel); ctx.save(); ctx.rerender(); });
}

// ---------- 15 护照 ----------
function passport(el, ctx) {
  const a = ctx.state.achievements, n = Object.keys(a).length;
  el.innerHTML = head('15 · MEOW PASSPORT', '跨站喵星护照', `已点亮 ${n} / ${ACHIEVEMENTS.length} 枚徽章。子站通过 VanProbe 上报的事件会自动盖章。`) +
    `<div class="progress"><i style="width:${n / ACHIEVEMENTS.length * 100}%"></i></div><div class="grid badges">${ACHIEVEMENTS.map((b) => `<div class="badge-card ${a[b.id] ? 'lit' : ''}"><span>${b.icon}</span><b>${b.name}</b><small>${b.desc}</small><em>${a[b.id] ? '已点亮 · ' + fmtDate(a[b.id]) : b.site ? `<button class="btn sm ghost" data-split="${b.site}">前往点亮</button>` : '未解锁'}</em></div>`).join('')}</div>`;
}

// ---------- 19 编年史 ----------
function timeline(el) {
  el.innerHTML = head('19 · CHRONICLE', 'VanCats 数字编年史', '从 MCP 实验到原生 macOS 套件，再到子站矩阵与 Nexus 操作系统。') +
    `<ol class="chrono">${TIMELINE.map((t) => `<li class="k-${t.kind}"><time>${t.date}</time><div><b>${esc(t.title)}</b><p>${esc(t.desc)}</p></div></li>`).join('')}</ol>`;
}

// ---------- 20 留言板 ----------
function guestbook(el, ctx) {
  const items = ctx.guestItems();
  el.innerHTML = head('20 · GUESTBOOK', '赛博访客留言板', '留言同时写入 <code>/api/guestbook</code> 与本地。开启弹幕后会在顶部轻量飘屏。',
    `<div class="head-actions"><label class="switch"><input type="checkbox" id="dm-toggle" ${ctx.state.danmaku ? 'checked' : ''}><span>顶部弹幕</span></label></div>`) + `
  <section class="panel"><form class="form row" id="gb-form"><input name="name" placeholder="昵称" maxlength="24" required><input name="message" placeholder="说点什么…（≤140 字）" maxlength="140" required class="grow"><button class="btn sm primary">发送</button></form></section>
  <ul class="guest">${items.map((g) => `<li><b>${esc(g.name)}</b><p>${esc(g.message)}</p><small>${g.ts ? ago(g.ts) : ''}${g.local ? ' · 本地' : ''}</small></li>`).join('') || '<li class="muted">还没有留言，来做第一个吧。</li>'}</ul>`;
  el.querySelector('#dm-toggle').onchange = (e) => ctx.setDanmaku(e.target.checked);
  el.querySelector('#gb-form').onsubmit = (e) => { e.preventDefault(); const f = new FormData(e.target); ctx.postGuest(String(f.get('name')), String(f.get('message'))); };
  if (!ctx.guestLoaded) ctx.loadGuest();
}

// ---------- 21 CLI 终端 ----------
function terminal(el, ctx) {
  el.innerHTML = head('21 · MATRIX CLI', '极客命令行终端', '纯键盘操控整个平台。输入 <code>help</code> 查看命令，<kbd>↑</kbd><kbd>↓</kbd> 翻阅历史。') + `
  <div class="themes">${THEMES.map((t) => `<button class="theme-chip t-${t.id} ${ctx.state.theme === t.id ? 'on' : ''}" data-theme-set="${t.id}"><i></i>${t.name}</button>`).join('')}</div>
  <section class="term" id="term"><div class="term-out" id="term-out">${ctx.termLog.join('')}</div><label class="term-line"><span>van@nexus:~$</span><input id="term-in" autocomplete="off" spellcheck="false" aria-label="终端输入"></label></section>`;
  el.querySelectorAll('[data-theme-set]').forEach((b) => b.onclick = () => { ctx.act.setTheme(b.dataset.themeSet); ctx.rerender(); });
  const inp = el.querySelector('#term-in'), out = el.querySelector('#term-out'); let hi = ctx.termHist.length;
  out.scrollTop = out.scrollHeight; setTimeout(() => inp.focus(), 30);
  el.querySelector('#term').onclick = () => inp.focus();
  inp.onkeydown = async (e) => {
    if (e.key === 'ArrowUp') { hi = Math.max(0, hi - 1); inp.value = ctx.termHist[hi] || ''; e.preventDefault(); }
    else if (e.key === 'ArrowDown') { hi = Math.min(ctx.termHist.length, hi + 1); inp.value = ctx.termHist[hi] || ''; e.preventDefault(); }
    else if (e.key === 'Enter') { const cmd = inp.value.trim(); inp.value = ''; if (!cmd) return; ctx.termHist.push(cmd); hi = ctx.termHist.length;
      const res = await ctx.runCommand(cmd); if (res === '__clear__') ctx.termLog.length = 0; else ctx.termLog.push(`<p><span class="pr">van@nexus:~$</span> ${esc(cmd)}</p>`, `<pre>${res}</pre>`);
      if (ctx.termLog.length > 200) ctx.termLog.splice(0, 40);
      if (document.contains(out)) { out.innerHTML = ctx.termLog.join(''); out.scrollTop = out.scrollHeight; } }
  };
}

// ---------- 23/24 双云 + 数据 ----------
function infra(el, ctx) {
  const { state } = ctx; const chk = ctx.infraCheck || {};
  const rows = [{ host: 'vancats.me / www', target: 'Cloudflare Pages · hub/ + Pages Functions /api/*', path: '/', key: 'hub' },
    ...SITES.map((s) => ({ host: s.noSubdomain ? `vancats.me/${s.slug}/` : `${s.slug}.vancats.me`, target: `${s.host === '主站子路径' ? 'Cloudflare Pages 子路径' : s.host + ' · 目录 ' + s.slug + '/'}`, path: `/${s.slug}/`, key: s.slug }))];
  const cmds = [['统一构建', 'npm run build'], ['本地全栈预览', 'npm run dev'], ['Cloudflare 预检', './deploy/deploy-cloudflare.sh --dry-run'], ['Cloudflare 发布', './deploy/deploy-cloudflare.sh'], ['Netlify 预检', './deploy/deploy-netlify.sh --dry-run'], ['Netlify 发布', './deploy/deploy-netlify.sh']];
  el.innerHTML = head('24 · 23', '双云架构 · 发布面板 · 数据快照', 'Cloudflare Pages 托管主站与 API，Netlify 保持 travel / pbz 生产流水线；同一个 <code>dist/</code> 两朵云即插即用。') + `
  <section class="panel"><div class="panel-head"><h2>域名路由映射</h2><div class="seg" role="group" aria-label="链接模式">${[['auto', '自动'], ['local', '本地路径'], ['online', '线上子域名']].map(([k, n]) => `<button class="${state.urlMode === k ? 'on' : ''}" data-urlmode="${k}">${n}</button>`).join('')}</div></div>
    <table class="table"><thead><tr><th>域名</th><th>托管 / 目录</th><th>本地路径</th><th>配置检查</th></tr></thead><tbody>${rows.map((r) => `<tr><td><code>${r.host}</code></td><td>${esc(r.target)}</td><td><code>${r.path}</code></td><td>${chk[r.key] == null ? '<span class="muted">—</span>' : `<span class="pill ${chk[r.key] ? 'ok' : 'bad'}">${chk[r.key] ? '✓ 可达' : '✗ 缺失'}</span>`}</td></tr>`).join('')}
      ${['api/health', 'sdk/van-probe.js'].map((k) => `<tr><td><code>/${k}</code></td><td>${k.startsWith('api') ? 'Pages Functions / Netlify Functions' : 'VanPulse SDK（CORS *）'}</td><td><code>/${k}</code></td><td>${chk[k] == null ? '<span class="muted">—</span>' : `<span class="pill ${chk[k] ? 'ok' : 'bad'}">${chk[k] ? '✓ 可达' : '✗ 缺失'}</span>`}</td></tr>`).join('')}</tbody></table>
    <div class="card-actions"><button class="btn primary" id="infra-check">运行配置检查</button></div></section>
  <div class="grid two">
    <section class="panel"><div class="panel-head"><h2>一键发布</h2><small>在 van-website/ 目录执行</small></div>
      <ul class="cmds">${cmds.map(([n, c]) => `<li><span>${n}</span><code>${c}</code><button class="btn sm" data-copy="${c}">复制</button></li>`).join('')}</ul></section>
    <section class="panel"><div class="panel-head"><h2>23 · 全量数据快照</h2></div>
      <p class="muted">包含收藏、笔记、待办、短链、告警规则、护照、维护公告、留言与主题等全部本地数据。</p>
      <div class="card-actions"><button class="btn primary" id="export-btn">导出 JSON 快照</button><label class="btn">导入恢复<input type="file" accept="application/json,.json" id="import-file" hidden></label><button class="btn danger ghost" id="reset-btn">重置为默认</button></div></section>
  </div>`;
  el.querySelectorAll('[data-urlmode]').forEach((b) => b.onclick = () => { state.urlMode = b.dataset.urlmode; ctx.save(); ctx.act.notify(`链接模式：${b.textContent}`, 'ok'); ctx.rerender(); });
  el.querySelector('#infra-check').onclick = () => ctx.runInfraCheck();
  el.querySelector('#export-btn').onclick = () => ctx.act.exportBackup();
  el.querySelector('#import-file').onchange = (e) => e.target.files[0] && ctx.importBackup(e.target.files[0]);
  el.querySelector('#reset-btn').onclick = () => confirm('确定清空全部本地数据并恢复默认？建议先导出快照。') && ctx.resetState();
}

const RENDER = { home, matrix, pulse, uptime, github, garden, focus, toolbox, links, passport, timeline, guestbook, terminal, infra };
export const PLUS_VIEWS = ['topology', 'digest', 'vault', 'poster', 'rss', 'scratch', 'nomad', 'audit'];
export function renderView(id, el, ctx) {
  if (!PLUS_VIEWS.includes(id)) return RENDER[id]?.(el, ctx);
  // 扩展包由 plus-pack.js 渲染；未就绪时先占位，它加载后会主动重绘 .view.active
  let done = false;
  try { done = window.VanPlusBridge?.renderView?.(id, el, ctx) === true; } catch (e) { console.warn('[plus-pack]', e); }
  if (!done) el.innerHTML = head('NEXUS PLUS', VIEWS.find((v) => v.id === id)?.name || id, '扩展模块加载中……若长时间无响应，请刷新页面。');
}
