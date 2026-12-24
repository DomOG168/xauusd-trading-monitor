OANDA XAUUSD ACTIVE MONITOR — FIXED CORS + API URL
=================================================

1) GitHub Pages frontend
- Upload index.html, config.js and icon.png to the repository root. (Lessons are built into index.html; no separate lessons.html is needed.)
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

PATCH V59 — SMC + ADAPTIVE MODE (2026-12-11)
SMC ថ្មី៖
- Swing Structure (pivot 5/5) ដែលមាន Valid Pullback; BOS និង CHoCH ដោយ candle បិទ។ trendBias ប្រើ Swing Structure (internal = fallback)។
- Inducement (IDM)៖ pullback internal ដំបូងនៅពីមុខ POI។ IDM ត្រូវបាន sweep = +10; នៅមិនទាន់ sweep = +2 និងព្រមានថាតម្លៃអាចទៅយក IDM មុន។
- POI Ranking៖ Extreme OB និង OB ដែល Sweep Liquidity ត្រូវបានជ្រើសមុន OB ធម្មតា។
- Strategy ថ្មី RANGE_SWEEP៖ Sweep គែម Range ហើយបិទត្រឡប់ចូលវិញ → Entry wick 50%, TP1 = EQ, TP2 = គែមម្ខាងទៀត។ SL មិនតូចជាង 0.5 ATR។
ADAPTIVE MODE (default)៖
- លក្ខខណ្ឌចាំបាច់តែប៉ុណ្ណោះ៖ POI fresh, SL តាមរចនាសម្ព័ន្ធ, R:R ≥ MIN_RR, SL < MAX_RISK_PRICE, មិនដេញតម្លៃ, គ្មាន News។
- អ្វីផ្សេងទៀតជាពិន្ទុ៖ Regime fit 15, HTF 15, Structure 10, R:R 10, POI 10, IDM 10, Premium/Discount 10 (−5 បើខុស), Killzone 8, Confirmation 8, SMT 8, Order flow 7, Tick volume 5, Liquidity pool 5, POI failed ក្រោយ MSS −15។
- Grade A ≥ 70 និង Grade B ≥ 55 = Push ជា Setup; Grade C = WATCH ប៉ុណ្ណោះ។ Push បង្ហាញ Grade និងចំណុចដែលខ្វះ (missingConfluence)។
- Regime fit៖ TRENDING ផ្តល់អាទិភាព Continuation, RANGE ផ្តល់អាទិភាព RANGE_SWEEP, TRANSITION ផ្តល់អាទិភាព Reversal ដែលមាន CHoCH។
- ចង់ត្រឡប់ទៅតឹងរ៉ឹងវិញ៖ Render TRADE_MODE=STRICT និង config.js TRADE_MODE = "STRICT"។

PATCH V60 — COUNTER-TREND ORDER FLOW + ASIAN SESSION (2026-12-11)
Strategy ថ្មី COUNTER_TREND_REVERSAL (SELL ក្នុង uptrend / BUY ក្នុង downtrend)៖
 1) Raid BSL/EQH នៅ H1 Premium (SELL) ឬ SSL/EQL នៅ Discount (BUY)
 2) Order-flow SHIFT: FVG ទិស trend ត្រូវ candle បិទទម្លុះ ក្រោយ raid (ក្លាយជា IFVG)
 3) CHoCH ដោយ candle បិទ
 4) Entry នៅ IFVG (CE) ឬ FVG/OB ថ្មី; SL លើ/ក្រោម raid (≥ 0.5 ATR)
 5) TP ឈប់មុន FVG របស់ H1 ទិស trend (HTF barrier) — counter-trend យកតែ retracement
 6) Push បង្ហាញ "COUNTER-TREND (½ risk)" — សូមប្រើ risk ពាក់កណ្តាល
Order Flow៖
 - State ថ្មី SHIFTING_BEARISH / SHIFTING_BULLISH
 - Order-flow shift ទៅទិស trade = +8 (M15/M30) ឬ +12 (H1)
 - Counter-trend ទាំងអស់ត្រូវមាន shift ទើប trade បាន; Continuation ផ្ទុយ HTF = WATCH ជានិច្ច (ស៊ីគ្នានឹង AI prompt)
Asian session៖
 - Asian Killzone 20:00–24:00 NY (≈ 08:00–12:00 កម្ពុជា ខែរដូវរងារ) = +4 (London/NY = +8); STRICT នៅតែទាមទារ London/NY
 - Asian Range: London/NY sweep Asian high ហើយបិទក្រោមវិញ = +8 សម្រាប់ SELL (Judas swing); sweep low = +8 សម្រាប់ BUY
 - Rollover 16:45–18:15 NY (≈ 04:45–06:15 កម្ពុជា) = បិទ signal ទាំងស្រុង (server + frontend)
