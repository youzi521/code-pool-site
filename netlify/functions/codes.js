// 兑换码共享池 · Netlify Function
// GET  /api/codes?page=N → 码池列表（仅未过期，按小时洗牌，每页 60 个）
// POST /api/codes { "code": "ABC123" } → 提交分享（6 位校验、转大写、在池中去重）
// 经 netlify.toml 的 redirects 以 /api/codes 原路径对外，前端零改动。
const { DAY_MS, PAGE_SIZE, loadCodes, saveCodes, hourlyShuffle, isActive, parseJsonBody, json, wrap } = require('./_shared');

exports.handler = wrap(['GET', 'POST'], async (event) => {
  const now = Date.now();

  if (event.httpMethod === 'GET') {
    const all = (await loadCodes()).filter((r) => isActive(r, now));
    const shuffled = hourlyShuffle(all);
    const total = shuffled.length;
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    let page = parseInt((event.queryStringParameters && event.queryStringParameters.page) || '1', 10);
    if (isNaN(page) || page < 1) page = 1;
    if (page > pages) page = pages;
    const items = shuffled
      .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
      .map((r) => ({ code: r.code, copies: r.copies, expiresAt: r.createdAt + DAY_MS }));
    return json(200, { total, page, pages, pageSize: PAGE_SIZE, items });
  }

  // POST 提交分享
  const body = parseJsonBody(event);
  const raw = String(body.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(raw)) {
    return json(400, { ok: false, error: '格式不对：兑换码是 6 位字母或数字。' });
  }
  const codes = await loadCodes();
  const existing = codes.find((r) => r.code === raw);
  if (existing && isActive(existing, now)) {
    return json(409, { ok: false, error: '这个码已在池中，正在展示。' });
  }
  const rec = { code: raw, createdAt: now, copies: 0 };
  if (existing) codes.splice(codes.indexOf(existing), 1, rec); else codes.push(rec);
  await saveCodes(codes);
  return json(200, { ok: true, code: raw, expiresAt: now + DAY_MS });
});
