// VanCats Nexus 资产目录：所有数据来自各项目 README / VERSION / build.sh 真实信息。

export const SITES = [
  { slug: 'travel', name: '土耳其跨年旅行', en: 'Türkiye NYE Trip', icon: '🎈', tag: '旅行',
    desc: '土耳其跨年旅行规划页：行程、交通与预算一页掌握，推送 main 后 Netlify 自动发布。',
    repo: 'https://github.com/vancats/van-website/tree/main/travel', host: 'Netlify', status: 'live' },
  { slug: 'pbz', name: '影之刃零 · 收集图鉴', en: 'Phantom Blade Zero Atlas', icon: '🗡️', tag: '游戏',
    desc: '影之刃零武器、配件、药品与成就收集图鉴，支持搜索过滤、勾选进度与本地备份。',
    repo: 'https://github.com/vancats/van-website/tree/main/pbz', host: 'Netlify', status: 'live' },
  { slug: 'arcade', name: '喵星街机厅', en: 'Neon Cat Arcade', icon: '🕹️', tag: '游戏',
    desc: '3 合 1 复古霓虹街机：赛博夜猫跑酷、黑洞引力破壁、量子矩阵破译，本地高分榜与战绩卡。',
    repo: 'https://github.com/vancats/van-website/tree/main/arcade', host: 'Cloudflare', status: 'new' },
  { slug: 'pixel', name: '像素猫宇宙工坊', en: 'PixelVerse Studio', icon: '🎨', tag: '创作',
    desc: '像素画与多帧洋葱皮帧动画创作站，支持镜像画笔、PNG / SVG / CSS box-shadow 导出。',
    repo: 'https://github.com/vancats/van-website/tree/main/pixel', host: 'Cloudflare', status: 'new' },
  { slug: 'synth', name: '喵波音序实验室', en: 'MeowSynth', icon: '🎹', tag: '创作',
    desc: 'WebAudio 16 步多轨音序器 + 环境白噪音混音台，实时频谱可视化与 URL 编曲分享码。',
    repo: 'https://github.com/vancats/van-website/tree/main/synth', host: 'Cloudflare', status: 'new' },
  { slug: 'oracle', name: '赛博玄学与时空胶囊', en: 'Cyber Oracle', icon: '🔮', tag: '趣味',
    desc: '程序员老黄历、全息灵感塔罗、量子决策转盘与 AES-GCM 端到端加密时空胶囊。',
    repo: 'https://github.com/vancats/van-website/tree/main/oracle', host: 'Cloudflare', status: 'new' },
  { slug: 'lawn-defense', name: '草坪保卫战', en: 'Lawn Defense', icon: '🌻', tag: '游戏',
    desc: '类《植物大战僵尸》零依赖小游戏：4 种植物、2 种僵尸、波次与胜负判定，浏览器与微信开发者工具双端可玩。',
    repo: '', host: '主站子路径', status: 'live', noSubdomain: true },
];

