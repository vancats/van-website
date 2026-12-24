// VanCats 主站公开视图：home / play / notes / tools（私人管理后台见 admin-view.js）
import { SITES, APPS, LABS, MINI_GAMES, siteUrl } from './catalog.js';
import {
  esc, md, readingMinutes, fmtTime, ago, copyText, downloadFile,
  b64encode, b64decode, digest, uuid, slugify,
  deriveVaultKey, sealVaultBox, openVaultBox,
  qrSvg, FX_FALLBACK, convertFx,
  toggleAmbient, ambientOn,
} from './tools.js';
import { mountOrbitalGame, mountChromaGame } from './games.js';
import { renderAdmin, evRow } from './admin-view.js';

export { evRow };

// 公开顶栏 4 项核心导航（公私分层：admin 与 bot 不占公共展示位）
export const VIEWS = [
  { id: 'home', name: '概览' },
  { id: 'play', name: '游乐场' },
  { id: 'notes', name: '文章' },
  { id: 'tools', name: '工具' },
];

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

let viewCleanups = [];
export function cleanupView() {
  viewCleanups.splice(0).forEach((fn) => { try { fn(); } catch {} });
}
const onCleanup = (fn) => viewCleanups.push(fn);

// =====================================================================
// macOS 原生套件交互式 Mockup 预览
// =====================================================================
function renderMacMockup(appId, hiddenCleanbar) {
  if (appId === 'cleanbar') {
    return `
      <div class="mac-screen">
        <div class="mac-menubar">
          <span class="mac-apple"></span>
          <span class="mac-menu-bold">Finder</span>
          <span>文件</span><span>编辑</span><span>显示</span>
          <div class="mac-tray">
            ${hiddenCleanbar ? '' : '<span class="tray-ic">☁</span><span class="tray-ic">🎧</span><span class="tray-ic">⚡</span>'}
            <button type="button" class="tray-toggle" id="mock-cleanbar-btn" title="点击演示隐藏/展开">${hiddenCleanbar ? '⟨ 展开图标' : 'CleanBar ⟩'}</button>
            <span class="tray-capsule ${hiddenCleanbar ? 'muted-cap' : ''}">${hiddenCleanbar ? '已隐藏保护胶囊' : '● 实时活动'}</span>
            <span>21:40</span>
          </div>
        </div>
        <div class="mac-stage-body">
          <p class="muted" style="font-size:12.5px;margin:0">点击右上角 <code>CleanBar</code> 按钮，体验菜单栏图标与蓝色保护胶囊一键收纳。</p>
        </div>
      </div>`;
  }
  if (appId === 'quickbar') {
    return `
      <div class="mac-screen">
        <div class="qb-box">
          <div class="qb-input"><span class="qb-mag">⌘</span><span>trans 效率工具</span><kbd>⌥ Space</kbd></div>
          <div class="qb-row on"><span>🚀</span><strong>QuickBar.app</strong><small>应用 · Enter 启动</small></div>
          <div class="qb-row"><span>📄</span><strong>latest.json 方案.md</strong><small>Spotlight 文件 · ⌘Enter 打开目录</small></div>
          <div class="qb-row"><span>🌐</span><strong>efficiency tool → 效率工具</strong><small>多源实时翻译 · ⌘C 复制</small></div>
        </div>
      </div>`;
  }
  if (appId === 'snapflow') {
    return `
      <div class="mac-screen">
        <div class="sf-grid">
          <div class="sf-win sf-left"><span>VS Code</span><small>⌃⌥ ← 左半屏</small></div>
          <div class="sf-right-col">
            <div class="sf-win"><span>Safari</span><small>⌃⌥ U 右上</small></div>
            <div class="sf-win"><span>Terminal</span><small>⌃⌥ J 右下</small></div>
          </div>
        </div>
        <div class="sf-dock">
          <span class="tag">⌥ Tab 实时缩略图切窗</span>
          <span class="tag">15 项分屏热键</span>
        </div>
      </div>`;
  }
  if (appId === 'rightclick') {
    return `
      <div class="mac-screen">
        <div class="rc-menu">
          <div class="rc-item on"><span>✦ 新建空白文件</span><small>md / json / py / sh ▸</small></div>
          <div class="rc-item"><span>⌘ 用 VS Code / Cursor 打开</span><small>自定义应用</small></div>
          <div class="rc-sep"></div>
          <div class="rc-item"><span>✂ 剪切项目</span><small>⌘X 风格</small></div>
          <div class="rc-item"><span>⧉ 拷贝完整路径</span><small>/Users/…</small></div>
          <div class="rc-item danger"><span>⌫ 彻底删除</span><small>跳过废纸篓</small></div>
        </div>
      </div>`;
  }
  return `
    <div class="mac-screen">
      <div class="sc-grid">
        <div class="sc-key"><kbd>⌥ 1</kbd><span>Terminal</span></div>
        <div class="sc-key"><kbd>⌥ 2</kbd><span>Cursor</span></div>
        <div class="sc-key"><kbd>⌥ 3</kbd><span>Chrome</span></div>
        <div class="sc-key"><kbd>⌥ 4</kbd><span>WeChat</span></div>
      </div>
      <div class="sf-dock"><span class="tag">Carbon 全局热键 · 免辅助功能权限</span></div>
    </div>`;
}

