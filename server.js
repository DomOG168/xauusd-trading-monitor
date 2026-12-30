// Secure OANDA XAUUSD price proxy + static host for Render.
// Keep OANDA_TOKEN and OANDA_ACCOUNT_ID in Render Environment Variables only.
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const webpush = require('web-push');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT || 10000);
const TOKEN = process.env.OANDA_TOKEN || '';
const ACCOUNT_ID = process.env.OANDA_ACCOUNT_ID || '';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGIN || '')
  .split(',')
  .map(value => value.trim().replace(/\/$/, ''))
  .filter(Boolean);

const HOST = process.env.OANDA_HOST || (process.env.OANDA_ENV === 'live'
  ? 'https://api-fxtrade.oanda.com'
  : 'https://api-fxpractice.oanda.com');

// Static files that may be served (whitelist only).
const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/config.js': ['config.js', 'application/javascript; charset=utf-8'],
  '/icon.png': ['icon.png', 'image/png']
};

// Price cache (1.5 s) with in-flight sharing, so many viewers cost one OANDA call.
const CACHE_MS = 1500;
let cache = { at: 0, payload: null };
let inflight = null;

// Simple per-IP rate limit: 120 requests / minute.
const RATE_LIMIT = 300; // V55.5: PC + phone + several tabs poll price every 2 s each
const CANDLE_RATE_LIMIT = 60;
// V57 ICT filters (Render env; defaults follow the ICT lessons)
const MIN_RR = Math.max(1.5, Number.isFinite(Number(process.env.MIN_RR || 1.5)) ? Number(process.env.MIN_RR || 1.5) : 1.5);
const MAX_RISK_PRICE = Math.min(15, Math.max(0.01, Number.isFinite(Number(process.env.MAX_RISK_PRICE || 15)) ? Number(process.env.MAX_RISK_PRICE || 15) : 15));   // hard ceiling for 0.01 lot
// V73.4 switches (defaults follow the ICT rules; set to 'false' / OFF to restore V73.3 behaviour).
const PD_HARD_GATE = process.env.PD_HARD_GATE === 'true';                          // V74.3: P/D is weighted context by default; opt-in hard gate only
const PROTECTED_SWING_SL = process.env.PROTECTED_SWING_SL !== 'false';           // SL beyond the latest H1/H4 protected swing
const HTF_BARRIER_MODE = (m => ['TRIM','BLOCK','OFF'].includes(m) ? m : 'TRIM')(String(process.env.HTF_BARRIER_MODE || 'TRIM').toUpperCase()); // opposing H1/H4 FVG/OB in the path to TP1
// V74.3: COUNTERTREND_MODE=AUTO validates counter-trend ideas with a 6-step checklist (OFF = WATCH only).
// P/D is weighted context by default, not a blind block. PD_HARD_GATE=true is an explicit legacy override.
// FLOW_GATE: order flow opposite to the trade (no confirmed shift) makes it non-executable.
const COUNTERTREND_MODE = String(process.env.COUNTERTREND_MODE || 'AUTO').toUpperCase() === 'OFF' ? 'OFF' : 'AUTO';
const FLOW_GATE = process.env.FLOW_GATE === 'true'; // Adaptive default: opposing flow is a weighted warning, not a universal hard block.
const PD_ADAPTIVE = process.env.PD_ADAPTIVE !== 'false';
// V74.13: a LIMIT is useless once price has already run most of the way to TP1 (the forward tracker calls it MISSED at MISSED_PROGRESS, 60%).
// A setup is "late" (WATCH, not a LIMIT) when price has already travelled more than MAX_ENTRY_PROGRESS of the entry->TP1 distance.
const MAX_ENTRY_PROGRESS = Math.min(1, Math.max(0.1, Number(process.env.MAX_ENTRY_PROGRESS || 0.35)));
const BACKTEST_SPREAD = Number(process.env.BACKTEST_SPREAD || 0.30); // XAUUSD spread in $ for backtest
const ALLOW_COUNTERTREND = process.env.ALLOW_COUNTERTREND === 'true'; // LEGACY (V74): no longer used; see COUNTERTREND_MODE
const REQUIRE_KILLZONE = process.env.REQUIRE_KILLZONE === 'true'; // Killzone is contextual by default, not a mandatory gate.   // push CONFIRMED only in London/NY killzone
const MIN_DISP_TICKVOL = Number(process.env.MIN_DISP_TICKVOL || 1.2); // displacement tick volume vs 20-candle average (0 = off)
const REQUIRE_SMT = process.env.REQUIRE_SMT === 'true';               // true = reversal needs XAU/XAG SMT divergence
// V59: ADAPTIVE = weighted confluence (A/B/C grades, trades every regime). STRICT = V58 hard filters.
const TRADE_MODE = (process.env.TRADE_MODE || 'ADAPTIVE').toUpperCase() === 'STRICT' ? 'STRICT' : 'ADAPTIVE';
const GRADE_A = Number(process.env.GRADE_A || 70);
const GRADE_B = Number(process.env.GRADE_B || 52); // V69: modestly widen Grade B discovery; hard structure/risk gates unchanged
const PUSH_WATCH = process.env.PUSH_WATCH !== 'false'; // V62: WATCH is pushed only when its score reaches Grade B
const ALERT_HISTORY_KEY = 'xauusd:alert-history';
const FRONTEND_URL_PUSH = process.env.FRONTEND_URL || 'https://domog168.github.io/xauusd-trading-monitor/';
let alertHistory = [];
const CANDLE_INSTRUMENTS = ['XAU_USD', 'XAG_USD'];
const SERVER_NEWS_EVENTS = (process.env.NEWS_EVENTS || '').split(',').map(x => Date.parse(x.trim())).filter(Number.isFinite); // Dedicated OANDA candle endpoint limit per IP / minute.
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

// V71.5: OANDA sometimes answers 429/502/503/504 for a moment (cold start, bursts). Retry with backoff.
const OANDA_RETRY_DELAYS = [500, 1500, 3500];
async function fetchWithRetry(url, options, timeoutMs = 12000) {
  let lastErr = null;
  for (let attempt = 0; attempt <= OANDA_RETRY_DELAYS.length; attempt++) {
    try {
      const r = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
      if (r.ok || ![429, 500, 502, 503, 504].includes(r.status) || attempt === OANDA_RETRY_DELAYS.length) return r;
      lastErr = new Error(`OANDA HTTP ${r.status}`); lastErr.status = r.status;
    } catch (e) { lastErr = e; if (attempt === OANDA_RETRY_DELAYS.length) throw e; }
    await new Promise(res => setTimeout(res, OANDA_RETRY_DELAYS[attempt]));
  }
  throw lastErr;
}
const candleCache = new Map();   // `${instrument}|${granularity}|${count}` -> { at, data }
const CANDLE_STALE_MAX_MS = Number(process.env.CANDLE_STALE_MAX_MINUTES || 10) * 60000;
function environmentValidation() {
  const numeric=['PORT','MIN_RR','MAX_RISK_PRICE','MAX_SPREAD','CANDLE_STALE_MAX_MINUTES','CALENDAR_REFRESH_MINUTES','CALENDAR_STALE_MINUTES'];
  const invalid=numeric.filter(k=>process.env[k]!==undefined&&(!Number.isFinite(Number(process.env[k]))||Number(process.env[k])<=0));
  const warnings=[];
  if(!TOKEN) warnings.push('OANDA_TOKEN is not configured');
  if(!ACCOUNT_ID) warnings.push('OANDA_ACCOUNT_ID is not configured');
  if(!ALLOWED_ORIGINS.length) warnings.push('ALLOWED_ORIGIN is empty');
  if(MIN_RR<1.5) warnings.push('MIN_RR is below required 1.5');
  if(MAX_RISK_PRICE>15) warnings.push('MAX_RISK_PRICE exceeds $15 ceiling');
  return {ok:invalid.length===0&&warnings.length===0,invalid,warnings,limits:{minRR:MIN_RR,maxRiskPrice:MAX_RISK_PRICE,maxSpread:MAX_SPREAD}};
}


async function loadPrice() {
  const endpoint = `${HOST}/v3/accounts/${encodeURIComponent(ACCOUNT_ID)}/pricing?instruments=XAU_USD`;
  const upstream = await fetchWithRetry(endpoint, {
    headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/json' }
  }, 10000);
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
async function loadCandles(granularity, count = 100, instrument = 'XAU_USD', internal = false) {
  if (!CANDLE_INSTRUMENTS.includes(instrument)) throw new Error('Unsupported instrument.');
  if (!CANDLE_GRANULARITIES.includes(granularity) && !(internal && granularity === 'M5')) {
    const err = new Error('Unsupported granularity. Use M15, M30, H1, or H4.');
    err.status = 400;
    throw err;
  }
  const safeCount = Math.max(100, Math.min(2000, Number(count) || 100));
  const endpoint = `${HOST}/v3/instruments/${instrument}/candles?granularity=${granularity}&count=${safeCount}&price=M`;
  const cacheKey = `${instrument}|${granularity}|${safeCount}`;
  // V71.5: retry transient errors; if OANDA stays down, serve the last good candles (flagged stale) for a few minutes.
  let upstream, body;
  try {
    upstream = await fetchWithRetry(endpoint, { headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/json' } }, 12000);
    body = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const err = new Error(body.errorMessage || body.message || `OANDA candles returned HTTP ${upstream.status}`);
      err.status = upstream.status;
      throw err;
    }
  } catch (err) {
    const hit = candleCache.get(cacheKey);
    if (hit && Date.now() - hit.at <= CANDLE_STALE_MAX_MS && (!err.status || err.status >= 429)) {
      return { ...hit.data, stale: true, staleAgeSec: Math.round((Date.now() - hit.at) / 1000), staleReason: err.message };
    }
    throw err;
  }
  const candles = (body.candles || []).map(c => ({
    time: c.time, complete: Boolean(c.complete),
    open: Number(c.mid?.o), high: Number(c.mid?.h), low: Number(c.mid?.l),
    close: Number(c.mid?.c), volume: Number(c.volume || 0)
  })).filter(c => [c.open,c.high,c.low,c.close].every(Number.isFinite));
  const intervalMs = ({ M5:5, M15:15, M30:30, H1:60, H4:240 }[granularity] || 15) * 60000;
  const latestMs = candles.length ? Date.parse(candles[candles.length-1].time) : NaN;
  const ageMs = Number.isFinite(latestMs) ? Date.now()-latestMs : Infinity;
  const stale = !candles.length || !Number.isFinite(latestMs) || ageMs < -intervalMs || ageMs > intervalMs*2.5;
  const result = { granularity, stale, candleAgeSec:Number.isFinite(ageMs)?Math.round(ageMs/1000):null,
    staleReason:stale?(!candles.length?'OANDA returned no valid candles':'Latest OANDA candle is outside the freshness window'):null, candles };
  if (stale) {
    const hit=candleCache.get(cacheKey);
    if (hit && Date.now()-hit.at<=CANDLE_STALE_MAX_MS) return {...hit.data,stale:true,staleAgeSec:Math.round((Date.now()-hit.at)/1000),staleReason:result.staleReason};
  }
  candleCache.set(cacheKey,{at:Date.now(),data:result});
  return result;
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
let backgroundState = { enabled: false, lastScan: null, lastError: null, lastCandidate: null, candidatePool: [], watchCandidatePool: [], detectionDiagnostics: [] };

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
function calcAtr(candles, period = 14) {
  const a=confirmedCandles(candles);
  if(a.length<period+1) return null;
  const trs=[];
  for(let i=a.length-period;i<a.length;i++) {
    const prev=a[i-1].close, c=a[i];
    trs.push(Math.max(c.high-c.low,Math.abs(c.high-prev),Math.abs(c.low-prev)));
  }
  const value=trs.reduce((sum,x)=>sum+x,0)/trs.length;
  return Number.isFinite(value)&&value>0?value:null;
}
// V59 SMC structure. Swing pivots (5/5) are VALID only after a pullback that trades through the pivot
// candle's opposite extreme. BOS = break with the trend, CHoCH = first break against it (candle CLOSE).
// V72.1: structural stop clearance accounts for normal spread and volatility.
// This is a buffer only; it never overrides MAX_RISK_PRICE (oversized risk is rejected).
function structuralStopBuffer(candles) {
  const atr=calcAtr(candles,14);
  const spread=Math.max(0,Number(process.env.MAX_SPREAD||1));
  return Number.isFinite(atr)&&atr>0 ? Math.max(0.05,spread*0.75,atr*0.08) : Math.max(0.05,spread*0.75);
}

function marketStructure(candles, swing=5) {
  const a=confirmedCandles(candles).slice(-200); if(a.length<40) return {trend:'UNKNOWN',lastEvent:null,swingHigh:null,swingLow:null};
  const n=a.length, pivots=[];
  for(let i=swing;i<n-swing;i++) {
    let isH=true,isL=true;
    for(let j=i-swing;j<=i+swing;j++){ if(j===i) continue; const left=j<i; if(left?a[j].high>=a[i].high:a[j].high>a[i].high) isH=false; if(left?a[j].low<=a[i].low:a[j].low<a[i].low) isL=false; }
    if(isH){ for(let k=i+1;k<Math.min(n,i+20);k++) if(a[k].low<a[i].low){pivots.push({side:'high',price:a[i].high,index:i,validAt:Math.max(k,i+swing)});break;} }
    if(isL){ for(let k=i+1;k<Math.min(n,i+20);k++) if(a[k].high>a[i].high){pivots.push({side:'low',price:a[i].low,index:i,validAt:Math.max(k,i+swing)});break;} }
  }
  let trend='NEUTRAL', hi=null, lo=null, lastEvent=null;
  for(let t=0;t<n;t++) {
    for(const p of pivots) if(p.validAt===t){ if(p.side==='high') hi={...p,broken:false}; else lo={...p,broken:false}; }
    const c=a[t];
    if(hi&&!hi.broken&&c.close>hi.price){ lastEvent={type:trend==='SELL'?'CHOCH_BULL':'BOS_BULL',level:Number(hi.price.toFixed(3)),index:t}; trend='BUY'; hi.broken=true; }
    if(lo&&!lo.broken&&c.close<lo.price){ lastEvent={type:trend==='BUY'?'CHOCH_BEAR':'BOS_BEAR',level:Number(lo.price.toFixed(3)),index:t}; trend='SELL'; lo.broken=true; }
  }
  if(lastEvent) lastEvent.barsAgo=n-1-lastEvent.index;
  return {trend,lastEvent,swingHigh:hi?Number(hi.price.toFixed(3)):null,swingLow:lo?Number(lo.price.toFixed(3)):null};
}
function trendBias(candles) {
  const ms=marketStructure(candles);
  if(ms.trend==='BUY'||ms.trend==='SELL') return ms.trend;
  return internalTrendBias(candles);
}
function internalTrendBias(candles) {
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
    for(let j=i-left;j<=i+right;j++){ if(j===i) continue; const lt=j<i; if(side==='high' ? (lt?candles[j].high>=x.high:candles[j].high>x.high) : (lt?candles[j].low<=x.low:candles[j].low<x.low)){ok=false;break;} } // V59: equal values on the right side do not cancel a pivot
    if(ok) out.push({price:side==='high'?x.high:x.low,index:i,time:x.time});
  }
  return out;
}

function classifyMarketRegime(candles) {
  const a=confirmedCandles(candles);
  if(a.length<60) return {regime:'INSUFFICIENT_DATA',bias:'UNKNOWN',atr:null,rangeAtr:null,trendStrength:0};
  const bias=trendBias(a), atr=calcAtr(a,14);
  const recent=a.slice(-30), hi=Math.max(...recent.map(c=>c.high)), lo=Math.min(...recent.map(c=>c.low));
  const rangeAtr=atr?(hi-lo)/atr:null;
  const pivH=pivotLevels(recent,'high',2,2), pivL=pivotLevels(recent,'low',2,2);
  const structureCount=Math.min(pivH.length,pivL.length);
  let trendStrength=0;
  if(pivH.length>=2&&pivL.length>=2) {
    const hh=pivH.at(-1).price>pivH.at(-2).price, hl=pivL.at(-1).price>pivL.at(-2).price;
    const lh=pivH.at(-1).price<pivH.at(-2).price, ll=pivL.at(-1).price<pivL.at(-2).price;
    trendStrength=(hh&&hl)||(lh&&ll)?2:1;
  }
  const regime=rangeAtr!==null&&rangeAtr<4.5?'RANGE':trendStrength===2&&bias==='BUY'?'TRENDING_UP':trendStrength===2&&bias==='SELL'?'TRENDING_DOWN':bias==='UNKNOWN'?'INSUFFICIENT_DATA':'TRANSITION';
  return {regime,bias,atr:Number((atr||0).toFixed(3))||null,rangeAtr:Number((rangeAtr||0).toFixed(2))||null,trendStrength,structureCount};
}
function detectLiquidityPools(candles) {
  const a=confirmedCandles(candles);
  if(a.length<30) return {equalHighs:[],equalLows:[],recentHigh:null,recentLow:null};
  const tail=a.slice(-80), atr=calcAtr(tail,14)||0.5, tolerance=Math.max(0.08,atr*0.12);
  const highs=pivotLevels(tail,'high',2,2), lows=pivotLevels(tail,'low',2,2);
  const cluster=(pivots)=> {
    const out=[];
    for(let i=0;i<pivots.length;i++) {
      const matches=pivots.filter(p=>Math.abs(p.price-pivots[i].price)<=tolerance);
      if(matches.length>=2) {
        const level=matches.reduce((v,p)=>v+p.price,0)/matches.length;
        if(!out.some(x=>Math.abs(x.level-level)<=tolerance/2))
          out.push({level:Number(level.toFixed(3)),touches:matches.length,barsAgo:tail.length-1-Math.max(...matches.map(x=>x.index))});
      }
    }
    return out.sort((x,y)=>y.touches-x.touches||x.barsAgo-y.barsAgo).slice(0,5);
  };
  return {equalHighs:cluster(highs),equalLows:cluster(lows),
    recentHigh:highs.length?Number(highs.at(-1).price.toFixed(3)):null,
    recentLow:lows.length?Number(lows.at(-1).price.toFixed(3)):null,
    tolerance:Number(tolerance.toFixed(3))};
}
function isCandidateFresh(candidate, lastPrice, atr) {
  if(!candidate||!Number.isFinite(lastPrice)||!Number.isFinite(atr)||atr<=0) return false;
  const age=Number(candidate.poiBarsAgo);
  if(!Number.isFinite(age)||age>24) return false;
  const gap=Math.abs(lastPrice-candidate.entry);
  return gap<=1.75*atr && (candidate.direction==='BUY'?candidate.entry<lastPrice:candidate.entry>lastPrice);
}

// V57: ICT killzone in New York local time (DST-safe): London 02-05, New York 07-10.
function parseCandleTime(t) {
  if(typeof t==='number') return t;
  const v=Date.parse(String(t||'').replace(/\.(\d{3})\d*Z$/,'.$1Z'));
  return Number.isFinite(v)?v:null;
}
function nyParts(date=new Date()) {
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'numeric',minute:'numeric',weekday:'short',hourCycle:'h23'}).formatToParts(date).map(x=>[x.type,x.value]));
  return {weekday:p.weekday,hour:Number(p.hour)+Number(p.minute)/60,dateKey:`${p.year}-${p.month}-${p.day}`};
}
// V60 killzones (New York time, DST-safe). Asian KZ 20:00-24:00 NY (Sunday evening = Monday Asia).
function nyKillzone(date=new Date()) {
  const {weekday,hour:h}=nyParts(date);
  if(weekday==='Sat') return null;
  if(weekday==='Sun') return h>=20?'ASIAN_KILLZONE':null;
  if(weekday==='Fri'&&h>=17) return null;
  if(h>=20) return 'ASIAN_KILLZONE';
  if(h>=2&&h<5) return 'LONDON_KILLZONE';
  if(h>=7&&h<10) return 'NEW_YORK_KILLZONE';
  return null;
}
// V60: daily rollover / metals break (17:00-18:00 NY). Spreads widen sharply around it.
function rolloverWindow(date=new Date()) {
  const {weekday,hour:h}=nyParts(date);
  if(weekday==='Sat'||weekday==='Sun') return false;
  return h>=16.75&&h<18.25;
}
// V60 ICT Asian range (20:00-24:00 NY) and whether London/NY has swept it (Judas swing).
function asianRange(candles, now=Date.now()) {
  const a=confirmedCandles(candles); if(a.length<40) return null;
  const tagged=a.map((c,i)=>{const t=parseCandleTime(c.time); return t===null?null:{i,t,...nyParts(new Date(t))};}).filter(Boolean);
  if(!tagged.length) return null;
  const asian=tagged.filter(x=>x.hour>=20&&x.hour<24);
  if(!asian.length) return null;
  const key=asian[asian.length-1].dateKey, session=asian.filter(x=>x.dateKey===key);
  const lastIdx=session[session.length-1].i;
  if(session.length<8||lastIdx>=a.length-1) return null;          // window must be complete
  const endT=session[session.length-1].t;
  if(now-endT>16*3600000) return null;                            // only valid for the next London + NY day
  const bars=session.map(x=>a[x.i]), after=a.slice(lastIdx+1), last=a[a.length-1];
  const high=Math.max(...bars.map(c=>c.high)), low=Math.min(...bars.map(c=>c.low));
  const f=x=>Number(x.toFixed(3));
  return {high:f(high),low:f(low),
    sweptHigh:after.some(c=>c.high>high)&&last.close<high,            // raided BSL and back below = bearish Judas
    sweptLow:after.some(c=>c.low<low)&&last.close>low};               // raided SSL and back above = bullish Judas
}
function entryProgress(direction, entry, tp1, px) {
  const total = Math.abs(tp1 - entry), run = direction === 'BUY' ? px - entry : entry - px;
  return total > 0 && Number.isFinite(run) ? Number((run / total).toFixed(3)) : null;
}
// Honest text for the "cancel the unfilled LIMIT" push: a MISSED record is declared when price ran MISSED_PROGRESS toward TP1, NOT only when TP1 was hit.
function forwardCancelBody(rec) {
  if (rec.state !== 'MISSED') return `Setup expired unfilled (${rec.family}, ${rec.horizon}). Cancel the LIMIT at ${rec.entry}.`;
  const zone = `${rec.entryLow}–${rec.entryHigh}`, reason = String(rec.deadReason || '');
  const head = /TP1 was reached/.test(reason) ? `Price reached TP1 without filling ${zone}.` : `${reason.replace(/ without filling the entry$/, '') || 'Price ran away from the entry'} without filling ${zone} (TP1 not reached yet).`;
  return `${head} ${rec.zoneTouched ? 'Price touched the zone but never the LIMIT price.' : 'Price never entered the zone.'} Cancel the unfilled LIMIT (${rec.family}).`;
}
function calendarWhy(now=Date.now()) {
  if (calendarState?.error) return 'feed error: ' + String(calendarState.error).slice(0, 80);
  if (!calendarState?.fetchedAt) return 'not loaded yet (server just started?)';
  if (calendarState.validated !== true) return 'feed returned no valid events';
  const age = Math.round((now - Date.parse(calendarState.fetchedAt)) / 60000);
  return `last refresh ${age} min ago (limit ${Math.round(CALENDAR_STALE_MS / 60000)} min)`;
}
// V74.8: News is advisory-only. Calendar events never hard-block a valid setup; users decide whether to trade.
function newsRiskForScan(now = Date.now()) {
  const st = newsBlackoutStatus(now);
  if (st === 'BLACKOUT') return { status: 'ADVISORY', reason: 'High-impact news window — advisory only; user decides' };
  if (st === 'CLEAR') return { status: 'CLEAR', reason: null };
  const why = calendarWhy(now), { weekday, hour: h } = nyParts(new Date(now));
  const windows = [[8 + 20 / 60, 8 + 50 / 60, '08:30 ET data (CPI / NFP / PPI / claims)'], [9 + 55 / 60, 10 + 15 / 60, '10:00 ET data (ISM / JOLTS)']];
  if (weekday === 'Wed') windows.push([13 + 55 / 60, 14 + 45 / 60, '14:00 ET (FOMC)']);
  const hit = weekday === 'Sat' || weekday === 'Sun' ? null : windows.find(([a, b]) => h >= a && h <= b);
  if (hit) return { status: 'ADVISORY', reason: `News calendar unverified (${why}); usual release window ${hit[2]} — advisory only` };
  return { status: 'UNVERIFIED', reason: `News calendar unverified (${why}) — outside the usual release windows; check the news before entering` };
}
function newsBlackoutStatus(now=Date.now()) {
  const fetchedAt=calendarState?.fetchedAt ? Date.parse(calendarState.fetchedAt) : NaN;
  const events=Array.isArray(calendarState?.events)?calendarState.events:[];
  const validEvents=events.filter(e=>e && typeof e.title==='string' && e.title.trim() && Number.isFinite(Number(e.t)) && Number.isFinite(Date.parse(e.time)));
  const calendarDataValid=calendarState?.validated===true && validEvents.length===events.length;
  const calendarFresh=calendarDataValid && Number.isFinite(fetchedAt) && now-fetchedAt>=0 && now-fetchedAt<=CALENDAR_STALE_MS && !calendarState?.error;
  // The weekly list rarely changes, so a validated list stays usable for BLACKOUT detection for up to 7 days even when the feed is stale.
  const eventsUsable=calendarDataValid && Number.isFinite(fetchedAt) && now-fetchedAt>=0 && now-fetchedAt<=7*86400000;
  const automatic=eventsUsable?validEvents.map(e=>Number(e.t)):[];
  const configured=SERVER_NEWS_EVENTS.filter(Number.isFinite);
  const inWindow=[...configured,...automatic].some(t=>now>=t-30*60000 && now<=t+15*60000);
  if(inWindow) return 'BLACKOUT';
  return calendarFresh ? 'CLEAR' : 'UNKNOWN';
}
function newsBlackout(now=Date.now()) { return false; } // V74.8: News is informational only; never gate Auto Signal.
// V57: Premium/Discount from the latest confirmed swing high/low dealing range.
function dealingRange(candles) {
  const a=confirmedCandles(candles).slice(-60); if(a.length<20) return null;
  const highs=pivotLevels(a,'high',3,3), lows=pivotLevels(a,'low',3,3);
  const hi=highs.length?Math.max(...highs.slice(-3).map(x=>x.price)):Math.max(...a.map(c=>c.high));
  const lo=lows.length?Math.min(...lows.slice(-3).map(x=>x.price)):Math.min(...a.map(c=>c.low));
  if(!(hi>lo)) return null;
  return {high:Number(hi.toFixed(3)),low:Number(lo.toFixed(3)),eq:Number(((hi+lo)/2).toFixed(3))};
}
function premiumDiscountOk(direction, entry, range) {
  if(!range) return null;
  return direction==='BUY' ? entry<=range.eq : entry>=range.eq;
}
// V58: tick volume proxy. OANDA spot gold has no exchange volume; tick volume = number of price updates.
function tickVolumeRatio(a, i, lookback=20) {
  const prior=a.slice(Math.max(0,i-lookback),i).map(c=>Number(c.volume)||0).filter(v=>v>0);
  const v=Number(a[i]?.volume)||0;
  if(prior.length<Math.min(10,lookback)||!(v>0)) return null; // no usable volume data
  return v/(prior.reduce((x,y)=>x+y,0)/prior.length);
}
function tickVolumeOk(a, i) {
  if(!(MIN_DISP_TICKVOL>0) || TRADE_MODE!=='STRICT') return true; // ADAPTIVE: scored, not filtered
  const r=tickVolumeRatio(a,i); return r===null || r>=MIN_DISP_TICKVOL;
}
// V58: ICT order-flow state. Bullish order flow = bullish FVGs hold (no candle CLOSES below them);
// a bullish FVG closed through = bullish POI failed (bearish pressure). Mirror for bearish.
function orderFlowState(candles, lookback=60) {
  const a=confirmedCandles(candles); if(a.length<lookback) return null;
  const start=a.length-lookback, pois=[];
  for(let i=Math.max(2,start);i<a.length;i++) {
    const L=a[i-2], R=a[i];
    if(L.high<R.low) pois.push({dir:'BUY',low:L.high,high:R.low,index:i});
    if(L.low>R.high) pois.push({dir:'SELL',low:R.high,high:L.low,index:i});
  }
  const evaluated=pois.map(z=>{
    let failedAt=-1, tested=false, testedAt=-1;
    for(let k=z.index+1;k<a.length;k++){
      const c=a[k];
      if(z.dir==='BUY'){ if(c.low<=z.high){ if(!tested) testedAt=k; tested=true; } if(c.close<z.low){failedAt=k;break;} }
      else { if(c.high>=z.low){ if(!tested) testedAt=k; tested=true; } if(c.close>z.high){failedAt=k;break;} }
    }
    return {...z,tested,testedAt,failed:failedAt>=0,failedAt};
  });
  const recent=(d)=>evaluated.filter(z=>z.dir===d).slice(-4);
  const bull=recent('BUY'), bear=recent('SELL');
  const bullHeld=bull.filter(z=>z.tested&&!z.failed).length, bullFailed=bull.filter(z=>z.failed).length;
  const bearHeld=bear.filter(z=>z.tested&&!z.failed).length, bearFailed=bear.filter(z=>z.failed).length;
  const failures=evaluated.filter(z=>z.failed).sort((x,y)=>y.failedAt-x.failedAt);
  const last=failures[0]||null;
  const lastFailure=last?{poiDirection:last.dir,barsAgo:a.length-1-last.failedAt,level:Number((last.dir==='BUY'?last.low:last.high).toFixed(3))}:null;
  const bullScore=bullHeld+bearFailed, bearScore=bearHeld+bullFailed;
  let state=bullScore>=bearScore+2?'BULLISH':bearScore>=bullScore+2?'BEARISH':'MIXED';
  // V60 order-flow SHIFT: the most recent failure is against the prevailing flow and fresh (<= 10 bars).
  const lastOf=d=>{const z=failures.find(x=>x.dir===d); return z?{barsAgo:a.length-1-z.failedAt,low:Number(z.low.toFixed(3)),high:Number(z.high.toFixed(3)),failedAt:z.failedAt}:null;};
  const lastBullFailure=lastOf('BUY'), lastBearFailure=lastOf('SELL');
  if(state!=='BEARISH'&&last?.dir==='BUY'&&lastBullFailure.barsAgo<=10) state='SHIFTING_BEARISH';
  else if(state!=='BULLISH'&&last?.dir==='SELL'&&lastBearFailure.barsAgo<=10) state='SHIFTING_BULLISH';
  const holds=evaluated.filter(z=>z.tested&&!z.failed).sort((x,y)=>y.testedAt-x.testedAt), h0=holds[0];
  const lastHold=h0?{poiDirection:h0.dir,barsAgo:a.length-1-h0.testedAt,low:Number(h0.low.toFixed(3)),high:Number(h0.high.toFixed(3))}:null;
  return {state,bullHeld,bullFailed,bearHeld,bearFailed,lastFailure,lastBullFailure,lastBearFailure,lastHold};
}
// ===================================================================================================
// V74 — ORDER FLOW ENGINE v2 + discovery tracing + execution intelligence.
// Everything below is Auto-engine only (no UI, no push/Render/API contract changes).
// ===================================================================================================
const NEW_CONCEPT_FAMILIES = ['BPR_ENTRY', 'BREAKER_REVERSAL', 'UNICORN', 'MITIGATION_BLOCK', 'TURTLE_SOUP'];
const FLOW_TF_WEIGHT = { H4: 0.25, H1: 0.30, M30: 0.20, M15: 0.25 };   // M5 only refines the entry
const flowPersistence = new Map();                                      // tf -> { control, since, pending, pendingKeys }

// ---- discovery tracing: every detector says WHY it found nothing (DETECTION_FAILURE) or why a found setup was dropped (RISK_BLOCK)
let detectFail = null, progressSink = null;
function failWith(code) { detectFail = code; return null; }
function noteProgress(p) { if (progressSink) progressSink.push(p); }
const detectionFailureEvents = new Map();
function noteDetectionFailure(detector, code, category, key) {
  const k = `${detector}|${code}|${key}`; if (detectionFailureEvents.has(k)) return;
  detectionFailureEvents.set(k, { t: Date.now(), detector, code, category });
  if (detectionFailureEvents.size > 4000) { const old = [...detectionFailureEvents.entries()].sort((x, y) => x[1].t - y[1].t).slice(0, 800); for (const [kk] of old) detectionFailureEvents.delete(kk); }
}
function computeDetectionFailureStats() {
  const now = Date.now(), byCode = new Map(), byCat = { DETECTION_FAILURE: 0, RISK_BLOCK: 0 };
  for (const [k, v] of detectionFailureEvents) {
    if (now - v.t > 24 * 3600000) { detectionFailureEvents.delete(k); continue; }
    const id = `${v.category}|${v.code}`; byCode.set(id, (byCode.get(id) || 0) + 1); byCat[v.category] = (byCat[v.category] || 0) + 1;
  }
  return { windowHours: 24, categories: byCat, top: [...byCode.entries()].sort((x, y) => y[1] - x[1]).slice(0, 12).map(([id, count]) => { const [category, code] = id.split('|'); return { category, code, count }; }) };
}
function runDetector(name, fn, ctx) {
  detectFail = null; let result = null;
  try { result = fn(); } catch (e) { detectFail = 'DETECTOR_ERROR'; result = null; }
  if (result) return { result, failure: null };
  const code = detectFail || 'NO_PATTERN', category = String(code).startsWith('REJECTED:') ? 'RISK_BLOCK' : 'DETECTION_FAILURE';
  noteDetectionFailure(name, code, category, `${ctx.horizon}|${ctx.direction}|${ctx.lastTime}`);
  return { result: null, failure: { code, category } };
}
function progressToWatch(p, h, direction) {
  const buy = direction === 'BUY', r = v => Number(Number(v).toFixed(2));
  const trigger = p.stage === 'AWAITING_DISPLACEMENT' ? `${buy ? 'Bullish' : 'Bearish'} displacement candle (body >= 1.35x average, strong close) after the ${buy ? 'SSL' : 'BSL'} sweep`
    : p.stage === 'AWAITING_MSS' ? `Candle CLOSE ${buy ? 'above' : 'below'} ${r(p.structureRef)} (market-structure shift)`
    : `Fresh ${buy ? 'bullish' : 'bearish'} FVG/OB must form after the MSS, then place a LIMIT inside it`;
  return { horizon: h.name, timeframe: h.exec, direction, stage: p.stage, sweptLevel: r(p.level), sweepExtreme: r(p.extreme), sweepBarsAgo: p.sweepBarsAgo,
    trigger, invalidation: r(p.extreme), invalidationRule: `${buy ? 'Close below' : 'Close above'} ${r(p.extreme)} cancels the idea`, executionState: buy ? 'WATCH_BUY' : 'WATCH_SELL' };
}

