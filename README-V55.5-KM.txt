V55.5 — កែ 3 ចំណុចលើ V55.4.1 (មិនប៉ះអ្វីផ្សេង)

មូលដ្ឋាន៖ xauusd_v55_4_1_khmer_text_preserve_fix_1.zip។ ឯកសារផ្សេង (config.js, lessons.html, service-worker.js, strategy, OANDA veto តូច, Language Lock) រក្សាដូចដើម។

1) រង់ចាំ OANDA candles មុនពិនិត្យ
- បន្ទាប់ពី Gemini ឆ្លើយ App រង់ចាំ candles ដល់ 4 វិនាទី មុនដំណើរការ validator។ ពីមុន candles ទាញស្របគ្នា ហើយ validator អាចរត់មុនវាមកដល់ ធ្វើឱ្យ veto មិនដំណើរការស្ងាត់ៗ។ បើ candles មិនមកក្នុង 4 វិនាទី App បន្តដូចដើម (ទិន្នន័យ UNVERIFIED មិន veto)។

2) Cache TTL 20 នាទី + ផ្ទៀងផ្ទាត់ម្តងទៀត
- រូបភាពដូចគ្នាប្រើលទ្ធផលចាស់បានតែពេលវាថ្មីជាង 20 នាទី (window.CACHE_MAX_AGE_MIN ជាជម្រើស លំនាំដើម 20) ហើយនៅអនុវត្តបានជាមួយ Bid/Ask បច្ចុប្បន្ន៖ Limit នៅខាងត្រូវ, តម្លៃមិនទាន់បំបែក SL, មិនទាន់ដល់ TP, Market នៅក្នុង $0.50 ពី quote។
- បើចាស់ ឬលែងអនុវត្តបាន៖ មាន API Key → វិភាគថ្មី (ប្រៀបធៀបជាមួយលទ្ធផលចាស់); គ្មាន Key → បង្ហាញលទ្ធផលចាស់ជាមួយការព្រមាន "កុំប្រើជា Signal"។
- Trade ដែលកំពុង WAITING/ACTIVE សម្រាប់ Signal ដដែល បើកឡើងវិញដូចដើមជានិច្ច (មិនត្រូវ re-run ជំនួស)។
- បើគ្មាន live Bid/Ask ការពិនិត្យតម្លៃរំលង (ពិនិត្យតែអាយុ)។

3) Rate limit (server.js)
- ទូទៅ 120 → 300 ក្នុងមួយនាទី/IP; candle endpoints 30 → 60។

ការតេស្ត៖ syntax (5 inline script, server.js, config.js, service-worker.js); តេស្តតក្កវិជ្ជា cache staleness ជាមួយ 8 ករណី។ មិនទាន់តេស្តជាមួយ Gemini/OANDA/Render ពិត ហើយមិនមែន backtest ទេ។ ត្រូវ deploy server.js ទៅ Render សម្រាប់ចំណុចទី 3។
