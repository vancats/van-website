'use strict';
const $ = s => document.querySelector(s);
if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') $('.back')?.setAttribute('href', '/');
const track = (module, detail) => window.VanProbe?.track('oracle_interaction', { module, detail });
const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = (a, r = rnd) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = r() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* ========== 1. 极客老黄历 ========== */
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };
const mulberry32 = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const YI = ['清理祖传屎山代码', '喝冰美式', '给变量起个好名字', '写单元测试', '重构那个 2000 行的函数', '升级依赖', '提交前 git diff 一遍', '给同事 Code Review 点赞', '写文档', '早点下班', '用 Rubber Duck 调试', '删除注释掉的代码', '关掉 Slack 专心写码', '学一门新语言', '开启 TypeScript strict', '给 README 加徽章', '整理 TODO 列表', '摸鱼看技术博客', '合并 PR', '修复 Lint 警告', '换个机械键盘轴', '给服务加监控告警'];
const JI = ['周五晚不跑测试直接上线', '强改 CSS !important', 'git push --force 到 main', '在生产库手写 SQL', '说“这个很简单”', '复制 Stack Overflow 不看', '凌晨三点改需求', '用正则解析 HTML', '相信“临时方案”', '删 node_modules 之外的东西', '跳过 Code Review', '在会议上说“我来做”', '硬编码密码', '估算工期', '升级大版本不看 Changelog', 'console.log 调试到天亮', '给产品经理演示未测功能', 'rm -rf 不看路径', '在 main 上直接开发', '写没有注释的魔法数字', '同时开 47 个 Chrome 标签', '忽略编译器警告'];
const LANGS = ['Rust', 'Go', 'TypeScript', 'Python', 'Zig', 'Elixir', 'Kotlin', 'Swift', 'Haskell', 'C', 'Lua', 'Clojure', 'OCaml', 'Ruby', 'Julia', 'Nim'];
const THEMES = [['Dracula', '#282a36', '#ff79c6', '#bd93f9', '#50fa7b'], ['Monokai', '#272822', '#f92672', '#a6e22e', '#66d9ef'], ['Nord', '#2e3440', '#88c0d0', '#81a1c1', '#a3be8c'], ['Solarized Dark', '#002b36', '#b58900', '#268bd2', '#2aa198'], ['Gruvbox', '#282828', '#fb4934', '#fabd2f', '#b8bb26'], ['Tokyo Night', '#1a1b26', '#7aa2f7', '#bb9af7', '#9ece6a'], ['Catppuccin', '#1e1e2e', '#f5c2e7', '#cba6f7', '#a6e3a1'], ['One Dark', '#282c34', '#e06c75', '#61afef', '#98c379'], ['Synthwave 84', '#262335', '#ff7edb', '#36f9f6', '#fede5d'], ['Matrix', '#000000', '#00ff41', '#008f11', '#003b00']];
const SEATS = ['正东 · 朝阳破 Bug', '东南 · 灵感涌现', '正南 · 火力全开', '西南 · 稳如老狗', '正西 · 适合 Review', '西北 · 面向服务器', '正北 · 冷静排障', '东北 · 宜结对编程'];

function renderAlmanac(salt = '') {
  const day = ymd(), r = mulberry32(hash(day + salt));
  const list = (arr, n) => shuffle(arr, r).slice(0, n).map(x => `<li>${x}</li>`).join('');
  $('#alm-date').textContent = `${day}${salt ? ' · 个人专属签' : ' · 今日公签'}`;
  $('#alm-yi').innerHTML = list(YI, 3 + (r() * 2 | 0));
  $('#alm-ji').innerHTML = list(JI, 3 + (r() * 2 | 0));
  $('#alm-lang').textContent = LANGS[r() * LANGS.length | 0];
  const th = THEMES[r() * THEMES.length | 0];
  $('#alm-theme').textContent = th[0];
  $('#alm-sw').innerHTML = th.slice(1).map(c => `<i style="background:${c}" title="${c}"></i>`).join('');
  $('#alm-seat').textContent = SEATS[r() * SEATS.length | 0];
  const box = $('#almanac'); box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash');
}
function shake(src) {
  renderAlmanac(String(rnd()));
  track('almanac', src === 'motion' ? 'shake_device' : 'shake');
}
let lastShake = 0;
function onMotion(e) {
  const a = e.accelerationIncludingGravity; if (!a) return;
  if (Math.hypot(a.x, a.y, a.z) > 25 && Date.now() - lastShake > 1500) { lastShake = Date.now(); shake('motion'); }
}
let motionOn = false;
async function enableMotion() {
  if (motionOn || !('DeviceMotionEvent' in window)) return;
  try { if (DeviceMotionEvent.requestPermission && await DeviceMotionEvent.requestPermission() !== 'granted') return; } catch { return; }
  addEventListener('devicemotion', onMotion); motionOn = true;
}
$('#alm-shake').onclick = () => { enableMotion(); shake('button'); };
$('#alm-today').onclick = () => { renderAlmanac(); track('almanac', 'today'); };
if ('DeviceMotionEvent' in window && !DeviceMotionEvent.requestPermission) enableMotion();
renderAlmanac();

