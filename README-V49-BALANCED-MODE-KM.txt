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
