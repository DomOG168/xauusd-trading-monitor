// Secure OANDA XAUUSD price proxy + static host for Render.
// Keep OANDA_TOKEN and OANDA_ACCOUNT_ID in Render Environment Variables only.
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const webpush = require('web-push');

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

// Static files that may be served (whitelist only).
const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/lessons.html': ['lessons.html', 'text/html; charset=utf-8'],
  '/config.js': ['config.js', 'application/javascript; charset=utf-8'],
  '/icon.png': ['icon.png', 'image/png']
};

// Price cache (1.5 s) with in-flight sharing, so many viewers cost one OANDA call.
const CACHE_MS = 1500;
let cache = { at: 0, payload: null };
let inflight = null;

// Simple per-IP rate limit: 120 requests / minute.
const RATE_LIMIT = 120;
const hits = new Map();
setInterval(() => hits.clear(), 60000).unref();
function rateLimited(req) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const count = (hits.get(ip) || 0) + 1;
  hits.set(ip, count);
  return count > RATE_LIMIT;
}

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  });
  res.end(JSON.stringify(payload));
}

async function loadPrice() {
  const endpoint = `${HOST}/v3/accounts/${encodeURIComponent(ACCOUNT_ID)}/pricing?instruments=XAU_USD`;
  const upstream = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(10000)
  });
  const body = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const err = new Error(body.errorMessage || body.message || `OANDA API returned HTTP ${upstream.status}`);
    err.status = upstream.status;
    throw err;
  }
  const item = body?.prices?.find(price => price.instrument === 'XAU_USD') || body?.prices?.[0];
  const bid = Number(item?.bids?.[0]?.price);
  const ask = Number(item?.asks?.[0]?.price);
  if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0) {
    const err = new Error('OANDA did not return a valid XAU_USD bid/ask price.');
    err.status = 502;
    throw err;
  }
  return {
    symbol: 'OANDA:XAUUSD',
    instrument: 'XAU_USD',
    bid,
    ask,
    mid: Number(((bid + ask) / 2).toFixed(3)),
    time: item.time || new Date().toISOString(),
    status: item.status || 'tradeable'
  };
}

async function getPrice() {
  if (cache.payload && Date.now() - cache.at < CACHE_MS) return cache.payload;
  if (!inflight) {
    inflight = loadPrice()
      .then(payload => { cache = { at: Date.now(), payload }; return payload; })
      .finally(() => { inflight = null; });
  }
  return inflight;
}


const CANDLE_GRANULARITIES = ['M15', 'M30', 'H1', 'H4'];
async function loadCandles(granularity, count = 100) {
  if (!CANDLE_GRANULARITIES.includes(granularity)) {
    const err = new Error('Unsupported granularity. Use M15, M30, H1, or H4.');
    err.status = 400;
    throw err;
  }
  const safeCount = Math.max(100, Math.min(2000, Number(count) || 100));
  const endpoint = `${HOST}/v3/instruments/XAU_USD/candles?granularity=${granularity}&count=${safeCount}&price=M`;
  const upstream = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(12000)
  });
  const body = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    const err = new Error(body.errorMessage || body.message || `OANDA candles returned HTTP ${upstream.status}`);
    err.status = upstream.status;
    throw err;
  }
  return {
    granularity,
    candles: (body.candles || []).map(c => ({
      time: c.time,
      complete: Boolean(c.complete),
      open: Number(c.mid?.o),
      high: Number(c.mid?.h),
      low: Number(c.mid?.l),
      close: Number(c.mid?.c),
      volume: Number(c.volume || 0)
    })).filter(c => [c.open,c.high,c.low,c.close].every(Number.isFinite))
  };
}

// V48 background scanner + Web Push. Requires VAPID keys and Upstash Redis
// to persist subscriptions across process restarts. Never exposes OANDA credentials.
const PUSH_KEY = 'xauusd:v48:push-subscriptions';
const ALERT_KEY = 'xauusd:v48:last-alert-key';
const VAPID_PUBLIC = process.env.VAPID_PUBLIC_KEY || '';
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY || '';
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:admin@example.com';
const REDIS_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const SCAN_INTERVAL_MS = 60000;
let backgroundScanBusy = false;
let lastBackgroundAlertKey = '';
let backgroundState = { enabled: false, lastScan: null, lastError: null, lastCandidate: null };

