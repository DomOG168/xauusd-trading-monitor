XAUUSD TRADING MONITOR — V65 QUALITY & RISK PATCH

V65 is a targeted patch on the supplied V64 archive. Existing frontend UI, Lessons, OANDA proxy, push notifications, active-trade monitor, service worker, and deployment files are retained.

V65 CHANGES
1. Breakout-Retest now places its stop beyond structural retest invalidation and enforces a minimum 0.50 ATR distance from entry. The existing hard risk cap still applies; if the safer stop breaches the cap, the candidate is rejected rather than tightening the stop.
2. Candidate discovery remains broad (POI age <= 24 bars and distance <= 1.75 ATR) so developing candidates are not silently discarded. The execution promotion envelope is tighter (POI age <= 18 bars and distance <= 1.25 ATR); candidates outside it remain WATCH, not executable setups.
3. Default Grade B threshold is restored to 55 in both server defaults and Render configuration. Grade A remains 70. Existing Render environment values may need to be checked after deployment.
4. AMD and Silver Bullet detections that resolve to the exact same direction, POI, entry, stop, and candle are merged into one candidate. Secondary strategy labels are retained as confluence evidence rather than counted as duplicate trades.
5. Regime-fit scoring now explicitly recognizes Breakout-Retest: it receives stronger weight in aligned trending regimes and lower weight in ranges/transitions.
6. OANDA candle direction evidence remains informational for the AI-selected screenshot setup, consistent with the V64 design. The frontend still requires live executable quotes and validates LIMIT side/POI, MARKET trigger/quote proximity, RR, structural levels, and anti-flip conditions.

HARD RISK / EXECUTION RULES RETAINED
- Fixed lot 0.01 in the frontend.
- Backend candidate risk must remain below the configured MAX_RISK_PRICE (default $15 price-distance proxy at 0.01 lot).
- TP1 minimum R:R is 1:1.5.
- Structural SL is never tightened to force a trade.
- Countertrend requires stronger confirmation and remains subject to existing controls.
- WATCH is not an instruction to trade.

IMPORTANT LIMITATIONS
- AMD and Silver Bullet remain context wrappers around the core sweep/displacement/MSS detector, not fully independent predictive models. V65 deduplicates overlapping candidates but does not claim to implement a complete standalone AMD or Silver Bullet engine.
- The 0.50 ATR minimum is applied specifically to Breakout-Retest candidates; other setup families retain their existing structural-stop logic.
- Quality score is a heuristic evidence rank, not a win probability.
- No live OANDA/Render test, historical backtest, or walk-forward validation was run. Therefore no win-rate improvement is claimed or guaranteed.

DEPLOY
Extract the ZIP and upload the contents of the project folder to the GitHub repository root. Keep OANDA and VAPID secrets in Render Environment Variables only. Render configuration now defaults GRADE_B to 55; verify the deployed Environment tab does not override it with an older value. Confirm Render and GitHub Pages after commit.

V66 QUALITY / TARGET / OANDA VALIDATION PATCH
- POI scoring now counts only recognized SMC-quality tags (EXTREME_OB, OB_SWEPT_LIQUIDITY, FVG_WITH_DISPLACEMENT, FVG_UNMITIGATED). Strategy/risk labels such as BREAKOUT_RETEST, LEVEL_FLIP and MIN_0.50_ATR_STOP no longer inflate POI quality.
- Breakout Retest in an unfavorable Premium/Discount half is capped below Grade A; it can remain a WATCH / Grade B candidate rather than being silently discarded.
- TP1 remains the nearest opposing liquidity. A distant TP1 (>4 H1 ATR or >6R) is retained as WATCH, not promoted as an executable setup. TP2 is optional and included only when it is within both 4R and 4 H1 ATR; remote H4 pivots are omitted.
- Frontend OANDA candle validation now blocks executable signals when entry is more than 3 H1 ATR from the latest OANDA M15 close, and blocks TP1 farther than 4 H1 ATR. OANDA directional bias remains advisory; this is price/target integrity validation, not a blanket trend veto.
- No live win-rate claim is made. Validate on historical replay and demo before live use.


V67 ADDITIONAL PATCH
1. Breakout-Retest now requires a confirmed valid swing high/low or an EQH/EQL liquidity cluster (at least two confirmed pivots). It no longer triggers from a generic 30-candle high/low.
2. The breakout candle must show displacement (body >= 0.65 ATR and >= 50% of its range) and leave a three-candle FVG. Without both liquidity break and FVG, no Breakout-Retest candidate is created.
3. Retest, structural stop, 0.50 ATR minimum stop buffer, and existing risk cap are preserved.
4. INVERSION_FVG is included in POI quality scoring; an IFVG receives 8 points (5 base + 3 tag).
5. Syntax and archive integrity checks passed. No backtest or live broker test was run; no win-rate improvement is claimed.

V68 WATCH POI PRICE DISPLAY PATCH
1. WATCH BUY/SELL now has dedicated watch_poi_low/watch_poi_high fields for the exact verified POI bounds and watch_entry_trigger_km for the required confirmation.
2. The result card displays the numeric WATCH POI zone prominently, clearly labeled as a reference/wait zone and NOT an executable order entry.
3. If exact POI bounds cannot be verified from the chart, the card explicitly says so instead of fabricating a price. No SL/TP or order levels are created for WATCH.
4. Existing signal engine, execution validation, risk cap, and unrelated UI are retained.
5. Syntax/archive checks only; no live broker test or backtest is claimed.
