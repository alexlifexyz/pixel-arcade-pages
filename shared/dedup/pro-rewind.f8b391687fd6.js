/*
 * pro-rewind.js
 * 掌机公共增值模块（Common 3）：3 秒即时倒带回溯 + 6 槽可视化缩略图存档画廊
 *
 * 设计约束：
 * 1. 仅在典藏版（config.edition === "pro" 或 config.proFeatures.rewind/saveSlots）或 ?debug_pro=1 下激活，免费版 0 开销。
 * 2. 严守单 rAF 铁律：挂载在 HandheldHooks.on("frame")，不私开任何 requestAnimationFrame。
 * 3. 倒带队列采用无压缩环形内存池，每 36 帧（约 0.6s）采一次样，避免 LZString 压缩阻塞主线程。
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
    var maxSnapshots = Number(pf.rewindSlots || (isGba ? 5 : 8));
    var intervalFrames = Number(pf.rewindIntervalFrames || (isGba ? 48 : 36));
    return {
      enableRewind: enableRewind,
      saveSlots: saveSlots >= 4 ? Math.min(8, saveSlots) : 0,
      maxSnapshots: Math.max(3, Math.min(12, maxSnapshots)),
      intervalFrames: Math.max(20, intervalFrames)
    };
  }

  var ring = [];
  var frameCounter = 0;
  var rewindBtn = null;
  var stylesInjected = false;

  function injectStyles() {
    if (stylesInjected) return;
    stylesInjected = true;
    var st = document.createElement("style");
    st.id = "hh-pro-rewind-style";
    st.textContent =
      "#hh-rewind-pill{position:fixed;right:14px;bottom:calc(env(safe-area-inset-bottom,0px) + 66px);z-index:28;display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 12px;border-radius:999px;border:1.5px solid rgba(226,188,104,0.72);background:rgba(16,24,42,0.88);color:#ffffff;font:700 12px/1 PingFang SC,-apple-system,sans-serif;box-shadow:0 6px 16px rgba(6,12,26,0.42);cursor:pointer;touch-action:manipulation;}" +
      "#hh-rewind-pill:active{transform:scale(0.95);background:#1b3568;}" +
      "#hh-rewind-pill .rw-cnt{display:inline-block;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:#2255b8;color:#ffffff;font-size:11px;line-height:18px;text-align:center;}" +
      "#hh-rewind-pill.is-empty{opacity:0.58;}" +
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

  function updateRewindBadge() {
    if (!rewindBtn) return;
    var cnt = Math.max(0, ring.length - 1);
    var span = rewindBtn.querySelector(".rw-cnt");
    if (span) span.textContent = String(cnt);
    rewindBtn.classList.toggle("is-empty", cnt === 0);
  }

  function doRewindStep() {
    var h = getHooks();
    if (!h) return;
    var core = h.getCore && h.getCore();
    if (!core || typeof core.importState !== "function") {
      if (h.toast) h.toast("当前游戏尚未就绪");
      return;
    }
    if (ring.length < 2) {
      if (h.toast) h.toast("刚刚开始游玩，暂无可回溯瞬间");
      return;
    }
    // 丢掉当前最新节点，回到上一个快照
    ring.pop();
    var snap = ring[ring.length - 1];
    try {
      if (h.releaseAll) h.releaseAll();
      core.importState(snap);
      if (typeof core.activateAudio === "function") {
        try { core.activateAudio(); } catch (_) {}
      }
      updateRewindBadge();
      if (h.toast) h.toast("时光倒流成功");
    } catch (_) {
      if (h.toast) h.toast("回溯失败，请重试");
    }
  }

  function mountRewindPill() {
    if (document.getElementById("hh-rewind-pill")) return;
    injectStyles();
    rewindBtn = document.createElement("button");
    rewindBtn.id = "hh-rewind-pill";
    rewindBtn.type = "button";
    rewindBtn.className = "is-empty";
    rewindBtn.innerHTML = '<span>时光倒流</span><span class="rw-cnt">0</span>';
    rewindBtn.onclick = function (ev) {
      ev.stopPropagation();
      doRewindStep();
    };
    document.body.appendChild(rewindBtn);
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

    // 隐藏默认 3 行纯文字槽位，替换为 6 槽可视化画廊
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
      mountRewindPill();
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
          updateRewindBadge();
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
      version: "1.0.0",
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
