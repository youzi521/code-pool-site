// 兑换码共享池 · Netlify Function
// GET /api/stats?key=口令 → 站长浏览量统计。口令与环境变量 ADMIN_KEY 比对：
// 未配置 ADMIN_KEY → 500 说明原因；口令不对 → 403；口令对 → 返回统计。
// 经 netlify.toml 的 redirects 以 /api/stats 原路径对外（?key= 由 Netlify 透传到函数）。
const { loadViews, loadCodes, buildStats, isActive, json, wrap } = require('./_shared');

exports.handler = wrap(['GET'], async (event) => {
  const adminKey = process.env.ADMIN_KEY || '';
  if (!adminKey) {
    return json(500, { ok: false, error: '站长口令未配置：请在 Netlify 项目 Site settings → Environment variables 中设置 ADMIN_KEY 后重新部署。' });
  }
  const key = String((event.queryStringParameters && event.queryStringParameters.key) || '');
  if (key !== adminKey) {
    return json(403, { ok: false, error: '口令不对。' });
  }
  const views = await loadViews();
  const now = Date.now();
  const poolCount = (await loadCodes()).filter((r) => isActive(r, now)).length;
  return json(200, buildStats(views, poolCount));
});
