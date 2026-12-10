XAUUSD ICT + SMC ANALYZER — V56.6
==================================

អ្វីដែលបានកែពី V56.5
---------------------
1. Market Regime: សម្គាល់ TRENDING_UP, TRENDING_DOWN, RANGE និង TRANSITION។
2. Liquidity Map: រក Equal Highs / Equal Lows និងបង្ហាញជាភស្តុតាងក្នុង Scanner។ Pool ដែលនៅជិត Entry (មិនលើស 1.5 ATR) បន្ថែម 5 ពិន្ទុក្នុង Quality Rank ប៉ុណ្ណោះ; វាមិនមែនជាលក្ខខណ្ឌបង្ខំឱ្យបង្កើត Signal ទេ។
3. POI Freshness: POI អាយុមិនលើស 18 candles និង Entry gap មិនលើស 1.25 ATR។
4. Risk: រក្សា risk តិចជាង $15 និង RR យ៉ាងតិច 1:1.5 តាម logic ដែលមានស្រាប់។
5. Anti-Flip Server: ពេលប្ដូរទិស BUY ទៅ SELL ឬ SELL ទៅ BUY ត្រូវមាន validated=true និង candleTime ខុសគ្នា 2 candles ជាប់គ្នា។ មុនពេលគ្រប់លក្ខខណ្ឌ Server រក្សា signal ចាស់ ហើយឆ្លើយ reversalPending=true។ ការប្ដូរទិសដែលគ្មាន candleTime មិនត្រូវបានអនុម័តទេ។
6. Historical Backtest: បន្ថែម GET /api/oanda-backtest?granularity=M15&count=300 (អាច M15, M30, H1, H4; count 120–600)។ ប្រើ completed OANDA candles និងបង្ហាញ WIN/LOSS/UNFILLED/UNRESOLVED, win rate លើ trade ដែលបានបិទ, net R និង profit factor។

របៀបសាកល្បង Backtest
---------------------
បន្ទាប់ពី Deploy Render រួច បើក URL របស់ Backend ដូចខាងក្រោម៖
/api/oanda-backtest?granularity=M15&count=300

សាក M30, H1 និង H4 ដាច់ដោយឡែក។ ត្រូវមាន OANDA_TOKEN និង ALLOWED_ORIGIN ត្រឹមត្រូវ។ Endpoint នេះប្រើ OANDA completed candles ដែល Backend ទាញយក មិនប្រើ Screenshot AI។

ការប្រុងប្រយ័ត្នអំពី Backtest
-----------------------------
- Backtest គឺជា walk-forward simulation លើ candles ចុងក្រោយ មិនមែនជាភស្តុតាងថា trade អនាគតនឹងឈ្នះទេ។
- បើ SL និង TP ត្រូវបានប៉ះក្នុង candle តែមួយ គណនាជា SL មុន (conservative)។
- UNRESOLVED មិនត្រូវបានរាប់ក្នុង win rate ឬ net R។
- មិនទាន់រាប់ Spread, Commission, Slippage, Partial Fill ឬ latency ទេ។
- ចំនួន signal តិច ឬទិន្នន័យ timeframe មួយ មិនគ្រប់គ្រាន់សម្រាប់សន្និដ្ឋាន win rate ទូទៅទេ។
- Quality Score ជា heuristic ranking មិនមែនជា probability ឬ win rate។

Deploy
------
1. Upload files ទាំងអស់ក្នុង ZIP ទៅ GitHub/Render តាមរចនាសម្ព័ន្ធ project ដើម។
2. កុំប្ដូរ ឬបង្ហាញ OANDA_TOKEN, OANDA_ACCOUNT_ID, Redis credentials និង VAPID keys ជាសាធារណៈ។ រក្សា Environment Variables ដែលមានស្រាប់ក្នុង Render។
3. ពិនិត្យ Render Logs ថា Server start ដោយគ្មាន error និង Scanner កំពុងដំណើរការ។
4. សាក /api/oanda-backtest មុនប្រើ Signal ជាមួយគណនីពិត។

ចំណុចដែលមិនអាចអះអាងថាបានផ្ទៀងផ្ទាត់
----------------------------------
- មិនមានការធានា Win Rate ឬប្រាក់ចំណេញ។
- មិនទាន់បាន Live test លើ Render/OANDA របស់អ្នកពីទីនេះទេ។
- Backtest មិនរាប់ spread/commission/slippage ហើយត្រូវការការសាកល្បងបន្ថែមលើទិន្នន័យច្រើន និង demo account។

រក្សា UI, Lessons, OANDA proxy, Push notifications, Active Trade Monitor និងឯកសារ deployment ដើម។
