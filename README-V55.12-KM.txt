V55.12 — ACTIVE ORDER FLOW PROMPT CONSISTENCY FIX

Base: xauusd_v55_11_active_flow_fresh_poi_final.zip

Changes:
1. Active Order Flow is explicitly the primary direction authority; 4H/1H are the market map, not automatic BUY/SELL commands.
2. Confirmed Bullish Flow -> BUY / BUY_LIMIT at a fresh bullish POI; MARKET only after confirmed retest and trigger.
3. Confirmed Bearish Flow -> SELL / SELL_LIMIT at a fresh bearish POI even when HTF remains bullish; classify as COUNTER_TREND_PULLBACK and use conservative nearest-liquidity TP.
4. Replaced the conflicting HTF-first / countertrend-lower-priority instruction in USER'S STRICT EXECUTION RULES.
5. Expanded Flow Lock prompt: no flips from repeated scans, 1–5 minute candle/wick noise, app restarts, or switching between iPhone and PC. Require new post-setup candle-close structural evidence.
6. Added explicit screenshot fallback: if numeric labels are unreadable, describe relative structure/POI location and mark exact levels NOT_VISIBLE/UNKNOWN instead of guessing.
7. Unified all prompt risk instructions to STRICTLY LESS THAN $15.00. Exactly $15.00 is rejected. No rejected numeric trade plan is to be returned as executable/reference-only.
8. Updated server background scanner to reject risk rounded to cents at >= $15.00.

Files modified:
- index.html
- server.js

All other files from V55.11 are copied byte-for-byte.
UI, Gemini configuration, API endpoints, timeout settings, and existing Redis Flow Lock implementation were not intentionally changed.

Validation performed:
- server.js passed node --check
- all non-empty inline JavaScript blocks in index.html passed node --check
- ZIP integrity verified
- Existing archive file hashes compared; only index.html and server.js changed
- New README-V55.12-KM.txt added

Limitations:
This is static/code validation only. Live Gemini, OANDA, Render, and Upstash Redis behavior must still be tested after deployment.
