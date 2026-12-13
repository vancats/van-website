(function (root, factory) {
  const exported = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
  root.LawnEngine = exported;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  const CONFIG = {
    WIDTH: 960,
    HEIGHT: 540,
    HUD_HEIGHT: 84,
    ROWS: 5,
    COLS: 9,
    GRID_X: 112,
    GRID_Y: 96,
    CELL_W: 86,
    CELL_H: 84,
    LOSE_X: 100,
    SPAWN_X: 952,
    INITIAL_SUN: 150,
    SKY_SUN_INTERVAL: 7.5,
    SUN_VALUE: 25,
    SUN_LIFETIME: 11,
    SUN_HIT_RADIUS: 36,
    FINAL_WAVE_TIME: 92
  };

  const PLANTS = {
    sunflower: {
      id: 'sunflower',
      name: '向日葵',
      cost: 50,
      cooldown: 5,
      hp: 100,
      produceInterval: 9,
      firstProduce: 4
    },
    peashooter: {
      id: 'peashooter',
      name: '豌豆射手',
      cost: 100,
      cooldown: 4.5,
      hp: 100,
      fireInterval: 1.4,
      damage: 20,
      bulletSpeed: 360
    },
    snowpea: {
      id: 'snowpea',
      name: '寒冰射手',
      cost: 175,
      cooldown: 6,
      hp: 100,
      fireInterval: 1.5,
      damage: 20,
      bulletSpeed: 360,
      slowFactor: 0.5,
      slowDuration: 4
    },
    wallnut: {
      id: 'wallnut',
      name: '坚果墙',
      cost: 50,
      cooldown: 10,
      hp: 600
    }
  };

  const PLANT_ORDER = ['sunflower', 'peashooter', 'snowpea', 'wallnut'];

  const ZOMBIES = {
    basic: {
      id: 'basic',
      name: '普通僵尸',
      hp: 100,
      speed: 24,
      dps: 25,
      armorHp: 0
    },
    conehead: {
      id: 'conehead',
      name: '路障僵尸',
      hp: 220,
      speed: 22,
      dps: 25,
      armorHp: 120
    }
  };

  function createDefaultWaves() {
    return [
      { time: 6, type: 'basic' },
      { time: 15, type: 'basic' },
      { time: 23, type: 'basic' },
      { time: 30, type: 'basic' },
      { time: 37, type: 'conehead' },
      { time: 44, type: 'basic' },
      { time: 49, type: 'basic' },
      { time: 55, type: 'conehead' },
      { time: 61, type: 'basic' },
      { time: 66, type: 'basic' },
      { time: 72, type: 'conehead' },
      { time: 78, type: 'basic' },
      { time: 83, type: 'conehead' },
      { time: 94, type: 'basic', finalWave: true },
      { time: 94.8, type: 'conehead', finalWave: true },
      { time: 95.6, type: 'basic', finalWave: true },
      { time: 96.8, type: 'conehead', finalWave: true },
      { time: 98.0, type: 'basic', finalWave: true }
    ];
  }

  function cellCenter(row, col) {
    return {
      x: CONFIG.GRID_X + col * CONFIG.CELL_W + CONFIG.CELL_W / 2,
      y: CONFIG.GRID_Y + row * CONFIG.CELL_H + CONFIG.CELL_H / 2
    };
  }

  function pointToCell(x, y) {
    const col = Math.floor((x - CONFIG.GRID_X) / CONFIG.CELL_W);
    const row = Math.floor((y - CONFIG.GRID_Y) / CONFIG.CELL_H);
    if (row < 0 || row >= CONFIG.ROWS || col < 0 || col >= CONFIG.COLS) {
      return null;
    }
    return { row, col };
  }

  class GameEngine {
    constructor(options) {
      const opts = options || {};
      this.rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
      this.customWaves = Array.isArray(opts.waves) ? opts.waves : null;
      this.reset();
    }

    reset() {
      this.status = 'playing'; // playing | paused | won | lost
      this.elapsed = 0;
      this.sun = CONFIG.INITIAL_SUN;
      this.selectedPlant = null;
      this.shovelActive = false;
      this.nextId = 1;

      this.cooldowns = {};
      for (const id of PLANT_ORDER) {
        this.cooldowns[id] = 0;
      }

      this.plants = [];
      this.zombies = [];
      this.bullets = [];
      this.suns = [];
      this.effects = [];

      const sourceWaves = this.customWaves || createDefaultWaves();
      this.waves = sourceWaves
        .map((w) => ({ ...w, spawned: false }))
        .sort((a, b) => a.time - b.time);
      this.totalZombies = this.waves.length;
      this.defeatedZombies = 0;

      this.skySunTimer = 3.5;
      this.bannerText = '';
      this.bannerTimer = 0;
      this.finalWaveAnnounced = false;
      this.noticeText = '';
      this.noticeTimer = 0;
    }

    showNotice(text) {
      this.noticeText = text;
      this.noticeTimer = 1.6;
    }

    togglePause() {
      if (this.status === 'playing') {
        this.status = 'paused';
      } else if (this.status === 'paused') {
        this.status = 'playing';
      }
    }

    selectPlant(plantId) {
      if (this.status !== 'playing') return false;
      const def = PLANTS[plantId];
      if (!def) return false;
      if (this.selectedPlant === plantId) {
        this.selectedPlant = null;
        return true;
      }
      if (this.cooldowns[plantId] > 0) {
        this.showNotice(`${def.name} 冷却中`);
        return false;
      }
      if (this.sun < def.cost) {
        this.showNotice(`阳光不足，需要 ${def.cost}`);
        return false;
      }
      this.shovelActive = false;
      this.selectedPlant = plantId;
      return true;
    }

    toggleShovel() {
      if (this.status !== 'playing') return false;
      this.shovelActive = !this.shovelActive;
      if (this.shovelActive) {
        this.selectedPlant = null;
      }
      return this.shovelActive;
    }

    getPlantAt(row, col) {
      return this.plants.find((p) => p.row === row && p.col === col && p.hp > 0) || null;
    }

    placePlant(plantId, row, col) {
      if (this.status !== 'playing') return { ok: false, reason: 'not_playing' };
      const def = PLANTS[plantId];
      if (!def) return { ok: false, reason: 'invalid_plant' };
      if (row < 0 || row >= CONFIG.ROWS || col < 0 || col >= CONFIG.COLS) {
        return { ok: false, reason: 'out_of_bounds' };
      }
      if (this.getPlantAt(row, col)) {
        this.showNotice('该格子已经有植物了');
        return { ok: false, reason: 'occupied' };
      }
      if (this.cooldowns[plantId] > 0) {
        this.showNotice(`${def.name} 冷却中`);
        return { ok: false, reason: 'cooldown' };
      }
      if (this.sun < def.cost) {
        this.showNotice(`阳光不足，需要 ${def.cost}`);
        return { ok: false, reason: 'insufficient_sun' };
      }

      const pos = cellCenter(row, col);
      const plant = {
        id: this.nextId++,
        type: plantId,
        row,
        col,
        x: pos.x,
        y: pos.y,
        hp: def.hp,
        maxHp: def.hp,
        timer: plantId === 'sunflower' ? def.firstProduce : 0.35,
        recoil: 0
      };
      this.plants.push(plant);
      this.sun -= def.cost;
      this.cooldowns[plantId] = def.cooldown;
      this.selectedPlant = null;
      return { ok: true, plant };
    }

    removePlant(row, col) {
      const idx = this.plants.findIndex((p) => p.row === row && p.col === col);
      if (idx === -1) return false;
      this.plants.splice(idx, 1);
      this.shovelActive = false;
      return true;
    }

    collectSunAt(x, y) {
      if (this.status !== 'playing') return false;
      for (let i = this.suns.length - 1; i >= 0; i--) {
        const s = this.suns[i];
        const dx = x - s.x;
        const dy = y - s.y;
        if (dx * dx + dy * dy <= CONFIG.SUN_HIT_RADIUS * CONFIG.SUN_HIT_RADIUS) {
          this.sun += s.value;
          this.effects.push({
            type: 'floatText',
            x: s.x,
            y: s.y - 8,
            text: `+${s.value}`,
            color: '#FFF3A1',
            age: 0,
            duration: 0.85
          });
          this.suns.splice(i, 1);
          return true;
        }
      }
      return false;
    }

    handleBoardClick(x, y) {
      if (this.status !== 'playing') return false;
      // 优先收集阳光，防止拿卡时点阳光误种植物
      if (this.collectSunAt(x, y)) return true;

      const cell = pointToCell(x, y);
      if (!cell) {
        this.selectedPlant = null;
        this.shovelActive = false;
        return false;
      }

      if (this.shovelActive) {
        return this.removePlant(cell.row, cell.col);
      }
      if (this.selectedPlant) {
        return this.placePlant(this.selectedPlant, cell.row, cell.col).ok;
      }
      return false;
    }

    spawnSkySun() {
      const x = CONFIG.GRID_X + 40 + this.rng() * (CONFIG.COLS * CONFIG.CELL_W - 80);
      const targetY = CONFIG.GRID_Y + 45 + this.rng() * (CONFIG.ROWS * CONFIG.CELL_H - 90);
      this.suns.push({
        id: this.nextId++,
        x,
        y: CONFIG.HUD_HEIGHT + 12,
        targetY,
        vy: 56,
        value: CONFIG.SUN_VALUE,
        age: 0,
        lifetime: CONFIG.SUN_LIFETIME
      });
    }

    spawnPlantSun(plant) {
      const offsetX = (this.rng() - 0.5) * 34;
      this.suns.push({
        id: this.nextId++,
        x: plant.x + offsetX,
        y: plant.y - 18,
        targetY: plant.y + 14,
        vy: 38,
        value: CONFIG.SUN_VALUE,
        age: 0,
        lifetime: CONFIG.SUN_LIFETIME
      });
    }

    spawnZombie(type, row) {
      const def = ZOMBIES[type] || ZOMBIES.basic;
      const lane = typeof row === 'number'
        ? Math.max(0, Math.min(CONFIG.ROWS - 1, row))
        : Math.floor(this.rng() * CONFIG.ROWS);
      const pos = cellCenter(lane, 0);
      const zombie = {
        id: this.nextId++,
        type: def.id,
        row: lane,
        x: CONFIG.SPAWN_X,
        y: pos.y,
        hp: def.hp,
        maxHp: def.hp,
        speed: def.speed,
        dps: def.dps,
        armorHp: def.armorHp,
        slowTimer: 0,
        eating: false,
        hitFlash: 0,
        walkPhase: this.rng() * Math.PI * 2
      };
      this.zombies.push(zombie);
      return zombie;
    }

    hasZombieAhead(row, x) {
      return this.zombies.some(
        (z) => z.hp > 0 && z.row === row && z.x >= x - 12 && z.x <= CONFIG.WIDTH + 12
      );
    }

    step(rawDt) {
      if (this.status !== 'playing') return;
      // 防止切后台返回后单帧 dt 过大导致穿墙
      const dt = Math.min(Math.max(rawDt, 0), 0.1);
      if (dt <= 0) return;

      this.elapsed += dt;

      if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.noticeTimer > 0) this.noticeTimer = Math.max(0, this.noticeTimer - dt);

      for (const id of PLANT_ORDER) {
        if (this.cooldowns[id] > 0) {
          this.cooldowns[id] = Math.max(0, this.cooldowns[id] - dt);
        }
      }

      // 天降阳光
      this.skySunTimer -= dt;
      if (this.skySunTimer <= 0) {
        this.spawnSkySun();
        this.skySunTimer = CONFIG.SKY_SUN_INTERVAL;
      }

      // 波次刷怪与最后一波横幅
      if (!this.finalWaveAnnounced && this.waves.some((w) => w.finalWave && !w.spawned)) {
        const firstFinal = this.waves.find((w) => w.finalWave);
        if (firstFinal && this.elapsed >= firstFinal.time - 2) {
          this.finalWaveAnnounced = true;
          this.bannerText = '最后一波僵尸来袭！';
          this.bannerTimer = 3.2;
        }
      }

      for (const wave of this.waves) {
        if (!wave.spawned && this.elapsed >= wave.time) {
          wave.spawned = true;
          this.spawnZombie(wave.type, wave.row);
        }
      }

      // 更新植物行为
      for (const p of this.plants) {
        if (p.hp <= 0) continue;
        if (p.recoil > 0) p.recoil = Math.max(0, p.recoil - dt * 5);

        const def = PLANTS[p.type];
        if (p.type === 'sunflower') {
          p.timer -= dt;
          if (p.timer <= 0) {
            this.spawnPlantSun(p);
            p.timer = def.produceInterval;
          }
        } else if (p.type === 'peashooter' || p.type === 'snowpea') {
          p.timer -= dt;
          if (p.timer <= 0 && this.hasZombieAhead(p.row, p.x)) {
            this.bullets.push({
              id: this.nextId++,
              row: p.row,
              x: p.x + 22,
              y: p.y - 8,
              speed: def.bulletSpeed,
              damage: def.damage,
              ice: p.type === 'snowpea',
              slowFactor: def.slowFactor || 1,
              slowDuration: def.slowDuration || 0
            });
            p.timer = def.fireInterval;
            p.recoil = 1;
          }
        }
      }

      // 更新子弹与碰撞
      for (let i = this.bullets.length - 1; i >= 0; i--) {
        const b = this.bullets[i];
        b.x += b.speed * dt;
        if (b.x > CONFIG.WIDTH + 20) {
          this.bullets.splice(i, 1);
          continue;
        }

        // 同行命中最近的存活僵尸
        let hitTarget = null;
        for (const z of this.zombies) {
          if (z.hp <= 0 || z.row !== b.row) continue;
          if (b.x >= z.x - 20 && b.x <= z.x + 26) {
            if (!hitTarget || z.x < hitTarget.x) {
              hitTarget = z;
            }
          }
        }

        if (hitTarget) {
          hitTarget.hp -= b.damage;
          hitTarget.hitFlash = 0.14;
          if (b.ice) {
            hitTarget.slowTimer = Math.max(hitTarget.slowTimer, b.slowDuration);
          }
          this.effects.push({
            type: 'splash',
            x: b.x,
            y: b.y,
            color: b.ice ? '#7CE8FF' : '#9CF25C',
            age: 0,
            duration: 0.25
          });
          this.bullets.splice(i, 1);
        }
      }

      // 清理死亡僵尸
      for (let i = this.zombies.length - 1; i >= 0; i--) {
        if (this.zombies[i].hp <= 0) {
          this.zombies.splice(i, 1);
          this.defeatedZombies += 1;
        }
      }

      // 更新僵尸移动与啃咬
      for (const z of this.zombies) {
        if (z.hitFlash > 0) z.hitFlash = Math.max(0, z.hitFlash - dt);
        const speedMul = z.slowTimer > 0 ? 0.5 : 1;
        if (z.slowTimer > 0) z.slowTimer = Math.max(0, z.slowTimer - dt);

        // 找到同行阻挡僵尸的最右侧植物
        let targetPlant = null;
        for (const p of this.plants) {
          if (p.hp <= 0 || p.row !== z.row) continue;
          if (z.x >= p.x - 10 && z.x <= p.x + 34) {
            if (!targetPlant || p.x > targetPlant.x) {
              targetPlant = p;
            }
          }
        }

        if (targetPlant) {
          z.eating = true;
          targetPlant.hp -= z.dps * speedMul * dt;
        } else {
          z.eating = false;
          z.x -= z.speed * speedMul * dt;
          z.walkPhase += dt * 5.5 * speedMul;
        }

        if (z.x <= CONFIG.LOSE_X) {
          this.status = 'lost';
          return;
        }
      }

      // 清理被啃死的植物
      this.plants = this.plants.filter((p) => p.hp > 0);

      // 更新阳光
      for (let i = this.suns.length - 1; i >= 0; i--) {
        const s = this.suns[i];
        s.age += dt;
        if (s.y < s.targetY) {
          s.y = Math.min(s.targetY, s.y + s.vy * dt);
        }
        if (s.age >= s.lifetime) {
          this.suns.splice(i, 1);
        }
      }

      // 更新特效
      for (let i = this.effects.length - 1; i >= 0; i--) {
        const ef = this.effects[i];
        ef.age += dt;
        if (ef.age >= ef.duration) {
          this.effects.splice(i, 1);
        }
      }

      // 胜利判定：所有波次已刷出且场上无存活僵尸
      const allSpawned = this.waves.every((w) => w.spawned);
      if (allSpawned && this.zombies.length === 0) {
        this.status = 'won';
      }
    }

    getProgress() {
      if (this.totalZombies === 0) return 1;
      const spawnedCount = this.waves.filter((w) => w.spawned).length;
      return Math.min(1, (this.defeatedZombies * 0.6 + spawnedCount * 0.4) / this.totalZombies);
    }
  }

  return {
    CONFIG,
    PLANTS,
    PLANT_ORDER,
    ZOMBIES,
    createDefaultWaves,
    cellCenter,
    pointToCell,
    GameEngine
  };
});
