(function (root) {
  'use strict';

  // 720x960 宣纸藏书票明信片生成、保存相册与 postNote 一键发图文笔记
  var CARD_W = 720;
  var CARD_H = 960;

  function wrapLines(ctx, text, maxWidth) {
    var chars = String(text || '').split('');
    var lines = [];
    var line = '';
    for (var i = 0; i < chars.length; i++) {
      var test = line + chars[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = chars[i];
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function drawSeal(ctx, x, y, w, h, text) {
    ctx.save();
    ctx.fillStyle = '#B82920';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255, 240, 230, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);

    ctx.fillStyle = '#FFF5EA';
    ctx.font = '700 18px "PingFang SC", "Hiragino Sans GB", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    var chars = String(text || '').slice(0, 4).split('');
    if (chars.length === 4) {
      // 传统两列四字印章
      ctx.fillText(chars[0], x + w * 0.7, y + h * 0.30);
      ctx.fillText(chars[1], x + w * 0.7, y + h * 0.70);
      ctx.fillText(chars[2], x + w * 0.3, y + h * 0.30);
      ctx.fillText(chars[3], x + w * 0.3, y + h * 0.70);
    } else {
      ctx.fillText(text, x + w * 0.5, y + h * 0.5);
    }
    ctx.restore();
  }

  function renderPostcardCanvas(data) {
    if (typeof document === 'undefined') return null;
    var canvas = document.createElement('canvas');
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    var ctx = canvas.getContext('2d');

    // 1. 古风宣纸底色
    var bg = ctx.createLinearGradient(0, 0, 0, CARD_H);
    bg.addColorStop(0, '#FAF3E3');
    bg.addColorStop(0.55, '#F2E5CB');
    bg.addColorStop(1, '#E6D4B2');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // 确定性纸纤维暗纹
    ctx.save();
    var seed = 4242;
    function rand() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }
    ctx.lineWidth = 1;
    for (var i = 0; i < 360; i++) {
      var lx = rand() * CARD_W;
      var ly = rand() * CARD_H;
      var ll = 8 + rand() * 24;
      var la = rand() * Math.PI * 2;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(138, 102, 56, 0.032)' : 'rgba(255, 252, 245, 0.05)';
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + Math.cos(la) * ll, ly + Math.sin(la) * ll);
      ctx.stroke();
    }
    ctx.restore();

    // 2. 双线装裱框与边角饰纹
    ctx.save();
    ctx.strokeStyle = '#9E3127';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(24, 24, CARD_W - 48, CARD_H - 48);
    ctx.strokeStyle = 'rgba(158, 49, 39, 0.36)';
    ctx.lineWidth = 1;
    ctx.strokeRect(32, 32, CARD_W - 64, CARD_H - 64);
    ctx.restore();

    // 3. 顶部落款标头
    ctx.save();
    ctx.fillStyle = '#8F2D24';
    ctx.font = '700 18px "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('一笔成曲 · 墨韵藏书票', 52, 70);

    ctx.fillStyle = '#7A6248';
    ctx.font = '500 16px "PingFang SC", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText((data && data.modeLabel) || '自由写字测人格', CARD_W - 52, 70);
    ctx.restore();

    // 4. 中央真迹画框
    var frameX = 64;
    var frameY = 98;
    var frameW = CARD_W - 128; // 592
    var frameH = 440;

    ctx.save();
    ctx.fillStyle = '#FDF9EF';
    ctx.fillRect(frameX, frameY, frameW, frameH);
    ctx.strokeStyle = 'rgba(140, 106, 68, 0.38)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(frameX, frameY, frameW, frameH);

    // 淡雅米字格底线
    ctx.strokeStyle = 'rgba(170, 62, 48, 0.12)';
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(frameX, frameY + frameH * 0.5);
    ctx.lineTo(frameX + frameW, frameY + frameH * 0.5);
    ctx.moveTo(frameX + frameW * 0.5, frameY);
    ctx.lineTo(frameX + frameW * 0.5, frameY + frameH);
    ctx.stroke();
    ctx.setLineDash([]);

    // 嵌入玩家真实墨迹图层
    if (data && data.inkCanvas) {
      var srcW = data.inkCanvas.width || 640;
      var srcH = data.inkCanvas.height || 740;
      var scale = Math.min((frameW - 40) / srcW, (frameH - 24) / srcH);
      var dw = srcW * scale;
      var dh = srcH * scale;
      var dx = frameX + (frameW - dw) * 0.5;
      var dy = frameY + (frameH - dh) * 0.5;
      ctx.drawImage(data.inkCanvas, dx, dy, dw, dh);
    }
    ctx.restore();

    // 5. 朱红篆刻闲章
    var sealText = (data && data.persona && data.persona.seal) || '墨韵成曲';
    drawSeal(ctx, frameX + frameW - 76, frameY + frameH - 76, 56, 56, sealText);

    // 6. 书法人格与评语区
    var infoY = 574;
    var persona = (data && data.persona) || {
      title: '兰亭微醺派',
      master: '盛年王羲之',
      badge: '外柔内刚 · 松弛有度',
      summary: '起承转合自带魏晋风流松弛感，看似摸鱼，实则心中自有章法。'
    };

    ctx.save();
    ctx.fillStyle = '#2A1E17';
    ctx.font = '800 34px "PingFang SC", "Hiragino Sans GB", serif';
    ctx.textAlign = 'center';
    ctx.fillText(persona.title + ' · ' + persona.master, CARD_W * 0.5, infoY);

    ctx.fillStyle = '#9E3127';
    ctx.font = '600 18px "PingFang SC", sans-serif';
    ctx.fillText(persona.badge, CARD_W * 0.5, infoY + 38);

    // 判词多行排印
    ctx.fillStyle = '#4B3A2D';
    ctx.font = '500 19px "PingFang SC", sans-serif';
    var lines = wrapLines(ctx, persona.summary, CARD_W - 110);
    for (var l = 0; l < Math.min(3, lines.length); l++) {
      ctx.fillText(lines[l], CARD_W * 0.5, infoY + 80 + l * 30);
    }
    ctx.restore();

    // 7. 专属五音阶墨韵声波条
    var waveY = 746;
    var waveX = 82;
    var waveW = CARD_W - 164;
    var notes = (data && data.noteEvents) || [];
    ctx.save();
    ctx.fillStyle = 'rgba(138, 102, 56, 0.08)';
    ctx.fillRect(waveX, waveY, waveW, 66);
    ctx.strokeStyle = 'rgba(138, 102, 56, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(waveX, waveY, waveW, 66);

    ctx.fillStyle = '#7A6248';
    ctx.font = '600 13px "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('专属五音阶声波图谱 (' + (notes.length || 12) + ' 音)', waveX + 12, waveY + 18);

    var barCount = 36;
    var barAreaW = waveW - 24;
    var stepW = barAreaW / barCount;
    for (var b = 0; b < barCount; b++) {
      var ev = notes.length ? notes[Math.floor((b / barCount) * notes.length)] : null;
      var amp = ev ? (0.3 + (ev.idx / 10) * 0.65) : (0.25 + ((b * 7) % 10) * 0.06);
      var bh = Math.max(6, Math.round(amp * 32));
      var bx = waveX + 12 + b * stepW;
      var by = waveY + 58 - bh;
      ctx.fillStyle = b % 4 === 0 ? '#9E3127' : '#3C2F26';
      ctx.fillRect(bx, by, Math.max(3, stepW - 4), bh);
    }
    ctx.restore();

    // 8. 底部品牌与活动主题呼应
    ctx.save();
    ctx.strokeStyle = 'rgba(140, 106, 68, 0.28)';
    ctx.beginPath();
    ctx.moveTo(64, 846);
    ctx.lineTo(CARD_W - 64, 846);
    ctx.stroke();

    ctx.fillStyle = '#2A1E17';
    ctx.font = '700 20px "PingFang SC", "Hiragino Sans GB", serif';
    ctx.textAlign = 'center';
    ctx.fillText('指尖试墨千遍，不如案头提笔一回', CARD_W * 0.5, 882);

    ctx.fillStyle = '#7A6248';
    ctx.font = '500 15px "PingFang SC", sans-serif';
    ctx.fillText('摸鱼解压实验室  |  #还是书法有意思 #书法vibecoding', CARD_W * 0.5, 914);
    ctx.restore();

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
      a.download = filename || 'ink-melody-card.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {}
  }

  function saveToAlbum(data, cb) {
    var canvas = renderPostcardCanvas(data);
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
          if (cb) cb(true, '墨宝明信片已保存到相册');
        }).catch(function () {
          if (cb) cb(false, '保存相册未完成，请检查相册权限');
        });
      } else {
        Promise.resolve(mt.saveImageToPhotosAlbum({ filePath: dataUrl })).then(function () {
          if (cb) cb(true, '墨宝明信片已保存到相册');
        }).catch(function () {
          if (cb) cb(false, '保存相册未完成');
        });
      }
      return;
    }
    downloadDataUrl(dataUrl, 'yibichengqu-card.png');
    if (cb) cb(true, '墨宝明信片已生成下载');
  }

  function postImageNote(data, cb) {
    var canvas = renderPostcardCanvas(data);
    if (!canvas) {
      if (cb) cb(false, '明信片生成失败');
      return;
    }
    var dataUrl = canvas.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;
    if (!mt || typeof mt.postNote !== 'function') {
      downloadDataUrl(dataUrl, 'yibichengqu-note-card.png');
      if (cb) cb(false, '当前为浏览器预览环境，已为您保存高清墨宝图');
      return;
    }

    var cfg = root.InkConfig || {};
    var persona = (data && data.persona) || { title: '兰亭微醺派', master: '王羲之' };
    var title = ('一笔成曲测出「' + persona.title + '」').slice(0, 20);
    var content = (cfg.toolTag || '#小红书小工具') + ' 刚在《一笔成曲》写了一幅字，笔锋快慢直接实时谱出五声音阶古风曲！\n' +
      '系统测出我的书法人格是「' + persona.title + ' · ' + persona.master + '」：' + (persona.summary || '') + '\n' +
      '指尖试墨千遍，不如案头提笔一回，你写出来是什么名家手笔？评论区晒图接龙！\n\n' +
      (cfg.campaignTags || '#还是书法有意思 #书法vibecoding') + ' ' +
      (cfg.brandTag || '#摸鱼解压实验室') + ' #一笔成曲 ';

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
          downloadDataUrl(dataUrl, 'yibichengqu-note-card.png');
          if (cb) cb(false, '打开发布页未成功，已保存图片可手动发笔记');
        });
      });
    } else {
      submitWithPath(dataUrl, '').catch(function () {
        downloadDataUrl(dataUrl, 'yibichengqu-note-card.png');
        if (cb) cb(false, '打开发布页未成功，已保存图片可手动发笔记');
      });
    }
  }

  root.InkCard = {
    CARD_W: CARD_W,
    CARD_H: CARD_H,
    renderPostcardCanvas: renderPostcardCanvas,
    saveToAlbum: saveToAlbum,
    postImageNote: postImageNote
  };
})(typeof window !== 'undefined' ? window : this);
