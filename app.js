// Steam Price Tracker PWA - Frontend Logic

const REGION_CATALOG = [
  { cc: 'CN', name: '中国区', short: '国区', flag: '🇨🇳', curr: 'CNY', symbol: '¥' },
  { cc: 'UA', name: '乌克兰区', short: '乌区', flag: '🇺🇦', curr: 'UAH', symbol: '₴' },
  { cc: 'IN', name: '印度区', short: '印区', flag: '🇮🇳', curr: 'INR', symbol: '₹' },
  { cc: 'ID', name: '印尼区', short: '印尼', flag: '🇮🇩', curr: 'IDR', symbol: 'Rp' },
  { cc: 'RU', name: '俄罗斯区', short: '俄区', flag: '🇷🇺', curr: 'RUB', symbol: '₽' },
  { cc: 'AR', name: '阿根廷区', short: '阿区', flag: '🇦🇷', curr: 'USD', symbol: '$' },
  { cc: 'TR', name: '土耳其区', short: '土区', flag: '🇹🇷', curr: 'USD', symbol: '$' },
  { cc: 'HK', name: '香港区', short: '港区', flag: '🇭🇰', curr: 'HKD', symbol: 'HK$' },
  { cc: 'TW', name: '台湾区', short: '台区', flag: '🇹🇼', curr: 'TWD', symbol: 'NT$' },
  { cc: 'JP', name: '日本区', short: '日区', flag: '🇯🇵', curr: 'JPY', symbol: '¥' },
  { cc: 'US', name: '美国区', short: '美区', flag: '🇺🇸', curr: 'USD', symbol: '$' },
  { cc: 'GB', name: '英国区', short: '英区', flag: '🇬🇧', curr: 'GBP', symbol: '£' },
  { cc: 'KZ', name: '哈萨克斯坦', short: '哈区', flag: '🇰🇿', curr: 'KZT', symbol: '₸' },
  { cc: 'BR', name: '巴西区', short: '巴区', flag: '🇧🇷', curr: 'BRL', symbol: 'R$' },
  { cc: 'VN', name: '越南区', short: '越区', flag: '🇻🇳', curr: 'VND', symbol: '₫' },
  { cc: 'KR', name: '韩国区', short: '韩区', flag: '🇰🇷', curr: 'KRW', symbol: '₩' },
  { cc: 'SG', name: '新加坡区', short: '新区', flag: '🇸🇬', curr: 'SGD', symbol: 'S$' },
];
const REGION_MAP = new Map(REGION_CATALOG.map(r => [r.cc, r]));
const DEFAULT_SUB_REGIONS = ['CN', 'UA', 'IN', 'ID', 'RU', 'AR', 'TR'];
const DEFAULT_STEAM_ID = '';

const FALLBACK_FX = {
  USD: 1, CNY: 7.20, UAH: 42.0, INR: 85.0, IDR: 16200, RUB: 90.0,
  HKD: 7.78, TWD: 32.5, JPY: 152.0, GBP: 0.79, KZT: 500.0,
  BRL: 5.8, VND: 25400, KRW: 1400, SGD: 1.34,
};

const STORAGE_KEYS = {
  config: 'sp_config_v1',
  folders: 'sp_folders_v1',
  excluded: 'sp_excluded_v1',
  wishlist: 'sp_wishlist_v1',
  games: 'sp_games_v1',
  fx: 'sp_fx_v1',
};

const state = {
  config: {
    steamid: DEFAULT_STEAM_ID,
    bgmToken: '',
    primaryRegion: 'CN',
    subRegions: [...DEFAULT_SUB_REGIONS],
    theme: 'light',
    hideExcluded: true,
  },
  folders: [{ id: 'f_default', name: '想买清单', appids: [] }],
  excluded: {},
  wishlist: { appids: [], updatedAt: null },
  games: {},
  fx: { rates: { ...FALLBACK_FX }, updatedAt: null },

  activeSource: 'wishlist', // 'wishlist' | '__excluded__' | folder.id
  filter: 'all',            // 'all' | 'none' | 'discount' | 'low' | 'new_low'
  groupByCheapest: false,   // independent toggle: group games by cheapest current-price region
  sort: 'discount',         // 'price' | 'discount'
  sortDir: 'desc',          // 'asc' | 'desc'
  localQuery: '',
  isRefreshing: false,
  searchResults: [],
  openDetailAppid: null,
  folderPickerAppid: null,
};

// ---------------- Persistence ----------------

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (e) {
    console.warn('Storage save failed:', key, e);
  }
}

function loadState() {
  const cfg = loadJson(STORAGE_KEYS.config, null);
  if (cfg) {
    state.config = {
      ...state.config,
      ...cfg,
      primaryRegion: REGION_MAP.has(cfg.primaryRegion) ? cfg.primaryRegion : 'CN',
      subRegions: Array.isArray(cfg.subRegions) && cfg.subRegions.length
        ? cfg.subRegions.filter(cc => REGION_MAP.has(cc))
        : [...DEFAULT_SUB_REGIONS],
    };
  }
  const folders = loadJson(STORAGE_KEYS.folders, null);
  if (Array.isArray(folders)) state.folders = folders;
  state.excluded = loadJson(STORAGE_KEYS.excluded, {});
  state.wishlist = loadJson(STORAGE_KEYS.wishlist, { appids: [], updatedAt: null });
  state.games = loadJson(STORAGE_KEYS.games, {});
  const fx = loadJson(STORAGE_KEYS.fx, null);
  if (fx?.rates?.CNY) state.fx = { ...fx, rates: { ...FALLBACK_FX, ...fx.rates } };
}

function saveConfig() { saveJson(STORAGE_KEYS.config, state.config); }
function saveFolders() { saveJson(STORAGE_KEYS.folders, state.folders); }
function saveExcluded() { saveJson(STORAGE_KEYS.excluded, state.excluded); }
function saveWishlist() { saveJson(STORAGE_KEYS.wishlist, state.wishlist); }
function saveGames() { saveJson(STORAGE_KEYS.games, state.games); }
function saveFx() { saveJson(STORAGE_KEYS.fx, state.fx); }

// ---------------- Helpers ----------------

const $ = (id) => document.getElementById(id);

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getActiveRegions() {
  const set = new Set([state.config.primaryRegion, ...state.config.subRegions]);
  return [...set].filter(cc => REGION_MAP.has(cc));
}

function toCny(amount, curr) {
  if (amount == null || !Number.isFinite(amount)) return null;
  if (curr === 'CNY') return amount;
  const r = state.fx.rates;
  const cnyPerUsd = r.CNY || FALLBACK_FX.CNY;
  if (curr === 'USD') return amount * cnyPerUsd;
  const rate = r[curr] || FALLBACK_FX[curr];
  if (!rate) return null;
  return (amount / rate) * cnyPerUsd;
}

function fmtMoney(amount, curr, compact = false) {
  if (amount == null || !Number.isFinite(amount)) return '—';
  const zeroDec = ['JPY', 'KRW', 'IDR', 'VND', 'KZT', 'TWD'].includes(curr);
  const symMap = {
    CNY: '¥', USD: '$', UAH: '₴', INR: '₹', IDR: 'Rp', RUB: '₽',
    HKD: 'HK$', TWD: 'NT$', JPY: '¥', GBP: '£', KZT: '₸',
    BRL: 'R$', VND: '₫', KRW: '₩', SGD: 'S$',
  };
  const sym = symMap[curr] || `${curr} `;
  if (zeroDec) {
    return `${sym}${Math.round(amount).toLocaleString('en-US')}`;
  }
  const s = Number.isInteger(amount) && compact ? String(amount) : amount.toFixed(2).replace(/\.00$/, '');
  return `${sym}${s}`;
}

function fmtCny(amount) {
  if (amount == null || !Number.isFinite(amount)) return '—';
  const s = amount >= 1000
    ? Math.round(amount).toLocaleString('en-US')
    : amount.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
  return `¥${s}`;
}

