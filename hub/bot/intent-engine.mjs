// VanBot 本地语义意图识别引擎：浏览器（vanbot.js）与服务端（api-handler.mjs）共用的纯 ESM 模块，零依赖。

export const SITES = [
  { slug: 'hub', name: 'VanCats 主站', aliases: ['主站', '首页', 'hub', 'vancats.me'] },
  { slug: 'travel', name: '土耳其跨年旅行站', aliases: ['土耳其', '旅行', '旅游', 'travel', '跨年'] },
  { slug: 'pbz', name: '影之刃零 · 收集图鉴', aliases: ['影之刃', '图鉴', 'pbz', '收集'] },
  { slug: 'arcade', name: '喵星街机厅', aliases: ['街机', '游戏厅', 'arcade', '霓虹'] },
  { slug: 'pixel', name: '像素猫宇宙工坊', aliases: ['像素', 'pixel', '画画', '帧动画', '工坊'] },
  { slug: 'synth', name: '喵波音序实验室', aliases: ['音序', 'synth', '音乐', '白噪音', '混音', '鼓机'] },
  { slug: 'oracle', name: '赛博玄学与时空胶囊', aliases: ['玄学', '黄历', '胶囊', 'oracle', '占卜', '灵感卡'] },
  { slug: 'lawn-defense', name: '草坪保卫战', aliases: ['草坪', '保卫战', 'lawn', '植物'] }
];

export const THEMES = [
  { id: 'obsidian', name: '曜石黑金', aliases: ['obsidian', '曜石', '黑金', '暗色', '深色', 'dark', '黑色'] },
  { id: 'neon', name: '霓虹赛博', aliases: ['neon', '霓虹', '赛博', 'cyber'] },
  { id: 'catppuccin', name: 'Catppuccin', aliases: ['catppuccin', '猫布奇诺', '马卡龙', '奶茶'] },
  { id: 'light', name: '纸感亮色', aliases: ['light', '亮色', '白天', '浅色', '白色', '纸感'] },
  { id: 'cli', name: 'CLI 终端', aliases: ['cli', '终端', '命令行', 'matrix', '黑客'] }
];

