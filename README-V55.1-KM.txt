V55.1 — Khmer Language Lock + Faster Analysis

ការកែសំខាន់ៗ៖
1. បន្ថែម Language Lock ឱ្យ Gemini សរសេរអត្ថបទដែលអ្នកប្រើអានជាភាសាខ្មែរ។ អនុញ្ញាត English សម្រាប់ពាក្យបច្ចេកទេស ICT/SMC និងស្លាក Signal ប៉ុណ្ណោះ។
2. បើលទ្ធផលមានអក្សរថៃ App សាកសួរ Gemini ម្តងទៀតឱ្យកែភាសា ដោយណែនាំមិនឱ្យប្តូរ Direction, Entry, SL, TP ឬភស្តុតាង។ បើនៅសល់អក្សរថៃ App ជំនួសអត្ថបទនោះដោយសារខ្មែរព្រមាន មិនបង្ហាញអក្សរថៃ។
3. បន្ថយ Gemini request timeout ពី 20s មក 16s ក្នុងមួយ Model និងបិទ Retry ដដែលៗលើ Model នីមួយៗ។ ប្រសិនបើ Model ដំបូងបរាជ័យ វាសាក Model fallback ម្តង។
4. បន្ថយ maxOutputTokens ពី 4096 មក 3072 ដើម្បីកាត់បន្ថយពេលបង្កើត Learning Report។
5. ចាប់ផ្តើមទាញយក OANDA candles ស្របពេល Gemini កំពុងវិភាគ។ មិនរង់ចាំ OANDA 18s ក្រោយ Gemini ទៀតទេ។ Evidence panel នឹង Update ពេលទិន្នន័យមកដល់។
6. OANDA candle freshness និង candle-distance/ATR comparison ជា Warning/Informational ប៉ុណ្ណោះ មិនអាចបដិសេធ ឬប្តូរ AI Signal។
7. រក្សា Live Bid/Ask execution checks សម្រាប់ LIMIT/MARKET ដើម្បីមិនឱ្យបង្ហាញ Pending Limit ខុសខាង ឬ Market Entry ដែលឆ្ងាយពី quote។ ការត្រួតពិនិត្យនេះជាការផ្ទៀងផ្ទាត់តម្លៃអនុវត្ត មិនមែន OANDA candle evidence។
8. ប្តូរ Cache Version ដើម្បីកុំឱ្យ App យកលទ្ធផលចាស់ដែលអាចមានអក្សរថៃមកបង្ហាញឡើងវិញ។

រក្សាទុក៖
- Strategy ICT/SMC ទាំងអស់ក្នុង V55, Trend-following, Entry, SL/TP, Risk 0.01 lot / $15, Watch Alert, Scanner, Journal, Lessons, UI និង Backend។
- មិនបានប្តូរ Structural SL ឬកំណត់ TP ថ្មីដោយស្វ័យប្រវត្តិ។

ការតេស្ត៖
- JavaScript syntax check (inline frontend scripts): PASS
- Backend Node.js syntax check: PASS
- ZIP integrity check: PASS
- មិនទាន់ Live-test Gemini API, OANDA feed, browser notifications ឬ Deploy production។
- Timeout 16s ជាការកំណត់របស់ request នីមួយៗ មិនមែនការធានាថាវិភាគចប់ក្នុង 16s ទេ។ Fallback ឬ language repair អាចបន្ថែមពេលបាន។
