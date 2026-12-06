(function (root) {
  'use strict';

  var App = (root.SpiderSwingApp = root.SpiderSwingApp || {});

  var WORLD_H = 852;
  var GRAVITY = 1520;
  var PIXELS_PER_METER = 14;
  var PERFECT_MIN_RAD = (15 * Math.PI) / 180;
  var PERFECT_MAX_RAD = (35 * Math.PI) / 180;
  var GOOD_MIN_RAD = (4 * Math.PI) / 180;
  var GOOD_MAX_RAD = (50 * Math.PI) / 180;
  var BIOME_SPAN_METERS = 2500;
  var BLACKHOLE_STREAK_REQ = 15;

  var BIOME_NAMES = [
    '霓虹摩天都市',
    '迷雾巨木森林',
    '荒漠无人废墟',
    '幽深奇峰山谷',
    '外星异星轨道'
  ];

  var PENALTY_TIERS = [60, 120, 220, 350];
  var WORMHOLE_TIERS = [500, 1000, 1500, 2000, 3000, 5000];

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function hypot(x, y) {
    return Math.sqrt(x * x + y * y);
  }

  function getBiomeIndex(meters) {
    var m = Math.max(0, Number(meters) || 0);
    return Math.floor(m / BIOME_SPAN_METERS) % BIOME_NAMES.length;
  }

  function createEngine(opts) {
    var options = opts || {};
    var viewW = options.viewW || 393;
    var viewH = options.viewH || WORLD_H;

    var rngSeed = typeof options.seed === 'number' ? options.seed : Math.floor(Date.now() % 2147483647);
    if (rngSeed <= 0) rngSeed = 13579;
    function rand() {
      rngSeed = (rngSeed * 16807) % 2147483647;
      return (rngSeed - 1) / 2147483646;
    }

    var state = {
      phase: 'ready', // 'ready' | 'playing' | 'falling' | 'gameover'
      paused: false,
      time: 0,
      playTime: 0,
      fallElapsed: 0,
      startX: 120,
      camX: 0,
      camY: 0,
      viewW: viewW,
      viewH: viewH,
      worldH: WORLD_H,
      distanceMeters: 0,
      maxMeters: 0,
      warpMeters: 0,
      penaltyMeters: 0,
      score: 0,
      bonusScore: 0,
      combo: 0,
      maxCombo: 0,
      multiplier: 1,
      swingStreak: 0,
      noFallStreak: 0,
      perfectCount: 0,
      ringsPassed: 0,
      dronesStomped: 0,
      dronesWrapped: 0,
      bulletsIntercepted: 0,
      bridgesPassed: 0,
      hazardsHit: 0,
      blackHolesEntered: 0,
      lives: 3,
      maxLives: 5,
      shieldTimer: 0,
      knockbackTimer: 0,
      doubleScoreTimer: 0,
      doubleScoreFactor: 1,
      nextMilestoneMeters: 1000,
      milestoneBanner: null,
      suitId: 'classic',
      hyperMode: false,
      neonBlend: 0,
      diveMode: false,
      diveTimer: 0,
      divePhase: 'none',
      divePulledUp: false,
      divesTriggered: 0,
      wormholeMode: false,
      wormholeTimer: 0,
      wormholeDuration: 2.2,
      wormholeStartMeters: 0,
      wormholeGainMeters: 1000,
      wormholeDisplayMeters: 0,
      shakeTimer: 0,
      shakeAmp: 0,
      speedLineAlpha: 0,
      holding: false,
      hero: {
        x: 120,
        y: 350,
        vx: 310,
        vy: -30,
        radius: 17,
        angle: 0,
        spin: 0,
        scarfWave: 0,
        boostTimer: 0,
        trail: []
      },
      web: {
        active: false,
        anchorId: null,
        ax: 0,
        ay: 0,
        length: 0,
        targetLength: 0,
        tension: 0,
        shootProgress: 0,
        swingAngle: 0,
        inPerfectWindow: false,
        anchorType: 'building',
        madeForwardSwing: false,
        startHeroX: 0
      },
      anchors: [],
      buildings: [],
      rings: [],
      drones: [],
      enemyBullets: [],
      bridges: [],
      diveOrbs: [],
      hazards: [],
      blackHoles: [],
      wrapNets: [],
      particles: [],
      shockwaves: [],
      releaseArcs: [],
      floatingTexts: [],
      events: [],
      nextAnchorId: 1,
      genCursorX: -80,
      segmentIndex: 0
    };

    function emit(type, data) {
      state.events.push({ type: type, data: data || {} });
    }

    function consumeEvents() {
      var out = state.events;
      state.events = [];
      return out;
    }

    function addFloatingText(x, y, text, color, scale) {
      state.floatingTexts.push({
        x: x,
        y: y,
        vy: -78,
        text: text,
        color: color || '#FFD84D',
        scale: scale || 1,
        life: 1.05,
        maxLife: 1.05
      });
    }

    function addShockwave(x, y, maxR, color) {
      state.shockwaves.push({
        x: x,
        y: y,
        r: 12,
        maxR: maxR || 150,
        color: color || '#FF3B5C',
        life: 0.42,
        maxLife: 0.42
      });
    }

    function spawnParticles(x, y, count, color, speedMin, speedMax) {
      var n = count || 10;
      for (var i = 0; i < n; i++) {
        var ang = rand() * Math.PI * 2;
        var spd = (speedMin || 70) + rand() * ((speedMax || 260) - (speedMin || 70));
        state.particles.push({
          x: x,
          y: y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 40,
          size: 2.5 + rand() * 4.5,
          color: color || '#FFFFFF',
          life: 0.35 + rand() * 0.45,
          maxLife: 0.8
        });
      }
    }

    function calcMultiplier(combo) {
      if (combo >= 5) return 5;
      if (combo >= 3) return 3;
      if (combo >= 2) return 2;
      return 1;
    }

    function getActiveScoreMultiplier() {
      var streakBonus = state.noFallStreak >= 14 ? 2 : 1;
      return state.multiplier * (state.doubleScoreTimer > 0 ? state.doubleScoreFactor : 1) * streakBonus;
    }

    function addAnchor(ax, ay, anchorType, buildingIdx, biomeIdx) {
      var id = state.nextAnchorId++;
      state.anchors.push({
        id: id,
        x: ax,
        y: ay,
        type: anchorType || 'building',
        buildingIdx: buildingIdx,
        biome: biomeIdx || 0,
        used: false,
        pulse: rand() * Math.PI * 2
      });
      return id;
    }

    function computeEffectiveMetersAtX(worldX) {
      var raw = Math.floor((worldX - state.startX) / PIXELS_PER_METER);
      return Math.max(0, raw + state.warpMeters - state.penaltyMeters);
    }

    function pickHazardTierForDistance(metersNow) {
      // 温和分级回撤 [60, 120, 220, 350]，并严格限制单次不超过当前米数的 25%，防止玩了半天退回原点
      var pool = [60];
      if (metersNow >= 400) pool.push(120);
      if (metersNow >= 900) pool.push(220);
      if (metersNow >= 1600) pool.push(350);
      var raw = pool[Math.floor(rand() * pool.length)];
      if (metersNow < 120) {
        return Math.max(10, Math.floor(metersNow * 0.2));
      }
      return Math.min(raw, Math.floor(metersNow * 0.25));
    }

    function pickWormholeGain() {
      // 基础随机 [500, 1000, 1500, 2000, 3000, 5000]；连续不掉落回合数越多，高品质高米数权重越高
      var s = state.noFallStreak || 0;
      var weights;
      if (s >= 28) {
        weights = [5, 12, 18, 25, 24, 16];
      } else if (s >= 16) {
        weights = [12, 22, 24, 22, 14, 6];
      } else {
        weights = [30, 30, 20, 12, 6, 2];
      }
      var total = 0;
      for (var i = 0; i < weights.length; i++) total += weights[i];
      var r = rand() * total;
      var acc = 0;
      for (var j = 0; j < WORMHOLE_TIERS.length; j++) {
        acc += weights[j];
        if (r <= acc) return WORMHOLE_TIERS[j];
      }
      return WORMHOLE_TIERS[1];
    }

    function spawnBlackHoleAhead(offsetPx) {
      var bx = state.hero.x + (offsetPx || 320);
      var by = clamp(state.hero.y - 25 + (rand() - 0.5) * 90, 210, 500);
      for (var i = 0; i < state.blackHoles.length; i++) {
        if (!state.blackHoles[i].collected && Math.abs(state.blackHoles[i].x - bx) < 480) {
          return;
        }
      }
      state.blackHoles.push({
        x: bx,
        y: by,
        r: 42,
        collected: false,
        rot: 0,
        pulse: 0
      });
      addFloatingText(bx - 40, by - 58, '时空黑洞降临!', '#C084FC', 1.25);
      emit('blackhole_spawn', { x: bx, y: by });
    }

    function spawnDroneAt(xPos, yPos, kind, ampScale) {
      var sc = ampScale || 1;
      state.drones.push({
        x: xPos,
        baseX: xPos,
        y: yPos,
        baseY: yPos,
        r: kind === 'shooter' ? 27 : (kind === 'hazard' ? 25 : 23),
        ampX: (28 + rand() * 32) * sc,
        ampY: (16 + rand() * 18) * sc,
        phase: rand() * Math.PI * 2,
        speed: 2.0 + rand() * 1.2,
        kind: kind || 'normal', // 'normal' | 'hazard' | 'shooter'
        fireCooldown: kind === 'shooter' ? (0.8 + rand() * 0.9) : 99,
        chargeTimer: 0,
        stomped: false,
        stompAnim: 0,
        wrapped: false,
        wrapTimer: 0,
        fallVy: 0,
        fallSpin: 0
      });
    }

    function generateSegment() {
      var idx = state.segmentIndex++;
      var x = state.genCursorX;
      var estMeters = computeEffectiveMetersAtX(x + 120);
      var biome = getBiomeIndex(estMeters);

      var gapW = idx < 3 ? 115 + rand() * 45 : 138 + rand() * 78;
      var bw = 112 + rand() * 88;
      var roofY;
      var isTowerDrop = idx >= 4 && idx % 5 === 4;
      var isBridgeZone = idx >= 4 && idx % 4 === 0;
      var isCrane = !isTowerDrop && idx >= 2 && idx % 3 === 2;

      if (idx === 0) {
        bw = 160;
        roofY = 230;
        gapW = 0;
      } else if (idx <= 3) {
        roofY = 175 + rand() * 65;
      } else if (isTowerDrop) {
        roofY = 105 + rand() * 35;
        gapW += 65;
      } else {
        roofY = 135 + rand() * 125;
      }

      var bx = x + gapW;
      var style = idx % 4;
      var hasSpire = isTowerDrop || (idx > 2 && rand() > 0.62);
      var hasWaterTower = !hasSpire && rand() > 0.52;
      var neonColor = (idx % 2 === 0) ? '#FF2A5F' : '#00D2FF';
      var bIdx = state.buildings.length;

      state.buildings.push({
        x: bx,
        y: roofY,
        w: bw,
        h: WORLD_H - roofY + 180,
        style: style,
        biome: biome,
        hasSpire: hasSpire,
        hasWaterTower: hasWaterTower,
        hasCrane: isCrane,
        neonColor: neonColor,
        winSeed: Math.floor(rand() * 1000)
      });

      if (isCrane) {
        var craneTipX = bx + bw + 56;
        var craneTipY = Math.max(92, roofY - 42);
        addAnchor(craneTipX, craneTipY, 'crane', bIdx, biome);
        addAnchor(bx + bw * 0.45, roofY + 6, 'building', bIdx, biome);
      } else {
        addAnchor(bx + bw * 0.52, roofY + 6, 'building', bIdx, biome);
        if (bw > 155) {
          addAnchor(bx + bw * 0.88, roofY + 10, 'building', bIdx, biome);
        }
      }

      if (idx >= 1) {
        var midX = x + gapW * 0.52;
        if (isBridgeZone) {
          var gapCenterY = 390 + rand() * 95;
          var gapHalfH = 114;
          state.bridges.push({
            x: bx - gapW * 0.45,
            w: 118,
            topBottomY: gapCenterY - gapHalfH,
            bottomTopY: gapCenterY + gapHalfH,
            biome: biome,
            passed: false
          });
          state.rings.push({
            x: bx - gapW * 0.45 + 59,
            y: gapCenterY,
            r: 36,
            collected: false,
            rot: 0
          });
        } else if (idx >= 1 && (idx % 2 === 1 || idx === 2 || isTowerDrop)) {
          var ringY = isTowerDrop ? 430 + rand() * 90 : 310 + rand() * 175;
          state.rings.push({
            x: midX + 26,
            y: ringY,
            r: 34,
            collected: false,
            rot: rand() * Math.PI
          });
          if (idx >= 5 && idx % 4 === 1) {
            state.rings.push({
              x: bx + bw * 0.65,
              y: clamp(ringY - 55 + rand() * 90, 260, 540),
              r: 31,
              collected: false,
              rot: rand() * Math.PI
            });
          }
        }

        // 间断性生成「陨星俯冲」大招球（略降频以免抢黑洞风头）
        if (idx >= 4 && idx % 7 === 4) {
          state.diveOrbs.push({
            x: bx + bw * 0.35,
            y: 255 + rand() * 110,
            r: 28,
            collected: false,
            pulse: rand() * Math.PI * 2
          });
        }

        // 惩罚斥力漩涡门（降低出现频率：第 5 段起每隔 6 段生成 1 个，控制总个数）
        if (idx >= 5 && !isBridgeZone && idx % 6 === 0) {
          var hazY = idx % 12 === 0 ? 495 + rand() * 75 : 290 + rand() * 100;
          var tierRoll = rand();
          var tierVal = tierRoll > 0.85 ? 350 : (tierRoll > 0.58 ? 220 : (tierRoll > 0.28 ? 120 : 60));
          state.hazards.push({
            x: midX + 44,
            y: hazY,
            r: tierVal >= 220 ? 29 : 26,
            kind: 'repulsor',
            tierLoss: tierVal,
            rot: rand() * Math.PI,
            cooldown: 0
          });
        }

        // 罕见自然时空黑洞（大幅降频：第 22 段起每 35 段仅刷 1 个，主要靠连续荡丝 15 回合召唤）
        if (idx >= 22 && idx % 35 === 22) {
          state.blackHoles.push({
            x: bx + bw * 0.45,
            y: 330 + rand() * 100,
            r: 40,
            collected: false,
            rot: 0,
            pulse: rand() * Math.PI * 2
          });
        }

        // 显著提高空中敌机密度，并引入可主动发射红弹攻击的「炮击无人机 (shooter)」
        if (idx >= 1 && !isBridgeZone) {
          var droneY = 365 + rand() * 200;
          var dKind = 'normal';
          if (idx >= 3 && idx % 3 === 0) dKind = 'shooter';
          else if (idx >= 4 && idx % 2 === 0) dKind = 'hazard';
          spawnDroneAt(bx + bw * 0.48, droneY, dKind, 1);

          // 第 4 段起经常刷出双敌编队（一上一下配合，鼓励使用大蛛网群捕）
          if (idx >= 4 && idx % 2 === 0) {
            var secondY = clamp(droneY + (droneY > 460 ? -135 : 125), 255, 595);
            var secondKind = idx % 4 === 0 ? 'shooter' : 'normal';
            spawnDroneAt(bx + bw * 0.88, secondY, secondKind, 0.85);
          }
        }
      }

      state.genCursorX = bx + bw;
    }

    function ensureWorldAhead() {
      var neededX = state.hero.x + Math.max(960, state.viewW * 1.9);
      while (state.genCursorX < neededX) {
        generateSegment();
      }
      var cullX = state.camX - 1800;
      while (state.buildings.length > 0 && state.buildings[0].x + state.buildings[0].w < cullX) {
        state.buildings.shift();
      }
      while (state.anchors.length > 0 && state.anchors[0].x < cullX) {
        state.anchors.shift();
      }
      while (state.rings.length > 0 && state.rings[0].x < cullX) {
        state.rings.shift();
      }
      while (state.drones.length > 0 && state.drones[0].x < cullX) {
        state.drones.shift();
      }
      while (state.bridges.length > 0 && state.bridges[0].x + state.bridges[0].w < cullX) {
        state.bridges.shift();
      }
      while (state.diveOrbs.length > 0 && state.diveOrbs[0].x < cullX) {
        state.diveOrbs.shift();
      }
      while (state.hazards.length > 0 && state.hazards[0].x < cullX) {
        state.hazards.shift();
      }
      while (state.blackHoles.length > 0 && state.blackHoles[0].x < cullX) {
        state.blackHoles.shift();
      }
    }

    function findBestAnchor() {
      var hx = state.hero.x;
      var hy = state.hero.y;
      var best = null;
      var bestScore = 1e9;
      for (var i = 0; i < state.anchors.length; i++) {
        var a = state.anchors[i];
        var dx = a.x - hx;
        var dy = a.y - hy;
        if (dx < 24 || dx > 440) continue;
        if (a.y > hy - 18 && hy > 220) continue;
        var d = hypot(dx, dy);
        if (d < 70 || d > 560) continue;
        var idealDx = 195;
        var score = Math.abs(dx - idealDx) * 1.15 + Math.abs(d - 255) * 0.7 + a.y * 0.2;
        if (score < bestScore) {
          bestScore = score;
          best = a;
        }
      }
      if (!best) {
        var fallbackX = hx + 200;
        var fallbackY = clamp(hy - 210, 95, 220);
        var biome = getBiomeIndex(state.distanceMeters);
        var aid = addAnchor(fallbackX, fallbackY, 'crane', -1, biome);
        for (var j = state.anchors.length - 1; j >= 0; j--) {
          if (state.anchors[j].id === aid) {
            best = state.anchors[j];
            break;
          }
        }
      }
      return best;
    }

    // 宽扇区探测：前方大范围内所有可被张开大蛛网捕获的敌机
    function getWrappableTarget() {
      var hx = state.hero.x;
      var hy = state.hero.y;
      var best = null;
      var bestDist = 1e9;
      for (var i = 0; i < state.drones.length; i++) {
        var dr = state.drones[i];
        if (dr.stomped || dr.wrapped) continue;
        var dx = dr.x - hx;
        var dy = dr.y - hy;
        if (dx < -60 || dx > 520) continue;
        if (Math.abs(dy) > 300) continue;
        var d = hypot(dx, dy);
        if (d < bestDist) {
          bestDist = d;
          best = dr;
        }
      }
      return best;
    }

    // 手部发射会张开的大圆形蜘蛛网：大范围群捕敌机 + 拦截击落沿途子弹
    function castWebWrap() {
      if (state.paused || state.phase === 'falling' || state.phase === 'gameover') {
        return { hit: false, count: 0 };
      }
      if (state.phase === 'ready') {
        state.phase = 'playing';
        emit('game_start', {});
      }

      var hx = state.hero.x;
      var hy = state.hero.y;
      var primary = getWrappableTarget();
      var tx = primary ? primary.x : (hx + 240);
      var ty = primary ? primary.y : (hy + 10);

      // 计算飞出的大蛛网中心与大捕网半径（95px ~ 135px 大圆形网面）
      var netRadius = 118;
      var dirAng = Math.atan2(ty - hy, Math.max(40, tx - hx));
      var dist = primary ? Math.min(460, hypot(tx - hx, ty - hy)) : 220;
      var netX = hx + Math.cos(dirAng) * dist;
      var netY = hy + Math.sin(dirAng) * dist;

      // 生成飞出张开的大蛛网动画实体（在渲染层从手腕射出并张开为辐射八边形蜘蛛网）
      state.wrapNets.push({
        sx: hx + 12,
        sy: hy - 4,
        tx: netX,
        ty: netY,
        maxR: netRadius,
        hit: false,
        life: 0.44,
        maxLife: 0.44
      });

      var caughtDrones = [];
      for (var i = 0; i < state.drones.length; i++) {
        var dr = state.drones[i];
        if (dr.stomped || dr.wrapped) continue;
        // 网面落点周围大圆内，或射线路径沿途均被蛛网兜住
        var distToNet = hypot(dr.x - netX, dr.y - netY);
        var inPath = dr.x >= hx - 30 && dr.x <= netX + netRadius && Math.abs(dr.y - (hy + (ty - hy) * clamp((dr.x - hx) / Math.max(1, netX - hx), 0, 1))) <= 78;
        if (distToNet <= netRadius + dr.r || inPath) {
          dr.wrapped = true;
          dr.wrapTimer = 0;
          dr.fallVy = 125;
          dr.fallSpin = (rand() > 0.5 ? 1 : -1) * 7.5;
          caughtDrones.push(dr);
          state.dronesWrapped += 1;
          addShockwave(dr.x, dr.y, 96, '#E2E8F0');
          spawnParticles(dr.x, dr.y, 14, '#FFFFFF', 80, 260);
        }
      }

      // 同时拦截并网碎飞向主角的敌方子弹
      var blockedBullets = 0;
      for (var b = state.enemyBullets.length - 1; b >= 0; b--) {
        var bl = state.enemyBullets[b];
        if (hypot(bl.x - netX, bl.y - netY) <= netRadius + 30 || hypot(bl.x - hx, bl.y - hy) <= 135) {
          spawnParticles(bl.x, bl.y, 10, '#FFFFFF', 70, 210);
          state.enemyBullets.splice(b, 1);
          blockedBullets += 1;
          state.bulletsIntercepted += 1;
        }
      }

      var totalHit = caughtDrones.length + blockedBullets;
      if (totalHit > 0) {
        state.wrapNets[state.wrapNets.length - 1].hit = true;
        var wrapPts = (caughtDrones.length * 130 + blockedBullets * 55) * getActiveScoreMultiplier();
        state.bonusScore += wrapPts;
        state.hero.vy = Math.min(state.hero.vy, -240);
        state.hero.vx = Math.max(state.hero.vx, 425);
        state.hero.boostTimer = Math.max(state.hero.boostTimer, 0.38);

        var msg = caughtDrones.length > 1
          ? ('大网群捕 x' + caughtDrones.length + ' +' + wrapPts)
          : (caughtDrones.length === 1 ? ('蛛网捕获 +' + wrapPts) : ('蛛网拦弹 +' + wrapPts));
        addFloatingText(netX, netY - 34, msg, '#FFFFFF', 1.18);
        emit('web_wrap_hit', { pts: wrapPts, count: caughtDrones.length, bullets: blockedBullets });
        return { hit: true, count: caughtDrones.length, bullets: blockedBullets, drone: caughtDrones[0] || null, pts: wrapPts };
      }

      emit('web_wrap_miss', {});
      return { hit: false, count: 0, bullets: 0, drone: null };
    }

    function applyPenaltyBounce(sourceX, sourceY, requestedTier, label) {
      if (state.wormholeMode || state.diveMode || state.shieldTimer > 0) {
        return false;
      }
      var h = state.hero;
      var curMeters = computeEffectiveMetersAtX(h.x);
      state.hazardsHit += 1;
      state.web.active = false;
      state.holding = false;
      state.combo = 0;
      state.multiplier = 1;
      state.hyperMode = false;
      state.swingStreak = 0;
      state.noFallStreak = 0;

      // 若触发前有指定等级则按等级封顶（单次绝不超过当前米数 25%），否则按当前里程随机抽取
      var loss;
      if (typeof requestedTier === 'number' && requestedTier > 0) {
        if (curMeters < 120) {
          loss = Math.max(10, Math.floor(curMeters * 0.2));
        } else {
          loss = Math.min(requestedTier, Math.floor(curMeters * 0.25));
        }
      } else {
        loss = pickHazardTierForDistance(curMeters);
      }

      state.penaltyMeters += loss;
      // 适度反向弹退，避免倒退过远打回原点
      var backSpeed = loss >= 220 ? -460 : -380;
      h.vx = backSpeed;
      h.vy = -195;
      h.spin = -8.5;
      h.boostTimer = 0;
      state.knockbackTimer = loss >= 220 ? 0.45 : 0.36;
      state.shieldTimer = 1.15;
      state.shakeTimer = loss >= 220 ? 0.32 : 0.24;
      state.shakeAmp = loss >= 220 ? 11 : 8;

      var newDist = computeEffectiveMetersAtX(h.x);
      state.distanceMeters = newDist;

      addShockwave(sourceX, sourceY, loss >= 220 ? 165 : 135, '#F43F5E');
      spawnParticles(sourceX, sourceY, loss >= 220 ? 22 : 16, '#E11D48', 110, 320);
      spawnParticles(sourceX, sourceY, 10, '#C084FC', 80, 240);
      addFloatingText(h.x, h.y - 44, (label || '强力斥力') + ' -' + loss + '米', '#FB7185', loss >= 220 ? 1.28 : 1.18);
      emit('hazard_hit', { loss: loss, meters: newDist });
      return true;
    }

    function attachWeb() {
      if (state.paused || state.phase === 'falling' || state.phase === 'gameover') return false;
      if (state.wormholeMode) return false;
      if (state.phase === 'ready') {
        state.phase = 'playing';
        emit('game_start', {});
      }
      var anchor = findBestAnchor();
      if (!anchor) return false;
      var dx = state.hero.x - anchor.x;
      var dy = state.hero.y - anchor.y;
      var dist = hypot(dx, dy);
      var targetL = clamp(dist * 0.94, 125, Math.min(390, WORLD_H - anchor.y - 110));
      state.web.active = true;
      state.web.anchorId = anchor.id;
      state.web.ax = anchor.x;
      state.web.ay = anchor.y;
      state.web.length = Math.max(115, dist);
      state.web.targetLength = targetL;
      state.web.tension = 0.6;
      state.web.shootProgress = 0;
      state.web.anchorType = anchor.type;
      state.web.inPerfectWindow = false;
      state.web.madeForwardSwing = false;
      state.web.startHeroX = state.hero.x;
      anchor.used = true;

      if (state.hero.vx < 220) state.hero.vx = 220;
      spawnParticles(anchor.x, anchor.y, 7, '#FFFFFF', 40, 150);
      emit('web_shoot', { ax: anchor.x, ay: anchor.y, type: anchor.type });
      return true;
    }

    function releaseWeb() {
      if (!state.web.active) return { released: false, isPerfect: false };
      var ax = state.web.ax;
      var ay = state.web.ay;
      var theta = Math.atan2(state.hero.x - ax, state.hero.y - ay);
      var forwardMoving = state.hero.vx > 90;
      var isPerfect = forwardMoving && theta >= PERFECT_MIN_RAD && theta <= PERFECT_MAX_RAD;
      var isGood = !isPerfect && forwardMoving && theta >= GOOD_MIN_RAD && theta <= GOOD_MAX_RAD;
      var movedForward = state.hero.x - state.web.startHeroX;

      state.web.active = false;
      state.web.inPerfectWindow = false;
      state.web.tension = 0;

      state.releaseArcs.push({
        ax: ax,
        ay: ay,
        hx: state.hero.x,
        hy: state.hero.y,
        theta: theta,
        isPerfect: isPerfect,
        hyperMode: state.hyperMode,
        life: isPerfect ? 0.38 : 0.24,
        maxLife: isPerfect ? 0.38 : 0.24
      });

      // 只有真实有效向前摆荡（前进 >= 75px 且处于正向摆弧）才计入连荡回合，避免原地连点刷黑洞
      if (forwardMoving && (movedForward >= 75 || state.web.madeForwardSwing) && (isPerfect || isGood)) {
        state.swingStreak += 1;
        state.noFallStreak += 1;
        if (state.noFallStreak === 14) {
          addFloatingText(state.hero.x, state.hero.y - 62, '14连荡无失误! 奖励品质升级', '#FDE047', 1.18);
        }
        if (state.swingStreak >= BLACKHOLE_STREAK_REQ) {
          state.swingStreak = 0;
          spawnBlackHoleAhead(320);
        }
      }

      if (isPerfect) {
        var wasHyper = state.hyperMode;
        state.combo += 1;
        if (state.combo > state.maxCombo) state.maxCombo = state.combo;
        state.perfectCount += 1;
        state.multiplier = calcMultiplier(state.combo);
        state.hyperMode = state.combo >= 5;

        var spd = hypot(state.hero.vx, state.hero.vy);
        var boostSpd = clamp(Math.max(spd * 1.28, 620), 620, state.hyperMode ? 1020 : 880);
        var launchAngle = clamp(-theta * 0.72 - 0.16, -0.78, -0.28);
        state.hero.vx = Math.cos(launchAngle) * boostSpd;
        state.hero.vy = Math.sin(launchAngle) * boostSpd;
        state.hero.boostTimer = 0.75;
        state.hero.spin = 11.5;

        var pts = 40 * getActiveScoreMultiplier();
        state.bonusScore += pts;
        state.shakeTimer = 0.22;
        state.shakeAmp = state.hyperMode ? 9 : 6;
        state.speedLineAlpha = 1.0;

        addShockwave(state.hero.x, state.hero.y, state.hyperMode ? 175 : 135, state.hyperMode ? '#00E5FF' : '#FF3358');
        spawnParticles(state.hero.x, state.hero.y, 16, state.hyperMode ? '#00E5FF' : '#FFD84D', 110, 340);
        var label = state.multiplier > 1 ? ('PERFECT x' + state.multiplier) : 'PERFECT!';
        addFloatingText(state.hero.x + 12, state.hero.y - 36, label, state.hyperMode ? '#00F0FF' : '#FFD84D', 1.25);

        emit('perfect_release', {
          combo: state.combo,
          multiplier: state.multiplier,
          hyperMode: state.hyperMode,
          justEnteredHyper: !wasHyper && state.hyperMode,
          thetaDeg: Math.round((theta * 180) / Math.PI)
        });
      } else if (isGood) {
        state.hero.vx = Math.max(state.hero.vx * 1.06, 360);
        state.hero.vy = Math.min(state.hero.vy - 95, -180);
        state.hero.spin = 6.5;
        addFloatingText(state.hero.x + 8, state.hero.y - 26, 'NICE', '#9BE7FF', 0.92);
        emit('normal_release', { good: true });
      } else {
        if (state.combo > 0) {
          state.combo = 0;
          state.multiplier = 1;
          state.hyperMode = false;
        }
        state.hero.spin = 4.2;
        emit('normal_release', { good: false });
      }
      return { released: true, isPerfect: isPerfect, combo: state.combo };
    }

    function setHolding(isDown) {
      if (state.paused) return;
      var down = !!isDown;
      if (down === state.holding) return;
      state.holding = down;
      if (down) attachWeb();
      else releaseWeb();
    }

    function checkMilestones(metersNow) {
      while (metersNow >= state.nextMilestoneMeters) {
        var m = state.nextMilestoneMeters;
        var isSuper = m >= 10000 && (m % 10000 === 0);
        var bonus = (isSuper ? 1200 : 280) * state.multiplier;
        state.bonusScore += bonus;
        state.doubleScoreTimer = isSuper ? 10.0 : 5.5;
        state.doubleScoreFactor = isSuper ? 3 : 2;
        state.shakeTimer = isSuper ? 0.45 : 0.25;
        state.shakeAmp = isSuper ? 12 : 7;

        var lifeRestored = false;
        if (isSuper && state.lives < state.maxLives) {
          state.lives += 1;
          lifeRestored = true;
        }

        state.milestoneBanner = {
          title: isSuper ? ('突破 ' + m + ' 米!') : ('跨越 ' + m + ' 米'),
          sub: isSuper
            ? ('超级里程碑 3 倍加分狂飙' + (lifeRestored ? ' · 生命 +1' : ''))
            : '里程碑双倍加分开启 · 生态风貌推进中',
          timer: isSuper ? 3.2 : 2.3,
          maxTimer: isSuper ? 3.2 : 2.3,
          isSuper: isSuper
        };

        var hx = state.hero.x;
        var hy = state.hero.y;
        addShockwave(hx, hy, isSuper ? 280 : 180, isSuper ? '#FDE047' : '#38BDF8');
        if (isSuper) addShockwave(hx, hy, 200, '#C084FC');
        spawnParticles(hx, hy, isSuper ? 38 : 20, isSuper ? '#FDE047' : '#38BDF8', 150, 440);
        if (isSuper) spawnParticles(hx, hy, 24, '#F472B6', 120, 380);
        emit('milestone', { meters: m, isSuper: isSuper, bonus: bonus, lifeRestored: lifeRestored });

        if (m < 2500) state.nextMilestoneMeters = 2500;
        else if (m < 5000) state.nextMilestoneMeters = 5000;
        else if (m < 7500) state.nextMilestoneMeters = 7500;
        else if (m < 10000) state.nextMilestoneMeters = 10000;
        else state.nextMilestoneMeters = m + 5000;
      }
    }

    function enterWormhole(bh) {
      bh.collected = true;
      state.blackHolesEntered += 1;
      state.web.active = false;
      state.holding = false;
      state.diveMode = false;
      state.wormholeMode = true;
      state.wormholeTimer = state.wormholeDuration;
      state.wormholeStartMeters = state.distanceMeters;
      state.wormholeGainMeters = pickWormholeGain();
      state.wormholeDisplayMeters = state.distanceMeters;
      state.shieldTimer = Math.max(state.shieldTimer, state.wormholeDuration + 1.4);

      var pts = (200 + Math.round(state.wormholeGainMeters * 0.15)) * getActiveScoreMultiplier();
      state.bonusScore += pts;
      state.shakeTimer = 0.4;
      state.shakeAmp = 12;
      state.speedLineAlpha = 1.0;

      addShockwave(bh.x, bh.y, 240, '#C084FC');
      addShockwave(bh.x, bh.y, 170, '#38BDF8');
      spawnParticles(bh.x, bh.y, 32, '#C084FC', 150, 460);
      addFloatingText(bh.x, bh.y - 40, '时空跃迁 +' + state.wormholeGainMeters + '米!', '#E879F9', 1.38);
      emit('blackhole_enter', { pts: pts, gain: state.wormholeGainMeters, count: state.blackHolesEntered });
    }

    function finishWormhole() {
      var gain = state.wormholeGainMeters || 1000;
      state.wormholeMode = false;
      state.wormholeTimer = 0;
      state.warpMeters += gain;

      var h = state.hero;
      h.y = 285;
      h.vx = 780;
      h.vy = -210;
      h.boostTimer = 1.25;
      h.spin = 12;
      state.shieldTimer = 1.6;
      state.shakeTimer = 0.35;
      state.shakeAmp = 10;

      for (var i = 0; i < state.hazards.length; i++) {
        if (Math.abs(state.hazards[i].x - h.x) < 420) {
          state.hazards[i].cooldown = 99;
        }
      }
      var biome = getBiomeIndex(computeEffectiveMetersAtX(h.x));
      addAnchor(h.x + 210, 155, 'crane', -1, biome);

      addShockwave(h.x, h.y, 260, '#FFFFFF');
      addShockwave(h.x, h.y, 190, '#38BDF8');
      spawnParticles(h.x, h.y, 34, '#38BDF8', 160, 440);
      addFloatingText(h.x, h.y - 45, '抵达 +' + gain + '米 新空域!', '#38BDF8', 1.3);
      emit('blackhole_exit', { gain: gain, meters: computeEffectiveMetersAtX(h.x) });
    }

    function triggerFallOrRescue() {
      var h = state.hero;
      state.web.active = false;
      state.holding = false;
      state.diveMode = false;
      state.combo = 0;
      state.multiplier = 1;
      state.hyperMode = false;
      state.swingStreak = 0;
      state.noFallStreak = 0;

      state.lives = Math.max(0, state.lives - 1);
      if (state.lives > 0) {
        h.y = WORLD_H - 46;
        h.vx = Math.max(360, Math.abs(h.vx) * 0.78);
        h.vy = -880;
        h.spin = 10;
        h.boostTimer = 0.85;
        state.shieldTimer = 2.0;
        state.shakeTimer = 0.25;
        state.shakeAmp = 9;
        var biome = getBiomeIndex(state.distanceMeters);
        addAnchor(h.x + 190, 165, 'crane', -1, biome);
        addShockwave(h.x, h.y - 30, 165, '#38BDF8');
        spawnParticles(h.x, h.y - 25, 22, '#38BDF8', 120, 340);
        addFloatingText(h.x, h.y - 75, '紧急救援! 剩余 ' + state.lives + ' 次', '#38BDF8', 1.24);
        emit('life_rescue', { livesLeft: state.lives });
      } else {
        state.phase = 'falling';
        state.fallElapsed = 0;
        state.shakeTimer = 0.28;
        state.shakeAmp = 10;
        emit('fall', getSummary());
      }
    }

    function step(dtRaw) {
      if (state.paused) return;
      var dt = clamp(dtRaw || 0.016, 0.001, 0.04);
      state.time += dt;

      for (var p = state.particles.length - 1; p >= 0; p--) {
        var pt = state.particles[p];
        pt.life -= dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 420 * dt;
        if (pt.life <= 0) state.particles.splice(p, 1);
      }
      for (var w = state.shockwaves.length - 1; w >= 0; w--) {
        var sw = state.shockwaves[w];
        sw.life -= dt;
        var prog = 1 - Math.max(0, sw.life / sw.maxLife);
        sw.r = 12 + (sw.maxR - 12) * (1 - Math.pow(1 - prog, 2));
        if (sw.life <= 0) state.shockwaves.splice(w, 1);
      }
      for (var ra = state.releaseArcs.length - 1; ra >= 0; ra--) {
        state.releaseArcs[ra].life -= dt;
        if (state.releaseArcs[ra].life <= 0) state.releaseArcs.splice(ra, 1);
      }
      for (var wn = state.wrapNets.length - 1; wn >= 0; wn--) {
        state.wrapNets[wn].life -= dt;
        if (state.wrapNets[wn].life <= 0) state.wrapNets.splice(wn, 1);
      }
      for (var f = state.floatingTexts.length - 1; f >= 0; f--) {
        var ft = state.floatingTexts[f];
        ft.life -= dt;
        ft.y += ft.vy * dt;
        ft.vy *= 0.94;
        if (ft.life <= 0) state.floatingTexts.splice(f, 1);
      }

      if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - dt);
      if (state.shieldTimer > 0) state.shieldTimer = Math.max(0, state.shieldTimer - dt);
      if (state.knockbackTimer > 0) state.knockbackTimer = Math.max(0, state.knockbackTimer - dt);
      if (state.doubleScoreTimer > 0) {
        state.doubleScoreTimer = Math.max(0, state.doubleScoreTimer - dt);
        if (state.doubleScoreTimer === 0) state.doubleScoreFactor = 1;
      }
      if (state.milestoneBanner) {
        state.milestoneBanner.timer -= dt;
        if (state.milestoneBanner.timer <= 0) state.milestoneBanner = null;
      }

      var targetNeon = state.hyperMode ? 1 : 0;
      state.neonBlend += (targetNeon - state.neonBlend) * Math.min(1, dt * 4.5);

      for (var ai = 0; ai < state.anchors.length; ai++) state.anchors[ai].pulse += dt * 4.2;
      for (var ri = 0; ri < state.rings.length; ri++) state.rings[ri].rot += dt * 2.4;
      for (var oi = 0; oi < state.diveOrbs.length; oi++) state.diveOrbs[oi].pulse += dt * 5.2;
      for (var hi = 0; hi < state.hazards.length; hi++) {
        state.hazards[hi].rot -= dt * 3.8;
        if (state.hazards[hi].cooldown > 0) state.hazards[hi].cooldown = Math.max(0, state.hazards[hi].cooldown - dt);
      }
      for (var bhi = 0; bhi < state.blackHoles.length; bhi++) {
        state.blackHoles[bhi].rot += dt * 4.2;
        state.blackHoles[bhi].pulse += dt * 5.0;
      }

      // 敌机巡逻、坠落与炮击开火逻辑
      for (var di = 0; di < state.drones.length; di++) {
        var dr = state.drones[di];
        if (dr.wrapped) {
          dr.wrapTimer += dt;
          dr.fallVy += 1180 * dt;
          dr.y += dr.fallVy * dt;
          dr.phase += dr.fallSpin * dt;
        } else if (!dr.stomped) {
          dr.phase += dt * dr.speed;
          dr.x = dr.baseX + Math.sin(dr.phase) * dr.ampX;
          dr.y = dr.baseY + Math.cos(dr.phase * 1.3) * dr.ampY;

          // 炮击型无人机：在主角前方一定范围内蓄力并发射追踪等离子弹
          if (dr.kind === 'shooter' && state.phase === 'playing' && !state.wormholeMode) {
            var dToHeroX = dr.x - state.hero.x;
            if (dToHeroX > 90 && dToHeroX < 560) {
              dr.fireCooldown -= dt;
              if (dr.fireCooldown <= 0.65 && dr.fireCooldown > 0) {
                dr.chargeTimer = 0.65 - dr.fireCooldown;
              }
              if (dr.fireCooldown <= 0) {
                dr.fireCooldown = 2.4 + rand() * 0.9;
                dr.chargeTimer = 0;
                var bAng = Math.atan2(state.hero.y - dr.y, state.hero.x - dr.x);
                var bSpd = 350;
                state.enemyBullets.push({
                  x: dr.x - 12,
                  y: dr.y,
                  vx: Math.cos(bAng) * bSpd,
                  vy: Math.sin(bAng) * bSpd,
                  r: 8,
                  life: 3.2
                });
                emit('enemy_fire', { x: dr.x, y: dr.y });
              }
            } else {
              dr.chargeTimer = 0;
            }
          }
        } else {
          dr.stompAnim += dt;
          dr.y += 460 * dt;
        }
      }

      // 敌方子弹推进与命中判定
      for (var bi = state.enemyBullets.length - 1; bi >= 0; bi--) {
        var bl = state.enemyBullets[bi];
        bl.life -= dt;
        bl.x += bl.vx * dt;
        bl.y += bl.vy * dt;
        if (bl.life <= 0 || bl.x < state.camX - 300 || bl.y < -60 || bl.y > WORLD_H + 80) {
          state.enemyBullets.splice(bi, 1);
          continue;
        }
        if (state.phase === 'playing' && hypot(state.hero.x - bl.x, state.hero.y - bl.y) <= bl.r + state.hero.radius) {
          if (state.diveMode || state.wormholeMode) {
            // 俯冲与虫洞期间直接撞碎敌弹
            spawnParticles(bl.x, bl.y, 10, '#00F0FF', 90, 260);
            state.enemyBullets.splice(bi, 1);
          } else {
            state.enemyBullets.splice(bi, 1);
            applyPenaltyBounce(bl.x, bl.y, 80, '炮击命中');
          }
        }
      }

      if (state.phase === 'ready') {
        state.hero.x += 185 * dt;
        state.hero.y = 330 + Math.sin(state.time * 3.4) * 18;
        state.hero.vx = 280;
        state.hero.vy = Math.cos(state.time * 3.4) * 45;
        state.hero.angle = Math.sin(state.time * 3.4) * 0.12;
        state.hero.scarfWave += dt * 11;
        state.startX = state.hero.x;
        state.camX = state.hero.x - state.viewW * 0.28;
        state.camY = clamp(state.hero.y - state.viewH * 0.52, 0, Math.max(0, WORLD_H - state.viewH));
        ensureWorldAhead();
        recordTrail();
        return;
      }

      if (state.phase === 'falling') {
        state.fallElapsed += dt;
        state.hero.vy += GRAVITY * 0.55 * dt;
        state.hero.x += state.hero.vx * 0.35 * dt;
        state.hero.y += state.hero.vy * 0.35 * dt;
        state.speedLineAlpha = Math.max(0, state.speedLineAlpha - dt * 3);
        if (state.fallElapsed >= 0.55) {
          state.phase = 'gameover';
          emit('gameover', getSummary());
        }
        return;
      }

      if (state.phase !== 'playing') return;

      state.playTime += dt;
      var h = state.hero;
      h.scarfWave += dt * (10 + hypot(h.vx, h.vy) * 0.014);
      if (h.boostTimer > 0) h.boostTimer = Math.max(0, h.boostTimer - dt);

      if (state.wormholeMode) {
        state.wormholeTimer -= dt;
        var ratio = clamp(1 - state.wormholeTimer / state.wormholeDuration, 0, 1);
        var eased = ratio < 0.5 ? 2 * ratio * ratio : 1 - Math.pow(-2 * ratio + 2, 2) / 2;
        var gainTotal = state.wormholeGainMeters || 1000;
        state.wormholeDisplayMeters = Math.round(state.wormholeStartMeters + gainTotal * eased);
        state.distanceMeters = state.wormholeDisplayMeters;
        if (state.distanceMeters > state.maxMeters) state.maxMeters = state.distanceMeters;
        state.score = state.maxMeters * 2 + state.bonusScore;
        checkMilestones(state.distanceMeters);

        h.x += 1200 * dt;
        h.y = 330 + Math.sin(state.time * 18) * 14;
        h.vx = 1200;
        h.vy = 0;
        h.angle = 0;
        state.speedLineAlpha = 1.0;
        state.camX = h.x - state.viewW * 0.25;
        state.camY = clamp(h.y - state.viewH * 0.5, 0, Math.max(0, WORLD_H - state.viewH));
        ensureWorldAhead();
        recordTrail();

        if (state.wormholeTimer <= 0) {
          finishWormhole();
        }
        return;
      }

      if (state.diveMode) {
        state.diveTimer -= dt;
        state.speedLineAlpha = 1.0;
        if (state.divePhase === 'dive') {
          h.vx = Math.max(h.vx, 720);
          h.vy = Math.max(h.vy, 980);
          h.angle = Math.atan2(h.vy, h.vx);
          h.x += h.vx * dt;
          h.y += h.vy * dt;
          if (Math.floor(state.time * 60) % 2 === 0) {
            spawnParticles(h.x, h.y, 2, '#00F0FF', 90, 260);
            spawnParticles(h.x, h.y, 1, '#FFD84D', 80, 220);
          }
          if (!state.divePulledUp && (h.y >= 635 || state.diveTimer <= 0.58)) {
            state.divePulledUp = true;
            state.divePhase = 'pullup';
            h.y = Math.min(h.y, 645);
            h.vx = 920;
            h.vy = -780;
            h.boostTimer = 1.05;
            h.spin = 15;
            state.shakeTimer = 0.28;
            state.shakeAmp = 10;
            addShockwave(h.x, h.y, 240, '#00E5FF');
            addShockwave(h.x, h.y, 175, '#FFD84D');
            spawnParticles(h.x, h.y, 28, '#00F0FF', 160, 440);
            spawnParticles(h.x, h.y, 14, '#FFD84D', 120, 360);
            addFloatingText(h.x, h.y - 38, '冲击腾空!', '#00F0FF', 1.32);
            emit('dive_pullup', {});
          }
        } else {
          h.vy += GRAVITY * 0.85 * dt;
          h.x += h.vx * dt;
          h.y += h.vy * dt;
          h.angle += h.spin * dt;
          if (state.diveTimer <= 0) {
            state.diveMode = false;
            state.divePhase = 'none';
          }
        }
      } else if (state.web.active) {
        state.web.shootProgress = Math.min(1, state.web.shootProgress + dt * 14);
        if (state.web.length > state.web.targetLength) {
          state.web.length = Math.max(state.web.targetLength, state.web.length - 165 * dt);
        }

        h.vy += GRAVITY * dt;
        var rx = h.x - state.web.ax;
        var ry = h.y - state.web.ay;
        var dist = hypot(rx, ry) || 1;
        var ux = rx / dist;
        var uy = ry / dist;
        var tx = uy;
        var ty = -ux;

        var swingAssist = state.hyperMode ? 520 : 390;
        var vt = h.vx * tx + h.vy * ty;
        if (vt < (state.hyperMode ? 880 : 720)) {
          h.vx += tx * swingAssist * dt;
          h.vy += ty * swingAssist * dt;
        }

        h.x += h.vx * dt;
        h.y += h.vy * dt;

        rx = h.x - state.web.ax;
        ry = h.y - state.web.ay;
        dist = hypot(rx, ry) || 1;
        if (dist >= state.web.length) {
          ux = rx / dist;
          uy = ry / dist;
          h.x = state.web.ax + ux * state.web.length;
          h.y = state.web.ay + uy * state.web.length;
          var vRad = h.vx * ux + h.vy * uy;
          if (vRad > 0) {
            h.vx -= vRad * ux;
            h.vy -= vRad * uy;
          }
          var vTanNow = h.vx * uy + h.vy * (-ux);
          var rawTension = (vTanNow * vTanNow) / Math.max(80, state.web.length) + GRAVITY * Math.max(0, uy);
          state.web.tension = clamp(rawTension / 2600, 0.2, 2.2);
        } else {
          state.web.tension = 0.25;
        }

        var theta = Math.atan2(h.x - state.web.ax, h.y - state.web.ay);
        state.web.swingAngle = theta;
        if (theta > 0.04 && h.vx > 80) state.web.madeForwardSwing = true;
        state.web.inPerfectWindow = h.vx > 90 && theta >= PERFECT_MIN_RAD && theta <= PERFECT_MAX_RAD;
        h.angle = -theta * 0.85;
        h.spin = 0;

        if (theta > (74 * Math.PI) / 180) {
          state.holding = false;
          releaseWeb();
        }
      } else {
        h.vy += GRAVITY * dt;
        h.vx *= (1 - 0.04 * dt);
        if (h.vx > 1120) h.vx = 1120;
        if (h.vx < -800) h.vx = -800;
        if (h.vy > 1180) h.vy = 1180;
        if (h.vy < -980) h.vy = -980;
        h.x += h.vx * dt;
        h.y += h.vy * dt;
        if (Math.abs(h.spin) > 0.2) {
          h.angle += h.spin * dt;
          h.spin *= (1 - 2.4 * dt);
        } else {
          var targetAng = clamp(Math.atan2(h.vy, Math.max(120, Math.abs(h.vx))), -0.9, 1.1);
          h.angle += (targetAng - h.angle) * Math.min(1, dt * 8);
        }
      }

      if (h.x < state.startX - 240) {
        h.x = state.startX - 240;
        if (h.vx < 0) h.vx = 180;
      }

      if (h.y < 42) {
        h.y = 42;
        if (h.vy < 0) h.vy *= -0.25;
      }

      // 碰撞检测 A：时空黑洞传送门
      for (var bhIdx = 0; bhIdx < state.blackHoles.length; bhIdx++) {
        var bh = state.blackHoles[bhIdx];
        if (bh.collected) continue;
        if (hypot(h.x - bh.x, h.y - bh.y) <= bh.r + h.radius + 16) {
          enterWormhole(bh);
          return;
        }
      }

      // 碰撞检测 0：陨星俯冲大招球
      for (var oIdx = 0; oIdx < state.diveOrbs.length; oIdx++) {
        var orb = state.diveOrbs[oIdx];
        if (orb.collected) continue;
        if (hypot(h.x - orb.x, h.y - orb.y) <= orb.r + h.radius + 12) {
          orb.collected = true;
          state.divesTriggered += 1;
          state.web.active = false;
          state.holding = false;
          state.diveMode = true;
          state.diveTimer = 1.45;
          state.divePhase = 'dive';
          state.divePulledUp = false;
          var orbPts = 200 * getActiveScoreMultiplier();
          state.bonusScore += orbPts;
          h.vx = Math.max(h.vx, 720);
          h.vy = 980;
          h.boostTimer = 1.25;
          state.shakeTimer = 0.32;
          state.shakeAmp = 11;
          state.speedLineAlpha = 1.0;
          addShockwave(orb.x, orb.y, 195, '#00F0FF');
          addShockwave(orb.x, orb.y, 130, '#FFD84D');
          spawnParticles(orb.x, orb.y, 26, '#00F0FF', 140, 420);
          spawnParticles(orb.x, orb.y, 14, '#FFD84D', 100, 320);
          addFloatingText(orb.x, orb.y - 36, '陨星俯冲 +' + orbPts, '#00F0FF', 1.35);
          emit('dive_ultimate', { pts: orbPts });
        }
      }

      // 碰撞检测 B：红紫斥力惩罚障碍（多档随机/分级回撤）
      for (var hIdx = 0; hIdx < state.hazards.length; hIdx++) {
        var hz = state.hazards[hIdx];
        if (hz.cooldown > 0) continue;
        if (hypot(h.x - hz.x, h.y - hz.y) <= hz.r + h.radius + 4) {
          hz.cooldown = 1.5;
          applyPenaltyBounce(hz.x, hz.y, hz.tierLoss || null, (hz.tierLoss >= 220 ? '强力斥力' : '斥力漩涡'));
        }
      }

      // 碰撞检测 1：空中黄金蛛网环（连荡 14+ 回合未掉落时，奖励加倍为双倍黄金充能）
      for (var rIdx = 0; rIdx < state.rings.length; rIdx++) {
        var ring = state.rings[rIdx];
        if (ring.collected) continue;
        if (hypot(h.x - ring.x, h.y - ring.y) <= ring.r + h.radius + 10) {
          ring.collected = true;
          state.ringsPassed += 1;
          var wasHyperRing = state.hyperMode;
          state.combo += 1;
          if (state.combo > state.maxCombo) state.maxCombo = state.combo;
          state.multiplier = calcMultiplier(state.combo);
          state.hyperMode = state.combo >= 5;
          var ringPts = 100 * getActiveScoreMultiplier();
          state.bonusScore += ringPts;
          h.vx = Math.max(h.vx + 220, state.hyperMode ? 900 : 760);
          h.vy = Math.min(h.vy, -240);
          h.boostTimer = 0.9;
          state.shakeTimer = 0.2;
          state.shakeAmp = 7;
          state.speedLineAlpha = 1.0;
          addShockwave(ring.x, ring.y, 145, '#FFD84D');
          spawnParticles(ring.x, ring.y, 18, '#FFD84D', 110, 320);
          addFloatingText(ring.x, ring.y - 34, (state.noFallStreak >= 14 ? '幸运金环 +' : '金环冲刺 +') + ringPts, '#FFE066', 1.2);
          emit('ring_boost', {
            pts: ringPts,
            combo: state.combo,
            justEnteredHyper: !wasHyperRing && state.hyperMode
          });
        }
      }

      // 碰撞检测 2：反派巡逻无人机（含普通、高危炸弹与炮击无人机）
      for (var dIdx = 0; dIdx < state.drones.length; dIdx++) {
        var drone = state.drones[dIdx];
        if (drone.stomped || drone.wrapped) continue;
        var ddx = h.x - drone.x;
        var ddy = h.y - drone.y;
        var dDist = hypot(ddx, ddy);
        if (dDist <= drone.r + h.radius + (state.diveMode ? 24 : 8)) {
          var isDangerous = drone.kind === 'hazard' || drone.kind === 'shooter';
          var isStomp = state.diveMode || (!isDangerous && (ddy <= 14 || h.vy > -60 || h.boostTimer > 0)) || (isDangerous && ddy < -6);
          if (isStomp) {
            drone.stomped = true;
            state.dronesStomped += 1;
            var stompPts = (state.diveMode ? 150 : 80) * getActiveScoreMultiplier();
            state.bonusScore += stompPts;
            if (!state.diveMode || state.divePhase !== 'dive') {
              h.vy = -560;
              h.vx = Math.max(h.vx + 130, 560);
              h.spin = 12;
            }
            h.boostTimer = Math.max(h.boostTimer, 0.45);
            state.shakeTimer = 0.16;
            state.shakeAmp = 6;
            addShockwave(drone.x, drone.y, 110, '#FF4D6D');
            spawnParticles(drone.x, drone.y, 14, '#FF6B81', 90, 290);
            addFloatingText(drone.x, drone.y - 30, '踩踏弹跳 +' + stompPts, '#FF758F', 1.12);
            emit('drone_stomp', { pts: stompPts, count: state.dronesStomped });
          } else {
            drone.stomped = true;
            if (isDangerous) {
              applyPenaltyBounce(drone.x, drone.y, 120, '撞击战机');
            } else {
              h.vx = Math.max(240, h.vx * 0.72);
              state.combo = 0;
              state.multiplier = 1;
              state.hyperMode = false;
              state.shakeTimer = 0.18;
              state.shakeAmp = 7;
              spawnParticles(drone.x, drone.y, 10, '#FF4D6D', 70, 200);
              emit('drone_bump', {});
            }
          }
        }
      }

      // 碰撞检测 3：高架桥洞穿梭
      for (var bIdx = 0; bIdx < state.bridges.length; bIdx++) {
        var br = state.bridges[bIdx];
        if (h.x + h.radius > br.x && h.x - h.radius < br.x + br.w) {
          if (h.y - h.radius < br.topBottomY) {
            h.y = br.topBottomY + h.radius + 2;
            h.vy = Math.abs(h.vy) * 0.45 + 90;
            state.shakeTimer = 0.12;
            state.shakeAmp = 5;
          } else if (h.y + h.radius > br.bottomTopY) {
            h.y = br.bottomTopY - h.radius - 2;
            h.vy = -Math.max(260, Math.abs(h.vy) * 0.55);
            state.shakeTimer = 0.12;
            state.shakeAmp = 5;
          }
        }
        if (!br.passed && h.x > br.x + br.w) {
          br.passed = true;
          state.bridgesPassed += 1;
          var brPts = 60 * getActiveScoreMultiplier();
          state.bonusScore += brPts;
          addFloatingText(h.x, h.y - 34, '通道穿梭 +' + brPts, '#70F8BA', 1.05);
          emit('bridge_pass', { pts: brPts });
        }
      }

      // 实时米数、最远记录、里程碑与总分计算
      var metersNow = computeEffectiveMetersAtX(h.x);
      state.distanceMeters = metersNow;
      if (metersNow > state.maxMeters) {
        state.maxMeters = metersNow;
      }
      checkMilestones(metersNow);
      state.score = state.maxMeters * 2 + state.bonusScore;

      var speedNow = hypot(h.vx, h.vy);
      var targetSpeedLine = state.hyperMode ? 0.85 : (speedNow > 620 ? clamp((speedNow - 620) / 300, 0, 0.72) : 0);
      state.speedLineAlpha += (targetSpeedLine - state.speedLineAlpha) * Math.min(1, dt * 6);

      // 水平与垂直相机跟随（横屏放大时可顺滑上下查看高楼顶与地面深渊）
      var leadX = clamp(h.vx * 0.14, -85, 85);
      var targetCamX = h.x - state.viewW * 0.27 + leadX;
      state.camX += (targetCamX - state.camX) * Math.min(1, dt * 9.5);

      var maxCamY = Math.max(0, WORLD_H - state.viewH);
      var targetCamY = maxCamY > 0
        ? clamp(h.y - state.viewH * 0.50, 0, maxCamY)
        : clamp((h.y - WORLD_H * 0.48) * 0.14, -40, 45);
      state.camY += (targetCamY - state.camY) * Math.min(1, dt * 6.5);

      recordTrail();
      ensureWorldAhead();

      if (h.y > WORLD_H + 54) {
        triggerFallOrRescue();
      }
    }

    function recordTrail() {
      var h = state.hero;
      h.trail.push({
        x: h.x,
        y: h.y,
        angle: h.angle,
        hyper: state.hyperMode || h.boostTimer > 0 || state.wormholeMode
      });
      var maxLen = state.hyperMode || state.wormholeMode ? 18 : 12;
      while (h.trail.length > maxLen) {
        h.trail.shift();
      }
    }

    function getSummary() {
      var bestInRun = Math.max(state.distanceMeters, state.maxMeters);
      var titleObj = App.getCityTitle ? App.getCityTitle(bestInRun) : { name: '友善好邻居', sub: '' };
      return {
        meters: bestInRun,
        currentMeters: state.distanceMeters,
        score: state.score,
        maxCombo: state.maxCombo,
        perfectCount: state.perfectCount,
        ringsPassed: state.ringsPassed,
        dronesStomped: state.dronesStomped,
        dronesWrapped: state.dronesWrapped,
        bulletsIntercepted: state.bulletsIntercepted,
        bridgesPassed: state.bridgesPassed,
        divesTriggered: state.divesTriggered,
        blackHolesEntered: state.blackHolesEntered,
        hazardsHit: state.hazardsHit,
        biomeName: BIOME_NAMES[getBiomeIndex(bestInRun)],
        playTime: Number(state.playTime.toFixed(1)),
        titleName: titleObj.name,
        titleSub: titleObj.sub
      };
    }

    function exportProgress() {
      return {
        version: 3,
        savedAt: Date.now(),
        distanceMeters: state.distanceMeters,
        maxMeters: state.maxMeters,
        warpMeters: state.warpMeters,
        penaltyMeters: state.penaltyMeters,
        score: state.score,
        bonusScore: state.bonusScore,
        combo: state.combo,
        maxCombo: state.maxCombo,
        multiplier: state.multiplier,
        swingStreak: state.swingStreak,
        noFallStreak: state.noFallStreak,
        perfectCount: state.perfectCount,
        ringsPassed: state.ringsPassed,
        dronesStomped: state.dronesStomped,
        dronesWrapped: state.dronesWrapped,
        bulletsIntercepted: state.bulletsIntercepted,
        bridgesPassed: state.bridgesPassed,
        divesTriggered: state.divesTriggered,
        blackHolesEntered: state.blackHolesEntered,
        hazardsHit: state.hazardsHit,
        lives: Math.max(1, state.lives),
        nextMilestoneMeters: state.nextMilestoneMeters,
        playTime: Number(state.playTime.toFixed(1)),
        suitId: state.suitId
      };
    }

    function importProgress(saved) {
      if (!saved || typeof saved !== 'object') return false;
      reset(state.viewW, state.viewH);
      var targetMeters = Math.max(0, Number(saved.distanceMeters) || 0);
      var baseRaw = Math.floor((state.hero.x - state.startX) / PIXELS_PER_METER);
      state.warpMeters = targetMeters - baseRaw;
      state.penaltyMeters = 0;
      state.distanceMeters = targetMeters;
      state.maxMeters = Math.max(targetMeters, Number(saved.maxMeters) || targetMeters);
      state.bonusScore = Number(saved.bonusScore) || 0;
      state.score = state.maxMeters * 2 + state.bonusScore;
      state.combo = Number(saved.combo) || 0;
      state.maxCombo = Math.max(state.combo, Number(saved.maxCombo) || 0);
      state.multiplier = calcMultiplier(state.combo);
      state.hyperMode = state.combo >= 5;
      state.swingStreak = Number(saved.swingStreak) || 0;
      state.noFallStreak = Number(saved.noFallStreak) || 0;
      state.perfectCount = Number(saved.perfectCount) || 0;
      state.ringsPassed = Number(saved.ringsPassed) || 0;
      state.dronesStomped = Number(saved.dronesStomped) || 0;
      state.dronesWrapped = Number(saved.dronesWrapped) || 0;
      state.bulletsIntercepted = Number(saved.bulletsIntercepted) || 0;
      state.bridgesPassed = Number(saved.bridgesPassed) || 0;
      state.divesTriggered = Number(saved.divesTriggered) || 0;
      state.blackHolesEntered = Number(saved.blackHolesEntered) || 0;
      state.hazardsHit = Number(saved.hazardsHit) || 0;
      state.lives = clamp(Number(saved.lives) || 3, 1, state.maxLives);
      state.nextMilestoneMeters = Math.max(1000, Number(saved.nextMilestoneMeters) || 1000);
      state.playTime = Number(saved.playTime) || 0;
      if (saved.suitId) state.suitId = String(saved.suitId);

      state.anchors = [];
      state.buildings = [];
      state.rings = [];
      state.drones = [];
      state.enemyBullets = [];
      state.bridges = [];
      state.diveOrbs = [];
      state.hazards = [];
      state.blackHoles = [];
      state.genCursorX = -80;
      state.segmentIndex = 0;
      state.phase = 'playing';
      state.paused = false;
      state.hero.y = 260;
      state.hero.vx = 380;
      state.hero.vy = -120;
      state.shieldTimer = 2.0;
      ensureWorldAhead();
      addFloatingText(state.hero.x, state.hero.y - 40, '读取存档 ' + targetMeters + '米', '#38BDF8', 1.2);
      return true;
    }

    function reset(newViewW, newViewH) {
      if (newViewW) state.viewW = newViewW;
      if (newViewH) state.viewH = newViewH;
      var keepSuit = state.suitId || 'classic';
      state.phase = 'ready';
      state.paused = false;
      state.time = 0;
      state.playTime = 0;
      state.fallElapsed = 0;
      state.startX = 120;
      state.camX = 0;
      state.camY = 0;
      state.distanceMeters = 0;
      state.maxMeters = 0;
      state.warpMeters = 0;
      state.penaltyMeters = 0;
      state.score = 0;
      state.bonusScore = 0;
      state.combo = 0;
      state.maxCombo = 0;
      state.multiplier = 1;
      state.swingStreak = 0;
      state.noFallStreak = 0;
      state.perfectCount = 0;
      state.ringsPassed = 0;
      state.dronesStomped = 0;
      state.dronesWrapped = 0;
      state.bulletsIntercepted = 0;
      state.bridgesPassed = 0;
      state.hazardsHit = 0;
      state.blackHolesEntered = 0;
      state.lives = 3;
      state.shieldTimer = 0;
      state.knockbackTimer = 0;
      state.doubleScoreTimer = 0;
      state.doubleScoreFactor = 1;
      state.nextMilestoneMeters = 1000;
      state.milestoneBanner = null;
      state.suitId = keepSuit;
      state.hyperMode = false;
      state.neonBlend = 0;
      state.diveMode = false;
      state.diveTimer = 0;
      state.divePhase = 'none';
      state.divePulledUp = false;
      state.divesTriggered = 0;
      state.wormholeMode = false;
      state.wormholeTimer = 0;
      state.wormholeStartMeters = 0;
      state.wormholeGainMeters = 1000;
      state.wormholeDisplayMeters = 0;
      state.shakeTimer = 0;
      state.shakeAmp = 0;
      state.speedLineAlpha = 0;
      state.holding = false;

      state.hero.x = 120;
      state.hero.y = 330;
      state.hero.vx = 300;
      state.hero.vy = -20;
      state.hero.angle = 0;
      state.hero.spin = 0;
      state.hero.scarfWave = 0;
      state.hero.boostTimer = 0;
      state.hero.trail = [];

      state.web.active = false;
      state.web.anchorId = null;
      state.web.tension = 0;
      state.web.shootProgress = 0;
      state.web.inPerfectWindow = false;
      state.web.madeForwardSwing = false;
      state.web.startHeroX = 120;

      state.anchors = [];
      state.buildings = [];
      state.rings = [];
      state.drones = [];
      state.enemyBullets = [];
      state.bridges = [];
      state.diveOrbs = [];
      state.hazards = [];
      state.blackHoles = [];
      state.wrapNets = [];
      state.particles = [];
      state.shockwaves = [];
      state.releaseArcs = [];
      state.floatingTexts = [];
      state.events = [];
      state.nextAnchorId = 1;
      state.genCursorX = -80;
      state.segmentIndex = 0;

      ensureWorldAhead();
      state.camX = state.hero.x - state.viewW * 0.28;
      state.camY = clamp(state.hero.y - state.viewH * 0.52, 0, Math.max(0, WORLD_H - state.viewH));
    }

    function setViewport(w, h) {
      if (w > 100) state.viewW = w;
      if (h > 100) state.viewH = h;
    }

    function setPaused(flag) {
      state.paused = !!flag;
      if (state.paused && state.holding) {
        state.holding = false;
        state.web.active = false;
      }
    }

    function setSuit(suitId) {
      state.suitId = suitId || 'classic';
    }

    reset(viewW, viewH);

    return {
      state: state,
      WORLD_H: WORLD_H,
      BIOME_SPAN_METERS: BIOME_SPAN_METERS,
      BLACKHOLE_STREAK_REQ: BLACKHOLE_STREAK_REQ,
      BIOME_NAMES: BIOME_NAMES,
      PENALTY_TIERS: PENALTY_TIERS,
      WORMHOLE_TIERS: WORMHOLE_TIERS,
      PERFECT_MIN_RAD: PERFECT_MIN_RAD,
      PERFECT_MAX_RAD: PERFECT_MAX_RAD,
      setHolding: setHolding,
      attachWeb: attachWeb,
      releaseWeb: releaseWeb,
      castWebWrap: castWebWrap,
      getWrappableTarget: getWrappableTarget,
      setPaused: setPaused,
      setSuit: setSuit,
      exportProgress: exportProgress,
      importProgress: importProgress,
      step: step,
      reset: reset,
      setViewport: setViewport,
      consumeEvents: consumeEvents,
      getSummary: getSummary,
      getBiomeIndex: function () { return getBiomeIndex(state.distanceMeters); }
    };
  }

  App.Physics = {
    WORLD_H: WORLD_H,
    BIOME_SPAN_METERS: BIOME_SPAN_METERS,
    BLACKHOLE_STREAK_REQ: BLACKHOLE_STREAK_REQ,
    BIOME_NAMES: BIOME_NAMES,
    PENALTY_TIERS: PENALTY_TIERS,
    WORMHOLE_TIERS: WORMHOLE_TIERS,
    PERFECT_MIN_RAD: PERFECT_MIN_RAD,
    PERFECT_MAX_RAD: PERFECT_MAX_RAD,
    getBiomeIndex: getBiomeIndex,
    createEngine: createEngine
  };
})(typeof window !== 'undefined' ? window : globalThis);
