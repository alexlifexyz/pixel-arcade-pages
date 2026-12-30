/*
 * pro-rewind.js
 * 掌机公共增值模块（Common 3）：典藏版纯净单层四键重构 + 一键回退 2 秒 + 6 槽可视化缩略图存档画廊
 *
 * 设计约束：
 * 1. 仅在典藏版（config.edition === "pro" 或 config.proFeatures）或 ?debug_pro=1 下激活，免费版 0 开销。
 * 2. 严守 v2.1 单层 4 键美学：零悬浮遮挡按钮！底栏重构为 [ 存档 ][ 回退 ][ 攻略 ][ 设置 ]，原加速与 59s 录屏优雅移入设置弹窗顶部。
 * 3. 严守单 rAF 铁律：挂载在 HandheldHooks.on("frame")，不私开任何 requestAnimationFrame。
 */
(function () {
  "use strict";

  if (window.__HANDHELD_PRO_REWIND_INIT__) return;
  window.__HANDHELD_PRO_REWIND_INIT__ = true;

  function queryParam(name) {
    try {
      if (!window.location || !window.location.search) return "";
      return new URLSearchParams(window.location.search).get(name) || "";
    } catch (_) {
      return "";
    }
  }

  var isDebugPro = queryParam("debug_pro") === "1";

  function getHooks() {
    return window.HandheldHooks || null;
  }

  function getProOpts() {
    var cfg = window.GGEMU_CONFIG || {};
    var pf = cfg.proFeatures || {};
    var isPro = cfg.edition === "pro" || isDebugPro;
    var enableRewind = isPro ? pf.rewind !== false : !!pf.rewind;
    var saveSlots = Number(pf.saveSlots || (isPro ? 6 : 0));
    var isGba = String(cfg.platform || cfg.core || "").toLowerCase().indexOf("gba") !== -1;
    // 每 0.5 秒（30 帧）采样 1 次，NES/GBC 留 12 节点覆盖 ~6 秒，GBA 留 8 节点覆盖 ~4 秒
    var maxSnapshots = Number(pf.rewindSlots || (isGba ? 8 : 12));
    var intervalFrames = Number(pf.rewindIntervalFrames || (isGba ? 36 : 30));
    // 每次点击直接回退 3~4 节点（约 1.8~2 秒），让玩家肉眼瞬间感受到悔棋爽感
    var jumpSteps = Number(pf.rewindJumpSteps || 3);
    return {
      isPro: isPro,
      enableRewind: enableRewind,
      saveSlots: saveSlots >= 4 ? Math.min(8, saveSlots) : 0,
      maxSnapshots: Math.max(4, Math.min(16, maxSnapshots)),
      intervalFrames: Math.max(18, intervalFrames),
      jumpSteps: Math.max(1, jumpSteps)
    };
  }

  var ring = [];
  var frameCounter = 0;
  var stylesInjected = false;
  var flashEl = null;
  var flashTimer = null;

  function injectStyles() {
    if (stylesInjected) return;
    stylesInjected = true;
    var st = document.createElement("style");
    st.id = "hh-pro-rewind-style";
    st.textContent =
      "#hh-rewind-flash{position:fixed;inset:0;z-index:55;pointer-events:none;box-shadow:inset 0 0 0 4px rgba(104,174,255,0.78),inset 0 0 38px rgba(34,85,184,0.42);opacity:0;transition:opacity .28s ease;}" +
      "#hh-rewind-flash.is-on{opacity:1;}" +
      ".hh-set-quick-pair{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;}" +
      ".hh-set-quick-pair button{height:38px;border-radius:11px;border:1px solid var(--modal-btnborder,rgba(255,255,255,0.20));background:var(--modal-btn,rgba(255,255,255,0.10));color:var(--modal-btntext,#ffffff);font:700 13px/1 PingFang SC,-apple-system,sans-serif;cursor:pointer;}" +
      ".hh-set-quick-pair button.is-on{background:#1b4fb5;border-color:#1b4fb5;color:#ffffff;}" +
      ".hh-set-quick-pair button.is-rec{background:#c62828;border-color:#c62828;color:#ffffff;}" +
      "#hh-rec-stop-pill{position:fixed;top:calc(env(safe-area-inset-top,0px) + 56px);left:12px;z-index:68;height:32px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,0.38);background:#c62828;color:#ffffff;font:700 12px/1 PingFang SC,-apple-system,sans-serif;box-shadow:0 4px 12px rgba(0,0,0,0.36);cursor:pointer;}" +
      "#hh-pro-slots-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0 10px;}" +
      ".hh-pslot{border-radius:11px;overflow:hidden;border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.16));background:var(--modal-surface,rgba(255,255,255,0.06));display:flex;flex-direction:column;}" +
      ".hh-pslot-thumb{position:relative;width:100%;aspect-ratio:4/3;background:#10182b;display:flex;align-items:center;justify-content:center;color:#8ba0c4;font-size:11px;font-weight:600;overflow:hidden;}" +
      ".hh-pslot-thumb img{width:100%;height:100%;object-fit:cover;display:block;}" +
      ".hh-pslot-tag{position:absolute;left:6px;top:6px;padding:1px 6px;border-radius:6px;background:rgba(12,20,38,0.82);color:#ffffff;font-size:10px;font-weight:700;}" +
      ".hh-pslot-body{padding:6px 7px 7px;}" +
      ".hh-pslot-time{font-size:10px;color:var(--modal-sub,#b4c0d4);margin-bottom:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}" +
      ".hh-pslot-acts{display:grid;grid-template-columns:1fr 1fr;gap:5px;}" +
      ".hh-pslot-acts button{height:27px;border-radius:7px;border:1px solid var(--modal-btnborder,rgba(255,255,255,0.20));background:var(--modal-btn,rgba(255,255,255,0.10));color:var(--modal-btntext,#ffffff);font-size:11px;font-weight:700;cursor:pointer;padding:0;}" +
      ".hh-pslot-acts button.is-load{background:#1b4fb5;border-color:#1b4fb5;color:#ffffff;}" +
      ".hh-pslot-acts button:disabled{opacity:0.42;cursor:default;}";
    document.head.appendChild(st);
  }

  function flashRewindVisual() {
    injectStyles();
    if (!flashEl) {
      flashEl = document.createElement("div");
      flashEl.id = "hh-rewind-flash";
      document.body.appendChild(flashEl);
    }
    flashEl.classList.add("is-on");
    if (flashTimer) clearTimeout(flashTimer);
    flashTimer = setTimeout(function () {
      if (flashEl) flashEl.classList.remove("is-on");
    }, 320);
  }

  function doRewindStep() {
    var h = getHooks();
    if (!h) return;
    var core = h.getCore && h.getCore();
    if (!core || typeof core.importState !== "function") {
      if (h.toast) h.toast("游戏尚未就绪");
      return;
    }
    if (ring.length < 2) {
      if (h.toast) h.toast("刚开始玩，稍等 1 秒即可使用回退");
      return;
    }
    var opts = getProOpts();
    var steps = Math.min(opts.jumpSteps, ring.length - 1);
    for (var i = 0; i < steps; i++) {
      ring.pop();
    }
    var snap = ring[ring.length - 1];
    try {
      if (h.releaseAll) h.releaseAll();
      core.importState(snap);
      if (typeof core.activateAudio === "function") {
        try { core.activateAudio(); } catch (_) {}
      }
      flashRewindVisual();
      var sec = Math.max(1, Math.round((steps * opts.intervalFrames) / 60));
      if (h.toast) h.toast("已回退约 " + sec + " 秒");
    } catch (_) {
      if (h.toast) h.toast("回退失败，请重试");
    }
  }

  // 典藏版底栏重构：[ 存档 ] [ 回退 ] [ 攻略 ] [ 设置 ]，原加速和录制移入设置顶部快捷行
  function upgradeProToolbar() {
    var toolbar = document.getElementById("toolbar");
    if (!toolbar || toolbar.dataset.proUpgraded === "1") return;
    toolbar.dataset.proUpgraded = "1";
    injectStyles();

    var saveBtn = toolbar.querySelector('[data-tool="save"]');
    var fastBtn = toolbar.querySelector('[data-tool="fast"]');
    var setBtn = toolbar.querySelector('[data-tool="settings"]');
    var recBtn = toolbar.querySelector('[data-tool="record"]');

    // 把加速和录制移到设置弹窗顶部快捷行，完整保留原生 data-tool 能力
    var setPanel = document.querySelector("#set-sheet .panel");
    if (setPanel && !document.getElementById("hh-set-quick-pair")) {
      var pair = document.createElement("div");
      pair.id = "hh-set-quick-pair";
      pair.className = "hh-set-quick-pair";
      if (fastBtn) {
        fastBtn.textContent = "3 倍速加速";
        pair.appendChild(fastBtn);
      }
      if (recBtn) {
        recBtn.textContent = "59s 录屏发笔记";
        // 点录屏时自动收起设置弹窗，方便直接录游戏画面，并在左上角显示停止胶囊
        recBtn.addEventListener("click", function () {
          var setSheet = document.getElementById("set-sheet");
          if (setSheet) setSheet.hidden = true;
          syncFloatingRecStop(recBtn);
        });
        pair.appendChild(recBtn);
      }
      var shotBtn = setPanel.querySelector('[data-tool="shot"]');
      if (shotBtn && shotBtn.parentNode === setPanel) {
        setPanel.insertBefore(pair, shotBtn);
      } else {
        setPanel.appendChild(pair);
      }
    }

    // 重建纯净单层 4 键：[ 存档 ] [ 回退 ] [ 攻略 ] [ 设置 ]
    var rwBtn = document.createElement("button");
    rwBtn.type = "button";
    rwBtn.id = "hh-btn-rewind";
    rwBtn.textContent = "回退";
    rwBtn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      doRewindStep();
    });

    var guideBtn = document.createElement("button");
    guideBtn.type = "button";
    guideBtn.id = "hh-btn-pro-cheats";
    guideBtn.setAttribute("data-tool", "open-cheats");
    guideBtn.textContent = "攻略";

    toolbar.innerHTML = "";
    if (saveBtn) toolbar.appendChild(saveBtn);
    toolbar.appendChild(rwBtn);
    toolbar.appendChild(guideBtn);
    if (setBtn) toolbar.appendChild(setBtn);
  }

  function syncFloatingRecStop(recBtn) {
    setTimeout(function () {
      var existing = document.getElementById("hh-rec-stop-pill");
      var isRecording = recBtn && recBtn.classList.contains("is-rec");
      if (isRecording) {
        if (!existing) {
          existing = document.createElement("button");
          existing.id = "hh-rec-stop-pill";
          existing.type = "button";
          existing.onclick = function (ev) {
            ev.stopPropagation();
            recBtn.click();
          };
          document.body.appendChild(existing);
        }
        existing.textContent = "停止录制 " + (recBtn.textContent || "");
        setTimeout(function () { syncFloatingRecStop(recBtn); }, 500);
      } else if (existing) {
        existing.remove();
      }
    }, 150);
  }

  function formatTime(ts) {
    if (!ts) return "空档位";
    var d = new Date(ts);
    var pad = function (v) { return v < 10 ? "0" + v : String(v); };
    return pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  function readMeta(h) {
    try {
      var raw = localStorage.getItem(h.slotMetaKey());
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function saveVisualSlot(n) {
    var h = getHooks();
    if (!h) return;
    var core = h.getCore && h.getCore();
    if (!core || typeof core.exportState !== "function") {
      h.toast("游戏还没准备好");
      return;
    }
    var data;
    try { data = core.exportState(); } catch (_) { h.toast("存档失败"); return; }
    if (!data) { h.toast("暂不支持存档"); return; }

    var packed = h.compressState(typeof data === "string" ? data : JSON.stringify(data));
    var now = Date.now();
    var thumb = h.captureThumb ? h.captureThumb() : "";
    var meta = readMeta(h);
    try {
      localStorage.setItem(h.slotKey(n), JSON.stringify({
        v: 2, z: packed.z, core: h.getRomId(), romId: h.getRomId(), t: now, data: packed.data
      }));
      meta[n] = { t: now, thumb: thumb };
      localStorage.setItem(h.slotMetaKey(), JSON.stringify(meta));
    } catch (_) {
      h.toast("存储空间不足");
      return;
    }
    renderVisualSlots(getProOpts().saveSlots);
    h.emit("saveSuccess", { slot: n, romId: h.getRomId(), playSec: h.getPlaySec() });
    h.toast("已存入典藏槽位 " + n);
  }

  function loadVisualSlot(n) {
    var h = getHooks();
    if (!h) return;
    var core = h.getCore && h.getCore();
    if (!core || typeof core.importState !== "function") {
      h.toast("游戏还没准备好");
      return;
    }
    var obj = null;
    try {
      var raw = localStorage.getItem(h.slotKey(n));
      obj = raw ? JSON.parse(raw) : null;
    } catch (_) {}
    if (!obj) { h.toast("槽位 " + n + " 还是空的"); return; }
    var stateStr = h.decompressState(obj);
    if (!stateStr) { h.toast("这份存档无法读取"); return; }
    try {
      if (h.releaseAll) h.releaseAll();
      core.importState(stateStr);
      if (typeof core.activateAudio === "function") {
        try { core.activateAudio(); } catch (_) {}
      }
      var sheet = document.getElementById("save-sheet");
      if (sheet) sheet.hidden = true;
      h.toast("已读取典藏槽位 " + n);
    } catch (_) {
      h.toast("读档失败");
    }
  }

  function renderVisualSlots(totalSlots) {
    if (!totalSlots) return;
    var h = getHooks();
    var panel = document.querySelector("#save-sheet .panel");
    if (!h || !panel) return;
    injectStyles();

    var legacyRows = panel.querySelectorAll(".slot");
    for (var i = 0; i < legacyRows.length; i++) {
      legacyRows[i].style.display = "none";
    }

    var grid = document.getElementById("hh-pro-slots-grid");
    if (!grid) {
      grid = document.createElement("div");
      grid.id = "hh-pro-slots-grid";
      var head = panel.querySelector(".panel-h");
      if (head && head.parentNode === panel) {
        panel.insertBefore(grid, head.nextSibling);
      } else {
        panel.appendChild(grid);
      }
    }

    var meta = readMeta(h);
    var html = [];
    for (var s = 1; s <= totalSlots; s++) {
      var info = meta[s] || null;
      var hasData = !!info || !!localStorage.getItem(h.slotKey(s));
      var thumbHtml = info && info.thumb
        ? '<img src="' + info.thumb + '" alt="槽位' + s + '">'
        : (hasData ? '<span>已有进度</span>' : '<span>空档位</span>');
      html.push(
        '<div class="hh-pslot">' +
          '<div class="hh-pslot-thumb">' +
            thumbHtml +
            '<span class="hh-pslot-tag">档位 ' + s + '</span>' +
          '</div>' +
          '<div class="hh-pslot-body">' +
            '<div class="hh-pslot-time">' + formatTime(info && info.t) + '</div>' +
            '<div class="hh-pslot-acts">' +
              '<button type="button" data-ps-save="' + s + '">' + (hasData ? "覆盖" : "存档") + '</button>' +
              '<button type="button" class="is-load" data-ps-load="' + s + '"' + (hasData ? '' : ' disabled') + '>读档</button>' +
            '</div>' +
          '</div>' +
        '</div>'
      );
    }
    grid.innerHTML = html.join("");

    var svBtns = grid.querySelectorAll("[data-ps-save]");
    for (var j = 0; j < svBtns.length; j++) {
      svBtns[j].onclick = function (ev) {
        ev.stopPropagation();
        saveVisualSlot(Number(this.getAttribute("data-ps-save")));
      };
    }
    var ldBtns = grid.querySelectorAll("[data-ps-load]");
    for (var k = 0; k < ldBtns.length; k++) {
      ldBtns[k].onclick = function (ev) {
        ev.stopPropagation();
        loadVisualSlot(Number(this.getAttribute("data-ps-load")));
      };
    }
  }

  function bindHooks() {
    var h = getHooks();
    if (!h || typeof h.on !== "function") return false;
    var opts = getProOpts();
    if (!opts.enableRewind && !opts.saveSlots) return true;

    if (opts.enableRewind) {
      upgradeProToolbar();
      h.on("frame", function () {
        frameCounter++;
        if (frameCounter < opts.intervalFrames) return;
        frameCounter = 0;
        var core = h.getCore && h.getCore();
        if (!core || typeof core.exportState !== "function") return;
        try {
          var snap = core.exportState();
          if (!snap) return;
          ring.push(snap);
          if (ring.length > opts.maxSnapshots) ring.shift();
        } catch (_) {}
      });
    }

    if (opts.saveSlots) {
      renderVisualSlots(opts.saveSlots);
      h.on("sheetOpen", function (info) {
        if (info && info.sheet === "save") {
          renderVisualSlots(opts.saveSlots);
        }
      });
    }

    window.HandheldProRewind = {
      version: "2.0.0",
      stepBack: doRewindStep,
      getDepth: function () { return Math.max(0, ring.length - 1); },
      saveVisualSlot: saveVisualSlot,
      loadVisualSlot: loadVisualSlot
    };
    return true;
  }

  function boot() {
    if (bindHooks()) return;
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (bindHooks() || tries >= 40) clearInterval(timer);
    }, 100);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
