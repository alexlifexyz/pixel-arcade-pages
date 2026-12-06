(function (root, factory) {
  var Data = root.BeihaiData;
  if (!Data && typeof require === 'function') {
    Data = require('./data.js');
  }
  var api = factory(Data);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.BeihaiEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Data) {
  'use strict';

  var STAGE_W = 393;
  var STAGE_H = 852;
  var TIDE_TOP_Y = 128;
  var TIDE_BOTTOM_Y = 696;
  var ROUND_DURATION = 60.0;
  var FRENZY_SEC = 12.0;
  var WEIGH_DURATION = 0.75;

  var GRID_COLS = [78, 196.5, 315];
  var GRID_ROWS = [204, 330, 456, 580];

  function createRng(seed) {
    var s = (Number(seed) >>> 0) || 20260701;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function cloneToolLevels(src) {
    var out = {
      sand_pump: 1,
      salt_bottle: 1,
      iron_shovel: 1,
      reef_tongs: 1,
      hand_net: 1,
      flashlight: 1
    };
    if (!src) return out;
    for (var k in out) {
      if (Object.prototype.hasOwnProperty.call(out, k) && src[k]) {
        out[k] = Math.max(1, Math.min(5, Number(src[k]) || 1));
      }
    }
    return out;
  }

  function computeTideY(elapsed) {
    var ratio = Math.max(0, Math.min(1, elapsed / ROUND_DURATION));
    return Number((TIDE_TOP_Y + Math.pow(ratio, 1.45) * (TIDE_BOTTOM_Y - TIDE_TOP_Y)).toFixed(2));
  }

  function createEngine(seed, options) {
    options = options || {};
    var rng = createRng(seed);
    var nextSpotId = 1;

    var sceneId = Data.SCENE_MAP[options.sceneId] ? options.sceneId : 'gold_beach';
    var unlockedScenes = Array.isArray(options.unlockedScenes) && options.unlockedScenes.length
      ? options.unlockedScenes.slice()
      : ['gold_beach'];
    if (unlockedScenes.indexOf(sceneId) === -1) unlockedScenes.push(sceneId);

    var state = {
      phase: 'READY_FIRST_TAP',
      sceneId: sceneId,
      unlockedScenes: unlockedScenes,
      walletCoins: Math.max(0, Math.floor(Number(options.coins) || 0)),
      luckScore: Math.max(0, Math.floor(Number(options.luckScore) || 0)),
      elapsed: 0,
      remaining: ROUND_DURATION,
      tideY: TIDE_TOP_Y,
      isFrenzy: false,
      paused: false,
      weighTimer: 0,
      activeTool: 'sand_pump',
      toolLevels: cloneToolLevels(options.toolLevels),
      combo: 0,
      maxCombo: 0,
      pityCounter: 0,
      releaseCount: 0,
      spots: [],
      fleeingTargets: [],
      roamingCrabs: [],
      roamCooldown: 2.2,
      pendingCatch: null,
      bucket: [],
      totalWeightG: 0,
      totalCoins: 0,
      totalRmb: 0,
      haggleUsed: false,
      haggleBonusRate: 0,
      lastSummary: null,
      chargingSpotId: null,
      sweetEmitted: false,
      prevPointerDown: false,
      respawnCooldown: 0
    };

    function pickItemForScene(forceRare) {
      var pool = [];
      for (var i = 0; i < Data.ITEMS.length; i++) {
        var it = Data.ITEMS[i];
        if (it.scenes.indexOf(state.sceneId) === -1) continue;
        if (forceRare && it.rarity !== 'rare' && it.rarity !== 'epic') continue;
        pool.push(it);
      }
      if (!pool.length) {
        for (var j = 0; j < Data.ITEMS.length; j++) {
          if (Data.ITEMS[j].scenes.indexOf(state.sceneId) !== -1) pool.push(Data.ITEMS[j]);
        }
      }
      var totalW = 0;
      var weights = [];
      var luckBoost = 1 + Math.min(state.luckScore, 100) * 0.01;
      for (var k = 0; k < pool.length; k++) {
        var rm = Data.RARITY_META[pool[k].rarity] || { weight: 10 };
        var w = rm.weight;
        if (pool[k].rarity === 'rare' || pool[k].rarity === 'epic') {
          w *= luckBoost;
          if (state.isFrenzy) w *= 1.6;
        }
        weights.push(w);
        totalW += w;
      }
      var r = rng() * totalW;
      var acc = 0;
      for (var m = 0; m < pool.length; m++) {
        acc += weights[m];
        if (r <= acc) return pool[m];
      }
      return pool[0];
    }

    function createSpotAtCell(col, row, fixedItem, fixedPos) {
      var luckGuaranteed = !fixedItem && (state.pityCounter >= 4 || state.luckScore >= 50);
      var item = fixedItem || pickItemForScene(luckGuaranteed);
      if (!fixedItem && state.luckScore >= 50 && (item.rarity === 'rare' || item.rarity === 'epic')) {
        state.luckScore = Math.max(0, state.luckScore - 50);
      }
      if (!fixedItem && (item.rarity === 'rare' || item.rarity === 'epic')) {
        state.pityCounter = 0;
      }
      var x = fixedPos ? fixedPos.x : GRID_COLS[col] + (rng() - 0.5) * 32;
      var y = fixedPos ? fixedPos.y : GRID_ROWS[row] + (rng() - 0.5) * 26;
      var minW = item.weightRangeG[0];
      var maxW = item.weightRangeG[1];
      var baseW = minW + Math.floor(rng() * (maxW - minW + 1));

      return {
        id: nextSpotId++,
        col: col,
        row: row,
        x: Math.round(x),
        y: Math.round(y),
        item: item,
        clueType: item.clueType,
        baseWeightG: baseW,
        state: 'active',
        lifeSec: item.escapeSec,
        maxLifeSec: item.escapeSec,
        charge: 0,
        saltTimer: 0,
        poppedTimer: 0,
        hitsLeft: 2,
        exposeTimer: 0,
        isFirstGuide: !!fixedPos,
        isPity: luckGuaranteed,
        wobblePhase: rng() * Math.PI * 2
      };
    }

    function findFreeCell() {
      var minAllowedY = state.tideY + 66;
      var occupied = {};
      for (var i = 0; i < state.spots.length; i++) {
        occupied[state.spots[i].col + '_' + state.spots[i].row] = true;
      }
      var candidates = [];
      for (var r = 0; r < GRID_ROWS.length; r++) {
        if (GRID_ROWS[r] < minAllowedY) continue;
        for (var c = 0; c < GRID_COLS.length; c++) {
          if (r === 3 && c === 2) continue;
          if (!occupied[c + '_' + r]) {
            candidates.push({ col: c, row: r });
          }
        }
      }
      if (!candidates.length) return null;
      return candidates[Math.floor(rng() * candidates.length)];
    }

    function spawnSpotsToTarget(events) {
      var scene = Data.SCENE_MAP[state.sceneId];
      var target = scene ? scene.spotCount : 5;
      while (state.spots.length < target) {
        var cell = findFreeCell();
        if (!cell) break;
        var sp = createSpotAtCell(cell.col, cell.row, null, null);
        state.spots.push(sp);
        if (events) events.push({ type: 'SPOT_SPAWNED', spotId: sp.id, x: sp.x, y: sp.y });
      }
    }

    function initFirstGuideSpot() {
      state.spots = [];
      state.fleeingTargets = [];
      state.roamingCrabs = [];
      state.roamCooldown = 2.2;
      var crab = Data.ITEM_MAP.sand_crab || Data.ITEMS[0];
      var guideSpot = createSpotAtCell(1, 2, crab, { x: 196, y: 420 });
      state.spots.push(guideSpot);
    }

    initFirstGuideSpot();

    function getToolHitRadius(toolId) {
      if (toolId === 'iron_shovel') {
        return Data.getToolStats('iron_shovel', state.toolLevels.iron_shovel).hitRadius;
      }
      if (toolId === 'hand_net') {
        return Data.getToolStats('hand_net', state.toolLevels.hand_net).hitRadius;
      }
      return 45;
    }

    function findHitSpot(lx, ly, toolId) {
      var radius = getToolHitRadius(toolId);
      var best = null;
      var bestD2 = radius * radius;
      for (var i = 0; i < state.spots.length; i++) {
        var sp = state.spots[i];
        var dx = lx - sp.x;
        var dy = ly - sp.y;
        var d2 = dx * dx + dy * dy;
        if (d2 <= bestD2) {
          bestD2 = d2;
          best = sp;
        }
      }
      return best;
    }

    function findHitFleeing(lx, ly, toolId) {
      var radius = toolId === 'hand_net'
        ? Data.getToolStats('hand_net', state.toolLevels.hand_net).hitRadius
        : 44;
      var best = null;
      var bestD2 = radius * radius;
      for (var i = 0; i < state.fleeingTargets.length; i++) {
        var ft = state.fleeingTargets[i];
        var dx = lx - ft.x;
        var dy = ly - ft.y;
        var d2 = dx * dx + dy * dy;
        if (d2 <= bestD2) {
          bestD2 = d2;
          best = ft;
        }
      }
      return best;
    }

    function findHitRoaming(lx, ly) {
      var radius = 44;
      var best = null;
      var bestD2 = radius * radius;
      for (var i = 0; i < state.roamingCrabs.length; i++) {
        var rc = state.roamingCrabs[i];
        var dx = lx - rc.x;
        var dy = ly - rc.y;
        var d2 = dx * dx + dy * dy;
        if (d2 <= bestD2) {
          bestD2 = d2;
          best = rc;
        }
      }
      return best;
    }

    function spawnRoamingCrab() {
      var crabIds = ['sand_crab', 'blue_flower_crab', 'red_roe_mud_crab', 'dark_stone_crab'];
      var pickId = crabIds[Math.floor(rng() * crabIds.length)];
      var item = Data.ITEM_MAP[pickId] || Data.ITEMS[0];
      var fromLeft = rng() < 0.5;
      var minY = Math.max(state.tideY + 46, 220);
      var maxY = 610;
      if (minY >= maxY) return;
      var y = minY + rng() * (maxY - minY);
      var spd = 46 + rng() * 34;
      var baseW = item.weightRangeG[0] + Math.floor(rng() * (item.weightRangeG[1] - item.weightRangeG[0] + 1));
      state.roamingCrabs.push({
        id: nextSpotId++,
        item: item,
        baseWeightG: baseW,
        x: fromLeft ? -18 : STAGE_W + 18,
        y: Math.round(y),
        vx: fromLeft ? spd : -spd,
        wobble: rng() * Math.PI * 2
      });
    }

    function findSpotById(spotId) {
      for (var i = 0; i < state.spots.length; i++) {
        if (state.spots[i].id === spotId) return state.spots[i];
      }
      return null;
    }

    function removeSpot(spotId) {
      for (var i = 0; i < state.spots.length; i++) {
        if (state.spots[i].id === spotId) {
          state.spots.splice(i, 1);
          return;
        }
      }
    }

    function toolDisplayName(toolId) {
      var t = Data.TOOL_MAP[toolId];
      return t ? t.name : '合适工具';
    }

    function prepareInspectCatch(item, baseWeightG, usedTool, x, y, comboBonus, events) {
      var pumpStats = Data.getToolStats('sand_pump', state.toolLevels.sand_pump);
      var weightG = baseWeightG;
      if (usedTool === 'sand_pump') {
        weightG = Math.round(weightG * pumpStats.weightBonus);
      }
      var comboMult = 1 + Math.min(state.combo, 10) * 0.08;
      var netMult = usedTool === 'hand_net'
        ? Data.getToolStats('hand_net', state.toolLevels.hand_net).bonusMult
        : 1.0;

      var price = Math.max(5, Math.round((weightG / 500) * item.pricePerJin * comboMult * netMult));
      var rmbValue = Number(((weightG / 500) * (item.rmbPerJin || 0)).toFixed(1));
      var bonusDesc = '';
      if (item.id === 'gag_rust_can') {
        price += 25;
        bonusDesc = '含环保回收补贴 +25 币';
      } else if (item.id === 'gag_bottle') {
        var bottleExtra = 40 + Math.floor(rng() * 81);
        price += bottleExtra;
        bonusDesc = '漂流瓶藏着 ' + bottleExtra + ' 北海币';
      }

      var isBerried = item.berriedChance > 0 && rng() < item.berriedChance;
      var liangStr = Data.formatWeightLiang(weightG);

      var catchObj = {
        item: item,
        itemId: item.id,
        name: item.name,
        category: item.category,
        rarity: item.rarity,
        weightG: weightG,
        liangStr: liangStr,
        price: price,
        rmbValue: rmbValue,
        bonusDesc: bonusDesc,
        combo: state.combo,
        isBerried: isBerried,
        mudRatio: 1.0,
        usedTool: usedTool,
        x: x,
        y: y
      };

      if (options.autoCollect === true) {
        // 兼容纯自动快速流转模式（可由调用方显式控制）
        commitPendingCatch(catchObj, 'KEEP', events);
      } else {
        state.pendingCatch = catchObj;
        state.phase = 'INSPECT_WASH';
        events.push({
          type: 'CATCH_NEEDS_WASH',
          catchObj: catchObj,
          x: x,
          y: y
        });
      }
    }

    function commitPendingCatch(catchObj, decision, events) {
      if (!catchObj) return;
      var item = catchObj.item;
      if (decision === 'RELEASE') {
        state.releaseCount += 1;
        var luckGain = catchObj.isBerried ? 30 : 12;
        state.luckScore += luckGain;
        events.push({
          type: 'CATCH_RELEASED',
          item: item,
          isBerried: catchObj.isBerried,
          luckGain: luckGain,
          luckScore: state.luckScore,
          x: catchObj.x,
          y: catchObj.y
        });
      } else {
        var entry = {
          itemId: item.id,
          name: item.name,
          category: item.category,
          rarity: item.rarity,
          weightG: catchObj.weightG,
          liangStr: catchObj.liangStr,
          price: catchObj.price,
          rmbValue: catchObj.rmbValue,
          bonusDesc: catchObj.bonusDesc,
          combo: catchObj.combo
        };
        state.bucket.push(entry);
        state.totalWeightG += catchObj.weightG;
        state.totalCoins += catchObj.price;
        state.totalRmb = Number((state.totalRmb + catchObj.rmbValue).toFixed(1));

        if (item.rarity === 'rare' || item.rarity === 'epic') {
          state.pityCounter = 0;
        } else {
          state.pityCounter += 1;
        }

        events.push({
          type: 'CATCH_SUCCESS',
          item: item,
          weightG: catchObj.weightG,
          liangStr: catchObj.liangStr,
          price: catchObj.price,
          rmbValue: catchObj.rmbValue,
          bonusDesc: catchObj.bonusDesc,
          combo: catchObj.combo,
          isRare: item.rarity === 'rare' || item.rarity === 'epic',
          x: catchObj.x,
          y: catchObj.y
        });
      }

      state.pendingCatch = null;
      if (state.remaining <= 0) {
        finishRound(events);
      } else {
        state.phase = 'PLAYING';
        spawnSpotsToTarget(events);
      }
    }

    function catchSpot(spot, usedTool, events) {
      var wasFirstGuide = state.phase === 'READY_FIRST_TAP';
      if (wasFirstGuide) {
        state.phase = 'PLAYING';
      }

      var item = spot.item;
      var isBest = usedTool === item.bestTool;
      if (isBest) {
        state.combo += 1;
        if (state.combo > state.maxCombo) state.maxCombo = state.combo;
      } else {
        state.combo = 0;
      }

      // 部分大货/皮皮虾/弹涂鱼出土后会往浅水洼横向逃窜（首洞指南必稳中不逃）
      var shouldFlee = !wasFirstGuide && item.canFleePuddle && rng() < item.fleeChance;
      removeSpot(spot.id);
      if (wasFirstGuide) {
        spawnSpotsToTarget(events);
      } else {
        state.respawnCooldown = 0.25;
      }

      if (shouldFlee) {
        var dir = spot.x < STAGE_W * 0.5 ? 1 : -1;
        var ft = {
          id: nextSpotId++,
          item: item,
          baseWeightG: spot.baseWeightG,
          x: spot.x,
          y: spot.y,
          vx: dir * (78 + rng() * 38),
          vy: -14,
          timer: 2.8,
          wobble: 0
        };
        state.fleeingTargets.push(ft);
        events.push({
          type: 'CRITTER_FLEEING',
          fleeTarget: ft,
          item: item,
          x: ft.x,
          y: ft.y
        });
        return;
      }

      prepareInspectCatch(item, spot.baseWeightG, usedTool, spot.x, spot.y, state.combo, events);
    }

    function handleWrongTool(spot, usedTool, events) {
      state.combo = 0;
      var tip = '换' + toolDisplayName(spot.item.bestTool) + '试试';
      var eff = spot.item.wrongToolEffect || 'none';
      if (eff === 'pinch_shake' && usedTool === 'reef_tongs') {
        var tongStats = Data.getToolStats('reef_tongs', state.toolLevels.reef_tongs);
        if (rng() < tongStats.shieldChance) {
          eff = 'shield_block';
          tip = '防夹护盾挡住了！换' + toolDisplayName(spot.item.bestTool);
        }
      }
      events.push({
        type: 'WRONG_TOOL',
        spotId: spot.id,
        effect: eff,
        tipText: tip,
        x: spot.x,
        y: spot.y
      });
      if (eff === 'flee_fast' || eff === 'jump_escape') {
        spot.lifeSec = Math.min(spot.lifeSec, 0.9);
      } else if (eff === 'retract_deep' || eff === 'burrow_hide') {
        spot.lifeSec = Math.max(1.2, spot.lifeSec - 1.2);
      }
    }

    function buildSummary() {
      var topEntry = null;
      var hasEpic = false;
      var gagCount = 0;
      var sumCoins = 0;
      var sumWeightG = 0;
      var sumRmb = 0;
      var counts = {};

      for (var i = 0; i < state.bucket.length; i++) {
        var b = state.bucket[i];
        sumCoins += b.price;
        sumWeightG += b.weightG;
        sumRmb += b.rmbValue || 0;
        if (b.rarity === 'epic') hasEpic = true;
        if (b.category === 'gag') gagCount += 1;
        if (!topEntry || b.price > topEntry.price) topEntry = b;
        if (!counts[b.itemId]) {
          counts[b.itemId] = { itemId: b.itemId, name: b.name, rarity: b.rarity, count: 0, totalPrice: 0 };
        }
        counts[b.itemId].count += 1;
        counts[b.itemId].totalPrice += b.price;
      }

      var highlights = [];
      for (var key in counts) {
        if (Object.prototype.hasOwnProperty.call(counts, key)) highlights.push(counts[key]);
      }
      highlights.sort(function (a, b) { return b.totalPrice - a.totalPrice; });

      var haggleBonusCoins = Math.round(sumCoins * state.haggleBonusRate);
      var finalCoins = sumCoins + haggleBonusCoins;
      var rankInfo = Data.getRoundTitle(finalCoins, hasEpic, gagCount, state.releaseCount);
      var sceneObj = Data.SCENE_MAP[state.sceneId];

      return {
        sceneId: state.sceneId,
        sceneName: sceneObj ? sceneObj.name : '北海金滩',
        baseCoins: sumCoins,
        haggleBonusCoins: haggleBonusCoins,
        totalCoins: finalCoins,
        totalRmb: Number((sumRmb * (1 + state.haggleBonusRate)).toFixed(1)),
        totalWeightG: sumWeightG,
        totalJin: Number((sumWeightG / 500).toFixed(2)),
        totalLiangStr: Data.formatWeightLiang(sumWeightG),
        itemCount: state.bucket.length,
        maxCombo: state.maxCombo,
        releaseCount: state.releaseCount,
        hasEpic: hasEpic,
        gagCount: gagCount,
        topItem: topEntry,
        highlights: highlights.slice(0, 5),
        title: rankInfo.title,
        titleColor: rankInfo.color,
        titleSub: rankInfo.sub
      };
    }

    function finishRound(events) {
      state.chargingSpotId = null;
      state.sweetEmitted = false;
      state.fleeingTargets = [];
      state.phase = 'WEIGHING';
      state.weighTimer = 0;
      var summary = buildSummary();
      state.lastSummary = summary;
      state.walletCoins += summary.totalCoins;
      events.push({ type: 'ROUND_FINISHED', summary: summary });
    }

    function interactSpotPress(spot, toolId, events) {
      if (!spot) return false;
      if (spot.state === 'popped' || spot.state === 'exposed') {
        catchSpot(spot, spot.item.bestTool, events);
        return true;
      }

      var matches = (toolId === spot.item.bestTool || toolId === spot.item.altTool);
      if (!matches) {
        if (state.phase === 'READY_FIRST_TAP') {
          events.push({
            type: 'WRONG_TOOL',
            spotId: spot.id,
            effect: 'none',
            tipText: '用抽沙枪按住抽吸试试',
            x: spot.x,
            y: spot.y
          });
          return false;
        }
        handleWrongTool(spot, toolId, events);
        return false;
      }

      if (toolId === 'sand_pump') {
        state.chargingSpotId = spot.id;
        state.sweetEmitted = false;
        spot.charge = 0;
        return true;
      }

      if (toolId === 'salt_bottle') {
        if (spot.state === 'active') {
          var saltStats = Data.getToolStats('salt_bottle', state.toolLevels.salt_bottle);
          spot.state = 'salting';
          spot.saltTimer = saltStats.waitSec;
          events.push({ type: 'SALT_SPRINKLED', spotId: spot.id, x: spot.x, y: spot.y });
        }
        return true;
      }

      if (toolId === 'iron_shovel') {
        var shovelStats = Data.getToolStats('iron_shovel', state.toolLevels.iron_shovel);
        if (shovelStats.critChance > 0 && rng() < shovelStats.critChance) {
          spot.hitsLeft = 0;
        } else {
          spot.hitsLeft -= 1;
        }
        if (spot.hitsLeft <= 0) {
          catchSpot(spot, 'iron_shovel', events);
        } else {
          events.push({ type: 'SHOVEL_HIT', spotId: spot.id, hitsLeft: spot.hitsLeft, x: spot.x, y: spot.y });
        }
        return true;
      }

      if (toolId === 'reef_tongs' || toolId === 'flashlight') {
        if (spot.state === 'active') {
          state.chargingSpotId = spot.id;
          spot.charge = 0;
        }
        return true;
      }

      if (toolId === 'hand_net') {
        catchSpot(spot, 'hand_net', events);
        return true;
      }

      return false;
    }

    function releaseChargingPump(events, explicitSpotId) {
      var sid = explicitSpotId != null ? explicitSpotId : state.chargingSpotId;
      state.chargingSpotId = null;
      state.sweetEmitted = false;
      if (sid == null) return false;
      var sp = findSpotById(sid);
      if (!sp) return false;
      if (sp.charge >= 0.75) {
        catchSpot(sp, 'sand_pump', events);
        return true;
      }
      sp.charge = 0;
      events.push({ type: 'PUMP_UNDERCHARGED', spotId: sp.id, x: sp.x, y: sp.y });
      return false;
    }

    function step(dt, input) {
      dt = Math.min(Math.max(Number(dt) || 0, 0), 0.05);
      input = input || {};
      var events = [];

      if (state.paused) {
        return events;
      }

      if (input.activeTool && Data.TOOL_MAP[input.activeTool]) {
        state.activeTool = input.activeTool;
      }

      if (state.phase === 'INSPECT_WASH') {
        return events;
      }

      if (state.phase === 'WEIGHING') {
        state.weighTimer += dt;
        if (state.weighTimer >= WEIGH_DURATION) {
          state.phase = 'RESULT';
        }
        return events;
      }

      if (state.phase === 'RESULT') {
        return events;
      }

      var pointerDown = !!input.pointerDown;
      var justPressed = pointerDown && !state.prevPointerDown;
      var justReleased = !pointerDown && state.prevPointerDown;
      state.prevPointerDown = pointerDown;

      if (justPressed && typeof input.lx === 'number' && typeof input.ly === 'number') {
        // 优先判定逃跑中的水洼海货（手抄网或直接快手点击都可拦截，手抄网判定半径更大）
        var hitFlee = findHitFleeing(input.lx, input.ly, state.activeTool);
        if (hitFlee) {
          for (var fi = 0; fi < state.fleeingTargets.length; fi++) {
            if (state.fleeingTargets[fi].id === hitFlee.id) {
              state.fleeingTargets.splice(fi, 1);
              break;
            }
          }
          prepareInspectCatch(hitFlee.item, hitFlee.baseWeightG, state.activeTool, hitFlee.x, hitFlee.y, state.combo, events);
          return events;
        }

        var hitRoam = findHitRoaming(input.lx, input.ly);
        if (hitRoam) {
          for (var rci = 0; rci < state.roamingCrabs.length; rci++) {
            if (state.roamingCrabs[rci].id === hitRoam.id) {
              state.roamingCrabs.splice(rci, 1);
              break;
            }
          }
          prepareInspectCatch(hitRoam.item, hitRoam.baseWeightG, state.activeTool, hitRoam.x, hitRoam.y, state.combo, events);
          return events;
        }

        var hit = findHitSpot(input.lx, input.ly, state.activeTool);
        if (hit) {
          interactSpotPress(hit, state.activeTool, events);
        }
      }

      if (pointerDown && state.chargingSpotId != null) {
        var csp = findSpotById(state.chargingSpotId);
        if (!csp) {
          state.chargingSpotId = null;
          state.sweetEmitted = false;
        } else if (state.activeTool === 'sand_pump') {
          var pStats = Data.getToolStats('sand_pump', state.toolLevels.sand_pump);
          var prevCharge = csp.charge;
          csp.charge = Math.min(1.0, csp.charge + dt / pStats.chargeSec);
          if (prevCharge < 0.75 && csp.charge >= 0.75 && !state.sweetEmitted) {
            state.sweetEmitted = true;
            events.push({ type: 'PUMP_SWEET_SPOT', spotId: csp.id, x: csp.x, y: csp.y });
          }
        } else if (state.activeTool === 'reef_tongs' && csp.state === 'active') {
          var tStats = Data.getToolStats('reef_tongs', state.toolLevels.reef_tongs);
          csp.charge = Math.min(1.0, csp.charge + dt / tStats.liftSec);
          if (csp.charge >= 1.0) {
            csp.state = 'exposed';
            csp.exposeTimer = tStats.exposeSec;
            state.chargingSpotId = null;
            events.push({ type: 'ROCK_LIFTED', spotId: csp.id, x: csp.x, y: csp.y });
          }
        } else if (state.activeTool === 'flashlight' && csp.state === 'active') {
          var lStats = Data.getToolStats('flashlight', state.toolLevels.flashlight);
          csp.charge = Math.min(1.0, csp.charge + dt / lStats.revealSec);
          if (csp.charge >= 1.0) {
            csp.state = 'exposed';
            csp.exposeTimer = lStats.exposeSec;
            state.chargingSpotId = null;
            events.push({ type: 'CREVICE_REVEALED', spotId: csp.id, x: csp.x, y: csp.y });
          }
        }
      }

      if (justReleased && state.chargingSpotId != null) {
        if (state.activeTool === 'sand_pump') {
          releaseChargingPump(events, state.chargingSpotId);
          if (state.phase === 'INSPECT_WASH') return events;
        } else {
          var relSp = findSpotById(state.chargingSpotId);
          if (relSp) relSp.charge = 0;
          state.chargingSpotId = null;
        }
      }

      if (state.phase === 'READY_FIRST_TAP') {
        for (var gi = 0; gi < state.spots.length; gi++) {
          state.spots[gi].wobblePhase += dt * 3.0;
        }
        return events;
      }

      state.elapsed = Math.min(ROUND_DURATION, state.elapsed + dt);
      state.remaining = Math.max(0, Number((ROUND_DURATION - state.elapsed).toFixed(3)));
      state.tideY = computeTideY(state.elapsed);
      state.isFrenzy = state.remaining > 0 && state.remaining <= FRENZY_SEC;

      // 推进沙滩上自由爬行的活螃蟹
      state.roamCooldown -= dt;
      if (state.roamCooldown <= 0) {
        state.roamCooldown = 3.2 + rng() * 2.5;
        if (state.roamingCrabs.length < 2) {
          spawnRoamingCrab();
        }
      }
      for (var rci = state.roamingCrabs.length - 1; rci >= 0; rci--) {
        var rc = state.roamingCrabs[rci];
        rc.x += rc.vx * dt;
        rc.wobble += dt * 14;
        if (rc.x < -40 || rc.x > STAGE_W + 40 || rc.y < state.tideY + 8) {
          state.roamingCrabs.splice(rci, 1);
        }
      }

      // 推进水洼逃跑目标
      for (var fti = state.fleeingTargets.length - 1; fti >= 0; fti--) {
        var ft = state.fleeingTargets[fti];
        ft.x += ft.vx * dt;
        ft.y += ft.vy * dt;
        ft.timer -= dt;
        ft.wobble += dt * 12;
        if (ft.x < 36 || ft.x > STAGE_W - 36) ft.vx *= -1;
        if (ft.timer <= 0 || ft.y < state.tideY) {
          state.combo = 0;
          state.fleeingTargets.splice(fti, 1);
          events.push({ type: 'SPOT_ESCAPED', spotId: ft.id, x: ft.x, y: ft.y });
        }
      }

      for (var i = state.spots.length - 1; i >= 0; i--) {
        var sp = state.spots[i];
        sp.wobblePhase += dt * 3.5;

        if (sp.y < state.tideY + 12) {
          if (state.chargingSpotId === sp.id) {
            state.chargingSpotId = null;
            state.sweetEmitted = false;
          }
          state.spots.splice(i, 1);
          events.push({ type: 'SPOT_SUBMERGED', spotId: sp.id, x: sp.x, y: sp.y });
          continue;
        }

        if (sp.state === 'salting') {
          sp.saltTimer -= dt;
          if (sp.saltTimer <= 0) {
            var sStats = Data.getToolStats('salt_bottle', state.toolLevels.salt_bottle);
            sp.state = 'popped';
            sp.poppedTimer = sStats.staySec;
            events.push({ type: 'CLAM_POPPED', spotId: sp.id, x: sp.x, y: sp.y });
          }
        } else if (sp.state === 'popped') {
          sp.poppedTimer -= dt;
          if (sp.poppedTimer <= 0) {
            state.combo = 0;
            state.spots.splice(i, 1);
            events.push({ type: 'SPOT_ESCAPED', spotId: sp.id, x: sp.x, y: sp.y });
          }
        } else if (sp.state === 'exposed') {
          sp.exposeTimer -= dt;
          if (sp.exposeTimer <= 0) {
            state.combo = 0;
            state.spots.splice(i, 1);
            events.push({ type: 'SPOT_ESCAPED', spotId: sp.id, x: sp.x, y: sp.y });
          }
        } else if (state.chargingSpotId !== sp.id) {
          sp.lifeSec -= dt;
          if (sp.lifeSec <= 0) {
            state.combo = 0;
            state.spots.splice(i, 1);
            events.push({ type: 'SPOT_ESCAPED', spotId: sp.id, x: sp.x, y: sp.y });
          }
        }
      }

      if (state.remaining <= 0) {
        finishRound(events);
        return events;
      }

      if (state.respawnCooldown > 0) {
        state.respawnCooldown -= dt;
      } else {
        spawnSpotsToTarget(events);
      }

      return events;
    }

    function restartRound(nextSceneId) {
      if (nextSceneId && Data.SCENE_MAP[nextSceneId] && state.unlockedScenes.indexOf(nextSceneId) !== -1) {
        state.sceneId = nextSceneId;
      }
      state.phase = 'READY_FIRST_TAP';
      state.elapsed = 0;
      state.remaining = ROUND_DURATION;
      state.tideY = TIDE_TOP_Y;
      state.isFrenzy = false;
      state.paused = false;
      state.weighTimer = 0;
      state.activeTool = 'sand_pump';
      state.combo = 0;
      state.maxCombo = 0;
      state.pityCounter = 0;
      state.releaseCount = 0;
      state.pendingCatch = null;
      state.bucket = [];
      state.totalWeightG = 0;
      state.totalCoins = 0;
      state.totalRmb = 0;
      state.haggleUsed = false;
      state.haggleBonusRate = 0;
      state.lastSummary = null;
      state.chargingSpotId = null;
      state.sweetEmitted = false;
      state.prevPointerDown = false;
      state.respawnCooldown = 0;
      initFirstGuideSpot();
    }

    function applyAction(action) {
      action = action || {};
      var events = [];

      if (action.type === 'SET_PAUSED') {
        state.paused = !!action.paused;
        return { ok: true, events: events };
      }

      if (action.type === 'SELECT_TOOL') {
        if (!Data.TOOL_MAP[action.toolId]) {
          return { ok: false, events: events, reason: 'unknown_tool' };
        }
        state.activeTool = action.toolId;
        state.chargingSpotId = null;
        state.sweetEmitted = false;
        return { ok: true, events: events };
      }

      if (action.type === 'SCRUB_MUD') {
        if (state.phase !== 'INSPECT_WASH' || !state.pendingCatch) {
          return { ok: false, events: events, reason: 'no_pending_catch' };
        }
        var amt = Math.max(0.05, Number(action.amount) || 0.22);
        var prevMud = state.pendingCatch.mudRatio;
        state.pendingCatch.mudRatio = Math.max(0, Number((prevMud - amt).toFixed(3)));
        if (prevMud > 0.05 && state.pendingCatch.mudRatio <= 0.05) {
          state.pendingCatch.mudRatio = 0;
          events.push({ type: 'WASH_CLEANED', catchObj: state.pendingCatch });
        }
        return { ok: true, events: events, mudRatio: state.pendingCatch.mudRatio };
      }

      if (action.type === 'KEEP_CATCH' || action.type === 'RELEASE_CATCH') {
        if (state.phase !== 'INSPECT_WASH' || !state.pendingCatch) {
          return { ok: false, events: events, reason: 'no_pending_catch' };
        }
        var decision = action.type === 'RELEASE_CATCH' ? 'RELEASE' : 'KEEP';
        commitPendingCatch(state.pendingCatch, decision, events);
        return { ok: true, events: events };
      }

      if (action.type === 'HAGGLE_PRICE') {
        if (state.phase !== 'RESULT' || !state.lastSummary || state.haggleUsed) {
          return { ok: false, events: events, reason: 'cannot_haggle' };
        }
        state.haggleUsed = true;
        var bonusRates = [0.08, 0.12, 0.18, 0.22];
        var pickRate = bonusRates[Math.floor(rng() * bonusRates.length)];
        state.haggleBonusRate = pickRate;
        var oldTotal = state.lastSummary.totalCoins;
        var updatedSummary = buildSummary();
        var diff = updatedSummary.totalCoins - oldTotal;
        state.walletCoins += diff;
        state.lastSummary = updatedSummary;
        events.push({ type: 'HAGGLE_SUCCESS', bonusRate: pickRate, bonusCoins: diff, summary: updatedSummary });
        return { ok: true, events: events, summary: updatedSummary };
      }

      if (action.type === 'TAP_SPOT') {
        if (state.paused || state.phase === 'INSPECT_WASH' || state.phase === 'WEIGHING' || state.phase === 'RESULT') {
          return { ok: false, events: events, reason: 'invalid_phase' };
        }
        var sp = findSpotById(action.spotId);
        if (!sp) return { ok: false, events: events, reason: 'spot_not_found' };
        var ok = interactSpotPress(sp, action.toolId || state.activeTool, events);
        return { ok: ok, events: events };
      }

      if (action.type === 'CATCH_FLEEING') {
        if (state.paused || state.phase !== 'PLAYING') {
          return { ok: false, events: events, reason: 'invalid_phase' };
        }
        for (var fi = 0; fi < state.fleeingTargets.length; fi++) {
          if (state.fleeingTargets[fi].id === action.fleeId) {
            var ft = state.fleeingTargets.splice(fi, 1)[0];
            prepareInspectCatch(ft.item, ft.baseWeightG, action.toolId || state.activeTool, ft.x, ft.y, state.combo, events);
            return { ok: true, events: events };
          }
        }
        return { ok: false, events: events, reason: 'flee_not_found' };
      }

      if (action.type === 'RELEASE_PUMP') {
        var relOk = releaseChargingPump(events, action.spotId);
        return { ok: relOk, events: events };
      }

      if (action.type === 'UPGRADE_TOOL') {
        var tool = Data.TOOL_MAP[action.toolId];
        if (!tool) return { ok: false, events: events, reason: 'unknown_tool' };
        var curLv = state.toolLevels[tool.id] || 1;
        if (curLv >= tool.maxLevel) return { ok: false, events: events, reason: 'max_level' };
        var cost = tool.costs[curLv];
        if (state.walletCoins < cost) return { ok: false, events: events, reason: 'insufficient_coins' };
        state.walletCoins -= cost;
        state.toolLevels[tool.id] = curLv + 1;
        return { ok: true, events: events, newLevel: curLv + 1, cost: cost };
      }

      if (action.type === 'UNLOCK_SCENE') {
        var sc = Data.SCENE_MAP[action.sceneId];
        if (!sc) return { ok: false, events: events, reason: 'unknown_scene' };
        if (state.unlockedScenes.indexOf(sc.id) !== -1) {
          return { ok: true, events: events, alreadyUnlocked: true };
        }
        if (state.walletCoins < sc.cost) return { ok: false, events: events, reason: 'insufficient_coins' };
        state.walletCoins -= sc.cost;
        state.unlockedScenes.push(sc.id);
        return { ok: true, events: events, cost: sc.cost };
      }

      if (action.type === 'SWITCH_SCENE') {
        var targetSc = Data.SCENE_MAP[action.sceneId];
        if (!targetSc) return { ok: false, events: events, reason: 'unknown_scene' };
        if (state.unlockedScenes.indexOf(targetSc.id) === -1) {
          return { ok: false, events: events, reason: 'scene_locked' };
        }
        restartRound(targetSc.id);
        return { ok: true, events: events };
      }

      if (action.type === 'RESTART_ROUND') {
        restartRound(action.sceneId);
        return { ok: true, events: events };
      }

      if (action.type === 'FINISH_WEIGHING') {
        if (state.phase === 'WEIGHING') {
          state.phase = 'RESULT';
          return { ok: true, events: events };
        }
        return { ok: false, events: events, reason: 'not_weighing' };
      }

      return { ok: false, events: events, reason: 'unknown_action' };
    }

    function getState() {
      return {
        phase: state.phase,
        sceneId: state.sceneId,
        unlockedScenes: state.unlockedScenes.slice(),
        walletCoins: state.walletCoins,
        luckScore: state.luckScore,
        elapsed: state.elapsed,
        remaining: state.remaining,
        tideY: state.tideY,
        isFrenzy: state.isFrenzy,
        paused: state.paused,
        activeTool: state.activeTool,
        toolLevels: cloneToolLevels(state.toolLevels),
        combo: state.combo,
        maxCombo: state.maxCombo,
        pityCounter: state.pityCounter,
        releaseCount: state.releaseCount,
        chargingSpotId: state.chargingSpotId,
        pendingCatch: state.pendingCatch ? {
          item: state.pendingCatch.item,
          itemId: state.pendingCatch.itemId,
          name: state.pendingCatch.name,
          category: state.pendingCatch.category,
          rarity: state.pendingCatch.rarity,
          weightG: state.pendingCatch.weightG,
          liangStr: state.pendingCatch.liangStr,
          price: state.pendingCatch.price,
          rmbValue: state.pendingCatch.rmbValue,
          bonusDesc: state.pendingCatch.bonusDesc,
          isBerried: state.pendingCatch.isBerried,
          mudRatio: state.pendingCatch.mudRatio
        } : null,
        fleeingTargets: state.fleeingTargets.slice(),
        roamingCrabs: state.roamingCrabs.slice(),
        spots: state.spots.map(function (sp) {
          return {
            id: sp.id,
            col: sp.col,
            row: sp.row,
            x: sp.x,
            y: sp.y,
            item: sp.item,
            clueType: sp.clueType,
            baseWeightG: sp.baseWeightG,
            state: sp.state,
            lifeSec: sp.lifeSec,
            maxLifeSec: sp.maxLifeSec,
            charge: sp.charge,
            saltTimer: sp.saltTimer,
            poppedTimer: sp.poppedTimer,
            hitsLeft: sp.hitsLeft,
            exposeTimer: sp.exposeTimer,
            isFirstGuide: sp.isFirstGuide,
            isPity: sp.isPity,
            wobblePhase: sp.wobblePhase
          };
        }),
        bucket: state.bucket.slice(),
        totalWeightG: state.totalWeightG,
        totalCoins: state.totalCoins,
        totalRmb: state.totalRmb,
        haggleUsed: state.haggleUsed,
        lastSummary: state.lastSummary
      };
    }

    return {
      step: step,
      applyAction: applyAction,
      getState: getState
    };
  }

  return {
    STAGE_W: STAGE_W,
    STAGE_H: STAGE_H,
    TIDE_TOP_Y: TIDE_TOP_Y,
    TIDE_BOTTOM_Y: TIDE_BOTTOM_Y,
    ROUND_DURATION: ROUND_DURATION,
    createEngine: createEngine
  };
});