/* ========== 2. 赛博塔罗 ========== */
// [图标, 中文名, 英文名, 正位, 逆位]
const TAROT = [
  ['🌀', '空指针', 'The Null', '从零开始，一切皆有可能，放手去 init。', '未初始化的冲动，先判空再前进。'],
  ['🧙', '全栈法师', 'The Full-Stack', '前后端尽在掌握，今天你就是整个团队。', '技能树太宽，小心样样通样样松。'],
  ['📜', '文档女祭司', 'The Docs', '答案就在官方文档里，RTFM。', '文档已过时，相信源码而非传说。'],
  ['🌱', '开源丰饶', 'Open Source', '社区回馈丰盛，你的 PR 会被合并。', 'Issue 堆积如山，维护者已倦怠。'],
  ['🏛', '架构师帝王', 'The Architect', '清晰的边界与分层带来秩序。', '过度设计，抽象层比业务还多。'],
  ['📐', '设计模式教皇', 'The Pattern', '遵循成熟范式，事半功倍。', '为了模式而模式，单例满天飞。'],
  ['👥', '结对编程', 'The Pair', '两颗大脑一个键盘，默契爆棚。', '意见分歧，Tab 与空格之争再起。'],
  ['🚀', 'CI/CD 战车', 'The Pipeline', '流水线全绿，一路高歌部署。', '构建卡死，红灯阻断前进。'],
  ['🛡', '优雅降级', 'Graceful Degradation', '即使局部失败，体验依然从容。', '兜底逻辑缺失，一处挂全站挂。'],
  ['🕯', '深夜隐士', 'The Night Coder', '独处时最清醒，专注带来突破。', '闭门造车太久，该同步一下进度了。'],
  ['🎰', '随机数之轮', 'Wheel of Seed', '运气站在你这边，种子很好。', '不可复现的 Bug 正在转动。'],
  ['⚖', '代码审查', 'The Review', '公正的反馈让代码更好。', '吹毛求疵，LGTM 迟迟不来。'],
  ['🙃', '薛定谔的 Bug', "Schrödinger's Bug", '换个视角观察，Bug 自然坍缩消失。', '一加日志就不复现，它在看着你。'],
  ['💀', '废弃 API', 'The Deprecated', '旧的终结是新的开始，勇敢迁移。', '死而不僵，遗留调用仍在暗处。'],
  ['🧪', '灰度节制', 'The Canary', '小步快跑，渐进发布最稳妥。', '灰度比例失衡，金丝雀已阵亡。'],
  ['😈', '技术债恶魔', 'Tech Debt', '正视债务，今天适合还一点。', '利滚利，屎山即将吞噬一切。'],
  ['⚡', '零日漏洞', 'The Zero-Day', '突如其来的变局逼你成长，立刻打补丁。', '隐患潜伏未爆，赶紧做安全审计。'],
  ['⭐', '星标之星', 'The Star', 'GitHub Star 暴涨，希望之光闪耀。', '虚荣指标，别忘了真实用户。'],
  ['🌙', '幽灵依赖', 'Phantom Dep', '直觉指引你找到隐藏的问题。', 'lockfile 漂移，幻觉般的版本冲突。'],
  ['☀', '全绿测试', 'All Green', '覆盖率满格，阳光普照生产环境。', '测试全绿但断言为空，虚假的光明。'],
  ['📣', '事后复盘', 'The Postmortem', '无责复盘，从故障中重生。', '甩锅大会，教训没被记住。'],
  ['🌌', '奇点飞跃', 'The Singularity', '一切模块连通，你迎来质的飞跃。', '还差最后 1% ，别急着宣布完成。']
];
const POS = ['过去', '现在', '未来'];
let drawn = [];
function tiltCard(el) {
  el.onpointermove = e => {
    const b = el.getBoundingClientRect(), x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
    el.style.setProperty('--ry', `${(x - .5) * 24}deg`); el.style.setProperty('--rx', `${(.5 - y) * 24}deg`);
    el.style.setProperty('--mx', `${x * 100}%`); el.style.setProperty('--my', `${y * 100}%`);
  };
  el.onpointerleave = () => ['--rx', '--ry'].forEach(p => el.style.setProperty(p, '0deg'));
}
function drawTarot() {
  drawn = shuffle(TAROT).slice(0, 3).map(c => ({ c, rev: rnd() < .5 }));
  $('#spread').innerHTML = drawn.map(({ c, rev }, i) => `<div class="slot"><small>${POS[i]}</small><div class="tcard"><div class="tinner">
    <div class="tface tback"></div><div class="tface tfront${rev ? ' rev' : ''}"><span class="ico">${c[0]}</span><b>${c[1]}</b><em>${c[2]}</em><em>${rev ? '逆位' : '正位'}</em></div></div></div></div>`).join('');
  $('#reading').innerHTML = '';
  document.querySelectorAll('.tcard').forEach((el, i) => { tiltCard(el); setTimeout(() => el.classList.add('open'), 300 + i * 450); });
  setTimeout(() => {
    $('#reading').innerHTML = drawn.map(({ c, rev }, i) => `<p><b>${POS[i]} · ${c[1]}（${rev ? '逆位' : '正位'}）</b><br>${rev ? c[4] : c[3]}</p>`).join('');
    $('#tarot-export').disabled = false;
  }, 1600);
  track('tarot', drawn.map(d => d.c[2] + (d.rev ? '(R)' : '')).join(','));
}
function wrap(ctx, text, x, y, maxW, lh) {
  let line = '';
  for (const ch of text) { if (ctx.measureText(line + ch).width > maxW) { ctx.fillText(line, x, y); line = ch; y += lh; } else line += ch; }
  ctx.fillText(line, x, y); return y + lh;
}
function exportTarot() {
  const cv = $('#export'), ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
  const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#1b0f3a'); g.addColorStop(1, '#04161f');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#ff2bd6'; ctx.lineWidth = 4; ctx.strokeRect(30, 30, W - 60, H - 60);
  ctx.textAlign = 'center'; ctx.fillStyle = '#00f0ff'; ctx.font = 'bold 64px sans-serif'; ctx.fillText('赛博灵感塔罗 · 签文', W / 2, 140);
  ctx.fillStyle = '#9a96c0'; ctx.font = '32px sans-serif'; ctx.fillText(`${ymd()} · oracle.vancats.me`, W / 2, 200);
  let y = 300;
  drawn.forEach(({ c, rev }, i) => {
    ctx.textAlign = 'left'; ctx.font = '72px sans-serif'; ctx.fillText(c[0], 90, y + 40);
    ctx.fillStyle = '#b6ff3b'; ctx.font = 'bold 44px sans-serif'; ctx.fillText(`${POS[i]} · ${c[1]}${rev ? '（逆位）' : '（正位）'}`, 200, y);
    ctx.fillStyle = '#9a96c0'; ctx.font = '28px sans-serif'; ctx.fillText(c[2], 200, y + 44);
    ctx.fillStyle = '#e8e6ff'; ctx.font = '36px sans-serif'; y = wrap(ctx, rev ? c[4] : c[3], 200, y + 110, W - 300, 52) + 90;
  });
  const a = document.createElement('a'); a.download = `cyber-tarot-${ymd()}.png`; a.href = cv.toDataURL('image/png'); a.click();
  track('tarot', 'export_png');
}
$('#tarot-draw').onclick = drawTarot;
$('#tarot-export').onclick = exportTarot;
$('#spread').innerHTML = POS.map(p => `<div class="slot"><small>${p}</small><div class="tcard"><div class="tinner"><div class="tface tback"></div></div></div></div>`).join('');
document.querySelectorAll('.tcard').forEach(tiltCard);

