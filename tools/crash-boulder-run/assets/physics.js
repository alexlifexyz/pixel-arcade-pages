(function (root) {
  'use strict';

  var LANE_WIDTH = 2.35;
  var GRAVITY = 36.0;
  var JUMP_VEL = 13.8;
  var BOUNCE_VEL = 16.4;
  var BASE_SPEED = 16.8;
  var MAX_SPEED = 29.5;
  var SPIN_DUR = 0.42;
  var SLIDE_DUR = 0.56;
  var INVULN_DUR = 1.15;
  var RUSH_DUR = 4.0;
  var BOULDER_SAFE_GAP = 5.4;
  var BOULDER_MAX_GAP = 7.6;
  var BOULDER_HIT_GAP = 2.15;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function createRng(seed) {
    var s = (seed >>> 0) || 0x9e3779b9;
    return function () {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return (s >>> 0) / 4294967296;
    };
  }

  function laneToX(lane) {
    // 相机在前方回望角色：屏幕左对应 +X，屏幕右对应 -X
    return -lane * LANE_WIDTH;
  }

  var globalEntitySeq = 1;

  function CrashBoulderSim(seed) {
    this.seed = seed || 20261202;
    this.rng = createRng(this.seed);
    this.reset();
  }

  CrashBoulderSim.prototype.reset = function (newSeed) {
    if (newSeed !== undefined) {
      this.seed = newSeed;
    }
    this.rng = createRng(this.seed);
    this.phase = 'ready'; // ready | playing | gameover
    this.paused = false;
    this.time = 0;
    this.distance = 0;
    this.speed = BASE_SPEED;
    this.score = 0;
    this.wumpas = 0;
    this.cratesSmashed = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.masks = 1; // 开局赠送 1 层守护面具提升爽感与容错
    this.rushTimer = 0;
    this.invulnTimer = 0;
    this.shake = 0;
    this.themeIdx = 0;
    this.autoPilot = false;
    this.deathReason = '';

    this.player = {
      lane: 0,
      targetLane: 0,
      x: 0,
      y: 0,
      z: 0,
      vy: 0,
      grounded: true,
      spinTimer: 0,
      slideTimer: 0,
      jumpBuffer: 0,
      spinBuffer: 0,
      runCycle: 0,
      spinAngle: 0,
      tilt: 0
    };

    this.boulder = {
      z: -BOULDER_SAFE_GAP,
      gap: BOULDER_SAFE_GAP,
      targetGap: BOULDER_SAFE_GAP,
      rotX: 0,
      bouncePhase: 0,
      radius: 2.85
    };

    this.entities = [];
    this.pits = [];
    this.events = [];
    this.nextSpawnZ = 24;

    // 预生成首屏前方跑道障碍与箱阵
    while (this.nextSpawnZ < 110) {
      this.spawnChunk();
    }
  };

  CrashBoulderSim.prototype.start = function () {
    if (this.phase === 'gameover') {
      this.reset(this.seed + 17);
    }
    this.phase = 'playing';
    this.paused = false;
    this.events.push({ type: 'start' });
  };

  CrashBoulderSim.prototype.setPaused = function (p) {
    this.paused = !!p;
  };

  CrashBoulderSim.prototype.setAutoPilot = function (on) {
    this.autoPilot = !!on;
  };

  CrashBoulderSim.prototype.moveLane = function (dir) {
    if (this.phase === 'ready') {
      this.start();
    }
    if (this.phase !== 'playing' || this.paused) return false;
    var next = clamp(this.player.targetLane + (dir < 0 ? -1 : 1), -1, 1);
    if (next !== this.player.targetLane) {
      this.player.targetLane = next;
      this.player.tilt = dir < 0 ? 0.32 : -0.32;
      this.events.push({ type: 'lane', dir: dir });
      return true;
    }
    return false;
  };

  CrashBoulderSim.prototype.jump = function () {
    if (this.phase === 'ready') {
      this.start();
    }
    if (this.phase !== 'playing' || this.paused) return false;
    this.player.jumpBuffer = 0.14;
    return true;
  };

  CrashBoulderSim.prototype.slide = function () {
    if (this.phase === 'ready') {
      this.start();
    }
    if (this.phase !== 'playing' || this.paused) return false;
    if (!this.player.grounded && this.player.vy > -18) {
      // 空中下划：极速重踏下落
      this.player.vy = -24;
      this.player.slideTimer = SLIDE_DUR * 0.8;
      this.events.push({ type: 'stomp' });
      return true;
    }
    if (this.player.slideTimer <= 0.1) {
      this.player.slideTimer = SLIDE_DUR;
      this.events.push({ type: 'slide' });
      return true;
    }
    return false;
  };

  CrashBoulderSim.prototype.spin = function () {
    if (this.phase === 'ready') {
      this.start();
    }
    if (this.phase !== 'playing' || this.paused) return false;
    this.player.spinBuffer = 0.12;
    return true;
  };

  function nextSeqId() {
    return globalEntitySeq++;
  }

  CrashBoulderSim.prototype.spawnChunk = function () {
    var z = this.nextSpawnZ;
    var r = this.rng();
    var lanes = [-1, 0, 1];
    var i;

    if (r < 0.34) {
      // 经典木箱连排 + 芒果弧线
      var lane = lanes[Math.floor(this.rng() * 3)];
      var count = 2 + Math.floor(this.rng() * 3);
      for (i = 0; i < count; i++) {
        this.entities.push({
          id: nextSeqId(),
          kind: (i === 1 && this.rng() < 0.3) ? 'bounce' : 'crate',
          lane: lane,
          x: laneToX(lane),
          y: 0,
          z: z + i * 2.2,
          alive: true,
          countdown: 0
        });
      }
      var sideLane = lane === 0 ? (this.rng() < 0.5 ? -1 : 1) : 0;
      for (i = 0; i < 3; i++) {
        this.entities.push({
          id: nextSeqId(),
          kind: 'wumpa',
          lane: sideLane,
          x: laneToX(sideLane),
          y: 0.75 + (i === 1 ? 0.5 : 0),
          z: z + i * 2.1,
          alive: true
        });
      }
      this.nextSpawnZ = z + 15 + this.rng() * 5;
    } else if (r < 0.58) {
      // 绿箱/倒计时红箱与安全跑道组合
      var safeLane = lanes[Math.floor(this.rng() * 3)];
      for (i = 0; i < 3; i++) {
        var ln = lanes[i];
        if (ln === safeLane) {
          this.entities.push({
            id: nextSeqId(),
            kind: this.rng() < 0.35 ? 'crate' : 'wumpa',
            lane: ln,
            x: laneToX(ln),
            y: ln === safeLane ? 0.7 : 0,
            z: z + 1.2,
            alive: true
          });
        } else {
          this.entities.push({
            id: nextSeqId(),
            kind: this.rng() < 0.55 ? 'hazard' : 'countdown',
            lane: ln,
            x: laneToX(ln),
            y: 0,
            z: z,
            alive: true,
            countdown: 0,
            triggered: false
          });
        }
      }
      this.nextSpawnZ = z + 16 + this.rng() * 5;
    } else if (r < 0.76) {
      // 悬空图腾横木（可下划滑铲或高跳）或地面深渊断口
      if (this.rng() < 0.55) {
        var barLane = lanes[Math.floor(this.rng() * 3)];
        this.entities.push({
          id: nextSeqId(),
          kind: 'bar',
          lane: barLane,
          x: laneToX(barLane),
          y: 0,
          z: z,
          alive: true
        });
        this.entities.push({
          id: nextSeqId(),
          kind: 'wumpa',
          lane: barLane,
          x: laneToX(barLane),
          y: 0.55,
          z: z + 2.2,
          alive: true
        });
        this.nextSpawnZ = z + 15 + this.rng() * 4;
      } else {
        // 单道或双道断桥深渊（总留至少 1 条安全道，也可跳跃越过）
        var bridgeLane = lanes[Math.floor(this.rng() * 3)];
        for (i = 0; i < 3; i++) {
          if (lanes[i] !== bridgeLane) {
            this.pits.push({
              id: nextSeqId(),
              lane: lanes[i],
              zStart: z - 1.8,
              zEnd: z + 3.4
            });
          } else {
            this.entities.push({
              id: nextSeqId(),
              kind: 'wumpa',
              lane: bridgeLane,
              x: laneToX(bridgeLane),
              y: 0.8,
              z: z + 0.8,
              alive: true
            });
          }
        }
        this.nextSpawnZ = z + 18 + this.rng() * 5;
      }
    } else {
      // 高奖励区：多箱阵列 + 概率守护面具
      var mLane = lanes[Math.floor(this.rng() * 3)];
      if (this.rng() < 0.25 && this.masks < 2) {
        this.entities.push({
          id: nextSeqId(),
          kind: 'mask',
          lane: mLane,
          x: laneToX(mLane),
          y: 0.9,
          z: z,
          alive: true
        });
      }
      for (i = -1; i <= 1; i++) {
        this.entities.push({
          id: nextSeqId(),
          kind: i === 0 ? 'bounce' : 'crate',
          lane: i,
          x: laneToX(i),
          y: 0,
          z: z + 3.5,
          alive: true
        });
      }
      this.nextSpawnZ = z + 17 + this.rng() * 5;
    }
  };

  CrashBoulderSim.prototype.runAutoPilot = function () {
    var p = this.player;
    var lookZ = p.z + 7.2;
    var i, ent, pit;
    var laneDanger = { '-1': 0, '0': 0, '1': 0 };
    for (i = 0; i < this.entities.length; i++) {
      ent = this.entities[i];
      if (!ent.alive) continue;
      if (ent.z > p.z - 0.5 && ent.z < lookZ + 3.5) {
        if (ent.kind === 'hazard' || ent.kind === 'countdown') {
          laneDanger[ent.lane] += 100;
        } else if (ent.kind === 'bar') {
          if (ent.lane === p.targetLane && ent.z - p.z < 5.5) {
            this.slide();
          }
          laneDanger[ent.lane] += 20;
        } else if (ent.kind === 'crate' || ent.kind === 'bounce') {
          if (ent.lane === p.targetLane && ent.z - p.z < 2.6) {
            this.spin();
          }
          laneDanger[ent.lane] -= 5;
        } else if (ent.kind === 'wumpa' || ent.kind === 'mask') {
          laneDanger[ent.lane] -= 3;
        }
      }
    }
    for (i = 0; i < this.pits.length; i++) {
      pit = this.pits[i];
      if (pit.zEnd > p.z && pit.zStart < lookZ + 2.0) {
        laneDanger[pit.lane] += 120;
        if (pit.lane === p.targetLane && pit.zStart - p.z < 3.0 && p.grounded) {
          this.jump();
        }
      }
    }
    var bestLane = p.targetLane;
    var bestScore = laneDanger[bestLane];
    for (var l = -1; l <= 1; l++) {
      if (laneDanger[l] < bestScore) {
        bestScore = laneDanger[l];
        bestLane = l;
      }
    }
    if (bestLane !== p.targetLane) {
      this.moveLane(bestLane - p.targetLane);
    }
  };

  CrashBoulderSim.prototype.addWumpa = function (n, x, y, z) {
    this.wumpas += n;
    this.score += n * 10;
    if (this.wumpas % 30 === 0 && this.masks < 2) {
      this.masks += 1;
      this.events.push({ type: 'shield', x: x, y: y, z: z });
    }
    this.events.push({ type: 'wumpa', count: n, x: x, y: y, z: z });
  };

  CrashBoulderSim.prototype.smashCrate = function (ent) {
    ent.alive = false;
    this.cratesSmashed += 1;
    this.combo += 1;
    this.comboTimer = 2.4;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    var bonus = 25 + Math.min(this.combo, 10) * 5;
    this.score += bonus;
    this.addWumpa(3, ent.x, ent.y + 0.6, ent.z);
    // 碎箱提气，稍微拉开巨石压迫
    this.boulder.targetGap = Math.min(BOULDER_MAX_GAP, this.boulder.targetGap + 0.35);
    this.shake = Math.max(this.shake, 0.22);
    this.events.push({ type: 'smash', x: ent.x, y: ent.y + 0.5, z: ent.z, combo: this.combo });
  };

  CrashBoulderSim.prototype.handleObstacleHit = function (fatal, reason, ent) {
    if (this.rushTimer > 0) {
      if (ent) this.smashCrate(ent);
      return;
    }
    if (this.invulnTimer > 0) {
      if (ent) ent.alive = false;
      return;
    }
    if (this.masks > 0) {
      this.masks -= 1;
      this.invulnTimer = INVULN_DUR;
      this.shake = 0.45;
      if (ent) ent.alive = false;
      this.boulder.targetGap = Math.max(2.6, this.boulder.targetGap - 1.1);
      this.events.push({ type: 'shield_break', x: this.player.x, y: this.player.y + 0.8, z: this.player.z });
      return;
    }
    if (!fatal) {
      this.invulnTimer = 0.65;
      this.combo = 0;
      this.shake = 0.5;
      this.boulder.targetGap = Math.max(0.8, this.boulder.targetGap - 2.1);
      this.boulder.gap -= 1.45;
      this.speed = Math.max(BASE_SPEED * 0.78, this.speed - 4.5);
      this.events.push({ type: 'stumble', x: this.player.x, y: this.player.y, z: this.player.z });
      if (this.boulder.gap <= BOULDER_HIT_GAP) {
        this.triggerGameOver('巨石追上压扁啦');
      }
      return;
    }
    this.triggerGameOver(reason || '撞上危险机关');
  };

  CrashBoulderSim.prototype.triggerGameOver = function (reason) {
    if (this.phase === 'gameover') return;
    this.phase = 'gameover';
    this.deathReason = reason || '逃亡结束';
    this.shake = 0.85;
    this.boulder.gap = 0.35;
    this.boulder.z = this.player.z - 0.35;
    this.events.push({ type: 'gameover', reason: this.deathReason });
  };

  CrashBoulderSim.prototype.step = function (dt) {
    var safeDt = clamp(dt, 0.001, 0.05);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - safeDt * 3.0);
    }
    if (this.paused || this.phase !== 'playing') {
      if (this.phase === 'ready') {
        this.player.runCycle += safeDt * 7.5;
        this.boulder.rotX += safeDt * 2.4;
      }
      return;
    }

    this.time += safeDt;

    if (this.autoPilot) {
      this.runAutoPilot();
    }

    var p = this.player;
    if (p.jumpBuffer > 0) p.jumpBuffer -= safeDt;
    if (p.spinBuffer > 0) p.spinBuffer -= safeDt;
    if (this.invulnTimer > 0) this.invulnTimer -= safeDt;
    if (this.rushTimer > 0) this.rushTimer -= safeDt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - safeDt * 1.9);
    if (this.comboTimer > 0) {
      this.comboTimer -= safeDt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    // 速度随里程平滑提升
    var targetSpeed = Math.min(MAX_SPEED, BASE_SPEED + this.distance * 0.0095);
    if (this.rushTimer > 0) targetSpeed += 5.5;
    this.speed += (targetSpeed - this.speed) * Math.min(1, safeDt * 2.8);

    // 执行预输入跳跃
    if (p.jumpBuffer > 0 && p.grounded) {
      p.vy = JUMP_VEL;
      p.grounded = false;
      p.jumpBuffer = 0;
      p.slideTimer = 0;
      this.events.push({ type: 'jump' });
    }

    // 执行预输入旋风转
    if (p.spinBuffer > 0 && p.spinTimer <= 0.08) {
      p.spinTimer = SPIN_DUR;
      p.spinBuffer = 0;
      this.events.push({ type: 'spin' });
    }

    if (p.spinTimer > 0) {
      p.spinTimer = Math.max(0, p.spinTimer - safeDt);
      p.spinAngle += safeDt * 28;
    } else {
      p.spinAngle = 0;
    }

    if (p.slideTimer > 0) {
      p.slideTimer = Math.max(0, p.slideTimer - safeDt);
    }

    // 跑道横向平滑过渡
    var destX = laneToX(p.targetLane);
    p.x += (destX - p.x) * Math.min(1, safeDt * 18.0);
    if (Math.abs(destX - p.x) < 0.2) {
      p.lane = p.targetLane;
    }
    p.tilt *= Math.pow(0.05, safeDt);

    // 垂直跳跃物理
    p.y += p.vy * safeDt;
    p.vy -= GRAVITY * safeDt;
    if (p.y <= 0) {
      // 检查脚下是否有深渊断口
      var overPit = false;
      for (var pi = 0; pi < this.pits.length; pi++) {
        var pit = this.pits[pi];
        if (p.z >= pit.zStart + 0.25 && p.z <= pit.zEnd - 0.25 && Math.abs(p.x - laneToX(pit.lane)) < 1.05) {
          overPit = true;
          break;
        }
      }
      if (overPit && this.rushTimer <= 0 && this.invulnTimer <= 0) {
        if (this.masks > 0) {
          this.masks -= 1;
          this.invulnTimer = INVULN_DUR;
          p.y = 0.2;
          p.vy = BOUNCE_VEL * 0.85;
          p.grounded = false;
          this.events.push({ type: 'shield_break', x: p.x, y: p.y, z: p.z });
        } else {
          p.y = -1.6;
          this.triggerGameOver('掉入神庙深渊啦');
          return;
        }
      } else {
        p.y = 0;
        p.vy = 0;
        p.grounded = true;
      }
    }

    // 向前推进
    var dz = this.speed * safeDt;
    p.z += dz;
    this.distance = Math.floor(p.z);
    this.score += dz * 1.5;
    p.runCycle += safeDt * (this.speed * 0.85);

    // 主题生态切换
    var nextTheme = 0;
    if (this.distance >= 950) nextTheme = 2;
    else if (this.distance >= 450) nextTheme = 1;
    if (nextTheme !== this.themeIdx) {
      this.themeIdx = nextTheme;
      this.events.push({ type: 'theme', themeIdx: nextTheme });
    }

    // 巨石追尾距缓慢向安全值微调回归（但不超过上限），若跌破接触阈值直接触发结算
    if (this.boulder.targetGap > BOULDER_HIT_GAP) {
      this.boulder.targetGap = clamp(this.boulder.targetGap + safeDt * 0.18, 0.5, BOULDER_SAFE_GAP + 1.4);
    }
    this.boulder.gap += (this.boulder.targetGap - this.boulder.gap) * Math.min(1, safeDt * 2.6);
    this.boulder.z = p.z - this.boulder.gap;
    this.boulder.rotX += dz * 0.55;
    this.boulder.bouncePhase += safeDt * 11;
    if (this.boulder.gap <= BOULDER_HIT_GAP) {
      this.triggerGameOver('巨石追上压扁啦');
      return;
    }

    // 不断生成前方新块并清理身后实体
    while (this.nextSpawnZ < p.z + 115) {
      this.spawnChunk();
    }

    var isSpinning = p.spinTimer > 0 || this.rushTimer > 0;
    var isSliding = p.slideTimer > 0;
    var playerTop = isSliding ? p.y + 0.75 : p.y + 1.75;

    for (var i = this.entities.length - 1; i >= 0; i--) {
      var ent = this.entities[i];
      if (!ent.alive || ent.z < p.z - 14) {
        if (!ent.alive || ent.z < p.z - 14) {
          this.entities.splice(i, 1);
        }
        continue;
      }

      // 倒计时红箱逻辑
      if (ent.kind === 'countdown') {
        if (!ent.triggered && ent.z - p.z < 9.5) {
          ent.triggered = true;
          ent.countdown = 1.45;
          this.events.push({ type: 'tick' });
        }
        if (ent.triggered && ent.countdown > 0) {
          var prevSec = Math.ceil(ent.countdown * 2);
          ent.countdown -= safeDt;
          if (Math.ceil(ent.countdown * 2) !== prevSec && ent.countdown > 0) {
            this.events.push({ type: 'tick' });
          }
          if (ent.countdown <= 0) {
            ent.alive = false;
            this.shake = Math.max(this.shake, 0.5);
            this.events.push({ type: 'boom', x: ent.x, y: 0.6, z: ent.z });
            var distToPlayer = Math.hypot(p.x - ent.x, p.z - ent.z);
            if (distToPlayer < 2.6 && p.y < 1.6) {
              this.handleObstacleHit(false, '被红箱气浪震退', null);
            }
            continue;
          }
        }
      }

      // 旋风转吸附附近芒果
      if (ent.kind === 'wumpa' && isSpinning) {
        var dW = Math.hypot(p.x - ent.x, p.z - ent.z);
        if (dW < 3.4) {
          ent.alive = false;
          this.addWumpa(1, ent.x, ent.y, ent.z);
          continue;
        }
      }

      var dx = Math.abs(p.x - ent.x);
      var dzHit = Math.abs(p.z - ent.z);
      var spinHitRadius = isSpinning ? 1.45 : 0.88;

      if (dx < spinHitRadius && dzHit < (isSpinning ? 1.35 : 0.85)) {
        if (ent.kind === 'wumpa') {
          if (p.y < ent.y + 1.35 && playerTop > ent.y - 0.5) {
            ent.alive = false;
            this.addWumpa(1, ent.x, ent.y, ent.z);
          }
        } else if (ent.kind === 'mask') {
          if (p.y < ent.y + 1.4) {
            ent.alive = false;
            if (this.masks >= 2) {
              this.rushTimer = RUSH_DUR;
            } else {
              this.masks += 1;
            }
            this.score += 80;
            this.boulder.targetGap = Math.min(BOULDER_MAX_GAP, this.boulder.targetGap + 1.0);
            this.events.push({ type: 'shield', x: ent.x, y: ent.y, z: ent.z });
          }
        } else if (ent.kind === 'crate') {
          if (isSpinning) {
            this.smashCrate(ent);
          } else if (p.vy < -1.0 && p.y > 0.65) {
            // 从上方踩碎木箱
            p.vy = JUMP_VEL * 0.86;
            p.grounded = false;
            this.smashCrate(ent);
          } else if (p.y < 1.15) {
            this.smashCrate(ent);
            this.handleObstacleHit(false, '被木箱绊了一脚', null);
          }
        } else if (ent.kind === 'bounce') {
          if (p.y > 0.45 || isSpinning) {
            p.vy = BOUNCE_VEL;
            p.grounded = false;
            this.smashCrate(ent);
            this.events.push({ type: 'bounce', x: ent.x, y: 0.8, z: ent.z });
          } else {
            p.vy = BOUNCE_VEL;
            p.grounded = false;
            this.smashCrate(ent);
            this.events.push({ type: 'bounce', x: ent.x, y: 0.8, z: ent.z });
          }
        } else if (ent.kind === 'countdown') {
          if (isSpinning) {
            // 旋风拍飞倒计时箱并安全碎箱加分
            this.smashCrate(ent);
          } else if (p.y < 1.2) {
            ent.alive = false;
            this.events.push({ type: 'boom', x: ent.x, y: 0.6, z: ent.z });
            this.handleObstacleHit(false, '撞响倒计时红箱', null);
          }
        } else if (ent.kind === 'hazard') {
          if (p.y < 1.25 && dx < 0.92 && dzHit < 0.85) {
            this.handleObstacleHit(true, '碰到了危险绿箱', ent);
          }
        } else if (ent.kind === 'bar') {
          if (!isSliding && p.y < 1.35 && dx < 0.95 && dzHit < 0.72) {
            this.handleObstacleHit(false, '撞到横木绊倒啦', ent);
          }
        }
      }
    }

    for (var pj = this.pits.length - 1; pj >= 0; pj--) {
      if (this.pits[pj].zEnd < p.z - 12) {
        this.pits.splice(pj, 1);
      }
    }
  };

  CrashBoulderSim.prototype.exportSnapshot = function () {
    return {
      phase: this.phase,
      paused: this.paused,
      distance: this.distance,
      score: Math.floor(this.score),
      wumpas: this.wumpas,
      cratesSmashed: this.cratesSmashed,
      combo: this.combo,
      maxCombo: this.maxCombo,
      masks: this.masks,
      boulderGap: Number(this.boulder.gap.toFixed(2)),
      themeIdx: this.themeIdx,
      speed: Number(this.speed.toFixed(1)),
      rush: this.rushTimer > 0,
      deathReason: this.deathReason
    };
  };

  root.CrashBoulderSim = CrashBoulderSim;
})(typeof window !== 'undefined' ? window : globalThis);
