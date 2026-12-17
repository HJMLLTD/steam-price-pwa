import { sendJson } from './_regions.js';

const BGM_UA = 'SteamPricePWA/1.0 (https://github.com/steam-price-pwa)';

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/™|®|©/g, '')
    .replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g, '')
    .trim();
}

function hasCjk(s) {
  return /[\u4e00-\u9fff]/.test(String(s || ''));
}

function hasKana(s) {
  return /[\u3040-\u30ff]/.test(String(s || ''));
}

function extractAliases(infobox) {
  const out = [];
  if (!Array.isArray(infobox)) return out;
  for (const item of infobox) {
    if (!item || !item.key) continue;
    const k = String(item.key);
    if (!/别名|alias|英文名|英文|中文名/i.test(k)) continue;
    if (typeof item.value === 'string') {
      out.push(item.value);
    } else if (Array.isArray(item.value)) {
      for (const v of item.value) {
        if (v && typeof v.v === 'string') out.push(v.v);
      }
    }
  }
  return out;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
  const q = String(req.query?.q || '').trim();
  if (!q || q.length < 2) return sendJson(res, 200, { found: false });

  const qNorm = norm(q);
  if (!qNorm) return sendJson(res, 200, { found: false });

  const userToken = String(req.headers?.['x-bgm-token'] || '').trim();
  const cacheSec = userToken ? 0 : 86400;
  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'User-Agent': BGM_UA,
  };
  if (userToken) headers.Authorization = `Bearer ${userToken}`;

  try {
    const r = await fetch('https://api.bgm.tv/v0/search/subjects?limit=15', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        keyword: q.replace(/[-–—]+/g, ' ').replace(/\s+/g, ' ').trim(),
        sort: 'match',
        filter: { type: [4] }, // 4 = Game
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) return sendJson(res, 200, { found: false, status: r.status });
    const j = await r.json();
    const list = Array.isArray(j?.data) ? j.data : [];

    // Pass 1: exact normalized title match (name or name_cn)
    for (const it of list) {
      if (!it || !hasCjk(it.name_cn)) continue;
      if (norm(it.name) === qNorm || norm(it.name_cn) === qNorm) {
        return sendJson(res, 200, {
          found: true,
          id: it.id,
          name: it.name,
          name_cn: it.name_cn.trim(),
        }, cacheSec);
      }
    }

    // Pass 2: for Japanese-titled entries returned by English alias, verify via subject infobox
    const topJp = list.slice(0, 3).find(it => it && hasCjk(it.name_cn) && (hasKana(it.name) || hasCjk(it.name)));
    if (topJp) {
      try {
        const dHeaders = { 'Accept': 'application/json', 'User-Agent': BGM_UA };
        if (userToken) dHeaders.Authorization = `Bearer ${userToken}`;
        const dr = await fetch(`https://api.bgm.tv/v0/subjects/${topJp.id}`, {
          headers: dHeaders,
          signal: AbortSignal.timeout(8000),
        });
        if (dr.ok) {
          const detail = await dr.json();
          const aliases = extractAliases(detail?.infobox);
          if (aliases.some(a => norm(a) === qNorm)) {
            return sendJson(res, 200, {
              found: true,
              id: topJp.id,
              name: topJp.name,
              name_cn: topJp.name_cn.trim(),
            }, cacheSec);
          }
        }
      } catch {}
    }

    return sendJson(res, 200, { found: false }, userToken ? 0 : 3600);
  } catch (e) {
    return sendJson(res, 200, { found: false, error: e.message });
  }
}
