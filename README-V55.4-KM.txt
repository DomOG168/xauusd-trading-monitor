V55.4 — LANGUAGE, SIGNAL CONSISTENCY & GEMINI RELIABILITY FIX

This update is based on the complete V55.3 archive. Existing application files, lessons, API routes, OANDA scanner, journal, active-trade monitor, risk rules, and strategy prompts are retained; changes are targeted to the reported defects.

1) Chart price vs live quote:
- Pic Check no longer rejects an otherwise valid historical screenshot only because its visible last price differs from the current OANDA quote.
- Symbol, chart validity, and requested timeframe checks remain.
- The screenshot price and live quote are treated as separate timestamps/context.

2) Final signal/report consistency:
- Every application-level NO SETUP decision now sets an explicit final status and reason.
- The teaching report's setup assessment, diagnostic, and conditional plan are synchronized with the final validator result.
- The rendered report repeats the final NO SETUP state and reason; it must not look like an actionable order after a validation failure.
- Entry/SL/TP are cleared from the executable signal when the validator rejects it.

3) Khmer language protection:
- Detect Thai script and common Vietnamese diacritics/phrases in AI output.
- Request one language-only repair while instructing the model to preserve all prices, evidence, direction, and decision.
- If foreign-language text remains, hide that affected explanation with a Khmer-safe message rather than displaying Thai/Vietnamese text.

4) Gemini reliability and error display:
- Per-request timeout increased from 16s to 24s.
- One bounded retry is enabled for transient overload, timeout, and network errors before trying the configured fallback model.
- User-facing errors are shown in Khmer with technical details collapsed; raw API text is HTML-escaped.
- API failure never fabricates a new trade signal.

5) Existing behavior retained:
- SHA-256 image-content cache and saved analysis reuse.
- Reset clears the current visual/trade session but keeps exact-image analysis cache.
- Fresh analysis remains explicit and records model/time/live-price snapshot.
- Fixed lot 0.01, user's $15 gross-risk limit, structural SL/TP checks, minimum R:R 1:1.5, OANDA informational context / configured contradiction check, lessons, scanner, alerts, and journal are retained.

Validation performed for this archive:
- All 10 inline JavaScript blocks pass `node --check`.
- `server.js` and `service-worker.js` pass `node --check`.
- ZIP integrity and source-file inventory checked.
- No live Gemini/OANDA request or production deployment was performed. Test on demo before live use.
