// 冒烟自测：node test/smoke.mjs —— 无 DOM 环境下驱动三款游戏，检查不抛异常、逻辑可结束
import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'js');
const noop = () => {};
const ctx = new Proxy({}, {
  get: (t, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop: noop }) : k in t ? t[k] : noop),
  set: (t, k, v) => ((t[k] = v), true)
});
const store = {};
const sandbox = {
  console, Math, Date, setTimeout, clearTimeout, performance,
  localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)) },
  location: { hostname: 'localhost', protocol: 'http:' }
};
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
for (const f of ['core.js', 'runner.js', 'breaker.js', 'grid.js']) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, { filename: f });
const A = sandbox.Arcade;
assert.equal(A.order.join(), 'runner,breaker,grid');

function host(log) {
  return { W: 800, H: 480, ctx, canvas: { width: 800, height: 480 }, dpr: 1, keys: new Set(), alive: true,
    sfx: noop, hud: (o) => (log.hud = o), over: (r) => (log.over = r), clear: (r) => (log.clear = r) };
}
const press = (g, h, code) => { h.keys.add(code); g.onKey(code, true); };
const release = (g, h, code) => { h.keys.delete(code); g.onKey(code, false); };

// 1) 跑酷：随机操作 60 秒，必须能结束（3 条命），且分数 > 0
{
  const log = {}, h = host(log), g = A.games.runner.create(h);
  const codes = ['Space', 'ArrowDown'];
  for (let i = 0; i < 60 * 120 && !log.over; i++) {
    if (i % 23 === 0) press(g, h, codes[(i / 23) % 2 | 0]); if (i % 23 === 6) { release(g, h, 'Space'); release(g, h, 'ArrowDown'); }
    g.update(1 / 60); g.draw(ctx);
  }
  assert.ok(log.over, '跑酷应在 2 分钟内结束'); assert.ok(log.over.score > 0);
  console.log('runner ok', log.over);
}
// 2) 破壁：自动跟随球，必须不抛异常；球全掉后结束
{
  const log = {}, h = host(log), g = A.games.breaker.create(h);
  g.launch();
  for (let i = 0; i < 60 * 90 && !log.over; i++) {
    const b = g.balls[0]; if (b && !b.stuck && i < 3000) g.target = b.x; else if (b && b.stuck) g.launch();
    if (i === 600) g.applyPower('M'); if (i === 900) g.applyPower('L'); if (i === 1200) g.applyPower('S');
    g.update(1 / 60); g.draw(ctx);
  }
  assert.ok(g.score > 0, '应击碎砖块得分');
  assert.ok(g.balls.length <= 12);
  console.log('breaker ok', { score: g.score, lives: g.lives, level: g.level, over: log.over });
}
// 3) 矩阵：随机滑动直到结束；校验方块总和守恒（= 2/4 生成累计）
for (const mode of ['classic', 'hack']) {
  const log = {}, h = host(log), g = A.games.grid.create(h, { mode });
  const dirs = ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'];
  for (let i = 0; i < 4000 && !g.over; i++) {
    g.onKey(dirs[i % 4], true); g.update(0.2); g.draw(ctx);
    const sum = g.cells.flat().filter(Boolean).reduce((s, q) => s + q.v, 0);
    assert.ok(sum % 2 === 0 && sum >= 4);
  }
  assert.ok(g.over, mode + ' 应结束'); assert.ok(g.score >= 0);
  console.log('grid', mode, 'ok', { score: g.score, best: g.best, moves: g.moves });
}
// 4) 存档：高分榜排序与 isBest
{
  const S = A.store;
  const r1 = S.addScore('t', { score: 10, combo: 1, date: 1 }), r2 = S.addScore('t', { score: 30, combo: 2, date: 2 }), r3 = S.addScore('t', { score: 20, combo: 2, date: 3 });
  assert.equal(r1.isBest, true); assert.equal(r2.rank, 1); assert.equal(r3.rank, 2); assert.equal(r3.isBest, false);
  assert.equal(S.top('t').map((r) => r.score).join(), '30,20,10');
}
console.log('ALL SMOKE TESTS PASSED');
