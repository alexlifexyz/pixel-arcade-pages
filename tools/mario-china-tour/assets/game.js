// 马里奥中国城市巡游 3D - 全屏独立主控、悬浮触控、设置攻略、存档、录屏与战绩明信片
(function (root) {
  "use strict";

  var World = root.MCT3D_WORLD || root.MWT3D_WORLD;
  var Renderer = root.MCT3D_RENDERER || root.MWT3D_RENDERER;
  var Audio = root.MCT_AUDIO || root.MWT_AUDIO;
  var Cities = root.MCT_CITIES || root.MWT_COUNTRIES;
  var LB = root.MCT_LEADERBOARD;
  var Recorder = root.MCT_RECORDER;

  var SAVE_PREFIX = "mct_3d_slot_v1_";
  var PREF_CTRL_KEY = "mct_3d_ctrl_mode_v1";
  var PREF_VIB_KEY = "mct_3d_vibrate_v1";
  var PREF_LAYOUT_KEY = "mct_3d_touch_layout_v1";
  var PREF_AUTOHIDE_KEY = "mct_3d_autohide_v1";

  var FPS = 60;
  var FRAME_MS = 1000 / FPS;
  var rafId = 0;
  var lastTime = 0;
  var accumulator = 0;
  var lastMode = "";
  var lastCityIdx = -1;
  var lastSubmittedScore = -1;
  var ctrlMode = "dual"; // "dual" | "autorun"
  var vibrateEnabled = true;
  var autoHideHud = false;
  var hudCollapsed = false;
  var autoHideTimer = null;
  var isLandSim = false;
  var isEditingLayout = false;
  var layoutPrevPaused = false;
  var customLayouts = { portrait: {}, landscape: {} };
  var cityPickerOpen = false;
  var toastTimer = null;
  var cityPulseTimer = null;
  var lastCardUrl = "";

  var joyPointerId = null;
  var jumpPointers = {};
  var actPointers = {};
  var keyState = {};

  function $(id) {
    return typeof document !== "undefined" ? document.getElementById(id) : null;
  }

  function showToast(msg) {
    var el = $("lab-toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      if (el.textContent === msg) el.classList.remove("show");
    }, 1800);
  }

  function triggerBuzz(ms) {
    if (!vibrateEnabled) return;
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(ms || 12);
      }
    } catch (e) {}
  }

  function bindFastTap(el, handler) {
    if (!el || typeof handler !== "function") return;
    var lastTap = 0;
    var sx = 0;
    var sy = 0;
    var moved = false;
    el.addEventListener("touchstart", function (ev) {
      ev.stopPropagation();
      moved = false;
      if (ev.touches && ev.touches[0]) {
        sx = ev.touches[0].clientX;
        sy = ev.touches[0].clientY;
      }
    }, { passive: true });
    el.addEventListener("touchmove", function (ev) {
      if (ev.touches && ev.touches[0]) {
        var dx = ev.touches[0].clientX - sx;
        var dy = ev.touches[0].clientY - sy;
        if (dx * dx + dy * dy > 144) moved = true;
      }
    }, { passive: true });
    function fire(ev) {
      if (ev) {
        ev.stopPropagation();
        if (ev.type === "touchend") {
          if (moved) return;
          if (ev.cancelable) ev.preventDefault();
        }
      }
      var now = Date.now();
      if (now - lastTap < 240) return;
      lastTap = now;
      handler(ev);
    }
    el.addEventListener("touchend", fire, { passive: false });
    el.addEventListener("click", fire);
  }

  function isAnyModalOpen() {
    if (isEditingLayout) return true;
    var ids = ["set-sheet", "reset-confirm-modal", "modal-leaderboard", "card-modal", "video-modal", "guide-modal"];
    for (var i = 0; i < ids.length; i++) {
      var el = $(ids[i]);
      if (el && !el.hidden) return true;
    }
    return false;
  }

  function setJoyDirs(up, down, left, right) {
    var dU = $("joy-dir-up");
    var dD = $("joy-dir-down");
    var dL = $("joy-dir-left");
    var dR = $("joy-dir-right");
    if (dU) dU.classList.toggle("is-lit", !!up);
    if (dD) dD.classList.toggle("is-lit", !!down);
    if (dL) dL.classList.toggle("is-lit", !!left);
    if (dR) dR.classList.toggle("is-lit", !!right);
  }

  function clearAllInputs() {
    joyPointerId = null;
    jumpPointers = {};
    actPointers = {};
    keyState = {};
    var joy = $("touch-joystick");
    var knob = $("joystick-knob");
    if (joy) joy.classList.remove("is-active");
    if (knob) knob.style.transform = "translate(0px, 0px)";
    setJoyDirs(false, false, false, false);
    var ids = ["btn-touch-jump", "btn-touch-action"];
    for (var i = 0; i < ids.length; i++) {
      var el = $(ids[i]);
      if (el) el.classList.remove("is-pressed");
    }
    if (World && typeof World.clearButtons === "function") {
      World.clearButtons();
    }
  }

  function syncViewportSize() {
    if (typeof document === "undefined" || !Renderer || typeof Renderer.resize !== "function") return;
    var app = $("app");
    var w = (app && app.clientWidth) || (typeof window !== "undefined" ? window.innerWidth : 393) || 393;
    var h = (app && app.clientHeight) || (typeof window !== "undefined" ? window.innerHeight : 852) || 852;
    Renderer.resize(w, h);
    applyTouchLayout();
  }

  function countVisited(mask) {
    var cnt = 0;
    for (var i = 0; i < 8; i++) {
      if (mask & (1 << i)) cnt++;
    }
    return cnt;
  }

  function submitCurrentScoreIfNeeded() {
    if (!World || typeof World.state !== "function") return;
    var st = World.state();
    if (!st || st.score <= 0 || st.score === lastSubmittedScore) return;
    lastSubmittedScore = st.score;
    if (LB && typeof LB.submitScore === "function") {
      LB.submitScore(st.score, st.visitedCountries);
    }
  }

  function buildCityUI() {
    var titleGrid = $("title-city-grid");
    var pickerBar = $("city-picker-bar");
    var dotsWrap = $("hud-passport-dots");
    if (titleGrid) {
      titleGrid.innerHTML = "";
      for (var i = 0; i < Cities.list.length; i++) {
        (function (idx, city) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "title-city-chip" + (idx === 0 ? " is-active" : "");
          btn.setAttribute("data-city-idx", String(idx));
          btn.textContent = city.zh;
          bindFastTap(btn, function () {
            Audio.activate();
            World.jumpToCity(idx);
            syncCityUI(true);
          });
          titleGrid.appendChild(btn);
        })(i, Cities.list[i]);
      }
    }
    if (pickerBar) {
      pickerBar.innerHTML = "";
      for (var j = 0; j < Cities.list.length; j++) {
        (function (idx, city) {
          var pBtn = document.createElement("button");
          pBtn.type = "button";
          pBtn.className = "city-pick-btn" + (idx === 0 ? " is-active" : "");
          pBtn.setAttribute("data-city-idx", String(idx));
          pBtn.textContent = city.zh;
          bindFastTap(pBtn, function () {
            Audio.activate();
            World.jumpToCity(idx);
            cityPickerOpen = false;
            pickerBar.hidden = true;
            syncCityUI(true);
          });
          pickerBar.appendChild(pBtn);
        })(j, Cities.list[j]);
      }
    }
    if (dotsWrap) {
      dotsWrap.innerHTML = "";
      for (var k = 0; k < 8; k++) {
        var d = document.createElement("span");
        d.className = "passport-dot";
        dotsWrap.appendChild(d);
      }
    }
  }

  function syncCityUI(pulsePill) {
    if (!World || typeof World.state !== "function") return;
    var st = World.state();
    var c = Cities.get(st.countryIdx);

    var pill = $("btn-city-pill");
    if (pill) {
      pill.textContent = c.zh;
      pill.style.background = c.bannerBg || "#b91c1c";
      if (pulsePill) {
        pill.classList.remove("is-pulse");
        void pill.offsetWidth;
        pill.classList.add("is-pulse");
        if (cityPulseTimer) clearTimeout(cityPulseTimer);
        cityPulseTimer = setTimeout(function () {
          pill.classList.remove("is-pulse");
        }, 320);
      }
    }

    var descEl = $("title-city-desc");
    if (descEl) {
      descEl.textContent = c.zh + " · " + c.landmarkTitle + "（" + c.musicLabel + "）";
    }

    var pauseCity = $("pause-city-info");
    if (pauseCity) {
      pauseCity.textContent = "当前站点：" + c.zh + " · " + c.musicLabel;
    }

    var titleChips = document.querySelectorAll("#title-city-grid .title-city-chip");
    for (var i = 0; i < titleChips.length; i++) {
      titleChips[i].classList.toggle("is-active", Number(titleChips[i].getAttribute("data-city-idx")) === st.countryIdx);
    }
    var pickBtns = document.querySelectorAll("#city-picker-bar .city-pick-btn");
    for (var j = 0; j < pickBtns.length; j++) {
      pickBtns[j].classList.toggle("is-active", Number(pickBtns[j].getAttribute("data-city-idx")) === st.countryIdx);
    }
  }

  function syncHudFromState() {
    if (!World || typeof World.state !== "function") return;
    var st = World.state();

    if (st.countryIdx !== lastCityIdx) {
      var changed = lastCityIdx !== -1;
      lastCityIdx = st.countryIdx;
      syncCityUI(changed);
    }

    var scEl = $("hud-score");
    var cnEl = $("hud-coins");
    var lvEl = $("hud-level");
    var lfEl = $("hud-lives");
    if (scEl) scEl.textContent = String(st.score).padStart(6, "0");
    if (cnEl) cnEl.textContent = "宝 " + st.coins;
    if (lvEl) lvEl.textContent = "1-" + (st.levelIdx + 1);
    if (lfEl) lfEl.textContent = "命 " + st.lives;

    var btnPause = $("btn-pause");
    if (btnPause) {
      btnPause.textContent = st.mode === "paused" ? "继续" : "暂停";
      btnPause.classList.toggle("is-active", st.mode === "paused");
    }

    var fill = $("hud-track-fill");
    if (fill && st.player) {
      var pct = Math.max(0, Math.min(100, (st.player.x / 188) * 100));
      fill.style.width = pct.toFixed(1) + "%";
    }

    var dots = document.querySelectorAll("#hud-passport-dots .passport-dot");
    for (var i = 0; i < dots.length; i++) {
      dots[i].classList.toggle("is-visited", !!(st.visitedCountries & (1 << i)));
      dots[i].classList.toggle("is-current", i === st.countryIdx);
    }

    if (st.mode !== lastMode) {
      if (st.mode === "gameover" || st.mode === "clear") {
        submitCurrentScoreIfNeeded();
      }
      lastMode = st.mode;

      var topHud = $("top-hud");
      var titleOv = $("title-overlay");
      var touchCtrl = $("touch-controls");
      var progRow = $("hud-progress-row");
      var pauseOv = $("pause-overlay");
      var overOv = $("gameover-overlay");

      if (topHud) topHud.hidden = st.mode === "title";
      if (titleOv) titleOv.hidden = st.mode !== "title";
      if (progRow) progRow.hidden = st.mode === "title";
      if (touchCtrl) touchCtrl.hidden = !(st.mode === "playing" || st.mode === "clear" || isEditingLayout);
      if (pauseOv) pauseOv.hidden = st.mode !== "paused" || isEditingLayout;
      if (overOv) overOv.hidden = st.mode !== "gameover";
      if (st.mode === "playing" && autoHideHud) {
        scheduleAutoHideHud(1200);
      } else if (st.mode !== "playing") {
        if (autoHideTimer) { clearTimeout(autoHideTimer); autoHideTimer = null; }
        if (hudCollapsed) setHudCollapsed(false);
      }

      if (st.mode === "gameover") {
        var oSc = $("over-score");
        var oCn = $("over-coins");
        var oCt = $("over-cities");
        if (oSc) oSc.textContent = String(st.score);
        if (oCn) oCn.textContent = String(st.coins);
        if (oCt) oCt.textContent = countVisited(st.visitedCountries) + "/8";
      }
      if (st.mode === "title" || st.mode === "gameover" || st.mode === "paused") {
        clearAllInputs();
      }
    }

    // 同步单手自动奔跑输入
    if (ctrlMode === "autorun" && st.mode === "playing" && !isAnyModalOpen()) {
      if (joyPointerId === null && !keyState.ArrowLeft && !keyState.KeyA) {
        World.setButton("right", true);
      }
    }
  }

  function renderCheatsList() {
    var list = $("cheats-list");
    if (!list || !World || typeof World.getCheats !== "function") return;
    var cheats = World.getCheats();
    list.innerHTML = "";
    for (var i = 0; i < cheats.length; i++) {
      (function (ch) {
        var row = document.createElement("div");
        row.className = "cheat-item";
        var info = document.createElement("div");
        info.className = "cheat-info";
        var nm = document.createElement("div");
        nm.className = "cheat-name";
        nm.textContent = ch.name;
        var ds = document.createElement("div");
        ds.className = "cheat-desc";
        ds.textContent = ch.desc;
        info.appendChild(nm);
        info.appendChild(ds);

        var sw = document.createElement("button");
        sw.type = "button";
        sw.className = "switch" + (ch.active ? " is-on" : "");
        sw.appendChild(document.createElement("i"));
        bindFastTap(sw, function () {
          var next = !ch.active;
          World.setCheat(ch.id, next);
          renderCheatsList();
          showToast(ch.name + (next ? "已开启" : "已关闭"));
        });

        row.appendChild(info);
        row.appendChild(sw);
        list.appendChild(row);
      })(cheats[i]);
    }
  }

  function renderSaveSlots() {
    var wrap = $("save-slots");
    if (!wrap) return;
    wrap.innerHTML = "";
    for (var s = 1; s <= 3; s++) {
      (function (slotId) {
        var raw = null;
        try { raw = localStorage.getItem(SAVE_PREFIX + slotId); } catch (e) {}
        var metaText = "空";
        if (raw) {
          try {
            var parsed = JSON.parse(raw);
            var city = Cities.get(parsed.countryIdx || 0);
            metaText = city.zh + " · " + (parsed.score || 0) + "分";
          } catch (e) {
            metaText = "已存进度";
          }
        }
        var row = document.createElement("div");
        row.className = "slot-row";
        var meta = document.createElement("div");
        meta.className = "slot-meta";
        meta.textContent = "存档 " + slotId + "：" + metaText;

        var btns = document.createElement("div");
        btns.className = "slot-btns";
        var bSave = document.createElement("button");
        bSave.type = "button";
        bSave.className = "slot-btn";
        bSave.textContent = "保存";
        bindFastTap(bSave, function () {
          try {
            var snap = World.exportState();
            localStorage.setItem(SAVE_PREFIX + slotId, snap);
            renderSaveSlots();
            showToast("已保存至存档 " + slotId);
            if (LB && typeof LB.showGuideTip === "function") {
              LB.showGuideTip("存档已保存", "点右上角「···」收藏合集，下次回来接着巡游");
            }
          } catch (e) {
            showToast("存档写入失败");
          }
        });
        btns.appendChild(bSave);

        if (raw) {
          var bLoad = document.createElement("button");
          bLoad.type = "button";
          bLoad.className = "slot-btn";
          bLoad.textContent = "读取";
          bindFastTap(bLoad, function () {
            try {
              var snapRaw = localStorage.getItem(SAVE_PREFIX + slotId);
              if (snapRaw && World.importState(snapRaw)) {
                Renderer.render();
                syncCityUI(true);
                syncHudFromState();
                var sheet = $("set-sheet");
                if (sheet) sheet.hidden = true;
                showToast("已读取存档 " + slotId);
              }
            } catch (e) {
              showToast("读档失败");
            }
          });
          btns.appendChild(bLoad);
        }

        row.appendChild(meta);
        row.appendChild(btns);
        wrap.appendChild(row);
      })(s);
    }
  }

  function getLayoutOrientKey() {
    var app = $("app");
    var cw = (app && app.clientWidth) || (typeof window !== "undefined" ? window.innerWidth : 393) || 393;
    var ch = (app && app.clientHeight) || (typeof window !== "undefined" ? window.innerHeight : 852) || 852;
    return (isLandSim || cw > ch) ? "landscape" : "portrait";
  }

  function loadTouchLayouts() {
    try {
      var raw = localStorage.getItem(PREF_LAYOUT_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          customLayouts.portrait = (parsed.portrait && typeof parsed.portrait === "object") ? parsed.portrait : {};
          customLayouts.landscape = (parsed.landscape && typeof parsed.landscape === "object") ? parsed.landscape : {};
        }
      }
    } catch (e) {}
  }

  function saveTouchLayouts() {
    try {
      localStorage.setItem(PREF_LAYOUT_KEY, JSON.stringify(customLayouts));
    } catch (e) {}
  }

  function setHudCollapsed(collapsed) {
    hudCollapsed = !!collapsed;
    var topHud = $("top-hud");
    var revealBtn = $("btn-hud-reveal");
    var pickerBar = $("city-picker-bar");
    if (topHud) topHud.classList.toggle("is-hud-collapsed", hudCollapsed);
    if (revealBtn) revealBtn.hidden = !hudCollapsed;
    if (hudCollapsed && pickerBar) {
      cityPickerOpen = false;
      pickerBar.hidden = true;
    }
  }

  function scheduleAutoHideHud(delayMs) {
    if (autoHideTimer) clearTimeout(autoHideTimer);
    if (!autoHideHud) return;
    autoHideTimer = setTimeout(function () {
      var st = World ? World.state() : null;
      var recOn = Recorder && typeof Recorder.isRecording === "function" && Recorder.isRecording();
      if (st && st.mode === "playing" && !isAnyModalOpen() && !cityPickerOpen && !recOn) {
        setHudCollapsed(true);
      }
    }, delayMs || 1200);
  }

  function getLayoutBounds(el) {
    var app = $("app");
    var cw = (app && app.clientWidth) || 393;
    var ch = (app && app.clientHeight) || 852;
    var orient = getLayoutOrientKey();
    var ew = (el && el.offsetWidth) || 140;
    var eh = (el && el.offsetHeight) || 130;
    var minX = orient === "landscape" ? 72 : 8;
    var maxX = Math.max(minX, cw - ew - 8);
    var minY = orient === "landscape" ? 68 : 112;
    var maxY = Math.max(minY, ch - eh - (orient === "landscape" ? 10 : 52));
    return { minX: minX, maxX: maxX, minY: minY, maxY: maxY, cw: cw, ch: ch, ew: ew, eh: eh };
  }

  function applyOneControlLayout(el, pos) {
    if (!el) return;
    if (!pos || typeof pos.rx !== "number" || typeof pos.ry !== "number") {
      el.style.left = "";
      el.style.top = "";
      el.style.right = "";
      el.style.bottom = "";
      return;
    }
    var b = getLayoutBounds(el);
    var lx = b.minX + Math.max(0, Math.min(1, pos.rx)) * (b.maxX - b.minX);
    var ly = b.minY + Math.max(0, Math.min(1, pos.ry)) * (b.maxY - b.minY);
    el.style.left = Math.round(lx) + "px";
    el.style.top = Math.round(ly) + "px";
    el.style.right = "auto";
    el.style.bottom = "auto";
  }

  function applyTouchLayout() {
    var orient = getLayoutOrientKey();
    var bag = customLayouts[orient] || {};
    applyOneControlLayout($("touch-joystick"), bag.joy);
    applyOneControlLayout($("touch-ab-cluster"), bag.ab);
  }

  function enterLayoutEdit() {
    closeSettings();
    clearAllInputs();
    var st = World.state();
    layoutPrevPaused = (st.mode === "paused");
    if (st.mode === "playing") {
      World.setPaused(true);
    }
    isEditingLayout = true;
    var touchCtrl = $("touch-controls");
    var editBar = $("layout-edit-bar");
    var pauseOv = $("pause-overlay");
    var titleOv = $("title-overlay");
    if (touchCtrl) {
      touchCtrl.hidden = false;
      touchCtrl.classList.add("is-editing");
    }
    if (editBar) editBar.hidden = false;
    if (pauseOv) pauseOv.hidden = true;
    if (titleOv && st.mode === "title") titleOv.hidden = true;
    applyCtrlModeUI();
    applyTouchLayout();
    showToast("拖动摇杆或 B/A 按钮到顺手位置");
  }

  function exitLayoutEdit(save) {
    if (!isEditingLayout) return;
    isEditingLayout = false;
    if (save) {
      saveTouchLayouts();
      showToast("已保存当前按键布局");
    }
    var touchCtrl = $("touch-controls");
    var editBar = $("layout-edit-bar");
    var st = World.state();
    if (touchCtrl) {
      touchCtrl.classList.remove("is-editing");
      touchCtrl.hidden = !(st.mode === "playing" || st.mode === "clear");
    }
    if (editBar) editBar.hidden = true;
    var titleOv = $("title-overlay");
    if (titleOv) titleOv.hidden = st.mode !== "title";
    if (!layoutPrevPaused && st.mode === "paused") {
      World.setPaused(false);
    }
    lastMode = "";
    syncHudFromState();
  }

  function resetTouchLayout(onlyCurrentOrient) {
    if (onlyCurrentOrient) {
      customLayouts[getLayoutOrientKey()] = {};
    } else {
      customLayouts = { portrait: {}, landscape: {} };
    }
    saveTouchLayouts();
    applyTouchLayout();
    showToast("已恢复默认按键位置");
  }

  function applyCtrlModeUI() {
    var joy = $("touch-joystick");
    if (joy) {
      joy.hidden = (ctrlMode === "autorun");
    }
    var segBtns = document.querySelectorAll("#ctrl-mode-seg button");
    for (var i = 0; i < segBtns.length; i++) {
      segBtns[i].classList.toggle("is-on", segBtns[i].getAttribute("data-ctrl") === ctrlMode);
    }
  }

  function applyLandscapeSim(on) {
    isLandSim = !!on;
    var app = $("app");
    if (app) app.classList.toggle("is-land-sim", isLandSim);
    var btnO = $("btn-orient");
    if (btnO) btnO.textContent = isLandSim ? "竖屏" : "横屏";
    var btnTO = $("btn-title-orient");
    if (btnTO) btnTO.textContent = isLandSim ? "切回竖屏" : "切换横屏";
    if (typeof root.requestAnimationFrame === "function") {
      root.requestAnimationFrame(syncViewportSize);
    }
    if (typeof root.setTimeout === "function") {
      root.setTimeout(syncViewportSize, 40);
      root.setTimeout(syncViewportSize, 180);
    } else {
      syncViewportSize();
    }
  }

  function openSettings() {
    Audio.activate();
    clearAllInputs();
    renderCheatsList();
    renderSaveSlots();
    applyCtrlModeUI();
    var swSound = $("sw-sound");
    if (swSound) swSound.classList.toggle("is-on", !Audio.isMuted());
    var swVib = $("sw-vibrate");
    if (swVib) swVib.classList.toggle("is-on", vibrateEnabled);
    var swAutoHide = $("sw-autohide");
    if (swAutoHide) swAutoHide.classList.toggle("is-on", autoHideHud);
    var sheet = $("set-sheet");
    if (sheet) sheet.hidden = false;
  }

  function closeSettings() {
    var sheet = $("set-sheet");
    if (sheet) sheet.hidden = true;
  }

  function openResetConfirm() {
    var m = $("reset-confirm-modal");
    if (m) m.hidden = false;
  }

  function closeResetConfirm() {
    var m = $("reset-confirm-modal");
    if (m) m.hidden = true;
  }

  function doResetGame() {
    clearAllInputs();
    World.reset();
    Renderer.render();
    closeResetConfirm();
    closeSettings();
    lastCityIdx = -1;
    lastMode = "";
    lastSubmittedScore = -1;
    syncHudFromState();
    syncCityUI(false);
    if (!Audio.isMuted()) Audio.activate();
    showToast("已复位至初始巡游");
  }

  function renderBattleCard() {
    var cv = $("battle-card-canvas");
    if (!cv || !World) return "";
    var W = 720;
    var H = 960;
    cv.width = W;
    cv.height = H;
    var ctx = cv.getContext("2d");
    if (!ctx) return "";
    var st = World.state();
    var city = Cities.get(st.countryIdx);

    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#121826");
    bg.addColorStop(0.55, "#1e293b");
    bg.addColorStop(1, "#0f172a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "#e11d48";
    ctx.lineWidth = 4;
    ctx.strokeRect(28, 28, W - 56, H - 56);

    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 42px PingFang SC, sans-serif";
    ctx.fillText("马里奥中国城市巡游", W / 2, 100);
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 22px PingFang SC, sans-serif";
    ctx.fillText("3D 全屏巡游明信片 · 当前站：" + city.zh, W / 2, 142);

    var gameCv = Renderer.canvas();
    if (gameCv) {
      ctx.save();
      ctx.fillStyle = "#020617";
      ctx.fillRect(60, 174, 600, 430);
      var scale = Math.min(600 / gameCv.width, 430 / gameCv.height);
      var dw = gameCv.width * scale;
      var dh = gameCv.height * scale;
      ctx.drawImage(gameCv, 60 + (600 - dw) / 2, 174 + (430 - dh) / 2, dw, dh);
      ctx.strokeStyle = "rgba(255,255,255,0.28)";
      ctx.lineWidth = 2;
      ctx.strokeRect(60, 174, 600, 430);
      ctx.restore();
    }

    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fillRect(60, 634, 600, 150);
    ctx.strokeStyle = "rgba(56,189,248,0.45)";
    ctx.strokeRect(60, 634, 600, 150);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 22px PingFang SC, sans-serif";
    ctx.fillText("本局巡游总分", 180, 686);
    ctx.fillText("打卡中国名城", 540, 686);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 48px PingFang SC, monospace";
    ctx.fillText(String(st.score || 0), 180, 750);
    ctx.fillStyle = "#38bdf8";
    ctx.fillText(countVisited(st.visitedCountries) + " / 8 城", 540, 750);

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 26px PingFang SC, sans-serif";
    ctx.fillText("Alex 游戏百宝箱 · 八城实景与 124 BPM 民乐", W / 2, 868);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 18px PingFang SC, sans-serif";
    ctx.fillText("第 2 季城市筹备中（武汉/长沙/南京/青岛）", W / 2, 906);

    lastCardUrl = cv.toDataURL("image/png");
    return lastCardUrl;
  }

  function openBattleCardModal() {
    var url = renderBattleCard();
    var img = $("battle-card-preview");
    if (img && url) img.src = url;
    var modal = $("card-modal");
    if (modal) modal.hidden = false;
  }

  function saveOrPostBattleCard(mode) {
    if (!lastCardUrl) renderBattleCard();
    var mt = root.xhs && root.xhs.miniTool;
    var st = World.state();
    var city = Cities.get(st.countryIdx);

    function downloadFallback() {
      try {
        var a = document.createElement("a");
        a.href = lastCardUrl;
        a.download = "马里奥中国城市巡游-明信片.png";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } catch (e) {}
    }

    if (mode === "save") {
      if (mt && typeof mt.saveImageToPhotosAlbum === "function" && typeof mt.writeTempFile === "function") {
        var tmp = "";
        showToast("正在保存明信片到相册...");
        mt.writeTempFile({ data: lastCardUrl, suffix: ".png" }).then(function (r) {
          tmp = (r && (r.filePath || r.tempFilePath)) || "";
          return mt.saveImageToPhotosAlbum({ filePath: tmp });
        }).then(function () {
          showToast("巡游明信片已保存相册");
          if (LB && LB.showGuideTip) LB.showGuideTip("明信片已存相册", "点右上角「···」收藏合集，下次回来接着玩");
        }).catch(function () {
          downloadFallback();
          showToast("已生成巡游明信片");
        });
        return;
      }
      downloadFallback();
      showToast("已保存巡游明信片");
      return;
    }

    var title = ("3D马里奥打卡" + city.zh + "！拿下" + (st.score || 0) + "分").slice(0, 20);
    var content =
      "我在 3D 全屏版《马里奥中国城市巡游》打卡 " + countVisited(st.visitedCountries) +
      "/8 座中国名城，拿到 " + (st.score || 0) + " 分！分享给朋友看看谁的家乡最出片！\n\n#Alex游戏百宝箱 #马里奥中国城市巡游 #3D游戏 #小红书小工具";

    if (!mt || typeof mt.postNote !== "function" || typeof mt.writeTempFile !== "function") {
      downloadFallback();
      showToast("已生成 720x960 战绩明信片");
      return;
    }
    showToast("正在准备图文笔记...");
    mt.writeTempFile({ data: lastCardUrl, suffix: ".png" }).then(function (r) {
      var fp = (r && (r.filePath || r.tempFilePath)) || "";
      return mt.postNote({
        title: title,
        content: content,
        pageType: "photo_publish",
        mediaInfo: { image_resources: [{ url: fp }] }
      });
    }).then(function () {
      showToast("即将打开图文发布页");
    }).catch(function () {
      showToast("打开发布页失败，可先保存到相册");
    });
  }

  function setupTouchControls() {
    var joy = $("touch-joystick");
    var knob = $("joystick-knob");
    var abCluster = $("touch-ab-cluster");
    var btnJump = $("btn-touch-jump");
    var btnAct = $("btn-touch-action");

    function bindLayoutDrag(el, keyName) {
      if (!el) return;
      var dragPtrId = null;
      var startClientX = 0;
      var startClientY = 0;
      var startLeft = 0;
      var startTop = 0;

      el.addEventListener("pointerdown", function (ev) {
        if (!isEditingLayout) return;
        ev.preventDefault();
        ev.stopPropagation();
        dragPtrId = ev.pointerId;
        startClientX = ev.clientX;
        startClientY = ev.clientY;
        var b = getLayoutBounds(el);
        var curLeft = parseFloat(el.style.left);
        var curTop = parseFloat(el.style.top);
        if (isNaN(curLeft) || isNaN(curTop)) {
          if (keyName === "joy") {
            curLeft = b.minX;
            curTop = b.maxY - 34;
          } else {
            curLeft = b.maxX;
            curTop = b.maxY - 34;
          }
          curLeft = Math.max(b.minX, Math.min(b.maxX, curLeft));
          curTop = Math.max(b.minY, Math.min(b.maxY, curTop));
        }
        startLeft = curLeft;
        startTop = curTop;
        try { el.setPointerCapture(ev.pointerId); } catch (e) {}
      }, true);

      el.addEventListener("pointermove", function (ev) {
        if (!isEditingLayout || dragPtrId !== ev.pointerId) return;
        ev.preventDefault();
        ev.stopPropagation();
        var dx = isLandSim ? (ev.clientY - startClientY) : (ev.clientX - startClientX);
        var dy = isLandSim ? -(ev.clientX - startClientX) : (ev.clientY - startClientY);
        var b = getLayoutBounds(el);
        var nx = Math.max(b.minX, Math.min(b.maxX, startLeft + dx));
        var ny = Math.max(b.minY, Math.min(b.maxY, startTop + dy));
        el.style.left = Math.round(nx) + "px";
        el.style.top = Math.round(ny) + "px";
        el.style.right = "auto";
        el.style.bottom = "auto";
        var orient = getLayoutOrientKey();
        if (!customLayouts[orient]) customLayouts[orient] = {};
        customLayouts[orient][keyName] = {
          rx: b.maxX > b.minX ? (nx - b.minX) / (b.maxX - b.minX) : 0,
          ry: b.maxY > b.minY ? (ny - b.minY) / (b.maxY - b.minY) : 0
        };
      }, true);

      var stopDrag = function (ev) {
        if (dragPtrId !== ev.pointerId) return;
        dragPtrId = null;
      };
      el.addEventListener("pointerup", stopDrag, true);
      el.addEventListener("pointercancel", stopDrag, true);
      el.addEventListener("lostpointercapture", stopDrag, true);
    }

    bindLayoutDrag(joy, "joy");
    bindLayoutDrag(abCluster, "ab");

    function updateJoystickFromPoint(clientX, clientY) {
      if (!joy) return;
      var rect = joy.getBoundingClientRect();
      var cx = rect.left + rect.width * 0.5;
      var cy = rect.top + rect.height * 0.5;
      // 模拟横屏（顺时针旋转 90 度）下将屏幕偏移映射为局部摇杆向量
      var dx = isLandSim ? (clientY - cy) : (clientX - cx);
      var dy = isLandSim ? -(clientX - cx) : (clientY - cy);
      var maxR = 40;
      var dist = Math.sqrt(dx * dx + dy * dy) || 1;
      var clamped = Math.min(maxR, dist);
      var kx = (dx / dist) * clamped;
      var ky = (dy / dist) * clamped;
      if (knob) {
        knob.style.transform = "translate(" + kx.toFixed(1) + "px, " + ky.toFixed(1) + "px)";
      }
      var isLeft = dx < -13;
      var isRight = dx > 13;
      var isUp = dy < -20;
      var isDown = dy > 22;
      setJoyDirs(isUp, isDown, isLeft, isRight);
      World.setButton("left", isLeft);
      World.setButton("right", isRight);
      World.setButton("down", isDown);
    }

    function releaseJoystick() {
      joyPointerId = null;
      if (joy) joy.classList.remove("is-active");
      if (knob) knob.style.transform = "translate(0px, 0px)";
      setJoyDirs(false, false, false, false);
      World.setButton("left", !!keyState.ArrowLeft || !!keyState.KeyA);
      World.setButton("right", !!keyState.ArrowRight || !!keyState.KeyD);
      World.setButton("down", false);
    }

    if (joy) {
      joy.addEventListener("pointerdown", function (ev) {
        if (isEditingLayout) return;
        ev.preventDefault();
        Audio.activate();
        triggerBuzz(10);
        joyPointerId = ev.pointerId;
        joy.classList.add("is-active");
        try { joy.setPointerCapture(ev.pointerId); } catch (e) {}
        updateJoystickFromPoint(ev.clientX, ev.clientY);
      });
      joy.addEventListener("pointermove", function (ev) {
        if (isEditingLayout || joyPointerId !== ev.pointerId) return;
        updateJoystickFromPoint(ev.clientX, ev.clientY);
      });
      var onJoyEnd = function (ev) {
        if (joyPointerId !== ev.pointerId) return;
        releaseJoystick();
      };
      joy.addEventListener("pointerup", onJoyEnd);
      joy.addEventListener("pointercancel", onJoyEnd);
      joy.addEventListener("lostpointercapture", onJoyEnd);
    }

    function bindActionPad(el, ptrMap, btnName) {
      if (!el) return;
      el.addEventListener("pointerdown", function (ev) {
        if (isEditingLayout) return;
        ev.preventDefault();
        Audio.activate();
        triggerBuzz(12);
        ptrMap[ev.pointerId] = true;
        el.classList.add("is-pressed");
        World.setButton(btnName, true);
        try { el.setPointerCapture(ev.pointerId); } catch (e) {}
      });
      var onEnd = function (ev) {
        if (!ptrMap[ev.pointerId]) return;
        delete ptrMap[ev.pointerId];
        if (Object.keys(ptrMap).length === 0) {
          el.classList.remove("is-pressed");
          World.setButton(btnName, false);
        }
      };
      el.addEventListener("pointerup", onEnd);
      el.addEventListener("pointercancel", onEnd);
      el.addEventListener("lostpointercapture", onEnd);
    }

    bindActionPad(btnJump, jumpPointers, "b");
    bindActionPad(btnAct, actPointers, "a");
  }

  function setupKeyboard() {
    if (typeof window === "undefined" || typeof window.addEventListener !== "function") return;
    window.addEventListener("keydown", function (ev) {
      if (isAnyModalOpen()) return;
      var code = ev.code || ev.key;
      keyState[code] = true;
      Audio.activate();
      if (code === "ArrowLeft" || code === "KeyA") World.setButton("left", true);
      else if (code === "ArrowRight" || code === "KeyD") World.setButton("right", true);
      else if (code === "Space" || code === "ArrowUp" || code === "KeyW" || code === "KeyZ") World.setButton("b", true);
      else if (code === "ShiftLeft" || code === "ShiftRight" || code === "KeyX" || code === "KeyJ") World.setButton("a", true);
      else if (code === "KeyQ" || code === "KeyL") { World.switchCountry(-1); syncCityUI(true); }
      else if (code === "KeyE" || code === "KeyR") { World.switchCountry(1); syncCityUI(true); }
      else if (code === "Enter") {
        var st = World.state();
        if (st.mode === "title" || st.mode === "gameover") World.startNewGame();
        else if (st.mode === "playing") World.setPaused(true);
        else if (st.mode === "paused") World.setPaused(false);
      }
    });
    window.addEventListener("keyup", function (ev) {
      var code = ev.code || ev.key;
      delete keyState[code];
      if (code === "ArrowLeft" || code === "KeyA") World.setButton("left", false);
      else if (code === "ArrowRight" || code === "KeyD") World.setButton("right", false);
      else if (code === "Space" || code === "ArrowUp" || code === "KeyW" || code === "KeyZ") World.setButton("b", false);
      else if (code === "ShiftLeft" || code === "ShiftRight" || code === "KeyX" || code === "KeyJ") World.setButton("a", false);
    });
    window.addEventListener("blur", clearAllInputs);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", function () {
        if (document.hidden) clearAllInputs();
        else if (!Audio.isMuted()) Audio.activate();
      });
    }
    window.addEventListener("pageshow", function () {
      if (!Audio.isMuted()) Audio.activate();
    });
    window.addEventListener("resize", syncViewportSize);
    window.addEventListener("orientationchange", function () {
      if (typeof root.setTimeout === "function") {
        root.setTimeout(syncViewportSize, 80);
        root.setTimeout(syncViewportSize, 260);
      } else {
        syncViewportSize();
      }
    });
  }

  function setupRecording() {
    var recBtn = $("btn-record");
    var vidModal = $("video-modal");
    var vidEl = $("video-preview");
    var btnCloseVid = $("btn-close-video");
    var btnSaveVid = $("btn-save-video");
    var btnPostVid = $("btn-post-video");
    var lastRec = null;

    function updateRecBtn(text, on) {
      if (!recBtn) return;
      recBtn.textContent = text;
      recBtn.classList.toggle("is-recording", !!on);
    }

    if (recBtn) {
      bindFastTap(recBtn, function () {
        Audio.activate();
        if (!Recorder) return;
        if (Recorder.isRecording()) {
          Recorder.stop();
          return;
        }
        var ok = Recorder.start(Renderer.canvas(), {
          onStart: function () {
            updateRecBtn("停止 0s", true);
            showToast("开始 59 秒带音轨录屏");
          },
          onTick: function (elapsed) {
            var s = Math.floor(elapsed / 1000);
            updateRecBtn("停止 " + s + "s", true);
          },
          onFinish: function (res) {
            lastRec = res;
            updateRecBtn("录屏", false);
            if (vidEl && res.url) vidEl.src = res.url;
            if (vidModal) vidModal.hidden = false;
            showToast("录屏完成，可保存或发视频笔记");
          },
          onError: function (err) {
            updateRecBtn("录屏", false);
            showToast((err && err.message) || "录屏启动失败");
          }
        });
        if (!ok) updateRecBtn("录屏", false);
      });
    }

    if (btnCloseVid) {
      bindFastTap(btnCloseVid, function () {
        if (vidModal) vidModal.hidden = true;
      });
    }
    if (btnSaveVid) {
      bindFastTap(btnSaveVid, function () {
        if (!lastRec || !lastRec.blob) return;
        var a = document.createElement("a");
        a.href = lastRec.url;
        a.download = "mario-china-tour-59s.webm";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        showToast("已保存录屏视频");
      });
    }
    if (btnPostVid) {
      bindFastTap(btnPostVid, function () {
        if (!lastRec || !lastRec.blob || !Recorder) return;
        var st = World.state();
        var city = Cities.get(st.countryIdx);
        Recorder.postVideoNote(lastRec.blob, {
          secs: Math.max(1, Math.round(lastRec.durationMs / 1000)),
          cityName: city.zh,
          score: st.score || 0
        }, function (ok, msg) {
          showToast(msg);
        });
      });
    }
  }

  function frameLoop(now) {
    rafId = root.requestAnimationFrame(frameLoop);
    var st = World.state();
    if (!isAnyModalOpen() && st.mode !== "paused") {
      if (!lastTime) lastTime = now;
      var dt = Math.min(now - lastTime, 100);
      lastTime = now;
      accumulator += dt;
      var steps = 0;
      while (accumulator >= FRAME_MS && steps < 3) {
        World.stepFrame();
        accumulator -= FRAME_MS;
        steps++;
      }
      if (accumulator >= FRAME_MS) accumulator = 0;
      Renderer.render();
      syncHudFromState();
    } else {
      lastTime = now;
    }
  }

  function init() {
    try {
      var savedCtrl = localStorage.getItem(PREF_CTRL_KEY);
      if (savedCtrl === "autorun" || savedCtrl === "dual") ctrlMode = savedCtrl;
      var savedVib = localStorage.getItem(PREF_VIB_KEY);
      if (savedVib === "0") vibrateEnabled = false;
      var savedAutoHide = localStorage.getItem(PREF_AUTOHIDE_KEY);
      if (savedAutoHide === "1") autoHideHud = true;
    } catch (e) {}
    loadTouchLayouts();

    var stageCanvas = $("stage-canvas");
    Renderer.init(stageCanvas);
    syncViewportSize();
    World.boot();
    Renderer.render();
    buildCityUI();
    syncCityUI(false);
    syncHudFromState();
    applyCtrlModeUI();
    applyTouchLayout();

    if (LB && typeof LB.bindUI === "function") LB.bindUI();
    setupTouchControls();
    setupKeyboard();
    setupRecording();

    // 顶部城市名点击：切下一城或展开速选条
    var cityPill = $("btn-city-pill");
    var pickerBar = $("city-picker-bar");
    if (cityPill) {
      bindFastTap(cityPill, function () {
        Audio.activate();
        cityPickerOpen = !cityPickerOpen;
        if (pickerBar) pickerBar.hidden = !cityPickerOpen;
      });
    }

    // 标题页按钮
    var btnStart = $("btn-start-game");
    if (btnStart) {
      bindFastTap(btnStart, function () {
        Audio.activate();
        cityPickerOpen = false;
        if (pickerBar) pickerBar.hidden = true;
        World.startNewGame();
        syncHudFromState();
      });
    }
    var btnTitleRank = $("btn-title-rank");
    if (btnTitleRank) bindFastTap(btnTitleRank, function () { if (LB) LB.open("day"); });
    var btnTitleOrient = $("btn-title-orient");
    if (btnTitleOrient) bindFastTap(btnTitleOrient, function () { applyLandscapeSim(!isLandSim); });
    var btnTitleSet = $("btn-title-settings");
    if (btnTitleSet) bindFastTap(btnTitleSet, openSettings);
    var btnOrient = $("btn-orient");
    if (btnOrient) bindFastTap(btnOrient, function () { applyLandscapeSim(!isLandSim); });
    var btnPause = $("btn-pause");
    if (btnPause) {
      bindFastTap(btnPause, function () {
        var st = World.state();
        if (st.mode === "playing") {
          World.setPaused(true);
          clearAllInputs();
        } else if (st.mode === "paused") {
          World.setPaused(false);
        }
        syncHudFromState();
      });
    }
    if ($("btn-edit-layout")) bindFastTap($("btn-edit-layout"), enterLayoutEdit);
    if ($("btn-reset-layout")) bindFastTap($("btn-reset-layout"), function () { resetTouchLayout(true); });
    if ($("btn-layout-reset")) bindFastTap($("btn-layout-reset"), function () { resetTouchLayout(true); });
    if ($("btn-layout-done")) bindFastTap($("btn-layout-done"), function () { exitLayoutEdit(true); });
    if ($("btn-hud-hide")) bindFastTap($("btn-hud-hide"), function () { setHudCollapsed(true); });
    if ($("btn-hud-reveal")) bindFastTap($("btn-hud-reveal"), function () { setHudCollapsed(false); });
    if ($("sw-autohide")) {
      bindFastTap($("sw-autohide"), function () {
        autoHideHud = !autoHideHud;
        try { localStorage.setItem(PREF_AUTOHIDE_KEY, autoHideHud ? "1" : "0"); } catch (e) {}
        $("sw-autohide").classList.toggle("is-on", autoHideHud);
        if (!autoHideHud) setHudCollapsed(false);
        showToast(autoHideHud ? "已开启游玩自动隐栏" : "已关闭自动隐栏");
      });
    }

    // 引导与方案 A+ 名片
    var openGuideModal = function () {
      var m = $("guide-modal");
      if (m) m.hidden = false;
    };
    var closeGuideModal = function () {
      var m = $("guide-modal");
      if (m) m.hidden = true;
    };
    if ($("title-brand-card")) bindFastTap($("title-brand-card"), openGuideModal);
    if ($("over-brand-card")) bindFastTap($("over-brand-card"), openGuideModal);
    if ($("btn-close-guide-modal")) bindFastTap($("btn-close-guide-modal"), closeGuideModal);
    if ($("btn-ack-guide-modal")) bindFastTap($("btn-ack-guide-modal"), closeGuideModal);

    // 暂停与结算按钮
    if ($("btn-resume-game")) bindFastTap($("btn-resume-game"), function () { World.setPaused(false); syncHudFromState(); });
    if ($("btn-pause-settings")) bindFastTap($("btn-pause-settings"), openSettings);
    if ($("btn-pause-restart")) bindFastTap($("btn-pause-restart"), function () { World.startNewGame(); syncHudFromState(); });
    if ($("btn-free-continue")) {
      bindFastTap($("btn-free-continue"), function () {
        Audio.activate();
        if (World.continueGame && World.continueGame()) {
          syncHudFromState();
          showToast("续关成功，保留进度继续巡游");
        }
      });
    }
    if ($("btn-restart-game")) bindFastTap($("btn-restart-game"), function () { World.startNewGame(); syncHudFromState(); });
    if ($("btn-battle-card")) bindFastTap($("btn-battle-card"), openBattleCardModal);
    if ($("btn-close-card")) bindFastTap($("btn-close-card"), function () { if ($("card-modal")) $("card-modal").hidden = true; });
    if ($("btn-save-battle-card")) bindFastTap($("btn-save-battle-card"), function () { saveOrPostBattleCard("save"); });
    if ($("btn-post-battle-card")) bindFastTap($("btn-post-battle-card"), function () { saveOrPostBattleCard("post"); });

    // 设置弹窗交互
    if ($("btn-settings")) bindFastTap($("btn-settings"), openSettings);
    if ($("btn-close-set")) bindFastTap($("btn-close-set"), closeSettings);
    if ($("sw-sound")) {
      bindFastTap($("sw-sound"), function () {
        var nextMute = !Audio.isMuted();
        Audio.setMute(nextMute);
        if (!nextMute) Audio.activate();
        $("sw-sound").classList.toggle("is-on", !nextMute);
        showToast(nextMute ? "已关闭游戏声音" : "已开启八城民乐音效");
      });
    }
    if ($("sw-vibrate")) {
      bindFastTap($("sw-vibrate"), function () {
        vibrateEnabled = !vibrateEnabled;
        try { localStorage.setItem(PREF_VIB_KEY, vibrateEnabled ? "1" : "0"); } catch (e) {}
        $("sw-vibrate").classList.toggle("is-on", vibrateEnabled);
      });
    }
    var segBtns = document.querySelectorAll("#ctrl-mode-seg button");
    for (var i = 0; i < segBtns.length; i++) {
      (function (b) {
        bindFastTap(b, function () {
          ctrlMode = b.getAttribute("data-ctrl") === "autorun" ? "autorun" : "dual";
          try { localStorage.setItem(PREF_CTRL_KEY, ctrlMode); } catch (e) {}
          clearAllInputs();
          applyCtrlModeUI();
          showToast(ctrlMode === "autorun" ? "已切为单手自动向前跑" : "已切为经典左右 + 跳跃");
        });
      })(segBtns[i]);
    }
    if ($("btn-reset-game")) bindFastTap($("btn-reset-game"), openResetConfirm);
    if ($("btn-close-reset-confirm")) bindFastTap($("btn-close-reset-confirm"), closeResetConfirm);
    if ($("btn-cancel-reset")) bindFastTap($("btn-cancel-reset"), closeResetConfirm);
    if ($("btn-confirm-reset")) bindFastTap($("btn-confirm-reset"), doResetGame);

    if (typeof root.requestAnimationFrame === "function") {
      rafId = root.requestAnimationFrame(frameLoop);
    }
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }

  root.MCT_GAME = {
    init: init,
    stepOneFrame: function () { World.stepFrame(); Renderer.render(); },
    openSettings: openSettings,
    openResetConfirm: openResetConfirm,
    doResetGame: doResetGame,
    setCtrlMode: function (m) { ctrlMode = m === "autorun" ? "autorun" : "dual"; applyCtrlModeUI(); },
    getCtrlMode: function () { return ctrlMode; },
    setLandscape: applyLandscapeSim,
    isLandscape: function () { return isLandSim; },
    clearAllInputs: clearAllInputs
  };
})(typeof window !== "undefined" ? window : global);
