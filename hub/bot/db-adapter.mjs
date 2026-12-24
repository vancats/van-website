// VanCats 统一云端持久化适配器：优先使用 Cloudflare D1 (env.DB)，无绑定时自动降级为内存存储。
import { DEFAULT_SHORTLINKS, SEED_NOTES } from '../js/catalog.js';
import { SITES as TEL_SITES, DEFAULT_RULES, EVENT_TYPES, ONLINE_MS, normalizeEvent, parseWindow } from '../../sdk/telemetry-core.mjs';

const DROP_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LEN = 6;
const BUCKETS = 30;
const SEVEN_DAYS_MS = 7 * 86400 * 1000;

function randomDropCode() {
  const bytes = new Uint8Array(CODE_LEN);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < CODE_LEN; i++) out += DROP_CHARS[bytes[i] % DROP_CHARS.length];
  return out;
}

function slugifySafe(s, max = 48) {
  return String(s || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max);
}

function computeSummaryFromEvents(events, probesMap, { site, window: win = '1h' } = {}) {
  const now = Date.now();
  const span = parseWindow(win);
  const bucketMs = span / BUCKETS;
  const since = now - span;
  const first = Math.floor(now / bucketMs) * bucketMs - (BUCKETS - 1) * bucketMs;
  const onlySite = site ? slugifySafe(site, 40) : null;
  const names = onlySite ? [onlySite] : [...new Set([...TEL_SITES, ...events.map((e) => e.site)])];
  const timeline = Array.from({ length: BUCKETS }, (_, i) => ({ t: first + i * bucketMs, pv: 0, errors: 0, customEvents: 0, seed: 0 }));
  const bySite = {};
  for (const n of names) {
    bySite[n] = {
      pv: 0, uv: 0, online: 0, errors: 0, customEvents: 0,
      vitals: { ttfb: null, fcp: null, lcp: null, cls: null },
      status: 'unknown', latencyMs: null, lastSeen: null, topEvents: [],
      _uv: new Set(), _ev: new Map(), _vit: { ttfb: [], fcp: [], lcp: [], cls: [] }, _sessions: new Map(),
    };
  }
  const bucketOf = (ts) => timeline[Math.min(BUCKETS - 1, Math.max(0, Math.floor((ts - first) / bucketMs)))];
  const recent = [];
  const recentErr = {};
  const errSince = now - 5 * 60_000;

  for (const e of events) {
    if (!e || e.ts < since || !bySite[e.site]) continue;
    const s = bySite[e.site];
    s.lastSeen = Math.max(s.lastSeen || 0, e.ts);
    if (e.type === 'pageview') { s.pv++; s._uv.add(e.sid || 'anon'); bucketOf(e.ts).pv++; }
    else if (e.type === 'error') {
      s.errors++;
      bucketOf(e.ts).errors++;
      if (e.ts >= errSince) recentErr[e.site] = (recentErr[e.site] || 0) + 1;
    } else if (e.type === 'custom' && e.name) {
      s.customEvents++;
      bucketOf(e.ts).customEvents++;
      s._ev.set(e.name, (s._ev.get(e.name) || 0) + 1);
    } else if (e.type === 'vitals' && e.vitals) {
      for (const k of ['ttfb', 'fcp', 'lcp', 'cls']) {
        if (typeof e.vitals[k] === 'number' && Number.isFinite(e.vitals[k])) s._vit[k].push(e.vitals[k]);
      }
    }
    if (e.type === 'leave') s._sessions.delete(e.sid || 'anon');
    else if (e.type !== 'probe') s._sessions.set(e.sid || 'anon', Math.max(s._sessions.get(e.sid || 'anon') || 0, e.ts));

    if (e.type !== 'heartbeat' && e.type !== 'probe' && e.type !== 'leave') recent.push(e);
  }

  const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
  const totals = { pv: 0, uv: 0, online: 0, errors: 0, customEvents: 0, avgLcpMs: 0 };
  const lcps = [];

  for (const [n, s] of Object.entries(bySite)) {
    s.uv = s._uv.size;
    for (const [, ts] of s._sessions) if (now - ts <= ONLINE_MS) s.online++;
    for (const k of ['ttfb', 'fcp', 'lcp']) {
      const m = mean(s._vit[k]);
      s.vitals[k] = m == null ? null : Math.round(m);
    }
    const clsMean = mean(s._vit.cls);
    s.vitals.cls = clsMean == null ? null : Math.round(clsMean * 1000) / 1000;
    const p = probesMap.get(n);
    if (p) {
      s.latencyMs = p.latencyMs == null ? null : Math.round(p.latencyMs);
      s.status = !p.ok ? 'down' : s.latencyMs > 1500 ? 'degraded' : 'up';
    } else if (s.lastSeen) {
      s.status = 'up';
    }
    s.topEvents = [...s._ev].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, count]) => ({ name, count }));
    if (s.vitals.lcp != null) lcps.push(s.vitals.lcp);
    totals.pv += s.pv;
    totals.uv += s.uv;
    totals.online += s.online;
    totals.errors += s.errors;
    totals.customEvents += s.customEvents;
    delete s._uv; delete s._ev; delete s._vit; delete s._sessions;
  }
  totals.avgLcpMs = Math.round(mean(lcps) || 0);

  const alerts = [];
  for (const r of DEFAULT_RULES) {
    for (const [n, s] of Object.entries(bySite)) {
      const v = {
        errorRate: s.pv >= (r.minPv ?? 0) && s.pv ? s.errors / s.pv : null,
        recentErrors: recentErr[n] || 0,
        lcp: s.vitals.lcp,
        cls: s.vitals.cls,
        latency: s.latencyMs,
        down: s.status === 'down' ? 1 : 0,
      }[r.metric];
      if (v != null && v > r.threshold) {
        alerts.push({
          id: `${r.id}:${n}`, rule: r.id, severity: r.severity, site: n, metric: r.metric,
          value: Math.round(v * 1000) / 1000, threshold: r.threshold,
          message: `${n} 的 ${r.metric} = ${Math.round(v * 1000) / 1000} > ${r.threshold}`, ts: now,
        });
      }
    }
  }

  recent.sort((a, b) => a.ts - b.ts);
  const recentEvents = recent.slice(-50).reverse().map((e) => ({
    ts: e.ts, type: e.type, site: e.site, name: e.name || undefined,
    message: e.message || undefined, path: e.path || undefined,
  }));

  return { totals, bySite, recentEvents, alerts, timeline, seeded: false, generatedAt: now, window: typeof win === 'string' ? win : 'custom', source: 'd1' };
}

