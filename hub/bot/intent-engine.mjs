// VanBot 本地意图识别引擎：浏览器（vanbot.js）与服务端（api-handler.mjs）共用的纯 ESM 模块，零依赖。

export const SITES = [
  { slug: 'hub', name: 'VanCats 主站', onlineUrl: 'https://vancats.me', aliases: ['主站', '首页', 'hub', 'vancats.me'] },
  { slug: 'travel', name: '土耳其跨年旅行站', onlineUrl: 'https://travel.vancats.me', aliases: ['土耳其', '旅行', '旅游', 'travel', '跨年'] },
  { slug: 'pbz', name: '影之刃零 · 收集图鉴', onlineUrl: 'https://pbz.vancats.me', aliases: ['影之刃', '图鉴', 'pbz', '收集'] },
  { slug: 'arcade', name: '喵星街机厅', onlineUrl: 'https://arcade.vancats.me', aliases: ['街机', '游戏厅', 'arcade'] },
  { slug: 'pixel', name: '像素猫宇宙工坊', onlineUrl: 'https://pixel.vancats.me', aliases: ['像素', 'pixel', '画画', '帧动画', '工坊'] },
  { slug: 'synth', name: '喵波音序实验室', onlineUrl: 'https://synth.vancats.me', aliases: ['音序', 'synth', '音乐', '白噪音', '混音', '鼓机'] },
  { slug: 'oracle', name: '赛博玄学与时空胶囊', onlineUrl: 'https://oracle.vancats.me', aliases: ['玄学', '黄历', '胶囊', 'oracle', '占卜', '灵感卡'] },
  { slug: 'lawn-defense', name: '草坪保卫战', onlineUrl: 'https://lawn.vancats.me', aliases: ['草坪', '保卫战', 'lawn', '植物', 'lawn-defense'] }
];

export const THEMES = [
  { id: 'dark', name: '深色模式', aliases: ['dark', '暗色', '深色', '黑色', '夜间', 'obsidian'] },
  { id: 'light', name: '浅色模式', aliases: ['light', '亮色', '浅色', '白色', '白天', '纸感'] }
];