if (VAPID_PUBLIC && VAPID_PRIVATE) {
  webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
}
async function redisCommand(command) {
  if (!REDIS_URL || !REDIS_TOKEN) throw new Error('Upstash Redis is not configured');
  const r = await fetch(REDIS_URL, { method: 'POST', headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(command), signal: AbortSignal.timeout(8000) });
  const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || `Redis HTTP ${r.status}`); return j.result;
}
async function readSubscriptions() {
  const raw = await redisCommand(['GET', PUSH_KEY]);
  if (!raw) return [];
  try { const parsed = JSON.parse(raw); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}
async function writeSubscriptions(items) { await redisCommand(['SET', PUSH_KEY, JSON.stringify(items)]); }
function jsonBody(req, maxBytes = 20000) {
  return new Promise((resolve, reject) => { let data=''; req.on('data', c => { data += c; if (data.length > maxBytes) { reject(new Error('Request body too large')); req.destroy(); } }); req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { reject(new Error('Invalid JSON')); } }); req.on('error', reject); });
}
function confirmedCandles(candles) { return (candles || []).filter(c => c.complete && [c.open,c.high,c.low,c.close].every(Number.isFinite)); }
function trendBias(candles) {
  const a=confirmedCandles(candles); if(a.length<40) return 'UNKNOWN';
  const x=a.slice(-30), highs=[], lows=[];
  for(let i=2;i<x.length-2;i++) { if(x[i].high>x[i-1].high&&x[i].high>x[i-2].high&&x[i].high>=x[i+1].high&&x[i].high>=x[i+2].high) highs.push(x[i].high); if(x[i].low<x[i-1].low&&x[i].low<x[i-2].low&&x[i].low<=x[i+1].low&&x[i].low<=x[i+2].low) lows.push(x[i].low); }
  if(highs.length<2||lows.length<2) return 'NEUTRAL';
  const hh=highs.at(-1)>highs.at(-2), hl=lows.at(-1)>lows.at(-2), lh=highs.at(-1)<highs.at(-2), ll=lows.at(-1)<lows.at(-2);
  if(hh&&hl) return 'BUY'; if(lh&&ll) return 'SELL'; return 'NEUTRAL';
}
function detectSetup(candles, direction) {
  const a=confirmedCandles(candles); if(a.length<60) return null;
  const n=a.length, last=a[n-1], pool=a.slice(n-26,n-6), recent=a.slice(n-6,n-1);
  const poolHigh=Math.max(...pool.map(c=>c.high)), poolLow=Math.min(...pool.map(c=>c.low));
  const avgRange=recent.reduce((s,c)=>s+(c.high-c.low),0)/recent.length;
  const range=Math.max(last.high-last.low,1e-6), body=Math.abs(last.close-last.open);
  const displacement=range>avgRange*1.25 && body/range>=0.62;
  const bullSweep=last.low<poolLow && last.close>poolLow;
  const bearSweep=last.high>poolHigh && last.close<poolHigh;
  const priorSwingHigh=Math.max(...a.slice(n-12,n-1).map(c=>c.high));
  const priorSwingLow=Math.min(...a.slice(n-12,n-1).map(c=>c.low));
  const bullMss=last.close>priorSwingHigh, bearMss=last.close<priorSwingLow;
  const c3=a[n-3]; const bullFvg=c3.high<last.low, bearFvg=c3.low>last.high;
  if(direction==='BUY' && bullSweep && displacement && bullMss && bullFvg && last.close>last.open) {
    const entry=(c3.high+last.low)/2; const sl=Math.min(last.low,poolLow)-Math.max(range*0.08,0.05); const risk=entry-sl; const tp=entry+risk*1.5;
    if(risk>0 && risk<=15 && risk/entry<0.01) return { direction:'BUY', entryLow:Number(c3.high.toFixed(3)), entryHigh:Number(last.low.toFixed(3)), entry:Number(entry.toFixed(3)), sl:Number(sl.toFixed(3)), tp1:Number(tp.toFixed(3)), candleTime:last.time, evidence:['SSL sweep','Bullish displacement','MSS close','Bullish FVG','H4/H1 bullish structure'] };
  }
  if(direction==='SELL' && bearSweep && displacement && bearMss && bearFvg && last.close<last.open) {
    const entry=(c3.low+last.high)/2; const sl=Math.max(last.high,poolHigh)+Math.max(range*0.08,0.05); const risk=sl-entry; const tp=entry-risk*1.5;
    if(risk>0 && risk<=15 && risk/entry<0.01) return { direction:'SELL', entryLow:Number(last.high.toFixed(3)), entryHigh:Number(c3.low.toFixed(3)), entry:Number(entry.toFixed(3)), sl:Number(sl.toFixed(3)), tp1:Number(tp.toFixed(3)), candleTime:last.time, evidence:['BSL sweep','Bearish displacement','MSS close','Bearish FVG','H4/H1 bearish structure'] };
  }
  return null;
}
async function sendBackgroundPush(candidate) {
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) throw new Error('VAPID keys are not configured');
  const subscriptions=await readSubscriptions(); if(!subscriptions.length) return;
  const payload=JSON.stringify({ title:`XAUUSD ${candidate.direction} WATCH`, body:`Entry zone ${candidate.entryLow}–${candidate.entryHigh} | SL ${candidate.sl} | TP1 ${candidate.tp1}. Candidate only — verify before trading.`, data:{ url: process.env.FRONTEND_URL || 'https://domog168.github.io/xauusd-trading-monitor/' }, tag:`xauusd-${candidate.direction}-${candidate.candleTime}` });
  const keep=[];
  for(const sub of subscriptions) { try { await webpush.sendNotification(sub, payload); keep.push(sub); } catch(e) { if(e.statusCode!==404&&e.statusCode!==410) keep.push(sub); } }
  await writeSubscriptions(keep);
}
async function runBackgroundScan() {
  if(backgroundScanBusy || !TOKEN) return;
  backgroundScanBusy=true;
  try {
    const [m15,m30,h1,h4]=await Promise.all(['M15','M30','H1','H4'].map(tf=>loadCandles(tf,250)));
    const b4=trendBias(h4.candles), b1=trendBias(h1.candles);
    let direction=(b4===b1 && (b4==='BUY'||b4==='SELL'))?b4:null;
    const m30s=direction?detectSetup(m30.candles, direction):null;
    const m15s=direction?detectSetup(m15.candles, direction):null;
    const candidate=(m30s&&m15s&&m30s.direction===m15s.direction)?m15s:null;
    backgroundState={enabled:true,lastScan:new Date().toISOString(),lastError:null,lastCandidate:candidate};
    if(candidate) {
      const key=`${candidate.direction}:${candidate.candleTime}`;
      const persistedKey=await redisCommand(['GET', ALERT_KEY]).catch(()=>null);
      if(key!==lastBackgroundAlertKey && key!==persistedKey) {
        const subs=await readSubscriptions();
        if(subs.length) { await sendBackgroundPush(candidate); await redisCommand(['SET', ALERT_KEY, key]); lastBackgroundAlertKey=key; }
      }
    }
  } catch(e) { backgroundState={...backgroundState,enabled:true,lastScan:new Date().toISOString(),lastError:e.message}; console.error('V48 background scan failed:',e.message); }
  finally { backgroundScanBusy=false; }
}

