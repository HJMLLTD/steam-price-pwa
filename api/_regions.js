// Shared region metadata, fallback FX rates, and helper utilities.

export const REGION_CATALOG = [
  { key: 'cn', cc: 'CN', name: '中国区', short: '国区', flag: '🇨🇳', curr: 'CNY', symbol: '¥' },
  { key: 'ua', cc: 'UA', name: '乌克兰区', short: '乌区', flag: '🇺🇦', curr: 'UAH', symbol: '₴' },
  { key: 'in', cc: 'IN', name: '印度区', short: '印区', flag: '🇮🇳', curr: 'INR', symbol: '₹' },
  { key: 'id', cc: 'ID', name: '印尼区', short: '印尼', flag: '🇮🇩', curr: 'IDR', symbol: 'Rp' },
  { key: 'ru', cc: 'RU', name: '俄罗斯区', short: '俄区', flag: '🇷🇺', curr: 'RUB', symbol: '₽' },
  { key: 'ar', cc: 'AR', name: '阿根廷区', short: '阿区', flag: '🇦🇷', curr: 'USD', symbol: '$' },
  { key: 'tr', cc: 'TR', name: '土耳其区', short: '土区', flag: '🇹🇷', curr: 'USD', symbol: '$' },
  { key: 'hk', cc: 'HK', name: '香港区', short: '港区', flag: '🇭🇰', curr: 'HKD', symbol: 'HK$' },
  { key: 'tw', cc: 'TW', name: '台湾区', short: '台区', flag: '🇹🇼', curr: 'TWD', symbol: 'NT$' },
  { key: 'jp', cc: 'JP', name: '日本区', short: '日区', flag: '🇯🇵', curr: 'JPY', symbol: '¥' },
  { key: 'us', cc: 'US', name: '美国区', short: '美区', flag: '🇺🇸', curr: 'USD', symbol: '$' },
  { key: 'gb', cc: 'GB', name: '英国区', short: '英区', flag: '🇬🇧', curr: 'GBP', symbol: '£' },
  { key: 'kz', cc: 'KZ', name: '哈萨克斯坦', short: '哈区', flag: '🇰🇿', curr: 'KZT', symbol: '₸' },
  { key: 'br', cc: 'BR', name: '巴西区', short: '巴区', flag: '🇧🇷', curr: 'BRL', symbol: 'R$' },
  { key: 'vn', cc: 'VN', name: '越南区', short: '越区', flag: '🇻🇳', curr: 'VND', symbol: '₫' },
  { key: 'kr', cc: 'KR', name: '韩国区', short: '韩区', flag: '🇰🇷', curr: 'KRW', symbol: '₩' },
  { key: 'sg', cc: 'SG', name: '新加坡区', short: '新区', flag: '🇸🇬', curr: 'SGD', symbol: 'S$' },
];

export const REGION_MAP = new Map(REGION_CATALOG.map(r => [r.cc, r]));
export const REGION_BY_KEY = new Map(REGION_CATALOG.map(r => [r.key, r]));

export const FALLBACK_FX = {
  USD: 1,
  CNY: 7.20,
  UAH: 42.0,
  INR: 85.0,
  IDR: 16200,
  RUB: 90.0,
  HKD: 7.78,
  TWD: 32.5,
  JPY: 152.0,
  GBP: 0.79,
  KZT: 500.0,
  BRL: 5.8,
  VND: 25400,
  KRW: 1400,
  SGD: 1.34,
};

export const UA_HEADER = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36';

export function sendJson(res, status, data, cacheSeconds = 0) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (cacheSeconds > 0) {
    res.setHeader('Cache-Control', `public, s-maxage=${cacheSeconds}, stale-while-revalidate=${cacheSeconds * 2}`);
  } else {
    res.setHeader('Cache-Control', 'no-store');
  }
  res.status(status).end(JSON.stringify(data));
}

export async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

export async function fetchAugmentedSteamPrices(appids, country = 'CN') {
  if (!appids.length) return new Map();
  const map = new Map();
  const cc = String(country || 'CN').toUpperCase();
  const r = await fetch('https://api.augmentedsteam.com/prices/v2', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': UA_HEADER,
    },
    body: JSON.stringify({
      country: cc,
      apps: appids,
      subs: [],
      bundles: [],
      voucher: false,
      shops: [61], // 61 = Steam
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) {
    throw new Error(`AugmentedSteam HTTP ${r.status} (${cc})`);
  }
  const j = await r.json();
  for (const [k, v] of Object.entries(j.prices || {})) {
    const id = Number(k.replace('app/', ''));
    if (Number.isFinite(id)) map.set(id, v);
  }
  return map;
}

export function extractHistEntry(info) {
  if (!info) return null;
  const low = info.lowest;
  const cur = info.current;
  return {
    lowAmount: low?.price?.amount != null ? Number(low.price.amount) : null,
    lowCurrency: low?.price?.currency || null,
    lowCut: low?.cut != null ? Number(low.cut) : null,
    lowDate: low?.timestamp ? String(low.timestamp).slice(0, 10) : null,
    curFlag: cur?.flag || null,
    curTs: cur?.timestamp ? String(cur.timestamp).slice(0, 10) : null,
    curCut: cur?.cut != null ? Number(cur.cut) : null,
    expiry: cur?.expiry || null,
  };
}
