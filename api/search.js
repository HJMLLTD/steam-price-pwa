import { sendJson, UA_HEADER } from './_regions.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
  const q = String(req.query?.q || '').trim();
  const cc = String(req.query?.cc || 'CN').trim().toUpperCase().slice(0, 2) || 'CN';
  if (!q) return sendJson(res, 200, { query: '', items: [] });

  try {
    const urlZh = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(q)}&l=schinese&cc=${encodeURIComponent(cc)}`;
    const urlEn = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(q)}&l=english&cc=US`;

    const [rz, re] = await Promise.all([
      fetch(urlZh, { headers: { 'User-Agent': UA_HEADER }, signal: AbortSignal.timeout(12000) }),
      fetch(urlEn, { headers: { 'User-Agent': UA_HEADER }, signal: AbortSignal.timeout(12000) }).catch(() => null),
    ]);

    if (!rz.ok) throw new Error(`Steam Search HTTP ${rz.status}`);
    const jz = await rz.json();
    const enMap = new Map();
    if (re && re.ok) {
      try {
        const je = await re.json();
        for (const it of (je?.items || [])) {
          enMap.set(Number(it.id), it.name);
        }
      } catch {}
    }

    const items = (jz?.items || [])
      .filter(it => it.type === 'app')
      .slice(0, 20)
      .map(it => {
        const appid = Number(it.id);
        const zh = it.name || '';
        const enRaw = enMap.get(appid) || '';
        const en = enRaw && enRaw !== zh ? enRaw : '';
        const price = it.price
          ? {
              currency: it.price.currency,
              initial: Number(it.price.initial || 0) / 100,
              final: Number(it.price.final || 0) / 100,
              discount: it.price.initial > 0
                ? Math.round((1 - it.price.final / it.price.initial) * 100)
                : 0,
            }
          : null;
        return {
          appid,
          zh,
          en,
          tinyImage: it.tiny_image || `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/capsule_231x87.jpg`,
          price,
        };
      });

    return sendJson(res, 200, { query: q, cc, items }, 120);
  } catch (e) {
    return sendJson(res, 502, { error: `搜索失败：${e.message}` });
  }
}
