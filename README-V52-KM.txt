V52 — Notification ពេញលេញ + Strict ICT/SMC កែលម្អ

1) LIMIT ដែលមិនត្រូវបានបំពេញ
- បើតម្លៃទៅដល់ TP មុនប៉ះ Entry → "SETUP CANCELLED (missed)" ។
- បើ LIMIT មិនបំពេញក្នុង 24 ម៉ោង (PENDING_EXPIRY_HOURS ក្នុង Render env) → "SETUP CANCELLED (expired)" ។
- Server ពិនិត្យ M5 candles ជាមុន ដើម្បីកុំឱ្យខកខាន wick ដែលប៉ះ Entry រវាង tick 15 វិនាទី (បើប៉ះ → ENTRY HIT ជំនួស)។
- App បង្ហាញ badge "SETUP CANCELLED" ។

2) Strict Gate
- OANDA រកមើល Sweep ក្នុង 50 candles ចុងក្រោយ (ពីមុន 20)។
- window.STRICT_KILLZONE = true ក្នុង config.js → LIMIT ក្រៅ Killzone ក៏ NO SETUP (លំនាំដើម false; MARKET ត្រូវការ Killzone ជានិច្ច)។

3) សុវត្ថិភាព /api/active-trade
- Rate limit + secret ជាជម្រើស៖ ដាក់ API_SECRET ក្នុង Render env និង window.API_SECRET ក្នុង config.js (តម្លៃដូចគ្នា)។ config.js ជាសាធារណៈ ដូច្នេះការពារបានតែការប្រើបំពានធម្មតា។

4) Prompt
- Stability Rule៖ ពេលមាន Setup WAITING/ACTIVE Prompt ទទួល Entry/SL/TP មុន ហើយមិនត្រូវប្តូរទិស ឬ Setup ដោយសារតម្លៃរំកិលបន្តិច លុះត្រាតែ candle បិទទម្លុះ SL/មាន BOS/MSS ឬ POI ថ្មីខ្លាំងជាង។
- Unmitigated POI Rule៖ LIMIT ត្រូវប្រើ FVG/OB ថ្មី មិនទាន់ត្រូវប្រើ។
- Risk ($15), Lot 0.01 និង R:R 1.5 មិនប្តូរ។

5) Model
- ផ្ទៀងផ្ទាត់ថា gemini-3.8-flash និង gemini-3.5-flash-lite មានពិត។ V52 សាកល្បង 3.8-flash មុន (អានតម្លៃ chart ត្រឹមត្រូវជាង) ហើយ fallback 3.5-flash-lite។

ការដំឡើង៖ index.html, config.js, service-worker.js → GitHub Pages; server.js → Render។ បន្ទាប់មកចុច Enable Background Alerts ម្តងទៀត។
ការតេស្ត៖ Node syntax និង integration test server (ENTRY→1R→TP, missed LIMIT, wick-fill, មិនជាន់គ្នា)។ មិនទាន់តេស្ត Gemini/OANDA/iPhone ពិតទេ។
