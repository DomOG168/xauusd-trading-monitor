XAUUSD V55.14 — ENTRY FRESHNESS + SCAN STABILITY FIX

Based on the user-uploaded best version.zip. Only index.html and server.js are modified; all other original archive files are copied unchanged.

Changes:
- BUY_LIMIT / SELL_LIMIT must remain on the correct executable side and within $15.00 of current OANDA Ask/Bid. This is a pending-entry freshness guard, not the SL risk cap.
- LIMIT requires verifiable POI low/high bounds and entry inside that POI.
- Retire a LIMIT if price has fully traded through the POI. Preserve the prior BUY/SELL direction reference; do not force a direction flip.
- Repeated-scan prompt distinguishes direction lock from entry lock: old levels are not permanent and must be revalidated.
- Cached analyses are not reused as active signals after freshness checks fail, including when no API key is available.
- Persist POI bounds in local/shared signal state for cross-scan and cross-device context.
- Unified conflicting prompt instructions so gross SL risk must be strictly less than $15.00; exactly $15.00 is rejected, consistent with the validator.
- Gemini temperature was already 0.0; retained.

Validation: server.js and all inline JavaScript syntax checks passed; ZIP integrity verified. No live Gemini/OANDA/Render test was performed.
