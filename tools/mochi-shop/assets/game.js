(function (root) {
  'use strict';

  var App = (root.MochiApp = root.MochiApp || {});
  var STORE_KEY = 'mochi_shop_save_v1';
  var FOLLOW_KEY = 'mochi_shop_follow_bar_ts';

  var state = {
    mode: 'shop', // 'shop' | 'sandbox'
    coins: 120,
    level: 1,
    totalServed: 0,
    unlocked: { plain: true },
    upgrades: { flour: 0, mallet: 0, sugar: 0, box: 0 },
    themesOwned: { strawberry_milk: true },
    activeTheme: 'strawberry_milk',
    muted: false,
    followGiftClaimed: false
  };

  var canvas, ctx;
  var stageW = 360, stageH = 420, dpr = 1;
  var plateY = 330;
  var bodies = [];
  var particles = [];
  var flyingFoods = [];
  var timeSec = 0;
  var lastTs = 0;
  var running = false;

  var drag = {
    active: false,
    body: null,
    nodeIndex: 0,
    x: 0,
    y: 0,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    vx: 0,
    vy: 0,
    movedDist: 0,
    kneadAcc: 0,
    startTime: 0
  };

  var draggingFood = {
    active: false,
    ingId: null,
    x: 0,
    y: 0
  };

  var currentOrder = null;
  var followShownThisSession = false;
  var lastReceiptMeta = { varietyName: '奶油白团子', bounce: 0, stretch: 0, mood: 0, lv: 1 };

  // 59 秒高清录屏状态
  var recorder = null;
  var recChunks = [];
  var recBytes = 0;
  var recTimer = null;
  var recTickTimer = null;
  var recStartAt = 0;
  var recBusy = false;
  var recStream = null;
  var lastTempPath = '';
  var rankPeriod = 'day';
  var cachedRankList = [];
  var cachedMyRank = null;

  function $(id) { return document.getElementById(id); }

  function saveProgress() {
    var payload = {
      coins: state.coins,
      level: state.level,
      totalServed: state.totalServed,
      unlocked: state.unlocked,
      upgrades: state.upgrades,
      themesOwned: state.themesOwned,
      activeTheme: state.activeTheme,
      muted: state.muted,
      followGiftClaimed: state.followGiftClaimed
    };
    if (root.xhsBridge && typeof root.xhsBridge.setStorage === 'function') {
      root.xhsBridge.setStorage(STORE_KEY, payload);
    } else {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(payload)); } catch (e) {}
    }
  }

  function loadProgress(cb) {
    function apply(data) {
      if (data && typeof data === 'object') {
        if (typeof data.coins === 'number') state.coins = data.coins;
        if (typeof data.level === 'number' && data.level >= 1) state.level = data.level;
        if (typeof data.totalServed === 'number') state.totalServed = data.totalServed;
        if (data.unlocked) state.unlocked = Object.assign({ plain: true }, data.unlocked);
        if (data.upgrades) state.upgrades = Object.assign({ flour: 0, mallet: 0, sugar: 0, box: 0 }, data.upgrades);
        if (data.themesOwned) state.themesOwned = Object.assign({ strawberry_milk: true }, data.themesOwned);
        if (data.activeTheme) state.activeTheme = data.activeTheme;
        if (typeof data.muted === 'boolean') state.muted = data.muted;
        if (typeof data.followGiftClaimed === 'boolean') state.followGiftClaimed = data.followGiftClaimed;
      }
      App.Sound.setMuted(state.muted);
      if (cb) cb();
    }
    if (root.xhsBridge && typeof root.xhsBridge.getStorage === 'function') {
      root.xhsBridge.getStorage(STORE_KEY).then(apply).catch(function () { apply(null); });
    } else {
      try {
        var raw = localStorage.getItem(STORE_KEY);
        apply(raw ? JSON.parse(raw) : null);
      } catch (e) { apply(null); }
    }
  }

  function vibrateLight() {
    try {
      if (root.xhsBridge && typeof root.xhsBridge.vibrate === 'function') {
        root.xhsBridge.vibrate('light');
      }
    } catch (e) {}
  }

  function getActiveTheme() {
    var list = App.Data.THEMES;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === state.activeTheme) return list[i];
    }
    return list[0];
  }

  function spawnParticles(x, y, kind, color, count, text) {
    if (kind === 'text') {
      particles.push({
        x: x, y: y, vx: (Math.random() - 0.5) * 18, vy: -52,
        size: 16, color: color || '#FF5C8D', kind: 'text', text: text,
        life: 0.95, maxLife: 0.95, rot: 0
      });
      return;
    }
    for (var i = 0; i < (count || 6); i++) {
      var ang = Math.random() * Math.PI * 2;
      var spd = 40 + Math.random() * 110;
      particles.push({
        x: x, y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 35,
        size: 4 + Math.random() * 5,
        color: color || '#FF7BA9',
        kind: kind || 'dot',
        life: 0.55 + Math.random() * 0.45,
        maxLife: 1.0,
        rot: Math.random() * Math.PI
      });
    }
  }

  function showToast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }

  function unlockVariety(v) {
    if (!v || state.unlocked[v.id]) return false;
    state.unlocked[v.id] = true;
    saveProgress();
    App.Sound.unlockNew();
    showToast('解锁新图鉴：' + v.name);
    spawnParticles(stageW * 0.5, stageH * 0.35, 'star', '#FFD43B', 14);
    updateTopHud();
    return true;
  }

  function syncVarietyForBody(body) {
    var v = App.Data.resolveVariety(body.eaten, {
      bounce: body.bounce,
      stretch: body.stretch,
      mood: body.mood,
      flingCount: body.flingCount
    });
    if (v && v.id !== body.varietyId) {
      body.varietyId = v.id;
      unlockVariety(v);
      spawnParticles(body.cx, body.cy - body.radius * 0.7, 'text', v.primary, 1, v.name);
    }
  }

  function feedBody(body, ingId) {
    var ing = App.Data.ING_MAP[ingId];
    if (!ing || !body) return;
    if (body.eaten.indexOf(ingId) === -1) {
      body.eaten.push(ingId);
      if (body.eaten.length > 3) body.eaten.shift();
    }
    body.applyIngredientPhys(ing);
    body.chewTimer = 0.85;
    body.setExpr('happy', 1.3);
    body.pokeAt(body.cx, body.cy - body.radius * 0.4, 0.7);

    var sugarMul = 1 + state.upgrades.sugar * 0.22;
    body.mood = Math.min(100, body.mood + 14 * sugarMul);

    if (ingId === 'chili') {
      body.spicyTimer = 4.2;
      body.bounce = Math.min(100, body.bounce + 16);
      body.impulse((Math.random() - 0.5) * 10, -14);
      App.Sound.chili();
      spawnParticles(body.cx, body.cy - 20, 'star', '#FF4757', 10);
    } else if (ingId === 'ice') {
      body.frostTimer = 4.5;
      body.setExpr('frozen', 1.5);
      App.Sound.frost();
      spawnParticles(body.cx, body.cy - 20, 'star', '#48DBFB', 10);
    } else {
      App.Sound.chomp();
      spawnParticles(body.cx, body.cy - 15, 'heart', ing.color, 6);
    }

    vibrateLight();
    syncVarietyForBody(body);
    updateOrderUI();
  }

  function launchFoodToTarget(ingId, startX, startY) {
    if (bodies.length === 0) return;
    // 找距离最近的团子
    var target = bodies[0];
    var bestD = 1e9;
    for (var i = 0; i < bodies.length; i++) {
      var dx = bodies[i].cx - startX;
      var dy = bodies[i].cy - startY;
      var d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; target = bodies[i]; }
    }
    target.setExpr('eat_ready', 0.55);
    flyingFoods.push({
      ingId: ingId,
      x: startX,
      y: startY,
      target: target,
      t: 0,
      dur: 0.28,
      sx: startX,
      sy: startY
    });
  }

  function initShopRound() {
    currentOrder = App.Data.getLevelConfig(state.level);
    var r = Math.min(82, Math.max(62, stageW * 0.21));
    var b = new App.Physics.MochiBody({
      x: stageW * 0.5,
      y: plateY - r - 24,
      radius: r,
      varietyId: 'plain'
    });
    bodies = [b];
    flyingFoods = [];
    renderOrderHeader();
    updateOrderUI();
    updateTopHud();
  }

  function initSandboxMode() {
    bodies = [];
    flyingFoods = [];
    var unlockedIds = Object.keys(state.unlocked);
    if (unlockedIds.length === 0) unlockedIds = ['plain'];
    var count = Math.min(5, Math.max(3, unlockedIds.length));
    for (var i = 0; i < count; i++) {
      var vid = unlockedIds[i % unlockedIds.length];
      var r = Math.min(58, Math.max(46, stageW * 0.145));
      var x = stageW * (0.22 + (i % 3) * 0.28) + (Math.random() - 0.5) * 16;
      var y = plateY - r - 40 - Math.floor(i / 3) * 110;
      var mb = new App.Physics.MochiBody({ x: x, y: y, radius: r, varietyId: vid });
      mb.mood = 80;
      bodies.push(mb);
    }
    updateTopHud();
  }

  function switchMode(mode) {
    state.mode = mode;
    var tabShop = $('tab-shop');
    var tabSand = $('tab-sandbox');
    var orderCard = $('order-card');
    var sandBar = $('sandbox-bar');
    if (tabShop) tabShop.classList.toggle('active', mode === 'shop');
    if (tabSand) tabSand.classList.toggle('active', mode === 'sandbox');
    if (orderCard) orderCard.style.display = mode === 'shop' ? 'block' : 'none';
    if (sandBar) sandBar.style.display = mode === 'sandbox' ? 'flex' : 'none';

    if (mode === 'shop') {
      initShopRound();
    } else {
      initSandboxMode();
    }
    resizeStage();
  }

  function checkOrderStatus() {
    if (!currentOrder || bodies.length === 0) return { flavorOk: false, bounceOk: false, stretchOk: false, moodOk: false, ready: false, stars: 0 };
    var b = bodies[0];
    var flavorOk = true;
    for (var i = 0; i < currentOrder.reqIng.length; i++) {
      if (b.eaten.indexOf(currentOrder.reqIng[i]) === -1) {
        flavorOk = false;
        break;
      }
    }
    var bounceOk = currentOrder.bounce <= 0 || b.bounce >= currentOrder.bounce;
    var stretchOk = currentOrder.stretch <= 0 || b.stretch >= currentOrder.stretch;
    var moodOk = currentOrder.mood <= 0 || b.mood >= currentOrder.mood;

    var metCount = (bounceOk ? 1 : 0) + (stretchOk ? 1 : 0) + (moodOk ? 1 : 0);
    var ready = flavorOk && metCount >= 1;
    var stars = 0;
    if (flavorOk) {
      if (bounceOk && stretchOk && moodOk) stars = 3;
      else if (metCount >= 2) stars = 2;
      else if (metCount >= 1) stars = 1;
    }
    return {
      flavorOk: flavorOk,
      bounceOk: bounceOk,
      stretchOk: stretchOk,
      moodOk: moodOk,
      ready: ready,
      allMet: flavorOk && bounceOk && stretchOk && moodOk,
      stars: stars
    };
  }

  function renderOrderHeader() {
    if (!currentOrder) return;
    var av = $('order-avatar');
    if (av) App.Renderer.drawCustomerAvatar(av, currentOrder.customer);

    var custName = '小顾客';
    for (var i = 0; i < App.Data.CUSTOMERS.length; i++) {
      if (App.Data.CUSTOMERS[i].id === currentOrder.customer) {
        custName = App.Data.CUSTOMERS[i].name;
        break;
      }
    }
    $('order-title').textContent = '第 ' + currentOrder.lv + ' 关 · ' + custName + '「' + currentOrder.title + '」';
    $('order-tip').textContent = currentOrder.tip;

    // 所需口味胶囊
    var wrap = $('order-flavors');
    wrap.innerHTML = '';
    for (var k = 0; k < currentOrder.reqIng.length; k++) {
      var ing = App.Data.ING_MAP[currentOrder.reqIng[k]];
      if (!ing) continue;
      var chip = document.createElement('span');
      chip.className = 'flavor-chip';
      chip.dataset.ing = ing.id;
      chip.style.borderColor = ing.color;
      chip.style.color = ing.deep;
      chip.textContent = ing.name;
      wrap.appendChild(chip);
    }
  }

  function updateOrderUI() {
    if (state.mode !== 'shop' || !currentOrder || bodies.length === 0) return;
    var b = bodies[0];
    var st = checkOrderStatus();

    // 口味胶囊完成态
    var chips = $('order-flavors').querySelectorAll('.flavor-chip');
    for (var i = 0; i < chips.length; i++) {
      var id = chips[i].dataset.ing;
      var done = b.eaten.indexOf(id) !== -1;
      chips[i].classList.toggle('done', done);
    }

    function setBar(barId, txtId, val, target, label) {
      var row = $(barId + '-row');
      if (target <= 0) {
        if (row) row.style.display = 'none';
        return;
      }
      if (row) row.style.display = 'flex';
      var pct = Math.min(100, Math.round((val / target) * 100));
      $(barId).style.width = pct + '%';
      $(txtId).textContent = label + ' ' + Math.round(val) + '/' + target;
      $(txtId).classList.toggle('ok', val >= target);
    }

    setBar('bar-bounce', 'txt-bounce', b.bounce, currentOrder.bounce, 'Q弹');
    setBar('bar-stretch', 'txt-stretch', b.stretch, currentOrder.stretch, '拉丝');
    setBar('bar-mood', 'txt-mood', b.mood, currentOrder.mood, '开心');

    var btnServe = $('btn-serve');
    if (btnServe) {
      btnServe.disabled = !st.ready;
      btnServe.classList.toggle('ready', st.allMet);
      btnServe.textContent = st.allMet ? '完美出餐' : (st.ready ? '提前出餐' : '调配中');
    }
  }

  function updateTopHud() {
    $('hud-coins').textContent = state.coins;
    $('hud-level').textContent = '第 ' + state.level + ' 关';
    var unlockedCount = Object.keys(state.unlocked).length;
    $('hud-dex').textContent = unlockedCount + '/' + App.Data.VARIETIES.length;
    var soundBtn = $('btn-sound');
    if (soundBtn) soundBtn.textContent = state.muted ? '静音' : '音效';
    var giftBtn = $('btn-follow-gift');
    if (giftBtn) {
      giftBtn.classList.toggle('claimed', !!state.followGiftClaimed);
      giftBtn.textContent = state.followGiftClaimed ? '独角兽已领' : '关注领限定';
    }
    var shopBtn = $('btn-shop-follow');
    if (shopBtn) {
      shopBtn.classList.toggle('claimed', !!state.followGiftClaimed);
      shopBtn.textContent = state.followGiftClaimed ? '已领取' : '立即领取';
    }
    var recCard = $('receipt-follow-card');
    if (recCard) {
      recCard.style.display = state.followGiftClaimed ? 'none' : 'flex';
    }
  }

  function serveOrder() {
    if (state.mode !== 'shop' || bodies.length === 0) return;
    var st = checkOrderStatus();
    if (!st.ready) {
      showToast('先喂齐所需口味并捏一捏团子吧');
      return;
    }
    var b = bodies[0];
    syncVarietyForBody(b);

    var boxMul = 1 + state.upgrades.box * 0.25;
    var starMul = st.stars === 3 ? 1.25 : (st.stars === 2 ? 1.0 : 0.75);
    var earned = Math.round(currentOrder.reward * boxMul * starMul);

    state.coins += earned;
    state.totalServed += 1;
    var finishedLv = state.level;
    state.level += 1;
    saveProgress();
    submitMochiRankScore();

    App.Sound.serve();
    spawnParticles(stageW * 0.5, stageH * 0.4, 'star', '#FFD43B', 18);
    spawnParticles(stageW * 0.5, stageH * 0.4, 'heart', '#FF5C8D', 10);

    // 弹出结算 & 体检小票
    openReceiptModal(b, finishedLv, st.stars, earned, true);
    updateTopHud();

    // 第 1 单通关后即可弹出保守高口碑关注轻浮条（老粉自动静默跳过）
    if (state.totalServed >= 1 && !state.followGiftClaimed) {
      maybeShowFollowBar();
    }
  }

  function openReceiptModal(body, lvNum, stars, earned, isResult) {
    var modal = $('modal-receipt');
    var c = $('receipt-canvas');
    App.Renderer.renderReceiptCard(c, body, lvNum, stars || 3);
    var vObj = App.Data.VARIETY_MAP[body.varietyId] || App.Data.VARIETY_MAP.plain;
    lastReceiptMeta = {
      varietyName: vObj.name,
      bounce: Math.round(body.bounce),
      stretch: Math.round(body.stretch),
      mood: Math.round(body.mood),
      lv: lvNum
    };

    var title = $('receipt-title');
    var rewardEl = $('receipt-reward');
    var nextBtn = $('btn-next-level');
    if (isResult) {
      var starText = stars === 3 ? '三星完美出餐' : (stars === 2 ? '二星好评出餐' : '一星顺利出餐');
      title.textContent = starText;
      rewardEl.textContent = '获得糯米币 +' + earned;
      rewardEl.style.display = 'block';
      nextBtn.style.display = 'inline-block';
    } else {
      title.textContent = '团子体检小票（可截屏晒图）';
      rewardEl.style.display = 'none';
      nextBtn.style.display = 'none';
    }
    modal.classList.add('open');
  }

  function openDexModal() {
    var grid = $('dex-grid');
    grid.innerHTML = '';
    var list = App.Data.VARIETIES;
    var unlockedNum = 0;
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      var isUnlocked = !!state.unlocked[v.id];
      if (isUnlocked) unlockedNum++;

      var card = document.createElement('div');
      var isFollowSpecial = v.special === 'follow_gift' && !isUnlocked;
      card.className = 'dex-card' + (isUnlocked ? '' : ' locked') + (isFollowSpecial ? ' follow-special' : '');

      var cv = document.createElement('canvas');
      cv.width = 96;
      cv.height = 96;
      cv.className = 'dex-thumb';
      App.Renderer.drawVarietyPreview(cv, v.id, !isUnlocked && !isFollowSpecial);
      card.appendChild(cv);

      var badge = document.createElement('div');
      badge.className = 'dex-rarity';
      badge.textContent = v.rarity;
      card.appendChild(badge);

      var nm = document.createElement('div');
      nm.className = 'dex-name';
      nm.textContent = (isUnlocked || isFollowSpecial) ? v.name : '未解锁团子';
      card.appendChild(nm);

      var ht = document.createElement('div');
      ht.className = 'dex-hint';
      ht.textContent = isUnlocked ? v.desc : (isFollowSpecial ? '点此关注 Alex 游戏百宝箱 免费领' : v.hint);
      card.appendChild(ht);

      if (isFollowSpecial) {
        card.onclick = function () {
          $('modal-dex').classList.remove('open');
          openGiftModal();
        };
      }

      grid.appendChild(card);
    }
    $('dex-summary').textContent = '已收集 ' + unlockedNum + ' / ' + list.length + ' 种果冻团子';
    $('modal-dex').classList.add('open');
  }

  function openShopModal() {
    var listEl = $('upgrade-list');
    listEl.innerHTML = '';
    var ups = App.Data.UPGRADES;
    for (var i = 0; i < ups.length; i++) {
      (function (u) {
        var lv = state.upgrades[u.id] || 0;
        var maxed = lv >= u.maxLv;
        var cost = u.baseCost + lv * u.costStep;

        var row = document.createElement('div');
        row.className = 'up-row';

        var info = document.createElement('div');
        info.className = 'up-info';
        info.innerHTML =
          '<div class="up-title">' + u.name + ' <span class="up-lv">Lv.' + lv + '/' + u.maxLv + '</span></div>' +
          '<div class="up-desc">' + u.desc + '（' + u.effectText(lv) + '）</div>';
        row.appendChild(info);

        var btn = document.createElement('button');
        btn.className = 'up-btn' + (maxed ? ' maxed' : '');
        btn.disabled = maxed || state.coins < cost;
        btn.textContent = maxed ? '已满级' : (cost + ' 币');
        btn.onclick = function () {
          if (maxed || state.coins < cost) return;
          state.coins -= cost;
          state.upgrades[u.id] = lv + 1;
          saveProgress();
          App.Sound.coin();
          updateTopHud();
          openShopModal();
          showToast(u.name + ' 升至 Lv.' + (lv + 1));
        };
        row.appendChild(btn);
        listEl.appendChild(row);
      })(ups[i]);
    }

    // 主题皮肤区
    var themeEl = $('theme-list');
    themeEl.innerHTML = '';
    var themes = App.Data.THEMES;
    for (var t = 0; t < themes.length; t++) {
      (function (th) {
        var owned = !!state.themesOwned[th.id];
        var active = state.activeTheme === th.id;
        var item = document.createElement('button');
        item.className = 'theme-chip' + (active ? ' active' : '');
        item.style.background = th.bgMid;
        item.style.borderColor = active ? th.accent : th.tableEdge;
        item.textContent = th.name + (active ? '（使用中）' : (owned ? '（切换）' : '（' + th.cost + '币）'));
        item.onclick = function () {
          if (!owned) {
            if (state.coins < th.cost) {
              showToast('糯米币不足，多完成几单吧');
              return;
            }
            state.coins -= th.cost;
            state.themesOwned[th.id] = true;
            App.Sound.coin();
          }
          state.activeTheme = th.id;
          saveProgress();
          updateTopHud();
          openShopModal();
          showToast('已切换主题：' + th.name);
        };
        themeEl.appendChild(item);
      })(themes[t]);
    }

    $('modal-shop').classList.add('open');
  }

  function maybeShowFollowBar() {
    if (followShownThisSession) return;
    try {
      var lastTs = Number(localStorage.getItem(FOLLOW_KEY) || 0);
      if (Date.now() - lastTs < 24 * 3600 * 1000) return;
    } catch (e) {}

    return;
  }

  function grantFollowGift() {
    if (state.followGiftClaimed) {
      showToast('限定独角兽团已领取，可在游乐场和图鉴查看');
      return;
    }
    state.followGiftClaimed = true;
    state.coins += 300;
    state.unlocked.unicorn_star = true;
    saveProgress();
    App.Sound.unlockNew();
    updateTopHud();

    // 立即在游乐场投放一颗，或在甜品铺弹出庆祝粒子
    if (state.mode === 'sandbox') {
      var r = Math.min(58, Math.max(46, stageW * 0.145));
      bodies.push(new App.Physics.MochiBody({ x: stageW * 0.5, y: 70, radius: r, varietyId: 'unicorn_star' }));
    }
    spawnParticles(stageW * 0.5, stageH * 0.35, 'star', '#FFD43B', 20);
    spawnParticles(stageW * 0.5, stageH * 0.35, 'heart', '#FF5C8D', 12);
    $('modal-gift').classList.remove('open');
    showToast('已免费领取星钻独角兽团 + 300 糯米币，点右上角「···」关注主页看更多新作');
  }

  function openGiftModal() {
    var cv = $('gift-unicorn-canvas');
    if (cv) App.Renderer.drawVarietyPreview(cv, 'unicorn_star', false);
    var btn = $('btn-claim-follow-gift');
    if (btn) {
      btn.textContent = state.followGiftClaimed ? '已领取限定大礼' : '免费领取限定大礼';
      btn.disabled = !!state.followGiftClaimed;
    }
    $('modal-gift').classList.add('open');
  }

  function triggerFollowAuthor(withGift) {
    var bar = $('follow-bar');
    if (bar) bar.classList.remove('show');
    if (withGift || !state.followGiftClaimed) {
      grantFollowGift();
    } else {
      showToast('已免费领取，点右上角「···」关注主页看更多新作');
    }
  }

  function buildIngredientTray() {
    var tray = $('ing-tray');
    tray.innerHTML = '';
    var list = App.Data.INGREDIENTS;
    for (var i = 0; i < list.length; i++) {
      (function (ing) {
        var btn = document.createElement('div');
        btn.className = 'ing-item';
        btn.dataset.ing = ing.id;

        var ic = document.createElement('canvas');
        ic.width = 64;
        ic.height = 64;
        ic.className = 'ing-canvas';
        App.Renderer.drawIngredientIcon(ic.getContext('2d'), ing.id, 32, 32, 56);
        btn.appendChild(ic);

        var lb = document.createElement('div');
        lb.className = 'ing-label';
        lb.textContent = ing.name;
        btn.appendChild(lb);

        // 支持点击直接喂食，也支持按住拖到团子嘴边
        btn.addEventListener('pointerdown', function (ev) {
          ev.preventDefault();
          App.Sound.unlock();
          var rect = canvas.getBoundingClientRect();
          draggingFood.active = true;
          draggingFood.ingId = ing.id;
          draggingFood.startClientX = ev.clientX;
          draggingFood.startClientY = ev.clientY;
          draggingFood.x = ev.clientX - rect.left;
          draggingFood.y = ev.clientY - rect.top;
          draggingFood.moved = false;
        });

        tray.appendChild(btn);
      })(list[i]);
    }
  }

  function getStagePos(ev) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top
    };
  }

  function onStagePointerDown(ev) {
    ev.preventDefault();
    App.Sound.unlock();
    var pt = getStagePos(ev);

    // 找命中的团子
    var hit = null;
    for (var i = bodies.length - 1; i >= 0; i--) {
      if (bodies[i].containsPoint(pt.x, pt.y, 14)) {
        hit = bodies[i];
        break;
      }
    }
    if (!hit) return;

    // 找最近的质点用于精准拉扯
    var bestIdx = 0;
    var bestD = 1e9;
    for (var k = 0; k < hit.nodes.length; k++) {
      var dx = hit.nodes[k].x - pt.x;
      var dy = hit.nodes[k].y - pt.y;
      var d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; bestIdx = k; }
    }

    drag.active = true;
    drag.body = hit;
    drag.nodeIndex = bestIdx;
    drag.x = pt.x;
    drag.y = pt.y;
    drag.startX = pt.x;
    drag.startY = pt.y;
    drag.lastX = pt.x;
    drag.lastY = pt.y;
    drag.vx = 0;
    drag.vy = 0;
    drag.movedDist = 0;
    drag.kneadAcc = 0;
    drag.startTime = performance.now();

    hit.pokeAt(pt.x, pt.y, 1.0);
    hit.rapidPoke += 1;
    hit.rapidPokeTimer = 1.4;
    if (hit.rapidPoke >= 6) {
      hit.setExpr('angry', 1.3);
      spawnParticles(hit.cx, hit.cy - hit.radius, 'text', '#FF4757', 1, '别戳啦');
    } else {
      hit.setExpr('shy', 0.55);
    }

    var flourMul = 1 + state.upgrades.flour * 0.2;
    hit.bounce = Math.min(100, hit.bounce + 4.5 * flourMul);
    App.Sound.poke();
    vibrateLight();
    spawnParticles(pt.x, pt.y, 'dot', '#FFFFFF', 5);
    syncVarietyForBody(hit);
    updateOrderUI();
  }

  function onGlobalPointerMove(ev) {
    if (draggingFood.active) {
      var rect = canvas.getBoundingClientRect();
      draggingFood.x = ev.clientX - rect.left;
      draggingFood.y = ev.clientY - rect.top;
      if (Math.hypot(ev.clientX - draggingFood.startClientX, ev.clientY - draggingFood.startClientY) > 10) {
        draggingFood.moved = true;
      }
      // 团子盯着食物张大嘴
      for (var i = 0; i < bodies.length; i++) {
        var b = bodies[i];
        b.lookX = (draggingFood.x - b.cx) * 0.08;
        b.lookY = (draggingFood.y - b.cy) * 0.08;
        var dist = Math.hypot(draggingFood.x - b.cx, draggingFood.y - b.cy);
        if (dist < b.radius * 1.9) {
          b.setExpr('eat_ready', 0.35);
        }
      }
      return;
    }

    if (!drag.active || !drag.body) return;
    var pt = getStagePos(ev);
    var dx = pt.x - drag.lastX;
    var dy = pt.y - drag.lastY;
    drag.vx = drag.vx * 0.5 + dx * 0.5;
    drag.vy = drag.vy * 0.5 + dy * 0.5;
    var stepDist = Math.hypot(dx, dy);
    drag.movedDist += stepDist;
    drag.x = pt.x;
    drag.y = pt.y;
    drag.lastX = pt.x;
    drag.lastY = pt.y;

    var body = drag.body;
    body.lookX = (pt.x - body.cx) * 0.08;
    body.lookY = (pt.y - body.cy) * 0.08;

    // 判定拉丝形变（按住团子往外拽长，轻松触发并飘字反馈）
    var ratio = body.getStretchRatio();
    if (ratio > 1.15) {
      var malletMul = 1 + state.upgrades.mallet * 0.22;
      var beforeS = body.stretch;
      body.stretch = Math.min(100, body.stretch + (ratio - 1.12) * 2.4 * malletMul * body.phys.stretch);
      if (Math.floor(body.stretch / 18) > Math.floor(beforeS / 18)) {
        spawnParticles(body.cx, body.cy - body.radius * 0.65, 'text', '#F59E0B', 1, '拉丝UP');
      }
    }

    // 判定揉头顺毛（轻柔来回移动）
    if (stepDist > 1.5 && stepDist < 22) {
      drag.kneadAcc += stepDist;
      if (drag.kneadAcc > 46) {
        drag.kneadAcc = 0;
        var sugarMul = 1 + state.upgrades.sugar * 0.22;
        body.mood = Math.min(100, body.mood + 6.5 * sugarMul);
        body.setExpr('happy', 0.9);
        App.Sound.purr();
        spawnParticles(body.cx + (Math.random() - 0.5) * 40, body.cy - body.radius * 0.7, 'heart', '#FF5C8D', 2);
      }
    }

    syncVarietyForBody(body);
    updateOrderUI();
  }

  function onGlobalPointerUp(ev) {
    if (draggingFood.active) {
      var ingId = draggingFood.ingId;
      var fx = draggingFood.x;
      var fy = draggingFood.y;
      var moved = draggingFood.moved;
      draggingFood.active = false;
      draggingFood.ingId = null;

      if (!moved) {
        // 轻点食材：飞向团子自动被吃掉
        launchFoodToTarget(ingId, Math.max(30, Math.min(stageW - 30, fx)), stageH - 18);
      } else {
        // 拖拽松手：若在团子附近直接吃掉，否则飞向最近团子
        var fed = false;
        for (var i = 0; i < bodies.length; i++) {
          if (bodies[i].containsPoint(fx, fy, 42)) {
            feedBody(bodies[i], ingId);
            fed = true;
            break;
          }
        }
        if (!fed && fy < stageH - 10) {
          launchFoodToTarget(ingId, fx, fy);
        }
      }
      return;
    }

    if (!drag.active || !drag.body) return;
    var body = drag.body;
    var ratio = body.getStretchRatio();

    // 甩飞抛掷
    var flingSpeed = Math.hypot(drag.vx, drag.vy);
    if (flingSpeed > 7.5) {
      body.impulse(drag.vx * 1.15, drag.vy * 1.15);
      body.flingCount += 1;
      body.setExpr('dizzy', 1.2);
      var flourMul = 1 + state.upgrades.flour * 0.2;
      body.bounce = Math.min(100, body.bounce + 10 * flourMul);
      App.Sound.snap();
      spawnParticles(body.cx, body.cy, 'star', '#FFD43B', 6);
    } else if (ratio > 1.28) {
      App.Sound.snap();
      body.setExpr('dizzy', 0.8);
    }

    drag.active = false;
    drag.body = null;
    syncVarietyForBody(body);
    updateOrderUI();
  }

  function onWallHit(body, strength) {
    if (strength > 5.5) {
      var flourMul = 1 + state.upgrades.flour * 0.2;
      body.bounce = Math.min(100, body.bounce + Math.min(14, strength * 0.9) * flourMul);
      App.Sound.bounce(strength / 18);
      if (strength > 11) {
        body.setExpr('dizzy', 0.9);
        spawnParticles(body.cx, body.cy, 'star', '#FFE066', 4);
      }
      syncVarietyForBody(body);
      updateOrderUI();
    }
  }

  function stepFrame(dt) {
    timeSec += dt;
    var bounds = {
      left: 16,
      right: stageW - 16,
      top: 16,
      bottom: plateY + 8
    };

    for (var i = 0; i < bodies.length; i++) {
      bodies[i].step(dt, bounds, drag, onWallHit);
    }
    if (bodies.length > 1) {
      App.Physics.resolvePairCollisions(bodies);
    }

    // 飞行食材更新
    for (var f = flyingFoods.length - 1; f >= 0; f--) {
      var ff = flyingFoods[f];
      ff.t += dt;
      var p = Math.min(1, ff.t / ff.dur);
      var ease = 1 - Math.pow(1 - p, 3);
      ff.x = ff.sx + (ff.target.cx - ff.sx) * ease;
      ff.y = ff.sy + (ff.target.cy - ff.sy) * ease - Math.sin(p * Math.PI) * 58;
      if (p >= 1) {
        feedBody(ff.target, ff.ingId);
        flyingFoods.splice(f, 1);
      }
    }

    // 粒子更新
    for (var k = particles.length - 1; k >= 0; k--) {
      var pt = particles[k];
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.kind !== 'text') pt.vy += 180 * dt;
      pt.rot += dt * 3;
      if (pt.life <= 0) particles.splice(k, 1);
    }
  }

  function renderFrame() {
    ctx.clearRect(0, 0, stageW, stageH);
    App.Renderer.drawStageBackground(ctx, stageW, stageH, getActiveTheme(), plateY, timeSec);

    for (var i = 0; i < bodies.length; i++) {
      App.Renderer.drawMochi(ctx, bodies[i], plateY, timeSec);
    }

    // 飞行中的食材
    for (var f = 0; f < flyingFoods.length; f++) {
      App.Renderer.drawIngredientIcon(ctx, flyingFoods[f].ingId, flyingFoods[f].x, flyingFoods[f].y, 44);
    }

    // 正在拖拽的食材
    if (draggingFood.active && draggingFood.ingId) {
      App.Renderer.drawIngredientIcon(ctx, draggingFood.ingId, draggingFood.x, draggingFood.y - 18, 52);
    }

    App.Renderer.drawParticles(ctx, particles);
  }

  function loop(ts) {
    if (!running) return;
    if (!lastTs) lastTs = ts;
    var dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    stepFrame(dt);
    renderFrame();
    root.requestAnimationFrame(loop);
  }

  function resizeStage() {
    if (!canvas) return;
    var wrap = $('stage-wrap');
    var rect = wrap.getBoundingClientRect();
    stageW = Math.max(260, Math.floor(rect.width));
    stageH = Math.max(240, Math.floor(rect.height));
    dpr = Math.min(2, root.devicePixelRatio || 1);
    canvas.width = Math.floor(stageW * dpr);
    canvas.height = Math.floor(stageH * dpr);
    ctx = canvas.getContext('2d', { colorSpace: 'srgb' }) || canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    plateY = Math.floor(stageH * 0.8);

    // 保持团子在视野内
    for (var i = 0; i < bodies.length; i++) {
      var b = bodies[i];
      if (b.cx < 40 || b.cx > stageW - 40) b.cx = stageW * 0.5;
      if (b.cy > plateY) b.cy = plateY - b.radius;
    }
  }

  function bindUI() {
    canvas.addEventListener('pointerdown', onStagePointerDown);
    root.addEventListener('pointermove', onGlobalPointerMove);
    root.addEventListener('pointerup', onGlobalPointerUp);
    root.addEventListener('pointercancel', onGlobalPointerUp);
    root.addEventListener('resize', resizeStage);

    $('tab-shop').onclick = function () { App.Sound.unlock(); switchMode('shop'); };
    $('tab-sandbox').onclick = function () { App.Sound.unlock(); switchMode('sandbox'); };
    $('btn-dex').onclick = function () { App.Sound.unlock(); openDexModal(); };
    $('btn-upgrade').onclick = function () { App.Sound.unlock(); openShopModal(); };
    $('btn-serve').onclick = function () { App.Sound.unlock(); serveOrder(); };

    $('btn-sound').onclick = function () {
      state.muted = !state.muted;
      App.Sound.setMuted(state.muted);
      if (!state.muted) App.Sound.unlock();
      saveProgress();
      updateTopHud();
    };

    $('btn-reset-mochi').onclick = function () {
      App.Sound.unlock();
      if (state.mode === 'shop' && bodies[0]) {
        bodies[0].resetAt(stageW * 0.5, plateY - bodies[0].radius - 20);
        App.Sound.poke();
        updateOrderUI();
        showToast('换了一颗新鲜白团子');
      } else if (state.mode === 'sandbox') {
        initSandboxMode();
        showToast('已重新投放团子们');
      }
    };

    $('btn-receipt').onclick = function () {
      App.Sound.unlock();
      if (bodies[0]) openReceiptModal(bodies[0], state.level, 3, 0, false);
    };

    $('btn-sand-add').onclick = function () {
      App.Sound.unlock();
      if (bodies.length >= 6) {
        showToast('盘子里最多放 6 只团子哦');
        return;
      }
      var ids = Object.keys(state.unlocked);
      var pick = ids[Math.floor(Math.random() * ids.length)] || 'plain';
      var r = Math.min(56, Math.max(44, stageW * 0.14));
      var nb = new App.Physics.MochiBody({
        x: stageW * (0.25 + Math.random() * 0.5),
        y: 60,
        radius: r,
        varietyId: pick
      });
      bodies.push(nb);
      App.Sound.poke();
    };

    $('btn-sand-bounce').onclick = function () {
      App.Sound.unlock();
      for (var i = 0; i < bodies.length; i++) {
        bodies[i].impulse((Math.random() - 0.5) * 14, -(13 + Math.random() * 6));
        bodies[i].setExpr('happy', 1.0);
      }
      App.Sound.snap();
    };

    $('btn-next-level').onclick = function () {
      $('modal-receipt').classList.remove('open');
      initShopRound();
    };

    // 通用关闭弹窗
    var closeBtns = document.querySelectorAll('[data-close]');
    for (var i = 0; i < closeBtns.length; i++) {
      closeBtns[i].onclick = function () {
        var target = this.getAttribute('data-close');
        var el = $(target);
        if (el) el.classList.remove('open');
      };
    }

    var followBtn = $('btn-follow-go');
    if (followBtn) followBtn.onclick = function () { App.Sound.unlock(); triggerFollowAuthor(true); };
    var followClose = $('btn-follow-close');
    if (followClose) followClose.onclick = function () { $('follow-bar').classList.remove('show'); };

    var giftOpenBtn = $('btn-follow-gift');
    if (giftOpenBtn) giftOpenBtn.onclick = function () { App.Sound.unlock(); openGiftModal(); };
    var claimBtn = $('btn-claim-follow-gift');
    if (claimBtn) claimBtn.onclick = function () { App.Sound.unlock(); triggerFollowAuthor(true); };
    var shopFollowBtn = $('btn-shop-follow');
    if (shopFollowBtn) shopFollowBtn.onclick = function () { App.Sound.unlock(); openGiftModal(); };
    var receiptFollowBtn = $('btn-receipt-follow');
    if (receiptFollowBtn) receiptFollowBtn.onclick = function () { App.Sound.unlock(); triggerFollowAuthor(true); };
    var saveRecBtn = $('btn-save-receipt');
    if (saveRecBtn) saveRecBtn.onclick = function () { App.Sound.unlock(); saveReceiptImage(); };
    var postRecBtn = $('btn-post-receipt');
    if (postRecBtn) postRecBtn.onclick = function () { App.Sound.unlock(); postReceiptNote(); };
    var recordBtn = $('btn-record');
    if (recordBtn) recordBtn.onclick = function () { App.Sound.unlock(); toggleRecord(); };
    var rankBtn = $('btn-rank');
    if (rankBtn) rankBtn.onclick = function () { App.Sound.unlock(); openRankModal(); };
    var rDay = $('rank-tab-day');
    if (rDay) rDay.onclick = function () { App.Sound.unlock(); loadRankData('day'); };
    var rAll = $('rank-tab-all');
    if (rAll) rAll.onclick = function () { App.Sound.unlock(); loadRankData('all'); };
    var rSave = $('btn-save-rank');
    if (rSave) rSave.onclick = function () { App.Sound.unlock(); exportRankPoster('save'); };
    var rPost = $('btn-post-rank');
    if (rPost) rPost.onclick = function () { App.Sound.unlock(); exportRankPoster('post'); };
    var rFollow = $('btn-rank-follow');
    if (rFollow) rFollow.onclick = function () { App.Sound.unlock(); triggerFollowAuthor(true); };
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

  function writeTempFile(mt, dataUrl, suffix) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var ok = function (r) { if (!done) { done = true; resolve(r); } };
      var fail = function (e) { if (!done) { done = true; reject(e); } };
      try {
        var req = { data: dataUrl, suffix: suffix || '.png', success: ok, fail: fail };
        var ret = mt.writeTempFile(req);
        if (ret && typeof ret.then === 'function') ret.then(ok, fail);
      } catch (err) { fail(err); }
    });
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

  function saveReceiptImage() {
    var c = $('receipt-canvas');
    if (!c) return;
    var url = c.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;
    if (mt && typeof mt.saveImageToPhotosAlbum === 'function' && typeof mt.writeTempFile === 'function') {
      var p = '';
      showToast('正在保存小票到相册…');
      writeTempFile(mt, url, '.png').then(function (r) {
        p = (r && (r.filePath || r.tempFilePath)) || '';
        if (!p) throw new Error('no-temp-file');
        return mt.saveImageToPhotosAlbum({ filePath: p });
      }).then(function () {
        cleanupTempFile(mt, p);
        showToast('团子小票已保存到相册');
      }, function () {
        cleanupTempFile(mt, p);
        showToast('保存失败，可以直接手机截屏哦');
      });
      return;
    }
    downloadDataUrl(url, '软糯团子小票-' + lastReceiptMeta.varietyName + '.png');
  }

  function postReceiptNote() {
    var c = $('receipt-canvas');
    if (!c) return;
    var url = c.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;
    var m = lastReceiptMeta;
    var title = ('捏出超弹' + m.varietyName + '，一戳就脸红').slice(0, 20);
    var content =
      '#小红书小工具 我在软糯团子铺第 ' + m.lv + ' 关捏出了一颗「' + m.varietyName + '」，' +
      'Q弹指数 ' + m.bounce + ' 分，治愈心情 ' + m.mood + ' 分！戳一下还会 duangduang 晃，太解压了，快叫朋友一起来云捏团子吧。\n\n' +
      '#Alex游戏百宝箱 #软糯团子铺 #解压小游戏 #休闲小游戏';

    if (!mt || typeof mt.postNote !== 'function') {
      showToast('已生成高清小票，保存后可直接发小红书');
      downloadDataUrl(url, '软糯团子小票-' + m.varietyName + '.png');
      return;
    }

    function callPost(imgRef, cleanupPath) {
      return Promise.resolve(mt.postNote({
        title: title,
        content: content,
        pageType: 'photo_publish',
        mediaInfo: { image_resources: [{ url: imgRef }] }
      })).then(function () {
        showToast('即将打开图文发布页');
        if (cleanupPath) {
          setTimeout(function () { cleanupTempFile(mt, cleanupPath); }, 15000);
        }
      });
    }

    showToast('正在准备图文笔记…');
    if (typeof mt.writeTempFile === 'function') {
      var writtenPath = '';
      writeTempFile(mt, url, '.png').then(function (r) {
        writtenPath = (r && (r.filePath || r.tempFilePath)) || '';
        if (!writtenPath) throw new Error('no-img-file');
        return callPost(writtenPath, writtenPath);
      }).catch(function () {
        if (writtenPath) cleanupTempFile(mt, writtenPath);
        // 临时路径失败时降级直传 DataURL（与 tidy-desk 一致）
        return callPost(url, '').catch(function () {
          if (typeof mt.share === 'function') {
            try { mt.share({ type: 'image', image_resource: url }); return; } catch (e) {}
          }
          showToast('打开发布页失败，可先点保存小票');
        });
      });
    } else {
      callPost(url, '').catch(function () {
        showToast('打开发布页失败，可先点保存小票');
      });
    }
  }

  function recMime() {
    var list = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'];
    if (!root.MediaRecorder || typeof root.MediaRecorder.isTypeSupported !== 'function') return '';
    for (var i = 0; i < list.length; i++) {
      if (root.MediaRecorder.isTypeSupported(list[i])) return list[i];
    }
    return '';
  }

  function setRecBtn(label, active) {
    var btn = $('btn-record');
    if (!btn) return;
    btn.textContent = label;
    btn.classList.toggle('rec-on', !!active);
  }

  function cleanupRecStream() {
    if (recStream && typeof recStream.getTracks === 'function') {
      var tracks = recStream.getTracks();
      for (var i = 0; i < tracks.length; i++) {
        try { tracks[i].stop(); } catch (e) {}
      }
    }
    recStream = null;
    if (App.Sound && typeof App.Sound.disconnectRecordingAudio === 'function') {
      App.Sound.disconnectRecordingAudio();
    }
  }

  function publishRecordedVideo(blob, secs) {
    recBusy = true;
    setRecBtn('处理中', false);
    var mt = root.xhs && root.xhs.miniTool;
    var finish = function (msg) {
      recBusy = false;
      setRecBtn('录屏', false);
      if (msg) showToast(msg);
    };
    if (!mt || typeof mt.writeTempFile !== 'function' || typeof mt.postNote !== 'function') {
      finish('已录制 ' + secs + ' 秒视频');
      try {
        var objUrl = URL.createObjectURL(blob);
        downloadDataUrl(objUrl, '软糯团子铺-' + secs + 's.webm');
        setTimeout(function () { try { URL.revokeObjectURL(objUrl); } catch (e) {} }, 10000);
      } catch (e) {}
      return;
    }
    if (lastTempPath) {
      cleanupTempFile(mt, lastTempPath);
      lastTempPath = '';
    }
    var mainBody = bodies[0];
    var vObj = mainBody && App.Data.VARIETY_MAP[mainBody.varietyId];
    var vName = vObj ? vObj.name : '果冻团子';
    var title = ('这颗' + vName + '也太Q弹了，根本停不下来').slice(0, 20);
    var content =
      '#小红书小工具 录了一段 ' + secs + ' 秒云捏团子实录，一戳就脸红还自带软糯音效，摸鱼解压神器！喜欢的话分享给朋友一起玩吧。\n\n' +
      '#Alex游戏百宝箱 #软糯团子铺 #解压小游戏 #治愈系';

    showToast('正在生成视频笔记…');
    var fr = new FileReader();
    fr.onerror = function () { finish('视频读取失败'); };
    fr.onloadend = function () {
      if (!fr.result) { finish('视频转码失败'); return; }
      var writtenPath = '';
      writeTempFile(mt, fr.result, '.mp4').then(function (r) {
        writtenPath = (r && (r.filePath || r.tempFilePath)) || '';
        if (!writtenPath) throw new Error('no-video-file');
        lastTempPath = writtenPath;
        return mt.postNote({
          title: title,
          content: content,
          pageType: 'video_publish',
          mediaInfo: { video_resources: { video_url: writtenPath } }
        });
      }).then(function () {
        finish('即将打开视频发布页');
        var fp = writtenPath;
        setTimeout(function () {
          cleanupTempFile(mt, fp);
          if (lastTempPath === fp) lastTempPath = '';
        }, 15000);
      }, function () {
        if (writtenPath) cleanupTempFile(mt, writtenPath);
        finish('视频发布失败，请重试');
      });
    };
    fr.readAsDataURL(blob);
  }

  function stopRecord() {
    if (recTimer) { clearTimeout(recTimer); recTimer = null; }
    if (recTickTimer) { clearInterval(recTickTimer); recTickTimer = null; }
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.stop(); } catch (e) {}
    }
  }

  function toggleRecord() {
    if (recBusy) {
      showToast('视频正在处理中，请稍候');
      return;
    }
    if (recorder) {
      stopRecord();
      return;
    }
    if (!canvas || !canvas.captureStream || !root.MediaRecorder) {
      showToast('当前环境暂不支持录屏');
      return;
    }
    try {
      cleanupRecStream();
      var mime = recMime();
      var opts = { videoBitsPerSecond: 1400000, audioBitsPerSecond: 96000 };
      if (mime) opts.mimeType = mime;
      recChunks = [];
      recBytes = 0;

      var stream = canvas.captureStream(30);
      var audioTrack = App.Sound.connectRecordingAudio();
      if (audioTrack) {
        try { stream.addTrack(audioTrack); } catch (e) {}
      }
      recStream = stream;

      recorder = new MediaRecorder(stream, opts);
      recorder.ondataavailable = function (ev) {
        if (ev.data && ev.data.size) {
          recChunks.push(ev.data);
          recBytes += ev.data.size;
        }
        if (recBytes > 33554432) {
          showToast('视频体积达上限，自动结束录制');
          stopRecord();
        }
      };
      recorder.onstop = function () {
        if (recTimer) { clearTimeout(recTimer); recTimer = null; }
        if (recTickTimer) { clearInterval(recTickTimer); recTickTimer = null; }
        var usedMime = (recorder && recorder.mimeType) || mime || 'video/webm';
        recorder = null;
        cleanupRecStream();
        var secs = Math.max(1, Math.round((Date.now() - recStartAt) / 1000));
        var blob = new Blob(recChunks, { type: usedMime.split(';')[0] });
        if (!blob.size) {
          setRecBtn('录屏', false);
          showToast('未录到有效画面');
          return;
        }
        publishRecordedVideo(blob, secs);
      };
      recorder.start(500);
      recStartAt = Date.now();
      recTimer = setTimeout(stopRecord, 59000);
      setRecBtn('录制 59s', true);
      showToast('开始录屏（最长59秒），录完可直接发笔记分享给朋友');
      recTickTimer = setInterval(function () {
        if (!recorder) return;
        var left = Math.max(0, 59 - Math.floor((Date.now() - recStartAt) / 1000));
        setRecBtn('录制 ' + left + 's', true);
      }, 500);
    } catch (e) {
      recorder = null;
      cleanupRecStream();
      setRecBtn('录屏', false);
      showToast('录屏启动失败');
    }
  }

  function getMochiRankScore() {
    var unlockedNum = Object.keys(state.unlocked).length;
    return Math.max(0, state.totalServed * 120 + (state.level - 1) * 100 + unlockedNum * 60 + Math.floor(state.coins * 0.2));
  }

  function submitMochiRankScore() {
    var sc = getMochiRankScore();
    if (sc <= 0) return;
    if (root.xhsBridge && typeof root.xhsBridge.submitScore === 'function') {
      try { root.xhsBridge.submitScore(sc, 1); } catch (e) {}
    }
  }

  function loadRankData(period) {
    rankPeriod = period || 'day';
    $('rank-tab-day').classList.toggle('active', rankPeriod === 'day');
    $('rank-tab-all').classList.toggle('active', rankPeriod === 'all');
    var listEl = $('rank-list');
    listEl.innerHTML = '<div style="text-align:center;font-size:12px;color:#9A5C78;padding:24px 0;">正在拉取榜单…</div>';
    $('rank-me-bar').textContent = '我的排名：加载中…';
    var promo = $('rank-follow-card');
    if (promo) promo.style.display = state.followGiftClaimed ? 'none' : 'flex';

    var myScore = getMochiRankScore();
    if (myScore > 0) submitMochiRankScore();

    var pList = (root.xhsBridge && typeof root.xhsBridge.getRankList === 'function')
      ? root.xhsBridge.getRankList({ board: 1, period: rankPeriod, limit: 20 })
      : Promise.resolve({ data: [] });
    var pMe = (root.xhsBridge && typeof root.xhsBridge.getMyRank === 'function')
      ? root.xhsBridge.getMyRank({ board: 1, period: rankPeriod })
      : Promise.resolve({ status: 'NO_SCORE', rank: null, score: myScore });
    var pProf = (root.xhsBridge && typeof root.xhsBridge.getUserProfile === 'function')
      ? root.xhsBridge.getUserProfile().catch(function () { return null; })
      : Promise.resolve(null);

    Promise.all([pList, pMe, pProf]).then(function (res) {
      var rawArr = (res[0] && res[0].data) || [];
      var me = res[1] || { rank: null, score: myScore };
      var prof = res[2] || null;
      var myNick = (prof && (prof.nickName || prof.nickname || prof.name)) || '我（当前账号）';
      var showSc = Math.max(myScore, (me && me.score) || 0);

      var merged = [];
      var hasMeInServer = false;
      for (var i = 0; i < rawArr.length; i++) {
        var it = rawArr[i];
        var nm = String(it.nickname || '');
        if (nm.indexOf('本机历史最高纪录') !== -1 || nm.indexOf('挑战记录 #') !== -1) continue;
        if (it.isSelf || nm === myNick) {
          hasMeInServer = true;
          merged.push({ nickname: myNick, score: Math.max(showSc, it.score || 0), isMe: true });
        } else {
          merged.push({ nickname: nm || '甜品店长', score: it.score || 0, isMe: false });
        }
      }
      if (!hasMeInServer) {
        merged.push({ nickname: myNick, score: showSc, isMe: true });
      }
      merged.sort(function (a, b) { return (b.score - a.score) || (b.isMe ? 1 : -1); });

      var myRankNum = 1;
      for (var k = 0; k < merged.length; k++) {
        merged[k].rank = k + 1;
        if (merged[k].isMe) myRankNum = k + 1;
      }
      if (me && me.rank && me.rank > 0 && hasMeInServer) myRankNum = me.rank;

      cachedRankList = merged;
      cachedMyRank = { rank: myRankNum, score: showSc, nickname: myNick };

      listEl.innerHTML = '';
      for (var j = 0; j < merged.length; j++) {
        var item = merged[j];
        var row = document.createElement('div');
        row.className = 'rank-row' + (j === 0 ? ' top1' : '');
        var tag = item.isMe ? '（我）' : '';
        row.innerHTML =
          '<div class="rank-no">NO.' + item.rank + '</div>' +
          '<div class="rank-nick">' + String(item.nickname).replace(/</g, '&lt;') + tag + '</div>' +
          '<div class="rank-score">' + item.score + ' 分</div>';
        listEl.appendChild(row);
      }
      $('rank-me-bar').textContent = myNick + '：第 ' + myRankNum + ' 名  |  厨神分 ' + showSc;
    });
  }

  function openRankModal() {
    $('modal-rank').classList.add('open');
    loadRankData(rankPeriod);
  }

  function exportRankPoster(mode) {
    var cv = $('rank-export-canvas');
    var myScore = getMochiRankScore();
    var pLabel = rankPeriod === 'day' ? '今日甜品榜' : '全国店长总榜';
    var unlockedNum = Object.keys(state.unlocked).length;
    App.Renderer.renderRankCard(cv, pLabel, cachedMyRank, cachedRankList, myScore, state.level, unlockedNum);
    var url = cv.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;

    if (mode === 'save') {
      if (mt && typeof mt.saveImageToPhotosAlbum === 'function' && typeof mt.writeTempFile === 'function') {
        var p = '';
        showToast('正在保存榜单图到相册…');
        writeTempFile(mt, url, '.png').then(function (r) {
          p = (r && (r.filePath || r.tempFilePath)) || '';
          if (!p) throw new Error('no-temp');
          return mt.saveImageToPhotosAlbum({ filePath: p });
        }).then(function () {
          cleanupTempFile(mt, p);
          showToast('榜单战绩图已保存到相册');
        }, function () {
          cleanupTempFile(mt, p);
          showToast('保存失败，可直接手机截屏');
        });
        return;
      }
      downloadDataUrl(url, '软糯团子铺-排行榜.png');
      return;
    }

    var rkTxt = (cachedMyRank && cachedMyRank.rank) ? ('第' + cachedMyRank.rank + '名') : '新晋上榜';
    var title = ('软糯团子铺冲上' + rkTxt + '，快来比比手速').slice(0, 20);
    var content =
      '#小红书小工具 我在软糯团子铺已经闯到第 ' + state.level + ' 关，收集了 ' + unlockedNum + ' 种果冻团子，拿下厨神分 ' + myScore + '（' + rkTxt + '）！' +
      '每颗团子都超 Q 弹会拉丝，快喊朋友一起来挑战甜品店长榜。\n\n' +
      '#Alex游戏百宝箱 #软糯团子铺 #解压小游戏 #休闲小游戏';

    if (!mt || typeof mt.postNote !== 'function') {
      showToast('已生成高清榜单图，保存后可直接发小红书');
      downloadDataUrl(url, '软糯团子铺-排行榜.png');
      return;
    }
    function callPost(imgRef, cleanupPath) {
      return Promise.resolve(mt.postNote({
        title: title,
        content: content,
        pageType: 'photo_publish',
        mediaInfo: { image_resources: [{ url: imgRef }] }
      })).then(function () {
        showToast('即将打开图文发布页');
        if (cleanupPath) setTimeout(function () { cleanupTempFile(mt, cleanupPath); }, 15000);
      });
    }
    showToast('正在准备榜单图文笔记…');
    if (typeof mt.writeTempFile === 'function') {
      var wp = '';
      writeTempFile(mt, url, '.png').then(function (r) {
        wp = (r && (r.filePath || r.tempFilePath)) || '';
        if (!wp) throw new Error('no-img');
        return callPost(wp, wp);
      }).catch(function () {
        if (wp) cleanupTempFile(mt, wp);
        return callPost(url, '').catch(function () { showToast('打开发布页失败，可先保存榜单图'); });
      });
    } else {
      callPost(url, '').catch(function () { showToast('打开发布页失败，可先保存榜单图'); });
    }
  }

  function start() {
    canvas = $('stage');
    buildIngredientTray();
    bindUI();
    loadProgress(function () {
      resizeStage();
      switchMode('shop');
      running = true;
      root.requestAnimationFrame(loop);
    });
  }

  // 供自动化测试脚本只读检查与调用的接口
  App.Game = {
    start: start,
    getState: function () { return state; },
    getBodies: function () { return bodies; },
    stepFrame: stepFrame,
    renderFrame: renderFrame,
    feedMain: function (ingId) { if (bodies[0]) feedBody(bodies[0], ingId); },
    serveOrder: serveOrder,
    switchMode: switchMode
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})(window);
