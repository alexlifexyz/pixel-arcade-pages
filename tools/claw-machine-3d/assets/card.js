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

  function pickFeaturedDoll(state) {
    var DATA = root.CM_DATA;
    var list = (state && state.caughtList) || [];
    if (list.length > 0) {
      // 有多只时随机挑一只高光展示（或优先最新/高稀有度）
      var idx = Math.floor(Math.random() * list.length);
      var item = list[idx];
      var proto = DATA && DATA.DOLL_MAP && DATA.DOLL_MAP[item.dollId];
      return {
        dollId: item.dollId,
        name: item.name,
        rarityLabel: item.rarityLabel || (proto ? proto.rarityLabel : '盲盒'),
        isCaught: true
      };
    }
    var defId = 'starlight_crown';
    var defProto = (DATA && DATA.DOLL_MAP && DATA.DOLL_MAP[defId]) || { name: '星光皇冠熊', rarityLabel: '隐藏款' };
    return {
      dollId: defId,
      name: defProto.name,
      rarityLabel: defProto.rarityLabel,
      isCaught: false
    };
  }

  function renderCardDataUrl(state, thumbCanvasFn) {
    if (typeof document === 'undefined') return '';
    var canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 960;
    var ctx = canvas.getContext('2d');
    var cfg = root.CM_CONFIG || {};
    var DATA = root.CM_DATA;
    var totalDolls = (DATA && DATA.DOLLS) ? DATA.DOLLS.length : 24;

    var bg = ctx.createLinearGradient(0, 0, 0, 960);
    bg.addColorStop(0, '#f7e6ee');
    bg.addColorStop(1, '#dcefe8');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 720, 960);

    ctx.fillStyle = '#fffdf9';
    roundRect(ctx, 48, 52, 624, 824, 30);
    ctx.fill();
    ctx.strokeStyle = '#e3be78';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#252b3b';
    roundRect(ctx, 48, 52, 624, 144, 30);
    ctx.fill();
    ctx.fillRect(48, 142, 624, 54);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 38px -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('奶油星光娃娃机战绩卡', 360, 120);

    ctx.fillStyle = '#f6d794';
    ctx.font = 'bold 21px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('3D 毛绒盲盒收藏记录', 360, 168);

    // 抓到的娃娃 3D 头像展示区（左侧圆形 3D 头像 + 右侧战绩大数字）
    var featured = pickFeaturedDoll(state);
    var avX = 186;
    var avY = 318;
    var avR = 88;

    var avGrad = ctx.createRadialGradient(avX, avY - 12, 10, avX, avY, avR);
    avGrad.addColorStop(0, '#fff7ed');
    avGrad.addColorStop(1, '#fce7f3');
    ctx.fillStyle = avGrad;
    ctx.beginPath();
    ctx.arc(avX, avY, avR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e3be78';
    ctx.lineWidth = 5;
    ctx.stroke();

    var thumbCvs = (typeof thumbCanvasFn === 'function') ? thumbCanvasFn(featured.dollId) : null;
    if (thumbCvs) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(avX, avY, avR - 4, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(thumbCvs, avX - avR + 4, avY - avR + 4, (avR - 4) * 2, (avR - 4) * 2);
      ctx.restore();
    }

    // 头像下方小铭牌
    ctx.fillStyle = '#f6a6b8';
    roundRect(ctx, avX - 78, avY + 72, 156, 32, 16);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 18px -apple-system, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(featured.name, avX, avY + 94);

    // 右侧成绩大字
    ctx.textAlign = 'left';
    ctx.fillStyle = '#252b3b';
    ctx.font = 'bold 64px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(state.caughtCount + ' 只娃娃', 316, 304);

    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 23px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('综合收藏积分：' + state.score + ' 分', 316, 356);

    ctx.fillStyle = '#b45309';
    ctx.font = 'bold 20px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(
      featured.isCaught ? ('高光战利品 · ' + featured.rarityLabel) : ('人气目标 · ' + featured.rarityLabel),
      316,
      398
    );

    ctx.textAlign = 'center';
    var unlockedCount = Object.keys(state.unlocked || {}).length;
    var stats = [
      { k: '本局抓中', v: state.caughtCount + ' 只' },
      { k: '图鉴解锁', v: unlockedCount + '/' + totalDolls + ' 款' },
      { k: '历史最高', v: state.bestScore + ' 分' }
    ];
    for (var i = 0; i < stats.length; i++) {
      var bx = 82 + i * 192;
      ctx.fillStyle = '#f5f0e8';
      roundRect(ctx, bx, 446, 172, 102, 16);
      ctx.fill();
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 19px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(stats[i].k, bx + 86, 482);
      ctx.fillStyle = '#252b3b';
      ctx.font = 'bold 30px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(stats[i].v, bx + 86, 526);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#252b3b';
    ctx.font = 'bold 24px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('本局收获盲盒', 86, 602);

    var list = state.caughtList || [];
    if (list.length === 0) {
      ctx.fillStyle = '#64748b';
      ctx.font = '22px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText('切到侧面视角精准对位，下一爪稳稳夹起', 86, 658);
    } else {
      var maxShow = Math.min(list.length, 5);
      for (var j = 0; j < maxShow; j++) {
        var rowY = 654 + j * 40;
        ctx.fillStyle = '#1e293b';
        ctx.font = 'bold 22px -apple-system, "PingFang SC", sans-serif';
        ctx.fillText((j + 1) + '. ' + list[j].name + '（' + list[j].rarityLabel + '）', 86, rowY);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#0f766e';
        ctx.fillText('+' + list[j].score + ' 分', 634, rowY);
        ctx.textAlign = 'left';
      }
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#252b3b';
    ctx.font = 'bold 24px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText(cfg.brandName || '摸鱼解压实验室', 360, 922);

    return canvas.toDataURL('image/png');
  }

  function saveOrPublishCard(state, publishToNote, callback, thumbCanvasFn) {
    var dataUrl = renderCardDataUrl(state, thumbCanvasFn);
    var cfg = root.CM_CONFIG || {};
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
              title: cfg.shareTitle || '奶油星光娃娃机战绩',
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
        fail: function () { if (callback) callback(false, '写入临时文件失败'); }
      });
      return dataUrl;
    }

    try {
      var a = document.createElement('a');
      a.href = dataUrl;
      a.download = 'claw-machine-3d-card.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (callback) callback(true, '已下载带娃娃头像的 720x960 战绩卡');
    } catch (e) {
      if (callback) callback(false, '生成完成');
    }
    return dataUrl;
  }

  root.CM_CARD = {
    renderCardDataUrl: renderCardDataUrl,
    saveOrPublishCard: saveOrPublishCard
  };
})(typeof window !== 'undefined' ? window : globalThis);
