





      tailwind.config = {
        darkMode: "class",
        theme: {
          extend: {
            fontFamily: {
              sans: ['"Noto Sans Khmer"', "Inter", "sans-serif"],
              mono: ['"JetBrains Mono"', "monospace"],
            },
            colors: {
              void: "#080b10",
              obsidian: "#0f1520",
              slatecard: "#131b29",
              neoncyan: "#00f0ff",
              instred: "#ff3b5c",
              instgreen: "#00e676",
              instamber: "#ffb703",
            },
          },
        },
      };
    

      const STORAGE_KEY = "ict_smc_gemini_api_key";
      const RESULT_CACHE_PREFIX = "ict_smc_result_v14_persistent_signal_";
      const MAX_IMAGES = 4;
      const ACTIVE_TRADE_STORAGE_KEY = "xauusd_active_trade_v2";
      let liveGoldPrice = null;
      let liveGoldBid = null;
      let liveGoldAsk = null;
      let activeTradeMonitorState = "NONE";
      let activeTradeFinalPnl = null;
      let activeTradeAlertFlags = { entry: false, sl: false, tp: false, be: false };
      let currentTVInterval = "15";
      let uploadedImages = [];
      let currentAnalysisMode = "signal"; // 'signal' | 'keylevels'
      let selectedKeyLevelTF = "ALL (1H, 4H, 1D)";
      let lastParsedResult = null;
      let activeAbortController = null;
      let userCancelledAnalysis = false;

      function setAnalysisMode(mode) {
        currentAnalysisMode = mode;
        const btnSignal = document.getElementById("mode_signal");
        const btnKeyLevels = document.getElementById("mode_keylevels");
        const klBox = document.getElementById("keyLevelTfBox");
        const headerTitle = document.getElementById("uploadHeaderTitle");
        const analyzeLabel = document.getElementById("btnAnalyzeLabel");
        const noteInput = document.getElementById("visionUserNote");

        if (mode === "keylevels") {
          btnSignal.className =
            "py-2 px-2.5 rounded-lg text-xs font-bold text-gray-300 hover:text-white transition flex items-center justify-center gap-1.5";
          btnKeyLevels.className =
            "py-2 px-2.5 rounded-lg text-xs font-bold bg-instamber text-void transition flex items-center justify-center gap-1.5";
          klBox.classList.remove("hidden");
          headerTitle.textContent =
            "Upload Charts (first image = Master Chart for all Key Levels)";
          analyzeLabel.textContent = "រក Key Levels & Check Pic";
          if (noteInput) {
            noteInput.placeholder =
              "ឧ. #1=1H Master Chart (ត្រូវមាន Price Scale ច្បាស់), #2=4H, #3=1D — បង្ហាញ Key Levels ទាំងអស់លើ #1";
          }
        } else {
          btnSignal.className =
            "py-2 px-2.5 rounded-lg text-xs font-bold bg-neoncyan text-void transition flex items-center justify-center gap-1.5";
          btnKeyLevels.className =
            "py-2 px-2.5 rounded-lg text-xs font-bold text-gray-300 hover:text-white transition flex items-center justify-center gap-1.5";
          klBox.classList.add("hidden");
          headerTitle.textContent = "Upload Screenshot (15m / 30m / 1H / 4H)";
          analyzeLabel.textContent = "វិភាគ 4-TF & Check Pic";
          if (noteInput) {
            noteInput.placeholder =
              "ឧ. #1=15m, #2=30m, #3=1H, #4=4H — SL ~$11 (0.01 lot)";
          }
        }
      }

      function setKeyLevelTF(tfLabel) {
        selectedKeyLevelTF = tfLabel;
        document.querySelectorAll(".kl-tf-btn").forEach((btn) => {
          btn.className =
            "kl-tf-btn py-1.5 rounded-lg text-[11px] font-mono font-bold bg-white/5 text-gray-300 hover:text-white transition";
        });
        const mapId = {
          "ALL (1H, 4H, 1D)": "kl_tf_ALL",
          "1H": "kl_tf_1H",
          "4H": "kl_tf_4H",
          "1D": "kl_tf_1D",
        };
        const active = document.getElementById(mapId[tfLabel]);
        if (active) {
          active.className =
            "kl-tf-btn py-1.5 rounded-lg text-[11px] font-mono font-bold bg-instamber text-void transition";
        }
      }

      function loadSavedGeminiKey() {
        const input = document.getElementById("geminiKeyInput");
        if (!input) return;
        const saved = localStorage.getItem(STORAGE_KEY) || "";
        if (saved) input.value = saved;
      }

      function saveGeminiKey() {
        const input = document.getElementById("geminiKeyInput");
        if (!input) return;
        const val = input.value.trim();
        if (val) localStorage.setItem(STORAGE_KEY, val);
        else localStorage.removeItem(STORAGE_KEY);
      }

      function clearGeminiKey() {
        const input = document.getElementById("geminiKeyInput");
        if (input) input.value = "";
        localStorage.removeItem(STORAGE_KEY);
        showToast("បានលុប Gemini API Key ចេញពី Browser!");
      }

      function initTradingViewWidget(interval = "15") {
        const container = document.getElementById("tradingview_xauusd");
        if (!container) return;
        container.innerHTML = "";

        if (typeof TradingView !== "undefined" && TradingView.widget) {
          try {
            new TradingView.widget({
              autosize: true,
              symbol: "OANDA:XAUUSD",
              interval: interval,
              timezone: "Asia/Phnom_Penh",
              theme: "dark",
              style: "1",
              locale: "en",
              toolbar_bg: "#080b10",
              enable_publishing: false,
              hide_side_toolbar: false,
              allow_symbol_change: true,
              save_image: true,
              container_id: "tradingview_xauusd",
              backgroundColor: "#080b10",
              gridColor: "rgba(255, 255, 255, 0.05)",
            });
            return;
          } catch (_) {}
        }

        container.innerHTML = `
        <iframe
          title="XAUUSD TradingView Chart"
          src="https://s.tradingview.com/widgetembed/?frameElementId=tv_xauusd_frame&symbol=OANDA%3AXAUUSD&interval=${encodeURIComponent(interval)}&hidesidetoolbar=0&symboledit=1&saveimage=1&toolbarbg=080b10&theme=dark&style=1&timezone=Asia%2FPhnom_Penh&withdateranges=1&showpopupbutton=1&locale=en"
          class="w-full h-full border-0"
          allowtransparency="true"
          scrolling="no"
          allowfullscreen>
        </iframe>
      `;
      }

      function setTVInterval(tf) {
        currentTVInterval = tf;
        document.querySelectorAll(".tv-tf-btn").forEach((btn) => {
          btn.className =
            "tv-tf-btn px-2.5 py-1 rounded-lg text-xs font-mono font-bold text-gray-400 hover:text-white transition";
        });
        const activeBtn = document.getElementById(`tv_tf_${tf}`);
        if (activeBtn) {
          activeBtn.className =
            "tv-tf-btn px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-neoncyan text-void transition";
        }
        initTradingViewWidget(tf);
      }

      function applyGoldPriceUI(priceVal, sourceLabel, isLiveFeed = true, bid = null, ask = null) {
        const tickerEl = document.getElementById("liveTickerPrice");
        const sourceEl = document.getElementById("liveSourceTag");
        const dotEl = document.getElementById("liveStatusDot");
        const parsed = Number(priceVal);
        if (!Number.isFinite(parsed) || parsed <= 100) return false;
        liveGoldPrice = Number(parsed.toFixed(3));
        liveGoldBid = Number.isFinite(Number(bid)) ? Number(bid) : null;
        liveGoldAsk = Number.isFinite(Number(ask)) ? Number(ask) : null;
        if (tickerEl) tickerEl.textContent = liveGoldPrice.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
        if (sourceEl) sourceEl.textContent = sourceLabel;
        if (dotEl) dotEl.className = isLiveFeed ? "w-2.5 h-2.5 rounded-full bg-instgreen animate-ping" : "w-2.5 h-2.5 rounded-full bg-instred";
        updateRiskSettingsUI();
        updateActiveTradeMonitor();
        return true;
      }

      async function fetchWithTimeout(url, timeoutMs = 4500) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try { return await fetch(url, { signal: controller.signal, cache: "no-store" }); }
        finally { clearTimeout(timer); }
      }

      async function fetchLiveGoldPrice(autoSyncOnFirstLoad = false) {
        try {
          // Same-origin backend keeps the OANDA token off the browser/client.
          const apiBase = (window.OANDA_API_BASE || "").replace(/\/$/, "");
          if (!apiBase) throw new Error("OANDA API backend URL is not configured in config.js");
          const res = await fetchWithTimeout(`${apiBase}/api/oanda-price`, 6500);
          if (!res.ok) throw new Error(`OANDA feed HTTP ${res.status}`);
          const data = await res.json();
          const ageMs = data && data.time ? Date.now() - new Date(data.time).getTime() : 0;
          if (data && ((data.status && data.status !== "tradeable") || ageMs > 120000)) {
            const sTag = document.getElementById("liveSourceTag"), sDot = document.getElementById("liveStatusDot");
            if (sTag) sTag.textContent = data.status && data.status !== "tradeable" ? "MARKET CLOSED" : "STALE FEED";
            if (sDot) sDot.className = "w-2.5 h-2.5 rounded-full bg-instamber";
            return;
          }
          if (!data || !applyGoldPriceUI(data.mid, "OANDA LIVE", true, data.bid, data.ask)) throw new Error("Invalid OANDA price payload");
          const timeEl = document.getElementById("livePriceUpdatedAt");
          if (timeEl && data.time) timeEl.textContent = new Date(data.time).toLocaleTimeString("en-GB", { timeZone: "Asia/Phnom_Penh" }) + " ICT";
          if (autoSyncOnFirstLoad) syncLivePriceToEngine(true);
        } catch (err) {
          const sourceEl = document.getElementById("liveSourceTag");
          const dotEl = document.getElementById("liveStatusDot");
          if (sourceEl) sourceEl.textContent = "FEED OFFLINE";
          if (dotEl) dotEl.className = "w-2.5 h-2.5 rounded-full bg-instred";
          const msg = document.getElementById("monitorMessage");
          if (msg && !liveGoldPrice) msg.textContent = "មិនទាន់ភ្ជាប់ OANDA feed ទេ។ សូមដំណើរការ server.js និងកំណត់ OANDA_TOKEN / OANDA_ACCOUNT_ID។";
          console.warn("OANDA price feed unavailable:", err.message);
        }
      }

      function notifyTradeEvent(title, body, key) {
        if (activeTradeAlertFlags[key]) return;
        activeTradeAlertFlags[key] = true;
        showToast(body);
        if ("Notification" in window && Notification.permission === "granted") {
          try { new Notification(title, { body, tag: `xauusd-${key}` }); } catch (_) {}
        }
      }

      async function enableTradeNotifications() {
        if (!("Notification" in window)) { showToast("Browser នេះមិនគាំទ្រ Notification ទេ។"); return; }
        try {
          const permission = await Notification.requestPermission();
          showToast(permission === "granted" ? "បានបើក Trade Notifications!" : "អ្នកមិនទាន់អនុញ្ញាត Notification ទេ។");
        } catch (_) { showToast("មិនអាចបើក Notification បានទេ។"); }
      }

      // ---- Session persistence (IndexedDB) -------------------------------------
      // Keeps signal + chart images + report + active trade monitor across closing /
      // clearing the app. Only an explicit Reset / delete-image wipes it.
      const SESSION_DB = "xauusd_engine_db";
      const SESSION_STORE = "session";
      const SESSION_KEY = "current";
      const SESSION_MAX_AGE = 7 * 86400000;

      function sessionDb() {
        return new Promise((resolve, reject) => {
          if (!window.indexedDB) return reject(new Error("no indexedDB"));
          const req = indexedDB.open(SESSION_DB, 1);
          req.onupgradeneeded = () => req.result.createObjectStore(SESSION_STORE);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
      }
      async function sessionIdb(mode, fn) {
        const db = await sessionDb();
        return new Promise((resolve, reject) => {
          const tx = db.transaction(SESSION_STORE, mode);
          const req = fn(tx.objectStore(SESSION_STORE));
          tx.oncomplete = () => { db.close(); resolve(req ? req.result : undefined); };
          tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
        });
      }
      function clearSavedSession() {
        try { localStorage.removeItem(ACTIVE_TRADE_STORAGE_KEY); } catch (_) {}
        return sessionIdb("readwrite", (st) => st.delete(SESSION_KEY)).catch(() => {});
      }

      // Called from every place that changes the trade/signal state.
      function saveActiveTradeMonitor() {
        if (!lastParsedResult) return;
        try {
          const snapshot = {
            savedAt: Date.now(),
            parsed: lastParsedResult,
            state: activeTradeMonitorState,
            finalPnl: activeTradeFinalPnl,
            alertFlags: activeTradeAlertFlags,
            mode: currentAnalysisMode,
            note: document.getElementById("visionUserNote")?.value || "",
            images: uploadedImages.map((i) => ({
              dataUrl: i.dataUrl, mimeType: i.mimeType, apiBase64: i.apiBase64,
              apiMimeType: i.apiMimeType, fileName: i.fileName,
            })),
          };
          sessionIdb("readwrite", (st) => st.put(snapshot, SESSION_KEY))
            .catch((err) => console.warn("Could not persist session:", err));
        } catch (err) {
          console.warn("Could not persist session:", err);
        }
      }

      async function restoreActiveTradeMonitor() {
        try { localStorage.removeItem(ACTIVE_TRADE_STORAGE_KEY); } catch (_) {}
        let saved = null;
        try { saved = await sessionIdb("readonly", (st) => st.get(SESSION_KEY)); } catch (_) { return; }
        if (!saved || !saved.parsed || !saved.savedAt || Date.now() - saved.savedAt > SESSION_MAX_AGE) {
          if (saved) clearSavedSession();
          return;
        }
        // Don't overwrite anything the user already started doing this session.
        if (lastParsedResult || uploadedImages.length) return;

        uploadedImages = (saved.images || []).filter((i) => i && i.dataUrl).map((i) => ({
          dataUrl: i.dataUrl,
          base64: String(i.dataUrl).split(",")[1],
          mimeType: i.mimeType,
          apiBase64: i.apiBase64,
          apiMimeType: i.apiMimeType,
          fileName: i.fileName,
        }));
        if (saved.mode && saved.mode !== currentAnalysisMode) setAnalysisMode(saved.mode);
        const setVal = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined && v !== null && v !== "") el.value = v; };
        setVal("visionUserNote", saved.note);

        lastParsedResult = saved.parsed;
        const hasSetup = !!saved.parsed.has_setup;
        activeTradeMonitorState = hasSetup && ["WAITING", "ACTIVE", "STOPPED", "TARGET"].includes(saved.state)
          ? saved.state : (hasSetup ? "WAITING" : "NONE");
        activeTradeFinalPnl = Number.isFinite(Number(saved.finalPnl)) ? Number(saved.finalPnl) : null;
        activeTradeAlertFlags = {
          entry: !!saved.alertFlags?.entry, sl: !!saved.alertFlags?.sl,
          tp: !!saved.alertFlags?.tp, be: !!saved.alertFlags?.be,
        };

        renderImagePreviews();
        updateRiskSettingsUI();
        try {
          document.getElementById("visionEmptyState")?.classList.add("hidden");
          renderPicCheckBanner(saved.parsed.pic_check);
          renderSignalSummaryCard(saved.parsed);
          if (uploadedImages[0]?.dataUrl) drawOverlayOnCanvas(uploadedImages[0].dataUrl, saved.parsed);
          const outputEl = document.getElementById("visionOutput");
          const html = marked.parse(buildConsistentMarkdown(saved.parsed));
          if (window.DOMPurify) outputEl.innerHTML = DOMPurify.sanitize(html); else outputEl.textContent = html;
          outputEl.classList.remove("hidden");
        } catch (err) {
          console.warn("Could not re-render restored session:", err);
        }
        updateActiveTradeMonitor();
      }

      function resetActiveTradeMonitorUI() {
        const setText = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
        setText("monitorEntry", "--");
        setText("monitorLot", "--");
        setText("monitorPnl", "$0.00");
        const pnlEl = document.getElementById("monitorPnl");
        if (pnlEl) pnlEl.className = "text-sm font-extrabold text-gray-300";
        const badge = document.getElementById("tradeStateBadge");
        if (badge) {
          badge.textContent = "NO SETUP";
          badge.className = "px-2 py-1 rounded-lg bg-white/10 text-gray-300 text-[10px] font-bold";
        }
        setText("monitorMessage", "រង់ចាំ Signal ថ្មី និង OANDA price feed។");
      }

      function updateActiveTradeMonitor() {
        const parsed = lastParsedResult;
        const price = liveGoldPrice;
        const setText = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
        setText("monitorLivePrice", price ? price.toFixed(2) : "--");
        if (!parsed || !parsed.has_setup) {
          // No signal on screen -> monitor must be empty too.
          activeTradeMonitorState = "NONE";
          resetActiveTradeMonitorUI();
          if (parsed && !parsed.has_setup) setText("tradeStateBadge", "NO SETUP");
          return;
        }
        if (!price) {
          if (activeTradeMonitorState === "NONE") setText("tradeStateBadge", "WAITING FEED");
          return;
        }
        const direction = String(parsed.direction || "").toUpperCase();
        const isBuy = direction.includes("BUY");
        const entry = Number(String(parsed.entry_price ?? "").replace(/,/g, ""));
        const sl = Number(String(parsed.sl_price ?? "").replace(/,/g, ""));
        const tp = Number(String(parsed.tp_price ?? "").replace(/,/g, ""));
        const risk = getRiskSettings();
        const lot = Number(risk.lot);
        const contract = Number(risk.contractSize);
        if (![entry, sl, tp, lot, contract].every(Number.isFinite) || entry <= 0 || lot <= 0 || contract <= 0) return;
        setText("monitorEntry", entry.toFixed(2));
        setText("monitorLot", lot.toFixed(3));
        const badge = document.getElementById("tradeStateBadge");
        const message = document.getElementById("monitorMessage");
        const setBadge = (text, cls) => { if (badge) { badge.textContent = text; badge.className = `px-2 py-1 rounded-lg text-[10px] font-bold ${cls}`; } };
        // A pending BUY limit fills against Ask; a pending SELL limit against Bid.
        // Open positions are marked to the executable close side: Bid for BUY, Ask for SELL.
        const entryTriggerPrice = isBuy ? (liveGoldAsk ?? price) : (liveGoldBid ?? price);
        const closePrice = isBuy ? (liveGoldBid ?? price) : (liveGoldAsk ?? price);
        const touchedEntry = isBuy ? entryTriggerPrice <= entry : entryTriggerPrice >= entry;
        if (activeTradeMonitorState === "NONE") activeTradeMonitorState = "WAITING";
        if (activeTradeMonitorState === "WAITING" && touchedEntry) {
          activeTradeMonitorState = "ACTIVE";
          notifyTradeEvent("XAUUSD ENTRY HIT", `${direction} Entry hit at ${entryTriggerPrice.toFixed(2)}. Trade monitor is ACTIVE.`, "entry");
          saveActiveTradeMonitor();
        }
        if (activeTradeMonitorState === "WAITING") {
          setBadge("WAITING ENTRY", "bg-instamber/15 text-instamber");
          setText("monitorPnl", "--");
          if (message) message.textContent = `${direction} limit setup កំពុងរង់ចាំតម្លៃប៉ះ Entry ${entry.toFixed(2)}។ Current: ${price.toFixed(2)}`;
          return;
        }
        const pnl = (isBuy ? closePrice - entry : entry - closePrice) * lot * contract;
        setText("monitorPnl", `${pnl >= 0 ? "+" : ""}$${pnl.toFixed(2)}`);
        const pnlEl = document.getElementById("monitorPnl");
        if (pnlEl) pnlEl.className = `text-sm font-extrabold ${pnl >= 0 ? "text-instgreen" : "text-instred"}`;
        // SL/TP are evaluated using the same executable close-side quote as P/L.
        if (activeTradeMonitorState === "STOPPED" || activeTradeMonitorState === "TARGET") {
          const finalPnl = activeTradeFinalPnl ?? pnl;
          setText("monitorPnl", `${finalPnl >= 0 ? "+" : ""}$${finalPnl.toFixed(2)}`);
          if (message) message.textContent = `Trade បានបញ្ចប់។ P/L ចុងក្រោយប្រហែល ${finalPnl >= 0 ? "+" : ""}$${finalPnl.toFixed(2)} (Bid/Ask, មិនរាប់ commission/swap)។`;
          return;
        }
        const hitSL = isBuy ? closePrice <= sl : closePrice >= sl;
        const hitTP = isBuy ? closePrice >= tp : closePrice <= tp;
        if (hitSL) {
          activeTradeFinalPnl = pnl;
          activeTradeMonitorState = "STOPPED"; setBadge("STOP LOSS HIT", "bg-instred text-white");
          notifyTradeEvent("XAUUSD STOP LOSS", `SL touched at ${closePrice.toFixed(2)}. Estimated P/L ${pnl.toFixed(2)} USD.`, "sl");
          saveActiveTradeMonitor();
        } else if (hitTP) {
          activeTradeFinalPnl = pnl;
          activeTradeMonitorState = "TARGET"; setBadge("TAKE PROFIT HIT", "bg-instgreen text-void");
          notifyTradeEvent("XAUUSD TAKE PROFIT", `TP touched at ${closePrice.toFixed(2)}. Estimated P/L ${pnl.toFixed(2)} USD.`, "tp");
          saveActiveTradeMonitor();
        } else if (activeTradeMonitorState === "ACTIVE") {
          if ((isBuy ? closePrice - entry : entry - closePrice) >= Math.abs(entry - sl)) {
            notifyTradeEvent("XAUUSD MOVE TO BE", `ដល់ 1R ហើយ៖ ពិចារណារំកិល SL មក Breakeven (${entry.toFixed(2)})។`, "be");
            saveActiveTradeMonitor();
          }
          setBadge("ACTIVE TRADE", "bg-neoncyan/15 text-neoncyan");
          if (message) message.textContent = `Live floating P/L គណនាតាម ${isBuy ? "Bid" : "Ask"} × ${lot} lot × ${contract} oz/lot។ រួមបញ្ចូល Spread តាម Bid/Ask ប៉ុន្តែមិនរាប់ commission ឬ swap។`;
        }
      }

      function syncLivePriceToEngine(silent = false) {
        if (!liveGoldPrice) {
          fetchLiveGoldPrice(false);
          if (!silent) showToast("កំពុងទាញតម្លៃ XAUUSD...");
          return;
        }
        const noteInput = document.getElementById("visionUserNote");
        if (noteInput) {
          const cleaned = noteInput.value
            .replace(/\|\s*Live XAUUSD:\s*[\d.]+/i, "")
            .replace(/Live XAUUSD:\s*[\d.]+/i, "")
            .trim();
          const tag = `Live XAUUSD: ${liveGoldPrice.toFixed(2)}`;
          noteInput.value = cleaned ? `${cleaned} | ${tag}` : tag;
        }
        if (!silent) showToast(`បាន Sync តម្លៃ (${liveGoldPrice.toFixed(2)})!`);
      }

      function updateCambodiaKillzoneClock() {
        const now = new Date();
        let hh = "00",
          mm = "00",
          ss = "00",
          hour = 0;
        try {
          const formatter = new Intl.DateTimeFormat("en-GB", {
            timeZone: "Asia/Phnom_Penh",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false,
          });
          const parts = formatter.formatToParts(now);
          hh = parts.find((p) => p.type === "hour")?.value ?? "00";
          mm = parts.find((p) => p.type === "minute")?.value ?? "00";
          ss = parts.find((p) => p.type === "second")?.value ?? "00";
          hour = parseInt(hh, 10) || 0;
        } catch (_) {}

        const clockEl = document.getElementById("cambodiaClock");
        if (clockEl) clockEl.textContent = `${hh}:${mm}:${ss}`;

        const badgeEl = document.getElementById("killzoneBadge");
        if (!badgeEl) return;

        const londonHour = Number(
          new Intl.DateTimeFormat("en-GB", {
            timeZone: "Europe/London",
            hour: "2-digit",
            hour12: false,
          }).format(new Date()),
        );
        const newYorkHour = Number(
          new Intl.DateTimeFormat("en-GB", {
            timeZone: "America/New_York",
            hour: "2-digit",
            hour12: false,
          }).format(new Date()),
        );

        const nyP = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "2-digit", hour12: false }).formatToParts(new Date());
        const nyDay = nyP.find((p) => p.type === "weekday")?.value;
        const nyH = Number(nyP.find((p) => p.type === "hour")?.value) % 24;
        if (nyDay === "Sat" || (nyDay === "Fri" && nyH >= 17) || (nyDay === "Sun" && nyH < 17)) {
          badgeEl.textContent = "MARKET CLOSED (WEEKEND)";
          badgeEl.className = "px-2 py-1 rounded-lg text-[10px] font-mono font-bold bg-instred/20 text-instred border border-instred/40";
          return;
        }
        if (londonHour >= 7 && londonHour < 10) {
          badgeEl.textContent = "LONDON KILLZONE (LOCAL)";
          badgeEl.className =
            "px-2 py-1 rounded-lg text-[10px] font-mono font-bold bg-neoncyan/20 text-neoncyan border border-neoncyan/40";
        } else if (newYorkHour >= 7 && newYorkHour < 10) {
          badgeEl.textContent = "NY KILLZONE (LOCAL)";
          badgeEl.className =
            "px-2 py-1 rounded-lg text-[10px] font-mono font-bold bg-instgreen/20 text-instgreen border border-instgreen/40";
        } else if (newYorkHour >= 19) {
          badgeEl.textContent = "ASIA RANGE (19:00-00:00 NY)";
          badgeEl.className =
            "px-2 py-1 rounded-lg text-[10px] font-mono font-bold bg-instamber/20 text-instamber border border-instamber/40";
        } else {
          badgeEl.textContent = "SESSION CHECK CHART TIME";
          badgeEl.className =
            "px-2 py-1 rounded-lg text-[10px] font-mono font-bold bg-white/10 text-gray-300 border border-white/10";
        }
      }

      function toggleRulesModal(show) {
        const modal = document.getElementById("rulesModal");
        if (show) modal.classList.remove("hidden");
        else modal.classList.add("hidden");
      }
      document
        .getElementById("btnDisciplineRules")
        .addEventListener("click", () => toggleRulesModal(true));

      function showToast(msg) {
        const box = document.getElementById("toastBox");
        document.getElementById("toastMessage").textContent = msg;
        box.classList.remove("translate-y-20", "opacity-0");
        setTimeout(
          () => box.classList.add("translate-y-20", "opacity-0"),
          2600,
        );
      }

      const chartFileInput = document.getElementById("chartFileInput");
      const imagePreviewGrid = document.getElementById("imagePreviewGrid");

      async function compressImageForFastApi(dataUrl, mimeType) {
        return new Promise((resolve) => {
          const img = new Image();
          img.onload = () => {
            const maxSide = 1400;
            let { width, height } = img;
            if (width > maxSide || height > maxSide) {
              if (width >= height) {
                height = Math.round((height * maxSide) / width);
                width = maxSide;
              } else {
                width = Math.round((width * maxSide) / height);
                height = maxSide;
              }
            }
            const canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, width, height);
            const compressedUrl = canvas.toDataURL("image/jpeg", 0.86);
            resolve({
              apiBase64: compressedUrl.split(",")[1],
              apiMimeType: "image/jpeg",
            });
          };
          img.onerror = () =>
            resolve({
              apiBase64: dataUrl.split(",")[1],
              apiMimeType: mimeType || "image/png",
            });
          img.src = dataUrl;
        });
      }

      async function handleFiles(files) {
        const imgFiles = Array.from(files).filter((f) =>
          f.type.startsWith("image/"),
        );
        if (imgFiles.length === 0) return;

        for (const file of imgFiles) {
          if (uploadedImages.length >= MAX_IMAGES) uploadedImages.shift();
          try {
            const dataUrl = await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = (ev) => resolve(ev.target.result);
              reader.onerror = () => reject(new Error("មិនអាចអានរូបភាពបាន"));
              reader.readAsDataURL(file);
            });
            const compressed = await compressImageForFastApi(
              dataUrl,
              file.type,
            );
            uploadedImages.push({
              dataUrl,
              base64: dataUrl.split(",")[1],
              mimeType: file.type,
              apiBase64: compressed.apiBase64,
              apiMimeType: compressed.apiMimeType,
              fileName: file.name,
            });
            if (uploadedImages.length > MAX_IMAGES) {
              uploadedImages = uploadedImages.slice(-MAX_IMAGES);
            }
            renderImagePreviews();
          } catch (err) {
            showToast(err.message || "មានបញ្ហាក្នុងការអានរូបភាព");
          }
        }
      }

      chartFileInput.addEventListener("change", (e) =>
        handleFiles(e.target.files),
      );
      window.addEventListener("paste", (e) => {
        if (e.clipboardData && e.clipboardData.files.length > 0) {
          const pastedImgs = Array.from(e.clipboardData.files).filter((f) =>
            f.type.startsWith("image/"),
          );
          if (pastedImgs.length > 0) {
            handleFiles(pastedImgs);
            const actualCount = Math.min(
              MAX_IMAGES,
              uploadedImages.length + pastedImgs.length,
            );
            showToast(`បានបន្ថែមរូបភាព Chart (${actualCount}/${MAX_IMAGES})!`);
          }
        }
      });

      function renderImagePreviews() {
        if (uploadedImages.length === 0) {
          imagePreviewGrid.classList.add("hidden");
          imagePreviewGrid.innerHTML = "";
          return;
        }
        imagePreviewGrid.classList.remove("hidden");
        imagePreviewGrid.innerHTML = uploadedImages
          .map(
            (img, i) => `
        <div class="relative rounded-xl overflow-hidden border border-white/15 aspect-video bg-black group">
          <img src="${img.dataUrl}" class="w-full h-full object-cover" alt="Chart ${i + 1}" />
          <span class="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/85 text-[10px] font-mono text-neoncyan">#${i + 1}</span>
          <button type="button" onclick="deleteSingleImage(${i})" title="លុបរូបភាពនេះ" aria-label="Delete image ${i + 1}" class="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/85 hover:bg-instred text-white text-xs font-bold flex items-center justify-center border border-white/20 transition">&times;</button>
        </div>
      `,
          )
          .join("");
      }

      function resetOverlayAndOutput() {
        // Clearing/replacing chart pictures must NOT erase an already generated
        // signal or reset a trade that has entered. Keep the trade snapshot.
        saveActiveTradeMonitor();
        updateActiveTradeMonitor();
        const canvas = document.getElementById("signalCanvas");
        if (canvas) {
          const ctx = canvas.getContext("2d");
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
        document.getElementById("markedCanvasWrap").classList.add("hidden");
        document.getElementById("btnDownloadMarked").classList.add("hidden");
        document.getElementById("picCheckBanner").classList.add("hidden");
        document.getElementById("picCheckBanner").innerHTML = "";
        document.getElementById("signalSummaryCard").classList.add("hidden");
        document.getElementById("signalSummaryCard").innerHTML = "";
        document.getElementById("visionOutput").classList.add("hidden");
        document.getElementById("visionOutput").innerHTML = "";
        document.getElementById("visionEmptyState").classList.remove("hidden");
        updateRiskSettingsUI();
      }

      function deleteSingleImage(index) {
        if (index < 0 || index >= uploadedImages.length) return;
        uploadedImages.splice(index, 1);
        chartFileInput.value = "";
        renderImagePreviews();
        resetOverlayAndOutput();
        saveActiveTradeMonitor();
        showToast("បានលុបរូបភាពរួចរាល់! Signal/Trade ចាស់នៅតែរក្សាទុក។");
      }

      function resetPictureState() {
        cancelActiveAnalysis(true);
        uploadedImages = [];
        chartFileInput.value = "";
        renderImagePreviews();
        resetOverlayAndOutput();
        saveActiveTradeMonitor();
        showToast("បាន Reset រូបភាព ប៉ុន្តែ Signal/Active Trade នៅតែរក្សាទុក!");
      }

      function cancelActiveAnalysis(silent = false) {
        userCancelledAnalysis = true;
        if (activeAbortController) {
          try {
            activeAbortController.abort();
          } catch (_) {}
          activeAbortController = null;
        }
        document.getElementById("visionLoading")?.classList.add("hidden");
        const btn = document.getElementById("btnAnalyzeVision");
        if (btn) {
          btn.disabled = false;
          btn.classList.remove("opacity-60");
        }
        if (!silent) showToast("បានបោះបង់ការរង់ចាំ!");
      }

      function getRiskSettings() {
        // XAUUSD lot is intentionally fixed; users cannot change it in the UI.
        return { lot: 0.01, maxUsd: null, contractSize: 100, maxAllowedSlMove: null };
      }

      function updateRiskSettingsUI() {
        const fields = {
          executionStatus: "WAITING FOR ANALYSIS", executionDirection: "—",
          executionRR: "—", executionEntry: "—", executionSL: "—", executionTP: "—",
          executionRisk: "Waiting for valid setup", executionDistance: "—"
        };
        Object.entries(fields).forEach(([id, value]) => {
          const el = document.getElementById(id);
          if (el) el.textContent = value;
        });
        const spreadEl = document.getElementById("executionSpread");
        if (spreadEl) {
          spreadEl.textContent = Number.isFinite(liveGoldBid) && Number.isFinite(liveGoldAsk)
            ? `$${(liveGoldAsk - liveGoldBid).toFixed(2)}` : "Waiting for OANDA";
        }
        const parsed = lastParsedResult;
        if (!parsed || !parsed.has_setup || currentAnalysisMode === "keylevels") return;
        const entry = Number(String(parsed.entry_price ?? "").replace(/,/g, ""));
        const sl = Number(String(parsed.sl_price ?? "").replace(/,/g, ""));
        const tp = Number(String(parsed.tp_price ?? "").replace(/,/g, ""));
        const valid = [entry, sl, tp].every(Number.isFinite) && entry > 0 && sl > 0 && tp > 0 && entry !== sl;
        if (!valid) {
          const status = document.getElementById("executionStatus");
          if (status) status.textContent = "CHECK LEVELS";
          return;
        }
        const distance = Math.abs(entry - sl);
        const reward = Math.abs(tp - entry);
        const rr = reward / distance;
        const cashRisk = distance * 0.01 * 100;
        const isBuy = String(parsed.direction || "").toUpperCase().includes("BUY");
        const set = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
        set("executionStatus", rr >= 1.2 ? "SETUP VALIDATION PASSED" : "CHECK R:R");
        set("executionDirection", parsed.direction || "—");
        set("executionRR", `1:${rr.toFixed(2)}`);
        set("executionEntry", entry.toFixed(2));
        set("executionSL", sl.toFixed(2));
        set("executionTP", tp.toFixed(2));
        set("executionRisk", `≈ $${cashRisk.toFixed(2)} (gross)`);
        set("executionDistance", `$${distance.toFixed(2)}`);
        const status = document.getElementById("executionStatus");
        if (status) status.className = `text-[10px] font-mono font-bold ${rr >= 1.2 ? "text-instgreen" : "text-instamber"}`;
        const spread = document.getElementById("executionSpread");
        if (spread && Number.isFinite(liveGoldBid) && Number.isFinite(liveGoldAsk)) spread.textContent = `$${(liveGoldAsk-liveGoldBid).toFixed(2)}`;
      }

      function computeAnalysisCacheKey(userNote) {
        const normalizedNote = (userNote || "")
          .replace(/\|\s*Live XAUUSD:\s*[\d.]+/i, "")
          .replace(/Live XAUUSD:\s*[\d.]+/i, "")
          .trim()
          .toLowerCase();
        const imgSignatures = uploadedImages
          .slice(0, MAX_IMAGES)
          .map(
            (img) =>
              `${img.mimeType}:${img.base64.length}:${img.base64.slice(0, 48)}:${img.base64.slice(-48)}`,
          )
          .join("||");
        return `${RESULT_CACHE_PREFIX}${currentAnalysisMode}|${selectedKeyLevelTF}|${normalizedNote}|${imgSignatures}`;
      }

      function sameSignalIdentity(a, b) {
        if (!a || !b || !a.has_setup || !b.has_setup) return false;
        const norm = (v) => String(v ?? "").replace(/,/g, "").trim().toUpperCase();
        return norm(a.direction) === norm(b.direction) &&
          norm(a.entry_price) === norm(b.entry_price) &&
          norm(a.sl_price) === norm(b.sl_price) &&
          norm(a.tp_price) === norm(b.tp_price);
      }

      async function getPersistentAnalysisCache(cacheKey) {
        try {
          const saved = await sessionIdb("readonly", (st) => st.get(cacheKey));
          return saved && saved.parsed ? saved.parsed : null;
        } catch (_) { return null; }
      }

      function putPersistentAnalysisCache(cacheKey, parsed) {
        try {
          sessionIdb("readwrite", (st) => st.put({
            savedAt: Date.now(), parsed
          }, cacheKey)).catch((err) => console.warn("Could not save analysis cache:", err));
        } catch (_) {}
      }

      function validateSetupBeforeDisplay(parsed) {
        if (!parsed) return parsed;
        if (currentAnalysisMode === "keylevels") {
          const pic = parsed.pic_check;
          const picCheckPassed =
            !!pic &&
            pic.is_valid_chart === true &&
            pic.has_mismatch === false &&
            Array.isArray(pic.detected_timeframes);
          if (!picCheckPassed) {
            parsed.key_levels = [];
            parsed.key_levels_blocked = true;
            parsed.khmer_summary_markdown =
              "### មិនអាចបង្ហាញ Key Levels បាន\nPic Check មិនបានបញ្ជាក់ថា Chart ត្រឹមត្រូវទាំងអស់ទេ ឬរកឃើញភាពមិនត្រូវគ្នា។ សូមពិនិត្យ Symbol, Timeframe និង Price Scale រួច Upload ម្តងទៀត។\n\n" +
              (parsed.khmer_summary_markdown || "");
          }
          return parsed;
        }

        const fail = (reasonKm) => {
          parsed.has_setup = false;
          parsed.direction = "NONE";
          parsed.setup_quality = "NONE";
          parsed.no_setup_reason_km = reasonKm;
          parsed.entry_y_ratio = 0.5;
          parsed.sl_y_ratio = 0.5;
          parsed.tp_y_ratio = 0.5;
          return parsed;
        };

        if (
          parsed.pic_check?.is_valid_chart === false ||
          parsed.pic_check?.has_mismatch
        ) {
          return fail(
            "Pic Check រកឃើញ Chart មិនត្រឹមត្រូវ ឬតម្លៃ/Timeframe មិនត្រូវគ្នា។ សូម Upload Chart ថ្មី ហើយវិភាគម្ដងទៀត។",
          );
        }
        if (
          !parsed.has_setup ||
          !parsed.direction ||
          parsed.direction === "NONE"
        ) {
          if (!parsed.no_setup_reason_km) {
            parsed.no_setup_reason_km =
              "មិនទាន់មាន liquidity sweep, displacement/MSS ឬ POI confluence គ្រប់គ្រាន់តាម ICT + SMC នៅលើ 4-TF នេះទេ។";
          }
          return parsed;
        }

        const tfs = (parsed.pic_check?.detected_timeframes || []).map((x) => String(x));
        const hasTf = (re) => tfs.some((x) => re.test(x));
        const missingTf = [];
        if (!hasTf(/(^|[^\d])(4\s*h|h\s*4|240)(?!\d)/i)) missingTf.push("4H");
        if (!hasTf(/(^|[^\d])(1\s*h|h\s*1|60)(?!\d)/i)) missingTf.push("1H");
        if (!hasTf(/(^|[^\d])(30\s*m?|m\s*30)(?!\d)/i)) missingTf.push("30m");
        if (!hasTf(/(^|[^\d])(15\s*m?|m\s*15)(?!\d)/i)) missingTf.push("15m");
        if (missingTf.length) {
          return fail(`Pic Check រកមិនឃើញ Timeframe៖ ${missingTf.join(", ")} ។ សូម Upload ទាំង 4 TF (4H/1H/30m/15m) ហើយវិភាគម្ដងទៀត។`);
        }
        const detSym = String(parsed.pic_check?.detected_symbol || "");
        if (detSym && !/XAU|GOLD/i.test(detSym)) {
          return fail(`Chart មិនមែន XAUUSD (${detSym}) ដូច្នេះមិនអាចបង្ហាញ Signal បានទេ (NO SETUP)។`);
        }
        const okStatus = (v) => {
          const u = String(v || "").toUpperCase();
          if (/NOT[_ ]?(CONFIRMED|VISIBLE|APPLICABLE)/.test(u)) return false;
          return /\bCONFIRMED\b/.test(u);
        };
        if (!okStatus(parsed.ict_validation?.liquidity_sweep) || !okStatus(parsed.ict_validation?.structure)) {
          return fail("Liquidity Sweep ឬ Structure (BOS/MSS) មិនទាន់ត្រូវបាន CONFIRMED លើ Chart ទេ (NO SETUP)។");
        }
        const entry = Number(
          String(parsed.entry_price ?? "").replace(/,/g, ""),
        );
        const sl = Number(String(parsed.sl_price ?? "").replace(/,/g, ""));
        const tp = Number(String(parsed.tp_price ?? "").replace(/,/g, ""));
        if (
          ![entry, sl, tp].every(Number.isFinite) ||
          entry <= 0 ||
          sl <= 0 ||
          tp <= 0
        ) {
          return fail(
            "តម្លៃ Entry / SL / TP មិនច្បាស់លើ Chart ដូច្នេះមិនអាចបង្ហាញ Signal បានទេ (NO SETUP)។",
          );
        }

        const isBuy = String(parsed.direction).toUpperCase().includes("BUY");
        const validOrder = isBuy
          ? sl < entry && tp > entry
          : sl > entry && tp < entry;
        if (!validOrder) {
          return fail(
            "លំដាប់តម្លៃ Entry, SL និង TP ផ្ទុយពីទិសដៅ Setup ដូច្នេះត្រូវចាត់ទុកជា NO SETUP។",
          );
        }

        const riskDistance = Math.abs(entry - sl);
        const rewardDistance = Math.abs(tp - entry);
        const rr = riskDistance > 0 ? rewardDistance / riskDistance : NaN;
        if (!Number.isFinite(rr) || riskDistance <= 0) {
          return fail(
            "គម្លាត Entry និង SL មិនត្រឹមត្រូវតាមរចនាសម្ព័ន្ធ Chart (NO SETUP)។",
          );
        }
        if (rr < 1.2) {
          return fail(
            `R:R ទាបពេក (1:${rr.toFixed(2)}) — តម្រូវឱ្យមាន R:R យ៉ាងហោចណាស់ 1:1.2 ឡើងទៅ (NO SETUP)។`,
          );
        }

        if (liveGoldPrice && isBuy && entry >= liveGoldPrice) {
          return fail(
            "BUY LIMIT ត្រូវនៅក្រោមតម្លៃបច្ចុប្បន្ន ដើម្បីរង់ចាំ pullback ពិតប្រាកដ (NO SETUP)។",
          );
        }
        if (liveGoldPrice && !isBuy && entry <= liveGoldPrice) {
          return fail(
            "SELL LIMIT ត្រូវនៅលើសតម្លៃបច្ចុប្បន្ន ដើម្បីរង់ចាំ pullback ពិតប្រាកដ (NO SETUP)។",
          );
        }

        const warn = [];
        if (riskDistance < entry * 0.0003) {
          return fail(`SL ជិត Entry ពេក (${riskDistance.toFixed(2)} ពិន្ទុ) ងាយរងការ Stop Hunt (NO SETUP)។`);
        }
        if (riskDistance > entry * 0.015) {
          warn.push(`SL ឆ្ងាយ (${riskDistance.toFixed(2)} ពិន្ទុ ≈ ${((riskDistance / entry) * 100).toFixed(2)}% នៃតម្លៃ) ពិនិត្យថាជា Invalidation ពិតឬទេ។`);
        }
        const tp2 = Number(String(parsed.tp2_price ?? "").replace(/,/g, ""));
        const tp2Ok = Number.isFinite(tp2) && tp2 > 0 && (isBuy ? tp2 > tp : tp2 < tp);
        const rr2 = tp2Ok ? Math.abs(tp2 - entry) / riskDistance : null;
        if (!tp2Ok) parsed.tp2_price = "";
        const ey = Number(parsed.entry_y_ratio), sy = Number(parsed.sl_y_ratio), ty = Number(parsed.tp_y_ratio);
        if ([ey, sy, ty].every(Number.isFinite)) {
          const okOrder = isBuy ? sy > ey && ey > ty : sy < ey && ey < ty;
          if (!okOrder) {
            warn.push("ទីតាំង Entry/SL/TP លើ Overlay មិនត្រូវលំដាប់តម្លៃ — Overlay អាចគូរខុស សូមពិនិត្យដោយភ្នែក។");
          } else {
            const pr = rewardDistance / riskDistance;
            const yr = Math.abs(ey - ty) / Math.max(1e-6, Math.abs(sy - ey));
            if (Math.abs(yr - pr) / pr > 0.35) {
              warn.push(`Overlay ប្រហែលមិនត្រូវមាត្រដ្ឋានតម្លៃ (R:R តាមតម្លៃ 1:${pr.toFixed(2)} តែតាមរូប 1:${yr.toFixed(2)}) — ពិនិត្យ Price Scale។`);
            }
          }
        }
        {
          const t2y = Number(parsed.tp2_y_ratio);
          const okT2 = tp2Ok && Number.isFinite(ty) && t2y >= 0.08 && t2y <= 0.92 && (isBuy ? t2y < ty : t2y > ty);
          if (!okT2) parsed.tp2_y_ratio = 0;
        }
        parsed.sltp_markdown =
          `\n\n### 🎯 SL / TP ជាក់លាក់\n* **Entry:** ${entry.toFixed(2)}\n* **SL:** ${sl.toFixed(2)} (${riskDistance.toFixed(2)} ពិន្ទុ)${parsed.sl_buffer ? ` • Buffer ${parsed.sl_buffer}` : ""}\n  * មូលហេតុ៖ ${parsed.sl_reason || "—"}\n* **TP1:** ${tp.toFixed(2)} (${rewardDistance.toFixed(2)} ពិន្ទុ • R:R 1:${rr.toFixed(2)})\n  * មូលហេតុ៖ ${parsed.tp_reason || "—"}\n` +
          (tp2Ok ? `* **TP2:** ${tp2.toFixed(2)} (R:R 1:${rr2.toFixed(2)})\n` : "") +
          (warn.length ? `\n**⚠️ ការត្រួតពិនិត្យ SL/TP**\n${warn.map((w) => "* " + w).join("\n")}\n` : "");
        const risk = getRiskSettings();
        const estimatedGrossRisk = riskDistance * risk.lot * risk.contractSize;
        // Fixed lot 0.01: report estimated gross cash loss only; never alter structural SL/TP.
        parsed.risk_distance_price = Number(riskDistance.toFixed(2));
        parsed.reward_distance_price = Number(rewardDistance.toFixed(2));
        parsed.risk_reward_ratio = Number(rr.toFixed(2));
        parsed.fixed_lot = 0.01;
        parsed.estimated_gross_risk_usd = Number(estimatedGrossRisk.toFixed(2));
        return parsed;
      }

      function parseJsonSafely(rawText) {
        const cleaned = (rawText || "")
          .replace(/^```json\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim();

        const firstBrace = cleaned.indexOf("{");
        const candidate =
          firstBrace !== -1 ? cleaned.slice(firstBrace) : cleaned;

        try {
          return JSON.parse(candidate);
        } catch (_) {}

        let repaired = candidate;
        let inString = false;
        let escaped = false;
        for (let i = 0; i < repaired.length; i++) {
          const ch = repaired[i];
          if (escaped) {
            escaped = false;
            continue;
          }
          if (ch === "\\") {
            escaped = true;
            continue;
          }
          if (ch === '"') {
            inString = !inString;
          }
        }
        if (inString) {
          repaired += '"';
        }

        const stack = [];
        inString = false;
        escaped = false;
        for (let i = 0; i < repaired.length; i++) {
          const ch = repaired[i];
          if (escaped) {
            escaped = false;
            continue;
          }
          if (ch === "\\") {
            escaped = true;
            continue;
          }
          if (ch === '"') {
            inString = !inString;
            continue;
          }
          if (!inString) {
            if (ch === "{") stack.push("}");
            else if (ch === "[") stack.push("]");
            else if ((ch === "}" || ch === "]") && stack.length > 0) {
              stack.pop();
            }
          }
        }

        while (stack.length > 0) {
          repaired += stack.pop();
        }

        try {
          return JSON.parse(repaired);
        } catch (_) {
          const mdMatch = candidate.match(
            /"khmer_summary_markdown"\s*:\s*"([\s\S]*)/,
          );
          if (mdMatch && mdMatch[1]) {
            const extractedMd = mdMatch[1]
              .replace(/"\s*,?\s*"[^"]*"\s*:[\s\S]*$/, "")
              .replace(/"\s*\}\s*$/, "")
              .replace(/\\n/g, "\n")
              .replace(/\\"/g, '"');
            return {
              pic_check: {
                is_valid_chart: false,
                has_mismatch: true,
                detected_timeframes: [],
                message_km:
                  "មិនអាចផ្ទៀងផ្ទាត់ Pic Check បាន ព្រោះទម្រង់ JSON របស់ AI មិនពេញលេញ។",
              },
              htf_bias: "PULLBACK",
              mtf_alignment: "PULLBACK ZONE",
              has_setup: false,
              direction: "NONE",
              setup_quality: "NONE",
              no_setup_reason_km: "សូមពិនិត្យលម្អិតក្នុងសេចក្តីវិភាគខាងក្រោម។",
              khmer_summary_markdown: extractedMd,
            };
          }
          throw new Error("មិនអាចអានទិន្នន័យ JSON ពី AI បានត្រឹមត្រូវ។");
        }
      }

      function renderPicCheckBanner(picCheck) {
        const banner = document.getElementById("picCheckBanner");
        if (!banner || !picCheck) return;

        const isValid = picCheck.is_valid_chart !== false;
        const hasMismatch = Boolean(picCheck.has_mismatch);
        const messageKm =
          picCheck.message_km ||
          (isValid && !hasMismatch
            ? "រូបភាពត្រឹមត្រូវតាមលក្ខខណ្ឌ Chart XAUUSD និង Timeframe។"
            : "រកឃើញភាពខុសគ្នានៅលើរូបភាព Chart សូមពិនិត្យមើលខាងក្រោម!");
        const detectedList = Array.isArray(picCheck.detected_timeframes)
          ? picCheck.detected_timeframes.join(" | ")
          : "";

        banner.classList.remove("hidden");

        if (!isValid || hasMismatch) {
          banner.className =
            "rounded-xl p-3.5 text-xs bg-instamber/15 border border-instamber/50 text-amber-200 space-y-1.5";
          banner.innerHTML = `
            <div class="flex items-center gap-2 font-bold text-instamber text-sm">
              <span>⚠️</span>
              <span>បញ្ជាក់ការពិនិត្យរូបភាព (Pic Check Warning)</span>
            </div>
            <p class="leading-relaxed">${messageKm}</p>
            ${detectedList ? `<div class="font-mono text-[11px] text-white/90 bg-black/40 px-2.5 py-1 rounded-lg">Timeframes ដែលរកឃើញលើរូប៖ ${detectedList}</div>` : ""}
          `;
        } else {
          banner.className =
            "rounded-xl p-3 text-xs bg-instgreen/10 border border-instgreen/35 text-emerald-200 flex flex-wrap items-center justify-between gap-2";
          banner.innerHTML = `
            <div class="flex items-center gap-2">
              <span class="text-instgreen font-bold">✓ Pic Check ត្រឹមត្រូវ៖</span>
              <span>${messageKm}</span>
            </div>
            ${detectedList ? `<span class="font-mono text-[11px] px-2 py-0.5 rounded bg-black/40 text-neoncyan">${detectedList}</span>` : ""}
          `;
        }
      }

      function renderSignalSummaryCard(parsed) {
        const card = document.getElementById("signalSummaryCard");
        if (!card || currentAnalysisMode === "keylevels") {
          if (card) card.classList.add("hidden");
          return;
        }

        const hasSignal =
          parsed &&
          parsed.has_setup &&
          parsed.direction &&
          parsed.direction !== "NONE";

        card.classList.remove("hidden");
        const risk = getRiskSettings();

        if (!hasSignal) {
          card.className =
            "rounded-xl p-3.5 bg-instred/10 border border-instred/40 space-y-1.5";
          card.innerHTML = `
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="px-2.5 py-1 rounded-lg bg-instred text-white font-mono font-extrabold text-xs">NO SETUP</span>
                ${
                  parsed?.mtf_alignment
                    ? `<span class="px-2 py-0.5 rounded bg-black/40 border border-white/15 text-[10px] font-mono text-instamber">${parsed.mtf_alignment}</span>`
                    : ""
                }
                <span class="text-xs text-red-200 font-bold">លក្ខខណ្ឌ ICT/SMC មិនទាន់គ្រប់ — រង់ចាំ Setup ច្បាស់សិន</span>
              </div>
              <span class="font-mono text-[11px] text-gray-300">Fixed Lot ${risk.lot} • Structure-based SL/TP</span>
            </div>
            ${
              parsed?.no_setup_reason_km
                ? `<p class="text-[11px] text-red-200/85 leading-relaxed">${parsed.no_setup_reason_km}</p>`
                : ""
            }
          `;
          return;
        }

        const entry = Number(
          String(parsed.entry_price ?? "").replace(/,/g, ""),
        );
        const sl = Number(String(parsed.sl_price ?? "").replace(/,/g, ""));
        const tp = Number(String(parsed.tp_price ?? "").replace(/,/g, ""));
        const slDist =
          Number.isFinite(entry) && Number.isFinite(sl)
            ? Math.abs(entry - sl)
            : Number(parsed.risk_distance_price || 0);
        const tpDist =
          Number.isFinite(entry) && Number.isFinite(tp)
            ? Math.abs(tp - entry)
            : Number(parsed.reward_distance_price || 0);
        const rrVal =
          slDist > 0 && tpDist > 0
            ? tpDist / slDist
            : Number(parsed.risk_reward_ratio || 0);
        const estCashRisk = slDist * risk.lot * risk.contractSize;

        const isBuy = String(parsed.direction).toUpperCase().includes("BUY");
        const dirBadgeClass = isBuy
          ? "bg-instgreen/20 text-instgreen border border-instgreen/40"
          : "bg-instred/20 text-instred border border-instred/40";

        card.className =
          "rounded-xl p-3.5 bg-void/95 border border-neoncyan/35 space-y-2.5";
        card.innerHTML = `
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2.5 py-1 rounded-lg font-mono font-extrabold text-xs ${dirBadgeClass}">${parsed.direction}</span>
              <span class="text-xs font-bold text-white">HTF Bias: <span class="text-neoncyan">${parsed.htf_bias || "LOCKED"}</span></span>
              ${
                parsed.mtf_alignment
                  ? `<span class="px-2 py-0.5 rounded bg-neoncyan/10 border border-neoncyan/30 text-[10px] font-mono text-neoncyan">${parsed.mtf_alignment}</span>`
                  : ""
              }
              ${
                parsed.setup_quality
                  ? `<span class="px-2 py-0.5 rounded bg-white/10 text-[10px] font-mono text-instamber">QUALITY: ${parsed.setup_quality}</span>`
                  : ""
              }
            </div>
            <span class="text-[11px] font-mono text-neoncyan">${risk.lot} Lot • Est. Risk $${estCashRisk.toFixed(2)} (${slDist.toFixed(2)}pt) • R:R 1:${rrVal.toFixed(2)} • BE @ ${parsed.be_target || "1R+"}</span>
          </div>
          <div class="grid grid-cols-3 gap-2 font-mono text-center">
            <div class="p-2 rounded-lg bg-obsidian border border-neoncyan/25">
              <div class="text-[10px] text-gray-400">ENTRY PRICE</div>
              <div class="text-sm font-extrabold text-neoncyan mt-0.5">${parsed.entry_price || "N/A"}</div>
            </div>
            <div class="p-2 rounded-lg bg-obsidian border border-instred/25">
              <div class="text-[10px] text-gray-400">STOP LOSS (-${slDist.toFixed(2)})</div>
              <div class="text-sm font-extrabold text-instred mt-0.5">${parsed.sl_price || "N/A"}</div>
            </div>
            <div class="p-2 rounded-lg bg-obsidian border border-instgreen/25">
              <div class="text-[10px] text-gray-400">TAKE PROFIT (+${tpDist.toFixed(2)})</div>
              <div class="text-sm font-extrabold text-instgreen mt-0.5">${parsed.tp_price || "N/A"}</div>
            </div>
          </div>
          ${
            parsed.selection_reason_km
              ? `<p class="text-[11px] text-gray-300 leading-relaxed"><strong class="text-neoncyan">មូលហេតុរើស Pullback Limit Setup នេះ៖</strong> ${parsed.selection_reason_km}</p>`
              : ""
          }
          ${
            parsed.ict_validation
              ? `<div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-[10px] text-gray-300">
            ${[
              ["Liquidity Sweep", "liquidity_sweep"],
              ["Premium / Discount", "premium_discount"],
              ["BOS / CHoCH / MSS", "structure"],
              ["FVG + Order Block", "fvg_order_block"],
              ["OTE", "ote"],
              ["AMD / Power of 3", "amd_power_of_three"],
              ["Inducement / IDM", "inducement"],
              ["Killzone + Session", "killzone_session"],
              ["MTF Confluence", "mtf_confluence"],
              ["Risk Management", "risk_management"],
            ]
              .map(
                ([label, key]) =>
                  `<div class="rounded-lg bg-obsidian border border-white/5 p-2"><strong class="text-neoncyan">${label}:</strong> ${parsed.ict_validation[key] || "មិនមានទិន្នន័យ"}</div>`,
              )
              .join("")}
          </div>`
              : ""
          }
        `;
      }

      function drawOverlayOnCanvas(dataUrl, parsedData) {
        const canvas = document.getElementById("signalCanvas");
        const wrap = document.getElementById("markedCanvasWrap");
        const dlBtn = document.getElementById("btnDownloadMarked");
        if (!canvas || !wrap) return;

        const img = new Image();
        img.onload = () => {
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0);

          const h = canvas.height;
          const w = canvas.width;

          const clampY = (ratio) => {
            const r = Number.isFinite(ratio)
              ? Math.min(0.92, Math.max(0.08, ratio))
              : 0.5;
            return Math.round(r * h);
          };

          const drawPriceLine = (y, color, label, alignLeft = false) => {
            ctx.save();
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(2, Math.round(w * 0.0028));
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();

            ctx.font = `bold ${Math.max(13, Math.round(w * 0.017))}px monospace`;
            const textWidth = ctx.measureText(label).width;
            const padX = 9;
            const boxH = Math.max(22, Math.round(w * 0.025));
            const boxX = alignLeft
              ? 12
              : Math.max(10, w - textWidth - padX * 2 - 14);
            const boxY = Math.max(6, y - boxH - 3);

            ctx.fillStyle = "rgba(8, 11, 16, 0.9)";
            ctx.fillRect(boxX, boxY, textWidth + padX * 2, boxH);
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.5;
            ctx.strokeRect(boxX, boxY, textWidth + padX * 2, boxH);

            ctx.fillStyle = color;
            ctx.fillText(label, boxX + padX, boxY + boxH - 6);
            ctx.restore();
          };

          // MODE 2: KEY LEVELS (1H / 4H / 1D)
          if (currentAnalysisMode === "keylevels") {
            const levels = Array.isArray(parsedData.key_levels)
              ? parsedData.key_levels
              : [];
            if (levels.length === 0) {
              ctx.fillStyle = "rgba(255, 183, 3, 0.22)";
              ctx.fillRect(0, h * 0.12, w, h * 0.09);
              ctx.fillStyle = "#ffb703";
              ctx.font = `bold ${Math.max(16, Math.round(w * 0.022))}px sans-serif`;
              ctx.fillText(
                "NO CLEAR KEY LEVELS DETECTED",
                Math.round(w * 0.04),
                Math.round(h * 0.18),
              );
            } else {
              const levelFamily = (lvl) => {
                const s = `${lvl.type || ""} ${lvl.label || ""}`.toUpperCase();
                if (/FVG|FAIR VALUE GAP/.test(s)) return "FVG";
                if (/ORDER BLOCK| OB /.test(s)) return "OB";
                if (/PDH|PDL|PWH|PWL|BSL|SSL|EQH|EQL|LIQUIDITY/.test(s))
                  return "LIQUIDITY";
                if (/PREMIUM|DISCOUNT|EQUILIBRIUM|50%/.test(s))
                  return "DEALING_RANGE";
                return s.replace(/\s+/g, " ").trim();
              };
              const dedupedLevels = [];
              for (const candidate of levels) {
                const price = Number(
                  String(candidate.price || "").replace(/,/g, ""),
                );
                const family = levelFamily(candidate);
                const duplicate = dedupedLevels.find((existing) => {
                  const existingPrice = Number(
                    String(existing.price || "").replace(/,/g, ""),
                  );
                  return (
                    family === levelFamily(existing) &&
                    Number.isFinite(price) &&
                    Number.isFinite(existingPrice) &&
                    Math.abs(price - existingPrice) <=
                      Math.max(0.05, Math.abs(price) * 0.00002)
                  );
                });
                if (duplicate) {
                  const tfs = new Set(
                    `${duplicate.timeframe || ""} + ${candidate.timeframe || ""}`
                      .split("+")
                      .map((v) => v.trim())
                      .filter(Boolean),
                  );
                  duplicate.timeframe = Array.from(tfs).join(" + ");
                  duplicate.label = `${duplicate.label || duplicate.type} / ${candidate.label || candidate.type}`;
                } else {
                  dedupedLevels.push({ ...candidate });
                }
              }

              const hasValidRatio = (value) => {
                const n = Number(value);
                return Number.isFinite(n) && n >= 0.08 && n <= 0.92;
              };
              const hasValidZone = (lvl) =>
                hasValidRatio(lvl.upper_y_ratio) &&
                hasValidRatio(lvl.lower_y_ratio) &&
                Math.abs(
                  Number(lvl.lower_y_ratio) - Number(lvl.upper_y_ratio),
                ) > 0.002;

              const visibleLevels = dedupedLevels
                .filter(
                  (lvl) => hasValidRatio(lvl.y_ratio) || hasValidZone(lvl),
                )
                .sort((a, b) => {
                  const aRatio = hasValidRatio(a.y_ratio)
                    ? Number(a.y_ratio)
                    : (Number(a.upper_y_ratio) + Number(a.lower_y_ratio)) / 2;
                  const bRatio = hasValidRatio(b.y_ratio)
                    ? Number(b.y_ratio)
                    : (Number(b.upper_y_ratio) + Number(b.lower_y_ratio)) / 2;
                  return aRatio - bRatio;
                });

              visibleLevels.forEach((lvl, idx) => {
                const upperRatio = Number(lvl.upper_y_ratio);
                const lowerRatio = Number(lvl.lower_y_ratio);
                const zoneIsValid = hasValidZone(lvl);
                const lineRatio = hasValidRatio(lvl.y_ratio)
                  ? Number(lvl.y_ratio)
                  : zoneIsValid
                    ? (upperRatio + lowerRatio) / 2
                    : NaN;
                const y = clampY(lineRatio);
                const typeUpper =
                  `${lvl.type || ""} ${lvl.label || ""}`.toUpperCase();
                let color = "#ffb703";

                if (
                  /BEARISH|SELL|BSL|EQH|PDH|PWH|RESISTANCE|SUPPLY|BEARISH OB/.test(
                    typeUpper,
                  )
                ) {
                  color = "#ff3b5c";
                } else if (
                  /BULLISH|BUY|SSL|EQL|PDL|PWL|SUPPORT|DEMAND|BULLISH OB/.test(
                    typeUpper,
                  )
                ) {
                  color = "#00e676";
                } else if (/FVG|FAIR VALUE GAP/.test(typeUpper)) {
                  color = /BEARISH|SELL/.test(typeUpper)
                    ? "#ff8a65"
                    : "#00f0ff";
                } else if (/OB|ORDER BLOCK/.test(typeUpper)) {
                  color = "#b388ff";
                } else if (/EQUILIBRIUM|50%|MIDPOINT/.test(typeUpper)) {
                  color = "#ffffff";
                }

                const tfTag = lvl.timeframe ? `[${lvl.timeframe}] ` : "";
                const statusTag = lvl.status ? ` (${lvl.status})` : "";
                const labelText = `${tfTag}${lvl.label || lvl.type || "KEY LEVEL"}: ${lvl.price || ""}${statusTag}`;
                if (zoneIsValid) {
                  const y1 = clampY(Math.min(upperRatio, lowerRatio));
                  const y2 = clampY(Math.max(upperRatio, lowerRatio));
                  ctx.save();
                  ctx.fillStyle = color + "24";
                  ctx.fillRect(0, y1, w, Math.max(3, y2 - y1));
                  ctx.strokeStyle = color;
                  ctx.lineWidth = Math.max(1, Math.round(w * 0.0015));
                  ctx.strokeRect(0, y1, w, Math.max(3, y2 - y1));
                  ctx.restore();
                }
                if (hasValidRatio(lvl.y_ratio)) {
                  drawPriceLine(y, color, labelText, idx % 2 === 1);
                } else if (zoneIsValid) {
                  drawPriceLine(
                    y,
                    color,
                    `${labelText} (ZONE MID)`,
                    idx % 2 === 1,
                  );
                }
              });

              const hiddenCount = dedupedLevels.length - visibleLevels.length;
              if (hiddenCount > 0) {
                ctx.save();
                ctx.fillStyle = "rgba(8,11,16,0.88)";
                ctx.fillRect(10, h - 34, Math.min(w - 20, 620), 25);
                ctx.fillStyle = "#ffb703";
                ctx.font = `bold ${Math.max(11, Math.round(w * 0.012))}px sans-serif`;
                ctx.fillText(
                  `${hiddenCount} level(s) outside master chart visible price range — not plotted`,
                  18,
                  h - 17,
                );
                ctx.restore();
              }
            }
            wrap.classList.remove("hidden");
            dlBtn.classList.remove("hidden");
            return;
          }

          // MODE 1: 4-TF SIGNAL OVERLAY
          const hasSignal =
            parsedData &&
            parsedData.has_setup &&
            parsedData.direction &&
            parsedData.direction !== "NONE";
          if (!hasSignal) {
            ctx.fillStyle = "rgba(255, 59, 92, 0.22)";
            ctx.fillRect(0, h * 0.12, w, h * 0.1);
            ctx.fillStyle = "#ff3b5c";
            ctx.font = `bold ${Math.max(18, Math.round(w * 0.024))}px sans-serif`;
            ctx.fillText(
              "NO SETUP (SIDEWAY / NO CLEAR ZONE)",
              Math.round(w * 0.04),
              Math.round(h * 0.18),
            );
            wrap.classList.remove("hidden");
            dlBtn.classList.remove("hidden");
            return;
          }

          const entryY = clampY(parsedData.entry_y_ratio);
          const slY = clampY(parsedData.sl_y_ratio);
          const tpY = clampY(parsedData.tp_y_ratio);

          ctx.fillStyle = "rgba(255, 59, 92, 0.22)";
          ctx.fillRect(
            0,
            Math.min(entryY, slY),
            w,
            Math.max(12, Math.abs(slY - entryY)),
          );

          ctx.fillStyle = "rgba(0, 230, 118, 0.16)";
          ctx.fillRect(
            0,
            Math.min(entryY, tpY),
            w,
            Math.max(12, Math.abs(tpY - entryY)),
          );

          drawPriceLine(
            entryY,
            "#00f0ff",
            `${parsedData.direction} ENTRY: ${parsedData.entry_price || "N/A"} (${getRiskSettings().lot} lot)`,
          );
          drawPriceLine(slY, "#ff3b5c", `SL: ${parsedData.sl_price || "N/A"}`);
          const t2r = Number(parsedData.tp2_y_ratio);
          const tp2Y = parsedData.tp2_price && t2r >= 0.08 && t2r <= 0.92 ? clampY(t2r) : null;
          if (tp2Y !== null) {
            ctx.fillStyle = "rgba(0, 230, 118, 0.08)";
            ctx.fillRect(0, Math.min(tpY, tp2Y), w, Math.max(12, Math.abs(tp2Y - tpY)));
          }
          drawPriceLine(tpY, "#00e676", `${tp2Y !== null ? "TP1" : "TP"}: ${parsedData.tp_price || "N/A"}`);
          if (tp2Y !== null) drawPriceLine(tp2Y, "#7cffb2", `TP2: ${parsedData.tp2_price}`, true);

          wrap.classList.remove("hidden");
          dlBtn.classList.remove("hidden");
        };
        img.src = dataUrl;
      }

      function downloadMarkedChart() {
        const canvas = document.getElementById("signalCanvas");
        if (!canvas) return;
        const link = document.createElement("a");
        link.download =
          currentAnalysisMode === "keylevels"
            ? "xauusd-key-levels.png"
            : "xauusd-signal-chart.png";
        link.href = canvas.toDataURL("image/png");
        link.click();
      }

      function sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
      }

      function buildConsistentMarkdown(parsed) {
        let md = parsed.khmer_summary_markdown || "គ្មានសេចក្តីសង្ខេប";
        if (currentAnalysisMode !== "keylevels" && parsed.has_setup) {
          const entry = Number(String(parsed.entry_price ?? "").replace(/,/g, ""));
          const sl = Number(String(parsed.sl_price ?? "").replace(/,/g, ""));
          if (Number.isFinite(entry) && Number.isFinite(sl) && Math.abs(entry - sl) > 0) {
            const distance = Math.abs(entry - sl);
            const estimatedRisk = distance * 0.01 * 100;
            md += `\n\n### ការគណនាហានិភ័យ (Fixed Lot)\n* Lot ថេរ: **0.01**\n* ចម្ងាយ Entry ទៅ SL: **${distance.toFixed(2)}**\n* ការខាតបង់ប៉ាន់ស្មាន: **$${estimatedRisk.toFixed(2)}** មិនរាប់ Spread/Commission/Swap/Slippage។\n* SL ត្រូវបានកំណត់តាម Structural Invalidation មិនមែនតាមចំនួនប្រាក់ដែលចង់ប្រថុយទេ។`;
          }
        }
        if (parsed && parsed.sltp_markdown && currentAnalysisMode !== "keylevels") md += parsed.sltp_markdown;
        return md;
      }

      function displayParsedResult(parsed, options = {}) {
        const preserveTradeState = options.preserveTradeState === true &&
          sameSignalIdentity(parsed, lastParsedResult);
        lastParsedResult = parsed;
        if (!preserveTradeState) {
          activeTradeMonitorState = parsed && parsed.has_setup ? "WAITING" : "NONE";
          activeTradeFinalPnl = null;
          activeTradeAlertFlags = { entry: false, sl: false, tp: false, be: false };
        }
        saveActiveTradeMonitor();
        updateRiskSettingsUI();
        updateActiveTradeMonitor();
        const loadingEl = document.getElementById("visionLoading");
        const outputEl = document.getElementById("visionOutput");
        renderPicCheckBanner(parsed.pic_check);
        renderSignalSummaryCard(parsed);
        drawOverlayOnCanvas(uploadedImages[0].dataUrl, parsed);
        { const _h = marked.parse(buildConsistentMarkdown(parsed)); if (window.DOMPurify) outputEl.innerHTML = DOMPurify.sanitize(_h); else outputEl.textContent = _h; }
        loadingEl.classList.add("hidden");
        outputEl.classList.remove("hidden");
      }

      async function callGeminiModelWithRetry(
        apiKey,
        modelName,
        parts,
        responseSchema,
        maxRetries = 1,
      ) {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`;
        const loadingText = document.getElementById("visionLoadingText");

        for (let attempt = 0; attempt <= maxRetries; attempt++) {
          if (userCancelledAnalysis) {
            throw new Error("អ្នកប្រើប្រាស់បានបោះបង់ការវិភាគ។");
          }

          if (loadingText) {
            loadingText.textContent =
              attempt === 0
                ? `កំពុង Check Pic និងវិភាគជាមួយ ${modelName} (Max 20s)...`
                : `Server រវល់ (${modelName}) — សាកម្តងទៀត (${attempt}/${maxRetries})...`;
          }

          const controller = new AbortController();
          activeAbortController = controller;
          const timeoutId = setTimeout(() => controller.abort(), 20000);

          try {
            const res = await fetch(endpoint, {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
              signal: controller.signal,
              body: JSON.stringify({
                contents: [{ role: "user", parts }],
                generationConfig: {
                  temperature: 0.0,
                  maxOutputTokens: 4096,
                  responseMimeType: "application/json",
                  responseSchema,
                },
              }),
            });

            const data = await res.json();
            if (res.ok) {
              return data;
            }

            const errMsg = data?.error?.message || `Gemini API ${res.status}`;
            const isHighDemand =
              res.status === 503 ||
              res.status === 429 ||
              /high demand|overloaded|unavailable|quota|rate/i.test(errMsg);

            if (isHighDemand && attempt < maxRetries) {
              await sleep(600 * (attempt + 1));
              continue;
            }
            throw new Error(errMsg);
          } catch (err) {
            if (userCancelledAnalysis) {
              throw new Error("អ្នកប្រើប្រាស់បានបោះបង់ការវិភាគ។");
            }
            if (err?.name === "AbortError") {
              if (attempt < maxRetries) {
                await sleep(500);
                continue;
              }
              throw new Error(
                `${modelName} ឆ្លើយតបយឺតលើស 20 វិនាទី (Timeout)។`,
              );
            }
            throw err;
          } finally {
            clearTimeout(timeoutId);
            if (activeAbortController === controller) {
              activeAbortController = null;
            }
          }
        }
      }

      async function analyzeAndDrawSignalWithGemini(forceFresh = false) {
        const apiKey = (
          document.getElementById("geminiKeyInput")?.value || ""
        ).trim();
        if (!apiKey) {
          showToast("សូមបញ្ចូល Gemini API Key ជាមុនសិន!");
          return;
        }
        if (uploadedImages.length === 0) {
          showToast("សូម Upload ឬ Paste រូបភាព Chart ជាមុនសិន!");
          return;
        }
        if (currentAnalysisMode !== "keylevels" && uploadedImages.length < MAX_IMAGES) {
          showToast(`សូម Upload ទាំង ${MAX_IMAGES} TF (4H/1H/30m/15m) មុនវិភាគ (${uploadedImages.length}/${MAX_IMAGES})។`);
          return;
        }

        userCancelledAnalysis = false;
        const loadingEl = document.getElementById("visionLoading");
        const emptyEl = document.getElementById("visionEmptyState");
        const outputEl = document.getElementById("visionOutput");
        const bannerEl = document.getElementById("picCheckBanner");
        const summaryCardEl = document.getElementById("signalSummaryCard");
        const btn = document.getElementById("btnAnalyzeVision");
        const userNote = document.getElementById("visionUserNote").value.trim();

        const cacheKey = computeAnalysisCacheKey(userNote);
        if (!forceFresh) {
          try {
            let cachedParsed = null;
            const cachedRaw = sessionStorage.getItem(cacheKey);
            if (cachedRaw) cachedParsed = JSON.parse(cachedRaw);
            if (!cachedParsed) cachedParsed = await getPersistentAnalysisCache(cacheKey);
            if (cachedParsed) {
              cachedParsed = validateSetupBeforeDisplay(cachedParsed);
              emptyEl.classList.add("hidden");
              displayParsedResult(cachedParsed, {
                preserveTradeState: sameSignalIdentity(cachedParsed, lastParsedResult)
              });
              showToast("បានយក Signal ដើមពី Cache — មិនវិភាគបង្កើត Signal ថ្មីទេ!");
              return;
            }
          } catch (cacheErr) {
            console.warn("Analysis cache read failed:", cacheErr);
          }
        }

        emptyEl.classList.add("hidden");
        outputEl.classList.add("hidden");
        bannerEl.classList.add("hidden");
        summaryCardEl.classList.add("hidden");
        document.getElementById("markedCanvasWrap").classList.add("hidden");
        loadingEl.classList.remove("hidden");
        btn.disabled = true;
        btn.classList.add("opacity-60");

        const liveText = liveGoldPrice
          ? `Live XAUUSD reference price is ~${liveGoldPrice.toFixed(2)}.`
          : "";

        const picCheckInstruction = `
MANDATORY IMAGE VERIFICATION ("pic_check"):
1. Check every uploaded image (#1 to #${uploadedImages.length}) to verify:
   - Is it actually a financial candlestick/trading chart (specifically XAUUSD / Gold)?
   - What exact timeframe(s) are visible on each image (e.g., 15m, 30m, 1H, 4H, 1D)?
   - Does the uploaded image match the user's note/expected timeframes, and is the chart price consistent with ${liveText || "current market price"}?
2. If ANY image is NOT a trading chart, is the wrong symbol, has duplicate/wrong timeframes compared to what was requested or noted, or shows an outdated/mismatched price, set "has_mismatch": true (and "is_valid_chart": false if not a chart) and clearly explain in Khmer in "message_km" what is wrong or mismatched!`;

        let promptText = "";
        let responseSchema = null;

        if (currentAnalysisMode === "keylevels") {
          promptText = `You are an institutional ICT + SMC XAUUSD Key Levels analyst.
GOAL: Consolidate the valid 1H, 4H and 1D Key Levels onto ONE chart overlay: uploaded image #1 is the MASTER CHART and the only canvas where lines will be drawn. Images #2 onward are source/reference charts for their stated timeframes.
Selected source timeframes: ${selectedKeyLevelTF}.
${liveText} User note: "${userNote}".
${picCheckInstruction}

MASTER-CHART RULES (CRITICAL):
1) Read and identify the visible XAUUSD price scale on image #1 (top price, bottom price, and vertical chart plot area). Use image #1 as the only coordinate system for y_ratio.
2) Extract real level PRICE values from all supplied 1H/4H/1D source charts. For every level from any timeframe, project its numeric price onto the price scale of MASTER image #1, then calculate y_ratio from the MASTER chart: 0.08 at top to 0.92 at bottom. Never copy a y coordinate from image #2/#3 to image #1.
3) Only return a y_ratio for a level if its price is within the visible price range of image #1 and its price-axis mapping is clear. If a valid HTF level is outside image #1's visible price range, still include it in the written summary as OUTSIDE MASTER RANGE, but set y_ratio to -1 so the overlay will not draw it. Do not clamp out-of-range levels to the chart edge.
4) If image #1's price scale is cropped, hidden, unreadable, or inconsistent with the source charts, do not guess coordinates. Set y_ratio=-1 and explain the limitation. Recommend using a wider-range master chart.
5) Consolidate duplicate/nearly identical levels from different timeframes into one level with all source timeframes listed, e.g. "1H + 4H". Keep distinct levels separate. Return all meaningful non-duplicate levels; do not arbitrarily limit to six.
6) Before returning any y_ratio, read at least two visible numeric price-axis ticks on master image #1 and map the level price against those ticks. The plot area's top/bottom must exclude chart headers, indicator panels and time axis. If the scale cannot be calibrated reliably, set y_ratio=-1; never estimate from candle position alone.
7) For OB/FVG zones, return upper_price, lower_price, upper_y_ratio and lower_y_ratio. Both boundary ratios must be calibrated against the MASTER chart price scale. If either boundary cannot be mapped reliably, set both ratios to -1 and report the zone in text only.
8) Never treat AI confidence as proof. Explain visible evidence and mark confidence LOW when axis/candles are unclear.

