/* 喵星街机厅 · 应用外壳：主循环 / 输入 / 覆盖层 / 高分榜 / 统计 / 战绩卡片 */
(function () {
  'use strict';
  var A = window.Arcade, U = A.util, S = A.store, snd = A.sound;
  var $ = function (id) { return document.getElementById(id); };
  var LW = 800, LH = 480;
  var canvas = $('game'), ctx = canvas.getContext('2d'), screen = $('screen'), overlay = $('overlay');
  var dpr = 1;
  var cur = null; // { def, inst, host, state, mode, playMs, shot, startedAt }
  var boardGame = A.order[0];

  /* ---------- 画布 ---------- */
  function fit() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(LW * dpr); canvas.height = Math.round(LH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (cur && cur.host) cur.host.dpr = dpr;
  }
  window.addEventListener('resize', fit);

  /* ---------- 主站 / 草坪保卫战链接（本地与线上自适应） ---------- */
  var local = A.isLocalHost();
  var home = local ? '/' : 'https://vancats.me';
  var inFrame = window.top !== window;
  ['homeBadge', 'footHome'].forEach(function (id) {
    var a = $(id); a.href = home; if (inFrame) a.target = '_top';
  });
  $('lawnLink').href = local ? '/lawn-defense/' : 'https://vancats.me/lawn-defense/';
  $('lawnLink').addEventListener('click', function () { A.track('arcade_lawn_defense_click', {}); });

  /* ---------- HUD ---------- */
  var hudCache = {};
  function setHud(o) {
    var map = { score: 'hScore', combo: 'hCombo', life: 'hLife', extra: 'hExtra' };
    for (var k in map) {
      if (o[k] == null) continue;
      var v = String(o[k]);
      if (hudCache[k] !== v) { hudCache[k] = v; $(map[k]).textContent = v; }
    }
  }

  /* ---------- 游戏生命周期 ---------- */
  function makeHost() {
    var host = {
      W: LW, H: LH, ctx: ctx, canvas: canvas, dpr: dpr, keys: new Set(), alive: true,
      sfx: function (n, k) { snd.play(n, k); },
      hud: function (o) { if (host.alive) setHud(o); },
      over: function (res) { if (host.alive) endGame(res); },
      clear: function (res) { if (host.alive) onClear(res); }
    };
    return host;
  }

  function disposeInst() {
    if (!cur) return;
    if (cur.host) cur.host.alive = false;
    try { cur.inst && cur.inst.destroy && cur.inst.destroy(); } catch (e) { /* 忽略 */ }
    cur.inst = null;
  }

  function selectGame(id, mode) {
    var def = A.games[id];
    if (!def) return;
    if (cur) disposeInst();
    var m = mode || (def.modes ? def.modes[0].id : null);
    cur = { def: def, inst: null, host: null, state: 'ready', mode: m, playMs: 0, shot: null, cleared: false };
    boardGame = id;
    spawnInst();
    hudCache = {}; $('hud').hidden = true;
    renderCarts(); renderBoard(); showReady();
  }

  function spawnInst() {
    if (cur.host) cur.host.alive = false;
    cur.host = makeHost();
    cur.inst = cur.def.create(cur.host, { mode: cur.mode });
  }

  function startGame() {
    if (!cur) return;
    snd.unlock();
    spawnInst();
    cur.state = 'playing'; cur.playMs = 0; cur.cleared = false; cur.shot = null;
    overlay.hidden = true; $('hud').hidden = false;
    $('hBest').textContent = S.best(cur.def.id);
    $('hLifeL').textContent = cur.def.id === 'grid' ? (cur.mode === 'hack' ? '倒计时' : '模式') : '生命';
    S.addPlay(cur.def.id);
    snd.play('start');
    A.track('arcade_game_start', { game: cur.def.id, mode: cur.mode });
    A.track('arcade_highscore', { game: cur.def.id, score: 0, combo: 0, stage: 'start' });
    renderStats();
    buildPad();
    canvas.focus && canvas.focus({ preventScroll: true });
  }

  function onClear(res) {
    cur.cleared = true;
    S.addClear(cur.def.id);
    snd.play('clear');
    A.track('arcade_game_clear', { game: cur.def.id, score: res.score, combo: res.combo, mode: cur.mode });
    A.track('arcade_highscore', { game: cur.def.id, score: res.score || 0, combo: res.combo || 0, stage: 'clear' });
    renderStats();
  }

  function endGame(res) {
    if (!cur || (cur.state !== 'playing' && cur.state !== 'paused')) return;
    cur.state = 'over';
    S.addTime(cur.def.id, cur.playMs);
    // 截取终局画面用于战绩卡片
    var shot = document.createElement('canvas'); shot.width = canvas.width; shot.height = canvas.height;
    try { shot.getContext('2d').drawImage(canvas, 0, 0); cur.shot = shot; } catch (e) { cur.shot = null; }
    var rec = { score: res.score, combo: res.combo || 0, mode: cur.mode, extra: res.extra || '', date: Date.now() };
    var r = S.addScore(cur.def.id, rec);
    rec.rank = r.rank; cur.rec = rec; cur.isBest = r.isBest;
    snd.play(r.isBest ? 'highscore' : 'lose');
    A.track('arcade_game_over', { game: cur.def.id, score: res.score, combo: res.combo || 0, mode: cur.mode });
    if (r.isBest) A.track('arcade_highscore', { game: cur.def.id, score: res.score, combo: res.combo || 0, stage: 'highscore' });
    renderBoard(); renderStats(); showOver();
  }

  function setPaused(p) {
    if (!cur) return;
    if (p && cur.state === 'playing') { cur.state = 'paused'; cur.host.keys.clear(); showPause(); }
    else if (!p && cur.state === 'paused') { cur.state = 'playing'; overlay.hidden = true; }
  }

  /* ---------- 覆盖层 ---------- */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function showReady() {
    var d = cur.def, modes = '';
    if (d.modes) modes = '<div class="modes" id="modes">' + d.modes.map(function (m) {
      return '<button type="button" data-act="mode" data-mode="' + m.id + '" class="' + (m.id === cur.mode ? 'on' : '') + '">' + m.label + '</button>';
    }).join('') + '</div>';
    var keys = d.controls.map(function (k) { return '<dt>' + esc(k[0]) + '</dt><dd>' + esc(k[1]) + '</dd>'; }).join('');
    overlay.style.setProperty('--c', d.color);
    overlay.innerHTML = '<div class="ov"><h2>' + d.icon + ' ' + d.title + '</h2><div class="en">' + d.en.toUpperCase() + '</div>' +
      '<p>' + esc(d.desc) + '</p><dl class="keys">' + keys + '</dl>' + modes +
      '<button class="btn big" type="button" data-act="start">▶ 开始游戏</button>' +
      '<div class="hint">按 空格 / Enter 开始 · P 暂停 · R 重开 · M 静音 · C 扫描线</div></div>';
    overlay.hidden = false;
  }

  function showPause() {
    overlay.style.setProperty('--c', cur.def.color);
    overlay.innerHTML = '<div class="ov"><h2>⏸ 已暂停</h2><div class="en">PAUSED</div><div class="row">' +
      '<button class="btn big" type="button" data-act="resume">继续</button>' +
      '<button class="btn ghost" type="button" data-act="start">重新开始</button>' +
      '<button class="btn ghost" type="button" data-act="menu">返回卡带菜单</button></div></div>';
    overlay.hidden = false;
  }

  function showOver() {
    var r = cur.rec, d = cur.def;
    overlay.style.setProperty('--c', d.color);
    overlay.innerHTML = '<div class="ov"><h2>GAME OVER</h2><div class="en">' + d.en.toUpperCase() + '</div>' +
      (cur.isBest ? '<div class="new">★ 新纪录！</div>' : '') +
      '<div class="res">' + r.score + '</div>' +
      '<div class="res-sub"><span>最高连击 <b>' + r.combo + '</b></span><span>' + esc(r.extra) + '</span>' +
      '<span>' + (r.rank ? '本地排名 <b>#' + r.rank + '</b>' : '未上榜') + '</span></div>' +
      '<div class="row"><button class="btn big" type="button" data-act="start">再来一局</button>' +
      '<button class="btn ghost" type="button" data-act="share">🖼 战绩卡片</button>' +
      '<button class="btn ghost" type="button" data-act="menu">换卡带</button></div></div>';
    overlay.hidden = false;
  }

  overlay.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b || !cur) return;
    snd.unlock(); snd.play('click');
    var act = b.getAttribute('data-act');
    if (act === 'start') startGame();
    else if (act === 'resume') setPaused(false);
    else if (act === 'menu') selectGame(cur.def.id, cur.mode);
    else if (act === 'share') openShare(cur.rec, cur.def, cur.shot);
    else if (act === 'mode') { cur.mode = b.getAttribute('data-mode'); spawnInst(); showReady(); }
  });

  /* ---------- 卡带 / 排行 / 统计 ---------- */
  function renderCarts() {
    $('carts').innerHTML = A.order.map(function (id, i) {
      var d = A.games[id];
      return '<button type="button" class="cart' + (cur && cur.def.id === id ? ' on' : '') + '" data-game="' + id + '" style="--c:' + d.color + '"><small>CART 0' + (i + 1) + '</small><b>' + d.icon + ' ' + d.title + '</b></button>';
    }).join('');
  }
  $('carts').addEventListener('click', function (e) {
    var b = e.target.closest('[data-game]');
    if (!b) return;
    snd.unlock(); snd.play('click');
    if (cur && cur.def.id === b.dataset.game && cur.state === 'playing') return;
    selectGame(b.dataset.game);
  });

  function renderBoard() {
    $('boardTabs').innerHTML = A.order.map(function (id) {
      var d = A.games[id];
      return '<button type="button" data-tab="' + id + '" class="' + (id === boardGame ? 'on' : '') + '" style="--c:' + d.color + '">' + d.icon + '</button>';
    }).join('');
    var list = S.top(boardGame), d = A.games[boardGame];
    $('board').innerHTML = list.length ? list.slice(0, 8).map(function (r, i) {
      var dt = new Date(r.date), tag = d.modes && r.mode ? (r.mode === 'hack' ? '破译' : '经典') + ' · ' : '';
      return '<li><i>' + (i + 1) + '</i><span>' + esc(d.title) + '<br><small>' + tag + (dt.getMonth() + 1) + '/' + dt.getDate() + ' · 连击 ' + (r.combo || 0) + '</small></span><b>' + r.score + '</b></li>';
    }).join('') : '<li class="empty">暂无记录 · 快去刷榜吧！</li>';
  }
  $('boardTabs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-tab]'); if (!b) return;
    boardGame = b.dataset.tab; renderBoard();
  });

  function renderStats() {
    var st = S.data.stats, g = st.games, clears = 0;
    A.order.forEach(function (id) { clears += (g[id] && g[id].clears) || 0; });
    var rows = [['总局数', st.plays], ['游玩时长', U.fmtTime(st.timeMs)], ['累计得分', st.totalScore], ['通关次数', clears]];
    $('stats').innerHTML = rows.map(function (r) { return '<div class="stat"><em>' + r[0] + '</em><b>' + r[1] + '</b></div>'; }).join('') +
      A.order.map(function (id) {
        var s = g[id] || { plays: 0, best: 0 };
        return '<div class="stat full">' + A.games[id].icon + ' ' + A.games[id].title + '　最高 <b style="display:inline">' + s.best + '</b>　· ' + s.plays + ' 局</div>';
      }).join('');
  }

  var nick = $('nick');
  nick.value = S.data.nick === '无名猫' ? '' : S.data.nick;
  nick.addEventListener('change', function () { S.setNick(nick.value); });
  $('btnShareBest').addEventListener('click', function () {
    var d = A.games[boardGame], list = S.top(boardGame);
    var rec = list[0] || { score: 0, combo: 0, mode: '', extra: '', date: Date.now(), rank: 0 };
    rec.rank = list.length ? 1 : 0;
    openShare(rec, d, cur && cur.def.id === boardGame ? cur.shot : null);
  });

  /* ---------- 战绩卡片（Canvas 绘制 → PNG 下载） ---------- */
  var shareUrl = null;
  function openShare(rec, def, shot) {
    var cv = buildCard(rec, def, shot);
    A.track('arcade_share_card', { game: def.id, score: rec.score });
    $('shareImg').src = cv.toDataURL('image/png');
    cv.toBlob(function (blob) {
      if (!blob) return;
      if (shareUrl) URL.revokeObjectURL(shareUrl);
      shareUrl = URL.createObjectURL(blob);
      var a = $('shareDl'); a.href = shareUrl; a.download = 'neon-cat-arcade-' + def.id + '-' + rec.score + '.png';
    }, 'image/png');
    $('shareModal').hidden = false;
  }
  $('shareClose').addEventListener('click', function () { $('shareModal').hidden = true; });
  $('shareModal').addEventListener('click', function (e) { if (e.target === this) this.hidden = true; });

  function buildCard(rec, def, shot) {
    var W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d'), col = def.color, i;
    g.fillStyle = '#05040d'; g.fillRect(0, 0, W, H);
    var rg = g.createRadialGradient(W / 2, 520, 40, W / 2, 520, 760);
    rg.addColorStop(0, col + '55'); rg.addColorStop(1, 'transparent'); g.fillStyle = rg; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(138,92,255,.16)'; g.lineWidth = 1; g.beginPath();
    for (i = 0; i <= W; i += 54) { g.moveTo(i, 0); g.lineTo(i, H); }
    for (i = 0; i <= H; i += 54) { g.moveTo(0, i); g.lineTo(W, i); }
    g.stroke();
    g.strokeStyle = col; g.lineWidth = 4; g.shadowColor = col; g.shadowBlur = 24; U.rrect(g, 28, 28, W - 56, H - 56, 36); g.stroke(); g.shadowBlur = 0;
    g.textAlign = 'center';
    g.font = U.font(30, '600'); g.fillStyle = '#ff2e88'; g.fillText('N E O N   C A T   A R C A D E', W / 2, 108);
    g.font = U.font(60); g.fillStyle = '#fff'; g.shadowColor = col; g.shadowBlur = 22; g.fillText(def.icon + ' ' + def.title, W / 2, 196); g.shadowBlur = 0;
    g.font = U.font(26, '500'); g.fillStyle = '#8a84b8'; g.fillText(def.en.toUpperCase() + (rec.mode ? '  ·  ' + (rec.mode === 'hack' ? '破译挑战' : '经典矩阵') : ''), W / 2, 244);
    // 画面截图
    var sx = 90, sy = 290, sw = 900, sh = 540;
    g.fillStyle = '#000'; U.rrect(g, sx - 10, sy - 10, sw + 20, sh + 20, 22); g.fill();
    g.save(); U.rrect(g, sx, sy, sw, sh, 14); g.clip();
    if (shot) g.drawImage(shot, 0, 0, shot.width, shot.height, sx, sy, sw, sh);
    else { g.fillStyle = '#0a0818'; g.fillRect(sx, sy, sw, sh); g.fillStyle = col; g.font = U.font(120); g.fillText(def.icon, W / 2, sy + sh / 2 + 40); }
    g.fillStyle = 'rgba(0,0,0,.22)'; for (i = sy; i < sy + sh; i += 4) g.fillRect(sx, i, sw, 1.5);
    g.restore();
    g.strokeStyle = col; g.lineWidth = 3; U.rrect(g, sx - 10, sy - 10, sw + 20, sh + 20, 22); g.stroke();
    // 分数
    g.font = U.font(30, '600'); g.fillStyle = '#8a84b8'; g.fillText('S C O R E', W / 2, 920);
    g.font = '800 150px ui-monospace,"SF Mono",Menlo,monospace'; g.fillStyle = '#ffd23f'; g.shadowColor = '#ff2e88'; g.shadowBlur = 30;
    g.fillText(String(rec.score), W / 2, 1050); g.shadowBlur = 0;
    // 数据行
    var items = [['最高连击', String(rec.combo || 0)], [rec.extra ? '成绩' : '本地排名', rec.extra || (rec.rank ? '#' + rec.rank : '—')], ['本地排名', rec.rank ? '#' + rec.rank : '—']];
    if (!rec.extra) items.pop();
    var cw = (W - 180) / items.length;
    items.forEach(function (it, k) {
      var x = 90 + cw * k + cw / 2;
      g.font = U.font(24, '500'); g.fillStyle = '#8a84b8'; g.fillText(it[0], x, 1114);
      g.font = U.font(40); g.fillStyle = col; g.fillText(it[1], x, 1166);
    });
    g.font = U.font(28, '500'); g.fillStyle = '#e9e6ff';
    g.fillText('玩家 ' + (S.data.nick || '无名猫') + '  ·  ' + new Date(rec.date || Date.now()).toLocaleDateString('zh-CN'), W / 2, 1236);
    g.font = U.font(30); g.fillStyle = '#00f0ff'; g.fillText('arcade.vancats.me', W / 2, 1290);
    return c;
  }

  /* ---------- 输入 ---------- */
  var GAMEKEYS = /^(Arrow(Up|Down|Left|Right)|Space|Key[WASD])$/;
  function pressKey(code, down) {
    if (!cur || cur.state !== 'playing') return;
    if (down) cur.host.keys.add(code); else cur.host.keys.delete(code);
    try { cur.inst.onKey && cur.inst.onKey(code, down); } catch (e) { reportErr(e); }
  }
  function reportErr(e) { try { window.VanProbe?.reportError(e, { site: 'arcade', game: cur && cur.def.id }); } catch (x) { /* 忽略 */ } console.error(e); }

  window.addEventListener('keydown', function (e) {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var code = e.code;
    if (!cur) return;
    if (code === 'KeyM') { toggleSound(); return; }
    if (code === 'KeyC' && cur.state !== 'playing') { toggleCrt(); return; }
    if (cur.state === 'playing') {
      if (code === 'KeyP' || code === 'Escape') { setPaused(true); e.preventDefault(); return; }
      if (code === 'KeyR') { startGame(); return; }
      if (GAMEKEYS.test(code)) e.preventDefault();
      if (!e.repeat) pressKey(code, true);
    } else if (cur.state === 'paused') {
      if (code === 'KeyP' || code === 'Escape' || code === 'Space' || code === 'Enter') { setPaused(false); e.preventDefault(); }
      else if (code === 'KeyR') startGame();
    } else if (!$('shareModal').hidden) {
      if (code === 'Escape') $('shareModal').hidden = true;
    } else if (code === 'Space' || code === 'Enter' || code === 'KeyR') { e.preventDefault(); startGame(); }
    else if (/^Digit[1-9]$/.test(code)) { var id = A.order[+code.slice(5) - 1]; if (id) selectGame(id); }
  });
  window.addEventListener('keyup', function (e) {
    if (cur && cur.state === 'playing') { if (GAMEKEYS.test(e.code)) e.preventDefault(); pressKey(e.code, false); }
  });
  window.addEventListener('blur', function () { setPaused(true); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) setPaused(true); });
  $('btnPause').addEventListener('click', function () { setPaused(true); });

  function toLogical(e) {
    var r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * LW, (e.clientY - r.top) / r.height * LH];
  }
  function ptr(type) {
    return function (e) {
      if (!cur || cur.state !== 'playing') return;
      var p = toLogical(e);
      if (type === 'down') { try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* 忽略 */ } }
      if (e.pointerType !== 'mouse' || type !== 'move') e.preventDefault();
      try { cur.inst.onPointer && cur.inst.onPointer(type, p[0], p[1], e); } catch (err) { reportErr(err); }
    };
  }
  canvas.addEventListener('pointerdown', ptr('down'));
  canvas.addEventListener('pointermove', ptr('move'));
  canvas.addEventListener('pointerup', ptr('up'));
  canvas.addEventListener('pointercancel', ptr('up'));
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  /* 触屏虚拟按键 */
  function buildPad() {
    var pad = $('pad'); pad.innerHTML = '';
    (cur.def.touch || []).forEach(function (t) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = t.label;
      var on = function (e) { e.preventDefault(); b.classList.add('down'); snd.unlock(); pressKey(t.code, true); };
      var off = function (e) { e.preventDefault(); b.classList.remove('down'); pressKey(t.code, false); };
      b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off);
      b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
      pad.appendChild(b);
    });
  }

  /* ---------- 设置 ---------- */
  function toggleSound() {
    snd.enabled = !snd.enabled; S.data.settings.sound = snd.enabled; S.save();
    $('btnSound').setAttribute('aria-pressed', String(snd.enabled));
    if (snd.enabled) { snd.unlock(); snd.play('click'); }
  }
  function toggleCrt() {
    var on = !screen.classList.contains('crt-on');
    screen.classList.toggle('crt-on', on); S.data.settings.crt = on; S.save();
    $('btnCrt').setAttribute('aria-pressed', String(on));
  }
  snd.enabled = S.data.settings.sound !== false;
  $('btnSound').setAttribute('aria-pressed', String(snd.enabled));
  screen.classList.toggle('crt-on', S.data.settings.crt !== false);
  $('btnCrt').setAttribute('aria-pressed', String(S.data.settings.crt !== false));
  $('btnSound').addEventListener('click', toggleSound);
  $('btnCrt').addEventListener('click', toggleCrt);
  $('btnFs').addEventListener('click', function () {
    try {
      if (document.fullscreenElement) document.exitFullscreen();
      else (document.querySelector('.cabinet').requestFullscreen || function () {}).call(document.querySelector('.cabinet'));
    } catch (e) { /* 不支持全屏 */ }
  });

  /* ---------- 主循环 ---------- */
  var last = performance.now();
  function frame(ts) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (ts - last) / 1000); last = ts;
    if (!cur || !cur.inst) return;
    try {
      if (cur.state === 'playing') { cur.inst.update(dt); cur.playMs += dt * 1000; }
      cur.inst.draw(ctx);
    } catch (e) { reportErr(e); }
  }

  fit();
  renderStats();
  selectGame(A.order[0]);
  requestAnimationFrame(frame);
})();
