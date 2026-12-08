// 兑换码共享池 · Netlify Functions 共享适配层（_ 开头文件不会被 Netlify 当作函数）
// 纯业务逻辑（Upstash 读写、整点洗牌、24h 过期、分页）直接复用 ../../api/_lib.js，
// 这里只做 Netlify handler(event) 风格的 HTTP 适配：方法校验、配置校验、JSON 进出。
const lib = require('../../api/_lib.js');

function configError() {
  if (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) return null;
  return '服务器未配置存储：缺少环境变量 UPSTASH_REDIS_REST_URL 或 UPSTASH_REDIS_REST_TOKEN，请在 Netlify 项目 Site settings → Environment variables 中填入后重新部署。';
}

function json(statusCode, obj, extraHeaders) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...(extraHeaders || {}) },
    body: JSON.stringify(obj),
  };
}

// Netlify event.body 是字符串（可能 Base64），解析失败按空对象处理（与 Vercel 版 readJsonBody 一致）
function parseJsonBody(event) {
  if (!event.body) return {};
  let text = event.body;
  if (event.isBase64Encoded) text = Buffer.from(text, 'base64').toString('utf8');
  try { return JSON.parse(text || '{}'); } catch { return {}; }
}

// 取单个兑换码：优先从 event.path 解析，其次 query ?code= 兜底。
// 背景：netlify.toml 的 redirect 占位符 :code 不会替换进目标 URL 的查询字符串
// （实测 /api/codes/TST123 → 函数收到 code=""），但重定向后 event.path 保留原始请求路径，
// 因此从路径段提取才可靠：
//   /api/codes/TST123        → TST123
//   /api/codes/TST123/copy   → TST123（先去掉 /copy 后缀）
//   /.netlify/functions/code?code=TST123（直接调函数）→ 回退 query 参数
function extractCode(event) {
  const qs = event.queryStringParameters || {};
  let fromPath = '';
  const rawPath = String(event.path || '').split('?')[0];
  const segments = rawPath.split('/').filter(Boolean).map((s) => {
    try { return decodeURIComponent(s); } catch { return s; }
  });
  if (segments.length) {
    const codesIdx = segments.indexOf('codes');
    if (codesIdx !== -1 && segments[codesIdx + 1]) {
      // /api/codes/<code>[/copy] 形态：取 codes 段的下一段
      fromPath = segments[codesIdx + 1];
    } else if (rawPath.includes('/.netlify/functions/')) {
      // 直接函数路径：函数名之后的额外段才可能是码，函数名本身不是
      const fnNames = ['code', 'code-copy', 'codes'];
      let last = segments[segments.length - 1];
      if (String(last).toLowerCase() === 'copy' && segments.length >= 2) last = segments[segments.length - 2];
      if (last && !fnNames.includes(String(last).toLowerCase())) fromPath = last;
    } else {
      // 其他形态：取末段（先剥掉 /copy 后缀）
      let last = segments[segments.length - 1];
      if (String(last).toLowerCase() === 'copy' && segments.length >= 2) last = segments[segments.length - 2];
      if (last && String(last).toLowerCase() !== 'codes') fromPath = last;
    }
  }
  const code = String(fromPath || qs.code || '').trim().toUpperCase();
  return code === 'CODES' ? '' : code;
}

// 包一层统一处理：方法校验、配置校验、异常转 500（与 Vercel 版 wrap 行为一致）
function wrap(allowedMethods, fn) {
  return async (event) => {
    if (!allowedMethods.includes(event.httpMethod)) {
      return json(405, { ok: false, error: '方法不允许。' }, { Allow: allowedMethods.join(', ') });
    }
    const cfgErr = configError();
    if (cfgErr) return json(500, { ok: false, error: cfgErr });
    try {
      return await fn(event);
    } catch (err) {
      console.error('处理请求失败：', err);
      return json(500, { ok: false, error: `服务器内部错误：${err.message}` });
    }
  };
}

module.exports = {
  DAY_MS: lib.DAY_MS,
  PAGE_SIZE: lib.PAGE_SIZE,
  loadCodes: lib.loadCodes,
  saveCodes: lib.saveCodes,
  loadViews: lib.loadViews,
  recordView: lib.recordView,
  buildStats: lib.buildStats,
  hourlyShuffle: lib.hourlyShuffle,
  isActive: lib.isActive,
  json,
  parseJsonBody,
  extractCode,
  wrap,
};