export const APPS = [
  { id: 'cleanbar', name: 'Van CleanBar', aliases: ['cleanbar', 'clean bar', '菜单栏', '顶部栏', '隐藏图标', '胶囊'], repo: 'https://github.com/vancats/van-cleanbar', desc: '原生 macOS 顶部菜单栏图标与保护覆盖实时活动隐藏工具', install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-cleanbar/main/scripts/install.sh | bash' },
  { id: 'quickbar', name: 'Van QuickBar', aliases: ['quickbar', 'quick bar', '启动器', 'alfred'], repo: 'https://github.com/vancats/van-quick-bar', desc: '原生 Swift 启动器：应用启动、Spotlight 检索、搜索与多源翻译', install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-quick-bar/main/install.sh | bash' },
  { id: 'rightclick', name: 'Van RightClick', aliases: ['rightclick', 'right click', '右键'], repo: 'https://github.com/vancats/van-rightclick', desc: 'Finder 右键增强：新建文件、彻底删除、打开方式、剪切与拷贝路径', install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-rightclick/main/scripts/install.sh | bash' },
  { id: 'shortcut', name: 'Van Shortcut Launcher', aliases: ['shortcut', 'launcher', '快捷键', 'thor'], repo: 'https://github.com/vancats/van-shortcut-launcher', desc: '为任意应用绑定全局快捷键，一键启动 / 呼出 / 隐藏', install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-shortcut-launcher/main/install.sh | bash' },
  { id: 'snapflow', name: 'Van SnapFlow', aliases: ['snapflow', 'snap', '分屏工具', '窗口', 'alttab'], repo: 'https://github.com/vancats/van-snapflow', desc: '窗口分屏 + AltTab 风格缩略图窗口切换', install: 'curl -fsSL https://raw.githubusercontent.com/vancats/van-snapflow/main/scripts/install.sh | bash' }
];

// 本地实验项目
export const LABS = [
  { id: 'pixel-canvas-mcp', name: 'Pixel Canvas MCP', aliases: ['pixel-canvas', 'mcp'], repo: '', desc: '基于 MCP SDK v2 的 AI 协作 16×16 像素画板', install: 'pnpm install && pnpm run build && node dist/src/server.js' },
  { id: 'learn-agent', name: 'Learn Agent', aliases: ['learn-agent', 'agent'], repo: 'https://github.com/vancats/learn-agent', desc: '从零手写 Agent Loop、工具注册表与死循环检测', install: 'pnpm install && pnpm dev' }
];

export const TOOLS = [
  { name: 'probe_sites', label: '全站拨测', icon: '◎', cmd: '/probe', desc: '真实并发拨测全部站点状态与延迟' },
  { name: 'audit_site', label: '安全体检', icon: '◈', cmd: '/audit hub', desc: '现场检测安全响应头与 SEO 评分' },
  { name: 'analyze_telemetry', label: '真实遥测', icon: '▤', cmd: '/stats', desc: '汇总真实 PV/UV、在线数与性能指标' },
  { name: 'diagnose_errors', label: '报错诊断', icon: '△', cmd: '/errors', desc: '抓取真实前端报错并给出排查建议' },
  { name: 'open_subsite', label: '打开子站', icon: '↗', cmd: '/open arcade', desc: '在抽屉预览或新标签打开任意子站' },
  { name: 'create_garden_note', label: '写入笔记', icon: '✎', cmd: '/note 开发日志', desc: '向笔记库写入 Markdown 笔记' },
  { name: 'manage_todo', label: '今日待办', icon: '☐', cmd: '/todo 整理发布清单', desc: '添加今日待办事项' },
  { name: 'create_shortlink', label: '创建短链', icon: '⌘', cmd: '/shortlink lawn https://lawn.vancats.me', desc: '创建 /go/<slug> 短链' },
  { name: 'generate_digest', label: '运维简报', icon: '≡', cmd: '/digest', desc: '基于真实拨测与遥测生成 Markdown 简报' },
  { name: 'get_app_install', label: '工具安装', icon: '↓', cmd: '/install quickbar', desc: '复制 macOS 工具安装命令' },
  { name: 'github_repos', label: '开源更新', icon: '⌥', cmd: '/github', desc: '查看最近开源仓库更新' },
  { name: 'switch_theme', label: '明暗主题', icon: '◐', cmd: '/theme light', desc: '切换 dark / light 明暗主题' },
  { name: 'help', label: '全部指令', icon: '?', cmd: '/help', desc: '查看全部可用指令' }
];

const lower = (s) => String(s || '').toLowerCase();
const hasAny = (t, words) => words.some((w) => t.includes(w));
const slugify = (s) => lower(s).replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);

export function findSite(text) {
  const t = lower(text);
  return SITES.find((s) => s.slug !== 'hub' && new RegExp(`(^|[^a-z-])${s.slug}([^a-z-]|$)`).test(t))
    || SITES.find((s) => s.slug !== 'hub' && hasAny(t, s.aliases.map(lower)))
    || (hasAny(t, ['主站', '首页', 'hub']) ? SITES[0] : null);
}
export const findTheme = (text) => { const t = lower(text); return THEMES.find((x) => hasAny(t, x.aliases.map(lower))) || null; };
export const findApp = (text) => { const t = lower(text); return [...APPS, ...LABS].find((a) => hasAny(t, [a.id, ...a.aliases].map(lower))) || null; };

function noteFromText(text, rest) {
  let title = (rest || '').trim();
  if (!title) {
    const m = String(text).match(/(?:关于|标题[是为:：]?)\s*[「“"']?([^」”"'，。,.]{2,40})/);
    title = m ? m[1].trim() : '';
  }
  if (!title) title = /开发/.test(text) ? `开发笔记 · ${new Date().toISOString().slice(0, 10)}` : `随记 · ${new Date().toISOString().slice(0, 10)}`;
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
      case 'audit': case 'seo': case 'sec': return S('audit_site', { target: findSite(rest)?.slug || slugify(rest) || 'hub' });
      case 'stats': case 'stat': case 'pulse': return S('analyze_telemetry', { site: findSite(rest)?.slug || null });
      case 'errors': case 'error': case 'bug': return S('diagnose_errors');
      case 'open': case 'split': {
        const site = findSite(rest);
        return S('open_subsite', { slug: site?.slug || slugify(rest) || 'arcade', mode: cmd === 'split' || !/tab|新标签|新窗口/.test(rest) ? 'split' : 'tab' });
      }
      case 'note': return S('create_garden_note', noteFromText(text, rest));
      case 'todo': return S('manage_todo', { text: rest || '待办事项' });
      case 'shortlink': case 'go': case 'link': {
        const [a, b] = rest.split(/\s+/).filter(Boolean);
        const site = findSite(rest);
        const isUrl = (v) => /^(https?:\/\/|\/)/.test(v || '');
        const target = isUrl(b) ? b : (isUrl(a) ? a : (site ? site.onlineUrl : '/'));
        const slug = a && !isUrl(a) ? slugify(a) : (site?.slug || `v${Date.now().toString(36).slice(-4)}`);
        return S('create_shortlink', { slug, target });
      }
      case 'digest': case 'weekly': case 'report': return S('generate_digest');
      case 'install': case 'app': return S('get_app_install', { app: findApp(rest)?.id || 'all' });
      case 'github': case 'gh': case 'repos': return S('github_repos');
      case 'theme': return S('switch_theme', { theme: findTheme(rest)?.id || 'dark' });
      case 'help': case 'h': case '?': return S('help');
      default: return { tool: 'help', args: { unknown: cmd }, confidence: 0.4, via: 'slash' };
    }
  }

  // ---------- 自然语言（顺序即优先级） ----------
  const N = (tool, args = {}, confidence = 0.85) => ({ tool, args, confidence, via: 'nlu' });
  if (/^(help|帮助|你能做什么|你会什么|有哪些指令|怎么用)/.test(t) || hasAny(t, ['你能做什么', '你会干什么', '指令列表', '功能列表'])) return N('help');
  if (hasAny(t, ['简报', '周报', '晨报', 'digest', '日报'])) return N('generate_digest', {}, 0.9);
  if (hasAny(t, ['安全体检', '安全头', '响应头', 'seo', 'csp', '体检评分', '体检'])) return N('audit_site', { target: findSite(text)?.slug || 'hub' }, 0.92);
  if (hasAny(t, ['笔记', '写一篇', '数字花园', '记一下', '记录一下', '写篇', '复盘'])) return N('create_garden_note', noteFromText(text, ''), 0.9);
  if (hasAny(t, ['待办', 'todo', '提醒我', '加个任务', '添加任务'])) {
    const m = text.match(/(?:待办|todo|提醒我|任务)[:：\s]*(.+)$/i);
    return N('manage_todo', { text: (m?.[1] || text).trim().slice(0, 120) }, 0.85);
  }
  if (hasAny(t, ['短链', 'shortlink', '短网址', '/go/'])) {
    const site = findSite(text);
    const urlMatch = text.match(/https?:\/\/\S+/);
    const m = text.match(/\b([a-z0-9][a-z0-9-]{1,31})\b/i);
    return N('create_shortlink', { slug: site?.slug || (m ? slugify(m[1]) : `v${Date.now().toString(36).slice(-4)}`), target: urlMatch ? urlMatch[0] : (site ? site.onlineUrl : '/') }, 0.85);
  }
  if (hasAny(t, ['主题', '皮肤', '配色', '换肤', '外观', '深色模式', '浅色模式']) || (hasAny(t, ['切换', '换成', '换到']) && findTheme(text))) {
    return N('switch_theme', { theme: findTheme(text)?.id || 'dark' }, 0.88);
  }
  if (hasAny(t, ['安装', '下载', 'install', '装一下']) && (findApp(text) || hasAny(t, ['软件', 'app', 'mac', '工具']))) {
    return N('get_app_install', { app: findApp(text)?.id || 'all' }, 0.9);
  }
  if (hasAny(t, ['github', '仓库', '开源', 'repo', '提交'])) return N('github_repos', {}, 0.85);
  if (hasAny(t, ['报错', '错误', '异常', 'bug', '崩溃', '堆栈', 'error', '白屏'])) return N('diagnose_errors', {}, 0.88);
  const site = findSite(text);
  if (site && hasAny(t, ['打开', '分屏', '看看', '进入', '玩', '访问', '跳转', '去', 'open', '预览', '逛逛'])) {
    return N('open_subsite', { slug: site.slug, mode: hasAny(t, ['新标签', '新窗口', '新页面', '跳转']) ? 'tab' : 'split' }, 0.92);
  }
  if (hasAny(t, ['拨测', '巡检', '延迟', '在线', '健康', '可用性', '测速', 'ping', '宕机', '能不能访问', '状态检查'])) return N('probe_sites', {}, 0.9);
  if (hasAny(t, ['数据', '流量', 'pv', 'uv', '统计', '遥测', '性能', 'lcp', '大盘', '访客', '访问量', '分析'])) return N('analyze_telemetry', { site: site?.slug || null }, 0.85);
  if (site) return N('open_subsite', { slug: site.slug, mode: 'split' }, 0.6);
  return { tool: null, args: {}, confidence: 0, via: 'none' };
}

// ---------- 人格（精简为 2 个真正顺手的模式） ----------
export const PERSONAS = {
  assistant: {
    id: 'assistant',
    name: '助手',
    title: '简洁高效助手',
    avatar: '✦',
    greet: 'VanBot 就绪。直接说需求或输入 `/` 指令（如 `/probe`、`/stats`、`/audit`、`/digest`）。'
  },
  architect: {
    id: 'architect',
    name: '架构师',
    title: '架构与运维分析',
    avatar: '◈',
    greet: '架构师模式已启用。侧重真实遥测指标、延迟瓶颈与安全排查，请下达指令。'
  }
};

const FLAVOR = {
  assistant: { ok: ['已完成。', '已执行。'], fail: ['执行失败：'], none: '未匹配到可执行指令。输入 `/help` 查看全部指令，或在设置中配置大模型接口。' },
  architect: { ok: ['执行完成。', '数据已汇总。'], fail: ['执行异常：'], none: '未识别到结构化指令。可使用 `/help` 查看支持的操作，或配置外部模型进行自由分析。' }
};
const pick = (arr, seed = Date.now()) => arr[Math.abs(seed) % arr.length];
export function flavor(persona, kind, seed) {
  const f = FLAVOR[persona] || FLAVOR.assistant;
  return kind === 'none' ? f.none : pick(f[kind], seed);
}

/** 基于真实拨测与遥测生成 Markdown 运维简报 */
export function buildDigestMarkdown(summary, probeData) {
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const t = summary?.totals || { pv: 0, uv: 0, online: 0, errors: 0, customEvents: 0, avgLcpMs: 0 };
  const probeList = Array.isArray(probeData?.results) ? probeData.results : (Array.isArray(probeData) ? probeData : []);
  const up = probeList.filter((r) => r.ok).length;
  const avgLat = probeList.length ? Math.round(probeList.reduce((a, r) => a + (r.latencyMs || 0), 0) / probeList.length) : null;
  const alerts = summary?.alerts || [];
  const activeSites = Object.entries(summary?.bySite || {}).filter(([, s]) => s.pv > 0 || s.errors > 0 || s.customEvents > 0).sort((a, b) => (b[1].pv || 0) - (a[1].pv || 0));
  const lines = [
    `# VanCats 运维简报 · ${now}`,
    '',
    '## 真实遥测汇总',
    `- PV：${t.pv ?? 0} ｜ UV：${t.uv ?? 0} ｜ 当前在线：${t.online ?? 0}`,
    `- 错误数：${t.errors ?? 0} ｜ 自定义事件：${t.customEvents ?? 0} ｜ 平均 LCP：${t.avgLcpMs ? `${Math.round(t.avgLcpMs)}ms` : '暂无样本'}`,
    ''
  ];
  if (activeSites.length) {
    lines.push('### 活跃站点明细');
    for (const [slug, s] of activeSites.slice(0, 8)) {
      const name = SITES.find((x) => x.slug === slug)?.name || slug;
      lines.push(`- **${name}** (\`${slug}\`)：PV ${s.pv}，UV ${s.uv}，错误 ${s.errors}${s.vitals?.lcp ? `，LCP ${Math.round(s.vitals.lcp)}ms` : ''}`);
    }
    lines.push('');
  } else {
    lines.push('> 当前统计窗口内尚无真实访问事件（零种子模式）。', '');
  }
  lines.push('## 站点实时拨测');
  if (probeList.length) {
    lines.push(`- 在线：${up}/${probeList.length}${avgLat != null ? ` ｜ 平均延迟：${avgLat}ms` : ''}`);
    for (const r of probeList) {
      const status = r.ok ? `OK (${r.status})` : `FAIL (${r.error || r.status || 'down'})`;
      lines.push(`- ${r.ok ? '[正常]' : '[异常]'} **${r.name || r.slug}**：${status}${r.latencyMs != null ? ` · ${r.latencyMs}ms` : ''}`);
    }
  } else {
    lines.push('- 暂无拨测数据（可运行 `/probe` 获取实时延迟）。');
  }
  lines.push('', '## 告警状态');
  if (alerts.length) {
    for (const a of alerts.slice(0, 6)) lines.push(`- [${a.severity || 'warn'}] ${a.message || a.rule}`);
  } else {
    lines.push('- 无活跃告警。');
  }
  return lines.join('\n');
}

export function systemPrompt(persona, summary, probeData) {
  const p = PERSONAS[persona] || PERSONAS.assistant;
  const style = p.id === 'architect'
    ? '冷静专业、注重数据指标与技术排查，分点给出根因与可执行建议'
    : '简洁高效、直接给结论和下一步动作，不寒暄不说废话';
  const t = summary?.totals || {};
  const probeList = Array.isArray(probeData?.results) ? probeData.results : (Array.isArray(probeData) ? probeData : []);
  const probeLine = probeList.length
    ? `\n最近一次真实拨测（${probeList.filter((r) => r.ok).length}/${probeList.length} 在线）：` +
      probeList.slice(0, 12).map((r) => `${r.slug}:${r.ok ? `${r.status}/${r.latencyMs}ms` : `DOWN(${r.error || r.status})`}`).join('，')
    : '\n最近拨测：暂无缓存。';
  return `你是 VanCats 平台的个人助手 VanBot，当前模式：${p.name}（${p.title}），风格：${style}。始终使用简体中文，严禁编造监控数据。\n可执行工具：${TOOLS.map((x) => `${x.name}(${x.desc})`).join('；')}。需要操作时调用工具。\n子站清单：${SITES.map((s) => `${s.slug}=${s.name}(${s.onlineUrl})`).join('，')}。\n当前真实遥测（无假种子）：PV ${t.pv ?? 0}，UV ${t.uv ?? 0}，在线 ${t.online ?? 0}，错误 ${t.errors ?? 0}，平均 LCP ${t.avgLcpMs || 0}ms，告警 ${(summary?.alerts || []).length} 条。${probeLine}`;
}

export const HELP_TEXT = TOOLS.map((x) => `${x.cmd} — ${x.desc}`).join('\n');
