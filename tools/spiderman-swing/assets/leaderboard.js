(function (root) {
  'use strict';

  var App = (root.SpiderSwingApp = root.SpiderSwingApp || {});
  var PERIOD_STORE_KEY = 'spiderman_swing_period_best_v1';

  var PERIODS = [
    { id: 'day', label: '日榜', posterTitle: '纽约高空荡丝 · 今日榜' },
    { id: 'week', label: '周榜', posterTitle: '纽约高空荡丝 · 本周榜' },
    { id: 'month', label: '月榜', posterTitle: '纽约高空荡丝 · 本月榜' },
    { id: 'all', label: '全年榜', posterTitle: '纽约高空荡丝 · 全年总榜' }
  ];

  var currentPeriod = 'day';
  var cachedList = [];
  var cachedMyRank = { rank: 1, score: 0, nickname: '我（当前账号）', titleName: '友善好邻居' };
  var uiBound = false;

  function $(id) {
    return typeof document !== 'undefined' ? document.getElementById(id) : null;
  }

  function getBridge() {
    return root.xhsBridge || null;
  }

  function formatMeters(m) {
    var s = String(Math.max(0, Math.round(Number(m) || 0)));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' 米';
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getPeriodMeta(periodId) {
    for (var i = 0; i < PERIODS.length; i++) {
      if (PERIODS[i].id === periodId) return PERIODS[i];
    }
    return PERIODS[0];
  }

  function getDateBuckets(now) {
    var d = now || new Date();
    var y = d.getFullYear();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    var dayKey = y + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
    var monthKey = y + '-' + (m < 10 ? '0' + m : m);
    var yearKey = String(y);
    // ISO 周编号（周一为每周第一天）
    var utc = new Date(Date.UTC(y, d.getMonth(), day));
    var dayNum = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
    var yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    var weekNo = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
    var weekKey = utc.getUTCFullYear() + '-W' + (weekNo < 10 ? '0' + weekNo : weekNo);
    return { day: dayKey, week: weekKey, month: monthKey, all: yearKey };
  }

  function loadPeriodStore() {
    var bridge = getBridge();
    var raw = null;
    if (bridge && typeof bridge.getItem === 'function') {
      raw = bridge.getItem(PERIOD_STORE_KEY);
    } else {
      try {
        var str = localStorage.getItem(PERIOD_STORE_KEY);
        raw = str ? JSON.parse(str) : null;
      } catch (e) {}
    }
    if (!raw || typeof raw !== 'object') {
      return { day: {}, week: {}, month: {}, all: 0 };
    }
    return {
      day: (raw.day && typeof raw.day === 'object') ? raw.day : {},
      week: (raw.week && typeof raw.week === 'object') ? raw.week : {},
      month: (raw.month && typeof raw.month === 'object') ? raw.month : {},
      all: Number(raw.all) || 0
    };
  }

  function savePeriodStore(store) {
    var bridge = getBridge();
    if (bridge && typeof bridge.setItem === 'function') {
      bridge.setItem(PERIOD_STORE_KEY, store);
    } else {
      try {
        localStorage.setItem(PERIOD_STORE_KEY, JSON.stringify(store));
      } catch (e) {}
    }
  }

  function recordLocalDistance(meters) {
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
    var pBest = 0;
    if (periodId === 'day') pBest = Number(store.day[b.day]) || 0;
    else if (periodId === 'week') pBest = Number(store.week[b.week]) || 0;
    else if (periodId === 'month') pBest = Number(store.month[b.month]) || 0;
    else pBest = Number(store.all) || 0;

    // 同步兼容历史全局最佳纪录
    var allBest = Number(store.all) || 0;
    if (App.game && typeof App.game.getBestMeters === 'function') {
      allBest = Math.max(allBest, Number(App.game.getBestMeters()) || 0);
    }
    if (periodId === 'all') return Math.max(pBest, allBest);
    return pBest;
  }

  function submitDistance(meters) {
    var dist = Math.max(0, Math.round(Number(meters) || 0));
    recordLocalDistance(dist);
    var bridge = getBridge();
    if (bridge && typeof bridge.submitScore === 'function' && dist > 0) {
      try {
        return Promise.resolve(bridge.submitScore({ board: 1, score: dist })).catch(function () {
          return { score: dist };
        });
      } catch (e) {
        return Promise.resolve({ score: dist });
      }
    }
    return Promise.resolve({ score: dist });
  }

  function resolveTitleName(meters) {
    if (App.getCityTitle) {
      return App.getCityTitle(meters).name;
    }
    return '友善好邻居';
  }

  function mergeAndSortBoard(rawArr, me, prof, localBest) {
    var myNick = (prof && (prof.nickName || prof.nickname || prof.name)) || '';
    myNick = String(myNick).trim() || '我（当前账号）';
    var myServerScore = (me && typeof me.score === 'number') ? Math.round(me.score) : 0;
    var showScore = Math.max(0, Math.round(Number(localBest) || 0), myServerScore);

    var merged = [];
    var hasMeInServer = false;
    var arr = Array.isArray(rawArr) ? rawArr : [];

    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      if (!it || typeof it !== 'object') continue;
      var nm = String(it.nickname || it.nickName || '').trim();
      if (nm.indexOf('本机历史最高纪录') !== -1 || nm.indexOf('挑战记录 #') !== -1) {
        continue;
      }
      var sc = Math.max(0, Math.round(Number(it.score) || 0));
      var isSelfRow = !!it.isSelf || (myNick !== '我（当前账号）' && nm === myNick);
      if (isSelfRow) {
        hasMeInServer = true;
        merged.push({
          nickname: myNick,
          score: Math.max(showScore, sc),
          isMe: true,
          titleName: resolveTitleName(Math.max(showScore, sc))
        });
      } else {
        merged.push({
          nickname: nm || '纽约蛛丝侠',
          score: sc,
          isMe: false,
          titleName: resolveTitleName(sc)
        });
      }
    }

    // 无论是否单人游玩，都将当前玩家合并进榜单重排，绝不显示“暂未上榜”
    if (!hasMeInServer) {
      merged.push({
        nickname: myNick,
        score: showScore,
        isMe: true,
        titleName: resolveTitleName(showScore)
      });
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
    if (me && me.status === 'EXACT' && Number(me.rank) > 0 && hasMeInServer) {
      myRankNum = Number(me.rank);
    }

    return {
      list: merged.slice(0, 50),
      myRank: {
        rank: myRankNum,
        score: myFinalScore,
        nickname: myNick,
        titleName: resolveTitleName(myFinalScore)
      }
    };
  }

  function updateTabUI(periodId) {
    if (typeof document === 'undefined') return;
    var tabs = document.querySelectorAll('.lb-tab');
    for (var i = 0; i < tabs.length; i++) {
      var pid = tabs[i].getAttribute('data-period');
      tabs[i].classList.toggle('active', pid === periodId);
    }
  }

  function renderBoardDOM(periodId, list, myRank) {
    var listEl = $('lb-list');
    var myBarEl = $('lb-my-bar');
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
            '<div class="lb-rank-badge' + topCls + '">' + badgeText + '</div>' +
            '<div class="lb-info">' +
              '<div class="lb-nick-line">' +
                '<span class="lb-nick">' + escapeHtml(item.nickname) + '</span>' +
                selfTag +
              '</div>' +
              '<div class="lb-title-tag">' + escapeHtml(item.titleName) + '</div>' +
            '</div>' +
            '<div class="lb-score">' + escapeHtml(formatMeters(item.score)) + '</div>' +
          '</div>';
      }
      listEl.innerHTML = html;
    }

    if (myBarEl && myRank) {
      var meta = getPeriodMeta(periodId);
      myBarEl.innerHTML =
        '<div class="lb-my-left">' +
          '<div class="lb-my-label">' + escapeHtml(meta.label) + '我的排位</div>' +
          '<div class="lb-my-name">' + escapeHtml(myRank.nickname) + ' · ' + escapeHtml(myRank.titleName) + '</div>' +
        '</div>' +
        '<div class="lb-my-right">' +
          '<div class="lb-my-rank">第 ' + myRank.rank + ' 名</div>' +
          '<div class="lb-my-dist">' + escapeHtml(formatMeters(myRank.score)) + '</div>' +
        '</div>';
    }
  }

  function loadBoard(periodId) {
    var valid = (periodId === 'day' || periodId === 'week' || periodId === 'month' || periodId === 'all') ? periodId : 'day';
    currentPeriod = valid;
    updateTabUI(valid);

    var listEl = $('lb-list');
    if (listEl) {
      listEl.innerHTML = '<div class="lb-loading">正在同步纽约高空排位数据...</div>';
    }

    var localBest = getLocalPeriodBest(valid);
    var bridge = getBridge();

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

      return {
        period: valid,
        list: cachedList,
        myRank: cachedMyRank
      };
    });
  }

  function isOpen() {
    var modal = $('modal-leaderboard');
    return !!(modal && modal.classList.contains('open'));
  }

  function open(periodId) {
    var modal = $('modal-leaderboard');
    if (!modal) return;
    if (App.Sound && typeof App.Sound.playClick === 'function') App.Sound.playClick();
    modal.classList.add('open');
    loadBoard(periodId || currentPeriod);
  }

  function close() {
    var modal = $('modal-leaderboard');
    if (!modal) return;
    modal.classList.remove('open');
  }

  function exportPoster(mode) {
    var cv = $('rank-canvas');
    if (!cv || !App.Renderer || typeof App.Renderer.renderLeaderboardPoster !== 'function') return;
    if (App.Sound && typeof App.Sound.unlock === 'function') App.Sound.unlock();

    var meta = getPeriodMeta(currentPeriod);
    App.Renderer.renderLeaderboardPoster(cv, {
      periodId: currentPeriod,
      periodLabel: meta.label,
      posterTitle: meta.posterTitle,
      list: cachedList,
      myRank: cachedMyRank
    });

    var url = cv.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;
    var showToast = (App.game && App.game.showToast) || function () {};

    if (mode === 'save') {
      if (mt && typeof mt.saveImageToPhotosAlbum === 'function' && typeof mt.writeTempFile === 'function' && App.game && App.game.writeTempFile) {
        var tempPath = '';
        showToast('正在保存晒榜海报到相册...');
        App.game.writeTempFile(mt, url, '.png')
          .then(function (r) {
            tempPath = (r && (r.filePath || r.tempFilePath)) || '';
            if (!tempPath) throw new Error('no-temp-file');
            return mt.saveImageToPhotosAlbum({ filePath: tempPath });
          })
          .then(
            function () {
              if (App.game.cleanupTempFile) App.game.cleanupTempFile(mt, tempPath);
              showToast('晒榜海报已保存到相册');
              if (App.Nudge) App.Nudge.triggerRecordBubble(true);
            },
            function () {
              if (App.game.cleanupTempFile) App.game.cleanupTempFile(mt, tempPath);
              showToast('保存失败，可以直接手机截屏哦');
            }
          );
        return;
      }
      if (App.game && App.game.downloadDataUrl) {
        App.game.downloadDataUrl(url, '蜘蛛侠城市荡丝-' + meta.label + '海报.png');
      }
      if (App.Nudge) App.Nudge.triggerRecordBubble(true);
      return;
    }

    var rkText = '第' + (cachedMyRank.rank || 1) + '名';
    var distText = formatMeters(cachedMyRank.score || 0);
    var title = ('纽约荡丝冲上' + meta.label + rkText + '，快来比拼').slice(0, 20);
    var content =
      '#小红书小工具 我在《蜘蛛侠：城市荡丝》' + meta.label + '拿下 ' + rkText + '！' +
      '单指高空荡丝飞跃 ' + distText + '，获得「' + (cachedMyRank.titleName || '友善好邻居') + '」称号，超音速霓虹夜景太上头了，分享给朋友一起来挑战！\n\n' +
      '#Alex游戏百宝箱 #蜘蛛侠城市荡丝 #解压小游戏 #休闲动作';

    if (!mt || typeof mt.postNote !== 'function') {
      showToast('已生成 720x960 晒榜海报，保存后可直接发小红书');
      if (App.game && App.game.downloadDataUrl) {
        App.game.downloadDataUrl(url, '蜘蛛侠城市荡丝-' + meta.label + '海报.png');
      }
      return;
    }

    function callPost(imgRef, cleanupPath) {
      return Promise.resolve(
        mt.postNote({
          title: title,
          content: content,
          pageType: 'photo_publish',
          mediaInfo: { image_resources: [{ url: imgRef }] }
        })
      ).then(function () {
        showToast('即将打开晒榜图文发布页');
        if (cleanupPath && App.game && App.game.cleanupTempFile) {
          setTimeout(function () {
            App.game.cleanupTempFile(mt, cleanupPath);
          }, 15000);
        }
      });
    }

    showToast('正在准备晒榜图文笔记...');
    if (typeof mt.writeTempFile === 'function' && App.game && App.game.writeTempFile) {
      var writtenPath = '';
      App.game.writeTempFile(mt, url, '.png')
        .then(function (r) {
          writtenPath = (r && (r.filePath || r.tempFilePath)) || '';
          if (!writtenPath) throw new Error('no-img-file');
          return callPost(writtenPath, writtenPath);
        })
        .catch(function () {
          if (writtenPath && App.game.cleanupTempFile) App.game.cleanupTempFile(mt, writtenPath);
          return callPost(url, '').catch(function () {
            showToast('打开发布页失败，可先点保存榜单图');
          });
        });
    } else {
      callPost(url, '').catch(function () {
        showToast('打开发布页失败，可先点保存榜单图');
      });
    }
  }

  function bindUI(bindFastTap) {
    if (uiBound || typeof document === 'undefined') return;
    uiBound = true;
    var tap = bindFastTap || App.bindFastTap;
    if (typeof tap !== 'function') return;

    var modal = $('modal-leaderboard');
    var card = $('lb-card');
    if (modal) {
      modal.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
      tap(modal, function (ev) {
        if (ev && ev.target === modal) {
          close();
        }
      });
    }
    if (card) {
      card.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
      card.addEventListener('click', function (ev) { ev.stopPropagation(); });
    }

    var closeBtn = $('btn-close-leaderboard');
    if (closeBtn) tap(closeBtn, close);

    var tabs = document.querySelectorAll('.lb-tab');
    for (var i = 0; i < tabs.length; i++) {
      (function (tabEl) {
        tap(tabEl, function () {
          var pid = tabEl.getAttribute('data-period') || 'day';
          if (App.Sound && typeof App.Sound.playClick === 'function') App.Sound.playClick();
          loadBoard(pid);
        });
      })(tabs[i]);
    }

    var btnSave = $('btn-lb-save');
    if (btnSave) tap(btnSave, function () { exportPoster('save'); });

    var btnPost = $('btn-lb-post');
    if (btnPost) tap(btnPost, function () { exportPoster('post'); });
  }

  App.Leaderboard = {
    PERIODS: PERIODS,
    bindUI: bindUI,
    open: open,
    close: close,
    isOpen: isOpen,
    loadBoard: loadBoard,
    submitDistance: submitDistance,
    exportPoster: exportPoster,
    mergeAndSortBoard: mergeAndSortBoard,
    getCurrentPeriod: function () { return currentPeriod; },
    getCachedState: function () { return { period: currentPeriod, list: cachedList, myRank: cachedMyRank }; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
