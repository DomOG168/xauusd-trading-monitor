XAUUSD ICT + SMC INSTITUTIONAL GOLD ENGINE — V3.5 Strict Signal Types

ការកែប្រែសំខាន់ៗ
1) Signal អាចមាន 5 លទ្ធផល៖ BUY_LIMIT, SELL_LIMIT, BUY_MARKET, SELL_MARKET ឬ NO_SETUP។
2) Lot Size ចាក់សោ 0.01 ជានិច្ច។
3) Hard Validation ទាមទារ៖ XAUUSD symbol, 4H/1H/30m/15m, Liquidity Sweep, Displacement, MSS/CHoCH close, Structure, FVG/OB POI និង HTF Bias Confirmation។
4) LIMIT ជា Pending Setup៖ តម្លៃ BUY LIMIT ត្រូវនៅក្រោម Live Price; SELL LIMIT ត្រូវនៅលើ Live Price។ POI ត្រូវបានបញ្ជាក់ ប៉ុន្តែ Retest អាចនៅមិនទាន់កើតឡើង។
5) MARKET ត្រូវមាន POI Retest និង Entry Trigger Confirmed នៅ 15m/30m ហើយ Entry ត្រូវនៅជិត OANDA executable quote ក្នុងចម្ងាយមិនលើស $0.50 ដើម្បីជៀសវាង Chase Price។
6) MARKET signal មិនបើក Trade ដោយស្វ័យប្រវត្តិទេ។ អ្នកត្រូវដាក់ Order នៅ Broker ដោយខ្លួនឯង រួចចុច “I ENTERED” ដើម្បីចាប់ផ្តើម Trade Monitor។
7) Cache key ត្រូវបានប្តូរ ដើម្បីមិនប្រើ Analysis Cache ចាស់ដែលមិនមាន Strict Signal Type fields។ Cached analysis ដែលបាន Validate រួច មិនត្រូវ Validate ឡើងវិញដោយ Live Price ថ្មី ដើម្បីកុំឱ្យ Signal ចាស់ប្រែប្រួល។
8) ដក Hardcoded SL distance percentage rejection ចេញ។ SL នៅតែត្រូវតាម Structural Invalidation និង R:R អប្បបរមា 1:1.2។

ដំឡើង
- ដាក់ index.html ថ្មីជំនួស index.html ចាស់ក្នុង GitHub repository ហើយ Commit Changes។
- lessons.html, server.js, config.js និង Render backend មិនបានផ្លាស់ប្តូរ ដូច្នេះមិនចាំបាច់ Deploy Render ឡើងវិញទេ។
- បើក Website ហើយ Refresh ដោយ Ctrl+F5។

ចំណាំសុវត្ថិភាព
- BUY/SELL MARKET និង LIMIT គឺជាការវិភាគ/ជូនដំណឹងប៉ុណ្ណោះ។ Website មិនបញ្ជូន Order ទៅ Broker ទេ។
- OANDA Live feed ត្រូវដំណើរការ ដើម្បី Validate MARKET entry។
- កុំប្រើ Signal ដោយគ្មានការផ្ទៀងផ្ទាត់ Chart, Spread និងការអនុវត្តតម្លៃនៅ Broker។
- Contract size 100 oz/lot ជាការសន្មត់សម្រាប់គណនា; ផ្ទៀងផ្ទាត់ Contract Specification របស់ Broker។


ចំណាំ៖ ឯកសារ V3.5.5 នេះជាកំណែមុន។ សម្រាប់ Auto Scanner សូមប្រើ V3.6 និង Deploy ទាំង index.html (GitHub Pages) និង server.js (Render) ពី ZIP ថ្មី។
