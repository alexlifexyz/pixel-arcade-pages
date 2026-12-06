// 马里奥中国城市巡游 3D - 日/周/月/全年四榜系统、720x960 晒榜海报、顶部胶囊避让与防穿透交互
(function (root) {
  "use strict";

  var PERIOD_STORE_KEY = "mct_3d_period_best_v1";
  var PERIODS = [
    { id: "day", label: "日榜", posterTitle: "中国城市巡游 · 今日榜" },
    { id: "week", label: "周榜", posterTitle: "中国城市巡游 · 本周榜" },
    { id: "month", label: "月榜", posterTitle: "中国城市巡游 · 本月榜" },
    { id: "all", label: "全年榜", posterTitle: "中国城市巡游 · 全年总榜" }
  ];

  var currentPeriod = "day";
  var cachedList = [];
  var cachedMyRank = { rank: 1, score: 0, nickname: "我（当前旅人）", titleName: "启程旅人" };
  var uiBound = false;
  var tipTimer = null;

  function $(id) {
    return typeof document !== "undefined" ? document.getElementById(id) : null;
  }

  function getBridge() {
    return root.xhsBridge || null;
  }

  function showToast(msg) {
    var el = $("lab-toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._lbTimer);
    el._lbTimer = setTimeout(function () {
      if (el.textContent === msg) el.classList.remove("show");
    }, 1800);
  }

  // 防穿透纯 JS 绑定（同时支持 touchend 与 click，杜绝点透底层掌机画布，零内联 onclick）
  function bindFastTap(el, handler) {
    if (!el || typeof handler !== "function") return;
    var lastTime = 0;
    var sx = 0;
    var sy = 0;
    var moved = false;
    el.addEventListener("touchstart", function (ev) {
      ev.stopPropagation();
      moved = false;
      if (ev.touches && ev.touches[0]) {
        sx = ev.touches[0].clientX;
        sy = ev.touches[0].clientY;
      }
    }, { passive: true });
    el.addEventListener("touchmove", function (ev) {
      if (ev.touches && ev.touches[0]) {
        var dx = ev.touches[0].clientX - sx;
        var dy = ev.touches[0].clientY - sy;
        if (dx * dx + dy * dy > 144) moved = true;
      }
    }, { passive: true });
    function trigger(ev) {
      if (ev) {
        ev.stopPropagation();
        if (ev.type === "touchend") {
          if (moved) return;
          if (ev.cancelable) ev.preventDefault();
        }
      }
      var now = Date.now();
      if (now - lastTime < 260) return;
      lastTime = now;
      handler(ev);
    }
    el.addEventListener("touchend", trigger, { passive: false });
    el.addEventListener("click", trigger);
  }

  // 动态避让小红书顶部原生胶囊（返回 / 分享 / ···）
  function computeTopInsetFromWindowInfo(info) {
    if (!info || typeof info !== "object") return 60;
    var safeTop = (info.safeArea && Number(info.safeArea.top)) || Number(info.statusBarHeight) || 0;
    var maxMenuBottom = 0;
    var mb = info.menuButtons;
    if (mb && typeof mb === "object") {
      var keys = Object.keys(mb);
      for (var i = 0; i < keys.length; i++) {
        var btn = mb[keys[i]];
        if (btn && typeof btn.bottom === "number" && btn.bottom > maxMenuBottom) {
          maxMenuBottom = btn.bottom;
        }
      }
    }
    return Math.ceil(Math.max(60, safeTop + 52, maxMenuBottom + 10));
  }

  function applyTopSafeInset() {
    var bridge = getBridge();
    if (!bridge || typeof bridge.windowInfo !== "function") return;
    bridge.windowInfo(function (info) {
      if (!info) return;
      var inset = computeTopInsetFromWindowInfo(info);
      if (typeof document !== "undefined" && document.documentElement) {
        document.documentElement.style.setProperty("--xhs-top-inset", inset + "px");
      }
    });
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatScore(sc) {
    var s = String(Math.max(0, Math.round(Number(sc) || 0)));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + " 分";
  }

  function resolveTitleName(score) {
    var sc = Math.max(0, Number(score) || 0);
    if (sc >= 25000) return "传奇国潮冠军";
    if (sc >= 15000) return "八城全通大师";
    if (sc >= 8000) return "神州巡游高手";
    if (sc >= 3000) return "城市打卡达人";
    return "启程旅人";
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
    var dayKey = y + "-" + (m < 10 ? "0" + m : m) + "-" + (day < 10 ? "0" + day : day);
    var monthKey = y + "-" + (m < 10 ? "0" + m : m);
    var yearKey = String(y);
    var utc = new Date(Date.UTC(y, d.getMonth(), day));
    var dayNum = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
    var yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    var weekNo = Math.ceil((((utc - yearStart) / 86400000) + 1) / 7);
    var weekKey = utc.getUTCFullYear() + "-W" + (weekNo < 10 ? "0" + weekNo : weekNo);
    return { day: dayKey, week: weekKey, month: monthKey, all: yearKey };
  }

  function loadPeriodStore() {
    var bridge = getBridge();
    var raw = null;
    if (bridge && typeof bridge.getItem === "function") {
      raw = bridge.getItem(PERIOD_STORE_KEY);
    } else {
      try {
        var str = localStorage.getItem(PERIOD_STORE_KEY);
        raw = str ? JSON.parse(str) : null;
      } catch (e) {}
    }
    if (!raw || typeof raw !== "object") {
      return { day: {}, week: {}, month: {}, all: 0, citiesCount: 1 };
    }
    return {
      day: (raw.day && typeof raw.day === "object") ? raw.day : {},
      week: (raw.week && typeof raw.week === "object") ? raw.week : {},
      month: (raw.month && typeof raw.month === "object") ? raw.month : {},
      all: Number(raw.all) || 0,
      citiesCount: Math.max(1, Number(raw.citiesCount) || 1)
    };
  }

  function savePeriodStore(store) {
    var bridge = getBridge();
    if (bridge && typeof bridge.setItem === "function") {
      bridge.setItem(PERIOD_STORE_KEY, store);
    } else {
      try {
        localStorage.setItem(PERIOD_STORE_KEY, JSON.stringify(store));
      } catch (e) {}
    }
  }

  function countMask(mask) {
    var m = Number(mask) || 1;
    var c = 0;
    for (var i = 0; i < 8; i++) {
      if (m & (1 << i)) c++;
    }
    return Math.max(1, c);
  }

  function recordLocalScore(score, citiesMask) {
    var cleanScore = Math.max(0, Math.round(Number(score) || 0));
    var store = loadPeriodStore();
    var b = getDateBuckets();
    if (cleanScore > (Number(store.day[b.day]) || 0)) store.day[b.day] = cleanScore;
    if (cleanScore > (Number(store.week[b.week]) || 0)) store.week[b.week] = cleanScore;
    if (cleanScore > (Number(store.month[b.month]) || 0)) store.month[b.month] = cleanScore;
    if (cleanScore > (Number(store.all) || 0)) store.all = cleanScore;
    var vc = countMask(citiesMask);
    if (vc > (store.citiesCount || 1)) store.citiesCount = vc;
    savePeriodStore(store);
    return store;
  }

  function getLocalPeriodBest(periodId) {
    var store = loadPeriodStore();
    var b = getDateBuckets();
    if (periodId === "day") return Number(store.day[b.day]) || 0;
    if (periodId === "week") return Number(store.week[b.week]) || 0;
    if (periodId === "month") return Number(store.month[b.month]) || 0;
    return Number(store.all) || 0;
  }

  function submitScore(score, citiesMask) {
    var cleanScore = Math.max(0, Math.round(Number(score) || 0));
    recordLocalScore(cleanScore, citiesMask);
    var bridge = getBridge();
    if (bridge && typeof bridge.submitScore === "function" && cleanScore > 0) {
      try {
        return Promise.resolve(bridge.submitScore({ board: 1, score: cleanScore })).catch(function () {
          return { score: cleanScore };
        });
      } catch (e) {
        return Promise.resolve({ score: cleanScore });
      }
    }
    return Promise.resolve({ score: cleanScore });
  }

  function mergeAndSortBoard(rawArr, me, prof, localBest) {
    var myNick = (prof && (prof.nickName || prof.nickname || prof.name)) || "";
    myNick = String(myNick).trim() || "我（当前旅人）";
    var myServerScore = (me && typeof me.score === "number") ? Math.round(me.score) : 0;
    var showScore = Math.max(0, Math.round(Number(localBest) || 0), myServerScore);

    var merged = [];
    var hasMeInServer = false;
    var arr = Array.isArray(rawArr) ? rawArr : [];

    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      if (!it || typeof it !== "object") continue;
      var nm = String(it.nickname || it.nickName || "").trim();
      if (nm.indexOf("本机历史最高纪录") !== -1 || nm.indexOf("挑战记录 #") !== -1) continue;

      var sc = Math.max(0, Math.round(Number(it.score) || 0));
      var isSelfRow = !!it.isSelf || (myNick !== "我（当前旅人）" && nm === myNick);
      if (isSelfRow) {
        hasMeInServer = true;
        var finalSc = Math.max(showScore, sc);
        merged.push({
          nickname: myNick,
          score: finalSc,
          isMe: true,
          titleName: resolveTitleName(finalSc)
        });
      } else {
        merged.push({
          nickname: nm || "巡游玩家",
          score: sc,
          isMe: false,
          titleName: resolveTitleName(sc)
        });
      }
    }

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
    if (me && me.status === "EXACT" && Number(me.rank) > 0 && hasMeInServer) {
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
    if (typeof document === "undefined") return;
    var tabs = document.querySelectorAll("#modal-leaderboard .lb-tab");
    for (var i = 0; i < tabs.length; i++) {
      var pid = tabs[i].getAttribute("data-period");
      tabs[i].classList.toggle("active", pid === periodId);
    }
  }

  function renderBoardDOM(periodId, list, myRank) {
    var listEl = $("lb-list");
    var myBarEl = $("lb-my-bar");
    if (listEl) {
      var html = "";
      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        var topCls = item.rank === 1 ? " top-1" : (item.rank === 2 ? " top-2" : (item.rank === 3 ? " top-3" : ""));
        var meCls = item.isMe ? " is-me" : "";
        var badgeText = item.rank === 1 ? "冠" : (item.rank === 2 ? "亚" : (item.rank === 3 ? "季" : String(item.rank)));
        var selfTag = item.isMe ? '<span class="lb-me-tag">我</span>' : "";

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
            '<div class="lb-score">' + escapeHtml(formatScore(item.score)) + '</div>' +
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
          '<div class="lb-my-dist">' + escapeHtml(formatScore(myRank.score)) + '</div>' +
        '</div>';
    }
  }

  function loadBoard(periodId) {
    var valid = (periodId === "day" || periodId === "week" || periodId === "month" || periodId === "all") ? periodId : "day";
    currentPeriod = valid;
    updateTabUI(valid);

    // 若当前有进行中分数，先同步本地实时高分
    var world = root.MCT3D_WORLD;
    if (world && typeof world.state === "function") {
      var wst = world.state();
      if (wst && wst.score > 0) {
        recordLocalScore(wst.score, wst.visitedCountries);
      }
    }

    var listEl = $("lb-list");
    if (listEl) {
      listEl.innerHTML = '<div class="lb-loading">正在同步全国八城巡游榜...</div>';
    }

    var localBest = getLocalPeriodBest(valid);
    var bridge = getBridge();

    var pList = (bridge && typeof bridge.getRankList === "function")
      ? Promise.resolve(bridge.getRankList({ board: 1, period: valid, limit: 30 })).catch(function () { return { data: [] }; })
      : Promise.resolve({ data: [] });
    var pMe = (bridge && typeof bridge.getMyRank === "function")
      ? Promise.resolve(bridge.getMyRank({ board: 1, period: valid })).catch(function () { return null; })
      : Promise.resolve(null);
    var pProf = (bridge && typeof bridge.getUserProfile === "function")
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

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function renderLeaderboardPoster(canvas, payload) {
    var W = 720;
    var H = 960;
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext("2d");
    if (!ctx) return "";

    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#1c090b");
    bg.addColorStop(0.5, "#140b1c");
    bg.addColorStop(1, "#090b16");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "rgba(225, 61, 46, 0.45)";
    ctx.lineWidth = 5;
    roundRectPath(ctx, 22, 22, W - 44, H - 44, 26);
    ctx.stroke();

    ctx.strokeStyle = "#e13d2e";
    ctx.lineWidth = 2;
    roundRectPath(ctx, 34, 34, W - 68, H - 68, 20);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 42px PingFang SC, Hiragino Sans GB, sans-serif";
    ctx.fillText("马里奥中国城市巡游", W * 0.5, 102);

    ctx.fillStyle = "#93c5fd";
    ctx.font = "bold 24px PingFang SC, sans-serif";
    ctx.fillText(payload.posterTitle || "中国城市巡游 · 今日榜", W * 0.5, 146);

    var my = payload.myRank || cachedMyRank;
    ctx.fillStyle = "rgba(225, 61, 46, 0.20)";
    ctx.strokeStyle = "rgba(248, 250, 252, 0.35)";
    ctx.lineWidth = 2;
    roundRectPath(ctx, 56, 178, W - 112, 168, 20);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#38bdf8";
    ctx.font = "900 26px PingFang SC, sans-serif";
    ctx.fillText((payload.periodLabel || "日榜") + " · 第 " + (my.rank || 1) + " 名", 84, 226);

    ctx.fillStyle = "#ffffff";
    ctx.font = "800 30px PingFang SC, sans-serif";
    ctx.fillText((my.nickname || "我（当前旅人）") + " [" + (my.titleName || "启程旅人") + "]", 84, 274);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "800 24px PingFang SC, monospace";
    ctx.fillText("最佳巡游得分：" + formatScore(my.score || 0), 84, 320);

    var rows = (payload.list && payload.list.length) ? payload.list.slice(0, 5) : [my];
    var startY = 376;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var ry = startY + i * 86;
      ctx.fillStyle = r.isMe ? "rgba(56, 189, 248, 0.16)" : "rgba(255, 255, 255, 0.06)";
      ctx.strokeStyle = r.isMe ? "rgba(56, 189, 248, 0.65)" : "rgba(255, 255, 255, 0.14)";
      ctx.lineWidth = 1.5;
      roundRectPath(ctx, 56, ry, W - 112, 70, 14);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = i < 3 ? "#f87171" : "#94a3b8";
      ctx.font = "900 24px PingFang SC, monospace";
      ctx.fillText("NO." + (r.rank || (i + 1)), 82, ry + 44);

      ctx.fillStyle = "#ffffff";
      ctx.font = "800 24px PingFang SC, sans-serif";
      var nStr = String(r.nickname || "巡游玩家").slice(0, 10) + (r.isMe ? "（我）" : "");
      ctx.fillText(nStr, 176, ry + 44);

      ctx.textAlign = "right";
      ctx.fillStyle = "#38bdf8";
      ctx.font = "900 24px PingFang SC, monospace";
      ctx.fillText(formatScore(r.score || 0), W - 82, ry + 44);
    }

    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 26px PingFang SC, sans-serif";
    ctx.fillText("Alex 游戏百宝箱 · 八城实景与 124 BPM 民乐", W * 0.5, 864);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "600 18px PingFang SC, sans-serif";
    ctx.fillText("第 2 季城市筹备中（武汉/长沙/南京/青岛）· 欢迎点赞点菜", W * 0.5, 904);

    return canvas.toDataURL("image/png");
  }

  function downloadDataUrl(url, filename) {
    try {
      var a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {}
  }

  function writeTempFile(mt, dataUrl) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      var ok = function (res) { if (!settled) { settled = true; resolve(res); } };
      var fail = function (err) { if (!settled) { settled = true; reject(err); } };
      try {
        var ret = mt.writeTempFile({ data: dataUrl, suffix: ".png", fileType: ".png", success: ok, fail: fail });
        if (ret && typeof ret.then === "function") ret.then(ok, fail);
      } catch (e) { fail(e); }
    });
  }

  function cleanupTempFile(mt, filePath) {
    if (!mt || !filePath) return;
    try {
      if (typeof mt.removeTempFile === "function") {
        Promise.resolve(mt.removeTempFile({ filePath: filePath })).catch(function () {});
      }
    } catch (e) {}
  }

  function closeGuideTip() {
    if (tipTimer) { clearTimeout(tipTimer); tipTimer = null; }
    var el = $("mct-guide-tip");
    if (el) el.hidden = true;
  }

  function showGuideTip(title, bodyText) {
    var el = $("mct-guide-tip");
    if (!el) return;
    var tEl = $("mct-guide-title");
    var bEl = $("mct-guide-body");
    if (tEl) tEl.textContent = title || "Alex 游戏百宝箱";
    if (bEl) bEl.textContent = bodyText || "海报已就绪，点右上角「···」可收藏合集并随时查看全部游戏。";
    el.hidden = false;
    if (tipTimer) clearTimeout(tipTimer);
    tipTimer = setTimeout(closeGuideTip, 8000);
  }

  function exportPoster(mode) {
    var cv = $("rank-canvas");
    if (!cv) return;
    var meta = getPeriodMeta(currentPeriod);
    var url = renderLeaderboardPoster(cv, {
      periodId: currentPeriod,
      periodLabel: meta.label,
      posterTitle: meta.posterTitle,
      list: cachedList,
      myRank: cachedMyRank
    });
    var mt = root.xhs && root.xhs.miniTool;
    var fname = "马里奥中国城市巡游-" + meta.label + "海报.png";

    if (mode === "save") {
      if (mt && typeof mt.saveImageToPhotosAlbum === "function" && typeof mt.writeTempFile === "function") {
        var tempPath = "";
        showToast("正在保存晒榜海报到相册...");
        writeTempFile(mt, url).then(function (r) {
          tempPath = (r && (r.filePath || r.tempFilePath)) || "";
          if (!tempPath) throw new Error("no-temp");
          return mt.saveImageToPhotosAlbum({ filePath: tempPath });
        }).then(function () {
          cleanupTempFile(mt, tempPath);
          showToast("晒榜海报已保存到相册");
          showGuideTip("海报已存相册", "1. 点右上角「···」\n2. 可收藏合集或进入 Alex 游戏百宝箱主页畅玩 200+ 经典");
        }).catch(function () {
          cleanupTempFile(mt, tempPath);
          downloadDataUrl(url, fname);
          showToast("已生成晒榜海报图片");
        });
        return;
      }
      downloadDataUrl(url, fname);
      showToast("已保存晒榜海报");
      showGuideTip("海报已保存", "点右上角「···」可收藏合集，下次一键回来巡游");
      return;
    }

    var rkText = "第" + (cachedMyRank.rank || 1) + "名";
    var scText = formatScore(cachedMyRank.score || 0);
    var title = ("马里奥中国巡游" + meta.label + rkText + "，快来比拼").slice(0, 20);
    var content =
      "我在 3D 版《马里奥中国城市巡游》" + meta.label + "拿下 " + rkText + "，最高分 " + scText +
      "！故宫、洪崖洞、熊猫竹海、东方明珠、广州塔、大雁塔、冰雪大世界、西湖八城实景切换太好玩了，分享给朋友看看谁的家乡最出片！\n\n" +
      "#Alex游戏百宝箱 #马里奥中国城市巡游 #3D游戏 #怀旧游戏 #小红书小工具";

    if (!mt || typeof mt.postNote !== "function") {
      downloadDataUrl(url, fname);
      showToast("已生成 720x960 晒榜海报，保存后可直接发笔记");
      showGuideTip("晒榜海报已生成", "点右上角「···」收藏合集，或保存海报后发布小红书笔记");
      return;
    }

    function callPost(imgRef, cleanupPath) {
      return Promise.resolve(mt.postNote({
        title: title,
        content: content,
        pageType: "photo_publish",
        mediaInfo: { image_resources: [{ url: imgRef }] }
      })).then(function () {
        showToast("即将打开晒榜图文发布页");
        if (cleanupPath) {
          setTimeout(function () { cleanupTempFile(mt, cleanupPath); }, 15000);
        }
      });
    }

    showToast("正在准备晒榜图文笔记...");
    if (typeof mt.writeTempFile === "function") {
      var writtenPath = "";
      writeTempFile(mt, url).then(function (r) {
        writtenPath = (r && (r.filePath || r.tempFilePath)) || "";
        if (!writtenPath) throw new Error("no-img");
        return callPost(writtenPath, writtenPath);
      }).catch(function () {
        if (writtenPath) cleanupTempFile(mt, writtenPath);
        return callPost(url, "").catch(function () {
          showToast("打开发布页失败，可先保存晒榜海报");
        });
      });
    } else {
      callPost(url, "").catch(function () {
        showToast("打开发布页失败，可先保存晒榜海报");
      });
    }
  }

  function isOpen() {
    var modal = $("modal-leaderboard");
    return !!(modal && !modal.hidden);
  }

  function open(periodId) {
    var setSheet = $("set-sheet");
    if (setSheet) setSheet.hidden = true;
    var modal = $("modal-leaderboard");
    if (!modal) return;
    modal.hidden = false;
    return loadBoard(periodId || currentPeriod);
  }

  function close() {
    var modal = $("modal-leaderboard");
    if (modal) modal.hidden = true;
  }

  function bindUI() {
    if (uiBound || typeof document === "undefined") return;
    uiBound = true;
    applyTopSafeInset();

    var modal = $("modal-leaderboard");
    var card = $("lb-card");
    if (modal) {
      modal.addEventListener("pointerdown", function (ev) { ev.stopPropagation(); });
      bindFastTap(modal, function (ev) {
        if (ev && ev.target === modal) close();
      });
    }
    if (card) {
      card.addEventListener("pointerdown", function (ev) { ev.stopPropagation(); });
      card.addEventListener("click", function (ev) { ev.stopPropagation(); });
    }

    var closeBtn = $("btn-close-leaderboard");
    if (closeBtn) bindFastTap(closeBtn, close);

    var btnRank = $("btn-rank");
    if (btnRank) bindFastTap(btnRank, function () { open("day"); });

    var btnOverRank = $("btn-over-rank");
    if (btnOverRank) bindFastTap(btnOverRank, function () { open("day"); });

    var btnOpenRank = $("btn-open-rank");
    if (btnOpenRank) bindFastTap(btnOpenRank, function () { open("day"); });

    var tabs = document.querySelectorAll("#modal-leaderboard .lb-tab");
    for (var i = 0; i < tabs.length; i++) {
      (function (tabEl) {
        bindFastTap(tabEl, function () {
          loadBoard(tabEl.getAttribute("data-period") || "day");
        });
      })(tabs[i]);
    }

    var btnSave = $("btn-lb-save");
    if (btnSave) bindFastTap(btnSave, function () { exportPoster("save"); });

    var btnPost = $("btn-lb-post");
    if (btnPost) bindFastTap(btnPost, function () { exportPoster("post"); });

    // 「我知道了」弹窗纯 JS 防穿透秒关绑定
    var tipWrap = $("mct-guide-tip");
    var tipOk = $("btn-guide-ok");
    var tipCls = $("btn-guide-close");
    if (tipWrap) {
      tipWrap.addEventListener("pointerdown", function (ev) { ev.stopPropagation(); });
      tipWrap.addEventListener("touchstart", function (ev) { ev.stopPropagation(); }, { passive: true });
    }
    if (tipOk) bindFastTap(tipOk, closeGuideTip);
    if (tipCls) bindFastTap(tipCls, closeGuideTip);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", bindUI);
    } else {
      bindUI();
    }
  }

  root.MCT_LEADERBOARD = {
    PERIODS: PERIODS,
    bindFastTap: bindFastTap,
    bindUI: bindUI,
    open: open,
    close: close,
    isOpen: isOpen,
    loadBoard: loadBoard,
    submitScore: submitScore,
    exportPoster: exportPoster,
    mergeAndSortBoard: mergeAndSortBoard,
    computeTopInsetFromWindowInfo: computeTopInsetFromWindowInfo,
    showGuideTip: showGuideTip,
    closeGuideTip: closeGuideTip,
    getLocalPeriodBest: getLocalPeriodBest,
    getCurrentPeriod: function () { return currentPeriod; },
    getCachedState: function () { return { period: currentPeriod, list: cachedList, myRank: cachedMyRank }; }
  };
})(typeof window !== "undefined" ? window : global);
