(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./data.js'));
  } else {
    root.BubbleWrapEngine = factory(root.BubbleWrapData);
  }
})(typeof window !== 'undefined' ? window : globalThis, function (Data) {
  'use strict';

  var COLS = Data.GRID_COLS || 5;
  var ROWS = Data.GRID_ROWS || 7;
  var CAPACITY = Data.SHEET_CAPACITY || 35;

  function createMulberry32(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function distSq(x1, y1, x2, y2) {
    var dx = x1 - x2;
    var dy = y1 - y2;
    return dx * dx + dy * dy;
  }

  function buildUnlocked(totalPopped, initialUnlocked) {
    var set = {};
    var list = [];
    if (Array.isArray(initialUnlocked)) {
      for (var i = 0; i < initialUnlocked.length; i++) {
        set[initialUnlocked[i]] = true;
      }
    }
    set.clear_crystal = true;
    for (var m = 0; m < Data.MATERIALS.length; m++) {
      var mat = Data.MATERIALS[m];
      if (totalPopped >= mat.unlockPopped) {
        set[mat.id] = true;
      }
      if (set[mat.id]) {
        list.push(mat.id);
      }
    }
    return list;
  }

  function pickWeightedType(rng, materialId, excludeIds) {
    var pool = [];
    var total = 0;
    for (var i = 0; i < Data.BUBBLE_TYPES.length; i++) {
      var bt = Data.BUBBLE_TYPES[i];
      if (bt.materials.indexOf(materialId) < 0) continue;
      if (excludeIds && excludeIds[bt.id]) continue;
      pool.push(bt);
      total += bt.spawnWeight;
    }
    if (!pool.length || total <= 0) return Data.BUBBLE_MAP.standard_round;
    var r = rng() * total;
    var acc = 0;
    for (var j = 0; j < pool.length; j++) {
      acc += pool[j].spawnWeight;
      if (r <= acc) return pool[j];
    }
    return pool[0];
  }

  function createBubbleNode(id, row, col, bt, rng) {
    var baseX = 56.5 + col * 66 + (row % 2 === 1 ? 16 : 0);
    var baseY = 216 + row * 72;
    return {
      id: id,
      row: row,
      col: col,
      x: baseX,
      y: baseY,
      radius: bt.radiusPx,
      type: bt.id,
      pressThreshold: bt.pressThreshold,
      elasticity: bt.elasticity,
      pitchOffsetSemitone: bt.pitchOffsetSemitone,
      scoreValue: bt.scoreValue,
      popped: false,
      pressDepth: 0,
      pressVel: 0,
      reboundTimer: 0,
      pressing: false,
      seed: Math.floor(rng() * 100000),
      poppedAt: -1,
      twinPartnerId: null,
      twinDelayTimer: -1,
      foilPhase: rng() * Math.PI * 2
    };
  }

  function generateSheet(rng, materialId, rollIndex) {
    var types = [];
    for (var i = 0; i < CAPACITY; i++) {
      types.push(pickWeightedType(rng, materialId, null));
    }

    // 保底机制：至少 1 颗枕头大泡 + 至少 1 颗五声音阶泡或金箔泡
    var indices = [];
    for (var k = 0; k < CAPACITY; k++) indices.push(k);
    for (var s = indices.length - 1; s > 0; s--) {
      var j = Math.floor(rng() * (s + 1));
      var tmp = indices[s];
      indices[s] = indices[j];
      indices[j] = tmp;
    }

    var hasJumbo = types.some(function (t) { return t.id === 'jumbo_pillow'; });
    if (!hasJumbo) {
      types[indices[0]] = Data.BUBBLE_MAP.jumbo_pillow;
    }

    var hasRare = types.some(function (t) {
      return t.id === 'scale_chime' || t.id === 'gold_foil';
    });
    if (!hasRare) {
      var rareChoice = (Data.BUBBLE_MAP.gold_foil.materials.indexOf(materialId) >= 0 && rng() < 0.4)
        ? Data.BUBBLE_MAP.gold_foil
        : Data.BUBBLE_MAP.scale_chime;
      types[indices[1]] = rareChoice;
    }

    var bubbles = [];
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var idx = r * COLS + c;
        var bid = rollIndex + '_' + idx;
        bubbles.push(createBubbleNode(bid, r, c, types[idx], rng));
      }
    }

    // 为 twin_bubble 自动配对邻近气泡
    for (var bi = 0; bi < bubbles.length; bi++) {
      var b = bubbles[bi];
      if (b.type !== 'twin_bubble' || b.twinPartnerId) continue;
      var partner = null;
      if (b.col + 1 < COLS) {
        var right = bubbles[bi + 1];
        if (!right.twinPartnerId && right.type === 'standard_round') partner = right;
      }
      if (!partner && b.col - 1 >= 0) {
        var left = bubbles[bi - 1];
        if (!left.twinPartnerId && left.type === 'standard_round') partner = left;
      }
      if (!partner && b.row + 1 < ROWS) {
        var down = bubbles[bi + COLS];
        if (!down.twinPartnerId && down.type === 'standard_round') partner = down;
      }
      if (partner) {
        var twinDef = Data.BUBBLE_MAP.twin_bubble;
        partner.type = twinDef.id;
        partner.radius = twinDef.radiusPx;
        partner.pressThreshold = twinDef.pressThreshold;
        partner.elasticity = twinDef.elasticity;
        partner.pitchOffsetSemitone = twinDef.pitchOffsetSemitone;
        partner.scoreValue = twinDef.scoreValue;
        b.twinPartnerId = partner.id;
        partner.twinPartnerId = b.id;
      } else {
        // 找不到空邻格时，转回标准泡避免孤立双胞胎
        var stdDef = Data.BUBBLE_MAP.standard_round;
        b.type = stdDef.id;
        b.radius = stdDef.radiusPx;
        b.pressThreshold = stdDef.pressThreshold;
        b.elasticity = stdDef.elasticity;
        b.pitchOffsetSemitone = stdDef.pitchOffsetSemitone;
        b.scoreValue = stdDef.scoreValue;
      }
    }

    return bubbles;
  }

  function createEngine(seed, options) {
    options = options || {};
    var rng = createMulberry32(seed || 20261128);
    var mode = options.mode === 'timed' ? 'timed' : 'free';
    var totalPopped = Math.max(0, Number(options.totalPopped || 0));
    var unlockedMaterials = buildUnlocked(totalPopped, options.unlockedMaterials);
    var materialId = options.materialId && Data.MATERIAL_MAP[options.materialId]
      ? options.materialId
      : 'clear_crystal';
    if (unlockedMaterials.indexOf(materialId) < 0) {
      materialId = 'clear_crystal';
    }

    var state = {
      seed: seed || 20261128,
      mode: mode,
      phase: mode === 'timed' ? 'TIMED_READY' : 'IDLE_SHEET',
      paused: false,
      materialId: materialId,
      unlockedMaterials: unlockedMaterials,
      rollIndex: 1,
      bubbles: [],
      remainingCount: CAPACITY,
      simTime: 0,
      elapsed: 0,
      remainingSec: mode === 'timed' ? 30.0 : 0,
      score: 0,
      combo: 0,
      maxCombo: 0,
      comboTimer: 0,
      peakCPS: 0,
      currentCPS: 0,
      totalPopped: totalPopped,
      sessionPopped: 0,
      rollsCleared: 0,
      twistPopped: 0,
      twistAmount: 0,
      twistPhase: 'none', // none | charging | bursting
      twistBurstQueue: [],
      twistBurstTimer: 0,
      twistBurstTotal: 0,
      tearProgress: 0,
      scaleNoteCursor: 0,
      popTimestamps: [],
      waveHistory: [],
      bubbleCounts: {
        standard_round: 0,
        jumbo_pillow: 0,
        heart_bubble: 0,
        twin_bubble: 0,
        scale_chime: 0,
        gold_foil: 0,
        dud_flat: 0
      },
      lastSummary: null
    };

    var bubbleMap = {};
    var prevPointerDown = false;
    var pointerAnchorX = 0;
    var pointerAnchorY = 0;
    var pointerMaxMove = 0;
    var activeTouchIds = {};
    var swipePopCooldown = 0;

    function rebuildSheet(nextMaterialId) {
      state.bubbles = generateSheet(rng, nextMaterialId || state.materialId, state.rollIndex);
      bubbleMap = {};
      for (var i = 0; i < state.bubbles.length; i++) {
        bubbleMap[state.bubbles[i].id] = state.bubbles[i];
      }
      state.remainingCount = state.bubbles.length;
      activeTouchIds = {};
    }

    rebuildSheet(state.materialId);

    function checkUnlocks(events) {
      for (var i = 0; i < Data.MATERIALS.length; i++) {
        var mat = Data.MATERIALS[i];
        if (state.totalPopped >= mat.unlockPopped && state.unlockedMaterials.indexOf(mat.id) < 0) {
          state.unlockedMaterials.push(mat.id);
          events.push({
            type: 'MATERIAL_UNLOCKED',
            materialId: mat.id,
            name: mat.name
          });
        }
      }
    }

    function buildSummary() {
      var info = Data.resolveTitle({
        dudCount: state.bubbleCounts.dud_flat || 0,
        twistPopped: state.twistPopped,
        peakCPS: state.peakCPS,
        scaleCount: state.bubbleCounts.scale_chime || 0,
        rollsCleared: state.rollsCleared,
        sessionPopped: state.sessionPopped,
        materialId: state.materialId
      });
      var mat = Data.MATERIAL_MAP[state.materialId] || Data.MATERIALS[0];
      return {
        mode: state.mode,
        materialId: state.materialId,
        materialName: mat.name,
        materialCode: mat.code,
        rollIndex: state.rollIndex,
        rollsCleared: state.rollsCleared,
        sessionPopped: state.sessionPopped,
        totalPopped: state.totalPopped,
        score: state.score,
        maxCombo: state.maxCombo,
        peakCPS: Number(state.peakCPS.toFixed(1)),
        twistPopped: state.twistPopped,
        bubbleCounts: Object.assign({}, state.bubbleCounts),
        waveHistory: state.waveHistory.slice(-48),
        title: info.title,
        titleColor: info.color,
        comment: info.comment
      };
    }

    function popBubble(b, events, opts) {
      if (!b || b.popped) return false;
      opts = opts || {};

      b.popped = true;
      b.pressing = false;
      b.pressDepth = 0;
      b.pressVel = 0;
      b.reboundTimer = 0;
      b.poppedAt = state.simTime;

      state.remainingCount = Math.max(0, state.remainingCount - 1);
      state.totalPopped += 1;
      state.sessionPopped += 1;
      state.bubbleCounts[b.type] = (state.bubbleCounts[b.type] || 0) + 1;
      if (opts.fromTwist) {
        state.twistPopped += 1;
      }

      if (state.comboTimer > 0) {
        state.combo = Math.min(35, state.combo + 1);
      } else {
        state.combo = 1;
      }
      state.comboTimer = 0.85;
      if (state.combo > state.maxCombo) {
        state.maxCombo = state.combo;
      }

      var mult = 1 + Math.min(state.combo, 20) * 0.05;
      var scoreAdded = Math.round(b.scoreValue * mult);
      state.score += scoreAdded;

      state.popTimestamps.push(state.simTime);
      var cutoff = state.simTime - 1.0;
      while (state.popTimestamps.length && state.popTimestamps[0] < cutoff) {
        state.popTimestamps.shift();
      }
      state.currentCPS = state.popTimestamps.length;
      if (state.currentCPS > state.peakCPS) {
        state.peakCPS = state.currentCPS;
      }

      state.waveHistory.push(Math.min(1, 0.28 + (scoreAdded / 120) * 0.72));
      if (state.waveHistory.length > 64) {
        state.waveHistory.shift();
      }

      var noteIndex = -1;
      if (b.type === 'scale_chime' || state.materialId === 'holographic_pearl') {
        noteIndex = state.scaleNoteCursor % 6;
        state.scaleNoteCursor += 1;
      }

      events.push({
        type: 'BUBBLE_POP',
        bubbleId: b.id,
        bubbleType: b.type,
        materialId: state.materialId,
        x: b.x,
        y: b.y,
        scoreAdded: scoreAdded,
        combo: state.combo,
        noteIndex: noteIndex,
        isTwinChain: !!opts.isTwinChain,
        fromTwist: !!opts.fromTwist
      });

      if (b.type === 'twin_bubble' && b.twinPartnerId && !opts.isTwinChain) {
        var partner = bubbleMap[b.twinPartnerId];
        if (partner && !partner.popped && partner.twinDelayTimer < 0) {
          partner.twinDelayTimer = 0.065;
        }
      }

      checkUnlocks(events);

      if (state.remainingCount === 0) {
        state.rollsCleared += 1;
        var bonusScore = 300;
        state.score += bonusScore;
        events.push({
          type: 'SHEET_CLEARED',
          rollIndex: state.rollIndex,
          bonusScore: bonusScore
        });
        if (state.mode === 'timed') {
          state.rollIndex += 1;
          state.phase = 'TEARING';
          state.tearProgress = 0;
          events.push({
            type: 'SHEET_TEAR_START',
            nextRollIndex: state.rollIndex
          });
        } else {
          state.phase = 'SHEET_CLEARED';
          state.twistPhase = 'none';
          state.twistAmount = 0;
          state.twistBurstQueue = [];
        }
      }

      return true;
    }

    function findBubbleAt(lx, ly, extraRadius) {
      var pad = extraRadius || 0;
      var best = null;
      var bestDist = Infinity;
      for (var i = 0; i < state.bubbles.length; i++) {
        var b = state.bubbles[i];
        if (b.popped) continue;
        var hitR = b.radius + 5 + pad;
        var d2 = distSq(lx, ly, b.x, b.y);
        if (d2 <= hitR * hitR && d2 < bestDist) {
          best = b;
          bestDist = d2;
        }
      }
      return best;
    }

    function sampleSegmentBubbles(x0, y0, x1, y1) {
      var dx = x1 - x0;
      var dy = y1 - y0;
      var len = Math.sqrt(dx * dx + dy * dy);
      var steps = Math.max(1, Math.ceil(len / 16));
      var found = [];
      var seen = {};
      for (var s = 0; s <= steps; s++) {
        var t = s / steps;
        var sx = x0 + dx * t;
        var sy = y0 + dy * t;
        var b = findBubbleAt(sx, sy, 2);
        if (b && !seen[b.id]) {
          seen[b.id] = true;
          found.push(b);
        }
      }
      return found;
    }

    function step(rawDt, input) {
      var dt = Math.min(Math.max(Number(rawDt) || 0, 0), 0.05);
      var events = [];
      if (state.paused || dt <= 0) {
        return events;
      }

      state.simTime += dt;
      if (state.comboTimer > 0) {
        state.comboTimer = Math.max(0, state.comboTimer - dt);
        if (state.comboTimer === 0) {
          state.combo = 0;
        }
      }
      if (swipePopCooldown > 0) {
        swipePopCooldown = Math.max(0, swipePopCooldown - dt);
      }

      // 定时清理 1s 窗口计算当前 CPS
      var cutoff = state.simTime - 1.0;
      while (state.popTimestamps.length && state.popTimestamps[0] < cutoff) {
        state.popTimestamps.shift();
      }
      state.currentCPS = state.popTimestamps.length;

      // 处理 30 秒倒计时
      if (state.mode === 'timed' && (state.phase === 'TIMED_PLAYING' || state.phase === 'TWISTING' || state.phase === 'TEARING')) {
        state.elapsed += dt;
        state.remainingSec = Math.max(0, state.remainingSec - dt);
        if (state.remainingSec <= 0) {
          state.phase = 'TIMED_RESULT';
          state.twistPhase = 'none';
          state.twistAmount = 0;
          state.twistBurstQueue = [];
          state.lastSummary = buildSummary();
          events.push({
            type: 'TIMED_FINISHED',
            summary: state.lastSummary
          });
          return events;
        }
      }

      // 处理换卷撕拉动画
      if (state.phase === 'TEARING') {
        var tearSpeed = state.mode === 'timed' ? (1 / 0.24) : (1 / 0.38);
        state.tearProgress = Math.min(1, state.tearProgress + dt * tearSpeed);
        if (state.tearProgress >= 1) {
          state.tearProgress = 0;
          rebuildSheet(state.materialId);
          state.phase = state.mode === 'timed' ? 'TIMED_PLAYING' : 'IDLE_SHEET';
        }
        return events;
      }

      // 处理连体双胞胎延迟连锁破泡
      for (var ti = 0; ti < state.bubbles.length; ti++) {
        var tb = state.bubbles[ti];
        if (!tb.popped && tb.twinDelayTimer >= 0) {
          tb.twinDelayTimer -= dt;
          if (tb.twinDelayTimer <= 0) {
            tb.twinDelayTimer = -1;
            popBubble(tb, events, { isTwinChain: true });
          }
        }
      }

      // 处理整卷拧转蓄力与 32ms 连环爆破
      if (state.phase === 'TWISTING') {
        if (state.twistPhase === 'charging') {
          state.twistAmount = Math.min(1, state.twistAmount + dt / 0.45);
        } else if (state.twistPhase === 'bursting') {
          state.twistAmount = Math.max(0, state.twistAmount - dt * 2.5);
          state.twistBurstTimer -= dt;
          while (state.twistBurstTimer <= 0 && state.twistBurstQueue.length > 0) {
            var nextId = state.twistBurstQueue.shift();
            var target = bubbleMap[nextId];
            if (target && !target.popped) {
              popBubble(target, events, { fromTwist: true });
            }
            if (state.twistBurstQueue.length > 0) {
              state.twistBurstTimer += 0.032;
            }
          }
          if (state.twistBurstQueue.length === 0 && state.phase === 'TWISTING') {
            events.push({
              type: 'TWIST_BURST',
              count: state.twistBurstTotal
            });
            state.twistPhase = 'none';
            state.twistAmount = 0;
            if (state.remainingCount > 0) {
              state.phase = state.mode === 'timed' ? 'TIMED_PLAYING' : 'IDLE_SHEET';
            }
          }
        }
      }

      // 指针触摸与滑动横扫处理
      var canPoke = state.phase === 'IDLE_SHEET' || state.phase === 'TIMED_READY' || state.phase === 'TIMED_PLAYING';
      input = input || {};
      var pDown = !!input.pointerDown;

      if (canPoke && pDown && typeof input.lx === 'number' && typeof input.ly === 'number') {
        if (!prevPointerDown) {
          pointerAnchorX = input.lx;
          pointerAnchorY = input.ly;
          pointerMaxMove = 0;
          activeTouchIds = {};
        } else {
          var moveDist = Math.sqrt(distSq(input.lx, input.ly, pointerAnchorX, pointerAnchorY));
          if (moveDist > pointerMaxMove) pointerMaxMove = moveDist;
        }

        var prevX = typeof input.prevLx === 'number' ? input.prevLx : input.lx;
        var prevY = typeof input.prevLy === 'number' ? input.prevLy : input.ly;
        var hitList = sampleSegmentBubbles(prevX, prevY, input.lx, input.ly);
        var isSwiping = pointerMaxMove >= 18;

        if (hitList.length > 0 && state.phase === 'TIMED_READY') {
          state.phase = 'TIMED_PLAYING';
        }

        var hitMap = {};
        for (var hi = 0; hi < hitList.length; hi++) {
          var hb = hitList[hi];
          hitMap[hb.id] = true;
          if (!activeTouchIds[hb.id]) {
            activeTouchIds[hb.id] = true;
            events.push({
              type: 'BUBBLE_TOUCH',
              bubbleId: hb.id,
              x: hb.x,
              y: hb.y
            });
          }

          if (isSwiping && hitList.length > 1) {
            // 横扫快速经过多个气泡时，直接以 45ms 节拍连环压破
            if (swipePopCooldown <= 0 || hi < hitList.length - 1) {
              popBubble(hb, events);
              swipePopCooldown = 0.045;
              continue;
            }
          }

          hb.pressing = true;
          hb.reboundTimer = 0;
          hb.pressDepth = Math.min(1, hb.pressDepth + dt / (0.11 * hb.pressThreshold));
          if (hb.pressDepth >= 1) {
            popBubble(hb, events);
          }
        }

        // 若指尖滑出某个原本正在按的气泡且已进入横扫，立刻顺势压破它
        for (var bi = 0; bi < state.bubbles.length; bi++) {
          var ob = state.bubbles[bi];
          if (!ob.popped && ob.pressing && !hitMap[ob.id]) {
            ob.pressing = false;
            if (isSwiping) {
              popBubble(ob, events);
            } else if (ob.pressDepth > 0) {
              ob.reboundTimer = 0.18;
              events.push({
                type: 'BUBBLE_REBOUND',
                bubbleId: ob.id,
                x: ob.x,
                y: ob.y
              });
            }
          }
        }
      } else {
        // 指针抬起：未破气泡触发弹性阻尼回弹
        for (var ri = 0; ri < state.bubbles.length; ri++) {
          var rb = state.bubbles[ri];
          if (!rb.popped && rb.pressing) {
            rb.pressing = false;
            if (rb.pressDepth > 0 && rb.pressDepth < 1) {
              rb.reboundTimer = 0.18;
              events.push({
                type: 'BUBBLE_REBOUND',
                bubbleId: rb.id,
                x: rb.x,
                y: rb.y
              });
            }
          }
        }
        if (!pDown) {
          activeTouchIds = {};
          pointerMaxMove = 0;
        }
      }

      // 更新所有未破且未按住气泡的二阶弹簧阻尼回弹
      for (var si = 0; si < state.bubbles.length; si++) {
        var sb = state.bubbles[si];
        if (!sb.popped && !sb.pressing) {
          if (sb.reboundTimer > 0) {
            sb.reboundTimer = Math.max(0, sb.reboundTimer - dt);
          }
          if (Math.abs(sb.pressDepth) > 0.0005 || Math.abs(sb.pressVel) > 0.0005) {
            sb.pressVel += -sb.pressDepth * 140 * dt;
            sb.pressVel *= Math.pow(0.84, dt * 60);
            sb.pressDepth += sb.pressVel * dt;
            if (sb.pressDepth < 0) {
              sb.pressDepth = 0;
              sb.pressVel = -sb.pressVel * 0.25;
            }
            if (Math.abs(sb.pressDepth) < 0.002 && Math.abs(sb.pressVel) < 0.01) {
              sb.pressDepth = 0;
              sb.pressVel = 0;
            }
          }
        }
      }

      prevPointerDown = pDown;
      return events;
    }

    function applyAction(action) {
      action = action || {};
      var events = [];
      var type = action.type;

      if (type === 'SET_PAUSED') {
        state.paused = !!action.paused;
        return { ok: true, events: events };
      }

      if (type === 'SET_MODE') {
        var nextMode = action.mode === 'timed' ? 'timed' : 'free';
        state.mode = nextMode;
        state.paused = false;
        state.twistPhase = 'none';
        state.twistAmount = 0;
        state.twistBurstQueue = [];
        state.score = 0;
        state.combo = 0;
        state.comboTimer = 0;
        state.maxCombo = 0;
        state.peakCPS = 0;
        state.currentCPS = 0;
        state.sessionPopped = 0;
        state.rollsCleared = 0;
        state.twistPopped = 0;
        state.popTimestamps = [];
        state.waveHistory = [];
        state.elapsed = 0;
        state.remainingSec = nextMode === 'timed' ? 30.0 : 0;
        state.phase = nextMode === 'timed' ? 'TIMED_READY' : 'IDLE_SHEET';
        state.rollIndex += 1;
        rebuildSheet(state.materialId);
        return { ok: true, events: events };
      }

      if (type === 'RESTART_TIMED') {
        state.mode = 'timed';
        state.paused = false;
        state.twistPhase = 'none';
        state.twistAmount = 0;
        state.twistBurstQueue = [];
        state.score = 0;
        state.combo = 0;
        state.comboTimer = 0;
        state.maxCombo = 0;
        state.peakCPS = 0;
        state.currentCPS = 0;
        state.sessionPopped = 0;
        state.rollsCleared = 0;
        state.twistPopped = 0;
        state.popTimestamps = [];
        state.waveHistory = [];
        state.elapsed = 0;
        state.remainingSec = 30.0;
        state.phase = 'TIMED_READY';
        state.rollIndex += 1;
        rebuildSheet(state.materialId);
        return { ok: true, events: events };
      }

      if (type === 'SELECT_MATERIAL') {
        var matId = action.materialId;
        if (!Data.MATERIAL_MAP[matId]) {
          return { ok: false, events: events, reason: '未知材质' };
        }
        if (state.unlockedMaterials.indexOf(matId) < 0) {
          var matDef = Data.MATERIAL_MAP[matId];
          return {
            ok: false,
            events: events,
            reason: '累计捏破 ' + matDef.unlockPopped + ' 颗自动解锁' + matDef.name
          };
        }
        if (state.materialId !== matId) {
          state.materialId = matId;
          state.rollIndex += 1;
          rebuildSheet(matId);
          state.twistPhase = 'none';
          state.twistAmount = 0;
          state.twistBurstQueue = [];
          if (state.mode === 'free') {
            state.phase = 'IDLE_SHEET';
          }
        }
        return { ok: true, events: events };
      }

      if (type === 'START_TWIST') {
        if (state.paused) return { ok: false, events: events, reason: '当前已暂停' };
        if (state.remainingCount < 6) {
          return { ok: false, events: events, reason: '剩余气泡不足 6 颗' };
        }
        if (state.phase === 'TIMED_READY') {
          state.phase = 'TIMED_PLAYING';
        }
        if (state.phase !== 'IDLE_SHEET' && state.phase !== 'TIMED_PLAYING') {
          return { ok: false, events: events, reason: '当前状态不可拧卷' };
        }
        state.phase = 'TWISTING';
        state.twistPhase = 'charging';
        state.twistAmount = Math.max(state.twistAmount, 0.12);
        events.push({ type: 'TWIST_START' });
        return { ok: true, events: events };
      }

      if (type === 'RELEASE_TWIST') {
        if (state.phase !== 'TWISTING' || state.twistPhase !== 'charging') {
          return { ok: false, events: events, reason: '未处于蓄力状态' };
        }
        var unpopped = [];
        for (var ui = 0; ui < state.bubbles.length; ui++) {
          if (!state.bubbles[ui].popped) unpopped.push(state.bubbles[ui].id);
        }
        for (var s = unpopped.length - 1; s > 0; s--) {
          var rj = Math.floor(rng() * (s + 1));
          var sw = unpopped[s];
          unpopped[s] = unpopped[rj];
          unpopped[rj] = sw;
        }
        var targetCount = Math.min(unpopped.length, 8 + Math.floor(rng() * 5));
        state.twistBurstQueue = unpopped.slice(0, targetCount);
        state.twistBurstTotal = state.twistBurstQueue.length;
        state.twistBurstTimer = 0;
        state.twistPhase = 'bursting';
        return { ok: true, events: events };
      }

      if (type === 'TEAR_NEW_SHEET') {
        if (state.phase === 'TEARING') {
          return { ok: false, events: events, reason: '正在换卷中' };
        }
        state.rollIndex += 1;
        state.phase = 'TEARING';
        state.tearProgress = 0;
        state.twistPhase = 'none';
        state.twistAmount = 0;
        state.twistBurstQueue = [];
        events.push({
          type: 'SHEET_TEAR_START',
          nextRollIndex: state.rollIndex
        });
        return { ok: true, events: events };
      }

      return { ok: false, events: events, reason: '未知操作' };
    }

    function getSummary() {
      return state.lastSummary || buildSummary();
    }

    function getState() {
      return {
        phase: state.phase,
        mode: state.mode,
        paused: state.paused,
        materialId: state.materialId,
        unlockedMaterials: state.unlockedMaterials.slice(),
        rollIndex: state.rollIndex,
        bubbles: state.bubbles.map(function (b) { return Object.assign({}, b); }),
        remainingCount: state.remainingCount,
        elapsed: state.elapsed,
        remainingSec: state.remainingSec,
        score: state.score,
        combo: state.combo,
        maxCombo: state.maxCombo,
        peakCPS: state.peakCPS,
        currentCPS: state.currentCPS,
        totalPopped: state.totalPopped,
        sessionPopped: state.sessionPopped,
        rollsCleared: state.rollsCleared,
        twistPopped: state.twistPopped,
        twistAmount: state.twistAmount,
        tearProgress: state.tearProgress,
        waveHistory: state.waveHistory.slice(),
        bubbleCounts: Object.assign({}, state.bubbleCounts),
        lastSummary: state.lastSummary ? Object.assign({}, state.lastSummary) : null
      };
    }

    return {
      step: step,
      applyAction: applyAction,
      getState: getState,
      getSummary: getSummary
    };
  }

  return {
    createEngine: createEngine
  };
});