// =====================================================================
// 1. HOME — 极简个人门户、macOS 五大套件 C 位、代表作 Bento 矩阵
// =====================================================================
function renderHome(el, ctx) {
  const { state, ui } = ctx;
  const pub = ctx.publicStatus;
  const onlineN = pub?.up ?? 0;
  const totalN = pub?.total ?? 0;
  const avgMs = pub?.avgLatencyMs ?? null;
  const pillDot = !pub ? '' : onlineN === totalN ? 'ok' : onlineN > 0 ? 'warn' : 'err';
  const pillText = !pub
    ? '全站服务状态检查中…'
    : `${onlineN}/${totalN} 线上服务正常${avgMs != null ? ` · ${avgMs}ms` : ''}`;

  const activeApp = APPS.find((a) => a.id === ui.activeApp) || APPS[0];
  ui.activeApp = activeApp.id;

  const categories = ['全部', '精选', '游戏', '创作', '网站'];
  const curCat = categories.includes(ui.siteFilter) ? ui.siteFilter : '全部';
  const filteredSites = curCat === '全部'
    ? SITES
    : curCat === '精选'
      ? SITES.filter((s) => s.featured)
      : SITES.filter((s) => s.tag === curCat);

  const publicNotes = (ctx.cloud.notes || []).filter((n) => n.is_public !== 0).slice(0, 4);
  const ghRepos = (ctx.github?.repos || []).slice(0, 5);
  const ghMeta = ctx.github ? `${ctx.github.source}` : '正在加载 GitHub 动态…';
  const siteProbeMap = new Map((pub?.sites || []).map((s) => [s.slug.replace(/-live$/, ''), s]));

  el.innerHTML = `
    <section class="hero">
      <div class="hero-glow" aria-hidden="true"></div>
      <div class="hero-body">
        <div class="hero-eyebrow"><span class="tag">Swift / Web / Edge</span><span class="muted">vancats.me</span></div>
        <h1>VanCats</h1>
        <p>独立开发者与效率工具作者 — 专注<strong>纯 Swift 零依赖 macOS 套件</strong>、交互式 Web 创作实验与边缘实用工具。</p>
        <div class="hero-cta">
          <button class="btn primary" type="button" data-go="play">进入游乐场</button>
          <button class="btn" type="button" id="hero-drop">跨设备速传</button>
          <a class="btn ghost" href="#macos-suite">浏览 macOS 套件 ↓</a>
        </div>
      </div>
      <div class="hero-meta">
        <button class="status-pill" type="button" id="home-health" title="站点可用性状态">
          <span class="dot ${pillDot}"></span>
          <span>${esc(pillText)}</span>
        </button>
        <div class="hero-actions">
          <button class="btn sm" type="button" data-palette>搜索 <kbd>⌘K</kbd></button>
          <button class="btn sm" type="button" data-bot>✦ VanBot</button>
        </div>
      </div>
    </section>

    <section class="sec" id="macos-suite">
      <div class="sec-head">
        <div>
          <h2>macOS 原生效率套件 <span class="muted num">${APPS.length} Apps</span></h2>
          <p class="sec-sub">纯 Swift / AppKit 编写 · 零第三方依赖 · 统一 <code>latest.json</code> 自动更新</p>
        </div>
        <span class="tag">Apple Silicon & Intel</span>
      </div>

      <div class="mac-spotlight panel">
        <div class="mac-tabs" role="tablist" aria-label="macOS 套件预览">
          ${APPS.map((a) => `<button type="button" role="tab" aria-selected="${a.id === activeApp.id}" class="mac-tab${a.id === activeApp.id ? ' on' : ''}" data-app-tab="${esc(a.id)}">
            <strong>${esc(a.name)}</strong>
            <small>v${esc(a.version)} · ${esc(a.badge)}</small>
          </button>`).join('')}
        </div>

        <div class="mac-stage">
          <div class="mac-info">
            <div class="row">
              <span class="pill ok">v${esc(activeApp.version)}</span>
              <span class="tag">${esc(activeApp.app)}</span>
              <span class="muted mono" style="font-size:11.5px">${esc(activeApp.bundleId)}</span>
            </div>
            <h3>${esc(activeApp.name)} — ${esc(activeApp.tagline)}</h3>
            <p class="app-desc">${esc(activeApp.desc)}</p>
            <ul class="mac-bullets">${activeApp.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
            <div class="cmd-line">
              <code>${esc(activeApp.install)}</code>
              <button class="btn sm primary" type="button" data-copy="${esc(activeApp.install)}">复制安装命令</button>
            </div>
            <div class="row">
              <a class="btn sm" href="${esc(activeApp.repo)}" target="_blank" rel="noopener">GitHub 源码 ↗</a>
              <button class="btn sm ghost" type="button" data-copy="${esc(`${location.origin}/app/${activeApp.id}`)}">复制分享链接</button>
            </div>
          </div>
          <div class="mac-visual" id="mac-visual-box">
            ${renderMacMockup(activeApp.id, ui.cleanbarHidden)}
          </div>
        </div>
      </div>

      <div class="mac-all-grid">
        ${APPS.map((a) => `<article class="app-card${a.id === activeApp.id ? ' is-current' : ''}">
          <div class="app-head">
            <div>
              <h3>${esc(a.name)}</h3>
              <span class="muted" style="font-size:12px">${esc(a.tagline)}</span>
            </div>
            <span class="tag">v${esc(a.version)}</span>
          </div>
          <p class="app-desc">${esc(a.desc)}</p>
          <div class="cmd-line">
            <code>${esc(a.install)}</code>
            <button class="btn sm" type="button" data-copy="${esc(a.install)}">复制</button>
          </div>
          <div class="row-between">
            <button class="btn sm ghost" type="button" data-app-tab="${esc(a.id)}">交互预览</button>
            <a class="btn sm ghost" href="${esc(a.repo)}" target="_blank" rel="noopener">GitHub ↗</a>
          </div>
        </article>`).join('')}
      </div>
    </section>

    <section class="sec">
      <div class="sec-head">
        <div>
          <h2>代表作与站点矩阵 <span class="muted num">${SITES.length}</span></h2>
          <p class="sec-sub">独立子域名部署，支持即时抽屉分屏预览</p>
        </div>
        <div class="filter-bar" role="tablist" aria-label="站点分类">
          ${categories.map((c) => `<button type="button" class="chip${c === curCat ? ' on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>
      </div>

      <div class="bento-grid">
        ${filteredSites.map((s) => {
          const p = siteProbeMap.get(s.slug) || siteProbeMap.get(s.subdomain);
          const dotCls = !p ? '' : p.ok ? 'ok' : 'err';
          const lat = !p ? s.host : p.ok && p.latencyMs != null ? `${p.latencyMs}ms` : '离线';
          const url = siteUrl(s, state.urlMode);
          const spanCls = s.featured && curCat === '全部' ? ' bento-feat' : '';
          return `<article class="site-card${spanCls}" data-kind="${esc(s.slug)}">
            <div class="site-head">
              <div class="site-name"><span class="dot ${dotCls}"></span><span>${esc(s.name)}</span><span class="tag">${esc(s.tag)}</span></div>
              <span class="latency">${esc(lat)}</span>
            </div>
            <div class="site-host">${esc(s.subdomain)}.vancats.me</div>
            <p class="site-desc">${esc(s.desc)}</p>
            <div class="site-actions">
              <button class="btn sm" type="button" data-split="${esc(s.slug)}">分屏预览</button>
              <a class="btn sm ghost" href="${esc(url)}" target="_blank" rel="noopener">独立访问 ↗</a>
            </div>
          </article>`;
        }).join('')}
      </div>
    </section>

    <section class="sec grid-2">
      <div class="panel">
        <div class="panel-head">
          <h2>游乐场 · 即开即玩</h2>
          <button class="btn sm ghost" type="button" data-go="play">全部游戏 →</button>
        </div>
        <div class="vault-list">
          ${MINI_GAMES.map((g) => `<div class="alert-row">
            <div>
              <strong>${esc(g.name)}</strong> <span class="tag">${esc(g.tag)}</span>
              <p class="muted" style="margin:3px 0 0;font-size:12.5px">${esc(g.desc)}</p>
            </div>
            <button class="btn sm primary" type="button" data-play-game="${esc(g.id)}">开始</button>
          </div>`).join('')}
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h2>精选文章</h2>
          <button class="btn sm ghost" type="button" data-go="notes">全部文章 →</button>
        </div>
        <div class="vault-list">
          ${publicNotes.map((n) => `<div class="alert-row" style="cursor:pointer" data-open-note="${esc(n.slug || n.id)}">
            <div style="min-width:0;flex:1">
              <strong style="font-size:13.5px">${esc(n.title)}</strong>
              <div class="muted" style="font-size:12px;margin-top:2px">${esc(n.date || '')} · 约 ${readingMinutes(n.body)} 分钟</div>
            </div>
            <span class="tag">${esc((n.tags || [])[0] || '文章')}</span>
          </div>`).join('') || '<div class="muted">暂无公开文章</div>'}
        </div>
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

  $('#home-health', el).onclick = () => ctx.refreshPublicStatus(true);
  $('#hero-drop', el).onclick = () => { ui.toolTab = 'drop'; ctx.act.navigateView('tools'); };
  $$('[data-app-tab]', el).forEach((b) => {
    b.onclick = () => {
      ui.activeApp = b.dataset.appTab;
      renderHome(el, ctx);
    };
  });
  const bindCleanbarMock = () => {
    $('#mock-cleanbar-btn', el)?.addEventListener('click', () => {
      ui.cleanbarHidden = !ui.cleanbarHidden;
      const box = $('#mac-visual-box', el);
      if (box) {
        box.innerHTML = renderMacMockup('cleanbar', ui.cleanbarHidden);
        bindCleanbarMock();
      }
    });
  };
  bindCleanbarMock();
  $$('[data-cat]', el).forEach((b) => {
    b.onclick = () => { ui.siteFilter = b.dataset.cat; renderHome(el, ctx); };
  });
  $$('[data-play-game]', el).forEach((b) => {
    b.onclick = () => { ui.gameTab = b.dataset.playGame; ctx.act.navigateView('play'); };
  });
  $$('[data-open-note]', el).forEach((row) => {
    row.onclick = () => { ui.noteSlug = row.dataset.openNote; ctx.act.navigateView('notes'); };
  });
}

