V55 — ICT/SMC Strategy Expansion + AI Trend/Execution Update

អ្វីដែលបានបន្ថែម៖
- ICT Silver Bullet
- Turtle Soup
- ICT Unicorn Model
- SMT Divergence (ត្រូវការទិន្នន័យ instrument ទីពីរដែល synchronized; មិនអាចសន្មត់)
- Consequent Encroachment (CE / 50% FVG)
- Draw on Liquidity (DOL)
- Opening Range / Session Range Liquidity
- OTE + Market Structure Alignment
- Breaker Block / Mitigation Block
- Displacement + FVG Continuation
- Judas Swing ជា session context បន្ថែម

របៀបប្រើ Strategy៖
- Strategy ទាំងនេះជាជម្រើសតាមស្ថានភាព Chart មិនមែន checklist ដែលត្រូវ CONFIRMED ទាំងអស់។
- AI ជ្រើស Primary Model មួយ និង supporting confluence តាម evidence ដែលមើលឃើញ។
- មិនត្រូវបង្កើត SMT បើគ្មាន data ពី instrument ទីពីរ។
- Session/Silver Bullet/Opening Range ត្រូវប្រើ timestamp និង DST ត្រឹមត្រូវ។

ការកែ Logic តាមសំណើ៖
1. Trend-following: Uptrend ផ្តោត BUY pullback; Downtrend ផ្តោត SELL rally; continuation មិនត្រូវការបង្ខំឱ្យមាន major reversal sweep ថ្មី។
2. Entry: BUY/SELL LIMIT សម្រាប់ pending pullback; BUY/SELL MARKET ត្រូវការ POI Retest + Entry Trigger CONFIRMED និង quote ជិត executable Bid/Ask។
3. SL/TP: រក្សា structural invalidation ក្រោយ protected swing/POI; TP តាម nearest realistic opposing liquidity; Minimum R:R 1:1.5។
4. Risk/Watch Alert: រក្សា lot 0.01, gross risk cap $15 និង Watch Alert ដដែល។ មិនបង្រួម SL ដើម្បីឱ្យឆ្លង Risk Cap។

OANDA:
- OANDA evidence panel នៅតែបង្ហាញ Market Context/verification ជាព័ត៌មានបន្ថែម។
- OANDA មិនអាច approve, reject, downgrade ឬ rewrite AI signal ទៀតទេ។
- STRICT_ICT=false និង VERIFY_MODE=informational។

រក្សាទុក៖
- UI, chart, lessons, journal, scanner, notifications, Watch Alert, OANDA backend/API routes និង settings ផ្សេងៗ។
- មិនបានប្តូរ fixed lot/risk cap/SL/TP execution guards។

ការតេស្តដែលត្រូវធ្វើបន្ទាប់ពី deploy៖
- Upload ទៅ GitHub Pages និង deploy Backend តាម workflow ដើម។
- ពិនិត្យ Gemini response និង OANDA live data ក្នុង Demo។
- សាក BUY_LIMIT, SELL_LIMIT, BUY_MARKET, SELL_MARKET, NO_SETUP និង Watch Alert។
- Syntax/ZIP integrity មិនមែនជាការធានាថា strategy មាន profitability ឬថា Live integration ដំណើរការពិតទេ។
