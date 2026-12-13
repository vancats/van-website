const engineMod = require('./src/engine.js');
const rendererMod = require('./src/renderer.js');
const appMod = require('./src/app.js');

const canvas = wx.createCanvas();
const winInfo = typeof wx.getWindowInfo === 'function'
  ? wx.getWindowInfo()
  : wx.getSystemInfoSync();

const app = appMod.startApp({
  canvas,
  engineMod,
  rendererMod,
  getViewport: () => ({
    width: winInfo.windowWidth,
    height: winInfo.windowHeight,
    dpr: winInfo.pixelRatio || 1
  })
});

wx.onTouchStart((e) => {
  const touch = e.touches && e.touches[0];
  if (touch) {
    app.handlePointer(touch.clientX, touch.clientY);
  }
});

if (typeof wx.onWindowResize === 'function') {
  wx.onWindowResize((res) => {
    winInfo.windowWidth = res.windowWidth;
    winInfo.windowHeight = res.windowHeight;
    app.resize();
  });
}
