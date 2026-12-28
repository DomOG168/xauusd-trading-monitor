// Public frontend setting only. Never put OANDA credentials in this file.
window.OANDA_API_BASE = "https://oanda-xauusd-api.onrender.com";
// V41 optional settings
window.MAX_SL_USD = 15;              // V45: user's final max gross SL risk in USD at fixed lot 0.01. Structural SL is never moved to fit it.
window.NEWS_EVENTS = [];              // Optional browser-side manual event times (ISO UTC). Backend manual fallback: Render NEWS_EVENTS. Auto USD calendar is fetched by server. Blackout: -30/+15 min
// Directional OANDA evidence remains advisory (not a blanket trend veto). Independent hard checks validate executable quote, entry-price alignment, and newer contradictory candle structure.
window.STRICT_ICT = false;
// V52 options
window.STRICT_KILLZONE = false; // true = LIMIT outside London/New York killzone is also NO SETUP (MARKET is always blocked outside killzone)
window.API_SECRET = "";         // optional: same value as API_SECRET in Render env. NOTE: this file is public, so it only blocks casual abuse.
// V55: retained for backward compatibility; does not gate or rewrite AI signals.
window.VERIFY_MODE = "informational";

// V59 trading mode: "ADAPTIVE" = A/B/C grades, trades every regime, only core rules are mandatory.
//                   "STRICT"   = every ICT filter must pass (V58 behaviour).
window.TRADE_MODE = "ADAPTIVE";

// V57 ICT options (HTF_FILTER applies in STRICT mode)
window.HTF_FILTER = false;  // V74.4: even STRICT screenshot analysis evaluates both sides; HTF is context, not an automatic direction veto.
window.MIN_RR = 1.5;        // single R:R minimum used everywhere (server MIN_RR env should match)

// V74.8: Economic news is advisory-only; no News push notifications. Trading alerts remain enabled.
window.NEWS_PUSH_ENABLED = false;
