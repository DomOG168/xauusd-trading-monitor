// Public frontend setting only. Never put OANDA credentials in this file.
window.OANDA_API_BASE = "https://oanda-xauusd-api.onrender.com";
// V41 optional settings
window.MAX_SL_USD = 15;              // V42: max estimated SL loss in USD at fixed lot 0.01 ($15 = 15 points). One place to change it
window.NEWS_EVENTS = [];              // e.g. ["2026-12-04T13:30:00Z"] high-impact news (UTC). Blackout: -30/+15 min