// ---- building blocks of the flow engine
function avgBodyBefore(a, i, n = 20) { const s = a.slice(Math.max(0, i - n), i); return s.length ? s.reduce((t, c) => t + Math.abs(c.close - c.open), 0) / s.length : 0; }
function flowDisplacement(a, dir, lookback = 12) {
  const n = a.length; let best = null;
  for (let i = Math.max(21, n - lookback); i < n; i++) {
    const x = a[i], range = Math.max(1e-8, x.high - x.low), body = Math.abs(x.close - x.open), avg = avgBodyBefore(a, i);
    if (!(avg > 0)) continue;
    const ok = dir === 'BUY' ? x.close > x.open && x.close >= x.low + range * .75 : x.close < x.open && x.close <= x.low + range * .25;
    if (!ok || body < avg * 1.35 || body / range < .55) continue;
    const next = a.slice(i + 1, i + 4); let ft = null;
    if (next.length) ft = next.filter(c => dir === 'BUY' ? c.close > x.open + body * .5 : c.close < x.open - body * .5).length / next.length;
    best = { index: i, barsAgo: n - 1 - i, strength: Number(Math.min(4, body / avg).toFixed(2)), followThrough: ft === null ? null : Number(ft.toFixed(2)) };
  }
  return best;
}
function flowAcceptance(a, ms) {
  const n = a.length, tail = a.slice(-6), out = { acceptance: null, rejection: null };
  const hi = ms.swingHigh, lo = ms.swingLow; let rejBars = 99;
  if (Number.isFinite(hi)) {
    const above = tail.filter(c => c.close > hi).length;
    if (above >= 2 && a[n - 1].close > hi) out.acceptance = { side: 'ABOVE_SWING_HIGH', level: hi, closes: above };
    const r = [...tail].reverse().findIndex(c => c.high > hi && c.close <= hi);
    if (r >= 0 && !out.acceptance) { out.rejection = { side: 'SWING_HIGH', level: hi, barsAgo: r }; rejBars = r; }
  }
  if (Number.isFinite(lo)) {
    const below = tail.filter(c => c.close < lo).length;
    if (below >= 2 && a[n - 1].close < lo && !out.acceptance) out.acceptance = { side: 'BELOW_SWING_LOW', level: lo, closes: below };
    const r = [...tail].reverse().findIndex(c => c.low < lo && c.close >= lo);
    if (r >= 0 && r < rejBars && !out.acceptance) out.rejection = { side: 'SWING_LOW', level: lo, barsAgo: r };
  }
  return out;
}
function flowFailedBreak(a, ms) {   // failed auction / failed breakout / failed breakdown: closed beyond a swing, then back inside within 3 candles
  const n = a.length; let found = null;
  for (const [side, lvl] of [['HIGH', ms.swingHigh], ['LOW', ms.swingLow]]) {
    if (!Number.isFinite(lvl)) continue;
    for (let i = Math.max(1, n - 12); i < n; i++) {
      const brk = side === 'HIGH' ? a[i].close > lvl : a[i].close < lvl, prevInside = side === 'HIGH' ? a[i - 1].close <= lvl : a[i - 1].close >= lvl;
      if (!brk || !prevInside) continue;
      for (let k = i + 1; k <= Math.min(n - 1, i + 3); k++) {
        if (side === 'HIGH' ? a[k].close < lvl : a[k].close > lvl) {
          const c = { type: side === 'HIGH' ? 'FAILED_BREAKOUT' : 'FAILED_BREAKDOWN', level: lvl, barsAgo: n - 1 - k, direction: side === 'HIGH' ? 'SELL' : 'BUY' };
          if (!found || c.barsAgo < found.barsAgo) found = c; break;
        }
      }
    }
  }
  return found;
}
function flowLiquidityRun(a) {      // wick through the prior 20-bar extreme and a close back inside = run + reclaim
  const n = a.length; let found = null;
  for (let i = Math.max(21, n - 8); i < n; i++) {
    const prior = a.slice(Math.max(0, i - 20), i), hi = Math.max(...prior.map(c => c.high)), lo = Math.min(...prior.map(c => c.low)), x = a[i];
    if (x.low < lo && x.close > lo) found = { side: 'SSL', direction: 'BUY', level: lo, extreme: x.low, barsAgo: n - 1 - i, reclaimed: true };
    if (x.high > hi && x.close < hi) found = { side: 'BSL', direction: 'SELL', level: hi, extreme: x.high, barsAgo: n - 1 - i, reclaimed: true };
  }
  return found;
}
function flowExhaustion(a) {
  const n = a.length; if (n < 5) return null;
  const l5 = a.slice(-5), ups = l5.filter(c => c.close > c.open).length, bodies = l5.map(c => Math.abs(c.close - c.open));
  const shrinking = (bodies[3] + bodies[4]) / 2 < (bodies[0] + bodies[1]) / 2 * .7;
  const x = a[n - 1], range = Math.max(1e-8, x.high - x.low), upW = (x.high - Math.max(x.open, x.close)) / range, loW = (Math.min(x.open, x.close) - x.low) / range;
  if (ups >= 4) { const signs = []; if (shrinking) signs.push('SHRINKING_BODIES'); if (upW >= .45) signs.push('UPPER_WICK_REJECTION'); if (signs.length) return { direction: 'BULLISH_EXHAUSTING', signs }; }
  if (5 - ups >= 4) { const signs = []; if (shrinking) signs.push('SHRINKING_BODIES'); if (loW >= .45) signs.push('LOWER_WICK_REJECTION'); if (signs.length) return { direction: 'BEARISH_EXHAUSTING', signs }; }
  return null;
}

// ---- the engine: buyer/seller strength, control, shift, POI hold/failure, displacement, acceptance/rejection,
// failed auction/breakout, exhaustion, liquidity run+reclaim, internal/external structure, protected high/low.
function orderFlowEngine(candles, tf = 'M15') {
  const a = confirmedCandles(candles); if (a.length < 60) return null;
  const base = orderFlowState(a); if (!base) return null;
  const ext = marketStructure(a, 5), int = marketStructure(a, 2), n = a.length;
  const dispBuy = flowDisplacement(a, 'BUY'), dispSell = flowDisplacement(a, 'SELL');
  const { acceptance, rejection } = flowAcceptance(a, ext);
  const failedBreakout = flowFailedBreak(a, ext), run = flowLiquidityRun(a), exhaustion = flowExhaustion(a);
  const side = d => {
    const buy = d === 'BUY'; let s = 0; const parts = [];
    const add = (label, pts) => { if (pts) { s += pts; parts.push({ label, points: Math.round(pts) }); } };
    add('FVG order flow ' + base.state, base.state === (buy ? 'BULLISH' : 'BEARISH') ? 20 : base.state === (buy ? 'SHIFTING_BULLISH' : 'SHIFTING_BEARISH') ? 14 : 0);
    add('POI holds', Math.min(12, (buy ? base.bullHeld : base.bearHeld) * 4));
    add('Opposite POI failed', Math.min(15, (buy ? base.bearFailed : base.bullFailed) * 5));
    const disp = buy ? dispBuy : dispSell;
    if (disp && disp.barsAgo <= 10) add('Displacement', Math.min(15, disp.strength * 4) * (.6 + .4 * (disp.followThrough ?? .5)));
    if (acceptance && (acceptance.side === 'ABOVE_SWING_HIGH') === buy) add('Acceptance beyond swing', 10);
    if (rejection && (rejection.side === 'SWING_LOW') === buy) add('Rejection of swing', 8);
    if (failedBreakout && failedBreakout.direction === d && failedBreakout.barsAgo <= 8) add(failedBreakout.type, 12);
    if (run && run.reclaimed && run.direction === d && run.barsAgo <= 8) add('Liquidity run + reclaim', 10);
    if (exhaustion && exhaustion.direction === (buy ? 'BEARISH_EXHAUSTING' : 'BULLISH_EXHAUSTING')) add('Opposite momentum exhausting', 6);
    add('External structure', ext.trend === d ? 10 : 0); add('Internal structure', int.trend === d ? 6 : 0);
    return { score: Math.max(0, Math.min(100, Math.round(s))), parts };
  };
  const B = side('BUY'), S = side('SELL'), diff = B.score - S.score;
  const control = diff >= 18 ? 'BUYERS' : diff <= -18 ? 'SELLERS' : 'BALANCED', controlStrength = Math.abs(diff) >= 35 ? 'STRONG' : Math.abs(diff) >= 18 ? 'MODERATE' : 'WEAK';
  const shiftCands = [];
  for (const [scope, m] of [['EXTERNAL', ext], ['INTERNAL', int]]) if (m.lastEvent && /CHOCH/.test(m.lastEvent.type)) shiftCands.push({ kind: m.lastEvent.type, scope, direction: m.lastEvent.type === 'CHOCH_BULL' ? 'BUY' : 'SELL', barsAgo: m.lastEvent.barsAgo, level: m.lastEvent.level });
  if (base.lastFailure) shiftCands.push({ kind: 'POI_FAILURE', scope: 'FVG', direction: base.lastFailure.poiDirection === 'BUY' ? 'SELL' : 'BUY', barsAgo: base.lastFailure.barsAgo, level: base.lastFailure.level });
  const lastShift = shiftCands.sort((x, y) => x.barsAgo - y.barsAgo)[0] || null;
  const shift = {};
  for (const d of ['BUY', 'SELL']) {
    const why = []; let barsAgo = 99; const buy = d === 'BUY';
    const fail = buy ? base.lastBearFailure : base.lastBullFailure;            // an opposite-direction FVG failed -> flow turned toward d
    if (fail && fail.barsAgo <= 20) { why.push('Opposite FVG failed'); barsAgo = Math.min(barsAgo, fail.barsAgo); }
    const ch = [ext, int].map(m => m.lastEvent).filter(e => e && e.type === (buy ? 'CHOCH_BULL' : 'CHOCH_BEAR') && e.barsAgo <= 20);
    if (ch.length) { why.push('CHoCH'); barsAgo = Math.min(barsAgo, ...ch.map(e => e.barsAgo)); }
    if (failedBreakout && failedBreakout.direction === d && failedBreakout.barsAgo <= 10) { why.push(failedBreakout.type); barsAgo = Math.min(barsAgo, failedBreakout.barsAgo); }
    if (run && run.reclaimed && run.direction === d && run.barsAgo <= 10) { why.push('Liquidity reclaimed'); barsAgo = Math.min(barsAgo, run.barsAgo); }
    const disp = buy ? dispBuy : dispSell; if (why.length && disp && disp.barsAgo <= 12 && disp.strength >= 1.35) why.push('Displacement');
    shift[d] = { ok: why.length > 0, why, barsAgo: why.length ? barsAgo : null };
  }
  return { tf, lastCandleTime: a[n - 1].time, state: base.state, control, controlStrength, buyScore: B.score, sellScore: S.score, scoreParts: { BUY: B.parts, SELL: S.parts },
    displacement: { buy: dispBuy, sell: dispSell }, acceptance, rejection, failedBreakout, failedAuction: failedBreakout, liquidityRun: run, exhaustion,
    structure: { external: { trend: ext.trend, lastEvent: ext.lastEvent }, internal: { trend: int.trend, lastEvent: int.lastEvent }, agreement: ext.trend === int.trend && ext.trend !== 'NEUTRAL' && ext.trend !== 'UNKNOWN' },
    protected: { high: ext.trend === 'SELL' ? ext.swingHigh : null, low: ext.trend === 'BUY' ? ext.swingLow : null, broken: Boolean(ext.lastEvent && /CHOCH/.test(ext.lastEvent.type) && ext.lastEvent.barsAgo <= 10) },
    lastShift, shift, poiHold: base.lastHold || null, poiFailure: base.lastFailure || null, fvg: { bullHeld: base.bullHeld, bullFailed: base.bullFailed, bearHeld: base.bearHeld, bearFailed: base.bearFailed } };
}
// Persistence: control only flips after two consecutive candle closes (or overwhelming evidence), so Auto stops changing direction every scan.
function applyFlowPersistence(tf, eng, store = flowPersistence) {
  if (!eng) return null;
  const key = eng.lastCandleTime, raw = eng.control, diffAbs = Math.abs(eng.buyScore - eng.sellScore);
  let st = store.get(tf);
  if (!st) { st = { control: raw, since: key, pending: null, pendingKeys: [] }; store.set(tf, st); }
  else if (raw !== st.control) {
    if (diffAbs >= 35 && raw !== 'BALANCED') { st.control = raw; st.since = key; st.pending = null; st.pendingKeys = []; }
    else {
      if (st.pending !== raw) { st.pending = raw; st.pendingKeys = []; }
      if (!st.pendingKeys.includes(key)) st.pendingKeys.push(key);
      if (st.pendingKeys.length >= 2) { st.control = raw; st.since = key; st.pending = null; st.pendingKeys = []; }
    }
  } else { st.pending = null; st.pendingKeys = []; }
  return { ...eng, rawControl: raw, control: st.control, controlSince: st.since, persistence: { pending: st.pending, pendingCloses: st.pendingKeys.length, flipRule: '2 consecutive candle closes or score gap >= 35' } };
}
function mtfFlowAgreement(byTf) {
  let buy = 0, sell = 0, tot = 0; const alignedTfs = { BUY: [], SELL: [] };
  for (const [tf, w] of Object.entries(FLOW_TF_WEIGHT)) {
    const e = byTf[tf]; if (!e) continue; tot += w;
    if (e.control === 'BUYERS') { buy += w; alignedTfs.BUY.push(tf); } else if (e.control === 'SELLERS') { sell += w; alignedTfs.SELL.push(tf); } else { buy += w * .3; sell += w * .3; }
  }
  if (!tot) return null;
  const b = Math.round(buy / tot * 100), s = Math.round(sell / tot * 100);
  return { buy: b, sell: s, dominant: b - s >= 20 ? 'BUY' : s - b >= 20 ? 'SELL' : 'MIXED', alignedTfs };
}
// Order flow DECIDES the entry direction. Execution + confirmation TF must not be materially contradictory.
function flowDecision(direction, byTf, exec, confirm) {
  const e = byTf[exec], c = byTf[confirm], want = direction === 'BUY' ? 'BUYERS' : 'SELLERS', opp = direction === 'BUY' ? 'SELLERS' : 'BUYERS';
  if (!e) return { verdict: 'UNKNOWN', reasons: ['No order-flow data'], shiftConfirmed: false, execControl: null, confirmControl: c ? c.control : null };
  const sh = e.shift?.[direction], csh = c?.shift?.[direction];
  const shiftConfirmed = Boolean(sh && sh.ok), confirmShiftConfirmed = Boolean(csh && csh.ok);
  const strongOpp = e.control === opp && e.controlStrength === 'STRONG';
  const confirmOpp = Boolean(c && c.control === opp && c.controlStrength !== 'WEAK');
  const reasons = []; let verdict = 'NEUTRAL';
  if (e.control === want) {
    verdict = 'SUPPORTED'; reasons.push(`${exec} ${want.toLowerCase()} in control`);
    if (c && c.control === want) reasons.push(`${confirm} confirms the same direction`);
    else if (confirmOpp && !confirmShiftConfirmed) reasons.push(`${confirm} remains controlled by ${opp}; opposing context reduces confidence but does not veto the execution-TF shift`);
    else if (c && c.control === 'BALANCED') reasons.push(`${confirm} is balanced (not contradictory)`);
  } else if (shiftConfirmed && !strongOpp && (!confirmOpp || confirmShiftConfirmed)) {
    verdict = 'SUPPORTED'; reasons.push(`Confirmed order-flow shift toward ${direction} (${sh.why.join(', ')})`);
    if (confirmShiftConfirmed) reasons.push(`${confirm} also confirms the shift`);
  } else if ((strongOpp || (e.control === opp && confirmOpp)) && !shiftConfirmed) {
    verdict = 'OPPOSED'; reasons.push(`${exec} flow controlled by ${opp.toLowerCase()}${strongOpp ? ' (strong)' : ''}${confirmOpp ? ` and ${confirm} confirms opposition` : ''} with no confirmed shift`);
  } else if (confirmOpp) reasons.push(`${confirm} flow opposes ${direction}; ${exec} has not confirmed a durable shift`);
  else reasons.push(`${exec} flow balanced`);
  return { verdict, reasons, shiftConfirmed, confirmShiftConfirmed, execControl: e.control, confirmControl: c ? c.control : null };
}
// ---- adaptive market condition: focus + preferred families (a weighting, never a hard rule)
function classifyMarketCondition(regime, byTf) {
  const h1 = byTf.H1, up = Boolean(h1 && h1.acceptance && h1.acceptance.side === 'ABOVE_SWING_HIGH' && h1.displacement.buy && h1.displacement.buy.barsAgo <= 10),
    dn = Boolean(h1 && h1.acceptance && h1.acceptance.side === 'BELOW_SWING_LOW' && h1.displacement.sell && h1.displacement.sell.barsAgo <= 10);
  let type, focus, families, note;
  if (up || dn) { type = 'BREAKOUT'; focus = up ? { BUY: 'PRIMARY', SELL: 'AGAINST' } : { BUY: 'AGAINST', SELL: 'PRIMARY' }; families = ['BREAKOUT_RETEST', 'TREND_CONTINUATION', 'BPR_ENTRY']; note = 'Breakout with acceptance: retest and continuation'; }
  else if (regime === 'TRENDING_UP') { type = 'STRONG_UPTREND'; focus = { BUY: 'PRIMARY', SELL: 'AGAINST' }; families = ['TREND_CONTINUATION', 'BREAKOUT_RETEST', 'BPR_ENTRY', 'UNICORN']; note = 'BUY pullbacks, bullish FVG and continuation'; }
  else if (regime === 'TRENDING_DOWN') { type = 'STRONG_DOWNTREND'; focus = { BUY: 'AGAINST', SELL: 'PRIMARY' }; families = ['TREND_CONTINUATION', 'BREAKOUT_RETEST', 'BPR_ENTRY', 'UNICORN']; note = 'SELL rallies, bearish FVG and continuation'; }
  else if (regime === 'RANGE') { type = 'RANGE'; focus = { BUY: 'SECONDARY', SELL: 'SECONDARY' }; families = ['RANGE_SWEEP', 'TURTLE_SOUP', 'LIQUIDITY_REVERSAL']; note = 'Both sides: range high/low sweep and equal-level reversal'; }
  else { type = 'REVERSAL_TRANSITION'; focus = { BUY: 'ADAPTIVE', SELL: 'ADAPTIVE' }; families = ['LIQUIDITY_REVERSAL', 'COUNTER_TREND_REVERSAL', 'MITIGATION_BLOCK', 'BREAKER_REVERSAL', 'UNICORN', 'TURTLE_SOUP']; note = 'Adaptive: sweep, MSS, displacement and counter-trend'; }
  return { type, focus, preferredFamilies: families, note };
}
function conditionAdjust(cond, fam, direction) {
  if (!cond) return 0;
  const f = cond.focus[direction];
  return (f === 'PRIMARY' ? 4 : f === 'AGAINST' ? -6 : 0) + (cond.preferredFamilies.includes(fam) ? 4 : 0);
}
function newFamilyFit(fam, regime, aligned, choch) {
  if (!NEW_CONCEPT_FAMILIES.includes(fam)) return null;
  const trending = regime === 'TRENDING_UP' || regime === 'TRENDING_DOWN';
  if (fam === 'TURTLE_SOUP') return regime === 'RANGE' ? 14 : trending ? (aligned ? 6 : 9) : 10;
  if (fam === 'BPR_ENTRY') return trending ? (aligned ? 13 : 7) : regime === 'RANGE' ? 8 : 9;
  if (fam === 'BREAKER_REVERSAL' || fam === 'UNICORN') return trending ? (aligned ? 12 : 8) : regime === 'RANGE' ? 7 : (choch ? 14 : 11);
  return regime === 'TRANSITION' ? (choch ? 14 : 11) : trending ? (aligned ? 8 : 6) : 7;   // MITIGATION_BLOCK
}
// New ICT concepts have no track record here: they may trade, but are capped at Grade B until forward results prove them.
function familyTrusted(fam) {
  const rows = (typeof forwardRecords !== 'undefined' ? forwardRecords : []).filter(r => r.family === fam && r.state === 'CLOSED' && Number.isFinite(Number(r.r)));
  if (rows.length < 10) return false;
  const avgR = rows.reduce((t, r) => t + Number(r.r), 0) / rows.length, win = rows.filter(r => Number(r.r) > 0).length / rows.length;
  return avgR >= 0.2 && win >= 0.4;
}
// ---- countertrend engine: a real checklist (not a switch). Executable only when every step is proven.
function counterTrendValidation(primary, ctx) {
  const buy = primary.direction === 'BUY', e = ctx.flowExec || null, steps = [];
  // A strategy-family label is not proof of a liquidity raid. Require an observed sweep timestamp
  // or an independently detected directional liquidity run.
  const sweepOk = Boolean(primary.sweepTime || (e && e.liquidityRun &&
    e.liquidityRun.direction === primary.direction && e.liquidityRun.confirmed !== false));
  steps.push({ step: 1, name: `Liquidity sweep / reclaim (${buy ? 'Discount is favorable context' : 'Premium is favorable context'})`, ok: sweepOk,
    pdContext: ctx.pdOk === null ? 'UNKNOWN' : ctx.pdOk ? 'FAVORABLE' : 'UNFAVORABLE_WEIGHTED_ONLY' });
  const shift = e && e.shift && e.shift[primary.direction];
  const mssOk = (Number.isFinite(primary.mssBarsAgo) && primary.mssBarsAgo <= 30) ||
    Boolean(shift && shift.ok && Array.isArray(shift.why) && shift.why.some(x => /CHoCH|MSS/i.test(x)));
  steps.push({ step: 2, name: `${buy ? 'Bullish' : 'Bearish'} CHoCH / MSS`, ok: mssOk });
  // Tick-volume expansion is supporting evidence only; it cannot replace directional candle displacement.
  const disp = e && e.displacement && e.displacement[buy ? 'buy' : 'sell'];
  const dispOk = Boolean(disp && disp.barsAgo <= 20 && disp.strength >= 1.35 && disp.confirmed !== false);
  steps.push({ step: 3, name: `${buy ? 'Bullish' : 'Bearish'} displacement`, ok: dispOk,
    detail: dispOk ? null : 'Directional displacement candle is not confirmed (tick volume alone is insufficient)' });
  const poiOk = primary.poiStatus === 'FRESH' && Boolean(primary.poiType) &&
    Number.isFinite(Number(primary.entryLow ?? primary.entry)) && Number.isFinite(Number(primary.entryHigh ?? primary.entry));
  steps.push({ step: 4, name: 'Fresh FVG / OB entry zone', ok: poiOk });
  const execControl = e && e.control;
  const wantedControl = buy ? 'BUYERS' : 'SELLERS';
  const opposingControl = buy ? 'SELLERS' : 'BUYERS';
  const execFlowAligned = Boolean(e && (
    execControl === wantedControl ||
    (shift && shift.ok)
  ));
  const confirmOpposed = Boolean(ctx.flowConfirm && ctx.flowConfirm.control === opposingControl &&
    ctx.flowConfirm.controlStrength !== 'WEAK');
  const flowOk = Boolean(execFlowAligned || (ctx.flowDec && ctx.flowDec.verdict === 'SUPPORTED' &&
    (ctx.shiftPts > 0 || ctx.flowDec.shiftConfirmed)));
  steps.push({ step: 5, name: `Execution order flow shows ${buy ? 'buyer' : 'seller'} control / shift`, ok: flowOk,
    context: confirmOpposed ? 'CONFIRM_TF_OPPOSES — confidence reduced; not an automatic veto' : 'NO_STRONG_CONFIRM_TF_CONFLICT' });

  const entry = Number(primary.entry), sl = Number(primary.sl);
  const hasStructuralLevels = Number.isFinite(entry) && Number.isFinite(sl) && entry > 0 && sl > 0;
  const slDistance = hasStructuralLevels ? Math.abs(entry - sl) : NaN;
  const structuralRef = Number(primary.sweepExtreme ?? primary.invalidationPrice ?? primary.protectedSwing);
  const correctSide = hasStructuralLevels && (buy ? sl < entry : sl > entry);
  const beyondInvalidation = Number.isFinite(structuralRef) && (buy ? sl < structuralRef : sl > structuralRef);
  const riskValue = Number(primary.risk);
  const structuralRiskConsistent = Number.isFinite(riskValue) &&
    Number.isFinite(slDistance) && Math.abs(riskValue - slDistance) <= Math.max(0.02, slDistance * 0.02);
  const structuralSlOk = correctSide && beyondInvalidation && structuralRiskConsistent;
  const rrOk = Number.isFinite(ctx.rrWorst) && ctx.rrWorst >= MIN_RR;
  const riskOk = Number.isFinite(ctx.zoneRisk) && ctx.zoneRisk > 0 && ctx.zoneRisk < MAX_RISK_PRICE;
  // MTF disagreement is contextual. A directional execution-TF control/shift is
  // sufficient; the confirmation TF can reduce confidence but cannot veto by itself.
  const executionFlowOk = execFlowAligned || Boolean(ctx.confirmed);
  const subchecks = [
    { key: 'structural_sl', name: 'Structural SL beyond invalidation', ok: structuralSlOk,
      detail: !hasStructuralLevels ? 'Entry/SL missing' : !correctSide ? 'SL is on the wrong side of Entry' :
        !Number.isFinite(structuralRef) ? 'Protected swing / sweep extreme is missing' :
        !beyondInvalidation ? 'SL is not beyond the protected swing / sweep extreme' :
        !structuralRiskConsistent ? 'Risk value does not match Entry-to-SL distance' : null },
    { key: 'worst_case_rr', name: 'Worst-case R:R', ok: rrOk,
      detail: rrOk ? null : `worst-case R:R ${Number.isFinite(ctx.rrWorst) ? ctx.rrWorst.toFixed(2) : 'n/a'} < ${MIN_RR}` },
    { key: 'risk_cap', name: 'Risk below hard cap', ok: riskOk,
      detail: riskOk ? null : `risk $${Number.isFinite(ctx.zoneRisk) ? ctx.zoneRisk.toFixed(2) : 'n/a'} is not below $${MAX_RISK_PRICE}` },
    { key: 'execution_flow', name: 'Execution timeframe directional flow / shift', ok: executionFlowOk,
      detail: executionFlowOk ? null : 'Execution timeframe has no directional control or confirmed shift' }
  ];
  const why6 = subchecks.filter(x => !x.ok).map(x => x.detail);
  steps.push({ step: 6, name: 'Execution validation (Structural SL / R:R / Risk / execution flow)', ok: why6.length === 0, detail: why6, subchecks });
  const missing = steps.filter(s => !s.ok).map(s => s.detail && s.detail.length ? `${s.name} (${Array.isArray(s.detail) ? s.detail.join('; ') : s.detail})` : s.name);
  const passed = steps.filter(s => s.ok).length;
  // Adaptive evidence threshold: retain mandatory structural/risk checks, but do not require
  // every confluence to align. Require at least 3/5 evidence steps and either sweep or MSS.
  const evidenceSteps = steps.slice(0, 5);
  const evidencePassed = evidenceSteps.filter(s => s.ok).length;
  const coreEvidence = steps[0].ok || steps[1].ok;
  const executionSafe = structuralSlOk && rrOk && riskOk && executionFlowOk;
  const adaptiveOk = evidencePassed >= 3 && coreEvidence && executionSafe;
  const missingAdaptive = [];
  if (evidencePassed < 3) missingAdaptive.push(`Only ${evidencePassed}/5 confluence checks passed (need 3)`);
  if (!coreEvidence) missingAdaptive.push('Need a confirmed liquidity sweep or MSS/CHoCH');
  if (!executionSafe) missingAdaptive.push(...subchecks.filter(x => !x.ok).map(x => x.detail));
  return { steps, passed, total: steps.length, ok: adaptiveOk, missing: missingAdaptive, subchecks, evidencePassed, evidenceTotal: 5, adaptiveThreshold: '3/5 + sweep-or-MSS + structural SL + RR + risk + execution-TF flow; confirmation-TF conflict is contextual' };
}
// ---- M5 entry refinement (never changes the trade levels; only reports a tighter M5 entry + confirmation)
function m5Refinement(m5, direction, zoneLow, zoneHigh, sl, tp1) {
  const a = confirmedCandles(m5 || []); if (a.length < 40) return null;
  const n = a.length, buy = direction === 'BUY'; let best = null;
  for (let i = Math.max(2, n - 60); i < n; i++) {
    const L = a[i - 2], R = a[i], z = buy && L.high < R.low ? { low: L.high, high: R.low, index: i } : !buy && L.low > R.high ? { low: R.high, high: L.low, index: i } : null;
    if (!z || z.high < zoneLow || z.low > zoneHigh) continue;
    if (a.slice(i + 1).some(c => buy ? c.close < z.low : c.close > z.high)) continue;
    best = z;
  }
  const tapped = a.slice(-12).some(c => c.low <= zoneHigh && c.high >= zoneLow);
  const piv = pivotLevels(a.slice(-40), buy ? 'high' : 'low', 2, 2).at(-1);
  const confirmed = Boolean(tapped && piv && (buy ? a[n - 1].close > piv.price : a[n - 1].close < piv.price));
  const refinedEntry = best ? Number(((best.low + best.high) / 2).toFixed(3)) : null;
  const risk = refinedEntry !== null ? Math.abs(refinedEntry - sl) : null;
  return { refinedEntry, refinedLow: best ? Number(best.low.toFixed(3)) : null, refinedHigh: best ? Number(best.high.toFixed(3)) : null, tapped, confirmed,
    refinedRR: risk > 0 && (buy ? refinedEntry > sl && tp1 > refinedEntry : refinedEntry < sl && tp1 < refinedEntry) ? Number((Math.abs(tp1 - refinedEntry) / risk).toFixed(2)) : null };
}
// ---- execution intelligence: LIMIT READY / MARKET / WATCH, with trigger + invalidation + the reason it is not ready
function decideExecutionState(rec, ready, quote, m5) {
  const buy = rec.direction === 'BUY';
  if (!ready) return { state: buy ? 'WATCH_BUY' : 'WATCH_SELL' };
  const px = quote ? Number(buy ? quote.ask : quote.bid) : NaN;
  if (Number.isFinite(px) && m5 && m5.confirmed && px >= rec.entryLow - .001 && px <= rec.entryHigh + .001) {
    const risk = Math.abs(px - rec.sl), reward = Math.abs(rec.tp1 - px), okSide = buy ? px > rec.sl && rec.tp1 > px : px < rec.sl && rec.tp1 < px;
    if (okSide && risk > 0 && risk < MAX_RISK_PRICE && reward / risk >= MIN_RR) return { state: buy ? 'BUY_MARKET' : 'SELL_MARKET', marketEntry: Number(px.toFixed(3)), marketRR: Number((reward / risk).toFixed(2)) };
  }
  return { state: buy ? 'BUY_LIMIT_READY' : 'SELL_LIMIT_READY' };
}
function watchDetail(rec, blockers) {
  const buy = rec.direction === 'BUY', missing = (blockers || []).slice(0, 6);
  return { trigger: `${buy ? 'BUY' : 'SELL'} LIMIT ${rec.entry} inside ${rec.entryLow}-${rec.entryHigh}; confirm with a ${buy ? 'bullish' : 'bearish'} M5/M15 close or CHoCH from the zone` + (missing.length ? `. Not ready: ${missing.join(' | ')}` : ''),
    invalidation: rec.sl, invalidationRule: `${buy ? 'Close below' : 'Close above'} ${rec.sl} cancels the idea`, whyNotReady: missing };
}
function buildFlowDiagnostics(byTf, mtf, cond, ctx) {
  const per = {}; let b = 0, s = 0, w = 0;
  for (const t of ['H4', 'H1', 'M30', 'M15', 'M5']) {
    const e = byTf[t]; if (!e) continue;
    per[t] = { control: e.control, rawControl: e.rawControl, controlStrength: e.controlStrength, controlSince: e.controlSince, buyScore: e.buyScore, sellScore: e.sellScore, state: e.state, lastShift: e.lastShift,
      poiHold: e.poiHold, poiFailure: e.poiFailure, liquiditySwept: e.liquidityRun, displacement: e.displacement, acceptance: e.acceptance, rejection: e.rejection, failedAuction: e.failedBreakout,
      exhaustion: e.exhaustion, structure: e.structure, protected: e.protected, shift: e.shift, persistence: e.persistence };
    if (FLOW_TF_WEIGHT[t]) { b += e.buyScore * FLOW_TF_WEIGHT[t]; s += e.sellScore * FLOW_TF_WEIGHT[t]; w += FLOW_TF_WEIGHT[t]; }
  }
  const buyFlowScore = w ? Math.round(b / w) : null, sellFlowScore = w ? Math.round(s / w) : null, exec = byTf.M15 || byTf.M30 || null;
  return { asOf: new Date().toISOString(), buyFlowScore, sellFlowScore,
    currentControl: buyFlowScore === null ? 'UNKNOWN' : buyFlowScore - sellFlowScore >= 15 ? 'BUYERS' : sellFlowScore - buyFlowScore >= 15 ? 'SELLERS' : 'BALANCED',
    mtfAgreement: mtf, marketCondition: cond, lastStructureShift: exec ? exec.lastShift : null,
    lastPoiHoldFailure: Object.fromEntries(Object.entries(per).map(([t, x]) => [t, { hold: x.poiHold, failure: x.poiFailure }])),
    liquiditySwept: Object.fromEntries(Object.entries(per).map(([t, x]) => [t, x.liquiditySwept])),
    displacementStrength: Object.fromEntries(Object.entries(per).map(([t, x]) => [t, { buy: x.displacement.buy ? x.displacement.buy.strength : null, sell: x.displacement.sell ? x.displacement.sell.strength : null }])),
    perTimeframe: per, counterTrendValidation: ctx.counterSummary, candidateRejection: ctx.rejection, blockers: ctx.blockers };
}

