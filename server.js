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
const RATE_LIMIT = 300; // V55.5: PC + phone + several tabs poll price every 2 s each
const CANDLE_RATE_LIMIT = 60; // Dedicated OANDA candle endpoint limit per IP / minute.
const hits = new Map();
const candleHits = new Map();
setInterval(() => { hits.clear(); candleHits.clear(); }, 60000).unref();
function requestIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
}
function rateLimited(req) {
  const ip = requestIp(req);
  const count = (hits.get(ip) || 0) + 1;
  hits.set(ip, count);
  return count > RATE_LIMIT;
}
function candleRateLimited(req) {
  const ip = requestIp(req);
  const count = (candleHits.get(ip) || 0) + 1;
  candleHits.set(ip, count);
  return count > CANDLE_RATE_LIMIT;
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
function pivotLevels(candles, side, left=2, right=2) {
  const out=[];
  for(let i=left;i<candles.length-right;i++){
    const x=candles[i]; let ok=true;
    for(let j=i-left;j<=i+right;j++){ if(j===i) continue; if(side==='high' ? candles[j].high>=x.high : candles[j].low<=x.low){ok=false;break;} }
    if(ok) out.push({price:side==='high'?x.high:x.low,index:i,time:x.time});
  }
  return out;
}
function detectSetup(candles, direction, opposingCandles=[]) {
  const a=confirmedCandles(candles); if(a.length<80) return null;
  const n=a.length, last=a[n-1];
  // Find a recent wick sweep of a confirmed liquidity pool, then require later events in order.
  let sweep=null, sweepIndex=-1;
  for(let i=Math.max(25,n-18);i<n-5;i++){
    const prior=a.slice(Math.max(0,i-20),i); if(prior.length<12) continue;
    const hi=Math.max(...prior.map(c=>c.high)), lo=Math.min(...prior.map(c=>c.low)), x=a[i];
    if(direction==='BUY' && x.low<lo && x.close>lo){sweep={level:lo,extreme:x.low,time:x.time};sweepIndex=i;}
    if(direction==='SELL' && x.high>hi && x.close<hi){sweep={level:hi,extreme:x.high,time:x.time};sweepIndex=i;}
  }
  if(!sweep) return null;
  const base=a.slice(Math.max(0,sweepIndex-25),sweepIndex+1);
  const structureRef=direction==='BUY'?Math.max(...base.map(c=>c.high)):Math.min(...base.map(c=>c.low));
  const priorBodies=a.slice(Math.max(0,sweepIndex-30),sweepIndex).map(c=>Math.abs(c.close-c.open));
  const avgBody=priorBodies.reduce((x,y)=>x+y,0)/Math.max(1,priorBodies.length);
  let displacementIndex=-1;
  for(let i=sweepIndex+1;i<n-2;i++){
    const x=a[i], range=Math.max(1e-8,x.high-x.low), body=Math.abs(x.close-x.open);
    const aligned=direction==='BUY'?x.close>x.open&&x.close>x.low+range*.75:x.close<x.open&&x.close<x.low+range*.25;
    if(aligned&&body>=avgBody*1.35&&body/range>=.55){displacementIndex=i;break;}
  }
  if(displacementIndex<0) return null;
  let mssIndex=-1;
  for(let i=displacementIndex;i<n-2;i++){
    if(direction==='BUY'?a[i].close>structureRef:a[i].close<structureRef){mssIndex=i;break;}
  }
  if(mssIndex<0) return null;
  // Require a 3-candle imbalance formed after displacement/MSS and not fully filled by later closes.
  let fvg=null;
  for(let i=Math.max(2,mssIndex);i<n;i++){
    const left=a[i-2], right=a[i];
    if(direction==='BUY'&&left.high<right.low) fvg={low:left.high,high:right.low,index:i,time:right.time};
    if(direction==='SELL'&&left.low>right.high) fvg={low:right.high,high:left.low,index:i,time:right.time};
  }
  if(!fvg) return null;
  const later=a.slice(fvg.index+1);
  const mitigated=direction==='BUY'?later.some(c=>c.low<=fvg.low):later.some(c=>c.high>=fvg.high);
  const filled=direction==='BUY'?later.some(c=>c.low<=fvg.low):later.some(c=>c.high>=fvg.high);
  if(filled) return null;
  // Entry is the midpoint of the active FVG; normalize zone bounds for both directions.
  const entry=(fvg.low+fvg.high)/2;
  const sl=direction==='BUY'?Math.min(sweep.extreme,...a.slice(sweepIndex,displacementIndex+1).map(c=>c.low))-0.05:Math.max(sweep.extreme,...a.slice(sweepIndex,displacementIndex+1).map(c=>c.high))+0.05;
  const risk=Math.abs(entry-sl);
  if(!(risk>0) || Number(risk.toFixed(2))>=15) return null;
  // TP must be based on a real opposing liquidity pool, not a synthetic 1.5R projection.
  const pools=[];
  for(const cs of [a,...opposingCandles.map(confirmedCandles)]){
    if(!cs||cs.length<15) continue;
    const ps=pivotLevels(cs,direction==='BUY'?'high':'low',2,2);
    for(const x of ps){ if(direction==='BUY'&&x.price>entry&&x.price>last.close) pools.push(x.price); if(direction==='SELL'&&x.price<entry&&x.price<last.close) pools.push(x.price); }
  }
  const target= pools.length ? (direction==='BUY'?Math.min(...pools):Math.max(...pools)) : null;
  if(!Number.isFinite(target)) return null;
  const reward=Math.abs(target-entry), rr=reward/risk;
  if(rr<1.5) return null;
  const low=Number(Math.min(fvg.low,fvg.high).toFixed(3)), high=Number(Math.max(fvg.low,fvg.high).toFixed(3));
  return {direction,entryLow:low,entryHigh:high,entry:Number(entry.toFixed(3)),sl:Number(sl.toFixed(3)),tp1:Number(target.toFixed(3)),risk:Number(risk.toFixed(3)),rr:Number(rr.toFixed(2)),candleTime:a[mssIndex].time,sweepTime:sweep.time,fvgStatus:mitigated?'PARTIALLY_MITIGATED':'FRESH',evidence:['Liquidity wick sweep','Post-sweep displacement','MSS candle close','Post-MSS unfilled FVG','Opposing liquidity TP','H4/H1 aligned structure']};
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
    const opposing=[h1.candles,h4.candles];
    const m30s=direction?detectSetup(m30.candles, direction, opposing):null;
    const m15s=direction?detectSetup(m15.candles, direction, opposing):null;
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

// ===== V51 server-side trade monitor =====================================
// The browser sends the current signal to /api/active-trade. This watcher then
// checks OANDA Bid/Ask every 15 s and pushes ENTRY / SL / TP / 1R alerts even
// when the web app is closed. Logic mirrors updateActiveTradeMonitor() in index.html.
const TRADE_KEY = 'xauusd:v51:active-trade';
const SIGNAL_STATE_KEY = 'xauusd:v55:shared-signal-state';
let sharedSignalState = null;
async function loadSharedSignalState() {
  if (!redisReady()) return;
  try { const raw = await redisCommand(['GET', SIGNAL_STATE_KEY]); if (raw) { const value = JSON.parse(raw); if (value && ['BUY','SELL'].includes(value.direction)) sharedSignalState = value; } }
  catch (e) { console.error('V55 shared signal load failed:', e.message); }
}
async function persistSharedSignalState() {
  if (!redisReady()) throw new Error('Upstash Redis is not configured');
  if (sharedSignalState) await redisCommand(['SET', SIGNAL_STATE_KEY, JSON.stringify(sharedSignalState)]);
  else await redisCommand(['DEL', SIGNAL_STATE_KEY]);
}
function sanitizeSharedSignal(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const direction = String(raw.direction || '').toUpperCase();
  const entry = num(raw.entry), sl = num(raw.sl), tp = num(raw.tp);
  const setupType = String(raw.setupType || '').toUpperCase();
  const allowedTypes = direction === 'BUY' ? ['BUY_LIMIT','BUY_MARKET'] : ['SELL_LIMIT','SELL_MARKET'];
  if (!['BUY','SELL'].includes(direction) || !allowedTypes.includes(setupType) || ![entry,sl,tp].every(x => Number.isFinite(x) && x > 0)) return null;
  if (direction === 'BUY' ? !(sl < entry && tp > entry) : !(sl > entry && tp < entry)) return null;
  const riskUsd = Math.abs(entry - sl); // XAUUSD: 0.01 lot x 100 oz = $1 per $1.00 move
  const rr = Math.abs(tp - entry) / riskUsd;
  if (!(riskUsd > 0 && Number(riskUsd.toFixed(2)) < 15) || !(rr >= 1.5)) return null;
  const poiFreshness = String(raw.poiFreshness || 'UNKNOWN').toUpperCase();
  if (!['FRESH_UNMITIGATED','PARTIALLY_MITIGATED','MITIGATED','INVALIDATED','UNKNOWN'].includes(poiFreshness)) return null;
  // Pending limits must always be anchored to a verifiably fresh, unmitigated POI.
  // Market entries with UNKNOWN/partial freshness are only considered by the frontend
  // after its separate confirmed retest + trigger + MSS + displacement validation.
  if (setupType.endsWith('_LIMIT') && poiFreshness !== 'FRESH_UNMITIGATED') return null;
  if (['MITIGATED','INVALIDATED'].includes(poiFreshness)) return null;
  const poiLow = raw.poiLow === null || raw.poiLow === undefined || raw.poiLow === '' ? null : num(raw.poiLow);
  const poiHigh = raw.poiHigh === null || raw.poiHigh === undefined || raw.poiHigh === '' ? null : num(raw.poiHigh);
  if (poiLow !== null && poiHigh !== null && Number.isFinite(poiLow) && Number.isFinite(poiHigh) && poiHigh <= poiLow) return null;
  const flowEvidence = raw.flowEvidence && typeof raw.flowEvidence === 'object' ? {
    timeframe: String(raw.flowEvidence.timeframe || '').toUpperCase(),
    mssTime: String(raw.flowEvidence.mssTime || ''),
    displacement: raw.flowEvidence.displacement === true,
    mss: raw.flowEvidence.mss === true,
    freshPoi: raw.flowEvidence.freshPoi === true,
    complete: raw.flowEvidence.complete === true,
    invalidationClose: raw.flowEvidence.invalidationClose === true,
    close: raw.flowEvidence.close !== null && raw.flowEvidence.close !== undefined && raw.flowEvidence.close !== '' && Number.isFinite(Number(raw.flowEvidence.close)) ? Number(raw.flowEvidence.close) : null,
    candleTime: String(raw.flowEvidence.candleTime || '').slice(0,80)
  } : null;
  return { direction, setupType, tradeStyle: String(raw.tradeStyle || '').slice(0,40),
    activeOrderFlow: String(raw.activeOrderFlow || '').slice(0,1200), poiFreshness,
    poiLow: poiLow !== null && Number.isFinite(poiLow) ? poiLow : null, poiHigh: poiHigh !== null && Number.isFinite(poiHigh) ? poiHigh : null,
    invalidationLevel: Number.isFinite(num(raw.invalidationLevel)) && num(raw.invalidationLevel) > 0 ? num(raw.invalidationLevel) : sl,
    entry, sl, tp, riskUsd: Number(riskUsd.toFixed(2)), rr: Number(rr.toFixed(2)),
    flowChangeConfirmed: raw.flowChangeConfirmed === true, flowEvidence,
    validated: raw.validated === true, at: new Date().toISOString(),
    dirSince: sharedSignalState && sharedSignalState.direction === direction ? (sharedSignalState.dirSince || sharedSignalState.at) : new Date().toISOString(),
    price: raw.price !== null && raw.price !== undefined && raw.price !== '' && Number.isFinite(Number(raw.price)) ? Number(raw.price) : null,
    candleTime: String(raw.candleTime || '').slice(0,80), version: 2 };
}
const TRADE_WATCH_MS = 15000;
const STATE_RANK = { NONE: 0, WAITING: 1, ACTIVE: 2, STOPPED: 3, TARGET: 3, EXPIRED: 3 };
const PENDING_EXPIRY_MS = Math.max(1, Number(process.env.PENDING_EXPIRY_HOURS || 24)) * 3600000; // unfilled LIMIT expires
const API_SECRET = process.env.API_SECRET || ''; // optional shared secret for /api/active-trade
let serverTrade = null;
let tradeWatchBusy = false;
let tradeWatchState = { enabled: false, lastCheck: null, lastError: null, lastEvent: null };
const redisReady = () => Boolean(REDIS_URL && REDIS_TOKEN);
const num = v => Number(String(v ?? '').replace(/,/g, ''));
function tradeTag(id, key) { let h = 5381; for (const ch of String(id)) h = ((h << 5) + h + ch.charCodeAt(0)) >>> 0; return `xauusd-${h.toString(36)}-${key}`; }
async function persistTrade() {
  if (!redisReady()) return;
  try { if (serverTrade) await redisCommand(['SET', TRADE_KEY, JSON.stringify(serverTrade)]); else await redisCommand(['DEL', TRADE_KEY]); }
  catch (e) { console.error('V51 persist trade failed:', e.message); }
}
async function loadTradeFromRedis() {
  if (!redisReady()) return;
  try { const raw = await redisCommand(['GET', TRADE_KEY]); if (raw) serverTrade = JSON.parse(raw); } catch (e) { console.error('V51 load trade failed:', e.message); }
}
function sanitizeTrade(t) {
  if (!t || typeof t !== 'object') return null;
  const direction = String(t.direction || '').toUpperCase();
  const entry = num(t.entry), sl = num(t.sl), tp = num(t.tp), lot = num(t.lot), contract = num(t.contract);
  if (!['BUY', 'SELL'].includes(direction) || ![entry, sl, tp, lot, contract].every(x => Number.isFinite(x) && x > 0)) return null;
  const isBuy = direction === 'BUY';
  if (isBuy ? !(sl < entry && tp > entry) : !(sl > entry && tp < entry)) return null;
  const state = Object.hasOwn(STATE_RANK, t.state) ? t.state : 'WAITING';
  const f = t.flags || {};
  return {
    id: String(t.id || `${direction}|${entry}|${sl}|${tp}`).slice(0, 200),
    direction, setupType: String(t.setupType || '').toUpperCase().slice(0, 20),
    entry, sl, tp, lot, contract, state: state === 'NONE' ? 'WAITING' : state,
    finalPnl: Number.isFinite(Number(t.finalPnl)) ? Number(t.finalPnl) : null,
    flags: { entry: !!f.entry, sl: !!f.sl, tp: !!f.tp, be: !!f.be, inv: !!f.inv },
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
  };
}
function mergeTrade(incoming) {
  // Same trade: never move the state backwards (server may already know entry/SL/TP was hit).
  if (serverTrade && serverTrade.id === incoming.id) {
    const keepServer = STATE_RANK[serverTrade.state] > STATE_RANK[incoming.state];
    return {
      ...incoming,
      state: keepServer ? serverTrade.state : incoming.state,
      finalPnl: keepServer ? serverTrade.finalPnl : (incoming.finalPnl ?? serverTrade.finalPnl),
      createdAt: serverTrade.createdAt || incoming.createdAt,
      flags: {
        entry: serverTrade.flags.entry || incoming.flags.entry, sl: serverTrade.flags.sl || incoming.flags.sl,
        tp: serverTrade.flags.tp || incoming.flags.tp, be: serverTrade.flags.be || incoming.flags.be,
        inv: serverTrade.flags.inv || incoming.flags.inv
      }
    };
  }
  return incoming;
}
async function pushToAll(title, body, tag) {
  if (!VAPID_PUBLIC || !VAPID_PRIVATE || !redisReady()) return 0;
  const subs = await readSubscriptions(); if (!subs.length) return 0;
  const payload = JSON.stringify({ title, body, tag, requireInteraction: true, data: { url: process.env.FRONTEND_URL || 'https://domog168.github.io/xauusd-trading-monitor/' } });
  let sent = 0; const keep = [];
  for (const sub of subs) {
    try { await webpush.sendNotification(sub, payload, { TTL: 3600, urgency: 'high' }); sent++; keep.push(sub); }
    catch (e) { if (e.statusCode !== 404 && e.statusCode !== 410) keep.push(sub); }
  }
  if (keep.length !== subs.length) await writeSubscriptions(keep).catch(() => {});
  return sent;
}
async function entryTouchedSince(t, isBuy) {
  // BUY LIMIT fills on Ask (candle low), SELL LIMIT on Bid (candle high).
  const from = encodeURIComponent(t.createdAt || new Date(Date.now() - 3600000).toISOString());
  const comp = isBuy ? 'A' : 'B';
  const r = await fetch(`${HOST}/v3/instruments/XAU_USD/candles?granularity=M5&price=${comp}&count=500&from=${from}`, {
    headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/json' }, signal: AbortSignal.timeout(10000)
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.errorMessage || `OANDA M5 HTTP ${r.status}`);
  const side = isBuy ? 'ask' : 'bid';
  return (body.candles || []).some(c => { const x = c[side]; if (!x) return false; return isBuy ? Number(x.l) <= t.entry : Number(x.h) >= t.entry; });
}
async function watchActiveTrade() {
  const t = serverTrade;
  if (tradeWatchBusy || !t || !TOKEN || !ACCOUNT_ID) return;
  if (t.state === 'STOPPED' || t.state === 'TARGET' || t.state === 'EXPIRED') return;
  tradeWatchBusy = true;
  try {
    const p = await getPrice();
    if (!serverTrade || serverTrade.id !== t.id) return; // replaced while fetching
    const isBuy = t.direction === 'BUY';
    const isMarket = t.setupType.endsWith('_MARKET');
    const entryTrigger = isBuy ? p.ask : p.bid;   // pending BUY fills on Ask, SELL on Bid
    const closePrice = isBuy ? p.bid : p.ask;     // open position marked to close side
    const events = [];
    // V52: a pending LIMIT that is never filled must not wait forever.
    if (t.state === 'WAITING' && !isMarket) {
      const ranToTP = isBuy ? p.bid >= t.tp : p.ask <= t.tp;      // price left without (visibly) filling
      const age = Date.now() - Date.parse(t.createdAt || t.updatedAt || new Date().toISOString());
      const expired = age > PENDING_EXPIRY_MS;
      if (ranToTP || expired) {
        // Ticks are 15 s apart, so a quick wick through Entry could be missed. Check M5 candles since the signal.
        const filledEarlier = await entryTouchedSince(t, isBuy).catch(() => false);
        if (filledEarlier) {
          t.state = 'ACTIVE';
          if (!t.flags.entry) { t.flags.entry = true; events.push(['entry', 'XAUUSD ENTRY HIT', `${t.direction} LIMIT ${t.entry.toFixed(2)} was touched earlier (wick). Trade is ACTIVE — check your broker.`]); }
        } else {
          t.state = 'EXPIRED';
          const why = ranToTP
            ? `Price reached TP ${t.tp.toFixed(2)} without filling the LIMIT (${t.entry.toFixed(2)}). Setup missed — do not chase.`
            : `LIMIT ${t.entry.toFixed(2)} not filled within ${Math.round(PENDING_EXPIRY_MS / 3600000)}h. Setup expired.`;
          if (!t.flags.inv) { t.flags.inv = true; events.push(['inv', 'XAUUSD SETUP CANCELLED', why]); }
        }
      }
    }
    if (t.state === 'WAITING' && !isMarket && (isBuy ? entryTrigger <= t.entry : entryTrigger >= t.entry)) {
      t.state = 'ACTIVE';
      if (!t.flags.entry) { t.flags.entry = true; events.push(['entry', 'XAUUSD ENTRY HIT', `${t.direction} Entry ${t.entry.toFixed(2)} hit at ${entryTrigger.toFixed(2)}. Trade is now ACTIVE.`]); }
    }
    if (t.state === 'ACTIVE') {
      const pnl = (isBuy ? closePrice - t.entry : t.entry - closePrice) * t.lot * t.contract;
      const hitSL = isBuy ? closePrice <= t.sl : closePrice >= t.sl;
      const hitTP = isBuy ? closePrice >= t.tp : closePrice <= t.tp;
      if (hitSL) {
        t.state = 'STOPPED'; t.finalPnl = pnl;
        if (!t.flags.sl) { t.flags.sl = true; events.push(['sl', 'XAUUSD STOP LOSS', `SL touched at ${closePrice.toFixed(2)}. Estimated P/L ${pnl.toFixed(2)} USD.`]); }
      } else if (hitTP) {
        t.state = 'TARGET'; t.finalPnl = pnl;
        if (!t.flags.tp) { t.flags.tp = true; events.push(['tp', 'XAUUSD TAKE PROFIT', `TP touched at ${closePrice.toFixed(2)}. Estimated P/L ${pnl.toFixed(2)} USD.`]); }
      } else if (!t.flags.be && (isBuy ? closePrice - t.entry : t.entry - closePrice) >= Math.abs(t.entry - t.sl)) {
        t.flags.be = true;
        events.push(['be', 'XAUUSD MOVE TO BE', `Price reached 1R. Consider moving SL to breakeven (${t.entry.toFixed(2)}).`]);
      }
    }
    tradeWatchState = { enabled: true, lastCheck: new Date().toISOString(), lastError: null, lastEvent: tradeWatchState.lastEvent };
    if (events.length) {
      t.updatedAt = new Date().toISOString();
      await persistTrade(); // persist first so a restart cannot re-send the same alert
      for (const [key, title, body] of events) {
        const sent = await pushToAll(title, body, tradeTag(t.id, key));
        tradeWatchState.lastEvent = { key, at: new Date().toISOString(), sent };
        console.log(`V51 trade event ${key}: pushed to ${sent} device(s)`);
      }
    }
  } catch (e) {
    tradeWatchState = { ...tradeWatchState, enabled: true, lastCheck: new Date().toISOString(), lastError: e.message };
    console.error('V51 trade watch failed:', e.message);
  } finally { tradeWatchBusy = false; }
}

// ===== V54 watch-level alert ===============================================
// NOT a trade signal: when price reaches a level where a structurally valid plan would fit the $ cap,
// push "re-run the analysis". The browser registers/clears the level after every analysis.
const WATCH_KEY = 'xauusd:v54:watch-level';
const WATCH_EXPIRY_MS = Math.max(1, Number(process.env.WATCH_EXPIRY_HOURS || 12)) * 3600000;
const WATCH_BUFFER = Number(process.env.WATCH_BUFFER_USD || 1.5);   // alert when price is within this many $ of the level
let serverWatch = null;
let watchBusy = false;
async function persistWatch() {
  if (!redisReady()) return;
  try { if (serverWatch) await redisCommand(['SET', WATCH_KEY, JSON.stringify(serverWatch)]); else await redisCommand(['DEL', WATCH_KEY]); }
  catch (e) { console.error('V54 persist watch failed:', e.message); }
}
async function loadWatchFromRedis() {
  if (!redisReady()) return;
  try { const raw = await redisCommand(['GET', WATCH_KEY]); if (raw) serverWatch = JSON.parse(raw); } catch (e) { console.error('V54 load watch failed:', e.message); }
}
function sanitizeWatch(w) {
  if (!w || typeof w !== 'object') return null;
  const direction = String(w.direction || '').toUpperCase();
  const level = num(w.level), sl = num(w.sl), tp = num(w.tp);
  if (!['BUY', 'SELL'].includes(direction) || ![level, sl, tp].every(x => Number.isFinite(x) && x > 0)) return null;
  const isBuy = direction === 'BUY';
  if (isBuy ? !(sl < level && tp > level) : !(sl > level && tp < level)) return null;
  return { id: `${direction}|${level}|${sl}|${tp}`, direction, level, sl, tp, shifted: !!w.shifted, riskUsd: num(w.riskUsd) || null,
    state: 'WATCHING', armed: false, createdAt: new Date().toISOString() };
}
async function watchLevel() {
  const w = serverWatch;
  if (watchBusy || !w || !TOKEN || !ACCOUNT_ID || w.state === 'TRIGGERED') return;
  watchBusy = true;
  try {
    const p = await getPrice();
    if (!serverWatch || serverWatch.id !== w.id) return;
    const isBuy = w.direction === 'BUY';
    const px = isBuy ? p.ask : p.bid;
    const age = Date.now() - Date.parse(w.createdAt);
    const brokeSL = isBuy ? p.bid <= w.sl : p.ask >= w.sl;
    if (age > WATCH_EXPIRY_MS || brokeSL) { serverWatch = null; await persistWatch(); console.log(`V54 watch cleared (${brokeSL ? 'SL level broken' : 'expired'})`); return; }
    const within = isBuy ? px <= w.level + WATCH_BUFFER : px >= w.level - WATCH_BUFFER;
    const far = isBuy ? px > w.level + WATCH_BUFFER + 3 : px < w.level - WATCH_BUFFER - 3;
    if (!w.armed && far) { w.armed = true; await persistWatch(); }   // only alert when price ARRIVES, not when it is already there
    if (w.armed && within) {
      w.state = 'TRIGGERED'; await persistWatch();
      const body = `${w.direction} watch level ${w.level.toFixed(2)} reached (price ${px.toFixed(2)}). SL anchor ${w.sl.toFixed(2)}${w.riskUsd ? `, risk about $${w.riskUsd}` : ''}, TP ${w.tp.toFixed(2)}. This is NOT a signal. Open the app and run a new analysis.${w.shifted ? ' Level is deeper than the original entry so the loss fits your cap; confirm it is still inside a valid FVG/OB.' : ''}`;
      const sent = await pushToAll('XAUUSD WATCH LEVEL REACHED', body, tradeTag(w.id, 'watch'));
      console.log(`V54 watch level reached: pushed to ${sent} device(s)`);
    }
  } catch (e) { console.error('V54 watch failed:', e.message); }
  finally { watchBusy = false; }
}

const server = http.createServer(async (req, res) => {
  const origin = (req.headers.origin || '').replace(/\/$/, '');
  const localOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  const originAllowed = !origin || ALLOWED_ORIGINS.includes(origin) || localOrigin;

  if (origin && originAllowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Api-Secret');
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
  if (pathname === '/api/push-test' && req.method === 'POST') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    if (!VAPID_PUBLIC || !VAPID_PRIVATE || !REDIS_URL || !REDIS_TOKEN) return sendJson(res, 503, { error: 'Push backend setup incomplete.' });
    try {
      const subscriptions=await readSubscriptions();
      if(!subscriptions.length) return sendJson(res, 409, {ok:false,error:'No saved push subscriptions. Enable Background Alerts first.'});
      const payload=JSON.stringify({title:'XAUUSD Push Test',body:'Background Push Notification is working. This is a test, not a trade signal.',data:{url:process.env.FRONTEND_URL||'https://domog168.github.io/xauusd-trading-monitor/'},tag:'xauusd-push-test'});
      let sent=0,failed=0; const keep=[];
      for(const sub of subscriptions){try{await webpush.sendNotification(sub,payload);sent++;keep.push(sub);}catch(e){failed++;if(e.statusCode!==404&&e.statusCode!==410)keep.push(sub);}}
      await writeSubscriptions(keep);
      return sendJson(res,200,{ok:sent>0,sent,failed,subscriptions:keep.length});
    } catch(e) { return sendJson(res,500,{ok:false,error:e.message}); }
  }

  if (pathname === '/api/signal-state') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    if (API_SECRET && req.headers['x-api-secret'] !== API_SECRET) return sendJson(res, 401, { error: 'Invalid API secret' });
    if (rateLimited(req)) return sendJson(res, 429, { error: 'Too many requests.' }, { 'Retry-After': '30' });
    if (req.method === 'GET') {
      if (!redisReady()) return sendJson(res, 503, { ok: false, redisConfigured: false, state: sharedSignalState, error: 'Upstash Redis is not configured; cross-device persistence is unavailable.' });
      try { if (!sharedSignalState) await loadSharedSignalState(); return sendJson(res, 200, { ok: true, redisConfigured: true, state: sharedSignalState }); }
      catch (e) { return sendJson(res, 503, { ok: false, redisConfigured: true, error: 'Could not read shared signal state.' }); }
    }
    if (req.method === 'POST') {
      if (!redisReady()) return sendJson(res, 503, { ok: false, redisConfigured: false, error: 'Upstash Redis is not configured; signal was not saved to the server.' });
      try {
        const body = await jsonBody(req, 5000);
        if (body.clear === true) { sharedSignalState = null; await persistSharedSignalState(); return sendJson(res, 200, { ok: true, state: null, cleared: true }); }
        const incoming = sanitizeSharedSignal(body.signal);
        if (!incoming) return sendJson(res, 400, { ok: false, error: 'Invalid signal state: require matching order type, fresh LIMIT POI, structural SL risk < $15, and R:R >= 1:1.5.' });
        if (!sharedSignalState) await loadSharedSignalState();
        const previous = sharedSignalState;
        if (previous) {
          const px = incoming.price === null ? NaN : Number(incoming.price);
          const invalidation = Number(previous.invalidationLevel || previous.sl);
          const ev = incoming.flowEvidence;
          const closeAfterPrior = ev && ev.invalidationClose && ['M15','M30'].includes(ev.timeframe) && Number.isFinite(ev.close) && Number.isFinite(Date.parse(ev.candleTime)) && Date.parse(ev.candleTime) > Date.parse(previous.at) && (previous.direction === 'BUY' ? ev.close < invalidation : ev.close > invalidation);
          const targetReached = Number.isFinite(px) && (previous.direction === 'BUY' ? px >= Number(previous.tp) : px <= Number(previous.tp));
          if (previous.direction === incoming.direction) {
            if (!closeAfterPrior && !targetReached) {
              // Flow lock: keep the original entry/SL/TP stable through small chart/candle changes.
              return sendJson(res, 200, { ok: true, redisConfigured: true, unchanged: true, state: previous });
            }
            incoming.dirSince = incoming.at;
          } else {
            // A target touch completes the old plan but does NOT by itself prove a reversal.
            // Opposite direction always needs a post-setup displacement/MSS sequence OR a
            // completed M15/M30 candle close beyond the prior structural invalidation.
            const ev = incoming.flowEvidence;
            const afterPrior = ev && Date.parse(ev.mssTime) > Date.parse(previous.dirSince || previous.at);
            const sequenceValid = incoming.flowChangeConfirmed && ev && ['M15','M30'].includes(ev.timeframe) && ev.complete && ev.displacement && ev.mss && ev.freshPoi && Number.isFinite(Date.parse(ev.mssTime)) && afterPrior;
            const closeValid = ev && ev.invalidationClose && ['M15','M30'].includes(ev.timeframe) && Number.isFinite(ev.close) && Number.isFinite(Date.parse(ev.candleTime)) && Date.parse(ev.candleTime) > Date.parse(previous.at) && (previous.direction === 'BUY' ? ev.close < Number(previous.invalidationLevel || previous.sl) : ev.close > Number(previous.invalidationLevel || previous.sl));
            if (!(sequenceValid || closeValid)) return sendJson(res, 409, { ok: false, blocked: true, state: previous, error: 'FLOW_LOCK: opposite direction requires a new post-setup M15/M30 displacement + MSS + fresh POI, or a completed candle close beyond invalidation.' });
            incoming.dirSince = incoming.at;
          }
        }
        sharedSignalState = incoming;
        await persistSharedSignalState();
        return sendJson(res, 200, { ok: true, redisConfigured: true, replaced: !!previous, state: sharedSignalState });
      } catch (e) { return sendJson(res, 503, { ok: false, error: 'Could not persist shared signal state.' }); }
    }
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  if (pathname === '/api/active-trade' || pathname === '/api/watch-level') {
    if (API_SECRET && req.method !== 'OPTIONS' && req.headers['x-api-secret'] !== API_SECRET) return sendJson(res, 401, { error: 'Invalid API secret' });
    if (rateLimited(req)) return sendJson(res, 429, { error: 'Too many requests.' }, { 'Retry-After': '30' });
  }
  if (pathname === '/api/active-trade' && req.method === 'GET') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    return sendJson(res, 200, { trade: serverTrade, watcher: tradeWatchState });
  }
  if (pathname === '/api/active-trade' && req.method === 'POST') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    try {
      const body = await jsonBody(req);
      if (body.clear || !body.trade) { serverTrade = null; await persistTrade(); return sendJson(res, 200, { ok: true, trade: null }); }
      const incoming = sanitizeTrade(body.trade);
      if (!incoming) return sendJson(res, 400, { error: 'Invalid trade (direction / entry / SL / TP / lot).' });
      serverTrade = mergeTrade(incoming);
      await persistTrade();
      watchActiveTrade(); // evaluate immediately instead of waiting for the next tick
      return sendJson(res, 200, { ok: true, trade: serverTrade });
    } catch (e) { return sendJson(res, 400, { error: e.message }); }
  }

  if (pathname === '/api/watch-level' && req.method === 'POST') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    try {
      const body = await jsonBody(req);
      if (body.clear || !body.watch) { if (serverWatch) { serverWatch = null; await persistWatch(); } return sendJson(res, 200, { ok: true, watch: null }); }
      const incoming = sanitizeWatch(body.watch);
      if (!incoming) return sendJson(res, 400, { error: 'Invalid watch level.' });
      if (!serverWatch || serverWatch.id !== incoming.id) { serverWatch = incoming; await persistWatch(); watchLevel(); }
      return sendJson(res, 200, { ok: true, watch: serverWatch });
    } catch (e) { return sendJson(res, 400, { error: e.message }); }
  }
  if (pathname === '/api/watch-level' && req.method === 'GET') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    return sendJson(res, 200, { watch: serverWatch });
  }
  if (pathname === '/api/background-scanner-status' && req.method === 'GET') {
    return sendJson(res,200,{...backgroundState,tradeWatcher:tradeWatchState,hasActiveTrade:Boolean(serverTrade),hasWatch:Boolean(serverWatch),subscriptionsConfigured:Boolean(VAPID_PUBLIC&&VAPID_PRIVATE&&REDIS_URL&&REDIS_TOKEN),pushConfigured:Boolean(VAPID_PUBLIC&&VAPID_PRIVATE),redisConfigured:Boolean(REDIS_URL&&REDIS_TOKEN),scanIntervalMs:SCAN_INTERVAL_MS});
  }

  if (pathname === '/api/oanda-history' && req.method === 'GET') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    if (rateLimited(req) || candleRateLimited(req)) return sendJson(res, 429, { error: 'Candle request rate limit reached. Please wait before retrying.' }, { 'Retry-After': '30' });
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
    if (rateLimited(req) || candleRateLimited(req)) return sendJson(res, 429, { error: 'Candle request rate limit reached. Please wait before retrying.' }, { 'Retry-After': '30' });
    if (!TOKEN) return sendJson(res, 503, { error: 'OANDA_TOKEN is not configured in Render Environment.' });
    try {
      const requested = (new URL(req.url || '/', 'http://localhost').searchParams.get('timeframes') || 'M15,M30,H1,H4')
        .split(',').map(v => v.trim()).filter(Boolean);
      const unique = [...new Set(requested)];
      if (!unique.length || unique.some(v => !CANDLE_GRANULARITIES.includes(v))) {
        return sendJson(res, 400, { error: 'timeframes must contain M15, M30, H1, or H4.' });
      }
      const count = Math.max(100, Math.min(1000, Number(new URL(req.url || '/', 'http://localhost').searchParams.get('count')) || 300));
      const results = await Promise.all(unique.map(tf => loadCandles(tf, count))); // V53: was loadCandles(tf, index) -> always 100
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
  if (TOKEN && ACCOUNT_ID) { tradeWatchState.enabled = true; Promise.all([loadTradeFromRedis(), loadWatchFromRedis(), loadSharedSignalState()]).then(() => { watchActiveTrade(); setInterval(() => { watchActiveTrade(); watchLevel(); }, TRADE_WATCH_MS).unref(); console.log('V51 trade watcher scheduled every 15 seconds.'); }); }
  if (TOKEN) { backgroundState.enabled=true; runBackgroundScan(); setInterval(runBackgroundScan, SCAN_INTERVAL_MS).unref(); console.log('V48 background scanner scheduled every 60 seconds.'); }
});
