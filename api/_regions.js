// Shared region metadata, fallback FX rates, and helper utilities.

export const REGION_CATALOG = [
  // 默认 7 区
  { key: 'cn', cc: 'CN', name: '中国区', short: '国区', flag: '🇨🇳', curr: 'CNY', symbol: '¥' },
  { key: 'ua', cc: 'UA', name: '乌克兰区', short: '乌区', flag: '🇺🇦', curr: 'UAH', symbol: '₴' },
  { key: 'in', cc: 'IN', name: '印度区', short: '印区', flag: '🇮🇳', curr: 'INR', symbol: '₹' },
  { key: 'id', cc: 'ID', name: '印尼区', short: '印尼', flag: '🇮🇩', curr: 'IDR', symbol: 'Rp' },
  { key: 'ru', cc: 'RU', name: '俄罗斯区', short: '俄区', flag: '🇷🇺', curr: 'RUB', symbol: '₽' },
  { key: 'ar', cc: 'AR', name: '阿根廷区', short: '阿区', flag: '🇦🇷', curr: 'USD', symbol: '$' },
  { key: 'tr', cc: 'TR', name: '土耳其区', short: '土区', flag: '🇹🇷', curr: 'USD', symbol: '$' },
  // 港台
  { key: 'hk', cc: 'HK', name: '香港区', short: '港区', flag: '🇭🇰', curr: 'HKD', symbol: 'HK$' },
  { key: 'tw', cc: 'TW', name: '台湾区', short: '台区', flag: '🇹🇼', curr: 'TWD', symbol: 'NT$' },
  // 第一梯队低价区
  { key: 'pk', cc: 'PK', name: '巴基斯坦', short: '巴基', flag: '🇵🇰', curr: 'USD', symbol: '$' },
  { key: 'uz', cc: 'UZ', name: '乌兹别克', short: '乌兹', flag: '🇺🇿', curr: 'USD', symbol: '$' },
  { key: 'za', cc: 'ZA', name: '南非区', short: '南非', flag: '🇿🇦', curr: 'ZAR', symbol: 'R' },
  { key: 'ph', cc: 'PH', name: '菲律宾区', short: '菲区', flag: '🇵🇭', curr: 'PHP', symbol: '₱' },
  { key: 'cl', cc: 'CL', name: '智利区', short: '智利', flag: '🇨🇱', curr: 'CLP', symbol: 'CLP$' },
  { key: 'co', cc: 'CO', name: '哥伦比亚', short: '哥区', flag: '🇨🇴', curr: 'COP', symbol: 'COL$' },
  // 第二梯队低价区
  { key: 'my', cc: 'MY', name: '马来西亚', short: '马区', flag: '🇲🇾', curr: 'MYR', symbol: 'RM' },
  { key: 'th', cc: 'TH', name: '泰国区', short: '泰区', flag: '🇹🇭', curr: 'THB', symbol: '฿' },
  { key: 'pe', cc: 'PE', name: '秘鲁区', short: '秘鲁', flag: '🇵🇪', curr: 'PEN', symbol: 'S/.' },
  { key: 'mx', cc: 'MX', name: '墨西哥区', short: '墨区', flag: '🇲🇽', curr: 'MXN', symbol: 'Mex$' },
  { key: 'cr', cc: 'CR', name: '哥斯达黎加', short: '哥斯', flag: '🇨🇷', curr: 'CRC', symbol: '₡' },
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
  ZAR: 18.2,
  PHP: 58.0,
  CLP: 960.0,
  COP: 4300.0,
  MYR: 4.45,
  THB: 34.5,
  PEN: 3.75,
  MXN: 20.2,
  CRC: 510.0,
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
