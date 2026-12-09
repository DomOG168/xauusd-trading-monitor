XAUUSD V56.1 — ADAPTIVE ENGINE ACCURACY & SCANNER FIX

Base: user-uploaded V56.0 xauusd_v56_0_adaptive_all_timeframe_foundation.zip

Scope: only index.html and server.js were updated from V56.0. All other files are preserved byte-for-byte. This README documents V56.1.

Changes:
1) FVG freshness state is now differentiated:
   - FRESH: no subsequent candle has entered the FVG.
   - PARTIALLY_MITIGATED: price has entered the near edge but has not traversed the full zone.
   - FILLED: price has traversed the full FVG zone.
   - The background scanner only accepts FRESH FVGs for new LIMIT candidates.
2) Scanner checks three execution/confirmation pairs:
   - SHORT_TERM: M15 execution + M30 confirmation.
   - INTRADAY: M30 execution + H1 confirmation.
   - SWING: H1 execution + H4 confirmation.
   It evaluates both BUY and SELL for each horizon. A candidate must independently validate on both timeframes in its pair.
3) Entry freshness/reachability:
   - New scanner LIMIT candidates must remain on the correct side of the current execution candle close.
   - Entry gap must be no greater than 1.5 x ATR(14) for the execution timeframe.
   - Existing gross risk rule remains strictly below $15 at fixed lot 0.01; RR minimum remains 1:1.5.
4) Candidate evidence score is explicitly a deterministic evidence score, not a win-rate estimate. It combines MSS/sweep recency, RR, fresh FVG, paired-timeframe confirmation and HTF context.
5) OANDA independent validator now treats either opposing H1 OR opposing H4 bias as countertrend context. In that case both M15 and M30 must independently show a recent complete same-direction sweep/displacement/MSS sequence with a FRESH FVG. The status label and hard-pass decision use the same effective confirmation rule.

Preserved:
- Existing UI, OANDA feed, Gemini chart analysis, push subscription flow, journal, learning pages, Reset, Flow Lock, trade monitor, fixed lot, risk and RR constraints.
- Existing app files other than index.html and server.js remain unchanged from V56.0.

Validation:
- server.js Node syntax check passed.
- All non-empty inline JavaScript blocks in index.html passed Node syntax checks.
- ZIP integrity checked.
- Archive compared with V56.0: only index.html, server.js and this new README-V56.1-KM.txt differ/add.

Not performed:
- No live Render/OANDA/Gemini/Upstash test.
- No historical backtest or forward-test. Scanner output and evidence scores are not a guarantee of profitable trades.
- Scanner uses the supplied OANDA M15/M30/H1/H4 candles only; it does not invent M5 data.
