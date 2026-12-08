V55.6 — Anti-Flip ដំណើរការពិតប្រាកដ + បញ្ចូល V55.5 + លុប "$10–$13"

មូលដ្ឋាន៖ xauusd_v55_4_1_strict_execution_rules_only.zip (ច្បាប់ទាំង 5 ក្នុង prompt រក្សាដូចដើម)។ ឯកសារផ្សេង (config.js, lessons.html, service-worker.js, strategy, OANDA veto) មិនប្តូរ។

1) Anti-Flip (ច្បាប់ទី 4)
- បញ្ហា៖ ច្បាប់ទី 4 ជាអត្ថបទក្នុង prompt ប៉ុន្តែ AI មិនដឹងថា scan មុនបាននិយាយអ្វី (ព័ត៌មានមុនត្រូវបានផ្ញើតែពេល Trade WAITING/ACTIVE)។
- ដំណោះស្រាយ៖
  a) App រក្សា "scan ចុងក្រោយ" (ទិស, Entry/SL/TP, approved ឬ NO SETUP, ម៉ោង, តម្លៃ) ក្នុង localStorage key xauusd_last_scan_v1 ដាច់ដោយឡែក ដូច្នេះ Reset/Clear មិនលុបវា។ ប្រើបានរហូតដល់ 90 នាទី (window.ANTI_FLIP_MINUTES ជាជម្រើស) ឬរហូតតម្លៃបិទទម្លុះ SL ចាស់។
  b) Scan ថ្មីរាល់ដងទទួលបរិបទ "PREVIOUS SCAN" ក្នុង prompt (រក្សាទិស/POI/កម្រិតដដែលលើកលែងតែមាន CHoCH/MSS ឬ POI ធំថ្មី; បើប្តូរ AI ត្រូវចាប់ផ្តើមដោយ "CHANGE:" ហើយប្រាប់អ្វីដែលប្តូរ)។ ពេលមាន Trade ដែលកំពុង WAITING/ACTIVE បរិបទ Trade នោះនៅអាទិភាពដដែល។
  c) ការពារក្នុងកូដ៖ បើទិសថ្មីផ្ទុយពី scan មុន ត្រូវតែមាន OANDA M15/M30 sequence ពេញលេញ (Sweep→Displacement→MSS→FVG/OB) ក្នុងទិសថ្មី ដែលកើតក្រោយពេលទិសមុនចាប់ផ្តើម។ បើអត់ → NO SETUP "Anti-Flip" ហើយ scan នោះមិនសរសេរជាន់ memory។ បើ OANDA candles មិនត្រៀម → អនុញ្ញាតជាមួយការព្រមាន។
  d) បើ model ចម្បងមិនទំនេរ ហើយប្រើ model ជំនួស App បង្ហាញការព្រមាន (analysis_meta.fallbackModel)។
- ដែនកំណត់៖ memory ស្ថិតក្នុង browser នីមួយៗ (PC និងទូរស័ព្ទមិនចែករំលែក); បើទីផ្សារប្តូរពិតតាមរយៈ CHoCH ដែល OANDA មិនចាប់ (ហួស 12 bars ឬ candles មិនគ្រប់) អាចត្រូវរារាំងខុស — បន្ទាប់ពី 90 នាទី ឬពេលតម្លៃបំបែក SL ចាស់ memory ផុតកំណត់។

2) ច្បាប់ទី 3៖ លុបប្រយោគ "Preferred natural risk range is $10.00–$13.00" ដែលមិនមានក្នុងអត្ថបទរបស់អ្នក។ ច្បាប់ < $15.00 និងកូដ (>= $15 → NO SETUP) រក្សាដដែល។

3) បញ្ចូលការកែ V55.5 (zip នេះមិនមាន)៖
- រង់ចាំ OANDA candles ដល់ 4 វិនាទី មុន validator។
- Cache TTL 20 នាទី + ផ្ទៀងផ្ទាត់ម្តងទៀតជាមួយ Bid/Ask (Trade WAITING/ACTIVE ដដែលបើកដូចដើម)។
- server.js: Rate limit 120 → 300/នាទី; candle 30 → 60។

ការតេស្ត៖ syntax គ្រប់ inline script/server/config/service-worker; unit test តក្កវិជ្ជា Anti-Flip (save/restore, dirSince, flip decision 7 ករណី, blocked flip មិនសរសេរជាន់, TTL, invalidation, direction NONE) និង cache staleness 8 ករណី។ មិនទាន់តេស្តជាមួយ Gemini/OANDA/Render ពិត ហើយមិនទាន់ដឹងថាការ scan ស្ថិរភាពប៉ុណ្ណាក្នុងការពិត។ ត្រូវ deploy server.js ទៅ Render សម្រាប់ rate limit។