// ===================================================================================================
// V74 — additional ICT/SMC detectors with real detect + validate logic (not prompt names):
// BPR, Breaker Block, Unicorn, Mitigation Block, Turtle Soup. Each returns a normal candidate that goes through
// buildCandidate (R:R, risk cap, protected swing, HTF barrier) and the same scoring/blockers as every other family.
// ===================================================================================================
function v74Fvgs(a, from = 2) {
  const out = [];
  for (let i = Math.max(2, from); i < a.length; i++) {
    const L = a[i - 2], R = a[i];
    if (L.high < R.low) out.push({ dir: 'BUY', low: L.high, high: R.low, index: i, midIndex: i - 1 });
    if (L.low > R.high) out.push({ dir: 'SELL', low: R.high, high: L.low, index: i, midIndex: i - 1 });
  }
  return out;
}
const v74Touches = (c, low, high) => c.low <= high && c.high >= low;
function finishV74(cand, a, idx, midIdx) {
  if (!cand) return null;
  const n = a.length;
  cand.mssBarsAgo = n - 1 - idx; cand.candleTime = a[idx].time; cand.dispTickVolRatio = tickVolumeRatio(a, midIdx ?? idx);
  return cand;
}
// BPR: a bullish FVG overlapping an earlier bearish FVG (or the reverse). The overlap is the balanced price range.
function detectBprSetup(candles, direction, opposingCandles = []) {
  const a = confirmedCandles(candles); if (a.length < 80) return failWith('INSUFFICIENT_DATA');
  const n = a.length, atr = calcAtr(a, 14); if (!(atr > 0)) return failWith('NO_ATR');
  const fv = v74Fvgs(a, n - 40), later = fv.filter(z => z.dir === direction), earlier = fv.filter(z => z.dir !== direction);
  if (!later.length || !earlier.length) return failWith('NO_OPPOSING_FVG_PAIR');
  let best = null;
  for (const L of later) for (const E of earlier) {
    if (E.index >= L.index || L.index - E.index > 15) continue;
    const low = Math.max(E.low, L.low), high = Math.min(E.high, L.high);
    if (!(high - low >= Math.max(0.1, 0.08 * atr))) continue;
    if (!best || L.index > best.l.index) best = { l: L, e: E, low, high };
  }
  if (!best) return failWith('FVG_PAIR_NOT_OVERLAPPING');
  const { l, e, low, high } = best, mid = a[l.midIndex];
  if (!(Math.abs(mid.close - mid.open) >= avgBodyBefore(a, l.midIndex) * 1.2)) return failWith('BPR_WITHOUT_DISPLACEMENT');
  const after = a.slice(l.index + 1);
  if (after.some(c => direction === 'BUY' ? c.close < low : c.close > high)) return failWith('BPR_INVALIDATED');
  if (after.some(c => v74Touches(c, low, high))) return failWith('BPR_ALREADY_MITIGATED');
  const buf = structuralStopBuffer(a), span = a.slice(Math.max(0, e.index - 2), l.index + 1);
  const sl = direction === 'BUY' ? Math.min(low, ...span.map(c => c.low)) - buf : Math.max(high, ...span.map(c => c.high)) + buf;
  const poi = { type: 'BPR', low, high, index: l.index, status: 'FRESH', tags: ['BPR', 'FVG_WITH_DISPLACEMENT'] };
  return finishV74(buildCandidate(a, direction, poi, sl, opposingCandles, ['BPR_ENTRY', 'Balanced Price Range (opposing FVGs overlap)', 'Displacement FVG']), a, l.index, l.midIndex);
}
// Breaker block: an order block that FAILED (closed through by displacement) flips polarity; entry on the retest from the other side.
// Unicorn: the breaker overlapping a same-direction FVG created by the break.
function breakerLike(candles, direction, opposingCandles, mode) {
  const a = confirmedCandles(candles); if (a.length < 80) return failWith('INSUFFICIENT_DATA');
  const n = a.length, atr = calcAtr(a, 14); if (!(atr > 0)) return failWith('NO_ATR');
  const buy = direction === 'BUY'; let best = null;
  for (let u = Math.max(3, n - 45); u < n - 4; u++) {
    const U = a[u];
    if (buy ? !(U.close > U.open) : !(U.close < U.open)) continue;                                   // BUY breaker = former bearish OB (last UP candle)
    if (!a.slice(u + 1, u + 4).some(c => buy ? c.close < U.low : c.close > U.high)) continue;        // it really drove price away
    for (let k = u + 2; k < n; k++) {
      const c = a[k], body = Math.abs(c.close - c.open), range = Math.max(1e-8, c.high - c.low);
      const through = buy ? c.close > U.high : c.close < U.low, disp = body >= avgBodyBefore(a, k) * 1.2 && body / range >= .5 && (buy ? c.close > c.open : c.close < c.open);
      if (through && disp) { if (!best || k > best.k) best = { u, k, low: U.low, high: U.high }; break; }
    }
  }
  if (!best) return failWith('NO_FAILED_ORDER_BLOCK');
  if (n - 1 - best.k > 30) return failWith('BREAKER_TOO_OLD');
  let { low, high } = best, family = 'BREAKER_REVERSAL', note = 'Failed order block flipped to a breaker', fvgIndex = best.k;
  const after = a.slice(best.k + 1);
  if (after.some(c => buy ? c.close < best.low : c.close > best.high)) return failWith('BREAKER_INVALIDATED');
  if (mode === 'UNICORN') {
    const fv = v74Fvgs(a, best.k - 1).filter(z => z.dir === direction && z.index >= best.k - 1 && z.index <= best.k + 2);
    const ov = fv.map(z => ({ low: Math.max(low, z.low), high: Math.min(high, z.high), index: z.index })).filter(z => z.high - z.low >= Math.max(0.1, 0.08 * atr)).at(-1);
    if (!ov) return failWith('NO_BREAKER_FVG_OVERLAP');
    low = ov.low; high = ov.high; family = 'UNICORN'; note = 'Breaker block overlapping the displacement FVG'; fvgIndex = ov.index;
  }
  if (a.slice(Math.max(best.k, fvgIndex) + 1).some(c => v74Touches(c, low, high))) return failWith(mode === 'UNICORN' ? 'UNICORN_ALREADY_MITIGATED' : 'BREAKER_ALREADY_RETESTED');
  const buf = structuralStopBuffer(a), span = a.slice(best.u, best.k + 1);
  const sl = buy ? Math.min(best.low, ...span.map(c => c.low)) - buf : Math.max(best.high, ...span.map(c => c.high)) + buf;
  const poi = { type: mode === 'UNICORN' ? 'UNICORN' : 'BREAKER', low, high, index: best.k, status: 'FRESH', tags: [mode === 'UNICORN' ? 'UNICORN' : 'BREAKER_BLOCK', 'OB_FAILED_POLARITY_FLIP', 'FVG_WITH_DISPLACEMENT'] };
  return finishV74(buildCandidate(a, direction, poi, sl, opposingCandles, [family, note, 'Displacement through the order block']), a, best.k, best.k);
}
const detectBreakerSetup = (c, d, o = []) => breakerLike(c, d, o, 'BREAKER');
const detectUnicornSetup = (c, d, o = []) => breakerLike(c, d, o, 'UNICORN');
// Mitigation block: failure swing (lower high / higher low that fails to take the prior extreme), MSS through the swing between,
// then the last opposite-colour candle of the failed swing is the block price is expected to revisit.
function detectMitigationSetup(candles, direction, opposingCandles = []) {
  const a = confirmedCandles(candles); if (a.length < 80) return failWith('INSUFFICIENT_DATA');
  const n = a.length, atr = calcAtr(a, 14); if (!(atr > 0)) return failWith('NO_ATR');
  const sell = direction === 'SELL', piv = pivotLevels(a, sell ? 'high' : 'low', 2, 2).filter(p => p.index >= n - 60);
  if (piv.length < 2) return failWith('NO_SWING_PAIR');
  const p2 = piv.at(-1), p1 = piv.at(-2);
  if (p2.index - p1.index < 3) return failWith('SWINGS_TOO_CLOSE');
  if (sell ? !(p2.price < p1.price) : !(p2.price > p1.price)) return failWith('NO_FAILURE_SWING');
  const between = a.slice(p1.index, p2.index + 1), level = sell ? Math.min(...between.map(c => c.low)) : Math.max(...between.map(c => c.high));
  let mss = -1; for (let i = p2.index + 1; i < n; i++) if (sell ? a[i].close < level : a[i].close > level) { mss = i; break; }
  if (mss < 0) return failWith('NO_MSS_AFTER_FAILURE_SWING');
  if (n - 1 - mss > 25) return failWith('MSS_TOO_OLD');
  let mb = null;
  for (let i = p2.index; i >= Math.max(0, p2.index - 2); i--) { const c = a[i]; if (sell ? c.close > c.open : c.close < c.open) { mb = { low: c.low, high: c.high, index: i }; break; } }
  if (!mb) return failWith('NO_MITIGATION_CANDLE');
  if (a.slice(mss + 1).some(c => v74Touches(c, mb.low, mb.high))) return failWith('MITIGATION_BLOCK_ALREADY_TOUCHED');
  const buf = structuralStopBuffer(a), sl = sell ? Math.max(mb.high, p2.price) + buf : Math.min(mb.low, p2.price) - buf;
  const poi = { type: 'MITIGATION_BLOCK', low: mb.low, high: mb.high, index: mb.index, status: 'FRESH', tags: ['MITIGATION_BLOCK', 'FAILURE_SWING'] };
  return finishV74(buildCandidate(a, direction, poi, sl, opposingCandles, ['MITIGATION_BLOCK', 'Failure swing (' + (sell ? 'lower high' : 'higher low') + ') then MSS', 'Unmitigated block of the failed swing']), a, mss, mss);
}
// Turtle Soup: false break of a REAL 20-bar liquidity pool that CLOSES back inside within 3 candles; entry = retest of the reclaimed level.
// Tightened after fuzzing (random markets produced it constantly): the pool must be a genuine range edge (range >= 2.5 ATR, pool >= 8 bars old),
// the raid must go beyond it (>= 0.2 ATR) and the reclaim must be a decisive directional candle closing in its outer 40% and >= 0.25 ATR past the level.
function detectTurtleSoupSetup(candles, direction, opposingCandles = []) {
  const a = confirmedCandles(candles); if (a.length < 80) return failWith('INSUFFICIENT_DATA');
  const n = a.length, atr = calcAtr(a, 14); if (!(atr > 0)) return failWith('NO_ATR');
  const buy = direction === 'BUY'; let found = null, whyNot = null;
  for (let i = Math.max(25, n - 8); i < n; i++) {
    const prior = a.slice(i - 20, i), hi = Math.max(...prior.map(c => c.high)), lo = Math.min(...prior.map(c => c.low)), level = buy ? lo : hi;
    if (buy ? !(a[i].low < level) : !(a[i].high > level)) continue;
    if (hi - lo < 2.5 * atr) { whyNot = 'RANGE_TOO_NARROW'; continue; }
    const first = prior.findIndex(c => buy ? c.low <= level + 0.05 * atr : c.high >= level - 0.05 * atr);
    if (prior.length - first < 8) { whyNot = 'POOL_TOO_YOUNG'; continue; }
    for (let k = i; k <= Math.min(n - 1, i + 3); k++) {
      if (!(buy ? a[k].close > level : a[k].close < level)) continue;
      const seg = a.slice(i, k + 1), extreme = buy ? Math.min(...seg.map(c => c.low)) : Math.max(...seg.map(c => c.high)), rc = a[k], rng = Math.max(1e-8, rc.high - rc.low);
      if (Math.abs(level - extreme) < 0.2 * atr) { whyNot = 'PIERCE_TOO_SHALLOW'; break; }
      const outer = buy ? (rc.close - rc.low) / rng >= 0.6 && rc.close > rc.open : (rc.high - rc.close) / rng >= 0.6 && rc.close < rc.open;
      if (!outer) { whyNot = 'RECLAIM_NOT_DECISIVE'; break; }
      if (Math.abs(rc.close - level) < 0.25 * atr) { whyNot = 'RECLAIM_TOO_WEAK'; break; }
      found = { i, k, level, extreme }; whyNot = null; break;
    }
  }
  if (!found) return failWith(whyNot || 'NO_FALSE_BREAK_RECLAIM');
  const rc = a[found.k], reclaim = Math.abs(rc.close - found.level);
  const half = Math.max(reclaim * 0.5, 0.1 * atr), low = buy ? found.level : found.level - half, high = buy ? found.level + half : found.level;
  const after = a.slice(found.k + 1);
  if (after.some(c => buy ? c.close < found.level : c.close > found.level)) return failWith('RECLAIM_FAILED');
  if (after.some(c => v74Touches(c, low, high))) return failWith('RECLAIM_LEVEL_ALREADY_RETESTED');
  const buf = structuralStopBuffer(a), sl = buy ? found.extreme - buf : found.extreme + buf;
  const poi = { type: 'TURTLE_SOUP', low, high, index: found.k, status: 'FRESH', tags: ['TURTLE_SOUP', 'LIQUIDITY_RECLAIM'] };
  const tsCand = buildCandidate(a, direction, poi, sl, opposingCandles, ['TURTLE_SOUP', 'False break of the 20-bar ' + (buy ? 'low' : 'high') + ', closed back inside', 'Retest of the reclaimed level']);
  if (tsCand) tsCand.sweepExtreme = Number(found.extreme.toFixed(3));
  return finishV74(tsCand, a, found.k, found.k);
}