function fmtExpiry(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function fmtTime(iso) {
  if (!iso) return '未刷新';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '未刷新';
  const pad = n => String(n).padStart(2, '0');
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? `今天 ${pad(d.getHours())}:${pad(d.getMinutes())}`
    : `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getImgCandidates(appid, game, preferHeader = false) {
  const list = [];
  if (preferHeader) {
    if (game?.headerImg) list.push(game.headerImg);
    if (game?.img) list.push(game.img);
    list.push(
      `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`,
      `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/header.jpg`,
      `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/capsule_231x87.jpg`,
      `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/capsule_231x87.jpg`,
    );
  } else {
    if (game?.img) list.push(game.img);
    if (game?.headerImg) list.push(game.headerImg);
    list.push(
      `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/capsule_231x87.jpg`,
      `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`,
      `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/header.jpg`,
      `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/capsule_231x87.jpg`,
    );
  }
  return [...new Set(list)];
}

window.__imgFallback = (el) => {
  const raw = el.dataset.srcs || '';
  const srcs = raw ? raw.split('|') : [];
  const nextIdx = Number(el.dataset.sidx || '0') + 1;
  if (nextIdx < srcs.length) {
    el.dataset.sidx = String(nextIdx);
    el.src = srcs[nextIdx];
  } else {
    el.style.display = 'none';
  }
};

function getFoldersForApp(appid) {
  const id = Number(appid);
  return state.folders.filter(f => f.appids.includes(id));
}

let toastTimer;
function showToast(msg, ms = 2200, action = null) {
  const el = $('toast');
  if (action && action.label && typeof action.onClick === 'function') {
    el.innerHTML = `<span>${esc(msg)}</span><button class="toast-undo" id="toast-action-btn">${esc(action.label)}</button>`;
    $('toast-action-btn').addEventListener('click', () => {
      el.classList.add('hidden');
      clearTimeout(toastTimer);
      action.onClick();
    });
  } else {
    el.textContent = msg;
  }
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

// Split bilingual Steam titles like "Hades II / 黑帝斯II", "初夏倾语 - Summer Whisper", or "黑神话：悟空 (Black Myth: Wukong)"
function splitBilingualName(rawZh, rawEn) {
  let zh = String(rawZh || '').trim();
  let en = String(rawEn || '').trim();
  const hasCjk = s => /[\u4e00-\u9fff]/.test(s);
  const normCmp = s => s.toLowerCase().replace(/™|®|©/g, '').replace(/[^a-z0-9\u4e00-\u9fff\u3040-\u30ff]+/g, '');
  const trimSep = s => s.replace(/^[\s/\\|·\-—–:：()（）\[\]【】]+|[\s/\\|·\-—–:：()（）\[\]【】]+$/g, '').trim();
  const isTagSuffix = s => /^(dlc|ost|vr|hd|2d|3d|4k|demo|beta|remake|remastered|edition|definitive edition|complete edition|goty)$/i.test(s.trim());

  if (zh && en && normCmp(zh) === normCmp(en)) {
    en = '';
  }

  // Case 1: zh contains known en (exact or similar ignoring punctuation/trademark/case)
  if (zh && en && en.length >= 2 && hasCjk(zh)) {
    const enCore = en.replace(/™|®|©/g, '').trim();
    const tokens = enCore.split(/[^a-zA-Z0-9\u3040-\u30ff\u4e00-\u9fff]+/).filter(Boolean);
    if (tokens.length) {
      const fuzzy = tokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s™®©\\W_]*');
      const re = new RegExp(`\\s*[(\\[（【/\\|·\\-—–:：]?\\s*${fuzzy}[™®©\\s]*[)\\]）】/\\|·\\-—–:：]?\\s*`, 'i');
      const cleaned = trimSep(zh.replace(re, ' '));
      if (cleaned && hasCjk(cleaned) && cleaned !== zh) {
        return { zh: cleaned, en };
      }
    }
  }

  // Case 2: zh itself is bilingual with explicit separator (/ | - — –) or parentheses
  if (zh && hasCjk(zh)) {
    const sepMatch = zh.match(/^(.+?)\s*(?:[\/｜|]|(?:\s[-—–]\s)|[—–])\s*(.+)$/);
    if (sepMatch) {
      const a = sepMatch[1].trim();
      const b = sepMatch[2].trim();
      if (hasCjk(a) && !hasCjk(b) && /[a-zA-Z]{2,}/.test(b) && !isTagSuffix(b)) {
        return { zh: a, en: en || b };
      }
      if (hasCjk(b) && !hasCjk(a) && /[a-zA-Z]{2,}/.test(a) && !isTagSuffix(a)) {
        return { zh: b, en: en || a };
      }
    }
    const parenZhEn = zh.match(/^(.+?)\s*[(（]([A-Za-z0-9\s:'".,&!?\-–—™®]+)[)）]\s*$/);
    if (parenZhEn && hasCjk(parenZhEn[1]) && /[a-zA-Z]{3,}/.test(parenZhEn[2]) && !isTagSuffix(parenZhEn[2])) {
      return { zh: parenZhEn[1].trim(), en: en || parenZhEn[2].trim() };
    }
    const parenEnZh = zh.match(/^([A-Za-z0-9\s:'".,&!?\-–—™®]+?)\s*[(（](.+?)[)）]\s*$/);
    if (parenEnZh && hasCjk(parenEnZh[2]) && !hasCjk(parenEnZh[1]) && /[a-zA-Z]{3,}/.test(parenEnZh[1]) && !isTagSuffix(parenEnZh[1])) {
      return { zh: parenEnZh[2].trim(), en: en || parenEnZh[1].trim() };
    }
  }

  return { zh, en };
}

function hasCjk(s) {
  return /[\u4e00-\u9fff]/.test(String(s || ''));
}

// Display priority: Steam Chinese (if contains CJK) -> Bangumi name_cn -> Steam original name
function getDisplayName(game) {
  if (!game) return { zh: '', en: '', fromBgm: false };
  const base = splitBilingualName(game.zh, game.en);
  if (hasCjk(base.zh)) {
    return { zh: base.zh, en: base.en, fromBgm: false };
  }
  if (game.bgmZh && hasCjk(game.bgmZh)) {
    const orig = base.en || base.zh;
    return { zh: game.bgmZh, en: orig && orig !== game.bgmZh ? orig : '', fromBgm: true };
  }
  return { zh: base.zh, en: base.en, fromBgm: false };
}

// ---------------- Pricing & HistLow (Option B + Cut-based level) ----------------

function resolveRegionHistLow(game, cc) {
  if (!game) return null;
  const meta = REGION_MAP.get(cc);
  if (!meta) return null;
  const curP = game.prices?.[cc];
  const h = game.histByRegion?.[cc];
  const usH = game.histByRegion?.US;
  const usP = game.prices?.US || game.prices?._US_REF;

  let useReal = false;
  if (h && h.lowAmount != null && h.lowCurrency === meta.curr) {
    // Guard against ITAD returning US USD fallback for AR/TR USD-priced regions
    if (cc !== 'US' && meta.curr === 'USD') {
      const sameAsUs = usH?.lowAmount != null
        && Math.abs(h.lowAmount - usH.lowAmount) < 0.02
        && (!curP || !usP || Math.abs(curP.orig - usP.orig) > 0.5);
      const aboveOrig = curP?.orig > 0 && h.lowAmount > curP.orig + 0.05;
      if (!sameAsUs && !aboveOrig) useReal = true;
    } else {
      useReal = true;
    }
  }

  if (useReal) {
    return {
      amount: h.lowAmount,
      curr: meta.curr,
      cny: toCny(h.lowAmount, meta.curr),
      estimated: false,
      date: h.lowDate || game.lowDate || null,
      cut: h.lowCut ?? game.lowCut ?? null,
    };
  }

  // Fallback: estimate from current original price * (1 - historical max cut)
  const cut = h?.lowCut ?? game.lowCut;
  if (curP?.orig > 0 && cut != null && cut >= 0) {
    let est = +(curP.orig * (1 - cut / 100)).toFixed(2);
    // Avoid Steam's downward rounding making estimated hist-low higher than actual current price at the same cut
    if (curP.final > 0 && curP.disc >= cut && est > curP.final) {
      est = curP.final;
    }
    return {
      amount: est,
      curr: meta.curr,
      cny: toCny(est, meta.curr),
      estimated: true,
      date: h?.lowDate || game.lowDate || null,
      cut,
    };
  }
  return null;
}

function evaluateGame(appid) {
  const g = state.games[appid] || { appid, zh: `App ${appid}`, en: '', prices: {}, histByRegion: {} };
  const primaryCC = state.config.primaryRegion;
  const activeRegions = getActiveRegions();
  const primaryP = g.prices?.[primaryCC] || null;
  const primaryCny = primaryP ? toCny(primaryP.final, primaryP.curr) : null;

  // Discount rate across active regions (usually identical; pick highest if slight mismatch)
  let maxCut = primaryP?.disc || 0;
  for (const cc of activeRegions) {
    const d = g.prices?.[cc]?.disc || 0;
    if (d > maxCut) maxCut = d;
  }

  const lowCut = g.lowCut != null ? Number(g.lowCut) : null;
  let level = 'none';
  let levelLabel = '无折扣';
  if (maxCut > 0) {
    if (lowCut == null) {
      level = 'disc';
      levelLabel = '折扣中';
    } else if (maxCut > lowCut) {
      level = 'new_low';
      levelLabel = '新史低';
    } else if (maxCut === lowCut) {
      const lowMs = g.lowDate ? Date.parse(g.lowDate) : 0;
      const isRecent = lowMs > 0 && (Date.now() - lowMs) <= 21 * 86400 * 1000;
      if (g.curFlag === 'N' || (g.curTs && g.lowDate === g.curTs && isRecent)) {
        level = 'new_low';
        levelLabel = '新史低';
      } else {
        level = 'match_low';
        levelLabel = '平史低';
      }
    } else {
      level = 'disc';
      levelLabel = '折扣中';
    }
  }

  // Cheapest current price region among activeRegions
  let cheapCC = null;
  let cheapP = null;
  let cheapCny = Infinity;
  for (const cc of activeRegions) {
    const p = g.prices?.[cc];
    if (p && p.final > 0) {
      const cny = toCny(p.final, p.curr);
      if (cny != null && cny < cheapCny) {
        cheapCny = cny;
        cheapCC = cc;
        cheapP = p;
      }
    }
  }
  if (!Number.isFinite(cheapCny)) cheapCny = null;

  const primaryHist = resolveRegionHistLow(g, primaryCC);
  const priceRaised = (level === 'new_low' || level === 'match_low')
    && primaryHist && !primaryHist.estimated
    && primaryP && primaryP.final > primaryHist.amount + 0.5;

  const hasAnyPrice = cheapCC != null;
  const status = hasAnyPrice ? 'priced' : (g.isFree ? 'free' : (g.isComingSoon ? 'coming_soon' : 'unpriced'));

  return {
    appid,
    game: g,
    primaryCC,
    primaryP,
    primaryCny,
    primaryHist,
    curCut: maxCut,
    lowCut,
    level,
    levelLabel,
    priceRaised,
    cheapCC,
    cheapP,
    cheapCny,
    expiryStr: maxCut > 0 ? fmtExpiry(g.expiry) : '',
    excluded: !!state.excluded[appid],
    status,
  };
}

// ---------------- Theme ----------------

function applyTheme() {
  const dark = state.config.theme === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  $('ico-sun').classList.toggle('hidden', dark);
  $('ico-moon').classList.toggle('hidden', !dark);
  $('meta-theme-color').setAttribute('content', dark ? '#0f172a' : '#2563eb');
}

// ---------------- Rendering ----------------

function getCurrentAppids() {
  if (state.activeSource === 'wishlist') return state.wishlist.appids || [];
  if (state.activeSource === '__excluded__') return Object.keys(state.excluded).map(Number).filter(n => n > 0);
  const f = state.folders.find(x => x.id === state.activeSource);
  return f ? f.appids : [];
}

function renderSourceBar() {
  const bar = $('source-bar');
  const wlCount = (state.wishlist.appids || []).length;
  const excCount = Object.keys(state.excluded).length;
  let html = `<button class="source-tab ${state.activeSource === 'wishlist' ? 'active' : ''}" data-src="wishlist">愿望单 <span class="cnt">${wlCount}</span></button>`;
  for (const f of state.folders) {
    html += `<button class="source-tab ${state.activeSource === f.id ? 'active' : ''}" data-src="${esc(f.id)}">${esc(f.name)} <span class="cnt">${f.appids.length}</span></button>`;
  }
  html += `<button class="source-tab ${state.activeSource === '__excluded__' ? 'active' : ''}" data-src="__excluded__">已排除 <span class="cnt">${excCount}</span></button>`;
  html += `<button class="source-tab new-folder" id="btn-new-folder">+ 新建</button>`;
  bar.innerHTML = html;

  bar.querySelectorAll('[data-src]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeSource = btn.dataset.src;
      renderAll();
    });
  });
  $('btn-new-folder').addEventListener('click', promptNewFolder);
}

function renderFilters(evaluated) {
  const isExcludedTab = state.activeSource === '__excluded__';
  const visible = (!isExcludedTab && state.config.hideExcluded) ? evaluated.filter(x => !x.excluded) : evaluated;
  const counts = {
    all: visible.length,
    none: visible.filter(x => x.level === 'none').length,
    discount: visible.filter(x => x.curCut > 0).length,
    low: visible.filter(x => x.level === 'match_low' || x.level === 'new_low').length,
    new_low: visible.filter(x => x.level === 'new_low').length,
  };
  const defs = [
    { key: 'all', label: '全部', cls: '' },
    { key: 'none', label: '无折扣', cls: '' },
    { key: 'discount', label: '当前折扣', cls: 'c-disc' },
    { key: 'low', label: '平/新史低', cls: 'c-low' },
    { key: 'new_low', label: '新史低', cls: 'c-new' },
  ];
  const row = $('filter-row');
  row.innerHTML = defs.map(d =>
    `<button class="chip ${d.cls} ${state.filter === d.key ? 'active' : ''}" data-filter="${d.key}">${d.label}<span class="n">${counts[d.key]}</span></button>`
  ).join('');
  row.querySelectorAll('[data-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.filter;
      renderListOnly();
    });
  });
}

function renderSortButtons() {
  const grpBtn = $('btn-group-cheapest');
  if (grpBtn) grpBtn.classList.toggle('active', !!state.groupByCheapest);
  document.querySelectorAll('#sort-group .sort-btn').forEach(btn => {
    const active = btn.dataset.sort === state.sort;
    btn.classList.toggle('active', active);
    btn.querySelector('.dir').textContent = active ? (state.sortDir === 'asc' ? '↑' : '↓') : '';
  });
  $('chk-hide-excluded').checked = !!state.config.hideExcluded;
}

function cardHtml(ev) {
  const { appid, game, primaryCC, primaryP, primaryCny, primaryHist, curCut, lowCut, level, levelLabel, priceRaised, cheapCC, cheapP, cheapCny, expiryStr, excluded } = ev;
  const pMeta = REGION_MAP.get(primaryCC) || { short: primaryCC, curr: 'CNY' };
  const cMeta = cheapCC ? REGION_MAP.get(cheapCC) : null;
  const savedFolders = getFoldersForApp(appid);

  let badgeHtml = `<span class="badge none">无折扣</span>`;
  if (level === 'new_low') badgeHtml = `<span class="badge new-low">-${curCut}% 新史低</span>`;
  else if (level === 'match_low') badgeHtml = `<span class="badge match-low">-${curCut}% 平史低</span>`;
  else if (level === 'disc') badgeHtml = `<span class="badge disc">-${curCut}% 折扣中</span>`;

  // Primary current price (CNY first for foreign regions, local currency as subtext)
  let curVal = ev.status === 'free' ? '免费' : (ev.status === 'coming_soon' ? '即将推出' : '无价');
  let curSub = '';
  if (primaryP) {
    if (primaryP.final === 0) {
      curVal = '免费';
    } else if (primaryP.curr !== 'CNY' && primaryCny != null) {
      const origCny = primaryP.disc > 0 && primaryP.orig > primaryP.final ? toCny(primaryP.orig, primaryP.curr) : null;
      const origSpan = origCny != null ? `<span class="p-orig">${esc(fmtCny(origCny))}</span>` : '';
      curVal = `${esc(fmtCny(primaryCny))}${origSpan}`;
      curSub = fmtMoney(primaryP.final, primaryP.curr, true);
    } else {
      const origSpan = primaryP.disc > 0 && primaryP.orig > primaryP.final
        ? `<span class="p-orig">${esc(fmtMoney(primaryP.orig, primaryP.curr, true))}</span>`
        : '';
      curVal = `${esc(fmtMoney(primaryP.final, primaryP.curr))}${origSpan}`;
    }
  }

  // Primary hist low price: CNY + cut on main line, local currency on sub line
  let lowVal = '—';
  let lowSub = '';
  const cutSpan = lowCut != null && lowCut > 0 ? `<span class="p-cut">-${lowCut}%</span>` : '';
  if (primaryHist) {
    const prefix = primaryHist.estimated ? '≈' : '';
    if (primaryHist.curr !== 'CNY' && primaryHist.cny != null) {
      lowVal = `${prefix}${esc(fmtCny(primaryHist.cny))}${cutSpan}`;
      lowSub = fmtMoney(primaryHist.amount, primaryHist.curr, true);
    } else {
      lowVal = `${prefix}${esc(fmtMoney(primaryHist.amount, primaryHist.curr))}${cutSpan}`;
    }
  } else if (cutSpan) {
    lowVal = cutSpan;
  }

  // Cheapest region
  let cheapVal = '—';
  let cheapSub = '';
  if (cMeta && cheapCny != null) {
    cheapVal = `${cMeta.flag} ${esc(cMeta.short)} ${fmtCny(cheapCny)}`;
    if (cheapP.curr !== 'CNY') {
      cheapSub = fmtMoney(cheapP.final, cheapP.curr, true);
    } else if (cheapCC === primaryCC) {
      cheapSub = '本区最低';
    }
    if (primaryCny && primaryCny > cheapCny + 0.5) {
      const pct = Math.round(((primaryCny - cheapCny) / primaryCny) * 100);
      if (pct >= 1) cheapSub = `省 ${pct}%${cheapSub ? ` · ${cheapSub}` : ''}`;
    }
  }

  const footLeft = [
    badgeHtml,
    expiryStr ? `<span class="expiry">${esc(expiryStr)} 截止</span>` : '',
    priceRaised ? `<span class="tag-mini warn">原价已涨</span>` : '',
  ].filter(Boolean).join('');

  const saveLabel = savedFolders.length ? `★ 已收藏(${savedFolders.length})` : '☆ 收藏';
  const excLabel = excluded ? '恢复' : '排除';
  const isExcludedTab = state.activeSource === '__excluded__';
  const isFolderTab = state.activeSource !== 'wishlist' && !isExcludedTab;
  const dimExcluded = excluded && !isExcludedTab;
  const display = getDisplayName(game);
  const srcs = getImgCandidates(appid, game, false);
  const placeholderText = (display.zh || display.en || 'STEAM').slice(0, 4);

  const devName = game.dev || game.pub || '';

  return `
    <article class="card ${dimExcluded ? 'excluded' : ''}" data-appid="${appid}">
      <div class="card-top">
        <div class="thumb-box">
          <span>${esc(placeholderText)}</span>
          <img src="${esc(srcs[0])}" data-srcs="${esc(srcs.join('|'))}" data-sidx="0" loading="lazy" alt="" onerror="window.__imgFallback(this)">
        </div>
        <div class="card-title-col">
          <div class="g-zh">${esc(display.zh)}</div>
          ${display.en ? `<div class="g-en">${esc(display.en)}</div>` : ''}
          ${devName ? `<div class="g-dev">${esc(devName)}</div>` : ''}
        </div>
      </div>
      <div class="card-prices">
        <div class="p-cell">
          <div class="p-lbl">${esc(pMeta.short)}当前</div>
          <div class="p-val">${curVal}</div>
        </div>
        <div class="p-cell center">
          <div class="p-lbl">${esc(pMeta.short)}史低</div>
          <div class="p-val">${lowVal}</div>
        </div>
        <div class="p-cell cheap right">
          <div class="p-lbl">最低价区</div>
          <div class="p-val">${cheapVal}</div>
        </div>
      </div>
      <div class="card-foot">
        <div class="foot-tags">${footLeft}</div>
        <div class="foot-btns">
          <button class="card-btn ${savedFolders.length ? 'saved' : ''}" data-act="fav" data-appid="${appid}">${saveLabel}</button>
          ${isFolderTab ? `<button class="card-btn" data-act="rmf" data-appid="${appid}">移出</button>` : ''}
          <button class="card-btn" data-act="exc" data-appid="${appid}">${excLabel}</button>
        </div>
      </div>
    </article>
  `;
}

function renderListOnly() {
  const appids = getCurrentAppids();
  const evaluated = appids.map(evaluateGame);
  renderFilters(evaluated);
  renderSortButtons();

  // Filter
  const isExcludedTab = state.activeSource === '__excluded__';
  let items = evaluated;
  if (!isExcludedTab && state.config.hideExcluded) items = items.filter(x => !x.excluded);
  if (state.filter === 'none') items = items.filter(x => x.level === 'none');
  else if (state.filter === 'discount') items = items.filter(x => x.curCut > 0);
  else if (state.filter === 'low') items = items.filter(x => x.level === 'match_low' || x.level === 'new_low');
  else if (state.filter === 'new_low') items = items.filter(x => x.level === 'new_low');

  const lq = state.localQuery.trim().toLowerCase();
  if (lq) {
    items = items.filter(x =>
      (x.game.zh || '').toLowerCase().includes(lq) ||
      (x.game.bgmZh || '').toLowerCase().includes(lq) ||
      (x.game.en || '').toLowerCase().includes(lq) ||
      (x.game.dev || '').toLowerCase().includes(lq) ||
      (x.game.pub || '').toLowerCase().includes(lq) ||
      String(x.appid).includes(lq)
    );
  }

  // Meta bar
  const isFolder = state.activeSource !== 'wishlist' && !isExcludedTab;
  const fxCny = (state.fx.rates.CNY || FALLBACK_FX.CNY).toFixed(2);
  const pMeta = REGION_MAP.get(state.config.primaryRegion);
  $('meta-info').textContent = `显示 ${items.length} 款 · 主区：${pMeta?.short || ''} · ${fmtTime(state.wishlist.updatedAt)} · $1≈¥${fxCny}`;
  if (isFolder) {
    $('meta-actions').innerHTML = `<button class="link-btn" id="btn-bulk-import">批量导入</button><button class="link-btn" id="btn-rename-folder">重命名</button><button class="link-btn danger" id="btn-del-folder">删除</button>`;
    $('btn-bulk-import').addEventListener('click', () => openBulkImportSheet(state.activeSource));
    $('btn-rename-folder').addEventListener('click', renameCurrentFolder);
    $('btn-del-folder').addEventListener('click', deleteCurrentFolder);
  } else if (isExcludedTab && appids.length) {
    $('meta-actions').innerHTML = `<button class="link-btn" id="btn-restore-all-exc">全部恢复</button>`;
    $('btn-restore-all-exc').addEventListener('click', () => {
      if (!confirm(`确定恢复全部 ${appids.length} 款已排除的游戏吗？`)) return;
      state.excluded = {};
      saveExcluded();
      renderAll();
      showToast('已全部恢复');
    });
  } else {
    $('meta-actions').innerHTML = '';
  }

  const container = $('game-list');
  const jumpWrap = $('jump-bar-wrap');
  const hideJump = () => { jumpWrap.classList.add('hidden'); jumpWrap.innerHTML = ''; };

  if (!appids.length) {
    hideJump();
    if (isExcludedTab) {
      container.innerHTML = `<div class="empty"><h3>没有已排除的游戏</h3><p>在愿望单或收藏夹里点「排除」的游戏会集中出现在这里，随时可以一键恢复。</p></div>`;
    } else if (isFolder) {
      container.innerHTML = `<div class="empty"><h3>这个收藏夹还是空的</h3><p>在上方搜索栏搜游戏，或在愿望单里点「☆ 收藏」，也可以直接粘贴 AppID 批量导入。</p><button class="btn-pri" id="btn-empty-import">批量导入 (AppID)</button></div>`;
      $('btn-empty-import').addEventListener('click', () => openBulkImportSheet(state.activeSource));
    } else if (!state.config.steamid) {
      container.innerHTML = `<div class="empty"><h3>请先填写你的 SteamID</h3><p>每位用户独立保存自己的数据，彼此不可见。<br>前往设置填入 17 位 SteamID（需在 Steam 隐私中公开愿望单）；不填也可以直接使用顶部搜索和收藏夹。</p><button class="btn-pri" id="btn-empty-settings">去设置填写 SteamID</button></div>`;
      $('btn-empty-settings').addEventListener('click', () => {
        openSettingsSheet();
        setTimeout(() => $('set-steamid')?.focus(), 180);
      });
    } else {
      container.innerHTML = `<div class="empty"><h3>还没有同步愿望单</h3><p>点击右上角「刷新」或下方按钮拉取你的 Steam 愿望单与多区价格。</p><button class="btn-pri" id="btn-empty-refresh">立即同步愿望单</button></div>`;
      $('btn-empty-refresh').addEventListener('click', () => refreshCurrent());
    }
    return;
  }

  if (!items.length) {
    hideJump();
    container.innerHTML = `<div class="empty"><h3>没有符合条件的游戏</h3><p>试试切换筛选条件或清空筛选词。</p></div>`;
    return;
  }

  const dirMul = state.sortDir === 'asc' ? 1 : -1;
  const sortList = (list, useCheapestPrice = false) => {
    const rank = { new_low: 3, match_low: 2, disc: 1, none: 0 };
    list.sort((a, b) => {
      if (state.sort === 'price') {
        const av = (useCheapestPrice ? a.cheapCny : a.primaryCny) ?? Infinity;
        const bv = (useCheapestPrice ? b.cheapCny : b.primaryCny) ?? Infinity;
        if (av === Infinity && bv === Infinity) return 0;
        if (av === Infinity) return 1;
        if (bv === Infinity) return -1;
        return (av - bv) * dirMul;
      }
      if (state.sort === 'discount') {
        if (a.curCut !== b.curCut) return (a.curCut - b.curCut) * dirMul;
        if (rank[a.level] !== rank[b.level]) return rank[b.level] - rank[a.level];
        const av = (useCheapestPrice ? a.cheapCny : a.primaryCny) ?? Infinity;
        const bv = (useCheapestPrice ? b.cheapCny : b.primaryCny) ?? Infinity;
        return av - bv;
      }
      return 0;
    });
  };

  if (state.groupByCheapest) {
    // Group by cheapest current-price region, then sort within every group using current sort (price/discount)
    const groups = new Map();
    const regionOrder = getActiveRegions();
    for (const cc of regionOrder) groups.set(cc, []);
    const unpriced = [];

    for (const it of items) {
      if (it.cheapCC && it.cheapCny != null) {
        if (!groups.has(it.cheapCC)) groups.set(it.cheapCC, []);
        groups.get(it.cheapCC).push(it);
      } else {
        unpriced.push(it);
      }
    }

    const jumpChips = [];
    let bodyHtml = '';
    for (const [cc, list] of groups.entries()) {
      if (!list.length) continue;
      sortList(list, true);
      const rm = REGION_MAP.get(cc) || { flag: '', name: cc, short: cc };
      jumpChips.push(`<button class="jump-chip" data-jump="grp-${cc}">${rm.flag} ${esc(rm.short)} ${list.length}</button>`);
      bodyHtml += `<div class="group-header" id="grp-${cc}"><span>${rm.flag} ${esc(rm.name)}最低</span><span class="g-cnt">${list.length} 款</span></div>`;
      bodyHtml += list.map(cardHtml).join('');
    }
    if (unpriced.length) {
      sortList(unpriced, false);
      jumpChips.push(`<button class="jump-chip muted" data-jump="grp-unpriced">无价 ${unpriced.length}</button>`);
      bodyHtml += `<div class="group-header" id="grp-unpriced"><span>暂无价格 / 免费 / 未发售</span><span class="g-cnt">${unpriced.length} 款</span></div>`;
      bodyHtml += unpriced.map(cardHtml).join('');
    }

    if (jumpChips.length > 1) {
      jumpWrap.innerHTML = `<div class="jump-bar">${jumpChips.join('')}</div>`;
      jumpWrap.classList.remove('hidden');
      syncHeaderHeight();
      jumpWrap.querySelectorAll('[data-jump]').forEach(btn => {
        btn.addEventListener('click', () => {
          const target = document.getElementById(btn.dataset.jump);
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      });
    } else {
      hideJump();
    }

    container.innerHTML = bodyHtml;
  } else {
    hideJump();
    sortList(items, false);
    container.innerHTML = items.map(cardHtml).join('');
  }

  bindCardEvents(container);
}

function bindCardEvents(container) {
  container.querySelectorAll('.card').forEach(card => {
    card.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act]');
      if (btn) {
        e.stopPropagation();
        const appid = Number(btn.dataset.appid);
        if (btn.dataset.act === 'fav') openFolderPicker(appid);
        else if (btn.dataset.act === 'rmf') removeFromCurrentFolder(appid);
        else if (btn.dataset.act === 'exc') toggleExclude(appid);
        return;
      }
      openDetailSheet(Number(card.dataset.appid));
    });
  });
}

function renderAll() {
  renderSourceBar();
  renderListOnly();
}

// ---------------- Data Fetching ----------------

function setProgress(show, pct = 0, text = '') {
  $('progress-wrap').classList.toggle('hidden', !show);
  $('progress-bar').style.width = `${Math.max(0, Math.min(100, pct))}%`;
  $('progress-text').textContent = text;
}

async function fetchFx() {
  try {
    const r = await fetch('/api/fx');
    if (r.ok) {
      const j = await r.json();
      if (j?.rates?.CNY) {
        state.fx = { rates: { ...FALLBACK_FX, ...j.rates }, updatedAt: j.updatedAt || new Date().toISOString() };
        saveFx();
      }
    }
  } catch (e) {
    console.warn('FX fetch failed:', e);
  }
}

async function fetchPricesBatch(appids, onProgress) {
  const regions = getActiveRegions();
  const primary = state.config.primaryRegion;
  const BATCH = 40;
  let done = 0;
  let warnings = [];

  for (let i = 0; i < appids.length; i += BATCH) {
    const chunk = appids.slice(i, i + BATCH);
    const r = await fetch('/api/prices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appids: chunk, regions, primaryRegion: primary }),
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${r.status}`);
    }
    const j = await r.json();
    if (Array.isArray(j.warnings) && j.warnings.length) warnings.push(...j.warnings);

    for (const [idStr, item] of Object.entries(j.items || {})) {
      const id = Number(idStr);
      const prev = state.games[id] || {};
      state.games[id] = {
        ...prev,
        ...item,
        prices: { ...(prev.prices || {}), ...(item.prices || {}) },
        histByRegion: { ...(prev.histByRegion || {}), ...(item.histByRegion || {}) },
        updatedAt: j.fetchedAt,
      };
    }
    done += chunk.length;
    if (onProgress) onProgress(done, appids.length);
  }
  saveGames();
  return warnings;
}

