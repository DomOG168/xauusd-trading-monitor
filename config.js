// Public frontend setting only. Never put OANDA credentials in this file.
window.OANDA_API_BASE = "https://oanda-xauusd-api.onrender.com";
// V41 optional settings
window.MAX_SL_PCT = 0.003;            // hard SL cap (0.30%) — one place to change it
window.NEWS_EVENTS = [];              // e.g. ["2026-12-04T13:30:00Z"] high-impact news (UTC). Blackout: -30/+15 min
