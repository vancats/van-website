/* 喵星街机厅 · 公共内核：注册表 / 工具 / WebAudio 8-bit 合成音效 / 本地存档 / 遥测封装 */
(function () {
  'use strict';
  var W = typeof window !== 'undefined' ? window : globalThis;
  var A = (W.Arcade = W.Arcade || { games: {}, order: [] });

  A.register = function (def) {
    A.games[def.id] = def;
    if (A.order.indexOf(def.id) < 0) A.order.push(def.id);
  };

  /* ---------- 工具 ---------- */
  var U = (A.util = {
    TAU: Math.PI * 2,
    clamp: function (v, a, b) { return v < a ? a : v > b ? b : v; },
    lerp: function (a, b, t) { return a + (b - a) * t; },
    rand: function (a, b) { return a + Math.random() * (b - a); },
    randInt: function (a, b) { return Math.floor(a + Math.random() * (b - a + 1)); },
    choice: function (arr) { return arr[Math.floor(Math.random() * arr.length)]; },
    easeOut: function (t) { return 1 - Math.pow(1 - t, 3); },
    hex2rgb: function (h) {
      h = h.replace('#', '');
      return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
    },
    mix: function (c1, c2, t) {
      var a = U.hex2rgb(c1), b = U.hex2rgb(c2);
      return 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * t) + ',' + Math.round(a[1] + (b[1] - a[1]) * t) + ',' + Math.round(a[2] + (b[2] - a[2]) * t) + ')';
    },
    rrect: function (ctx, x, y, w, h, r) {
      r = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    },
    font: function (px, weight) {
      return (weight || 'bold') + ' ' + px + 'px "PingFang SC","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif';
    },
    pad: function (n, l) { n = String(n); while (n.length < l) n = '0' + n; return n; },
    fmtTime: function (ms) {
      var s = Math.floor(ms / 1000), m = Math.floor(s / 60), h = Math.floor(m / 60);
      return h ? h + '时' + (m % 60) + '分' : m ? m + '分' + (s % 60) + '秒' : s + '秒';
    }
  });

  /* ---------- 遥测（独立运行时绝不报错） ---------- */
  A.track = function (name, payload) {
    try { W.VanProbe?.track(name, payload || {}); } catch (e) { /* 静默 */ }
  };

  /* ---------- WebAudio 8-bit 合成器 ---------- */
  var Sound = (A.sound = {
    enabled: true, ctx: null, master: null, last: {},
    unlock: function () {
      try {
        if (!this.ctx) {
          var AC = W.AudioContext || W.webkitAudioContext;
          if (!AC) return;
          this.ctx = new AC();
          this.master = this.ctx.createGain();
          this.master.gain.value = 0.32;
          this.master.connect(this.ctx.destination);
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
      } catch (e) { /* 无音频环境 */ }
    },
    tone: function (f, dur, type, vol, to, delay) {
      if (!this.enabled || !this.ctx) return;
      var c = this.ctx, t = c.currentTime + (delay || 0);
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || 'square';
      o.frequency.setValueAtTime(f, t);
      if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
      g.gain.setValueAtTime(vol == null ? 0.2 : vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.02);
    },
    noise: function (dur, vol, delay) {
      if (!this.enabled || !this.ctx) return;
      var c = this.ctx, t = c.currentTime + (delay || 0), n = Math.floor(c.sampleRate * dur);
      var buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      var s = c.createBufferSource(), g = c.createGain();
      s.buffer = buf; g.gain.value = vol || 0.2;
      s.connect(g); g.connect(this.master); s.start(t);
    },
    play: function (name, k) {
      if (!this.enabled || !this.ctx) return;
      var now = performance.now();
      if (this.last[name] && now - this.last[name] < 28) return;
      this.last[name] = now;
      var T = this.tone.bind(this), N = this.noise.bind(this);
      switch (name) {
        case 'jump': T(330, 0.12, 'square', 0.16, 700); break;
        case 'jump2': T(520, 0.12, 'square', 0.16, 1040); break;
        case 'slide': N(0.14, 0.12); T(220, 0.14, 'sawtooth', 0.08, 90); break;
        case 'coin': var m = 1 + Math.min(k || 0, 24) * 0.035; T(988 * m, 0.06, 'square', 0.13); T(1319 * m, 0.1, 'square', 0.13, null, 0.055); break;
        case 'hit': N(0.28, 0.28); T(170, 0.3, 'sawtooth', 0.22, 40); break;
        case 'die': T(440, 0.15, 'square', 0.2, 300); T(300, 0.15, 'square', 0.2, 200, 0.15); T(200, 0.4, 'square', 0.2, 60, 0.3); break;
        case 'bounce': T(240, 0.05, 'square', 0.14, 180); break;
        case 'brick': T(480 + (k || 0) * 40, 0.07, 'square', 0.14, 700 + (k || 0) * 40); break;
        case 'power': T(523, 0.07, 'square', 0.15); T(659, 0.07, 'square', 0.15, null, 0.07); T(784, 0.07, 'square', 0.15, null, 0.14); T(1047, 0.14, 'square', 0.15, null, 0.21); break;
        case 'laser': T(1400, 0.1, 'sawtooth', 0.08, 300); break;
        case 'merge': T(280 + (k || 0) * 30, 0.1, 'triangle', 0.24, 640 + (k || 0) * 40); break;
        case 'move': T(170, 0.04, 'triangle', 0.1, 130); break;
        case 'bump': T(110, 0.06, 'square', 0.1, 80); break;
        case 'tick': T(880, 0.04, 'square', 0.08); break;
        case 'start': T(392, 0.08, 'square', 0.15); T(523, 0.08, 'square', 0.15, null, 0.08); T(659, 0.08, 'square', 0.15, null, 0.16); T(784, 0.2, 'square', 0.15, null, 0.24); break;
        case 'clear': T(523, 0.1, 'square', 0.16); T(659, 0.1, 'square', 0.16, null, 0.1); T(784, 0.1, 'square', 0.16, null, 0.2); T(1047, 0.1, 'square', 0.16, null, 0.3); T(784, 0.1, 'square', 0.16, null, 0.4); T(1047, 0.3, 'square', 0.16, null, 0.5); break;
        case 'highscore': T(659, 0.1, 'triangle', 0.22); T(784, 0.1, 'triangle', 0.22, null, 0.1); T(988, 0.1, 'triangle', 0.22, null, 0.2); T(1319, 0.35, 'triangle', 0.22, null, 0.3); break;
        case 'lose': T(300, 0.2, 'sawtooth', 0.15, 120); T(180, 0.35, 'sawtooth', 0.15, 50, 0.2); break;
        case 'click': T(660, 0.04, 'square', 0.08); break;
      }
    }
  });

  /* ---------- 本地存档（高分榜 / 生涯统计 / 设置） ---------- */
  var KEY = 'vancats_arcade_v1';
  function load() {
    try {
      var d = JSON.parse(W.localStorage.getItem(KEY));
      if (d && typeof d === 'object') return d;
    } catch (e) { /* 无存储或损坏 */ }
    return {};
  }
  var data = load();
  data.nick = data.nick || '无名猫';
  data.settings = data.settings || { crt: true, sound: true };
  data.scores = data.scores || {};
  data.stats = data.stats || { plays: 0, totalScore: 0, timeMs: 0, games: {} };

  A.store = {
    data: data,
    save: function () { try { W.localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* 配额满/隐私模式 */ } },
    gameStat: function (id) {
      var g = data.stats.games[id];
      if (!g) g = data.stats.games[id] = { plays: 0, best: 0, timeMs: 0, clears: 0, maxCombo: 0 };
      return g;
    },
    top: function (id) { return data.scores[id] || []; },
    best: function (id) { var t = data.scores[id]; return t && t.length ? t[0].score : 0; },
    addPlay: function (id) { data.stats.plays++; this.gameStat(id).plays++; this.save(); },
    addClear: function (id) { this.gameStat(id).clears++; this.save(); },
    addTime: function (id, ms) { data.stats.timeMs += ms; this.gameStat(id).timeMs += ms; },
    /* 返回 { rank(1 起, 未上榜为 0), isBest } */
    addScore: function (id, rec) {
      var list = (data.scores[id] = data.scores[id] || []);
      var prevBest = list.length ? list[0].score : 0;
      var g = this.gameStat(id);
      data.stats.totalScore += rec.score;
      g.best = Math.max(g.best, rec.score);
      g.maxCombo = Math.max(g.maxCombo, rec.combo || 0);
      var rank = 0;
      if (rec.score > 0) {
        list.push(rec);
        list.sort(function (a, b) { return b.score - a.score; });
        if (list.length > 10) list.length = 10;
        var i = list.indexOf(rec);
        rank = i >= 0 ? i + 1 : 0;
      }
      this.save();
      return { rank: rank, isBest: rec.score > 0 && rec.score > prevBest };
    },
    setNick: function (n) { data.nick = (n || '').trim().slice(0, 10) || '无名猫'; this.save(); }
  };

  /* 本地/线上环境判定：用于返回主站与草坪保卫战入口 */
  A.isLocalHost = function () {
    var h = (W.location && W.location.hostname) || '';
    return !h || h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || /\.local$/.test(h) ||
      /^(10|192\.168)\./.test(h) || W.location.protocol === 'file:';
  };
})();
