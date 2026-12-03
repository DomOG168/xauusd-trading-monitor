V50 — ICT + SMC Learning Report (under the existing result section)

Changes:
- Adds a five-part Khmer teaching report directly beneath the current signal / NO SETUP result.
- Explains 4H, 1H, 30m and 15m separately, then current setup state, exact missing checks, conditional BUY/SELL scenarios, and relevant ICT/SMC lesson notes.
- The report is retained when the independent validator converts a proposed setup to NO SETUP; the validator remains authoritative for trade eligibility.
- Requires evidence-based prices and labels missing chart evidence UNKNOWN / NOT_VISIBLE rather than inventing levels.
- Preserves existing V49 UI, scanner, push notification code, OANDA integration, journal, lessons, Risk $15 and fixed Lot 0.01.

Deployment: Replace the existing frontend files from this ZIP in GitHub Pages. Backend changes are not required for this frontend report enhancement.

Validation: JavaScript syntax and ZIP integrity should be checked separately; live Gemini/OANDA behavior still requires testing after deployment.
