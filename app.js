// Steam Price Tracker PWA - Frontend Logic

const REGION_CATALOG = [
  // 默认 7 区
  { cc: 'CN', name: '中国区', short: '国区', flag: '🇨🇳', curr: 'CNY', symbol: '¥' },
  { cc: 'UA', name: '乌克兰区', short: '乌区', flag: '🇺🇦', curr: 'UAH', symbol: '₴' },
  { cc: 'IN', name: '印度区', short: '印区', flag: '🇮🇳', curr: 'INR', symbol: '₹' },
  { cc: 'ID', name: '印尼区', short: '印尼', flag: '🇮🇩', curr: 'IDR', symbol: 'Rp' },
  { cc: 'RU', name: '俄罗斯区', short: '俄区', flag: '🇷🇺', curr: 'RUB', symbol: '₽' },
  { cc: 'AR', name: '阿根廷区', short: '阿区', flag: '🇦🇷', curr: 'USD', symbol: '$' },
  { cc: 'TR', name: '土耳其区', short: '土区', flag: '🇹🇷', curr: 'USD', symbol: '$' },
  // 港台
  { cc: 'HK', name: '香港区', short: '港区', flag: '🇭🇰', curr: 'HKD', symbol: 'HK$' },
  { cc: 'TW', name: '台湾区', short: '台区', flag: '🇹🇼', curr: 'TWD', symbol: 'NT$' },
  // 第一梯队低价区
  { cc: 'PK', name: '巴基斯坦', short: '巴基', flag: '🇵🇰', curr: 'USD', symbol: '$' },
  { cc: 'UZ', name: '乌兹别克', short: '乌兹', flag: '🇺🇿', curr: 'USD', symbol: '$' },
  { cc: 'ZA', name: '南非区', short: '南非', flag: '🇿🇦', curr: 'ZAR', symbol: 'R' },
  { cc: 'PH', name: '菲律宾区', short: '菲区', flag: '🇵🇭', curr: 'PHP', symbol: '₱' },
  { cc: 'CL', name: '智利区', short: '智利', flag: '🇨🇱', curr: 'CLP', symbol: 'CLP$' },
  { cc: 'CO', name: '哥伦比亚', short: '哥区', flag: '🇨🇴', curr: 'COP', symbol: 'COL$' },
  // 第二梯队低价区
  { cc: 'MY', name: '马来西亚', short: '马区', flag: '🇲🇾', curr: 'MYR', symbol: 'RM' },
  { cc: 'TH', name: '泰国区', short: '泰区', flag: '🇹🇭', curr: 'THB', symbol: '฿' },
  { cc: 'PE', name: '秘鲁区', short: '秘鲁', flag: '🇵🇪', curr: 'PEN', symbol: 'S/.' },
  { cc: 'MX', name: '墨西哥区', short: '墨区', flag: '🇲🇽', curr: 'MXN', symbol: 'Mex$' },
  { cc: 'CR', name: '哥斯达黎加', short: '哥斯', flag: '🇨🇷', curr: 'CRC', symbol: '₡' },
];
const REGION_MAP = new Map(REGION_CATALOG.map(r => [r.cc, r]));
const DEFAULT_SUB_REGIONS = ['CN', 'UA', 'IN', 'ID', 'PK', 'UZ', 'ZA'];
const DEFAULT_STEAM_ID = '';

const FALLBACK_FX = {
  USD: 1, CNY: 7.20, UAH: 42.0, INR: 85.0, IDR: 16200, RUB: 90.0,
  HKD: 7.78, TWD: 32.5, ZAR: 18.2, PHP: 58.0, CLP: 960.0, COP: 4300.0,
  MYR: 4.45, THB: 34.5, PEN: 3.75, MXN: 20.2, CRC: 510.0,
};

const STORAGE_KEYS = {
  config: 'sp_config_v1',
  folders: 'sp_folders_v1',
  excluded: 'sp_excluded_v1',
  wishlist: 'sp_wishlist_v1',
  games: 'sp_games_v1',
  history: 'sp_history_v1',
  fx: 'sp_fx_v1',
};

const state = {
  config: {
    steamid: DEFAULT_STEAM_ID,
    bgmToken: '',
    itadKey: '',
    primaryRegion: 'CN',
    subRegions: [...DEFAULT_SUB_REGIONS],
    theme: 'light',
    hideExcluded: true,
  },
  folders: [{ id: 'f_default', name: '想买清单', appids: [] }],
  excluded: {},
  wishlist: { appids: [], updatedAt: null },
  games: {},
  history: {}, // { [appid]: { country, currency, points, fetchedAt, stats } }
  historyErr: {}, // in-memory last error per appid (auth/rate-limit/network)
  fx: { rates: { ...FALLBACK_FX }, updatedAt: null },

  activeSource: 'wishlist', // 'wishlist' | '__excluded__' | folder.id
  filter: 'all',            // 'all' | 'none' | 'discount' | 'normal_low' | 'low' | 'new_low'
  groupByCheapest: false,   // independent toggle: group games by cheapest current-price region
  sort: 'discount',         // 'price' | 'discount'
  sortDir: 'desc',          // 'asc' | 'desc'
  chartRange: '1y',         // '6m' | '1y' | '2y' | 'all'
  chartMode: 'price',       // 'price' | 'cut'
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
  state.history = loadJson(STORAGE_KEYS.history, {});
  const fx = loadJson(STORAGE_KEYS.fx, null);
  if (fx?.rates?.CNY) state.fx = { ...fx, rates: { ...FALLBACK_FX, ...fx.rates } };
}

