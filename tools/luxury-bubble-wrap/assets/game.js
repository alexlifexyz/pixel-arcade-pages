(function (root) {
  'use strict';

  var Data = root.BubbleWrapData;
  var EngineMod = root.BubbleWrapEngine;
  var Audio = root.BubbleAudio;
  var Renderer = root.BubbleRenderer;
  var Card = root.BubbleCard;
  var Bridge = root.xhsBridge;
  var Recorder = root.XhsRecorder;
  var Nudge = root.FollowNudge;

  var SAVE_KEY = 'bw_luxury_save_v1';

  var saveData = {
    version: 1,
    totalPopped: 0,
    rollsCleared: 0,
    bestTimedScore: 0,
    bestPeakCPS: 0,
    currentMaterial: 'clear_crystal',
    themeId: 'sea_salt',
    unlockedMaterials: ['clear_crystal'],
    bubbleCounts: {
      standard_round: 0,
      jumbo_pillow: 0,
      heart_bubble: 0,
      twin_bubble: 0,
      scale_chime: 0,
      gold_foil: 0,
      dud_flat: 0
    },
    muted: false
  };

  var engine = null;
  var canvas = null;
  var rafId = 0;
  var lastTimeMs = 0;
  var totalTimeSec = 0;
  var toastTimer = null;
  var currentCodexTab = 'codex';
  var latestSummary = null;
  var saveDirty = false;
  var saveTimer = null;

  var pointerState = {
    active: false,
    id: null,
    lx: 0,
    ly: 0,
    prevLx: 0,
    prevLy: 0,
    startX: 0,
    startY: 0,
    startedOnTearZone: false,
    tearTriggered: false
  };

  var twistHolding = false;

  function $(id) {
    return document.getElementById(id);
  }

  function showToast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 2200);
  }

  function persistSave() {
    saveDirty = false;
    if (Bridge) {
      Bridge.setItem(SAVE_KEY, saveData);
    } else {
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(saveData)); } catch (e) {}
    }
  }

  function scheduleSave() {
    saveDirty = true;
    if (saveTimer) return;
    saveTimer = setTimeout(function () {
      saveTimer = null;
      if (saveDirty) persistSave();
    }, 400);
  }

  function mergeSaveFromStorage(loaded) {
    if (!loaded || typeof loaded !== 'object') return;
    saveData.totalPopped = Math.max(saveData.totalPopped, Number(loaded.totalPopped) || 0);
    saveData.rollsCleared = Math.max(saveData.rollsCleared, Number(loaded.rollsCleared) || 0);
    saveData.bestTimedScore = Math.max(saveData.bestTimedScore, Number(loaded.bestTimedScore) || 0);
    saveData.bestPeakCPS = Math.max(saveData.bestPeakCPS, Number(loaded.bestPeakCPS) || 0);
    if (loaded.currentMaterial && Data.MATERIAL_MAP[loaded.currentMaterial]) {
      saveData.currentMaterial = loaded.currentMaterial;
    }
    if (loaded.themeId && Data.THEME_MAP && Data.THEME_MAP[loaded.themeId]) {
      saveData.themeId = loaded.themeId;
    }
    if (Array.isArray(loaded.unlockedMaterials)) {
      for (var i = 0; i < loaded.unlockedMaterials.length; i++) {
        var mid = loaded.unlockedMaterials[i];
        if (Data.MATERIAL_MAP[mid] && saveData.unlockedMaterials.indexOf(mid) < 0) {
          saveData.unlockedMaterials.push(mid);
        }
      }
    }
    if (loaded.bubbleCounts && typeof loaded.bubbleCounts === 'object') {
      for (var k in saveData.bubbleCounts) {
        if (Object.prototype.hasOwnProperty.call(saveData.bubbleCounts, k)) {
          saveData.bubbleCounts[k] = Math.max(saveData.bubbleCounts[k], Number(loaded.bubbleCounts[k]) || 0);
        }
      }
    }
    if (typeof loaded.muted === 'boolean') {
      saveData.muted = loaded.muted;
      if (Audio) Audio.setMute(saveData.muted);
    }
  }

  function syncPauseState() {
    if (!engine) return;
    var anyOpen = false;
    var ids = ['result-modal', 'codex-modal', 'card-modal', 'collection-modal'];
    for (var i = 0; i < ids.length; i++) {
      var m = $(ids[i]);
      if (m && m.classList.contains('open')) {
        anyOpen = true;
        break;
      }
    }
    engine.applyAction({ type: 'SET_PAUSED', paused: anyOpen });
  }

  function openModal(id) {
    var el = $(id);
    if (!el) return;
    el.classList.add('open');
    el.style.display = 'flex';
    syncPauseState();
  }

  function closeModal(id) {
    var el = $(id);
    if (!el) return;
    el.classList.remove('open');
    el.style.display = 'none';
    syncPauseState();
  }

  function refreshSoundBtn() {
    var btn = $('btn-sound');
    if (!btn || !Audio) return;
    var m = Audio.isMuted();
    btn.textContent = m ? '静音' : '声音';
    if (m) btn.classList.add('is-muted');
    else btn.classList.remove('is-muted');
  }

  function refreshTopHud(st) {
    var btnMode = $('btn-mode');
    var statEl = $('hud-stat');
    if (btnMode) {
      if (st.mode === 'timed') {
        btnMode.textContent = '30s清卷';
        btnMode.classList.add('is-timed');
      } else {
        btnMode.textContent = '畅捏';
        btnMode.classList.remove('is-timed');
      }
    }
    if (statEl) {
      if (st.mode === 'timed') {
        statEl.textContent = st.remainingSec.toFixed(1) + 's';
        if (st.remainingSec <= 6 && st.phase === 'TIMED_PLAYING') {
          statEl.classList.add('is-urgent');
        } else {
          statEl.classList.remove('is-urgent');
        }
      } else {
        statEl.textContent = '已捏 ' + st.totalPopped;
        statEl.classList.remove('is-urgent');
      }
    }
  }

  function refreshBottomDock(st) {
    var cards = document.querySelectorAll('.mat-card');
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var matId = card.getAttribute('data-mat');
      var unlocked = st.unlockedMaterials.indexOf(matId) >= 0;
      var active = st.materialId === matId;
      card.classList.toggle('active', active);
      card.classList.toggle('locked', !unlocked);
      var subEl = $('mat-sub-' + matId);
      if (subEl) {
        var matDef = Data.MATERIAL_MAP[matId];
        if (!unlocked && matDef) {
          subEl.textContent = matDef.unlockPopped + '泡';
        } else if (active) {
          subEl.textContent = '使用中';
        } else {
          subEl.textContent = '已解锁';
        }
      }
    }

    var twistBtn = $('btn-twist');
    var twistSub = $('twist-sub');
    if (twistBtn) {
      var canTwist = st.remainingCount >= 6;
      twistBtn.classList.toggle('disabled', !canTwist);
      twistBtn.classList.toggle('charging', twistHolding);
      if (twistSub) {
        twistSub.textContent = canTwist ? (twistHolding ? '松手爆豆' : '按住蓄力') : '不足6泡';
      }
    }

    var themeDots = document.querySelectorAll('.theme-dot');
    for (var td = 0; td < themeDots.length; td++) {
      var tid = themeDots[td].getAttribute('data-theme');
      themeDots[td].classList.toggle('active', tid === saveData.themeId);
    }
  }

  function handleEngineEvents(events) {
    if (!events || !events.length) return;
    var st = engine.getState();
    var matDef = Data.MATERIAL_MAP[st.materialId] || Data.MATERIALS[0];

    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (ev.type === 'BUBBLE_TOUCH') {
        if (Audio) Audio.play('sfx_plastic_creak');
      } else if (ev.type === 'BUBBLE_POP') {
        saveData.totalPopped = st.totalPopped;
        saveData.bubbleCounts[ev.bubbleType] = (saveData.bubbleCounts[ev.bubbleType] || 0) + 1;
        if (st.peakCPS > saveData.bestPeakCPS) {
          saveData.bestPeakCPS = Number(st.peakCPS.toFixed(1));
        }
        scheduleSave();

        if (Renderer) Renderer.addPopEffects(ev);

        if (Audio) {
          var sfx = matDef.sfxPop;
          if (ev.bubbleType === 'jumbo_pillow') sfx = 'sfx_pop_jumbo';
          else if (ev.bubbleType === 'dud_flat') sfx = 'sfx_pop_dud';
          else if (ev.bubbleType === 'scale_chime' || ev.bubbleType === 'gold_foil') sfx = 'sfx_pop_pearl';
          Audio.play(sfx, {
            noteIndex: ev.noteIndex,
            octaveBoost: ev.bubbleType === 'gold_foil'
          });
        }

        if (Bridge) {
          var vibType = 'light';
          if (ev.bubbleType === 'jumbo_pillow') vibType = 'heavy';
          else if (ev.bubbleType === 'gold_foil' || ev.isTwinChain) vibType = 'medium';
          Bridge.vibrate(vibType);
        }
      } else if (ev.type === 'TWIST_START') {
        if (Audio) Audio.play('sfx_twist_squeeze');
        if (Bridge) Bridge.vibrate('light');
      } else if (ev.type === 'TWIST_BURST') {
        if (Renderer && typeof Renderer.addTwistCompleteEffect === 'function') {
          Renderer.addTwistCompleteEffect();
        }
        if (Bridge) Bridge.vibrate('heavy');
      } else if (ev.type === 'SHEET_TEAR_START') {
        if (Audio) Audio.play('sfx_tear_sheet');
        if (Bridge) Bridge.vibrate('medium');
      } else if (ev.type === 'MATERIAL_UNLOCKED') {
        if (saveData.unlockedMaterials.indexOf(ev.materialId) < 0) {
          saveData.unlockedMaterials.push(ev.materialId);
        }
        persistSave();
        showToast('已解锁高定材质：' + ev.name);
      } else if (ev.type === 'SHEET_CLEARED') {
        saveData.rollsCleared += 1;
        persistSave();
        if (Audio) Audio.play('sfx_roll_complete');
        if (Bridge) Bridge.vibrate('heavy');
        if (st.mode === 'free') {
          showToast('整卷 35 泡已捏平！点顶部虚线撕下换新卷');
          if (Nudge) {
            setTimeout(function () {
              Nudge.showMenuGuide('收藏更多解压小工具', '点右上角「···」-> 点作者旁关注进主页', false);
            }, 600);
          }
        }
      } else if (ev.type === 'TIMED_FINISHED') {
        if (Audio) Audio.play('sfx_roll_complete');
        if (Bridge) Bridge.vibrate('heavy');
        openTimedResult(ev.summary);
      }
    }
  }

  function openTimedResult(summary) {
    latestSummary = summary;
    if (summary.score > saveData.bestTimedScore) {
      saveData.bestTimedScore = summary.score;
    }
    if (summary.peakCPS > saveData.bestPeakCPS) {
      saveData.bestPeakCPS = summary.peakCPS;
    }
    persistSave();

    if (Bridge && summary.score > 0) {
      Bridge.submitScore({ board: 1, score: summary.score });
    }

    $('res-title-badge').textContent = summary.title || '极速清卷';
    $('res-title-badge').style.background = summary.titleColor || '#176B5E';
    $('res-score').textContent = String(summary.score || 0);
    $('res-cps').textContent = '峰值手速 ' + Number(summary.peakCPS || 0).toFixed(1) + ' 泡/秒';
    $('res-rolls').textContent = '清平 ' + (summary.rollsCleared || 0) + ' 卷 · 破 ' + (summary.sessionPopped || 0) + ' 泡';
    $('res-comment').textContent = summary.comment || '指尖轻压，听见清脆波普声';
    openModal('result-modal');
  }

  function openCardPreview(summary) {
    var targetSummary = summary || latestSummary || (engine ? engine.getSummary() : {});
    targetSummary = Object.assign({}, targetSummary, {
      totalPopped: saveData.totalPopped,
      rollsCleared: Math.max(saveData.rollsCleared, targetSummary.rollsCleared || 0)
    });
    latestSummary = targetSummary;

    var previewCanvas = $('card-preview-canvas');
    if (Card && previewCanvas) {
      var rendered = Card.renderCardCanvas(targetSummary);
      if (rendered) {
        var pctx = previewCanvas.getContext('2d');
        pctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
        pctx.drawImage(rendered, 0, 0);
      }
    }
    openModal('card-modal');
    if (Nudge) {
      setTimeout(function () {
        Nudge.showMenuGuide('收藏更多解压小工具', '点右上角「···」-> 点作者旁关注进主页', false);
      }, 600);
    }
  }

  function renderCodexBody() {
    var body = $('codex-body');
    if (!body) return;
    body.innerHTML = '';
    var st = engine.getState();
    var mat = Data.MATERIAL_MAP[st.materialId] || Data.MATERIALS[0];

    if (currentCodexTab === 'codex') {
      for (var i = 0; i < Data.BUBBLE_TYPES.length; i++) {
        var bt = Data.BUBBLE_TYPES[i];
        var cnt = saveData.bubbleCounts[bt.id] || 0;
        var row = document.createElement('div');
        row.className = 'list-row';
        row.innerHTML =
          '<div class="thumb-box"><canvas class="thumb-canvas" width="44" height="44"></canvas></div>' +
          '<div class="row-main">' +
            '<div class="row-title">' + bt.name + '</div>' +
            '<div class="row-sub">' + bt.visualHint + '</div>' +
          '</div>' +
          '<div class="row-right">捏破 ' + cnt + '</div>';
        body.appendChild(row);
        var tc = row.querySelector('canvas');
        if (Renderer && tc) Renderer.renderThumb(tc, bt, mat);
      }
      return;
    }

    if (currentCodexTab === 'rank') {
      body.innerHTML = '<div class="list-row"><div class="row-main"><div class="row-title">正在读取 30s 清卷榜...</div></div></div>';
      if (Bridge && typeof Bridge.getRankList === 'function') {
        Bridge.getRankList({ board: 1, period: 'all' }).then(function (res) {
          body.innerHTML = '';
          var list = (res && res.data) || [];
          if (!list.length) {
            body.innerHTML = '<div class="list-row"><div class="row-main"><div class="row-title">暂无 30s 清卷成绩</div><div class="row-sub">点击左上角切换「30s清卷」模式即可冲击榜单</div></div></div>';
            return;
          }
          for (var r = 0; r < Math.min(20, list.length); r++) {
            var item = list[r];
            var row = document.createElement('div');
            row.className = 'list-row';
            row.innerHTML =
              '<div class="row-main">' +
                '<div class="row-title">#' + item.rank + ' ' + (item.nickname || '玩家') + '</div>' +
              '</div>' +
              '<div class="row-right">' + item.score + ' 分</div>';
            body.appendChild(row);
          }
        });
      }
      return;
    }

    // 手感档案统计
    var items = [
      { title: '历史累计捏破气泡', val: saveData.totalPopped + ' 颗', sub: '解锁全部 4 款高定薄膜需 750 颗' },
      { title: '完整捏平泡泡卷数', val: saveData.rollsCleared + ' 卷', sub: '每卷 35 颗交错蜂窝气泡' },
      { title: '30 秒极速清卷最高分', val: saveData.bestTimedScore + ' 分', sub: '连击与整卷清盘均计入加分' },
      { title: '历史峰值手速', val: Number(saveData.bestPeakCPS || 0).toFixed(1) + ' 泡/秒', sub: '横扫一排即可飙升手速' }
    ];
    for (var s = 0; s < items.length; s++) {
      var sr = document.createElement('div');
      sr.className = 'list-row';
      sr.innerHTML =
        '<div class="row-main">' +
          '<div class="row-title">' + items[s].title + '</div>' +
          '<div class="row-sub">' + items[s].sub + '</div>' +
        '</div>' +
        '<div class="row-right">' + items[s].val + '</div>';
      body.appendChild(sr);
    }
  }

  function bindCanvasEvents() {
    canvas.addEventListener('pointerdown', function (e) {
      if (Audio) Audio.activate();
      var pos = Renderer.screenToLogical(e.clientX, e.clientY, canvas);
      pointerState.active = true;
      pointerState.id = e.pointerId;
      pointerState.lx = pos.lx;
      pointerState.ly = pos.ly;
      pointerState.prevLx = pos.lx;
      pointerState.prevLy = pos.ly;
      pointerState.startX = pos.lx;
      pointerState.startY = pos.ly;
      pointerState.startedOnTearZone = pos.ly >= 112 && pos.ly <= 149;
      pointerState.tearTriggered = false;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}

      // 整卷捏平后点击顶部齿孔带直接撕拉换新卷
      var st = engine.getState();
      if (st.phase === 'SHEET_CLEARED' && pointerState.startedOnTearZone) {
        pointerState.tearTriggered = true;
        var res = engine.applyAction({ type: 'TEAR_NEW_SHEET' });
        if (res.ok) handleEngineEvents(res.events);
      }
    });

    canvas.addEventListener('pointermove', function (e) {
      if (!pointerState.active || (pointerState.id !== null && e.pointerId !== pointerState.id)) return;
      var pos = Renderer.screenToLogical(e.clientX, e.clientY, canvas);
      pointerState.prevLx = pointerState.lx;
      pointerState.prevLy = pointerState.ly;
      pointerState.lx = pos.lx;
      pointerState.ly = pos.ly;

      // 下拉顶部虚线齿孔带超过 26px 触发换新卷
      if (pointerState.startedOnTearZone && !pointerState.tearTriggered && pos.ly - pointerState.startY >= 26) {
        pointerState.tearTriggered = true;
        var res = engine.applyAction({ type: 'TEAR_NEW_SHEET' });
        if (res.ok) handleEngineEvents(res.events);
      }
    });

    function releasePointer(e) {
      if (!pointerState.active) return;
      if (pointerState.id !== null && e.pointerId !== pointerState.id) return;
      pointerState.active = false;
      pointerState.id = null;
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
    }

    canvas.addEventListener('pointerup', releasePointer);
    canvas.addEventListener('pointercancel', releasePointer);
  }

  function bindUiEvents() {
    $('btn-mode').addEventListener('click', function () {
      if (Audio) Audio.activate();
      var st = engine.getState();
      var nextMode = st.mode === 'free' ? 'timed' : 'free';
      engine.applyAction({ type: 'SET_MODE', mode: nextMode });
      showToast(nextMode === 'timed' ? '30秒极速清卷：按破首泡开始计时' : '已切回自由畅捏模式');
    });

    $('btn-sound').addEventListener('click', function () {
      if (!Audio) return;
      var muted = Audio.toggleMute();
      saveData.muted = muted;
      persistSave();
      refreshSoundBtn();
      showToast(muted ? '已静音' : '音效已开启');
    });

    $('btn-record').addEventListener('click', function () {
      if (!Recorder) return;
      var btn = $('btn-record');
      if (Recorder.isRecording()) {
        Recorder.stop();
        return;
      }
      if (Audio) Audio.activate();
      var started = Recorder.start(canvas, {
        onStart: function () {
          btn.classList.add('is-rec');
          btn.textContent = '59s';
          showToast('开始 59 秒录屏，再点即可停止');
        },
        onTick: function (elapsed, remaining) {
          var s = Math.max(0, Math.ceil(remaining / 1000));
          btn.textContent = s + 's';
        },
        onFinish: function (res) {
          btn.classList.remove('is-rec');
          btn.textContent = '录屏';
          var st = engine.getState();
          var mat = Data.MATERIAL_MAP[st.materialId] || Data.MATERIALS[0];
          Recorder.postVideoNote(res.blob, {
            secs: Math.max(1, Math.round(res.durationMs / 1000)),
            popped: st.sessionPopped,
            peakCPS: st.peakCPS,
            materialName: mat.name
          }, function (ok, msg) {
            if (msg) showToast(msg);
            if (Audio) Audio.scheduleRevive();
          });
        },
        onError: function (err) {
          btn.classList.remove('is-rec');
          btn.textContent = '录屏';
          showToast((err && err.message) || '录屏未完成');
        }
      });
      if (!started && Audio) Audio.scheduleRevive();
    });

    $('btn-codex').addEventListener('click', function () {
      if (Audio) Audio.activate();
      renderCodexBody();
      openModal('codex-modal');
    });

    $('btn-close-codex').addEventListener('click', function () {
      closeModal('codex-modal');
    });

    var tabBtns = document.querySelectorAll('.tab-btn');
    for (var t = 0; t < tabBtns.length; t++) {
      tabBtns[t].addEventListener('click', function () {
        for (var k = 0; k < tabBtns.length; k++) tabBtns[k].classList.remove('active');
        this.classList.add('active');
        currentCodexTab = this.getAttribute('data-ctab') || 'codex';
        renderCodexBody();
      });
    }

    $('btn-codex-card').addEventListener('click', function () {
      closeModal('codex-modal');
      openCardPreview(engine.getSummary());
    });

    // 底部 5 套背景配色切换（零解锁门槛，开局自由搭配）
    var themeDots = document.querySelectorAll('.theme-dot');
    for (var td = 0; td < themeDots.length; td++) {
      themeDots[td].addEventListener('click', function () {
        if (Audio) Audio.activate();
        var tid = this.getAttribute('data-theme');
        if (!Data.THEME_MAP || !Data.THEME_MAP[tid]) return;
        saveData.themeId = tid;
        var themeDef = Data.THEME_MAP[tid];
        if (document.body) document.body.style.background = themeDef.bgBottom;
        persistSave();
        showToast('已切换背景：' + themeDef.name);
      });
    }

    // 底部 4 款材质切换
    var matCards = document.querySelectorAll('.mat-card');
    for (var m = 0; m < matCards.length; m++) {
      matCards[m].addEventListener('click', function () {
        if (Audio) Audio.activate();
        var matId = this.getAttribute('data-mat');
        var res = engine.applyAction({ type: 'SELECT_MATERIAL', materialId: matId });
        if (!res.ok) {
          showToast(res.reason || '暂未解锁');
          return;
        }
        saveData.currentMaterial = matId;
        persistSave();
        var mat = Data.MATERIAL_MAP[matId];
        showToast('已切换为「' + (mat ? mat.name : matId) + '」');
      });
    }

    // 拧一卷：支持按住蓄力 0.45s 后松手爆豆，也支持直接轻点快速拧爆
    var twistBtn = $('btn-twist');
    var twistDownAt = 0;
    twistBtn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (Audio) Audio.activate();
      var res = engine.applyAction({ type: 'START_TWIST' });
      if (!res.ok) {
        showToast(res.reason || '剩余气泡不足 6 颗');
        return;
      }
      twistHolding = true;
      twistDownAt = Date.now();
      handleEngineEvents(res.events);
    });

    function releaseTwist() {
      if (!twistHolding) return;
      twistHolding = false;
      var heldMs = Date.now() - twistDownAt;
      var delay = heldMs < 180 ? 180 - heldMs : 0;
      setTimeout(function () {
        var res = engine.applyAction({ type: 'RELEASE_TWIST' });
        if (res.ok) handleEngineEvents(res.events);
      }, delay);
    }
    twistBtn.addEventListener('pointerup', releaseTwist);
    twistBtn.addEventListener('pointercancel', releaseTwist);
    twistBtn.addEventListener('pointerleave', releaseTwist);

    // 结算弹窗按钮
    $('btn-open-card').addEventListener('click', function () {
      closeModal('result-modal');
      openCardPreview(latestSummary);
    });
    $('btn-play-again').addEventListener('click', function () {
      closeModal('result-modal');
      engine.applyAction({ type: 'RESTART_TIMED' });
      showToast('新的一局：按下首泡开始 30s 倒计时');
    });
    $('btn-res-free').addEventListener('click', function () {
      closeModal('result-modal');
      engine.applyAction({ type: 'SET_MODE', mode: 'free' });
    });
    $('btn-res-close').addEventListener('click', function () {
      closeModal('result-modal');
    });

    // 档案卡弹窗按钮
    $('btn-close-card').addEventListener('click', function () {
      closeModal('card-modal');
    });
    $('btn-save-card').addEventListener('click', function () {
      if (!Card) return;
      Card.saveToAlbum(latestSummary, function (ok, msg) {
        if (msg) showToast(msg);
      });
    });
    $('btn-post-card').addEventListener('click', function () {
      if (!Card) return;
      Card.postImageNote(latestSummary, function (ok, msg) {
        if (msg) showToast(msg);
        if (Audio) Audio.scheduleRevive();
      });
    });

    // 方案 A+ 合集名片
    $('btn-res-collection').addEventListener('click', function () {
      if (Nudge) Nudge.openCollectionModal();
    });
    $('btn-codex-collection').addEventListener('click', function () {
      if (Nudge) Nudge.openCollectionModal();
    });
    $('btn-close-collection').addEventListener('click', function () {
      if (Nudge) Nudge.closeCollectionModal();
      syncPauseState();
    });
    $('btn-trigger-guide').addEventListener('click', function () {
      if (Nudge) {
        Nudge.closeCollectionModal();
        syncPauseState();
        Nudge.showMenuGuide('收藏更多解压小工具', '点右上角「···」-> 点作者旁关注进主页', true);
      }
    });

    // 切后台/返回多重防失声唤醒 + 全局 touchstart 捕获兜底破冰
    function onReviveAudio() {
      if (Audio) Audio.scheduleRevive();
    }
    function onGestureWake() {
      if (Audio) Audio.activate();
    }
    document.addEventListener('touchstart', onGestureWake, { passive: true, capture: true });
    document.addEventListener('pointerdown', onGestureWake, { passive: true, capture: true });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) onReviveAudio();
    });
    root.addEventListener('pageshow', onReviveAudio);
    root.addEventListener('focus', onReviveAudio);
  }

  function measureSafeBounds() {
    var hud = $('top-hud');
    var dock = $('bottom-dock');
    var topPx = hud ? (hud.getBoundingClientRect().bottom + 8) : 112;
    var bottomPx = dock ? (dock.getBoundingClientRect().top - 8) : (root.innerHeight - 130);
    return {
      topPx: topPx,
      bottomPx: bottomPx,
      themeId: saveData.themeId || 'sea_salt'
    };
  }

  function frame(nowMs) {
    if (!lastTimeMs) lastTimeMs = nowMs;
    var dt = Math.min(0.05, Math.max(0, (nowMs - lastTimeMs) / 1000));
    lastTimeMs = nowMs;
    totalTimeSec += dt;

    var events = engine.step(dt, {
      pointerDown: pointerState.active && !pointerState.startedOnTearZone,
      lx: pointerState.lx,
      ly: pointerState.ly,
      prevLx: pointerState.prevLx,
      prevLy: pointerState.prevLy
    });
    pointerState.prevLx = pointerState.lx;
    pointerState.prevLy = pointerState.ly;

    handleEngineEvents(events);
    if (Renderer) Renderer.stepEffects(dt);

    var st = engine.getState();
    if (Renderer) Renderer.render(canvas, st, totalTimeSec, pointerState.lx, measureSafeBounds());
    refreshTopHud(st);
    refreshBottomDock(st);

    rafId = root.requestAnimationFrame(frame);
  }

  function bootstrap() {
    canvas = $('game-canvas');
    var cached = Bridge ? Bridge.getItem(SAVE_KEY) : null;
    if (cached) mergeSaveFromStorage(cached);
    if (Data.THEME_MAP && Data.THEME_MAP[saveData.themeId] && document.body) {
      document.body.style.background = Data.THEME_MAP[saveData.themeId].bgBottom;
    }

    engine = EngineMod.createEngine(Date.now() & 0x7fffffff, {
      mode: 'free',
      materialId: saveData.currentMaterial,
      totalPopped: saveData.totalPopped,
      unlockedMaterials: saveData.unlockedMaterials
    });

    refreshSoundBtn();
    bindCanvasEvents();
    bindUiEvents();

    if (Bridge && typeof Bridge.getItemAsync === 'function') {
      Bridge.getItemAsync(SAVE_KEY, function (asyncData) {
        if (asyncData) {
          mergeSaveFromStorage(asyncData);
          refreshSoundBtn();
          engine = EngineMod.createEngine(Date.now() & 0x7fffffff, {
            mode: engine.getState().mode,
            materialId: saveData.currentMaterial,
            totalPopped: saveData.totalPopped,
            unlockedMaterials: saveData.unlockedMaterials
          });
        }
      });
    }

    rafId = root.requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(typeof window !== 'undefined' ? window : globalThis);
