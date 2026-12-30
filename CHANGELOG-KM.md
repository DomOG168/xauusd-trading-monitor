# V74.11 — Evidence-Based MTF / Countertrend Validation

- Removed the M15+M30 both-must-confirm hard gate from countertrend validation.
- A directional execution-timeframe control or confirmed shift can satisfy execution-flow evidence; opposing confirmation-timeframe flow is retained as a confidence warning, not an automatic veto.
- Removed the unconditional TREND_CONTINUATION-against-HTF veto. All opposing-HTF candidates now pass through the same evidence threshold and mandatory structural SL / worst-case RR / risk checks.
- Countertrend evidence remains adaptive (3 of 5 evidence groups plus sweep-or-MSS core); risk, structural invalidation, minimum RR, and execution-timeframe flow remain mandatory.
- This does not force READY signals. Conflicting MTF flow can lower score and remain visible in diagnostics.

# V74.10 — Adaptive Strategy Refinement

- Removed the unconditional hard veto on TREND_CONTINUATION candidates merely because H4/H1 bias is opposite.
- Opposing-HTF candidates now go through the evidence-based countertrend validation checklist instead.
- Structural invalidation SL, worst-case RR, risk cap, and confirmation safeguards remain mandatory.
- No signal is forced; rejected candidates remain WATCH and other candidates can still be evaluated.
- News remains advisory-only; News push remains disabled.

# V74.9 — Adaptive WATCH Push Fix

- WATCH alerts now default to Grade B or better (previously Grade A only).
- Default blocked/WATCH alert rate limit increased from 2 to 6 per hour; candidate deduplication remains enabled.
- News blackout no longer suppresses WATCH notifications; news remains advisory-only.
- Rollover and stale-data protections remain in place.
- Structural SL, risk cap, minimum RR, and confirmation checks are not bypassed. WATCH notifications are informational, not orders.

# V74.3 — AUTO ENGINE P/D + DIAGNOSTICS PATCH (based on supplied V74.2)

**កែប្រែដែលបានអនុវត្តក្នុង ZIP នេះ**
1. **P/D Weighted Context** — `PD_HARD_GATE` លំនាំដើមប្តូរទៅ `false` ហើយ `render.yaml` ក៏កំណត់ `false` ដែរ។ P/D នៅតែប៉ះពាល់លើ Score និងបង្ហាញជា FAVORABLE / UNFAVORABLE_WEIGHTED_ONLY; វាមិនមែនជា Blind Hard Block លើ Countertrend sweep ទៀតទេ។ អ្នកអាចបើក Hard Gate វិញដោយកំណត់ `PD_HARD_GATE=true` ដោយចេតនា។
2. **Countertrend Checklist** — Sweep ត្រូវបានវាយតម្លៃតាម Sweep/Reclaim ពិត មិនត្រូវបរាជ័យដោយសារ P/D មិនអំណោយផលតែមួយមុខ។ Risk, R:R, MSS, displacement, fresh POI និង flow confirmation នៅតែត្រូវឆ្លង។
3. **Full Candidate Diagnostics** — Candidate រក្សា blocker ទាំងអស់, score breakdown ពេញ, missing confluence ពេញ និង Countertrend sub-checks; មិនកាត់ត្រឹម 4 ចំណុចក្នុង Candidate Pool ទៀតទេ។
4. **Scope** — កែតែ `server.js`, `render.yaml`, `tests/engine.test.js` និងឯកសារកំណត់ត្រានេះ។ `index.html`, UI, Screenshot Chart Signal, News, Tools, Journal, Push និង API contract មិនត្រូវបានកែ។

**Verification**
- `node --check server.js` — PASS
- `node --test tests/engine.test.js` — 58/58 PASS
- Full `npm test` — មិនទាន់អាចបញ្ជាក់ PASS៖ server integration/smoke tests មិនអាចចាប់ផ្តើម server បាន ព្រោះ `web-push` dependency មិនមាននៅក្នុង environment; `npm install` ក៏ Timeout។ មិនបាន Live-test OANDA / Render / Redis / Push ទេ។

**នៅសល់ពី Scope 10 ចំណុច (មិនអះអាងថាបានបញ្ចប់ក្នុង Patch នេះ)**
- POI Reaction ពេញលេញសម្រាប់ OB / Breaker / Mitigation មិនទាន់បានបន្ថែមជាឯករាជ្យក្នុង Order Flow engine។
- MTF synchronization ត្រូវការការផ្ទៀងផ្ទាត់បន្ថែមលើការប្រើ M5/M15/M30/H1/H4 ទាំងអស់ និង data freshness។
- Candidate Recovery, Regime adaptation, multi-POI discovery និង strategy validation មានមូលដ្ឋានខ្លះរួចក្នុង V74.2 ប៉ុន្តែមិនទាន់បានធ្វើ refactor/coverage ពេញលេញតាម Scope 10 ចំណុចទេ។
- មិនមានទិន្នន័យ DOM / Footprint / true CVD ពី OANDA candle feed ទេ; មិនបង្កើតទិន្នន័យទាំងនេះក្លែងក្លាយឡើយ។

---

# V73 — ACTIVE ORDER FLOW / EXECUTION / LIFECYCLE STABILITY PATCH (based on supplied V72.1)

បានកែចំណុចដែលអាចផ្ទៀងផ្ទាត់ពី Source Code ដោយរក្សា `index.html` UI និងមុខងារចាស់។

1. **Adaptive Premium/Discount** — P/D នៅតែជាពិន្ទុ Confluence ក្នុង ADAPTIVE ហើយមិន Block setup តែមួយមុខទៀតទេ។ STRICT នៅតែអាចប្រើ P/D ជា Hard Gate។
2. **News Calendar State** — បំបែកជា `CLEAR`, `BLACKOUT`, `UNKNOWN`។ Calendar ថ្មី និងគ្មាន Event = CLEAR; Event ក្នុង Window = BLACKOUT; Calendar ចាស់/បរាជ័យ/មិនទាន់ Fetch = UNKNOWN ហើយ Scanner មិនអនុញ្ញាត Executable Signal រហូតដល់មាន Calendar Fresh។
3. **Candidate Guard Fallback** — ពិនិត្យ Candidate ដែលមិនមែន Repeat តាមលំដាប់ Quality រហូតដល់រកឃើញ Candidate ដែល Live OANDA Bid/Ask និង Spread Guard អនុញ្ញាត។ Candidate ដំបូងដែល Block នៅតែរក្សាទុកសម្រាប់ GUARD/diagnostic ប្រសិនបើគ្មាន Candidate ណាមួយឆ្លង។ Quote ត្រូវបានយកម្តងក្នុង Scan ហើយប្រើសម្រាប់ Guard ទាំងអស់។
4. **Trade Lifecycle Sync** — `sanitizeTrade()` រក្សា `createdAt`, `updatedAt`, `filledAt`, `closedAt`; `mergeTrade()` មិនបាត់ `filledAt` ពេល Browser Sync ផ្ញើទិន្នន័យដែលគ្មាន timestamp នោះទេ។
5. **M5 Exit Ordering** — ពិនិត្យ M5 candles តាមលំដាប់ពេលវេលា; Event ដំបូងជាអ្នកកំណត់លទ្ធផល។ បើ SL និង TP ប៉ះក្នុង M5 candle តែមួយដែលមិនអាចដឹងលំដាប់ Tick បាន នឹងប្រើ SL-first ជាការប៉ាន់ប្រមាណ Conservative។
6. **No-credential API behavior** — `/api/signals` មិនព្យាយាមហៅ OANDA Price Endpoint ពេលមិនមាន OANDA Token/Account ID ទេ ដើម្បីកុំឱ្យ Health/Smoke Test រង់ចាំ Retry មិនចាំបាច់។
7. **Tests** — បន្ថែម Tests សម្រាប់ Calendar State, chronological M5 exits, same-candle SL-first និង `filledAt` preservation។

**Verification ក្នុង Environment នេះ:**
- `node --check server.js` — PASS
- Inline JavaScript ក្នុង `index.html` — 11/11 blocks PASS
- `node --test tests/engine.test.js tests/smoke.test.js tests/oanda-retry.test.js` — 40/40 PASS នៅពេលប្រើ temporary local `web-push` test stub ដើម្បីអនុញ្ញាតឱ្យ Test Server ចាប់ផ្តើម។ Stub មិនត្រូវបានដាក់ក្នុង ZIP។
- ការដំឡើង Dependency ពិតតាម `npm ci` មិនបានបញ្ចប់ក្នុង Sandbox ដោយសារ Timeout។ ដូច្នេះ `web-push` dependency ពិត និង Production Push Delivery មិនត្រូវបានផ្ទៀងផ្ទាត់នៅទីនេះទេ។ Render ត្រូវប្រើ `npm install` តាម `package-lock.json`។
- មិនបាន Live-test OANDA / Render / Redis / Gemini / Push ពី Production ទេ។

**ចំណុចដែលនៅមិនទាន់អះអាងថាបានដោះស្រាយពេញលេញ:** Screenshot POI របស់ Gemini មិនទាន់មាន Candle-by-candle independent proof ពី OANDA សម្រាប់ FVG/OB ទាំងអស់; P/D dealing range នៅតែជា Pivot-based approximation មិនមែន impulse-leg model ពេញលេញ។ M5 same-candle ordering នៅតែជា Conservative assumption ព្រោះ M5 OHLC មិនបង្ហាញ Tick sequence។

---

# V72 AUTO SIGNAL PAGE + ONE-SIGNAL-AT-A-TIME (based on V71.5 — Signal Engine មិនត្រូវបានកែប្រែ: Scan 200 ដងលើទិន្នន័យដូចគ្នា លទ្ធផលដូចគ្នា 200/200)

