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
