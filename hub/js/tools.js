// 纯工具函数：转义、Markdown、QR 码、编解码、WebCrypto 加密、汇率、体检归一化、Webhook 与环境白噪音。

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const uid = (p = 'id') => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
  const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15;
  return (c === 'x' ? r : (r & 3) | 8).toString(16);
}));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const fmtTime = (ts) => { const d = new Date(ts); return isNaN(d) ? '—' : d.toLocaleTimeString('zh-CN', { hour12: false }); };
export const fmtDate = (ts) => { const d = new Date(ts); return isNaN(d) ? '—' : d.toLocaleString('zh-CN', { hour12: false }); };
export const ago = (ts) => {
  const s = Math.max(0, (Date.now() - new Date(ts)) / 1000);
  if (s < 60) return `${s | 0} 秒前`;
  if (s < 3600) return `${(s / 60) | 0} 分钟前`;
  if (s < 86400) return `${(s / 3600) | 0} 小时前`;
  return `${(s / 86400) | 0} 天前`;
};
export const slugify = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  }
}

export function downloadFile(name, content, type = 'text/plain;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

export const readingMinutes = (text) => Math.max(1, Math.round(
  ((String(text).match(/[\u4e00-\u9fa5]/g) || []).length / 400) +
  (String(text).replace(/[\u4e00-\u9fa5]/g, ' ').split(/\s+/).filter(Boolean).length / 220)
));

// 轻量安全 Markdown 渲染：先整体 HTML 转义，再生成标签
export function md(src) {
  const blocks = [];
  const text = esc(src).replace(/```(\w*)\n([\s\S]*?)```/g, (_, _l, code) => {
    blocks.push(`<pre><code>${code.replace(/\n$/, '')}</code></pre>`);
    return `\u0000${blocks.length - 1}\u0000`;
  });
  const inline = (s) => s
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  return text.split(/\n{2,}/).map((para) => {
    const p = para.trim(); if (!p) return '';
    if (/^\u0000\d+\u0000$/.test(p)) return blocks[+p.slice(1, -1)];
    const h = p.match(/^(#{1,4})\s+(.*)$/);
    if (h && !p.includes('\n')) return `<h${h[1].length + 1}>${inline(h[2])}</h${h[1].length + 1}>`;
    const lines = p.split('\n');
    if (lines.every((l) => /^\s*[-*]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*]\s+/, ''))}</li>`).join('')}</ul>`;
    if (lines.every((l) => /^\s*\d+\.\s+/.test(l))) return `<ol>${lines.map((l) => `<li>${inline(l.replace(/^\s*\d+\.\s+/, ''))}</li>`).join('')}</ol>`;
    if (lines.every((l) => /^&gt;\s?/.test(l))) return `<blockquote>${inline(lines.map((l) => l.replace(/^&gt;\s?/, '')).join('<br>'))}</blockquote>`;
    return lines.map((l) => {
      const hh = l.match(/^(#{1,4})\s+(.*)$/);
      return hh ? `<h${hh[1].length + 1}>${inline(hh[2])}</h${hh[1].length + 1}>` : `<p>${inline(l)}</p>`;
    }).join('').replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[i]);
  }).join('\n');
}

// ---------- 编解码与摘要 ----------
export const b64encode = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
export const b64decode = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.trim()), (c) => c.charCodeAt(0)));
export async function digest(algo, text) {
  const buf = await crypto.subtle.digest(algo, new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------- 零知识加密保险箱（PBKDF2-SHA256 150k + AES-GCM-256） ----------
export const VAULT_ITER = 150000;
const bytesToB64 = (buf) => {
  const u = new Uint8Array(buf); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
const b64ToBytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function deriveVaultKey(pw, salt, iter = VAULT_ITER) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function sealVaultBox(key, salt, items) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(items)));
  return { v: 1, kdf: 'PBKDF2-SHA256', iter: VAULT_ITER, cipher: 'AES-GCM-256', salt: bytesToB64(salt), iv: bytesToB64(iv), ct: bytesToB64(ct), updatedAt: Date.now() };
}
export async function openVaultBox(box, pw) {
  const salt = b64ToBytes(box.salt), key = await deriveVaultKey(pw, salt, box.iter || VAULT_ITER);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(box.iv) }, key, b64ToBytes(box.ct));
  return { key, salt, items: JSON.parse(new TextDecoder().decode(pt)) };
}

// ---------- 色卡提取 & 汇率 ----------
export const findHexColors = (text) => [...new Set((String(text).match(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi) || []).map((c) => c.toLowerCase()))].slice(0, 12);
export const FX_FALLBACK = { base: 'CNY', rates: { CNY: 1, TRY: 5.92, USD: 0.1405, EUR: 0.1208, JPY: 21.6 }, source: '离线基准汇率（兜底）' };
export const convertFx = (amount, from, to, rates) => (+amount / rates[from]) * rates[to];

