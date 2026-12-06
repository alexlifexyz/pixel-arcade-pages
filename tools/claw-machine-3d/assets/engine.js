(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./data.js'));
  } else {
    root.CM_ENGINE = factory(root.CM_DATA);
  }
})(typeof window !== 'undefined' ? window : globalThis, function (DATA) {
  'use strict';

  var B = DATA.BOUNDS;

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
    var rng = mulberry32(seed || 20261204);
    var nextDollUid = 1;
    var state = null;

    function spawnDoll(dollId, x, y, z) {
      var proto = DATA.DOLL_MAP[dollId] || DATA.DOLLS[0];
      return {
        uid: nextDollUid++,
        dollId: proto.id,
        seriesId: proto.seriesId || 'cream_pets',
        name: proto.name,
        rarity: proto.rarity,
        rarityLabel: proto.rarityLabel,
        score: proto.score,
        r: proto.radius,
        weight: proto.weight,
        bodyColor: proto.bodyColor,
        accentColor: proto.accentColor,
        cheekColor: proto.cheekColor,
        shape: proto.shape,
        x: x,
        y: y,
        z: z,
        vx: (rng() - 0.5) * 0.15,
        vy: 0,
        vz: (rng() - 0.5) * 0.15,
        rx: (rng() - 0.5) * 0.35,
        ry: (rng() - 0.5) * 1.4,
        rz: (rng() - 0.5) * 0.35,
        vrx: 0,
        vry: 0,
        vrz: 0,
        grabbed: false,
        won: false
      };
    }

    function pickRandomDollId(seriesId) {
      var pool = DATA.getSeriesDolls ? DATA.getSeriesDolls(seriesId) : DATA.DOLLS;
      var commons = [];
      var rares = [];
      var epics = [];
      var hiddens = [];
      for (var i = 0; i < pool.length; i++) {
        var r = pool[i].rarity;
        if (r === 'hidden') hiddens.push(pool[i].id);
        else if (r === 'epic') epics.push(pool[i].id);
        else if (r === 'rare') rares.push(pool[i].id);
        else commons.push(pool[i].id);
      }
      var roll = rng();
      if (roll < 0.09 && hiddens.length) return hiddens[Math.floor(rng() * hiddens.length)];
      if (roll < 0.22 && epics.length) return epics[Math.floor(rng() * epics.length)];
      if (roll < 0.56 && rares.length) return rares[Math.floor(rng() * rares.length)];
      if (commons.length) return commons[Math.floor(rng() * commons.length)];
      return pool[0].id;
    }

    function populateInitialPile(seriesId) {
      var pool = DATA.getSeriesDolls ? DATA.getSeriesDolls(seriesId) : DATA.DOLLS;
      // 每个系列 8 款（索引 0-2 经典、3-5 人气、6 珍藏、7 隐藏），保证 18 只合理堆叠且珍藏/隐藏在显眼位
      var order = [7, 6, 3, 2, 1, 0, 4, 5, 6, 0, 1, 2, 3, 4, 5, 0, 1, 2];
      var list = [];
      for (var i = 0; i < order.length; i++) {
        var idx = order[i] % pool.length;
        var x = -0.25 + rng() * 1.22;
        var z = -0.78 + rng() * 1.54;
        if (x < B.chuteMaxX + 0.12 && z > B.chuteMinZ - 0.12) {
          x = 0.05 + rng() * 0.90;
        }
        var y = 0.28 + Math.floor(i / 6) * 0.42 + rng() * 0.12;
        list.push(spawnDoll(pool[idx].id, x, y, z));
      }
      return list;
    }

    function settleDollsCalmly() {
      for (var w = 0; w < 90; w++) stepPhysics(0.016);
      for (var k = 0; k < state.dolls.length; k++) {
        var dk = state.dolls[k];
        dk.vx = 0; dk.vy = 0; dk.vz = 0;
        dk.vrx = 0; dk.vry = 0; dk.vrz = 0;
        dk.rx *= 0.35;
        dk.rz *= 0.35;
      }
    }

    function initGame(keepCollection, seriesId) {
      var prevBest = state ? state.bestScore : 0;
      var prevUnlocked = (keepCollection && state && state.unlocked) ? state.unlocked : {};
      var prevSeries = seriesId || (state && state.currentSeriesId) || 'cream_pets';
      var prevPlays = (keepCollection && state && state.playsLeft > 0) ? Math.max(state.playsLeft, 12) : 12;
      state = {
        phase: 'playing',
        currentSeriesId: prevSeries,
        clawPhase: 'ready',
        clawPhaseTimer: 0,
        clawX: 0.22,
        clawZ: 0.05,
        clawY: 2.02,
        clawOpen: 0.22,
        clawSwayX: 0,
        clawSwayZ: 0,
        grabbedUid: null,
        grabOffsetX: 0,
        grabOffsetZ: 0,
        willSlipAtY: -1,
        playsLeft: prevPlays,
        playsTotal: prevPlays,
        missStreak: 0,
        powerClawActive: false,
        score: keepCollection && state ? state.score : 0,
        bestScore: prevBest,
        caughtCount: keepCollection && state ? state.caughtCount : 0,
        caughtList: keepCollection && state ? state.caughtList : [],
        unlocked: prevUnlocked,
        dolls: populateInitialPile(prevSeries),
        time: 0,
        joyX: 0,
        joyZ: 0,
        dropPressed: false,
        events: []
      };
      settleDollsCalmly();
      return state;
    }

    function emit(type, payload) {
      state.events.push({ type: type, payload: payload || {} });
    }

    function isInChute(x, z) {
      return x < B.chuteMaxX && z > B.chuteMinZ;
    }

    function stepPhysics(dt) {
      var sub = 3;
      var sdt = dt / sub;
      var dolls = state.dolls;

      for (var s = 0; s < sub; s++) {
        for (var i = 0; i < dolls.length; i++) {
          var d = dolls[i];
          if (d.won || d.grabbed) continue;

          d.vy -= 9.8 * sdt;
          d.x += d.vx * sdt;
          d.y += d.vy * sdt;
          d.z += d.vz * sdt;
          d.rx += d.vrx * sdt;
          d.ry += d.vry * sdt;
          d.rz += d.vrz * sdt;
          d.vrx *= 0.86;
          d.vry *= 0.86;
          d.vrz *= 0.86;
          if (Math.abs(d.vrx) < 0.02) d.vrx = 0;
          if (Math.abs(d.vry) < 0.02) d.vry = 0;
          if (Math.abs(d.vrz) < 0.02) d.vrz = 0;

          if (d.x - d.r < B.minX) { d.x = B.minX + d.r; d.vx = Math.abs(d.vx) * 0.35; }
          if (d.x + d.r > B.maxX) { d.x = B.maxX - d.r; d.vx = -Math.abs(d.vx) * 0.35; }
          if (d.z - d.r < B.minZ) { d.z = B.minZ + d.r; d.vz = Math.abs(d.vz) * 0.35; }
          if (d.z + d.r > B.maxZ) { d.z = B.maxZ - d.r; d.vz = -Math.abs(d.vz) * 0.35; }

          if (d.y - d.r < B.dividerH) {
            if (d.z > B.chuteMinZ - d.r && d.x > B.chuteMaxX - 0.04 && d.x - d.r < B.chuteMaxX + 0.03) {
              d.x = B.chuteMaxX + 0.03 + d.r;
              d.vx = Math.abs(d.vx) * 0.3;
            }
            if (d.x < B.chuteMaxX + d.r && d.z < B.chuteMinZ + 0.04 && d.z + d.r > B.chuteMinZ - 0.03) {
              d.z = B.chuteMinZ - 0.03 - d.r;
              d.vz = -Math.abs(d.vz) * 0.3;
            }
          }

          if (isInChute(d.x, d.z)) {
            if (d.y < -0.55) {
              d.won = true;
              onDollWon(d);
            }
          } else {
            if (d.y - d.r < B.floorY) {
              d.y = B.floorY + d.r;
              if (d.vy < -1.2) emit('doll_thud', { strength: Math.min(1, Math.abs(d.vy) / 5) });
              d.vy = -d.vy * 0.18;
              d.vx *= 0.84;
              d.vz *= 0.84;
              d.vrx *= 0.82;
              d.vry *= 0.82;
              d.vrz *= 0.82;
            }
          }
        }

        for (var a = 0; a < dolls.length; a++) {
          var da = dolls[a];
          if (da.won || da.grabbed) continue;
          for (var b = a + 1; b < dolls.length; b++) {
            var db = dolls[b];
            if (db.won || db.grabbed) continue;
            var dx = db.x - da.x;
            var dy = db.y - da.y;
            var dz = db.z - da.z;
            var minDist = (da.r + db.r) * 0.94;
            var distSq = dx * dx + dy * dy + dz * dz;
            if (distSq > 0.00001 && distSq < minDist * minDist) {
              var dist = Math.sqrt(distSq);
              var pen = (minDist - dist) * 0.52;
              var nx = dx / dist;
              var ny = dy / dist;
              var nz = dz / dist;
              da.x -= nx * pen;
              da.y -= ny * pen;
              da.z -= nz * pen;
              db.x += nx * pen;
              db.y += ny * pen;
              db.z += nz * pen;

              var rvx = db.vx - da.vx;
              var rvy = db.vy - da.vy;
              var rvz = db.vz - da.vz;
              var vn = rvx * nx + rvy * ny + rvz * nz;
              if (vn < 0) {
                var imp = -0.58 * vn;
                da.vx -= nx * imp;
                da.vy -= ny * imp;
                da.vz -= nz * imp;
                db.vx += nx * imp;
                db.vy += ny * imp;
                db.vz += nz * imp;
                da.vrz += nx * imp * 1.4;
                db.vrz -= nx * imp * 1.4;
              }
            }
          }
        }
      }
    }

    function onDollWon(d) {
      state.caughtCount += 1;
      state.score += d.score;
      if (state.score > state.bestScore) state.bestScore = state.score;
      state.missStreak = 0;
      state.powerClawActive = false;
      state.unlocked[d.dollId] = (state.unlocked[d.dollId] || 0) + 1;
      state.caughtList.push({
        dollId: d.dollId,
        seriesId: d.seriesId,
        name: d.name,
        rarity: d.rarity,
        rarityLabel: d.rarityLabel,
        score: d.score
      });
      emit('win_doll', {
        dollId: d.dollId,
        seriesId: d.seriesId,
        name: d.name,
        rarity: d.rarity,
        rarityLabel: d.rarityLabel,
        score: d.score
      });

      var activeCount = 0;
      for (var i = 0; i < state.dolls.length; i++) {
        if (!state.dolls[i].won) activeCount++;
      }
      if (activeCount < 14) {
        var nx = 0.05 + rng() * 0.92;
        var nz = -0.70 + rng() * 1.35;
        state.dolls.push(spawnDoll(pickRandomDollId(state.currentSeriesId), nx, 1.85, nz));
        emit('restock', {});
      }
    }

    function findGrabbedDoll() {
      if (state.grabbedUid === null) return null;
      for (var i = 0; i < state.dolls.length; i++) {
        if (state.dolls[i].uid === state.grabbedUid) return state.dolls[i];
      }
      return null;
    }

    function triggerDrop() {
      if (!state || state.phase !== 'playing') return false;
      if (state.clawPhase !== 'ready') return false;
      if (state.playsLeft <= 0) return false;

      state.playsLeft -= 1;
      state.clawPhase = 'descending';
      state.clawPhaseTimer = 0;
      state.grabbedUid = null;
      state.willSlipAtY = -1;
      state.dropPressed = true;
      emit('claw_drop', { powerClaw: state.powerClawActive });
      return true;
    }

    function stepClaw(dt) {
      var phase = state.clawPhase;
      state.clawPhaseTimer += dt;

      if (phase === 'ready') {
        state.dropPressed = false;
        var moveSpd = 1.15;
        if (Math.abs(state.joyX) > 0.05 || Math.abs(state.joyZ) > 0.05) {
          state.clawX = Math.max(B.minX + 0.24, Math.min(B.maxX - 0.24, state.clawX + state.joyX * moveSpd * dt));
          state.clawZ = Math.max(B.minZ + 0.24, Math.min(B.maxZ - 0.24, state.clawZ + state.joyZ * moveSpd * dt));
          state.clawSwayX += (-state.joyX * 0.16 - state.clawSwayX) * Math.min(1, dt * 8);
          state.clawSwayZ += (-state.joyZ * 0.16 - state.clawSwayZ) * Math.min(1, dt * 8);
        } else {
          state.clawSwayX *= Math.pow(0.08, dt);
          state.clawSwayZ *= Math.pow(0.08, dt);
        }
        state.clawOpen += (0.24 - state.clawOpen) * Math.min(1, dt * 6);
        return;
      }

      if (phase === 'descending') {
        state.clawOpen += (0.88 - state.clawOpen) * Math.min(1, dt * 9);
        state.clawY -= 1.55 * dt;

        var stopY = 0.44;
        for (var i = 0; i < state.dolls.length; i++) {
          var d = state.dolls[i];
          if (d.won) continue;
          var dx = d.x - state.clawX;
          var dz = d.z - state.clawZ;
          var hDist = Math.sqrt(dx * dx + dz * dz);
          if (hDist < d.r + 0.18 && state.clawY - 0.30 <= d.y + d.r) {
            stopY = Math.max(stopY, d.y + 0.24);
            if (hDist > 0.08) {
              d.vx += (dx / hDist) * 0.35 * dt * 10;
              d.vz += (dz / hDist) * 0.35 * dt * 10;
            }
          }
        }
        if (state.clawY <= stopY) {
          state.clawY = stopY;
          state.clawPhase = 'closing';
          state.clawPhaseTimer = 0;
          emit('claw_close', {});
        }
        return;
      }

      if (phase === 'closing') {
        state.clawOpen += (0.16 - state.clawOpen) * Math.min(1, dt * 10);
        if (state.clawPhaseTimer >= 0.42) {
          var best = null;
          var bestDist = 999;
          var grabRadius = state.powerClawActive ? 0.42 : 0.31;
          for (var j = 0; j < state.dolls.length; j++) {
            var dj = state.dolls[j];
            if (dj.won) continue;
            var ddx = dj.x - state.clawX;
            var ddz = dj.z - state.clawZ;
            var ddy = dj.y - (state.clawY - 0.26);
            var hDist2 = Math.sqrt(ddx * ddx + ddz * ddz);
            if (hDist2 <= grabRadius && Math.abs(ddy) <= 0.42 && hDist2 < bestDist) {
              bestDist = hDist2;
              best = dj;
            }
          }
          if (best) {
            best.grabbed = true;
            best.vx = 0; best.vy = 0; best.vz = 0;
            state.grabbedUid = best.uid;
            state.grabOffsetX = (best.x - state.clawX) * 0.45;
            state.grabOffsetZ = (best.z - state.clawZ) * 0.45;
            var slipProb = state.powerClawActive ? 0.0 : Math.max(0.06, (bestDist / grabRadius - 0.35) * 0.75);
            if (rng() < slipProb) {
              state.willSlipAtY = 1.05 + rng() * 0.72;
            }
            emit('claw_grabbed', { name: best.name, rarity: best.rarity, powerClaw: state.powerClawActive });
          } else {
            emit('claw_empty', {});
          }
          state.clawPhase = 'lifting';
          state.clawPhaseTimer = 0;
        }
        return;
      }

      if (phase === 'lifting') {
        state.clawY += 1.25 * dt;
        var gd = findGrabbedDoll();
        if (gd) {
          var sway = Math.sin(state.time * 9) * 0.04;
          gd.x = state.clawX + state.grabOffsetX + sway;
          gd.y = state.clawY - 0.34;
          gd.z = state.clawZ + state.grabOffsetZ;
          gd.rz = sway * 3.0;
          if (state.willSlipAtY > 0 && state.clawY >= state.willSlipAtY) {
            gd.grabbed = false;
            gd.vx = (rng() - 0.5) * 0.45;
            gd.vz = (rng() - 0.5) * 0.45;
            gd.vy = -0.2;
            state.grabbedUid = null;
            state.willSlipAtY = -1;
            emit('claw_slip', { name: gd.name });
          }
        }
        if (state.clawY >= 2.02) {
          state.clawY = 2.02;
          state.clawPhase = 'returning';
          state.clawPhaseTimer = 0;
        }
        return;
      }

      if (phase === 'returning') {
        var targetX = -0.78;
        var targetZ = 0.60;
        var rx = targetX - state.clawX;
        var rz = targetZ - state.clawZ;
        var dist = Math.sqrt(rx * rx + rz * rz);
        var spd = 1.35;
        if (dist <= spd * dt + 0.02) {
          state.clawX = targetX;
          state.clawZ = targetZ;
          state.clawPhase = 'releasing';
          state.clawPhaseTimer = 0;
        } else {
          state.clawX += (rx / dist) * spd * dt;
          state.clawZ += (rz / dist) * spd * dt;
        }
        var gd2 = findGrabbedDoll();
        if (gd2) {
          gd2.x = state.clawX + state.grabOffsetX;
          gd2.y = state.clawY - 0.34;
          gd2.z = state.clawZ + state.grabOffsetZ;
        }
        return;
      }

      if (phase === 'releasing') {
        state.clawOpen += (0.88 - state.clawOpen) * Math.min(1, dt * 10);
        var gd3 = findGrabbedDoll();
        if (gd3) {
          gd3.grabbed = false;
          gd3.vx = 0;
          gd3.vz = 0;
          gd3.vy = -0.35;
          state.grabbedUid = null;
          emit('claw_release', {});
        }
        if (state.clawPhaseTimer >= 0.65) {
          state.clawPhase = 'resetting';
          state.clawPhaseTimer = 0;
        }
        return;
      }

      if (phase === 'resetting') {
        var cx = 0.18 - state.clawX;
        var cz = 0.05 - state.clawZ;
        var d2 = Math.sqrt(cx * cx + cz * cz);
        var rSpd = 1.55;
        if (d2 <= rSpd * dt + 0.02) {
          state.clawX = 0.18;
          state.clawZ = 0.05;
          state.clawPhase = 'ready';
          state.clawPhaseTimer = 0;
          if (state.playsLeft <= 0) {
            emit('session_out_of_plays', {
              score: state.score,
              caughtCount: state.caughtCount
            });
          }
        } else {
          state.clawX += (cx / d2) * rSpd * dt;
          state.clawZ += (cz / d2) * rSpd * dt;
        }
      }
    }

    var caughtBeforeTurn = 0;

    function step(dt, input) {
      if (!state) initGame(true);
      var safeDt = Math.min(Math.max(dt || 0, 0), 0.05);
      state.events = [];

      if (input) {
        if (typeof input.joyX === 'number') state.joyX = Math.max(-1, Math.min(1, input.joyX));
        if (typeof input.joyZ === 'number') state.joyZ = Math.max(-1, Math.min(1, input.joyZ));
      }

      if (state.phase !== 'playing') return state;

      var prevPhase = state.clawPhase;
      if (prevPhase === 'ready') caughtBeforeTurn = state.caughtCount;

      state.time += safeDt;
      stepClaw(safeDt);
      stepPhysics(safeDt);

      if (prevPhase === 'resetting' && state.clawPhase === 'ready') {
        if (state.caughtCount === caughtBeforeTurn) {
          state.missStreak += 1;
          if (state.missStreak >= 3) {
            state.powerClawActive = true;
            emit('power_claw_ready', {});
          } else {
            emit('turn_miss', { missStreak: state.missStreak });
          }
        }
      }

      return state;
    }

    function applyAction(action) {
      if (!action || !action.type) return state;
      if (action.type === 'drop') {
        triggerDrop();
      } else if (action.type === 'pause') {
        if (state && state.phase === 'playing') state.phase = 'paused';
      } else if (action.type === 'resume') {
        if (state && state.phase === 'paused') state.phase = 'playing';
      } else if (action.type === 'refill_plays') {
        if (state) {
          state.playsLeft += (action.count || 12);
          state.playsTotal += (action.count || 12);
          emit('refill_plays', {});
        }
      } else if (action.type === 'gift_boost') {
        if (state) {
          state.playsLeft += (action.count || 6);
          state.playsTotal += (action.count || 6);
          state.powerClawActive = true;
          emit('gift_boost', { count: action.count || 6 });
        }
      } else if (action.type === 'switch_series') {
        var targetId = action.seriesId || 'cream_pets';
        if (!DATA.SERIES_MAP || !DATA.SERIES_MAP[targetId]) targetId = 'cream_pets';
        initGame(true, targetId);
        emit('series_switched', { seriesId: targetId });
      } else if (action.type === 'restart') {
        initGame(true, state ? state.currentSeriesId : 'cream_pets');
      } else if (action.type === 'load_progress') {
        if (state && action.bestScore > state.bestScore) state.bestScore = action.bestScore;
        if (state && action.unlocked) state.unlocked = action.unlocked;
      }
      return state;
    }

    initGame(false, 'cream_pets');

    return {
      step: step,
      getState: function () { return state; },
      applyAction: applyAction,
      triggerDrop: triggerDrop
    };
  }

  return {
    createEngine: createEngine
  };
});
