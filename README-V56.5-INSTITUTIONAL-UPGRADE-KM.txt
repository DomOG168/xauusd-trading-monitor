V56.5 — INSTITUTIONAL ORDER FLOW UPGRADE
Base: V56.4.1. Existing UI, lessons, OANDA proxy, push notifications, trade monitor,
and deployment files are retained.

Implemented in this patch:
1. Market regime classification (TRENDING_UP, TRENDING_DOWN, RANGE, TRANSITION,
   INSUFFICIENT_DATA) using confirmed candles, ATR-normalized range, and swing structure.
2. Liquidity map for equal highs/equal lows using confirmed pivot clusters and an
   ATR-scaled tolerance. Scanner reports the nearest timeframe's pool context.
3. Candidate freshness tightened: POI age <= 18 bars and entry distance <= 1.25 ATR.
   Existing structural SL, risk < $15, and minimum RR 1:1.5 gates remain unchanged.
4. Scanner metadata now includes H1/H4 regime detail, timeframe liquidity maps,
   and explicit qualityScoreType=HEURISTIC_EVIDENCE_RANK_NOT_WIN_RATE.
5. Existing BUY/SELL independent candidate evaluation and WATCH_CONFIRMATION_PENDING
   behavior are preserved. OANDA candle scanning remains separate from screenshot AI.

Not claimed / still requiring dedicated validation:
- Equal-high/low clustering is an additional context signal, not proof of a sweep.
- This patch does not claim a statistically validated win rate.
- A true historical walk-forward backtest needs a defined historical dataset, spread,
  slippage, fill model, and out-of-sample period. Do not use the heuristic score as
  a substitute for those measurements.
- Signal direction locking still depends on the existing shared-signal/Redis workflow;
  a full reversal-veto state machine requires live regression tests before enabling.
- No live OANDA/Render test was possible in this build environment.

Validation performed:
- node --check server.js
- ZIP integrity test
- Existing frontend inline-script syntax checks
