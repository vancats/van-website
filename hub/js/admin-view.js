// VanCats 站长控制台视图：鉴权保护的监控体检、云端短链管理、文章与待办管理、VanBot 运维入口。
import { SITES, siteUrl } from './catalog.js';
import { esc, fmtTime, ago, copyText, downloadFile, slugify, runSiteAudit, qrSvg } from './tools.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const siteName = (slug) => (slug === 'hub' ? '主站 Hub' : SITES.find((s) => s.slug === slug)?.name || slug);

export function evRow(e) {
  const detail = e.type === 'error'
    ? (e.message || '运行时异常')
    : e.type === 'vitals'
      ? Object.entries(e.metrics || {}).map(([k, v]) => `${k.toUpperCase()} ${k === 'cls' ? Number(v).toFixed(3) : Math.round(v) + 'ms'}`).join(' · ')
      : e.name || e.path || e.type || 'event';
  const cls = e.type === 'error' ? 'pill err' : 'tag';
  return `<li><time>${fmtTime(e.ts || Date.now())}</time><span class="${cls}">${esc(e.site || 'hub')}</span><span>${esc(detail)}</span></li>`;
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

export function renderAdmin(el, ctx) {
  const { auth, ui } = ctx;
  if (!auth.loaded) {
    el.innerHTML = `
      <div class="view-head">
        <div>
          <h1>站长控制台</h1>
          <p class="lead">正在校验站长会话状态…</p>
        </div>
      </div>
      <div class="panel auth-card"><div class="placeholder" style="border:0;padding:24px">正在连接鉴权服务…</div></div>
    `;
    return;
  }
  if (auth.configured && !auth.authenticated) {
    el.innerHTML = `
      <div class="view-head">
        <div>
          <h1>站长控制台</h1>
          <p class="lead">此区域包含站点遥测、安全体检、云端短链与内容发布能力，仅限站长访问。</p>
        </div>
      </div>
      <form class="panel auth-card" id="admin-login-form" autocomplete="off">
        <div class="panel-head">
          <h2>身份验证</h2>
          <span class="tag">Admin Gate</span>
        </div>
        <p class="muted" style="font-size:13px;margin:0 0 14px">输入站长口令以解锁监控、云端短链、文章发布与 VanBot 运维能力（凭证通过 HttpOnly Cookie 保持 7 天）。</p>
        <div class="field" style="margin-bottom:12px">
          <label for="admin-token-in">站长口令</label>
          <input id="admin-token-in" name="token" type="password" placeholder="输入 ADMIN_TOKEN" required autocomplete="current-password">
        </div>
        <p id="admin-login-err" style="color:var(--err);font-size:12.5px;margin:0 0 10px"></p>
        <div class="row-between">
          <button class="btn primary" type="submit">登录控制台</button>
          <button class="btn ghost" type="button" data-go="home">返回首页</button>
        </div>
      </form>
    `;
    const form = $('#admin-login-form', el);
    const err = $('#admin-login-err', el);
    form.onsubmit = async (e) => {
      e.preventDefault();
      err.textContent = '';
      const token = form.token.value.trim();
      const btn = $('[type=submit]', form);
      btn.disabled = true;
      btn.textContent = '验证中…';
      const ok = await ctx.loginAdmin(token);
      if (!ok) {
        err.textContent = '口令不正确，请重试';
        btn.disabled = false;
        btn.textContent = '登录控制台';
      }
    };
    return;
  }

  const tabs = [
    { id: 'monitor', name: '监控体检' },
    { id: 'links', name: '短链 /go' },
    { id: 'content', name: '文章与待办' },
  ];
  const curTab = tabs.some((t) => t.id === ui.adminTab) ? ui.adminTab : 'monitor';

  el.innerHTML = `
    <div class="view-head">
      <div>
        <h1>站长控制台 <span class="pill ok" style="vertical-align:middle;margin-left:6px">${auth.configured ? '已鉴权' : '本地免密'}</span></h1>
        <p class="lead">Cloudflare D1 云端持久化 · 站点拨测、短链路由、文章发布与运维管理。</p>
      </div>
      <div class="row">
        <div class="seg-tabs" style="margin:0">
          ${tabs.map((t) => `<button type="button" class="seg-tab${t.id === curTab ? ' on' : ''}" data-atab="${t.id}">${t.name}</button>`).join('')}
        </div>
        <button class="btn sm" type="button" data-go="bot">✦ VanBot 工作台</button>
        ${auth.configured ? '<button class="btn sm ghost danger" type="button" id="admin-logout">退出登录</button>' : ''}
      </div>
    </div>
    <div id="admin-stage"></div>
  `;

  $$('[data-atab]', el).forEach((b) => {
    b.onclick = () => {
      ui.adminTab = b.dataset.atab;
      renderAdmin(el, ctx);
    };
  });
  $('#admin-logout', el)?.addEventListener('click', () => ctx.logoutAdmin());

  const stage = $('#admin-stage', el);
  if (curTab === 'monitor') renderMonitorPane(stage, ctx);
  else if (curTab === 'links') renderAdminLinksPane(stage, ctx);
  else renderAdminContentPane(stage, ctx);
}

function renderMonitorPane(root, ctx) {
  const { state, ui } = ctx;
  const snap = ctx.lastSnapshot || { totals: { pv: 0, uv: 0, online: 0, errors: 0 }, bySite: {}, recentEvents: [] };
  const probeResults = state.probe?.results || [];
  const targets = [
    { slug: 'hub', name: '主站 Hub', host: 'vancats.me' },
    ...SITES.map((s) => ({ slug: s.slug, name: s.name, host: `${s.subdomain}.vancats.me` })),
  ];
  const onlineN = probeResults.filter((r) => r.ok).length;
  const lats = probeResults.filter((r) => r.ok && typeof r.latencyMs === 'number').map((r) => r.latencyMs);
  const avgMs = lats.length ? Math.round(lats.reduce((a, b) => a + b, 0) / lats.length) : null;
  const errors = ctx.collectErrors();
  const events = (snap.recentEvents || []).slice(0, 30);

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
  const rules = ctx.cloud.alertRules?.length ? ctx.cloud.alertRules : state.alertRules;
  const probeSnippet = (slug) => `<script defer src="https://vancats.me/sdk/van-probe.js" data-site="${esc(slug || 'my-site')}"></script>`;

  root.innerHTML = `
    <div class="row-between" style="margin-bottom:16px">
      <span class="muted" style="font-size:12.5px">数据来源：${esc(snap.source || 'D1 + VanProbe')}</span>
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
        <span class="muted">实时检查安全响应头、SEO 与探针挂载</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>站点</th><th>状态</th><th>HTTP</th><th>延迟</th><th>探针活跃</th><th>操作</th></tr>
          </thead>
          <tbody>
            ${targets.map((t) => {
              const p = probeResults.find((r) => r.slug === t.slug || r.slug === `${t.slug}-live`);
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
      <summary style="cursor:pointer;font-weight:550;font-size:13.5px">云端告警规则与探针接入（${rules.length} 条规则）</summary>
      <div style="margin-top:16px" class="grid-2">
        <div>
          <h3 style="margin-bottom:10px">阈值告警与 Webhook</h3>
          <div>
            ${rules.map((r) => `<div class="alert-row">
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
            <div style="grid-column:1/-1"><button class="btn sm primary" type="submit">保存到云端</button></div>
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
          <p class="muted" style="font-size:12px;margin-top:10px">自动采集 PV、Core Web Vitals（TTFB/FCP/LCP/CLS）与未捕获异常，直接写入 Cloudflare D1。</p>
        </div>
      </div>
    </details>
  `;

  $('#mon-probe', root).onclick = () => ctx.act.probeAllSites();
  $('#mon-refresh', root).onclick = () => ctx.refreshTelemetry(true).then(() => ctx.act.notify('遥测已刷新', 'ok'));

  $$('[data-audit]', root).forEach((b) => {
    b.onclick = async () => {
      const slug = b.dataset.audit;
      ui.audits ||= {};
      if (ui.audits[slug] && ui.audits[slug] !== 'loading') { delete ui.audits[slug]; renderMonitorPane(root, ctx); return; }
      ui.audits[slug] = 'loading'; renderMonitorPane(root, ctx);
      ui.audits[slug] = await runSiteAudit(slug);
      if (root.isConnected) renderMonitorPane(root, ctx);
    };
  });

  $('#rule-form', root).onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await ctx.act.addAlertRule({
      site: fd.get('site'), metric: fd.get('metric'), threshold: Number(fd.get('threshold')),
      channel: fd.get('channel'), webhook: String(fd.get('webhook') || '').trim(),
    });
    renderMonitorPane(root, ctx);
  };
  $$('[data-del-rule]', root).forEach((b) => {
    b.onclick = async () => {
      await ctx.deleteAlertRule(b.dataset.delRule);
      renderMonitorPane(root, ctx);
    };
  });
  $$('[data-test-rule]', root).forEach((b) => {
    b.onclick = () => {
      const r = rules.find((x) => x.id === b.dataset.testRule);
      if (r) ctx.fireAlert(r, { site: r.site === '*' ? 'hub' : r.site, metric: r.metric, value: r.threshold + 1, threshold: r.threshold, ts: Date.now() }, true);
    };
  });

  const slugIn = $('#probe-slug', root), codeEl = $('#probe-code', root);
  slugIn.oninput = () => { codeEl.textContent = probeSnippet(slugify(slugIn.value) || 'my-site'); };
  $('#probe-copy', root).onclick = () => copyText(codeEl.textContent).then(() => ctx.act.notify('接入代码已复制', 'ok'));
}

function renderAdminLinksPane(root, ctx) {
  const links = ctx.cloud.shortlinks || [];
  const origin = location.origin;

  root.innerHTML = `
    <div class="panel" style="margin-bottom:16px">
      <div class="panel-head">
        <h2>新增或更新云端短链</h2>
        <span class="muted">边缘 <code>HTTP 302</code> 直跳，跨设备 & 微信内全通用</span>
      </div>
      <form id="link-form" class="form-grid">
        <div class="field"><label>短链代号 (slug)</label><input name="slug" placeholder="例如 cleanbar" required maxlength="40"></div>
        <div class="field"><label>目标地址（URL 或子站代号）</label><input name="target" placeholder="https://github.com/vancats/van-cleanbar" required></div>
        <div class="field" style="grid-column:1/-1"><label>备注名称（可选）</label><input name="title" placeholder="方便后台识别的名称" maxlength="80"></div>
        <div style="grid-column:1/-1"><button class="btn sm primary" type="submit">保存短链到云端</button></div>
      </form>
    </div>

    <div class="table-wrap">
      <table class="data-table">
        <thead><tr><th>短链</th><th>备注</th><th>目标地址</th><th>云端点击</th><th>操作</th></tr></thead>
        <tbody>
          ${links.map((l) => `<tr>
            <td class="mono">/go/${esc(l.slug)}</td>
            <td class="muted">${esc(l.title || '—')}</td>
            <td class="mono muted" style="max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l.target)}</td>
            <td class="num">${l.clicks || 0}</td>
            <td>
              <div class="row">
                <button class="btn sm" type="button" data-copy="${esc(`${origin}/go/${l.slug}`)}">复制</button>
                <button class="btn sm ghost" type="button" data-lqr="${esc(l.slug)}">二维码</button>
                <a class="btn sm ghost" href="/go/${esc(l.slug)}" target="_blank" rel="noopener">测试 ↗</a>
                <button class="btn sm danger" type="button" data-ldel="${esc(l.slug)}">删除</button>
              </div>
            </td>
          </tr>`).join('') || '<tr><td colspan="5" class="muted" style="text-align:center">暂无云端短链</td></tr>'}
        </tbody>
      </table>
    </div>
    <div id="link-qr-box" class="panel" style="margin-top:16px" hidden></div>
  `;

  $('#link-form', root).onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const created = await ctx.act.createShortlink({
      slug: fd.get('slug'), target: fd.get('target'), title: fd.get('title'),
    });
    if (created) {
      e.target.reset();
      renderAdminLinksPane(root, ctx);
    }
  };
  $$('[data-lqr]', root).forEach((b) => {
    b.onclick = () => {
      const box = $('#link-qr-box', root);
      const url = `${origin}/go/${b.dataset.lqr}`;
      box.hidden = false;
      box.innerHTML = `<div class="row-between"><div class="row"><div style="width:96px;height:96px;border-radius:8px;overflow:hidden;background:#fff;padding:4px">${qrSvg(url)}</div><div><strong>${esc(url)}</strong><p class="muted" style="margin:4px 0 0;font-size:12px">手机扫码即可测试边缘 302 跳转</p></div></div><button class="btn sm ghost" type="button" id="lqr-close">关闭</button></div>`;
      $('#lqr-close', box).onclick = () => { box.hidden = true; };
    };
  });
  $$('[data-ldel]', root).forEach((b) => {
    b.onclick = async () => {
      await ctx.deleteShortlink(b.dataset.ldel);
      renderAdminLinksPane(root, ctx);
    };
  });
}

function renderAdminContentPane(root, ctx) {
  const { ui } = ctx;
  const notes = ctx.cloud.notes || [];
  const todos = ctx.cloud.todos || [];
  const active = notes.find((n) => n.id === ui.adminNoteId) || notes[0] || null;
  if (active && !ui.adminCreatingNote) ui.adminNoteId = active.id;
  const doneN = todos.filter((t) => t.done).length;

  root.innerHTML = `
    <div class="grid-2" style="align-items:start">
      <div class="panel">
        <div class="panel-head">
          <h2>云端文章管理 <span class="muted num">${notes.length} 篇</span></h2>
          <div class="row">
            <button class="btn sm primary" type="button" id="an-new">+ 新建文章</button>
            <button class="btn sm" type="button" id="an-digest">生成运维简报</button>
          </div>
        </div>
        <div class="vault-list" style="margin-bottom:14px;max-height:240px;overflow-y:auto">
          ${notes.map((n) => `<div class="alert-row" style="cursor:pointer;${active?.id === n.id && !ui.adminCreatingNote ? 'border-color:var(--brand)' : ''}" data-anid="${esc(n.id)}">
            <div style="min-width:0;flex:1">
              <div class="row"><strong style="font-size:13px">${esc(n.title)}</strong><span class="pill ${n.is_public ? 'ok' : ''}">${n.is_public ? '公开' : '私有'}</span></div>
              <div class="muted mono" style="font-size:11px">/p/${esc(n.slug || n.id)} · ${esc(n.date || '')}</div>
            </div>
            <button class="btn sm danger" type="button" data-andel="${esc(n.id)}">删除</button>
          </div>`).join('') || '<div class="muted" style="font-size:12.5px">暂无文章</div>'}
        </div>

        <form id="an-form" class="field" style="gap:10px">
          <div class="field"><label>文章标题</label><input id="an-title" value="${esc(ui.adminCreatingNote ? '' : active?.title || '')}" placeholder="输入文章标题" required></div>
          <div class="form-grid">
            <div class="field"><label>自定义短路径 (/p/slug)</label><input id="an-slug" value="${esc(ui.adminCreatingNote ? '' : active?.slug || '')}" placeholder="留空自动生成"></div>
            <div class="field"><label>标签（逗号分隔）</label><input id="an-tags" value="${esc(ui.adminCreatingNote ? '' : (active?.tags || []).join(', '))}" placeholder="macOS, 架构"></div>
          </div>
          <label class="row" style="cursor:pointer;font-size:13px">
            <input type="checkbox" id="an-pub" ${(ui.adminCreatingNote ? true : active?.is_public !== 0) ? 'checked' : ''} style="width:16px;height:16px;min-height:0">
            <span>设为公开文章（公开展示在数字花园与 /feed.xml）</span>
          </label>
          <div class="field"><label>正文（Markdown）</label><textarea id="an-body" rows="10" placeholder="支持标题、代码块、列表、链接…">${esc(ui.adminCreatingNote ? '' : active?.body || '')}</textarea></div>
          <div class="row">
            <button class="btn sm primary" type="submit">${ui.adminCreatingNote ? '发布到云端' : '保存更新'}</button>
            ${!ui.adminCreatingNote && active ? `<a class="btn sm ghost" href="/p/${esc(active.slug || active.id)}" target="_blank" rel="noopener">打开分享页 ↗</a>` : ''}
            ${!ui.adminCreatingNote && active ? `<button class="btn sm ghost" type="button" id="an-exp">导出 .md</button>` : ''}
          </div>
        </form>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h2>站长云端待办 <span class="muted num">${doneN}/${todos.length}</span></h2>
          ${doneN ? '<button class="btn sm ghost" type="button" id="atodo-clear">清空已完成</button>' : ''}
        </div>
        <form id="atodo-form" class="row" style="margin-bottom:14px">
          <input id="atodo-in" placeholder="输入待办事项，回车同步云端…" style="flex:1" maxlength="160" required>
          <button class="btn sm primary" type="submit">添加</button>
        </form>
        ${todos.length ? `<div class="vault-list">
          ${todos.map((t) => `<div class="alert-row">
            <label class="row" style="flex:1;cursor:pointer;min-width:0">
              <input type="checkbox" data-atid="${esc(t.id)}" ${t.done ? 'checked' : ''} style="width:16px;height:16px;min-height:0">
              <span style="${t.done ? 'text-decoration:line-through;color:var(--subtle)' : ''}">${esc(t.text)}</span>
            </label>
            <button class="btn sm ghost danger" type="button" data-atdel="${esc(t.id)}">删除</button>
          </div>`).join('')}
        </div>` : '<div class="empty-state">待办已清空。</div>'}
      </div>
    </div>
  `;

  $$('[data-anid]', root).forEach((row) => {
    row.onclick = (e) => {
      if (e.target.closest('[data-andel]')) return;
      ui.adminCreatingNote = false;
      ui.adminNoteId = row.dataset.anid;
      renderAdminContentPane(root, ctx);
    };
  });
  $$('[data-andel]', root).forEach((b) => {
    b.onclick = async (e) => {
      e.stopPropagation();
      if (!confirm('确定从云端删除该文章？')) return;
      await ctx.deleteNote(b.dataset.andel);
      renderAdminContentPane(root, ctx);
    };
  });
  $('#an-new', root).onclick = () => { ui.adminCreatingNote = true; renderAdminContentPane(root, ctx); };
  $('#an-digest', root).onclick = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const probes = ctx.state.probe?.results || [];
    const snap = ctx.lastSnapshot || { totals: { pv: 0, uv: 0 } };
    const body = [
      `## 站点拨测`,
      probes.length ? probes.map((r) => `- ${r.ok ? '在线' : '离线'} **${r.name || siteName(r.slug)}**${r.latencyMs != null ? ` · ${r.latencyMs}ms` : ''}`).join('\n') : '- 尚未拨测',
      `\n## 真实遥测\n- PV: ${snap.totals?.pv ?? 0} · UV: ${snap.totals?.uv ?? 0} · 异常: ${ctx.collectErrors().length}`,
    ].join('\n');
    const created = await ctx.act.addNote({ title: `运维简报 · ${today}`, content: body, tags: ['运维', '简报'], is_public: 0 });
    if (created) { ui.adminCreatingNote = false; ui.adminNoteId = created.id; renderAdminContentPane(root, ctx); }
  };
  $('#an-exp', root)?.addEventListener('click', () => {
    if (active) downloadFile(`${slugify(active.title) || active.id}.md`, `# ${active.title}\n\n${active.body}\n`, 'text/markdown;charset=utf-8');
  });
  $('#an-form', root).onsubmit = async (e) => {
    e.preventDefault();
    const saved = await ctx.saveCloudNote({
      id: ui.adminCreatingNote ? undefined : active?.id,
      slug: $('#an-slug', root).value.trim() || undefined,
      title: $('#an-title', root).value.trim(),
      tags: $('#an-tags', root).value.split(/[,，]/).map((x) => x.trim()).filter(Boolean),
      is_public: $('#an-pub', root).checked ? 1 : 0,
      body: $('#an-body', root).value,
    });
    if (saved) { ui.adminCreatingNote = false; ui.adminNoteId = saved.id; renderAdminContentPane(root, ctx); }
  };

  $('#atodo-form', root).onsubmit = async (e) => {
    e.preventDefault();
    const inp = $('#atodo-in', root);
    if (await ctx.act.addTodo(inp.value)) { inp.value = ''; renderAdminContentPane(root, ctx); }
  };
  $$('[data-atid]', root).forEach((cb) => {
    cb.onchange = async () => { await ctx.act.toggleTodo(cb.dataset.atid); renderAdminContentPane(root, ctx); };
  });
  $$('[data-atdel]', root).forEach((b) => {
    b.onclick = async () => { await ctx.deleteTodo(b.dataset.atdel); renderAdminContentPane(root, ctx); };
  });
  $('#atodo-clear', root)?.addEventListener('click', async () => {
    await ctx.clearCompletedTodos();
    renderAdminContentPane(root, ctx);
  });
}
