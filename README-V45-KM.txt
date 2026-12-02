XAUUSD V45 — Full Institutional-Style ICT/SMC Engine

V45 បន្ថែម Independent Evidence Engine ពី OANDA Candles M15/M30/H1/H4 ដើម្បីពិនិត្យ Swing, Liquidity Sweep, Displacement, MSS, FVG, OB candidate, EQH/EQL និង HTF Structure។ Actionable setup ត្រូវឆ្លង M15/M30 confirmation, HTF alignment, Premium/Discount និងការផ្ទៀងផ្ទាត់ TP ទៅ External Liquidity។

មាន Deterministic Evidence Score ដែលគណនាដោយ Code (មិនមែន Win Rate) និង Historical M15 Backtest Button ដែលទាញយករហូតដល់ 1,000 candles តាម Backend `/api/oanda-history`។ Backtest ប្រើ simplified sweep + displacement + MSS + FVG, 1.5R TP និង SL anchor; មិនទាន់រាប់ historical spread, commission, slippage, news, session filters និង full HTF context ដូច្នេះមិនមែនជា Backtest ពេញលេញសម្រាប់បញ្ជាក់ Profitability ទេ។

រក្សា Lot 0.01, Risk Cap $15, Structural SL, TP1 R:R យ៉ាងតិច 1:1.5, UI, Scanner, Lessons និង OANDA feed។ ប៊ូតុង Reset លុបរូបភាព, Signal, Active Trade, Alerts និង Saved Analysis; API/Gemini settings និង Lessons នៅដដែល។

Deployment៖ ត្រូវ Update frontend files និង `server.js` ទៅ Render ដើម្បីឱ្យ `/api/oanda-history` ដំណើរការ។ មិនត្រូវដាក់ OANDA credentials ក្នុង `config.js` ទេ។

សំខាន់៖ V45 មានលក្ខខណ្ឌតឹងជាងមុន ដូច្នេះអាចបង្ហាញ NO SETUP ច្រើនជាងមុន។ Paper-test និងពង្រីក Backtest ដោយគិត execution cost មុនប្រើเงินจริง។
