V50 — ICT + SMC Learning Report (under the existing result section)

Changes:
- Adds a five-part Khmer teaching report directly beneath the current signal / NO SETUP result.
- Explains 4H, 1H, 30m and 15m separately, then current setup state, exact missing checks, conditional BUY/SELL scenarios, and relevant ICT/SMC lesson notes.
- The report is retained when the independent validator converts a proposed setup to NO SETUP; the validator remains authoritative for trade eligibility.
- Requires evidence-based prices and labels missing chart evidence UNKNOWN / NOT_VISIBLE rather than inventing levels.
- Preserves existing V49 UI, scanner, push notification code, OANDA integration, journal, lessons, Risk $15 and fixed Lot 0.01.

Deployment: Replace the existing frontend files from this ZIP in GitHub Pages. Backend changes are not required for this frontend report enhancement.

Validation: JavaScript syntax and ZIP integrity should be checked separately; live Gemini/OANDA behavior still requires testing after deployment.
\n\nUPDATE NOTE — AI DECIDES / OANDA INFO ONLY\n- OANDA Evidence Engine is displayed as informational market context only. It no longer vetoes, rejects, downgrades, or rewrites AI-selected signals.\n- AI chart analysis is the sole signal-direction/setup decision-maker, subject to basic execution safety checks (valid chart, valid Entry/SL/TP ordering, LIMIT/MARKET quote rules, structural SL, and minimum TP1 R:R).\n- Prompt is trend-aware: prioritize pullback continuation BUY in uptrends and SELL in downtrends. Reversal trades need stronger sweep/MSS evidence. OTE/AMD/IDM/Killzone and OANDA evidence are not universal mandatory gates.\n- NO_SETUP remains for genuinely unclear/invalid setups, unpriceable structural levels, chasing/invalid execution, or insufficient realistic TP1 R:R. This reduces unnecessary NO_SETUP without forcing trades.\n