សំណើ → ការអនុវត្ត
- "Signal ម្តងមួយ រង់ចាំចប់សិនទើបចេញថ្មី": Signal ដែលជូនដំណឹង (ALERT) មានស្ថានភាព PENDING (រង់ចាំ Entry) → FILLED (ក្នុង Trade) → ចប់ (TP1 / SL / Time-out / បាត់ឱកាស / ផុតកំណត់ / បោះបង់)។ ដរាបណា Signal មួយ **live** Scanner មិនចេញ Alert ថ្មីទេ (Setup ថ្មីត្រូវកត់ជា HELD)។ Lock ផ្អែកលើម៉ោងផងដែរ (expiresAt) ដូច្នេះមិនអាចជាប់គាំងបើ Evaluator បរាជ័យ។ បិទបានដោយ SIGNAL_LOCK=false។
- Reversal Warning: ពេល Signal live ហើយមាន Setup ទិសផ្ទុយខ្លាំង (Grade A) → បង្ហាញព្រមានក្នុងកាត + Push មួយដង (តែពេលក្នុង Trade) — **មិនមែន Signal ថ្មីទេ**។
- Page ថ្មី "AUTO" (ប៊ូតុងក្នុង Header, មានចំណុចបៀតពេលមាន Signal live): កាត Signal តែមួយ — ទិស/Strategy/Grade, Stepper (Signal → Entry → TP/SL), Entry/SL/TP1/TP2/BE, តម្លៃ Live + ចម្ងាយដល់ Entry/ដល់ SL/ដល់ TP1, **Live P/L (R)** + Progress bar SL→TP1, "អ្វីដែលត្រូវធ្វើ", ហេតុអ្វីបាន Signal (ពិន្ទុ), ប៊ូតុង បោះបង់/បិទដោយដៃ (ចុច 2 ដង), រាប់ថយក្រោយផុតកំណត់។ ក្រោមមាន Signal ដែលបានចប់ + ស្ថិតិ (បើ < 30 ឃើញ "ទិន្នន័យតិច")។
- Push ថ្មី: Entry Fill (Paper), TP1 HIT / SL HIT, Cancel, Near-entry — ចុចបើកទំព័រ AUTO ផ្ទាល់ (#auto)។
- "លុប Signal ដែលហួស Miss Entry / TP / SL": Signal ដែល **បាត់ឱកាស** (តម្លៃរត់ 60% ទៅ TP1 មិនទាន់ Fill ឬប៉ះ TP1 មុន Fill — MISSED_PROGRESS), **ផុតកំណត់**, ឬ **បោះបង់** ត្រូវលុបចេញពីគ្រប់បញ្ជី (Home Alert history, Tools Paper trading, AUTO) ហើយរក្សាត្រឹមកំណត់ត្រាតូច (stub) សម្រាប់ស្ថិតិ Fill% ក្រោយ 6 ម៉ោង (DEAD_KEEP_HOURS)។ ហេតុផលត្រូវបង្ហាញក្នុង Archive 24 ម៉ោង។
- Tools → Paper trading: បញ្ជីមេបង្ហាញតែ Signal របស់អ្នក (ALERT); Ideas BLOCKED/Shadow ដាក់ក្នុង "details" បិទជាមុន; Signal ស្លាប់មិនបង្ហាញទេ។
- Cooldown Alert ទិសដដែលពី 60 → 15 នាទី (Lock ធានាលំដាប់ហើយ); ទិសផ្ទុយ 10 នាទី; Zone ដដែល 4 ម៉ោងនៅរក្សា។

Bug ដែលរកឃើញពេលសរសេរ Test: buildSignalCard ចាត់ទុក Quote ដែលបាត់ (null) ជាតម្លៃ 0 (Number(null)=0) → បង្ហាញតម្លៃ 0 និងចម្ងាយខុស។ កែរួច + មាន Test។

Tests: 37 (បន្ថែម: Missed-progress, Lock/Expiry, Prune→Stub + Dedupe, Cancel, Card, Reversal Warning, Signal-event Push, /api/signals + Cancel gate)។

កំណត់ត្រា: នេះជា Paper tracking — មិនបញ្ជា Order ក្នុង Broker ទេ។ "FILLED" សន្មតថា Limit ត្រូវ Fill ពេលតម្លៃ (បូក Spread) ប៉ះ Entry — Broker របស់អ្នកអាចខុស។

# V71.5 RELIABILITY + VISIBILITY PATCH (based on V71.4.3 — Signal Engine មិនត្រូវបានកែប្រែ: Scan 200 ដងលើទិន្នន័យដូចគ្នា លទ្ធផលដូចគ្នា 200/200)

បញ្ហាដែលអ្នកឃើញ → ដំណោះស្រាយ
- "SCAN ERROR — OANDA candles returned HTTP 504" + Structure UNKNOWN: OANDA ឆ្លើយ 429/5xx ជាបណ្តោះអាសន្ន។ ឥឡូវ Retry 3 ដង (0.5s/1.5s/3.5s) ហើយបើ OANDA ដាច់យូរ ប្រើ Candle ចុងក្រោយ (≤ 10 នាទី) ដោយដាក់ស្លាក stale — Scan នៅដំណើរការ តែ **មិនផ្ញើ Alert លើ Data ចាស់**។ ទិន្នន័យ Scan ចុងក្រោយ (Structure/Order Flow/Candidates) ត្រូវរក្សាទុកក្នុង Redis ហើយ restore ពេល Server ចាប់ផ្តើម → UI មិនទទេទៀត។
- "Last backend scan: 17s ago" ទាំងដែល Scan Error: Bug — ពេល Scan បរាជ័យ Code ធ្លាប់ដាក់ម៉ោង "ជោគជ័យ" ថ្មី។ ឥឡូវ lastScan = ជោគជ័យពិត; lastAttempt/lastErrorAt/consecutiveErrors ដាច់ដោយឡែក។
- Auto Scan ស្កេនតែពេលបើក App: Render Free ដេកក្រោយ 15 នាទីគ្មាន traffic។ ឥឡូវ (1) Server ping ខ្លួនឯង /health រៀងរាល់ 9 នាទី (RENDER_EXTERNAL_URL), (2) GitHub Action .github/workflows/keepalive.yml (កំណត់ Variable BACKEND_URL), (3) សូមបន្ថែម UptimeRobot ឥតគិតថ្លៃ (ដែលអាចដាស់ Server ដែលដេករួច)។ UI បង្ហាញ Keep-alive ON/OFF, Server ចាប់ផ្តើមកាលណា, និង "Server ធ្លាប់ដេក N នាទី (ម៉ោង→ម៉ោង)" ដើម្បីដឹងថា Setup ក្នុងចន្លោះនោះមិនត្រូវបាន Scan។
- Paper Trading រកឃើញ BUY តែមិនលោតជូនដំណឹង: Setup នោះ Grade A/B តែ **ត្រូវ BLOCKED** (ឧ. ក្រៅ Killzone / Counter-trend គ្មាន Order-flow Shift / R:R អាក្រក់បំផុតក្នុង Zone < 1.5)។ V71.4.3 មិន Push Setup ដែលត្រូវ Block (ដើម្បីកុំរំខាន) ហើយ Forward record មិនបង្ហាញហេតុផល។ ឥឡូវ: (1) Forward record រក្សា **ហេតុផល ⛔** និងបង្ហាញក្នុង Tools, (2) Scanner បង្ហាញ "Setup ល្អដែលត្រូវ Block ក្នុង 24 ម៉ោង + ហេតុផលញឹកញាប់", (3) Setup Score ≥ GRADE_A ដែលត្រូវ Block នឹង Push **មួយដង** ជា "WATCH — NOT TRADABLE YET" (អតិបរមា 2/ម៉ោង; PUSH_BLOCKED=false ដើម្បីបិទ; មិន Push ពេល Rollover/News), (4) ពេល App បើក មាន Toast + rung ពេលមាន Setup ថ្មី។
- Bug ក្នុងស្ថិតិ Forward Test: Setup ដែលត្រូវកាត់ចោលជា "Repeat" ឬ "Spread/ទីផ្សារបិទ" ធ្លាប់ត្រូវរាប់ជា ALERT (បំប៉ោងស្ថិតិ និងស្ទួន Trade ដដែល)។ ឥឡូវមាន Kind ថ្មី REPEAT និង GUARDED ដាច់ដោយឡែក; ALERT = Setup ដែលអ្នកទទួលបានជូនដំណឹងពិតប៉ុណ្ណោះ។
- Badge លទ្ធផលក្នុង Alert history: Server ផ្ញើ state=CLOSED ហើយ UI មិនស្គាល់ → Trade បិទមិនមាន badge។ ឥឡូវផ្ញើ WIN/LOSS/TIMEOUT។
- Bug គ្រោះថ្នាក់: Cooldown 60 នាទីរារាំង Alert **គ្រប់ទិស** — ឧ. មាន BUY Alert រួច Reversal SELL ក្នុង 1 ម៉ោងត្រូវលាក់ ខណៈអ្នកកំពុងកាន់ BUY។ ឥឡូវ Cooldown 60 នាទីសម្រាប់ទិសដដែល; ទិសផ្ទុយរង់ចាំត្រឹម 10 នាទី (ALERT_OPPOSITE_GAP_MINUTES)។
- News "មិនមានអីថ្មី": ប្រភពភាគច្រើនគឺ Fed/BLS/BEA (ចេញយឺត) ហើយ GDELT ប្រហែលមិនឆ្លើយ (Query គ្មានសញ្ញាសម្រង់ + Error ត្រូវលាក់)។ ឥឡូវបន្ថែម Google News RSS ×4 (Gold, Fed/Rates, Dollar/Yields, Inflation/Jobs), FXStreet, CNBC, កែ GDELT (phrase, 2 ថ្ងៃ, បង្ហាញ error ពិត), កំណត់ចន្លោះ Refresh ក្នុងមួយប្រភព, ហើយ UI បង្ហាញ **ប្រភពនីមួយៗ ✓/✗** + ព្រមានបើព័ត៌មានថ្មីបំផុតចាស់ > 12 ម៉ោង។ ⚠ ប្រភពថ្មីមិនទាន់សាកល្បងជាមួយអ៊ីនធឺណិតពិត (sandbox គ្មាន) — ពិនិត្យ ✓/✗ ក្រោយ Deploy។
- ការចាត់ថ្នាក់ HIGH ខុស: "Federal Reserve Board issues enforcement actions…" ជា HIGH → ឥឡូវ LOW (HIGH តែ FOMC/Rate/Powell/CPI/Payrolls/Tariff/War ជាដើម); "Major Economic Indicators Latest Numbers" = MEDIUM។

Tests: 29 (បន្ថែម: OANDA 504 retry, stale-cache, keep-alive, alert cooldown, blocked push, news classification, Google News parser, forward kinds)។

# V71.3.2 — UI / Data Consistency Patch (2026-12-14)

- កែ Header Navigation ឱ្យមានកម្ពស់ និងទីតាំងស្មើគ្នានៅ Home/News/Tools/Lesson លើ Mobile។
- កែ Auto Market Scanner ឱ្យលាក់នៅ Home លុះត្រាតែ AI បង្ហាញ NO SETUP។
- បំបែកស្លាក Structure Direction និង Order Flow State ក្នុង Card របស់ M15/M30/H1/H4 ដើម្បីកុំឱ្យមើលទៅដូច Bias តែមួយ។
- កែ Economic Calendar: លែងហៅ URL `nextweek` ដែលបង្ក HTTP 404; បំបែក Auto Events ពី Manual NEWS_EVENTS ហើយមិនឱ្យ Stale/Error feed បង្ក News Blackout; សាកល្បង weekly feed ពី primary និង CDN fallback ហើយមិនឱ្យ fallback failure បំផ្លាញ successful fetch។ Calendar horizon ត្រូវបានបង្ហាញត្រឹម 7 ថ្ងៃ។
- កែ Scanner Candidate និង AI pending LIMIT ឱ្យគណនា RR ពី Worst-case edge នៃ Entry Zone; Worst-case RR ត្រូវ ≥ 1:1.5 និង Worst-case gross risk ត្រូវ < $15។
- បង្ហាញ RR Best/Worst និង Score Breakdown/Missing Confluence ក្នុង Scanner Candidate card។
- រក្សា Strategy detectors, AI prompt, OANDA, Gemini, Push និង Render configuration ចាស់។
- Verification: `node --check server.js` និង `npm test` (18/18)។ Inline scripts ត្រូវបានពិនិត្យបន្ថែម។ មិនបាន Live-test OANDA/Render/Push/Calendar runtime ពី Production ទេ។

---

# V71.2 Separate NEWS Page Navigation Fix

- ដក NEWSWIRE ចេញពី Home dashboard ដោយបំបែកជា `newsPage` និង `homePage` នៅក្នុង `index.html`។
- ប៊ូតុង NEWS បង្ហាញតែ Newswire; ប៊ូតុង Home បង្ហាញតែ Trading Dashboard និង Intelligence panels។
- បន្ថែម hash navigation (`#home` / `#news`) និង active navigation state; Lesson Page នៅតែជាតំណភ្ជាប់ដាច់ដោយឡែកដដែល។
- កែ label Newswire ពី V70 ទៅ V71.2។
- មិនកែ News API, Push, Calendar, Signal Engine, OANDA, Entry/SL/TP ឬ Risk rules ទេ។
- Validation: server syntax PASS, inline JS syntax PASS (9 blocks), engine tests 13/13 PASS, ZIP integrity PASS។ Smoke tests មិនបានរត់ឡើងវិញក្នុង environment នេះ ព្រោះ npm install timeout។

# V71.1 Calendar Freshness & Lifecycle Audit Patch

- Economic Calendar refresh default កែពី 6 ម៉ោង មក 30 នាទី (កែបានតាម `CALENDAR_REFRESH_MINUTES`)។
- បន្ថែម Freshness Guard: Calendar ចាត់ទុកថា Stale ក្រោយ 90 នាទី (`CALENDAR_STALE_MINUTES`)។
- News Blackout មិនយក Calendar Event ចាស់ ឬ Feed ដែលមាន Error មក Block ទេ; Manual `NEWS_EVENTS` នៅ Backend នៅតែដំណើរការ។
- `/api/calendar` និង `/api/intelligence-status` បង្ហាញ Fresh/Stale, អាយុទិន្នន័យ, ប្រភព និងចន្លោះ Refresh។
- កែសារពន្យល់ក្នុង UI ឱ្យត្រូវនឹង Auto Calendar Feed និងស្ថានភាព Stale/Error។
- រក្សា Signal Engine, BUY/SELL rules, Entry/SL/TP, Risk និង OANDA logic ដដែល។
- Smoke Test មិនអាច PASS នៅ Environment នេះ ព្រោះ dependency `web-push` មិនអាចដំឡើងបាន (npm install timeout); ត្រូវរត់ `npm install` និង `npm test` ក្នុង CI/Render build environment។

# V71 FORWARD TEST · RISK · SECURITY PATCH (based on V70.2 — Signal Engine មិនត្រូវបានកែប្រែ)

សុវត្ថិភាព
- គ្រប់ POST ត្រូវការ Browser Origin ដែលអនុញ្ញាត ឬ X-Api-Secret។ curl/script ដែលគ្មាន Origin ត្រូវបានបដិសេធ (403)។ ជួសជុល: ធ្លាប់អាចលុប Trade/ផ្ញើ push-test ដោយមិនមាន Origin។
- News Push: តែ Fed/BLS/BEA ជា Default, អតិបរមា 3/ម៉ោង (NEWS_PUSH_MAX_PER_HOUR); GDELT ត្រូវបើកដោយ NEWS_PUSH_GDELT=true។
- លុប Code ចាស់ដែលមិនប្រើ (inspectCandleStructure / runAutoMarketScan)។

Forward Test (Paper Trading ស្វ័យប្រវត្តិ)
- រាល់ Setup Grade A/B (ALERT) ត្រូវតាមដានលើ M5 candle ពិតរៀងរាល់ 60 វិនាទី: PENDING → FILLED → WIN/LOSS ឬ MISSED/EXPIRED/TIMEOUT។ គិត Spread; SL/TP ក្នុង Candle តែមួយ = SL មុន (កុំអួតលទ្ធផល)។
- BLOCKED (ពិន្ទុ ≥ Grade B តែត្រូវរារាំង) និង SHADOW_C (Grade C) ក៏ត្រូវតាមដានដើម្បីវាស់ថា Filter ជួយពិតទេ។
- Endpoint /api/forward-test: Win%, Avg R, Total R, Profit Factor, Fill% តាម Strategy / Grade / ទិស / Trend vs Counter-trend។ តិចជាង 30 Trade = "តិច" កុំជឿ %។
- ត្រូវការ Redis ដើម្បីរក្សាទុកលទ្ធផលពេល Render restart។

Alerts ថ្មី
- "Price near entry" Push (ម្តងក្នុងមួយ Setup) និង "CANCEL LIMIT" Push ពេល TP1 ត្រូវទៅដល់មុន Fill ឬ Setup ផុតកំណត់។

Market Guards
- Alert ត្រូវបានផ្អាកពេល Spread > MAX_SPREAD, ចុង​សប្តាហ៍, ម៉ោង Friday close, និងថ្ងៃឈប់ (MARKET_HOLIDAYS)។ មិនកត់ត្រា Forward Test ពេលទីផ្សារបិទ។

Economic Calendar ស្វ័យប្រវត្តិ
- ទាញ USD High-impact ពី feed (faireconomy thisweek + nextweek) រៀងរាល់ 6 ម៉ោង → បន្ថែមក្នុង News Blackout (−30/+15 នាទី) ទាំង Server និង Frontend (NEWS_EVENTS ដោយដៃនៅតែប្រើបាន)។ Feed មិនផ្លូវការ — ពិនិត្យ /api/calendar។

Strategy Replay (/api/oanda-replay)
- Replay គ្រប់ Strategy (Reversal, Continuation, Range, Counter-trend, Breakout-Retest, AMD) ដាច់ដោយឡែក ជាមួយ H1/H4 context (គ្មាន look-ahead), LIMIT fill window, Spread។ មិន Replay ពិន្ទុ Grade/SMT/Order-flow — ប្រើ Forward Test សម្រាប់ Engine ពិត។

Frontend
- Panel ថ្មី "V71": Forward Test, Market Guard, Risk Manager (Lot ពី Balance × Risk% ÷ SL; Counter-trend = ½ risk; ផ្អាកបើខាតថ្ងៃ/ចាញ់ជាប់/ដល់ Trade កំណត់), Economic Calendar, Strategy Replay, Setup Chart (Lightweight Charts + Entry/SL/TP)។
- Risk Manager ជាការព្រមាន (ឆ្នូតក្រហមខាងក្រោម) មិនទប់ស្កាត់ Order។

Tests / CI
- tests/engine.test.js (13) + tests/smoke.test.js (5) — npm test; GitHub Actions: .github/workflows/test.yml។

# V70.2 NEWSWIRE និង SIGNAL AUDIT PATCH

- News Push កំណត់ Default ឱ្យផ្ញើតែព័ត៌មាន HIGH Impact; MEDIUM/LOW នៅតែបង្ហាញក្នុង Newswire តែមិនផ្ញើ Push។
- កែ Word Boundary សម្រាប់ `war` និង `gold` ដើម្បីកាត់បន្ថយ False Positive ដូចជា forward/software/reward និង Goldman Sachs។
- បន្ថែម Gemini Translation Cache តាម URL/ID របស់ព័ត៌មាន; ប្រើ Redis រក្សាទុកបាន 30 ថ្ងៃ បើមាន Redis។
- ត្រង URL ឱ្យទទួលតែ HTTP/HTTPS មុនបង្ហាញ Link។
- Sentiment នៅតែជា Preliminary Context ប៉ុណ្ណោះ មិនអាច Override BUY/SELL Signal។
- បន្ថែម Stable Signal ID និង Redis Event History សម្រាប់ Signal ថ្មី/ជំនួស និងការផ្លាស់ប្ដូរ Entry/SL/TP; ក៏កត់ត្រា Watch និង Trade State ដែល Server សង្កេតឃើញ។
- បន្ថែម `/api/signal-events` សម្រាប់អាន Event History 100 ចុងក្រោយ (រក្សាទុកអតិបរមា 500)។
- Backtest បង្ហាញច្បាស់ថាជា Historical Rule-Based Candle Backtest មិនមែន Full AI Strategy Replay។
- News Blackout នៅមិនទាន់មាន Automatic Economic Calendar ទេ។ ត្រូវបញ្ចូលពេលវេលាដែលបានផ្ទៀងផ្ទាត់ទៅ Render `NEWS_EVENTS` និង `config.js` ដោយរក្សា UTC timestamps ឱ្យដូចគ្នា។

ការសាកល្បង៖ ZIP integrity, `node --check server.js`, និង JavaScript inline scripts។ មិនទាន់បានសាកល្បង Live Render/Redis/VAPID/Gemini/OANDA ទេ។

---

# CHANGELOG (ថ្មីបំផុតនៅខាងលើ)
កំណែបច្ចុប្បន្ន V56.6 មើល README.txt។ ការដំឡើង មើល README-KM.txt។

---

## V56.5-INSTITUTIONAL-UPGRADE

V56.5 — INSTITUTIONAL ORDER FLOW UPGRADE
Base: V56.4.1. Existing UI, lessons, OANDA proxy, push notifications, trade monitor,
and deployment files are retained.

Implemented in this patch:
1. Market regime classification (TRENDING_UP, TRENDING_DOWN, RANGE, TRANSITION,
   INSUFFICIENT_DATA) using confirmed candles, ATR-normalized range, and swing structure.
2. Liquidity map for equal highs/equal lows using confirmed pivot clusters and an
   ATR-scaled tolerance. Scanner reports the nearest timeframe's pool context.
3. Candidate freshness tightened: POI age <= 18 bars and entry distance <= 1.25 ATR.
   Existing structural SL, risk < $15, and minimum RR 1:1.5 gates remain unchanged.
4. Scanner metadata now includes H1/H4 regime detail, timeframe liquidity maps,
   and explicit qualityScoreType=HEURISTIC_EVIDENCE_RANK_NOT_WIN_RATE.
5. Existing BUY/SELL independent candidate evaluation and WATCH_CONFIRMATION_PENDING
   behavior are preserved. OANDA candle scanning remains separate from screenshot AI.

Not claimed / still requiring dedicated validation:
- Equal-high/low clustering is an additional context signal, not proof of a sweep.
- This patch does not claim a statistically validated win rate.
- A true historical walk-forward backtest needs a defined historical dataset, spread,
  slippage, fill model, and out-of-sample period. Do not use the heuristic score as
  a substitute for those measurements.
- Signal direction locking still depends on the existing shared-signal/Redis workflow;
  a full reversal-veto state machine requires live regression tests before enabling.
- No live OANDA/Render test was possible in this build environment.

Validation performed:
- node --check server.js
- ZIP integrity test
- Existing frontend inline-script syntax checks

---

## V56.4-ORDER-FLOW

XAUUSD ICT + SMC — V56.4 ORDER-FLOW BALANCED DIRECTION

Base: V56.3 Countertrend Watch Visibility Fix

Changes:
1) AI chart-analysis prompt now evaluates BUY and SELL as independent hypotheses on every scan.
2) Adds an explicit order-flow sequence: liquidity pool -> sweep/breakout distinction -> displacement -> candle-close BOS/CHoCH/MSS -> fresh FVG/OB -> retest/entry.
3) Explicitly tests BSL/EQH raid + bearish displacement + bearish MSS + fresh bearish POI for countertrend SELLs in an uptrend, and the mirrored BUY case in a downtrend.
4) HTF alignment is context, not a direction veto or dominant ranking advantage.
5) Background scanner quality scoring reduces the HTF-alignment bonus and adds a small evidence bonus for sweep/MSS-tagged candidates, so a stronger countertrend order-flow candidate is less likely to be buried solely by trend alignment.
6) Unconfirmed countertrend ideas remain WATCH / WAITING; this does not authorize an order.

Preserved:
- Existing UI and other app pages/features.
- Existing risk cap (< $15 at 0.01 lot), structural SL and minimum 1:1.5 RR checks.
- Existing OANDA candle scanner, notifications, persistence and deployment configuration.

Validation performed:
- server.js: node --check passed.
- All 5 non-empty inline JavaScript blocks: node --check passed.
- ZIP integrity checked after packaging.

Limitations:
- No live Render/OANDA/Gemini integration test was performed.
- No historical OHLC backtest or win-rate validation was performed.
- Screenshot interpretation still depends on chart visibility and model reasoning. A WATCH is not an executable signal.


V56.4.1 — TARGETED DETECTION TUNING
1) Sweep scan window widened from the latest 18 to 30 confirmed candles. Liquidity is still measured against the preceding 20 candles for each possible sweep.
2) MSS reference now uses the nearest confirmed internal pivot before the sweep; if no pivot exists, it falls back to the preceding 8-candle local range. This avoids requiring a close beyond the full 25-candle extreme in every case.
3) Background scanner data provenance is explicitly documented: it evaluates OANDA OHLC candles and is separate from AI screenshot interpretation.
4) Quality / feasibility scores remain heuristic evidence-ranking values, not win-rate or statistical probabilities. No scoring threshold was converted into a win probability.

Validation:
- Node syntax check and ZIP integrity check performed.
- No live OANDA/Render integration test or historical backtest performed.

---

## V56.3

V56.3 — WATCH CANDIDATE VISIBILITY FIX

ផ្អែកលើ V56.2។ រក្សា UI និងមុខងារផ្សេងៗដដែល។

ការកែប្រែ៖
1) Backend នៅតែស្កេន BUY និង SELL ក្នុង SHORT_TERM / INTRADAY / SWING ដូចមុន។
2) Candidate ដែលមាន setup structure, fresh POI, structural SL, TP liquidity, risk < $15 និង RR >= 1.5 ប៉ុន្តែមិនទាន់មាន directional confirmation នឹងត្រូវរក្សាជា WATCH_CONFIRMATION_PENDING ជំនួសការបោះចោល។
3) Confirmed candidate នៅតែមានអាទិភាពលើ pending watch។ Push សម្រាប់ pending watch ត្រូវបានសម្គាល់ថា CONFIRMATION PENDING និងមិនមែន trade entry។
4) Frontend Auto Market Scanner មិនបិទ WATCH ទៀតទេ ពេល M15/M30 ស្របគ្នា ប៉ុន្តែ H1/H4 ផ្ទុយទិស។ វាបង្ហាញ COUNTER-TREND WATCH និងប្រាប់ថាមិនទាន់ Confirmed។

ចំណាំ៖
- ការកែនេះមិនបន្ធូរ risk cap, RR ឬ structural setup requirements ទេ។
- មិនធានាថានឹងរកឃើញគ្រប់ setup ពី screenshot TradingView ព្រោះ background scanner ប្រើ OANDA candles។
- ត្រូវសាកល្បង Demo និងពិនិត្យ log/status endpoint /api/background-scanner-status។
- មិនទាន់មាន historical backtest ឬ live OANDA/Render integration test ក្នុង environment នេះទេ។

---

## V56.2

XAUUSD V56.2 — Adaptive Setup Quality & Scanner Validation

Base: V56.1 Adaptive Engine Accuracy & Scanner Fix.

Changes in this build:
1. Background scanner evaluates BUY and SELL for SHORT_TERM (M15/M30), INTRADAY (M30/H1), and SWING (H1/H4).
2. Adds a separate TREND_CONTINUATION candidate family based on established directional swing structure, candle-close BOS/displacement, and a fresh unmitigated FVG or Order Block.
3. Keeps LIQUIDITY_REVERSAL as a separate family requiring a liquidity wick sweep, directional displacement, candle-close MSS, and a fresh unmitigated FVG or Order Block.
4. Higher timeframe confirmation is directional/structural confirmation; it no longer must independently produce a complete entry setup. When either H1 or H4 opposes the candidate, both M15 and M30 must independently confirm the direction.
5. Adds explicit OB freshness state in the browser OANDA evidence engine and allows fresh OB OR fresh FVG to satisfy the counter-trend POI check.
6. Entry construction still requires correct limit side, ATR reachability (<= 1.5 x ATR), structural SL, gross risk < $15 at fixed lot 0.01, and TP1 RR >= 1.5 to a detected opposing liquidity pool.
7. Quality score is an evidence ranking only, not a predicted win rate.

Preserved:
- Existing UI, lessons, service worker, config, package/deployment files, and other project assets.
- Existing OANDA, Redis Flow Lock, trade monitor, journal, push notification, and AI analysis flows.
- Existing fixed lot and risk constraints.

Validation performed:
- JavaScript syntax checks and archive integrity checks.
- Synthetic unit tests for POI freshness and directional confirmation helpers.
- File comparison against V56.1: only index.html, server.js, and this new README are changed.

Not performed:
- No live Render/OANDA/Gemini/Upstash integration test.
- No historical backtest or measured win-rate study. Do not treat quality score as win probability.

---

## V56.1

XAUUSD V56.1 — ADAPTIVE ENGINE ACCURACY & SCANNER FIX

Base: user-uploaded V56.0 xauusd_v56_0_adaptive_all_timeframe_foundation.zip

Scope: only index.html and server.js were updated from V56.0. All other files are preserved byte-for-byte. This README documents V56.1.

Changes:
1) FVG freshness state is now differentiated:
   - FRESH: no subsequent candle has entered the FVG.
   - PARTIALLY_MITIGATED: price has entered the near edge but has not traversed the full zone.
   - FILLED: price has traversed the full FVG zone.
   - The background scanner only accepts FRESH FVGs for new LIMIT candidates.
2) Scanner checks three execution/confirmation pairs:
   - SHORT_TERM: M15 execution + M30 confirmation.
   - INTRADAY: M30 execution + H1 confirmation.
   - SWING: H1 execution + H4 confirmation.
   It evaluates both BUY and SELL for each horizon. A candidate must independently validate on both timeframes in its pair.
3) Entry freshness/reachability:
   - New scanner LIMIT candidates must remain on the correct side of the current execution candle close.
   - Entry gap must be no greater than 1.5 x ATR(14) for the execution timeframe.
   - Existing gross risk rule remains strictly below $15 at fixed lot 0.01; RR minimum remains 1:1.5.
4) Candidate evidence score is explicitly a deterministic evidence score, not a win-rate estimate. It combines MSS/sweep recency, RR, fresh FVG, paired-timeframe confirmation and HTF context.
5) OANDA independent validator now treats either opposing H1 OR opposing H4 bias as countertrend context. In that case both M15 and M30 must independently show a recent complete same-direction sweep/displacement/MSS sequence with a FRESH FVG. The status label and hard-pass decision use the same effective confirmation rule.

Preserved:
- Existing UI, OANDA feed, Gemini chart analysis, push subscription flow, journal, learning pages, Reset, Flow Lock, trade monitor, fixed lot, risk and RR constraints.
- Existing app files other than index.html and server.js remain unchanged from V56.0.

Validation:
- server.js Node syntax check passed.
- All non-empty inline JavaScript blocks in index.html passed Node syntax checks.
- ZIP integrity checked.
- Archive compared with V56.0: only index.html, server.js and this new README-V56.1-KM.txt differ/add.

Not performed:
- No live Render/OANDA/Gemini/Upstash test.
- No historical backtest or forward-test. Scanner output and evidence scores are not a guarantee of profitable trades.
- Scanner uses the supplied OANDA M15/M30/H1/H4 candles only; it does not invent M5 data.

---

## V56.0

XAUUSD V56.0 — ADAPTIVE ALL-TIMEFRAME FOUNDATION

Base: user-uploaded xauusd_v55_14_entry_freshness_stability_fix(2).zip

Scope (only index.html and server.js were modified; all other original files are preserved byte-for-byte):

1) Adaptive direction evaluation
- AI strategy prompt now classifies market regime as TRENDING_UP, TRENDING_DOWN, RANGE or TRANSITION using visible structure and candle closes.
- Each scan is instructed to evaluate BUY and SELL scenarios, not to infer trade direction from HTF trend alone.
- Continuation and counter-trend reversal scenarios are both considered. Counter-trend requires stronger evidence: fresh opposing POI, rejection/sweep, displacement and candle-close MSS/CHoCH; M15 and M30 confirmation is required when both are available.
- Opportunity horizon is described as SHORT_TERM (15m/30m), INTRADAY (30m/1H), or SWING (1H/4H), based only on supplied chart evidence. No missing timeframe is fabricated.

