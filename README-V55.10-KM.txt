V55.10 — កែតែច្បាប់ទាំង 5 លើ V55.9 ដើម (Gemini មិនប៉ះ)

គោលដៅ៖ ឱ្យ Order ត្រឹមត្រូវតាមច្បាប់ ហើយមិនបដិសេធ Setup ដែលគួរចូល។ មានតែ index.html ប្រែ។ ការកែ Gemini (V55.9.1) មិនត្រូវបានដាក់បញ្ចូលទេ។

ច្បាប់ទី 2 (POI Fresh) + ទី 3 (SL ហួសគែម POI)
- POI = MITIGATED / INVALIDATED → NO SETUP (ធ្លាប់ត្រូវប៉ះ/ទម្លុះ)។
- POI = PARTIALLY_MITIGATED → ប្រើបានតែ Market Entry ដែលមាន Retest + Entry Trigger + MSS + Displacement បញ្ជាក់។
- POI = UNKNOWN (AI មិនអាចបញ្ជាក់ពីប្រវត្តិ Chart) → ពីមុន LIMIT ត្រូវបដិសេធទាំងអស់ ឥឡូវអនុញ្ញាតជាមួយការព្រមាន និង Quality ទម្លាក់ទៅ MODERATE (Market ត្រូវការ Retest បញ្ជាក់)។ ច្បាប់របស់អ្នកហាមតែ POI ដែលដឹងថាត្រូវប៉ះរួច មិនបានហាម UNKNOWN ទេ។
- ថ្មី៖ បើ AI រាយការណ៍ poi_low/poi_high ត្រឹមត្រូវ LIMIT Entry ត្រូវនៅក្នុង POI (±$0.75) ហើយ SL ត្រូវនៅហួសគែមឆ្ងាយនៃ POI (BUY: ក្រោម poi_low, SELL: លើ poi_high)។ បើអត់ → NO SETUP ដើម្បីកុំឱ្យ Order ខុសទីតាំង។ បើគ្មានព្រំដែន POI ការពិនិត្យនេះរំលង។

ច្បាប់ទី 4 (Flow Lock)
- ប្តូរទិសបានពេល OANDA M15/M30 ឃើញ MSS/CHoCH + Displacement ទិសថ្មី ដែលកើតក្រោយពេលទិសមុនចាប់ផ្តើម (មិនត្រូវការ Sweep ឬ FVG/OB ទៀត ព្រោះអត្ថបទច្បាប់មិនតម្រូវ) ឬ candle បិទហួស Invalidation Level។
- បើ OANDA candles មិនត្រៀម → ព្រមាន មិនរារាំងទៀត (ពីមុនរារាំងទាំងអស់)។
- Lock គ្មានកំណត់ពេល និងចែករំលែក PC/ទូរស័ព្ទតាម Redis ដូច V55.9។

ច្បាប់ទី 5 (របាយការណ៍)
- ជំនួស "BUY BUY_LIMIT", "SELL SELL_LIMIT", "BUY_LIMIT" ក្នុងអត្ថបទបង្ហាញទាំងអស់ដោយ "BUY LIMIT" / "SELL LIMIT" / "BUY MARKET" ដោយកូដ មិនពឹងលើ AI។

មិនបានកែ៖ ច្បាប់ទី 1 (Counter-Trend TP ខ្លី, Scalp, Swing នៅ prompt + gate ដើម), ច្បាប់ទី 3 ហានិភ័យ < $15.00 (កូដដើម), Gemini retry/model/timeout (រក្សា V55.9: retry 0, model តែមួយ, 45 វិនាទី), server.js, config.js។

ការតេស្ត៖ syntax; unit test ច្បាប់ POI/freshness 10 ករណី, flow-lock decision 6 ករណី, order labels 6 ករណី។ មិនទាន់តេស្តជាមួយ Gemini/OANDA ពិត ហើយមិនទាន់ដឹងថាចំនួន Setup កើនឡើងប៉ុណ្ណាក្នុងការពិត។