// ---------- 站点安全头与 SEO 体检 ----------
const hasVal = (v) => v === true || (typeof v === 'string' && v.trim() !== '') || (v && typeof v === 'object' && (v.ok || v.present || v.value));
const strVal = (v) => (typeof v === 'string' ? v : v && typeof v === 'object' ? (v.value || '') : '');
export function normalizeAudit(j, slug) {
  const H = j.headers || {}, S = j.seo || {};
  const headers = [
    ['Content-Security-Policy', H.csp ?? H['content-security-policy']],
    ['X-Content-Type-Options', H.xContentTypeOptions ?? H['x-content-type-options']],
    ['Referrer-Policy', H.referrerPolicy ?? H['referrer-policy']],
    ['Access-Control-Allow-Origin', H.cors ?? H['access-control-allow-origin']],
  ].map(([k, v]) => ({ k, ok: !!hasVal(v), v: strVal(v) }));
  const seo = [
    ['<title>', S.title, typeof S.title === 'string' ? S.title : ''],
    ['meta description', S.hasDescription],
    ['favicon', S.hasIcon],
    ['viewport', S.hasViewport],
    ['van-probe.js', S.hasVanProbe],
  ].filter(([, v]) => v !== undefined).map(([k, v, t]) => ({ k, ok: !!hasVal(v), v: t || '' }));
  const all = [...headers, ...seo];
  const score = Number.isFinite(+j.score) ? Math.round(+j.score) : Math.round((all.filter((x) => x.ok).length / Math.max(1, all.length)) * 100);
  return {
    target: j.target || slug, url: j.url || '', ok: j.ok !== false, status: j.status || 0,
    latencyMs: j.latencyMs ?? null, sizeBytes: j.sizeBytes ?? null, score, headers, seo,
    recommendations: j.recommendations || all.filter((x) => !x.ok).map((x) => `补充 ${x.k}`),
    source: j.source || '/api/audit',
  };
}
export async function runSiteAudit(slug = 'hub') {
  try {
    const r = await fetch(`/api/audit?target=${encodeURIComponent(slug)}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return normalizeAudit(await r.json(), slug);
  } catch (e) {
    try {
      const url = slug === 'hub' ? '/' : `/${slug}/`, t0 = performance.now();
      const r = await fetch(url, { cache: 'no-store' });
      const html = await r.text(), h = (n) => r.headers.get(n) || '';
      return normalizeAudit({
        target: slug, url: new URL(url, location.href).href, ok: r.ok, status: r.status,
        latencyMs: Math.round(performance.now() - t0), sizeBytes: new Blob([html]).size,
        headers: { csp: h('content-security-policy'), xContentTypeOptions: h('x-content-type-options'), referrerPolicy: h('referrer-policy'), cors: h('access-control-allow-origin') },
        seo: {
          title: (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1]?.trim() || '',
          hasDescription: /<meta[^>]+name=["']description["']/i.test(html),
          hasIcon: /<link[^>]+rel=["'][^"']*icon/i.test(html),
          hasViewport: /<meta[^>]+name=["']viewport["']/i.test(html),
          hasVanProbe: /van-probe\.js/i.test(html),
        },
        source: '浏览器同源兜底体检',
      }, slug);
    } catch (e2) {
      return { target: slug, error: `体检失败：${e.message}（${e2.message}）` };
    }
  }
}

// ---------- QR 码（字节模式，纠错 L，版本 1–10） ----------
const gfMul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 255; };
const rsDivisor = (deg) => { const r = new Array(deg).fill(0); r[deg - 1] = 1; let root = 1; for (let i = 0; i < deg; i++) { for (let j = 0; j < deg; j++) { r[j] = gfMul(r[j], root); if (j + 1 < deg) r[j] ^= r[j + 1]; } root = gfMul(root, 2); } return r; };
const rsRem = (data, div) => { const r = div.map(() => 0); for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= gfMul(c, f); }); } return r; };
const ECC_L = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18];
const BLK_L = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4];
const rawModules = (v) => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };
const MASKS = [
  (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0, (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0,
];

export function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(text)];
  let ver = 1, cap = 0;
  for (; ver <= 10; ver++) { cap = Math.floor(rawModules(ver) / 8) - ECC_L[ver] * BLK_L[ver]; if (4 + (ver < 10 ? 8 : 16) + bytes.length * 8 <= cap * 8) break; }
  if (ver > 10) throw new Error('文本过长，无法生成二维码');
  const bits = [], put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, cap * 8 - bits.length)); put(0, (8 - bits.length % 8) % 8);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let p = 0xec; data.length < cap; p ^= 0xec ^ 0x11) data.push(p);
  const nb = BLK_L[ver], ecl = ECC_L[ver], raw = Math.floor(rawModules(ver) / 8), nShort = nb - raw % nb, shortLen = Math.floor(raw / nb), div = rsDivisor(ecl);
  const blocks = []; for (let i = 0, k = 0; i < nb; i++) { const d = data.slice(k, k + shortLen - ecl + (i < nShort ? 0 : 1)); k += d.length; const e = rsRem(d, div); if (i < nShort) d.push(0); blocks.push(d.concat(e)); }
  const cw = []; for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - ecl || j >= nShort) cw.push(b[i]); });
  const size = ver * 4 + 17, M = Array.from({ length: size }, () => new Array(size).fill(false)), F = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, d) => { M[y][x] = d; F[y][x] = true; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && y >= 0 && x < size && y < size) set(x, y, d !== 2 && d !== 4); } };
  finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
  if (ver > 1) {
    const n = Math.floor(ver / 7) + 2, step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2, pos = [6];
    for (let p = size - 7; pos.length < n; p -= step) pos.splice(1, 0, p);
    pos.forEach((a, i) => pos.forEach((b, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
  }
  const format = (mask) => {
    const d = (1 << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412, bit = (i) => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i)); set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i)); set(8, size - 8, true);
  };
  format(0);
  if (ver >= 7) {
    let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (ver << 12) | r;
    for (let i = 0; i < 18; i++) { const bt = ((b >>> i) & 1) === 1, a = size - 11 + i % 3, c = Math.floor(i / 3); set(a, c, bt); set(c, a, bt); }
  }
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < size; v++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - v : v;
      if (!F[y][x] && i < cw.length * 8) { M[y][x] = ((cw[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
    }
  }
  const base = M.map((r) => r.slice()); let best = null;
  for (let m = 0; m < 8; m++) {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) M[y][x] = F[y][x] ? M[y][x] : base[y][x] !== MASKS[m](x, y);
    format(m);
    let pen = 0, dark = 0;
    for (let y = 0; y < size; y++) {
      let rx = 1, ry = 1;
      for (let x = 0; x < size; x++) {
        if (M[y][x]) dark++;
        if (x) {
          if (M[y][x] === M[y][x - 1]) { if (++rx === 5) pen += 3; else if (rx > 5) pen++; } else rx = 1;
          if (M[x][y] === M[x - 1][y]) { if (++ry === 5) pen += 3; else if (ry > 5) pen++; } else ry = 1;
        }
        if (x && y && M[y][x] === M[y - 1][x] && M[y][x] === M[y][x - 1] && M[y][x] === M[y - 1][x - 1]) pen += 3;
      }
    }
    pen += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
    if (!best || pen < best.pen) best = { pen, m: M.map((r) => r.slice()) };
  }
  return best.m;
}

export function qrSvg(text, { fg = '#111', bg = '#fff' } = {}) {
  const m = qrMatrix(text), n = m.length + 8; let d = '';
  m.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="二维码"><rect width="${n}" height="${n}" fill="${bg}"/><path d="${d}" fill="${fg}"/></svg>`;
}

// ---------- Webhook 告警体 ----------
export function webhookPayload(channel, alert) {
  const text = `【VanCats 监控告警】${alert.site} · ${alert.metric === 'errors' ? '错误数' : '延迟'} ${alert.value} 超过阈值 ${alert.threshold}\n时间：${fmtDate(alert.ts || Date.now())}\n监控：https://vancats.me/#monitor`;
  if (channel === 'feishu') return { msg_type: 'text', content: { text } };
  if (channel === 'telegram') return { chat_id: '<YOUR_CHAT_ID>', text, parse_mode: 'HTML', disable_web_page_preview: true };
  return { username: 'VanCats Monitor', content: text.split('\n')[0], embeds: [{ title: `${alert.site} 告警`, description: text, color: 0x3b82f6, timestamp: new Date(alert.ts || Date.now()).toISOString() }] };
}

// ---------- 番茄钟环境音（雨声 / 棕噪音） ----------
let actx = null;
const voices = {};
function noiseBuffer(ctx, kind) {
  const len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
  }
  return buf;
}
export function toggleAmbient(kind, volume = 0.4) {
  if (voices[kind]) { voices[kind].stop(); delete voices[kind]; return false; }
  actx ||= new (window.AudioContext || window.webkitAudioContext)();
  actx.resume?.();
  const gain = actx.createGain(); gain.gain.value = volume; gain.connect(actx.destination);
  const src = actx.createBufferSource(); src.buffer = noiseBuffer(actx, kind === 'rain' ? 'white' : 'brown'); src.loop = true;
  const filt = actx.createBiquadFilter();
  if (kind === 'rain') { filt.type = 'bandpass'; filt.frequency.value = 2400; filt.Q.value = 0.45; }
  else { filt.type = 'lowpass'; filt.frequency.value = 900; }
  src.connect(filt).connect(gain); src.start();
  voices[kind] = { gain, stop: () => { try { src.stop(); } catch {} gain.disconnect(); } };
  return true;
}
export const setAmbientVolume = (kind, v) => { if (voices[kind]) voices[kind].gain.gain.value = v; };
export const ambientOn = (kind) => !!voices[kind];
export function beep() {
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = 880; g.gain.setValueAtTime(0.18, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.5);
    o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.5);
  } catch {}
}
