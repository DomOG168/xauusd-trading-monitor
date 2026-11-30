// OANDA XAUUSD price API for Render. Never commit credentials to GitHub.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const PORT = Number(process.env.PORT || 8787);
const TOKEN = process.env.OANDA_TOKEN;
const ACCOUNT_ID = process.env.OANDA_ACCOUNT_ID;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || '';
const HOST = process.env.OANDA_ENV === 'live'
  ? 'https://api-fxtrade.oanda.com'
  : 'https://api-fxpractice.oanda.com';

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  if (origin && (origin === ALLOWED_ORIGIN || origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:'))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (req.url === '/health') { res.writeHead(200, {'content-type':'application/json'}); return res.end(JSON.stringify({ok:true})); }
  const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
  if (pathname === '/' || pathname === '/index.html' || pathname === '/config.js') {
    const filename = pathname === '/config.js' ? 'config.js' : 'index.html';
    const fullPath = path.join(__dirname, filename);
    res.writeHead(200, {'content-type': filename.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8'});
    return fs.createReadStream(fullPath).pipe(res);
  }
  if (pathname !== '/api/oanda-price' || req.method !== 'GET') {
    res.writeHead(404, {'content-type':'application/json'}); return res.end(JSON.stringify({error:'Not found'}));
  }
  if (origin && origin !== ALLOWED_ORIGIN && !origin.startsWith('http://localhost:') && !origin.startsWith('http://127.0.0.1:')) {
    res.writeHead(403, {'content-type':'application/json'}); return res.end(JSON.stringify({error:'Origin not allowed'}));
  }
  if (!TOKEN || !ACCOUNT_ID) {
    res.writeHead(503, {'content-type':'application/json'});
    return res.end(JSON.stringify({error:'OANDA credentials are not configured on the server.'}));
  }
  try {
    const url = `${HOST}/v3/accounts/${encodeURIComponent(ACCOUNT_ID)}/pricing?instruments=XAU_USD`;
    const upstream = await fetch(url, {headers:{Authorization:`Bearer ${TOKEN}`,Accept:'application/json'}});
    const body = await upstream.json();
    if (!upstream.ok) {
      res.writeHead(upstream.status, {'content-type':'application/json','cache-control':'no-store'});
      return res.end(JSON.stringify({error:body?.errorMessage || 'OANDA API request failed'}));
    }
    const item = body?.prices?.[0];
    const bid = Number(item?.bids?.[0]?.price), ask = Number(item?.asks?.[0]?.price);
    if (!Number.isFinite(bid) || !Number.isFinite(ask)) throw new Error('No valid XAU_USD bid/ask price returned.');
    res.writeHead(200, {'content-type':'application/json','cache-control':'no-store'});
    return res.end(JSON.stringify({symbol:'OANDA:XAUUSD',instrument:'XAU_USD',bid,ask,mid:(bid+ask)/2,time:item.time || new Date().toISOString(),status:item.status || 'tradeable'}));
  } catch (error) {
    res.writeHead(502, {'content-type':'application/json','cache-control':'no-store'});
    return res.end(JSON.stringify({error:error.message || 'Price feed unavailable'}));
  }
});
server.listen(PORT, () => console.log(`OANDA API service listening on ${PORT}`));
