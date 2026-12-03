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
const aiHits = new Map();
setInterval(() => hits.clear(), 60000).unref();
setInterval(() => aiHits.clear(), 600000).unref();
function rateLimited(req) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const count = (hits.get(ip) || 0) + 1;
  hits.set(ip, count);
  return count > RATE_LIMIT;
}
function aiRateLimited(req) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const count = (aiHits.get(ip) || 0) + 1;
  aiHits.set(ip, count);
  return count > 10; // at most 10 chart-analysis requests per IP per 10 minutes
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
  if(!(risk>0) || risk>15) return null;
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



// V52: independent three-provider chart analysis using free-tier-capable vision APIs.
const configuredGeminiModel = String(process.env.GEMINI_MODEL || '').trim();
const geminiModel = (!configuredGeminiModel || configuredGeminiModel === 'gemini-2.5-flash')
  ? 'gemini-3.5-flash-lite'
  : configuredGeminiModel;
const AI_MODELS = {
  gemini: geminiModel,
  groq: process.env.GROQ_MODEL || 'qwen/qwen3.8-27b',
  openrouter: process.env.OPENROUTER_MODEL || 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free'
};
function extractJsonText(value) {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') return JSON.stringify(value);
  throw new Error('Provider returned an empty response');
}
function parseProviderJson(raw) {
  let cleaned = String(raw || '').trim();
  cleaned = cleaned.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try { return JSON.parse(cleaned); } catch (_) {}
  // Recover a complete JSON object even if the model adds a short preamble or trailing text.
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] !== '{') continue;
    let depth = 0, inString = false, escaped = false;
    for (let j = i; j < cleaned.length; j++) {
      const ch = cleaned[j];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) {
        try { return JSON.parse(cleaned.slice(i, j + 1)); } catch (_) { break; }
      }
    }
  }
  throw new Error(`AI response was not valid JSON (preview: ${cleaned.slice(0, 240).replace(/\s+/g, ' ') || 'empty response'})`);
}
function compactPromptForFreeTier(prompt) {
  let p = String(prompt || '');
  // These sections repeat the detailed structural rules below; retain their requirements once.
  p = p.replace(/STRICT COMPACT STRUCTURAL SL PREFERENCE:[\s\S]*?(?=STRUCTURE-LED STOP LOSS & TAKE PROFIT \(HIGHEST PRIORITY\):)/,
    'SWING PROFILE: Prefer selective swing entries at refined M15/M30 FVG/OB after sweep + displacement + MSS, aligned with H1/H4. Use the nearest genuine protected structural invalidation; never force a tight stop. Prefer realistic liquidity TP1 around 1.5R–2.5R and TP2 only with clear room. If no valid structure or target, return NO_SETUP.\n\n');
  p = p.replace(/STRUCTURE-LED STOP LOSS & TAKE PROFIT \(HIGHEST PRIORITY\):[\s\S]*?(?=OUTPUT FORMAT:)/,
    'STRUCTURAL SL/TP (MANDATORY): For BUY, place SL beyond the nearest valid protected M15/M30 swing low, sell-side sweep extreme, or supporting bullish POI invalidation edge; reverse for SELL. Choose the nearest anchor only if a candle close beyond it truly invalidates the setup; otherwise use the next valid anchor or NO_SETUP. Include a volatility/spread-aware buffer and explain anchor, timeframe and buffer. Never use fixed distances or move SL to fit risk. At fixed lot 0.01, estimated gross risk is |Entry-SL|*100; above $15 means reference-only / app NO_SETUP, but still report genuine levels. TP1 is the nearest realistic unswept opposing liquidity before any major opposing H1/H4 POI, placed slightly before the pool. TP2 is optional at the next external pool only if unobstructed. TP1 must achieve at least 1:1.5; otherwise NO_SETUP. Do not invent liquidity or project through opposing HTF barriers.\n\n');
  p = p.replace(/V45 INSTITUTIONAL EVIDENCE POLICY:[\s\S]*?Analyze the provided charts in 4H, 1H, 30m, and 15m\./,
    'EVIDENCE POLICY: Visual analysis is a hypothesis; do not invent prices, sweeps, MSS, displacement, FVG, OB or liquidity. The app independently validates OANDA M15/M30/H1/H4 candles. If screenshots conflict with OANDA evidence, explain the conflict and return NO_SETUP. Prefer NO_SETUP over weak evidence. Analyze 4H, 1H, 30m and 15m; respect visible timeframe labels and state uncertainty.');
  return p;
}
function aiPrompt(prompt, schema) {
  const compactPrompt = compactPromptForFreeTier(prompt);
  return `${compactPrompt}\n\nOUTPUT CONTRACT: Return exactly one JSON object, no markdown fences or prose. Follow this JSON schema and include every required field:\n${JSON.stringify(schema)}\nUse UNKNOWN/NOT_VISIBLE when evidence is unclear. Never invent prices.`;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
function isTransientAiError(status, msg) {
  return [408, 409, 425, 429, 500, 502, 503, 504].includes(status) ||
    /high demand|overloaded|unavailable|temporar|try again|rate limit|quota|timeout|timed out|fetch failed|ECONNRESET|no JSON content|not valid JSON/i.test(String(msg || ''));
}
// Retry a provider call on transient failures (503 / 429 / empty output) with backoff.
async function withRetry(label, fn, { attempts = 3, baseDelay = 2500 } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try { return await fn(i); }
    catch (e) {
      lastErr = e;
      if (i === attempts - 1 || !isTransientAiError(e.status, e.message)) break;
      const wait = Math.min(baseDelay * Math.pow(2, i), 12000) + Math.floor(Math.random() * 800);
      console.warn(`${label} attempt ${i + 1} failed (${e.status || 'n/a'}): ${String(e.message).slice(0, 160)}; retry in ${wait}ms`);
      await sleep(wait);
    }
  }
  throw lastErr;
}
function httpError(prefix, r, j) {
  const e = new Error(j?.error?.message || j?.error?.metadata?.raw || (typeof j?.error === 'string' ? j.error : '') || `${prefix} HTTP ${r.status}`);
  e.status = r.status; return e;
}
function listEnv(name, fallback) {
  return String(process.env[name] ?? fallback).split(',').map(x => x.trim()).filter(Boolean);
}
const GEMINI_FALLBACK_MODELS = listEnv('GEMINI_FALLBACK_MODELS', 'gemini-2.5-flash-lite,gemini-2.5-flash');
const OPENROUTER_FALLBACK_MODELS = listEnv('OPENROUTER_FALLBACK_MODELS', 'google/gemma-3-27b-it:free');

