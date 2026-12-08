// 兑换码共享池 · Vercel Serverless 共享逻辑（_ 开头文件不会被 Vercel 当作路由）
// 数据只存 Upstash Redis（走其 HTTPS REST 接口）：整个池存一个 key 的 JSON 数组。
// 与 server.js（本地常驻版）业务规则完全一致：24 小时展示、整点洗牌、每页 60 条。
const DAY_MS = 24 * 3600 * 1000;
const PAGE_SIZE = 60;
const UPSTASH_KEY = 'code-pool:codes';
const VIEWS_KEY = 'code-pool:views';

const UPSTASH_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';

function configError() {
  if (UPSTASH_URL && UPSTASH_TOKEN) return null;
  return '服务器未配置存储：缺少环境变量 UPSTASH_REDIS_REST_URL 或 UPSTASH_REDIS_REST_TOKEN，请在 Vercel 项目 Settings → Environment Variables 中填入后重新部署。';
}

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

// 读取失败直接抛错（不静默假装空池），由 handler 转成 500 返回
async function loadCodes() {
  const raw = await upstashCommand(['GET', UPSTASH_KEY]);
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed : [];
}

async function saveCodes(codes) {
  await upstashCommand(['SET', UPSTASH_KEY, JSON.stringify(codes)]);
}

// ---------- 浏览量统计（只有站长能看，见 api/stats.js） ----------
// 数据存 Upstash key code-pool:views，结构 { total: 数字, days: { "YYYY-MM-DD": 数字 } }，
// 日期按 Asia/Shanghai 计算。days 只保留最近 30 天，避免无限膨胀。
function shanghaiDateString(offsetDays = 0) {
  const d = new Date(Date.now() - offsetDays * DAY_MS);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

async function loadViews() {
  const raw = await upstashCommand(['GET', VIEWS_KEY]);
  if (!raw) return { total: 0, days: {} };
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.total === 'number' && parsed.days && typeof parsed.days === 'object') return parsed;
  } catch { /* 落到默认空统计 */ }
  return { total: 0, days: {} };
}

async function saveViews(views) {
  await upstashCommand(['SET', VIEWS_KEY, JSON.stringify(views)]);
}

// 记一次浏览：total +1，当天 +1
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

// 组装站长统计返回体：总浏览、今日、最近 7 天、当前池中码数
function buildStats(views, poolCount) {
  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const date = shanghaiDateString(i);
    last7.push({ date, count: views.days[date] || 0 });
  }
  return { total: views.total, today: views.days[shanghaiDateString(0)] || 0, last7, poolCount };
}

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

// Vercel Node 函数里 JSON body 一般已被预解析到 req.body；
// 兼容 string / 未解析流两种情况。
async function readJsonBody(req) {
  if (req.body != null) {
    if (typeof req.body === 'string') {
      try { return JSON.parse(req.body || '{}'); } catch { return {}; }
    }
    return req.body;
  }
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e5) req.destroy(); });
    req.on('end', () => {
      try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

function sendError(res, status, message) {
  return res.status(status).json({ ok: false, error: message });
}

// 包一层统一处理：方法校验、配置校验、异常转 500
function wrap(allowedMethods, fn) {
  return async (req, res) => {
    if (!allowedMethods.includes(req.method)) {
      res.setHeader('Allow', allowedMethods.join(', '));
      return sendError(res, 405, '方法不允许。');
    }
    const cfgErr = configError();
    if (cfgErr) return sendError(res, 500, cfgErr);
    try {
      return await fn(req, res);
    } catch (err) {
      console.error('处理请求失败：', err);
      return sendError(res, 500, `服务器内部错误：${err.message}`);
    }
  };
}

module.exports = {
  DAY_MS,
  PAGE_SIZE,
  loadCodes,
  saveCodes,
  loadViews,
  recordView,
  buildStats,
  hourlyShuffle,
  isActive,
  readJsonBody,
  wrap,
};
