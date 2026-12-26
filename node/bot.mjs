// Live bot for predicted-stocks-week-01. Run once per checkpoint (cron/runonce);
// it is idempotent: client_order_id is a deterministic function of the plan slot,
// and predicted.gg returns the first order when the same id is sent again.
//
// Env: CT_API_KEY (required, never commit), RACE_COMMIT8 (required),
//      PREDICTED_API_URL (default https://predicted.gg), DRY_RUN=1 to preview.
import { UNIVERSE, targetWeights, planSeq, clientOrderId } from './strategy.mjs';

const BASE = (process.env.PREDICTED_API_URL || 'https://predicted.gg').replace(/\/+$/, '');
const KEY = process.env.CT_API_KEY;
const COMMIT8 = (process.env.RACE_COMMIT8 || '').toLowerCase();
const DRY = process.env.DRY_RUN === '1';
if (!KEY && !DRY) throw new Error('CT_API_KEY required');
if (!/^[0-9a-f]{8}$/.test(COMMIT8)) throw new Error('RACE_COMMIT8 must be 8 hex chars');

// Remaining NYSE sessions in the race window (ET dates).
const SESSIONS = ['2026-12-28', '2026-12-29', '2026-12-30'];
// Checkpoints in ET minutes after midnight: build, rebalance, trim, flatten.
const CHECKPOINTS = [9 * 60 + 35, 11 * 60 + 30, 14 * 60 + 30, 15 * 60 + 50];

function etNow(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t).value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

async function api(path, init = {}) {
  const res = await fetch(BASE + path, {
    ...init,
    headers: { accept: 'application/json', 'content-type': 'application/json', authorization: `Bearer ${KEY}`, ...(init.headers || {}) },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status} ${path}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

async function fetchCloses(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1d&range=3mo`;
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' } });
  if (!res.ok) throw new Error(`price feed ${symbol} HTTP ${res.status}`);
  const doc = await res.json();
  const closes = doc?.chart?.result?.[0]?.indicators?.quote?.[0]?.close ?? [];
  return closes.filter((x) => Number.isFinite(x) && x > 0);
}

async function place(order) {
  if (DRY) { console.log('DRY', JSON.stringify(order)); return { order: { status: 'dry' } }; }
  return api('/v1/orders', { method: 'POST', body: JSON.stringify(order) });
}

async function main() {
  const { date, minutes } = etNow();
  const sessionIndex = SESSIONS.indexOf(date);
  if (sessionIndex < 0 && !DRY) { console.log(`No race session today (${date} ET); nothing to do.`); return; }
  const sIdx = Math.max(0, sessionIndex);
  let checkpoint = CHECKPOINTS.findIndex((c) => minutes < c + 25);
  if (checkpoint < 0) checkpoint = CHECKPOINTS.length - 1;
  if (process.env.CHECKPOINT !== undefined) checkpoint = Number(process.env.CHECKPOINT);
  const flatten = checkpoint === CHECKPOINTS.length - 1;
  console.log(`session=${date} idx=${sIdx} checkpoint=${checkpoint} flatten=${flatten} dry=${DRY}`);

  const account = DRY ? { equity: '100000' } : await api('/v1/account');
  const equity = Number(account.equity);
  const posDoc = DRY ? { items: [] } : await api('/v1/positions');
  const positions = new Map((posDoc.items ?? []).map((p) => [p.symbol, p]));

  let weights = {};
  if (!flatten) {
    const history = {};
    for (const symbol of UNIVERSE) {
      try { history[symbol] = await fetchCloses(symbol); }
      catch (err) { console.warn(`skip ${symbol}: ${err.message}`); }
    }
    const plan = targetWeights(history);
    weights = plan.weights;
    console.log('ranked', plan.ranked.map((x) => `${x.symbol}:${x.trend.toFixed(3)}/${x.vol.toFixed(3)}`).join(' '));
    console.log('weights', JSON.stringify(weights), 'gross', plan.gross.toFixed(3));
  }

  const symbols = [...new Set([...UNIVERSE, ...positions.keys()])];
  for (const symbol of symbols) {
    const pos = positions.get(symbol);
    const heldQty = Number(pos?.qty ?? 0);
    const mark = Number(pos?.mark_price ?? 0);
    const heldValue = heldQty * mark;
    const targetValue = flatten ? 0 : equity * (weights[symbol] ?? 0);
    const delta = targetValue - heldValue;
    if (Math.abs(delta) < 750) continue; // avoid churn; spread cost beats tiny rebalances
    const seq = planSeq(sIdx, checkpoint, UNIVERSE.indexOf(symbol) >= 0 ? UNIVERSE.indexOf(symbol) : 15);
    const id = clientOrderId(COMMIT8, seq);
    let order;
    if (delta > 0) {
      order = { client_order_id: id, symbol, asset_class: 'stock', side: 'buy', type: 'market',
        notional: Math.min(delta, equity * 0.20).toFixed(2), time_in_force: 'day' };
    } else {
      if (!(heldQty > 0)) continue;
      const sellQty = flatten ? heldQty : Math.min(heldQty, Math.abs(delta) / Math.max(mark, 0.01));
      order = { client_order_id: id, symbol, asset_class: 'stock', side: 'sell', type: 'market',
        qty: String(sellQty), time_in_force: 'day' };
    }
    try {
      const accepted = await place(order);
      console.log(order.side, symbol, order.notional ?? order.qty, id, accepted.order?.status ?? 'accepted');
    } catch (err) {
      console.error(`order failed ${symbol} ${id}: ${err.message}`);
    }
  }
}

main().catch((err) => { console.error(err.message); process.exit(1); });
