// 兑换码共享池 · Vercel Serverless Function
// GET /api/codes/:code → 查询单个码的状态、复制次数、下架时间
const { DAY_MS, loadCodes, isActive, wrap } = require('../_lib');

module.exports = wrap(['GET'], async (req, res) => {
  const now = Date.now();
  const code = String((req.query && req.query.code) || '').toUpperCase();
  const rec = (await loadCodes()).find((r) => r.code === code);
  if (!rec) return res.status(200).json({ found: false, status: '未找到', code });
  const active = isActive(rec, now);
  return res.status(200).json({
    found: true,
    code,
    status: active ? '在池中展示' : '已过期下架',
    copies: rec.copies,
    expiresAt: rec.createdAt + DAY_MS,
  });
});
