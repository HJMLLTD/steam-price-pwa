import {
  extractHistEntry,
  fetchAugmentedSteamPrices,
  REGION_MAP,
  readBody,
  sendJson,
} from './_regions.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' });
  try {
    const body = await readBody(req);
    const appid = Number(body.appid);
    if (!Number.isFinite(appid) || appid <= 0) {
      return sendJson(res, 400, { error: '无效的 appid' });
    }
    const rawRegions = Array.isArray(body.regions) ? body.regions : [];
    const regionSet = new Set(rawRegions.map(c => String(c).toUpperCase()).filter(c => REGION_MAP.has(c)));
    const regions = [...regionSet].slice(0, 20);
    if (!regions.length) return sendJson(res, 200, { appid, histByRegion: {} });

    const needUsRef = !regions.includes('US') && regions.some(cc => REGION_MAP.get(cc)?.curr === 'USD');
    const fetchList = needUsRef ? [...regions, 'US'] : regions;

    const settled = await Promise.all(
      fetchList.map(cc =>
        fetchAugmentedSteamPrices([appid], cc)
          .then(map => [cc, extractHistEntry(map.get(appid))])
          .catch(() => [cc, null])
      )
    );

    const histByRegion = {};
    for (const [cc, entry] of settled) {
      if (entry) histByRegion[cc] = entry;
    }

    return sendJson(res, 200, {
      appid,
      histByRegion,
      fetchedAt: new Date().toISOString(),
    }, 600);
  } catch (e) {
    return sendJson(res, 500, { error: `获取史低失败：${e.message}` });
  }
}
