(function (root, factory) {
  const exported = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
  root.LawnRenderer = exported;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  const HUD_RECTS = {
    sunBox: { x: 16, y: 10, w: 96, h: 64 },
    cardsStartX: 126,
    cardY: 10,
    cardW: 88,
    cardH: 64,
    cardGap: 10,
    shovel: { x: 522, y: 10, w: 68, h: 64 },
    progress: { x: 606, y: 22, w: 176, h: 40 },
    pauseBtn: { x: 798, y: 16, w: 68, h: 52 },
    restartBtn: { x: 876, y: 16, w: 68, h: 52 },
    overlayBtn: { x: 390, y: 312, w: 180, h: 52 }
  };

  function getCardRect(index) {
    return {
      x: HUD_RECTS.cardsStartX + index * (HUD_RECTS.cardW + HUD_RECTS.cardGap),
      y: HUD_RECTS.cardY,
      w: HUD_RECTS.cardW,
      h: HUD_RECTS.cardH
    };
  }

  function hitRect(x, y, r) {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  // 兼容旧版微信小游戏基础库，不依赖 ctx.roundRect
  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function fillRoundRect(ctx, x, y, w, h, r, fill, stroke, lineWidth) {
    roundRectPath(ctx, x, y, w, h, r);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth || 2;
      ctx.stroke();
    }
  }

  function drawPlantIcon(ctx, type, x, y, scale, state) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    if (type === 'sunflower') {
      // 绿茎与叶子
      ctx.strokeStyle = '#2E7D32';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, 6);
      ctx.lineTo(0, 26);
      ctx.stroke();

      ctx.fillStyle = '#4CAF50';
      ctx.beginPath();
      ctx.ellipse(-10, 20, 9, 4, -0.4, 0, Math.PI * 2);
      ctx.ellipse(10, 20, 9, 4, 0.4, 0, Math.PI * 2);
      ctx.fill();

      // 花瓣
      ctx.fillStyle = '#FFC107';
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI * 2) / 10;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * 16, Math.sin(a) * 16 - 4, 7, 4.5, a, 0, Math.PI * 2);
        ctx.fill();
      }
      // 花盘与笑脸
      ctx.fillStyle = '#795548';
      ctx.beginPath();
      ctx.arc(0, -4, 12, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#212121';
      ctx.beginPath();
      ctx.arc(-4, -6, 1.8, 0, Math.PI * 2);
      ctx.arc(4, -6, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFE082';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, -3, 5, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    } else if (type === 'peashooter' || type === 'snowpea') {
      const isIce = type === 'snowpea';
      const recoil = (state && state.recoil) ? state.recoil * 4 : 0;
      const bodyColor = isIce ? '#4FC3F7' : '#66BB6A';
      const darkColor = isIce ? '#0288D1' : '#2E7D32';

      // 茎叶
      ctx.strokeStyle = darkColor;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-2, 4);
      ctx.lineTo(-2, 26);
      ctx.stroke();

      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.ellipse(-12, 22, 10, 4.5, -0.35, 0, Math.PI * 2);
      ctx.ellipse(8, 22, 10, 4.5, 0.35, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(-recoil, 0);

      // 寒冰尖刺
      if (isIce) {
        ctx.fillStyle = '#B3E5FC';
        ctx.beginPath();
        ctx.moveTo(-14, -14);
        ctx.lineTo(-26, -20);
        ctx.lineTo(-17, -6);
        ctx.lineTo(-27, -4);
        ctx.lineTo(-16, 2);
        ctx.closePath();
        ctx.fill();
      }

      // 头部
      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.arc(-2, -6, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = darkColor;
      ctx.lineWidth = 2;
      ctx.stroke();

      // 炮口
      ctx.fillStyle = bodyColor;
      ctx.fillRect(8, -12, 14, 11);
      ctx.strokeRect(8, -12, 14, 11);
      ctx.fillStyle = '#1B5E20';
      ctx.beginPath();
      ctx.ellipse(22, -6.5, 3, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // 眼睛
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(3, -10, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111111';
      ctx.beginPath();
      ctx.arc(4.5, -10, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === 'wallnut') {
      const hpRatio = (state && state.maxHp) ? state.hp / state.maxHp : 1;
      ctx.fillStyle = '#B67B42';
      ctx.strokeStyle = '#6D431E';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 2, 19, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 高光
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.ellipse(-6, -7, 5, 9, -0.3, 0, Math.PI * 2);
      ctx.fill();

      // 眼睛
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-6, -4, 4.2, 0, Math.PI * 2);
      ctx.arc(6, -4, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1B1B1B';
      ctx.beginPath();
      ctx.arc(-5, -4, 2, 0, Math.PI * 2);
      ctx.arc(7, -4, 2, 0, Math.PI * 2);
      ctx.fill();

      // 受伤裂纹
      if (hpRatio < 0.66) {
        ctx.strokeStyle = '#4E2A0E';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(8, -16);
        ctx.lineTo(3, -10);
        ctx.lineTo(10, -5);
        ctx.stroke();
      }
      if (hpRatio < 0.34) {
        ctx.beginPath();
        ctx.moveTo(-12, 4);
        ctx.lineTo(-4, 10);
        ctx.lineTo(-9, 17);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  function drawZombie(ctx, z) {
    ctx.save();
    const sway = z.eating ? Math.sin(z.walkPhase * 2) * 2 : Math.sin(z.walkPhase) * 3;
    ctx.translate(z.x, z.y + sway * 0.4);

    // 脚底阴影
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 28, 18, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    const chilled = z.slowTimer > 0;
    const skin = chilled ? '#81D4FA' : '#9EB88D';
    const coat = chilled ? '#3B6E8C' : '#5D4037';

    // 腿
    const legShift = z.eating ? 0 : Math.sin(z.walkPhase) * 5;
    ctx.strokeStyle = '#37474F';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-5, 10);
    ctx.lineTo(-6 - legShift, 26);
    ctx.moveTo(5, 10);
    ctx.lineTo(6 + legShift, 26);
    ctx.stroke();

    // 身体（西装）
    fillRoundRect(ctx, -12, -10, 24, 24, 6, coat, '#263238', 1.5);
    // 红领带
    ctx.fillStyle = '#D32F2F';
    ctx.beginPath();
    ctx.moveTo(-2, -9);
    ctx.lineTo(2, -9);
    ctx.lineTo(3, 4);
    ctx.lineTo(0, 8);
    ctx.lineTo(-3, 4);
    ctx.closePath();
    ctx.fill();

    // 伸出的手臂
    ctx.strokeStyle = coat;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-8, -3);
    ctx.lineTo(-22, -1 + (z.eating ? Math.sin(z.walkPhase * 3) * 3 : 0));
    ctx.stroke();

    // 头
    ctx.fillStyle = skin;
    ctx.strokeStyle = '#334433';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, -21, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 眼睛
    ctx.fillStyle = '#FFFDE7';
    ctx.beginPath();
    ctx.arc(-5, -22, 3.6, 0, Math.PI * 2);
    ctx.arc(3, -22, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111111';
    ctx.beginPath();
    ctx.arc(-6, -22, 1.6, 0, Math.PI * 2);
    ctx.arc(2.5, -22, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // 路障帽（有护甲且血量 > 100 时显示）
    if (z.type === 'conehead' && z.hp > 100) {
      ctx.fillStyle = '#FB8C00';
      ctx.strokeStyle = '#BF360C';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-13, -29);
      ctx.lineTo(13, -29);
      ctx.lineTo(2, -52);
      ctx.lineTo(-3, -52);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#FFF3E0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-7, -37);
      ctx.lineTo(7, -37);
      ctx.stroke();
    }

    // 受击闪白
    if (z.hitFlash > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.arc(0, -10, 22, 0, Math.PI * 2);
      ctx.fill();
    }

    // 血条（受伤后显示）
    if (z.hp < z.maxHp) {
      const bw = 34;
      const ratio = Math.max(0, z.hp / z.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(-bw / 2, -40 - (z.type === 'conehead' && z.hp > 100 ? 18 : 0), bw, 5);
      ctx.fillStyle = chilled ? '#4FC3F7' : '#EF5350';
      ctx.fillRect(-bw / 2 + 1, -39 - (z.type === 'conehead' && z.hp > 100 ? 18 : 0), (bw - 2) * ratio, 3);
    }

    ctx.restore();
  }

  function drawSun(ctx, s) {
    ctx.save();
    const remain = s.lifetime - s.age;
    const alpha = remain < 2.5 ? 0.45 + 0.55 * Math.abs(Math.sin(s.age * 10)) : 1;
    ctx.globalAlpha = alpha;
    ctx.translate(s.x, s.y);

    // 外圈柔光
    ctx.fillStyle = 'rgba(255, 235, 59, 0.32)';
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();

    // 太阳光芒
    ctx.save();
    ctx.rotate(s.age * 0.9);
    ctx.fillStyle = '#FFD54F';
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - 0.18) * 14, Math.sin(a - 0.18) * 14);
      ctx.lineTo(Math.cos(a) * 23, Math.sin(a) * 23);
      ctx.lineTo(Math.cos(a + 0.18) * 14, Math.sin(a + 0.18) * 14);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 核心圆
    ctx.fillStyle = '#FFF176';
    ctx.strokeStyle = '#F9A825';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#795548';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(s.value), 0, 1);

    ctx.restore();
  }

  function renderGame(ctx, engine, engineMod, hoverCell) {
    const { CONFIG, PLANTS, PLANT_ORDER } = engineMod;

    // 1. 整体背景与右侧进场小路
    ctx.fillStyle = '#2F4F2F';
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

    // 右侧泥土进场道
    ctx.fillStyle = '#8D6E63';
    ctx.fillRect(CONFIG.GRID_X + CONFIG.COLS * CONFIG.CELL_W, CONFIG.GRID_Y, CONFIG.WIDTH, CONFIG.ROWS * CONFIG.CELL_H);

    // 左侧房屋防线区
    ctx.fillStyle = '#6D4C41';
    ctx.fillRect(0, CONFIG.HUD_HEIGHT, CONFIG.GRID_X, CONFIG.HEIGHT - CONFIG.HUD_HEIGHT);
    ctx.fillStyle = '#5D4037';
    for (let y = CONFIG.HUD_HEIGHT; y < CONFIG.HEIGHT; y += 26) {
      ctx.fillRect(0, y, CONFIG.GRID_X - 8, 2);
    }
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 213, 79, 0.55)';
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(CONFIG.LOSE_X, CONFIG.GRID_Y);
    ctx.lineTo(CONFIG.LOSE_X, CONFIG.GRID_Y + CONFIG.ROWS * CONFIG.CELL_H);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#FFE0B2';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('家园防线', 50, CONFIG.GRID_Y + (CONFIG.ROWS * CONFIG.CELL_H) / 2);

    // 2. 草坪 5x9 网格
    for (let r = 0; r < CONFIG.ROWS; r++) {
      for (let c = 0; c < CONFIG.COLS; c++) {
        const x = CONFIG.GRID_X + c * CONFIG.CELL_W;
        const y = CONFIG.GRID_Y + r * CONFIG.CELL_H;
        ctx.fillStyle = (r + c) % 2 === 0 ? '#5EA844' : '#53993B';
        ctx.fillRect(x, y, CONFIG.CELL_W, CONFIG.CELL_H);

        if (engine.selectedPlant || engine.shovelActive) {
          ctx.strokeStyle = 'rgba(255,255,255,0.18)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, CONFIG.CELL_W - 1, CONFIG.CELL_H - 1);
        }

        if (hoverCell && hoverCell.row === r && hoverCell.col === c) {
          if (engine.selectedPlant && !engine.getPlantAt(r, c)) {
            ctx.fillStyle = 'rgba(255, 245, 157, 0.28)';
            ctx.fillRect(x, y, CONFIG.CELL_W, CONFIG.CELL_H);
          } else if (engine.shovelActive && engine.getPlantAt(r, c)) {
            ctx.fillStyle = 'rgba(239, 83, 80, 0.32)';
            ctx.fillRect(x, y, CONFIG.CELL_W, CONFIG.CELL_H);
          }
        }
      }
    }

    // 3. 绘制植物
    for (const p of engine.plants) {
      drawPlantIcon(ctx, p.type, p.x, p.y, 1.05, p);
      if (p.hp < p.maxHp) {
        const bw = 40;
        const ratio = Math.max(0, p.hp / p.maxHp);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(p.x - bw / 2, p.y + 28, bw, 5);
        ctx.fillStyle = '#81C784';
        ctx.fillRect(p.x - bw / 2 + 1, p.y + 29, (bw - 2) * ratio, 3);
      }
    }

    // 4. 绘制僵尸（按行排序避免前后穿插）
    const sortedZombies = engine.zombies.slice().sort((a, b) => a.row - b.row || a.x - b.x);
    for (const z of sortedZombies) {
      drawZombie(ctx, z);
    }

    // 5. 绘制子弹
    for (const b of engine.bullets) {
      ctx.fillStyle = b.ice ? '#81D4FA' : '#9CCC65';
      ctx.strokeStyle = b.ice ? '#0288D1' : '#33691E';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath();
      ctx.arc(b.x - 2.5, b.y - 2.5, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 6. 绘制特效
    for (const ef of engine.effects) {
      const t = ef.age / ef.duration;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t);
      if (ef.type === 'splash') {
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, 6 + t * 14, 0, Math.PI * 2);
        ctx.stroke();
      } else if (ef.type === 'floatText') {
        ctx.fillStyle = ef.color;
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(ef.text, ef.x, ef.y - t * 28);
      }
      ctx.restore();
    }

    // 7. 绘制阳光（在实体之上，确保易见易点）
    for (const s of engine.suns) {
      drawSun(ctx, s);
    }

    // 8. 顶栏 HUD
    ctx.fillStyle = '#4E342E';
    ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HUD_HEIGHT);
    ctx.fillStyle = '#3E2723';
    ctx.fillRect(0, CONFIG.HUD_HEIGHT - 3, CONFIG.WIDTH, 3);

    // 阳光盒
    const sb = HUD_RECTS.sunBox;
    fillRoundRect(ctx, sb.x, sb.y, sb.w, sb.h, 10, '#6D4C41', '#D7CCC8', 2);
    ctx.fillStyle = '#FFD54F';
    ctx.beginPath();
    ctx.arc(sb.x + 24, sb.y + 32, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFF8E1';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(engine.sun), sb.x + 66, sb.y + 33);

    // 植物卡槽
    PLANT_ORDER.forEach((id, idx) => {
      const def = PLANTS[id];
      const rect = getCardRect(idx);
      const selected = engine.selectedPlant === id;
      const cd = engine.cooldowns[id] || 0;
      const affordable = engine.sun >= def.cost;
      const ready = cd <= 0 && affordable;

      fillRoundRect(
        ctx,
        rect.x,
        rect.y,
        rect.w,
        rect.h,
        8,
        selected ? '#FFF59D' : ready ? '#EFEBE9' : '#BCAAA4',
        selected ? '#FFCA28' : '#8D6E63',
        selected ? 3 : 2
      );

      drawPlantIcon(ctx, id, rect.x + 22, rect.y + 40, 0.5);

      ctx.fillStyle = '#3E2723';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(def.name, rect.x + rect.w / 2, rect.y + 7);

      ctx.fillStyle = affordable ? '#E65100' : '#B71C1C';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${def.cost}`, rect.x + rect.w - 8, rect.y + rect.h - 7);

      // 冷却遮罩
      if (cd > 0) {
        const ratio = cd / def.cooldown;
        ctx.fillStyle = 'rgba(0,0,0,0.48)';
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h * ratio);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${cd.toFixed(1)}s`, rect.x + rect.w / 2, rect.y + rect.h / 2);
      }
    });

    // 铲子按钮
    const sh = HUD_RECTS.shovel;
    fillRoundRect(
      ctx,
      sh.x,
      sh.y,
      sh.w,
      sh.h,
      8,
      engine.shovelActive ? '#FFCDD2' : '#795548',
      engine.shovelActive ? '#E53935' : '#D7CCC8',
      engine.shovelActive ? 3 : 2
    );
    ctx.fillStyle = engine.shovelActive ? '#B71C1C' : '#FFF8E1';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('铲子', sh.x + sh.w / 2, sh.y + sh.h / 2);

    // 进度条
    const pr = HUD_RECTS.progress;
    ctx.fillStyle = '#D7CCC8';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`进度 ${engine.defeatedZombies}/${engine.totalZombies}`, pr.x, pr.y);
    fillRoundRect(ctx, pr.x, pr.y + 20, pr.w, 14, 7, '#3E2723', '#8D6E63', 1.5);
    const progW = Math.max(8, (pr.w - 4) * engine.getProgress());
    fillRoundRect(ctx, pr.x + 2, pr.y + 22, progW, 10, 5, '#8BC34A');

    // 暂停 & 重开按钮
    const pb = HUD_RECTS.pauseBtn;
    fillRoundRect(ctx, pb.x, pb.y, pb.w, pb.h, 8, '#6D4C41', '#D7CCC8', 1.5);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(engine.status === 'paused' ? '继续' : '暂停', pb.x + pb.w / 2, pb.y + pb.h / 2);

    const rb = HUD_RECTS.restartBtn;
    fillRoundRect(ctx, rb.x, rb.y, rb.w, rb.h, 8, '#6D4C41', '#D7CCC8', 1.5);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('重开', rb.x + rb.w / 2, rb.y + rb.h / 2);

    // 9. 横幅与轻提示
    if (engine.bannerTimer > 0 && engine.bannerText) {
      fillRoundRect(ctx, 280, 108, 400, 48, 24, 'rgba(183, 28, 28, 0.88)', '#FFD54F', 2);
      ctx.fillStyle = '#FFFDE7';
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(engine.bannerText, 480, 132);
    }

    if (engine.noticeTimer > 0 && engine.noticeText) {
      fillRoundRect(ctx, 350, 492, 260, 34, 17, 'rgba(33, 33, 33, 0.8)');
      ctx.fillStyle = '#FFF8E1';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(engine.noticeText, 480, 509);
    }

    // 10. 暂停 / 胜负弹窗
    if (engine.status !== 'playing') {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
      ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

      fillRoundRect(ctx, 280, 154, 400, 240, 18, '#4E342E', '#FFD54F', 3);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      let title = '已暂停';
      let sub = '点击下方按钮继续保卫草坪';
      let btnText = '继续游戏';
      if (engine.status === 'won') {
        title = '守卫成功！';
        sub = `共击退 ${engine.defeatedZombies} 只僵尸`;
        btnText = '再来一局';
      } else if (engine.status === 'lost') {
        title = '防线失守！';
        sub = '僵尸闯进了你的家园';
        btnText = '重新挑战';
      }

      ctx.fillStyle = '#FFF8E1';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText(title, 480, 214);

      ctx.fillStyle = '#D7CCC8';
      ctx.font = '16px sans-serif';
      ctx.fillText(sub, 480, 262);

      const ob = HUD_RECTS.overlayBtn;
      fillRoundRect(ctx, ob.x, ob.y, ob.w, ob.h, 12, '#66BB6A', '#E8F5E9', 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(btnText, ob.x + ob.w / 2, ob.y + ob.h / 2);
    }
  }

  return {
    HUD_RECTS,
    getCardRect,
    hitRect,
    renderGame
  };
});
