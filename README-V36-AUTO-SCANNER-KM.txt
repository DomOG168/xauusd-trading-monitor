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
