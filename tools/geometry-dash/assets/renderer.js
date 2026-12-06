(function (root) {
  'use strict';

  var App = (root.GeoDashApp = root.GeoDashApp || {});

  function renderFrame(ctx, w, h, engine) {
    if (!ctx || !engine) return;
    var lvl = engine.getLevel();
    var player = engine.getPlayer();
    var objs = engine.getObjects();
    var particles = engine.getParticles();
    var trail = engine.getTrail();
    var checkpoints = engine.getCheckpoints();
    var pulse = App.Audio ? App.Audio.getBeatPulse() : 0;
    var shake = engine.getShake();

    ctx.save();
    if (shake > 0) {
      var amp = shake * 22;
      ctx.translate((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp);
    }

    // 1. 背景渐变与节拍脉冲
    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, lvl.bgTop);
    grad.addColorStop(1, lvl.bgBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    if (pulse > 0.05) {
      ctx.fillStyle = lvl.accent;
      ctx.globalAlpha = pulse * 0.11;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }

    // 世界视口比例计算：保证竖屏和横屏都清晰
    var worldCeil = App.Physics.CEIL_Y; // 340
    var groundScreenY = Math.round(h * 0.72);
    var availPlayH = Math.max(220, groundScreenY - Math.round(h * 0.18));
    var scale = Math.min(w / 460, availPlayH / worldCeil);
    scale = Math.max(0.75, Math.min(1.45, scale));

    var camX = player.x - w * 0.24 / scale;

    function toSX(wx) {
      return (wx - camX) * scale;
    }
    function toSY(wy) {
      return groundScreenY - wy * scale;
    }

    // 2. 视差几何背景网格
    ctx.strokeStyle = lvl.accent;
    ctx.globalAlpha = 0.10 + pulse * 0.08;
    ctx.lineWidth = 1;
    var gridSize = 64 * scale;
    var offX = -((camX * 0.28 * scale) % gridSize);
    for (var gx = offX; gx < w; gx += gridSize) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, groundScreenY);
      ctx.stroke();
    }
    for (var gy = groundScreenY; gy > 0; gy -= gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 天花板线
    var ceilScreenY = toSY(worldCeil);
    ctx.fillStyle = lvl.ground;
    ctx.fillRect(0, 0, w, Math.max(0, ceilScreenY));
    ctx.strokeStyle = lvl.accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, ceilScreenY);
    ctx.lineTo(w, ceilScreenY);
    ctx.stroke();

    // 3. 地面与滚动发光网格
    ctx.fillStyle = lvl.ground;
    ctx.fillRect(0, groundScreenY, w, h - groundScreenY);
    ctx.strokeStyle = lvl.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, groundScreenY);
    ctx.lineTo(w, groundScreenY);
    ctx.stroke();

    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 1.5;
    var gTile = 44 * scale;
    var gOff = -((camX * scale) % gTile);
    for (var tx = gOff; tx < w; tx += gTile) {
      ctx.beginPath();
      ctx.moveTo(tx, groundScreenY);
      ctx.lineTo(tx - 24, h);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 4. 练习检查点绿旗
    for (var c = 0; c < checkpoints.length; c++) {
      var cp = checkpoints[c];
      var cx = toSX(cp.x);
      if (cx < -30 || cx > w + 30) continue;
      var cy = toSY(cp.y);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx, cy - 34 * scale);
      ctx.stroke();
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 34 * scale);
      ctx.lineTo(cx + 16 * scale, cy - 27 * scale);
      ctx.lineTo(cx, cy - 20 * scale);
      ctx.closePath();
      ctx.fill();
    }

    // 5. 障碍与机关绘制
    for (var i = 0; i < objs.length; i++) {
      var o = objs[i];
      var sx = toSX(o.x);
      var sw = (o.w || 34) * scale;
      if (sx + sw < -60 || sx > w + 60) continue;

      if (o.type === 'spike') {
        var syBase = toSY(o.y);
        var sh = o.h * scale;
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx + 1, syBase);
        ctx.lineTo(sx + sw * 0.5, syBase - sh);
        ctx.lineTo(sx + sw - 1, syBase);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = lvl.accent;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.moveTo(sx + sw * 0.28, syBase - 3);
        ctx.lineTo(sx + sw * 0.5, syBase - sh * 0.62);
        ctx.lineTo(sx + sw * 0.72, syBase - 3);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (o.type === 'cspike') {
        var csyTop = toSY(o.y + o.h);
        var csh = o.h * scale;
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx + 1, csyTop);
        ctx.lineTo(sx + sw * 0.5, csyTop + csh);
        ctx.lineTo(sx + sw - 1, csyTop);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (o.type === 'block') {
        var byTop = toSY(o.y + o.h);
        var bh = o.h * scale;
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(sx, byTop, sw, bh);
        ctx.strokeStyle = lvl.accent;
        ctx.lineWidth = 2.2;
        ctx.strokeRect(sx, byTop, sw, bh);
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx + 4, byTop + 4, Math.max(2, sw - 8), Math.max(2, bh - 8));
      } else if (o.type === 'pad-yellow' || o.type === 'pad-blue') {
        var pyBase = toSY(o.y);
        var ph = o.h * scale;
        var pColor = o.type === 'pad-blue' ? '#38bdf8' : '#facc15';
        ctx.fillStyle = pColor;
        ctx.beginPath();
        ctx.arc(sx + sw * 0.5, pyBase, sw * 0.45, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx + 4, pyBase - ph * 0.4, sw - 8, 3);
      } else if (o.type === 'orb-yellow' || o.type === 'orb-blue') {
        var oy = toSY(o.y);
        var or = o.r * scale * (1 + pulse * 0.14);
        var oColor = o.type === 'orb-blue' ? '#38bdf8' : '#facc15';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, oy, or + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = oColor;
        ctx.beginPath();
        ctx.arc(sx, oy, or * 0.72, 0, Math.PI * 2);
        ctx.fill();
      } else if (o.type === 'portal-ship' || o.type === 'portal-cube' || o.type === 'portal-flip') {
        var pTop = toSY(worldCeil);
        var pH = (worldCeil) * scale;
        var ptColor = o.type === 'portal-ship' ? '#f472b6' : (o.type === 'portal-flip' ? '#38bdf8' : '#4ade80');
        ctx.save();
        ctx.strokeStyle = ptColor;
        ctx.lineWidth = 3.5;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.ellipse(sx + sw * 0.5, pTop + pH * 0.5, sw * 0.42, pH * 0.46, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = ptColor;
        ctx.globalAlpha = 0.14;
        ctx.fill();
        ctx.restore();
      }
    }

    // 6. 玩家拖尾
    for (var tr = 0; tr < trail.length; tr++) {
      var tp = trail[tr];
      ctx.fillStyle = lvl.accent;
      ctx.globalAlpha = (tp.life / 0.25) * 0.45;
      var ts = 12 * scale * (tp.life / 0.25);
      ctx.fillRect(toSX(tp.x) - ts * 0.5, toSY(tp.y) - ts * 0.5, ts, ts);
    }
    ctx.globalAlpha = 1;

    // 7. 玩家方块 / 飞船绘制
    if (engine.getState() !== 'dead') {
      var size = App.Physics.CUBE_SIZE * scale;
      var pxCenter = toSX(player.x) + size * 0.5;
      var pyCenter = toSY(player.y) - size * 0.5;

      ctx.save();
      ctx.translate(pxCenter, pyCenter);
      ctx.rotate(player.rot);

      if (player.mode === 'ship') {
        // 飞船外壳 + 小方块驾驶员
        ctx.fillStyle = lvl.accent;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-size * 0.65, size * 0.22);
        ctx.lineTo(size * 0.68, size * 0.05);
        ctx.lineTo(size * 0.35, size * 0.42);
        ctx.lineTo(-size * 0.5, size * 0.42);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fde047';
        ctx.fillRect(-size * 0.24, -size * 0.34, size * 0.48, size * 0.48);
        ctx.strokeRect(-size * 0.24, -size * 0.34, size * 0.48, size * 0.48);
      } else {
        // 经典几何方块（双色霓虹 + 酷炫几何脸）
        ctx.fillStyle = lvl.accent;
        ctx.fillRect(-size * 0.5, -size * 0.5, size, size);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(-size * 0.5, -size * 0.5, size, size);

        // 内框与眼睛
        ctx.fillStyle = '#0f172a';
        var eyeS = size * 0.18;
        ctx.fillRect(-size * 0.26, -size * 0.2, eyeS, eyeS);
        ctx.fillRect(size * 0.08, -size * 0.2, eyeS, eyeS);
        ctx.fillRect(-size * 0.24, size * 0.1, size * 0.48, size * 0.14);
      }
      ctx.restore();
    }

    // 8. 粒子特效
    for (var pt = 0; pt < particles.length; pt++) {
      var part = particles[pt];
      ctx.fillStyle = part.color;
      ctx.globalAlpha = Math.max(0, part.life / part.maxLife);
      var ps = part.size * scale;
      ctx.fillRect(toSX(part.x) - ps * 0.5, toSY(part.y) - ps * 0.5, ps, ps);
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  function buildResultCardDataUrl(info) {
    var c = document.createElement('canvas');
    c.width = 720;
    c.height = 960;
    var ctx = c.getContext('2d');

    var grad = ctx.createLinearGradient(0, 0, 0, 960);
    grad.addColorStop(0, '#07142b');
    grad.addColorStop(0.55, '#0f294a');
    grad.addColorStop(1, '#050b18');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 720, 960);

    // 装饰网格
    ctx.strokeStyle = 'rgba(56,189,248,0.12)';
    ctx.lineWidth = 1;
    for (var x = 0; x <= 720; x += 48) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 960); ctx.stroke();
    }
    for (var y = 0; y <= 960; y += 48) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(720, y); ctx.stroke();
    }

    // 外金/青框
    ctx.strokeStyle = info.accent || '#38bdf8';
    ctx.lineWidth = 6;
    ctx.strokeRect(24, 24, 672, 912);

    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 34px PingFang SC, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('霓虹方块冲刺', 360, 108);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '24px PingFang SC, sans-serif';
    ctx.fillText((info.levelName || '霓虹序曲') + ' · 战绩挑战卡', 360, 152);

    // 中间大几何方块图标
    ctx.save();
    ctx.translate(360, 320);
    ctx.rotate(-0.18);
    ctx.fillStyle = info.accent || '#38bdf8';
    ctx.fillRect(-72, -72, 144, 144);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 7;
    ctx.strokeRect(-72, -72, 144, 144);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-38, -28, 24, 24);
    ctx.fillRect(14, -28, 24, 24);
    ctx.fillRect(-36, 18, 72, 18);
    ctx.restore();

    // 进度数字
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 92px PingFang SC, sans-serif';
    var mainMetric = info.isEndless ? (info.dist + 'm') : (info.pct + '%');
    ctx.fillText(mainMetric, 360, 520);

    var rank = App.getRankTitle(info.pct || 0);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 34px PingFang SC, sans-serif';
    ctx.fillText(info.won ? '完美通关 · 100%' : rank.name, 360, 585);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '24px PingFang SC, sans-serif';
    ctx.fillText('本轮尝试次数：第 ' + (info.attempts || 1) + ' 次', 360, 645);
    ctx.fillText(rank.sub, 360, 692);

    ctx.fillStyle = 'rgba(56,189,248,0.16)';
    ctx.fillRect(68, 760, 584, 92);
    ctx.fillStyle = '#bae6fd';
    ctx.font = 'bold 26px PingFang SC, sans-serif';
    ctx.fillText('摸鱼解压实验室 · 踩着电音冲向终点', 360, 816);

    return c.toDataURL('image/png');
  }

  App.Renderer = {
    renderFrame: renderFrame,
    buildResultCardDataUrl: buildResultCardDataUrl
  };
})(typeof window !== 'undefined' ? window : globalThis);
