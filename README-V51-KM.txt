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
