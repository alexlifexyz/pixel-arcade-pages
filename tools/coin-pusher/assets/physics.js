(function (root) {
  'use strict';

  var BOARD_HALF_W = 156;
  var BOARD_LEN = 420;
  var BACK_WALL_Y = 78;
  var SLIDER_MIN_Y = 148;
  var SLIDER_MAX_Y = 226;
  var SIDE_OUT_Y = 348;
  var DISC_RADIUS = 14.8;
  var SHELF_Z = 18;
  var MAX_ACTIVE_DISCS = 320;

  var PEG_H = 148;
  var PEG_RADIUS = 4.5;

  function createRng(seed) {
    var s = (seed || 20261201) >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function buildPegs() {
    var pegs = [];
    var rows = [
      { y: 26, cols: 5, span: 224 },
      { y: 64, cols: 4, span: 168 },
      { y: 102, cols: 5, span: 224 }
    ];
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      for (var c = 0; c < row.cols; c++) {
        var frac = row.cols > 1 ? c / (row.cols - 1) : 0.5;
        pegs.push({
          x: -row.span * 0.5 + frac * row.span,
          y: row.y,
          r: PEG_RADIUS,
          hitFlash: 0
        });
      }
    }
    return pegs;
  }

  function WaterfallPhysics(options) {
    options = options || {};
    this.collectibles = options.collectibles || [];
    this.rng = createRng(options.seed || 20261201);
    this.pegs = buildPegs();
    this.reset();
  }

  WaterfallPhysics.prototype.reset = function () {
    this.time = 0;
    this.frame = 0;
    this.paused = false;
    this._warming = false;

    this.stockDiscs = 60;
    this.maxStock = 80;
    this.regenTimer = 0;

    this.score = 0;
    this.droppedCount = 0;
    this.playerDropCount = 0;
    this.cascadeCombo = 0;
    this.cascadeWindow = 0;
    this.bestCascade = 0;
    this.rushTimer = 0;
    this.rushRainTimer = 0;

    this.energy = 35;
    this.guardTimer = 0;
    this.shakeTimer = 0;
    this.shakeCooldown = 0;

    this.sliderY = SLIDER_MIN_Y;
    this.prevSliderY = SLIDER_MIN_Y;
    this.sliderPhase = 0;

    this.chuteX = 0;
    this.chuteDir = 1;
    this.manualAim = false;
    this.aimHoldTimer = 0;
    this.dropBuffer = 0;
    this.dropCooldown = 0;

    this.splitGateX = 0;
    this.splitGateDir = 1;
    this.splitGateFlash = 0;

    this.nextId = 1;
    this.pegDiscs = [];
    this.discs = [];
    this.fallingDiscs = [];
    this.trayDiscs = [];
    this.popups = [];
    this.unlockedIds = {};
    this.events = [];

    for (var p = 0; p < this.pegs.length; p++) {
      this.pegs[p].hitFlash = 0;
    }

    this._seedBoard();
  };

  WaterfallPhysics.prototype._pickCollectible = function () {
    if (!this.collectibles.length) {
      return { id: 'gem_azure', name: '海蓝宝石', value: 15, color: '#0284c7', accent: '#bae6fd', shape: 'diamond' };
    }
    var idx = Math.floor(this.rng() * this.collectibles.length);
    return this.collectibles[idx];
  };

  WaterfallPhysics.prototype._spawnDisc = function (x, y, z, kind, opts) {
    opts = opts || {};
    var r = kind === 'collectible' ? DISC_RADIUS * 1.12 : DISC_RADIUS;
    var item = {
      id: this.nextId++,
      kind: kind || 'base', // 'base' | 'aqua' | 'collectible'
      x: x,
      y: y,
      z: z || 0,
      prevX: x,
      prevY: y,
      vx: opts.vx || 0,
      vy: opts.vy || 0,
      vz: opts.vz || 0,
      r: r,
      weight: kind === 'collectible' ? 1.25 : (kind === 'aqua' ? 1.08 : 1),
      value: kind === 'collectible' ? (opts.meta ? opts.meta.value : 25) : (kind === 'aqua' ? 5 : 1),
      meta: opts.meta || null,
      tilt: (this.rng() - 0.5) * 0.12,
      variant: Math.floor(this.rng() * 4),
      isShelf: !!opts.isShelf,
      settled: true
    };
    this.discs.push(item);
    return item;
  };

  WaterfallPhysics.prototype._seedBoard = function () {
    var y = 245;
    var rowIdx = 0;
    while (y <= 407) {
      var cols = rowIdx % 2 === 0 ? 10 : 9;
      var margin = rowIdx % 2 === 0 ? 18 : 33;
      var span = (BOARD_HALF_W - margin) * 2;
      for (var c = 0; c < cols; c++) {
        var frac = cols > 1 ? c / (cols - 1) : 0.5;
        var cx = -BOARD_HALF_W + margin + frac * span + (this.rng() - 0.5) * 1.6;
        var cy = y + (this.rng() - 0.5) * 1.4;
        var kind = (rowIdx >= 3 && (c === 3 || c === 6) && this.rng() < 0.45) ? 'aqua' : 'base';
        this._spawnDisc(cx, cy, 0, kind);
      }
      y += 26.0;
      rowIdx++;
    }

    for (var s = 0; s < 56; s++) {
      var lx = (this.rng() * 2 - 1) * (BOARD_HALF_W - 24);
      var ly = 262 + this.rng() * 138;
      var lk = s % 6 === 0 ? 'aqua' : 'base';
      this._spawnDisc(lx, ly, 6.0, lk);
    }

    var shelfYs = [100, 130];
    for (var sr = 0; sr < shelfYs.length; sr++) {
      for (var px = -BOARD_HALF_W + 22; px <= BOARD_HALF_W - 22; px += 29) {
        this._spawnDisc(
          px + (this.rng() - 0.5) * 2.0,
          shelfYs[sr] + (this.rng() - 0.5) * 1.5,
          SHELF_Z,
          this.rng() < 0.22 ? 'aqua' : 'base',
          { isShelf: true }
        );
      }
    }

    this._relaxPairsOnly(24);
    this._preSettleBoard(170);

    var gemSpots = [-72, 0, 72];
    for (var g = 0; g < gemSpots.length; g++) {
      this._spawnDisc(gemSpots[g], 382 + (g % 2) * 10, 12.0, 'collectible', {
        meta: this._pickCollectible()
      });
    }
  };

  WaterfallPhysics.prototype._preSettleBoard = function (frames) {
    this._warming = true;
    for (var i = 0; i < frames; i++) {
      this.step(1 / 60);
    }
    this._warming = false;
    this.time = 0;
    this.frame = 0;
    this.score = 0;
    this.droppedCount = 0;
    this.cascadeCombo = 0;
    this.cascadeWindow = 0;
    this.bestCascade = 0;
    this.energy = 35;
    this.rushTimer = 0;
    this.rushRainTimer = 0;
    this.pegDiscs = [];
    this.fallingDiscs = [];
    this.trayDiscs = [];
    this.popups = [];
    this.unlockedIds = {};
    this.events = [];
  };

  WaterfallPhysics.prototype._relaxPairsOnly = function (iterations) {
    for (var iter = 0; iter < iterations; iter++) {
      for (var i = 0; i < this.discs.length; i++) {
        var a = this.discs[i];
        for (var j = i + 1; j < this.discs.length; j++) {
          var b = this.discs[j];
          if (a.isShelf !== b.isShelf) continue;
          if (Math.abs(a.z - b.z) > 4.2) continue;
          var dx = b.x - a.x;
          var dy = b.y - a.y;
          var minDist = a.r + b.r - 0.5;
          if (Math.abs(dx) >= minDist || Math.abs(dy) >= minDist) continue;
          var dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < minDist && dist > 0.001) {
            var overlap = (minDist - dist) * 0.45;
            var nx = dx / dist;
            var ny = dy / dist;
            a.x -= nx * overlap;
            a.y -= ny * overlap;
            b.x += nx * overlap;
            b.y += ny * overlap;
          }
        }
        if (a.x < -BOARD_HALF_W + a.r) a.x = -BOARD_HALF_W + a.r;
        if (a.x > BOARD_HALF_W - a.r) a.x = BOARD_HALF_W - a.r;
        if (a.isShelf) {
          if (a.y < BACK_WALL_Y + a.r) a.y = BACK_WALL_Y + a.r;
          if (a.y > SLIDER_MIN_Y - a.r) a.y = SLIDER_MIN_Y - a.r;
        } else {
          if (a.y < SLIDER_MAX_Y + a.r + 2) a.y = SLIDER_MAX_Y + a.r + 2;
          if (a.y > BOARD_LEN - 12) a.y = BOARD_LEN - 12;
        }
      }
    }
  };

  WaterfallPhysics.prototype.setAimX = function (x) {
    var limit = BOARD_HALF_W - DISC_RADIUS - 14;
    this.chuteX = Math.max(-limit, Math.min(limit, x));
    this.manualAim = true;
    this.aimHoldTimer = 2.4;
  };

  WaterfallPhysics.prototype.requestDrop = function () {
    this.dropBuffer = 8;
  };

  WaterfallPhysics.prototype.activateGuard = function () {
    if (this.guardTimer > 0) return false;
    if (this.energy < 40) return false;
    this.energy -= 40;
    this.guardTimer = 12.0;
    this.events.push({ type: 'guard_on' });
    return true;
  };

  WaterfallPhysics.prototype.triggerShake = function () {
    if (this.shakeCooldown > 0) return false;
    if (this.energy < 25) return false;
    this.energy -= 25;
    this.shakeTimer = 0.42;
    this.shakeCooldown = 1.6;
    for (var i = 0; i < this.discs.length; i++) {
      var c = this.discs[i];
      if (!c.isShelf) {
        c.vy += 120 + this.rng() * 75;
        c.vx += (this.rng() - 0.5) * 42;
        if (c.y > 340) c.vy += 75;
      } else {
        c.vy += 45;
      }
    }
    this.events.push({ type: 'shake' });
    return true;
  };

  WaterfallPhysics.prototype.claimRefill = function () {
    if (this.stockDiscs >= this.maxStock) return 0;
    var add = Math.min(30, this.maxStock - this.stockDiscs);
    this.stockDiscs += add;
    this.events.push({ type: 'refill', amount: add });
    return add;
  };

  WaterfallPhysics.prototype._performDrop = function () {
    if (this.stockDiscs <= 0 || this.discs.length + this.pegDiscs.length >= MAX_ACTIVE_DISCS) return false;
    this.stockDiscs -= 1;
    this.playerDropCount += 1;
    this.dropCooldown = 0.14;

    var roll = this.rng();
    var kind = 'base';
    var meta = null;
    if (roll < 0.09) {
      kind = 'collectible';
      meta = this._pickCollectible();
    } else if (roll < 0.30) {
      kind = 'aqua';
    }

    this.pegDiscs.push({
      x: this.chuteX + (this.rng() - 0.5) * 5,
      y: 6,
      vx: (this.rng() - 0.5) * 35,
      vy: 145,
      r: DISC_RADIUS * 0.9,
      hitR: 10.5,
      age: 0,
      kind: kind,
      meta: meta,
      rot: 0,
      splitDone: false
    });
    this.events.push({ type: 'drop', kind: kind, x: this.chuteX });
    return true;
  };

  WaterfallPhysics.prototype._triggerRushWave = function () {
    this.rushTimer = 5.5;
    this.rushRainTimer = 0.05;
    this.events.push({ type: 'rush' });
  };

  WaterfallPhysics.prototype._stepPegDiscs = function (dt) {
    for (var i = this.pegDiscs.length - 1; i >= 0; i--) {
      var pc = this.pegDiscs[i];
      pc.age = (pc.age || 0) + dt;
      pc.vy += 1120 * dt;
      pc.x += pc.vx * dt;
      pc.y += pc.vy * dt;
      pc.rot += pc.vx * 0.04 * dt;

      var colR = pc.hitR || 10.5;
      if (pc.x < -BOARD_HALF_W + 18) {
        pc.x = -BOARD_HALF_W + 18;
        pc.vx = Math.abs(pc.vx) * 0.6 + 22;
      } else if (pc.x > BOARD_HALF_W - 18) {
        pc.x = BOARD_HALF_W - 18;
        pc.vx = -Math.abs(pc.vx) * 0.6 - 22;
      }

      for (var p = 0; p < this.pegs.length; p++) {
        var peg = this.pegs[p];
        var dx = pc.x - peg.x;
        var dy = pc.y - peg.y;
        var minD = colR + peg.r;
        if (Math.abs(dx) >= minD || Math.abs(dy) >= minD) continue;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < minD) {
          if (dist < 0.5 || Math.abs(dx) < 1.5) {
            dx = (this.rng() < 0.5 ? -1 : 1) * 3.0;
            dy = -Math.abs(dy) || -2.0;
            dist = Math.sqrt(dx * dx + dy * dy);
          }
          var nx = dx / dist;
          var ny = dy / dist;
          pc.x = peg.x + nx * (minD + 0.6);
          pc.y = peg.y + ny * (minD + 0.6);
          var dot = pc.vx * nx + pc.vy * ny;
          if (dot < 0) {
            pc.vx = (pc.vx - 1.45 * dot * nx) + (nx >= 0 ? 18 : -18) + (this.rng() - 0.5) * 20;
            pc.vy = Math.max(70, pc.vy - 1.15 * dot * ny);
            peg.hitFlash = 0.22;
            this.events.push({ type: 'clink', intensity: 0.45 });
          }
        }
      }

      if (pc.age > 1.2) {
        pc.vy = Math.max(pc.vy, 280);
      }

      if (!pc.splitDone && pc.y > 114 && pc.y < 134 && Math.abs(pc.x - this.splitGateX) < 30) {
        pc.splitDone = true;
        this.splitGateFlash = 0.35;
        this.pegDiscs.push({
          x: Math.min(BOARD_HALF_W - 22, pc.x + 16),
          y: pc.y + 4,
          vx: 45,
          vy: Math.max(120, pc.vy),
          r: pc.r,
          hitR: colR,
          age: 0,
          kind: 'aqua',
          meta: null,
          rot: 0,
          splitDone: true
        });
        this.events.push({ type: 'clink', intensity: 0.85 });
      }

      if (pc.y >= PEG_H || pc.age > 1.8) {
        this.pegDiscs.splice(i, 1);
        var shelfLandY = BACK_WALL_Y + DISC_RADIUS + 3 + this.rng() * 14;
        this._spawnDisc(pc.x, shelfLandY, SHELF_Z + 22, pc.kind, {
          vx: pc.vx * 0.22,
          vy: 18,
          vz: -110,
          isShelf: true,
          meta: pc.meta
        });
      }
    }
  };

  WaterfallPhysics.prototype.step = function (dt) {
    if (this.paused) return [];
    this.events.length = 0;
    if (dt > 0.05) dt = 0.05;
    if (dt <= 0) return this.events;

    this.time += dt;
    this.frame += 1;

    if (this.stockDiscs < this.maxStock) {
      this.regenTimer += dt;
      if (this.regenTimer >= 4.0) {
        this.regenTimer -= 4.0;
        this.stockDiscs += 1;
      }
    }

    if (this.guardTimer > 0) this.guardTimer = Math.max(0, this.guardTimer - dt);
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.shakeCooldown > 0) this.shakeCooldown = Math.max(0, this.shakeCooldown - dt);
    if (this.dropCooldown > 0) this.dropCooldown = Math.max(0, this.dropCooldown - dt);
    if (this.splitGateFlash > 0) this.splitGateFlash = Math.max(0, this.splitGateFlash - dt);

    for (var p = 0; p < this.pegs.length; p++) {
      if (this.pegs[p].hitFlash > 0) this.pegs[p].hitFlash = Math.max(0, this.pegs[p].hitFlash - dt);
    }

    if (this.cascadeWindow > 0) {
      this.cascadeWindow -= dt;
      if (this.cascadeWindow <= 0) this.cascadeCombo = 0;
    }

    if (this.aimHoldTimer > 0) {
      this.aimHoldTimer -= dt;
      if (this.aimHoldTimer <= 0) this.manualAim = false;
    }
    if (!this.manualAim) {
      var limit = BOARD_HALF_W - 28;
      this.chuteX += this.chuteDir * 116 * dt;
      if (this.chuteX > limit) {
        this.chuteX = limit;
        this.chuteDir = -1;
      } else if (this.chuteX < -limit) {
        this.chuteX = -limit;
        this.chuteDir = 1;
      }
    }

    this.splitGateX += this.splitGateDir * 76 * dt;
    if (this.splitGateX > 88) {
      this.splitGateX = 88;
      this.splitGateDir = -1;
    } else if (this.splitGateX < -88) {
      this.splitGateX = -88;
      this.splitGateDir = 1;
    }

    if (this.dropBuffer > 0) {
      this.dropBuffer -= 1;
      if (this.dropCooldown <= 0 && this._performDrop()) {
        this.dropBuffer = 0;
      }
    }

    if (!this._warming && this.rushTimer > 0) {
      this.rushTimer = Math.max(0, this.rushTimer - dt);
      this.rushRainTimer -= dt;
      if (this.rushRainTimer <= 0 && this.discs.length + this.pegDiscs.length < MAX_ACTIVE_DISCS) {
        this.rushRainTimer = 0.24;
        var fx = (this.rng() * 2 - 1) * (BOARD_HALF_W - 28);
        var fk = this.rng() < 0.22 ? 'collectible' : 'aqua';
        this.pegDiscs.push({
          x: fx,
          y: 12,
          vx: (this.rng() - 0.5) * 40,
          vy: 155,
          r: DISC_RADIUS * 0.9,
          hitR: 10.5,
          age: 0,
          kind: fk,
          meta: fk === 'collectible' ? this._pickCollectible() : null,
          rot: 0,
          splitDone: true
        });
      }
    }

    this._stepPegDiscs(dt);

    this.prevSliderY = this.sliderY;
    this.sliderPhase += dt * 2.25;
    var wave = (1 - Math.cos(this.sliderPhase)) * 0.5;
    this.sliderY = SLIDER_MIN_Y + wave * (SLIDER_MAX_Y - SLIDER_MIN_Y);
    var sliderDelta = this.sliderY - this.prevSliderY;
    var sliderVel = sliderDelta / dt;

    var i, j, c, other;
    for (i = 0; i < this.discs.length; i++) {
      c = this.discs[i];
      c.prevX = c.x;
      c.prevY = c.y;
    }

    for (i = 0; i < this.discs.length; i++) {
      c = this.discs[i];

      if (c.isShelf) {
        c.y += sliderDelta;
        if (c.y < BACK_WALL_Y + c.r) {
          c.y = BACK_WALL_Y + c.r;
        }
        if (c.z > SHELF_Z || c.vz !== 0) {
          c.vz -= 640 * dt;
          c.z += c.vz * dt;
          if (c.z <= SHELF_Z) {
            c.z = SHELF_Z;
            if (Math.abs(c.vz) > 50) {
              c.vz = -c.vz * 0.24;
              if (!this._warming && this.playerDropCount > 0) {
                this.events.push({ type: 'clink', intensity: 0.4 });
              }
            } else {
              c.vz = 0;
            }
          }
        }
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.vx *= Math.pow(0.04, dt);
        c.vy *= Math.pow(0.04, dt);
        continue;
      }

      var floorZ = 0;
      if (c.z >= 3.5) {
        var supportZ = 0;
        for (j = 0; j < this.discs.length; j++) {
          if (i === j) continue;
          other = this.discs[j];
          if (other.isShelf || other.z >= c.z - 2.0) continue;
          var sdx = c.x - other.x;
          var sdy = c.y - other.y;
          var maxReach = c.r + other.r * 0.72;
          if (sdx * sdx + sdy * sdy <= maxReach * maxReach) {
            var topZ = other.z + 5.8;
            if (topZ > supportZ) supportZ = topZ;
          }
        }
        floorZ = Math.min(12.2, supportZ);
      }

      if (c.z > floorZ || c.vz !== 0) {
        c.vz -= 680 * dt;
        c.z += c.vz * dt;
        if (c.z <= floorZ) {
          c.z = floorZ;
          if (Math.abs(c.vz) > 55) {
            c.vz = -c.vz * 0.22;
            if (!this._warming && this.playerDropCount > 0) {
              this.events.push({ type: 'clink', intensity: 0.42 });
            }
          } else {
            c.vz = 0;
          }
        }
      }

      if (c.y - c.r < this.sliderY) {
        var pushTarget = this.sliderY + c.r + 0.8;
        if (c.y < pushTarget) {
          c.y = pushTarget;
          if (sliderVel > 0) {
            c.vy = Math.max(c.vy, sliderVel * 1.15);
          }
        }
      }

      if (c.y > BOARD_LEN - 16) {
        c.vy += 260 * dt;
      }

      c.x += c.vx * dt;
      c.y += c.vy * dt;

      var damping = Math.pow(0.05, dt);
      c.vx *= damping;
      c.vy *= damping;
      if (Math.abs(c.vx) < 0.6) c.vx = 0;
      if (Math.abs(c.vy) < 0.6) c.vy = 0;
    }

    this.discs.sort(function (u, v) { return u.y - v.y; });

    var iter, a, b, dx, dy, dist, minDist, overlap, nx, ny, ratioA, ratioB;
    for (iter = 0; iter < 10; iter++) {
      for (i = 0; i < this.discs.length; i++) {
        a = this.discs[i];
        if (a.isShelf) {
          if (a.y < BACK_WALL_Y + a.r) a.y = BACK_WALL_Y + a.r;
        } else {
          if (a.y < this.sliderY + a.r) a.y = this.sliderY + a.r;
        }

        for (j = i + 1; j < this.discs.length; j++) {
          b = this.discs[j];
          if (a.isShelf !== b.isShelf) continue;
          if (b.y - a.y >= a.r + b.r) break;
          if (Math.abs(a.z - b.z) > 4.2) continue;
          dx = b.x - a.x;
          dy = b.y - a.y;
          minDist = a.r + b.r - 0.3;
          if (Math.abs(dx) >= minDist) continue;
          dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < minDist) {
            if (dist < 0.001) {
              nx = (this.rng() - 0.5) || 0.3;
              ny = 1;
              dist = Math.sqrt(nx * nx + ny * ny);
              nx /= dist;
              ny /= dist;
            } else {
              nx = dx / dist;
              ny = dy / dist;
            }
            overlap = minDist - dist;
            var aPinned = a.isShelf
              ? (a.y <= BACK_WALL_Y + a.r + 3)
              : (a.y <= this.sliderY + a.r + 4);
            if (aPinned) {
              ratioA = 0.05;
              ratioB = 0.95;
            } else if (ny > 0.15) {
              ratioA = 0.2;
              ratioB = 0.8;
            } else {
              ratioA = 0.5;
              ratioB = 0.5;
            }

            a.x -= nx * overlap * ratioA;
            a.y -= ny * overlap * ratioA;
            b.x += nx * overlap * ratioB;
            b.y += ny * overlap * ratioB;

            if (iter === 0 && ny > 0.2) {
              b.vy = Math.max(b.vy, a.vy * 0.65 + overlap * 2.8);
            }
          }
        }

        var hasSideWall = a.isShelf || a.y < SIDE_OUT_Y || this.guardTimer > 0;
        if (hasSideWall) {
          if (a.x < -BOARD_HALF_W + a.r) {
            a.x = -BOARD_HALF_W + a.r;
            a.vx = Math.abs(a.vx) * 0.25;
          } else if (a.x > BOARD_HALF_W - a.r) {
            a.x = BOARD_HALF_W - a.r;
            a.vx = -Math.abs(a.vx) * 0.25;
          }
        }
      }
    }

    for (i = 0; i < this.discs.length; i++) {
      c = this.discs[i];
      if (c.isShelf && c.y > this.sliderY - 2) {
        c.isShelf = false;
        c.y = this.sliderY + c.r + 1;
        c.vy = Math.max(55, sliderVel * 0.75 + 45);
        c.vz = -110;
      }
    }

    for (i = 0; i < this.discs.length; i++) {
      c = this.discs[i];
      if (!c.isShelf && c.z >= 3.5) {
        var bestDx = 0;
        var bestDy = 0;
        var bestDistSq = 99999;
        for (j = 0; j < this.discs.length; j++) {
          other = this.discs[j];
          if (other.isShelf || other.z >= c.z - 2.0) continue;
          var fdx = c.x - other.x;
          var fdy = c.y - other.y;
          var d2 = fdx * fdx + fdy * fdy;
          var reach = c.r + other.r * 0.7;
          if (d2 <= reach * reach && d2 < bestDistSq) {
            bestDistSq = d2;
            bestDx = other.x - other.prevX;
            bestDy = other.y - other.prevY;
          }
        }
        if (bestDistSq < 99999 && (Math.abs(bestDx) > 0.001 || Math.abs(bestDy) > 0.001)) {
          c.x += bestDx * 0.92;
          c.y += bestDy * 0.96;
        }
      }
    }

    for (i = this.discs.length - 1; i >= 0; i--) {
      c = this.discs[i];
      if (c.isShelf) continue;
      var fellFront = c.y > BOARD_LEN - 9;
      var fellSide = !fellFront && c.y >= SIDE_OUT_Y && this.guardTimer <= 0 && Math.abs(c.x) > BOARD_HALF_W + c.r * 0.45;

      if (fellFront || fellSide) {
        this.discs.splice(i, 1);
        this.fallingDiscs.push({
          kind: c.kind,
          meta: c.meta,
          x: c.x,
          y: c.y,
          z: c.z,
          vx: c.vx * 0.35 + (fellSide ? (c.x > 0 ? 45 : -45) : 0),
          vy: Math.max(58, c.vy * 0.6),
          vz: -65,
          r: c.r,
          rot: 0,
          rotSpeed: (this.rng() - 0.5) * 10,
          life: 0.6,
          scored: fellFront
        });

        if (fellFront) {
          this.score += c.value;
          this.droppedCount += 1;
          this.energy = Math.min(100, this.energy + (c.kind === 'base' ? 5 : 10));

          this.cascadeCombo += 1;
          this.cascadeWindow = 2.6;
          if (this.cascadeCombo > this.bestCascade) {
            this.bestCascade = this.cascadeCombo;
          }
          if (!this._warming && this.cascadeCombo === 7 && this.rushTimer <= 0) {
            this._triggerRushWave();
          }

          if (this.trayDiscs.length >= 22) this.trayDiscs.shift();
          this.trayDiscs.push({
            x: Math.max(-110, Math.min(110, c.x * 0.72)),
            yOff: (this.rng() - 0.5) * 10,
            kind: c.kind,
            meta: c.meta,
            variant: c.variant
          });

          if (c.kind === 'collectible' && c.meta) {
            var isNew = !this.unlockedIds[c.meta.id];
            this.unlockedIds[c.meta.id] = true;
            this.events.push({ type: 'collectible', meta: c.meta, isNew: isNew });
            this.popups.push({
              x: c.x,
              y: BOARD_LEN - 6,
              text: c.meta.name + ' +' + c.value,
              color: '#bae6fd',
              life: 1.15,
              maxLife: 1.15
            });
          } else {
            this.events.push({ type: 'score', value: c.value, combo: this.cascadeCombo });
            if (this.popups.length < 6) {
              this.popups.push({
                x: c.x,
                y: BOARD_LEN - 6,
                text: '+' + c.value,
                color: c.value > 1 ? '#7dd3fc' : '#ffffff',
                life: 0.75,
                maxLife: 0.75
              });
            }
          }
        } else {
          this.events.push({ type: 'side_loss' });
        }
      }
    }

    for (i = this.fallingDiscs.length - 1; i >= 0; i--) {
      var fc = this.fallingDiscs[i];
      fc.life -= dt;
      fc.vz -= 680 * dt;
      fc.x += fc.vx * dt;
      fc.y += fc.vy * dt;
      fc.z += fc.vz * dt;
      fc.rot += fc.rotSpeed * dt;
      if (fc.life <= 0) this.fallingDiscs.splice(i, 1);
    }

    for (i = this.popups.length - 1; i >= 0; i--) {
      var pop = this.popups[i];
      pop.life -= dt;
      pop.y -= 34 * dt;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }

    return this.events;
  };

  WaterfallPhysics.BOARD_HALF_W = BOARD_HALF_W;
  WaterfallPhysics.BOARD_LEN = BOARD_LEN;
  WaterfallPhysics.BACK_WALL_Y = BACK_WALL_Y;
  WaterfallPhysics.SLIDER_MIN_Y = SLIDER_MIN_Y;
  WaterfallPhysics.SLIDER_MAX_Y = SLIDER_MAX_Y;
  WaterfallPhysics.SIDE_OUT_Y = SIDE_OUT_Y;
  WaterfallPhysics.PEG_H = PEG_H;
  WaterfallPhysics.SHELF_Z = SHELF_Z;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WaterfallPhysics;
  } else {
    root.WaterfallDeskPhysics = WaterfallPhysics;
  }
})(typeof window !== 'undefined' ? window : global);
