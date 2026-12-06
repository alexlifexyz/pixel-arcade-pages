(function (root) {
  'use strict';

  var Data = root.BubbleWrapData;
  var STAGE_W = Data ? Data.STAGE_W : 393;
  var STAGE_H = Data ? Data.STAGE_H : 852;

  var MAX_EFFECTS = 220;
  var effects = [];
  var deskCache = { key: '', canvas: null };
  var shakeTimer = 0;
  var shakeAmp = 4;
  var lastViewport = { scale: 1, offsetX: 0, offsetY: 0, width: STAGE_W, height: STAGE_H };
  var SCALE_NAMES = ['宫', '商', '角', '徵', '羽', '高宫'];

  function roundRectPath(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function traceHeartPath(ctx, cx, cy, r) {
    var s = r * 0.92;
    ctx.beginPath();
    ctx.moveTo(cx, cy + s * 0.78);
    ctx.bezierCurveTo(cx - s * 1.25, cy + s * 0.08, cx - s * 1.15, cy - s * 0.92, cx, cy - s * 0.34);
    ctx.bezierCurveTo(cx + s * 1.15, cy - s * 0.92, cx + s * 1.25, cy + s * 0.08, cx, cy + s * 0.78);
    ctx.closePath();
  }

  function makeRand(seed) {
    var s = (seed >>> 0) || 17;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function getDeskCanvas(theme, w, h) {
    if (typeof document === 'undefined') return null;
    var key = theme.id + '_' + Math.round(w) + '_' + Math.round(h);
    if (deskCache.key === key && deskCache.canvas) return deskCache.canvas;

    var cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w));
    cv.height = Math.max(1, Math.round(h));
    var tctx = cv.getContext('2d');

    var grad = tctx.createLinearGradient(0, 0, 0, cv.height);
    grad.addColorStop(0, theme.bgTop);
    grad.addColorStop(1, theme.bgBottom);
    tctx.fillStyle = grad;
    tctx.fillRect(0, 0, cv.width, cv.height);

    var tile = document.createElement('canvas');
    tile.width = 128;
    tile.height = 128;
    var pctx = tile.getContext('2d');

    if (theme.texture === 'linen') {
      pctx.strokeStyle = theme.textDark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.06)';
      pctx.lineWidth = 1;
      for (var i = 0; i < 128; i += 4) {
        pctx.beginPath();
        pctx.moveTo(i, 0);
        pctx.lineTo(i, 128);
        pctx.stroke();
        pctx.beginPath();
        pctx.moveTo(0, i);
        pctx.lineTo(128, i);
        pctx.stroke();
      }
    } else if (theme.texture === 'slate') {
      var rnd = makeRand(9012);
      for (var s = 0; s < 300; s++) {
        pctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(60,90,75,0.06)';
        pctx.fillRect(rnd() * 128, rnd() * 128, 2, 2);
      }
    } else if (theme.texture === 'wood') {
      pctx.strokeStyle = 'rgba(24, 14, 8, 0.22)';
      pctx.lineWidth = 1.6;
      for (var wy = 0; wy < 128; wy += 10) {
        pctx.beginPath();
        pctx.moveTo(0, wy);
        pctx.bezierCurveTo(42, wy + 4, 86, wy - 4, 128, wy);
        pctx.stroke();
      }
    } else {
      pctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
      pctx.lineWidth = 1;
      for (var hy = 0; hy < 128; hy += 3) {
        pctx.beginPath();
        pctx.moveTo(0, hy);
        pctx.lineTo(128, hy);
        pctx.stroke();
      }
    }
    var pat = tctx.createPattern(tile, 'repeat');
    if (pat) {
      tctx.fillStyle = pat;
      tctx.fillRect(0, 0, cv.width, cv.height);
    }

    // 中央轻柔环境高光晕，提升景深质感
    var glow = tctx.createRadialGradient(cv.width * 0.5, cv.height * 0.45, 20, cv.width * 0.5, cv.height * 0.45, Math.max(cv.width, cv.height) * 0.65);
    glow.addColorStop(0, theme.textDark ? 'rgba(255,255,255,0.22)' : 'rgba(121,226,242,0.09)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    tctx.fillStyle = glow;
    tctx.fillRect(0, 0, cv.width, cv.height);

    deskCache = { key: key, canvas: cv };
    return cv;
  }

  function lerpHoloColor(cx, px, timeSec) {
    var drift = (timeSec || 0) * 18;
    var t = Math.sin((cx - px + drift) * 0.015) * 0.5 + 0.5;
    if (t < 0.5) {
      var k = t * 2;
      var r = Math.round(121 + (246 - 121) * k);
      var g = Math.round(226 + (166 - 226) * k);
      var b = Math.round(242 + (215 - 242) * k);
      return 'rgba(' + r + ',' + g + ',' + b + ',0.45)';
    }
    var k2 = (t - 0.5) * 2;
    var r2 = Math.round(246 + (248 - 246) * k2);
    var g2 = Math.round(166 + (222 - 166) * k2);
    var b2 = Math.round(215 + (126 - 215) * k2);
    return 'rgba(' + r2 + ',' + g2 + ',' + b2 + ',0.45)';
  }

  function drawPoppedBubble(ctx, b, cx, cy, r) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.2;
    if (b.type === 'heart_bubble') {
      traceHeartPath(ctx, cx, cy, r + 2);
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, r + 2.5, 0, Math.PI * 2);
    }
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    if (b.type === 'heart_bubble') {
      traceHeartPath(ctx, cx, cy, r * 0.96);
    } else {
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.96, 0, Math.PI * 2);
    }
    ctx.fill();

    var rnd = makeRand(b.seed || 42);
    var centerOx = cx + (rnd() - 0.5) * r * 0.35;
    var centerOy = cy + (rnd() - 0.5) * r * 0.35;
    for (var i = 0; i < 5; i++) {
      var ang = (i / 5) * Math.PI * 2 + rnd() * 0.45;
      var ex = cx + Math.cos(ang) * r * (0.72 + rnd() * 0.2);
      var ey = cy + Math.sin(ang) * r * (0.72 + rnd() * 0.2);
      var mx = (centerOx + ex) * 0.5 + (rnd() - 0.5) * 6;
      var my = (centerOy + ey) * 0.5 + (rnd() - 0.5) * 6;

      ctx.strokeStyle = 'rgba(20,28,36,0.14)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(centerOx + 1, centerOy + 1);
      ctx.lineTo(mx + 1, my + 1);
      ctx.lineTo(ex + 1, ey + 1);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.36)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(centerOx, centerOy);
      ctx.lineTo(mx, my);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }

    for (var s = 0; s < 3; s++) {
      var sa = s * 1.05 + rnd() * 0.3;
      ctx.strokeStyle = 'rgba(255,255,255,0.32)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(centerOx - Math.cos(sa) * 5, centerOy - Math.sin(sa) * 5);
      ctx.lineTo(centerOx + Math.cos(sa) * 5, centerOy + Math.sin(sa) * 5);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawIntactBubble(ctx, b, mat, cx, cy, timeSec, pointerX) {
    var r = b.radius;
    var depth = Math.max(0, Math.min(1, b.pressDepth || 0));
    var isDud = b.type === 'dud_flat';
    var isHeart = b.type === 'heart_bubble';
    var isScale = b.type === 'scale_chime';
    var isGold = b.type === 'gold_foil';

    ctx.save();
    ctx.translate(cx, cy);
    if (depth > 0) {
      ctx.scale(1 + 0.14 * depth, 1 - 0.08 * depth);
    }

    // 第 1 层：偏移软投影
    var shScale = 1 - depth * 0.12;
    var shGrad = ctx.createRadialGradient(3, 5, r * 0.25, 3, 5, r * 1.05 * shScale);
    shGrad.addColorStop(0, 'rgba(18,24,30,0.20)');
    shGrad.addColorStop(0.75, 'rgba(18,24,30,0.08)');
    shGrad.addColorStop(1, 'rgba(18,24,30,0)');
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.arc(3, 5, r * 1.05 * shScale, 0, Math.PI * 2);
    ctx.fill();

    // 第 2 层：薄膜热压底座环
    ctx.strokeStyle = isScale ? 'rgba(121, 226, 242, 0.56)' : 'rgba(255,255,255,0.38)';
    ctx.lineWidth = isScale ? 1.8 : 1.4;
    if (isHeart) {
      traceHeartPath(ctx, 0, 0, r + 2.5);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, r + 2.5, 0, Math.PI * 2);
    }
    ctx.stroke();

    if (isScale) {
      var spin = (timeSec || 0) * 1.2;
      ctx.strokeStyle = 'rgba(248, 222, 126, 0.60)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, r + 4.5, spin, spin + Math.PI * 1.15);
      ctx.stroke();
    }

    // 第 3 层：透明气囊主体与菲涅尔亮边
    var grad = ctx.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.1, 0, 0, r);
    var midColor = mat.bubbleMid;
    if (mat.id === 'holographic_pearl') {
      midColor = lerpHoloColor(cx, pointerX || STAGE_W * 0.5, timeSec);
    } else if (isHeart) {
      midColor = 'rgba(244, 178, 200, 0.42)';
    }
    grad.addColorStop(0, mat.bubbleCore);
    grad.addColorStop(0.68, midColor);
    grad.addColorStop(0.88, isDud ? 'rgba(90,98,108,0.26)' : mat.bubbleRim);
    grad.addColorStop(1, isDud ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.82)');

    ctx.fillStyle = grad;
    if (isHeart) {
      traceHeartPath(ctx, 0, 0, r);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
    }
    ctx.fill();

    ctx.strokeStyle = isHeart
      ? 'rgba(255, 210, 228, 0.72)'
      : (isDud ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.68)');
    ctx.lineWidth = 1.2;
    ctx.stroke();

    if (isGold) {
      for (var g = 0; g < 3; g++) {
        var ga = b.foilPhase + timeSec * 1.1 + g * 2.1;
        var gx = Math.cos(ga) * r * 0.36;
        var gy = Math.sin(ga * 1.3) * r * 0.28;
        ctx.save();
        ctx.translate(gx, gy);
        ctx.rotate(ga * 1.5);
        ctx.fillStyle = '#F5C754';
        ctx.beginPath();
        ctx.moveTo(0, -4.5);
        ctx.lineTo(3.5, 0);
        ctx.lineTo(0, 4.5);
        ctx.lineTo(-3.5, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    if (isDud) {
      ctx.strokeStyle = 'rgba(70,80,90,0.28)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(r * 0.08, -r * 0.06, r * 0.48, 0.2, 1.85);
      ctx.stroke();
    }

    // 第 4 层：左上弯月主高光
    var hiShift = 4 * depth;
    var hiAlpha = isDud ? 0.32 : 0.82;
    ctx.fillStyle = 'rgba(255,255,255,' + hiAlpha + ')';
    ctx.beginPath();
    var ax = -r * 0.66 + hiShift;
    var ay = -r * 0.24 + hiShift;
    var bx = -r * 0.14 + hiShift;
    var by = -r * 0.72 + hiShift;
    ctx.moveTo(ax, ay);
    ctx.quadraticCurveTo(-r * 0.56 + hiShift, -r * 0.66 + hiShift, bx, by);
    ctx.quadraticCurveTo(-r * 0.36 + hiShift, -r * 0.44 + hiShift, ax, ay);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.arc(-r * 0.04 + hiShift, -r * 0.75 + hiShift, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // 第 5 层：右下焦散反光弧
    ctx.strokeStyle = mat.id === 'holographic_pearl'
      ? lerpHoloColor(cx + 30, pointerX || STAGE_W * 0.5, timeSec)
      : mat.causticColor;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, (20 * Math.PI) / 180, (75 * Math.PI) / 180);
    ctx.stroke();

    ctx.restore();
  }

  function drawBubble(ctx, b, mat, timeSec, pointerX, overrideX, overrideY) {
    var cx = typeof overrideX === 'number' ? overrideX : b.x;
    var cy = typeof overrideY === 'number' ? overrideY : b.y;
    if (b.popped) {
      drawPoppedBubble(ctx, b, cx, cy, b.radius);
    } else {
      drawIntactBubble(ctx, b, mat, cx, cy, timeSec, pointerX);
    }
  }

  function pushEffect(ef) {
    if (effects.length >= MAX_EFFECTS) {
      effects.shift();
    }
    effects.push(ef);
  }

  function spawnParticles(x, y, count, opts) {
    for (var i = 0; i < count; i++) {
      var ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      var spd = opts.minSpeed + Math.random() * (opts.maxSpeed - opts.minSpeed);
      var col = opts.colors[i % opts.colors.length];
      pushEffect({
        kind: opts.shape || 'spark',
        x: x,
        y: y,
        px: x,
        py: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (opts.lift || 18),
        t: 0,
        dur: opts.dur * (0.8 + Math.random() * 0.4),
        size: opts.minSize + Math.random() * (opts.maxSize - opts.minSize),
        color: col,
        gravity: opts.gravity || 110,
        rot: Math.random() * Math.PI * 2,
        rotVel: (Math.random() - 0.5) * 9
      });
    }
  }

  function addPopEffects(ev) {
    var type = ev.bubbleType;
    var combo = Number(ev.combo || 1);
    var mat = (Data && Data.MATERIAL_MAP[ev.materialId]) || (Data && Data.MATERIALS[0]);
    var matTint = (mat && mat.swatchA) || '#FFFFFF';

    // Lv.1 基础核闪 + 波纹
    pushEffect({
      kind: 'flash_core',
      x: ev.x,
      y: ev.y,
      t: 0,
      dur: type === 'gold_foil' || type === 'jumbo_pillow' ? 0.16 : 0.10,
      maxR: type === 'jumbo_pillow' ? 48 : (type === 'gold_foil' ? 44 : 28),
      color: type === 'gold_foil' ? 'rgba(255, 224, 128, 0.92)'
        : (type === 'heart_bubble' ? 'rgba(255, 198, 220, 0.85)' : 'rgba(255, 255, 255, 0.86)')
    });

    if (type === 'dud_flat') {
      // 哑泡：螺旋白烟 + 轻提示文字
      spawnParticles(ev.x, ev.y, 5, {
        colors: ['rgba(230,235,240,0.75)'],
        minSpeed: 28,
        maxSpeed: 56,
        lift: 30,
        dur: 0.42,
        minSize: 2.2,
        maxSize: 4.0,
        gravity: -25,
        shape: 'droplet'
      });
      pushEffect({
        kind: 'float_text',
        x: ev.x,
        y: ev.y - 12,
        text: '漏气了',
        color: '#FFFFFF',
        t: 0,
        dur: 0.65
      });
      return;
    }

    if (type === 'standard_round') {
      // Lv.1 常规级：双层细白波纹 + 8 颗晶莹水珠微粒
      pushEffect({
        kind: 'ripple',
        x: ev.x,
        y: ev.y,
        t: 0,
        dur: 0.28,
        maxR: 46,
        color: 'rgba(255,255,255,0.68)',
        lineWidth: 2
      });
      spawnParticles(ev.x, ev.y, 8, {
        colors: ['rgba(255,255,255,0.92)', matTint],
        minSpeed: 58,
        maxSpeed: 120,
        lift: 20,
        dur: 0.36,
        minSize: 1.8,
        maxSize: 3.4,
        gravity: 135,
        shape: 'droplet'
      });
    } else if (type === 'heart_bubble') {
      // Lv.2 精选级（心形）：粉蔷薇双环 + 10 颗爱心/柔光微粒
      pushEffect({
        kind: 'ripple',
        x: ev.x,
        y: ev.y,
        t: 0,
        dur: 0.34,
        maxR: 54,
        color: 'rgba(255, 174, 206, 0.82)',
        lineWidth: 2.6
      });
      spawnParticles(ev.x, ev.y, 10, {
        colors: ['#FF9EC4', '#FFD6E7', '#FFFFFF'],
        minSpeed: 64,
        maxSpeed: 136,
        lift: 32,
        dur: 0.48,
        minSize: 3.0,
        maxSize: 5.0,
        gravity: 85,
        shape: 'diamond'
      });
    } else if (type === 'twin_bubble') {
      // Lv.2 精选级（双胞胎）：青白交叉星芒冲击波 + 12 颗高速碎光粒
      pushEffect({
        kind: 'ripple',
        x: ev.x,
        y: ev.y,
        t: 0,
        dur: 0.34,
        maxR: 56,
        color: ev.isTwinChain ? 'rgba(121, 226, 242, 0.90)' : 'rgba(255,255,255,0.82)',
        lineWidth: 2.8
      });
      if (ev.isTwinChain) {
        pushEffect({
          kind: 'starburst',
          x: ev.x,
          y: ev.y,
          t: 0,
          dur: 0.28,
          maxR: 46,
          color: 'rgba(121, 226, 242, 0.95)',
          rays: 4
        });
      }
      spawnParticles(ev.x, ev.y, 12, {
        colors: ['#79E2F2', '#FFFFFF', '#D2F3FA'],
        minSpeed: 76,
        maxSpeed: 158,
        lift: 22,
        dur: 0.44,
        minSize: 2.0,
        maxSize: 3.8,
        gravity: 115,
        shape: 'spark'
      });
    } else if (type === 'jumbo_pillow') {
      // Lv.3 力量级（枕头大泡）：55ms 镜头微震 + 三层重压冲击波 + 十字星芒 + 16 颗飞溅碎片
      shakeTimer = 0.055;
      shakeAmp = 5.5;
      pushEffect({
        kind: 'ripple',
        x: ev.x,
        y: ev.y,
        t: 0,
        dur: 0.42,
        maxR: 78,
        color: 'rgba(255,255,255,0.90)',
        lineWidth: 3.2
      });
      pushEffect({
        kind: 'ripple',
        x: ev.x,
        y: ev.y,
        t: -0.04,
        dur: 0.46,
        maxR: 92,
        color: 'rgba(30, 58, 76, 0.72)',
        lineWidth: 2.4,
        dashed: true
      });
      pushEffect({
        kind: 'starburst',
        x: ev.x,
        y: ev.y,
        t: 0,
        dur: 0.30,
        maxR: 56,
        color: 'rgba(255,255,255,0.92)',
        rays: 6
      });
      spawnParticles(ev.x, ev.y, 16, {
        colors: ['#FFFFFF', '#1E4E79', '#2E7D6F'],
        minSpeed: 96,
        maxSpeed: 210,
        lift: 26,
        dur: 0.52,
        minSize: 2.4,
        maxSize: 4.8,
        gravity: 145,
        shape: 'diamond'
      });
    } else if (type === 'scale_chime') {
      // Lv.4 稀有音阶级：三色高对比棱镜旋转光环 + 18 颗流光星尘 + 音阶胶囊飘字
      pushEffect({
        kind: 'prism_ring',
        x: ev.x,
        y: ev.y,
        t: 0,
        dur: 0.48,
        maxR: 72
      });
      spawnParticles(ev.x, ev.y, 18, {
        colors: ['#1E8EB5', '#C74480', '#176B5E', '#FFFFFF'],
        minSpeed: 84,
        maxSpeed: 185,
        lift: 32,
        dur: 0.58,
        minSize: 2.4,
        maxSize: 4.5,
        gravity: 95,
        shape: 'spark'
      });
      var noteLabel = SCALE_NAMES[Math.abs(ev.noteIndex || 0) % SCALE_NAMES.length];
      pushEffect({
        kind: 'float_text',
        x: ev.x,
        y: ev.y - 16,
        text: noteLabel,
        bgColor: '#1E4E79',
        t: 0,
        dur: 0.68
      });
    } else if (type === 'gold_foil') {
      // Lv.5 典藏巅峰级（金箔气泡）：深铜琥珀星芒 + 双层高对比环 + 24 颗金属箔喷泉
      shakeTimer = 0.045;
      shakeAmp = 4;
      pushEffect({
        kind: 'starburst',
        x: ev.x,
        y: ev.y,
        t: 0,
        dur: 0.44,
        maxR: 76,
        color: 'rgba(184, 108, 16, 0.96)',
        rays: 8
      });
      pushEffect({
        kind: 'ripple',
        x: ev.x,
        y: ev.y,
        t: 0,
        dur: 0.48,
        maxR: 84,
        color: 'rgba(138, 75, 8, 0.88)',
        lineWidth: 3.2
      });
      spawnParticles(ev.x, ev.y, 24, {
        colors: ['#B86C10', '#8A4B08', '#D18B28', '#FFFFFF'],
        minSpeed: 90,
        maxSpeed: 230,
        lift: 48,
        dur: 0.78,
        minSize: 3.0,
        maxSize: 5.8,
        gravity: 135,
        shape: 'foil'
      });
      pushEffect({
        kind: 'float_text',
        x: ev.x,
        y: ev.y - 18,
        text: '+' + (ev.scoreAdded || 120),
        bgColor: '#8A4B08',
        t: 0,
        dur: 0.72
      });
    }

    // 高连击炫光加成（combo >= 6 随等级递增光效与深底白字胶囊飘字）
    if (combo >= 6 && type !== 'gold_foil') {
      var isSuperCombo = combo >= 12;
      pushEffect({
        kind: 'float_text',
        x: ev.x + (Math.random() - 0.5) * 14,
        y: ev.y - 14,
        text: 'x' + combo,
        bgColor: isSuperCombo ? '#7C2864' : '#1E3A4C',
        t: 0,
        dur: 0.48
      });
      if (isSuperCombo) {
        pushEffect({
          kind: 'starburst',
          x: ev.x,
          y: ev.y,
          t: 0,
          dur: 0.24,
          maxR: 38,
          color: 'rgba(199, 68, 128, 0.86)',
          rays: 4
        });
      }
    }
  }

  function addTwistCompleteEffect() {
    pushEffect({
      kind: 'prism_ring',
      x: 196.5,
      y: 430,
      t: 0,
      dur: 0.55,
      maxR: 185
    });
  }

  function stepEffects(dt) {
    if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);
    for (var i = effects.length - 1; i >= 0; i--) {
      var ef = effects[i];
      ef.t += dt;
      if (ef.t < 0) continue;
      if (ef.kind === 'droplet' || ef.kind === 'diamond' || ef.kind === 'spark' || ef.kind === 'foil') {
        ef.px = ef.x;
        ef.py = ef.y;
        ef.x += ef.vx * dt;
        ef.y += ef.vy * dt;
        ef.vy += ef.gravity * dt;
        ef.vx *= Math.pow(0.94, dt * 60);
        ef.rot += ef.rotVel * dt;
      }
      if (ef.t >= ef.dur) {
        effects.splice(i, 1);
      }
    }
  }

  function drawEffectsLayer(ctx, timeSec) {
    for (var ei = 0; ei < effects.length; ei++) {
      var ef = effects[ei];
      if (ef.t < 0) continue;
      var p = Math.min(1, ef.t / ef.dur);
      var alpha = 1 - p;

      if (ef.kind === 'flash_core') {
        ctx.save();
        ctx.globalAlpha = alpha;
        var fg = ctx.createRadialGradient(ef.x, ef.y, 1, ef.x, ef.y, ef.maxR * (0.45 + p * 0.55));
        fg.addColorStop(0, ef.color);
        fg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, ef.maxR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (ef.kind === 'ripple') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = (ef.lineWidth || 2) * (1 - p * 0.5);
        if (ef.dashed) ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, 16 + ef.maxR * (1 - Math.pow(1 - p, 2)), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (ef.kind === 'prism_ring') {
        ctx.save();
        ctx.globalAlpha = alpha;
        var pr = 18 + ef.maxR * (1 - Math.pow(1 - p, 2));
        var baseAng = p * 2.6 + timeSec;
        var cols = ['#1E8EB5', '#C74480', '#176B5E'];
        ctx.lineWidth = 3.2 * (1 - p * 0.4);
        ctx.lineCap = 'round';
        for (var c = 0; c < 3; c++) {
          ctx.strokeStyle = cols[c];
          ctx.beginPath();
          ctx.arc(ef.x, ef.y, pr, baseAng + c * 2.09, baseAng + c * 2.09 + 1.45);
          ctx.stroke();
        }
        ctx.restore();
      } else if (ef.kind === 'starburst') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(ef.x, ef.y);
        ctx.rotate(p * 0.5);
        var sr = ef.maxR * Math.sin(Math.min(1, p * 1.4) * Math.PI * 0.5);
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = 2.4 * (1 - p * 0.6);
        ctx.lineCap = 'round';
        var rays = ef.rays || 4;
        for (var r = 0; r < rays; r++) {
          var a = (r / rays) * Math.PI * 2;
          var len = r % 2 === 0 ? sr : sr * 0.65;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6);
          ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
          ctx.stroke();
        }
        ctx.restore();
      } else if (ef.kind === 'droplet') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = ef.color;
        ctx.beginPath();
        ctx.arc(ef.x, ef.y, ef.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (ef.kind === 'spark') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = ef.color;
        ctx.lineWidth = ef.size * 0.75;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ef.px - (ef.x - ef.px) * 1.4, ef.py - (ef.y - ef.py) * 1.4);
        ctx.lineTo(ef.x, ef.y);
        ctx.stroke();
        ctx.restore();
      } else if (ef.kind === 'diamond' || ef.kind === 'foil') {
        ctx.save();
        ctx.globalAlpha = ef.kind === 'foil' ? alpha * (0.65 + 0.35 * Math.sin(ef.t * 28)) : alpha;
        ctx.translate(ef.x, ef.y);
        ctx.rotate(ef.rot);
        ctx.fillStyle = ef.color;
        var sz = ef.size;
        ctx.beginPath();
        ctx.moveTo(0, -sz * 1.25);
        ctx.lineTo(sz * 0.85, 0);
        ctx.lineTo(0, sz * 1.25);
        ctx.lineTo(-sz * 0.85, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (ef.kind === 'float_text') {
        ctx.save();
        ctx.globalAlpha = alpha;
        var fy = ef.y - p * 26;
        ctx.font = '700 13px "PingFang SC", sans-serif';
        var tw = ctx.measureText(ef.text).width;
        var pw = Math.max(36, tw + 14);
        ctx.fillStyle = ef.bgColor || '#1E3A4C';
        roundRectPath(ctx, ef.x - pw * 0.5, fy - 12, pw, 22, 11);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ef.text, ef.x, fy - 1);
        ctx.restore();
      }
    }
  }

  function drawTwinBridges(ctx, bubbles, mat, twistAmount) {
    var byId = {};
    for (var i = 0; i < bubbles.length; i++) byId[bubbles[i].id] = bubbles[i];
    var drawn = {};
    for (var j = 0; j < bubbles.length; j++) {
      var a = bubbles[j];
      if (a.type !== 'twin_bubble' || !a.twinPartnerId || drawn[a.id]) continue;
      var b = byId[a.twinPartnerId];
      if (!b || (a.popped && b.popped)) continue;
      drawn[a.id] = true;
      drawn[b.id] = true;

      var ax = a.x + (twistAmount > 0 ? Math.sin((a.y - 434) * 0.012) * 18 * twistAmount : 0);
      var bx = b.x + (twistAmount > 0 ? Math.sin((b.y - 434) * 0.012) * 18 * twistAmount : 0);
      ctx.save();
      ctx.strokeStyle = mat.textDark ? 'rgba(255,255,255,0.62)' : 'rgba(255,255,255,0.46)';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax, a.y);
      ctx.lineTo(bx, b.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  function render(canvas, state, timeSec, pointerX, safeBounds) {
    if (!canvas || !state) return;
    var rect = canvas.getBoundingClientRect();
    var w = rect.width || STAGE_W;
    var h = rect.height || STAGE_H;
    var dpr = Math.min(root.devicePixelRatio || 1, 2);
    var targetW = Math.round(w * dpr);
    var targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var mat = (Data && Data.MATERIAL_MAP[state.materialId]) || (Data && Data.MATERIALS[0]);
    var themeId = (safeBounds && safeBounds.themeId) || 'sea_salt';
    var theme = (Data && Data.THEME_MAP && Data.THEME_MAP[themeId]) || (Data && Data.BACKDROP_THEMES && Data.BACKDROP_THEMES[0]);
    var deskCv = getDeskCanvas(theme, w, h);
    if (deskCv) {
      ctx.drawImage(deskCv, 0, 0, w, h);
    } else {
      ctx.fillStyle = theme.bgTop;
      ctx.fillRect(0, 0, w, h);
    }

    // 根据真实 DOM 安全区动态拟合舞台框（彻底防止真机刘海屏顶栏与画布文字重叠）
    var boxX = 10;
    var boxY = 118;
    var boxW = 373;
    var boxH = 590;
    var topPx = (safeBounds && typeof safeBounds.topPx === 'number') ? safeBounds.topPx : 112;
    var bottomPx = (safeBounds && typeof safeBounds.bottomPx === 'number') ? safeBounds.bottomPx : (h - 128);
    var availW = Math.max(240, w - 16);
    var availH = Math.max(260, bottomPx - topPx);

    var scale = Math.min(availW / boxW, availH / boxH);
    var offsetX = (w - boxW * scale) * 0.5 - boxX * scale;
    var offsetY = topPx + (availH - boxH * scale) * 0.5 - boxY * scale;
    lastViewport = { scale: scale, offsetX: offsetX, offsetY: offsetY, width: w, height: h };

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    if (shakeTimer > 0) {
      ctx.translate((Math.random() - 0.5) * shakeAmp, (Math.random() - 0.5) * shakeAmp);
    }

    var tearSlideY = 0;
    if (state.phase === 'TEARING') {
      if (state.tearProgress < 0.5) {
        tearSlideY = -(state.tearProgress * 2) * 620;
      } else {
        tearSlideY = (1 - (state.tearProgress - 0.5) * 2) * 600;
      }
    }

    ctx.save();
    ctx.translate(0, tearSlideY);

    var useDarkText = theme.textDark;

    // 顶部撕拉换卷齿孔带 (y: 118 ~ 146)：放大字号至 15px，保证真机清晰可读
    var cleared = state.remainingCount === 0;
    ctx.save();
    ctx.strokeStyle = cleared
      ? '#176B5E'
      : (useDarkText ? 'rgba(24,36,44,0.36)' : 'rgba(255,255,255,0.42)');
    ctx.lineWidth = cleared ? 2.2 : 1.4;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(18, 144);
    ctx.lineTo(375, 144);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = '700 15px "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillStyle = useDarkText ? '#18242C' : '#F5F8FA';
    ctx.fillText(mat.code + ' ' + mat.name, 16, 134);

    if (cleared) {
      ctx.fillStyle = '#176B5E';
      roundRectPath(ctx, 200, 117, 177, 24, 12);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 13px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('已捏平 · 点此换新卷', 288.5, 129);
    } else {
      ctx.textAlign = 'right';
      ctx.fillStyle = useDarkText ? '#273A47' : '#DCE7EF';
      ctx.fillText('下拉虚线换新卷', 377, 134);
    }
    ctx.restore();

    // 整幅圆角透明泡泡膜 (x: 12 ~ 381, y: 150 ~ 704)
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    roundRectPath(ctx, 15, 155, 369, 552, 22);
    ctx.fill();

    ctx.fillStyle = mat.sheetTint;
    ctx.strokeStyle = useDarkText ? 'rgba(255,255,255,0.74)' : 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, 12, 150, 369, 552, 22);
    ctx.fill();
    ctx.stroke();

    // 连续细腻光学微扫光（维持每帧像素轻柔变化，保证 iOS captureStream(30) 持续输出连续帧）
    ctx.save();
    roundRectPath(ctx, 12, 150, 369, 552, 22);
    ctx.clip();
    var sweepPos = ((timeSec * 0.14) % 1.4) - 0.2;
    var gx0 = 12 + sweepPos * 369 - 70;
    var gx1 = gx0 + 140;
    var sheen = ctx.createLinearGradient(gx0, 150, gx1, 702);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.5, useDarkText ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.07)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(12, 150, 369, 552);
    ctx.restore();

    // 左右热压封边细纹
    ctx.strokeStyle = useDarkText ? 'rgba(255,255,255,0.40)' : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(18, 157, 357, 538);

    var twistAmount = state.twistAmount || 0;
    if (twistAmount > 0.01) {
      ctx.save();
      roundRectPath(ctx, 12, 150, 369, 552, 22);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.28 * twistAmount).toFixed(2) + ')';
      ctx.lineWidth = 18;
      for (var band = -1; band <= 1; band++) {
        ctx.beginPath();
        ctx.moveTo(20 + band * 110, 140);
        ctx.lineTo(290 + band * 110, 710);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawTwinBridges(ctx, state.bubbles, mat, twistAmount);

    for (var bi = 0; bi < state.bubbles.length; bi++) {
      var b = state.bubbles[bi];
      var dx = twistAmount > 0 ? Math.sin((b.y - 434) * 0.012) * 18 * twistAmount : 0;
      drawBubble(ctx, b, mat, timeSec, pointerX, b.x + dx, b.y);
    }

    if (state.sessionPopped === 0 && state.phase !== 'TIMED_RESULT' && state.bubbles[17] && !state.bubbles[17].popped) {
      var centerB = state.bubbles[17];
      var pulse = (timeSec * 1.4) % 1;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.65 * (1 - pulse)).toFixed(2) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(centerB.x, centerB.y, centerB.radius + 4 + pulse * 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawEffectsLayer(ctx, timeSec);

    // 舞台顶部独立信息胶囊（30s 模式左侧独立显示得分，与顶部读秒完全拆分；右侧显示手速与剩余）
    if (state.mode === 'timed') {
      ctx.save();
      ctx.fillStyle = '#1E3A4C';
      roundRectPath(ctx, 22, 155, 114, 24, 12);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 12px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('得分 ' + (state.score || 0), 79, 167);
      ctx.restore();
    }

    ctx.save();
    ctx.fillStyle = 'rgba(255, 252, 247, 0.92)';
    ctx.strokeStyle = 'rgba(30, 58, 76, 0.18)';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, 224, 155, 146, 24, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#18242C';
    ctx.font = '700 12px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var badgeTxt = Number(state.currentCPS || 0).toFixed(0) + ' 泡/秒 · 剩 ' + state.remainingCount;
    ctx.fillText(badgeTxt, 297, 167);
    ctx.restore();

    ctx.restore();
    ctx.restore();
    ctx.restore();
  }

  function screenToLogical(clientX, clientY, canvas) {
    if (!canvas) return { lx: 0, ly: 0 };
    var rect = canvas.getBoundingClientRect();
    var lx = (clientX - rect.left - lastViewport.offsetX) / (lastViewport.scale || 1);
    var ly = (clientY - rect.top - lastViewport.offsetY) / (lastViewport.scale || 1);
    return { lx: lx, ly: ly };
  }

  function renderThumb(canvas, bubbleTypeDef, matDef) {
    if (!canvas || !bubbleTypeDef) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var w = canvas.width;
    var h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    var mat = matDef || (Data && Data.MATERIALS[0]);
    ctx.fillStyle = mat.bgColor;
    roundRectPath(ctx, 0, 0, w, h, 8);
    ctx.fill();

    var mock = {
      id: 'thumb',
      type: bubbleTypeDef.id,
      radius: Math.min(w, h) * 0.32,
      pressDepth: 0,
      seed: 99,
      foilPhase: 0.4,
      popped: false
    };
    drawBubble(ctx, mock, mat, 0.8, w * 0.5, w * 0.5, h * 0.5);
  }

  root.BubbleRenderer = {
    render: render,
    addPopEffects: addPopEffects,
    addTwistCompleteEffect: addTwistCompleteEffect,
    stepEffects: stepEffects,
    screenToLogical: screenToLogical,
    drawBubble: drawBubble,
    renderThumb: renderThumb
  };
})(typeof window !== 'undefined' ? window : globalThis);
