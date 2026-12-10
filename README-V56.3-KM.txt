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
