(function (root) {
  'use strict';

  var DATA = root.CM_DATA;
  var ENGINE = root.CM_ENGINE;
  var RENDERER3D = root.CM_RENDERER3D;
  var AUDIO = root.CM_AUDIO;
  var CARD = root.CM_CARD;

  var canvas = document.getElementById('stage');
  var r3d = RENDERER3D.createRenderer3D(canvas);
  var dollPreviewer = RENDERER3D.createDollPreviewer();
  var engine = ENGINE.createEngine(20261204);

  var elCaught = document.getElementById('hud-caught');
  var elPlays = document.getElementById('hud-plays');
  var elPower = document.getElementById('hud-power');
  var elViewBtn = document.getElementById('btn-view');
  var elMuteBtn = document.getElementById('btn-mute');
  var elRecBtn = document.getElementById('btn-record');
  var elDropBtn = document.getElementById('btn-drop');
  var elToast = document.getElementById('toast');
  var elOrbitTip = document.getElementById('orbit-tip');
  var elRearCta = document.getElementById('rear-ad-cta');

  var joyZone = document.getElementById('joy-zone');
  var joyKnob = document.getElementById('joy-knob');

  var modalBook = document.getElementById('modal-book');
  var bookTabs = document.getElementById('book-tabs');
  var bookGrid = document.getElementById('book-grid');
  var bookSub = document.getElementById('book-sub');

  var modalSeries = document.getElementById('modal-series');
  var seriesListEl = document.getElementById('series-list');

  var modalInspect = document.getElementById('modal-inspect');
  var inspectCanvas = document.getElementById('inspect-canvas');
  var elInspectName = document.getElementById('inspect-name');
  var elInspectRarity = document.getElementById('inspect-rarity');
  var elInspectCount = document.getElementById('inspect-count');
  var elInspectDesc = document.getElementById('inspect-desc');

  var modalWin = document.getElementById('modal-win');
  var elWinName = document.getElementById('win-name');
  var elWinMeta = document.getElementById('win-meta');
  var elWinAvatar = document.getElementById('win-avatar');

  var toastTimer = null;
  var lastTime = 0;
  var viewSide = false;
  var joy = { active: false, pointerId: null, x: 0, z: 0 };
  var orbit = { active: false, pointerId: null, lastX: 0, lastY: 0, startX: 0, startY: 0, startTs: 0 };
  var keys = {};
  var recCanvas = null;
  var recCtx = null;
  var recStartGuardAt = 0;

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

  // 系列解锁状态持久化（甜品烘焙季=关注解锁，深海星梦季=送星光礼物解锁）
  var unlockedSeries = { cream_pets: true, sweet_bakery: false, deep_sea: false };
  var activeBookSeries = 'cream_pets';
  var inspectingDollId = null;
  var inspectReturnToBook = false;
  var lastWonDollId = null;

  function showToast(msg) {
    if (!elToast) return;
    elToast.textContent = msg;
    elToast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { elToast.classList.remove('show'); }, 2600);
  }

  function loadProgress() {
    try {
      var raw = (root.xhsBridge && root.xhsBridge.getItem) ? root.xhsBridge.getItem('cm3d_prog_v1') : localStorage.getItem('cm3d_prog_v1');
      if (raw) {
        var parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        engine.applyAction({ type: 'load_progress', bestScore: Number(parsed.bestScore || 0), unlocked: parsed.unlocked || {} });
      }
      var sRaw = localStorage.getItem('cm3d_series_unlocks_v1');
      if (sRaw) {
        var sParsed = JSON.parse(sRaw);
        if (sParsed && sParsed.sweet_bakery) unlockedSeries.sweet_bakery = true;
        if (sParsed && sParsed.deep_sea) unlockedSeries.deep_sea = true;
      }
      if (root.FollowNudge && root.FollowNudge.isFollowed && root.FollowNudge.isFollowed()) {
        unlockedSeries.sweet_bakery = true;
      }
    } catch (e) {}
  }

  function saveProgress(st) {
    try {
      var payload = JSON.stringify({ bestScore: st.bestScore, unlocked: st.unlocked });
      if (root.xhsBridge && root.xhsBridge.setItem) root.xhsBridge.setItem('cm3d_prog_v1', payload);
      else localStorage.setItem('cm3d_prog_v1', payload);
      localStorage.setItem('cm3d_series_unlocks_v1', JSON.stringify(unlockedSeries));
    } catch (e) {}
  }

  function resizeCanvas() {
    var rect = canvas.getBoundingClientRect();
    r3d.resize(rect.width || window.innerWidth || 393, rect.height || window.innerHeight || 852);
  }

  function syncHud(st) {
    if (elCaught) elCaught.textContent = st.caughtCount + ' 只';
    if (elPlays) elPlays.textContent = st.playsLeft + ' 次';
    if (elPower) {
      if (st.powerClawActive) {
        elPower.textContent = '黄金强力爪已就绪';
        elPower.className = 'power-pill ready';
      } else {
        elPower.textContent = '强力爪充能 ' + st.missStreak + '/3';
        elPower.className = 'power-pill';
      }
    }
    if (elDropBtn) {
      elDropBtn.className = st.powerClawActive ? 'drop-btn power' : 'drop-btn';
      elDropBtn.textContent = st.clawPhase === 'ready' ? '下爪' : '抓取中';
    }
    if (elRearCta) {
      var showRear = r3d.isViewingBack();
      elRearCta.classList.toggle('show', showRear);
      if (showRear) {
        elRearCta.textContent = unlockedSeries.sweet_bakery
          ? '摸鱼解压实验室 · 点此关注进主页玩更多'
          : '点背面灯箱或点此关注 · 解锁甜品烘焙季盲盒';
      }
    }
  }

  // 触发关注并解锁「甜品烘焙季」
  function triggerFollowAndUnlock(switchAfter) {
    var onUnlocked = function () {
      unlockedSeries.sweet_bakery = true;
      saveProgress(engine.getState());
      if (switchAfter) {
        engine.applyAction({ type: 'switch_series', seriesId: 'sweet_bakery' });
        closeModals();
        showToast('已解锁并换上「甜品烘焙季」全套盲盒！');
      } else {
        renderSeriesModal();
        showToast('感谢关注！已解锁「甜品烘焙季」盲盒池');
      }
    };
    var followFn = root.FollowNudge && (root.FollowNudge.triggerFollow || root.FollowNudge.trigger);
    if (typeof followFn === 'function') {
      followFn(
        '关注「摸鱼解压实验室」解锁甜品季',
        '1. 点右上角「···」  2. 点作者旁关注进主页（已同步为您解锁甜品烘焙季体验）',
        onUnlocked,
        onUnlocked
      );
    } else {
      onUnlocked();
    }
  }

  // 投喂免费星光礼物：解锁深海星梦季 + 送 6 次抓爪机会 + 黄金强力爪
  function sendStarlightGift(switchAfter) {
    AUDIO.activate();
    AUDIO.playPowerReady();
    var firstUnlock = !unlockedSeries.deep_sea;
    unlockedSeries.deep_sea = true;
    engine.applyAction({ type: 'gift_boost', count: 6 });
    r3d.spawnGiftBurst();
    if (switchAfter) {
      engine.applyAction({ type: 'switch_series', seriesId: 'deep_sea' });
      closeModals();
      showToast('星光礼物已送达！换上「深海星梦季」并赠 +6 次与强力爪');
    } else {
      renderSeriesModal();
      showToast(firstUnlock ? '解锁「深海星梦季」！并获赠 +6 次与黄金强力爪' : '投喂成功！获赠 +6 次抓取机会与黄金强力爪');
    }
    saveProgress(engine.getState());
  }

  // ================= 盲盒收藏柜（带 3D 外形头像与点击 360 度赏玩） =================
  function renderBookModal() {
    if (!bookGrid || !bookTabs) return;
    var st = engine.getState();
    var totalUnlocked = Object.keys(st.unlocked || {}).length;
    if (bookSub) {
      bookSub.textContent = '已收集 ' + totalUnlocked + '/' + DATA.DOLLS.length + ' 款 · 点击任意盲盒开启 360 度检视台';
    }

    bookTabs.innerHTML = '';
    for (var s = 0; s < DATA.SERIES.length; s++) {
      (function (ser) {
        var tb = document.createElement('button');
        tb.type = 'button';
        tb.className = 'series-tab' + (activeBookSeries === ser.id ? ' active' : '');
        tb.textContent = ser.shortName;
        tb.addEventListener('click', function () {
          AUDIO.playClick();
          activeBookSeries = ser.id;
          renderBookModal();
        });
        bookTabs.appendChild(tb);
      })(DATA.SERIES[s]);
    }

    var dolls = DATA.getSeriesDolls(activeBookSeries);
    bookGrid.innerHTML = '';
    for (var i = 0; i < dolls.length; i++) {
      (function (d) {
        var cnt = (st.unlocked && st.unlocked[d.id]) || 0;
        var card = document.createElement('div');
        card.className = 'doll-card' + (cnt > 0 ? ' got' : '');
        var thumbUrl = dollPreviewer.getThumbUrl(d.id);
        card.innerHTML =
          '<div class="doll-thumb-wrap"><img class="doll-thumb" src="' + thumbUrl + '" alt="' + d.name + '"></div>' +
          '<div class="doll-name">' + d.name + '</div>' +
          '<div class="doll-meta">' + d.rarityLabel + ' · ' + (cnt > 0 ? '已收集 ' + cnt + ' 只' : '未获得') + '</div>' +
          '<div class="doll-360-tag">360 度赏玩</div>';
        card.addEventListener('click', function () {
          AUDIO.playClick();
          openInspectModal(d.id, true);
        });
        bookGrid.appendChild(card);
      })(dolls[i]);
    }
  }

  function openBookModal() {
    AUDIO.activate();
    AUDIO.playClick();
    engine.applyAction({ type: 'pause' });
    activeBookSeries = engine.getState().currentSeriesId || 'cream_pets';
    renderBookModal();
    if (modalBook) modalBook.classList.add('open');
  }

  // ================= 换娃娃弹层 =================
  function renderSeriesModal() {
    if (!seriesListEl) return;
    var st = engine.getState();
    seriesListEl.innerHTML = '';
    for (var i = 0; i < DATA.SERIES.length; i++) {
      (function (ser) {
        var isCurrent = st.currentSeriesId === ser.id;
        var isUnlocked = !!unlockedSeries[ser.id];
        var item = document.createElement('div');
        item.className = 'series-item' + (isCurrent ? ' current' : '');

        var avatarUrl = dollPreviewer.getThumbUrl(ser.previewDollId);
        var btnClass = 'series-act-btn';
        var btnText = '换上机台';
        if (isCurrent) {
          btnClass += ' using';
          btnText = '使用中';
        } else if (!isUnlocked) {
          if (ser.unlockType === 'follow') {
            btnClass += ' unlock-follow';
            btnText = '关注解锁';
          } else if (ser.unlockType === 'gift') {
            btnClass += ' unlock-gift';
            btnText = '送礼解锁';
          }
        }

        item.innerHTML =
          '<img class="series-avatar" src="' + avatarUrl + '" alt="' + ser.name + '">' +
          '<div class="series-info">' +
            '<div class="series-name">' + ser.name + '</div>' +
            '<div class="series-desc">' + ser.subtitle + '</div>' +
          '</div>';

        var actBtn = document.createElement('button');
        actBtn.type = 'button';
        actBtn.className = btnClass;
        actBtn.textContent = btnText;
        actBtn.addEventListener('click', function () {
          AUDIO.activate();
          AUDIO.playClick();
          if (isCurrent) return;
          if (!isUnlocked) {
            if (ser.unlockType === 'follow') {
              triggerFollowAndUnlock(true);
            } else if (ser.unlockType === 'gift') {
              sendStarlightGift(true);
            }
            return;
          }
          engine.applyAction({ type: 'switch_series', seriesId: ser.id });
          closeModals();
          showToast('已更换为「' + ser.name + '」盲盒池！');
        });
        item.appendChild(actBtn);
        seriesListEl.appendChild(item);
      })(DATA.SERIES[i]);
    }
  }

  function openSeriesModal() {
    AUDIO.activate();
    AUDIO.playClick();
    engine.applyAction({ type: 'pause' });
    renderSeriesModal();
    if (modalSeries) modalSeries.classList.add('open');
  }

  // ================= 360 度 3D 盲盒检视台 =================
  function openInspectModal(dollId, fromBook) {
    var proto = DATA.DOLL_MAP[dollId] || DATA.DOLLS[0];
    inspectingDollId = proto.id;
    inspectReturnToBook = !!fromBook;
    var st = engine.getState();
    var cnt = (st.unlocked && st.unlocked[proto.id]) || 0;
    var ser = DATA.SERIES_MAP[proto.seriesId];

    if (elInspectName) elInspectName.textContent = proto.name;
    if (elInspectRarity) elInspectRarity.textContent = (ser ? ser.shortName + ' · ' : '') + proto.rarityLabel;
    if (elInspectCount) elInspectCount.textContent = cnt > 0 ? ('已收集 ' + cnt + ' 只') : '未收集 · 3D 预览';
    if (elInspectDesc) elInspectDesc.textContent = proto.desc || '360 度全视角毛绒盲盒展示。';

    if (modalBook) modalBook.classList.remove('open');
    if (modalWin) modalWin.classList.remove('open');
    engine.applyAction({ type: 'pause' });
    if (modalInspect) modalInspect.classList.add('open');
    if (inspectCanvas) dollPreviewer.startInspect(inspectCanvas, proto.id);
  }

  function stepInspectDoll(delta) {
    var idx = 0;
    for (var i = 0; i < DATA.DOLLS.length; i++) {
      if (DATA.DOLLS[i].id === inspectingDollId) { idx = i; break; }
    }
    var nextIdx = (idx + delta + DATA.DOLLS.length) % DATA.DOLLS.length;
    openInspectModal(DATA.DOLLS[nextIdx].id, inspectReturnToBook);
  }

  function closeInspectModal() {
    dollPreviewer.stopInspect();
    if (modalInspect) modalInspect.classList.remove('open');
    if (inspectReturnToBook) {
      renderBookModal();
      if (modalBook) modalBook.classList.add('open');
    } else {
      engine.applyAction({ type: 'resume' });
    }
  }

  // ================= 抓中弹窗 =================
  function openWinModal(payload) {
    engine.applyAction({ type: 'pause' });
    lastWonDollId = payload.dollId;
    if (elWinName) elWinName.textContent = payload.name;
    if (elWinMeta) elWinMeta.textContent = payload.rarityLabel + ' · 收藏积分 +' + payload.score;
    if (elWinAvatar && payload.dollId) {
      elWinAvatar.src = dollPreviewer.getThumbUrl(payload.dollId);
    }
    if (modalWin) modalWin.classList.add('open');
    if (root.FollowNudge && !root.FollowNudge.isFollowed()) {
      root.FollowNudge.showMenuGuide('更多 3D 解压盲盒小工具', '1. 点右上角「···」  2. 点作者旁关注进主页', false);
    }
  }

  function closeModals() {
    dollPreviewer.stopInspect();
    if (modalBook) modalBook.classList.remove('open');
    if (modalSeries) modalSeries.classList.remove('open');
    if (modalInspect) modalInspect.classList.remove('open');
    if (modalWin) modalWin.classList.remove('open');
    engine.applyAction({ type: 'resume' });
  }

  function handleEvents(st) {
    for (var i = 0; i < st.events.length; i++) {
      var ev = st.events[i];
      if (ev.type === 'claw_drop') {
        AUDIO.playClawDrop(ev.payload.powerClaw);
        if (root.xhsBridge) root.xhsBridge.vibrate('light');
      } else if (ev.type === 'claw_close') {
        AUDIO.playClawClose();
      } else if (ev.type === 'claw_grabbed') {
        AUDIO.playGrabbed(ev.payload.powerClaw);
        if (root.xhsBridge) root.xhsBridge.vibrate('medium');
        showToast('夹住了 ' + ev.payload.name + '！');
      } else if (ev.type === 'claw_slip') {
        AUDIO.playSlip();
        if (root.xhsBridge) root.xhsBridge.vibrate('light');
        showToast('哎呀，' + ev.payload.name + ' 滑落了');
      } else if (ev.type === 'doll_thud') {
        AUDIO.playThud(ev.payload.strength);
      } else if (ev.type === 'win_doll') {
        AUDIO.playWin(ev.payload.rarity === 'hidden');
        if (root.xhsBridge) root.xhsBridge.vibrate('heavy');
        saveProgress(st);
        if (root.xhsBridge && typeof root.xhsBridge.submitScore === 'function') {
          try { root.xhsBridge.submitScore({ board: 'claw_machine_3d', score: st.score }); } catch (e) {}
        }
        openWinModal(ev.payload);
      } else if (ev.type === 'power_claw_ready') {
        AUDIO.playPowerReady();
        showToast('黄金强力爪已蓄满，下一爪稳夹不滑！');
      } else if (ev.type === 'session_out_of_plays') {
        showToast('次数已用完，点下方「补次数」继续抓');
      }
    }
  }

  function updateJoyFromPoint(clientX, clientY) {
    var rect = joyZone.getBoundingClientRect();
    var cx = rect.left + rect.width * 0.5;
    var cy = rect.top + rect.height * 0.5;
    var maxR = rect.width * 0.34;
    var dx = clientX - cx;
    var dy = clientY - cy;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    joyKnob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
    var nx = dx / maxR;
    var nz = dy / maxR;
    if (viewSide) {
      joy.x = nz;
      joy.z = -nx;
    } else {
      joy.x = nx;
      joy.z = nz;
    }
  }

  function resetJoy() {
    joy.active = false;
    joy.x = 0;
    joy.z = 0;
    if (joyKnob) joyKnob.style.transform = 'translate(0px,0px)';
  }

  function bindInspectEvents() {
    if (!inspectCanvas) return;
    var iPts = {};
    var iDrag = { active: false, pid: null, lx: 0, ly: 0 };
    var iPinch = 0;

    function getIPinch() {
      var ids = Object.keys(iPts);
      if (ids.length < 2) return 0;
      return Math.hypot(iPts[ids[0]].x - iPts[ids[1]].x, iPts[ids[0]].y - iPts[ids[1]].y);
    }

    inspectCanvas.addEventListener('pointerdown', function (e) {
      iPts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(iPts).length === 1) {
        iDrag.active = true;
        iDrag.pid = e.pointerId;
        iDrag.lx = e.clientX;
        iDrag.ly = e.clientY;
        dollPreviewer.setInspectDragging(true);
      } else {
        iDrag.active = false;
        iPinch = getIPinch();
      }
      try { inspectCanvas.setPointerCapture(e.pointerId); } catch (err) {}
    });
    inspectCanvas.addEventListener('pointermove', function (e) {
      if (iPts[e.pointerId]) iPts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(iPts).length >= 2) {
        var d = getIPinch();
        if (iPinch > 0 && d > 0) dollPreviewer.inspectZoom((iPinch - d) * 0.008);
        iPinch = d;
        return;
      }
      if (!iDrag.active || e.pointerId !== iDrag.pid) return;
      dollPreviewer.inspectDrag(e.clientX - iDrag.lx, e.clientY - iDrag.ly);
      iDrag.lx = e.clientX;
      iDrag.ly = e.clientY;
    });
    function endI(e) {
      delete iPts[e.pointerId];
      if (Object.keys(iPts).length < 2) iPinch = 0;
      if (e.pointerId === iDrag.pid) {
        iDrag.active = false;
        dollPreviewer.setInspectDragging(false);
      }
    }
    inspectCanvas.addEventListener('pointerup', endI);
    inspectCanvas.addEventListener('pointercancel', endI);
    inspectCanvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      dollPreviewer.inspectZoom(e.deltaY * 0.002);
    }, { passive: false });
  }

  function bindEvents() {
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('pointerdown', function () { AUDIO.activate(); }, { passive: true });
    window.addEventListener('touchstart', function () { AUDIO.activate(); }, { passive: true });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) AUDIO.resume(); });
    window.addEventListener('pageshow', function () { AUDIO.resume(); });
    window.addEventListener('focus', function () { AUDIO.resume(); });
    if (root.xhs && typeof root.xhs.onShow === 'function') {
      try {
        root.xhs.onShow(function () { AUDIO.resume(); });
      } catch (e) {}
    }

    // 360° 自由环视机台 + 双指缩放 + 滚轮缩放 + 点击背面灯箱触发关注
    var activePts = {};
    var lastPinchDist = 0;

    function getPinchDist() {
      var ids = Object.keys(activePts);
      if (ids.length < 2) return 0;
      var a = activePts[ids[0]];
      var b = activePts[ids[1]];
      return Math.hypot(a.x - b.x, a.y - b.y);
    }

    canvas.addEventListener('pointerdown', function (e) {
      AUDIO.activate();
      activePts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (Object.keys(activePts).length === 1) {
        orbit.active = true;
        orbit.pointerId = e.pointerId;
        orbit.lastX = e.clientX;
        orbit.lastY = e.clientY;
        orbit.startX = e.clientX;
        orbit.startY = e.clientY;
        orbit.startTs = Date.now();
      } else {
        orbit.active = false;
        lastPinchDist = getPinchDist();
      }
      if (elOrbitTip) elOrbitTip.classList.add('hide');
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    });
    canvas.addEventListener('pointermove', function (e) {
      if (activePts[e.pointerId]) {
        activePts[e.pointerId] = { x: e.clientX, y: e.clientY };
      }
      if (Object.keys(activePts).length >= 2) {
        var d = getPinchDist();
        if (lastPinchDist > 0 && d > 0) {
          r3d.zoomBy((lastPinchDist - d) * 0.025);
        }
        lastPinchDist = d;
        return;
      }
      if (!orbit.active || e.pointerId !== orbit.pointerId) return;
      r3d.orbitBy(e.clientX - orbit.lastX, e.clientY - orbit.lastY);
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
    });
    function releaseOrbitPtr(e) {
      var wasShortTap = orbit.active && e.pointerId === orbit.pointerId &&
        Math.hypot(e.clientX - orbit.startX, e.clientY - orbit.startY) < 10 &&
        (Date.now() - orbit.startTs) < 360;
      delete activePts[e.pointerId];
      if (Object.keys(activePts).length < 2) lastPinchDist = 0;
      if (e.pointerId === orbit.pointerId) orbit.active = false;
      if (wasShortTap && r3d.pickBackAd(e.clientX, e.clientY)) {
        AUDIO.playClick();
        triggerFollowAndUnlock(false);
      }
    }
    canvas.addEventListener('pointerup', releaseOrbitPtr);
    canvas.addEventListener('pointercancel', releaseOrbitPtr);
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      r3d.zoomBy(e.deltaY * 0.008);
    }, { passive: false });

    if (elRearCta) {
      elRearCta.addEventListener('click', function () {
        AUDIO.activate();
        AUDIO.playClick();
        triggerFollowAndUnlock(false);
      });
    }

    // 虚拟摇杆
    joyZone.addEventListener('pointerdown', function (e) {
      e.stopPropagation();
      AUDIO.activate();
      joy.active = true;
      joy.pointerId = e.pointerId;
      try { joyZone.setPointerCapture(e.pointerId); } catch (err) {}
      updateJoyFromPoint(e.clientX, e.clientY);
    });
    joyZone.addEventListener('pointermove', function (e) {
      if (!joy.active || e.pointerId !== joy.pointerId) return;
      updateJoyFromPoint(e.clientX, e.clientY);
    });
    joyZone.addEventListener('pointerup', resetJoy);
    joyZone.addEventListener('pointercancel', resetJoy);

    window.addEventListener('keydown', function (e) {
      keys[e.code] = true;
      if (e.code === 'Space') {
        AUDIO.activate();
        engine.triggerDrop();
      }
    });
    window.addEventListener('keyup', function (e) { keys[e.code] = false; });

    elDropBtn.addEventListener('click', function () {
      AUDIO.activate();
      var st = engine.getState();
      if (st.playsLeft <= 0) {
        engine.applyAction({ type: 'refill_plays', count: 12 });
        showToast('已免费补充 12 次抓取机会');
        return;
      }
      engine.triggerDrop();
    });

    // 5 款机台配色切换
    var elThemeBtn = document.getElementById('btn-theme');
    var savedThemeIdx = 0;
    try { savedThemeIdx = Number(localStorage.getItem('cm3d_theme_idx') || 0) || 0; } catch (e) {}
    function setThemeByIdx(idx, silent) {
      var th = r3d.applyTheme(idx);
      if (th) {
        document.body.classList.toggle('theme-dark', !!th.darkUi);
        if (elThemeBtn) elThemeBtn.textContent = '配色·' + th.name;
        try { localStorage.setItem('cm3d_theme_idx', String(r3d.getThemeIndex())); } catch (e) {}
        if (!silent) showToast('已切换配色：' + th.name);
      }
    }
    setThemeByIdx(savedThemeIdx, true);
    if (elThemeBtn) {
      elThemeBtn.addEventListener('click', function () {
        AUDIO.activate();
        AUDIO.playClick();
        setThemeByIdx(r3d.getThemeIndex() + 1, false);
      });
    }

    elViewBtn.addEventListener('click', function () {
      AUDIO.activate();
      AUDIO.playClick();
      viewSide = !viewSide;
      r3d.setCameraView(viewSide ? 'side' : 'front');
      elViewBtn.textContent = viewSide ? '切正面视角' : '切侧面视角';
      showToast(viewSide ? '已切换侧面视角（精准对前后深度）' : '已切换正面视角（精准对左右）');
    });

    // 底部 5 颗工具按钮
    document.getElementById('btn-book').addEventListener('click', openBookModal);
    document.getElementById('btn-series').addEventListener('click', openSeriesModal);
    document.getElementById('btn-refill').addEventListener('click', function () {
      AUDIO.activate();
      AUDIO.playClick();
      engine.applyAction({ type: 'refill_plays', count: 12 });
      showToast('已补充 12 次抓爪机会');
    });
    document.getElementById('btn-card').addEventListener('click', function () {
      AUDIO.activate();
      AUDIO.playClick();
      CARD.saveOrPublishCard(engine.getState(), false, function (ok, msg) { showToast(msg); }, dollPreviewer.getThumbCanvas);
    });
    document.getElementById('btn-reset').addEventListener('click', function () {
      AUDIO.activate();
      AUDIO.playClick();
      engine.applyAction({ type: 'restart' });
      showToast('已重置并重新摆满盲盒娃娃');
    });

    // 弹层按钮
    document.getElementById('btn-close-book').addEventListener('click', function () { AUDIO.playClick(); closeModals(); });
    document.getElementById('btn-close-series').addEventListener('click', function () { AUDIO.playClick(); closeModals(); });
    document.getElementById('btn-send-gift').addEventListener('click', function () { sendStarlightGift(false); });
    document.getElementById('btn-close-inspect').addEventListener('click', function () { AUDIO.playClick(); closeInspectModal(); });
    document.getElementById('btn-inspect-prev').addEventListener('click', function () { AUDIO.playClick(); stepInspectDoll(-1); });
    document.getElementById('btn-inspect-next').addEventListener('click', function () { AUDIO.playClick(); stepInspectDoll(1); });

    document.getElementById('btn-win-ok').addEventListener('click', function () { AUDIO.playClick(); closeModals(); });
    document.getElementById('btn-win-inspect').addEventListener('click', function () {
      AUDIO.playClick();
      if (lastWonDollId) openInspectModal(lastWonDollId, false);
    });
    document.getElementById('btn-win-share').addEventListener('click', function () {
      AUDIO.playClick();
      CARD.saveOrPublishCard(engine.getState(), true, function (ok, msg) { showToast(msg); }, dollPreviewer.getThumbCanvas);
    });

    var brandCards = document.querySelectorAll('.brand-card');
    for (var b = 0; b < brandCards.length; b++) {
      brandCards[b].addEventListener('click', function () {
        AUDIO.playClick();
        triggerFollowAndUnlock(false);
      });
    }

    elMuteBtn.addEventListener('click', function () {
      AUDIO.activate();
      var m = AUDIO.toggleMute();
      elMuteBtn.textContent = m ? '静音' : '音乐';
      showToast(m ? '已开启静音' : '已恢复 Lo-Fi 音乐与音效');
    });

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
          r3d.render(engine.getState(), 0);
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
            var listNow = stNow.caughtList || [];
            var lastDollName = listNow.length ? listNow[listNow.length - 1].name : '';
            root.XhsRecorder.postVideoNote(res.blob, {
              secs: res.secs || Math.max(1, Math.round((res.durationMs || 1000) / 1000)),
              caughtCount: stNow.caughtCount,
              score: stNow.score,
              lastDollName: lastDollName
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

    bindInspectEvents();
  }

  function loop(ts) {
    if (!lastTime) lastTime = ts;
    var dt = (ts - lastTime) / 1000;
    lastTime = ts;

    var jx = joy.x;
    var jz = joy.z;
    if (!joy.active) {
      var kx = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
      var kz = (keys.ArrowDown || keys.KeyS ? 1 : 0) - (keys.ArrowUp || keys.KeyW ? 1 : 0);
      if (viewSide) { jx = kz; jz = -kx; } else { jx = kx; jz = kz; }
    }

    var st = engine.step(dt, { joyX: jx, joyZ: jz });
    handleEvents(st);
    syncHud(st);
    r3d.render(st, dt);
    if (root.XhsRecorder && root.XhsRecorder.isRecording()) {
      blitRecFrame();
    }

    requestAnimationFrame(loop);
  }

  loadProgress();
  resizeCanvas();
  bindEvents();
  syncHud(engine.getState());
  requestAnimationFrame(loop);
})(typeof window !== 'undefined' ? window : globalThis);
