(function (root) {
  'use strict';

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function renderCardDataUrl(state) {
    if (typeof document === 'undefined') return '';
    var canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 960;
    var ctx = canvas.getContext('2d');
    var cfg = root.RT_CONFIG || {};

    var bg = ctx.createLinearGradient(0, 0, 0, 960);
    bg.addColorStop(0, '#0d152b');
    bg.addColorStop(1, '#26142e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 720, 960);

    ctx.fillStyle = '#fbf6ec';
    roundRect(ctx, 48, 56, 624, 816, 28);
    ctx.fill();

    ctx.fillStyle = '#8c1d28';
    roundRect(ctx, 48, 56, 624, 152, 28);
    ctx.fill();
    ctx.fillRect(48, 150, 624, 58);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 42px -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('夜市套圈战绩卡', 360, 128);

    ctx.fillStyle = '#f5e1c8';
    ctx.font = 'bold 22px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(state.stallName || '第1关 · 巷口汽水摊', 360, 178);

    var passed = state.catches >= state.targetCatches;
    var titleText = passed ? '通关成功 · 手感火热' : '差一点通关 · 再来一局';

    ctx.fillStyle = '#162038';
    ctx.font = 'bold 26px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(titleText, 360, 264);

    ctx.fillStyle = '#8c1d28';
    ctx.font = 'bold 78px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(state.score + ' 分', 360, 358);

    ctx.fillStyle = '#475569';
    ctx.font = 'bold 22px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('本局战利品趣味估价参考：约 ' + (state.estTotal || 0) + ' 元', 360, 410);

    var rate = state.ringsThrown > 0 ? Math.round((state.catches / state.ringsThrown) * 100) : 0;
    var stats = [
      { k: '套中奖品', v: state.catches + ' 件' },
      { k: '命中率', v: rate + '%' },
      { k: '最高连中', v: state.maxCombo + ' 连' }
    ];
    for (var i = 0; i < stats.length; i++) {
      var bx = 82 + i * 192;
      ctx.fillStyle = '#efe6d5';
      roundRect(ctx, bx, 452, 172, 108, 16);
      ctx.fill();
      ctx.fillStyle = '#475569';
      ctx.font = 'bold 20px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(stats[i].k, bx + 86, 490);
      ctx.fillStyle = '#162038';
      ctx.font = 'bold 34px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(stats[i].v, bx + 86, 536);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#162038';
    ctx.font = 'bold 24px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('本局套中清单', 86, 616);

    ctx.strokeStyle = '#d6c7b2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(86, 634);
    ctx.lineTo(634, 634);
    ctx.stroke();

    var list = state.caughtList || [];
    if (list.length === 0) {
      ctx.fillStyle = '#64748b';
      ctx.font = '22px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText('本局彩圈全部擦边弹飞，换个角度再来一局', 86, 682);
    } else {
      var maxShow = Math.min(list.length, 5);
      for (var j = 0; j < maxShow; j++) {
        var rowY = 676 + j * 38;
        ctx.fillStyle = '#1e293b';
        ctx.font = 'bold 22px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText((j + 1) + '. ' + list[j].name + (list[j].isGold ? '（金圈双倍）' : ''), 86, rowY);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#0f5c52';
        ctx.fillText('+' + list[j].gainedScore + ' 分', 634, rowY);
        ctx.textAlign = 'left';
      }
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5e1c8';
    ctx.font = 'bold 24px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(cfg.brandName || '摸鱼解压实验室', 360, 922);

    return canvas.toDataURL('image/png');
  }

  function saveOrPublishCard(state, publishToNote, callback) {
    var dataUrl = renderCardDataUrl(state);
    var cfg = root.RT_CONFIG || {};
    var mt = root.xhs && root.xhs.miniTool;

    if (mt && typeof mt.writeTempFile === 'function') {
      mt.writeTempFile({
        data: dataUrl,
        fileType: '.png',
        suffix: '.png',
        success: function (res) {
          var path = (res && (res.tempFilePath || res.filePath || res.path)) || '';
          if (publishToNote && typeof mt.postNote === 'function' && path) {
            mt.postNote({
              title: cfg.shareTitle || '夜市套圈战绩',
              content: cfg.shareContent || '#小红书小工具 #摸鱼解压实验室',
              pageType: 'photo_publish',
              mediaInfo: { image_resources: [{ url: path }] },
              success: function () { if (callback) callback(true, '已拉起笔记发布'); },
              fail: function () { if (callback) callback(false, '取消或拉起失败'); }
            });
          } else if (typeof mt.saveImageToPhotosAlbum === 'function' && path) {
            mt.saveImageToPhotosAlbum({
              filePath: path,
              success: function () { if (callback) callback(true, '战绩卡已保存到相册'); },
              fail: function () { if (callback) callback(false, '保存失败，请检查相册权限'); }
            });
          } else {
            if (callback) callback(true, '已生成战绩卡');
          }
        },
        fail: function () {
          if (callback) callback(false, '写入临时文件失败');
        }
      });
      return dataUrl;
    }

    try {
      var a = document.createElement('a');
      a.href = dataUrl;
      a.download = 'night-market-ring-toss-card.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (callback) callback(true, '已下载 720x960 战绩卡');
    } catch (e) {
      if (callback) callback(false, '生成完成');
    }
    return dataUrl;
  }

  root.RT_CARD = {
    renderCardDataUrl: renderCardDataUrl,
    saveOrPublishCard: saveOrPublishCard
  };
})(typeof window !== 'undefined' ? window : globalThis);
