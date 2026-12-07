(function (root) {
  'use strict';

  var STORAGE_KEY = 'serpent_out_records_v1';

  function loadRecords() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function saveRecord(entry) {
    var list = loadRecords();
    list.push({
      level: entry.level || 1,
      clearedCount: entry.clearedCount || 0,
      totalStars: entry.totalStars || 0,
      brainAge: entry.brainAge || 22,
      brainTitle: entry.brainTitle || '星光解谜师',
      at: Date.now()
    });
    list.sort(function (a, b) {
      return (b.level - a.level) || (b.totalStars - a.totalStars);
    });
    list = list.slice(0, 10);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (e) {}
    return list;
  }

  function renderCardCanvas(stats, cfg) {
    var cv = document.createElement('canvas');
    cv.width = 720;
    cv.height = 960;
    var ctx = cv.getContext('2d');

    var grad = ctx.createLinearGradient(0, 0, 0, 960);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(0.55, '#172554');
    grad.addColorStop(1, '#091124');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 720, 960);

    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 10;
    ctx.strokeRect(20, 20, 680, 920);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 46px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('小蛇打结了 · 战绩卡', 360, 118);

    ctx.fillStyle = '#bae6fd';
    ctx.font = '600 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('彩色灵蛇解结出逃 · 思维脑龄测算', 360, 170);

    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(64, 224, 592, 460, 24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('实时思维脑龄', 360, 294);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 92px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(String(stats.brainAge || 22) + ' 岁', 360, 398);

    ctx.fillStyle = '#7dd3fc';
    ctx.font = '700 28px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText((stats.brainTitle || '星光解谜师') + ' · 击败 ' + String(stats.percentile || 88) + '% 玩家', 360, 462);

    var items = [
      { label: '最高关卡', val: '第 ' + String(stats.level || 1) + ' 关' },
      { label: '累计星级', val: String(stats.totalStars || 0) + ' 星' },
      { label: '当前连胜', val: String(stats.winStreak || 0) + ' 局' }
    ];
    for (var i = 0; i < items.length; i++) {
      var x = 160 + i * 200;
      ctx.fillStyle = '#bae6fd';
      ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(items[i].label, x, 558);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 32px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(items[i].val, x, 610);
    }

    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(100, 790, 520, 82, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 28px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText((cfg && cfg.brandName) || '摸鱼解压实验室', 360, 840);

    return cv;
  }

  function exportCard(stats, cfg, mode, onDone) {
    var cv = renderCardCanvas(stats, cfg);
    var dataUrl = cv.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;

    if (!mt || typeof mt.writeTempFile !== 'function') {
      try {
        var a = document.createElement('a');
        a.href = dataUrl;
        a.download = 'serpent-out-card.png';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } catch (e) {}
      if (onDone) onDone(true, '已保存战绩卡');
      return;
    }

    mt.writeTempFile({
      data: dataUrl,
      fileType: '.png',
      suffix: '.png',
      success: function (res) {
        var p = res && (res.filePath || res.tempFilePath || res.path);
        if (mode === 'post' && typeof mt.postNote === 'function') {
          mt.postNote({
            title: (cfg && cfg.shareTitle) || '小蛇打结了：一步找准出口全盘顺滑飞走',
            content: (cfg && cfg.shareContent) || '',
            pageType: 'photo_publish',
            mediaInfo: { image_resources: [{ url: p }] },
            complete: function () {
              if (root.SerpentAudio) {
                if (typeof root.SerpentAudio.markNeedRevive === 'function') root.SerpentAudio.markNeedRevive();
                if (typeof root.SerpentAudio.reviveOnShow === 'function') root.SerpentAudio.reviveOnShow();
              }
              if (onDone) onDone(true, '已调起图文发布');
            }
          });
        } else if (typeof mt.saveImageToPhotosAlbum === 'function') {
          mt.saveImageToPhotosAlbum({
            filePath: p,
            success: function () { if (onDone) onDone(true, '已保存到系统相册'); },
            fail: function () { if (onDone) onDone(false, '保存相册未授权'); }
          });
        }
      },
      fail: function () {
        if (onDone) onDone(false, '生成战绩图片失败');
      }
    });
  }

  var api = {
    loadRecords: loadRecords,
    saveRecord: saveRecord,
    renderCardCanvas: renderCardCanvas,
    exportCard: exportCard
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.SerpentLeaderboard = api;
  }
})(typeof window !== 'undefined' ? window : global);
