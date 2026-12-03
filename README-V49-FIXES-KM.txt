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
