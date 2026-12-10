XAUUSD ICT + SMC MONITOR — V3.7 STRUCTURAL SL REFINEMENT

V3.7 builds on the V3.6 Auto Scanner project. Main change:
1) SL selection now prefers the nearest genuinely valid structural invalidation (protected 15m/30m swing or actual OB/FVG boundary) instead of defaulting to the farthest external swing.
2) If SL distance exceeds 0.40% of entry, the app displays an advisory WIDE SL REVIEW warning and asks the analysis to compare nearer valid structure.
3) This 0.40% value is only a review trigger, NOT a hard stop-distance rule. The app must never squeeze SL into invalid structure. If no defensible nearer invalidation exists, the correct result is NO SETUP / wait for a better entry.
4) Structural SL/TP, liquidity targets, fixed lot 0.01 and minimum R:R 1:1.2 are retained.
5) The analysis prompt replaces the long generic Risk Management section with a concise Trade Quality & Execution Monitor. Fixed-lot estimated gross risk remains informational only.
6) V3.6 Auto Market Scanner and OANDA candle endpoint are retained.

Deploy:
- Replace the repository-root index.html with this ZIP's v35_work/index.html and commit.
- Replace the Render service's server.js with this ZIP's v35_work/server.js only if your deployed backend is not already the matching V3.6 backend. V3.7 changes the frontend analysis rules; the V3.6 server.js is retained unchanged.
- Keep config.js and existing Render environment variables unchanged.
- Refresh the site after GitHub Pages deploys.

Checks performed in this build:
- node --check server.js: PASS
- node --check check.js: PASS
- Inline JavaScript in index.html: PASS
- No live OANDA/Render runtime test was performed.
