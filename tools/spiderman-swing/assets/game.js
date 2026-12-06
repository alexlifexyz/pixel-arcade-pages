(function (root) {
  'use strict';

  var App = (root.SpiderSwingApp = root.SpiderSwingApp || {});
  var Sound = App.Sound;
  var Nudge = App.Nudge;
  var Config = App.Config || {};
  var Physics = App.Physics;
  var Renderer = App.Renderer;
  var Suits = App.Suits;
  var Leaderboard = App.Leaderboard;
  var bridge = root.xhsBridge;

  var BEST_METERS_KEY = 'spiderman_swing_best_meters_v1';
  var CAREER_KEY = 'spiderman_swing_career_v2';
  var SAVES_KEY = 'spiderman_swing_saves_v2';
  var ORIENT_KEY = 'spiderman_swing_land_v1';

  var canvas = null;
  var ctx = null;
  var recCanvas = null;
  var recCtx = null;
  var recVideoTrack = null;
  var scoreCanvas = null;
  var engine = null;
  var dpr = 1;
  var canvasW = 393;
  var canvasH = 852;
  var isLandSim = false;
  var lastTs = 0;
  var running = true;
  var bestMeters = 0;
  var latestSummary = null;
  var lastLivesRendered = -1;

  var career = {
    bestMeters: 0,
    totalMeters: 0,
    gamesPlayed: 0,
    totalEnemies: 0,
    totalBlackHoles: 0,
    totalPerfects: 0,
    selectedSuit: 'classic'
  };

  var saveSlots = [null, null, null];

  // 59 秒倒计时录屏状态
  var recorder = null;
  var recChunks = [];
  var recBytes = 0;
  var recTimer = null;
  var recTickTimer = null;
  var recStopFallbackTimer = null;
  var recPublishGuardTimer = null;
  var recStartAt = 0;
  var recBusy = false;
  var recStopping = false;
  var recMimeUsed = '';
  var recStream = null;
  var lastTempPath = '';

  function $(id) {
    return typeof document !== 'undefined' ? document.getElementById(id) : null;
  }

  function storageGet(key) {
    if (bridge && typeof bridge.getItem === 'function') {
      var v = bridge.getItem(key);
      if (v !== undefined && v !== null && v !== '') return v;
    }
    try {
      return localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }

  function storageSet(key, val) {
    if (bridge && typeof bridge.setItem === 'function') {
      try { bridge.setItem(key, val); } catch (e) {}
    }
    try {
      localStorage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
    } catch (e) {}
  }

  function bindFastTap(el, handler) {
    if (!el || typeof handler !== 'function') return;
    var lastTime = 0;
    var lastTouchAt = 0;
    var startX = 0;
    var startY = 0;
    var moved = false;

    el.addEventListener('pointerdown', function (ev) {
      ev.stopPropagation();
    }, { passive: true });

    el.addEventListener('touchstart', function (ev) {
      ev.stopPropagation();
      moved = false;
      if (ev.touches && ev.touches[0]) {
        startX = ev.touches[0].clientX;
        startY = ev.touches[0].clientY;
      }
    }, { passive: true });

    el.addEventListener('touchmove', function (ev) {
      if (ev.touches && ev.touches[0]) {
        var dx = ev.touches[0].clientX - startX;
        var dy = ev.touches[0].clientY - startY;
        if (dx * dx + dy * dy > 484) moved = true;
      }
    }, { passive: true });

    function trigger(ev) {
      var now = Date.now();
      if (ev) {
        ev.stopPropagation();
        if (ev.type === 'touchend') {
          if (moved) return;
          lastTouchAt = now;
          if (ev.cancelable) ev.preventDefault();
        } else if (ev.type === 'click') {
          // 拦截真机 WebView 在 touchend 后 300~500ms 补发的合成幽灵 click
          if (now - lastTouchAt < 650) return;
        }
      }
      if (now - lastTime < 260) return;
      lastTime = now;
      handler(ev);
    }

    el.addEventListener('touchend', trigger, { passive: false });
    el.addEventListener('click', trigger);
  }

  App.bindFastTap = bindFastTap;

  function computeTopInsetFromWindowInfo(info) {
    if (!info || typeof info !== 'object') return 60;
    var safeTop = (info.safeArea && Number(info.safeArea.top)) || Number(info.statusBarHeight) || 0;
    var maxMenuBottom = 0;
    var mb = info.menuButtons;
    if (mb && typeof mb === 'object') {
      var keys = Object.keys(mb);
      for (var i = 0; i < keys.length; i++) {
        var btn = mb[keys[i]];
        if (btn && typeof btn.bottom === 'number' && btn.bottom > maxMenuBottom) {
          maxMenuBottom = btn.bottom;
        }
      }
    }
    return Math.ceil(Math.max(60, safeTop + 52, maxMenuBottom + 10));
  }

  function applyTopSafeInset() {
    if (!bridge || typeof bridge.windowInfo !== 'function') return;
    bridge.windowInfo(function (info) {
      if (!info) return;
      var inset = computeTopInsetFromWindowInfo(info);
      if (typeof document !== 'undefined' && document.documentElement) {
        document.documentElement.style.setProperty('--xhs-top-inset', inset + 'px');
      }
    });
  }

  function isAnyModalOpen() {
    var ids = ['modal-gameover', 'modal-leaderboard', 'modal-pause', 'modal-suits'];
    for (var i = 0; i < ids.length; i++) {
      var el = $(ids[i]);
      if (el && el.classList.contains('open')) return true;
    }
    return false;
  }

  function syncPauseState() {
    if (!engine) return;
    var shouldPause = isAnyModalOpen();
    engine.setPaused(shouldPause);
    if (shouldPause) {
      Sound.silenceWind();
      if (typeof Sound.stopHyperPulse === 'function') Sound.stopHyperPulse();
    }
  }

  function showToast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(function () {
      el.classList.remove('show');
    }, 2100);
  }

  function vibrate(type) {
    try {
      if (bridge && typeof bridge.vibrate === 'function') {
        bridge.vibrate(type || 'light');
      }
    } catch (e) {}
  }

  function loadCareerAndSaves() {
    var bestRaw = storageGet(BEST_METERS_KEY);
    if (bestRaw) bestMeters = Math.max(0, Number(bestRaw) || 0);

    var careerRaw = storageGet(CAREER_KEY);
    if (careerRaw) {
      try {
        var cObj = typeof careerRaw === 'string' ? JSON.parse(careerRaw) : careerRaw;
        if (cObj && typeof cObj === 'object') {
          career.bestMeters = Math.max(bestMeters, Number(cObj.bestMeters) || 0);
          career.totalMeters = Number(cObj.totalMeters) || 0;
          career.gamesPlayed = Number(cObj.gamesPlayed) || 0;
          career.totalEnemies = Number(cObj.totalEnemies) || 0;
          career.totalBlackHoles = Number(cObj.totalBlackHoles) || 0;
          career.totalPerfects = Number(cObj.totalPerfects) || 0;
          career.selectedSuit = cObj.selectedSuit || 'classic';
        }
      } catch (e) {}
    }
    bestMeters = Math.max(bestMeters, career.bestMeters);

    var savesRaw = storageGet(SAVES_KEY);
    if (savesRaw) {
      try {
        var sArr = typeof savesRaw === 'string' ? JSON.parse(savesRaw) : savesRaw;
        if (Array.isArray(sArr)) {
          for (var i = 0; i < 3; i++) {
            saveSlots[i] = sArr[i] && typeof sArr[i] === 'object' ? sArr[i] : null;
          }
        }
      } catch (e) {}
    }

    var el = $('hud-best-meters');
    if (el) el.textContent = bestMeters;
    refreshReadyLoadButton();
  }

  function persistCareer() {
    career.bestMeters = Math.max(career.bestMeters, bestMeters);
    storageSet(BEST_METERS_KEY, bestMeters);
    storageSet(CAREER_KEY, JSON.stringify(career));
    var el = $('hud-best-meters');
    if (el) el.textContent = bestMeters;
  }

  function persistSaves() {
    storageSet(SAVES_KEY, JSON.stringify(saveSlots));
    refreshReadyLoadButton();
  }

  function getLatestSaveSlotIndex() {
    var latestIdx = -1;
    var latestTs = -1;
    for (var i = 0; i < saveSlots.length; i++) {
      var s = saveSlots[i];
      if (s && (s.savedAt || 0) > latestTs) {
        latestTs = s.savedAt || 0;
        latestIdx = i;
      }
    }
    return latestIdx;
  }

  function refreshReadyLoadButton() {
    var btn = $('btn-ready-load');
    if (!btn) return;
    var idx = getLatestSaveSlotIndex();
    if (idx >= 0 && saveSlots[idx]) {
      btn.style.display = 'inline-block';
      btn.textContent = '继续存档 (' + (saveSlots[idx].distanceMeters || 0) + '米)';
    } else {
      btn.style.display = 'none';
    }
  }

  function saveBestRecord(meters) {
    bestMeters = Math.max(bestMeters, Math.round(Number(meters) || 0));
    persistCareer();
  }

  function getUnlockedSuitMap() {
    var map = {};
    if (!Suits || !Suits.list) return map;
    for (var i = 0; i < Suits.list.length; i++) {
      var s = Suits.list[i];
      map[s.id] = !!s.checkUnlock(career);
    }
    return map;
  }

  function calcWorldScale(w, h) {
    var base = h / Physics.WORLD_H;
    return w > h ? Math.max(base, 0.72) : base;
  }

  function resizeCanvas() {
    if (!canvas) return;
    // 录屏期间严禁改写 canvas 宽高，防止直接打断 MediaRecorder 视频流
    if (recorder || recStopping) return;
    var rawW = Math.max(300, window.innerWidth);
    var rawH = Math.max(300, window.innerHeight);
    if (isLandSim) {
      canvasW = Math.max(480, rawH);
      canvasH = Math.max(300, rawW);
    } else {
      canvasW = rawW;
      canvasH = Math.max(480, rawH);
    }
    dpr = Math.min(2, window.devicePixelRatio || 1);
    var pxW = Math.floor(canvasW * dpr);
    var pxH = Math.floor(canvasH * dpr);
    // 偶数字节对齐以兼容移动端 MP4 录屏编码器
    canvas.width = pxW - (pxW % 2);
    canvas.height = pxH - (pxH % 2);
    ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (engine) {
      var worldScale = calcWorldScale(canvasW, canvasH);
      engine.setViewport(canvasW / worldScale, canvasH / worldScale);
    }
  }

  function applyLandscapeSim(on, silent) {
    if (recorder || recStopping) {
      showToast('正在录屏中，请先停止录屏再切换横竖屏');
      return;
    }
    isLandSim = !!on;
    var app = $('app-container');
    if (app) app.classList.toggle('is-land-sim', isLandSim);
    var btnO = $('btn-orient');
    if (btnO) btnO.textContent = isLandSim ? '竖屏' : '横屏';
    storageSet(ORIENT_KEY, isLandSim ? '1' : '0');
    resizeCanvas();
    if (!silent) {
      showToast(isLandSim ? '已切换横屏宽视野' : '已切回竖屏模式');
    }
  }

  function renderLivesIcons(lives, maxLives) {
    var el = $('hud-lives');
    if (!el) return;
    if (lastLivesRendered === lives) return;
    lastLivesRendered = lives;
    var html = '';
    var showCount = Math.max(3, Math.min(maxLives || 5, Math.max(lives, 3)));
    for (var i = 0; i < showCount; i++) {
      var active = i < lives;
      html +=
        '<svg class="life-heart' + (active ? '' : ' lost') + '" viewBox="0 0 24 24" aria-hidden="true">' +
        '<path fill="' + (active ? '#F43F5E' : '#475569') + '" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>' +
        '</svg>';
    }
    el.innerHTML = html;
  }

  function renderSaveSlotsUI() {
    var listEl = $('save-slots-list');
    if (!listEl) return;
    var html = '';
    for (var i = 0; i < 3; i++) {
      var slot = saveSlots[i];
      var meta = '空槽位 · 可保存当前进度';
      if (slot) {
        var dt = new Date(slot.savedAt || Date.now());
        var hm = String(dt.getHours()).padStart(2, '0') + ':' + String(dt.getMinutes()).padStart(2, '0');
        var biomeIdx = Physics.getBiomeIndex ? Physics.getBiomeIndex(slot.distanceMeters) : 0;
        var biomeName = (Physics.BIOME_NAMES && Physics.BIOME_NAMES[biomeIdx]) || '摩天都市';
        meta = (slot.distanceMeters || 0) + '米 · ' + biomeName + ' · 生命' + (slot.lives || 3) + ' · ' + hm;
      }
      html +=
        '<div class="save-slot-row">' +
        '<div class="save-slot-info">' +
        '<div class="save-slot-name">存档槽 ' + (i + 1) + '</div>' +
        '<div class="save-slot-meta">' + meta + '</div>' +
        '</div>' +
        '<div class="save-slot-btns">' +
        '<button type="button" class="slot-btn" data-save-slot="' + i + '">保存</button>' +
        (slot ? '<button type="button" class="slot-btn slot-btn-load" data-load-slot="' + i + '">读取</button>' : '') +
        '</div>' +
        '</div>';
    }
    listEl.innerHTML = html;

    var saveBtns = listEl.querySelectorAll('[data-save-slot]');
    for (var sb = 0; sb < saveBtns.length; sb++) {
      (function (btn) {
        bindFastTap(btn, function () {
          var idx = Number(btn.getAttribute('data-save-slot'));
          saveToSlot(idx);
        });
      })(saveBtns[sb]);
    }
    var loadBtns = listEl.querySelectorAll('[data-load-slot]');
    for (var lb = 0; lb < loadBtns.length; lb++) {
      (function (btn) {
        bindFastTap(btn, function () {
          var idx = Number(btn.getAttribute('data-load-slot'));
          loadFromSlot(idx);
        });
      })(loadBtns[lb]);
    }
  }

  function saveToSlot(idx) {
    if (!engine) return;
    if (engine.state.phase === 'falling' || engine.state.phase === 'gameover') {
      showToast('本局已结束，无法保存进度');
      return;
    }
    var prog = engine.exportProgress();
    saveSlots[idx] = prog;
    persistSaves();
    renderSaveSlotsUI();
    Sound.playClick();
    showToast('已保存至存档槽 ' + (idx + 1) + '（' + prog.distanceMeters + '米）');
  }

  function loadFromSlot(idx) {
    var slot = saveSlots[idx];
    if (!slot || !engine) {
      showToast('该槽位暂无存档');
      return;
    }
    closeAllOverlayModals();
    var guideWrap = $('hud-guide-wrap');
    if (guideWrap) guideWrap.style.display = 'none';
    if (engine.importProgress(slot)) {
      var suitObj = Suits && Suits.getById ? Suits.getById(engine.state.suitId) : null;
      if (suitObj) career.selectedSuit = suitObj.id;
      lastLivesRendered = -1;
      syncPauseState();
      Sound.unlock();
      Sound.playClick();
      showToast('已恢复存档（' + (slot.distanceMeters || 0) + '米）');
    }
  }

  function renderSuitsUI() {
    var gridEl = $('suits-grid');
    if (!gridEl || !Suits || !Suits.list) return;
    var unlockedMap = getUnlockedSuitMap();
    var currentSuitId = (engine && engine.state.suitId) || career.selectedSuit || 'classic';
    var html = '';
    for (var i = 0; i < Suits.list.length; i++) {
      var s = Suits.list[i];
      var unlocked = !!unlockedMap[s.id];
      var equipped = s.id === currentSuitId;
      var swatchBg = 'linear-gradient(135deg, ' + s.head + ' 0%, ' + s.waist + ' 100%)';
      var btnCls = 'suit-action-btn' + (equipped ? ' is-equipped' : (unlocked ? '' : ' is-locked'));
      var btnTxt = equipped ? '穿戴中' : (unlocked ? '穿戴' : '未解锁');
      var desc = unlocked ? ('状态：' + s.progressText(career)) : ('条件：' + s.unlockDesc + '（' + s.progressText(career) + '）');
      html +=
        '<div class="suit-card' + (equipped ? ' is-equipped' : '') + '">' +
        '<div class="suit-swatch" style="background:' + swatchBg + ';"></div>' +
        '<div class="suit-info">' +
        '<div class="suit-name-row"><span class="suit-name">' + s.name + '</span><span class="suit-tag">' + s.tag + '</span></div>' +
        '<div class="suit-desc">' + desc + '</div>' +
        '</div>' +
        '<button type="button" class="' + btnCls + '" data-suit-id="' + s.id + '">' + btnTxt + '</button>' +
        '</div>';
    }
    gridEl.innerHTML = html;

    var btns = gridEl.querySelectorAll('[data-suit-id]');
    for (var b = 0; b < btns.length; b++) {
      (function (btn) {
        bindFastTap(btn, function () {
          var sid = btn.getAttribute('data-suit-id');
          var uMap = getUnlockedSuitMap();
          var suit = Suits.getById(sid);
          if (!uMap[sid]) {
            showToast('尚未解锁：' + suit.unlockDesc);
            return;
          }
          career.selectedSuit = sid;
          persistCareer();
          if (engine) engine.setSuit(sid);
          Sound.playClick();
          renderSuitsUI();
          showToast('已切换战衣：' + suit.name);
        });
      })(btns[b]);
    }
  }

  function openPauseModal() {
    var modal = $('modal-pause');
    if (!modal || !engine) return;
    if (engine.state.phase === 'gameover' || engine.state.phase === 'falling') return;
    var st = engine.state;
    var mEl = $('pause-meters');
    if (mEl) mEl.textContent = st.distanceMeters + ' 米';
    var bEl = $('pause-biome');
    if (bEl && Physics.BIOME_NAMES) {
      bEl.textContent = Physics.BIOME_NAMES[engine.getBiomeIndex()] || '霓虹摩天都市';
    }
    var sEl = $('pause-suit');
    if (sEl && Suits) {
      sEl.textContent = Suits.getById(st.suitId).name;
    }
    renderSaveSlotsUI();
    modal.classList.add('open');
    syncPauseState();
  }

  function closePauseModal() {
    var modal = $('modal-pause');
    if (modal) modal.classList.remove('open');
    syncPauseState();
  }

  function openSuitsModal() {
    var modal = $('modal-suits');
    if (!modal) return;
    renderSuitsUI();
    modal.classList.add('open');
    syncPauseState();
  }

  function closeSuitsModal() {
    var modal = $('modal-suits');
    if (modal) modal.classList.remove('open');
    syncPauseState();
  }

  function closeAllOverlayModals() {
    var ids = ['modal-gameover', 'modal-pause', 'modal-suits'];
    for (var i = 0; i < ids.length; i++) {
      var m = $(ids[i]);
      if (m) m.classList.remove('open');
    }
    if (Leaderboard && typeof Leaderboard.close === 'function') Leaderboard.close();
  }

  function handleEngineEvents(events) {
    if (!events || events.length === 0) return;
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      var type = ev.type;
      var data = ev.data || {};

      if (type === 'game_start') {
        var guideWrap = $('hud-guide-wrap');
        if (guideWrap) guideWrap.style.display = 'none';
        Sound.unlock();
      } else if (type === 'web_shoot') {
        Sound.playWebShoot();
      } else if (type === 'perfect_release') {
        Sound.playRelease(true, data.combo);
        if (data.justEnteredHyper) Sound.playHyperEnter();
        vibrate(data.hyperMode ? 'heavy' : 'medium');
      } else if (type === 'normal_release') {
        Sound.playRelease(false, 0);
      } else if (type === 'ring_boost') {
        Sound.playRingBoost();
        if (data.justEnteredHyper) Sound.playHyperEnter();
        vibrate('light');
      } else if (type === 'drone_stomp') {
        Sound.playDroneStomp();
        vibrate('medium');
      } else if (type === 'drone_bump') {
        vibrate('heavy');
      } else if (type === 'web_wrap_hit') {
        if (typeof Sound.playWebWrap === 'function') Sound.playWebWrap();
        vibrate('medium');
      } else if (type === 'web_wrap_miss') {
        Sound.playClick();
      } else if (type === 'hazard_hit') {
        if (typeof Sound.playHazardHit === 'function') Sound.playHazardHit();
        vibrate('heavy');
      } else if (type === 'blackhole_spawn') {
        showToast('连续 15 次荡丝达成！时空黑洞出现在前方');
        Sound.playHyperEnter();
      } else if (type === 'blackhole_enter') {
        if (typeof Sound.playBlackHole === 'function') Sound.playBlackHole();
        vibrate('heavy');
      } else if (type === 'enemy_fire') {
        Sound.playClick();
      } else if (type === 'blackhole_exit') {
        Sound.playRingBoost();
        vibrate('medium');
      } else if (type === 'milestone') {
        if (typeof Sound.playMilestone === 'function') Sound.playMilestone(!!data.isSuper);
        vibrate(data.isSuper ? 'heavy' : 'medium');
      } else if (type === 'life_rescue') {
        if (typeof Sound.playLifeRescue === 'function') Sound.playLifeRescue();
        vibrate('heavy');
      } else if (type === 'bridge_pass') {
        Sound.playBridgePass();
      } else if (type === 'dive_ultimate') {
        if (typeof Sound.playDiveUltimate === 'function') Sound.playDiveUltimate();
        vibrate('heavy');
      } else if (type === 'dive_pullup') {
        Sound.playRelease(true, 5);
        vibrate('medium');
      } else if (type === 'fall') {
        Sound.playFall();
      } else if (type === 'gameover') {
        handleGameOver(data);
      }
    }
  }

  function updateHud() {
    var st = engine.state;
    var metersEl = $('hud-meters');
    if (metersEl) {
      metersEl.textContent = st.distanceMeters;
      metersEl.classList.toggle('is-penalty', st.knockbackTimer > 0);
    }

    var maxEl = $('hud-run-max');
    if (maxEl) maxEl.textContent = Math.max(st.distanceMeters, st.maxMeters);

    var biomeEl = $('hud-biome');
    if (biomeEl && Physics.BIOME_NAMES) {
      biomeEl.textContent = Physics.BIOME_NAMES[engine.getBiomeIndex()] || '霓虹摩天都市';
    }

    renderLivesIcons(st.lives, st.maxLives);

    var streakReq = (engine && engine.BLACKHOLE_STREAK_REQ) || 15;
    var streakEl = $('hud-streak');
    if (streakEl) {
      streakEl.textContent = '黑洞 ' + (st.swingStreak || 0) + '/' + streakReq;
      streakEl.classList.toggle('is-near', (st.swingStreak || 0) >= streakReq - 3);
    }

    var doubleEl = $('hud-double');
    if (doubleEl) {
      if (st.doubleScoreTimer > 0) {
        doubleEl.style.display = 'inline-block';
        doubleEl.textContent = 'x' + st.doubleScoreFactor + '狂飙';
      } else if ((st.noFallStreak || 0) >= 14) {
        doubleEl.style.display = 'inline-block';
        doubleEl.textContent = '连荡品质x2';
      } else {
        doubleEl.style.display = 'none';
      }
    }

    var comboEl = $('hud-combo');
    if (comboEl) {
      if (st.wormholeMode) {
        comboEl.style.display = 'inline-block';
        comboEl.className = 'hud-combo-badge hyper';
        comboEl.textContent = '时空穿梭 +' + (st.wormholeGainMeters || 1000) + '米!';
      } else if (st.diveMode) {
        comboEl.style.display = 'inline-block';
        comboEl.className = 'hud-combo-badge hyper';
        comboEl.textContent = '陨星俯冲 MAX!';
      } else if (st.combo >= 2) {
        comboEl.style.display = 'inline-block';
        if (st.hyperMode) {
          comboEl.className = 'hud-combo-badge hyper';
          comboEl.textContent = '超音速 x' + st.multiplier + ' 连击';
        } else {
          comboEl.className = 'hud-combo-badge';
          comboEl.textContent = 'PERFECT x' + st.multiplier;
        }
      } else {
        comboEl.style.display = 'none';
      }
    }

    var energyWrap = $('hud-energy');
    if (energyWrap) {
      var litCount = Math.min(5, Math.max(0, st.combo || 0));
      energyWrap.classList.toggle('active', litCount > 0 || !!st.diveMode || !!st.wormholeMode);
      energyWrap.classList.toggle('hyper', !!st.hyperMode || !!st.diveMode || !!st.wormholeMode);
      var segs = energyWrap.querySelectorAll('.energy-seg');
      for (var i = 0; i < segs.length; i++) {
        segs[i].classList.toggle('lit', i < litCount || !!st.diveMode || !!st.wormholeMode);
      }
      var eLabel = $('hud-energy-label');
      if (eLabel) {
        eLabel.textContent = st.wormholeMode ? 'WARP' : (st.diveMode ? 'DIVE' : (st.hyperMode ? 'HYPER' : ('x' + litCount)));
      }
    }

    var wrapBtn = $('btn-wrap');
    if (wrapBtn) {
      var hasTarget = !!engine.getWrappableTarget();
      wrapBtn.classList.toggle('has-target', hasTarget);
    }
  }

  function handleGameOver(summary) {
    latestSummary = summary;
    Sound.silenceWind();
    if (typeof Sound.stopHyperPulse === 'function') Sound.stopHyperPulse();
    if (typeof Sound.setBgmMood === 'function') Sound.setBgmMood('gameover');

    var prevUnlocked = getUnlockedSuitMap();

    var dist = Math.round(Number(summary.meters) || 0);
    var isNewRecord = dist > bestMeters && dist > 0;

    career.gamesPlayed += 1;
    career.totalMeters += dist;
    career.totalEnemies += (summary.dronesStomped || 0) + (summary.dronesWrapped || 0);
    career.totalBlackHoles += summary.blackHolesEntered || 0;
    career.totalPerfects += summary.perfectCount || 0;

    if (isNewRecord) {
      bestMeters = dist;
      Sound.playRecordNew();
    }
    persistCareer();

    var nowUnlocked = getUnlockedSuitMap();
    if (Suits && Suits.list) {
      for (var i = 0; i < Suits.list.length; i++) {
        var s = Suits.list[i];
        if (!prevUnlocked[s.id] && nowUnlocked[s.id]) {
          showToast('解锁新战衣：' + s.name + '！');
          break;
        }
      }
    }

    if (Leaderboard && typeof Leaderboard.submitDistance === 'function') {
      Leaderboard.submitDistance(dist);
    } else if (bridge && typeof bridge.submitScore === 'function' && dist > 0) {
      try { bridge.submitScore({ board: 1, score: dist }); } catch (e) {}
    }

    var modal = $('modal-gameover');
    if (!modal) return;

    var biomeEl = $('res-biome');
    if (biomeEl) biomeEl.textContent = summary.biomeName || '霓虹摩天都市';

    var titleEl = $('res-title');
    if (titleEl) titleEl.textContent = summary.titleName || '友善好邻居';

    var metersEl = $('res-meters');
    if (metersEl) metersEl.textContent = dist;

    var comboEl = $('res-combo');
    if (comboEl) comboEl.textContent = 'x' + (summary.maxCombo || 0);

    var dronesEl = $('res-drones');
    if (dronesEl) dronesEl.textContent = (summary.dronesWrapped || 0) + ' / ' + (summary.dronesStomped || 0);

    var ringsEl = $('res-rings');
    if (ringsEl) ringsEl.textContent = (summary.blackHolesEntered || 0) + ' / ' + (summary.ringsPassed || 0);

    var tagEl = $('res-record-tag');
    if (tagEl) {
      tagEl.style.display = isNewRecord ? 'inline-block' : 'none';
    }

    if (scoreCanvas && Renderer.renderScoreCard) {
      Renderer.renderScoreCard(scoreCanvas, summary, bestMeters);
    }

    modal.classList.add('open');
    syncPauseState();
  }

  function restartGame() {
    closeAllOverlayModals();
    var guideWrap = $('hud-guide-wrap');
    if (guideWrap) guideWrap.style.display = 'flex';
    refreshReadyLoadButton();

    if (typeof Sound.stopHyperPulse === 'function') Sound.stopHyperPulse();
    if (typeof Sound.setBgmMood === 'function') Sound.setBgmMood('normal');
    if (engine) {
      var worldScale = calcWorldScale(canvasW, canvasH);
      engine.reset(canvasW / worldScale, canvasH / worldScale);
      engine.setSuit(career.selectedSuit || 'classic');
    }
    lastLivesRendered = -1;
    syncPauseState();
    Sound.unlock();
  }

  function writeTempFile(mt, dataUrl, suffix) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var ok = function (r) { if (!done) { done = true; resolve(r); } };
      var fail = function (e) { if (!done) { done = true; reject(e); } };
      try {
        var sfx = suffix || '.png';
        var req = { data: dataUrl, fileType: sfx, suffix: sfx, success: ok, fail: fail };
        var ret = mt.writeTempFile(req);
        if (ret && typeof ret.then === 'function') ret.then(ok, fail);
      } catch (err) {
        fail(err);
      }
    });
  }

  function callPostNote(mt, params) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var ok = function (r) { if (!done) { done = true; resolve(r); } };
      var fail = function (e) { if (!done) { done = true; reject(e); } };
      try {
        var req = Object.assign({}, params, { success: ok, fail: fail });
        var ret = mt.postNote(req);
        if (ret && typeof ret.then === 'function') ret.then(ok, fail);
        else if (!ret) ok();
      } catch (err) {
        fail(err);
      }
    });
  }

  function cleanupTempFile(mt, filePath) {
    if (!filePath || !mt) return;
    try {
      if (typeof mt.removeTempFile === 'function') {
        Promise.resolve(mt.removeTempFile({ filePath: filePath })).catch(function () {});
      } else if (typeof mt.removeSavedFile === 'function') {
        Promise.resolve(mt.removeSavedFile({ filePath: filePath })).catch(function () {});
      }
    } catch (e) {}
  }

  function downloadDataUrl(url, name) {
    try {
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast('已保存 ' + name);
    } catch (e) {
      showToast('保存失败，请直接截屏');
    }
  }

  function saveScoreCardImage() {
    if (!scoreCanvas) return;
    Sound.unlock();
    var summary = latestSummary || (engine ? engine.getSummary() : { meters: 0, titleName: '友善好邻居' });
    Renderer.renderScoreCard(scoreCanvas, summary, bestMeters);

    var url = scoreCanvas.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;

    if (mt && typeof mt.saveImageToPhotosAlbum === 'function' && typeof mt.writeTempFile === 'function') {
      var tempPath = '';
      showToast('正在保存战绩图到相册...');
      writeTempFile(mt, url, '.png')
        .then(function (r) {
          tempPath = (r && (r.filePath || r.tempFilePath)) || '';
          if (!tempPath) throw new Error('no-temp-file');
          return mt.saveImageToPhotosAlbum({ filePath: tempPath });
        })
        .then(
          function () {
            cleanupTempFile(mt, tempPath);
            showToast('战绩图已保存到相册');
            if (Nudge) Nudge.triggerRecordBubble(true);
          },
          function () {
            cleanupTempFile(mt, tempPath);
            showToast('保存失败，可以直接手机截屏哦');
          }
        );
      return;
    }

    downloadDataUrl(url, '蜘蛛侠城市荡丝战绩卡-' + summary.meters + '米.png');
    if (Nudge) Nudge.triggerRecordBubble(true);
  }

  function postScoreNote() {
    if (!scoreCanvas) return;
    Sound.unlock();
    var summary = latestSummary || (engine ? engine.getSummary() : { meters: 0, titleName: '友善好邻居' });
    Renderer.renderScoreCard(scoreCanvas, summary, bestMeters);

    var url = scoreCanvas.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;
    var title = ('高空荡丝冲到' + summary.meters + '米，穿越' + (summary.biomeName || '五大秘境')).slice(0, 20);
    var content =
      '刚刚在《蜘蛛侠：城市荡丝》飞到 ' +
      summary.meters +
      ' 米，抵达「' +
      (summary.biomeName || '霓虹摩天都市') +
      '」，荣获称号「' +
      summary.titleName +
      '」！\n\n不仅能单手射丝裹住无人机砸落，连荡十回合还会开启时空黑洞直接狂飙 5000 米，分享给朋友一起来比比谁能冲破两万米！\n\n' +
      '#小红书小工具 #Alex游戏百宝箱 #蜘蛛侠城市荡丝 #解压小游戏 #休闲动作';

    if (!mt || typeof mt.postNote !== 'function') {
      showToast('已生成高清战绩图，保存后可直接发小红书');
      downloadDataUrl(url, '蜘蛛侠城市荡丝战绩卡-' + summary.meters + '米.png');
      return;
    }

    function callPost(imgRef, cleanupPath) {
      return callPostNote(mt, {
        title: title,
        content: content,
        pageType: 'photo_publish',
        mediaInfo: { image_resources: [{ url: imgRef }] }
      }).then(function () {
        if (Sound && typeof Sound.markNeedRevive === 'function') Sound.markNeedRevive();
        showToast('即将打开图文发布页');
        if (cleanupPath) {
          setTimeout(function () {
            cleanupTempFile(mt, cleanupPath);
          }, 15000);
        }
      });
    }

    showToast('正在准备图文笔记...');
    if (typeof mt.writeTempFile === 'function') {
      var writtenPath = '';
      writeTempFile(mt, url, '.png')
        .then(function (r) {
          writtenPath = (r && (r.filePath || r.tempFilePath)) || '';
          if (!writtenPath) throw new Error('no-img-file');
          return callPost(writtenPath, writtenPath);
        })
        .catch(function () {
          if (writtenPath) cleanupTempFile(mt, writtenPath);
          return callPost(url, '').catch(function () {
            showToast('打开发布页失败，可先点保存战绩图');
          });
        });
    } else {
      callPost(url, '').catch(function () {
        showToast('打开发布页失败，可先点保存战绩图');
      });
    }
  }

  function recMime() {
    // 优先使用通用 video/mp4 或 Level 4.0，避免卡死在过老的 Level 3.0 (avc1.42E01E) 导致高分辨率丢帧
    var list = [
      'video/mp4',
      'video/mp4;codecs=avc1.640028,mp4a.40.2',
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4;codecs=avc1.42E01E',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    if (!root.MediaRecorder || typeof root.MediaRecorder.isTypeSupported !== 'function') return '';
    for (var i = 0; i < list.length; i++) {
      if (root.MediaRecorder.isTypeSupported(list[i])) return list[i];
    }
    return '';
  }

  // 创建并维护 16 像素对齐的 1x 轻量录屏专用画布（挂入 DOM 确保 WebKit 合成层持续刷新）
  function ensureRecCanvas() {
    if (typeof document === 'undefined') return null;
    if (!recCanvas) {
      recCanvas = document.createElement('canvas');
      recCanvas.id = 'rec-stage-canvas';
      recCanvas.setAttribute('aria-hidden', 'true');
      // 全尺寸 opacity:1 置于主屏 z-index:1 正下方，防止浏览器合成器因透明或微缩元素节流跳帧
      recCanvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;opacity:1;pointer-events:none;z-index:0;';
      var host = $('app-container') || document.body;
      if (host) host.appendChild(recCanvas);
    }
    var targetW = isLandSim ? 832 : 384;
    var targetH = isLandSim ? 384 : 832;
    if (recCanvas.width !== targetW || recCanvas.height !== targetH) {
      recCanvas.width = targetW;
      recCanvas.height = targetH;
    }
    if (!recCtx) {
      recCtx = recCanvas.getContext('2d');
    }
    return recCanvas;
  }

  function paintRecCanvasFrame() {
    if (!recCanvas || !recCtx || !engine || !Renderer) return;
    var rw = recCanvas.width;
    var rh = recCanvas.height;
    Renderer.drawStage(recCtx, engine, rw, rh);
    // 在视频成片左上角叠加简洁清晰的当前米数与生态水印
    var st = engine.state;
    var biomeName = (Physics.BIOME_NAMES && Physics.BIOME_NAMES[engine.getBiomeIndex()]) || '霓虹摩天都市';
    recCtx.save();
    recCtx.fillStyle = 'rgba(10, 14, 34, 0.72)';
    recCtx.fillRect(14, 14, 176, 48);
    recCtx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    recCtx.lineWidth = 1.5;
    recCtx.strokeRect(14, 14, 176, 48);
    recCtx.fillStyle = '#FFFFFF';
    recCtx.font = '900 20px -apple-system, sans-serif';
    recCtx.textAlign = 'left';
    recCtx.fillText((st.distanceMeters || 0) + ' 米', 24, 38);
    recCtx.fillStyle = '#7DD3FC';
    recCtx.font = '700 11px -apple-system, sans-serif';
    recCtx.fillText(biomeName, 24, 54);
    recCtx.restore();
    if (recVideoTrack && typeof recVideoTrack.requestFrame === 'function') {
      try { recVideoTrack.requestFrame(); } catch (e) {}
    }
  }

  function setRecBtn(label, active) {
    var btn = $('btn-record');
    var textEl = $('rec-btn-text');
    if (textEl) textEl.textContent = label;
    if (btn) btn.classList.toggle('rec-on', !!active);
  }

  function cleanupRecStream() {
    if (recStream && typeof recStream.getTracks === 'function') {
      var tracks = recStream.getTracks();
      for (var i = 0; i < tracks.length; i++) {
        // 仅停掉视频轨，防止杀掉 WebAudio 音频流导致返场失声
        if (tracks[i] && tracks[i].kind === 'video') {
          try { tracks[i].stop(); } catch (e) {}
        }
      }
    }
    recStream = null;
    recVideoTrack = null;
    if (Sound && typeof Sound.disconnectRecordingAudio === 'function') {
      Sound.disconnectRecordingAudio();
    }
  }

  function publishRecordedVideo(blob, secs) {
    recBusy = true;
    setRecBtn('处理中', false);
    var mt = root.xhs && root.xhs.miniTool;
    var doneFlag = false;
    var videoSuffix = (blob && blob.type && blob.type.indexOf('webm') >= 0 && blob.type.indexOf('mp4') < 0) ? '.webm' : '.mp4';
    if (recPublishGuardTimer) {
      clearTimeout(recPublishGuardTimer);
      recPublishGuardTimer = null;
    }
    var finish = function (msg) {
      if (doneFlag) return;
      doneFlag = true;
      if (recPublishGuardTimer) {
        clearTimeout(recPublishGuardTimer);
        recPublishGuardTimer = null;
      }
      recBusy = false;
      setRecBtn('录屏', false);
      resizeCanvas();
      if (msg) showToast(msg);
      scheduleAudioRevive();
    };
    recPublishGuardTimer = setTimeout(function () {
      finish('录屏已结束');
    }, 15000);

    // 保存最近一条录像供调试或校验
    var debugUrl = '';
    try { debugUrl = URL.createObjectURL(blob); } catch (e) {}
    App._lastRecordedVideo = { size: blob.size, type: blob.type, secs: secs, url: debugUrl };

    if (!mt || typeof mt.writeTempFile !== 'function' || typeof mt.postNote !== 'function') {
      finish('已录制 ' + secs + ' 秒视频');
      try {
        var objUrl = URL.createObjectURL(blob);
        downloadDataUrl(objUrl, '蜘蛛侠城市荡丝-' + secs + 's' + videoSuffix);
        setTimeout(function () {
          try { URL.revokeObjectURL(objUrl); } catch (e) {}
        }, 10000);
      } catch (e) {}
      return;
    }

    if (lastTempPath) {
      cleanupTempFile(mt, lastTempPath);
      lastTempPath = '';
    }

    var summary = latestSummary || (engine ? engine.getSummary() : null);
    var meters = (summary && summary.meters) || bestMeters || 0;
    var title = meters > 0
      ? ('高空荡丝冲到' + meters + '米！十五连荡召唤黑洞跃迁').slice(0, 20)
      : ('横屏荡蛛丝实录' + secs + '秒，穿越五大秘境').slice(0, 20);
    var content = meters > 0
      ? ('在《蜘蛛侠：城市荡丝》录下 ' + secs + ' 秒高空实录，本次飞出 ' + meters + ' 米！\n' +
        '既能手部发射大蛛网捕获巡逻机与炮击弹，连荡十五回合还会开启时空黑洞跃迁新空域，横屏视野看建筑与森林地形太震撼了！\n\n' +
        '#小红书小工具 #Alex游戏百宝箱 #蜘蛛侠城市荡丝 #解压小游戏 #休闲动作')
      : ('录了一段 ' + secs + ' 秒《蜘蛛侠：城市荡丝》高空实录！\n' +
        '单指发射蛛丝切线飞跃，右下蛛网一网捕获敌机与子弹，连荡十五回合还能召唤时空黑洞！分享给朋友一起挑战。\n\n' +
        '#小红书小工具 #Alex游戏百宝箱 #蜘蛛侠城市荡丝 #解压小游戏 #休闲动作');

    showToast('正在生成视频笔记...');
    var fr = new FileReader();
    fr.onerror = function () {
      finish('视频读取失败');
    };
    fr.onloadend = function () {
      if (!fr.result) {
        finish('视频转码失败');
        return;
      }
      var writtenPath = '';
      writeTempFile(mt, fr.result, videoSuffix)
        .then(function (r) {
          writtenPath = (r && (r.filePath || r.tempFilePath)) || '';
          if (!writtenPath) throw new Error('no-video-file');
          lastTempPath = writtenPath;
          return callPostNote(mt, {
            title: title,
            content: content,
            pageType: 'video_publish',
            mediaInfo: { video_resources: { video_url: writtenPath } }
          });
        })
        .then(
          function () {
            if (Sound && typeof Sound.markNeedRevive === 'function') Sound.markNeedRevive();
            finish('即将打开视频发布页');
            var fp = writtenPath;
            setTimeout(function () {
              cleanupTempFile(mt, fp);
              if (lastTempPath === fp) lastTempPath = '';
            }, 15000);
          },
          function () {
            if (Sound && typeof Sound.markNeedRevive === 'function') Sound.markNeedRevive();
            if (writtenPath) cleanupTempFile(mt, writtenPath);
            finish('视频发布失败，请重试');
          }
        );
    };
    fr.readAsDataURL(blob);
  }

  function clearRecordTimers() {
    if (recTimer) { clearTimeout(recTimer); recTimer = null; }
    if (recTickTimer) { clearInterval(recTickTimer); recTickTimer = null; }
    if (recStopFallbackTimer) { clearTimeout(recStopFallbackTimer); recStopFallbackTimer = null; }
  }

  function finalizeRecord(mimeHint) {
    if (!recorder && !recStopping) return;
    clearRecordTimers();
    var usedMime = (recorder && recorder.mimeType) || mimeHint || recMimeUsed || 'video/webm';
    if (recorder) {
      try {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
      } catch (e) {}
    }
    recorder = null;
    recStopping = false;
    cleanupRecStream();

    var secs = Math.max(1, Math.round((Date.now() - recStartAt) / 1000));
    var chunks = recChunks.slice();
    recChunks = [];
    recBytes = 0;

    var blob = chunks.length ? new Blob(chunks, { type: usedMime.split(';')[0] }) : null;
    if (!blob || !blob.size) {
      setRecBtn('录屏', false);
      resizeCanvas();
      showToast('未录到有效画面');
      return;
    }
    publishRecordedVideo(blob, secs);
  }

  function stopRecord() {
    clearRecordTimers();
    if (!recorder) {
      recStopping = false;
      cleanupRecStream();
      setRecBtn('录屏', false);
      resizeCanvas();
      return;
    }
    if (recStopping) {
      // 严禁抢跑提前 finalizeRecord，必须等 onstop 或超时兜底，以免丢掉 MP4 唯一数据块
      showToast('正在收尾视频，请稍候');
      return;
    }
    recStopping = true;
    setRecBtn('收尾', false);

    if (recorder.state && recorder.state !== 'inactive') {
      recStopFallbackTimer = setTimeout(function () {
        finalizeRecord(recMimeUsed);
      }, 1600);
      try {
        recorder.stop();
      } catch (e) {
        finalizeRecord(recMimeUsed);
      }
    } else {
      finalizeRecord(recMimeUsed);
    }
  }

  function toggleRecord() {
    if (recBusy) {
      showToast('视频正在处理中，请稍候');
      return;
    }
    if (recorder || recStopping) {
      // 防止刚启动 600ms 内被幽灵连点误掐断
      if (recorder && !recStopping && (Date.now() - recStartAt < 600)) {
        return;
      }
      stopRecord();
      return;
    }
    if (!recCanvas && (!canvas || !canvas.captureStream)) {
      showToast('当前环境暂不支持录屏');
      return;
    }
    if (!root.MediaRecorder) {
      showToast('当前环境暂不支持录屏');
      return;
    }
    try {
      cleanupRecStream();
      clearRecordTimers();
      var targetCv = ensureRecCanvas() || canvas;
      if (!targetCv || typeof targetCv.captureStream !== 'function') {
        showToast('当前环境暂不支持录屏');
        return;
      }
      // 起录前先主动绘入首帧，确保视频流首帧即亮
      paintRecCanvasFrame();

      var mime = recMime();
      recMimeUsed = mime;
      var opts = { videoBitsPerSecond: 1200000, audioBitsPerSecond: 96000 };
      if (mime) opts.mimeType = mime;
      recChunks = [];
      recBytes = 0;
      recStopping = false;

      var stream = targetCv.captureStream(30);
      var videoTracks = stream.getVideoTracks ? stream.getVideoTracks() : [];
      if (!videoTracks.length) {
        showToast('无法获取画面流');
        return;
      }
      recVideoTrack = videoTracks[0];
      var audioTrack = Sound.connectRecordingAudio();
      if (audioTrack && audioTrack.readyState === 'live') {
        try { stream.addTrack(audioTrack); } catch (e) {}
      }
      recStream = stream;

      try {
        recorder = new MediaRecorder(stream, opts);
      } catch (optErr) {
        recorder = new MediaRecorder(stream);
      }
      var actualMime = (recorder && recorder.mimeType) || mime || '';
      recMimeUsed = actualMime;
      recorder.ondataavailable = function (ev) {
        if (ev.data && ev.data.size) {
          recChunks.push(ev.data);
          recBytes += ev.data.size;
        }
        if (recBytes > (Config.recordFsMaxBytes || 33554432)) {
          showToast('视频体积达上限，自动结束录制');
          stopRecord();
        }
      };
      recorder.onstop = function () { finalizeRecord(actualMime); };
      recorder.onerror = function () { finalizeRecord(actualMime); };

      // 对 MP4 或未知格式禁传 timeslice（否则 iOS 下毁坏 moov 时长头或变单帧）
      if (actualMime.indexOf('mp4') >= 0 || !actualMime) {
        recorder.start();
      } else {
        recorder.start(500);
      }
      var maxSecs = Math.round((Config.recordFsMaxMs || 59000) / 1000);
      recStartAt = Date.now();
      recTimer = setTimeout(stopRecord, Config.recordFsMaxMs || 59000);
      setRecBtn(maxSecs + 's', true);
      showToast('开始录屏（最长 59 秒），再点即可完成');

      recTickTimer = setInterval(function () {
        if (recStopping || !recorder) return;
        var elapsed = Math.floor((Date.now() - recStartAt) / 1000);
        var rem = Math.max(0, maxSecs - elapsed);
        setRecBtn(rem + 's', true);
      }, 1000);
    } catch (e) {
      recorder = null;
      recStopping = false;
      cleanupRecStream();
      clearRecordTimers();
      setRecBtn('录屏', false);
      showToast('启动录屏失败');
    }
  }

  function scheduleAudioRevive() {
    var delays = [0, 120, 450, 1100, 2200];
    for (var i = 0; i < delays.length; i++) {
      setTimeout(function () {
        if (Sound && !Sound.isMuted()) {
          if (typeof Sound.forceRevive === 'function') Sound.forceRevive();
          else Sound.unlock();
        }
      }, delays[i]);
    }
  }

  function bindNativeOnShowRevive() {
    try {
      if (root.xhs && typeof root.xhs.onShow === 'function') {
        root.xhs.onShow(function () {
          if (Sound && typeof Sound.markNeedRevive === 'function') Sound.markNeedRevive();
          scheduleAudioRevive();
        });
      }
      if (root.xhs && root.xhs.miniTool && typeof root.xhs.miniTool.onShow === 'function') {
        root.xhs.miniTool.onShow(function () {
          if (Sound && typeof Sound.markNeedRevive === 'function') Sound.markNeedRevive();
          scheduleAudioRevive();
        });
      }
    } catch (e) {}
  }

  function isInteractiveOverlayTarget(target) {
    if (!target || typeof target.closest !== 'function') return false;
    return !!target.closest('#modal-gameover, #modal-leaderboard, #modal-pause, #modal-suits, #hud, #btn-wrap, #ready-actions, #sp-menu-bubble');
  }

  function bindEvents() {
    window.addEventListener('resize', resizeCanvas);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) scheduleAudioRevive();
    });
    window.addEventListener('pageshow', scheduleAudioRevive);
    window.addEventListener('focus', scheduleAudioRevive);

    var appEl = $('app-container');
    function onPointerDown(ev) {
      if (isAnyModalOpen() || isInteractiveOverlayTarget(ev.target)) return;
      if (ev.cancelable) ev.preventDefault();
      Sound.unlock();
      if (engine) engine.setHolding(true);
    }

    function onPointerUp(ev) {
      if (isAnyModalOpen() || isInteractiveOverlayTarget(ev.target)) return;
      if (engine) engine.setHolding(false);
    }

    if (appEl) {
      appEl.addEventListener('pointerdown', onPointerDown, { passive: false });
      window.addEventListener('pointerup', onPointerUp, { passive: false });
      window.addEventListener('pointercancel', onPointerUp, { passive: false });
    }

    // 键盘快捷操作支持（Space 荡丝，E/F 裹丝，P 暂停）
    window.addEventListener('keydown', function (ev) {
      if (ev.repeat) return;
      if (ev.code === 'Space' || ev.code === 'ArrowUp' || ev.code === 'KeyW') {
        if (!isAnyModalOpen() && engine) {
          ev.preventDefault();
          Sound.unlock();
          engine.setHolding(true);
        }
      } else if (ev.code === 'KeyE' || ev.code === 'KeyF') {
        if (!isAnyModalOpen() && engine) {
          Sound.unlock();
          engine.castWebWrap();
        }
      } else if (ev.code === 'KeyP' || ev.code === 'Escape') {
        var pm = $('modal-pause');
        if (pm && pm.classList.contains('open')) closePauseModal();
        else if (!isAnyModalOpen()) openPauseModal();
      }
    });
    window.addEventListener('keyup', function (ev) {
      if (ev.code === 'Space' || ev.code === 'ArrowUp' || ev.code === 'KeyW') {
        if (engine) engine.setHolding(false);
      }
    });

    // 右下角「裹丝」悬浮技能键
    var btnWrap = $('btn-wrap');
    if (btnWrap) {
      btnWrap.addEventListener('pointerdown', function (ev) {
        ev.stopPropagation();
        if (ev.cancelable) ev.preventDefault();
        Sound.unlock();
        if (engine) {
          var res = engine.castWebWrap();
          if (!res.hit) {
            showToast('附近暂未锁定目标，靠近再射出裹丝');
          }
        }
      }, { passive: false });
    }

    // 顶栏按钮：暂停 / 战衣 / 横屏 / 排行 / 音效 / 录屏
    var btnPause = $('btn-pause');
    if (btnPause) {
      bindFastTap(btnPause, function () {
        Sound.playClick();
        openPauseModal();
      });
    }

    var btnSuits = $('btn-suits');
    if (btnSuits) {
      bindFastTap(btnSuits, function () {
        Sound.playClick();
        openSuitsModal();
      });
    }

    var btnOrient = $('btn-orient');
    if (btnOrient) {
      bindFastTap(btnOrient, function () {
        Sound.playClick();
        applyLandscapeSim(!isLandSim);
      });
    }

    var btnLeaderboard = $('btn-leaderboard');
    if (btnLeaderboard && Leaderboard) {
      bindFastTap(btnLeaderboard, function () {
        Sound.unlock();
        if (engine && engine.state.holding) engine.setHolding(false);
        Leaderboard.open();
        syncPauseState();
      });
    }

    var btnSound = $('btn-sound');
    if (btnSound) {
      bindFastTap(btnSound, function () {
        var isM = Sound.toggleMute();
        btnSound.textContent = isM ? '静音' : '音效';
        showToast(isM ? '已静音' : '已开启音效');
      });
    }

    var btnRecord = $('btn-record');
    if (btnRecord) {
      bindFastTap(btnRecord, function () {
        Sound.unlock();
        toggleRecord();
      });
    }

    // 开局快捷按钮（读档 / 换战衣）
    var btnReadyLoad = $('btn-ready-load');
    if (btnReadyLoad) {
      bindFastTap(btnReadyLoad, function () {
        var idx = getLatestSaveSlotIndex();
        if (idx >= 0) loadFromSlot(idx);
      });
    }
    var btnReadySuits = $('btn-ready-suits');
    if (btnReadySuits) {
      bindFastTap(btnReadySuits, function () {
        Sound.playClick();
        openSuitsModal();
      });
    }

    // 暂停面板按钮
    var modalPause = $('modal-pause');
    if (modalPause) {
      modalPause.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
    }
    var btnClosePause = $('btn-close-pause');
    if (btnClosePause) bindFastTap(btnClosePause, function () { Sound.playClick(); closePauseModal(); });
    var btnResume = $('btn-resume');
    if (btnResume) bindFastTap(btnResume, function () { Sound.playClick(); closePauseModal(); });
    var btnPauseSuits = $('btn-pause-suits');
    if (btnPauseSuits) {
      bindFastTap(btnPauseSuits, function () {
        Sound.playClick();
        closePauseModal();
        openSuitsModal();
      });
    }
    var btnPauseRestart = $('btn-pause-restart');
    if (btnPauseRestart) {
      bindFastTap(btnPauseRestart, function () {
        Sound.playClick();
        restartGame();
      });
    }

    // 战衣库关闭
    var modalSuits = $('modal-suits');
    if (modalSuits) {
      modalSuits.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
      bindFastTap(modalSuits, function (ev) {
        if (ev && ev.target === modalSuits) closeSuitsModal();
      });
    }
    var btnCloseSuits = $('btn-close-suits');
    if (btnCloseSuits) bindFastTap(btnCloseSuits, function () { Sound.playClick(); closeSuitsModal(); });

    // 结算弹窗事件
    var modalGameover = $('modal-gameover');
    var resultCard = $('result-card');
    if (modalGameover) {
      modalGameover.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
      bindFastTap(modalGameover, function (ev) {
        if (ev && ev.target === modalGameover) restartGame();
      });
    }
    if (resultCard) {
      resultCard.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
      resultCard.addEventListener('click', function (ev) { ev.stopPropagation(); });
    }

    var btnCloseGameover = $('btn-close-gameover');
    if (btnCloseGameover) bindFastTap(btnCloseGameover, function () { Sound.playClick(); restartGame(); });
    var btnRestart = $('btn-restart');
    if (btnRestart) bindFastTap(btnRestart, function () { Sound.playClick(); restartGame(); });
    var btnSaveCard = $('btn-save-card');
    if (btnSaveCard) bindFastTap(btnSaveCard, function () { Sound.playClick(); saveScoreCardImage(); });
    var btnPostNote = $('btn-post-note');
    if (btnPostNote) bindFastTap(btnPostNote, function () { Sound.playClick(); postScoreNote(); });

    var btnGameoverRank = $('btn-gameover-rank');
    if (btnGameoverRank && Leaderboard) {
      bindFastTap(btnGameoverRank, function () {
        Sound.unlock();
        Leaderboard.open();
        syncPauseState();
      });
    }

    var cardBrand = $('card-brand');
    if (cardBrand) {
      bindFastTap(cardBrand, function () {
        Sound.playClick();
        if (Nudge) Nudge.showTwoStepGuide();
      });
    }

    if (Leaderboard && typeof Leaderboard.bindUI === 'function') {
      Leaderboard.bindUI(bindFastTap);
      var lbModal = $('modal-leaderboard');
      var lbClose = $('btn-close-leaderboard');
      if (lbClose) bindFastTap(lbClose, function () { setTimeout(syncPauseState, 40); });
      if (lbModal) bindFastTap(lbModal, function () { setTimeout(syncPauseState, 40); });
    }
  }

  function frameLoop(ts) {
    if (!running) return;
    if (!lastTs) lastTs = ts;
    var dt = Math.min(0.04, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    if (engine) {
      engine.step(dt);
      var events = engine.consumeEvents();
      handleEngineEvents(events);

      if (engine.state.phase === 'playing' && !engine.state.paused) {
        var h = engine.state.hero;
        var spd = Math.sqrt(h.vx * h.vx + h.vy * h.vy);
        var speedNorm = spd / 840;
        var fallingFactor = h.vy > 90 ? Math.min(1, (h.vy - 90) / 680) : 0;
        Sound.updateWind(speedNorm, fallingFactor);
        if (typeof Sound.setHyperPulse === 'function') Sound.setHyperPulse(!!engine.state.hyperMode);
        if (typeof Sound.setBgmMood === 'function') Sound.setBgmMood(engine.state.hyperMode ? 'hyper' : 'normal');
      } else {
        if (typeof Sound.setHyperPulse === 'function') Sound.setHyperPulse(false);
        if (typeof Sound.setBgmMood === 'function') {
          Sound.setBgmMood(engine.state.phase === 'gameover' ? 'gameover' : 'normal');
        }
      }

      updateHud();
    }

    if (ctx && engine) {
      Renderer.drawStage(ctx, engine, canvasW, canvasH);
    }
    if (recorder && !recStopping) {
      paintRecCanvasFrame();
    }

    root.requestAnimationFrame(frameLoop);
  }

  function init() {
    canvas = $('game-canvas');
    scoreCanvas = $('score-canvas');

    applyTopSafeInset();
    loadCareerAndSaves();

    var savedOrient = storageGet(ORIENT_KEY) === '1';
    if (savedOrient) {
      isLandSim = true;
      var app = $('app-container');
      if (app) app.classList.add('is-land-sim');
      var btnO = $('btn-orient');
      if (btnO) btnO.textContent = '竖屏';
    }

    resizeCanvas();

    var worldScale = calcWorldScale(canvasW, canvasH);
    engine = Physics.createEngine({
      viewW: canvasW / worldScale,
      viewH: canvasH / worldScale
    });
    engine.setSuit(career.selectedSuit || 'classic');

    bindEvents();
    bindNativeOnShowRevive();
    if (typeof Sound.startBgm === 'function') Sound.startBgm();
    Sound.unlock();
    if (bridge && typeof bridge.ready === 'function') {
      bridge.ready().then(function () {
        if (!Sound.isMuted()) Sound.unlock();
      });
    }
    scheduleAudioRevive();
    root.requestAnimationFrame(frameLoop);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  App.game = {
    restart: restartGame,
    getEngine: function () { return engine; },
    getBestMeters: function () { return bestMeters; },
    getCareer: function () { return career; },
    toggleLandscape: function () { applyLandscapeSim(!isLandSim); },
    openPause: openPauseModal,
    openSuits: openSuitsModal,
    saveToSlot: saveToSlot,
    loadFromSlot: loadFromSlot,
    showToast: showToast,
    writeTempFile: writeTempFile,
    cleanupTempFile: cleanupTempFile,
    downloadDataUrl: downloadDataUrl,
    applyTopSafeInset: applyTopSafeInset,
    computeTopInsetFromWindowInfo: computeTopInsetFromWindowInfo
  };
})(typeof window !== 'undefined' ? window : globalThis);