FIND AND CLASSIFY:
- Liquidity: PDH, PDL, PWH, PWL, BSL, SSL, EQH, EQL, swing highs/lows.
- Institutional POIs: 1D/4H/1H bullish and bearish Order Blocks; bullish and bearish FVGs; breaker blocks when clearly evidenced.
- Dealing range: Premium, Equilibrium 50%, Discount and major swing high/low.
- For OB/FVG state whether UNMITIGATED, PARTIALLY MITIGATED, MITIGATED, INVALIDATED, or UNKNOWN. Do not claim unmitigated without checking subsequent price interaction on the supplied chart.
- Every level must include timeframe, exact price, category/type, short evidence note and confidence. Never invent a price or infer PDH/PDL/PWH/PWL if the necessary historical candles are not visible.
- For zones with upper/lower bounds, include both bounds; if the app can only draw one line, use the proximal edge for the line and state the full zone in the summary.

Return concise Khmer markdown. Explicitly distinguish levels plotted on the master chart from valid levels outside its visible range. Add a compact legend and group levels by liquidity / OB-FVG / dealing-range.`;

          responseSchema = {
            type: "OBJECT",
            properties: {
              pic_check: {
                type: "OBJECT",
                properties: {
                  is_valid_chart: { type: "BOOLEAN" },
                  has_mismatch: { type: "BOOLEAN" },
                  detected_timeframes: {
                    type: "ARRAY",
                    items: { type: "STRING" },
                  },
                  message_km: { type: "STRING" },
                },
                required: [
                  "is_valid_chart",
                  "has_mismatch",
                  "detected_timeframes",
                  "message_km",
                ],
              },
              key_levels: {
                type: "ARRAY",
                items: {
                  type: "OBJECT",
                  properties: {
                    timeframe: { type: "STRING" },
                    type: { type: "STRING" },
                    label: { type: "STRING" },
                    price: { type: "STRING" },
                    y_ratio: { type: "NUMBER" },
                    status: { type: "STRING" },
                    evidence: { type: "STRING" },
                    confidence: { type: "STRING" },
                    upper_price: { type: "STRING" },
                    lower_price: { type: "STRING" },
                    upper_y_ratio: { type: "NUMBER" },
                    lower_y_ratio: { type: "NUMBER" },
                  },
                  required: ["timeframe", "type", "label", "price", "y_ratio"],
                },
              },
              khmer_summary_markdown: { type: "STRING" },
            },
            required: ["pic_check", "key_levels", "khmer_summary_markdown"],
          };
        } else {
          const riskSettings = getRiskSettings();
          promptText = `You are an advanced, disciplined ICT + SMC Gold (XAUUSD) analyst. Perform evidence-based visual chart analysis only; do not invent candle prices, levels, sweeps, or confirmations that are not visible.
