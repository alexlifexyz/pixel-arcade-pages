(function (root) {
  'use strict';

  var Data = root.CloudCatData;
  var EngineMod = root.CloudCatEngine;
  var Audio = root.CloudCatAudio;
  var Renderer = root.CloudCatRenderer;
  var Card = root.CloudCatCard;
  var Recorder = root.XhsRecorder;
  var FollowNudge = root.FollowNudge;
  var bridge = root.xhsBridge;

  var SAVE_KEY = 'cloud_cat_cafe_save_v1';

  var canvas = document.getElementById('game-canvas');
  var ctx = canvas.getContext('2d');
  var toastEl = document.getElementById('toast');

  var hudCatName = document.getElementById('hud-cat-name');
  var hudTimer = document.getElementById('hud-timer');
  var hudPts = document.getElementById('hud-pts');
  var hudMeterFill = document.getElementById('hud-meter-fill');
  var btnMode = document.getElementById('btn-mode');
  var btnSound = document.getElementById('btn-sound');
  var btnRecord = document.getElementById('btn-record');
  var btnCard = document.getElementById('btn-card');
  var btnCatArchive = document.getElementById('btn-cat-archive');
  var moodBanner = document.getElementById('mood-banner');

  var btnTreat = document.getElementById('btn-treat');
  var treatSub = document.getElementById('treat-sub');
  var btnBrush = document.getElementById('btn-brush');
  var brushSub = document.getElementById('brush-sub');
  var catStrip = document.getElementById('cat-strip');
  var btnPoseSit = document.getElementById('btn-pose-sit');
  var btnPoseLie = document.getElementById('btn-pose-lie');
  var btnPoseWalk = document.getElementById('btn-pose-walk');
  var btnViewFront = document.getElementById('btn-view-front');
  var btnViewTurn = document.getElementById('btn-view-turn');
  var btnViewBack = document.getElementById('btn-view-back');
  var cushionSwipe = { active: false, startX: 0, startAngle: 0 };

  var resultModal = document.getElementById('result-modal');
  var cardModal = document.getElementById('card-modal');
  var archiveModal = document.getElementById('archive-modal');
  var rankModal = document.getElementById('rank-modal');
  var collectionModal = document.getElementById('collection-modal');
  var btnRank = document.getElementById('btn-rank');

  var saveData = {
    version: 2,
    totalPurrPts: 0,
    totalPurrSec: 0,
    totalSwats: 0,
    bestTimedPts: 0,
    currentCat: 'orange_tabby',
    unlockedCats: ['orange_tabby'],
    catAffection: {},
    muted: false
  };

  var engine = null;
  var viewport = { w: 393, h: 852, dpr: 1, scale: 1, ox: 0, oy: 0 };
  var pointerState = { down: false, lx: 196, ly: 392, prevLx: 196, prevLy: 392 };
  var toastTimer = null;
  var lastTime = 0;
  var elapsedSec = 0;
  var saveTimer = 0;
  var nudgeShownOnce = false;
  var lastSummary = null;
  var rankBoard = 1;
  var rankPeriod = 'day';
  var lastSubmittedTotalPts = 0;
  var lastSubmittedTimedPts = 0;

  function showToast(msg) {
    if (!toastEl || !msg) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('show');
    }, 2400);
  }

  function loadSave() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          saveData = Object.assign(saveData, parsed);
        }
      }
    } catch (e) {}

    if (bridge && typeof bridge.getItemAsync === 'function') {
      bridge.getItemAsync(SAVE_KEY, function (cloudRaw) {
        if (!cloudRaw) return;
        try {
          var parsed = typeof cloudRaw === 'string' ? JSON.parse(cloudRaw) : cloudRaw;
          if (parsed && Number(parsed.totalPurrPts) > Number(saveData.totalPurrPts)) {
            saveData = Object.assign(saveData, parsed);
            engine = EngineMod.createEngine(Date.now(), {
              catId: saveData.currentCat,
              totalPurrPts: saveData.totalPurrPts,
              unlockedCats: saveData.unlockedCats,
              bestTimedPts: saveData.bestTimedPts,
              catAffection: saveData.catAffection
            });
            renderCatDock();
          }
        } catch (e) {}
      });
    }
  }

  function persistSave() {
    if (!engine) return;
    var st = engine.getState();
    saveData.totalPurrPts = Math.round(st.totalPurrPts);
    saveData.bestTimedPts = Math.round(st.bestTimedPts);
    saveData.currentCat = st.catId;
    saveData.unlockedCats = st.unlockedCats;
    saveData.catAffection = st.catAffection || {};
    saveData.muted = Audio ? Audio.isMuted() : false;
    var str = JSON.stringify(saveData);
    try { localStorage.setItem(SAVE_KEY, str); } catch (e) {}
    if (bridge && typeof bridge.setItem === 'function') {
      try { bridge.setItem(SAVE_KEY, str); } catch (e) {}
    }
  }

  function resizeCanvas() {
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(320, rect.width || window.innerWidth || 393);
    var h = Math.max(480, rect.height || window.innerHeight || 852);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);

    var scale = Math.min(w / Data.STAGE_W, h / Data.STAGE_H);
    var ox = (w - Data.STAGE_W * scale) * 0.5;
    var oy = (h - Data.STAGE_H * scale) * 0.5;

    viewport = { w: w, h: h, dpr: dpr, scale: scale, ox: ox, oy: oy };
  }

  function clientToLogic(clientX, clientY) {
    var rect = canvas.getBoundingClientRect();
    return {
      lx: (clientX - rect.left - viewport.ox) / viewport.scale,
      ly: (clientY - rect.top - viewport.oy) / viewport.scale
    };
  }

  function syncPauseState() {
    if (!engine) return;
    var anyOpen =
      resultModal.classList.contains('open') ||
      cardModal.classList.contains('open') ||
      archiveModal.classList.contains('open') ||
      (rankModal && rankModal.classList.contains('open')) ||
      collectionModal.classList.contains('open');
    engine.applyAction({ type: 'SET_PAUSED', paused: anyOpen });
    if (anyOpen && Audio) {
      Audio.setPurrActive(false, 25, 0);
    }
  }

  function openModal(el) {
    if (!el) return;
    el.classList.add('open');
    syncPauseState();
  }

  function closeModal(el) {
    if (!el) return;
    el.classList.remove('open');
    syncPauseState();
  }

  function maybeShowNudge() {
    if (nudgeShownOnce || !FollowNudge) return;
    nudgeShownOnce = true;
    setTimeout(function () {
      FollowNudge.showMenuGuide(
        '收藏更多摸鱼解压小工具',
        '点右上角「···」-> 点作者旁关注进主页',
        false
      );
    }, 600);
  }

  function renderCatDock() {
    if (!catStrip || !engine) return;
    var st = engine.getState();
    catStrip.innerHTML = '';

    for (var i = 0; i < Data.CATS.length; i++) {
      (function (cat) {
        var unlocked = st.unlockedCats.indexOf(cat.id) >= 0;
        var active = st.catId === cat.id;

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cat-card' + (active ? ' active' : '') + (!unlocked ? ' locked' : '');
        btn.dataset.catId = cat.id;

        var thumb = document.createElement('canvas');
        thumb.className = 'cat-thumb';
        thumb.width = 96;
        thumb.height = 96;
        var tctx = thumb.getContext('2d');
        var spr = Renderer.getSprite ? Renderer.getSprite(cat.id) : null;
        if (spr) {
          // 裁切猫咪头部特写至 96x96 缩略图
          tctx.drawImage(spr, 75, 22, 410, 340, 2, 4, 92, 88);
          if (!unlocked) {
            tctx.globalCompositeOperation = 'source-in';
            tctx.fillStyle = '#B8A896';
            tctx.fillRect(0, 0, 96, 96);
            tctx.globalCompositeOperation = 'source-over';
          }
        } else {
          tctx.fillStyle = unlocked ? cat.palette.coat : '#B8A896';
          tctx.beginPath();
          tctx.arc(48, 52, 30, 0, Math.PI * 2);
          tctx.fill();
        }

        var nameEl = document.createElement('span');
        nameEl.className = 'cat-card-name';
        nameEl.textContent = cat.name;

        var tagEl = document.createElement('span');
        tagEl.className = 'cat-card-tag';
        tagEl.textContent = unlocked ? (active ? '撸猫中' : '已解锁') : (cat.unlockPurrPts + '分');

        btn.appendChild(thumb);
        btn.appendChild(nameEl);
        btn.appendChild(tagEl);

        btn.addEventListener('click', function () {
          if (Audio) Audio.activate();
          var res = engine.applyAction({ type: 'SELECT_CAT', catId: cat.id });
          if (!res.ok) {
            showToast('累计 ' + cat.unlockPurrPts + ' 呼噜分即可解锁「' + cat.name + '」');
            return;
          }
          handleEvents(res.events);
          if (Audio) Audio.play('sfx_cat_switch');
          if (bridge) bridge.vibrate('light');
          renderCatDock();
          persistSave();
        });

        catStrip.appendChild(btn);
      })(Data.CATS[i]);
    }
  }

  function openArchiveModal() {
    var list = document.getElementById('archive-list');
    var st = engine.getState();
    list.innerHTML = '';

    for (var i = 0; i < Data.CATS.length; i++) {
      (function (cat) {
        var unlocked = st.unlockedCats.indexOf(cat.id) >= 0;
        var active = st.catId === cat.id;
        var row = document.createElement('div');
        row.className = 'archive-item';

        var info = document.createElement('div');
        info.className = 'archive-info';
        var aff = Data.getAffectionInfo((st.catAffection && st.catAffection[cat.id]) || 0);
        info.innerHTML =
          '<div class="archive-title">' + cat.name + ' · ' + cat.titleTag + '</div>' +
          '<div class="archive-desc">最爱：' + (Data.ZONE_LABELS[cat.favoriteZone] || '软腮帮') +
          ' | 容忍：' + cat.bellyTolerance + ' 次 | ' +
          (unlocked ? ('Lv.' + aff.lv + ' ' + aff.label) : ('需累计 ' + cat.unlockPurrPts + ' 分解锁')) + '</div>';

        var actBtn = document.createElement('button');
        actBtn.type = 'button';
        actBtn.className = 'archive-btn' + (!unlocked ? ' locked' : '');
        actBtn.textContent = unlocked ? (active ? '当前主子' : '召唤撸猫') : '未解锁';
        actBtn.addEventListener('click', function () {
          if (!unlocked) {
            showToast('还差 ' + Math.max(0, cat.unlockPurrPts - Math.round(st.totalPurrPts)) + ' 呼噜分');
            return;
          }
          var res = engine.applyAction({ type: 'SELECT_CAT', catId: cat.id });
          handleEvents(res.events);
          if (Audio) Audio.play('sfx_cat_switch');
          renderCatDock();
          closeModal(archiveModal);
        });

        row.appendChild(info);
        row.appendChild(actBtn);
        list.appendChild(row);
      })(Data.CATS[i]);
    }

    openModal(archiveModal);
  }

  function openCardModal(summary) {
    if (!summary) {
      summary = engine.applyAction({ type: 'BUILD_SUMMARY' }).summary;
    }
    lastSummary = summary;
    var cCanvas = document.getElementById('card-preview-canvas');
    Card.renderReportCard(cCanvas, summary);
    if (Audio) Audio.play('sfx_card_stamp');
    if (bridge) bridge.vibrate('medium');
    openModal(cardModal);
    maybeShowNudge();
  }

  function syncRankScores(force) {
    if (!engine || !bridge || typeof bridge.submitScore !== 'function') return Promise.resolve();
    var st = engine.getState();
    var totalPts = Math.round(st.totalPurrPts || 0);
    var bestTimed = Math.round(st.bestTimedPts || 0);
    var tasks = [];
    if (totalPts > 0 && (totalPts > lastSubmittedTotalPts + 15 || (force && totalPts > lastSubmittedTotalPts))) {
      lastSubmittedTotalPts = totalPts;
      tasks.push(bridge.submitScore({ board: 2, score: totalPts }));
    }
    if (bestTimed > 0 && (bestTimed > lastSubmittedTimedPts || (force && bestTimed > lastSubmittedTimedPts))) {
      lastSubmittedTimedPts = bestTimed;
      tasks.push(bridge.submitScore({ board: 1, score: bestTimed }));
    }
    return tasks.length ? Promise.all(tasks) : Promise.resolve();
  }

  function renderRankData() {
    var listEl = document.getElementById('rank-list');
    var myLabelEl = document.getElementById('rank-my-label');
    var myScoreEl = document.getElementById('rank-my-score');
    var myPosEl = document.getElementById('rank-my-pos');
    if (!listEl || !engine) return;

    var st = engine.getState();
    var localBest = rankBoard === 1 ? Math.round(st.bestTimedPts || 0) : Math.round(st.totalPurrPts || 0);
    myLabelEl.textContent = rankBoard === 1 ? '我的 45s 哄猫最高分' : '我的累计云撸总呼噜分';
    myScoreEl.textContent = localBest + ' 分';
    myPosEl.textContent = '加载中...';
    listEl.innerHTML = '<div class="rank-empty">正在获取榜单数据...</div>';

    var curBoard = rankBoard;
    var curPeriod = rankPeriod;

    var rankP = (bridge && typeof bridge.getRankList === 'function')
      ? bridge.getRankList({ board: curBoard, period: curPeriod })
      : Promise.resolve({ data: [] });
    var myP = (bridge && typeof bridge.getMyRank === 'function')
      ? bridge.getMyRank({ board: curBoard, period: curPeriod })
      : Promise.resolve({ status: 'NO_SCORE', rank: null, score: null });

    Promise.all([rankP, myP]).then(function (pair) {
      if (curBoard !== rankBoard || curPeriod !== rankPeriod) return;
      var res = pair[0] || {};
      var myRes = pair[1] || {};
      var list = Array.isArray(res.data) ? res.data : [];

      if (myRes.score && Number(myRes.score) > localBest) {
        myScoreEl.textContent = Math.round(Number(myRes.score)) + ' 分';
      }
      if (myRes.status === 'EXACT' && myRes.rank) {
        myPosEl.textContent = '第 ' + myRes.rank + ' 名';
      } else if (myRes.status === 'OVER_LIMIT') {
        myPosEl.textContent = '100名以外';
      } else if (localBest > 0) {
        myPosEl.textContent = '已记录本地成绩';
      } else {
        myPosEl.textContent = '暂未上榜';
      }

      listEl.innerHTML = '';
      if (!list.length) {
        var empty = document.createElement('div');
        empty.className = 'rank-empty';
        empty.textContent = curBoard === 1
          ? '暂无上榜记录，切换右上「云撸 -> 45s哄猫」完成一局挑战即可冲击榜单！'
          : '暂无上榜记录，揉揉胖腮帮或挠下巴积累呼噜分即可入榜！';
        listEl.appendChild(empty);
        return;
      }

      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        var row = document.createElement('div');
        row.className = 'rank-row';

        var left = document.createElement('div');
        left.className = 'rank-row-left';

        var badge = document.createElement('span');
        var rankNum = Number(item.rank) || (i + 1);
        badge.className = 'rank-badge' + (rankNum <= 3 ? (' top' + rankNum) : '');
        badge.textContent = String(rankNum);

        var name = document.createElement('span');
        name.className = 'rank-name';
        name.textContent = item.nickname || ('铲屎官 #' + rankNum);

        var score = document.createElement('span');
        score.className = 'rank-score';
        score.textContent = (Number(item.score) || 0) + ' 分';

        left.appendChild(badge);
        left.appendChild(name);
        row.appendChild(left);
        row.appendChild(score);
        listEl.appendChild(row);
      }
    });
  }

  function openRankModal(defaultBoard) {
    if (defaultBoard === 1 || defaultBoard === 2) {
      rankBoard = defaultBoard;
    }
    var bBtns = document.querySelectorAll('#rank-board-tabs .rank-tab');
    for (var i = 0; i < bBtns.length; i++) {
      bBtns[i].classList.toggle('active', Number(bBtns[i].getAttribute('data-board')) === rankBoard);
    }
    var pBtns = document.querySelectorAll('#rank-period-tabs .rank-period');
    for (var j = 0; j < pBtns.length; j++) {
      pBtns[j].classList.toggle('active', pBtns[j].getAttribute('data-period') === rankPeriod);
    }
    openModal(rankModal);
    syncRankScores(true).then(function () {
      renderRankData();
    });
  }

  function openTimedResult(summary) {
    lastSummary = summary;
    document.getElementById('res-title-badge').textContent = summary.title;
    document.getElementById('res-pts').textContent = summary.sessionPurrPts + ' 分';
    document.getElementById('res-purr-sec').textContent = '呼噜 ' + summary.purrSec + ' 秒';
    document.getElementById('res-swat').textContent = '被赏 ' + summary.swatCount + ' 爪';
    document.getElementById('res-quote').textContent = '「' + summary.quote + '」';

    if (bridge && summary.sessionPurrPts > 0 && typeof bridge.submitScore === 'function') {
      bridge.submitScore({ board: 1, score: summary.sessionPurrPts });
    }
    openModal(resultModal);
    persistSave();
  }

  function handleEvents(events) {
    if (!events || !events.length) return;
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (ev.type === 'ZONE_TOUCH') {
        if (Audio) {
          if (ev.zone === 'cheek') Audio.play('sfx_cheek_squish', { catId: ev.catId });
          else if (ev.zone === 'ear') Audio.play('sfx_ear_rub', { catId: ev.catId });
          else if (ev.zone === 'chin') Audio.play('sfx_chin_scratch', { catId: ev.catId });
          else if (ev.zone === 'head') Audio.play('sfx_ear_rub', { catId: ev.catId });
        }
        if (bridge && ev.zone === 'cheek') {
          bridge.vibrate('light');
        }
      } else if (ev.type === 'PURR_STATE_CHANGE') {
        if (Audio) {
          var curCatId = engine ? engine.getState().catId : 'orange_tabby';
          Audio.setPurrActive(ev.active, ev.baseHz, ev.intensity, curCatId);
        }
      } else if (ev.type === 'PURR_PULSE') {
        if (bridge) bridge.vibrate('light');
      } else if (ev.type === 'ECSTASY_START') {
        if (bridge) bridge.vibrate('medium');
        maybeShowNudge();
      } else if (ev.type === 'MEOW_SWEET') {
        if (Audio) Audio.play('sfx_meow_sweet', { catId: ev.catId, pitchHz: ev.pitchHz, variant: ev.variant });
      } else if (ev.type === 'MEOW_SNEEZE') {
        if (Audio) Audio.play('sfx_meow_sneeze', { catId: ev.catId, pitchHz: ev.pitchHz });
        if (bridge) bridge.vibrate('light');
      } else if (ev.type === 'AIRPLANE_WARNING') {
        if (Audio) {
          Audio.setPurrActive(false, 25, 0);
          Audio.play('sfx_meow_grumpy', { catId: ev.catId });
        }
        if (bridge) bridge.vibrate('medium');
        showToast('飞机耳预警！快摸额头或喂冻干消气');
      } else if (ev.type === 'SWAT_HIT') {
        if (Audio) {
          Audio.setPurrActive(false, 25, 0);
          Audio.play('sfx_swat_slap', { catId: ev.catId });
        }
        if (bridge) bridge.vibrate('heavy');
        saveData.totalSwats = (saveData.totalSwats || 0) + 1;
        showToast('摸肚皮被主子赏了一爪！');
      } else if (ev.type === 'TREAT_FED') {
        if (Audio) Audio.play('sfx_treat_crunch', { catId: ev.catId });
        if (bridge) bridge.vibrate('light');
        showToast('主子咔嚓吃完冻干，好感 +' + (ev.purrAdded || 45));
      } else if (ev.type === 'BUTT_PAT') {
        if (Audio) Audio.play('sfx_butt_pat', { catId: ev.catId });
        if (bridge) bridge.vibrate('medium');
      } else if (ev.type === 'PAWSTEP') {
        if (Audio) Audio.play('sfx_pawstep');
      } else if (ev.type === 'IDLE_YAWN') {
        if (Audio) Audio.play('sfx_yawn', { catId: ev.catId });
      } else if (ev.type === 'WISH_COMPLETED') {
        if (Audio) Audio.play('sfx_wish_done');
        if (bridge) bridge.vibrate('medium');
        showToast('完成心愿「' + ev.label + '」，好感 +' + ev.rewardPts);
      } else if (ev.type === 'CAT_UNLOCKED') {
        showToast('新主子「' + ev.name + '」已解锁！');
        renderCatDock();
        persistSave();
      } else if (ev.type === 'TIMED_FINISHED') {
        if (Audio) Audio.setPurrActive(false, 25, 0);
        openTimedResult(ev.summary);
      }
    }
  }

  function updateHud(st) {
    var cat = Data.getCatById(st.catId);
    hudCatName.textContent = cat.name + ' Lv.' + (st.affectionLv || 1);
    hudPts.textContent = Math.round(st.sessionPurrPts) + ' 分';
    hudMeterFill.style.width = Math.min(100, Math.round(st.purrMeter)) + '%';

    if (st.mode === 'timed') {
      hudTimer.style.display = 'inline';
      hudTimer.textContent = st.remainingSec.toFixed(1) + 's';
      btnMode.textContent = '45s哄猫';
      btnMode.classList.add('is-timed');
    } else {
      hudTimer.style.display = 'none';
      btnMode.textContent = '云撸';
      btnMode.classList.remove('is-timed');
    }

    // 情绪提示标签
    moodBanner.className = 'mood-banner';
    if (st.mood === 'AIRPLANE_EARS') {
      moodBanner.textContent = '飞机耳预警！别再戳肚皮啦';
      moodBanner.classList.add('is-warn');
    } else if (st.mood === 'SWAT_COUNTER') {
      moodBanner.textContent = '哈喵！赏你三道粉爪印';
      moodBanner.classList.add('is-warn');
    } else if (st.mood === 'ECSTATIC') {
      moodBanner.textContent = '翻肚皮高光期（呼噜翻倍）';
      moodBanner.classList.add('is-purr');
    } else if (st.mood === 'PURRING') {
      moodBanner.textContent = '低频呼噜享受中...';
      moodBanner.classList.add('is-purr');
    } else if (st.posture === 'walk') {
      moodBanner.textContent = '散步踱步中 · 摸摸会停下来贴贴';
    } else if (st.posture === 'lie') {
      moodBanner.textContent = '趴下打盹中 · 顺毛撸背最解压';
    } else if (st.viewSide === 'back') {
      moodBanner.textContent = '背面视角 · 顺毛撸背或拍拍翘屁股';
    } else if (st.viewSide === 'left' || st.viewSide === 'right') {
      moodBanner.textContent = '侧身视角 · 顺着脊背一路撸到底';
    } else {
      moodBanner.textContent = '揉揉软腮帮 · 底部可转身换姿势';
    }

    if (btnPoseSit) btnPoseSit.classList.toggle('active', st.posture === 'sit');
    if (btnPoseLie) btnPoseLie.classList.toggle('active', st.posture === 'lie');
    if (btnPoseWalk) btnPoseWalk.classList.toggle('active', st.posture === 'walk');
    if (btnViewFront) btnViewFront.classList.toggle('active', st.posture === 'sit' && st.viewSide === 'front');
    if (btnViewBack) btnViewBack.classList.toggle('active', st.posture === 'sit' && st.viewSide === 'back');
    if (btnViewTurn) btnViewTurn.classList.toggle('active', st.posture === 'sit' && (st.viewSide === 'left' || st.viewSide === 'right'));

    // 冻干冷却与顺毛梳状态
    if (st.treatCooldown > 0.05) {
      btnTreat.classList.add('cooling');
      treatSub.textContent = Math.ceil(st.treatCooldown) + 's';
    } else {
      btnTreat.classList.remove('cooling');
      treatSub.textContent = '可喂';
    }

    if (st.brushActive) {
      btnBrush.classList.add('active');
      brushSub.textContent = '手持中';
    } else {
      btnBrush.classList.remove('active');
      brushSub.textContent = '关闭';
    }
  }

  function syncMuteUi() {
    var muted = Audio ? Audio.isMuted() : false;
    btnSound.textContent = muted ? '静音' : '声音';
    btnSound.classList.toggle('is-muted', muted);
  }

  function bindEvents() {
    canvas.addEventListener('pointerdown', function (e) {
      if (Audio) Audio.activate();
      var pt = clientToLogic(e.clientX, e.clientY);
      if (pt.ly >= 560 && pt.ly <= 655 && engine) {
        cushionSwipe.active = true;
        cushionSwipe.startX = pt.lx;
        cushionSwipe.startAngle = engine.getState().targetViewAngle || 0;
        try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
        return;
      }
      pointerState.down = true;
      pointerState.prevLx = pt.lx;
      pointerState.prevLy = pt.ly;
      pointerState.lx = pt.lx;
      pointerState.ly = pt.ly;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    });

    canvas.addEventListener('pointermove', function (e) {
      var pt = clientToLogic(e.clientX, e.clientY);
      if (cushionSwipe.active && engine) {
        var deltaDeg = (pt.lx - cushionSwipe.startX) * 1.25;
        engine.applyAction({ type: 'SET_VIEW_ANGLE', angle: cushionSwipe.startAngle + deltaDeg });
        return;
      }
      pointerState.prevLx = pointerState.lx;
      pointerState.prevLy = pointerState.ly;
      pointerState.lx = pt.lx;
      pointerState.ly = pt.ly;
    });

    function onPointerUp(e) {
      cushionSwipe.active = false;
      pointerState.down = false;
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
    }
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);

    btnSound.addEventListener('click', function () {
      if (!Audio) return;
      Audio.toggleMute();
      syncMuteUi();
      persistSave();
      showToast(Audio.isMuted() ? '已开启静音锁定' : '已恢复猫呼噜音效');
    });

    btnMode.addEventListener('click', function () {
      if (Audio) Audio.activate();
      var st = engine.getState();
      var nextMode = st.mode === 'free' ? 'timed' : 'free';
      var res = engine.applyAction({ type: 'SET_MODE', mode: nextMode });
      handleEvents(res.events);
      showToast(nextMode === 'timed' ? '已开始 45 秒哄主子挑战' : '已切换自由云撸模式');
    });

    btnTreat.addEventListener('click', function () {
      if (Audio) Audio.activate();
      var res = engine.applyAction({ type: 'FEED_TREAT' });
      if (!res.ok) {
        if (res.reason === 'COOLDOWN') showToast('主子还在细嚼慢咽，请稍等');
        return;
      }
      handleEvents(res.events);
      persistSave();
    });

    function bindPoseBtn(el, pose, tip) {
      if (!el) return;
      el.addEventListener('click', function () {
        if (Audio) Audio.activate();
        var res = engine.applyAction({ type: 'SET_POSTURE', posture: pose });
        handleEvents(res.events);
        if (bridge) bridge.vibrate('light');
        showToast(tip);
      });
    }
    bindPoseBtn(btnPoseSit, 'sit', '已切换坐姿（可 360 度转身）');
    bindPoseBtn(btnPoseLie, 'lie', '主子已惬意趴下打盹');
    bindPoseBtn(btnPoseWalk, 'walk', '主子开始在猫窝散步啦');

    if (btnViewFront) {
      btnViewFront.addEventListener('click', function () {
        if (Audio) Audio.activate();
        engine.applyAction({ type: 'SET_VIEW_ANGLE', angle: 0 });
        if (bridge) bridge.vibrate('light');
      });
    }
    if (btnViewTurn) {
      btnViewTurn.addEventListener('click', function () {
        if (Audio) Audio.activate();
        engine.applyAction({ type: 'TURN_STEP', deltaDeg: 90 });
        if (bridge) bridge.vibrate('light');
      });
    }
    if (btnViewBack) {
      btnViewBack.addEventListener('click', function () {
        if (Audio) Audio.activate();
        engine.applyAction({ type: 'SET_VIEW_ANGLE', angle: 180 });
        if (bridge) bridge.vibrate('light');
        showToast('已转到背面，试试顺毛或拍拍翘屁股');
      });
    }

    btnBrush.addEventListener('click', function () {
      if (Audio) Audio.activate();
      var res = engine.applyAction({ type: 'TOGGLE_BRUSH' });
      showToast(res.brushActive ? '已拿起顺毛梳（不误触肚皮）' : '已收起顺毛梳');
    });

    btnCatArchive.addEventListener('click', function () {
      if (Audio) Audio.activate();
      openArchiveModal();
    });

    btnCard.addEventListener('click', function () {
      if (Audio) Audio.activate();
      openCardModal(null);
    });

    btnRecord.addEventListener('click', function () {
      if (Audio) Audio.activate();
      if (!Recorder) return;
      if (Recorder.isRecording()) {
        Recorder.stop();
        return;
      }
      var ok = Recorder.start(canvas, {
        onStart: function () {
          btnRecord.classList.add('is-recording');
          btnRecord.textContent = '59s';
          showToast('开始 59s 撸猫录屏（可随时点停）');
        },
        onTick: function (elapsed, remaining) {
          var sec = Math.max(0, Math.ceil(remaining / 1000));
          btnRecord.textContent = sec + 's';
        },
        onFinish: function (info) {
          btnRecord.classList.remove('is-recording');
          btnRecord.textContent = '录屏';
          var st = engine.getState();
          var cat = Data.getCatById(st.catId);
          Recorder.postVideoNote(info.blob, {
            secs: Math.max(1, Math.round(info.durationMs / 1000)),
            catName: cat.name,
            sessionPurrPts: Math.round(st.sessionPurrPts),
            swatCount: st.swatCount
          }, function (okPost, msg) {
            showToast(msg);
            if (Audio) Audio.scheduleRevive();
          });
        },
        onError: function (err) {
          btnRecord.classList.remove('is-recording');
          btnRecord.textContent = '录屏';
          showToast((err && err.message) || '录屏暂不可用');
        }
      });
      if (!ok) {
        btnRecord.classList.remove('is-recording');
        btnRecord.textContent = '录屏';
      }
    });

    document.getElementById('btn-close-card').addEventListener('click', function () {
      closeModal(cardModal);
    });
    document.getElementById('btn-save-card').addEventListener('click', function () {
      var cCanvas = document.getElementById('card-preview-canvas');
      Card.saveCardToAlbum(cCanvas, function (ok, msg) {
        showToast(msg);
      });
    });
    document.getElementById('btn-post-card').addEventListener('click', function () {
      var cCanvas = document.getElementById('card-preview-canvas');
      Card.postCardNote(cCanvas, lastSummary, function (ok, msg) {
        showToast(msg);
        if (Audio) Audio.scheduleRevive();
      });
    });

    document.getElementById('btn-res-card').addEventListener('click', function () {
      closeModal(resultModal);
      openCardModal(lastSummary);
    });
    document.getElementById('btn-play-again').addEventListener('click', function () {
      closeModal(resultModal);
      engine.applyAction({ type: 'RESTART_TIMED' });
      showToast('45 秒挑战重新开始！');
    });

    document.getElementById('btn-close-archive').addEventListener('click', function () {
      closeModal(archiveModal);
    });
    if (btnRank) {
      btnRank.addEventListener('click', function () {
        if (Audio) Audio.activate();
        openRankModal();
      });
    }
    var btnResRank = document.getElementById('btn-res-rank');
    if (btnResRank) {
      btnResRank.addEventListener('click', function () {
        closeModal(resultModal);
        openRankModal(1);
      });
    }
    var btnCloseRank = document.getElementById('btn-close-rank');
    if (btnCloseRank) {
      btnCloseRank.addEventListener('click', function () {
        closeModal(rankModal);
      });
    }
    var boardTabs = document.querySelectorAll('#rank-board-tabs .rank-tab');
    for (var bi = 0; bi < boardTabs.length; bi++) {
      boardTabs[bi].addEventListener('click', function () {
        var b = Number(this.getAttribute('data-board')) || 1;
        if (b === rankBoard) return;
        rankBoard = b;
        for (var k = 0; k < boardTabs.length; k++) {
          boardTabs[k].classList.toggle('active', boardTabs[k] === this);
        }
        renderRankData();
      });
    }
    var periodTabs = document.querySelectorAll('#rank-period-tabs .rank-period');
    for (var pi = 0; pi < periodTabs.length; pi++) {
      periodTabs[pi].addEventListener('click', function () {
        var p = this.getAttribute('data-period') || 'day';
        if (p === rankPeriod) return;
        rankPeriod = p;
        for (var k = 0; k < periodTabs.length; k++) {
          periodTabs[k].classList.toggle('active', periodTabs[k] === this);
        }
        renderRankData();
      });
    }
    document.getElementById('btn-close-collection').addEventListener('click', function () {
      closeModal(collectionModal);
    });

    function openCollectionFromModal() {
      closeModal(resultModal);
      closeModal(cardModal);
      closeModal(archiveModal);
      closeModal(rankModal);
      openModal(collectionModal);
    }
    document.getElementById('btn-res-collection').addEventListener('click', openCollectionFromModal);
    document.getElementById('btn-card-collection').addEventListener('click', openCollectionFromModal);
    document.getElementById('btn-archive-collection').addEventListener('click', openCollectionFromModal);
    var btnRankColl = document.getElementById('btn-rank-collection');
    if (btnRankColl) btnRankColl.addEventListener('click', openCollectionFromModal);

    document.getElementById('btn-trigger-guide').addEventListener('click', function () {
      closeModal(collectionModal);
      if (FollowNudge) {
        FollowNudge.showMenuGuide(
          '摸鱼解压实验室 · 原创合集',
          '1. 点右上角「···」  2. 点作者旁关注进主页玩更多解压小工具',
          true
        );
      }
    });

    window.addEventListener('resize', resizeCanvas);
  }

  function frame(now) {
    if (!lastTime) lastTime = now;
    var dt = (now - lastTime) / 1000;
    lastTime = now;

    if (engine) {
      var st = engine.getState();
      if (!st.paused) {
        elapsedSec += Math.min(Math.max(dt, 0), 0.05);
      }
      var events = engine.step(dt, {
        pointerDown: pointerState.down,
        lx: pointerState.lx,
        ly: pointerState.ly,
        prevLx: pointerState.prevLx,
        prevLy: pointerState.prevLy
      });
      pointerState.prevLx = pointerState.lx;
      pointerState.prevLy = pointerState.ly;

      handleEvents(events);

      st = engine.getState();
      updateHud(st);

      // DPR 封顶与等比逻辑映射渲染
      ctx.setTransform(viewport.dpr, 0, 0, viewport.dpr, 0, 0);
      ctx.fillStyle = '#F2E4CE';
      ctx.fillRect(0, 0, viewport.w, viewport.h);

      ctx.save();
      ctx.translate(viewport.ox, viewport.oy);
      ctx.scale(viewport.scale, viewport.scale);
      Renderer.renderMainStage(ctx, st, elapsedSec, pointerState);
      ctx.restore();

      saveTimer += Math.min(Math.max(dt, 0), 0.05);
      if (saveTimer >= 5.0) {
        saveTimer = 0;
        persistSave();
        syncRankScores(false);
      }
    }

    requestAnimationFrame(frame);
  }

  function init() {
    loadSave();
    if (Audio && saveData.muted) {
      Audio.setMute(true);
    }
    engine = EngineMod.createEngine(Date.now(), {
      catId: saveData.currentCat,
      totalPurrPts: saveData.totalPurrPts,
      unlockedCats: saveData.unlockedCats,
      bestTimedPts: saveData.bestTimedPts,
      catAffection: saveData.catAffection
    });

    // 暴露调试只读句柄供无头浏览器验收使用
    root.__CLOUD_CAT_DEBUG__ = {
      getState: function () { return engine ? engine.getState() : null; },
      applyAction: function (a) { return engine ? engine.applyAction(a) : null; }
    };

    resizeCanvas();
    syncMuteUi();
    if (Renderer && Renderer.preloadAll) {
      Renderer.preloadAll(function () {
        renderCatDock();
      });
    }
    renderCatDock();
    bindEvents();
    requestAnimationFrame(frame);
  }

  init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
