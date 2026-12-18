// Intercepts /api/* calls when running inside the Capacitor Android APK.
// In CapacitorHttp mode, window.fetch runs natively (no browser CORS limits),
// so the APK talks directly to Steam / Augmented Steam / ER-API with no server.
// In normal web browsers (Vercel / localhost), this file does nothing.

(function () {
  if (!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform())) {
    return;
  }

  const origFetch = window.fetch.bind(window);
  const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36';

  const REGION_CURR = {
    CN: 'CNY', UA: 'UAH', IN: 'INR', ID: 'IDR', RU: 'RUB', AR: 'USD', TR: 'USD',
    HK: 'HKD', TW: 'TWD',
    PK: 'USD', UZ: 'USD', ZA: 'ZAR', PH: 'PHP', CL: 'CLP', CO: 'COP',
    MY: 'MYR', TH: 'THB', PE: 'PEN', MX: 'MXN', CR: 'CRC',
  };

  const FALLBACK_FX = {
    USD: 1, CNY: 7.20, UAH: 42.0, INR: 85.0, IDR: 16200, RUB: 90.0,
    HKD: 7.78, TWD: 32.5, ZAR: 18.2, PHP: 58.0, CLP: 960.0, COP: 4300.0,
    MYR: 4.45, THB: 34.5, PEN: 3.75, MXN: 20.2, CRC: 510.0,
  };

  function jsonResp(data, status = 200) {
    return new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('请求超时')), timeoutMs);
      origFetch(url, options)
        .then((res) => { clearTimeout(timer); resolve(res); })
        .catch((err) => { clearTimeout(timer); reject(err); });
    });
  }

  async function fetchAugSteam(appids, country) {
    const map = new Map();
    if (!appids.length) return map;
    const cc = String(country || 'CN').toUpperCase();
    const r = await fetchWithTimeout('https://api.augmentedsteam.com/prices/v2', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
      body: JSON.stringify({ country: cc, apps: appids, subs: [], bundles: [], voucher: false, shops: [61] }),
    }, 15000);
    if (!r.ok) throw new Error(`AugmentedSteam HTTP ${r.status}`);
    const j = await r.json();
    for (const [k, v] of Object.entries(j.prices || {})) {
      const id = Number(k.replace('app/', ''));
      if (Number.isFinite(id)) map.set(id, v);
    }
    return map;
  }

  function extractHist(info) {
    if (!info) return null;
    const low = info.lowest;
    const cur = info.current;
    return {
      lowAmount: low && low.price && low.price.amount != null ? Number(low.price.amount) : null,
      lowCurrency: low && low.price ? low.price.currency : null,
      lowCut: low && low.cut != null ? Number(low.cut) : null,
      lowDate: low && low.timestamp ? String(low.timestamp).slice(0, 10) : null,
      curFlag: cur ? (cur.flag || null) : null,
      curTs: cur && cur.timestamp ? String(cur.timestamp).slice(0, 10) : null,
      curCut: cur && cur.cut != null ? Number(cur.cut) : null,
      expiry: cur ? (cur.expiry || null) : null,
    };
  }

  async function fetchBrowse(appids, cc, lang, includeMeta) {
    const input = JSON.stringify({
      ids: appids.map((appid) => ({ appid })),
      context: { language: lang, country_code: cc },
      data_request: {
        include_basic_info: includeMeta || cc === 'US',
        include_release: includeMeta || cc === 'US',
        include_assets: includeMeta || cc === 'US',
      },
    });
    const url = 'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=' + encodeURIComponent(input);
    let lastErr;
    for (let i = 0; i < 2; i++) {
      try {
        const r = await fetchWithTimeout(url, { headers: { 'User-Agent': UA } }, 15000);
        if (!r.ok) throw new Error(`Steam Browse HTTP ${r.status} (${cc})`);
        const j = await r.json();
        const map = new Map();
        const list = (j && j.response && j.response.store_items) || [];
        for (const it of list) map.set(Number(it.appid), it);
        return map;
      } catch (e) {
        lastErr = e;
        if (i === 0) await new Promise((res) => setTimeout(res, 350));
      }
    }
    throw lastErr;
  }

  function parsePrice(item, cc) {
    const opt = item && item.best_purchase_option;
    if (!opt || opt.final_price_in_cents == null) return null;
    const final = Number(opt.final_price_in_cents) / 100;
    const orig = opt.original_price_in_cents != null ? Number(opt.original_price_in_cents) / 100 : final;
    return {
      final: +final.toFixed(2),
      orig: +orig.toFixed(2),
      disc: Number(opt.discount_pct || 0),
      curr: REGION_CURR[cc] || 'USD',
    };
  }

  async function handleFx() {
    try {
      const r = await fetchWithTimeout('https://open.er-api.com/v6/latest/USD', {}, 10000);
      if (!r.ok) throw new Error(`FX HTTP ${r.status}`);
      const j = await r.json();
      if (!j || !j.rates || !j.rates.CNY) throw new Error('Invalid FX');
      return jsonResp({ base: 'USD', rates: { ...FALLBACK_FX, ...j.rates }, updatedAt: j.time_last_update_utc || new Date().toISOString(), fallback: false });
    } catch (e) {
      return jsonResp({ base: 'USD', rates: { ...FALLBACK_FX }, updatedAt: null, fallback: true, warning: e.message });
    }
  }

  async function handleWishlist(urlObj) {
    const steamid = String(urlObj.searchParams.get('steamid') || '').trim();
    if (!/^\d{10,20}$/.test(steamid)) return jsonResp({ error: '无效的 SteamID，请填写 17 位数字 ID。' }, 400);
    try {
      const url = `https://api.steampowered.com/IWishlistService/GetWishlist/v1/?steamid=${encodeURIComponent(steamid)}&_t=${Date.now()}`;
      const r = await fetchWithTimeout(url, { headers: { 'User-Agent': UA } }, 15000);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      const raw = (j && j.response && j.response.items) || [];
      const items = raw.map((it) => ({
        appid: Number(it.appid),
        priority: Number(it.priority || 0),
        added: Number(it.date_added || 0),
      })).filter((it) => Number.isFinite(it.appid) && it.appid > 0);
      return jsonResp({ steamid, count: items.length, appids: items.map((i) => i.appid), items, fetchedAt: new Date().toISOString() });
    } catch (e) {
      return jsonResp({ error: `拉取愿望单失败（请检查网络/代理）：${e.message}` }, 502);
    }
  }

  async function handleSearch(urlObj) {
    const q = String(urlObj.searchParams.get('q') || '').trim();
    const cc = String(urlObj.searchParams.get('cc') || 'CN').trim().toUpperCase().slice(0, 2) || 'CN';
    if (!q) return jsonResp({ query: '', items: [] });
    try {
      const uz = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(q)}&l=schinese&cc=${encodeURIComponent(cc)}`;
      const ue = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(q)}&l=english&cc=US`;
      const [rz, re] = await Promise.all([
        fetchWithTimeout(uz, { headers: { 'User-Agent': UA } }, 12000),
        fetchWithTimeout(ue, { headers: { 'User-Agent': UA } }, 12000).catch(() => null),
      ]);
      if (!rz.ok) throw new Error(`HTTP ${rz.status}`);
      const jz = await rz.json();
      const enMap = new Map();
      if (re && re.ok) {
        try {
          const je = await re.json();
          for (const it of (je.items || [])) enMap.set(Number(it.id), it.name);
        } catch {}
      }
      const items = (jz.items || []).filter((it) => it.type === 'app').slice(0, 20).map((it) => {
        const appid = Number(it.id);
        const zh = it.name || '';
        const enRaw = enMap.get(appid) || '';
        const en = enRaw && enRaw !== zh ? enRaw : '';
        const price = it.price ? {
          currency: it.price.currency,
          initial: Number(it.price.initial || 0) / 100,
          final: Number(it.price.final || 0) / 100,
          discount: it.price.initial > 0 ? Math.round((1 - it.price.final / it.price.initial) * 100) : 0,
        } : null;
        return {
          appid, zh, en,
          tinyImage: it.tiny_image || `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/capsule_231x87.jpg`,
          price,
        };
      });
      return jsonResp({ query: q, cc, items });
    } catch (e) {
      return jsonResp({ error: `搜索失败：${e.message}` }, 502);
    }
  }

  async function handlePrices(body) {
    try {
      const rawIds = Array.isArray(body.appids) ? body.appids : [];
      const appids = [...new Set(rawIds.map(Number).filter((n) => Number.isFinite(n) && n > 0))].slice(0, 60);
      if (!appids.length) return jsonResp({ items: {}, fetchedAt: new Date().toISOString() });

      const primary = REGION_CURR[String(body.primaryRegion || 'CN').toUpperCase()] ? String(body.primaryRegion).toUpperCase() : 'CN';
      const rawRegions = Array.isArray(body.regions) && body.regions.length ? body.regions : ['CN', 'UA', 'IN', 'ID', 'PK', 'UZ', 'ZA'];
      const rSet = new Set(rawRegions.map((c) => String(c).toUpperCase()).filter((c) => REGION_CURR[c]));
      rSet.add(primary);
      const regions = [...rSet];

      const hasUS = regions.includes('US');
      const metaCC = regions.includes('CN') ? 'CN' : primary;
      const needUsHist = primary !== 'US' && REGION_CURR[primary] === 'USD';

      const tasks = {};
      for (const cc of regions) {
        tasks[`r_${cc}`] = fetchBrowse(appids, cc, cc === 'US' ? 'english' : 'schinese', cc === metaCC)
          .catch((err) => ({ __error: err.message }));
      }
      if (!hasUS) tasks.r_US_en = fetchBrowse(appids, 'US', 'english', false).catch(() => new Map());
      if (metaCC !== 'CN') tasks.r_CN_zh = fetchBrowse(appids, 'CN', 'schinese', true).catch(() => new Map());
      tasks.histPrimary = fetchAugSteam(appids, primary).catch(() => new Map());
      if (primary !== 'CN') tasks.histCN = fetchAugSteam(appids, 'CN').catch(() => new Map());
      if (needUsHist) tasks.histUS = fetchAugSteam(appids, 'US').catch(() => new Map());

      const keys = Object.keys(tasks);
      const settled = await Promise.all(keys.map((k) => tasks[k]));
      const res = Object.fromEntries(keys.map((k, i) => [k, settled[i]]));

      const warnings = [];
      for (const cc of regions) {
        if (res[`r_${cc}`] && res[`r_${cc}`].__error) {
          warnings.push(`${cc}: ${res[`r_${cc}`].__error}`);
          res[`r_${cc}`] = new Map();
        }
      }

      const zhMap = res.r_CN_zh || res[`r_${metaCC}`] || new Map();
      const enMap = hasUS ? (res.r_US || new Map()) : (res.r_US_en || new Map());
      const hpMap = res.histPrimary instanceof Map ? res.histPrimary : new Map();
      const hcMap = res.histCN instanceof Map ? res.histCN : hpMap;
      const huMap = res.histUS instanceof Map ? res.histUS : new Map();

      const items = {};
      for (const appid of appids) {
        const zhIt = zhMap.get(appid) || (res[`r_${primary}`] && res[`r_${primary}`].get(appid)) || {};
        const enIt = enMap.get(appid) || {};
        const zh = zhIt.name || enIt.name || `App ${appid}`;
        const en = enIt.name && enIt.name !== zh ? enIt.name : '';
        const basicInfo = zhIt.basic_info || (res[`r_${primary}`] && res[`r_${primary}`].get(appid) && res[`r_${primary}`].get(appid).basic_info) || enIt.basic_info;
        const dev = ((basicInfo && basicInfo.developers) || []).map((d) => d.name).filter(Boolean).slice(0, 2).join(' / ') || '';
        const pub = ((basicInfo && basicInfo.publishers) || []).map((p) => p.name).filter(Boolean).slice(0, 2).join(' / ') || '';
        const isFree = !!(zhIt.is_free != null ? zhIt.is_free : enIt.is_free);
        const isComingSoon = !!((zhIt.release && zhIt.release.is_coming_soon) != null ? zhIt.release.is_coming_soon : (enIt.release && enIt.release.is_coming_soon));

        const assets = zhIt.assets || (res[`r_${primary}`] && res[`r_${primary}`].get(appid) && res[`r_${primary}`].get(appid).assets) || enIt.assets;
        let img = null;
        let headerImg = null;
        if (assets && assets.asset_url_format) {
          const base = 'https://shared.fastly.steamstatic.com/store_item_assets/' + assets.asset_url_format;
          const sf = assets.small_capsule || assets.capsule_231x87 || assets.main_capsule || assets.header;
          const hf = assets.header || assets.main_capsule || assets.small_capsule;
          if (sf) img = base.replace('${FILENAME}', sf);
          if (hf) headerImg = base.replace('${FILENAME}', hf);
        }

        const prices = {};
        for (const cc of regions) prices[cc] = parsePrice(res[`r_${cc}`] && res[`r_${cc}`].get(appid), cc);
        if (!hasUS) {
          const usP = parsePrice(enIt, 'US');
          if (usP) prices._US_REF = usP;
        }

        const hp = extractHist(hpMap.get(appid));
        const hc = extractHist(hcMap.get(appid));
        const hu = extractHist(huMap.get(appid));
        const lowCut = Math.max(
          hp && hp.lowCut != null ? hp.lowCut : -1,
          hc && hc.lowCut != null ? hc.lowCut : -1,
          hu && hu.lowCut != null ? hu.lowCut : -1,
        );
        const histByRegion = {};
        if (hp) histByRegion[primary] = hp;
        if (hc && primary !== 'CN') histByRegion.CN = hc;
        if (hu) histByRegion.US = hu;

        items[appid] = {
          appid, zh, en, dev, pub, img, headerImg, isFree, isComingSoon, prices,
          lowCut: lowCut >= 0 ? lowCut : null,
          lowDate: (hp && hp.lowDate) || (hc && hc.lowDate) || null,
          curFlag: (hp && hp.curFlag) || (hc && hc.curFlag) || null,
          curTs: (hp && hp.curTs) || (hc && hc.curTs) || null,
          expiry: (hp && hp.expiry) || (hc && hc.expiry) || null,
          histByRegion,
        };
      }
      return jsonResp({ primaryRegion: primary, regions, items, warnings, fetchedAt: new Date().toISOString() });
    } catch (e) {
      return jsonResp({ error: `获取价格失败：${e.message}` }, 500);
    }
  }

  async function handleHistLow(body) {
    try {
      const appid = Number(body.appid);
      if (!Number.isFinite(appid) || appid <= 0) return jsonResp({ error: '无效的 appid' }, 400);
      const rawRegions = Array.isArray(body.regions) ? body.regions : [];
      const regions = [...new Set(rawRegions.map((c) => String(c).toUpperCase()).filter((c) => REGION_CURR[c]))].slice(0, 20);
      if (!regions.length) return jsonResp({ appid, histByRegion: {} });

      const needUs = !regions.includes('US') && regions.some((cc) => REGION_CURR[cc] === 'USD');
      const list = needUs ? [...regions, 'US'] : regions;
      const settled = await Promise.all(
        list.map((cc) => fetchAugSteam([appid], cc).then((m) => [cc, extractHist(m.get(appid))]).catch(() => [cc, null]))
      );
      const histByRegion = {};
      for (const [cc, entry] of settled) {
        if (entry) histByRegion[cc] = entry;
      }
      return jsonResp({ appid, histByRegion, fetchedAt: new Date().toISOString() });
    } catch (e) {
      return jsonResp({ error: `获取史低失败：${e.message}` }, 500);
    }
  }

  const BGM_UA = 'SteamPricePWA/1.0 (https://github.com/steam-price-pwa)';
  const normBgm = (s) => String(s || '').toLowerCase().replace(/™|®|©/g, '').replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g, '').trim();
  const hasCjk = (s) => /[\u4e00-\u9fff]/.test(String(s || ''));
  const hasKana = (s) => /[\u3040-\u30ff]/.test(String(s || ''));

  async function handleBgm(urlObj, reqHeaders) {
    const q = String(urlObj.searchParams.get('q') || '').trim();
    const qNorm = normBgm(q);
    if (!q || q.length < 2 || !qNorm) return jsonResp({ found: false });
    const userToken = String((reqHeaders && (reqHeaders['x-bgm-token'] || reqHeaders['X-Bgm-Token'])) || '').trim();
    const headers = { 'Content-Type': 'application/json', 'Accept': 'application/json', 'User-Agent': BGM_UA };
    if (userToken) headers.Authorization = `Bearer ${userToken}`;
    try {
      const r = await fetchWithTimeout('https://api.bgm.tv/v0/search/subjects?limit=15', {
        method: 'POST',
        headers,
        body: JSON.stringify({ keyword: q.replace(/[-–—]+/g, ' ').replace(/\s+/g, ' ').trim(), sort: 'match', filter: { type: [4] } }),
      }, 10000);
      if (!r.ok) return jsonResp({ found: false, status: r.status });
      const j = await r.json();
      const list = Array.isArray(j && j.data) ? j.data : [];

      for (const it of list) {
        if (!it || !hasCjk(it.name_cn)) continue;
        if (normBgm(it.name) === qNorm || normBgm(it.name_cn) === qNorm) {
          return jsonResp({ found: true, id: it.id, name: it.name, name_cn: it.name_cn.trim() });
        }
      }

      const topJp = list.slice(0, 3).find((it) => it && hasCjk(it.name_cn) && (hasKana(it.name) || hasCjk(it.name)));
      if (topJp) {
        try {
          const dHeaders = { 'Accept': 'application/json', 'User-Agent': BGM_UA };
          if (userToken) dHeaders.Authorization = `Bearer ${userToken}`;
          const dr = await fetchWithTimeout(`https://api.bgm.tv/v0/subjects/${topJp.id}`, {
            headers: dHeaders,
          }, 8000);
          if (dr.ok) {
            const detail = await dr.json();
            const aliases = [];
            for (const item of (detail && Array.isArray(detail.infobox) ? detail.infobox : [])) {
              if (!item || !/别名|alias|英文名|英文|中文名/i.test(String(item.key || ''))) continue;
              if (typeof item.value === 'string') aliases.push(item.value);
              else if (Array.isArray(item.value)) {
                for (const v of item.value) if (v && typeof v.v === 'string') aliases.push(v.v);
              }
            }
            if (aliases.some((a) => normBgm(a) === qNorm)) {
              return jsonResp({ found: true, id: topJp.id, name: topJp.name, name_cn: topJp.name_cn.trim() });
            }
          }
        } catch {}
      }
      return jsonResp({ found: false });
    } catch (e) {
      return jsonResp({ found: false, error: e.message });
    }
  }

  function compactItadHistory(rawList) {
    if (!Array.isArray(rawList) || !rawList.length) return { currency: null, points: [] };
    const parsed = [];
    let currency = null;
    for (const it of rawList) {
      const deal = it && it.deal;
      const ts = Date.parse((it && it.timestamp) || (deal && deal.timestamp) || '');
      if (!Number.isFinite(ts) || !deal) continue;
      const price = deal.price && deal.price.amount != null ? Number(deal.price.amount) : null;
      const regular = deal.regular && deal.regular.amount != null ? Number(deal.regular.amount) : price;
      const cut = deal.cut != null ? Number(deal.cut) : 0;
      if (price == null) continue;
      if (!currency && deal.price && deal.price.currency) currency = deal.price.currency;
      parsed.push([ts, +price.toFixed(2), +(regular != null ? regular : price).toFixed(2), cut]);
    }
    parsed.sort((a, b) => a[0] - b[0]);
    const points = [];
    for (const p of parsed) {
      const prev = points[points.length - 1];
      if (prev && prev[1] === p[1] && prev[2] === p[2] && prev[3] === p[3]) continue;
      points.push(p);
    }
    return { currency, points };
  }

  async function fetchItadHistRaw(uuid, cc, key) {
    const url = `https://api.isthereanydeal.com/games/history/v2?key=${encodeURIComponent(key)}&id=${encodeURIComponent(uuid)}&country=${encodeURIComponent(cc)}&shops=61&since=2010-01-01T00:00:00Z`;
    const r = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 12000);
    if (r.status === 401 || r.status === 403) return { authError: true, status: r.status };
    if (r.status === 429) return { rateLimited: true, status: 429 };
    if (!r.ok) return { error: `ITAD History HTTP ${r.status}`, status: r.status };
    const j = await r.json();
    return { data: Array.isArray(j) ? j : [] };
  }

  const ITAD_FALLBACK_ONLY = new Set(['UA', 'RU', 'AR', 'TR', 'HK', 'PK', 'UZ']);

  async function handleHistory(urlObj, reqHeaders) {
    const appid = Number(urlObj.searchParams.get('appid'));
    const rawCC = String(urlObj.searchParams.get('cc') || 'CN').trim().toUpperCase().slice(0, 2) || 'CN';
    const cc = ITAD_FALLBACK_ONLY.has(rawCC) ? 'US' : rawCC;
    if (!Number.isFinite(appid) || appid <= 0) return jsonResp({ error: '无效的 appid' }, 400);
    const key = String((reqHeaders && (reqHeaders['x-itad-key'] || reqHeaders['X-Itad-Key'])) || '').trim();
    if (!key) return jsonResp({ needKey: true, found: false, points: [] });
    try {
      let uuid = String(urlObj.searchParams.get('uuid') || '').trim();
      if (!uuid || uuid.length < 10) {
        const lr = await fetchWithTimeout(
          `https://api.isthereanydeal.com/games/lookup/v1?key=${encodeURIComponent(key)}&appid=${appid}`,
          { headers: { Accept: 'application/json' } },
          10000
        );
        if (lr.status === 401 || lr.status === 403) return jsonResp({ authError: true, error: 'ITAD API Key 无效或已失效' });
        if (lr.status === 429) return jsonResp({ rateLimited: true, status: 429 });
        if (!lr.ok) return jsonResp({ found: false, error: `ITAD Lookup HTTP ${lr.status}` });
        const lj = await lr.json();
        uuid = lj && lj.found && lj.game && lj.game.id ? lj.game.id : '';
        if (!uuid) return jsonResp({ found: false, points: [] });
      }

      let usedCC = cc;
      let hr = await fetchItadHistRaw(uuid, cc, key);
      if (hr.authError || hr.rateLimited || hr.error) return jsonResp({ ...hr, uuid });
      if ((!hr.data || !hr.data.length) && cc !== 'US') {
        const hrUs = await fetchItadHistRaw(uuid, 'US', key);
        if (!hrUs.authError && !hrUs.rateLimited && !hrUs.error && hrUs.data && hrUs.data.length) {
          hr = hrUs;
          usedCC = 'US';
        }
      }
      const { currency, points } = compactItadHistory(hr.data);
      return jsonResp({ found: points.length > 0, appid, uuid, country: usedCC, currency, points, fetchedAt: Date.now() });
    } catch (e) {
      return jsonResp({ found: false, error: e.message });
    }
  }

  window.fetch = async function (input, init) {
    const rawUrl = typeof input === 'string' ? input : (input && input.url ? input.url : '');
    let urlObj;
    try {
      urlObj = new URL(rawUrl, window.location.origin);
    } catch {
      return origFetch(input, init);
    }
    if (urlObj.origin !== window.location.origin || !urlObj.pathname.startsWith('/api/')) {
      return origFetch(input, init);
    }

    const ep = urlObj.pathname.slice('/api/'.length);
    let body = {};
    if (init && init.body) {
      try { body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body; } catch {}
    }

    if (ep === 'fx') return handleFx();
    if (ep === 'wishlist') return handleWishlist(urlObj);
    if (ep === 'search') return handleSearch(urlObj);
    if (ep === 'prices') return handlePrices(body);
    if (ep === 'histlow') return handleHistLow(body);
    if (ep === 'bgm') return handleBgm(urlObj, init && init.headers);
    if (ep === 'history') return handleHistory(urlObj, init && init.headers);
    return jsonResp({ error: 'API not found' }, 404);
  };
})();