Analyze the provided charts in 4H, 1H, 30m, and 15m. Respect the uploaded timeframe labels and explain uncertainty whenever a chart is cropped, unclear, or missing.

ADVANCED ICT + SMC FRAMEWORK — evaluate every item:
A) MARKET STRUCTURE: Mark external and internal swing highs/lows; distinguish BOS (continuation close beyond a meaningful swing), CHoCH (first meaningful shift against prior structure), and MSS (structure shift supported by displacement). Do not label a wick-only breach as confirmed BOS/MSS without explaining it.
B) LIQUIDITY: Identify BSL/SSL, EQH/EQL, obvious resting liquidity, previous day/week highs/lows when visible, and whether a sweep actually occurred. A sweep requires taking liquidity and a meaningful rejection/close back; distinguish sweep from a clean breakout. Record the swept level and timeframe.
C) PREMIUM / DISCOUNT: Define the relevant dealing range from a defensible swing low to swing high; calculate/estimate 50% equilibrium. State whether current price and proposed entry are in Premium, Discount, or near Equilibrium. Do not invent range boundaries.
D) FVG + ORDER BLOCK: Locate bullish/bearish FVGs and OBs, note timeframe, bounds, mitigation/invalidity, and whether displacement created the imbalance. Prefer confluence; do not treat every candle as an OB.
E) OTE: If a valid impulse leg is identifiable, map the 62%-79% retracement (include 70.5% when useful), state anchor swing points and whether OTE overlaps FVG/OB and premium/discount. If anchors are unclear, report OTE unavailable rather than guessing.
F) AMD / POWER OF 3: Assess Accumulation, Manipulation (liquidity raid), and Distribution sequence. Identify the evidence and phase; do not force an AMD label if the sequence is not visible.
G) INDUCEMENT (IDM): Identify a plausible inducement swing/liquidity point before the intended POI. Explain what liquidity may be taken before price reaches the true POI; mark uncertain IDM as unconfirmed.
H) KILLZONE + SESSION: Assess Asian range, London, and New York session context. Use chart timestamps if visible. The app clock is Cambodia time (UTC+7); do not equate fixed Cambodia hours with London/New York killzones because DST shifts. If chart time or date is unavailable, say session confirmation is unavailable.
I) MULTI-TIMEFRAME CONFLUENCE: Use 4H for external bias/dealing range, 1H for structure and POIs, 30m for setup development, and 15m for trigger. State alignment/conflict per timeframe. A lower-TF signal must not override a clearly opposing HTF context without an explicit countertrend warning.

