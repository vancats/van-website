// VanCats 统一 Cloudflare Worker（承载 vancats.me 主站、D1 云端 API、短链 302 重定向、OG 元数据注入与 5 座子域名路由）
import handleApi from './hub/bot/api-handler.mjs';
import { createDbAdapter } from './hub/bot/db-adapter.mjs';
import { APPS, SITES, MINI_GAMES } from './hub/js/catalog.js';

const SUBDOMAIN_PREFIX = {
  'arcade.vancats.me': '/arcade',
  'pixel.vancats.me': '/pixel',
  'synth.vancats.me': '/synth',
  'oracle.vancats.me': '/oracle',
  'lawn.vancats.me': '/lawn-defense',
  'travel.vancats.me': '/travel',
  'pbz.vancats.me': '/pbz',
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

function rewriteOgHtml(res, meta) {
  if (typeof HTMLRewriter === 'undefined') return res;
  let headInjected = false;
  return new HTMLRewriter()
    .on('title', {
      element(el) {
        if (meta.title) el.setInnerContent(meta.title);
      },
    })
    .on('meta[name="description"]', {
      element(el) {
        if (meta.description) el.setAttribute('content', meta.description);
      },
    })
    .on('meta[property="og:title"], meta[name="twitter:title"]', {
      element(el) {
        if (meta.title) el.setAttribute('content', meta.title);
      },
    })
    .on('meta[property="og:description"], meta[name="twitter:description"]', {
      element(el) {
        if (meta.description) el.setAttribute('content', meta.description);
      },
    })
    .on('meta[property="og:url"]', {
      element(el) {
        if (meta.url) el.setAttribute('content', meta.url);
      },
    })
    .on('head', {
      element(el) {
        if (!headInjected && meta.noindex) {
          headInjected = true;
          el.append('<meta name="robots" content="noindex,nofollow">', { html: true });
        }
      },
    })
    .transform(res);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();

    // www 规范化重定向至根域
    if (host === 'www.vancats.me') {
      return Response.redirect(`https://vancats.me${url.pathname}${url.search}`, 301);
    }

    // 统一 API 路由
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return handleApi(request, env);
    }

    // 动态 RSS / JSON Feed（包含 D1 新增的公开文章）
    if (url.pathname === '/feed.xml' || url.pathname === '/feed.json') {
      const apiUrl = new URL(`/api${url.pathname}`, url.origin);
      return handleApi(new Request(apiUrl, request), env);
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

    // 短链 /go/<slug>：服务端直查 D1 并返回 HTTP 302 重定向（跨设备通用）
    const goMatch = url.pathname.match(/^\/go\/([^/]+)\/?$/);
    if (goMatch) {
      const slug = decodeURIComponent(goMatch[1]).toLowerCase().replace(/[^a-z0-9-]/g, '');
      const db = createDbAdapter(env.DB);
      const link = await db.getShortlink(slug);
      if (link?.target) {
        const target = link.target.startsWith('/') ? new URL(link.target, url.origin).href : link.target;
        ctx?.waitUntil?.(db.incrementShortlinkClick(slug).catch(() => {}));
        return Response.redirect(target, 302);
      }
      const site = SITES.find((s) => s.slug === slug || s.subdomain === slug);
      if (site) {
        return Response.redirect(`https://${site.subdomain || site.slug}.vancats.me`, 302);
      }
      const res = withHeaders(await env.ASSETS.fetch(new Request(new URL('/', url.origin), { method: 'GET' })));
      const notFoundRes = new Response(res.body, { status: 404, statusText: 'Not Found', headers: res.headers });
      return rewriteOgHtml(notFoundRes, { title: '短链未找到 · VanCats', description: '该短链不存在或已失效', url: url.href, noindex: true });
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

    // 主站分享页与清洁路由：/p/:slug, /app/:id, /d/:code, /play, /notes, /tools, /admin
    const fetchIndexHtml = () => env.ASSETS.fetch(new Request(new URL('/', url.origin), { method: 'GET' }));

    const articleMatch = url.pathname.match(/^\/p\/([^/]+)\/?$/);
    if (articleMatch) {
      const slug = decodeURIComponent(articleMatch[1]);
      const db = createDbAdapter(env.DB);
      const note = await db.getNoteBySlug(slug, { includePrivate: false });
      const res = withHeaders(await fetchIndexHtml());
      const meta = note
        ? { title: `${note.title} · VanCats`, description: note.summary || note.title, url: `${url.origin}/p/${note.slug}` }
        : { title: '文章未找到 · VanCats', description: 'VanCats 数字花园与技术随笔', url: url.href };
      return rewriteOgHtml(res, meta);
    }

    const appMatch = url.pathname.match(/^\/app\/([^/]+)\/?$/);
    if (appMatch) {
      const id = decodeURIComponent(appMatch[1]).toLowerCase();
      const app = APPS.find((a) => a.id === id);
      const res = withHeaders(await fetchIndexHtml());
      const meta = app
        ? { title: `${app.name} v${app.version} · 原生 macOS 工具 · VanCats`, description: `${app.tagline} — ${app.desc}`, url: `${url.origin}/app/${app.id}` }
        : { title: 'macOS 原生套件 · VanCats', description: '纯 Swift / AppKit 零依赖 macOS 效率工具套件', url: url.href };
      return rewriteOgHtml(res, meta);
    }

    const dropMatch = url.pathname.match(/^\/d\/([A-Za-z0-9]{4,12})\/?$/);
    if (dropMatch) {
      const res = withHeaders(await fetchIndexHtml());
      return rewriteOgHtml(res, {
        title: `跨设备速传 · 取件码 ${dropMatch[1].toUpperCase()} · VanCats`,
        description: '通过取件码安全提取跨设备云端速传内容。',
        url: url.href,
        noindex: true,
      });
    }

    if (/^\/(play|notes|tools|admin|bot)\/?$/.test(url.pathname)) {
      const seg = url.pathname.replace(/\//g, '');
      const res = withHeaders(await fetchIndexHtml());
      const routeMeta = {
        play: { title: '游乐场 · 引力猫轨道 & 色彩直觉 · VanCats', description: `体验 ${MINI_GAMES.map((g) => g.name).join('与')}，冲刺全球 D1 排行榜。`, url: `${url.origin}/play` },
        notes: { title: '文章与数字花园 · VanCats', description: '工程实践、macOS Swift 工具开发复盘与架构思考。', url: `${url.origin}/notes` },
        tools: { title: '跨设备实用工具箱 · VanCats', description: '跨设备云端速传、开发编解码、二维码生成、AES-GCM 加密保险箱、全球汇率与番茄钟。', url: `${url.origin}/tools` },
        admin: { title: '站长控制台 · VanCats', description: 'VanCats 站点监控、短链管理与内容后台。', url: `${url.origin}/admin`, noindex: true },
        bot: { title: 'VanBot · 个人运维助手 · VanCats', description: 'VanBot 运维控制台', url: `${url.origin}/bot`, noindex: true },
      }[seg];
      return rewriteOgHtml(res, routeMeta);
    }

    // 主站 vancats.me 及 *.workers.dev 预览
    const res = await env.ASSETS.fetch(request);
    return withHeaders(res, {
      cors: url.pathname.startsWith('/sdk/'),
      frameAncestors: /^\/(arcade|pixel|synth|oracle|travel|pbz|lawn-defense)(\/|$)/.test(url.pathname),
    });
  },
};
