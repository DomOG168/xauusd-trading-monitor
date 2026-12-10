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
const CANDLE_RATE_LIMIT = 60;
// V57 ICT filters (Render env; defaults follow the ICT lessons)
const MIN_RR = Number(process.env.MIN_RR || 1.5);
const MAX_RISK_PRICE = Number(process.env.MAX_RISK_PRICE || 15);   // $ price distance (= $ at 0.01 lot)
const BACKTEST_SPREAD = Number(process.env.BACKTEST_SPREAD || 0.30); // XAUUSD spread in $ for backtest
const ALLOW_COUNTERTREND = process.env.ALLOW_COUNTERTREND === 'true'; // false = countertrend is WATCH only
const REQUIRE_KILLZONE = process.env.REQUIRE_KILLZONE !== 'false';   // push CONFIRMED only in London/NY killzone
const MIN_DISP_TICKVOL = Number(process.env.MIN_DISP_TICKVOL || 1.2); // displacement tick volume vs 20-candle average (0 = off)
const REQUIRE_SMT = process.env.REQUIRE_SMT === 'true';               // true = reversal needs XAU/XAG SMT divergence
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
async function loadCandles(granularity, count = 100, instrument = 'XAU_USD') {
  if (!CANDLE_INSTRUMENTS.includes(instrument)) throw new Error('Unsupported instrument.');
  if (!CANDLE_GRANULARITIES.includes(granularity)) {
    const err = new Error('Unsupported granularity. Use M15, M30, H1, or H4.');
    err.status = 400;
    throw err;
  }
  const safeCount = Math.max(100, Math.min(2000, Number(count) || 100));
  const endpoint = `${HOST}/v3/instruments/${instrument}/candles?granularity=${granularity}&count=${safeCount}&price=M`;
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
  if(!Number.isFinite(age)||age>18) return false;
  const gap=Math.abs(lastPrice-candidate.entry);
  return gap<=1.25*atr && (candidate.direction==='BUY'?candidate.entry<lastPrice:candidate.entry>lastPrice);
}