export const APPS = [
  { id: 'quickbar', name: 'Van QuickBar', app: 'QuickBar.app', icon: '⚡', version: '1.0.10', bundleId: 'me.vancats.quickbar',
    desc: '替代 Alfred 高频场景的原生 Swift 启动器：应用启动、Spotlight 文件检索、Google 搜索与多源实时翻译。',
    highlights: ['应用 → 文件 → Google 统一排序', '有道 / OpenAI 兼容大模型翻译', '无需辅助功能权限，9 个 Swift 文件'],
    repo: 'https://github.com/vancats/van-quick-bar',
    install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-quick-bar/main/install.sh | bash' },
  { id: 'rightclick', name: 'Van RightClick', app: 'RightClick.app', icon: '🖱️', version: '0.1.5', bundleId: 'me.vancats.rightclick',
    desc: '原生访达右键增强（Swift + FinderSync）：新建 Office / WPS / Markdown 文件、彻底删除、剪切移动、拷贝路径。',
    highlights: ['新建 8 种格式空白文件', '自定义打开方式（VS Code / Cursor / Rex…）', 'Releases latest.json 自动更新'],
    repo: 'https://github.com/vancats/van-rightclick',
    install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-rightclick/main/scripts/install.sh | bash' },
  { id: 'shortcut', name: 'Van Shortcut Launcher', app: 'ShortcutLauncher.app', icon: '⌘', version: '0.1.3', bundleId: 'me.vancats.shortcut-launcher',
    desc: '替代 Thor 的应用快捷键启动器：为任意应用绑定全局热键，一键启动、呼出或隐藏。',
    highlights: ['Carbon 全局热键，免辅助功能权限', '可视化录制与冲突回滚', 'LaunchAgent 开机自启 + 免限流更新'],
    repo: 'https://github.com/vancats/van-shortcut-launcher',
    install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-shortcut-launcher/main/install.sh | bash' },
  { id: 'snapflow', name: 'Van SnapFlow', app: 'SnapFlow.app', icon: '🪟', version: '0.1.9', bundleId: 'me.vancats.snapflow',
    desc: '窗口分屏 + AltTab 风格缩略图窗口切换（Swift / AppKit / ScreenCaptureKit）。',
    highlights: ['15 项分屏与调度快捷键', '双模式实时缩略图切窗', '固定签名，更新无需重新授权'],
    repo: 'https://github.com/vancats/van-snapflow',
    install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-snapflow/main/scripts/install.sh | bash' },
];

export const LABS = [
  { id: 'pixel-canvas-mcp', name: 'Pixel Canvas MCP', icon: '🧩', tag: 'MCP App',
    desc: '基于 MCP SDK v2 + MCP Apps 扩展的 AI 协作 16×16 像素画板：对话内手绘、撤销重做、AI 点评续画，普通客户端降级为 Emoji 像素图。',
    install: 'pnpm install && pnpm run build && node dist/src/server.js', repo: '' },
  { id: 'vertex-gemini', name: 'Vertex Gemini 服务', icon: '✨', tag: 'AI 网关',
    desc: '通过 Google Cloud Vertex AI 调用 Gemini，提供浏览器测试页与 OpenAI 兼容 /v1/chat/completions 接口。',
    install: 'cp .env.example .env && npm start   # http://localhost:3000/v1', repo: '' },
  { id: 'learn-agent', name: 'Learn Agent 实验舱', icon: '🧠', tag: 'Agent',
    desc: '从零手写 Agent：Agent Loop、工具注册表、重试与死循环检测，基于 Vercel AI SDK + Vertex / OpenAI。',
    install: 'pnpm install && pnpm dev', repo: 'https://github.com/vancats/learn-agent' },
  { id: 'todo-demo', name: 'Todo 全栈三层架构工程', icon: '✅', tag: '全栈',
    desc: 'Vite TypeScript + Java 21 Spring Boot 3.4 + MySQL 联调工程：Controller / Service / Repository 三层与 JDBC 连接池实战（Common/todo-demo）。',
    install: 'cd Common/todo-demo/backend && DB_USER=root DB_PASSWORD=*** mvn spring-boot:run   # 前端：cd ../frontend && npm run dev', repo: '' },
];

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '0.0.0.0', ''];
export const isLocalEnv = () => LOCAL_HOSTS.includes(location.hostname) || location.protocol === 'file:' || location.hostname.endsWith('.local');

// mode: 'auto' | 'local' | 'online'
export function siteUrl(site, mode = 'auto') {
  const s = typeof site === 'string' ? SITES.find(x => x.slug === site) : site;
  if (!s) return '/';
  const local = mode === 'local' || (mode === 'auto' && isLocalEnv());
  if (local) return `/${s.slug}/`;
  return s.noSubdomain ? `https://vancats.me/${s.slug}/` : `https://${s.slug}.vancats.me`;
}

export const FEATURES = [
  [1, '资产启动台', '分类过滤、搜索、收藏置顶', 'home', '🚀'],
  [2, 'VanBot 领航员', '抽屉 + 全屏双形态 AI 智能体', 'bot', '🤖'],
  [3, 'VanPulse 遥测大盘', '实时流量曲线、热度排行、事件流', 'pulse', '📈'],
  [4, 'Core Web Vitals', 'TTFB / FCP / LCP / CLS 评级', 'pulse', '⏱️'],
  [5, '前端异常雷达', '错误堆栈捕获 + AI 诊断', 'pulse', '🛰️'],
  [6, '可用性拨测器', '服务端 + 浏览器并发测速', 'uptime', '📡'],
  [7, '分屏实验室', 'iframe 沙盒 / 390px 视口 / 二维码', 'home', '🧪'],
  [8, 'Cmd/Ctrl+K 命令面板', '键盘直达一切', 'palette', '⌨️'],
  [9, 'GitHub 动态追踪', '仓库统计与最近更新', 'github', '🐙'],
  [10, '告警与 Webhook', '阈值规则 + 飞书/TG/Discord 预览', 'uptime', '🚨'],
  [11, '探针接入生成器', '一行接入代码实时生成', 'toolbox', '🔌'],
  [12, '数字花园', 'Markdown 专栏、标签、阅读耗时', 'garden', '🌱'],
  [13, '公开状态页', '30 格可用性条 + SLA + 维护公告', 'uptime', '🟢'],
  [14, '短链路由中心', '/go/<slug> 映射与点击计数', 'links', '🔗'],
  [15, '喵星护照', '跨站成就徽章自动点亮', 'passport', '🏅'],
  [16, '番茄钟工作台', '倒计时、Todo、环境白噪音', 'focus', '🍅'],
  [17, 'Prompt 百宝箱', '代码片段一键复制 / 发送 VanBot', 'toolbox', '🧰'],
  [18, '开发者瑞士军刀', 'JSON / 时间戳 / Base64 / Hash / UUID', 'toolbox', '🔧'],
  [19, '数字编年史', '项目演进时间轴', 'timeline', '🕰️'],
  [20, '留言板与弹幕', '/api/guestbook 双写 + 飘屏', 'guestbook', '💬'],
  [21, '多主题 + CLI 终端', '5 套主题与纯键盘终端', 'terminal', '🎛️'],
  [22, '混沌演练', '流量洪峰与异常注入', 'pulse', '🌪️'],
  [23, '数据快照', 'JSON 导出与导入恢复', 'infra', '💾'],
  [24, '双云发布面板', 'Cloudflare + Netlify 路由与检查', 'infra', '☁️'],
  [25, '星系脉冲拓扑', '子站实时遥测飞线星图', 'topology', '🌌'],
  [26, 'VanBot 语音舱', '语音指令对讲与 TTS 晨报播报', 'bot', '🎙️'],
  [27, '运维周报生成器', '一键汇总流量/专注/笔记 Markdown', 'digest', '📋'],
  [28, '零知识加密保险箱', 'PBKDF2 + AES-GCM 本地机密库', 'vault', '🔐'],
  [29, 'OG 社交海报工坊', '1200×630 封面图与二维码生成', 'poster', '🖼️'],
  [30, 'RSS / JSON 订阅源', '/feed.xml 与 /feed.json 标准订阅', 'rss', '📡'],
  [31, '跨站灵感剪贴板', '文本/色卡/图片中转站', 'scratch', '📌'],
  [32, '环球旅居与汇率台', '北京/伊斯坦布尔时区与里拉换算', 'nomad', '🌍'],
  [33, '安全头与 SEO 体检', '/api/audit 现场百分制评分', 'audit', '🛡️'],
  [34, 'Vim 极客双键导航', 'g+键秒跳全站与 ? 快捷键矩阵', 'home', '⌨️'],
].map(([n, title, desc, view, icon]) => ({ n, title, desc, view, icon }));

export const THEMES = [
  { id: 'obsidian', name: '曜石黑金' },
  { id: 'neon', name: '霓虹赛博' },
  { id: 'catppuccin', name: 'Catppuccin' },
  { id: 'light', name: '纸感亮色' },
  { id: 'cli', name: '极客命令行' },
];

export const TIMELINE = [
  { date: '2026-11', title: 'Pixel Canvas MCP', desc: '首个 MCP Apps 交互式像素画板，AI 与人在对话里共同作画。', kind: 'lab' },
  { date: '2026-12-01', title: 'van-website / travel 上线', desc: '土耳其跨年旅行规划站接入 Netlify 自动发布。', kind: 'site' },
  { date: '2026-12-05', title: 'PBZ 收集图鉴', desc: '影之刃零全收集图鉴发布到 pbz.vancats.me。', kind: 'site' },
  { date: '2026-12-07', title: 'macOS 软件套件成型', desc: 'QuickBar 与 Shortcut Launcher 原生 Swift 启动器矩阵。', kind: 'app' },
  { date: '2026-12-08', title: '草坪保卫战', desc: '零依赖小游戏，浏览器与微信开发者工具双端可玩。', kind: 'site' },
  { date: '2026-12-11', title: 'RightClick · SnapFlow', desc: '访达右键增强与窗口分屏切换工具发布，统一 latest.json 自动更新。', kind: 'app' },
  { date: '2026-12-12', title: 'Vertex Gemini · Learn Agent', desc: 'AI 网关与手写 Agent Loop 实验舱。', kind: 'lab' },
  { date: '2026-12-13', title: 'VanCats Nexus', desc: '主站 + VanBot + VanPulse，四座新子站 arcade / pixel / synth / oracle 同步上线。', kind: 'site' },
];

export const SEED_NOTES = [
  { id: 'n-quickbar', title: 'QuickBar 复盘：9 个 Swift 文件替代 Alfred', tags: ['macOS', 'Swift', '复盘'], date: '2026-12-08',
    body: '## 为什么自己写\n\nAlfred 的高频场景其实只有四个：**启动应用、找文件、搜 Google、翻译**。\n\n## 关键决策\n\n- 用 `NSMetadataQuery` 直接查 Spotlight，零索引成本\n- `DispatchSource` 监听 /Applications，新装应用立即可搜\n- Carbon 热键，**不需要辅助功能权限**\n\n## 教训\n\nad-hoc 签名跨机会被 Gatekeeper 拦，`xattr -cr` 是必备说明。' },
  { id: 'n-latestjson', title: '免限流自动更新：latest.json 方案', tags: ['macOS', '架构'], date: '2026-12-11',
    body: '## 问题\n\n`api.github.com` 匿名 60 次/小时，用户多了必炸。\n\n## 方案\n\nRelease 资产里放一个 `latest.json`，直链读取不走 API：\n\n```json\n{ "version": "0.1.9", "url": "...zip", "sha256": "..." }\n```\n\n下载后校验 **SHA256 + codesign + Bundle ID**，再原子替换重启。' },
  { id: 'n-mcp', title: 'MCP Apps 初体验：在对话里画像素画', tags: ['AI', 'MCP'], date: '2026-11-30',
    body: '## 核心\n\n工具返回 `ui://pixel-canvas/view.html` 资源，宿主渲染成可交互 iframe。\n\n- `paint_pixels` 原子批量写入，越界整批回滚\n- 不支持 Apps 的客户端降级为 Emoji 方块\n\n## 坑\n\n纯内存存储 + LRU 64 张上限，重启即丢。' },
  { id: 'n-nexus', title: 'VanCats Nexus：零构建个人平台架构', tags: ['Web', '架构'], date: '2026-12-13',
    body: '## 原则\n\n原生 ES Modules + CSS 变量，**无打包即可运行**。\n\n## 数据流\n\n1. 子站引入 `van-probe.js`\n2. BroadcastChannel 同机零延迟互通\n3. `/api/telemetry` 跨设备聚合\n\n同一份 `api-handler.mjs` 跑在 Cloudflare、Netlify 与本地 Node。' },
];

export const SNIPPETS = [
  { title: '全站性能体检', kind: 'prompt', text: '读取当前全站遥测，找出 LCP 最慢的两个子站并给出可执行优化清单。' },
  { title: '毒舌架构点评', kind: 'prompt', text: '/roast 用犀利极客的口吻点评我的子站矩阵和流量结构。' },
  { title: '异常根因分析', kind: 'prompt', text: '分析最近的前端异常堆栈，按影响面排序并给出修复补丁思路。' },
  { title: '探针一行接入', kind: 'code', text: '<script defer src="https://vancats.me/sdk/van-probe.js" data-site="my-site"></script>' },
  { title: '自定义事件埋点', kind: 'code', text: "window.VanProbe?.track('signup_click', { plan: 'pro' });" },
  { title: 'macOS 去隔离', kind: 'code', text: 'xattr -cr /Applications/QuickBar.app' },
  { title: 'Netlify 预览部署', kind: 'code', text: 'npx netlify-cli deploy --dir=dist' },
  { title: 'Cloudflare Pages 部署', kind: 'code', text: 'npx wrangler pages deploy dist --project-name=vancats' },
];

export const ACHIEVEMENTS = [
  { id: 'first-visit', icon: '🛸', name: '初入星港', desc: '首次登陆 VanCats Nexus' },
  { id: 'arcade', icon: '🕹️', name: '街机霸主', desc: '在喵星街机厅刷新高分', event: 'arcade_highscore', site: 'arcade' },
  { id: 'pixel', icon: '🎨', name: '像素画师', desc: '在像素工坊保存一幅作品', event: 'pixel_artwork_saved', site: 'pixel' },
  { id: 'synth', icon: '🎹', name: '喵波制作人', desc: '在 MeowSynth 创作一段节拍', event: 'synth_beat_created', site: 'synth' },
  { id: 'oracle', icon: '🔮', name: '赛博先知', desc: '在 Cyber Oracle 抽签或封存胶囊', event: 'oracle_interaction', site: 'oracle' },
  { id: 'explorer', icon: '🧭', name: '星际旅人', desc: '打开 4 个以上不同子站' },
  { id: 'split', icon: '🧪', name: '分屏实验员', desc: '使用分屏实验室预览子站' },
  { id: 'focus', icon: '🍅', name: '心流行者', desc: '完成一个番茄钟' },
  { id: 'writer', icon: '✍️', name: '园丁', desc: '在数字花园发布一篇笔记' },
  { id: 'chaos', icon: '🌪️', name: '混沌工程师', desc: '发起一次混沌演练' },
  { id: 'terminal', icon: '⌨️', name: '终端黑客', desc: '在 CLI 终端执行命令' },
  { id: 'guest', icon: '💬', name: '星际来客', desc: '在留言板留下足迹' },
];
