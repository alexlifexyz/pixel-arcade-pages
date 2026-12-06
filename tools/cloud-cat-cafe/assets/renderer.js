(function (root) {
  'use strict';

  var Data = root.CloudCatData;

  var spriteCache = {};
  var onSpriteLoadedCb = null;

  function loadImage(key, src) {
    if (spriteCache[key]) return spriteCache[key];
    var rec = { img: null, ready: false };
    spriteCache[key] = rec;
    if (typeof Image === 'undefined') return rec;
    var im = new Image();
    im.onload = function () {
      rec.ready = true;
      if (onSpriteLoadedCb) onSpriteLoadedCb(key);
    };
    im.src = src;
    rec.img = im;
    return rec;
  }

  function preloadAll(cb) {
    onSpriteLoadedCb = cb || null;
    if (Data && Data.CATS) {
      for (var i = 0; i < Data.CATS.length; i++) {
        var c = Data.CATS[i];
        loadImage(c.id, c.sprite);
        loadImage('eyes_' + c.id, 'assets/sprites/eyes_' + c.id + '.png');
        loadImage(c.id + '_back', 'assets/sprites/' + c.id + '_back.png');
        loadImage(c.id + '_lie', 'assets/sprites/' + c.id + '_lie.png');
        loadImage(c.id + '_walk', 'assets/sprites/' + c.id + '_walk.png');
      }
    }
    loadImage('paw_swat', 'assets/sprites/paw_swat.png');
  }

  function getSprite(key) {
    var rec = spriteCache[key];
    if (!rec) {
      if (key === 'paw_swat') {
        rec = loadImage('paw_swat', 'assets/sprites/paw_swat.png');
      } else if (key && (key.indexOf('eyes_') === 0 || key.indexOf('_back') > 0 || key.indexOf('_lie') > 0 || key.indexOf('_walk') > 0)) {
        rec = loadImage(key, 'assets/sprites/' + key + '.png');
      } else if (Data) {
        var cat = Data.getCatById(key);
        if (cat && cat.sprite) rec = loadImage(cat.id, cat.sprite);
      }
    }
    return rec && rec.ready ? rec.img : null;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawHeart(ctx, x, y, size, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#EB6D78';
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.bezierCurveTo(-12, -6, -14, -18, 0, -10);
    ctx.bezierCurveTo(14, -18, 12, -6, 0, 4);
    ctx.fill();
    ctx.restore();
  }

  function drawSparkle(ctx, x, y, r, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#F5C45E';
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.2, -r * 0.2, r, 0);
    ctx.quadraticCurveTo(r * 0.2, r * 0.2, 0, r);
    ctx.quadraticCurveTo(-r * 0.2, r * 0.2, -r, 0);
    ctx.quadraticCurveTo(-r * 0.2, -r * 0.2, 0, -r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawPawPrint(ctx, x, y, angle, alpha, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color || '#E57482';
    ctx.beginPath();
    ctx.ellipse(0, 6, 11, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    var toes = [
      { x: -12, y: -6, r: 4.2 },
      { x: -4, y: -11, r: 4.5 },
      { x: 5, y: -11, r: 4.5 },
      { x: 12, y: -6, r: 4.2 }
    ];
    for (var i = 0; i < toes.length; i++) {
      ctx.beginPath();
      ctx.arc(toes[i].x, toes[i].y, toes[i].r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawTexturedTriangle(ctx, img, sx0, sy0, sx1, sy1, sx2, sy2, dx0, dy0, dx1, dy1, dx2, dy2) {
    var denom = sx0 * (sy1 - sy2) + sx1 * (sy2 - sy0) + sx2 * (sy0 - sy1);
    if (Math.abs(denom) < 1e-4) return;

    var m11 = (dx0 * (sy1 - sy2) + dx1 * (sy2 - sy0) + dx2 * (sy0 - sy1)) / denom;
    var m12 = (dy0 * (sy1 - sy2) + dy1 * (sy2 - sy0) + dy2 * (sy0 - sy1)) / denom;
    var m21 = (dx0 * (sx2 - sx1) + dx1 * (sx0 - sx2) + dx2 * (sx1 - sx0)) / denom;
    var m22 = (dy0 * (sx2 - sx1) + dy1 * (sx0 - sx2) + dy2 * (sx1 - sx0)) / denom;
    var dx = (dx0 * (sx1 * sy2 - sx2 * sy1) + dx1 * (sx2 * sy0 - sx0 * sy2) + dx2 * (sx0 * sy1 - sx1 * sy0)) / denom;
    var dy = (dy0 * (sx1 * sy2 - sx2 * sy1) + dy1 * (sx2 * sy0 - sx0 * sy2) + dy2 * (sx0 * sy1 - sx1 * sy0)) / denom;

    var cx = (dx0 + dx1 + dx2) / 3;
    var cy = (dy0 + dy1 + dy2) / 3;
    function expand(px, py) {
      var vx = px - cx;
      var vy = py - cy;
      var len = Math.hypot(vx, vy) || 1;
      return [px + (vx / len) * 0.72, py + (vy / len) * 0.72];
    }
    var e0 = expand(dx0, dy0);
    var e1 = expand(dx1, dy1);
    var e2 = expand(dx2, dy2);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(e0[0], e0[1]);
    ctx.lineTo(e1[0], e1[1]);
    ctx.lineTo(e2[0], e2[1]);
    ctx.closePath();
    ctx.clip();
    ctx.transform(m11, m12, m21, m22, dx, dy);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }

  function mapRigToStage(pt, box) {
    var k = box.w / box.srcSize;
    return [box.x + pt[0] * k, box.y + pt[1] * k];
  }

  function buildDeformField(cat, state, box) {
    var rig = cat.rig;
    var nodes = state.nodes || {};
    var airplane = Number(state.airplaneRatio) || 0;
    var ecstasy = Number(state.ecstasyRatio) || 0;
    var breath = Math.sin(state.breathPhase || 0);
    var headTilt = Number(state.headTiltRad) || 0;
    var headNodY = Number(state.headNodY) || 0;
    var chinLift = Number(state.chinLift) || 0;
    var twitchL = Number(state.earTwitchL) || 0;
    var twitchR = Number(state.earTwitchR) || 0;
    var purrVib = (state.mood === 'PURRING' || state.mood === 'ECSTATIC')
      ? Math.sin((state.whiskerPhase || 0) * 1.6) * 0.85
      : 0;

    var pCheekL = mapRigToStage(rig.cheekL, box);
    var pCheekR = mapRigToStage(rig.cheekR, box);
    var pEarL = mapRigToStage(rig.earL, box);
    var pEarR = mapRigToStage(rig.earR, box);
    var pChin = mapRigToStage(rig.chin, box);
    var pHead = mapRigToStage([280, 124], box);
    var pBelly = mapRigToStage(rig.belly, box);
    var pivot = mapRigToStage([280, 290], box);

    var kernels = [
      { cx: pCheekL[0], cy: pCheekL[1], s2: 2 * 42 * 42, dx: ((nodes.cheekL && nodes.cheekL.dx) || 0) - purrVib * 0.5, dy: (nodes.cheekL && nodes.cheekL.dy) || 0 },
      { cx: pCheekR[0], cy: pCheekR[1], s2: 2 * 42 * 42, dx: ((nodes.cheekR && nodes.cheekR.dx) || 0) + purrVib * 0.5, dy: (nodes.cheekR && nodes.cheekR.dy) || 0 },
      { cx: pEarL[0], cy: pEarL[1], s2: 2 * 36 * 36, dx: ((nodes.earL && nodes.earL.dx) || 0) - airplane * 23 - twitchL * 10, dy: ((nodes.earL && nodes.earL.dy) || 0) + airplane * 21 + Math.abs(twitchL) * 7 },
      { cx: pEarR[0], cy: pEarR[1], s2: 2 * 36 * 36, dx: ((nodes.earR && nodes.earR.dx) || 0) + airplane * 23 + twitchR * 10, dy: ((nodes.earR && nodes.earR.dy) || 0) + airplane * 21 + Math.abs(twitchR) * 7 },
      { cx: pChin[0], cy: pChin[1], s2: 2 * 36 * 36, dx: (nodes.chin && nodes.chin.dx) || 0, dy: ((nodes.chin && nodes.chin.dy) || 0) - chinLift * 0.7 },
      { cx: pHead[0], cy: pHead[1], s2: 2 * 46 * 46, dx: (nodes.head && nodes.head.dx) || 0, dy: ((nodes.head && nodes.head.dy) || 0) + headNodY * 0.65 },
      { cx: pBelly[0], cy: pBelly[1], s2: 2 * 66 * 66, dx: ((nodes.belly && nodes.belly.dx) || 0) + ecstasy * 6, dy: ((nodes.belly && nodes.belly.dy) || 0) + breath * 2.8 - ecstasy * 4 }
    ];

    var cosT = Math.cos(headTilt);
    var sinT = Math.sin(headTilt);

    return function deformPoint(x, y) {
      var ox = 0;
      var oy = 0;
      var bottomPin = Math.max(0, Math.min(1, (box.y + box.h - 14 - y) / 115));
      var headWeight = Math.max(0, Math.min(1, (pivot[1] + 55 - y) / 165));

      if (Math.abs(headTilt) > 0.001 && headWeight > 0) {
        var rx0 = x - pivot[0];
        var ry0 = y - pivot[1];
        var rotX = rx0 * cosT - ry0 * sinT - rx0;
        var rotY = rx0 * sinT + ry0 * cosT - ry0;
        ox += rotX * headWeight;
        oy += rotY * headWeight;
      }

      oy += (breath * -2.6 + headNodY * 0.45 * headWeight) * bottomPin;

      if (ecstasy > 0.01) {
        var bx = x - pBelly[0];
        var by = y - pBelly[1];
        var bd2 = bx * bx + by * by;
        var bw = Math.exp(-bd2 / (2 * 85 * 85));
        ox += bx * 0.065 * ecstasy * bw * bottomPin;
        oy += by * 0.035 * ecstasy * bw * bottomPin;
      }

      for (var i = 0; i < kernels.length; i++) {
        var kr = kernels[i];
        if (Math.abs(kr.dx) < 0.04 && Math.abs(kr.dy) < 0.04) continue;
        var rx = x - kr.cx;
        var ry = y - kr.cy;
        var d2 = rx * rx + ry * ry;
        if (d2 > kr.s2 * 3.6) continue;
        var w = Math.exp(-d2 / kr.s2);
        ox += kr.dx * w * bottomPin;
        oy += kr.dy * w * bottomPin;
      }
      return [x + ox, y + oy];
    };
  }

  function drawWarpedSprite(ctx, img, cat, state, box) {
    var deform = buildDeformField(cat, state, box);
    var cols = 16;
    var rows = 16;
    var srcW = img.width || box.srcSize;
    var srcH = img.height || box.srcSize;

    var grid = [];
    for (var r = 0; r <= rows; r++) {
      var rowArr = [];
      var v = r / rows;
      for (var c = 0; c <= cols; c++) {
        var u = c / cols;
        var baseX = box.x + u * box.w;
        var baseY = box.y + v * box.h;
        var dp = deform(baseX, baseY);
        rowArr.push({
          sx: u * srcW,
          sy: v * srcH,
          dx: dp[0],
          dy: dp[1]
        });
      }
      grid.push(rowArr);
    }

    for (var r2 = 0; r2 < rows; r2++) {
      for (var c2 = 0; c2 < cols; c2++) {
        var p00 = grid[r2][c2];
        var p10 = grid[r2][c2 + 1];
        var p01 = grid[r2 + 1][c2];
        var p11 = grid[r2 + 1][c2 + 1];

        drawTexturedTriangle(
          ctx, img,
          p00.sx, p00.sy, p10.sx, p10.sy, p11.sx, p11.sy,
          p00.dx, p00.dy, p10.dx, p10.dy, p11.dx, p11.dy
        );
        drawTexturedTriangle(
          ctx, img,
          p00.sx, p00.sy, p11.sx, p11.sy, p01.sx, p01.sy,
          p00.dx, p00.dy, p11.dx, p11.dy, p01.dx, p01.dy
        );
      }
    }
    return deform;
  }

  function drawDynamicExpressionOverlay(ctx, cat, state, box, deform) {
    var rig = cat.rig;
    var mood = state.mood || 'CALM';
    var k = box.w / box.srcSize;
    var eyeRadius = (rig.eyeRpx || 23) * k;

    var eL0 = mapRigToStage(rig.eyeL, box);
    var eR0 = mapRigToStage(rig.eyeR, box);
    var eL = deform ? deform(eL0[0], eL0[1]) : eL0;
    var eR = deform ? deform(eR0[0], eR0[1]) : eR0;

    var cL0 = mapRigToStage(rig.cheekL, box);
    var cR0 = mapRigToStage(rig.cheekR, box);
    var cL = deform ? deform(cL0[0], cL0[1]) : cL0;
    var cR = deform ? deform(cR0[0], cR0[1]) : cR0;

    var n0 = mapRigToStage(rig.nose, box);
    var nP = deform ? deform(n0[0], n0[1]) : n0;

    var eyeAngle = Math.atan2(eR[1] - eL[1], eR[0] - eL[0]);

    var blushAlpha = (mood === 'ECSTATIC') ? 0.42 : ((mood === 'PURRING') ? 0.34 : 0.11);
    ctx.save();
    for (var bi = 0; bi < 2; bi++) {
      var bp = bi === 0 ? cL : cR;
      var rg = ctx.createRadialGradient(bp[0], bp[1] - 5, 2, bp[0], bp[1] - 5, 24);
      rg.addColorStop(0, 'rgba(244, 130, 148, ' + blushAlpha + ')');
      rg.addColorStop(1, 'rgba(244, 130, 148, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(bp[0], bp[1] - 5, 24, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    var closeRatio = typeof state.eyeCloseRatio === 'number'
      ? state.eyeCloseRatio
      : ((mood === 'PURRING' || mood === 'ECSTATIC' || state.isBlinking || (state.noseSquintTimer || 0) > 0) ? 1 : 0);

    if (closeRatio > 0.03) {
      var eyesImg = getSprite('eyes_' + cat.id);
      if (eyesImg) {
        var sw = 240 * k;
        var sh = 96 * k;
        var midX = (eL[0] + eR[0]) * 0.5;
        var midY = (eL[1] + eR[1]) * 0.5;

        ctx.save();
        ctx.translate(midX, midY);
        ctx.rotate(eyeAngle);

        var revealH = sh * (0.25 + 0.75 * closeRatio);
        ctx.beginPath();
        ctx.rect(-sw * 0.5, -sh * 0.5, sw, revealH);
        ctx.clip();

        ctx.globalAlpha = Math.min(1, Math.pow(closeRatio, 0.72));
        ctx.drawImage(eyesImg, -sw * 0.5, -sh * 0.5, sw, sh);
        ctx.restore();
      }
    }

    var alertAlpha = Number(state.airplaneRatio) || 0;
    if (alertAlpha > 0.08 && closeRatio < 0.45) {
      for (var a = 0; a < 2; a++) {
        var ap = a === 0 ? eL : eR;
        ctx.save();
        ctx.globalAlpha = Math.min(0.92, alertAlpha * 0.92);
        var pr = eyeRadius * (0.48 + 0.17 * alertAlpha);
        ctx.fillStyle = 'rgba(16, 12, 12, 0.92)';
        ctx.beginPath();
        ctx.arc(ap[0], ap[1], pr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
        ctx.beginPath();
        ctx.arc(ap[0] - pr * 0.34, ap[1] - pr * 0.32, 3.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ap[0] + pr * 0.24, ap[1] + pr * 0.24, 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    if (mood === 'PURRING' || mood === 'ECSTATIC') {
      var wOsc = Math.sin((state.whiskerPhase || 0) * 1.2) * 2.2;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 252, 245, 0.32)';
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';
      for (var side = -1; side <= 1; side += 2) {
        for (var wi = -1; wi <= 1; wi++) {
          var sx = nP[0] + side * 18;
          var sy = nP[1] + 5 + wi * 5;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.quadraticCurveTo(sx + side * 24, sy + wi * 3 + wOsc * 0.5, sx + side * 48, sy + wi * 7 + wOsc);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    var mouthOpen = Number(state.mouthOpenRatio) || 0;
    var tongueOut = Number(state.tongueOutRatio) || 0;
    var mouthX = nP[0];
    var mouthY = nP[1] + 13 * k * 1.45;

    if (mouthOpen > 0.05) {
      ctx.save();
      ctx.translate(mouthX, mouthY);
      ctx.rotate(eyeAngle);
      ctx.globalAlpha = Math.min(0.92, mouthOpen * 1.15);
      var mrx = 8.5 * (0.6 + 0.4 * mouthOpen);
      var mry = 11.5 * mouthOpen;
      ctx.fillStyle = '#5B252E';
      ctx.beginPath();
      ctx.ellipse(0, mry * 0.35, mrx, mry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F28E9A';
      ctx.beginPath();
      ctx.ellipse(0, mry * 0.72, mrx * 0.68, mry * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (tongueOut > 0.05) {
      ctx.save();
      ctx.translate(mouthX, mouthY + 1);
      ctx.rotate(eyeAngle);
      ctx.globalAlpha = Math.min(0.95, tongueOut * 1.2);
      var swayX = Math.sin((state.whiskerPhase || 0) * 1.6) * 2.5;
      ctx.fillStyle = '#F38D9B';
      ctx.beginPath();
      ctx.ellipse(swayX, 3.5 * tongueOut, 5.2, 6.2 * tongueOut, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.beginPath();
      ctx.ellipse(swayX - 1.2, 2.5 * tongueOut, 1.5, 2.2 * tongueOut, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 渲染背面 / 趴下 / 散步姿势（带 2.5D 旋转透视、呼吸起伏、拍屁股翘臀与散步步态动效）
  function drawAlternatePose(ctx, cat, state, box) {
    var posture = state.posture || 'sit';
    var viewSide = state.viewSide || 'front';
    var nodes = state.nodes || {};
    var breath = Math.sin(state.breathPhase || 0);
    var rumpLift = Number(state.rumpLift) || 0;
    var walkX = Number(state.walkX) || 0;
    var walkDir = state.walkDir || 1;
    var walkPhase = Number(state.walkPhase) || 0;
    var touchDx = (nodes.belly && nodes.belly.dx) || (nodes.head && nodes.head.dx) || 0;
    var touchDy = (nodes.belly && nodes.belly.dy) || (nodes.head && nodes.head.dy) || 0;

    var sprKey = cat.id + '_back';
    var flipX = 1;
    var drawW = box.w;
    var drawH = box.h;
    var offsetY = 0;
    var tilt = 0;
    var sx = 1;
    var sy = 1;

    if (posture === 'lie') {
      sprKey = cat.id + '_lie';
      drawW = box.w * 0.98;
      drawH = box.h * 0.98;
      offsetY = 18;
      sx = 1 + breath * 0.018 + Math.abs(touchDy) * 0.004;
      sy = 1 - breath * 0.014 - touchDy * 0.004;
      tilt = (state.headTiltRad || 0) * 0.35;
    } else if (posture === 'walk') {
      sprKey = cat.id + '_walk';
      flipX = walkDir >= 0 ? 1 : -1;
      drawW = box.w * 0.92;
      drawH = box.h * 0.92;
      // 四拍轻盈散步步态：上下弹性起伏 + 轻微前后迈步摇摆
      var bob = Math.abs(Math.sin(walkPhase)) * -9.5;
      offsetY = 8 + bob;
      tilt = Math.sin(walkPhase) * 0.048 * flipX;
      sx = 1 + Math.cos(walkPhase * 2) * 0.022;
      sy = 1 - Math.cos(walkPhase * 2) * 0.018;
    } else if (viewSide === 'back') {
      sprKey = cat.id + '_back';
      // 旋转透视微缩放 + 拍屁股翘臀拉伸
      var backDelta = (((state.viewAngle - 180) + 540) % 360) - 180;
      sx = Math.max(0.72, Math.cos(backDelta * Math.PI / 180 * 0.65)) * (1 + Math.abs(touchDx) * 0.005);
      sy = 1 + breath * 0.015 + rumpLift * 0.075;
      offsetY = -rumpLift * 14;
      tilt = touchDx * 0.004;
    } else {
      // 侧面站姿（左右 90/270 度）
      sprKey = cat.id + '_walk';
      flipX = viewSide === 'left' ? -1 : 1;
      var sideBase = viewSide === 'left' ? 270 : 90;
      var sideDelta = (((state.viewAngle - sideBase) + 540) % 360) - 180;
      sx = Math.max(0.74, Math.cos(sideDelta * Math.PI / 180 * 0.65));
      sy = 1 + breath * 0.016;
      offsetY = 8;
      tilt = touchDx * 0.003;
    }

    var img = getSprite(sprKey) || getSprite(cat.id);
    if (!img) return;

    var cx = box.x + box.w * 0.5 + walkX + touchDx * 0.35;
    var anchorY = box.y + box.h * 0.88 + offsetY;

    ctx.save();
    ctx.translate(cx, anchorY);
    ctx.rotate(tilt);
    ctx.scale(flipX * sx, sy);
    ctx.drawImage(img, -drawW * 0.5, -drawH * 0.88, drawW, drawH);
    ctx.restore();
  }

  function renderCatAvatar(ctx, cat, stateLike, opts) {
    opts = opts || {};
    var box = opts.box || Data.SPRITE_BOX;
    var posture = (stateLike && stateLike.posture) || 'sit';
    var viewSide = (stateLike && stateLike.viewSide) || 'front';

    // 战绩卡等静态预览始终用正面立绘
    var isFrontSit = opts.noWarp || (posture === 'sit' && viewSide === 'front');

    ctx.save();
    if (opts.scale && opts.scale !== 1) {
      var cx = box.x + box.w * 0.5;
      var cy = box.y + box.h * 0.65;
      ctx.translate(cx, cy);
      ctx.scale(opts.scale, opts.scale);
      ctx.translate(-cx, -cy);
    }

    if (!isFrontSit) {
      drawAlternatePose(ctx, cat, stateLike, box);
      ctx.restore();
      return;
    }

    var img = getSprite(cat.id);
    if (!img) {
      ctx.restore();
      return;
    }

    // 正面旋转时的平滑 2.5D 透视挤压
    var frontDelta = (stateLike && typeof stateLike.viewAngle === 'number')
      ? (((stateLike.viewAngle + 540) % 360) - 180)
      : 0;
    if (!opts.noWarp && Math.abs(frontDelta) > 0.5) {
      var fcx = box.x + box.w * 0.5;
      var fcy = box.y + box.h * 0.6;
      var fScaleX = Math.max(0.70, Math.cos(frontDelta * Math.PI / 180 * 0.72));
      ctx.translate(fcx, fcy);
      ctx.scale(fScaleX, 1);
      ctx.translate(-fcx, -fcy);
    }

    var deform = opts.noWarp ? null : drawWarpedSprite(ctx, img, cat, stateLike, box);
    if (opts.noWarp) {
      ctx.drawImage(img, box.x, box.y, box.w, box.h);
    }
    drawDynamicExpressionOverlay(ctx, cat, stateLike, box, deform);
    ctx.restore();
  }

  function drawSwatPaw(ctx, pawOffset) {
    var px = 196 + ((pawOffset && pawOffset.dx) || 0);
    var py = 740 + ((pawOffset && pawOffset.dy) || 0);
    if (py > 730) return;

    var pawImg = getSprite('paw_swat');
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(((pawOffset && pawOffset.dx) || 0) * 0.0045);
    if (pawImg) {
      ctx.drawImage(pawImg, -110, -135, 220, 220);
    } else {
      ctx.fillStyle = '#F2A252';
      ctx.beginPath();
      ctx.arc(0, 0, 48, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawWishBubble(ctx, wish, elapsedSec) {
    if (!wish) return;
    var bob = Math.sin(elapsedSec * 3.0) * 3;
    var bx = 252;
    var by = 184 + bob;
    var bw = 128;
    var bh = 48;

    ctx.save();
    ctx.fillStyle = 'rgba(255, 252, 245, 0.96)';
    ctx.strokeStyle = '#E6834C';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, bx, by, bw, bh, 14);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(bx + 18, by + bh - 1);
    ctx.lineTo(bx + 8, by + bh + 9);
    ctx.lineTo(bx + 28, by + bh - 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#A84A18';
    ctx.font = 'bold 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('主子心愿 +' + wish.rewardPts, bx + 10, by + 7);

    ctx.fillStyle = '#3D2B1F';
    ctx.font = 'bold 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(wish.label, bx + 10, by + 22);

    var ratio = wish.type === 'treat' ? 0 : Math.min(1, (wish.progressSec || 0) / (wish.targetSec || 2));
    ctx.fillStyle = '#EADCCB';
    drawRoundedRect(ctx, bx + 10, by + 39, bw - 20, 4, 2);
    ctx.fill();
    if (ratio > 0) {
      ctx.fillStyle = '#E6834C';
      drawRoundedRect(ctx, bx + 10, by + 39, (bw - 20) * ratio, 4, 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function renderMainStage(ctx, state, elapsedSec, pointerState) {
    var W = Data.STAGE_W;
    var H = Data.STAGE_H;
    var cat = Data.getCatById(state.catId);

    ctx.save();

    if (state.screenShake > 0.01) {
      var amp = state.screenShake * 6.0;
      ctx.translate(Math.sin(elapsedSec * 58) * amp, Math.cos(elapsedSec * 47) * amp * 0.7);
    }

    var bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#FDF7EB');
    bgGrad.addColorStop(1, '#F2E4CE');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(-16, -16, W + 32, H + 32);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
    ctx.beginPath();
    ctx.moveTo(0, 90);
    ctx.lineTo(290, 0);
    ctx.lineTo(393, 0);
    ctx.lineTo(393, 210);
    ctx.lineTo(0, 390);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    for (var d = 0; d < 6; d++) {
      var dx = 45 + ((d * 67 + elapsedSec * (6 + d)) % 310);
      var dy = 135 + d * 42 + Math.sin(elapsedSec * 0.9 + d) * 14;
      ctx.fillStyle = 'rgba(255, 252, 240, ' + (0.28 + 0.16 * Math.sin(elapsedSec * 1.4 + d)).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(dx, dy, 1.8 + (d % 2), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 羊羔绒猫窝软垫（散步时视觉略微舒展）
    ctx.save();
    var padRx = state.posture === 'walk' ? 182 : 174;
    ctx.fillStyle = '#E3D2B8';
    ctx.beginPath();
    ctx.ellipse(196, 566, padRx, 86, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFBF2';
    ctx.strokeStyle = '#DEC9AD';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(196, 556, padRx - 8, 78, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F7EAD7';
    ctx.beginPath();
    ctx.ellipse(196, 558, padRx - 38, 56, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    var ecsRatio = Number(state.ecstasyRatio) || 0;
    if (ecsRatio > 0.02) {
      ctx.save();
      var aura = ctx.createRadialGradient(196 + (state.walkX || 0), 410, 40, 196 + (state.walkX || 0), 410, 195);
      aura.addColorStop(0, 'rgba(248, 200, 118, ' + (0.28 * ecsRatio).toFixed(3) + ')');
      aura.addColorStop(1, 'rgba(248, 200, 118, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(196 + (state.walkX || 0), 410, 195, 0, Math.PI * 2);
      ctx.fill();
      for (var sp = 0; sp < 4; sp++) {
        var ang = elapsedSec * 1.1 + sp * 1.57;
        drawSparkle(ctx, 196 + (state.walkX || 0) + Math.cos(ang) * 142, 382 + Math.sin(ang) * 108, 6.5, 0.72 * ecsRatio);
      }
      ctx.restore();
    }

    if (state.mood === 'PURRING' || state.mood === 'ECSTATIC') {
      for (var r = 0; r < 2; r++) {
        var phase = (elapsedSec * 0.85 + r * 0.5) % 1;
        ctx.save();
        ctx.strokeStyle = 'rgba(230, 131, 76, ' + (0.30 * (1 - phase)).toFixed(3) + ')';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(196 + (state.walkX || 0), 405, 136 + phase * 42, 138 + phase * 38, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    renderCatAvatar(ctx, cat, state, {
      box: Data.SPRITE_BOX,
      scale: state.catPopScale || 1.0
    });

    if (state.mood === 'CALM' && state.sessionPurrPts < 5 && state.posture === 'sit' && state.viewSide === 'front') {
      var pulse = 0.35 + 0.35 * Math.sin(elapsedSec * 3.8);
      var spread = 4 * Math.sin(elapsedSec * 3.8);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, ' + pulse.toFixed(2) + ')';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(114 - spread, 356, 22, Math.PI * 0.65, Math.PI * 1.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(278 + spread, 356, 22, -Math.PI * 0.35, Math.PI * 0.35);
      ctx.stroke();
      ctx.restore();
    }

    drawWishBubble(ctx, state.wish, elapsedSec);

    if (state.treatAnimTimer > 0) {
      var tp = 1 - state.treatAnimTimer / 0.95;
      ctx.save();
      for (var t = 0; t < 3; t++) {
        var delay = t * 0.12;
        var u = Math.max(0, Math.min(1, (tp - delay) / 0.65));
        if (u > 0 && u < 1) {
          var targetX = 196 + (state.walkX || 0);
          var tx = 310 + (targetX - 310) * u + (t - 1) * 14 * (1 - u);
          var ty = 610 + (366 - 610) * u - Math.sin(u * Math.PI) * 58;
          ctx.fillStyle = '#FFFDF7';
          ctx.strokeStyle = '#C99D6B';
          ctx.lineWidth = 1.6;
          drawRoundedRect(ctx, tx - 8, ty - 7, 16, 14, 4);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    for (var h = 0; h < state.hearts.length; h++) {
      var ht = state.hearts[h];
      drawHeart(ctx, ht.x, ht.y, ht.scale, Math.max(0, ht.life / ht.maxLife));
    }

    if (state.floatTexts && state.floatTexts.length) {
      ctx.save();
      ctx.font = 'bold 14px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var fi = 0; fi < state.floatTexts.length; fi++) {
        var ft = state.floatTexts[fi];
        var fa = Math.min(1, (ft.life / ft.maxLife) * 1.4);
        ctx.globalAlpha = fa;
        ctx.strokeStyle = 'rgba(255, 253, 247, 0.92)';
        ctx.lineWidth = 3.5;
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color || '#C45A28';
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.restore();
    }

    if (state.nodes && state.nodes.pawOffset) {
      drawSwatPaw(ctx, state.nodes.pawOffset);
    }

    for (var p = 0; p < state.pawMarks.length; p++) {
      var pm = state.pawMarks[p];
      drawPawPrint(ctx, pm.x, pm.y, pm.angle, Math.min(0.82, (pm.life / pm.maxLife) * 0.85), '#D95B5B');
    }

    if (pointerState && (pointerState.down || pointerState.pointerDown)) {
      ctx.save();
      var fg = ctx.createRadialGradient(pointerState.lx, pointerState.ly, 2, pointerState.lx, pointerState.ly, 26);
      fg.addColorStop(0, 'rgba(255, 248, 228, 0.38)');
      fg.addColorStop(1, 'rgba(255, 248, 228, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(pointerState.lx, pointerState.ly, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (state.brushActive && pointerState && (pointerState.down || pointerState.pointerDown)) {
      ctx.save();
      ctx.translate(pointerState.lx + 16, pointerState.ly - 14);
      ctx.rotate(-0.35);
      ctx.fillStyle = '#E6834C';
      ctx.strokeStyle = '#3D2B1F';
      ctx.lineWidth = 2;
      drawRoundedRect(ctx, -18, -8, 36, 14, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFDF7';
      for (var tooth = -12; tooth <= 12; tooth += 6) {
        ctx.fillRect(tooth - 1, 6, 2, 7);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  root.CloudCatRenderer = {
    preloadAll: preloadAll,
    getSprite: getSprite,
    renderMainStage: renderMainStage,
    renderCatAvatar: renderCatAvatar,
    drawPawPrint: drawPawPrint
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
