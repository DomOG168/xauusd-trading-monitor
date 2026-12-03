V47 - Clean UI + Trade Journal
1) លុប Historical Backtest (UI + function)។ Auto Scanner នៅតែមាន (បត់ជាប់)។
2) Live Chart បង្ហាញជានិច្ច (លែងលាក់)។
3) លុប Emoji/Sticker ទាំងអស់ ជំនួសដោយ SVG icon ខ្សែស្តើង (shield, bolt, target, warning) ឬអត្ថបទ។ អត្ថបទ AI ក៏ត្រូវលុប Emoji មុនបង្ហាញ។
4) Trade Journal (បត់បាន): កត់ត្រា Signal ត្រឹមត្រូវស្វ័យប្រវត្តិ (មិនស្ទួនក្នុងថ្ងៃតែមួយ) ចុច WIN/LOSS/BE ពេលចប់។ បង្ហាញ Closed, Win Rate, Avg R (WIN=+R:R, LOSS=-1, BE=0), Profit Factor។ Copy CSV / Clear។ ទិន្នន័យនៅក្នុង localStorage ក្នុងឧបករណ៍នេះ (លុប Site Data = បាត់)។
ដាក់ឱ្យប្រើ: ជំនួស index.html។ server.js មិនប្តូរ (endpoint /api/oanda-history នៅដដែល តែលែងប្រើ)។
