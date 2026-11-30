// Secure OANDA XAUUSD price proxy for Render.
// Keep OANDA_TOKEN and OANDA_ACCOUNT_ID in Render Environment Variables only.
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.PORT || 10000);
const TOKEN = process.env.OANDA_TOKEN || '';
const ACCOUNT_ID = process.env.OANDA_ACCOUNT_ID || '';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGIN || '')
  .split(',')
  .map(value => value.trim().replace(/\/$/, ''))
  .filter(Boolean);

const HOST = process.env.OANDA_ENV === 'live'
  ? 'https://api-fxtrade.oanda.com'
  : 'https://api-fxpractice.oanda.com';

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  const origin = (req.headers.origin || '').replace(/\/$/, '');
  const localOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  const originAllowed = !origin || ALLOWED_ORIGINS.includes(origin) || localOrigin;

  if (origin && originAllowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '86400');
  }

  if (req.method === 'OPTIONS') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    res.writeHead(204);
    return res.end();
  }

  const pathname = new URL(req.url || '/', 'http://localhost').pathname;

  if (pathname === '/health' && req.method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      service: 'oanda-xauusd-api',
      credentialsConfigured: Boolean(TOKEN && ACCOUNT_ID),
      environment: process.env.OANDA_ENV === 'live' ? 'live' : 'demo'
    });
  }

  if (pathname !== '/api/oanda-price' || req.method !== 'GET') {
    return sendJson(res, 404, { error: 'Not found' });
  }

  if (!originAllowed) {
    return sendJson(res, 403, { error: 'Origin not allowed' });
  }

  if (!TOKEN || !ACCOUNT_ID) {
    return sendJson(res, 503, {
      error: 'OANDA credentials are not configured. Set OANDA_TOKEN and OANDA_ACCOUNT_ID in Render Environment.'
    });
  }

  try {
    const endpoint = `${HOST}/v3/accounts/${encodeURIComponent(ACCOUNT_ID)}/pricing?instruments=XAU_USD`;
    const upstream = await fetch(endpoint, {
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(10000)
    });

    const body = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return sendJson(res, upstream.status, {
        error: body.errorMessage || body.message || `OANDA API returned HTTP ${upstream.status}`
      });
    }

    const item = body?.prices?.find(price => price.instrument === 'XAU_USD') || body?.prices?.[0];
    const bid = Number(item?.bids?.[0]?.price);
    const ask = Number(item?.asks?.[0]?.price);

    if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0) {
      return sendJson(res, 502, { error: 'OANDA did not return a valid XAU_USD bid/ask price.' });
    }

    return sendJson(res, 200, {
      symbol: 'OANDA:XAUUSD',
      instrument: 'XAU_USD',
      bid,
      ask,
      mid: Number(((bid + ask) / 2).toFixed(3)),
      time: item.time || new Date().toISOString(),
      status: item.status || 'tradeable'
    });
  } catch (error) {
    return sendJson(res, 502, { error: error.message || 'OANDA price feed unavailable.' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`OANDA API service listening on ${PORT}`);
  console.log(`Allowed browser origins: ${ALLOWED_ORIGINS.join(', ') || '(none configured)'}`);
});
