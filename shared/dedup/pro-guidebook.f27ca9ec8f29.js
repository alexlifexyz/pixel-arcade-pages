/*
 * pro-guidebook.js
 * 掌机公共增值模块（Common 4）：典藏版「功能助手 + 隐藏密道手册」二合一超级攻略面板
 *
 * 设计约束：
 * 1. 零悬浮按钮！直接增强原生 #cheats-sheet（点底栏「攻略」一步直达）：
 *    - Tab 1「功能助手」（默认首屏）：保留全部硬核内存攻略开关；
 *    - Tab 2「隐藏密道」：展示全流程路线、隐藏彩蛋与可勾选完成进度条。
 * 2. 严禁放置 <input> / <textarea>，彻底杜绝移动端弹出软键盘遮挡画面。
 */
(function () {
  "use strict";

  if (window.__HANDHELD_PRO_GUIDEBOOK_INIT__) return;
  window.__HANDHELD_PRO_GUIDEBOOK_INIT__ = true;

  var stylesInjected = false;
  var mainView = "cheats"; // cheats | manual
  var activeChapterIdx = 0;
  var filterMode = "all"; // all | todo
  var progressMap = {};

  function queryParam(name) {
    try {
      if (!window.location || !window.location.search) return "";
      return new URLSearchParams(window.location.search).get(name) || "";
    } catch (_) {
      return "";
    }
  }

  var isDebugPro = queryParam("debug_pro") === "1";

  function getHooks() {
    return window.HandheldHooks || null;
  }

  function getGuidebookData() {
    var cfg = window.GGEMU_CONFIG || {};
    var gb = window.GGEMU_GUIDEBOOK || cfg.guidebook || null;
    if (gb && Array.isArray(gb.tabs) && gb.tabs.length) return gb;
    if (isDebugPro) {
      return {
        title: "典藏全流程密道手册",
        tabs: [
          {
            id: "route",
            title: "主线速通",
            items: [
              {
                id: "w1-1",
                title: "1-1 隐藏绿蘑菇与金币密室",
                body: "跨过第四根高水管前的小坑上方起跳顶出隐藏绿蘑菇；站上第四根水管按【下】进地下金币密室。",
                tip: "跳旗杆失误点底栏「回退」立刻退回 2 秒前重试。",
                checkable: true
              }
            ]
          }
        ]
      };
    }
    return null;
  }

  function progressKey() {
    var h = getHooks();
    var rid = h && h.getRomId ? h.getRomId() : "game";
    return "xhs_hh_gb_prog_v1_" + rid;
  }

  function loadProgress() {
    try {
      var raw = localStorage.getItem(progressKey());
      progressMap = raw ? JSON.parse(raw) : {};
    } catch (_) {
      progressMap = {};
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(progressKey(), JSON.stringify(progressMap));
    } catch (_) {}
  }

  function injectStyles() {
    if (stylesInjected) return;
    stylesInjected = true;
    var st = document.createElement("style");
    st.id = "hh-pro-guidebook-style";
    st.textContent =
      "#hh-cheat-mode-tabs{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:4px 0 10px;padding:4px;border-radius:12px;background:var(--modal-surface,rgba(255,255,255,0.08));border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.14));}" +
      "#hh-cheat-mode-tabs button{height:34px;border:0;border-radius:9px;background:transparent;color:var(--modal-sub,#c8d2e4);font:700 13px/1 PingFang SC,-apple-system,sans-serif;cursor:pointer;}" +
      "#hh-cheat-mode-tabs button.is-on{background:#1b4fb5;color:#ffffff;box-shadow:0 2px 8px rgba(10,24,60,0.28);}" +
      "#hh-manual-pane{display:flex;flex-direction:column;gap:8px;}" +
      "#hh-manual-pane .gb-bar{display:flex;align-items:center;justify-content:space-between;gap:6px;}" +
      "#hh-manual-pane .gb-tabs{display:flex;gap:6px;overflow-x:auto;}" +
      "#hh-manual-pane .gb-tab{height:28px;padding:0 10px;border-radius:999px;border:1px solid var(--modal-btnborder,rgba(255,255,255,0.22));background:var(--modal-btn,rgba(255,255,255,0.08));color:var(--modal-btntext,#f2f2f4);font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;}" +
      "#hh-manual-pane .gb-tab.is-on{background:#1b4fb5;border-color:#1b4fb5;color:#ffffff;}" +
      "#hh-manual-pane .gb-filter{height:26px;padding:0 8px;border-radius:8px;border:1px solid var(--modal-btnborder,rgba(255,255,255,0.22));background:transparent;color:var(--modal-text,#f2f2f4);font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;}" +
      "#hh-manual-pane .gb-prog{font-size:11px;color:var(--modal-sub,#c8d2e4);font-weight:600;}" +
      "#hh-manual-pane .gb-list{display:flex;flex-direction:column;gap:8px;max-height:48vh;overflow-y:auto;padding-right:2px;}" +
      "#hh-manual-pane .gb-item{border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.16));border-radius:11px;padding:10px 11px;background:var(--modal-surface,rgba(255,255,255,0.06));}" +
      "#hh-manual-pane .gb-item.is-done{border-color:#4b7ee6;}" +
      "#hh-manual-pane .gb-item-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:4px;}" +
      "#hh-manual-pane .gb-item-title{font-size:13px;font-weight:700;color:var(--modal-text,#ffffff);line-height:1.35;}" +
      "#hh-manual-pane .gb-check{flex-shrink:0;height:24px;padding:0 9px;border-radius:999px;border:1px solid #4b7ee6;background:transparent;color:var(--modal-text,#ffffff);font-size:11px;font-weight:700;cursor:pointer;}" +
      "#hh-manual-pane .gb-check.is-done{background:#1b4fb5;border-color:#1b4fb5;color:#ffffff;}" +
      "#hh-manual-pane .gb-item-body{font-size:12px;color:var(--modal-sub,#d6deec);line-height:1.6;}" +
      "#hh-manual-pane .gb-item-tip{margin-top:6px;padding:6px 8px;border-radius:8px;background:rgba(27,79,181,0.22);color:var(--modal-text,#eef4ff);font-size:11px;font-weight:600;line-height:1.45;}";
    document.head.appendChild(st);
  }

  function renderManualPane() {
    var gb = getGuidebookData();
    var pane = document.getElementById("hh-manual-pane");
    if (!gb || !pane) return;

    var tab = gb.tabs[activeChapterIdx] || gb.tabs[0];
    var totalCheckable = 0;
    var doneCount = 0;
    for (var t = 0; t < gb.tabs.length; t++) {
      var arr = gb.tabs[t].items || [];
      for (var j = 0; j < arr.length; j++) {
        if (arr[j].checkable !== false) {
          totalCheckable++;
          if (progressMap[arr[j].id]) doneCount++;
        }
      }
    }

    var tabsHtml = gb.tabs.map(function (tb, idx) {
      return '<button type="button" class="gb-tab' + (idx === activeChapterIdx ? ' is-on' : '') + '" data-gb-tab="' + idx + '">' + tb.title + '</button>';
    }).join("");

    var items = (tab && tab.items) || [];
    var filtered = items.filter(function (it) {
      if (filterMode === "todo") return !progressMap[it.id];
      return true;
    });

    var listHtml = filtered.length
      ? filtered.map(function (it) {
          var done = !!progressMap[it.id];
          return (
            '<div class="gb-item' + (done ? ' is-done' : '') + '">' +
              '<div class="gb-item-top">' +
                '<div class="gb-item-title">' + it.title + '</div>' +
                (it.checkable !== false
                  ? '<button type="button" class="gb-check' + (done ? ' is-done' : '') + '" data-gb-check="' + it.id + '">' + (done ? "已完成" : "标为完成") + '</button>'
                  : '') +
              '</div>' +
              '<div class="gb-item-body">' + it.body + '</div>' +
              (it.tip ? '<div class="gb-item-tip">要点：' + it.tip + '</div>' : '') +
            '</div>'
          );
        }).join("")
      : '<div class="gb-item"><div class="gb-item-body">本章节目标已全部完成！</div></div>';

    pane.innerHTML =
      '<div class="gb-bar">' +
        '<div class="gb-tabs">' + tabsHtml + '</div>' +
        '<button type="button" class="gb-filter" data-gb-filter="1">' + (filterMode === "todo" ? "看全部" : "只看未完成") + '</button>' +
      '</div>' +
      '<div class="gb-prog">攻略进度：已完成 ' + doneCount + ' / ' + totalCheckable + ' 项</div>' +
      '<div class="gb-list">' + listHtml + '</div>';

    pane.onclick = function (ev) {
      ev.stopPropagation();
      var tabBtn = ev.target.closest("[data-gb-tab]");
      if (tabBtn) {
        activeChapterIdx = Number(tabBtn.getAttribute("data-gb-tab")) || 0;
        renderManualPane();
        return;
      }
      if (ev.target.closest("[data-gb-filter]")) {
        filterMode = filterMode === "todo" ? "all" : "todo";
        renderManualPane();
        return;
      }
      var chk = ev.target.closest("[data-gb-check]");
      if (chk) {
        var cid = chk.getAttribute("data-gb-check");
        progressMap[cid] = !progressMap[cid];
        saveProgress();
        renderManualPane();
      }
    };
  }

  function syncUnifiedView() {
    var cheatsList = document.getElementById("cheats-list");
    var foot = document.querySelector("#cheats-sheet .cheats-footnote");
    var manualPane = document.getElementById("hh-manual-pane");
    var tabBar = document.getElementById("hh-cheat-mode-tabs");
    if (!manualPane || !tabBar) return;

    var isManual = mainView === "manual";
    if (cheatsList) cheatsList.hidden = isManual;
    if (foot) foot.hidden = isManual;
    manualPane.hidden = !isManual;

    var btns = tabBar.querySelectorAll("button[data-mode]");
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle("is-on", btns[i].getAttribute("data-mode") === mainView);
    }
    if (isManual) renderManualPane();
  }

  function mountUnifiedCheatsSheet() {
    var gb = getGuidebookData();
    var panel = document.querySelector("#cheats-sheet .panel");
    if (!gb || !panel || document.getElementById("hh-cheat-mode-tabs")) return;

    injectStyles();
    loadProgress();

    var tabBar = document.createElement("div");
    tabBar.id = "hh-cheat-mode-tabs";
    tabBar.innerHTML =
      '<button type="button" class="is-on" data-mode="cheats">功能助手</button>' +
      '<button type="button" data-mode="manual">隐藏密道</button>';
    tabBar.onclick = function (ev) {
      ev.stopPropagation();
      var b = ev.target.closest("button[data-mode]");
      if (!b) return;
      mainView = b.getAttribute("data-mode");
      syncUnifiedView();
    };

    var head = panel.querySelector(".panel-h");
    if (head && head.parentNode === panel) {
      panel.insertBefore(tabBar, head.nextSibling);
    } else {
      panel.insertBefore(tabBar, panel.firstChild);
    }

    var manualPane = document.createElement("div");
    manualPane.id = "hh-manual-pane";
    manualPane.hidden = true;
    var cheatsList = document.getElementById("cheats-list");
    if (cheatsList && cheatsList.parentNode === panel) {
      panel.insertBefore(manualPane, cheatsList.nextSibling);
    } else {
      panel.appendChild(manualPane);
    }

    syncUnifiedView();

    window.HandheldProGuidebook = {
      version: "2.0.0",
      switchMode: function (mode) {
        mainView = mode === "manual" ? "manual" : "cheats";
        syncUnifiedView();
      }
    };
  }

  function boot() {
    mountUnifiedCheatsSheet();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
