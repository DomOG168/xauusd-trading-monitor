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
