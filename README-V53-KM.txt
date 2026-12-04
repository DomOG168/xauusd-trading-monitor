V53 — កាត់បន្ថយ NO SETUP ដោយមិនទទួលយក Setup អាក្រក់

បញ្ហាដែលរកឃើញពី screenshot៖
- OANDA ទាញតែ 100 candles (bug: loadCandles ទទួល index ជា count) ហើយរកមើល sweep ក្នុង 50 candles ចុងក្រោយ។
- Gate ចាស់ត្រូវការ OANDA រកឃើញលំដាប់ទាំងមូល បើមិនឃើញ → NO SETUP ទោះ AI CONFIRMED ក៏ដោយ។

ការកែ៖
1. Candles៖ ទាញ 300 ក្នុងមួយ timeframe (count=300; server អនុញ្ញាត 100–1000) ហើយស្កេន Sweep 120 candles ចុងក្រោយ។
2. OANDA Engine រកលំដាប់ Sweep→Displacement→MSS→FVG/OB ដាច់ដោយឡែកសម្រាប់ទិស BUY និង SELL (មុននេះរក្សាតែ sweep ចុងក្រោយតែមួយ ដែលអាចត្រូវការជំនួសដោយទិសផ្ទុយ)។
3. Gate ថ្មី (VERIFY_MODE = "balanced" ក្នុង config.js)៖
   - VERIFIED → ចេញ Signal។
   - UNVERIFIED (OANDA រកមិនឃើញ តែក៏គ្មានទិសផ្ទុយថ្មីជាង) → ចេញ Signal ជាមួយការព្រមាន និង Quality ទម្លាក់ទៅ MODERATE។
   - CONTRADICTED (មានលំដាប់ទិសផ្ទុយពេញលេញដែលថ្មីជាង) → NO SETUP។ នេះជាករណី BUY ពេលតម្លៃកំពុងធ្លាក់ខ្លាំង។
   - H1 និង H4 ប្រឆាំងទាំងពីរ → NO SETUP។
   - AI ត្រូវតែ CONFIRMED៖ sweep, displacement, mss, fvg_order_block (Strict mode បន្ថែម structure)។
   - VERIFY_MODE = "strict" ត្រឡប់ទៅតម្រូវ OANDA រកឃើញលំដាប់ទាំងមូលដូច V52។
4. ពេល NO SETUP ដោយសារ Gate សារបង្ហាញ "ផែនការយោង" (Entry/SL/TP របស់ AI) ប៉ុន្តែមិនមែន Signal ទេ។
5. Panel OANDA បង្ហាញ VERIFIED / UNVERIFIED / CONTRADICTED និងអ្វីដែលឃើញក្នុងទិស BULL និង BEAR។

មិនបានកែ៖ ដែនកំណត់ SL ≤ $15 (lot 0.01)។ នេះប្រហែលជាមូលហេតុ NO SETUP ធំបំផុតមួយទៀត ព្រោះ XAUUSD ~3,650 ធ្វើចលនាធំ។ បើចង់ឱ្យ Setup កាន់តែច្រើន ត្រូវបង្កើន MAX_SL_USD (ការសម្រេចចិត្តរបស់អ្នក)។

ការតេស្ត៖ Node syntax និង engine test ជាមួយ candles សំយោគ (bull-only → VERIFIED, bull ហើយបន្ទាប់មក bear → CONTRADICTED សម្រាប់ BUY, chop → UNVERIFIED)។ មិនទាន់តេស្តជាមួយ OANDA/Gemini ពិតទេ។
