XAUUSD V56.0 — ADAPTIVE ALL-TIMEFRAME FOUNDATION

Base: user-uploaded xauusd_v55_14_entry_freshness_stability_fix(2).zip

Scope (only index.html and server.js were modified; all other original files are preserved byte-for-byte):

1) Adaptive direction evaluation
- AI strategy prompt now classifies market regime as TRENDING_UP, TRENDING_DOWN, RANGE or TRANSITION using visible structure and candle closes.
- Each scan is instructed to evaluate BUY and SELL scenarios, not to infer trade direction from HTF trend alone.
- Continuation and counter-trend reversal scenarios are both considered. Counter-trend requires stronger evidence: fresh opposing POI, rejection/sweep, displacement and candle-close MSS/CHoCH; M15 and M30 confirmation is required when both are available.
- Opportunity horizon is described as SHORT_TERM (15m/30m), INTRADAY (30m/1H), or SWING (1H/4H), based only on supplied chart evidence. No missing timeframe is fabricated.

2) Independent OANDA evidence validator
- Removed the unconditional H1+H4 opposing-bias veto for counter-trend candidates.
- When both H1 and H4 oppose the proposed direction, the validator now requires BOTH M15 and M30 to independently show a recent complete same-direction sweep/displacement/MSS/FVG sequence.
- Counter-trend is labelled in the evidence reasons and remains subject to freshness, TP liquidity, score, risk and all existing execution gates.

3) Background scanner
- Evaluates both BUY and SELL on every scan instead of first requiring H1 and H4 to agree on one direction.
- Requires matching valid M15 and M30 candidates for a direction.
- Adds market-regime, bias-relation and deterministic quality-score metadata to the selected watch candidate.
- Risk boundary is now strictly below $15; exactly $15 is rejected (risk >= 15).

4) Consistency
- Removed the conflicting legacy prompt instruction that allowed a reference-only trade plan when gross risk exceeded the $15 cap. Prompt now agrees with the independent validator: >= $15 is WATCH_PENDING / NO_SETUP with no executable levels.
- Existing UI, OANDA price feed, push subscription flow, learning report, journal, Reset, fixed lot and trade monitor were not intentionally redesigned.

Validation performed:
- server.js Node syntax check passed.
- All 10 inline JavaScript blocks in index.html passed Node syntax checks.
- ZIP integrity verified.
- Only index.html and server.js differ from the supplied V55.14 archive; README-V56.0-KM.txt is newly added.

Not performed:
- No live Render/OANDA/Gemini/Upstash test.
- No historical backtest or forward-test. Quality scores are deterministic evidence scores, not win probabilities.
- Background scanner uses M15/M30 execution confirmation with H1/H4 context; it does not invent M5 or other unavailable candle data.
