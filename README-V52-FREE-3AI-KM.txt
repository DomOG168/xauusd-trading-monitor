XAUUSD ICT + SMC — V52 FREE-TIER 3-AI CONSENSUS
================================================

PROVIDERS
- Gemini API: GEMINI_API_KEY (existing provider; current Gemini model default retained).
- Groq Vision: GROQ_API_KEY, model qwen/qwen3.8-27b. Groq vision accepts up to 3 images per request.
- OpenRouter: OPENROUTER_API_KEY, model nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free. This is a zero-price free model variant with image input.

IMAGE HANDLING
- Standard 4-timeframe analysis combines the four original chart screenshots into one labeled 2x2 JPEG collage in the browser. The exact same composite bytes and prompt are sent independently to all three providers. This avoids Groq's 3-image maximum.
- Key Levels mode with four uploads keeps original image #1 untouched as the master chart and combines uploads #2-#4 into a source-chart collage. This preserves master-chart overlay coordinates.
- For up to three images, the original compressed image payloads are passed through unchanged.

CONSENSUS AND SAFETY
- Each provider receives the same prompt/schema/images independently; no provider sees another provider's response.
- A valid final trade signal still requires at least 2 of 3 matching setup types and materially compatible Entry/SL/TP. If fewer than two providers succeed or agree, final status is NO_SETUP.
- Existing frontend OANDA/ICT/SMC validator remains authoritative: fixed lot 0.01, structural SL, max gross risk $15 filter, TP1 minimum 1.5R, price-side and execution checks.
- Provider failures and free-tier rate-limit errors are shown explicitly; the app must not fake a 2/3 vote.

RENDER ENVIRONMENT VARIABLES
Required secrets (Render Dashboard > oanda-xauusd-api > Environment):
- GEMINI_API_KEY
- GROQ_API_KEY
- OPENROUTER_API_KEY

Optional model overrides:
- GEMINI_MODEL=gemini-3.5-flash-lite
- GROQ_MODEL=qwen/qwen3.8-27b
- OPENROUTER_MODEL=nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free

Remove old OPENAI_API_KEY and ANTHROPIC_API_KEY variables if they are no longer used. Do not put any API keys in index.html, config.js, GitHub, or chat.

FREE-TIER LIMITATIONS
- Free plans have quotas, request/token limits, temporary model availability constraints and may return 429/503 errors. They are not guaranteed production capacity.
- OpenRouter free model variants currently have a low daily request allowance (50/day and 20/minute for accounts without purchased credits; provider/model limits can also apply).
- Groq Qwen vision currently accepts at most 3 images and has free-tier limits; current account limits are visible in Groq Console.
- Gemini free quotas vary by model, region, and account.
- Auto Scanner should not call all three providers every 60 seconds. Keep price/candle scanning independent and invoke multi-AI only on explicit chart analysis or a candidate setup.

DEPLOY
1. Upload/commit the updated v35_work files to the existing backend repository, keeping Render root/build/start settings unchanged.
2. Add the three provider keys above in Render Environment.
3. Save changes and wait for successful deployment.
4. Update GitHub Pages with the new index.html and related static files from this ZIP.
5. Hard refresh the website (Ctrl+F5), upload four charts in the order you intend, then run analysis.
6. In /health verify aiProvidersConfigured.gemini, groq, and openrouter are true. This only confirms keys exist, not that credits/quota/model access is valid.
7. Inspect the ai-consensus response. A successful 3/3 run should show all three providerStatus entries ok:true.

TEST STATUS
- Syntax and package/ZIP integrity checks must be run before deployment.
- Provider live calls require the user's own API keys and cannot be verified from this local build.
- This is an analysis aid, not automatic order execution or a guarantee of trading results.


V52.1 STABILITY FIX
- All three providers now receive the same compacted ICT/SMC prompt and identical schema.
- Removed duplicated long SL/TP instruction blocks while preserving structural SL, liquidity TP, 0.01 lot, $15 risk filter, and minimum 1.5R rules. This reduces Groq input-token pressure.
- OpenRouter requests JSON mode and the parser tolerates a JSON object wrapped in a short preamble/fence; malformed/empty output reports a useful response preview/finish reason.
- These changes do not guarantee that a free-tier quota will be available. If Groq still returns an ITPM limit, wait for the rolling minute quota to reset or reduce image dimensions in the browser before analysis.
