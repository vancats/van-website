// VanCats Nexus 统一 Cloudflare Worker（承载 vancats.me 主站、/api/* 与 5 座子域名静态路由）
import handleApi from './hub/bot/api-handler.mjs';

const SUBDOMAIN_PREFIX = {
  'arcade.vancats.me': '/arcade',
  'pixel.vancats.me': '/pixel',
  'synth.vancats.me': '/synth',
  'oracle.vancats.me': '/oracle',
  'lawn.vancats.me': '/lawn-defense',
};

const FAVICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#111113"/><text x="32" y="45" font-size="36" text-anchor="middle" fill="#e8c26a">⚡</text></svg>';

function withHeaders(res, { cors = false, frameAncestors = false } = {}) {
  const h = new Headers(res.headers);
  h.set('x-content-type-options', 'nosniff');
  h.set('referrer-policy', 'strict-origin-when-cross-origin');
  if (cors) h.set('access-control-allow-origin', '*');
  if (frameAncestors) {
    h.delete('x-frame-options');
    h.set('content-security-policy', "frame-ancestors 'self' https://vancats.me https://*.vancats.me");
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();

    // www 规范化重定向至根域
    if (host === 'www.vancats.me') {
      return Response.redirect(`https://vancats.me${url.pathname}${url.search}`, 301);
    }

    // 统一 API 路由（VanBot / VanPulse / Probe / Audit / Feeds / Guestbook / GitHub）
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return handleApi(request, env);
    }

    if (url.pathname === '/favicon.ico') {
      return new Response(request.method === 'HEAD' ? null : FAVICON_SVG, {
        status: 200,
        headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400' },
      });
    }

    // 跨站探针 SDK：全域名可访问并开放 CORS
    if (url.pathname.startsWith('/sdk/')) {
      const res = await env.ASSETS.fetch(new Request(new URL(url.pathname, url.origin), request));
      return withHeaders(res, { cors: true });
    }

    // 短链 /go/<slug>：返回主站入口 HTML 交由前端路由跳转
    if (url.pathname.startsWith('/go/')) {
      const res = await env.ASSETS.fetch(new Request(new URL('/index.html', url.origin), request));
      return withHeaders(res);
    }

    // 独立子域名重写到 dist 对应子目录
    const prefix = SUBDOMAIN_PREFIX[host];
    if (prefix) {
      const targetPath = url.pathname.startsWith(prefix + '/') || url.pathname === prefix
        ? url.pathname
        : prefix + (url.pathname.startsWith('/') ? url.pathname : '/' + url.pathname);
      const rewritten = new Request(new URL(targetPath + url.search, url.origin), request);
      const res = await env.ASSETS.fetch(rewritten);
      return withHeaders(res, { frameAncestors: true });
    }

    // 主站 vancats.me 及 *.workers.dev 预览
    const res = await env.ASSETS.fetch(request);
    return withHeaders(res, {
      cors: url.pathname.startsWith('/sdk/'),
      frameAncestors: /^\/(arcade|pixel|synth|oracle|travel|pbz|lawn-defense)(\/|$)/.test(url.pathname),
    });
  },
};
