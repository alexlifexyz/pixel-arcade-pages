/*
 * shared/h5-kit/auto-leaderboard.js
 * 通用轻量悬浮排行榜模块（H5 小工具即插即用，零侵入主循环）：
 * - 复用 xhsBridge.submitScore / getRankList / getMyRank / getUserProfile（兼容预览熔断）
 * - 支持日榜 / 周榜 / 月榜 / 总榜四档切换，无端内数据时自动回退本机记录保证不空
 * - 默认 mode='playtime'（累计游玩/体验时长，单位：秒，展示为分钟/秒，或自定义 unitLabel）
 * - 也支持 mode='score'（暴露 window.XhsAutoLb.report(score) 上报自定义高分）
 * - 零 CSS gap、零 emoji、零额外 requestAnimationFrame、自动避让胶囊/返回按钮
 */
(function () {
  "use strict";

  if (window.__XHS_AUTO_LB_INIT__) return;
  window.__XHS_AUTO_LB_INIT__ = true;

  var cfg = window.XHS_AUTO_LB || {};
  var BOARD = Number(cfg.board || 1);
  var MODE = cfg.mode || "playtime";
  var TITLE = cfg.title || "排行榜";
  var BTN_TEXT = cfg.btnText || "榜单";
  var UNIT = cfg.unitLabel || (MODE === "playtime" ? "秒" : "分");
  var STORAGE_KEY = "xhs_auto_lb_" + (cfg.storageKey || location.pathname) + "_b" + BOARD;
  var PERIODS = [
    { id: "day", label: "日榜" },
    { id: "week", label: "周榜" },
    { id: "month", label: "月榜" },
    { id: "all", label: "总榜" }
  ];

  var curPeriod = "day";
  var playSec = 0;
  var bestScore = 0;
  var modalEl = null;
  var btnEl = null;
  var lastReported = 0;

  function loadLocal() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { best: 0, records: [] };
      var obj = JSON.parse(raw);
      return {
        best: Math.max(0, Number(obj.best || 0)),
        records: Array.isArray(obj.records) ? obj.records : []
      };
    } catch (_) {
      return { best: 0, records: [] };
    }
  }

  function saveLocal(score) {
    score = Math.max(0, Math.round(Number(score) || 0));
    if (score <= 0) return;
    var st = loadLocal();
    if (score > st.best) st.best = score;
    var now = new Date();
    var pad = function (n) { return n < 10 ? "0" + n : String(n); };
    var ts = (now.getMonth() + 1) + "-" + now.getDate() + " " + pad(now.getHours()) + ":" + pad(now.getMinutes());
    var recs = st.records.slice();
    if (!recs.length || recs[0].score < score) {
      recs.push({ score: score, time: ts });
      recs.sort(function (a, b) { return b.score - a.score; });
      recs = recs.slice(0, 15);
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ best: st.best, records: recs }));
    } catch (_) {}
    bestScore = Math.max(bestScore, st.best);
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtScore(v) {
    v = Math.max(0, Math.round(Number(v) || 0));
    if (typeof cfg.format === "function") return cfg.format(v);
    if (MODE === "playtime") {
      if (v >= 60) {
        var m = Math.floor(v / 60);
        var s = v % 60;
        return m + "分" + (s ? s + "秒" : "");
      }
      return v + "秒";
    }
    return v + UNIT;
  }

  function getBridge() {
    return window.xhsBridge || null;
  }

  function submitRemote(score) {
    score = Math.max(0, Math.round(Number(score) || 0));
    if (score <= 0) return Promise.resolve();
    saveLocal(score);
    var br = getBridge();
    if (br && typeof br.submitScore === "function" && score > lastReported) {
      lastReported = score;
      try {
        return Promise.resolve(br.submitScore({ board: BOARD, score: score })).catch(function () {});
      } catch (_) {}
    }
    return Promise.resolve();
  }

  function injectStyle() {
    if (document.getElementById("xhs-auto-lb-style")) return;
    var st = document.createElement("style");
    st.id = "xhs-auto-lb-style";
    var topCss = cfg.topPx != null ? (Number(cfg.topPx) + "px") : "max(12px,calc(env(safe-area-inset-top,0px) + 6px))";
    var leftCss = cfg.leftPx != null ? (Number(cfg.leftPx) + "px") : "14px";
    var rightCss = cfg.rightPx != null ? (Number(cfg.rightPx) + "px") : "auto";
    if (cfg.rightPx != null) leftCss = "auto";

    st.textContent =
      "#xhs-auto-lb-btn{position:fixed;top:" + topCss + ";left:" + leftCss + ";right:" + rightCss + ";z-index:8800;display:inline-flex;align-items:center;justify-content:center;height:30px;padding:0 11px;border-radius:999px;border:1px solid rgba(255,255,255,0.28);background:rgba(16,20,30,0.62);color:#fff9ee;font:600 12px/1 PingFang SC,-apple-system,sans-serif;box-shadow:inset 0 1px 0 rgba(255,255,255,0.2),0 3px 10px rgba(0,0,0,0.26);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);cursor:pointer;touch-action:manipulation;user-select:none;}" +
      "#xhs-auto-lb-btn svg{width:13px;height:13px;margin-right:4px;flex-shrink:0;}" +
      "#xhs-auto-lb-btn:active{transform:scale(0.95);}" +
      "#xhs-auto-lb-modal{position:fixed;top:0;right:0;bottom:0;left:0;z-index:9990;display:none;align-items:center;justify-content:center;background:rgba(8,10,16,0.62);padding:0 18px;font-family:PingFang SC,-apple-system,sans-serif;}" +
      "#xhs-auto-lb-modal.is-open{display:flex;}" +
      "#xhs-auto-lb-modal .xal-card{width:100%;max-width:340px;max-height:78vh;display:flex;flex-direction:column;background:#191d28;color:#f5f0e6;border:1px solid rgba(232,196,122,0.38);border-radius:20px;box-shadow:0 24px 48px rgba(0,0,0,0.52);overflow:hidden;}" +
      "#xhs-auto-lb-modal .xal-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px 10px;border-bottom:1px solid rgba(255,255,255,0.08);}" +
      "#xhs-auto-lb-modal .xal-title{font-size:16px;font-weight:700;color:#fff9ee;}" +
      "#xhs-auto-lb-modal .xal-close{width:28px;height:28px;border:0;border-radius:999px;background:rgba(255,255,255,0.12);color:#f5f0e6;font-size:18px;line-height:28px;text-align:center;padding:0;cursor:pointer;}" +
      "#xhs-auto-lb-modal .xal-tabs{display:flex;padding:10px 14px 8px;}" +
      "#xhs-auto-lb-modal .xal-tab{flex:1;height:30px;margin-right:6px;border:1px solid rgba(255,255,255,0.12);border-radius:9px;background:rgba(255,255,255,0.05);color:rgba(245,240,230,0.72);font-size:12px;font-weight:600;cursor:pointer;}" +
      "#xhs-auto-lb-modal .xal-tab:last-child{margin-right:0;}" +
      "#xhs-auto-lb-modal .xal-tab.is-on{background:#e8c47a;border-color:#e8c47a;color:#171a22;font-weight:800;}" +
      "#xhs-auto-lb-modal .xal-me{margin:0 14px 10px;padding:10px 12px;border-radius:12px;background:rgba(232,196,122,0.12);border:1px solid rgba(232,196,122,0.3);display:flex;align-items:center;justify-content:space-between;font-size:12.5px;}" +
      "#xhs-auto-lb-modal .xal-me-val{font-size:14px;font-weight:800;color:#f3d28b;}" +
      "#xhs-auto-lb-modal .xal-list{flex:1;overflow-y:auto;padding:0 14px 14px;min-height:140px;max-height:320px;}" +
      "#xhs-auto-lb-modal .xal-row{display:flex;align-items:center;padding:8px 10px;margin-bottom:6px;border-radius:10px;background:rgba(255,255,255,0.05);font-size:13px;}" +
      "#xhs-auto-lb-modal .xal-row.is-me{background:rgba(232,196,122,0.16);border:1px solid rgba(232,196,122,0.42);}" +
      "#xhs-auto-lb-modal .xal-rk{width:26px;font-weight:800;color:#c9cfdc;text-align:center;margin-right:8px;flex-shrink:0;}" +
      "#xhs-auto-lb-modal .xal-rk.top{color:#f3d28b;}" +
      "#xhs-auto-lb-modal .xal-nick{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#f5f0e6;}" +
      "#xhs-auto-lb-modal .xal-tag{display:inline-block;margin-left:5px;padding:1px 5px;border-radius:4px;background:#e8c47a;color:#171a22;font-size:10px;font-weight:700;}" +
      "#xhs-auto-lb-modal .xal-sc{margin-left:8px;font-weight:700;color:#f3d28b;white-space:nowrap;}" +
      "#xhs-auto-lb-modal .xal-empty{text-align:center;color:rgba(245,240,230,0.58);padding:26px 0;font-size:12.5px;}" +
      "#xhs-auto-lb-modal .xal-foot{padding:8px 14px 12px;text-align:center;font-size:11px;color:rgba(245,240,230,0.52);border-top:1px solid rgba(255,255,255,0.06);}";
    document.head.appendChild(st);
  }

  function positionButton() {
    if (!btnEl || cfg.topPx != null || cfg.leftPx != null || cfg.rightPx != null) return;
    var br = getBridge();
    if (!br || typeof br.getCapsuleRect !== "function") return;
    try {
      Promise.all([
        Promise.resolve(br.getCapsuleRect()).catch(function () { return null; }),
        typeof br.getBackButtonRect === "function"
          ? Promise.resolve(br.getBackButtonRect()).catch(function () { return null; })
          : Promise.resolve(null)
      ]).then(function (arr) {
        var cap = arr[0];
        var back = arr[1];
        if (cap && cap.top > 0 && cap.height > 0) {
          btnEl.style.top = Math.max(6, Math.round(cap.top + (cap.height - 30) / 2)) + "px";
        }
        if (back && back.right > 0) {
          btnEl.style.left = Math.round(back.right + 8) + "px";
        }
      });
    } catch (_) {}
  }

  function loadAndRender(period) {
    curPeriod = period || curPeriod;
    var tabs = modalEl.querySelectorAll(".xal-tab");
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle("is-on", tabs[i].getAttribute("data-period") === curPeriod);
    }
    var listEl = modalEl.querySelector(".xal-list");
    var meRankEl = modalEl.querySelector(".xal-me-rk");
    var meValEl = modalEl.querySelector(".xal-me-val");
    listEl.innerHTML = '<div class="xal-empty">正在读取榜单...</div>';

    var local = loadLocal();
    var myScore = Math.max(local.best, bestScore, MODE === "playtime" ? playSec : 0);
    if (myScore > 0) submitRemote(myScore);

    var br = getBridge();
    var pList = (br && typeof br.getRankList === "function")
      ? Promise.resolve(br.getRankList({ board: BOARD, period: curPeriod, limit: 20 })).catch(function () { return null; })
      : Promise.resolve(null);
    var pMe = (br && typeof br.getMyRank === "function")
      ? Promise.resolve(br.getMyRank({ board: BOARD, period: curPeriod })).catch(function () { return null; })
      : Promise.resolve(null);
    var pProf = (br && typeof br.getUserProfile === "function")
      ? Promise.resolve(br.getUserProfile()).catch(function () { return null; })
      : Promise.resolve(null);

    Promise.all([pList, pMe, pProf]).then(function (res) {
      var raw = res[0];
      var me = res[1] || {};
      var prof = res[2] || {};
      var arr = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.list) ? raw.list : []);
      var myNick = String(prof.nickName || prof.nickname || prof.name || "").trim() || "我";
      var showBest = Math.max(myScore, Number(me.score || 0));

      var merged = [];
      var hasMe = false;
      for (var i = 0; i < arr.length; i++) {
        var it = arr[i] || {};
        var isMe = !!it.isMe || (me.rank && Number(it.rank) === Number(me.rank));
        if (isMe) hasMe = true;
        merged.push({
          rank: Number(it.rank || (i + 1)),
          nick: String(it.nickName || it.nickname || it.name || "玩家"),
          score: Number(it.score || 0),
          isMe: isMe
        });
      }
      if (!hasMe && showBest > 0) {
        merged.push({ rank: Number(me.rank || 0), nick: myNick, score: showBest, isMe: true });
      }
      merged.sort(function (a, b) { return b.score - a.score; });

      if (me.rank && Number(me.rank) > 0) {
        meRankEl.textContent = "我的排名：第 " + me.rank + " 名";
      } else if (showBest > 0) {
        meRankEl.textContent = "我的成绩（暂未上榜/本地记录）";
      } else {
        meRankEl.textContent = "暂无成绩，继续体验即可上榜";
      }
      meValEl.textContent = fmtScore(showBest);

      if (!merged.length) {
        listEl.innerHTML = '<div class="xal-empty">本时段暂无上榜记录，快来争第一</div>';
        return;
      }
      var html = "";
      for (var j = 0; j < merged.length && j < 20; j++) {
        var row = merged[j];
        var rkNum = row.rank > 0 ? row.rank : (j + 1);
        html +=
          '<div class="xal-row' + (row.isMe ? " is-me" : "") + '">' +
            '<div class="xal-rk' + (rkNum <= 3 ? " top" : "") + '">' + rkNum + "</div>" +
            '<div class="xal-nick">' + esc(row.nick) + (row.isMe ? '<span class="xal-tag">我</span>' : "") + "</div>" +
            '<div class="xal-sc">' + esc(fmtScore(row.score)) + "</div>" +
          "</div>";
      }
      listEl.innerHTML = html;
    });
  }

  function openModal() {
    if (!modalEl) return;
    modalEl.classList.add("is-open");
    loadAndRender(curPeriod);
  }

  function closeModal() {
    if (!modalEl) return;
    modalEl.classList.remove("is-open");
  }

  function mount() {
    injectStyle();
    if (!document.getElementById("xhs-auto-lb-btn")) {
      btnEl = document.createElement("button");
      btnEl.id = "xhs-auto-lb-btn";
      btnEl.type = "button";
      btnEl.innerHTML =
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/></svg>' +
        "<span>" + esc(BTN_TEXT) + "</span>";
      btnEl.addEventListener("click", function (e) {
        e.stopPropagation();
        openModal();
      });
      document.body.appendChild(btnEl);
      positionButton();
    }

    if (!document.getElementById("xhs-auto-lb-modal")) {
      modalEl = document.createElement("div");
      modalEl.id = "xhs-auto-lb-modal";
      var tabsHtml = "";
      for (var i = 0; i < PERIODS.length; i++) {
        tabsHtml += '<button type="button" class="xal-tab" data-period="' + PERIODS[i].id + '">' + PERIODS[i].label + "</button>";
      }
      modalEl.innerHTML =
        '<div class="xal-card">' +
          '<div class="xal-head">' +
            '<div class="xal-title">' + esc(TITLE) + "</div>" +
            '<button type="button" class="xal-close" aria-label="关闭">×</button>' +
          "</div>" +
          '<div class="xal-tabs">' + tabsHtml + "</div>" +
          '<div class="xal-me"><span class="xal-me-rk">读取中...</span><span class="xal-me-val">-</span></div>' +
          '<div class="xal-list"></div>' +
          '<div class="xal-foot">' + esc(cfg.footTip || (MODE === "playtime" ? "按累计体验时长排序，端内同步榜单" : "按最高分排序，端内同步榜单")) + "</div>" +
        "</div>";
      modalEl.addEventListener("click", function (e) {
        if (e.target === modalEl) closeModal();
      });
      modalEl.querySelector(".xal-close").addEventListener("click", closeModal);
      var tBtns = modalEl.querySelectorAll(".xal-tab");
      for (var k = 0; k < tBtns.length; k++) {
        tBtns[k].addEventListener("click", function () {
          loadAndRender(this.getAttribute("data-period") || "day");
        });
      }
      document.body.appendChild(modalEl);
    }

    var local = loadLocal();
    bestScore = local.best;
    if (MODE === "playtime") {
      playSec = Math.max(playSec, local.best);
      setInterval(function () {
        if (document.hidden) return;
        playSec += 1;
        if (playSec % 30 === 0) submitRemote(playSec);
      }, 1000);
      document.addEventListener("visibilitychange", function () {
        if (document.hidden && playSec > 0) submitRemote(playSec);
      });
    }
  }

  window.XhsAutoLb = {
    open: openModal,
    close: closeModal,
    report: function (score) { return submitRemote(score); },
    getBest: function () { return Math.max(bestScore, loadLocal().best); }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount);
  } else {
    mount();
  }
})();
