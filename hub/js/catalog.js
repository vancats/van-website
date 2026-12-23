// VanCats 主站资产目录：网站、macOS 工具、开源项目与初始笔记。

export const SITES = [
  {
    slug: 'travel', subdomain: 'travel', name: '土耳其跨年旅行', en: 'Türkiye NYE Trip', tag: '网站',
    desc: '土耳其跨年行程、交通与预算一页掌握。',
    repo: 'https://github.com/vancats/van-website/tree/main/travel', host: 'Netlify',
  },
  {
    slug: 'pbz', subdomain: 'pbz', name: '影之刃零 · 收集图鉴', en: 'Phantom Blade Zero Atlas', tag: '游戏',
    desc: '武器、配件、药品与成就收集图鉴，支持搜索过滤与进度备份。',
    repo: 'https://github.com/vancats/van-website/tree/main/pbz', host: 'Netlify',
  },
  {
    slug: 'arcade', subdomain: 'arcade', name: '喵星街机厅', en: 'Neon Cat Arcade', tag: '游戏',
    desc: '3 合 1 复古街机合集：赛博跑酷、黑洞破壁、量子破译与本地高分榜。',
    repo: 'https://github.com/vancats/van-website/tree/main/arcade', host: 'Cloudflare',
  },
  {
    slug: 'pixel', subdomain: 'pixel', name: '像素猫宇宙工坊', en: 'PixelVerse Studio', tag: '创作',
    desc: '像素画与多帧洋葱皮帧动画编辑器，支持 PNG / SVG / CSS 导出。',
    repo: 'https://github.com/vancats/van-website/tree/main/pixel', host: 'Cloudflare',
  },
  {
    slug: 'synth', subdomain: 'synth', name: '喵波音序实验室', en: 'MeowSynth', tag: '创作',
    desc: 'WebAudio 16 步多轨音序器与环境白噪音混音台，支持频谱与 URL 分享。',
    repo: 'https://github.com/vancats/van-website/tree/main/synth', host: 'Cloudflare',
  },
  {
    slug: 'oracle', subdomain: 'oracle', name: '赛博玄学与时空胶囊', en: 'Cyber Oracle', tag: '网站',
    desc: '程序员老黄历、灵感塔罗、决策转盘与 AES-GCM 加密时空胶囊。',
    repo: 'https://github.com/vancats/van-website/tree/main/oracle', host: 'Cloudflare',
  },
  {
    slug: 'lawn-defense', subdomain: 'lawn', name: '草坪保卫战', en: 'Lawn Defense', tag: '游戏',
    desc: '零依赖策略塔防小游戏：植物布阵、波次防守，浏览器与小游戏双端可玩。',
    repo: 'https://github.com/vancats/van-website/tree/main/lawn-defense', host: 'Cloudflare',
  },
];

export const APPS = [
  {
    id: 'cleanbar', name: 'Van CleanBar', app: 'CleanBar.app', version: '0.1.4', bundleId: 'me.vancats.cleanbar',
    desc: '原生 macOS 顶部菜单栏图标与保护覆盖实时活动隐藏工具（纯 Swift / AppKit）。',
    highlights: ['自由隐藏菜单栏任意图标与系统保护覆盖', '隐藏顶部蓝色胶囊实时活动并防唤醒反弹', 'LaunchAgent 开机自启 + latest.json 自动更新'],
    repo: 'https://github.com/vancats/van-cleanbar',
    install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-cleanbar/main/scripts/install.sh | bash',
  },
  {
    id: 'quickbar', name: 'Van QuickBar', app: 'QuickBar.app', version: '1.0.12', bundleId: 'me.vancats.quickbar',
    desc: '原生 Swift 启动器：应用启动、Spotlight 文件检索、Google 搜索与多源实时翻译。',
    highlights: ['应用 → 文件 → Google 统一排序', '有道 / OpenAI 兼容模型翻译', '免辅助功能权限，9 个 Swift 文件'],
    repo: 'https://github.com/vancats/van-quick-bar',
    install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-quick-bar/main/install.sh | bash',
  },
  {
    id: 'rightclick', name: 'Van RightClick', app: 'RightClick.app', version: '0.1.5', bundleId: 'me.vancats.rightclick',
    desc: '原生访达右键增强（Swift + FinderSync）：新建常见空白文件、彻底删除、剪切与拷贝路径。',
    highlights: ['新建 8 种格式空白文件', '自定义打开方式（VS Code / Cursor / Rex）', 'Releases latest.json 自动更新'],
    repo: 'https://github.com/vancats/van-rightclick',
    install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-rightclick/main/scripts/install.sh | bash',
  },
  {
    id: 'shortcut', name: 'Van Shortcut Launcher', app: 'ShortcutLauncher.app', version: '0.1.3', bundleId: 'me.vancats.shortcut-launcher',
    desc: '应用全局快捷键启动器：为任意应用绑定热键，一键唤出或隐藏。',
    highlights: ['Carbon 全局热键，免辅助功能权限', '可视化录制与冲突回滚', 'LaunchAgent 开机自启 + 免限流更新'],
    repo: 'https://github.com/vancats/van-shortcut-launcher',
    install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-shortcut-launcher/main/install.sh | bash',
  },
  {
    id: 'snapflow', name: 'Van SnapFlow', app: 'SnapFlow.app', version: '0.1.12', bundleId: 'me.vancats.snapflow',
    desc: '窗口分屏 + AltTab 风格实时缩略图切窗（Swift / AppKit / ScreenCaptureKit）。',
    highlights: ['15 项分屏与调度快捷键', '双模式实时缩略图切窗', '固定签名，更新无需重新授权'],
    repo: 'https://github.com/vancats/van-snapflow',
    install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-snapflow/main/scripts/install.sh | bash',
  },
];

