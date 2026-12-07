// 兑换码共享池 · Netlify Function
// GET /api/codes/:code → 查询单个码的状态、复制次数、下架时间
// 码从 event.path 解析（见 _shared.extractCode）：redirect 的 :code 占位符不会替换进
// 目标 URL 的查询字符串，故不再依赖 ?code= 传参，仅保留为兜底。
const { DAY_MS, loadCodes, isActive, json, wrap, extractCode } = require('./_shared');

exports.handler = wrap(['GET'], async (event) => {
  const now = Date.now();
  const code = extractCode(event);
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
