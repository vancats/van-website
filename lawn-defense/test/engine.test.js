const assert = require('assert');
const { CONFIG, PLANTS, GameEngine, cellCenter } = require('../src/engine.js');

function stepSeconds(engine, seconds, dt = 0.05) {
  const steps = Math.ceil(seconds / dt);
  for (let i = 0; i < steps; i++) {
    engine.step(dt);
  }
}

// 1. 种植、扣阳光、CD 与防重放
{
  const engine = new GameEngine({ rng: () => 0.5, waves: [] });
  assert.strictEqual(engine.sun, CONFIG.INITIAL_SUN);

  const res1 = engine.placePlant('sunflower', 2, 1);
  assert.strictEqual(res1.ok, true);
  assert.strictEqual(engine.sun, CONFIG.INITIAL_SUN - PLANTS.sunflower.cost);
  assert.ok(engine.cooldowns.sunflower > 0);

  const resDup = engine.placePlant('wallnut', 2, 1);
  assert.strictEqual(resDup.ok, false);
  assert.strictEqual(resDup.reason, 'occupied');

  const resCd = engine.placePlant('sunflower', 2, 2);
  assert.strictEqual(resCd.ok, false);
  assert.strictEqual(resCd.reason, 'cooldown');
}

// 2. 向日葵产阳光 + 拿卡时优先收集阳光不误种
{
  const engine = new GameEngine({ rng: () => 0.5, waves: [{ time: 999, type: 'basic', row: 0 }] });
  engine.placePlant('sunflower', 1, 1);
  engine.skySunTimer = 999; // 屏蔽天降阳光干扰
  stepSeconds(engine, 4.2);

  assert.strictEqual(engine.suns.length, 1);
  const sun = engine.suns[0];
  const sunBefore = engine.sun;
  engine.sun = 200;
  engine.selectPlant('peashooter');
  const plantCountBefore = engine.plants.length;

  const handled = engine.handleBoardClick(sun.x, sun.y);
  assert.strictEqual(handled, true);
  assert.strictEqual(engine.suns.length, 0);
  assert.strictEqual(engine.sun, 200 + CONFIG.SUN_VALUE);
  assert.strictEqual(engine.plants.length, plantCountBefore, '点击阳光时不应误种植物');
  assert.ok(sunBefore >= 0);
}

// 3. 豌豆射手击杀僵尸并触发胜利
{
  const engine = new GameEngine({
    rng: () => 0.5,
    waves: [{ time: 0.1, type: 'basic', row: 2 }]
  });
  engine.placePlant('peashooter', 2, 0);
  stepSeconds(engine, 16);

  assert.strictEqual(engine.status, 'won');
  assert.strictEqual(engine.defeatedZombies, 1);
  assert.strictEqual(engine.zombies.length, 0);
}

// 4. 寒冰射手减速效果验证
{
  const engine = new GameEngine({
    rng: () => 0.5,
    waves: [{ time: 0.1, type: 'conehead', row: 3 }]
  });
  engine.sun = 300;
  engine.placePlant('snowpea', 3, 2);
  stepSeconds(engine, 3.5);

  assert.strictEqual(engine.zombies.length, 1);
  const z = engine.zombies[0];
  assert.ok(z.slowTimer > 0, '寒冰子弹命中后应触发减速');
  assert.ok(z.hp < z.maxHp, '寒冰子弹应造成伤害');
}

// 5. 僵尸啃咬植物直至销毁并突破防线触发失败
{
  const engine = new GameEngine({
    rng: () => 0.5,
    waves: [{ time: 0.05, type: 'basic', row: 0 }]
  });
  engine.placePlant('sunflower', 0, 0);
  stepSeconds(engine, 0.2);
  // 把僵尸放到植物正前方测试啃咬与突破
  engine.zombies[0].x = engine.plants[0].x + 20;

  stepSeconds(engine, 4.5);
  assert.strictEqual(engine.plants.length, 0, '向日葵应被僵尸啃食销毁');

  stepSeconds(engine, 6);
  assert.strictEqual(engine.status, 'lost', '僵尸越过防线应触发失败');
}

// 6. 铲子移除与暂停冻结
{
  const engine = new GameEngine({ rng: () => 0.5, waves: [{ time: 10, type: 'basic', row: 0 }] });
  engine.placePlant('wallnut', 4, 4);
  const pos = cellCenter(4, 4);

  engine.toggleShovel();
  assert.strictEqual(engine.shovelActive, true);
  assert.strictEqual(engine.handleBoardClick(pos.x, pos.y), true);
  assert.strictEqual(engine.plants.length, 0);
  assert.strictEqual(engine.shovelActive, false);

  const elapsedBefore = engine.elapsed;
  engine.togglePause();
  assert.strictEqual(engine.status, 'paused');
  stepSeconds(engine, 2);
  assert.strictEqual(engine.elapsed, elapsedBefore, '暂停期间时间不应推进');
}

console.log('ALL_ENGINE_TESTS_PASSED (6/6)');
