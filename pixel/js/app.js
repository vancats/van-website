/* 像素猫宇宙工坊 · 主应用（普通 script，依赖 core.js / templates.js / export.js） */
(function () {
  'use strict';
  const C = window.PixelCore, TPL = window.PixelTemplates.templates, X = window.PixelExport;
  const $ = (id) => document.getElementById(id);
  const track = (name, payload) => { try { window.VanProbe?.track(name, payload); } catch (e) { /* 独立运行时静默 */ } };

  /* ---------- 返回主站徽章：本地走 /，线上走 https://vancats.me ---------- */
  (function () {
    const h = location.hostname;
    const local = !h || h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h.endsWith('.local') ||
      /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(h);
    $('backLink').href = local ? '/' : 'https://vancats.me';
  })();

  /* ---------- 常量 ---------- */
  const PALETTE = ['#000000', '#0a0a12', '#1a1c2c', '#312c52', '#5d275d', '#b13e53', '#ef7d57', '#ffcd75',
    '#a7f070', '#38b764', '#257179', '#29366f', '#3b5dc9', '#41a6f6', '#73eff7', '#f4f4f4',
    '#94b0c2', '#566c86', '#333c57', '#8b5a2b', '#f4e4c9', '#ffd1e0', '#7a1f3d', '#c9c9d9',
    '#ff2bd6', '#00f0ff', '#39ff88', '#ffe14d', '#ff2d6f', '#6c4cff', '#ff8a1f', '#ffffff'];
  const MAX_FRAMES = 24, MAX_UNDO = 100, MAX_GALLERY = 30;
  const KEY_AUTO = 'pixelverse_auto_v1', KEY_GAL = 'pixelverse_gallery_v1';

  /* ---------- 状态 ---------- */
  const S = {
    n: 32, frames: [], cur: 0, color: C.hexToPix('#00f0ff'), tool: 'pencil', filled: false, mh: false, mv: false,
    grid: true, onion: true, playing: true, fps: 8, name: '', zoom: 10, ox: 0, oy: 0, recent: []
  };
  S.frames = [C.createFrame(S.n)];
  const cur = () => S.frames[S.cur];

  /* ---------- 撤销 / 重做（整体快照，≥30 步，上限 100） ---------- */
  const undoStack = [], redoStack = [];
  const snap = () => ({ n: S.n, cur: S.cur, frames: S.frames.map((f) => f.slice()) });
  function syncHist() { $('btnUndo').disabled = !undoStack.length; $('btnRedo').disabled = !redoStack.length; }
  function pushUndo() { undoStack.push(snap()); if (undoStack.length > MAX_UNDO) undoStack.shift(); redoStack.length = 0; syncHist(); }
  function dropUndo() { undoStack.pop(); syncHist(); }
  function restore(s) {
    const resized = s.n !== S.n;
    S.n = s.n; S.frames = s.frames.map((f) => f.slice()); S.cur = Math.min(s.cur, S.frames.length - 1);
    structural(resized);
  }
  function undo() { if (!undoStack.length) return; cancelStroke(); redoStack.push(snap()); restore(undoStack.pop()); syncHist(); }
  function redo() { if (!redoStack.length) return; cancelStroke(); undoStack.push(snap()); restore(redoStack.pop()); syncHist(); }

  /* ---------- 画布渲染 ---------- */
  const stage = $('stage'), ctx = stage.getContext('2d');
  const layer = document.createElement('canvas'), onionLayer = document.createElement('canvas');
  let cssW = 0, cssH = 0, dpr = 1, dirty = true, dataDirty = true, pvDirty = true, thumbDirty = true;
  let hover = null, preview = null, saveTimer = 0;

  function paint(cv, pix, n) {
    if (cv.width !== n) cv.width = cv.height = n;
    const img = new ImageData(n, n);
    new Uint32Array(img.data.buffer).set(pix);
    cv.getContext('2d').putImageData(img, 0, 0);
  }
  function touch() { dirty = dataDirty = pvDirty = thumbDirty = true; scheduleAutosave(); }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function fit() {
    S.zoom = Math.max(2, Math.floor((Math.min(cssW, cssH) - 28) / S.n));
    center(); updateZoomLabel(); dirty = true;
  }
  function center() { S.ox = Math.round((cssW - S.n * S.zoom) / 2); S.oy = Math.round((cssH - S.n * S.zoom) / 2); }
  function updateZoomLabel() { $('zVal').textContent = (Math.round(S.zoom * 10) / 10) + '×'; }
  function zoomAt(factor, cx, cy, round) {
    let z = clamp(S.zoom * factor, 2, 96);
    if (round && z >= 4) z = Math.round(z);
    S.ox = cx - (cx - S.ox) * z / S.zoom; S.oy = cy - (cy - S.oy) * z / S.zoom; S.zoom = z;
    updateZoomLabel(); dirty = true;
  }

  function resizeStage() {
    const r = $('stageWrap').getBoundingClientRect();
    const w = Math.max(100, Math.floor(r.width)), h = Math.max(100, Math.floor(r.height));
    if (w === cssW && h === cssH) return;
    const first = !cssW;
    if (!first) { S.ox += (w - cssW) / 2; S.oy += (h - cssH) / 2; }
    cssW = w; cssH = h; dpr = window.devicePixelRatio || 1;
    stage.width = Math.round(w * dpr); stage.height = Math.round(h * dpr);
    stage.style.width = w + 'px'; stage.style.height = h + 'px';
    if (first) fit();
    dirty = true;
  }

  function draw() {
    const n = S.n, z = S.zoom, x0 = S.ox, y0 = S.oy, size = n * z;
    if (dataDirty) {
      paint(layer, cur(), n);
      if (S.onion && S.cur > 0) paint(onionLayer, S.frames[S.cur - 1], n);
      dataDirty = false;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cssW, cssH);
    // 透明棋盘格
    ctx.fillStyle = '#12121f'; ctx.fillRect(x0, y0, size, size);
    ctx.fillStyle = '#181829'; ctx.beginPath();
    for (let y = 0; y < n; y++) for (let x = (y & 1); x < n; x += 2) ctx.rect(x0 + x * z, y0 + y * z, z, z);
    ctx.fill();
    if (S.onion && S.cur > 0) { ctx.globalAlpha = 0.3; ctx.drawImage(onionLayer, x0, y0, size, size); ctx.globalAlpha = 1; }
    ctx.drawImage(layer, x0, y0, size, size);
    if (preview) {
      ctx.fillStyle = preview.col ? C.pixToCss(preview.col) : 'rgba(255,255,255,.35)';
      ctx.globalAlpha = 0.8;
      for (const [x, y] of preview.pts) if (x >= 0 && y >= 0 && x < n && y < n) ctx.fillRect(x0 + x * z, y0 + y * z, z, z);
      ctx.globalAlpha = 1;
    }
    if (S.grid && z >= 6) {
      ctx.lineWidth = 1; ctx.beginPath(); ctx.strokeStyle = 'rgba(255,255,255,.1)';
      for (let i = 1; i < n; i++) {
        if (i % 8 === 0) continue;
        const p = Math.round(i * z) + 0.5;
        ctx.moveTo(x0 + p, y0); ctx.lineTo(x0 + p, y0 + size); ctx.moveTo(x0, y0 + p); ctx.lineTo(x0 + size, y0 + p);
      }
      ctx.stroke(); ctx.beginPath(); ctx.strokeStyle = 'rgba(0,240,255,.22)';
      for (let i = 8; i < n; i += 8) {
        const p = Math.round(i * z) + 0.5;
        ctx.moveTo(x0 + p, y0); ctx.lineTo(x0 + p, y0 + size); ctx.moveTo(x0, y0 + p); ctx.lineTo(x0 + size, y0 + p);
      }
      ctx.stroke();
    }
    ctx.strokeStyle = '#3d3d70'; ctx.lineWidth = 1; ctx.strokeRect(x0 - 0.5, y0 - 0.5, size + 1, size + 1);
    if (S.mh || S.mv) {
      ctx.save(); ctx.setLineDash([6, 5]); ctx.strokeStyle = 'rgba(255,43,214,.85)'; ctx.beginPath();
      if (S.mh) { ctx.moveTo(x0 + size / 2, y0 - 6); ctx.lineTo(x0 + size / 2, y0 + size + 6); }
      if (S.mv) { ctx.moveTo(x0 - 6, y0 + size / 2); ctx.lineTo(x0 + size + 6, y0 + size / 2); }
      ctx.stroke(); ctx.restore();
    }
    if (hover && S.tool !== 'hand') {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
      ctx.strokeRect(x0 + hover.x * z + 0.5, y0 + hover.y * z + 0.5, z - 1, z - 1);
    }
    dirty = false;
  }

  /* ---------- 预览小窗 + 主循环 ---------- */
  const pv = $('pvCanvas');
  let pvIdx = -1, pvAcc = 0, lastT = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    const dt = Math.min(100, t - (lastT || t)); lastT = t;
    const cnt = S.frames.length, anim = S.playing && cnt > 1;
    if (anim) pvAcc += dt * S.fps / 1000; else pvAcc = S.cur;
    const idx = anim ? Math.floor(pvAcc) % cnt : S.cur;
    if (idx !== pvIdx || pvDirty || pv.width !== S.n) { paint(pv, S.frames[idx], S.n); pvIdx = idx; pvDirty = false; }
    if (dirty) draw();
    if (thumbDirty) { thumbDirty = false; updateThumb(S.cur); }
  }

  /* ---------- 帧条 ---------- */
  function rebuildStrip() {
    const strip = $('frameStrip');
    strip.textContent = '';
    S.frames.forEach((pix, i) => {
      const b = document.createElement('button');
      b.className = 'frame' + (i === S.cur ? ' on' : ''); b.dataset.i = i; b.title = '第 ' + (i + 1) + ' 帧';
      const cv = document.createElement('canvas'); paint(cv, pix, S.n);
      const s = document.createElement('span'); s.textContent = i + 1;
      b.append(cv, s); strip.appendChild(b);
    });
    const on = strip.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function updateThumb(i) {
    const b = $('frameStrip').children[i]; if (b) paint(b.firstChild, S.frames[i], S.n);
  }
  function selectFrame(i) {
    if (i < 0 || i >= S.frames.length || i === S.cur) return;
    cancelStroke(); S.cur = i; dataDirty = dirty = pvDirty = true;
    [...$('frameStrip').children].forEach((el, k) => el.classList.toggle('on', k === i));
    $('frameStrip').children[i].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /** 结构性变更（尺寸/帧数/整体替换）后的统一刷新 */
  function structural(refit) {
    document.querySelectorAll('#sizeSeg button').forEach((b) => b.classList.toggle('on', +b.dataset.size === S.n));
    rebuildStrip(); touch();
    if (refit) fit();
    syncHist();
  }

  function addFrame(copy) {
    if (S.frames.length >= MAX_FRAMES) return toast('最多 ' + MAX_FRAMES + ' 帧');
    pushUndo(); cancelStroke();
    S.frames.splice(S.cur + 1, 0, copy ? cur().slice() : C.createFrame(S.n)); S.cur++;
    structural(false);
  }
  function delFrame() {
    if (S.frames.length <= 1) return toast('至少保留一帧');
    pushUndo(); S.frames.splice(S.cur, 1); S.cur = Math.min(S.cur, S.frames.length - 1);
    structural(false);
  }
  function setSize(n) {
    if (n === S.n) return;
    pushUndo(); S.frames = S.frames.map((f) => C.resizeFrame(f, S.n, n)); S.n = n;
    structural(true);
  }

  /* ---------- 工具 ---------- */
  function setTool(t) {
    S.tool = t; cancelStroke(); preview = null;
    document.querySelectorAll('.tool[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
    stage.dataset.tool = t; dirty = true;
  }
  function setColor(p) {
    S.color = p;
    const hex = C.pixToHex(p);
    $('curSwatch').style.background = hex; $('customColor').value = hex;
    document.querySelectorAll('#palette button').forEach((b) => b.classList.toggle('on', b.dataset.c === hex));
  }
  function pickColor(p) {
    setColor(p);
    if (S.tool === 'eraser' || S.tool === 'hand' || S.tool === 'picker') setTool('pencil');
  }
  function addRecent(p) {
    if (!p) return;
    S.recent = [p, ...S.recent.filter((c) => c !== p)].slice(0, 12);
    const box = $('recent'); box.textContent = '';
    S.recent.forEach((c) => box.appendChild(swatch(C.pixToHex(c))));
  }
  function swatch(hex) {
    const b = document.createElement('button');
    b.dataset.c = hex; b.style.background = hex; b.title = hex; b.setAttribute('aria-label', hex);
    return b;
  }

  /* ---------- 指针输入 ---------- */
  const ptrs = new Map();
  let drag = null, gesture = null, spaceDown = false;

  function cellAt(e) {
    const r = stage.getBoundingClientRect();
    return [Math.floor((e.clientX - r.left - S.ox) / S.zoom), Math.floor((e.clientY - r.top - S.oy) / S.zoom)];
  }
  const inside = (x, y) => x >= 0 && y >= 0 && x < S.n && y < S.n;

  function plot(x, y, col) {
    let changed = false; const f = cur();
    for (const [px, py] of C.mirrorPoints(x, y, S.n, S.mh, S.mv)) {
      if (inside(px, py) && f[py * S.n + px] !== col) { f[py * S.n + px] = col; changed = true; }
    }
    return changed;
  }
  function shapePoints(d) {
    const base = S.tool === 'line' ? C.linePoints(d.x0, d.y0, d.x1, d.y1) : C.rectPoints(d.x0, d.y0, d.x1, d.y1, S.filled);
    if (!S.mh && !S.mv) return base;
    const out = [];
    for (const [x, y] of base) out.push(...C.mirrorPoints(x, y, S.n, S.mh, S.mv));
    return out;
  }

  function startTool(x, y, erase) {
    const t = S.tool, col = erase || t === 'eraser' ? 0 : S.color;
    if (t === 'picker') { drag = { mode: 'pick' }; return pickAt(x, y); }
    if (t === 'fill') {
      if (!inside(x, y)) return;
      pushUndo(); let n = 0;
      for (const [px, py] of C.mirrorPoints(x, y, S.n, S.mh, S.mv)) n += C.floodFill(cur(), S.n, px, py, col);
      if (n) { touch(); addRecent(col); } else dropUndo();
      return;
    }
    if (t === 'pencil' || t === 'eraser') {
      pushUndo(); drag = { mode: 'draw', col, lx: x, ly: y, changed: false };
      if (inside(x, y) && plot(x, y, col)) { drag.changed = true; touch(); }
      return;
    }
    drag = { mode: 'shape', col, x0: x, y0: y, x1: x, y1: y };
    preview = { pts: shapePoints(drag), col }; dirty = true;
  }
  function pickAt(x, y) {
    if (!inside(x, y)) return;
    const p = cur()[y * S.n + x]; if (p) pickColor(p);
  }
  /** 取消进行中的笔画（第二根手指落下、撤销等场景），并回滚已落笔的内容 */
  function cancelStroke() {
    if (drag && drag.mode === 'draw') {
      const s = undoStack.pop();
      if (s && drag.changed) { const r = s.n !== S.n; S.n = s.n; S.frames = s.frames; S.cur = Math.min(s.cur, s.frames.length - 1); structural(r); }
      syncHist();
    }
    drag = null; preview = null; dirty = true;
  }
  function endStroke() {
    if (!drag) return;
    if (drag.mode === 'draw') { if (drag.changed) addRecent(drag.col); else dropUndo(); }
    else if (drag.mode === 'shape') {
      const pts = shapePoints(drag); pushUndo(); let ch = false;
      for (const [x, y] of pts) if (inside(x, y) && cur()[y * S.n + x] !== drag.col) { cur()[y * S.n + x] = drag.col; ch = true; }
      if (ch) { touch(); addRecent(drag.col); } else dropUndo();
    }
    drag = null; preview = null; dirty = true;
  }

  function startGesture() {
    const [a, b] = [...ptrs.values()], r = stage.getBoundingClientRect();
    const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
    gesture = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: S.zoom, wx: (mx - S.ox) / S.zoom, wy: (my - S.oy) / S.zoom };
  }
  function updateGesture() {
    const [a, b] = [...ptrs.values()], r = stage.getBoundingClientRect();
    const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
    S.zoom = clamp(gesture.z0 * Math.hypot(a.x - b.x, a.y - b.y) / gesture.d0, 2, 96);
    S.ox = mx - gesture.wx * S.zoom; S.oy = my - gesture.wy * S.zoom;
    updateZoomLabel(); dirty = true;
  }

  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  stage.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { stage.setPointerCapture(e.pointerId); } catch (err) { /* 合成事件无捕获 */ }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) { cancelStroke(); startGesture(); return; }
    if (ptrs.size > 2 || gesture) return;
    if (e.button === 1 || spaceDown || S.tool === 'hand') {
      drag = { mode: 'pan', lx: e.clientX, ly: e.clientY }; stage.classList.add('grabbing'); return;
    }
    if (e.button !== 0 && e.button !== 2) return;
    const [x, y] = cellAt(e);
    startTool(x, y, e.button === 2);
  });
  stage.addEventListener('pointermove', (e) => {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [x, y] = cellAt(e);
    if (e.pointerType === 'mouse') { hover = inside(x, y) ? { x, y } : null; dirty = true; }
    $('coord').textContent = inside(x, y)
      ? (x + ', ' + y + (cur()[y * S.n + x] ? '  ' + C.pixToHex(cur()[y * S.n + x]) : '')) : '—';
    if (gesture && ptrs.size >= 2) return updateGesture();
    if (!drag) return;
    if (drag.mode === 'pan') { S.ox += e.clientX - drag.lx; S.oy += e.clientY - drag.ly; drag.lx = e.clientX; drag.ly = e.clientY; dirty = true; }
    else if (drag.mode === 'draw') {
      if (x === drag.lx && y === drag.ly) return;
      for (const [px, py] of C.linePoints(drag.lx, drag.ly, x, y)) if (inside(px, py) && plot(px, py, drag.col)) drag.changed = true;
      drag.lx = x; drag.ly = y; touch();
    } else if (drag.mode === 'shape') {
      if (x === drag.x1 && y === drag.y1) return;
      drag.x1 = x; drag.y1 = y; preview = { pts: shapePoints(drag), col: drag.col }; dirty = true;
    } else if (drag.mode === 'pick') pickAt(x, y);
  });
  function pointerEnd(e) {
    const had = ptrs.delete(e.pointerId);
    if (gesture) { if (ptrs.size < 2) gesture = null; if (!ptrs.size) drag = null; return; }
    if (!had) return;
    if (drag && drag.mode === 'pan') { drag = null; stage.classList.remove('grabbing'); return; }
    if (e.type === 'pointercancel') return cancelStroke();
    endStroke();
  }
  stage.addEventListener('pointerup', pointerEnd);
  stage.addEventListener('pointercancel', pointerEnd);
  stage.addEventListener('pointerleave', () => { hover = null; dirty = true; });
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = stage.getBoundingClientRect(), dy = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    zoomAt(Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top, false);
  }, { passive: false });

  /* ---------- 键盘 ---------- */
  const TOOL_KEYS = { b: 'pencil', e: 'eraser', g: 'fill', l: 'line', r: 'rect', i: 'picker', h: 'hand' };
  const modalOpen = () => !$('modal').hidden;
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalOpen()) return closeModal();
    const tag = (e.target.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && e.target.type === 'text')) return;
    if (modalOpen()) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && k === 'y') { e.preventDefault(); redo(); return; }
    if (mod || e.altKey) return;
    if (e.code === 'Space') { e.preventDefault(); if (!spaceDown) { spaceDown = true; stage.classList.add('space'); } return; }
    if (TOOL_KEYS[k]) return setTool(TOOL_KEYS[k]);
    if (k === 'm') return toggleMirror(e.shiftKey ? 'v' : 'h');
    if (k === 'q') return toggleGrid();
    if (k === 'o') return toggleOnion();
    if (k === ',') return selectFrame(S.cur - 1);
    if (k === '.') return selectFrame(S.cur + 1);
    if (k === 'enter' && e.target === document.body) return togglePlay();
    if (k === '+' || k === '=') return zoomAt(1.25, cssW / 2, cssH / 2, true);
    if (k === '-') return zoomAt(0.8, cssW / 2, cssH / 2, true);
    if (k === '0') return fit();
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') { spaceDown = false; stage.classList.remove('space'); if (e.target.tagName === 'BUTTON') e.preventDefault(); }
  });
  window.addEventListener('blur', () => { spaceDown = false; stage.classList.remove('space'); });

  /* ---------- 开关 ---------- */
  function toggleMirror(axis) {
    const key = axis === 'h' ? 'mh' : 'mv'; S[key] = !S[key];
    $(axis === 'h' ? 'tgMirrorH' : 'tgMirrorV').classList.toggle('active', S[key]); dirty = true;
  }
  function toggleGrid() { S.grid = !S.grid; $('tgGrid').classList.toggle('on', S.grid); dirty = true; }
  function toggleOnion() { S.onion = !S.onion; $('tgOnion').classList.toggle('on', S.onion); dataDirty = dirty = true; }
  function togglePlay() { S.playing = !S.playing; $('btnPlay').textContent = S.playing ? '暂停' : '播放'; pvDirty = true; }

  /* ---------- 提示 / 弹窗 ---------- */
  let toastTimer = 0;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2300);
  }
  function openModal(id) {
    ['templates', 'gallery', 'export'].forEach((k) => { $('dlg-' + k).hidden = k !== id; });
    $('modal').hidden = false; document.body.classList.add('lock');
    if (id === 'templates') renderTemplates();
    if (id === 'gallery') { $('artName').value = S.name; renderGallery(); }
    if (id === 'export') openExport();
  }
  function closeModal() { $('modal').hidden = true; document.body.classList.remove('lock'); }
  $('modalX').onclick = closeModal;
  $('modal').addEventListener('pointerdown', (e) => { if (e.target === $('modal')) closeModal(); });

  const sizeLabel = () => S.n + 'x' + S.n;
  const sizeName = (n) => n + '×' + n;

  /* ---------- 模板 ---------- */
  function renderTemplates() {
    const box = $('tplList'); box.textContent = '';
    TPL.forEach((t) => {
      const d = C.decodeTemplate(t), card = document.createElement('button');
      card.className = 'card-item';
      const cv = document.createElement('canvas'); paint(cv, d.frames[0], d.n);
      const info = document.createElement('div');
      info.innerHTML = '<b></b><small></small><em></em>';
      info.children[0].textContent = t.name; info.children[1].textContent = t.desc;
      info.children[2].textContent = sizeName(d.n) + ' · ' + d.frames.length + ' 帧';
      card.append(cv, info);
      card.onclick = () => loadTemplate(t);
      box.appendChild(card);
    });
  }
  function applyArt(n, frames, fps, name) {
    pushUndo(); cancelStroke();
    S.n = n; S.frames = frames; S.cur = 0; S.fps = fps; S.name = name;
    $('fps').value = fps; $('fpsVal').textContent = fps;
    structural(true);
  }
  function loadTemplate(t, silent) {
    const d = C.decodeTemplate(t);
    applyArt(d.n, d.frames, d.fps, t.name + ' 二创');
    if (silent) return;
    closeModal(); toast('已载入「' + t.name + '」，开始二次创作吧');
    track('pixel_artwork_saved', { size: sizeLabel(), frames: S.frames.length, format: 'template' });
    track('pixel_template_loaded', { name: t.name });
  }

  /* ---------- 画廊 ---------- */
  function readGallery() {
    try { const a = JSON.parse(localStorage.getItem(KEY_GAL) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function writeGallery(list) {
    try { localStorage.setItem(KEY_GAL, JSON.stringify(list)); return true; } catch (e) { toast('本地存储空间不足或被禁用'); return false; }
  }
  function saveGallery() {
    const d = new Date(), p = (v) => String(v).padStart(2, '0');
    const name = (S.name || '').trim() || ('作品 ' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()));
    S.name = name;
    const list = readGallery();
    list.unshift({ id: Date.now().toString(36), name, ts: Date.now(), n: S.n, fps: S.fps, frames: S.frames.map(C.encodeFrame) });
    if (writeGallery(list.slice(0, MAX_GALLERY))) {
      toast('已保存到本地画廊'); track('pixel_artwork_saved', { size: sizeLabel(), frames: S.frames.length, format: 'gallery' });
      if (!$('modal').hidden && !$('dlg-gallery').hidden) renderGallery();
    }
  }
  function renderGallery() {
    const box = $('galList'), list = readGallery(); box.textContent = '';
    if (!list.length) { const p = document.createElement('p'); p.className = 'muted empty'; p.textContent = '画廊还是空的，保存你的第一幅作品吧。'; box.appendChild(p); return; }
    list.forEach((it) => {
      const frames = (it.frames || []).map((s) => C.decodeFrame(s, it.n));
      if (!frames.length || frames.includes(null)) return;
      const card = document.createElement('div'); card.className = 'card-item static';
      const cv = document.createElement('canvas'); paint(cv, frames[0], it.n);
      const info = document.createElement('div');
      info.innerHTML = '<b></b><small></small><div class="acts"><button class="btn tiny">载入</button><button class="btn tiny danger">删除</button></div>';
      info.children[0].textContent = it.name;
      info.children[1].textContent = sizeName(it.n) + ' · ' + frames.length + ' 帧 · ' + new Date(it.ts).toLocaleDateString('zh-CN');
      const [bl, bd] = info.querySelectorAll('button');
      bl.onclick = () => { applyArt(it.n, frames, clamp(+it.fps || 8, 1, 24), it.name); closeModal(); toast('已载入「' + it.name + '」'); };
      bd.onclick = () => { writeGallery(readGallery().filter((x) => x.id !== it.id)); renderGallery(); };
      card.append(cv, info); box.appendChild(card);
    });
  }

  /* ---------- 导出 ---------- */
  const SCALES = [1, 2, 4, 8, 10, 12, 16, 20, 24, 32, 48, 64];
  let exTab = 'png';
  function fillScaleSelect(sel, list, def) {
    const prev = +sel.value; sel.textContent = '';
    list.forEach((s) => { const o = document.createElement('option'); o.value = s; o.textContent = s + '×'; sel.appendChild(o); });
    sel.value = list.includes(prev) ? prev : def;
  }
  function pngScales() {
    const cnt = $('pngSheet').checked ? S.frames.length : 1;
    return SCALES.filter((s) => S.n * s <= 2048 && S.n * s * cnt <= 8192);
  }
  function openExport() {
    const multi = S.frames.length > 1;
    $('sheetRow').hidden = !multi; $('cssAnimRow').hidden = !multi;
    $('pngScale').textContent = ''; $('cssScale').textContent = '';
    fillScaleSelect($('pngScale'), pngScales(), pngScales().filter((s) => S.n * s <= 512).pop() || 1);
    fillScaleSelect($('cssScale'), [1, 2, 3, 4, 6, 8, 10, 12, 16], [1, 2, 3, 4, 6, 8, 10, 12, 16].filter((s) => S.n * s <= 256).pop() || 1);
    showTab(exTab);
  }
  function showTab(tab) {
    exTab = tab;
    document.querySelectorAll('#exTabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    ['png', 'svg', 'css'].forEach((k) => { $('tab-' + k).hidden = k !== tab; });
    ({ png: refreshPng, svg: refreshSvg, css: refreshCss })[tab]();
  }
  const sheetOn = () => S.frames.length > 1 && $('pngSheet').checked;
  function refreshPng() {
    fillScaleSelect($('pngScale'), pngScales(), +$('pngScale').value || 1);
    const sc = +$('pngScale').value, cv = X.renderPNG(S.frames, S.n, sc, sheetOn()), pc = $('pngPreview');
    pc.width = cv.width; pc.height = cv.height; pc.getContext('2d').drawImage(cv, 0, 0);
    $('pngInfo').textContent = cv.width + ' × ' + cv.height + ' px · 无损整数倍放大' + (sheetOn() ? ' · ' + S.frames.length + ' 帧精灵表' : '');
  }
  function svgText() { return C.toSVG(cur(), S.n, Math.max(1, Math.floor(512 / S.n))); }
  function refreshSvg() { const s = svgText(); $('svgCode').value = s; $('svgPreview').innerHTML = s; }
  function cssText() {
    const sc = +$('cssScale').value || 1;
    return $('cssAnim').checked && S.frames.length > 1 ? C.cssAnimated(S.frames, S.n, sc, S.fps, 'pxa') : C.cssStatic(cur(), S.n, sc);
  }
  function refreshCss() {
    const code = cssText(); $('cssCode').value = code; $('cssPreview').innerHTML = code;
    const shadows = (code.match(/px \d+px #|px \d+px [a-z]/g) || []).length;
    $('cssInfo').textContent = '约 ' + shadows + ' 个 box-shadow · ' + (code.length / 1024).toFixed(1) + ' KB · 单个 <div> 标签，粘贴到任意 HTML 即可显示';
  }
  const stamp = () => sizeLabel();
  const trackExport = (format) => track('pixel_artwork_saved', { size: sizeLabel(), frames: S.frames.length, format });

  $('exTabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) showTab(b.dataset.tab); });
  $('pngScale').onchange = refreshPng; $('pngSheet').onchange = refreshPng;
  $('cssScale').onchange = refreshCss; $('cssAnim').onchange = refreshCss;
  $('dlPng').onclick = async () => {
    try {
      const blob = await X.canvasBlob(X.renderPNG(S.frames, S.n, +$('pngScale').value, sheetOn()));
      X.download(blob, 'pixelverse-' + stamp() + (sheetOn() ? '-sheet' : '') + '.png');
      toast('PNG 已开始下载'); trackExport('png');
    } catch (err) { toast('PNG 导出失败：' + err.message); }
  };
  $('dlSvg').onclick = () => { X.download(svgText(), 'pixelverse-' + stamp() + '.svg', 'image/svg+xml'); toast('SVG 已开始下载'); trackExport('svg'); };
  async function copyFrom(id, format) {
    const ta = $(id), mode = await X.copyText(ta.value, ta);
    toast(mode === 'manual' ? '已选中代码，请按 Ctrl/⌘+C 手动复制' : '已复制到剪贴板');
    if (mode === 'manual') { ta.focus(); ta.select(); }
    trackExport(format);
  }
  $('cpSvg').onclick = () => copyFrom('svgCode', 'svg');
  $('cpCss').onclick = () => copyFrom('cssCode', 'css');

  /* ---------- 自动存档 ---------- */
  function scheduleAutosave() { clearTimeout(saveTimer); saveTimer = setTimeout(autosave, 700); }
  function autosave() {
    try { localStorage.setItem(KEY_AUTO, JSON.stringify({ n: S.n, fps: S.fps, name: S.name, frames: S.frames.map(C.encodeFrame) })); } catch (e) { /* 空间不足则放弃 */ }
  }
  function loadAuto() {
    try {
      const o = JSON.parse(localStorage.getItem(KEY_AUTO));
      if (!o || ![16, 32, 48].includes(o.n) || !Array.isArray(o.frames) || !o.frames.length) return false;
      const frames = o.frames.map((s) => C.decodeFrame(s, o.n));
      if (frames.includes(null)) return false;
      S.n = o.n; S.frames = frames; S.cur = 0; S.fps = clamp(+o.fps || 8, 1, 24); S.name = o.name || '';
      return true;
    } catch (e) { return false; }
  }

  /* ---------- 初始化 ---------- */
  function init() {
    // 调色板
    const pal = $('palette'); PALETTE.forEach((h) => pal.appendChild(swatch(h)));
    document.addEventListener('click', (e) => {
      const b = e.target.closest('#palette button, #recent button');
      if (b) pickColor(C.hexToPix(b.dataset.c));
    });
    $('customColor').addEventListener('input', (e) => { const p = C.hexToPix(e.target.value); pickColor(p); addRecent(p); });

    // 工具栏
    $('tools').addEventListener('click', (e) => {
      const b = e.target.closest('.tool[data-tool]'); if (b) { setTool(b.dataset.tool); b.blur(); }
    });
    $('tgFilled').onclick = () => {
      S.filled = !S.filled; $('tgFilled').classList.toggle('active', S.filled); $('tgFilledLabel').textContent = S.filled ? '实心' : '空心';
    };
    $('tgMirrorH').onclick = () => toggleMirror('h'); $('tgMirrorV').onclick = () => toggleMirror('v');
    $('btnClear').onclick = () => { pushUndo(); cur().fill(0); touch(); toast('已清空当前帧，可撤销'); };

    // 顶栏
    $('btnUndo').onclick = undo; $('btnRedo').onclick = redo;
    $('sizeSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setSize(+b.dataset.size); });
    $('btnTemplates').onclick = () => openModal('templates');
    $('btnGallery').onclick = () => openModal('gallery');
    $('btnExport').onclick = () => openModal('export');
    $('btnSave').onclick = saveGallery; $('gSave').onclick = saveGallery;
    $('artName').addEventListener('input', (e) => { S.name = e.target.value; scheduleAutosave(); });

    // 缩放 / 网格
    $('zIn').onclick = () => zoomAt(1.25, cssW / 2, cssH / 2, true);
    $('zOut').onclick = () => zoomAt(0.8, cssW / 2, cssH / 2, true);
    $('zFit').onclick = fit; $('tgGrid').onclick = toggleGrid;

    // 帧
    $('fAdd').onclick = () => addFrame(false); $('fDup').onclick = () => addFrame(true); $('fDel').onclick = delFrame;
    $('tgOnion').onclick = toggleOnion;
    $('frameStrip').addEventListener('click', (e) => { const b = e.target.closest('.frame'); if (b) selectFrame(+b.dataset.i); });
    $('btnPlay').onclick = togglePlay;
    $('fps').addEventListener('input', (e) => { S.fps = +e.target.value; $('fpsVal').textContent = S.fps; scheduleAutosave(); });

    // 首次访问载入赛博黑猫；之后恢复自动存档
    const restored = loadAuto();
    if (!restored) { const d = C.decodeTemplate(TPL[0]); S.n = d.n; S.frames = d.frames; S.fps = d.fps; S.name = TPL[0].name + ' 二创'; }
    $('fps').value = S.fps; $('fpsVal').textContent = S.fps; $('artName').value = S.name;
    paint($('logo'), C.decodeTemplate(TPL[0]).frames[0], 16);
    setColor(S.color); setTool('pencil'); $('tgGrid').classList.toggle('on', S.grid);
    structural(false);
    new ResizeObserver(resizeStage).observe($('stageWrap'));
    resizeStage(); fit();
    requestAnimationFrame(loop);
    window.addEventListener('pagehide', autosave);
    document.addEventListener('visibilitychange', () => { if (document.hidden) autosave(); });
  }
  init();
})();