// V58: SMT divergence (XAU vs XAG). BUY: gold sweeps a low but silver does NOT make a lower low at the same time.
function smtDivergence(gold, silver, direction, sweepTime, lookback=20) {
  const s=confirmedCandles(silver); if(!sweepTime||s.length<lookback+2) return null;
  const idx=s.findIndex(c=>c.time===sweepTime); if(idx<lookback) return null;
  const prior=s.slice(idx-lookback,idx), win=s.slice(idx,Math.min(s.length,idx+2)); // same candle +1 for feed timing
  if(direction==='BUY') { const priorLow=Math.min(...prior.map(c=>c.low)); return {divergence:Math.min(...win.map(c=>c.low))>=priorLow,silverLevel:Number(priorLow.toFixed(3))}; }
  const priorHigh=Math.max(...prior.map(c=>c.high)); return {divergence:Math.max(...win.map(c=>c.high))<=priorHigh,silverLevel:Number(priorHigh.toFixed(3))};
}
// V59 SMC Inducement: the first internal pullback (2/2 pivot) formed after the POI, between POI and price.
// Taken (swept) IDM = retail stops collected, POI is "unlocked". Untaken IDM = price may run it first.
function inducement(candles, direction, poiIndex, poiLow, poiHigh) {
  const a=confirmedCandles(candles), n=a.length; if(!(poiIndex>=0)||poiIndex>=n-4) return null;
  const after=a.slice(poiIndex+1), piv=pivotLevels(after,direction==='BUY'?'low':'high',2,2)
    .filter(p=>direction==='BUY'?p.price>poiHigh:p.price<poiLow);
  if(!piv.length) return null;
  const p=piv[0], absIndex=poiIndex+1+p.index;
  const swept=a.slice(absIndex+1).some(c=>direction==='BUY'?c.low<p.price:c.high>p.price);
  return {level:Number(p.price.toFixed(3)),swept,barsAgo:n-1-absIndex};
}
// V59 RANGE family: sweep of a range edge that closes back inside -> wick CE limit, TP EQ / opposite edge.
function detectRangeSetup(candles, direction) {
  const a=confirmedCandles(candles); if(a.length<80) return failWith('INSUFFICIENT_DATA');
  const n=a.length, atr=calcAtr(a,14); if(!Number.isFinite(atr)||atr<=0) return failWith('NO_ATR');
  const box=a.slice(n-60,n-8), hi=Math.max(...box.map(c=>c.high)), lo=Math.min(...box.map(c=>c.low));
  if(!(hi>lo) || (hi-lo)<atr*3 || (hi-lo)>atr*14) return failWith('NOT_A_TRADABLE_RANGE');
  let si=-1;
  for(let i=n-8;i<n;i++){ const c=a[i]; if(direction==='BUY'?c.low<lo&&c.close>lo:c.high>hi&&c.close<hi) si=i; }
  if(si<0) return failWith('NO_RANGE_EDGE_SWEEP');
  const c=a[si], later=a.slice(si+1), last=a[n-1];
  if(later.some(x=>direction==='BUY'?x.close<lo:x.close>hi)) return failWith('ACCEPTANCE_OUTSIDE_RANGE');
  const bodyEdge=direction==='BUY'?Math.min(c.open,c.close):Math.max(c.open,c.close);
  const extreme=direction==='BUY'?c.low:c.high, entry=(bodyEdge+extreme)/2;
  if(later.some(x=>direction==='BUY'?x.low<=entry:x.high>=entry)) return failWith('RANGE_CE_ALREADY_MITIGATED');
  if(direction==='BUY'?!(entry<last.close):!(entry>last.close)) return failWith('POI_NOT_ON_CORRECT_SIDE');
  if(Math.abs(last.close-entry)>1.25*atr) return failWith('POI_TOO_FAR');
  // SL beyond the sweep extreme, but never tighter than 0.5 ATR (gold spread + noise).
  const buf=Math.max(0.3,atr*0.15); let sl=direction==='BUY'?extreme-buf:extreme+buf;
  if(Math.abs(entry-sl)<atr*0.5) sl=direction==='BUY'?entry-atr*0.5:entry+atr*0.5;
  const risk=Math.abs(entry-sl);
  if(!(risk>0)||risk>=MAX_RISK_PRICE) return failWith('REJECTED:Structural SL risk exceeds cap');
  const eq=(hi+lo)/2, edge=direction==='BUY'?hi-atr*0.1:lo+atr*0.1;
  const rrOf=t=>Math.abs(t-entry)/risk;
  // V62: TP1 = nearest internal liquidity inside the range (realistic), TP2 = EQ, TP3 idea = opposite edge.
  const internal=pivotLevels(a.slice(-60),direction==='BUY'?'high':'low',2,2).map(x=>x.price)
    .filter(x=>direction==='BUY'?(x>last.close&&x<eq):(x<last.close&&x>eq))
    .sort((x,y)=>Math.abs(x-entry)-Math.abs(y-entry));
  const ladder=[...internal,eq,edge];
  const tp1=ladder.find(x=>rrOf(x)>=MIN_RR); if(tp1===undefined) return failWith('REJECTED:No liquidity target with enough R:R');
  const tp2=tp1===edge?null:(ladder.find(x=>x!==tp1&&rrOf(x)>rrOf(tp1)&&(x===eq||x===edge))??null), f=x=>Number(x.toFixed(3));
  return {direction,setupFamily:'RANGE_SWEEP',poiType:'WICK_CE',poiStatus:'FRESH',poiTags:[],poiIndex:si,entryLow:f(Math.min(entry,bodyEdge)),entryHigh:f(Math.max(entry,bodyEdge)),entry:f(entry),sl:f(sl),tp1:f(tp1),tp2:tp2===null?null:f(tp2),rr2:tp2===null?null:Number(rrOf(tp2).toFixed(2)),risk:f(risk),rr:Number(rrOf(tp1).toFixed(2)),atr:f(atr),entryGap:f(Math.abs(last.close-entry)),poiBarsAgo:n-1-si,fvgStatus:'NOT_APPLICABLE',
    rangeHigh:f(hi),rangeLow:f(lo),sweepBarsAgo:n-1-si,sweepExtreme:f(extreme),sweepTime:c.time,mssBarsAgo:n-1-si,candleTime:c.time,dispTickVolRatio:tickVolumeRatio(a,si),
    evidence:['RANGE_SWEEP',`Range ${f(lo)}–${f(hi)} edge swept and closed back inside`,'Entry at sweep wick CE (50%)','SL beyond sweep extreme',`TP1 ${tp1===eq?'range EQ':tp1===edge?'opposite edge':'internal liquidity'}${tp2!==null?`, TP2 ${tp2===eq?'range EQ':'opposite edge'}`:''}`]};
}
// V60 COUNTER_TREND_REVERSAL (ICT order-flow shift). SELL in HTF uptrend (mirror for BUY):
// 1) liquidity raid of the recent high in H1 Premium  2) a BULLISH FVG is closed through after the raid
//    (order-flow shift; it becomes an IFVG)  3) candle-close CHoCH below the leg's last internal low
// 4) entry at the fresh IFVG (or a fresh bearish FVG/OB)  5) SL above the raid  6) TP stops BEFORE the
//    nearest fresh HTF (H1) bullish FVG — counter-trend trades only target the retracement.
function detectCounterTrendSetup(candles, direction, h1Candles, h4Candles) {
  const a=confirmedCandles(candles); if(a.length<80) return failWith('INSUFFICIENT_DATA');
  const sell=direction==='SELL', n=a.length, last=a[n-1], atr=calcAtr(a,14); if(!(atr>0)) return failWith('NO_ATR');
  const b1=trendBias(h1Candles), b4=trendBias(h4Candles);
  if(!(sell?(b1==='BUY'||b4==='BUY'):(b1==='SELL'||b4==='SELL'))) return failWith('NOT_AGAINST_HTF_BIAS');
  // 1. raid: the most extreme candle of the last 30 bars that took the prior 20-bar extreme
  let si=-1;
  for(let i=Math.max(0,n-30);i<n;i++) {
    const prior=a.slice(Math.max(0,i-20),i); if(prior.length<20) continue;
    const took=sell?a[i].high>Math.max(...prior.map(c=>c.high)):a[i].low<Math.min(...prior.map(c=>c.low));
    if(took&&(si<0||(sell?a[i].high>a[si].high:a[i].low<a[si].low))) si=i;
  }
  if(si<0) return failWith('NO_RAID_OF_EXTREME');
  const extreme=sell?a[si].high:a[si].low;
  if(a.slice(si+1).some(c=>sell?c.high>extreme:c.low<extreme)) return failWith('RAID_EXTREME_ALREADY_BROKEN');
  const range=dealingRange(h1Candles); if(!range) return failWith('NO_DEALING_RANGE');
  if(sell?extreme<range.eq:extreme>range.eq) return failWith('RAID_NOT_FROM_PREMIUM_DISCOUNT');                     // must raid from HTF Premium/Discount
  // 2. order-flow shift: a with-trend FVG closed through AFTER the raid
  let shift=null;
  for(let k=Math.max(2,si-25);k<n;k++) {
    const L=a[k-2], R=a[k];
    const zone=sell?(L.high<R.low?{low:L.high,high:R.low}:null):(L.low>R.high?{low:R.high,high:L.low}:null);
    if(!zone) continue;
    for(let j=Math.max(k+1,si+1);j<n;j++){ if(sell?a[j].close<zone.low:a[j].close>zone.high){ if(!shift||j>shift.failedAt) shift={...zone,index:k,failedAt:j}; break; } }
  }
  if(!shift) return failWith('NO_FVG_SHIFT_AFTER_RAID');
  // 3. CHoCH: close beyond the last internal swing that launched the raid leg
  const legPiv=pivotLevels(a.slice(Math.max(0,si-20),si+1),sell?'low':'high',2,2);
  if(!legPiv.length) return failWith('NO_LEG_PIVOT_FOR_CHOCH');
  const chochLevel=legPiv[legPiv.length-1].price;
  let ci=-1; for(let j=si+1;j<n;j++) if(sell?a[j].close<chochLevel:a[j].close>chochLevel){ci=j;break;}
  if(ci<0) return failWith('NO_CHOCH_AFTER_RAID');
  // 4. POI: fresh IFVG (failed with-trend FVG), else a fresh FVG/OB from the shift displacement
  let poi=null;
  const afterFail=a.slice(shift.failedAt+1);
  const ifvgTouched=afterFail.some(c=>sell?c.high>=shift.low:c.low<=shift.high);
  const ifvgBroken=afterFail.some(c=>sell?c.close>shift.high:c.close<shift.low);
  if(!ifvgTouched&&!ifvgBroken) poi={type:'IFVG',low:shift.low,high:shift.high,index:shift.failedAt,status:'FRESH',tags:['INVERSION_FVG']};
  if(!poi) poi=findFreshPoi(a,direction,Math.max(2,shift.failedAt-2),n-1,shift.failedAt);
  if(!poi) return failWith('NO_FRESH_IFVG_POI');
  const entry=(poi.low+poi.high)/2;
  if(sell?!(entry>last.close):!(entry<last.close)) return failWith('POI_NOT_ON_CORRECT_SIDE');
  if(Math.abs(last.close-entry)>1.75*atr||n-1-poi.index>24) return failWith('POI_TOO_FAR_OR_OLD');
  // 5. SL beyond the raid extreme (min 0.5 ATR from entry)
  const buf=Math.max(0.3,atr*0.15); let sl=sell?extreme+buf:extreme-buf;
  if(Math.abs(sl-entry)<atr*0.5) sl=sell?entry+atr*0.5:entry-atr*0.5;
  const risk=Math.abs(sl-entry); if(!(risk>0)||risk>=MAX_RISK_PRICE) return failWith('REJECTED:Structural SL risk exceeds cap');
  // 6. targets: internal liquidity / H1 EQ, capped before the nearest fresh H1 with-trend FVG (HTF barrier)
  const h=confirmedCandles(h1Candles).slice(-80); let barrier=null;
  for(let k=2;k<h.length;k++) {
    const L=h[k-2], R=h[k];
    const z=sell?(L.high<R.low?{low:L.high,high:R.low}:null):(L.low>R.high?{low:R.high,high:L.low}:null);
    if(!z) continue;
    const filled=h.slice(k+1).some(c=>sell?c.low<=z.low:c.high>=z.high);
    const ahead=sell?z.high<last.close:z.low>last.close;
    if(!filled&&ahead){ const edge=sell?z.high:z.low; if(barrier===null||(sell?edge>barrier:edge<barrier)) barrier=edge; }
  }
  const pools=pivotLevels(a.slice(-80),sell?'low':'high',2,2).map(x=>x.price).concat([range.eq])
    .filter(x=>sell?(x<entry&&x<last.close):(x>entry&&x>last.close))
    .filter(x=>barrier===null||(sell?x>=barrier:x<=barrier))
    .sort((x,y)=>Math.abs(x-entry)-Math.abs(y-entry));
  const rrOf=t=>Math.abs(t-entry)/risk;
  let tp1=pools.find(x=>rrOf(x)>=MIN_RR);
  const barrierTp=barrier===null?null:(sell?barrier+atr*0.1:barrier-atr*0.1);
  if(tp1===undefined&&barrierTp!==null&&rrOf(barrierTp)>=MIN_RR) tp1=barrierTp;
  if(tp1===undefined) return failWith('REJECTED:No liquidity target with enough R:R');
  const tp2=barrierTp!==null&&(sell?barrierTp<tp1:barrierTp>tp1)?barrierTp:null, f=x=>Number(x.toFixed(3));
  return {direction,setupFamily:'COUNTER_TREND_REVERSAL',counterTrend:true,riskAdvice:'HALF_RISK',poiType:poi.type,poiStatus:'FRESH',poiTags:poi.tags||[],poiIndex:poi.index,
    entryLow:f(Math.min(poi.low,poi.high)),entryHigh:f(Math.max(poi.low,poi.high)),entry:f(entry),sl:f(sl),tp1:f(tp1),tp2:tp2===null?null:f(tp2),rr2:tp2===null?null:Number(rrOf(tp2).toFixed(2)),
    risk:f(risk),rr:Number(rrOf(tp1).toFixed(2)),atr:f(atr),entryGap:f(Math.abs(last.close-entry)),poiBarsAgo:n-1-poi.index,fvgStatus:'NOT_APPLICABLE',htfBarrier:barrier===null?null:f(barrier),
    sweepBarsAgo:n-1-si,sweepExtreme:f(extreme),sweepTime:a[si].time,mssBarsAgo:n-1-ci,chochLevel:f(chochLevel),shiftZone:{low:f(shift.low),high:f(shift.high),barsAgo:n-1-shift.failedAt},candleTime:a[ci].time,dispTickVolRatio:tickVolumeRatio(a,shift.failedAt),
    evidence:['COUNTER_TREND_REVERSAL',`${sell?'BSL':'SSL'} raided at ${f(extreme)} in H1 ${sell?'Premium':'Discount'}`,`Order-flow shift: ${sell?'bullish':'bearish'} FVG ${f(shift.low)}–${f(shift.high)} closed through`,`CHoCH by close beyond ${f(chochLevel)}`,
      poi.type==='IFVG'?'Entry at fresh Inversion FVG (CE)':`Entry at fresh ${poi.type}`,'SL beyond raid extreme',barrier===null?'No fresh H1 barrier ahead':`TP capped before H1 ${sell?'bullish':'bearish'} FVG ${f(barrier)}`,'Counter-trend: use HALF normal risk']};
}
function findFreshPoi(candles, direction, startIndex=2, endIndex=candles.length-1, impulseIndex=endIndex) {
  const a=candles, n=a.length, bull=direction==='BUY';
  const candidates=[];
  // FVG: a three-candle imbalance formed at/after the impulse.
  for(let i=Math.max(2,startIndex);i<=Math.min(n-1,endIndex);i++) {
    const left=a[i-2], right=a[i];
    let zone=null;
    if(bull&&left.high<right.low) zone={type:'FVG',low:left.high,high:right.low,index:i};
    if(!bull&&left.low>right.high) zone={type:'FVG',low:right.high,high:left.low,index:i};
    if(zone) {
      const later=a.slice(i+1);
      const touched=bull?later.some(c=>c.low<=zone.high):later.some(c=>c.high>=zone.low);
      const filled=bull?later.some(c=>c.low<=zone.low):later.some(c=>c.high>=zone.high);
      zone.status=filled?'FILLED':touched?'PARTIALLY_MITIGATED':'FRESH';
      if(zone.status==='FRESH') candidates.push(zone);
    }
  }
  // Order Block: last opposite candle immediately before the impulse.
  // Use its full range; only candles AFTER the impulse can mitigate it.
  for(let i=Math.min(n-2,impulseIndex-1);i>=Math.max(1,impulseIndex-5);i--) {
    const c=a[i], opposite=bull?c.close<c.open:c.close>c.open;
    if(!opposite) continue;
    // V57: a valid OB must be followed by displacement that leaves an imbalance (FVG) in the leg.
    let legFvg=false;
    for(let k=i+2;k<=Math.min(n-1,impulseIndex+2);k++) { if(bull?a[k-2].high<a[k].low:a[k-2].low>a[k].high){legFvg=true;break;} }
    if(!legFvg) continue;
    const zone={type:'OB',low:c.low,high:c.high,index:i,tags:[]};
    const prior10=a.slice(Math.max(0,i-10),i), leg=a.slice(i,Math.min(n,impulseIndex+1));
    if(prior10.length&&(bull?c.low<Math.min(...prior10.map(x=>x.low)):c.high>Math.max(...prior10.map(x=>x.high)))) zone.tags.push('OB_SWEPT_LIQUIDITY');
    if(leg.length&&(bull?c.low<=Math.min(...leg.map(x=>x.low)):c.high>=Math.max(...leg.map(x=>x.high)))) zone.tags.push('EXTREME_OB');
    // The impulse itself may originate inside the OB; only subsequent candles count as mitigation.
    const later=[...a.slice(i+1,impulseIndex),...a.slice(impulseIndex+1)];
    const touched=bull?later.some(x=>x.low<=zone.high && x.high>=zone.low):later.some(x=>x.high>=zone.low && x.low<=zone.high);
    const filled=bull?later.some(x=>x.low<=zone.low):later.some(x=>x.high>=zone.high);
    zone.status=filled?'FILLED':touched?'PARTIALLY_MITIGATED':'FRESH';
    if(zone.status==='FRESH') candidates.push(zone);
  }
  // V59: rank by SMC quality first (extreme / liquidity-sweeping OB), then recency.
  const rank=z=>(z.tags||[]).length*2;
  candidates.sort((x,y)=>rank(y)-rank(x) || y.index-x.index || (x.type==='FVG'?-1:1));
  return candidates[0]||null;
}
// V73.4: setups that found a valid POI but were then rejected INSIDE buildCandidate used to vanish without a trace.
// Recording is switched on only around the live scan's detection step (never during replay/backtest) and each
// (reason x setup x candle) is counted once per 24 h, so repeated 60 s scans do not inflate the numbers.
const silentRejectEvents=new Map(); let silentRejectRecording=false;
function noteSilentReject(reason, key) {
  if(!silentRejectRecording) return;
  const k=`${reason}|${key}`; if(silentRejectEvents.has(k)) return;
  silentRejectEvents.set(k,{t:Date.now(),reason});
  if(silentRejectEvents.size>3000) { const oldest=[...silentRejectEvents.entries()].sort((x,y)=>x[1].t-y[1].t).slice(0,500); for(const [kk] of oldest) silentRejectEvents.delete(kk); }
}
function computeSilentRejectStats() {
  const now=Date.now(), counts=new Map();
  for(const [k,v] of silentRejectEvents) { if(now-v.t>24*3600000) { silentRejectEvents.delete(k); continue; } counts.set(v.reason,(counts.get(v.reason)||0)+1); }
  return { windowHours:24, total:[...counts.values()].reduce((x,y)=>x+y,0), reasons:[...counts.entries()].sort((x,y)=>y[1]-x[1]).slice(0,8).map(([reason,count])=>({reason,count})) };
}
function buildCandidate(a, direction, poi, sl, opposingCandles=[], evidence=[]) {
  if(!poi || poi.status!=='FRESH') return null;
  const n=a.length, last=a[n-1], entry=(poi.low+poi.high)/2;
  const rejKey=`${direction}|${last.time}|${poi.type}|${entry.toFixed(1)}`;
  const reject=reason=>{ noteSilentReject(reason,rejKey); detectFail='REJECTED:'+reason; return null; };
  let swingWidened=false, protectedRef=null;
  // MTF protected-swing validation: an M15 stop cannot sit inside the latest
  // confirmed H1/H4 protected swing. Widen structurally; the risk cap below may reject it.
  if(PROTECTED_SWING_SL) for (const raw of opposingCandles) {
    const higher=confirmedCandles(raw); if(higher.length<30) continue;
    const side=direction==='BUY'?'low':'high';
    const swings=pivotLevels(higher.slice(-80),side,2,2);
    if(!swings.length) continue;
    const protectedSwing=swings[swings.length-1].price;
    const buffer=structuralStopBuffer(higher);
    if(direction==='BUY' && sl>=protectedSwing) { sl=Math.min(sl,protectedSwing-buffer); swingWidened=true; protectedRef=protectedSwing; }
    if(direction==='SELL' && sl<=protectedSwing) { sl=Math.max(sl,protectedSwing+buffer); swingWidened=true; protectedRef=protectedSwing; }
  }
  const risk=Math.abs(entry-sl);
  if(!(risk>0)) return null;
  if(risk>=MAX_RISK_PRICE) return reject(swingWidened?'SL beyond H1/H4 protected swing makes risk exceed cap':'Structural SL risk exceeds cap');
  const pools=[];
  for(const cs0 of [a,...opposingCandles]) {
    const cs=confirmedCandles(cs0); if(cs.length<15) continue;
    const ps=pivotLevels(cs,direction==='BUY'?'high':'low',2,2);
    for(const x of ps) if(direction==='BUY'?x.price>entry&&x.price>last.close:x.price<entry&&x.price<last.close) pools.push(x.price);
  }
  // TP1 = nearest opposing liquidity. TP2 is optional and must be realistically reachable;
  // never use a remote H4 pivot merely because it is the farthest available swing.
  const ordered=[...new Set(pools)].sort((x,y)=>direction==='BUY'?x-y:y-x);
  // Ignore liquidity already taken after its pivot formed. Walk outward until the
  // first reachable opposing pool satisfies minimum R:R; never invent a remote TP.
  const eligible=ordered.filter(level=>{
    const sourceSets=[a,...opposingCandles].map(confirmedCandles);
    const matches=sourceSets.flatMap(cs=>pivotLevels(cs,direction==='BUY'?'high':'low',2,2)
      .filter(p=>Math.abs(p.price-level)<0.001)
      .map(p=>({cs,p}))); 
    return matches.length>0 && matches.every(({cs,p})=>!cs.slice(p.index+1).some(c=>direction==='BUY'?c.high>=level:c.low<=level));
  });
  // V73.4: nearest unmitigated opposing H1/H4 FVG/OB ahead of entry (HTF_BARRIER_MODE).
  // TRIM  = TP1 must be in FRONT of that zone (a liquidity pool, else the zone edge itself, if R:R >= MIN_RR);
  // BLOCK = drop the setup when the first valid TP lies at/behind the zone (V73.3 behaviour); OFF = ignore.
  let barrierEdge=null;
  if(HTF_BARRIER_MODE!=='OFF') {
    const opposingDirection=direction==='BUY'?'SELL':'BUY';
    for (const raw of opposingCandles) {
      const higher=confirmedCandles(raw); if(higher.length<40) continue;
      const barrier=findFreshPoi(higher,opposingDirection,Math.max(2,higher.length-45),higher.length-1,higher.length-1);
      if(!barrier || barrier.status!=='FRESH') continue;
      const zLow=Math.min(barrier.low,barrier.high), zHigh=Math.max(barrier.low,barrier.high);
      if(direction==='BUY'?!(zLow>entry):!(zHigh<entry)) continue;           // only zones AHEAD of entry
      const edge=direction==='BUY'?zLow:zHigh;
      barrierEdge=barrierEdge===null?edge:(direction==='BUY'?Math.min(barrierEdge,edge):Math.max(barrierEdge,edge));
    }
  }
  const beforeBarrier=level=>barrierEdge===null||(direction==='BUY'?level<barrierEdge:level>barrierEdge);
  const baseTarget=eligible.find(level=>Math.abs(level-entry)/risk>=MIN_RR);
  if(HTF_BARRIER_MODE==='BLOCK' && Number.isFinite(baseTarget) && !beforeBarrier(baseTarget)) return reject('Opposing H1/H4 FVG/OB in front of TP1');
  let target=HTF_BARRIER_MODE==='TRIM'
    ? eligible.find(level=>Math.abs(level-entry)/risk>=MIN_RR && beforeBarrier(level))
    : baseTarget;
  let barrierTrimmed=false;
  // TRIM: no liquidity pool in front of the barrier gives the minimum R:R -> place TP1 just in front of the
  // opposing zone itself (instead of discarding the setup), but only if that still meets MIN_RR.
  if(HTF_BARRIER_MODE==='TRIM' && !Number.isFinite(target) && barrierEdge!==null) {
    const atr0=calcAtr(a,14);
    if(Number.isFinite(atr0)&&atr0>0) {
      const pad=Math.max(0.2,0.05*atr0), edgeTp=direction==='BUY'?barrierEdge-pad:barrierEdge+pad;
      if((direction==='BUY'?edgeTp>entry:edgeTp<entry) && Math.abs(edgeTp-entry)/risk>=MIN_RR) { target=edgeTp; barrierTrimmed=true; }
    }
  }
  const farthest=eligible.length?(direction==='BUY'?Math.max(...eligible):Math.min(...eligible)):null;
  if(!Number.isFinite(target)) return reject(barrierEdge!==null&&Number.isFinite(baseTarget)?'Opposing H1/H4 FVG/OB in front of TP1 (R:R too low before it)':'No liquidity target with enough R:R');
  const rr=Math.abs(target-entry)/risk;
  const atr=calcAtr(a,14); if(!Number.isFinite(atr)||atr<=0) return null;
  const tp1Distance=Math.abs(target-entry);
  const tp1TooFar=tp1Distance>4*atr || rr>6;
  const farthestR=Number.isFinite(farthest)?Math.abs(farthest-entry)/risk:Infinity;
  const farthestAtr=Number.isFinite(farthest)?Math.abs(farthest-entry)/atr:Infinity;
  const external0=Number.isFinite(farthest)&&farthest!==target&&farthestR<=4&&farthestAtr<=4?farthest:null;
  const external=(HTF_BARRIER_MODE==='TRIM'&&external0!==null&&!beforeBarrier(external0))?null:external0;   // TP2 never sits behind an opposing H1/H4 zone
  const entryGap=Math.abs(last.close-entry);
  const correctlyPositioned=direction==='BUY'?entry<last.close:entry>last.close;
  const poiAge=n-1-poi.index;
  // Never chase a stale POI; a valid level must remain fresh and reasonably reachable.
  if(!correctlyPositioned) return reject('POI not on the correct side of price');
  if(entryGap>1.75*atr) return reject('POI too far from price (>1.75 ATR)');
  if(poiAge>24) return reject('POI too old (>24 bars)');
  const low=Number(Math.min(poi.low,poi.high).toFixed(3)), high=Number(Math.max(poi.low,poi.high).toFixed(3));
  // V74.12: the structural validator needs a reference the SL must clear. Default = far edge of the POI; detectors that know the
  // raid/sweep extreme overwrite it with sweepExtreme, and a widened protected-swing stop reports that swing.
  const invalidationPrice=Number((direction==='BUY'?Math.min(poi.low,poi.high):Math.max(poi.low,poi.high)).toFixed(3));
  return {direction,invalidationPrice,...(protectedRef!==null?{protectedSwing:Number(protectedRef.toFixed(3))}:{}),setupFamily:evidence[0]||'LIQUIDITY_REVERSAL',poiType:poi.type,poiStatus:poi.status,entryLow:low,entryHigh:high,entry:Number(entry.toFixed(3)),sl:Number(sl.toFixed(3)),poiTags:poi.tags||[],poiIndex:poi.index,tp1:Number(target.toFixed(3)),tp2:external!==null?Number(external.toFixed(3)):null,rr2:external!==null?Number((Math.abs(external-entry)/risk).toFixed(2)):null,risk:Number(risk.toFixed(3)),rr:Number(rr.toFixed(2)),atr:Number(atr.toFixed(3)),tp1Distance:Number(tp1Distance.toFixed(3)),tp1TooFar,entryGap:Number(entryGap.toFixed(3)),poiBarsAgo:n-1-poi.index,fvgStatus:poi.type==='FVG'?poi.status:'NOT_APPLICABLE',candleTime:last.time,evidence:[...evidence,`${poi.type} fresh and unmitigated`, 'Structural SL', barrierTrimmed?'TP1 placed in front of opposing H1/H4 FVG/OB (no liquidity pool with enough R:R before it)':'TP1 nearest opposing liquidity', external!==null?'TP2 capped to a reachable liquidity objective':'TP2 omitted: no realistic secondary liquidity target',...(tp1TooFar?['TP1 distant: WATCH until nearer liquidity / better R:R forms']:[])]};
}
function detectSetup(candles, direction, opposingCandles=[]) {
  const a=confirmedCandles(candles); if(a.length<80) return failWith('INSUFFICIENT_DATA');
  const n=a.length;
  // Reversal family: sweep -> displacement -> candle-close MSS -> fresh FVG OR OB.
  let sweep=null, sweepIndex=-1;
  // Search a wider recent window so valid sweeps are not missed merely
  // because they formed just outside the previous 18-candle cutoff.
  for(let i=Math.max(25,n-30);i<n;i++) {
    const prior=a.slice(Math.max(0,i-20),i); if(prior.length<12) continue;
    const hi=Math.max(...prior.map(c=>c.high)), lo=Math.min(...prior.map(c=>c.low)), x=a[i];
    if(direction==='BUY'&&x.low<lo&&x.close>lo){sweep={level:lo,extreme:x.low,time:x.time};sweepIndex=i;}
    if(direction==='SELL'&&x.high>hi&&x.close<hi){sweep={level:hi,extreme:x.high,time:x.time};sweepIndex=i;}
  }
  if(!sweep) return failWith('NO_LIQUIDITY_SWEEP');
  // MSS should break the nearest meaningful internal swing in the
  // opposite direction, not the extreme of the entire 25-bar range.
  // Use confirmed pivots before the sweep; fall back to a short local range.
  const structureBase=a.slice(Math.max(0,sweepIndex-24),sweepIndex);
  const internalPivots=pivotLevels(structureBase,direction==='BUY'?'high':'low',2,2);
  const recentInternal=internalPivots.at(-1);
  const fallbackBase=structureBase.slice(-8);
  if(!fallbackBase.length) return failWith('NO_STRUCTURE_REFERENCE');
  const structureRef=recentInternal
    ? recentInternal.price
    : direction==='BUY'
      ? Math.max(...fallbackBase.map(c=>c.high))
      : Math.min(...fallbackBase.map(c=>c.low));
  const priorBodies=a.slice(Math.max(0,sweepIndex-30),sweepIndex).map(c=>Math.abs(c.close-c.open));
  const avgBody=priorBodies.reduce((x,y)=>x+y,0)/Math.max(1,priorBodies.length);
  let displacementIndex=-1;
  for(let i=sweepIndex+1;i<n;i++) {
    const x=a[i], range=Math.max(1e-8,x.high-x.low), body=Math.abs(x.close-x.open);
    const aligned=direction==='BUY'?x.close>x.open&&x.close>x.low+range*.75:x.close<x.open&&x.close<x.low+range*.25;
    if(aligned&&body>=avgBody*1.35&&body/range>=.55&&tickVolumeOk(a,i)){displacementIndex=i;break;}
  }
  const prog={detector:'reversal',level:sweep.level,extreme:sweep.extreme,structureRef,sweepBarsAgo:n-1-sweepIndex};
  if(displacementIndex<0) { noteProgress({...prog,stage:'AWAITING_DISPLACEMENT'}); return failWith('NO_DISPLACEMENT_AFTER_SWEEP'); }
  let mssIndex=-1;
  for(let i=displacementIndex;i<n;i++) if(direction==='BUY'?a[i].close>structureRef:a[i].close<structureRef){mssIndex=i;break;}
  if(mssIndex<0) { noteProgress({...prog,stage:'AWAITING_MSS'}); return failWith('NO_MSS_AFTER_DISPLACEMENT'); }
  const poi=findFreshPoi(a,direction,Math.max(2,displacementIndex),n-1,displacementIndex);
  if(!poi) { noteProgress({...prog,stage:'AWAITING_FRESH_POI'}); return failWith('NO_FRESH_POI_AFTER_MSS'); }
  const slBuf=structuralStopBuffer(a);
  const sl=direction==='BUY'?Math.min(sweep.extreme,...a.slice(sweepIndex,displacementIndex+1).map(c=>c.low))-slBuf:Math.max(sweep.extreme,...a.slice(sweepIndex,displacementIndex+1).map(c=>c.high))+slBuf;
  const candidate=buildCandidate(a,direction,poi,sl,opposingCandles,['LIQUIDITY_REVERSAL','Liquidity wick sweep','Post-sweep displacement','MSS candle close']);
  if(!candidate) return null;
  candidate.dispTickVolRatio=tickVolumeRatio(a,displacementIndex); candidate.sweepBarsAgo=n-1-sweepIndex; candidate.mssBarsAgo=n-1-mssIndex; candidate.sweepTime=sweep.time; candidate.sweepExtreme=Number(sweep.extreme.toFixed(3)); candidate.candleTime=a[mssIndex].time;
  return candidate;
}
// V67: Breakout -> retest -> rejection. A breakout must take valid swing liquidity
// (or a clustered EQH/EQL pool) AND leave a displacement FVG on the break candle.
// A simple close beyond an arbitrary 30-bar extreme is not sufficient.
function detectBreakoutRetestSetup(candles, direction, opposingCandles=[]) {
  const a=confirmedCandles(candles); if(a.length<90) return failWith('INSUFFICIENT_DATA');
  const n=a.length, atr=calcAtr(a,14), last=a[n-1]; if(!(atr>0)) return failWith('NO_ATR');
  const start=Math.max(45,n-18);
  let chosen=null;
  for(let i=start;i<n-2;i++) {
    const prior=a.slice(Math.max(0,i-80),i); if(prior.length<35) continue;
    const side=direction==='BUY'?'high':'low';
    const pivots=pivotLevels(prior,side,3,3);
    const levels=[];
    // A valid swing must be confirmed and followed by a meaningful pullback,
    // matching the structural validation used by marketStructure().
    for(const p of pivots) {
      const pivotCandle=prior[p.index];
      const after=prior.slice(p.index+1,Math.min(prior.length,p.index+21));
      const valid=direction==='BUY'
        ? after.some(x=>x.low<pivotCandle.low)
        : after.some(x=>x.high>pivotCandle.high);
      if(valid) levels.push({level:p.price,kind:'VALID_SWING'});
    }
    // Equal highs/lows are genuine pooled liquidity when at least two confirmed
    // pivots cluster within 0.12 ATR (with a small absolute-price tolerance).
    const tolerance=Math.max(0.08,atr*0.12);
    for(let k=0;k<pivots.length;k++) {
      const matches=pivots.filter(x=>Math.abs(x.price-pivots[k].price)<=tolerance);
      if(matches.length>=2) {
        const level=matches.reduce((sum,x)=>sum+x.price,0)/matches.length;
        levels.push({level,kind:direction==='BUY'?'EQH':'EQL',touches:matches.length});
      }
    }
    const unique=[];
    for(const x of levels) if(!unique.some(y=>Math.abs(y.level-x.level)<=tolerance/2)) unique.push(x);
    const c=a[i], range=Math.max(1e-8,c.high-c.low), body=Math.abs(c.close-c.open);
    const bullishFvg=direction==='BUY'&&a[i-2].high<c.low;
    const bearishFvg=direction==='SELL'&&a[i-2].low>c.high;
    const hasDisplacementFvg=bullishFvg||bearishFvg;
    const displacement=body/range>=0.5&&body>=atr*0.65;
    if(!hasDisplacementFvg||!displacement) continue;
    const crossed=unique.filter(x=>direction==='BUY'
      ? c.open<=x.level&&c.close>x.level
      : c.open>=x.level&&c.close<x.level);
    if(!crossed.length) continue;
    // Select the nearest meaningful liquidity level actually crossed by this candle.
    crossed.sort((x,y)=>direction==='BUY'?y.level-x.level:x.level-y.level);
    const broken=crossed[0];
    for(let j=i+1;j<Math.min(n,i+7);j++) {
      const r=a[j];
      const retest=direction==='BUY'?r.low<=broken.level+atr*0.12&&r.close>broken.level:r.high>=broken.level-atr*0.12&&r.close<broken.level;
      if(!retest) continue;
      const lo=broken.level-atr*0.10, hi=broken.level+atr*0.10;
      const reMitigated=a.slice(j+1).some(x=>x.low<=hi&&x.high>=lo);
      if(reMitigated) continue;
      chosen={level:broken.level,levelKind:broken.kind,levelTouches:broken.touches||1,index:j,breakoutIndex:i,low:lo,high:hi,retest:r};
    }
  }
  if(!chosen) return failWith('NO_BREAKOUT_WITH_DISPLACEMENT_FVG');
  const entry=(chosen.low+chosen.high)/2;
  if(direction==='BUY'?entry>=last.close:entry<=last.close) return failWith('RETEST_NOT_ON_CORRECT_SIDE');
  // Preserve structural retest invalidation and a minimum 0.50 ATR noise buffer.
  // The hard risk cap remains in buildCandidate; never tighten SL to force a trade.
  const structuralSl=direction==='BUY'
    ? Math.min(chosen.retest.low,chosen.level)-Math.max(0.15,atr*0.12)
    : Math.max(chosen.retest.high,chosen.level)+Math.max(0.15,atr*0.12);
  const minStop=atr*0.50;
  const sl=direction==='BUY' ? Math.min(structuralSl,entry-minStop) : Math.max(structuralSl,entry+minStop);
  const poi={type:'BREAKER_RETEST',low:chosen.low,high:chosen.high,index:chosen.index,status:'FRESH',tags:['FVG_WITH_DISPLACEMENT','BREAKOUT_RETEST','LEVEL_FLIP']};
  const candidate=buildCandidate(a,direction,poi,sl,opposingCandles,['BREAKOUT_RETEST',`${chosen.levelKind} liquidity broken (${chosen.level.toFixed(3)})`,`Displacement candle left ${direction==='BUY'?'bullish':'bearish'} FVG`,`Retest rejection of broken liquidity level`]);
  if(!candidate) return null;
  candidate.breakoutLevel=Number(chosen.level.toFixed(3));
  candidate.breakoutLevelType=chosen.levelKind;
  candidate.breakoutLiquidityTouches=chosen.levelTouches;
  candidate.breakoutBarsAgo=n-1-chosen.breakoutIndex;
  candidate.mssBarsAgo=n-1-chosen.index;
  candidate.candleTime=chosen.retest.time;
  return candidate;
}
// V64: AMD distribution is recognized only when the completed Asian range has
// actually been raided and the normal sweep/displacement/MSS engine confirms it.
function detectAmdSetup(candles, direction, asian, opposingCandles=[]) {
  if(!asian) return failWith('NO_ASIAN_RANGE');
  if(!(direction==='BUY'?asian.sweptLow:asian.sweptHigh)) return failWith('ASIAN_RANGE_NOT_SWEPT');
  const c=detectSetup(candles,direction,opposingCandles); if(!c) return null;   // keeps the reversal detector's failure code
  c.setupFamily='AMD_DISTRIBUTION';
  c.evidence=[...(c.evidence||[]),'AMD context: Asian range liquidity raid','Manipulation followed by displacement/MSS'];
  return c;
}
// V64: Silver Bullet time windows in New York local time (DST-safe).
// A valid ICT setup is still required; time alone never creates a signal.
function silverBulletWindow(date=new Date()) {
  const {weekday,hour}=nyParts(date);
  if(weekday==='Sat'||weekday==='Sun'||(weekday==='Fri'&&hour>=17)) return null;
  if((hour>=3&&hour<4)||(hour>=10&&hour<11)||(hour>=14&&hour<15))
    return hour<4?'LONDON_3_4':hour<11?'NY_AM_10_11':'NY_PM_14_15';
  return null;
}
function detectSilverBulletSetup(candles, direction, opposingCandles=[]) {
  const window=silverBulletWindow(); if(!window) return failWith('OUTSIDE_SILVER_BULLET_WINDOW');
  const c=detectSetup(candles,direction,opposingCandles); if(!c) return null;   // keeps the reversal detector's failure code
  c.setupFamily='SILVER_BULLET';
  c.silverBulletWindow=window;
  c.evidence=[...(c.evidence||[]),`Silver Bullet window ${window} (New York time)`];
  return c;
}
function calculateOteConfluence(candidate, candles) {
  if(!candidate?.sweepTime) return {matched:false,zone:null};
  const a=confirmedCandles(candles), idx=a.findIndex(c=>c.time===candidate.sweepTime);
  if(idx<0||idx>=a.length-3) return {matched:false,zone:null};
  const leg=a.slice(idx), direction=candidate.direction;
  const start=direction==='BUY'?Math.min(...leg.map(c=>c.low)):Math.max(...leg.map(c=>c.high));
  const end=direction==='BUY'?Math.max(...leg.map(c=>c.high)):Math.min(...leg.map(c=>c.low));
  const span=Math.abs(end-start); if(!(span>0)) return {matched:false,zone:null};
  const z=direction==='BUY'?{low:end-span*.79,high:end-span*.62}:{low:end+span*.62,high:end+span*.79};
  const matched=candidate.entry>=z.low&&candidate.entry<=z.high;
  return {matched,zone:{low:Number(z.low.toFixed(3)),high:Number(z.high.toFixed(3))}};
}

function detectContinuationSetup(candles, direction, opposingCandles=[]) {
  const a=confirmedCandles(candles); if(a.length<80) return failWith('INSUFFICIENT_DATA'); if(trendBias(a)!==direction) return failWith('TREND_BIAS_MISMATCH');
  const n=a.length, recentStart=Math.max(30,n-14), avgBody=a.slice(-31,-1).reduce((sum,c)=>sum+Math.abs(c.close-c.open),0)/30;
  let impulse=-1, brokenLevel=null;
  for(let i=recentStart;i<n;i++) {
    const before=a.slice(Math.max(0,i-35),i), piv=pivotLevels(before,direction==='BUY'?'high':'low',2,2);
    if(!piv.length) continue;
    const level=direction==='BUY'?Math.max(...piv.map(x=>x.price)):Math.min(...piv.map(x=>x.price));
    const c=a[i], range=Math.max(1e-8,c.high-c.low), body=Math.abs(c.close-c.open);
    const directional=direction==='BUY'?c.close>c.open&&c.close>level:c.close<c.open&&c.close<level;
    if(directional&&body>=avgBody*1.2&&body/range>=.52&&tickVolumeOk(a,i)){impulse=i;brokenLevel=level;}
  }
  if(impulse<0) return failWith('NO_IMPULSE_PULLBACK');
  const poi=findFreshPoi(a,direction,Math.max(2,impulse),n-1,impulse); if(!poi) return failWith('NO_FRESH_POI_AFTER_IMPULSE');
  const structure=a.slice(Math.max(0,impulse-30),impulse+1);
  const slBuf=structuralStopBuffer(a);
  const sl=direction==='BUY'?Math.min(...structure.map(c=>c.low))-slBuf:Math.max(...structure.map(c=>c.high))+slBuf;
  const candidate=buildCandidate(a,direction,poi,sl,opposingCandles,['TREND_CONTINUATION','Trend structure + directional BOS','Displacement close beyond confirmed swing']);
  if(!candidate) return null;
  candidate.dispTickVolRatio=tickVolumeRatio(a,impulse); candidate.bosLevel=Number(brokenLevel.toFixed(3)); candidate.mssBarsAgo=n-1-impulse; candidate.candleTime=a[impulse].time;
  return candidate;
}
function confirmDirection(candles, direction) {
  const a=confirmedCandles(candles); if(a.length<45) return false;
  if(trendBias(a)===direction) return true;
  const n=a.length, start=Math.max(25,n-10), avg=a.slice(-31,-1).reduce((sum,c)=>sum+Math.abs(c.close-c.open),0)/30;
  for(let i=start;i<n;i++) {
    const prior=a.slice(Math.max(0,i-30),i), piv=pivotLevels(prior,direction==='BUY'?'high':'low',2,2); if(!piv.length) continue;
    const level=direction==='BUY'?Math.max(...piv.map(x=>x.price)):Math.min(...piv.map(x=>x.price));
    const c=a[i], range=Math.max(1e-8,c.high-c.low), body=Math.abs(c.close-c.open);
    const ok=direction==='BUY'?c.close>c.open&&c.close>level:c.close<c.open&&c.close<level;
    if(ok&&body>=avg*1.15&&body/range>=.5) return true;
  }
  return false;
}
// V56.6: conservative candle-by-candle walk-forward backtest.
// A signal is counted only when its limit entry is touched; if SL and TP
// are both touched in one candle, SL wins (conservative intrabar assumption).
function runHistoricalBacktest(rawCandles, granularity='M15', spread=BACKTEST_SPREAD) {
  const half=Math.max(0,Number(spread)||0)/2;
  const candles=confirmedCandles(rawCandles);
  if(candles.length<120) throw new Error('At least 120 completed candles are required for backtesting.');
  if(candles.length>600) throw new Error('Backtest is limited to 600 candles per request.');
  const results=[]; let nextAllowed=80;
  for(let i=80;i<candles.length-5;i+=2) {
    if(i<nextAllowed) continue;
    const prefix=candles.slice(0,i+1);
    const choices=[];
    for(const direction of ['BUY','SELL']) {
      const c=[detectSetup(prefix,direction),detectContinuationSetup(prefix,direction),detectRangeSetup(prefix,direction)].filter(Boolean);
      for(const candidate of c) choices.push(candidate);
    }
    choices.sort((a,b)=>b.rr-a.rr);
    const signal=choices[0]; if(!signal) continue;
    let outcome='UNFILLED', entryIndex=-1, exitIndex=-1, exitPrice=null;
    for(let j=i+1;j<candles.length;j++) {
      const bar=candles[j];
      // Mid candles: BUY LIMIT fills on Ask (mid+half), SELL LIMIT on Bid (mid-half).
      const touched=signal.direction==='BUY'?bar.low+half<=signal.entry:bar.high-half>=signal.entry;
      if(!touched) continue;
      entryIndex=j; outcome='OPEN';
      for(let k=j;k<candles.length;k++) {
        const b=candles[k];
        // BUY closes on Bid (mid-half), SELL closes on Ask (mid+half).
        const slHit=signal.direction==='BUY'?b.low-half<=signal.sl:b.high+half>=signal.sl;
        const tpHit=signal.direction==='BUY'?b.high-half>=signal.tp1:b.low+half<=signal.tp1;
        if(slHit || tpHit) {
          // If both levels occur in one OHLC candle, assume the adverse level first.
          outcome=slHit?'LOSS':'WIN'; exitIndex=k; exitPrice=slHit?signal.sl:signal.tp1; break;
        }
      }
      if(outcome==='OPEN') outcome='UNRESOLVED';
      break;
    }
    results.push({direction:signal.direction,setupFamily:signal.setupFamily,signalTime:candles[i].time,
      entry:signal.entry,sl:signal.sl,tp:signal.tp1,rr:signal.rr,outcome,
      entryTime:entryIndex>=0?candles[entryIndex].time:null,exitTime:exitIndex>=0?candles[exitIndex].time:null,exitPrice});
    nextAllowed=i+5;
  }
  const filled=results.filter(x=>x.outcome!=='UNFILLED'), wins=filled.filter(x=>x.outcome==='WIN').length,
    losses=filled.filter(x=>x.outcome==='LOSS').length, unresolved=filled.filter(x=>x.outcome==='UNRESOLVED').length;
  const totalR=filled.reduce((sum,x)=>sum+(x.outcome==='WIN'?x.rr:x.outcome==='LOSS'?-1:0),0);
  return {ok:true,source:'OANDA_COMPLETED_CANDLES',granularity,spread:half*2,candlesTested:candles.length,
    assumptions:['Limit entry must be touched after signal candle','SL is assumed first when SL and TP are touched in the same candle','UNRESOLVED trades are excluded from win-rate and R totals',`Spread ${(half*2).toFixed(2)} USD modeled on mid candles; no commission, swap, slippage, or partial fills`],
    summary:{signals:results.length,filled:filled.length,unfilled:results.length-filled.length,wins,losses,unresolved,
      winRateOnResolved: wins+losses?Number((wins/(wins+losses)*100).toFixed(1)):null,
      netR: Number(totalR.toFixed(2)),profitFactor:losses?Number((filled.filter(x=>x.outcome==='WIN').reduce((v,x)=>v+x.rr,0)/losses).toFixed(2)):null},
    trades:results.slice(-100)};
}

