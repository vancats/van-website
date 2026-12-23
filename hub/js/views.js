// VanCats 主站 5 大核心视图：home / monitor / notes / tools / bot
import { SITES, APPS, LABS, siteUrl } from './catalog.js';
import {
  esc, md, readingMinutes, fmtTime, ago, copyText, downloadFile,
  b64encode, b64decode, digest, uuid, slugify,
  deriveVaultKey, sealVaultBox, openVaultBox,
  findHexColors, FX_FALLBACK, convertFx, runSiteAudit,
  toggleAmbient, ambientOn,
} from './tools.js';

export const VIEWS = [
  { id: 'home', name: '概览' },
  { id: 'monitor', name: '监控' },
  { id: 'notes', name: '笔记' },
  { id: 'tools', name: '工具' },
  { id: 'bot', name: 'VanBot' },
];

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const siteName = (slug) => (slug === 'hub' ? '主站 Hub' : SITES.find((s) => s.slug === slug)?.name || slug);

let viewCleanups = [];
export function cleanupView() {
  viewCleanups.splice(0).forEach((fn) => { try { fn(); } catch {} });
}
const onCleanup = (fn) => viewCleanups.push(fn);

export function evRow(e) {
  const detail = e.type === 'error'
    ? (e.message || '运行时异常')
    : e.type === 'vitals'
      ? Object.entries(e.metrics || {}).map(([k, v]) => `${k.toUpperCase()} ${k === 'cls' ? Number(v).toFixed(3) : Math.round(v) + 'ms'}`).join(' · ')
      : e.name || e.path || e.type || 'event';
  const cls = e.type === 'error' ? 'pill err' : 'tag';
  return `<li><time>${fmtTime(e.ts || Date.now())}</time><span class="${cls}">${esc(e.site || 'hub')}</span><span>${esc(detail)}</span></li>`;
}

