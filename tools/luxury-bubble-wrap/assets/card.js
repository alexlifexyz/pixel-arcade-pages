(function (root) {
  'use strict';

  var CARD_W = 720;
  var CARD_H = 960;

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

  function formatDateStr() {
    var d = new Date();
    var y = d.getFullYear();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return y + '.' + (m < 10 ? '0' : '') + m + '.' + (day < 10 ? '0' : '') + day;
  }

  function renderCardCanvas(summary) {
    if (typeof document === 'undefined') return null;
    summary = summary || {};
    var Data = root.BubbleWrapData;
    var Renderer = root.BubbleRenderer;
    var mat = (Data && Data.MATERIAL_MAP[summary.materialId]) || (Data && Data.MATERIALS[0]);

    var canvas = document.createElement('canvas');
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    var ctx = canvas.getContext('2d');

    // 顶部档案页眉 (0 ~ 144)
    ctx.fillStyle = '#F7F4EC';
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    ctx.fillStyle = '#1F2A33';
    ctx.font = '700 40px "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('解压波普手感档案', 48, 72);

    var modeLabel = summary.mode === 'timed' ? '30秒极速清卷' : '自由畅捏模式';
    ctx.fillStyle = '#64727D';
    ctx.font = '600 21px "PingFang SC", sans-serif';
    ctx.fillText(formatDateStr() + ' · ' + modeLabel, 48, 114);

    // 右上角朱砂红圆形认证印章（高对比）
    ctx.save();
    ctx.translate(612, 74);
    ctx.rotate(-0.18);
    ctx.strokeStyle = '#B23026';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, 40, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#B23026';
    ctx.font = '700 15px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('第 ' + Math.max(1, summary.rollsCleared || summary.rollIndex || 1) + ' 卷', 0, -6);
    ctx.font = '600 14px "PingFang SC", sans-serif';
    ctx.fillText('手感验讫', 0, 16);
    ctx.restore();

    // 材质视觉样本主框 (x: 48~672, y: 156~496)
    ctx.save();
    roundRectPath(ctx, 48, 156, 624, 340, 24);
    ctx.fillStyle = mat ? mat.bgColor : '#E8E3D9';
    ctx.fill();
    ctx.clip();

    // 调用同源光学绘图绘制 4x3 局部特写
    if (Renderer && mat) {
      var sampleTypes = [
        'standard_round', 'standard_round', 'jumbo_pillow', 'standard_round',
        'scale_chime', 'standard_round', 'gold_foil', 'heart_bubble',
        'standard_round', 'twin_bubble', 'standard_round', 'dud_flat'
      ];
      for (var r = 0; r < 3; r++) {
        for (var c = 0; c < 4; c++) {
          var idx = r * 4 + c;
          var sx = 148 + c * 140 + (r % 2 === 1 ? 22 : -10);
          var sy = 216 + r * 92;
          var poppedSample = (idx === 1 || idx === 5 || idx === 8 || idx === 11);
          Renderer.drawBubble(ctx, {
            id: 'card_' + idx,
            type: sampleTypes[idx],
            radius: sampleTypes[idx] === 'jumbo_pillow' ? 42 : 34,
            pressDepth: 0,
            seed: 100 + idx * 17,
            foilPhase: idx * 0.7,
            popped: poppedSample
          }, mat, 1.2, 360, sx, sy);
        }
      }
      // 中心声波圆环点缀
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(412, 308, 62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.24)';
      ctx.beginPath();
      ctx.arc(412, 308, 86, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 底部铭牌渐变条
    var overlayGrad = ctx.createLinearGradient(0, 396, 0, 496);
    overlayGrad.addColorStop(0, 'rgba(24, 34, 42, 0)');
    overlayGrad.addColorStop(1, 'rgba(24, 34, 42, 0.78)');
    ctx.fillStyle = overlayGrad;
    ctx.fillRect(48, 396, 624, 100);

    var titleColor = summary.titleColor || '#176B5E';
    ctx.fillStyle = titleColor;
    roundRectPath(ctx, 214, 408, 292, 42, 21);
    ctx.fill();
    ctx.fillStyle = '#FFFDF7';
    ctx.font = '700 22px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(summary.title || '强迫症清卷标兵', 360, 429);

    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#F7F4EC';
    ctx.font = '600 18px "PingFang SC", sans-serif';
    ctx.fillText((mat ? (mat.code + ' ' + mat.name) : 'NO.01 晶透光学膜'), 360, 478);
    ctx.restore();

    ctx.strokeStyle = '#D9D2C5';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 48, 156, 624, 340, 24);
    ctx.stroke();

    // 声波曲线与三栏指标 (y: 516 ~ 704)
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#D9D2C5';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, 48, 516, 624, 58, 14);
    ctx.fill();
    ctx.stroke();

    var rawWave = (summary.waveHistory && summary.waveHistory.length) ? summary.waveHistory : [];
    var fallbackWave = [0.35, 0.62, 0.85, 0.45, 0.92, 0.55, 0.72, 0.98, 0.50, 0.78, 0.65, 0.88, 0.42, 0.75, 0.90, 0.58];
    var barCount = Math.min(48, Math.max(16, rawWave.length));
    var stepW = 584 / barCount;
    for (var wi = 0; wi < barCount; wi++) {
      var amp = rawWave.length >= 6
        ? (rawWave[wi % rawWave.length] || 0.4)
        : (wi < rawWave.length ? rawWave[wi] : fallbackWave[wi % fallbackWave.length] * 0.65);
      var bh = Math.max(8, Math.round(amp * 38));
      var bx = 68 + wi * stepW;
      var by = 545 - bh * 0.5;
      ctx.fillStyle = amp > 0.78 ? '#176B5E' : '#233B47';
      roundRectPath(ctx, bx, by, Math.max(4, stepW - 4), bh, 3);
      ctx.fill();
    }

    // 三张等宽暖白数据卡 (宽 196, 高 116, 间距 18)
    var cols = [
      { label: '累计捏破', val: (summary.totalPopped || summary.sessionPopped || 0) + ' 泡', color: '#1F2A33' },
      { label: '峰值手速', val: Number(summary.peakCPS || 0).toFixed(1) + ' 泡/秒', color: '#233B47' },
      {
        label: summary.mode === 'timed' ? '30s 得分' : '已清平卷数',
        val: summary.mode === 'timed' ? String(summary.score || 0) : ((summary.rollsCleared || 0) + ' 卷'),
        color: '#8A4B08'
      }
    ];
    for (var ci = 0; ci < 3; ci++) {
      var cx = 48 + ci * (196 + 18);
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#D9D2C5';
      ctx.lineWidth = 1.8;
      roundRectPath(ctx, cx, 588, 196, 116, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#64727D';
      ctx.font = '600 18px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cols[ci].label, cx + 98, 626);

      ctx.fillStyle = cols[ci].color;
      ctx.font = '700 28px "PingFang SC", sans-serif';
      ctx.fillText(cols[ci].val, cx + 98, 676);
    }

    // 趣味手感评语栏 (y: 722 ~ 828)
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#D9D2C5';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, 48, 722, 624, 106, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#176B5E';
    ctx.font = '700 17px "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('手感评语', 72, 758);

    ctx.fillStyle = '#1F2A33';
    ctx.font = '600 21px "PingFang SC", sans-serif';
    var commentText = summary.comment || '指尖一压，听见清脆波普声';
    if (commentText.length > 26) commentText = commentText.slice(0, 26) + '...';
    ctx.fillText(commentText, 72, 798);

    // 底部品牌署名条 (y: 856 ~ 960)
    ctx.fillStyle = '#1E3A4C';
    ctx.fillRect(0, 856, CARD_W, 104);

    ctx.fillStyle = '#FFFDF7';
    ctx.font = '700 30px "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('摸鱼解压实验室', 48, 902);

    ctx.fillStyle = '#E6EDF2';
    ctx.font = '600 20px "PingFang SC", sans-serif';
    ctx.fillText('高级感拟物捏泡泡纸', 48, 936);

    ctx.fillStyle = 'rgba(255, 253, 247, 0.14)';
    ctx.strokeStyle = 'rgba(230, 237, 242, 0.65)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 476, 882, 196, 52, 26);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFDF7';
    ctx.font = '700 22px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('#小红书小工具', 574, 916);

    return canvas;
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
          fileType: suffix || '.png',
          suffix: suffix || '.png',
          success: ok,
          fail: fail
        });
        if (ret && typeof ret.then === 'function') ret.then(ok, fail);
      } catch (e) {
        fail(e);
      }
    });
  }

  function cleanupTemp(mt, filePath) {
    if (!mt || !filePath || typeof mt.removeTempFile !== 'function') return;
    try { mt.removeTempFile({ filePath: filePath }); } catch (e) {}
  }

  function downloadDataUrl(dataUrl, filename) {
    try {
      var a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename || 'luxury-bubble-wrap-card.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {}
  }

  function saveToAlbum(summary, cb) {
    var canvas = renderCardCanvas(summary);
    if (!canvas) {
      if (cb) cb(false, '画布初始化失败');
      return;
    }
    var dataUrl = canvas.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;
    if (mt && typeof mt.saveImageToPhotosAlbum === 'function') {
      if (typeof mt.writeTempFile === 'function') {
        writeTempDataUrl(mt, dataUrl, '.png').then(function (r) {
          var fp = (r && (r.filePath || r.tempFilePath)) || dataUrl;
          return Promise.resolve(mt.saveImageToPhotosAlbum({ filePath: fp }));
        }).then(function () {
          if (cb) cb(true, '手感档案卡已保存到相册');
        }).catch(function () {
          if (cb) cb(false, '保存相册未完成，请检查权限');
        });
      } else {
        Promise.resolve(mt.saveImageToPhotosAlbum({ filePath: dataUrl })).then(function () {
          if (cb) cb(true, '手感档案卡已保存到相册');
        }).catch(function () {
          if (cb) cb(false, '保存相册未完成');
        });
      }
      return;
    }
    downloadDataUrl(dataUrl, 'luxury-bubble-wrap-card.png');
    if (cb) cb(true, '手感档案卡已生成下载');
  }

  function postImageNote(summary, cb) {
    var canvas = renderCardCanvas(summary);
    if (!canvas) {
      if (cb) cb(false, '档案卡生成失败');
      return;
    }
    var dataUrl = canvas.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;
    if (!mt || typeof mt.postNote !== 'function') {
      downloadDataUrl(dataUrl, 'luxury-bubble-wrap-note.png');
      if (cb) cb(false, '当前为浏览器预览环境，已为您下载高清档案卡');
      return;
    }

    var cfg = root.BW_CONFIG || {};
    var cps = Number((summary && summary.peakCPS) || 0).toFixed(1);
    var popped = (summary && (summary.totalPopped || summary.sessionPopped)) || 0;
    var title = (cfg.shareTitle || '手机上捏出真泡泡纸手感，声音太上头了').slice(0, 20);
    var content = (cfg.toolTag || '#小红书小工具') + ' 刚刚用「' + ((summary && summary.materialName) || '晶透光学膜') + '」捏破了 ' + popped + ' 颗气泡，峰值手速 ' + cps + ' 泡/秒！\n' +
      '获得手感认证「' + ((summary && summary.title) || '强迫症清卷标兵') + '」。\n' +
      '开外放听见第一声清脆啵响根本停不下来，你们能按出多快？\n\n' +
      (cfg.brandTag || '#摸鱼解压实验室') + ' #捏泡泡纸 #解压ASMR小工具';

    var submitWithPath = function (imgPath, cleanupPath) {
      return new Promise(function (resolve, reject) {
        try {
          var payload = {
            title: title,
            content: content,
            pageType: 'photo_publish',
            mediaInfo: imgPath ? { image_resources: [{ url: imgPath }] } : undefined,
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
        if (cb) cb(true, '正在打开图文笔记发布页');
      });
    };

    if (typeof mt.writeTempFile === 'function') {
      var wp = '';
      writeTempDataUrl(mt, dataUrl, '.png').then(function (r) {
        wp = (r && (r.filePath || r.tempFilePath)) || '';
        if (!wp) throw new Error('no-img-temp');
        return submitWithPath(wp, wp);
      }).catch(function () {
        if (wp) cleanupTemp(mt, wp);
        submitWithPath(dataUrl, '').catch(function () {
          downloadDataUrl(dataUrl, 'luxury-bubble-wrap-note.png');
          if (cb) cb(false, '打开发布页未成功，已保存图片可手动发笔记');
        });
      });
    } else {
      submitWithPath(dataUrl, '').catch(function () {
        downloadDataUrl(dataUrl, 'luxury-bubble-wrap-note.png');
        if (cb) cb(false, '打开发布页未成功，已保存图片可手动发笔记');
      });
    }
  }

  root.BubbleCard = {
    CARD_W: CARD_W,
    CARD_H: CARD_H,
    renderCardCanvas: renderCardCanvas,
    saveToAlbum: saveToAlbum,
    postImageNote: postImageNote
  };
})(typeof window !== 'undefined' ? window : globalThis);