// =====================================================================
// 2. PLAY — 游乐场（引力猫轨道 + 色彩直觉 + 云端 D1 排行榜）
// =====================================================================
function renderPlay(el, ctx) {
  const { ui } = ctx;
  const tab = MINI_GAMES.some((g) => g.id === ui.gameTab) ? ui.gameTab : 'orbital';

  el.innerHTML = `
    <div class="view-head">
      <div>
        <h1>VanCats 游乐场</h1>
        <p class="lead">零依赖原创交互小游戏，成绩实时写入 Cloudflare D1 全球排行榜。</p>
      </div>
      <div class="seg-tabs" style="margin:0" role="tablist">
        ${MINI_GAMES.map((g) => `<button type="button" class="seg-tab${g.id === tab ? ' on' : ''}" data-gtab="${esc(g.id)}">${esc(g.name)}</button>`).join('')}
      </div>
    </div>

    <div id="game-stage"></div>

    <section class="sec" style="margin-top:32px">
      <div class="sec-head"><h2>更多独立游戏子站</h2><span class="muted">全屏畅玩</span></div>
      <div class="grid-2">
        ${SITES.filter((s) => s.tag === '游戏').map((s) => `<div class="site-card">
          <div class="site-head">
            <div class="site-name"><span>${esc(s.name)}</span></div>
            <span class="tag">${esc(s.subdomain)}.vancats.me</span>
          </div>
          <p class="site-desc">${esc(s.desc)}</p>
          <div class="site-actions">
            <button class="btn sm" type="button" data-split="${esc(s.slug)}">分屏试玩</button>
            <a class="btn sm ghost" href="${esc(siteUrl(s, ctx.state.urlMode))}" target="_blank" rel="noopener">独立打开 ↗</a>
          </div>
        </div>`).join('')}
      </div>
    </section>
  `;

  $$('[data-gtab]', el).forEach((b) => {
    b.onclick = () => {
      cleanupView();
      ui.gameTab = b.dataset.gtab;
      renderPlay(el, ctx);
    };
  });

  const stage = $('#game-stage', el);
  const opts = { onToast: ctx.act.notify, onCleanup };
  if (tab === 'orbital') mountOrbitalGame(stage, opts);
  else mountChromaGame(stage, opts);
}