2) Independent OANDA evidence validator
- Removed the unconditional H1+H4 opposing-bias veto for counter-trend candidates.
- When both H1 and H4 oppose the proposed direction, the validator now requires BOTH M15 and M30 to independently show a recent complete same-direction sweep/displacement/MSS/FVG sequence.
- Counter-trend is labelled in the evidence reasons and remains subject to freshness, TP liquidity, score, risk and all existing execution gates.

3) Background scanner
- Evaluates both BUY and SELL on every scan instead of first requiring H1 and H4 to agree on one direction.
- Requires matching valid M15 and M30 candidates for a direction.
- Adds market-regime, bias-relation and deterministic quality-score metadata to the selected watch candidate.
- Risk boundary is now strictly below $15; exactly $15 is rejected (risk >= 15).

4) Consistency
- Removed the conflicting legacy prompt instruction that allowed a reference-only trade plan when gross risk exceeded the $15 cap. Prompt now agrees with the independent validator: >= $15 is WATCH_PENDING / NO_SETUP with no executable levels.
- Existing UI, OANDA price feed, push subscription flow, learning report, journal, Reset, fixed lot and trade monitor were not intentionally redesigned.

Validation performed:
- server.js Node syntax check passed.
- All 10 inline JavaScript blocks in index.html passed Node syntax checks.
- ZIP integrity verified.
- Only index.html and server.js differ from the supplied V55.14 archive; README-V56.0-KM.txt is newly added.

Not performed:
- No live Render/OANDA/Gemini/Upstash test.
- No historical backtest or forward-test. Quality scores are deterministic evidence scores, not win probabilities.
- Background scanner uses M15/M30 execution confirmation with H1/H4 context; it does not invent M5 or other unavailable candle data.

---

## V55.14

XAUUSD V55.14 — ENTRY FRESHNESS + SCAN STABILITY FIX

Based on the user-uploaded best version.zip. Only index.html and server.js are modified; all other original archive files are copied unchanged.

Changes:
- BUY_LIMIT / SELL_LIMIT must remain on the correct executable side and within $15.00 of current OANDA Ask/Bid. This is a pending-entry freshness guard, not the SL risk cap.
- LIMIT requires verifiable POI low/high bounds and entry inside that POI.
- Retire a LIMIT if price has fully traded through the POI. Preserve the prior BUY/SELL direction reference; do not force a direction flip.
- Repeated-scan prompt distinguishes direction lock from entry lock: old levels are not permanent and must be revalidated.
- Cached analyses are not reused as active signals after freshness checks fail, including when no API key is available.
- Persist POI bounds in local/shared signal state for cross-scan and cross-device context.
- Unified conflicting prompt instructions so gross SL risk must be strictly less than $15.00; exactly $15.00 is rejected, consistent with the validator.
- Gemini temperature was already 0.0; retained.

Validation: server.js and all inline JavaScript syntax checks passed; ZIP integrity verified. No live Gemini/OANDA/Render test was performed.

---

## V55.13

V55.13 — Active Flow + Fresh LIMIT Entry Guard

មូលហេតុដែលកែ៖ V55.12 រក្សា Flow Lock បាន ប៉ុន្តែ LIMIT ចាស់អាចនៅតែបង្ហាញជាសកម្ម ទោះតម្លៃទីផ្សាររត់ឆ្ងាយពី Entry ឬ POI ត្រូវបានឆ្លងកាត់រួចហើយក៏ដោយ។

ការកែប្រែ (មានតែ index.html ប៉ុណ្ណោះដែលបានកែពី V55.12):
1. រក្សា BUY/SELL direction ជា Flow Lock baseline ដដែល។ ការផុតសុពលភាពរបស់ LIMIT មិនបង្កឱ្យប្តូរទិសដោយស្វ័យប្រវត្តិទេ។
2. បន្ថែម LIMIT gap guard៖ បើ live executable quote ឆ្ងាយពី Entry លើស $15.00 នោះ LIMIT ចាស់ត្រូវបានចាត់ទុកថាផុតសុពលភាព។
3. បន្ថែម POI breach guard៖ BUY POI ត្រូវបានចាត់ទុកថាអស់សុពលភាព បើ Bid ឆ្លងកាត់ poi_low; SELL POI បើ Ask ឆ្លងកាត់ poi_high។
4. Trade Monitor លុប pending LIMIT ដែលផុតសុពលភាព ហើយបង្ហាញថាត្រូវរង់ចាំ Fresh POI ថ្មី។
5. Execution panel មិនបង្ហាញ Entry/SL/TP ចាស់ជាការបញ្ជាទិញដែលអាចអនុវត្តបានទៀតទេ នៅពេល LIMIT ផុតសុពលភាព។
6. AI prompt បែងចែក Direction Lock និង Entry/POI freshness ឱ្យដាច់ពីគ្នា៖ រក្សាទិស ប៉ុន្តែបោះបង់ levels ចាស់ និងស្វែងរក POI ថ្មីក្នុងទិសដដែល។ មិន chase និងមិនបម្លែងទៅ MARKET ដោយស្វ័យប្រវត្តិ។

ចំណាំ៖ $15.00 ជា client-side maximum distance guard សម្រាប់ pending LIMIT មិនមែនជាការធានាថា POI មានសុពលភាពទេ។ ត្រូវពិនិត្យ POI freshness និង structure ផងដែរ។

Validation: JavaScript syntax / ZIP integrity / unchanged-file comparison ត្រូវពិនិត្យមុនចែកចាយ។ មិនទាន់ធ្វើ live test ជាមួយ Render, OANDA ឬ Gemini ទេ។

---

## V55.12

V55.12 — ACTIVE ORDER FLOW PROMPT CONSISTENCY FIX

Base: xauusd_v55_11_active_flow_fresh_poi_final.zip

Changes:
1. Active Order Flow is explicitly the primary direction authority; 4H/1H are the market map, not automatic BUY/SELL commands.
2. Confirmed Bullish Flow -> BUY / BUY_LIMIT at a fresh bullish POI; MARKET only after confirmed retest and trigger.
3. Confirmed Bearish Flow -> SELL / SELL_LIMIT at a fresh bearish POI even when HTF remains bullish; classify as COUNTER_TREND_PULLBACK and use conservative nearest-liquidity TP.
4. Replaced the conflicting HTF-first / countertrend-lower-priority instruction in USER'S STRICT EXECUTION RULES.
5. Expanded Flow Lock prompt: no flips from repeated scans, 1–5 minute candle/wick noise, app restarts, or switching between iPhone and PC. Require new post-setup candle-close structural evidence.
6. Added explicit screenshot fallback: if numeric labels are unreadable, describe relative structure/POI location and mark exact levels NOT_VISIBLE/UNKNOWN instead of guessing.
7. Unified all prompt risk instructions to STRICTLY LESS THAN $15.00. Exactly $15.00 is rejected. No rejected numeric trade plan is to be returned as executable/reference-only.
8. Updated server background scanner to reject risk rounded to cents at >= $15.00.

Files modified:
- index.html
- server.js

All other files from V55.11 are copied byte-for-byte.
UI, Gemini configuration, API endpoints, timeout settings, and existing Redis Flow Lock implementation were not intentionally changed.

Validation performed:
- server.js passed node --check
- all non-empty inline JavaScript blocks in index.html passed node --check
- ZIP integrity verified
- Existing archive file hashes compared; only index.html and server.js changed
- New README-V55.12-KM.txt added

Limitations:
This is static/code validation only. Live Gemini, OANDA, Render, and Upstash Redis behavior must still be tested after deployment.

---

## V55.11

V55.11 — Active Flow / Fresh POI / Risk Consistency Fix

កែពី V55.10 ដោយរក្សា UI និងមុខងារចាស់។

ការកែ៖
1) POI Freshness = UNKNOWN មិនអាចអនុម័ត BUY LIMIT / SELL LIMIT ទេ។ ត្រូវមានប្រវត្តិ Chart ដែលបញ្ជាក់ FRESH_UNMITIGATED ជាមុន។
2) POI MITIGATED / INVALIDATED ត្រូវបានបដិសេធ។ PARTIALLY_MITIGATED ឬ UNKNOWN សម្រាប់ MARKET ត្រូវការការបញ្ជាក់ Retest + Entry Trigger + MSS + Displacement ទាំងអស់។
3) Flow Lock ខាង Client ត្រូវការលំដាប់ post-lock ដែល complete, មាន displacement + MSS និង FVG/OB ថ្មី ឬ Candle Close M15/M30 ហួស Invalidation។ ធ្វើឱ្យលក្ខខណ្ឌស្របគ្នាជាមួយ Server។
4) Server បដិសេធ POI freshness enum មិនត្រឹមត្រូវ និង LIMIT ដែលមិនមែន FRESH_UNMITIGATED។ Server នៅតែទទួល MARKET UNKNOWN/PARTIAL តាមការផ្ទៀងផ្ទាត់ Client ដាច់ដោយឡែក។
5) អនុញ្ញាត SCALP តែនៅពេល 15m/30m Active Flow និង Trigger ច្បាស់។ SWING នៅតែជាចំណូលចិត្ត។ ដកការណែនាំចាស់ “Do not scalp” ដែលផ្ទុយនឹង Trade Style SCALP។
6) កែ Prompt ដែលផ្ទុយគ្នាអំពី Risk >= $15៖ ត្រូវជា WATCH_PENDING / NO_SETUP ហើយមិនបង្ហាញលេខដែលត្រូវបដិសេធជាផែនការ Entry អាចអនុវត្តបាន។ កូដ Validation ដើមនៅតែប្រើ Strict < $15.00។

ឯកសារដែលបានកែ៖ index.html និង server.js។ UI, Gemini model, retry, timeout, OANDA endpoints និង service worker មិនបានកែ។

កម្រិតសុពលភាព៖ ពិនិត្យ Syntax និង ZIP integrity ក្នុង local environment ប៉ុណ្ណោះ។ មិនទាន់មាន Live integration test ជាមួយ Gemini, OANDA, Render ឬ Upstash Redis របស់អ្នកទេ។ Server validation ទទួល Flow Evidence ដែល Client ផ្ញើ; វាមិនមែនជា independent candle verification ពី Server ទេ។

---

## V55.10

V55.10 — កែតែច្បាប់ទាំង 5 លើ V55.9 ដើម (Gemini មិនប៉ះ)

គោលដៅ៖ ឱ្យ Order ត្រឹមត្រូវតាមច្បាប់ ហើយមិនបដិសេធ Setup ដែលគួរចូល។ មានតែ index.html ប្រែ។ ការកែ Gemini (V55.9.1) មិនត្រូវបានដាក់បញ្ចូលទេ។

ច្បាប់ទី 2 (POI Fresh) + ទី 3 (SL ហួសគែម POI)
- POI = MITIGATED / INVALIDATED → NO SETUP (ធ្លាប់ត្រូវប៉ះ/ទម្លុះ)។
- POI = PARTIALLY_MITIGATED → ប្រើបានតែ Market Entry ដែលមាន Retest + Entry Trigger + MSS + Displacement បញ្ជាក់។
- POI = UNKNOWN (AI មិនអាចបញ្ជាក់ពីប្រវត្តិ Chart) → ពីមុន LIMIT ត្រូវបដិសេធទាំងអស់ ឥឡូវអនុញ្ញាតជាមួយការព្រមាន និង Quality ទម្លាក់ទៅ MODERATE (Market ត្រូវការ Retest បញ្ជាក់)។ ច្បាប់របស់អ្នកហាមតែ POI ដែលដឹងថាត្រូវប៉ះរួច មិនបានហាម UNKNOWN ទេ។
- ថ្មី៖ បើ AI រាយការណ៍ poi_low/poi_high ត្រឹមត្រូវ LIMIT Entry ត្រូវនៅក្នុង POI (±$0.75) ហើយ SL ត្រូវនៅហួសគែមឆ្ងាយនៃ POI (BUY: ក្រោម poi_low, SELL: លើ poi_high)។ បើអត់ → NO SETUP ដើម្បីកុំឱ្យ Order ខុសទីតាំង។ បើគ្មានព្រំដែន POI ការពិនិត្យនេះរំលង។

ច្បាប់ទី 4 (Flow Lock)
- ប្តូរទិសបានពេល OANDA M15/M30 ឃើញ MSS/CHoCH + Displacement ទិសថ្មី ដែលកើតក្រោយពេលទិសមុនចាប់ផ្តើម (មិនត្រូវការ Sweep ឬ FVG/OB ទៀត ព្រោះអត្ថបទច្បាប់មិនតម្រូវ) ឬ candle បិទហួស Invalidation Level។
- បើ OANDA candles មិនត្រៀម → ព្រមាន មិនរារាំងទៀត (ពីមុនរារាំងទាំងអស់)។
- Lock គ្មានកំណត់ពេល និងចែករំលែក PC/ទូរស័ព្ទតាម Redis ដូច V55.9។

ច្បាប់ទី 5 (របាយការណ៍)
- ជំនួស "BUY BUY_LIMIT", "SELL SELL_LIMIT", "BUY_LIMIT" ក្នុងអត្ថបទបង្ហាញទាំងអស់ដោយ "BUY LIMIT" / "SELL LIMIT" / "BUY MARKET" ដោយកូដ មិនពឹងលើ AI។

មិនបានកែ៖ ច្បាប់ទី 1 (Counter-Trend TP ខ្លី, Scalp, Swing នៅ prompt + gate ដើម), ច្បាប់ទី 3 ហានិភ័យ < $15.00 (កូដដើម), Gemini retry/model/timeout (រក្សា V55.9: retry 0, model តែមួយ, 45 វិនាទី), server.js, config.js។

ការតេស្ត៖ syntax; unit test ច្បាប់ POI/freshness 10 ករណី, flow-lock decision 6 ករណី, order labels 6 ករណី។ មិនទាន់តេស្តជាមួយ Gemini/OANDA ពិត ហើយមិនទាន់ដឹងថាចំនួន Setup កើនឡើងប៉ុណ្ណាក្នុងការពិត។

---

## V55.6

V55.6 — Anti-Flip ដំណើរការពិតប្រាកដ + បញ្ចូល V55.5 + លុប "$10–$13"

មូលដ្ឋាន៖ xauusd_v55_4_1_strict_execution_rules_only.zip (ច្បាប់ទាំង 5 ក្នុង prompt រក្សាដូចដើម)។ ឯកសារផ្សេង (config.js, lessons.html, service-worker.js, strategy, OANDA veto) មិនប្តូរ។

1) Anti-Flip (ច្បាប់ទី 4)
- បញ្ហា៖ ច្បាប់ទី 4 ជាអត្ថបទក្នុង prompt ប៉ុន្តែ AI មិនដឹងថា scan មុនបាននិយាយអ្វី (ព័ត៌មានមុនត្រូវបានផ្ញើតែពេល Trade WAITING/ACTIVE)។
- ដំណោះស្រាយ៖
  a) App រក្សា "scan ចុងក្រោយ" (ទិស, Entry/SL/TP, approved ឬ NO SETUP, ម៉ោង, តម្លៃ) ក្នុង localStorage key xauusd_last_scan_v1 ដាច់ដោយឡែក ដូច្នេះ Reset/Clear មិនលុបវា។ ប្រើបានរហូតដល់ 90 នាទី (window.ANTI_FLIP_MINUTES ជាជម្រើស) ឬរហូតតម្លៃបិទទម្លុះ SL ចាស់។
  b) Scan ថ្មីរាល់ដងទទួលបរិបទ "PREVIOUS SCAN" ក្នុង prompt (រក្សាទិស/POI/កម្រិតដដែលលើកលែងតែមាន CHoCH/MSS ឬ POI ធំថ្មី; បើប្តូរ AI ត្រូវចាប់ផ្តើមដោយ "CHANGE:" ហើយប្រាប់អ្វីដែលប្តូរ)។ ពេលមាន Trade ដែលកំពុង WAITING/ACTIVE បរិបទ Trade នោះនៅអាទិភាពដដែល។
  c) ការពារក្នុងកូដ៖ បើទិសថ្មីផ្ទុយពី scan មុន ត្រូវតែមាន OANDA M15/M30 sequence ពេញលេញ (Sweep→Displacement→MSS→FVG/OB) ក្នុងទិសថ្មី ដែលកើតក្រោយពេលទិសមុនចាប់ផ្តើម។ បើអត់ → NO SETUP "Anti-Flip" ហើយ scan នោះមិនសរសេរជាន់ memory។ បើ OANDA candles មិនត្រៀម → អនុញ្ញាតជាមួយការព្រមាន។
  d) បើ model ចម្បងមិនទំនេរ ហើយប្រើ model ជំនួស App បង្ហាញការព្រមាន (analysis_meta.fallbackModel)។
- ដែនកំណត់៖ memory ស្ថិតក្នុង browser នីមួយៗ (PC និងទូរស័ព្ទមិនចែករំលែក); បើទីផ្សារប្តូរពិតតាមរយៈ CHoCH ដែល OANDA មិនចាប់ (ហួស 12 bars ឬ candles មិនគ្រប់) អាចត្រូវរារាំងខុស — បន្ទាប់ពី 90 នាទី ឬពេលតម្លៃបំបែក SL ចាស់ memory ផុតកំណត់។

2) ច្បាប់ទី 3៖ លុបប្រយោគ "Preferred natural risk range is $10.00–$13.00" ដែលមិនមានក្នុងអត្ថបទរបស់អ្នក។ ច្បាប់ < $15.00 និងកូដ (>= $15 → NO SETUP) រក្សាដដែល។

3) បញ្ចូលការកែ V55.5 (zip នេះមិនមាន)៖
- រង់ចាំ OANDA candles ដល់ 4 វិនាទី មុន validator។
- Cache TTL 20 នាទី + ផ្ទៀងផ្ទាត់ម្តងទៀតជាមួយ Bid/Ask (Trade WAITING/ACTIVE ដដែលបើកដូចដើម)។
- server.js: Rate limit 120 → 300/នាទី; candle 30 → 60។

ការតេស្ត៖ syntax គ្រប់ inline script/server/config/service-worker; unit test តក្កវិជ្ជា Anti-Flip (save/restore, dirSince, flip decision 7 ករណី, blocked flip មិនសរសេរជាន់, TTL, invalidation, direction NONE) និង cache staleness 8 ករណី។ មិនទាន់តេស្តជាមួយ Gemini/OANDA/Render ពិត ហើយមិនទាន់ដឹងថាការ scan ស្ថិរភាពប៉ុណ្ណាក្នុងការពិត។ ត្រូវ deploy server.js ទៅ Render សម្រាប់ rate limit។

---

## V55.5

V55.5 — កែ 3 ចំណុចលើ V55.4.1 (មិនប៉ះអ្វីផ្សេង)

មូលដ្ឋាន៖ xauusd_v55_4_1_khmer_text_preserve_fix_1.zip។ ឯកសារផ្សេង (config.js, lessons.html, service-worker.js, strategy, OANDA veto តូច, Language Lock) រក្សាដូចដើម។

1) រង់ចាំ OANDA candles មុនពិនិត្យ
- បន្ទាប់ពី Gemini ឆ្លើយ App រង់ចាំ candles ដល់ 4 វិនាទី មុនដំណើរការ validator។ ពីមុន candles ទាញស្របគ្នា ហើយ validator អាចរត់មុនវាមកដល់ ធ្វើឱ្យ veto មិនដំណើរការស្ងាត់ៗ។ បើ candles មិនមកក្នុង 4 វិនាទី App បន្តដូចដើម (ទិន្នន័យ UNVERIFIED មិន veto)។

2) Cache TTL 20 នាទី + ផ្ទៀងផ្ទាត់ម្តងទៀត
- រូបភាពដូចគ្នាប្រើលទ្ធផលចាស់បានតែពេលវាថ្មីជាង 20 នាទី (window.CACHE_MAX_AGE_MIN ជាជម្រើស លំនាំដើម 20) ហើយនៅអនុវត្តបានជាមួយ Bid/Ask បច្ចុប្បន្ន៖ Limit នៅខាងត្រូវ, តម្លៃមិនទាន់បំបែក SL, មិនទាន់ដល់ TP, Market នៅក្នុង $0.50 ពី quote។
- បើចាស់ ឬលែងអនុវត្តបាន៖ មាន API Key → វិភាគថ្មី (ប្រៀបធៀបជាមួយលទ្ធផលចាស់); គ្មាន Key → បង្ហាញលទ្ធផលចាស់ជាមួយការព្រមាន "កុំប្រើជា Signal"។
- Trade ដែលកំពុង WAITING/ACTIVE សម្រាប់ Signal ដដែល បើកឡើងវិញដូចដើមជានិច្ច (មិនត្រូវ re-run ជំនួស)។
- បើគ្មាន live Bid/Ask ការពិនិត្យតម្លៃរំលង (ពិនិត្យតែអាយុ)។

