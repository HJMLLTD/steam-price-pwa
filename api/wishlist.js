import { sendJson, UA_HEADER } from './_regions.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
  const steamid = String(req.query?.steamid || '').trim();
  if (!/^\d{10,20}$/.test(steamid)) {
    return sendJson(res, 400, { error: '无效的 SteamID，请填写 17 位数字 ID。' });
  }
  try {
    const url = `https://api.steampowered.com/IWishlistService/GetWishlist/v1/?steamid=${encodeURIComponent(steamid)}&_t=${Date.now()}`;
    const r = await fetch(url, {
      headers: { 'User-Agent': UA_HEADER },
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error(`Steam Wishlist HTTP ${r.status}`);
    const j = await r.json();
    const rawItems = j?.response?.items || [];
    const items = rawItems
      .map(it => ({
        appid: Number(it.appid),
        priority: Number(it.priority || 0),
        added: Number(it.date_added || 0),
      }))
      .filter(it => Number.isFinite(it.appid) && it.appid > 0);

    return sendJson(res, 200, {
      steamid,
      count: items.length,
      appids: items.map(i => i.appid),
      items,
      fetchedAt: new Date().toISOString(),
    });
  } catch (e) {
    return sendJson(res, 502, { error: `拉取愿望单失败：${e.message}` });
  }
}
