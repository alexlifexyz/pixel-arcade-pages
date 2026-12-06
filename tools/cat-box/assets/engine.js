(function (root) {
  'use strict';

  var App = (root.CatBoxApp = root.CatBoxApp || {});

  var nextUid = 1;

  function SoftCat(lv, x, y) {
    var spec = App.Data.CATS[lv] || App.Data.CATS[0];
    this.uid = nextUid++;
    this.lv = lv;
    this.r = spec.r;
    this.mass = spec.r * spec.r;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.angle = 0;
    this.angVel = 0;

    // Q 弹软体形变弹簧（碰撞与挤压时实时变形回弹）
    this.sx = 1;
    this.sy = 1;
    this.vsx = 0;
    this.vsy = 0;
    this.squishAngle = 0;
    this.pressure = 0;

    // 表情状态
    this.expr = 'idle';
    this.exprTimer = 0;
    this.blinkTimer = 1.6 + Math.random() * 3.0;
    this.blinking = 0;
    this.age = 0;
    this.overLineTime = 0;
    this.merged = false;
  }

  SoftCat.prototype.triggerSquish = function (amount, angle) {
    var a = Math.min(0.36, Math.max(0.06, amount));
    this.vsx += a * 18;
    this.vsy -= a * 18;
    if (typeof angle === 'number') this.squishAngle = angle;
    if (a > 0.14 && this.exprTimer <= 0) {
      this.expr = 'squished';
      this.exprTimer = 0.45;
    }
  };

  function CatPhysics(box) {
    this.box = box; // { left, right, top, bottom, dangerY }
    this.cats = [];
    this.onMerge = null;
    this.onSquishSound = null;
    this.lastSoundAt = 0;
  }

  CatPhysics.prototype.setBox = function (box) {
    this.box = box;
    for (var i = 0; i < this.cats.length; i++) {
      var c = this.cats[i];
      if (c.x - c.r < box.left) c.x = box.left + c.r;
      if (c.x + c.r > box.right) c.x = box.right - c.r;
      if (c.y + c.r > box.bottom) c.y = box.bottom - c.r;
    }
  };

  CatPhysics.prototype.spawn = function (lv, x, y) {
    var c = new SoftCat(lv, x, y);
    c.triggerSquish(0.18, 0);
    this.cats.push(c);
    return c;
  };

  CatPhysics.prototype.shakeAll = function () {
    for (var i = 0; i < this.cats.length; i++) {
      var c = this.cats[i];
      c.vx += (Math.random() - 0.5) * 420;
      c.vy -= 260 + Math.random() * 190;
      c.angVel += (Math.random() - 0.5) * 5;
      c.triggerSquish(0.26, Math.random() * Math.PI);
      c.expr = 'happy';
      c.exprTimer = 1.0;
    }
  };

  CatPhysics.prototype.step = function (dt) {
    var subSteps = 4;
    var sdt = Math.min(dt, 0.033) / subSteps;
    var gravity = 1180;
    var box = this.box;
    var merges = [];

    for (var i = 0; i < this.cats.length; i++) {
      var c = this.cats[i];
      c.age += dt;
      c.pressure = 0;
      if (c.exprTimer > 0) {
        c.exprTimer -= dt;
        if (c.exprTimer <= 0) c.expr = 'idle';
      }
      c.blinkTimer -= dt;
      if (c.blinkTimer <= 0) {
        c.blinking = 0.14;
        c.blinkTimer = 2.0 + Math.random() * 3.2;
      }
      if (c.blinking > 0) c.blinking -= dt;

      // 软体弹性形变弹簧回弹
      var kSpring = 190;
      var damp = 9.5;
      var ax = (1 - c.sx) * kSpring - c.vsx * damp;
      var ay = (1 - c.sy) * kSpring - c.vsy * damp;
      c.vsx += ax * dt;
      c.vsy += ay * dt;
      c.sx = Math.max(0.72, Math.min(1.32, c.sx + c.vsx * dt));
      c.sy = Math.max(0.72, Math.min(1.32, c.sy + c.vsy * dt));
    }

    for (var s = 0; s < subSteps; s++) {
      // 1. 重力积分
      for (var i2 = 0; i2 < this.cats.length; i2++) {
        var c2 = this.cats[i2];
        if (c2.merged) continue;
        c2.vy += gravity * sdt;
        c2.vx *= 0.996;
        c2.vy *= 0.997;
        c2.x += c2.vx * sdt;
        c2.y += c2.vy * sdt;
        c2.angle += c2.angVel * sdt;
        c2.angVel *= 0.97;
        // 柔和回正角度让小猫脸尽量朝上可爱
        c2.angVel += (-c2.angle * 1.4) * sdt;

        // 箱壁碰撞
        if (c2.x - c2.r < box.left) {
          c2.x = box.left + c2.r;
          if (Math.abs(c2.vx) > 90) c2.triggerSquish(Math.abs(c2.vx) / 1400, Math.PI * 0.5);
          c2.vx = Math.abs(c2.vx) * 0.28;
        } else if (c2.x + c2.r > box.right) {
          c2.x = box.right - c2.r;
          if (Math.abs(c2.vx) > 90) c2.triggerSquish(Math.abs(c2.vx) / 1400, Math.PI * 0.5);
          c2.vx = -Math.abs(c2.vx) * 0.28;
        }
        if (c2.y + c2.r > box.bottom) {
          c2.y = box.bottom - c2.r;
          if (Math.abs(c2.vy) > 120) {
            c2.triggerSquish(Math.abs(c2.vy) / 1300, 0);
            if (this.onSquishSound && Date.now() - this.lastSoundAt > 95) {
              this.lastSoundAt = Date.now();
              this.onSquishSound(Math.abs(c2.vy) / 600);
            }
          }
          c2.vy = -Math.abs(c2.vy) * 0.22;
          c2.vx *= 0.92;
        }
      }

      // 2. 猫与猫之间软体挤压碰撞 & 同级合成检测
      var len = this.cats.length;
      for (var a = 0; a < len; a++) {
        var ca = this.cats[a];
        if (ca.merged) continue;
        for (var b = a + 1; b < len; b++) {
          var cb = this.cats[b];
          if (cb.merged) continue;

          var dx = cb.x - ca.x;
          var dy = cb.y - ca.y;
          var distSq = dx * dx + dy * dy;
          var minDist = ca.r + cb.r;

          if (distSq < minDist * minDist) {
            // 同级且非满级 -> 触发合成！
            if (ca.lv === cb.lv && ca.lv < App.Data.CATS.length - 1) {
              ca.merged = true;
              cb.merged = true;
              merges.push({
                lv: ca.lv + 1,
                x: (ca.x + cb.x) * 0.5,
                y: (ca.y + cb.y) * 0.5
              });
              continue;
            }

            var dist = Math.sqrt(distSq) || 0.001;
            var overlap = minDist - dist;
            var nx = dx / dist;
            var ny = dy / dist;

            // 记录挤压压力（用来驱动猫脸眯眼挤扁表情）
            ca.pressure += overlap;
            cb.pressure += overlap;

            var totalMass = ca.mass + cb.mass;
            var ra = cb.mass / totalMass;
            var rb = ca.mass / totalMass;

            // 略微柔和的位置修正（呈现肉嘟嘟的软体贴合感）
            var corr = overlap * 0.78;
            ca.x -= nx * corr * ra;
            ca.y -= ny * corr * ra;
            cb.x += nx * corr * rb;
            cb.y += ny * corr * rb;

            var rvx = cb.vx - ca.vx;
            var rvy = cb.vy - ca.vy;
            var vn = rvx * nx + rvy * ny;
            if (vn < 0) {
              var restitution = 0.22;
              var imp = -(1 + restitution) * vn / (1 / ca.mass + 1 / cb.mass);
              ca.vx -= (imp / ca.mass) * nx;
              ca.vy -= (imp / ca.mass) * ny;
              cb.vx += (imp / cb.mass) * nx;
              cb.vy += (imp / cb.mass) * ny;

              // 切向微摩擦带出可爱滚动
              var tx = -ny, ty = nx;
              var vt = rvx * tx + rvy * ty;
              ca.angVel += vt * 0.0012;
              cb.angVel -= vt * 0.0012;

              if (-vn > 110) {
                var ang = Math.atan2(ny, nx);
                ca.triggerSquish(-vn / 1450, ang);
                cb.triggerSquish(-vn / 1450, ang);
                if (this.onSquishSound && Date.now() - this.lastSoundAt > 95) {
                  this.lastSoundAt = Date.now();
                  this.onSquishSound(-vn / 550);
                }
              }
            }
          }
        }
      }
    }

    // 清理已合成猫咪并生成新猫咪（带软体气浪弹跳）
    if (merges.length > 0) {
      var alive = [];
      for (var k = 0; k < this.cats.length; k++) {
        if (!this.cats[k].merged) alive.push(this.cats[k]);
      }
      this.cats = alive;

      for (var m = 0; m < merges.length; m++) {
        var mg = merges[m];
        var spec = App.Data.CATS[mg.lv];
        var mx = Math.max(box.left + spec.r, Math.min(box.right - spec.r, mg.x));
        var my = Math.min(box.bottom - spec.r, mg.y);
        var nc = new SoftCat(mg.lv, mx, my);
        nc.expr = 'happy';
        nc.exprTimer = 1.1;
        nc.triggerSquish(0.32, 0);
        this.cats.push(nc);

        // 气浪推开周围猫咪，产生超爽连锁抖动
        for (var p = 0; p < this.cats.length; p++) {
          var other = this.cats[p];
          if (other === nc) continue;
          var pdx = other.x - nc.x;
          var pdy = other.y - nc.y;
          var pd = Math.sqrt(pdx * pdx + pdy * pdy) || 1;
          if (pd < nc.r + other.r + 75) {
            var push = (1 - pd / (nc.r + other.r + 75)) * 220;
            other.vx += (pdx / pd) * push;
            other.vy += (pdy / pd) * push - 55;
            other.triggerSquish(0.16, Math.atan2(pdy, pdx));
          }
        }

        if (typeof this.onMerge === 'function') {
          this.onMerge(nc);
        }
      }
    }

    // 警戒线溢出判定（仅对落稳超过 0.9s 的猫计时）
    var maxOver = 0;
    for (var z = 0; z < this.cats.length; z++) {
      var cz = this.cats[z];
      if (cz.age > 0.9 && cz.y - cz.r < box.dangerY) {
        cz.overLineTime += dt;
        if (cz.overLineTime > 0.4) {
          cz.expr = 'sweat';
          cz.exprTimer = 0.25;
        }
        if (cz.overLineTime > maxOver) maxOver = cz.overLineTime;
      } else {
        cz.overLineTime = Math.max(0, cz.overLineTime - dt * 2.5);
      }
    }
    return maxOver;
  };

  App.Physics = {
    SoftCat: SoftCat,
    CatPhysics: CatPhysics
  };
})(window);
