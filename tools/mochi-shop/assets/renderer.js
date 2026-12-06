(function (root) {
  'use strict';

  var App = (root.MochiApp = root.MochiApp || {});

  function traceSoftPath(ctx, nodes) {
    var len = nodes.length;
    if (len < 3) return;
    ctx.beginPath();
    var firstMidX = (nodes[len - 1].x + nodes[0].x) * 0.5;
    var firstMidY = (nodes[len - 1].y + nodes[0].y) * 0.5;
    ctx.moveTo(firstMidX, firstMidY);
    for (var i = 0; i < len; i++) {
      var cur = nodes[i];
      var next = nodes[(i + 1) % len];
      var mx = (cur.x + next.x) * 0.5;
      var my = (cur.y + next.y) * 0.5;
      ctx.quadraticCurveTo(cur.x, cur.y, mx, my);
    }
    ctx.closePath();
  }

  function drawStageBackground(ctx, w, h, theme, plateY, time) {
    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, theme.bgTop);
    grad.addColorStop(0.58, theme.bgMid);
    grad.addColorStop(1, theme.bgBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 柔和波点装饰背景
    ctx.fillStyle = theme.dot;
    var step = 36;
    var drift = Math.sin(time * 0.45) * 4;
    for (var y = 18; y < plateY - 12; y += step) {
      var rowOffset = ((Math.floor(y / step) % 2) * step) * 0.5;
      for (var x = 16 + rowOffset; x < w; x += step) {
        ctx.beginPath();
        ctx.arc(x + drift, y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 甜品台面
    var tableGrad = ctx.createLinearGradient(0, plateY - 16, 0, h);
    tableGrad.addColorStop(0, theme.tableTop);
    tableGrad.addColorStop(1, theme.tableEdge);
    ctx.fillStyle = tableGrad;
    ctx.beginPath();
    ctx.moveTo(0, plateY - 8);
    ctx.quadraticCurveTo(w * 0.5, plateY - 24, w, plateY - 8);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // 台面糖霜高光边
    ctx.strokeStyle = 'rgba(255,255,255,0.82)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, plateY - 8);
    ctx.quadraticCurveTo(w * 0.5, plateY - 24, w, plateY - 8);
    ctx.stroke();

    // 精致马卡龙薄荷冰蓝陶瓷甜品盘（与浅粉背景、奶白/草莓团子拉开鲜明撞色对比）
    var pw = Math.min(w * 0.8, 300);
    var ph = 46;
    var px = w * 0.5;
    var py = plateY + 14;

    ctx.save();
    ctx.fillStyle = 'rgba(130, 62, 102, 0.18)';
    ctx.beginPath();
    ctx.ellipse(px, py + 13, pw * 0.53, ph * 0.58, 0, 0, Math.PI * 2);
    ctx.fill();

    var pGrad = ctx.createLinearGradient(px - pw * 0.5, py - ph, px + pw * 0.5, py + ph);
    pGrad.addColorStop(0, '#D4F8EE');
    pGrad.addColorStop(0.52, '#9BEAD8');
    pGrad.addColorStop(1, '#5CD2BD');
    ctx.fillStyle = pGrad;
    ctx.beginPath();
    ctx.ellipse(px, py, pw * 0.5, ph * 0.56, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.stroke();

    // 盘内高光浅凹圈
    ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.beginPath();
    ctx.ellipse(px, py - 1, pw * 0.39, ph * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(42, 168, 148, 0.45)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }

  function drawDeco(ctx, variety, cx, topY, r, time) {
    var deco = variety.deco;
    if (!deco || deco === 'none') return;
    ctx.save();
    ctx.translate(cx, topY);
    var sway = Math.sin(time * 3.5) * 0.08;
    ctx.rotate(sway);

    if (deco === 'leaf' || deco === 'tea') {
      ctx.fillStyle = deco === 'leaf' ? '#3DD668' : '#2EB85C';
      ctx.beginPath();
      ctx.ellipse(-10, -2, 13, 6.5, -0.45, 0, Math.PI * 2);
      ctx.ellipse(10, -2, 13, 6.5, 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, 2);
      ctx.lineTo(0, -11);
      ctx.stroke();
    } else if (deco === 'horns') {
      ctx.fillStyle = '#FF2E4C';
      ctx.beginPath();
      ctx.moveTo(-24, 6);
      ctx.quadraticCurveTo(-30, -16, -12, -14);
      ctx.closePath();
      ctx.moveTo(24, 6);
      ctx.quadraticCurveTo(30, -16, 12, -14);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#FFE066';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (deco === 'crown') {
      ctx.fillStyle = '#FFD43B';
      ctx.beginPath();
      ctx.moveTo(-16, 4);
      ctx.lineTo(-19, -12);
      ctx.lineTo(-7, -4);
      ctx.lineTo(0, -16);
      ctx.lineTo(7, -4);
      ctx.lineTo(19, -12);
      ctx.lineTo(16, 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#FFF5CC';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (deco === 'crystal') {
      ctx.fillStyle = 'rgba(220, 250, 255, 0.92)';
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(10, -5);
      ctx.lineTo(0, 5);
      ctx.lineTo(-10, -5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (deco === 'drip') {
      ctx.fillStyle = '#FFF3B0';
      ctx.beginPath();
      ctx.arc(-14, 4, 8, 0, Math.PI * 2);
      ctx.arc(0, 6, 10, 0, Math.PI * 2);
      ctx.arc(14, 4, 8, 0, Math.PI * 2);
      ctx.fill();
    } else if (deco === 'ribbon') {
      ctx.fillStyle = '#FF5C8D';
      ctx.beginPath();
      ctx.ellipse(-12, -4, 11, 7, -0.3, 0, Math.PI * 2);
      ctx.ellipse(12, -4, 11, 7, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFD166';
      ctx.beginPath();
      ctx.arc(0, -4, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (deco === 'unicorn') {
      // 金色螺旋独角 + 两侧梦幻小耳
      ctx.fillStyle = '#FF9ED6';
      ctx.beginPath();
      ctx.ellipse(-22, 4, 8, 13, -0.35, 0, Math.PI * 2);
      ctx.ellipse(22, 4, 8, 13, 0.35, 0, Math.PI * 2);
      ctx.fill();
      var hg = ctx.createLinearGradient(0, -28, 0, 6);
      hg.addColorStop(0, '#FFF59D');
      hg.addColorStop(0.5, '#FFD54F');
      hg.addColorStop(1, '#FF9E2C');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.moveTo(0, -26);
      ctx.lineTo(10, 4);
      ctx.lineTo(-10, 4);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      // 闪耀小星
      var pulse = 4 + Math.sin(time * 6) * 1.4;
      ctx.fillStyle = '#FFFDE7';
      ctx.beginPath();
      ctx.arc(0, -27, pulse, 0, Math.PI * 2);
      ctx.fill();
    } else if (deco === 'halo' || deco === 'nebula') {
      ctx.strokeStyle = deco === 'nebula' ? '#FDE047' : '#FFF3B0';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(0, -11, 22, 6.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (deco === 'nebula') {
        var sx = Math.cos(time * 4) * 24;
        var sy = -11 + Math.sin(time * 4) * 7;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(sx, sy, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawFace(ctx, body, variety, time) {
    var cx = body.cx;
    var cy = body.cy + body.radius * 0.04;
    var scale = body.radius / 76;
    var lookX = Math.max(-7, Math.min(7, body.lookX || 0)) * scale;
    var lookY = Math.max(-5, Math.min(5, body.lookY || 0)) * scale;

    ctx.save();
    ctx.translate(cx + lookX * 0.35, cy + lookY * 0.35);
    ctx.scale(scale, scale);

    var eyeY = -6;
    var eyeSep = 23;
    var darkInk = '#4A2538';
    var expr = body.chewTimer > 0 ? 'chewing' : body.expr;

    // 粉嫩果冻腮红
    var blushAlpha = expr === 'shy' || expr === 'happy' ? 0.58 : 0.36;
    ctx.fillStyle = 'rgba(255, 82, 134, ' + blushAlpha + ')';
    ctx.beginPath();
    ctx.ellipse(-eyeSep - 9, eyeY + 13, 11, 6.5, 0, 0, Math.PI * 2);
    ctx.ellipse(eyeSep + 9, eyeY + 13, 11, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = darkInk;
    ctx.fillStyle = darkInk;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 眼睛
    if (expr === 'happy') {
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.arc(-eyeSep, eyeY + 2, 7.5, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(eyeSep, eyeY + 2, 7.5, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
    } else if (expr === 'shy') {
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-eyeSep - 6, eyeY - 5);
      ctx.lineTo(-eyeSep + 4, eyeY);
      ctx.lineTo(-eyeSep - 6, eyeY + 5);
      ctx.moveTo(eyeSep + 6, eyeY - 5);
      ctx.lineTo(eyeSep - 4, eyeY);
      ctx.lineTo(eyeSep + 6, eyeY + 5);
      ctx.stroke();
    } else if (expr === 'dizzy') {
      ctx.lineWidth = 2.6;
      for (var side = -1; side <= 1; side += 2) {
        ctx.save();
        ctx.translate(side * eyeSep, eyeY);
        ctx.rotate(time * 8 * side);
        ctx.beginPath();
        for (var a = 0; a < Math.PI * 3.2; a += 0.25) {
          var rr = a * 0.9;
          var sx = Math.cos(a) * rr;
          var sy = Math.sin(a) * rr;
          if (a === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
        ctx.restore();
      }
    } else if (expr === 'angry') {
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.arc(-eyeSep, eyeY + 1, 5.5, 0, Math.PI * 2);
      ctx.arc(eyeSep, eyeY + 1, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-eyeSep - 8, eyeY - 9);
      ctx.lineTo(-eyeSep + 6, eyeY - 4);
      ctx.moveTo(eyeSep + 8, eyeY - 9);
      ctx.lineTo(eyeSep - 6, eyeY - 4);
      ctx.stroke();
    } else if (body.blinking > 0 && expr === 'idle') {
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-eyeSep - 6, eyeY);
      ctx.lineTo(-eyeSep + 6, eyeY);
      ctx.moveTo(eyeSep - 6, eyeY);
      ctx.lineTo(eyeSep + 6, eyeY);
      ctx.stroke();
    } else {
      // 水润大豆豆眼 + 双高光
      var er = expr === 'eat_ready' ? 7.6 : 6.4;
      for (var s = -1; s <= 1; s += 2) {
        var ex = s * eyeSep + lookX * 0.35;
        var ey = eyeY + lookY * 0.35;
        ctx.fillStyle = darkInk;
        ctx.beginPath();
        ctx.arc(ex, ey, er, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex - 2.2, ey - 2.4, er * 0.38, 0, Math.PI * 2);
        ctx.arc(ex + 2.1, ey + 2.0, er * 0.17, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 嘴巴
    ctx.strokeStyle = darkInk;
    ctx.lineWidth = 3.2;
    if (expr === 'eat_ready') {
      ctx.fillStyle = '#FF6B8B';
      ctx.beginPath();
      ctx.ellipse(0, 12, 11, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFA3B8';
      ctx.beginPath();
      ctx.ellipse(0, 17, 6.5, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (expr === 'chewing') {
      var wobble = Math.sin(time * 22) * 3.5;
      ctx.beginPath();
      ctx.moveTo(-9, 10 + wobble * 0.3);
      ctx.quadraticCurveTo(0, 16 + wobble, 9, 10 - wobble * 0.3);
      ctx.stroke();
    } else if (expr === 'angry') {
      ctx.beginPath();
      ctx.moveTo(-7, 15);
      ctx.quadraticCurveTo(0, 9, 7, 15);
      ctx.stroke();
    } else if (expr === 'dizzy') {
      ctx.beginPath();
      ctx.arc(0, 13, 4.5, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // 超萌猫咪 W 小嘴
      ctx.beginPath();
      ctx.moveTo(-8.5, 9);
      ctx.quadraticCurveTo(-4.2, 15, 0, 10.2);
      ctx.quadraticCurveTo(4.2, 15, 8.5, 9);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawMochi(ctx, body, plateY, time) {
    var Data = App.Data;
    var variety = Data.VARIETY_MAP[body.varietyId] || Data.VARIETY_MAP.plain;

    // 1. 盘面柔和投影 + 拉丝状态粘连糖丝特效
    var heightAbove = Math.max(0, plateY - (body.cy + body.radius));
    var shadowScale = Math.max(0.32, 1 - heightAbove / 280);
    ctx.save();
    ctx.fillStyle = 'rgba(165, 76, 118, ' + (0.22 * shadowScale) + ')';
    ctx.beginPath();
    ctx.ellipse(body.cx, plateY + 12, body.radius * 0.92 * shadowScale, 15 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    var sRatio = typeof body.getStretchRatio === 'function' ? body.getStretchRatio() : 1;
    if (sRatio > 1.15) {
      var strAlpha = Math.min(0.88, (sRatio - 1.12) * 1.4);
      ctx.globalAlpha = strAlpha;
      ctx.strokeStyle = variety.secondary || '#FFF3B0';
      ctx.lineCap = 'round';
      for (var st = -1; st <= 1; st++) {
        ctx.lineWidth = st === 0 ? 6 : 3.5;
        ctx.beginPath();
        ctx.moveTo(body.cx + st * 18, body.cy + body.radius * 0.35);
        ctx.quadraticCurveTo(body.cx + st * 8, (body.cy + plateY) * 0.52, body.cx + st * 22, plateY + 8);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 计算轮廓顶底用于渐变与装饰定位
    var minY = 1e9, maxY = -1e9, minX = 1e9, maxX = -1e9;
    for (var i = 0; i < body.nodes.length; i++) {
      var n = body.nodes[i];
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
    }

    ctx.save();
    traceSoftPath(ctx, body.nodes);

    // 2. 果冻主体高饱和通透渐变
    var grad;
    if (variety.marble) {
      grad = ctx.createLinearGradient(minX, minY, maxX, maxY);
      grad.addColorStop(0, variety.primary);
      grad.addColorStop(0.52, variety.secondary);
      grad.addColorStop(1, variety.deep);
    } else {
      grad = ctx.createRadialGradient(
        body.cx - body.radius * 0.28,
        body.cy - body.radius * 0.32,
        body.radius * 0.12,
        body.cx,
        body.cy,
        body.radius * 1.25
      );
      grad.addColorStop(0, variety.secondary);
      grad.addColorStop(0.58, variety.primary);
      grad.addColorStop(1, variety.deep);
    }
    ctx.globalAlpha = variety.alpha || 0.93;
    ctx.fillStyle = grad;
    ctx.fill();

    // 3. 内部果肉/大理石纹/次表面散射高光（裁剪在软体内部）
    ctx.save();
    ctx.clip();

    if (variety.marble) {
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = variety.primary;
      ctx.beginPath();
      ctx.ellipse(body.cx - body.radius * 0.35, body.cy + body.radius * 0.2, body.radius * 0.55, body.radius * 0.32, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = variety.secondary;
      ctx.beginPath();
      ctx.ellipse(body.cx + body.radius * 0.32, body.cy - body.radius * 0.22, body.radius * 0.48, body.radius * 0.28, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 内部悬浮小点（草莓籽/红豆/星尘/波波）
    ctx.globalAlpha = 0.34;
    var pType = variety.particle;
    for (var p = 0; p < 6; p++) {
      var ang = p * 1.08 + 0.4;
      var dist = body.radius * (0.42 + (p % 2) * 0.22);
      var px = body.cx + Math.cos(ang) * dist;
      var py = body.cy + Math.sin(ang) * dist;
      if (pType === 'seed') {
        ctx.fillStyle = '#FFF5B8';
        ctx.beginPath();
        ctx.ellipse(px, py, 2.4, 4, ang, 0, Math.PI * 2);
        ctx.fill();
      } else if (pType === 'bean') {
        ctx.fillStyle = '#6B1835';
        ctx.beginPath();
        ctx.ellipse(px, py, 5, 3.6, ang, 0, Math.PI * 2);
        ctx.fill();
      } else if (pType === 'bubble') {
        ctx.fillStyle = '#31238A';
        ctx.beginPath();
        ctx.arc(px, py, 5.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (pType === 'crystal' || pType === 'spark') {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 底部柔和反光弧（果冻通透感核心）
    var subGrad = ctx.createRadialGradient(
      body.cx, maxY - body.radius * 0.12, 4,
      body.cx, maxY - body.radius * 0.12, body.radius * 0.72
    );
    subGrad.addColorStop(0, 'rgba(255,255,255,0.58)');
    subGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = subGrad;
    ctx.beginPath();
    ctx.ellipse(body.cx, maxY - body.radius * 0.14, body.radius * 0.65, body.radius * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();

    // 左上水润果冻大高光月牙 + 小亮点
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(
      body.cx - body.radius * 0.34,
      body.cy - body.radius * 0.44,
      body.radius * 0.25,
      body.radius * 0.12,
      -0.55,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.beginPath();
    ctx.arc(body.cx - body.radius * 0.56, body.cy - body.radius * 0.18, body.radius * 0.06, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // 4. 外圈莹润轮廓描边（浅色团子增加清晰糖霜轮廓防融背景）
    if (variety.outline) {
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = variety.outline;
      ctx.lineWidth = 4.2;
      ctx.stroke();
    } else {
      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = variety.rim || '#FFFFFF';
      ctx.lineWidth = 3.2;
      ctx.stroke();
    }

    ctx.restore();

    // 5. 头饰 + 表情
    drawDeco(ctx, variety, body.cx, minY + 4, body.radius, time);
    drawFace(ctx, body, variety, time);
  }

  function drawIngredientIcon(ctx, ingId, cx, cy, size) {
    var ing = App.Data.ING_MAP[ingId];
    if (!ing) return;
    ctx.save();
    ctx.translate(cx, cy);
    var r = size * 0.42;

    // 糖果底球
    var g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r * 1.15);
    g.addColorStop(0, ing.light);
    g.addColorStop(0.65, ing.color);
    g.addColorStop(1, ing.deep);

    if (ingId === 'strawberry') {
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, r * 1.05);
      ctx.bezierCurveTo(r * 1.05, r * 0.45, r * 0.98, -r * 0.75, 0, -r * 0.78);
      ctx.bezierCurveTo(-r * 0.98, -r * 0.75, -r * 1.05, r * 0.45, 0, r * 1.05);
      ctx.fill();
      ctx.fillStyle = '#3AD46B';
      ctx.beginPath();
      ctx.ellipse(-r * 0.28, -r * 0.75, r * 0.36, r * 0.18, -0.35, 0, Math.PI * 2);
      ctx.ellipse(r * 0.28, -r * 0.75, r * 0.36, r * 0.18, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFF7C2';
      ctx.beginPath();
      ctx.arc(-r * 0.25, -r * 0.1, 1.8, 0, Math.PI * 2);
      ctx.arc(r * 0.24, r * 0.12, 1.8, 0, Math.PI * 2);
      ctx.arc(-r * 0.05, r * 0.42, 1.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (ingId === 'cheese') {
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-r * 0.95, r * 0.65);
      ctx.lineTo(r * 0.95, r * 0.65);
      ctx.lineTo(r * 0.78, -r * 0.45);
      ctx.lineTo(-r * 0.85, -r * 0.75);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(224, 140, 0, 0.45)';
      ctx.beginPath();
      ctx.arc(-r * 0.25, r * 0.15, r * 0.22, 0, Math.PI * 2);
      ctx.arc(r * 0.32, r * 0.22, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
    } else if (ingId === 'ice') {
      ctx.fillStyle = g;
      var s = r * 0.85;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(-s, -s, s * 2, s * 2, 6) : ctx.rect(-s, -s, s * 2, s * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(-s * 0.55, -s * 0.55, s * 0.5, s * 0.28);
    } else if (ingId === 'chili') {
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, -r * 0.55);
      ctx.quadraticCurveTo(r * 0.85, -r * 0.25, r * 0.72, r * 0.85);
      ctx.quadraticCurveTo(-r * 0.1, r * 0.65, -r * 0.55, -r * 0.55);
      ctx.fill();
      ctx.strokeStyle = '#2ECC71';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-r * 0.48, -r * 0.52);
      ctx.lineTo(-r * 0.8, -r * 0.88);
      ctx.stroke();
    } else {
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.94, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.3, -r * 0.32, r * 0.28, r * 0.15, -0.5, 0, Math.PI * 2);
      ctx.fill();
      if (ingId === 'matcha') {
        ctx.fillStyle = '#1E824C';
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.72, r * 0.35, r * 0.16, 0.25, 0, Math.PI * 2);
        ctx.fill();
      } else if (ingId === 'redbean') {
        ctx.fillStyle = '#6D1836';
        ctx.beginPath();
        ctx.arc(-r * 0.22, r * 0.1, 2.6, 0, Math.PI * 2);
        ctx.arc(r * 0.24, -r * 0.04, 2.6, 0, Math.PI * 2);
        ctx.arc(0, r * 0.3, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawVarietyPreview(canvas, varietyId, locked) {
    var ctx = canvas.getContext('2d');
    var w = canvas.width;
    var h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    var variety = App.Data.VARIETY_MAP[varietyId] || App.Data.VARIETY_MAP.plain;
    var cx = w * 0.5;
    var cy = h * 0.56;
    var r = Math.min(w, h) * 0.33;

    if (locked) {
      ctx.fillStyle = '#E5DCE6';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#B4A2B8';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', cx, cy + 2);
      return;
    }

    var fakeBody = new App.Physics.MochiBody({ x: cx, y: cy, radius: r, varietyId: varietyId });
    fakeBody.expr = 'happy';
    drawMochi(ctx, fakeBody, h - 10, 1.2);
  }

  function drawCustomerAvatar(canvas, customerId) {
    var ctx = canvas.getContext('2d');
    var w = canvas.width;
    var h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    var list = App.Data.CUSTOMERS;
    var c = list[0];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === customerId) { c = list[i]; break; }
    }
    var cx = w * 0.5;
    var cy = h * 0.58;
    var r = w * 0.31;

    ctx.fillStyle = c.color;
    if (c.ear === 'bunny') {
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.45, cy - r * 0.95, r * 0.24, r * 0.55, -0.15, 0, Math.PI * 2);
      ctx.ellipse(cx + r * 0.45, cy - r * 0.95, r * 0.24, r * 0.55, 0.15, 0, Math.PI * 2);
      ctx.fill();
    } else if (c.ear === 'cat' || c.ear === 'fox') {
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.82, cy - r * 0.3);
      ctx.lineTo(cx - r * 0.58, cy - r * 1.12);
      ctx.lineTo(cx - r * 0.12, cy - r * 0.72);
      ctx.moveTo(cx + r * 0.82, cy - r * 0.3);
      ctx.lineTo(cx + r * 0.58, cy - r * 1.12);
      ctx.lineTo(cx + r * 0.12, cy - r * 0.72);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(cx - r * 0.62, cy - r * 0.7, r * 0.34, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.62, cy - r * 0.7, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // 眼睛和笑脸
    ctx.fillStyle = '#4A2538';
    ctx.beginPath();
    ctx.arc(cx - r * 0.34, cy - r * 0.08, r * 0.12, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.34, cy - r * 0.08, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 92, 141, 0.42)';
    ctx.beginPath();
    ctx.arc(cx - r * 0.52, cy + r * 0.14, r * 0.16, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.52, cy + r * 0.14, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#4A2538';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.12, r * 0.2, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  function drawParticles(ctx, list) {
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot || 0);
      if (p.kind === 'heart') {
        ctx.fillStyle = p.color || '#FF5C8D';
        var s = p.size;
        ctx.beginPath();
        ctx.moveTo(0, s * 0.4);
        ctx.bezierCurveTo(-s, -s * 0.4, -s * 0.5, -s * 1.1, 0, -s * 0.45);
        ctx.bezierCurveTo(s * 0.5, -s * 1.1, s, -s * 0.4, 0, s * 0.4);
        ctx.fill();
      } else if (p.kind === 'star') {
        ctx.fillStyle = p.color || '#FFD43B';
        ctx.beginPath();
        for (var k = 0; k < 8; k++) {
          var rr = k % 2 === 0 ? p.size : p.size * 0.42;
          var ang = (k / 8) * Math.PI * 2;
          if (k === 0) ctx.moveTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
          else ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        }
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'text') {
        ctx.font = 'bold ' + p.size + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = p.color || '#FF5C8D';
        ctx.lineWidth = 4;
        ctx.strokeText(p.text, 0, 0);
        ctx.fillText(p.text, 0, 0);
      } else {
        ctx.fillStyle = p.color || '#FF8EB2';
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function renderReceiptCard(canvas, body, levelNum, stars) {
    var ctx = canvas.getContext('2d');
    var scale = canvas.width / 360;
    var w = 360;
    var h = 490;
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    var variety = App.Data.VARIETY_MAP[body.varietyId] || App.Data.VARIETY_MAP.plain;

    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#FFF5F9');
    g.addColorStop(1, '#FFE4F0');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // 卡片边框
    ctx.strokeStyle = '#FF8BB0';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    ctx.fillStyle = '#C9386B';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('软糯团子铺 · 团子体检小票', w * 0.5, 52);

    ctx.fillStyle = '#8F5B73';
    ctx.font = '15px sans-serif';
    ctx.fillText('NO.' + String(levelNum).padStart(3, '0') + '  |  品级：' + variety.rarity, w * 0.5, 78);

    // 居中团子大头照
    var snap = new App.Physics.MochiBody({ x: w * 0.5, y: 185, radius: 66, varietyId: body.varietyId });
    snap.expr = 'happy';
    drawMochi(ctx, snap, 258, 1.0);

    ctx.fillStyle = '#4A2538';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(variety.name, w * 0.5, 294);

    ctx.fillStyle = '#7D4E65';
    ctx.font = '14px sans-serif';
    ctx.fillText(variety.desc, w * 0.5, 320);

    // 数值栏
    var rows = [
      { label: 'Q 弹指数', val: Math.round(body.bounce) + ' 分', color: '#FF5C8D' },
      { label: '拉丝柔韧', val: Math.round(body.stretch) + ' 分', color: '#FFB82E' },
      { label: '治愈心情', val: Math.round(body.mood) + ' 分', color: '#4CD47E' }
    ];
    for (var i = 0; i < rows.length; i++) {
      var ry = 358 + i * 34;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(36, ry - 20, w - 72, 26);
      ctx.fillStyle = '#5A3145';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(rows[i].label, 48, ry - 2);
      ctx.fillStyle = rows[i].color;
      ctx.textAlign = 'right';
      ctx.fillText(rows[i].val, w - 48, ry - 2);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#B47692';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('Alex 游戏百宝箱 · 一起来云捏团子', w * 0.5, h - 24);
    ctx.restore();
  }

  function renderRankCard(canvas, periodLabel, myRankObj, topList, myScore, levelNum, unlockedCount) {
    var ctx = canvas.getContext('2d');
    var scale = canvas.width / 360;
    var w = 360;
    var h = 490;
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#FFF4F9');
    g.addColorStop(1, '#FFE0EE');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#FF8BB0';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    ctx.fillStyle = '#C9386B';
    ctx.font = 'bold 23px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('软糯团子铺 · ' + periodLabel, w * 0.5, 48);

    var rankText = (myRankObj && myRankObj.rank) ? ('第 ' + myRankObj.rank + ' 名') : '新晋上榜';
    ctx.fillStyle = '#D97706';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('排名：' + rankText + '  |  厨神分 ' + myScore + '（第' + levelNum + '关）', w * 0.5, 76);

    var snap = new App.Physics.MochiBody({ x: w * 0.5, y: 144, radius: 42, varietyId: 'strawberry_daifuku' });
    snap.expr = 'happy';
    drawMochi(ctx, snap, 194, 1.0);

    var shown = (topList || []).slice(0, 5);
    for (var i = 0; i < 5; i++) {
      var ry = 228 + i * 42;
      ctx.fillStyle = i === 0 ? '#FFF6DB' : '#FFFFFF';
      ctx.fillRect(28, ry - 22, w - 56, 34);
      var item = shown[i];
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = i < 3 ? '#E05A2B' : '#7D4E65';
      ctx.fillText('NO.' + (i + 1), 40, ry);
      ctx.fillStyle = '#4A2538';
      var nick = item ? String(item.nickname || '甜品店长').slice(0, 11) : '虚位以待';
      ctx.fillText(nick, 92, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#FF4D88';
      ctx.fillText(item ? (item.score + ' 分') : '--', w - 40, ry);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#B47692';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('Alex 游戏百宝箱 · 已收集 ' + unlockedCount + ' 种果冻团子', w * 0.5, h - 24);
    ctx.restore();
  }

  App.Renderer = {
    drawStageBackground: drawStageBackground,
    drawMochi: drawMochi,
    drawIngredientIcon: drawIngredientIcon,
    drawVarietyPreview: drawVarietyPreview,
    drawCustomerAvatar: drawCustomerAvatar,
    drawParticles: drawParticles,
    renderReceiptCard: renderReceiptCard,
    renderRankCard: renderRankCard
  };
})(window);