async function refreshCurrent() {
  if (state.isRefreshing) return;
  if (state.activeSource === 'wishlist' && !state.config.steamid) {
    showToast('请先在设置中填写你的 SteamID');
    openSettingsSheet();
    setTimeout(() => $('set-steamid')?.focus(), 180);
    return;
  }
  state.isRefreshing = true;
  const btn = $('btn-refresh');
  btn.disabled = true;
  btn.classList.add('spinning');

  try {
    setProgress(true, 5, '正在获取最新汇率...');
    await fetchFx();

    let targetIds = [];
    if (state.activeSource === 'wishlist') {
      setProgress(true, 12, '正在同步 Steam 愿望单...');
      const r = await fetch(`/api/wishlist?steamid=${encodeURIComponent(state.config.steamid)}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || '愿望单获取失败');
      if (!j.appids?.length) {
        showToast('愿望单为空，或 Steam 隐私未设为公开');
        return;
      }
      state.wishlist = { appids: j.appids, updatedAt: j.fetchedAt };
      saveWishlist();
      targetIds = j.appids;
      renderSourceBar();
    } else {
      targetIds = getCurrentAppids();
      if (!targetIds.length) {
        showToast(state.activeSource === '__excluded__' ? '没有已排除的游戏' : '当前收藏夹是空的');
        return;
      }
    }

    setProgress(true, 18, `正在刷新 0 / ${targetIds.length}...`);
    const warnings = await fetchPricesBatch(targetIds, (done, total) => {
      const pct = 18 + Math.round((done / total) * 80);
      setProgress(true, pct, `正在刷新 ${done} / ${total}...`);
    });

    state.wishlist.updatedAt = new Date().toISOString();
    saveWishlist();
    renderAll();

    const bgmTargets = targetIds.filter(needsBgmLookup);
    let bgmFound = 0;
    if (bgmTargets.length) {
      bgmFound = await runBgmBatch(bgmTargets);
      if (bgmFound > 0) renderListOnly();
    }

    if (warnings.length) {
      showToast(`刷新完成，但部分区域偶发超时（可稍后重试）`, 3200);
    } else if (bgmFound > 0) {
      showToast(`已更新 ${targetIds.length} 款价格，并补全 ${bgmFound} 款中文名`, 3000);
    } else {
      showToast(`已更新 ${targetIds.length} 款游戏价格`);
    }
  } catch (e) {
    console.error(e);
    showToast(`刷新失败：${e.message}`, 3500);
  } finally {
    state.isRefreshing = false;
    btn.disabled = false;
    btn.classList.remove('spinning');
    setTimeout(() => setProgress(false), 350);
  }
}

async function ensureGameLoaded(appid) {
  const g = state.games[appid];
  const needRegions = getActiveRegions();
  const missing = !g || !g.prices || needRegions.some(cc => !(cc in g.prices));
  if (missing) {
    try {
      await fetchPricesBatch([appid]);
    } catch (e) {
      console.warn('Single fetch failed:', e);
    }
  }
}

async function fetchDetailHistLows(appid) {
  const regions = state.config.subRegions;
  const g = state.games[appid];
  if (!g) return;
  const missing = regions.filter(cc => !(cc in (g.histByRegion || {})));
  if (!missing.length) return;
  try {
    const r = await fetch('/api/histlow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appid, regions: missing }),
    });
    if (!r.ok) return;
    const j = await r.json();
    if (state.games[appid]) {
      state.games[appid].histByRegion = {
        ...(state.games[appid].histByRegion || {}),
        ...(j.histByRegion || {}),
      };
      // Update global lowCut if a newly fetched region had higher cut
      for (const entry of Object.values(j.histByRegion || {})) {
        if (entry?.lowCut != null && (state.games[appid].lowCut == null || entry.lowCut > state.games[appid].lowCut)) {
          state.games[appid].lowCut = entry.lowCut;
        }
      }
      saveGames();
    }
  } catch (e) {
    console.warn('HistLow detail fetch failed:', e);
  }
}

// ---------------- Global Search ----------------

let searchTimer;
async function runGlobalSearch() {
  const q = $('global-search-input').value.trim();
  const panel = $('search-panel');
  const resultsEl = $('search-results');
  if (!q) {
    panel.classList.add('hidden');
    return;
  }
  panel.classList.remove('hidden');
  $('search-panel-title').textContent = `正在搜索 “${q}”...`;
  resultsEl.innerHTML = `<div class="empty" style="padding:24px"><p>搜索中...</p></div>`;

  try {
    const r = await fetch(`/api/search?q=${encodeURIComponent(q)}&cc=${encodeURIComponent(state.config.primaryRegion)}`);
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || '搜索失败');
    state.searchResults = j.items || [];
    $('search-panel-title').textContent = `搜索 “${q}” · 找到 ${state.searchResults.length} 款`;
    renderSearchResults();
  } catch (e) {
    $('search-panel-title').textContent = '搜索出错';
    resultsEl.innerHTML = `<div class="empty" style="padding:24px"><p>${esc(e.message)}</p></div>`;
  }
}

function renderSearchResults() {
  const el = $('search-results');
  if (!state.searchResults.length) {
    el.innerHTML = `<div class="empty" style="padding:24px"><p>未找到相关 Steam 游戏</p></div>`;
    return;
  }
  el.innerHTML = state.searchResults.map(it => {
    const saved = getFoldersForApp(it.appid).length > 0;
    const display = splitBilingualName(it.zh, it.en);
    let pHtml = `<span style="color:var(--dim);font-weight:400">—</span>`;
    if (it.price) {
      if (it.price.final === 0) pHtml = '免费';
      else if (it.price.currency !== 'CNY') {
        const cny = toCny(it.price.final, it.price.currency);
        const mainStr = cny != null ? fmtCny(cny) : fmtMoney(it.price.final, it.price.currency);
        const localStr = fmtMoney(it.price.final, it.price.currency, true);
        const sub = it.price.discount > 0 ? `-${it.price.discount}% · ${localStr}` : localStr;
        pHtml = `${esc(mainStr)}<div style="color:${it.price.discount > 0 ? 'var(--green)' : 'var(--dim)'};font-size:10.5px;font-weight:500">${esc(sub)}</div>`;
      } else {
        const disc = it.price.discount > 0 ? `<div style="color:var(--green);font-size:11px">-${it.price.discount}%</div>` : '';
        pHtml = `${esc(fmtMoney(it.price.final, it.price.currency))}${disc}`;
      }
    }
    return `
      <div class="search-item" data-appid="${it.appid}">
        <img class="search-thumb" src="${esc(it.tinyImage)}" alt="" loading="lazy">
        <div class="search-info">
          <div class="search-zh">${esc(display.zh)}</div>
          <div class="search-en">${esc(display.en)}</div>
        </div>
        <div class="search-price">${pHtml}</div>
        <button class="search-add ${saved ? 'saved' : ''}" data-add="${it.appid}">${saved ? '已收藏' : '+ 收藏'}</button>
      </div>
    `;
  }).join('');

  el.querySelectorAll('.search-item').forEach(row => {
    row.addEventListener('click', (e) => {
      const addBtn = e.target.closest('[data-add]');
      const appid = Number(row.dataset.appid);
      const item = state.searchResults.find(x => x.appid === appid);
      if (item && !state.games[appid]) {
        state.games[appid] = { appid, zh: item.zh, en: item.en, prices: {}, histByRegion: {} };
        saveGames();
      }
      if (addBtn) {
        e.stopPropagation();
        openFolderPicker(appid);
      } else {
        openDetailSheet(appid);
      }
    });
  });
}

// ---------------- Modals / Sheets ----------------

function openSheet(id) {
  $('backdrop').classList.remove('hidden');
  document.querySelectorAll('.sheet').forEach(s => {
    if (s.id !== id) s.classList.add('hidden');
  });
  $(id).classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeAllSheets() {
  $('backdrop').classList.add('hidden');
  document.querySelectorAll('.sheet').forEach(s => s.classList.add('hidden'));
  document.body.style.overflow = '';
  state.openDetailAppid = null;
  state.folderPickerAppid = null;
  if (typeof importState !== 'undefined') {
    importState.cancelToken++;
    importState.running = false;
  }
}

async function openDetailSheet(appid) {
  state.openDetailAppid = appid;
  openSheet('detail-sheet');
  renderDetailContent(appid, true);

  await ensureGameLoaded(appid);
  if (state.openDetailAppid !== appid) return;
  renderDetailContent(appid, true);

  await Promise.all([
    fetchDetailHistLows(appid),
    fetchBgmNameForApp(appid),
  ]);
  if (state.openDetailAppid !== appid) return;
  renderDetailContent(appid, false);
  renderListOnly();
}

function needsBgmLookup(appid) {
  const g = state.games[appid];
  if (!g || g.bgmChecked || g.bgmZh) return false;
  const base = splitBilingualName(g.zh, g.en);
  if (hasCjk(base.zh)) return false;
  const q = (base.en || base.zh || '').trim();
  return q.length >= 2 && !/^App \d+$/i.test(q);
}

async function fetchBgmNameForApp(appid) {
  if (!needsBgmLookup(appid)) return { found: false, rateLimited: false };
  const g = state.games[appid];
  const base = splitBilingualName(g.zh, g.en);
  const q = (base.en || base.zh || '').trim();
  try {
    const headers = {};
    if (state.config.bgmToken) headers['x-bgm-token'] = state.config.bgmToken;
    const r = await fetch(`/api/bgm?q=${encodeURIComponent(q)}`, { headers });
    if (!r.ok) return { found: false, rateLimited: r.status === 429 };
    const j = await r.json();
    if (!state.games[appid]) return { found: false, rateLimited: false };
    if (j && j.found && j.name_cn) {
      state.games[appid].bgmZh = String(j.name_cn).trim();
      state.games[appid].bgmId = j.id || null;
      state.games[appid].bgmChecked = true;
      saveGames();
      return { found: true, rateLimited: false };
    }
    if (j?.status === 429) {
      return { found: false, rateLimited: true };
    }
    // Only cache "not found" when Bangumi returned HTTP 200 without errors/rate-limiting
    if (!j?.error && !j?.status) {
      state.games[appid].bgmChecked = true;
      saveGames();
    }
  } catch {}
  return { found: false, rateLimited: false };
}

async function runBgmBatch(targets) {
  let done = 0;
  let found = 0;
  let cursor = 0;
  let delayMs = 80;
  setProgress(true, 4, `Bangumi 补全中文名 0 / ${targets.length}...`);

  const worker = async () => {
    while (cursor < targets.length) {
      const id = targets[cursor++];
      let res = await fetchBgmNameForApp(id);
      if (res.rateLimited) {
        delayMs = Math.min(800, delayMs + 200);
        await new Promise(r => setTimeout(r, 1200));
        res = await fetchBgmNameForApp(id);
      }
      done++;
      if (res.found) {
        found++;
        renderListOnly();
      }
      const pct = Math.max(4, Math.round((done / targets.length) * 100));
      setProgress(true, pct, `Bangumi 补全中文名 ${done} / ${targets.length}（已补 ${found} 款）...`);
      await new Promise(r => setTimeout(r, delayMs));
    }
  };

  await Promise.all([worker(), worker(), worker(), worker()]);
  return found;
}

async function batchFillBgmNames() {
  if (state.isRefreshing) return;
  const allIds = [...new Set([
    ...(state.wishlist.appids || []),
    ...state.folders.flatMap(f => f.appids || []),
  ])];
  let targets = allIds.filter(needsBgmLookup);
  if (!targets.length) {
    // Allow re-checking previously missed English games when user clicks manually
    const retryIds = allIds.filter(id => {
      const g = state.games[id];
      if (!g || g.bgmZh) return false;
      const base = splitBilingualName(g.zh, g.en);
      if (hasCjk(base.zh)) return false;
      const q = (base.en || base.zh || '').trim();
      return q.length >= 2 && !/^App \d+$/i.test(q);
    });
    if (!retryIds.length) {
      showToast('所有游戏都已有中文名啦');
      return;
    }
    if (!confirm(`未查过的游戏已全部处理完。要重新向 Bangumi 查询剩余 ${retryIds.length} 款未命中的游戏吗？`)) return;
    for (const id of retryIds) delete state.games[id].bgmChecked;
    saveGames();
    targets = retryIds;
  }
  closeAllSheets();
  state.isRefreshing = true;
  const btn = $('btn-refresh');
  btn.disabled = true;
  try {
    const found = await runBgmBatch(targets);
    renderListOnly();
    showToast(`补全完成：新增 ${found} 款 Bangumi 中文名`, 3000);
  } finally {
    state.isRefreshing = false;
    btn.disabled = false;
    setTimeout(() => setProgress(false), 400);
  }
}

function renderDetailContent(appid, loadingHist) {
  const ev = evaluateGame(appid);
  const g = ev.game;
  const display = getDisplayName(g);
  const devName = g.dev || g.pub || '';
  $('detail-title').textContent = display.zh || `App ${appid}`;
  const subLines = [];
  if (display.en) subLines.push(`<div class="g-en">${esc(display.en)}</div>`);
  if (devName) subLines.push(`<div class="g-dev">${g.dev ? '开发商：' : '发行商：'}${esc(devName)}</div>`);
  if (!subLines.length) subLines.push(`<div class="g-dev">AppID: ${appid}</div>`);
  $('detail-sub').innerHTML = subLines.join('');

  let badgeHtml = `<span class="badge none">无折扣</span>`;
  if (ev.level === 'new_low') badgeHtml = `<span class="badge new-low">-${ev.curCut}% 新史低</span>`;
  else if (ev.level === 'match_low') badgeHtml = `<span class="badge match-low">-${ev.curCut}% 平史低</span>`;
  else if (ev.level === 'disc') badgeHtml = `<span class="badge disc">-${ev.curCut}% 折扣中</span>`;

  const subRegions = state.config.subRegions;
  const rowsHtml = subRegions.map(cc => {
    const rm = REGION_MAP.get(cc) || { flag: '', name: cc, curr: 'USD' };
    const p = g.prices?.[cc];
    const h = resolveRegionHistLow(g, cc);
    const isBest = ev.cheapCC === cc;
    const isPri = state.config.primaryRegion === cc;

    let curMain = '—';
    let curSub = '';
    if (p) {
      if (p.final === 0) curMain = '免费';
      else if (p.curr !== 'CNY') {
        const cny = toCny(p.final, p.curr);
        curMain = cny != null ? fmtCny(cny) : fmtMoney(p.final, p.curr);
        const localStr = fmtMoney(p.final, p.curr, true);
        curSub = p.disc > 0 ? `-${p.disc}% · ${localStr}` : localStr;
      } else {
        curMain = fmtMoney(p.final, p.curr);
        if (p.disc > 0) curSub = `-${p.disc}%`;
      }
    }

    let lowMain = '—';
    let lowSub = '';
    if (h) {
      const prefix = h.estimated ? '≈' : '';
      if (h.curr !== 'CNY') {
        lowMain = `${prefix}${h.cny != null ? fmtCny(h.cny) : fmtMoney(h.amount, h.curr)}`;
        const localStr = fmtMoney(h.amount, h.curr, true);
        lowSub = h.estimated ? `推算 · ${localStr}` : localStr;
      } else {
        lowMain = `${prefix}${fmtMoney(h.amount, h.curr)}`;
        if (h.estimated) lowSub = '推算';
      }
    }

    const pills = [
      isPri ? '<span class="r-pill pri">主</span>' : '',
      isBest ? '<span class="r-pill best">最低</span>' : '',
    ].join('');

    return `
      <div class="region-row ${isBest ? 'is-best' : ''}">
        <div class="r-name">${rm.flag} ${esc(rm.name)} ${pills}</div>
        <div class="r-col">
          <div class="r-main">${esc(curMain)}</div>
          <div class="r-sub">${esc(curSub)}</div>
        </div>
        <div class="r-col">
          <div class="r-main">${esc(lowMain)}</div>
          <div class="r-sub">${esc(lowSub)}</div>
        </div>
      </div>
    `;
  }).join('');

  const savedCnt = getFoldersForApp(appid).length;
  const dSrcs = getImgCandidates(appid, g, true);
  $('detail-body').innerHTML = `
    <div class="detail-hero">
      <div class="thumb-box detail-img" style="width:128px;height:60px">
        <span>${esc((g.zh || 'STEAM').slice(0, 4))}</span>
        <img src="${esc(dSrcs[0])}" data-srcs="${esc(dSrcs.join('|'))}" data-sidx="0" alt="" onerror="window.__imgFallback(this)">
      </div>
      <div class="detail-meta">
        <div>${badgeHtml} ${ev.expiryStr ? `<span class="expiry" style="margin-left:6px">${esc(ev.expiryStr)} 截止</span>` : ''}</div>
        <div>史低折扣：<b>${ev.lowCut != null ? `-${ev.lowCut}%` : '暂无记录'}</b></div>
        ${display.fromBgm && g.bgmId ? `<div style="font-size:11px;color:var(--dim)">中文名来自 <a href="https://bgm.tv/subject/${g.bgmId}" target="_blank" rel="noopener" style="color:var(--blue-txt);text-decoration:none">Bangumi</a></div>` : ''}
        ${ev.priceRaised ? `<div style="color:var(--amber)">提示：已达史低折扣，但当前原价高于历史最低价</div>` : ''}
      </div>
    </div>

    <div class="detail-sec-head">
      <span>各区价格对比（${subRegions.length} 个区）</span>
      ${loadingHist ? `<span class="detail-status">正在同步各区史低...</span>` : ''}
    </div>
    <div class="r-head">
      <span>区域</span>
      <span>当前价</span>
      <span>史低价</span>
    </div>
    <div class="region-table">${rowsHtml}</div>

    <div class="detail-note">
      史低价优先展示接口记录的真实历史最低成交价；带 <b>≈</b> 表示该接口暂无该区当前币种独立史低记录（如乌/俄/阿/土/港），已自动按「当前原价 × 史低折扣」推算。
    </div>

    <div class="detail-links">
      <button class="btn-sec" id="detail-fav-btn">${savedCnt ? `★ 管理收藏 (${savedCnt})` : '☆ 加入收藏夹'}</button>
      <a class="btn-sec" href="https://store.steampowered.com/app/${appid}/" target="_blank" rel="noopener">Steam 商店</a>
      <a class="btn-pri" href="https://steamdb.info/app/${appid}/" target="_blank" rel="noopener">SteamDB 曲线</a>
    </div>
  `;

  $('detail-fav-btn').addEventListener('click', () => openFolderPicker(appid));
}

// ---------------- Folder Management ----------------

function promptNewFolder() {
  const name = prompt('请输入新收藏夹名称：');
  if (!name || !name.trim()) return;
  const f = { id: `f_${Date.now()}`, name: name.trim().slice(0, 20), appids: [] };
  state.folders.push(f);
  saveFolders();
  state.activeSource = f.id;
  renderAll();
  showToast(`已创建「${f.name}」`);
}

function renameCurrentFolder() {
  const f = state.folders.find(x => x.id === state.activeSource);
  if (!f) return;
  const name = prompt('修改收藏夹名称：', f.name);
  if (!name || !name.trim()) return;
  f.name = name.trim().slice(0, 20);
  saveFolders();
  renderAll();
}

function deleteCurrentFolder() {
  const f = state.folders.find(x => x.id === state.activeSource);
  if (!f) return;
  if (!confirm(`确定删除收藏夹「${f.name}」吗？（不会影响你的 Steam 愿望单）`)) return;
  state.folders = state.folders.filter(x => x.id !== f.id);
  saveFolders();
  state.activeSource = 'wishlist';
  renderAll();
  showToast('已删除收藏夹');
}

function openFolderPicker(appid) {
  state.folderPickerAppid = appid;
  const g = state.games[appid];
  $('folder-sheet-title').textContent = g?.zh ? `收藏：${g.zh}` : '加入收藏夹';
  renderFolderPickerBody(appid);
  openSheet('folder-sheet');
}

function renderFolderPickerBody(appid) {
  const opts = state.folders.map(f => {
    const checked = f.appids.includes(appid);
    return `
      <label class="folder-opt">
        <span class="folder-opt-l">
          <input type="checkbox" data-fid="${esc(f.id)}" ${checked ? 'checked' : ''}>
          <span>${esc(f.name)}</span>
        </span>
        <span style="font-size:12px;color:var(--dim)">${f.appids.length} 款</span>
      </label>
    `;
  }).join('');

  $('folder-sheet-body').innerHTML = `
    ${opts || '<p style="color:var(--dim);font-size:13px">还没有收藏夹，在下方新建一个吧。</p>'}
    <div class="folder-new-row">
      <input type="text" id="new-folder-inline" placeholder="新建收藏夹名称..." maxlength="20">
      <button class="btn-pri" id="btn-create-and-add">新建并加入</button>
    </div>
  `;

  $('folder-sheet-body').querySelectorAll('input[data-fid]').forEach(chk => {
    chk.addEventListener('change', async () => {
      const f = state.folders.find(x => x.id === chk.dataset.fid);
      if (!f) return;
      if (chk.checked) {
        if (!f.appids.includes(appid)) f.appids.push(appid);
        saveFolders();
        renderAll();
        renderSearchResults();
        // Fetch full prices in background if not yet cached
        await ensureGameLoaded(appid);
        renderListOnly();
      } else {
        f.appids = f.appids.filter(id => id !== appid);
        saveFolders();
        renderAll();
        renderSearchResults();
      }
      renderFolderPickerBody(appid);
    });
  });

  $('btn-create-and-add').addEventListener('click', async () => {
    const input = $('new-folder-inline');
    const name = input.value.trim();
    if (!name) return;
    const f = { id: `f_${Date.now()}`, name, appids: [appid] };
    state.folders.push(f);
    saveFolders();
    renderAll();
    renderSearchResults();
    renderFolderPickerBody(appid);
    showToast(`已加入「${name}」`);
    await ensureGameLoaded(appid);
    renderListOnly();
  });
}

function removeFromCurrentFolder(appid) {
  const f = state.folders.find(x => x.id === state.activeSource);
  if (!f) return;
  const idx = f.appids.indexOf(appid);
  if (idx === -1) return;
  f.appids.splice(idx, 1);
  saveFolders();
  renderAll();
  showToast(`已移出「${f.name}」`, 3800, {
    label: '撤销',
    onClick: () => {
      if (!f.appids.includes(appid)) {
        f.appids.splice(Math.min(idx, f.appids.length), 0, appid);
        saveFolders();
        renderAll();
        showToast('已撤销');
      }
    },
  });
}

function toggleExclude(appid) {
  if (state.excluded[appid]) {
    delete state.excluded[appid];
    saveExcluded();
    renderAll();
    showToast('已恢复显示');
  } else {
    state.excluded[appid] = true;
    saveExcluded();
    renderAll();
    showToast('已移入「已排除」', 3800, {
      label: '撤销',
      onClick: () => {
        delete state.excluded[appid];
        saveExcluded();
        renderAll();
        showToast('已撤销');
      },
    });
  }
}

// ---------------- Settings ----------------

function openSettingsSheet() {
  renderSettingsBody();
  openSheet('settings-sheet');
}

function renderSettingsBody() {
  const priOpts = REGION_CATALOG.map(r =>
    `<option value="${r.cc}" ${state.config.primaryRegion === r.cc ? 'selected' : ''}>${r.flag} ${r.name} (${r.curr})</option>`
  ).join('');

  const selectedList = state.config.subRegions.map((cc, idx) => {
    const r = REGION_MAP.get(cc);
    if (!r) return '';
    return `
      <div class="set-region-item">
        <span>${r.flag} ${r.name} <span style="color:var(--dim);font-weight:400;font-size:12px">(${r.curr})</span></span>
        <div class="set-region-btns">
          <button class="tiny-btn" data-rmove="up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''} title="上移">↑</button>
          <button class="tiny-btn" data-rmove="down" data-idx="${idx}" ${idx === state.config.subRegions.length - 1 ? 'disabled' : ''} title="下移">↓</button>
          <button class="tiny-btn del" data-rdel="${cc}" ${state.config.subRegions.length <= 1 ? 'disabled' : ''} title="移除">×</button>
        </div>
      </div>
    `;
  }).join('');

  const avail = REGION_CATALOG.filter(r => !state.config.subRegions.includes(r.cc));
  const addChips = avail.map(r =>
    `<button class="add-r-chip" data-radd="${r.cc}">+ ${r.flag} ${r.short}</button>`
  ).join('');

  const excludedIds = Object.keys(state.excluded).map(Number);
  const excHtml = excludedIds.length
    ? `<div class="excluded-list">${excludedIds.map(id => {
        const name = state.games[id]?.zh || `App ${id}`;
        return `<div class="excluded-item"><span>${esc(name)}</span><button class="link-btn" data-unexc="${id}">恢复</button></div>`;
      }).join('')}</div>`
    : `<div class="set-hint">当前没有已排除的游戏。</div>`;

  $('settings-body').innerHTML = `
    <div class="set-group">
      <label class="set-label" for="set-steamid">SteamID（17位数字）</label>
      <input class="set-input" id="set-steamid" value="${esc(state.config.steamid)}" placeholder="例如 76561198xxxxxxxxx" inputmode="numeric">
      <div class="set-hint">仅保存在你自己的手机本地。愿望单需在 Steam 隐私设置中设为「公开」；不知道 ID 可在 Steam 个人主页网址或 steamid.io 查看。修改后请点右上角刷新。</div>
    </div>

    <div class="set-group">
      <label class="set-label" for="set-bgmtoken">Bangumi Access Token（可选）</label>
      <input class="set-input" id="set-bgmtoken" type="password" value="${esc(state.config.bgmToken || '')}" placeholder="留空仅查全年龄条目" autocomplete="off">
      <div class="set-hint">仅保存在本机。Bangumi 免登录接口会隐藏 R18 / CERO Z 条目（如 CHAOS;CHILD）；如需补全，可在 <a href="https://next.bgm.tv/demo/access-token" target="_blank" rel="noopener" style="color:var(--blue-txt)">next.bgm.tv</a> 免费生成个人令牌填入，然后点下方「Bangumi 补全中文名」。</div>
    </div>

    <div class="set-group">
      <label class="set-label" for="set-primary">主界面显示区</label>
      <select class="set-select" id="set-primary">${priOpts}</select>
      <div class="set-hint">主界面卡片的「当前价」和「史低价」将显示这个区（修改后建议刷新一次）。</div>
    </div>

    <div class="set-group">
      <span class="set-label">子界面显示区（可增删、调序，同时参与最低价区计算）</span>
      <div class="set-region-list">${selectedList}</div>
      ${avail.length ? `<div class="add-region-chips">${addChips}</div>` : ''}
      <div class="set-hint">新添加区域后，请返回主页点「刷新」以拉取新区的价格。</div>
    </div>

    <div class="set-group">
      <span class="set-label">已排除的游戏（${excludedIds.length} 款）</span>
      ${excHtml}
    </div>

    <div class="set-group">
      <span class="set-label">数据备份与缓存</span>
      <div class="set-actions">
        <button class="btn-sec" id="btn-open-bulk-import">批量导入游戏</button>
        <button class="btn-sec" id="btn-fill-bgm">Bangumi 补全中文名</button>
        <button class="btn-sec" id="btn-export">导出备份</button>
        <button class="btn-sec" id="btn-import">导入备份</button>
        <button class="btn-sec" id="btn-copy-folder-ids">复制收藏夹 ID</button>
        <button class="btn-sec" id="btn-reset-regions">恢复默认7区</button>
        <button class="btn-danger" id="btn-clear-wishlist">清空愿望单</button>
        <button class="btn-danger" id="btn-clear-cache">清空价格缓存</button>
      </div>
      <div class="set-hint">备份包含：收藏夹、区域设置、SteamID 与已排除清单。「复制收藏夹 ID」可用于粘贴到 GitHub Secrets 的 EXTRA_APPIDS 做 ntfy 提醒。</div>
    </div>
  `;

  $('set-steamid').addEventListener('change', (e) => {
    const v = e.target.value.trim();
    if (v === state.config.steamid) return;
    if (!v) {
      state.config.steamid = '';
      state.wishlist = { appids: [], updatedAt: null };
      saveConfig();
      saveWishlist();
      renderAll();
      showToast('已清空 SteamID 及本地愿望单');
    } else if (/^\d{10,20}$/.test(v)) {
      state.config.steamid = v;
      state.wishlist = { appids: [], updatedAt: null };
      saveConfig();
      saveWishlist();
      renderAll();
      showToast('SteamID 已更换，请点右上角刷新同步新愿望单');
    } else {
      showToast('请输入有效的 17 位数字 SteamID');
    }
  });

  $('set-bgmtoken').addEventListener('change', (e) => {
    const v = e.target.value.trim();
    if (v === (state.config.bgmToken || '')) return;
    state.config.bgmToken = v;
    saveConfig();
    // Reset previously missed Bangumi checks so they can be retried with the new token
    for (const g of Object.values(state.games)) {
      if (g && !g.bgmZh) delete g.bgmChecked;
    }
    saveGames();
    showToast(v ? 'Token 已保存，请点「Bangumi 补全中文名」重查未命中游戏' : '已清空 Bangumi Token', 3200);
  });

  $('set-primary').addEventListener('change', (e) => {
    state.config.primaryRegion = e.target.value;
    saveConfig();
    renderListOnly();
    showToast(`主区已改为 ${REGION_MAP.get(e.target.value)?.name}`);
  });

  $('settings-body').querySelectorAll('[data-rmove]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      const arr = state.config.subRegions;
      const target = btn.dataset.rmove === 'up' ? idx - 1 : idx + 1;
      if (target < 0 || target >= arr.length) return;
      [arr[idx], arr[target]] = [arr[target], arr[idx]];
      saveConfig();
      renderSettingsBody();
      renderListOnly();
    });
  });

  $('settings-body').querySelectorAll('[data-rdel]').forEach(btn => {
    btn.addEventListener('click', () => {
      const cc = btn.dataset.rdel;
      if (state.config.subRegions.length <= 1) return;
      state.config.subRegions = state.config.subRegions.filter(x => x !== cc);
      saveConfig();
      renderSettingsBody();
      renderListOnly();
    });
  });

  $('settings-body').querySelectorAll('[data-radd]').forEach(btn => {
    btn.addEventListener('click', () => {
      const cc = btn.dataset.radd;
      if (!state.config.subRegions.includes(cc)) {
        state.config.subRegions.push(cc);
        saveConfig();
        renderSettingsBody();
        renderListOnly();
      }
    });
  });

  $('settings-body').querySelectorAll('[data-unexc]').forEach(btn => {
    btn.addEventListener('click', () => {
      delete state.excluded[Number(btn.dataset.unexc)];
      saveExcluded();
      renderSettingsBody();
      renderListOnly();
    });
  });

  $('btn-reset-regions').addEventListener('click', () => {
    state.config.primaryRegion = 'CN';
    state.config.subRegions = [...DEFAULT_SUB_REGIONS];
    saveConfig();
    renderSettingsBody();
    renderListOnly();
    showToast('已恢复默认 7 区');
  });

  $('btn-open-bulk-import').addEventListener('click', () => openBulkImportSheet(state.folders[0]?.id || '__new__'));
  $('btn-fill-bgm').addEventListener('click', batchFillBgmNames);

  $('btn-export').addEventListener('click', async () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      config: state.config,
      folders: state.folders,
      excluded: state.excluded,
    };
    const jsonText = JSON.stringify(payload, null, 2);
    if (window.Capacitor?.isNativePlatform?.()) {
      try {
        await navigator.clipboard.writeText(jsonText);
        showToast('已复制备份 JSON，请粘贴到备忘录保存为 .json 或文本', 3500);
        return;
      } catch {
        prompt('请手动复制以下备份内容：', jsonText);
        return;
      }
    }
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `steam-price-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  $('btn-import').addEventListener('click', () => {
    if (window.Capacitor?.isNativePlatform?.()) {
      const pasted = prompt('请直接粘贴之前复制的备份 JSON 文本：');
      if (pasted && pasted.trim()) applyBackupJson(pasted);
      return;
    }
    $('import-file').click();
  });

  $('btn-copy-folder-ids').addEventListener('click', async () => {
    const ids = [...new Set(state.folders.flatMap(f => f.appids))];
    if (!ids.length) {
      showToast('收藏夹里还没有游戏');
      return;
    }
    const text = ids.join(',');
    try {
      await navigator.clipboard.writeText(text);
      showToast(`已复制 ${ids.length} 个游戏 ID`);
    } catch {
      prompt('请手动复制以下 AppID：', text);
    }
  });

  $('btn-clear-wishlist').addEventListener('click', () => {
    if (!state.wishlist.appids?.length) {
      showToast('愿望单已经是空的');
      return;
    }
    if (!confirm('清空本地同步的愿望单列表？（不会影响你的 Steam 账号、收藏夹和已缓存的价格）')) return;
    state.wishlist = { appids: [], updatedAt: null };
    saveWishlist();
    renderAll();
    showToast('已清空本地愿望单');
  });

  $('btn-clear-cache').addEventListener('click', () => {
    if (!confirm('清空本地价格缓存？（不会删除你的收藏夹和设置）')) return;
    state.games = {};
    state.wishlist.updatedAt = null;
    saveGames();
    saveWishlist();
    renderAll();
    showToast('已清空缓存');
  });
}

// ---------------- Bulk Import (AppID Only) ----------------

const AI_IMPORT_PROMPT = `请帮我联网搜索以下游戏的 Steam 商店页面，从网址 store.steampowered.com/app/数字 中提取真实的 Steam AppID。
要求：
1. 必须联网核实，不要凭记忆猜测；查不到的跳过不要编造。
2. 只保留游戏本体，不要 DLC、原声带(OST)或试玩版。
3. 每行一个，格式严格为：AppID 游戏名（例如：1245620 艾尔登法环），不要加编号、表格或多余说明。

游戏名单如下：
`;

const importState = {
  targetFolderId: '',
  newFolderName: '',
  rawText: '',
  results: [], // { appid, note, valid, game, checked }
  invalidLines: [],
  running: false,
  cancelToken: 0,
};

function parseImportAppIds(raw) {
  const seen = new Set();
  const entries = [];
  const invalidLines = [];

  for (const line of String(raw || '').split(/\r?\n/)) {
    const orig = line.trim();
    if (!orig) continue;
    // Strip leading list numbering like "1. " / "1、" / "1) " / "[1] " / "- " so it's not mistaken for an AppID
    const s = orig.replace(/^\s*(?:\[\d+\]|\d+\s*[.、)\]]|[-*•·—–]+)\s*/, '').trim();
    if (!s) continue;

    let appid = null;
    let note = '';

    const urlMatch = s.match(/https?:\/\/\S*store\.steampowered\.com\/app\/(\d+)\S*/i)
      || s.match(/store\.steampowered\.com\/app\/(\d+)\S*/i);
    if (urlMatch) {
      appid = Number(urlMatch[1]);
      note = s.replace(urlMatch[0], '').replace(/^[\s\-—–:：|·,，()（）]+|[\s\-—–:：|·,，()（）]+$/g, '').trim();
    } else if (/^\d{1,10}$/.test(s)) {
      appid = Number(s);
    } else if (/^(\d{2,10})[\s\-—–:：|·,，]+(.+)$/.test(s)) {
      const m = s.match(/^(\d{2,10})[\s\-—–:：|·,，]+(.+)$/);
      appid = Number(m[1]);
      note = m[2].trim();
    } else if (/^(.+?)[\s\-—–:：|·,，]+(\d{2,10})$/.test(s)) {
      const m = s.match(/^(.+?)[\s\-—–:：|·,，]+(\d{2,10})$/);
      appid = Number(m[2]);
      note = m[1].trim();
    } else {
      invalidLines.push(orig);
      continue;
    }

    if (!Number.isFinite(appid) || appid <= 0) {
      invalidLines.push(orig);
      continue;
    }
    if (seen.has(appid)) continue;
    seen.add(appid);
    entries.push({ appid, note });
  }
  return { entries, invalidLines };
}

function openBulkImportSheet(defaultFolderId) {
  importState.cancelToken++;
  importState.running = false;
  const exists = state.folders.some(f => f.id === defaultFolderId);
  importState.targetFolderId = exists ? defaultFolderId : (state.folders[0]?.id || '__new__');
  renderBulkImportInput();
  openSheet('import-sheet');
}

function renderBulkImportInput() {
  const folderOpts = state.folders.map(f =>
    `<option value="${esc(f.id)}" ${importState.targetFolderId === f.id ? 'selected' : ''}>${esc(f.name)} (${f.appids.length} 款)</option>`
  ).join('');
  const isNew = importState.targetFolderId === '__new__';

  $('import-body').innerHTML = `
    <div class="set-group">
      <label class="set-label" for="imp-folder">导入到收藏夹</label>
      <select class="set-select" id="imp-folder">
        ${folderOpts}
        <option value="__new__" ${isNew ? 'selected' : ''}>+ 新建收藏夹...</option>
      </select>
      <input class="set-input ${isNew ? '' : 'hidden'}" id="imp-new-name" style="margin-top:7px"
        placeholder="输入新收藏夹名称（如：2026必玩合集）" maxlength="20" value="${esc(importState.newFolderName)}">
    </div>

    <div class="set-group">
      <div class="imp-head-row">
        <label class="set-label" for="imp-text">粘贴 Steam AppID（每行一个）</label>
        <button class="link-btn" id="btn-copy-ai-prompt">复制 AI 提示词</button>
      </div>
      <textarea class="imp-textarea" id="imp-text" placeholder="支持以下格式（自动去重）：&#10;1245620&#10;2358720 黑神话：悟空&#10;空洞骑士 - 367520&#10;https://store.steampowered.com/app/1145350/">${esc(importState.rawText)}</textarea>
      <div class="set-hint">同行附带游戏名可在下一步与 Steam 实际封面/名字对照，防止 AI 记错 ID；支持一次导入上百个。</div>
    </div>

    <div class="imp-footer">
      <button class="btn-sec" data-close="import-sheet">取消</button>
      <button class="btn-pri" id="btn-imp-start">校验并预览</button>
    </div>
  `;

  $('imp-folder').addEventListener('change', (e) => {
    importState.targetFolderId = e.target.value;
    $('imp-new-name').classList.toggle('hidden', e.target.value !== '__new__');
    if (e.target.value === '__new__') $('imp-new-name').focus();
  });
  $('imp-new-name').addEventListener('input', (e) => { importState.newFolderName = e.target.value; });
  $('imp-text').addEventListener('input', (e) => { importState.rawText = e.target.value; });
  $('btn-copy-ai-prompt').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(AI_IMPORT_PROMPT);
      showToast('已复制提示词，发给联网 AI 并贴上游戏名单即可');
    } catch {
      prompt('请手动复制以下提示词：', AI_IMPORT_PROMPT);
    }
  });
  $('import-body').querySelector('[data-close]').addEventListener('click', closeAllSheets);
  $('btn-imp-start').addEventListener('click', runBulkVerify);
}

