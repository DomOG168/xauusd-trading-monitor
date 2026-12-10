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
- R:R minimum 1:1.5 and chart/price/structure validation remain in place.
- This is a signal/monitor tool only; it does not place broker orders. P/L excludes commission, swap and slippage.

V3 update (2026-12-01)
- server.js now serves index.html, lessons.html, config.js and icon.png, so the Render URL also works as a website; price is cached 1.5 s and rate limited per IP.
- index.html: 4 TF required, setup needs Sweep + Structure CONFIRMED, symbol/TF check, R:R >= 1.5 in prompt and code, BE alert at 1R, market-closed/stale feed handling, killzone badge uses New York time (DST-safe) and shows weekend closure, DOMPurify + pinned CDN versions, Gemini key sent in header (not URL).
- lessons.html: DST note, Sweep vs Breakout, CHoCH vs MSS, BE, R:R, status keywords, extended checklist; Thai typo fixed.
- index_oanda_active.html (duplicate) and check.js (old) are removed. Version history: CHANGELOG-KM.md


PATCH V3.4 — PERSISTENT SIGNAL / TRADE STATE
- Reset Picture ឬលុបរូបភាព មិនលុប Signal/Active Trade ដែលបានបង្កើតរួចទៀតទេ។
- Analysis result ត្រូវបានរក្សាទុកក្នុង IndexedDB ដើម្បីប្រើឡើងវិញពេល Upload រូបភាពដដែល។
- ពេលបង្ហាញ Cache ដែលមាន Signal ដូចគ្នា Trade State (WAITING/ACTIVE/STOPPED/TARGET) និង Alert Flags មិនត្រូវ Reset។
- ការធ្វើ Clear Browser Site Data / Clear Storage ដោយដៃ អាចលុប IndexedDB ទាំងអស់បាន។ កំណែនេះការពារការចុច Reset Picture និង Refresh ប៉ុណ្ណោះ មិនអាចរក្សាទុកក្រោយអ្នកលុប Browser Storage ទាំងស្រុងបានទេ។


PATCH V57 — ICT/SMC FIXES (2026-12-10)
- server.js: ជួសជុល bug `const qualityScore` ដែលធ្វើឱ្យ Background Scan crash រាល់ពេលរកឃើញ setup (Push Alert មិនដែលចេញ)។
- Scanner: បន្ថែម Premium/Discount (H1 dealing range, BUY ≤ EQ / SELL ≥ EQ), Killzone NY time (London 02-05, NY 07-10), News blackout (−30/+15 នាទី), និង HTF filter (countertrend = WATCH ប៉ុណ្ណោះ)។ Setup ដែលមិនឆ្លងតម្រង នៅតែជា WATCH ជាមួយមូលហេតុ។
- Order Block ត្រូវមាន FVG ក្នុង displacement leg ទើបរាប់ថាត្រឹមត្រូវ។
- TP1 = liquidity ជិតបំផុត (internal), TP2 = external range liquidity (ថ្មី)។
- Backtest គិត spread (default $0.30; ប្តូរបានដោយ ?spread=0.4)។
- R:R អប្បបរមា 1:1.5 ដូចគ្នាគ្រប់កន្លែង (config.js MIN_RR + Render MIN_RR)។
- config.js: STRICT_ICT = true, HTF_FILTER = true (AI ចូលតែតាមទិស 4H/1H)។ ចង់ត្រឡប់ទៅរបៀបចាស់ ដាក់ false។
- Render Environment ថ្មី (ស្រេចចិត្ត): MIN_RR, MAX_RISK_PRICE, BACKTEST_SPREAD, ALLOW_COUNTERTREND, REQUIRE_KILLZONE, NEWS_EVENTS (ISO UTC ញែកដោយក្បៀស ឧ. 2026-12-11T13:30:00Z)។

PATCH V58 — ORDER FLOW (ICT) + SMT + TICK VOLUME (2026-12-10)
- Order Flow State (M15/M30/H1/H4): រាប់ FVG bullish/bearish ថ្មីៗ ដែលទប់បាន (held) ឬត្រូវ candle បិទទម្លុះ (failed)។ BULLISH / BEARISH / MIXED។
  • Order flow ស្របទិស Setup = +5 ពិន្ទុ។
  • បើ FVG ទិសដូច Setup ត្រូវបំបែកក្រោយ MSS = Order flow មិនត្រូវបានគោរព → WATCH ប៉ុណ្ណោះ។
- SMT Divergence (XAU vs XAG): ពេលមាស Sweep low តែប្រាក់មិនធ្វើ lower low (ឬច្រាសមកវិញសម្រាប់ SELL) = +10 ពិន្ទុ។ REQUIRE_SMT=true ធ្វើឱ្យវាជាលក្ខខណ្ឌចាំបាច់សម្រាប់ Reversal។ បើទាញទិន្នន័យ XAG មិនបាន Scan នៅតែដំណើរការ។
- Tick Volume: Candle Displacement/Impulse ត្រូវមាន tick volume ≥ 1.2× មធ្យម 20 candle (MIN_DISP_TICKVOL, 0 = បិទ)។ ប្រើក្នុង Backtest ដែរ។ ចំណាំ៖ tick volume = ចំនួនដងតម្លៃប្រែប្រួល មិនមែន volume ពិតទេ។
- /health → backgroundState.orderFlow បង្ហាញស្ថានភាព order flow គ្រប់ TF។
