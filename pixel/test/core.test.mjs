// node pixel/test/core.test.mjs —— 核心纯函数自测（填充 / box-shadow / SVG / RLE / 模板）
import assert from 'node:assert/strict';
import '../js/core.js';
import '../js/templates.js';

const C = globalThis.PixelCore, { templates } = globalThis.PixelTemplates;
const RED = C.hexToPix('#ff0000'), BLUE = C.hexToPix('#0000ff');
const grid = (rows) => Uint32Array.from(rows.join('').split('').map((c) => (c === '#' ? RED : c === 'b' ? BLUE : 0)));

// 颜色
assert.equal(C.pixToHex(C.hexToPix('#12abEF')), '#12abef');
assert.equal(C.pixToCss(C.hexToPix('#aabbcc')), '#abc');
assert.equal(C.hexToPix('nope'), 0);

// BFS 填充：被墙封闭的区域不外溢；已同色返回 0；越界返回 0
{
  const n = 5, p = grid(['..#..', '..#..', '..#..', '..#..', '..#..']);
  assert.equal(C.floodFill(p, n, 0, 0, BLUE), 10);
  assert.equal(p[3], 0, '墙另一侧不应被填');
  assert.equal(p[0], BLUE);
  assert.equal(C.floodFill(p, n, 0, 0, BLUE), 0);
  assert.equal(C.floodFill(p, n, -1, 9, BLUE), 0);
  const big = C.createFrame(48);
  assert.equal(C.floodFill(big, 48, 10, 10, RED), 48 * 48, '空画布整体填充');
}

// 直线 / 矩形 / 镜像
assert.deepEqual(C.linePoints(0, 0, 3, 0), [[0, 0], [1, 0], [2, 0], [3, 0]]);
assert.equal(C.linePoints(0, 0, 5, 3).length, 6);
assert.equal(C.rectPoints(0, 0, 3, 3, false).length, 12);
assert.equal(C.rectPoints(3, 3, 0, 0, true).length, 16);
assert.equal(C.mirrorPoints(1, 2, 8, true, true).length, 4);
assert.equal(C.mirrorPoints(3, 3, 7, true, true).length, 1, '中心点去重');

// box-shadow：(0,0) 由元素背景承担，其余偏移 = 坐标 * scale
{
  const p = grid(['#b', '.#']);
  const b = C.boxShadowParts(p, 2, 10);
  assert.equal(b.bg, '#f00');
  assert.equal(b.shadow, '10px 0px #00f,10px 10px #f00');
  assert.equal(C.boxShadow(C.createFrame(2), 2, 4), '');
  const html = C.cssStatic(p, 2, 10);
  assert.match(html, /^<div style="width:10px;height:10px;background:#f00;margin:0 10px 10px 0;box-shadow:/);
  const anim = C.cssAnimated([p, grid(['..', '..'])], 2, 10, 4, 'pxa');
  assert.match(anim, /@keyframes pxa\{0%\{.*\}50%\{background:transparent;box-shadow:none\}\}/);
  assert.match(anim, /animation:pxa 0\.5s step-end infinite/);
}

// SVG：横向 + 纵向合并
{
  const p = grid(['##.', '##.', '..b']);
  const rects = C.svgRects(p, 3);
  assert.equal(rects.length, 2);
  assert.deepEqual({ x: rects[0].x, y: rects[0].y, w: rects[0].w, h: rects[0].h }, { x: 0, y: 0, w: 2, h: 2 });
  const svg = C.toSVG(p, 3, 8);
  assert.match(svg, /shape-rendering="crispEdges"/);
  assert.match(svg, /viewBox="0 0 3 3" width="24" height="24"/);
  assert.equal((svg.match(/<rect /g) || []).length, 2);
  assert.ok(svg.includes('fill="#f00"') && svg.includes('fill="#00f"'));
}

// RLE 往返 + 非法输入
{
  const p = grid(['#b.', '..#', '###']);
  assert.deepEqual([...C.decodeFrame(C.encodeFrame(p), 3)], [...p]);
  assert.equal(C.decodeFrame('9*zz', 3), null);
  assert.equal(C.decodeFrame('3*_', 3), null, '长度不足');
}

// resize：居中
{
  const p = C.createFrame(2); p[0] = RED;
  const up = C.resizeFrame(p, 2, 4);
  assert.equal(up[1 * 4 + 1], RED);
  assert.equal(C.resizeFrame(up, 4, 2)[0], RED);
}

// 模板：≥6 个、行列长度正确、至少 1 个多帧、尺寸为 16/32
assert.ok(templates.length >= 6);
assert.ok(templates.some((t) => t.frames.length > 1));
for (const t of templates) {
  assert.ok([16, 32].includes(t.size), t.name);
  for (const f of t.frames) {
    assert.equal(f.length, t.size, t.name + ' 行数');
    f.forEach((r, i) => {
      assert.equal(r.length, t.size, `${t.name} 第 ${i} 行长度`);
      for (const ch of r) assert.ok(ch === '.' || ch in t.palette, `${t.name} 未定义调色板字符 ${ch}`);
    });
  }
  const d = C.decodeTemplate(t);
  assert.equal(d.frames.length, t.frames.length);
  assert.ok(d.frames[0].some((v) => v !== 0), t.name + ' 非空');
  const svg = C.toSVG(d.frames[0], d.n, 4);
  assert.ok(svg.startsWith('<svg'));
}

console.log('pixel core tests passed ✔');
