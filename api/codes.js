// 兑换码共享池 · Vercel Serverless Function
// GET  /api/codes?page=N → 码池列表（仅未过期，按小时洗牌，每页 60 个）
// POST /api/codes { "code": "ABC123" } → 提交分享（6 位校验、转大写、在池中去重）
const { DAY_MS, PAGE_SIZE, loadCodes, saveCodes, hourlyShuffle, isActive, readJsonBody, wrap } = require('./_lib');

module.exports = wrap(['GET', 'POST'], async (req, res) => {
  const now = Date.now();

  if (req.method === 'GET') {
    const all = (await loadCodes()).filter((r) => isActive(r, now));
    const shuffled = hourlyShuffle(all);
    const total = shuffled.length;
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    let page = parseInt((req.query && req.query.page) || '1', 10);
    if (isNaN(page) || page < 1) page = 1;
    if (page > pages) page = pages;
    const items = shuffled
      .slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
      .map((r) => ({ code: r.code, copies: r.copies, expiresAt: r.createdAt + DAY_MS }));
    return res.status(200).json({ total, page, pages, pageSize: PAGE_SIZE, items });
  }

  // POST 提交分享
  const body = await readJsonBody(req);
  const raw = String(body.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(raw)) {
    return res.status(400).json({ ok: false, error: '格式不对：兑换码是 6 位字母或数字。' });
  }
  const codes = await loadCodes();
  const existing = codes.find((r) => r.code === raw);
  if (existing && isActive(existing, now)) {
    return res.status(409).json({ ok: false, error: '这个码已在池中，正在展示。' });
  }
  const rec = { code: raw, createdAt: now, copies: 0 };
  if (existing) codes.splice(codes.indexOf(existing), 1, rec); else codes.push(rec);
  await saveCodes(codes);
  return res.status(200).json({ ok: true, code: raw, expiresAt: now + DAY_MS });
});
