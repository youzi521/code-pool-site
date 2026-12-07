// 兑换码共享池 · Netlify Function
// POST /api/codes/:code/copy → 复制计数 +1
// 码从 event.path 解析（见 _shared.extractCode）：redirect 的 :code 占位符不会替换进
// 目标 URL 的查询字符串，故不再依赖 ?code= 传参，仅保留为兜底。
const { loadCodes, saveCodes, isActive, json, wrap, extractCode } = require('./_shared');

exports.handler = wrap(['POST'], async (event) => {
  const now = Date.now();
  const code = extractCode(event);
  const codes = await loadCodes();
  const rec = codes.find((r) => r.code === code);
  if (!rec || !isActive(rec, now)) {
    return json(404, { ok: false, error: '未找到在池中的码。' });
  }
  rec.copies += 1;
  await saveCodes(codes);
  return json(200, { ok: true, copies: rec.copies });
});
