XAUUSD ICT + SMC — V52.1 FREE-TIER 3-AI STABILITY FIX
======================================================

FIXES
1. GROQ INPUT TOKEN LIMIT
   - All providers receive the same prompt after removing duplicated long structural SL/TP instructions.
   - The compact shared prompt preserves ICT/SMC evidence requirements, swing-entry preference, structural SL, liquidity-based TP, fixed 0.01 lot, $15 gross-risk filter and minimum TP1 R:R 1.5.
   - If Groq still reaches its rolling input-token-per-minute quota, wait for the quota window to reset. Do not upgrade or add payment details.

2. OPENROUTER JSON PARSING
   - Request JSON-object output mode.
   - Parse complete JSON even if a provider adds a short preamble or Markdown fence.
   - Strip hidden <think> blocks and report a short response preview / finish reason when output is empty or malformed.
   - Provider errors remain visible; no synthetic vote is created.

UNCHANGED
- Gemini + Groq + OpenRouter remain independent providers.
- Same prompt/schema/images are sent to all three.
- 2/3 agreement and materially compatible Entry/SL/TP are still required.
- Fixed lot 0.01, maximum gross risk filter $15, TP1 minimum 1.5R, structural SL and liquidity-based TP remain.
- Existing UI, OANDA feed, Lessons, scanner, journal, notifications and cache are unchanged.

DEPLOY
1. Replace the existing backend files in the Render-connected repository with the files from this ZIP, preserving the existing repository root and Render settings.
2. Keep GEMINI_API_KEY, GROQ_API_KEY and OPENROUTER_API_KEY in Render Environment only.
3. Save/deploy and wait for Render to become Live.
4. Update GitHub Pages static files from this ZIP (index.html, lessons.html, config.js, service worker, manifest and icon) while preserving repository structure.
5. Hard refresh the website (Ctrl+F5), upload the same four XAUUSD charts and run one analysis.
6. Inspect /api/ai-consensus. A genuine 3/3 run requires providerStatus.gemini.ok, providerStatus.groq.ok and providerStatus.openrouter.ok all true.

TEST STATUS
- server.js passed Node syntax check.
- ZIP integrity is checked before delivery.
- Live provider calls were not tested because they require the user's private API keys and available free-tier quotas.