function saveConfig() { saveJson(STORAGE_KEYS.config, state.config); }
function saveFolders() { saveJson(STORAGE_KEYS.folders, state.folders); }
function saveExcluded() { saveJson(STORAGE_KEYS.excluded, state.excluded); }
function saveWishlist() { saveJson(STORAGE_KEYS.wishlist, state.wishlist); }
function saveGames() { saveJson(STORAGE_KEYS.games, state.games); }
function saveHistory() {
  saveJson(STORAGE_KEYS.history, state.history);
}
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
  const zeroDec = ['JPY', 'KRW', 'IDR', 'VND', 'KZT', 'TWD', 'CLP', 'COP', 'CRC'].includes(curr);
  const symMap = {
    CNY: '¥', USD: '$', UAH: '₴', INR: '₹', IDR: 'Rp', RUB: '₽',
    HKD: 'HK$', TWD: 'NT$', ZAR: 'R', PHP: '₱', CLP: 'CLP$', COP: 'COL$',
    MYR: 'RM', THB: '฿', PEN: 'S/.', MXN: 'Mex$', CRC: '₡',
    JPY: '¥', GBP: '£',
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
  const histStats = state.history[appid]?.stats || null;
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
    } else if (histStats?.hasSpecial && histStats.normalLowCut != null && maxCut >= histStats.normalLowCut) {
      // Below a rare/one-off special low, but matches/beats the recurring regular low
      level = 'normal_low';
      levelLabel = '常规史低';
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
    normal_low: visible.filter(x => x.level === 'normal_low').length,
    low: visible.filter(x => x.level === 'match_low' || x.level === 'new_low').length,
    new_low: visible.filter(x => x.level === 'new_low').length,
  };
  const defs = [
    { key: 'all', label: '全部', cls: '' },
    { key: 'none', label: '无折扣', cls: '' },
    { key: 'discount', label: '当前折扣', cls: 'c-disc' },
    { key: 'normal_low', label: '常规史低', cls: 'c-norm' },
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
  else if (level === 'normal_low') badgeHtml = `<span class="badge norm-low">-${curCut}% 常规史低</span>`;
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
  else if (state.filter === 'normal_low') items = items.filter(x => x.level === 'normal_low');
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
    const rank = { new_low: 4, match_low: 3, normal_low: 2, disc: 1, none: 0 };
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
  let histDirty = false;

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
      // Append today's price change to cached ITAD history locally (0 extra ITAD requests)
      const hc = state.history[id];
      if (hc && Array.isArray(hc.points) && hc.points.length) {
        const refCC = hc.country || primary;
        const p = state.games[id].prices?.[refCC] || (refCC === 'US' ? state.games[id].prices?._US_REF : null) || state.games[id].prices?.[primary];
        if (p && p.final != null && p.orig != null) {
          const last = hc.points[hc.points.length - 1];
          const sameCurr = !hc.currency || hc.currency === p.curr;
          const nextPrice = sameCurr ? p.final : last[1];
          const nextReg = sameCurr ? p.orig : last[2];
          if (last[3] !== p.disc || (sameCurr && (last[1] !== nextPrice || last[2] !== nextReg))) {
            hc.points.push([Date.now(), nextPrice, nextReg, p.disc]);
            hc.stats = analyzeHistory(hc.points);
            histDirty = true;
          }
        }
      }
    }
    done += chunk.length;
    if (onProgress) onProgress(done, appids.length);
  }
  saveGames();
  if (histDirty) saveHistory();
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
    fetchHistoryForApp(appid, false),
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
  else if (ev.level === 'normal_low') badgeHtml = `<span class="badge norm-low">-${ev.curCut}% 常规史低</span>`;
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

    <div class="chart-section" id="detail-chart-section"></div>

    <div class="detail-links">
      <button class="btn-sec" id="detail-fav-btn">${savedCnt ? `★ 管理收藏 (${savedCnt})` : '☆ 加入收藏夹'}</button>
      <a class="btn-sec" href="https://store.steampowered.com/app/${appid}/" target="_blank" rel="noopener">Steam 商店</a>
      <a class="btn-pri" href="https://steamdb.info/app/${appid}/" target="_blank" rel="noopener">SteamDB 曲线</a>
    </div>
  `;

  $('detail-fav-btn').addEventListener('click', () => openFolderPicker(appid));
  renderPriceChart(appid, loadingHist);
}

// ---------------- Price History & Regular Low (ITAD) ----------------

// Rule B: maxCut is treated as a rare/special one-off low if:
//   - it appeared only once (count === 1), AND
//   - (more than 180 days ago OR followed by >= 2 smaller sales).
// Then the best recurring cut (count >= 2, or second-highest cut) becomes `normalLowCut` ("常规史低").
function analyzeHistory(points) {
  if (!Array.isArray(points) || !points.length) return null;
  const sales = []; // merged independent discount events: { cut, startMs, endMs }
  let cur = null;
  for (let i = 0; i < points.length; i++) {
    const [ts, , , cutRaw] = points[i];
    const cut = Number(cutRaw || 0);
    if (cut > 0) {
      if (cur && cur.cut === cut && (ts - cur.endMs) <= 45 * 86400 * 1000) {
        cur.endMs = ts;
      } else {
        if (cur) sales.push(cur);
        cur = { cut, startMs: ts, endMs: ts };
      }
    } else if (cur) {
      // Returned to full price between sales
      cur.endMs = ts;
      sales.push(cur);
      cur = null;
    }
  }
  if (cur) {
    cur.endMs = Math.max(cur.endMs, Date.now());
    sales.push(cur);
  }
  if (!sales.length) return { hasSpecial: false, maxCut: 0, maxCount: 0, normalLowCut: null, salesCount: 0 };

  const countByCut = new Map();
  let maxCut = 0;
  for (const s of sales) {
    countByCut.set(s.cut, (countByCut.get(s.cut) || 0) + 1);
    if (s.cut > maxCut) maxCut = s.cut;
  }
  const maxSales = sales.filter(s => s.cut === maxCut);
  const maxCount = maxSales.length;
  const maxLast = maxSales[maxSales.length - 1];
  const daysSinceMax = (Date.now() - maxLast.endMs) / (86400 * 1000);
  const laterSmallerCount = sales.filter(s => s.startMs > maxLast.startMs && s.cut < maxCut).length;

  const isSpecial = maxCount === 1 && (daysSinceMax > 180 || laterSmallerCount >= 2);
  let normalLowCut = null;
  let normalLowCount = 0;
  if (isSpecial) {
    const otherCuts = [...countByCut.keys()].filter(c => c < maxCut && c > 0).sort((a, b) => b - a);
    const recurring = otherCuts.find(c => (countByCut.get(c) || 0) >= 2);
    normalLowCut = recurring != null ? recurring : (otherCuts[0] ?? null);
    if (normalLowCut != null) normalLowCount = countByCut.get(normalLowCut) || 0;
  }

  return {
    hasSpecial: isSpecial && normalLowCut != null,
    specialLowCut: isSpecial && normalLowCut != null ? maxCut : null,
    specialLowDate: isSpecial && normalLowCut != null ? new Date(maxLast.startMs).toISOString().slice(0, 10) : null,
    normalLowCut,
    normalLowCount,
    maxCut,
    maxCount,
    salesCount: sales.length,
  };
}

const ITAD_FALLBACK_ONLY = new Set(['UA', 'RU', 'AR', 'TR', 'HK', 'PK', 'UZ']);
const effectiveItadCC = (cc) => ITAD_FALLBACK_ONLY.has(cc) ? 'US' : cc;

async function fetchHistoryForApp(appid, force = false) {
  const key = (state.config.itadKey || '').trim();
  if (!key) return { needKey: true };
  const primary = state.config.primaryRegion;
  const effCC = effectiveItadCC(primary);
  const cached = state.history[appid];
  const savedUuid = cached?.uuid || state.games[appid]?.itadUuid || '';
  if (!force && cached && cached.fetchedAt && effectiveItadCC(cached.reqCC || cached.country) === effCC) {
    return { cached: true, found: cached.points?.length > 0 };
  }
  const uuidParam = savedUuid ? `&uuid=${encodeURIComponent(savedUuid)}` : '';
  try {
    const r = await fetch(`/api/history?appid=${appid}&cc=${encodeURIComponent(primary)}${uuidParam}`, {
      headers: { 'x-itad-key': key },
    });
    if (!r.ok) return { error: `HTTP ${r.status}`, rateLimited: r.status === 429 };
    const j = await r.json();
    // Persist discovered UUID even if subsequent history fetch hits 429
    if (j.uuid && state.games[appid]) {
      state.games[appid].itadUuid = j.uuid;
      saveGames();
    }
    if (j.authError) {
      state.historyErr[appid] = j.error || 'ITAD API Key 无效，请在设置中检查';
      return { authError: true, error: state.historyErr[appid] };
    }
    if (j.rateLimited) {
      state.historyErr[appid] = 'ITAD 限流（100次/5分钟），请 5 分钟后再点重试';
      return { rateLimited: true };
    }
    if (j.error) {
      state.historyErr[appid] = `加载失败：${j.error}`;
      return { error: j.error };
    }

    delete state.historyErr[appid];
    const points = Array.isArray(j.points) ? j.points : [];
    const stats = analyzeHistory(points);
    state.history[appid] = {
      uuid: j.uuid || savedUuid || '',
      reqCC: effCC,
      country: j.country || effCC,
      currency: j.currency || null,
      points,
      stats,
      fetchedAt: Date.now(),
    };
    saveHistory();
    return { found: points.length > 0, stats };
  } catch (e) {
    return { error: e.message };
  }
}

async function batchSyncHistory() {
  if (state.isRefreshing) return;
  const key = (state.config.itadKey || '').trim();
  if (!key) {
    showToast('请先在上方填入 ITAD API Key');
    $('set-itadkey')?.focus();
    return;
  }
  const allIds = [...new Set([
    ...(state.wishlist.appids || []),
    ...state.folders.flatMap(f => f.appids || []),
  ])];
  const effCC = effectiveItadCC(state.config.primaryRegion);
  const isStale = (id) => {
    const c = state.history[id];
    return !c || !c.fetchedAt || effectiveItadCC(c.reqCC || c.country) !== effCC;
  };

  // Priority 1: only games currently discounted & NOT already new/match hist low (only these can become "常规史低")
  const discCandidates = allIds.filter(id => {
    if (!isStale(id)) return false;
    const ev = evaluateGame(id);
    return ev.curCut > 0 && ev.level !== 'new_low' && ev.level !== 'match_low';
  });

  let targets = discCandidates;
  let modeLabel = '打折游戏';
  if (!targets.length) {
    const otherStale = allIds.filter(isStale);
    if (!otherStale.length) {
      if (!confirm(`全部 ${allIds.length} 款游戏都已缓存历史曲线。\n要强制刷新当前打折游戏的最新曲线吗？（否则保持现有缓存即可）`)) return;
      const forceDisc = allIds.filter(id => evaluateGame(id).curCut > 0).slice(0, 40);
      if (!forceDisc.length) {
        showToast('当前没有正在打折的游戏');
        return;
      }
      targets = forceDisc;
      modeLabel = '打折游戏';
    } else {
      const batchSize = Math.min(40, otherStale.length);
      if (!confirm(`当前打折游戏均已同步。\nITAD 免费限额为 100 次 / 5 分钟，是否继续同步其余未缓存游戏（本次最多 ${batchSize} 款，剩余 ${otherStale.length} 款）？`)) return;
      targets = otherStale.slice(0, batchSize);
      modeLabel = '历史曲线';
    }
  } else if (targets.length > 40) {
    targets = targets.slice(0, 40);
  }

  closeAllSheets();
  state.isRefreshing = true;
  const btn = $('btn-refresh');
  btn.disabled = true;
  let done = 0;
  let okCnt = 0;
  let cursor = 0;
  let stopReason = null;
  setProgress(true, 4, `同步 ITAD ${modeLabel} 0 / ${targets.length}...`);

  const worker = async () => {
    while (cursor < targets.length && !stopReason) {
      const id = targets[cursor++];
      const res = await fetchHistoryForApp(id, true);
      if (res.authError) {
        stopReason = res.error || 'ITAD API Key 无效，已停止同步';
        return;
      }
      if (res.rateLimited) {
        stopReason = `已触发 ITAD 限流（100次/5分钟），已保存 ${okCnt} 款，请 5 分钟后再点继续`;
        return;
      }
      if (res.found) okCnt++;
      done++;
      const pct = Math.max(4, Math.round((done / targets.length) * 100));
      setProgress(true, pct, `同步 ITAD ${modeLabel} ${done} / ${targets.length}（有效 ${okCnt} 款）...`);
      await new Promise(r => setTimeout(r, 300));
    }
  };

  try {
    await Promise.all([worker(), worker()]);
    renderListOnly();
    if (stopReason) {
      showToast(stopReason, 4500);
    } else {
      const normCnt = allIds.filter(id => evaluateGame(id).level === 'normal_low').length;
      showToast(`同步完成：有效 ${okCnt} / ${targets.length} 款${normCnt ? `（当前常规史低 ${normCnt} 款）` : ''}`, 3500);
    }
  } finally {
    state.isRefreshing = false;
    btn.disabled = false;
    setTimeout(() => setProgress(false), 400);
  }
}

function fmtDateFull(ms) {
  const d = new Date(ms);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function fmtDateShort(ms) {
  const d = new Date(ms);
  const pad = n => String(n).padStart(2, '0');
  return `${String(d.getFullYear()).slice(2)}/${pad(d.getMonth() + 1)}`;
}

function renderPriceChart(appid, loading) {
  const box = $('detail-chart-section');
  if (!box) return;
  const key = (state.config.itadKey || '').trim();
  if (!key) {
    box.innerHTML = `
      <div class="chart-empty">
        <div style="margin-bottom:8px">填入免费的 <b>ITAD API Key</b> 即可在此查看价格时间图，并启用「常规史低」分类。</div>
        <button class="btn-sec" id="btn-chart-goto-set" style="font-size:12px;padding:6px 12px">去设置填写</button>
      </div>
    `;
    $('btn-chart-goto-set')?.addEventListener('click', () => {
      openSettingsSheet();
      setTimeout(() => $('set-itadkey')?.focus(), 180);
    });
    return;
  }

  const cached = state.history[appid];
  if (!cached && loading) {
    box.innerHTML = `<div class="chart-empty">正在加载历史价格时间图...</div>`;
    return;
  }
  if (!cached || !cached.points?.length) {
    const errMsg = state.historyErr[appid];
    if (errMsg) {
      box.innerHTML = `
        <div class="chart-empty" style="color:var(--red)">
          <div style="margin-bottom:8px">${esc(errMsg)}</div>
          <button class="btn-sec" id="btn-chart-retry" style="font-size:12px;padding:5px 12px">重试</button>
        </div>
      `;
      $('btn-chart-retry')?.addEventListener('click', async () => {
        delete state.historyErr[appid];
        box.innerHTML = `<div class="chart-empty">正在加载历史价格时间图...</div>`;
        await fetchHistoryForApp(appid, true);
        renderPriceChart(appid, false);
        renderListOnly();
      });
    } else {
      box.innerHTML = `<div class="chart-empty">ITAD 暂无该游戏的 Steam 历史价格记录。</div>`;
    }
    return;
  }

  const g = state.games[appid] || {};
  const primaryCC = state.config.primaryRegion;
  const pMeta = REGION_MAP.get(primaryCC) || { short: primaryCC, curr: 'CNY' };
  const primaryP = g.prices?.[primaryCC];
  const exactCurrency = cached.currency === pMeta.curr;
  const isPriceMode = state.chartMode === 'price';
  const now = Date.now();
  const rangeMap = { '6m': 183, '1y': 366, '2y': 731, 'all': null };
  const days = rangeMap[state.chartRange];
  const minTs = days ? now - days * 86400 * 1000 : cached.points[0][0];

  // Convert raw [ts, price, regular, cut] into displayable points { ts, cny, cut, estimated }
  const allPts = cached.points.map(([ts, price, regular, cut]) => {
    let cny = null;
    let estimated = false;
    if (exactCurrency) {
      cny = toCny(price, cached.currency);
    } else if (primaryP?.orig > 0) {
      cny = toCny(primaryP.orig * (1 - cut / 100), primaryP.curr);
      estimated = true;
    } else if (cached.currency) {
      cny = toCny(price, cached.currency);
      estimated = true;
    }
    return { ts, cny: cny != null ? +cny.toFixed(2) : 0, cut: Number(cut || 0), estimated };
  });

  // Slice to selected range, preserving the state right before minTs for a true step chart
  let before = null;
  const inRange = [];
  for (const pt of allPts) {
    if (pt.ts < minTs) before = pt;
    else inRange.push(pt);
  }
  const series = [];
  if (before) series.push({ ...before, ts: minTs });
  series.push(...inRange);
  if (!series.length && allPts.length) series.push({ ...allPts[allPts.length - 1], ts: minTs });
  // Extend last known state horizontally to "now"
  const lastPt = series[series.length - 1];
  if (lastPt && now - lastPt.ts > 3600 * 1000) {
    series.push({ ...lastPt, ts: now });
  }

  const startTs = series[0]?.ts ?? minTs;
  const endTs = Math.max(now, series[series.length - 1]?.ts ?? now);
  const spanTs = Math.max(1, endTs - startTs);

  const W = 340, H = 132;
  const padL = 40, padR = 10, padT = 12, padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  let maxVal = isPriceMode
    ? Math.max(10, ...series.map(p => p.cny))
    : 100;
  if (isPriceMode && primaryP?.orig > 0) {
    const origCny = toCny(primaryP.orig, primaryP.curr);
    if (origCny && origCny > maxVal) maxVal = origCny;
  }
  if (isPriceMode) maxVal = Math.ceil(maxVal * 1.08);
  const minVal = 0;

  const xOf = ts => padL + ((ts - startTs) / spanTs) * plotW;
  const yOf = val => {
    const ratio = (val - minVal) / (maxVal - minVal);
    return isPriceMode ? padT + (1 - ratio) * plotH : padT + ratio * plotH; // discount: 0% top, -100% bottom
  };

  // Build step-after SVG path
  let lineD = '';
  for (let i = 0; i < series.length; i++) {
    const x = xOf(series[i].ts).toFixed(1);
    const v = isPriceMode ? series[i].cny : series[i].cut;
    const y = yOf(v).toFixed(1);
    if (i === 0) {
      lineD = `M${x},${y}`;
    } else {
      const prevY = yOf(isPriceMode ? series[i - 1].cny : series[i - 1].cut).toFixed(1);
      lineD += ` H${x} V${y}`;
      void prevY;
    }
  }
  const baseY = isPriceMode ? (padT + plotH).toFixed(1) : padT.toFixed(1);
  const firstX = xOf(series[0].ts).toFixed(1);
  const lastX = xOf(series[series.length - 1].ts).toFixed(1);
  const areaD = `${lineD} L${lastX},${baseY} L${firstX},${baseY} Z`;

  // Y grid ticks
  const yTicks = isPriceMode ? [0, Math.round(maxVal / 2), maxVal] : [0, 50, 100];
  const gridHtml = yTicks.map(t => {
    const y = yOf(t).toFixed(1);
    const lbl = isPriceMode ? fmtCny(t) : (t === 0 ? '0%' : `-${t}%`);
    return `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--line)" stroke-width="0.8"/>` +
           `<text x="${padL - 5}" y="${Number(y) + 3}" text-anchor="end" font-size="9.5" fill="var(--dim)">${lbl}</text>`;
  }).join('');

  // X ticks (start, mid, now)
  const midTs = startTs + spanTs / 2;
  const xTicksHtml = `
    <text x="${padL}" y="${H - 5}" text-anchor="start" font-size="9.5" fill="var(--dim)">${fmtDateShort(startTs)}</text>
    <text x="${(padL + plotW / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="9.5" fill="var(--dim)">${fmtDateShort(midTs)}</text>
    <text x="${W - padR}" y="${H - 5}" text-anchor="end" font-size="9.5" fill="var(--dim)">今天</text>
  `;

  // Optional dashed line for normalLowCut
  const st = cached.stats;
  let refLineHtml = '';
  if (st?.hasSpecial && st.normalLowCut != null) {
    let refY = null;
    if (!isPriceMode) {
      refY = yOf(st.normalLowCut);
    } else if (primaryP?.orig > 0) {
      const refCny = toCny(primaryP.orig * (1 - st.normalLowCut / 100), primaryP.curr);
      if (refCny != null) refY = yOf(refCny);
    }
    if (refY != null) {
      refLineHtml = `<line x1="${padL}" y1="${refY.toFixed(1)}" x2="${W - padR}" y2="${refY.toFixed(1)}" stroke="var(--purple)" stroke-width="1" stroke-dasharray="3,3" opacity="0.85"/>`;
    }
  }

  const rangeBtns = [
    ['6m', '6个月'], ['1y', '1年'], ['2y', '2年'], ['all', '全部'],
  ].map(([k, lbl]) => `<button class="chart-tab ${state.chartRange === k ? 'active' : ''}" data-crange="${k}">${lbl}</button>`).join('');

  const modeBtns = [
    ['price', '价格'], ['cut', '折扣'],
  ].map(([k, lbl]) => `<button class="chart-tab ${state.chartMode === k ? 'active' : ''}" data-cmode="${k}">${lbl}</button>`).join('')
    + `<button class="chart-tab" id="btn-chart-refresh" title="强制刷新最新历史曲线">↻</button>`;

  let statsHtml = '';
  if (st && st.maxCut > 0) {
    if (st.hasSpecial) {
      statsHtml = `
        <span>常规史低：<b class="norm">-${st.normalLowCut}%</b>（出现 ${st.normalLowCount} 次）</span>
        <span>罕见史低：<b class="spec">-${st.specialLowCut}%</b>（${st.specialLowDate}，仅 1 次）</span>
      `;
    } else {
      statsHtml = `<span>历史最低：<b class="low">-${st.maxCut}%</b>（出现 ${st.maxCount} 次 · 共 ${st.salesCount} 次促销）</span>`;
    }
  } else {
    statsHtml = `<span>暂无历史打折记录</span>`;
  }
  const estHint = isPriceMode && !exactCurrency ? `<span style="color:var(--dim)">· ≈按${esc(pMeta.short)}现原价推算</span>` : '';

  const curDisp = series[series.length - 1];
  const defaultReadout = `价格时间图 · 当前 ${curDisp.estimated ? '≈' : ''}${fmtCny(curDisp.cny)}${curDisp.cut > 0 ? ` (-${curDisp.cut}%)` : ' (原价)'}`;

  box.innerHTML = `
    <div class="chart-head">
      <div class="chart-tabs">${rangeBtns}</div>
      <div class="chart-tabs">${modeBtns}</div>
    </div>
    <div class="chart-readout" id="chart-readout">${esc(defaultReadout)}</div>
    <svg class="chart-svg" id="price-chart-svg" viewBox="0 0 ${W} ${H}">
      <defs>
        <linearGradient id="sp-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--blue)" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="var(--blue)" stop-opacity="0.02"/>
        </linearGradient>
      </defs>
      ${gridHtml}
      ${refLineHtml}
      <path d="${areaD}" fill="url(#sp-area)"/>
      <path d="${lineD}" fill="none" stroke="var(--blue)" stroke-width="2" stroke-linejoin="round"/>
      ${xTicksHtml}
      <line id="chart-cursor" x1="0" y1="${padT}" x2="0" y2="${padT + plotH}" stroke="var(--sub)" stroke-width="1" stroke-dasharray="2,2" visibility="hidden"/>
      <circle id="chart-dot" cx="0" cy="0" r="3.8" fill="var(--blue)" stroke="var(--surface)" stroke-width="1.5" visibility="hidden"/>
    </svg>
    <div class="chart-stats">${statsHtml}${estHint}</div>
  `;

  box.querySelectorAll('[data-crange]').forEach(b => {
    b.addEventListener('click', () => {
      state.chartRange = b.dataset.crange;
      renderPriceChart(appid, false);
    });
  });
  box.querySelectorAll('[data-cmode]').forEach(b => {
    b.addEventListener('click', () => {
      state.chartMode = b.dataset.cmode;
      renderPriceChart(appid, false);
    });
  });
  $('btn-chart-refresh')?.addEventListener('click', async () => {
    box.innerHTML = `<div class="chart-empty">正在刷新历史价格时间图...</div>`;
    const res = await fetchHistoryForApp(appid, true);
    if (res.rateLimited) showToast('ITAD 限流（100次/5分钟），请稍后再试');
    if (res.authError) showToast(res.error || 'ITAD API Key 无效');
    renderPriceChart(appid, false);
    renderListOnly();
  });

  // Pointer hover / touch scrub
  const svg = $('price-chart-svg');
  const cursorLine = $('chart-cursor');
  const dot = $('chart-dot');
  const readout = $('chart-readout');
  const updateAtClientX = (clientX) => {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const svgX = ((clientX - rect.left) / rect.width) * W;
    const clampedX = Math.max(padL, Math.min(W - padR, svgX));
    const ts = startTs + ((clampedX - padL) / plotW) * spanTs;
    // Step-after: find the latest point with pt.ts <= ts
    let active = series[0];
    for (const pt of series) {
      if (pt.ts <= ts) active = pt;
      else break;
    }
    const v = isPriceMode ? active.cny : active.cut;
    const y = yOf(v);
    cursorLine.setAttribute('x1', clampedX.toFixed(1));
    cursorLine.setAttribute('x2', clampedX.toFixed(1));
    cursorLine.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', clampedX.toFixed(1));
    dot.setAttribute('cy', y.toFixed(1));
    dot.setAttribute('visibility', 'visible');
    readout.textContent = `${fmtDateFull(ts)} · ${active.estimated ? '≈' : ''}${fmtCny(active.cny)}${active.cut > 0 ? ` (-${active.cut}%)` : ' (原价)'}`;
  };
  const hideCursor = () => {
    cursorLine.setAttribute('visibility', 'hidden');
    dot.setAttribute('visibility', 'hidden');
    readout.textContent = defaultReadout;
  };
  svg.addEventListener('pointerdown', (e) => {
    try { svg.setPointerCapture(e.pointerId); } catch {}
    updateAtClientX(e.clientX);
  });
  svg.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' || e.buttons > 0) updateAtClientX(e.clientX);
  });
  svg.addEventListener('pointerup', hideCursor);
  svg.addEventListener('pointerleave', hideCursor);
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
      <label class="set-label" for="set-itadkey">ITAD API Key（可选，价格图与常规史低）</label>
      <input class="set-input" id="set-itadkey" type="password" value="${esc(state.config.itadKey || '')}" placeholder="留空则不显示历史价格时间图" autocomplete="off">
      <div class="set-hint">仅保存在本机。在 <a href="https://isthereanydeal.com/apps/my/" target="_blank" rel="noopener" style="color:var(--blue-txt)">isthereanydeal.com/apps/my</a> 免费注册 App 获取右下角「API 密钥」填入。免费限额为 100 次 / 5 分钟，点「同步 ITAD 历史曲线」默认只同步当前打折游戏（极省额度），UUID 会永久缓存。</div>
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
        <button class="btn-sec" id="btn-sync-history">同步 ITAD 历史曲线</button>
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

  $('set-itadkey').addEventListener('change', (e) => {
    const v = e.target.value.trim();
    if (v === (state.config.itadKey || '')) return;
    state.config.itadKey = v;
    saveConfig();
    showToast(v ? 'ITAD Key 已保存，点开游戏即可看价格图或点「同步 ITAD 历史曲线」' : '已清空 ITAD Key', 3200);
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
  $('btn-sync-history').addEventListener('click', batchSyncHistory);

  $('btn-export').addEventListener('click', () => {
    const excludedArr = Object.keys(state.excluded).map(Number).filter(n => n > 0);
    const payload = {
      v: 2,
      t: new Date().toISOString().slice(0, 10),
      config: state.config,
      folders: state.folders,
      excluded: excludedArr,
    };
    // Compact single-line JSON (cuts size by ~75% vs pretty-printed)
    const jsonText = JSON.stringify(payload);
    const filename = `steam-price-backup-${payload.t}.json`;

    if (window.Capacitor?.isNativePlatform?.()) {
      openBackupExportSheet(jsonText, filename);
      return;
    }
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`已下载 ${filename}`);
  });

  $('btn-import').addEventListener('click', () => {
    openBackupImportSheet();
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
      openCopySheet(`收藏夹 AppID（共 ${ids.length} 个）`, text);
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
    if (!confirm('清空本地价格与历史曲线缓存？（不会删除你的收藏夹、愿望单列表和设置）')) return;
    state.games = {};
    state.history = {};
    state.wishlist.updatedAt = null;
    saveGames();
    saveHistory();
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
      openCopySheet('复制 AI 提示词', AI_IMPORT_PROMPT);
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

function openBackupImportSheet() {
  $('backup-sheet-title').textContent = '导入备份';
  $('backup-body').innerHTML = `
    <div class="set-group" style="margin-bottom:10px">
      <div class="imp-head-row">
        <label class="set-label" for="bk-text">粘贴备份 JSON 文本</label>
        <button class="link-btn" id="btn-bk-file">或选择 .json 文件</button>
      </div>
      <textarea class="imp-textarea" id="bk-text" style="height:170px;min-height:140px;max-height:220px;font-size:12px" placeholder='长按此处粘贴之前导出的 {"version":1,...} 内容'></textarea>
    </div>
    <div class="imp-footer">
      <button class="btn-sec" id="btn-bk-cancel">取消</button>
      <button class="btn-pri" id="btn-bk-confirm">确认导入</button>
    </div>
  `;
  $('btn-bk-file').addEventListener('click', () => {
    $('import-file').click();
    closeAllSheets();
  });
  $('btn-bk-cancel').addEventListener('click', closeAllSheets);
  $('btn-bk-confirm').addEventListener('click', () => {
    const val = $('bk-text').value.trim();
    if (!val) {
      showToast('请先粘贴备份内容');
      return;
    }
    if (applyBackupJson(val)) closeAllSheets();
  });
  openSheet('backup-sheet');
}

function openBackupExportSheet(jsonText, filename) {
  $('backup-sheet-title').textContent = '导出备份';
  const kb = (new Blob([jsonText]).size / 1024).toFixed(1);
  $('backup-body').innerHTML = `
    <div class="set-group" style="margin-bottom:10px">
      <label class="set-label" for="bk-text">已压缩为紧凑格式（${jsonText.length} 字 · ${kb} KB）</label>
      <textarea class="imp-textarea" id="bk-text" readonly style="height:150px;min-height:120px;max-height:200px;font-size:11.5px;word-break:break-all">${esc(jsonText)}</textarea>
      <div class="set-hint">若收藏很多导致手机剪贴板截断，请优先点「分享/存文件」发给微信文件传输助手保存为 .json 文件，导入时选该文件即可。</div>
    </div>
    <div class="imp-footer">
      <button class="btn-sec" id="btn-bk-share">分享/存文件</button>
      <button class="btn-sec" id="btn-bk-select">复制全部</button>
      <button class="btn-pri" id="btn-bk-done">完成</button>
    </div>
  `;
  $('btn-bk-share').addEventListener('click', async () => {
    try {
      const file = new File([jsonText], filename, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Steam比价备份' });
        showToast('已调起分享');
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: 'Steam比价备份', text: jsonText });
        showToast('已调起分享');
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
    // Fallback to file download
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已尝试保存为 .json 文件');
  });
  $('btn-bk-select').addEventListener('click', async () => {
    const el = $('bk-text');
    try {
      await navigator.clipboard.writeText(jsonText);
      showToast(`已复制全部 ${jsonText.length} 字`);
    } catch {
      el.focus();
      el.select();
      document.execCommand('copy');
      showToast(`已全选（${jsonText.length} 字），请点复制`);
    }
  });
  $('btn-bk-done').addEventListener('click', closeAllSheets);
  openSheet('backup-sheet');
}

function openCopySheet(title, text) {
  $('backup-sheet-title').textContent = title;
  $('backup-body').innerHTML = `
    <div class="set-group" style="margin-bottom:10px">
      <textarea class="imp-textarea" id="bk-text" readonly style="height:170px;min-height:130px;max-height:220px;font-size:12px">${esc(text)}</textarea>
    </div>
    <div class="imp-footer">
      <button class="btn-sec" id="btn-bk-select">全选复制</button>
      <button class="btn-pri" id="btn-bk-done">完成</button>
    </div>
  `;
  $('btn-bk-select').addEventListener('click', async () => {
    const el = $('bk-text');
    try {
      await navigator.clipboard.writeText(text);
      showToast('已复制');
    } catch {
      el.focus();
      el.select();
      document.execCommand('copy');
      showToast('已全选，请点复制');
    }
  });
  $('btn-bk-done').addEventListener('click', closeAllSheets);
  openSheet('backup-sheet');
}

function applyBackupJson(text) {
  try {
    const data = JSON.parse(text);
    const prevSteamId = state.config.steamid;
    if (data.config && typeof data.config === 'object') {
      const merged = { ...state.config, ...data.config };
      merged.primaryRegion = REGION_MAP.has(merged.primaryRegion) ? merged.primaryRegion : 'CN';
      const validSubs = Array.isArray(merged.subRegions)
        ? [...new Set(merged.subRegions.filter(cc => REGION_MAP.has(cc)))]
        : [];
      merged.subRegions = validSubs.length ? validSubs : [...DEFAULT_SUB_REGIONS];
      state.config = merged;
      saveConfig();
      if (merged.steamid !== prevSteamId) {
        state.wishlist = { appids: [], updatedAt: null };
        saveWishlist();
      }
    }
    if (Array.isArray(data.folders)) {
      state.folders = data.folders
        .filter(f => f && typeof f.name === 'string')
        .map((f, i) => ({
          id: typeof f.id === 'string' && f.id ? f.id : `f_${Date.now()}_${i}`,
          name: f.name.trim().slice(0, 20) || '收藏夹',
          appids: [...new Set((Array.isArray(f.appids) ? f.appids : []).map(Number).filter(n => Number.isFinite(n) && n > 0))],
        }));
      saveFolders();
    }
    if (Array.isArray(data.excluded)) {
      const obj = {};
      for (const id of data.excluded) {
        const n = Number(id);
        if (n > 0) obj[n] = true;
      }
      state.excluded = obj;
      saveExcluded();
    } else if (data.excluded && typeof data.excluded === 'object') {
      state.excluded = data.excluded;
      saveExcluded();
    }
    applyTheme();
    state.activeSource = 'wishlist';
    renderAll();
    showToast('备份导入成功');
    return true;
  } catch {
    showToast('备份内容不完整或格式无效，请检查是否被剪贴板截断', 3500);
    return false;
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
