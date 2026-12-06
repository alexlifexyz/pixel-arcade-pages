(function (root) {
  'use strict';

  var cfg = root.WaterfallDeskConfig;
  var audio = root.WaterfallDeskAudio;
  var recorder = root.WaterfallDeskRecorder;
  var lb = root.WaterfallDeskLeaderboard;
  var guide = root.WaterfallDeskGuide;

  var canvas = document.getElementById('game-canvas');
  var valScore = document.getElementById('val-score');
  var valDiscs = document.getElementById('val-discs');
  var energyFill = document.getElementById('energy-fill');
  var energyText = document.getElementById('energy-text');

  var btnDex = document.getElementById('btn-dex');
  var btnRank = document.getElementById('btn-rank');
  var btnRec = document.getElementById('btn-rec');
  var btnSound = document.getElementById('btn-sound');

  var btnGuard = document.getElementById('btn-guard');
  var btnDrop = document.getElementById('btn-drop');
  var btnShake = document.getElementById('btn-shake');

  var dexModal = document.getElementById('dex-modal');
  var rankModal = document.getElementById('rank-modal');
  var resetModal = document.getElementById('reset-modal');
  var toastEl = document.getElementById('toast');

  var sim = new root.WaterfallDeskPhysics({ collectibles: cfg.collectibles });
  var renderer = new root.WaterfallDeskRenderer(canvas, cfg);

  var activeThemeIdx = 0;
  var toastTimer = null;
  var recCanvas = null;
  var recCtx = null;

  function ensureRecCanvas() {
    if (recCanvas && recCtx) return recCanvas;
    recCanvas = document.createElement('canvas');
    recCanvas.id = 'rec-stage-canvas';
    recCanvas.setAttribute('aria-hidden', 'true');
    recCanvas.width = 384;
    recCanvas.height = 832;
    recCanvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;opacity:1;pointer-events:none;z-index:0;';
    var appEl = document.getElementById('app');
    if (appEl) appEl.appendChild(recCanvas);
    recCtx = recCanvas.getContext('2d');
    return recCanvas;
  }

  function paintRecFrame() {
    if (!recCanvas || !recCtx) return;
    renderer.renderTo(recCtx, recCanvas.width, recCanvas.height, sim, {
      isRecording: true,
      remainSec: recorder.getRemainSec()
    });
    recorder.requestFrame();
  }

  function bindFastTap(el, handler) {
    if (!el || typeof handler !== 'function') return;
    var lastTime = 0;
    var lastTouchAt = 0;
    el.addEventListener('touchend', function (ev) {
      var now = Date.now();
      lastTouchAt = now;
      if (ev.cancelable) ev.preventDefault();
      if (now - lastTime < 260) return;
      lastTime = now;
      handler(ev);
    }, { passive: false });
    el.addEventListener('click', function (ev) {
      var now = Date.now();
      if (now - lastTouchAt < 650) return;
      if (now - lastTime < 260) return;
      lastTime = now;
      handler(ev);
    });
  }

  var DEX_KEY = 'waterfall_desk_dex_v1';
  try {
    var savedDex = JSON.parse(localStorage.getItem(DEX_KEY) || '{}');
    if (savedDex && typeof savedDex === 'object') {
      sim.unlockedIds = savedDex;
    }
  } catch (e) {}

  function persistDex() {
    try {
      localStorage.setItem(DEX_KEY, JSON.stringify(sim.unlockedIds));
    } catch (e) {}
  }

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('show');
    }, 2200);
  }

  function syncSafeBounds() {
    var hud = document.getElementById('top-hud');
    var dock = document.getElementById('bottom-dock');
    var topY = 108;
    var botY = (window.innerHeight || 852) - 116;
    if (hud) {
      var hr = hud.getBoundingClientRect();
      if (hr && hr.bottom > 40) topY = Math.ceil(hr.bottom) + 6;
    }
    if (dock) {
      var dr = dock.getBoundingClientRect();
      if (dr && dr.top > topY + 260) botY = Math.floor(dr.top) - 6;
    }
    renderer.setSafeBounds(topY, botY);
  }

  function resize() {
    var w = window.innerWidth || 393;
    var h = window.innerHeight || 852;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(w * dpr) & ~1;
    canvas.height = Math.floor(h * dpr) & ~1;
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderer.setSize(w, h);
    syncSafeBounds();
  }

  function syncPausedState() {
    var anyOpen =
      dexModal.classList.contains('open') ||
      rankModal.classList.contains('open') ||
      resetModal.classList.contains('open') ||
      document.getElementById('collection-modal').classList.contains('open');
    sim.paused = anyOpen;
  }

  function openModal(el) {
    el.classList.add('open');
    syncPausedState();
  }

  function closeModal(el) {
    el.classList.remove('open');
    syncPausedState();
  }

  function renderDexModal() {
    var unlockedCount = Object.keys(sim.unlockedIds).length;
    var themeList = document.getElementById('theme-list');
    themeList.innerHTML = '';
    for (var i = 0; i < cfg.themes.length; i++) {
      (function (idx) {
        var t = cfg.themes[idx];
        var unlocked = unlockedCount >= t.unlockCount;
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'theme-chip' + (idx === activeThemeIdx ? ' active' : '') + (unlocked ? '' : ' locked');
        chip.textContent = unlocked ? t.name : t.name + ' (集' + t.unlockCount + '款)';
        chip.addEventListener('click', function () {
          if (!unlocked) {
            showToast('收集 ' + t.unlockCount + ' 款图鉴即可切换');
            return;
          }
          activeThemeIdx = idx;
          renderer.setTheme(idx);
          renderDexModal();
        });
        themeList.appendChild(chip);
      })(i);
    }

    var grid = document.getElementById('dex-grid');
    grid.innerHTML = '';
    for (var j = 0; j < cfg.collectibles.length; j++) {
      var c = cfg.collectibles[j];
      var got = !!sim.unlockedIds[c.id];
      var card = document.createElement('div');
      card.className = 'dex-item' + (got ? ' unlocked' : '');
      card.innerHTML =
        '<div class="dex-dot" style="background:' + (got ? c.color : '#334155') + ';border-color:' + (got ? c.accent : '#64748b') + '"></div>' +
        '<div class="dex-name">' + (got ? c.name : '未发现') + '</div>' +
        '<div class="dex-meta">' + (got ? (c.rarity + ' +' + c.value) : '滑落解锁') + '</div>';
      grid.appendChild(card);
    }
  }

  function renderRankModal() {
    var unlockedCount = Object.keys(sim.unlockedIds).length;
    var summary = document.getElementById('rank-summary');
    summary.innerHTML =
      '<div>当前总分：<strong>' + sim.score + '</strong> 分</div>' +
      '<div>滑落圆片：<strong>' + sim.droppedCount + '</strong> 枚  |  最高连落：<strong>' + sim.bestCascade + '</strong></div>' +
      '<div>图鉴进度：<strong>' + unlockedCount + ' / ' + cfg.collectibles.length + '</strong></div>';

    var list = lb.loadRecords();
    var rankList = document.getElementById('rank-list');
    rankList.innerHTML = '';
    if (!list.length) {
      rankList.innerHTML = '<div class="rank-row"><span>暂无历史纪录，快去触发瀑布吧</span><span>--</span></div>';
    } else {
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        var row = document.createElement('div');
        row.className = 'rank-row';
        row.innerHTML = '<span>第 ' + (i + 1) + ' 名 · 连落 ' + r.bestCascade + '</span><strong>' + r.score + ' 分</strong>';
        rankList.appendChild(row);
      }
    }
  }

  function updateHud() {
    valScore.textContent = String(sim.score);
    valDiscs.textContent = String(sim.stockDiscs);
    var pct = Math.floor(sim.energy);
    energyFill.style.width = pct + '%';
    energyText.textContent = '能量 ' + pct + '%';

    btnGuard.disabled = sim.guardTimer <= 0 && sim.energy < 40;
    if (sim.guardTimer > 0) {
      btnGuard.classList.add('active');
      btnGuard.innerHTML = '护栏中<span class="sub-cost">' + Math.ceil(sim.guardTimer) + 's</span>';
    } else {
      btnGuard.classList.remove('active');
      btnGuard.innerHTML = '护栏<span class="sub-cost">40能量</span>';
    }

    btnShake.disabled = sim.shakeCooldown > 0 || sim.energy < 25;

    if (sim.stockDiscs <= 0) {
      btnDrop.textContent = '补充 30 枚圆片';
      btnDrop.classList.add('refill');
    } else {
      btnDrop.textContent = '投入圆片';
      btnDrop.classList.remove('refill');
    }
  }

  function handleEvents(events) {
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (ev.type === 'drop') {
        audio.playDrop();
      } else if (ev.type === 'clink') {
        audio.playClink(ev.intensity);
      } else if (ev.type === 'score') {
        audio.playScore(ev.combo);
        if (ev.combo >= 6 && root.xhsBridge && typeof root.xhsBridge.vibrate === 'function') {
          root.xhsBridge.vibrate('light');
        }
      } else if (ev.type === 'collectible') {
        audio.playCollectible();
        persistDex();
        if (sim.playerDropCount > 0) {
          showToast((ev.isNew ? '新图鉴解锁：' : '再次获得：') + ev.meta.name);
        }
      } else if (ev.type === 'rush') {
        audio.playRush();
        showToast('触发连落瀑布时刻！');
        if (root.xhsBridge && typeof root.xhsBridge.vibrate === 'function') {
          root.xhsBridge.vibrate('medium');
        }
      } else if (ev.type === 'shake') {
        audio.playShake();
        if (root.xhsBridge && typeof root.xhsBridge.vibrate === 'function') {
          root.xhsBridge.vibrate('medium');
        }
      } else if (ev.type === 'guard_on') {
        showToast('侧边防漏护栏已升起 12 秒');
      }
    }
  }

  function handleDropAction() {
    audio.unlock();
    if (sim.stockDiscs <= 0) {
      var added = sim.claimRefill();
      showToast('已补充 ' + added + ' 枚彩色圆片');
      return;
    }
    sim.requestDrop();
  }

  var dragging = false;
  canvas.addEventListener('pointerdown', function (e) {
    if (sim.paused) return;
    dragging = true;
    var rect = canvas.getBoundingClientRect();
    var bx = renderer.screenToBoardX(e.clientX - rect.left, e.clientY - rect.top);
    sim.setAimX(bx);
    handleDropAction();
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!dragging || sim.paused) return;
    var rect = canvas.getBoundingClientRect();
    var bx = renderer.screenToBoardX(e.clientX - rect.left, e.clientY - rect.top);
    sim.setAimX(bx);
  });
  window.addEventListener('pointerup', function () {
    dragging = false;
  });

  btnDrop.addEventListener('click', handleDropAction);
  btnGuard.addEventListener('click', function () {
    audio.unlock();
    if (!sim.activateGuard()) showToast('需要 40 点能量开启护栏');
  });
  btnShake.addEventListener('click', function () {
    audio.unlock();
    if (!sim.triggerShake()) showToast('需要 25 点能量轻拍台面');
  });

  btnDex.addEventListener('click', function () {
    renderDexModal();
    openModal(dexModal);
  });
  document.getElementById('close-dex').addEventListener('click', function () {
    closeModal(dexModal);
  });
  document.getElementById('brand-card-dex').addEventListener('click', function () {
    closeModal(dexModal);
    guide.openCollectionModal();
    syncPausedState();
  });

  btnRank.addEventListener('click', function () {
    lb.saveRecord({
      score: sim.score,
      dropped: sim.droppedCount,
      bestCascade: sim.bestCascade,
      collected: Object.keys(sim.unlockedIds).length
    });
    renderRankModal();
    openModal(rankModal);
  });
  document.getElementById('close-rank').addEventListener('click', function () {
    closeModal(rankModal);
  });

  document.getElementById('btn-save-card').addEventListener('click', function () {
    lb.exportCard(
      {
        score: sim.score,
        dropped: sim.droppedCount,
        bestCascade: sim.bestCascade,
        collected: Object.keys(sim.unlockedIds).length
      },
      cfg,
      'save',
      function (ok, msg) {
        showToast(msg);
        if (ok && guide) {
          guide.showMenuGuide('战绩卡已保存 · 摸鱼解压实验室', '1. 点右上角「···」  2. 点作者旁进主页体验更多解压小工具', false);
        }
      }
    );
  });
  document.getElementById('btn-post-card').addEventListener('click', function () {
    lb.exportCard(
      {
        score: sim.score,
        dropped: sim.droppedCount,
        bestCascade: sim.bestCascade,
        collected: Object.keys(sim.unlockedIds).length
      },
      cfg,
      'post',
      function (_, msg) { showToast(msg); }
    );
  });

  document.getElementById('btn-open-reset').addEventListener('click', function () {
    closeModal(rankModal);
    openModal(resetModal);
  });
  document.getElementById('btn-reset-cancel').addEventListener('click', function () {
    closeModal(resetModal);
  });
  document.getElementById('btn-reset-confirm').addEventListener('click', function () {
    var keepDex = sim.unlockedIds;
    sim.reset();
    sim.unlockedIds = keepDex;
    closeModal(resetModal);
    showToast('已重置为初始悬崖叠片山');
  });

  document.getElementById('close-collection').addEventListener('click', function () {
    guide.closeCollectionModal();
    syncPausedState();
  });

  bindFastTap(btnSound, function () {
    var m = audio.toggleMute();
    btnSound.textContent = m ? '已静音' : '静音';
  });

  bindFastTap(btnRec, function () {
    audio.unlock();
    if (recorder.isBusy()) {
      showToast('正在收尾处理视频，请稍候');
      return;
    }
    if (recorder.isRecording()) {
      if (Date.now() - recorder.getStartAt() < 600) return;
      btnRec.classList.remove('recording');
      btnRec.textContent = '收尾';
      recorder.stop();
      return;
    }
    var targetCv = ensureRecCanvas();
    var ok = recorder.start(targetCv, {
      onPreDraw: function () {
        paintRecFrame();
      },
      onTick: function (sec) {
        btnRec.classList.add('recording');
        btnRec.textContent = sec + 's停';
      },
      onStop: function (blob, mime, secs) {
        btnRec.classList.remove('recording');
        btnRec.textContent = '录屏';
        if (!blob || !blob.size) {
          showToast('未录到有效画面，请重试');
          return;
        }
        showToast('正在生成视频笔记...');
        recorder.exportOrPublish(blob, mime, cfg, secs, function (_, msg) {
          btnRec.textContent = '录屏';
          showToast(msg);
        });
      },
      onError: function (err) {
        btnRec.classList.remove('recording');
        btnRec.textContent = '录屏';
        showToast((err && err.message) || '录屏不可用');
      }
    });
    if (ok) {
      btnRec.classList.add('recording');
      btnRec.textContent = '59s停';
      showToast('开始录屏（最长 59 秒），再点即可完成');
    }
  });

  if (root.xhsBridge && typeof root.xhsBridge.onShow === 'function') {
    root.xhsBridge.onShow(function () {
      if (typeof audio.markNeedRevive === 'function') audio.markNeedRevive();
      audio.reviveOnShow();
    });
  }
  if (root.xhs && typeof root.xhs.onShow === 'function') {
    root.xhs.onShow(function () {
      if (typeof audio.markNeedRevive === 'function') audio.markNeedRevive();
      audio.reviveOnShow();
    });
  }

  window.addEventListener('resize', resize);
  resize();
  setTimeout(syncSafeBounds, 120);
  setTimeout(syncSafeBounds, 500);

  var lastTs = performance.now();
  function loop(now) {
    var dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    var events = sim.step(dt);
    if (events && events.length) handleEvents(events);
    if (typeof audio.setRushMood === 'function') audio.setRushMood(sim.rushTimer > 0);
    updateHud();
    renderer.render(sim, {
      isRecording: false,
      remainSec: recorder.getRemainSec()
    });
    if (recorder.isRecording()) {
      paintRecFrame();
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  root.WaterfallDeskApp = {
    sim: sim,
    renderer: renderer
  };
})(typeof window !== 'undefined' ? window : global);
