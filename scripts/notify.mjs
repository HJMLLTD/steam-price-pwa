// Scheduled Steam price alert script using ntfy (JSON API).
// Reads all user-specific settings from environment variables / GitHub Secrets.

import {
  extractHistEntry,
  FALLBACK_FX,
  fetchAugmentedSteamPrices,
  REGION_MAP,
  UA_HEADER,
} from '../api/_regions.js';

const STEAM_ID = (process.env.STEAM_ID || '').trim();
const EXTRA_APPIDS = (process.env.EXTRA_APPIDS || '').trim();
const NTFY_TOPIC = (process.env.NTFY_TOPIC || '').trim();
const NTFY_SERVER = (process.env.NTFY_SERVER || 'https://ntfy.sh').trim().replace(/\/+$/, '');
const ALERT_LEVEL = (process.env.ALERT_LEVEL || 'low').trim().toLowerCase(); // 'new_low' | 'low' | 'discount'
const APP_URL = (process.env.APP_URL || '').trim();
const SEND_EMPTY = String(process.env.SEND_EMPTY || '').toLowerCase() === 'true';

const REGIONS = (process.env.REGIONS || 'CN,UA,IN,ID,RU,AR,TR')
  .split(/[,\s]+/)
  .map(s => s.trim().toUpperCase())
  .filter(cc => REGION_MAP.has(cc));
if (!REGIONS.length) REGIONS.push('CN', 'UA', 'IN', 'ID', 'RU', 'AR', 'TR');

async function fetchFx() {
  try {
    const r = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(12000) });
    const j = await r.json();
    if (j?.rates?.CNY) return { ...FALLBACK_FX, ...j.rates };
  } catch (e) {
    console.warn('FX fetch failed, using fallback:', e.message);
  }
  return { ...FALLBACK_FX };
}

async function fetchWishlist(steamid) {
  const url = `https://api.steampowered.com/IWishlistService/GetWishlist/v1/?steamid=${encodeURIComponent(steamid)}&_t=${Date.now()}`;
  const r = await fetch(url, { headers: { 'User-Agent': UA_HEADER }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`Wishlist HTTP ${r.status}`);
  const j = await r.json();
  return (j?.response?.items || []).map(i => Number(i.appid)).filter(n => n > 0);
}

async function fetchBrowse(appids, cc, lang = 'schinese') {
  const map = new Map();
  for (let i = 0; i < appids.length; i += 60) {
    const chunk = appids.slice(i, i + 60);
    const input = JSON.stringify({
      ids: chunk.map(appid => ({ appid })),
      context: { language: lang, country_code: cc },
      data_request: {},
    });
    const url = 'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=' + encodeURIComponent(input);
    const r = await fetch(url, { headers: { 'User-Agent': UA_HEADER }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) {
      console.warn(`Steam Browse HTTP ${r.status} (${cc})`);
      continue;
    }
    const j = await r.json();
    for (const it of (j?.response?.store_items || [])) {
      map.set(Number(it.appid), it);
    }
  }
  return map;
}

async function fetchAllHist(appids, cc = 'CN') {
  const map = new Map();
  for (let i = 0; i < appids.length; i += 80) {
    const chunk = appids.slice(i, i + 80);
    try {
      const part = await fetchAugmentedSteamPrices(chunk, cc);
      for (const [k, v] of part.entries()) map.set(k, v);
    } catch (e) {
      console.warn('Hist batch failed:', e.message);
    }
  }
  return map;
}

function toCny(amount, curr, fx) {
  if (amount == null) return null;
  if (curr === 'CNY') return amount;
  if (curr === 'USD') return amount * fx.CNY;
  const r = fx[curr];
  return r ? (amount / r) * fx.CNY : null;
}

function fmtCny(v) {
  if (v == null) return '—';
  return `¥${v >= 1000 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, '')}`;
}

function fmtExpiry(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}/${d.getDate()}`;
}

async function sendNtfy({ title, message, priority = 3, tags = ['video_game'] }) {
  const payload = {
    topic: NTFY_TOPIC,
    title,
    message,
    priority,
    tags,
    markdown: true,
  };
  if (APP_URL) {
    payload.click = APP_URL;
    payload.actions = [
      { action: 'view', label: '打开比价网页', url: APP_URL, clear: true },
    ];
  }
  const r = await fetch(`${NTFY_SERVER}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    throw new Error(`ntfy HTTP ${r.status}: ${txt}`);
  }
  console.log('ntfy notification sent successfully.');
}

