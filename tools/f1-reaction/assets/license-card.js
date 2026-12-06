(function (root) {
  'use strict';

  var CARD_W = 720;
  var CARD_H = 960;

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, r);
    } else {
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
  }

  function drawCarbonBg(ctx, w, h) {
    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#131723');
    grad.addColorStop(0.45, '#0B0E16');
    grad.addColorStop(1, '#06070B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 碳纤维斜纹编织纹理
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.028)';
    ctx.lineWidth = 1;
    var step = 10;
    for (var x = -h; x < w + h; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + h, h);
      ctx.stroke();
    }
    ctx.restore();

    // 顶部围场红色氛围光晕
    var glow = ctx.createRadialGradient(w * 0.5, 220, 30, w * 0.5, 220, 380);
    glow.addColorStop(0, 'rgba(255, 30, 39, 0.18)');
    glow.addColorStop(0.6, 'rgba(255, 212, 59, 0.05)');
    glow.addColorStop(1, 'rgba(255, 30, 39, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
  }

  function drawFrames(ctx, w, h) {
    ctx.save();
    var pad = 24;
    ctx.strokeStyle = 'rgba(255, 212, 59, 0.50)';
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);

    ctx.strokeStyle = 'rgba(255, 30, 39, 0.72)';
    ctx.lineWidth = 1;
    ctx.strokeRect(pad + 6, pad + 6, w - pad * 2 - 12, h - pad * 2 - 12);

    var cornerSize = 18;
    ctx.fillStyle = '#FF1E27';
    var corners = [
      [pad, pad, pad + cornerSize, pad, pad, pad + cornerSize],
      [w - pad, pad, w - pad - cornerSize, pad, w - pad, pad + cornerSize],
      [pad, h - pad, pad + cornerSize, h - pad, pad, h - pad - cornerSize],
      [w - pad, h - pad, w - pad - cornerSize, h - pad, w - pad, h - pad - cornerSize]
    ];
    for (var i = 0; i < corners.length; i++) {
      var c = corners[i];
      ctx.beginPath();
      ctx.moveTo(c[0], c[1]);
      ctx.lineTo(c[2], c[3]);
      ctx.lineTo(c[4], c[5]);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawMiniLights(ctx, cx, cy, litCount) {
    var lightCount = 5;
    var spacing = 56;
    var startX = cx - ((lightCount - 1) * spacing) / 2;
    ctx.save();

    // 横梁
    ctx.fillStyle = '#202534';
    ctx.fillRect(startX - 28, cy - 30, (lightCount - 1) * spacing + 56, 7);

    for (var i = 0; i < lightCount; i++) {
      var x = startX + i * spacing;
      ctx.fillStyle = '#181C26';
      ctx.fillRect(x - 16, cy - 22, 32, 46);
      ctx.strokeStyle = '#31384C';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x - 16, cy - 22, 32, 46);

      var lit = i < (litCount || 0);
      for (var k = -1; k <= 1; k += 2) {
        var y = cy + 1 + k * 10.5;
        if (lit) {
          var rg = ctx.createRadialGradient(x, y, 2, x, y, 16);
          rg.addColorStop(0, 'rgba(255, 30, 39, 0.78)');
          rg.addColorStop(1, 'rgba(255, 30, 39, 0)');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(x, y, 16, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(x, y, 7.2, 0, Math.PI * 2);
        ctx.fillStyle = lit ? '#FF1E27' : '#2D0E12';
        ctx.fill();
        if (lit) {
          ctx.beginPath();
          ctx.arc(x - 2, y - 2, 2.5, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.fill();
        }
      }
    }

    if (!litCount) {
      var greenGlow = ctx.createRadialGradient(cx, cy, 10, cx, cy, 185);
      greenGlow.addColorStop(0, 'rgba(0, 245, 160, 0.36)');
      greenGlow.addColorStop(1, 'rgba(0, 245, 160, 0)');
      ctx.fillStyle = greenGlow;
      ctx.fillRect(cx - 210, cy - 40, 420, 82);
    }
    ctx.restore();
  }

  function drawTextCentered(ctx, text, x, y, font, color) {
    ctx.save();
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  function writeTempDataUrl(mt, dataUrl, suffix) {
    return new Promise(function (resolve, reject) {
      if (!mt || typeof mt.writeTempFile !== 'function') {
        reject(new Error('no-writeTempFile'));
        return;
      }
      var done = false;
      var ok = function (r) { if (!done) { done = true; resolve(r); } };
      var fail = function (e) { if (!done) { done = true; reject(e); } };
      try {
        var ret = mt.writeTempFile({
          data: dataUrl,
          suffix: suffix || '.png',
          success: ok,
          fail: fail
        });
        if (ret && typeof ret.then === 'function') {
          ret.then(ok, fail);
        }
      } catch (e) {
        fail(e);
      }
    });
  }

  function cleanupTemp(mt, filePath) {
    if (!mt || !filePath || typeof mt.removeTempFile !== 'function') return;
    try { mt.removeTempFile({ filePath: filePath }); } catch (e) {}
  }

  function downloadDataUrl(url, filename) {
    var a = document.createElement('a');
    a.download = filename || 'f1-reaction-license.png';
    a.href = url;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  var F1LicenseCard = {
    generateCard: function (data) {
      return new Promise(function (resolve) {
        var canvas = document.createElement('canvas');
        canvas.width = CARD_W;
        canvas.height = CARD_H;
        var ctx = canvas.getContext('2d');

        data = data || {};
        var isSeries = data.mode === 'series';
        var scoreMs = data.scoreMs || 178;
        var scoreSec = (scoreMs / 1000).toFixed(3);
        var tier = data.tier || (root.F1Config && root.F1Config.tiers[1]) || {
          title: '职业车手级',
          badge: 'PRO DRIVER',
          color: '#00F5A0',
          glow: 'rgba(0, 245, 160, 0.5)',
          quip: '离合释放干脆利落，标准排位赛前排发车反应水准'
        };
        var beatPercent = data.beatPercent || '98.5%';
        var seriesList = data.seriesList || [];
        var avgMs = data.avgMs || scoreMs;
        var stability = data.stability || { grade: 'S', title: '精密发车机器' };
        var controlLabel = data.controlMode === 'tap' ? '极速拍停' : '弹射起步';
        var ghostSummary = data.ghostSummary || '';
        var driverNick = data.nickname || '围场挑战者';
        var myRankNum = data.rank || 0;

        drawCarbonBg(ctx, CARD_W, CARD_H);
        drawFrames(ctx, CARD_W, CARD_H);

        // 顶部铭牌
        ctx.save();
        ctx.fillStyle = '#FF1E27';
        roundRectPath(ctx, 54, 46, 176, 28, 6);
        ctx.fill();
        drawTextCentered(ctx, 'FIA SUPER LICENSE', 142, 60, '800 13px PingFang SC, sans-serif', '#FFFFFF');

        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.font = '600 12px PingFang SC, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText('NO. F1-2026-XHS · ' + controlLabel, CARD_W - 54, 64);

        drawTextCentered(ctx, '超级车手发车反应执照', CARD_W * 0.5, 112, '800 30px PingFang SC, sans-serif', '#FFFFFF');
        drawTextCentered(
          ctx,
          driverNick + ' · ' + (isSeries ? '5 连发稳定度排位认证' : '单次极限冲刺测定') + (myRankNum > 0 ? (' · 当前第 ' + myRankNum + ' 名') : ''),
          CARD_W * 0.5,
          148,
          '600 14px PingFang SC, sans-serif',
          'rgba(255, 212, 59, 0.88)'
        );
        ctx.restore();

        // 微缩发车灯（灭灯绿光）
        drawMiniLights(ctx, CARD_W * 0.5, 202, 0);

        // 核心战绩面板
        ctx.save();
        var cardY = 248;
        var cardH = 408;
        ctx.fillStyle = 'rgba(18, 23, 36, 0.85)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1.5;
        roundRectPath(ctx, 52, cardY, CARD_W - 104, cardH, 18);
        ctx.fill();
        ctx.stroke();

        var modeLabel = isSeries ? '5 连发平均发车反应时间' : '五灯全灭极速反应时间';
        drawTextCentered(ctx, modeLabel, CARD_W * 0.5, cardY + 38, '600 16px PingFang SC, sans-serif', '#FFD43B');

        var numStr = isSeries ? (avgMs / 1000).toFixed(3) : scoreSec;
        ctx.font = '900 92px PingFang SC, -apple-system, sans-serif';
        ctx.fillStyle = tier.color || '#00F5A0';
        ctx.textAlign = 'center';
        ctx.shadowColor = tier.glow || 'rgba(0, 245, 160, 0.5)';
        ctx.shadowBlur = 26;
        ctx.fillText(numStr, CARD_W * 0.5 - 24, cardY + 134);

        ctx.shadowBlur = 0;
        ctx.font = '800 28px PingFang SC, sans-serif';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.fillText('s', CARD_W * 0.5 + 148, cardY + 134);

        // 段位框
        var badgeY = cardY + 188;
        roundRectPath(ctx, CARD_W * 0.5 - 165, badgeY - 20, 330, 40, 20);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.fill();
        ctx.strokeStyle = tier.color || '#00F5A0';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        drawTextCentered(ctx, tier.title + ' · ' + (tier.badge || ''), CARD_W * 0.5, badgeY, '700 17px PingFang SC, sans-serif', tier.color || '#00F5A0');

        // 冠军幽灵车直道对决横条
        var duelY = cardY + 244;
        roundRectPath(ctx, 84, duelY - 22, CARD_W - 168, 44, 12);
        ctx.fillStyle = 'rgba(255, 212, 59, 0.10)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 212, 59, 0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
        var duelLine = ghostSummary || ('击败全国 ' + beatPercent + ' 的围场挑战者');
        drawTextCentered(ctx, duelLine, CARD_W * 0.5, duelY, '700 16px PingFang SC, sans-serif', '#FFFFFF');

        // 细节区
        if (isSeries && seriesList && seriesList.length > 0) {
          drawTextCentered(
            ctx,
            '五轮节奏: ' + seriesList.map(function (s) { return (s / 1000).toFixed(3) + 's'; }).join(' | '),
            CARD_W * 0.5,
            cardY + 306,
            '500 14px PingFang SC, sans-serif',
            'rgba(255, 255, 255, 0.72)'
          );
          drawTextCentered(
            ctx,
            '稳定度认证: ' + stability.grade + ' 级 (' + stability.title + ') · 超越全国 ' + beatPercent,
            CARD_W * 0.5,
            cardY + 346,
            '700 16px PingFang SC, sans-serif',
            '#FFD43B'
          );
        } else {
          drawTextCentered(ctx, '超越全国 ' + beatPercent + ' 的车手挑战者', CARD_W * 0.5, cardY + 306, '700 16px PingFang SC, sans-serif', '#FFD43B');
          drawTextCentered(ctx, '"' + (tier.quip || '') + '"', CARD_W * 0.5, cardY + 348, '500 14px PingFang SC, sans-serif', 'rgba(255, 255, 255, 0.78)');
        }
        ctx.restore();

        // 认证公章与说明
        var stampY = 696;
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 30, 39, 0.65)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(146, stampY + 42, 46, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 212, 59, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(146, stampY + 42, 39, 0, Math.PI * 2);
        ctx.stroke();

        drawTextCentered(ctx, 'ALEX RACING', 146, stampY + 35, '800 10.5px PingFang SC, sans-serif', '#FF4D6D');
        drawTextCentered(ctx, 'TELEMETRY', 146, stampY + 51, '700 10px PingFang SC, sans-serif', '#FFD43B');

        ctx.textAlign = 'left';
        ctx.font = '700 16px PingFang SC, sans-serif';
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText('F1 围场座舱反应认证标准', 216, stampY + 24);

        ctx.font = '400 13px PingFang SC, sans-serif';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
        ctx.fillText('0.85s 五灯步进 + 随机熄灭 + 冠军幽灵车直道实测', 216, stampY + 48);
        ctx.fillText('小红书搜索「F1 极速发车反应」随时来战', 216, stampY + 70);
        ctx.restore();

        // 底部品牌署名
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(52, 826);
        ctx.lineTo(CARD_W - 52, 826);
        ctx.stroke();

        drawTextCentered(ctx, 'Alex 游戏百宝箱 · 围场极速挑战', CARD_W * 0.5, 864, '800 21px PingFang SC, sans-serif', '#FFD43B');
        drawTextCentered(ctx, '#小红书小工具 #Alex游戏百宝箱 #F1极速发车反应', CARD_W * 0.5, 898, '500 13.5px PingFang SC, sans-serif', 'rgba(255, 255, 255, 0.52)');
        ctx.restore();

        resolve(canvas.toDataURL('image/png'));
      });
    },

    generateRankPoster: function (opts) {
      opts = opts || {};
      var canvas = document.createElement('canvas');
      canvas.width = CARD_W;
      canvas.height = CARD_H;
      var ctx = canvas.getContext('2d');

      var periodTitle = opts.periodTitle || '今日围场极速榜';
      var boardLabel = opts.board === 2 ? '5 连发排位均值榜' : '单次极速发车榜';
      var myRank = opts.myRank || { rank: 1, ms: 185, nickname: '我（当前车手）' };
      var rows = opts.list || [];

      drawCarbonBg(ctx, CARD_W, CARD_H);
      drawFrames(ctx, CARD_W, CARD_H);

      ctx.save();
      ctx.fillStyle = '#FF1E27';
      roundRectPath(ctx, 54, 46, 150, 28, 6);
      ctx.fill();
      drawTextCentered(ctx, 'PADDOCK RANKING', 129, 60, '800 12px PingFang SC, sans-serif', '#FFFFFF');

      drawTextCentered(ctx, periodTitle, CARD_W * 0.5, 114, '900 34px PingFang SC, sans-serif', '#FFFFFF');
      drawTextCentered(ctx, boardLabel + ' · 真实毫秒极速对决', CARD_W * 0.5, 152, '600 15px PingFang SC, sans-serif', '#FFD43B');

      // 我的排名高亮横幅
      roundRectPath(ctx, 52, 186, CARD_W - 104, 112, 18);
      ctx.fillStyle = 'rgba(255, 30, 39, 0.14)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 212, 59, 0.65)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      drawTextCentered(
        ctx,
        (myRank.nickname || '我') + ' · 当前第 ' + (myRank.rank || 1) + ' 名',
        CARD_W * 0.5,
        220,
        '700 18px PingFang SC, sans-serif',
        '#FFFFFF'
      );
      var myMsText = myRank.ms > 0 ? ((myRank.ms / 1000).toFixed(3) + ' s') : '--';
      drawTextCentered(ctx, myMsText, CARD_W * 0.5, 266, '900 44px PingFang SC, sans-serif', '#00F5A0');

      // 前 8 名榜单列表
      var listTop = 326;
      var rowH = 56;
      var maxRows = Math.min(8, rows.length);
      for (var i = 0; i < maxRows; i++) {
        var r = rows[i];
        var ry = listTop + i * rowH;
        roundRectPath(ctx, 52, ry, CARD_W - 104, rowH - 8, 12);
        ctx.fillStyle = r.isMe ? 'rgba(0, 245, 160, 0.14)' : 'rgba(255, 255, 255, 0.045)';
        ctx.fill();
        ctx.strokeStyle = r.isMe ? 'rgba(0, 245, 160, 0.55)' : 'rgba(255, 255, 255, 0.08)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = '900 18px PingFang SC, sans-serif';
        ctx.fillStyle = i === 0 ? '#FFD43B' : i === 1 ? '#E2E8F0' : i === 2 ? '#FB923C' : 'rgba(255,255,255,0.65)';
        ctx.fillText('NO.' + r.rank, 72, ry + 24);

        ctx.font = r.isMe ? '700 17px PingFang SC, sans-serif' : '500 16px PingFang SC, sans-serif';
        ctx.fillStyle = '#FFFFFF';
        var nickStr = String(r.nickname || '车手').slice(0, 12) + (r.isMe ? ' (我)' : '');
        ctx.fillText(nickStr, 152, ry + 24);

        ctx.textAlign = 'right';
        ctx.font = '800 19px PingFang SC, sans-serif';
        ctx.fillStyle = i === 0 ? '#FFD43B' : '#00F5A0';
        ctx.fillText((r.ms / 1000).toFixed(3) + ' s', CARD_W - 72, ry + 24);
      }

      if (maxRows === 0) {
        drawTextCentered(ctx, '首轮挑战即刻登顶围场排行榜', CARD_W * 0.5, 480, '600 18px PingFang SC, sans-serif', 'rgba(255,255,255,0.65)');
      }

      // 底部品牌
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(52, 826);
      ctx.lineTo(CARD_W - 52, 826);
      ctx.stroke();

      drawTextCentered(ctx, 'Alex 游戏百宝箱 · F1 极速发车反应', CARD_W * 0.5, 864, '800 21px PingFang SC, sans-serif', '#FFD43B');
      drawTextCentered(ctx, '#小红书小工具 #Alex游戏百宝箱 #F1极速发车反应', CARD_W * 0.5, 898, '500 13.5px PingFang SC, sans-serif', 'rgba(255, 255, 255, 0.52)');
      ctx.restore();

      return canvas.toDataURL('image/png');
    },

    saveImage: function (dataUrl, callback, filename) {
      if (!dataUrl) {
        if (callback) callback(false, '战绩图生成失败');
        return;
      }

      var onSaved = function () {
        if (root.F1FollowNudge && typeof root.F1FollowNudge.showMenuGuide === 'function') {
          root.F1FollowNudge.showMenuGuide(
            '高清战绩卡已保存相册',
            '1. 点击右上角「···」\n2. 点作者旁「关注」进主页畅玩 200+ 经典合集'
          );
        }
        if (callback) callback(true, '已保存到手机相册');
      };

      var mt = root.xhs && root.xhs.miniTool;
      if (mt && typeof mt.saveImageToPhotosAlbum === 'function') {
        if (typeof mt.writeTempFile === 'function') {
          var tmpPath = '';
          writeTempDataUrl(mt, dataUrl, '.png').then(function (r) {
            tmpPath = (r && (r.filePath || r.tempFilePath)) || '';
            if (!tmpPath) throw new Error('no-temp');
            return new Promise(function (resolve, reject) {
              var ret = mt.saveImageToPhotosAlbum({
                filePath: tmpPath,
                success: resolve,
                fail: reject
              });
              if (ret && typeof ret.then === 'function') ret.then(resolve, reject);
            });
          }).then(function () {
            cleanupTemp(mt, tmpPath);
            onSaved();
          }).catch(function () {
            if (tmpPath) cleanupTemp(mt, tmpPath);
            try {
              var ret2 = mt.saveImageToPhotosAlbum({
                filePath: dataUrl,
                success: onSaved,
                fail: function () {
                  try { downloadDataUrl(dataUrl, filename); onSaved(); } catch (e) {
                    if (callback) callback(false, '保存失败，可直接手机截屏');
                  }
                }
              });
              if (ret2 && typeof ret2.then === 'function') {
                ret2.then(onSaved, function () {
                  if (callback) callback(false, '保存失败，可直接手机截屏');
                });
              }
            } catch (e) {
              if (callback) callback(false, '保存失败，可直接手机截屏');
            }
          });
          return;
        }
        try {
          var retDirect = mt.saveImageToPhotosAlbum({
            filePath: dataUrl,
            success: onSaved,
            fail: function () {
              if (callback) callback(false, '保存失败，可直接手机截屏');
            }
          });
          if (retDirect && typeof retDirect.then === 'function') {
            retDirect.then(onSaved, function () {
              if (callback) callback(false, '保存失败，可直接手机截屏');
            });
          }
          return;
        } catch (e) {}
      }

      try {
        downloadDataUrl(dataUrl, filename || 'f1-reaction-license.png');
        onSaved();
      } catch (err) {
        if (callback) callback(false, '当前环境不支持直接保存');
      }
    },

    shareCard: function (dataUrl, meta, callback) {
      if (typeof meta === 'function') {
        callback = meta;
        meta = {};
      }
      meta = meta || {};
      var cfg = root.F1Config || {};
      var title = (meta.title || cfg.shareTitle || '五盏红灯熄灭瞬间，你能跑进0.2秒吗').slice(0, 20);
      var content = meta.content || (
        (cfg.toolTag || '#小红书小工具') + ' 刚在 F1 围场座舱测出了我的发车反应成绩，五灯全灭瞬间和现役冠军幽灵车同场冲刺！分享给朋友一起来挑战车手执照吧。\n\n' +
        (cfg.brandTag || '#Alex游戏百宝箱') + ' #F1极速发车反应 #反应速度测试'
      );

      var mt = root.xhs && root.xhs.miniTool;
      if (!mt || typeof mt.postNote !== 'function') {
        if (dataUrl) {
          try { downloadDataUrl(dataUrl, 'f1-reaction-share.png'); } catch (e) {}
        }
        if (callback) callback(false, '已生成战绩海报，请在小红书 App 内发笔记分享');
        return;
      }

      function invokePost(imgRef, cleanupPath) {
        return new Promise(function (resolve, reject) {
          try {
            var payload = {
              title: title,
              content: content,
              pageType: 'photo_publish',
              mediaInfo: imgRef ? { image_resources: [{ url: imgRef }] } : undefined,
              success: resolve,
              fail: reject
            };
            var ret = mt.postNote(payload);
            if (ret && typeof ret.then === 'function') ret.then(resolve, reject);
          } catch (e) {
            reject(e);
          }
        }).then(function () {
          if (cleanupPath) {
            setTimeout(function () { cleanupTemp(mt, cleanupPath); }, 15000);
          }
          if (callback) callback(true, '即将打开图文发布页');
        });
      }

      if (dataUrl && typeof mt.writeTempFile === 'function') {
        var wp = '';
        writeTempDataUrl(mt, dataUrl, '.png').then(function (r) {
          wp = (r && (r.filePath || r.tempFilePath)) || '';
          if (!wp) throw new Error('no-temp');
          return invokePost(wp, wp);
        }).catch(function () {
          if (wp) cleanupTemp(mt, wp);
          return invokePost(dataUrl, '').catch(function () {
            if (typeof mt.share === 'function' && dataUrl) {
              try { mt.share({ type: 'image', image_resource: dataUrl }); } catch (e) {}
            }
            if (callback) callback(false, '打开发布页失败，可先保存相册再发笔记');
          });
        });
      } else {
        invokePost(dataUrl || '', '').catch(function () {
          if (callback) callback(false, '打开发布页失败，可先保存相册再发笔记');
        });
      }
    }
  };

  root.F1LicenseCard = F1LicenseCard;
})(typeof window !== 'undefined' ? window : this);
