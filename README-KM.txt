OANDA XAUUSD ACTIVE MONITOR — GITHUB PAGES + RENDER
===================================================

Project structure
- index.html: GitHub Pages website
- config.js: backend URL setting (edit after Render deploy)
- server.js: secure OANDA API proxy (deploy to Render)
- package.json / render.yaml: Render deployment settings

PART A — GitHub Pages (frontend)
1. Create a PUBLIC GitHub repository, e.g. xauusd-trading-monitor.
2. Upload index.html, config.js, and the other project files to the repository root.
3. GitHub repository > Settings > Pages.
4. Under Build and deployment choose Deploy from a branch.
5. Choose branch main and folder /(root), then Save.
6. Your website will be at https://YOUR-USERNAME.github.io/REPOSITORY-NAME/

PART B — Render (backend)
1. Sign in at https://render.com/ and create a New Web Service from the same GitHub repository.
2. Set Root Directory to the repository root. Build Command: npm install. Start Command: npm start.
3. Add Environment Variables in Render: OANDA_TOKEN, OANDA_ACCOUNT_ID, OANDA_ENV=demo, ALLOWED_ORIGIN.
4. OANDA_TOKEN: paste a NEW DEMO token in Render only. Do not put it in GitHub, config.js, or this README.
5. OANDA_ACCOUNT_ID: your Demo Account ID.
6. ALLOWED_ORIGIN: your exact GitHub Pages URL origin, e.g. https://YOUR-USERNAME.github.io (no path or trailing slash).
7. Deploy. Copy the Render service URL, e.g. https://your-service.onrender.com

PART C — Connect frontend to backend
1. Edit config.js in GitHub.
2. Replace https://YOUR-RENDER-SERVICE.onrender.com with your actual Render URL (no trailing slash).
3. Commit the change and wait for GitHub Pages to publish.
4. Open the GitHub Pages link on iPhone Safari.
5. Tap Share > Add to Home Screen.
6. Tap Enable Notifications in the app and allow notifications.

IMPORTANT
- Revoke any OANDA token that was previously pasted into a chat or shared publicly. Create a new DEMO token.
- Never commit OANDA_TOKEN or account credentials to GitHub.
- GitHub Pages hosts only the frontend. Render runs server.js and keeps OANDA credentials on the server.
- Render free services may sleep when idle, so the first request can take longer to wake up.
- Browser notifications require HTTPS and user permission. iPhone notifications may require adding the site to Home Screen and enabling notifications for the web app; support depends on iOS version/browser settings.
- Floating P/L is an estimate and may exclude spread, commission, swap, slippage, and broker contract-specific details. This app monitors prices and alerts only; it does not place or close trades.
- OANDA XAU_USD price may differ slightly from TradingView due to bid/ask/mid selection, spread, and feed timing.
