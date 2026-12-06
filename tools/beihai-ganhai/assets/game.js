(function (root) {
  'use strict';

  var SAVE_KEY = 'bh_ganhai_save_v1';
  var Data = root.BeihaiData;
  var EngineMod = root.BeihaiEngine;
  var AudioMod = root.BeihaiAudio;
  var RendererMod = root.BeihaiRenderer;
  var CardMod = root.BeihaiCard;
  var RecorderMod = root.XhsRecorder;
  var GuideMod = root.FollowNudge;
  var Bridge = root.xhsBridge;

  var canvas = document.getElementById('game-canvas');
  var timerEl = document.getElementById('hud-timer');
  var coinsEl = document.getElementById('hud-coins');
  var sceneBtn = document.getElementById('btn-scene');
  var soundBtn = document.getElementById('btn-sound');
  var recordBtn = document.getElementById('btn-record');
  var codexBtn = document.getElementById('btn-codex');
  var toastEl = document.getElementById('toast');

  var washCanvas = document.getElementById('wash-canvas');
  var washCtx = washCanvas ? washCanvas.getContext('2d') : null;
  var washDrops = [];
  var washScrubbing = false;
  var lastScrubSoundAt = 0;

  var saveState = {
    version: 2,
    coins: 0,
    luckScore: 0,
    bestRoundCoins: 0,
    unlockedScenes: ['gold_beach'],
    currentScene: 'gold_beach',
    toolLevels: {
      sand_pump: 1,
      salt_bottle: 1,
      iron_shovel: 1,
      reef_tongs: 1,
      hand_net: 1,
      flashlight: 1
    },
    codex: {},
    muted: false
  };

  function loadLocalSave() {
    var raw = null;
    if (Bridge && typeof Bridge.getItem === 'function') {
      raw = Bridge.getItem(SAVE_KEY);
    } else {
      try { raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) {}
    }
    if (raw && typeof raw === 'object') {
      saveState.coins = Math.max(0, Number(raw.coins) || 0);
      saveState.luckScore = Math.max(0, Number(raw.luckScore) || 0);
      saveState.bestRoundCoins = Math.max(0, Number(raw.bestRoundCoins) || 0);
      if (Array.isArray(raw.unlockedScenes) && raw.unlockedScenes.length) {
        saveState.unlockedScenes = raw.unlockedScenes.slice();
      }
      if (raw.currentScene && Data.SCENE_MAP[raw.currentScene]) {
        saveState.currentScene = raw.currentScene;
      }
      if (raw.toolLevels) {
        for (var k in saveState.toolLevels) {
          if (raw.toolLevels[k]) saveState.toolLevels[k] = Math.max(1, Math.min(5, Number(raw.toolLevels[k]) || 1));
        }
      }
      if (raw.codex && typeof raw.codex === 'object') {
        saveState.codex = raw.codex;
      }
      saveState.muted = !!raw.muted;
    }
  }

  function persistSave() {
    if (Bridge && typeof Bridge.setItem === 'function') {
      Bridge.setItem(SAVE_KEY, saveState);
    } else {
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(saveState)); } catch (e) {}
    }
  }

  loadLocalSave();
  if (AudioMod && saveState.muted) {
    AudioMod.setMute(true);
  }

  var engine = EngineMod.createEngine(Date.now(), {
    sceneId: saveState.currentScene,
    unlockedScenes: saveState.unlockedScenes,
    coins: saveState.coins,
    luckScore: saveState.luckScore,
    toolLevels: saveState.toolLevels
  });
  var renderer = RendererMod.createRenderer(canvas);

  var pointerState = { down: false, lx: 0, ly: 0, pointerId: null };
  var activeTool = 'sand_pump';
  var resultShownForRound = false;
  var currentCodexTab = 'codex';
  var toastTimer = null;
  var lastGullSoundAt = 0;

  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('show');
    }, 2400);
  }

  function vibrate(type) {
    if (Bridge && typeof Bridge.vibrate === 'function') {
      Bridge.vibrate(type);
    }
  }

  function renderToolThumbnails() {
    var thumbs = document.querySelectorAll('.tool-thumb');
    for (var i = 0; i < thumbs.length; i++) {
      var c = thumbs[i];
      var tid = c.getAttribute('data-thumb');
      var tctx = c.getContext('2d');
      tctx.clearRect(0, 0, c.width, c.height);
      RendererMod.drawToolIcon(tctx, tid, 21, 21, 0.68, 0.2, 0);
    }
  }

  // 加载写实透明精灵图并在加载就绪后重绘工具缩略图
  RendererMod.loadSprites(function (key) {
    if (key.indexOf('tool_') === 0) {
      renderToolThumbnails();
    }
  });

  function syncHudAndToolUi(st) {
    if (!st) st = engine.getState();
    if (timerEl) {
      timerEl.textContent = st.remaining.toFixed(1) + 's';
      if (st.isFrenzy) timerEl.classList.add('is-frenzy');
      else timerEl.classList.remove('is-frenzy');
    }
    if (coinsEl) {
      coinsEl.textContent = (st.walletCoins + st.totalCoins) + ' 币';
    }
    if (sceneBtn) {
      var sc = Data.SCENE_MAP[st.sceneId];
      sceneBtn.textContent = sc ? sc.name : '北海金滩';
    }
    if (soundBtn) {
      var muted = AudioMod.isMuted();
      soundBtn.textContent = muted ? '静音' : '声音';
      if (muted) soundBtn.classList.add('is-muted');
      else soundBtn.classList.remove('is-muted');
    }
    var cards = document.querySelectorAll('.tool-card');
    for (var i = 0; i < cards.length; i++) {
      var tid = cards[i].getAttribute('data-tool');
      if (tid === st.activeTool) cards[i].classList.add('active');
      else cards[i].classList.remove('active');
      var lvEl = document.getElementById('lv-' + tid);
      if (lvEl) lvEl.textContent = 'Lv.' + (st.toolLevels[tid] || 1);
    }
  }

  function anyBlockingModalOpen() {
    var masks = document.querySelectorAll('.modal-mask');
    for (var i = 0; i < masks.length; i++) {
      if (masks[i].classList.contains('open')) return true;
    }
    return false;
  }

  function openModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.add('open');
    el.style.display = 'flex';
    engine.applyAction({ type: 'SET_PAUSED', paused: true });
  }

  function closeModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('open');
    el.style.display = 'none';
    if (!anyBlockingModalOpen()) {
      engine.applyAction({ type: 'SET_PAUSED', paused: false });
    }
  }

  // 泥水搓洗特写 Canvas 绘制
  function renderWashCanvas(pending, nowSec) {
    if (!washCtx || !washCanvas || !pending) return;
    var w = washCanvas.width;
    var h = washCanvas.height;
    washCtx.clearRect(0, 0, w, h);

    // 海水洗盘底色 + 浅水波纹
    var bg = washCtx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#BCE6EE');
    bg.addColorStop(1, '#85CDD9');
    washCtx.fillStyle = bg;
    washCtx.fillRect(0, 0, w, h);

    washCtx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    washCtx.lineWidth = 2;
    for (var r = 0; r < 3; r++) {
      var rad = 45 + r * 30 + Math.sin(nowSec * 3 + r) * 5;
      washCtx.beginPath();
      washCtx.ellipse(w * 0.5, h * 0.52, rad * 1.25, rad * 0.72, 0, 0, Math.PI * 2);
      washCtx.stroke();
    }

    var mud = pending.mudRatio;
    var wiggle = (mud <= 0.05 && pending.category === 'seafood') ? Math.sin(nowSec * 9) * 0.05 : 0;

    // 洗净瞬间光晕
    if (mud <= 0.05) {
      var glow = washCtx.createRadialGradient(w * 0.5, h * 0.52, 10, w * 0.5, h * 0.52, 105);
      glow.addColorStop(0, 'rgba(255, 244, 175, 0.85)');
      glow.addColorStop(1, 'rgba(255, 244, 175, 0)');
      washCtx.fillStyle = glow;
      washCtx.beginPath();
      washCtx.arc(w * 0.5, h * 0.52, 105, 0, Math.PI * 2);
      washCtx.fill();
    }

    // 主体高清写实海货绘制
    RendererMod.drawCritter(washCtx, pending.itemId, w * 0.5, h * 0.52, 2.85, nowSec, wiggle);

    // 泥沙与海藻遮罩层（随搓洗比例退散）
    if (mud > 0.01) {
      washCtx.save();
      washCtx.globalAlpha = Math.min(0.95, mud * 0.96);
      var blobs = [
        [0, 0, 56, 36], [-34, -14, 34, 24], [32, 12, 36, 26],
        [-22, 24, 30, 20], [26, -20, 28, 22]
      ];
      for (var bi = 0; bi < blobs.length; bi++) {
        var b = blobs[bi];
        washCtx.fillStyle = bi % 2 === 0 ? '#694F35' : '#4C3926';
        washCtx.beginPath();
        washCtx.ellipse(w * 0.5 + b[0], h * 0.52 + b[1], b[2] * (0.4 + mud * 0.6), b[3] * (0.4 + mud * 0.6), bi * 0.5, 0, Math.PI * 2);
        washCtx.fill();
      }
      washCtx.strokeStyle = '#3B6E43';
      washCtx.lineWidth = 4.5;
      washCtx.lineCap = 'round';
      washCtx.beginPath();
      washCtx.moveTo(w * 0.5 - 40 * mud, h * 0.52 - 12);
      washCtx.quadraticCurveTo(w * 0.5, h * 0.52 + 22 * mud, w * 0.5 + 44 * mud, h * 0.52 - 6);
      washCtx.stroke();
      washCtx.restore();
    }

    // 搓洗飞溅水花粒子
    for (var di = washDrops.length - 1; di >= 0; di--) {
      var d = washDrops[di];
      d.x += d.vx;
      d.y += d.vy;
      d.vy += 0.35;
      d.life -= 0.04;
      if (d.life <= 0) {
        washDrops.splice(di, 1);
      } else {
        washCtx.fillStyle = 'rgba(255, 255, 255, ' + Math.min(1, d.life).toFixed(2) + ')';
        washCtx.beginPath();
        washCtx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        washCtx.fill();
      }
    }
  }

  function updateWashModalUi(pending) {
    if (!pending) return;
    var pct = Math.round((1 - pending.mudRatio) * 100);
    document.getElementById('wash-bar-fill').style.width = pct + '%';

    var btnQuick = document.getElementById('btn-quick-wash');
    var btnKeep = document.getElementById('btn-keep-catch');
    var btnRel = document.getElementById('btn-release-catch');
    var titleEl = document.getElementById('wash-title');
    var badgeEl = document.getElementById('wash-badge');
    var mainEl = document.getElementById('wash-info-main');
    var subEl = document.getElementById('wash-info-sub');

    if (pending.mudRatio > 0.05) {
      titleEl.textContent = '抓到货啦！划动水洗泥沙';
      badgeEl.textContent = '搓洗 ' + pct + '%';
      badgeEl.style.background = '#E86F3A';
      mainEl.textContent = '满身淤泥看不清，来回搓洗冲水看看是什么货';
      subEl.textContent = '洗净后即可称出几两与北海菜市场价';
      btnQuick.style.display = 'block';
      btnKeep.style.display = 'none';
      btnRel.style.display = 'none';
    } else {
      titleEl.textContent = '洗净亮出真容！';
      badgeEl.textContent = pending.isBerried ? '抱卵/幼苗' : (Data.RARITY_META[pending.rarity] || { label: '海货' }).label;
      badgeEl.style.background = pending.isBerried ? '#389E7E' : ((Data.RARITY_META[pending.rarity] || {}).color || '#2E6F95');
      mainEl.textContent = pending.name + ' · 实称 ' + pending.liangStr + ' (' + pending.weightG + 'g)';
      if (pending.category === 'gag') {
        subEl.textContent = (pending.bonusDesc || '沙滩捡到小彩蛋') + ' · 收进环保袋 +' + pending.price + ' 币';
        btnKeep.textContent = '收进环保袋';
        btnRel.style.display = 'none';
      } else {
        var berriedTxt = pending.isBerried ? '【抱卵母蟹/幼苗！放生奖励 +30 护海幸运值】' : ('北海菜市参考价：约 ' + pending.rmbValue.toFixed(1) + ' 元（+' + pending.price + ' 币）');
        subEl.textContent = berriedTxt;
        btnKeep.textContent = '收进海鲜桶';
        btnRel.style.display = 'block';
      }
      btnQuick.style.display = 'none';
      btnKeep.style.display = 'block';
    }
  }

  function openWashModal(pending) {
    washDrops = [];
    updateWashModalUi(pending);
    var el = document.getElementById('wash-modal');
    if (el) {
      el.classList.add('open');
      el.style.display = 'flex';
    }
  }

  function closeWashModal() {
    var el = document.getElementById('wash-modal');
    if (el) {
      el.classList.remove('open');
      el.style.display = 'none';
    }
  }

  function scrubAt(clientX, clientY) {
    var st = engine.getState();
    if (st.phase !== 'INSPECT_WASH' || !st.pendingCatch || st.pendingCatch.mudRatio <= 0.05) return;
    if (washCanvas) {
      var rect = washCanvas.getBoundingClientRect();
      var lx = ((clientX - rect.left) / rect.width) * washCanvas.width;
      var ly = ((clientY - rect.top) / rect.height) * washCanvas.height;
      for (var i = 0; i < 6; i++) {
        washDrops.push({
          x: lx + (Math.random() - 0.5) * 20,
          y: ly + (Math.random() - 0.5) * 20,
          vx: (Math.random() - 0.5) * 5,
          vy: -2 - Math.random() * 4,
          r: 2.5 + Math.random() * 3,
          life: 1.0
        });
      }
    }
    var now = Date.now();
    if (now - lastScrubSoundAt > 110) {
      lastScrubSoundAt = now;
      AudioMod.play('sfx_water_scrub');
      vibrate('light');
    }
    var res = engine.applyAction({ type: 'SCRUB_MUD', amount: 0.16 });
    handleEngineEvents(res.events);
    updateWashModalUi(engine.getState().pendingCatch);
  }

  if (washCanvas) {
    washCanvas.addEventListener('pointerdown', function (e) {
      AudioMod.activate();
      washScrubbing = true;
      scrubAt(e.clientX, e.clientY);
    });
    washCanvas.addEventListener('pointermove', function (e) {
      if (!washScrubbing) return;
      scrubAt(e.clientX, e.clientY);
    });
    washCanvas.addEventListener('pointerup', function () { washScrubbing = false; });
    washCanvas.addEventListener('pointercancel', function () { washScrubbing = false; });
  }

  function paintListThumbs(containerEl) {
    if (!containerEl) return;
    var itemCanvases = containerEl.querySelectorAll('canvas[data-item-thumb]');
    for (var i = 0; i < itemCanvases.length; i++) {
      var c = itemCanvases[i];
      var iid = c.getAttribute('data-item-thumb');
      var ctx2 = c.getContext('2d');
      ctx2.clearRect(0, 0, c.width, c.height);
      RendererMod.drawCritter(ctx2, iid, c.width * 0.5, c.height * 0.5, 0.78, 0.25);
    }
    var toolCanvases = containerEl.querySelectorAll('canvas[data-tool-thumb]');
    for (var j = 0; j < toolCanvases.length; j++) {
      var tc = toolCanvases[j];
      var tid = tc.getAttribute('data-tool-thumb');
      var tctx = tc.getContext('2d');
      tctx.clearRect(0, 0, tc.width, tc.height);
      RendererMod.drawToolIcon(tctx, tid, tc.width * 0.5, tc.height * 0.5, 0.78, 0.15, 0);
    }
  }

  function openBucketModal() {
    var st = engine.getState();
    var bar = document.getElementById('bucket-summary-bar');
    var list = document.getElementById('bucket-list');
    var jinTxt = Data.formatWeightLiang(st.totalWeightG);
    bar.textContent = '桶内共 ' + st.bucket.length + ' 件 · ' + jinTxt + ' · 菜市约 ' + st.totalRmb.toFixed(1) + ' 元';
    if (!st.bucket.length) {
      list.innerHTML = '<div class="list-row"><div class="row-main"><div class="row-title">桶里还是空的</div><div class="row-sub">快用抽沙枪、细盐瓶、铁铲抓几只海货放进来吧</div></div></div>';
    } else {
      var html = '';
      for (var i = st.bucket.length - 1; i >= 0; i--) {
        var b = st.bucket[i];
        html += '<div class="list-row">' +
          '<div class="thumb-box is-found"><canvas class="thumb-canvas" width="52" height="52" data-item-thumb="' + b.itemId + '"></canvas></div>' +
          '<div class="row-main"><div class="row-title">' + b.name + '</div><div class="row-sub">实称 ' + b.liangStr + ' (' + b.weightG + 'g)</div></div>' +
          '<div class="row-price">约 ' + b.rmbValue.toFixed(1) + ' 元</div></div>';
      }
      list.innerHTML = html;
      paintListThumbs(list);
    }
    openModal('bucket-modal');
  }

  function handleEngineEvents(events) {
    if (!events || !events.length) return;
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      renderer.triggerFx(ev);

      if (ev.type === 'PUMP_SWEET_SPOT') {
        AudioMod.play('sfx_pump_charge');
        vibrate('light');
      } else if (ev.type === 'CATCH_NEEDS_WASH') {
        AudioMod.play('sfx_pump_pop');
        vibrate('medium');
        openWashModal(ev.catchObj);
      } else if (ev.type === 'WASH_CLEANED') {
        AudioMod.play('sfx_wash_clean');
        vibrate('medium');
      } else if (ev.type === 'CATCH_SUCCESS') {
        if (ev.isRare) {
          AudioMod.play('sfx_rare_fanfare');
          vibrate('heavy');
        } else {
          AudioMod.play('sfx_catch_splash', { combo: ev.combo });
          vibrate('medium');
        }
        var rec = saveState.codex[ev.item.id] || { count: 0, maxWeightG: 0 };
        rec.count += 1;
        if (ev.weightG > rec.maxWeightG) rec.maxWeightG = ev.weightG;
        saveState.codex[ev.item.id] = rec;
        persistSave();
      } else if (ev.type === 'CATCH_RELEASED') {
        AudioMod.play('sfx_release_chime');
        vibrate('medium');
        saveState.luckScore = ev.luckScore;
        persistSave();
      } else if (ev.type === 'CRITTER_FLEEING') {
        AudioMod.play('sfx_net_swoosh');
        vibrate('light');
      } else if (ev.type === 'SALT_SPRINKLED') {
        AudioMod.play('sfx_salt_shake');
        vibrate('light');
      } else if (ev.type === 'CLAM_POPPED') {
        AudioMod.play('sfx_razor_shoot');
        vibrate('light');
      } else if (ev.type === 'SHOVEL_HIT') {
        AudioMod.play('sfx_shovel_dig');
        vibrate('light');
      } else if (ev.type === 'ROCK_LIFTED') {
        AudioMod.play('sfx_rock_lift');
        vibrate('medium');
      } else if (ev.type === 'CREVICE_REVEALED') {
        AudioMod.play('sfx_flashlight_click');
        vibrate('light');
      } else if (ev.type === 'WRONG_TOOL') {
        AudioMod.play('sfx_pinch_gag');
        vibrate('medium');
      } else if (ev.type === 'ROUND_FINISHED' || ev.type === 'HAGGLE_SUCCESS') {
        var st = engine.getState();
        saveState.coins = st.walletCoins;
        saveState.luckScore = st.luckScore;
        if (ev.summary.totalCoins > saveState.bestRoundCoins) {
          saveState.bestRoundCoins = ev.summary.totalCoins;
        }
        persistSave();
        if (Bridge && ev.summary.totalCoins > 0) {
          Bridge.submitScore({ board: 1, score: ev.summary.totalCoins });
        }
        AudioMod.play('sfx_scale_tick', { finish: true });
        vibrate('heavy');
      }
    }
  }

  function syncResultUi(summary) {
    if (!summary) return;
    document.getElementById('res-title-badge').textContent = summary.title;
    document.getElementById('res-title-badge').style.background = summary.titleColor || '#E86F3A';
    document.getElementById('res-coins').textContent = summary.totalCoins + ' 币 (约 ' + Number(summary.totalRmb || 0).toFixed(1) + ' 元)';
    document.getElementById('res-weight').textContent = '实称 ' + (summary.totalLiangStr || '') + ' (' + summary.totalJin.toFixed(2) + ' 斤)';
    document.getElementById('res-count').textContent = '共 ' + summary.itemCount + ' 只 · 最高 x' + summary.maxCombo + ' 连击';

    var haggleBtn = document.getElementById('btn-haggle');
    var st = engine.getState();
    if (st.haggleUsed) {
      haggleBtn.textContent = '老渔民爽快加价 +' + Math.round((summary.haggleBonusCoins || 0)) + ' 北海币！';
      haggleBtn.classList.add('done');
    } else if (summary.totalCoins <= 0) {
      haggleBtn.textContent = '空桶没法讲价，再来一局挖满吧';
      haggleBtn.classList.add('done');
    } else {
      haggleBtn.textContent = '跟码头老渔民喊个实在价（争取多卖钱）';
      haggleBtn.classList.remove('done');
    }

    var listEl = document.getElementById('res-list');
    var hl = summary.highlights || [];
    if (!hl.length) {
      listEl.innerHTML = '<div class="list-row"><div class="row-main"><div class="row-title">空桶收工</div><div class="row-sub">下次对准冒泡孔按住抽沙枪蓄力松手</div></div></div>';
    } else {
      var html = '';
      for (var i = 0; i < hl.length; i++) {
        html += '<div class="list-row"><div class="row-main"><div class="row-title">' + hl[i].name + ' x' + hl[i].count + '</div></div><div class="row-price">' + hl[i].totalPrice + ' 币</div></div>';
      }
      listEl.innerHTML = html;
    }
  }

  function openResultModal(summary) {
    if (!summary) return;
    closeWashModal();
    syncResultUi(summary);
    openModal('result-modal');

    if ((summary.hasEpic || summary.totalCoins >= 1200) && GuideMod) {
      setTimeout(function () {
        GuideMod.showMenuGuide('收藏摸鱼解压合集', '1. 点右上角「···」  2. 点作者旁关注进主页', false);
      }, 600);
    }
  }

  function renderWorkshop() {
    var st = engine.getState();
    document.getElementById('ws-wallet').textContent = st.walletCoins + ' 北海币';
    var listEl = document.getElementById('workshop-list');
    var html = '';
    for (var i = 0; i < Data.TOOLS.length; i++) {
      var tool = Data.TOOLS[i];
      var lv = st.toolLevels[tool.id] || 1;
      var isMax = lv >= tool.maxLevel;
      var cost = isMax ? 0 : tool.costs[lv];
      html += '<div class="list-row">' +
        '<div class="thumb-box is-found"><canvas class="thumb-canvas" width="52" height="52" data-tool-thumb="' + tool.id + '"></canvas></div>' +
        '<div class="row-main">' +
        '<div class="row-title">' + tool.name + ' (Lv.' + lv + '/' + tool.maxLevel + ')</div>' +
        '<div class="row-sub">' + tool.shortHint + '</div>' +
        '</div>' +
        '<button type="button" class="act-sm ' + (isMax ? 'done' : '') + '" data-upgrade="' + tool.id + '">' +
        (isMax ? '已满级' : (cost + ' 币升')) +
        '</button></div>';
    }
    listEl.innerHTML = html;
    paintListThumbs(listEl);
    var btns = listEl.querySelectorAll('[data-upgrade]');
    for (var j = 0; j < btns.length; j++) {
      btns[j].addEventListener('click', function () {
        var tid = this.getAttribute('data-upgrade');
        var res = engine.applyAction({ type: 'UPGRADE_TOOL', toolId: tid });
        if (res.ok) {
          var nextSt = engine.getState();
          saveState.coins = nextSt.walletCoins;
          saveState.toolLevels = nextSt.toolLevels;
          persistSave();
          AudioMod.play('sfx_scale_tick', { finish: true });
          vibrate('medium');
          syncHudAndToolUi(nextSt);
          renderWorkshop();
          showToast('工具升级成功');
        } else if (res.reason === 'insufficient_coins') {
          showToast('北海币不足，多赶一局再来');
        }
      });
    }
  }

  function renderScenes() {
    var st = engine.getState();
    document.getElementById('sc-wallet').textContent = st.walletCoins + ' 北海币';
    var listEl = document.getElementById('scenes-list');
    var html = '';
    for (var i = 0; i < Data.SCENES.length; i++) {
      var sc = Data.SCENES[i];
      var unlocked = st.unlockedScenes.indexOf(sc.id) !== -1;
      var active = st.sceneId === sc.id;
      var btnText = active ? '当前滩涂' : (unlocked ? '前往赶海' : (sc.cost + ' 币解锁'));
      html += '<div class="list-row">' +
        '<div class="row-main">' +
        '<div class="row-title">' + sc.name + '</div>' +
        '<div class="row-sub">' + sc.desc + '</div>' +
        '</div>' +
        '<button type="button" class="act-sm ' + (active ? 'done' : '') + '" data-scene-pick="' + sc.id + '">' + btnText + '</button></div>';
    }
    listEl.innerHTML = html;
    var btns = listEl.querySelectorAll('[data-scene-pick]');
    for (var j = 0; j < btns.length; j++) {
      btns[j].addEventListener('click', function () {
        var sid = this.getAttribute('data-scene-pick');
        var curSt = engine.getState();
        if (curSt.unlockedScenes.indexOf(sid) === -1) {
          var uRes = engine.applyAction({ type: 'UNLOCK_SCENE', sceneId: sid });
          if (!uRes.ok) {
            showToast('北海币不足，解锁需要更多收益');
            return;
          }
          saveState.coins = engine.getState().walletCoins;
          saveState.unlockedScenes = engine.getState().unlockedScenes;
          showToast('已解锁新滩涂');
        }
        engine.applyAction({ type: 'SWITCH_SCENE', sceneId: sid });
        saveState.currentScene = sid;
        persistSave();
        resultShownForRound = false;
        closeModal('scenes-modal');
        closeModal('result-modal');
        syncHudAndToolUi();
      });
    }
  }

  function renderCodexModal() {
    var body = document.getElementById('codex-body');
    var tabs = document.querySelectorAll('[data-ctab]');
    for (var ti = 0; ti < tabs.length; ti++) {
      if (tabs[ti].getAttribute('data-ctab') === currentCodexTab) tabs[ti].classList.add('active');
      else tabs[ti].classList.remove('active');
    }

    if (currentCodexTab === 'tools') {
      var st = engine.getState();
      var thtml = '<div class="wallet-bar">当前北海币：<strong>' + st.walletCoins + '</strong></div>';
      for (var i = 0; i < Data.TOOLS.length; i++) {
        var t = Data.TOOLS[i];
        var lv = st.toolLevels[t.id] || 1;
        var isMax = lv >= t.maxLevel;
        var cost = isMax ? 0 : t.costs[lv];
        thtml += '<div class="list-row">' +
          '<div class="thumb-box is-found"><canvas class="thumb-canvas" width="52" height="52" data-tool-thumb="' + t.id + '"></canvas></div>' +
          '<div class="row-main"><div class="row-title">' + t.name + ' (Lv.' + lv + ')</div><div class="row-sub">' + t.shortHint + '</div></div>' +
          '<button type="button" class="act-sm ' + (isMax ? 'done' : '') + '" data-cdx-up="' + t.id + '">' + (isMax ? '已满级' : cost + '币') + '</button></div>';
      }
      body.innerHTML = thtml;
      paintListThumbs(body);
      var uBtns = body.querySelectorAll('[data-cdx-up]');
      for (var j = 0; j < uBtns.length; j++) {
        uBtns[j].addEventListener('click', function () {
          var r = engine.applyAction({ type: 'UPGRADE_TOOL', toolId: this.getAttribute('data-cdx-up') });
          if (r.ok) {
            var ns = engine.getState();
            saveState.coins = ns.walletCoins;
            saveState.toolLevels = ns.toolLevels;
            persistSave();
            syncHudAndToolUi(ns);
            renderCodexModal();
          } else if (r.reason === 'insufficient_coins') {
            showToast('北海币不足');
          }
        });
      }
      return;
    }

    if (currentCodexTab === 'rank') {
      body.innerHTML = '<div class="list-row"><div class="row-main"><div class="row-title">正在读取北海赶海榜单...</div></div></div>';
      if (Bridge && typeof Bridge.getRankList === 'function') {
        Bridge.getRankList({ board: 1, period: 'day' }).then(function (res) {
          var list = (res && res.data) || [];
          if (!list.length) {
            body.innerHTML = '<div class="list-row"><div class="row-main"><div class="row-title">暂无上榜记录</div><div class="row-sub">完成一局 60 秒赶海过秤即可自动计入榜单</div></div></div>';
            return;
          }
          var rHtml = '';
          for (var ri = 0; ri < list.length; ri++) {
            rHtml += '<div class="list-row"><div class="row-main"><div class="row-title">#' + list[ri].rank + ' ' + list[ri].nickname + '</div></div><div class="row-price">' + list[ri].score + ' 币</div></div>';
          }
          body.innerHTML = rHtml;
        });
      }
      return;
    }

    var html = '';
    for (var k = 0; k < Data.ITEMS.length; k++) {
      var it = Data.ITEMS[k];
      var cRec = saveState.codex[it.id];
      var found = !!(cRec && cRec.count > 0);
      var rm = Data.RARITY_META[it.rarity] || { label: '常见' };
      var tObj = Data.TOOL_MAP[it.bestTool];
      var rmbTxt = it.rmbPerJin > 0 ? (' · 菜市约 ' + it.rmbPerJin + '元/斤') : '';
      html += '<div class="list-row">' +
        '<div class="thumb-box ' + (found ? 'is-found' : 'is-locked') + '"><canvas class="thumb-canvas" width="52" height="52" data-item-thumb="' + it.id + '"></canvas></div>' +
        '<div class="row-main">' +
        '<div class="row-title">' + it.name + ' <span style="font-size:12px;color:#62737D;">(' + rm.label + ')</span></div>' +
        '<div class="row-sub">' + it.visualHint + ' · 推荐：' + (tObj ? tObj.name : '') + rmbTxt + '</div>' +
        '</div><div class="row-price">' + (found ? (Data.formatWeightLiang(cRec.maxWeightG)) : '待解锁') + '</div></div>';
    }
    body.innerHTML = html;
    paintListThumbs(body);
  }

  function openCardPreviewModal() {
    var st = engine.getState();
    var summary = st.lastSummary || {
      sceneName: (Data.SCENE_MAP[st.sceneId] || {}).name || '北海金滩',
      totalCoins: st.totalCoins,
      totalRmb: st.totalRmb,
      totalWeightG: st.totalWeightG,
      totalLiangStr: Data.formatWeightLiang(st.totalWeightG),
      totalJin: Number((st.totalWeightG / 500).toFixed(2)),
      itemCount: st.bucket.length,
      maxCombo: st.maxCombo,
      highlights: [],
      title: '湿沙挖宝手',
      titleColor: '#389E7E'
    };
    var generated = CardMod.renderCardCanvas(summary);
    var previewCanvas = document.getElementById('card-preview-canvas');
    if (generated && previewCanvas) {
      var pCtx = previewCanvas.getContext('2d');
      pCtx.clearRect(0, 0, 720, 960);
      pCtx.drawImage(generated, 0, 0);
    }
    openModal('card-modal');
    if (GuideMod) {
      setTimeout(function () {
        GuideMod.showMenuGuide('收藏摸鱼解压合集', '1. 点右上角「···」  2. 点作者旁关注进主页', false);
      }, 600);
    }
  }

  // 主画布触控（含点击右下角海鲜桶查看桶内战利品）
  canvas.addEventListener('pointerdown', function (e) {
    AudioMod.activate();
    if (anyBlockingModalOpen()) return;
    var pt = renderer.screenToLogic(e.clientX, e.clientY);
    if (pt.lx >= 292 && pt.lx <= 378 && pt.ly >= 602 && pt.ly <= 682) {
      openBucketModal();
      return;
    }
    pointerState.down = true;
    pointerState.lx = pt.lx;
    pointerState.ly = pt.ly;
    pointerState.pointerId = e.pointerId;
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    }
  });

  canvas.addEventListener('pointermove', function (e) {
    if (!pointerState.down) return;
    var pt = renderer.screenToLogic(e.clientX, e.clientY);
    pointerState.lx = pt.lx;
    pointerState.ly = pt.ly;
  });

  function releasePointer() {
    pointerState.down = false;
    pointerState.pointerId = null;
  }
  canvas.addEventListener('pointerup', releasePointer);
  canvas.addEventListener('pointercancel', releasePointer);

  var toolCards = document.querySelectorAll('.tool-card');
  for (var ti = 0; ti < toolCards.length; ti++) {
    toolCards[ti].addEventListener('click', function () {
      AudioMod.activate();
      var tid = this.getAttribute('data-tool');
      activeTool = tid;
      engine.applyAction({ type: 'SELECT_TOOL', toolId: tid });
      AudioMod.play('sfx_scale_tick');
      vibrate('light');
      syncHudAndToolUi();
    });
  }

  document.getElementById('btn-quick-wash').addEventListener('click', function () {
    AudioMod.activate();
    var res = engine.applyAction({ type: 'SCRUB_MUD', amount: 1.0 });
    handleEngineEvents(res.events);
    updateWashModalUi(engine.getState().pendingCatch);
    vibrate('medium');
  });

  document.getElementById('btn-keep-catch').addEventListener('click', function () {
    AudioMod.activate();
    var res = engine.applyAction({ type: 'KEEP_CATCH' });
    closeWashModal();
    handleEngineEvents(res.events);
    syncHudAndToolUi();
  });

  document.getElementById('btn-release-catch').addEventListener('click', function () {
    AudioMod.activate();
    var res = engine.applyAction({ type: 'RELEASE_CATCH' });
    closeWashModal();
    handleEngineEvents(res.events);
    syncHudAndToolUi();
  });

  document.getElementById('btn-haggle').addEventListener('click', function () {
    AudioMod.activate();
    var res = engine.applyAction({ type: 'HAGGLE_PRICE' });
    if (res.ok) {
      handleEngineEvents(res.events);
      syncResultUi(res.summary);
      showToast('讲价成功！老渔民爽快加钱了');
    } else {
      showToast('本局已经讲过价啦');
    }
  });

  soundBtn.addEventListener('click', function () {
    var muted = AudioMod.toggleMute();
    saveState.muted = muted;
    persistSave();
    syncHudAndToolUi();
    showToast(muted ? '已开启静音' : '海风吉他与海浪声已开启');
  });

  recordBtn.addEventListener('click', function () {
    AudioMod.activate();
    if (RecorderMod.isRecording()) {
      RecorderMod.stop();
      return;
    }
    var started = RecorderMod.start(canvas, {
      onStart: function () {
        recordBtn.classList.add('is-rec');
        recordBtn.textContent = '59s';
        showToast('开始录屏，再点按钮可提前结束');
      },
      onTick: function (elapsed, remaining) {
        var sec = Math.max(0, Math.ceil(remaining / 1000));
        recordBtn.textContent = sec + 's';
      },
      onFinish: function (res) {
        recordBtn.classList.remove('is-rec');
        recordBtn.textContent = '录屏';
        var st = engine.getState();
        var summary = st.lastSummary || {};
        RecorderMod.postVideoNote(res.blob, {
          secs: Math.max(1, Math.round(res.durationMs / 1000)),
          coins: summary.totalCoins || st.totalCoins,
          topItemName: summary.topItem ? summary.topItem.name : ''
        }, function (ok, msg) {
          showToast(msg);
          AudioMod.scheduleRevive();
        });
      },
      onError: function (err) {
        recordBtn.classList.remove('is-rec');
        recordBtn.textContent = '录屏';
        showToast((err && err.message) || '录屏未完成');
      }
    });
    if (!started) {
      recordBtn.classList.remove('is-rec');
      recordBtn.textContent = '录屏';
    }
  });

  sceneBtn.addEventListener('click', function () {
    AudioMod.activate();
    renderScenes();
    openModal('scenes-modal');
  });

  codexBtn.addEventListener('click', function () {
    AudioMod.activate();
    renderCodexModal();
    openModal('codex-modal');
  });

  var cTabs = document.querySelectorAll('[data-ctab]');
  for (var ci = 0; ci < cTabs.length; ci++) {
    cTabs[ci].addEventListener('click', function () {
      currentCodexTab = this.getAttribute('data-ctab');
      renderCodexModal();
    });
  }

  document.getElementById('btn-open-workshop').addEventListener('click', function () {
    renderWorkshop();
    openModal('workshop-modal');
  });
  document.getElementById('btn-open-scenes').addEventListener('click', function () {
    renderScenes();
    openModal('scenes-modal');
  });
  document.getElementById('btn-open-card').addEventListener('click', openCardPreviewModal);

  document.getElementById('btn-play-again').addEventListener('click', function () {
    resultShownForRound = false;
    closeModal('result-modal');
    engine.applyAction({ type: 'RESTART_ROUND' });
    syncHudAndToolUi();
  });

  document.getElementById('btn-close-bucket').addEventListener('click', function () { closeModal('bucket-modal'); });
  document.getElementById('btn-close-card').addEventListener('click', function () { closeModal('card-modal'); });
  document.getElementById('btn-close-workshop').addEventListener('click', function () { closeModal('workshop-modal'); });
  document.getElementById('btn-close-scenes').addEventListener('click', function () { closeModal('scenes-modal'); });
  document.getElementById('btn-close-codex').addEventListener('click', function () { closeModal('codex-modal'); });
  document.getElementById('btn-close-collection').addEventListener('click', function () {
    closeModal('collection-modal');
  });

  document.getElementById('btn-res-collection').addEventListener('click', function () {
    openModal('collection-modal');
  });
  document.getElementById('btn-codex-collection').addEventListener('click', function () {
    openModal('collection-modal');
  });
  document.getElementById('btn-trigger-guide').addEventListener('click', function () {
    if (GuideMod) GuideMod.showMenuGuide('摸鱼解压实验室 · 原创合集', '1. 点右上角「···」  2. 点作者旁关注进主页', true);
  });

  document.getElementById('btn-save-card').addEventListener('click', function () {
    var st = engine.getState();
    CardMod.saveToAlbum(st.lastSummary || {}, function (ok, msg) {
      showToast(msg);
      AudioMod.scheduleRevive();
    });
  });

  document.getElementById('btn-post-card').addEventListener('click', function () {
    var st = engine.getState();
    CardMod.postImageNote(st.lastSummary || {}, function (ok, msg) {
      showToast(msg);
      AudioMod.scheduleRevive();
    });
  });

  root.addEventListener('resize', function () {
    renderer.resize();
  });

  renderToolThumbnails();
  syncHudAndToolUi();

  var lastTime = performance.now();
  function frame(now) {
    var rawDt = (now - lastTime) / 1000;
    lastTime = now;

    if (!renderer.isHitStopped()) {
      var events = engine.step(rawDt, {
        pointerDown: pointerState.down,
        lx: pointerState.lx,
        ly: pointerState.ly,
        activeTool: activeTool
      });
      handleEngineEvents(events);
    }

    var st = engine.getState();
    renderer.updateFx(Math.min(rawDt, 0.05), st.tideY);
    AudioMod.updateAmbient(st.isFrenzy);

    // 间歇海鸥鸣叫（每 ~11 秒柔和点缀一次）
    if (st.phase === 'PLAYING' && now - lastGullSoundAt > 11500) {
      lastGullSoundAt = now;
      AudioMod.play('sfx_seagull');
    }

    if (st.phase === 'INSPECT_WASH' && st.pendingCatch) {
      renderWashCanvas(st.pendingCatch, now / 1000);
    }

    var activeModalName = null;
    if (document.getElementById('card-modal').classList.contains('open')) activeModalName = 'card';
    else if (document.getElementById('wash-modal').classList.contains('open')) activeModalName = 'wash';
    else if (document.getElementById('bucket-modal').classList.contains('open')) activeModalName = 'bucket';
    else if (document.getElementById('result-modal').classList.contains('open')) activeModalName = 'result';

    var recOverlay = (RecorderMod && RecorderMod.isRecording()) ? {
      active: true,
      modal: activeModalName,
      washCanvas: washCanvas,
      cardCanvas: document.getElementById('card-preview-canvas')
    } : null;

    renderer.render(st, pointerState, now / 1000, recOverlay);
    syncHudAndToolUi(st);

    if (st.phase === 'RESULT' && !resultShownForRound) {
      resultShownForRound = true;
      openResultModal(st.lastSummary);
    }

    root.requestAnimationFrame(frame);
  }

  root.requestAnimationFrame(frame);

  if (Bridge && typeof Bridge.getItemAsync === 'function') {
    Bridge.getItemAsync(SAVE_KEY, function (remote) {
      if (remote && typeof remote === 'object' && (Number(remote.coins) || 0) > saveState.coins) {
        saveState.coins = Number(remote.coins) || 0;
        if (Array.isArray(remote.unlockedScenes)) saveState.unlockedScenes = remote.unlockedScenes.slice();
        if (remote.toolLevels) saveState.toolLevels = remote.toolLevels;
        if (remote.codex) saveState.codex = remote.codex;
      }
    });
  }
})(typeof window !== 'undefined' ? window : globalThis);
