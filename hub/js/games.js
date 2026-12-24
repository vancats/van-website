// VanCats 游乐场：两款零依赖趣味小游戏（引力猫轨道 Orbital Cat + 色彩直觉 Chroma Sense）与全球 D1 排行榜。
import { esc } from './tools.js';

const NICK_KEY = 'vancats_player_nick';
const loadNick = () => { try { return localStorage.getItem(NICK_KEY) || ''; } catch { return ''; } };
const saveNick = (n) => { try { localStorage.setItem(NICK_KEY, String(n || '').slice(0, 16)); } catch {} };

// 轻量 WebAudio 音效合成
let sfxCtx = null;
let sfxEnabled = true;
function playTone(freq, dur = 0.08, type = 'sine', vol = 0.12, endFreq = null) {
  if (!sfxEnabled) return;
  try {
    sfxCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (sfxCtx.state === 'suspended') sfxCtx.resume();
    const t = sfxCtx.currentTime;
    const o = sfxCtx.createOscillator();
    const g = sfxCtx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(sfxCtx.destination);
    o.start(t);
    o.stop(t + dur);
  } catch {}
}

async function fetchLeaderboard(game) {
  try {
    const r = await fetch(`/api/game/scores?game=${encodeURIComponent(game)}`, { cache: 'no-store' });
    if (r.ok) return (await r.json()).scores || [];
  } catch {}
  return [];
}

async function submitScore({ game, nick, score, combo = 0, meta = {} }) {
  try {
    const r = await fetch('/api/game/scores', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ game, nick, score, combo, meta }),
    });
    if (r.ok) return await r.json();
  } catch {}
  return null;
}

function renderBoardHtml(scores) {
  if (!scores.length) return '<div class="muted" style="font-size:12.5px;padding:12px 0;text-align:center">暂无上榜成绩，来抢占第一名！</div>';
  return `<ol class="game-board">${scores.map((s, i) => `
    <li>
      <span class="gb-rank">${i + 1}</span>
      <span class="gb-nick">${esc(s.nick)}</span>
      <span class="gb-meta">${s.combo ? `${s.combo} 连击` : ''}</span>
      <strong class="gb-score">${s.score}</strong>
    </li>`).join('')}</ol>`;
}