STRICT SETUP SEQUENCE:
Require a coherent narrative where applicable: HTF bias + Premium/Discount -> liquidity sweep (BSL for shorts / SSL for longs) -> displacement + MSS/CHoCH -> FVG/OB/OTE confluence -> entry trigger. Inducement and AMD are supporting context, not mandatory labels. Give ONE best pullback/limit setup only when evidence is sufficient; otherwise return NO SETUP. Never chase price. Distinguish confirmed evidence from anticipated/conditional evidence.
TOP-DOWN & REACTION GUARD: If price on 15m/30m/1H is pushing into a major 4H/1H supply/resistance zone, prior swing high/low liquidity pool, or extended impulse leg without a clear pullback to a valid structure POI, flag "NEAR HTF REACTION / DO NOT CHASE" clearly and avoid forcing a weak setup.
IMPORTANT TEACHING RULE: The lesson cards describe definitions, not proof that a concept exists on the current chart. For every concept explicitly state CONFIRMED / NOT_CONFIRMED / NOT_VISIBLE / NOT_APPLICABLE and cite the timeframe plus the visible swing/zone evidence.
STRICT EVIDENCE THRESHOLD: Mark a concept as CONFIRMED ONLY when there is direct, unambiguous visual candle/structure evidence in the uploaded chart(s) supporting it. If a retracement, swing, sweep, inducement, or structure shift is partial, unclear, unverified, or not clearly shown on the chart, use NOT_CONFIRMED or NOT_VISIBLE instead of CONFIRMED. Do not mark multiple concepts as CONFIRMED by default.
FIXED LOT RULE: The trading lot is permanently fixed at 0.01. Do not ask for, infer, or change the lot size. Do not use a user risk budget or a maximum cash-risk threshold to reject a valid setup. Report estimated gross cash loss from structural SL using |Entry - SL| * 0.01 * 100, clearly excluding spread, commission, swap and slippage.