3) Rate limit (server.js)
- ទូទៅ 120 → 300 ក្នុងមួយនាទី/IP; candle endpoints 30 → 60។

ការតេស្ត៖ syntax (5 inline script, server.js, config.js, service-worker.js); តេស្តតក្កវិជ្ជា cache staleness ជាមួយ 8 ករណី។ មិនទាន់តេស្តជាមួយ Gemini/OANDA/Render ពិត ហើយមិនមែន backtest ទេ។ ត្រូវ deploy server.js ទៅ Render សម្រាប់ចំណុចទី 3។

---

## V55.4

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

---

## V55.3

V55.3 — CHART CONSISTENCY & RESET CACHE FIX

- Exact SHA-256 fingerprint of uploaded image content + mode/timeframe/note.
- Same exact chart set reuses the saved, validated analysis after Reset or re-upload.
- Reset clears visible images/current trade session but preserves analysis cache.
- Re-Run button is now a genuine fresh analysis action.
- Fresh analysis records model name, analysis timestamp and live-price snapshot.
- Fresh result is compared with previous saved result (direction/setup/entry/SL/TP).
- Cached result reuse warns when live price has moved at least $2 from the original snapshot.
- API key is required only for a fresh Gemini request; cached result can be reopened without it.

Safety note: identical screenshots do not guarantee that a previously saved setup remains executable after the live market moves. Check the stored timestamp and price-drift warning before any manual trade.

---

## V55.2

V55.2 — Candle Diagnostics, Narrow OANDA Contradiction Check, DST Sessions & ICT Lessons

មូលដ្ឋាន៖ V55.1 Khmer Language + Faster Analysis។ កំណែនេះរក្សា UI និងមុខងារដើម រួមមាន Scanner, Watch Alert, Notifications, Journal, Risk, OANDA និង Gemini integration។

ការកែប្រែ៖
1) Candle diagnostics៖ ពិនិត្យចំនួន Candle, OHLC validity, chronological order និង freshness សម្រាប់ M15/M30/H1/H4។ ស្ថានភាពបង្ហាញក្នុង OANDA ICT/SMC panel។ ទិន្នន័យមិន Fresh/មិនគ្រប់/មិនត្រឹមត្រូវ ត្រូវចាត់ទុកជា UNVERIFIED ហើយមិនអាចប្រើបដិសេធ AI Signal បាន។
2) Candle API rate limit៖ បន្ថែមកម្រិតដាច់ដោយឡែក 30 requests/IP/minute សម្រាប់ OANDA candle/history endpoints បន្ថែមលើ general rate limit 120 requests/minute។
3) OANDA narrow veto៖ អនុញ្ញាត NO SETUP ពី OANDA តែក្នុងករណី Candle data គ្រប់គ្រាន់ និង Fresh ហើយមាន complete opposite-direction sequence ថ្មីជាង complete same-direction sequence ដែលនៅ Fresh ក្នុង 12 bars ចុងក្រោយ។ បើគ្មាន same-direction sequence សម្រាប់ប្រៀបធៀប ឬ data មិនគ្រប់/មិន Fresh គឺ UNVERIFIED មិន veto។ H1/H4 conflict តែមួយឯងមិន veto។
4) DST-aware Silver Bullet clock៖ Code ប្រើ IANA timezone America/New_York។ Windows៖ London 03:00–04:00, New York AM 10:00–11:00, New York PM 14:00–15:00 តាម New York local time។ បញ្ជូនកាលបរិច្ឆេទ, EST/EDT និង ACTIVE/UPCOMING/PASSED status ទៅ Gemini prompt។
5) Strategy execution playbooks៖ បញ្ជាក់ model, timeframe, POI/zone, trigger, entry type, structural invalidation/SL និង liquidity TP សម្រាប់ Silver Bullet, Turtle Soup, Unicorn, CE, DOL, Opening Range, OTE, Breaker/Mitigation និង FVG continuation។ IFVG, BPR, Propulsion/Rejection Block និង Liquidity Void ជា supporting confluence optional ប៉ុណ្ណោះ។
6) SMT៖ ត្រូវសម្គាល់ NOT_AVAILABLE ព្រោះ app ផ្ដល់តែ XAUUSD បើគ្មាន second synchronized instrument feed/image។
7) Lessons៖ បន្ថែមមេរៀន 5៖ Silver Bullet, Turtle Soup, Unicorn Model, Consequent Encroachment និង Draw on Liquidity។

មិនបានប្តូរ៖ Lot 0.01, MAX_SL_USD $15, minimum TP1 R:R 1:1.5, structural SL/TP rules, Watch Alert, UI និង Scanner cadence។

ការធ្វើតេស្ត៖ ត្រូវ run node --check server.js និង inline JavaScript syntax checks។ ZIP integrity check។ មិនមានការអះអាងថាបាន Live-test Gemini/OANDA ឬ deploy ទៅ Render/GitHub Pages ទេ។ សូមសាកល្បង Demo មុនប្រើเงินจริง។

---

## V55.1

V55.1 — Khmer Language Lock + Faster Analysis

ការកែសំខាន់ៗ៖
1. បន្ថែម Language Lock ឱ្យ Gemini សរសេរអត្ថបទដែលអ្នកប្រើអានជាភាសាខ្មែរ។ អនុញ្ញាត English សម្រាប់ពាក្យបច្ចេកទេស ICT/SMC និងស្លាក Signal ប៉ុណ្ណោះ។
2. បើលទ្ធផលមានអក្សរថៃ App សាកសួរ Gemini ម្តងទៀតឱ្យកែភាសា ដោយណែនាំមិនឱ្យប្តូរ Direction, Entry, SL, TP ឬភស្តុតាង។ បើនៅសល់អក្សរថៃ App ជំនួសអត្ថបទនោះដោយសារខ្មែរព្រមាន មិនបង្ហាញអក្សរថៃ។
3. បន្ថយ Gemini request timeout ពី 20s មក 16s ក្នុងមួយ Model និងបិទ Retry ដដែលៗលើ Model នីមួយៗ។ ប្រសិនបើ Model ដំបូងបរាជ័យ វាសាក Model fallback ម្តង។
4. បន្ថយ maxOutputTokens ពី 4096 មក 3072 ដើម្បីកាត់បន្ថយពេលបង្កើត Learning Report។
5. ចាប់ផ្តើមទាញយក OANDA candles ស្របពេល Gemini កំពុងវិភាគ។ មិនរង់ចាំ OANDA 18s ក្រោយ Gemini ទៀតទេ។ Evidence panel នឹង Update ពេលទិន្នន័យមកដល់។
6. OANDA candle freshness និង candle-distance/ATR comparison ជា Warning/Informational ប៉ុណ្ណោះ មិនអាចបដិសេធ ឬប្តូរ AI Signal។
7. រក្សា Live Bid/Ask execution checks សម្រាប់ LIMIT/MARKET ដើម្បីមិនឱ្យបង្ហាញ Pending Limit ខុសខាង ឬ Market Entry ដែលឆ្ងាយពី quote។ ការត្រួតពិនិត្យនេះជាការផ្ទៀងផ្ទាត់តម្លៃអនុវត្ត មិនមែន OANDA candle evidence។
8. ប្តូរ Cache Version ដើម្បីកុំឱ្យ App យកលទ្ធផលចាស់ដែលអាចមានអក្សរថៃមកបង្ហាញឡើងវិញ។

រក្សាទុក៖
- Strategy ICT/SMC ទាំងអស់ក្នុង V55, Trend-following, Entry, SL/TP, Risk 0.01 lot / $15, Watch Alert, Scanner, Journal, Lessons, UI និង Backend។
- មិនបានប្តូរ Structural SL ឬកំណត់ TP ថ្មីដោយស្វ័យប្រវត្តិ។

ការតេស្ត៖
- JavaScript syntax check (inline frontend scripts): PASS
- Backend Node.js syntax check: PASS
- ZIP integrity check: PASS
- មិនទាន់ Live-test Gemini API, OANDA feed, browser notifications ឬ Deploy production។
- Timeout 16s ជាការកំណត់របស់ request នីមួយៗ មិនមែនការធានាថាវិភាគចប់ក្នុង 16s ទេ។ Fallback ឬ language repair អាចបន្ថែមពេលបាន។

---

## V55

V55 — ICT/SMC Strategy Expansion + AI Trend/Execution Update

អ្វីដែលបានបន្ថែម៖
- ICT Silver Bullet
- Turtle Soup
- ICT Unicorn Model
- SMT Divergence (ត្រូវការទិន្នន័យ instrument ទីពីរដែល synchronized; មិនអាចសន្មត់)
- Consequent Encroachment (CE / 50% FVG)
- Draw on Liquidity (DOL)
- Opening Range / Session Range Liquidity
- OTE + Market Structure Alignment
- Breaker Block / Mitigation Block
- Displacement + FVG Continuation
- Judas Swing ជា session context បន្ថែម

របៀបប្រើ Strategy៖
- Strategy ទាំងនេះជាជម្រើសតាមស្ថានភាព Chart មិនមែន checklist ដែលត្រូវ CONFIRMED ទាំងអស់។
- AI ជ្រើស Primary Model មួយ និង supporting confluence តាម evidence ដែលមើលឃើញ។
- មិនត្រូវបង្កើត SMT បើគ្មាន data ពី instrument ទីពីរ។
- Session/Silver Bullet/Opening Range ត្រូវប្រើ timestamp និង DST ត្រឹមត្រូវ។

ការកែ Logic តាមសំណើ៖
1. Trend-following: Uptrend ផ្តោត BUY pullback; Downtrend ផ្តោត SELL rally; continuation មិនត្រូវការបង្ខំឱ្យមាន major reversal sweep ថ្មី។
2. Entry: BUY/SELL LIMIT សម្រាប់ pending pullback; BUY/SELL MARKET ត្រូវការ POI Retest + Entry Trigger CONFIRMED និង quote ជិត executable Bid/Ask។
3. SL/TP: រក្សា structural invalidation ក្រោយ protected swing/POI; TP តាម nearest realistic opposing liquidity; Minimum R:R 1:1.5។
4. Risk/Watch Alert: រក្សា lot 0.01, gross risk cap $15 និង Watch Alert ដដែល។ មិនបង្រួម SL ដើម្បីឱ្យឆ្លង Risk Cap។

OANDA:
- OANDA evidence panel នៅតែបង្ហាញ Market Context/verification ជាព័ត៌មានបន្ថែម។
- OANDA មិនអាច approve, reject, downgrade ឬ rewrite AI signal ទៀតទេ។
- STRICT_ICT=false និង VERIFY_MODE=informational។

រក្សាទុក៖
- UI, chart, lessons, journal, scanner, notifications, Watch Alert, OANDA backend/API routes និង settings ផ្សេងៗ។
- មិនបានប្តូរ fixed lot/risk cap/SL/TP execution guards។

ការតេស្តដែលត្រូវធ្វើបន្ទាប់ពី deploy៖
- Upload ទៅ GitHub Pages និង deploy Backend តាម workflow ដើម។
- ពិនិត្យ Gemini response និង OANDA live data ក្នុង Demo។
- សាក BUY_LIMIT, SELL_LIMIT, BUY_MARKET, SELL_MARKET, NO_SETUP និង Watch Alert។
- Syntax/ZIP integrity មិនមែនជាការធានាថា strategy មាន profitability ឬថា Live integration ដំណើរការពិតទេ។

---

## V54

V54 — Watch-Level Alert (ជូនដំណឹងពេលតម្លៃមកដល់តំបន់ដែល SL ≤ $15)

របៀបដំណើរការ៖
- ពេលលទ្ធផលជា NO SETUP ដោយសារ SL លើស $15 (ឬ Gate បដិសេធ) App គណនា "Watch Level"៖
  * បើ Entry របស់ AI ធ្វើឱ្យខាត ≤ $15 រួចហើយ → ឃ្លាំមើល Entry នោះ។
  * បើខាតលើស → ឃ្លាំមើលកម្រិតជ្រៅជាង ដែល SL (មិនប្តូរ) ខាត ≤ $15 និង R:R ≥ 1.5។ កម្រិតនេះត្រូវនៅក្នុង FVG/OB ដែល AI រាយការណ៍ (poi_low/poi_high)។ បើនៅក្រៅ ឬគ្មានព្រំដែន POI → គ្មាន Alert។
- Server ពិនិត្យតម្លៃរៀងរាល់ 15 វិនាទី ហើយផ្ញើ Push "WATCH LEVEL REACHED" ពេលតម្លៃមកដល់ (±$1.5, ដាក់ WATCH_BUFFER_USD) ។ នេះមិនមែន Signal ទេ — ត្រូវបើក App ហើយវិភាគម្តងទៀត។
- Alert ផ្ញើតែពេលតម្លៃ "មកដល់" (ត្រូវនៅឆ្ងាយជាង $4.5 ជាមុន) មិនមែនពេលវានៅក្នុងតំបន់ស្រាប់ទេ។
- លុបស្វ័យប្រវត្តិ៖ ពេលតម្លៃបំបែក SL, ផុត 12 ម៉ោង (WATCH_EXPIRY_HOURS), ពេលមាន Signal ពិត, ឬពេល Reset។
- ត្រូវការ Push + Redis ដូច V51។ Status៖ /api/background-scanner-status → hasWatch; GET /api/watch-level។

ដែនកំណត់ដែលត្រូវដឹង៖
- ឧទាហរណ៍ Entry 3620 / SL 3570 / POI 3600–3620៖ គ្មានតម្លៃណាក្នុង POI ដែលខាត ≤ $15 → App មិនបង្កើត Alert (ត្រឹមត្រូវ មិនមែន bug)។
- Watch តែមួយក្នុងពេលតែមួយ (Analysis ថ្មីជំនួសចាស់)។
- ការតេស្ត៖ syntax + integration test server (arm → trigger, មិនផ្ញើពេលនៅក្នុងតំបន់ស្រាប់, លុបពេលបំបែក SL) + តេស្តគណិត buildWatch។ មិនទាន់តេស្ត Gemini ពិតថាបញ្ចូល poi_low/poi_high ត្រឹមត្រូវទេ។

---

## V53

V53 — កាត់បន្ថយ NO SETUP ដោយមិនទទួលយក Setup អាក្រក់

បញ្ហាដែលរកឃើញពី screenshot៖
- OANDA ទាញតែ 100 candles (bug: loadCandles ទទួល index ជា count) ហើយរកមើល sweep ក្នុង 50 candles ចុងក្រោយ។
- Gate ចាស់ត្រូវការ OANDA រកឃើញលំដាប់ទាំងមូល បើមិនឃើញ → NO SETUP ទោះ AI CONFIRMED ក៏ដោយ។

ការកែ៖
1. Candles៖ ទាញ 300 ក្នុងមួយ timeframe (count=300; server អនុញ្ញាត 100–1000) ហើយស្កេន Sweep 120 candles ចុងក្រោយ។
2. OANDA Engine រកលំដាប់ Sweep→Displacement→MSS→FVG/OB ដាច់ដោយឡែកសម្រាប់ទិស BUY និង SELL (មុននេះរក្សាតែ sweep ចុងក្រោយតែមួយ ដែលអាចត្រូវការជំនួសដោយទិសផ្ទុយ)។
3. Gate ថ្មី (VERIFY_MODE = "balanced" ក្នុង config.js)៖
   - VERIFIED → ចេញ Signal។
   - UNVERIFIED (OANDA រកមិនឃើញ តែក៏គ្មានទិសផ្ទុយថ្មីជាង) → ចេញ Signal ជាមួយការព្រមាន និង Quality ទម្លាក់ទៅ MODERATE។
   - CONTRADICTED (មានលំដាប់ទិសផ្ទុយពេញលេញដែលថ្មីជាង) → NO SETUP។ នេះជាករណី BUY ពេលតម្លៃកំពុងធ្លាក់ខ្លាំង។
   - H1 និង H4 ប្រឆាំងទាំងពីរ → NO SETUP។
   - AI ត្រូវតែ CONFIRMED៖ sweep, displacement, mss, fvg_order_block (Strict mode បន្ថែម structure)។
   - VERIFY_MODE = "strict" ត្រឡប់ទៅតម្រូវ OANDA រកឃើញលំដាប់ទាំងមូលដូច V52។
4. ពេល NO SETUP ដោយសារ Gate សារបង្ហាញ "ផែនការយោង" (Entry/SL/TP របស់ AI) ប៉ុន្តែមិនមែន Signal ទេ។
5. Panel OANDA បង្ហាញ VERIFIED / UNVERIFIED / CONTRADICTED និងអ្វីដែលឃើញក្នុងទិស BULL និង BEAR។

មិនបានកែ៖ ដែនកំណត់ SL ≤ $15 (lot 0.01)។ នេះប្រហែលជាមូលហេតុ NO SETUP ធំបំផុតមួយទៀត ព្រោះ XAUUSD ~3,650 ធ្វើចលនាធំ។ បើចង់ឱ្យ Setup កាន់តែច្រើន ត្រូវបង្កើន MAX_SL_USD (ការសម្រេចចិត្តរបស់អ្នក)។

ការតេស្ត៖ Node syntax និង engine test ជាមួយ candles សំយោគ (bull-only → VERIFIED, bull ហើយបន្ទាប់មក bear → CONTRADICTED សម្រាប់ BUY, chop → UNVERIFIED)។ មិនទាន់តេស្តជាមួយ OANDA/Gemini ពិតទេ។

---

## V52.2-FIXES

XAUUSD ICT + SMC — V52.3 PROVIDER RELIABILITY + TIMEOUT FIX
==================================================
បញ្ហា (ពី screenshot): AI ឆ្លើយបានតែ 1/3 ដូច្នេះ Consensus ជា NO_SETUP ជានិច្ច។
- GEMINI: 503 "high demand" (បណ្តោះអាសន្ន)
- OPENROUTER: finish_reason=length — reasoning model គិតអស់ token មុនបញ្ចេញ JSON

ដំណោះស្រាយ (server.js តែមួយ):
1. Retry + exponential backoff លើ 503/429/timeout/empty output (Gemini ×3, Groq ×2, OpenRouter ×2)។
2. Gemini: បើ model ដើមរវល់ → ធ្លាក់ទៅ GEMINI_FALLBACK_MODELS (default gemini-2.5-flash-lite, gemini-2.5-flash)។
3. OpenRouter: reasoning effort=low (retry=minimal), max_tokens 16000/24000, បើ model មិនគាំទ្រ response_format/reasoning → ផ្ញើម្តងទៀតដោយគ្មាន, បើ content ទទេ → អានពី reasoning field, fallback ទៅ OPENROUTER_FALLBACK_MODELS។
4. Vote logic មិនប្តូរ៖ នៅតែត្រូវការ ≥2/3 យល់ស្រប + Entry/SL/TP ជិតគ្នា។ មិនបន្លំ vote។

Render Environment (ជម្រើស): GEMINI_FALLBACK_MODELS, OPENROUTER_FALLBACK_MODELS
Deploy: replace server.js នៅ Render repo → Save/Deploy → Ctrl+F5 → run analysis ម្តង → ពិនិត្យ providerStatus។
ចំណាំ: free tier អាចនៅតែ 429 (OpenRouter free = 50 request/ថ្ងៃ)។ ឈ្មោះ fallback model មិនបានសាកល្បងផ្ទាល់ — ពិនិត្យ model list របស់ Google/OpenRouter។

V52.3: កែ "signal is aborted without reason"
- មូលហេតុ: browser timeout 100s ខ្លីជាង server retry។
- index.html: timeout 130s + សារកំហុសច្បាស់លាស់; ប្តូរអត្ថបទ "Gemini + OpenAI + Claude" → "Gemini + Groq + OpenRouter"។
- server.js: កំណត់ provider នីមួយៗអតិបរមា 105s (provider យឺតបង្ហាញ ERROR ហើយ provider ផ្សេងនៅតែរាប់)។
ត្រូវ update ទាំង server.js (Render) និង index.html (GitHub Pages)។

V52.4 SPEED-UP
- server.js: ឆ្លើយភ្លាមពេល AI 2 ឯកភាពគ្នា (រង់ចាំ AI ទី 3 អតិបរមា 5 វិនាទី; កែបានដោយ env AI_GRACE_MS)។
- timeout ក្នុង provider ខ្លីជាងមុន (Gemini 45s, Groq 40s, OpenRouter 50s; cap 75s), retry តិចជាងមុន, OpenRouter max_tokens 8000 ជាដំបូង។
- index.html: រូប Chart តូចជាងមុន (collage 2200x1372 ពី 2800x1724, JPEG 0.8) → upload/ដំណើរការលឿន ហើយប្រើ token តិច (Groq limit)។
- browser timeout 110s។
ត្រូវ update ទាំង server.js និង index.html។

---

## V52.1-FIXES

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

---

## V52