// V62: keep the last 20 alerts (Redis + memory) so the app can show what the notification said.
async function loadAlertHistory() {
  if(alertHistory.length) return alertHistory;
  try { const raw=await redisCommand(['GET',ALERT_HISTORY_KEY]); if(raw) alertHistory=JSON.parse(raw); } catch(_) {}
  return alertHistory;
}
// V71.4.3: a new M15 candle is not a new signal. Suppress repeats of the same idea.
const ALERT_MIN_GAP_MS = Number(process.env.ALERT_MIN_GAP_MINUTES || (process.env.SIGNAL_LOCK === 'false' ? 60 : 15)) * 60000;    // any direction
const ALERT_SAME_ZONE_MS = Number(process.env.ALERT_SAME_ZONE_HOURS || 4) * 3600000; // same direction, nearby entry
const ALERT_SAME_ZONE_USD = Number(process.env.ALERT_SAME_ZONE_USD || 5);
const isWatch = a => a.scanStatus === 'WATCH_CONFIRMATION_PENDING';
const ALERT_OPPOSITE_GAP_MS = Number(process.env.ALERT_OPPOSITE_GAP_MINUTES || 10) * 60000;  // V71.5: opposite direction only needs a short gap
function isRepeatAlert(c, history, now = Date.now()) {
  return history.some(a => {
    if (isWatch(a)) return false;
    const age = now - Date.parse(a.alertedAt);
    if (age < (a.direction === c.direction ? ALERT_MIN_GAP_MS : ALERT_OPPOSITE_GAP_MS)) return true;
    return age < ALERT_SAME_ZONE_MS && a.direction === c.direction && Math.abs(Number(a.entry) - Number(c.entry)) <= ALERT_SAME_ZONE_USD;
  });
}
async function recordAlert(c) {
  await loadAlertHistory();
  const keep=['direction','setupFamily','tradeHorizon','grade','qualityScore','setupScore','entryReadiness','scanStatus','watchReason','counterTrend','riskAdvice','entry','entryLow','entryHigh','sl','tp1','tp2','rr','rr2','marketRegime','missingConfluence','scoreBreakdown','evidence','candleTime'];
  const item={id:`${Date.now()}`,alertedAt:new Date().toISOString(),...Object.fromEntries(keep.map(k=>[k,c[k]]))};
  alertHistory=[item,...alertHistory.filter(x=>!(x.candleTime===item.candleTime&&x.direction===item.direction&&x.setupFamily===item.setupFamily))].slice(0,20);
  try { await redisCommand(['SET',ALERT_HISTORY_KEY,JSON.stringify(alertHistory),'EX',7*86400]); } catch(_) {}
  return item;
}
async function sendBackgroundPush(candidate) {
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) throw new Error('VAPID keys are not configured');
  const subscriptions=await readSubscriptions(); if(!subscriptions.length) return;
  const alertId=alertHistory[0]?.id||'';
  const pushData={url:`${FRONTEND_URL_PUSH.replace(/#.*$/,'')}#scanner-${alertId}`};
  const payload=JSON.stringify({ title:`XAUUSD ${candidate.direction} ${candidate.grade&&candidate.scanStatus!=='WATCH_CONFIRMATION_PENDING'?`GRADE ${candidate.grade} (${candidate.qualityScore})`:'WATCH'} • ${candidate.counterTrend?'COUNTER-TREND (½ risk) • ':''}${candidate.setupFamily||''}`, body:`${candidate.scanStatus==='WATCH_CONFIRMATION_PENDING'?`PENDING (${candidate.watchReason||'confirmation'}) — `:''}Entry zone ${candidate.entryLow}–${candidate.entryHigh} | SL ${candidate.sl} | TP1 ${candidate.tp1}${candidate.tp2?` | TP2 ${candidate.tp2}`:''}. Candidate only — verify before trading.`, data:pushData, tag:`xauusd-${candidate.direction}-${candidate.candleTime}` });
  const keep=[];
  for(const sub of subscriptions) { try { await webpush.sendNotification(sub, payload); keep.push(sub); } catch(e) { if(e.statusCode!==404&&e.statusCode!==410) keep.push(sub); } }
  await writeSubscriptions(keep);
}
async function runBackgroundScan() {
  if(backgroundScanBusy || !TOKEN) return;
  backgroundScanBusy=true;
  try {
    // Scanner uses OANDA OHLC candles. It is a separate evidence stream
    // from the AI's uploaded TradingView screenshot interpretation.
    const [m15,m30,h1,h4]=await Promise.all(['M15','M30','H1','H4'].map(tf=>loadCandles(tf,250)));
    // V71.5: if OANDA was down and cached candles were used, keep scanning/displaying but never alert on stale data.
    // V74.2: candles are 'stale' by design while the market is closed, and H4 lagging alone does not make M15/M30/H1 setups unsafe.
    const staleAll=[m15,m30,h1,h4].filter(x=>x.stale).map(x=>x.granularity), marketClosedNow=marketClosedReason();
    const staleFrames=(marketClosedNow||rolloverWindow())?[]:staleAll.filter(g=>['M15','M30','H1'].includes(g)), staleIgnored=staleAll.filter(g=>!staleFrames.includes(g));
    // V58: silver for SMT divergence (optional; scan continues if unavailable)
    const silverTf={};
    await Promise.all(['M15','M30','H1'].map(tf=>loadCandles(tf,250,'XAG_USD').then(r=>{silverTf[tf]=r.candles;}).catch(()=>{})));
    let m5Candles=null, liveQuote=null;   // optional evidence: M5 refinement + live quote for execution state (scan continues without them)
    try { m5Candles=(await loadCandles('M5',250,'XAU_USD',true)).candles; } catch(_) { m5Candles=null; }
    try { liveQuote=await loadPrice(); } catch(_) { liveQuote=null; }
    const liveMid=liveQuote&&Number.isFinite(Number(liveQuote.bid))&&Number.isFinite(Number(liveQuote.ask))?(Number(liveQuote.bid)+Number(liveQuote.ask))/2:NaN;
    const flowByTf={M15:orderFlowState(m15.candles),M30:orderFlowState(m30.candles),H1:orderFlowState(h1.candles),H4:orderFlowState(h4.candles)};
    // V74 order-flow engine v2 (per TF, with candle-close persistence). M5 is optional and only refines the entry.
    const flowEngByTf={};
    for(const [tf,cs] of [['M15',m15.candles],['M30',m30.candles],['H1',h1.candles],['H4',h4.candles],['M5',m5Candles]]) {
      if(!cs) continue; const e=orderFlowEngine(cs,tf); if(e) flowEngByTf[tf]=applyFlowPersistence(tf,e);
    }
    const mtfFlow=mtfFlowAgreement(flowEngByTf);
    const b4=trendBias(h4.candles), b1=trendBias(h1.candles);
    const asian=asianRange(m15.candles);
    const structureByTf={M15:marketStructure(m15.candles),M30:marketStructure(m30.candles),H1:marketStructure(h1.candles),H4:marketStructure(h4.candles)};
    const regime4=classifyMarketRegime(h4.candles), regime1=classifyMarketRegime(h1.candles);
    const regime=(regime4.regime==='TRENDING_UP'&&regime1.regime==='TRENDING_UP')?'TRENDING_UP':
      (regime4.regime==='TRENDING_DOWN'&&regime1.regime==='TRENDING_DOWN')?'TRENDING_DOWN':
      (regime4.regime==='RANGE'&&regime1.regime==='RANGE')?'RANGE':
      (regime4.regime==='INSUFFICIENT_DATA'||regime1.regime==='INSUFFICIENT_DATA')?'INSUFFICIENT_HTF_DATA':'TRANSITION';
    const liquidityMap={M15:detectLiquidityPools(m15.candles),M30:detectLiquidityPools(m30.candles),H1:detectLiquidityPools(h1.candles),H4:detectLiquidityPools(h4.candles)};
    const context=[h1.candles,h4.candles];
    const marketCondition=classifyMarketCondition(regime,flowEngByTf);
    const horizons=[
      {name:'SHORT_TERM',exec:'M15',confirm:'M30',a:m15.candles,b:m30.candles},
      {name:'INTRADAY',exec:'M30',confirm:'H1',a:m30.candles,b:h1.candles},
      {name:'SWING',exec:'H1',confirm:'H4',a:h1.candles,b:h4.candles}
    ];
    const candidates=[];
    const watchCandidates=[];
    const detectionDiagnostics=[];
    const setupProgress=[];
    for(const h of horizons) {
      for(const direction of ['BUY','SELL']) {
        // V74: every detector runs in isolation (one failing never stops the others) and reports WHY it found nothing.
        const detected={}, failures={}, dctx={horizon:h.name,direction,lastTime:h.a.length?h.a[h.a.length-1].time:null};
        const detectors=[['reversal',()=>detectSetup(h.a,direction,context)],['continuation',()=>detectContinuationSetup(h.a,direction,context)],['range',()=>detectRangeSetup(h.a,direction)],
          ['counterTrend',()=>detectCounterTrendSetup(h.a,direction,h1.candles,h4.candles)],['breakoutRetest',()=>detectBreakoutRetestSetup(h.a,direction,context)],
          ['amd',()=>detectAmdSetup(h.a,direction,asian,context)],['silverBullet',()=>detectSilverBulletSetup(h.a,direction,context)],
          ['bpr',()=>detectBprSetup(h.a,direction,context)],['breaker',()=>detectBreakerSetup(h.a,direction,context)],['unicorn',()=>detectUnicornSetup(h.a,direction,context)],
          ['mitigation',()=>detectMitigationSetup(h.a,direction,context)],['turtleSoup',()=>detectTurtleSoupSetup(h.a,direction,context)]];
        silentRejectRecording=true; progressSink=[];
        try { for(const [name,fn] of detectors) { const r=runDetector(name,fn,dctx); detected[name]=r.result; if(r.failure) failures[name]=r.failure; } }
        finally { silentRejectRecording=false; const prog=progressSink||[]; progressSink=null; for(const p of prog) if(p.sweepBarsAgo<=12) setupProgress.push(progressToWatch(p,h,direction)); }
        // V65: AMD / Silver Bullet are contextual confirmations of a core setup,
        // not independent duplicate trades. Merge exact same candidate levels and
        // retain their labels as confluence evidence instead of double-counting.
        const rawCandidates=Object.values(detected).filter(Boolean);
        const candidateMap=new Map();
        for(const item of rawCandidates) {
          const key=[item.direction,item.candleTime,item.poiType,Number(item.entry).toFixed(3),Number(item.sl).toFixed(3)].join('|');
          const existing=candidateMap.get(key);
          if(!existing) candidateMap.set(key,{...item,secondaryStrategies:[]});
          else {
            const tag=item.setupFamily;
            if(tag&&tag!==existing.setupFamily&&!existing.secondaryStrategies.includes(tag)) existing.secondaryStrategies.push(tag);
            existing.evidence=[...new Set([...(existing.evidence||[]),...(item.evidence||[]),...(tag?[`Additional confluence: ${tag}`]:[])])];
            if(item.silverBulletWindow) existing.silverBulletWindow=item.silverBulletWindow;
          }
        }
        const primaryCandidates=[...candidateMap.values()];
        detectionDiagnostics.push({horizon:h.name,timeframe:h.exec,direction,detected:Object.entries(detected).filter(([,v])=>!!v).map(([k])=>k),rawCandidateCount:rawCandidates.length,candidateCount:primaryCandidates.length,failures:Object.fromEntries(Object.entries(failures).map(([k,v])=>[k,v.code])),detectionFailureCount:Object.values(failures).filter(v=>v.category==='DETECTION_FAILURE').length,riskBlockCount:Object.values(failures).filter(v=>v.category==='RISK_BLOCK').length});
        if(!primaryCandidates.length) continue;
        const aligned=(direction==='BUY'&&b4==='BUY'&&b1==='BUY')||(direction==='SELL'&&b4==='SELL'&&b1==='SELL');
        const opposingHtf=(direction==='BUY'&&(b4==='SELL'||b1==='SELL'))||(direction==='SELL'&&(b4==='BUY'||b1==='BUY'));
        const mixedHtf=(b4!==b1);
        // Higher TF confirms direction/structure; it no longer has to form a second full entry setup.
        let confirmed=confirmDirection(h.b,direction);
        if(opposingHtf) {
          // Adaptive countertrend: one confirmed lower execution frame is sufficient; the other is context, not an automatic veto.
          confirmed=confirmDirection(m15.candles,direction)||confirmDirection(m30.candles,direction);
        }
        const relation=aligned?'WITH_TREND':opposingHtf?'COUNTERTREND':mixedHtf?'MIXED_HTF':'RANGE_OR_TRANSITION';
        for(const primary of primaryCandidates) {
          // Conservative execution math across the WHOLE entry zone, not the most favorable edge.
          const zoneLow=Math.min(Number(primary.entryLow??primary.entry),Number(primary.entryHigh??primary.entry));
          const zoneHigh=Math.max(Number(primary.entryLow??primary.entry),Number(primary.entryHigh??primary.entry));
          const bestZoneEntry=primary.direction==='BUY'?zoneLow:zoneHigh;
          const worstZoneEntry=primary.direction==='BUY'?zoneHigh:zoneLow;
          const rrAtZoneEntry=px=>(primary.direction==='BUY'?primary.tp1-px:px-primary.tp1)/(primary.direction==='BUY'?px-primary.sl:primary.sl-px);
          const zoneRisk=primary.direction==='BUY'?worstZoneEntry-primary.sl:primary.sl-worstZoneEntry;
          const rrBest=rrAtZoneEntry(bestZoneEntry), rrWorst=rrAtZoneEntry(worstZoneEntry);
          const rrRange={best:Number(rrBest.toFixed(2)),worst:Number(rrWorst.toFixed(2)),bestEntry:Number(bestZoneEntry.toFixed(3)),worstEntry:Number(worstZoneEntry.toFixed(3))};
          // ===== V59 weighted confluence. Conservative zone RR/risk are hard execution checks.
          const fam=primary.setupFamily;
          const range=dealingRange(h1.candles);
          const pdOk=premiumDiscountOk(primary.direction,primary.entry,range);
          const execLiquidity=liquidityMap[h.exec]||{};
          const equalPools=primary.direction==='BUY'?(execLiquidity.equalLows||[]):(execLiquidity.equalHighs||[]);
          const nearestPool=[...equalPools].sort((x,y)=>Math.abs(x.level-primary.entry)-Math.abs(y.level-primary.entry))[0]||null;
          const poolNear=Boolean(nearestPool&&Math.abs(nearestPool.level-primary.entry)<=primary.atr*1.5);
          const flow=flowByTf[h.exec];
          const flowAligned=flow&&((primary.direction==='BUY'&&flow.state==='BULLISH')||(primary.direction==='SELL'&&flow.state==='BEARISH'));
          const poiFailedAfterMss=Boolean(flow?.lastFailure&&flow.lastFailure.poiDirection===primary.direction&&flow.lastFailure.barsAgo<(primary.mssBarsAgo??99));
          // V74: order flow decides direction; market condition + M5 refinement add context.
          const flowDec=flowDecision(primary.direction,flowEngByTf,h.exec,h.confirm);
          const condAdj=conditionAdjust(marketCondition,fam,primary.direction);
          const mtfPts=mtfFlow?(mtfFlow.dominant===primary.direction?5:mtfFlow.dominant!=='MIXED'?-4:0):0;
          const m5ref=m5Candles?m5Refinement(m5Candles,primary.direction,primary.entryLow,primary.entryHigh,primary.sl,primary.tp1):null;
          const smt=fam!=='TREND_CONTINUATION'?smtDivergence(h.a,silverTf[h.exec],primary.direction,primary.sweepTime):null;
          const idm=fam==='RANGE_SWEEP'?null:inducement(h.a,primary.direction,primary.poiIndex,primary.entryLow,primary.entryHigh);
          const ote=calculateOteConfluence(primary,h.a);
          const ms=structureByTf[h.exec];
          const choch=ms?.lastEvent&&ms.lastEvent.type===(primary.direction==='BUY'?'CHOCH_BULL':'CHOCH_BEAR')&&ms.lastEvent.barsAgo<=30;
          const killzone=nyKillzone(), newsRisk=newsRiskForScan(), newsStatus=newsRisk.status, blackout=newsStatus==='BLACKOUT', rollover=rolloverWindow();
          // V60 order-flow shift toward the trade: an opposite (with-HTF) FVG failed recently.
          const shiftOn=(fl,maxBars)=>{const z=primary.direction==='SELL'?fl?.lastBullFailure:fl?.lastBearFailure; return z&&z.barsAgo<=maxBars?z:null;};
          const shiftH1=shiftOn(flowByTf.H1,10), shiftExec=shiftOn(flowByTf[h.exec],20)||shiftOn(flowByTf[h.confirm],15);
          const shiftPts=shiftH1?12:shiftExec?8:0;
          const asianJudas=asian&&(primary.direction==='SELL'?asian.sweptHigh:asian.sweptLow);
          const isCounter=Boolean(primary.counterTrend||(opposingHtf&&!(fam==='RANGE_SWEEP'&&regime==='RANGE')));
          const tv=primary.dispTickVolRatio;
          // Regime fit: the right model for the current market condition gets the most weight.
          const regimeFitBase=
            (regime==='TRENDING_UP'||regime==='TRENDING_DOWN')?(fam==='TREND_CONTINUATION'&&aligned?15:fam==='BREAKOUT_RETEST'&&aligned?13:fam==='LIQUIDITY_REVERSAL'&&aligned?12:fam==='COUNTER_TREND_REVERSAL'?10:fam==='RANGE_SWEEP'?3:5):
            regime==='RANGE'?(fam==='RANGE_SWEEP'?15:fam==='BREAKOUT_RETEST'?5:fam==='LIQUIDITY_REVERSAL'?10:3):
            regime==='TRANSITION'?(fam==='LIQUIDITY_REVERSAL'||fam==='COUNTER_TREND_REVERSAL'?(choch?15:10):fam==='BREAKOUT_RETEST'?8:fam==='RANGE_SWEEP'?8:6):6;
          const regimeFit=newFamilyFit(fam,regime,aligned,choch)??regimeFitBase;
          const parts=[
            ['Regime fit ('+regime+')',regimeFit],
            ['HTF bias '+(aligned?'aligned':opposingHtf?'against':'mixed'),aligned?15:opposingHtf?(regime==='RANGE'&&fam!=='TREND_CONTINUATION'?5:0):7],
            ['Structure recency',Math.max(0,Math.round((15-Math.min(15,primary.mssBarsAgo??15))*0.67))],
            ['Conservative zone R:R '+rrWorst.toFixed(2),Math.min(10,Math.round(rrWorst*4))],
            ['POI '+primary.poiType+((primary.poiTags||[]).length?' ('+primary.poiTags.join(', ')+')':''),5+Math.min(5,(primary.poiTags||[]).filter(t=>['EXTREME_OB','OB_SWEPT_LIQUIDITY','FVG_WITH_DISPLACEMENT','FVG_UNMITIGATED','INVERSION_FVG'].includes(t)).length*3)],
            ['TP1 reachability',primary.tp1TooFar?-10:5],
            ['OTE '+(ote.matched?'62–79% matched':'not matched'),ote.matched?6:0],
            ['Inducement '+(idm?(idm.swept?'taken':'still ahead'):'none'),idm?(idm.swept?10:2):0],
            ['Premium/Discount '+(pdOk===null?'unknown':pdOk?'favorable':'unfavorable'),pdOk?10:pdOk===false?-5:0],
            ['Killzone '+(killzone||'outside'),killzone==='ASIAN_KILLZONE'?4:killzone?8:0],
            ['Order-flow shift '+(shiftH1?'H1':shiftExec?h.exec+'/'+h.confirm:'none'),shiftPts],
            ['Asian range '+(asian?(asianJudas?(primary.direction==='SELL'?'high':'low')+' swept (Judas)':'not swept'):'n/a'),asianJudas?8:0],
            ['Order flow '+(flow?.state||'n/a'),flowAligned?7:0],
            ['SMT '+(smt?(smt.divergence?'divergence':'none'):'n/a'),smt?.divergence?8:0],
            ['Tick volume '+(tv?tv.toFixed(2)+'x':'n/a'),tv&&tv>=MIN_DISP_TICKVOL?5:0],
            ['Liquidity pool near entry',poolNear?5:0],
            [`${h.confirm} confirmation`,0],
            ['POI failed after MSS',poiFailedAfterMss?-15:0],
            ['Order-flow decision '+flowDec.verdict,flowDec.verdict==='SUPPORTED'?8:flowDec.verdict==='OPPOSED'?-12:0],
            ['MTF order-flow agreement '+(mtfFlow?mtfFlow.dominant:'n/a'),mtfPts],
            ['Market condition '+marketCondition.type,condAdj],
            ['News calendar unverified (soft)',newsStatus==='UNVERIFIED'?-6:0]
          ];
          parts.find(p=>p[0]===`${h.confirm} confirmation`)[1]=confirmed?8:0; // countertrend: needs M15 + M30 (set above)
          let qualityScore=Math.max(0,Math.min(100,parts.reduce((x,p)=>x+p[1],0)));
          // New ICT concepts may trade, but stay capped at Grade B until forward results prove them.
          const newConcept=NEW_CONCEPT_FAMILIES.includes(fam)&&!familyTrusted(fam);
          if(newConcept) qualityScore=Math.min(qualityScore,69);
          // Breakout continuation in the wrong Premium/Discount half may remain a WATCH,
          // but cannot be promoted to Grade A on the strength of its own strategy tags.
          if((PD_HARD_GATE||TRADE_MODE==='STRICT')&&fam==='BREAKOUT_RETEST'&&pdOk===false) qualityScore=Math.min(qualityScore,69);
          const grade=qualityScore>=GRADE_A?'A':qualityScore>=GRADE_B?'B':'C';
          const blockers=[];
          // News is advisory-only and must never enter the execution blocker list.
          if(marketClosedNow) blockers.push(`${marketClosedNow} — executable entry paused`);
          if(rollover) blockers.push('Daily rollover window (16:45–18:15 NY) — spread too wide');
          const pxNow=Number.isFinite(liveMid)?liveMid:Number(h.a.length?h.a[h.a.length-1].close:NaN), lateProgress=entryProgress(primary.direction,Number(primary.entry),Number(primary.tp1),pxNow);
          if(lateProgress!==null&&lateProgress>MAX_ENTRY_PROGRESS) blockers.push(`Entry already late: price has travelled ${Math.round(lateProgress*100)}% toward TP1 from the entry (limit ${Math.round(MAX_ENTRY_PROGRESS*100)}%) — wait for a new setup, do not chase`);
          if(!Number.isFinite(rrWorst)||rrWorst<MIN_RR) blockers.push(`Worst-case entry-zone R:R is only 1:${Number.isFinite(rrWorst)?rrWorst.toFixed(2):'--'} (minimum 1:${MIN_RR.toFixed(1)})`);
          if(!(zoneRisk>0)||zoneRisk>=MAX_RISK_PRICE) blockers.push(`Worst-case entry-zone risk is ${zoneRisk.toFixed(2)} price units (must be < ${MAX_RISK_PRICE})`);
          // Adaptive countertrend: strategy-family labels never veto by themselves.
          // Every opposing-HTF candidate uses the same evidence + hard execution-safety validation.
          let ctValidation=null;
          if(isCounter) {
            ctValidation=counterTrendValidation(primary,{pdOk,flowDec,flowExec:flowEngByTf[h.exec],flowConfirm:flowEngByTf[h.confirm],rrWorst,zoneRisk,shiftPts,confirmed});
            if(COUNTERTREND_MODE==='OFF') blockers.push('Counter-trend disabled (COUNTERTREND_MODE=OFF) — WATCH only');
            else if(!ctValidation.ok) blockers.push(`Counter-trend validation ${ctValidation.evidencePassed}/${ctValidation.evidenceTotal} evidence — missing: ${ctValidation.missing.join('; ')}`);
          }
          // Discovery envelope is wider than the execution envelope. A POI outside the
          // preferred freshness/distance window is retained as WATCH, never promoted to signal.
          if(primary.poiBarsAgo>18) blockers.push(`POI aging (${primary.poiBarsAgo} bars) — WATCH until a fresher POI forms`);
          if(primary.entryGap>1.25*primary.atr) blockers.push(`POI is ${primary.entryGap.toFixed(2)} away (${(primary.entryGap/primary.atr).toFixed(2)} ATR) — WATCH, do not chase`);
          if(primary.tp1TooFar) blockers.push(`TP1 liquidity is too distant (${(primary.tp1Distance/primary.atr).toFixed(2)} ATR / ${primary.rr.toFixed(1)}R) — WATCH until a nearer realistic objective forms`);
          // V73.4: Premium/Discount is an ICT rule, not just a score: BUY in Premium / SELL in Discount is never executable (PD_HARD_GATE=false restores weighted-only).
          // Adaptive: continuation/breakout delivered inside a confirmed trend with supporting order flow is not blocked by a stale dealing range.
          const pdTrendDelivery=PD_ADAPTIVE&&TRADE_MODE!=='STRICT'&&aligned&&(fam==='TREND_CONTINUATION'||fam==='BREAKOUT_RETEST')&&flowDec.verdict==='SUPPORTED'&&['STRONG_UPTREND','STRONG_DOWNTREND','BREAKOUT'].includes(marketCondition.type);
          if((PD_HARD_GATE||TRADE_MODE==='STRICT')&&pdOk===false&&!pdTrendDelivery) blockers.push(primary.direction==='BUY'?'BUY entry is in Premium':'SELL entry is in Discount');
          if(FLOW_GATE&&flowDec.verdict==='OPPOSED') blockers.push('Order flow opposes this entry — '+flowDec.reasons[0]);
          if(TRADE_MODE==='STRICT') {
            if(opposingHtf&&COUNTERTREND_MODE==='OFF') blockers.push('Counter-trend vs H4/H1 bias');
            if(REQUIRE_KILLZONE&&!(killzone==='LONDON_KILLZONE'||killzone==='NEW_YORK_KILLZONE')) blockers.push('Outside London/New York killzone');
            if(poiFailedAfterMss) blockers.push('Order flow not respected after MSS');
            if(REQUIRE_SMT&&fam==='LIQUIDITY_REVERSAL'&&!smt?.divergence) blockers.push('No XAU/XAG SMT divergence');
            if(!confirmed) blockers.push(`${h.confirm} directional confirmation pending`);
          } else if(grade==='C') blockers.push(`Grade C (${qualityScore}/100 < ${GRADE_B}) — watch only`);
          const positives=parts.filter(p=>p[1]>0).map(p=>`+${p[1]} ${p[0]}`), negatives=parts.filter(p=>p[1]<0).map(p=>`${p[1]} ${p[0]}`), missing=parts.filter(p=>p[1]===0).map(p=>p[0]);
          const record={...primary,rr:Number(rrWorst.toFixed(2)),rrRange,risk:Number(zoneRisk.toFixed(3)),counterTrend:isCounter,riskAdvice:isCounter?'HALF_RISK':'NORMAL',asianRange:asian,tradeMode:TRADE_MODE,grade,scoreBreakdown:parts.map(([label,points])=>({label,points})),missingConfluence:missing,
            dealingRange:range,premiumDiscount:pdOk===null?'UNKNOWN':pdOk?'FAVORABLE':'UNFAVORABLE',orderFlow:flow,smt:smt||null,inducement:idm,structure:ms,killzone:killzone||'OUTSIDE',
            marketRegime:regime,ote,tradeHorizon:h.name,confirmationTimeframe:h.confirm,biasRelation:relation,qualityScore,setupScore:qualityScore,qualityScoreType:'HEURISTIC_EVIDENCE_RANK_NOT_WIN_RATE',entryReadiness:blockers.length?'WATCH':'READY',
            liquidityContext:{equalPools:equalPools.slice(0,3),recentSwingHigh:execLiquidity.recentHigh,recentSwingLow:execLiquidity.recentLow},
            evidence:[...primary.evidence,...(primary.secondaryStrategies||[]).map(x=>`Confluence: ${x}`),`${h.exec} ${fam} • Grade ${grade} ${qualityScore}/100`,...positives,...negatives,
              ...(isCounter?['COUNTER-TREND: target the retracement only, use HALF risk']:[]),
              ...(newConcept?['New ICT concept — capped at Grade B until forward results prove it (>=10 closed, avg R >= 0.2, win rate >= 40%)']:[]),
              ...flowDec.reasons.map(x=>`Order flow: ${x}`),
              ...(['UNVERIFIED','ADVISORY'].includes(newsStatus)?[newsRisk.reason]:[]),
              ...(idm&&!idm.swept?[`IDM ${idm.level} not yet taken — price may sweep it before reaching the POI`]:[]),
              'Quality score is heuristic, not win probability']};
          const exe=decideExecutionState(record,!blockers.length,liveQuote,m5ref), wd=watchDetail(record,blockers);
          Object.assign(record,{entryProgress:lateProgress,entryReadiness:blockers.length?(blockers.some(x=>/risk|R:R|Structural SL/i.test(x))?'RISK_OR_EXECUTION_BLOCKED':'WAITING_CONFIRMATION'):'READY',blockers:[...blockers],diagnostics:{allScoreBreakdown:parts.map(([label,points])=>({label,points})),allMissingConfluence:missing, counterTrendChecks:ctValidation?.steps||[], pdContext:pdOk===null?'UNKNOWN':pdOk?'FAVORABLE':'UNFAVORABLE_WEIGHTED_ONLY'},executionState:exe.state,trigger:wd.trigger,invalidation:wd.invalidation,invalidationRule:wd.invalidationRule,whyNotReady:wd.whyNotReady,flowDecision:flowDec,flowVerdict:flowDec.verdict,
            marketCondition:marketCondition.type,counterTrendValidation:ctValidation,m5Refinement:m5ref,...(exe.marketEntry?{marketEntry:exe.marketEntry,marketRR:exe.marketRR}:{})});
          if(!blockers.length) candidates.push({...record,scanStatus:grade==='A'?'A_SETUP':'B_SETUP'});
          else watchCandidates.push({...record,scanStatus:'WATCH_CONFIRMATION_PENDING',watchReason:blockers.join('; ')});
        }
      }
    }
    candidates.sort((a,b)=>b.qualityScore-a.qualityScore || (b.rr-a.rr));
    const candidate=candidates[0]||null;
    watchCandidates.sort((a,b)=>b.qualityScore-a.qualityScore || (b.rr-a.rr));
    const watchCandidate=watchCandidates[0]||null;
    // V71.4: keep the independent strategy discoveries visible instead of
    // discarding every valid candidate except the single highest-ranked one.
    // De-duplicate identical setup levels across overlapping horizons only;
    // distinct strategy families and distinct POIs remain available to review.
    const poolKey = c => [c.direction,c.setupFamily,c.candleTime,Number(c.entry).toFixed(3),Number(c.sl).toFixed(3)].join('|');
    const uniquePool = list => {
      const seen = new Set();
      const fields=['direction','setupFamily','tradeHorizon','grade','qualityScore','setupScore','entryReadiness','scanStatus','watchReason','counterTrend','entry','entryLow','entryHigh','sl','tp1','tp2','rr','rr2','candleTime','marketRegime','premiumDiscount','killzone','executionState','trigger','invalidation','whyNotReady','marketEntry','marketRR','flowVerdict','marketCondition','counterTrendValidation'];
      return list.filter(c => { const k=poolKey(c); if(seen.has(k)) return false; seen.add(k); return true; })
        .slice(0,12).map(c => ({...Object.fromEntries(fields.filter(k=>c[k]!==undefined).map(k=>[k,c[k]])), scoreBreakdown:(c.scoreBreakdown||[]), missingConfluence:(c.missingConfluence||[]), blockers:(c.blockers||[]), diagnostics:c.diagnostics||null}));
    };
    const candidatePool=uniquePool(candidates);
    const watchCandidatePool=uniquePool(watchCandidates);
    // V71.4.3: only setups that pass every blocker are alerted. WATCH ideas stay in the scanner pool.
    await loadAlertHistory();
    await loadForward();
    const activeRec=SIGNAL_LOCK?activeAlertRecord():null;                      // V72: one signal at a time
    let alertCandidate=null, guard=null;
    if(!staleFrames.length&&!activeRec) {
      const eligible=candidates.filter(c=>!isRepeatAlert(c,alertHistory));
      if(eligible.length) {
        let quote=null, quoteError=null;
        try { cache={at:0,payload:null}; quote=await loadPrice(); } catch(e) { quoteError=e; }
        for(const c of eligible) {
          const g=quote ? await alertGuard(c,quote) : {blocked:true,reason:`Live OANDA quote unavailable — push suppressed (${quoteError?.message||'unknown error'})`,spread:null,bid:null,ask:null,at:new Date().toISOString()};
          if(!alertCandidate || !g.blocked) { alertCandidate=c; guard=g; }
          if(!g.blocked) break;
        }
      }
    }
    updateBlockerEvents(marketClosedNow?[]:watchCandidates);   // weekend ideas are not 'blocked good ideas'
    const setupProgressOut=[...new Map(setupProgress.map(x=>[`${x.direction}|${x.timeframe}|${x.stage}|${x.sweptLevel}`,x])).values()].sort((x,y)=>x.sweepBarsAgo-y.sweepBarsAgo).slice(0,6);
    const ctSummary={};
    for(const rec of [...candidates,...watchCandidates]) if(rec.counterTrendValidation) { const v=rec.counterTrendValidation, cur=ctSummary[rec.direction]; if(!cur||v.passed>cur.passed) ctSummary[rec.direction]={passed:v.passed,total:v.total,ok:v.ok,missing:v.missing,subchecks:v.subchecks||[],family:rec.setupFamily,horizon:rec.tradeHorizon}; }
    const bsNow=computeBlockerStats();
    const flowDiagnostics=buildFlowDiagnostics(flowEngByTf,mtfFlow,marketCondition,{counterSummary:ctSummary,rejection:{postPoi:bsNow.silentRejections,detection:bsNow.detectionFailures},blockers:bsNow.reasons});
    const topExec=candidate||watchCandidate;
    const executionSummary={state:topExec?topExec.executionState:'NO_SETUP',direction:topExec?topExec.direction:null,family:topExec?topExec.setupFamily:null,trigger:topExec?topExec.trigger:null,invalidation:topExec?topExec.invalidation:null,whyNotReady:topExec?topExec.whyNotReady:[],counts:{ready:candidates.length,watch:watchCandidates.length,progress:setupProgressOut.length}};
    backgroundState={enabled:true,lastScan:new Date().toISOString(),lastAttempt:new Date().toISOString(),lastError:null,consecutiveErrors:0,dataStale:staleFrames.length>0,staleFrames,staleFramesAll:staleAll,staleIgnored,marketClosed:marketClosedNow||null,blockerStats:computeBlockerStats(),tradeMode:TRADE_MODE,structure:structureByTf,orderFlow:flowByTf,asianRange:asian,rollover:rolloverWindow(),smtAvailable:Object.keys(silverTf),lastCandidate:candidate,lastWatchCandidate:watchCandidate,candidatePool,watchCandidatePool,marketRegime:regime,regimeDetail:{H1:regime1,H4:regime4},liquidityMap,checkedDirections:['BUY','SELL'],checkedHorizons:['SHORT_TERM','INTRADAY','SWING'],candidateCount:candidates.length,watchCandidateCount:watchCandidates.length,detectionDiagnostics,flowEngine:flowEngByTf,flowDiagnostics,setupProgress:setupProgressOut,marketCondition,executionSummary};
    // V71.5: market guard first, then paper-trade with the correct label:
    //   ALERT   = the user is actually alerted,   REPEAT = tradable but suppressed as a repeat of a recent alert,
    //   GUARDED = tradable but suppressed (spread / market closed),   BLOCKED / SHADOW_C = watch ideas.
    if(guard) backgroundState.guard=guard;
    try {
      if(!marketClosedReason() && !staleFrames.length) {
        const repeated=!alertCandidate&&candidate?candidate:null;
        await trackForwardCandidates({ alerted: alertCandidate, repeated, repeatKind: activeRec?'HELD':'REPEAT',
          repeatReason: activeRec?`Held — another signal is still active (${activeRec.direction} ${activeRec.family})`:null, watch: watchCandidate, guardReason: guard&&guard.blocked?guard.reason:null });
      }
    } catch(e) { console.error('V71 forward track:',e.message); }
    try { await maybePushBlocked(alertCandidate||activeRec, watchCandidates, guard); } catch(e) { console.error('V71.5 blocked push:',e.message); }
    try {
      backgroundState.activeSignalId=activeRec?activeRec.id:null;
      backgroundState.heldCandidate=activeRec&&candidate?slimCandidate(candidate):null;
      backgroundState.reversalWarning=await checkReversalWarning(activeRec,candidates,watchCandidates);
    } catch(e) { console.error('V72 lock bookkeeping:',e.message); }
    persistScanState().catch(()=>{});
    if(alertCandidate && !(guard&&guard.blocked)) {
      const key=`${alertCandidate.scanStatus}:${alertCandidate.direction}:${alertCandidate.tradeHorizon}:${alertCandidate.candleTime}`;
      const persistedKey=await redisCommand(['GET', ALERT_KEY]).catch(()=>null);
      if(key!==lastBackgroundAlertKey && key!==persistedKey) {
        const subs=await readSubscriptions();
        await recordAlert(alertCandidate);
        if(subs.length) { await sendBackgroundPush(alertCandidate); await redisCommand(['SET', ALERT_KEY, key]); lastBackgroundAlertKey=key; }
      }
    }
  } catch(e) { backgroundState={...backgroundState,enabled:true,lastAttempt:new Date().toISOString(),lastError:e.message,lastErrorAt:new Date().toISOString(),consecutiveErrors:(backgroundState.consecutiveErrors||0)+1}; console.error('V63 adaptive order-flow scan failed:',e.message); }
  finally { backgroundScanBusy=false; }
}

