XAUUSD ICT + SMC — V51 THREE-AI CONSENSUS
=========================================

WHAT CHANGED
- Same uploaded chart images and same ICT/SMC prompt are sent independently to Gemini, OpenAI Vision, and Claude Vision.
- Each provider returns its own structured analysis. They do not receive the other providers' answers.
- The backend displays each provider vote, proposed Entry/SL/TP, and short rationale.
- A signal requires at least 2 of 3 providers to agree on the exact setup type AND have sufficiently close Entry/SL/TP levels.
- If fewer than two agree, or levels materially disagree, the consensus becomes NO SETUP.
- The existing independent frontend validator still runs after consensus and can veto the signal using OANDA evidence, structural SL, $15 max risk at 0.01 lot, TP1 minimum 1.5R, and price/entry checks. Majority vote cannot override these gates.
- Existing chart cache, journal, scanner, push alerts, Lessons, OANDA settings, and user preferences are retained.

RENDER ENVIRONMENT VARIABLES
Required secrets (never commit these to GitHub or enter them into the browser):
- GEMINI_API_KEY
- OPENAI_API_KEY
- ANTHROPIC_API_KEY

Optional model overrides (defaults are already configured):
- GEMINI_MODEL=gemini-3.5-flash-lite
- OPENAI_MODEL=gpt-4.1-mini
- ANTHROPIC_MODEL=claude-sonnet-4-5

DEPLOY
1. Keep the Render service root directory and build/start commands unchanged.
2. Upload/commit the updated v35_work files to the same backend repository.
3. Confirm all three API keys are set in Render > Environment.
4. Save changes and wait for deployment.
5. In the browser, refresh GitHub Pages with Ctrl+F5. The old browser-stored Gemini key is automatically removed; API keys now remain server-side.
6. Upload the same four XAUUSD charts (4H, 1H, 30m, 15m) and run analysis.

TEST STATUS / LIMITATIONS
- JavaScript syntax and ZIP integrity should be checked before deployment.
- Live provider calls cannot be confirmed without sending a real chart request against the user's Render environment and paid/active provider accounts.
- Provider model IDs can be overridden using the optional environment variables if the account does not have access to a default model.
- Each analysis invokes three separate provider APIs and may incur three sets of usage charges.
- This tool is an analysis aid, not an automated order execution system or a guarantee of results.