export const LABS = [
  {
    id: 'pixel-canvas-mcp', name: 'Pixel Canvas MCP', tag: 'MCP App',
    desc: '基于 MCP SDK v2 + MCP Apps 扩展的 AI 协作 16×16 像素画板，普通客户端自动降级为 Emoji 像素图。',
    install: 'pnpm install && pnpm run build && node dist/src/server.js', repo: '',
  },
  {
    id: 'vertex-gemini', name: 'Vertex Gemini', tag: 'AI 网关',
    desc: '通过 Google Cloud Vertex AI 调用 Gemini，提供浏览器测试页与 OpenAI 兼容 /v1/chat/completions 接口。',
    install: 'cp .env.example .env && npm start', repo: '',
  },
  {
    id: 'learn-agent', name: 'Learn Agent', tag: 'Agent',
    desc: '从零手写 Agent Loop、工具注册表、重试与死循环检测，基于 Vercel AI SDK。',
    install: 'pnpm install && pnpm dev', repo: 'https://github.com/vancats/learn-agent',
  },
  {
    id: 'todo-demo', name: 'Todo 全栈工程', tag: '全栈',
    desc: 'Vite TypeScript + Java 21 Spring Boot 3.4 + MySQL 三层架构联调实战工程。',
    install: 'cd Common/todo-demo/backend && mvn spring-boot:run', repo: '',
  },
];

export const THEMES = [
  { id: 'dark', name: '深色' },
  { id: 'light', name: '浅色' },
];

export const SEED_NOTES = [
  {
    id: 'n-quickbar', title: 'QuickBar 复盘：9 个 Swift 文件替代 Alfred', tags: ['macOS', 'Swift'], date: '2026-12-08',
    body: '## 为什么自己写\n\nAlfred 的高频场景其实只有四个：**启动应用、找文件、搜 Google、翻译**。\n\n## 关键决策\n\n- 用 `NSMetadataQuery` 直接查 Spotlight，零索引成本\n- `DispatchSource` 监听 `/Applications`，新装应用立即可搜\n- Carbon 热键，**不需要辅助功能权限**\n\n## 教训\n\nad-hoc 签名跨机会被 Gatekeeper 拦截，`xattr -cr` 是必备说明。',
  },
  {
    id: 'n-latestjson', title: '免限流自动更新：latest.json 方案', tags: ['macOS', '架构'], date: '2026-12-11',
    body: '## 问题\n\n`api.github.com` 匿名 60 次/小时，用户多了容易触发限流。\n\n## 方案\n\nRelease 资产里放一个 `latest.json`，直链读取不走 API：\n\n```json\n{ "version": "0.1.9", "url": "...zip", "sha256": "..." }\n```\n\n下载后校验 **SHA256 + codesign + Bundle ID**，再原子替换重启。',
  },
  {
    id: 'n-mcp', title: 'MCP Apps 初体验：在对话里画像素画', tags: ['AI', 'MCP'], date: '2026-11-30',
    body: '## 核心\n\n工具返回 `ui://pixel-canvas/view.html` 资源，宿主渲染成可交互 iframe。\n\n- `paint_pixels` 原子批量写入，越界整批回滚\n- 不支持 Apps 的客户端降级为 Emoji 方块\n\n## 注意事项\n\n纯内存存储 + LRU 64 张上限，重启后清空。',
  },
  {
    id: 'n-hub', title: 'VanCats 主站：零构建极简平台架构', tags: ['Web', '架构'], date: '2026-12-13',
    body: '## 原则\n\n原生 ES Modules + CSS 变量，**无打包即可运行**。\n\n## 数据流\n\n1. 子站引入 `van-probe.js`\n2. BroadcastChannel 同机零延迟互通\n3. `/api/telemetry` 与 `/api/probe` 聚合真实状态\n\n同一份 `api-handler.mjs` 运行在 Cloudflare、Netlify 与本地 Node。',
  },
];

// 仅供后端 /feed.xml 与 /feed.json 生成订阅条目使用
export const TIMELINE = [
  { date: '2026-12-13', title: 'VanCats 主站与子站矩阵上线', desc: 'travel / pbz / arcade / pixel / synth / oracle / lawn 七座子站统一接入监控。', kind: 'site' },
  { date: '2026-12-11', title: 'Van RightClick & Van SnapFlow 发布', desc: '原生 Swift 访达右键增强与窗口分屏工具，统一 latest.json 自动更新。', kind: 'app' },
  { date: '2026-12-07', title: 'Van QuickBar & Van Shortcut Launcher 发布', desc: '免辅助功能权限的原生 macOS 效率启动器套件。', kind: 'app' },
];

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '0.0.0.0', ''];
export const isLocalEnv = () => typeof location !== 'undefined' && (
  LOCAL_HOSTS.includes(location.hostname) || location.protocol === 'file:' || location.hostname.endsWith('.local')
);

// mode: 'auto' | 'local' | 'online'
export function siteUrl(site, mode = 'auto') {
  const s = typeof site === 'string' ? SITES.find((x) => x.slug === site || x.subdomain === site) : site;
  if (!s) return '/';
  const local = mode === 'local' || (mode === 'auto' && isLocalEnv());
  if (local) return `/${s.slug}/`;
  return `https://${s.subdomain || s.slug}.vancats.me`;
}
