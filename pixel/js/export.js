/* PixelExport：浏览器端导出辅助（PNG / 精灵表 / 下载 / 剪贴板）。纯文本格式（SVG/CSS）在 PixelCore。 */
(function (root) {
  'use strict';

  function frameCanvas(pix, n) {
    var cv = document.createElement('canvas');
    cv.width = cv.height = n;
    var img = new ImageData(n, n);
    new Uint32Array(img.data.buffer).set(pix);
    cv.getContext('2d').putImageData(img, 0, 0);
    return cv;
  }

  /** 整数倍无损放大；sheet=true 时多帧横向拼成精灵表 */
  function renderPNG(frames, n, scale, sheet) {
    var list = sheet ? frames : [frames[0]];
    var cv = document.createElement('canvas');
    cv.width = n * scale * list.length;
    cv.height = n * scale;
    var ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    list.forEach(function (pix, i) {
      ctx.drawImage(frameCanvas(pix, n), 0, 0, n, n, i * n * scale, 0, n * scale, n * scale);
    });
    return cv;
  }

  function canvasBlob(cv) {
    return new Promise(function (resolve, reject) {
      if (cv.toBlob) cv.toBlob(function (b) { b ? resolve(b) : reject(new Error('toBlob 失败')); }, 'image/png');
      else reject(new Error('浏览器不支持 toBlob'));
    });
  }

  function download(blobOrText, filename, mime) {
    var blob = blobOrText instanceof Blob ? blobOrText : new Blob([blobOrText], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  /** 复制文本：Clipboard API -> execCommand -> 选中 textarea 让用户手动 Ctrl+C。返回 'api' | 'legacy' | 'manual' */
  function copyText(text, fallbackEl) {
    function legacy() {
      var ta = fallbackEl || document.createElement('textarea'), temp = !fallbackEl, ok = false;
      if (temp) { ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(ta); }
      try { ta.focus(); ta.select(); ta.setSelectionRange(0, text.length); ok = document.execCommand('copy'); } catch (e) { ok = false; }
      if (temp) ta.remove();
      return ok ? 'legacy' : 'manual';
    }
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return 'api'; }, function () { return legacy(); });
    }
    return Promise.resolve(legacy());
  }

  root.PixelExport = { frameCanvas: frameCanvas, renderPNG: renderPNG, canvasBlob: canvasBlob, download: download, copyText: copyText };
})(window);
