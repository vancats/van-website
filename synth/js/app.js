'use strict';
// 喵波音序实验室 —— 纯 WebAudio 合成，零采样零依赖
(() => {
  const $ = (s) => document.querySelector(s);
  const STEPS = 16;
  const DRUMS = [
    { id: 'kick', name: 'Kick', cn: '底鼓' },
    { id: 'snare', name: 'Snare', cn: '军鼓' },
    { id: 'hat', name: 'Hi-Hat', cn: '镲片' },
    { id: 'clap', name: 'Cyber Clap', cn: '拍手' },
  ];
  // A 小调五声音阶：任意组合都不会出现刺耳半音冲突
  const NOTES = [220, 261.63, 293.66, 329.63, 392, 440];
  const NOTE_NAMES = ['A3', 'C4', 'D4', 'E4', 'G4', 'A4'];
  const INSTRUMENTS = [
    { id: 'saw', name: 'Synthwave 锯齿波' },
    { id: 'epiano', name: '温暖 Lo-Fi 电钢' },
    { id: 'chip', name: '8-bit 芯片音' },
    { id: 'meow', name: '喵音 Meow Lead 🐱' },
  ];
  const KEYS = [
    ['a', 'C', 261.63], ['s', 'D', 293.66], ['d', 'E', 329.63], ['f', 'F', 349.23],
    ['g', 'G', 392], ['h', 'A', 440], ['j', 'B', 493.88], ['k', 'C', 523.25],
  ];
  const AMBIENT = [
    { id: 'rain', icon: '🌧️', name: '雨打窗棂' },
    { id: 'waves', icon: '🌊', name: '博斯普鲁斯海浪' },
    { id: 'fire', icon: '🔥', name: '深夜篝火噼啪' },
    { id: 'noise', icon: '🟤', name: '温暖粉红/棕噪音' },
  ];

  // 预设：鼓轨用 x/. 字符串，旋律为每步音阶序号（-1 为休止）
  const PRESETS = [
    { name: '博斯普鲁斯夜风', bpm: 92, swing: 20, inst: 1, amb: { waves: 35 },
      drums: ['x.......x.x.....', '....x.......x...', '..x...x...x...x.', '...............x'],
      mel: [0, -1, 2, -1, 3, -1, 2, -1, 4, -1, 3, 2, -1, 1, -1, -1] },
    { name: '东京雨夜 Lo-Fi', bpm: 78, swing: 35, inst: 1, amb: { rain: 45 },
      drums: ['x.....x...x.....', '....x.......x...', 'x.x.x.x.x.x.x.x.', '................'],
      mel: [-1, 3, -1, -1, 2, -1, 1, -1, -1, 0, -1, 2, -1, -1, 1, -1] },
    { name: '赛博猫巡航', bpm: 118, swing: 0, inst: 3, amb: {},
      drums: ['x...x...x...x...', '....x.......x...', '..x...x...x...x.', '....x.......x..x'],
      mel: [0, -1, 0, 2, -1, 3, -1, 2, 0, -1, 0, 4, -1, 3, 2, -1] },
    { name: '深空冥想', bpm: 64, swing: 10, inst: 0, amb: { waves: 25, noise: 20 },
      drums: ['x...............', '................', '......x.......x.', '................'],
      mel: [0, -1, -1, -1, 3, -1, -1, -1, 4, -1, -1, -1, 2, -1, -1, -1] },
    { name: '极客冲刺', bpm: 150, swing: 0, inst: 2, amb: {},
      drums: ['x..x..x.x..x..x.', '....x.......x...', 'xxxxxxxxxxxxxxxx', '............x.x.'],
      mel: [0, 2, 3, 5, 3, 2, 0, 2, 1, 3, 4, 5, 4, 3, 1, 3] },
  ];

  const blank = (n) => Array.from({ length: n }, () => new Array(STEPS).fill(false));
  const state = { drums: blank(4), mel: blank(6), bpm: 100, swing: 0, inst: 0, preset: '自定义' };
  const ambVol = { rain: 0, waves: 0, fire: 0, noise: 0 };
  const activeSteps = () => [...state.drums, ...state.mel].flat().filter(Boolean).length;
  const track = (preset) => window.VanProbe?.track('synth_beat_created', { bpm: state.bpm, preset, activeSteps: activeSteps() });

  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
  }

  /* ---------------- 音频引擎 ---------------- */
  let ac, master, seqBus, ambBus, analyser, recDest, buf;
  const ambGain = {};

  function ensureAudio() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { toast('当前浏览器不支持 WebAudio 😿'); return null; }
      ac = new AC();
      master = ac.createGain(); master.gain.value = 0.9;
      const comp = ac.createDynamicsCompressor();
      analyser = ac.createAnalyser(); analyser.fftSize = 512; analyser.smoothingTimeConstant = 0.82;
      seqBus = ac.createGain(); seqBus.gain.value = $('#seqVol').value / 100;
      ambBus = ac.createGain();
      seqBus.connect(master); ambBus.connect(master);
      master.connect(comp); comp.connect(analyser); analyser.connect(ac.destination);
      if (ac.createMediaStreamDestination) { recDest = ac.createMediaStreamDestination(); analyser.connect(recDest); }
      buf = { white: makeNoise('white'), pink: makeNoise('pink'), brown: makeNoise('brown') };
      setupAmbient();
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }

  function makeNoise(type) {
    const len = ac.sampleRate * 3, b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (type === 'white') d[i] = w;
      else if (type === 'pink') { // Paul Kellet 粉红噪声滤波
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
      } else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    }
    return b;
  }

  const env = (g, t, peak, dur, atk = 0.002) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  };
  const filt = (type, freq, q = 1) => { const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; return f; };
  function noiseBurst(t, dur, chain, out) {
    const s = ac.createBufferSource(); s.buffer = buf.white;
    let node = s; for (const n of chain) { node.connect(n); node = n; }
    node.connect(out); s.start(t, Math.random() * 2, dur + 0.05);
  }

  const DRUM_FN = {
    kick(t, out) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
      env(g, t, 1, 0.45); o.connect(g).connect(out); o.start(t); o.stop(t + 0.5);
    },
    snare(t, out) {
      const g = ac.createGain(); env(g, t, 0.5, 0.18); g.connect(out);
      noiseBurst(t, 0.2, [filt('highpass', 1200)], g);
      const o = ac.createOscillator(), og = ac.createGain(); o.type = 'triangle'; o.frequency.value = 190;
      env(og, t, 0.35, 0.1); o.connect(og).connect(out); o.start(t); o.stop(t + 0.15);
    },
    hat(t, out) {
      const g = ac.createGain(); env(g, t, 0.22, 0.05); g.connect(out);
      noiseBurst(t, 0.06, [filt('highpass', 7500)], g);
    },
    clap(t, out) {
      const g = ac.createGain(); g.connect(out);
      [0, 0.012, 0.024].forEach((o) => { g.gain.setValueAtTime(0.6, t + o); g.gain.exponentialRampToValueAtTime(0.05, t + o + 0.01); });
      g.gain.setValueAtTime(0.5, t + 0.034); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      noiseBurst(t, 0.25, [filt('bandpass', 1400, 1.2)], g);
    },
  };

  function playNote(freq, t, dur, inst, out) {
    const g = ac.createGain(), f = ac.createBiquadFilter(), oscs = [];
    f.connect(g); g.connect(out);
    const osc = (type, fr, detune = 0) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = fr; o.detune.value = detune; o.connect(f); oscs.push(o); return o; };
    if (inst === 'saw') {
      osc('sawtooth', freq, -8); osc('sawtooth', freq, 8);
      f.type = 'lowpass'; f.Q.value = 4;
      f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(700, t + dur + 0.2);
      env(g, t, 0.16, dur + 0.3, 0.01);
    } else if (inst === 'epiano') {
      osc('sine', freq); osc('triangle', freq * 2, 4);
      f.type = 'lowpass'; f.frequency.value = 2000;
      env(g, t, 0.28, dur + 0.7, 0.005);
    } else if (inst === 'chip') {
      osc('square', freq);
      f.type = 'lowpass'; f.frequency.value = 6000;
      env(g, t, 0.1, Math.max(0.08, dur * 0.9), 0.002);
    } else { // 喵：音高先上扬再回落 + 共振峰扫频 "me-ow"
      const o = osc('sawtooth', freq);
      o.frequency.setValueAtTime(freq * 0.82, t);
      o.frequency.exponentialRampToValueAtTime(freq * 1.05, t + 0.08);
      o.frequency.exponentialRampToValueAtTime(freq * 0.9, t + dur + 0.15);
      f.type = 'bandpass'; f.Q.value = 3.5;
      f.frequency.setValueAtTime(650, t); f.frequency.exponentialRampToValueAtTime(1900, t + 0.08);
      f.frequency.exponentialRampToValueAtTime(800, t + dur + 0.15);
      env(g, t, 0.45, dur + 0.22, 0.03);
    }
    oscs.forEach((o) => { o.start(t); o.stop(t + dur + 0.9); });
  }

  /* ---------------- 环境音 ---------------- */
  function loop(b) { const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.start(); return s; }
  function setupAmbient() {
    AMBIENT.forEach(({ id }) => { const g = ac.createGain(); g.gain.value = ambVol[id] / 100; g.connect(ambBus); ambGain[id] = g; });
    // 雨：带通白噪 + 随机水滴
    loop(buf.white).connect(filt('highpass', 500)).connect(filt('lowpass', 5000)).connect(scale(0.35)).connect(ambGain.rain);
    // 海浪：棕噪 + 慢速 LFO 调制涌动
    const amp = ac.createGain(); amp.gain.value = 0.55;
    const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.09; lg.gain.value = 0.45;
    lfo.connect(lg).connect(amp.gain); lfo.start();
    loop(buf.brown).connect(filt('lowpass', 650)).connect(amp).connect(ambGain.waves);
    // 篝火：低频轰鸣 + 随机噼啪
    loop(buf.brown).connect(filt('lowpass', 260)).connect(scale(0.7)).connect(ambGain.fire);
    // 温暖噪音：粉红 + 棕混合
    const warm = filt('lowpass', 1400);
    loop(buf.pink).connect(scale(0.5)).connect(warm); loop(buf.brown).connect(scale(0.6)).connect(warm);
    warm.connect(ambGain.noise);
    setInterval(ambientTick, 40);
  }
  function scale(v) { const g = ac.createGain(); g.gain.value = v; return g; }
  function ambientTick() {
    if (!ac || ac.state !== 'running') return;
    const t = ac.currentTime + 0.01;
    if (ambVol.rain > 0 && Math.random() < 0.55) {
      const g = ac.createGain(); env(g, t, 0.05 + Math.random() * 0.35, 0.03); g.connect(ambGain.rain);
      noiseBurst(t, 0.03, [filt('bandpass', 2500 + Math.random() * 4000, 8)], g);
    }
    if (ambVol.fire > 0 && Math.random() < 0.2) {
      const g = ac.createGain(), d = 0.004 + Math.random() * 0.015; env(g, t, 0.2 + Math.random() * 0.8, d, 0.001); g.connect(ambGain.fire);
      noiseBurst(t, d, [filt(Math.random() < 0.8 ? 'highpass' : 'bandpass', Math.random() < 0.8 ? 1800 : 600)], g);
    }
  }

  /* ---------------- 调度器（lookahead） ---------------- */
  let playing = false, step = 0, nextTime = 0, timer = 0, nowStep = -1, pulse = 0;
  const queue = [];
  const stepDur = () => 60 / state.bpm / 4;

  function scheduleStep(i, t) {
    const tt = t + (i % 2 ? stepDur() * state.swing / 100 * 0.5 : 0);
    DRUMS.forEach((d, r) => state.drums[r][i] && DRUM_FN[d.id](tt, seqBus));
    const inst = INSTRUMENTS[state.inst].id;
    state.mel.forEach((row, r) => row[i] && playNote(NOTES[r], tt, stepDur() * 1.6, inst, seqBus));
    queue.push({ i, t: tt, kick: state.drums[0][i] });
  }
  function scheduler() {
    while (nextTime < ac.currentTime + 0.12) {
      scheduleStep(step, nextTime);
      nextTime += stepDur(); step = (step + 1) % STEPS;
    }
  }
  function start() {
    if (!ensureAudio()) return;
    playing = true; step = 0; nextTime = ac.currentTime + 0.06; queue.length = 0;
    scheduler(); timer = setInterval(scheduler, 25);
    $('#play').textContent = '⏸ 停止'; $('#play').setAttribute('aria-pressed', 'true');
  }
  function stop() {
    playing = false; clearInterval(timer); queue.length = 0; setNow(-1);
    $('#play').textContent = '▶ 播放'; $('#play').setAttribute('aria-pressed', 'false');
  }

  /* ---------------- 音序器 UI ---------------- */
  const grid = $('#grid'), cells = []; // cells[row][step]，row 0-3 鼓，4-9 旋律（4 = 最高音）
  function buildGrid() {
    const rows = [
      ...DRUMS.map((d, r) => ({ label: `<b>${d.name}</b> ${d.cn}`, arr: () => state.drums, idx: r, cls: 'drum' })),
      ...NOTE_NAMES.map((n, k) => 5 - k).map((r) => ({ label: `<b>旋律</b> ${NOTE_NAMES[r]}`, arr: () => state.mel, idx: r, cls: 'mel' })),
    ];
    let paint = null;
    rows.forEach((row, ri) => {
      const el = document.createElement('div'); el.className = 'row' + (ri === 4 ? ' sep' : '');
      el.innerHTML = `<div class="row-label">${row.label}</div>`;
      cells[ri] = [];
      for (let c = 0; c < STEPS; c++) {
        const b = document.createElement('button');
        b.className = `cell ${row.cls}${c % 4 === 0 ? ' beat' : ''}`;
        b.setAttribute('aria-label', `${row.cls === 'drum' ? DRUMS[row.idx].name : NOTE_NAMES[row.idx]} 第 ${c + 1} 步`);
        const set = (v) => {
          row.arr()[row.idx][c] = v; state.preset = '自定义'; render();
          if (v && ac) row.cls === 'drum' ? DRUM_FN[DRUMS[row.idx].id](ac.currentTime, seqBus)
            : playNote(NOTES[row.idx], ac.currentTime, 0.2, INSTRUMENTS[state.inst].id, seqBus);
        };
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); paint = !row.arr()[row.idx][c]; set(paint); });
        b.addEventListener('pointerenter', () => { if (paint !== null && row.arr()[row.idx][c] !== paint) set(paint); });
        b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); set(!row.arr()[row.idx][c]); } });
        el.appendChild(b); cells[ri][c] = b;
      }
      row.cell = cells[ri]; grid.appendChild(el);
    });
    window.addEventListener('pointerup', () => { paint = null; });
    grid._rows = rows;
  }
  function render() {
    grid._rows.forEach((row, ri) => row.cell.forEach((b, c) => b.classList.toggle('on', row.arr()[row.idx][c])));
    $('#bpm').value = state.bpm; $('#bpmOut').textContent = state.bpm;
    $('#swing').value = state.swing; $('#swingOut').textContent = state.swing + '%';
    $('#inst').value = state.inst;
    document.querySelectorAll('#presets .btn').forEach((b) => b.classList.toggle('active', b.dataset.name === state.preset));
  }
  function setNow(i) {
    if (nowStep >= 0) cells.forEach((r) => r[nowStep].classList.remove('now'));
    nowStep = i;
    if (i >= 0) cells.forEach((r) => r[i].classList.add('now'));
  }

  /* ---------------- 预设 / 随机 / 分享 ---------------- */
  function applyAmbient(amb) {
    AMBIENT.forEach(({ id }) => setAmb(id, amb[id] || 0));
  }
  function loadPreset(p) {
    state.drums = p.drums.map((s) => [...s].map((ch) => ch === 'x'));
    state.mel = blank(6); p.mel.forEach((r, c) => { if (r >= 0) state.mel[r][c] = true; });
    Object.assign(state, { bpm: p.bpm, swing: p.swing, inst: p.inst, preset: p.name });
    applyAmbient(p.amb); render();
    if (!playing) start();
    track(p.name); toast(`🎵 已载入《${p.name}》`);
  }
  // Bjorklund 欧几里得节奏：k 个击打均匀分布在 n 步上
  function euclid(k, n, rot = 0) {
    return Array.from({ length: n }, (_, i) => ((i + rot) * k) % n < k);
  }
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  function randomize() {
    state.drums = [
      euclid(rnd(3, 5), STEPS),
      euclid(2, STEPS, 4),
      euclid(rnd(6, 12), STEPS, rnd(0, 1)),
      Math.random() < 0.6 ? euclid(rnd(1, 3), STEPS, rnd(1, 7)) : new Array(STEPS).fill(false),
    ];
    if (Math.random() < 0.4) state.drums[1][15] = true; // 偶尔加个军鼓过门
    // 旋律：欧几里得节奏 + 五声音阶上的小步随机游走，从主音出发、回到主音
    const hits = euclid(rnd(5, 9), STEPS, rnd(0, 3));
    state.mel = blank(6);
    let r = Math.random() < 0.5 ? 0 : 2;
    hits.forEach((on, c) => {
      if (!on) return;
      state.mel[r][c] = true;
      r = Math.min(5, Math.max(0, r + [-2, -1, -1, 1, 1, 2, 0][rnd(0, 6)]));
    });
    const last = hits.lastIndexOf(true);
    if (last >= 0) { state.mel.forEach((row) => { row[last] = false; }); state.mel[Math.random() < 0.5 ? 0 : 5][last] = true; }
    Object.assign(state, { bpm: rnd(8, 14) * 10, swing: [0, 10, 20, 30][rnd(0, 3)], inst: rnd(0, 3), preset: '随机灵感' });
    render(); if (!playing) start();
    track('随机灵感'); toast('🎲 新灵感已生成，旋律锁定在五声音阶里～');
  }

  const rowsHex = (rows) => rows.map((r) => r.reduce((v, on, i) => v | (on ? 1 << i : 0), 0).toString(16).padStart(4, '0')).join('');
  const hexRows = (hex) => hex.match(/.{4}/g).map((h) => { const v = parseInt(h, 16); return Array.from({ length: STEPS }, (_, i) => !!(v & (1 << i))); });
  const encode = () => `v1.${state.bpm}.${state.swing}.${state.inst}.${rowsHex([...state.drums, ...state.mel])}`;
  function decode(code) {
    const m = /^v1\.(\d{2,3})\.(\d{1,2})\.([0-3])\.([0-9a-f]{40})$/i.exec(code || '');
    if (!m) return false;
    const rows = hexRows(m[4].toLowerCase());
    Object.assign(state, {
      bpm: Math.min(160, Math.max(60, +m[1])), swing: Math.min(60, +m[2]), inst: +m[3],
      drums: rows.slice(0, 4), mel: rows.slice(4), preset: '分享曲目',
    });
    return true;
  }
  async function share() {
    const url = `${location.origin}${location.pathname}#beat=${encode()}`;
    history.replaceState(null, '', url);
    try { await navigator.clipboard.writeText(url); toast('🔗 分享链接已复制，发给朋友即可重现这首曲子！'); }
    catch { window.prompt('复制下方分享链接：', url); }
    track(state.preset);
  }
  function loadHash() {
    const m = /[#&]beat=([^&]+)/.exec(location.hash);
    if (m && decode(decodeURIComponent(m[1]))) { render(); toast('🎧 已载入分享曲目，点击播放试听'); }
  }

  /* ---------------- 录制 ---------------- */
  let recorder = null, chunks = [];
  function toggleRec() {
    if (recorder) { recorder.stop(); return; }
    if (!ensureAudio()) return;
    if (!recDest || !window.MediaRecorder) { toast('当前浏览器不支持 MediaRecorder 录制'); return; }
    chunks = [];
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported?.(t));
    recorder = new MediaRecorder(recDest.stream, type ? { mimeType: type } : undefined);
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      const ext = /mp4/.test(blob.type) ? 'm4a' : /ogg/.test(blob.type) ? 'ogg' : 'webm';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = `meowsynth-${state.bpm}bpm-${Date.now()}.${ext}`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      recorder = null; $('#rec').classList.remove('on'); $('#rec').textContent = '⏺ 录制导出';
      toast('💾 录音已导出');
    };
    recorder.start(); if (!playing) start();
    $('#rec').classList.add('on'); $('#rec').textContent = '⏹ 停止并下载';
  }

  /* ---------------- 混音台 & 琴键 ---------------- */
  function setAmb(id, v) {
    ambVol[id] = v;
    const input = document.getElementById('amb-' + id);
    if (input) { input.value = v; input.nextElementSibling.textContent = v; }
    if (ambGain[id]) ambGain[id].gain.setTargetAtTime(v / 100, ac.currentTime, 0.15);
  }
  function buildMixer() {
    $('#mixer').innerHTML = AMBIENT.map((a) => `<label class="fader"><span class="ico">${a.icon}</span><span>${a.name}</span>
      <input id="amb-${a.id}" type="range" min="0" max="100" value="0" aria-label="${a.name} 音量"><output>0</output></label>`).join('');
    AMBIENT.forEach(({ id }) => document.getElementById('amb-' + id).addEventListener('input', (e) => { ensureAudio(); setAmb(id, +e.target.value); }));
  }
  function buildKeys() {
    const box = $('#keys');
    KEYS.forEach(([k, n, f]) => {
      const b = document.createElement('button'); b.className = 'key'; b.dataset.key = k;
      b.innerHTML = `<kbd>${k}</kbd><span>${n}</span>`;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); hit(k, f); });
      box.appendChild(b);
    });
    const down = new Set();
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.metaKey || e.ctrlKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      const key = KEYS.find(([k]) => k === e.key.toLowerCase());
      if (key && !down.has(key[0])) { down.add(key[0]); hit(key[0], key[2]); }
      else if (e.code === 'Space' && e.target === document.body) { e.preventDefault(); playing ? stop() : start(); }
    });
    window.addEventListener('keyup', (e) => down.delete(e.key.toLowerCase()));
  }
  function hit(k, f) {
    if (!ensureAudio()) return;
    playNote(f, ac.currentTime, 0.35, INSTRUMENTS[state.inst].id, seqBus);
    pulse = Math.max(pulse, 0.6); burst(8);
    const el = document.querySelector(`.key[data-key="${k}"]`);
    el.classList.add('down'); setTimeout(() => el.classList.remove('down'), 160);
  }

  /* ---------------- 可视化 ---------------- */
  const cv = $('#viz'), g2 = cv.getContext('2d'), parts = [];
  let freq = new Uint8Array(256), wave = new Uint8Array(512);
  function burst(n) {
    const w = cv.width, h = cv.height;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 4;
      parts.push({ x: w / 2, y: h / 2, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, hue: 280 + Math.random() * 120 });
    }
    if (parts.length > 400) parts.splice(0, parts.length - 400);
  }
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = cv.clientWidth * dpr; cv.height = cv.clientHeight * dpr;
  }
  function draw(ts) {
    requestAnimationFrame(draw);
    if (ac) {
      while (queue.length && queue[0].t <= ac.currentTime) {
        const q = queue.shift();
        if (playing) setNow(q.i);
        if (q.kick) { pulse = 1; burst(24); }
      }
    }
    const w = cv.width, h = cv.height, cx = w / 2, cy = h / 2;
    g2.fillStyle = 'rgba(7,5,26,0.3)'; g2.fillRect(0, 0, w, h);
    const base = Math.min(w, h) * 0.22 * (1 + pulse * 0.12) + Math.sin(ts / 700) * 3;
    if (analyser) { analyser.getByteFrequencyData(freq); analyser.getByteTimeDomainData(wave); }
    // 环形频谱（左右镜像）
    const bars = 90;
    g2.lineWidth = Math.max(2, w / 400); g2.lineCap = 'round';
    for (let i = 0; i < bars; i++) {
      const v = freq[Math.floor(i * 1.6)] / 255, len = 4 + v * base * 1.1;
      for (const dir of [1, -1]) {
        const a = -Math.PI / 2 + dir * (i / bars) * Math.PI;
        g2.strokeStyle = `hsla(${300 - i * 1.6 + ts / 60},100%,${55 + v * 20}%,${0.5 + v * 0.5})`;
        g2.beginPath();
        g2.moveTo(cx + Math.cos(a) * base, cy + Math.sin(a) * base);
        g2.lineTo(cx + Math.cos(a) * (base + len), cy + Math.sin(a) * (base + len));
        g2.stroke();
      }
    }
    // 圆形波形
    g2.beginPath(); g2.strokeStyle = 'rgba(63,243,255,0.85)'; g2.lineWidth = 2;
    for (let i = 0; i <= 128; i++) {
      const v = analyser ? (wave[(i * 4) % 512] - 128) / 128 : 0, a = (i / 128) * Math.PI * 2;
      const r = base * 0.78 + v * base * 0.35;
      i ? g2.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : g2.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    g2.closePath(); g2.stroke();
    // 中心光晕
    const grd = g2.createRadialGradient(cx, cy, 0, cx, cy, base * 0.7);
    grd.addColorStop(0, `rgba(255,79,216,${0.25 + pulse * 0.4})`); grd.addColorStop(1, 'rgba(255,79,216,0)');
    g2.fillStyle = grd; g2.beginPath(); g2.arc(cx, cy, base * 0.7, 0, Math.PI * 2); g2.fill();
    g2.font = `${Math.round(base * 0.45)}px system-ui`; g2.textAlign = 'center'; g2.textBaseline = 'middle';
    g2.fillText('🐾', cx, cy);
    // 粒子
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.x += p.vx; p.y += p.vy; p.vx *= 0.985; p.vy *= 0.985; p.life -= 0.012;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      g2.fillStyle = `hsla(${p.hue},100%,65%,${p.life})`;
      g2.beginPath(); g2.arc(p.x, p.y, 2 + p.life * 2, 0, Math.PI * 2); g2.fill();
    }
    pulse *= 0.92;
  }

  /* ---------------- 初始化 ---------------- */
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
    document.querySelectorAll('a[href="https://vancats.me"]').forEach((a) => a.setAttribute('href', '/'));
  }
  $('#inst').innerHTML = INSTRUMENTS.map((x, i) => `<option value="${i}">${x.name}</option>`).join('');
  $('#presets').innerHTML = PRESETS.map((p, i) => `<button class="btn" data-i="${i}" data-name="${p.name}">${p.name}</button>`).join('');
  $('#presets').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) loadPreset(PRESETS[+b.dataset.i]); });
  $('#play').addEventListener('click', () => (playing ? stop() : start()));
  $('#bpm').addEventListener('input', (e) => { state.bpm = +e.target.value; $('#bpmOut').textContent = state.bpm; });
  $('#swing').addEventListener('input', (e) => { state.swing = +e.target.value; $('#swingOut').textContent = state.swing + '%'; });
  $('#inst').addEventListener('change', (e) => { state.inst = +e.target.value; });
  $('#seqVol').addEventListener('input', (e) => { if (seqBus) seqBus.gain.setTargetAtTime(e.target.value / 100, ac.currentTime, 0.05); });
  $('#random').addEventListener('click', randomize);
  $('#clear').addEventListener('click', () => { state.drums = blank(4); state.mel = blank(6); state.preset = '自定义'; render(); });
  $('#share').addEventListener('click', share);
  $('#rec').addEventListener('click', toggleRec);
  window.addEventListener('hashchange', loadHash);
  window.addEventListener('resize', resize);

  buildGrid(); buildMixer(); buildKeys();
  const p0 = PRESETS[2];
  state.drums = p0.drums.map((s) => [...s].map((ch) => ch === 'x'));
  p0.mel.forEach((r, c) => { if (r >= 0) state.mel[r][c] = true; });
  Object.assign(state, { bpm: p0.bpm, inst: p0.inst });
  render(); loadHash(); resize(); requestAnimationFrame(draw);
})();