V52 — Notification ពេញលេញ + Strict ICT/SMC កែលម្អ

1) LIMIT ដែលមិនត្រូវបានបំពេញ
- បើតម្លៃទៅដល់ TP មុនប៉ះ Entry → "SETUP CANCELLED (missed)" ។
- បើ LIMIT មិនបំពេញក្នុង 24 ម៉ោង (PENDING_EXPIRY_HOURS ក្នុង Render env) → "SETUP CANCELLED (expired)" ។
- Server ពិនិត្យ M5 candles ជាមុន ដើម្បីកុំឱ្យខកខាន wick ដែលប៉ះ Entry រវាង tick 15 វិនាទី (បើប៉ះ → ENTRY HIT ជំនួស)។
- App បង្ហាញ badge "SETUP CANCELLED" ។

2) Strict Gate
- OANDA រកមើល Sweep ក្នុង 50 candles ចុងក្រោយ (ពីមុន 20)។
- window.STRICT_KILLZONE = true ក្នុង config.js → LIMIT ក្រៅ Killzone ក៏ NO SETUP (លំនាំដើម false; MARKET ត្រូវការ Killzone ជានិច្ច)។

3) សុវត្ថិភាព /api/active-trade
- Rate limit + secret ជាជម្រើស៖ ដាក់ API_SECRET ក្នុង Render env និង window.API_SECRET ក្នុង config.js (តម្លៃដូចគ្នា)។ config.js ជាសាធារណៈ ដូច្នេះការពារបានតែការប្រើបំពានធម្មតា។

4) Prompt
- Stability Rule៖ ពេលមាន Setup WAITING/ACTIVE Prompt ទទួល Entry/SL/TP មុន ហើយមិនត្រូវប្តូរទិស ឬ Setup ដោយសារតម្លៃរំកិលបន្តិច លុះត្រាតែ candle បិទទម្លុះ SL/មាន BOS/MSS ឬ POI ថ្មីខ្លាំងជាង។
- Unmitigated POI Rule៖ LIMIT ត្រូវប្រើ FVG/OB ថ្មី មិនទាន់ត្រូវប្រើ។
- Risk ($15), Lot 0.01 និង R:R 1.5 មិនប្តូរ។

5) Model
- ផ្ទៀងផ្ទាត់ថា gemini-3.8-flash និង gemini-3.5-flash-lite មានពិត។ V52 សាកល្បង 3.8-flash មុន (អានតម្លៃ chart ត្រឹមត្រូវជាង) ហើយ fallback 3.5-flash-lite។

ការដំឡើង៖ index.html, config.js, service-worker.js → GitHub Pages; server.js → Render។ បន្ទាប់មកចុច Enable Background Alerts ម្តងទៀត។
ការតេស្ត៖ Node syntax និង integration test server (ENTRY→1R→TP, missed LIMIT, wick-fill, មិនជាន់គ្នា)។ មិនទាន់តេស្ត Gemini/OANDA/iPhone ពិតទេ។

---

## V52-FREE-3AI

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

---

## V51

V51 — Strict ICT/SMC Gate + Server-side Trade Notifications

1) Notification ទោះបិទ App
- Browser ផ្ញើ Signal បច្ចុប្បន្ន (Entry/SL/TP/Lot/State) ទៅ Backend តាម POST /api/active-trade រាល់ពេល Signal ឬ State ប្តូរ។
- Backend (server.js) ពិនិត្យ OANDA Bid/Ask រៀងរាល់ 15 វិនាទី ហើយផ្ញើ Web Push ពេល៖ ENTRY HIT, 1R (Move to BE), STOP LOSS, TAKE PROFIT។
- State រក្សាក្នុង Upstash Redis (លើកលែងតែ Redis មិនកំណត់ ត្រូវប្រើ memory ហើយបាត់ពេល restart)។
- ពេលបើក App វិញ វាទាញ State ពី Server (GET /api/active-trade) ហើយមិនដែលបង្វិលថយក្រោយ (WAITING→ACTIVE→SL/TP)។
- Tag របស់ Notification មាន trade id + event ដូច្នេះ App និង Server មិនផ្ញើជាន់គ្នា។
- ត្រូវការ៖ Render Web Service ដែលមិន sleep (paid), VAPID keys, Upstash Redis, ចុច Enable Background Alerts ម្តងលើទូរស័ព្ទ (iPhone: បើកពី Home Screen)។
- ចុច Enable Background Alerts ឡើងវិញម្តង បន្ទាប់ពី Deploy V51 ដើម្បី sync Trade បច្ចុប្បន្ន។
- Status: GET /api/background-scanner-status → tradeWatcher / hasActiveTrade។

2) ICT/SMC Strict Gate (config.js: window.STRICT_ICT = true)
- ច្បាប់ដែលត្រូវតែ CONFIRMED៖ liquidity_sweep, displacement, mss_confirmation, structure, fvg_order_block។ បើខ្វះ → NO SETUP។
- H1 និង H4 ប្រឆាំងទិសទាំងពីរ → NO SETUP។
- OANDA candles (M15/M30) ត្រូវរកឃើញលំដាប់ Sweep→Displacement→MSS→FVG/OB ទិសដូចគ្នា (ពេល OANDA data ready)។ មិនរកឃើញ → NO SETUP។
- Prompt ដកការអនុញ្ញាត "continuation ដោយគ្មាន sweep"។
- ដាក់ window.STRICT_ICT = false ដើម្បីត្រឡប់ទៅ V50 (AI decides)។

3) Bug fix
- okStatus() មិនត្រូវបានកំណត់ → BUY/SELL MARKET error។ បានកែ។

ការដំឡើង៖ Frontend (index.html, config.js, service-worker.js) → GitHub Pages; Backend (server.js) → Render redeploy។
ការតេស្ត៖ Node syntax check និង integration test server watcher (mock OANDA/Redis/push: ENTRY→1R→TP, មិនជាន់គ្នា, មិនបង្វិលថយ)។ មិនទាន់តេស្ត Gemini/OANDA/iPhone ពិត ឬ Strict Gate លើ screenshot ពិតទេ។

---

## V51-3AI-CONSENSUS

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

---

## V50-LEARNING-REPORT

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

---

## V49-FIXES

V49 FIX PACK — XAUUSD ICT/SMC + Background Push

អ្វីដែលបានកែពី V48៖
1) Setup sequence៖ Liquidity wick sweep -> directional displacement -> MSS close -> post-MSS FVG។ ប្រើ closed candles ប៉ុណ្ណោះ។
2) SELL/BUY FVG entry zone៖ normalize entryLow/entryHigh ឱ្យតូចទៅធំជានិច្ច។
3) TP1៖ មិនបង្កើតជា 1.5R ដោយស្វ័យប្រវត្តិទេ។ ត្រូវមាន opposing liquidity pivot ដែលអាចកំណត់បាន និង RR យ៉ាងតិច 1:1.5។
4) Risk៖ fixed lot 0.01, contract assumption 100 oz, gross risk estimate excludes spread/commission/swap/slippage; max gross risk $15 remains a filter, never moves structural SL.
5) Push test៖ បន្ថែម POST /api/push-test និងប៊ូតុង Test Push; endpoint ផ្ញើ test notification ទៅ subscriptions ដែលបានរក្សាទុក។

Screenshot consistency fix៖
- Final NO SETUP ឥឡូវជំនួស AI draft summary និងលុប Entry/SL/TP ដែលអាចបង្កការយល់ច្រឡំ។
- Independent evidence តម្រូវ M30 setup + M15 confirmation និង H1/H4 alignment ទាំងពីរ។ Neutral/Unknown មិនត្រូវរាប់ថាស្របទិស។
- TP liquidity check ត្រូវមាន target ដែលបានកំណត់ពិត; គ្មាន target = មិនឆ្លង។

Push test៖ Enable Background Alerts មុន រួចចុច Test Push។ ត្រូវអនុញ្ញាត Notification។ iPhone/iPad ត្រូវបើក Website ជា Home Screen Web App ដើម្បីប្រើ Web Push។

ចំណាំ៖ Scanner នៅក្នុង server.js Web Service ដំណើរការរៀងរាល់ 60 វិនាទី នៅពេល process រស់។ Free instance ដែល sleep មិនធានា 24/7 ទេ; ត្រូវប្រើ instance/worker ដែលមិន sleep។

---

## V49-BALANCED-MODE

V49 BALANCED INSTITUTIONAL MODE UPDATE

គោលបំណង៖ បន្ធូរ Quality Filters ដែលតឹងពេក ដោយមិនបន្ធូរ Structural Safety។

ការកែប្រែ៖
1) Independent OANDA Evidence Engine មិនទាមទារ M15 និង M30 ឱ្យធ្វើព្រឹត្តិការណ៍ដូចគ្នាទាំងអស់ទៀតទេ។ Sweep, Displacement + MSS និង POI អាចបញ្ជាក់បានពី M15/M30 ជាលំដាប់។
2) HTF: H1/H4 aligned ទាំងពីរទទួលបានពិន្ទុខ្ពស់; Neutral ឬ mixed context បាត់បង់ពិន្ទុ ប៉ុន្តែមិន reject ដោយស្វ័យប្រវត្តិ។ Reject នៅពេល H1 និង H4 ទាំងពីរប្រឆាំងទិស។
3) Premium/Discount ក្លាយជា weighted quality factor។ Entry នៅខាងមិនសូវអំណោយផល ឬ Range មិនច្បាស់ បង្ហាញ warning និងដកពិន្ទុ មិនមែន hard veto ដោយឯកឯង។
4) Quality threshold = 70/100។ TP opposing-liquidity evidence នៅតែជាលក្ខខណ្ឌចាំបាច់។
5) នៅតែរក្សា Hard Requirements៖ Liquidity Sweep, Displacement, MSS, Structure, FVG/OB POI, Structural SL, TP liquidity, TP1 minimum 1:1.5, live price-side validation, Fixed Lot 0.01 និង Max Gross Risk $15។
6) មិនបង្កើត BUY/SELL ដើម្បីឱ្យមាន Signal ទេ។ ប្រសិនបើខ្វះ Core Evidence ឬ Risk មិនសមស្រប ត្រូវ NO SETUP។

ការតេស្ត៖ Node syntax check សម្រាប់ inline JavaScript, server.js, service-worker.js និង config.js។ នេះមិនមែនជា live OANDA integration test ឬ backtest ទេ។

---

## V48

V48 — Advanced Background Auto Scanner + Push Alerts

អ្វីថ្មី
1. Background scanner ដំណើរការនៅ server.js រៀងរាល់ 60 វិនាទី ទោះបិទ Website ក៏ដោយ (server ត្រូវនៅ online)។
2. MTF gate៖ H4 និង H1 ត្រូវមាន structure bias ដូចគ្នា; M30 និង M15 ត្រូវបញ្ជាក់ setup ទិសដូចគ្នា។ UNKNOWN/NEUTRAL មិនត្រូវបានចាត់ទុកថា aligned ទេ។
3. Candidate ត្រូវមាន liquidity sweep, displacement, MSS close និង FVG; H1/H4 structure ត្រូវ align ហើយ M30/M15 ត្រូវបញ្ជាក់ setup ទិសដូចគ្នា។
4. Risk filter៖ Lot 0.01 និង SL distance មិនលើស $15 (ប្រើការប៉ាន់ស្មាន XAUUSD 0.01 lot ≈ 1 oz)។ TP1 កំណត់ 1.5R។
5. Push Notification ទៅ Service Worker; មិនពឹងលើ tab បើកចំហ។
6. UI Auto Scanner ត្រូវបានលាក់តាម behavior V47 ដដែល។

សំខាន់៖ WATCH candidate មិនមែនជាការណែនាំឱ្យចូល trade ឬ order ស្វ័យប្រវត្តិទេ។ Logic នេះជាការត្រួតពិនិត្យ rule-based ដំបូង (swing-structure proxy) មិនមែន full ICT discretionary engine ទេ; មិនទាន់បាន backtest និងមិនធានាភាពត្រឹមត្រូវ/ប្រាក់ចំណេញ។

ការដំឡើង
A) Backend Render
- Deploy folder v35_work ជា Node Web Service ដដែល។
- Render Environment Variables ត្រូវមាន OANDA_TOKEN, OANDA_ACCOUNT_ID, OANDA_ENV, ALLOWED_ORIGIN ដូចមុន។
- បង្កើត VAPID keys ដោយ run: npx web-push generate-vapid-keys
- ដាក់ public key ក្នុង VAPID_PUBLIC_KEY និង private key ក្នុង VAPID_PRIVATE_KEY។ កុំដាក់ private key ក្នុង GitHub ឬ config.js។
- VAPID_SUBJECT ដាក់ mailto ដែលអ្នកគ្រប់គ្រង។
- បង្កើត Upstash Redis database ហើយដាក់ REST URL និង REST TOKEN ក្នុង UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN ដើម្បីរក្សា subscriptions ឆ្លងកាត់ server restart។
- FRONTEND_URL = https://domog168.github.io/xauusd-trading-monitor/
B) Frontend GitHub Pages
- Copy index.html, config.js, icon.png, manifest.webmanifest និង service-worker.js ទៅ root របស់ GitHub Pages repository។
- Commit និង push។
C) Enable notification
- បើក Website តាម HTTPS ម្តង។ ចុច Enable Background Alerts ហើយ Allow Notification។
- Desktop Chrome/Edge: អាចទទួល Push ពេល tab បិទ ប្រសិនបើ Browser/OS អនុញ្ញាត background notifications។
- iPhone iOS 16.4+: ត្រូវ Add to Home Screen ហើយបើកជា Web App ពី Home Screen មុនចុច Enable Background Alerts។ កុំ force-close browser/app ឬបិទ notification permission ប្រសិនបើចង់ទទួលដំណឹង។

កំណត់សម្គាល់ Render
- Render ត្រូវប្រើ paid Starter ឬ Background Worker ដែលមិន sleep ដើម្បីធានាការស្កេនបន្ត។ render.yaml កំណត់ plan: starter; អ្នកត្រូវមាន paid Render instance។ Free instance អាច sleep ហើយមិនអាចធានា 24/7 scan បានទេ។
- ប្រសិនបើ server restart, last alert dedupe key នៅ memory អាច reset; subscription នៅ Redis រក្សាទុក។
- Backend worker ប្រើ OANDA M15/M30/H1/H4 candles; មិនប្រើ AI image reading។ Final verification ដោយអ្នកនៅតែចាំបាច់។

---

## V47

V47 - Clean UI + Trade Journal
1) លុប Historical Backtest (UI + function)។ Auto Scanner នៅតែមាន (បត់ជាប់)។
2) Live Chart បង្ហាញជានិច្ច (លែងលាក់)។
3) លុប Emoji/Sticker ទាំងអស់ ជំនួសដោយ SVG icon ខ្សែស្តើង (shield, bolt, target, warning) ឬអត្ថបទ។ អត្ថបទ AI ក៏ត្រូវលុប Emoji មុនបង្ហាញ។
4) Trade Journal (បត់បាន): កត់ត្រា Signal ត្រឹមត្រូវស្វ័យប្រវត្តិ (មិនស្ទួនក្នុងថ្ងៃតែមួយ) ចុច WIN/LOSS/BE ពេលចប់។ បង្ហាញ Closed, Win Rate, Avg R (WIN=+R:R, LOSS=-1, BE=0), Profit Factor។ Copy CSV / Clear។ ទិន្នន័យនៅក្នុង localStorage ក្នុងឧបករណ៍នេះ (លុប Site Data = បាត់)។
ដាក់ឱ្យប្រើ: ជំនួស index.html។ server.js មិនប្តូរ (endpoint /api/oanda-history នៅដដែល តែលែងប្រើ)។

---

## V46

V46 - Clean iPhone Home Screen UI + V45 engine fixes
UI: Header ខ្លីលើទូរស័ព្ទ (លាក់ Title/Subtitle, ទុក Nav + តម្លៃ); safe-area (notch/home bar); status bar black-translucent; Input 16px (iOS មិន zoom); padding/gap តូចលើទូរស័ព្ទ។
បត់/លាក់បាន (ចងចាំស្ថានភាព): Live Chart (បិទលើទូរស័ព្ទ), Gemini API Key (បើកតែពេលមិនទាន់មាន Key), Auto Scanner, V45 Evidence (លាក់ទាល់តែមានការវិភាគ), Historical Backtest។ បង្ហាញជានិច្ច: Upload/វិភាគ, Trade Quality, លទ្ធផល, Active Trade Monitor។
Engine: (1) M15 ឬ M30 មួយណាក៏បាន Sweep→Displacement→MSS→FVG/OB (បង្អួច Sweep 20 candle, យក Sweep ថ្មីជាងគេ); (2) HTF Conflict តែពេល H4 ផ្ទុយទិស (H1 Pullback អនុញ្ញាត), bias ក្នុង 60 candle; (3) TP ប្រើ Swing ធំ 11-candle ជា External Liquidity; បើគ្មាន Pool ខាងមុខ មិនបដិសេធ; (4) Backtest រាប់ Spread $0.35 (window.BACKTEST_SPREAD) ហើយ Ambiguous = LOSS។
ដាក់ឱ្យប្រើ: ជំនួស index.html (server.js/config.js មិនប្តូរ)។ លុប Home Screen icon ចាស់ ហើយ Add ម្តងទៀត បើ status bar មិនប្តូរ។ មិនបានតេស្តលើ iPhone/OANDA/Gemini ពិត។

---

## V45

XAUUSD V45 — Full Institutional-Style ICT/SMC Engine

V45 បន្ថែម Independent Evidence Engine ពី OANDA Candles M15/M30/H1/H4 ដើម្បីពិនិត្យ Swing, Liquidity Sweep, Displacement, MSS, FVG, OB candidate, EQH/EQL និង HTF Structure។ Actionable setup ត្រូវឆ្លង M15/M30 confirmation, HTF alignment, Premium/Discount និងការផ្ទៀងផ្ទាត់ TP ទៅ External Liquidity។

មាន Deterministic Evidence Score ដែលគណនាដោយ Code (មិនមែន Win Rate) និង Historical M15 Backtest Button ដែលទាញយករហូតដល់ 1,000 candles តាម Backend `/api/oanda-history`។ Backtest ប្រើ simplified sweep + displacement + MSS + FVG, 1.5R TP និង SL anchor; មិនទាន់រាប់ historical spread, commission, slippage, news, session filters និង full HTF context ដូច្នេះមិនមែនជា Backtest ពេញលេញសម្រាប់បញ្ជាក់ Profitability ទេ។

រក្សា Lot 0.01, Risk Cap $15, Structural SL, TP1 R:R យ៉ាងតិច 1:1.5, UI, Scanner, Lessons និង OANDA feed។ ប៊ូតុង Reset លុបរូបភាព, Signal, Active Trade, Alerts និង Saved Analysis; API/Gemini settings និង Lessons នៅដដែល។

Deployment៖ ត្រូវ Update frontend files និង `server.js` ទៅ Render ដើម្បីឱ្យ `/api/oanda-history` ដំណើរការ។ មិនត្រូវដាក់ OANDA credentials ក្នុង `config.js` ទេ។

សំខាន់៖ V45 មានលក្ខខណ្ឌតឹងជាងមុន ដូច្នេះអាចបង្ហាញ NO SETUP ច្រើនជាងមុន។ Paper-test និងពង្រីក Backtest ដោយគិត execution cost មុនប្រើเงินจริง។

---

## V44

V44 — ICT/SMC Validation & $15 Risk Filter Alignment

អ្វីដែលបានកែពី V43៖
1. រក្សា Lot 0.01 និង Maximum Gross SL Risk $15 ដដែល តាមការកំណត់របស់អ្នក។
2. ប្ដូរលំដាប់ Validation៖ ពិនិត្យ Structural ICT/SMC, R:R >= 1:1.5, Limit/Market execution, OANDA data និង TP1 Feasibility មុនអនុវត្ត Risk Cap $15។
3. បើ SL Risk > $15 ប៉ុន្តែ Setup ឆ្លងលក្ខខណ្ឌផ្សេងៗទាំងអស់៖ Signal = NO SETUP ហើយបង្ហាញ Trade Execution ជាផែនការយោង (Entry/SL/TP/R:R/Risk)។ មិនមែនជាសញ្ញាឱ្យចូល Trade ទេ។
4. បើ Setup ខុសលក្ខខណ្ឌ SMC/ICT, R:R, TP Score ឬ Entry Type វានៅតែ NO SETUP ដោយមូលហេតុនោះ មិនបង្ហាញវាជា Valid Plan ដោយសារតែ SL លើស $15 ទេ។
5. BUY LIMIT ផ្ទៀងផ្ទាត់ជាមួយ OANDA Ask; SELL LIMIT ផ្ទៀងផ្ទាត់ជាមួយ OANDA Bid។
6. Premium/Discount ត្រូវមាន Dealing Range High/Low ត្រឹមត្រូវ និង ict_validation.premium_discount = CONFIRMED។ បើ Range មិនអាចកំណត់បាន ត្រូវ NO SETUP។ OANDA candle matching នៅតែជាការព្រមាន មិនមែនជាការបញ្ជាក់ Swing ដោយស្វ័យប្រវត្តិទេ។
7. កែ Prompt ឱ្យមិនទាស់គ្នាអំពី $15 cap និងការបង្ហាញ Trade Execution។

