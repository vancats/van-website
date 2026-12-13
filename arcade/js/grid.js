/* 《量子矩阵破译 · Quantum Grid》—— 2048 × 黑客连击挑战 */
(function () {
  'use strict';
  var A = window.Arcade, U = A.util;
  var W = 800, H = 480, N = 4, CELL = 88, GAP = 10, BX = 60, BY = 62, ANIM = 0.11;
  var PALETTE = {
    2: ['#0c2f3d', '#7fe9ff'], 4: ['#0d4558', '#9ff0ff'], 8: ['#0e6470', '#c8fffb'], 16: ['#11805f', '#d8ffe9'],
    32: ['#1d9b49', '#eaffd8'], 64: ['#56b02a', '#fbffd0'], 128: ['#a5b81c', '#222'], 256: ['#d8a915', '#1a1200'],
    512: ['#f2800f', '#1a0a00'], 1024: ['#ff4f2b', '#fff'], 2048: ['#ff2e88', '#fff'], 4096: ['#a55cff', '#fff']
  };
  var DIRS = { ArrowLeft: 0, KeyA: 0, ArrowUp: 1, KeyW: 1, ArrowRight: 2, KeyD: 2, ArrowDown: 3, KeyS: 3 };

  function Grid(host, opts) {
    this.h = host;
    this.mode = (opts && opts.mode) || 'classic';
    this.hack = this.mode === 'hack';
    this.target = this.hack ? 512 : 2048;
    this.t = 0; this.score = 0; this.combo = 0; this.maxCombo = 0; this.comboT = 0; this.win = false;
    this.window = this.hack ? 2.2 : 2.8;
    this.time = 60; this.maxTime = 90;
    this.cells = []; this.ghosts = []; this.animT = 1; this.moves = 0; this.banner = null; this.best = 0;
    this.id = 1; this.sx = null;
    for (var r = 0; r < N; r++) { this.cells.push([]); for (var c = 0; c < N; c++) this.cells[r].push(null); }
    this.rain = [];
    for (var i = 0; i < 26; i++) this.rain.push({ x: Math.random() * W, y: Math.random() * H, v: 30 + Math.random() * 90, ch: Math.random() });
    this.spawn(); this.spawn();
    this.hudDirty();
  }
  var P = Grid.prototype;

  P.mult = function () { return this.combo > 0 ? Math.min(4, 1 + (this.combo - 1) * 0.25) : 1; };
  P.hudDirty = function () {
    this.h.hud({
      score: this.score,
      combo: this.combo > 0 ? this.combo + ' (x' + this.mult().toFixed(2).replace(/\.?0+$/, '') + ')' : '-',
      life: this.hack ? '⏱ ' + Math.max(0, this.time).toFixed(1) + 's' : '经典',
      extra: '最大 ' + this.best
    });
  };

  P.spawn = function () {
    var e = [];
    for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) if (!this.cells[r][c]) e.push([r, c]);
    if (!e.length) return;
    var p = U.choice(e);
    this.cells[p[0]][p[1]] = { id: this.id++, v: Math.random() < 0.9 ? 2 : 4, r: p[0], c: p[1], fr: p[0], fc: p[1], born: this.t + (this.animT < 1 ? ANIM : 0), pop: 0 };
  };

  /* ---------- 输入 ---------- */
  P.onKey = function (code, down) { if (down && code in DIRS) this.move(DIRS[code]); };
  P.onPointer = function (type, x, y) {
    if (type === 'down') this.sx = [x, y];
    else if (type === 'move' && this.sx) {
      var dx = x - this.sx[0], dy = y - this.sx[1];
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 26) {
        this.move(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 0 : 2) : (dy < 0 ? 1 : 3));
        this.sx = null;
      }
    } else if (type === 'up') this.sx = null;
  };

  P.snap = function () {
    this.animT = 1; this.ghosts = [];
    for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) { var q = this.cells[r][c]; if (q) { q.fr = q.r; q.fc = q.c; } }
  };

  P.move = function (dir) {
    if (this.over) return;
    this.snap();
    var moved = false, merges = [], gained = 0, mergeVals = 0, r, c, i;
    for (var line = 0; line < N; line++) {
      var tiles = [];
      for (i = 0; i < N; i++) {
        // 沿移动方向从“前端”开始遍历
        if (dir === 0) { r = line; c = i; } else if (dir === 2) { r = line; c = N - 1 - i; }
        else if (dir === 1) { r = i; c = line; } else { r = N - 1 - i; c = line; }
        if (this.cells[r][c]) tiles.push(this.cells[r][c]);
      }
      var out = [], k;
      for (k = 0; k < tiles.length; k++) {
        var a = tiles[k], b = tiles[k + 1];
        if (b && a.v === b.v) { out.push({ a: a, b: b }); k++; } else out.push({ a: a });
      }
      for (i = 0; i < N; i++) {
        if (dir === 0) { r = line; c = i; } else if (dir === 2) { r = line; c = N - 1 - i; }
        else if (dir === 1) { r = i; c = line; } else { r = N - 1 - i; c = line; }
        this.cells[r][c] = null;
      }
      for (i = 0; i < out.length; i++) {
        if (dir === 0) { r = line; c = i; } else if (dir === 2) { r = line; c = N - 1 - i; }
        else if (dir === 1) { r = i; c = line; } else { r = N - 1 - i; c = line; }
        var it = out[i], t = it.a;
        if (t.r !== r || t.c !== c) moved = true;
        t.r = r; t.c = c; this.cells[r][c] = t;
        if (it.b) {
          moved = true;
          var g = it.b; g.r = r; g.c = c; this.ghosts.push(g);
          t.v *= 2; t.pop = this.t + ANIM; merges.push(t.v); mergeVals += t.v;
        }
      }
    }
    if (!moved) { this.h.sfx('bump'); return; }
    this.moves++;
    if (merges.length) {
      this.combo = this.comboT > 0 ? this.combo + 1 : 1;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.comboT = this.window;
      gained = Math.round(mergeVals * this.mult());
      this.score += gained;
      if (this.hack) this.time = Math.min(this.maxTime, this.time + 1.4 + Math.min(this.combo, 8) * 0.35);
      this.h.sfx('merge', this.combo);
      for (i = 0; i < merges.length; i++) {
        this.best = Math.max(this.best, merges[i]);
        if (merges[i] >= this.target && !this.win) {
          this.win = true; this.h.sfx('clear');
          this.banner = { text: '★ 破译成功 ' + merges[i] + '！继续挑战 ★', t: 2.6 };
          this.h.clear({ score: this.score, combo: this.maxCombo });
        }
      }
      if (this.combo >= 3) this.banner = this.banner || { text: '连击 ×' + this.combo + '  倍率 x' + this.mult(), t: 0.9 };
    } else this.h.sfx('move');
    this.animT = 0;
    this.spawn();
    this.hudDirty();
    if (!this.canMove()) this.finish('无路可走');
  };

  P.canMove = function () {
    for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) {
      var q = this.cells[r][c];
      if (!q) return true;
      if (c < N - 1 && this.cells[r][c + 1] && this.cells[r][c + 1].v === q.v) return true;
      if (r < N - 1 && this.cells[r + 1][c] && this.cells[r + 1][c].v === q.v) return true;
    }
    return false;
  };

  P.finish = function (why) {
    if (this.over) return;
    this.over = true;
    var self = this;
    setTimeout(function () { if (!self.gone) self.h.over({ score: self.score, combo: self.maxCombo, extra: why + ' · 最大 ' + self.best }); }, 450);
  };

  P.update = function (dt) {
    this.t += dt;
    if (this.animT < 1) { this.animT = Math.min(1, this.animT + dt / ANIM); if (this.animT >= 1) this.snap(); }
    if (this.banner) { this.banner.t -= dt; if (this.banner.t <= 0) this.banner = null; }
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) { this.combo = 0; this.hudDirty(); } }
    if (this.hack && !this.over) {
      var prev = Math.ceil(this.time);
      this.time -= dt;
      if (this.time < 10 && Math.ceil(this.time) !== prev && this.time > 0) this.h.sfx('tick');
      if (this.time <= 0) { this.time = 0; this.finish('倒计时归零'); }
      this.hudDirty();
    }
    for (var i = 0; i < this.rain.length; i++) { var d = this.rain[i]; d.y += d.v * dt; if (d.y > H) { d.y = -10; d.x = Math.random() * W; } }
  };

  /* ---------- 绘制 ---------- */
  P.pos = function (r, c) { return [BX + GAP + c * (CELL + GAP), BY + GAP + r * (CELL + GAP)]; };

  P.draw = function (ctx) {
    var t = this.t, i, r, c;
    ctx.fillStyle = '#020a08'; ctx.fillRect(0, 0, W, H);
    // 矩阵数字雨
    ctx.font = U.font(14, '600'); ctx.fillStyle = '#0f8a52';
    for (i = 0; i < this.rain.length; i++) { var d = this.rain[i]; ctx.globalAlpha = 0.25; ctx.fillText(((d.ch * 977 + Math.floor(t * 3)) % 2 < 1 ? '0' : '1') + (d.ch > 0.5 ? 'x' : ''), d.x, d.y); }
    ctx.globalAlpha = 1;
    // 棋盘
    var bs = N * CELL + (N + 1) * GAP;
    ctx.fillStyle = '#04140f'; ctx.strokeStyle = '#13ff9a'; ctx.lineWidth = 2; ctx.shadowColor = '#13ff9a'; ctx.shadowBlur = 14;
    U.rrect(ctx, BX, BY, bs, bs, 12); ctx.fill(); ctx.stroke(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#0a2a20';
    for (r = 0; r < N; r++) for (c = 0; c < N; c++) { var p = this.pos(r, c); U.rrect(ctx, p[0], p[1], CELL, CELL, 8); ctx.fill(); }
    var e = U.easeOut(this.animT);
    for (i = 0; i < this.ghosts.length; i++) this.drawTile(ctx, this.ghosts[i], e, true);
    for (r = 0; r < N; r++) for (c = 0; c < N; c++) if (this.cells[r][c]) this.drawTile(ctx, this.cells[r][c], e, false);
    this.drawPanel(ctx);
    if (this.banner) {
      ctx.globalAlpha = Math.min(1, this.banner.t * 2); ctx.textAlign = 'center'; ctx.font = U.font(26);
      ctx.fillStyle = '#ffd23f'; ctx.shadowColor = '#ff2e88'; ctx.shadowBlur = 14;
      ctx.fillText(this.banner.text, BX + bs / 2, BY + bs / 2); ctx.shadowBlur = 0; ctx.globalAlpha = 1; ctx.textAlign = 'left';
    }
  };

  P.drawTile = function (ctx, q, e, ghost) {
    var from = this.pos(q.fr, q.fc), to = this.pos(q.r, q.c);
    var x = U.lerp(from[0], to[0], e), y = U.lerp(from[1], to[1], e), s = 1;
    if (!ghost) {
      if (q.born > this.t) return;
      var age = this.t - q.born; if (age < 0.16) s = 0.3 + 0.7 * U.easeOut(age / 0.16);
      var pa = this.t - q.pop; if (q.pop && pa > 0 && pa < 0.2) s = 1 + 0.18 * Math.sin(pa / 0.2 * Math.PI);
    } else ctx.globalAlpha = 1 - e * 0.5;
    var col = PALETTE[Math.min(q.v, 4096)] || PALETTE[4096];
    ctx.save(); ctx.translate(x + CELL / 2, y + CELL / 2); ctx.scale(s, s);
    ctx.fillStyle = col[0]; ctx.shadowColor = col[0]; ctx.shadowBlur = q.v >= 128 ? 20 : 8;
    U.rrect(ctx, -CELL / 2, -CELL / 2, CELL, CELL, 8); ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = col[1]; ctx.textAlign = 'center';
    ctx.font = U.font(q.v >= 1000 ? 28 : q.v >= 100 ? 34 : 42);
    ctx.fillText(q.v, 0, q.v >= 1000 ? 10 : q.v >= 100 ? 12 : 15);
    ctx.font = U.font(10, '600'); ctx.globalAlpha *= 0.6; ctx.textAlign = 'left';
    ctx.fillText('0x' + q.v.toString(16).toUpperCase(), -CELL / 2 + 8, -CELL / 2 + 16);
    ctx.restore(); ctx.globalAlpha = 1;
  };

  P.drawPanel = function (ctx) {
    var x = 540, y = 74, w = 220;
    ctx.textAlign = 'left';
    ctx.font = U.font(22); ctx.fillStyle = '#13ff9a'; ctx.shadowColor = '#13ff9a'; ctx.shadowBlur = 10;
    ctx.fillText('QUANTUM GRID', x, y + 8); ctx.shadowBlur = 0;
    ctx.font = U.font(13, '600'); ctx.fillStyle = '#7fe9ff';
    ctx.fillText(this.hack ? '// 破译挑战模式' : '// 经典矩阵模式', x, y + 32);
    ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fillText('目标：合成 ' + this.target + (this.win ? '  ✔' : ''), x, y + 54);
    // 连击窗口
    this.bar(ctx, x, y + 104, w, '连击窗口', this.comboT / this.window, '#ffd23f', this.combo > 0 ? '×' + this.combo : '');
    if (this.hack) {
      var low = this.time < 10;
      this.bar(ctx, x, y + 164, w, '破译倒计时', this.time / this.maxTime, low ? '#ff3b3b' : '#13ff9a', this.time.toFixed(1) + 's');
    } else {
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.fillText('无倒计时 · 追求高连击倍率', x, y + 164);
    }
    ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.font = U.font(12, '500');
    var lines = ['方向键 / WASD 滑动数据块', '触屏：在屏幕上滑动', '倍率：连击窗口内连续合成', '相同数字相撞即合并'];
    for (var i = 0; i < lines.length; i++) ctx.fillText(lines[i], x, y + 240 + i * 22);
  };

  P.bar = function (ctx, x, y, w, label, f, col, txt) {
    f = U.clamp(f, 0, 1);
    ctx.font = U.font(12, '600'); ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.fillText(label, x, y - 8);
    ctx.textAlign = 'right'; ctx.fillStyle = col; ctx.fillText(txt, x + w, y - 8); ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,.1)'; U.rrect(ctx, x, y, w, 12, 6); ctx.fill();
    if (f > 0.01) { ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8; U.rrect(ctx, x, y, w * f, 12, 6); ctx.fill(); ctx.shadowBlur = 0; }
  };

  P.destroy = function () { this.gone = true; };

  A.register({
    id: 'grid', title: '量子矩阵破译', en: 'Quantum Grid', color: '#13ff9a', icon: '🧩',
    desc: '赛博黑客风 2048：滑动合成能量块。在连击窗口内连续合成可叠加分数倍率；破译挑战模式带倒计时，合成可续时间！',
    controls: [['方向键 / WASD', '滑动全部数据块'], ['触屏滑动', '朝滑动方向合并'], ['经典模式', '合成 2048 通关，无时限'], ['破译模式', '60 秒倒计时，合成续时，合成 512 通关']],
    modes: [{ id: 'classic', label: '经典矩阵' }, { id: 'hack', label: '破译挑战 ⏱' }],
    touch: [],
    create: function (host, opts) { return new Grid(host, opts); }
  });
})();
