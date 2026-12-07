// 兑换码共享池 · Netlify Function
// GET /api/codes/:code → 查询单个码的状态、复制次数、下架时间
// netlify.toml 的 redirect 把 :code 以 ?code= 形式传进来。
const { DAY_MS, loadCodes, isActive, json, wrap } = require('./_shared');

exports.handler = wrap(['GET'], async (event) => {
  const now = Date.now();
  const code = String((event.queryStringParameters && event.queryStringParameters.code) || '').toUpperCase();
  const rec = (await loadCodes()).find((r) => r.code === code);
  if (!rec) return json(200, { found: false, status: '未找到', code });
  const active = isActive(rec, now);
  return json(200, {
    found: true,
    code,
    status: active ? '在池中展示' : '已过期下架',
    copies: rec.copies,
    expiresAt: rec.createdAt + DAY_MS,
  });
});