/health៖ backgroundState.asianRange, backgroundState.rollover
ចំណាំ៖ Backtest មិនទាន់រួមបញ្ចូល COUNTER_TREND_REVERSAL ទេ ព្រោះវាត្រូវការទិន្នន័យ H1/H4 ព្រមគ្នា។

PATCH V61–V62 — SCANNER PANEL + ALERTS (2026-12-11)
- V61: ផ្ទាំង Auto Market Scanner ធ្លាប់ត្រូវ CSS លាក់ជានិច្ច → ឥឡូវបង្ហាញលទ្ធផល Backend រៀងរាល់ 30 វិនាទី។ Badge Asian = 20:00 NY ដូច Server; Badge ROLLOVER។
- V62: Push តែ Setup Grade A/B; WATCH ត្រូវ Push លុះត្រាតែពិន្ទុ ≥ GRADE_B (PUSH_WATCH=false បិទ WATCH ទាំងស្រុង)។ Grade C មិន Push ទៀតទេ។
- V62: Alert 20 ចុងក្រោយ ត្រូវបានរក្សាទុក (Redis 7 ថ្ងៃ) ហើយបង្ហាញក្នុងផ្ទាំង Scanner "ALERT ចុងក្រោយ"។ ចុច Notification → បើក App ទៅកាន់ Alert នោះផ្ទាល់។
- V62: RANGE_SWEEP ក្នុង Regime RANGE មិនត្រូវចាត់ទុកជា COUNTER-TREND ទៀតទេ។
- V62: RANGE_SWEEP TP1 = liquidity internal ជិតបំផុត (R:R ≥ MIN_RR), TP2 = EQ ឬគែម range — មិនមែន TP1 នៅឆ្ងាយ 10R+ ទៀតទេ។


PATCH V63–V70 (សង្ខេប — កែដោយក្រុមការងារផ្សេង ហើយត្រូវបានពិនិត្យ)
- V63/V64: Breakout-Retest, AMD, Silver Bullet (ជា confluence), OTE, Detection diagnostics។
- V65/V66: SL ≥ 0.5 ATR, TP ឆ្ងាយត្រូវ WATCH, POI score រាប់តែ SMC quality tags, Breakout នៅ Premium ≤ Grade B, តម្លៃ AI ខុសពី OANDA > 3 ATR = បដិសេធ។
- V68: Breakout តឹងរ៉ឹង (valid swing/EQH-EQL + FVG), WATCH POI Price Zone។
- V69: GRADE_B 52, WATCH → LIMIT READY (តាមរយៈ validator ដដែល)។
- V70/V70.1/V70.2: Newswire (Fed/BLS/BEA/GDELT), Gemini បកប្រែ + cache, Intelligence panel, Journal stats, Signal Event Log, signalId ថេរ។

PATCH V71 — មើល CHANGELOG-KM.md (Forward Test, Risk Manager, Calendar, Replay, Chart, Security, Tests)។
គន្លឹះប្រើ V71៖
1) កំណត់ Redis (Upstash) ក្នុង Render ដើម្បីរក្សា Forward Test/Alert history។
2) កំណត់ API_SECRET ក្នុង Render (ស្រេចចិត្ត) ហើយ ALLOWED_ORIGIN ត្រូវមាន GitHub Pages របស់អ្នក។
3) Trade Demo 4–6 សប្តាហ៍ ហើយមើល Forward Test: Strategy/Grade ណាមាន Avg R > 0 ជាមួយ ≥ 30 Trade។


PATCH V71.5 — KEEP-ALIVE (សំខាន់បំផុតសម្រាប់ Auto Scan 24/7)
Render Free ដេកក្រោយ 15 នាទីគ្មាន traffic ហើយនឹងមិនអាចភ្ញាក់ដោយខ្លួនឯងបានទេ។ ធ្វើទាំង 2 ជំហាន៖
1) UptimeRobot (ឥតគិតថ្លៃ): uptimerobot.com → Add New Monitor → HTTP(s) → URL = https://<service>.onrender.com/health → Interval 5 minutes។
2) GitHub Action (បម្រុង): GitHub repo → Settings → Secrets and variables → Actions → Variables → New repository variable: BACKEND_URL = https://<service>.onrender.com (គ្មាន / ចុងក្រោយ)។ Workflow "keepalive" ដំណើរការរៀងរាល់ 10 នាទី។
3) Server ping ខ្លួនឯងរៀងរាល់ 9 នាទី (បើក default) — ចាំបាច់ប៉ុន្តែមិនគ្រប់គ្រាន់ម្នាក់ឯងទេ។
ចំណាំ៖ Render Free មាន 750 ម៉ោង/ខែ — Service មួយដំណើរការ 24/7 = 744 ម៉ោង (ល្មម) ប៉ុន្តែបើមាន Free Service ច្រើននឹងអស់។ ពិនិត្យក្នុង App: Home → Auto Market Scanner → "Keep-alive ON" និង "Server ធ្លាប់ដេក".
ពិនិត្យ News: App → NEWS → បន្ទាត់ "ប្រភព: ✓/✗"។