សូម Deploy ជំនួស index.html, config.js និងរក្សា lessons.html ដដែល។

ការត្រួតពិនិត្យ៖ Inline JavaScript syntax check បានឆ្លង Node.js --check។ មិនទាន់បាន Live Test ជាមួយ OANDA/Gemini ឬ Historical Backtest ទេ។

---

## V43

V43 - ដោះស្រាយ NO SETUP ខុស (Premium/Discount)
មូលហេតុ: ច្បាប់ Premium/Discount ដែលបន្ថែមក្នុង V41 គណនា EQ ពី 30 candle 4H ចុងក្រោយ (ថេរ) ដូច្នេះពេលតម្លៃឡើងខ្លាំង BUY ណាក៏ត្រូវចាត់ជា Premium ទោះ AI ថា Discount ក្នុង Dealing Range ត្រឹមត្រូវ។
ដំណោះស្រាយ: AI ត្រូវផ្តល់ dealing_range_high/low (swing ដែលកំណត់ leg បច្ចុប្បន្ន តាមមេរៀន) ហើយកូដគណនា EQ 50% ពី Range នោះ។ BUY ត្រូវ <= EQ, SELL ត្រូវ >= EQ។ បើ AI មិនផ្តល់ Range = ព្រមាន (មិនបដិសេធ)។ ផ្ទៀងផ្ទាត់ High/Low ជាមួយ candle OANDA (±$3) ជាការព្រមាន។
SL > $15 => NO SETUP + បង្ហាញ Trade Execution (មានរួចហើយក្នុង V42)។
ដាក់ឱ្យប្រើ: ជំនួស index.html តែមួយ។

---

## V42

V42 - Signal មិនត្រូវបង្ហាញ NO SETUP ដោយសារ SL % cap
1) លុប cap 0.30% (MAX_SL_PCT)។ ជំនួសដោយ MAX_SL_USD = 15 ក្នុង config.js (Lot 0.01 => $15 = 15 points)។
2) SL ខាត <= $15 => បង្ហាញ Trade Execution (BUY/SELL LIMIT ឬ MARKET) ធម្មតា។
3) SL ខាត > $15 => Badge ជា NO SETUP ប៉ុន្តែនៅតែបង្ហាញ Trade Execution (Entry/SL/TP1/TP2/R:R) សម្រាប់ចាំពិចារណា។ មិនបង្រួម SL ដោយបង្ខំ។
4) SL < 0.8xATR(M15) និង TP1 > 3xATR(H1) ក្លាយជាការព្រមាន (មិនបិទ Setup)។ SL/TP ត្រូវតាម SMC + ICT។
5) កែ Prompt AI និង Rules modal ឱ្យស្របគ្នា (R:R អប្បបរមា 1:1.5)។
ដាក់ឱ្យប្រើ: ជំនួស index.html និង config.js។ មិនបាន run ជាមួយ OANDA/Gemini ពិត។

---

## V41

V41 - Data-driven guards
1) Premium/Discount បង្ខំក្នុងកូដ (H4 30 candles EQ): BUY ក្នុង Discount, SELL ក្នុង Premium។
2) Killzone (London/NY តាមម៉ោង New York, DST ស្វ័យប្រវត្តិ): MARKET ក្រៅ Killzone = NO SETUP; LIMIT = ព្រមាន។
3) News blackout: បញ្ចូលម៉ោង News ក្នុង config.js NEWS_EVENTS (UTC)។ មិនមាន calendar ស្វ័យប្រវត្តិទេ។
4) ផ្ទៀងផ្ទាត់ជាមួយ OANDA candles: Entry ក្នុង 3xATR(H1) ពីតម្លៃបច្ចុប្បន្ន, SL >= 0.8xATR(M15), TP1 <= 3xATR(H1), Spread MARKET <= $1.00។
5) SL cap 0.30% ឥឡូវនៅកន្លែងតែមួយ (MAX_SL_PCT); លុប 0.40% ដែលមិនដំណើរការ; buffer ត្រូវនៅក្នុង cap។
6) TP Feasibility Score ដាក់ស្លាក AI self-score។
7) Scanner: Sweep អាចកើតក្នុង 3 candle ចុងក្រោយ មុន MSS/Displacement/FVG។
8) លុប check.js (កំណែចាស់)។
ដាក់ឱ្យប្រើ: ជំនួស index.html និង config.js។ មិនបាន run ជាមួយ OANDA/Gemini ពិត ឬ backtest ទេ។

---

## V40-SWING-SL

V40 - Swing compact structural SL + stable cached result

1) Re-Run/Load Saved restores the exact cached result for the same uploaded chart and note.
2) For a genuinely new analysis, use Reset Picture and upload a newly updated chart.
3) Structural SL uses the nearest valid protected 15m/30m swing/POI invalidation.
4) If true structural SL distance exceeds 0.30% of Entry, validator returns NO SETUP. It never squeezes SL to satisfy the preference.
5) 0.30% is a conservative user preference, not a universal ICT/SMC rule. Wider valid structures are skipped.
6) TP remains constrained by visible opposing liquidity and HTF barriers; TP1 R:R minimum remains 1:1.5.
7) Fixed lot remains 0.01.

---

## V38-TP-REACHABILITY

XAUUSD ICT + SMC MONITOR — V3.8 TP REACHABILITY + STRUCTURAL SL

- TP1: nearest unswept opposing liquidity before major opposing 4H/1H POI.
- TP2: optional next external liquidity only when the path is clear.
- TP Feasibility Score (%) uses five evidence factors: HTF draw (25), visible unswept liquidity (25), HTF barrier clearance (20), volatility/distance (15), and MTF/session support (15).
- This is a rule-based score, NOT statistical probability, win rate, or guarantee.
- TP1 score below 60 or unavailable => NO SETUP.
- SL: outside genuine protected swing / sweep extreme / OB-FVG invalidation, with volatility-aware buffer; never inside POI or on obvious liquidity.
- Fixed lot 0.01 and existing backend/config are retained.
Deploy: replace repository-root index.html. No server.js/config.js change required. The lessons.html file remains unchanged.
No live OANDA/Render runtime test or historical backtest has been performed.

---

## V37-STRUCTURAL-SL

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

---

## V36-AUTO-SCANNER

XAUUSD ICT + SMC MONITOR — V3.6 AUTO SCANNER (BETA)

បន្ថែមពី V3.5:
1) Backend endpoint GET /api/oanda-candles?timeframes=M15,M30,H1,H4 ទាញយក OHLC candles ពី OANDA។
2) Frontend Auto Market Scanner ពិនិត្យ M15/M30/H1/H4 រៀងរាល់ 60 វិនាទី។
3) បង្ហាញ WATCH / WAIT និងលក្ខខណ្ឌដែលមិនទាន់ឃើញ។
4) បើ M15 និង M30 មាន WATCH ទិសដូចគ្នា ហើយ H1/H4 មិនផ្ទុយ ប្រព័ន្ធជូនដំណឹងឱ្យថត Screenshot និង Upload ឱ្យ AI ពិនិត្យ។
5) Scanner មិនដាក់ Order និងមិនបង្កើត BUY/SELL entry signal ទេ។ WATCH គឺ heuristic alert សម្រាប់ជួយកំណត់ពេលពិនិត្យ Chart ប៉ុណ្ណោះ។

ការដំឡើង:
- ជំនួស index.html ក្នុង GitHub repository ដោយ index.html ក្នុង ZIP។
- ជំនួស server.js ក្នុង Render service ដោយ server.js ក្នុង ZIP រួច commit/push ឬ deploy តាមវិធីដែលអ្នកប្រើ។
- Render Environment ត្រូវមាន OANDA_TOKEN និង ALLOWED_ORIGIN ដូចការកំណត់បច្ចុប្បន្ន។ Candle endpoint មិនត្រូវការ account ID បន្ថែមទេ ប៉ុន្តែ price endpoint ចាស់នៅតែប្រើ OANDA_ACCOUNT_ID។
- config.js និង OANDA_API_BASE នៅដដែល។ មិនចាំបាច់ប្ដូរ config.js។
- បន្ទាប់ពី Deploy Render ជោគជ័យ សូម Refresh GitHub Pages ដោយ Ctrl+F5 ហើយចុច Enable Notifications។

របៀបប្រើ:
- បើបង្ហាញ WAIT / NO SETUP: មិនចាំបាច់ថតភ្លាមទេ។ Scanner នឹងពិនិត្យឡើងវិញរៀងរាល់ 60 វិនាទី ខណៈទំព័របើក។
- បើបង្ហាញ WATCH FOUND ឬទទួល Notification: ថត TradingView/OANDA chart ដែលបង្ហាញ 4H, 1H, 30M, 15M ហើយ Upload ទៅ AI Review។
- កុំចូល Trade ដោយផ្អែកលើ WATCH តែមួយ។ ត្រូវឱ្យ AI ពិនិត្យរូបភាព, Entry, SL, TP និង R:R ជាមុន។

ដែនកំណត់សំខាន់:
- Auto Scan ដំណើរការតែពេល webpage បើក និងមាន Internet។ បិទ browser/tab ឬ device sleep អាចបញ្ឈប់ការស្កេន និង notification។
- Browser Notification ត្រូវការអ្នកអនុញ្ញាត permission។ វាមិនមែនជា server push notification ទេ។
- Scanner នេះជាច្បាប់សាមញ្ញសម្រាប់ Liquidity Sweep, candle displacement, MSS និង FVG ដោយប្រើ candle data។ វាមិនអាចអាន context ទាំងអស់របស់ ICT/SMC ដូចអ្នកវិភាគ ឬ AI ពី Chart បានទេ ហើយអាចមាន false alert ឬ miss setup។
- OANDA feed និង TradingView អាចខុសគ្នាបន្តិច ដោយសារ broker pricing/spread/timezone។
- មិនមានការធានាចំណេញ។ សូមប្រើ Demo និងផ្ទៀងផ្ទាត់ដោយខ្លួនឯង។

ការត្រួតពិនិត្យក្នុង build:
- server.js: node --check PASS
- index.html inline JavaScript: node --check PASS
- មិនទាន់បាន runtime test ជាមួយ OANDA credentials/Render account ឬ Browser របស់អ្នកទេ។

---

## V35.5

XAUUSD ICT + SMC INSTITUTIONAL GOLD ENGINE — V3.5 Strict Signal Types

ការកែប្រែសំខាន់ៗ
1) Signal អាចមាន 5 លទ្ធផល៖ BUY_LIMIT, SELL_LIMIT, BUY_MARKET, SELL_MARKET ឬ NO_SETUP។
2) Lot Size ចាក់សោ 0.01 ជានិច្ច។
3) Hard Validation ទាមទារ៖ XAUUSD symbol, 4H/1H/30m/15m, Liquidity Sweep, Displacement, MSS/CHoCH close, Structure, FVG/OB POI និង HTF Bias Confirmation។
4) LIMIT ជា Pending Setup៖ តម្លៃ BUY LIMIT ត្រូវនៅក្រោម Live Price; SELL LIMIT ត្រូវនៅលើ Live Price។ POI ត្រូវបានបញ្ជាក់ ប៉ុន្តែ Retest អាចនៅមិនទាន់កើតឡើង។
5) MARKET ត្រូវមាន POI Retest និង Entry Trigger Confirmed នៅ 15m/30m ហើយ Entry ត្រូវនៅជិត OANDA executable quote ក្នុងចម្ងាយមិនលើស $0.50 ដើម្បីជៀសវាង Chase Price។
6) MARKET signal មិនបើក Trade ដោយស្វ័យប្រវត្តិទេ។ អ្នកត្រូវដាក់ Order នៅ Broker ដោយខ្លួនឯង រួចចុច “I ENTERED” ដើម្បីចាប់ផ្តើម Trade Monitor។
7) Cache key ត្រូវបានប្តូរ ដើម្បីមិនប្រើ Analysis Cache ចាស់ដែលមិនមាន Strict Signal Type fields។ Cached analysis ដែលបាន Validate រួច មិនត្រូវ Validate ឡើងវិញដោយ Live Price ថ្មី ដើម្បីកុំឱ្យ Signal ចាស់ប្រែប្រួល។
8) ដក Hardcoded SL distance percentage rejection ចេញ។ SL នៅតែត្រូវតាម Structural Invalidation និង R:R អប្បបរមា 1:1.2។

ដំឡើង
- ដាក់ index.html ថ្មីជំនួស index.html ចាស់ក្នុង GitHub repository ហើយ Commit Changes។
- lessons.html, server.js, config.js និង Render backend មិនបានផ្លាស់ប្តូរ ដូច្នេះមិនចាំបាច់ Deploy Render ឡើងវិញទេ។
- បើក Website ហើយ Refresh ដោយ Ctrl+F5។

ចំណាំសុវត្ថិភាព
- BUY/SELL MARKET និង LIMIT គឺជាការវិភាគ/ជូនដំណឹងប៉ុណ្ណោះ។ Website មិនបញ្ជូន Order ទៅ Broker ទេ។
- OANDA Live feed ត្រូវដំណើរការ ដើម្បី Validate MARKET entry។
- កុំប្រើ Signal ដោយគ្មានការផ្ទៀងផ្ទាត់ Chart, Spread និងការអនុវត្តតម្លៃនៅ Broker។
- Contract size 100 oz/lot ជាការសន្មត់សម្រាប់គណនា; ផ្ទៀងផ្ទាត់ Contract Specification របស់ Broker។


ចំណាំ៖ ឯកសារ V3.5.5 នេះជាកំណែមុន។ សម្រាប់ Auto Scanner សូមប្រើ V3.6 និង Deploy ទាំង index.html (GitHub Pages) និង server.js (Render) ពី ZIP ថ្មី។

---

## V35

XAUUSD Advanced V3.5 – Fixed Lot + Trade Quality Monitor

អ្វីដែលបានកែ:
1. ដក Advanced Risk Management panel, Risk Budget, Safe Lot និង Apply Safe Lot ចេញពី UI។
2. Lot Size ចាក់សោ 0.01 ជានិច្ច។ Code មិនអាន Lot ពី input អ្នកប្រើទៀតទេ។
3. បន្ថែម Trade Quality & Execution Monitor៖ Direction, Entry, Structural SL, TP1, R:R, ចម្ងាយ Entry-SL, estimated gross loss លើ 0.01 lot និង Live Spread ពី OANDA Bid/Ask។
4. ការប៉ាន់ស្មាន Gross Loss = |Entry - SL| × 0.01 × 100 (សន្មត់ XAUUSD contract 100 oz/lot) មិនរាប់ Spread/Commission/Swap/Slippage។
5. Prompt ត្រូវបានកែឱ្យមិនប្រើ Risk Budget និងមិនស្នើឱ្យប្តូរ Lot។ SL/TP នៅតែផ្អែកលើ Structure និង Liquidity។
6. រក្សា server.js, config.js, lessons.html និង assets ចាស់ដដែល។

ដាក់ Update:
- GitHub Pages: ជំនួស index.html ដោយ index.html ក្នុង ZIP នេះ។
- មិនចាំបាច់ Deploy Render ម្តងទៀតទេ ព្រោះ server.js និង config.js មិនបានផ្លាស់ប្តូរ។
- បើក Website រួច Ctrl+F5។

ការត្រួតពិនិត្យ:
- JavaScript syntax បានឆ្លង node --check។
- មិនទាន់អាចសាកល្បង Runtime ជាមួយ OANDA/Gemini និង Browser របស់អ្នកបានទេ។
- សូមបញ្ជាក់ contract size 100 oz/lot តាម specification របស់ Broker របស់អ្នក។

---

## CONDITIONAL-SCANNER

ការកែ Auto Market Scanner — Conditional Display

- ពេលវិភាគបាន BUY/SELL Setup ត្រឹមត្រូវ: លាក់ផ្ទាំង Auto Market Scanner។
- ពេល NO SETUP ឬ Reset/មិនទាន់មាន Setup: បង្ហាញផ្ទាំង Scanner។
- Scanner polling (រៀងរាល់ 60 វិនាទី តាម logic ចាស់) នៅតែដំណើរការ; កែតែការបង្ហាញ UI ប៉ុណ្ណោះ។
- ជំនួស index.html នៅ Root GitHub ដោយ v35_work/index.html ក្នុង ZIP នេះ រួច Commit Changes។
- មិនបានកែ server.js, config.js ឬ Render backend។
- បានពិនិត្យ syntax JavaScript; មិនទាន់បាន Live test ជាមួយ OANDA/Render ឬ deployed GitHub Pages។


## V64 — Adaptive Multi-Strategy Engine
- កែភាពមិនស៊ីគ្នា Candidate Discovery និង WATCH/Execution filter៖ POI age <= 24 candles និង Entry gap <= 1.75 ATR ប្រើដូចគ្នាគ្រប់ដំណាក់កាល។
- បន្ថែម Breakout-Retest / Level-Flip detector ដោយតម្រូវឱ្យមាន candle-close breakout, retest rejection និង zone មិនទាន់ត្រូវ mitigate។
- បន្ថែម AMD context តែបង្កើត candidate ពេល Asian range ត្រូវបាន sweep ហើយមាន Sweep → Displacement → MSS → Fresh POI បញ្ជាក់។
- បន្ថែម Silver Bullet windows តាមម៉ោង New York 03:00–04:00, 10:00–11:00 និង 14:00–15:00; ម៉ោងតែមួយមិនអាចបង្កើត signal បានទេ។
- បន្ថែម OTE 62%–79% ជា confluence score ប៉ុណ្ណោះ មិនមែន hard gate។
- រក្សា IFVG countertrend, trend continuation, range sweep, liquidity reversal និង BUY/SELL independent scan។
- រក្សា risk cap < $15 និង TP1 RR >= 1:1.5។
- មិនទាន់មាន Live OANDA/Render test ឬ walk-forward backtest។


## V65 — Quality & Risk Patch
- Breakout-Retest SL មានចម្ងាយយ៉ាងហោចណាស់ 0.50 ATR ពី Entry និងនៅក្រៅ Structural Invalidation។ បើ Risk លើសកម្រិត វាបដិសេធ candidate មិនមែនបង្រួម SL ទេ។
- Candidate Discovery នៅតែទូលាយ (POI <= 24 bars / Entry gap <= 1.75 ATR) ដើម្បីរក្សា setup កំពុងអភិវឌ្ឍជា WATCH។ សម្រាប់ការឡើងជា executable setup ប្រើ POI <= 18 bars / Entry gap <= 1.25 ATR។
- Grade B default ត្រឡប់ទៅ 55 ទាំង server និង Render config។
- AMD/Silver Bullet ដែលជាការកំណត់លើ core setup ដូចគ្នា ត្រូវ merge ជា candidate តែមួយ ហើយរក្សា label ជា confluence ដើម្បីកុំឱ្យរាប់ស្ទួន។
- បន្ថែម Regime Fit weight សម្រាប់ Breakout-Retest តាមស្ថានភាពទីផ្សារ។
- រក្សា OANDA directional evidence ជា advisory ប៉ុន្តែរក្សា live quote, LIMIT/Market, POI, RR និង anti-flip validation ចាស់។
- រក្សា UI និង Lessons ដោយមិន rewrite។
- មិនបានធ្វើ live test ឬ backtest; មិនអះអាងថា Win Rate បានកើនឡើយ។


## V67 — Breakout Liquidity & IFVG Score Fix
- Breakout-Retest មិនប្រើ High/Low នៃ 30 candle ជា trigger ទៀតទេ។ ត្រូវបំបែក valid swing high/low ដែលបានបញ្ជាក់ដោយ pullback ឬ liquidity pool EQH/EQL ដែលមាន pivot យ៉ាងតិច 2។
- Breakout candle ត្រូវមាន displacement (body >= 0.65 ATR និង body/range >= 0.50) ហើយបង្កើត FVG តាម three-candle imbalance នៅលើ candle បំបែកកម្រិត។ បើគ្មាន FVG មិនបង្កើត Breakout-Retest candidate។
- Retest ត្រូវត្រឡប់មកកម្រិត liquidity ដែលបានបំបែក និងរក្សា rejection/zone freshness ដូច logic ចាស់។ Structural SL និង risk cap ចាស់នៅដដែល។
- បន្ថែម INVERSION_FVG ក្នុងបញ្ជី POI quality tags ដូច្នេះ IFVG ទទួលបាន 8 ពិន្ទុ (base 5 + 3)។
- Breakout ដែលមាន displacement FVG ពិតប្រាកដទទួល tag FVG_WITH_DISPLACEMENT; tags សម្រាប់ឈ្មោះ strategy និង SL មិនបានពិន្ទុ។
- បានពិនិត្យ JavaScript syntax និង ZIP integrity; មិនទាន់ធ្វើ historical backtest ឬ live OANDA/Render test ហើយមិនអះអាងថា win rate បានកើនឡើយ។

