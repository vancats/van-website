/* PixelCore：纯函数核心（浏览器 <script> 与 Node import 通用，无 DOM 依赖）
 * 像素格式：Uint32，0 = 透明；否则 0xFF000000 | B<<16 | G<<8 | R（与 canvas ImageData 小端布局一致）。 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PixelCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function pack(r, g, b) { return (0xFF000000 | (b << 16) | (g << 8) | r) >>> 0; }

  function hexToPix(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return 0;
    return pack(parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16));
  }

  function hex2(v) { return (v < 16 ? '0' : '') + v.toString(16); }

  /** 像素 -> 完整 #rrggbb；透明返回 '' */
  function pixToHex(p) {
    if (!p) return '';
    return '#' + hex2(p & 255) + hex2((p >>> 8) & 255) + hex2((p >>> 16) & 255);
  }

  /** 像素 -> 尽量缩写的 CSS 颜色（#abc / #aabbcc） */
  function pixToCss(p) {
    var h = pixToHex(p);
    return h[1] === h[2] && h[3] === h[4] && h[5] === h[6] ? '#' + h[1] + h[3] + h[5] : h;
  }

  function createFrame(n) { return new Uint32Array(n * n); }

  /** BFS 油漆桶（4 邻接）。原地修改，返回被改写的格数。 */
  function floodFill(pix, n, x, y, color) {
    if (x < 0 || y < 0 || x >= n || y >= n) return 0;
    var target = pix[y * n + x];
    if (target === color) return 0;
    var queue = new Int32Array(n * n), head = 0, tail = 0, count = 0;
    pix[y * n + x] = color; queue[tail++] = y * n + x; count++;
    while (head < tail) {
      var i = queue[head++], cx = i % n, cy = (i / n) | 0, j;
      if (cx > 0 && pix[(j = i - 1)] === target) { pix[j] = color; queue[tail++] = j; count++; }
      if (cx < n - 1 && pix[(j = i + 1)] === target) { pix[j] = color; queue[tail++] = j; count++; }
      if (cy > 0 && pix[(j = i - n)] === target) { pix[j] = color; queue[tail++] = j; count++; }
      if (cy < n - 1 && pix[(j = i + n)] === target) { pix[j] = color; queue[tail++] = j; count++; }
    }
    return count;
  }

  /** Bresenham 直线，返回 [[x,y],...] */
  function linePoints(x0, y0, x1, y1) {
    var pts = [], dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    var sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx + dy;
    for (;;) {
      pts.push([x0, y0]);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
    return pts;
  }

  function rectPoints(x0, y0, x1, y1, filled) {
    var xa = Math.min(x0, x1), xb = Math.max(x0, x1), ya = Math.min(y0, y1), yb = Math.max(y0, y1), pts = [];
    for (var y = ya; y <= yb; y++) for (var x = xa; x <= xb; x++) {
      if (filled || x === xa || x === xb || y === ya || y === yb) pts.push([x, y]);
    }
    return pts;
  }

  /** 镜像展开：返回去重后的点集（含原点） */
  function mirrorPoints(x, y, n, mh, mv) {
    var pts = [[x, y]];
    if (mh) pts.push([n - 1 - x, y]);
    if (mv) pts.push([x, n - 1 - y]);
    if (mh && mv) pts.push([n - 1 - x, n - 1 - y]);
    var seen = {}, out = [];
    for (var i = 0; i < pts.length; i++) {
      var k = pts[i][0] + ',' + pts[i][1];
      if (!seen[k]) { seen[k] = 1; out.push(pts[i]); }
    }
    return out;
  }

  /** 画布尺寸转换：居中对齐，放大补透明，缩小居中裁切 */
  function resizeFrame(pix, from, to) {
    var out = createFrame(to), off = Math.floor((to - from) / 2);
    for (var y = 0; y < from; y++) for (var x = 0; x < from; x++) {
      var nx = x + off, ny = y + off;
      if (nx >= 0 && ny >= 0 && nx < to && ny < to) out[ny * to + nx] = pix[y * from + x];
    }
    return out;
  }

  /** 单帧 -> box-shadow 列表字符串（(0,0) 像素由元素自身 background 承担，因 box-shadow 不绘制到元素盒内） */
  function boxShadowParts(pix, n, scale) {
    var parts = [], bg = pix[0] ? pixToCss(pix[0]) : 'transparent';
    for (var i = 1; i < pix.length; i++) {
      if (!pix[i]) continue;
      parts.push(((i % n) * scale) + 'px ' + (((i / n) | 0) * scale) + 'px ' + pixToCss(pix[i]));
    }
    return { shadow: parts.join(','), bg: bg, count: parts.length };
  }

  function boxShadow(pix, n, scale) { return boxShadowParts(pix, n, scale).shadow; }

  /** 单标签 CSS 像素画：一个 <div>，所有像素都在 box-shadow 里 */
  function cssStatic(pix, n, scale) {
    var b = boxShadowParts(pix, n, scale), reserve = (n - 1) * scale;
    return '<div style="width:' + scale + 'px;height:' + scale + 'px;background:' + b.bg +
      ';margin:0 ' + reserve + 'px ' + reserve + 'px 0;box-shadow:' + (b.shadow || 'none') + '"></div>';
  }

  /** 动画版：单标签 + 一段 @keyframes（step-end 逐帧切换 box-shadow） */
  function cssAnimated(frames, n, scale, fps, name) {
    name = name || 'pxa';
    var cnt = frames.length, dur = +(cnt / Math.max(1, fps)).toFixed(3), reserve = (n - 1) * scale, kf = [];
    for (var f = 0; f < cnt; f++) {
      var b = boxShadowParts(frames[f], n, scale);
      kf.push(+(f * 100 / cnt).toFixed(3) + '%{background:' + b.bg + ';box-shadow:' + (b.shadow || 'none') + '}');
    }
    return '<style>@keyframes ' + name + '{' + kf.join('') + '}</style>\n' +
      '<div style="width:' + scale + 'px;height:' + scale + 'px;margin:0 ' + reserve + 'px ' + reserve +
      'px 0;animation:' + name + ' ' + dur + 's step-end infinite"></div>';
  }

  /** SVG：先横向合并同色连续像素，再纵向合并同 x/宽/色的相邻行；crispEdges 防抗锯齿缝 */
  function svgRects(pix, n) {
    var rects = [], open = {};
    for (var y = 0; y < n; y++) {
      var next = {}, x = 0;
      while (x < n) {
        var c = pix[y * n + x];
        if (!c) { x++; continue; }
        var x2 = x + 1;
        while (x2 < n && pix[y * n + x2] === c) x2++;
        var key = x + ',' + (x2 - x) + ',' + c, r = open[key];
        if (r) r.h++; else { r = { x: x, y: y, w: x2 - x, h: 1, c: c }; rects.push(r); }
        next[key] = r; x = x2;
      }
      open = next;
    }
    return rects;
  }

  function toSVG(pix, n, scale) {
    var rects = svgRects(pix, n), s = Math.max(1, scale | 0), out = [];
    for (var i = 0; i < rects.length; i++) {
      var r = rects[i];
      out.push('<rect x="' + r.x + '" y="' + r.y + '" width="' + r.w + '" height="' + r.h + '" fill="' + pixToCss(r.c) + '"/>');
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + n + ' ' + n + '" width="' + n * s + '" height="' + n * s +
      '" shape-rendering="crispEdges">' + out.join('') + '</svg>';
  }

  /** RLE 编码（画廊/自动保存）："12*_,3*ff00aa" */
  function encodeFrame(pix) {
    var out = [], i = 0;
    while (i < pix.length) {
      var j = i + 1;
      while (j < pix.length && pix[j] === pix[i]) j++;
      out.push((j - i) + '*' + (pix[i] ? pixToHex(pix[i]).slice(1) : '_'));
      i = j;
    }
    return out.join(',');
  }

  function decodeFrame(str, n) {
    var pix = createFrame(n), pos = 0, parts = String(str || '').split(',');
    for (var k = 0; k < parts.length; k++) {
      var m = /^(\d+)\*(_|[0-9a-fA-F]{6})$/.exec(parts[k]);
      if (!m) return null;
      var len = +m[1], c = m[2] === '_' ? 0 : hexToPix(m[2]);
      if (pos + len > pix.length) return null;
      if (c) pix.fill(c, pos, pos + len);
      pos += len;
    }
    return pos === pix.length ? pix : null;
  }

  /** 模板解码：palette 为 {字符: '#hex'}，'.' 恒为透明 */
  function decodeTemplate(t) {
    var n = t.size, pal = {}, k;
    for (k in t.palette) pal[k] = hexToPix(t.palette[k]);
    var frames = t.frames.map(function (rows) {
      var pix = createFrame(n);
      for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
        var ch = rows[y][x];
        pix[y * n + x] = ch === '.' || !(ch in pal) ? 0 : pal[ch];
      }
      return pix;
    });
    return { n: n, frames: frames, fps: t.fps || 6 };
  }

  return {
    pack: pack, hexToPix: hexToPix, pixToHex: pixToHex, pixToCss: pixToCss, createFrame: createFrame,
    floodFill: floodFill, linePoints: linePoints, rectPoints: rectPoints, mirrorPoints: mirrorPoints,
    resizeFrame: resizeFrame, boxShadow: boxShadow, boxShadowParts: boxShadowParts, cssStatic: cssStatic,
    cssAnimated: cssAnimated, svgRects: svgRects, toSVG: toSVG, encodeFrame: encodeFrame,
    decodeFrame: decodeFrame, decodeTemplate: decodeTemplate
  };
});
