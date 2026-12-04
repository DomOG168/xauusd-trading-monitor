V54 — Watch-Level Alert (ជូនដំណឹងពេលតម្លៃមកដល់តំបន់ដែល SL ≤ $15)

របៀបដំណើរការ៖
- ពេលលទ្ធផលជា NO SETUP ដោយសារ SL លើស $15 (ឬ Gate បដិសេធ) App គណនា "Watch Level"៖
  * បើ Entry របស់ AI ធ្វើឱ្យខាត ≤ $15 រួចហើយ → ឃ្លាំមើល Entry នោះ។
  * បើខាតលើស → ឃ្លាំមើលកម្រិតជ្រៅជាង ដែល SL (មិនប្តូរ) ខាត ≤ $15 និង R:R ≥ 1.5។ កម្រិតនេះត្រូវនៅក្នុង FVG/OB ដែល AI រាយការណ៍ (poi_low/poi_high)។ បើនៅក្រៅ ឬគ្មានព្រំដែន POI → គ្មាន Alert។
- Server ពិនិត្យតម្លៃរៀងរាល់ 15 វិនាទី ហើយផ្ញើ Push "WATCH LEVEL REACHED" ពេលតម្លៃមកដល់ (±$1.5, ដាក់ WATCH_BUFFER_USD) ។ នេះមិនមែន Signal ទេ — ត្រូវបើក App ហើយវិភាគម្តងទៀត។
- Alert ផ្ញើតែពេលតម្លៃ "មកដល់" (ត្រូវនៅឆ្ងាយជាង $4.5 ជាមុន) មិនមែនពេលវានៅក្នុងតំបន់ស្រាប់ទេ។
- លុបស្វ័យប្រវត្តិ៖ ពេលតម្លៃបំបែក SL, ផុត 12 ម៉ោង (WATCH_EXPIRY_HOURS), ពេលមាន Signal ពិត, ឬពេល Reset។
- ត្រូវការ Push + Redis ដូច V51។ Status៖ /api/background-scanner-status → hasWatch; GET /api/watch-level។

ដែនកំណត់ដែលត្រូវដឹង៖
- ឧទាហរណ៍ Entry 3620 / SL 3570 / POI 3600–3620៖ គ្មានតម្លៃណាក្នុង POI ដែលខាត ≤ $15 → App មិនបង្កើត Alert (ត្រឹមត្រូវ មិនមែន bug)។
- Watch តែមួយក្នុងពេលតែមួយ (Analysis ថ្មីជំនួសចាស់)។
- ការតេស្ត៖ syntax + integration test server (arm → trigger, មិនផ្ញើពេលនៅក្នុងតំបន់ស្រាប់, លុបពេលបំបែក SL) + តេស្តគណិត buildWatch។ មិនទាន់តេស្ត Gemini ពិតថាបញ្ចូល poi_low/poi_high ត្រឹមត្រូវទេ។
