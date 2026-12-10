OANDA XAUUSD ACTIVE MONITOR — FIXED CORS + API URL
=================================================

1) GitHub Pages frontend
- Upload index.html, lessons.html, config.js and icon.png to the repository root.
- config.js is already set to: https://oanda-xauusd-api.onrender.com
- Your website: https://domog168.github.io/xauusd-trading-monitor/

2) Render backend
- Render service: oanda-xauusd-api
- Root Directory: repository root
- Build Command: npm install
- Start Command: npm start
- Runtime: Node.js 18 or newer

3) Render Environment Variables
Add these under Render > oanda-xauusd-api > Environment:
- OANDA_TOKEN = your NEW OANDA DEMO API token
- OANDA_ACCOUNT_ID = your OANDA DEMO account ID
- OANDA_ENV = demo
- ALLOWED_ORIGIN = https://domog168.github.io,https://oanda-xauusd-api.onrender.com

Important:
- ALLOWED_ORIGIN contains origins only: no /xauusd-trading-monitor path and no trailing slash.
- The comma-separated list allows both GitHub Pages and the Render-hosted page if you open it there.
- Save changes and let Render redeploy.
- Do not put OANDA_TOKEN or OANDA_ACCOUNT_ID in GitHub, index.html, or config.js.
- If a real token was ever exposed publicly, revoke it and create a new demo token.

4) Test endpoints
Health: https://oanda-xauusd-api.onrender.com/health
Price:  https://oanda-xauusd-api.onrender.com/api/oanda-price

Expected health response includes ok:true and credentialsConfigured:true.
Price endpoint should return JSON with bid, ask, mid, and time.
If credentialsConfigured is false, add OANDA_TOKEN and OANDA_ACCOUNT_ID in Render.
If price endpoint returns an OANDA authorization/account error, check the token, account ID, and OANDA_ENV. Use demo credentials with OANDA_ENV=demo.

5) Refresh the website
After GitHub Pages finishes publishing, open:
https://domog168.github.io/xauusd-trading-monitor/
Then press Ctrl+F5 (or clear cache) and check the LIVE feed status.
Render free services may sleep when idle; the first request may take around 50 seconds to wake up.

Advanced V2 update (2026-12-01)
- Risk Budget is advisory only; it no longer blocks a structurally valid SMC/ICT setup or changes structural SL.
- Floating P/L and SL/TP checks use executable quote side: Bid to close BUY, Ask to close SELL.
- Pending BUY limit touch is checked against Ask; pending SELL limit touch against Bid.
- Active trade monitor state and final result are saved in browser localStorage and restored after refresh (expires after 7 days).
- R:R minimum 1:1.2 and chart/price/structure validation remain in place.
- This is a signal/monitor tool only; it does not place broker orders. P/L excludes commission, swap and slippage.

V3 update (2026-12-01)
- server.js now serves index.html, lessons.html, config.js and icon.png, so the Render URL also works as a website; price is cached 1.5 s and rate limited per IP.
- index.html: 4 TF required, setup needs Sweep + Structure CONFIRMED, symbol/TF check, R:R >= 1.2 in prompt and code, BE alert at 1R, market-closed/stale feed handling, killzone badge uses New York time (DST-safe) and shows weekend closure, DOMPurify + pinned CDN versions, Gemini key sent in header (not URL).
- lessons.html: DST note, Sweep vs Breakout, CHoCH vs MSS, BE, R:R, status keywords, extended checklist; Thai typo fixed.
- index_oanda_active.html (duplicate) and check.js (old) are removed. Version history: CHANGELOG-KM.md


PATCH V3.4 — PERSISTENT SIGNAL / TRADE STATE
- Reset Picture ឬលុបរូបភាព មិនលុប Signal/Active Trade ដែលបានបង្កើតរួចទៀតទេ។
- Analysis result ត្រូវបានរក្សាទុកក្នុង IndexedDB ដើម្បីប្រើឡើងវិញពេល Upload រូបភាពដដែល។
- ពេលបង្ហាញ Cache ដែលមាន Signal ដូចគ្នា Trade State (WAITING/ACTIVE/STOPPED/TARGET) និង Alert Flags មិនត្រូវ Reset។
- ការធ្វើ Clear Browser Site Data / Clear Storage ដោយដៃ អាចលុប IndexedDB ទាំងអស់បាន។ កំណែនេះការពារការចុច Reset Picture និង Refresh ប៉ុណ្ណោះ មិនអាចរក្សាទុកក្រោយអ្នកលុប Browser Storage ទាំងស្រុងបានទេ។
