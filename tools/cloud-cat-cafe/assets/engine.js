(function (root, factory) {
  var dataMod = null;
  if (typeof module === 'object' && module.exports) {
    dataMod = require('./data.js');
  } else {
    dataMod = root.CloudCatData;
  }
  var api = factory(dataMod);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.CloudCatEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Data) {
  'use strict';

  var MOODS = {
    CALM: 'CALM',
    PURRING: 'PURRING',
    ECSTATIC: 'ECSTATIC',
    AIRPLANE_EARS: 'AIRPLANE_EARS',
    SWAT_COUNTER: 'SWAT_COUNTER'
  };

  function createRng(seed) {
    var s = (Number(seed) || 20261129) >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function normalizeDeg(deg) {
    var d = deg % 360;
    return d < 0 ? d + 360 : d;
  }

  function shortestAngleDelta(fromDeg, toDeg) {
    var diff = ((toDeg - fromDeg + 540) % 360) - 180;
    return diff;
  }

  function angleToViewSide(deg) {
    var d = normalizeDeg(deg);
    if (d >= 315 || d < 45) return 'front';
    if (d >= 45 && d < 135) return 'right';
    if (d >= 135 && d < 225) return 'back';
    return 'left';
  }

  function makeNode() {
    return { dx: 0, dy: 0, vx: 0, vy: 0 };
  }

  function createNodes() {
    return {
      cheekL: makeNode(),
      cheekR: makeNode(),
      earL: makeNode(),
      earR: makeNode(),
      chin: makeNode(),
      head: makeNode(),
      belly: makeNode(),
      pawOffset: makeNode()
    };
  }

  function cloneNodes(nodes) {
    var out = {};
    var keys = Object.keys(nodes);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      out[k] = {
        dx: nodes[k].dx,
        dy: nodes[k].dy,
        vx: nodes[k].vx,
        vy: nodes[k].vy
      };
    }
    return out;
  }

  function hitCircle(lx, ly, cx, cy, r) {
    var dx = lx - cx;
    var dy = ly - cy;
    return dx * dx + dy * dy <= r * r;
  }

  function hitEllipse(lx, ly, cx, cy, rx, ry) {
    var dx = (lx - cx) / rx;
    var dy = (ly - cy) / ry;
    return dx * dx + dy * dy <= 1;
  }

  // 背面、趴下、侧身散步视角交互区域
  var BACK_ZONES = {
    nape: { id: 'head', subId: 'head', label: '后脑勺', cx: 196, cy: 310, r: 48, purrPerSec: 14 },
    back: { id: 'back', subId: 'belly', label: '毛绒后背', cx: 196, cy: 404, rx: 72, ry: 56, purrPerSec: 16 },
    rump: { id: 'rump', subId: 'belly', label: '翘屁股', cx: 196, cy: 492, rx: 76, ry: 54, purrPerSec: 18 }
  };

  var LIE_ZONES = {
    head: { id: 'head', subId: 'head', label: '头顶顺毛', cx: 232, cy: 392, r: 54, purrPerSec: 15 },
    back: { id: 'back', subId: 'belly', label: '暖绒背背', cx: 148, cy: 438, rx: 76, ry: 52, purrPerSec: 17 },
    chin: { id: 'chin', subId: 'chin', label: '下巴颏', cx: 236, cy: 454, rx: 46, ry: 30, purrPerSec: 16 }
  };

  function detectZoneForView(lx, ly, scaleMult, posture, viewSide, walkX) {
    var m = scaleMult || 1;
    if (posture === 'walk') {
      var wx = lx - (walkX || 0);
      if (hitEllipse(wx, ly, 196, 430, 125 * m, 76 * m)) {
        return { id: 'back', subId: 'belly', label: '散步顺毛', cx: 196 + (walkX || 0), cy: 430, purrPerSec: 15 };
      }
      return null;
    }
    if (posture === 'lie') {
      if (hitCircle(lx, ly, LIE_ZONES.head.cx, LIE_ZONES.head.cy, LIE_ZONES.head.r * m)) return LIE_ZONES.head;
      if (hitEllipse(lx, ly, LIE_ZONES.chin.cx, LIE_ZONES.chin.cy, LIE_ZONES.chin.rx * m, LIE_ZONES.chin.ry * m)) return LIE_ZONES.chin;
      if (hitEllipse(lx, ly, LIE_ZONES.back.cx, LIE_ZONES.back.cy, LIE_ZONES.back.rx * m, LIE_ZONES.back.ry * m)) return LIE_ZONES.back;
      return null;
    }
    if (viewSide === 'back') {
      if (hitCircle(lx, ly, BACK_ZONES.nape.cx, BACK_ZONES.nape.cy, BACK_ZONES.nape.r * m)) return BACK_ZONES.nape;
      if (hitEllipse(lx, ly, BACK_ZONES.back.cx, BACK_ZONES.back.cy, BACK_ZONES.back.rx * m, BACK_ZONES.back.ry * m)) return BACK_ZONES.back;
      if (hitEllipse(lx, ly, BACK_ZONES.rump.cx, BACK_ZONES.rump.cy, BACK_ZONES.rump.rx * m, BACK_ZONES.rump.ry * m)) return BACK_ZONES.rump;
      return null;
    }
    if (viewSide === 'left' || viewSide === 'right') {
      if (hitEllipse(lx, ly, 196, 424, 122 * m, 82 * m)) {
        return { id: 'back', subId: 'belly', label: '侧身顺毛', cx: 196, cy: 424, purrPerSec: 15 };
      }
      return null;
    }

    // 默认正面坐姿碰撞区
    var Z = Data.ZONES;
    if (hitCircle(lx, ly, Z.nose.cx, Z.nose.cy, Z.nose.r * m)) return Z.nose;
    if (hitCircle(lx, ly, Z.cheekL.cx, Z.cheekL.cy, Z.cheekL.r * m)) return Z.cheekL;
    if (hitCircle(lx, ly, Z.cheekR.cx, Z.cheekR.cy, Z.cheekR.r * m)) return Z.cheekR;
    if (hitEllipse(lx, ly, Z.chin.cx, Z.chin.cy, Z.chin.rx * m, Z.chin.ry * m)) return Z.chin;
    if (hitCircle(lx, ly, Z.earL.cx, Z.earL.cy, Z.earL.r * m)) return Z.earL;
    if (hitCircle(lx, ly, Z.earR.cx, Z.earR.cy, Z.earR.r * m)) return Z.earR;
    if (hitEllipse(lx, ly, Z.head.cx, Z.head.cy, Z.head.rx * m, Z.head.ry * m)) return Z.head;
    if (hitEllipse(lx, ly, Z.belly.cx, Z.belly.cy, Z.belly.rx * m, Z.belly.ry * m)) return Z.belly;
    return null;
  }

  function createEngine(seed, options) {
    options = options || {};
    var rng = createRng(seed);

    var state = {
      mood: MOODS.CALM,
      mode: options.mode === 'timed' ? 'timed' : 'free',
      paused: false,
      catId: options.catId || 'orange_tabby',
      unlockedCats: ['orange_tabby'],
      posture: 'sit',
      viewAngle: 0,
      targetViewAngle: 0,
      viewSide: 'front',
      walkX: 0,
      walkDir: 1,
      walkPhase: 0,
      rumpLift: 0,
      brushActive: false,
      treatCooldown: 0,
      treatAnimTimer: 0,
      purrMeter: 0,
      purrSec: 0,
      sessionPurrPts: 0,
      totalPurrPts: Math.max(0, Number(options.totalPurrPts) || 0),
      bestTimedPts: Math.max(0, Number(options.bestTimedPts) || 0),
      catAffection: Object.assign({}, options.catAffection || {}),
      swatCount: 0,
      bellyTouches: 0,
      airplaneRatio: 0,
      airplaneTimer: 0,
      swatTimer: 0,
      ecstasyLeft: 0,
      ecstasyRatio: 0,
      remainingSec: 45,
      timedEnded: false,
      cheekPullCount: 0,
      nodes: createNodes(),
      pawMarks: [],
      hearts: [],
      floatTexts: [],
      wish: null,
      wishCooldown: 1.5,
      wishesCompleted: 0,
      tailPhase: 0,
      breathPhase: 0,
      whiskerPhase: 0,
      blinkTimer: 2.8,
      isBlinking: false,
      eyeCloseRatio: 0,
      headTiltRad: 0,
      headNodY: 0,
      chinLift: 0,
      earTwitchL: 0,
      earTwitchR: 0,
      mouthOpenRatio: 0,
      tongueOutRatio: 0,
      idleAction: 'none',
      idleTimer: 0,
      idleDuration: 0,
      idleCooldown: 4.2,
      idleDir: 1,
      screenShake: 0,
      catPopScale: 1.0,
      noseSquintTimer: 0,
      zoneCounts: {
        cheek: 0,
        chin: 0,
        ear: 0,
        head: 0,
        nose: 0,
        belly: 0,
        back: 0,
        rump: 0
      },
      lastSummary: null
    };

    if (Array.isArray(options.unlockedCats)) {
      for (var i = 0; i < options.unlockedCats.length; i++) {
        if (state.unlockedCats.indexOf(options.unlockedCats[i]) < 0) {
          state.unlockedCats.push(options.unlockedCats[i]);
        }
      }
    }

    function syncUnlocks(events) {
      for (var i = 0; i < Data.CATS.length; i++) {
        var c = Data.CATS[i];
        if (state.totalPurrPts >= c.unlockPurrPts && state.unlockedCats.indexOf(c.id) < 0) {
          state.unlockedCats.push(c.id);
          if (events) {
            events.push({ type: 'CAT_UNLOCKED', catId: c.id, name: c.name });
          }
        }
      }
    }

    syncUnlocks(null);

    if (state.unlockedCats.indexOf(state.catId) < 0) {
      state.catId = 'orange_tabby';
    }

    var purrWarmup = 0;
    var purrIdleTimer = 0;
    var purrPulseAccum = 0;
    var purrChirpAccum = 0;
    var walkStepAccum = 0;
    var sfxTouchCooldown = 0;
    var heartSpawnAccum = 0;
    var floatTextCooldown = 0;
    var dragLockSubId = null;
    var prevPointerDown = false;
    var prevBellyHit = false;
    var cheekPulledThisDrag = false;
    var prevZoneSubId = null;
    var sameZoneDuration = 0;
    var lastFatigueZone = null;

    function spawnFloatText(text, x, y, color) {
      if (!text) return;
      state.floatTexts.push({
        text: text,
        x: clamp(x || 196, 70, 323),
        y: clamp(y || 310, 180, 560),
        vy: -34,
        life: 0.95,
        maxLife: 0.95,
        color: color || '#C45A28'
      });
      if (state.floatTexts.length > 6) {
        state.floatTexts.shift();
      }
    }

    function pickNewWish() {
      var pool = Data.WISH_POOL || [];
      if (!pool.length) return null;
      var idx = Math.floor(rng() * pool.length) % pool.length;
      var tpl = pool[idx];
      return {
        type: tpl.type,
        zone: tpl.zone,
        label: tpl.label,
        targetSec: tpl.targetSec,
        progressSec: 0,
        rewardPts: tpl.rewardPts
      };
    }

    function triggerIdleAction(name, dur) {
      state.idleAction = name;
      state.idleDuration = dur;
      state.idleTimer = dur;
      state.idleDir = rng() < 0.5 ? -1 : 1;
    }

    function resetTransientForCat() {
      state.mood = MOODS.CALM;
      state.purrMeter = 0;
      state.bellyTouches = 0;
      state.airplaneTimer = 0;
      state.swatTimer = 0;
      state.ecstasyLeft = 0;
      state.ecstasyRatio = 0;
      state.rumpLift = 0;
      state.nodes = createNodes();
      state.pawMarks = [];
      state.hearts = [];
      state.floatTexts = [];
      state.catPopScale = 0.88;
      state.eyeCloseRatio = 0;
      state.headTiltRad = 0;
      state.headNodY = 0;
      state.chinLift = 0;
      state.earTwitchL = 0;
      state.earTwitchR = 0;
      state.mouthOpenRatio = 0;
      state.tongueOutRatio = 0;
      state.idleAction = 'none';
      state.idleTimer = 0;
      state.idleCooldown = 3.2;
      state.wish = null;
      state.wishCooldown = 1.2;
      purrWarmup = 0;
      purrIdleTimer = 0;
      purrPulseAccum = 0;
      purrChirpAccum = 0;
      dragLockSubId = null;
      prevBellyHit = false;
      sameZoneDuration = 0;
      lastFatigueZone = null;
    }

    function addPurrPoints(ptsGain, meterGain, events) {
      var prevInt = Math.floor(state.sessionPurrPts);
      var prevTotalInt = Math.floor(state.totalPurrPts);
      state.sessionPurrPts += ptsGain;
      state.totalPurrPts += ptsGain;
      state.catAffection[state.catId] = (state.catAffection[state.catId] || 0) + ptsGain;
      state.purrMeter = clamp(state.purrMeter + meterGain, 0, 100);
      if (Math.floor(state.totalPurrPts) > prevTotalInt || Math.floor(state.sessionPurrPts) > prevInt) {
        syncUnlocks(events);
      }
    }

    function completeWish(events, cat) {
      if (!state.wish) return;
      var reward = state.wish.rewardPts || 70;
      state.wishesCompleted += 1;
      addPurrPoints(reward, 25, events);
      spawnHeart(196, 330);
      spawnHeart(172, 345);
      spawnHeart(220, 345);
      spawnFloatText('心愿达成 +' + reward, 196, 260, '#C45A28');
      events.push({ type: 'WISH_COMPLETED', label: state.wish.label, rewardPts: reward, catId: cat.id });
      events.push({ type: 'MEOW_SWEET', catId: cat.id, pitchHz: cat.meowPitchHz, variant: 'happy' });
      state.wish = null;
      state.wishCooldown = 5.5;
    }

    function computeFavoriteLabel() {
      var bestKey = 'cheek';
      var bestVal = -1;
      var keys = ['cheek', 'chin', 'ear', 'head', 'back', 'rump', 'nose'];
      var labels = Object.assign({ back: '毛绒后背', rump: '拍翘屁股' }, Data.ZONE_LABELS);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var v = state.zoneCounts[k] || 0;
        if (v > bestVal) {
          bestVal = v;
          bestKey = k;
        }
      }
      if (bestVal <= 0) return '轻揉软腮帮';
      return '狂撸' + (labels[bestKey] || '软腮帮');
    }

    function buildSummary() {
      var cat = Data.getCatById(state.catId);
      var ptsInt = Math.round(state.sessionPurrPts);
      if (state.mode === 'timed' && ptsInt > state.bestTimedPts) {
        state.bestTimedPts = ptsInt;
      }
      var titleInfo = Data.computeTitle({
        swatCount: state.swatCount,
        sessionPurrPts: ptsInt,
        cheekPullCount: state.cheekPullCount,
        unlockedCount: state.unlockedCats.length,
        bestTimedPts: state.bestTimedPts
      });
      var aff = Data.getAffectionInfo(state.catAffection[cat.id] || 0);
      var summary = {
        catId: cat.id,
        catName: cat.name,
        titleTag: cat.titleTag,
        affectionLv: aff.lv,
        affectionLabel: aff.label,
        mode: state.mode,
        purrSec: Number(state.purrSec.toFixed(1)),
        sessionPurrPts: ptsInt,
        totalPurrPts: Math.round(state.totalPurrPts),
        bestTimedPts: Math.round(state.bestTimedPts),
        swatCount: state.swatCount,
        cheekPullCount: state.cheekPullCount,
        wishesCompleted: state.wishesCompleted,
        unlockedCount: state.unlockedCats.length,
        favoriteActionLabel: computeFavoriteLabel(),
        title: titleInfo.title,
        titleColor: titleInfo.color,
        quote: state.swatCount >= 1 ? cat.quoteSwat : cat.quotePurr,
        isSwattedReport: state.swatCount >= 2
      };
      state.lastSummary = summary;
      return summary;
    }

    function updateSpringNodes(dt, draggedNodeKey, targetDx, targetDy, cat) {
      var keys = ['cheekL', 'cheekR', 'earL', 'earR', 'chin', 'head', 'belly', 'pawOffset'];
      var stiffness = 230 / (cat.cheekSoftness || 1);
      var damping = 13.5;

      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var node = state.nodes[k];
        if (k === draggedNodeKey) {
          var alpha = Math.min(1, dt * 18);
          node.dx += (targetDx - node.dx) * alpha;
          node.dy += (targetDy - node.dy) * alpha;
          node.vx = 0;
          node.vy = 0;
        } else {
          var ax = -stiffness * node.dx - damping * node.vx;
          var ay = -stiffness * node.dy - damping * node.vy;
          node.vx += ax * dt;
          node.vy += ay * dt;
          node.dx += node.vx * dt;
          node.dy += node.vy * dt;
          if (Math.abs(node.dx) + Math.abs(node.dy) < 0.15 && Math.abs(node.vx) + Math.abs(node.vy) < 0.5) {
            node.dx = 0;
            node.dy = 0;
            node.vx = 0;
            node.vy = 0;
          }
        }
      }
    }

    function spawnSwatMarks(lx, ly) {
      var baseX = clamp(lx || 196, 100, 292);
      var baseY = clamp(ly || 450, 260, 560);
      var offsets = [-28, 0, 28];
      for (var i = 0; i < 3; i++) {
        state.pawMarks.push({
          x: baseX + offsets[i] + (rng() - 0.5) * 6,
          y: baseY + Math.abs(offsets[i]) * 0.18 + (rng() - 0.5) * 8,
          angle: -0.22 + i * 0.22 + (rng() - 0.5) * 0.08,
          life: 2.5,
          maxLife: 2.5
        });
      }
      if (state.pawMarks.length > 12) {
        state.pawMarks = state.pawMarks.slice(state.pawMarks.length - 12);
      }
    }

    function spawnHeart(x, y) {
      state.hearts.push({
        x: x + (rng() - 0.5) * 44,
        y: y - 20 + (rng() - 0.5) * 16,
        vx: (rng() - 0.5) * 18,
        vy: -42 - rng() * 24,
        life: 1.2,
        maxLife: 1.2,
        scale: 0.75 + rng() * 0.45
      });
      if (state.hearts.length > 18) {
        state.hearts.shift();
      }
    }

    function step(rawDt, input) {
      var events = [];
      if (state.paused) {
        return events;
      }
      if (state.mode === 'timed' && state.timedEnded) {
        return events;
      }

      var dt = Math.min(Math.max(Number(rawDt) || 0, 0), 0.05);
      if (dt <= 0) {
        return events;
      }

      var cat = Data.getCatById(state.catId);
      input = input || {};
      var pointerDown = !!input.pointerDown;
      var lx = Number(input.lx);
      var ly = Number(input.ly);
      var prevLx = Number(input.prevLx);
      var prevLy = Number(input.prevLy);
      if (!isFinite(lx)) lx = Data.STAGE_W * 0.5;
      if (!isFinite(ly)) ly = Data.STAGE_H * 0.5;
      if (!isFinite(prevLx)) prevLx = lx;
      if (!isFinite(prevLy)) prevLy = ly;

      // 1. 视角旋转平滑插值 + 散步姿态步态推进
      var angDiff = shortestAngleDelta(state.viewAngle, state.targetViewAngle);
      if (Math.abs(angDiff) > 0.2) {
        state.viewAngle = normalizeDeg(state.viewAngle + angDiff * Math.min(1, dt * 10));
      } else {
        state.viewAngle = normalizeDeg(state.targetViewAngle);
      }
      state.viewSide = angleToViewSide(state.viewAngle);

      if (state.posture === 'walk') {
        if (!pointerDown) {
          state.walkPhase += dt * 7.2;
          state.walkX += state.walkDir * 44 * dt;
          if (state.walkX >= 58) {
            state.walkX = 58;
            state.walkDir = -1;
          } else if (state.walkX <= -58) {
            state.walkX = -58;
            state.walkDir = 1;
          }
          walkStepAccum += dt;
          if (walkStepAccum >= 0.46) {
            walkStepAccum = 0;
            events.push({ type: 'PAWSTEP' });
          }
        }
      } else {
        state.walkX = lerp(state.walkX, 0, Math.min(1, dt * 8));
        walkStepAccum = 0;
      }

      if (state.rumpLift > 0) {
        state.rumpLift = Math.max(0, state.rumpLift - dt * 2.6);
      }

      var tailSpeed = 1.8;
      if (state.mood === MOODS.PURRING || state.mood === MOODS.ECSTATIC) tailSpeed = 1.2;
      if (state.mood === MOODS.AIRPLANE_EARS || state.mood === MOODS.SWAT_COUNTER) tailSpeed = 9.5;
      state.tailPhase += dt * tailSpeed;
      state.breathPhase += dt * (state.posture === 'lie' ? 1.55 : (state.mood === MOODS.PURRING || state.mood === MOODS.ECSTATIC ? 2.5 : 2.0));
      state.whiskerPhase += dt * (state.mood === MOODS.PURRING || state.mood === MOODS.ECSTATIC ? 14.0 : 3.2);

      if (state.treatCooldown > 0) state.treatCooldown = Math.max(0, state.treatCooldown - dt);
      if (state.treatAnimTimer > 0) state.treatAnimTimer = Math.max(0, state.treatAnimTimer - dt);
      if (state.screenShake > 0) state.screenShake = Math.max(0, state.screenShake - dt * 3.8);
      if (state.noseSquintTimer > 0) state.noseSquintTimer = Math.max(0, state.noseSquintTimer - dt);
      if (floatTextCooldown > 0) floatTextCooldown = Math.max(0, floatTextCooldown - dt);
      if (state.catPopScale < 1.0) {
        state.catPopScale = Math.min(1.0, state.catPopScale + dt * 2.8);
      }

      if (!state.wish && state.mood !== MOODS.AIRPLANE_EARS && state.mood !== MOODS.SWAT_COUNTER) {
        state.wishCooldown -= dt;
        if (state.wishCooldown <= 0) {
          state.wish = pickNewWish();
        }
      }

      state.blinkTimer -= dt;
      if (state.blinkTimer <= 0) {
        if (state.isBlinking) {
          state.isBlinking = false;
          state.blinkTimer = 3.0 + rng() * 1.1;
        } else {
          state.isBlinking = true;
          state.blinkTimer = 0.16;
        }
      }

      if (state.idleTimer > 0) {
        state.idleTimer = Math.max(0, state.idleTimer - dt);
        if (state.idleTimer <= 0) {
          state.idleAction = 'none';
        }
      } else if (state.mood === MOODS.CALM && !pointerDown && state.posture === 'sit' && state.viewSide === 'front') {
        state.idleCooldown -= dt;
        if (state.idleCooldown <= 0) {
          var roll = rng();
          if (roll < 0.28) {
            triggerIdleAction('ear_twitch_L', 0.34);
          } else if (roll < 0.56) {
            triggerIdleAction('ear_twitch_R', 0.34);
          } else if (roll < 0.76) {
            triggerIdleAction('head_tilt', 1.35);
          } else if (roll < 0.90) {
            triggerIdleAction('lick_lip', 0.75);
          } else {
            triggerIdleAction('yawn', 1.35);
            events.push({ type: 'IDLE_YAWN', catId: cat.id });
          }
          state.idleCooldown = 3.6 + rng() * 2.6;
        }
      }

      for (var pm = state.pawMarks.length - 1; pm >= 0; pm--) {
        state.pawMarks[pm].life -= dt;
        if (state.pawMarks[pm].life <= 0) state.pawMarks.splice(pm, 1);
      }
      for (var hi = state.hearts.length - 1; hi >= 0; hi--) {
        var ht = state.hearts[hi];
        ht.x += ht.vx * dt;
        ht.y += ht.vy * dt;
        ht.life -= dt;
        if (ht.life <= 0) state.hearts.splice(hi, 1);
      }
      for (var fi = state.floatTexts.length - 1; fi >= 0; fi--) {
        var ft = state.floatTexts[fi];
        ft.y += ft.vy * dt;
        ft.life -= dt;
        if (ft.life <= 0) state.floatTexts.splice(fi, 1);
      }

      if (sfxTouchCooldown > 0) {
        sfxTouchCooldown = Math.max(0, sfxTouchCooldown - dt);
      }

      // 2. 状态计时流转
      if (state.mood === MOODS.SWAT_COUNTER) {
        state.swatTimer -= dt;
        if (state.swatTimer <= 0) {
          state.swatTimer = 0;
          state.mood = MOODS.CALM;
        }
      } else if (state.mood === MOODS.AIRPLANE_EARS) {
        state.airplaneTimer -= dt;
        if (state.airplaneTimer <= 0) {
          state.airplaneTimer = 0;
          state.bellyTouches = 0;
          state.mood = MOODS.CALM;
        }
      } else if (state.mood === MOODS.ECSTATIC) {
        state.ecstasyLeft -= dt;
        heartSpawnAccum += dt;
        if (heartSpawnAccum >= 0.35) {
          heartSpawnAccum = 0;
          spawnHeart(196 + state.walkX, 285);
        }
        if (state.ecstasyLeft <= 0) {
          state.ecstasyLeft = 0;
          state.purrMeter = 0;
          if (pointerDown) {
            state.mood = MOODS.PURRING;
          } else {
            state.mood = MOODS.CALM;
            events.push({ type: 'PURR_STATE_CHANGE', active: false, baseHz: cat.purrBaseHz, intensity: 0 });
          }
        }
      }

      var targetAirplane = (state.mood === MOODS.AIRPLANE_EARS || state.mood === MOODS.SWAT_COUNTER) ? 1.0 : 0.0;
      if (state.airplaneRatio < targetAirplane) {
        state.airplaneRatio = Math.min(targetAirplane, state.airplaneRatio + dt / 0.15);
      } else if (state.airplaneRatio > targetAirplane) {
        state.airplaneRatio = Math.max(targetAirplane, state.airplaneRatio - dt / 0.25);
      }

      var targetEcstasy = state.mood === MOODS.ECSTATIC ? 1.0 : 0.0;
      state.ecstasyRatio = lerp(state.ecstasyRatio, targetEcstasy, Math.min(1, dt * 4.5));

      // 3. 指针交互与局部软体节点驱动
      var draggedNodeKey = null;
      var targetDx = 0;
      var targetDy = 0;
      var currBellyHit = false;
      var activeZone = null;

      var justPressed = pointerDown && !prevPointerDown;
      if (!pointerDown) {
        dragLockSubId = null;
        cheekPulledThisDrag = false;
        prevZoneSubId = null;
      }

      if (pointerDown && state.mood !== MOODS.SWAT_COUNTER) {
        var radiusScale = state.brushActive ? 1.35 : 1.0;

        if (state.posture === 'sit' && state.viewSide === 'front' && dragLockSubId && Data.ZONES[dragLockSubId]) {
          activeZone = Data.ZONES[dragLockSubId];
        } else {
          activeZone = detectZoneForView(lx, ly, radiusScale, state.posture, state.viewSide, state.walkX);
          if (justPressed && state.posture === 'sit' && state.viewSide === 'front' && activeZone && (activeZone.id === 'cheek' || activeZone.id === 'ear')) {
            dragLockSubId = activeZone.subId;
          }
        }

        if (activeZone) {
          if (state.idleAction === 'yawn' || state.idleAction === 'head_tilt') {
            state.idleAction = 'none';
            state.idleTimer = 0;
          }
          var isNewZoneEntry = justPressed || prevZoneSubId !== activeZone.subId;

          if (activeZone.id === 'belly') {
            currBellyHit = true;
            draggedNodeKey = 'belly';
            targetDx = clamp((lx - activeZone.cx) * 0.2, -10, 10);
            targetDy = clamp((ly - activeZone.cy) * 0.2 + 5, -8, 12);

            if (state.brushActive) {
              purrIdleTimer = 0;
              purrWarmup += dt;
              var brushPts = 10 * cat.purrGainRate * dt;
              addPurrPoints(brushPts, brushPts * 1.4, events);
              if (sfxTouchCooldown <= 0) {
                sfxTouchCooldown = 0.24;
                events.push({ type: 'ZONE_TOUCH', zone: 'head', x: lx, y: ly, catId: cat.id });
              }
            } else if (!prevBellyHit) {
              state.zoneCounts.belly += 1;
              if (state.mood === MOODS.AIRPLANE_EARS) {
                state.mood = MOODS.SWAT_COUNTER;
                state.swatTimer = 0.78;
                state.swatCount += 1;
                state.bellyTouches = 0;
                state.nodes.pawOffset.dy = -215;
                state.nodes.pawOffset.dx = clamp(lx - 196, -45, 45);
                state.screenShake = 1.0;
                spawnSwatMarks(lx, ly);
                spawnFloatText('拍爪警告！', lx, ly - 30, '#D95B5B');
                events.push({
                  type: 'SWAT_HIT',
                  catId: cat.id,
                  x: lx,
                  y: ly,
                  swatCount: state.swatCount
                });
              } else {
                state.bellyTouches += 1;
                if (state.bellyTouches > cat.bellyTolerance) {
                  if (state.mood === MOODS.PURRING || state.mood === MOODS.ECSTATIC) {
                    events.push({ type: 'PURR_STATE_CHANGE', active: false, baseHz: cat.purrBaseHz, intensity: 0 });
                  }
                  state.mood = MOODS.AIRPLANE_EARS;
                  state.airplaneTimer = 2.5;
                  purrWarmup = 0;
                  spawnFloatText('飞机耳预警！', 196, 250, '#D95B5B');
                  events.push({ type: 'AIRPLANE_WARNING', catId: cat.id });
                } else {
                  addPurrPoints(activeZone.purrPerSec * 0.35, 6, events);
                  spawnFloatText('轻点摸肚皮~', lx, ly - 24, '#C45A28');
                  events.push({ type: 'ZONE_TOUCH', zone: 'belly', x: lx, y: ly, catId: cat.id });
                  events.push({ type: 'MEOW_SWEET', catId: cat.id, pitchHz: cat.meowPitchHz, variant: 'shy' });
                }
              }
            }
          } else {
            if (activeZone.id === 'cheek') {
              draggedNodeKey = activeZone.subId;
              var maxS = cat.maxStretchPx || 22;
              targetDx = clamp((lx - activeZone.cx) * 0.68, -maxS, maxS);
              targetDy = clamp((ly - activeZone.cy) * 0.55, -maxS * 0.7, maxS * 0.7);
              if (!cheekPulledThisDrag && Math.hypot(targetDx, targetDy) >= 6) {
                cheekPulledThisDrag = true;
                state.cheekPullCount += 1;
              }
            } else if (activeZone.id === 'ear') {
              draggedNodeKey = activeZone.subId;
              targetDx = clamp((lx - activeZone.cx) * 0.4, -14, 14);
              targetDy = clamp((ly - activeZone.cy) * 0.4, -12, 14);
            } else if (activeZone.id === 'chin') {
              draggedNodeKey = 'chin';
              targetDx = clamp((lx - activeZone.cx) * 0.22, -10, 10);
              targetDy = clamp((ly - activeZone.cy) * 0.22 - 3, -9, 9);
            } else if (activeZone.id === 'head') {
              draggedNodeKey = 'head';
              targetDx = clamp((lx - activeZone.cx) * 0.18, -8, 8);
              targetDy = clamp((ly - activeZone.cy) * 0.18 + 2, -6, 8);
            } else if (activeZone.id === 'back' || activeZone.id === 'rump') {
              draggedNodeKey = 'belly';
              targetDx = clamp((lx - activeZone.cx) * 0.24, -12, 12);
              targetDy = clamp((ly - activeZone.cy) * 0.22, -10, 12);
              if (activeZone.id === 'rump' && isNewZoneEntry) {
                state.rumpLift = 1.0;
                spawnHeart(lx, ly - 32);
                if (floatTextCooldown <= 0) {
                  floatTextCooldown = 0.85;
                  spawnFloatText('拍屁股真舒服~', lx, ly - 38, '#E6834C');
                }
                events.push({ type: 'BUTT_PAT', x: lx, y: ly, catId: cat.id });
              }
            }

            if (isNewZoneEntry || sfxTouchCooldown <= 0) {
              sfxTouchCooldown = activeZone.id === 'nose' ? 0.38 : 0.24;
              state.zoneCounts[activeZone.id] = (state.zoneCounts[activeZone.id] || 0) + 1;
              events.push({ type: 'ZONE_TOUCH', zone: activeZone.id, x: lx, y: ly, catId: cat.id });
              if (activeZone.id === 'nose' && isNewZoneEntry) {
                state.noseSquintTimer = 0.65;
                triggerIdleAction('head_tilt', 0.85);
                spawnFloatText('阿嚏~', 196, 300, '#C45A28');
                events.push({ type: 'MEOW_SNEEZE', catId: cat.id, pitchHz: cat.meowPitchHz });
              } else if (isNewZoneEntry) {
                if (activeZone.id === cat.favoriteZone && floatTextCooldown <= 0) {
                  floatTextCooldown = 1.2;
                  spawnFloatText('最爱这里~', lx, ly - 32, '#C45A28');
                }
                events.push({
                  type: 'MEOW_SWEET',
                  catId: cat.id,
                  pitchHz: cat.meowPitchHz,
                  variant: activeZone.id === cat.favoriteZone ? 'happy' : 'soft'
                });
              }
            }

            if (state.mood === MOODS.AIRPLANE_EARS) {
              if (activeZone.id === 'head' || activeZone.id === 'back') {
                state.airplaneTimer = Math.max(0, state.airplaneTimer - dt * 1.15);
                if (state.airplaneTimer <= 0) {
                  state.bellyTouches = 0;
                  state.mood = MOODS.CALM;
                  spawnFloatText('消气啦~', 196, 260, '#3A8E7E');
                }
              }
            } else {
              purrIdleTimer = 0;
              purrWarmup += dt;

              if (lastFatigueZone === activeZone.subId) {
                sameZoneDuration += dt;
              } else {
                lastFatigueZone = activeZone.subId;
                sameZoneDuration = 0;
              }
              var fatigueMult = sameZoneDuration <= 4.0
                ? 1.0
                : Math.max(0.45, 1.0 - (sameZoneDuration - 4.0) * 0.12);

              var favMult = (activeZone.id === cat.favoriteZone || activeZone.id === 'rump') ? 1.4 : 1.0;
              var ecsMult = state.mood === MOODS.ECSTATIC ? 1.6 : 1.0;
              var brushMult = state.brushActive ? 1.2 : 1.0;
              var rubSpeed = Math.hypot(lx - prevLx, ly - prevLy);
              var motionBonus = ((activeZone.id === 'chin' || activeZone.id === 'back') && rubSpeed > 1) ? 1.15 : 1.0;

              var ptsGain = activeZone.purrPerSec * favMult * cat.purrGainRate * ecsMult * brushMult * motionBonus * fatigueMult * dt;
              var meterGain = activeZone.purrPerSec * 2.15 * favMult * cat.purrGainRate * brushMult * dt;
              if (state.mood === MOODS.ECSTATIC) {
                meterGain = 0;
              }
              addPurrPoints(ptsGain, meterGain, events);

              if (state.wish && state.wish.type === 'zone' && state.wish.zone === activeZone.id) {
                state.wish.progressSec += dt;
                if (state.wish.progressSec >= state.wish.targetSec) {
                  completeWish(events, cat);
                }
              }

              if (state.mood === MOODS.CALM && purrWarmup >= 0.55) {
                state.mood = MOODS.PURRING;
                events.push({
                  type: 'PURR_STATE_CHANGE',
                  active: true,
                  baseHz: cat.purrBaseHz,
                  intensity: clamp(0.55 + state.purrMeter / 220, 0.55, 1.0)
                });
              }

              if (state.purrMeter >= 100 && state.mood !== MOODS.ECSTATIC) {
                state.mood = MOODS.ECSTATIC;
                state.ecstasyLeft = 8.0;
                spawnFloatText('舒服呼噜满格~', 196, 250, '#E6834C');
                events.push({ type: 'ECSTASY_START', catId: cat.id });
                events.push({ type: 'MEOW_SWEET', catId: cat.id, pitchHz: cat.meowPitchHz, variant: 'happy' });
              }
            }
          }
          prevZoneSubId = activeZone.subId;
        } else {
          prevZoneSubId = null;
        }
      }

      if (!activeZone || activeZone.id === 'belly') {
        if (state.mood === MOODS.PURRING) {
          purrIdleTimer += dt;
          if (purrIdleTimer >= 0.65) {
            state.mood = MOODS.CALM;
            purrWarmup = 0;
            events.push({ type: 'PURR_STATE_CHANGE', active: false, baseHz: cat.purrBaseHz, intensity: 0 });
          }
        } else if (!pointerDown) {
          purrWarmup = Math.max(0, purrWarmup - dt * 1.2);
        }
      }

      // 4. 呼噜时长、380ms 呼噜震动
      if (state.mood === MOODS.PURRING || state.mood === MOODS.ECSTATIC) {
        state.purrSec += dt;
        purrPulseAccum += dt;
        if (purrPulseAccum >= 0.38) {
          purrPulseAccum -= 0.38;
          events.push({ type: 'PURR_PULSE' });
        }
        purrChirpAccum += dt;
        if (purrChirpAccum >= 2.4) {
          purrChirpAccum = 0;
          events.push({ type: 'MEOW_SWEET', catId: cat.id, pitchHz: cat.meowPitchHz, variant: 'chirp' });
        }
      } else {
        purrPulseAccum = 0;
        purrChirpAccum = 0;
      }

      // 5. 微表情与姿态平滑插值
      var idleProg = state.idleDuration > 0 ? (1 - state.idleTimer / state.idleDuration) : 0;

      var targetEyeClose = 0;
      var eyeSpeed = 6.0;
      if (state.mood === MOODS.AIRPLANE_EARS || state.mood === MOODS.SWAT_COUNTER) {
        targetEyeClose = 0;
        eyeSpeed = 16.0;
      } else if (state.mood === MOODS.ECSTATIC || state.noseSquintTimer > 0) {
        targetEyeClose = 1.0;
        eyeSpeed = 10.0;
      } else if (state.mood === MOODS.PURRING) {
        targetEyeClose = 0.88 + 0.10 * Math.sin(state.breathPhase * 1.3);
        eyeSpeed = 5.5;
      } else if (state.idleAction === 'yawn') {
        targetEyeClose = Math.sin(idleProg * Math.PI) * 0.96;
        eyeSpeed = 9.0;
      } else if (state.isBlinking) {
        targetEyeClose = 1.0;
        eyeSpeed = 24.0;
      } else {
        targetEyeClose = 0;
        eyeSpeed = 12.0;
      }
      state.eyeCloseRatio = lerp(state.eyeCloseRatio, targetEyeClose, Math.min(1, dt * eyeSpeed));

      var targetTilt = 0;
      var targetNod = 0;
      var targetChinLift = 0;
      if (state.mood === MOODS.ECSTATIC) {
        targetTilt = 0.075 + Math.sin(state.breathPhase * 0.85) * 0.04;
        targetNod = -4.5 + Math.sin(state.breathPhase * 1.1) * 2.5;
        targetChinLift = 5.0;
      } else if (state.mood === MOODS.PURRING) {
        targetTilt = Math.sin(state.breathPhase * 0.9) * 0.042;
        targetNod = -2.0;
      } else if (state.mood === MOODS.SWAT_COUNTER) {
        targetTilt = -0.05;
        targetNod = 5.0;
      } else if (state.idleAction === 'head_tilt') {
        targetTilt = Math.sin(idleProg * Math.PI) * 0.095 * state.idleDir;
      } else if (state.idleAction === 'yawn') {
        targetNod = -Math.sin(idleProg * Math.PI) * 5.5;
      }

      if (activeZone && state.mood !== MOODS.AIRPLANE_EARS && state.mood !== MOODS.SWAT_COUNTER) {
        if (activeZone.subId === 'cheekL' || activeZone.subId === 'earL') {
          targetTilt -= 0.055;
        } else if (activeZone.subId === 'cheekR' || activeZone.subId === 'earR') {
          targetTilt += 0.055;
        } else if (activeZone.id === 'chin') {
          targetNod -= 6.0;
          targetChinLift = 8.5;
        } else if (activeZone.id === 'head') {
          targetNod += 3.5;
        }
      }
      state.headTiltRad = lerp(state.headTiltRad, targetTilt, Math.min(1, dt * 6.5));
      state.headNodY = lerp(state.headNodY, targetNod, Math.min(1, dt * 7.0));
      state.chinLift = lerp(state.chinLift, targetChinLift, Math.min(1, dt * 7.5));

      var twitchWave = Math.sin(idleProg * Math.PI * 2.0) * Math.sin(idleProg * Math.PI);
      state.earTwitchL = state.idleAction === 'ear_twitch_L' ? twitchWave : lerp(state.earTwitchL, 0, Math.min(1, dt * 14));
      state.earTwitchR = state.idleAction === 'ear_twitch_R' ? twitchWave : lerp(state.earTwitchR, 0, Math.min(1, dt * 14));

      var targetMouth = state.idleAction === 'yawn' ? Math.sin(idleProg * Math.PI) * 0.92 : 0;
      var targetTongue = state.idleAction === 'lick_lip' ? Math.sin(idleProg * Math.PI) : 0;
      state.mouthOpenRatio = lerp(state.mouthOpenRatio, targetMouth, Math.min(1, dt * 10));
      state.tongueOutRatio = lerp(state.tongueOutRatio, targetTongue, Math.min(1, dt * 14));

      // 6. 软体弹簧数值更新
      updateSpringNodes(dt, draggedNodeKey, targetDx, targetDy, cat);

      // 7. 45 秒哄主子挑战倒计时
      if (state.mode === 'timed' && !state.timedEnded) {
        state.remainingSec = Math.max(0, state.remainingSec - dt);
        if (state.remainingSec <= 0) {
          state.timedEnded = true;
          var summary = buildSummary();
          events.push({ type: 'TIMED_FINISHED', summary: summary });
        }
      }

      prevPointerDown = pointerDown;
      prevBellyHit = currBellyHit;
      return events;
    }

    function applyAction(action) {
      action = action || {};
      var events = [];
      var cat = Data.getCatById(state.catId);

      if (action.type === 'SET_PAUSED') {
        state.paused = !!action.paused;
        return { ok: true, events: events };
      }

      if (action.type === 'SET_POSTURE') {
        var nextPosture = (action.posture === 'lie' || action.posture === 'walk') ? action.posture : 'sit';
        state.posture = nextPosture;
        state.catPopScale = 0.92;
        if (nextPosture !== 'sit') {
          state.bellyTouches = 0;
          if (state.mood === MOODS.AIRPLANE_EARS) state.mood = MOODS.CALM;
        }
        return { ok: true, posture: state.posture, events: events };
      }

      if (action.type === 'SET_VIEW_ANGLE') {
        state.posture = 'sit';
        state.targetViewAngle = normalizeDeg(Number(action.angle) || 0);
        return { ok: true, targetViewAngle: state.targetViewAngle, events: events };
      }

      if (action.type === 'TURN_STEP') {
        state.posture = 'sit';
        var delta = Number(action.deltaDeg) || 90;
        state.targetViewAngle = normalizeDeg(state.targetViewAngle + delta);
        return { ok: true, targetViewAngle: state.targetViewAngle, events: events };
      }

      if (action.type === 'SELECT_CAT') {
        var targetId = action.catId;
        if (state.unlockedCats.indexOf(targetId) < 0) {
          return { ok: false, reason: 'LOCKED', events: events };
        }
        if (state.mood === MOODS.PURRING || state.mood === MOODS.ECSTATIC) {
          events.push({ type: 'PURR_STATE_CHANGE', active: false, baseHz: cat.purrBaseHz, intensity: 0 });
        }
        state.catId = targetId;
        var nextCat = Data.getCatById(targetId);
        resetTransientForCat();
        triggerIdleAction('head_tilt', 0.9);
        events.push({ type: 'MEOW_SWEET', catId: nextCat.id, pitchHz: nextCat.meowPitchHz, variant: 'greet' });
        return { ok: true, events: events };
      }

      if (action.type === 'SET_MODE') {
        var nextMode = action.mode === 'timed' ? 'timed' : 'free';
        if (state.mood === MOODS.PURRING || state.mood === MOODS.ECSTATIC) {
          events.push({ type: 'PURR_STATE_CHANGE', active: false, baseHz: cat.purrBaseHz, intensity: 0 });
        }
        state.mode = nextMode;
        if (nextMode === 'timed') {
          state.remainingSec = 45;
          state.timedEnded = false;
          state.sessionPurrPts = 0;
          state.purrSec = 0;
          state.swatCount = 0;
          state.cheekPullCount = 0;
          state.wishesCompleted = 0;
          state.posture = 'sit';
          state.viewAngle = 0;
          state.targetViewAngle = 0;
          state.viewSide = 'front';
          resetTransientForCat();
        }
        return { ok: true, events: events };
      }

      if (action.type === 'RESTART_TIMED') {
        state.mode = 'timed';
        state.remainingSec = 45;
        state.timedEnded = false;
        state.sessionPurrPts = 0;
        state.purrSec = 0;
        state.swatCount = 0;
        state.cheekPullCount = 0;
        state.wishesCompleted = 0;
        state.paused = false;
        state.posture = 'sit';
        state.viewAngle = 0;
        state.targetViewAngle = 0;
        state.viewSide = 'front';
        resetTransientForCat();
        return { ok: true, events: events };
      }

      if (action.type === 'TOGGLE_BRUSH') {
        state.brushActive = !state.brushActive;
        return { ok: true, brushActive: state.brushActive, events: events };
      }

      if (action.type === 'FEED_TREAT') {
        if (state.paused) return { ok: false, reason: 'PAUSED', events: events };
        if (state.treatCooldown > 0) return { ok: false, reason: 'COOLDOWN', events: events };

        state.treatCooldown = 5.0;
        state.treatAnimTimer = 0.95;
        state.bellyTouches = 0;
        state.airplaneTimer = 0;
        state.swatTimer = 0;
        if (state.mood === MOODS.AIRPLANE_EARS || state.mood === MOODS.SWAT_COUNTER) {
          state.mood = MOODS.CALM;
        }
        triggerIdleAction('lick_lip', 0.95);
        addPurrPoints(45, 24, events);
        spawnHeart(196 + state.walkX, 360);
        spawnHeart(172 + state.walkX, 352);
        spawnFloatText('好香 +45', 196 + state.walkX, 315, '#E6834C');
        events.push({ type: 'TREAT_FED', catId: cat.id, purrAdded: 45 });
        events.push({ type: 'MEOW_SWEET', catId: cat.id, pitchHz: cat.meowPitchHz, variant: 'happy' });
        if (state.wish && state.wish.type === 'treat') {
          completeWish(events, cat);
        }
        return { ok: true, events: events };
      }

      if (action.type === 'BUILD_SUMMARY') {
        var summary = buildSummary();
        return { ok: true, summary: summary, events: events };
      }

      return { ok: false, reason: 'UNKNOWN_ACTION', events: events };
    }

    function getState() {
      var aff = Data.getAffectionInfo(state.catAffection[state.catId] || 0);
      return {
        mood: state.mood,
        mode: state.mode,
        paused: state.paused,
        catId: state.catId,
        unlockedCats: state.unlockedCats.slice(),
        posture: state.posture,
        viewAngle: state.viewAngle,
        targetViewAngle: state.targetViewAngle,
        viewSide: state.viewSide,
        walkX: state.walkX,
        walkDir: state.walkDir,
        walkPhase: state.walkPhase,
        rumpLift: state.rumpLift,
        brushActive: state.brushActive,
        treatCooldown: state.treatCooldown,
        treatAnimTimer: state.treatAnimTimer,
        purrMeter: state.purrMeter,
        purrSec: state.purrSec,
        sessionPurrPts: state.sessionPurrPts,
        totalPurrPts: state.totalPurrPts,
        bestTimedPts: state.bestTimedPts,
        catAffection: Object.assign({}, state.catAffection),
        affectionLv: aff.lv,
        affectionLabel: aff.label,
        swatCount: state.swatCount,
        bellyTouches: state.bellyTouches,
        airplaneRatio: state.airplaneRatio,
        ecstasyLeft: state.ecstasyLeft,
        ecstasyRatio: state.ecstasyRatio,
        remainingSec: state.remainingSec,
        timedEnded: state.timedEnded,
        cheekPullCount: state.cheekPullCount,
        wishesCompleted: state.wishesCompleted,
        wish: state.wish ? Object.assign({}, state.wish) : null,
        nodes: cloneNodes(state.nodes),
        pawMarks: state.pawMarks.map(function (p) {
          return { x: p.x, y: p.y, angle: p.angle, life: p.life, maxLife: p.maxLife };
        }),
        hearts: state.hearts.map(function (h) {
          return { x: h.x, y: h.y, life: h.life, maxLife: h.maxLife, scale: h.scale };
        }),
        floatTexts: state.floatTexts.map(function (f) {
          return { text: f.text, x: f.x, y: f.y, life: f.life, maxLife: f.maxLife, color: f.color };
        }),
        tailPhase: state.tailPhase,
        breathPhase: state.breathPhase,
        whiskerPhase: state.whiskerPhase,
        isBlinking: state.isBlinking,
        eyeCloseRatio: state.eyeCloseRatio,
        headTiltRad: state.headTiltRad,
        headNodY: state.headNodY,
        chinLift: state.chinLift,
        earTwitchL: state.earTwitchL,
        earTwitchR: state.earTwitchR,
        mouthOpenRatio: state.mouthOpenRatio,
        tongueOutRatio: state.tongueOutRatio,
        idleAction: state.idleAction,
        screenShake: state.screenShake,
        catPopScale: state.catPopScale,
        noseSquintTimer: state.noseSquintTimer,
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
    MOODS: MOODS,
    createEngine: createEngine
  };
});