STRUCTURE-LED STOP LOSS & TAKE PROFIT (HIGHEST PRIORITY):
Do NOT use a fixed dollar distance, fixed point count, user's $10 risk reference, lot size, or a forced R:R target to choose SL/TP. Determine levels from the chart's ICT + SMC structure:
1) STOP LOSS: For BUY, place SL below the actual sell-side liquidity sweep low / protected swing low / bullish OB invalidation boundary, with a small volatility-appropriate buffer. For SELL, place SL above the buy-side liquidity sweep high / protected swing high / bearish OB invalidation boundary, with a small volatility-appropriate buffer. Prefer the true structural invalidation level; do not put SL inside the FVG/OB or directly on an obvious liquidity pool. If no defensible invalidation point is visible, return NO SETUP rather than inventing a price.
2) TAKE PROFIT: Target the next opposing liquidity pool and meaningful draw on liquidity. For BUY, consider internal BSL/EQH first, then external BSL, PDH/PWH or a clear HTF resistance/OB; for SELL, consider SSL/EQL first, then external SSL, PDL/PWL or a clear HTF support/OB. Use the nearest realistic target as tp_price (TP1) and a farther external-liquidity target as tp2_price (empty string if none). Do not place TP at an arbitrary fixed distance or beyond a major opposing barrier without evidence.
3) ENTRY/SL/TP must align with dealing range, Premium/Discount, OTE, FVG/OB, sweep and HTF draw on liquidity. Explain the exact structural reason and timeframe for each price.
4) Calculate and report price-distance risk using the permanently fixed lot 0.01 and contract size 100 oz per 1.00 lot: estimated gross cash risk = |Entry - SL| * 0.01 * 100. This is informational only and must never move structural SL/TP or suppress an otherwise valid ICT/SMC setup. Do not suggest changing lot size. Clearly state that spread, commission, swap and slippage are excluded.
5) R:R must be at least 1:1.2 (below that is NO SETUP; never move the structural SL/TP to fix it). Return NO SETUP also when the chart evidence/structure/entry is invalid, unclear, or contradictory. Breakeven: advise moving SL to BE when price delivers 1R (1:1), or 1.5R (1:1.5) if a new confirming structure shift supports it; state this in be_target.

