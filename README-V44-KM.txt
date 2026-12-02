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
