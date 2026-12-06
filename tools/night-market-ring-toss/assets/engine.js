(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./data.js'));
  } else {
    root.RT_ENGINE = factory(root.RT_DATA);
  }
})(typeof window !== 'undefined' ? window : globalThis, function (DATA) {
  'use strict';

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createEngine(seed) {
    var rng = mulberry32(seed || 20261203);
    var state = null;
    var nextRingUid = 1;
    var nextPrizeUid = 1;

    function makePrizeInstance(slot, prizeKey, idx) {
      var proto = DATA.PRIZES[prizeKey || slot.prize];
      return {
        uid: nextPrizeUid++,
        slotIndex: idx,
        prizeId: proto.id,
        name: proto.name,
        rarity: proto.rarity,
        score: proto.score,
        estValue: proto.estValue,
        neckR: proto.neckR,
        rimR: proto.rimR,
        color: proto.color,
        accent: proto.accent,
        shape: proto.shape,
        baseX: slot.x,
        baseZ: slot.z,
        x: slot.x,
        z: slot.z,
        moveAmp: slot.moveAmp || 0,
        moveSpeed: slot.moveSpeed || 0,
        duckSpeed: slot.duckSpeed || 0,
        phase: slot.phase || idx * 0.9,
        duckAmount: 0,
        caught: false,
        caughtAnim: 0,
        refillTimer: 0,
        spawnAnim: 1.0,
        wobble: 0
      };
    }

    function buildPrizes(stall) {
      var list = [];
      for (var i = 0; i < stall.layout.length; i++) {
        list.push(makePrizeInstance(stall.layout[i], stall.layout[i].prize, i));
      }
      return list;
    }

    function initRound(stallIndex, keepProgress) {
      var idx = Math.max(0, Math.min(DATA.STALLS.length - 1, stallIndex || 0));
      var stall = DATA.STALLS[idx];
      var prevBest = state ? state.bestScore : 0;
      var prevUnlocked = (keepProgress && state && state.unlocked) ? state.unlocked : {};
      var prevMaxLevel = (keepProgress && state && state.maxUnlockedLevel) ? state.maxUnlockedLevel : 1;
      var prevThrowMode = (state && state.throwMode) || 'toss';
      var prevAzimuth = (state && typeof state.launchAzimuth === 'number') ? state.launchAzimuth : 0;

      state = {
        phase: 'playing',
        stallIndex: idx,
        stallId: stall.id,
        level: stall.level,
        stallName: stall.name,
        targetCatches: stall.targetCatches,
        ringsTotal: stall.ringsPerRound,
        ringsLeft: stall.ringsPerRound,
        ringsThrown: 0,
        catches: 0,
        score: 0,
        estTotal: 0,
        bestScore: prevBest,
        maxUnlockedLevel: Math.max(1, Math.min(DATA.STALLS.length, prevMaxLevel)),
        combo: 0,
        maxCombo: 0,
        goldRingReady: false,
        nextRingColorIdx: 0,
        throwMode: prevThrowMode, // 'toss' (高抛) | 'roll' (滚圈)
        launchAzimuth: prevAzimuth, // 玩家环绕摊位的方位角（弧度，0=正前方）
        wind: stall.windMax > 0 ? (rng() * 2 - 1) * stall.windMax : 0,
        time: 0,
        shakeTime: 0,
        shakeAmp: 0,
        aiming: false,
        aimX: 0,
        aimPower: 0.45,
        hasThrownOnce: false,
        prizes: buildPrizes(stall),
        activeRings: [],
        settledRings: [],
        caughtList: [],
        floatingTexts: [],
        events: [],
        unlocked: prevUnlocked
      };
      return state;
    }

    function emit(type, payload) {
      state.events.push({ type: type, payload: payload || {} });
    }

    function addFloatText(x, z, y, text, tone) {
      state.floatingTexts.push({
        x: x,
        z: z,
        y: y,
        text: text,
        tone: tone || 'catch',
        life: 1.15,
        maxLife: 1.15
      });
    }

    // 根据玩家当前环绕方位角计算出手原点与落点目标（支持任意方向/角度投掷）
    function getLaunchBasis(azimuth) {
      var az = azimuth || 0;
      var centerZ = 0.54;
      var standR = 0.72;
      // 玩家站在以 (0, centerZ) 为圆心、半径 standR 的环绕弧线上
      // az = 0 时，玩家在 (0, centerZ - standR) = (0, -0.18)，面朝 +Z 方向（远离自己、推向摊位深处）
      var startX = Math.sin(az) * standR;
      var startZ = centerZ - Math.cos(az) * standR;
      // 前向单位向量（指向摊位中心）与右向单位向量
      var fwdX = -Math.sin(az);
      var fwdZ = Math.cos(az);
      var rightX = Math.cos(az);
      var rightZ = Math.sin(az);
      return {
        startX: startX,
        startZ: startZ,
        fwdX: fwdX,
        fwdZ: fwdZ,
        rightX: rightX,
        rightZ: rightZ
      };
    }

    function computeLaunchVelocity(aimX, power, mode, azimuth) {
      var p = Math.max(0.05, Math.min(1.0, power));
      var ax = Math.max(-0.92, Math.min(0.92, aimX || 0));
      var useMode = mode || (state && state.throwMode) || 'toss';
      var az = (typeof azimuth === 'number') ? azimuth : (state ? state.launchAzimuth : 0);

      // 当 az === 0 时与原坐标系完全对齐（targetZ = 0.16 + p * 0.80），保证老关卡与单测精准一致
      var basis = getLaunchBasis(az);
      var forwardDist = 0.34 + p * 0.80;
      var targetX, targetZ;
      if (Math.abs(az) < 0.001) {
        targetX = ax;
        targetZ = 0.16 + p * 0.80;
      } else {
        targetX = Math.max(-0.92, Math.min(0.92, basis.startX + basis.fwdX * forwardDist + basis.rightX * ax * 0.72));
        targetZ = Math.max(0.08, Math.min(1.02, basis.startZ + basis.fwdZ * forwardDist + basis.rightZ * ax * 0.72));
      }

      var dx = targetX - basis.startX;
      var dz = targetZ - basis.startZ;
      var horizDist = Math.max(0.18, Math.sqrt(dx * dx + dz * dz));

      if (useMode === 'roll') {
        // 滚圈模式：沿台面贴地高速滚动，带真实地面滚动阻力减速
        var decel = 1.05;
        var v0 = Math.sqrt(2 * decel * horizDist);
        var travelTime = v0 / decel;
        return {
          mode: 'roll',
          startX: basis.startX,
          startZ: basis.startZ,
          startY: 0.085,
          vx: (dx / horizDist) * v0,
          vz: (dz / horizDist) * v0,
          vy: 0,
          decel: decel,
          gravity: 3.1,
          flightTime: travelTime,
          targetX: targetX,
          targetZ: targetZ
        };
      }

      // 高抛模式：更有立体感的真实高抛物线（腾空更高、滞空更舒展）
      var flightTime = 0.64 + p * 0.42;
      var gravity = 3.15;
      var startY = 0.16;
      var vy0 = (0.02 - startY + 0.5 * gravity * flightTime * flightTime) / flightTime;
      var vx0 = dx / flightTime;
      var vz0 = dz / flightTime;
      return {
        mode: 'toss',
        startX: basis.startX,
        startZ: basis.startZ,
        startY: startY,
        vx: vx0,
        vz: vz0,
        vy: vy0,
        decel: 0,
        gravity: gravity,
        flightTime: flightTime,
        targetX: targetX,
        targetZ: targetZ
      };
    }

    function previewTrajectory(aimX, power, mode, azimuth) {
      var v = computeLaunchVelocity(aimX, power, mode, azimuth);
      var pts = [];
      var steps = 14;
      var wind = state ? state.wind : 0;
      if (v.mode === 'roll') {
        var speed0 = Math.sqrt(v.vx * v.vx + v.vz * v.vz) || 0.001;
        var dirX = v.vx / speed0;
        var dirZ = v.vz / speed0;
        for (var r = 1; r <= steps; r++) {
          var rt = v.flightTime * (r / steps);
          var dist = Math.max(0, speed0 * rt - 0.5 * v.decel * rt * rt);
          pts.push({
            x: v.startX + dirX * dist + 0.25 * wind * rt * rt,
            z: v.startZ + dirZ * dist,
            y: 0.045
          });
        }
        return pts;
      }

      for (var i = 1; i <= steps; i++) {
        var t = (v.flightTime * 0.92) * (i / steps);
        var px = v.startX + v.vx * t + 0.5 * wind * t * t;
        var pz = v.startZ + v.vz * t;
        var py = Math.max(0.02, v.startY + v.vy * t - 0.5 * v.gravity * t * t);
        pts.push({ x: px, z: pz, y: py });
      }
      return pts;
    }

    function throwRing(aimX, power, mode, azimuth) {
      if (!state || state.phase !== 'playing') return false;
      if (state.ringsLeft <= 0) return false;

      var useMode = mode || state.throwMode || 'toss';
      var az = (typeof azimuth === 'number') ? azimuth : state.launchAzimuth;
      var v = computeLaunchVelocity(aimX, power, useMode, az);
      var isGold = state.goldRingReady;
      var color = isGold ? '#f5b82e' : DATA.RING_COLORS[state.nextRingColorIdx % DATA.RING_COLORS.length];

      state.ringsLeft -= 1;
      state.ringsThrown += 1;
      state.hasThrownOnce = true;
      state.goldRingReady = false;
      state.nextRingColorIdx = (state.nextRingColorIdx + 1) % DATA.RING_COLORS.length;
      state.aiming = false;

      state.activeRings.push({
        uid: nextRingUid++,
        mode: v.mode,
        x: v.startX,
        z: v.startZ,
        y: v.startY,
        vx: v.vx,
        vz: v.vz,
        vy: v.vy,
        decel: v.decel,
        gravity: v.gravity,
        heading: Math.atan2(v.vx, v.vz),
        isGold: isGold,
        color: color,
        ringR: isGold ? 0.098 : 0.076,
        bounces: 0,
        spin: 0,
        rollAngle: 0,
        tiltAmp: v.mode === 'roll' ? 0 : 0.36,
        tipping: 0,
        age: 0,
        settled: false,
        caughtPrizeUid: null
      });

      emit('throw', { isGold: isGold, aimX: aimX, power: power, mode: v.mode });
      return true;
    }

    function commitCatch(ring, bestPrize) {
      bestPrize.caught = true;
      bestPrize.caughtAnim = 1.0;
      bestPrize.refillTimer = 0.95;

      ring.x = bestPrize.x;
      ring.z = bestPrize.z;
      ring.y = 0.02;
      ring.vx = 0;
      ring.vz = 0;
      ring.vy = 0;
      ring.settled = true;
      ring.caughtPrizeUid = bestPrize.uid;

      state.catches += 1;
      state.combo += 1;
      if (state.combo > state.maxCombo) state.maxCombo = state.combo;

      var comboMult = state.combo >= 4 ? 1.5 : (state.combo >= 2 ? 1.2 : 1.0);
      var goldMult = ring.isGold ? 2.0 : 1.0;
      var gainedScore = Math.round(bestPrize.score * comboMult * goldMult);
      var gainedEst = Math.round(bestPrize.estValue * goldMult);
      state.score += gainedScore;
      state.estTotal += gainedEst;
      if (state.score > state.bestScore) state.bestScore = state.score;

      state.unlocked[bestPrize.prizeId] = (state.unlocked[bestPrize.prizeId] || 0) + 1;
      state.caughtList.push({
        prizeId: bestPrize.prizeId,
        name: bestPrize.name,
        rarity: bestPrize.rarity,
        gainedScore: gainedScore,
        gainedEst: gainedEst,
        isGold: ring.isGold
      });

      var unlockedGold = false;
      if (state.combo > 0 && state.combo % 3 === 0) {
        state.goldRingReady = true;
        unlockedGold = true;
      }

      state.shakeTime = bestPrize.rarity === 'epic' ? 0.24 : 0.12;
      state.shakeAmp = bestPrize.rarity === 'epic' ? 6 : 3;

      addFloatText(
        bestPrize.x,
        bestPrize.z,
        0.22,
        (ring.mode === 'roll' ? '滚圈套中 ' : '套中 ') + bestPrize.name + ' +' + gainedScore + '分',
        bestPrize.rarity === 'epic' ? 'epic' : 'catch'
      );
      if (unlockedGold) {
        addFloatText(bestPrize.x, bestPrize.z, 0.36, '三连中：下发加宽金圈', 'gold');
      }

      emit('catch', {
        prizeUid: bestPrize.uid,
        prizeId: bestPrize.prizeId,
        x: bestPrize.x,
        z: bestPrize.z,
        name: bestPrize.name,
        rarity: bestPrize.rarity,
        gainedScore: gainedScore,
        combo: state.combo,
        unlockedGold: unlockedGold
      });
    }

    function findNearestPrize(x, z) {
      var bestPrize = null;
      var bestDist = 999;
      for (var i = 0; i < state.prizes.length; i++) {
        var p = state.prizes[i];
        if (p.caught) continue;
        var dx = x - p.x;
        var dz = (z - p.z) * 1.12;
        var d = Math.sqrt(dx * dx + dz * dz);
        if (d < bestDist) {
          bestDist = d;
          bestPrize = p;
        }
      }
      return { prize: bestPrize, dist: bestDist };
    }

    function resolveLanding(ring) {
      var nearest = findNearestPrize(ring.x, ring.z);
      var bestPrize = nearest.prize;
      var bestDist = nearest.dist;

      if (bestPrize) {
        var catchR = bestPrize.neckR + (ring.isGold ? 0.028 : 0.0) + (ring.mode === 'roll' ? 0.015 : 0.0);
        var gooseDodged = false;
        if (bestPrize.shape === 'goose' && bestPrize.duckAmount > 0.55) {
          catchR *= 0.55;
          gooseDodged = true;
        }

        if (bestDist <= catchR) {
          commitCatch(ring, bestPrize);
          return true;
        }

        if (bestDist <= bestPrize.rimR && ring.bounces < 2) {
          var nx = (ring.x - bestPrize.x) / (bestDist || 0.01);
          var nz = (ring.z - bestPrize.z) / (bestDist || 0.01);
          ring.bounces += 1;
          ring.mode = 'toss';
          ring.vy = 0.50 - ring.bounces * 0.13;
          ring.vx = nx * (0.30 + rng() * 0.15);
          ring.vz = nz * (0.18 + rng() * 0.10);
          ring.tiltAmp = 0.65;
          bestPrize.wobble = 1.0;

          if (gooseDodged) {
            addFloatText(bestPrize.x, bestPrize.z, 0.22, '鹅缩脖子躲开了', 'miss');
            emit('goose_dodge', { x: bestPrize.x, z: bestPrize.z });
          } else {
            addFloatText(ring.x, ring.z, 0.16, '碰边弹开了', 'miss');
            emit('rim_bounce', { x: ring.x, z: ring.z });
          }
          return false;
        }
      }

      if (ring.bounces === 0 && ring.mode !== 'roll') {
        ring.bounces = 1;
        ring.y = 0.015;
        ring.vy = 0.24;
        ring.vx *= 0.38;
        ring.vz *= 0.34;
        ring.tiltAmp = 0.42;
        emit('floor_hit', {});
        return false;
      }

      ring.y = 0.0;
      ring.vx = 0;
      ring.vz = 0;
      ring.vy = 0;
      ring.settled = true;
      state.combo = 0;
      emit('miss', {});
      return true;
    }

    function stepRollRing(ring, safeDt) {
      var speed = Math.sqrt(ring.vx * ring.vx + ring.vz * ring.vz);
      if (speed > 0.001) {
        var nextSpd = Math.max(0, speed - ring.decel * safeDt);
        var scale = nextSpd / speed;
        ring.vx = ring.vx * scale + state.wind * 0.45 * safeDt;
        ring.vz = ring.vz * scale;
        ring.x += ring.vx * safeDt;
        ring.z += ring.vz * safeDt;
        ring.heading = Math.atan2(ring.vx, ring.vz);
        ring.rollAngle += speed * safeDt * 12.5;
      }

      // 滚圈减速时产生真实倾倒晃动
      ring.tipping = Math.max(0, Math.min(1, 1 - speed / 0.55));
      ring.y = Math.max(0.02, 0.085 * (1 - ring.tipping * 0.72));

      if (ring.x < -0.96) { ring.x = -0.96; ring.vx = Math.abs(ring.vx) * 0.45; emit('floor_hit', {}); }
      if (ring.x > 0.96) { ring.x = 0.96; ring.vx = -Math.abs(ring.vx) * 0.45; emit('floor_hit', {}); }
      if (ring.z > 1.04) { ring.z = 1.04; ring.vz = -Math.abs(ring.vz) * 0.40; emit('floor_hit', {}); }

      // 滚动途中路过奖品：速度适中且对准脖子直接翻扣套住！速度过快则擦边弹开
      var nearest = findNearestPrize(ring.x, ring.z);
      if (nearest.prize) {
        var p = nearest.prize;
        var catchR = p.neckR + (ring.isGold ? 0.032 : 0.014);
        var gooseDodged = (p.shape === 'goose' && p.duckAmount > 0.55);
        if (gooseDodged) catchR *= 0.55;

        if (nearest.dist <= catchR && speed <= 1.25) {
          commitCatch(ring, p);
          return true;
        }
        if (nearest.dist <= p.rimR * 0.86 && speed > 0.45 && ring.bounces < 1) {
          var nx = (ring.x - p.x) / (nearest.dist || 0.01);
          var nz = (ring.z - p.z) / (nearest.dist || 0.01);
          ring.bounces += 1;
          ring.vx = nx * (0.35 + speed * 0.28);
          ring.vz = nz * (0.28 + speed * 0.22);
          p.wobble = 1.0;
          if (gooseDodged) {
            addFloatText(p.x, p.z, 0.22, '鹅缩脖子躲开了', 'miss');
            emit('goose_dodge', { x: p.x, z: p.z });
          } else {
            addFloatText(ring.x, ring.z, 0.16, '滚太快撞偏了', 'miss');
            emit('rim_bounce', { x: ring.x, z: ring.z });
          }
          return false;
        }
      }

      // 滚停后落地判定
      if (speed <= 0.09 || ring.age > 3.2) {
        return resolveLanding(ring);
      }
      return false;
    }

    function checkRoundOver() {
      if (state.phase !== 'playing') return;
      if (state.ringsLeft <= 0 && state.activeRings.length === 0) {
        state.phase = 'round_over';
        var passed = state.catches >= state.targetCatches;
        if (passed && state.level < DATA.STALLS.length) {
          state.maxUnlockedLevel = Math.max(state.maxUnlockedLevel, state.level + 1);
        }
        var stars = state.catches >= state.targetCatches + 3 ? 3 : (passed ? 2 : (state.catches >= 2 ? 1 : 0));
        emit('round_over', {
          score: state.score,
          estTotal: state.estTotal,
          catches: state.catches,
          targetCatches: state.targetCatches,
          passed: passed,
          stars: stars,
          ringsThrown: state.ringsThrown,
          maxCombo: state.maxCombo
        });
      }
    }

    function step(dt, input) {
      if (!state) initRound(0, true);
      var safeDt = Math.min(Math.max(dt || 0, 0), 0.05);
      state.events = [];

      if (input) {
        if (input.aiming !== undefined) state.aiming = !!input.aiming;
        if (typeof input.aimX === 'number') state.aimX = Math.max(-0.92, Math.min(0.92, input.aimX));
        if (typeof input.aimPower === 'number') state.aimPower = Math.max(0.05, Math.min(1.0, input.aimPower));
        if (typeof input.launchAzimuth === 'number') state.launchAzimuth = input.launchAzimuth;
      }

      if (state.phase !== 'playing') return state;

      state.time += safeDt;
      if (state.shakeTime > 0) state.shakeTime = Math.max(0, state.shakeTime - safeDt);

      var stall = DATA.STALLS[state.stallIndex] || DATA.STALLS[0];
      for (var i = 0; i < state.prizes.length; i++) {
        var p = state.prizes[i];
        if (p.caught) {
          if (p.caughtAnim > 0) p.caughtAnim = Math.max(0, p.caughtAnim - safeDt * 1.9);
          if (p.refillTimer > 0 && state.ringsLeft > 0) {
            p.refillTimer -= safeDt;
            if (p.refillTimer <= 0) {
              var slot = stall.layout[p.slotIndex];
              var pool = stall.refillPool || ['tall_bottle', 'duck', 'panda'];
              var nextKey = p.rarity === 'epic' ? slot.prize : pool[Math.floor(rng() * pool.length)];
              var fresh = makePrizeInstance(slot, nextKey, p.slotIndex);
              state.prizes[i] = fresh;
              emit('refill', { prizeUid: fresh.uid, x: fresh.x, z: fresh.z, name: fresh.name });
              continue;
            }
          }
        } else {
          if (p.spawnAnim > 0) p.spawnAnim = Math.max(0, p.spawnAnim - safeDt * 2.8);
          if (p.moveAmp > 0) {
            p.x = p.baseX + Math.sin(state.time * p.moveSpeed + p.phase) * p.moveAmp;
          }
          if (p.duckSpeed > 0) {
            var wave = Math.sin(state.time * p.duckSpeed + p.phase);
            p.duckAmount = wave > 0.25 ? (wave - 0.25) / 0.75 : 0;
          }
          if (p.wobble > 0) p.wobble = Math.max(0, p.wobble - safeDt * 2.8);
        }
      }

      var nextActive = [];
      for (var r = 0; r < state.activeRings.length; r++) {
        var ring = state.activeRings[r];
        ring.age += safeDt;

        if (ring.mode === 'roll') {
          var rollDone = stepRollRing(ring, safeDt);
          if (rollDone) {
            state.settledRings.push(ring);
            if (state.settledRings.length > 6) state.settledRings.shift();
          } else {
            nextActive.push(ring);
          }
          continue;
        }

        ring.vx += state.wind * safeDt;
        ring.x += ring.vx * safeDt;
        ring.z += ring.vz * safeDt;
        ring.vy -= ring.gravity * safeDt;
        ring.y += ring.vy * safeDt;
        ring.spin += safeDt * 11.5;

        if (ring.x < -0.96) { ring.x = -0.96; ring.vx = Math.abs(ring.vx) * 0.4; }
        if (ring.x > 0.96) { ring.x = 0.96; ring.vx = -Math.abs(ring.vx) * 0.4; }
        if (ring.z > 1.04) { ring.z = 1.04; ring.vz = -Math.abs(ring.vz) * 0.35; }

        if (ring.y <= 0.03 && ring.vy <= 0) {
          var done = resolveLanding(ring);
          if (done) {
            state.settledRings.push(ring);
            if (state.settledRings.length > 6) state.settledRings.shift();
          } else {
            nextActive.push(ring);
          }
        } else {
          nextActive.push(ring);
        }
      }
      state.activeRings = nextActive;

      var nextTexts = [];
      for (var m = 0; m < state.floatingTexts.length; m++) {
        var ft = state.floatingTexts[m];
        ft.life -= safeDt;
        if (ft.life > 0) {
          ft.y += 0.14 * safeDt;
          nextTexts.push(ft);
        }
      }
      state.floatingTexts = nextTexts;

      checkRoundOver();
      return state;
    }

    function applyAction(action) {
      if (!action || !action.type) return state;
      if (action.type === 'throw') {
        throwRing(action.aimX || 0, action.power || 0.5, action.mode, action.azimuth);
      } else if (action.type === 'set_throw_mode') {
        if (state && (action.mode === 'toss' || action.mode === 'roll')) {
          state.throwMode = action.mode;
        }
      } else if (action.type === 'set_azimuth') {
        if (state && typeof action.azimuth === 'number') {
          state.launchAzimuth = action.azimuth;
        }
      } else if (action.type === 'pause') {
        if (state && state.phase === 'playing') state.phase = 'paused';
      } else if (action.type === 'resume') {
        if (state && state.phase === 'paused') state.phase = 'playing';
      } else if (action.type === 'restart') {
        initRound(state ? state.stallIndex : 0, true);
      } else if (action.type === 'next_level') {
        var nextIdx = state ? Math.min(DATA.STALLS.length - 1, state.stallIndex + 1) : 0;
        var nextStall = DATA.STALLS[nextIdx];
        if (state && nextStall && nextStall.level <= state.maxUnlockedLevel) {
          initRound(nextIdx, true);
        }
      } else if (action.type === 'select_stall') {
        var targetIdx = Math.max(0, Math.min(DATA.STALLS.length - 1, action.stallIndex || 0));
        var targetStall = DATA.STALLS[targetIdx];
        if (!state || (targetStall && targetStall.level <= state.maxUnlockedLevel)) {
          initRound(targetIdx, true);
        }
      } else if (action.type === 'load_progress') {
        if (state && action.bestScore > state.bestScore) state.bestScore = action.bestScore;
        if (state && action.maxUnlockedLevel > state.maxUnlockedLevel) {
          state.maxUnlockedLevel = Math.min(DATA.STALLS.length, Math.max(1, action.maxUnlockedLevel));
        }
        if (state && action.unlocked) state.unlocked = action.unlocked;
      }
      return state;
    }

    initRound(0, false);

    return {
      step: step,
      getState: function () { return state; },
      applyAction: applyAction,
      throwRing: throwRing,
      previewTrajectory: previewTrajectory,
      getLaunchBasis: getLaunchBasis
    };
  }

  return {
    createEngine: createEngine
  };
});
