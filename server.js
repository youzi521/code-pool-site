// 兑换码共享池 · 零依赖 Node 服务（Node 18+）
// 运行：node server.js  （默认端口 3000，可用 PORT 环境变量改，Render 等平台会自动注入 PORT）
// 存储：默认存 data/codes.json 文件；若设置了 UPSTASH_REDIS_REST_URL 和
//       UPSTASH_REDIS_REST_TOKEN 两个环境变量，则改存 Upstash Redis（走其 HTTPS REST 接口）。
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data', 'codes.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const DAY_MS = 24 * 3600 * 1000;
const PAGE_SIZE = 60;

// ---------- 数据层 ----------
// 两种后端，接口一致：loadCodes() -> 数组；saveCodes(codes) -> 保存整个数组。
const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const USE_UPSTASH = Boolean(UPSTASH_URL && UPSTASH_TOKEN);
const UPSTASH_KEY = 'code-pool:codes';

// 通过 Upstash REST 执行一条 Redis 命令（如 ["GET", key] / ["SET", key, value]）
async function upstashCommand(command) {
  const resp = await fetch(UPSTASH_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${UPSTASH_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
  });
  if (!resp.ok) throw new Error(`Upstash REST 请求失败：HTTP ${resp.status}`);
  const data = await resp.json();
  if (data.error) throw new Error(`Upstash 返回错误：${data.error}`);
  return data.result;
}

async function loadCodes() {
  if (USE_UPSTASH) {
    try {
      const raw = await upstashCommand(['GET', UPSTASH_KEY]);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      console.error('从 Upstash 读取数据失败，本次按空池处理：', err.message);
      return [];
    }
  }
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return [];
  }
}

// ---------- 浏览量统计（只有站长能看，见 /api/stats） ----------
// Upstash 模式存 key code-pool:views；文件模式存 data/views.json。
// 结构 { total: 数字, days: { "YYYY-MM-DD": 数字 } }，日期按 Asia/Shanghai 计算，days 只留最近 30 天。
const VIEWS_KEY = 'code-pool:views';
const VIEWS_FILE = path.join(__dirname, 'data', 'views.json');

function shanghaiDateString(offsetDays = 0) {
  const d = new Date(Date.now() - offsetDays * DAY_MS);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

async function loadViews() {
  let raw = null;
  if (USE_UPSTASH) {
    try { raw = await upstashCommand(['GET', VIEWS_KEY]); } catch (err) {
      console.error('从 Upstash 读取浏览量失败，本次按空统计处理：', err.message);
      return { total: 0, days: {} };
    }
  } else {
    try { raw = fs.readFileSync(VIEWS_FILE, 'utf8'); } catch { return { total: 0, days: {} }; }
  }
  if (!raw) return { total: 0, days: {} };
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.total === 'number' && parsed.days && typeof parsed.days === 'object') return parsed;
  } catch { /* 落到默认空统计 */ }
  return { total: 0, days: {} };
}

async function saveViews(views) {
  if (USE_UPSTASH) {
    try { await upstashCommand(['SET', VIEWS_KEY, JSON.stringify(views)]); } catch (err) {
      console.error('写入 Upstash 浏览量失败：', err.message);
    }
    return;
  }
  fs.mkdirSync(path.dirname(VIEWS_FILE), { recursive: true });
  fs.writeFileSync(VIEWS_FILE, JSON.stringify(views, null, 2));
}

async function recordView() {
  const views = await loadViews();
  const today = shanghaiDateString(0);
  views.total += 1;
  views.days[today] = (views.days[today] || 0) + 1;
  const keep = new Set();
  for (let i = 0; i < 30; i++) keep.add(shanghaiDateString(i));
  for (const k of Object.keys(views.days)) if (!keep.has(k)) delete views.days[k];
  await saveViews(views);
  return views;
}

function buildStats(views, poolCount) {
  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const date = shanghaiDateString(i);
    last7.push({ date, count: views.days[date] || 0 });
  }
  return { total: views.total, today: views.days[shanghaiDateString(0)] || 0, last7, poolCount };
}

async function saveCodes(codes) {
  if (USE_UPSTASH) {
    try {
      await upstashCommand(['SET', UPSTASH_KEY, JSON.stringify(codes)]);
    } catch (err) {
      console.error('写入 Upstash 失败：', err.message);
    }
    return;
  }
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(codes, null, 2));
}

