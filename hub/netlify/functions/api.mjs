// Netlify Functions v2：/api/* 统一入口，逻辑见 hub/bot/api-handler.mjs
import handleRequest from '../../bot/api-handler.mjs';

export default (request) => handleRequest(request, globalThis.Netlify?.env?.toObject?.() || {});

export const config = { path: ['/api', '/api/*'] };
