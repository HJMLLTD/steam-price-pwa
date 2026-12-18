import {
  extractHistEntry,
  fetchAugmentedSteamPrices,
  REGION_MAP,
  sendJson,
  readBody,
  UA_HEADER,
} from './_regions.js';

async function fetchBrowse(appids, cc, lang = 'schinese', includeMeta = false) {
  const input = JSON.stringify({
    ids: appids.map(appid => ({ appid })),
    context: { language: lang, country_code: cc },
    data_request: {
      include_basic_info: includeMeta || cc === 'US',
      include_release: includeMeta || cc === 'US',
      include_assets: includeMeta || cc === 'US',
    },
  });
  const url = 'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=' + encodeURIComponent(input);
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(url, {
        headers: { 'User-Agent': UA_HEADER },
        signal: AbortSignal.timeout(15000),
      });
      if (!r.ok) throw new Error(`Steam Browse HTTP ${r.status} (${cc})`);
      const j = await r.json();
      const map = new Map();
      for (const it of (j?.response?.store_items || [])) {
        map.set(Number(it.appid), it);
      }
      return map;
    } catch (e) {
      lastErr = e;
      if (attempt === 0) await new Promise(res => setTimeout(res, 350));
    }
  }
  throw lastErr;
}

function parsePrice(item, cc) {
  const opt = item?.best_purchase_option;
  if (!opt || opt.final_price_in_cents == null) return null;
  const final = Number(opt.final_price_in_cents) / 100;
  const orig = opt.original_price_in_cents != null
    ? Number(opt.original_price_in_cents) / 100
    : final;
  const disc = Number(opt.discount_pct || 0);
  const meta = REGION_MAP.get(cc);
  return {
    final: +final.toFixed(2),
    orig: +orig.toFixed(2),
    disc,
    curr: meta?.curr || 'USD',
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
  try {
    const body = await readBody(req);
    const rawIds = Array.isArray(body.appids) ? body.appids : [];
    const appids = [...new Set(rawIds.map(Number).filter(n => Number.isFinite(n) && n > 0))].slice(0, 60);
    if (!appids.length) return sendJson(res, 200, { items: {}, fetchedAt: new Date().toISOString() });

    const primary = String(body.primaryRegion || 'CN').toUpperCase();
    const rawRegions = Array.isArray(body.regions) && body.regions.length ? body.regions : ['CN', 'UA', 'IN', 'ID', 'PK', 'UZ', 'ZA'];
    const regionSet = new Set(rawRegions.map(c => String(c).toUpperCase()).filter(c => REGION_MAP.has(c)));
    regionSet.add(REGION_MAP.has(primary) ? primary : 'CN');
    const regions = [...regionSet];

    const hasUS = regions.includes('US');
    const metaCC = regions.includes('CN') ? 'CN' : primary;
    const primaryMeta = REGION_MAP.get(primary);
    const needUsHistRef = primary !== 'US' && primaryMeta?.curr === 'USD';

    const tasks = {};
    for (const cc of regions) {
      const lang = cc === 'US' ? 'english' : 'schinese';
      tasks[`r_${cc}`] = fetchBrowse(appids, cc, lang, cc === metaCC).catch(err => ({ __error: err.message }));
    }
    if (!hasUS) {
      tasks.r_US_en = fetchBrowse(appids, 'US', 'english', false).catch(() => new Map());
    }
    if (metaCC !== 'CN') {
      tasks.r_CN_zh = fetchBrowse(appids, 'CN', 'schinese', true).catch(() => new Map());
    }
    tasks.histPrimary = fetchAugmentedSteamPrices(appids, primary).catch(() => new Map());
    if (primary !== 'CN') {
      tasks.histCN = fetchAugmentedSteamPrices(appids, 'CN').catch(() => new Map());
    }
    if (needUsHistRef) {
      tasks.histUS = fetchAugmentedSteamPrices(appids, 'US').catch(() => new Map());
    }

    const keys = Object.keys(tasks);
    const settled = await Promise.all(keys.map(k => tasks[k]));
    const results = Object.fromEntries(keys.map((k, i) => [k, settled[i]]));

    const warnings = [];
    for (const cc of regions) {
      if (results[`r_${cc}`]?.__error) {
        warnings.push(`${cc}: ${results[`r_${cc}`].__error}`);
        results[`r_${cc}`] = new Map();
      }
    }

    const zhMap = results.r_CN_zh || results[`r_${metaCC}`] || new Map();
    const enMap = hasUS ? (results.r_US || new Map()) : (results.r_US_en || new Map());
    const histPrimary = results.histPrimary instanceof Map ? results.histPrimary : new Map();
    const histCN = results.histCN instanceof Map ? results.histCN : histPrimary;
    const histUS = results.histUS instanceof Map ? results.histUS : new Map();

    const items = {};
    for (const appid of appids) {
      const zhIt = zhMap.get(appid) || results[`r_${primary}`]?.get(appid) || {};
      const enIt = enMap.get(appid) || {};
      const zh = zhIt.name || enIt.name || `App ${appid}`;
      const en = enIt.name && enIt.name !== zh ? enIt.name : '';
      const basicInfo = zhIt.basic_info || results[`r_${primary}`]?.get(appid)?.basic_info || enIt.basic_info;
      const dev = (basicInfo?.developers || []).map(d => d.name).filter(Boolean).slice(0, 2).join(' / ') || '';
      const pub = (basicInfo?.publishers || []).map(p => p.name).filter(Boolean).slice(0, 2).join(' / ') || '';
      const isFree = !!(zhIt.is_free ?? enIt.is_free);
      const isComingSoon = !!(zhIt.release?.is_coming_soon ?? enIt.release?.is_coming_soon);

      // Build official Steam CDN image URLs from IStoreBrowseService assets when present
      const assets = zhIt.assets || results[`r_${primary}`]?.get(appid)?.assets || enIt.assets;
      let img = null;
      let headerImg = null;
      if (assets?.asset_url_format) {
        const base = 'https://shared.fastly.steamstatic.com/store_item_assets/' + assets.asset_url_format;
        const smallFile = assets.small_capsule || assets.capsule_231x87 || assets.main_capsule || assets.header;
        const headFile = assets.header || assets.main_capsule || assets.small_capsule;
        if (smallFile) img = base.replace('${FILENAME}', smallFile);
        if (headFile) headerImg = base.replace('${FILENAME}', headFile);
      }

      const prices = {};
      for (const cc of regions) {
        prices[cc] = parsePrice(results[`r_${cc}`]?.get(appid), cc);
      }
      if (!hasUS) {
        const usP = parsePrice(enIt, 'US');
        if (usP) prices._US_REF = usP;
      }

      const hp = extractHistEntry(histPrimary.get(appid));
      const hc = extractHistEntry(histCN.get(appid));
      const hu = extractHistEntry(histUS.get(appid));

      const lowCut = Math.max(
        hp?.lowCut ?? -1,
        hc?.lowCut ?? -1,
        hu?.lowCut ?? -1,
      );

      const histByRegion = {};
      if (hp) histByRegion[primary] = hp;
      if (hc && primary !== 'CN') histByRegion.CN = hc;
      if (hu) histByRegion.US = hu;

      items[appid] = {
        appid,
        zh,
        en,
        dev,
        pub,
        img,
        headerImg,
        isFree,
        isComingSoon,
        prices,
        lowCut: lowCut >= 0 ? lowCut : null,
        lowDate: hp?.lowDate || hc?.lowDate || null,
        curFlag: hp?.curFlag || hc?.curFlag || null,
        curTs: hp?.curTs || hc?.curTs || null,
        expiry: hp?.expiry || hc?.expiry || null,
        histByRegion,
      };
    }

    return sendJson(res, 200, {
      primaryRegion: primary,
      regions,
      items,
      warnings,
      fetchedAt: new Date().toISOString(),
    });
  } catch (e) {
    return sendJson(res, 500, { error: `获取价格失败：${e.message}` });
  }
}
