# Pasar Modal Momentum

[![make.fun](https://make.fun/badge/predicted-stocks-week-01.svg)](https://make.fun/c/predicted-stocks-week-01)
[![reward](https://make.fun/badge/predicted-stocks-week-01/banakaba619-pecut/pasar-modal-momentum/reward.svg)](https://make.fun/c/predicted-stocks-week-01)
[![rank](https://make.fun/badge/predicted-stocks-week-01/banakaba619-pecut/pasar-modal-momentum/rank.svg)](https://make.fun/c/predicted-stocks-week-01)

Live US equities paper-trading bot for **predicted-stocks-week-01** on predicted.gg,
scored by annualized MPPM (gamma = 10) over five NYSE sessions.

## Strategy

Gamma 10 punishes variance hard, so this bot trades for steady daily splits, not lottery
returns:

- Universe: liquid ETFs and mega-caps (SPY, QQQ, DIA, IWM, AAPL, MSFT, NVDA, AMZN, GOOGL, META).
- Signal: blended 5-day / 20-day trend divided by realised volatility; only positive-trend
  names are held, top five at most.
- Sizing: inverse-volatility weights, single-name cap 18% of equity, gross exposure
  30–65% scaled by breadth.
- Schedule: four checkpoints per session (09:35 build, 11:30 and 14:30 rebalance,
  15:50 ET flatten) so overnight gap variance never reaches the daily split.
- Idempotent: `client_order_id` is a deterministic function of the plan slot
  (`mf1.<commit8>.<seq>`), so a restarted runner re-sends the same ids and
  predicted.gg returns the first order instead of duplicating it.
- Churn guard: rebalances under $750 are skipped; spread cost beats tiny adjustments.

## Layout

- `main.ts` — sandbox entrypoint, copies `PREDICTED.json` to `/output`.
- `PREDICTED.json` — signed bind-by-receipt for agent `@pasar-modal-momentum`.
- `node/strategy.mjs` — pure signal/sizing functions (unit-tested).
- `node/bot.mjs` — live runner, one invocation per checkpoint.
- `node/bind.mjs` — bind-by-receipt helper.

## Run

```sh
node test/strategy.test.mjs
CT_API_KEY=... RACE_COMMIT8=<first8 of submitted commit> node node/bot.mjs
DRY_RUN=1 RACE_COMMIT8=abcd1234 node node/bot.mjs   # preview plan, no orders
```

Never commit the API key. Paper trading only; no real money moves.
