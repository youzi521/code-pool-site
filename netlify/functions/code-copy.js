// 兑换码共享池 · Netlify Function
// POST /api/codes/:code/copy → 复制计数 +1
// netlify.toml 的 redirect 把 :code 以 ?code= 形式传进来。
const { loadCodes, saveCodes, isActive, json, wrap } = require('./_shared');

exports.handler = wrap(['POST'], async (event) => {
  const now = Date.now();
  const code = String((event.queryStringParameters && event.queryStringParameters.code) || '').toUpperCase();
  const codes = await loadCodes();
  const rec = codes.find((r) => r.code === code);
  if (!rec || !isActive(rec, now)) {
    return json(404, { ok: false, error: '未找到在池中的码。' });
  }
  rec.copies += 1;
  await saveCodes(codes);
  return json(200, { ok: true, copies: rec.copies });
});
