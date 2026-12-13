// VanCats Nexus 扩展包（第 25–34 项能力）：拓扑星图 / 语音舱 / 周报 / 加密保险箱 / 海报 / RSS / 剪贴板 / 旅居汇率 / 体检 / Vim 导航。
// 对外契约：window.VanPlusBridge = { renderView, toggleShortcutsModal, startVoiceInput, speakBriefing, generateDigest, runSiteAudit }
import { esc, copyText, qrSvg, fmtTime, md } from './tools.js';
import { SITES, APPS, siteUrl } from './catalog.js';

export const PLUS_VIEWS = ['topology', 'digest', 'vault', 'poster', 'rss', 'scratch', 'nomad', 'audit'];
const HAS_DOM = typeof document !== 'undefined';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const hub = () => (typeof window !== 'undefined' ? window.VanHubBridge : null);
const hubState = () => { try { return hub()?.getState?.() || {}; } catch { return {}; } };
const probeSnap = (ctx) => { try { return window.VanProbe?.getLocalSnapshot?.() || ctx?.lastSnapshot || null; } catch { return ctx?.lastSnapshot || null; } };
const nav = (id) => { if (hub()?.navigateView) hub().navigateView(id); else location.hash = id; };
const loadJSON = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } };
const saveJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast('本地存储写入失败：' + e.message, 'warn'); return false; } };
const cssVar = (n) => getComputedStyle(document.body).getPropertyValue(n).trim() || '#888';
const head = (no, title, lead, extra = '') => `<div class="view-head"><div><p class="eyebrow">${no}</p><h1>${title}</h1><p class="lead">${lead}</p></div>${extra}</div>`;
function toast(msg, type = 'info') {
  const box = HAS_DOM && $('#toasts'); if (!box) return;
  const el = document.createElement('div'); el.className = `toast ${type}`; el.textContent = String(msg);
  box.appendChild(el); setTimeout(() => el.classList.add('out'), 3200); setTimeout(() => el.remove(), 3700);
}
function download(name, blobOrText, type = 'text/plain') {
  const blob = blobOrText instanceof Blob ? blobOrText : new Blob([blobOrText], { type });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function askBot(text) {
  if (window.VanBot?.ask) { window.VanBot.openDrawer?.(); window.VanBot.ask(text); return true; }
  copyText(text); nav('bot'); toast('VanBot 尚未加载，指令已复制到剪贴板', 'warn'); return false;
}
const sumPv = (snap) => +(snap?.totals?.pv || 0);
const hottest = (snap) => Object.entries(snap?.bySite || {}).sort((a, b) => (b[1].pv || 0) - (a[1].pv || 0))[0];
const siteName = (slug) => slug === 'hub' ? '主站 Hub' : (SITES.find((s) => s.slug === slug)?.name || slug);

// ---------- 视图生命周期（离开视图时释放 RAF / 定时器 / 订阅） ----------
let live = { id: null, el: null, cleanups: [] };
const onCleanup = (fn) => live.cleanups.push(fn);
function teardown() { live.cleanups.splice(0).forEach((fn) => { try { fn(); } catch {} }); live.id = null; live.el = null; }

export function renderView(viewId, el, ctx = {}) {
  if (!PLUS_VIEWS.includes(viewId) || !el) return false;
  teardown(); live = { id: viewId, el, cleanups: [] };
  el.classList.add('pp-view');
  try { RENDER[viewId](el, ctx); } catch (e) { el.innerHTML = `<div class="panel pp-error">视图「${esc(viewId)}」渲染失败：${esc(e.message)}</div>`; console.error(e); }
  return true;
}

// =====================================================================
// #25 子站实时脉冲拓扑星图
// =====================================================================
const API_NODES = ['telemetry', 'probe', 'audit', 'guestbook', 'feed.json'];
function viewTopology(el, ctx) {
  el.innerHTML = head('25 · PULSE CONSTELLATION', '子站实时脉冲拓扑星图', '中心恒星为 vancats.me 主站中枢，内环 7 座网站星球、外环 macOS 原生套件与 /api/* Serverless 节点。子站每产生一条遥测事件，就会向中枢发射一束能量粒子。',
    `<div class="head-actions"><button class="btn primary" data-pulse>⚡ 发射全站脉冲测试</button></div>`) +
    `<div class="pp-topo"><div class="panel pp-topo-stage"><canvas class="pp-topo-canvas" role="img" aria-label="子站拓扑星图，悬停或点击星球查看详情"></canvas>
      <div class="pp-topo-legend"><span><i class="dot ok"></i>在线</span><span><i class="dot bad"></i>异常</span><span><i class="dot dim"></i>未拨测</span><span class="muted">悬停预览 · 点击固定</span></div></div>
      <aside class="panel pp-topo-info" aria-live="polite"></aside></div>`;
  const cv = $('.pp-topo-canvas', el), g = cv.getContext('2d'), info = $('.pp-topo-info', el);
  const nodes = [{ id: 'hub', name: 'vancats.me 主站中枢', icon: '✦', kind: 'hub' },
    ...SITES.map((s, i) => ({ id: s.slug, name: s.name, icon: s.icon, kind: 'site', ring: 1, i, n: SITES.length, site: s })),
    ...[...APPS.map((a) => ({ id: 'app:' + a.id, name: a.name, icon: a.icon, kind: 'app', desc: a.desc })), ...API_NODES.map((x) => ({ id: 'api:' + x, name: '/api/' + x, icon: 'λ', kind: 'api' }))]
      .map((nd, i, arr) => ({ ...nd, ring: 2, i, n: arr.length }))];
  const byId = Object.fromEntries(nodes.map((nd) => [nd.id, nd]));
  let W = 0, H = 0, dpr = 1, raf = 0, colors = {}, colorAt = 0, hover = null, selected = 'hub', shownKey = '', infoAt = 0;
  const particles = [], ripples = [], feed = [], started = performance.now();
  const resize = () => { dpr = Math.min(2, window.devicePixelRatio || 1); W = cv.clientWidth || 800; H = cv.clientHeight || 520; cv.width = W * dpr; cv.height = H * dpr; };
  resize();
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null; ro?.observe(cv); onCleanup(() => ro?.disconnect());
  const status = (id) => {
    const p = (hubState().probe?.results || []).find((r) => r.slug === id); if (p) return p.ok ? 'ok' : 'bad';
    const s = probeSnap(ctx)?.bySite?.[id]?.status; return s === 'up' || s === 'ok' ? 'ok' : s === 'down' ? 'bad' : 'dim';
  };
  function place(t) {
    const cx = W / 2, cy = H / 2, m = Math.min(W, H);
    for (const nd of nodes) {
      if (nd.kind === 'hub') { nd.x = cx; nd.y = cy; nd.r = Math.max(22, m * 0.055); continue; }
      const R = nd.ring === 1 ? m * 0.27 : m * 0.43, a = (nd.i / nd.n) * Math.PI * 2 + t * (nd.ring === 1 ? 0.00006 : -0.00003);
      nd.x = cx + Math.cos(a) * R * (W > H ? 1.25 : 1); nd.y = cy + Math.sin(a) * R; nd.r = nd.ring === 1 ? 15 : 10;
    }
  }
  function fire(slug) {
    const nd = byId[slug] || byId['api:telemetry']; const now = performance.now();
    if (nd.id === 'hub') ripples.push({ nd, born: now, dur: 900 });
    else { particles.push({ nd, born: now, dur: 1100 + Math.random() * 400, bend: (Math.random() - 0.5) * 0.6 }); ripples.push({ nd, born: now, dur: 700 }); nd.flash = now; }
    feed.unshift({ slug: nd.id, at: Date.now() }); feed.length = Math.min(feed.length, 6);
    if (particles.length > 160) particles.splice(0, particles.length - 160);
  }
  const unsub = (() => { try { return window.VanProbe?.subscribe?.((evts) => [].concat(evts || []).slice(0, 40).forEach((e) => e && fire(e.site || 'hub'))); } catch { return null; } })();
  onCleanup(() => { try { typeof unsub === 'function' && unsub(); } catch {} });
  $('[data-pulse]', el).onclick = () => {
    SITES.forEach((s, i) => setTimeout(() => cv.isConnected && fire(s.slug), i * 140));
    API_NODES.forEach((x, i) => setTimeout(() => cv.isConnected && fire('api:' + x), 1000 + i * 120));
    try { window.VanProbe?.simulateBurst?.({ mode: 'spike', count: 12 }); } catch {}
    toast('⚡ 全站脉冲已发射', 'ok');
  };
  function renderInfo() {
    const nd = byId[hover || selected] || byId.hub, snap = probeSnap(ctx), key = nd.id + '|' + (hover ? 'h' : 's');
    if (key === shownKey && performance.now() - infoAt < 2000) return; shownKey = key; infoAt = performance.now();
    const st = status(nd.id), probe = (hubState().probe?.results || []).find((r) => r.slug === nd.id), s = snap?.bySite?.[nd.id] || {};
    const row = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`;
    let body = '';
    if (nd.kind === 'hub') body = `<div class="pp-kv">${row('总 PV', sumPv(snap))}${row('总 UV', snap?.totals?.uv || 0)}${row('在线会话', snap?.totals?.online || 0)}${row('错误', snap?.totals?.errors || 0)}${row('最热子站', hottest(snap) ? esc(siteName(hottest(snap)[0])) : '—')}</div>`;
    else if (nd.kind === 'site') body = `<div class="pp-kv">${row('状态', `<span class="pp-st ${st}">${st === 'ok' ? '在线' : st === 'bad' ? '异常' : '未拨测'}</span>`)}${row('PV / UV', `${s.pv || 0} / ${s.uv || 0}`)}${row('在线', s.online || 0)}${row('延迟', (probe?.latencyMs ?? s.latencyMs) != null ? (probe?.latencyMs ?? s.latencyMs) + ' ms' : '—')}${row('错误', s.errors || 0)}${row('最近活跃', s.lastSeen ? fmtTime(s.lastSeen) : '—')}</div>
      <p class="sm muted mono">${esc(siteUrl(nd.site))}</p><div class="card-actions"><button class="btn sm primary" data-open="split">分屏打开</button><button class="btn sm" data-open="tab">新标签访问</button></div>`;
    else if (nd.kind === 'app') body = `<p class="sm muted">${esc(nd.desc || 'macOS 原生套件')}</p><div class="card-actions"><button class="btn sm" data-go="toolbox">查看软件矩阵</button></div>`;
    else body = `<p class="sm muted">Serverless 函数节点，经 <code>/api/*</code> 重写到 Netlify Functions / 本地 server.mjs。</p><div class="card-actions"><a class="btn sm" href="${esc(nd.name)}" target="_blank" rel="noopener">GET ${esc(nd.name)}</a></div>`;
    info.innerHTML = `<div class="pp-topo-title"><span class="pp-topo-icon">${nd.icon}</span><div><b>${esc(nd.name)}</b><small>${{ hub: '主站中枢', site: '网站星球 · 内环', app: 'macOS 原生套件 · 外环', api: 'Serverless 节点 · 外环' }[nd.kind]}${hover ? ' · 预览' : ''}</small></div></div>${body}
      <h4 class="pp-sub">实时脉冲</h4><ul class="pp-feed">${feed.map((f) => `<li><span>${fmtTime(f.at)}</span>${esc(siteName(f.slug.replace(/^api:/, '/api/')))}</li>`).join('') || '<li class="muted">等待遥测事件…</li>'}</ul>`;
    $$('[data-open]', info).forEach((b) => b.onclick = () => hub()?.openSite ? hub().openSite(nd.id, { mode: b.dataset.open }) : window.open(siteUrl(nd.site), '_blank', 'noopener'));
    $$('[data-go]', info).forEach((b) => b.onclick = () => nav(b.dataset.go));
  }
  const hit = (e) => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return nodes.find((nd) => Math.hypot(nd.x - x, nd.y - y) <= nd.r + 6)?.id || null; };
  cv.onmousemove = (e) => { const h = hit(e); if (h !== hover) { hover = h; cv.style.cursor = h ? 'pointer' : 'default'; renderInfo(); } };
  cv.onmouseleave = () => { hover = null; renderInfo(); };
  cv.onclick = (e) => { const h = hit(e); if (h) { selected = h; hover = null; shownKey = ''; renderInfo(); } };
  function frame(now) {
    if (!cv.isConnected || (!el.classList.contains('active') && now - started > 1500)) { raf = 0; return; } // 离开视图即停，省 CPU
    if (now - colorAt > 1000) { colorAt = now; colors = { accent: cssVar('--accent'), text: cssVar('--text'), muted: cssVar('--muted'), line: cssVar('--line2'), ok: cssVar('--ok'), bad: cssVar('--bad'), info: cssVar('--info'), bg: cssVar('--bg'), dim: cssVar('--dim') }; }
    place(now); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const hubN = byId.hub, sx = W > H ? 1.25 : 1, m = Math.min(W, H);
    g.strokeStyle = colors.line; g.lineWidth = 1; g.setLineDash([3, 6]);
    for (const R of [m * 0.27, m * 0.43]) { g.beginPath(); g.ellipse(hubN.x, hubN.y, R * sx, R, 0, 0, Math.PI * 2); g.stroke(); }
    g.setLineDash([]); g.globalAlpha = 0.25;
    for (const nd of nodes) if (nd.ring === 1) { g.beginPath(); g.moveTo(hubN.x, hubN.y); g.lineTo(nd.x, nd.y); g.stroke(); }
    g.globalAlpha = 1;
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i], k = (now - rp.born) / rp.dur; if (k >= 1) { ripples.splice(i, 1); continue; }
      g.strokeStyle = colors.accent; g.globalAlpha = 1 - k; g.lineWidth = 2; g.beginPath(); g.arc(rp.nd.x, rp.nd.y, rp.nd.r + k * 34, 0, Math.PI * 2); g.stroke();
    }
    g.globalAlpha = 1;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i], k = (now - p.born) / p.dur;
      if (k >= 1) { particles.splice(i, 1); ripples.push({ nd: hubN, born: now, dur: 800 }); hubN.flash = now; continue; }
      const mx = (p.nd.x + hubN.x) / 2 - (hubN.y - p.nd.y) * p.bend, my = (p.nd.y + hubN.y) / 2 + (hubN.x - p.nd.x) * p.bend;
      for (let j = 0; j < 7; j++) {
        const t = Math.max(0, k - j * 0.025), u = 1 - t, x = u * u * p.nd.x + 2 * u * t * mx + t * t * hubN.x, y = u * u * p.nd.y + 2 * u * t * my + t * t * hubN.y;
        g.globalAlpha = (1 - j / 7) * 0.9; g.fillStyle = j ? colors.accent : colors.text; g.beginPath(); g.arc(x, y, 3.2 - j * 0.35, 0, Math.PI * 2); g.fill();
      }
    }
    g.globalAlpha = 1; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const nd of nodes) {
      const st = nd.kind === 'site' ? status(nd.id) : null, fl = nd.flash ? Math.max(0, 1 - (now - nd.flash) / 600) : 0, act = nd.id === hover || nd.id === selected;
      g.shadowColor = colors.accent; g.shadowBlur = nd.kind === 'hub' ? 26 + Math.sin(now / 500) * 8 : fl * 22 + (act ? 12 : 0);
      g.fillStyle = nd.kind === 'hub' ? colors.accent : colors.bg; g.beginPath(); g.arc(nd.x, nd.y, nd.r + fl * 4, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
      g.lineWidth = act ? 2.5 : 1.5; g.strokeStyle = st ? colors[st] : nd.kind === 'api' ? colors.info : nd.kind === 'hub' ? colors.accent : colors.muted; g.stroke();
      g.font = `${nd.kind === 'hub' ? Math.round(nd.r * 0.9) : nd.r + 2}px ${cssVar('--font') || 'sans-serif'}`; g.fillStyle = nd.kind === 'hub' ? cssVar('--accent-ink') : colors.text;
      g.fillText(nd.kind === 'api' ? 'λ' : nd.icon, nd.x, nd.y + 1);
      if (nd.kind !== 'app' || act) { g.font = `${nd.kind === 'hub' ? 12 : 11}px ${cssVar('--font')}`; g.fillStyle = act ? colors.text : colors.muted; g.fillText(nd.kind === 'hub' ? 'vancats.me' : nd.name.length > 9 && nd.kind === 'site' ? nd.name.slice(0, 8) + '…' : nd.name, nd.x, nd.y + nd.r + 13); }
    }
    if (now - infoAt > 2000) renderInfo();
    raf = requestAnimationFrame(frame);
  }
  renderInfo(); raf = requestAnimationFrame(frame);
  onCleanup(() => { cancelAnimationFrame(raf); raf = 0; });
}

// =====================================================================
// #26 VanBot 语音对讲与 TTS 晨报播报舱
// =====================================================================
const VOICE_SAMPLES = ['打开街机厅分屏', '拨测全部站点', '开始专注 25 分钟', '生成本周运维周报', '伊斯坦布尔现在几点'];
let recog = null;
function voicePanel(state = 'menu', text = '') {
  let p = $('#pp-voice');
  if (!p) { p = document.createElement('div'); p.id = 'pp-voice'; p.className = 'pp-voice'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'VanBot 语音舱'); document.body.appendChild(p); }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  p.hidden = false;
  p.innerHTML = `<div class="pp-voice-head"><b>🎙️ VanBot 语音舱</b><button class="pp-x" data-x aria-label="关闭">×</button></div>
    ${state === 'listen' ? `<div class="pp-voice-live"><span class="pp-wave"><i></i><i></i><i></i><i></i></span>正在聆听（zh-CN）…<button class="btn sm" data-stop>停止</button></div>` : ''}
    ${text ? `<p class="pp-voice-text">「${esc(text)}」</p>` : ''}
    ${SR ? '' : '<p class="sm muted">当前浏览器不支持语音识别，点击下方口令即可一键模拟发送给 VanBot：</p>'}
    <div class="pp-voice-samples">${VOICE_SAMPLES.map((s) => `<button class="chip" data-say="${esc(s)}">“${esc(s)}”</button>`).join('')}</div>
    <div class="card-actions">${SR && state !== 'listen' ? '<button class="btn sm primary" data-listen>🎙️ 开始聆听</button>' : ''}<button class="btn sm" data-brief>🔊 播报全站简报</button><button class="btn sm ghost" data-hush>静音</button></div>`;
  $('[data-x]', p).onclick = () => { try { recog?.abort(); } catch {} p.hidden = true; };
  $('[data-stop]', p) && ($('[data-stop]', p).onclick = () => { try { recog?.stop(); } catch {} });
  $('[data-listen]', p) && ($('[data-listen]', p).onclick = () => startVoiceInput());
  $('[data-brief]', p).onclick = () => speakBriefing();
  $('[data-hush]', p).onclick = () => { try { speechSynthesis.cancel(); } catch {} };
  $$('[data-say]', p).forEach((b) => b.onclick = () => { askBot(b.dataset.say); p.hidden = true; });
  return p;
}
export function startVoiceInput() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { voicePanel('menu'); return false; }
  try { recog?.abort(); } catch {}
  try {
    recog = new SR(); recog.lang = 'zh-CN'; recog.interimResults = true; recog.maxAlternatives = 1;
    let finalText = '';
    recog.onresult = (e) => { const r = [...e.results].map((x) => x[0].transcript).join(''); finalText = r; const t = $('#pp-voice .pp-voice-text'); if (t) t.textContent = `「${r}」`; else voicePanel('listen', r); };
    recog.onerror = (e) => { voicePanel('menu'); toast(e.error === 'not-allowed' ? '麦克风权限被拒绝，可改用下方口令' : `语音识别中断：${e.error}`, 'warn'); };
    recog.onend = () => { if (finalText.trim()) { askBot(finalText.trim()); toast(`🎙️ 已发送：${finalText.trim()}`, 'ok'); const p = $('#pp-voice'); if (p) p.hidden = true; } else if ($('#pp-voice .pp-voice-live')) voicePanel('menu'); };
    recog.start(); voicePanel('listen'); return true;
  } catch (e) { voicePanel('menu'); return false; }
}
export function briefingText(st = hubState(), snap = probeSnap()) {
  const res = st.probe?.results || [], online = res.length ? res.filter((r) => r.ok).length : null, top = hottest(snap);
  const todos = (st.todos || []).filter((t) => !t.done);
  return [`早上好，这里是 VanCats Nexus 全站简报。`,
    online == null ? `共有 ${SITES.length + 1} 个站点，尚未执行拨测。` : `${res.length} 个站点中 ${online} 个在线${online < res.length ? `，${res.length - online} 个异常，请尽快排查` : '，全部运行正常'}。`,
    `累计页面浏览 ${sumPv(snap)} 次${top ? `，最热门的子站是${siteName(top[0])}，浏览 ${top[1].pv || 0} 次` : ''}。`,
    todos.length ? `你还有 ${todos.length} 项待办，首要事项：${todos.slice(0, 2).map((t) => t.text).join('；')}。` : '待办已全部清空，干得漂亮。',
    `今日已完成番茄钟 ${st.pomodoro?.done || 0} 个。祝你高效的一天！`].join('');
}
export function speakBriefing() {
  const text = briefingText();
  if (!('speechSynthesis' in window)) { toast(text, 'info'); return text; }
  try {
    speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'zh-CN'; u.rate = 1.05;
    const v = speechSynthesis.getVoices().find((x) => /zh[-_]CN/i.test(x.lang)); if (v) u.voice = v;
    speechSynthesis.speak(u); toast('🔊 正在播报全站简报', 'ok');
  } catch { toast(text, 'info'); }
  return text;
}
function mountVoiceButton() {
  const bar = $('.top-actions'); if (!bar || $('#pp-voice-btn')) return;
  const b = document.createElement('button'); b.id = 'pp-voice-btn'; b.type = 'button'; b.className = 'pp-voice-btn'; b.title = 'VanBot 语音对讲（右键：播报全站简报）'; b.textContent = '🎙️ 语音';
  b.onclick = () => startVoiceInput(); b.oncontextmenu = (e) => { e.preventDefault(); voicePanel('menu'); };
  bar.prepend(b);
}

// =====================================================================
// #27 全站运维与个人效率周报生成器
// =====================================================================
export function generateDigest(kind = 'weekly', ctx) {
  const st = hubState(), snap = probeSnap(ctx), res = st.probe?.results || [], todos = st.todos || [], done = todos.filter((t) => t.done).length;
  const d = new Date(), title = kind === 'daily' ? `VanCats 晨报 · ${d.toLocaleDateString('zh-CN')}` : `VanCats 周报 · ${d.getFullYear()} 第 ${Math.ceil(((d - new Date(d.getFullYear(), 0, 1)) / 864e5 + new Date(d.getFullYear(), 0, 1).getDay() + 1) / 7)} 周`;
  const rows = Object.entries(snap?.bySite || {}).sort((a, b) => (b[1].pv || 0) - (a[1].pv || 0));
  return `# ${title}

> 生成于 ${d.toLocaleString('zh-CN', { hour12: false })} · 数据源：${esc(snap?.source || 'VanProbe 本地实时流')}

## 📈 流量概览
- 总 PV：**${sumPv(snap)}** · UV：**${snap?.totals?.uv || 0}** · 在线会话：${snap?.totals?.online || 0}
- 错误事件：${snap?.totals?.errors || 0} · 自定义事件：${snap?.totals?.customEvents || 0}${snap?.totals?.avgLcpMs ? ` · 平均 LCP ${Math.round(snap.totals.avgLcpMs)} ms` : ''}

${rows.length ? `| 站点 | PV | UV | 错误 |\n| --- | --- | --- | --- |\n${rows.map(([k, v]) => `| ${siteName(k)} | ${v.pv || 0} | ${v.uv || 0} | ${v.errors || 0} |`).join('\n')}` : '_暂无分站遥测数据_'}

## 🩺 站点拨测
${res.length ? res.map((r) => `- ${r.ok ? '✅' : '❌'} ${r.name || siteName(r.slug)}${r.latencyMs != null ? ` · ${r.latencyMs} ms` : ''}`).join('\n') : '- 尚未拨测（在 VanBot 输入“拨测全部站点”）'}

## 🍅 专注与待办
- 番茄钟完成：**${st.pomodoro?.done || 0}** 个（每个 ${st.pomodoro?.minutes || 25} 分钟）
- 待办完成率：**${todos.length ? Math.round((done / todos.length) * 100) : 0}%**（${done}/${todos.length}）
${todos.filter((t) => !t.done).slice(0, 5).map((t) => `- [ ] ${t.text}`).join('\n')}

## 🌱 数字花园
- 文章总数：**${(st.notes || []).length}** 篇${(st.notes || [])[0] ? `，最新：《${st.notes[0].title}》` : ''}

---
_由 VanCats Nexus 第 27 项能力自动生成_
`;
}
function viewDigest(el, ctx) {
  let kind = 'weekly';
  el.innerHTML = head('27 · OPS DIGEST', '全站运维与个人效率周报', '自动汇总 VanProbe 流量、拨测状态、番茄钟与待办完成率、数字花园文章数，一键生成 Markdown 晨报 / 周报。',
    `<div class="head-actions"><div class="chips pp-nomb"><button class="chip" data-kind="daily">晨报</button><button class="chip on" data-kind="weekly">周报</button></div><button class="btn" data-regen>↻ 重新生成</button></div>`) +
    `<div class="grid two pp-digest"><div class="panel"><div class="panel-head"><h2>Markdown 源码</h2><small>可直接编辑</small></div><textarea class="pp-md" spellcheck="false" aria-label="Markdown 源码"></textarea>
      <div class="card-actions"><button class="btn sm" data-copy>复制 Markdown</button><button class="btn sm" data-dl>下载 .md</button><button class="btn sm primary" data-pub>🌱 一键发布到数字花园</button></div></div>
      <div class="panel"><div class="panel-head"><h2>实时预览</h2></div><article class="pp-preview prose"></article></div></div>`;
  const ta = $('.pp-md', el), pv = $('.pp-preview', el);
  const preview = () => { pv.innerHTML = md(ta.value); };
  const gen = () => { ta.value = generateDigest(kind, ctx); preview(); };
  ta.oninput = preview;
  $$('[data-kind]', el).forEach((b) => b.onclick = () => { kind = b.dataset.kind; $$('[data-kind]', el).forEach((x) => x.classList.toggle('on', x === b)); gen(); });
  $('[data-regen]', el).onclick = gen;
  $('[data-copy]', el).onclick = async () => { await copyText(ta.value); toast('Markdown 已复制', 'ok'); };
  $('[data-dl]', el).onclick = () => download(`vancats-${kind}-${new Date().toISOString().slice(0, 10)}.md`, ta.value, 'text/markdown');
  $('[data-pub]', el).onclick = () => {
    const title = (ta.value.match(/^#\s+(.+)$/m) || [])[1] || 'VanCats 周报';
    if (hub()?.addNote) hub().addNote({ title, content: ta.value, tags: ['周报', '自动生成'] }); else toast('主站桥接未就绪，无法发布', 'warn');
  };
  gen();
}

// =====================================================================
// #28 零知识端到端加密私密保险箱（PBKDF2-SHA256 150k + AES-GCM-256）
// =====================================================================
const VKEY = 'vanhub_vault_v1', ITER = 150000;
let vault = { key: null, salt: null, items: [] }; // 主口令派生密钥仅驻留内存
export const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export async function deriveKey(pw, salt, iter = ITER) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function sealBox(key, salt, items) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(items)));
  return { v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, cipher: 'AES-GCM-256', salt: b64(salt), iv: b64(iv), ct: b64(ct), updatedAt: Date.now() };
}
export async function openBox(box, pw) {
  const salt = unb64(box.salt), key = await deriveKey(pw, salt, box.iter || ITER);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.ct)); // 口令错误或密文被改 → 抛 OperationError
  return { key, salt, items: JSON.parse(new TextDecoder().decode(pt)) };
}
const persistVault = async () => saveJSON(VKEY, await sealBox(vault.key, vault.salt, vault.items));
const VCATS = ['API Key', 'SSH', '恢复码', '密码', '其他'];
function viewVault(el) {
  const box = loadJSON(VKEY, null), crypt = globalThis.crypto?.subtle;
  const intro = head('28 · ZERO-KNOWLEDGE VAULT', '零知识加密私密保险箱', `Web Crypto 原生加密：PBKDF2-SHA256 ${ITER.toLocaleString()} 次迭代 + 16B 随机盐 + 12B IV + AES-GCM-256。主口令只在内存中，localStorage 只存密文。`,
    vault.key ? `<div class="head-actions"><button class="btn" data-export>导出密文备份</button><button class="btn primary" data-lock>🔒 立即锁箱</button></div>` : '');
  if (!crypt) { el.innerHTML = intro + '<div class="panel pp-error">当前环境不可用 Web Crypto（需 HTTPS 或 localhost 安全上下文）。</div>'; return; }
  if (!vault.key) {
    const first = !box;
    el.innerHTML = intro + `<form class="panel pp-vault-lock" autocomplete="off"><div class="pp-lock-icon">${first ? '🛡️' : '🔐'}</div><h2>${first ? '首次设置主口令' : '保险箱已锁定'}</h2>
      <p class="muted sm">${first ? '主口令至少 8 位，无法找回，请牢记。' : `密文更新于 ${new Date(box.updatedAt || 0).toLocaleString('zh-CN', { hour12: false })}`}</p>
      <input type="password" name="pw" placeholder="主口令" required minlength="${first ? 8 : 1}" autocomplete="${first ? 'new-password' : 'current-password'}" aria-label="主口令">
      ${first ? '<input type="password" name="pw2" placeholder="再次输入主口令" required aria-label="确认主口令">' : ''}
      <p class="pp-vault-err" role="alert"></p><button class="btn primary" type="submit">${first ? '创建并解锁' : '解锁'}</button>
      ${first ? '' : '<button class="btn sm ghost danger" type="button" data-reset>忘记口令？销毁保险箱</button>'}</form>`;
    const f = $('form', el), err = $('.pp-vault-err', el);
    f.onsubmit = async (e) => {
      e.preventDefault(); const pw = f.pw.value, btn = $('[type=submit]', f); err.textContent = '';
      if (first && pw.length < 8) { err.textContent = '主口令至少 8 位'; return; }
      if (first && pw !== f.pw2.value) { err.textContent = '两次输入不一致'; return; }
      btn.disabled = true; btn.textContent = '派生密钥中…';
      try {
        if (first) { const salt = crypto.getRandomValues(new Uint8Array(16)); vault = { key: await deriveKey(pw, salt), salt, items: [] }; await persistVault(); toast('保险箱已创建 🔐', 'ok'); }
        else { vault = await openBox(loadJSON(VKEY, box), pw); toast('已解锁', 'ok'); }
        viewVault(el);
      } catch { vault = { key: null, salt: null, items: [] }; err.textContent = '口令错误或密文已被篡改，解密失败（AES-GCM 完整性校验未通过）'; btn.disabled = false; btn.textContent = '解锁'; f.pw.select(); }
    };
    $('[data-reset]', el) && ($('[data-reset]', el).onclick = () => { if (confirm('将永久删除全部密文，无法恢复。确定销毁？')) { localStorage.removeItem(VKEY); viewVault(el); } });
    setTimeout(() => f.pw.focus(), 50); return;
  }
  el.innerHTML = intro + `<div class="grid pp-vault"><form class="panel pp-vault-add" autocomplete="off"><div class="panel-head"><h2>新增机密</h2></div>
      <input name="title" placeholder="标题，如 OpenAI Key" required maxlength="80" aria-label="标题"><select name="cat" aria-label="分类">${VCATS.map((c) => `<option>${c}</option>`).join('')}</select>
      <textarea name="secret" placeholder="机密内容（加密后保存）" required rows="4" aria-label="机密内容"></textarea><button class="btn primary" type="submit">加密保存</button></form>
    <div class="panel"><div class="panel-head"><h2>机密条目</h2><small>${vault.items.length} 条 · 已解锁</small></div><div class="pp-vault-list">
    ${vault.items.map((it) => `<div class="pp-secret" data-id="${esc(it.id)}"><div><b>${esc(it.title)}</b><em class="badge mono">${esc(it.cat)}</em></div><code class="pp-mask">${'•'.repeat(Math.min(24, Math.max(8, it.secret.length)))}</code>
      <div class="card-actions"><button class="btn sm" data-show>显示</button><button class="btn sm" data-copy>复制</button><button class="btn sm danger" data-del>删除</button></div></div>`).join('') || '<p class="empty">还没有机密条目</p>'}</div></div></div>`;
  const f = $('.pp-vault-add', el);
  f.onsubmit = async (e) => { e.preventDefault(); vault.items.unshift({ id: Date.now().toString(36), title: f.title.value.trim(), cat: f.cat.value, secret: f.secret.value, ts: Date.now() }); await persistVault(); toast('已加密保存', 'ok'); viewVault(el); };
  $$('.pp-secret', el).forEach((row) => {
    const it = vault.items.find((x) => x.id === row.dataset.id), code = $('.pp-mask', row);
    $('[data-show]', row).onclick = (e) => { const on = code.classList.toggle('on'); code.textContent = on ? it.secret : '•'.repeat(Math.min(24, Math.max(8, it.secret.length))); e.target.textContent = on ? '隐藏' : '显示'; };
    $('[data-copy]', row).onclick = async () => { await copyText(it.secret); toast('已复制（请及时清空剪贴板）', 'ok'); };
    $('[data-del]', row).onclick = async () => { if (!confirm(`删除「${it.title}」？`)) return; vault.items = vault.items.filter((x) => x !== it); await persistVault(); viewVault(el); };
  });
  $('[data-lock]', el).onclick = () => { vault = { key: null, salt: null, items: [] }; toast('保险箱已锁定', 'ok'); viewVault(el); };
  $('[data-export]', el).onclick = () => download(`vanhub-vault-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(loadJSON(VKEY, {}), null, 2), 'application/json');
}

// =====================================================================
// #29 社交分享卡与 OpenGraph 海报工坊（1200×630）
// =====================================================================
const POSTER_TPL = {
  obsidian: { name: '曜石黑金', bg: ['#0a0a0b', '#1a1712'], fg: '#ededee', sub: '#a39a86', accent: '#e8c37a', qr: ['#0a0a0b', '#e8c37a'] },
  neon: { name: '赛博霓虹网格', bg: ['#07060d', '#1a0b2e'], fg: '#efeaff', sub: '#9a90c0', accent: '#ff3fb4', qr: ['#07060d', '#ffffff'] },
  bosphorus: { name: '博斯普鲁斯落日', bg: ['#ff9a5a', '#5b2a86'], fg: '#fff8ef', sub: '#ffe3cc', accent: '#ffd36e', qr: ['#2b1240', '#fff8ef'] },
  magazine: { name: '极简杂志白', bg: ['#f6f5f1', '#ebe8e0'], fg: '#1b1a17', sub: '#6d6a62', accent: '#d2412f', qr: ['#1b1a17', '#ffffff'] },
};
function wrapText(g, text, maxW, maxLines) {
  const lines = []; let line = '';
  for (const ch of String(text)) { if (g.measureText(line + ch).width > maxW && line) { lines.push(line); line = ch; if (lines.length === maxLines) break; } else line += ch; }
  if (lines.length < maxLines && line) lines.push(line); else if (line && lines.length === maxLines) lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…';
  return lines;
}
function viewPoster(el) {
  const opts = [{ v: 'hub', t: '✦ VanCats Nexus 主站' }, ...SITES.map((s) => ({ v: s.slug, t: `${s.icon} ${s.name}` })), { v: 'custom', t: '✎ 自定义' }];
  el.innerHTML = head('29 · OG POSTER STUDIO', '社交分享卡与 OpenGraph 海报工坊', '1200×630 标准 OG 尺寸，4 套视觉模板，右下角自动绘制真实可扫二维码，一键下载高清 PNG。') +
    `<div class="pp-poster"><form class="panel pp-poster-form"><label>子站<select name="site">${opts.map((o) => `<option value="${o.v}">${esc(o.t)}</option>`).join('')}</select></label>
      <label>主标题<input name="title" maxlength="60"></label><label>副标题<textarea name="sub" rows="3" maxlength="140"></textarea></label><label>标签（逗号分隔）<input name="tags" maxlength="60"></label><label>二维码链接<input name="url"></label>
      <div class="chips pp-tpl">${Object.entries(POSTER_TPL).map(([k, t], i) => `<button type="button" class="chip${i ? '' : ' on'}" data-tpl="${k}">${t.name}</button>`).join('')}</div>
      <button class="btn primary" type="button" data-dl>⬇ 下载高清 PNG</button></form>
      <div class="panel pp-poster-stage"><canvas width="1200" height="630" aria-label="海报预览"></canvas><p class="sm muted">1200 × 630 · 适配 Twitter / 微信 / Telegram / Discord 预览卡</p></div></div>`;
  const f = $('form', el), cv = $('canvas', el), g = cv.getContext('2d'); let tpl = 'obsidian', seq = 0;
  const fill = () => {
    const v = f.site.value; if (v === 'custom') return;
    const s = SITES.find((x) => x.slug === v);
    f.title.value = s ? s.name : 'VanCats Nexus'; f.sub.value = s ? s.desc : '个人操作系统：34 项能力、7 座子站、实时遥测与 VanBot 智能体。';
    f.tags.value = s ? [s.tag, s.en, s.host].filter(Boolean).join(', ') : 'Hub, Telemetry, VanBot'; f.url.value = s ? siteUrl(s, 'online') : 'https://vancats.me/';
  };
  async function draw() {
    const id = ++seq, T = POSTER_TPL[tpl], W = 1200, H = 630, font = '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, T.bg[0]); bg.addColorStop(1, T.bg[1]); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    if (tpl === 'neon') { g.strokeStyle = '#ff3fb422'; g.lineWidth = 1; for (let x = 0; x < W; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); } for (let y = 0; y < H; y += 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); } g.fillStyle = '#5ad1ff'; g.fillRect(0, H - 6, W, 6); }
    if (tpl === 'obsidian') { const rg = g.createRadialGradient(W - 200, 80, 10, W - 200, 80, 520); rg.addColorStop(0, '#e8c37a33'); rg.addColorStop(1, '#0000'); g.fillStyle = rg; g.fillRect(0, 0, W, H); g.strokeStyle = '#e8c37a55'; g.strokeRect(24, 24, W - 48, H - 48); }
    if (tpl === 'bosphorus') { g.fillStyle = '#ffe9a8cc'; g.beginPath(); g.arc(W * 0.72, H * 0.62, 120, 0, Math.PI * 2); g.fill(); g.fillStyle = '#2b1240';
      g.beginPath(); g.moveTo(0, H); g.lineTo(0, H - 70); [[520, 70, 60], [700, 90, 80], [880, 60, 50]].forEach(([x, w, h]) => { g.lineTo(x - w, H - 70); g.quadraticCurveTo(x, H - 70 - h * 2, x + w, H - 70); });
      g.lineTo(W, H - 70); g.lineTo(W, H); g.fill(); [[600, 150], [800, 170], [960, 130]].forEach(([x, h]) => g.fillRect(x, H - 70 - h, 8, h)); }
    if (tpl === 'magazine') { g.fillStyle = T.accent; g.fillRect(72, 72, 64, 8); g.strokeStyle = '#1b1a1722'; g.beginPath(); g.moveTo(72, H - 120); g.lineTo(W - 72, H - 120); g.stroke(); }
    g.textBaseline = 'alphabetic'; g.fillStyle = T.accent; g.font = `700 22px ${font}`; g.fillText('VANCATS.ME', 72, tpl === 'magazine' ? 130 : 110);
    g.fillStyle = T.fg; g.font = `800 ${tpl === 'magazine' ? '68px Georgia, "Songti SC", serif' : '66px ' + font}`;
    const tl = wrapText(g, f.title.value || '未命名', 760, 2); tl.forEach((l, i) => g.fillText(l, 72, 210 + i * 80));
    g.fillStyle = T.sub; g.font = `400 28px ${font}`; const sl = wrapText(g, f.sub.value, 720, 3); sl.forEach((l, i) => g.fillText(l, 72, 230 + tl.length * 80 + i * 42));
    let x = 72; g.font = `600 20px ${font}`;
    f.tags.value.split(/[,，]/).map((t) => t.trim()).filter(Boolean).slice(0, 4).forEach((t) => { const w = g.measureText(t).width + 32; g.fillStyle = T.accent + '33'; g.beginPath(); g.roundRect ? g.roundRect(x, 520, w, 40, 20) : g.rect(x, 520, w, 40); g.fill(); g.fillStyle = T.fg; g.fillText(t, x + 16, 547); x += w + 12; });
    const url = f.url.value.trim() || 'https://vancats.me/';
    const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(qrSvg(url, { fg: T.qr[0], bg: T.qr[1] }));
    try { await img.decode(); } catch { return; }
    if (id !== seq) return; // 有更新的绘制请求，丢弃旧结果
    g.fillStyle = T.qr[1]; g.fillRect(W - 252, H - 252, 196, 196); g.drawImage(img, W - 246, H - 246, 184, 184);
    g.fillStyle = T.sub; g.font = `500 16px ${font}`; g.textAlign = 'right'; g.fillText('扫码访问', W - 56, H - 270); g.textAlign = 'left';
  }
  f.site.onchange = () => { fill(); draw(); }; f.oninput = (e) => { if (e.target.name !== 'site') draw(); };
  $$('[data-tpl]', el).forEach((b) => b.onclick = () => { tpl = b.dataset.tpl; $$('[data-tpl]', el).forEach((x) => x.classList.toggle('on', x === b)); draw(); });
  $('[data-dl]', el).onclick = async () => { await draw(); cv.toBlob((b) => b ? download(`og-${f.site.value}-${tpl}.png`, b) : toast('导出失败', 'warn'), 'image/png'); };
  fill(); draw();
}

// =====================================================================
// #30 RSS 2.0 & JSON Feed 订阅阅读中心
// =====================================================================
function viewRss(el) {
  const feeds = [{ k: 'json', name: 'JSON Feed 1.1', path: '/feed.json' }, { k: 'xml', name: 'RSS 2.0', path: '/feed.xml' }];
  el.innerHTML = head('30 · FEEDS', 'RSS 2.0 & JSON Feed 订阅中心', '数字花园精选、macOS 软件发版与子站上线动态的标准订阅源，可直接粘贴到 Reeder / Feedly / NetNewsWire。') +
    `<div class="grid two">${feeds.map((f) => `<div class="panel pp-feed-card"><div class="panel-head"><h2>📡 ${f.name}</h2><code>${f.path}</code></div><input readonly value="${esc(location.origin + f.path)}" aria-label="${f.name} 地址">
      <div class="card-actions"><button class="btn sm" data-copy="${f.path}">复制订阅地址</button><button class="btn sm primary" data-fetch="${f.k}">在线拉取预览</button><a class="btn sm ghost" href="${f.path}" target="_blank" rel="noopener">打开原文</a></div></div>`).join('')}</div>
    <div class="grid two"><div class="panel"><div class="panel-head"><h2>订阅条目</h2><small class="pp-feed-meta">点击“在线拉取预览”</small></div><div class="pp-feed-items"></div></div>
    <div class="panel"><div class="panel-head"><h2>源码检视</h2></div><pre class="pp-src">—</pre></div></div>`;
  const items = $('.pp-feed-items', el), src = $('.pp-src', el), meta = $('.pp-feed-meta', el);
  $$('[data-copy]', el).forEach((b) => b.onclick = async () => { await copyText(location.origin + b.dataset.copy); toast('订阅地址已复制', 'ok'); });
  const show = (list, m) => { meta.textContent = m; items.innerHTML = list.map((it) => `<a class="pp-feed-item" href="${esc(it.url || '#')}" target="_blank" rel="noopener"><b>${esc(it.title)}</b><small>${esc(it.date ? new Date(it.date).toLocaleString('zh-CN', { hour12: false }) : '')}</small><p>${esc(String(it.summary || '').replace(/<[^>]+>/g, '').slice(0, 140))}</p></a>`).join('') || '<p class="empty">订阅源为空</p>'; };
  async function load(k) {
    const path = k === 'json' ? '/feed.json' : '/feed.xml'; meta.textContent = `拉取 ${path} …`; items.innerHTML = '<p class="empty">加载中…</p>';
    for (const url of [path, '/api' + path]) {
      try {
        const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status);
        const text = await r.text(); src.textContent = text.length > 8000 ? text.slice(0, 8000) + '\n…（已截断）' : text;
        if (k === 'json') { const j = JSON.parse(text); show((j.items || []).map((i) => ({ title: i.title, url: i.url, date: i.date_published, summary: i.summary || i.content_text || i.content_html })), `${j.title || 'JSON Feed'} · ${j.items?.length || 0} 条 · ${j.version || ''}`); }
        else { const x = new DOMParser().parseFromString(text, 'application/xml'); if (x.querySelector('parsererror')) throw new Error('XML 解析失败'); const q = (n, s) => n.querySelector(s)?.textContent || '';
          const list = [...x.querySelectorAll('item')].map((n) => ({ title: q(n, 'title'), url: q(n, 'link'), date: q(n, 'pubDate'), summary: q(n, 'description') })); show(list, `${q(x, 'channel > title') || 'RSS'} · ${list.length} 条 · RSS 2.0`); }
        return;
      } catch (e) { src.textContent = `拉取 ${url} 失败：${e.message}`; }
    }
    meta.textContent = '拉取失败'; items.innerHTML = '<p class="empty">订阅源暂不可达（本地静态预览时需运行 hub/server.mjs）</p>';
  }
  $$('[data-fetch]', el).forEach((b) => b.onclick = () => load(b.dataset.fetch));
  load('json');
}

// =====================================================================
// #31 跨站超级剪贴板与灵感中转站
// =====================================================================
const SKEY = 'vanhub_scratch_v1';
export const findHexColors = (text) => [...new Set((String(text).match(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi) || []).map((c) => c.toLowerCase()))].slice(0, 12);
function thumb(file) {
  return new Promise((ok, fail) => {
    if (!file?.type?.startsWith('image/')) return fail(new Error('仅支持图片'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { const k = Math.min(1, 480 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.82)); };
    img.onerror = () => { URL.revokeObjectURL(url); fail(new Error('图片解码失败')); }; img.src = url;
  });
}
function viewScratch(el) {
  const list = () => loadJSON(SKEY, []), put = (v) => saveJSON(SKEY, v);
  el.innerHTML = head('31 · SCRATCHPAD', '跨站超级剪贴板与灵感中转站', '文本 / 代码速记、自动识别 #RRGGBB 色卡、拖入图片自动压缩暂存。数据存于本机，多个标签页实时同步。',
    `<div class="head-actions"><button class="btn danger" data-clear>清空未置顶</button></div>`) +
    `<div class="panel pp-drop" tabindex="0"><textarea class="pp-scratch-in" rows="3" placeholder="随手贴：文本、代码、色值 #E8C37A…（⌘/Ctrl+Enter 保存，也可把图片拖到这里）" aria-label="速记内容"></textarea>
      <div class="card-actions"><button class="btn primary" data-add>📌 贴上</button><label class="btn">🖼 选择图片<input type="file" accept="image/*" hidden multiple></label><span class="sm muted pp-count"></span></div></div><div class="pp-scratch-grid"></div>`;
  const grid = $('.pp-scratch-grid', el), ta = $('.pp-scratch-in', el), drop = $('.pp-drop', el);
  const add = (card) => { const cur = list(); cur.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), pinned: false, ts: Date.now(), ...card }); if (put(cur.slice(0, 200))) paint(); };
  function paint() {
    const cards = list().sort((a, b) => (b.pinned - a.pinned) || (b.ts - a.ts));
    $('.pp-count', el).textContent = `${cards.length} 张卡片`;
    grid.innerHTML = cards.map((c) => `<div class="pp-note${c.pinned ? ' pinned' : ''}" data-id="${esc(c.id)}">
      ${c.img ? `<img src="${esc(c.img)}" alt="暂存图片">` : `<pre>${esc(c.text)}</pre>`}
      ${c.text ? `<div class="pp-swatches">${findHexColors(c.text).map((h) => `<button class="pp-sw" style="background:${h}" data-hex="${h}" title="复制 ${h}"><span>${h}</span></button>`).join('')}</div>` : ''}
      <div class="pp-note-foot"><small>${fmtTime(c.ts)}</small><button class="btn sm ghost" data-pin>${c.pinned ? '📌 已置顶' : '置顶'}</button><button class="btn sm" data-copy>复制</button><button class="btn sm ghost danger" data-del aria-label="删除">×</button></div></div>`).join('') || '<p class="empty">中转站空空如也</p>';
    $$('.pp-note', grid).forEach((n) => {
      const id = n.dataset.id, c = cards.find((x) => x.id === id), upd = (fn) => { put(fn(list())); paint(); };
      $('[data-pin]', n).onclick = () => upd((l) => l.map((x) => x.id === id ? { ...x, pinned: !x.pinned } : x));
      $('[data-del]', n).onclick = () => upd((l) => l.filter((x) => x.id !== id));
      $('[data-copy]', n).onclick = async () => {
        if (c.img && window.ClipboardItem && navigator.clipboard?.write) { try { const b = await (await fetch(c.img)).blob(); await navigator.clipboard.write([new ClipboardItem({ [b.type]: b })]); toast('图片已复制', 'ok'); return; } catch {} }
        await copyText(c.text || c.img); toast('已复制', 'ok');
      };
      $$('[data-hex]', n).forEach((b) => b.onclick = async () => { await copyText(b.dataset.hex); toast(`已复制 ${b.dataset.hex}`, 'ok'); });
    });
  }
  const addText = () => { const t = ta.value.trim(); if (!t) return; add({ text: t.slice(0, 20000) }); ta.value = ''; };
  const addFiles = async (files) => { for (const f of [...files].slice(0, 6)) { try { add({ img: await thumb(f), text: '' }); } catch (e) { toast(e.message, 'warn'); } } };
  $('[data-add]', el).onclick = addText;
  ta.onkeydown = (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); addText(); } };
  $('input[type=file]', el).onchange = (e) => { addFiles(e.target.files); e.target.value = ''; };
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); else { const t = e.dataTransfer.getData('text'); if (t) add({ text: t }); } };
  $('[data-clear]', el).onclick = () => { if (confirm('清空所有未置顶卡片？')) { put(list().filter((x) => x.pinned)); paint(); } };
  const sync = (e) => { if (e.key === SKEY) paint(); }; window.addEventListener('storage', sync); onCleanup(() => window.removeEventListener('storage', sync));
  paint();
}

// =====================================================================
// #32 环球旅居多时区时钟与多币种汇率台
// =====================================================================
const CITIES = [{ name: '北京', tz: 'Asia/Shanghai', off: 'UTC+8', flag: '🇨🇳' }, { name: '伊斯坦布尔', tz: 'Europe/Istanbul', off: 'UTC+3', flag: '🇹🇷', site: 'travel' },
  { name: '旧金山', tz: 'America/Los_Angeles', off: 'UTC−8/−7', flag: '🇺🇸' }, { name: 'UTC 标准时', tz: 'UTC', off: 'UTC±0', flag: '🌐' }];
const CUR = [{ c: 'CNY', n: '人民币', s: '¥' }, { c: 'TRY', n: '土耳其里拉', s: '₺' }, { c: 'USD', n: '美元', s: '$' }, { c: 'EUR', n: '欧元', s: '€' }, { c: 'JPY', n: '日元', s: '¥' }];
export const FX_FALLBACK = { base: 'CNY', rates: { CNY: 1, TRY: 5.92, USD: 0.1405, EUR: 0.1208, JPY: 21.6 }, source: '内置基准汇率（2025 年末参考值，离线兜底）' };
export const convert = (amount, from, to, rates) => (+amount / rates[from]) * rates[to];
const FXKEY = 'vanhub_fx_v1';
async function loadFx() {
  const c = loadJSON(FXKEY, null); if (c && Date.now() - c.at < 6 * 3600e3) return c;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 5000);
  try {
    const j = await (await fetch('https://open.er-api.com/v6/latest/CNY', { signal: ctl.signal })).json();
    if (j.result !== 'success' || !j.rates?.TRY) throw new Error('bad');
    const v = { base: 'CNY', rates: Object.fromEntries(CUR.map((x) => [x.c, j.rates[x.c]])), source: `open.er-api.com 实时汇率 · 更新于 ${j.time_last_update_utc || ''}`, at: Date.now() };
    saveJSON(FXKEY, v); return v;
  } catch { return c ? { ...c, source: c.source + '（缓存，接口暂不可达）' } : FX_FALLBACK; } finally { clearTimeout(t); }
}
function viewNomad(el) {
  el.innerHTML = head('32 · NOMAD DESK', '环球旅居时钟与汇率台', '北京 · 伊斯坦布尔 · 旧金山 · UTC 实时走字；人民币 / 里拉 / 美元 / 欧元 / 日元任意一栏输入即双向换算。') +
    `<div class="pp-clocks">${CITIES.map((c, i) => `<div class="panel pp-clock" data-i="${i}"><div class="pp-clock-top"><span>${c.flag} ${c.name}</span><em class="badge mono" data-off>${c.off}</em></div><div class="pp-clock-time" data-time>--:--:--</div><div class="pp-clock-date"><span data-dn></span><span data-date></span></div>
      ${c.site ? '<button class="btn sm ghost" data-trip>🎈 打开土耳其旅行站</button>' : ''}</div>`).join('')}</div>
    <div class="panel pp-fx"><div class="panel-head"><h2>💱 多币种汇率换算</h2><small class="pp-fx-src">加载汇率中…</small><button class="btn sm" data-fx-refresh>↻ 刷新</button></div>
      <div class="pp-fx-rows">${CUR.map((x) => `<label class="pp-fx-row"><span><b>${x.c}</b><small>${x.n}</small></span><i>${x.s}</i><input type="number" inputmode="decimal" min="0" step="any" data-cur="${x.c}" aria-label="${x.n}金额"></label>`).join('')}</div>
      <p class="sm muted pp-fx-hint"></p></div>`;
  const tick = () => {
    $$('.pp-clock', el).forEach((card) => {
      const c = CITIES[card.dataset.i], d = new Date();
      const p = Object.fromEntries(new Intl.DateTimeFormat('zh-CN', { timeZone: c.tz, hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit', month: 'long', day: 'numeric', weekday: 'short' }).formatToParts(d).map((x) => [x.type, x.value]));
      const h = +p.hour % 24; $('[data-time]', card).textContent = `${String(h).padStart(2, '0')}:${p.minute}:${p.second}`;
      $('[data-date]', card).textContent = `${p.month}${p.day}日 ${p.weekday}`; $('[data-dn]', card).textContent = h >= 6 && h < 18 ? '☀️ 白天' : '🌙 夜晚';
      card.classList.toggle('night', !(h >= 6 && h < 18));
      try { const off = new Intl.DateTimeFormat('en-US', { timeZone: c.tz, timeZoneName: 'shortOffset' }).formatToParts(d).find((x) => x.type === 'timeZoneName')?.value; if (off) $('[data-off]', card).textContent = off === 'GMT' ? 'UTC±0' : off.replace('GMT', 'UTC'); } catch {}
    });
  };
  tick(); const timer = setInterval(tick, 1000); onCleanup(() => clearInterval(timer));
  $('[data-trip]', el)?.addEventListener('click', () => hub()?.openSite ? hub().openSite('travel', { mode: 'split' }) : window.open(siteUrl('travel'), '_blank', 'noopener'));
  let fx = FX_FALLBACK; const inputs = $$('[data-cur]', el);
  const fmt = (v, c) => (c === 'JPY' ? Math.round(v) : Math.round(v * 100) / 100).toString();
  const recalc = (src) => {
    const from = src.dataset.cur, v = parseFloat(src.value);
    inputs.forEach((i) => { if (i !== src) i.value = Number.isFinite(v) ? fmt(convert(v, from, i.dataset.cur, fx.rates), i.dataset.cur) : ''; });
    $('.pp-fx-hint', el).textContent = Number.isFinite(v) ? `1 ${from} = ${CUR.filter((x) => x.c !== from).map((x) => `${convert(1, from, x.c, fx.rates).toFixed(x.c === 'JPY' ? 2 : 4)} ${x.c}`).join(' · ')}` : '';
  };
  inputs.forEach((i) => i.oninput = () => recalc(i));
  const apply = (v) => { fx = v; $('.pp-fx-src', el).textContent = '来源：' + v.source; const base = inputs.find((i) => i.value) || inputs[0]; if (!base.value) base.value = '100'; recalc(base); };
  apply(FX_FALLBACK); loadFx().then((v) => el.isConnected && apply(v));
  $('[data-fx-refresh]', el).onclick = () => { localStorage.removeItem(FXKEY); $('.pp-fx-src', el).textContent = '刷新中…'; loadFx().then(apply); };
}

// =====================================================================
// #33 站点安全头与 SEO 现场体检仪
// =====================================================================
const AUDIT_TARGETS = ['hub', ...SITES.map((s) => s.slug)];
const has = (v) => v === true || (typeof v === 'string' && v.trim() !== '') || (v && typeof v === 'object' && (v.ok || v.present || v.value));
const hval = (v) => typeof v === 'string' ? v : v && typeof v === 'object' ? (v.value || '') : '';
export function normalizeAudit(j, slug) {
  const H = j.headers || {}, S = j.seo || {};
  const headers = [['Content-Security-Policy', H.csp ?? H['content-security-policy']], ['X-Content-Type-Options', H.xContentTypeOptions ?? H['x-content-type-options']], ['Referrer-Policy', H.referrerPolicy ?? H['referrer-policy']], ['Access-Control-Allow-Origin', H.cors ?? H['access-control-allow-origin']]]
    .map(([k, v]) => ({ k, ok: !!has(v), v: hval(v) }));
  const seo = [['<title>', S.title, typeof S.title === 'string' ? S.title : ''], ['meta description', S.hasDescription], ['favicon', S.hasIcon], ['viewport', S.hasViewport], ['van-probe.js 探针', S.hasVanProbe]]
    .filter(([, v]) => v !== undefined).map(([k, v, t]) => ({ k, ok: !!has(v), v: t || '' }));
  const all = [...headers, ...seo], score = Number.isFinite(+j.score) ? Math.round(+j.score) : Math.round((all.filter((x) => x.ok).length / Math.max(1, all.length)) * 100);
  return { target: j.target || slug, url: j.url || '', ok: j.ok !== false, status: j.status || 0, latencyMs: j.latencyMs ?? null, sizeBytes: j.sizeBytes ?? null, score, headers, seo, recommendations: j.recommendations || all.filter((x) => !x.ok).map((x) => `补充 ${x.k}`), source: j.source || '/api/audit' };
}
async function clientAudit(slug) { // 兜底：/api/audit 不可用时对同源路径本地体检（跨域读不到响应头）
  const url = slug === 'hub' ? '/' : siteUrl(slug, 'local'), t0 = performance.now();
  const r = await fetch(url, { cache: 'no-store' }); const html = await r.text(), h = (n) => r.headers.get(n) || '';
  return { target: slug, url: new URL(url, location.href).href, ok: r.ok, status: r.status, latencyMs: Math.round(performance.now() - t0), sizeBytes: new Blob([html]).size,
    headers: { csp: h('content-security-policy'), xContentTypeOptions: h('x-content-type-options'), referrerPolicy: h('referrer-policy'), cors: h('access-control-allow-origin') },
    seo: { title: (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1]?.trim() || '', hasDescription: /<meta[^>]+name=["']description["']/i.test(html), hasIcon: /<link[^>]+rel=["'][^"']*icon/i.test(html), hasViewport: /<meta[^>]+name=["']viewport["']/i.test(html), hasVanProbe: /van-probe\.js/i.test(html) },
    source: '浏览器同源兜底体检（/api/audit 不可用）' };
}
export async function runSiteAudit(slug = 'hub') {
  slug = AUDIT_TARGETS.includes(slug) ? slug : 'hub';
  try { const r = await fetch(`/api/audit?target=${encodeURIComponent(slug)}`, { cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return normalizeAudit(await r.json(), slug); }
  catch (e) { try { return normalizeAudit(await clientAudit(slug), slug); } catch (e2) { return { target: slug, error: `体检失败：${e.message}；同源兜底：${e2.message}` }; } }
}
function viewAudit(el, ctx) {
  let target = ctx?.auditTarget && AUDIT_TARGETS.includes(ctx.auditTarget) ? ctx.auditTarget : 'hub';
  el.innerHTML = head('33 · SITE AUDIT', '站点安全头与 SEO 现场体检仪', '调用 GET /api/audit 实时抓取目标站点，逐项检查安全响应头与 SEO / 探针挂载状态，给出百分制评分与优化建议。',
    `<div class="head-actions"><button class="btn primary" data-run>🛡️ 开始体检</button></div>`) +
    `<div class="chips">${AUDIT_TARGETS.map((s) => `<button class="chip${s === target ? ' on' : ''}" data-t="${s}">${esc(siteName(s))}</button>`).join('')}</div><div class="pp-audit-out"><p class="empty">选择站点后点击“开始体检”</p></div>`;
  const out = $('.pp-audit-out', el);
  const run = async () => {
    out.innerHTML = '<div class="panel pp-loading">正在体检 ' + esc(siteName(target)) + ' …</div>';
    const a = await runSiteAudit(target); if (!el.isConnected) return;
    if (a.error) { out.innerHTML = `<div class="panel pp-error">${esc(a.error)}</div>`; return; }
    const tone = a.score >= 80 ? 'ok' : a.score >= 50 ? 'warn' : 'bad', C = 2 * Math.PI * 52;
    const rows = (list) => list.map((x) => `<tr><td>${esc(x.k)}</td><td><span class="pp-st ${x.ok ? 'ok' : 'bad'}">${x.ok ? '✓ 通过' : '✗ 缺失'}</span></td><td class="mono sm">${esc(String(x.v).slice(0, 80)) || '—'}</td></tr>`).join('');
    out.innerHTML = `<div class="pp-audit"><div class="panel pp-score ${tone}"><svg viewBox="0 0 120 120" role="img" aria-label="评分 ${a.score}"><circle cx="60" cy="60" r="52" class="trk"/><circle cx="60" cy="60" r="52" class="val" stroke-dasharray="${(C * a.score) / 100} ${C}"/></svg><b>${a.score}</b><small>/ 100</small>
      <div class="pp-kv"><div><span>HTTP</span><b>${a.status || '—'}</b></div><div><span>响应耗时</span><b>${a.latencyMs != null ? a.latencyMs + ' ms' : '—'}</b></div><div><span>HTML 体积</span><b>${a.sizeBytes != null ? (a.sizeBytes / 1024).toFixed(1) + ' KB' : '—'}</b></div></div><p class="sm muted mono">${esc(a.url)}</p><p class="sm muted">${esc(a.source)}</p></div>
      <div class="panel"><div class="panel-head"><h2>安全响应头</h2></div><table class="table"><tbody>${rows(a.headers)}</tbody></table>
      <div class="panel-head pp-mt"><h2>SEO 与探针</h2></div><table class="table"><tbody>${rows(a.seo)}</tbody></table>
      <div class="panel-head pp-mt"><h2>优化建议</h2></div><ul class="pp-recs">${a.recommendations.map((r) => `<li>${esc(typeof r === 'string' ? r : r.message || JSON.stringify(r))}</li>`).join('') || '<li>各项检查均已通过 🎉</li>'}</ul></div></div>`;
  };
  $$('[data-t]', el).forEach((b) => b.onclick = () => { target = b.dataset.t; $$('[data-t]', el).forEach((x) => x.classList.toggle('on', x === b)); run(); });
  $('[data-run]', el).onclick = run;
  run();
}

// =====================================================================
// #34 Vim 极客双键导航与 ? 快捷键速查矩阵
// =====================================================================
export const G_KEYS = { h: ['home', '启动台首页'], p: ['pulse', '遥测大盘'], b: ['bot', 'VanBot'], s: ['topology', '拓扑星图'], d: ['garden', '数字花园'], v: ['vault', '加密保险箱'], o: ['poster', '海报工坊'], n: ['nomad', '旅居汇率'], a: ['audit', '安全体检'], c: ['scratch', '灵感剪贴板'], r: ['rss', 'RSS 订阅'], t: ['toolbox', '瑞士军刀'] };
export function toggleShortcutsModal(force) {
  let m = $('#pp-keys');
  if (!m) {
    m = document.createElement('div'); m.id = 'pp-keys'; m.className = 'pp-modal'; m.hidden = true; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', '快捷键速查');
    const k = (keys, label) => `<div class="pp-key"><span>${keys.map((x) => `<kbd>${esc(x)}</kbd>`).join('<i>then</i>')}</span><em>${esc(label)}</em></div>`;
    m.innerHTML = `<div class="pp-modal-card"><div class="pp-voice-head"><b>⌨️ 全站快捷键速查矩阵</b><button class="pp-x" data-x aria-label="关闭">×</button></div><div class="pp-keys-grid">
      <section><h4>全局</h4>${k(['⌘', 'K'], '命令面板').replace('<i>then</i>', '+')}${k(['⌘', 'J'], 'VanBot 抽屉').replace('<i>then</i>', '+')}${k(['`'], '极客终端')}${k(['?'], '打开 / 关闭本速查')}${k(['Esc'], '关闭弹层 / 分屏')}</section>
      <section><h4>g 双键导航 <small>（1.2 秒内按第二键）</small></h4>${Object.entries(G_KEYS).map(([key, [, label]]) => k(['g', key], label)).join('')}</section></div>
      <p class="sm muted">输入框内或按住 ⌘ / Ctrl / Alt 时不会触发。语音：顶栏 🎙️ 按钮（右键打开语音舱）。</p></div>`;
    m.onclick = (e) => { if (e.target === m || e.target.closest('[data-x]')) toggleShortcutsModal(false); };
    document.body.appendChild(m);
  }
  m.hidden = force === undefined ? !m.hidden : !force;
  if (!m.hidden) $('[data-x]', m).focus();
  return !m.hidden;
}
let gTimer = 0;
function gIndicator(on) {
  let i = $('#pp-gkey'); if (!i) { i = document.createElement('div'); i.id = 'pp-gkey'; i.className = 'pp-gkey'; i.setAttribute('aria-live', 'polite'); document.body.appendChild(i); }
  i.innerHTML = '<kbd>g</kbd> …'; i.hidden = !on;
}
function onKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
  const t = e.target, typing = /INPUT|TEXTAREA|SELECT/.test(t?.tagName || '') || t?.isContentEditable;
  if (e.key === 'Escape' && !$('#pp-keys')?.hidden && $('#pp-keys')) { toggleShortcutsModal(false); return; }
  if (typing) return;
  if (gTimer) {
    clearTimeout(gTimer); gTimer = 0; gIndicator(false);
    const hit = G_KEYS[e.key.toLowerCase()]; if (hit) { e.preventDefault(); toggleShortcutsModal(false); nav(hit[0]); }
    return;
  }
  if (e.key === '?') { e.preventDefault(); toggleShortcutsModal(); }
  else if (e.key === 'g') { e.preventDefault(); gIndicator(true); gTimer = setTimeout(() => { gTimer = 0; gIndicator(false); }, 1200); }
}

// ---------- 启动 ----------
const RENDER = { topology: viewTopology, digest: viewDigest, vault: viewVault, poster: viewPoster, rss: viewRss, scratch: viewScratch, nomad: viewNomad, audit: viewAudit };
const currentHash = () => decodeURIComponent(location.hash.slice(1)).split(/[?/]/)[0];
if (HAS_DOM && typeof window !== 'undefined') {
  window.VanPlusBridge = { renderView, toggleShortcutsModal, startVoiceInput, speakBriefing, generateDigest, runSiteAudit, views: PLUS_VIEWS };
  document.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', () => { if (live.id && currentHash() !== live.id) teardown(); });
  const boot = () => {
    mountVoiceButton();
    const h = currentHash();
    if (PLUS_VIEWS.includes(h) && live.id !== h) { const el = $(`.view[data-view="${h}"]`) || $('.view.active'); if (el) renderView(h, el, {}); }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else setTimeout(boot, 0);
  try { window.dispatchEvent(new CustomEvent('vanplus:ready')); } catch {}
}
