OANDA XAUUSD ACTIVE MONITOR — FIXED CORS + API URL
=================================================

1) GitHub Pages frontend
- Upload index.html and config.js to the repository root.
- config.js is already set to: https://oanda-xauusd-api.onrender.com
- Your website: https://domog168.github.io/xauusd-trading-monitor/

2) Render backend
- Render service: oanda-xauusd-api
- Root Directory: repository root
- Build Command: npm install
- Start Command: npm start
- Runtime: Node.js 18 or newer

3) Render Environment Variables
Add these under Render > oanda-xauusd-api > Environment:
- OANDA_TOKEN = your NEW OANDA DEMO API token
- OANDA_ACCOUNT_ID = your OANDA DEMO account ID
- OANDA_ENV = demo
- ALLOWED_ORIGIN = https://domog168.github.io,https://oanda-xauusd-api.onrender.com

Important:
- ALLOWED_ORIGIN contains origins only: no /xauusd-trading-monitor path and no trailing slash.
- The comma-separated list allows both GitHub Pages and the Render-hosted page if you open it there.
- Save changes and let Render redeploy.
- Do not put OANDA_TOKEN or OANDA_ACCOUNT_ID in GitHub, index.html, or config.js.
- If a real token was ever exposed publicly, revoke it and create a new demo token.

4) Test endpoints
Health: https://oanda-xauusd-api.onrender.com/health
Price:  https://oanda-xauusd-api.onrender.com/api/oanda-price

Expected health response includes ok:true and credentialsConfigured:true.
Price endpoint should return JSON with bid, ask, mid, and time.
If credentialsConfigured is false, add OANDA_TOKEN and OANDA_ACCOUNT_ID in Render.
If price endpoint returns an OANDA authorization/account error, check the token, account ID, and OANDA_ENV. Use demo credentials with OANDA_ENV=demo.

5) Refresh the website
After GitHub Pages finishes publishing, open:
https://domog168.github.io/xauusd-trading-monitor/
Then press Ctrl+F5 (or clear cache) and check the LIVE feed status.
Render free services may sleep when idle; the first request may take around 50 seconds to wake up.
