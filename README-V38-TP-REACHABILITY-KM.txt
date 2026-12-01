XAUUSD ICT + SMC MONITOR — V3.8 TP REACHABILITY + STRUCTURAL SL

- TP1: nearest unswept opposing liquidity before major opposing 4H/1H POI.
- TP2: optional next external liquidity only when the path is clear.
- TP Feasibility Score (%) uses five evidence factors: HTF draw (25), visible unswept liquidity (25), HTF barrier clearance (20), volatility/distance (15), and MTF/session support (15).
- This is a rule-based score, NOT statistical probability, win rate, or guarantee.
- TP1 score below 60 or unavailable => NO SETUP.
- SL: outside genuine protected swing / sweep extreme / OB-FVG invalidation, with volatility-aware buffer; never inside POI or on obvious liquidity.
- Fixed lot 0.01 and existing backend/config are retained.
Deploy: replace repository-root index.html. No server.js/config.js change required. The lessons.html file remains unchanged.
No live OANDA/Render runtime test or historical backtest has been performed.
