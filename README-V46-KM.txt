V46 - Clean iPhone Home Screen UI + V45 engine fixes
UI: Header ខ្លីលើទូរស័ព្ទ (លាក់ Title/Subtitle, ទុក Nav + តម្លៃ); safe-area (notch/home bar); status bar black-translucent; Input 16px (iOS មិន zoom); padding/gap តូចលើទូរស័ព្ទ។
បត់/លាក់បាន (ចងចាំស្ថានភាព): Live Chart (បិទលើទូរស័ព្ទ), Gemini API Key (បើកតែពេលមិនទាន់មាន Key), Auto Scanner, V45 Evidence (លាក់ទាល់តែមានការវិភាគ), Historical Backtest។ បង្ហាញជានិច្ច: Upload/វិភាគ, Trade Quality, លទ្ធផល, Active Trade Monitor។
Engine: (1) M15 ឬ M30 មួយណាក៏បាន Sweep→Displacement→MSS→FVG/OB (បង្អួច Sweep 20 candle, យក Sweep ថ្មីជាងគេ); (2) HTF Conflict តែពេល H4 ផ្ទុយទិស (H1 Pullback អនុញ្ញាត), bias ក្នុង 60 candle; (3) TP ប្រើ Swing ធំ 11-candle ជា External Liquidity; បើគ្មាន Pool ខាងមុខ មិនបដិសេធ; (4) Backtest រាប់ Spread $0.35 (window.BACKTEST_SPREAD) ហើយ Ambiguous = LOSS។
ដាក់ឱ្យប្រើ: ជំនួស index.html (server.js/config.js មិនប្តូរ)។ លុប Home Screen icon ចាស់ ហើយ Add ម្តងទៀត បើ status bar មិនប្តូរ។ មិនបានតេស្តលើ iPhone/OANDA/Gemini ពិត។