// ---------- 工具函数 ----------
// 按“当前小时”做种子的确定性洗牌：同一小时内顺序稳定，整点自动重排
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hourlyShuffle(list) {
  const seed = Math.floor(Date.now() / 3600000);
  const rand = mulberry32(seed);
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
const isActive = (rec, now) => now - rec.createdAt < DAY_MS;

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e5) req.destroy(); });
    req.on('end', () => {
      try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); }
    });
  });
}

// ---------- 路由 ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const now = Date.now();

  // 码池列表（只返回未过期的，按小时洗牌，分页）
  if (req.method === 'GET' && url.pathname === '/api/codes') {
    const all = (await loadCodes()).filter((r) => isActive(r, now));
    const shuffled = hourlyShuffle(all);
    const total = shuffled.length;
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    let page = parseInt(url.searchParams.get('page') || '1', 10);
    if (isNaN(page) || page < 1) page = 1;
    if (page > pages) page = pages;
    const items = shuffled
      .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
      .map((r) => ({ code: r.code, copies: r.copies, expiresAt: r.createdAt + DAY_MS }));
    return sendJson(res, 200, { total, page, pages, pageSize: PAGE_SIZE, items });
  }

  // 提交分享
  if (req.method === 'POST' && url.pathname === '/api/codes') {
    const body = await readBody(req);
    const raw = String(body.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(raw)) {
      return sendJson(res, 400, { ok: false, error: '格式不对：兑换码是 6 位字母或数字。' });
    }
    const codes = await loadCodes();
    const existing = codes.find((r) => r.code === raw);
    if (existing && isActive(existing, now)) {
      return sendJson(res, 409, { ok: false, error: '这个码已在池中，正在展示。' });
    }
    const rec = { code: raw, createdAt: now, copies: 0 };
    if (existing) codes.splice(codes.indexOf(existing), 1, rec); else codes.push(rec);
    await saveCodes(codes);
    return sendJson(res, 200, { ok: true, code: raw, expiresAt: now + DAY_MS });
  }

  // 复制计数 +1
  const copyMatch = url.pathname.match(/^\/api\/codes\/([A-Za-z0-9]{6})\/copy$/);
  if (req.method === 'POST' && copyMatch) {
    const code = copyMatch[1].toUpperCase();
    const codes = await loadCodes();
    const rec = codes.find((r) => r.code === code);
    if (!rec || !isActive(rec, now)) return sendJson(res, 404, { ok: false, error: '未找到在池中的码。' });
    rec.copies += 1;
    await saveCodes(codes);
    return sendJson(res, 200, { ok: true, copies: rec.copies });
  }

  // 查询单个码
  const queryMatch = url.pathname.match(/^\/api\/codes\/([A-Za-z0-9]{6})$/);
  if (req.method === 'GET' && queryMatch) {
    const code = queryMatch[1].toUpperCase();
    const rec = (await loadCodes()).find((r) => r.code === code);
    if (!rec) return sendJson(res, 200, { found: false, status: '未找到', code });
    const active = isActive(rec, now);
    return sendJson(res, 200, {
      found: true,
      code,
      status: active ? '在池中展示' : '已过期下架',
      copies: rec.copies,
      expiresAt: rec.createdAt + DAY_MS,
    });
  }

  // 记一次首页浏览（只回 ok，不返回任何统计数字）
  if (req.method === 'POST' && url.pathname === '/api/view') {
    await recordView();
    return sendJson(res, 200, { ok: true });
  }

  // 站长浏览量统计（口令 = 环境变量 ADMIN_KEY）
  if (req.method === 'GET' && url.pathname === '/api/stats') {
    const adminKey = process.env.ADMIN_KEY || '';
    if (!adminKey) {
      return sendJson(res, 500, { ok: false, error: '站长口令未配置：请设置环境变量 ADMIN_KEY 后重启服务。' });
    }
    if ((url.searchParams.get('key') || '') !== adminKey) {
      return sendJson(res, 403, { ok: false, error: '口令不对。' });
    }
    const views = await loadViews();
    const poolCount = (await loadCodes()).filter((r) => isActive(r, now)).length;
    return sendJson(res, 200, buildStats(views, poolCount));
  }

  // 静态文件
  let filePath = url.pathname === '/' ? '/index.html' : url.pathname;
  const full = path.join(PUBLIC_DIR, path.normalize(filePath));
  if (!full.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not Found'); }
    const ext = path.extname(full);
    const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`兑换码共享池已启动：http://localhost:${PORT}`);
  console.log(`存储后端：${USE_UPSTASH ? 'Upstash Redis（REST）' : '本地文件 data/codes.json'}`);
});
