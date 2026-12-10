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
