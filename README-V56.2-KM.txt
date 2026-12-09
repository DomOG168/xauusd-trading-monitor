XAUUSD V56.2 — Adaptive Setup Quality & Scanner Validation

Base: V56.1 Adaptive Engine Accuracy & Scanner Fix.

Changes in this build:
1. Background scanner evaluates BUY and SELL for SHORT_TERM (M15/M30), INTRADAY (M30/H1), and SWING (H1/H4).
2. Adds a separate TREND_CONTINUATION candidate family based on established directional swing structure, candle-close BOS/displacement, and a fresh unmitigated FVG or Order Block.
3. Keeps LIQUIDITY_REVERSAL as a separate family requiring a liquidity wick sweep, directional displacement, candle-close MSS, and a fresh unmitigated FVG or Order Block.
4. Higher timeframe confirmation is directional/structural confirmation; it no longer must independently produce a complete entry setup. When either H1 or H4 opposes the candidate, both M15 and M30 must independently confirm the direction.
5. Adds explicit OB freshness state in the browser OANDA evidence engine and allows fresh OB OR fresh FVG to satisfy the counter-trend POI check.
6. Entry construction still requires correct limit side, ATR reachability (<= 1.5 x ATR), structural SL, gross risk < $15 at fixed lot 0.01, and TP1 RR >= 1.5 to a detected opposing liquidity pool.
7. Quality score is an evidence ranking only, not a predicted win rate.

Preserved:
- Existing UI, lessons, service worker, config, package/deployment files, and other project assets.
- Existing OANDA, Redis Flow Lock, trade monitor, journal, push notification, and AI analysis flows.
- Existing fixed lot and risk constraints.

Validation performed:
- JavaScript syntax checks and archive integrity checks.
- Synthetic unit tests for POI freshness and directional confirmation helpers.
- File comparison against V56.1: only index.html, server.js, and this new README are changed.

Not performed:
- No live Render/OANDA/Gemini/Upstash integration test.
- No historical backtest or measured win-rate study. Do not treat quality score as win probability.
