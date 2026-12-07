// 兑换码共享池 · Vercel Serverless Function
// POST /api/codes/:code/copy → 复制计数 +1
const { loadCodes, saveCodes, isActive, wrap } = require('../../_lib');

module.exports = wrap(['POST'], async (req, res) => {
  const now = Date.now();
  const code = String((req.query && req.query.code) || '').toUpperCase();
  const codes = await loadCodes();
  const rec = codes.find((r) => r.code === code);
  if (!rec || !isActive(rec, now)) {
    return res.status(404).json({ ok: false, error: '未找到在池中的码。' });
  }
  rec.copies += 1;
  await saveCodes(codes);
  return res.status(200).json({ ok: true, copies: rec.copies });
});
