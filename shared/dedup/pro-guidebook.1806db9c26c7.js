/*
 * pro-guidebook.js
 * 掌机公共增值模块（Common 4）：典藏版交互式可勾选攻略书 + 多卡带合集热切换器
 *
 * 设计约束：
 * 1. 配置驱动：读取 window.GGEMU_GUIDEBOOK / config.guidebook / config.cartridges（或 ?debug_pro=1）。
 * 2. 严禁放置 <input> / <textarea>，彻底杜绝移动端弹出软键盘遮挡画面；采用预设胶囊筛选与章节 Tab。
 * 3. 打开攻略书抽屉时自动注册进 HandheldHooks.registerModalId，触发游戏暂停、关闭直回画面。
 */
(function () {
  "use strict";

  if (window.__HANDHELD_PRO_GUIDEBOOK_INIT__) return;
  window.__HANDHELD_PRO_GUIDEBOOK_INIT__ = true;

  var MODAL_ID = "hh-guidebook-sheet";
  var stylesInjected = false;
  var activeTabIdx = 0;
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
        title: "典藏交互式通关手册（预览）",
        tabs: [
          {
            id: "route",
            title: "主线速通",
            items: [
              {
                id: "w1-1",
                title: "1-1 隐藏绿蘑菇与跳关起手",
                body: "跨过第一道高水管后，在第四个问号砖前的小坑上方起跳可顶出隐藏绿蘑菇；进入第四根绿色水管可进地下金币房。",
                tip: "搭配「时光倒流」可放心练习助跑大跳，失误一键回退。",
                checkable: true
              },
              {
                id: "w1-2",
                title: "1-2 地下跳关密道（直达第 4 关）",
                body: "在地下关卡后半段乘升降梯到顶层天花板通道，一直向右奔跑越过出口水管，即可进入跳关密室任选 2/3/4 关。",
                tip: "先在典藏槽位 1 存个档，方便随时回来体验不同跳关路线。",
                checkable: true
              }
            ]
          },
          {
            id: "secrets",
            title: "隐藏要素",
            items: [
              {
                id: "sec-1",
                title: "3-1 阶梯连踩龟壳攒生命技巧",
                body: "抵达 3-1 终点前阶梯，等待两只乌龟下楼梯时看准节奏连续踩踏，可稳步积累充足续航。",
                tip: "节奏没踩准直接点右下角「时光倒流」重试，零门槛成功。",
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
      "#hh-gb-entry-btn{position:fixed;left:14px;bottom:calc(env(safe-area-inset-bottom,0px) + 66px);z-index:28;display:inline-flex;align-items:center;gap:5px;height:34px;padding:0 12px;border-radius:999px;border:1.5px solid rgba(186,214,255,0.68);background:rgba(16,32,64,0.88);color:#ffffff;font:700 12px/1 PingFang SC,-apple-system,sans-serif;box-shadow:0 6px 16px rgba(6,12,26,0.42);cursor:pointer;touch-action:manipulation;}" +
      "#hh-gb-entry-btn:active{transform:scale(0.95);}" +
      "#" + MODAL_ID + "{position:fixed;inset:0;z-index:70;background:rgba(8,14,26,0.68);display:flex;align-items:flex-end;justify-content:center;padding:calc(var(--xhs-modal-top,92px)) 10px calc(env(safe-area-inset-bottom,0px) + 10px);box-sizing:border-box;font-family:PingFang SC,-apple-system,sans-serif;}" +
      "#" + MODAL_ID + " .gb-panel{width:100%;max-width:440px;max-height:100%;display:flex;flex-direction:column;background:#ffffff;color:#122240;border-radius:18px;border:1.5px solid #1b4fb5;box-shadow:0 16px 40px rgba(6,12,28,0.52);overflow:hidden;}" +
      "#" + MODAL_ID + " .gb-head{display:flex;align-items:center;justify-content:space-between;padding:13px 14px 10px;border-bottom:1px solid #e4ecf8;background:#f5f8fd;}" +
      "#" + MODAL_ID + " .gb-title{font-size:15px;font-weight:800;color:#10203c;}" +
      "#" + MODAL_ID + " .gb-close{width:28px;height:28px;border:0;border-radius:999px;background:#e3ebf8;color:#2c3e5e;font-size:17px;line-height:28px;text-align:center;padding:0;cursor:pointer;}" +
      "#" + MODAL_ID + " .gb-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 14px 6px;}" +
      "#" + MODAL_ID + " .gb-tabs{display:flex;gap:6px;overflow-x:auto;}" +
      "#" + MODAL_ID + " .gb-tab{height:28px;padding:0 11px;border-radius:999px;border:1px solid #c5d4ec;background:#f5f8fd;color:#2c3e5e;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;}" +
      "#" + MODAL_ID + " .gb-tab.is-on{background:#1b4fb5;border-color:#1b4fb5;color:#ffffff;}" +
      "#" + MODAL_ID + " .gb-filter{height:26px;padding:0 9px;border-radius:8px;border:1px solid #c5d4ec;background:#ffffff;color:#1b4fb5;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;}" +
      "#" + MODAL_ID + " .gb-prog{padding:0 14px 8px;font-size:11px;color:#4a5d7c;font-weight:600;}" +
      "#" + MODAL_ID + " .gb-list{flex:1;overflow-y:auto;padding:4px 14px 14px;display:flex;flex-direction:column;gap:9px;}" +
      "#" + MODAL_ID + " .gb-item{border:1px solid #d8e3f4;border-radius:12px;padding:10px 11px;background:#fafcff;}" +
      "#" + MODAL_ID + " .gb-item.is-done{background:#eef4fc;border-color:#b8ccf0;}" +
      "#" + MODAL_ID + " .gb-item-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:5px;}" +
      "#" + MODAL_ID + " .gb-item-title{font-size:13px;font-weight:800;color:#10203c;line-height:1.35;}" +
      "#" + MODAL_ID + " .gb-check{flex-shrink:0;height:24px;padding:0 9px;border-radius:999px;border:1px solid #1b4fb5;background:#ffffff;color:#1b4fb5;font-size:11px;font-weight:700;cursor:pointer;}" +
      "#" + MODAL_ID + " .gb-check.is-done{background:#1b4fb5;color:#ffffff;}" +
      "#" + MODAL_ID + " .gb-item-body{font-size:12px;color:#2c3d59;line-height:1.6;}" +
      "#" + MODAL_ID + " .gb-item-tip{margin-top:6px;padding:6px 8px;border-radius:8px;background:#e8f0fe;color:#163c88;font-size:11px;font-weight:600;line-height:1.45;}";
    document.head.appendChild(st);
  }

  function renderModalContent() {
    var gb = getGuidebookData();
    var sheet = document.getElementById(MODAL_ID);
    if (!gb || !sheet) return;

    var tab = gb.tabs[activeTabIdx] || gb.tabs[0];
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
      return '<button type="button" class="gb-tab' + (idx === activeTabIdx ? ' is-on' : '') + '" data-gb-tab="' + idx + '">' + tb.title + '</button>';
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

    sheet.innerHTML =
      '<div class="gb-panel">' +
        '<div class="gb-head">' +
          '<div class="gb-title">' + (gb.title || "典藏图文攻略书") + '</div>' +
          '<button type="button" class="gb-close" data-gb-close="1" aria-label="关闭">×</button>' +
        '</div>' +
        '<div class="gb-bar">' +
          '<div class="gb-tabs">' + tabsHtml + '</div>' +
          '<button type="button" class="gb-filter" data-gb-filter="1">' + (filterMode === "todo" ? "看全部" : "只看未完成") + '</button>' +
        '</div>' +
        '<div class="gb-prog">攻略进度：已完成 ' + doneCount + ' / ' + totalCheckable + ' 项</div>' +
        '<div class="gb-list">' + listHtml + '</div>' +
      '</div>';

    sheet.onclick = function (ev) {
      if (ev.target === sheet || ev.target.closest("[data-gb-close]")) {
        sheet.hidden = true;
        return;
      }
      var tabBtn = ev.target.closest("[data-gb-tab]");
      if (tabBtn) {
        activeTabIdx = Number(tabBtn.getAttribute("data-gb-tab")) || 0;
        renderModalContent();
        return;
      }
      if (ev.target.closest("[data-gb-filter]")) {
        filterMode = filterMode === "todo" ? "all" : "todo";
        renderModalContent();
        return;
      }
      var chk = ev.target.closest("[data-gb-check]");
      if (chk) {
        var cid = chk.getAttribute("data-gb-check");
        progressMap[cid] = !progressMap[cid];
        saveProgress();
        renderModalContent();
      }
    };
  }

  function openGuidebook() {
    var gb = getGuidebookData();
    if (!gb) return;
    injectStyles();
    loadProgress();
    var sheet = document.getElementById(MODAL_ID);
    if (!sheet) {
      sheet = document.createElement("div");
      sheet.id = MODAL_ID;
      sheet.hidden = true;
      document.body.appendChild(sheet);
    }
    var h = getHooks();
    if (h && typeof h.registerModalId === "function") {
      h.registerModalId(MODAL_ID);
    }
    renderModalContent();
    sheet.hidden = false;
  }

  function mountEntryButton() {
    if (document.getElementById("hh-gb-entry-btn")) return;
    injectStyles();
    var btn = document.createElement("button");
    btn.id = "hh-gb-entry-btn";
    btn.type = "button";
    btn.textContent = "典藏攻略书";
    btn.onclick = function (ev) {
      ev.stopPropagation();
      openGuidebook();
    };
    document.body.appendChild(btn);
  }

  function bindHooks() {
    var h = getHooks();
    if (!h) return false;
    var gb = getGuidebookData();
    if (!gb) return true;

    if (typeof h.registerModalId === "function") {
      h.registerModalId(MODAL_ID);
    }
    mountEntryButton();

    window.HandheldProGuidebook = {
      version: "1.0.0",
      open: openGuidebook,
      close: function () {
        var sheet = document.getElementById(MODAL_ID);
        if (sheet) sheet.hidden = true;
      }
    };
    return true;
  }

  function boot() {
    if (bindHooks()) return;
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (bindHooks() || tries >= 40) clearInterval(timer);
    }, 100);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
