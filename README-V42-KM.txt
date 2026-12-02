V42 - Signal មិនត្រូវបង្ហាញ NO SETUP ដោយសារ SL % cap
1) លុប cap 0.30% (MAX_SL_PCT)។ ជំនួសដោយ MAX_SL_USD = 15 ក្នុង config.js (Lot 0.01 => $15 = 15 points)។
2) SL ខាត <= $15 => បង្ហាញ Trade Execution (BUY/SELL LIMIT ឬ MARKET) ធម្មតា។
3) SL ខាត > $15 => Badge ជា NO SETUP ប៉ុន្តែនៅតែបង្ហាញ Trade Execution (Entry/SL/TP1/TP2/R:R) សម្រាប់ចាំពិចារណា។ មិនបង្រួម SL ដោយបង្ខំ។
4) SL < 0.8xATR(M15) និង TP1 > 3xATR(H1) ក្លាយជាការព្រមាន (មិនបិទ Setup)។ SL/TP ត្រូវតាម SMC + ICT។
5) កែ Prompt AI និង Rules modal ឱ្យស្របគ្នា (R:R អប្បបរមា 1:1.5)។
ដាក់ឱ្យប្រើ: ជំនួស index.html និង config.js។ មិនបាន run ជាមួយ OANDA/Gemini ពិត។
