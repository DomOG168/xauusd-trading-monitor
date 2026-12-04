V55.3 — CHART CONSISTENCY & RESET CACHE FIX

- Exact SHA-256 fingerprint of uploaded image content + mode/timeframe/note.
- Same exact chart set reuses the saved, validated analysis after Reset or re-upload.
- Reset clears visible images/current trade session but preserves analysis cache.
- Re-Run button is now a genuine fresh analysis action.
- Fresh analysis records model name, analysis timestamp and live-price snapshot.
- Fresh result is compared with previous saved result (direction/setup/entry/SL/TP).
- Cached result reuse warns when live price has moved at least $2 from the original snapshot.
- API key is required only for a fresh Gemini request; cached result can be reopened without it.

Safety note: identical screenshots do not guarantee that a previously saved setup remains executable after the live market moves. Check the stored timestamp and price-drift warning before any manual trade.
