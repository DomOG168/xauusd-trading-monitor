V55.13 — Active Flow + Fresh LIMIT Entry Guard

មូលហេតុដែលកែ៖ V55.12 រក្សា Flow Lock បាន ប៉ុន្តែ LIMIT ចាស់អាចនៅតែបង្ហាញជាសកម្ម ទោះតម្លៃទីផ្សាររត់ឆ្ងាយពី Entry ឬ POI ត្រូវបានឆ្លងកាត់រួចហើយក៏ដោយ។

ការកែប្រែ (មានតែ index.html ប៉ុណ្ណោះដែលបានកែពី V55.12):
1. រក្សា BUY/SELL direction ជា Flow Lock baseline ដដែល។ ការផុតសុពលភាពរបស់ LIMIT មិនបង្កឱ្យប្តូរទិសដោយស្វ័យប្រវត្តិទេ។
2. បន្ថែម LIMIT gap guard៖ បើ live executable quote ឆ្ងាយពី Entry លើស $15.00 នោះ LIMIT ចាស់ត្រូវបានចាត់ទុកថាផុតសុពលភាព។
3. បន្ថែម POI breach guard៖ BUY POI ត្រូវបានចាត់ទុកថាអស់សុពលភាព បើ Bid ឆ្លងកាត់ poi_low; SELL POI បើ Ask ឆ្លងកាត់ poi_high។
4. Trade Monitor លុប pending LIMIT ដែលផុតសុពលភាព ហើយបង្ហាញថាត្រូវរង់ចាំ Fresh POI ថ្មី។
5. Execution panel មិនបង្ហាញ Entry/SL/TP ចាស់ជាការបញ្ជាទិញដែលអាចអនុវត្តបានទៀតទេ នៅពេល LIMIT ផុតសុពលភាព។
6. AI prompt បែងចែក Direction Lock និង Entry/POI freshness ឱ្យដាច់ពីគ្នា៖ រក្សាទិស ប៉ុន្តែបោះបង់ levels ចាស់ និងស្វែងរក POI ថ្មីក្នុងទិសដដែល។ មិន chase និងមិនបម្លែងទៅ MARKET ដោយស្វ័យប្រវត្តិ។

ចំណាំ៖ $15.00 ជា client-side maximum distance guard សម្រាប់ pending LIMIT មិនមែនជាការធានាថា POI មានសុពលភាពទេ។ ត្រូវពិនិត្យ POI freshness និង structure ផងដែរ។

Validation: JavaScript syntax / ZIP integrity / unchanged-file comparison ត្រូវពិនិត្យមុនចែកចាយ។ មិនទាន់ធ្វើ live test ជាមួយ Render, OANDA ឬ Gemini ទេ។
