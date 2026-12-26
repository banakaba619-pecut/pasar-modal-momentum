// Pasar Modal Momentum: diversified, volatility-aware momentum for MPPM(gamma=10).
// Gamma 10 punishes variance hard, so gross exposure is capped and positions are
// inverse-volatility weighted across liquid ETFs and mega-cap stocks.

export const UNIVERSE = ['SPY', 'QQQ', 'DIA', 'IWM', 'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META'];

export function pctChange(closes, lookback) {
  if (closes.length <= lookback) return 0;
  const a = closes[closes.length - 1 - lookback];
  const b = closes[closes.length - 1];
  return a > 0 ? b / a - 1 : 0;
}

export function dailyVolatility(closes, lookback = 20) {
  const xs = closes.slice(-lookback - 1);
  const rets = [];
  for (let i = 1; i < xs.length; i++) if (xs[i - 1] > 0) rets.push(Math.log(xs[i] / xs[i - 1]));
  if (rets.length < 5) return 0.02;
  const mean = rets.reduce((s, x) => s + x, 0) / rets.length;
  const variance = rets.reduce((s, x) => s + (x - mean) ** 2, 0) / (rets.length - 1);
  return Math.max(0.004, Math.sqrt(variance));
}

export function scoreSymbol(closes) {
  // Blend 5-day and 20-day trend, penalised by realised volatility.
  const trend = 0.65 * pctChange(closes, 5) + 0.35 * pctChange(closes, 20);
  const vol = dailyVolatility(closes);
  return { trend, vol, score: trend / vol };
}

/**
 * Build target weights (fractions of equity) from {symbol: closes[]}.
 * Only positive-trend names are held; gross scales with breadth, 0.30..0.65.
 */
export function targetWeights(historyBySymbol, { maxNames = 5 } = {}) {
  const ranked = Object.entries(historyBySymbol)
    .map(([symbol, closes]) => ({ symbol, ...scoreSymbol(closes) }))
    .filter((x) => x.trend > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, maxNames);
  if (!ranked.length) return { weights: {}, gross: 0, ranked };
  const breadth = ranked.length / maxNames;
  const gross = 0.30 + 0.35 * breadth;
  const invVol = ranked.map((x) => 1 / x.vol);
  const total = invVol.reduce((s, x) => s + x, 0);
  const weights = {};
  ranked.forEach((x, i) => {
    // Cap any single name at 18% of equity for drawdown control.
    weights[x.symbol] = Math.min(0.18, (gross * invVol[i]) / total);
  });
  return { weights, gross: Object.values(weights).reduce((s, x) => s + x, 0), ranked };
}

/** Deterministic, restart-safe order sequence for a plan slot. */
export function planSeq(sessionIndex, checkpointIndex, symbolIndex) {
  return sessionIndex * 100 + checkpointIndex * 20 + symbolIndex + 1;
}

export function clientOrderId(commit8, seq) {
  if (!/^[0-9a-f]{8}$/.test(commit8)) throw new Error('commit8 must be 8 lowercase hex chars');
  return `mf1.${commit8}.${seq}`;
}
