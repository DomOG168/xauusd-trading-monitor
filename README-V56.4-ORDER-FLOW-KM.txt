XAUUSD ICT + SMC — V56.4 ORDER-FLOW BALANCED DIRECTION

Base: V56.3 Countertrend Watch Visibility Fix

Changes:
1) AI chart-analysis prompt now evaluates BUY and SELL as independent hypotheses on every scan.
2) Adds an explicit order-flow sequence: liquidity pool -> sweep/breakout distinction -> displacement -> candle-close BOS/CHoCH/MSS -> fresh FVG/OB -> retest/entry.
3) Explicitly tests BSL/EQH raid + bearish displacement + bearish MSS + fresh bearish POI for countertrend SELLs in an uptrend, and the mirrored BUY case in a downtrend.
4) HTF alignment is context, not a direction veto or dominant ranking advantage.
5) Background scanner quality scoring reduces the HTF-alignment bonus and adds a small evidence bonus for sweep/MSS-tagged candidates, so a stronger countertrend order-flow candidate is less likely to be buried solely by trend alignment.
6) Unconfirmed countertrend ideas remain WATCH / WAITING; this does not authorize an order.

Preserved:
- Existing UI and other app pages/features.
- Existing risk cap (< $15 at 0.01 lot), structural SL and minimum 1:1.5 RR checks.
- Existing OANDA candle scanner, notifications, persistence and deployment configuration.

Validation performed:
- server.js: node --check passed.
- All 5 non-empty inline JavaScript blocks: node --check passed.
- ZIP integrity checked after packaging.

Limitations:
- No live Render/OANDA/Gemini integration test was performed.
- No historical OHLC backtest or win-rate validation was performed.
- Screenshot interpretation still depends on chart visibility and model reasoning. A WATCH is not an executable signal.
