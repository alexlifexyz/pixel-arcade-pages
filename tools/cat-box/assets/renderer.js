(function (root) {
  'use strict';

  var App = (root.CatBoxApp = root.CatBoxApp || {});

  function roundRectPath(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function drawStage(ctx, w, h, box, theme, dangerRatio, time) {
    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, theme.bgTop);
    g.addColorStop(1, theme.bgBot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // 纸箱外框（圆润厚实猫箱）
    var pad = 8;
    ctx.save();
    roundRectPath(ctx, box.left - pad, box.top, (box.right - box.left) + pad * 2, (box.bottom - box.top) + pad, 20);
    ctx.fillStyle = theme.boxOuter;
    ctx.fill();

    // 纸箱内壁
    roundRectPath(ctx, box.left, box.top + 4, box.right - box.left, box.bottom - box.top - 4, 15);
    ctx.fillStyle = theme.boxFill;
    ctx.fill();
    ctx.strokeStyle = theme.boxBorder;
    ctx.lineWidth = 3.5;
    ctx.stroke();

    // 纸箱两侧可爱折耳装饰
    ctx.fillStyle = theme.boxOuter;
    ctx.strokeStyle = theme.boxBorder;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(box.left - pad, box.top + 10);
    ctx.lineTo(box.left - pad - 14, box.top + 26);
    ctx.lineTo(box.left - pad, box.top + 42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(box.right + pad, box.top + 10);
    ctx.lineTo(box.right + pad + 14, box.top + 26);
    ctx.lineTo(box.right + pad, box.top + 42);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 警戒虚线（纸箱口）
    ctx.save();
    var pulse = dangerRatio > 0 ? (0.45 + 0.55 * Math.abs(Math.sin(time * 9))) : 0.36;
    ctx.strokeStyle = dangerRatio > 0 ? theme.danger : theme.boxBorder;
    ctx.globalAlpha = pulse;
    ctx.lineWidth = dangerRatio > 0 ? 3 : 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(box.left + 6, box.dangerY);
    ctx.lineTo(box.right - 6, box.dangerY);
    ctx.stroke();
    ctx.restore();

    if (dangerRatio > 0.15) {
      ctx.fillStyle = 'rgba(255, 77, 109, 0.12)';
      ctx.fillRect(box.left + 2, box.top + 4, box.right - box.left - 4, box.dangerY - box.top - 4);
      ctx.fillStyle = theme.danger;
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('猫箱快满啦！', (box.left + box.right) * 0.5, box.dangerY - 8);
    }

    ctx.restore();
  }

  function drawCat(ctx, cat, time, isPreview) {
    var spec = App.Data.CATS[cat.lv] || App.Data.CATS[0];
    var r = cat.r;

    ctx.save();
    ctx.translate(cat.x, cat.y);
    ctx.rotate(cat.angle || 0);

    // 软体弹性形变（碰撞压扁与高频回弹）
    if (!isPreview) {
      var ang = cat.squishAngle || 0;
      ctx.rotate(ang);
      ctx.scale(cat.sx || 1, cat.sy || 1);
      ctx.rotate(-ang);
    }

    // 1. 软萌双猫耳（贴在头顶外侧）
    var earDist = r * 0.62;
    var earTop = -r * 1.12;
    for (var side = -1; side <= 1; side += 2) {
      ctx.fillStyle = spec.body;
      ctx.strokeStyle = spec.deep;
      ctx.lineWidth = Math.max(1.8, r * 0.045);
      ctx.beginPath();
      ctx.moveTo(side * (earDist - r * 0.28), -r * 0.65);
      ctx.quadraticCurveTo(side * (earDist + r * 0.12), earTop, side * (earDist + r * 0.28), -r * 0.36);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 粉嫩内耳
      ctx.fillStyle = spec.ear;
      ctx.beginPath();
      ctx.moveTo(side * (earDist - r * 0.16), -r * 0.64);
      ctx.quadraticCurveTo(side * (earDist + r * 0.08), earTop + r * 0.14, side * (earDist + r * 0.15), -r * 0.46);
      ctx.closePath();
      ctx.fill();
    }

    // 2. 圆润果冻猫身（径向渐变 + 轮廓）
    var g = ctx.createRadialGradient(-r * 0.28, -r * 0.32, r * 0.1, 0, 0, r * 1.12);
    g.addColorStop(0, spec.belly);
    g.addColorStop(0.62, spec.body);
    g.addColorStop(1, spec.deep);

    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // 3. 品种专属花纹（裁剪在猫身内）
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();

    if (spec.pattern === 'calico') {
      ctx.fillStyle = spec.spot;
      ctx.beginPath();
      ctx.ellipse(-r * 0.52, -r * 0.44, r * 0.48, r * 0.36, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = spec.spot2;
      ctx.beginPath();
      ctx.ellipse(r * 0.56, -r * 0.36, r * 0.42, r * 0.34, 0.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (spec.pattern === 'cow') {
      ctx.fillStyle = spec.spot;
      ctx.beginPath();
      ctx.ellipse(-r * 0.46, -r * 0.5, r * 0.52, r * 0.4, -0.2, 0, Math.PI * 2);
      ctx.ellipse(r * 0.5, -r * 0.48, r * 0.46, r * 0.36, 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (spec.pattern === 'stripe') {
      ctx.fillStyle = spec.spot;
      for (var st = -1; st <= 1; st++) {
        ctx.beginPath();
        ctx.ellipse(st * r * 0.22, -r * 0.72, r * 0.08, r * 0.28, st * 0.15, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.ellipse(-r * 0.85, 0, r * 0.22, r * 0.09, 0.2, 0, Math.PI * 2);
      ctx.ellipse(r * 0.85, 0, r * 0.22, r * 0.09, -0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (spec.pattern === 'mask') {
      ctx.fillStyle = spec.spot;
      ctx.globalAlpha = 0.62;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.54, r * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (spec.pattern === 'spot') {
      ctx.fillStyle = spec.spot;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.arc(0, -r * 0.72, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (spec.pattern === 'king') {
      // 招财红领结
      ctx.fillStyle = '#FF4757';
      ctx.fillRect(-r, r * 0.58, r * 2, r * 0.16);
      ctx.fillStyle = '#FFE066';
      ctx.beginPath();
      ctx.arc(0, r * 0.66, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
    }

    // 底部柔和反光 + 左上果冻水润高光
    ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.34, -r * 0.42, r * 0.22, r * 0.11, -0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 外圈清晰描边（让浅色猫在浅色纸箱里也能清晰区分）
    ctx.strokeStyle = spec.deep;
    ctx.lineWidth = Math.max(2, r * 0.048);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    // 4. 皇冠装饰（猫饼小皇冠 / 猫皇大金冠）
    if (spec.pattern === 'king' || spec.pattern === 'crown_mini') {
      var cw = spec.pattern === 'king' ? r * 0.46 : r * 0.34;
      var ch = spec.pattern === 'king' ? r * 0.34 : r * 0.24;
      ctx.fillStyle = '#FFD43B';
      ctx.strokeStyle = '#D98200';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-cw, -r * 0.86);
      ctx.lineTo(-cw * 1.15, -r * 0.86 - ch);
      ctx.lineTo(-cw * 0.4, -r * 0.86 - ch * 0.45);
      ctx.lineTo(0, -r * 0.86 - ch * 1.25);
      ctx.lineTo(cw * 0.4, -r * 0.86 - ch * 0.45);
      ctx.lineTo(cw * 1.15, -r * 0.86 - ch);
      ctx.lineTo(cw, -r * 0.86);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 5. 表情系统（眨眼、被挤扁 >_<、合成笑眼、快溢出汗颜）
    var eyeSep = r * 0.33;
    var eyeY = -r * 0.06;
    var ink = spec.eye || '#3D2636';
    var expr = cat.expr || 'idle';
    if (!isPreview && cat.pressure > 5 && expr === 'idle') expr = 'squished';

    // 粉嫩腮红
    ctx.fillStyle = 'rgba(255, 96, 144, 0.42)';
    ctx.beginPath();
    ctx.ellipse(-eyeSep - r * 0.14, eyeY + r * 0.18, r * 0.16, r * 0.09, 0, 0, Math.PI * 2);
    ctx.ellipse(eyeSep + r * 0.14, eyeY + r * 0.18, r * 0.16, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.8, r * 0.065);

    if (expr === 'happy') {
      ctx.beginPath();
      ctx.arc(-eyeSep, eyeY + r * 0.04, r * 0.12, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(eyeSep, eyeY + r * 0.04, r * 0.12, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else if (expr === 'squished') {
      var sz = r * 0.11;
      ctx.beginPath();
      ctx.moveTo(-eyeSep - sz, eyeY - sz * 0.7);
      ctx.lineTo(-eyeSep + sz * 0.5, eyeY);
      ctx.lineTo(-eyeSep - sz, eyeY + sz * 0.7);
      ctx.moveTo(eyeSep + sz, eyeY - sz * 0.7);
      ctx.lineTo(eyeSep - sz * 0.5, eyeY);
      ctx.lineTo(eyeSep + sz, eyeY + sz * 0.7);
      ctx.stroke();
    } else if (cat.blinking > 0 && !isPreview) {
      ctx.beginPath();
      ctx.moveTo(-eyeSep - r * 0.09, eyeY);
      ctx.lineTo(-eyeSep + r * 0.09, eyeY);
      ctx.moveTo(eyeSep - r * 0.09, eyeY);
      ctx.lineTo(eyeSep + r * 0.09, eyeY);
      ctx.stroke();
    } else {
      var er = Math.max(2.5, r * 0.115);
      ctx.beginPath();
      ctx.arc(-eyeSep, eyeY, er, 0, Math.PI * 2);
      ctx.arc(eyeSep, eyeY, er, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-eyeSep - er * 0.3, eyeY - er * 0.3, er * 0.38, 0, Math.PI * 2);
      ctx.arc(eyeSep - er * 0.3, eyeY - er * 0.3, er * 0.38, 0, Math.PI * 2);
      ctx.fill();
    }

    // 小粉鼻 + W 猫嘴
    ctx.fillStyle = '#FF7BA9';
    ctx.beginPath();
    ctx.ellipse(0, eyeY + r * 0.11, r * 0.065, r * 0.045, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = spec.lv === 3 ? '#FFE4A3' : '#4A2B3D';
    ctx.lineWidth = Math.max(1.6, r * 0.05);
    ctx.beginPath();
    ctx.moveTo(-r * 0.14, eyeY + r * 0.19);
    ctx.quadraticCurveTo(-r * 0.07, eyeY + r * 0.28, 0, eyeY + r * 0.2);
    ctx.quadraticCurveTo(r * 0.07, eyeY + r * 0.28, r * 0.14, eyeY + r * 0.19);
    ctx.stroke();

    // 两侧可爱小胡须（中大号猫显示）
    if (r >= 32) {
      ctx.strokeStyle = spec.lv === 3 ? 'rgba(255,255,255,0.45)' : 'rgba(90,55,70,0.42)';
      ctx.lineWidth = 1.5;
      for (var ws = -1; ws <= 1; ws += 2) {
        ctx.beginPath();
        ctx.moveTo(ws * r * 0.56, eyeY + r * 0.1);
        ctx.lineTo(ws * r * 0.82, eyeY + r * 0.05);
        ctx.moveTo(ws * r * 0.56, eyeY + r * 0.2);
        ctx.lineTo(ws * r * 0.8, eyeY + r * 0.24);
        ctx.stroke();
      }
    }

    // 快溢出蓝汗滴
    if (expr === 'sweat') {
      ctx.fillStyle = '#48DBFB';
      ctx.beginPath();
      ctx.moveTo(r * 0.55, -r * 0.45);
      ctx.quadraticCurveTo(r * 0.68, -r * 0.22, r * 0.55, -r * 0.16);
      ctx.quadraticCurveTo(r * 0.42, -r * 0.22, r * 0.55, -r * 0.45);
      ctx.fill();
    }

    ctx.restore();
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
        ctx.fillStyle = p.color || '#FFB8D2';
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function renderCertificateCard(canvas, score, bestScore, maxLv, mergeCount) {
    var ctx = canvas.getContext('2d');
    var scale = canvas.width / 360;
    var w = 360;
    var h = 490;
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#FFF6EC');
    g.addColorStop(1, '#FFE2F0');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#FF8AB4';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    ctx.fillStyle = '#C9386B';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('软猫装箱子 · 撸猫认证证书', w * 0.5, 50);

    var title = App.Data.getTitleByMaxLv(maxLv);
    ctx.fillStyle = '#9A5B73';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('称号：' + title, w * 0.5, 76);

    // 居中绘制本局最高等级软猫大头照
    var spec = App.Data.CATS[maxLv] || App.Data.CATS[0];
    drawCat(ctx, { lv: maxLv, x: w * 0.5, y: 184, r: 64, angle: 0, expr: 'happy' }, 1, true);

    ctx.fillStyle = '#4A2538';
    ctx.font = 'bold 25px sans-serif';
    ctx.fillText('最高合出：' + spec.name, w * 0.5, 286);

    ctx.fillStyle = '#7D4E65';
    ctx.font = '14px sans-serif';
    ctx.fillText(spec.desc, w * 0.5, 312);

    var rows = [
      { label: '本局得分', val: score + ' 分', color: '#FF5C8D' },
      { label: '历史最高', val: Math.max(score, bestScore) + ' 分', color: '#E07B00' },
      { label: '合成次数', val: mergeCount + ' 次', color: '#22B560' }
    ];
    for (var i = 0; i < rows.length; i++) {
      var ry = 354 + i * 34;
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
    ctx.fillText('Alex 游戏百宝箱 · 一起来云撸猫', w * 0.5, h - 24);
    ctx.restore();
  }

  function renderRankCard(canvas, periodLabel, myRankObj, topList, bestScore, maxLv) {
    var ctx = canvas.getContext('2d');
    var scale = canvas.width / 360;
    var w = 360;
    var h = 490;
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#FFF5EC');
    g.addColorStop(1, '#FFE0F0');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#FF8AB4';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    ctx.fillStyle = '#C9386B';
    ctx.font = 'bold 23px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('软猫装箱子 · ' + periodLabel, w * 0.5, 48);

    var rankText = (myRankObj && myRankObj.rank) ? ('第 ' + myRankObj.rank + ' 名') : '新晋上榜';
    ctx.fillStyle = '#E06810';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('我的排名：' + rankText + '  |  最高 ' + bestScore + ' 分', w * 0.5, 76);

    // 居中最高猫咪头像
    drawCat(ctx, { lv: maxLv || 0, x: w * 0.5, y: 146, r: 44, angle: 0, expr: 'happy' }, 1, true);

    // 前 5 名榜单卡片
    var shown = (topList || []).slice(0, 5);
    for (var i = 0; i < 5; i++) {
      var ry = 228 + i * 42;
      ctx.fillStyle = i === 0 ? '#FFF6DB' : '#FFFFFF';
      roundRectPath(ctx, 28, ry - 22, w - 56, 34, 10);
      ctx.fill();
      var item = shown[i];
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = i < 3 ? '#E05A2B' : '#7D4E65';
      ctx.fillText('NO.' + (i + 1), 40, ry);
      ctx.fillStyle = '#4A2538';
      var nick = item ? String(item.nickname || '撸猫达人').slice(0, 11) : '虚位以待';
      ctx.fillText(nick, 92, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#FF4D88';
      ctx.fillText(item ? (item.score + ' 分') : '--', w - 40, ry);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#B47692';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('Alex 游戏百宝箱 · 快来挑战我的猫箱排名', w * 0.5, h - 24);
    ctx.restore();
  }

  App.Renderer = {
    drawStage: drawStage,
    drawCat: drawCat,
    drawParticles: drawParticles,
    renderCertificateCard: renderCertificateCard,
    renderRankCard: renderRankCard
  };
})(window);
