(function (root) {
  'use strict';

  var CFG = root.CrashRunConfig || {};
  var SimCtor = root.CrashBoulderSim;
  var RendererCtor = root.CrashBoulderRenderer;
  var Audio = root.CrashRunAudio;
  var Recorder = root.CrashRunRecorder;
  var Board = root.CrashRunBoard;
  var Guide = root.CrashRunGuide;

  var gameCanvas = document.getElementById('game-canvas');
  var recCanvas = document.getElementById('rec-canvas');
  var valDist = document.getElementById('val-dist');
  var valCollect = document.getElementById('val-collect');
  var valGap = document.getElementById('val-gap');
  var valTheme = document.getElementById('val-theme');
  var valMasks = document.getElementById('val-masks');
  var valCombo = document.getElementById('val-combo');

  var btnMute = document.getElementById('btn-mute');
  var btnRank = document.getElementById('btn-rank');
  var btnRec = document.getElementById('btn-rec');
  var btnHelp = document.getElementById('btn-help');
  var btnStart = document.getElementById('btn-start');
  var startOverlay = document.getElementById('start-overlay');

  var btnActSlide = document.getElementById('btn-act-slide');
  var btnActSpin = document.getElementById('btn-act-spin');
  var btnActJump = document.getElementById('btn-act-jump');

  var goModal = document.getElementById('gameover-modal');
  var rankModal = document.getElementById('rank-modal');
  var helpModal = document.getElementById('help-modal');
  var toastBar = document.getElementById('toast-bar');

  var sim = new SimCtor(Date.now() & 0xfffffff);
  var renderer = new RendererCtor(gameCanvas, recCanvas);
  var toastTimer = null;
  var recProtectUntil = 0;
  var shownGameOver = false;
  var lastTs = 0;
  var lastSwipeDir = 0;

  function showToast(msg) {
    if (!toastBar) return;
    toastBar.textContent = msg;
    toastBar.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastBar.hidden = true;
    }, 2400);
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
          if (now - lastTouchAt < 650) return;
        }
      }
      if (now - lastTime < 260) return;
      lastTime = now;
      if (Audio) Audio.unlock();
      handler(ev);
    }

    el.addEventListener('touchend', trigger, { passive: false });
    el.addEventListener('click', trigger);
  }

  function syncMuteUI() {
    if (!btnMute || !Audio) return;
    btnMute.textContent = Audio.isMuted() ? '声音关' : '声音开';
  }

  function syncHUD() {
    var snap = sim.exportSnapshot();
    if (valDist) valDist.textContent = snap.distance + ' m';
    if (valCollect) valCollect.textContent = snap.wumpas + ' / ' + snap.cratesSmashed;
    if (valGap) {
      valGap.textContent = snap.boulderGap.toFixed(1) + ' m';
      valGap.style.color = snap.boulderGap < 3.0 ? '#fca5a5' : '#ffffff';
    }
    var th = (CFG.themes && CFG.themes[snap.themeIdx]) || { name: '热带古迹' };
    if (valTheme) valTheme.textContent = th.name;
    if (valMasks) {
      valMasks.textContent = snap.rush ? '极速护佑冲刺' : ('面具护盾 x' + snap.masks);
    }
    if (valCombo) {
      if (snap.combo >= 2) {
        valCombo.hidden = false;
        valCombo.textContent = '连击 x' + snap.combo;
      } else {
        valCombo.hidden = true;
      }
    }
    if (Audio) Audio.setRushMood(snap.rush || snap.boulderGap < 3.2);
  }

  function openGameOver(snap) {
    var saved = Board ? Board.saveRun(snap) : { best: { bestDist: snap.distance }, isNewRecord: false };
    if (document.getElementById('go-reason')) {
      document.getElementById('go-reason').textContent = snap.deathReason || '逃亡结束';
    }
    if (document.getElementById('go-dist')) {
      document.getElementById('go-dist').textContent = snap.distance + ' m';
    }
    if (document.getElementById('go-title')) {
      document.getElementById('go-title').textContent = '称号：' + (Board ? Board.getRankTitle(snap.distance) : '丛林新兵');
    }
    if (document.getElementById('go-crates')) document.getElementById('go-crates').textContent = String(snap.cratesSmashed);
    if (document.getElementById('go-wumpas')) document.getElementById('go-wumpas').textContent = String(snap.wumpas);
    if (document.getElementById('go-combo')) document.getElementById('go-combo').textContent = String(snap.maxCombo);
    if (document.getElementById('go-best')) document.getElementById('go-best').textContent = (saved.best.bestDist || 0) + ' m';
    if (goModal) goModal.hidden = false;
    updatePauseState();
    if (saved.isNewRecord && Guide && snap.distance >= 120) {
      Guide.showMenuGuide('刷新个人最佳里程！', '1. 点右上角「···」  2. 点作者旁进主页体验古惑狼全系列');
    }
  }

  function anyModalOpen() {
    return (
      (goModal && !goModal.hidden) ||
      (rankModal && !rankModal.hidden) ||
      (helpModal && !helpModal.hidden)
    );
  }

  function updatePauseState() {
    sim.setPaused(anyModalOpen());
  }

  function startRun() {
    if (Audio) Audio.unlock();
    if (startOverlay) startOverlay.hidden = true;
    if (goModal) goModal.hidden = true;
    shownGameOver = false;
    sim.start();
    updatePauseState();
  }

  function restartRun() {
    if (Audio) Audio.unlock();
    if (goModal) goModal.hidden = true;
    if (rankModal) rankModal.hidden = true;
    if (helpModal) helpModal.hidden = true;
    if (startOverlay) startOverlay.hidden = true;
    shownGameOver = false;
    lastTs = 0;
    if (renderer && typeof renderer.clearEntities === 'function') {
      renderer.clearEntities();
    }
    sim.reset((Date.now() ^ 0x5a5a5) & 0xfffffff);
    sim.start();
    updatePauseState();
    renderer.render(sim, 0.016);
  }

  function openRankModal(periodId) {
    if (Board) {
      var b = Board.loadBest();
      if (document.getElementById('rk-dist')) document.getElementById('rk-dist').textContent = (b.bestDist || 0) + ' m';
      if (document.getElementById('rk-crates')) document.getElementById('rk-crates').textContent = String(b.bestCrates || 0);
      if (document.getElementById('rk-wumpas')) document.getElementById('rk-wumpas').textContent = String(b.bestWumpas || 0);
      if (document.getElementById('rk-runs')) document.getElementById('rk-runs').textContent = String(b.runs || 0);
      if (typeof Board.loadBoard === 'function') {
        Board.loadBoard(periodId || Board.getCurrentPeriod());
      }
    }
    if (rankModal) rankModal.hidden = false;
    updatePauseState();
  }

  function handleRecordToggle() {
    if (!Recorder) return;
    if (Recorder.isBusy()) {
      showToast('正在整理上一条视频，请稍候');
      return;
    }
    if (Recorder.isRecording()) {
      if (Date.now() < recProtectUntil) return;
      Recorder.stop();
      return;
    }
    recProtectUntil = Date.now() + 600;
    var ok = Recorder.start(recCanvas, {
      onPreDraw: function () {
        renderer.render(sim, 0.016);
      },
      onTick: function (rem) {
        if (btnRec) {
          btnRec.classList.add('is-rec');
          btnRec.textContent = rem + 's停';
        }
      },
      onStop: function (blob, mime, secs) {
        if (btnRec) {
          btnRec.classList.remove('is-rec');
          btnRec.textContent = '录屏';
        }
        Recorder.exportOrPublish(blob, mime, CFG, secs, function (doneOk, msg) {
          showToast(msg || (doneOk ? '录制完成' : '录屏未完成'));
        });
      },
      onError: function (err) {
        if (btnRec) {
          btnRec.classList.remove('is-rec');
          btnRec.textContent = '录屏';
        }
        showToast((err && err.message) || '当前环境不支持录屏');
      }
    });
    if (ok && btnRec) {
      btnRec.classList.add('is-rec');
      btnRec.textContent = '59s停';
    }
  }

  // 全屏单指划屏与轻触交互
  var touchState = { active: false, x: 0, y: 0, moved: false, at: 0 };

  function handleStagePointerDown(clientX, clientY) {
    if (anyModalOpen()) return;
    if (Audio) Audio.unlock();
    touchState.active = true;
    touchState.x = clientX;
    touchState.y = clientY;
    touchState.moved = false;
    touchState.at = Date.now();
    lastSwipeDir = 0;
  }

  function handleStagePointerMove(clientX, clientY) {
    if (!touchState.active || touchState.moved || anyModalOpen()) return;
    var dx = clientX - touchState.x;
    var dy = clientY - touchState.y;
    var adx = Math.abs(dx);
    var ady = Math.abs(dy);
    if (adx > 26 || ady > 26) {
      touchState.moved = true;
      if (adx >= ady) {
        var dir = dx < 0 ? -1 : 1;
        sim.moveLane(dir);
        lastSwipeDir = dir;
      } else if (dy < 0) {
        sim.jump();
      } else {
        sim.slide();
      }
    }
  }

  function handleStagePointerEnd() {
    if (!touchState.active) return;
    if (!touchState.moved && !anyModalOpen()) {
      if (sim.phase === 'ready') startRun();
      else if (sim.phase === 'gameover') restartRun();
      else sim.spin();
    }
    touchState.active = false;
  }

  if (gameCanvas) {
    gameCanvas.addEventListener('touchstart', function (ev) {
      if (!ev.touches || !ev.touches.length) return;
      handleStagePointerDown(ev.touches[0].clientX, ev.touches[0].clientY);
    }, { passive: true });
    gameCanvas.addEventListener('touchmove', function (ev) {
      if (!ev.touches || !ev.touches.length) return;
      handleStagePointerMove(ev.touches[0].clientX, ev.touches[0].clientY);
    }, { passive: true });
    gameCanvas.addEventListener('touchend', function () {
      handleStagePointerEnd();
    }, { passive: true });

    gameCanvas.addEventListener('mousedown', function (ev) {
      handleStagePointerDown(ev.clientX, ev.clientY);
    });
    window.addEventListener('mousemove', function (ev) {
      handleStagePointerMove(ev.clientX, ev.clientY);
    });
    window.addEventListener('mouseup', function () {
      handleStagePointerEnd();
    });
  }

  // 键盘操作支持
  window.addEventListener('keydown', function (ev) {
    if (anyModalOpen()) return;
    if (Audio) Audio.unlock();
    switch (ev.code) {
      case 'ArrowLeft':
      case 'KeyA':
        sim.moveLane(-1);
        break;
      case 'ArrowRight':
      case 'KeyD':
        sim.moveLane(1);
        break;
      case 'ArrowUp':
      case 'KeyW':
        sim.jump();
        break;
      case 'ArrowDown':
      case 'KeyS':
        sim.slide();
        break;
      case 'Space':
        if (ev.cancelable) ev.preventDefault();
        if (sim.phase === 'ready') startRun();
        else sim.spin();
        break;
      default:
        break;
    }
  });

  bindFastTap(btnStart, startRun);
  bindFastTap(btnActSlide, function () {
    if (sim.phase === 'gameover') restartRun();
    else sim.slide();
  });
  bindFastTap(btnActSpin, function () {
    if (sim.phase === 'gameover') restartRun();
    else sim.spin();
  });
  bindFastTap(btnActJump, function () {
    if (sim.phase === 'gameover') restartRun();
    else sim.jump();
  });
  bindFastTap(btnMute, function () {
    if (Audio) {
      Audio.toggleMute();
      syncMuteUI();
    }
  });
  bindFastTap(btnRank, function () { openRankModal(); });
  bindFastTap(btnRec, handleRecordToggle);
  bindFastTap(btnHelp, function () {
    if (helpModal) helpModal.hidden = false;
    updatePauseState();
  });

  bindFastTap(document.getElementById('close-gameover'), restartRun);
  if (goModal) {
    bindFastTap(goModal, function (ev) {
      if (ev && ev.target === goModal) restartRun();
    });
  }
  bindFastTap(document.getElementById('btn-retry'), restartRun);
  bindFastTap(document.getElementById('btn-go-rank'), function () {
    if (goModal) goModal.hidden = true;
    openRankModal();
  });
  bindFastTap(document.getElementById('close-rank'), function () {
    if (rankModal) rankModal.hidden = true;
    if (sim.phase === 'gameover' && goModal) goModal.hidden = false;
    updatePauseState();
  });
  var lbTabs = document.querySelectorAll('#lb-tabs .lb-tab');
  for (var ti = 0; ti < lbTabs.length; ti++) {
    (function (tabEl) {
      bindFastTap(tabEl, function () {
        var pid = tabEl.getAttribute('data-period') || 'day';
        if (Board && typeof Board.loadBoard === 'function') Board.loadBoard(pid);
      });
    })(lbTabs[ti]);
  }
  bindFastTap(document.getElementById('close-help'), function () {
    if (helpModal) helpModal.hidden = true;
    updatePauseState();
  });
  bindFastTap(document.getElementById('btn-help-ok'), function () {
    if (helpModal) helpModal.hidden = true;
    updatePauseState();
  });

  bindFastTap(document.getElementById('btn-share-card'), function () {
    if (Board) Board.exportCard(sim.exportSnapshot(), 'post', function (ok, msg) { showToast(msg); });
  });
  bindFastTap(document.getElementById('btn-save-card'), function () {
    if (Board) Board.exportCard(sim.exportSnapshot(), 'save', function (ok, msg) { showToast(msg); });
  });
  bindFastTap(document.getElementById('btn-rk-post'), function () {
    if (Board) Board.exportCard(null, 'post', function (ok, msg) { showToast(msg); });
  });
  bindFastTap(document.getElementById('btn-rk-save'), function () {
    if (Board) Board.exportCard(null, 'save', function (ok, msg) { showToast(msg); });
  });

  bindFastTap(document.getElementById('go-collection-card'), function () {
    if (Guide) Guide.showMenuGuide('摸鱼解压实验室 · 200+ 合集', '1. 点右上角「···」  2. 点作者旁进主页体验全部经典游戏', true);
  });
  bindFastTap(document.getElementById('rk-collection-card'), function () {
    if (Guide) Guide.showMenuGuide('摸鱼解压实验室 · 200+ 合集', '1. 点右上角「···」  2. 点作者旁进主页体验全部经典游戏', true);
  });

  if (root.xhsBridge && typeof root.xhsBridge.onShow === 'function') {
    root.xhsBridge.onShow(function () {
      if (Audio) Audio.reviveOnShow();
    });
  }

  function handleResize() {
    var w = root.innerWidth || 393;
    var h = root.innerHeight || 852;
    renderer.resize(w, h);
  }
  window.addEventListener('resize', handleResize);
  handleResize();
  syncMuteUI();

  function frame(ts) {
    if (!lastTs) lastTs = ts;
    var dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    sim.step(dt);

    // 消费物理事件驱动粒子与音效
    if (sim.events && sim.events.length) {
      for (var i = 0; i < sim.events.length; i++) {
        var ev = sim.events[i];
        if (Audio) Audio.playEvent(ev);
        if (ev.type === 'smash') {
          renderer.spawnSmashParticles(ev.x, ev.y, ev.z, 0xb46927);
        } else if (ev.type === 'boom') {
          renderer.spawnSmashParticles(ev.x, ev.y, ev.z, 0xdc2626);
        } else if (ev.type === 'theme') {
          var th = (CFG.themes && CFG.themes[ev.themeIdx]) || { name: '新区域' };
          showToast('进入新区域：' + th.name);
        }
      }
      sim.events.length = 0;
    }

    if (sim.phase === 'gameover' && !shownGameOver) {
      shownGameOver = true;
      openGameOver(sim.exportSnapshot());
    }

    syncHUD();
    renderer.render(sim, dt);

    if (Recorder && Recorder.isRecording()) {
      Recorder.requestFrame();
    }

    root.requestAnimationFrame(frame);
  }

  root.CrashBoulderApp = {
    sim: sim,
    renderer: renderer,
    startRun: startRun,
    restartRun: restartRun
  };

  root.requestAnimationFrame(frame);
})(typeof window !== 'undefined' ? window : globalThis);
