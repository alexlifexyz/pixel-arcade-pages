(function (root) {
  'use strict';

  var App = (root.MochiApp = root.MochiApp || {});

  var RING_COUNT = 18;

  function MochiBody(opts) {
    opts = opts || {};
    this.id = opts.id || ('m_' + Math.random().toString(36).slice(2, 8));
    this.radius = opts.radius || 76;
    this.cx = opts.x || 180;
    this.cy = opts.y || 260;
    this.vx = 0;
    this.vy = 0;
    this.nodes = [];
    for (var i = 0; i < RING_COUNT; i++) {
      var ang = (i / RING_COUNT) * Math.PI * 2;
      this.nodes.push({
        x: this.cx + Math.cos(ang) * this.radius,
        y: this.cy + Math.sin(ang) * this.radius,
        vx: 0,
        vy: 0,
        ang: ang
      });
    }

    this.varietyId = opts.varietyId || 'plain';
    this.eaten = opts.eaten ? opts.eaten.slice() : [];
    this.bounce = opts.bounce || 0;
    this.stretch = opts.stretch || 0;
    this.mood = opts.mood != null ? opts.mood : 35;
    this.flingCount = 0;
    this.rapidPoke = 0;
    this.rapidPokeTimer = 0;

    // 表情状态
    this.expr = 'idle';
    this.exprTimer = 0;
    this.blinkTimer = 2 + Math.random() * 2.5;
    this.blinking = 0;
    this.chewTimer = 0;
    this.spicyTimer = 0;
    this.frostTimer = 0;
    this.lookX = 0;
    this.lookY = 0;
    this.breathPhase = Math.random() * Math.PI * 2;
    this.spinAngle = 0;

    // 物理特性
    this.phys = {
      bounce: 1.0,
      stretch: 1.0,
      friction: 0.985,
      alpha: 0.96
    };
  }

  MochiBody.prototype.setExpr = function (name, duration) {
    this.expr = name;
    this.exprTimer = duration || 1.2;
  };

  MochiBody.prototype.applyIngredientPhys = function (ing) {
    if (!ing || !ing.phys) return;
    this.phys.bounce = (this.phys.bounce + ing.phys.bounce) * 0.52;
    this.phys.stretch = (this.phys.stretch + ing.phys.stretch) * 0.52;
    this.phys.friction = ing.phys.friction;
    this.phys.alpha = ing.phys.alpha;
  };

  MochiBody.prototype.resetAt = function (x, y, radius) {
    if (radius) this.radius = radius;
    this.cx = x;
    this.cy = y;
    this.vx = 0;
    this.vy = 0;
    for (var i = 0; i < this.nodes.length; i++) {
      var n = this.nodes[i];
      n.x = x + Math.cos(n.ang) * this.radius;
      n.y = y + Math.sin(n.ang) * this.radius;
      n.vx = 0;
      n.vy = 0;
    }
    this.eaten = [];
    this.varietyId = 'plain';
    this.bounce = 0;
    this.stretch = 0;
    this.mood = 35;
    this.flingCount = 0;
    this.rapidPoke = 0;
    this.expr = 'idle';
    this.exprTimer = 0;
    this.chewTimer = 0;
    this.spicyTimer = 0;
    this.frostTimer = 0;
    this.phys = { bounce: 1.0, stretch: 1.0, friction: 0.985, alpha: 0.96 };
  };

  MochiBody.prototype.containsPoint = function (px, py, pad) {
    var dx = px - this.cx;
    var dy = py - this.cy;
    var r = this.radius * 1.18 + (pad || 0);
    return dx * dx + dy * dy <= r * r;
  };

  MochiBody.prototype.pokeAt = function (px, py, power) {
    var p = power || 1;
    for (var i = 0; i < this.nodes.length; i++) {
      var n = this.nodes[i];
      var dx = n.x - px;
      var dy = n.y - py;
      var d = Math.sqrt(dx * dx + dy * dy) + 1;
      if (d < this.radius * 1.4) {
        var falloff = 1 - d / (this.radius * 1.4);
        // 向质心方向压进去一点再向外弹
        var toCx = this.cx - n.x;
        var toCy = this.cy - n.y;
        var cd = Math.sqrt(toCx * toCx + toCy * toCy) + 1;
        n.vx += (toCx / cd) * 14 * falloff * p;
        n.vy += (toCy / cd) * 14 * falloff * p;
      }
    }
    this.vy -= 2.2 * p;
  };

  MochiBody.prototype.impulse = function (ix, iy) {
    for (var i = 0; i < this.nodes.length; i++) {
      this.nodes[i].vx += ix;
      this.nodes[i].vy += iy;
    }
    this.vx += ix;
    this.vy += iy;
  };

  MochiBody.prototype.getStretchRatio = function () {
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (var i = 0; i < this.nodes.length; i++) {
      var n = this.nodes[i];
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    }
    var w = maxX - minX;
    var h = maxY - minY;
    var base = this.radius * 2;
    return Math.max(w / base, h / base);
  };

  MochiBody.prototype.step = function (dt, bounds, dragState, onWallHit) {
    var subSteps = 3;
    var sdt = Math.min(dt, 0.033) / subSteps;
    var nCount = this.nodes.length;
    var R = this.radius;

    this.breathPhase += dt * 3.1;
    var breath = 1 + Math.sin(this.breathPhase) * 0.025;

    // 更新表情计时器
    if (this.exprTimer > 0) {
      this.exprTimer -= dt;
      if (this.exprTimer <= 0) {
        this.expr = this.frostTimer > 0 ? 'frozen' : 'idle';
      }
    }
    if (this.chewTimer > 0) this.chewTimer -= dt;
    if (this.spicyTimer > 0) {
      this.spicyTimer -= dt;
      // 吃辣椒随机蹦跶
      if (Math.random() < dt * 2.6 && this.cy > bounds.bottom - R * 1.45) {
        this.impulse((Math.random() - 0.5) * 9, -(11 + Math.random() * 5));
        this.setExpr('angry', 0.8);
      }
    }
    if (this.frostTimer > 0) this.frostTimer -= dt;
    if (this.rapidPokeTimer > 0) {
      this.rapidPokeTimer -= dt;
      if (this.rapidPokeTimer <= 0) this.rapidPoke = 0;
    }

    // 眨眼
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinking = 0.14;
      this.blinkTimer = 2.2 + Math.random() * 2.8;
    }
    if (this.blinking > 0) this.blinking -= dt;

    var stiffness = 0.17 / Math.max(0.75, Math.min(1.4, this.phys.stretch));
    var ringStiff = 0.34;
    var damping = 0.92;
    var gravity = 820;

    var maxHit = 0;

    for (var s = 0; s < subSteps; s++) {
      // 1. 计算实时质心
      var cx = 0, cy = 0;
      for (var i = 0; i < nCount; i++) {
        cx += this.nodes[i].x;
        cy += this.nodes[i].y;
      }
      cx /= nCount;
      cy /= nCount;
      this.cx = cx;
      this.cy = cy;

      // 2. 计算当前多边形面积用于气压守恒（按压一侧另一侧鼓出）
      var area = 0;
      for (var a = 0; a < nCount; a++) {
        var na = this.nodes[a];
        var nb = this.nodes[(a + 1) % nCount];
        area += na.x * nb.y - nb.x * na.y;
      }
      area = Math.abs(area) * 0.5;
      var targetArea = Math.PI * R * R * breath * breath;
      var pressure = Math.max(-0.5, Math.min(0.9, (targetArea - area) / targetArea)) * 18;

      // 3. 形状记忆 + 气压 + 重力
      for (var k = 0; k < nCount; k++) {
        var nk = this.nodes[k];
        var tx = cx + Math.cos(nk.ang) * R * breath;
        var ty = cy + Math.sin(nk.ang) * R * breath;

        // 形状记忆弹簧
        nk.vx += (tx - nk.x) * stiffness;
        nk.vy += (ty - nk.y) * stiffness;

        // 气压径向推力
        var rx = nk.x - cx;
        var ry = nk.y - cy;
        var rd = Math.sqrt(rx * rx + ry * ry) + 0.001;
        nk.vx += (rx / rd) * pressure * 0.22;
        nk.vy += (ry / rd) * pressure * 0.22;

        // 重力
        nk.vy += gravity * sdt * 0.06;
      }

      // 4. 邻接边约束（保持轮廓顺滑不断裂）
      var restEdge = 2 * R * Math.sin(Math.PI / nCount) * breath;
      for (var e = 0; e < nCount; e++) {
        var n1 = this.nodes[e];
        var n2 = this.nodes[(e + 1) % nCount];
        var ex = n2.x - n1.x;
        var ey = n2.y - n1.y;
        var ed = Math.sqrt(ex * ex + ey * ey) + 0.001;
        var diff = (ed - restEdge) / ed;
        var fx = ex * diff * ringStiff;
        var fy = ey * diff * ringStiff;
        n1.vx += fx;
        n1.vy += fy;
        n2.vx -= fx;
        n2.vy -= fy;
      }

      // 5. 手指拖拽拉扯（对侧自动施加盘面粘性锚定，单指即可轻松拉出超长拉丝！）
      if (dragState && dragState.body === this && dragState.active) {
        var gi = dragState.nodeIndex;
        var pullDist = Math.hypot(dragState.x - dragState.startX, dragState.y - dragState.startY);
        var isStretching = pullDist > 16;
        for (var dIdx = -2; dIdx <= 2; dIdx++) {
          var idx = (gi + dIdx + nCount) % nCount;
          var w = dIdx === 0 ? 0.56 : (Math.abs(dIdx) === 1 ? 0.32 : 0.14);
          var nd = this.nodes[idx];
          var offX = Math.cos(nd.ang) * (dIdx === 0 ? 0 : 12);
          var offY = Math.sin(nd.ang) * (dIdx === 0 ? 0 : 12);
          nd.vx += (dragState.x + offX - nd.x) * w;
          nd.vy += (dragState.y + offY - nd.y) * w;
          nd.vx *= 0.7;
          nd.vy *= 0.7;
        }
        // 对侧质点粘滞锚定，拉出 Q 弹拉丝形变
        if (isStretching) {
          var oppCenter = (gi + Math.floor(nCount / 2)) % nCount;
          for (var oIdx = -2; oIdx <= 2; oIdx++) {
            var oid = (oppCenter + oIdx + nCount) % nCount;
            var onode = this.nodes[oid];
            onode.vx *= 0.42;
            onode.vy *= 0.42;
          }
        }
      }

      // 6. 积分与边界碰撞
      for (var m = 0; m < nCount; m++) {
        var nm = this.nodes[m];
        nm.vx *= damping;
        nm.vy *= damping;
        // 限速防数值爆炸
        var spd = Math.sqrt(nm.vx * nm.vx + nm.vy * nm.vy);
        if (spd > 38) {
          nm.vx = (nm.vx / spd) * 38;
          nm.vy = (nm.vy / spd) * 38;
        }
        nm.x += nm.vx;
        nm.y += nm.vy;

        var restitution = 0.52 * this.phys.bounce;
        if (nm.y > bounds.bottom) {
          var hitB = Math.abs(nm.vy);
          if (hitB > maxHit) maxHit = hitB;
          nm.y = bounds.bottom;
          nm.vy = -hitB * restitution;
          nm.vx *= this.phys.friction;
        } else if (nm.y < bounds.top) {
          var hitT = Math.abs(nm.vy);
          if (hitT > maxHit) maxHit = hitT;
          nm.y = bounds.top;
          nm.vy = hitT * restitution;
          nm.vx *= 0.92;
        }
        if (nm.x < bounds.left) {
          var hitL = Math.abs(nm.vx);
          if (hitL > maxHit) maxHit = hitL;
          nm.x = bounds.left;
          nm.vx = hitL * restitution;
        } else if (nm.x > bounds.right) {
          var hitR = Math.abs(nm.vx);
          if (hitR > maxHit) maxHit = hitR;
          nm.x = bounds.right;
          nm.vx = -hitR * restitution;
        }
      }
    }

    // 汇总质心速度
    var avx = 0, avy = 0, acx = 0, acy = 0;
    for (var z = 0; z < nCount; z++) {
      acx += this.nodes[z].x;
      acy += this.nodes[z].y;
      avx += this.nodes[z].vx;
      avy += this.nodes[z].vy;
    }
    this.cx = acx / nCount;
    this.cy = acy / nCount;
    this.vx = avx / nCount;
    this.vy = avy / nCount;

    if (maxHit > 4.2 && typeof onWallHit === 'function') {
      onWallHit(this, maxHit);
    }
  };

  function resolvePairCollisions(bodies) {
    for (var i = 0; i < bodies.length; i++) {
      for (var j = i + 1; j < bodies.length; j++) {
        var a = bodies[i];
        var b = bodies[j];
        var dx = b.cx - a.cx;
        var dy = b.cy - a.cy;
        var dist = Math.sqrt(dx * dx + dy * dy) + 0.001;
        var minDist = (a.radius + b.radius) * 0.94;
        if (dist < minDist) {
          var push = (minDist - dist) * 0.08;
          var nx = dx / dist;
          var ny = dy / dist;
          a.impulse(-nx * push, -ny * push);
          b.impulse(nx * push, ny * push);
        }
      }
    }
  }

  App.Physics = {
    MochiBody: MochiBody,
    resolvePairCollisions: resolvePairCollisions
  };
})(window);