const server = http.createServer(async (req, res) => {
  const origin = (req.headers.origin || '').replace(/\/$/, '');
  const localOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  const originAllowed = !origin || ALLOWED_ORIGINS.includes(origin) || localOrigin;

  if (origin && originAllowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '86400');
  }

  if (req.method === 'OPTIONS') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    res.writeHead(204);
    return res.end();
  }

  const pathname = new URL(req.url || '/', 'http://localhost').pathname;

  if (req.method === 'GET' && STATIC[pathname]) {
    const [file, type] = STATIC[pathname];
    return fs.readFile(path.join(__dirname, file), (err, data) => {
      if (err) return sendJson(res, 404, { error: 'Not found' });
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
      res.end(data);
    });
  }

  if (pathname === '/health' && req.method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      service: 'oanda-xauusd-api',
      credentialsConfigured: Boolean(TOKEN && ACCOUNT_ID),
      environment: process.env.OANDA_ENV === 'live' ? 'live' : 'demo'
    });
  }

  if (pathname === '/api/push-public-key' && req.method === 'GET') {
    if (!VAPID_PUBLIC) return sendJson(res, 503, { error: 'Push notifications are not configured on backend.' });
    return sendJson(res, 200, { publicKey: VAPID_PUBLIC });
  }
  if (pathname === '/api/push-subscribe' && req.method === 'POST') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    if (!VAPID_PUBLIC || !VAPID_PRIVATE || !REDIS_URL || !REDIS_TOKEN) return sendJson(res, 503, { error: 'Push backend setup incomplete. Configure VAPID and Upstash Redis.' });
    try {
      const body=await jsonBody(req); const sub=body.subscription;
      if(!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) return sendJson(res,400,{error:'Invalid push subscription'});
      const items=await readSubscriptions(); const next=items.filter(x=>x.endpoint!==sub.endpoint); next.push(sub); await writeSubscriptions(next);
      return sendJson(res,201,{ok:true,subscribed:true});
    } catch(e) { return sendJson(res,500,{error:e.message}); }
  }
  if (pathname === '/api/background-scanner-status' && req.method === 'GET') {
    return sendJson(res,200,{...backgroundState,subscriptionsConfigured:Boolean(VAPID_PUBLIC&&VAPID_PRIVATE&&REDIS_URL&&REDIS_TOKEN)});
  }

  if (pathname === '/api/oanda-history' && req.method === 'GET') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    if (rateLimited(req)) return sendJson(res, 429, { error: 'Too many requests. Please slow down.' }, { 'Retry-After': '30' });
    if (!TOKEN) return sendJson(res, 503, { error: 'OANDA_TOKEN is not configured in Render Environment.' });
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const granularity = url.searchParams.get('granularity') || 'M15';
      const count = Number(url.searchParams.get('count') || 1000);
      if (!CANDLE_GRANULARITIES.includes(granularity)) return sendJson(res, 400, { error: 'granularity must be M15, M30, H1, or H4.' });
      if (!Number.isInteger(count) || count < 100 || count > 2000) return sendJson(res, 400, { error: 'count must be an integer from 100 to 2000.' });
      const result = await loadCandles(granularity, count);
      return sendJson(res, 200, { instrument: 'XAU_USD', source: 'OANDA', fetchedAt: new Date().toISOString(), ...result });
    } catch (error) {
      return sendJson(res, error.status || 502, { error: error.message || 'OANDA historical candles unavailable.' });
    }
  }

  if (pathname === '/api/oanda-candles' && req.method === 'GET') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    if (rateLimited(req)) return sendJson(res, 429, { error: 'Too many requests. Please slow down.' }, { 'Retry-After': '30' });
    if (!TOKEN) return sendJson(res, 503, { error: 'OANDA_TOKEN is not configured in Render Environment.' });
    try {
      const requested = (new URL(req.url || '/', 'http://localhost').searchParams.get('timeframes') || 'M15,M30,H1,H4')
        .split(',').map(v => v.trim()).filter(Boolean);
      const unique = [...new Set(requested)];
      if (!unique.length || unique.some(v => !CANDLE_GRANULARITIES.includes(v))) {
        return sendJson(res, 400, { error: 'timeframes must contain M15, M30, H1, or H4.' });
      }
      const results = await Promise.all(unique.map(loadCandles));
      return sendJson(res, 200, { instrument: 'XAU_USD', source: 'OANDA', fetchedAt: new Date().toISOString(), timeframes: results });
    } catch (error) {
      return sendJson(res, error.status || 502, { error: error.message || 'OANDA candle feed unavailable.' });
    }
  }

  if (pathname !== '/api/oanda-price' || req.method !== 'GET') {
    return sendJson(res, 404, { error: 'Not found' });
  }

  if (!originAllowed) {
    return sendJson(res, 403, { error: 'Origin not allowed' });
  }

  if (rateLimited(req)) {
    return sendJson(res, 429, { error: 'Too many requests. Please slow down.' }, { 'Retry-After': '30' });
  }

  if (!TOKEN || !ACCOUNT_ID) {
    return sendJson(res, 503, {
      error: 'OANDA credentials are not configured. Set OANDA_TOKEN and OANDA_ACCOUNT_ID in Render Environment.'
    });
  }

  try {
    return sendJson(res, 200, await getPrice());
  } catch (error) {
    return sendJson(res, error.status || 502, { error: error.message || 'OANDA price feed unavailable.' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`OANDA API service listening on ${PORT}`);
  console.log(`Allowed browser origins: ${ALLOWED_ORIGINS.join(', ') || '(none configured)'}`);
  if (TOKEN) { backgroundState.enabled=true; runBackgroundScan(); setInterval(runBackgroundScan, SCAN_INTERVAL_MS).unref(); console.log('V48 background scanner scheduled every 60 seconds.'); }
});
