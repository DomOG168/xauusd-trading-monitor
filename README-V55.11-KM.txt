V55.11 — Active Flow / Fresh POI / Risk Consistency Fix

កែពី V55.10 ដោយរក្សា UI និងមុខងារចាស់។

ការកែ៖
1) POI Freshness = UNKNOWN មិនអាចអនុម័ត BUY LIMIT / SELL LIMIT ទេ។ ត្រូវមានប្រវត្តិ Chart ដែលបញ្ជាក់ FRESH_UNMITIGATED ជាមុន។
2) POI MITIGATED / INVALIDATED ត្រូវបានបដិសេធ។ PARTIALLY_MITIGATED ឬ UNKNOWN សម្រាប់ MARKET ត្រូវការការបញ្ជាក់ Retest + Entry Trigger + MSS + Displacement ទាំងអស់។
3) Flow Lock ខាង Client ត្រូវការលំដាប់ post-lock ដែល complete, មាន displacement + MSS និង FVG/OB ថ្មី ឬ Candle Close M15/M30 ហួស Invalidation។ ធ្វើឱ្យលក្ខខណ្ឌស្របគ្នាជាមួយ Server។
4) Server បដិសេធ POI freshness enum មិនត្រឹមត្រូវ និង LIMIT ដែលមិនមែន FRESH_UNMITIGATED។ Server នៅតែទទួល MARKET UNKNOWN/PARTIAL តាមការផ្ទៀងផ្ទាត់ Client ដាច់ដោយឡែក។
5) អនុញ្ញាត SCALP តែនៅពេល 15m/30m Active Flow និង Trigger ច្បាស់។ SWING នៅតែជាចំណូលចិត្ត។ ដកការណែនាំចាស់ “Do not scalp” ដែលផ្ទុយនឹង Trade Style SCALP។
6) កែ Prompt ដែលផ្ទុយគ្នាអំពី Risk >= $15៖ ត្រូវជា WATCH_PENDING / NO_SETUP ហើយមិនបង្ហាញលេខដែលត្រូវបដិសេធជាផែនការ Entry អាចអនុវត្តបាន។ កូដ Validation ដើមនៅតែប្រើ Strict < $15.00។

ឯកសារដែលបានកែ៖ index.html និង server.js។ UI, Gemini model, retry, timeout, OANDA endpoints និង service worker មិនបានកែ។

កម្រិតសុពលភាព៖ ពិនិត្យ Syntax និង ZIP integrity ក្នុង local environment ប៉ុណ្ណោះ។ មិនទាន់មាន Live integration test ជាមួយ Gemini, OANDA, Render ឬ Upstash Redis របស់អ្នកទេ។ Server validation ទទួល Flow Evidence ដែល Client ផ្ញើ; វាមិនមែនជា independent candle verification ពី Server ទេ។