async function callGeminiOnce(model, key, prompt, schema, images) {
  const parts = [{ text: aiPrompt(prompt, schema) }, ...images.map(x => ({ inlineData: { mimeType: x.mimeType, data: x.data } }))];
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method:'POST', headers:{'Content-Type':'application/json','x-goog-api-key':key},
    body:JSON.stringify({contents:[{role:'user',parts}],generationConfig:{temperature:0,maxOutputTokens:8192,responseMimeType:'application/json',responseSchema:schema}}),
    signal:AbortSignal.timeout(45000)
  });
  const j=await r.json().catch(()=>({}));
  if(!r.ok) throw httpError('Gemini', r, j);
  const raw=j.candidates?.[0]?.content?.parts?.map(x=>x.text||'').join('') || '';
  if(!raw) { const e=new Error(`Gemini returned no content (finishReason: ${j.candidates?.[0]?.finishReason || j.promptFeedback?.blockReason || 'unknown'})`); e.status=503; throw e; }
  return {model, analysis:parseProviderJson(raw)};
}
async function callGeminiVision(prompt, schema, images) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is missing in Render Environment');
  const models = [AI_MODELS.gemini, ...GEMINI_FALLBACK_MODELS.filter(m => m !== AI_MODELS.gemini)];
  let lastErr;
  for (const model of models) {
    try { return await withRetry(`Gemini ${model}`, () => callGeminiOnce(model, key, prompt, schema, images), { attempts: 2, baseDelay: 1500 }); }
    catch (e) { lastErr = e; if (!isTransientAiError(e.status, e.message) && !/not found|not supported|404/i.test(e.message)) break; }
  }
  throw lastErr;
}
async function callGroqVision(prompt, schema, images) {
  const key=process.env.GROQ_API_KEY;
  if(!key) throw new Error('GROQ_API_KEY is missing in Render Environment');
  if(images.length>3) throw new Error('Groq vision accepts at most 3 images. The frontend should combine four charts into a single composite first.');
  const content=[{type:'text',text:aiPrompt(prompt,schema)},...images.map(x=>({type:'image_url',image_url:{url:`data:${x.mimeType};base64,${x.data}`}}))];
  return withRetry('Groq', async () => {
    const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({model:AI_MODELS.groq,messages:[{role:'user',content}],temperature:0,max_completion_tokens:8192,response_format:{type:'json_object'},stream:false}),signal:AbortSignal.timeout(40000)});
    const j=await r.json().catch(()=>({}));
    if(!r.ok) throw httpError('Groq', r, j);
    const contentOut=j.choices?.[0]?.message?.content || '';
    const raw=typeof contentOut==='string'?contentOut:Array.isArray(contentOut)?contentOut.map(x=>x.text||'').join(''):'';
    return {model:AI_MODELS.groq,analysis:parseProviderJson(raw)};
  }, { attempts: 2, baseDelay: 2500 });
}
// OpenRouter: reasoning models can burn the whole token budget "thinking" (finish_reason: length) and
// return empty content. Ask for low reasoning effort, give a larger budget, and retry / fall back.
async function callOpenRouterOnce(model, key, prompt, schema, images, attempt) {
  const content=[{type:'text',text:aiPrompt(prompt,schema)+(attempt>0?'\n\nIMPORTANT: Think very briefly and output the final JSON object immediately.':'')},...images.map(x=>({type:'image_url',image_url:{url:`data:${x.mimeType};base64,${x.data}`}}))];
  const body={model,messages:[{role:'user',content}],temperature:0,max_tokens:attempt>0?16000:8000,reasoning:{effort:attempt>0?'minimal':'low'},response_format:{type:'json_object'},stream:false};
  const send=()=>fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json','HTTP-Referer':'https://domog168.github.io/xauusd-trading-monitor/','X-Title':'XAUUSD ICT SMC Monitor'},body:JSON.stringify(body),signal:AbortSignal.timeout(50000)});
  let r=await send(); let j=await r.json().catch(()=>({}));
  if(r.status===400 && /response_format|json_object|reasoning|unsupported/i.test(JSON.stringify(j.error||j))) {
    // Model/provider rejects an optional parameter: retry without them.
    delete body.response_format; delete body.reasoning;
    r=await send(); j=await r.json().catch(()=>({}));
  }
  if(!r.ok) throw httpError('OpenRouter', r, j);
  if(j.error) { const e=new Error(j.error.message||'OpenRouter provider error'); e.status=j.error.code||503; throw e; }
  const message=j.choices?.[0]?.message || {};
  const contentOut=message.content || message.output_text || '';
  let raw=typeof contentOut==='string'?contentOut:Array.isArray(contentOut)?contentOut.map(x=>x.text||'').join(''):'';
  if(!raw && message.reasoning) raw=String(message.reasoning); // last resort: JSON sometimes ends up in the reasoning field
  if(!raw) throw new Error(`OpenRouter returned no JSON content (finish_reason: ${j.choices?.[0]?.finish_reason || 'unknown'}; reasoning: ${String(message.reasoning||'').slice(0,160)})`);
  return {model,analysis:parseProviderJson(raw)};
}
async function callOpenRouterVision(prompt, schema, images) {
  const key=process.env.OPENROUTER_API_KEY;
  if(!key) throw new Error('OPENROUTER_API_KEY is missing in Render Environment');
  const models=[AI_MODELS.openrouter,...OPENROUTER_FALLBACK_MODELS.filter(m=>m!==AI_MODELS.openrouter)];
  let lastErr;
  for (const model of models) {
    try { return await withRetry(`OpenRouter ${model}`, i => callOpenRouterOnce(model, key, prompt, schema, images, i), { attempts: 2, baseDelay: 1500 }); }
    catch (e) { lastErr = e; }
  }
  throw lastErr;
}
function numPrice(v) { const n=Number(String(v??'').replace(/[^0-9.+-]/g,'')); return Number.isFinite(n)?n:null; }
function getVote(a) {
  const t=String(a?.setup_type||'NONE').toUpperCase();
  if(['BUY_LIMIT','SELL_LIMIT','BUY_MARKET','SELL_MARKET'].includes(t)) return t;
  const d=String(a?.direction||'').toUpperCase();
  return a?.has_setup && ['BUY','SELL'].includes(d) ? `${d}_LIMIT` : 'NO_SETUP';
}
function levelsCompatible(a,b) {
  for (const k of ['entry_price','sl_price','tp_price']) {
    const x=numPrice(a?.[k]), y=numPrice(b?.[k]);
    if(x===null || y===null || Math.abs(x-y)>(k==='tp_price'?8:3)) return false;
  }
  return true;
}
function buildThreeAiConsensus(results) {
  const successful=Object.entries(results).filter(([,v])=>v.ok).map(([provider,v])=>({provider,...v}));
  const votes=successful.map(x=>({provider:x.provider,model:x.model,vote:getVote(x.analysis),analysis:x.analysis}));
  const counts={}; for(const x of votes) counts[x.vote]=(counts[x.vote]||0)+1;
  const winning=Object.entries(counts).filter(([,n])=>n>=2).sort((a,b)=>b[1]-a[1])[0];
  let final=null, consensus='NO_SETUP', reason='មិនមាន AI យ៉ាងតិច 2/3 យល់ស្របលើប្រភេទ Signal ដូចគ្នា។';
  if(winning) {
    consensus=winning[0];
    const pair=votes.filter(x=>x.vote===consensus).slice(0,2);
    if(consensus==='NO_SETUP') { final=pair[0].analysis; reason='AI យ៉ាងតិច 2/3 បោះឆ្នោត NO SETUP។'; }
    else if(levelsCompatible(pair[0].analysis,pair[1].analysis)) { final=pair[0].analysis; reason='AI 2/3 យល់ស្របលើ direction/setup type ហើយ Entry/SL/TP មានភាពជិតគ្នា។'; }
    else { consensus='NO_SETUP'; final=pair[0].analysis; reason='AI 2/3 យល់ស្របលើទិសដៅ ប៉ុន្តែ Entry/SL/TP ខុសគ្នាច្រើន ដូច្នេះបដិសេធ Signal។'; }
  } else if(successful.length) { final=successful[0].analysis; }
  if(!final) throw new Error('មិនមាន AI ណាមួយផ្តល់លទ្ធផលត្រឹមត្រូវ។ ពិនិត្យ API keys និង model settings នៅ Render។');
  final={...final};
  if(consensus==='NO_SETUP') { final.has_setup=false; final.direction='NONE'; final.setup_type='NONE'; final.no_setup_reason_km=[final.no_setup_reason_km,reason].filter(Boolean).join(' '); }
  const report=['### លទ្ធផល 3-AI Vote (Gemini + Groq + OpenRouter)',''];
  for (const x of votes) {
    const a=x.analysis||{};
    const rationale=(x.vote==='NO_SETUP'?a.no_setup_reason_km:a.selection_reason_km)||a.no_setup_reason_km||'មិនបានបញ្ជាក់មូលហេតុ';
    report.push(`- **${x.provider.toUpperCase()} (${x.model})**: ${x.vote}`);
    report.push(`  - Entry: ${a.entry_price||'—'} | SL: ${a.sl_price||'—'} | TP1: ${a.tp_price||'—'}`);
    report.push(`  - មូលហេតុ: ${String(rationale).slice(0,500)}`);
    if (a.timeframe_analysis_km) report.push(`  - វិភាគ Timeframes: ${String(a.timeframe_analysis_km).slice(0,1400)}`);
    if (a.setup_assessment_km) report.push(`  - ស្ថានភាព Setup: ${String(a.setup_assessment_km).slice(0,700)}`);
  }
  report.push('',`**Consensus: ${consensus}** — ${reason}`,`**AI ឆ្លើយបាន:** ${successful.length}/3`);
  for(const [name,v] of Object.entries(results)) if(!v.ok) report.push(`- **${name.toUpperCase()}**: ERROR — ${v.error}`);
  final.multi_ai_report_km=report.join('\n');
  return {analysis:final,consensus,reason,votes:votes.map(x=>({provider:x.provider,model:x.model,vote:x.vote})),providerStatus:Object.fromEntries(Object.entries(results).map(([k,v])=>[k,{ok:v.ok,error:v.ok?null:v.error,model:v.model||AI_MODELS[k]}]))};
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
      environment: process.env.OANDA_ENV === 'live' ? 'live' : 'demo',
      aiProvidersConfigured: { gemini: Boolean(process.env.GEMINI_API_KEY), groq: Boolean(process.env.GROQ_API_KEY), openrouter: Boolean(process.env.OPENROUTER_API_KEY) }
    });
  }


  if (pathname === '/api/ai-consensus' && req.method === 'POST') {
    if (!origin || !originAllowed) return sendJson(res,403,{error:'A permitted browser origin is required'});
    if (aiRateLimited(req)) return sendJson(res,429,{error:'AI analysis rate limit reached. Please wait up to 10 minutes.'},{'Retry-After':'600'});
    try {
      const body=await jsonBody(req, 18_000_000);
      const prompt=String(body.prompt||''); const schema=body.schema; const images=Array.isArray(body.images)?body.images:[];
      if(!prompt || !schema || !images.length || images.length>4) return sendJson(res,400,{error:'prompt, schema and 1–4 images are required'});
      for(const img of images) {
        if(!['image/jpeg','image/png','image/webp','image/gif'].includes(img.mimeType) || typeof img.data!=='string' || !img.data.length || img.data.length>7_000_000) return sendJson(res,400,{error:'Invalid or oversized chart image'});
      }
      // Speed: cap each provider, and answer as soon as two providers agree (short grace for the third).
      const capped=(name,p)=>Promise.race([p,new Promise((_,rej)=>setTimeout(()=>rej(new Error(`${name} took longer than 75s`)),75000))]);
      const names=['gemini','groq','openrouter']; const results={};
      const calls={gemini:callGeminiVision,groq:callGroqVision,openrouter:callOpenRouterVision};
      const GRACE_MS=Number(process.env.AI_GRACE_MS||5000);
      await new Promise(resolve=>{
        let pending=names.length, done=false, grace=null;
        const finish=()=>{ if(done) return; done=true; clearTimeout(grace); resolve(); };
        const check=()=>{
          const ok=Object.values(results).filter(v=>v.ok);
          if(ok.length>=2 && !grace) {
            const votes=ok.map(v=>getVote(v.analysis));
            if(votes.some((v,i)=>votes.indexOf(v)!==i)) grace=setTimeout(finish,GRACE_MS);
          }
        };
        names.forEach(name=>{
          capped(name,calls[name](prompt,schema,images))
            .then(v=>{ if(!done) results[name]={ok:true,...v}; }, e=>{ if(!done) results[name]={ok:false,model:AI_MODELS[name],error:String(e?.message||e||'Provider failed')}; })
            .finally(()=>{ pending--; if(pending===0) finish(); else if(!done) check(); });
        });
      });
      for(const name of names) if(!results[name]) results[name]={ok:false,model:AI_MODELS[name],error:'មិនបានរង់ចាំ — AI 2 ផ្សេងទៀតយល់ស្របរួចហើយ (ដើម្បីឱ្យលឿន)'};
      if (!Object.values(results).some(v=>v.ok)) {
        return sendJson(res,502,{ok:false,error:'All AI providers failed. Check Render API keys, free-tier quotas, and model availability.',providerStatus:Object.fromEntries(Object.entries(results).map(([k,v])=>[k,{ok:false,model:v.model,error:v.error}]))});
      }
      const consensus=buildThreeAiConsensus(results);
      return sendJson(res,200,{ok:true,...consensus,generatedAt:new Date().toISOString()});
    } catch(e) { return sendJson(res,e.message==='Request body too large'?413:500,{ok:false,error:e.message||'3-AI analysis failed'}); }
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
  if (pathname === '/api/background-scanner-status' && req.method === 'GET') {
    return sendJson(res,200,{...backgroundState,subscriptionsConfigured:Boolean(VAPID_PUBLIC&&VAPID_PRIVATE&&REDIS_URL&&REDIS_TOKEN),pushConfigured:Boolean(VAPID_PUBLIC&&VAPID_PRIVATE),redisConfigured:Boolean(REDIS_URL&&REDIS_TOKEN),scanIntervalMs:SCAN_INTERVAL_MS});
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