// =====================================================================
// 1. 引力猫轨道 · Orbital Cat (60fps Canvas)
// =====================================================================
export function mountOrbitalGame(container, { onToast, onCleanup }) {
  const W = 720, H = 400, CX = W / 2, CY = H / 2;
  const R_IN = 76, R_OUT = 148;

  container.innerHTML = `
    <div class="game-shell">
      <div class="game-main">
        <div class="game-bar">
          <div class="row">
            <span class="pill">得分 <strong id="orb-score" class="mono">0</strong></span>
            <span class="pill">连击 <strong id="orb-combo" class="mono">0</strong></span>
            <span class="pill" id="orb-shield-pill">护盾 <strong id="orb-shield" class="mono">0</strong></span>
          </div>
          <div class="row">
            <button type="button" class="btn sm ghost" id="orb-sfx">${sfxEnabled ? '🔊 音效' : '🔇 静音'}</button>
            <button type="button" class="btn sm primary" id="orb-start">开始游戏</button>
          </div>
        </div>
        <div class="game-canvas-wrap">
          <canvas id="orb-canvas" width="${W}" height="${H}" tabindex="0" aria-label="引力猫轨道游戏画布"></canvas>
          <div class="game-overlay" id="orb-ov">
            <div class="game-ov-card">
              <h3>引力猫轨道 · Orbital Cat</h3>
              <p>点击画布或按 <kbd>Space</kbd> 在内外双轨道间跃迁。<br>收集金色碎片叠加连击，躲避红光脉冲与陨石！</p>
              <button type="button" class="btn primary" id="orb-ov-play">▶ 开始挑战</button>
            </div>
          </div>
        </div>
      </div>
      <aside class="game-side panel">
        <div class="panel-head"><h3>全球排行榜</h3><span class="tag">D1</span></div>
        <div class="field" style="margin-bottom:10px">
          <label>玩家昵称</label>
          <input id="orb-nick" maxlength="16" placeholder="匿名猫" value="${esc(loadNick())}">
        </div>
        <div id="orb-board"><div class="muted" style="font-size:12px">加载榜单…</div></div>
      </aside>
    </div>
  `;

  const canvas = container.querySelector('#orb-canvas');
  const ctx = canvas.getContext('2d');
  const ov = container.querySelector('#orb-ov');
  const scoreEl = container.querySelector('#orb-score');
  const comboEl = container.querySelector('#orb-combo');
  const shieldEl = container.querySelector('#orb-shield');
  const boardEl = container.querySelector('#orb-board');
  const nickIn = container.querySelector('#orb-nick');
  nickIn.onchange = () => saveNick(nickIn.value.trim());

  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  const fit = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  fit();

  let state = 'ready'; // ready | playing | over
  let overAt = 0;
  let angle = -Math.PI / 2;
  let targetRing = 1; // 0 = inner, 1 = outer
  let radius = R_OUT;
  let score = 0;
  let combo = 0;
  let maxCombo = 0;
  let shields = 0;
  let speed = 1.85;
  let elapsed = 0;
  let invuln = 0;
  let shards = [];
  let hazards = [];
  let particles = [];
  let trail = [];
  let spawnShardT = 0.4;
  let spawnHazT = 1.2;
  let rafId = 0;
  let lastTs = performance.now();

  const refreshBoard = () => fetchLeaderboard('orbital').then((s) => { if (boardEl.isConnected) boardEl.innerHTML = renderBoardHtml(s); });
  refreshBoard();

  function addBurst(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const v = 50 + Math.random() * 140;
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.45 + Math.random() * 0.25, max: 0.7, color });
    }
  }

  function resetGame() {
    angle = -Math.PI / 2;
    targetRing = 1;
    radius = R_OUT;
    score = 0;
    combo = 0;
    maxCombo = 0;
    shields = 0;
    speed = 1.9;
    elapsed = 0;
    invuln = 0.8;
    shards = [];
    hazards = [];
    particles = [];
    trail = [];
    spawnShardT = 0.25;
    spawnHazT = 1.1;
    scoreEl.textContent = '0';
    comboEl.textContent = '0';
    shieldEl.textContent = '0';
    // 初始投放两颗引导碎片
    shards.push({ ring: 1, angle: 0.3, kind: 'gold' }, { ring: 0, angle: 1.9, kind: 'gold' });
    state = 'playing';
    ov.hidden = true;
    playTone(440, 0.12, 'triangle', 0.12, 660);
    canvas.focus({ preventScroll: true });
  }

  function flipRing() {
    if (state !== 'playing') return;
    targetRing = targetRing === 1 ? 0 : 1;
    playTone(targetRing === 0 ? 520 : 380, 0.07, 'sine', 0.09, targetRing === 0 ? 740 : 280);
    const px = CX + Math.cos(angle) * radius;
    const py = CY + Math.sin(angle) * radius;
    addBurst(px, py, '#6ea8fe', 6);
  }

  async function gameOver() {
    state = 'over';
    overAt = Date.now();
    playTone(220, 0.32, 'sawtooth', 0.14, 70);
    const px = CX + Math.cos(angle) * radius;
    const py = CY + Math.sin(angle) * radius;
    addBurst(px, py, '#f87171', 22);
    const nick = nickIn.value.trim() || '匿名猫';
    saveNick(nick);
    ov.innerHTML = `
      <div class="game-ov-card">
        <h3>轨道脱靶</h3>
        <div class="game-final-score">${score}</div>
        <p class="muted">最高连击 ${maxCombo} · 存活 ${elapsed.toFixed(1)}s</p>
        <div class="row" style="justify-content:center">
          <button type="button" class="btn primary" id="orb-ov-play">再来一局</button>
          ${score > 0 ? '<button type="button" class="btn" id="orb-ov-submit">上传全球榜</button>' : ''}
        </div>
      </div>`;
    ov.hidden = false;
    ov.querySelector('#orb-ov-play').onclick = resetGame;
    const sub = ov.querySelector('#orb-ov-submit');
    if (sub) {
      sub.onclick = async () => {
        sub.disabled = true;
        sub.textContent = '上传中…';
        const res = await submitScore({ game: 'orbital', nick: nickIn.value.trim() || '匿名猫', score, combo: maxCombo, meta: { sec: Math.round(elapsed) } });
        if (res?.scores) {
          boardEl.innerHTML = renderBoardHtml(res.scores);
          sub.textContent = '已上榜 ✓';
          onToast?.('成绩已写入云端排行榜', 'ok');
        } else {
          sub.disabled = false;
          sub.textContent = '重试上传';
        }
      };
    }
  }

  function normAngleDiff(a, b) {
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return Math.abs(d);
  }

  function update(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (state !== 'playing') {
      angle += 0.55 * dt;
      return;
    }

    elapsed += dt;
    invuln = Math.max(0, invuln - dt);
    speed = Math.min(3.6, 1.9 + elapsed * 0.032);
    angle = (angle + speed * dt) % (Math.PI * 2);

    const destR = targetRing === 1 ? R_OUT : R_IN;
    radius += (destR - radius) * Math.min(1, dt * 18);

    const px = CX + Math.cos(angle) * radius;
    const py = CY + Math.sin(angle) * radius;
    trail.push({ x: px, y: py, life: 0.25 });
    if (trail.length > 18) trail.shift();
    for (const t of trail) t.life -= dt;

    // 生存加分
    if (Math.floor((elapsed - dt) * 2) < Math.floor(elapsed * 2)) {
      score += 1;
      scoreEl.textContent = String(score);
    }

    // 生成碎片
    spawnShardT -= dt;
    if (spawnShardT <= 0 && shards.length < 4) {
      spawnShardT = Math.max(0.55, 1.05 - elapsed * 0.01);
      const ring = Math.random() < 0.5 ? 0 : 1;
      const a = (angle + 1.4 + Math.random() * 2.5) % (Math.PI * 2);
      const isShield = shields < 2 && Math.random() < 0.14;
      shards.push({ ring, angle: a, kind: isShield ? 'shield' : 'gold' });
    }

    // 生成障碍
    spawnHazT -= dt;
    if (spawnHazT <= 0 && hazards.length < 5) {
      spawnHazT = Math.max(0.68, 1.45 - elapsed * 0.015);
      const ring = Math.random() < 0.5 ? 0 : 1;
      const a = (angle + 2.1 + Math.random() * 1.4) % (Math.PI * 2);
      hazards.push({ ring, angle: a, warn: 0.75, life: 5.5, dir: Math.random() < 0.35 ? -0.7 : 0 });
    }

    // 碰撞碎片
    for (let i = shards.length - 1; i >= 0; i--) {
      const s = shards[i];
      const sr = s.ring === 1 ? R_OUT : R_IN;
      if (Math.abs(radius - sr) < 22 && normAngleDiff(angle, s.angle) < 0.19) {
        shards.splice(i, 1);
        const sx = CX + Math.cos(s.angle) * sr;
        const sy = CY + Math.sin(s.angle) * sr;
        if (s.kind === 'shield') {
          shields = Math.min(2, shields + 1);
          shieldEl.textContent = String(shields);
          addBurst(sx, sy, '#34d399', 14);
          playTone(660, 0.15, 'triangle', 0.12, 990);
        } else {
          combo += 1;
          maxCombo = Math.max(maxCombo, combo);
          score += 10 + Math.min(50, combo * 2);
          scoreEl.textContent = String(score);
          comboEl.textContent = String(combo);
          addBurst(sx, sy, '#fbbf24', 12);
          playTone(580 + Math.min(400, combo * 25), 0.09, 'sine', 0.1);
        }
      }
    }

    // 障碍更新与碰撞
    for (let i = hazards.length - 1; i >= 0; i--) {
      const h = hazards[i];
      if (h.warn > 0) h.warn -= dt;
      else {
        h.angle = (h.angle + h.dir * dt + Math.PI * 2) % (Math.PI * 2);
        h.life -= dt;
        const hr = h.ring === 1 ? R_OUT : R_IN;
        if (invuln <= 0 && Math.abs(radius - hr) < 18 && normAngleDiff(angle, h.angle) < 0.14) {
          hazards.splice(i, 1);
          if (shields > 0) {
            shields -= 1;
            invuln = 0.9;
            combo = 0;
            shieldEl.textContent = String(shields);
            comboEl.textContent = '0';
            addBurst(px, py, '#34d399', 16);
            playTone(300, 0.18, 'square', 0.1, 180);
            continue;
          }
          gameOver();
          return;
        }
      }
      if (h.life <= 0) hazards.splice(i, 1);
    }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    // 背景网格感微光
    const bgGrad = ctx.createRadialGradient(CX, CY, 12, CX, CY, 240);
    bgGrad.addColorStop(0, 'rgba(110, 168, 254, 0.16)');
    bgGrad.addColorStop(1, 'rgba(11, 12, 14, 0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // 双轨道
    [R_IN, R_OUT].forEach((r, idx) => {
      ctx.beginPath();
      ctx.arc(CX, CY, r, 0, Math.PI * 2);
      ctx.strokeStyle = targetRing === idx && state === 'playing' ? 'rgba(110, 168, 254, 0.45)' : 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = targetRing === idx && state === 'playing' ? 2.2 : 1.2;
      ctx.stroke();
    });

    // 核心奇点
    ctx.beginPath();
    ctx.arc(CX, CY, 20 + Math.sin(performance.now() / 260) * 2, 0, Math.PI * 2);
    ctx.fillStyle = '#181c24';
    ctx.fill();
    ctx.strokeStyle = 'rgba(110, 168, 254, 0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ededef';
    ctx.font = '600 13px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚡', CX, CY + 1);

    // 碎片
    for (const s of shards) {
      const r = s.ring === 1 ? R_OUT : R_IN;
      const sx = CX + Math.cos(s.angle) * r;
      const sy = CY + Math.sin(s.angle) * r;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(performance.now() / 400);
      ctx.beginPath();
      if (s.kind === 'shield') {
        ctx.arc(0, 0, 8, 0, Math.PI * 2);
        ctx.fillStyle = '#34d399';
      } else {
        ctx.rect(-6, -6, 12, 12);
        ctx.fillStyle = '#fbbf24';
      }
      ctx.fill();
      ctx.restore();
    }

    // 障碍
    for (const h of hazards) {
      const r = h.ring === 1 ? R_OUT : R_IN;
      const hx = CX + Math.cos(h.angle) * r;
      const hy = CY + Math.sin(h.angle) * r;
      ctx.beginPath();
      if (h.warn > 0) {
        ctx.arc(hx, hy, 12, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.6)';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.arc(hx, hy, 10, 0, Math.PI * 2);
        ctx.fillStyle = '#f87171';
        ctx.fill();
        ctx.strokeStyle = '#fecaca';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // 拖尾
    for (const t of trail) {
      if (t.life <= 0) continue;
      ctx.beginPath();
      ctx.arc(t.x, t.y, 4 * (t.life / 0.25), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(110, 168, 254, ${(t.life / 0.25) * 0.45})`;
      ctx.fill();
    }

    // 粒子
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 玩家猫猫核心
    const px = CX + Math.cos(angle) * radius;
    const py = CY + Math.sin(angle) * radius;
    if (shields > 0) {
      ctx.beginPath();
      ctx.arc(px, py, 16, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(px, py, 10, 0, Math.PI * 2);
    ctx.fillStyle = invuln > 0 && Math.floor(invuln * 20) % 2 === 0 ? '#93c5fd' : '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#6ea8fe';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  function loop(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    update(dt);
    draw();
    rafId = requestAnimationFrame(loop);
  }
  rafId = requestAnimationFrame(loop);

  const onKey = (e) => {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      const ae = document.activeElement;
      if (ae && (['INPUT', 'TEXTAREA', 'SELECT'].includes(ae.tagName) || ae.isContentEditable)) return;
      if (!document.getElementById('palette')?.hidden || document.querySelector('.vg-scope.vg-open')) return;
      e.preventDefault();
      if (state === 'playing') flipRing();
      else if (state !== 'over' || Date.now() - overAt > 450) resetGame();
    }
  };
  canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); if (state === 'playing') flipRing(); });
  window.addEventListener('keydown', onKey);
  container.querySelector('#orb-start').onclick = resetGame;
  container.querySelector('#orb-ov-play').onclick = resetGame;
  container.querySelector('#orb-sfx').onclick = (e) => {
    sfxEnabled = !sfxEnabled;
    e.target.textContent = sfxEnabled ? '🔊 音效' : '🔇 静音';
  };

  onCleanup(() => {
    cancelAnimationFrame(rafId);
    window.removeEventListener('keydown', onKey);
  });
}

// =====================================================================
// 2. 色彩直觉 · Chroma Sense
// =====================================================================
export function mountChromaGame(container, { onToast, onCleanup }) {
  container.innerHTML = `
    <div class="game-shell">
      <div class="game-main">
        <div class="game-bar">
          <div class="row">
            <span class="pill">倒计时 <strong id="chr-time" class="mono">30.0s</strong></span>
            <span class="pill">得分 <strong id="chr-score" class="mono">0</strong></span>
            <span class="pill">连击 <strong id="chr-streak" class="mono">0</strong></span>
          </div>
          <div class="row">
            <span class="muted mono" id="chr-lvl" style="font-size:12px">2 × 2</span>
            <button type="button" class="btn sm primary" id="chr-start">开始挑战</button>
          </div>
        </div>
        <div class="chroma-stage" id="chr-stage">
          <div class="game-ov-card">
            <h3>色彩直觉 · Chroma Sense</h3>
            <p>30 秒内在渐变矩阵中点击唯一不同色块。<br>连击越高色差越细微，测试你的设计师像素眼！</p>
            <button type="button" class="btn primary" id="chr-ov-play">▶ 开始辨色</button>
          </div>
        </div>
      </div>
      <aside class="game-side panel">
        <div class="panel-head"><h3>全球排行榜</h3><span class="tag">D1</span></div>
        <div class="field" style="margin-bottom:10px">
          <label>玩家昵称</label>
          <input id="chr-nick" maxlength="16" placeholder="匿名猫" value="${esc(loadNick())}">
        </div>
        <div id="chr-board"><div class="muted" style="font-size:12px">加载榜单…</div></div>
      </aside>
    </div>
  `;

  const stage = container.querySelector('#chr-stage');
  const timeEl = container.querySelector('#chr-time');
  const scoreEl = container.querySelector('#chr-score');
  const streakEl = container.querySelector('#chr-streak');
  const lvlEl = container.querySelector('#chr-lvl');
  const boardEl = container.querySelector('#chr-board');
  const nickIn = container.querySelector('#chr-nick');
  nickIn.onchange = () => saveNick(nickIn.value.trim());

  const refreshBoard = () => fetchLeaderboard('chroma').then((s) => { if (boardEl.isConnected) boardEl.innerHTML = renderBoardHtml(s); });
  refreshBoard();

  let running = false;
  let timeLeft = 30;
  let score = 0;
  let streak = 0;
  let maxStreak = 0;
  let level = 1;
  let targetIdx = 0;
  let timerId = 0;

  function rating(sc) {
    if (sc >= 450) return 'SSS · 量子视网膜';
    if (sc >= 300) return 'S · 首席色彩总监';
    if (sc >= 180) return 'A · 资深像素眼';
    if (sc >= 90) return 'B · 敏锐观察者';
    return 'C · 色彩见习生';
  }

  function nextRound() {
    const dim = Math.min(7, 2 + Math.floor((level - 1) / 3));
    const total = dim * dim;
    targetIdx = Math.floor(Math.random() * total);
    const h = Math.floor(Math.random() * 360);
    const sat = 52 + Math.floor(Math.random() * 30);
    const lit = 38 + Math.floor(Math.random() * 26);
    const delta = Math.max(3.5, 20 - level * 0.85);
    const sign = lit > 52 ? -1 : 1;
    const baseColor = `hsl(${h}, ${sat}%, ${lit}%)`;
    const diffColor = `hsl(${h}, ${sat}%, ${lit + sign * delta}%)`;

    lvlEl.textContent = `${dim} × ${dim} · Δ${delta.toFixed(1)}%`;
    stage.innerHTML = `<div class="chroma-grid" style="grid-template-columns:repeat(${dim},minmax(0,1fr))">${Array.from({ length: total }, (_, i) =>
      `<button type="button" class="chroma-tile" data-idx="${i}" aria-label="色块 ${i + 1}" style="background:${i === targetIdx ? diffColor : baseColor}"></button>`
    ).join('')}</div>`;

    stage.querySelectorAll('.chroma-tile').forEach((btn) => {
      btn.onclick = () => {
        if (!running) return;
        const idx = Number(btn.dataset.idx);
        if (idx === targetIdx) {
          streak += 1;
          maxStreak = Math.max(maxStreak, streak);
          level += 1;
          score += 10 + Math.min(30, streak * 2);
          if (streak % 4 === 0) timeLeft = Math.min(35, timeLeft + 1.2);
          scoreEl.textContent = String(score);
          streakEl.textContent = String(streak);
          playTone(540 + Math.min(360, streak * 20), 0.08, 'sine', 0.1);
          nextRound();
        } else {
          streak = 0;
          timeLeft = Math.max(0.2, timeLeft - 2.0);
          streakEl.textContent = '0';
          btn.classList.add('wrong');
          stage.querySelector(`[data-idx="${targetIdx}"]`)?.classList.add('reveal');
          playTone(180, 0.16, 'sawtooth', 0.11, 120);
        }
      };
    });
  }

  function finish() {
    running = false;
    clearInterval(timerId);
    playTone(392, 0.25, 'triangle', 0.12, 523);
    const rankLabel = rating(score);
    stage.innerHTML = `
      <div class="game-ov-card">
        <span class="tag">${esc(rankLabel)}</span>
        <div class="game-final-score">${score}</div>
        <p class="muted">最高连击 ${maxStreak} · 到达第 ${level} 关</p>
        <div class="row" style="justify-content:center">
          <button type="button" class="btn primary" id="chr-ov-play">再来一局</button>
          ${score > 0 ? '<button type="button" class="btn" id="chr-ov-submit">上传全球榜</button>' : ''}
        </div>
      </div>`;
    stage.querySelector('#chr-ov-play').onclick = startGame;
    const sub = stage.querySelector('#chr-ov-submit');
    if (sub) {
      sub.onclick = async () => {
        sub.disabled = true;
        sub.textContent = '上传中…';
        const nick = nickIn.value.trim() || '匿名猫';
        saveNick(nick);
        const res = await submitScore({ game: 'chroma', nick, score, combo: maxStreak, meta: { level } });
        if (res?.scores) {
          boardEl.innerHTML = renderBoardHtml(res.scores);
          sub.textContent = '已上榜 ✓';
          onToast?.('色彩直觉成绩已上榜', 'ok');
        } else {
          sub.disabled = false;
          sub.textContent = '重试上传';
        }
      };
    }
  }

  function startGame() {
    clearInterval(timerId);
    running = true;
    timeLeft = 30;
    score = 0;
    streak = 0;
    maxStreak = 0;
    level = 1;
    scoreEl.textContent = '0';
    streakEl.textContent = '0';
    timeEl.textContent = '30.0s';
    nextRound();
    timerId = setInterval(() => {
      timeLeft = Math.max(0, timeLeft - 0.1);
      timeEl.textContent = `${timeLeft.toFixed(1)}s`;
      if (timeLeft <= 0) finish();
    }, 100);
  }

  container.querySelector('#chr-start').onclick = startGame;
  container.querySelector('#chr-ov-play').onclick = startGame;
  onCleanup(() => clearInterval(timerId));
}