PRECISE SL/TP PROTOCOL (mandatory, XAUUSD):
a) Read at least two numeric price-axis ticks on the 15m/30m chart and quote prices to 2 decimals. Never round to whole numbers or psychological levels without chart evidence.
b) SL anchor = ONE structural invalidation level. BUY: the lowest low of the sell-side sweep leg or the far (lower) edge of the entry OB/FVG, whichever truly invalidates the idea. SELL: mirrored. Add a small buffer of about 0.5-1.0x the recent 15m candle range and state it in dollars in sl_buffer. SL must lie beyond the sweep extreme, never inside the entry zone and never exactly on an equal-high/low pool.
c) sl_reason must state: level type + timeframe + exact anchor price + buffer. If two invalidation levels are plausible, choose the one that fully invalidates the idea and say why.
d) TP anchor = nearest unswept opposing liquidity or draw (PDH/PDL, EQH/EQL, swing, 1H/4H OB/FVG edge). Put tp_price slightly BEFORE that level so a touch fills. tp2_price = next major external liquidity beyond a clear barrier, or "" if none. tp_reason must state level type + timeframe + exact price + any opposing HTF zone between entry and TP.
e) Never place TP beyond a major unmitigated opposing 4H/1H POI; if the only target is behind one, set TP at that POI edge.
f) Report R:R to tp_price and to tp2_price. If R:R to tp_price is below 1.2, return NO SETUP.
g) Prices in schema fields, markdown and y_ratios must be mutually consistent.
h) Set tp2_y_ratio (same scale as the other ratios, 0.08-0.92) only when tp2_price is visible within the master chart price range; otherwise return 0.

