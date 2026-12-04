// Public frontend setting only. Never put OANDA credentials in this file.
window.OANDA_API_BASE = "https://oanda-xauusd-api.onrender.com";
// V41 optional settings
window.MAX_SL_USD = 15;              // V45: user's final max gross SL risk in USD at fixed lot 0.01. Structural SL is never moved to fit it.
window.NEWS_EVENTS = [];              // e.g. ["2026-12-04T13:30:00Z"] high-impact news (UTC). Blackout: -30/+15 min
// V51: true = ICT/SMC strict gate (Sweep + Displacement + MSS + Structure + FVG/OB must be CONFIRMED and verified on OANDA candles). false = old AI-decides mode.
window.STRICT_ICT = true;
// V52 options
window.STRICT_KILLZONE = false; // true = LIMIT outside London/New York killzone is also NO SETUP (MARKET is always blocked outside killzone)
window.API_SECRET = "";         // optional: same value as API_SECRET in Render env. NOTE: this file is public, so it only blocks casual abuse.
// V53: 'balanced' (default) = AI CONFIRMED core sequence + OANDA verifies or stays silent; rejects on a newer opposite sequence. 'strict' = OANDA must also find the full sequence.
window.VERIFY_MODE = "balanced";