// ===== V71 =====================================================================
// Additive layer. The signal engine above is NOT modified. V71 adds: market guards
// (spread / weekend / holiday), a forward tester that paper-trades every alert,
// proximity + cancel alerts, an economic-calendar feed, news push limits, and a
// strategy-by-strategy historical replay.
const MAX_SPREAD = Number(process.env.MAX_SPREAD || 1.0);                         // USD; wider spread suppresses alerts
const MARKET_HOLIDAYS = (process.env.MARKET_HOLIDAYS || '12-25,01-01').split(',').map(s => s.trim()).filter(Boolean);
const FORWARD_KEY = 'xauusd:v71:forward';
const FORWARD_TRACK_SHADOW = process.env.FORWARD_TRACK_SHADOW !== 'false';       // also paper-trade blocked / Grade C ideas to measure the filters
const FORWARD_MAX_LIFE_MS = 40 * 3600000;
const FORWARD_MAX_RECORDS = 400;
const NEWS_PUSH_MAX_PER_HOUR = Math.max(1, Number(process.env.NEWS_PUSH_MAX_PER_HOUR || 3));
const CALENDAR_REFRESH_MS = Math.max(5, Number(process.env.CALENDAR_REFRESH_MINUTES || 30)) * 60000;
const CALENDAR_STALE_MS = Math.max(15, Number(process.env.CALENDAR_STALE_MINUTES || 90)) * 60000;
const NEWS_PUSH_GDELT = process.env.NEWS_PUSH_GDELT === 'true';
const NEWS_PUSH_ALL_HIGH = false; // V74.8: News push disabled; News remains visible in the News page.
const OFFICIAL_NEWS_SOURCES = new Set(['Federal Reserve', 'BLS', 'BEA']);
let forwardRecords = [], forwardLoaded = false, forwardBusy = false, forwardState = { lastEval: null, error: null };
let calendarState = { events: [], fetchedAt: null, error: null, partialErrors: [], source: 'https://nfs.faireconomy.media/ff_calendar_thisweek.json' };
let calendarFailureCount = 0, calendarNextRetryAt = 0, calendarRefreshInFlight = null, calendarRetryTimer = null;
let guardState = { blocked: false, reason: null, spread: null, at: null };
const newsPushTimes = [];

// ---- market guards -------------------------------------------------------------
function marketClosedReason(date = new Date()) {
  const p = nyParts(date), md = p.dateKey.slice(5);
  if (MARKET_HOLIDAYS.includes(md)) return `Market holiday (${md})`;
  if (p.weekday === 'Sat') return 'Weekend — market closed';
  if (p.weekday === 'Sun' && p.hour < 17.5) return 'Weekend — market closed';
  if (p.weekday === 'Fri' && p.hour >= 17) return 'Weekend — market closed';
  return null;
}
// A LIMIT is executable while price is still on the right side of ENTRY. Price standing inside the POI zone is fine:
// the order rests at the zone midpoint. Only price already through the entry (or an invalid structure) blocks it.
function limitOrderReason(candidate, bid, ask) {
  const entry=Number(candidate.entry), low=Number(candidate.entryLow), high=Number(candidate.entryHigh);
  if (![entry,low,high].every(Number.isFinite) || low>high || entry<low || entry>high) return 'Invalid POI entry zone';
  if (candidate.direction==='BUY' && !(entry<ask)) return 'BUY LIMIT entry is not below live Ask (price already through entry)';
  if (candidate.direction==='SELL' && !(entry>bid)) return 'SELL LIMIT entry is not above live Bid (price already through entry)';
  if (candidate.direction==='BUY' && !(Number(candidate.sl)<low && Number(candidate.tp1)>entry)) return 'BUY SL/TP structure invalid';
  if (candidate.direction==='SELL' && !(Number(candidate.sl)>high && Number(candidate.tp1)<entry)) return 'SELL SL/TP structure invalid';
  return null;
}
async function alertGuard(candidate=null, quote=null) {
  let reason = marketClosedReason(), spread = null, bid=null, ask=null;
  if (!reason) {
    try {
      // Force a fresh OANDA quote for execution checks; candle close is not an executable price.
      const q = quote || (cache={at:0,payload:null}, await loadPrice()); bid=Number(q.bid); ask=Number(q.ask);
      spread = Number((ask-bid).toFixed(3));
      if (!Number.isFinite(spread)||spread<0) reason='Invalid live OANDA spread';
      else if (spread > MAX_SPREAD) reason = `Spread too wide (${spread} > ${MAX_SPREAD})`;
      if (!reason && candidate) reason = limitOrderReason(candidate, bid, ask);
    } catch (e) { reason=`Live OANDA quote unavailable — push suppressed (${e.message})`; }
  }
  guardState = { blocked: Boolean(reason), reason, spread, bid, ask, at: new Date().toISOString() };
  return guardState;
}
function newsPushAllowed(item) {
  return false; // V74.8 user preference: News push notifications OFF.
  /* disabled legacy rate-limited news push path: if (!NEWS_PUSH_ALL_HIGH && !OFFICIAL_NEWS_SOURCES.has(item.source) && !NEWS_PUSH_GDELT) return false;
  const now = Date.now();
  while (newsPushTimes.length && now - newsPushTimes[0] > 3600000) newsPushTimes.shift();
  if (newsPushTimes.length >= NEWS_PUSH_MAX_PER_HOUR) return false;
  newsPushTimes.push(now); return true; */
}

// ---- economic calendar (USD high impact) ----------------------------------------
async function refreshCalendar() {
  if (calendarRefreshInFlight) return calendarRefreshInFlight;
  if (Date.now() < calendarNextRetryAt) return calendarState;
  calendarRefreshInFlight = (async () => {
  // V71.4.3: reuse the Redis snapshot after a restart so the feed is not hit again (HTTP 429).
  if (!calendarState.fetchedAt) {
    try {
      const raw = await redisCommand(['GET', 'xauusd:calendar']);
      if (raw) calendarState = { ...calendarState, ...JSON.parse(raw), error: null };
    } catch (_) {}
    if (calendarState.fetchedAt && Date.now() - Date.parse(calendarState.fetchedAt) < CALENDAR_REFRESH_MS) return calendarState;
  }
  // ForexFactory publishes a weekly JSON feed. Do not invent a "nextweek" URL:
  // it returns 404 and previously caused a successful current-week fetch to be marked ERROR.
  const urls = [
    'https://nfs.faireconomy.media/ff_calendar_thisweek.json',
    'https://cdn-nfs.faireconomy.media/ff_calendar_thisweek.json'
  ];
  const events = [], errors = []; let successfulSource = null;
  for (const u of urls) {
    try {
      const raw = await fetchText(u, 12000);
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr) || arr.length===0) throw new Error('Calendar response was empty or not an array');
      const validRows=arr.filter(e=>e && typeof e==='object' && String(e.country||'').trim() && String(e.impact||'').trim() && Number.isFinite(Date.parse(e.date)));
      if (validRows.length < Math.max(1,Math.ceil(arr.length*0.8))) throw new Error('Calendar response contains malformed event rows');
      successfulSource = u;
      for (const e of validRows) {
        if (String(e.country).toUpperCase() !== 'USD' || String(e.impact).toLowerCase() !== 'high') continue;
        const t = Date.parse(e.date);
        events.push({ title: String(e.title || 'USD high-impact event').slice(0, 120), time: new Date(t).toISOString(), t, forecast: String(e.forecast || ''), previous: String(e.previous || '') });
      }
      break; // one good copy is enough; the second URL is only a fallback
    } catch (err) { errors.push(`${u}: ${err.message}`); }
  }
  if (!successfulSource) {
    calendarFailureCount = Math.min(calendarFailureCount + 1, 5);
    const rateLimited = errors.some(e => e.includes('HTTP 429'));
    const backoffMs = Math.min(60 * 60000, (rateLimited ? 30 : 5) * 60000 * (2 ** (calendarFailureCount - 1)));
    calendarNextRetryAt = Date.now() + backoffMs;
    if (calendarRetryTimer) clearTimeout(calendarRetryTimer);
    calendarRetryTimer = setTimeout(() => { calendarRetryTimer = null; refreshCalendar().catch(err => console.error('Calendar retry:', err.message)); }, backoffMs);
    if (calendarRetryTimer.unref) calendarRetryTimer.unref();
    calendarState = { ...calendarState, error: errors.join(' | ') || 'calendar feed unavailable', partialErrors: errors, retryAt: new Date(calendarNextRetryAt).toISOString() };
    console.warn(`Calendar refresh failed; retaining last successful snapshot. Retry in ${Math.round(backoffMs/60000)}m.`);
    return calendarState;
  }
  const unique = [...new Map(events.map(e => [`${e.t}|${e.title}`, e])).values()].sort((a, b) => a.t - b.t);
  const now = Date.now();
  calendarFailureCount = 0; calendarNextRetryAt = 0;
  if (calendarRetryTimer) { clearTimeout(calendarRetryTimer); calendarRetryTimer = null; }
  calendarState = { ...calendarState, events: unique, validated:true, source: successfulSource, fetchedAt: new Date(now).toISOString(), error: null, partialErrors: errors, lastSuccessAt: new Date(now).toISOString(), horizonDays: 7, fetchedCount: unique.length, fetchedAtMs: now, retryAt: null };
  try { await redisCommand(['SET', 'xauusd:calendar', JSON.stringify(calendarState), 'EX', 7 * 86400]); } catch (_) {}
  return calendarState;
  })();
  try { return await calendarRefreshInFlight; } finally { calendarRefreshInFlight = null; }
}

// ---- forward tester (paper trading of every alert) ---------------------------------
const FORWARD_EXPIRY_H = { SHORT_TERM: 6, INTRADAY: 12, SWING: 36 };
async function loadForward() {
  if (forwardLoaded) return; forwardLoaded = true;
  try { if (redisReady()) { const raw = await redisCommand(['GET', FORWARD_KEY]); if (raw) forwardRecords = JSON.parse(raw); } } catch (_) {}
  pruneForward();
}
async function saveForward() {
  pruneForward();
  const full = forwardRecords.filter(r => !r.stub), stubs = forwardRecords.filter(r => r.stub).slice(0, FORWARD_STUB_MAX);
  const open = full.filter(r => r.state === 'PENDING' || r.state === 'FILLED');
  const done = full.filter(r => !(r.state === 'PENDING' || r.state === 'FILLED')).slice(0, Math.max(0, FORWARD_MAX_RECORDS - open.length));
  forwardRecords = [...open, ...done, ...stubs].sort((a, b) => b.createdMs - a.createdMs);
  try { if (redisReady()) await redisCommand(['SET', FORWARD_KEY, JSON.stringify(forwardRecords), 'EX', 90 * 86400]); } catch (_) {}
}
async function trackForwardCandidates({ alerted = null, repeated = null, repeatKind = 'REPEAT', repeatReason = null, watch = null, guardReason = null } = {}) {
  await loadForward();
  const items = [];
  if (alerted) items.push({ c: alerted, kind: guardReason ? 'GUARDED' : 'ALERT', reason: guardReason });
  else if (repeated) items.push({ c: repeated, kind: repeatKind, reason: repeatReason || 'Repeat of a recent alert (same idea on a newer candle)' });
  else if (FORWARD_TRACK_SHADOW && watch) items.push({ c: watch, kind: watch.qualityScore >= GRADE_B ? 'BLOCKED' : 'SHADOW_C', reason: watch.watchReason || null });
  let changed = false;
  for (const { c, kind, reason } of items) {
    const entry = Number(c.entry), sl = Number(c.sl), tp1 = Number(c.tp1);
    if (![entry, sl, tp1].every(Number.isFinite) || entry === sl) continue;
    const sig = [c.direction, c.setupFamily, c.tradeHorizon, c.candleTime].join('|');
    const existing = forwardRecords.find(r => r.sig === sig);
    if (existing) { if (kind === 'ALERT' && existing.kind !== 'ALERT' && existing.state === 'PENDING') { existing.kind = 'ALERT'; existing.grade = c.grade || existing.grade; existing.score = c.qualityScore; existing.reason = null; changed = true; } continue; }
    const now = Date.now();
    forwardRecords.unshift({ id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, sig, kind, reason: reason ? String(reason).slice(0, 300) : null, createdAt: new Date(now).toISOString(), createdMs: now,
      lastT: Math.ceil(now / 300000) * 300000 - 1, expiresAt: now + (FORWARD_EXPIRY_H[c.tradeHorizon] || 6) * 3600000,
      direction: c.direction, family: c.setupFamily, horizon: c.tradeHorizon, grade: c.grade || null, score: c.qualityScore ?? null,
      entry, entryLow: Number(c.entryLow) || entry, entryHigh: Number(c.entryHigh) || entry, sl, tp1, tp2: Number.isFinite(Number(c.tp2)) ? Number(c.tp2) : null,
      rr: Number((Math.abs(tp1 - entry) / Math.abs(entry - sl)).toFixed(2)), counterTrend: Boolean(c.counterTrend), atr: Number(c.atr) || null, regime: c.marketRegime || null,
      state: 'PENDING', result: null, r: null, nearNotified: false, cancelNotified: false });
    changed = true;
  }
  if (changed) await saveForward();
}
function closeForward(rec, state, result, r, atMs, reason = null) { rec.state = state; rec.result = result; rec.r = r === null ? null : Number(r.toFixed(2)); rec.closedAt = new Date(atMs).toISOString(); if (reason) rec.deadReason = reason; }
// Candle-by-candle state machine (M5 mid candles + modelled spread). Same-candle SL/TP = SL first.
function estimateTradePnlAtExit(trade, exitPrice) {
  const isBuy = trade.direction === 'BUY';
  const pnl = (isBuy ? exitPrice - trade.entry : trade.entry - exitPrice) * trade.lot * trade.contract;
  return Number(pnl.toFixed(2));
}
function resolveExitWickOutcome(candles, trade, isBuy, opts = {}) {
  const side=isBuy?'bid':'ask';
  for(const c of candles||[]){const x=c[side];if(!x)continue;const lo=Number(x.l),hi=Number(x.h);if(!Number.isFinite(lo)||!Number.isFinite(hi))continue;
    const hitSL=isBuy?lo<=trade.sl:hi>=trade.sl;
    // The candle in which a pending LIMIT was filled may have reached TP BEFORE price came back to Entry, so TP is not credited there.
    const preFillCandle=Number.isFinite(opts.fillCandleMs)&&Date.parse(c.time)===opts.fillCandleMs;
    const hitTP=!preFillCandle&&(isBuy?hi>=trade.tp:lo<=trade.tp);
    if(hitSL&&hitTP) return {hitSL:true,hitTP:false,outcome:'SL_FIRST',ambiguous:true,candleTime:c.time||null};
    if(hitSL) return {hitSL:true,hitTP:false,outcome:'SL',ambiguous:false,candleTime:c.time||null};
    if(hitTP) return {hitSL:false,hitTP:true,outcome:'TP',ambiguous:false,candleTime:c.time||null};
  }
  return {hitSL:false,hitTP:false,outcome:null,ambiguous:false,candleTime:null};
}
function stepForwardRecord(rec, candles, half, nowMs) {
  if (rec.state !== 'PENDING' && rec.state !== 'FILLED') return false;
  const buy = rec.direction === 'BUY', risk = Math.abs(rec.entry - rec.sl) || 1e-9; let changed = false;
  for (const c of candles) {
    if (c.t <= rec.lastT) continue;
    rec.lastT = c.t; rec.lastClose = c.close; changed = true;
    const end = c.t + 300000;
    const slHit = buy ? c.low - half <= rec.sl : c.high + half >= rec.sl;
    const tpHit = buy ? c.high - half >= rec.tp1 : c.low + half <= rec.tp1;
    if (rec.state === 'PENDING') {
      if (!rec.zoneTouched && Number.isFinite(rec.entryLow) && Number.isFinite(rec.entryHigh) && (buy ? c.low + half <= rec.entryHigh : c.high - half >= rec.entryLow)) rec.zoneTouched = true;
      const filled = buy ? c.low + half <= rec.entry : c.high - half >= rec.entry;
      if (filled) { rec.state = 'FILLED'; rec.filledAt = new Date(c.t).toISOString(); if (slHit) { closeForward(rec, 'CLOSED', 'LOSS', -1, end); break; } continue; }
      // V72: the entry is "missed" as soon as price has travelled MISSED_PROGRESS of the way to TP1 without coming back (a late fill would have a bad R:R).
      const trigger = missedTriggerPrice(rec);
      const runaway = buy ? c.high - half >= trigger : c.low + half <= trigger;
      if (tpHit || runaway) { closeForward(rec, 'MISSED', 'MISSED', null, end, tpHit ? 'TP1 was reached before the entry filled' : `Price travelled ${Math.round(MISSED_PROGRESS * 100)}% toward TP1 without filling the entry`); break; }
      if (end >= rec.expiresAt) { closeForward(rec, 'EXPIRED', 'EXPIRED', null, end, 'Entry did not fill before the signal expired'); break; }
    } else {
      if (slHit) { closeForward(rec, 'CLOSED', 'LOSS', -1, end); break; }
      if (tpHit) { closeForward(rec, 'CLOSED', 'WIN', Math.abs(rec.tp1 - rec.entry) / risk, end); break; }
    }
  }
  if (rec.state === 'PENDING' && nowMs >= rec.expiresAt) { closeForward(rec, 'EXPIRED', 'EXPIRED', null, nowMs, 'Entry did not fill before the signal expired'); changed = true; }
  if (rec.state === 'FILLED' && nowMs >= rec.createdMs + FORWARD_MAX_LIFE_MS) {
    const last = Number.isFinite(rec.lastClose) ? rec.lastClose : rec.entry;
    closeForward(rec, 'CLOSED', 'TIMEOUT', (buy ? last - rec.entry : rec.entry - last) / risk, nowMs); changed = true;
  }
  return changed;
}
async function fetchM5Mid(fromMs) {
  const r = await fetch(`${HOST}/v3/instruments/XAU_USD/candles?granularity=M5&price=M&count=500&from=${encodeURIComponent(new Date(fromMs).toISOString())}`,
    { headers: { Authorization: `Bearer ${TOKEN}`, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
  const body = await r.json().catch(() => ({})); if (!r.ok) throw new Error(body.errorMessage || `OANDA M5 HTTP ${r.status}`);
  return (body.candles || []).filter(c => c.complete && c.mid).map(c => ({ t: parseCandleTime(c.time), open: +c.mid.o, high: +c.mid.h, low: +c.mid.l, close: +c.mid.c })).filter(c => Number.isFinite(c.t));
}
async function evaluateForward() {
  if (forwardBusy || !TOKEN) return; forwardBusy = true;
  try {
    await loadForward();
    const open = forwardRecords.filter(r => r.state === 'PENDING' || r.state === 'FILLED');
    let changed = false;
    if (open.length) {
      const candles = await fetchM5Mid(Math.min(...open.map(r => r.lastT + 1)));
      const half = Math.max(0, BACKTEST_SPREAD) / 2;
      for (const rec of open) {
        const before = rec.state;
        if (stepForwardRecord(rec, candles, half, Date.now())) changed = true;
        if (rec.kind === 'ALERT') notifySignalEvent(rec, before);
        if (before === 'PENDING' && (rec.state === 'MISSED' || rec.state === 'EXPIRED') && rec.kind === 'ALERT' && !rec.cancelNotified) {
          rec.cancelNotified = true; changed = true;
          pushToAll(`XAUUSD ${rec.direction} LIMIT — CANCEL`, forwardCancelBody(rec), `cancel-${rec.id}`, autoUrl()).catch(() => {});
        }
      }
      const pending = forwardRecords.filter(r => r.state === 'PENDING' && r.kind === 'ALERT' && !r.nearNotified);
      if (pending.length) {
        try {
          const q = await getPrice(), mid = (Number(q.bid) + Number(q.ask)) / 2;
          for (const rec of pending) {
            const dist = Math.abs(mid - rec.entry), near = Math.max(0.6 * (rec.atr || 2), 1.0);
            if (dist <= near) { rec.nearNotified = true; changed = true; pushToAll(`XAUUSD ${rec.direction} LIMIT — price near entry`, `Price ${mid.toFixed(2)} is ${dist.toFixed(2)} from ${rec.entry}. ${rec.family} Grade ${rec.grade || '?'} • SL ${rec.sl} • TP1 ${rec.tp1}. Verify the chart before relying on the LIMIT.`, `near-${rec.id}`, autoUrl()).catch(() => {}); }
          }
        } catch (_) {}
      }
    }
    if (pruneForward()) changed = true;
    if (changed) await saveForward();
    forwardState = { lastEval: new Date().toISOString(), error: null, open: forwardRecords.filter(r => r.state === 'PENDING' || r.state === 'FILLED').length };
  } catch (e) { forwardState = { ...forwardState, lastEval: new Date().toISOString(), error: e.message }; }
  finally { forwardBusy = false; }
}
function groupStats(list) {
  const closed = list.filter(r => r.state === 'CLOSED'), rs = closed.map(r => Number(r.r) || 0);
  const wins = closed.filter(r => r.result === 'WIN').length, losses = closed.filter(r => r.result === 'LOSS').length, timeouts = closed.filter(r => r.result === 'TIMEOUT').length;
  const pos = rs.filter(x => x > 0).reduce((a, b) => a + b, 0), neg = Math.abs(rs.filter(x => x < 0).reduce((a, b) => a + b, 0)), total = rs.reduce((a, b) => a + b, 0);
  const filled = closed.length + list.filter(r => r.state === 'FILLED').length, missed = list.filter(r => r.state === 'MISSED').length, expired = list.filter(r => r.state === 'EXPIRED' || r.state === 'CANCELLED').length;
  return { tracked: list.length, pending: list.filter(r => r.state === 'PENDING').length, open: list.filter(r => r.state === 'FILLED').length, closed: closed.length, missed, expired, wins, losses, timeouts,
    fillRate: filled + missed + expired ? Number((filled / (filled + missed + expired) * 100).toFixed(1)) : null,
    winRate: wins + losses ? Number((wins / (wins + losses) * 100).toFixed(1)) : null,
    avgR: closed.length ? Number((total / closed.length).toFixed(2)) : null, totalR: Number(total.toFixed(2)), profitFactor: neg ? Number((pos / neg).toFixed(2)) : null,
    sample: closed.length >= 30 ? 'OK' : 'LOW' };
}
function forwardStats(records) {
  const alerts = records.filter(r => r.kind === 'ALERT');
  const by = (list, fn) => { const m = {}; for (const r of list) { const k = fn(r); if (k === null || k === undefined) continue; (m[k] = m[k] || []).push(r); } return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, groupStats(v)])); };
  return { alerts: groupStats(alerts), byKind: by(records, r => r.kind), byFamily: by(alerts, r => r.family), byGrade: by(alerts, r => r.grade), byDirection: by(alerts, r => r.direction),
    byHorizon: by(alerts, r => r.horizon), byTrendRelation: by(alerts, r => r.counterTrend ? 'COUNTER_TREND' : 'WITH_TREND') };
}

// ---- strategy-by-strategy replay ---------------------------------------------------
// Runs every detector independently (not "best R:R wins") with higher-timeframe context
// sliced to the candle time. It does NOT replay Grade scoring — see the notes it returns.
function runFamilyReplay(rawCandles, h1Raw, h4Raw, granularity = 'M15', spread = BACKTEST_SPREAD) {
  const half = Math.max(0, Number(spread) || 0) / 2, candles = confirmedCandles(rawCandles);
  if (candles.length < 120) throw new Error('At least 120 completed candles are required.');
  if (candles.length > 600) throw new Error('Replay is limited to 600 candles per request.');
  const h1 = confirmedCandles(h1Raw), h4 = confirmedCandles(h4Raw);
  const T = arr => arr.map(c => parseCandleTime(c.time)), candT = T(candles), h1T = T(h1), h4T = T(h4);
  const upTo = (arr, times, t) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (times[m] <= t) lo = m + 1; else hi = m; } return arr.slice(0, lo); };
  const gran = { M15: 15, M30: 30, H1: 60, H4: 240 }[granularity] || 15;
  const waitBars = Math.round(({ M15: 6, M30: 12, H1: 36, H4: 96 }[granularity] || 6) * 60 / gran);
  const trades = [], nextAllowed = {};
  for (let i = 80; i < candles.length - 5; i += 2) {
    const prefix = candles.slice(0, i + 1), t = candT[i];
    const h1s = upTo(h1, h1T, t), h4s = upTo(h4, h4T, t), ctx = [h1s, h4s];
    const asian = (granularity === 'M15' || granularity === 'M30') ? asianRange(prefix, t) : null;
    for (const direction of ['BUY', 'SELL']) {
      const found = { REVERSAL: () => detectSetup(prefix, direction, ctx), CONTINUATION: () => detectContinuationSetup(prefix, direction, ctx), RANGE: () => detectRangeSetup(prefix, direction),
        COUNTER_TREND: () => (h1s.length >= 80 && h4s.length >= 40) ? detectCounterTrendSetup(prefix, direction, h1s, h4s) : null,
        BREAKOUT_RETEST: () => detectBreakoutRetestSetup(prefix, direction, ctx), AMD: () => detectAmdSetup(prefix, direction, asian, ctx) };
      for (const [family, fn] of Object.entries(found)) {
        const key = `${family}|${direction}`; if (i < (nextAllowed[key] || 0)) continue;
        let s = null; try { s = fn(); } catch (_) { s = null; } if (!s || ![s.entry, s.sl, s.tp1].every(Number.isFinite)) continue;
        const buy = direction === 'BUY', risk = Math.abs(s.entry - s.sl); if (!(risk > 0)) continue;
        let outcome = 'EXPIRED', exitIdx = -1, r = null, fillIdx = -1;
        for (let j = i + 1; j < Math.min(candles.length, i + 1 + waitBars + 200); j++) {
          const b = candles[j];
          const slHit = buy ? b.low - half <= s.sl : b.high + half >= s.sl, tpHit = buy ? b.high - half >= s.tp1 : b.low + half <= s.tp1;
          if (fillIdx < 0) {
            if (j > i + waitBars) break;
            const filled = buy ? b.low + half <= s.entry : b.high - half >= s.entry;
            if (filled) { fillIdx = j; if (slHit) { outcome = 'LOSS'; r = -1; exitIdx = j; break; } continue; }
            if (tpHit) { outcome = 'MISSED'; break; }
          } else {
            if (slHit) { outcome = 'LOSS'; r = -1; exitIdx = j; break; }
            if (tpHit) { outcome = 'WIN'; r = Math.abs(s.tp1 - s.entry) / risk; exitIdx = j; break; }
          }
          if (j === candles.length - 1 && fillIdx >= 0) outcome = 'UNRESOLVED';
        }
        if (fillIdx >= 0 && outcome === 'EXPIRED') outcome = 'UNRESOLVED';
        trades.push({ family, direction, signalTime: candles[i].time, entry: s.entry, sl: s.sl, tp1: s.tp1, rr: Number((Math.abs(s.tp1 - s.entry) / risk).toFixed(2)), outcome, r: r === null ? null : Number(r.toFixed(2)), exitTime: exitIdx >= 0 ? candles[exitIdx].time : null });
        nextAllowed[key] = i + 5;
      }
    }
  }
  const stat = list => {
    const w = list.filter(x => x.outcome === 'WIN'), l = list.filter(x => x.outcome === 'LOSS'), filled = list.filter(x => ['WIN', 'LOSS', 'UNRESOLVED'].includes(x.outcome));
    const totalR = [...w, ...l].reduce((a, x) => a + x.r, 0), pos = w.reduce((a, x) => a + x.r, 0);
    return { signals: list.length, filled: filled.length, missed: list.filter(x => x.outcome === 'MISSED').length, expired: list.filter(x => x.outcome === 'EXPIRED').length, wins: w.length, losses: l.length, unresolved: list.filter(x => x.outcome === 'UNRESOLVED').length,
      winRate: w.length + l.length ? Number((w.length / (w.length + l.length) * 100).toFixed(1)) : null, avgR: w.length + l.length ? Number((totalR / (w.length + l.length)).toFixed(2)) : null,
      netR: Number(totalR.toFixed(2)), profitFactor: l.length ? Number((pos / l.length).toFixed(2)) : null, sample: w.length + l.length >= 30 ? 'OK' : 'LOW' };
  };
  const fams = [...new Set(trades.map(x => x.family))];
  return { ok: true, granularity, spread: half * 2, candlesTested: candles.length, htfCandles: { H1: h1.length, H4: h4.length }, overall: stat(trades),
    byFamily: Object.fromEntries(fams.map(f => [f, stat(trades.filter(x => x.family === f))])),
    byFamilyDirection: Object.fromEntries(fams.flatMap(f => ['BUY', 'SELL'].map(d => [`${f} ${d}`, stat(trades.filter(x => x.family === f && x.direction === d))]))),
    notes: ['Each strategy is replayed independently (no "best R:R wins" selection).', 'H1/H4 context is sliced to each candle time (no look-ahead).',
      'LIMIT must fill within the horizon window; TP1 reached before fill = MISSED. Same-candle SL/TP = SL first. Spread modelled.',
      'Grade A/B/C scoring, Killzone, SMT and Order-Flow points are NOT replayed — use the Forward Test for the live engine.',
      'A single window of ≤600 candles is a small sample. Past results do not guarantee future results.'],
    trades: trades.slice(-120) };
}