## V68 — WATCH POI Price Zone
- បន្ថែម `watch_poi_low` / `watch_poi_high` សម្រាប់តម្លៃ POI ពិតប្រាកដ និង `watch_entry_trigger_km` សម្រាប់ Confirmation ដែលត្រូវរង់ចាំ។
- WATCH BUY/SELL បង្ហាញតំបន់តម្លៃ POI ច្បាស់នៅលើ Signal Summary Card ដោយសម្គាល់ថាជាតម្លៃរង់ចាំ មិនមែន Order Entry ទេ។
- បើ Chart មិនអាចផ្ទៀងផ្ទាត់តម្លៃ POI បាន វាបង្ហាញថាមិនអាចកំណត់តម្លៃបាន ជំនួសការបង្កើតលេខស្មាន។
- មិនកែ SL/TP ឬអនុញ្ញាតឱ្យ WATCH ក្លាយជា Trade Signal ដោយស្វ័យប្រវត្តិទេ។


## V69 — Pending LIMIT readiness + Grade B discovery adjustment (2026-12-12)

- Added an explicit `watch_limit_candidate` path for both BUY LIMIT and SELL LIMIT.
- A WATCH candidate is promoted to BUY_LIMIT / SELL_LIMIT only when it supplies exact chart-grounded Entry, structural SL, TP, fresh POI bounds and passes the existing independent quote-side, $15 risk, minimum 1:1.5 R:R, TP feasibility, OANDA candle/data and freshness validations.
- If any validation fails, the candidate falls back to WATCH with its direction and POI zone retained; rejected Entry/SL/TP values are cleared. No automatic broker order placement is added.
- MARKET entries still require confirmed POI retest + entry trigger and a close match to the live executable quote.
- Lowered the background scanner Grade B threshold from 55 to 52 in both the server fallback and `render.yaml`. This changes the quality-score threshold only; structural, POI freshness, distance, TP, news, countertrend, RR and risk blockers remain.
- Kept `STRICT_ICT=false`; OANDA independent price/entry/structure validation remains enabled as before. Directional OANDA evidence remains advisory.
- README-KM.txt was not added, per user preference.
- Validation: `node --check server.js` PASS; all 5 inline frontend scripts PASS; static assertions for BUY/SELL LIMIT readiness, WATCH fallback, Grade B values and unchanged OANDA validation hooks PASS; ZIP integrity checked after packaging. No historical backtest, demo forward test, or live execution test is claimed.


## V70 — News Intelligence (12 Dec 2026)
- Added NEWSWIRE section to the existing dashboard without removing the trading UI.
- Added backend `/api/news` and `/api/news-refresh` endpoints.
- News sources: GDELT, Federal Reserve RSS, BLS RSS and BEA RSS; articles include source links and Cambodia-time timestamps.
- Added preliminary HIGH/MEDIUM/LOW impact and Gold/USD sentiment labels. These are contextual heuristics, not verified forecasts and do not modify trade signals.
- Added optional Gemini Khmer translation via Render `GEMINI_API_KEY`; when not configured, original headlines remain visible and the UI reports translation unavailable.
- Added 3-minute server polling and Web Push for newly discovered headlines after initial feed seeding. Push requires VAPID keys, Upstash Redis and a saved browser subscription.
- Existing BUY/SELL, OANDA, scanner, trade monitor, journal, lessons and risk validation code retained.
- Validation: pending final syntax/ZIP checks; no live feed, notification delivery, backtest or trading-performance test is claimed.


## V70.1 — Institutional Intelligence Completion (12 Dec 2026)
- បន្ថែម Intelligence Monitor ដោយមិនលុប Dashboard/NEWSWIRE/AI Analysis/Scanner/Active Trade/Journal/Lessons ចាស់។
- បន្ថែម `/api/intelligence-status` សម្រាប់ Backend, OANDA live quote/spread, News source health, Push configuration, Scanner regime និង Risk Configuration។
- បន្ថែម Data Quality Monitor UI ដែលបង្ហាញ feed errors និងការកំណត់ Push/News blackout។
- ភ្ជាប់ Signal Lifecycle view ទៅ Journal, Active Trade និង Watch Level ដែលមានស្រាប់។ ស្ថានភាព WIN/LOSS/BE នៅតែត្រូវបញ្ជាក់ដោយអ្នកប្រើក្នុង Journal; មិនសន្និដ្ឋានលទ្ធផលដោយស្វ័យប្រវត្តិ។
- បន្ថែម Strategy Performance summary ពី Journal (Closed trades, Win Rate, Net R និងលទ្ធផលតាម setup type)។ វាមិនបង្កើត win rate ពី signal score ទេ។
- បន្ថែម Market Regime status ពី H1/H4 Background Scanner ដែលមានស្រាប់ (TRENDING_UP/DOWN, RANGE, TRANSITION)។
- បន្ថែមប៊ូតុង Replay/Walk-forward Backtest ទៅ UI ដោយប្រើ `/api/oanda-backtest` ដែលមានស្រាប់; បង្ហាញ assumptions និងលទ្ធផលជាក់លាក់។
- រក្សា Signal Stability ដោយប្រើ analysis cache, persistent comparison និង anti-flip confirmation ដែលមានស្រាប់; បន្ថែម status display មិនបង្កើតការវិភាគថ្មីជំនួស។
- Smart Entry & Limit Optimizer រក្សា V69 validation: exact Entry/SL/TP, POI, correct Ask/Bid side, max gap, risk cap, RR និង OANDA checks។
- News & Volatility Protection បង្ហាញ HIGH-impact feed, live spread និង NEWS_EVENTS blackout config។ ការបិទ trade ជុំវិញពេលសេដ្ឋកិច្ចដែលបានកំណត់នៅតែអាស្រ័យលើ NEWS_EVENTS (ISO timestamps) ក្នុង Render; មិនយក headline time ទៅស្មានថាជាពេលប្រកាសទិន្នន័យទេ។
- មិនបានបន្ធូរ Risk $15, Lot 0.01, minimum RR 1:1.5, structural SL ឬ OANDA validation។
- តេស្ត៖ server syntax, inline JS syntax និង ZIP integrity។ មិនបានធ្វើ Live Render/OANDA/Push delivery test ឬ historical performance validation នៅក្នុង environment នេះទេ។


## V71.3 — Page Isolation & Navigation Fix
- បំបែក HOME, NEWS និង TOOLS ជា Page ដាច់ដោយឡែក។
- ផ្លាស់ទី Institutional Intelligence និង Forward Test / Risk Manager ចេញពី HOME ទៅ TOOLS ដោយរក្សា IDs និង JavaScript hooks ដើម។
- NEWS Page បង្ហាញតែ Newswire; មិនបង្ហាញ Trading Dashboard ខាងក្រោម។
- បន្ថែម NEWS និង TOOLS links នៅ Lesson Page ដើម្បីអាចត្រឡប់ទៅ Page ផ្សេងៗបាន។
- ប្រើ hidden attribute និង CSS display guard ដើម្បីទប់ Page ផ្សេងបង្ហាញលាយគ្នា។
- មិនប្ដូរ Signal Engine, OANDA, Entry, SL, TP, Risk Rules ឬ API endpoints។

## V71.4.1 — Scanner / Push / Calendar reliability patch

- Auto Market Scanner panel is no longer hidden when AI result is not `NO SETUP`; scanner status, alert history and Phase 1 candidate pools remain reachable.
- Scanner push deep links now retain the `#scanner-<id>` URL in the notification payload (removed the duplicate `data` property that overwrote it). Deep-link focus opens the scanner fold and highlights the requested alert/panel.
- Newswire push notifications now deep-link to `#news`; other generic trade notifications retain the Home URL.
- Background candidate pools now send a compact display payload (key setup/price/grade fields and limited score/missing-confluence summaries) rather than full evidence/score-breakdown objects.
- News blackout now uses the timestamp of the last successful calendar fetch and does not disable still-fresh events solely because a later refresh attempt failed.
- Calendar feed failures (including HTTP 429) retain the last successful in-memory snapshot and use exponential retry backoff (5–60 minutes). This patch does not change frontend `loadCalendar()` or make it load on Home.
- No strategy, entry, SL, TP, risk, OANDA, or environment-variable rules changed.

## V72 — Mobile UI + Single-file Lessons
- Responsive three-line mobile menu; page navigation includes AUTO and Lessons.
- Embedded the complete SMC/ICT lesson content into index.html and removed the separate lessons.html requirement.
- Moved the existing Auto Market Scanner panel from Home to AUTO and the local Trade Journal to TOOLS.
- AUTO user view focuses on the active signal; completed/expired history remains tracked but is hidden from that page.
- Tools panels are collapsible; the clear-view control collapses panels only and does not delete saved records.
- Updated the backend Gemini news translation default and auto-migration for retired Gemini 2.5 / 3.1 Flash-Lite model settings.
- No SMC/ICT setup conditions, scoring, SL/TP, RR, lot, or risk gates intentionally changed.
- News push: HIGH-impact items from all sources are eligible by default (rate-limited to 3/hour); NEWS_PUSH_ALL_HIGH=false restores official-only behavior. Market-closed state now shows a clear paused message instead of leaving the ticker at Loading.

## V73.1 — Trade P/L exit-price correction
- កែ Paper Trade Watcher ឱ្យគណនា `finalPnl` តាមតម្លៃ SL ឬ TP ដែលបានប៉ះ មិនមែនតាម Live Quote ពេល Polling ក្រោយមកទេ។
- សារ Push បញ្ជាក់ថា P/L ជាការប៉ាន់ស្មានតាមកម្រិត SL/TP មុន Slippage និង Fees។
- បន្ថែម Engine Test សម្រាប់ BUY និង SELL ទាំង SL និង TP។


## V73.2 — UI Design និង Auto Signal History
- កែ Design និង spacing របស់ Page ទាំងអស់ឱ្យស្អាត សាមញ្ញ និងស្របគ្នា។
- ប្ដូរ Navigation AUTO ទៅជា Auto Signal។
- ប្ដូរ Active Signal heading ទៅជា Signal Auto analysis និង Empty state ទៅជា មិនទាន់មាន Signal។
- ផ្លាស់ទី Auto Market Scanner ពី Auto page ទៅ Tools page ដោយរក្សា scanner logic ដដែល។
- បើក Signal History ក្នុង Auto page និងបង្ហាញ Entry / SL / TP1 សម្រាប់ Signal ដែលបានចប់ក្នុង 7 ថ្ងៃចុងក្រោយ។
- History ពេញលេញរក្សាទុក 7 ថ្ងៃ; បន្ទាប់មក compact ជា record ស្ថិតិ ដោយរក្សា aggregate statistics។
- សម្អាត Emoji/Sticker តុបតែងពីអត្ថបទ UI ទាំង Page ដោយរក្សា SVG icons និង controls។
- មិនកែ Trading Strategy, Signal detection, Entry/SL/TP calculation, Risk rules ឬ Backend scan behavior។

## V73.2.1 — History display/accessibility correction
- បង្ហាញ TP2 នៅក្នុង Finished Signal History ជាមួយ Entry, SL និង TP1។
- កែ mobile History layout ឱ្យបង្ហាញ 4 កម្រិតជា 2 columns ដើម្បីអានបានច្បាស់។
- ដក `aria-hidden="true"` ចេញពី History section ដែលបង្ហាញលើ Auto page ដើម្បីឱ្យ Screen Reader អាចអានបាន។
- មិនកែ Trading Logic, Backend, Scanner, Risk ឬ Signal lifecycle។

## V73.3 — Risk / Data Integrity Patch
- បន្ថែម MTF protected-swing validation សម្រាប់ SL លើ H1/H4; បើត្រូវពង្រីក SL ហើយ Risk លើស cap នោះ candidate ត្រូវបានបដិសេធ មិនបង្រួម SL ដើម្បីបង្ខំ signal ទេ។
- បន្ថែមការទប់ស្កាត់ opposing fresh FVG/OB លើ H1/H4 នៅពេល POI ស្ថិតលើផ្លូវទៅ TP1។
- Live LIMIT guard ត្រួតពិនិត្យ entry zone ទាំងមូល ឱ្យនៅខាងត្រឹមត្រូវនៃ live Ask/Bid។
- M5 history API failure រក្សា pending order នៅ WAITING ហើយ retry; មិនចាត់ទុកថាមិនបាន fill ទេ។
- Fill ដែលរកឃើញពី M5 ប្រើ timestamp របស់ fill candle ពិតប្រាកដ។
- News calendar ត្រូវ validate feed និង event rows; empty/malformed/unverified cache មិនអាចបង្ហាញ CLEAR។
- Candle freshness ពិនិត្យ timestamp របស់ candle ចុងក្រោយ មិនពឹងតែ HTTP 200។
- បន្ថែម Environment Validation នៅ intelligence status និង startup warning; MIN_RR មិនអាចទាបជាង 1.5 និង MAX_RISK_PRICE មិនអាចលើស 15។

## V73.4 — Stats / Calendar / Strategy-switch fixes (based on V73.3)
Ref: audit ពី V73.3។ កែតែ `server.js`, tests, render.yaml, .env.example និងឯកសារ។ `index.html` មិនប្តូរ។
1. **Stats**: Stub នៃ record `CLOSED` (ចាស់ជាង 7 ថ្ងៃ) រក្សា `r` (R-multiple) ដូច្នេះ `avgR`, `totalR`, `profitFactor` មិនខុសក្រោយ compact។ (Stub ដែលបានបង្កើតរួចដោយ V73.3 បាត់ R រួចហើយ មិនអាចស្ដារបានទេ។)
2. **Calendar**: `validated=true` ពេល feed ត្រឹមត្រូវ ទោះគ្មាន USD high-impact event ក្នុងសប្តាហ៍ក៏ដោយ (មុននេះ = UNKNOWN → Scanner គ្មាន signal ទាំងសប្តាហ៍)។ Feed ទទេ/ខូច នៅតែមិនដែល CLEAR។ `/api/calendar`: `blackoutActive` = BLACKOUT ពិតប៉ុណ្ណោះ ហើយមាន `newsStatus` (CLEAR/BLACKOUT/UNKNOWN) ថ្មី។
3. **DEAD_KEEP_HOURS**: ត្រឡប់មកប្រើ env វិញ (default 168 = 7 ថ្ងៃ, min 24) ទាំង prune និង `/api/signals`។
4. **Fill candle**: ពេល fill ត្រូវរកឃើញពី M5 candle, TP មិនត្រូវរាប់ក្នុង candle fill នោះ (price អាចប៉ះ TP មុនត្រឡប់មក Entry); SL នៅរាប់ជាធម្មតា។
5. **HTF barrier (`HTF_BARRIER_MODE`)**: `TRIM` (default) = TP1 នៅមុខ FVG/OB ផ្ទុយ H1/H4 (liquidity pool ឬគែម zone ដោយខ្លួនឯង បើ R:R ≥ MIN_RR) ជំនួសឱ្យការបោះបង់ setup; TP2 មិនដែលនៅក្រោយ zone។ `BLOCK` = ដូច V73.3; `OFF` = មិនពិនិត្យ។
6. **Protected-swing SL (`PROTECTED_SWING_SL`)**: បិទបាន (`false`)។ Default នៅតែបើក។
7. **Premium/Discount (`PD_HARD_GATE`)**: default `true` = BUY ក្នុង Premium / SELL ក្នុង Discount មិនអាច executable ក្នុង ADAPTIVE ដែរ (តាមក្បួន ICT; ត្រលប់ដល់ V72.1)។ `false` = ដូច V73.3។
8. **Tests**: +6 (stats R, DEAD_KEEP, calendar zero-event, fill-candle TP, barrier TRIM/BLOCK/OFF, TRIM reject)។