PATCH V72 — AUTO SIGNAL PAGE
- ប៊ូតុង AUTO ក្នុង Header → Signal សកម្មតែមួយ + ស្ថានភាព + Live P/L + Signal ដែលបានចប់។ មើល CHANGELOG-KM.md។
- Render env ថ្មី (មានតម្លៃ default ក្នុង render.yaml): SIGNAL_LOCK, MISSED_PROGRESS, DEAD_KEEP_HOURS (default 168 ម៉ោង = 7 ថ្ងៃ), PUSH_SIGNAL_EVENTS, PUSH_REVERSAL_WARNING។
- ត្រូវការ Redis ដើម្បីរក្សា Signal ពេល Render restart (បើគ្មាន Signal live បាត់ ហើយ Lock ត្រូវរំសាយ)។
- មិនទាន់ធ្វើ: Auth (secret), ផ្ទេរ Gemini ទៅ Backend, បំបែក server.js ជា module។


V72 — MOBILE APP UI / SINGLE-FILE LESSONS
- Mobile navigation uses a compact three-line menu; Home, AUTO, NEWS, TOOLS and Lessons stay inside index.html.
- Lessons are embedded in index.html; lessons.html is no longer required.
- Auto Scanner panel is moved to AUTO; local Trade Journal is moved to TOOLS. Home no longer repeats those panels.
- AUTO page focuses on the current active signal; finished-signal lists are hidden from the user view while existing tracking remains intact.
- Tools sections are collapsible; the clear-view button only collapses panels and does not erase saved paper-trade records.
- Gemini news translation defaults to gemini-3.5-flash-lite. Retired Gemini 2.5 / 3.1 Flash-Lite values in Render GEMINI_MODEL are automatically redirected to gemini-3.5-flash-lite.
- Background News Push sends HIGH-impact headlines from all sources by default (maximum 3/hour); set NEWS_PUSH_ALL_HIGH=false to restrict to official sources. It requires browser notification permission, a saved push subscription, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and Upstash Redis settings on Render. iPhone web push requires the app to be added to the Home Screen and notifications allowed.
- Market closed is a real exchange-hours state. The scanner/market guard is not bypassed to force a signal when the market is closed.

PATCH V73.4 — STATS / CALENDAR / STRATEGY SWITCHES
- កែ: Stub CLOSED រក្សា R; Calendar សប្តាហ៍គ្មាន USD high-impact មិនទប់ signal; DEAD_KEEP_HOURS ដំណើរការវិញ; Fill candle មិនរាប់ TP មុន fill។
- Env ថ្មី (default ក្នុង render.yaml): PD_HARD_GATE=true, PROTECTED_SWING_SL=true, HTF_BARRIER_MODE=TRIM (TRIM|BLOCK|OFF)។
- ពិនិត្យ /api/calendar: fresh=true ហើយ newsStatus=CLEAR មុនរំពឹង signal។ មើល CHANGELOG-KM.md។

PATCH V73.5 — REJECTION VISIBILITY + LIVE GUARD
- /api/signals → engine.blockerStats.silentRejections: មូលហេតុដែល setup ត្រូវបដិសេធមុន Grade (ឃើញក្នុង Auto Scanner ផងដែរ)។ ប្រើវាដើម្បីសម្រេចថាត្រូវបិទ PROTECTED_SWING_SL / HTF_BARRIER_MODE ឬអត់។
- Live guard ពិនិត្យ Entry (មិនមែនទាំង zone)។

PATCH V74 — ADVANCED ORDER FLOW + ICT/SMC AUTO ENGINE
- កែតែ Auto Analysis Engine (server.js); UI/Push/News/Tools/Lesson/Journal/Render/API ដដែល។ មើល CHANGELOG-KM.md (V74) សម្រាប់បញ្ជីពេញ។
- Env ថ្មី: COUNTERTREND_MODE=AUTO|OFF (ជំនួស ALLOW_COUNTERTREND), FLOW_GATE=true, PD_ADAPTIVE=true។ ពី v73.4: PD_HARD_GATE, PROTECTED_SWING_SL, HTF_BARRIER_MODE។
- **ត្រូវកែ Render Dashboard ដោយដៃ** ប្រសិនបើ service មាន ALLOW_COUNTERTREND=false ពីមុន៖ V74 មិនអើពើវាសម្រាប់ counter-trend ដែលបានផ្ទៀងផ្ទាត់; ដាក់ COUNTERTREND_MODE=OFF បើចង់បិទពិតៗ។
- ពិនិត្យបន្ទាប់ពី deploy: /api/signals → engine.orderFlow (BUY/SELL flow score, control, MTF agreement), engine.detectionDiagnostics[].failures (មូលហេតុ detector), engine.setupProgress (WATCH + trigger)។