OUTPUT:
- Return has_setup=false and direction=NONE if there is no complete, defensible ICT/SMC setup, chart mismatch, unclear key prices, conflicting/invalid structure, R:R below 1.2, invalid structural SL, or unclear market structure. Fixed lot is 0.01 and estimated gross cash loss is informational only; never alter structural SL/TP to fit a cash-risk amount.
- A BUY LIMIT must be below current/live price; a SELL LIMIT must be above current/live price. If the proposed limit is on the wrong side, return NO SETUP.
- Do not call a pullback zone a confirmed entry trigger. Separate a pending limit idea from a confirmed trigger; do not issue an actionable setup if the required sweep/displacement/structure shift is not evidenced.
- In Khmer markdown include: chart validation; HTF/MTF bias; BOS/CHoCH/MSS; liquidity pools and sweep; dealing range + Premium/Discount; FVG/OB; OTE; AMD/Power of 3; IDM; session/Killzone confidence; MTF confluence matrix; primary entry/SL/TP and invalidation; R:R and fixed-lot estimated loss; alternative scenario and NO-TRADE conditions.
- Provide entry_y_ratio, sl_y_ratio, tp_y_ratio only when levels are clearly visible on image #1; ratios run top-to-bottom from 0.08 to 0.92. If no valid setup, use 0.5 for all ratios.
- Avoid certainty language. This is chart interpretation, not a guaranteed signal or financial advice. Never claim a concept is confirmed if the image does not support it.
- STATUS FORMAT: begin each ict_validation field with exactly one keyword: CONFIRMED, NOT_CONFIRMED, NOT_VISIBLE or NOT_APPLICABLE, then the evidence. A setup requires liquidity_sweep and structure to be CONFIRMED.
- Set pic_check.detected_symbol to the symbol read from the charts (e.g. XAUUSD). If it is not XAUUSD/Gold, set has_mismatch=true.