async function runBulkVerify() {
  if (importState.targetFolderId === '__new__' && !importState.newFolderName.trim()) {
    showToast('请先输入新收藏夹名称');
    $('imp-new-name')?.focus();
    return;
  }
  const { entries, invalidLines } = parseImportAppIds(importState.rawText);
  if (!entries.length) {
    showToast('未识别到有效的 Steam AppID（请每行粘贴一个数字 ID 或 Steam 链接）', 3000);
    $('imp-text')?.focus();
    return;
  }

  const token = ++importState.cancelToken;
  importState.running = true;
  importState.invalidLines = invalidLines;
  importState.results = entries.map(e => ({
    appid: e.appid,
    note: e.note,
    valid: false,
    game: null,
    checked: false,
  }));

  $('import-body').innerHTML = `
    <div class="empty" style="padding:36px 12px">
      <h3>正在向 Steam 校验 AppID...</h3>
      <p id="imp-prog-sub">0 / ${entries.length}</p>
      <div class="progress-track" style="max-width:280px;margin:12px auto 0;background:var(--line)">
        <div class="progress-bar" id="imp-prog-bar" style="width:0%;background:var(--blue)"></div>
      </div>
      <button class="btn-sec" id="btn-imp-cancel" style="margin-top:16px">取消</button>
    </div>
  `;
  $('btn-imp-cancel').addEventListener('click', () => {
    importState.cancelToken++;
    importState.running = false;
    renderBulkImportInput();
  });

  const existingFolder = state.folders.find(f => f.id === importState.targetFolderId);
  const existingSet = new Set(existingFolder ? existingFolder.appids : []);
  const infoMap = new Map();
  const BATCH = 50;
  let done = 0;

  try {
    for (let i = 0; i < entries.length; i += BATCH) {
      if (token !== importState.cancelToken) return;
      const chunk = entries.slice(i, i + BATCH).map(e => e.appid);
      const r = await fetch('/api/prices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appids: chunk, regions: ['CN'], primaryRegion: 'CN' }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      for (const [idStr, item] of Object.entries(j.items || {})) {
        infoMap.set(Number(idStr), item);
      }
      done += chunk.length;
      const sub = $('imp-prog-sub');
      const bar = $('imp-prog-bar');
      if (sub) sub.textContent = `${done} / ${entries.length}`;
      if (bar) bar.style.width = `${Math.round((done / entries.length) * 100)}%`;
    }
  } catch (e) {
    if (token !== importState.cancelToken) return;
    showToast(`校验失败：${e.message}`);
    importState.running = false;
    renderBulkImportInput();
    return;
  }

  if (token !== importState.cancelToken) return;
  for (const row of importState.results) {
    const info = infoMap.get(row.appid);
    const hasName = info && info.zh && info.zh !== `App ${row.appid}`;
    const hasData = info && (info.prices?.CN || info.prices?._US_REF || info.isFree || info.isComingSoon || info.img);
    if (hasName || hasData) {
      row.valid = true;
      row.game = info;
      row.checked = !existingSet.has(row.appid);
    }
  }
  importState.running = false;
  renderBulkImportResults();
}