// ===== V71.5 =====================================================================
// Reliability + visibility patch (the signal engine is NOT modified):
//  * keep-alive so the scanner keeps running when nobody has the app open (Render free plan sleeps after 15 min)
//  * scan snapshot + downtime tracking (UI is never blank after a restart; you can see when the server was asleep)
//  * blocker statistics + optional push for strong BLOCKED ideas (so a Grade A idea never silently disappears)
const SERVER_STARTED_AT = Date.now();
const SCAN_SNAPSHOT_KEY = 'xauusd:v715:scan-snapshot';
const LAST_SCAN_KEY = 'xauusd:v715:last-scan';
const KEEPALIVE_URL = (process.env.KEEPALIVE_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
const KEEPALIVE_ENABLED = process.env.KEEPALIVE !== 'false' && Boolean(KEEPALIVE_URL);
const KEEPALIVE_MS = Math.max(4, Number(process.env.KEEPALIVE_MINUTES || 9)) * 60000;
const PUSH_BLOCKED = process.env.PUSH_BLOCKED !== 'false';
const PUSH_BLOCKED_MIN_SCORE = Number(process.env.PUSH_BLOCKED_MIN_SCORE || GRADE_B);
const PUSH_BLOCKED_MAX_PER_HOUR = Math.max(1, Number(process.env.PUSH_BLOCKED_MAX_PER_HOUR || 6));
let keepAliveState = { enabled: KEEPALIVE_ENABLED, url: KEEPALIVE_URL || null, everyMinutes: Math.round(KEEPALIVE_MS / 60000), lastPingAt: null, lastOk: null, lastStatus: null, pings: 0, failures: 0 };
let downtime = null, lastScanPersistAt = 0, lastSnapshotAt = 0;
const blockerEvents = new Map(), blockedPushedSigs = new Set(), blockedPushTimes = [];

async function pingKeepAlive() {
  keepAliveState.lastPingAt = new Date().toISOString(); keepAliveState.pings++;
  try { const r = await fetch(`${KEEPALIVE_URL}/health`, { headers: { 'User-Agent': 'xauusd-keepalive' }, signal: AbortSignal.timeout(20000) }); keepAliveState.lastOk = r.ok; keepAliveState.lastStatus = r.status; if (!r.ok) keepAliveState.failures++; }
  catch (e) { keepAliveState.lastOk = false; keepAliveState.lastStatus = e.message; keepAliveState.failures++; }
}
function startKeepAlive() {
  if (!KEEPALIVE_ENABLED) { console.log('V71.5 keep-alive disabled (set RENDER_EXTERNAL_URL or KEEPALIVE_URL to enable).'); return; }
  setTimeout(pingKeepAlive, Number(process.env.KEEPALIVE_FIRST_DELAY_MS || 30000)).unref();
  setInterval(pingKeepAlive, KEEPALIVE_MS).unref();
  console.log(`V71.5 keep-alive: pinging ${KEEPALIVE_URL}/health every ${Math.round(KEEPALIVE_MS / 60000)} minutes.`);
}

function blockerCategory(reason) {
  const r = String(reason || '');
  if (/killzone/i.test(r)) return 'Outside killzone';
  if (/entry already late/i.test(r)) return 'Entry already late';
  if (/rollover/i.test(r)) return 'Rollover window';
  if (/news/i.test(r)) return 'News blackout';
  if (/counter-trend without/i.test(r)) return 'Counter-trend: no order-flow shift';
  if (/continuation against/i.test(r)) return 'Continuation against HTF';
  if (/worst-case.*r:r|worst.*rr/i.test(r)) return 'Worst-case R:R below minimum';
  if (/worst-case.*risk/i.test(r)) return 'Worst-case risk above cap';
  if (/grade c/i.test(r)) return 'Grade C (score too low)';
  if (/order flow not respected/i.test(r)) return 'Order flow not respected';
  if (/confirmation pending/i.test(r)) return 'Confirmation pending';
  if (/premium|discount/i.test(r)) return 'Wrong Premium/Discount half';
  if (/smt/i.test(r)) return 'No SMT divergence';
  return r.slice(0, 70) || 'Unknown';
}
function updateBlockerEvents(watchList = []) {
  const now = Date.now();
  for (const w of watchList) {
    const sig = [w.direction, w.setupFamily, w.tradeHorizon, w.candleTime].join('|');
    if (blockerEvents.has(sig)) continue;
    blockerEvents.set(sig, { t: now, score: w.qualityScore ?? 0, cats: [...new Set(String(w.watchReason || '').split(/;\s*/).filter(Boolean).map(blockerCategory))] });
  }
  for (const [k, v] of blockerEvents) if (now - v.t > 24 * 3600000) blockerEvents.delete(k);
}
function computeBlockerStats() {
  const counts = new Map(); let nearMiss = 0;
  for (const v of blockerEvents.values()) {
    if (v.score < GRADE_B) continue; nearMiss++;
    for (const c of v.cats) counts.set(c, (counts.get(c) || 0) + 1);
  }
  return { windowHours: 24, nearMissIdeas: nearMiss, totalIdeas: blockerEvents.size, silentRejections: computeSilentRejectStats(), detectionFailures: computeDetectionFailureStats(), reasons: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([reason, count]) => ({ reason, count })) };
}
// Grade B+ ideas blocked from entry are still surfaced once as WATCH alerts; never as orders. News is advisory-only.
async function maybePushBlocked(alertCandidate, watchList, guard) {
  if (!PUSH_BLOCKED || alertCandidate || (guard && guard.blocked) || backgroundState.dataStale || marketClosedReason() || !watchList.length) return;
  const w = watchList.find(x => x.qualityScore >= PUSH_BLOCKED_MIN_SCORE); if (!w) return;
  const cats = String(w.watchReason || '').split(/;\s*/).filter(Boolean).map(blockerCategory);
  if (cats.some(c => c === 'Rollover window' || c === 'Entry already late')) return; // News is advisory-only; do not suppress a useful WATCH alert.
  const sig = [w.direction, w.setupFamily, w.tradeHorizon, w.candleTime].join('|');
  if (blockedPushedSigs.has(sig)) return;
  const now = Date.now(); while (blockedPushTimes.length && now - blockedPushTimes[0] > 3600000) blockedPushTimes.shift();
  if (blockedPushTimes.length >= PUSH_BLOCKED_MAX_PER_HOUR) return;
  blockedPushedSigs.add(sig); blockedPushTimes.push(now);
  if (blockedPushedSigs.size > 200) blockedPushedSigs.delete(blockedPushedSigs.values().next().value);
  const base = String(FRONTEND_URL_PUSH).replace(/#.*$/, '');
  await pushToAll(`XAUUSD ${w.direction} WATCH — NOT TRADABLE YET`,
    `${w.setupFamily} • score ${w.qualityScore} (Grade ${w.grade || '?'}). Blocked: ${[...new Set(cats)].join('; ') || 'rule'}. Zone ${w.entryLow}–${w.entryHigh} • SL ${w.sl} • TP1 ${w.tp1}. Do NOT place an order.`,
    'xauusd-blocked-' + crypto.createHash('sha1').update(sig).digest('hex').slice(0, 16), `${base}#home`);
}
async function persistScanState() {
  if (!redisReady()) return;
  const now = Date.now();
  if (now - lastScanPersistAt >= 120000) { lastScanPersistAt = now; await redisCommand(['SET', LAST_SCAN_KEY, new Date(now).toISOString(), 'EX', 7 * 86400]).catch(() => {}); }
  if (now - lastSnapshotAt >= 300000) {
    lastSnapshotAt = now;
    const keep = ['tradeMode', 'structure', 'orderFlow', 'asianRange', 'marketRegime', 'regimeDetail', 'smtAvailable', 'lastCandidate', 'lastWatchCandidate', 'candidatePool', 'watchCandidatePool', 'blockerStats', 'checkedDirections'];
    const snap = { snapshotAt: new Date(now).toISOString(), ...Object.fromEntries(keep.filter(k => backgroundState[k] !== undefined).map(k => [k, backgroundState[k]])) };
    await redisCommand(['SET', SCAN_SNAPSHOT_KEY, JSON.stringify(snap), 'EX', 6 * 3600]).catch(() => {});
  }
}
async function restoreScanState() {
  if (!redisReady()) return;
  try {
    const last = await redisCommand(['GET', LAST_SCAN_KEY]);
    if (last) { const gapMin = Math.round((Date.now() - Date.parse(last)) / 60000); if (gapMin >= 5) downtime = { from: last, to: new Date().toISOString(), minutes: gapMin }; }
    const raw = await redisCommand(['GET', SCAN_SNAPSHOT_KEY]);
    if (raw && !backgroundState.lastScan) {
      const snap = JSON.parse(raw);
      delete snap.lastCandidate; delete snap.candidatePool;   // a tradable setup from before the restart must never look live
      backgroundState = { ...backgroundState, ...snap, enabled: true, restored: true };
    }
  } catch (_) {}
}
const serverInfo = () => ({ startedAt: new Date(SERVER_STARTED_AT).toISOString(), uptimeSec: Math.round((Date.now() - SERVER_STARTED_AT) / 1000) });

// ===== V72 =======================================================================
// ONE signal at a time, tracked until it is finished, plus the data behind the new "AUTO" page.
// The signal engine is NOT modified. A signal is "live" while its paper record is PENDING (waiting for the entry) or FILLED (in trade).
// No new signal is issued until it finishes (TP1 / SL / timeout / missed entry / expired / cancelled by you). Dead signals are hidden and archived.
const SIGNAL_LOCK = process.env.SIGNAL_LOCK !== 'false';
const MISSED_PROGRESS = Math.min(1, Math.max(0.3, Number(process.env.MISSED_PROGRESS || 0.6)));
const DEAD_KEEP_MS = (h => (Number.isFinite(h) && h >= 24 ? h : 168) * 3600000)(Number(process.env.DEAD_KEEP_HOURS || 168)); // full signal history retention (default 168 h = 7 days, min 24 h)
const FORWARD_STUB_MAX = 1500;
const PUSH_SIGNAL_EVENTS = process.env.PUSH_SIGNAL_EVENTS !== 'false';
const PUSH_REVERSAL_WARNING = process.env.PUSH_REVERSAL_WARNING !== 'false';
const DEAD_STATES = new Set(['MISSED', 'EXPIRED', 'CANCELLED']);
const reversalPushedSigs = new Set(), reversalPushTimes = [];
const autoUrl = () => `${String(FRONTEND_URL_PUSH).replace(/#.*$/, '')}#auto`;

// Price at which an unfilled limit is declared "entry missed" (price already ran MISSED_PROGRESS of the way to TP1).
function missedTriggerPrice(rec) {
  return rec.direction === 'BUY' ? rec.entry + MISSED_PROGRESS * (rec.tp1 - rec.entry) : rec.entry - MISSED_PROGRESS * (rec.entry - rec.tp1);
}
// Live = still waiting for the entry (before it expires) or in trade (before the time-out). Time-based, so a failed evaluator can never leave a signal stuck.
function isLive(rec, now = Date.now()) {
  if (!rec || rec.stub) return false;
  if (rec.state === 'PENDING') return now < rec.expiresAt;
  if (rec.state === 'FILLED') return now < rec.createdMs + FORWARD_MAX_LIFE_MS;
  return false;
}
function activeAlertRecord(now = Date.now()) { return forwardRecords.find(r => r.kind === 'ALERT' && isLive(r, now)) || null; }
// Dead signals (missed / expired / cancelled) are not kept as full records for long: they become tiny stubs that still count in the statistics.
function pruneForward(now = Date.now()) {
  let changed = false;
  for (let i = 0; i < forwardRecords.length; i++) {
    const r = forwardRecords[i];
    if (r.stub || !(DEAD_STATES.has(r.state) || r.state === 'CLOSED')) continue;
    if (now - (Date.parse(r.closedAt) || now) <= DEAD_KEEP_MS) continue;
    forwardRecords[i] = { id: r.id, sig: r.sig, stub: true, kind: r.kind, family: r.family, grade: r.grade, direction: r.direction, horizon: r.horizon, counterTrend: r.counterTrend,
      state: r.state, result: r.result, r: Number.isFinite(Number(r.r)) ? Number(r.r) : null, deadReason: r.deadReason || null, createdAt: r.createdAt, createdMs: r.createdMs, closedAt: r.closedAt };
    changed = true;
  }
  return changed;
}
function notifySignalEvent(rec, before) {
  if (!PUSH_SIGNAL_EVENTS) return;
  const risk = Math.abs(rec.entry - rec.sl) || 0, be = rec.direction === 'BUY' ? rec.entry + risk : rec.entry - risk, url = autoUrl();
  if (rec.state === 'CLOSED' && before !== 'CLOSED' && !rec.closedNotified) {
    rec.closedNotified = true;
    const title = rec.result === 'WIN' ? `🏁 XAUUSD ${rec.direction} — TP1 HIT +${rec.r}R` : rec.result === 'LOSS' ? `🛑 XAUUSD ${rec.direction} — SL HIT −1R` : `⌛ XAUUSD ${rec.direction} — closed (${rec.result}) ${rec.r}R`;
    pushToAll(title, `${rec.family} Grade ${rec.grade || '?'} • entry ${rec.entry} • SL ${rec.sl} • TP1 ${rec.tp1}. Paper result — the next signal can now be issued.`, `sig-closed-${rec.id}`, url).catch(() => {});
  } else if (rec.state === 'FILLED' && before === 'PENDING' && !rec.filledNotified) {
    rec.filledNotified = true;
    pushToAll(`✅ XAUUSD ${rec.direction} — ENTRY FILLED (paper)`, `${rec.family} • entry ${rec.entry} • SL ${rec.sl} • TP1 ${rec.tp1}. After +1R move SL to break-even (${be.toFixed(2)}).`, `sig-filled-${rec.id}`, url).catch(() => {});
  }
}
async function cancelSignalById(id) {
  await loadForward();
  const rec = forwardRecords.find(r => r.id === id && !r.stub && r.kind === 'ALERT');
  if (!rec) return { ok: false, status: 404, error: 'Signal not found' };
  const now = Date.now();
  if (rec.state === 'PENDING') { closeForward(rec, 'CANCELLED', 'CANCELLED', null, now, 'Cancelled by you'); rec.cancelNotified = true; }
  else if (rec.state === 'FILLED') {
    let px = Number.isFinite(rec.lastClose) ? rec.lastClose : rec.entry;
    try { const q = await getPrice(); px = rec.direction === 'BUY' ? Number(q.bid) : Number(q.ask); } catch (_) {}
    const risk = Math.abs(rec.entry - rec.sl) || 1e-9;
    closeForward(rec, 'CLOSED', 'MANUAL', (rec.direction === 'BUY' ? px - rec.entry : rec.entry - px) / risk, now, 'Closed manually'); rec.closedNotified = true;
  } else return { ok: false, status: 409, error: 'This signal has already finished' };
  await saveForward();
  return { ok: true, record: rec };
}
const slimCandidate = c => c ? { direction: c.direction, setupFamily: c.setupFamily, tradeHorizon: c.tradeHorizon, grade: c.grade, qualityScore: c.qualityScore, entryLow: c.entryLow, entryHigh: c.entryHigh, entry: c.entry, sl: c.sl, tp1: c.tp1, rr: c.rr, counterTrend: Boolean(c.counterTrend), candleTime: c.candleTime, watchReason: c.watchReason || null, executionState: c.executionState || null, trigger: c.trigger || null, invalidation: c.invalidation ?? null, whyNotReady: c.whyNotReady || null, flowVerdict: c.flowVerdict || null } : null;
// While a signal is live, an opposite-direction strong setup is only a WARNING (never a second signal).
async function checkReversalWarning(active, candidates, watchList) {
  if (!active) return null;
  const opp = [...candidates, ...watchList.filter(w => w.qualityScore >= GRADE_A)].find(c => c.direction !== active.direction);
  if (!opp) return null;
  const warn = { ...slimCandidate(opp), at: new Date().toISOString(), against: active.id };
  const sig = [opp.direction, opp.setupFamily, opp.tradeHorizon, opp.candleTime].join('|'), now = Date.now();
  while (reversalPushTimes.length && now - reversalPushTimes[0] > 3600000) reversalPushTimes.shift();
  if (PUSH_REVERSAL_WARNING && active.state === 'FILLED' && !reversalPushedSigs.has(sig) && reversalPushTimes.length < 1) {
    reversalPushedSigs.add(sig); reversalPushTimes.push(now);
    if (reversalPushedSigs.size > 100) reversalPushedSigs.delete(reversalPushedSigs.values().next().value);
    await pushToAll(`⚠ XAUUSD opposite ${opp.direction} setup while your ${active.direction} is open`,
      `${opp.setupFamily} Grade ${opp.grade || '?'} (${opp.qualityScore}). This is NOT a new signal. Consider moving SL to break-even or closing early. Your signal: entry ${active.entry} • SL ${active.sl} • TP1 ${active.tp1}.`, 'xauusd-reversal-' + crypto.createHash('sha1').update(sig).digest('hex').slice(0, 12), autoUrl());
  }
  return warn;
}
// Everything the AUTO page needs for the live card (levels, live distances, progress, steps, why).
function buildSignalCard(rec, q, hist = null) {
  const buy = rec.direction === 'BUY', risk = Math.abs(rec.entry - rec.sl) || 1e-9, now = Date.now();
  const bid = q ? Number(q.bid) : NaN, ask = q ? Number(q.ask) : NaN, have = Number.isFinite(bid) && Number.isFinite(ask), mid = have ? (bid + ask) / 2 : null;   // (Number(null) is 0 — never treat a missing quote as a price)
  const exitPx = have ? (buy ? bid : ask) : null, trigger = missedTriggerPrice(rec), be = buy ? rec.entry + risk : rec.entry - risk;
  const clamp = (x, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x)), f2 = x => Number(Number(x).toFixed(2));
  const card = { id: rec.id, direction: rec.direction, family: rec.family, horizon: rec.horizon, grade: rec.grade, score: rec.score, counterTrend: Boolean(rec.counterTrend), riskAdvice: rec.counterTrend ? 'HALF_RISK' : 'NORMAL',
    state: rec.state, result: rec.result, r: rec.r, live: isLive(rec, now), createdAt: rec.createdAt, filledAt: rec.filledAt || null, closedAt: rec.closedAt || null,
    expiresAt: new Date(rec.expiresAt).toISOString(), expiresInMin: Math.round((rec.expiresAt - now) / 60000), ageMin: Math.round((now - rec.createdMs) / 60000), deadReason: rec.deadReason || null,
    levels: { entry: rec.entry, entryLow: rec.entryLow, entryHigh: rec.entryHigh, sl: rec.sl, tp1: rec.tp1, tp2: rec.tp2, rr: rec.rr, risk: f2(risk), breakEven: f2(be), cancelLevel: f2(trigger) },
    price: have ? { bid, ask, mid: f2(mid), spread: f2(ask - bid) } : null,
    steps: [{ key: 'signal', done: true }, { key: 'entry', done: rec.state === 'FILLED' || rec.state === 'CLOSED' }, { key: 'exit', done: rec.state === 'CLOSED' }],
    why: hist && Array.isArray(hist.scoreBreakdown) ? hist.scoreBreakdown.filter(p => p.points > 0).sort((a, b) => b.points - a.points).slice(0, 6) : [],
    missing: hist && Array.isArray(hist.missingConfluence) ? hist.missingConfluence.slice(0, 5) : [], livePrice: null };
  if (have && rec.state === 'PENDING') {
    const toEntry = buy ? mid - rec.entry : rec.entry - mid;                       // > 0: price still has to come back to the entry
    card.livePrice = { toEntry: f2(toEntry), toCancel: f2(buy ? trigger - mid : mid - trigger), progressToTp1: f2(clamp(((buy ? mid - rec.entry : rec.entry - mid) / Math.abs(rec.tp1 - rec.entry)) * 100, -100, 200)) };
  } else if (have && rec.state === 'FILLED') {
    const pnl = buy ? exitPx - rec.entry : rec.entry - exitPx, span = Math.abs(rec.tp1 - rec.sl) || 1e-9;
    card.livePrice = { rNow: f2(pnl / risk), pnlPrice: f2(pnl), pctSlToTp: f2(clamp(((buy ? exitPx - rec.sl : rec.sl - exitPx) / span) * 100)), entryPct: f2(clamp((Math.abs(rec.entry - rec.sl) / span) * 100)),
      toTp1: f2(buy ? rec.tp1 - exitPx : exitPx - rec.tp1), toSl: f2(buy ? exitPx - rec.sl : rec.sl - exitPx), beReached: pnl >= risk };
  }
  return card;
}
const slimFinished = r => ({ id: r.id, createdAt: r.createdAt, closedAt: r.closedAt, direction: r.direction, family: r.family, grade: r.grade, result: r.result, r: r.r, entry: r.entry, sl: r.sl, tp1: r.tp1, tp2: r.tp2 });

