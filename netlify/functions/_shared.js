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
  hourlyShuffle: lib.hourlyShuffle,
  isActive: lib.isActive,
  json,
  parseJsonBody,
  wrap,
};