function renderBulkImportResults() {
  const existingFolder = state.folders.find(f => f.id === importState.targetFolderId);
  const existingSet = new Set(existingFolder ? existingFolder.appids : []);
  const folderLabel = importState.targetFolderId === '__new__'
    ? `新建「${importState.newFolderName.trim()}」`
    : `「${existingFolder?.name || ''}」`;

  const validCnt = importState.results.filter(r => r.valid).length;
  const badCnt = importState.results.length - validCnt;
  const checkedCnt = importState.results.filter(r => r.checked && r.valid).length;

  // Put invalid rows first so user notices immediately
  const ordered = importState.results
    .map((r, idx) => ({ r, idx }))
    .sort((a, b) => Number(a.r.valid) - Number(b.r.valid));

  const rowsHtml = ordered.map(({ r, idx }) => {
    if (!r.valid) {
      return `<div class="imp-row miss">无效 AppID：<b>${r.appid}</b>${r.note ? `（原：${esc(r.note)}）` : ''} — Steam 无此游戏</div>`;
    }
    const g = r.game;
    const d = splitBilingualName(g.zh, g.en);
    const isDup = existingSet.has(r.appid);
    const src = g.img || getImgCandidates(r.appid)[0];
    const subParts = [d.en, `ID: ${r.appid}`, isDup ? '已在收藏夹' : ''].filter(Boolean);
    return `
      <label class="imp-row ${isDup ? 'dup' : ''}">
        <input type="checkbox" data-iidx="${idx}" ${r.checked ? 'checked' : ''} ${isDup ? 'disabled' : ''}>
        <img class="imp-thumb" src="${esc(src)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
        <div class="imp-info">
          ${r.note ? `<div class="imp-orig">原标注：${esc(r.note)}</div>` : ''}
          <div class="imp-name">${esc(d.zh)}</div>
          <div class="imp-sub">${esc(subParts.join(' · '))}</div>
        </div>
      </label>
    `;
  }).join('');

  const skippedHtml = importState.invalidLines.length
    ? `<div class="set-hint" style="margin-bottom:10px;color:var(--amber)">已忽略 ${importState.invalidLines.length} 行不含 AppID 的文本：${esc(importState.invalidLines.slice(0, 5).join(' / '))}${importState.invalidLines.length > 5 ? ' ...' : ''}</div>`
    : '';

  $('import-body').innerHTML = `
    <div class="imp-summary">
      <span>目标：<b>${esc(folderLabel)}</b> · 有效 <b>${validCnt}</b>${badCnt ? ` · 无效 <b style="color:var(--red)">${badCnt}</b>` : ''}</span>
      <span style="display:flex;gap:10px">
        <button class="link-btn" id="btn-imp-all">全选</button>
        <button class="link-btn" id="btn-imp-none">全不选</button>
      </span>
    </div>
    ${skippedHtml}
    <div class="imp-list">${rowsHtml}</div>
    <div class="imp-footer">
      <button class="btn-sec" id="btn-imp-back">返回修改</button>
      <button class="btn-pri" id="btn-imp-confirm" ${checkedCnt === 0 ? 'disabled' : ''}>确认导入 (${checkedCnt})</button>
    </div>
  `;

  $('import-body').querySelectorAll('[data-iidx]').forEach(chk => {
    chk.addEventListener('change', () => {
      importState.results[Number(chk.dataset.iidx)].checked = chk.checked;
      const n = importState.results.filter(r => r.checked && r.valid).length;
      const btn = $('btn-imp-confirm');
      btn.textContent = `确认导入 (${n})`;
      btn.disabled = n === 0;
    });
  });

  $('btn-imp-all').addEventListener('click', () => {
    for (const r of importState.results) {
      if (r.valid && !existingSet.has(r.appid)) r.checked = true;
    }
    renderBulkImportResults();
  });

  $('btn-imp-none').addEventListener('click', () => {
    for (const r of importState.results) r.checked = false;
    renderBulkImportResults();
  });

  $('btn-imp-back').addEventListener('click', renderBulkImportInput);
  $('btn-imp-confirm').addEventListener('click', confirmBulkImport);
}

