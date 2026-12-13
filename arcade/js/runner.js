/* 《赛博夜猫跑酷 · Cyber Cat Runner》 */
(function () {
  'use strict';
  var A = window.Arcade, U = A.util, TAU = U.TAU;
  var W = 800, H = 480, GROUND = 392, CAT_X = 150;
  var GRAV = 2200, JUMP_V = 780, JUMP2_V = 700, DIVE_V = 1500, SLIDE_T = 0.62;
  var CLEAR_M = 1000; // 通关里程（米），通关后继续无尽模式

  // 昼夜关键帧：[天空顶, 天空底, 太阳/月亮色]
  var SKY = [
    ['#2a0b4d', '#ff4f8b', '#ffd36b'],   // 黎明
    ['#0b3a7a', '#18d6ff', '#fff6a8'],   // 白昼
    ['#3a0b5e', '#ff7a3d', '#ffb36b'],   // 黄昏
    ['#04030f', '#1a0b3d', '#cfe8ff']    // 深夜
  ];

  function Runner(host) {
    this.h = host;
    this.t = 0; this.dist = 0; this.speed = 340;
    this.score = 0; this.fish = 0; this.combo = 0; this.maxCombo = 0; this.comboT = 0;
    this.lives = 3; this.inv = 0; this.shake = 0; this.dead = 0; this.cleared = false;
    this.cat = { y: GROUND, vy: 0, ground: true, jumps: 0, slide: 0, anim: 0, coyote: 0, buf: 0 };
    this.obs = []; this.fishes = []; this.parts = []; this.streaks = [];
    this.gap = 520; this.banner = null; this.lastNight = 0;
    this.layers = [
      { f: 0.08, c: '#150a33', hMin: 120, hMax: 250, list: [], x: 0 },
      { f: 0.2, c: '#1d0d45', hMin: 90, hMax: 200, list: [], x: 0 },
      { f: 0.45, c: '#2a1260', hMin: 60, hMax: 150, list: [], x: 0 }
    ];
    var self = this;
    this.layers.forEach(function (L) { for (var i = 0; i < 12; i++) self._addBuilding(L); });
    this.stars = [];
    for (var i = 0; i < 70; i++) this.stars.push({ x: Math.random() * W, y: Math.random() * 230, s: Math.random() * 1.6 + 0.4, p: Math.random() * 6 });
    this.hudDirty();
  }

  var P = Runner.prototype;

  P._addBuilding = function (L) {
    var last = L.list.length ? L.list[L.list.length - 1] : null;
    var x = last ? last.x + last.w + U.rand(4, 26) : 0;
    var w = U.rand(50, 110), h = U.rand(L.hMin, L.hMax);
    var cols = Math.max(2, Math.floor(w / 14)), rows = Math.max(2, Math.floor(h / 18)), win = [];
    for (var r = 0; r < rows; r++) for (var c = 0; c < cols; c++) if (Math.random() < 0.28) win.push([c, r]);
    L.list.push({ x: x, w: w, h: h, cols: cols, rows: rows, win: win });
  };

  P.hudDirty = function () {
    var mult = this.mult();
    this.h.hud({
      score: Math.floor(this.score),
      combo: this.combo > 0 ? this.combo + ' (x' + mult + ')' : '-',
      life: '♥'.repeat(Math.max(0, this.lives)) + '♡'.repeat(Math.max(0, 3 - this.lives)),
      extra: Math.floor(this.dist / 50) + ' m'
    });
  };
  P.mult = function () { return Math.min(8, 1 + Math.floor(this.combo / 5)); };
  P.meters = function () { return this.dist / 50; };

  /* ---------- 输入 ---------- */
  P.onKey = function (code, down) {
    var c = this.cat;
    if (this.dead) return;
    if (down && (code === 'Space' || code === 'ArrowUp' || code === 'KeyW')) c.buf = 0.12;
    if (!down && (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') && c.vy < -260) c.vy *= 0.55; // 可变跳高
    if (down && (code === 'ArrowDown' || code === 'KeyS')) {
      if (!c.ground) { c.vy = Math.max(c.vy, DIVE_V); c.dive = true; this.h.sfx('slide'); }
      else this.startSlide();
    }
  };
  P.onPointer = function (type, x, y) {
    // 触屏：点画面上半部跳，下半部滑
    if (type !== 'down') return;
    if (y < H * 0.58) this.onKey('Space', true); else this.onKey('ArrowDown', true);
  };
  P.startSlide = function () {
    var c = this.cat;
    if (c.slide <= 0) { c.slide = SLIDE_T; this.h.sfx('slide'); }
  };

  /* ---------- 生成器 ---------- */
  P._box = function (x, w, h) { this.obs.push({ t: 'box', x: x, w: w, h: h }); };
  P._drone = function (x) { this.obs.push({ t: 'drone', x: x, w: 64, h: 28, y: GROUND - 54, ph: Math.random() * 6 }); };
  P._laser = function (x, w) { this.obs.push({ t: 'laser', x: x, w: w, h: 16, ph: Math.random() * 2 }); };
  P._tower = function (x) { this.obs.push({ t: 'tower', x: x, w: 34, h: 168 }); };
  P._fishLine = function (x, y, n, gap) { for (var i = 0; i < n; i++) this.fishes.push({ x: x + i * (gap || 34), y: y, p: i }); };
  P._fishArc = function (x, w, peak) { // 沿跳跃抛物线摆放
    var n = Math.max(5, Math.round(w / 38));
    for (var i = 0; i < n; i++) {
      var u = i / (n - 1);
      this.fishes.push({ x: x + u * w, y: GROUND - 26 - peak * 4 * u * (1 - u), p: i });
    }
  };

  P.spawn = function () {
    var m = this.meters(), x = W + 60, sp = this.speed, pool = [0, 0, 1, 6];
    if (m > 40) pool.push(2, 2);
    if (m > 120) pool.push(3);
    if (m > 220) pool.push(4);
    if (m > 320) pool.push(5, 5);
    var k = U.choice(pool), width = 120;
    switch (k) {
      case 0: var bw = U.rand(38, 62), bh = U.rand(38, 70); this._box(x, bw, bh); this._fishArc(x - 40, bw + 80, bh + 55); width = bw + 80; break;
      case 1: this._box(x, 44, 44); this._box(x + 96, 44, 56); this._fishArc(x - 30, 200, 120); width = 200; break;
      case 2: this._drone(x); this._fishLine(x + 4, GROUND - 14, 4, 34); width = 140; break;
      case 3: var lw = U.rand(120, 170); this._laser(x, lw); this._fishArc(x - 20, lw + 40, 70); width = lw + 40; break;
      case 4: this._tower(x); this._fishArc(x - 60, 160, 200); width = 140; break;
      case 5: this._box(x, 46, 50); this._drone(x + sp * 0.95); this._fishLine(x + sp * 0.95 + 4, GROUND - 14, 4, 34); width = sp * 0.95 + 120; break;
      default: this._fishLine(x, GROUND - 30, 6, 36); if (Math.random() < 0.5) this._fishLine(x, GROUND - 100, 5, 36); width = 220; break;
    }
    this.gap = width + sp * U.rand(0.8, 1.3);
  };

  /* ---------- 更新 ---------- */
  P.update = function (dt) {
    var c = this.cat, h = this.h;
    this.t += dt;
    if (this.dead) {
      this.dead += dt;
      this._updateParts(dt);
      c.vy += GRAV * dt; c.y = Math.min(GROUND, c.y + c.vy * dt);
      if (this.dead > 1.1 && !this.over) { this.over = true; h.over({ score: Math.floor(this.score), combo: this.maxCombo, extra: Math.floor(this.meters()) + ' m' }); }
      return;
    }
    // 速度：随里程平滑递增
    this.speed = 340 + 440 * (1 - Math.exp(-this.dist / 40000));
    var step = this.speed * dt;
    this.dist += step;
    var mult = this.mult();
    this.score += step / 50 * mult;
    if (this.inv > 0) this.inv -= dt;
    if (this.shake > 0) this.shake -= dt;
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }

    // 通关 / 夜晚提示
    var m = this.meters();
    if (!this.cleared && m >= CLEAR_M) {
      this.cleared = true;
      this.banner = { text: '★ 霓虹之城通关！无尽模式继续 ★', t: 3 };
      h.clear({ score: Math.floor(this.score), combo: this.maxCombo });
    }
    var night = Math.floor(m / 500) + 1;
    if (night !== this.lastNight) {
      if (this.lastNight) this.banner = { text: '第 ' + night + ' 夜 · 速度 ' + Math.round(this.speed) + ' km/h', t: 2.2 };
      this.lastNight = night;
    }
    if (this.banner) { this.banner.t -= dt; if (this.banner.t <= 0) this.banner = null; }

    // 猫物理
    c.anim += dt * (8 + this.speed / 60);
    if (c.slide > 0) c.slide -= dt;
    if (c.ground) c.coyote = 0.09; else c.coyote -= dt;
    if (c.buf > 0) {
      c.buf -= dt;
      if (c.coyote > 0 && c.jumps === 0) { this._jump(JUMP_V, 'jump'); c.jumps = 1; c.buf = 0; c.slide = 0; }
      else if (!c.ground && c.jumps === 1) { this._jump(JUMP2_V, 'jump2'); c.jumps = 2; c.buf = 0; this._burst(CAT_X, c.y - 10, '#00f0ff', 10); }
    }
    if (this.h.keys.has('ArrowDown') || this.h.keys.has('KeyS')) { if (c.ground && c.slide <= 0.05) { c.slide = 0.18; } }
    c.vy += GRAV * dt;
    c.y += c.vy * dt;
    if (c.y >= GROUND) {
      if (!c.ground) {
        this._burst(CAT_X, GROUND, '#ff2e88', c.dive ? 16 : 6);
        if (c.dive) { c.slide = SLIDE_T; this.shake = 0.12; h.sfx('bounce'); }
      }
      c.y = GROUND; c.vy = 0; c.ground = true; c.jumps = 0; c.dive = false;
    } else c.ground = false;
    if (c.ground && Math.random() < 0.5) this.parts.push({ x: CAT_X - 18, y: GROUND - 2, vx: -this.speed * 0.4, vy: U.rand(-50, -10), life: 0.35, c: c.slide > 0 ? '#ffd23f' : '#6a4cff', s: 2.5 });

    // 生成
    this.gap -= step;
    if (this.gap <= 0) this.spawn();

    // 障碍与鱼罐头
    var box = this._catBox(), self = this, i;
    for (i = this.obs.length - 1; i >= 0; i--) {
      var o = this.obs[i];
      o.x -= step + (o.t === 'drone' ? 90 * dt : 0);
      if (o.x + o.w < -40) { this.obs.splice(i, 1); continue; }
      if (this.inv > 0) continue;
      var r = this._obsRect(o);
      if (!r) continue;
      if (box.x < r.x + r.w && box.x + box.w > r.x && box.y < r.y + r.h && box.y + box.h > r.y) { this._hit(); break; }
    }
    for (i = this.fishes.length - 1; i >= 0; i--) {
      var f = this.fishes[i];
      f.x -= step;
      if (f.x < -30) { this.fishes.splice(i, 1); continue; }
      if (f.x > box.x - 10 && f.x < box.x + box.w + 10 && f.y > box.y - 10 && f.y < box.y + box.h + 10) {
        this.fishes.splice(i, 1);
        this.combo++; this.maxCombo = Math.max(this.maxCombo, this.combo); this.comboT = 3; this.fish++;
        this.score += 10 * this.mult();
        h.sfx('coin', this.combo);
        this._burst(f.x, f.y, '#ffd23f', 6);
        if (this.combo > 0 && this.combo % 5 === 0) this.banner = { text: '连击 ×' + this.mult() + ' !', t: 1 };
      }
    }
    for (i = 0; i < this.layers.length; i++) {
      var L = this.layers[i]; L.x -= step * L.f;
      var first = L.list[0];
      if (first && first.x + first.w + L.x < -20) { var shift = first.w + 0; L.list.shift(); }
      var lastB = L.list[L.list.length - 1];
      while (lastB.x + lastB.w + L.x < W + 60) { self._addBuilding(L); lastB = L.list[L.list.length - 1]; }
    }
    if (this.speed > 480 && Math.random() < dt * 14) this.streaks.push({ x: W + 10, y: U.rand(40, GROUND - 30), l: U.rand(40, 120), v: U.rand(900, 1400) });
    for (i = this.streaks.length - 1; i >= 0; i--) { var s = this.streaks[i]; s.x -= s.v * dt; if (s.x + s.l < 0) this.streaks.splice(i, 1); }
    this._updateParts(dt);
    this.hudDirty();
  };

  P._jump = function (v, sfx) { this.cat.vy = -v; this.cat.ground = false; this.h.sfx(sfx); this._burst(CAT_X, this.cat.y, '#00f0ff', 6); };
  P._catBox = function () {
    var c = this.cat, hh = c.slide > 0 ? 26 : 50;
    return { x: CAT_X - 16, y: c.y - hh, w: 34, h: hh };
  };
  P._obsRect = function (o) {
    switch (o.t) {
      case 'box': case 'tower': return { x: o.x + 3, y: GROUND - o.h + 3, w: o.w - 6, h: o.h - 3 };
      case 'drone': var by = o.y + Math.sin(this.t * 3 + o.ph) * 6; return { x: o.x + 6, y: by - 12, w: o.w - 12, h: 24 };
      case 'laser': return this._laserOn(o) ? { x: o.x, y: GROUND - o.h, w: o.w, h: o.h } : null;
    }
  };
  P._laserOn = function (o) { return ((this.t + o.ph) % 1.4) < 0.85; };

  P._hit = function () {
    this.lives--; this.combo = 0; this.comboT = 0; this.inv = 1.6; this.shake = 0.35;
    this.h.sfx('hit'); this._burst(CAT_X, this.cat.y - 25, '#ff2e88', 22);
    if (this.lives <= 0) { this.dead = 0.001; this.cat.vy = -520; this.h.sfx('die'); }
    else { this.cat.vy = -380; this.cat.ground = false; this.cat.jumps = 1; }
    this.hudDirty();
  };

  P._burst = function (x, y, c, n) {
    for (var i = 0; i < n && this.parts.length < 260; i++) {
      var a = Math.random() * TAU, v = U.rand(60, 260);
      this.parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: U.rand(0.25, 0.6), c: c, s: U.rand(2, 4) });
    }
  };
  P._updateParts = function (dt) {
    for (var i = this.parts.length - 1; i >= 0; i--) {
      var p = this.parts[i]; p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 500 * dt;
    }
  };

  /* ---------- 绘制 ---------- */
  P._sky = function () {
    var m = this.meters(), ph = ((m + 120) % 500) / 500 * 4, i = Math.floor(ph) % 4, f = ph - Math.floor(ph);
    var a = SKY[i], b = SKY[(i + 1) % 4];
    return { top: U.mix(a[0], b[0], f), bot: U.mix(a[1], b[1], f), orb: U.mix(a[2], b[2], f), night: (i === 3 ? 1 - f * 0.4 : i === 2 ? f : i === 0 ? 0.6 - f * 0.6 : 0), ph: ph };
  };

  P.draw = function (ctx) {
    var sky = this._sky(), t = this.t, i, j;
    ctx.save();
    if (this.shake > 0) ctx.translate(U.rand(-5, 5) * this.shake * 3, U.rand(-5, 5) * this.shake * 3);
    var g = ctx.createLinearGradient(0, 0, 0, GROUND);
    g.addColorStop(0, sky.top); g.addColorStop(1, sky.bot);
    ctx.fillStyle = g; ctx.fillRect(-10, -10, W + 20, H + 20);
    // 星星
    if (sky.night > 0.05) {
      ctx.fillStyle = '#fff';
      for (i = 0; i < this.stars.length; i++) {
        var s = this.stars[i];
        ctx.globalAlpha = sky.night * (0.45 + 0.55 * Math.sin(t * 2 + s.p));
        ctx.fillRect(s.x, s.y, s.s, s.s);
      }
      ctx.globalAlpha = 1;
    }
    // 日/月
    var oy = 110 + Math.sin(sky.ph * 0.5) * 20;
    ctx.fillStyle = sky.orb; ctx.shadowColor = sky.orb; ctx.shadowBlur = 40;
    ctx.beginPath(); ctx.arc(620, oy, 34, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
    // 天际线
    for (j = 0; j < this.layers.length; j++) {
      var L = this.layers[j];
      ctx.fillStyle = L.c;
      for (i = 0; i < L.list.length; i++) {
        var b = L.list[i], bx = b.x + L.x;
        if (bx > W || bx + b.w < 0) continue;
        ctx.fillRect(bx, GROUND - b.h, b.w, b.h);
        ctx.fillStyle = j === 2 ? '#ffd23f' : j === 1 ? '#ff2e88' : '#6a4cff';
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        var cw = b.w / b.cols, rh = b.h / b.rows;
        for (var k = 0; k < b.win.length; k++) ctx.rect(bx + b.win[k][0] * cw + 3, GROUND - b.h + b.win[k][1] * rh + 4, Math.max(2, cw - 7), Math.max(3, rh - 9));
        ctx.fill(); ctx.globalAlpha = 1; ctx.fillStyle = L.c;
      }
    }
    // 速度线
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.5; ctx.beginPath();
    for (i = 0; i < this.streaks.length; i++) { var st = this.streaks[i]; ctx.moveTo(st.x, st.y); ctx.lineTo(st.x + st.l, st.y); }
    ctx.stroke();
    // 地面
    ctx.fillStyle = '#0a0620'; ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.strokeStyle = 'rgba(255,46,136,.5)'; ctx.lineWidth = 1; ctx.beginPath();
    var off = (this.dist * 0.9) % 64;
    for (i = -1; i < 16; i++) { var x0 = i * 64 - off; ctx.moveTo(x0, GROUND); ctx.lineTo(x0 + (x0 - 400) * 0.7, H); }
    for (i = 1; i < 4; i++) { var yy = GROUND + i * i * 6; ctx.moveTo(0, yy); ctx.lineTo(W, yy); }
    ctx.stroke();
    ctx.strokeStyle = '#00f0ff'; ctx.lineWidth = 3; ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.moveTo(0, GROUND); ctx.lineTo(W, GROUND); ctx.stroke(); ctx.shadowBlur = 0;

    // 鱼罐头
    for (i = 0; i < this.fishes.length; i++) this._drawFish(ctx, this.fishes[i]);
    // 障碍
    for (i = 0; i < this.obs.length; i++) this._drawObs(ctx, this.obs[i]);
    // 猫（受伤闪烁）
    if (!(this.inv > 0 && Math.floor(t * 18) % 2 === 0)) this._drawCat(ctx);
    // 粒子
    for (i = 0; i < this.parts.length; i++) {
      var p = this.parts[i];
      ctx.globalAlpha = Math.min(1, p.life * 3); ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, p.s, p.s);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    // 提示条
    if (this.banner) {
      var a = Math.min(1, this.banner.t * 2);
      ctx.globalAlpha = a; ctx.textAlign = 'center';
      ctx.font = U.font(30); ctx.fillStyle = '#ffd23f'; ctx.shadowColor = '#ff2e88'; ctx.shadowBlur = 16;
      ctx.fillText(this.banner.text, W / 2, 120); ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.textAlign = 'left';
    }
    // 速度表
    ctx.font = U.font(12, '600'); ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.fillText('SPEED ' + Math.round(this.speed / 3.4) + '%', 14, H - 12);
  };

  P._drawFish = function (ctx, f) {
    var bob = Math.sin(this.t * 6 + f.p) * 2.5;
    ctx.save(); ctx.translate(f.x, f.y + bob);
    ctx.fillStyle = '#ffd23f'; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.ellipse(0, 0, 11, 7, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(17, -6); ctx.lineTo(17, 6); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0; ctx.fillStyle = '#1a0b3d'; ctx.fillRect(-7, -1, 2, 2);
    ctx.restore();
  };

  P._drawObs = function (ctx, o) {
    var t = this.t;
    ctx.save();
    ctx.lineWidth = 2.5;
    if (o.t === 'box' || o.t === 'tower') {
      var col = o.t === 'tower' ? '#ffd23f' : '#ff2e88', y = GROUND - o.h;
      ctx.fillStyle = '#16072e'; ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 12;
      ctx.fillRect(o.x, y, o.w, o.h); ctx.strokeRect(o.x, y, o.w, o.h);
      ctx.shadowBlur = 0; ctx.globalAlpha = 0.5; ctx.beginPath();
      for (var k = 14; k < o.h; k += 14) { ctx.moveTo(o.x, y + k); ctx.lineTo(o.x + o.w, y + k - 10); }
      ctx.stroke();
      if (o.t === 'tower') { ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.fillRect(o.x - 4, y - 6, o.w + 8, 6); }
    } else if (o.t === 'drone') {
      var by = o.y + Math.sin(t * 3 + o.ph) * 6;
      ctx.translate(o.x + o.w / 2, by);
      ctx.fillStyle = '#1b0f3a'; ctx.strokeStyle = '#ff3b3b'; ctx.shadowColor = '#ff3b3b'; ctx.shadowBlur = 12;
      U.rrect(ctx, -26, -9, 52, 18, 8); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0; ctx.fillStyle = Math.floor(t * 8) % 2 ? '#ff3b3b' : '#ffd23f'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#8fd'; ctx.lineWidth = 3;
      var sp = Math.sin(t * 40) * 14;
      ctx.beginPath(); ctx.moveTo(-32 + sp * 0.2, -12); ctx.lineTo(-8 + sp * 0.3, -12); ctx.moveTo(8 - sp * 0.3, -12); ctx.lineTo(32 - sp * 0.2, -12); ctx.stroke();
    } else if (o.t === 'laser') {
      var on = this._laserOn(o);
      ctx.fillStyle = '#16072e'; ctx.strokeStyle = '#ff3b3b';
      ctx.fillRect(o.x - 8, GROUND - 40, 10, 40); ctx.fillRect(o.x + o.w - 2, GROUND - 40, 10, 40);
      ctx.strokeRect(o.x - 8, GROUND - 40, 10, 40); ctx.strokeRect(o.x + o.w - 2, GROUND - 40, 10, 40);
      if (on) {
        ctx.fillStyle = '#ff3b3b'; ctx.shadowColor = '#ff3b3b'; ctx.shadowBlur = 18;
        ctx.fillRect(o.x, GROUND - 16, o.w, 16);
        ctx.fillStyle = '#fff'; ctx.fillRect(o.x, GROUND - 11, o.w, 4);
      } else {
        ctx.globalAlpha = 0.35 + 0.3 * Math.sin(t * 20); ctx.fillStyle = '#ff3b3b';
        ctx.fillRect(o.x, GROUND - 3, o.w, 3);
      }
    }
    ctx.restore();
  };

  P._drawCat = function (ctx) {
    var c = this.cat, a = c.anim, sliding = c.slide > 0, air = !c.ground;
    ctx.save();
    ctx.translate(CAT_X, c.y);
    if (air) ctx.rotate(U.clamp(c.vy / 2600, -0.3, 0.45));
    if (this.dead) ctx.rotate(this.dead * 6);
    if (sliding) ctx.scale(1.25, 0.55);
    ctx.lineWidth = 2; ctx.strokeStyle = '#00f0ff'; ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 10;
    ctx.fillStyle = '#120a28';
    // 尾巴
    ctx.beginPath(); ctx.moveTo(-17, -30);
    ctx.quadraticCurveTo(-34, -34 + Math.sin(a * 0.9) * 8, -32, -52 + Math.sin(a) * 6); ctx.stroke();
    // 腿
    ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath();
    var legs = [-12, -4, 8, 15];
    for (var i = 0; i < 4; i++) {
      var ph = i % 2 ? Math.PI : 0, fx, fy;
      if (air) { fx = (i < 2 ? -6 : 8) + legs[i] * 0.2; fy = -12; }
      else { fx = legs[i] + Math.sin(a + ph) * 9; fy = -3 - Math.max(0, Math.cos(a + ph)) * 7; }
      ctx.moveTo(legs[i], -20); ctx.lineTo(fx, fy);
    }
    ctx.stroke(); ctx.lineWidth = 2;
    // 身体与头
    ctx.beginPath(); ctx.ellipse(0, -30, 20, 13, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(19, -40, 11, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(11, -48); ctx.lineTo(14, -58); ctx.lineTo(20, -50); ctx.moveTo(19, -50); ctx.lineTo(25, -58); ctx.lineTo(28, -47); ctx.stroke();
    // 赛博护目镜
    ctx.shadowBlur = 12; ctx.fillStyle = '#ff2e88'; ctx.shadowColor = '#ff2e88';
    ctx.fillRect(15, -45, 17, 6);
    ctx.restore();
  };

  P.destroy = function () {};

  A.register({
    id: 'runner', title: '赛博夜猫跑酷', en: 'Cyber Cat Runner', color: '#00f0ff', icon: '🐈',
    desc: '霓虹天际线无尽狂奔！收集能量鱼罐头叠连击倍率，躲避无人机、激光与高压电塔，越跑越快，昼夜交替。',
    controls: [['↑ / 空格 / 点击上半屏', '跳跃（空中可再跳一次）'], ['↓ / S / 点击下半屏', '地面滑铲 · 空中速降'], ['松开跳跃键', '短按小跳 / 长按大跳'], ['目标', '跑满 1000 米通关，之后无尽冲分']],
    touch: [{ label: '滑铲', code: 'ArrowDown' }, { label: '跳跃', code: 'Space' }],
    create: function (host) { return new Runner(host); }
  });
})();
