/*
 * pro-upsell.js
 * 掌机公共增值模块（Common 2）：免费版 -> 官方付费典藏版（Pro）跨工具导流卡片
 *
 * 设计约束：
 * 1. 配置驱动：读取 window.GGEMU_CONFIG.proEdition；未配置 appId 时完全静默（0 DOM 渲染）。
 * 2. 复用 xhsBridge.navigateToMiniTool({ appId, extraData }) 合规跳转官方付费小工具。
 * 3. 严格高对比度深海蓝底 + 纯白文字设计，绝不使用低对比荧光黄/浅橙前景色。
 */
(function () {
  "use strict";

  if (window.__HANDHELD_PRO_UPSELL_INIT__) return;
  window.__HANDHELD_PRO_UPSELL_INIT__ = true;

  var stylesInjected = false;

  function queryParam(name) {
    try {
      if (!window.location || !window.location.search) return "";
      return new URLSearchParams(window.location.search).get(name) || "";
    } catch (_) {
      return "";
    }
  }

  var isDebugPreview = queryParam("debug_pro_upsell") === "1";

  function getProConfig() {
    var cfg = window.GGEMU_CONFIG || {};
    if (cfg.edition === "pro") return null;
    var pro = cfg.proEdition;
    if (pro && typeof pro === "object" && pro.appId && String(pro.appId).trim()) {
      return {
        appId: String(pro.appId).trim(),
        title: pro.title || "升级典藏完全版",
        subtitle: pro.subtitle || "解锁 3 秒即时倒带 + 全流程图文攻略 + 6 槽可视化存档",
        priceText: pro.priceText || "前往典藏版"
      };
    }
    if (isDebugPreview) {
      return {
        appId: "debug-pro-preview",
        title: "升级典藏完全版（预览）",
        subtitle: "解锁 3 秒即时倒带 + 内置图文通关手册 + 6 槽带图存档",
        priceText: "去看看"
      };
    }
    return null;
  }

  function injectStyles() {
    if (stylesInjected) return;
    stylesInjected = true;
    var st = document.createElement("style");
    st.id = "hh-pro-upsell-style";
    st.textContent =
      ".hh-pro-card{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:8px 0 10px;padding:11px 12px;border-radius:12px;background:linear-gradient(135deg,#13274c,#1e3b73);border:1px solid rgba(196,218,255,0.34);color:#ffffff;box-shadow:0 6px 16px rgba(10,20,44,0.28);font-family:PingFang SC,-apple-system,sans-serif;}" +
      ".hh-pro-card .hp-info{min-width:0;flex:1;}" +
      ".hh-pro-card .hp-kicker{display:inline-block;padding:1px 6px;border-radius:6px;background:rgba(255,255,255,0.16);color:#e6f0ff;font-size:10px;font-weight:700;margin-bottom:4px;}" +
      ".hh-pro-card .hp-title{font-size:13px;font-weight:700;color:#ffffff;line-height:1.3;margin-bottom:2px;}" +
      ".hh-pro-card .hp-sub{font-size:11px;color:#d0e1fc;line-height:1.4;}" +
      ".hh-pro-card .hp-btn{flex-shrink:0;height:32px;padding:0 11px;border:0;border-radius:9px;background:#ffffff;color:#13274c;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;}" +
      ".hh-pro-card .hp-btn:active{background:#e3ecfa;}";
    document.head.appendChild(st);
  }

  function navigateToPro(proCfg, entry) {
    var hooks = window.HandheldHooks;
    var fromId = (hooks && typeof hooks.getRomId === "function") ? hooks.getRomId() : ((window.GGEMU_CONFIG && window.GGEMU_CONFIG.id) || "");

    if (proCfg.appId === "debug-pro-preview") {
      if (hooks && typeof hooks.toast === "function") {
        hooks.toast("预览模式：正式填入 proEdition.appId 后将直达典藏版");
      }
      return;
    }

    if (window.xhsBridge && typeof window.xhsBridge.navigateToMiniTool === "function") {
      window.xhsBridge.navigateToMiniTool({
        appId: proCfg.appId,
        extraData: { from: fromId, entry: entry || "settings" }
      }).then(function (res) {
        if (res && res.ok === false && hooks && typeof hooks.toast === "function") {
          hooks.toast("请在小红书最新版客户端内打开典藏版");
        }
      }).catch(function () {
        if (hooks && typeof hooks.toast === "function") {
          hooks.toast("典藏版跳转未完成，请稍后再试");
        }
      });
    } else if (hooks && typeof hooks.toast === "function") {
      hooks.toast("请在小红书客户端内体验典藏版");
    }
  }

  function createUpsellCard(proCfg, cardId, entry) {
    var el = document.createElement("div");
    el.id = cardId;
    el.className = "hh-pro-card";
    el.innerHTML =
      '<div class="hp-info">' +
        '<span class="hp-kicker">典藏完全版</span>' +
        '<div class="hp-title">' + proCfg.title + '</div>' +
        '<div class="hp-sub">' + proCfg.subtitle + '</div>' +
      '</div>' +
      '<button type="button" class="hp-btn">' + proCfg.priceText + '</button>';

    var btn = el.querySelector(".hp-btn");
    if (btn) {
      btn.onclick = function (ev) {
        ev.stopPropagation();
        navigateToPro(proCfg, entry);
      };
    }
    return el;
  }

  function mountCards() {
    var proCfg = getProConfig();
    if (!proCfg) return;
    injectStyles();

    var targets = [
      {
        panel: document.querySelector("#set-sheet .panel"),
        id: "hh-pro-card-set",
        entry: "settings",
        afterSelector: ".panel-h"
      },
      {
        panel: document.querySelector("#save-sheet .panel"),
        id: "hh-pro-card-save",
        entry: "save",
        afterSelector: ""
      },
      {
        panel: document.querySelector("#cheats-sheet .panel"),
        id: "hh-pro-card-cheats",
        entry: "cheats",
        afterSelector: ""
      }
    ];

    for (var i = 0; i < targets.length; i++) {
      var t = targets[i];
      if (!t.panel || document.getElementById(t.id)) continue;
      var card = createUpsellCard(proCfg, t.id, t.entry);
      if (t.afterSelector) {
        var anchor = t.panel.querySelector(t.afterSelector);
        if (anchor && anchor.parentNode === t.panel) {
          t.panel.insertBefore(card, anchor.nextSibling);
          continue;
        }
      }
      t.panel.appendChild(card);
    }
  }

  function boot() {
    mountCards();
    if (window.HandheldHooks && typeof window.HandheldHooks.on === "function") {
      window.HandheldHooks.on("sheetOpen", mountCards);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
