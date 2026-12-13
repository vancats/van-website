// Cloudflare Pages Functions：/api/* 统一入口，逻辑见 hub/bot/api-handler.mjs
import handleRequest from '../../bot/api-handler.mjs';

export const onRequest = (context) => handleRequest(context.request, context.env);