// ===== V51 server-side trade monitor =====================================
// The browser sends the current signal to /api/active-trade. This watcher then
// checks OANDA Bid/Ask every 15 s and pushes ENTRY / SL / TP / 1R alerts even
// when the web app is closed. Logic mirrors updateActiveTradeMonitor() in index.html.
const TRADE_KEY = 'xauusd:v51:active-trade';
const SIGNAL_STATE_KEY = 'xauusd:v55:shared-signal-state';
const SIGNAL_EVENT_KEY = 'xauusd:v70:signal-events';
async function appendSignalEvent(event) { if(!redisReady()) return false; try { const row={...event,eventAt:new Date().toISOString()}; await redisCommand(['LPUSH',SIGNAL_EVENT_KEY,JSON.stringify(row)]); await redisCommand(['LTRIM',SIGNAL_EVENT_KEY,0,499]); return true; } catch(e) { console.error('V70.2 signal event log unavailable:',e.message); return false; } }
const PENDING_SIGNAL_KEY = 'xauusd:v56:pending-opposite-signal';
let sharedSignalState = null;
let pendingOppositeSignal = null;
async function loadSharedSignalState() {
  if (!redisReady()) return;
  try {
    const [raw,pendingRaw]=await Promise.all([redisCommand(['GET', SIGNAL_STATE_KEY]),redisCommand(['GET',PENDING_SIGNAL_KEY])]);
    if(raw){const value=JSON.parse(raw);if(value&&['BUY','SELL'].includes(value.direction))sharedSignalState=value;}
    if(pendingRaw){const value=JSON.parse(pendingRaw);if(value&&['BUY','SELL'].includes(value.direction))pendingOppositeSignal=value;}
  } catch (e) { console.error('V56 shared signal load failed:', e.message); }
}
async function persistSharedSignalState() {
  if (!redisReady()) throw new Error('Upstash Redis is not configured');
  if (sharedSignalState) await redisCommand(['SET', SIGNAL_STATE_KEY, JSON.stringify(sharedSignalState)]);
  else await redisCommand(['DEL', SIGNAL_STATE_KEY]);
}
async function persistPendingOppositeSignal() {
  if (!redisReady()) throw new Error('Upstash Redis is not configured');
  if (pendingOppositeSignal) await redisCommand(['SET',PENDING_SIGNAL_KEY,JSON.stringify(pendingOppositeSignal),'EX',86400]);
  else await redisCommand(['DEL',PENDING_SIGNAL_KEY]);
}
function sanitizeSharedSignal(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const direction = String(raw.direction || '').toUpperCase();
  const entry = num(raw.entry), sl = num(raw.sl), tp = num(raw.tp);
  if (!['BUY','SELL'].includes(direction) || ![entry,sl,tp].every(x => Number.isFinite(x) && x > 0)) return null;
  if (direction === 'BUY' ? !(sl < entry && tp > entry) : !(sl > entry && tp < entry)) return null;
  const poiLow = num(raw.poiLow), poiHigh = num(raw.poiHigh);
  const setupType=String(raw.setupType || '').slice(0,40);
  const stableSeed=[direction,setupType,String(raw.candleTime||''),Number.isFinite(poiLow)?poiLow:'',Number.isFinite(poiHigh)?poiHigh:''].join('|');
  const signalId=crypto.createHash('sha256').update(stableSeed).digest('hex').slice(0,24);
  return { signalId, direction, setupType, entry, sl, tp,
    poiLow: Number.isFinite(poiLow) ? poiLow : null, poiHigh: Number.isFinite(poiHigh) ? poiHigh : null,
    validated: raw.validated === true, at: new Date().toISOString(),
    dirSince: sharedSignalState && sharedSignalState.direction === direction ? (sharedSignalState.dirSince || sharedSignalState.at) : new Date().toISOString(),
    price: Number.isFinite(Number(raw.price)) ? Number(raw.price) : null,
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
  const validIso = value => { const ms=Date.parse(value); return Number.isFinite(ms) ? new Date(ms).toISOString() : null; };
  const nowIso=new Date().toISOString();
  return {
    id: String(t.id || `${direction}|${entry}|${sl}|${tp}`).slice(0, 200),
    direction, setupType: String(t.setupType || '').toUpperCase().slice(0, 20),
    entry, sl, tp, lot, contract, state: state === 'NONE' ? 'WAITING' : state,
    finalPnl: Number.isFinite(Number(t.finalPnl)) ? Number(t.finalPnl) : null,
    flags: { entry: !!f.entry, sl: !!f.sl, tp: !!f.tp, be: !!f.be, inv: !!f.inv },
    createdAt: validIso(t.createdAt) || nowIso, updatedAt: validIso(t.updatedAt) || nowIso,
    filledAt: validIso(t.filledAt), closedAt: validIso(t.closedAt)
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
      updatedAt: incoming.updatedAt || serverTrade.updatedAt,
      filledAt: serverTrade.filledAt || incoming.filledAt || null,
      closedAt: serverTrade.closedAt || incoming.closedAt || null,
      flags: {
        entry: serverTrade.flags.entry || incoming.flags.entry, sl: serverTrade.flags.sl || incoming.flags.sl,
        tp: serverTrade.flags.tp || incoming.flags.tp, be: serverTrade.flags.be || incoming.flags.be,
        inv: serverTrade.flags.inv || incoming.flags.inv
      }
    };
  }
  return incoming;
}
async function pushToAll(title, body, tag, url = null) {
  if (!VAPID_PUBLIC || !VAPID_PRIVATE || !redisReady()) return 0;
  const subs = await readSubscriptions(); if (!subs.length) return 0;
  const baseUrl=(process.env.FRONTEND_URL || FRONTEND_URL_PUSH || 'https://domog168.github.io/xauusd-trading-monitor/').replace(/#.*$/,'');
  const payload = JSON.stringify({ title, body, tag, requireInteraction: true, data: { url: url || baseUrl } });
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
  const touched=(body.candles||[]).filter(c=>{const x=c[side],ts=Date.parse(c.time);return c.complete!==false&&x&&Number.isFinite(ts)&&(isBuy?Number(x.l)<=t.entry:Number(x.h)>=t.entry);}).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time))[0];
  return touched ? new Date(Date.parse(touched.time)).toISOString() : null;
}
async function tradeExitWicksSince(t, isBuy) {
  const from=encodeURIComponent(t.filledAt||t.updatedAt||t.createdAt||new Date(Date.now()-6*3600000).toISOString());
  const comp=isBuy?'B':'A'; // long exits on Bid; short exits on Ask
  const r=await fetch(`${HOST}/v3/instruments/XAU_USD/candles?granularity=M5&price=${comp}&count=500&from=${from}`,{headers:{Authorization:`Bearer ${TOKEN}`,Accept:'application/json'},signal:AbortSignal.timeout(10000)});
  const body=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(body.errorMessage||`OANDA M5 exit-wick HTTP ${r.status}`);
  const side=isBuy?'bid':'ask';
  // Chronological first touch; same-candle dual touch is conservatively SL-first.
  const fm=Date.parse(t.filledAt); // a fill time on an exact M5 boundary comes from entryTouchedSince (candle open)
  return resolveExitWickOutcome(body.candles||[],t,isBuy,{fillCandleMs:Number.isFinite(fm)&&fm%300000===0?fm:null});
}
async function watchActiveTrade() {
  const t = serverTrade;
  if (tradeWatchBusy || !t || !TOKEN || !ACCOUNT_ID) return;
  if (t.state === 'STOPPED' || t.state === 'TARGET' || t.state === 'EXPIRED') return;
  tradeWatchBusy = true;
  try {
    const p = await getPrice();
    if (!serverTrade || serverTrade.id !== t.id) return; // replaced while fetching
    const previousState=t.state;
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
        let filledEarlier;
        try { filledEarlier=await entryTouchedSince(t,isBuy); }
        catch(historyError) { t.lastHistoryCheckError=historyError.message; t.updatedAt=new Date().toISOString(); return; }
        if (filledEarlier) {
          t.state = 'ACTIVE'; t.filledAt=t.filledAt||filledEarlier;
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
      t.state = 'ACTIVE'; t.filledAt=t.filledAt||new Date().toISOString();
      if (!t.flags.entry) { t.flags.entry = true; events.push(['entry', 'XAUUSD ENTRY HIT', `${t.direction} Entry ${t.entry.toFixed(2)} hit at ${entryTrigger.toFixed(2)}. Trade is now ACTIVE.`]); }
    }
    if (t.state === 'ACTIVE') {
      let hitSL = isBuy ? closePrice <= t.sl : closePrice >= t.sl;
      let hitTP = isBuy ? closePrice >= t.tp : closePrice <= t.tp;
      // Tick polling can miss intrabar touches. Check OANDA M5 Bid/Ask wicks too.
      // If both levels occur in the same candle, resolve conservatively as SL-first.
      try {
        const wick=await tradeExitWicksSince(t,isBuy);
        if(wick.outcome==='SL'||wick.outcome==='SL_FIRST'){hitSL=true;hitTP=false;}
        else if(wick.outcome==='TP'){hitSL=false;hitTP=true;}
      } catch(e) { tradeWatchState.lastWickCheckError=e.message; }
      if (hitSL) {
        const exitPnl = estimateTradePnlAtExit(t, t.sl);
        t.state = 'STOPPED'; t.finalPnl = exitPnl;
        if (!t.flags.sl) { t.flags.sl = true; events.push(['sl', 'XAUUSD STOP LOSS', `SL touched (live quote/M5 wick; conservative if intrabar order is ambiguous) near ${t.sl.toFixed(2)}. Estimated P/L at SL: ${exitPnl.toFixed(2)} USD (before slippage/fees).`]); }
      } else if (hitTP) {
        const exitPnl = estimateTradePnlAtExit(t, t.tp);
        t.state = 'TARGET'; t.finalPnl = exitPnl;
        if (!t.flags.tp) { t.flags.tp = true; events.push(['tp', 'XAUUSD TAKE PROFIT', `TP touched (live quote/M5 wick) near ${t.tp.toFixed(2)}. Estimated P/L at TP: ${exitPnl.toFixed(2)} USD (before slippage/fees).`]); }
      } else if (!t.flags.be && (isBuy ? closePrice - t.entry : t.entry - closePrice) >= Math.abs(t.entry - t.sl)) {
        t.flags.be = true;
        events.push(['be', 'XAUUSD MOVE TO BE', `Price reached 1R. Consider moving SL to breakeven (${t.entry.toFixed(2)}).`]);
      }
    }
    tradeWatchState = { enabled: true, lastCheck: new Date().toISOString(), lastError: null, lastEvent: tradeWatchState.lastEvent };
    if (t.state !== previousState) await appendSignalEvent({type:'TRADE_STATE_CHANGED',tradeId:t.id,from:previousState,to:t.state,direction:t.direction,entry:t.entry,sl:t.sl,tp:t.tp,reason:'OANDA price watcher confirmed state transition'});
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


// V70 NEWS INTELLIGENCE: free public feeds + GDELT. News is contextual only;
// it never changes or vetoes an XAUUSD trading signal.
const NEWS_CACHE_MS = 180000;
const NEWS_SEEN_KEY = 'xauusd:v70:news-seen';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const REQUESTED_GEMINI_MODEL = String(process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
const GEMINI_MODEL = /^(?:gemini-2\.5-|gemini-3\.1-flash-lite$)/i.test(REQUESTED_GEMINI_MODEL)
  ? 'gemini-3.5-flash-lite'
  : REQUESTED_GEMINI_MODEL; // retired 2.5 / 3.1 Flash-Lite settings auto-migrate to supported 3.5 Flash-Lite
let newsCache = { at: 0, items: [], status: { ok: false, lastFetch: null, errors: [] } };
let newsSeen = new Set();
let newsInitialized = false;
let newsPollBusy = false;
let newsSourcesHealth = [];
const newsSourceCache = new Map();
function decodeXml(s='') { return String(s).replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))); }
function stripHtml(s='') { return decodeXml(String(s).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim()); }
function xmlTag(block, tag) { const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`,'i'); const m=String(block).match(re); return m?stripHtml(m[1].replace(/<!\[CDATA\[|\]\]>/g,'')):''; }
function classifyNewsImpact(text='') {
  const t=String(text).toLowerCase();
  // Whole-word matching prevents 'war' in forward/software/reward and 'gold' in Goldman.
  // V71.5: "Federal Reserve" alone is NOT high impact (enforcement actions, bank approvals ...). Only policy / data / geopolitics are.
  const routineFed=/(enforcement actions?|consent order|civil money penalt|approves? (the )?(application|proposal)|bank holding compan|termination of (the )?enforcement|announces? (the )?(approval|final order)|formal agreement)/i.test(t);
  const monetary=/(\bfomc\b|federal open market committee|\bpowell\b|interest rates?\b|\bfed funds\b|federal funds|monetary policy|rate (cut|hike|decision)|\bbeige book\b|\bdot plot\b|balance sheet|\bfed (minutes|chair)\b)/i.test(t);
  const data=/(\bcpi\b|\bpce\b|\bnon[- ]?farm\b|\bnfp\b|\bpayrolls?\b|\binflation\b|unemployment rate|jobless claims)/i.test(t);
  const geo=/(\bwar\b|\bsanctions?\b|\binvasion\b|\bceasefire\b|\btariffs?\b|\bmissiles?\b)/i.test(t);
  const med=/(\bgold\b|\bbullion\b|\bxau(usd)?\b|\bdollar\b|\busd\b|\bdxy\b|\btreasur(y|ies)\b|\byields?\b|\bcentral bank\b|\bfederal reserve\b|\bfed\b|\bchina\b|\btrade deal\b|\boil\b|\bopec\b|\bgdp\b|\bretail sales\b)/i.test(t);
  if(/major economic indicators|latest numbers/i.test(t)) return 'MEDIUM';   // BLS summary page, not a release
  if(routineFed&&!monetary) return 'LOW';
  return (monetary||data||geo)?'HIGH':med?'MEDIUM':'LOW';
}
function newsSentiment(text='') {
  const t=String(text).toLowerCase();
  const goldBull=/(\bwar\b|geopolitical|\bsanctions?\b|risk[ -]off|safe haven|central bank.{0,40}buy|gold demand|rate cut|dovish|lower yields|weak dollar)/i.test(t);
  const goldBear=/(rate hike|hawkish|higher yields|strong dollar|dollar rally|gold sell|hotter than expected inflation)/i.test(t);
  const usdBull=/(hawkish|rate hike|higher yields|strong dollar|dollar rally|hotter than expected inflation|strong payrolls)/i.test(t);
  const usdBear=/(dovish|rate cut|lower yields|weak dollar|weak payrolls|rising unemployment)/i.test(t);
  const pick=(b,s)=>b===s?'NEUTRAL':b?'BULLISH':'BEARISH';
  return {gold:pick(goldBull,goldBear),usd:pick(usdBull,usdBear),note:'Preliminary keyword context only; not a verified market-impact assessment or trade direction.'};
}
async function fetchText(url, timeout=9000) {
  const r=await fetch(url,{headers:{'User-Agent':'XAUUSD-Newswire/1.0','Accept':'application/rss+xml, application/xml, application/json, text/xml, */*'},signal:AbortSignal.timeout(timeout)});
  if(!r.ok) throw new Error(`HTTP ${r.status}`); return r.text();
}
async function fetchRssNews(name,url,category) {
  const xml=await fetchText(url); const blocks=[...xml.matchAll(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi)].map(x=>x[0]);
  return blocks.slice(0,20).map(b=>{
    const title=xmlTag(b,'title'); const link=xmlTag(b,'link') || ((b.match(/<link[^>]+href=["']([^"']+)/i)||[])[1]||'');
    const date=xmlTag(b,'pubDate')||xmlTag(b,'updated')||xmlTag(b,'published'); const summary=xmlTag(b,'description')||xmlTag(b,'summary')||xmlTag(b,'content');
    const ts=Date.parse(date); if(!title||!link) return null;
    let safeUrl; try { safeUrl=new URL(link, url).href; if(!['http:','https:'].includes(new URL(safeUrl).protocol)) return null; } catch { return null; }
    return {id:safeUrl,title,summary:summary.slice(0,600),url:safeUrl,source:name,category,publishedAt:Number.isFinite(ts)?new Date(ts).toISOString():null};
  }).filter(Boolean);
}
async function fetchGdeltNews() {
  // V71.5: quoted phrases, English only, last 2 days; surface the real error text when GDELT answers with HTML/plain text.
  const q=encodeURIComponent('(gold OR XAUUSD OR "Federal Reserve" OR inflation OR "US dollar" OR "Treasury yields" OR "central bank") sourcelang:english');
  const url=`https://api.gdeltproject.org/api/v2/doc/doc?query=${q}&mode=ArtList&format=json&maxrecords=40&sort=DateDesc&timespan=2d`;
  const txt=await fetchText(url,12000); let data;
  try { data=JSON.parse(txt); } catch { throw new Error('non-JSON answer: '+String(txt).replace(/\s+/g,' ').slice(0,90)); }
  return (data.articles||[]).map(a=>{try{const u=new URL(a.url);if(!['http:','https:'].includes(u.protocol))return null;
    const d=String(a.seendate||''); const iso=/^\d{8}T\d{6}Z$/.test(d)?`${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6,8)}T${d.slice(9,11)}:${d.slice(11,13)}:${d.slice(13,15)}Z`:null;
    return {id:u.href,title:a.title||'',summary:'',url:u.href,source:a.domain||'GDELT',category:'MARKETS',publishedAt:iso};}catch{return null;}}).filter(x=>x&&x.title);
}
const NEWS_RELEVANT=/(\bgold\b|\bbullion\b|\bxau|\bdollar\b|\busd\b|\bdxy\b|\bfed\b|federal reserve|\bfomc\b|powell|inflation|\bcpi\b|\bpce\b|payroll|jobs report|yields?\b|treasur|interest rates?|central bank|tariff|sanction|geopolit|\bwar\b|ceasefire|\boil\b|\bopec\b|recession|\bgdp\b)/i;
// Google News RSS: reliable, free, fresh. <title> is "Headline - Publisher"; <source> holds the publisher.
async function fetchGoogleNews(name,query,category) {
  const url=`https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  const xml=await fetchText(url,12000);
  const blocks=[...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].map(x=>x[0]).slice(0,25);
  return blocks.map(b=>{
    let title=xmlTag(b,'title'); const link=xmlTag(b,'link'); const pub=xmlTag(b,'source'); const ts=Date.parse(xmlTag(b,'pubDate'));
    if(!title||!link) return null;
    if(pub&&title.endsWith(' - '+pub)) title=title.slice(0,-(pub.length+3));
    let safeUrl; try { safeUrl=new URL(link).href; if(!/^https?:/.test(safeUrl)) return null; } catch { return null; }
    return {id:safeUrl,title,summary:'',url:safeUrl,source:pub||name,category,publishedAt:Number.isFinite(ts)?new Date(ts).toISOString():null};
  }).filter(Boolean);
}
async function fetchRelevantRss(name,url,category) { return (await fetchRssNews(name,url,category)).filter(x=>NEWS_RELEVANT.test(x.title+' '+x.summary)); }
function buildNewsJobs() {
  return [
    {name:'Google News · Gold',minMs:480000,fn:()=>fetchGoogleNews('Google News','gold price OR XAUUSD OR bullion when:2d','MARKETS')},
    {name:'Google News · Fed/Rates',minMs:480000,fn:()=>fetchGoogleNews('Google News','"Federal Reserve" OR FOMC OR Powell OR "interest rate" when:2d','FED')},
    {name:'Google News · Dollar/Yields',minMs:480000,fn:()=>fetchGoogleNews('Google News','"US dollar" OR "Treasury yields" OR DXY when:2d','MARKETS')},
    {name:'Google News · Inflation/Jobs',minMs:480000,fn:()=>fetchGoogleNews('Google News','CPI OR PCE OR payrolls OR inflation OR "jobs report" when:2d','ECONOMIC')},
    {name:'GDELT',minMs:300000,fn:()=>fetchGdeltNews()},
    {name:'Federal Reserve',fn:()=>fetchRssNews('Federal Reserve','https://www.federalreserve.gov/feeds/press_all.xml','FED')},
    {name:'BLS',fn:()=>fetchRssNews('BLS','https://www.bls.gov/feed/bls_latest.rss','ECONOMIC')},
    {name:'BEA',fn:()=>fetchRssNews('BEA','https://www.bea.gov/news/rss.xml','ECONOMIC')},
    {name:'FXStreet',fn:()=>fetchRelevantRss('FXStreet','https://www.fxstreet.com/rss/news','MARKETS')},
    {name:'CNBC',fn:()=>fetchRelevantRss('CNBC','https://www.cnbc.com/id/100003114/device/rss/rss.html','MARKETS')},
  ];
}
const NEWS_TRANSLATION_PREFIX = 'xauusd:v70:translation:';
const translationMemory = new Map();
function translationKey(item) { return crypto.createHash('sha256').update(String(item.url||item.id||item.title).trim()).digest('hex'); }
async function translateNewsBatch(items) {
  if(!GEMINI_API_KEY||!items.length) return items;
  const pending=[];
  for(const item of items) {
    const key=translationKey(item); let cached=translationMemory.get(key)||null;
    if(!cached&&redisReady()) { try { const raw=await redisCommand(['GET',NEWS_TRANSLATION_PREFIX+key]); if(raw) cached=JSON.parse(raw); } catch {} }
    if(cached) { item.titleKm=cached.titleKm||''; item.summaryKm=cached.summaryKm||''; translationMemory.set(key,cached); }
    else pending.push({item,key});
  }
  for(let offset=0;offset<pending.length;offset+=12) {
    const batch=pending.slice(offset,offset+12);
    try {
      const payload=batch.map((x,i)=>({id:i,title:x.item.title,summary:x.item.summary||''}));
      const prompt='Translate and summarize these financial news items into concise natural Khmer. Preserve factual meaning. Do not infer market direction. Return ONLY JSON array with objects {id, title_km, summary_km}. Items: '+JSON.stringify(payload);
      const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.1,responseMimeType:'application/json'}}),signal:AbortSignal.timeout(15000)});
      if(!r.ok) throw new Error(`Gemini HTTP ${r.status}`);
      const j=await r.json(); const raw=j.candidates?.[0]?.content?.parts?.map(p=>p.text||'').join('')||'[]';
      const arr=JSON.parse(raw.replace(/^```json|```$/g,'').trim());
      for(const t of arr) { const entry=batch[Number(t.id)]; if(!entry) continue;
        const value={titleKm:String(t.title_km||'').slice(0,400),summaryKm:String(t.summary_km||'').slice(0,800)};
        entry.item.titleKm=value.titleKm; entry.item.summaryKm=value.summaryKm; translationMemory.set(entry.key,value);
        if(redisReady()) await redisCommand(['SET',NEWS_TRANSLATION_PREFIX+entry.key,JSON.stringify(value),'EX',2592000]).catch(()=>{});
      }
    } catch(e) { newsCache.status.translationError=e.message; }
  }
  return items;
}

async function refreshNews(force=false) {
  if(newsPollBusy) { for(let i=0;i<160&&newsPollBusy;i++) await new Promise(r=>setTimeout(r,100)); return newsCache; }
  if(!force&&Date.now()-newsCache.at<NEWS_CACHE_MS) return newsCache;
  newsPollBusy=true; const errors=[];
  try {
    const jobs=buildNewsJobs().map(j=>[j.name,async()=>{
      const hit=newsSourceCache.get(j.name);
      if(!force&&hit&&Date.now()-hit.at<(j.minMs||0)) return hit.items;
      const items=await j.fn(); newsSourceCache.set(j.name,{at:Date.now(),items}); return items;
    }]);
    const settled=await Promise.allSettled(jobs.map(x=>x[1]())); let items=[]; const sources=[];
    settled.forEach((r,i)=>{
      if(r.status==='fulfilled'){ items.push(...r.value); const newest=r.value.map(x=>Date.parse(x.publishedAt)||0).sort((a,b)=>b-a)[0]||0; sources.push({name:jobs[i][0],ok:true,count:r.value.length,newestAt:newest?new Date(newest).toISOString():null,error:null}); }
      else { const msg=r.reason?.message||'unavailable'; errors.push(`${jobs[i][0]}: ${msg}`); sources.push({name:jobs[i][0],ok:false,count:0,newestAt:null,error:msg}); }
    });
    newsSourcesHealth=sources;
    const dedup=new Map(); for(const x of items){const k=x.url||x.title;if(!dedup.has(k))dedup.set(k,x);} 
    items=[...dedup.values()].sort((a,b)=>(Date.parse(b.publishedAt)||0)-(Date.parse(a.publishedAt)||0)).slice(0,60);
    for(const x of items){const text=x.title+' '+x.summary;x.impact=classifyNewsImpact(text);x.sentiment=newsSentiment(text);x.timeICT=x.publishedAt?new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Phnom_Penh',dateStyle:'medium',timeStyle:'short'}).format(new Date(x.publishedAt))+' ICT':'Time unavailable';}
    await translateNewsBatch(items);
    if(!newsInitialized){
      let old=[]; if(redisReady()){try{const raw=await redisCommand(['GET',NEWS_SEEN_KEY]);old=raw?JSON.parse(raw):[];}catch{}}
      newsSeen=new Set(old); for(const x of items)newsSeen.add(x.id); newsInitialized=true;
    } else {
      const fresh=items.filter(x=>x.id&&!newsSeen.has(x.id));
      for(const x of fresh){newsSeen.add(x.id);if(x.impact==='HIGH'&&newsPushAllowed(x)) await pushToAll(`NEWS • HIGH IMPACT`,(x.titleKm||x.title).slice(0,180)+' | Preliminary context only','xauusd-news-'+crypto.createHash('sha1').update(x.id).digest('hex').slice(0,20),`${FRONTEND_URL_PUSH.replace(/#.*$/,'')}#news`);}
    }
    if(redisReady()) await redisCommand(['SET',NEWS_SEEN_KEY,JSON.stringify([...newsSeen].slice(-500))]).catch(()=>{});
    newsCache={at:Date.now(),items,status:{ok:items.length>0,lastFetch:new Date().toISOString(),errors,sources:newsSourcesHealth,newestAt:items.map(x=>Date.parse(x.publishedAt)||0).sort((a,b)=>b-a)[0]?new Date(items.map(x=>Date.parse(x.publishedAt)||0).sort((a,b)=>b-a)[0]).toISOString():null,translationEnabled:Boolean(GEMINI_API_KEY),translationError:newsCache.status.translationError||null,sourceCount:new Set(items.map(x=>x.source)).size}};
  } catch(e){newsCache.status={...newsCache.status,ok:false,lastFetch:new Date().toISOString(),errors:[...errors,e.message]};}
  finally{newsPollBusy=false;}
  return newsCache;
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

  // V71 security: every state-changing (POST) request must come from an allowed browser Origin
  // or carry the API secret. Requests with no Origin header (curl / scripts) are no longer accepted.
  if (req.method === 'POST' && !((API_SECRET && req.headers['x-api-secret'] === API_SECRET) || (origin && originAllowed))) {
    return sendJson(res, 403, { error: 'Origin or API secret required for POST requests' });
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
      environment: process.env.OANDA_ENV === 'live' ? 'live' : 'demo',
      uptimeSec: Math.round(process.uptime())
    });
  }

  if (pathname === '/api/intelligence-status' && req.method === 'GET') {
    if (!originAllowed) return sendJson(res,403,{error:'Origin not allowed'});
    if (rateLimited(req)) return sendJson(res,429,{error:'Too many requests.'},{'Retry-After':'30'});
    const checks={config:environmentValidation(),backend:{ok:true,at:new Date().toISOString()},oanda:{ok:false,at:null,error:null},news:{ok:Boolean(newsCache.status.ok),at:newsCache.at?new Date(newsCache.at).toISOString():null,sources:newsCache.status.sourceCount||0,errors:newsCache.status.errors||[]},push:{configured:Boolean(VAPID_PUBLIC&&VAPID_PRIVATE&&REDIS_URL&&REDIS_TOKEN)},scanner:{enabled:Boolean(backgroundState.enabled),lastScan:backgroundState.lastScan,error:backgroundState.lastError,regime:backgroundState.marketRegime||'UNKNOWN'}};
    try { const q=await getPrice(); checks.oanda={ok:true,at:q.time||new Date().toISOString(),bid:q.bid,ask:q.ask,spread:Number((q.ask-q.bid).toFixed(3)),error:null}; }
    catch(e) { checks.oanda.error=e.message; }
    const latest=newsCache.items?.[0];
    checks.news.latestPublishedAt=latest?.publishedAt||null;
    checks.news.highImpactCount=(newsCache.items||[]).filter(x=>x.impact==='HIGH').length;
    checks.news.blackoutEventsConfigured=SERVER_NEWS_EVENTS.length; const calendarAgeMs=calendarState.fetchedAt?Date.now()-Date.parse(calendarState.fetchedAt):null; checks.calendar={ok:Boolean(calendarState.fetchedAt)&&calendarState.validated===true&&!calendarState.error&&calendarAgeMs<=CALENDAR_STALE_MS,fresh:Boolean(calendarState.fetchedAt)&&calendarState.validated===true&&calendarAgeMs<=CALENDAR_STALE_MS&&!calendarState.error,validated:calendarState.validated===true,stale:!calendarState.fetchedAt||calendarAgeMs>CALENDAR_STALE_MS,ageMinutes:calendarAgeMs===null?null:Math.round(calendarAgeMs/60000),refreshMinutes:CALENDAR_REFRESH_MS/60000,staleAfterMinutes:CALENDAR_STALE_MS/60000,horizonDays:calendarState.horizonDays||7,partialErrors:calendarState.partialErrors||[],source:calendarState.source,fetchedAt:calendarState.fetchedAt,highImpactUsdEvents:calendarState.events.length,error:calendarState.error}; checks.marketGuard=guardState; checks.forwardTest={lastEval:forwardState.lastEval,error:forwardState.error,tracked:forwardRecords.length};
    return sendJson(res,200,{ok:true,checks,gradeB:GRADE_B,gradeA:GRADE_A,minRR:MIN_RR,maxRiskPrice:MAX_RISK_PRICE,newsPollMs:NEWS_CACHE_MS,scannerIntervalMs:SCAN_INTERVAL_MS});
  }

  if (pathname === '/api/news' && req.method === 'GET') {
    if (!originAllowed) return sendJson(res,403,{error:'Origin not allowed'});
    if (rateLimited(req)) return sendJson(res,429,{error:'Too many news requests.'},{'Retry-After':'30'});
    try { const data=await refreshNews(); return sendJson(res,200,{ok:true,items:data.items,status:data.status,updatedAt:data.at?new Date(data.at).toISOString():null,translationEnabled:Boolean(GEMINI_API_KEY)}); }
    catch(e) { return sendJson(res,502,{ok:false,error:e.message,items:newsCache.items,status:newsCache.status}); }
  }
  if (pathname === '/api/news-refresh' && req.method === 'POST') {
    if (!originAllowed) return sendJson(res,403,{error:'Origin not allowed'});
    if (rateLimited(req)) return sendJson(res,429,{error:'Too many news requests.'},{'Retry-After':'30'});
    try { const data=await refreshNews(true); return sendJson(res,200,{ok:true,items:data.items,status:data.status,updatedAt:data.at?new Date(data.at).toISOString():null}); }
    catch(e) { return sendJson(res,502,{ok:false,error:e.message}); }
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

  if (pathname === '/api/signal-events' && req.method === 'GET') {
    if (!originAllowed) return sendJson(res,403,{error:'Origin not allowed'});
    if (API_SECRET && req.headers['x-api-secret'] !== API_SECRET) return sendJson(res,401,{error:'Invalid API secret'});
    if (!redisReady()) return sendJson(res,503,{ok:false,error:'Redis required for persistent signal event history.',events:[]});
    try { const rows=await redisCommand(['LRANGE',SIGNAL_EVENT_KEY,0,99]); return sendJson(res,200,{ok:true,events:(rows||[]).map(x=>{try{return JSON.parse(x)}catch{return null}}).filter(Boolean)}); }
    catch(e) { return sendJson(res,503,{ok:false,error:'Could not read signal event history.'}); }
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
        if (body.clear === true) { sharedSignalState = null; pendingOppositeSignal=null; await Promise.all([persistSharedSignalState(),persistPendingOppositeSignal()]); return sendJson(res, 200, { ok: true, state: null, cleared: true }); }
        const incoming = sanitizeSharedSignal(body.signal);
        if (!incoming) return sendJson(res, 400, { ok: false, error: 'Invalid signal state.' });
        // V56.6: opposite direction must be validated and persist across two distinct
        // completed-candle timestamps. Until then keep the last accepted direction.
        if (sharedSignalState && sharedSignalState.direction !== incoming.direction) {
          const candleKey=incoming.candleTime;
          if (!incoming.validated || !candleKey) {
            pendingOppositeSignal={direction:incoming.direction,count:0,lastCandleTime:'',candidate:incoming,reason:'Waiting for validated opposite structure and candle timestamp'};
            await persistPendingOppositeSignal();
            return sendJson(res,200,{ok:true,redisConfigured:true,state:sharedSignalState,reversalPending:true,confirmations:0,requiredConfirmations:2,reason:pendingOppositeSignal.reason});
          }
          const samePending=pendingOppositeSignal&&pendingOppositeSignal.direction===incoming.direction;
          const count=samePending&&pendingOppositeSignal.lastCandleTime!==candleKey?(pendingOppositeSignal.count||0)+1:samePending?(pendingOppositeSignal.count||0):1;
          pendingOppositeSignal={direction:incoming.direction,count,lastCandleTime:candleKey,candidate:incoming,reason:'Opposite signal confirmation'};
          if(count<2){await persistPendingOppositeSignal();return sendJson(res,200,{ok:true,redisConfigured:true,state:sharedSignalState,reversalPending:true,confirmations:count,requiredConfirmations:2,reason:'Opposite direction needs a second distinct validated candle.'});}
          incoming.dirSince=new Date().toISOString();
          pendingOppositeSignal=null;
          await persistPendingOppositeSignal();
        } else if (sharedSignalState && sharedSignalState.direction === incoming.direction) {
          incoming.dirSince = sharedSignalState.dirSince || sharedSignalState.at;
          if(pendingOppositeSignal){pendingOppositeSignal=null;await persistPendingOppositeSignal();}
        }
        const previous=sharedSignalState;
        const changed=!previous || previous.signalId!==incoming.signalId || ['entry','sl','tp'].some(k=>Number(previous[k])!==Number(incoming[k]));
        if(changed) {
          const eventType=!previous?'SIGNAL_NEW':previous.signalId!==incoming.signalId?'SIGNAL_REPLACED':'LEVELS_UPDATED';
          const changes=previous?['entry','sl','tp'].filter(k=>Number(previous[k])!==Number(incoming[k])).map(k=>({field:k,from:previous[k],to:incoming[k]})):[];
          await appendSignalEvent({type:eventType,signalId:incoming.signalId,direction:incoming.direction,setupType:incoming.setupType,candleTime:incoming.candleTime,entry:incoming.entry,sl:incoming.sl,tp:incoming.tp,changes,reason:eventType==='SIGNAL_NEW'?'First accepted signal':eventType==='SIGNAL_REPLACED'?'New signal identity / structure':'Price levels changed within the same signal identity'});
        }
        sharedSignalState = incoming;
        await persistSharedSignalState();
        return sendJson(res, 200, { ok: true, redisConfigured: true, state: sharedSignalState,reversalPending:false,signalId:incoming.signalId });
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
      if (body.clear || !body.trade) { if(serverTrade) await appendSignalEvent({type:'TRADE_CLEARED',tradeId:serverTrade.id,direction:serverTrade.direction,entry:serverTrade.entry,sl:serverTrade.sl,tp:serverTrade.tp,reason:'Active trade cleared by client'}); serverTrade = null; await persistTrade(); return sendJson(res, 200, { ok: true, trade: null }); }
      const incoming = sanitizeTrade(body.trade);
      if (!incoming) return sendJson(res, 400, { error: 'Invalid trade (direction / entry / SL / TP / lot).' });
      const previousTrade=serverTrade; serverTrade = mergeTrade(incoming);
      if(!previousTrade || previousTrade.id!==serverTrade.id) await appendSignalEvent({type:serverTrade.state==='ACTIVE'?'TRADE_ACTIVE':'TRADE_CREATED',tradeId:serverTrade.id,direction:serverTrade.direction,entry:serverTrade.entry,sl:serverTrade.sl,tp:serverTrade.tp,reason:previousTrade?'A different trade became active':'Trade registered; fill state is not assumed'});
      else if(previousTrade.state!==serverTrade.state) await appendSignalEvent({type:'TRADE_STATE_CHANGED',tradeId:serverTrade.id,from:previousTrade.state,to:serverTrade.state,direction:serverTrade.direction,entry:serverTrade.entry,sl:serverTrade.sl,tp:serverTrade.tp,reason:'Trade monitor reported a state transition'});
      await persistTrade();
      watchActiveTrade(); // evaluate immediately instead of waiting for the next tick
      return sendJson(res, 200, { ok: true, trade: serverTrade });
    } catch (e) { return sendJson(res, 400, { error: e.message }); }
  }

  if (pathname === '/api/watch-level' && req.method === 'POST') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    try {
      const body = await jsonBody(req);
      if (body.clear || !body.watch) { if (serverWatch) { await appendSignalEvent({type:'WATCH_CLEARED',watchId:serverWatch.id,direction:serverWatch.direction,reason:'Watch level cleared'}); serverWatch = null; await persistWatch(); } return sendJson(res, 200, { ok: true, watch: null }); }
      const incoming = sanitizeWatch(body.watch);
      if (!incoming) return sendJson(res, 400, { error: 'Invalid watch level.' });
      if (!serverWatch || serverWatch.id !== incoming.id) { await appendSignalEvent({type:'WATCH_CREATED',watchId:incoming.id,direction:incoming.direction,level:incoming.level,reason:'Watch level registered; not a trade signal'}); serverWatch = incoming; await persistWatch(); watchLevel(); }
      return sendJson(res, 200, { ok: true, watch: serverWatch });
    } catch (e) { return sendJson(res, 400, { error: e.message }); }
  }
  if (pathname === '/api/watch-level' && req.method === 'GET') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    return sendJson(res, 200, { watch: serverWatch });
  }
  if (pathname === '/api/background-scanner-status' && req.method === 'GET') {
    await loadAlertHistory();
    return sendJson(res,200,{...backgroundState,server:serverInfo(),keepAlive:keepAliveState,downtime,recentAlerts:alertHistory.filter(a=>!isWatch(a)).map(a=>({...a,tradeState:(r=>r?(r.state==='CLOSED'?(r.result||'CLOSED'):r.state):null)(forwardRecords.find(r=>r.sig===[a.direction,a.setupFamily,a.tradeHorizon,a.candleTime].join('|')))})).filter(a=>!DEAD_STATES.has(a.tradeState)),hiddenDeadAlerts:alertHistory.filter(a=>!isWatch(a)&&DEAD_STATES.has((forwardRecords.find(r=>r.sig===[a.direction,a.setupFamily,a.tradeHorizon,a.candleTime].join('|'))||{}).state)).length,tradeWatcher:tradeWatchState,hasActiveTrade:Boolean(serverTrade),hasWatch:Boolean(serverWatch),subscriptionsConfigured:Boolean(VAPID_PUBLIC&&VAPID_PRIVATE&&REDIS_URL&&REDIS_TOKEN),pushConfigured:Boolean(VAPID_PUBLIC&&VAPID_PRIVATE),redisConfigured:Boolean(REDIS_URL&&REDIS_TOKEN),scanIntervalMs:SCAN_INTERVAL_MS});
  }

  if (pathname === '/api/oanda-backtest' && req.method === 'GET') {
    if (!originAllowed) return sendJson(res,403,{error:'Origin not allowed'});
    if (rateLimited(req) || candleRateLimited(req)) return sendJson(res,429,{error:'Backtest request rate limit reached.'},{'Retry-After':'30'});
    if (!TOKEN) return sendJson(res,503,{error:'OANDA_TOKEN is not configured in Render Environment.'});
    try {
      const url=new URL(req.url||'/','http://localhost');
      const granularity=url.searchParams.get('granularity')||'M15';
      const count=Math.max(120,Math.min(600,Number(url.searchParams.get('count'))||300));
      if(!CANDLE_GRANULARITIES.includes(granularity)) return sendJson(res,400,{error:'granularity must be M15, M30, H1, or H4.'});
      const history=await loadCandles(granularity,count);
      const spread=Number(url.searchParams.get('spread'));
      const result=runHistoricalBacktest(history.candles,granularity,Number.isFinite(spread)&&spread>=0&&spread<=5?spread:BACKTEST_SPREAD); result.mode='Historical rule-based candle backtest'; result.fullAiReplay=false; result.disclaimer='This is not a full AI Strategy Replay. It does not rerun the image-based AI analysis engine candle-by-candle.'; return sendJson(res,200,result);
    } catch(e) { return sendJson(res,e.status||400,{error:e.message||'Backtest failed.'}); }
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

  // ----- V71 routes -------------------------------------------------------------------
  if (pathname === '/api/forward-test' && req.method === 'GET') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    if (rateLimited(req)) return sendJson(res, 429, { error: 'Rate limit reached.' }, { 'Retry-After': '30' });
    await loadForward();
    const slim = r => ({ id: r.id, kind: r.kind, createdAt: r.createdAt, direction: r.direction, family: r.family, horizon: r.horizon, grade: r.grade, score: r.score, entry: r.entry, sl: r.sl, tp1: r.tp1, tp2: r.tp2,
      rr: r.rr, counterTrend: r.counterTrend, reason: r.reason || null, state: r.state, result: r.result, r: r.r, filledAt: r.filledAt || null, closedAt: r.closedAt || null, expiresAt: new Date(r.expiresAt).toISOString() });
    return sendJson(res, 200, { ok: true, asOf: new Date().toISOString(), persistent: redisReady(), eval: forwardState, guard: guardState, stats: forwardStats(forwardRecords),
      records: forwardRecords.filter(r => !r.stub && !DEAD_STATES.has(r.state)).slice(0, 80).map(slim), hiddenDead: forwardRecords.filter(r => r.stub || DEAD_STATES.has(r.state)).length,
      notes: ['Paper trading of every alert: M5 candles, modelled spread, same-candle SL/TP = SL first.', 'ALERT = you were alerted (Grade A/B, all rules passed). BLOCKED = score reached Grade B but a rule blocked it (reason shown). SHADOW_C = Grade C. REPEAT = same idea on a newer candle (not alerted). GUARDED = suppressed by spread/market guard.',
        redisReady() ? 'Results are stored in Redis.' : 'Redis is NOT configured: results are lost when Render restarts.', 'Fewer than 30 closed trades = LOW sample; do not trust the percentages yet.'] });
  }
  if (pathname === '/api/signals' && req.method === 'GET') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    if (rateLimited(req)) return sendJson(res, 429, { error: 'Rate limit reached.' }, { 'Retry-After': '10' });
    await loadForward(); await loadAlertHistory();
    let q = null; if(TOKEN&&ACCOUNT_ID) { try { q = await getPrice(); } catch (_) {} }
    const now = Date.now(), active = activeAlertRecord(now), alerts = forwardRecords.filter(r => r.kind === 'ALERT');
    const histOf = r => alertHistory.find(a => [a.direction, a.setupFamily, a.tradeHorizon, a.candleTime].join('|') === r.sig) || null;
    const historyCutoff = now - DEAD_KEEP_MS;
    const finished = alerts.filter(r => !r.stub && r.state === 'CLOSED' && Date.parse(r.closedAt || r.createdAt) >= historyCutoff).sort((a, b) => Date.parse(b.closedAt) - Date.parse(a.closedAt)).map(slimFinished);
    const dead = alerts.filter(r => DEAD_STATES.has(r.state) && !r.stub && now - (Date.parse(r.closedAt) || 0) < DEAD_KEEP_MS);
    return sendJson(res, 200, { ok: true, asOf: new Date(now).toISOString(), lock: { enabled: SIGNAL_LOCK, missedProgress: MISSED_PROGRESS, maxEntryProgress: MAX_ENTRY_PROGRESS },
      fill: (f => ({ overall: f.alerts, byFamily: f.byFamily, byKind: f.byKind }))(forwardStats(forwardRecords)),
      price: q ? { bid: Number(q.bid), ask: Number(q.ask) } : null,
      active: active ? buildSignalCard(active, q, histOf(active)) : null,
      held: active ? (backgroundState.heldCandidate || null) : null, next: !active ? (backgroundState.lastWatchCandidate ? slimCandidate(backgroundState.lastWatchCandidate) : null) : null,
      reversalWarning: active ? (backgroundState.reversalWarning || null) : null,
      finished, deadRecent: dead.map(r => ({ id: r.id, createdAt: r.createdAt, closedAt: r.closedAt || null, direction: r.direction, family: r.family, state: r.state, deadReason: r.deadReason || null, entry: r.entry, sl: r.sl, tp1: r.tp1, tp2: r.tp2 })), deadCount24: dead.length,
      stats: groupStats(alerts.filter(r => !r.stub || DEAD_STATES.has(r.state) || r.state === 'CLOSED')),
      engine: { lastScan: backgroundState.lastScan || null, lastError: backgroundState.lastError || null, consecutiveErrors: backgroundState.consecutiveErrors || 0, dataStale: Boolean(backgroundState.dataStale), tradeMode: TRADE_MODE,
        marketRegime: backgroundState.marketRegime || null, keepAlive: keepAliveState.enabled, uptimeSec: Math.round((now - SERVER_STARTED_AT) / 1000), guard: guardState, blockerStats: backgroundState.blockerStats || null, orderFlow: backgroundState.flowDiagnostics || null, marketCondition: backgroundState.marketCondition || null, setupProgress: backgroundState.setupProgress || [], execution: backgroundState.executionSummary || null, detectionDiagnostics: backgroundState.detectionDiagnostics || [], persistent: redisReady() } });
  }
  if (pathname === '/api/signals/cancel' && req.method === 'POST') {
    if (rateLimited(req)) return sendJson(res, 429, { error: 'Rate limit reached.' }, { 'Retry-After': '10' });
    let body; try { body = await jsonBody(req, 2000); } catch (_) { return sendJson(res, 400, { error: 'Invalid JSON' }); }
    const out = await cancelSignalById(String((body && body.id) || ''));
    if (!out.ok) return sendJson(res, out.status, { error: out.error });
    return sendJson(res, 200, { ok: true, signal: slimFinished(out.record), state: out.record.state, result: out.record.result, r: out.record.r });
  }
  if (pathname === '/api/calendar' && req.method === 'GET') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    if (rateLimited(req)) return sendJson(res, 429, { error: 'Rate limit reached.' }, { 'Retry-After': '30' });
    const now = Date.now();
    const events = calendarState.events.filter(e => e.t >= now - 3600000 && e.t <= now + 7 * 86400000).map(({ title, time, forecast, previous }) => ({ title, time, forecast, previous }));
    const ageMs=calendarState.fetchedAt?now-Date.parse(calendarState.fetchedAt):null; const fresh=ageMs!==null&&ageMs<=CALENDAR_STALE_MS&&calendarState.validated===true&&!calendarState.error; return sendJson(res, 200, { ok: true, fetchedAt: calendarState.fetchedAt, ageMinutes:ageMs===null?null:Math.round(ageMs/60000),fresh,stale:!fresh,refreshMinutes:CALENDAR_REFRESH_MS/60000,staleAfterMinutes:CALENDAR_STALE_MS/60000,horizonDays:calendarState.horizonDays||7,partialErrors:calendarState.partialErrors||[],source:calendarState.source,error:calendarState.error,count:events.length,blackoutActive:false,newsWindowActive:newsBlackoutStatus(now)==='BLACKOUT',newsStatus:newsBlackoutStatus(now),scanStatus:newsRiskForScan(now).status,why:fresh?null:calendarWhy(now),events });
  }
  if (pathname === '/api/oanda-replay' && req.method === 'GET') {
    if (!originAllowed) return sendJson(res, 403, { error: 'Origin not allowed' });
    if (rateLimited(req) || candleRateLimited(req)) return sendJson(res, 429, { error: 'Rate limit reached. Please wait before retrying.' }, { 'Retry-After': '30' });
    if (!TOKEN) return sendJson(res, 503, { error: 'OANDA_TOKEN is not configured in Render Environment.' });
    try {
      const u = new URL(req.url || '/', 'http://localhost'), granularity = u.searchParams.get('granularity') || 'M15';
      if (!['M15', 'M30', 'H1'].includes(granularity)) return sendJson(res, 400, { error: 'granularity must be M15, M30, or H1.' });
      const count = Math.max(200, Math.min(600, Number(u.searchParams.get('count')) || 600)), spread = Number(u.searchParams.get('spread'));
      const [main, h1, h4] = await Promise.all([loadCandles(granularity, count), loadCandles('H1', 500), loadCandles('H4', 300)]);
      const result = runFamilyReplay(main.candles, h1.candles, h4.candles, granularity, Number.isFinite(spread) && spread >= 0 && spread <= 5 ? spread : BACKTEST_SPREAD);
      return sendJson(res, 200, { ...result, fetchedAt: new Date().toISOString() });
    } catch (error) {
      return sendJson(res, error.status || 502, { error: error.message || 'Replay failed.' });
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
  const configCheck=environmentValidation(); if(!configCheck.ok) console.warn('Environment configuration warnings:', JSON.stringify(configCheck));
  console.log(`Allowed browser origins: ${ALLOWED_ORIGINS.join(', ') || '(none configured)'}`);
  if (TOKEN && ACCOUNT_ID) { tradeWatchState.enabled = true; Promise.all([loadTradeFromRedis(), loadWatchFromRedis(), loadSharedSignalState()]).then(() => { watchActiveTrade(); setInterval(() => { watchActiveTrade(); watchLevel(); }, TRADE_WATCH_MS).unref(); console.log('V51 trade watcher scheduled every 15 seconds.'); }); }
  refreshNews().catch(e=>console.error('V70 initial news fetch:',e.message)); setInterval(()=>refreshNews(true).catch(e=>console.error('V70 news refresh:',e.message)),NEWS_CACHE_MS).unref(); console.log('V70 Newswire scheduled every 180 seconds.');
  refreshCalendar().catch(()=>{}); setInterval(()=>refreshCalendar().catch(()=>{}),CALENDAR_REFRESH_MS).unref(); console.log(`V71 economic calendar refresh every ${Math.round(CALENDAR_REFRESH_MS/60000)} minutes; stale after ${Math.round(CALENDAR_STALE_MS/60000)} minutes.`);
  if (TOKEN) { setTimeout(()=>evaluateForward(),15000).unref(); setInterval(()=>evaluateForward(),60000).unref(); console.log('V71 forward tester evaluates every 60 seconds.'); }
  startKeepAlive();
  if (TOKEN) { backgroundState.enabled=true; restoreScanState().finally(() => runBackgroundScan()); setInterval(runBackgroundScan, SCAN_INTERVAL_MS).unref(); console.log('V48 background scanner scheduled every 60 seconds.'); }
});
