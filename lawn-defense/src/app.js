(function (root, factory) {
  const exported = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
  root.LawnApp = exported;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  function startApp(options) {
    const { canvas, engineMod, rendererMod, getViewport } = options;
    const { CONFIG, PLANT_ORDER, GameEngine, pointToCell } = engineMod;
    const { HUD_RECTS, getCardRect, hitRect, renderGame } = rendererMod;

    const ctx = canvas.getContext('2d');
    const engine = new GameEngine();

    const layout = {
      width: CONFIG.WIDTH,
      height: CONFIG.HEIGHT,
      dpr: 1,
      scale: 1,
      offsetX: 0,
      offsetY: 0
    };
    let hoverCell = null;

    function resize() {
      const vp = getViewport();
      const dpr = Math.min(vp.dpr || 1, 2);
      layout.width = Math.max(1, vp.width);
      layout.height = Math.max(1, vp.height);
      layout.dpr = dpr;

      canvas.width = Math.floor(layout.width * dpr);
      canvas.height = Math.floor(layout.height * dpr);

      layout.scale = Math.min(layout.width / CONFIG.WIDTH, layout.height / CONFIG.HEIGHT);
      layout.offsetX = (layout.width - CONFIG.WIDTH * layout.scale) / 2;
      layout.offsetY = (layout.height - CONFIG.HEIGHT * layout.scale) / 2;
    }

    function toLogical(clientX, clientY) {
      return {
        x: (clientX - layout.offsetX) / layout.scale,
        y: (clientY - layout.offsetY) / layout.scale
      };
    }

    function handleMove(clientX, clientY) {
      const pt = toLogical(clientX, clientY);
      hoverCell = pointToCell(pt.x, pt.y);
    }

    function handlePointer(clientX, clientY) {
      const pt = toLogical(clientX, clientY);
      const { x, y } = pt;

      // 暂停或结束弹窗按钮
      if (engine.status !== 'playing') {
        if (hitRect(x, y, HUD_RECTS.overlayBtn)) {
          if (engine.status === 'paused') {
            engine.togglePause();
          } else {
            engine.reset();
          }
        }
        return;
      }

      // 顶栏按钮优先判定
      if (hitRect(x, y, HUD_RECTS.pauseBtn)) {
        engine.togglePause();
        return;
      }
      if (hitRect(x, y, HUD_RECTS.restartBtn)) {
        engine.reset();
        return;
      }
      if (hitRect(x, y, HUD_RECTS.shovel)) {
        engine.toggleShovel();
        return;
      }

      for (let i = 0; i < PLANT_ORDER.length; i++) {
        if (hitRect(x, y, getCardRect(i))) {
          engine.selectPlant(PLANT_ORDER[i]);
          return;
        }
      }

      engine.handleBoardClick(x, y);
    }

    resize();

    let lastTime = Date.now();
    let rafId = 0;

    function loop() {
      const now = Date.now();
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      engine.step(dt);

      ctx.save();
      ctx.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
      ctx.fillStyle = '#1E2D1E';
      ctx.fillRect(0, 0, layout.width, layout.height);

      ctx.translate(layout.offsetX, layout.offsetY);
      ctx.scale(layout.scale, layout.scale);
      renderGame(ctx, engine, engineMod, hoverCell);
      ctx.restore();

      rafId = requestAnimationFrame(loop);
    }

    rafId = requestAnimationFrame(loop);

    return {
      engine,
      resize,
      handleMove,
      handlePointer,
      stop() {
        cancelAnimationFrame(rafId);
      }
    };
  }

  return { startApp };
});