// V57: ICT killzone in New York local time (DST-safe): London 02-05, New York 07-10.
function nyKillzone(date=new Date()) {
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'numeric',weekday:'short',hourCycle:'h23'}).formatToParts(date).map(x=>[x.type,x.value]));
  const h=Number(parts.hour)+Number(parts.minute)/60;
  if(parts.weekday==='Sat'||parts.weekday==='Sun') return null;
  if(h>=2&&h<5) return 'LONDON_KILLZONE';
  if(h>=7&&h<10) return 'NEW_YORK_KILLZONE';
  return null;
}
function newsBlackout(now=Date.now()) { return SERVER_NEWS_EVENTS.some(t => now>=t-30*60000 && now<=t+15*60000); }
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
  if(!(MIN_DISP_TICKVOL>0)) return true;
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
    let failedAt=-1, tested=false;
    for(let k=z.index+1;k<a.length;k++){
      const c=a[k];
      if(z.dir==='BUY'){ if(c.low<=z.high) tested=true; if(c.close<z.low){failedAt=k;break;} }
      else { if(c.high>=z.low) tested=true; if(c.close>z.high){failedAt=k;break;} }
    }
    return {...z,tested,failed:failedAt>=0,failedAt};
  });
  const recent=(d)=>evaluated.filter(z=>z.dir===d).slice(-4);
  const bull=recent('BUY'), bear=recent('SELL');
  const bullHeld=bull.filter(z=>z.tested&&!z.failed).length, bullFailed=bull.filter(z=>z.failed).length;
  const bearHeld=bear.filter(z=>z.tested&&!z.failed).length, bearFailed=bear.filter(z=>z.failed).length;
  const failures=evaluated.filter(z=>z.failed).sort((x,y)=>y.failedAt-x.failedAt);
  const last=failures[0]||null;
  const lastFailure=last?{poiDirection:last.dir,barsAgo:a.length-1-last.failedAt,level:Number((last.dir==='BUY'?last.low:last.high).toFixed(3))}:null;
  const bullScore=bullHeld+bearFailed, bearScore=bearHeld+bullFailed;
  const state=bullScore>=bearScore+2?'BULLISH':bearScore>=bullScore+2?'BEARISH':'MIXED';
  return {state,bullHeld,bullFailed,bearHeld,bearFailed,lastFailure};
}
// V58: SMT divergence (XAU vs XAG). BUY: gold sweeps a low but silver does NOT make a lower low at the same time.
function smtDivergence(gold, silver, direction, sweepTime, lookback=20) {
  const s=confirmedCandles(silver); if(!sweepTime||s.length<lookback+2) return null;
  const idx=s.findIndex(c=>c.time===sweepTime); if(idx<lookback) return null;
  const prior=s.slice(idx-lookback,idx), win=s.slice(idx,Math.min(s.length,idx+2)); // same candle +1 for feed timing
  if(direction==='BUY') { const priorLow=Math.min(...prior.map(c=>c.low)); return {divergence:Math.min(...win.map(c=>c.low))>=priorLow,silverLevel:Number(priorLow.toFixed(3))}; }
  const priorHigh=Math.max(...prior.map(c=>c.high)); return {divergence:Math.max(...win.map(c=>c.high))<=priorHigh,silverLevel:Number(priorHigh.toFixed(3))};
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
    const zone={type:'OB',low:c.low,high:c.high,index:i};
    // The impulse itself may originate inside the OB; only subsequent candles count as mitigation.
    const later=[...a.slice(i+1,impulseIndex),...a.slice(impulseIndex+1)];
    const touched=bull?later.some(x=>x.low<=zone.high && x.high>=zone.low):later.some(x=>x.high>=zone.low && x.low<=zone.high);
    const filled=bull?later.some(x=>x.low<=zone.low):later.some(x=>x.high>=zone.high);
    zone.status=filled?'FILLED':touched?'PARTIALLY_MITIGATED':'FRESH';
    if(zone.status==='FRESH') candidates.push(zone);
  }
  candidates.sort((x,y)=>y.index-x.index || (x.type==='FVG'?-1:1));
  return candidates[0]||null;
}
function buildCandidate(a, direction, poi, sl, opposingCandles=[], evidence=[]) {
  if(!poi || poi.status!=='FRESH') return null;
  const n=a.length, last=a[n-1], entry=(poi.low+poi.high)/2;
  const risk=Math.abs(entry-sl);
  if(!(risk>0) || risk>=MAX_RISK_PRICE) return null;
  const pools=[];
  for(const cs0 of [a,...opposingCandles]) {
    const cs=confirmedCandles(cs0); if(cs.length<15) continue;
    const ps=pivotLevels(cs,direction==='BUY'?'high':'low',2,2);
    for(const x of ps) if(direction==='BUY'?x.price>entry&&x.price>last.close:x.price<entry&&x.price<last.close) pools.push(x.price);
  }
  // TP1 = nearest opposing liquidity (internal). TP2 = farthest swing = external range liquidity.
  const target=pools.length?(direction==='BUY'?Math.min(...pools):Math.max(...pools)):null;
  const external=pools.length?(direction==='BUY'?Math.max(...pools):Math.min(...pools)):null;
  if(!Number.isFinite(target)) return null;
  const rr=Math.abs(target-entry)/risk; if(rr<MIN_RR) return null;
  const atr=calcAtr(a,14); if(!Number.isFinite(atr)||atr<=0) return null;
  const entryGap=Math.abs(last.close-entry);
  const correctlyPositioned=direction==='BUY'?entry<last.close:entry>last.close;
  const poiAge=n-1-poi.index;
  // Never chase a stale POI; a valid level must remain fresh and reasonably reachable.
  if(!correctlyPositioned || entryGap>1.25*atr || poiAge>18) return null;
  const low=Number(Math.min(poi.low,poi.high).toFixed(3)), high=Number(Math.max(poi.low,poi.high).toFixed(3));
  return {direction,setupFamily:evidence[0]||'LIQUIDITY_REVERSAL',poiType:poi.type,poiStatus:poi.status,entryLow:low,entryHigh:high,entry:Number(entry.toFixed(3)),sl:Number(sl.toFixed(3)),tp1:Number(target.toFixed(3)),tp2:Number.isFinite(external)&&external!==target?Number(external.toFixed(3)):null,rr2:Number.isFinite(external)&&external!==target?Number((Math.abs(external-entry)/risk).toFixed(2)):null,risk:Number(risk.toFixed(3)),rr:Number(rr.toFixed(2)),atr:Number(atr.toFixed(3)),entryGap:Number(entryGap.toFixed(3)),poiBarsAgo:n-1-poi.index,fvgStatus:poi.type==='FVG'?poi.status:'NOT_APPLICABLE',candleTime:last.time,evidence:[...evidence,`${poi.type} fresh and unmitigated`, 'Structural SL', 'TP1 nearest (internal) liquidity', 'TP2 external range liquidity']};
}
function detectSetup(candles, direction, opposingCandles=[]) {
  const a=confirmedCandles(candles); if(a.length<80) return null;
  const n=a.length;
  // Reversal family: sweep -> displacement -> candle-close MSS -> fresh FVG OR OB.
  let sweep=null, sweepIndex=-1;
  // Search a wider recent window so valid sweeps are not missed merely
  // because they formed just outside the previous 18-candle cutoff.
  for(let i=Math.max(25,n-30);i<n-5;i++) {
    const prior=a.slice(Math.max(0,i-20),i); if(prior.length<12) continue;
    const hi=Math.max(...prior.map(c=>c.high)), lo=Math.min(...prior.map(c=>c.low)), x=a[i];
    if(direction==='BUY'&&x.low<lo&&x.close>lo){sweep={level:lo,extreme:x.low,time:x.time};sweepIndex=i;}
    if(direction==='SELL'&&x.high>hi&&x.close<hi){sweep={level:hi,extreme:x.high,time:x.time};sweepIndex=i;}
  }
  if(!sweep) return null;
  // MSS should break the nearest meaningful internal swing in the
  // opposite direction, not the extreme of the entire 25-bar range.
  // Use confirmed pivots before the sweep; fall back to a short local range.
  const structureBase=a.slice(Math.max(0,sweepIndex-24),sweepIndex);
  const internalPivots=pivotLevels(structureBase,direction==='BUY'?'high':'low',2,2);
  const recentInternal=internalPivots.at(-1);
  const fallbackBase=structureBase.slice(-8);
  if(!fallbackBase.length) return null;
  const structureRef=recentInternal
    ? recentInternal.price
    : direction==='BUY'
      ? Math.max(...fallbackBase.map(c=>c.high))
      : Math.min(...fallbackBase.map(c=>c.low));
  const priorBodies=a.slice(Math.max(0,sweepIndex-30),sweepIndex).map(c=>Math.abs(c.close-c.open));
  const avgBody=priorBodies.reduce((x,y)=>x+y,0)/Math.max(1,priorBodies.length);
  let displacementIndex=-1;
  for(let i=sweepIndex+1;i<n-2;i++) {
    const x=a[i], range=Math.max(1e-8,x.high-x.low), body=Math.abs(x.close-x.open);
    const aligned=direction==='BUY'?x.close>x.open&&x.close>x.low+range*.75:x.close<x.open&&x.close<x.low+range*.25;
    if(aligned&&body>=avgBody*1.35&&body/range>=.55&&tickVolumeOk(a,i)){displacementIndex=i;break;}
  }
  if(displacementIndex<0) return null;
  let mssIndex=-1;
  for(let i=displacementIndex;i<n-2;i++) if(direction==='BUY'?a[i].close>structureRef:a[i].close<structureRef){mssIndex=i;break;}
  if(mssIndex<0) return null;
  const poi=findFreshPoi(a,direction,Math.max(2,displacementIndex),n-1,displacementIndex);
  if(!poi) return null;
  const sl=direction==='BUY'?Math.min(sweep.extreme,...a.slice(sweepIndex,displacementIndex+1).map(c=>c.low))-0.05:Math.max(sweep.extreme,...a.slice(sweepIndex,displacementIndex+1).map(c=>c.high))+0.05;
  const candidate=buildCandidate(a,direction,poi,sl,opposingCandles,['LIQUIDITY_REVERSAL','Liquidity wick sweep','Post-sweep displacement','MSS candle close']);
  if(!candidate) return null;
  candidate.dispTickVolRatio=tickVolumeRatio(a,displacementIndex); candidate.sweepBarsAgo=n-1-sweepIndex; candidate.mssBarsAgo=n-1-mssIndex; candidate.sweepTime=sweep.time; candidate.candleTime=a[mssIndex].time;
  return candidate;
}
function detectContinuationSetup(candles, direction, opposingCandles=[]) {
  const a=confirmedCandles(candles); if(a.length<80 || trendBias(a)!==direction) return null;
  const n=a.length, recentStart=Math.max(30,n-14), avgBody=a.slice(-31,-1).reduce((sum,c)=>sum+Math.abs(c.close-c.open),0)/30;
  let impulse=-1, brokenLevel=null;
  for(let i=recentStart;i<n-2;i++) {
    const before=a.slice(Math.max(0,i-35),i), piv=pivotLevels(before,direction==='BUY'?'high':'low',2,2);
    if(!piv.length) continue;
    const level=direction==='BUY'?Math.max(...piv.map(x=>x.price)):Math.min(...piv.map(x=>x.price));
    const c=a[i], range=Math.max(1e-8,c.high-c.low), body=Math.abs(c.close-c.open);
    const directional=direction==='BUY'?c.close>c.open&&c.close>level:c.close<c.open&&c.close<level;
    if(directional&&body>=avgBody*1.2&&body/range>=.52&&tickVolumeOk(a,i)){impulse=i;brokenLevel=level;}
  }
  if(impulse<0) return null;
  const poi=findFreshPoi(a,direction,Math.max(2,impulse),n-1,impulse); if(!poi) return null;
  const structure=a.slice(Math.max(0,impulse-30),impulse+1);
  const sl=direction==='BUY'?Math.min(...structure.map(c=>c.low))-0.05:Math.max(...structure.map(c=>c.high))+0.05;
  const candidate=buildCandidate(a,direction,poi,sl,opposingCandles,['TREND_CONTINUATION','Trend structure + directional BOS','Displacement close beyond confirmed swing']);
  if(!candidate) return null;
  candidate.dispTickVolRatio=tickVolumeRatio(a,impulse); candidate.bosLevel=Number(brokenLevel.toFixed(3)); candidate.mssBarsAgo=n-1-impulse; candidate.candleTime=a[impulse].time;
  return candidate;
}
function confirmDirection(candles, direction) {
  const a=confirmedCandles(candles); if(a.length<45) return false;
  if(trendBias(a)===direction) return true;
  const n=a.length, start=Math.max(25,n-10), avg=a.slice(-31,-1).reduce((sum,c)=>sum+Math.abs(c.close-c.open),0)/30;
  for(let i=start;i<n-1;i++) {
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
      const c=[detectSetup(prefix,direction),detectContinuationSetup(prefix,direction)].filter(Boolean);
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

async function sendBackgroundPush(candidate) {
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) throw new Error('VAPID keys are not configured');
  const subscriptions=await readSubscriptions(); if(!subscriptions.length) return;
  const payload=JSON.stringify({ title:`XAUUSD ${candidate.direction} WATCH`, body:`${candidate.scanStatus==='WATCH_CONFIRMATION_PENDING'?`PENDING (${candidate.watchReason||'confirmation'}) — `:''}Entry zone ${candidate.entryLow}–${candidate.entryHigh} | SL ${candidate.sl} | TP1 ${candidate.tp1}${candidate.tp2?` | TP2 ${candidate.tp2}`:''}. Candidate only — verify before trading.`, data:{ url: process.env.FRONTEND_URL || 'https://domog168.github.io/xauusd-trading-monitor/' }, tag:`xauusd-${candidate.direction}-${candidate.candleTime}` });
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
    // V58: silver for SMT divergence (optional; scan continues if unavailable)
    const silverTf={};
    await Promise.all(['M15','M30','H1'].map(tf=>loadCandles(tf,250,'XAG_USD').then(r=>{silverTf[tf]=r.candles;}).catch(()=>{})));
    const flowByTf={M15:orderFlowState(m15.candles),M30:orderFlowState(m30.candles),H1:orderFlowState(h1.candles),H4:orderFlowState(h4.candles)};
    const b4=trendBias(h4.candles), b1=trendBias(h1.candles);
    const regime4=classifyMarketRegime(h4.candles), regime1=classifyMarketRegime(h1.candles);
    const regime=(regime4.regime==='TRENDING_UP'&&regime1.regime==='TRENDING_UP')?'TRENDING_UP':
      (regime4.regime==='TRENDING_DOWN'&&regime1.regime==='TRENDING_DOWN')?'TRENDING_DOWN':
      (regime4.regime==='RANGE'&&regime1.regime==='RANGE')?'RANGE':
      (regime4.regime==='INSUFFICIENT_DATA'||regime1.regime==='INSUFFICIENT_DATA')?'INSUFFICIENT_HTF_DATA':'TRANSITION';
    const liquidityMap={M15:detectLiquidityPools(m15.candles),M30:detectLiquidityPools(m30.candles),H1:detectLiquidityPools(h1.candles),H4:detectLiquidityPools(h4.candles)};
    const context=[h1.candles,h4.candles];
    const horizons=[
      {name:'SHORT_TERM',exec:'M15',confirm:'M30',a:m15.candles,b:m30.candles},
      {name:'INTRADAY',exec:'M30',confirm:'H1',a:m30.candles,b:h1.candles},
      {name:'SWING',exec:'H1',confirm:'H4',a:h1.candles,b:h4.candles}
    ];
    const candidates=[];
    const watchCandidates=[];
    for(const h of horizons) {
      for(const direction of ['BUY','SELL']) {
        const primaryCandidates=[detectSetup(h.a,direction,context),detectContinuationSetup(h.a,direction,context)].filter(Boolean);
        if(!primaryCandidates.length) continue;
        const aligned=(direction==='BUY'&&b4==='BUY'&&b1==='BUY')||(direction==='SELL'&&b4==='SELL'&&b1==='SELL');
        const opposingHtf=(direction==='BUY'&&(b4==='SELL'||b1==='SELL'))||(direction==='SELL'&&(b4==='BUY'||b1==='BUY'));
        const mixedHtf=(b4!==b1);
        // Higher TF confirms direction/structure; it no longer has to form a second full entry setup.
        let confirmed=confirmDirection(h.b,direction);
        if(opposingHtf) {
          // Counter-trend must be confirmed by both lower execution frames, even when scanning Intraday/Swing.
          confirmed=confirmDirection(m15.candles,direction)&&confirmDirection(m30.candles,direction);
        }
        const relation=aligned?'WITH_TREND':opposingHtf?'COUNTERTREND':mixedHtf?'MIXED_HTF':'RANGE_OR_TRANSITION';
        for(const primary of primaryCandidates) {
          const recency=Math.max(0,20-(primary.mssBarsAgo??primary.sweepBarsAgo??20));
          const rrPoints=Math.min(20,Math.max(0,Math.round(primary.rr*8)));
          const poiPoints=primary.poiStatus==='FRESH'?20:0;
          const familyPoints=primary.setupFamily==='TREND_CONTINUATION'?15:20;
          // HTF alignment is context only: do not let it bury a better countertrend order-flow candidate.
          const htfPoints=aligned?5:opposingHtf?0:3;
          const orderFlowPoints=(primary.sweepBarsAgo!==undefined?5:0)+(primary.mssBarsAgo!==undefined?5:0);
          // V57 ICT location filter: BUY in Discount, SELL in Premium of the H1 dealing range.
          const range=dealingRange(h1.candles);
          const pdOk=premiumDiscountOk(primary.direction,primary.entry,range);
          let qualityScore=Math.min(100,recency+rrPoints+poiPoints+familyPoints+htfPoints+orderFlowPoints+15);
          const execLiquidity=liquidityMap[h.exec]||{};
          const equalPools=primary.direction==='BUY'?(execLiquidity.equalLows||[]):(execLiquidity.equalHighs||[]);
          const nearestPool=equalPools.sort((x,y)=>Math.abs(x.level-primary.entry)-Math.abs(y.level-primary.entry))[0]||null;
          const poolNear=Boolean(nearestPool&&Math.abs(nearestPool.level-primary.entry)<=primary.atr*1.5);
          const liquidityPoints=poolNear?5:0;
          qualityScore=Math.min(100,qualityScore+liquidityPoints);
          const liquidityEvidence=poolNear?`Nearby equal ${primary.direction==='BUY'?'Lows / SSL':'Highs / BSL'} pool (${nearestPool.level}, ${nearestPool.touches} touches)`:equalPools.length?'Equal liquidity exists but is not close to entry':'No clustered equal-high/low pool detected';
          if(pdOk) qualityScore=Math.min(100,qualityScore+10);
          // V58 order-flow state on the execution TF
          const flow=flowByTf[h.exec];
          const flowAligned=flow&&((primary.direction==='BUY'&&flow.state==='BULLISH')||(primary.direction==='SELL'&&flow.state==='BEARISH'));
          const poiFailedAfterMss=flow?.lastFailure&&flow.lastFailure.poiDirection===primary.direction&&flow.lastFailure.barsAgo<(primary.mssBarsAgo??99);
          if(flowAligned) qualityScore=Math.min(100,qualityScore+5);
          // V58 SMT divergence (reversal setups only)
          const smt=primary.setupFamily==='LIQUIDITY_REVERSAL'?smtDivergence(h.a,silverTf[h.exec],primary.direction,primary.sweepTime):null;
          if(smt?.divergence) qualityScore=Math.min(100,qualityScore+10);
          const killzone=nyKillzone(), blackout=newsBlackout();
          const blockers=[];
          if(opposingHtf&&!ALLOW_COUNTERTREND) blockers.push('Counter-trend vs H4/H1 bias (ICT: trade with HTF draw on liquidity)');
          if(pdOk===false) blockers.push(primary.direction==='BUY'?'BUY entry is in Premium (above EQ)':'SELL entry is in Discount (below EQ)');
          if(REQUIRE_KILLZONE&&!killzone) blockers.push('Outside London/New York killzone');
          if(blackout) blockers.push('High-impact news blackout');
          if(poiFailedAfterMss) blockers.push(`Order flow not respected: a ${primary.direction==='BUY'?'bullish':'bearish'} FVG failed after the MSS (${flow.lastFailure.barsAgo} bars ago)`);
          if(REQUIRE_SMT&&primary.setupFamily==='LIQUIDITY_REVERSAL'&&!smt?.divergence) blockers.push(smt?'No XAU/XAG SMT divergence at the sweep':'SMT unavailable (no XAG data)');
          const record={...primary,dealingRange:range,premiumDiscount:pdOk===null?'UNKNOWN':pdOk?'FAVORABLE':'UNFAVORABLE',orderFlow:flow,smt:smt||null,killzone:killzone||'OUTSIDE',marketRegime:regime,tradeHorizon:h.name,confirmationTimeframe:h.confirm,biasRelation:relation,qualityScore,qualityScoreType:'HEURISTIC_EVIDENCE_RANK_NOT_WIN_RATE',
            liquidityContext:{equalPools:equalPools.slice(0,3),recentSwingHigh:execLiquidity.recentHigh,recentSwingLow:execLiquidity.recentLow},
            evidence:[...primary.evidence,`${h.exec} setup`,`${relation} context`,`RR ${primary.rr.toFixed(2)}`,liquidityEvidence,
            flow?`${h.exec} order flow ${flow.state} (bull FVG held ${flow.bullHeld}/failed ${flow.bullFailed}, bear held ${flow.bearHeld}/failed ${flow.bearFailed})`:'Order flow state unavailable',
            primary.dispTickVolRatio?`Displacement tick volume ${primary.dispTickVolRatio.toFixed(2)}x average`:'Tick volume unavailable',
            ...(smt?[smt.divergence?`SMT divergence: XAG held ${smt.silverLevel} while XAU swept`:'No SMT divergence (XAG also swept)']:[]),
            'Quality score is heuristic, not win probability']};
          if(confirmed&&!blockers.length) candidates.push({...record,scanStatus:'CONFIRMED_WATCH',evidence:[...record.evidence,`${h.confirm} directional confirmation`]});
          else watchCandidates.push({...record,scanStatus:'WATCH_CONFIRMATION_PENDING',watchReason:blockers.length?blockers.join('; '):opposingHtf?'Counter-trend: M15 and M30 confirmation still required':`${h.confirm} directional confirmation pending`,evidence:[...record.evidence,opposingHtf?'M15 + M30 confirmation pending':`${h.confirm} confirmation pending`]});
        }
      }
    }
    candidates.sort((a,b)=>b.qualityScore-a.qualityScore || (b.rr-a.rr));
    const candidate=candidates[0]||null;
    watchCandidates.sort((a,b)=>b.qualityScore-a.qualityScore || (b.rr-a.rr));
    const watchCandidate=watchCandidates[0]||null;
    const alertCandidate=candidate||watchCandidate;
    backgroundState={enabled:true,lastScan:new Date().toISOString(),lastError:null,orderFlow:flowByTf,smtAvailable:Object.keys(silverTf),lastCandidate:candidate,lastWatchCandidate:watchCandidate,marketRegime:regime,regimeDetail:{H1:regime1,H4:regime4},liquidityMap,checkedDirections:['BUY','SELL'],checkedHorizons:['SHORT_TERM','INTRADAY','SWING'],candidateCount:candidates.length,watchCandidateCount:watchCandidates.length};
    if(alertCandidate) {
      const key=`${alertCandidate.scanStatus}:${alertCandidate.direction}:${alertCandidate.tradeHorizon}:${alertCandidate.candleTime}`;
      const persistedKey=await redisCommand(['GET', ALERT_KEY]).catch(()=>null);
      if(key!==lastBackgroundAlertKey && key!==persistedKey) {
        const subs=await readSubscriptions();
        if(subs.length) { await sendBackgroundPush(alertCandidate); await redisCommand(['SET', ALERT_KEY, key]); lastBackgroundAlertKey=key; }
      }
    }
  } catch(e) { backgroundState={...backgroundState,enabled:true,lastScan:new Date().toISOString(),lastError:e.message}; console.error('V56.5 institutional order-flow scan failed:',e.message); }
  finally { backgroundScanBusy=false; }
}

// ===== V51 server-side trade monitor =====================================
// The browser sends the current signal to /api/active-trade. This watcher then
// checks OANDA Bid/Ask every 15 s and pushes ENTRY / SL / TP / 1R alerts even
// when the web app is closed. Logic mirrors updateActiveTradeMonitor() in index.html.
const TRADE_KEY = 'xauusd:v51:active-trade';
const SIGNAL_STATE_KEY = 'xauusd:v55:shared-signal-state';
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
  return { direction, setupType: String(raw.setupType || '').slice(0,40), entry, sl, tp,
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
        sharedSignalState = incoming;
        await persistSharedSignalState();
        return sendJson(res, 200, { ok: true, redisConfigured: true, state: sharedSignalState,reversalPending:false });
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
      return sendJson(res,200,runHistoricalBacktest(history.candles,granularity,Number.isFinite(spread)&&spread>=0&&spread<=5?spread:BACKTEST_SPREAD));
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