// =====================================================================
// 3. NOTES — 公开文章阅读器（数字花园 + /p/<slug> 分享）
// =====================================================================
function renderNotes(el, ctx) {
  const { ui } = ctx;
  const notes = (ctx.cloud.notes || []).filter((n) => n.is_public !== 0);
  const q = (ui.noteQ || '').trim().toLowerCase();
  const tag = ui.noteTag || '';
  const allTags = [...new Set(notes.flatMap((n) => n.tags || []))];
  const filtered = notes.filter((n) => {
    if (tag && !(n.tags || []).includes(tag)) return false;
    if (!q) return true;
    return (n.title + ' ' + n.body + ' ' + (n.tags || []).join(' ')).toLowerCase().includes(q);
  });
  const exact = filtered.find((n) => n.slug === ui.noteSlug || n.id === ui.noteSlug) || null;
  const loadingTarget = Boolean(ui.noteSlug && !exact && !ctx.cloud.notesLoaded);
  const missingTarget = Boolean(ui.noteSlug && !exact && !q && !tag && ctx.cloud.notesLoaded);
  const active = exact || (loadingTarget || missingTarget ? null : (filtered[0] || null));
  if (active && !ui.noteSlug) ui.noteSlug = active.slug || active.id;
  const rssUrl = `${location.origin}/feed.xml`;

  el.innerHTML = `
    <div class="view-head">
      <div>
        <h1>文章与数字花园</h1>
        <p class="lead">macOS Swift 工具开发复盘、架构思考与工程笔记。</p>
      </div>
      <div class="row">
        <button class="btn sm ghost" type="button" data-copy="${esc(rssUrl)}">复制 /feed.xml</button>
        <button class="btn sm" type="button" data-go="admin">站长写作入口</button>
      </div>
    </div>

    <div class="notes-layout">
      <aside class="notes-list">
        <input id="note-q" type="search" value="${esc(ui.noteQ || '')}" placeholder="搜索文章…" aria-label="搜索文章" style="margin-bottom:6px">
        ${allTags.length ? `<div class="filter-bar" style="margin-bottom:6px">
          <button type="button" class="chip${!tag ? ' on' : ''}" data-ntag="">全部</button>
          ${allTags.map((t) => `<button type="button" class="chip${t === tag ? ' on' : ''}" data-ntag="${esc(t)}">${esc(t)}</button>`).join('')}
        </div>` : ''}
        ${filtered.map((n) => `<button type="button" class="note-item${active?.id === n.id ? ' on' : ''}" data-nid="${esc(n.slug || n.id)}">
          <strong>${esc(n.title)}</strong>
          <small>${esc(n.date || '')} · 约 ${readingMinutes(n.body)} 分钟</small>
        </button>`).join('') || '<div class="muted" style="padding:16px;text-align:center;font-size:12.5px">无匹配文章</div>'}
      </aside>

      <div class="note-editor">
        ${active ? `
          <div class="row-between">
            <div>
              <h2 style="font-size:21px">${esc(active.title)}</h2>
              <div class="row" style="margin-top:6px">
                <span class="muted" style="font-size:12px">${esc(active.date || '')} · 约 ${readingMinutes(active.body)} 分钟阅读</span>
                ${(active.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}
              </div>
            </div>
            <div class="row">
              <button class="btn sm" type="button" id="note-share">复制分享链接</button>
              <button class="btn sm ghost" type="button" id="note-exp">导出 .md</button>
            </div>
          </div>
          <hr class="divider" style="margin:4px 0">
          <article class="md">${md(active.body)}</article>
        ` : loadingTarget
          ? '<div class="empty-state">正在加载云端文章…</div>'
          : missingTarget
            ? `<div class="empty-state"><p style="margin:0 0 12px">未找到文章「${esc(ui.noteSlug)}」，可能已设为私密或已被删除。</p><button class="btn sm primary" type="button" id="note-reset-slug">查看全部公开文章</button></div>`
            : '<div class="empty-state">暂无公开文章。</div>'}
      </div>
    </div>
  `;

  const qInput = $('#note-q', el);
  let imeComposing = false;
  const applyNoteFilter = () => {
    ui.noteQ = qInput.value;
    renderNotes(el, ctx);
    const i = $('#note-q', el);
    i?.focus();
    i?.setSelectionRange(i.value.length, i.value.length);
  };
  qInput.addEventListener('compositionstart', () => { imeComposing = true; });
  qInput.addEventListener('compositionend', () => { imeComposing = false; applyNoteFilter(); });
  qInput.oninput = () => { if (!imeComposing) applyNoteFilter(); };
  $('#note-reset-slug', el)?.addEventListener('click', () => {
    ui.noteSlug = filtered[0]?.slug || filtered[0]?.id || null;
    if (location.pathname.startsWith('/p/')) history.replaceState(null, '', '/notes');
    renderNotes(el, ctx);
  });
  $$('[data-ntag]', el).forEach((b) => { b.onclick = () => { ui.noteTag = b.dataset.ntag; renderNotes(el, ctx); }; });
  $$('[data-nid]', el).forEach((b) => {
    b.onclick = () => {
      ui.noteSlug = b.dataset.nid;
      if (location.pathname.startsWith('/p/')) history.replaceState(null, '', `/p/${b.dataset.nid}`);
      renderNotes(el, ctx);
    };
  });
  if (active) {
    $('#note-share', el).onclick = () => copyText(`${location.origin}/p/${active.slug || active.id}`).then(() => ctx.act.notify('分享链接已复制（含 OG 卡片信息）', 'ok'));
    $('#note-exp', el).onclick = () => downloadFile(`${slugify(active.title) || active.id}.md`, `# ${active.title}\n\n${active.body}\n`, 'text/markdown;charset=utf-8');
  }
}

// =====================================================================
// 4. TOOLS — 跨设备实用工具箱
// =====================================================================
const TOOL_TABS = [
  { id: 'drop', name: '跨设备速传' },
  { id: 'dev', name: '开发编解码' },
  { id: 'vault', name: '加密保险箱' },
  { id: 'nomad', name: '时区与汇率' },
  { id: 'pomo', name: '极简番茄钟' },
];

function renderTools(el, ctx) {
  const { ui } = ctx;
  const tab = TOOL_TABS.some((t) => t.id === ui.toolTab) ? ui.toolTab : 'drop';

  el.innerHTML = `
    <div class="view-head">
      <div>
        <h1>实用工具箱</h1>
        <p class="lead">跨设备云端速传（D1）+ 零上报本地开发与生活实用工具。</p>
      </div>
    </div>

    <div class="seg-tabs" role="tablist">
      ${TOOL_TABS.map((t) => `<button type="button" class="seg-tab${t.id === tab ? ' on' : ''}" data-ttab="${t.id}">${t.name}</button>`).join('')}
    </div>

    <div id="tool-stage"></div>

    <div class="panel" style="margin-top:28px">
      <div class="row-between">
        <div>
          <h3>本地偏好与快照备份</h3>
          <p class="muted" style="margin:2px 0 0;font-size:12.5px">导出或恢复浏览器本地工具偏好与数据（JSON）。</p>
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
  if (tab === 'drop') renderToolDrop(stage, ctx);
  else if (tab === 'dev') renderToolDev(stage, ctx);
  else if (tab === 'vault') renderToolVault(stage, ctx);
  else if (tab === 'nomad') renderToolNomad(stage, ctx);
  else renderToolPomo(stage, ctx);
}

// 4.0 跨设备云端速传 (Cloud Drop)
function renderToolDrop(root, ctx) {
  const { ui } = ctx;
  const presetCode = ui.dropCode || '';

  root.innerHTML = `
    <div class="grid-2">
      <form class="panel" id="drop-send-form">
        <div class="panel-head">
          <h2>发送到云端</h2>
          <span class="tag">D1 跨设备</span>
        </div>
        <div class="field" style="margin-bottom:10px">
          <label>标题备注（可选）</label>
          <input name="title" placeholder="例如：服务器配置片段 / 临时链接" maxlength="80">
        </div>
        <div class="field" style="margin-bottom:10px">
          <label>文本 / 代码 / 链接</label>
          <textarea name="content" rows="6" placeholder="在 Mac 上粘贴，手机扫码或凭 6 位取件码立即提取…" required maxlength="60000"></textarea>
        </div>
        <div class="form-grid" style="margin-bottom:12px">
          <div class="field">
            <label>有效期</label>
            <select name="ttl">
              <option value="10">10 分钟</option>
              <option value="60" selected>1 小时</option>
              <option value="1440">24 小时</option>
            </select>
          </div>
          <label class="row" style="align-self:end;min-height:36px;cursor:pointer">
            <input type="checkbox" name="burn" style="width:16px;height:16px;min-height:0">
            <span>阅后即焚（提取一次后立即销毁）</span>
          </label>
        </div>
        <button class="btn primary" type="submit" id="drop-send-btn">生成取件码与二维码</button>
        <div id="drop-created" style="margin-top:14px" hidden></div>
      </form>

      <div class="panel">
        <div class="panel-head">
          <h2>凭取件码提取</h2>
          <span class="muted" style="font-size:12px">支持 /d/CODE 直链</span>
        </div>
        <form id="drop-recv-form" class="row" style="margin-bottom:12px">
          <input id="drop-code-in" class="mono" value="${esc(presetCode)}" placeholder="输入 6 位取件码（如 K7M9P2）" maxlength="12" style="flex:1;text-transform:uppercase" required>
          <button class="btn primary" type="submit">提取</button>
        </form>
        <div id="drop-recv-box">
          <div class="empty-state">输入取件码，或在手机上打开分享的 <code>/d/取件码</code> 链接即可跨设备提取。</div>
        </div>
      </div>
    </div>
  `;

  const createdBox = $('#drop-created', root);
  const recvBox = $('#drop-recv-box', root);

  $('#drop-send-form', root).onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = $('#drop-send-btn', root);
    btn.disabled = true;
    btn.textContent = '上传中…';
    try {
      const r = await fetch('/api/drop', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          title: fd.get('title'),
          content: fd.get('content'),
          ttlMinutes: Number(fd.get('ttl')),
          burnAfterRead: Boolean(fd.get('burn')),
        }),
      });
      const j = await r.json();
      if (!r.ok || !j.code) throw new Error(j.error || '发送失败');
      const shareUrl = `${location.origin}/d/${j.code}`;
      createdBox.hidden = false;
      createdBox.innerHTML = `
        <div class="drop-result">
          <div class="drop-qr">${qrSvg(shareUrl)}</div>
          <div style="min-width:0;flex:1">
            <div class="muted" style="font-size:12px">取件码${j.burnAfterRead ? ' · 🔥 阅后即焚' : ''}</div>
            <div class="drop-code mono">${esc(j.code)}</div>
            <div class="row" style="margin-top:8px">
              <button type="button" class="btn sm primary" data-copy="${esc(j.code)}">复制取件码</button>
              <button type="button" class="btn sm" data-copy="${esc(shareUrl)}">复制链接</button>
            </div>
          </div>
        </div>`;
      ctx.act.notify(`速传已创建：${j.code}`, 'ok');
    } catch (err) {
      ctx.act.notify(err.message, 'warn');
    } finally {
      btn.disabled = false;
      btn.textContent = '生成取件码与二维码';
    }
  };

  async function lookupCode(rawCode, claim = false) {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) return;
    ui.dropCode = code;
    recvBox.innerHTML = '<div class="empty-state">正在从云端提取…</div>';
    try {
      const url = claim ? `/api/drop/${encodeURIComponent(code)}/claim` : `/api/drop/${encodeURIComponent(code)}`;
      const r = await fetch(url, { method: claim ? 'POST' : 'GET', cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || '取件码无效或已过期');
      if (j.locked && j.burnAfterRead) {
        recvBox.innerHTML = `
          <div class="alert-row" style="flex-direction:column;align-items:stretch;gap:10px">
            <div class="row-between">
              <strong>${esc(j.title || '阅后即焚速传')}</strong>
              <span class="pill warn">🔥 阅后即焚</span>
            </div>
            <p class="muted" style="margin:0;font-size:12.5px">该内容开启了「阅后即焚」，点击下方按钮提取后将立即从云端永久删除。</p>
            <button type="button" class="btn primary" id="drop-claim-btn">立即提取并销毁</button>
          </div>`;
        $('#drop-claim-btn', recvBox).onclick = () => lookupCode(code, true);
        return;
      }
      recvBox.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:10px">
          <div class="row-between">
            <strong>${esc(j.title || `取件码 ${j.code}`)}</strong>
            <span class="tag">${j.burnAfterRead ? '已从云端销毁' : `已读 ${j.views} 次`}</span>
          </div>
          <pre class="out-box" style="max-height:240px;overflow:auto">${esc(j.content)}</pre>
          <div class="row">
            <button type="button" class="btn sm primary" id="drop-copy-content">复制全部内容</button>
          </div>
        </div>`;
      $('#drop-copy-content', recvBox).onclick = () => copyText(j.content).then(() => ctx.act.notify('内容已复制', 'ok'));
    } catch (err) {
      recvBox.innerHTML = `<div class="empty-state">${esc(err.message)}</div>`;
    }
  }

  $('#drop-recv-form', root).onsubmit = (e) => {
    e.preventDefault();
    lookupCode($('#drop-code-in', root).value);
  };
  if (presetCode) lookupCode(presetCode, false);
}

