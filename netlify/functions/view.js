// 兑换码共享池 · Netlify Function
// POST /api/view → 记一次首页浏览（total 与当天各 +1），只回 { ok: true }，不返回任何统计数字。
// 首页加载时静默调用（sendBeacon / fetch keepalive），访客看不到任何计数。
// 经 netlify.toml 的 redirects 以 /api/view 原路径对外。
const { recordView, json, wrap } = require('./_shared');

exports.handler = wrap(['POST'], async () => {
  await recordView();
  return json(200, { ok: true });
});
