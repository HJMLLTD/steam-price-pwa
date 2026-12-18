import { sendJson } from './_regions.js';

function compactHistory(rawList) {
  if (!Array.isArray(rawList) || !rawList.length) return { currency: null, points: [] };
  const parsed = [];
  let currency = null;
  for (const it of rawList) {
    const deal = it?.deal;
    const ts = Date.parse(it?.timestamp || deal?.timestamp || '');
    if (!Number.isFinite(ts) || !deal) continue;
    const price = deal.price?.amount != null ? Number(deal.price.amount) : null;
    const regular = deal.regular?.amount != null ? Number(deal.regular.amount) : price;
    const cut = deal.cut != null ? Number(deal.cut) : 0;
    if (price == null) continue;
    if (!currency && deal.price?.currency) currency = deal.price.currency;
    parsed.push([ts, +price.toFixed(2), +(regular ?? price).toFixed(2), cut]);
  }
  parsed.sort((a, b) => a[0] - b[0]);

  // Deduplicate consecutive identical (price, regular, cut) entries
  const points = [];
  for (const p of parsed) {
    const prev = points[points.length - 1];
    if (prev && prev[1] === p[1] && prev[2] === p[2] && prev[3] === p[3]) continue;
    points.push(p);
  }
  return { currency, points };
}

async function fetchItadHistory(uuid, cc, key) {
  const url = `https://api.isthereanydeal.com/games/history/v2?key=${encodeURIComponent(key)}&id=${encodeURIComponent(uuid)}&country=${encodeURIComponent(cc)}&shops=61&since=2010-01-01T00:00:00Z`;
  const r = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
  });
  if (r.status === 401 || r.status === 403) return { authError: true, status: r.status };
  if (r.status === 429) return { rateLimited: true, status: 429 };
  if (!r.ok) return { error: `ITAD History HTTP ${r.status}`, status: r.status };
  const j = await r.json();
  return { data: Array.isArray(j) ? j : [] };
}

// Countries where ITAD is known to lack independent local-currency Steam histories;
// query CN/US directly to avoid wasting an extra empty request against the 100/5min quota.
const ITAD_FALLBACK_ONLY = new Set(['UA', 'RU', 'AR', 'TR', 'HK', 'PK', 'UZ']);

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
  const appid = Number(req.query?.appid);
  const rawCC = String(req.query?.cc || 'CN').trim().toUpperCase().slice(0, 2) || 'CN';
  const cc = ITAD_FALLBACK_ONLY.has(rawCC) ? 'US' : rawCC;
  if (!Number.isFinite(appid) || appid <= 0) return sendJson(res, 400, { error: '无效的 appid' });

  const key = String(req.headers?.['x-itad-key'] || process.env.ITAD_API_KEY || '').trim();
  if (!key) return sendJson(res, 200, { needKey: true, found: false, points: [] });

  try {
    // Step 1: Reuse cached ITAD UUID when provided (saves 1 request = 50% of quota)
    let uuid = String(req.query?.uuid || '').trim();
    if (!uuid || uuid.length < 10) {
      const lr = await fetch(
        `https://api.isthereanydeal.com/games/lookup/v1?key=${encodeURIComponent(key)}&appid=${appid}`,
        { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) }
      );
      if (lr.status === 401 || lr.status === 403) {
        return sendJson(res, 200, { authError: true, error: 'ITAD API Key 无效或已失效' });
      }
      if (lr.status === 429) return sendJson(res, 200, { rateLimited: true, status: 429 });
      if (!lr.ok) return sendJson(res, 200, { found: false, error: `ITAD Lookup HTTP ${lr.status}` });

      const lj = await lr.json();
      uuid = lj?.found && lj?.game?.id ? lj.game.id : '';
      if (!uuid) return sendJson(res, 200, { found: false, points: [] });
    }

    // Step 2: Fetch Steam (shop 61) price history for requested country; fallback to US if empty
    let usedCC = cc;
    let hr = await fetchItadHistory(uuid, cc, key);
    if (hr.authError || hr.rateLimited || hr.error) {
      return sendJson(res, 200, { ...hr, uuid });
    }
    if ((!hr.data || !hr.data.length) && cc !== 'US') {
      const hrUs = await fetchItadHistory(uuid, 'US', key);
      if (!hrUs.authError && !hrUs.rateLimited && !hrUs.error && hrUs.data?.length) {
        hr = hrUs;
        usedCC = 'US';
      }
    }

    const { currency, points } = compactHistory(hr.data);
    return sendJson(res, 200, {
      found: points.length > 0,
      appid,
      uuid,
      country: usedCC,
      currency,
      points, // [[tsMs, price, regular, cut], ...]
      fetchedAt: Date.now(),
    });
  } catch (e) {
    return sendJson(res, 200, { found: false, error: e.message });
  }
}
