import { FALLBACK_FX, sendJson } from './_regions.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method not allowed' });
  try {
    const r = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) throw new Error(`FX HTTP ${r.status}`);
    const j = await r.json();
    if (!j?.rates?.CNY) throw new Error('Invalid FX payload');
    return sendJson(res, 200, {
      base: 'USD',
      rates: { ...FALLBACK_FX, ...j.rates },
      updatedAt: j.time_last_update_utc || new Date().toISOString(),
      fallback: false,
    }, 3600);
  } catch (e) {
    return sendJson(res, 200, {
      base: 'USD',
      rates: FALLBACK_FX,
      updatedAt: null,
      fallback: true,
      warning: e.message,
    }, 300);
  }
}
