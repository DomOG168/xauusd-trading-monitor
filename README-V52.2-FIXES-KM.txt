XAUUSD ICT + SMC — V52.3 PROVIDER RELIABILITY + TIMEOUT FIX
==================================================
បញ្ហា (ពី screenshot): AI ឆ្លើយបានតែ 1/3 ដូច្នេះ Consensus ជា NO_SETUP ជានិច្ច។
- GEMINI: 503 "high demand" (បណ្តោះអាសន្ន)
- OPENROUTER: finish_reason=length — reasoning model គិតអស់ token មុនបញ្ចេញ JSON

ដំណោះស្រាយ (server.js តែមួយ):
1. Retry + exponential backoff លើ 503/429/timeout/empty output (Gemini ×3, Groq ×2, OpenRouter ×2)។
2. Gemini: បើ model ដើមរវល់ → ធ្លាក់ទៅ GEMINI_FALLBACK_MODELS (default gemini-2.5-flash-lite, gemini-2.5-flash)។
3. OpenRouter: reasoning effort=low (retry=minimal), max_tokens 16000/24000, បើ model មិនគាំទ្រ response_format/reasoning → ផ្ញើម្តងទៀតដោយគ្មាន, បើ content ទទេ → អានពី reasoning field, fallback ទៅ OPENROUTER_FALLBACK_MODELS។
4. Vote logic មិនប្តូរ៖ នៅតែត្រូវការ ≥2/3 យល់ស្រប + Entry/SL/TP ជិតគ្នា។ មិនបន្លំ vote។

Render Environment (ជម្រើស): GEMINI_FALLBACK_MODELS, OPENROUTER_FALLBACK_MODELS
Deploy: replace server.js នៅ Render repo → Save/Deploy → Ctrl+F5 → run analysis ម្តង → ពិនិត្យ providerStatus។
ចំណាំ: free tier អាចនៅតែ 429 (OpenRouter free = 50 request/ថ្ងៃ)។ ឈ្មោះ fallback model មិនបានសាកល្បងផ្ទាល់ — ពិនិត្យ model list របស់ Google/OpenRouter។

V52.3: កែ "signal is aborted without reason"
- មូលហេតុ: browser timeout 100s ខ្លីជាង server retry។
- index.html: timeout 130s + សារកំហុសច្បាស់លាស់; ប្តូរអត្ថបទ "Gemini + OpenAI + Claude" → "Gemini + Groq + OpenRouter"។
- server.js: កំណត់ provider នីមួយៗអតិបរមា 105s (provider យឺតបង្ហាញ ERROR ហើយ provider ផ្សេងនៅតែរាប់)។
ត្រូវ update ទាំង server.js (Render) និង index.html (GitHub Pages)។

V52.4 SPEED-UP
- server.js: ឆ្លើយភ្លាមពេល AI 2 ឯកភាពគ្នា (រង់ចាំ AI ទី 3 អតិបរមា 5 វិនាទី; កែបានដោយ env AI_GRACE_MS)។
- timeout ក្នុង provider ខ្លីជាងមុន (Gemini 45s, Groq 40s, OpenRouter 50s; cap 75s), retry តិចជាងមុន, OpenRouter max_tokens 8000 ជាដំបូង។
- index.html: រូប Chart តូចជាងមុន (collage 2200x1372 ពី 2800x1724, JPEG 0.8) → upload/ដំណើរការលឿន ហើយប្រើ token តិច (Groq limit)។
- browser timeout 110s។
ត្រូវ update ទាំង server.js និង index.html។
