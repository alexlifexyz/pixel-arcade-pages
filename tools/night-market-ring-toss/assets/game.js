(function (root) {
  'use strict';

  var DATA = root.RT_DATA;
  var ENGINE = root.RT_ENGINE;
  var RENDERER3D = root.RT_RENDERER3D;
  var AUDIO = root.RT_AUDIO;
  var CARD = root.RT_CARD;

  var canvas = document.getElementById('stage');
  var r3d = RENDERER3D.createRenderer3D(canvas);
  var engine = ENGINE.createEngine(20261203);

  var elGoal = document.getElementById('hud-goal');
  var elRings = document.getElementById('hud-rings');
  var elLevelBadge = document.getElementById('hud-level');
  var elCombo = document.getElementById('hud-combo');
  var elMuteBtn = document.getElementById('btn-mute');
  var elRecBtn = document.getElementById('btn-record');
  var elToast = document.getElementById('toast');
  var elHint = document.getElementById('aim-hint');
  var elFloatLayer = document.getElementById('float-layer');

  var btnMode = document.getElementById('btn-mode');
  var btnRotLeft = document.getElementById('btn-rot-left');
  var btnRotCenter = document.getElementById('btn-rot-center');
  var btnRotRight = document.getElementById('btn-rot-right');

  var modalStall = document.getElementById('modal-stall');
  var stallListEl = document.getElementById('stall-list');
  var modalPrizes = document.getElementById('modal-prizes');
  var prizesSummaryEl = document.getElementById('prizes-summary');
  var prizesBodyEl = document.getElementById('prizes-body');
  var tabBagBtn = document.getElementById('tab-bag');
  var tabDexBtn = document.getElementById('tab-dex');
  var btnPrizes = document.getElementById('btn-prizes');
  var modalResult = document.getElementById('modal-result');
  var elResTitle = document.getElementById('res-title');
  var elResScore = document.getElementById('res-score');
  var elResSub = document.getElementById('res-sub');
  var elResCatches = document.getElementById('res-catches');
  var elResRate = document.getElementById('res-rate');
  var elResCombo = document.getElementById('res-combo');
  var btnNextLevel = document.getElementById('btn-next-level');

  var activePrizeTab = 'bag';
  var prizeHintShown = false;

  var viewSize = { w: DATA.STAGE_W, h: DATA.STAGE_H };
  var drag = { active: false, pointerId: null, startX: 0, startY: 0, curX: 0, curY: 0 };
  var toastTimer = null;
  var lastTime = 0;
  var recCanvas = null;
  var recCtx = null;
  var recStartGuardAt = 0;
  var currentAzimuth = 0;

  function ensureRecCanvas() {
    if (recCanvas && recCtx) return recCanvas;
    var appEl = document.getElementById('app') || document.body;
    recCanvas = document.createElement('canvas');
    recCanvas.width = 384;
    recCanvas.height = 832;
    recCanvas.className = 'rec-mirror-canvas';
    appEl.insertBefore(recCanvas, appEl.firstChild);
    recCtx = recCanvas.getContext('2d', { alpha: false });
    return recCanvas;
  }

  function blitRecFrame() {
    if (!recCanvas || !recCtx || !canvas) return;
    try {
      recCtx.drawImage(canvas, 0, 0, recCanvas.width, recCanvas.height);
      if (root.XhsRecorder && typeof root.XhsRecorder.requestFrame === 'function') {
        root.XhsRecorder.requestFrame();
      }
    } catch (e) {}
  }

  function bindFastTap(el, handler) {
    if (!el || typeof handler !== 'function') return;
    var lastTapAt = 0;
    var invoke = function (e) {
      var now = Date.now();
      if (now - lastTapAt < 260) return;
      lastTapAt = now;
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      handler(e);
    };
    el.addEventListener('pointerup', invoke);
    el.addEventListener('click', invoke);
  }

  function showToast(msg) {
    if (!elToast) return;
    elToast.textContent = msg;
    elToast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      elToast.classList.remove('show');
    }, 2400);
  }

  function applyAzimuth(az) {
    // 允许左右大幅环绕（-115 度到 +115 度），从正面、左侧、右侧多方位绕开障碍精准套圈
    var clamped = Math.max(-2.0, Math.min(2.0, az));
    currentAzimuth = clamped;
    r3d.setAzimuth(clamped);
    engine.applyAction({ type: 'set_azimuth', azimuth: clamped });
  }

  function loadSavedProgress() {
    try {
      var raw = (root.xhsBridge && root.xhsBridge.getItem) ? root.xhsBridge.getItem('rt_progress_v2') : localStorage.getItem('rt_progress_v2');
      if (raw) {
        var parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        engine.applyAction({
          type: 'load_progress',
          bestScore: Number(parsed.bestScore || 0),
          maxUnlockedLevel: Number(parsed.maxUnlockedLevel || 1),
          unlocked: parsed.unlocked || {}
        });
      }
    } catch (e) {}
  }

  function saveProgress(st) {
    try {
      var payload = JSON.stringify({
        bestScore: st.bestScore,
        maxUnlockedLevel: st.maxUnlockedLevel,
        unlocked: st.unlocked
      });
      if (root.xhsBridge && root.xhsBridge.setItem) {
        root.xhsBridge.setItem('rt_progress_v2', payload);
      } else {
        localStorage.setItem('rt_progress_v2', payload);
      }
    } catch (e) {}
  }

  function resizeCanvas() {
    var rect = canvas.getBoundingClientRect();
    var cssW = Math.max(1, rect.width || window.innerWidth || DATA.STAGE_W);
    var cssH = Math.max(1, rect.height || window.innerHeight || DATA.STAGE_H);
    viewSize = { w: cssW, h: cssH };
    r3d.resize(cssW, cssH);
  }

  function clientToNorm(clientX, clientY) {
    var rect = canvas.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  function computeAimFromDrag(sx, sy, cx, cy) {
    var dy = cy - sy;
    var w = viewSize.w || 393;
    var h = viewSize.h || 852;
    var aimX = 0;
    var power = 0.5;
    if (dy >= 10) {
      power = Math.max(0.08, Math.min(1.0, dy / (h * 0.16)));
      aimX = Math.max(-0.88, Math.min(0.88, (cx - w * 0.5) / (w * 0.36)));
    } else {
      var up = Math.max(0, -dy);
      power = Math.max(0.08, Math.min(1.0, up / (h * 0.25)));
      aimX = Math.max(-0.88, Math.min(0.88, ((cx - sx) / (w * 0.32)) + (sx - w * 0.5) / (w * 0.50)));
    }
    return { aimX: aimX, power: power, moved: Math.abs(dy) >= 14 };
  }

  function syncHud(st) {
    if (elGoal) elGoal.textContent = st.catches + '/' + st.targetCatches + ' 件';
    if (elRings) elRings.textContent = st.ringsLeft + '/' + st.ringsTotal;
    if (elLevelBadge) elLevelBadge.textContent = st.stallName;
    if (btnPrizes) {
      var bagCount = (st.caughtList && st.caughtList.length) || 0;
      btnPrizes.textContent = '战利品 ' + bagCount;
    }
    if (btnMode) {
      var isRoll = st.throwMode === 'roll';
      btnMode.textContent = isRoll ? '滚圈模式' : '高抛模式';
      btnMode.classList.toggle('roll-active', isRoll);
    }
    if (elCombo) {
      if (st.combo >= 2) {
        elCombo.textContent = st.combo + ' 连中';
        elCombo.classList.add('show');
      } else {
        elCombo.classList.remove('show');
      }
    }
    if (elHint) {
      if (st.goldRingReady && !st.aiming && st.phase === 'playing') {
        elHint.textContent = '黄金加宽圈就绪（双倍积分）';
        elHint.className = 'aim-hint gold show';
      } else if (!st.hasThrownOnce && !st.aiming && st.phase === 'playing') {
        elHint.textContent = st.throwMode === 'roll'
          ? '下拉蓄力贴地滚圈 · 下方可切方位与高抛'
          : '下拉蓄力高抛套圈 · 下方可切滚圈与绕摊方位';
        elHint.className = 'aim-hint show';
      } else {
        elHint.className = 'aim-hint';
      }
    }
  }

  function renderFloatingTexts(st) {
    if (!elFloatLayer) return;
    if (!st.floatingTexts || st.floatingTexts.length === 0) {
      if (elFloatLayer.childNodes.length > 0) elFloatLayer.innerHTML = '';
      return;
    }
    var html = '';
    for (var i = 0; i < st.floatingTexts.length; i++) {
      var ft = st.floatingTexts[i];
      var sp = r3d.projectToScreen(ft.x, ft.z, ft.y + 0.16, viewSize.w, viewSize.h);
      var alpha = Math.min(1, ft.life / 0.35).toFixed(2);
      html += '<div class="float-pill ' + ft.tone + '" style="left:' + sp.x.toFixed(1) + 'px;top:' + sp.y.toFixed(1) + 'px;opacity:' + alpha + '">' + ft.text + '</div>';
    }
    elFloatLayer.innerHTML = html;
  }

  function renderStallModal() {
    if (!stallListEl) return;
    var st = engine.getState();
    stallListEl.innerHTML = '';
    for (var i = 0; i < DATA.STALLS.length; i++) {
      (function (idx) {
        var stall = DATA.STALLS[idx];
        var unlocked = stall.level <= (st.maxUnlockedLevel || 1);
        var btn = document.createElement('button');
        btn.className = 'stall-item' + (st.stallIndex === idx ? ' active' : '') + (unlocked ? '' : ' locked');
        var statusTxt = !unlocked ? '未解锁' : (stall.level < (st.maxUnlockedLevel || 1) ? '已通关' : (st.stallIndex === idx ? '当前摊位' : '已解锁'));
        var descTxt = unlocked ? stall.subtitle : ('请先通关第 ' + (stall.level - 1) + ' 关后自动解锁');
        btn.innerHTML =
          '<div class="stall-item-head">' +
            '<div class="stall-item-title">' + stall.name + '</div>' +
            '<span class="stall-status ' + (unlocked ? 'open' : 'lock') + '">' + statusTxt + '</span>' +
          '</div>' +
          '<div class="stall-item-desc">' + descTxt + '</div>';
        btn.addEventListener('click', function () {
          AUDIO.playClick();
          if (!unlocked) {
            showToast('需先通关第 ' + (stall.level - 1) + ' 关才能挑战');
            return;
          }
          engine.applyAction({ type: 'select_stall', stallIndex: idx });
          closeModals();
          syncHud(engine.getState());
          showToast('已切换至 ' + stall.name);
        });
        stallListEl.appendChild(btn);
      })(i);
    }
  }

  function getPrizeFirstLevelMap() {
    var map = {};
    for (var i = 0; i < DATA.STALLS.length; i++) {
      var stall = DATA.STALLS[i];
      for (var j = 0; j < stall.layout.length; j++) {
        var pid = stall.layout[j].prize;
        if (!map[pid]) map[pid] = stall.level;
      }
      var pool = stall.refillPool || [];
      for (var k = 0; k < pool.length; k++) {
        if (!map[pool[k]]) map[pool[k]] = stall.level;
      }
    }
    return map;
  }

  function renderPrizesModal() {
    if (!prizesBodyEl) return;
    var st = engine.getState();
    var allKeys = Object.keys(DATA.PRIZES);
    var unlocked = st.unlocked || {};
    var ownedKinds = 0;
    for (var i = 0; i < allKeys.length; i++) {
      if ((unlocked[allKeys[i]] || 0) > 0) ownedKinds++;
    }
    var bag = st.caughtList || [];
    if (prizesSummaryEl) {
      prizesSummaryEl.textContent = '本局套中 ' + bag.length + ' 件（估价约 ' + (st.estTotal || 0) + ' 元）· 图鉴已收集 ' + ownedKinds + '/' + allKeys.length + ' 种';
    }
    if (tabBagBtn) tabBagBtn.className = 'prize-tab' + (activePrizeTab === 'bag' ? ' active' : '');
    if (tabDexBtn) tabDexBtn.className = 'prize-tab' + (activePrizeTab === 'dex' ? ' active' : '');

    if (activePrizeTab === 'bag') {
      if (bag.length === 0) {
        prizesBodyEl.innerHTML = '<div class="prize-empty">当前摊位暂未套中奖品。<br>下拉蓄力甩出或滚出彩圈，套中的每件奖品都会收进这里。</div>';
        return;
      }
      var html = '';
      for (var b = bag.length - 1; b >= 0; b--) {
        var item = bag[b];
        var rareTxt = item.rarity === 'epic' ? '镇摊大奖' : (item.rarity === 'rare' ? '稀有好礼' : '摊位小物');
        var imgSrc = 'assets/prizes/' + item.prizeId + '.png';
        html +=
          '<div class="prize-bag-row">' +
            '<div class="prize-bag-left">' +
              '<span class="prize-thumb-box"><img class="prize-thumb" src="' + imgSrc + '" alt="' + item.name + '"></span>' +
              '<div>' +
                '<div class="prize-bag-name">' + item.name + (item.isGold ? ' · 金圈双倍' : '') + '</div>' +
                '<div class="prize-bag-meta">' + rareTxt + ' · 趣味估价约 ' + item.gainedEst + ' 元</div>' +
              '</div>' +
            '</div>' +
            '<div class="prize-bag-score">+' + item.gainedScore + ' 分</div>' +
          '</div>';
      }
      prizesBodyEl.innerHTML = html;
      return;
    }

    var levelMap = getPrizeFirstLevelMap();
    var dexHtml = '<div class="prize-dex-grid">';
    for (var d = 0; d < allKeys.length; d++) {
      var pk = allKeys[d];
      var p = DATA.PRIZES[pk];
      var cnt = unlocked[pk] || 0;
      var owned = cnt > 0;
      var sub = owned ? ('累计套中 ' + cnt + ' 次 · +' + p.score + '分') : ('第 ' + (levelMap[pk] || 1) + ' 关出现');
      var dexImg = 'assets/prizes/' + pk + '.png';
      dexHtml +=
        '<div class="prize-dex-card' + (owned ? '' : ' unowned') + '">' +
          '<span class="prize-thumb-box"><img class="prize-thumb" src="' + dexImg + '" alt="' + p.name + '"></span>' +
          '<div>' +
            '<div class="prize-dex-name">' + (owned ? p.name : '未收集奖品') + '</div>' +
            '<div class="prize-dex-sub">' + sub + '</div>' +
          '</div>' +
        '</div>';
    }
    dexHtml += '</div>';
    prizesBodyEl.innerHTML = dexHtml;
  }

  function openPrizesModal(defaultTab) {
    AUDIO.activate();
    AUDIO.playClick();
    if (defaultTab) activePrizeTab = defaultTab;
    engine.applyAction({ type: 'pause' });
    renderPrizesModal();
    if (modalPrizes) modalPrizes.classList.add('open');
  }

  function openStallModal() {
    AUDIO.activate();
    AUDIO.playClick();
    engine.applyAction({ type: 'pause' });
    renderStallModal();
    if (modalStall) modalStall.classList.add('open');
  }

  function openResultModal(st, payload) {
    var rate = st.ringsThrown > 0 ? Math.round((st.catches / st.ringsThrown) * 100) : 0;
    var passed = payload ? payload.passed : (st.catches >= st.targetCatches);
    if (elResTitle) elResTitle.textContent = passed ? '闯关成功' : '本局结算';
    if (elResScore) elResScore.textContent = st.score + ' 分';
    if (elResSub) {
      elResSub.textContent = st.stallName + ' · 战利品趣味估价约 ' + (st.estTotal || 0) + ' 元';
    }
    if (elResCatches) elResCatches.textContent = st.catches + ' 件';
    if (elResRate) elResRate.textContent = rate + '%';
    if (elResCombo) elResCombo.textContent = st.maxCombo + ' 连';
    if (btnNextLevel) {
      btnNextLevel.style.display = (passed && st.stallIndex < DATA.STALLS.length - 1) ? 'block' : 'none';
    }
    if (modalResult) modalResult.classList.add('open');
    saveProgress(st);
    if (root.xhsBridge && typeof root.xhsBridge.submitScore === 'function') {
      try { root.xhsBridge.submitScore({ board: 'night_market_ring_toss', score: st.score }); } catch (e) {}
    }
    if (root.FollowNudge && typeof root.FollowNudge.showMenuGuide === 'function') {
      root.FollowNudge.showMenuGuide('更多夜市解压小工具', '1. 点右上角「···」  2. 点作者旁关注进主页', false);
    }
  }

  function closeModals() {
    if (modalStall) modalStall.classList.remove('open');
    if (modalPrizes) modalPrizes.classList.remove('open');
    if (modalResult) modalResult.classList.remove('open');
    engine.applyAction({ type: 'resume' });
  }

  function handleEngineEvents(st) {
    for (var i = 0; i < st.events.length; i++) {
      var ev = st.events[i];
      if (ev.type === 'throw') {
        AUDIO.playThrow(ev.payload.isGold);
        if (root.xhsBridge) root.xhsBridge.vibrate('light');
      } else if (ev.type === 'catch') {
        AUDIO.playCatch(ev.payload.combo, ev.payload.rarity === 'epic');
        if (root.xhsBridge) root.xhsBridge.vibrate(ev.payload.rarity === 'epic' ? 'heavy' : 'medium');
        saveProgress(st);
        if (btnPrizes) {
          btnPrizes.classList.add('bump');
          setTimeout(function () {
            if (btnPrizes) btnPrizes.classList.remove('bump');
          }, 320);
        }
        if (!prizeHintShown) {
          prizeHintShown = true;
          showToast('奖品已收进战利品柜，点右上角可查看');
        }
      } else if (ev.type === 'refill') {
        AUDIO.playRefill();
      } else if (ev.type === 'rim_bounce') {
        AUDIO.playRimBounce();
        if (root.xhsBridge) root.xhsBridge.vibrate('light');
      } else if (ev.type === 'goose_dodge') {
        AUDIO.playGooseDodge();
        if (root.xhsBridge) root.xhsBridge.vibrate('light');
      } else if (ev.type === 'floor_hit') {
        AUDIO.playFloorHit();
      } else if (ev.type === 'round_over') {
        AUDIO.playRoundOver(ev.payload.passed);
        openResultModal(st, ev.payload);
      }
    }
  }

  function bindEvents() {
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('pointerdown', function () { AUDIO.activate(); }, { passive: true });
    window.addEventListener('touchstart', function () { AUDIO.activate(); }, { passive: true });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) AUDIO.resume(); });
    window.addEventListener('pageshow', function () { AUDIO.resume(); });
    window.addEventListener('focus', function () { AUDIO.resume(); });
    if (root.xhs && typeof root.xhs.onShow === 'function') {
      try { root.xhs.onShow(function () { AUDIO.resume(); }); } catch (e) {}
    }

    // 单指下拉蓄力抛圈/滚圈；双指捏合缩放 & 双指左右滑动自由旋转方位
    var activePts = {};
    var lastPinchDist = 0;
    var lastTwoMidX = 0;

    function getTwoFingerInfo() {
      var ids = Object.keys(activePts);
      if (ids.length < 2) return null;
      var a = activePts[ids[0]];
      var b = activePts[ids[1]];
      return {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        midX: (a.x + b.x) * 0.5
      };
    }

    canvas.addEventListener('pointerdown', function (e) {
      AUDIO.activate();
      activePts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(activePts).length >= 2) {
        drag.active = false;
        engine.step(0, { aiming: false });
        var info = getTwoFingerInfo();
        lastPinchDist = info ? info.dist : 0;
        lastTwoMidX = info ? info.midX : 0;
        return;
      }

      var st = engine.getState();
      if (st.phase !== 'playing' || st.ringsLeft <= 0) return;
      var pt = clientToNorm(e.clientX, e.clientY);
      if (pt.y < 140 || pt.y > viewSize.h - 68) return;
      drag.active = true;
      drag.pointerId = e.pointerId;
      drag.startX = pt.x;
      drag.startY = pt.y;
      drag.curX = pt.x;
      drag.curY = pt.y;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      engine.step(0, { aiming: true, aimX: Math.max(-0.88, Math.min(0.88, (pt.x - viewSize.w * 0.5) / (viewSize.w * 0.36))), aimPower: 0.45 });
    });

    canvas.addEventListener('pointermove', function (e) {
      if (activePts[e.pointerId]) activePts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(activePts).length >= 2) {
        var info = getTwoFingerInfo();
        if (info && lastPinchDist > 0) {
          r3d.zoomBy((lastPinchDist - info.dist) * 0.025);
          applyAzimuth(currentAzimuth - (info.midX - lastTwoMidX) * 0.006);
        }
        if (info) {
          lastPinchDist = info.dist;
          lastTwoMidX = info.midX;
        }
        return;
      }

      if (!drag.active || e.pointerId !== drag.pointerId) return;
      var pt = clientToNorm(e.clientX, e.clientY);
      drag.curX = pt.x;
      drag.curY = pt.y;
      var aim = computeAimFromDrag(drag.startX, drag.startY, drag.curX, drag.curY);
      engine.step(0, { aiming: true, aimX: aim.aimX, aimPower: aim.power });
    });

    function endDrag(e) {
      delete activePts[e.pointerId];
      if (Object.keys(activePts).length < 2) lastPinchDist = 0;
      if (!drag.active || (e.pointerId !== undefined && e.pointerId !== drag.pointerId)) return;
      drag.active = false;
      var aim = computeAimFromDrag(drag.startX, drag.startY, drag.curX, drag.curY);
      if (aim.moved) {
        engine.throwRing(aim.aimX, aim.power);
      } else {
        engine.step(0, { aiming: false });
      }
    }

    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', function (e) {
      delete activePts[e.pointerId];
      drag.active = false;
      engine.step(0, { aiming: false });
    });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      r3d.zoomBy(e.deltaY * 0.008);
    }, { passive: false });

    // 桌面快捷键：Q/E 或左右方向键切换方位，M 切换高抛/滚圈
    window.addEventListener('keydown', function (e) {
      if (e.code === 'KeyQ' || e.code === 'ArrowLeft') applyAzimuth(currentAzimuth - 0.28);
      if (e.code === 'KeyE' || e.code === 'ArrowRight') applyAzimuth(currentAzimuth + 0.28);
      if (e.code === 'KeyM') toggleThrowMode();
    });

    function toggleThrowMode() {
      AUDIO.activate();
      AUDIO.playClick();
      var curMode = engine.getState().throwMode || 'toss';
      var nextMode = curMode === 'toss' ? 'roll' : 'toss';
      engine.applyAction({ type: 'set_throw_mode', mode: nextMode });
      syncHud(engine.getState());
      showToast(nextMode === 'roll' ? '已切为「滚圈模式」：贴地滚过去扣套奖品' : '已切为「高抛模式」：真实抛物线凌空套圈');
    }

    if (btnMode) bindFastTap(btnMode, toggleThrowMode);
    if (btnRotLeft) {
      bindFastTap(btnRotLeft, function () {
        AUDIO.activate();
        AUDIO.playClick();
        applyAzimuth(currentAzimuth - 0.45);
        showToast('已向左绕移方位，可从侧面避障套圈');
      });
    }
    if (btnRotCenter) {
      bindFastTap(btnRotCenter, function () {
        AUDIO.activate();
        AUDIO.playClick();
        applyAzimuth(0);
        showToast('已回正至摊位正前方');
      });
    }
    if (btnRotRight) {
      bindFastTap(btnRotRight, function () {
        AUDIO.activate();
        AUDIO.playClick();
        applyAzimuth(currentAzimuth + 0.45);
        showToast('已向右绕移方位，可从侧面避障套圈');
      });
    }

    if (elLevelBadge) bindFastTap(elLevelBadge, openStallModal);
    if (btnPrizes) bindFastTap(btnPrizes, function () { openPrizesModal('bag'); });

    if (tabBagBtn) {
      tabBagBtn.addEventListener('click', function () {
        AUDIO.playClick();
        activePrizeTab = 'bag';
        renderPrizesModal();
      });
    }
    if (tabDexBtn) {
      tabDexBtn.addEventListener('click', function () {
        AUDIO.playClick();
        activePrizeTab = 'dex';
        renderPrizesModal();
      });
    }

    var btnClosePrizes = document.getElementById('btn-close-prizes');
    if (btnClosePrizes) {
      btnClosePrizes.addEventListener('click', function () {
        AUDIO.playClick();
        var stNow = engine.getState();
        if (stNow.phase === 'round_over') {
          if (modalPrizes) modalPrizes.classList.remove('open');
          if (modalResult) modalResult.classList.add('open');
        } else {
          closeModals();
        }
      });
    }

    var btnResPrizes = document.getElementById('btn-res-prizes');
    if (btnResPrizes) {
      btnResPrizes.addEventListener('click', function () {
        AUDIO.playClick();
        if (modalResult) modalResult.classList.remove('open');
        openPrizesModal('bag');
      });
    }

    var btnCloseStall = document.getElementById('btn-close-stall');
    if (btnCloseStall) btnCloseStall.addEventListener('click', function () { AUDIO.playClick(); closeModals(); });

    if (btnNextLevel) btnNextLevel.addEventListener('click', function () {
      AUDIO.playClick();
      closeModals();
      engine.applyAction({ type: 'next_level' });
      syncHud(engine.getState());
      showToast('已进入 ' + engine.getState().stallName);
    });

    var btnRestart = document.getElementById('btn-restart');
    if (btnRestart) btnRestart.addEventListener('click', function () {
      AUDIO.playClick();
      closeModals();
      engine.applyAction({ type: 'restart' });
      syncHud(engine.getState());
    });

    var btnSaveCard = document.getElementById('btn-save-card');
    if (btnSaveCard) btnSaveCard.addEventListener('click', function () {
      AUDIO.playClick();
      CARD.saveOrPublishCard(engine.getState(), false, function (ok, msg) {
        showToast(msg);
        if (root.FollowNudge) root.FollowNudge.showMenuGuide('已保存战绩卡', '1. 点右上角「···」  2. 点作者旁关注进主页', true);
      });
    });

    var btnPostCard = document.getElementById('btn-post-card');
    if (btnPostCard) btnPostCard.addEventListener('click', function () {
      AUDIO.playClick();
      CARD.saveOrPublishCard(engine.getState(), true, function (ok, msg) { showToast(msg); });
    });

    var brandCards = document.querySelectorAll('.brand-card');
    for (var b = 0; b < brandCards.length; b++) {
      brandCards[b].addEventListener('click', function () {
        AUDIO.playClick();
        if (root.FollowNudge) root.FollowNudge.openCollectionModal();
      });
    }

    if (elMuteBtn) {
      elMuteBtn.addEventListener('click', function () {
        AUDIO.activate();
        var m = AUDIO.toggleMute();
        elMuteBtn.textContent = m ? '静音' : '声音';
        showToast(m ? '已开启静音' : '已恢复音效');
      });
    }

    if (elRecBtn) {
      bindFastTap(elRecBtn, function () {
        AUDIO.activate();
        if (!root.XhsRecorder) { showToast('当前环境不支持录屏'); return; }
        if (root.XhsRecorder.isRecording()) {
          if (Date.now() - recStartGuardAt < 600) return;
          root.XhsRecorder.stop();
          return;
        }
        if (typeof root.XhsRecorder.isBusy === 'function' && root.XhsRecorder.isBusy()) return;
        var mirror = ensureRecCanvas();
        recStartGuardAt = Date.now();
        var ok = root.XhsRecorder.start(mirror, {
          onPreDraw: function () {
            r3d.render(engine.getState(), engine, 0);
            blitRecFrame();
          },
          getAudioTrack: function () { return AUDIO.connectRecordingAudio(); },
          onStart: function () {
            elRecBtn.classList.add('recording');
            elRecBtn.textContent = '59s';
            showToast('开始录制 59 秒带声实况');
          },
          onTick: function (elapsed, remaining) {
            elRecBtn.textContent = Math.max(0, Math.ceil(remaining / 1000)) + 's';
          },
          onFinish: function (res) {
            elRecBtn.classList.remove('recording');
            elRecBtn.textContent = '录屏';
            AUDIO.resume();
            if (res && res.blob) {
              var stNow = engine.getState();
              root.XhsRecorder.postVideoNote(res.blob, {
                secs: res.secs || Math.max(1, Math.round((res.durationMs || 1000) / 1000)),
                score: stNow.score,
                catches: stNow.catches,
                stallName: stNow.stallName
              }, function (ok2, msg) {
                AUDIO.resume();
                showToast(msg || '录屏已导出');
              });
            }
          },
          onError: function (err) {
            elRecBtn.classList.remove('recording');
            elRecBtn.textContent = '录屏';
            showToast((err && err.message) || '录屏失败');
          }
        });
        if (!ok) { elRecBtn.classList.remove('recording'); elRecBtn.textContent = '录屏'; }
      });
    }
  }

  function loop(ts) {
    if (!lastTime) lastTime = ts;
    var dt = (ts - lastTime) / 1000;
    lastTime = ts;

    var st = engine.step(dt);
    handleEngineEvents(st);
    syncHud(st);
    r3d.render(st, engine, dt);
    if (root.XhsRecorder && root.XhsRecorder.isRecording()) blitRecFrame();
    renderFloatingTexts(st);

    requestAnimationFrame(loop);
  }

  loadSavedProgress();
  resizeCanvas();
  bindEvents();
  syncHud(engine.getState());
  requestAnimationFrame(loop);
})(typeof window !== 'undefined' ? window : globalThis);