export function createDbAdapter(d1, { telemetryCore } = {}) {
  const hasD1 = Boolean(d1 && typeof d1.prepare === 'function');
  let seededDone = false;

  // ---------- 内存兜底（本地 Node / 无 D1 绑定环境） ----------
  const mem = {
    shortlinks: new Map(),
    notes: new Map(),
    todos: new Map(),
    drops: new Map(),
    probes: new Map(),
    scores: [],
    guestbook: [{ id: 'seed-1', name: 'VanBot', message: '欢迎来到 VanCats 留言板，留下你的足迹。', ts: Date.now() }],
    alerts: [
      { id: 'r1', site: '*', metric: 'latency', threshold: 1500, channel: 'feishu', webhook: '', created_at: Date.now() },
      { id: 'r2', site: '*', metric: 'errors', threshold: 5, channel: 'discord', webhook: '', created_at: Date.now() },
    ],
    telStore: telemetryCore?.createTelemetryStore ? telemetryCore.createTelemetryStore(false) : null,
    memEvents: [],
  };

  async function ensureSeeded() {
    if (seededDone) return;
    seededDone = true;
    const now = Date.now();
    if (!hasD1) {
      for (const l of DEFAULT_SHORTLINKS) {
        if (!mem.shortlinks.has(l.slug)) mem.shortlinks.set(l.slug, { slug: l.slug, target: l.target, title: l.title || '', clicks: 0, created_at: now, updated_at: now });
      }
      for (const n of SEED_NOTES) {
        if (!mem.notes.has(n.id)) {
          const ts = Date.parse(`${n.date}T00:00:00Z`) || now;
          mem.notes.set(n.id, { id: n.id, slug: n.slug, title: n.title, summary: n.summary || '', body: n.body, tags: n.tags || [], is_public: 1, date: n.date, created_at: ts, updated_at: ts });
        }
      }
      if (!mem.todos.size) {
        mem.todos.set('t1', { id: 't1', text: '检查 7 座子站探针与响应延迟', done: false, created_at: now, updated_at: now });
        mem.todos.set('t2', { id: 't2', text: '整理本周技术复盘笔记', done: false, created_at: now, updated_at: now });
      }
      return;
    }

    try {
      const sc = await d1.prepare('SELECT COUNT(*) AS c FROM shortlinks').first();
      if ((sc?.c ?? 0) === 0) {
        const stmts = DEFAULT_SHORTLINKS.map((l) =>
          d1.prepare('INSERT OR IGNORE INTO shortlinks (slug, target, title, clicks, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)')
            .bind(l.slug, l.target, l.title || '', now, now)
        );
        if (stmts.length) await d1.batch(stmts);
      }
      const nc = await d1.prepare('SELECT COUNT(*) AS c FROM notes').first();
      if ((nc?.c ?? 0) === 0) {
        const stmts = SEED_NOTES.map((n) => {
          const ts = Date.parse(`${n.date}T00:00:00Z`) || now;
          return d1.prepare('INSERT OR IGNORE INTO notes (id, slug, title, summary, body, tags_json, is_public, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)')
            .bind(n.id, n.slug, n.title, n.summary || '', n.body, JSON.stringify(n.tags || []), ts, ts);
        });
        if (stmts.length) await d1.batch(stmts);
      }
      const ac = await d1.prepare('SELECT COUNT(*) AS c FROM alert_rules').first();
      if ((ac?.c ?? 0) === 0) {
        await d1.batch([
          d1.prepare('INSERT OR IGNORE INTO alert_rules (id, site, metric, threshold, channel, webhook, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('r1', '*', 'latency', 1500, 'feishu', '', now),
          d1.prepare('INSERT OR IGNORE INTO alert_rules (id, site, metric, threshold, channel, webhook, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('r2', '*', 'errors', 5, 'discord', '', now),
        ]);
      }
    } catch {
      seededDone = false;
    }
  }

  const mapNoteRow = (r) => {
    if (!r) return null;
    let tags = [];
    try { tags = JSON.parse(r.tags_json || '[]'); } catch { tags = []; }
    return {
      id: r.id, slug: r.slug, title: r.title, summary: r.summary || '', body: r.body,
      tags: Array.isArray(tags) ? tags : [], is_public: r.is_public ? 1 : 0,
      date: new Date(r.updated_at || r.created_at || Date.now()).toISOString().slice(0, 10),
      created_at: r.created_at, updated_at: r.updated_at,
    };
  };

  return {
    isD1: hasD1,
    ensureSeeded,

    // ---------- Shortlinks ----------
    async listShortlinks() {
      await ensureSeeded();
      if (!hasD1) return [...mem.shortlinks.values()].sort((a, b) => b.updated_at - a.updated_at);
      const { results } = await d1.prepare('SELECT slug, target, title, clicks, created_at, updated_at FROM shortlinks ORDER BY updated_at DESC LIMIT 200').all();
      return results || [];
    },
    async getShortlink(slug) {
      await ensureSeeded();
      const s = slugifySafe(slug, 40);
      if (!s) return null;
      if (!hasD1) return mem.shortlinks.get(s) || null;
      return await d1.prepare('SELECT slug, target, title, clicks, created_at, updated_at FROM shortlinks WHERE slug = ?').bind(s).first();
    },
    async upsertShortlink({ slug, target, title = '' }) {
      await ensureSeeded();
      const s = slugifySafe(slug, 40);
      const t = String(target || '').trim();
      if (!s || !/^(https?:\/\/[^\s]+|\/[^\s]*)$/i.test(t)) return null;
      const now = Date.now();
      const cleanTitle = String(title || '').trim().slice(0, 80);
      if (!hasD1) {
        const prev = mem.shortlinks.get(s);
        const row = { slug: s, target: t, title: cleanTitle || prev?.title || '', clicks: prev?.clicks || 0, created_at: prev?.created_at || now, updated_at: now };
        mem.shortlinks.set(s, row);
        return row;
      }
      await d1.prepare(
        'INSERT INTO shortlinks (slug, target, title, clicks, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?) ON CONFLICT(slug) DO UPDATE SET target = excluded.target, title = excluded.title, updated_at = excluded.updated_at'
      ).bind(s, t, cleanTitle, now, now).run();
      return await d1.prepare('SELECT slug, target, title, clicks, created_at, updated_at FROM shortlinks WHERE slug = ?').bind(s).first();
    },
    async deleteShortlink(slug) {
      await ensureSeeded();
      const s = slugifySafe(slug, 40);
      if (!s) return false;
      if (!hasD1) return mem.shortlinks.delete(s);
      const r = await d1.prepare('DELETE FROM shortlinks WHERE slug = ?').bind(s).run();
      return (r?.meta?.changes ?? 0) > 0;
    },
    async incrementShortlinkClick(slug) {
      const s = slugifySafe(slug, 40);
      if (!s) return;
      if (!hasD1) {
        const l = mem.shortlinks.get(s);
        if (l) l.clicks = (l.clicks || 0) + 1;
        return;
      }
      await d1.prepare('UPDATE shortlinks SET clicks = clicks + 1 WHERE slug = ?').bind(s).run();
    },

    // ---------- Notes ----------
    async listNotes({ includePrivate = false } = {}) {
      await ensureSeeded();
      if (!hasD1) {
        return [...mem.notes.values()]
          .filter((n) => includePrivate || n.is_public)
          .sort((a, b) => b.updated_at - a.updated_at);
      }
      const sql = includePrivate
        ? 'SELECT id, slug, title, summary, body, tags_json, is_public, created_at, updated_at FROM notes ORDER BY updated_at DESC LIMIT 200'
        : 'SELECT id, slug, title, summary, body, tags_json, is_public, created_at, updated_at FROM notes WHERE is_public = 1 ORDER BY updated_at DESC LIMIT 200';
      const { results } = await d1.prepare(sql).all();
      return (results || []).map(mapNoteRow);
    },
    async getNoteBySlug(slugOrId, { includePrivate = false } = {}) {
      await ensureSeeded();
      const key = String(slugOrId || '').trim();
      if (!key) return null;
      if (!hasD1) {
        const n = [...mem.notes.values()].find((x) => x.slug === key || x.id === key);
        if (!n || (!includePrivate && !n.is_public)) return null;
        return n;
      }
      const sql = includePrivate
        ? 'SELECT id, slug, title, summary, body, tags_json, is_public, created_at, updated_at FROM notes WHERE slug = ? OR id = ? LIMIT 1'
        : 'SELECT id, slug, title, summary, body, tags_json, is_public, created_at, updated_at FROM notes WHERE (slug = ? OR id = ?) AND is_public = 1 LIMIT 1';
      return mapNoteRow(await d1.prepare(sql).bind(key, key).first());
    },
    async upsertNote({ id, slug, title, summary, body, tags = [], is_public = 1 }) {
      await ensureSeeded();
      const now = Date.now();
      const cleanTitle = String(title || '').trim().slice(0, 120) || '未命名文章';
      const cleanBody = String(body || '').slice(0, 50000);
      const cleanTags = (Array.isArray(tags) ? tags : String(tags || '').split(/[,，]/))
        .map((x) => String(x).trim()).filter(Boolean).slice(0, 8);
      const noteId = String(id || '').trim() || `n-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      let cleanSlug = slugifySafe(slug || cleanTitle, 60) || noteId;
      const cleanSummary = String(summary || cleanBody.replace(/[#>*`\n]+/g, ' ').trim()).slice(0, 180);
      const pub = is_public ? 1 : 0;

      if (!hasD1) {
        const prev = mem.notes.get(noteId);
        // 避免 slug 冲突
        if ([...mem.notes.values()].some((x) => x.slug === cleanSlug && x.id !== noteId)) {
          cleanSlug = `${cleanSlug}-${noteId.slice(-4)}`;
        }
        const row = {
          id: noteId, slug: cleanSlug, title: cleanTitle, summary: cleanSummary, body: cleanBody,
          tags: cleanTags, is_public: pub,
          date: new Date(now).toISOString().slice(0, 10),
          created_at: prev?.created_at || now, updated_at: now,
        };
        mem.notes.set(noteId, row);
        return row;
      }

      const existingBySlug = await d1.prepare('SELECT id FROM notes WHERE slug = ? AND id != ?').bind(cleanSlug, noteId).first();
      if (existingBySlug) cleanSlug = `${cleanSlug}-${noteId.slice(-4)}`;
      await d1.prepare(
        `INSERT INTO notes (id, slug, title, summary, body, tags_json, is_public, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET slug = excluded.slug, title = excluded.title, summary = excluded.summary, body = excluded.body, tags_json = excluded.tags_json, is_public = excluded.is_public, updated_at = excluded.updated_at`
      ).bind(noteId, cleanSlug, cleanTitle, cleanSummary, cleanBody, JSON.stringify(cleanTags), pub, now, now).run();
      return await this.getNoteBySlug(noteId, { includePrivate: true });
    },
    async deleteNote(idOrSlug) {
      await ensureSeeded();
      const key = String(idOrSlug || '').trim();
      if (!key) return false;
      if (!hasD1) {
        const hit = [...mem.notes.values()].find((x) => x.id === key || x.slug === key);
        return hit ? mem.notes.delete(hit.id) : false;
      }
      const r = await d1.prepare('DELETE FROM notes WHERE id = ? OR slug = ?').bind(key, key).run();
      return (r?.meta?.changes ?? 0) > 0;
    },

    // ---------- Todos ----------
    async listTodos() {
      await ensureSeeded();
      if (!hasD1) return [...mem.todos.values()].sort((a, b) => b.created_at - a.created_at);
      const { results } = await d1.prepare('SELECT id, text, done, created_at, updated_at FROM todos ORDER BY created_at DESC LIMIT 200').all();
      return (results || []).map((r) => ({ ...r, done: Boolean(r.done) }));
    },
    async upsertTodo({ id, text, done = false }) {
      await ensureSeeded();
      const t = String(text || '').trim().slice(0, 160);
      if (!t) return null;
      const now = Date.now();
      const tid = String(id || '').trim() || `t-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      if (!hasD1) {
        const prev = mem.todos.get(tid);
        const row = { id: tid, text: t, done: Boolean(done), created_at: prev?.created_at || now, updated_at: now };
        mem.todos.set(tid, row);
        return row;
      }
      await d1.prepare(
        'INSERT INTO todos (id, text, done, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET text = excluded.text, done = excluded.done, updated_at = excluded.updated_at'
      ).bind(tid, t, done ? 1 : 0, now, now).run();
      const row = await d1.prepare('SELECT id, text, done, created_at, updated_at FROM todos WHERE id = ?').bind(tid).first();
      return row ? { ...row, done: Boolean(row.done) } : null;
    },
    async toggleTodo(id) {
      await ensureSeeded();
      const tid = String(id || '').trim();
      if (!tid) return null;
      const now = Date.now();
      if (!hasD1) {
        const t = mem.todos.get(tid);
        if (!t) return null;
        t.done = !t.done; t.updated_at = now;
        return t;
      }
      const cur = await d1.prepare('SELECT id, text, done, created_at, updated_at FROM todos WHERE id = ?').bind(tid).first();
      if (!cur) return null;
      const next = cur.done ? 0 : 1;
      await d1.prepare('UPDATE todos SET done = ?, updated_at = ? WHERE id = ?').bind(next, now, tid).run();
      return { ...cur, done: Boolean(next), updated_at: now };
    },
    async deleteTodo(id) {
      await ensureSeeded();
      const tid = String(id || '').trim();
      if (!tid) return false;
      if (!hasD1) return mem.todos.delete(tid);
      const r = await d1.prepare('DELETE FROM todos WHERE id = ?').bind(tid).run();
      return (r?.meta?.changes ?? 0) > 0;
    },
    async clearCompletedTodos() {
      await ensureSeeded();
      if (!hasD1) {
        for (const [k, v] of mem.todos) if (v.done) mem.todos.delete(k);
        return true;
      }
      await d1.prepare('DELETE FROM todos WHERE done = 1').run();
      return true;
    },

    // ---------- Cloud Drop (跨设备云端速传) ----------
    async createDrop({ content, title = '', burnAfterRead = false, ttlMinutes = 60 }) {
      const body = String(content || '').slice(0, 60000);
      if (!body.trim()) return null;
      const now = Date.now();
      const ttl = Math.min(1440, Math.max(5, Number(ttlMinutes) || 60));
      const expiresAt = now + ttl * 60_000;
      const cleanTitle = String(title || '').trim().slice(0, 80);
      const burn = burnAfterRead ? 1 : 0;

      if (!hasD1) {
        for (const [k, v] of mem.drops) if (v.expiresAt <= now) mem.drops.delete(k);
        let code = randomDropCode();
        while (mem.drops.has(code)) code = randomDropCode();
        const row = { code, content: body, title: cleanTitle, burnAfterRead: Boolean(burn), views: 0, expiresAt, createdAt: now };
        mem.drops.set(code, row);
        return row;
      }

      await d1.prepare('DELETE FROM cloud_drops WHERE expires_at <= ?').bind(now).run();
      let code = randomDropCode();
      for (let i = 0; i < 5; i++) {
        const exists = await d1.prepare('SELECT code FROM cloud_drops WHERE code = ?').bind(code).first();
        if (!exists) break;
        code = randomDropCode();
      }
      await d1.prepare(
        'INSERT INTO cloud_drops (code, content, title, burn_after_read, views, expires_at, created_at) VALUES (?, ?, ?, ?, 0, ?, ?)'
      ).bind(code, body, cleanTitle, burn, expiresAt, now).run();
      return { code, content: body, title: cleanTitle, burnAfterRead: Boolean(burn), views: 0, expiresAt, createdAt: now };
    },
    async getDrop(rawCode, { claim = false } = {}) {
      const code = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!code) return null;
      const now = Date.now();
      if (!hasD1) {
        const d = mem.drops.get(code);
        if (!d || d.expiresAt <= now) { mem.drops.delete(code); return null; }
        if (d.burnAfterRead && !claim) {
          return { code: d.code, title: d.title, burnAfterRead: true, locked: true, views: d.views, expiresAt: d.expiresAt, createdAt: d.createdAt };
        }
        d.views += 1;
        const copy = { ...d, locked: false };
        if (d.burnAfterRead && claim) mem.drops.delete(code);
        return copy;
      }

      const row = await d1.prepare('SELECT code, content, title, burn_after_read, views, expires_at, created_at FROM cloud_drops WHERE code = ?').bind(code).first();
      if (!row || row.expires_at <= now) {
        if (row) await d1.prepare('DELETE FROM cloud_drops WHERE code = ?').bind(code).run();
        return null;
      }
      if (row.burn_after_read && !claim) {
        return { code: row.code, title: row.title, burnAfterRead: true, locked: true, views: row.views, expiresAt: row.expires_at, createdAt: row.created_at };
      }
      if (row.burn_after_read && claim) {
        // 原子删除防并发双取：仅 changes > 0 的请求能拿到阅后即焚内容
        const del = await d1.prepare('DELETE FROM cloud_drops WHERE code = ? AND burn_after_read = 1').bind(code).run();
        if ((del?.meta?.changes ?? 0) === 0) return null;
      } else {
        await d1.prepare('UPDATE cloud_drops SET views = views + 1 WHERE code = ?').bind(code).run();
      }
      return {
        code: row.code, content: row.content, title: row.title,
        burnAfterRead: Boolean(row.burn_after_read), locked: false,
        views: row.views + 1, expiresAt: row.expires_at, createdAt: row.created_at,
      };
    },

    // ---------- Game Scores ----------
    async listGameScores(game, limit = 10) {
      const g = slugifySafe(game, 32);
      const n = Math.min(50, Math.max(1, Number(limit) || 10));
      if (!g) return [];
      if (!hasD1) {
        return mem.scores.filter((x) => x.game === g).sort((a, b) => b.score - a.score || a.ts - b.ts).slice(0, n);
      }
      const { results } = await d1.prepare(
        'SELECT id, game, nick, score, combo, meta_json, ts FROM game_scores WHERE game = ? ORDER BY score DESC, ts ASC LIMIT ?'
      ).bind(g, n).all();
      return (results || []).map((r) => {
        let meta = {};
        try { meta = JSON.parse(r.meta_json || '{}'); } catch {}
        return { id: r.id, game: r.game, nick: r.nick, score: r.score, combo: r.combo, meta, ts: r.ts };
      });
    },
    async submitGameScore({ game, nick, score, combo = 0, meta = {} }) {
      const g = slugifySafe(game, 32);
      const s = Math.max(0, Math.min(10_000_000, Math.round(Number(score) || 0)));
      const c = Math.max(0, Math.min(100_000, Math.round(Number(combo) || 0)));
      const cleanNick = String(nick || '匿名猫').trim().slice(0, 16) || '匿名猫';
      if (!g) return null;
      const now = Date.now();
      let cleanMeta = {};
      if (meta && typeof meta === 'object') {
        try { const str = JSON.stringify(meta); if (str.length <= 400) cleanMeta = JSON.parse(str); } catch {}
      }
      if (!hasD1) {
        const row = { id: mem.scores.length + 1, game: g, nick: cleanNick, score: s, combo: c, meta: cleanMeta, ts: now };
        mem.scores.push(row);
        return row;
      }
      await d1.prepare(
        'INSERT INTO game_scores (game, nick, score, combo, meta_json, ts) VALUES (?, ?, ?, ?, ?, ?)'
      ).bind(g, cleanNick, s, c, JSON.stringify(cleanMeta), now).run();
      return { game: g, nick: cleanNick, score: s, combo: c, meta: cleanMeta, ts: now };
    },

    // ---------- Guestbook ----------
    async listGuestbook(limit = 100) {
      const n = Math.min(100, Math.max(1, Number(limit) || 100));
      if (!hasD1) return mem.guestbook.slice(-n).reverse();
      const { results } = await d1.prepare('SELECT id, name, message, ts FROM guestbook ORDER BY ts DESC LIMIT ?').bind(n).all();
      if (!results?.length) {
        return [{ id: 'seed-1', name: 'VanBot', message: '欢迎来到 VanCats 留言板，留下你的足迹。', ts: Date.now() }];
      }
      return results;
    },
    async addGuestbookEntry(entry) {
      if (!hasD1) {
        mem.guestbook.push(entry);
        if (mem.guestbook.length > 500) mem.guestbook.shift();
        return entry;
      }
      await d1.prepare('INSERT INTO guestbook (id, name, message, ts) VALUES (?, ?, ?, ?)').bind(entry.id, entry.name, entry.message, entry.ts).run();
      return entry;
    },

    // ---------- Alert Rules ----------
    async listAlertRules() {
      await ensureSeeded();
      if (!hasD1) return mem.alerts;
      const { results } = await d1.prepare('SELECT id, site, metric, threshold, channel, webhook, created_at FROM alert_rules ORDER BY created_at ASC').all();
      return results || [];
    },
    async upsertAlertRule({ id, site = '*', metric = 'latency', threshold = 1500, channel = 'feishu', webhook = '' }) {
      await ensureSeeded();
      const rid = String(id || '').trim() || `r-${Date.now().toString(36)}`;
      const m = metric === 'errors' ? 'errors' : 'latency';
      const th = Number(threshold);
      if (!Number.isFinite(th) || th < 0) return null;
      const ch = ['feishu', 'telegram', 'discord'].includes(channel) ? channel : 'feishu';
      const wh = /^https:\/\//.test(String(webhook || '')) ? String(webhook).slice(0, 300) : '';
      const now = Date.now();
      const row = { id: rid, site: site === 'all' ? '*' : String(site || '*').slice(0, 40), metric: m, threshold: th, channel: ch, webhook: wh, created_at: now };
      if (!hasD1) {
        mem.alerts = [...mem.alerts.filter((x) => x.id !== rid), row];
        return row;
      }
      await d1.prepare(
        'INSERT INTO alert_rules (id, site, metric, threshold, channel, webhook, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET site=excluded.site, metric=excluded.metric, threshold=excluded.threshold, channel=excluded.channel, webhook=excluded.webhook'
      ).bind(row.id, row.site, row.metric, row.threshold, row.channel, row.webhook, row.created_at).run();
      return row;
    },
    async deleteAlertRule(id) {
      await ensureSeeded();
      const rid = String(id || '').trim();
      if (!rid) return false;
      if (!hasD1) {
        const before = mem.alerts.length;
        mem.alerts = mem.alerts.filter((x) => x.id !== rid);
        return mem.alerts.length < before;
      }
      const r = await d1.prepare('DELETE FROM alert_rules WHERE id = ?').bind(rid).run();
      return (r?.meta?.changes ?? 0) > 0;
    },

    // ---------- Telemetry & Probe Cache ----------
    async ingestTelemetry(input) {
      if (!hasD1) {
        if (mem.telStore) return mem.telStore.ingest(input);
        const list = (Array.isArray(input) ? input : [input]).slice(0, 200);
        const now = Date.now();
        let accepted = 0, rejected = 0;
        for (const raw of list) {
          const ev = normalizeEvent(raw, now);
          if (!ev) { rejected++; continue; }
          accepted++;
          mem.memEvents.push(ev);
          if (mem.memEvents.length > 2000) mem.memEvents.shift();
        }
        return { accepted, rejected };
      }

      const list = (Array.isArray(input) ? input : [input]).slice(0, 200);
      const now = Date.now();
      const valid = [];
      let rejected = Array.isArray(input) ? Math.max(0, input.length - 200) : 0;
      for (const raw of list) {
        const ev = normalizeEvent(raw, now);
        if (!ev) { rejected++; continue; }
        valid.push(ev);
      }
      if (valid.length) {
        const stmts = valid.map((ev) =>
          d1.prepare(
            'INSERT INTO telemetry_events (type, site, sid, path, name, message, stack, vitals_json, ok, status, latency_ms, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
          ).bind(
            ev.type, ev.site, ev.sid || 'anon', ev.path || '', ev.name || '',
            ev.message || '', ev.stack || '', ev.vitals ? JSON.stringify(ev.vitals) : '',
            ev.ok == null ? null : (ev.ok ? 1 : 0), ev.status ?? null, ev.latencyMs ?? null, ev.ts
          )
        );
        await d1.batch(stmts);
        // 轻量滚动清理：偶发清理 7 天前旧事件
        if (Math.random() < 0.08) {
          await d1.prepare('DELETE FROM telemetry_events WHERE ts < ?').bind(now - SEVEN_DAYS_MS).run();
        }
      }
      return { accepted: valid.length, rejected };
    },

    async getTelemetrySummary({ site, window: win = '1h' } = {}) {
      if (!hasD1) {
        if (mem.telStore) return mem.telStore.getSummary({ site, window: win });
        return computeSummaryFromEvents(mem.memEvents, mem.probes, { site, window: win });
      }
      const span = parseWindow(win);
      const since = Date.now() - span;
      const onlySite = site ? slugifySafe(site, 40) : null;
      const sql = onlySite
        ? 'SELECT type, site, sid, path, name, message, stack, vitals_json, ok, status, latency_ms, ts FROM telemetry_events WHERE ts >= ? AND site = ? ORDER BY ts DESC LIMIT 2000'
        : 'SELECT type, site, sid, path, name, message, stack, vitals_json, ok, status, latency_ms, ts FROM telemetry_events WHERE ts >= ? ORDER BY ts DESC LIMIT 2000';
      const rowsRes = onlySite
        ? await d1.prepare(sql).bind(since, onlySite).all()
        : await d1.prepare(sql).bind(since).all();

      const events = (rowsRes?.results || []).map((r) => {
        let vitals = null;
        if (r.vitals_json) { try { vitals = JSON.parse(r.vitals_json); } catch {} }
        return {
          type: r.type, site: r.site, sid: r.sid, path: r.path, name: r.name,
          message: r.message, stack: r.stack, vitals, ok: r.ok == null ? undefined : Boolean(r.ok),
          status: r.status, latencyMs: r.latency_ms, ts: r.ts,
        };
      });

      const probeRows = await d1.prepare('SELECT slug, ok, status, latency_ms, checked_at FROM probe_cache').all();
      const probesMap = new Map();
      for (const p of probeRows?.results || []) {
        probesMap.set(p.slug, { ok: Boolean(p.ok), status: p.status, latencyMs: p.latency_ms, ts: p.checked_at });
      }
      return computeSummaryFromEvents(events, probesMap, { site, window: win });
    },

    async simulateTelemetry({ mode = 'spike', count = 25 } = {}) {
      if (!hasD1 && mem.telStore) return mem.telStore.simulate({ mode, count });
      const n = Math.min(200, Math.max(1, Math.floor(Number(count)) || 25));
      const now = Date.now();
      const batch = [];
      for (let i = 0; i < n; i++) {
        const s = TEL_SITES[i % TEL_SITES.length];
        batch.push({ type: 'pageview', site: s, sid: `sim-${i % 8}`, ts: now - i * 1000, path: '/' });
        if (mode === 'errors' && i % 2 === 0) {
          batch.push({ type: 'error', site: s, sid: `sim-${i % 8}`, ts: now - i * 1000, message: 'Simulated TypeError: undefined property' });
        }
      }
      const r = await this.ingestTelemetry(batch);
      return { mode, requested: n, generated: r.accepted };
    },

    async saveProbeResults(results) {
      const list = (results || []).filter((r) => r && !(r.local && !r.ok));
      if (!list.length) return;
      const now = Date.now();
      if (!hasD1) {
        if (mem.telStore) mem.telStore.ingestProbe(list);
        for (const r of list) mem.probes.set(r.slug, { ...r, checkedAt: now });
        return;
      }
      const stmts = list.map((r) =>
        d1.prepare(
          'INSERT INTO probe_cache (slug, name, url, ok, status, latency_ms, error, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(slug) DO UPDATE SET name=excluded.name, url=excluded.url, ok=excluded.ok, status=excluded.status, latency_ms=excluded.latency_ms, error=excluded.error, checked_at=excluded.checked_at'
        ).bind(r.slug, r.name || r.slug, r.url || '', r.ok ? 1 : 0, r.status || 0, r.latencyMs ?? null, r.error || '', now)
      );
      await d1.batch(stmts);
    },

    async getProbeCache() {
      if (!hasD1) {
        return [...mem.probes.values()].map((r) => ({
          ...r,
          checkedAt: typeof r.checkedAt === 'number' ? r.checkedAt : (Date.parse(r.checkedAt) || r.ts || 0),
        }));
      }
      const { results } = await d1.prepare('SELECT slug, name, url, ok, status, latency_ms, error, checked_at FROM probe_cache').all();
      return (results || []).map((r) => ({
        slug: r.slug, name: r.name, url: r.url, ok: Boolean(r.ok), status: r.status,
        latencyMs: r.latency_ms, error: r.error || undefined, checkedAt: r.checked_at,
      }));
    },
  };
}
