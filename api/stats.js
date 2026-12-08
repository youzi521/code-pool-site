// 兑换码共享池 · Vercel Serverless Function
// GET /api/stats?key=口令 → 站长浏览量统计。口令与环境变量 ADMIN_KEY 比对：
// 未配置 ADMIN_KEY → 500 说明原因；口令不对 → 403；口令对 → 返回统计。
const { loadViews, loadCodes, buildStats, isActive, wrap } = require('./_lib');

module.exports = wrap(['GET'], async (req, res) => {
  const adminKey = process.env.ADMIN_KEY || '';
  if (!adminKey) {
    return res.status(500).json({ ok: false, error: '站长口令未配置：请在部署平台的环境变量中设置 ADMIN_KEY 后重新部署。' });
  }
  const key = String((req.query && req.query.key) || '');
  if (key !== adminKey) {
    return res.status(403).json({ ok: false, error: '口令不对。' });
  }
  const views = await loadViews();
  const now = Date.now();
  const poolCount = (await loadCodes()).filter((r) => isActive(r, now)).length;
  return res.status(200).json(buildStats(views, poolCount));
});
