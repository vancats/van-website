# vancats.me 双云架构与子域名挂载指南

两种零成本方案，可随时切换、可混用：

| 方案 | 访问方式 | 适合 |
| --- | --- | --- |
| **A. 一站式全挂载** | `vancats.me/<slug>/` | 立刻可用，一个项目、一次构建 |
| **B. 独立子域名分流** | `<slug>.vancats.me` | 各站独立发布、独立回滚 |

## 1. 域名规划

| 域名 | 内容 | 推荐托管 | 构建目录 |
| --- | --- | --- | --- |
| `vancats.me` / `www.vancats.me` | 个人主站 + VanBot AI + VanPulse 监控 + `/api/*` | **Cloudflare Pages**（含 Pages Functions） | 仓库根（`node build-dist.mjs` → `dist`） |
| `travel.vancats.me` | 土耳其跨年旅行站 | **Netlify**（保持现状，100% 兼容） | `travel` |
| `pbz.vancats.me` | 影之刃零收集图鉴 | **Netlify**（保持现状，100% 兼容） | `pbz` |
| `arcade.vancats.me` | 喵星街机厅 | Cloudflare Pages 或 Netlify | `arcade` |
| `pixel.vancats.me` | 像素猫宇宙工坊 | Cloudflare Pages 或 Netlify | `pixel` |
| `synth.vancats.me` | 喵波音序实验室 | Cloudflare Pages 或 Netlify | `synth` |
| `oracle.vancats.me` | 赛博玄学与时空胶囊 | Cloudflare Pages 或 Netlify | `oracle` |

草坪保卫战（`van-miniprogram/lawn-defense`）仅随主站挂载在 `vancats.me/lawn-defense/`。DNS 记录模板见 [dns-vancats-me.json](./dns-vancats-me.json)。

## 2. 统一构建

```sh
node build-dist.mjs      # 零依赖、幂等；子站缺失时仅提示并跳过
```

产物：

- `dist/`：主站（hub 根）、`dist/sdk/`、`dist/<slug>/`、`dist/manifest.json`（站点、文件数、构建时间）。
- 每个子站额外带 `dist/<slug>/sdk/van-probe.js` 兜底，无论独立子域还是子路径访问，探针都不会 404。
- `functions/`（仓库根，已 gitignore）：由 `hub/functions` 同步，供 Cloudflare Pages Functions 使用（Pages 要求 `functions/` 与项目根同级）。
- Netlify Functions 直接读取 `hub/netlify/functions`。

## 3. 方案 A：一站式全挂载

### Cloudflare Pages（推荐，主站）

1. Dashboard → Workers & Pages → Create → Pages → 连接 GitHub 仓库 `vancats/van-website`。
2. Framework preset：None；Build command：`node build-dist.mjs`；Build output directory：`dist`；Root directory：留空。
3. 自定义域名添加 `vancats.me` 与 `www.vancats.me`。
4. 或命令行发布：`deploy/deploy-cloudflare.sh --project vancats-me`（先加 `--dry-run` 预检）。

### Netlify（备份或全挂载）

1. 新建站点，连接同一仓库，Base directory 留空；`netlify.toml` 已配置 `command`/`publish`/`functions` 与 `/api/*`、`/go/*`、`/sdk/*` 规则。
2. 或命令行：`deploy/deploy-netlify.sh --site <站点ID> --prod`（先加 `--dry-run`）。

## 4. 方案 B：独立子域名

### Netlify 子站（travel / pbz 已在用，其余同理）

- Base directory 设为 `<slug>`，无构建命令，发布目录 `.`（各子目录自带 `netlify.toml`）。
- Domain management 添加 `<slug>.vancats.me`，DNS 加 CNAME 指向 `<站点>.netlify.app`。

### Cloudflare Pages 子站

- 新建 Pages 项目，Root directory 设为 `<slug>`，无构建命令，输出目录 `/`（或留空）。
- Custom domains 添加 `<slug>.vancats.me`（域名托管在 Cloudflare 时会自动建 CNAME）。

### 探针跨域

子站探针默认先请求本站 `/sdk/van-probe.js`，失败回退 `https://vancats.me/sdk/van-probe.js`。主站 `_headers`/`netlify.toml` 已对 `/sdk/*` 设置 `Access-Control-Allow-Origin: *`。遥测上报端点需写成绝对地址，例如 `data-endpoint="https://vancats.me/api/telemetry"`。

## 5. 目录对应的配置文件

| 文件 | 作用 |
| --- | --- |
| `netlify.toml` | 根级统一部署（Netlify） |
| `wrangler.toml` | 根级 Cloudflare Pages（`pages_build_output_dir = "dist"`） |
| `hub/netlify.toml`、`hub/wrangler.toml` | 仅发布主站的单目录模式 |
| `hub/_headers`、`hub/_redirects` | 安全头、`/sdk/*` CORS、`/go/*` 短链回退（两云通用） |

## 6. 自检清单

- [ ] `node build-dist.mjs` 无报错，`dist/manifest.json` 中各站 `status` 为 `ok`
- [ ] `npm test` 通过
- [ ] `deploy/deploy-cloudflare.sh --dry-run`、`deploy/deploy-netlify.sh --dry-run` 预检通过
- [ ] 上线后访问 `/api/health`、`/sdk/van-probe.js`（响应头含 CORS）、`/arcade/` 等