// =====================================================================
// 1. HOME — 极简个人门户与作品启动台
// =====================================================================
function renderHome(el, ctx) {
  const { state, ui } = ctx;
  const probeResults = state.probe?.results || [];
  const siteProbes = SITES.map((s) => probeResults.find((r) => r.slug === s.slug)).filter(Boolean);
  const onlineN = siteProbes.filter((r) => r.ok).length;
  const lats = siteProbes.filter((r) => r.ok && typeof r.latencyMs === 'number').map((r) => r.latencyMs);
  const avgMs = lats.length ? Math.round(lats.reduce((a, b) => a + b, 0) / lats.length) : null;

  const pillDot = !siteProbes.length ? '' : onlineN === SITES.length ? 'ok' : onlineN > 0 ? 'warn' : 'err';
  const pillText = !siteProbes.length
    ? '正在探测站点状态…'
    : `${onlineN}/${SITES.length} 站点在线${avgMs != null ? ` · 平均 ${avgMs}ms` : ''}`;

  const categories = ['全部', '网站', '游戏', '创作'];
  const curCat = categories.includes(ui.siteFilter) ? ui.siteFilter : '全部';
  const filteredSites = curCat === '全部' ? SITES : SITES.filter((s) => s.tag === curCat);

  const ghRepos = (ctx.github?.repos || []).slice(0, 6);
  const ghMeta = ctx.github ? `${ctx.github.source}` : '正在加载 GitHub 动态…';

  el.innerHTML = `
    <section class="hero">
      <div class="hero-body">
        <h1>VanCats</h1>
        <p>独立开发者与工具作者 — 个人站点矩阵、原生 macOS 工具与开源实验。</p>
      </div>
      <div class="hero-meta">
        <button class="status-pill" type="button" id="home-health" title="点击进入实时监控">
          <span class="dot ${pillDot}"></span>
          <span>${esc(pillText)}</span>
        </button>
        <div class="hero-actions">
          <button class="btn sm" type="button" data-palette>搜索 <kbd>⌘K</kbd></button>
          <button class="btn sm primary" type="button" data-bot>✦ VanBot</button>
        </div>
      </div>
    </section>

    <section class="sec">
      <div class="sec-head">
        <h2>我的网站 <span class="muted num">${SITES.length}</span></h2>
        <div class="filter-bar" role="tablist" aria-label="站点分类">
          ${categories.map((c) => `<button type="button" class="chip${c === curCat ? ' on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>
      </div>
      <div class="grid-3">
        ${filteredSites.map((s) => {
          const p = probeResults.find((r) => r.slug === s.slug);
          const dotCls = !p ? '' : p.ok ? 'ok' : 'err';
          const lat = !p ? '—' : p.ok && p.latencyMs != null ? `${p.latencyMs}ms` : '离线';
          const url = siteUrl(s, state.urlMode);
          return `<article class="site-card">
            <div class="site-head">
              <div class="site-name"><span class="dot ${dotCls}"></span><span>${esc(s.name)}</span></div>
              <span class="latency">${esc(lat)}</span>
            </div>
            <div class="site-host">${esc(s.subdomain)}.vancats.me</div>
            <p class="site-desc">${esc(s.desc)}</p>
            <div class="site-actions">
              <button class="btn sm" type="button" data-split="${esc(s.slug)}">预览</button>
              <a class="btn sm ghost" href="${esc(url)}" target="_blank" rel="noopener">访问 ↗</a>
            </div>
          </article>`;
        }).join('')}
      </div>
    </section>

    <section class="sec">
      <div class="sec-head">
        <h2>macOS 工具 <span class="muted num">${APPS.length}</span></h2>
        <span class="muted">原生 Swift · 零依赖</span>
      </div>
      <div class="grid-2">
        ${APPS.map((a) => `<article class="app-card">
          <div class="app-head">
            <h3>${esc(a.name)}</h3>
            <div class="row">
              <span class="tag">v${esc(a.version)}</span>
              <a class="btn sm ghost" href="${esc(a.repo)}" target="_blank" rel="noopener">GitHub ↗</a>
            </div>
          </div>
          <p class="app-desc">${esc(a.desc)}</p>
          <ul class="app-highlights">${a.highlights.map((h) => `<li class="tag">${esc(h)}</li>`).join('')}</ul>
          <div class="cmd-line">
            <code>${esc(a.install)}</code>
            <button class="btn sm" type="button" data-copy="${esc(a.install)}">复制</button>
          </div>
        </article>`).join('')}
      </div>
    </section>

    <section class="sec">
      <div class="sec-head">
        <h2>开源项目与 GitHub 动态</h2>
        <span class="muted">${esc(ghMeta)}</span>
      </div>
      <div class="repo-list">
        ${LABS.map((l) => `<div class="repo-row">
          <div class="repo-main">
            <strong>${esc(l.name)}</strong>
            <span>${esc(l.desc)}</span>
          </div>
          <div class="repo-meta">
            <span class="tag">${esc(l.tag)}</span>
            ${l.repo
              ? `<a class="btn sm ghost" href="${esc(l.repo)}" target="_blank" rel="noopener">GitHub ↗</a>`
              : `<button class="btn sm ghost" type="button" data-copy="${esc(l.install)}">复制命令</button>`}
          </div>
        </div>`).join('')}
        ${ghRepos.map((r) => `<a class="repo-row" href="${esc(r.html_url || '#')}" target="_blank" rel="noopener">
          <div class="repo-main">
            <strong>${esc(r.name)}</strong>
            <span>${esc(r.description || '无描述')}</span>
          </div>
          <div class="repo-meta">
            ${r.language ? `<span class="tag">${esc(r.language)}</span>` : ''}
            ${r.stargazers_count ? `<span>★ ${r.stargazers_count}</span>` : ''}
            <span>${r.pushed_at || r.updated_at ? esc(ago(r.pushed_at || r.updated_at)) : ''}</span>
          </div>
        </a>`).join('')}
      </div>
    </section>
  `;

  $('#home-health', el).onclick = () => ctx.act.navigateView('monitor');
  $$('[data-cat]', el).forEach((b) => {
    b.onclick = () => { ui.siteFilter = b.dataset.cat; renderHome(el, ctx); };
  });
}

// =====================================================================
// 2. MONITOR — 实时监控与站点体检
// =====================================================================
function renderMonitor(el, ctx) {
  const { state, ui } = ctx;
  const snap = ctx.lastSnapshot || { totals: { pv: 0, uv: 0, online: 0, errors: 0 }, bySite: {}, recentEvents: [] };
  const probeResults = state.probe?.results || [];
  const targets = [{ slug: 'hub', name: '主站 Hub', host: 'vancats.me' }, ...SITES.map((s) => ({ slug: s.slug, name: s.name, host: `${s.subdomain}.vancats.me` }))];
  const onlineN = probeResults.filter((r) => r.ok).length;
  const lats = probeResults.filter((r) => r.ok && typeof r.latencyMs === 'number').map((r) => r.latencyMs);
  const avgMs = lats.length ? Math.round(lats.reduce((a, b) => a + b, 0) / lats.length) : null;
  const errors = ctx.collectErrors();
  const events = (snap.recentEvents || []).slice(0, 30);

  // 聚合真实 Core Web Vitals
  const vitalsVals = { ttfb: [], fcp: [], lcp: [], cls: [] };
  for (const s of Object.values(snap.bySite || {})) {
    const v = s?.vitals || {};
    for (const k of Object.keys(vitalsVals)) if (typeof v[k] === 'number' && Number.isFinite(v[k])) vitalsVals[k].push(v[k]);
  }
  const avgVital = (k) => {
    const arr = vitalsVals[k]; if (!arr.length) return '—';
    const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
    return k === 'cls' ? avg.toFixed(3) : `${Math.round(avg)}ms`;
  };

  const audits = ui.audits || {};
  const probeSnippet = (slug) => `<script defer src="https://vancats.me/sdk/van-probe.js" data-site="${esc(slug || 'my-site')}"></script>`;

  el.innerHTML = `
    <div class="view-head">
      <div>
        <h1>实时监控</h1>
        <p class="lead">真实站点拨测、安全头与 SEO 体检、Core Web Vitals 与前端异常追踪。</p>
      </div>
      <div class="row">
        <button class="btn sm primary" type="button" id="mon-probe">重新拨测</button>
        <button class="btn sm" type="button" id="mon-refresh">刷新遥测</button>
      </div>
    </div>

    <div class="kpi-strip">
      <div class="kpi-item">
        <span class="kpi-label">在线站点</span>
        <span class="kpi-val">${probeResults.length ? `${onlineN}/${probeResults.length}` : '—'}</span>
        <span class="kpi-sub">${state.probe?.at ? `更新于 ${ago(state.probe.at)}` : '尚未拨测'}</span>
      </div>
      <div class="kpi-item">
        <span class="kpi-label">平均延迟</span>
        <span class="kpi-val">${avgMs != null ? `${avgMs} ms` : '—'}</span>
        <span class="kpi-sub">来源 /api/probe</span>
      </div>
      <div class="kpi-item">
        <span class="kpi-label">真实累计 PV</span>
        <span class="kpi-val">${snap.totals?.pv ?? 0}</span>
        <span class="kpi-sub">UV ${snap.totals?.uv ?? 0} · 在线 ${snap.totals?.online ?? 0}</span>
      </div>
      <div class="kpi-item">
        <span class="kpi-label">前端异常</span>
        <span class="kpi-val">${errors.length}</span>
        <span class="kpi-sub">${errors.length ? `最近 ${ago(errors[0].ts)}` : '运行正常'}</span>
      </div>
    </div>

    <section class="sec">
      <div class="sec-head">
        <h2>站点可用性与安全体检</h2>
        <span class="muted">点击「体检」实时检查安全头、SEO 与探针挂载</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>站点</th><th>状态</th><th>HTTP</th><th>延迟</th><th>探针活跃</th><th>操作</th></tr>
          </thead>
          <tbody>
            ${targets.map((t) => {
              const p = probeResults.find((r) => r.slug === t.slug);
              const s = snap.bySite?.[t.slug];
              const pill = !p ? '<span class="pill">待测</span>' : p.ok ? '<span class="pill ok">在线</span>' : '<span class="pill err">离线</span>';
              const a = audits[t.slug];
              const auditRow = a ? `<tr><td colspan="6" style="padding:0">${renderAuditInline(a)}</td></tr>` : '';
              return `<tr>
                <td><strong>${esc(t.name)}</strong> <span class="muted mono" style="font-size:11.5px">${esc(t.host)}</span></td>
                <td>${pill}</td>
                <td class="mono">${p?.status || '—'}</td>
                <td class="mono">${p?.ok && p.latencyMs != null ? `${p.latencyMs} ms` : '—'}</td>
                <td class="muted">${s?.lastSeen ? esc(ago(s.lastSeen)) : '—'}</td>
                <td>
                  <div class="row">
                    <button class="btn sm" type="button" data-audit="${esc(t.slug)}">${a === 'loading' ? '体检中…' : '一键体检'}</button>
                    ${t.slug !== 'hub' ? `<button class="btn sm ghost" type="button" data-split="${esc(t.slug)}">预览</button>` : ''}
                  </div>
                </td>
              </tr>${auditRow}`;
            }).join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="sec grid-2">
      <div class="panel">
        <div class="panel-head">
          <h2>访问事件流 & Core Web Vitals</h2>
          <span class="muted mono" style="font-size:11.5px">TTFB ${avgVital('ttfb')} · FCP ${avgVital('fcp')} · LCP ${avgVital('lcp')} · CLS ${avgVital('cls')}</span>
        </div>
        ${events.length
          ? `<ul class="log-list" id="event-stream">${events.map(evRow).join('')}</ul>`
          : '<div class="empty-state">暂无真实访问事件，浏览任意子站后自动采集。</div>'}
      </div>

      <div class="panel">
        <div class="panel-head">
          <h2>前端异常雷达</h2>
          <span class="muted num">${errors.length} 条</span>
        </div>
        ${errors.length
          ? `<ul class="log-list">${errors.slice(0, 15).map((e) => {
              const prompt = `请帮我诊断这个前端报错并给出修复思路：\n站点：${e.site || 'hub'}\n错误：${e.message || '未知错误'}\n堆栈：${(e.stack || '').slice(0, 400)}`;
              return `<li style="justify-content:space-between;align-items:center">
                <div style="min-width:0;flex:1">
                  <div class="row"><time>${fmtTime(e.ts)}</time><span class="pill err">${esc(e.site || 'hub')}</span></div>
                  <div class="mono" style="font-size:12px;margin-top:3px;word-break:break-word">${esc(e.message || '未知异常')}</div>
                </div>
                <button class="btn sm" type="button" data-ask="${esc(prompt)}">VanBot 诊断</button>
              </li>`;
            }).join('')}</ul>`
          : '<div class="empty-state">当前无前端异常记录。</div>'}
      </div>
    </section>

    <details class="panel">
      <summary style="cursor:pointer;font-weight:550;font-size:13.5px">告警规则与探针接入（${state.alertRules.length} 条规则）</summary>
      <div style="margin-top:16px" class="grid-2">
        <div>
          <h3 style="margin-bottom:10px">阈值告警与 Webhook</h3>
          <div>
            ${state.alertRules.map((r) => `<div class="alert-row">
              <span><strong>${esc(r.site === '*' ? '全站' : siteName(r.site))}</strong> · ${r.metric === 'errors' ? '错误数' : '延迟'} &gt; ${r.threshold}${r.metric === 'errors' ? '' : 'ms'} <span class="tag">${esc(r.channel)}</span></span>
              <div class="row">
                <button class="btn sm ghost" type="button" data-test-rule="${esc(r.id)}">测试</button>
                <button class="btn sm danger" type="button" data-del-rule="${esc(r.id)}">删除</button>
              </div>
            </div>`).join('') || '<p class="muted">暂无告警规则</p>'}
          </div>
          <form id="rule-form" class="form-grid" style="margin-top:12px">
            <div class="field">
              <label>站点</label>
              <select name="site">
                <option value="*">全部站点</option>
                <option value="hub">主站 Hub</option>
                ${SITES.map((s) => `<option value="${esc(s.slug)}">${esc(s.name)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>指标</label>
              <select name="metric"><option value="latency">延迟 (ms)</option><option value="errors">错误数</option></select>
            </div>
            <div class="field">
              <label>阈值</label>
              <input name="threshold" type="number" min="1" value="1500" required>
            </div>
            <div class="field">
              <label>通知渠道</label>
              <select name="channel"><option value="feishu">飞书</option><option value="telegram">Telegram</option><option value="discord">Discord</option></select>
            </div>
            <div class="field" style="grid-column:1/-1">
              <label>Webhook URL（可选，支持 https://）</label>
              <input name="webhook" type="url" placeholder="https://open.feishu.cn/open-apis/bot/v2/hook/...">
            </div>
            <div style="grid-column:1/-1"><button class="btn sm primary" type="submit">添加规则</button></div>
          </form>
        </div>

        <div>
          <h3 style="margin-bottom:10px">一行式探针接入（van-probe.js）</h3>
          <div class="field" style="margin-bottom:10px">
            <label>站点标识 (data-site)</label>
            <input id="probe-slug" value="my-site" placeholder="例如 blog">
          </div>
          <div class="cmd-line">
            <code id="probe-code">${esc(probeSnippet('my-site'))}</code>
            <button class="btn sm" type="button" id="probe-copy">复制</button>
          </div>
          <p class="muted" style="font-size:12px;margin-top:10px">自动采集 PV、Core Web Vitals（TTFB/FCP/LCP/CLS）与未捕获异常，零依赖、不阻塞渲染。</p>
        </div>
      </div>
    </details>
  `;

  $('#mon-probe', el).onclick = () => ctx.act.probeAllSites();
  $('#mon-refresh', el).onclick = () => ctx.refreshTelemetry().then(() => ctx.act.notify('遥测已刷新', 'ok'));

  $$('[data-audit]', el).forEach((b) => {
    b.onclick = async () => {
      const slug = b.dataset.audit;
      ui.audits ||= {};
      if (ui.audits[slug] && ui.audits[slug] !== 'loading') { delete ui.audits[slug]; renderMonitor(el, ctx); return; }
      ui.audits[slug] = 'loading'; renderMonitor(el, ctx);
      ui.audits[slug] = await runSiteAudit(slug);
      if (el.isConnected) renderMonitor(el, ctx);
    };
  });

  $('#rule-form', el).onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    ctx.act.addAlertRule({
      site: fd.get('site'), metric: fd.get('metric'), threshold: Number(fd.get('threshold')),
      channel: fd.get('channel'), webhook: String(fd.get('webhook') || '').trim(),
    });
  };
  $$('[data-del-rule]', el).forEach((b) => {
    b.onclick = () => { state.alertRules = state.alertRules.filter((r) => r.id !== b.dataset.delRule); ctx.save(); renderMonitor(el, ctx); };
  });
  $$('[data-test-rule]', el).forEach((b) => {
    b.onclick = () => {
      const r = state.alertRules.find((x) => x.id === b.dataset.testRule);
      if (r) ctx.fireAlert(r, { site: r.site === '*' ? 'hub' : r.site, metric: r.metric, value: r.threshold + 1, threshold: r.threshold, ts: Date.now() }, true);
    };
  });

  const slugIn = $('#probe-slug', el), codeEl = $('#probe-code', el);
  slugIn.oninput = () => { codeEl.textContent = probeSnippet(slugify(slugIn.value) || 'my-site'); };
  $('#probe-copy', el).onclick = () => copyText(codeEl.textContent).then(() => ctx.act.notify('接入代码已复制', 'ok'));
}

function renderAuditInline(a) {
  if (a === 'loading') return '<div class="audit-bar"><span class="muted">正在调用 /api/audit 执行实时体检…</span></div>';
  if (a.error) return `<div class="audit-bar"><span class="pill err">体检失败</span><span class="muted">${esc(a.error)}</span></div>`;
  const tone = a.score >= 80 ? 'ok' : a.score >= 50 ? 'warn' : 'err';
  const checks = [...(a.headers || []), ...(a.seo || [])];
  const recs = (a.recommendations || []).map((r) => (typeof r === 'string' ? r : r.message || '')).filter(Boolean);
  return `<div class="audit-bar">
    <span class="pill ${tone} audit-score">${a.score} / 100</span>
    <div class="audit-checks">
      ${checks.map((c) => `<span class="pill ${c.ok ? 'ok' : 'err'}">${c.ok ? '✓' : '✗'} ${esc(c.k)}</span>`).join('')}
    </div>
    ${recs.length ? `<div class="muted" style="width:100%;font-size:12px">建议：${esc(recs.join('；'))}</div>` : ''}
  </div>`;
}

// =====================================================================
// 3. NOTES — 文章笔记 + 今日待办 + 短链 /go + RSS
// =====================================================================
function buildOpsDigest(ctx) {
  const { state } = ctx;
  const snap = ctx.lastSnapshot || { totals: { pv: 0, uv: 0, errors: 0 } };
  const probes = state.probe?.results || [];
  const online = probes.filter((r) => r.ok).length;
  const todos = state.todos || [];
  const done = todos.filter((t) => t.done).length;
  const today = new Date().toISOString().slice(0, 10);
  return {
    title: `运维简报 · ${today}`,
    tags: ['运维', '简报'],
    body: [
      `## 站点拨测`,
      probes.length
        ? probes.map((r) => `- ${r.ok ? '在线' : '离线'} **${r.name || siteName(r.slug)}**${r.latencyMs != null ? ` · ${r.latencyMs}ms` : ''}`).join('\n')
        : '- 尚未执行拨测',
      ``,
      `## 实时遥测`,
      `- 在线站点：${probes.length ? `${online}/${probes.length}` : '未测'}`,
      `- 真实 PV：${snap.totals?.pv ?? 0} · UV：${snap.totals?.uv ?? 0} · 异常：${ctx.collectErrors().length}`,
      ``,
      `## 今日待办（${done}/${todos.length}）`,
      ...(todos.length ? todos.map((t) => `- [${t.done ? 'x' : ' '}] ${t.text}`) : ['- 暂无待办']),
    ].join('\n'),
  };
}

function renderNotes(el, ctx) {
  const { ui } = ctx;
  const tab = ['notes', 'todos', 'links'].includes(ui.notesTab) ? ui.notesTab : 'notes';
  const rssUrl = `${location.origin}/feed.xml`;

  el.innerHTML = `
    <div class="view-head">
      <div>
        <h1>笔记与工作流</h1>
        <p class="lead">Markdown 知识库、今日待办与短链路由中心。</p>
      </div>
      <div class="row">
        <div class="seg-tabs" style="margin:0">
          <button type="button" class="seg-tab${tab === 'notes' ? ' on' : ''}" data-ntab="notes">文章笔记</button>
          <button type="button" class="seg-tab${tab === 'todos' ? ' on' : ''}" data-ntab="todos">今日待办</button>
          <button type="button" class="seg-tab${tab === 'links' ? ' on' : ''}" data-ntab="links">短链 /go</button>
        </div>
        <button class="btn sm ghost" type="button" data-copy="${esc(rssUrl)}" title="复制 RSS 订阅地址">复制 /feed.xml</button>
      </div>
    </div>
    <div id="notes-body"></div>
  `;

  $$('[data-ntab]', el).forEach((b) => {
    b.onclick = () => { ui.notesTab = b.dataset.ntab; ui.editingNote = false; renderNotes(el, ctx); };
  });

  const body = $('#notes-body', el);
  if (tab === 'notes') renderNotesPane(body, ctx);
  else if (tab === 'todos') renderTodosPane(body, ctx);
  else renderLinksPane(body, ctx);
}

function renderNotesPane(root, ctx) {
  const { state, ui } = ctx;
  const q = (ui.noteQ || '').trim().toLowerCase();
  const tag = ui.noteTag || '';
  const allTags = [...new Set(state.notes.flatMap((n) => n.tags || []))];
  const filtered = state.notes.filter((n) => {
    if (tag && !(n.tags || []).includes(tag)) return false;
    if (!q) return true;
    return (n.title + ' ' + n.body + ' ' + (n.tags || []).join(' ')).toLowerCase().includes(q);
  });
  const active = filtered.find((n) => n.id === ui.noteId) || filtered[0] || null;
  if (active) ui.noteId = active.id;

  root.innerHTML = `
    <div class="notes-layout">
      <aside class="notes-list">
        <input id="note-q" type="search" value="${esc(ui.noteQ || '')}" placeholder="搜索笔记…" aria-label="搜索笔记" style="margin-bottom:6px">
        <div class="row" style="margin-bottom:6px">
          <button class="btn sm primary" type="button" id="note-new" style="flex:1">+ 新建笔记</button>
          <button class="btn sm" type="button" id="note-digest" title="根据当前真实监控数据生成简报">运维简报</button>
        </div>
        ${allTags.length ? `<div class="filter-bar" style="margin-bottom:6px">
          <button type="button" class="chip${!tag ? ' on' : ''}" data-ntag="">全部</button>
          ${allTags.map((t) => `<button type="button" class="chip${t === tag ? ' on' : ''}" data-ntag="${esc(t)}">${esc(t)}</button>`).join('')}
        </div>` : ''}
        ${filtered.map((n) => `<button type="button" class="note-item${active?.id === n.id && !ui.creatingNote ? ' on' : ''}" data-nid="${esc(n.id)}">
          <strong>${esc(n.title)}</strong>
          <small>${esc(n.date || '')} · ${readingMinutes(n.body)} 分钟</small>
        </button>`).join('') || '<div class="muted" style="padding:16px;text-align:center;font-size:12.5px">无匹配笔记</div>'}
      </aside>

      <div class="note-editor">
        ${ui.editingNote || ui.creatingNote ? `
          <div class="field"><label>标题</label><input id="ne-title" value="${esc(ui.creatingNote ? '' : active?.title || '')}" placeholder="输入文章标题"></div>
          <div class="field"><label>标签（逗号分隔）</label><input id="ne-tags" value="${esc(ui.creatingNote ? '' : (active?.tags || []).join(', '))}" placeholder="架构, Swift, 笔记"></div>
          <div class="field"><label>正文（Markdown）</label><textarea id="ne-body" rows="16" placeholder="支持标题、代码块、列表、粗体与链接…">${esc(ui.creatingNote ? '' : active?.body || '')}</textarea></div>
          <div class="row">
            <button class="btn sm primary" type="button" id="ne-save">保存</button>
            <button class="btn sm ghost" type="button" id="ne-cancel">取消</button>
          </div>
        ` : active ? `
          <div class="row-between">
            <div>
              <h2 style="font-size:20px">${esc(active.title)}</h2>
              <div class="row" style="margin-top:6px">
                <span class="muted" style="font-size:12px">${esc(active.date || '')} · 约 ${readingMinutes(active.body)} 分钟</span>
                ${(active.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
              </div>
            </div>
            <div class="row">
              <button class="btn sm" type="button" id="ne-edit">编辑</button>
              <button class="btn sm ghost" type="button" id="ne-export">导出 .md</button>
              <button class="btn sm danger" type="button" id="ne-del">删除</button>
            </div>
          </div>
          <hr class="divider" style="margin:4px 0">
          <article class="md">${md(active.body)}</article>
        ` : '<div class="empty-state">选择左侧笔记，或点击「新建笔记」开始写作。</div>'}
      </div>
    </div>
  `;

  const qInput = $('#note-q', root);
  qInput.oninput = () => { ui.noteQ = qInput.value; renderNotesPane(root, ctx); const i = $('#note-q', root); i?.focus(); i?.setSelectionRange(i.value.length, i.value.length); };
  $$('[data-ntag]', root).forEach((b) => { b.onclick = () => { ui.noteTag = b.dataset.ntag; renderNotesPane(root, ctx); }; });
  $$('[data-nid]', root).forEach((b) => { b.onclick = () => { ui.noteId = b.dataset.nid; ui.editingNote = false; ui.creatingNote = false; renderNotesPane(root, ctx); }; });

  $('#note-new', root).onclick = () => { ui.creatingNote = true; ui.editingNote = false; renderNotesPane(root, ctx); };
  $('#note-digest', root).onclick = () => {
    const d = buildOpsDigest(ctx);
    const n = ctx.act.addNote({ title: d.title, content: d.body, tags: d.tags });
    ui.noteId = n.id; ui.creatingNote = false; ui.editingNote = false;
    renderNotesPane(root, ctx);
  };

  if (ui.editingNote || ui.creatingNote) {
    $('#ne-save', root).onclick = () => {
      const title = $('#ne-title', root).value.trim() || '未命名笔记';
      const tags = $('#ne-tags', root).value.split(/[,，]/).map((x) => x.trim()).filter(Boolean).slice(0, 6);
      const body = $('#ne-body', root).value;
      if (ui.creatingNote) {
        const n = ctx.act.addNote({ title, content: body, tags });
        ui.noteId = n.id;
      } else if (active) {
        active.title = title; active.tags = tags; active.body = body;
        ctx.save(); ctx.act.notify('笔记已保存', 'ok');
      }
      ui.creatingNote = false; ui.editingNote = false;
      renderNotesPane(root, ctx);
    };
    $('#ne-cancel', root).onclick = () => { ui.creatingNote = false; ui.editingNote = false; renderNotesPane(root, ctx); };
  } else if (active) {
    $('#ne-edit', root).onclick = () => { ui.editingNote = true; renderNotesPane(root, ctx); };
    $('#ne-export', root).onclick = () => downloadFile(`${slugify(active.title) || active.id}.md`, `# ${active.title}\n\n${active.body}\n`, 'text/markdown;charset=utf-8');
    $('#ne-del', root).onclick = () => {
      if (!confirm(`确定删除笔记「${active.title}」？`)) return;
      state.notes = state.notes.filter((n) => n.id !== active.id);
      ctx.save(); ui.noteId = state.notes[0]?.id || null;
      ctx.act.notify('已删除笔记'); renderNotesPane(root, ctx);
    };
  }
}

function renderTodosPane(root, ctx) {
  const { state } = ctx;
  const doneN = state.todos.filter((t) => t.done).length;
  root.innerHTML = `
    <div class="panel" style="max-width:680px">
      <div class="panel-head">
        <h2>今日待办 <span class="muted num">${doneN}/${state.todos.length}</span></h2>
        ${doneN ? '<button class="btn sm ghost" type="button" id="todo-clear">清空已完成</button>' : ''}
      </div>
      <form id="todo-form" class="row" style="margin-bottom:14px">
        <input id="todo-in" placeholder="输入待办事项，回车新增…" style="flex:1" maxlength="120" required>
        <button class="btn primary" type="submit">添加</button>
      </form>
      ${state.todos.length ? `<div class="vault-list">
        ${state.todos.map((t) => `<div class="alert-row">
          <label class="row" style="flex:1;cursor:pointer;min-width:0">
            <input type="checkbox" data-tid="${esc(t.id)}" ${t.done ? 'checked' : ''} style="width:16px;height:16px;min-height:0">
            <span style="${t.done ? 'text-decoration:line-through;color:var(--subtle)' : ''}">${esc(t.text)}</span>
          </label>
          <button class="btn sm ghost danger" type="button" data-tdel="${esc(t.id)}">删除</button>
        </div>`).join('')}
      </div>` : '<div class="empty-state">待办已清空。</div>'}
    </div>
  `;

  $('#todo-form', root).onsubmit = (e) => {
    e.preventDefault();
    const inp = $('#todo-in', root);
    if (ctx.act.addTodo(inp.value)) { inp.value = ''; renderTodosPane(root, ctx); }
  };
  $$('[data-tid]', root).forEach((cb) => { cb.onchange = () => { ctx.act.toggleTodo(cb.dataset.tid); renderTodosPane(root, ctx); }; });
  $$('[data-tdel]', root).forEach((b) => { b.onclick = () => { state.todos = state.todos.filter((t) => t.id !== b.dataset.tdel); ctx.save(); renderTodosPane(root, ctx); }; });
  $('#todo-clear', root)?.addEventListener('click', () => { state.todos = state.todos.filter((t) => !t.done); ctx.save(); renderTodosPane(root, ctx); });
}

function renderLinksPane(root, ctx) {
  const { state } = ctx;
  const origin = location.origin;
  root.innerHTML = `
    <div class="panel" style="margin-bottom:16px">
      <div class="panel-head"><h2>新增短链</h2><span class="muted">通过 <code>/go/&lt;slug&gt;</code> 自动跳转</span></div>
      <form id="link-form" class="form-grid">
        <div class="field"><label>短链代号 (slug)</label><input name="slug" placeholder="例如 github" required maxlength="40"></div>
        <div class="field"><label>目标地址（URL 或子站代号）</label><input name="target" placeholder="https://github.com/vancats" required></div>
        <div style="grid-column:1/-1"><button class="btn sm primary" type="submit">创建短链</button></div>
      </form>
    </div>
    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>短链</th><th>目标地址</th><th>点击</th><th>操作</th></tr></thead>
        <tbody>
          ${state.shortlinks.map((l) => `<tr>
            <td class="mono">/go/${esc(l.slug)}</td>
            <td class="mono muted" style="max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l.target)}</td>
            <td class="num">${l.clicks || 0}</td>
            <td>
              <div class="row">
                <button class="btn sm" type="button" data-copy="${esc(`${origin}/go/${l.slug}`)}">复制</button>
                <button class="btn sm ghost" type="button" data-lgo="${esc(l.slug)}">跳转 ↗</button>
                <button class="btn sm danger" type="button" data-ldel="${esc(l.slug)}">删除</button>
              </div>
            </td>
          </tr>`).join('') || '<tr><td colspan="4" class="muted" style="text-align:center">暂无短链</td></tr>'}
        </tbody>
      </table>
    </div>
  `;

  $('#link-form', root).onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    if (ctx.act.createShortlink({ slug: fd.get('slug'), target: fd.get('target') })) renderLinksPane(root, ctx);
  };
  $$('[data-lgo]', root).forEach((b) => { b.onclick = () => ctx.followShortlink(b.dataset.lgo, true); });
  $$('[data-ldel]', root).forEach((b) => { b.onclick = () => { state.shortlinks = state.shortlinks.filter((l) => l.slug !== b.dataset.ldel); ctx.save(); renderLinksPane(root, ctx); }; });
}

// =====================================================================
// 4. TOOLS — 5 个高频实用工具 + 全量数据备份
// =====================================================================
const TOOL_TABS = [
  { id: 'dev', name: '开发编解码' },
  { id: 'vault', name: '加密保险箱' },
  { id: 'clip', name: '随手剪贴板' },
  { id: 'nomad', name: '时区与汇率' },
  { id: 'pomo', name: '极简番茄钟' },
];

function renderTools(el, ctx) {
  const { ui } = ctx;
  const tab = TOOL_TABS.some((t) => t.id === ui.toolTab) ? ui.toolTab : 'dev';

  el.innerHTML = `
    <div class="view-head">
      <div>
        <h1>实用工具箱</h1>
        <p class="lead">打开即用的本地工具集，零上报、零外部依赖。</p>
      </div>
    </div>

    <div class="seg-tabs" role="tablist">
      ${TOOL_TABS.map((t) => `<button type="button" class="seg-tab${t.id === tab ? ' on' : ''}" data-ttab="${t.id}">${t.name}</button>`).join('')}
    </div>

    <div id="tool-stage"></div>

    <div class="panel" style="margin-top:28px">
      <div class="row-between">
        <div>
          <h3>数据快照与恢复</h3>
          <p class="muted" style="margin:2px 0 0;font-size:12.5px">导出或恢复全部笔记、待办、短链、告警规则与主题偏好（JSON）。</p>
        </div>
        <div class="row">
          <button class="btn sm" type="button" id="snap-export">导出 JSON</button>
          <label class="btn sm ghost" style="cursor:pointer">导入恢复<input id="snap-import" type="file" accept="application/json" hidden></label>
        </div>
      </div>
    </div>
  `;

  $$('[data-ttab]', el).forEach((b) => {
    b.onclick = () => { cleanupView(); ui.toolTab = b.dataset.ttab; renderTools(el, ctx); };
  });
  $('#snap-export', el).onclick = () => ctx.act.exportBackup();
  $('#snap-import', el).onchange = (e) => { if (e.target.files?.[0]) ctx.importBackup(e.target.files[0]); e.target.value = ''; };

  const stage = $('#tool-stage', el);
  if (tab === 'dev') renderToolDev(stage, ctx);
  else if (tab === 'vault') renderToolVault(stage, ctx);
  else if (tab === 'clip') renderToolClip(stage, ctx);
  else if (tab === 'nomad') renderToolNomad(stage, ctx);
  else renderToolPomo(stage, ctx);
}

// 4.1 开发编解码
function renderToolDev(root, ctx) {
  root.innerHTML = `
    <div class="grid-2">
      <div class="panel">
        <div class="panel-head"><h2>JSON 格式化 / 校验</h2><span class="muted" id="json-st"></span></div>
        <textarea id="json-in" rows="7" placeholder='{"hello":"vancats"}'></textarea>
        <div class="row" style="margin-top:10px">
          <button class="btn sm primary" type="button" id="json-fmt">格式化</button>
          <button class="btn sm" type="button" id="json-min">压缩</button>
          <button class="btn sm ghost" type="button" id="json-copy">复制</button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h2>Unix 时间戳 ⇄ 本地时间</h2><button class="btn sm ghost" type="button" id="ts-now">填入当前</button></div>
        <div class="field" style="margin-bottom:10px">
          <label>Unix 时间戳（自动识别秒 / 毫秒）</label>
          <input id="ts-num" class="mono" placeholder="${Math.floor(Date.now() / 1000)}">
        </div>
        <div class="field" style="margin-bottom:10px">
          <label>本地日期时间（ISO / YYYY-MM-DD HH:mm:ss）</label>
          <input id="ts-str" class="mono" placeholder="2026-12-24 12:00:00">
        </div>
        <pre class="out-box" id="ts-out">—</pre>
      </div>

      <div class="panel">
        <div class="panel-head"><h2>Base64 / URL 编解码</h2></div>
        <textarea id="enc-in" rows="4" placeholder="输入原文或密文…"></textarea>
        <div class="row" style="margin:10px 0">
          <button class="btn sm" type="button" data-enc="b64e">Base64 编码</button>
          <button class="btn sm" type="button" data-enc="b64d">Base64 解码</button>
          <button class="btn sm" type="button" data-enc="urle">URL 编码</button>
          <button class="btn sm" type="button" data-enc="urld">URL 解码</button>
          <button class="btn sm ghost" type="button" id="enc-copy">复制结果</button>
        </div>
        <pre class="out-box" id="enc-out">—</pre>
      </div>

      <div class="panel">
        <div class="panel-head"><h2>SHA-256 摘要 & UUID v4</h2></div>
        <div class="field" style="margin-bottom:10px">
          <label>输入文本自动计算 SHA-256</label>
          <input id="hash-in" placeholder="输入任意字符串…">
        </div>
        <pre class="out-box" id="hash-out" style="margin-bottom:12px">—</pre>
        <div class="row-between">
          <code id="uuid-val" style="font-size:12.5px">${uuid()}</code>
          <div class="row">
            <button class="btn sm" type="button" id="uuid-gen">重新生成</button>
            <button class="btn sm ghost" type="button" id="uuid-copy">复制</button>
          </div>
        </div>
      </div>
    </div>
  `;

  // JSON
  const jIn = $('#json-in', root), jSt = $('#json-st', root);
  const runJson = (spaces) => {
    try { jIn.value = JSON.stringify(JSON.parse(jIn.value), null, spaces); jSt.textContent = '✓ 有效 JSON'; }
    catch (e) { jSt.textContent = '✗ ' + e.message; }
  };
  $('#json-fmt', root).onclick = () => runJson(2);
  $('#json-min', root).onclick = () => runJson(0);
  $('#json-copy', root).onclick = () => copyText(jIn.value).then(() => ctx.act.notify('已复制', 'ok'));

  // Timestamp
  const tsNum = $('#ts-num', root), tsStr = $('#ts-str', root), tsOut = $('#ts-out', root);
  const fromNum = () => {
    const v = Number(tsNum.value.trim());
    if (!Number.isFinite(v)) { tsOut.textContent = '请输入有效数字'; return; }
    const ms = Math.abs(v) < 1e12 ? v * 1000 : v;
    const d = new Date(ms);
    tsOut.textContent = isNaN(d) ? '无效时间戳' : `本地：${d.toLocaleString('zh-CN', { hour12: false })}\nISO：${d.toISOString()}\n秒：${Math.floor(ms / 1000)}  毫秒：${ms}`;
  };
  const fromStr = () => {
    const d = new Date(tsStr.value.trim().replace(' ', 'T'));
    tsOut.textContent = isNaN(d) ? '无法解析日期' : `秒：${Math.floor(d.getTime() / 1000)}\n毫秒：${d.getTime()}\nISO：${d.toISOString()}`;
  };
  tsNum.oninput = fromNum;
  tsStr.oninput = fromStr;
  $('#ts-now', root).onclick = () => { tsNum.value = String(Math.floor(Date.now() / 1000)); fromNum(); };

  // Base64 / URL
  const eIn = $('#enc-in', root), eOut = $('#enc-out', root);
  $$('[data-enc]', root).forEach((b) => {
    b.onclick = () => {
      try {
        const v = eIn.value;
        eOut.textContent = b.dataset.enc === 'b64e' ? b64encode(v)
          : b.dataset.enc === 'b64d' ? b64decode(v)
            : b.dataset.enc === 'urle' ? encodeURIComponent(v)
              : decodeURIComponent(v);
      } catch (e) { eOut.textContent = '错误：' + e.message; }
    };
  });
  $('#enc-copy', root).onclick = () => copyText(eOut.textContent).then(() => ctx.act.notify('已复制', 'ok'));

  // SHA-256 & UUID
  const hIn = $('#hash-in', root), hOut = $('#hash-out', root);
  hIn.oninput = async () => { hOut.textContent = hIn.value ? await digest('SHA-256', hIn.value) : '—'; };
  const uEl = $('#uuid-val', root);
  $('#uuid-gen', root).onclick = () => { uEl.textContent = uuid(); };
  $('#uuid-copy', root).onclick = () => copyText(uEl.textContent).then(() => ctx.act.notify('UUID 已复制', 'ok'));
}

// 4.2 加密保险箱（PBKDF2-SHA256 150k + AES-GCM-256）
const VAULT_KEY = 'vanhub_vault_v1';
const VAULT_CATS = ['API Key', 'SSH', '恢复码', '密码', '其他'];
let vaultMem = { key: null, salt: null, items: [] };
const loadVaultBox = () => { try { return JSON.parse(localStorage.getItem(VAULT_KEY) || 'null'); } catch { return null; } };
async function saveVaultBox() {
  const box = await sealVaultBox(vaultMem.key, vaultMem.salt, vaultMem.items);
  localStorage.setItem(VAULT_KEY, JSON.stringify(box));
}

function renderToolVault(root, ctx) {
  const box = loadVaultBox();
  if (!globalThis.crypto?.subtle) {
    root.innerHTML = '<div class="empty-state">当前环境不支持 WebCrypto（需要 HTTPS 或 localhost）。</div>';
    return;
  }
  if (!vaultMem.key) {
    const first = !box;
    root.innerHTML = `
      <form class="panel" id="vault-unlock" style="max-width:440px;margin:0 auto" autocomplete="off">
        <div class="panel-head">
          <h2>${first ? '初始化加密保险箱' : '保险箱已锁定'}</h2>
          <span class="tag">AES-GCM-256</span>
        </div>
        <p class="muted" style="font-size:12.5px;margin:0 0 14px">${first ? '主口令仅在内存中派生密钥（PBKDF2-SHA256 150k），本地只存密文。' : `上次更新：${new Date(box.updatedAt || 0).toLocaleString('zh-CN', { hour12: false })}`}</p>
        <div class="field" style="margin-bottom:10px">
          <label>主口令${first ? '（至少 8 位）' : ''}</label>
          <input type="password" name="pw" required minlength="${first ? 8 : 1}" autocomplete="${first ? 'new-password' : 'current-password'}">
        </div>
        ${first ? '<div class="field" style="margin-bottom:10px"><label>确认主口令</label><input type="password" name="pw2" required></div>' : ''}
        <p id="vault-err" style="color:var(--err);font-size:12.5px;margin:0 0 10px"></p>
        <div class="row-between">
          <button class="btn primary" type="submit">${first ? '创建并解锁' : '解锁'}</button>
          ${first ? '' : '<button class="btn sm ghost danger" type="button" id="vault-destroy">销毁密文</button>'}
        </div>
      </form>
    `;
    const form = $('#vault-unlock', root), err = $('#vault-err', root);
    form.onsubmit = async (e) => {
      e.preventDefault(); err.textContent = '';
      const pw = form.pw.value;
      if (first && pw.length < 8) { err.textContent = '主口令至少 8 位'; return; }
      if (first && pw !== form.pw2.value) { err.textContent = '两次口令不一致'; return; }
      const btn = $('[type=submit]', form); btn.disabled = true; btn.textContent = '派生密钥中…';
      try {
        if (first) {
          const salt = crypto.getRandomValues(new Uint8Array(16));
          vaultMem = { key: await deriveVaultKey(pw, salt), salt, items: [] };
          await saveVaultBox();
          ctx.act.notify('保险箱已创建并解锁', 'ok');
        } else {
          vaultMem = await openVaultBox(loadVaultBox(), pw);
          ctx.act.notify('保险箱已解锁', 'ok');
        }
        renderToolVault(root, ctx);
      } catch {
        vaultMem = { key: null, salt: null, items: [] };
        err.textContent = '口令错误或密文校验失败';
        btn.disabled = false; btn.textContent = '解锁';
      }
    };
    $('#vault-destroy', root)?.addEventListener('click', () => {
      if (confirm('将永久删除本地所有加密条目，无法恢复。确定？')) { localStorage.removeItem(VAULT_KEY); renderToolVault(root, ctx); }
    });
    return;
  }

  root.innerHTML = `
    <div class="grid-2">
      <form class="panel" id="vault-add" autocomplete="off">
        <div class="panel-head"><h2>新增机密</h2><span class="pill ok">已解锁</span></div>
        <div class="field" style="margin-bottom:10px"><label>标题</label><input name="title" placeholder="例如 OpenAI API Key" required maxlength="80"></div>
        <div class="field" style="margin-bottom:10px"><label>分类</label><select name="cat">${VAULT_CATS.map((c) => `<option>${c}</option>`).join('')}</select></div>
        <div class="field" style="margin-bottom:12px"><label>内容</label><textarea name="secret" rows="4" placeholder="粘贴密钥、SSH 或恢复码…" required></textarea></div>
        <div class="row">
          <button class="btn sm primary" type="submit">加密保存</button>
          <button class="btn sm" type="button" id="vault-lock">锁箱</button>
          <button class="btn sm ghost" type="button" id="vault-exp">导出密文</button>
        </div>
      </form>

      <div class="panel">
        <div class="panel-head"><h2>机密列表</h2><span class="muted num">${vaultMem.items.length} 条</span></div>
        <div class="vault-list">
          ${vaultMem.items.map((it) => `<div class="alert-row" data-vid="${esc(it.id)}" style="flex-direction:column;align-items:stretch;gap:8px">
            <div class="row-between">
              <div class="row"><strong>${esc(it.title)}</strong><span class="tag">${esc(it.cat)}</span></div>
              <div class="row">
                <button class="btn sm ghost" type="button" data-vshow>显示</button>
                <button class="btn sm" type="button" data-vcopy>复制</button>
                <button class="btn sm danger" type="button" data-vdel>删除</button>
              </div>
            </div>
            <code class="mono" data-vmask style="word-break:break-all">${'•'.repeat(Math.min(24, Math.max(8, it.secret.length)))}</code>
          </div>`).join('') || '<div class="empty-state">暂无条目，在左侧添加。</div>'}
        </div>
      </div>
    </div>
  `;

  $('#vault-add', root).onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    vaultMem.items.unshift({ id: Date.now().toString(36), title: String(fd.get('title')).trim(), cat: String(fd.get('cat')), secret: String(fd.get('secret')), ts: Date.now() });
    await saveVaultBox(); ctx.act.notify('已加密保存', 'ok'); renderToolVault(root, ctx);
  };
  $('#vault-lock', root).onclick = () => { vaultMem = { key: null, salt: null, items: [] }; ctx.act.notify('已锁定'); renderToolVault(root, ctx); };
  $('#vault-exp', root).onclick = () => downloadFile(`vancats-vault-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(loadVaultBox() || {}, null, 2), 'application/json');

  $$('[data-vid]', root).forEach((row) => {
    const it = vaultMem.items.find((x) => x.id === row.dataset.vid);
    const mask = $('[data-vmask]', row);
    let shown = false;
    $('[data-vshow]', row).onclick = (e) => {
      shown = !shown;
      mask.textContent = shown ? it.secret : '•'.repeat(Math.min(24, Math.max(8, it.secret.length)));
      e.target.textContent = shown ? '隐藏' : '显示';
    };
    $('[data-vcopy]', row).onclick = () => copyText(it.secret).then(() => ctx.act.notify('已复制机密内容', 'ok'));
    $('[data-vdel]', row).onclick = async () => {
      if (!confirm(`删除「${it.title}」？`)) return;
      vaultMem.items = vaultMem.items.filter((x) => x.id !== it.id);
      await saveVaultBox(); renderToolVault(root, ctx);
    };
  });
}

// 4.3 随手剪贴板（跨标签 storage 同步 + 色卡 + 图片转 Base64）
const CLIP_KEY = 'vanhub_scratch_v1';
const loadClips = () => { try { return JSON.parse(localStorage.getItem(CLIP_KEY) || '[]'); } catch { return []; } };
const saveClips = (list) => { try { localStorage.setItem(CLIP_KEY, JSON.stringify(list.slice(0, 120))); return true; } catch { return false; } };
function imageToBase64(file) {
  return new Promise((ok, fail) => {
    if (!file?.type?.startsWith('image/')) return fail(new Error('仅支持图片文件'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, 520 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      ok(c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); fail(new Error('图片读取失败')); };
    img.src = url;
  });
}

function renderToolClip(root, ctx) {
  const paint = () => {
    const cards = loadClips().sort((a, b) => (b.pinned - a.pinned) || (b.ts - a.ts));
    const grid = $('#clip-grid', root);
    if (!grid) return;
    grid.innerHTML = cards.map((c) => {
      const colors = c.text ? findHexColors(c.text) : [];
      return `<div class="panel" data-cid="${esc(c.id)}" style="padding:14px;display:flex;flex-direction:column;gap:10px">
        ${c.img ? `<img src="${esc(c.img)}" alt="暂存图片" style="max-width:100%;max-height:180px;object-fit:contain;border-radius:6px">` : `<pre class="out-box" style="max-height:160px;overflow:auto">${esc(c.text)}</pre>`}
        ${colors.length ? `<div class="row">${colors.map((h) => `<button type="button" class="btn sm" data-hex="${h}" style="gap:6px"><span style="width:12px;height:12px;border-radius:3px;background:${h};border:1px solid var(--line-strong)"></span>${h}</button>`).join('')}</div>` : ''}
        <div class="row-between" style="margin-top:auto">
          <span class="subtle mono" style="font-size:11.5px">${fmtTime(c.ts)}</span>
          <div class="row">
            <button class="btn sm ghost" type="button" data-cpin>${c.pinned ? '已置顶' : '置顶'}</button>
            <button class="btn sm" type="button" data-ccopy>复制</button>
            <button class="btn sm ghost danger" type="button" data-cdel>删除</button>
          </div>
        </div>
      </div>`;
    }).join('') || '<div class="empty-state" style="grid-column:1/-1">剪贴板为空，粘贴文本、色值或拖入图片即可暂存。</div>';

    $$('[data-cid]', grid).forEach((card) => {
      const id = card.dataset.cid, c = cards.find((x) => x.id === id);
      $('[data-cpin]', card).onclick = () => { saveClips(loadClips().map((x) => (x.id === id ? { ...x, pinned: !x.pinned } : x))); paint(); };
      $('[data-cdel]', card).onclick = () => { saveClips(loadClips().filter((x) => x.id !== id)); paint(); };
      $('[data-ccopy]', card).onclick = () => copyText(c.text || c.img).then(() => ctx.act.notify('已复制', 'ok'));
      $$('[data-hex]', card).forEach((b) => { b.onclick = () => copyText(b.dataset.hex).then(() => ctx.act.notify(`已复制 ${b.dataset.hex}`, 'ok')); });
    });
  };

  root.innerHTML = `
    <div class="panel" id="clip-drop" style="margin-bottom:16px">
      <textarea id="clip-in" rows="3" placeholder="随手贴文本、代码或 #RRGGBB 色值（⌘/Ctrl+Enter 保存，或直接拖拽图片到此）"></textarea>
      <div class="row-between" style="margin-top:10px">
        <div class="row">
          <button class="btn sm primary" type="button" id="clip-add">保存</button>
          <label class="btn sm" style="cursor:pointer">选择图片<input id="clip-file" type="file" accept="image/*" hidden multiple></label>
        </div>
        <button class="btn sm ghost danger" type="button" id="clip-clear">清空未置顶</button>
      </div>
    </div>
    <div class="clip-grid" id="clip-grid"></div>
  `;

  const ta = $('#clip-in', root), drop = $('#clip-drop', root);
  const addCard = (item) => {
    const cur = loadClips();
    cur.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), pinned: false, ts: Date.now(), ...item });
    if (saveClips(cur)) paint(); else ctx.act.notify('本地存储已满', 'warn');
  };
  const submitText = () => { const t = ta.value.trim(); if (!t) return; addCard({ text: t.slice(0, 20000) }); ta.value = ''; };
  const handleFiles = async (files) => {
    for (const f of [...files].slice(0, 4)) {
      try { addCard({ img: await imageToBase64(f), text: '' }); } catch (e) { ctx.act.notify(e.message, 'warn'); }
    }
  };

  $('#clip-add', root).onclick = submitText;
  ta.onkeydown = (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submitText(); } };
  $('#clip-file', root).onchange = (e) => { handleFiles(e.target.files); e.target.value = ''; };
  $('#clip-clear', root).onclick = () => { saveClips(loadClips().filter((x) => x.pinned)); paint(); };
  drop.ondragover = (e) => { e.preventDefault(); };
  drop.ondrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
    else { const t = e.dataTransfer.getData('text'); if (t) addCard({ text: t }); }
  };

  const sync = (e) => { if (e.key === CLIP_KEY) paint(); };
  window.addEventListener('storage', sync);
  onCleanup(() => window.removeEventListener('storage', sync));
  paint();
}

// 4.4 时区与汇率
const CITIES = [
  { name: '北京', tz: 'Asia/Shanghai' },
  { name: '伊斯坦布尔', tz: 'Europe/Istanbul' },
  { name: '旧金山', tz: 'America/Los_Angeles' },
  { name: 'UTC', tz: 'UTC' },
];
const CURRENCIES = [
  { c: 'CNY', n: '人民币' },
  { c: 'TRY', n: '土耳其里拉' },
  { c: 'USD', n: '美元' },
  { c: 'EUR', n: '欧元' },
  { c: 'JPY', n: '日元' },
];
const FX_KEY = 'vanhub_fx_v1';

async function loadFx(force = false) {
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(FX_KEY) || 'null'); } catch {}
  if (!force && cached && Date.now() - cached.at < 6 * 3600e3) return cached;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 5000);
  try {
    const j = await (await fetch('https://open.er-api.com/v6/latest/CNY', { signal: ctl.signal })).json();
    if (j.result !== 'success' || !j.rates?.TRY) throw new Error('bad');
    const v = { base: 'CNY', rates: Object.fromEntries(CURRENCIES.map((x) => [x.c, j.rates[x.c]])), source: 'open.er-api.com 实时汇率', at: Date.now() };
    try { localStorage.setItem(FX_KEY, JSON.stringify(v)); } catch {}
    return v;
  } catch {
    return cached ? { ...cached, source: cached.source + '（缓存）' } : FX_FALLBACK;
  } finally { clearTimeout(t); }
}

function renderToolNomad(root) {
  root.innerHTML = `
    <div class="clock-grid">
      ${CITIES.map((c, i) => `<div data-ci="${i}">
        <span class="muted" style="font-size:12px">${esc(c.name)}</span>
        <strong data-ct>--:--:--</strong>
        <span class="subtle" style="font-size:11.5px" data-cd>—</span>
      </div>`).join('')}
    </div>
    <div class="panel">
      <div class="panel-head">
        <h2>汇率换算（双向实时）</h2>
        <div class="row">
          <span class="muted" id="fx-src" style="font-size:12px">加载汇率中…</span>
          <button class="btn sm ghost" type="button" id="fx-ref">刷新</button>
        </div>
      </div>
      <div class="fx-grid">
        ${CURRENCIES.map((x) => `<div class="field">
          <label>${x.c} · ${x.n}</label>
          <input type="number" inputmode="decimal" min="0" step="any" data-cur="${x.c}" class="mono">
        </div>`).join('')}
      </div>
    </div>
  `;

  const tick = () => {
    const now = new Date();
    $$('[data-ci]', root).forEach((card) => {
      const c = CITIES[card.dataset.ci];
      const parts = Object.fromEntries(new Intl.DateTimeFormat('zh-CN', {
        timeZone: c.tz, hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit', month: 'numeric', day: 'numeric', weekday: 'short',
      }).formatToParts(now).map((p) => [p.type, p.value]));
      $('[data-ct]', card).textContent = `${String(+parts.hour % 24).padStart(2, '0')}:${parts.minute}:${parts.second}`;
      $('[data-cd]', card).textContent = `${parts.month}月${parts.day}日 ${parts.weekday}`;
    });
  };
  tick();
  const timer = setInterval(tick, 1000);
  onCleanup(() => clearInterval(timer));

  let fx = FX_FALLBACK;
  const inputs = $$('[data-cur]', root);
  const fmt = (v, c) => (c === 'JPY' ? Math.round(v) : Math.round(v * 100) / 100).toString();
  const recalc = (src) => {
    const from = src.dataset.cur, v = parseFloat(src.value);
    inputs.forEach((i) => { if (i !== src) i.value = Number.isFinite(v) ? fmt(convertFx(v, from, i.dataset.cur, fx.rates), i.dataset.cur) : ''; });
  };
  inputs.forEach((i) => { i.oninput = () => recalc(i); });
  const apply = (v) => {
    fx = v;
    const srcEl = $('#fx-src', root);
    if (srcEl) srcEl.textContent = v.source;
    const base = inputs.find((i) => i.value) || inputs[0];
    if (!base.value) base.value = '100';
    recalc(base);
  };
  apply(FX_FALLBACK);
  loadFx(false).then((v) => root.isConnected && apply(v));
  $('#fx-ref', root).onclick = () => { $('#fx-src', root).textContent = '刷新中…'; loadFx(true).then((v) => root.isConnected && apply(v)); };
}

// 4.5 极简番茄钟
function renderToolPomo(root, ctx) {
  const { state, pomo } = ctx;
  const mins = state.pomodoro.minutes || 25;
  root.innerHTML = `
    <div class="pomo-card">
      <span class="pill" id="pomo-mode">${pomo.mode === 'break' ? '休息' : '专注'}</span>
      <div class="pomo-time" id="pomo-clock">25:00</div>
      <div class="row">
        <button type="button" class="chip${mins === 25 ? ' on' : ''}" data-pmin="25">25 分钟</button>
        <button type="button" class="chip${mins === 45 ? ' on' : ''}" data-pmin="45">45 分钟</button>
      </div>
      <div class="row">
        <button class="btn primary" type="button" id="pomo-toggle">${pomo.running ? '暂停' : pomo.remaining ? '继续' : '开始专注'}</button>
        <button class="btn ghost" type="button" id="pomo-reset">重置</button>
      </div>
      <div class="row">
        <button class="btn sm${ambientOn('rain') ? ' primary' : ''}" type="button" data-amb="rain">雨声</button>
        <button class="btn sm${ambientOn('brown') ? ' primary' : ''}" type="button" data-amb="brown">棕噪音</button>
      </div>
      <span class="muted" style="font-size:12px">已完成 ${state.pomodoro.done || 0} 个番茄钟</span>
    </div>
  `;

  ctx.tickPomo();
  $('#pomo-toggle', root).onclick = () => {
    if (pomo.running) ctx.pausePomo();
    else if (pomo.remaining) ctx.resumePomo();
    else ctx.act.startPomodoro(state.pomodoro.minutes || 25);
  };
  $('#pomo-reset', root).onclick = () => ctx.resetPomo();
  $$('[data-pmin]', root).forEach((b) => {
    b.onclick = () => {
      state.pomodoro.minutes = Number(b.dataset.pmin);
      ctx.save(); ctx.resetPomo(); renderToolPomo(root, ctx);
    };
  });
  $$('[data-amb]', root).forEach((b) => {
    b.onclick = () => {
      const on = toggleAmbient(b.dataset.amb, 0.35);
      b.classList.toggle('primary', on);
    };
  });
}

// =====================================================================
// 主路由渲染分发
// =====================================================================
const RENDERERS = {
  home: renderHome,
  monitor: renderMonitor,
  notes: renderNotes,
  tools: renderTools,
};

export function renderView(id, el, ctx) {
  cleanupView();
  const fn = RENDERERS[id];
  if (fn && el) fn(el, ctx);
}