/* ========== 3. 量子决策引擎 ========== */
const TPL = { '中午吃什么': ['黄焖鸡', '螺蛳粉', '麻辣烫', '沙县小吃', '轻食沙拉', '拉面', '汉堡', '饺子'], '先写哪个需求': ['修线上 Bug', '新功能开发', '重构', '写测试', '补文档', '性能优化'], '去哪旅行': ['京都', '大理', '冰岛', '成都', '新疆', '清迈', '西藏', '北海道'] };
let opts = TPL['中午吃什么'].slice(), angle = 0, spinning = false;
const wheel = $('#wheel'), wc = wheel.getContext('2d');
function drawWheel() {
  const R = wheel.width / 2, n = opts.length, seg = Math.PI * 2 / n;
  wc.clearRect(0, 0, R * 2, R * 2);
  if (!n) { wc.fillStyle = '#9a96c0'; wc.font = '28px sans-serif'; wc.textAlign = 'center'; wc.fillText('请添加选项', R, R); return; }
  opts.forEach((o, i) => {
    wc.beginPath(); wc.moveTo(R, R); wc.arc(R, R, R - 4, angle + i * seg, angle + (i + 1) * seg);
    wc.fillStyle = `hsl(${(i * 360 / n + 280) % 360} 80% ${i % 2 ? 38 : 48}%)`; wc.fill();
    wc.strokeStyle = 'rgba(0,0,0,.4)'; wc.lineWidth = 2; wc.stroke();
    wc.save(); wc.translate(R, R); wc.rotate(angle + (i + .5) * seg);
    wc.fillStyle = '#fff'; wc.font = `bold ${n > 10 ? 20 : 26}px sans-serif`; wc.textAlign = 'right'; wc.textBaseline = 'middle';
    wc.fillText(o.length > 8 ? o.slice(0, 8) + '…' : o, R - 24, 0); wc.restore();
  });
  wc.beginPath(); wc.arc(R, R, 34, 0, Math.PI * 2); wc.fillStyle = '#07060f'; wc.fill(); wc.strokeStyle = '#00f0ff'; wc.lineWidth = 4; wc.stroke();
}
function renderOpts() {
  $('#opts').innerHTML = opts.map((o, i) => `<li>${esc(o)}<button data-i="${i}" aria-label="删除 ${esc(o)}">×</button></li>`).join('');
  drawWheel();
}
function spin() {
  if (spinning || opts.length < 2) { if (opts.length < 2) $('#wheel-result').textContent = '至少需要两个选项'; return; }
  spinning = true; $('#wheel-result').textContent = '量子叠加中…';
  let v = .3 + rnd() * .35, last = performance.now();
  const step = now => {
    const dt = Math.min(now - last, 50) / 16.67; last = now;
    angle = (angle + v * dt) % (Math.PI * 2); v *= Math.pow(.985, dt); drawWheel();
    if (v > .0015) return requestAnimationFrame(step);
    spinning = false;
    const seg = Math.PI * 2 / opts.length, rel = ((-Math.PI / 2 - angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const res = opts[Math.floor(rel / seg)];
    $('#wheel-result').textContent = `🎯 ${res}`; track('wheel', res);
  };
  requestAnimationFrame(step);
}
$('#spin').onclick = spin;
$('#tpl').onchange = e => { if (TPL[e.target.value] && !spinning) { opts = TPL[e.target.value].slice(); renderOpts(); } };
$('#opt-form').onsubmit = e => {
  e.preventDefault(); const v = $('#opt-input').value.trim();
  if (v && opts.length < 20 && !spinning) { opts.push(v); $('#opt-input').value = ''; renderOpts(); }
};
$('#opts').onclick = e => { const i = e.target.dataset.i; if (i != null && !spinning) { opts.splice(+i, 1); renderOpts(); } };
renderOpts();

let coinRot = 0;
$('#flip').onclick = () => {
  const heads = (crypto.getRandomValues(new Uint8Array(1))[0] & 1) === 0;
  coinRot = Math.ceil(coinRot / 360) * 360 + 1800 + (heads ? 0 : 180);
  $('#coin').style.transform = `rotateY(${coinRot}deg)`; $('#coin-result').textContent = '';
  setTimeout(() => { $('#coin-result').textContent = heads ? '正面 · YES' : '反面 · NO'; }, 1600);
  track('coin', heads ? 'heads' : 'tails');
};

/* ========== 4. 端到端加密时空胶囊 ========== */
const te = new TextEncoder(), td = new TextDecoder(), ITER = 200000, KEY = 'oracle-capsules';
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const b64uText = s => b64u(te.encode(s)), unb64uText = s => td.decode(unb64u(s));
async function deriveKey(pass, salt) {
  const base = await crypto.subtle.importKey('raw', te.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
// 解锁时间与提示作为 AAD 绑定，篡改 t/h 会导致解密失败
const aad = (t, h) => te.encode(`${t}|${h || ''}`);
async function seal(msg, pass, t, h) {
  const s = crypto.getRandomValues(new Uint8Array(16)), i = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: i, additionalData: aad(t, h) }, await deriveKey(pass, s), te.encode(msg));
  const obj = { v: 1, s: b64u(s), i: b64u(i), c: b64u(c), t }; if (h) obj.h = h;
  return `${location.origin}${location.pathname}#capsule=${b64uText(JSON.stringify(obj))}`;
}
async function unseal(o, pass) {
  const p = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(o.i), additionalData: aad(o.t, o.h) }, await deriveKey(pass, unb64u(o.s)), unb64u(o.c));
  return td.decode(p);
}
const pod = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const savePod = list => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* 隐私模式下忽略 */ } };
const fmt = t => new Date(t).toLocaleString('zh-CN', { hour12: false });
function renderPod() {
  const list = pod();
  $('#pod').innerHTML = list.length ? list.map((p, k) => `<li><span>🔐 ${fmt(p.t)} 解锁${p.h ? ` · 提示：${esc(p.h)}` : ''}${Date.now() >= p.t ? ' · <b style="color:var(--c3)">已可开启</b>' : ''}</span>
    <a class="btn ghost" href="${esc(p.url)}">打开</a><button class="btn ghost" data-k="${k}">移除</button></li>`).join('') : '<li><span>舱内空空如也，封存第一颗胶囊吧。</span></li>';
}
$('#pod').onclick = e => { const k = e.target.dataset.k; if (k != null) { const l = pod(); l.splice(+k, 1); savePod(l); renderPod(); } };