async function confirmBulkImport() {
  const picked = importState.results.filter(r => r.checked && r.valid);
  const newIds = [...new Set(picked.map(r => r.appid))];
  if (!newIds.length) return;

  let folder;
  if (importState.targetFolderId === '__new__') {
    const name = importState.newFolderName.trim().slice(0, 20) || '新收藏夹';
    folder = { id: `f_${Date.now()}`, name, appids: [] };
    state.folders.push(folder);
  } else {
    folder = state.folders.find(f => f.id === importState.targetFolderId);
  }
  if (!folder) return;

  let added = 0;
  for (const r of picked) {
    const id = r.appid;
    if (r.game && !state.games[id]) {
      state.games[id] = { ...r.game, prices: r.game.prices || {}, histByRegion: r.game.histByRegion || {} };
    }
    if (!folder.appids.includes(id)) {
      folder.appids.push(id);
      added++;
    }
  }
  saveFolders();
  saveGames();

  state.activeSource = folder.id;
  importState.rawText = '';
  importState.newFolderName = '';
  closeAllSheets();
  renderAll();

  const needRegions = getActiveRegions();
  const toFetch = newIds.filter(id => {
    const g = state.games[id];
    return !g || !g.prices || needRegions.some(cc => !(cc in g.prices));
  });

  if (!toFetch.length) {
    showToast(`已导入 ${added} 款到「${folder.name}」`);
    return;
  }

  showToast(`已导入 ${added} 款，正在拉取多区价格...`);
  try {
    await fetchFx();
    setProgress(true, 10, `正在拉取导入游戏价格 0 / ${toFetch.length}...`);
    await fetchPricesBatch(toFetch, (done, total) => {
      setProgress(true, 10 + Math.round((done / total) * 88), `正在拉取导入游戏价格 ${done} / ${total}...`);
    });
    renderAll();
    const bgmTargets = newIds.filter(needsBgmLookup);
    if (bgmTargets.length) {
      await runBgmBatch(bgmTargets);
      renderListOnly();
    }
    showToast(`「${folder.name}」价格已同步完成`);
  } catch (e) {
    showToast(`导入成功，但拉价失败：${e.message}`);
  } finally {
    setTimeout(() => setProgress(false), 350);
  }
}

