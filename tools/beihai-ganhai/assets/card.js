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
    var canvas = document.createElement('canvas');
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    var ctx = canvas.getContext('2d');

    ctx.fillStyle = '#FAF3E4';
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    ctx.fillStyle = '#47A8BD';
    ctx.fillRect(0, 0, CARD_W, 18);

    ctx.fillStyle = '#1D3547';
    ctx.font = '700 42px "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('北海赶海手账', 44, 78);

    ctx.fillStyle = '#62737D';
    ctx.font = '600 22px "PingFang SC", sans-serif';
    ctx.fillText((summary.sceneName || '北海金滩') + ' · 真实退潮记录', 44, 118);

    // 红色码头邮戳
    ctx.save();
    ctx.translate(612, 78);
    ctx.rotate(-0.21);
    ctx.strokeStyle = 'rgba(201, 56, 43, 0.78)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 40, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(201, 56, 43, 0.85)';
    ctx.font = '700 15px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('北海码头验讫', 0, -8);
    ctx.font = '600 14px "PingFang SC", sans-serif';
    ctx.fillText(formatDateStr(), 0, 16);
    ctx.restore();

    // 今日桶王写实特写大卡
    var cardGrad = ctx.createLinearGradient(0, 156, 0, 518);
    cardGrad.addColorStop(0, '#FFFDF7');
    cardGrad.addColorStop(1, '#F5DFB6');
    ctx.fillStyle = cardGrad;
    ctx.strokeStyle = '#C9A472';
    ctx.lineWidth = 2.5;
    roundRectPath(ctx, 44, 156, 632, 362, 24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#E86F3A';
    roundRectPath(ctx, 68, 178, 126, 36, 18);
    ctx.fill();
    ctx.fillStyle = '#FFFDF7';
    ctx.font = '700 18px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('今日桶王', 131, 196);
    ctx.textBaseline = 'alphabetic';

    var topItem = summary.topItem;
    if (topItem && root.BeihaiRenderer) {
      root.BeihaiRenderer.drawCritter(ctx, topItem.itemId, 360, 310, 3.6, 0.35);
      ctx.fillStyle = '#1D3547';
      ctx.font = '700 34px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(topItem.name, 360, 442);

      var dataMod = root.BeihaiData;
      var rm = dataMod && dataMod.RARITY_META[topItem.rarity];
      var liangTxt = topItem.liangStr || (dataMod && dataMod.formatWeightLiang(topItem.weightG)) || '';
      ctx.fillStyle = (rm && rm.color) || '#E86F3A';
      ctx.font = '600 21px "PingFang SC", sans-serif';
      ctx.fillText('实称 ' + liangTxt + ' (' + topItem.weightG + 'g) · 菜市约 ' + (topItem.rmbValue || 0) + ' 元', 360, 484);
    } else {
      ctx.fillStyle = '#62737D';
      ctx.font = '700 30px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('潮水来得太快，这局空桶散步', 360, 338);
      ctx.font = '500 22px "PingFang SC", sans-serif';
      ctx.fillText('下局盯紧冒泡双孔直接抽沙', 360, 384);
    }

    // 右上角动态称号红印章（避开下方斤两与菜价文字）
    ctx.save();
    ctx.translate(580, 206);
    ctx.rotate(-0.14);
    var stampColor = summary.titleColor || '#E86F3A';
    ctx.fillStyle = 'rgba(255, 253, 247, 0.92)';
    ctx.strokeStyle = stampColor;
    ctx.lineWidth = 3.5;
    roundRectPath(ctx, -78, -28, 156, 56, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = stampColor;
    ctx.font = '700 22px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(summary.title || '湿沙挖宝手', 0, 0);
    ctx.restore();

    // 三栏过秤核心数据条：斤两 / 菜市参考价 / 收获与连击
    var cols = [
      { label: '过秤总斤两', val: (summary.totalLiangStr || ((summary.totalJin || 0).toFixed(2) + '斤')), color: '#1D3547' },
      { label: '菜市参考价', val: '约 ' + Number(summary.totalRmb || 0).toFixed(1) + ' 元', color: '#E86F3A' },
      { label: '共入桶 / 收益', val: (summary.itemCount || 0) + '只 · ' + (summary.totalCoins || 0) + '币', color: '#2E6F95' }
    ];
    for (var ci = 0; ci < cols.length; ci++) {
      var bx = 44 + ci * (198 + 19);
      ctx.fillStyle = '#FFFDF7';
      ctx.strokeStyle = '#DEC7A1';
      ctx.lineWidth = 2;
      roundRectPath(ctx, bx, 538, 198, 126, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#62737D';
      ctx.font = '600 19px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cols[ci].label, bx + 99, 578);

      ctx.fillStyle = cols[ci].color;
      ctx.font = '700 25px "PingFang SC", sans-serif';
      ctx.fillText(cols[ci].val, bx + 99, 630);
    }

    // 本桶高光清单
    ctx.fillStyle = '#62737D';
    ctx.font = '600 20px "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('本桶高光清单', 48, 712);

    var hl = (summary.highlights || []).slice(0, 5);
    if (hl.length > 0) {
      for (var hi = 0; hi < hl.length; hi++) {
        var hx = 44 + hi * 128;
        ctx.fillStyle = '#FFFDF7';
        ctx.strokeStyle = '#E5D3B3';
        ctx.lineWidth = 1.5;
        roundRectPath(ctx, hx, 728, 118, 98, 14);
        ctx.fill();
        ctx.stroke();

        if (root.BeihaiRenderer) {
          root.BeihaiRenderer.drawCritter(ctx, hl[hi].itemId, hx + 59, 766, 0.92, 0.2);
        }
        ctx.fillStyle = '#23333D';
        ctx.font = '600 12px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        var shortName = hl[hi].name.length > 6 ? hl[hi].name.slice(0, 6) : hl[hi].name;
        ctx.fillText(shortName + ' x' + hl[hi].count, hx + 59, 812);
      }
    } else {
      ctx.fillStyle = '#8B9AA3';
      ctx.font = '500 20px "PingFang SC", sans-serif';
      ctx.fillText('暂无海货入桶，马上再来一局试试抽沙枪！', 48, 772);
    }

    // 底部品牌署名条
    ctx.fillStyle = '#1E4D5C';
    ctx.fillRect(0, 856, CARD_W, 104);

    ctx.fillStyle = '#FFFDF7';
    ctx.font = '700 30px "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('摸鱼解压实验室', 44, 902);

    ctx.fillStyle = '#F4C152';
    ctx.font = '600 20px "PingFang SC", sans-serif';
    ctx.fillText('北海赶海：抽沙抓蟹', 44, 936);

    ctx.fillStyle = 'rgba(255, 253, 247, 0.16)';
    ctx.strokeStyle = 'rgba(244, 193, 82, 0.65)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 476, 882, 200, 52, 26);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFDF7';
    ctx.font = '700 22px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('#小红书小工具', 576, 916);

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
      a.download = filename || 'beihai-ganhai-card.png';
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
          if (cb) cb(true, '手账战绩卡已保存到相册');
        }).catch(function () {
          if (cb) cb(false, '保存相册未完成，请检查权限');
        });
      } else {
        Promise.resolve(mt.saveImageToPhotosAlbum({ filePath: dataUrl })).then(function () {
          if (cb) cb(true, '手账战绩卡已保存到相册');
        }).catch(function () {
          if (cb) cb(false, '保存相册未完成');
        });
      }
      return;
    }
    downloadDataUrl(dataUrl, 'beihai-ganhai-card.png');
    if (cb) cb(true, '手账战绩卡已生成下载');
  }

  function postImageNote(summary, cb) {
    var canvas = renderCardCanvas(summary);
    if (!canvas) {
      if (cb) cb(false, '手账卡生成失败');
      return;
    }
    var dataUrl = canvas.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;
    if (!mt || typeof mt.postNote !== 'function') {
      downloadDataUrl(dataUrl, 'beihai-ganhai-note.png');
      if (cb) cb(false, '当前为浏览器预览环境，已为您下载高清手账图');
      return;
    }

    var cfg = root.BH_CONFIG || {};
    var coins = (summary && summary.totalCoins) || 0;
    var rmb = Number((summary && summary.totalRmb) || 0).toFixed(1);
    var topName = (summary && summary.topItem && summary.topItem.name) || '海货大爆桶';
    var title = ('北海赶海一桶卖了约' + rmb + '元，吸出' + topName).slice(0, 20);
    var content = (cfg.toolTag || '#小红书小工具') + ' 刚在《北海赶海：抽沙抓蟹》退潮 60 秒抓了一桶货，菜市估价约 ' + rmb + ' 元（' + coins + ' 北海币）！\n' +
      '解锁称号「' + ((summary && summary.title) || '滩涂爆桶王') + '」，镇桶之宝是' + topName + '。\n' +
      '洗掉泥巴亮出真身的那一刻太解压了，你们最高挖过多少两？\n\n' +
      (cfg.brandTag || '#摸鱼解压实验室') + ' #北海赶海 #赶海解压小游戏';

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
          downloadDataUrl(dataUrl, 'beihai-ganhai-note.png');
          if (cb) cb(false, '打开发布页未成功，已保存图片可手动发笔记');
        });
      });
    } else {
      submitWithPath(dataUrl, '').catch(function () {
        downloadDataUrl(dataUrl, 'beihai-ganhai-note.png');
        if (cb) cb(false, '打开发布页未成功，已保存图片可手动发笔记');
      });
    }
  }

  root.BeihaiCard = {
    CARD_W: CARD_W,
    CARD_H: CARD_H,
    renderCardCanvas: renderCardCanvas,
    saveToAlbum: saveToAlbum,
    postImageNote: postImageNote
  };
})(typeof window !== 'undefined' ? window : globalThis);