**មិនទាន់ដោះស្រាយ**: Gemini screenshot POI មិនទាន់មាន independent proof ពី OANDA (ត្រូវកែ `index.html` + endpoint ផ្ទៀងផ្ទាត់ ហើយត្រូវ test ក្នុង browser/Production); P/D dealing range នៅជា pivot approximation; OB barrier ស្កេនតែ ~6 candle ចុងក្រោយ ហើយពិនិត្យ POI ផ្ទុយតែមួយ/TF។ P/D hard gate (#7) មិនមាន unit test ផ្ទាល់ (នៅក្នុង scan loop)។

## V73.5 — Rejection visibility + live LIMIT guard (based on V73.4)
1. **Silent rejections ឥឡូវមើលឃើញ**: Setup ដែលរក POI ត្រឹមត្រូវបាន ប៉ុន្តែត្រូវបដិសេធក្នុង `buildCandidate` ត្រូវរាប់ក្នុង `engine.blockerStats.silentRejections` (24 ម៉ោង, រាប់ម្តងក្នុងមួយ setup×candle): SL ឆ្លងកាត់ protected swing ធ្វើឱ្យ risk លើស cap / Structural risk លើស cap / FVG-OB H1/H4 នៅមុខ TP1 / គ្មាន TP ដែល R:R គ្រប់ / POI ខុសចំហៀង-ឆ្ងាយ-ចាស់។ រាប់តែក្នុង live scan (មិនរាប់ពេល replay/backtest)។ បង្ហាញក្នុង Auto Scanner ជាបន្ទាត់ថ្មី (display ប៉ុណ្ណោះ)។
2. **Live LIMIT guard**: ត្រឡប់ទៅពិនិត្យ **Entry** (BUY: entry < Ask, SELL: entry > Bid) ជំនួស "ទាំង zone" នៃ V73.3។ Price ដែលឈរក្នុង POI មិនបាន block ទៀតទេ ព្រោះ limit នៅ midpoint នៅតែ pending បាន; price ដែលហួស entry រួច នៅតែ block។ Logic ដាក់ក្នុង `limitOrderReason()` (មាន test)។
3. Tests: +3 (សរុប 51)។ `index.html` ប្តូរតែបន្ទាត់ display ១។

## V74 — Advanced Order Flow + ICT/SMC Engine (Auto Analysis Engine ប៉ុណ្ណោះ)
មូលដ្ឋាន: V73.5 (បានបន្ថែមរាប់ការបដិសេធស្ងាត់ + live LIMIT guard) + `index.html` ដើម V73.4 (UI **មិនប្តូរ**: Home/Auto/News/Tools/Lesson/Journal/Push/Render/API/Subscription ដដែល)។ មិនបន្ធូរ Risk Gate: Lot 0.01, risk < $15, RR ≥ 1.5, SL structural, TP liquidity ជិតបំផុត។
1. **Order Flow Engine v2** (`orderFlowEngine`) ក្នុងមួយ TF (H4/H1/M30/M15 + M5 optional): Buyer/Seller strength (0-100), Current Control, Order-Flow Shift, POI Hold/Failure, Displacement strength + follow-through, Acceptance/Rejection, Failed Auction/Breakout/Breakdown, Momentum Exhaustion, Liquidity Run + Reclaim, Internal/External structure flow, Protected High/Low។
   **Persistence**: Control ប្តូរទិសបានលុះត្រាតែ ២ candle close ជាប់ៗគ្នា (ឬ score gap ≥ 35) ដូច្នេះ signal មិនប្រែទិសញឹកញាប់។
   **Order flow សម្រេចទិសដៅ** (`flowDecision`): SUPPORTED / NEUTRAL / OPPOSED។ OPPOSED (control ផ្ទុយ + គ្មាន shift) = មិន executable (WATCH) — បិទបានដោយ `FLOW_GATE=false`។ ក៏ជាផ្នែកនៃពិន្ទុ (+8/−12) និង MTF agreement (H4 25% · H1 30% · M30 20% · M15 25%)។
2. **ICT/SMC detectors ថ្មី** (logic detect + validate ពិត ឆ្លងកាត់ buildCandidate/RR/risk cap ដូច family ដទៃ): **BPR_ENTRY**, **BREAKER_REVERSAL** (failed OB → polarity flip → retest), **UNICORN** (breaker ∩ displacement FVG), **MITIGATION_BLOCK** (failure swing → MSS → unmitigated block), **TURTLE_SOUP** (false break 20-bar + reclaim)។ មាន FVG/IFVG/OB/EQH-EQL/OTE/IDM/AMD/Judas/SMT/BOS-CHoCH-MSS ស្រាប់។
   **Adaptive trust**: Concept ថ្មីទាំង ៥ ត្រូវកំណត់ត្រឹម Grade B (≤ 69) រហូតដល់ forward test ក្នុង server ឱ្យលទ្ធផលជាក់ស្តែង (≥ 10 closed, avg R ≥ 0.2, win ≥ 40%) ទើបឡើង Grade A បាន។
3. **Adaptive Market Condition** (`classifyMarketCondition`): STRONG_UPTREND / STRONG_DOWNTREND / RANGE / REVERSAL_TRANSITION / BREAKOUT ជាមួយ focus (BUY/SELL: PRIMARY / AGAINST / SECONDARY / ADAPTIVE) និង family ដែលពេញចិត្ត — ជាទម្ងន់ពិន្ទុ (+4…−6) មិនមែនច្បាប់រឹង។
4. **Countertrend Engine**: `COUNTERTREND_MODE=AUTO` (default) — Counter-trend BUY/SELL ត្រូវតែឆ្លងកាត់ checklist ៦ ជំហាន (Sweep ពី Discount/Premium · CHoCH/MSS · Displacement · Fresh FVG/OB · Order flow buyer/seller control + shift · Structural SL/RR/M15+M30 confirmation) ទើប executable។ **`ALLOW_COUNTERTREND=false` ចាស់លែងបិទ counter-trend ដែលត្រូវបានផ្ទៀងផ្ទាត់ទៀតទេ**; បិទពិតប្រាកដ = `COUNTERTREND_MODE=OFF`។ ទិន្នន័យ checklist នៅ `counterTrendValidation` + `engine.orderFlow.counterTrendValidation`។
5. **Candidate Discovery**: BUY/SELL detector ដាច់ដោយឡែក; detector ទាំង 12 ដំណើរការ **ដាច់ពីគ្នា** (មួយ crash មិនបញ្ឈប់មួយទៀត → `DETECTOR_ERROR`); `detectionDiagnostics[].failures` ប្រាប់មូលហេតុ detector នីមួយៗ (ឧ. `NO_LIQUIDITY_SWEEP`, `NO_MSS_AFTER_DISPLACEMENT`, `BPR_ALREADY_MITIGATED`) ហើយចែកជា **DETECTION_FAILURE** (រកមិនឃើញ) និង **RISK_BLOCK** (ឃើញតែត្រូវ reject ដោយ risk/RR); `blockerStats.detectionFailures` សរុប 24 ម៉ោង។ **Setup ជិតពេញលក្ខខណ្ឌ** (sweep ហើយ រង់ចាំ displacement / MSS / fresh POI) បង្ហាញក្នុង `engine.setupProgress` ជាមួយ Trigger + Invalidation (WATCH_BUY/WATCH_SELL)។ P/D: **adaptive** — hard gate ដដែល លើកលែង continuation/breakout ក្នុង trend បញ្ជាក់ដែល order flow គាំទ្រ (`PD_ADAPTIVE=false` = hard ជានិច្ច)។
6. **Execution Intelligence** (`executionState`): `BUY_LIMIT_READY` · `SELL_LIMIT_READY` · `BUY_MARKET` · `SELL_MARKET` (តម្លៃកំពុងក្នុង zone + M5 confirmation + RR/risk នៅ market គ្រប់គ្រាន់) · `WATCH_BUY` · `WATCH_SELL` · `NO_SETUP`។ WATCH មាន `trigger`, `invalidation`, `whyNotReady`; M5 refinement (`m5Refinement`: M5 FVG ក្នុង zone + confirmation) ជា **ព័ត៌មានបន្ថែម** មិនប្តូរ Entry/SL/TP។ Push Notification ដដែល (ឆ្លងតែ field ថ្មីក្នុង API)។
7. **Diagnostics** (`/api/signals` → `engine.orderFlow`, `engine.marketCondition`, `engine.setupProgress`, `engine.execution`, `engine.detectionDiagnostics`; `/api/background-scan` → `flowDiagnostics`, `flowEngine`): BUY/SELL Flow Score, Current Control, Last Structure Shift, Last POI Hold/Failure, Liquidity Swept, Displacement Strength, MTF Agreement, Candidate Rejection (post-POI + detection), Countertrend Validation, News/Risk/RR blockers។
8. M5 ត្រូវទាញ (best-effort, ខាងក្នុងប៉ុណ្ណោះ; `/api/oanda-candles` នៅ M15/M30/H1/H4) ហើយ scan ទាញតម្លៃ live ម្តងក្នុងមួយ scan សម្រាប់ execution state។
9. Tests: 65 (ថែម flow engine, persistence, flowDecision, detector ទាំង ៥ + negative cases, discovery/failure categories, countertrend checklist, market condition/trust cap, execution state, full-scan integration ជាមួយ OANDA stub)។

**ព្រមាន/មិនទាន់ធ្វើ**: Order flow persistence ស្ថិតក្នុង memory (reset ពេល server restart/sleep; បន្ទាប់ពី restart វាចាប់ផ្តើមពី reading ថ្មី); ទម្ងន់ពិន្ទុ/ចំណុចកាត់ទាំងអស់ជា heuristic — មិនទាន់ backtest ដោយទិន្នន័យ OANDA ពិត (ត្រូវ forward test ជាមុនសិន); MARKET state ជា state/ព័ត៌មានបន្ថែម — Push/forward tracking នៅប្រើ LIMIT entry ដដែល; Gemini screenshot path (index.html) មិនប៉ះ។

## V74.1 — Turtle Soup selectivity (រកឃើញដោយ fuzz test)
- Fuzz 60 scan លើទិន្នន័យចៃដន្យ: V74 ដំបូង Turtle Soup ផលិត 8 ក្នុង 10 signal ត្រៀមរួច → លុងពេក។ ឥឡូវតម្រូវ: range 20-bar ≥ 2.5 ATR, pool អាយុ ≥ 8 bar, raid ហួស level ≥ 0.2 ATR, reclaim candle ជាទិសដៅ បិទក្នុង 40% ក្រៅ ហើយហួស level ≥ 0.25 ATR។ កូដបរាជ័យថ្មី: `RANGE_TOO_NARROW`, `POOL_TOO_YOUNG`, `PIERCE_TOO_SHALLOW`, `RECLAIM_NOT_DECISIVE`, `RECLAIM_TOO_WEAK`។
- Fuzz ក្រោយកែ: 60 scan, 0 error, 0 DETECTOR_ERROR; Turtle Soup លែងលិចលើទិន្នន័យចៃដន្យ។ Tests: 66។

## V74.2 — មិនឱ្យ block signal ដោយងងឹតងងុល (News UNKNOWN / Data stale)
ពីអេក្រង់ app: banner "OANDA មិនឆ្លើយ — ប្រើ Data ចាស់" + "News calendar UNKNOWN / stale" បិទ signal ទាំងអស់។ កែតែ `server.js` + tests (UI មិនប៉ះ; banner ដដែលតែបង្ហាញត្រឹមត្រូវជាង)។ **Risk Gate / RR / Counter-trend checklist មិនបន្ធូរ**។
1. **News UNKNOWN លែង block ទាំងអស់**: `newsRiskForScan` — BLACKOUT ពិតនៅតែ block; បើ calendar មិនអាចផ្ទៀងផ្ទាត់ (feed error / ទើប start / ចាស់) → **ជំនួសដោយការការពារ window ធម្មតារបស់ US data** (08:20–08:50 ET, 09:55–10:15 ET, ថ្ងៃពុធ 13:55–14:45 ET (FOMC)) ហើយក្រៅ window = **trade បាន** ដោយដក 6 ពិន្ទុ + ចំណាំ "ត្រួតពិនិត្យ news ដោយដៃ"។ ហេតុផលពិតបង្ហាញ (`feed error: …` / `last refresh N min ago`) ក្នុង reason និង `/api/calendar` (`why`, `scanStatus`)។
2. **Calendar ចាស់ប៉ុន្តែធ្លាប់ validated**: បញ្ជី event ប្រចាំសប្តាហ៍នៅប្រើរកឃើញ BLACKOUT បាន 7 ថ្ងៃ (មុននេះបោះចោលពេលលើស 90 នាទី)។
3. **Data stale**: រាប់តែ M15/M30/H1 (H4 ចាស់មិន block); **មិនរាប់ពេលទីផ្សារបិទ ឬ rollover** (candle ចាស់ជារឿងធម្មតា) ដូច្នេះ banner "OANDA មិនឆ្លើយ" លែងឡើងខុសថ្ងៃ Sat/Sun/holiday។ ពេលទីផ្សារបិទ idea ក្លាយជា WATCH ("Weekend — market closed — executable entry paused") ហើយមិនរាប់ក្នុង "Idea ល្អត្រូវ Block"។ `engine`/state ថ្មី: `marketClosed`, `staleFramesAll`, `staleIgnored`។
4. **Counter-trend ជំហាន 6** ប្រាប់ច្បាស់: `worst-case R:R 1.20 < 1.5`, `risk $16.50 is not below $15`, `M15 and M30 do not both confirm`។
5. Tests: 69 (ថែម 3)។


## V74.4 — MTF Order Flow + Screenshot Direction Policy (2026-12-28)

### ការកែបន្ថែមលើ V74.3
- `flowDecision()` ឥឡូវពិនិត្យ Execution TF និង Confirmation TF ជាមួយគ្នា។ Execution TF មិនអាចបង្ខំ `SUPPORTED` នៅពេល Confirmation TF មាន opposing control កម្រិត MODERATE/STRONG ដោយគ្មាន confirmed shift បានទេ។
- ការប្រែទិស Counter-flow ត្រូវការភស្តុតាង shift ដែលមិនត្រូវបានបដិសេធដោយ Confirmation TF; បើមិនទាន់ស្របគ្នា វាត្រូវបានបង្ហាញជា `NEUTRAL` ដើម្បីរង់ចាំ មិនមែនបង្កើត Signal ឆាប់ពេក។
- `config.js`: `HTF_FILTER=false` ជាលំនាំដើម ដើម្បីឱ្យ Screenshot Chart ក្នុង STRICT mode ក៏វាយតម្លៃ BUY និង SELL ដាច់ដោយឡែក; HTF នៅតែជាបរិបទ/Confluence មិនមែនជាទិសបង្ខំ។
- បន្ថែម regression tests សម្រាប់ Execution/Confirmation TF ដែលប្រឆាំងគ្នា និងការបញ្ជាក់ shift ពី TF ទាំងពីរ។

### មិនបានប្តូរ
- Lot 0.01, MAX risk, MIN RR, structural SL, news blackout, spread/live quote checks និងការការពារ no-chase។
- UI, navigation, Home, News, Tools, Journal, Push, API/Render contract និងមុខងារផ្សេងៗ។

### កម្រិតតេស្ត
- Engine test suite ត្រូវរត់ឡើងវិញក្រោយការកែ។ Full server smoke/integration tests ត្រូវការបរិស្ថានដែលអាចដំឡើង `web-push` dependency និងចាប់ផ្ដើម server បាន។

## V74.5 — Dependency Packaging / Integration-Test Preparation

- Removed the empty `node_modules/` directory that had been accidentally included in the V74.4 ZIP. Dependencies must be installed from the committed `package-lock.json`; do not package `node_modules`.
- Kept `package.json`, `package-lock.json`, `server.js`, strategy logic, `config.js`, `render.yaml`, and frontend files unchanged from V74.4.
- Render build command remains `npm install`; start command remains `npm start`.
- Local verification: `node --check server.js` PASS; `node --test tests/engine.test.js` PASS (58/58).
- Full integration verification is still pending because this environment could not complete `npm ci` from the npm registry. Smoke and OANDA server-start tests therefore were not marked as passed.

## V74.6 — Shared Strategy Diagnostics + Screenshot Chart Alignment (2026-12-28)

### Auto Signal
- Countertrend keeps the existing six top-level validation steps and the same hard execution gates. Step 6 now exposes four separate sub-checks: structural SL side/consistency, worst-case full-zone R:R, hard risk cap, and M15+M30 confirmation.
- Structural SL diagnostics verify that the stop is on the correct side of entry and that the reported risk matches the Entry-to-SL distance within a small rounding tolerance. This is diagnostic validation only; it does not move or tighten stops.
- Candidate records now distinguish `setupScore` (heuristic evidence score, not win probability) from `entryReadiness` (`READY`, `WAITING_CONFIRMATION`, or `RISK_OR_EXECUTION_BLOCKED`). These fields are retained in candidate pools and alert history.
- Countertrend summaries retain the detailed sub-checks for inspection. UI candidate cards label Setup Grade/Score separately from Entry Readiness and show the individual countertrend execution checks.
- M15 and M30 confirmation remains required for executable countertrend entries. A single-TF shift cannot override a materially opposing lower confirmation timeframe.

### Screenshot Chart
- Added a final authoritative shared-strategy section to the screenshot-analysis prompt: BUY/SELL evaluated independently; H4/H1 context; M30/M15 confirmation/execution; M5 optional refinement only.
- Clarified that countertrend requires sweep/reclaim, candle-close MSS/CHoCH, displacement, fresh opposing POI, supported order flow, both M15 and M30 confirmation, valid structural SL, worst-case R:R >= 1:1.5, and gross risk < $15 at fixed 0.01 lot.
- Clarified that optional ICT confluences (OTE, AMD, IDM, SMT, killzone) are not universal hard gates, while structural/risk/execution checks remain hard gates.
- Requires a single consistent Entry/SL/TP calculation across report and validator; contradictory executable levels must be downgraded to WATCH/NO_SETUP with the exact failed sub-check.

### Unchanged
- Fixed lot 0.01, gross risk strictly below $15, minimum R:R 1:1.5, structural invalidation SL, no-chase, spread/quote checks, news blackout, and countertrend confirmation rules.
- No changes to OANDA credentials, Render environment values, API routes, push keys, News, Tools, Journal, Home layout, or navigation. UI change is limited to Auto Signal candidate diagnostics.

### Verification
- `node --check server.js`: PASS.
- Inline JavaScript syntax in `index.html`: 11/11 script blocks PASS.
- `node --test tests/engine.test.js`: 58/58 PASS, including added structural-SL side and risk-consistency assertions.
- `npm test`: 58 engine tests PASS; 11 server smoke/OANDA retry tests cannot start the server in this local environment because `web-push` is not installed. This is not reported as an integration pass. Render's previously shared `/health` response was healthy for V74.5, but V74.6 has not yet been deployed or live-tested.


## V74.7 — Full Audit Fix (2026-12-28)

- Countertrend Liquidity Sweep មិនអាច PASS ដោយសារ Strategy Family ឈ្មោះតែប៉ុណ្ណោះទេ; ត្រូវមាន Sweep timestamp ឬ directional liquidity-run evidence។
- Tick Volume មិនអាចជំនួស Directional Displacement បានទេ។
- Structural SL ត្រូវមាន Protected Swing / Sweep Extreme និង Risk ត្រូវស៊ីគ្នានឹង Entry-to-SL distance។
- Screenshot Chart: HTF-opposed / Countertrend ត្រូវឆ្លង Independent OANDA M15+M30 evidence; ICT checklist សម្រាប់ Sweep, Displacement, MSS, POI Retest និង FVG/OB ត្រូវ CONFIRMED។
- រក្សា Lot, Risk Cap, Minimum RR និង UI ផ្សេងៗដដែល។ Full Integration ត្រូវផ្ទៀងផ្ទាត់លើ Render។

### Verification
- `node --check server.js`: PASS.
- `node --test tests/engine.test.js`: 58/58 PASS after updating countertrend fixtures to include explicit protected-swing evidence.
- Frontend inline JavaScript: 11/11 syntax checks PASS.
- `npm ci`: timed out in this build environment; full API/Push smoke integration remains unverified and must be checked on Render.


## V74.8 — Adaptive Signal & News Notification Preferences

- News calendar is advisory-only: high-impact events and unverified-calendar windows no longer enter the Auto Signal hard-blocker list. News remains visible as context for manual user judgment.
- News push notifications are disabled in the backend; trading signal and SL/TP notification paths are unchanged.
- Adaptive mode no longer hard-blocks solely for opposing order-flow verdict or being outside a killzone by default; those remain context/evidence. Explicit environment overrides can enable these gates.
- Countertrend MTF confirmation accepts a confirmed shift on M15 OR M30 rather than requiring both frames to agree; the other frame remains visible as context.
- Countertrend confluence is adaptive: at least 3 of 5 evidence checks, plus sweep-or-MSS core evidence, while structural invalidation SL, worst-case RR, risk cap and execution confirmation remain mandatory.
- Risk limits remain unchanged: 0.01 lot, risk below $15, minimum RR 1:1.5.
- No claim of live deployment or production push verification.

## V74.12 — Counter-trend ត្រូវអាច executable ពិតប្រាកដ (កែ bug ២ នៅ V74.11)
មូលដ្ឋាន: ZIP `xauusd_v74_11_evidence_based_mtf_fix` (changelog ក្នុង ZIP នោះឈប់នៅ V74.8; V74.9–V74.11 គ្មានកំណត់ត្រា)។ ការបន្ធូរបន្ថយរបស់ V74.3–V74.8 (P/D, FLOW_GATE, killzone, News advisory-only, M15 OR M30, confluence 3/5) **រក្សាទុកដដែល** — មិនប៉ះ Lot 0.01 / risk < $15 / RR ≥ 1.5។
1. **Bug (Auto)**: validator ជំហាន Structural SL តម្រូវ `sweepExtreme`/`invalidationPrice`/`protectedSwing` ប៉ុន្តែ **គ្មាន detector ណាបញ្ចូល field ទាំងនេះទេ** → ជានិច្ចកាល "Protected swing / sweep extreme is missing" → Counter-trend ទាំងអស់ជា WATCH រហូត ទោះភស្តុតាង/RR/risk ល្អក៏ដោយ។ Test របស់ V74.11 ជាប់ព្រោះ fixture បញ្ចូល `protectedSwing` ដោយដៃ។ កែ: `buildCandidate` បញ្ចូល `invalidationPrice` (គែមឆ្ងាយនៃ POI) + `protectedSwing` (បើ SL ត្រូវពង្រីក); detector Reversal/Range/Counter-trend/Turtle Soup បញ្ចូល `sweepExtreme` ពិត។
2. **Bug (Screenshot)**: regex `/^CONFIRMED\\b/i` ក្នុង `index.html` មាន backslash ពីរ → មិនដែល match "CONFIRMED" → Screenshot counter-trend ត្រូវ fail ជានិច្ច (“ICT Checklist មិនទាន់ Confirm”)។ កែជា `/^CONFIRMED\b/i`។ UI ប្តូរតែ ១ តួអក្សរនេះ។
3. Tests +3 (72): ប្រើ candidate ពិតពី detector ៤ (Turtle/BPR/Unicorn/Mitigation), តេស្ត regex ពិតក្នុង index.html, តេស្តថា SL ក្នុង invalidation នៅតែត្រូវបដិសេធ។ **3 test នេះ fail លើ V74.11 ហើយជាប់លើ V74.12**។ Fuzz 60 scan: 0 error។

## V74.13 — "TP without entry": សារ cancel ត្រឹមត្រូវ + Late-entry rule + វិនិច្ឆ័យ fill (មូលដ្ឋាន V74.12)
ពី notification: "Price reached TP1 without filling … Cancel the unfilled LIMIT" ញឹកញាប់។ ការស៊ើបអង្កេតកូដរកឃើញ ៣ ហេតុផល។ Risk Gate / RR / news / Lot មិនប៉ះ។ `index.html` មិនប៉ះ។
1. **សារ cancel មិនពិត**: tracker ប្រកាស `MISSED` ពេល price រត់ 60% (`MISSED_PROGRESS`) ឆ្ពោះទៅ TP1 ដោយមិន fill — មិនចាំបាច់ដល់ TP1 — ប៉ុន្តែ push និយាយថា "Price reached TP1" ជានិច្ច។ ឥឡូវ `forwardCancelBody()` ប្រាប់ត្រង់: "reached TP1" ឬ "travelled 60% toward TP1 (TP1 not reached yet)" + តើ price ធ្លាប់ចូល zone ឬអត់ (`zoneTouched`)។
2. **Signal ចេញយឺត (late entry)**: candidate ត្រូវបានចេញពេល price នៅក្នុង 1.25–1.75 ATR ពី entry ដោយមិនពិនិត្យថា price រត់ឆ្ពោះទៅ TP1 ប៉ុន្មានរួចហើយ → អាច "ចេញ" នៅពេល 45–55% ទៅហើយ ហើយតិចតួចទៀតត្រូវបាន MISSED។ ឥឡូវ `entryProgress` > `MAX_ENTRY_PROGRESS` (default 0.35; 1 = បិទ) → blocker "Entry already late" (WATCH, មិនមែន LIMIT, មិន push)។ ថ្មី: field `entryProgress` លើ candidate។
3. **Fill rate មើលឃើញ**: `/api/signals` → `fill.overall / byFamily / byKind` (fillRate, missed, expired, win%, avgR)។ `byKind.WATCH` បង្ហាញថា idea ដែល block (RR…) បើយកទៅ trade ពិតនឹងទទួលលទ្ធផលអ្វី។
4. Forward tracker: កត់ `zoneTouched` (price ចូល zone តែមិនដល់ LIMIT = near-edge limit នឹង fill)។
5. Tests: 76 (ថែម 4)។ UI/API route ទាំង 14 ត្រួតពិនិត្យ: ទាំងអស់មានក្នុង server; service-worker assets, manifest, id ស្ទួន: ល្អ។
