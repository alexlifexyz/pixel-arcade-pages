(function (root) {
  'use strict';

  var cfg = root.F1Config || {};
  var Audio = root.F1Audio;
  var Bridge = root.xhsBridge;
  var Follow = root.F1FollowNudge;
  var License = root.F1LicenseCard;
  var Leaderboard = root.F1Leaderboard;
  var Recorder = root.F1Recorder;

  var canvas, ctx;
  var dpr = 1;
  var width = 393;
  var height = 852;
  var topSafeY = 128;
  var bottomSafeY = 76;

  // 状态机常量
  var S_IDLE = 'IDLE';
  var S_ARMING = 'ARMING';
  var S_LIGHTING = 'LIGHTING';
  var S_HOLDING = 'HOLDING';
  var S_GO = 'GO';
  var S_RESULT = 'RESULT';
  var S_JUMP = 'JUMP';

  var state = S_IDLE;
  var challengeMode = cfg.defaultChallengeMode || 'single'; // 'single' | 'series'
  var controlMode = cfg.defaultControlMode || 'launch';     // 'launch' 弹射起步 | 'tap' 极速拍停

  // 核心发车数据
  var activeLights = 0;
  var lightTimer = null;
  var holdTimer = null;
  var goTimestamp = 0;
  var currentReactionMs = 0;
  var currentTier = null;
  var currentDuel = null;
  var jumpLockUntil = 0;
  var jumpReasonText = '红灯尚未全灭，提前起步视为抢跑';

  // 5 连发模式状态
  var seriesCurrentRound = 0;
  var seriesResults = [];
  var seriesJumps = 0;
  var seriesAvgMs = 0;
  var seriesStability = null;

  // 历史纪录
  var bestSingleMs = 0;
  var bestSeriesAvgMs = 0;

  // 动效、转速与幽灵车动画状态
  var padPressed = false;
  var isPointerActive = false;
  var ripples = [];
  var speedLines = [];
  var exhaustParticles = [];
  var greenPulseAlpha = 0;
  var jumpFlashAlpha = 0;
  var shakeTime = 0;
  var animClock = 0;
  var lastAnimTime = 0;
  var currentRpm = 4200;
  var targetRpm = 4200;
  var currentGear = 'N';
  var roadScroll = 0;
  var duelAnimTime = 0;
  var duelPlaying = false;
  var lastRecordedSecs = 0;
  var lastRecordedBlob = null;
  var recBusy = false;

  // 布局几何框
  var gantry = { x: 0, y: 0, w: 0, h: 0 };
  var centerZone = { x: 0, y: 0, w: 0, h: 0 };
  var dashRect = { x: 0, y: 0, w: 0, h: 0 };
  var padRect = { x: 0, y: 0, w: 0, h: 0 };

  function $(id) {
    return typeof document !== 'undefined' ? document.getElementById(id) : null;
  }

  function showToast(msg) {
    var el = $('toast-bar');
    if (!el || !msg) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(function () {
      el.classList.remove('show');
    }, 2200);
  }

  // 防穿透、防双触发快速点击绑定（touchend + click）
  function bindFastTap(el, handler) {
    if (!el || typeof handler !== 'function') return;
    var lastTime = 0;
    var touchMoved = false;
    el.addEventListener('touchstart', function (ev) {
      touchMoved = false;
      if (ev) ev.stopPropagation();
    }, { passive: true });
    el.addEventListener('touchmove', function () {
      touchMoved = true;
    }, { passive: true });
    var trigger = function (ev) {
      if (ev && ev.type === 'touchend' && touchMoved) return;
      if (ev) {
        ev.stopPropagation();
        if (ev.cancelable && ev.type === 'touchend') ev.preventDefault();
      }
      var now = Date.now();
      if (now - lastTime < 260) return;
      lastTime = now;
      handler(ev);
    };
    el.addEventListener('touchend', trigger, { passive: false });
    el.addEventListener('click', trigger);
  }

  function isAnyModalOpen() {
    if (typeof document === 'undefined') return false;
    var ids = ['rank-modal', 'license-modal', 'video-modal', 'follow-guide-modal'];
    for (var i = 0; i < ids.length; i++) {
      var m = $(ids[i]);
      if (m && (m.classList.contains('open') || m.style.display === 'flex')) {
        return true;
      }
    }
    return false;
  }

  function closeModalById(id) {
    var m = $(id);
    if (!m) return;
    m.classList.remove('open');
    m.style.display = 'none';
  }

  function bindModalClose(modalId, closeBtnId, extraCloseBtnId) {
    var overlay = $(modalId);
    if (!overlay) return;
    var box = overlay.querySelector('.modal-box');
    if (box) {
      box.addEventListener('touchstart', function (ev) { ev.stopPropagation(); }, { passive: true });
      box.addEventListener('click', function (ev) { ev.stopPropagation(); });
    }
    bindFastTap(overlay, function (ev) {
      if (ev && ev.target === overlay) {
        closeModalById(modalId);
      }
    });
    if (closeBtnId) {
      bindFastTap($(closeBtnId), function () { closeModalById(modalId); });
    }
    if (extraCloseBtnId) {
      bindFastTap($(extraCloseBtnId), function () { closeModalById(modalId); });
    }
  }

  // 动态同步小红书顶部原生胶囊与安全区高度，彻底杜绝遮挡
  function syncTopSafeInset() {
    if (typeof document === 'undefined') return;
    function applyInset(px) {
      var val = Math.max(60, Math.round(Number(px) || 60));
      document.documentElement.style.setProperty('--xhs-top-inset', val + 'px');
      setTimeout(resize, 30);
    }

    if (Bridge && typeof Bridge.windowInfo === 'function') {
      Bridge.windowInfo(function (info) {
        if (!info || typeof info !== 'object') {
          resize();
          return;
        }
        var safeTop = (info.safeArea && Number(info.safeArea.top)) || Number(info.statusBarHeight) || 0;
        var maxMenuBottom = 0;
        var mb = info.menuButtons;
        if (mb && typeof mb === 'object') {
          var keys = Object.keys(mb);
          for (var i = 0; i < keys.length; i++) {
            var item = mb[keys[i]];
            if (item && typeof item.bottom === 'number' && item.bottom > maxMenuBottom) {
              maxMenuBottom = item.bottom;
            }
          }
        }
        var computed = Math.max(60, safeTop + 52, maxMenuBottom > 0 ? (maxMenuBottom + 10) : 0);
        applyInset(computed);
      });
    }
  }

  function loadRecords() {
    try {
      if (Bridge && typeof Bridge.getItem === 'function') {
        var s = Bridge.getItem('f1_best_single');
        if (s) bestSingleMs = Number(s) || 0;
        var r = Bridge.getItem('f1_best_series');
        if (r) bestSeriesAvgMs = Number(r) || 0;
      }
    } catch (e) {}
    if (!bestSingleMs) {
      try { bestSingleMs = Number(localStorage.getItem('f1_best_single')) || 0; } catch (e) {}
    }
    if (!bestSeriesAvgMs) {
      try { bestSeriesAvgMs = Number(localStorage.getItem('f1_best_series')) || 0; } catch (e) {}
    }
    updateHudStats();
  }

  function saveRecords() {
    try {
      if (Bridge && typeof Bridge.setItem === 'function') {
        Bridge.setItem('f1_best_single', bestSingleMs);
        Bridge.setItem('f1_best_series', bestSeriesAvgMs);
      }
    } catch (e) {}
    try {
      localStorage.setItem('f1_best_single', String(bestSingleMs));
      localStorage.setItem('f1_best_series', String(bestSeriesAvgMs));
    } catch (e) {}
    updateHudStats();
  }

  function updateHudStats() {
    var elMain = $('stat-best-main');
    if (elMain) {
      var val = challengeMode === 'series' ? bestSeriesAvgMs : bestSingleMs;
      elMain.textContent = val > 0 ? (val / 1000).toFixed(3) + 's' : '--';
    }
  }

  function updateResultQuickBar() {
    var bar = $('result-quick-bar');
    if (!bar) return;
    var show = state === S_RESULT;
    bar.classList.toggle('show', show);
    var againBtn = $('btn-result-again');
    if (againBtn) {
      if (challengeMode === 'series' && seriesCurrentRound < (cfg.seriesRounds || 5)) {
        againBtn.textContent = '下一把 (' + (seriesCurrentRound + 1) + '/5)';
      } else {
        againBtn.textContent = '再测一次';
      }
    }
  }

  function matchTier(ms) {
    var tiers = cfg.tiers || [];
    for (var i = 0; i < tiers.length; i++) {
      if (ms <= tiers[i].maxMs) return tiers[i];
    }
    return tiers[tiers.length - 1] || { id: 'pro', title: '职业车手级', badge: 'PRO DRIVER', color: '#00F5A0', glow: 'rgba(0,245,160,0.5)' };
  }

  function calcBeatPercent(ms) {
    if (ms <= 145) return '99.9%';
    if (ms <= 160) return '99.5%';
    if (ms <= 178) return '98.8%';
    if (ms <= 195) return '96.2%';
    if (ms <= 215) return '91.5%';
    if (ms <= 240) return '83.0%';
    if (ms <= 270) return '69.0%';
    if (ms <= 310) return '48.0%';
    if (ms <= 360) return '26.0%';
    return '12.0%';
  }

  function calcStability(list, jumpsCount) {
    var jCount = typeof jumpsCount === 'number' ? jumpsCount : seriesJumps;
    if (!list || list.length < 2) return cfg.stabilityGrades[0];
    var sum = 0;
    for (var i = 0; i < list.length; i++) sum += list[i];
    var mean = sum / list.length;
    var variance = 0;
    for (var j = 0; j < list.length; j++) {
      variance += Math.pow(list[j] - mean, 2);
    }
    var stdDev = Math.sqrt(variance / list.length);
    if (stdDev < 15 && jCount === 0) return cfg.stabilityGrades[0];
    if (stdDev < 28 && jCount <= 1) return cfg.stabilityGrades[1];
    if (stdDev < 45) return cfg.stabilityGrades[2];
    return cfg.stabilityGrades[3];
  }

  // 冠军幽灵车发车直道对决计算（基准 185ms）
  function calcGhostDuel(reactionMs) {
    var ghostMs = cfg.championGhostMs || 185;
    var diffMs = Math.round(reactionMs - ghostMs); // 负数=领先冠军，正数=落后冠军
    var absMs = Math.abs(diffMs);
    var absSec = (absMs / 1000).toFixed(3);
    // F1 起步约每 36ms 折算 1 个车身（~5.5m 加速段差距）
    var carLengths = absMs / 36;
    var bodyDesc = '';
    if (absMs === 0) {
      bodyDesc = '与冠军并驾齐驱';
    } else if (carLengths < 0.28) {
      bodyDesc = '半个前翼';
    } else if (carLengths < 0.65) {
      bodyDesc = '半个车身';
    } else if (carLengths < 1.15) {
      bodyDesc = '1 个车身';
    } else {
      bodyDesc = carLengths.toFixed(1) + ' 个车身';
    }

    var ahead = diffMs < 0;
    var tied = diffMs === 0;
    var headline = tied
      ? '与冠军并驾齐驱 · 0.000 秒误差'
      : (ahead
        ? ('领先冠军 ' + absSec + ' 秒 · 领先' + bodyDesc)
        : ('落后冠军 ' + absSec + ' 秒 · 落后' + bodyDesc));

    return {
      ghostMs: ghostMs,
      reactionMs: reactionMs,
      diffMs: diffMs,
      ahead: ahead,
      tied: tied,
      carLengths: Number(carLengths.toFixed(2)),
      bodyDesc: bodyDesc,
      headline: headline
    };
  }

  function clearTimers() {
    if (lightTimer) { clearTimeout(lightTimer); clearInterval(lightTimer); lightTimer = null; }
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
  }

  function initSpeedLines() {
    speedLines = [];
    for (var i = 0; i < 24; i++) {
      speedLines.push({
        side: i % 2 === 0 ? -1 : 1,
        depth: Math.random(),
        spread: 0.25 + Math.random() * 0.75,
        speed: 1.2 + Math.random() * 1.4
      });
    }
  }

  function spawnExhaust(x, y, color) {
    for (var i = 0; i < 4; i++) {
      exhaustParticles.push({
        x: x - 6 - Math.random() * 6,
        y: y + (Math.random() - 0.5) * 6,
        vx: -48 - Math.random() * 64,
        vy: (Math.random() - 0.5) * 16,
        r: 2 + Math.random() * 2.5,
        alpha: 0.9,
        color: color || '#FF922B'
      });
    }
  }

  // 开始一轮发车灯序
  function startRound() {
    clearTimers();
    if (challengeMode === 'series' && seriesCurrentRound >= (cfg.seriesRounds || 5)) {
      seriesCurrentRound = 0;
      seriesResults = [];
      seriesJumps = 0;
      seriesAvgMs = 0;
      seriesStability = null;
    }

    state = S_ARMING;
    activeLights = 0;
    currentReactionMs = 0;
    currentTier = null;
    currentDuel = null;
    duelPlaying = false;
    duelAnimTime = 0;
    greenPulseAlpha = 0;
    jumpFlashAlpha = 0;
    currentGear = '1';
    targetRpm = 8800;
    updateResultQuickBar();

    if (Audio) {
      Audio.playClick();
      Audio.startIdleEngine();
      Audio.setIdleRpm(0.35);
    }

    // 0.34s 蓄力后依次点亮 5 组灯
    lightTimer = setTimeout(function () {
      if (state !== S_ARMING) return;
      state = S_LIGHTING;
      activeLights = 1;
      targetRpm = 10200;
      if (Audio) {
        Audio.playBeep(1);
        Audio.setIdleRpm(0.48);
      }

      lightTimer = setInterval(function () {
        if (state !== S_LIGHTING) return;
        activeLights++;
        targetRpm = Math.min(12600, 9600 + activeLights * 600);
        if (Audio) {
          Audio.playBeep(activeLights);
          Audio.setIdleRpm(0.42 + activeLights * 0.105);
        }

        if (activeLights >= (cfg.lightCount || 5)) {
          clearInterval(lightTimer);
          lightTimer = null;
          enterHolding();
        }
      }, cfg.lightStepMs || 850);
    }, 340);
  }

  function enterHolding() {
    state = S_HOLDING;
    targetRpm = 12650;
    if (Audio) Audio.setIdleRpm(0.95);

    var minHold = cfg.holdMinMs || 650;
    var maxHold = cfg.holdMaxMs || 3100;
    var randomHold = minHold + Math.random() * (maxHold - minHold);

    holdTimer = setTimeout(function () {
      if (state !== S_HOLDING) return;
      triggerGo();
    }, randomHold);
  }

  function triggerGo() {
    clearTimers();
    state = S_GO;
    activeLights = 0;
    greenPulseAlpha = 1.0;
    goTimestamp = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    targetRpm = 14800;
    currentGear = '1';
    if (Audio) Audio.playRev();
  }

  function triggerJumpStart(reason) {
    clearTimers();
    state = S_JUMP;
    activeLights = 0;
    jumpFlashAlpha = 1.0;
    shakeTime = 0.42;
    jumpLockUntil = Date.now() + (cfg.jumpStartLockMs || 360);
    jumpReasonText = reason || (controlMode === 'launch'
      ? '五灯未灭提前松开离合，判定抢跑罚时'
      : '红灯尚未全灭，提前拍屏判定抢跑罚时');
    targetRpm = 3600;
    currentGear = 'N';
    updateResultQuickBar();

    if (Audio) Audio.playJumpStart();
    if (Bridge && Bridge.vibrate) Bridge.vibrate('heavy');

    if (challengeMode === 'series') {
      seriesJumps++;
    }
  }

  function completeReaction(customNowMs) {
    var now = typeof customNowMs === 'number'
      ? customNowMs
      : ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now());
    currentReactionMs = Math.max(1, Math.round(now - goTimestamp));
    state = S_RESULT;
    currentTier = matchTier(currentReactionMs);
    currentDuel = calcGhostDuel(currentReactionMs);
    duelAnimTime = 0;
    duelPlaying = true;
    targetRpm = 14200;
    currentGear = '2';

    if (Audio) Audio.playClick();
    if (Bridge && Bridge.vibrate) Bridge.vibrate('medium');

    // 上报单次成绩到日/周/月/全年单次榜
    if (Leaderboard && typeof Leaderboard.submitReactionMs === 'function') {
      Leaderboard.submitReactionMs(currentReactionMs, 'single');
    }

    if (challengeMode === 'single') {
      var isNewBest = false;
      if (!bestSingleMs || currentReactionMs < bestSingleMs) {
        bestSingleMs = currentReactionMs;
        isNewBest = true;
        saveRecords();
      }
      if (isNewBest || (currentDuel && currentDuel.ahead)) {
        if (Audio) Audio.playCheer();
      }
      if (isNewBest && Follow) {
        var nudgeFn = Follow.showMilestoneNudge || Follow.showMenuGuide;
        if (nudgeFn) {
          nudgeFn(
            '刷新最快发车 · ' + (currentReactionMs / 1000).toFixed(3) + 's',
            '1. 点击右上角「···」\n2. 点作者旁「关注」进主页畅玩 200+ 经典合集',
            showToast
          );
        }
      }
    } else {
      seriesCurrentRound++;
      seriesResults.push(currentReactionMs);

      if (seriesCurrentRound >= (cfg.seriesRounds || 5)) {
        var sum = 0;
        for (var i = 0; i < seriesResults.length; i++) sum += seriesResults[i];
        seriesAvgMs = Math.round(sum / seriesResults.length);
        seriesStability = calcStability(seriesResults, seriesJumps);

        if (Leaderboard && typeof Leaderboard.submitReactionMs === 'function') {
          Leaderboard.submitReactionMs(seriesAvgMs, 'series');
        }

        var isNewSeriesBest = false;
        if (!bestSeriesAvgMs || seriesAvgMs < bestSeriesAvgMs) {
          bestSeriesAvgMs = seriesAvgMs;
          isNewSeriesBest = true;
          saveRecords();
        }
        if (Audio) Audio.playCheer();
        if (isNewSeriesBest && Follow) {
          var nudgeSeriesFn = Follow.showMilestoneNudge || Follow.showMenuGuide;
          if (nudgeSeriesFn) {
            nudgeSeriesFn(
              '5连发新纪录 · 均值 ' + (seriesAvgMs / 1000).toFixed(3) + 's',
              '1. 点击右上角「···」\n2. 点作者旁「关注」进主页解锁更多经典挑战',
              showToast
            );
          }
        }
      }
    }
    updateResultQuickBar();
    updateHudStats();
  }

  // 双操控模式统一入口：按下与松手
  function handlePedalDown() {
    var now = Date.now();
    if (state === S_JUMP && now < jumpLockUntil) return;
    padPressed = true;

    if (controlMode === 'launch') {
      // 弹射起步模式：按住蓄力启动五灯，灭灯前松手即抢跑，灭灯后松手弹射
      if (state === S_IDLE || state === S_JUMP) {
        startRound();
      } else if (state === S_RESULT) {
        startRound();
      }
    } else {
      // 极速拍停模式：轻触启动，灯未灭再拍即抢跑，灯灭瞬间拍击结算
      if (state === S_IDLE) {
        startRound();
      } else if (state === S_ARMING || state === S_LIGHTING || state === S_HOLDING) {
        triggerJumpStart('红灯尚未全灭，提前拍屏判定抢跑罚时');
      } else if (state === S_GO) {
        completeReaction();
      } else if (state === S_RESULT) {
        if (challengeMode === 'series' && seriesCurrentRound < (cfg.seriesRounds || 5)) {
          startRound();
        } else {
          state = S_IDLE;
          targetRpm = 4200;
          currentGear = 'N';
          updateResultQuickBar();
        }
      } else if (state === S_JUMP) {
        state = S_IDLE;
        targetRpm = 4200;
        currentGear = 'N';
      }
    }
  }

  function handlePedalUp() {
    var wasPressed = padPressed;
    padPressed = false;
    if (!wasPressed) return;

    if (controlMode === 'launch') {
      if (state === S_ARMING || state === S_LIGHTING || state === S_HOLDING) {
        triggerJumpStart('五灯未灭提前松开离合，判定抢跑罚时');
      } else if (state === S_GO) {
        completeReaction();
      }
    }
  }

  function setChallengeMode(nextMode) {
    if (nextMode !== 'single' && nextMode !== 'series') return;
    clearTimers();
    if (Audio) Audio.stopIdleEngine();
    challengeMode = nextMode;
    seriesCurrentRound = 0;
    seriesResults = [];
    seriesJumps = 0;
    seriesAvgMs = 0;
    seriesStability = null;
    state = S_IDLE;
    activeLights = 0;
    padPressed = false;
    targetRpm = 4200;
    currentGear = 'N';
    updateResultQuickBar();
    updateHudStats();

    var btnSingle = $('tab-mode-single');
    var btnSeries = $('tab-mode-series');
    if (btnSingle) btnSingle.classList.toggle('active', challengeMode === 'single');
    if (btnSeries) btnSeries.classList.toggle('active', challengeMode === 'series');
  }

  function setControlMode(nextCtrl) {
    if (nextCtrl !== 'launch' && nextCtrl !== 'tap') return;
    clearTimers();
    if (Audio) Audio.stopIdleEngine();
    controlMode = nextCtrl;
    state = S_IDLE;
    activeLights = 0;
    padPressed = false;
    targetRpm = 4200;
    currentGear = 'N';
    updateResultQuickBar();

    var btnLaunch = $('tab-ctrl-launch');
    var btnTap = $('tab-ctrl-tap');
    if (btnLaunch) btnLaunch.classList.toggle('active', controlMode === 'launch');
    if (btnTap) btnTap.classList.toggle('active', controlMode === 'tap');
  }

  // -------------------------
  // Canvas F1 围场座舱渲染层
  // -------------------------

  function roundRectPath(c, x, y, w, h, r) {
    c.beginPath();
    if (c.roundRect) {
      c.roundRect(x, y, w, h, r);
    } else {
      c.moveTo(x + r, y);
      c.lineTo(x + w - r, y);
      c.quadraticCurveTo(x + w, y, x + w, y + r);
      c.lineTo(x + w, y + h - r);
      c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      c.lineTo(x + r, y + h);
      c.quadraticCurveTo(x, y + h, x, y + h - r);
      c.lineTo(x, y + r);
      c.quadraticCurveTo(x, y, x + r, y);
      c.closePath();
    }
  }

  function resize() {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    width = rect.width || (typeof window !== 'undefined' ? window.innerWidth : 393) || 393;
    height = rect.height || (typeof window !== 'undefined' ? window.innerHeight : 852) || 852;
    dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2.5);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    // 实时测量顶部控制栏与底部名片，保证零遮挡且呼吸感充足
    var headerEl = $('cockpit-header');
    var footerEl = $('bottom-footer');
    var headerBottom = headerEl ? headerEl.getBoundingClientRect().bottom : 126;
    var footerH = footerEl ? footerEl.getBoundingClientRect().height : 64;
    topSafeY = Math.max(122, Math.round(headerBottom + 10));
    bottomSafeY = Math.max(66, Math.round(footerH + 8));

    var availH = Math.max(360, height - topSafeY - bottomSafeY);

    // 1. 顶部金属拉丝龙门架发车灯
    gantry.w = Math.min(width - 28, 372);
    gantry.h = Math.max(82, Math.min(availH * 0.20, 108));
    gantry.x = (width - gantry.w) * 0.5;
    gantry.y = topSafeY + 12;

    // 4. 底部物理离合/起步踏板（为结算快捷条留出空间）
    var extraBottomForResult = 46;
    padRect.w = Math.min(width - 28, 420);
    padRect.h = Math.max(114, Math.min(availH * 0.25, 168));
    padRect.x = (width - padRect.w) * 0.5;
    padRect.y = height - bottomSafeY - extraBottomForResult - padRect.h;

    // 3. F1 碳纤维转速仪表盘（紧贴踏板上方）
    dashRect.w = padRect.w;
    dashRect.h = Math.max(58, Math.min(availH * 0.125, 72));
    dashRect.x = padRect.x;
    dashRect.y = padRect.y - dashRect.h - 10;

    // 2. 中部直道幽灵车对决 + 核心状态/成绩显示区
    centerZone.x = 14;
    centerZone.w = width - 28;
    centerZone.y = gantry.y + gantry.h + 10;
    centerZone.h = Math.max(110, dashRect.y - centerZone.y - 10);
  }

  function addRipple(x, y) {
    ripples.push({
      x: x,
      y: y,
      r: 12,
      maxR: Math.max(padRect.w, padRect.h) * 0.62,
      alpha: 0.72
    });
  }

  function drawBackground() {
    // 暗夜围场深邃天空渐变
    var skyGrad = ctx.createLinearGradient(0, 0, 0, height);
    skyGrad.addColorStop(0, '#0D111C');
    skyGrad.addColorStop(0.32, '#080B12');
    skyGrad.addColorStop(0.68, '#090B10');
    skyGrad.addColorStop(1, '#040508');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);

    // 围场夜间探照灯光束（柔光锥）
    ctx.save();
    var beamL = ctx.createLinearGradient(0, 0, width * 0.45, height * 0.42);
    beamL.addColorStop(0, 'rgba(130, 175, 255, 0.06)');
    beamL.addColorStop(1, 'rgba(130, 175, 255, 0)');
    ctx.fillStyle = beamL;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(width * 0.24, 0);
    ctx.lineTo(width * 0.56, height * 0.45);
    ctx.lineTo(width * 0.18, height * 0.45);
    ctx.closePath();
    ctx.fill();

    var beamR = ctx.createLinearGradient(width, 0, width * 0.55, height * 0.42);
    beamR.addColorStop(0, 'rgba(255, 195, 110, 0.05)');
    beamR.addColorStop(1, 'rgba(255, 195, 110, 0)');
    ctx.fillStyle = beamR;
    ctx.beginPath();
    ctx.moveTo(width, 0);
    ctx.lineTo(width * 0.76, 0);
    ctx.lineTo(width * 0.44, height * 0.45);
    ctx.lineTo(width * 0.82, height * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 细微碳纤维斜向编织纹
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.02)';
    ctx.lineWidth = 1;
    var step = 16;
    for (var x = -height; x < width + height; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + height, height);
      ctx.stroke();
    }
    ctx.restore();

    // 透视夜间沥青赛道地平线
    var horizonY = gantry.y + gantry.h + 4;
    var vpX = width * 0.5;
    ctx.save();
    var trackGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    trackGrad.addColorStop(0, '#0C0F18');
    trackGrad.addColorStop(0.45, '#12151F');
    trackGrad.addColorStop(1, '#080A0F');
    ctx.fillStyle = trackGrad;
    ctx.beginPath();
    ctx.moveTo(vpX - width * 0.22, horizonY);
    ctx.lineTo(vpX + width * 0.22, horizonY);
    ctx.lineTo(width + 30, height);
    ctx.lineTo(-30, height);
    ctx.closePath();
    ctx.fill();

    // 两侧发光红白路肩线
    var curbSteps = 12;
    for (var s = 0; s < curbSteps; s++) {
      var t0 = ((s + (roadScroll % 1)) / curbSteps);
      var t1 = Math.min(1, ((s + 0.55 + (roadScroll % 1)) / curbSteps));
      var p0 = t0 * t0;
      var p1 = t1 * t1;
      var y0 = horizonY + p0 * (height - horizonY);
      var y1 = horizonY + p1 * (height - horizonY);
      var w0 = width * 0.22 + p0 * (width * 0.34);
      var w1 = width * 0.22 + p1 * (width * 0.34);
      var isRed = s % 2 === 0;
      ctx.strokeStyle = isRed ? 'rgba(255, 30, 39, 0.35)' : 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 2 + p1 * 3.5;

      ctx.beginPath();
      ctx.moveTo(vpX - w0, y0);
      ctx.lineTo(vpX - w1, y1);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(vpX + w0, y0);
      ctx.lineTo(vpX + w1, y1);
      ctx.stroke();
    }

    // 赛道发车格虚线
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1.2;
    for (var g = 1; g <= 5; g++) {
      var gt = ((g / 5) + (roadScroll * 0.35)) % 1;
      var gp = gt * gt;
      var gy = horizonY + gp * (height - horizonY);
      var gw = width * 0.16 + gp * (width * 0.26);
      ctx.beginPath();
      ctx.moveTo(vpX - gw, gy);
      ctx.lineTo(vpX + gw, gy);
      ctx.stroke();
    }
    ctx.restore();

    // 点灯红光热浪地面漫反射
    if (activeLights > 0) {
      var intensity = 0.07 + activeLights * 0.036;
      var redFloor = ctx.createRadialGradient(vpX, gantry.y + gantry.h + 45, 16, vpX, gantry.y + gantry.h + 45, width * 0.72);
      redFloor.addColorStop(0, 'rgba(255, 30, 39, ' + intensity + ')');
      redFloor.addColorStop(1, 'rgba(255, 30, 39, 0)');
      ctx.fillStyle = redFloor;
      ctx.fillRect(0, gantry.y, width, height * 0.55);
    }

    // 灭灯冲刺速度光流线
    if (state === S_GO || (state === S_RESULT && duelAnimTime < 2.2)) {
      ctx.save();
      var boostAlpha = state === S_GO ? 0.65 : Math.max(0, 0.52 * (1 - duelAnimTime / 2.2));
      for (var i = 0; i < speedLines.length; i++) {
        var sl = speedLines[i];
        var d0 = sl.depth;
        var d1 = Math.min(1, d0 + 0.16);
        var sx0 = vpX + sl.side * (width * 0.14 + d0 * d0 * width * 0.55 * sl.spread);
        var sy0 = horizonY + d0 * d0 * (height - horizonY);
        var sx1 = vpX + sl.side * (width * 0.14 + d1 * d1 * width * 0.55 * sl.spread);
        var sy1 = horizonY + d1 * d1 * (height - horizonY);
        ctx.strokeStyle = i % 3 === 0
          ? 'rgba(0, 245, 160, ' + (boostAlpha * d0) + ')'
          : 'rgba(255, 212, 59, ' + (boostAlpha * 0.75 * d0) + ')';
        ctx.lineWidth = 1 + d1 * 2;
        ctx.beginPath();
        ctx.moveTo(sx0, sy0);
        ctx.lineTo(sx1, sy1);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 顶部金属拉丝悬吊龙门架 + 5 组双珠超亮 LED 发车灯
  function drawGantry() {
    var lightCount = cfg.lightCount || 5;
    var colW = gantry.w / lightCount;
    var colPad = Math.max(4, colW * 0.085);
    var colInnerW = colW - colPad * 2;
    var colH = gantry.h;

    ctx.save();

    // 悬吊钢架左右斜拉臂
    ctx.strokeStyle = '#2A3042';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(gantry.x + 14, gantry.y - 12);
    ctx.lineTo(gantry.x + 34, gantry.y - 26);
    ctx.moveTo(gantry.x + gantry.w - 14, gantry.y - 12);
    ctx.lineTo(gantry.x + gantry.w - 34, gantry.y - 26);
    ctx.stroke();

    // 金属拉丝主横梁
    var beamGrad = ctx.createLinearGradient(gantry.x - 10, gantry.y - 14, gantry.x - 10, gantry.y + 1);
    beamGrad.addColorStop(0, '#4A536C');
    beamGrad.addColorStop(0.35, '#252B3B');
    beamGrad.addColorStop(0.8, '#141824');
    beamGrad.addColorStop(1, '#31384D');
    ctx.fillStyle = beamGrad;
    roundRectPath(ctx, gantry.x - 10, gantry.y - 13, gantry.w + 20, 14, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 横梁两侧赛道警示灯（抢跑时红黄高频频闪，灭灯时闪翠绿）
    var strobeActive = state === S_JUMP || state === S_GO;
    if (strobeActive) {
      var blink = Math.floor(animClock * 14) % 2 === 0;
      var strobeColor = state === S_GO
        ? '#00F5A0'
        : (blink ? '#FF1E27' : '#FFD43B');
      var sideXs = [gantry.x - 4, gantry.x + gantry.w + 4];
      for (var s = 0; s < 2; s++) {
        var sg = ctx.createRadialGradient(sideXs[s], gantry.y - 6, 1, sideXs[s], gantry.y - 6, 22);
        sg.addColorStop(0, strobeColor);
        sg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(sideXs[s], gantry.y - 6, 22, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = strobeColor;
        ctx.beginPath();
        ctx.arc(sideXs[s], gantry.y - 6, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 5 组独立灯箱
    for (var i = 0; i < lightCount; i++) {
      var colX = gantry.x + i * colW + colPad;
      var colY = gantry.y;

      // 灯箱背板金属渐变
      var podGrad = ctx.createLinearGradient(colX, colY, colX + colInnerW, colY + colH);
      podGrad.addColorStop(0, '#2B3143');
      podGrad.addColorStop(0.45, '#151924');
      podGrad.addColorStop(1, '#0B0D14');
      ctx.fillStyle = podGrad;
      roundRectPath(ctx, colX, colY, colInnerW, colH, 8);
      ctx.fill();

      // 顶部玻璃质感反光条
      ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
      roundRectPath(ctx, colX + 3, colY + 2, colInnerW - 6, 5, 3);
      ctx.fill();

      // 灯箱边框
      var isLit = i < activeLights;
      ctx.strokeStyle = isLit ? 'rgba(255, 80, 90, 0.72)' : 'rgba(120, 138, 175, 0.34)';
      ctx.lineWidth = 1.4;
      roundRectPath(ctx, colX, colY, colInnerW, colH, 8);
      ctx.stroke();

      var lampR = Math.min(colInnerW * 0.35, colH * 0.19);
      var lampCenters = [colY + colH * 0.31, colY + colH * 0.71];
      var cx = colX + colInnerW * 0.5;

      for (var k = 0; k < 2; k++) {
        var cy = lampCenters[k];

        // 遮光檐罩 + 凹槽
        ctx.beginPath();
        ctx.arc(cx, cy, lampR + 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#050609';
        ctx.fill();
        ctx.strokeStyle = '#252B3B';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // 上半圆遮光帽檐
        ctx.beginPath();
        ctx.arc(cx, cy, lampR + 3.5, Math.PI * 1.12, Math.PI * 1.88);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 2;
        ctx.stroke();

        if (isLit) {
          // 热浪红光弥散外辉
          var outerGlow = ctx.createRadialGradient(cx, cy, lampR * 0.4, cx, cy, lampR * 3.1);
          outerGlow.addColorStop(0, 'rgba(255, 30, 39, 0.85)');
          outerGlow.addColorStop(0.45, 'rgba(255, 30, 39, 0.30)');
          outerGlow.addColorStop(1, 'rgba(255, 30, 39, 0)');
          ctx.fillStyle = outerGlow;
          ctx.beginPath();
          ctx.arc(cx, cy, lampR * 3.1, 0, Math.PI * 2);
          ctx.fill();

          // 核心高亮 LED 透镜
          var innerGrad = ctx.createRadialGradient(cx - lampR * 0.2, cy - lampR * 0.2, lampR * 0.08, cx, cy, lampR);
          innerGrad.addColorStop(0, '#FFFFFF');
          innerGrad.addColorStop(0.26, '#FF9EA4');
          innerGrad.addColorStop(0.65, '#FF1E27');
          innerGrad.addColorStop(1, '#B30009');
          ctx.fillStyle = innerGrad;
          ctx.beginPath();
          ctx.arc(cx, cy, lampR, 0, Math.PI * 2);
          ctx.fill();

          // 玻璃弧形镜面高光
          ctx.beginPath();
          ctx.arc(cx - lampR * 0.25, cy - lampR * 0.25, lampR * 0.28, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
          ctx.fill();
        } else {
          // 熄灭态深红暗透镜 + 蜂窝点阵暗纹
          var unlitGrad = ctx.createRadialGradient(cx - lampR * 0.25, cy - lampR * 0.25, lampR * 0.1, cx, cy, lampR);
          unlitGrad.addColorStop(0, '#331217');
          unlitGrad.addColorStop(0.75, '#17070A');
          unlitGrad.addColorStop(1, '#0A0304');
          ctx.fillStyle = unlitGrad;
          ctx.beginPath();
          ctx.arc(cx, cy, lampR, 0, Math.PI * 2);
          ctx.fill();

          // 玻璃弧形微光
          ctx.beginPath();
          ctx.arc(cx, cy, lampR * 0.72, Math.PI * 1.15, Math.PI * 1.65);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
      }
    }

    // 五灯全灭瞬间：翡翠发车光墙
    if (greenPulseAlpha > 0.01) {
      var gx = gantry.x + gantry.w * 0.5;
      var gy = gantry.y + gantry.h * 0.5;
      var greenWall = ctx.createRadialGradient(gx, gy, 16, gx, gy, gantry.w * 0.85);
      greenWall.addColorStop(0, 'rgba(0, 245, 160, ' + (greenPulseAlpha * 0.90) + ')');
      greenWall.addColorStop(0.45, 'rgba(0, 245, 160, ' + (greenPulseAlpha * 0.34) + ')');
      greenWall.addColorStop(1, 'rgba(0, 245, 160, 0)');
      ctx.fillStyle = greenWall;
      ctx.fillRect(0, gantry.y - 40, width, gantry.h + 150);
    }

    ctx.restore();
  }

  // 绘制一辆精致 F1 俯视赛车（用于直道幽灵车对决）
  function drawMiniF1Car(x, y, scale, isGhost) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    if (isGhost) {
      ctx.globalAlpha = 0.68;
      // 青金幽灵外光
      ctx.shadowColor = 'rgba(56, 189, 248, 0.85)';
      ctx.shadowBlur = 12;
    } else {
      ctx.shadowColor = 'rgba(255, 30, 39, 0.75)';
      ctx.shadowBlur = 12;
    }

    // 四只轮胎
    ctx.fillStyle = isGhost ? '#0EA5E9' : '#11131A';
    ctx.fillRect(-16, -10.5, 9, 4.2);
    ctx.fillRect(-16, 6.3, 9, 4.2);
    ctx.fillRect(7, -9.8, 8, 3.8);
    ctx.fillRect(7, 6.0, 8, 3.8);

    // 尾翼
    ctx.fillStyle = isGhost ? '#38BDF8' : '#FFD43B';
    ctx.fillRect(-20, -9, 4.5, 18);

    // 车身流线单体壳
    ctx.fillStyle = isGhost ? '#38BDF8' : '#FF1E27';
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(13, -4.2);
    ctx.lineTo(-14, -6.5);
    ctx.lineTo(-18, -3.5);
    ctx.lineTo(-18, 3.5);
    ctx.lineTo(-14, 6.5);
    ctx.lineTo(13, 4.2);
    ctx.closePath();
    ctx.fill();

    // 车身金色拉花中脊
    ctx.fillStyle = isGhost ? '#E0F2FE' : '#FFD43B';
    ctx.fillRect(-10, -1.3, 24, 2.6);

    // 前鼻翼
    ctx.fillStyle = isGhost ? '#7DD3FC' : '#FFFFFF';
    ctx.fillRect(16, -8.5, 4, 17);

    // 驾驶舱头盔
    ctx.fillStyle = isGhost ? '#FFFFFF' : '#11141E';
    ctx.beginPath();
    ctx.arc(-1, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // 绘制微型发车直道：玩家红金 F1 vs 现役冠军幽灵车（0.185 s）
  function drawGhostDuelTrack(boxX, boxY, boxW, boxH) {
    ctx.save();

    // 遥测直道面板底框
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 14);
    ctx.fillStyle = 'rgba(11, 15, 24, 0.86)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    var padL = 56;
    var padR = 26;
    var startX = boxX + padL;
    var endX = boxX + boxW - padR;
    var trackLen = Math.max(80, endX - startX);
    var lane1Y = boxY + boxH * 0.34;
    var lane2Y = boxY + boxH * 0.72;

    // 沥青双车道背景
    ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.fillRect(boxX + 8, boxY + 8, boxW - 16, boxH - 16);

    // 车道中隔虚线
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(startX - 8, boxY + boxH * 0.53);
    ctx.lineTo(endX + 10, boxY + boxH * 0.53);
    ctx.stroke();
    ctx.setLineDash([]);

    // 白色发车起跑线 + 终点方格线
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(startX, boxY + 10);
    ctx.lineTo(startX, boxY + boxH - 10);
    ctx.stroke();

    // 终点微缩黑白方格线
    var sq = 5;
    for (var r = 0; r < Math.floor((boxH - 20) / sq); r++) {
      ctx.fillStyle = r % 2 === 0 ? 'rgba(255,255,255,0.45)' : 'rgba(15,18,28,0.65)';
      ctx.fillRect(endX, boxY + 10 + r * sq, sq, sq);
    }

    // 左侧车手标签
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '800 10.5px PingFang SC, sans-serif';
    ctx.fillStyle = '#FFD43B';
    ctx.fillText('YOU', boxX + 12, lane1Y);
    ctx.fillStyle = '#38BDF8';
    ctx.fillText('0.185', boxX + 12, lane2Y);

    // 计算两车按物理加速曲线冲刺的实时坐标
    var pProgress = 0;
    var gProgress = 0;
    if (duelPlaying && currentDuel) {
      var pDelay = Math.min(0.65, currentDuel.reactionMs / 1000);
      var gDelay = (cfg.championGhostMs || 185) / 1000;
      var simT = duelAnimTime;
      var pRun = Math.max(0, simT - pDelay);
      var gRun = Math.max(0, simT - gDelay);
      // 二次加速曲线（约 1.15 秒冲过直道）
      pProgress = Math.min(1, Math.pow(pRun / 0.95, 1.45));
      gProgress = Math.min(1, Math.pow(gRun / 0.95, 1.45));
    }

    var playerX = startX + pProgress * trackLen;
    var ghostX = startX + gProgress * trackLen;

    // 尾迹光带
    if (pProgress > 0.01) {
      var pTrail = ctx.createLinearGradient(startX, lane1Y, playerX, lane1Y);
      pTrail.addColorStop(0, 'rgba(255, 30, 39, 0)');
      pTrail.addColorStop(1, 'rgba(255, 212, 59, 0.55)');
      ctx.strokeStyle = pTrail;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(startX, lane1Y);
      ctx.lineTo(playerX - 10, lane1Y);
      ctx.stroke();

      if (pProgress < 0.96 && Math.random() < 0.65) {
        spawnExhaust(playerX - 14, lane1Y, '#FF922B');
      }
    }
    if (gProgress > 0.01) {
      var gTrail = ctx.createLinearGradient(startX, lane2Y, ghostX, lane2Y);
      gTrail.addColorStop(0, 'rgba(56, 189, 248, 0)');
      gTrail.addColorStop(1, 'rgba(56, 189, 248, 0.48)');
      ctx.strokeStyle = gTrail;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(startX, lane2Y);
      ctx.lineTo(ghostX - 10, lane2Y);
      ctx.stroke();
    }

    // 绘制排气管火花粒子
    for (var i = exhaustParticles.length - 1; i >= 0; i--) {
      var ep = exhaustParticles[i];
      ctx.fillStyle = ep.color;
      ctx.globalAlpha = Math.max(0, ep.alpha);
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, ep.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 绘制玩家红金车与冠军幽灵车
    var carScale = Math.min(0.95, Math.max(0.75, boxH / 88));
    drawMiniF1Car(playerX, lane1Y, carScale, false);
    drawMiniF1Car(ghostX, lane2Y, carScale, true);

    ctx.restore();
  }

  // 绘制中部状态信息 / 5 连发指示点 / 成绩与冠军幽灵车对决直道
  function drawCenterStage() {
    var cx = width * 0.5;
    var topY = centerZone.y;
    var zoneH = centerZone.h;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 5 连发模式进度指示点
    var contentTop = topY;
    if (challengeMode === 'series') {
      var dotY = topY + 10;
      var dotSpacing = 28;
      var startDotX = cx - dotSpacing * 2;
      for (var d = 0; d < 5; d++) {
        var dx = startDotX + d * dotSpacing;
        var done = d < seriesResults.length;
        var current = d === seriesCurrentRound && state !== S_RESULT;
        ctx.beginPath();
        ctx.arc(dx, dotY, current ? 5.5 : 4.2, 0, Math.PI * 2);
        ctx.fillStyle = done ? '#00F5A0' : (current ? '#FFD43B' : 'rgba(255,255,255,0.22)');
        ctx.fill();
        if (done) {
          ctx.font = '700 9px PingFang SC, sans-serif';
          ctx.fillStyle = 'rgba(255,255,255,0.68)';
          ctx.fillText((seriesResults[d] / 1000).toFixed(2), dx, dotY + 13);
        }
      }
      contentTop = topY + 26;
    }

    var midY = contentTop + (topY + zoneH - contentTop) * 0.46;

    if (state === S_IDLE) {
      var trackH = Math.min(72, Math.max(54, zoneH * 0.34));
      var trackY = topY + zoneH - trackH - 4;
      var titleY = contentTop + (trackY - contentTop) * 0.38;

      ctx.font = '900 22px PingFang SC, sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(
        controlMode === 'launch' ? 'F1 弹射起步 · 对决现役冠军' : 'F1 极速拍停 · 毫秒极限测速',
        cx,
        titleY
      );

      ctx.font = '500 12.5px PingFang SC, sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
      ctx.fillText(
        controlMode === 'launch'
          ? '按住下方离合踏板蓄力 · 五灯全灭瞬间松手弹射'
          : '轻触踏板点亮五灯 · 全灭瞬间拍击屏幕冲出',
        cx,
        titleY + 25
      );

      // 待机态直道预览（双车停在发车线上待命）
      drawGhostDuelTrack(padRect.x, trackY, padRect.w, trackH);
    } else if (state === S_ARMING) {
      ctx.font = '800 24px PingFang SC, sans-serif';
      ctx.fillStyle = '#FFD43B';
      ctx.shadowColor = 'rgba(255, 212, 59, 0.55)';
      ctx.shadowBlur = 14;
      ctx.fillText('引擎轰鸣 · 准备发车', cx, midY - 10);
      ctx.shadowBlur = 0;
      ctx.font = '600 13px PingFang SC, sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fillText(controlMode === 'launch' ? '稳住手指紧按离合，千万别提前松手' : '盯紧龙门架红灯，切勿提前拍击', cx, midY + 20);
    } else if (state === S_LIGHTING || state === S_HOLDING) {
      ctx.font = '900 28px PingFang SC, sans-serif';
      ctx.fillStyle = '#FF4D6D';
      ctx.shadowColor = 'rgba(255, 30, 39, 0.72)';
      ctx.shadowBlur = 18;
      ctx.fillText(
        state === S_HOLDING ? '屏住呼吸 · 等待全灭' : ('红灯依次点亮  ' + activeLights + ' / 5'),
        cx,
        midY - 10
      );
      ctx.shadowBlur = 0;
      ctx.font = '600 13px PingFang SC, sans-serif';
      ctx.fillStyle = 'rgba(255, 212, 59, 0.85)';
      ctx.fillText(
        controlMode === 'launch' ? '离合咬合点待命 · 灯灭瞬间立刻松手！' : '保持专注 · 灯灭瞬间立刻拍屏！',
        cx,
        midY + 22
      );
    } else if (state === S_GO) {
      ctx.font = '900 44px PingFang SC, sans-serif';
      ctx.fillStyle = '#00F5A0';
      ctx.shadowColor = 'rgba(0, 245, 160, 0.85)';
      ctx.shadowBlur = 28;
      ctx.fillText(controlMode === 'launch' ? '灯灭！松手弹射！' : '灯灭！猛拍发车！', cx, midY);
    } else if (state === S_JUMP) {
      ctx.font = '900 32px PingFang SC, sans-serif';
      ctx.fillStyle = '#FF1E27';
      ctx.shadowColor = 'rgba(255, 30, 39, 0.9)';
      ctx.shadowBlur = 22;
      ctx.fillText('抢跑罚时！心态崩了', cx, midY - 14);
      ctx.shadowBlur = 0;
      ctx.font = '600 13px PingFang SC, sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.fillText(jumpReasonText, cx, midY + 20);
    } else if (state === S_RESULT) {
      var tier = currentTier || matchTier(currentReactionMs);
      var duel = currentDuel || calcGhostDuel(currentReactionMs);
      var scoreSec = (currentReactionMs / 1000).toFixed(3);

      var duelH = Math.min(76, Math.max(58, zoneH * 0.36));
      var duelY = topY + zoneH - duelH - 2;
      var textAreaH = duelY - contentTop;

      // 超大霓虹毫秒数字
      var numY = contentTop + Math.min(34, textAreaH * 0.28);
      ctx.font = '900 54px -apple-system, BlinkMacSystemFont, PingFang SC, sans-serif';
      ctx.fillStyle = tier.color || '#00F5A0';
      ctx.shadowColor = tier.glow || 'rgba(0, 245, 160, 0.55)';
      ctx.shadowBlur = 22;
      ctx.fillText(scoreSec + ' s', cx, numY);
      ctx.shadowBlur = 0;

      // 车手段位 + 全国超越
      var badgeY = numY + 36;
      ctx.font = '800 14.5px PingFang SC, sans-serif';
      ctx.fillStyle = '#FFFFFF';
      var subLine = tier.title + ' · 击败全国 ' + calcBeatPercent(currentReactionMs);
      if (challengeMode === 'series' && seriesCurrentRound >= (cfg.seriesRounds || 5)) {
        subLine = '5连发均值 ' + (seriesAvgMs / 1000).toFixed(3) + 's · 稳定度 ' + (seriesStability ? seriesStability.grade : 'A') + ' 级';
      }
      ctx.fillText(subLine, cx, badgeY);

      // 冠军幽灵车对决结论高亮胶囊
      var pillY = badgeY + 24;
      var pillW = Math.min(padRect.w, 332);
      roundRectPath(ctx, cx - pillW * 0.5, pillY - 12, pillW, 24, 12);
      ctx.fillStyle = duel.ahead ? 'rgba(0, 245, 160, 0.16)' : (duel.tied ? 'rgba(255, 212, 59, 0.18)' : 'rgba(255, 77, 109, 0.16)');
      ctx.fill();
      ctx.strokeStyle = duel.ahead ? 'rgba(0, 245, 160, 0.58)' : (duel.tied ? 'rgba(255, 212, 59, 0.65)' : 'rgba(255, 77, 109, 0.55)');
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = '800 12px PingFang SC, sans-serif';
      ctx.fillStyle = duel.ahead ? '#00F5A0' : (duel.tied ? '#FFD43B' : '#FF8A90');
      ctx.fillText(duel.headline, cx, pillY);

      // 微型发车直道动画对决
      drawGhostDuelTrack(padRect.x, duelY, padRect.w, duelH);
    }

    ctx.restore();
  }

  // 绘制 F1 碳纤维仪表盘 + 15 颗弧形/分段发光 RPM 转速灯带
  function drawTelemetryDash() {
    var x = dashRect.x;
    var y = dashRect.y;
    var w = dashRect.w;
    var h = dashRect.h;

    ctx.save();

    // 碳纤维仪表盘外壳
    var dGrad = ctx.createLinearGradient(x, y, x, y + h);
    dGrad.addColorStop(0, '#1B202E');
    dGrad.addColorStop(0.5, '#10141F');
    dGrad.addColorStop(1, '#090B12');
    ctx.fillStyle = dGrad;
    roundRectPath(ctx, x, y, w, h, 14);
    ctx.fill();

    ctx.strokeStyle = state === S_GO
      ? 'rgba(0, 245, 160, 0.62)'
      : (state === S_JUMP ? 'rgba(255, 30, 39, 0.72)' : 'rgba(255, 255, 255, 0.14)');
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // 15 颗弧形排布 F1 换挡 LED 灯带（左 5 绿 -> 中 5 红 -> 右 5 蓝紫）
    var ledCount = 15;
    var rpmNorm = Math.max(0, Math.min(1, (currentRpm - 3000) / 12000));
    var litLeds = Math.round(rpmNorm * ledCount);
    var ledMarginX = 18;
    var spanW = w - ledMarginX * 2;
    var stepX = spanW / (ledCount - 1);
    var baseLedY = y + 20;

    for (var i = 0; i < ledCount; i++) {
      var lx = x + ledMarginX + i * stepX;
      var normPos = (i / (ledCount - 1)) * 2 - 1; // -1..1
      // 向上微拱弧形排布，还原真车 F1 方向盘灯带
      var ly = baseLedY - (1 - normPos * normPos) * 7;
      var isOn = i < litLeds;
      var ledCol = i < 5 ? '#00F5A0' : (i < 10 ? '#FF1E27' : '#A855F7');

      if (isOn) {
        var lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, 10);
        lg.addColorStop(0, ledCol);
        lg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(lx, ly, 10, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(lx, ly, 4.1, 0, Math.PI * 2);
      ctx.fillStyle = isOn ? ledCol : 'rgba(255, 255, 255, 0.11)';
      ctx.fill();
    }

    // 底部数值读数行：左侧转速 RPM，中间档位，右侧操控遥测
    var infoY = y + h - 18;
    ctx.textBaseline = 'middle';

    ctx.textAlign = 'left';
    ctx.font = '800 13px -apple-system, PingFang SC, sans-serif';
    ctx.fillStyle = rpmNorm > 0.72 ? '#FF4D6D' : '#FFD43B';
    ctx.fillText(Math.round(currentRpm).toLocaleString() + ' RPM', x + 16, infoY);

    // 居中档位显示框
    ctx.textAlign = 'center';
    roundRectPath(ctx, x + w * 0.5 - 24, infoY - 11, 48, 22, 6);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 212, 59, 0.40)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = '900 12.5px PingFang SC, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('G ' + currentGear, x + w * 0.5, infoY);

    ctx.textAlign = 'right';
    ctx.font = '700 11px PingFang SC, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.fillText(controlMode === 'launch' ? 'CLUTCH LAUNCH' : 'INSTANT TAP', x + w - 16, infoY);

    ctx.restore();
  }

  // 绘制物理下沉感 F1 离合/起步踏板
  function drawPedal() {
    var px = padRect.x;
    var py = padRect.y;
    var pw = padRect.w;
    var ph = padRect.h;

    ctx.save();

    // 底座深黑沉槽
    ctx.fillStyle = '#05070B';
    roundRectPath(ctx, px, py, pw, ph, 20);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 物理下沉位移（按下沉 5px）
    var inset = 5;
    var pressOffset = padPressed ? 5 : 0;
    var ix = px + inset;
    var iy = py + inset + pressOffset;
    var iw = pw - inset * 2;
    var ih = ph - inset * 2 - pressOffset;

    var pGrad = ctx.createLinearGradient(ix, iy, ix, iy + ih);
    if (state === S_GO) {
      pGrad.addColorStop(0, '#134A36');
      pGrad.addColorStop(0.55, '#09271C');
      pGrad.addColorStop(1, '#04140E');
    } else if (state === S_JUMP) {
      pGrad.addColorStop(0, '#4A1219');
      pGrad.addColorStop(0.55, '#26080C');
      pGrad.addColorStop(1, '#140406');
    } else if (padPressed && controlMode === 'launch' && (state === S_ARMING || state === S_LIGHTING || state === S_HOLDING)) {
      pGrad.addColorStop(0, '#361A1E');
      pGrad.addColorStop(0.55, '#1D1017');
      pGrad.addColorStop(1, '#10090E');
    } else {
      pGrad.addColorStop(0, '#23293A');
      pGrad.addColorStop(0.55, '#151926');
      pGrad.addColorStop(1, '#0B0E17');
    }

    ctx.fillStyle = pGrad;
    roundRectPath(ctx, ix, iy, iw, ih, 16);
    ctx.fill();

    // 金属防滑条纹孔阵（踏板左右边缘）
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    for (var row = 0; row < 3; row++) {
      var gy = iy + ih * (0.28 + row * 0.22);
      ctx.fillRect(ix + 16, gy - 2, 16, 4);
      ctx.fillRect(ix + iw - 32, gy - 2, 16, 4);
    }

    // 顶部高光棱线（未按下时更明显，增强 3D 浮雕感）
    if (!padPressed) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ix + 18, iy + 1.5);
      ctx.lineTo(ix + iw - 18, iy + 1.5);
      ctx.stroke();
    }

    // 状态发光边框
    var rimColor = 'rgba(255, 255, 255, 0.16)';
    if (state === S_GO) rimColor = '#00F5A0';
    else if (state === S_JUMP) rimColor = '#FF1E27';
    else if (state === S_LIGHTING || state === S_HOLDING) rimColor = 'rgba(255, 77, 109, 0.65)';
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = 2;
    roundRectPath(ctx, ix, iy, iw, ih, 16);
    ctx.stroke();

    // 触控水波纹
    for (var i = ripples.length - 1; i >= 0; i--) {
      var r = ripples[i];
      ctx.save();
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.strokeStyle = (state === S_GO ? 'rgba(0, 245, 160, ' : 'rgba(255, 212, 59, ') + r.alpha + ')';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
      r.r += 11;
      r.alpha -= 0.042;
      if (r.alpha <= 0 || r.r >= r.maxR) ripples.splice(i, 1);
    }

    // 踏板中央核心提示文字
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var midX = ix + iw * 0.5;
    var midY = iy + ih * 0.44;

    if (state === S_IDLE) {
      ctx.font = '900 22px PingFang SC, sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(controlMode === 'launch' ? '按住离合踏板 · 启动五灯' : '轻触踏板 · 启动五灯', midX, midY);
      ctx.font = '600 12px PingFang SC, sans-serif';
      ctx.fillStyle = '#FFD43B';
      ctx.fillText(controlMode === 'launch' ? 'HOLD CLUTCH · RELEASE ON LIGHTS OUT' : 'LAUNCH CONTROL · TAP ON LIGHTS OUT', midX, midY + 26);
    } else if (state === S_ARMING || state === S_LIGHTING || state === S_HOLDING) {
      ctx.font = '900 21px PingFang SC, sans-serif';
      ctx.fillStyle = '#FF8A90';
      ctx.fillText(controlMode === 'launch' ? '死守离合！灯灭瞬间松手' : '盯紧红灯！灯灭瞬间猛拍', midX, midY);
      ctx.font = '600 12px PingFang SC, sans-serif';
      ctx.fillStyle = 'rgba(255, 138, 144, 0.72)';
      ctx.fillText(controlMode === 'launch' ? '提前松手将触发抢跑罚时' : '提前拍击将触发抢跑罚时', midX, midY + 25);
    } else if (state === S_GO) {
      ctx.font = '900 30px PingFang SC, sans-serif';
      ctx.fillStyle = '#00F5A0';
      ctx.shadowColor = 'rgba(0, 245, 160, 0.85)';
      ctx.shadowBlur = 18;
      ctx.fillText(controlMode === 'launch' ? '立刻松手弹射！' : '立刻拍击发车！', midX, midY + 4);
      ctx.shadowBlur = 0;
    } else if (state === S_JUMP) {
      ctx.font = '800 21px PingFang SC, sans-serif';
      ctx.fillStyle = '#FF4D6D';
      ctx.fillText(controlMode === 'launch' ? '按住踏板立即重开' : '轻触立即重开', midX, midY);
      ctx.font = '600 12px PingFang SC, sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.fillText('JUMP START PENALTY · RESET READY', midX, midY + 24);
    } else if (state === S_RESULT) {
      ctx.font = '800 20px PingFang SC, sans-serif';
      ctx.fillStyle = '#FFD43B';
      if (challengeMode === 'series' && seriesCurrentRound < (cfg.seriesRounds || 5)) {
        ctx.fillText(
          (controlMode === 'launch' ? '按住进入第 ' : '轻触进入第 ') + (seriesCurrentRound + 1) + '/5 轮',
          midX,
          midY
        );
      } else {
        ctx.fillText(controlMode === 'launch' ? '按住踏板再测一次' : '轻触踏板再测一次', midX, midY);
      }
      ctx.font = '600 11.5px PingFang SC, sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
      ctx.fillText('上方按钮可直达排行榜或生成车手执照卡', midX, midY + 24);
    }

    ctx.restore();
  }

  function stepAnimation(dt) {
    animClock += dt;

    if (greenPulseAlpha > 0) greenPulseAlpha = Math.max(0, greenPulseAlpha - dt * 2.5);
    if (jumpFlashAlpha > 0) jumpFlashAlpha = Math.max(0, jumpFlashAlpha - dt * 3.0);
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);

    // 赛道速度滚动与速度线更新
    var roadSpeed = 0.22;
    if (state === S_GO) roadSpeed = 3.8;
    else if (state === S_RESULT && duelAnimTime < 1.8) roadSpeed = 2.6;
    else if (state === S_LIGHTING || state === S_HOLDING) roadSpeed = 0.48;
    roadScroll += dt * roadSpeed;

    for (var i = 0; i < speedLines.length; i++) {
      speedLines[i].depth += dt * speedLines[i].speed * (state === S_GO ? 1.8 : 1.1);
      if (speedLines[i].depth >= 1) speedLines[i].depth -= 1;
    }

    // 转速表真实惯性平滑 + 红区微颤抖动
    var jitter = (state === S_HOLDING || state === S_LIGHTING || state === S_GO)
      ? (Math.sin(animClock * 48) * 260 + Math.cos(animClock * 73) * 140)
      : Math.sin(animClock * 9) * 85;
    currentRpm += (targetRpm - currentRpm) * Math.min(1, dt * 11) + jitter * dt * 8;
    currentRpm = Math.max(3200, Math.min(15200, currentRpm));

    if (state === S_RESULT && duelPlaying) {
      duelAnimTime += dt;
      if (duelAnimTime > 0.65 && duelAnimTime < 1.45) {
        currentGear = '3';
        targetRpm = 13200;
      } else if (duelAnimTime >= 1.45) {
        targetRpm = 5600;
        currentGear = 'N';
      }
    }

    for (var p = exhaustParticles.length - 1; p >= 0; p--) {
      var ep = exhaustParticles[p];
      ep.x += ep.vx * dt;
      ep.y += ep.vy * dt;
      ep.alpha -= dt * 2.6;
      if (ep.alpha <= 0) exhaustParticles.splice(p, 1);
    }
  }

  function loop(timestamp) {
    if (!lastAnimTime) lastAnimTime = timestamp;
    var dt = Math.min(0.05, Math.max(0.001, (timestamp - lastAnimTime) / 1000));
    lastAnimTime = timestamp;

    stepAnimation(dt);

    ctx.save();
    ctx.scale(dpr, dpr);

    // 抢跑高频微震
    if (shakeTime > 0) {
      var mag = 7 * (shakeTime / 0.42);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    drawBackground();
    drawGantry();
    drawCenterStage();
    drawTelemetryDash();
    drawPedal();

    // 抢跑全屏赤红警示脉冲
    if (jumpFlashAlpha > 0.01) {
      ctx.fillStyle = 'rgba(255, 30, 39, ' + (jumpFlashAlpha * 0.42) + ')';
      ctx.fillRect(0, 0, width, height);
    }

    ctx.restore();

    requestAnimationFrame(loop);
  }

  // -------------------------
  // 端能力与全量无内联事件绑定
  // -------------------------

  function openLicenseModal() {
    var modal = $('license-modal');
    var img = $('license-card-preview');
    if (!modal || !img || !License) return;

    var isSeriesDone = challengeMode === 'series' && seriesAvgMs > 0;
    var targetMs = isSeriesDone ? seriesAvgMs : (currentReactionMs > 0 ? currentReactionMs : (bestSingleMs > 0 ? bestSingleMs : 185));
    var duel = isSeriesDone ? calcGhostDuel(targetMs) : (currentDuel || calcGhostDuel(targetMs));
    var myRankInfo = Leaderboard && Leaderboard.getCachedMyRank ? Leaderboard.getCachedMyRank() : null;
    var prof = Leaderboard && Leaderboard.getCachedProfile ? Leaderboard.getCachedProfile() : null;
    var nick = (prof && (prof.nickName || prof.nickname || prof.name)) || (myRankInfo && myRankInfo.nickname) || '围场挑战者';

    var cardData = {
      mode: challengeMode,
      controlMode: controlMode,
      scoreMs: targetMs,
      tier: matchTier(targetMs),
      beatPercent: calcBeatPercent(targetMs),
      ghostSummary: duel.headline,
      seriesList: seriesResults,
      avgMs: seriesAvgMs > 0 ? seriesAvgMs : targetMs,
      stability: seriesStability || cfg.stabilityGrades[0],
      nickname: nick,
      rank: myRankInfo && myRankInfo.rank ? myRankInfo.rank : 0
    };

    License.generateCard(cardData).then(function (url) {
      img.src = url;
      modal.classList.add('open');
      modal.style.display = 'flex';
    });
  }

  function showVideoModal(videoUrl, blob, durationMs) {
    var modal = $('video-modal');
    var videoEl = $('video-preview');
    var btnDownload = $('btn-download-video');
    if (!modal) return;

    lastRecordedBlob = blob || null;
    lastRecordedSecs = Math.max(1, Math.round((durationMs || 5000) / 1000));

    if (videoEl) videoEl.src = videoUrl || '';
    if (btnDownload) {
      btnDownload.href = videoUrl || '#';
      btnDownload.download = 'f1-reaction-' + lastRecordedSecs + 's.mp4';
    }
    modal.classList.add('open');
    modal.style.display = 'flex';
  }

  function bindEvents() {
    // Canvas 发车踏板交互（弹窗打开时不响应，防止误穿透）
    function onStageDown(ev) {
      if (isAnyModalOpen()) return;
      if (ev && ev.cancelable) ev.preventDefault();
      if (isPointerActive) return;
      isPointerActive = true;

      var clientX = ev.touches && ev.touches[0] ? ev.touches[0].clientX : ev.clientX;
      var clientY = ev.touches && ev.touches[0] ? ev.touches[0].clientY : ev.clientY;
      var rect = canvas.getBoundingClientRect();
      addRipple(clientX - rect.left, clientY - rect.top);
      handlePedalDown();
    }

    function onStageUp(ev) {
      if (!isPointerActive) return;
      isPointerActive = false;
      if (ev && ev.cancelable) ev.preventDefault();
      handlePedalUp();
    }

    canvas.addEventListener('touchstart', onStageDown, { passive: false });
    canvas.addEventListener('touchend', onStageUp, { passive: false });
    canvas.addEventListener('touchcancel', onStageUp, { passive: false });
    canvas.addEventListener('mousedown', onStageDown);
    window.addEventListener('mouseup', onStageUp);

    // 挑战模式（单次 / 5连发）
    bindFastTap($('tab-mode-single'), function () {
      setChallengeMode('single');
      showToast('已切换：单次极限冲刺');
    });
    bindFastTap($('tab-mode-series'), function () {
      setChallengeMode('series');
      showToast('已切换：5 连发稳定度排位');
    });

    // 操控方式（弹射起步 / 极速拍停）
    bindFastTap($('tab-ctrl-launch'), function () {
      setControlMode('launch');
      showToast('弹射起步：按住蓄力，灯灭松手');
    });
    bindFastTap($('tab-ctrl-tap'), function () {
      setControlMode('tap');
      showToast('极速拍停：灯灭瞬间猛拍屏幕');
    });

    // 排行榜入口（顶部工具条 + 结算浮条）
    var openRankHandler = function () {
      if (!Leaderboard) return;
      var board = challengeMode === 'series' ? Leaderboard.BOARD_SERIES : Leaderboard.BOARD_SINGLE;
      Leaderboard.openModal(board);
    };
    bindFastTap($('btn-rank'), openRankHandler);
    bindFastTap($('btn-result-rank'), openRankHandler);

    // 排行榜内 4 周期 Tab（日榜 / 周榜 / 月榜 / 全年榜）
    var periodTabs = document.querySelectorAll('.rank-period-tab');
    for (var i = 0; i < periodTabs.length; i++) {
      (function (tab) {
        bindFastTap(tab, function () {
          var p = tab.getAttribute('data-period') || 'day';
          if (Leaderboard) Leaderboard.renderUI(p, Leaderboard.getCurrentBoard());
        });
      })(periodTabs[i]);
    }

    // 排行榜内榜位切换（单次极限 / 5连发均值）
    var boardBtns = document.querySelectorAll('.rank-board-btn');
    for (var j = 0; j < boardBtns.length; j++) {
      (function (btn) {
        bindFastTap(btn, function () {
          var b = Number(btn.getAttribute('data-board')) || 1;
          if (Leaderboard) Leaderboard.renderUI(Leaderboard.getCurrentPeriod(), b);
        });
      })(boardBtns[j]);
    }

    // 排行榜保存与晒榜
    bindFastTap($('btn-save-rank-poster'), function () {
      if (Leaderboard) Leaderboard.exportRankPoster('save', showToast);
    });
    bindFastTap($('btn-share-rank-poster'), function () {
      if (Leaderboard) Leaderboard.exportRankPoster('share', showToast);
    });

    // 执照战绩卡入口（顶部工具条 + 结算浮条）
    bindFastTap($('btn-license'), openLicenseModal);
    bindFastTap($('btn-result-license'), openLicenseModal);

    // 结算浮条「再测一次 / 下一把」
    bindFastTap($('btn-result-again'), function () {
      if (controlMode === 'launch') {
        state = S_IDLE;
        updateResultQuickBar();
        showToast('按住下方离合踏板开始新一轮');
      } else {
        startRound();
      }
    });

    // 声音开关
    var btnSound = $('btn-sound');
    bindFastTap(btnSound, function () {
      if (!Audio) return;
      var isM = Audio.toggleMute();
      btnSound.textContent = isM ? '静音' : '声音';
      btnSound.classList.toggle('muted', isM);
      showToast(isM ? '声音已关闭' : '引擎音效已开启');
    });

    // 59s 录屏（停录后对齐老游戏逻辑，直接转码写入并跳转小红书发笔记页面）
    var btnRecord = $('btn-record');
    bindFastTap(btnRecord, function () {
      if (!Recorder) return;
      if (recBusy) {
        showToast('视频正在处理中，请稍候');
        return;
      }
      if (Recorder.isRecording()) {
        if (Recorder.stop()) {
          recBusy = true;
          btnRecord.classList.remove('recording');
          btnRecord.textContent = '处理中';
        } else {
          recBusy = false;
          btnRecord.classList.remove('recording');
          btnRecord.textContent = '录屏';
        }
        return;
      }
      Recorder.start(canvas, {
        onStart: function () {
          btnRecord.classList.add('recording');
          btnRecord.textContent = '录制 59s';
          showToast('开始录屏（最长 59 秒，带引擎音轨）');
        },
        onTick: function (elapsed, rem) {
          var left = Math.max(0, Math.ceil(rem / 1000));
          btnRecord.textContent = '录制 ' + left + 's';
        },
        onFinish: function (res) {
          recBusy = true;
          btnRecord.classList.remove('recording');
          btnRecord.textContent = '处理中';
          lastRecordedBlob = res.blob || null;
          lastRecordedSecs = Math.max(1, Math.round((res.durationMs || 5000) / 1000));
          showToast('正在生成视频并打开发布页...');
          var bestMsForNote = currentReactionMs > 0 ? currentReactionMs : bestSingleMs;
          var tierForNote = bestMsForNote > 0 ? matchTier(bestMsForNote) : null;
          var duelForNote = bestMsForNote > 0 ? (currentDuel || calcGhostDuel(bestMsForNote)) : null;
          Recorder.postVideoNote(lastRecordedBlob, {
            secs: lastRecordedSecs,
            bestMs: bestMsForNote,
            tierTitle: tierForNote ? tierForNote.title : '',
            duelHeadline: duelForNote ? duelForNote.headline : ''
          }, function (ok, msg) {
            recBusy = false;
            btnRecord.textContent = '录屏';
            if (res.url) {
              setTimeout(function () {
                try { URL.revokeObjectURL(res.url); } catch (e) {}
              }, 10000);
            }
            if (msg) showToast(msg);
          });
        },
        onError: function (err) {
          recBusy = false;
          btnRecord.classList.remove('recording');
          btnRecord.textContent = '录屏';
          showToast('录屏提示：' + (err && err.message ? err.message : '当前环境暂不支持'));
        }
      });
    });

    // 底部常驻品牌名片（优先原生关注弹窗，失效时自动降级方案 A+）
    bindFastTap($('follow-nudge-card'), function () {
      if (Follow) Follow.showCardGuide(showToast);
    });
    bindFastTap($('btn-nudge-open'), function () {
      if (Follow) Follow.showCardGuide(showToast);
    });

    // 所有弹窗关闭按钮、遮罩与「我知道了」全 JS 防穿透绑定
    bindModalClose('rank-modal', 'btn-close-rank-modal');
    bindModalClose('license-modal', 'btn-close-license-modal');
    bindModalClose('video-modal', 'btn-close-video-modal');
    bindModalClose('follow-guide-modal', 'btn-close-follow-modal', 'btn-ack-follow-modal');

    // 保存车手执照到相册
    bindFastTap($('btn-save-license-card'), function () {
      var img = $('license-card-preview');
      if (img && img.src && License) {
        License.saveImage(img.src, function (ok, msg) {
          showToast(ok ? '车手执照已保存到手机相册' : (msg || '保存失败'));
        }, 'f1-super-license.png');
      }
    });

    // 发笔记晒执照卡
    bindFastTap($('btn-share-license-card'), function () {
      var img = $('license-card-preview');
      if (img && img.src && License) {
        var ms = currentReactionMs > 0 ? currentReactionMs : (bestSingleMs || 185);
        var duel = currentDuel || calcGhostDuel(ms);
        License.shareCard(img.src, {
          title: ('F1发车测出' + (ms / 1000).toFixed(3) + '秒，你敢来战吗').slice(0, 20),
          content: '#小红书小工具 刚测出我的 F1 极速发车成绩 ' + (ms / 1000).toFixed(3) + ' 秒，直道对决结果：' + duel.headline + '！分享给朋友一起来领车手执照。\n\n#Alex游戏百宝箱 #F1极速发车反应 #反应速度测试'
        }, function (ok, msg) {
          if (msg) showToast(msg);
        });
      }
    });

    // 录屏发视频笔记
    bindFastTap($('btn-post-video'), function () {
      if (!Recorder) return;
      Recorder.postVideoNote(lastRecordedBlob, {
        secs: lastRecordedSecs,
        bestMs: currentReactionMs > 0 ? currentReactionMs : bestSingleMs
      }, function (ok, msg) {
        if (msg) showToast(msg);
      });
    });
  }

  function init() {
    canvas = $('stage-canvas');
    if (!canvas) return;
    ctx = canvas.getContext('2d');

    initSpeedLines();
    syncTopSafeInset();
    resize();
    window.addEventListener('resize', resize);

    loadRecords();
    bindEvents();
    requestAnimationFrame(loop);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  var F1Game = {
    startRound: startRound,
    triggerGo: triggerGo,
    triggerJumpStart: triggerJumpStart,
    completeReaction: completeReaction,
    handlePedalDown: handlePedalDown,
    handlePedalUp: handlePedalUp,
    setChallengeMode: setChallengeMode,
    setControlMode: setControlMode,
    matchTier: matchTier,
    calcBeatPercent: calcBeatPercent,
    calcStability: calcStability,
    calcGhostDuel: calcGhostDuel,
    getState: function () { return state; },
    getChallengeMode: function () { return challengeMode; },
    getControlMode: function () { return controlMode; },
    getCurrentReactionMs: function () { return currentReactionMs; },
    getCurrentDuel: function () { return currentDuel; }
  };

  root.F1Game = F1Game;
})(typeof window !== 'undefined' ? window : this);
