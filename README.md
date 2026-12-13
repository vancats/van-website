# van-website

VanCats 个人平台：主站 `vancats.me`（`hub/`）+ 子站矩阵 + 遥测 SDK（`sdk/`），支持 **Cloudflare Pages** 与 **Netlify** 双云发布。

## 目录

| 目录 | 说明 |
| --- | --- |
| `hub/` | 主站、VanBot AI、`/api/*` 后端（Pages Functions / Netlify Functions / 本地 server） |
| `sdk/` | VanPulse 探针与聚合核心 |
| `travel/` `pbz/` | 现有 Netlify 子站（不改动） |
| `arcade/` `pixel/` `synth/` `oracle/` | 新子站 |
| `deploy/` | 发布脚本、DNS 模板、[双云部署指南](deploy/CLOUDFLARE_NETLIFY_GUIDE.md) |

## 常用命令

```sh
npm run dev      # 本地全栈预览 http://localhost:4321
npm run build    # node build-dist.mjs → dist/（零依赖、幂等）
npm test         # 遥测核心 + AI Bot 自测
deploy/deploy-cloudflare.sh --dry-run
deploy/deploy-netlify.sh --dry-run
```

`dist/` 与 `functions/` 为构建产物，已被 `.gitignore` 忽略。完整域名规划与挂载方式见 [部署指南](deploy/CLOUDFLARE_NETLIFY_GUIDE.md)。
