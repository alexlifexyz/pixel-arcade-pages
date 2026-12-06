(function (root) {
  'use strict';

  var STORAGE_KEY = 'waterfall_desk_records_v1';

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
      score: entry.score || 0,
      dropped: entry.dropped || 0,
      bestCascade: entry.bestCascade || 0,
      collected: entry.collected || 0,
      at: Date.now()
    });
    list.sort(function (a, b) {
      return b.score - a.score;
    });
    list = list.slice(0, 8);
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
    grad.addColorStop(0, '#0c2340');
    grad.addColorStop(1, '#1b4470');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 720, 960);

    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 10;
    ctx.strokeRect(20, 20, 680, 920);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 44px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('桌面瀑布叠叠乐 · 战绩', 360, 120);

    ctx.fillStyle = '#bae6fd';
    ctx.font = '600 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('物理叠片滑落 · 悬崖连落时刻', 360, 170);

    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(64, 230, 592, 430, 24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 24px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('累计滑落总分', 360, 300);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 92px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(String(stats.score || 0), 360, 405);

    var items = [
      { label: '滑落圆片', val: (stats.dropped || 0) + ' 枚' },
      { label: '最高连落', val: (stats.bestCascade || 0) + ' 连击' },
      { label: '图鉴收集', val: (stats.collected || 0) + ' / 12' }
    ];
    for (var i = 0; i < items.length; i++) {
      var x = 160 + i * 200;
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '600 22px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(items[i].label, x, 515);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 32px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(items[i].val, x, 565);
    }

    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(100, 790, 520, 82, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 28px -apple-system, BlinkMacSystemFont, sans-serif';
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
        a.download = 'waterfall-desk-card.png';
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
            title: (cfg && cfg.shareTitle) || '物理瀑布叠叠乐：一落下去全盘瀑布',
            content: (cfg && cfg.shareContent) || '',
            pageType: 'photo_publish',
            mediaInfo: { image_resources: [{ url: p }] },
            complete: function () {
              if (root.WaterfallDeskAudio) {
                if (typeof root.WaterfallDeskAudio.markNeedRevive === 'function') root.WaterfallDeskAudio.markNeedRevive();
                root.WaterfallDeskAudio.reviveOnShow();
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
    root.WaterfallDeskLeaderboard = api;
  }
})(typeof window !== 'undefined' ? window : global);