const tomorrow = new Date(Date.now() + 864e5 - new Date().getTimezoneOffset() * 6e4);
$('#cap-time').value = tomorrow.toISOString().slice(0, 16);
$('#cap-form').onsubmit = async e => {
  e.preventDefault();
  const btn = e.target.querySelector('.btn'), t = new Date($('#cap-time').value).getTime(), h = $('#cap-hint').value.trim();
  if (!(t > 0)) return;
  btn.disabled = true; btn.textContent = '加密中…';
  try {
    const url = await seal($('#cap-msg').value, $('#cap-pass').value, t, h);
    savePod([{ url, t, h, created: Date.now() }, ...pod()].slice(0, 50)); renderPod();
    $('#cap-url').value = url; $('#cap-out').hidden = false; e.target.reset(); $('#cap-time').value = tomorrow.toISOString().slice(0, 16);
    track('capsule', 'seal');
  } catch (err) { alert('加密失败：' + err.message); }
  btn.disabled = false; btn.textContent = '🔒 封存胶囊';
};
$('#cap-copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('#cap-url').value); $('#cap-copy').textContent = '已复制 ✓'; } catch { $('#cap-url').select(); }
};

let timer;
function openCapsule() {
  clearInterval(timer);
  const box = $('#cap-open'), m = location.hash.match(/^#capsule=([\w-]+)$/);
  if (!m) { box.hidden = true; return; }
  let o;
  try { o = JSON.parse(unb64uText(m[1])); if (o.v !== 1 || !o.s || !o.i || !o.c || !Number.isFinite(o.t)) throw 0; }
  catch { box.hidden = false; box.innerHTML = '<p class="err">这颗胶囊的链接已损坏，无法识别 😢</p>'; return; }
  box.hidden = false; $('#capsule').scrollIntoView();
  const hint = o.h ? `<p class="sub">提示：${esc(o.h)}</p>` : '';
  const tick = () => {
    const left = o.t - Date.now();
    if (left > 0) {
      const d = left / 864e5 | 0, hh = left / 36e5 % 24 | 0, mm = left / 6e4 % 60 | 0, ss = left / 1e3 % 60 | 0;
      box.innerHTML = `<p>⏳ 时空封条生效中，将于 ${fmt(o.t)} 解锁</p><div class="seal">${d}天 ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}</div>${hint}`;
      return;
    }
    clearInterval(timer);
    box.innerHTML = `<p>🔓 封条已失效，输入暗语开启胶囊</p>${hint}<form class="row" style="justify-content:center"><input type="password" required aria-label="暗语" placeholder="暗语"><button class="btn">开启</button></form><div class="out"></div>`;
    box.querySelector('form').onsubmit = async e => {
      e.preventDefault(); const out = box.querySelector('.out'), b = e.target.querySelector('.btn');
      b.disabled = true; out.innerHTML = '<p class="sub">解密中…</p>';
      try { out.innerHTML = `<div class="letter">${esc(await unseal(o, e.target.querySelector('input').value))}</div>`; track('capsule', 'open_success'); }
      catch { out.innerHTML = '<p class="err">暗语不对哦，时空之门没有回应。再想想？</p>'; track('capsule', 'open_fail'); }
      b.disabled = false;
    };
  };
  tick(); timer = setInterval(tick, 1000);
  track('capsule', 'view');
}
addEventListener('hashchange', openCapsule);
renderPod(); openCapsule();
