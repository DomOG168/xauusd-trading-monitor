XAUUSD ICT + SMC — V52.2 PROVIDER RELIABILITY FIX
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