// 4.1 开发编解码 + 二维码生成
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

      <div class="panel" style="grid-column:1/-1">
        <div class="panel-head"><h2>本地二维码生成（SVG）</h2><button class="btn sm ghost" type="button" id="qr-dl">下载 SVG</button></div>
        <div class="row" style="align-items:center;gap:20px">
          <div class="field" style="flex:1;min-width:220px">
            <label>任意链接或短文本</label>
            <input id="qr-in" value="https://vancats.me" placeholder="https://vancats.me">
          </div>
          <div id="qr-preview" style="width:108px;height:108px;border-radius:8px;overflow:hidden;background:#fff;padding:4px;flex-shrink:0"></div>
        </div>
      </div>
    </div>
  `;

  const jIn = $('#json-in', root), jSt = $('#json-st', root);
  const runJson = (spaces) => {
    try { jIn.value = JSON.stringify(JSON.parse(jIn.value), null, spaces); jSt.textContent = '✓ 有效 JSON'; }
    catch (e) { jSt.textContent = '✗ ' + e.message; }
  };
  $('#json-fmt', root).onclick = () => runJson(2);
  $('#json-min', root).onclick = () => runJson(0);
  $('#json-copy', root).onclick = () => copyText(jIn.value).then(() => ctx.act.notify('已复制', 'ok'));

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

  const hIn = $('#hash-in', root), hOut = $('#hash-out', root);
  hIn.oninput = async () => { hOut.textContent = hIn.value ? await digest('SHA-256', hIn.value) : '—'; };
  const uEl = $('#uuid-val', root);
  $('#uuid-gen', root).onclick = () => { uEl.textContent = uuid(); };
  $('#uuid-copy', root).onclick = () => copyText(uEl.textContent).then(() => ctx.act.notify('UUID 已复制', 'ok'));

  const qrIn = $('#qr-in', root), qrPrev = $('#qr-preview', root);
  let lastSvg = '';
  const drawQr = () => {
    try {
      lastSvg = qrSvg(qrIn.value || 'https://vancats.me');
      qrPrev.innerHTML = lastSvg;
    } catch (e) {
      qrPrev.innerHTML = `<div style="color:#111;font-size:11px;padding:8px">${esc(e.message)}</div>`;
    }
  };
  qrIn.oninput = drawQr;
  drawQr();
  $('#qr-dl', root).onclick = () => { if (lastSvg) downloadFile('vancats-qrcode.svg', lastSvg, 'image/svg+xml'); };
}

// 4.2 加密保险箱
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

// 4.3 时区与汇率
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

// 4.4 极简番茄钟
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
  play: renderPlay,
  notes: renderNotes,
  tools: renderTools,
  admin: renderAdmin,
};

export function renderView(id, el, ctx) {
  cleanupView();
  const fn = RENDERERS[id];
  if (fn && el) fn(el, ctx);
}