${liveText} User note: "${userNote}".
${picCheckInstruction}`;

          responseSchema = {
            type: "OBJECT",
            properties: {
              pic_check: {
                type: "OBJECT",
                properties: {
                  is_valid_chart: { type: "BOOLEAN" },
                  has_mismatch: { type: "BOOLEAN" },
                  detected_timeframes: {
                    type: "ARRAY",
                    items: { type: "STRING" },
                  },
                  detected_symbol: { type: "STRING" },
                  message_km: { type: "STRING" },
                },
                required: [
                  "is_valid_chart",
                  "has_mismatch",
                  "detected_timeframes",
                  "message_km",
                ],
              },
              htf_bias: { type: "STRING" },
              mtf_alignment: { type: "STRING" },
              has_setup: { type: "BOOLEAN" },
              direction: { type: "STRING" },
              setup_quality: { type: "STRING" },
              selection_reason_km: { type: "STRING" },
              no_setup_reason_km: { type: "STRING" },
              entry_price: { type: "STRING" },
              sl_price: { type: "STRING" },
              tp_price: { type: "STRING" },
              tp2_price: { type: "STRING" },
              tp2_y_ratio: { type: "NUMBER" },
              sl_reason: { type: "STRING" },
              tp_reason: { type: "STRING" },
              sl_buffer: { type: "STRING" },
              be_target: { type: "STRING" },
              entry_y_ratio: { type: "NUMBER" },
              sl_y_ratio: { type: "NUMBER" },
              tp_y_ratio: { type: "NUMBER" },
              ict_validation: {
                type: "OBJECT",
                properties: {
                  liquidity_sweep: { type: "STRING" },
                  premium_discount: { type: "STRING" },
                  structure: { type: "STRING" },
                  fvg_order_block: { type: "STRING" },
                  ote: { type: "STRING" },
                  amd_power_of_three: { type: "STRING" },
                  inducement: { type: "STRING" },
                  killzone_session: { type: "STRING" },
                  mtf_confluence: { type: "STRING" },
                  risk_management: { type: "STRING" },
                },
                required: [
                  "liquidity_sweep",
                  "premium_discount",
                  "structure",
                  "fvg_order_block",
                  "ote",
                  "amd_power_of_three",
                  "inducement",
                  "killzone_session",
                  "mtf_confluence",
                  "risk_management",
                ],
              },
              khmer_summary_markdown: { type: "STRING" },
            },
            required: [
              "pic_check",
              "htf_bias",
              "mtf_alignment",
              "has_setup",
              "direction",
              "setup_quality",
              "selection_reason_km",
              "no_setup_reason_km",
              "entry_price",
              "sl_price",
              "tp_price",
              "sl_reason",
              "tp_reason",
              "be_target",
              "entry_y_ratio",
              "sl_y_ratio",
              "tp_y_ratio",
              "ict_validation",
              "khmer_summary_markdown",
            ],
          };
        }

        const parts = [
          { text: promptText },
          ...uploadedImages.slice(0, MAX_IMAGES).map((img) => ({
            inlineData: {
              mimeType: img.apiMimeType || img.mimeType,
              data: img.apiBase64 || img.base64,
            },
          })),
        ];

        const modelsToTry = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];

        try {
          let data = null;
          let lastError = null;

          for (const modelName of modelsToTry) {
            if (userCancelledAnalysis) break;
            try {
              data = await callGeminiModelWithRetry(
                apiKey,
                modelName,
                parts,
                responseSchema,
                1,
              );
              break;
            } catch (err) {
              lastError = err;
            }
          }

          if (!data) {
            throw (
              lastError || new Error("Gemini models are currently unavailable.")
            );
          }

          const rawContent =
            data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
          const parsed = validateSetupBeforeDisplay(
            parseJsonSafely(rawContent),
          );

          try {
            sessionStorage.setItem(cacheKey, JSON.stringify(parsed));
          } catch (_) {}
          putPersistentAnalysisCache(cacheKey, parsed);

          displayParsedResult(parsed);
        } catch (err) {
          loadingEl.classList.add("hidden");
          outputEl.innerHTML = `<div class="p-4 rounded-xl bg-instred/15 border border-instred/40 text-instred text-xs">
          <strong>បញ្ហាវិភាគ / Check Pic៖</strong> ${err.message}
        </div>`;
          outputEl.classList.remove("hidden");
        } finally {
          btn.disabled = false;
          btn.classList.remove("opacity-60");
        }
      }

      function startEngineApp() {
        loadSavedGeminiKey();
        updateRiskSettingsUI();
        updateActiveTradeMonitor();
        restoreActiveTradeMonitor();
        updateCambodiaKillzoneClock();
        fetchLiveGoldPrice(true);
        initTradingViewWidget(currentTVInterval);
      }

      const notifyBtn = document.getElementById("enableTradeNotifications");
      if (notifyBtn) notifyBtn.addEventListener("click", enableTradeNotifications);
      startEngineApp();
      setInterval(updateCambodiaKillzoneClock, 1000);
      setInterval(() => fetchLiveGoldPrice(false), 2000);
      window.addEventListener("load", () => {
        updateCambodiaKillzoneClock();
        initTradingViewWidget(currentTVInterval);
      });
    