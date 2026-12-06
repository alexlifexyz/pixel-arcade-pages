(function (root) {
  'use strict';

  // 物理毛笔动力学、宣纸纹理缓存、飞白枯笔、涨墨晕染与回放引擎
  var STAGE_W = 640;
  var STAGE_H = 740;

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function createCanvas(w, h) {
    if (typeof document !== 'undefined' && document.createElement) {
      var c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    }
    return null;
  }

  function InkBrushEngine(stageCanvas, opts) {
    this.opts = opts || {};
    this.stageCanvas = stageCanvas || null;
    this.stageCtx = stageCanvas ? stageCanvas.getContext('2d') : null;
    if (this.stageCanvas) {
      this.stageCanvas.width = STAGE_W;
      this.stageCanvas.height = STAGE_H;
    }

    this.paperCanvas = createCanvas(STAGE_W, STAGE_H);
    this.paperCtx = this.paperCanvas ? this.paperCanvas.getContext('2d') : null;
    this.inkCanvas = createCanvas(STAGE_W, STAGE_H);
    this.inkCtx = this.inkCanvas ? this.inkCanvas.getContext('2d') : null;

    this.brushId = 'jianhao';
    this.inkId = 'nongmo';
    this.showGrid = true;

    this.strokes = [];
    this.activeStroke = null;
    this.isDrawing = false;
    this.lastPoint = null;
    this.lastDrawTime = 0;
    this.dwellMs = 0;

    // 活跃墨滴与流光粒子（仅渲染在主舞台，不污染纯墨宝层）
    this.particles = [];
    this.guideLevel = null;
    this.guidePulse = 0;
    this.watermarkText = '';

    // 回放状态
    this.replayState = {
      active: false,
      strokes: [],
      strokeIdx: 0,
      pointIdx: 0,
      speedMult: 1.25,
      timer: 0,
      onPoint: null,
      onDone: null
    };

    if (this.paperCtx) {
      this.rebuildPaper();
    }
  }

  InkBrushEngine.STAGE_W = STAGE_W;
  InkBrushEngine.STAGE_H = STAGE_H;

  InkBrushEngine.prototype.getBrushSpec = function () {
    var list = (root.InkConfig && root.InkConfig.brushes) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === this.brushId) return list[i];
    }
    return { id: 'jianhao', name: '兼毫', minWidth: 5.5, maxWidth: 22, flyThreshold: 1.35, bleedRate: 0.9 };
  };

  InkBrushEngine.prototype.getInkSpec = function () {
    var list = (root.InkConfig && root.InkConfig.inks) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === this.inkId) return list[i];
    }
    return { id: 'nongmo', name: '松烟浓墨', rgb: [22, 20, 18], swatch: '#1A1816' };
  };

  InkBrushEngine.prototype.setBrush = function (id) {
    this.brushId = id || 'jianhao';
  };

  InkBrushEngine.prototype.setInk = function (id) {
    this.inkId = id || 'nongmo';
  };

  InkBrushEngine.prototype.setGrid = function (enabled) {
    this.showGrid = !!enabled;
    if (this.paperCtx) this.rebuildPaper();
  };

  InkBrushEngine.prototype.setGuideLevel = function (level) {
    this.guideLevel = level || null;
  };

  InkBrushEngine.prototype.setWatermark = function (text) {
    this.watermarkText = text || '';
    if (this.paperCtx) this.rebuildPaper();
  };

  // 生成高质感宣纸底纹 + 米字格 + 朱红装裱框
  InkBrushEngine.prototype.rebuildPaper = function () {
    var ctx = this.paperCtx;
    if (!ctx) return;
    var w = STAGE_W;
    var h = STAGE_H;

    var grad = ctx.createRadialGradient(w * 0.5, h * 0.44, 60, w * 0.5, h * 0.5, w * 0.78);
    grad.addColorStop(0, '#FBF5E8');
    grad.addColorStop(0.68, '#F2E7CF');
    grad.addColorStop(1, '#E6D6B7');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 确定性宣纸纤维纹理与微斑
    ctx.save();
    var seed = 1337;
    function rand() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }
    ctx.lineWidth = 1;
    for (var i = 0; i < 420; i++) {
      var x = rand() * w;
      var y = rand() * h;
      var len = 6 + rand() * 22;
      var ang = rand() * Math.PI * 2;
      var alpha = 0.015 + rand() * 0.025;
      ctx.strokeStyle = i % 3 === 0
        ? ('rgba(138, 108, 66, ' + alpha.toFixed(3) + ')')
        : ('rgba(255, 252, 244, ' + (alpha * 1.4).toFixed(3) + ')');
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
    for (var j = 0; j < 180; j++) {
      var sx = rand() * w;
      var sy = rand() * h;
      var sr = 0.6 + rand() * 1.4;
      ctx.fillStyle = 'rgba(130, 98, 58, ' + (0.02 + rand() * 0.035).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 复古朱红装裱框
    ctx.save();
    var pad = 22;
    ctx.strokeStyle = 'rgba(164, 48, 38, 0.34)';
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
    ctx.strokeStyle = 'rgba(164, 48, 38, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(pad + 6, pad + 6, w - pad * 2 - 12, h - pad * 2 - 12);
    ctx.restore();

    // 米字格（居中正方形书写区）
    if (this.showGrid) {
      var gx = 60;
      var gy = 110;
      var gs = w - 120; // 520x520
      ctx.save();
      ctx.strokeStyle = 'rgba(166, 54, 42, 0.18)';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(gx, gy, gs, gs);

      ctx.setLineDash([7, 7]);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(166, 54, 42, 0.14)';
      // 横中线 & 竖中线
      ctx.beginPath();
      ctx.moveTo(gx, gy + gs * 0.5);
      ctx.lineTo(gx + gs, gy + gs * 0.5);
      ctx.moveTo(gx + gs * 0.5, gy);
      ctx.lineTo(gx + gs * 0.5, gy + gs);
      // 对角斜线
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + gs, gy + gs);
      ctx.moveTo(gx + gs, gy);
      ctx.lineTo(gx, gy + gs);
      ctx.stroke();
      ctx.restore();
    }

    // 右上角微印暗记
    if (this.watermarkText) {
      ctx.save();
      ctx.fillStyle = 'rgba(110, 82, 54, 0.38)';
      ctx.font = '600 18px "PingFang SC", "Hiragino Sans GB", serif';
      ctx.textAlign = 'right';
      ctx.fillText(this.watermarkText, w - 40, 56);
      ctx.restore();
    }
  };

  InkBrushEngine.prototype.clear = function () {
    this.strokes = [];
    this.activeStroke = null;
    this.isDrawing = false;
    this.lastPoint = null;
    this.particles = [];
    this.replayState.active = false;
    if (this.inkCtx) {
      this.inkCtx.clearRect(0, 0, STAGE_W, STAGE_H);
    }
  };

  // 逐笔回退：精准撤销最后一笔并无损重绘其余全部笔画
  InkBrushEngine.prototype.undoLastStroke = function () {
    if (this.replayState.active) {
      this.replayState.active = false;
    }
    if (this.isDrawing) {
      this.activeStroke = null;
      this.isDrawing = false;
      this.lastPoint = null;
    }
    if (!this.strokes.length) {
      return null;
    }
    var removed = this.strokes.pop();
    this.redrawAllStrokes();
    return removed;
  };

  InkBrushEngine.prototype.redrawAllStrokes = function () {
    if (!this.inkCtx) return;
    this.inkCtx.clearRect(0, 0, STAGE_W, STAGE_H);
    for (var s = 0; s < this.strokes.length; s++) {
      this._renderStrokeImmediate(this.strokes[s]);
    }
  };

  InkBrushEngine.prototype._renderStrokeImmediate = function (stroke) {
    if (!stroke || !stroke.points || !stroke.points.length) return;
    var pts = stroke.points;
    var brush = this._findBrush(stroke.brushId);
    var ink = this._findInk(stroke.inkId);

    this._stampInkDrop(pts[0].x, pts[0].y, pts[0].width * 0.56, ink.rgb, 0.92);
    for (var i = 1; i < pts.length; i++) {
      this._drawSegment(pts[i - 1], pts[i], brush, ink);
    }
    if (pts.length >= 2) {
      var p1 = pts[pts.length - 2];
      var p2 = pts[pts.length - 1];
      var dx = p2.x - p1.x;
      var dy = p2.y - p1.y;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      if (p2.speed > 0.32 && len > 1) {
        var ux = dx / len;
        var uy = dy / len;
        var tailLen = clamp(p2.speed * 14, 6, 26);
        var steps = 8;
        for (var k = 1; k <= steps; k++) {
          var ratio = k / steps;
          this._stampInkDrop(
            p2.x + ux * tailLen * ratio,
            p2.y + uy * tailLen * ratio,
            p2.width * (1 - ratio * 0.88) * 0.5,
            ink.rgb,
            0.85 * (1 - ratio * 0.72)
          );
        }
      } else {
        this._stampInkDrop(p2.x, p2.y, p2.width * 0.48, ink.rgb, 0.82);
      }
    }
  };

  InkBrushEngine.prototype.hasInk = function () {
    return !!(this.strokes.length > 0 || (this.activeStroke && this.activeStroke.points.length > 0));
  };

  // 将客户端触点/鼠标坐标映射到 640x740 逻辑舞台
  InkBrushEngine.prototype.clientToStage = function (clientX, clientY) {
    if (!this.stageCanvas || typeof this.stageCanvas.getBoundingClientRect !== 'function') {
      return { x: clientX, y: clientY };
    }
    var rect = this.stageCanvas.getBoundingClientRect();
    var w = rect.width || STAGE_W;
    var h = rect.height || STAGE_H;
    return {
      x: clamp(((clientX - rect.left) / w) * STAGE_W, 8, STAGE_W - 8),
      y: clamp(((clientY - rect.top) / h) * STAGE_H, 8, STAGE_H - 8)
    };
  };

  InkBrushEngine.prototype.beginStroke = function (x, y, nowMs) {
    if (this.replayState.active) {
      this.replayState.active = false;
    }
    var t = typeof nowMs === 'number' ? nowMs : Date.now();
    var brush = this.getBrushSpec();
    var ink = this.getInkSpec();

    var initW = brush.maxWidth * 0.78;
    var pt = {
      x: x,
      y: y,
      t: t,
      speed: 0,
      width: initW,
      fly: false
    };

    this.activeStroke = {
      brushId: brush.id,
      inkId: ink.id,
      points: [pt]
    };
    this.isDrawing = true;
    this.lastPoint = pt;
    this.lastDrawTime = t;
    this.dwellMs = 0;

    // 落笔藏锋顿墨
    this._stampInkDrop(x, y, initW * 0.56, ink.rgb, 0.92);
    this._spawnParticles(x, y, 3, ink.rgb);
    return pt;
  };

  InkBrushEngine.prototype.moveStroke = function (x, y, nowMs) {
    if (!this.isDrawing || !this.activeStroke || !this.lastPoint) return null;
    var t = typeof nowMs === 'number' ? nowMs : Date.now();
    var dx = x - this.lastPoint.x;
    var dy = y - this.lastPoint.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 1.2) {
      return null;
    }

    var dt = Math.max(4, t - this.lastPoint.t);
    var rawSpeed = dist / dt; // px / ms
    var smoothSpeed = lerp(this.lastPoint.speed, rawSpeed, 0.42);
    var brush = this.getBrushSpec();
    var ink = this.getInkSpec();

    // 速度映射笔锋粗细，快速运笔拉出细锋与飞白
    var speedNorm = clamp(smoothSpeed / (brush.flyThreshold * 1.45), 0, 1);
    var targetWidth = lerp(brush.maxWidth, brush.minWidth, Math.pow(speedNorm, 0.78));
    var width = lerp(this.lastPoint.width, targetWidth, 0.48);
    var isFly = smoothSpeed >= brush.flyThreshold;

    var pt = {
      x: x,
      y: y,
      t: t,
      speed: smoothSpeed,
      width: width,
      fly: isFly
    };

    this._drawSegment(this.lastPoint, pt, brush, ink);
    this.activeStroke.points.push(pt);
    this.lastPoint = pt;
    this.lastDrawTime = t;
    this.dwellMs = 0;

    if (isFly && dist > 6) {
      this._spawnParticles(x, y, 1, ink.rgb);
    }
    return pt;
  };

  InkBrushEngine.prototype.endStroke = function () {
    if (!this.isDrawing || !this.activeStroke) return null;
    var pts = this.activeStroke.points;
    var ink = this.getInkSpec();

    // 若末段速度较快，沿末段切线方向拉出锐利出锋笔尖
    if (pts.length >= 2) {
      var p1 = pts[pts.length - 2];
      var p2 = pts[pts.length - 1];
      var dx = p2.x - p1.x;
      var dy = p2.y - p1.y;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      if (p2.speed > 0.32 && len > 1) {
        var ux = dx / len;
        var uy = dy / len;
        var tailLen = clamp(p2.speed * 14, 6, 26);
        var steps = 8;
        for (var i = 1; i <= steps; i++) {
          var ratio = i / steps;
          var tx = p2.x + ux * tailLen * ratio;
          var ty = p2.y + uy * tailLen * ratio;
          var tw = p2.width * (1 - ratio * 0.88);
          var ta = 0.85 * (1 - ratio * 0.72);
          this._stampInkDrop(tx, ty, tw * 0.5, ink.rgb, ta);
        }
      } else {
        // 慢收笔回锋微顿
        this._stampInkDrop(p2.x, p2.y, p2.width * 0.48, ink.rgb, 0.82);
      }
    }

    var finished = this.activeStroke;
    if (finished.points.length > 0) {
      this.strokes.push(finished);
    }
    this.activeStroke = null;
    this.isDrawing = false;
    this.lastPoint = null;
    return finished;
  };

  InkBrushEngine.prototype._stampInkDrop = function (x, y, radius, rgb, alpha) {
    var ctx = this.inkCtx;
    if (!ctx) return;
    var r = Math.max(0.8, radius);
    ctx.save();
    var grad = ctx.createRadialGradient(x, y, r * 0.18, x, y, r);
    grad.addColorStop(0, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + alpha.toFixed(3) + ')');
    grad.addColorStop(0.76, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (alpha * 0.86).toFixed(3) + ')');
    grad.addColorStop(1, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  InkBrushEngine.prototype._drawSegment = function (p1, p2, brush, ink) {
    var ctx = this.inkCtx;
    if (!ctx) return;
    var dx = p2.x - p1.x;
    var dy = p2.y - p1.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 0.2) return;

    var steps = Math.max(2, Math.ceil(dist / 1.8));
    var nx = -dy / dist;
    var ny = dx / dist;

    if (p2.fly) {
      // 飞白枯笔：多股离散笔毫纹理
      var strands = 5;
      for (var s = 0; s < strands; s++) {
        var offsetFactor = (s / (strands - 1) - 0.5) * 1.45;
        var phase = ((s * 37 + Math.floor(p1.x + p1.y)) % 10) / 10;
        if (phase > 0.72) continue; // 枯笔留白断裂感
        for (var i = 0; i <= steps; i++) {
          var t = i / steps;
          var cx = lerp(p1.x, p2.x, t);
          var cy = lerp(p1.y, p2.y, t);
          var w = lerp(p1.width, p2.width, t);
          var ox = nx * offsetFactor * w * 0.44;
          var oy = ny * offsetFactor * w * 0.44;
          var bristleR = Math.max(0.8, w * (0.12 + (s % 2) * 0.05));
          var alpha = 0.52 + (1 - Math.abs(offsetFactor)) * 0.34;
          ctx.fillStyle = 'rgba(' + ink.rgb[0] + ',' + ink.rgb[1] + ',' + ink.rgb[2] + ',' + alpha.toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(cx + ox, cy + oy, bristleR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    // 饱满主锋运笔
    for (var j = 0; j <= steps; j++) {
      var u = j / steps;
      var ix = lerp(p1.x, p2.x, u);
      var iy = lerp(p1.y, p2.y, u);
      var iw = lerp(p1.width, p2.width, u);
      var alpha2 = clamp(0.94 - p2.speed * 0.14, 0.65, 0.96);
      this._stampInkDrop(ix, iy, iw * 0.52, ink.rgb, alpha2);
    }
  };

  InkBrushEngine.prototype._spawnParticles = function (x, y, count, rgb) {
    for (var i = 0; i < count; i++) {
      if (this.particles.length > 48) break;
      var ang = Math.random() * Math.PI * 2;
      var spd = 0.4 + Math.random() * 1.4;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 8,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.3,
        r: 1.4 + Math.random() * 2.2,
        life: 1.0,
        rgb: rgb
      });
    }
  };

  // 启动一笔一画回放
  InkBrushEngine.prototype.startReplay = function (onPoint, onDone) {
    if (!this.strokes.length) {
      if (onDone) onDone();
      return false;
    }
    var snapshot = this.strokes.slice();
    if (this.inkCtx) {
      this.inkCtx.clearRect(0, 0, STAGE_W, STAGE_H);
    }
    this.replayState = {
      active: true,
      strokes: snapshot,
      strokeIdx: 0,
      pointIdx: 0,
      speedMult: 1.2,
      timer: 0,
      onPoint: onPoint || null,
      onDone: onDone || null
    };
    return true;
  };

  InkBrushEngine.prototype.update = function (dtMs) {
    this.guidePulse += dtMs * 0.0032;

    // 停顿涨墨：按下超过 110ms 时墨缘柔和渗开
    if (this.isDrawing && this.lastPoint && this.inkCtx) {
      var now = Date.now();
      if (now - this.lastDrawTime > 110) {
        this.dwellMs += dtMs;
        if (this.dwellMs < 1400) {
          var brush = this.getBrushSpec();
          var ink = this.getInkSpec();
          var bleedR = this.lastPoint.width * (0.58 + (this.dwellMs / 1400) * 0.55 * brush.bleedRate);
          this._stampInkDrop(this.lastPoint.x, this.lastPoint.y, bleedR, ink.rgb, 0.045);
        }
      }
    }

    // 更新回放进度
    if (this.replayState.active) {
      this._stepReplay(dtMs);
    }

    // 更新轻微墨韵粒子
    for (var i = this.particles.length - 1; i >= 0; i--) {
      var p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.life -= dtMs * 0.0022;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
      }
    }
  };

  InkBrushEngine.prototype._stepReplay = function (dtMs) {
    var rs = this.replayState;
    if (!rs.active) return;
    rs.timer += dtMs * rs.speedMult;

    while (rs.active && rs.timer >= 14) {
      rs.timer -= 14;
      if (rs.strokeIdx >= rs.strokes.length) {
        rs.active = false;
        if (rs.onDone) rs.onDone();
        return;
      }
      var st = rs.strokes[rs.strokeIdx];
      var pts = st.points;
      if (!pts || !pts.length) {
        rs.strokeIdx++;
        rs.pointIdx = 0;
        continue;
      }

      var brush = this._findBrush(st.brushId);
      var ink = this._findInk(st.inkId);

      if (rs.pointIdx === 0) {
        var p0 = pts[0];
        this._stampInkDrop(p0.x, p0.y, p0.width * 0.56, ink.rgb, 0.92);
        if (rs.onPoint) rs.onPoint(p0, true);
        rs.pointIdx = 1;
      } else if (rs.pointIdx < pts.length) {
        var prev = pts[rs.pointIdx - 1];
        var curr = pts[rs.pointIdx];
        this._drawSegment(prev, curr, brush, ink);
        if (rs.onPoint) rs.onPoint(curr, false);
        rs.pointIdx++;
      } else {
        rs.strokeIdx++;
        rs.pointIdx = 0;
      }
    }
  };

  InkBrushEngine.prototype._findBrush = function (id) {
    var list = (root.InkConfig && root.InkConfig.brushes) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return this.getBrushSpec();
  };

  InkBrushEngine.prototype._findInk = function (id) {
    var list = (root.InkConfig && root.InkConfig.inks) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return this.getInkSpec();
  };

  InkBrushEngine.prototype.render = function () {
    var ctx = this.stageCtx;
    if (!ctx) return;

    // 1. 宣纸底纹
    if (this.paperCanvas) {
      ctx.drawImage(this.paperCanvas, 0, 0);
    } else {
      ctx.fillStyle = '#F5ECD8';
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    }

    // 2. 名帖淡墨虚影与引笔流光
    if (this.guideLevel && root.InkTemplates && typeof root.InkTemplates.drawGuide === 'function') {
      root.InkTemplates.drawGuide(ctx, this.guideLevel, this.guidePulse, this.strokes.length);
    }

    // 3. 玩家真实墨迹层
    if (this.inkCanvas) {
      ctx.drawImage(this.inkCanvas, 0, 0);
    }

    // 4. 微粒层
    for (var i = 0; i < this.particles.length; i++) {
      var p = this.particles[i];
      ctx.fillStyle = 'rgba(' + p.rgb[0] + ',' + p.rgb[1] + ',' + p.rgb[2] + ',' + (p.life * 0.45).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // 供明信片截取纯净墨迹（不含宣纸与引导线）
  InkBrushEngine.prototype.getInkLayerCanvas = function () {
    return this.inkCanvas;
  };

  root.InkBrushEngine = InkBrushEngine;
})(typeof window !== 'undefined' ? window : this);
