(function (root) {
  'use strict';

  var STORAGE_KEY = 'crash_boulder_run_records_v1';
  var PERIOD_STORE_KEY = 'crash_boulder_run_period_best_v1';

  var PERIODS = [
    { id: 'day', label: '日榜' },
    { id: 'week', label: '周榜' },
    { id: 'month', label: '月榜' },
    { id: 'all', label: '总榜' }
  ];

  var currentPeriod = 'day';
  var cachedList = [];
  var cachedMyRank = { rank: 1, score: 0, nickname: '我（当前账号）', titleName: '丛林新兵' };

  function $(id) {
    return typeof document !== 'undefined' ? document.getElementById(id) : null;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getDateBuckets(now) {
    var d = now || new Date();
    var y = d.getFullYear();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    var dayKey = y + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
    var monthKey = y + '-' + (m < 10 ? '0' + m : m);
    var yearKey = String(y);
    var utc = new Date(Date.UTC(y, d.getMonth(), day));
    var dayNum = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
    var yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    var weekNo = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
    var weekKey = utc.getUTCFullYear() + '-W' + (weekNo < 10 ? '0' + weekNo : weekNo);
    return { day: dayKey, week: weekKey, month: monthKey, all: yearKey };
  }

  function loadBest() {
    var def = { bestDist: 0, bestScore: 0, bestCrates: 0, bestWumpas: 0, runs: 0 };
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return Object.assign(def, parsed);
      }
    } catch (e) {}
    return def;
  }

  function loadPeriodStore() {
    var bridge = root.xhsBridge || null;
    var raw = null;
    if (bridge && typeof bridge.getItem === 'function') {
      try { raw = bridge.getItem(PERIOD_STORE_KEY); } catch (e) {}
    } else {
      try {
        var str = localStorage.getItem(PERIOD_STORE_KEY);
        raw = str ? JSON.parse(str) : null;
      } catch (e) {}
    }
    if (!raw || typeof raw !== 'object') return { day: {}, week: {}, month: {}, all: 0 };
    return {
      day: (raw.day && typeof raw.day === 'object') ? raw.day : {},
      week: (raw.week && typeof raw.week === 'object') ? raw.week : {},
      month: (raw.month && typeof raw.month === 'object') ? raw.month : {},
      all: Number(raw.all) || 0
    };
  }

  function savePeriodStore(store) {
    var bridge = root.xhsBridge || null;
    if (bridge && typeof bridge.setItem === 'function') {
      try { bridge.setItem(PERIOD_STORE_KEY, store); } catch (e) {}
    } else {
      try { localStorage.setItem(PERIOD_STORE_KEY, JSON.stringify(store)); } catch (e) {}
    }
  }

  function recordPeriodDistance(meters) {
    var dist = Math.max(0, Math.round(Number(meters) || 0));
    var store = loadPeriodStore();
    var b = getDateBuckets();
    if (dist > (Number(store.day[b.day]) || 0)) store.day[b.day] = dist;
    if (dist > (Number(store.week[b.week]) || 0)) store.week[b.week] = dist;
    if (dist > (Number(store.month[b.month]) || 0)) store.month[b.month] = dist;
    if (dist > (Number(store.all) || 0)) store.all = dist;
    savePeriodStore(store);
    return store;
  }

  function getLocalPeriodBest(periodId) {
    var store = loadPeriodStore();
    var b = getDateBuckets();
    var bestAll = loadBest().bestDist || 0;
    if (periodId === 'day') return Number(store.day[b.day]) || 0;
    if (periodId === 'week') return Number(store.week[b.week]) || 0;
    if (periodId === 'month') return Number(store.month[b.month]) || 0;
    return Math.max(Number(store.all) || 0, bestAll);
  }

  function saveRun(snap) {
    var best = loadBest();
    best.runs = (best.runs || 0) + 1;
    var isNewRecord = false;
    var dist = Math.max(0, Math.round(snap.distance || 0));
    if (dist > best.bestDist) {
      best.bestDist = dist;
      isNewRecord = true;
    }
    if ((snap.score || 0) > best.bestScore) best.bestScore = snap.score || 0;
    if ((snap.cratesSmashed || 0) > best.bestCrates) best.bestCrates = snap.cratesSmashed || 0;
    if ((snap.wumpas || 0) > best.bestWumpas) best.bestWumpas = snap.wumpas || 0;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(best)); } catch (e) {}

    recordPeriodDistance(dist);
    submitDistance(dist);
    return { best: best, isNewRecord: isNewRecord };
  }

  function submitDistance(meters) {
    var dist = Math.max(0, Math.round(Number(meters) || 0));
    var bridge = root.xhsBridge || null;
    if (bridge && typeof bridge.submitScore === 'function' && dist > 0) {
      try {
        return Promise.resolve(bridge.submitScore({ board: 1, score: dist })).catch(function () {
          return { score: dist };
        });
      } catch (e) {}
    }
    return Promise.resolve({ score: dist });
  }

  function getRankTitle(dist) {
    var titles = (root.CrashRunConfig && root.CrashRunConfig.titles) || [];
    var chosen = '丛林新兵';
    for (var i = 0; i < titles.length; i++) {
      if (dist >= titles[i].minDist) chosen = titles[i].label;
    }
    return chosen;
  }

  function mergeAndSortBoard(rawArr, me, prof, localBest) {
    var myNick = (prof && (prof.nickName || prof.nickname || prof.name)) || '';
    myNick = String(myNick).trim() || '我（当前账号）';
    var myServerScore = (me && typeof me.score === 'number') ? Math.round(me.score) : 0;
    var showScore = Math.max(0, Math.round(Number(localBest) || 0), myServerScore);

    var merged = [];
    var hasMe = false;
    var arr = Array.isArray(rawArr) ? rawArr : [];

    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      if (!it || typeof it !== 'object') continue;
      var nm = String(it.nickname || it.nickName || '').trim();
      var sc = Math.max(0, Math.round(Number(it.score) || 0));
      var isSelf = !!it.isSelf || (myNick !== '我（当前账号）' && nm === myNick);
      if (isSelf) {
        hasMe = true;
        var finalMy = Math.max(showScore, sc);
        merged.push({ nickname: myNick, score: finalMy, isMe: true, titleName: getRankTitle(finalMy) });
      } else {
        merged.push({ nickname: nm || '神庙逃亡者', score: sc, isMe: false, titleName: getRankTitle(sc) });
      }
    }

    if (!hasMe) {
      merged.push({ nickname: myNick, score: showScore, isMe: true, titleName: getRankTitle(showScore) });
    }

    merged.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
      return 0;
    });

    var myRankNum = 1;
    var myFinalScore = showScore;
    for (var k = 0; k < merged.length; k++) {
      merged[k].rank = k + 1;
      if (merged[k].isMe) {
        myRankNum = k + 1;
        myFinalScore = merged[k].score;
      }
    }
    if (me && me.status === 'EXACT' && Number(me.rank) > 0 && hasMe) {
      myRankNum = Number(me.rank);
    }

    return {
      list: merged.slice(0, 50),
      myRank: { rank: myRankNum, score: myFinalScore, nickname: myNick, titleName: getRankTitle(myFinalScore) }
    };
  }

  function updateTabUI(periodId) {
    if (typeof document === 'undefined') return;
    var tabs = document.querySelectorAll('.lb-tab');
    for (var i = 0; i < tabs.length; i++) {
      var pid = tabs[i].getAttribute('data-period');
      tabs[i].classList.toggle('is-active', pid === periodId);
    }
  }

  function renderBoardDOM(periodId, list, myRank) {
    var listEl = $('lb-list');
    var myBarEl = $('lb-my-bar');
    var label = '日榜';
    for (var p = 0; p < PERIODS.length; p++) {
      if (PERIODS[p].id === periodId) { label = PERIODS[p].label; break; }
    }

    if (listEl) {
      var html = '';
      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        var topCls = item.rank === 1 ? ' top-1' : (item.rank === 2 ? ' top-2' : (item.rank === 3 ? ' top-3' : ''));
        var meCls = item.isMe ? ' is-me' : '';
        var badgeText = item.rank === 1 ? '冠' : (item.rank === 2 ? '亚' : (item.rank === 3 ? '季' : String(item.rank)));
        var selfTag = item.isMe ? '<span class="lb-me-tag">我</span>' : '';

        html +=
          '<div class="lb-row' + topCls + meCls + '">' +
            '<div class="lb-badge' + topCls + '">' + badgeText + '</div>' +
            '<div class="lb-info">' +
              '<div class="lb-nick-line">' +
                '<span class="lb-nick">' + escapeHtml(item.nickname) + '</span>' +
                selfTag +
              '</div>' +
              '<div class="lb-title-tag">' + escapeHtml(item.titleName) + '</div>' +
            '</div>' +
            '<div class="lb-score tabular">' + escapeHtml(String(item.score)) + ' m</div>' +
          '</div>';
      }
      listEl.innerHTML = html;
    }

    if (myBarEl && myRank) {
      myBarEl.innerHTML =
        '<div class="lb-my-left">' +
          '<div class="lb-my-lbl">' + escapeHtml(label) + '我的排位</div>' +
          '<div class="lb-my-name">' + escapeHtml(myRank.nickname) + ' · ' + escapeHtml(myRank.titleName) + '</div>' +
        '</div>' +
        '<div class="lb-my-right">' +
          '<div class="lb-my-rank">第 ' + myRank.rank + ' 名</div>' +
          '<div class="lb-my-dist tabular">' + escapeHtml(String(myRank.score)) + ' m</div>' +
        '</div>';
    }
  }

  function loadBoard(periodId) {
    var valid = (periodId === 'day' || periodId === 'week' || periodId === 'month' || periodId === 'all') ? periodId : 'day';
    currentPeriod = valid;
    updateTabUI(valid);

    var listEl = $('lb-list');
    if (listEl) {
      listEl.innerHTML = '<div class="lb-loading">正在读取实时排位数据...</div>';
    }

    var localBest = getLocalPeriodBest(valid);
    var bridge = root.xhsBridge || null;

    var pList = (bridge && typeof bridge.getRankList === 'function')
      ? Promise.resolve(bridge.getRankList({ board: 1, period: valid, limit: 30 })).catch(function () { return { data: [] }; })
      : Promise.resolve({ data: [] });
    var pMe = (bridge && typeof bridge.getMyRank === 'function')
      ? Promise.resolve(bridge.getMyRank({ board: 1, period: valid })).catch(function () { return null; })
      : Promise.resolve(null);
    var pProf = (bridge && typeof bridge.getUserProfile === 'function')
      ? Promise.resolve(bridge.getUserProfile()).catch(function () { return null; })
      : Promise.resolve(null);

    return Promise.all([pList, pMe, pProf]).then(function (res) {
      var rawArr = (res[0] && res[0].data) || [];
      var me = res[1] || null;
      var prof = res[2] || null;
      var result = mergeAndSortBoard(rawArr, me, prof, localBest);
      cachedList = result.list;
      cachedMyRank = result.myRank;
      renderBoardDOM(valid, cachedList, cachedMyRank);
      return { period: valid, list: cachedList, myRank: cachedMyRank };
    });
  }

  function renderScoreCard(snap, best) {
    var c = document.createElement('canvas');
    c.width = 720;
    c.height = 960;
    var g = c.getContext('2d');

    var grad = g.createLinearGradient(0, 0, 0, 960);
    grad.addColorStop(0, '#0b1e33');
    grad.addColorStop(0.55, '#132f4c');
    grad.addColorStop(1, '#1a2436');
    g.fillStyle = grad;
    g.fillRect(0, 0, 720, 960);

    g.strokeStyle = '#d97706';
    g.lineWidth = 6;
    g.strokeRect(24, 24, 672, 912);
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.lineWidth = 2;
    g.strokeRect(36, 36, 648, 888);

    g.fillStyle = '#ffffff';
    g.font = 'bold 42px sans-serif';
    g.textAlign = 'center';
    g.fillText('古惑狼：巨石大逃亡', 360, 108);

    g.fillStyle = '#cbd5e1';
    g.font = '24px sans-serif';
    g.fillText('3D 巨石追尾挑战战绩卡', 360, 148);

    g.fillStyle = '#0f2942';
    g.fillRect(64, 182, 592, 260);
    g.strokeStyle = '#38bdf8';
    g.lineWidth = 3;
    g.strokeRect(64, 182, 592, 260);

    g.fillStyle = '#57534e';
    g.beginPath();
    g.arc(360, 290, 96, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#292524';
    g.lineWidth = 6;
    g.stroke();

    g.fillStyle = '#ea580c';
    g.beginPath();
    g.arc(360, 340, 44, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = 'bold 26px sans-serif';
    g.fillText('CRASH', 360, 349);

    var dist = snap ? (snap.distance || 0) : (best.bestDist || 0);
    var crates = snap ? (snap.cratesSmashed || 0) : (best.bestCrates || 0);
    var wumpas = snap ? (snap.wumpas || 0) : (best.bestWumpas || 0);
    var title = getRankTitle(dist);

    g.fillStyle = '#ffffff';
    g.font = 'bold 84px sans-serif';
    g.fillText(dist + ' m', 360, 550);

    g.fillStyle = '#93c5fd';
    g.font = 'bold 30px sans-serif';
    g.fillText('称号：' + title, 360, 606);

    var stats = [
      { label: '碎箱总数', val: String(crates) },
      { label: '收集芒果', val: String(wumpas) },
      { label: '历史最佳', val: (best.bestDist || 0) + 'm' }
    ];
    for (var i = 0; i < 3; i++) {
      var bx = 64 + i * 204;
      g.fillStyle = '#1e3a5f';
      g.fillRect(bx, 648, 184, 136);
      g.strokeStyle = 'rgba(255,255,255,0.22)';
      g.lineWidth = 2;
      g.strokeRect(bx, 648, 184, 136);

      g.fillStyle = '#cbd5e1';
      g.font = '22px sans-serif';
      g.fillText(stats[i].label, bx + 92, 696);

      g.fillStyle = '#ffffff';
      g.font = 'bold 38px sans-serif';
      g.fillText(stats[i].val, bx + 92, 750);
    }

    g.fillStyle = '#94a3b8';
    g.font = '22px sans-serif';
    g.fillText('单指左右划屏 · 点击旋风转 · 上划跳跃 · 下划滑铲', 360, 845);

    g.fillStyle = '#ffffff';
    g.font = 'bold 26px sans-serif';
    g.fillText('摸鱼解压实验室', 360, 895);

    return c;
  }

  function exportCard(snap, mode, onDone) {
    var best = loadBest();
    var card = renderScoreCard(snap, best);
    var dataUrl = card.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;
    var cfg = root.CrashRunConfig || {};

    if (!mt || typeof mt.writeTempFile !== 'function') {
      try {
        var a = document.createElement('a');
        a.href = dataUrl;
        a.download = 'crash-boulder-run-card.png';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } catch (e) {}
      if (onDone) onDone(true, '已生成 720×960 战绩卡');
      return;
    }

    mt.writeTempFile({
      data: dataUrl,
      fileType: '.png',
      suffix: '.png',
      success: function (r) {
        var fp = (r && (r.filePath || r.tempFilePath || r.path)) || '';
        if (!fp) {
          if (onDone) onDone(false, '生成临时图片失败');
          return;
        }
        if (mode === 'save' && typeof mt.saveImageToPhotosAlbum === 'function') {
          mt.saveImageToPhotosAlbum({
            filePath: fp,
            success: function () { if (onDone) onDone(true, '已保存高清战绩卡到相册'); },
            fail: function () { if (onDone) onDone(false, '保存相册未完成'); }
          });
        } else if (typeof mt.postNote === 'function') {
          mt.postNote({
            title: cfg.shareTitle || '巨石在身后狂追太刺激，古惑狼旋风碎箱逃亡',
            content: cfg.shareContent || '',
            pageType: 'photo_publish',
            mediaInfo: { image_resources: [{ url: fp }] },
            success: function () {
              if (root.CrashRunAudio) root.CrashRunAudio.markNeedRevive();
              if (onDone) onDone(true, '即将打开发布页');
            },
            fail: function () {
              if (root.CrashRunAudio) root.CrashRunAudio.markNeedRevive();
              if (onDone) onDone(false, '唤起发布页未成功');
            }
          });
        } else {
          if (onDone) onDone(true, '已生成战绩卡');
        }
      },
      fail: function () {
        if (onDone) onDone(false, '写入临时文件失败');
      }
    });
  }

  root.CrashRunBoard = {
    loadBest: loadBest,
    saveRun: saveRun,
    getRankTitle: getRankTitle,
    loadBoard: loadBoard,
    submitDistance: submitDistance,
    getCurrentPeriod: function () { return currentPeriod; },
    getCachedList: function () { return cachedList; },
    getCachedMyRank: function () { return cachedMyRank; },
    renderScoreCard: renderScoreCard,
    exportCard: exportCard
  };
})(typeof window !== 'undefined' ? window : globalThis);