async function main() {
  if (!NTFY_TOPIC) {
    console.error('Missing NTFY_TOPIC secret. Please configure it in GitHub Secrets.');
    process.exit(1);
  }

  const idSet = new Set();
  if (STEAM_ID && /^\d{10,20}$/.test(STEAM_ID)) {
    const wl = await fetchWishlist(STEAM_ID);
    console.log(`Wishlist loaded: ${wl.length} games.`);
    wl.forEach(id => idSet.add(id));
  }
  if (EXTRA_APPIDS) {
    EXTRA_APPIDS.split(/[,\s]+/)
      .map(Number)
      .filter(n => Number.isFinite(n) && n > 0)
      .forEach(id => idSet.add(id));
  }
  const appids = [...idSet];
  console.log(`Total games to check: ${appids.length}`);
  if (!appids.length) {
    if (SEND_EMPTY) {
      await sendNtfy({
        title: 'Steam 提醒测试',
        message: '配置已连通，但未获取到愿望单或额外游戏 ID。请检查 `STEAM_ID`（需公开愿望单）或 `EXTRA_APPIDS`。',
        priority: 2,
      });
    }
    return;
  }

  const fx = await fetchFx();
  const regionMaps = new Map();
  const [histMap, ...browseResults] = await Promise.all([
    fetchAllHist(appids, 'CN'),
    ...REGIONS.map(cc => fetchBrowse(appids, cc, cc === 'US' ? 'english' : 'schinese')),
  ]);
  REGIONS.forEach((cc, i) => regionMaps.set(cc, browseResults[i]));

  const zhMap = regionMaps.get('CN') || browseResults[0] || new Map();
  const nowMs = Date.now();
  const matches = [];

  for (const appid of appids) {
    const name = zhMap.get(appid)?.name || `App ${appid}`;
    let maxCut = 0;
    let cnCny = null;
    let cheapCC = null;
    let cheapCny = Infinity;

    for (const cc of REGIONS) {
      const opt = regionMaps.get(cc)?.get(appid)?.best_purchase_option;
      if (!opt || opt.final_price_in_cents == null) continue;
      const final = Number(opt.final_price_in_cents) / 100;
      const disc = Number(opt.discount_pct || 0);
      if (disc > maxCut) maxCut = disc;
      const curr = REGION_MAP.get(cc)?.curr || 'USD';
      const cny = toCny(final, curr, fx);
      if (cc === 'CN') cnCny = cny;
      if (final > 0 && cny != null && cny < cheapCny) {
        cheapCny = cny;
        cheapCC = cc;
      }
    }

    if (maxCut <= 0) continue;

    const h = extractHistEntry(histMap.get(appid));
    const lowCut = h?.lowCut ?? null;
    let level = 'disc';
    let label = '折扣中';
    if (lowCut != null) {
      if (maxCut > lowCut) {
        level = 'new_low';
        label = '新史低';
      } else if (maxCut === lowCut) {
        const lowMs = h.lowDate ? Date.parse(h.lowDate) : 0;
        const isRecent = lowMs > 0 && (nowMs - lowMs) <= 21 * 86400 * 1000;
        if (h.curFlag === 'N' || (h.curTs && h.lowDate === h.curTs && isRecent)) {
          level = 'new_low';
          label = '新史低';
        } else {
          level = 'match_low';
          label = '平史低';
        }
      }
    }

    const keep =
      (ALERT_LEVEL === 'new_low' && level === 'new_low') ||
      (ALERT_LEVEL === 'low' && (level === 'new_low' || level === 'match_low')) ||
      (ALERT_LEVEL === 'discount');

    if (keep) {
      matches.push({
        appid,
        name,
        cut: maxCut,
        level,
        label,
        cnCny,
        cheapCC,
        cheapCny: Number.isFinite(cheapCny) ? cheapCny : null,
        expiry: fmtExpiry(h?.expiry),
      });
    }
  }

  const rank = { new_low: 3, match_low: 2, disc: 1 };
  matches.sort((a, b) => (rank[b.level] - rank[a.level]) || (b.cut - a.cut));

  const newCnt = matches.filter(m => m.level === 'new_low').length;
  const matchCnt = matches.filter(m => m.level === 'match_low').length;
  console.log(`Matched (${ALERT_LEVEL}): ${matches.length} (new_low=${newCnt}, match_low=${matchCnt})`);

  if (!matches.length) {
    if (SEND_EMPTY) {
      await sendNtfy({
        title: 'Steam 提醒测试：今日无史低',
        message: `已检查 ${appids.length} 款游戏，当前没有符合条件（\`${ALERT_LEVEL}\`）的折扣。`,
        priority: 2,
      });
    }
    return;
  }

  const LIMIT = 15;
  const lines = matches.slice(0, LIMIT).map(m => {
    const icon = m.level === 'new_low' ? '🔥' : (m.level === 'match_low' ? '🎯' : '🏷️');
    const rm = m.cheapCC ? REGION_MAP.get(m.cheapCC) : null;
    const cheapStr = rm && m.cheapCny != null ? `${rm.flag}${rm.short} ${fmtCny(m.cheapCny)}` : '';
    const cnStr = m.cnCny != null ? `国区 ${fmtCny(m.cnCny)}` : '';
    const pricePart = [cnStr, cheapStr && m.cheapCC !== 'CN' ? `最低 ${cheapStr}` : ''].filter(Boolean).join(' · ') || cheapStr;
    const expPart = m.expiry ? `（${m.expiry}止）` : '';
    return `${icon} **${m.name}** -${m.cut}% ${m.label}\n   ${pricePart}${expPart}`;
  });
  if (matches.length > LIMIT) {
    lines.push(`\n……另有 **${matches.length - LIMIT}** 款，请点开网页查看全部。`);
  }

  const titleParts = [];
  if (newCnt) titleParts.push(`${newCnt} 款新史低`);
  if (matchCnt) titleParts.push(`${matchCnt} 款平史低`);
  if (!titleParts.length) titleParts.push(`${matches.length} 款折扣中`);

  await sendNtfy({
    title: `Steam 折扣提醒：${titleParts.join(' · ')}`,
    message: lines.join('\n'),
    priority: newCnt > 0 ? 4 : 3,
    tags: newCnt > 0 ? ['fire', 'video_game'] : ['video_game'],
  });
}

main().catch(err => {
  console.error('Notify script failed:', err);
  process.exit(1);
});