export const APPS = [
  { id: 'quickbar', name: 'Van QuickBar', aliases: ['quickbar', 'quick bar', '启动器', 'alfred'], repo: 'https://github.com/vancats/van-quick-bar', desc: '原生 Swift 启动器：应用启动、Spotlight 检索、搜索与多源翻译', install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-quick-bar/main/install.sh | bash' },
  { id: 'rightclick', name: 'Van RightClick', aliases: ['rightclick', 'right click', '右键'], repo: 'https://github.com/vancats/van-rightclick', desc: 'Finder 右键增强：新建文件、彻底删除、打开方式、剪切与拷贝路径', install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-rightclick/main/scripts/install.sh | bash' },
  { id: 'shortcut', name: 'Van Shortcut Launcher', aliases: ['shortcut', 'launcher', '快捷键', 'thor'], repo: 'https://github.com/vancats/van-shortcut-launcher', desc: '为任意应用绑定全局快捷键，一键启动 / 呼出 / 隐藏', install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-shortcut-launcher/main/install.sh | bash' },
  { id: 'snapflow', name: 'Van SnapFlow', aliases: ['snapflow', 'snap', '分屏工具', '窗口', 'alttab'], repo: 'https://github.com/vancats/van-snapflow', desc: '窗口分屏 + AltTab 风格缩略图窗口切换', install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-snapflow/main/scripts/install.sh | bash' }
];

// 与 hub/js/catalog.js LABS 中的本地工程保持同步（无公开仓库，repo 为空）
export const LABS = [
  { id: 'todo-demo', name: 'Todo 全栈三层架构工程', aliases: ['todo-demo', 'todo 全栈', 'spring boot', 'springboot', '三层架构'], repo: '', desc: 'Vite TypeScript + Java 21 Spring Boot 3.4 + MySQL 联调工程', install: 'cd Common/todo-demo/backend && DB_USER=root DB_PASSWORD=*** mvn spring-boot:run   # 前端：cd ../frontend && npm run dev' }
];

export const TOOLS = [
  { name: 'probe_sites', label: '全站拨测', icon: '📡', cmd: '/probe', desc: '立即拨测所有网站健康度与延迟' },
  { name: 'analyze_telemetry', label: '遥测分析', icon: '📊', cmd: '/stats', desc: '汇总 PV/UV、最火子站、LCP 瓶颈与告警' },
  { name: 'diagnose_errors', label: '异常诊断', icon: '🩺', cmd: '/errors', desc: '抓取最近 JS 报错并给出根因修复建议' },
  { name: 'open_subsite', label: '打开子站', icon: '🪟', cmd: '/open arcade', desc: '分屏沙盒或新标签打开指定子站' },
  { name: 'trigger_chaos_drill', label: '混沌演练', icon: '🌪️', cmd: '/simulate', desc: '模拟流量洪峰与异常并播报监控变化' },
  { name: 'create_garden_note', label: '写花园笔记', icon: '📝', cmd: '/note 开发日志', desc: '向数字花园写入 Markdown 笔记' },
  { name: 'manage_todo_focus', label: '待办/专注', icon: '🍅', cmd: '/focus 25', desc: '创建待办或启动番茄钟' },
  { name: 'create_shortlink', label: '创建短链', icon: '🔗', cmd: '/shortlink', desc: '创建 /go/<slug> 短链' },
  { name: 'configure_alert', label: '配置告警', icon: '🚨', cmd: '延迟超过 800ms 告警', desc: '添加延迟或错误阈值告警规则' },
  { name: 'switch_theme', label: '切换主题', icon: '🎨', cmd: '/theme neon', desc: '曜石黑金 / 霓虹 / Catppuccin / 亮色 / CLI' },
  { name: 'get_app_install', label: '软件安装', icon: '💿', cmd: '安装 QuickBar', desc: '获取 macOS 软件一键安装脚本' },
  { name: 'roast_my_stack', label: '毒舌点评', icon: '🔥', cmd: '/roast', desc: 'VanBot 招牌毒舌点评全站状态' },
  { name: 'github_repos', label: 'GitHub 动态', icon: '🐙', cmd: '/github', desc: '拉取最近更新的开源仓库' },
  { name: 'audit_site', label: '安全与 SEO 体检', icon: '🛡️', cmd: '/audit hub', desc: '现场检测响应安全头、SEO 与探针挂载评分' },
  { name: 'open_hub_view', label: '扩展工作台', icon: '🌌', cmd: '/topology', desc: '打开星系拓扑 / 周报 / 保险箱 / 海报 / RSS / 旅居汇率' },
  { name: 'help', label: '帮助', icon: '❓', cmd: '/help', desc: '查看全部指令' }
];

const lower = (s) => String(s || '').toLowerCase();
const hasAny = (t, words) => words.some((w) => t.includes(w));

export function findSite(text) {
  const t = lower(text);
  // 先按 slug 精确匹配，再按别名
  return SITES.find((s) => s.slug !== 'hub' && new RegExp(`(^|[^a-z-])${s.slug}([^a-z-]|$)`).test(t))
    || SITES.find((s) => s.slug !== 'hub' && hasAny(t, s.aliases.map(lower)))
    || (hasAny(t, ['主站', '首页']) ? SITES[0] : null);
}
export const findTheme = (text) => { const t = lower(text); return THEMES.find((x) => hasAny(t, x.aliases.map(lower))) || null; };
export const findApp = (text) => { const t = lower(text); return [...APPS, ...LABS].find((a) => hasAny(t, [a.id, ...a.aliases].map(lower))) || null; };

const num = (text, re) => { const m = String(text).match(re); return m ? Number(m[1]) : null; };
const slugify = (s) => lower(s).replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);

function noteFromText(text, rest) {
  let title = (rest || '').trim();
  if (!title) {
    const m = String(text).match(/(?:关于|标题[是为:：]?)\s*[「“"']?([^」”"'，。,.]{2,40})/);
    title = m ? m[1].trim() : '';
  }
  if (!title) title = /开发/.test(text) ? `开发笔记 · ${new Date().toISOString().slice(0, 10)}` : `VanBot 随记 · ${new Date().toISOString().slice(0, 10)}`;
  return { title, tags: ['VanBot', /开发|代码|bug|性能/i.test(text) ? '开发' : '随记'] };
}

/**
 * 解析用户输入为工具调用。返回 { tool, args, confidence, via: 'slash'|'nlu'|'none' }
 */
export function detectIntent(input) {
  const text = String(input || '').trim();
  const t = lower(text);
  if (!text) return { tool: null, args: {}, confidence: 0, via: 'none' };

  // ---------- 斜杠指令 ----------
  const slash = text.match(/^\/(\w+)\s*([\s\S]*)$/);
  if (slash) {
    const [, cmdRaw, restRaw] = slash; const cmd = lower(cmdRaw); const rest = restRaw.trim();
    const S = (tool, args = {}) => ({ tool, args, confidence: 1, via: 'slash' });
    switch (cmd) {
      case 'probe': case 'ping': return S('probe_sites');
      case 'stats': case 'stat': case 'pulse': return S('analyze_telemetry', { site: findSite(rest)?.slug || null });
      case 'errors': case 'error': case 'bug': return S('diagnose_errors');
      case 'open': case 'split': { const site = findSite(rest); return S('open_subsite', { slug: site?.slug || slugify(rest) || 'arcade', mode: cmd === 'split' || !/tab|新标签|新窗口/.test(rest) ? 'split' : 'tab' }); }
      case 'simulate': case 'chaos': case 'drill': return S('trigger_chaos_drill', { mode: /error|异常|故障|错误|报错/i.test(rest) ? 'errors' : 'spike', count: num(rest, /(\d+)/) || 25 });
      case 'note': return S('create_garden_note', noteFromText(text, rest));
      case 'todo': return S('manage_todo_focus', { kind: 'todo', text: rest || '待办事项' });
      case 'focus': case 'pomodoro': return S('manage_todo_focus', { kind: 'focus', minutes: Math.min(180, Math.max(1, num(rest, /(\d+)/) || 25)) });
      case 'shortlink': case 'go': case 'link': {
        const [a, b] = rest.split(/\s+/).filter(Boolean);
        const site = findSite(rest);
        const target = (b && /^(https?:)?\//.test(b)) ? b : (a && /^(https?:)?\//.test(a) ? a : (site ? `/${site.slug === 'hub' ? '' : site.slug + '/'}` : '/'));
        const slug = a && !/^(https?:)?\//.test(a) ? slugify(a) : (site?.slug || `v${Date.now().toString(36).slice(-4)}`);
        return S('create_shortlink', { slug, target });
      }
      case 'alert': return S('configure_alert', alertArgs(text));
      case 'theme': return S('switch_theme', { theme: findTheme(rest)?.id || 'obsidian' });
      case 'install': case 'app': return S('get_app_install', { app: findApp(rest)?.id || 'all' });
      case 'roast': return S('roast_my_stack');
      case 'github': case 'gh': case 'repos': return S('github_repos');
      case 'topology': case 'star': case 'constellation': return S('open_hub_view', { view: 'topology', label: '星系脉冲拓扑' });
      case 'digest': case 'weekly': case 'report': return S('open_hub_view', { view: 'digest', label: '运维周报生成器' });
      case 'vault': case 'secret': return S('open_hub_view', { view: 'vault', label: '零知识加密保险箱' });
      case 'poster': case 'og': return S('open_hub_view', { view: 'poster', label: 'OG 社交海报工坊' });
      case 'rss': case 'feed': return S('open_hub_view', { view: 'rss', label: 'RSS / JSON 订阅源' });
      case 'scratch': case 'clip': return S('open_hub_view', { view: 'scratch', label: '跨站灵感剪贴板' });
      case 'nomad': case 'fx': case 'rate': return S('open_hub_view', { view: 'nomad', label: '环球旅居与汇率台' });
      case 'audit': case 'seo': case 'sec': return S('audit_site', { target: findSite(rest)?.slug || slugify(rest) || 'hub' });
      case 'help': case 'h': case '?': return S('help');
      default: return { tool: 'help', args: { unknown: cmd }, confidence: 0.4, via: 'slash' };
    }
  }

  // ---------- 自然语言（顺序即优先级） ----------
  const N = (tool, args = {}, confidence = 0.85) => ({ tool, args, confidence, via: 'nlu' });
  if (/^(help|帮助|你能做什么|你会什么|有哪些指令|怎么用)/.test(t) || hasAny(t, ['你能做什么', '你会干什么', '指令列表', '功能列表'])) return N('help');
  if (hasAny(t, ['毒舌', '吐槽', '喷一下', '喷喷', 'roast', '锐评', '损一下', '骂醒'])) return N('roast_my_stack', {}, 0.95);
  if (hasAny(t, ['告警', '报警', '阈值', 'alert', '预警'])) return N('configure_alert', alertArgs(text), 0.9);
  if (hasAny(t, ['混沌', '洪峰', '演练', '压测', '模拟流量', '流量模拟', '模拟一下', 'simulate', '注入故障', '制造流量'])) return N('trigger_chaos_drill', { mode: hasAny(t, ['异常', '故障', '报错', 'error']) ? 'errors' : 'spike', count: num(text, /(\d+)\s*(?:个|条|次)?/) || 25 }, 0.9);
  if (hasAny(t, ['笔记', '写一篇', '数字花园', '记一下', '记录一下', '写篇', '博客', '复盘'])) return N('create_garden_note', noteFromText(text, ''), 0.9);
  if (hasAny(t, ['番茄', '专注', '倒计时', 'pomodoro', 'focus'])) return N('manage_todo_focus', { kind: 'focus', minutes: Math.min(180, Math.max(1, num(text, /(\d+)\s*分钟?/) || 25)) }, 0.9);
  if (hasAny(t, ['待办', 'todo', '提醒我', '加个任务', '添加任务'])) {
    const m = text.match(/(?:待办|todo|提醒我|任务)[:：\s]*(.+)$/i);
    return N('manage_todo_focus', { kind: 'todo', text: (m?.[1] || text).trim().slice(0, 120) }, 0.85);
  }
  if (hasAny(t, ['短链', 'shortlink', '短网址', '/go/'])) {
    if (hasAny(t, ['安全体检', '安全头', '响应头', 'seo', 'csp', '体检评分'])) return N('audit_site', { target: findSite(text)?.slug || 'hub' }, 0.92);
  if (hasAny(t, ['汇率', '里拉', 'try', '外币', '换算', '时区', '伊斯坦布尔时间', '旅居'])) return N('open_hub_view', { view: 'nomad', label: '环球旅居与汇率台' }, 0.92);
  if (hasAny(t, ['星图', '拓扑', '星系', 'constellation', 'topology'])) return N('open_hub_view', { view: 'topology', label: '星系脉冲拓扑' }, 0.9);
  if (hasAny(t, ['周报', '晨报', 'digest'])) return N('open_hub_view', { view: 'digest', label: '运维周报生成器' }, 0.9);
  if (hasAny(t, ['保险箱', '密钥库', '加密存储', 'vault'])) return N('open_hub_view', { view: 'vault', label: '零知识加密保险箱' }, 0.9);
  if (hasAny(t, ['海报', '分享卡', 'opengraph', '封面图', 'poster'])) return N('open_hub_view', { view: 'poster', label: 'OG 社交海报工坊' }, 0.9);
  if (hasAny(t, ['rss', '订阅源', 'feed.xml', 'json feed'])) return N('open_hub_view', { view: 'rss', label: 'RSS / JSON 订阅源' }, 0.9);
  if (hasAny(t, ['剪贴板', '中转站', '随手贴', '色卡'])) return N('open_hub_view', { view: 'scratch', label: '跨站灵感剪贴板' }, 0.88);
  const site = findSite(text);
    const m = text.match(/\b([a-z0-9][a-z0-9-]{1,31})\b/i);
    return N('create_shortlink', { slug: site?.slug || (m ? slugify(m[1]) : `v${Date.now().toString(36).slice(-4)}`), target: site ? `/${site.slug === 'hub' ? '' : site.slug + '/'}` : '/' }, 0.85);
  }
  if (hasAny(t, ['主题', '皮肤', '配色', '换肤', '外观']) || (hasAny(t, ['切换', '换成', '换到']) && findTheme(text))) return N('switch_theme', { theme: findTheme(text)?.id || 'obsidian' }, 0.88);
  if (hasAny(t, ['安装', '下载', 'install', '装一下']) && (findApp(text) || hasAny(t, ['软件', 'app', 'mac']))) return N('get_app_install', { app: findApp(text)?.id || 'all' }, 0.9);
  if (hasAny(t, ['github', '仓库', '开源', 'repo', '提交'])) return N('github_repos', {}, 0.85);
  if (hasAny(t, ['报错', '错误', '异常', 'bug', '崩溃', '堆栈', 'error', '白屏', '挂了吗'])) return N('diagnose_errors', {}, 0.88);
  if (hasAny(t, ['安全体检', '安全头', '响应头', 'seo', 'csp', '体检评分'])) return N('audit_site', { target: findSite(text)?.slug || 'hub' }, 0.92);
  if (hasAny(t, ['汇率', '里拉', 'try', '外币', '换算', '时区', '伊斯坦布尔时间', '旅居'])) return N('open_hub_view', { view: 'nomad', label: '环球旅居与汇率台' }, 0.92);
  if (hasAny(t, ['星图', '拓扑', '星系', 'constellation', 'topology'])) return N('open_hub_view', { view: 'topology', label: '星系脉冲拓扑' }, 0.9);
  if (hasAny(t, ['周报', '晨报', 'digest'])) return N('open_hub_view', { view: 'digest', label: '运维周报生成器' }, 0.9);
  if (hasAny(t, ['保险箱', '密钥库', '加密存储', 'vault'])) return N('open_hub_view', { view: 'vault', label: '零知识加密保险箱' }, 0.9);
  if (hasAny(t, ['海报', '分享卡', 'opengraph', '封面图', 'poster'])) return N('open_hub_view', { view: 'poster', label: 'OG 社交海报工坊' }, 0.9);
  if (hasAny(t, ['rss', '订阅源', 'feed.xml', 'json feed'])) return N('open_hub_view', { view: 'rss', label: 'RSS / JSON 订阅源' }, 0.9);
  if (hasAny(t, ['剪贴板', '中转站', '随手贴', '色卡'])) return N('open_hub_view', { view: 'scratch', label: '跨站灵感剪贴板' }, 0.88);
  const site = findSite(text);
  if (site && hasAny(t, ['打开', '分屏', '看看', '进入', '玩', '访问', '跳转', '去', 'open', '预览', '逛逛'])) {
    return N('open_subsite', { slug: site.slug, mode: hasAny(t, ['新标签', '新窗口', '新页面', '跳转']) ? 'tab' : 'split' }, 0.92);
  }
  if (hasAny(t, ['拨测', '巡检', '延迟', '在线', '健康', '可用性', '测速', 'ping', '宕机', '能不能访问', '状态检查'])) return N('probe_sites', {}, 0.9);
  if (hasAny(t, ['数据', '流量', 'pv', 'uv', '统计', '遥测', '性能', 'lcp', '大盘', '访客', '访问量', '最火', '分析'])) return N('analyze_telemetry', { site: site?.slug || null }, 0.85);
  if (site) return N('open_subsite', { slug: site.slug, mode: 'split' }, 0.6);
  return { tool: null, args: {}, confidence: 0, via: 'none' };
}

function alertArgs(text) {
  const t = lower(text);
  if (hasAny(t, ['安全体检', '安全头', '响应头', 'seo', 'csp', '体检评分'])) return N('audit_site', { target: findSite(text)?.slug || 'hub' }, 0.92);
  if (hasAny(t, ['汇率', '里拉', 'try', '外币', '换算', '时区', '伊斯坦布尔时间', '旅居'])) return N('open_hub_view', { view: 'nomad', label: '环球旅居与汇率台' }, 0.92);
  if (hasAny(t, ['星图', '拓扑', '星系', 'constellation', 'topology'])) return N('open_hub_view', { view: 'topology', label: '星系脉冲拓扑' }, 0.9);
  if (hasAny(t, ['周报', '晨报', 'digest'])) return N('open_hub_view', { view: 'digest', label: '运维周报生成器' }, 0.9);
  if (hasAny(t, ['保险箱', '密钥库', '加密存储', 'vault'])) return N('open_hub_view', { view: 'vault', label: '零知识加密保险箱' }, 0.9);
  if (hasAny(t, ['海报', '分享卡', 'opengraph', '封面图', 'poster'])) return N('open_hub_view', { view: 'poster', label: 'OG 社交海报工坊' }, 0.9);
  if (hasAny(t, ['rss', '订阅源', 'feed.xml', 'json feed'])) return N('open_hub_view', { view: 'rss', label: 'RSS / JSON 订阅源' }, 0.9);
  if (hasAny(t, ['剪贴板', '中转站', '随手贴', '色卡'])) return N('open_hub_view', { view: 'scratch', label: '跨站灵感剪贴板' }, 0.88);
  const site = findSite(text);
  const isErr = hasAny(t, ['错误', '报错', '异常', 'error', '错误率']);
  const threshold = num(text, /(\d+(?:\.\d+)?)\s*(?:ms|毫秒|个|次|%)?/) || (isErr ? 5 : 800);
  const channel = hasAny(t, ['飞书', 'feishu', 'lark']) ? 'feishu' : hasAny(t, ['telegram', 'tg']) ? 'telegram' : hasAny(t, ['discord']) ? 'discord' : 'browser';
  return { site: site?.slug || '*', metric: isErr ? 'errors' : 'latency', threshold, channel };
}

// ---------- 人格 ----------
export const PERSONAS = {
  vanbot: { id: 'vanbot', name: 'VanBot', title: '犀利极客助手', avatar: '⚡', greet: '我是 VanBot。别跟我客套，直接说要干什么——拨测、看数据、开子站、写笔记，我一句话给你办了，顺便把你的架构点评一遍。' },
  architect: { id: 'architect', name: 'Architect', title: '冷静首席架构师', avatar: '🧭', greet: '你好，我是首席架构师。我会基于遥测数据给出结构化的分析与运维决策建议。请下达指令，或输入 /help 查看可执行操作。' },
  neko: { id: 'neko', name: 'Neko', title: '赛博猫娘领航员', avatar: '🐾', greet: '喵～我是赛博猫娘领航员 Neko！拨测巡逻、写笔记、开番茄钟、打开街机厅……统统交给本喵吧 ✨' }
};

const FLAVOR = {
  vanbot: { ok: ['搞定。', '办完了，下一个。', '完事，别谢我。'], fail: ['翻车了，不是我的锅：', '执行失败——'], none: '听不懂。说人话，或者直接 /help 看我能干什么。' },
  architect: { ok: ['已执行完毕。', '操作完成，结果如下。'], fail: ['执行未成功，原因：'], none: '未识别到可执行意图。建议使用 /help 查看结构化指令清单。' },
  neko: { ok: ['喵～搞定啦！', '本喵已经办好啦 (=^･ω･^=)', '完成喵！快夸夸我～'], fail: ['呜喵…出了点小状况：'], none: '喵？本喵没听懂呢～输入 /help 看看我会的魔法吧！' }
};
const pick = (arr, seed = Date.now()) => arr[Math.abs(seed) % arr.length];
export function flavor(persona, kind, seed) {
  const f = FLAVOR[persona] || FLAVOR.vanbot;
  return kind === 'none' ? f.none : pick(f[kind], seed);
}

/** 根据遥测汇总生成毒舌（或人格化）点评 */
export function roast(summary, persona = 'vanbot') {
  const s = summary || {}; const totals = s.totals || {}; const by = s.bySite || {};
  const sites = Object.entries(by);
  const sorted = sites.slice().sort((a, b) => (b[1].pv || 0) - (a[1].pv || 0));
  const hot = sorted[0]; const cold = sorted[sorted.length - 1];
  const slowest = sites.slice().sort((a, b) => (b[1].vitals?.lcp || 0) - (a[1].vitals?.lcp || 0))[0];
  const errSite = sites.slice().sort((a, b) => (b[1].errors || 0) - (a[1].errors || 0))[0];
  const name = (slug) => SITES.find((x) => x.slug === slug)?.name || slug;
  const lines = [];
  if (persona === 'vanbot') {
    lines.push(`全站 PV ${totals.pv ?? 0}、UV ${totals.uv ?? 0}，在线 ${totals.online ?? 0} 人——这流量，Nginx 都懒得醒。`);
    if (hot) lines.push(`最火的是「${name(hot[0])}」(${hot[1].pv || 0} PV)，恭喜，你的流量全靠它一个扛着。`);
    if (cold && cold !== hot) lines.push(`「${name(cold[0])}」才 ${cold[1].pv || 0} PV，这是网站还是私人日记？`);
    if (slowest?.[1]?.vitals?.lcp) lines.push(`「${name(slowest[0])}」LCP ${Math.round(slowest[1].vitals.lcp)}ms${slowest[1].vitals.lcp > 2500 ? '，比我奶奶开网页还慢，图片压一下会死吗？' : '，还行，勉强不丢人。'}`);
    if (errSite?.[1]?.errors) lines.push(`「${name(errSite[0])}」攒了 ${errSite[1].errors} 个报错——console 是用来看的，不是用来养虫子的。`);
    lines.push(`架构：${sites.length} 个子站 + Serverless + 零依赖探针，倒是挺克制。缺的不是技术，是用户。去发推吧。`);
  } else if (persona === 'architect') {
    lines.push(`【流量】PV ${totals.pv ?? 0} / UV ${totals.uv ?? 0} / 在线 ${totals.online ?? 0}，流量集中度：${hot ? `${name(hot[0])} 占比 ${totals.pv ? Math.round((hot[1].pv || 0) / totals.pv * 100) : 0}%` : '无数据'}。`);
    if (slowest?.[1]?.vitals?.lcp) lines.push(`【性能】最大 LCP 出现在 ${name(slowest[0])}（${Math.round(slowest[1].vitals.lcp)}ms），建议预加载首屏关键资源并启用 CDN 图片优化。`);
    lines.push(`【稳定性】累计错误 ${totals.errors ?? 0}${errSite?.[1]?.errors ? `，主要集中在 ${name(errSite[0])}` : ''}；建议为高错误站点配置阈值告警。`);
    lines.push('【结论】架构轻量合理，短板在于流量分布不均与长尾子站缺乏曝光。');
  } else {
    lines.push(`喵呜～全站今天有 ${totals.pv ?? 0} 次踩踩、${totals.uv ?? 0} 位小伙伴来玩！`);
    if (hot) lines.push(`「${name(hot[0])}」最受欢迎，本喵要给它颁小鱼干勋章 🐟`);
    if (cold && cold !== hot) lines.push(`「${name(cold[0])}」有点寂寞呢…要不要分享给朋友？`);
    if (errSite?.[1]?.errors) lines.push(`不过「${name(errSite[0])}」有 ${errSite[1].errors} 只小虫子在捣乱，本喵建议尽快抓掉喵！`);
  }
  return lines.join('\n');
}

export function systemPrompt(persona, summary) {
  const p = PERSONAS[persona] || PERSONAS.vanbot;
  const style = { vanbot: '幽默毒舌、犀利直接，但给出的数据与建议必须精确', architect: '冷静专业、条理清晰，用分点结构给出分析与决策', neko: '元气可爱、带喵星梗（喵～），同时把事情办得妥妥的' }[p.id];
  const t = summary?.totals || {};
  return `你是 VanCats 平台的 AI 智能体 VanBot，当前人格：${p.name}（${p.title}），风格：${style}。始终使用简体中文回答，简洁有力。\n可执行工具：${TOOLS.map((x) => `${x.name}(${x.desc})`).join('；')}。需要操作时调用工具。\n子站：${SITES.map((s) => `${s.slug}=${s.name}`).join('，')}。\n当前遥测：PV ${t.pv ?? '-'}，UV ${t.uv ?? '-'}，在线 ${t.online ?? '-'}，错误 ${t.errors ?? '-'}，平均 LCP ${t.avgLcpMs ?? '-'}ms，告警 ${(summary?.alerts || []).length} 条。`;
}

export const HELP_TEXT = TOOLS.map((x) => `${x.icon} ${x.cmd} — ${x.desc}`).join('\n');
