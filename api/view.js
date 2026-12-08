// 兑换码共享池 · Vercel Serverless Function
// POST /api/view → 记一次首页浏览（total 与当天各 +1），只回 { ok: true }，不返回任何统计数字。
// 首页加载时静默调用（sendBeacon / fetch keepalive），访客看不到任何计数。
const { recordView, wrap } = require('./_lib');

module.exports = wrap(['POST'], async (req, res) => {
  await recordView();
  return res.status(200).json({ ok: true });
});