// ---------------- Init & Events ----------------

function bindGlobalEvents() {
  $('btn-refresh').addEventListener('click', refreshCurrent);
  $('btn-theme').addEventListener('click', () => {
    state.config.theme = state.config.theme === 'dark' ? 'light' : 'dark';
    saveConfig();
    applyTheme();
  });
  $('btn-settings').addEventListener('click', openSettingsSheet);

  // Global search
  const sInput = $('global-search-input');
  const sClear = $('global-search-clear');
  sInput.addEventListener('input', () => {
    sClear.classList.toggle('hidden', !sInput.value);
    if (!sInput.value.trim()) $('search-panel').classList.add('hidden');
  });
  sInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(searchTimer);
      runGlobalSearch();
    }
  });
  $('global-search-btn').addEventListener('click', runGlobalSearch);
  sClear.addEventListener('click', () => {
    sInput.value = '';
    sClear.classList.add('hidden');
    $('search-panel').classList.add('hidden');
    sInput.focus();
  });
  $('search-panel-close').addEventListener('click', () => {
    $('search-panel').classList.add('hidden');
  });

  // Group-by-cheapest toggle
  $('btn-group-cheapest').addEventListener('click', () => {
    state.groupByCheapest = !state.groupByCheapest;
    renderListOnly();
  });

  // Sort (price / discount)
  document.querySelectorAll('#sort-group .sort-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const s = btn.dataset.sort;
      if (state.sort === s) {
        state.sortDir = state.sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        state.sort = s;
        state.sortDir = s === 'discount' ? 'desc' : 'asc';
      }
      renderListOnly();
    });
  });

  // Back to top
  const backTopBtn = $('btn-back-top');
  window.addEventListener('scroll', () => {
    backTopBtn.classList.toggle('hidden', window.scrollY < 260);
  }, { passive: true });
  backTopBtn.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Hide excluded
  $('chk-hide-excluded').addEventListener('change', (e) => {
    state.config.hideExcluded = e.target.checked;
    saveConfig();
    renderListOnly();
  });

  // Local list filter
  const lBtn = $('btn-local-filter');
  const lWrap = $('local-filter-wrap');
  const lInput = $('local-filter-input');
  const lClear = $('local-filter-clear');
  lBtn.addEventListener('click', () => {
    const opening = lWrap.classList.contains('hidden');
    lWrap.classList.toggle('hidden', !opening);
    lBtn.classList.toggle('active', opening);
    if (opening) lInput.focus();
    else {
      lInput.value = '';
      state.localQuery = '';
      lClear.classList.add('hidden');
      renderListOnly();
    }
  });
  lInput.addEventListener('input', () => {
    state.localQuery = lInput.value;
    lClear.classList.toggle('hidden', !lInput.value);
    renderListOnly();
  });
  lClear.addEventListener('click', () => {
    lInput.value = '';
    state.localQuery = '';
    lClear.classList.add('hidden');
    renderListOnly();
    lInput.focus();
  });

  // Sheets close
  $('backdrop').addEventListener('click', closeAllSheets);
  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', closeAllSheets);
  });

  // Import backup
  $('import-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    applyBackupJson(await file.text());
  });
}

function applyBackupJson(text) {
  try {
    const data = JSON.parse(text);
    if (data.config) {
      state.config = { ...state.config, ...data.config };
      saveConfig();
    }
    if (Array.isArray(data.folders)) {
      state.folders = data.folders;
      saveFolders();
    }
    if (data.excluded && typeof data.excluded === 'object') {
      state.excluded = data.excluded;
      saveExcluded();
    }
    applyTheme();
    state.activeSource = 'wishlist';
    renderAll();
    renderSettingsBody();
    showToast('备份导入成功');
  } catch {
    showToast('备份文件格式无效');
  }
}

function syncHeaderHeight() {
  const h = document.querySelector('.header')?.offsetHeight || 102;
  document.documentElement.style.setProperty('--header-h', `${h}px`);
}

function registerSW() {
  if (window.Capacitor?.isNativePlatform?.()) return;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}

loadState();
applyTheme();
bindGlobalEvents();
syncHeaderHeight();
if (window.ResizeObserver) {
  const hdr = document.querySelector('.header');
  if (hdr) new ResizeObserver(syncHeaderHeight).observe(hdr);
}
window.addEventListener('resize', syncHeaderHeight, { passive: true });
renderAll();
registerSW();
