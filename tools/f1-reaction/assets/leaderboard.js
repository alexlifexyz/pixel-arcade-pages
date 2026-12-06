(function (root) {
  'use strict';

  var cfg = root.F1Config || {};
  var lbCfg = cfg.leaderboard || {};
  var SCORE_BASE = lbCfg.scoreBase || 10000;
  var BOARD_SINGLE = lbCfg.boardSingle || 1;
  var BOARD_SERIES = lbCfg.boardSeries || 2;
  var STORAGE_KEY = 'f1_paddock_period_best_v2';

  var currentPeriod = 'day'; // 'day' | 'week' | 'month' | 'all'
  var currentBoard = BOARD_SINGLE; // 1 = 单次极限 | 2 = 5连发均值
  var cachedRows = [];
  var cachedMyRank = null;
  var cachedProfile = null;
  var periodStore = null;

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function getPeriodKeys(dateObj) {
    var d = dateObj || new Date();
    var y = d.getFullYear();
    var m = pad2(d.getMonth() + 1);
    var day = pad2(d.getDate());

    // ISO 周编号（周一为一周起点）
    var utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    var dayNum = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
    var yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    var weekNo = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);

    return {
      day: y + '-' + m + '-' + day,
      week: utc.getUTCFullYear() + '-W' + pad2(weekNo),
      month: y + '-' + m,
      all: String(y)
    };
  }

  function msToScore(ms) {
    var n = Math.round(Number(ms) || 0);
    if (n <= 0) return 0;
    return Math.max(1, Math.round(SCORE_BASE - n));
  }

  function scoreToMs(score) {
    var s = Number(score) || 0;
    if (s <= 0) return 0;
    return Math.max(1, Math.round(SCORE_BASE - s));
  }

  function matchTierByMs(ms) {
    var tiers = (root.F1Config && root.F1Config.tiers) || [];
    for (var i = 0; i < tiers.length; i++) {
      if (ms <= tiers[i].maxMs) return tiers[i];
    }
    return tiers[tiers.length - 1] || { title: '职业车手级', shortTitle: '职业级', color: '#00F5A0' };
  }

  function loadPeriodStore() {
    if (periodStore) return periodStore;
    var data = null;
    try {
      if (root.xhsBridge && typeof root.xhsBridge.getItem === 'function') {
        data = root.xhsBridge.getItem(STORAGE_KEY);
      }
    } catch (e) {}
    if (!data || typeof data !== 'object') {
      try {
        var raw = localStorage.getItem(STORAGE_KEY);
        if (raw) data = JSON.parse(raw);
      } catch (e) {}
    }
    periodStore = (data && typeof data === 'object') ? data : {};
    return periodStore;
  }

  function savePeriodStore() {
    if (!periodStore) return;
    try {
      if (root.xhsBridge && typeof root.xhsBridge.setItem === 'function') {
        root.xhsBridge.setItem(STORAGE_KEY, periodStore);
      }
    } catch (e) {}
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(periodStore));
    } catch (e) {}
  }

  function recordLocalBest(board, ms) {
    var cleanMs = Math.max(1, Math.round(Number(ms) || 0));
    if (!cleanMs) return;
    var store = loadPeriodStore();
    var keys = getPeriodKeys();
    var bKey = 'b' + board;
    if (!store[bKey]) store[bKey] = {};
    var periods = ['day', 'week', 'month', 'all'];
    for (var i = 0; i < periods.length; i++) {
      var p = periods[i];
      var slot = store[bKey][p];
      if (!slot || slot.k !== keys[p] || !slot.ms || cleanMs < slot.ms) {
        store[bKey][p] = { k: keys[p], ms: cleanMs };
      }
    }
    savePeriodStore();
  }

  function getLocalPeriodBestMs(board, period) {
    var store = loadPeriodStore();
    var keys = getPeriodKeys();
    var bKey = 'b' + board;
    var slot = store[bKey] && store[bKey][period];
    if (slot && slot.k === keys[period] && slot.ms > 0) {
      return Number(slot.ms);
    }
    // 兼容从 game.js 存的历史最佳
    var fallbackKey = board === BOARD_SERIES ? 'f1_best_series' : 'f1_best_single';
    var fb = 0;
    try { fb = Number(localStorage.getItem(fallbackKey)) || 0; } catch (e) {}
    if (fb > 0 && period === 'all') return fb;
    if (fb > 0) return fb;
    return 0;
  }

  function submitReactionMs(ms, mode) {
    var cleanMs = Math.max(1, Math.round(Number(ms) || 0));
    if (!cleanMs) return Promise.resolve({ score: 0 });
    var board = mode === 'series' ? BOARD_SERIES : BOARD_SINGLE;
    recordLocalBest(board, cleanMs);

    var score = msToScore(cleanMs);
    if (root.xhsBridge && typeof root.xhsBridge.submitScore === 'function') {
      try {
        return Promise.resolve(root.xhsBridge.submitScore({ board: board, score: score })).catch(function () {
          return { score: score };
        });
      } catch (e) {
        return Promise.resolve({ score: score });
      }
    }
    return Promise.resolve({ score: score });
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function extractAvatar(item) {
    if (!item || typeof item !== 'object') return '';
    var bag = [item];
    if (item.user) bag.push(item.user);
    if (item.userInfo) bag.push(item.userInfo);
    for (var i = 0; i < bag.length; i++) {
      var row = bag[i];
      if (!row) continue;
      var cands = [row.avatar, row.avatarUrl, row.avatar_url];
      for (var j = 0; j < cands.length; j++) {
        var src = cands[j];
        if (typeof src !== 'string') continue;
        var trimmed = src.trim();
        if (!trimmed || trimmed.length > 2048 || /^javascript:/i.test(trimmed)) continue;
        if (/^(https?:|data:image\/|blob:)/i.test(trimmed)) return trimmed;
        if (trimmed.charAt(0) === '/' || trimmed.indexOf('./') === 0) return trimmed;
      }
    }
    return '';
  }

  function buildMergedBoard(rawArr, mine, prof, localBestMs) {
    var myNick = (prof && (prof.nickName || prof.nickname || prof.name)) || '我（当前车手）';
    var myAvatar = extractAvatar(prof);
    var localScore = localBestMs > 0 ? msToScore(localBestMs) : 0;
    var serverMineScore = (mine && mine.score > 0) ? Number(mine.score) : 0;
    var myBestScore = Math.max(localScore, serverMineScore);

    var merged = [];
    var hasMeInServer = false;
    var list = Array.isArray(rawArr) ? rawArr : [];

    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (!it || !it.score || Number(it.score) <= 0) continue;
      var nm = String(it.nickname || it.nickName || '').trim();
      // 过滤 xhs-bridge 本地 mock 占位文案
      if (nm.indexOf('本机历史最高纪录') !== -1 || nm.indexOf('挑战记录 #') !== -1) continue;

      var itemScore = Number(it.score) || 0;
      var isSelfRow = !!(it.isSelf || (nm && nm === myNick));
      if (isSelfRow) {
        hasMeInServer = true;
        var finalScore = Math.max(myBestScore, itemScore);
        merged.push({
          nickname: myNick,
          avatar: extractAvatar(it) || myAvatar,
          score: finalScore,
          ms: scoreToMs(finalScore),
          isMe: true
        });
      } else {
        merged.push({
          nickname: nm || '围场车手',
          avatar: extractAvatar(it),
          score: itemScore,
          ms: scoreToMs(itemScore),
          isMe: false
        });
      }
    }

    // 只要本人有成绩，必合入榜单；单人游玩时立刻排第 1 名，绝不出现「暂未上榜」
    if (!hasMeInServer && myBestScore > 0) {
      merged.push({
        nickname: myNick,
        avatar: myAvatar,
        score: myBestScore,
        ms: scoreToMs(myBestScore),
        isMe: true
      });
    }

    // 按积分从高到低（即毫秒越小越靠前）排序；同分时本人优先
    merged.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
      return 0;
    });

    var myRankNum = 0;
    var myFinalScore = myBestScore;
    for (var k = 0; k < merged.length; k++) {
      merged[k].rank = k + 1;
      if (merged[k].isMe) {
        myRankNum = k + 1;
        myFinalScore = merged[k].score;
      }
    }

    if (hasMeInServer && mine && mine.status === 'EXACT' && Number(mine.rank) > 0) {
      myRankNum = Number(mine.rank);
    }

    return {
      rows: merged,
      myRank: myRankNum > 0
        ? { rank: myRankNum, score: myFinalScore, ms: scoreToMs(myFinalScore), nickname: myNick }
        : { rank: 0, score: 0, ms: 0, nickname: myNick }
    };
  }

  function fetchBoard(period, board) {
    var p = period || currentPeriod || 'day';
    var b = board || currentBoard || BOARD_SINGLE;
    var localBestMs = getLocalPeriodBestMs(b, p);
    var bridge = root.xhsBridge;

    var pList = (bridge && typeof bridge.getRankList === 'function')
      ? Promise.resolve(bridge.getRankList({ board: b, period: p, limit: 50 })).catch(function () { return { data: [] }; })
      : Promise.resolve({ data: [] });

    var pMe = (bridge && typeof bridge.getMyRank === 'function')
      ? Promise.resolve(bridge.getMyRank({ board: b, period: p })).catch(function () { return null; })
      : Promise.resolve(null);

    var pProf = cachedProfile
      ? Promise.resolve(cachedProfile)
      : ((bridge && typeof bridge.getUserProfile === 'function')
        ? Promise.resolve(bridge.getUserProfile()).then(function (u) {
            if (u) cachedProfile = u;
            return u;
          }).catch(function () { return null; })
        : Promise.resolve(null));

    return Promise.all([pList, pMe, pProf]).then(function (res) {
      var rawArr = (res[0] && res[0].data) || [];
      var mine = res[1] || null;
      var prof = res[2] || null;
      var built = buildMergedBoard(rawArr, mine, prof, localBestMs);
      cachedRows = built.rows;
      cachedMyRank = built.myRank;
      return {
        period: p,
        board: b,
        rows: built.rows,
        myRank: built.myRank
      };
    });
  }

  function getPeriodMeta(periodId) {
    var list = lbCfg.periods || [
      { id: 'day', label: '日榜', posterTitle: '今日围场极速榜' },
      { id: 'week', label: '周榜', posterTitle: '本周围场极速榜' },
      { id: 'month', label: '月榜', posterTitle: '本月围场极速榜' },
      { id: 'all', label: '全年榜', posterTitle: '全年围场总冠军榜' }
    ];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === periodId) return list[i];
    }
    return list[0];
  }

  function avatarHtml(name, src) {
    var ch = escapeHtml(String(name || '车').slice(0, 1));
    var ph = '<div class="rank-avatar-ph">' + ch + '</div>';
    if (!src) return ph;
    return '<img class="rank-avatar" src="' + escapeHtml(src) + '" alt="" />' +
      '<div class="rank-avatar-ph rank-avatar-hide">' + ch + '</div>';
  }

  function bindAvatarFallbacks(container) {
    if (!container) return;
    var imgs = container.querySelectorAll('.rank-avatar');
    for (var i = 0; i < imgs.length; i++) {
      imgs[i].addEventListener('error', function () {
        this.style.display = 'none';
        var next = this.nextElementSibling;
        if (next) next.classList.remove('rank-avatar-hide');
      });
    }
  }

  function updateTabUI() {
    if (typeof document === 'undefined') return;
    var pTabs = document.querySelectorAll('.rank-period-tab');
    for (var i = 0; i < pTabs.length; i++) {
      var pid = pTabs[i].getAttribute('data-period');
      pTabs[i].classList.toggle('active', pid === currentPeriod);
    }
    var bTabs = document.querySelectorAll('.rank-board-btn');
    for (var j = 0; j < bTabs.length; j++) {
      var bid = Number(bTabs[j].getAttribute('data-board')) || BOARD_SINGLE;
      bTabs[j].classList.toggle('active', bid === currentBoard);
    }
  }

  function renderUI(period, board) {
    if (period) currentPeriod = period;
    if (board) currentBoard = board;
    updateTabUI();

    var listEl = document.getElementById('rank-list-body');
    var meBar = document.getElementById('rank-my-summary');
    if (listEl) {
      listEl.innerHTML = '<div class="rank-empty">正在读取围场实时排位...</div>';
    }
    if (meBar) {
      meBar.textContent = '我的排位：正在同步数据...';
    }

    return fetchBoard(currentPeriod, currentBoard).then(function (data) {
      if (!listEl) return data;
      var rows = data.rows || [];
      var my = data.myRank || { rank: 0, ms: 0, nickname: '我（当前车手）' };

      if (meBar) {
        if (my.rank > 0 && my.ms > 0) {
          var myTier = matchTierByMs(my.ms);
          meBar.innerHTML =
            '<span class="me-pos">NO.' + my.rank + '</span>' +
            '<span class="me-nick">' + escapeHtml(my.nickname) + '</span>' +
            '<span class="me-score">' + (my.ms / 1000).toFixed(3) + ' s · ' + escapeHtml(myTier.shortTitle || myTier.title) + '</span>';
        } else {
          meBar.innerHTML = '<span class="me-nick">完成首轮发车测速后自动记入当前榜单第 1 名</span>';
        }
      }

      if (!rows.length) {
        listEl.innerHTML =
          '<div class="rank-empty">当前榜单虚位以待，立即完成一轮发车测速抢占第 1 名！</div>';
        return data;
      }

      var html = '';
      var limit = Math.min(50, rows.length);
      for (var i = 0; i < limit; i++) {
        var r = rows[i];
        var tier = matchTierByMs(r.ms);
        var topClass = r.rank === 1 ? ' rank-top-1' : r.rank === 2 ? ' rank-top-2' : r.rank === 3 ? ' rank-top-3' : '';
        var meClass = r.isMe ? ' rank-row-me' : '';
        var badge = r.rank <= 3 ? ('P' + r.rank) : String(r.rank);
        html +=
          '<div class="rank-row' + topClass + meClass + '">' +
            '<div class="rank-col-no">' + badge + '</div>' +
            '<div class="rank-col-user">' +
              avatarHtml(r.nickname, r.avatar) +
              '<div class="rank-user-meta">' +
                '<div class="rank-user-name">' + escapeHtml(r.nickname) + (r.isMe ? '<span class="rank-me-tag">我</span>' : '') + '</div>' +
                '<div class="rank-user-tier" style="color:' + (tier.color || '#00F5A0') + ';">' + escapeHtml(tier.shortTitle || tier.title) + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="rank-col-ms">' + (r.ms / 1000).toFixed(3) + ' s</div>' +
          '</div>';
      }
      listEl.innerHTML = html;
      bindAvatarFallbacks(listEl);
      return data;
    });
  }

  function openModal(initialBoard) {
    if (initialBoard === BOARD_SINGLE || initialBoard === BOARD_SERIES) {
      currentBoard = initialBoard;
    }
    var modal = document.getElementById('rank-modal');
    if (modal) {
      modal.classList.add('open');
      modal.style.display = 'flex';
    }
    return renderUI(currentPeriod, currentBoard);
  }

  function closeModal() {
    var modal = document.getElementById('rank-modal');
    if (modal) {
      modal.classList.remove('open');
      modal.style.display = 'none';
    }
  }

  function exportRankPoster(action, toastFn) {
    var showToast = typeof toastFn === 'function' ? toastFn : function () {};
    if (!root.F1LicenseCard || typeof root.F1LicenseCard.generateRankPoster !== 'function') {
      showToast('榜单海报模块未就绪');
      return;
    }
    var meta = getPeriodMeta(currentPeriod);
    var my = cachedMyRank && cachedMyRank.ms > 0
      ? cachedMyRank
      : { rank: 1, ms: getLocalPeriodBestMs(currentBoard, currentPeriod) || 185, nickname: (cachedProfile && (cachedProfile.nickName || cachedProfile.nickname)) || '我（当前车手）' };

    var dataUrl = root.F1LicenseCard.generateRankPoster({
      periodTitle: meta.posterTitle,
      board: currentBoard,
      myRank: my,
      list: cachedRows
    });

    if (action === 'save') {
      root.F1LicenseCard.saveImage(dataUrl, function (ok, msg) {
        showToast(ok ? '围场榜单海报已保存到相册' : (msg || '保存失败'));
      }, 'f1-paddock-rank-' + currentPeriod + '.png');
      return;
    }

    var msStr = (my.ms / 1000).toFixed(3) + '秒';
    var title = ('F1发车冲上' + meta.label + '第' + (my.rank || 1) + '名，' + msStr).slice(0, 20);
    var content =
      '#小红书小工具 我在 F1 极速发车反应拿下' + meta.label + '第 ' + (my.rank || 1) + ' 名，最好成绩 ' + msStr +
      '！五灯全灭瞬间弹射起步对决现役冠军幽灵车，分享给朋友一起来测手速！\n\n' +
      '#Alex游戏百宝箱 #F1极速发车反应 #反应速度测试';

    root.F1LicenseCard.shareCard(dataUrl, { title: title, content: content }, function (ok, msg) {
      if (msg) showToast(msg);
    });
  }

  var F1Leaderboard = {
    BOARD_SINGLE: BOARD_SINGLE,
    BOARD_SERIES: BOARD_SERIES,
    msToScore: msToScore,
    scoreToMs: scoreToMs,
    getPeriodKeys: getPeriodKeys,
    submitReactionMs: submitReactionMs,
    getLocalPeriodBestMs: getLocalPeriodBestMs,
    buildMergedBoard: buildMergedBoard,
    fetchBoard: fetchBoard,
    renderUI: renderUI,
    openModal: openModal,
    closeModal: closeModal,
    exportRankPoster: exportRankPoster,
    getCurrentPeriod: function () { return currentPeriod; },
    getCurrentBoard: function () { return currentBoard; },
    getCachedMyRank: function () { return cachedMyRank; },
    getCachedProfile: function () { return cachedProfile; }
  };

  root.F1Leaderboard = F1Leaderboard;
})(typeof window !== 'undefined' ? window : this);
