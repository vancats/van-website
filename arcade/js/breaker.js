/* 《黑洞引力破壁 · Gravity Breaker》 */
(function () {
  'use strict';
  var A = window.Arcade, U = A.util, TAU = U.TAU;
  var W = 800, H = 480;
  var COLS = 10, BW = 68, BH = 24, GAP = 6, MX = 33, MY = 66;
  var HOLE = { x: 400, y: 318, r: 20, R: 190, G: 1050, lens: 64 };
  var PAD_Y = 446, PAD_H = 12, BALL_R = 7;
  var LEVELS = [
    ['1111111111', '1111111111', '2222222222', '2222222222', '1111111111'],
    ['2.2.2.2.2.', '.1.1.1.1.1', '2.2.2.2.2.', '.1.1.1.1.1', '2.2.2.2.2.', '.1.1.1.1.1'],
    ['....11....', '...2222...', '..222222..', '.22222222.', '1111111111', '1........1'],
    ['2222222222', '2........2', '2.11..11.2', '2.1....1.2', '2.11..11.2', '2222222222'],
    ['1212121212', '2121212121', '3333333333', '2121212121', '1212121212']
  ];
  var HUES = ['#ff2e88', '#ff7a3d', '#ffd23f', '#3dff9a', '#00f0ff', '#8a5cff'];
  var POWERS = {
    M: { c: '#00f0ff', name: '多球分裂' }, L: { c: '#ff2e88', name: '激光挡板' },
    S: { c: '#3dff9a', name: '能量护盾' }, W: { c: '#ffd23f', name: '宽挡板' }
  };

  function Breaker(host) {
    this.h = host;
    this.t = 0; this.score = 0; this.lives = 3; this.level = 0; this.combo = 0; this.maxCombo = 0;
    this.px = W / 2; this.target = W / 2; this.pw = 110;
    this.balls = []; this.bricks = []; this.caps = []; this.bolts = []; this.parts = []; this.trail = [];
    this.laserT = 0; this.wideT = 0; this.shield = false; this.fireT = 0; this.banner = null; this.shake = 0;
    this.stars = [];
    for (var i = 0; i < 90; i++) this.stars.push({ x: Math.random() * W, y: Math.random() * H, s: Math.random() * 1.5 + 0.3, p: Math.random() * 6 });
    this.scratch = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    this.buildLevel();
    this.resetBall();
    this.hudDirty();
  }
  var P = Breaker.prototype;

  P.mult = function () { return Math.min(6, 1 + Math.floor(this.combo / 4)); };
  P.baseSpeed = function () { return Math.min(640, 400 + this.level * 28); };

  P.hudDirty = function () {
    this.h.hud({
      score: this.score,
      combo: this.combo > 0 ? this.combo + ' (x' + this.mult() + ')' : '-',
      life: '♥'.repeat(Math.max(0, this.lives)) + '♡'.repeat(Math.max(0, 3 - this.lives)),
      extra: '第 ' + (this.level + 1) + ' 关'
    });
  };

  P.buildLevel = function () {
    var lay = LEVELS[this.level % LEVELS.length], bonus = Math.floor(this.level / LEVELS.length);
    this.bricks = [];
    for (var r = 0; r < lay.length; r++) for (var c = 0; c < COLS; c++) {
      var ch = lay[r][c];
      if (ch === '.') continue;
      var hp = Math.min(3, parseInt(ch, 10) + bonus);
      this.bricks.push({ x: MX + c * (BW + GAP), y: MY + r * (BH + GAP), hp: hp, max: hp, col: HUES[(r + c) % HUES.length] });
    }
  };

  P.resetBall = function () {
    this.balls = [{ x: this.px, y: PAD_Y - BALL_R - 1, vx: 0, vy: 0, stuck: true }];
    this.combo = 0; this.laserT = 0; this.wideT = 0; this.pw = 110; this.caps = []; this.trail = [];
  };

  P.launch = function () {
    var s = this.baseSpeed(), ang = U.rand(-0.35, 0.35);
    for (var i = 0; i < this.balls.length; i++) {
      var b = this.balls[i];
      if (b.stuck) { b.stuck = false; b.vx = Math.sin(ang) * s; b.vy = -Math.cos(ang) * s; this.h.sfx('bounce'); }
    }
  };

  /* ---------- 输入 ---------- */
  P.onKey = function (code, down) { if (down && (code === 'Space' || code === 'ArrowUp')) this.launch(); };
  P.onPointer = function (type, x) {
    this.target = U.clamp(x, this.pw / 2, W - this.pw / 2);
    if (type === 'down') this.launch();
  };

  /* ---------- 更新 ---------- */
  P.update = function (dt) {
    var h = this.h, i, j, b;
    this.t += dt;
    if (this.shake > 0) this.shake -= dt;
    // 挡板移动
    var k = 0;
    if (h.keys.has('ArrowLeft') || h.keys.has('KeyA')) k -= 1;
    if (h.keys.has('ArrowRight') || h.keys.has('KeyD')) k += 1;
    if (k) this.target = this.px + k * 700 * dt * 1.2;
    this.target = U.clamp(this.target, this.pw / 2, W - this.pw / 2);
    this.px += (this.target - this.px) * Math.min(1, dt * 28);
    var wantW = this.wideT > 0 ? 165 : 110;
    this.pw += (wantW - this.pw) * Math.min(1, dt * 10);
    if (this.wideT > 0) this.wideT -= dt;
    if (this.banner) { this.banner.t -= dt; if (this.banner.t <= 0) this.banner = null; }

    // 激光
    if (this.laserT > 0) {
      this.laserT -= dt; this.fireT -= dt;
      if (this.fireT <= 0) {
        this.fireT = 0.28; h.sfx('laser');
        this.bolts.push({ x: this.px - this.pw / 2 + 6, y: PAD_Y }, { x: this.px + this.pw / 2 - 6, y: PAD_Y });
      }
    }
    for (i = this.bolts.length - 1; i >= 0; i--) {
      var bo = this.bolts[i]; bo.y -= 760 * dt;
      var dead = bo.y < -20;
      for (j = 0; j < this.bricks.length && !dead; j++) {
        var br = this.bricks[j];
        if (bo.x > br.x && bo.x < br.x + BW && bo.y > br.y && bo.y < br.y + BH) { this.hitBrick(br, 1); dead = true; }
      }
      if (dead) this.bolts.splice(i, 1);
    }

    // 球
    var sp = this.baseSpeed() + 0, anyAlive = false;
    for (i = this.balls.length - 1; i >= 0; i--) {
      b = this.balls[i];
      if (b.stuck) { b.x = this.px; b.y = PAD_Y - BALL_R - 1; anyAlive = true; continue; }
      var spd = Math.hypot(b.vx, b.vy), steps = Math.max(1, Math.ceil(spd * dt / 4)), sd = dt / steps;
      for (var s = 0; s < steps; s++) {
        // 黑洞引力：弯曲轨迹但保持速率
        var dx = HOLE.x - b.x, dy = HOLE.y - b.y, d = Math.hypot(dx, dy);
        if (d < HOLE.R && d > 1) {
          var f = Math.pow(1 - d / HOLE.R, 1.3) * HOLE.G;
          b.vx += dx / d * f * sd; b.vy += dy / d * f * sd;
          var nv = Math.hypot(b.vx, b.vy); b.vx *= spd / nv; b.vy *= spd / nv;
        }
        if (d < HOLE.r + BALL_R && d > 0.1) { // 事件视界：弹开
          var nx = -dx / d, ny = -dy / d, dot = b.vx * nx + b.vy * ny;
          if (dot < 0) { b.vx -= 2 * dot * nx; b.vy -= 2 * dot * ny; }
          b.x = HOLE.x + nx * (HOLE.r + BALL_R + 1); b.y = HOLE.y + ny * (HOLE.r + BALL_R + 1);
          this.h.sfx('bounce');
        }
        b.x += b.vx * sd; b.y += b.vy * sd;
        if (b.x < BALL_R) { b.x = BALL_R; b.vx = Math.abs(b.vx); h.sfx('bounce'); }
        else if (b.x > W - BALL_R) { b.x = W - BALL_R; b.vx = -Math.abs(b.vx); h.sfx('bounce'); }
        if (b.y < BALL_R) { b.y = BALL_R; b.vy = Math.abs(b.vy); h.sfx('bounce'); }
        // 护盾
        if (this.shield && b.vy > 0 && b.y > H - 14) {
          b.vy = -Math.abs(b.vy); b.y = H - 14; this.shield = false; this.burst(b.x, H - 10, '#3dff9a', 18); h.sfx('power'); this.banner = { text: '护盾已消耗', t: 1 };
        }
        // 挡板
        if (b.vy > 0 && b.y + BALL_R >= PAD_Y && b.y - BALL_R <= PAD_Y + PAD_H && b.x > this.px - this.pw / 2 - 4 && b.x < this.px + this.pw / 2 + 4) {
          var u = U.clamp((b.x - this.px) / (this.pw / 2), -1, 1), a = u * 1.05;
          var ns = Math.min(660, Math.hypot(b.vx, b.vy) + 5);
          b.vx = Math.sin(a) * ns; b.vy = -Math.cos(a) * ns; b.y = PAD_Y - BALL_R - 0.5;
          this.combo = 0; this.hudDirty(); h.sfx('bounce'); spd = ns;
        }
        // 砖块
        for (j = 0; j < this.bricks.length; j++) {
          var q = this.bricks[j];
          var cx = U.clamp(b.x, q.x, q.x + BW), cy = U.clamp(b.y, q.y, q.y + BH);
          var ox = b.x - cx, oy = b.y - cy, dd = ox * ox + oy * oy;
          if (dd < BALL_R * BALL_R) {
            var nxx, nyy;
            if (dd < 0.0001) { nxx = 0; nyy = b.vy > 0 ? -1 : 1; }
            else { var dl = Math.sqrt(dd); nxx = ox / dl; nyy = oy / dl; }
            var dt2 = b.vx * nxx + b.vy * nyy;
            if (dt2 < 0) { b.vx -= 2 * dt2 * nxx; b.vy -= 2 * dt2 * nyy; }
            b.x += nxx * (BALL_R - Math.sqrt(dd) + 0.5); b.y += nyy * (BALL_R - Math.sqrt(dd) + 0.5);
            this.hitBrick(q, 1);
            break;
          }
        }
        if (b.y > H + 20) break;
      }
      // 防止水平/垂直死循环
      var cs = Math.hypot(b.vx, b.vy) || 1;
      if (Math.abs(b.vy) < cs * 0.18) { b.vy = (b.vy < 0 ? -1 : 1) * cs * 0.22; var rem = Math.sqrt(Math.max(0, cs * cs - b.vy * b.vy)); b.vx = (b.vx < 0 ? -1 : 1) * rem; }
      if (b.y > H + 20) { this.balls.splice(i, 1); continue; }
      anyAlive = true;
    }
    // 拖尾
    var lead = this.balls[0];
    if (lead && !lead.stuck) { this.trail.push({ x: lead.x, y: lead.y }); if (this.trail.length > 14) this.trail.shift(); }

    if (!anyAlive && this.balls.length === 0) this.loseLife();

    // 道具
    for (i = this.caps.length - 1; i >= 0; i--) {
      var cp = this.caps[i]; cp.y += 130 * dt;
      if (cp.y > PAD_Y - 8 && cp.y < PAD_Y + 22 && cp.x > this.px - this.pw / 2 - 14 && cp.x < this.px + this.pw / 2 + 14) { this.applyPower(cp.k); this.caps.splice(i, 1); continue; }
      if (cp.y > H + 20) this.caps.splice(i, 1);
    }
    // 粒子
    for (i = this.parts.length - 1; i >= 0; i--) {
      var p = this.parts[i]; p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt;
    }
    // 通关
    if (this.bricks.length === 0 && !this.winT) {
      this.winT = 1.6; h.sfx('clear');
      this.banner = { text: '第 ' + (this.level + 1) + ' 关 · 破壁成功！', t: 1.6 };
      h.clear({ score: this.score, combo: this.maxCombo });
    }
    if (this.winT) {
      this.winT -= dt;
      if (this.winT <= 0) { this.winT = 0; this.level++; this.buildLevel(); this.resetBall(); this.hudDirty(); }
    }
  };

  P.hitBrick = function (br, dmg) {
    br.hp -= dmg;
    this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo);
    var m = this.mult();
    if (br.hp > 0) { this.h.sfx('bounce'); this.score += 5 * m; this.burst(br.x + BW / 2, br.y + BH / 2, br.col, 3); this.hudDirty(); return; }
    var idx = this.bricks.indexOf(br);
    if (idx >= 0) this.bricks.splice(idx, 1);
    this.score += 10 * br.max * m;
    this.h.sfx('brick', Math.min(this.combo, 12));
    this.burst(br.x + BW / 2, br.y + BH / 2, br.col, 12);
    if (Math.random() < 0.2) {
      var keys = ['M', 'L', 'S', 'W', 'M'];
      this.caps.push({ x: br.x + BW / 2, y: br.y + BH / 2, k: U.choice(keys) });
    }
    this.hudDirty();
  };

  P.applyPower = function (k) {
    var self = this;
    this.h.sfx('power');
    this.banner = { text: POWERS[k].name, t: 1.2 };
    if (k === 'M') {
      var add = [];
      this.balls.forEach(function (b) {
        if (b.stuck || self.balls.length + add.length >= 12) return;
        var s = Math.hypot(b.vx, b.vy), a = Math.atan2(b.vy, b.vx);
        [-0.4, 0.4].forEach(function (d) { add.push({ x: b.x, y: b.y, vx: Math.cos(a + d) * s, vy: Math.sin(a + d) * s }); });
      });
      this.balls = this.balls.concat(add);
      if (this.balls.length && this.balls[0].stuck) this.launch();
    } else if (k === 'L') this.laserT = 10;
    else if (k === 'S') this.shield = true;
    else if (k === 'W') this.wideT = 14;
  };

  P.loseLife = function () {
    this.lives--; this.shake = 0.4; this.h.sfx('lose'); this.laserT = 0;
    this.hudDirty();
    if (this.lives <= 0) { this.balls = []; this.h.over({ score: this.score, combo: this.maxCombo, extra: '第 ' + (this.level + 1) + ' 关' }); return; }
    this.resetBall();
  };

  P.burst = function (x, y, c, n) {
    for (var i = 0; i < n && this.parts.length < 300; i++) {
      var a = Math.random() * TAU, v = U.rand(50, 240);
      this.parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80, life: U.rand(0.3, 0.7), c: c, s: U.rand(2, 4.5) });
    }
  };

  /* ---------- 绘制 ---------- */
  P.draw = function (ctx) {
    var t = this.t, i;
    ctx.save();
    if (this.shake > 0) ctx.translate(U.rand(-4, 4), U.rand(-4, 4));
    ctx.fillStyle = '#05030f'; ctx.fillRect(-10, -10, W + 20, H + 20);
    ctx.fillStyle = '#fff';
    for (i = 0; i < this.stars.length; i++) {
      var s = this.stars[i]; ctx.globalAlpha = 0.25 + 0.4 * Math.sin(t * 1.5 + s.p) * Math.sin(t * 1.5 + s.p); ctx.fillRect(s.x, s.y, s.s, s.s);
    }
    ctx.globalAlpha = 1;
    // 引力场环
    ctx.strokeStyle = '#8a5cff'; ctx.lineWidth = 1;
    for (i = 0; i < 3; i++) {
      var rr = HOLE.R * (((t * 0.35 + i / 3) % 1)); ctx.globalAlpha = 0.25 * (1 - rr / HOLE.R);
      ctx.beginPath(); ctx.arc(HOLE.x, HOLE.y, HOLE.R - rr, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // 砖块
    for (i = 0; i < this.bricks.length; i++) {
      var b = this.bricks[i];
      ctx.globalAlpha = 0.45 + 0.55 * (b.hp / b.max);
      ctx.fillStyle = b.col; U.rrect(ctx, b.x, b.y, BW, BH, 5); ctx.fill();
      ctx.globalAlpha = 0.35; ctx.fillStyle = '#fff'; ctx.fillRect(b.x + 4, b.y + 3, BW - 8, 3);
      if (b.max > 1) { ctx.globalAlpha = 0.9; ctx.fillStyle = '#05030f'; for (var q = 0; q < b.hp; q++) ctx.fillRect(b.x + BW / 2 - b.hp * 5 + q * 10 + 1, b.y + BH - 8, 6, 3); }
    }
    ctx.globalAlpha = 1;
    // 激光
    ctx.fillStyle = '#ff2e88'; ctx.shadowColor = '#ff2e88'; ctx.shadowBlur = 10;
    for (i = 0; i < this.bolts.length; i++) ctx.fillRect(this.bolts[i].x - 1.5, this.bolts[i].y, 3, 18);
    ctx.shadowBlur = 0;
    // 护盾
    if (this.shield) { ctx.strokeStyle = '#3dff9a'; ctx.lineWidth = 3; ctx.shadowColor = '#3dff9a'; ctx.shadowBlur = 14; ctx.beginPath(); ctx.moveTo(0, H - 6); ctx.lineTo(W, H - 6); ctx.stroke(); ctx.shadowBlur = 0; }
    // 道具
    for (i = 0; i < this.caps.length; i++) {
      var cp = this.caps[i], pw = POWERS[cp.k];
      ctx.fillStyle = '#0d0820'; ctx.strokeStyle = pw.c; ctx.lineWidth = 2; ctx.shadowColor = pw.c; ctx.shadowBlur = 10;
      U.rrect(ctx, cp.x - 14, cp.y - 10, 28, 20, 8); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
      ctx.fillStyle = pw.c; ctx.font = U.font(14); ctx.textAlign = 'center'; ctx.fillText(cp.k, cp.x, cp.y + 5); ctx.textAlign = 'left';
    }
    // 挡板
    var px = this.px - this.pw / 2;
    ctx.fillStyle = this.laserT > 0 ? '#ff2e88' : '#00f0ff'; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 14;
    U.rrect(ctx, px, PAD_Y, this.pw, PAD_H, 6); ctx.fill(); ctx.shadowBlur = 0;
    if (this.laserT > 0) { ctx.fillStyle = '#fff'; ctx.fillRect(px + 2, PAD_Y - 5, 5, 6); ctx.fillRect(px + this.pw - 7, PAD_Y - 5, 5, 6); }
    // 拖尾与球
    for (i = 0; i < this.trail.length; i++) { ctx.globalAlpha = i / this.trail.length * 0.4; ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(this.trail[i].x, this.trail[i].y, BALL_R * (i / this.trail.length), 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 16;
    for (i = 0; i < this.balls.length; i++) { ctx.beginPath(); ctx.arc(this.balls[i].x, this.balls[i].y, BALL_R, 0, TAU); ctx.fill(); }
    ctx.shadowBlur = 0;
    // 粒子
    for (i = 0; i < this.parts.length; i++) { var p = this.parts[i]; ctx.globalAlpha = Math.min(1, p.life * 2.5); ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, p.s, p.s); }
    ctx.globalAlpha = 1;
    this.drawHole(ctx);
    ctx.restore();
    // 文字
    if (this.balls.length && this.balls[0].stuck) {
      ctx.textAlign = 'center'; ctx.font = U.font(16, '600'); ctx.fillStyle = 'rgba(255,255,255,' + (0.5 + 0.4 * Math.sin(t * 4)) + ')';
      ctx.fillText('点击 / 空格 发射', W / 2, PAD_Y - 26); ctx.textAlign = 'left';
    }
    if (this.banner) {
      ctx.globalAlpha = Math.min(1, this.banner.t * 2); ctx.textAlign = 'center'; ctx.font = U.font(28);
      ctx.fillStyle = '#ffd23f'; ctx.shadowColor = '#ff2e88'; ctx.shadowBlur = 14; ctx.fillText(this.banner.text, W / 2, 255);
      ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.textAlign = 'left';
    }
    var st = [];
    if (this.laserT > 0) st.push('激光 ' + Math.ceil(this.laserT) + 's');
    if (this.wideT > 0) st.push('宽板 ' + Math.ceil(this.wideT) + 's');
    if (this.shield) st.push('护盾');
    if (st.length) { ctx.font = U.font(12, '600'); ctx.fillStyle = '#3dff9a'; ctx.fillText(st.join('  ·  '), 12, H - 12); }
  };

  P.drawHole = function (ctx) {
    var t = this.t, hx = HOLE.x, hy = HOLE.y, i;
    // 引力透镜：放大并扭曲黑洞周围的画面
    var cv = this.h.canvas, d = this.h.dpr, r = HOLE.lens;
    if (this.scratch && cv && cv.width >= (hx + r) * d) {
      var n = Math.ceil(2 * r * d);
      if (this.scratch.width !== n) { this.scratch.width = n; this.scratch.height = n; this.sctx = this.scratch.getContext('2d'); }
      try {
        this.sctx.clearRect(0, 0, n, n);
        this.sctx.drawImage(cv, (hx - r) * d, (hy - r) * d, n, n, 0, 0, n, n);
        ctx.save(); ctx.beginPath(); ctx.arc(hx, hy, r, 0, TAU); ctx.clip();
        var k = 1.5; ctx.drawImage(this.scratch, 0, 0, n, n, hx - r * k, hy - r * k, 2 * r * k, 2 * r * k);
        ctx.restore();
      } catch (e) { /* 部分环境画布不可读，跳过透镜 */ }
    }
    ctx.save(); ctx.translate(hx, hy);
    ctx.strokeStyle = 'rgba(138,92,255,.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    ctx.rotate(t * 1.3);
    for (i = 0; i < 3; i++) {
      ctx.rotate(TAU / 3); ctx.strokeStyle = i % 2 ? '#00f0ff' : '#ff2e88'; ctx.lineWidth = 3; ctx.globalAlpha = 0.8;
      ctx.beginPath(); ctx.ellipse(0, 0, 34, 12, 0, 0, Math.PI * 0.8); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.shadowColor = '#8a5cff'; ctx.shadowBlur = 22;
    ctx.beginPath(); ctx.arc(0, 0, HOLE.r - 2, 0, TAU); ctx.fill();
    ctx.restore();
  };

  P.destroy = function () {};

  A.register({
    id: 'breaker', title: '黑洞引力破壁', en: 'Gravity Breaker', color: '#ff2e88', icon: '🕳️',
    desc: '场中央的黑洞会弯曲小球轨迹，透镜放大一切。打碎砖块，接住道具：多球分裂、激光挡板、能量护盾！',
    controls: [['鼠标 / 触屏拖动', '移动挡板'], ['← → / A D', '键盘移动挡板'], ['点击 / 空格', '发射小球'], ['道具', 'M 多球 · L 激光 · S 护盾 · W 宽板']],
    touch: [{ label: '◀', code: 'ArrowLeft' }, { label: '发射', code: 'Space' }, { label: '▶', code: 'ArrowRight' }],
    create: function (host) { return new Breaker(host); }
  });
})();
