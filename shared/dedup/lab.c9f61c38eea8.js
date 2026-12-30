/* 样机页：开关改配置，画面来自内核 source()，按键走 setButton。 */
(function () {
  "use strict";

  /* 包里已经有内核时就在本页启动。容器会丢掉内联脚本，不能只靠 index.html 里的赋值。 */
  if (!window.HANDHELD_INLINE && window.GGEMU_CORE) {
    window.HANDHELD_INLINE = 1;
  }
  if (window.HANDHELD_INLINE && !window.HANDHELD_ASSET) {
    window.HANDHELD_ASSET = "handheld/skins/";
  }

  var M = window.HANDHELD_MODEL;
  var P = window.HANDHELD_PAINT;
  var GAMES = {
    "mario-nes": { profile: "two", left: "dpad", theme: "famicom" },
    "contra-nes": { profile: "diamond", left: "stick", theme: "famicom" },
    "sf2ce-cps1": { profile: "six", left: "stick", theme: "black" }
  };
  var TOOLS = [
    ["save", "存档"],
    ["fast", "3× 加速"],
    ["settings", "设置"],
    ["record", "59s 录屏"]
  ];

  var state = {
    game: window.HANDHELD_LOCK || "mario-nes",
    view: "portrait",
    profile: "two",
    left: (window.HANDHELD_DEFAULT_LEFT === "stick" || window.HANDHELD_DEFAULT_LEFT === "dpad") ? window.HANDHELD_DEFAULT_LEFT : "dpad",
    leftChosen: false,
    theme: "black",
    skin: ({ gba: 1, snes: 1, gbc: 1 }[window.HANDHELD_DEFAULT_SKIN]) ? window.HANDHELD_DEFAULT_SKIN : "gba",
    deck: (window.HANDHELD_FACE === "ra") ? "ra" : "delta",
    face: "letter",
    muted: false,
    held: {},
    holdPick: false,
    fast: false,
    look: 4,
    lookChosen: false,
    filter: "raw",
    recMode: "game",
    vibrate: true,
    gyroOn: false,
    gyroInvY: false,
    fullscreen: false,
    fsPadVisible: true,
    fsPadMode: "normal",
    prevViewBeforeFs: "portrait",
    fsMenuOpen: false,
    cheats: {}
  };
  var lastPhysLand = null;
  var LOOKS = ["look-clear", "look-pearl", "look-famicom", "look-mint", "look-grape", "look-night"];
  var LOOK_NAME = ["经典原色", "珍珠白", "红白机", "薄荷绿", "冰川蓝", "曜石黑"];
  var hookListeners = {};
  var playAccMs = 0;
  var playResumeAt = Date.now();
  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("visibilitychange", function () {
      var now = Date.now();
      if (document.hidden) {
        if (playResumeAt > 0) {
          playAccMs += Math.max(0, now - playResumeAt);
          playResumeAt = 0;
        }
      } else {
        playResumeAt = now;
      }
    });
  }
  function getPlaySec() {
    var total = playAccMs + (playResumeAt > 0 && !document.hidden ? Math.max(0, Date.now() - playResumeAt) : 0);
    return Math.floor(total / 1000);
  }
  function onHook(ev, fn) {
    if (!ev || typeof fn !== "function") return;
    if (!hookListeners[ev]) hookListeners[ev] = [];
    if (hookListeners[ev].indexOf(fn) === -1) hookListeners[ev].push(fn);
  }
  function offHook(ev, fn) {
    var list = hookListeners[ev];
    if (!list) return;
    var idx = list.indexOf(fn);
    if (idx !== -1) list.splice(idx, 1);
  }
  function emitHook(ev, payload) {
    var list = hookListeners[ev];
    if (!list || !list.length) return;
    for (var i = 0; i < list.length; i++) {
      try { list[i](payload); } catch (_) {}
    }
  }
  function unlockBonusLook(lookId, label) {
    if (!lookId || typeof lookId !== "string") return false;
    var idx = LOOKS.indexOf(lookId);
    if (idx === -1) {
      LOOKS.push(lookId);
      LOOK_NAME.push(label || lookId);
      return true;
    }
    return false;
  }
  function setLookById(lookId, silent) {
    var idx = LOOKS.indexOf(lookId);
    if (idx === -1) return false;
    state.look = idx;
    if (!silent) {
      state.lookChosen = true;
      savePrefs();
    }
    applyLook();
    if (!silent) toast("配色：" + (LOOK_NAME[idx] || lookId));
    return true;
  }
  function activeLookId() {
    return state.previewLookId || LOOKS[state.look] || LOOKS[4];
  }
  function previewLook(lookId) {
    state.previewLookId = (lookId && typeof lookId === "string") ? lookId : "";
    applyLook();
    return true;
  }
  function getLookId() {
    return activeLookId();
  }
  var pressed = {};
  var pointers = {};

  function prefKey() {
    return "ggemu_handheld_prefs_v2_" + romId();
  }

  function cheatsKey() {
    return "ggemu_cheats_cfg_" + romId();
  }

  function loadPrefs() {
    try {
      var raw = localStorage.getItem(prefKey());
      if (raw) {
        var p = JSON.parse(raw);
        if (p) {
          if (p.leftChosen && (p.left === "stick" || p.left === "dpad")) {
            state.left = p.left;
            state.leftChosen = true;
          } else if (!window.HANDHELD_DEFAULT_LEFT && (p.left === "stick" || p.left === "dpad")) {
            state.left = p.left;
          }
          if (p.filter === "raw" || p.filter === "lcd" || p.filter === "retro" || p.filter === "sharp") state.filter = p.filter;
          if (p.recMode === "game" || p.recMode === "full") state.recMode = p.recMode;
          if (typeof p.vibrate === "boolean") state.vibrate = p.vibrate;
          if (typeof p.gyroInvY === "boolean") state.gyroInvY = p.gyroInvY;
          if (typeof p.gyroOn === "boolean") state.gyroOn = p.gyroOn;
          // 保留用户主动选过的配色，忽略旧缓存自动写入的默认 look: 0，确保平滑切到默认冰川蓝
          if (typeof p.look === "number" && p.look >= 0 && p.look < LOOKS.length && (p.lookChosen || p.look !== 0)) {
            state.look = p.look;
            state.lookChosen = true;
          }
          if (p.skin && { gba: 1, snes: 1, gbc: 1 }[p.skin]) state.skin = p.skin;
          if (p.fsPadMode === "normal" || p.fsPadMode === "light" || p.fsPadMode === "hidden") {
            state.fsPadMode = p.fsPadMode;
            state.fsPadVisible = p.fsPadMode !== "hidden";
          }
        }
      }
    } catch (err) {}
    try {
      var ch = localStorage.getItem(cheatsKey());
      if (ch) state.cheats = JSON.parse(ch) || {};
    } catch (_) {}
  }

  function savePrefs() {
    try {
      localStorage.setItem(prefKey(), JSON.stringify({
        left: state.left,
        leftChosen: !!state.leftChosen,
        filter: state.filter,
        recMode: state.recMode,
        vibrate: state.vibrate,
        gyroOn: state.gyroOn,
        gyroInvY: state.gyroInvY,
        look: state.look,
        lookChosen: !!state.lookChosen,
        skin: state.skin,
        fsPadMode: state.fsPadMode || "normal"
      }));
    } catch (err) {}
  }

  // 通关攻略二级弹窗与逻辑
  function hasCoreCheats() {
    return getCoreCheats().length > 0;
  }

  function syncCheatEntryVisibility() {
    var btn = document.querySelector('[data-tool="open-cheats"]');
    if (btn) btn.hidden = !hasCoreCheats();
    syncActionRowLastClass();
  }

  function syncActionRowLastClass() {
    var row = document.querySelector("#set-sheet .hh-set-actions");
    if (!row) return;
    var btns = row.querySelectorAll("button");
    var lastVis = null;
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.remove("is-last");
      if (!btns[i].hidden && btns[i].style.display !== "none") lastVis = btns[i];
    }
    if (lastVis) lastVis.classList.add("is-last");
  }

  function hasSavedCheatsConfig() {
    if (Object.keys(state.cheats).length > 0) return true;
    try {
      return localStorage.getItem(cheatsKey()) !== null;
    } catch (_) {
      return false;
    }
  }

  function isToggleCheatItem(item) {
    return !!item && (!item.type || item.type === "toggle");
  }

  function findCoreCheat(id) {
    var items = getCoreCheats();
    for (var i = 0; i < items.length; i++) {
      if (items[i] && items[i].id === id) return items[i];
    }
    return null;
  }

  function enableAllCheats() {
    var items = getCoreCheats();
    if (!items.length) return false;
    var enabledAny = false;
    items.forEach(function (item) {
      if (!isToggleCheatItem(item)) return;
      enabledAny = true;
      state.cheats[item.id] = true;
      if (core && typeof core.setCheat === "function") {
        try { core.setCheat(item.id, true); } catch (_) {}
      }
    });
    if (enabledAny) {
      try {
        localStorage.setItem(cheatsKey(), JSON.stringify(state.cheats));
      } catch (_) {}
    }
    return enabledAny;
  }

  function openCheatsSheet() {
    if (!hasCoreCheats()) {
      toast("该游戏保持原汁原味原版体验");
      return;
    }
    injectBrandGuideStyles();
    if ($("set-sheet")) $("set-sheet").hidden = true;
    var sheet = $("cheats-sheet");
    if (!sheet) return;
    sheet.hidden = false;
    renderCheatsList();
  }

  function closeCheatsSheet() {
    var sheet = $("cheats-sheet");
    if (sheet) sheet.hidden = true;
  }

  function getCoreCheats() {
    if (core && typeof core.getCheats === "function") {
      try {
        var list = core.getCheats();
        if (Array.isArray(list) && list.length) return list;
      } catch (e) {}
    }
    return [];
  }

  function renderCheatsList() {
    var listEl = $("cheats-list");
    var sheet = $("cheats-sheet");
    var isF = isAuthorFollowed();
    if (sheet) {
      var fTitle = sheet.querySelector(".cheats-follow-card .f-title");
      var fTip = sheet.querySelector(".cheats-follow-card .f-tip");
      if (fTitle) fTitle.textContent = isF ? "已解锁全部通关攻略" : "关注作者免费解锁攻略";
      if (fTip) fTip.textContent = isF ? "下方选项可随时开关，支持一键恢复原版难度。" : "点击下方任意攻略或关注按钮，关注后立即解锁全套。";
    }
    var btnFollow = $("btn-follow-author");
    if (btnFollow) {
      btnFollow.textContent = isF ? "已关注 · 进主页玩 200+ 款" : "立即关注免费解锁";
      btnFollow.classList.toggle("is-followed", isF);
    }
    if (!listEl) return;
    var items = getCoreCheats();
    listEl.innerHTML = "";
    var lastGroup = "";
    items.forEach(function (item) {
      if (!item) return;
      if (item.group && item.group !== lastGroup) {
        lastGroup = item.group;
        var grpEl = document.createElement("div");
        grpEl.className = "cheats-group-title";
        grpEl.textContent = item.group;
        listEl.appendChild(grpEl);
      }
      var row = document.createElement("div");
      if (item.type === "guide") {
        row.className = "cheats-item is-guide-link";
        row.setAttribute("data-cheat-id", item.id);
        var infoG = document.createElement("div");
        infoG.className = "info";
        var nameG = document.createElement("span");
        nameG.className = "name";
        nameG.textContent = item.name || "图文攻略";
        var descG = document.createElement("span");
        descG.className = "desc";
        descG.textContent = item.shortDesc || "点击展开独立窗口查看详细过关路线";
        infoG.appendChild(nameG);
        infoG.appendChild(descG);
        var btnG = document.createElement("button");
        btnG.type = "button";
        btnG.className = "cheats-action-btn";
        btnG.textContent = item.btnText || "查看攻略";
        row.appendChild(infoG);
        row.appendChild(btnG);
        listEl.appendChild(row);
        return;
      }
      if (item.type === "action") {
        row.className = "cheats-item is-action";
        row.setAttribute("data-cheat-id", item.id);
        var infoA = document.createElement("div");
        infoA.className = "info";
        var nameA = document.createElement("span");
        nameA.className = "name";
        nameA.textContent = item.name || "";
        var descA = document.createElement("span");
        descA.className = "desc";
        descA.textContent = item.desc || "";
        infoA.appendChild(nameA);
        infoA.appendChild(descA);
        var btnA = document.createElement("button");
        btnA.type = "button";
        btnA.className = "cheats-action-btn";
        btnA.textContent = item.btnText || "执行";
        row.appendChild(infoA);
        row.appendChild(btnA);
        listEl.appendChild(row);
        return;
      }
      var active = state.cheats[item.id] !== undefined ? !!state.cheats[item.id] : !!item.active;
      row.className = "cheats-item";
      row.setAttribute("data-cheat-id", item.id);
      row.innerHTML =
        '<div class="info">' +
          '<span class="name">' + item.name + '</span>' +
          '<span class="desc">' + item.desc + '</span>' +
        '</div>' +
        '<div class="cheats-box' + (active ? ' is-checked' : '') + '">' + (active ? "✓" : "") + '</div>';
      listEl.appendChild(row);
    });
  }

  function runActionCheat(item) {
    if (!item || !core || typeof core.setCheat !== "function") return;
    var res = false;
    try { res = core.setCheat(item.id, true); } catch (_) { res = false; }
    if (res && typeof res === "object") {
      if (res.ok === false) {
        toast(res.msg || item.failText || "请先进入关卡后再使用");
        return;
      }
      if (res.close !== false) closeCheatsSheet();
      toast(res.msg || item.okText || "已执行");
      return;
    }
    if (res === false) {
      toast(item.failText || "请先进入关卡后再使用");
      return;
    }
    closeCheatsSheet();
    emitHook("cheatToggle", { id: item.id, active: true, action: true, romId: romId(), playSec: getPlaySec() });
    toast(item.okText || "已执行");
  }

  function applyCheatToggle(id, cur) {
    state.cheats[id] = cur;
    try {
      localStorage.setItem(cheatsKey(), JSON.stringify(state.cheats));
    } catch (_) {}
    if (core && typeof core.setCheat === "function") {
      try { core.setCheat(id, cur); } catch (_) {}
    }
    renderCheatsList();
    if (cur) {
      emitHook("cheatToggle", { id: id, active: true, romId: romId(), playSec: getPlaySec() });
    }
    toast(cur ? "已开启该项攻略" : "已恢复原版难度");
  }

  function closeCheatGuideModal() {
    var sheet = $("cheat-guide-sheet");
    if (sheet) sheet.hidden = true;
  }

  function openCheatGuideModal(item) {
    if (!item) return;
    injectBrandGuideStyles();
    var sheet = $("cheat-guide-sheet");
    if (!sheet) {
      sheet = document.createElement("div");
      sheet.id = "cheat-guide-sheet";
      sheet.className = "modal";
      sheet.hidden = true;
      sheet.innerHTML =
        '<div class="panel">' +
          '<div class="panel-h"><span class="cg-title"></span><em class="panel-x" data-close-guide="1">×</em></div>' +
          '<div class="cg-body"></div>' +
          '<button type="button" class="panel-btn wide" data-close-guide="1">返回通关攻略</button>' +
        '</div>';
      document.body.appendChild(sheet);
      sheet.addEventListener("click", function (ev) {
        if (ev.target === sheet || ev.target.closest("[data-close-guide]")) {
          closeCheatGuideModal();
        }
      });
    }
    var titleEl = sheet.querySelector(".cg-title");
    var bodyEl = sheet.querySelector(".cg-body");
    if (titleEl) titleEl.textContent = item.name || "过关攻略";
    if (bodyEl) bodyEl.textContent = item.desc || "";
    sheet.hidden = false;
  }

  function toggleCheat(id) {
    var item = findCoreCheat(id);
    if (item && item.type === "guide") {
      openCheatGuideModal(item);
      return;
    }
    if (item && item.type === "action") {
      if (!isAuthorFollowed()) {
        pulseBezelFollowChip(3000);
        showMenuGuideBubble(
          "Alex 游戏百宝箱",
          "点右上角「···」，在作者旁点「关注」",
          true
        );
      }
      runActionCheat(item);
      return;
    }
    var cur = !state.cheats[id];
    if (cur && !isAuthorFollowed()) {
      pulseBezelFollowChip(3000);
      showMenuGuideBubble(
        "Alex 游戏百宝箱",
        "点右上角「···」，在作者旁点「关注」",
        true
      );
    }
    applyCheatToggle(id, cur);
  }

  // 合规品牌指引：右上角「···」精准指向气泡 + 面板底部合集名片（零外部关注接口调用）
  var menuGuideTimer = null;
  var menuGuideAutoShown = false;
  var MENU_GUIDE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

  function isMenuGuideCoolingDown() {
    try {
      var last = Number(localStorage.getItem("ggemu_menu_guide_ts")) || 0;
      if (last && Date.now() - last < MENU_GUIDE_COOLDOWN_MS) return true;
    } catch (_) {}
    return false;
  }

  function markMenuGuideAutoShown() {
    menuGuideAutoShown = true;
    try { localStorage.setItem("ggemu_menu_guide_ts", String(Date.now())); } catch (_) {}
  }

  function injectBrandGuideStyles() {
    if ($("fn-nudge-style")) return;
    var style = document.createElement("style");
    style.id = "fn-nudge-style";
    style.textContent =
      "@keyframes mgFloat{0%,100%{transform:translateY(0);}50%{transform:translateY(-3px);}}" +
      "#xhs-menu-guide{position:fixed;right:12px;top:calc(env(safe-area-inset-top,0px) + 54px);z-index:66;max-width:calc(100vw - 24px);pointer-events:auto;opacity:0;transform:translateY(-8px) scale(0.96);transition:opacity .22s ease,transform .22s ease;}" +
      "body.is-land #xhs-menu-guide,body.is-fullscreen #xhs-menu-guide{top:14px;}" +
      "#xhs-menu-guide.is-show{opacity:1;transform:translateY(0) scale(1);}" +
      "#xhs-menu-guide.is-pulse .mg-box{animation:mgPulse .42s ease-in-out 2;}" +
      "@keyframes mgPulse{0%,100%{transform:scale(1);box-shadow:0 8px 24px rgba(0,0,0,0.22);}50%{transform:scale(1.04);box-shadow:0 10px 28px rgba(255,36,66,0.34);}}" +
      "#xhs-menu-guide .mg-arrow{position:absolute;top:-6px;right:56px;width:12px;height:12px;transform:rotate(45deg);background:#ffffff;box-shadow:-2px -2px 5px rgba(0,0,0,0.06);}" +
      "#xhs-menu-guide .mg-box{position:relative;padding:9px 14px;border-radius:14px;background:#ffffff;box-shadow:0 8px 24px rgba(0,0,0,0.22);color:#1f2329;}" +
      "#xhs-menu-guide .mg-line{display:flex;align-items:center;font:600 12.5px/1.4 PingFang SC,sans-serif;color:#1f2329;white-space:nowrap;}" +
      "#xhs-menu-guide .mg-line>*+*{margin-left:8px;}" +
      "#xhs-menu-guide .mg-line b{color:#ff2442;font-weight:700;}" +
      "#xhs-menu-guide .mg-close{flex-shrink:0;width:24px;height:24px;border:0;border-radius:50%;background:rgba(31,35,41,0.12);color:#1f2329;font:700 15px/1 PingFang SC,sans-serif;padding:0;display:flex;align-items:center;justify-content:center;touch-action:manipulation;}" +
      "#xhs-menu-guide .mg-reward-btn{display:none;align-items:center;justify-content:center;width:100%;height:30px;margin-top:8px;padding:0 12px;border:0;border-radius:9px;background:#ff2442;color:#ffffff;font:700 12px/1 PingFang SC,sans-serif;cursor:pointer;touch-action:manipulation;}" +
      "#xhs-menu-guide .mg-reward-btn.is-show{display:flex;}" +
      "#xhs-menu-guide .mg-reward-btn:active{filter:brightness(0.92);}" +
      "#xhs-series-sheet{position:fixed;inset:0;z-index:60;background:rgba(10,12,18,0.52);display:flex;align-items:flex-end;justify-content:center;opacity:0;transition:opacity .22s ease;}" +
      "#xhs-series-sheet.is-open{opacity:1;}" +
      "#xhs-series-sheet .xs-card{width:100%;max-width:480px;max-height:76dvh;background:#ffffff;color:#1a1c22;border-radius:22px 22px 0 0;box-shadow:0 -12px 36px rgba(0,0,0,0.32);display:flex;flex-direction:column;overflow:hidden;transform:translateY(28px);transition:transform .24s cubic-bezier(.22,1,.36,1);padding-bottom:env(safe-area-inset-bottom,0px);}" +
      "#xhs-series-sheet.is-open .xs-card{transform:translateY(0);}" +
      "body.is-land #xhs-series-sheet .xs-card{max-height:84dvh;border-radius:18px 18px 0 0;}" +
      "#xhs-series-sheet .xs-top-bar{position:relative;display:flex;align-items:center;justify-content:center;height:48px;padding:12px 16px 6px;flex-shrink:0;}" +
      "#xhs-series-sheet .xs-grab{width:40px;height:4px;border-radius:99px;background:#d8dce4;}" +
      "#xhs-series-sheet .xs-x{position:absolute;right:14px;top:8px;width:36px;height:36px;border:1px solid #dcdfe6;border-radius:50%;background:#eef0f4;color:#1a1c22;font:700 22px/1 PingFang SC,sans-serif;display:flex;align-items:center;justify-content:center;cursor:pointer;touch-action:manipulation;}" +
      "#xhs-series-sheet .xs-x:active{background:#dfe3ea;transform:scale(0.94);}" +
      "#xhs-series-sheet .xs-author{display:flex;align-items:center;padding:8px 18px 14px;border-bottom:1px solid #f0f1f5;flex-shrink:0;}" +
      "#xhs-series-sheet .xs-author>*+*{margin-left:12px;}" +
      "#xhs-series-sheet .xs-avatar{width:48px;height:48px;border-radius:50%;overflow:hidden;flex-shrink:0;background:linear-gradient(135deg,#252836,#11131a);border:1.5px solid #eceef2;display:flex;align-items:center;justify-content:center;}" +
      "#xhs-series-sheet .xs-avatar img{width:100%;height:100%;object-fit:cover;display:block;}" +
      "#xhs-series-sheet .xs-meta{flex:1;min-width:0;}" +
      "#xhs-series-sheet .xs-name-row{display:flex;align-items:center;flex-wrap:wrap;}" +
      "#xhs-series-sheet .xs-name-row>*+*{margin-left:6px;}" +
      "#xhs-series-sheet .xs-name{font:700 16px/1.25 PingFang SC,sans-serif;color:#1a1c22;}" +
      "#xhs-series-sheet .xs-badge{padding:2px 6px;border-radius:6px;background:#fff0f2;color:#ff2442;font:600 10.5px/1.2 PingFang SC,sans-serif;}" +
      "#xhs-series-sheet .xs-handle{margin-top:2px;font:11.5px/1.3 PingFang SC,sans-serif;color:#7a808d;}" +
      "#xhs-series-sheet .xs-bio{margin-top:3px;font:12px/1.35 PingFang SC,sans-serif;color:#555b68;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}" +
      "#xhs-series-sheet .xs-follow-btn{flex-shrink:0;height:34px;padding:0 15px;border:0;border-radius:999px;background:#ff2442;color:#ffffff;font:700 13px/1 PingFang SC,sans-serif;cursor:pointer;touch-action:manipulation;box-shadow:0 4px 12px rgba(255,36,66,0.28);}" +
      "#xhs-series-sheet .xs-follow-btn:active{transform:scale(0.96);filter:brightness(0.94);}" +
      "#xhs-series-sheet .xs-body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:12px 18px 10px;}" +
      "#xhs-series-sheet .xs-next-card{display:flex;align-items:center;justify-content:space-between;width:100%;text-align:left;padding:11px 13px;margin-bottom:14px;border-radius:14px;background:linear-gradient(135deg,#fff5f6,#ffecef);border:1px solid #ffd5dc;cursor:pointer;touch-action:manipulation;}" +
      "#xhs-series-sheet .xs-next-card>*+*{margin-left:10px;}" +
      "#xhs-series-sheet .xs-next-card:active{filter:brightness(0.96);}" +
      "#xhs-series-sheet .xs-next-kicker{font:600 11px/1.2 PingFang SC,sans-serif;color:#d9203a;}" +
      "#xhs-series-sheet .xs-next-title{margin-top:3px;font:700 14px/1.3 PingFang SC,sans-serif;color:#1a1c22;}" +
      "#xhs-series-sheet .xs-next-cta{flex-shrink:0;padding:6px 12px;border-radius:999px;background:#ff2442;color:#ffffff;font:700 12px/1 PingFang SC,sans-serif;}" +
      "#xhs-series-sheet .xs-hall-card{display:flex;align-items:center;width:100%;padding:11px 12px;margin:2px 0 10px;border:1px solid #2d3f63;border-radius:14px;background:linear-gradient(135deg,#182236 0%,#223252 60%,#2a3e66 100%);color:#ffffff;text-align:left;cursor:pointer;touch-action:manipulation;box-shadow:0 6px 18px rgba(24,34,54,0.22);}" +
      "#xhs-series-sheet .xs-hall-card>*+*{margin-left:11px;}" +
      "#xhs-series-sheet .xs-hall-card:active{transform:scale(0.985);filter:brightness(0.95);}" +
      "#xhs-series-sheet .xs-hall-card.is-loading{opacity:0.65;pointer-events:none;}" +
      "#xhs-series-sheet .xs-hall-thumb{width:46px;height:46px;border-radius:11px;overflow:hidden;flex-shrink:0;background:#101726;border:1px solid rgba(255,255,255,0.22);display:flex;align-items:center;justify-content:center;color:#ffffff;font:700 11px/1 PingFang SC,sans-serif;}" +
      "#xhs-series-sheet .xs-hall-thumb img{width:100%;height:100%;object-fit:cover;display:block;}" +
      "#xhs-series-sheet .xs-hall-info{flex:1;min-width:0;}" +
      "#xhs-series-sheet .xs-hall-title{font:700 14px/1.3 PingFang SC,sans-serif;color:#ffffff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}" +
      "#xhs-series-sheet .xs-hall-desc{margin-top:3px;font:11.5px/1.35 PingFang SC,sans-serif;color:rgba(230,238,252,0.88);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}" +
      "#xhs-series-sheet .xs-hall-cta{flex-shrink:0;padding:6px 11px;border-radius:999px;background:#ff2442;color:#ffffff;font:700 12px/1 PingFang SC,sans-serif;white-space:nowrap;}" +
      "#xhs-series-sheet .xs-sec-h{display:flex;align-items:baseline;justify-content:space-between;margin:2px 0 8px;}" +
      "#xhs-series-sheet .xs-sec-t{font:700 14px/1.3 PingFang SC,sans-serif;color:#1a1c22;}" +
      "#xhs-series-sheet .xs-sec-sub{font:11.5px/1.3 PingFang SC,sans-serif;color:#8a909e;}" +
      "#xhs-series-sheet .xs-list{display:flex;flex-direction:column;margin-bottom:14px;}" +
      "#xhs-series-sheet .xs-list>*+*{margin-top:2px;}" +
      "#xhs-series-sheet .xs-item{display:flex;align-items:center;width:100%;padding:9px 8px;border:0;border-bottom:1px solid #f3f4f7;background:transparent;text-align:left;cursor:pointer;touch-action:manipulation;border-radius:12px;transition:background .15s ease;}" +
      "#xhs-series-sheet .xs-item>*+*{margin-left:12px;}" +
      "#xhs-series-sheet .xs-item:last-child{border-bottom:0;}" +
      "#xhs-series-sheet .xs-item:active{background:#f5f6f9;}" +
      "#xhs-series-sheet .xs-item.is-cur{background:#fafbfc;cursor:default;}" +
      "#xhs-series-sheet .xs-item.is-loading{opacity:0.6;pointer-events:none;}" +
      "#xhs-series-sheet .xs-thumb{width:48px;height:48px;border-radius:12px;overflow:hidden;flex-shrink:0;background:#1e2230;display:flex;align-items:center;justify-content:center;color:#ffffff;font:700 11px/1 PingFang SC,sans-serif;border:1px solid rgba(0,0,0,0.06);}" +
      "#xhs-series-sheet .xs-thumb img{width:100%;height:100%;object-fit:cover;display:block;}" +
      "#xhs-series-sheet .xs-info{flex:1;min-width:0;}" +
      "#xhs-series-sheet .xs-it-head{display:flex;align-items:center;}" +
      "#xhs-series-sheet .xs-it-head>*+*{margin-left:6px;}" +
      "#xhs-series-sheet .xs-it-name{font:700 14.5px/1.3 PingFang SC,sans-serif;color:#1a1c22;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}" +
      "#xhs-series-sheet .xs-it-tag{flex-shrink:0;padding:1px 6px;border-radius:5px;background:#eef1f6;color:#4a5160;font:600 10.5px/1.35 PingFang SC,sans-serif;}" +
      "#xhs-series-sheet .xs-it-desc{margin-top:3px;font:12px/1.35 PingFang SC,sans-serif;color:#7a808d;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}" +
      "#xhs-series-sheet .xs-it-act{flex-shrink:0;font:600 12.5px/1 PingFang SC,sans-serif;color:#8a909e;padding-left:6px;}" +
      "#xhs-series-sheet .xs-item:not(.is-cur) .xs-it-act{color:#ff2442;font-size:13px;}" +
      "#xhs-series-sheet .xs-foot{flex-shrink:0;padding:10px 18px 12px;border-top:1px solid #f0f1f5;text-align:center;font:600 12px/1.4 PingFang SC,sans-serif;color:#ff2442;background:#fffafb;cursor:pointer;touch-action:manipulation;}" +
      "#xhs-series-sheet .xs-jump-tip{flex-shrink:0;margin:8px 18px 0;padding:8px 12px;border-radius:10px;background:#fff1f2;border:1px solid #fecdd3;color:#be123c;font:600 12px/1.4 PingFang SC,sans-serif;text-align:center;word-break:break-word;}" +
      "#xhs-series-sheet .xs-jump-tip.is-guide{background:#eff6ff;border-color:#bfdbfe;color:#1e40af;}" +
      "#xhs-close-guide{position:fixed;right:12px;top:calc(env(safe-area-inset-top,0px) + 54px);z-index:150;max-width:calc(100vw - 24px);pointer-events:auto;opacity:0;transform:translateY(-8px) scale(0.96);transition:opacity .22s ease,transform .22s ease;}" +
      "body.is-land #xhs-close-guide,body.is-fullscreen #xhs-close-guide{top:14px;}" +
      "#xhs-close-guide.is-show{opacity:1;transform:translateY(0) scale(1);}" +
      "#xhs-close-guide .cg-arrow{position:absolute;top:-6px;right:22px;width:12px;height:12px;transform:rotate(45deg);background:#ffffff;box-shadow:-2px -2px 5px rgba(0,0,0,0.06);}" +
      "#xhs-close-guide .cg-box{position:relative;padding:9px 14px;border-radius:14px;background:#ffffff;box-shadow:0 8px 24px rgba(0,0,0,0.24);color:#1f2329;}" +
      "#xhs-close-guide .cg-line{display:flex;align-items:center;font:600 12.5px/1.4 PingFang SC,sans-serif;color:#1f2329;white-space:nowrap;}" +
      "#xhs-close-guide .cg-line>*+*{margin-left:8px;}" +
      "#xhs-close-guide .cg-line b{color:#ff2442;font-weight:700;}" +
      "#xhs-close-guide .cg-close{flex-shrink:0;width:24px;height:24px;border:0;border-radius:50%;background:rgba(31,35,41,0.12);color:#1f2329;font:700 15px/1 PingFang SC,sans-serif;padding:0;display:flex;align-items:center;justify-content:center;touch-action:manipulation;}" +
      ".fn-card{position:relative;overflow:hidden;transform:translateZ(0);margin-top:12px;padding:11px 12px;border-radius:12px;background:var(--modal-surface,rgba(255,255,255,0.06));border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.12));display:flex;align-items:center;justify-content:space-between;transition:border-color .25s ease,background .25s ease;}" +
      ".fn-card.is-unfollowed{border-color:rgba(255,255,255,0.52);}" +
      ".fn-card.is-unfollowed::after{content:'';position:absolute;top:0;bottom:0;left:0;width:44%;background:linear-gradient(112deg,rgba(255,255,255,0) 18%,rgba(255,255,255,0.36) 50%,rgba(255,255,255,0) 82%);pointer-events:none;will-change:transform,opacity;animation:chipSheen 2.8s ease-in-out infinite;}" +
      ".fn-card.is-highlight{border-color:var(--modal-accent,#e8473b);background:rgba(232,71,59,0.12);}" +
      ".fn-card .fn-card-info{flex:1;min-width:0;padding-right:10px;text-align:left;}" +
      ".fn-card .fn-card-title{font:600 12.5px/1.3 PingFang SC,sans-serif;color:var(--modal-text,#fff);}" +
      ".fn-card .fn-card-desc{margin-top:3px;font:11px/1.4 PingFang SC,sans-serif;color:var(--modal-sub,rgba(255,255,255,0.72));}" +
      ".fn-card .fn-card-btn,#quick .fn-card .fn-card-btn{flex-shrink:0;height:30px;margin:0;padding:0 11px;border:0;border-radius:10px;background:var(--modal-accent,#e8473b) !important;color:var(--modal-accenttext,#fff) !important;font:700 11.5px/1 PingFang SC,sans-serif;touch-action:manipulation;}" +
      "#cheats-sheet .cheats-box{border:2px solid var(--modal-sub,#64748b);background:var(--modal-surface,rgba(148,163,184,0.16));box-shadow:inset 0 0 0 1px var(--modal-border,rgba(148,163,184,0.22));color:transparent;}" +
      "#cheats-sheet .cheats-box.is-checked{background:var(--modal-accent,#e8473b);border-color:var(--modal-accent,#e8473b);box-shadow:none;color:var(--modal-accenttext,#ffffff);}" +
      "#cheats-sheet .cheats-group-title{margin:10px 0 2px;padding:0 2px;font:700 11.5px/1.3 PingFang SC,sans-serif;letter-spacing:0.6px;color:var(--modal-sub,rgba(255,255,255,0.72));display:flex;align-items:center;}" +
      "#cheats-sheet .cheats-group-title::after{content:'';flex:1;height:1px;margin-left:8px;background:var(--modal-surfaceborder,rgba(148,163,184,0.22));}" +
      "#cheats-sheet .cheats-action-btn{flex-shrink:0;height:30px;padding:0 11px;border:0;border-radius:10px;background:var(--modal-accent,#e8473b);color:var(--modal-accenttext,#ffffff);font:700 11.5px/1 PingFang SC,sans-serif;cursor:pointer;touch-action:manipulation;white-space:nowrap;}" +
      "#cheats-sheet .cheats-action-btn:active{filter:brightness(0.9);}" +
      "#cheats-sheet .cheats-item.is-guide-link .name{color:var(--modal-text,#ffffff);}" +
      "#cheat-guide-sheet{z-index:48;}" +
      "#cheat-guide-sheet .panel-h{padding-right:34px;line-height:1.35;}" +
      "#cheat-guide-sheet .cg-body{font:13px/1.68 PingFang SC,sans-serif;color:var(--modal-text,#f2f2f4);white-space:pre-line;word-break:break-word;background:var(--modal-surface,rgba(255,255,255,0.06));border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.12));border-radius:12px;padding:12px 13px;}" +
      ".modal,#set-sheet,#cheats-sheet{box-sizing:border-box !important;padding:var(--xhs-modal-top,max(92px,calc(env(safe-area-inset-top,0px) + 58px))) 20px max(20px,calc(env(safe-area-inset-bottom,0px) + 14px)) !important;}" +
      "body.is-land .modal,body.is-land #set-sheet,body.is-land #cheats-sheet,body.is-fullscreen .modal,body.is-fullscreen #set-sheet,body.is-fullscreen #cheats-sheet{padding:max(48px,calc(env(safe-area-inset-top,0px) + 42px)) 20px max(16px,calc(env(safe-area-inset-bottom,0px) + 10px)) !important;}" +
      ".modal .panel{max-height:100% !important;overflow-y:auto !important;-webkit-overflow-scrolling:touch;}" +
      ".panel-h .panel-x{right:-2px !important;top:-6px !important;width:38px !important;height:38px !important;z-index:2;}" +
      "@keyframes chipBreath{0%,100%{opacity:0.95;}50%{opacity:0.20;}}" +
      "@keyframes chipDotPulse{0%,100%{transform:scale3d(1,1,1);opacity:1;}50%{transform:scale3d(1.32,1.32,1);opacity:0.60;}}" +
      "@keyframes chipSheen{0%{transform:translate3d(-120%,0,0);opacity:0;}14%{opacity:0.86;}46%{transform:translate3d(260%,0,0);opacity:0;}100%{transform:translate3d(260%,0,0);opacity:0;}}" +
      ".modal[hidden] .fn-card.is-unfollowed::after,#set-sheet[hidden] .fn-card.is-unfollowed::after,#cheats-sheet[hidden] .fn-card.is-unfollowed::after,#quick[hidden] .fn-card.is-unfollowed::after{animation:none !important;}" +
      "#chip-follow{position:relative;overflow:hidden;transform:translateZ(0);pointer-events:auto;display:inline-flex;align-items:center;height:22px;padding:0 9px;border:1px solid rgba(255,255,255,0.48);border-radius:11px;background:rgba(255,255,255,0.12);color:rgba(255,255,255,0.95);font:600 10.5px/1 PingFang SC,sans-serif;letter-spacing:0.3px;white-space:nowrap;transition:border-color .2s ease,background .2s ease;touch-action:manipulation;}" +
      "#chip-follow::before{content:'';position:absolute;inset:-1px;border-radius:11px;border:1px solid rgba(255,255,255,0.88);box-shadow:0 0 8px rgba(255,255,255,0.28);pointer-events:none;will-change:opacity;animation:chipBreath 2.2s ease-in-out infinite;}" +
      "#chip-follow::after{content:'';position:absolute;top:0;bottom:0;left:0;width:44%;background:linear-gradient(112deg,rgba(255,255,255,0) 18%,rgba(255,245,245,0.62) 50%,rgba(255,255,255,0) 82%);pointer-events:none;will-change:transform,opacity;animation:chipSheen 2.4s ease-in-out infinite;}" +
      "#chip-follow.is-calmed::before,#chip-follow.is-followed::before,#chip-follow.is-calmed::after,#chip-follow.is-followed::after{animation:none;opacity:0;}" +
      "#chip-follow:active{background:rgba(255,255,255,0.24);}" +
      "#chip-follow .chip-fdot{width:6px;height:6px;border-radius:50%;background:#f43f5e;margin-right:5px;flex-shrink:0;will-change:transform,opacity;animation:chipDotPulse 1.5s ease-in-out infinite;}" +
      "#chip-follow.is-calmed{border-color:rgba(255,255,255,0.20);background:rgba(255,255,255,0.08);}" +
      "#chip-follow.is-calmed .chip-fdot{animation:none;transform:none;opacity:0.78;}" +
      "#chip-follow.is-followed{border-color:rgba(34,197,94,0.72);background:rgba(34,197,94,0.14);}" +
      "#chip-follow.is-followed .chip-fdot{background:#22c55e;animation:none;transform:none;opacity:0.95;}" +
      "#chip-follow.is-hiding{opacity:0;transform:scale(0.92);pointer-events:none;transition:opacity .32s ease,transform .32s ease;}" +
      "#chip-follow.is-hidden{display:none !important;}" +
      "#set-sheet .panel{border-radius:20px;padding:14px 16px 14px;}" +
      "#set-sheet .panel-h{display:flex;align-items:center;min-height:32px;padding-right:40px;margin-bottom:14px;}" +
      "#set-sheet .panel-h .panel-x{right:0 !important;top:50% !important;width:32px !important;height:32px !important;transform:translateY(-50%) !important;}" +
      "#hh-set-tabs{display:flex;padding:3px;border-radius:12px;background:var(--modal-surface,rgba(255,255,255,0.06));border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.12));margin-bottom:12px;}" +
      "#hh-set-tabs button{flex:1;height:32px;border:0;border-radius:9px;background:transparent;color:var(--modal-sub,rgba(255,255,255,0.72));font:600 13px/1 PingFang SC,sans-serif;cursor:pointer;touch-action:manipulation;transition:background .18s cubic-bezier(0.22,1,0.36,1),color .18s ease;}" +
      "#hh-set-tabs button.is-on{background:var(--modal-accent,#e8473b);color:var(--modal-accenttext,#fff);}" +
      ".hh-set-actions{display:flex;margin-bottom:10px;}" +
      ".hh-set-actions .hh-act-btn{flex:1;min-width:0;height:52px;margin:0 8px 0 0;padding:0 6px;display:flex;flex-direction:column;align-items:center;justify-content:center;border-radius:12px;border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.12));background:var(--modal-surface,rgba(255,255,255,0.06));color:var(--modal-text,#f2f2f4);font:600 12px/1 PingFang SC,sans-serif;cursor:pointer;touch-action:manipulation;transition:transform .12s ease,background .16s ease;}" +
      ".hh-set-actions .hh-act-btn.is-last{margin-right:0;}" +
      ".hh-set-actions .hh-act-btn svg{display:block;width:16px;height:16px;margin-bottom:5px;flex-shrink:0;opacity:0.92;}" +
      ".hh-set-actions .hh-act-btn:active{transform:scale(0.96);}" +
      ".hh-sec-lbl{margin:2px 2px 6px;font:600 11.5px/1.2 PingFang SC,sans-serif;color:var(--modal-muted,#9aa3b2);}" +
      ".hh-set-group{border-radius:14px;background:var(--modal-surface,rgba(255,255,255,0.06));border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.12));overflow:hidden;margin-bottom:10px;}" +
      ".hh-set-row{display:flex;align-items:center;justify-content:space-between;min-height:46px;padding:8px 12px;border-bottom:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.10));box-sizing:border-box;}" +
      ".hh-set-row.is-last,.hh-set-group>.hh-set-row:last-child{border-bottom:0;}" +
      ".hh-set-row.is-stack{display:block;padding:10px 12px;}" +
      ".hh-row-lbl{font:600 13.5px/1.2 PingFang SC,sans-serif;color:var(--modal-text,#f2f2f4);white-space:nowrap;}" +
      "#set-sheet .hh-set-row .row{margin-top:0;width:100%;}" +
      "#set-sheet .hh-set-row .row span{font:600 13.5px/1.2 PingFang SC,sans-serif;color:var(--modal-text,#f2f2f4);}" +
      "#set-sheet .hh-set-row .row .switch{flex-shrink:0;width:44px;height:26px;border-radius:13px;border:1px solid rgba(255,255,255,0.22);background:rgba(0,0,0,0.38);}" +
      "body.is-light-shell #set-sheet .hh-set-row .row .switch:not(.is-on){background:rgba(20,26,42,0.18);border-color:rgba(20,26,42,0.22);}" +
      "#set-sheet .hh-set-row .row .switch i{top:2px;left:2px;width:20px;height:20px;box-shadow:0 1px 2px rgba(0,0,0,0.35);}" +
      "#set-sheet .hh-set-row .row .switch.is-on{background:var(--modal-accent,#e8473b);border-color:var(--modal-accent,#e8473b);}" +
      "#set-sheet .hh-set-row .row .switch.is-on i{left:20px;}" +
      "#set-sheet #pad-seg,#set-sheet #rec-seg{display:flex;width:158px;flex-shrink:0;padding:2px;border-radius:10px;background:var(--modal-bg,rgba(0,0,0,0.25));border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.12));box-sizing:border-box;}" +
      "#set-sheet #pad-seg button,#set-sheet #rec-seg button{flex:1;height:28px;margin-right:2px;padding:0 6px;border:0;border-radius:8px;font:600 12px/1 PingFang SC,sans-serif;color:var(--modal-sub,rgba(255,255,255,0.72));background:transparent;white-space:nowrap;}" +
      "#set-sheet #pad-seg button:last-child,#set-sheet #rec-seg button:last-child{margin-right:0;}" +
      "#set-sheet #pad-seg button.is-on,#set-sheet #rec-seg button.is-on{background:var(--modal-accent,#e8473b);color:var(--modal-accenttext,#fff);}" +
      "#set-sheet #filter-seg{display:flex;margin-top:8px;padding:3px;border-radius:11px;background:var(--modal-bg,rgba(0,0,0,0.25));border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.12));}" +
      "#set-sheet #filter-seg button{flex:1;height:30px;margin-right:2px;padding:0 2px;border:0;border-radius:8px;font:600 12px/1 PingFang SC,sans-serif;color:var(--modal-sub,rgba(255,255,255,0.72));background:transparent;white-space:nowrap;}" +
      "#set-sheet #filter-seg button:last-child{margin-right:0;}" +
      "#set-sheet #filter-seg button.is-on{background:var(--modal-accent,#e8473b);color:var(--modal-accenttext,#fff);}" +
      ".hh-promo-bar{display:flex;align-items:center;justify-content:space-between;padding:9px 11px;margin-bottom:10px;border-radius:12px;background:var(--modal-surface,rgba(255,255,255,0.06));border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.12));}" +
      ".hh-promo-bar .hh-pb-info{flex:1;min-width:0;padding-right:10px;text-align:left;}" +
      ".hh-promo-bar .hh-pb-t{font:600 12.5px/1.25 PingFang SC,sans-serif;color:var(--modal-text,#f2f2f4);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}" +
      ".hh-promo-bar .hh-pb-d{margin-top:2px;font:11px/1.3 PingFang SC,sans-serif;color:var(--modal-sub,rgba(255,255,255,0.70));white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}" +
      ".hh-promo-bar .hh-pb-btn{position:relative;overflow:hidden;transform:translateZ(0);flex-shrink:0;height:30px;padding:0 12px;border:0;border-radius:9px;background:var(--modal-accent,#e8473b);color:var(--modal-accenttext,#fff);font:700 12px/1 PingFang SC,sans-serif;cursor:pointer;white-space:nowrap;touch-action:manipulation;}" +
      "@keyframes hhBtnSheen{0%{transform:translate3d(-120%,0,0);opacity:0;}16%{opacity:0.42;}52%{transform:translate3d(240%,0,0);opacity:0;}100%{transform:translate3d(240%,0,0);opacity:0;}}" +
      ".hh-promo-bar .hh-pb-btn.has-sheen::after{content:'';position:absolute;top:0;bottom:0;left:0;width:48%;background:linear-gradient(110deg,rgba(255,255,255,0) 15%,rgba(255,255,255,0.58) 50%,rgba(255,255,255,0) 85%);pointer-events:none;will-change:transform,opacity;animation:hhBtnSheen 3.2s ease-in-out infinite;}" +
      "#set-sheet[hidden] .hh-pb-btn.has-sheen::after{animation:none !important;}" +
      "@media (prefers-reduced-motion:reduce){.hh-pb-btn.has-sheen::after,.hh-sp-btn.has-sheen::after,.fn-card.is-unfollowed::after,#chip-follow::before,#chip-follow::after,#chip-follow .chip-fdot{animation:none !important;}}" +
      ".hh-support-pair{display:flex;align-items:center;margin-bottom:10px;}" +
      ".hh-support-pair .hh-sp-btn{position:relative;overflow:hidden;transform:translateZ(0);flex:1;min-width:0;height:38px;margin:0 8px 0 0;padding:0 10px;display:inline-flex;align-items:center;justify-content:center;border-radius:11px;border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.14));background:var(--modal-surface,rgba(255,255,255,0.06));color:var(--modal-text,#f2f2f4);font:600 12.5px/1 PingFang SC,sans-serif;white-space:nowrap;cursor:pointer;touch-action:manipulation;}" +
      ".hh-support-pair .hh-sp-btn:last-child{margin-right:0;}" +
      ".hh-support-pair .hh-sp-btn svg{width:14px;height:14px;margin-right:5px;flex-shrink:0;}" +
      ".hh-support-pair .hh-sp-btn.is-pri{border-color:var(--modal-accent,#e8473b);background:var(--modal-accent,#e8473b);color:var(--modal-accenttext,#fff);font-weight:700;}" +
      ".hh-support-pair .hh-sp-btn.has-sheen::after{content:'';position:absolute;top:0;bottom:0;left:0;width:48%;background:linear-gradient(110deg,rgba(255,255,255,0) 15%,rgba(255,255,255,0.58) 50%,rgba(255,255,255,0) 85%);pointer-events:none;will-change:transform,opacity;animation:hhBtnSheen 3.2s ease-in-out infinite;}" +
      "#set-sheet[hidden] .hh-sp-btn.has-sheen::after{animation:none !important;}" +
      ".hh-set-foot{margin-top:2px;}" +
      "#set-sheet .hh-set-foot [data-tool='reset']{width:100%;height:36px;margin-top:0;border-radius:10px;background:transparent;border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.14));color:var(--modal-sub,rgba(255,255,255,0.72));font:600 12.5px/1 PingFang SC,sans-serif;}" +
      "#set-sheet .hh-set-foot [data-tool='reset']:active{background:var(--modal-surface,rgba(255,255,255,0.08));}";
    document.head.appendChild(style);
  }

  function hideMenuGuideBubble() {
    if (menuGuideTimer) {
      clearTimeout(menuGuideTimer);
      menuGuideTimer = null;
    }
    var el = $("xhs-menu-guide");
    if (el) {
      el.classList.remove("is-show");
      setTimeout(function () {
        if (el && !el.classList.contains("is-show")) el.hidden = true;
      }, 240);
    }
  }

  function showMenuGuideBubble(titleText, stepText, manual, sticky) {
    if (!manual) {
      if (menuGuideAutoShown || isMenuGuideCoolingDown() || recorder) return;
      markMenuGuideAutoShown();
    }
    injectBrandGuideStyles();
    var el = $("xhs-menu-guide");
    if (!el) {
      el = document.createElement("div");
      el.id = "xhs-menu-guide";
      el.hidden = true;
      el.innerHTML =
        '<div class="mg-arrow"></div>' +
        '<div class="mg-box">' +
          '<div class="mg-line">' +
            '<span class="mg-txt"></span>' +
            '<button type="button" class="mg-close" aria-label="关闭">×</button>' +
          '</div>' +
          '<button type="button" class="mg-reward-btn">赞赏支持作者</button>' +
        '</div>';
      document.body.appendChild(el);
      var rwBtnInit = el.querySelector(".mg-reward-btn");
      if (rwBtnInit) {
        rwBtnInit.addEventListener("click", function (ev) {
          ev.stopPropagation();
          hideMenuGuideBubble();
          triggerRewardAuthor();
        });
      }
      el.addEventListener("click", function (ev) {
        ev.stopPropagation();
        hideMenuGuideBubble();
      });
    }
    var txtEl = el.querySelector(".mg-txt");
    var rwEl = el.querySelector(".mg-reward-btn");
    var authorName = (window.GGEMU_SERIES && window.GGEMU_SERIES.author && window.GGEMU_SERIES.author.name) || "Alex 游戏百宝箱";
    if (txtEl) {
      if (sticky) {
        txtEl.innerHTML = '↑ 点这里，在 ' + authorName + ' 旁点<b>「关注」</b>';
      } else {
        txtEl.innerHTML = '点右上角「···」，在 ' + authorName + ' 旁点<b>「关注」</b>';
      }
    }
    if (rwEl) {
      if (sticky) {
        rwEl.classList.remove("is-show");
      } else if (rewardAvailableCache) {
        rwEl.classList.add("is-show");
      } else if (window.xhsBridge && typeof xhsBridge.canReward === "function") {
        rwEl.classList.remove("is-show");
        xhsBridge.canReward().then(function (st) {
          var ok = !!(st && st.available);
          if (ok) rewardAvailableCache = true;
          if (rwEl && !$("xhs-series-sheet")) rwEl.classList.toggle("is-show", ok);
        }).catch(function () {});
      } else {
        rwEl.classList.remove("is-show");
      }
    }
    el.style.top = "";
    var arrowEl = el.querySelector(".mg-arrow");
    if (arrowEl) arrowEl.style.right = "";
    if (window.xhsBridge && typeof xhsBridge.getCapsuleRect === "function") {
      xhsBridge.getCapsuleRect().then(function (capsule) {
        if (!capsule || !(capsule.bottom > 0) || !(capsule.width > 0)) return;
        var curEl = $("xhs-menu-guide");
        if (!curEl) return;
        curEl.style.top = (Math.round(capsule.bottom) + 8) + "px";
        var curArrow = curEl.querySelector(".mg-arrow");
        if (curArrow && capsule.left >= 0) {
          var vw = document.documentElement.clientWidth || window.innerWidth || 390;
          var dotCenterX = capsule.left + capsule.width * 0.27;
          var arrowRight = Math.max(16, Math.min(180, Math.round(vw - dotCenterX - 12 - 6)));
          curArrow.style.right = arrowRight + "px";
        }
      }).catch(function () {});
    }
    el.hidden = false;
    el.classList.remove("is-pulse");
    setTimeout(function () {
      if (el) el.classList.add("is-show");
    }, 24);
    if (menuGuideTimer) clearTimeout(menuGuideTimer);
    if (!sticky) {
      menuGuideTimer = setTimeout(hideMenuGuideBubble, manual ? 6500 : 5500);
    }
  }

  function pulseMenuGuideBubble() {
    showMenuGuideBubble("", "", true, true);
    var el = $("xhs-menu-guide");
    if (!el) return;
    el.classList.remove("is-pulse");
    void el.offsetWidth;
    el.classList.add("is-pulse");
  }

  function getSeriesPayload() {
    var data = window.GGEMU_SERIES;
    if (!data || typeof data !== "object") return null;
    return data;
  }

  function getSeriesChipText() {
    var data = getSeriesPayload();
    if (data && data.series && Array.isArray(data.series.items) && data.series.items.length >= 2) {
      var list = data.series.items;
      var idx = -1;
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === data.currentId) { idx = i; break; }
      }
      var label = data.series.chipLabel || data.series.title || "系列全集";
      if (idx >= 0) return label + " " + (idx + 1) + "/" + list.length + " ›";
      return label + " ›";
    }
    return "百宝箱 200+ ›";
  }

  function buildDefaultAuthorAvatarSvg() {
    return '<svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">' +
      '<rect x="3" y="8" width="26" height="16" rx="6" fill="#ff2442"/>' +
      '<rect x="6" y="11" width="20" height="10" rx="3" fill="#ffffff"/>' +
      '<rect x="9" y="14.5" width="5" height="2.2" rx="1" fill="#1a1c22"/>' +
      '<rect x="10.4" y="13.1" width="2.2" height="5" rx="1" fill="#1a1c22"/>' +
      '<circle cx="20.5" cy="16.8" r="1.6" fill="#ff2442"/>' +
      '<circle cx="23.5" cy="14.8" r="1.6" fill="#ff2442"/>' +
      '</svg>';
  }

  function escapeHtmlText(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function closeSeriesHubSheet() {
    var sheet = $("xhs-series-sheet");
    if (sheet) {
      sheet.classList.remove("is-open");
      setTimeout(function () {
        if (sheet && !sheet.classList.contains("is-open")) sheet.hidden = true;
      }, 220);
    }
    hideMenuGuideBubble();
    hideCloseReturnGuideBubble();
  }

  var closeGuideTimer = null;
  function hideCloseReturnGuideBubble() {
    if (closeGuideTimer) {
      clearTimeout(closeGuideTimer);
      closeGuideTimer = null;
    }
    var el = $("xhs-close-guide");
    if (el) {
      el.classList.remove("is-show");
      setTimeout(function () {
        if (el && !el.classList.contains("is-show")) el.hidden = true;
      }, 240);
    }
  }

  function showCloseReturnGuideBubble(targetName) {
    injectBrandGuideStyles();
    var el = $("xhs-close-guide");
    if (!el) {
      el = document.createElement("div");
      el.id = "xhs-close-guide";
      el.hidden = true;
      el.innerHTML =
        '<div class="cg-arrow"></div>' +
        '<div class="cg-box">' +
          '<div class="cg-line">' +
            '<span class="cg-txt"></span>' +
            '<button type="button" class="cg-close" aria-label="关闭">×</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(el);
      el.addEventListener("click", function (ev) {
        ev.stopPropagation();
        hideCloseReturnGuideBubble();
      });
    }
    var txtEl = el.querySelector(".cg-txt");
    if (txtEl) {
      txtEl.innerHTML = '↑ 点这里<b>「×」</b>立即返回「' + escapeHtmlText(targetName || "像素童年百宝箱") + '」';
    }
    el.style.top = "";
    var arrowEl = el.querySelector(".cg-arrow");
    if (arrowEl) arrowEl.style.right = "";
    if (window.xhsBridge && typeof xhsBridge.getCapsuleRect === "function") {
      xhsBridge.getCapsuleRect().then(function (capsule) {
        if (!capsule || !(capsule.bottom > 0) || !(capsule.width > 0)) return;
        var curEl = $("xhs-close-guide");
        if (!curEl) return;
        curEl.style.top = (Math.round(capsule.bottom) + 8) + "px";
        var curArrow = curEl.querySelector(".cg-arrow");
        if (curArrow && capsule.left >= 0) {
          var vw = document.documentElement.clientWidth || window.innerWidth || 390;
          var closeCenterX = capsule.left + capsule.width * 0.75;
          var arrowRight = Math.max(10, Math.min(120, Math.round(vw - closeCenterX - 12 - 6)));
          curArrow.style.right = arrowRight + "px";
        }
      }).catch(function () {});
    }
    el.hidden = false;
    setTimeout(function () {
      if (el) el.classList.add("is-show");
    }, 24);
    if (closeGuideTimer) clearTimeout(closeGuideTimer);
    closeGuideTimer = setTimeout(hideCloseReturnGuideBubble, 6000);
  }

  var hallRefState = { directFromHall: false, hallInStack: false, rootHallAppId: "" };
  function applyHallCardText() {
    var sheet = $("xhs-series-sheet");
    if (!sheet) return;
    var hallCard = sheet.querySelector(".xs-hall-card");
    if (!hallCard) return;
    var data = getSeriesPayload();
    var hall = (data && data.hall) || { name: "像素童年百宝箱", desc: "3D 翻卡带大厅 · 搜玩全部 250 款童年经典" };
    var tEl = hallCard.querySelector(".xs-hall-title");
    var dEl = hallCard.querySelector(".xs-hall-desc");
    var cEl = hallCard.querySelector(".xs-hall-cta");
    if (hallRefState.directFromHall) {
      if (tEl) tEl.textContent = "返回" + (hall.name || "像素童年百宝箱");
      if (dEl) dEl.textContent = "你正从百宝箱进入 · 点此或右上角「×」秒回大厅";
      if (cEl) cEl.textContent = "返回大厅 ›";
    } else {
      if (tEl) tEl.textContent = "进入" + (hall.name || "像素童年百宝箱");
      if (dEl) dEl.textContent = hall.desc || "250 款童年经典可搜直玩";
      if (cEl) cEl.textContent = "250款直玩 ›";
    }
  }

  function refreshHallRefState() {
    var bridge = window.xhsBridge;
    if (!bridge) return;
    var data = getSeriesPayload();
    var hall = (data && data.hall) || {};
    var hallAppId = hall.appId || "6b216bfd53ca3e001541ed14";
    var hallId = hall.id || "pixel-treasure-hall";
    var updateFromRef = function (ref) {
      var prevDirect = hallRefState.directFromHall;
      var prevStack = hallRefState.hallInStack;
      var extra = (ref && ref.extraData && typeof ref.extraData === "object") ? ref.extraData : {};
      var direct = !!(ref && (ref.appId === hallAppId || extra.from === hallId));
      var inStack = direct || !!(extra.hallInStack === 1 || extra.hallInStack === true || extra.rootHallAppId === hallAppId);
      hallRefState.directFromHall = direct;
      hallRefState.hallInStack = inStack;
      hallRefState.rootHallAppId = inStack ? hallAppId : "";
      if (prevDirect !== direct || prevStack !== inStack) {
        applyHallCardText();
      }
    };
    if (typeof bridge.getReferrerInfoSync === "function") {
      try { updateFromRef(bridge.getReferrerInfoSync()); } catch (_) {}
    }
    if (typeof bridge.getReferrerInfo === "function") {
      bridge.getReferrerInfo().then(updateFromRef).catch(function () {});
    }
  }

  var seriesTipTimer = null;
  function showSeriesInlineTip(msg, isGuide) {
    var sheet = $("xhs-series-sheet");
    if (!sheet) return;
    var tip = sheet.querySelector(".xs-jump-tip");
    if (!tip) return;
    tip.textContent = msg;
    tip.classList.toggle("is-guide", !!isGuide);
    tip.hidden = false;
    if (seriesTipTimer) clearTimeout(seriesTipTimer);
    seriesTipTimer = setTimeout(function () {
      if (tip) tip.hidden = true;
    }, isGuide ? 6000 : 3800);
  }

  function jumpToMiniToolItem(item, rowEl) {
    if (!item || !item.appId) {
      var prepMsg = "该作品正在准备中";
      showSeriesInlineTip(prepMsg, false);
      toast(prepMsg);
      return;
    }
    var data = getSeriesPayload();
    if (data && item.id === data.currentId) return;
    if (rowEl) rowEl.classList.add("is-loading");
    releaseAll();
    var bridge = window.xhsBridge;
    if (!bridge || (typeof bridge.navigateOrReturnToMiniTool !== "function" && typeof bridge.navigateToMiniTool !== "function")) {
      if (rowEl) rowEl.classList.remove("is-loading");
      var naMsg = "当前环境暂不支持直达，点右上角「···」进主页玩《" + item.name + "》";
      showSeriesInlineTip(naMsg, false);
      toast(naMsg);
      return;
    }
    var extraData = {
      from: (data && data.currentId) || "",
      series: (data && data.series && data.series.id) || "",
      targetId: item.id || ""
    };
    if (hallRefState.directFromHall || hallRefState.hallInStack) {
      extraData.hallInStack = 1;
      extraData.rootHallAppId = (data && data.hall && data.hall.appId) || "6b216bfd53ca3e001541ed14";
    }
    var navPromise = typeof bridge.navigateOrReturnToMiniTool === "function"
      ? bridge.navigateOrReturnToMiniTool({
          appId: item.appId,
          targetId: item.id || "",
          extraData: extraData
        })
      : bridge.navigateToMiniTool({
          appId: item.appId,
          extraData: extraData
        });
    navPromise.then(function (res) {
      if (rowEl) rowEl.classList.remove("is-loading");
      if (res && res.ok) {
        closeSeriesHubSheet();
        return;
      }
      if (res && res.isReturnToReferrer) {
        var backMsg = "你正从《" + item.name + "》进入，点右上角「×」即可秒回大厅";
        showSeriesInlineTip(backMsg, true);
        showCloseReturnGuideBubble(item.name);
        return;
      }
      if (item.id === "pixel-treasure-hall" && res && res.inStack) {
        var stackMsg = "《" + item.name + "》已在上一层，点右上角「×」即可返回";
        showSeriesInlineTip(stackMsg, true);
        showCloseReturnGuideBubble(item.name);
        return;
      }
      var errMsg = String((res && res.errMsg) || "");
      var errCode = res && res.errCode;
      if (errMsg.indexOf("already in flight") !== -1) {
        var busyMsg = "正在打开中，请稍候再试";
        showSeriesInlineTip(busyMsg, false);
        toast(busyMsg);
        return;
      }
      if (res && res.retryable) {
        var netMsg = "网络开小差，请再点一次重试";
        showSeriesInlineTip(netMsg, false);
        toast(netMsg);
        return;
      }
      if (errCode === 10003) {
        var unpubMsg = "《" + item.name + "》暂未开放直达（可能正在审核），可进主页查看";
        showSeriesInlineTip(unpubMsg, false);
        toast(unpubMsg);
        return;
      }
      if (res && (res.reason === "unavailable" || errCode === 10002)) {
        var oldMsg = "当前版本暂不支持直达，点右上角「···」进主页玩《" + item.name + "》";
        showSeriesInlineTip(oldMsg, false);
        toast(oldMsg);
        return;
      }
      var failMsg = "跳转未成功（" + (errCode ? "代码 " + errCode : "请稍后再试") + "），" +
        (item.id === "pixel-treasure-hall"
          ? "若从百宝箱进入，点右上角「×」可直接返回"
          : "可点右上角「···」进主页玩《" + item.name + "》");
      showSeriesInlineTip(failMsg, false);
      toast(failMsg);
    }).catch(function () {
      if (rowEl) rowEl.classList.remove("is-loading");
      var exMsg = item.id === "pixel-treasure-hall"
        ? "跳转异常，若从百宝箱进入，点右上角「×」可直接返回"
        : "跳转异常，请点右上角「···」进主页玩《" + item.name + "》";
      showSeriesInlineTip(exMsg, false);
      toast(exMsg);
    });
  }

  function renderSeriesRowHtml(item, isCur) {
    var thumbHtml = item.icon
      ? '<img src="' + item.icon + '" alt="' + escapeHtmlText(item.name) + '">'
      : escapeHtmlText(item.platform || "经典");
    var tagText = [item.ep, item.platform].filter(Boolean).join(" · ");
    var tagHtml = tagText ? '<span class="xs-it-tag">' + escapeHtmlText(tagText) + '</span>' : '';
    var actHtml = isCur ? '<span class="xs-it-act">当前作品</span>' : '<span class="xs-it-act">直接玩 ›</span>';
    return '<button type="button" class="xs-item' + (isCur ? ' is-cur' : '') + '" data-jump-id="' + escapeHtmlText(item.id) + '">' +
      '<div class="xs-thumb">' + thumbHtml + '</div>' +
      '<div class="xs-info">' +
        '<div class="xs-it-head"><span class="xs-it-name">' + escapeHtmlText(item.name) + '</span>' + tagHtml + '</div>' +
        '<div class="xs-it-desc">' + escapeHtmlText(item.desc || "经典掌机 · 点开即玩") + '</div>' +
      '</div>' +
      actHtml +
    '</button>';
  }

  function openSeriesHubSheet() {
    injectBrandGuideStyles();
    refreshHallRefState();
    releaseAll();
    var setSheet = $("set-sheet");
    if (setSheet) setSheet.hidden = true;
    var saveSheet = $("save-sheet");
    if (saveSheet) saveSheet.hidden = true;
    var quickSheet = $("quick");
    if (quickSheet) quickSheet.hidden = true;

    var data = getSeriesPayload();
    var author = (data && data.author) || {
      name: "Alex 游戏百宝箱",
      badge: "作者",
      handle: "",
      bio: "200+ 童年经典掌机 · 点开即玩",
      avatar: ""
    };
    var series = data && data.series;
    var hall = (data && data.hall && data.hall.appId && data.hall.id && data.hall.id !== ((data && data.currentId) || "")) ? data.hall : null;
    var more = (data && Array.isArray(data.more)) ? data.more : [];
    var curId = (data && data.currentId) || "";

    var itemMap = {};
    var nextItem = null;
    if (hall) {
      itemMap[hall.id] = hall;
    }
    if (series && Array.isArray(series.items)) {
      var curIdx = -1;
      for (var i = 0; i < series.items.length; i++) {
        itemMap[series.items[i].id] = series.items[i];
        if (series.items[i].id === curId) curIdx = i;
      }
      if (curIdx >= 0 && curIdx + 1 < series.items.length) {
        nextItem = series.items[curIdx + 1];
      } else if (curIdx === series.items.length - 1 && series.items.length >= 2) {
        nextItem = series.items[0];
      }
    }
    for (var j = 0; j < more.length; j++) {
      itemMap[more[j].id] = more[j];
    }

    var sheet = $("xhs-series-sheet");
    if (!sheet) {
      sheet = document.createElement("div");
      sheet.id = "xhs-series-sheet";
      sheet.hidden = true;
      document.body.appendChild(sheet);
    }

    var avatarHtml = author.avatar
      ? '<img src="' + author.avatar + '" alt="' + escapeHtmlText(author.name) + '">'
      : buildDefaultAuthorAvatarSvg();
    var handleHtml = author.handle ? '<div class="xs-handle">小红书号 ' + escapeHtmlText(author.handle) + '</div>' : '';

    var bodyParts = [];
    if (nextItem) {
      var nextKicker = (series && series.items && series.items[series.items.length - 1].id === curId)
        ? "从头重温本系列"
        : "下一部继续玩";
      bodyParts.push(
        '<button type="button" class="xs-next-card" data-jump-id="' + escapeHtmlText(nextItem.id) + '">' +
          '<div>' +
            '<div class="xs-next-kicker">' + nextKicker + '</div>' +
            '<div class="xs-next-title">' + escapeHtmlText(nextItem.name) + (nextItem.ep ? '（' + escapeHtmlText(nextItem.ep) + '）' : '') + '</div>' +
          '</div>' +
          '<span class="xs-next-cta">直达下一部 ›</span>' +
        '</button>'
      );
    }

    if (series && Array.isArray(series.items) && series.items.length) {
      bodyParts.push(
        '<div class="xs-sec-h">' +
          '<span class="xs-sec-t">' + escapeHtmlText(series.title || "本系列合集") + '</span>' +
          '<span class="xs-sec-sub">共 ' + series.items.length + ' 部 · 点开即玩</span>' +
        '</div>' +
        '<div class="xs-list">' +
          series.items.map(function (it) { return renderSeriesRowHtml(it, it.id === curId); }).join("") +
        '</div>'
      );
    }

    if (hall || more.length) {
      var hallCardHtml = "";
      if (hall) {
        var hallThumb = hall.icon
          ? '<img src="' + hall.icon + '" alt="' + escapeHtmlText(hall.name || "像素童年百宝箱") + '">'
          : '百宝箱';
        hallCardHtml =
          '<button type="button" class="xs-hall-card" data-jump-id="' + escapeHtmlText(hall.id) + '">' +
            '<div class="xs-hall-thumb">' + hallThumb + '</div>' +
            '<div class="xs-hall-info">' +
              '<div class="xs-hall-title">' + (hallRefState.directFromHall ? '返回' : '进入') + escapeHtmlText(hall.name || "像素童年百宝箱") + '</div>' +
              '<div class="xs-hall-desc">' + escapeHtmlText(hallRefState.directFromHall ? "你正从百宝箱进入 · 点此或右上角「×」秒回大厅" : (hall.desc || "250 款童年经典可搜直玩")) + '</div>' +
            '</div>' +
            '<span class="xs-hall-cta">' + (hallRefState.directFromHall ? "返回大厅 ›" : "250款直玩 ›") + '</span>' +
          '</button>';
      }
      bodyParts.push(
        '<div class="xs-sec-h">' +
          '<span class="xs-sec-t">更多尽在主页</span>' +
          '<span class="xs-sec-sub">250 款童年经典</span>' +
        '</div>' +
        hallCardHtml +
        (more.length
          ? '<div class="xs-list">' +
              more.map(function (it) { return renderSeriesRowHtml(it, it.id === curId); }).join("") +
            '</div>'
          : '')
      );
    }

    if (!bodyParts.length) {
      bodyParts.push(
        '<div class="xs-sec-h"><span class="xs-sec-t">更多经典尽在主页</span></div>' +
        '<div style="padding:12px 0 18px;font:13px/1.6 PingFang SC,sans-serif;color:#555b68;">点右上角「···」，在 ' + escapeHtmlText(author.name) + ' 旁点「关注」即可进主页畅玩 200+ 款经典掌机。</div>'
      );
    }

    sheet.innerHTML =
      '<div class="xs-card">' +
        '<div class="xs-top-bar"><span class="xs-grab"></span><button type="button" class="xs-x" data-xs-close="1" aria-label="关闭">×</button></div>' +
        '<div class="xs-author">' +
          '<div class="xs-avatar">' + avatarHtml + '</div>' +
          '<div class="xs-meta">' +
            '<div class="xs-name-row"><span class="xs-name">' + escapeHtmlText(author.name) + '</span><span class="xs-badge">' + escapeHtmlText(author.badge || "作者") + '</span></div>' +
            handleHtml +
            '<div class="xs-bio">' + escapeHtmlText(author.bio || "200+ 童年经典掌机 · 点开即玩") + '</div>' +
          '</div>' +
          '<button type="button" class="xs-follow-btn" data-xs-follow="1">+ 去关注</button>' +
        '</div>' +
        '<div class="xs-jump-tip" hidden></div>' +
        '<div class="xs-body">' + bodyParts.join("") + '</div>' +
        '<div class="xs-foot" data-xs-follow="1">点右上角「···」，在 ' + escapeHtmlText(author.name) + ' 旁点「+关注」。</div>' +
      '</div>';

    sheet.onclick = function (ev) {
      if (ev.target === sheet || ev.target.closest("[data-xs-close]")) {
        closeSeriesHubSheet();
        return;
      }
      if (ev.target.closest("[data-xs-follow]")) {
        pulseMenuGuideBubble();
        toast("点右上角「···」，在作者旁点「关注」");
        return;
      }
      var jumpBtn = ev.target.closest("[data-jump-id]");
      if (jumpBtn) {
        var jid = jumpBtn.getAttribute("data-jump-id");
        if (jid && itemMap[jid] && jid !== curId) {
          jumpToMiniToolItem(itemMap[jid], jumpBtn);
        }
      }
    };

    sheet.hidden = false;
    setTimeout(function () {
      if (sheet) sheet.classList.add("is-open");
    }, 18);
  }

  var bezelPulseTimer = null;

  function isAuthorFollowed() {
    try { return localStorage.getItem("ggemu_author_followed") === "1"; } catch (_) { return false; }
  }

  function syncFollowStateUI(justFollowed) {
    var followed = isAuthorFollowed();
    var chip = $("chip-follow");
    var chipLabel = getSeriesChipText();
    if (chip) {
      var txt = chip.querySelector(".chip-ftxt");
      if (followed) {
        chip.classList.remove("is-hiding", "is-hidden");
        chip.classList.add("is-followed", "is-calmed");
        if (txt) txt.textContent = chipLabel;
      } else {
        chip.classList.remove("is-followed", "is-hiding", "is-hidden");
        if (txt) txt.textContent = chipLabel;
      }
    }
    var btnFollow = $("btn-follow-author");
    if (btnFollow) {
      btnFollow.textContent = "查看系列与作者主页";
      btnFollow.classList.toggle("is-followed", followed);
    }
    var cardBtns = document.querySelectorAll("[data-brand-guide]");
    for (var i = 0; i < cardBtns.length; i++) {
      cardBtns[i].textContent = getSeriesPayload() && getSeriesPayload().series ? "系列全集" : "进百宝箱";
    }
    var fnCards = document.querySelectorAll(".fn-card");
    for (var j = 0; j < fnCards.length; j++) {
      fnCards[j].classList.toggle("is-unfollowed", !followed);
    }
  }

  function calmBezelFollowChip() {
    if (bezelPulseTimer) {
      clearTimeout(bezelPulseTimer);
      bezelPulseTimer = null;
    }
    var chip = $("chip-follow");
    if (chip) chip.classList.add("is-calmed");
  }

  function pulseBezelFollowChip(durationMs) {
    if (isAuthorFollowed()) return;
    var chip = $("chip-follow");
    if (!chip) return;
    chip.classList.remove("is-calmed");
    if (bezelPulseTimer) clearTimeout(bezelPulseTimer);
    bezelPulseTimer = setTimeout(function () {
      bezelPulseTimer = null;
      if (chip) chip.classList.add("is-calmed");
    }, durationMs || 3000);
  }

  function triggerFollowOrGuide(titleText, stepText, onSuccessCb, onFallbackCb) {
    openSeriesHubSheet();
    if (typeof onFallbackCb === "function") onFallbackCb();
  }

  function requireFollowForFeature(titleText, stepText, proceedFn) {
    if (!isAuthorFollowed()) {
      pulseBezelFollowChip(3000);
      showMenuGuideBubble(
        titleText || "Alex 游戏百宝箱",
        stepText || "点右上角「···」，在作者旁点「关注」",
        false
      );
    }
    if (typeof proceedFn === "function") proceedFn();
  }

  function mountBezelFollowChip() {
    var band = $("band");
    if (!band) return;
    var chip = $("chip-follow");
    if (!chip) {
      chip = document.createElement("button");
      chip.id = "chip-follow";
      chip.type = "button";
      chip.setAttribute("data-tool", "follow-author");
      chip.innerHTML = '<span class="chip-fdot"></span><span class="chip-ftxt">' + escapeHtmlText(getSeriesChipText()) + '</span>';
      var colorBtn = $("chip-color");
      if (colorBtn && colorBtn.parentNode === band) {
        band.insertBefore(chip, colorBtn);
      } else {
        band.appendChild(chip);
      }
    }
    if (!chip.dataset.boundFollow) {
      chip.dataset.boundFollow = "1";
      syncFollowStateUI();
      if (!isAuthorFollowed()) pulseBezelFollowChip(4000);
      chip.addEventListener("click", function (ev) {
        ev.stopPropagation();
        calmBezelFollowChip();
        openSeriesHubSheet();
      });
      document.addEventListener("pointerdown", function (ev) {
        if (chip && !chip.contains(ev.target)) {
          calmBezelFollowChip();
        }
      }, { passive: true });
    }
    window.HandheldFollow = {
      trigger: openSeriesHubSheet,
      openHub: openSeriesHubSheet,
      closeHub: closeSeriesHubSheet,
      pulse: pulseBezelFollowChip,
      calm: calmBezelFollowChip,
      sync: syncFollowStateUI
    };
  }

  function createPanelBrandCard(id, titleText, descText) {
    var card = document.createElement("div");
    card.id = id;
    card.className = "fn-card" + (isAuthorFollowed() ? "" : " is-unfollowed");
    var followed = isAuthorFollowed();
    card.innerHTML =
      '<div class="fn-card-info">' +
        '<div class="fn-card-title">' + titleText + '</div>' +
        '<div class="fn-card-desc">' + descText + '</div>' +
      '</div>' +
      '<button type="button" class="fn-card-btn" data-brand-guide="1">' + (followed ? '进主页' : '关注百宝箱') + '</button>';
    var btn = card.querySelector("[data-brand-guide]");
    if (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        triggerFollowOrGuide();
      });
    }
    return card;
  }

  function mountBrandGuideCards() {
    injectBrandGuideStyles();
    mountBezelFollowChip();
    var savePanel = document.querySelector("#save-sheet .panel");
    if (savePanel && !$("fn-card-save")) {
      savePanel.appendChild(createPanelBrandCard(
        "fn-card-save",
        "Alex 游戏百宝箱",
        "关注作者免费解锁存档与 200+ 款经典"
      ));
    }
    var setPanel = document.querySelector("#set-sheet .panel");
    if (setPanel) {
      var oldSetCard = $("fn-card-set");
      if (oldSetCard && oldSetCard.parentNode) oldSetCard.parentNode.removeChild(oldSetCard);
      upgradeSettingsLayout();
      renderSettingsPromoBar();
    }
    var quickPanel = document.querySelector("#quick .quick-panel");
    if (quickPanel && !$("fn-card-quick")) {
      quickPanel.appendChild(createPanelBrandCard(
        "fn-card-quick",
        "Alex 游戏百宝箱",
        "主页 200+ 款经典掌机，随时回来玩"
      ));
    }
    syncModalSafeInset();
    refreshHallRefState();
    mountRewardSupport();
  }

  function syncModalSafeInset() {
    if (!window.xhsBridge || typeof xhsBridge.getCapsuleRect !== "function") return;
    xhsBridge.getCapsuleRect().then(function (capsule) {
      if (!capsule || !(capsule.bottom > 0)) return;
      var topPx = Math.max(92, Math.round(capsule.bottom + 14));
      document.documentElement.style.setProperty("--xhs-modal-top", topPx + "px");
    }).catch(function () {});
  }

  var rewardInFlight = false;
  var closeRetentionArmed = false;
  var rewardAvailableCache = false;
  var keepScreenOnDone = false;

  function ensureKeepScreenOn() {
    if (keepScreenOnDone) return;
    if (!window.xhsBridge || typeof xhsBridge.setKeepScreenOn !== "function") return;
    keepScreenOnDone = true;
    try { xhsBridge.setKeepScreenOn(true); } catch (_) {}
  }

  function armCloseRetention() {
    if (closeRetentionArmed || !rewardAvailableCache) return;
    if (!window.xhsBridge || typeof xhsBridge.setCloseRetentionEnabled !== "function") return;
    closeRetentionArmed = true;
    try {
      xhsBridge.setCloseRetentionEnabled(true).then(function (res) {
        if (!res || !res.ok) closeRetentionArmed = false;
      }).catch(function () {
        closeRetentionArmed = false;
      });
    } catch (_) {
      closeRetentionArmed = false;
    }
  }

  function triggerRewardAuthor() {
    if (rewardInFlight) return;
    if (!window.xhsBridge || typeof xhsBridge.rewardAuthor !== "function") {
      toast("请在小红书新版客户端内打开");
      return;
    }
    rewardInFlight = true;
    releaseAll();
    try {
      xhsBridge.rewardAuthor({ timeoutMs: 15000 }).then(function (res) {
        rewardInFlight = false;
        scheduleAudioRevive(true);
        if (res && res.ok) {
          armCloseRetention();
          emitHook("rewardSuccess", { romId: romId(), playSec: getPlaySec() });
          toast("感谢您的支持，祝您玩得开心");
        } else if (res && res.reason === "unavailable") {
          toast("赞赏功能准备中，感谢心意");
        } else {
          toast("赞赏窗口已关闭");
        }
      }).catch(function () {
        rewardInFlight = false;
        scheduleAudioRevive(true);
        toast("赞赏功能准备中，感谢心意");
      });
    } catch (_) {
      rewardInFlight = false;
      scheduleAudioRevive(true);
    }
  }

  function createRewardSupportCard(cardId, descText) {
    var rCard = document.createElement("div");
    rCard.id = cardId;
    rCard.className = "fn-card";
    rCard.innerHTML =
      '<div class="fn-card-info">' +
        '<div class="fn-card-title">支持创作者</div>' +
        '<div class="fn-card-desc">' + descText + '</div>' +
      '</div>' +
      '<button type="button" class="fn-card-btn" data-reward-author="1">赞赏支持</button>';
    var btn = rCard.querySelector("[data-reward-author]");
    if (btn) {
      btn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        triggerRewardAuthor();
      });
    }
    return rCard;
  }

  function mountRewardSupport() {
    window.HandheldReward = {
      trigger: triggerRewardAuthor,
      armRetention: armCloseRetention,
      isAvailable: function () { return rewardAvailableCache; }
    };
    window.HandheldHooks = {
      version: "1.1.0",
      on: onHook,
      off: offHook,
      emit: emitHook,
      getRomId: romId,
      getConfig: function () { return window.GGEMU_CONFIG || {}; },
      getCore: function () { return core; },
      releaseAll: function () { try { releaseAll(); } catch (_) {} },
      captureThumb: function () {
        try {
          var src = core && typeof core.source === "function" ? core.source() : picture;
          if (!src || !src.width || !src.height) return "";
          var tc = document.createElement("canvas");
          tc.width = 120;
          tc.height = 90;
          var tg = tc.getContext("2d");
          tg.imageSmoothingEnabled = false;
          tg.drawImage(src, 0, 0, src.width, src.height, 0, 0, 120, 90);
          return tc.toDataURL("image/jpeg", 0.56);
        } catch (_) {
          return "";
        }
      },
      registerModalId: function (id) {
        if (id && MODAL_PAUSE_IDS.indexOf(id) === -1) MODAL_PAUSE_IDS.push(id);
      },
      slotKey: function (n) { return slotKey(n); },
      slotMetaKey: function () { return slotMetaKey(); },
      compressState: function (raw) { return compressState(raw); },
      decompressState: function (obj) { return decompressState(obj); },
      getPlaySec: getPlaySec,
      getLookId: getLookId,
      getLooks: function () { return LOOKS.slice(); },
      getLookNames: function () { return LOOK_NAME.slice(); },
      unlockBonusLook: unlockBonusLook,
      setLookById: setLookById,
      previewLook: previewLook,
      isRewardAvailable: function () { return rewardAvailableCache; },
      triggerReward: triggerRewardAuthor,
      showFollowGuide: function () {
        showMenuGuideBubble("Alex 游戏百宝箱", "点右上角「···」，在作者旁点「关注」", true);
      },
      getCanvas: function () {
        return (core && typeof core.source === "function" ? core.source() : null) || picture || null;
      },
      isModalOpen: function () { return isAnyModalOpen(); },
      toast: toast
    };
    emitHook("ready", { romId: romId() });
    if (!window.xhsBridge || typeof xhsBridge.canReward !== "function") return;
    xhsBridge.canReward().then(function (status) {
      if (!status || !status.available) return;
      rewardAvailableCache = true;
      emitHook("rewardReady", { available: true, romId: romId() });
      var targets = [
        {
          panel: document.querySelector("#save-sheet .panel"),
          id: "reward-card-save",
          beforeId: "fn-card-save",
          desc: "存档已稳妥保存，欢迎自愿赞赏支持维护"
        },
        {
          panel: document.querySelector("#cheats-sheet .panel"),
          id: "reward-card-cheats",
          beforeId: "",
          desc: "攻略助你畅快通关，欢迎自愿赞赏支持维护"
        }
      ];
      renderSettingsPromoBar();
      targets.forEach(function (t) {
        if (!t.panel || $(t.id)) return;
        var card = createRewardSupportCard(t.id, t.desc);
        var anchor = t.beforeId ? $(t.beforeId) : null;
        if (anchor && anchor.parentNode === t.panel) {
          t.panel.insertBefore(card, anchor);
        } else {
          t.panel.appendChild(card);
        }
      });
      setTimeout(armCloseRetention, 25000);
    }).catch(function () {});
  }

  function highlightSaveBrandCard() {
    pulseBezelFollowChip(3000);
    var card = $("fn-card-save");
    if (card) {
      var t = card.querySelector(".fn-card-title");
      var d = card.querySelector(".fn-card-desc");
      if (t) t.textContent = "进度已存本机，关注主页防走丢";
      if (d) d.textContent = "点击右侧按钮关注作者，下次一键回来";
      card.classList.add("is-highlight");
    }
  }

  function syncCoreCheats() {
    syncCheatEntryVisibility();
    if (!core || typeof core.setCheat !== "function") return;
    Object.keys(state.cheats).forEach(function (id) {
      var item = findCoreCheat(id);
      if (item && !isToggleCheatItem(item)) return;
      try { core.setCheat(id, !!state.cheats[id]); } catch (_) {}
    });
  }

  // 全屏模式与右上角常驻双胶囊（显隐按键 + 退出全屏）
  var fsDockFadeTimer = null;

  function ensureLayoutUpgradeStyles() {
    if (typeof document === "undefined" || !document.head) return;
    if (document.getElementById("hh-layout-upgrade-style")) return;
    var st = document.createElement("style");
    st.id = "hh-layout-upgrade-style";
    st.textContent =
      "#btn-land-portrait{display:none;}" +
      "#btn-land-portrait svg{width:11px;height:11px;margin-right:3px;flex-shrink:0;display:block;}" +
      "body.is-land #band{display:none !important;}" +
      "body.is-land #toolbar{display:flex !important;align-items:center;justify-content:space-between;max-width:none !important;margin:0 !important;}" +
      "body.is-land #toolbar button{flex:1 1 0;min-width:0;height:26px !important;padding:0 3px !important;margin:0 5px 0 0 !important;border-radius:9px !important;font:600 10.5px/1 PingFang SC,sans-serif !important;letter-spacing:0.2px;display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;background:rgba(16,18,28,0.62);border:1px solid rgba(255,255,255,0.22);color:rgba(255,255,255,0.94);box-shadow:inset 0 1px 0 rgba(255,255,255,0.18),0 2px 6px rgba(0,0,0,0.16);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);}" +
      "body.is-land #toolbar button:last-child{margin-right:0 !important;}" +
      "body.is-land #toolbar button.is-on{background:rgba(232,71,59,0.88);border-color:rgba(255,255,255,0.42);color:#ffffff;}" +
      "body.is-land.is-light-shell #toolbar button{background:rgba(255,255,255,0.72);border-color:rgba(20,26,42,0.18);color:#181e2e;box-shadow:inset 0 1px 0 rgba(255,255,255,0.90),0 2px 6px rgba(0,0,0,0.08);}" +
      "body.is-land.is-light-shell #toolbar button.is-on{background:rgba(20,26,42,0.88);border-color:rgba(20,26,42,0.90);color:#ffffff;}" +
      "body.is-land #btn-land-portrait{display:inline-flex !important;}" +
      "body.is-fullscreen #set-sheet:not([hidden]),body.is-fullscreen #save-sheet:not([hidden]),body.is-fullscreen #cheats-sheet:not([hidden]),body.is-fullscreen #card-sheet:not([hidden]),body.is-fullscreen #quick:not([hidden]){display:flex !important;z-index:120 !important;}" +
      "body.is-fullscreen #reset-confirm-sheet:not([hidden]){display:flex !important;z-index:130 !important;}" +
      "body.is-fullscreen #cheat-guide-sheet:not([hidden]){display:flex !important;z-index:125 !important;}" +
      "body.is-fullscreen #xhs-series-sheet:not([hidden]){display:flex !important;z-index:125 !important;}" +
      "#lab-toast{z-index:140 !important;max-width:calc(100vw - 32px);text-align:center;line-height:1.35;}" +
      "body.is-land #lab-toast{bottom:44px !important;z-index:140 !important;font:600 12px/1.25 PingFang SC,sans-serif;white-space:nowrap;max-width:calc(100% - 32px);}" +
      "body.is-fullscreen #lab-toast{top:12px !important;bottom:auto !important;z-index:140 !important;font:600 12px/1.25 PingFang SC,sans-serif;white-space:nowrap;max-width:calc(100% - 32px);}" +
      "body.is-land .modal,body.is-land #set-sheet,body.is-land #cheats-sheet,body.is-land #save-sheet,body.is-fullscreen .modal,body.is-fullscreen #set-sheet,body.is-fullscreen #cheats-sheet,body.is-fullscreen #save-sheet{padding:14px 20px 14px !important;}" +
      "body.is-land .modal .panel,body.is-fullscreen .modal .panel{max-height:calc(100% - 8px) !important;overflow-y:auto !important;-webkit-overflow-scrolling:touch;padding:12px 15px 12px !important;}" +
      "body.is-land #save-sheet .panel-h,body.is-fullscreen #save-sheet .panel-h{margin-bottom:9px !important;}" +
      "body.is-land #save-sheet .slot,body.is-fullscreen #save-sheet .slot{padding:7px 10px !important;margin-bottom:6px !important;}" +
      "body.is-land #save-sheet .panel-btn,body.is-fullscreen #save-sheet .panel-btn{height:38px !important;margin-top:6px !important;}" +
      "body.is-land #save-sheet .panel-hint,body.is-fullscreen #save-sheet .panel-hint{margin-top:7px !important;line-height:1.38 !important;}" +
      "#fullscreen-overlay .fs-top-pills{top:10px;right:12px;display:flex;flex-direction:column;align-items:flex-end;pointer-events:auto;}" +
      "#fullscreen-overlay .fs-dock{display:inline-flex;align-items:center;height:28px;border-radius:999px;overflow:hidden;background:rgba(14,16,24,0.62);border:1px solid rgba(255,255,255,0.24);box-shadow:inset 0 1px 0 rgba(255,255,255,0.18),0 2px 10px rgba(0,0,0,0.34);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);transition:opacity .28s ease;}" +
      "#fullscreen-overlay .fs-dock.is-dim{opacity:0.42;}" +
      "#fullscreen-overlay .fs-dock .fs-pill{height:100%;border:0 !important;border-radius:0 !important;background:transparent !important;color:rgba(255,255,255,0.92) !important;padding:0 10px !important;font:600 11px/1 PingFang SC,sans-serif !important;display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;box-shadow:none !important;}" +
      "#fullscreen-overlay .fs-dock .fs-pill:active{background:rgba(255,255,255,0.20) !important;color:#ffffff !important;}" +
      "#fullscreen-overlay .fs-dock .fs-pill.is-off{color:rgba(255,255,255,0.68) !important;background:transparent !important;}" +
      "#fullscreen-overlay .fs-dock .fs-pill.is-on{background:rgba(255,255,255,0.22) !important;color:#ffffff !important;}" +
      "#fullscreen-overlay .fs-dock .fs-pill .fs-pill-ico{font-size:12px;margin-right:3px;line-height:1;}" +
      "#fullscreen-overlay .fs-sep{width:1px;height:13px;background:rgba(255,255,255,0.24);flex-shrink:0;}" +
      "#fs-quick-menu{margin-top:8px;width:214px;padding:8px;border-radius:14px;background:rgba(16,18,28,0.82);border:1px solid rgba(255,255,255,0.22);box-shadow:0 12px 28px rgba(0,0,0,0.48);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);}" +
      "#fs-quick-menu[hidden]{display:none !important;}" +
      "#fs-quick-menu .fs-qm-row{display:flex;align-items:center;margin-bottom:6px;}" +
      "#fs-quick-menu .fs-qm-row:last-child{margin-bottom:0;}" +
      "#fs-quick-menu .fs-qm-btn{flex:1 1 0;min-width:0;height:32px;margin:0 6px 0 0;padding:0 4px;border:1px solid rgba(255,255,255,0.16);border-radius:9px;background:rgba(255,255,255,0.10);color:rgba(255,255,255,0.94);font:600 11.5px/1 PingFang SC,sans-serif;white-space:nowrap;cursor:pointer;touch-action:manipulation;}" +
      "#fs-quick-menu .fs-qm-btn:last-child{margin-right:0;}" +
      "#fs-quick-menu .fs-qm-btn:active{background:rgba(255,255,255,0.26);}" +
      "#fs-quick-menu .fs-qm-btn.is-on{background:#e8473b;border-color:#ff7b72;color:#ffffff;}" +
      "#fs-quick-menu .fs-qm-btn.is-rec{background:#dc2626;border-color:#fca5a5;color:#ffffff;}";
    document.head.appendChild(st);
  }

  function padAlphaForMode(mode) {
    if (mode === "hidden") return 0;
    if (mode === "light") return 0.45;
    return 1;
  }

  function bumpFsDockWake() {
    var dock = document.querySelector("#fullscreen-overlay .fs-dock");
    if (!dock) return;
    dock.classList.remove("is-dim");
    if (fsDockFadeTimer) { clearTimeout(fsDockFadeTimer); fsDockFadeTimer = null; }
    if (!state.fullscreen || state.fsMenuOpen) return;
    fsDockFadeTimer = setTimeout(function () {
      if (state.fullscreen && !state.fsMenuOpen) {
        var d = document.querySelector("#fullscreen-overlay .fs-dock");
        if (d) d.classList.add("is-dim");
      }
    }, 5000);
  }

  function syncFsMenuState() {
    var menuEl = $("fs-quick-menu");
    var menuBtn = $("btn-fs-menu");
    if (menuEl) menuEl.hidden = !state.fsMenuOpen;
    if (menuBtn) menuBtn.classList.toggle("is-on", !!state.fsMenuOpen);
    var fastBtn = document.querySelector('#fs-quick-menu [data-fs-act="fast"]');
    if (fastBtn) {
      fastBtn.textContent = state.fast ? "加速中" : "加速";
      fastBtn.classList.toggle("is-on", !!state.fast);
    }
    var recQuickBtn = document.querySelector('#fs-quick-menu [data-fs-act="record"]');
    if (recQuickBtn) {
      recQuickBtn.textContent = recorder ? "停止录制" : "录制";
      recQuickBtn.classList.toggle("is-rec", !!recorder);
    }
    var cheatsBtn = document.querySelector('#fs-quick-menu [data-fs-act="cheats"]');
    if (cheatsBtn) {
      cheatsBtn.style.opacity = hasCoreCheats() ? "1" : "0.52";
    }
  }

  function setFsMenuOpen(open) {
    state.fsMenuOpen = !!open;
    syncFsMenuState();
    bumpFsDockWake();
  }

  function syncFsPadBtn() {
    var btn = $("btn-toggle-fspad");
    var mode = state.fsPadMode || "normal";
    if (btn) {
      btn.textContent = mode === "hidden" ? "显键" : (mode === "light" ? "轻透" : "按键");
      btn.classList.toggle("is-off", mode === "hidden");
      btn.classList.toggle("is-on", mode === "light");
    }
    state.fsPadVisible = mode !== "hidden";
    var wrap = $("skin-wrap");
    if (wrap && state.fullscreen) {
      wrap.style.pointerEvents = state.fsPadVisible ? "auto" : "none";
    }
  }

  function setFsPadMode(mode, silent) {
    var next = (mode === "light" || mode === "hidden") ? mode : "normal";
    var changed = state.fsPadMode !== next;
    state.fsPadMode = next;
    state.fsPadVisible = next !== "hidden";
    savePrefs();
    if (!state.fsPadVisible) releaseAll();
    syncFsPadBtn();
    bumpFsDockWake();
    paintLandDeck();
    if (!silent && changed) {
      toast(next === "normal" ? "按键透明度：标准" : (next === "light" ? "按键透明度：轻透" : "已隐藏透明按键"));
    }
  }

  function cycleFsPadMode() {
    var cur = state.fsPadMode || "normal";
    var next = cur === "normal" ? "light" : (cur === "light" ? "hidden" : "normal");
    setFsPadMode(next, false);
  }

  function setFsPadVisible(visible, silent) {
    var nextMode = visible ? (state.fsPadMode === "light" ? "light" : "normal") : "hidden";
    if (state.fsPadMode === nextMode) {
      syncFsPadBtn();
      return;
    }
    setFsPadMode(nextMode, silent);
  }

  function ensureLandAndFsUI() {
    ensureLayoutUpgradeStyles();
    // 横屏单层 5 键磨砂底条：在 #toolbar 首位插入「竖屏」按钮（竖屏下自动 display:none）
    var tb = $("toolbar");
    if (tb && !$("btn-land-portrait")) {
      var pBtn = document.createElement("button");
      pBtn.id = "btn-land-portrait";
      pBtn.type = "button";
      pBtn.setAttribute("data-tool", "orient-portrait");
      pBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg><span>竖屏</span>';
      tb.insertBefore(pBtn, tb.firstChild);
    }
    // 升级全屏顶部胶囊为磨砂三联胶囊（按键 | 菜单 | 退出）+ 6 键快捷菜单面板
    var overlay = $("fullscreen-overlay");
    if (!overlay) return;
    var pills = overlay.querySelector(".fs-top-pills");
    if (!pills || pills.dataset.upgraded === "1") return;
    pills.dataset.upgraded = "1";
    var toggleBtn = $("btn-toggle-fspad");
    var exitBtn = $("btn-exit-fullscreen");
    if (exitBtn) {
      exitBtn.innerHTML = '<span class="fs-pill-ico">&#8634;</span>退出';
    }
    var dock = document.createElement("div");
    dock.className = "fs-dock";
    var menuBtn = document.createElement("button");
    menuBtn.id = "btn-fs-menu";
    menuBtn.type = "button";
    menuBtn.className = "fs-pill";
    menuBtn.textContent = "菜单";
    var sep1 = document.createElement("span");
    sep1.className = "fs-sep";
    var sep2 = document.createElement("span");
    sep2.className = "fs-sep";
    if (toggleBtn) dock.appendChild(toggleBtn);
    dock.appendChild(sep1);
    dock.appendChild(menuBtn);
    dock.appendChild(sep2);
    if (exitBtn) dock.appendChild(exitBtn);
    pills.appendChild(dock);

    var qm = document.createElement("div");
    qm.id = "fs-quick-menu";
    qm.hidden = true;
    qm.innerHTML =
      '<div class="fs-qm-row">' +
        '<button type="button" class="fs-qm-btn" data-fs-act="save">存档</button>' +
        '<button type="button" class="fs-qm-btn" data-fs-act="fast">加速</button>' +
        '<button type="button" class="fs-qm-btn" data-fs-act="record">录制</button>' +
      '</div>' +
      '<div class="fs-qm-row">' +
        '<button type="button" class="fs-qm-btn" data-fs-act="cheats">攻略</button>' +
        '<button type="button" class="fs-qm-btn" data-fs-act="settings">设置</button>' +
        '<button type="button" class="fs-qm-btn" data-fs-act="shot">截图</button>' +
      '</div>';
    pills.appendChild(qm);

    if (!menuBtn.dataset.bound) {
      menuBtn.dataset.bound = "1";
      var lastMenuAt = 0;
      var doMenu = function (ev) {
        ev.stopPropagation();
        if (ev.cancelable) ev.preventDefault();
        var now = Date.now();
        if (now - lastMenuAt < 220) return;
        lastMenuAt = now;
        setFsMenuOpen(!state.fsMenuOpen);
      };
      menuBtn.addEventListener("click", doMenu);
      menuBtn.addEventListener("touchend", doMenu);
    }

    if (!qm.dataset.bound) {
      qm.dataset.bound = "1";
      var lastQmAt = 0;
      var doQm = function (ev) {
        var b = ev.target && ev.target.closest ? ev.target.closest("[data-fs-act]") : null;
        if (!b) return;
        ev.stopPropagation();
        if (ev.cancelable) ev.preventDefault();
        var now = Date.now();
        if (now - lastQmAt < 220) return;
        lastQmAt = now;
        var act = b.getAttribute("data-fs-act");
        setFsMenuOpen(false);
        if (act === "save") {
          renderSlots();
          if ($("save-sheet")) $("save-sheet").hidden = false;
          emitHook("sheetOpen", { sheet: "save", romId: romId(), playSec: getPlaySec() });
        } else if (act === "fast") {
          var tbFast = document.querySelector('#toolbar [data-tool="fast"]');
          state.fast = !state.fast;
          coreCall("setSpeed", state.fast ? 3 : 1);
          if (tbFast) tbFast.classList.toggle("is-on", state.fast);
          syncFsMenuState();
          toast(state.fast ? "3 倍速" : "原速");
        } else if (act === "record") {
          var tbRec = document.querySelector('#toolbar [data-tool="record"]');
          toggleRecord(tbRec || recBtn || null);
          syncFsMenuState();
        } else if (act === "cheats") {
          if (hasCoreCheats()) openCheatsSheet();
          else toast("当前游戏暂无通关攻略");
        } else if (act === "settings") {
          syncSetSheet();
          switchSettingsTab("common");
          if ($("set-sheet")) $("set-sheet").hidden = false;
          emitHook("sheetOpen", { sheet: "settings", romId: romId(), playSec: getPlaySec() });
        } else if (act === "shot") {
          screenshot();
        }
      };
      qm.addEventListener("click", doQm);
      qm.addEventListener("touchend", doQm);
    }
    syncFsMenuState();
  }

  function enterFullscreen() {
    releaseAll();
    ensureLandAndFsUI();
    state.prevViewBeforeFs = state.view === "landscape" ? "landscape" : "portrait";
    state.fullscreen = true;
    state.fsMenuOpen = false;
    state.fsPadVisible = (state.fsPadMode || "normal") !== "hidden";
    if ($("set-sheet")) $("set-sheet").hidden = true;
    if ($("quick")) $("quick").hidden = true;
    if ($("save-sheet")) $("save-sheet").hidden = true;
    if ($("cheats-sheet")) $("cheats-sheet").hidden = true;
    var overlay = $("fullscreen-overlay");
    if (overlay) {
      overlay.hidden = false;
      overlay.classList.remove("is-hidden");
      overlay.classList.add("is-visible");
    }
    resize();
    syncFsPadBtn();
    syncFsMenuState();
    bumpFsDockWake();
    if (state.gyroOn) gyroNeedCalib = true;
    syncGyroUI();
    toast("已进入全屏，可点右上角切换透明度或菜单");
  }

  function exitFullscreen() {
    releaseAll();
    state.fullscreen = false;
    state.fsMenuOpen = false;
    if (fsDockFadeTimer) { clearTimeout(fsDockFadeTimer); fsDockFadeTimer = null; }
    var overlay = $("fullscreen-overlay");
    if (overlay) {
      overlay.hidden = true;
      overlay.classList.remove("is-visible");
      overlay.classList.add("is-hidden");
    }
    syncFsMenuState();
    if ($("set-sheet")) $("set-sheet").hidden = true;
    if ($("save-sheet")) $("save-sheet").hidden = true;
    if ($("cheats-sheet")) $("cheats-sheet").hidden = true;
    var wrap = $("skin-wrap");
    if (wrap) wrap.style.pointerEvents = "";
    document.body.classList.remove("is-fullscreen");
    var vw = document.documentElement.clientWidth || window.innerWidth || 390;
    var vh = document.documentElement.clientHeight || window.innerHeight || 700;
    var isTablet = Math.min(vw, vh) >= 600;
    var backView = state.prevViewBeforeFs || ((isTablet && vw > vh) ? "landscape" : "portrait");
    setOrient(backView);
    if (state.gyroOn) gyroNeedCalib = true;
    syncGyroUI();
    toast("已退出全屏");
  }

  // 复位二次确认弹框（防误触，确认后复位并自动关闭设置弹窗）
  function openResetConfirm() {
    var existing = $("reset-confirm-sheet");
    if (existing) {
      existing.hidden = false;
      return;
    }
    var modal = document.createElement("div");
    modal.id = "reset-confirm-sheet";
    modal.className = "modal";
    modal.style.zIndex = "60";

    var panel = document.createElement("div");
    panel.className = "panel";
    panel.style.maxWidth = "290px";
    panel.style.textAlign = "center";

    var head = document.createElement("div");
    head.className = "panel-h";
    head.style.justifyContent = "center";
    head.textContent = "确定要复位游戏？";

    var desc = document.createElement("div");
    desc.style.fontSize = "12.5px";
    desc.style.lineHeight = "1.55";
    desc.style.color = "var(--modal-sub, rgba(255,255,255,0.72))";
    desc.style.margin = "4px 0 16px";
    desc.textContent = "复位后未存档的当前进度将会丢失，将重新从游戏开头开始。";

    var btnRow = document.createElement("div");
    btnRow.style.display = "flex";
    btnRow.style.alignItems = "center";

    var cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "取消";
    cancelBtn.style.flex = "1";
    cancelBtn.style.marginRight = "10px";
    cancelBtn.style.height = "38px";
    cancelBtn.style.borderRadius = "12px";
    cancelBtn.style.border = "1px solid var(--modal-btnborder, rgba(255,255,255,0.16))";
    cancelBtn.style.background = "var(--modal-btn, rgba(255,255,255,0.10))";
    cancelBtn.style.color = "var(--modal-btntext, #f3f4f6)";
    cancelBtn.style.font = "600 13px/1 PingFang SC, sans-serif";

    var okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.textContent = "确定复位";
    okBtn.style.flex = "1";
    okBtn.style.height = "38px";
    okBtn.style.borderRadius = "12px";
    okBtn.style.border = "0";
    okBtn.style.background = "#ef4444";
    okBtn.style.color = "#fff";
    okBtn.style.font = "700 13px/1 PingFang SC, sans-serif";

    function closeConfirm() {
      modal.hidden = true;
    }

    cancelBtn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      closeConfirm();
    });
    modal.addEventListener("click", function (ev) {
      if (ev.target === modal) closeConfirm();
    });
    okBtn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      closeConfirm();
      if ($("set-sheet")) $("set-sheet").hidden = true;
      if ($("quick")) $("quick").hidden = true;
      releaseAll();
      ["up", "down", "left", "right", "a", "b", "x", "y", "l", "r", "start", "select"].forEach(function (d) {
        setDown(d, false);
        coreCall("setButton", d, false);
      });
      try {
        core.reset();
        if (core.activateAudio) { try { core.activateAudio(); } catch (e1) {} }
        toast("已复位");
      } catch (err) {
        toast("复位没成功");
      }
    });

    btnRow.appendChild(cancelBtn);
    btnRow.appendChild(okBtn);
    panel.appendChild(head);
    panel.appendChild(desc);
    panel.appendChild(btnRow);
    modal.appendChild(panel);
    ($("app") || document.body).appendChild(modal);
  }

  // 键盘映射与蓝牙手柄
  var KEY_MAP = {
    KeyW: "up", ArrowUp: "up", w: "up",
    KeyS: "down", ArrowDown: "down", s: "down",
    KeyA: "left", ArrowLeft: "left", a: "left",
    KeyD: "right", ArrowRight: "right", d: "right",
    KeyJ: "b", j: "b",
    KeyK: "a", k: "a", " ": "a", Space: "a",
    KeyU: "x", u: "x",
    KeyI: "y", i: "y",
    KeyQ: "l", q: "l",
    KeyE: "r", e: "r",
    Enter: "start",
    ShiftLeft: "select", ShiftRight: "select"
  };

  window.addEventListener("keydown", function (ev) {
    var k = ev.code || ev.key;
    var act = KEY_MAP[k] || KEY_MAP[ev.key ? ev.key.toLowerCase() : ""];
    if (act) {
      if (state.fullscreen && state.fsPadVisible) setFsPadVisible(false, true);
      setDown(act, true);
      if (ev.cancelable && (act === "up" || act === "down" || act === "left" || act === "right" || act === "a" || act === "b" || act === "x" || act === "y" || act === "l" || act === "r" || act === "start" || act === "select")) {
        ev.preventDefault();
      }
    }
  });

  window.addEventListener("keyup", function (ev) {
    var k = ev.code || ev.key;
    var act = KEY_MAP[k] || KEY_MAP[ev.key ? ev.key.toLowerCase() : ""];
    if (act) {
      setDown(act, false);
      if (ev.cancelable) ev.preventDefault();
    }
  });

  var PAD_KEYS = ["up", "down", "left", "right", "a", "b", "x", "y", "l", "r", "select", "start"];
  var prevPadStates = [{}, {}];

  function isValidPhysicalGamepad(pad) {
    if (!pad || pad.connected === false) return false;
    var btnLen = pad.buttons ? pad.buttons.length : 0;
    var axisLen = pad.axes ? pad.axes.length : 0;
    return btnLen >= 4 || axisLen >= 2;
  }

  function applyPadHat(hatVal, cur) {
    if (typeof hatVal !== "number" || !isFinite(hatVal) || Math.abs(hatVal) > 1.05) return;
    var sector = Math.round(((hatVal + 1) / 2) * 7);
    if (sector < 0 || sector > 7) return;
    if (sector === 7 || sector === 0 || sector === 1) cur.up = true;
    if (sector === 1 || sector === 2 || sector === 3) cur.right = true;
    if (sector === 3 || sector === 4 || sector === 5) cur.down = true;
    if (sector === 5 || sector === 6 || sector === 7) cur.left = true;
  }

  function readPadSnapshot(pad, prev, isP1) {
    var cur = {};
    var btns = pad.buttons || [];
    var btnDown = function (idx) {
      var b = btns[idx];
      return !!(b && (b.pressed || (typeof b.value === "number" && b.value > 0.5)));
    };
    if (btnDown(12)) cur.up = true;
    if (btnDown(13)) cur.down = true;
    if (btnDown(14)) cur.left = true;
    if (btnDown(15)) cur.right = true;
    var axes = pad.axes || [];
    if (axes.length >= 2) {
      if (isP1 && core && typeof core.setAimStick === "function") {
        var gpMag = Math.hypot(axes[0], axes[1]);
        var hasTouchStick = Object.keys(pointers).some(function (pid) { return pointers[pid] && pointers[pid].type === "stick"; });
        if (!hasTouchStick) {
          if (gpMag > 0.18) {
            core.setAimStick(axes[0], axes[1]);
          } else if (prev._gpStick) {
            core.setAimStick(0, 0);
          }
        }
        cur._gpStick = gpMag > 0.18;
      } else {
        if (axes[0] < -0.3) cur.left = true;
        if (axes[0] > 0.3) cur.right = true;
        if (axes[1] < -0.3) cur.up = true;
        if (axes[1] > 0.3) cur.down = true;
      }
    }
    if (axes.length >= 8) {
      if (axes[6] < -0.5) cur.left = true;
      if (axes[6] > 0.5) cur.right = true;
      if (axes[7] < -0.5) cur.up = true;
      if (axes[7] > 0.5) cur.down = true;
    }
    if (axes.length >= 10) {
      applyPadHat(axes[9], cur);
    }
    if (btnDown(0)) cur.a = true;
    if (btnDown(1)) cur.b = true;
    if (btnDown(2)) cur.y = true;
    if (btnDown(3)) cur.x = true;
    if (btnDown(4)) cur.l = true;
    if (btnDown(5)) cur.r = true;
    if (btnDown(8)) cur.select = true;
    if (btnDown(9)) cur.start = true;
    return cur;
  }

  function releaseSlotPad(pIdx) {
    var prev = prevPadStates[pIdx] || {};
    var p = pIdx + 1;
    if (Object.keys(prev).length) {
      PAD_KEYS.forEach(function (k) {
        if (prev[k]) {
          if (p === 1) setDown(k, false);
          else if (core && typeof core.setButton === "function") core.setButton(k, false, 2);
        }
      });
      prevPadStates[pIdx] = {};
    }
  }

  function pollGamepad() {
    // 若外层网页播放器正在接管双手柄轮询，则交由外层统一调度，防止双份触发与 1P/2P 冲突
    try {
      if (window.parent && window.parent !== window && window.parent.WEB_PLAYER && window.parent.WEB_PLAYER.managesGamepad) {
        releaseSlotPad(0);
        releaseSlotPad(1);
        return;
      }
    } catch (_) {}
    if (typeof navigator === "undefined" || !navigator.getGamepads) return;
    var rawPads = [];
    try { rawPads = navigator.getGamepads() || []; } catch (err) { rawPads = []; }
    var activePads = [];
    for (var i = 0; i < rawPads.length; i++) {
      if (isValidPhysicalGamepad(rawPads[i])) activePads.push(rawPads[i]);
    }
    for (var pIdx = 0; pIdx < 2; pIdx++) {
      var pad = activePads[pIdx];
      var prev = prevPadStates[pIdx] || {};
      if (!pad) {
        releaseSlotPad(pIdx);
        continue;
      }
      var p = pIdx + 1;
      var cur = readPadSnapshot(pad, prev, p === 1);
      PAD_KEYS.forEach(function (k) {
        var isDown = !!cur[k];
        if (isDown !== !!prev[k]) {
          if (isDown && state.fullscreen && state.fsPadVisible) setFsPadVisible(false, true);
          if (p === 1) setDown(k, isDown);
          else if (core && typeof core.setButton === "function") core.setButton(k, isDown, 2);
        }
      });
      prevPadStates[pIdx] = cur;
    }
  }

  window.addEventListener("gamepadconnected", function (ev) {
    var nm = (ev.gamepad && ev.gamepad.id) ? ev.gamepad.id.split("(")[0].trim() : "手柄";
    toast("手柄已连接：" + nm);
  });
  window.addEventListener("gamepaddisconnected", function () {
    toast("手柄已断开");
  });

  var muteGain = null;
  var origAudioConnect = null;

  function ensureMuteNode(ctx) {
    if (!ctx) return null;
    if (ctx.__ggMute) return ctx.__ggMute;
    try {
      var g = ctx.createGain();
      g.gain.value = state.muted ? 0 : 1;
      if (origAudioConnect) origAudioConnect.call(g, ctx.destination);
      else g.connect(ctx.destination);
      ctx.__ggMute = g;
    } catch (err) { return null; }
    muteGain = ctx.__ggMute;
    try {
      var arr = installedContexts();
      if (arr.indexOf(ctx) < 0) arr.push(ctx);
    } catch (e0) {}
    return ctx.__ggMute;
  }

  function installMutePatch() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || AC.__ggPatched) return;
    AC.__ggPatched = true;
    var origConnect = AudioNode.prototype.connect;
    origAudioConnect = origConnect;
    AudioNode.prototype.connect = function (dest) {
      try {
        if (dest && dest === this.context.destination) {
          var node = ensureMuteNode(this.context);
          if (node) return origConnect.apply(this, [node]);
        }
      } catch (err) {}
      return origConnect.apply(this, arguments);
    };
  }
  installMutePatch();

  function applyMute() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctxs = [].slice.call(installedContexts());
      ctxs.forEach(function (c) {
        var g = ensureMuteNode(c);
        if (g) g.gain.value = state.muted ? 0 : 1;
      });
    } catch (err) {}
  }

  function installedContexts() {
    return window.__ggAudioContexts || (window.__ggAudioContexts = []);
  }
  var floatStick = null;
  var core = null;
  var picture = null;
  var box = null;
  var canvas, ctx, landCanvas, landCtx, press, pressCtx, frame, toastTimer, deckSkin;

  function $(id) { return document.getElementById(id); }

  function currentCfg() {
    var c = M.build(state);
    var ex = (core && core.pad && core.pad.extra && core.pad.extra.id) ? core.pad.extra : null;
    if (ex) c.extra = { id: String(ex.id), label: ex.label || "大招" };
    return c;
  }

  function toast(text) {
    var el = $("lab-toast");
    if (!el) return;
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 1400);
  }

  function coreCall(name, a, b) {
    if (!core || typeof core[name] !== "function") return;
    try { core[name](a, b); } catch (err) { /* 样机不把内核错误甩到页面上 */ }
  }

  function setDown(id, down) {
    if (!id || id === "stick" || id === "dpad" || id === "float" || id === "pill" || id === "menu") return;
    if (!!pressed[id] === !!down) return;
    pressed[id] = !!down;
    coreCall("setButton", id, !!down);
  }

  function syncDirs(list) {
    var want = {};
    list.forEach(function (d) { want[d] = true; });
    ["up", "down", "left", "right"].forEach(function (d) { setDown(d, !!want[d]); });
  }

  function dirsFromPointers() {
    var list = [];
    Object.keys(pointers).forEach(function (pid) {
      var item = pointers[pid];
      if (item.dirs) list = list.concat(item.dirs);
    });
    if (floatStick) list = list.concat(floatStick.dirs);
    return list;
  }

  function localPoint(ev) {
    var el = $("land-deck") || $("skin") || canvas;
    var w = (box && box.dest && box.dest.w) || 1;
    var h = (box && box.dest && box.dest.h) || 1;
    var rect = el.getBoundingClientRect();
    if (document.body.classList.contains("is-turn")) {
      return {
        x: (ev.clientY - rect.top) * (w / (rect.height || 1)),
        y: (rect.right - ev.clientX) * (h / (rect.width || 1))
      };
    }
    return {
      x: (ev.clientX - rect.left) * (w / (rect.width || 1)),
      y: (ev.clientY - rect.top) * (h / (rect.height || 1))
    };
  }

  function stickVector(hit, x, y) {
    var dx = x - hit.x, dy = y - hit.y;
    var mag = Math.sqrt(dx * dx + dy * dy) || 1;
    var reach = hit.r * 0.42;
    var scale = Math.min(reach, mag) / mag;
    return {
      x: dx * scale,
      y: dy * scale,
      down: true,
      dirs: M.stickDirs(dx, dy, hit.r)
    };
  }

  var PAD_IDS = ["up", "down", "left", "right", "a", "b", "x", "y", "l", "r", "start", "select", "sp"];
  var keySig = "";

  function onDown(ev) {
    if (!box) return;
    if (state.fullscreen && !state.fsPadVisible) return;
    if (ev.cancelable) ev.preventDefault();
    var capEl = $("skin-wrap") || $("skin");
    if (capEl && capEl.setPointerCapture) {
      try { capEl.setPointerCapture(ev.pointerId); } catch (err) { /* 这颗指针不能锁 */ }
    }
    coreCall("activateAudio");
    pointers[ev.pointerId] = { inputs: [], hot: false, menu: false };
    adoptPointer(ev, true);
  }

  function onMove(ev) {
    if (!pointers[ev.pointerId]) return;
    if (ev.cancelable) ev.preventDefault();
    adoptPointer(ev, false);
  }

  function asPointer(ev, touch) {
    return {
      clientX: touch.clientX,
      clientY: touch.clientY,
      pointerId: touch.identifier,
      target: ev.target,
      pointerType: "touch"
    };
  }

  function touchDown(ev) {
    var i;
    for (i = 0; i < ev.changedTouches.length; i++) onDown(asPointer(ev, ev.changedTouches[i]));
    if (ev.cancelable) ev.preventDefault();
  }

  function touchMove(ev) {
    var i;
    for (i = 0; i < ev.changedTouches.length; i++) onMove(asPointer(ev, ev.changedTouches[i]));
    if (ev.cancelable) ev.preventDefault();
  }

  function touchUp(ev) {
    var i;
    for (i = 0; i < ev.changedTouches.length; i++) onUp(asPointer(ev, ev.changedTouches[i]));
  }

  var globalInputBound = false;
  function bindGlobalFallback() {
    if (globalInputBound) return;
    globalInputBound = true;
    if (window.PointerEvent) {
      window.addEventListener("pointerup", onUp, { capture: true, passive: true });
      window.addEventListener("pointercancel", onUp, { capture: true, passive: true });
    }
    window.addEventListener("touchend", touchUp, { capture: true, passive: true });
    window.addEventListener("touchcancel", touchUp, { capture: true, passive: true });
    window.addEventListener("blur", releaseAll);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) releaseAll();
      else scheduleAudioRevive(true);
    });
    window.addEventListener("pageshow", function () { scheduleAudioRevive(true); });
    window.addEventListener("focus", function () { scheduleAudioRevive(true); });
    try {
      var xhsApi = window.xhs;
      if (xhsApi && typeof xhsApi.onShow === "function") xhsApi.onShow(function () { scheduleAudioRevive(true); });
      if (xhsApi && xhsApi.miniTool && typeof xhsApi.miniTool.onShow === "function") xhsApi.miniTool.onShow(function () { scheduleAudioRevive(true); });
    } catch (_) {}
    ["touchstart", "pointerdown"].forEach(function (evName) {
      document.addEventListener(evName, function () {
        if (state.muted) return;
        if (needAudioReviveAfterNote) {
          needAudioReviveAfterNote = false;
          scheduleAudioRevive();
          return;
        }
        var ctxs = installedContexts();
        for (var i = 0; i < ctxs.length; i++) {
          if (ctxs[i] && ctxs[i].state && ctxs[i].state !== "running" && ctxs[i].state !== "closed") {
            reviveHandheldAudio();
            return;
          }
        }
      }, { capture: true, passive: true });
    });
  }

  function bindSkinInput(skin) {
    bindGlobalFallback();
    skin.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
    skin.addEventListener("selectstart", function (ev) { ev.preventDefault(); });
    skin.addEventListener("dragstart", function (ev) { ev.preventDefault(); });
    skin.addEventListener("touchstart", function (ev) {
      if (ev.cancelable) ev.preventDefault();
    }, { passive: false });
    skin.addEventListener("touchmove", function (ev) {
      if (ev.cancelable) ev.preventDefault();
    }, { passive: false });
    if (window.PointerEvent) {
      skin.addEventListener("pointerdown", onDown);
      skin.addEventListener("pointermove", onMove);
      skin.addEventListener("pointerup", onUp);
      skin.addEventListener("pointercancel", onUp);
      skin.addEventListener("lostpointercapture", onUp);
      return;
    }
    skin.addEventListener("touchstart", touchDown, { passive: false });
    skin.addEventListener("touchmove", touchMove, { passive: false });
    skin.addEventListener("touchend", touchUp);
    skin.addEventListener("touchcancel", touchUp);
  }

  function raAt(px, py) {
    var hits = state.raHits || [];
    var w = (box && box.dest && box.dest.w) || 1;
    var h = (box && box.dest && box.dest.h) || 1;
    var nx = px / w;
    var ny = py / h;
    var inputs = [];
    var i;
    for (i = 0; i < hits.length; i++) {
      var hit = hits[i];
      if (!hit.inputs || !hit.inputs.length) continue;
      if (Math.abs(nx - hit.x) <= hit.w / 2 && Math.abs(ny - hit.y) <= hit.h / 2) {
        var k;
        for (k = 0; k < hit.inputs.length; k++) inputs.push(hit.inputs[k]);
      }
    }
    return { inputs: inputs, hot: false };
  }

  function adoptPointer(ev, isDown) {
    var point = localPoint(ev);
    var cur = pointers[ev.pointerId] || {};
    if (cur.type === "zapper") {
      var zptMove = screenToNorm(ev);
      if (zptMove && core && typeof core.zapperAim === "function") {
        try { core.zapperAim(zptMove.nx, zptMove.ny); } catch (_) {}
      }
      return;
    }
    if (!isDown && cur.type === "stick" && cur.hit) {
      var vec = stickVector(cur.hit, point.x, point.y);
      var prevS = (cur.inputs || []).join(",");
      pointers[ev.pointerId] = { type: "stick", hit: cur.hit, vec: vec, inputs: vec.dirs, hot: true, menu: false };
      if (vec.dirs.join(",") !== prevS && vec.dirs.length) buzz();
      flushInputs();
      return;
    }
    if (state.deck !== "ra" && state.left === "stick" && box && box.hits) {
      for (var s = 0; s < box.hits.length; s++) {
        var sh = box.hits[s];
        if (sh.kind === "stick") {
          var sdx = point.x - sh.x, sdy = point.y - sh.y;
          if (sdx * sdx + sdy * sdy <= (sh.r + 18) * (sh.r + 18)) {
            var svec = stickVector(sh, point.x, point.y);
            pointers[ev.pointerId] = { type: "stick", hit: sh, vec: svec, inputs: svec.dirs, hot: true, menu: false };
            buzz();
            flushInputs();
            return;
          }
        }
      }
    }
    var found = state.deck === "ra" ? raAt(point.x, point.y) : M.touchAt(box.hits, point.x, point.y);
    if (isDown && state.fullscreen) {
      if (state.fsMenuOpen) setFsMenuOpen(false);
      else bumpFsDockWake();
    }
    var menu = found.inputs.indexOf("menu") >= 0;
    if (menu && isDown && $("quick")) $("quick").hidden = false;
    if (isDown && state.fullscreen && !menu && !found.inputs.length && !found.hot && core && typeof core.zapper === "function") {
      var zpt = screenToNorm(ev);
      if (zpt) {
        pointers[ev.pointerId] = { type: "zapper", inputs: [], hot: false, menu: false };
        buzz();
        try { core.zapper(zpt.nx, zpt.ny, true); } catch (_) {}
        syncGyroAnchorToAim();
        return;
      }
    }
    var prev = (cur.inputs || []).join(",");
    var inputs = menu ? [] : found.inputs.slice();
    pointers[ev.pointerId] = { inputs: inputs, hot: !menu && found.hot, menu: menu };
    var next = inputs.join(",");
    if ((isDown || next !== prev) && (inputs.length || (!menu && found.hot))) buzz();
    flushInputs();
  }

  function onUp(ev) {
    var pid = ev && ev.pointerId;
    var item = pid !== undefined ? pointers[pid] : null;
    if (item) {
      if (item.type === "zapper") {
        delete pointers[pid];
        if (core && typeof core.zapper === "function") {
          var curAim = (typeof core.getAim === "function") ? core.getAim() : { x: 0.5, y: 0.42 };
          var zptUp = screenToNorm(ev);
          try { core.zapper(zptUp ? zptUp.nx : curAim.x, zptUp ? zptUp.ny : curAim.y, false); } catch (_) {}
        }
        return;
      }
      if (state.holdPick) {
        item.inputs.forEach(function (id) {
          if (id === "up" || id === "down" || id === "left" || id === "right") return;
          state.held[id] = !state.held[id];
          toast(state.held[id] ? "这个键会保持按住" : "已松开");
        });
      }
      delete pointers[pid];
    }
    if (ev && ev.touches && ev.touches.length === 0) {
      pointers = {};
    }
    flushInputs();
  }

  function releaseAll() {
    pointers = {};
    floatStick = null;
    if (core && typeof core.setAimStick === "function") {
      try { core.setAimStick(0, 0); } catch (_) {}
    }
    PAD_IDS.forEach(function (id) { setDown(id, false); });
    clearKeyMotion();
  }

  function flushInputs() {
    var want = {};
    var hot = false;
    var menuDown = false;
    var stickAx = 0, stickAy = 0, hasStick = false;
    Object.keys(state.held).forEach(function (id) { if (state.held[id]) want[id] = true; });
    Object.keys(pointers).forEach(function (pid) {
      var item = pointers[pid];
      if (item.hot) hot = true;
      if (item.menu) menuDown = true;
      if (item.type === "stick" && item.hit && item.vec) {
        var reach = (item.hit.r || 54) * 0.42;
        if (reach > 0) {
          stickAx = item.vec.x / reach;
          stickAy = item.vec.y / reach;
          hasStick = true;
        }
      }
      (item.inputs || []).forEach(function (id) { want[id] = true; });
    });
    if (core && typeof core.setAimStick === "function") {
      try { core.setAimStick(hasStick ? stickAx : 0, hasStick ? stickAy : 0); } catch (_) {}
    }
    PAD_IDS.forEach(function (id) { setDown(id, !!want[id]); });
    pressed.menu = !!menuDown;
    var host = $("keys");
    var wrap = $("skin-wrap");
    if (wrap) wrap.setAttribute("data-down", PAD_IDS.filter(function (id) { return pressed[id]; }).join(","));
    markRa(want);
    if (box) paintLandDeck();
    if (!host) return;
    var nodes = host.children;
    var i;
    for (i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var id = el.getAttribute("data-key");
      el._hot = id === "dpad" ? hot : false;
      el._menu = id === "menu" ? menuDown : false;
      keyTransform(el, want);
    }
  }

  function markRa(want) {
    var host = $("ra");
    if (!host) return;
    var dir = !!(want.up || want.down || want.left || want.right);
    var i;
    for (i = 0; i < host.children.length; i++) {
      var el = host.children[i];
      var id = el.getAttribute("data-key");
      var on = id === "dpad" ? dir : !!want[id];
      el.classList.toggle("is-down", on);
    }
  }

  function clearKeyMotion() {
    pressed.menu = false;
    var host = $("keys");
    var wrap = $("skin-wrap");
    if (wrap) wrap.setAttribute("data-down", "");
    markRa({});
    if (box) paintLandDeck();
    if (!host) return;
    var i;
    for (i = 0; i < host.children.length; i++) {
      host.children[i]._hot = false;
      host.children[i]._menu = false;
      keyTransform(host.children[i], {});
    }
  }

  function keyTransform(el, want) {
    var id = el.getAttribute("data-key");
    var w = el.offsetWidth || 0;
    var h = el.offsetHeight || 0;
    if (w < 8) w = 56;
    if (h < 8) h = 56;
    var down = id === "dpad" ? !!el._hot : !!(want[id] || el._menu);
    if (!down) {
      el.style.opacity = "";
      el.style.webkitFilter = "";
      el.style.filter = "";
      el.style.webkitTransform = "";
      el.style.transform = "";
      el.style.zIndex = "";
      el.classList.remove("is-down");
      return;
    }
    if (el.getAttribute("data-press") === "fade") {
      el.style.opacity = "0";
      el.style.webkitTransform = "";
      el.style.transform = "";
      el.classList.add("is-down");
      return;
    }
    var transform;
    if (id === "dpad") {
      var depth = 500;
      var press = 3;
      function theta(radius) {
        return Math.sqrt(Math.pow(radius / depth, 2) + (2 * press) / radius) - radius / depth;
      }
      var th = theta(w / 2);
      var tv = theta(h / 2);
      var td = th > tv ? th : tv;
      var ax = 0;
      var ay = 0;
      var ang = 0;
      if (want.up && want.left) { ang = td; ax = 0.707; ay = -0.707; }
      else if (want.up && want.right) { ang = td; ax = 0.707; ay = 0.707; }
      else if (want.up) { ang = tv; ax = 1; }
      else if (want.down && want.left) { ang = td; ax = -0.707; ay = -0.707; }
      else if (want.down && want.right) { ang = td; ax = -0.707; ay = 0.707; }
      else if (want.down) { ang = tv; ax = -1; }
      else if (want.left) { ang = th; ay = -1; }
      else if (want.right) { ang = th; ay = 1; }
      var sx = 1 - 2 / w;
      var sy = 1 - 2 / h;
      var deg = ang * 180 / Math.PI;
      transform = "perspective(500px) rotate3d(" + ax + "," + ay + ",0," + deg.toFixed(3) + "deg) scale(" + sx.toFixed(4) + "," + sy.toFixed(4) + ")";
    } else {
      var bx = 1 - 4 / w;
      var by = 1 - 4 / h;
      transform = "perspective(500px) scale(" + bx.toFixed(4) + "," + by.toFixed(4) + ")";
    }
    el.style.webkitTransform = transform;
    el.style.transform = transform;
    el.style.zIndex = "4";
    el.classList.add("is-down");
  }

  function mountKeys() {
    var host = $("keys");
    if (!host || !box || !box.spec) return;
    var spec = box.spec;
    var sig = spec.file + ":" + spec.w + "x" + spec.h;
    var i;
    for (i = 0; i < spec.items.length; i++) {
      var it = spec.items[i];
      sig += "|" + (it.asset || "") + ":" + (it.press || "") + ":" + it.x + "," + it.y + ":" + (it.cover || 1);
    }
    if (sig === keySig) return;
    keySig = sig;
    host.innerHTML = "";
    var base = window.HANDHELD_ASSET || "../../shared/handheld/skins/";
    for (i = 0; i < spec.items.length; i++) {
      var item = spec.items[i];
      if (!item.asset) continue;
      if (item.kind === "dpad" && item.press === "fade") {
        var dirs = ["up", "down", "left", "right"];
        var stem = item.asset.replace(/\.png$/, "");
        var d;
        for (d = 0; d < dirs.length; d++) {
          var arm = document.createElement("img");
          arm.className = "key";
          arm.alt = "";
          arm.draggable = false;
          arm.setAttribute("data-key", dirs[d]);
          arm.setAttribute("data-press", "fade");
          arm.src = base + stem + "-" + dirs[d] + ".png";
          arm.style.left = (item.x / spec.w * 100) + "%";
          arm.style.top = (item.y / spec.h * 100) + "%";
          arm.style.width = (item.w / spec.w * 100) + "%";
          arm.style.height = (item.h / spec.h * 100) + "%";
          host.appendChild(arm);
        }
        continue;
      }
      var cover = item.cover || 1;
      var dw = item.w * cover;
      var dh = item.h * cover;
      var dx = item.x - (dw - item.w) / 2;
      var dy = item.y - (dh - item.h) / 2;
      var img = document.createElement("img");
      img.className = "key";
      img.alt = "";
      img.draggable = false;
      img.setAttribute("data-key", item.kind === "dpad" ? "dpad" : item.id);
      if (item.press) img.setAttribute("data-press", item.press);
      img.src = base + item.asset;
      img.style.left = (dx / spec.w * 100) + "%";
      img.style.top = (dy / spec.h * 100) + "%";
      img.style.width = (dw / spec.w * 100) + "%";
      img.style.height = (dh / spec.h * 100) + "%";
      host.appendChild(img);
    }
  }

  function mountRa() {
    var host = $("ra");
    document.body.classList.toggle("is-ra", state.deck === "ra");
    var btn = $("pad-ra");
    if (btn) btn.classList.toggle("is-on", state.deck === "ra");
    if (!host) return;
    if (state.deck !== "ra" || !M.RA) {
      host.innerHTML = "";
      host.removeAttribute("data-sig");
      state.raHits = [];
      return;
    }
    var pack = M.RA[state.skin] || M.RA.nes;
    var items = state.view === "landscape" ? pack.landscape : pack.portrait;
    var sig = state.skin + ":" + state.view;
    if (host.getAttribute("data-sig") === sig) {
      state.raHits = items;
      return;
    }
    host.setAttribute("data-sig", sig);
    host.innerHTML = "";
    state.raHits = items;
    var base = window.HANDHELD_ASSET || "../../shared/handheld/skins/";
    var i;
    for (i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it.file) continue;
      var img = document.createElement("img");
      img.className = "ra-key";
      img.alt = "";
      img.draggable = false;
      img.setAttribute("data-key", it.id);
      img.src = base + it.file;
      img.style.left = ((it.x - it.w / 2) * 100) + "%";
      img.style.top = ((it.y - it.h / 2) * 100) + "%";
      img.style.width = (it.w * 100) + "%";
      img.style.height = (it.h * 100) + "%";
      host.appendChild(img);
    }
  }

  function mountSink() {
    var sink = $("sink");
    if (!sink) return;
    if (state.deck === "ra") {
      sink.style.display = "none";
      return;
    }
    var name = box && box.spec && box.spec.sink;
    if (!name) {
      sink.style.display = "none";
      return;
    }
    var src = (window.HANDHELD_ASSET || "../../shared/handheld/skins/") + name;
    sink.style.display = "block";
    if (sink.getAttribute("src") !== src) sink.src = src;
  }

  function viewWidth() {
    var w = window.innerWidth || document.documentElement.clientWidth || 0;
    if (w < 200) w = 390;
    return w;
  }

  function barHeight(isLand) {
    var setSheet = $("set-sheet");
    if (setSheet && !setSheet.dataset.bound) setSheet.dataset.bound = "1", setSheet.addEventListener("click", function (ev) {
      var padBtn = ev.target.closest("[data-pad]");
      if (padBtn) {
        releaseAll();
        state.left = padBtn.getAttribute("data-pad") === "stick" ? "stick" : "dpad";
        state.leftChosen = true;
        savePrefs();
        syncSetSheet();
        resize();
        toast(state.left === "stick" ? "已切换为摇杆操控" : "已切换为十字键操控");
        return;
      }
      var recBtnMode = ev.target.closest("[data-recmode]");
      if (recBtnMode) {
        state.recMode = recBtnMode.getAttribute("data-recmode") === "full" ? "full" : "game";
        savePrefs();
        syncSetSheet();
        toast(state.recMode === "full" ? "录屏范围：整机全屏" : "录屏范围：仅游戏屏幕");
        return;
      }
      var f = ev.target.closest("[data-filter]");
      if (f) {
        state.filter = f.getAttribute("data-filter");
        savePrefs();
        applyFilter();
        return;
      }
      if (ev.target === setSheet || ev.target.classList.contains("modal")) {
        setSheet.hidden = true;
        return;
      }
      onTool(ev);
    });
    var cardSheet = $("card-sheet");
    if (cardSheet && !cardSheet.dataset.bound) cardSheet.dataset.bound = "1", cardSheet.addEventListener("click", function (ev) {
      if (ev.target === cardSheet || ev.target.classList.contains("modal")) { cardSheet.hidden = true; return; }
      onTool(ev);
    });
    var saveSheet = $("save-sheet");
    if (saveSheet && !saveSheet.dataset.bound) saveSheet.dataset.bound = "1", saveSheet.addEventListener("click", function (ev) {
      if (ev.target === saveSheet || ev.target.classList.contains("modal")) {
        saveSheet.hidden = true;
        return;
      }
      onTool(ev);
    });
    var cheatsSheet = $("cheats-sheet");
    if (cheatsSheet && !cheatsSheet.dataset.bound) {
      cheatsSheet.dataset.bound = "1";
      cheatsSheet.addEventListener("click", function (ev) {
        if (ev.target === cheatsSheet || ev.target.classList.contains("modal")) {
          cheatsSheet.hidden = true;
          return;
        }
        var itemEl = ev.target.closest(".cheats-item");
        if (itemEl) {
          var cid = itemEl.getAttribute("data-cheat-id");
          if (cid) toggleCheat(cid);
          return;
        }
        onTool(ev);
      });
    }
    var exitFsBtn = $("btn-exit-fullscreen");
    if (exitFsBtn && !exitFsBtn.dataset.bound) {
      exitFsBtn.dataset.bound = "1";
      var lastExitAt = 0;
      var doExit = function (ev) {
        ev.stopPropagation();
        if (ev.cancelable) ev.preventDefault();
        var now = Date.now();
        if (now - lastExitAt < 250) return;
        lastExitAt = now;
        exitFullscreen();
      };
      exitFsBtn.addEventListener("click", doExit);
      exitFsBtn.addEventListener("touchend", doExit);
    }
    ensureLandAndFsUI();
    var toggleFsPadBtn = $("btn-toggle-fspad");
    if (toggleFsPadBtn && !toggleFsPadBtn.dataset.bound) {
      toggleFsPadBtn.dataset.bound = "1";
      var lastToggleAt = 0;
      var doTogglePad = function (ev) {
        ev.stopPropagation();
        if (ev.cancelable) ev.preventDefault();
        var now = Date.now();
        if (now - lastToggleAt < 150) return;
        lastToggleAt = now;
        cycleFsPadMode();
      };
      toggleFsPadBtn.addEventListener("click", doTogglePad);
      toggleFsPadBtn.addEventListener("touchend", doTogglePad);
    }
    if (isLand || (typeof isLand === "undefined" && document.body.classList.contains("is-land"))) {
      // 横屏单层极薄 5 键磨砂底条：26px 高 + 6px 底距 + 6px 净空 = 38px（平板 44px）
      var vwL = document.documentElement.clientWidth || window.innerWidth || 800;
      var vhL = document.documentElement.clientHeight || window.innerHeight || 390;
      return Math.min(vwL, vhL) >= 500 ? 44 : 38;
    }
    var deck = $("deck-controls");
    var dh = deck ? Math.round(deck.offsetHeight) : 0;
    // resetDeckControlsStyle() 已在调用前清空横屏内联样式，这里直接实时读取干净的竖屏底栏真实高度，
    // 兼容 iOS/小红书首帧延迟就绪的 safe-area-inset-bottom，同时留出 16px 净空防止 HOME 键外环贴近底栏按钮
    return Math.max(64, dh ? dh + 16 : 74);
  }

  function resetDeckControlsStyle() {
    var deckCtrlEl = $("deck-controls");
    var tbEl = $("toolbar");
    if (deckCtrlEl) {
      deckCtrlEl.style.display = "";
      deckCtrlEl.style.left = "";
      deckCtrlEl.style.right = "";
      deckCtrlEl.style.width = "";
      deckCtrlEl.style.bottom = "";
      deckCtrlEl.style.padding = "";
    }
    if (tbEl) {
      tbEl.style.maxWidth = "";
      tbEl.style.width = "";
      tbEl.style.margin = "";
      tbEl.style.gap = "";
      tbEl.style.gridColumnGap = "";
    }
  }

  function paintLandDeck() {
    if (!landCanvas || !landCtx || !box) return;
    if (state.fullscreen && typeof P.paintFullscreenOverlay === "function") {
      var mode = state.fsPadMode || "normal";
      P.paintFullscreenOverlay(landCtx, {
        cfg: currentCfg(),
        box: box,
        hidden: !state.fsPadVisible || mode === "hidden",
        padAlpha: padAlphaForMode(mode)
      }, pressed, stickDraw());
      return;
    }
    if (typeof P.paintLandscapeDeck !== "function") return;
    P.paintLandscapeDeck(landCtx, {
      cfg: currentCfg(),
      box: box,
      look: activeLookId()
    }, pressed, stickDraw());
  }

  function applyBodyFill() {
    var lk = activeLookId();
    var pal = P.getDeckPalette ? P.getDeckPalette(state.skin, lk) : (P.DECK_THEMES && P.DECK_THEMES[lk]);
    document.body.style.background = (pal && pal.bodyBot) || "#52738e";
    document.body.classList.toggle("is-light-shell", !!(pal && pal.light));
    // 写入 modal CSS 变量，让弹窗面板跟随配色主题
    var root = document.documentElement;
    var m = (pal && pal.modal) || null;
    if (m) {
      root.style.setProperty("--modal-bg", m.bg);
      root.style.setProperty("--modal-border", m.border);
      root.style.setProperty("--modal-text", m.text);
      root.style.setProperty("--modal-sub", m.sub);
      root.style.setProperty("--modal-muted", m.muted);
      root.style.setProperty("--modal-surface", m.surface);
      root.style.setProperty("--modal-surfaceborder", m.surfaceBorder);
      root.style.setProperty("--modal-btn", m.btn);
      root.style.setProperty("--modal-btnborder", m.btnBorder);
      root.style.setProperty("--modal-btntext", m.btnText);
      root.style.setProperty("--modal-accent", m.accent);
      root.style.setProperty("--modal-accenttext", m.accentText);
      root.style.setProperty("--modal-closebg", m.closeBg);
      root.style.setProperty("--modal-closetext", m.closeText);
    } else {
      var vars = ["bg","border","text","sub","muted","surface","surfaceborder","btn","btnborder","btntext","accent","accenttext","closebg","closetext"];
      for (var vi = 0; vi < vars.length; vi++) root.style.removeProperty("--modal-" + vars[vi]);
    }
  }

  function resize() {
    var stage = $("stage");
    var play = $("play");

    if (state.fullscreen) {
      ensureLandAndFsUI();
      document.body.classList.add("is-fullscreen");
      var vw = document.documentElement.clientWidth || window.innerWidth || 390;
      var vh = document.documentElement.clientHeight || window.innerHeight || 700;
      var fsAsp = aspectOf();
      var fsPortrait = (fsAsp < 0.92 && vh > vw);
      var turn = !fsPortrait && (vh > vw);
      document.body.classList.toggle("is-turn", turn);
      var app = $("app");
      var availW = turn ? vh : vw;
      var availH = turn ? vw : vh;
      if (turn && app) {
        app.style.width = Math.round(vh) + "px";
        app.style.height = Math.round(vw) + "px";
        app.style.left = Math.round(vw) + "px";
      } else if (app) {
        app.style.width = "";
        app.style.height = "";
        app.style.left = "";
      }
      stage.className = "is-fullscreen";
      stage.style.width = Math.round(availW) + "px";
      stage.style.height = Math.round(availH) + "px";
      stage.style.marginTop = "0px";

      var fsCfg = currentCfg();
      fsCfg.turnSafe = !!turn;
      fsCfg.fsPortrait = !!fsPortrait;
      box = (typeof M.fullscreenLayout === "function")
        ? M.fullscreenLayout(fsCfg, availW, availH, fsAsp)
        : {
          w: availW, h: availH, hits: [],
          screen: { x: 0, y: 0, w: availW, h: availH },
          dest: { x: 0, y: 0, w: availW, h: availH },
          view: "fullscreen"
        };
      var ox = box.screen.x, oy = box.screen.y, sw = box.screen.w, sh = box.screen.h;

      if (play) {
        play.style.width = Math.round(availW) + "px";
        play.style.height = Math.round(availH) + "px";
        play.style.marginLeft = "0px";
        play.style.marginTop = "0px";
      }
      if ($("band")) $("band").style.display = "none";
      if ($("deck-controls")) $("deck-controls").style.display = "none";

      var wrapFs = $("skin-wrap");
      if (wrapFs) {
        wrapFs.style.display = "";
        wrapFs.style.width = Math.round(availW) + "px";
        wrapFs.style.height = Math.round(availH) + "px";
        wrapFs.style.pointerEvents = state.fsPadVisible ? "auto" : "none";
      }

      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(2, Math.round(sw * dpr) & ~1);
      canvas.height = Math.max(2, Math.round(sh * dpr) & ~1);
      canvas.style.width = sw + "px";
      canvas.style.height = sh + "px";
      canvas.style.position = "absolute";
      canvas.style.left = ox + "px";
      canvas.style.top = oy + "px";
      canvas.style.borderRadius = "0px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (landCanvas && landCtx) {
        landCanvas.width = Math.round(availW * dpr);
        landCanvas.height = Math.round(availH * dpr);
        landCanvas.style.width = Math.round(availW) + "px";
        landCanvas.style.height = Math.round(availH) + "px";
        landCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        paintLandDeck();
      }
      syncFsPadBtn();
      paintFrame();
      return;
    }

    document.body.classList.remove("is-fullscreen");
    if ($("skin-wrap")) {
      $("skin-wrap").style.display = "";
      $("skin-wrap").style.pointerEvents = "";
    }
    canvas.style.borderRadius = "";

    var cfg = currentCfg();
    var land = cfg.view === "landscape";
    var vw = document.documentElement.clientWidth || window.innerWidth || 390;
    var vh = document.documentElement.clientHeight || window.innerHeight || 700;
    var turn = land && vh > vw;
    document.body.classList.toggle("is-land", land);
    document.body.classList.toggle("is-turn", turn);
    if ($("land-menu")) $("land-menu").hidden = true;
    var app = $("app");
    if (turn && app) {
      app.style.width = Math.round(vh) + "px";
      app.style.height = Math.round(vw) + "px";
      app.style.left = Math.round(vw) + "px";
    } else if (app) {
      app.style.width = "";
      app.style.height = "";
      app.style.left = "";
    }
    // 必须在测量 barHeight(land) 之前先清掉横屏/全屏残留在 #deck-controls 上的内联样式（如 padding:0），
    // 否则从横屏切回竖屏时会读到错误的纯按钮高度，导致 HOME 键被压进底栏四按钮里
    resetDeckControlsStyle();
    var barH = barHeight(land);
    stage.className = land ? "is-land" : "";
    var width = land ? (turn ? vh : vw) : vw;
    var height = land ? (turn ? vw : vh) : Math.max(480, vh);
    cfg.turnSafe = !!turn;
    cfg.botReserve = land ? Math.max(38, barH) : Math.max(54, barH);
    box = M.deltaLayout(cfg, width, height, aspectOf());
    // 横屏单层极薄 5 键磨砂底条精准对齐游戏屏幕黑框正下方，且绝不侵入左右翼底部 SELECT/START；平板竖屏居中收拢
    var deckCtrlEl = $("deck-controls");
    var tbEl = $("toolbar");
    if (deckCtrlEl && tbEl) {
      if (land && box && box.bezel) {
        var maxFreeLeft = box.bezel.x;
        var maxFreeRight = box.bezel.x + box.bezel.w;
        if (box.hits && box.hits.length) {
          for (var hi = 0; hi < box.hits.length; hi++) {
            var hh = box.hits[hi];
            if (hh.id === "select" || hh.id === "menu") {
              maxFreeLeft = Math.max(maxFreeLeft, Math.round(hh.x + hh.w + 6));
            } else if (hh.id === "start") {
              maxFreeRight = Math.min(maxFreeRight, Math.round(hh.x - 6));
            }
          }
        }
        var maxAllowedW = Math.max(220, maxFreeRight - maxFreeLeft);
        var minBarW = Math.min(264, maxAllowedW);
        var barW = Math.max(minBarW, Math.min(Math.round(box.bezel.w), maxAllowedW));
        var barLeft = Math.round(box.bezel.x + (box.bezel.w - barW) / 2);
        if (barLeft < maxFreeLeft) barLeft = maxFreeLeft;
        if (barLeft + barW > maxFreeRight) barLeft = Math.max(maxFreeLeft, maxFreeRight - barW);
        deckCtrlEl.style.left = barLeft + "px";
        deckCtrlEl.style.right = "auto";
        deckCtrlEl.style.width = barW + "px";
        deckCtrlEl.style.bottom = (turn ? 6 : 8) + "px";
        deckCtrlEl.style.padding = "0";
        tbEl.style.maxWidth = "none";
        tbEl.style.width = "100%";
        tbEl.style.margin = "0";
        tbEl.style.gap = "";
        tbEl.style.gridColumnGap = "";
      } else if (!land && width >= 540) {
        tbEl.style.maxWidth = "440px";
        tbEl.style.margin = "0 auto";
      }
    }
    stage.style.width = Math.round(box.w) + "px";
    stage.style.height = Math.round(box.h) + "px";
    stage.style.marginTop = "0px";
    if (play && box.dest) {
      play.style.width = Math.round(box.dest.w) + "px";
      play.style.height = Math.round(box.dest.h) + "px";
      play.style.marginLeft = Math.round(box.dest.x) + "px";
      play.style.marginTop = Math.round(box.dest.y) + "px";
    }
    var bandEl = $("band");
    if (bandEl) {
      if (box.band) {
        bandEl.style.display = "flex";
        bandEl.style.left = Math.round(box.band.x - box.dest.x) + "px";
        bandEl.style.top = Math.round(box.band.y - box.dest.y) + "px";
        bandEl.style.width = Math.round(box.band.w) + "px";
        bandEl.style.height = Math.round(box.band.h) + "px";
      } else {
        bandEl.style.display = "none";
      }
    }
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var sw = Math.max(2, box.screen.w);
    var sh = Math.max(2, box.screen.h);
    canvas.width = Math.max(2, Math.round(sw * dpr) & ~1);
    canvas.height = Math.max(2, Math.round(sh * dpr) & ~1);
    canvas.style.width = sw + "px";
    canvas.style.height = sh + "px";
    canvas.style.position = "absolute";
    canvas.style.left = Math.round(box.screen.x - box.dest.x) + "px";
    canvas.style.top = Math.round(box.screen.y - box.dest.y) + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    applyBodyFill();
    var wrap = $("skin-wrap");
    if (wrap && box.dest) {
      wrap.style.width = Math.round(box.dest.w) + "px";
      wrap.style.height = Math.round(box.dest.h) + "px";
    }
    if (landCanvas && landCtx && box.dest) {
      landCanvas.width = Math.round(box.dest.w * dpr);
      landCanvas.height = Math.round(box.dest.h * dpr);
      landCanvas.style.width = Math.round(box.dest.w) + "px";
      landCanvas.style.height = Math.round(box.dest.h) + "px";
      landCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintLandDeck();
    }
  }

  function aspectOf() {
    try {
      var v = core && core.video && core.video();
      if (v && v.w && v.h) return v.w / v.h;
    } catch (err) { /* 用 FC 比例 */ }
    return state.game === "sf2ce-cps1" ? 384 / 224 : 256 / 240;
  }

  function stickDraw() {
    var pid, item;
    for (pid in pointers) {
      item = pointers[pid];
      if (item.type === "stick" && item.vec) return { forStick: true, vec: item.vec };
    }
    if (floatStick) {
      return { floating: true, x: floatStick.x, y: floatStick.y, vec: floatStick.vec, forStick: true };
    }
    return null;
  }

  var recCompCanvas = null;

  function composeFullCanvas(scale, outCv) {
    var sc = scale || 1;
    var w = (box && box.dest && box.dest.w) || 390;
    var h = (box && box.dest && box.dest.h) || 844;
    var cv = outCv || document.createElement("canvas");
    var pw = Math.max(2, Math.round(w * sc) & ~1);
    var ph = Math.max(2, Math.round(h * sc) & ~1);
    if (cv.width !== pw || cv.height !== ph) {
      cv.width = pw;
      cv.height = ph;
    }
    var g = cv.getContext("2d");
    g.setTransform(sc, 0, 0, sc, 0, 0);
    if (state.fullscreen) {
      // 全屏截屏/录屏：纯黑底 -> 游戏画面 -> 透明虚拟按键
      g.fillStyle = "#000000";
      g.fillRect(0, 0, w, h);
      if (canvas && canvas.width && box && box.screen) {
        g.drawImage(canvas, box.screen.x, box.screen.y, box.screen.w, box.screen.h);
      }
      if (landCanvas && landCanvas.width && state.fsPadVisible) {
        g.drawImage(landCanvas, 0, 0, w, h);
      }
      return cv;
    }
    var lk = activeLookId();
    var pal = P.getDeckPalette ? P.getDeckPalette(state.skin, lk) : null;
    g.fillStyle = (pal && pal.bodyBot) || "#52738e";
    g.fillRect(0, 0, w, h);

    if (landCanvas && landCanvas.width) {
      g.drawImage(landCanvas, 0, 0, w, h);
    }
    if (canvas && canvas.width && box && box.screen) {
      g.drawImage(canvas, box.screen.x, box.screen.y, box.screen.w, box.screen.h);
    }
    if (!state.fullscreen && box && box.band) {
      var bx = box.band.x, by = box.band.y, bw = box.band.w, bh = box.band.h;
      var chipH = 26, chipY = by + (bh - chipH) / 2;
      // 左胶囊：横屏/竖屏
      g.save();
      g.beginPath();
      M.roundRectPath(g, bx, chipY, 64, chipH, 13);
      g.fillStyle = "rgba(255,255,255,0.08)";
      g.fill();
      g.strokeStyle = "rgba(255,255,255,0.22)";
      g.lineWidth = 1;
      g.stroke();
      g.fillStyle = "rgba(255,255,255,0.88)";
      g.font = "600 11px PingFang SC, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(state.view === "landscape" ? "竖屏" : "横屏", bx + 32, chipY + chipH / 2 + 0.5);
      // 右胶囊：配色 + 四色圆点
      var rx = bx + bw - 68;
      g.beginPath();
      M.roundRectPath(g, rx, chipY, 68, chipH, 13);
      g.fillStyle = "rgba(255,255,255,0.08)";
      g.fill();
      g.stroke();
      var dotColors = ["#ef4444", "#38bdf8", "#22c55e", "#facc15"];
      for (var di = 0; di < 4; di++) {
        g.beginPath();
        g.arc(rx + 14 + (di % 2) * 7, chipY + 9.5 + Math.floor(di / 2) * 7, 2.5, 0, Math.PI * 2);
        g.fillStyle = dotColors[di];
        g.fill();
      }
      g.fillStyle = "rgba(255,255,255,0.88)";
      g.fillText("配色", rx + 44, chipY + chipH / 2 + 0.5);
      g.restore();
    }
    return cv;
  }

  var silentAudioEl = null;
  var needAudioReviveAfterNote = false;

  function keepSilentAudioAlive() {
    if (state.muted || typeof document === "undefined" || !document.createElement) return;
    try {
      if (!silentAudioEl) {
        silentAudioEl = document.createElement("audio");
        silentAudioEl.setAttribute("playsinline", "");
        silentAudioEl.setAttribute("webkit-playsinline", "");
        silentAudioEl.loop = true;
        silentAudioEl.volume = 0.01;
        silentAudioEl.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
      }
      if (silentAudioEl.paused) {
        var p = silentAudioEl.play();
        if (p && typeof p.catch === "function") p.catch(function () {});
      }
    } catch (_) {}
  }

  function reviveHandheldAudio() {
    if (state.muted) return;
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}
    keepSilentAudioAlive();
    try {
      var mt = window.xhs && window.xhs.miniTool;
      if (mt && typeof mt.enableAudio === "function") mt.enableAudio();
    } catch (_) {}
    try {
      var ctxs = installedContexts();
      for (var i = 0; i < ctxs.length; i++) {
        var actx = ctxs[i];
        if (!actx || actx.state === "closed") continue;
        if (actx.state !== "running") {
          try { actx.resume().catch(function () {}); } catch (_) {}
        }
        try {
          var b = actx.createBuffer(1, 1, actx.sampleRate || 44100);
          var bs = actx.createBufferSource();
          bs.buffer = b;
          var g = ensureMuteNode(actx);
          if (g) {
            if (origAudioConnect) origAudioConnect.call(bs, g);
            else bs.connect(g);
          } else {
            bs.connect(actx.destination);
          }
          bs.start(0);
        } catch (_) {}
      }
    } catch (_) {}
    try {
      if (core && typeof core.activateAudio === "function") core.activateAudio();
      if (core && typeof core.resumeAudio === "function") core.resumeAudio();
    } catch (_) {}
  }

  var audioReviveTimers = [];
  var lastAudioReviveAt = 0;

  function clearAudioReviveTimers() {
    while (audioReviveTimers.length) {
      clearTimeout(audioReviveTimers.pop());
    }
  }

  function hasAudioContextsSuspended() {
    var ctxs = installedContexts();
    if (!ctxs.length) return false;
    for (var i = 0; i < ctxs.length; i++) {
      if (ctxs[i] && ctxs[i].state && ctxs[i].state !== "running" && ctxs[i].state !== "closed") {
        return true;
      }
    }
    return false;
  }

  function scheduleAudioRevive(lightOnly) {
    if (state.muted) return;
    var now = Date.now();
    if (lightOnly && !needAudioReviveAfterNote && !hasAudioContextsSuspended()) return;
    if (now - lastAudioReviveAt < 380) return;
    lastAudioReviveAt = now;
    clearAudioReviveTimers();
    reviveHandheldAudio();
    if (lightOnly) return;
    audioReviveTimers.push(setTimeout(reviveHandheldAudio, 150));
    audioReviveTimers.push(setTimeout(reviveHandheldAudio, 520));
    audioReviveTimers.push(setTimeout(reviveHandheldAudio, 1200));
  }

  function ensureRecTapNode(actx) {
    if (!actx) return null;
    if (actx.__ggRecTap) return actx.__ggRecTap;
    var gNode = ensureMuteNode(actx);
    if (!gNode) return null;
    try {
      var tap = actx.createGain();
      tap.gain.value = 1;
      if (origAudioConnect) origAudioConnect.call(gNode, tap);
      else gNode.connect(tap);
      actx.__ggRecTap = tap;
      return tap;
    } catch (_) {
      return null;
    }
  }

  function teardownRecDest(actx) {
    if (!actx) return;
    try {
      if (actx.__ggSilenceOsc) {
        try { actx.__ggSilenceOsc.stop(0); } catch (_) {}
        try { actx.__ggSilenceOsc.disconnect(); } catch (_) {}
        actx.__ggSilenceOsc = null;
      }
    } catch (_) {}
    try {
      if (actx.__ggSilenceGain) {
        try { actx.__ggSilenceGain.disconnect(); } catch (_) {}
        actx.__ggSilenceGain = null;
      }
    } catch (_) {}
    // 仅断开独立分流节点，严禁对主输出 gNode 调用 disconnect（防止部分 iOS WebKit 误断扬声器）
    try {
      if (actx.__ggRecTap && typeof actx.__ggRecTap.disconnect === "function") {
        actx.__ggRecTap.disconnect();
      }
    } catch (_) {}
    try {
      var dest = actx.__ggRecDest;
      if (dest) {
        try {
          var trks = dest.stream ? dest.stream.getTracks() : [];
          for (var i = 0; i < trks.length; i++) {
            try { trks[i].stop(); } catch (_) {}
          }
        } catch (_) {}
        actx.__ggRecDest = null;
      }
    } catch (_) {}
  }

  function detachRecordingAudio() {
    try {
      var ctxs = installedContexts();
      for (var i = 0; i < ctxs.length; i++) teardownRecDest(ctxs[i]);
    } catch (_) {}
    try {
      if (core && typeof core.stopRecordingAudio === "function") core.stopRecordingAudio();
    } catch (_) {}
  }

  function attachInternalAudioTrack(stream) {
    // 严格只抓 Web Audio 内部游戏原声，绝不调用麦克风，彻底杜绝外部环境音
    reviveHandheldAudio();
    try {
      var rawCtxs = installedContexts();
      var ctxs = [];
      for (var k = rawCtxs.length - 1; k >= 0; k--) {
        if (rawCtxs[k] && rawCtxs[k].state !== "closed") ctxs.push(rawCtxs[k]);
      }
      ctxs.sort(function (a, b) {
        var ar = a && a.state === "running" ? 0 : 1;
        var br = b && b.state === "running" ? 0 : 1;
        return ar - br;
      });
      for (var i = 0; i < ctxs.length; i++) {
        var actx = ctxs[i];
        if (!actx || typeof actx.createMediaStreamDestination !== "function") continue;
        if (!state.muted && actx.state && actx.state !== "running" && typeof actx.resume === "function") {
          try { actx.resume().catch(function () {}); } catch (_) {}
        }
        var tapNode = ensureRecTapNode(actx);
        if (tapNode) {
          var existingTrks = (actx.__ggRecDest && actx.__ggRecDest.stream) ? actx.__ggRecDest.stream.getAudioTracks() : null;
          var hasLiveTrack = existingTrks && existingTrks.length && existingTrks[0].readyState === "live";
          if (!hasLiveTrack) {
            teardownRecDest(actx);
            actx.__ggRecDest = actx.createMediaStreamDestination();
            if (origAudioConnect) origAudioConnect.call(tapNode, actx.__ggRecDest);
            else tapNode.connect(actx.__ggRecDest);
            // 挂载极微弱保活信号，防止游戏静音帧期间音频轨断流导致 MediaRecorder 锁死首帧
            try {
              var osc = actx.createOscillator();
              var sg = actx.createGain();
              sg.gain.value = 0.0002;
              if (origAudioConnect) {
                origAudioConnect.call(osc, sg);
                origAudioConnect.call(sg, actx.__ggRecDest);
              } else {
                osc.connect(sg);
                sg.connect(actx.__ggRecDest);
              }
              osc.start(0);
              actx.__ggSilenceOsc = osc;
              actx.__ggSilenceGain = sg;
            } catch (_) {}
            existingTrks = actx.__ggRecDest.stream.getAudioTracks();
          }
          if (existingTrks && existingTrks.length && existingTrks[0].readyState === "live") {
            stream.addTrack(existingTrks[0]);
            return true;
          }
        }
      }
    } catch (e1) {}
    try {
      if (!state.muted && core && typeof core.connectRecordingAudio === "function") {
        var cTrack = core.connectRecordingAudio();
        if (cTrack && cTrack.readyState !== "ended") {
          stream.addTrack(cTrack);
          return true;
        }
      }
    } catch (e2) {}
    return false;
  }

  var zapperFx = null;
  var zapperPtr = null;
  var lastShotSeq = 0;

  var gyroListening = false;
  var gyroMode = ""; // "xhs" | "web"
  var xhsGyroCbBound = false;
  var gyroLastTs = 0;
  var gyroHasEvent = false;
  var gyroNeedCalib = true;
  var gyroBaseRoll = 0;
  var gyroBasePitch = 0;
  var gyroSmoothRoll = 0;
  var gyroSmoothPitch = 0;
  var gyroAnchorX = 0.5;
  var gyroAnchorY = 0.42;
  var gyroProbeTimer = null;

  function getUiAngle() {
    var scrAngle = (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === "number")
      ? window.screen.orientation.angle
      : (typeof window.orientation === "number" ? window.orientation : 0);
    var turnOffset = document.body.classList.contains("is-turn") ? 90 : 0;
    return (((scrAngle + turnOffset) % 360) + 360) % 360;
  }

  function angleDiffDeg(a, b) {
    var d = a - b;
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    return d;
  }

  function syncGyroAnchorToAim() {
    if (!state.gyroOn || !core || typeof core.getAim !== "function") return;
    var aim = core.getAim();
    if (!aim) return;
    gyroAnchorX = aim.x;
    gyroAnchorY = aim.y;
    gyroBaseRoll = gyroSmoothRoll;
    gyroBasePitch = gyroSmoothPitch;
  }

  function calibrateGyro(silent) {
    gyroNeedCalib = true;
    gyroLastTs = 0;
    gyroAnchorX = 0.5;
    gyroAnchorY = 0.42;
    if (core && typeof core.setAim === "function") {
      try { core.setAim(0.5, 0.42); } catch (_) {}
    }
    if (!silent) toast("狙击准星已校准归中");
  }

  function syncGyroUI() {
    var hasZapper = !!(core && typeof core.zapper === "function");
    var mid = $("band-mid");
    if (mid) mid.hidden = !hasZapper;
    var chipGyro = $("chip-gyro");
    if (chipGyro) {
      chipGyro.classList.toggle("is-on", !!state.gyroOn);
      var ico = chipGyro.querySelector(".chip-ico");
      var icoHtml = ico ? ico.outerHTML : "";
      chipGyro.innerHTML = icoHtml + (state.gyroOn ? "重力:开" : "重力瞄准");
    }
    var chipCalib = $("chip-calib");
    if (chipCalib) chipCalib.hidden = !(hasZapper && state.gyroOn);

    var fsGyro = $("btn-fs-gyro");
    if (fsGyro) {
      fsGyro.hidden = !hasZapper;
      fsGyro.classList.toggle("is-on", !!state.gyroOn);
      fsGyro.textContent = state.gyroOn ? "重力:开" : "重力瞄准";
    }
    var fsCalib = $("btn-fs-calib");
    if (fsCalib) fsCalib.hidden = !(hasZapper && state.gyroOn);

    var rowGyro = $("row-gyro");
    if (rowGyro) rowGyro.hidden = !hasZapper;
    var rowGyroInv = $("row-gyro-inv");
    if (rowGyroInv) rowGyroInv.hidden = !hasZapper;
    var btnSetCalib = $("btn-set-calib");
    if (btnSetCalib) btnSetCalib.hidden = !(hasZapper && state.gyroOn);
    if ($("sw-gyro")) $("sw-gyro").classList.toggle("is-on", !!state.gyroOn);
    if ($("sw-gyro-inv")) $("sw-gyro-inv").classList.toggle("is-on", !!state.gyroInvY);
  }

  // 小红书 9.50+ 容器原生陀螺仪回调（单位：rad/s）
  function onXhsGyroChange(res) {
    if (!state.gyroOn || gyroMode !== "xhs" || !core || typeof core.setAim !== "function") return;
    if (!res) return;
    var rx = Number(res.x);
    var ry = Number(res.y);
    var rz = Number(res.z);
    if (!isFinite(rx) && !isFinite(ry) && !isFinite(rz)) return;
    rx = isFinite(rx) ? rx : 0;
    ry = isFinite(ry) ? ry : 0;
    rz = isFinite(rz) ? rz : 0;
    gyroHasEvent = true;

    var now = Date.now();
    var dt = gyroLastTs ? Math.min(0.08, Math.max(0.005, (now - gyroLastTs) / 1000)) : 0.02;
    gyroLastTs = now;

    if (zapperPtr !== null || (typeof core.isAimMoving === "function" && core.isAimMoving())) {
      return;
    }

    var uiAngle = getUiAngle();
    var pitchRate, yawRate;
    if (uiAngle === 90) {
      pitchRate = -ry;
      yawRate = -(rx * 0.72 + rz * 0.65);
    } else if (uiAngle === 180) {
      pitchRate = -rx;
      yawRate = -(-ry * 0.72 + rz * 0.65);
    } else if (uiAngle === 270) {
      pitchRate = ry;
      yawRate = -(-rx * 0.72 + rz * 0.65);
    } else {
      pitchRate = rx;
      yawRate = -(ry * 0.72 + rz * 0.65);
    }

    if (Math.abs(yawRate) < 0.025) yawRate = 0;
    if (Math.abs(pitchRate) < 0.025) pitchRate = 0;
    if (yawRate === 0 && pitchRate === 0) return;

    var SENS_X = 2.4;
    var SENS_Y = 2.2;
    var cur = (typeof core.getAim === "function") ? core.getAim() : { x: 0.5, y: 0.42 };
    var nx = Math.max(0, Math.min(1, cur.x + yawRate * dt * SENS_X));
    var ny = Math.max(0, Math.min(1, cur.y + (state.gyroInvY ? pitchRate : -pitchRate) * dt * SENS_Y));
    try { core.setAim(nx, ny); } catch (_) {}
  }

  function onDeviceOrientation(ev) {
    if (!state.gyroOn || gyroMode !== "web" || !core || typeof core.setAim !== "function") return;
    if (ev.beta === null || ev.beta === undefined || ev.gamma === null || ev.gamma === undefined) return;
    gyroHasEvent = true;

    // 转成设备本地系下的地球向上单位向量 (ux, uy, uz)，彻底规避 90 度万向锁跳变
    var b = ev.beta * Math.PI / 180;
    var g = ev.gamma * Math.PI / 180;
    var ux = -Math.sin(g) * Math.cos(b);
    var uy = Math.sin(b);
    var uz = Math.cos(g) * Math.cos(b);

    var uiAngle = getUiAngle();
    var uiUx, uiUy;
    if (uiAngle === 90) {
      uiUx = -uy; uiUy = ux;
    } else if (uiAngle === 180) {
      uiUx = -ux; uiUy = -uy;
    } else if (uiAngle === 270) {
      uiUx = uy; uiUy = -ux;
    } else {
      uiUx = ux; uiUy = uy;
    }

    var rollDeg = Math.atan2(-uiUx, Math.hypot(uiUy, uz)) * 180 / Math.PI;
    var pitchDeg = Math.atan2(uiUy, uz) * 180 / Math.PI;

    if (gyroNeedCalib) {
      gyroNeedCalib = false;
      gyroSmoothRoll = rollDeg;
      gyroSmoothPitch = pitchDeg;
      gyroBaseRoll = rollDeg;
      gyroBasePitch = pitchDeg;
      return;
    }

    // 若玩家正在用点屏或方向键/摇杆主动移动准星，不抢占并实时重锚
    if (zapperPtr !== null || (typeof core.isAimMoving === "function" && core.isAimMoving())) {
      gyroSmoothRoll = rollDeg;
      gyroSmoothPitch = pitchDeg;
      syncGyroAnchorToAim();
      return;
    }

    gyroSmoothRoll += angleDiffDeg(rollDeg, gyroSmoothRoll) * 0.34;
    gyroSmoothPitch += angleDiffDeg(pitchDeg, gyroSmoothPitch) * 0.34;

    var dRoll = angleDiffDeg(gyroSmoothRoll, gyroBaseRoll);
    var dPitch = angleDiffDeg(gyroSmoothPitch, gyroBasePitch);

    var RANGE_X = 16;
    var RANGE_Y = 14;
    var rawX = gyroAnchorX + dRoll / RANGE_X;
    if (rawX > 1) { gyroAnchorX -= (rawX - 1); rawX = 1; }
    else if (rawX < 0) { gyroAnchorX -= rawX; rawX = 0; }

    var rawY = gyroAnchorY + (state.gyroInvY ? dPitch : -dPitch) / RANGE_Y;
    if (rawY > 1) { gyroAnchorY -= (rawY - 1); rawY = 1; }
    else if (rawY < 0) { gyroAnchorY -= rawY; rawY = 0; }

    try { core.setAim(rawX, rawY); } catch (_) {}
  }

  function enableGyro(silent) {
    if (!core || typeof core.zapper !== "function") return;
    var mt = window.xhs && window.xhs.miniTool;

    // 1. 优先使用小红书容器原生陀螺仪 API (9.50+)
    if (mt && typeof mt.startGyroscope === "function" && typeof mt.onGyroscopeChange === "function") {
      state.gyroOn = true;
      gyroMode = "xhs";
      gyroHasEvent = false;
      gyroLastTs = 0;
      gyroListening = true;
      if (!xhsGyroCbBound) {
        xhsGyroCbBound = true;
        try { mt.onGyroscopeChange(onXhsGyroChange); } catch (_) {}
      }
      syncGyroUI();
      savePrefs();

      var settled = false;
      var onStartOk = function () {
        if (settled) return;
        settled = true;
        if (!silent) toast("重力瞄准已开，晃动瞄准，按A/B开枪");
      };
      var onStartFail = function () {
        if (settled) return;
        settled = true;
        disableGyro(true);
        if (!silent) toast("陀螺仪启动失败，请用摇杆或点屏瞄准");
      };

      try {
        var ret = mt.startGyroscope({
          interval: "game",
          success: onStartOk,
          fail: onStartFail
        });
        if (ret && typeof ret.then === "function") {
          ret.then(onStartOk, onStartFail);
        }
      } catch (e0) {
        onStartFail();
        return;
      }

      if (gyroProbeTimer) clearTimeout(gyroProbeTimer);
      gyroProbeTimer = setTimeout(function () {
        if (state.gyroOn && gyroMode === "xhs" && !gyroHasEvent && !silent) {
          toast("未收到陀螺仪数据，可用摇杆或点屏瞄准");
        }
      }, 1500);
      return;
    }

    // 2. 普通浏览器环境降级走 W3C DeviceOrientationEvent
    var startWebListen = function () {
      state.gyroOn = true;
      gyroMode = "web";
      gyroHasEvent = false;
      gyroNeedCalib = true;
      var curAim = (typeof core.getAim === "function") ? core.getAim() : { x: 0.5, y: 0.42 };
      gyroAnchorX = curAim.x;
      gyroAnchorY = curAim.y;
      if (!gyroListening) {
        gyroListening = true;
        window.addEventListener("deviceorientation", onDeviceOrientation, true);
      }
      syncGyroUI();
      savePrefs();
      if (gyroProbeTimer) clearTimeout(gyroProbeTimer);
      gyroProbeTimer = setTimeout(function () {
        if (state.gyroOn && !gyroHasEvent && !silent) {
          toast(mt ? "当前客户端暂不支持陀螺仪，请用摇杆或点屏" : "未检测到重力传感器数据，可用摇杆或点屏瞄准");
        }
      }, 1200);
      if (!silent) toast("重力瞄准已开，按A/B开枪");
    };

    if (typeof DeviceOrientationEvent === "undefined") {
      if (!silent) toast("当前环境不支持重力感应");
      return;
    }
    if (typeof DeviceOrientationEvent.requestPermission === "function") {
      if (silent) {
        state.gyroOn = false;
        syncGyroUI();
        return;
      }
      DeviceOrientationEvent.requestPermission().then(function (res) {
        if (res === "granted") {
          startWebListen();
        } else {
          state.gyroOn = false;
          syncGyroUI();
          savePrefs();
          toast("需要允许动作与方向权限才能用重力瞄准");
        }
      }, function () {
        state.gyroOn = false;
        syncGyroUI();
        savePrefs();
        toast("重力感应权限受限，请用摇杆或点屏");
      });
    } else {
      startWebListen();
    }
  }

  function disableGyro(silent) {
    state.gyroOn = false;
    if (gyroProbeTimer) { clearTimeout(gyroProbeTimer); gyroProbeTimer = null; }
    if (gyroListening) {
      gyroListening = false;
      if (gyroMode === "xhs") {
        var mt = window.xhs && window.xhs.miniTool;
        if (mt) {
          try { if (typeof mt.stopGyroscope === "function") mt.stopGyroscope(); } catch (_) {}
          if (typeof mt.offGyroscopeChange === "function") {
            try { mt.offGyroscopeChange(onXhsGyroChange); xhsGyroCbBound = false; } catch (_) {}
          }
        }
      } else {
        window.removeEventListener("deviceorientation", onDeviceOrientation, true);
      }
    }
    gyroMode = "";
    syncGyroUI();
    savePrefs();
    if (!silent) toast("重力瞄准已关闭");
  }

  function toggleGyro() {
    if (state.gyroOn) disableGyro(false);
    else enableGyro(false);
  }

  function gameViewportRect() {
    if (!box || !box.screen) return null;
    var w = Math.max(1, Math.round(box.screen.w));
    var h = Math.max(1, Math.round(box.screen.h));
    var ga = aspectOf() || (256 / 240);
    var sa = w / h;
    var dx = 0, dy = 0, dw = w, dh = h;
    if (Math.abs(sa - ga) / ga > 0.035) {
      if (sa > ga) {
        dh = h; dw = Math.round(h * ga); dx = Math.round((w - dw) / 2);
      } else {
        dw = w; dh = Math.round(w / ga); dy = Math.round((h - dh) / 2);
      }
    }
    return { w: w, h: h, dx: dx, dy: dy, dw: dw, dh: dh };
  }

  function screenToNorm(ev) {
    if (!canvas) return null;
    var vp = gameViewportRect();
    if (!vp) return null;
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    var px, py;
    if (document.body.classList.contains("is-turn")) {
      px = ((ev.clientY - rect.top) / rect.height) * vp.w;
      py = ((rect.right - ev.clientX) / rect.width) * vp.h;
    } else {
      px = ((ev.clientX - rect.left) / rect.width) * vp.w;
      py = ((ev.clientY - rect.top) / rect.height) * vp.h;
    }
    var nx = Math.max(0, Math.min(1, (px - vp.dx) / (vp.dw || 1)));
    var ny = Math.max(0, Math.min(1, (py - vp.dy) / (vp.dh || 1)));
    return { nx: nx, ny: ny, px: vp.dx + nx * vp.dw, py: vp.dy + ny * vp.dh };
  }

  function syncZapperScreen() {
    if (!canvas) return;
    var hasZapper = !!(core && typeof core.zapper === "function");
    canvas.style.pointerEvents = hasZapper ? "auto" : "none";
    syncGyroUI();
    if (hasZapper && core && typeof core.getAim === "function") {
      try { lastShotSeq = core.getAim().shotSeq || 0; } catch (_) {}
    }
    if (hasZapper && state.gyroOn && !gyroListening) {
      enableGyro(true);
    }
    if (!hasZapper || canvas.dataset.zapperBound) return;
    canvas.dataset.zapperBound = "1";

    var onScrDown = function (ev) {
      if (!core || typeof core.zapper !== "function") return;
      if (ev.cancelable) ev.preventDefault();
      coreCall("activateAudio");
      var pt = screenToNorm(ev);
      if (!pt) return;
      zapperPtr = ev.pointerId != null ? ev.pointerId : "touch";
      zapperFx = { px: pt.px, py: pt.py, at: Date.now(), until: Date.now() + 240 };
      buzz();
      try { core.zapper(pt.nx, pt.ny, true); } catch (_) {}
      syncGyroAnchorToAim();
    };
    var onScrMove = function (ev) {
      if (zapperPtr === null) return;
      if (ev.pointerId != null && ev.pointerId !== zapperPtr) return;
      if (ev.cancelable) ev.preventDefault();
      var pt = screenToNorm(ev);
      if (!pt) return;
      try {
        if (typeof core.zapperAim === "function") core.zapperAim(pt.nx, pt.ny);
      } catch (_) {}
      syncGyroAnchorToAim();
    };
    var onScrUp = function (ev) {
      if (ev.pointerId != null && zapperPtr !== null && ev.pointerId !== zapperPtr) return;
      zapperPtr = null;
      var pt = screenToNorm(ev);
      var curAim = (core && typeof core.getAim === "function") ? core.getAim() : { x: 0.5, y: 0.42 };
      try {
        core.zapper(pt ? pt.nx : curAim.x, pt ? pt.ny : curAim.y, false);
      } catch (_) {}
      syncGyroAnchorToAim();
    };

    if (window.PointerEvent) {
      canvas.addEventListener("pointerdown", onScrDown);
      canvas.addEventListener("pointermove", onScrMove);
      canvas.addEventListener("pointerup", onScrUp);
      canvas.addEventListener("pointercancel", onScrUp);
    } else {
      canvas.addEventListener("touchstart", function (ev) {
        if (ev.changedTouches && ev.changedTouches[0]) onScrDown(asPointer(ev, ev.changedTouches[0]));
      }, { passive: false });
      canvas.addEventListener("touchmove", function (ev) {
        if (ev.changedTouches && ev.changedTouches[0]) onScrMove(asPointer(ev, ev.changedTouches[0]));
      }, { passive: false });
      canvas.addEventListener("touchend", function (ev) {
        if (ev.changedTouches && ev.changedTouches[0]) onScrUp(asPointer(ev, ev.changedTouches[0]));
      });
      canvas.addEventListener("touchcancel", function (ev) {
        if (ev.changedTouches && ev.changedTouches[0]) onScrUp(asPointer(ev, ev.changedTouches[0]));
      });
    }
  }

  function drawZapperCrosshair() {
    if (!core || typeof core.zapper !== "function" || !ctx) return;
    var vp = gameViewportRect();
    if (!vp) return;
    var aim = (typeof core.getAim === "function") ? core.getAim() : { x: 0.5, y: 0.42, firing: false, shotSeq: 0 };
    var cx = vp.dx + aim.x * vp.dw;
    var cy = vp.dy + aim.y * vp.dh;

    if (aim.shotSeq && aim.shotSeq !== lastShotSeq) {
      lastShotSeq = aim.shotSeq;
      zapperFx = { px: cx, py: cy, at: Date.now(), until: Date.now() + 240 };
    }

    var scrRadius = state.fullscreen ? 0 : 14;
    ctx.save();
    ctx.beginPath();
    if (scrRadius > 0 && typeof ctx.roundRect === "function") {
      ctx.roundRect(0, 0, vp.w, vp.h, scrRadius);
    } else {
      M.roundRectPath(ctx, 0, 0, vp.w, vp.h, scrRadius);
    }
    ctx.clip();

    // 1. 常驻狙击十字准星（黑描边 + 高亮内线 + 红心点，蓝天/草地/黑屏全高对比可见）
    var r = Math.max(9, Math.round(Math.min(vp.dw, vp.dh) * 0.044));
    var gap = 4;
    var arm = r + 6;
    var strokeCross = function (color, lw) {
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.moveTo(cx - arm, cy);
      ctx.lineTo(cx - gap, cy);
      ctx.moveTo(cx + gap, cy);
      ctx.lineTo(cx + arm, cy);
      ctx.moveTo(cx, cy - arm);
      ctx.lineTo(cx, cy - gap);
      ctx.moveTo(cx, cy + gap);
      ctx.lineTo(cx, cy + arm);
      ctx.stroke();
    };
    ctx.lineCap = "round";
    strokeCross("rgba(0, 0, 0, 0.78)", 3.2);
    strokeCross(aim.firing ? "#ff4d4f" : "#ffffff", 1.6);

    ctx.beginPath();
    ctx.arc(cx, cy, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = "#ff2d20";
    ctx.fill();
    ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // 2. 开枪瞬间后坐力扩散脉冲环
    if (zapperFx) {
      var now = Date.now();
      if (now < zapperFx.until) {
        var prog = (now - zapperFx.at) / 240;
        var alpha = Math.max(0, 1 - prog);
        var fxR = r + 2 + prog * 14;
        ctx.strokeStyle = "rgba(255, 59, 48, " + alpha.toFixed(2) + ")";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(zapperFx.px, zapperFx.py, fxR, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        zapperFx = null;
      }
    }
    ctx.restore();
  }

  var inlineCoreReady = false;
  var MODAL_PAUSE_IDS = ["set-sheet", "save-sheet", "cheats-sheet", "cheat-guide-sheet", "card-sheet", "quick", "reset-confirm-sheet", "xhs-series-sheet"];

  function isAnyModalOpen() {
    for (var i = 0; i < MODAL_PAUSE_IDS.length; i++) {
      var el = $(MODAL_PAUSE_IDS[i]);
      if (el && !el.hidden) return true;
    }
    return false;
  }

  var lastPainted = false;

  function frameDraw() {
    try { pollGamepad(); } catch (_) {}
    var advanced = true;
    if (!rewardInFlight && (recorder || !isAnyModalOpen()) && inlineCoreReady && window.HANDHELD_INLINE && core && typeof core.tick === "function") {
      try { advanced = core.tick() !== false; } catch (err0) { advanced = true; }
    }
    var src = null;
    try { src = core && core.source && core.source(); } catch (err) { src = null; }
    var picChanged = false;
    if (src && src.width && src !== picture) { picture = src; picChanged = true; }
    if (!box) resize();
    if (advanced || picChanged || !lastPainted) {
      try { paintFrame(); lastPainted = true; } catch (err) { /* 一帧失败不能把循环停掉 */ }
    }
    try { drawZapperCrosshair(); } catch (_) {}
    if (recorder && state.recMode === "full" && recCompCanvas) {
      try { composeFullCanvas(1, recCompCanvas); } catch (err2) {}
    }
    if (hookListeners.frame && hookListeners.frame.length && !rewardInFlight && !isAnyModalOpen()) {
      emitHook("frame", null);
    }
    requestAnimationFrame(frameDraw);
  }

  function paintFrame() {
    P.paint(ctx, {
      cfg: currentCfg(),
      box: box,
      game: picture,
      filter: state.filter || "raw",
      skinImage: skinImage(box.file),
      held: state.held,
      status: core ? "等待画面" : "正在打开游戏"
    }, pressed, stickDraw());
  }

  function applyLook() {
    applyBodyFill();
    var i;
    for (i = 0; i < LOOKS.length; i++) document.body.classList.remove(LOOKS[i]);
    document.body.classList.remove("look-blackgold", "look-fc20");
    document.body.classList.add(activeLookId());
    if (box && box.customLand) paintLandDeck();
  }


  var recorder = null, recChunks = [], recStartAt = 0, recTimer = null, recBytes = 0, recBtn = null;
  var recBusy = false, recCurrentStream = null, recCaptureStream = null;

  function cleanupMediaStream() {
    if (recCurrentStream) {
      try {
        recCurrentStream.getTracks().forEach(function (t) {
          if (t && t.kind === "video") {
            try { t.stop(); } catch (_) {}
          }
        });
      } catch (_) {}
      recCurrentStream = null;
    }
    if (recCaptureStream) {
      try {
        recCaptureStream.getTracks().forEach(function (t) {
          if (t && t.kind === "video") {
            try { t.stop(); } catch (_) {}
          }
        });
      } catch (_) {}
      recCaptureStream = null;
    }
    // 录屏结束立即拆除独立分流目标与保活振荡器，释放 iOS 音频采集会话，避免返回后持续卡顿
    detachRecordingAudio();
  }

  function recMime() {
    var list = [
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/mp4;codecs=avc1.640028,mp4a.40.2",
      "video/mp4;codecs=avc1,mp4a.40.2",
      "video/mp4",
      "video/webm;codecs=vp8,opus",
      "video/webm"
    ];
    var i;
    if (!window.MediaRecorder || typeof window.MediaRecorder.isTypeSupported !== "function") return "";
    for (i = 0; i < list.length; i++) if (window.MediaRecorder.isTypeSupported(list[i])) return list[i];
    return "";
  }

  function downloadBlob(blob, name) {
    var objUrl = "";
    try {
      objUrl = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = objUrl;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast("已保存 " + name);
    } catch (err) {
      toast("存不下来");
    } finally {
      if (objUrl) {
        setTimeout(function () {
          try { URL.revokeObjectURL(objUrl); } catch (_) {}
        }, 10000);
      }
    }
  }

  var lastTempVideoPath = "";

  function cleanupTempFile(mt, filePath) {
    if (!filePath) return;
    try {
      if (mt && typeof mt.removeTempFile === "function") {
        Promise.resolve(mt.removeTempFile({ filePath: filePath })).catch(function () {});
        return;
      }
      if (mt && typeof mt.removeSavedFile === "function") {
        Promise.resolve(mt.removeSavedFile({ filePath: filePath })).catch(function () {});
        return;
      }
      var xhsApi = window.xhs;
      if (xhsApi && typeof xhsApi.getFileSystemManager === "function") {
        var fs = xhsApi.getFileSystemManager();
        if (fs && typeof fs.unlink === "function") {
          fs.unlink({ filePath: filePath, fail: function () {} });
        }
      }
    } catch (_) {}
  }

  function writeTempFile(mt, dataUrl, suffix) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var ok = function (r) { if (!done) { done = true; resolve(r); } };
      var fail = function (e) { if (!done) { done = true; reject(e); } };
      try {
        var sfx = suffix || ".mp4";
        var req = { data: dataUrl, fileType: sfx, suffix: sfx, success: ok, fail: fail };
        var ret = mt.writeTempFile(req);
        if (ret && typeof ret.then === "function") ret.then(ok, fail);
      } catch (err) { fail(err); }
    });
  }

  function publishVideo(blob, secs) {
    recBusy = true;
    recLabel("处理中…", false);
    var mt = window.xhs && window.xhs.miniTool;
    var cfg = window.GGEMU_CONFIG || {};
    var gameLabel = cfg.gameName || cfg.title || "掌机游戏";
    var finish = function (msg) {
      recBusy = false;
      recLabel("录制", false);
      if (msg) toast(msg);
    };
    if (!mt || typeof mt.writeTempFile !== "function" || typeof mt.postNote !== "function") {
      finish("录好了 " + secs + " 秒");
      downloadBlob(blob, gameLabel + "-" + secs + "s.webm");
      return;
    }
    if (lastTempVideoPath) {
      cleanupTempFile(mt, lastTempVideoPath);
      lastTempVideoPath = "";
    }
    var title = String(cfg.shareTitle || (gameLabel + "还是当年的味，玩过吗")).slice(0, 20);
    var content = String(cfg.shareContent || (
      "翻出当年玩《" + gameLabel + "》的手感，点开瞬间就回到放学抢手柄的时候了。\n\n" +
      "原版关卡和配乐都在手机上跑起来了，实录这段 " + secs + " 秒操作给你看看节奏感！\n\n" +
      "你们当年卡在《" + gameLabel + "》第几关？评论区聊聊！\n\n" +
      "#小红书小工具 #怀旧游戏 #经典游戏 #童年回忆 #复古掌机 #Alex游戏百宝箱"
    )).slice(0, 1000);
    toast("正在生成视频…");
    var fr = new FileReader();
    fr.onerror = function () {
      finish("视频读取失败");
    };
    fr.onloadend = function () {
      if (!fr.result) {
        finish("视频转码失败");
        return;
      }
      var writtenPath = "";
      var videoSuffix = (blob && blob.type && blob.type.indexOf("webm") >= 0 && blob.type.indexOf("mp4") < 0) ? ".webm" : ".mp4";
      writeTempFile(mt, fr.result, videoSuffix).then(function (r) {
        writtenPath = (r && (r.filePath || r.tempFilePath)) || "";
        if (!writtenPath) throw new Error("没有拿到视频文件");
        lastTempVideoPath = writtenPath;
        return new Promise(function (resolve, reject) {
          var done = false;
          var ok = function (res) { if (!done) { done = true; resolve(res); } };
          var fail = function (err) { if (!done) { done = true; reject(err); } };
          try {
            var ret = mt.postNote({
              title: title,
              content: content,
              pageType: "video_publish",
              mediaInfo: { video_resources: { video_url: writtenPath } },
              success: ok,
              fail: fail
            });
            if (ret && typeof ret.then === "function") ret.then(ok, fail);
            else if (!ret) ok();
          } catch (err) {
            fail(err);
          }
        });
      }).then(function () {
        finish("即将打开发布页");
        needAudioReviveAfterNote = true;
        scheduleAudioRevive();
        var p = writtenPath;
        setTimeout(function () {
          cleanupTempFile(mt, p);
          if (lastTempVideoPath === p) lastTempVideoPath = "";
        }, 15000);
      }, function (err) {
        console.error(err);
        if (writtenPath) {
          cleanupTempFile(mt, writtenPath);
          if (lastTempVideoPath === writtenPath) lastTempVideoPath = "";
        }
        finish("发布失败：" + ((err && (err.errMsg || err.message)) || "写入超时"));
        needAudioReviveAfterNote = true;
        scheduleAudioRevive();
      });
    };
    fr.readAsDataURL(blob);
  }

  var recFallbackTimer = null;

  function stopRecord() {
    if (recTimer) { clearTimeout(recTimer); recTimer = null; }
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.stop();
      } catch (_) {}
      if (!recFallbackTimer) {
        recFallbackTimer = setTimeout(function () {
          recFallbackTimer = null;
          if (recorder && typeof recorder._finalizeFallback === "function") {
            recorder._finalizeFallback();
          }
        }, 1600);
      }
    }
  }

  function recLabel(text, on) {
    if (recBtn) {
      recBtn.textContent = text;
      recBtn.classList.toggle("is-on", !!on);
    }
    syncFsMenuState();
  }

  function toggleRecord(btn) {
    if (btn) recBtn = btn;
    if (recBusy) {
      toast("视频处理中，请稍候");
      return;
    }
    if (recorder) { stopRecord(); return; }
    if (!canvas || !canvas.captureStream || !window.MediaRecorder) {
      toast("这个容器不支持录屏");
      return;
    }
    try {
      cleanupMediaStream();
      var mime = recMime();
      var isFull = state.recMode === "full";
      var opts = { videoBitsPerSecond: isFull ? 1600000 : 1100000, audioBitsPerSecond: 96000 };
      if (mime) opts.mimeType = mime;
      recChunks = [];
      recBytes = 0;
      var targetCv = canvas;
      if (isFull) {
        recCompCanvas = composeFullCanvas(1, recCompCanvas);
        targetCv = recCompCanvas;
      }
      var capStream = targetCv.captureStream(30);
      recCaptureStream = capStream;
      var videoTrack = capStream.getVideoTracks ? capStream.getVideoTracks()[0] : null;
      if (!videoTrack) {
        toast("无法获取画面流");
        return;
      }
      var stream = capStream;
      var audioHostStream = (typeof MediaStream === "function") ? new MediaStream() : capStream;
      attachInternalAudioTrack(audioHostStream);
      var audioTrack = audioHostStream !== capStream && audioHostStream.getAudioTracks ? audioHostStream.getAudioTracks()[0] : null;
      if (audioTrack && audioTrack.readyState === "live") {
        if (typeof MediaStream === "function") {
          try {
            stream = new MediaStream([videoTrack, audioTrack]);
          } catch (_) {
            try { capStream.addTrack(audioTrack); } catch (_2) {}
          }
        } else if (typeof capStream.addTrack === "function") {
          try { capStream.addTrack(audioTrack); } catch (_) {}
        }
      }
      recCurrentStream = stream;
      try {
        recorder = new MediaRecorder(stream, opts);
      } catch (_) {
        recorder = new MediaRecorder(stream);
      }
      recorder.ondataavailable = function (ev) {
        if (ev.data && ev.data.size) { recChunks.push(ev.data); recBytes += ev.data.size; }
        if (recBytes > 33554432) { toast("画面太复杂，提前收尾"); stopRecord(); }
      };
      var finalizeRecord = function () {
        if (!recorder) return;
        var curRec = recorder;
        recorder = null;
        if (recTimer) { clearTimeout(recTimer); recTimer = null; }
        if (recFallbackTimer) { clearTimeout(recFallbackTimer); recFallbackTimer = null; }
        cleanupMediaStream();
        var secs = Math.max(1, Math.round((Date.now() - recStartAt) / 1000));
        var blob = new Blob(recChunks, { type: (curRec && curRec.mimeType || mime || "video/webm").split(";")[0] });
        if (!blob.size) {
          recBusy = false;
          recLabel("录制", false);
          toast("没录到画面");
          return;
        }
        publishVideo(blob, secs);
      };
      recorder._finalizeFallback = finalizeRecord;
      recorder.onstop = finalizeRecord;
      var actualMime = (recorder && recorder.mimeType) || mime || "";
      if (actualMime.indexOf("mp4") >= 0 || !actualMime) {
        recorder.start();
      } else {
        recorder.start(500);
      }
      recStartAt = Date.now();
      recTimer = setTimeout(stopRecord, 59000);
      recLabel("录制中", true);
      toast((isFull ? "开始整机录屏" : "开始游戏录屏") + "，最长 59 秒");
      var tick = function () {
        if (!recorder) return;
        var left = Math.max(0, 59 - Math.floor((Date.now() - recStartAt) / 1000));
        recLabel("录制 " + left + "s", true);
        setTimeout(tick, 1000);
      };
      setTimeout(tick, 1000);
    } catch (err) {
      recorder = null;
      recBusy = false;
      cleanupMediaStream();
      recLabel("录制", false);
      toast("录屏没起来");
    }
  }

  var SLOT_N = 3;

  function romId() {
    var c = window.GGEMU_CONFIG;
    return (c && (c.romId || c.title || c.gameId)) || "handheld-preview";
  }

  function compressState(raw) {
    try {
      if (window.LZString && typeof window.LZString.compressToBase64 === "function") {
        return { z: 1, data: window.LZString.compressToBase64(raw) };
      }
    } catch (err) {}
    return { z: 0, data: raw };
  }

  function decompressState(obj) {
    if (!obj) return "";
    if (obj.z) {
      try { return window.LZString.decompressFromBase64(obj.data) || ""; } catch (err) { return ""; }
    }
    return obj.data || "";
  }

  function readSlot(n) {
    var raw;
    try { raw = localStorage.getItem(slotKey(n)); } catch (err) { raw = ""; }
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (err) { return { v: 2, z: 0, data: raw, t: 0 }; }
  }

  function slotKey(n) { return "ggemu_slot_" + romId() + "_" + n; }
  function slotMetaKey() { return "ggemu_slots_" + romId(); }

  function slotMeta() {
    var raw;
    try { raw = localStorage.getItem(slotMetaKey()); } catch (err) { raw = ""; }
    if (!raw) return {};
    try { return JSON.parse(raw) || {}; } catch (err) { return {}; }
  }

  function stamp(ts) {
    var d = new Date(ts);
    var p = function (v) { return (v < 10 ? "0" : "") + v; };
    return p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function renderSlots() {
    var meta = slotMeta();
    var rows = document.querySelectorAll("#save-sheet .slot");
    var i;
    for (i = 0; i < rows.length; i++) {
      var n = rows[i].getAttribute("data-slot");
      var info = meta[n];
      var m = rows[i].querySelector(".slot-meta");
      if (m) m.textContent = info && info.t ? "保存于 " + stamp(info.t) : "空";
      var has = !!(info && info.t);
      var load = rows[i].querySelector('[data-tool="load' + n + '"]');
      var exp = rows[i].querySelector('[data-tool="exp' + n + '"]');
      if (load) load.hidden = !has;
      if (exp) exp.hidden = !has;
      var sv = rows[i].querySelector('[data-tool="save' + n + '"]');
      if (sv) sv.textContent = has ? "覆盖" : "存档";
    }
  }

  function saveSlot(n) {
    if (!core || typeof core.exportState !== "function") { toast("游戏还没准备好"); return; }
    var data;
    try { data = core.exportState(); } catch (err) { toast("存档失败"); return; }
    if (!data) { toast("这台机器暂时存不了档"); return; }
    var meta = slotMeta();
    var packed = compressState(typeof data === "string" ? data : JSON.stringify(data));
    var now = Date.now();
    try {
      localStorage.setItem(slotKey(n), JSON.stringify({ v: 2, z: packed.z, core: romId(), romId: romId(), t: now, data: packed.data }));
      meta[n] = { t: now };
      localStorage.setItem(slotMetaKey(), JSON.stringify(meta));
    } catch (err2) { toast("存储空间不足"); return; }
    renderSlots();
    highlightSaveBrandCard();
    armCloseRetention();
    emitHook("saveSuccess", { slot: n, romId: romId(), playSec: getPlaySec() });
    toast("已存入存档 " + n);
  }

  function loadSlot(n) {
    var obj = readSlot(n);
    if (!obj) { toast("存档 " + n + " 是空的"); return; }
    var raw = decompressState(obj);
    if (!raw) { toast("这份存档读不了"); return; }
    if (!core || typeof core.importState !== "function") { toast("游戏还没准备好"); return; }
    try { core.importState(raw); } catch (err2) { toast("这份存档读不了"); return; }
    if (core.activateAudio) { try { core.activateAudio(); } catch (e0) {} }
    if ($("save-sheet")) $("save-sheet").hidden = true;
    toast("已读取存档 " + n);
  }

  var settingsLayoutDone = false;

  function makePromoBar(id, title, desc, btnText, isFollow, onClickFn) {
    var bar = $(id);
    if (!bar) {
      bar = document.createElement("div");
      bar.id = id;
      bar.className = "hh-promo-bar";
    }
    var followed = isFollow && isAuthorFollowed();
    var sheenCls = followed ? "" : " has-sheen";
    bar.innerHTML =
      '<div class="hh-pb-info">' +
        '<div class="hh-pb-t"></div>' +
        '<div class="hh-pb-d"></div>' +
      '</div>' +
      '<button type="button" class="hh-pb-btn' + sheenCls + '"></button>';
    var tEl = bar.querySelector(".hh-pb-t");
    var dEl = bar.querySelector(".hh-pb-d");
    var bEl = bar.querySelector(".hh-pb-btn");
    if (tEl) tEl.textContent = title;
    if (dEl) dEl.textContent = desc;
    if (bEl) {
      bEl.textContent = followed ? "已关注" : btnText;
      bEl.onclick = function (ev) {
        ev.stopPropagation();
        if (typeof onClickFn === "function") onClickFn();
      };
    }
    return bar;
  }

  function renderSettingsPromoBar() {
    var commonBar = $("hh-set-promo-bar");
    if (!commonBar) return;
    var followAction = function () {
      showMenuGuideBubble("关注 Alex 游戏百宝箱", "点右上角「···」，在作者旁点「关注」", true);
    };
    var followed = isAuthorFollowed();
    if (rewardAvailableCache) {
      commonBar.className = "hh-support-pair";
      commonBar.innerHTML =
        '<button type="button" class="hh-sp-btn" id="hh-sp-follow">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>' +
          '<span>' + (followed ? "已关注" : "关注百宝箱") + '</span>' +
        '</button>' +
        '<button type="button" class="hh-sp-btn is-pri has-sheen" id="hh-sp-reward">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>' +
          '<span>赞赏支持</span>' +
        '</button>';
      var fb = commonBar.querySelector("#hh-sp-follow");
      if (fb) fb.onclick = function (ev) { ev.stopPropagation(); followAction(); };
      var rb = commonBar.querySelector("#hh-sp-reward");
      if (rb) rb.onclick = function (ev) { ev.stopPropagation(); triggerRewardAuthor(); };
    } else {
      commonBar.className = "hh-promo-bar";
      makePromoBar(
        "hh-set-promo-bar",
        "Alex 游戏百宝箱",
        "290+ 款经典掌机，点开直接玩",
        "关注百宝箱",
        true,
        followAction
      );
    }
  }

  function switchSettingsTab(tab) {
    var want = tab === "more" ? "more" : "common";
    var cPane = $("hh-set-tab-common");
    var mPane = $("hh-set-tab-more");
    if (cPane) cPane.hidden = want !== "common";
    if (mPane) mPane.hidden = want !== "more";
    var tabs = document.querySelectorAll("#hh-set-tabs button");
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle("is-on", tabs[i].getAttribute("data-set-tab") === want);
    }
    if (want === "common") syncActionRowLastClass();
  }

  function upgradeSettingsLayout() {
    var panel = document.querySelector("#set-sheet .panel");
    if (!panel) return;
    if (settingsLayoutDone && $("hh-set-tabs")) return;
    var head = panel.querySelector(".panel-h");
    if (!head) return;

    injectBrandGuideStyles();
    settingsLayoutDone = true;

    var tabs = document.createElement("div");
    tabs.id = "hh-set-tabs";
    tabs.innerHTML =
      '<button type="button" data-set-tab="common" class="is-on">常用</button>' +
      '<button type="button" data-set-tab="more">更多</button>';
    tabs.addEventListener("click", function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest("[data-set-tab]") : null;
      if (!b) return;
      switchSettingsTab(b.getAttribute("data-set-tab"));
    });

    var commonPane = document.createElement("div");
    commonPane.id = "hh-set-tab-common";

    var morePane = document.createElement("div");
    morePane.id = "hh-set-tab-more";
    morePane.hidden = true;

    // 1. 常用 - 快捷动作栏（全屏 / 攻略 / 截图）
    var actions = document.createElement("div");
    actions.className = "hh-set-actions";
    var fsBtn = panel.querySelector('[data-tool="fullscreen-mode"]');
    var chBtn = panel.querySelector('[data-tool="open-cheats"]');
    var shBtn = panel.querySelector('[data-tool="shot"]');
    if (fsBtn) {
      fsBtn.className = "hh-act-btn";
      fsBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg><span>全屏</span>';
      actions.appendChild(fsBtn);
    }
    if (chBtn) {
      chBtn.className = "hh-act-btn is-accent";
      chBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg><span>攻略</span>';
      actions.appendChild(chBtn);
    }
    if (shBtn) {
      shBtn.className = "hh-act-btn";
      shBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg><span>截图</span>';
      actions.appendChild(shBtn);
    }
    if (actions.children.length) commonPane.appendChild(actions);

    // 2. 常用 - 单行操控卡（方向操控）
    var commonGroup = document.createElement("div");
    commonGroup.className = "hh-set-group";
    var padSeg = $("pad-seg");
    if (padSeg) {
      var padRow = document.createElement("div");
      padRow.className = "hh-set-row";
      var padLbl = document.createElement("span");
      padLbl.className = "hh-row-lbl";
      padLbl.textContent = "方向操控";
      padRow.appendChild(padLbl);
      padRow.appendChild(padSeg);
      commonGroup.appendChild(padRow);
    }
    if (commonGroup.children.length) commonPane.appendChild(commonGroup);

    // 3. 常用 - 纪念外壳挂点（由 reward-moments.js 挂载 #hh-bonus-looks-box）
    var looksSlot = document.createElement("div");
    looksSlot.id = "hh-set-common-looks";
    commonPane.appendChild(looksSlot);

    // 4. 常用 - 关注 + 赞赏同行双键（端内未开赞赏时为单行关注轻条）
    var commonPromo = document.createElement("div");
    commonPromo.id = "hh-set-promo-bar";
    commonPromo.className = "hh-promo-bar";
    commonPane.appendChild(commonPromo);

    // 5. 常用 - 低调复位键
    var resetBtn = panel.querySelector('[data-tool="reset"]');
    if (resetBtn) {
      var foot = document.createElement("div");
      foot.className = "hh-set-foot";
      foot.appendChild(resetBtn);
      commonPane.appendChild(foot);
    }

    // 6. 更多 - 画面与录屏组
    var moreLbl = document.createElement("div");
    moreLbl.className = "hh-sec-lbl";
    moreLbl.textContent = "画面与录屏";
    morePane.appendChild(moreLbl);

    var moreGroup = document.createElement("div");
    moreGroup.className = "hh-set-group";
    var filterSeg = $("filter-seg");
    if (filterSeg) {
      var fRow = document.createElement("div");
      fRow.className = "hh-set-row is-stack";
      var fLbl = document.createElement("div");
      fLbl.className = "hh-row-lbl";
      fLbl.textContent = "画面滤镜";
      fRow.appendChild(fLbl);
      fRow.appendChild(filterSeg);
      moreGroup.appendChild(fRow);
    }
    var recSeg = $("rec-seg");
    if (recSeg) {
      var rRow = document.createElement("div");
      rRow.className = "hh-set-row";
      var rLbl = document.createElement("span");
      rLbl.className = "hh-row-lbl";
      rLbl.textContent = "录屏范围";
      rRow.appendChild(rLbl);
      rRow.appendChild(recSeg);
      moreGroup.appendChild(rRow);
    }
    if (moreGroup.children.length) morePane.appendChild(moreGroup);

    // 7. 更多 - 声音与手感组（游戏声音 / 按键震动 / 陀螺仪）
    var soundGroup = document.createElement("div");
    soundGroup.className = "hh-set-group";
    var swSound = $("sw-sound");
    var soundRowEl = swSound && swSound.closest ? swSound.closest(".row") : null;
    if (soundRowEl) {
      var srWrap = document.createElement("div");
      srWrap.className = "hh-set-row";
      srWrap.appendChild(soundRowEl);
      soundGroup.appendChild(srWrap);
    }
    var swVib = $("sw-vibrate");
    var vibRowEl = swVib && swVib.closest ? swVib.closest(".row") : null;
    if (vibRowEl) {
      var vrWrap = document.createElement("div");
      vrWrap.className = "hh-set-row";
      vrWrap.appendChild(vibRowEl);
      soundGroup.appendChild(vrWrap);
    }
    var swGyro = $("sw-gyro");
    var gyroRowEl = swGyro && swGyro.closest ? swGyro.closest(".row") : null;
    if (gyroRowEl) {
      var grWrap = document.createElement("div");
      grWrap.className = "hh-set-row";
      grWrap.appendChild(gyroRowEl);
      soundGroup.appendChild(grWrap);
    }
    if (soundGroup.children.length) {
      var soundLbl = document.createElement("div");
      soundLbl.className = "hh-sec-lbl";
      soundLbl.textContent = "声音与手感";
      morePane.appendChild(soundLbl);
      morePane.appendChild(soundGroup);
    }

    // 清理原 panel 下残留的空 .panel-lbl / .quick-row
    var stale = panel.querySelectorAll(":scope > .panel-lbl, :scope > .quick-row");
    for (var s = 0; s < stale.length; s++) {
      stale[s].parentNode.removeChild(stale[s]);
    }
    var oldReward = $("reward-card-set");
    if (oldReward && oldReward.parentNode) oldReward.parentNode.removeChild(oldReward);

    panel.appendChild(tabs);
    panel.appendChild(commonPane);
    panel.appendChild(morePane);

    renderSettingsPromoBar();
    switchSettingsTab("common");
  }

  function syncSetSheet() {
    upgradeSettingsLayout();
    renderSettingsPromoBar();
    var seg = document.querySelectorAll("#filter-seg button");
    var i;
    for (i = 0; i < seg.length; i++) {
      seg[i].classList.toggle("is-on", seg[i].getAttribute("data-filter") === state.filter);
    }
    var pseg = document.querySelectorAll("#pad-seg button");
    for (i = 0; i < pseg.length; i++) {
      pseg[i].classList.toggle("is-on", pseg[i].getAttribute("data-pad") === state.left);
    }
    var rseg = document.querySelectorAll("#rec-seg button");
    for (i = 0; i < rseg.length; i++) {
      rseg[i].classList.toggle("is-on", rseg[i].getAttribute("data-recmode") === state.recMode);
    }
    if ($("sw-vibrate")) $("sw-vibrate").classList.toggle("is-on", state.vibrate !== false);
    if ($("sw-sound")) $("sw-sound").classList.toggle("is-on", !state.muted);
    syncGyroUI();
    syncCheatEntryVisibility();
  }

  function applyFilter() {
    if (canvas) {
      canvas.style.filter = "";
      canvas.style.webkitFilter = "";
    }
    syncSetSheet();
    if (!picture && core && typeof core.source === "function") {
      try {
        var s = core.source();
        if (s && s.width) picture = s;
      } catch (e0) {}
    }
    if (box && ctx) {
      try { paintFrame(); } catch (err) {}
    }
  }

  var CRC_TABLE = (function () {
    var t = [], c, n, k;
    for (n = 0; n < 256; n++) {
      c = n;
      for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF, i;
    for (i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function fingerprint(str) {
    var h = 0x811C9DC5, i;
    for (i = 0; i < str.length; i += 13) {
      h ^= str.charCodeAt(i);
      h = (h * 0x01000193) >>> 0;
    }
    return ("00000000" + h.toString(16)).slice(-8);
  }

  var CARD_W = 480;
  var CARD_H = 440;

  function utf8(str) {
    return new TextEncoder().encode(str);
  }

  function buildCard(obj, n) {
    var cfg = window.GGEMU_CONFIG || {};
    var payload = JSON.stringify({
      g: "ggemu",
      v: 2,
      z: obj.z ? 1 : 0,
      romId: romId(),
      core: romId(),
      t: obj.t || Date.now(),
      data: obj.data
    });
    var bytes = utf8(payload);
    var total = 12 + bytes.length;
    var rows = Math.ceil(total / (CARD_W * 3));

    var c = document.createElement("canvas");
    c.width = CARD_W;
    c.height = CARD_H + rows;
    var g = c.getContext("2d");

    g.fillStyle = "#f4f1ea";
    g.fillRect(0, 0, CARD_W, CARD_H);
    g.textAlign = "left";
    g.textBaseline = "middle";
    g.fillStyle = "#26272b";
    g.font = "800 26px PingFang SC, sans-serif";
    g.fillText("GGEMU 存档卡", 24, 42);
    g.fillStyle = "#8a8a90";
    g.font = "600 13px PingFang SC, sans-serif";
    g.fillText("存档 " + n + " · " + stamp(obj.t || Date.now()), 24, 72);

    g.fillStyle = "#26272b";
    g.font = "700 20px PingFang SC, sans-serif";
    var name = (cfg.gameName || cfg.title || "掌机样机");
    g.fillText(name.length > 20 ? name.slice(0, 20) + "…" : name, 24, 112);

    g.fillStyle = "#6f7078";
    g.font = "14px PingFang SC, sans-serif";
    g.fillText("整份进度已写进这张图的底部像素里", 24, 146);
    g.fillText("导入时选这张原图即可继续玩，勿裁剪或压缩", 24, 170);

    g.fillStyle = "#e4573d";
    g.fillRect(24, 200, CARD_W - 48, 104);
    g.fillStyle = "#ffffff";
    g.font = "700 18px PingFang SC, sans-serif";
    g.fillText("更多经典怀旧游戏", 44, 232);
    g.font = "12px PingFang SC, sans-serif";
    g.fillText("红白机 · GameBoy · GBA · 超任", 44, 262);
    g.font = "800 22px PingFang SC, sans-serif";
    g.fillText("Alex 游戏百宝箱", 44, 294);

    g.fillStyle = "#8a8a90";
    g.font = "12px PingFang SC, sans-serif";
    g.fillText("↓ 存档数据藏在下方像素条，请保存原图", 24, 336);
    g.fillText("数据 " + Math.round(bytes.length / 1024) + "KB · 指纹 " + fingerprint(payload), 24, 360);

    var imgData = g.createImageData(CARD_W, rows);
    var d = imgData.data;
    var header = new Uint8Array(12);
    header[0] = 71; header[1] = 71; header[2] = 83; header[3] = 86;
    header[4] = (bytes.length >>> 24) & 255;
    header[5] = (bytes.length >>> 16) & 255;
    header[6] = (bytes.length >>> 8) & 255;
    header[7] = bytes.length & 255;
    var crc = crc32(bytes);
    header[8] = (crc >>> 24) & 255;
    header[9] = (crc >>> 16) & 255;
    header[10] = (crc >>> 8) & 255;
    header[11] = crc & 255;

    var pos = 0;
    var totalPixels = CARD_W * rows;
    var i;
    for (i = 0; i < totalPixels; i++) {
      var b0 = pos < 12 ? header[pos] : (pos - 12 < bytes.length ? bytes[pos - 12] : 0);
      pos++;
      var b1 = pos < 12 ? header[pos] : (pos - 12 < bytes.length ? bytes[pos - 12] : 0);
      pos++;
      var b2 = pos < 12 ? header[pos] : (pos - 12 < bytes.length ? bytes[pos - 12] : 0);
      pos++;
      d[4 * i] = b0;
      d[4 * i + 1] = b1;
      d[4 * i + 2] = b2;
      d[4 * i + 3] = 255;
    }
    g.putImageData(imgData, 0, CARD_H);
    return c;
  }

  function exportCard(n) {
    var obj = readSlot(n);
    if (!obj) { toast("存档 " + n + " 是空的"); return; }
    var card;
    try { card = buildCard(obj, n); } catch (err) { toast("导出失败"); return; }
    var url = card.toDataURL("image/png");
    state.cardUrl = url;
    state.cardName = "存档卡-" + n + "-" + Date.now() + ".png";
    var img = $("card-img");
    if (img) img.src = url;
    if ($("card-sheet")) $("card-sheet").hidden = false;
    if ($("save-sheet")) $("save-sheet").hidden = true;
    toast("已生成存档卡");
  }

  function saveCardToAlbum(url, name) {
    var mt = window.xhs && window.xhs.miniTool;
    if (mt && typeof mt.saveImageToPhotosAlbum === "function" && typeof mt.writeTempFile === "function") {
      var tempImgPath = "";
      Promise.resolve(mt.writeTempFile({ data: url, suffix: ".png" })).then(function (r) {
        tempImgPath = (r && (r.filePath || r.tempFilePath)) || "";
        if (!tempImgPath) throw new Error("no-temp-file");
        return mt.saveImageToPhotosAlbum({ filePath: tempImgPath });
      }).then(function () {
        cleanupTempFile(mt, tempImgPath);
        toast("存档卡已保存到相册");
      }, function () {
        cleanupTempFile(mt, tempImgPath);
        toast("保存失败，请长按图片保存");
      });
      return;
    }
    downloadDataUrl(url, name);
  }

  function downloadDataUrl(url, name) {
    try {
      var a = document.createElement("a");
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      toast("存档卡已生成");
    } catch (err) { toast("生成失败"); }
  }

  function importCard() {
    var input = document.getElementById("card-input");
    if (!input) {
      input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.id = "card-input";
      input.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0";
      document.body.appendChild(input);
      input.addEventListener("change", function () {
        var file = input.files && input.files[0];
        input.value = "";
        if (!file) return;
        var url = URL.createObjectURL(file);
        var im = new Image();
        im.onload = function () {
          URL.revokeObjectURL(url);
          try {
            if (im.naturalWidth !== CARD_W || im.naturalHeight <= CARD_H) throw new Error("invalid");
            var cv = document.createElement("canvas");
            cv.width = im.naturalWidth;
            cv.height = im.naturalHeight;
            var g = cv.getContext("2d");
            g.drawImage(im, 0, 0);
            var px = g.getImageData(0, CARD_H, CARD_W, im.naturalHeight - CARD_H).data;
            var buf = new Uint8Array(px.length / 4 * 3);
            var i;
            for (i = 0; i < buf.length; i++) buf[i] = px[4 * Math.floor(i / 3) + i % 3];
            if (buf[0] !== 71 || buf[1] !== 71 || buf[2] !== 83 || buf[3] !== 86) throw new Error("invalid");
            var dv = new DataView(buf.buffer);
            var len = dv.getUint32(4);
            if (!len || len + 12 > buf.length) throw new Error("invalid");
            var body = buf.slice(12, 12 + len);
            if (crc32(body) !== dv.getUint32(8)) throw new Error("invalid");
            var obj = JSON.parse(new TextDecoder().decode(body));
            if (obj.g !== "ggemu" || typeof obj.data !== "string" || !obj.data) throw new Error("invalid");
            if (obj.romId && obj.romId !== romId()) { toast("这张存档卡不是这台游戏的"); return; }
            var meta = slotMeta();
            var target = 0, k;
            for (k = 1; k <= SLOT_N; k++) if (!meta[k]) { target = k; break; }
            if (!target) target = 1;
            localStorage.setItem(slotKey(target), JSON.stringify({ v: 2, z: obj.z ? 1 : 0, core: romId(), romId: romId(), t: obj.t || Date.now(), data: obj.data }));
            meta[target] = { t: obj.t || Date.now() };
            localStorage.setItem(slotMetaKey(), JSON.stringify(meta));
            renderSlots();
            toast("已导入到存档 " + target);
          } catch (err) {
            toast("这张图片不是有效的存档卡");
          }
        };
        im.onerror = function () {
          URL.revokeObjectURL(url);
          toast("这张图片读不出来");
        };
        im.src = url;
      });
    }
    input.click();
  }

  function screenshot() {
    try {
      if ($("set-sheet")) $("set-sheet").hidden = true;
      if (box && ctx) {
        try { applyFilter(); } catch (e0) {}
      }
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var fullCv = composeFullCanvas(dpr);
      var dataUrl = fullCv.toDataURL("image/png");
      var mt = window.xhs && window.xhs.miniTool;
      if (mt && typeof mt.saveImageToPhotosAlbum === "function" && typeof mt.writeTempFile === "function") {
        var tempShotPath = "";
        Promise.resolve(mt.writeTempFile({ data: dataUrl })).then(function (r) {
          tempShotPath = (r && (r.filePath || r.tempFilePath)) || "";
          if (!tempShotPath) throw new Error("no-temp-file");
          return mt.saveImageToPhotosAlbum({ filePath: tempShotPath });
        }).then(function () {
          cleanupTempFile(mt, tempShotPath);
          toast("整机截图已保存到相册");
          pulseBezelFollowChip(3000);
        }, function () {
          cleanupTempFile(mt, tempShotPath);
          toast("保存失败，请检查相册权限");
        });
        return;
      }
      var a = document.createElement("a");
      a.href = dataUrl;
      a.download = "掌机截图-" + Date.now() + ".png";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast("整机截图已保存");
    } catch (err) { toast("截图失败"); }
  }

  function bindGame() {
    installMutePatch();
    if (window.HANDHELD_INLINE) return;
    core = null;
    picture = null;
    releaseAll();
    if (!frame) return;
    frame.src = window.HANDHELD_ROOT
      ? window.HANDHELD_ROOT + "index.html"
      : "tools/" + state.game + "/index.html";
  }

  function pollCore() {
    if (window.HANDHELD_INLINE) {
      if (window.GGEMU_CORE && window.GGEMU_CORE !== core) {
        core = window.GGEMU_CORE;
        syncCoreCheats();
        syncZapperScreen();
        resize();
      }
      return;
    }
    try {
      var next = frame.contentWindow && frame.contentWindow.GGEMU_CORE;
      if (next && next !== core) {
        core = next;
        syncCoreCheats();
        syncZapperScreen();
        resize();
      }
    } catch (err) { core = null; }
  }

  function renderTools() {}

  var skinImages = {};
  function skinImage(file) {
    if (!file) return null;
    if (!skinImages[file]) {
      var im = new Image();
      im.src = (window.HANDHELD_ASSET || "../../shared/handheld/skins/") + file;
      skinImages[file] = im;
    }
    return skinImages[file];
  }

  function buzz() {
    if (state.muted || state.vibrate === false) return;
    try {
      if (window.xhsBridge && xhsBridge.vibrate) xhsBridge.vibrate("light");
    } catch (err) { /* 容器没有震动时走下面 */ }
    try { if (navigator.vibrate) navigator.vibrate(15); } catch (err2) {}
  }

  function onTool(ev) {
    var btn = ev && ev.target ? (ev.target.closest("button") || ev.target.closest("[data-tool]")) : ev;
    if (!btn || !btn.getAttribute || !btn.getAttribute("data-tool")) return;
    var id = btn.getAttribute("data-tool");
    if (id === "close") {
      $("quick").hidden = true;
      return;
    }
    if (id === "close-set") {
      if ($("set-sheet")) $("set-sheet").hidden = true;
      return;
    }
    if (id === "fullscreen-mode") {
      enterFullscreen();
      return;
    }
    if (id === "open-cheats") {
      openCheatsSheet();
      return;
    }
    if (id === "close-cheats") {
      closeCheatsSheet();
      return;
    }
    if (id === "follow-author") {
      triggerFollowOrGuide(
        "Alex 游戏百宝箱 · 200+ 经典",
        "1. 点击右上角「···」\n2. 点作者旁「关注」进主页畅玩"
      );
      return;
    }
    if (id === "close-save") {
      if ($("save-sheet")) $("save-sheet").hidden = true;
      return;
    }
    if (/^(save|load)[1-3]$/.test(id)) {
      var slot = id.slice(-1);
      var isSave = id.indexOf("save") === 0;
      requireFollowForFeature(
        "关注作者免费解锁存档功能",
        "1. 点击右上角「···」\n2. 点作者旁「关注」即可使用存档",
        function () {
          if (isSave) saveSlot(slot); else loadSlot(slot);
        }
      );
      return;
    }
    if (id === "shot") { screenshot(); return; }
    if (id === "imp") {
      requireFollowForFeature(
        "关注作者免费解锁存档导入",
        "1. 点击右上角「···」\n2. 点作者旁「关注」即可导入存档",
        function () { importCard(); }
      );
      return;
    }
    if (id === "save-card") { saveCardToAlbum(state.cardUrl, state.cardName); return; }
    if (id === "close-card") { $("card-sheet").hidden = true; return; }
    if (/^exp[1-3]$/.test(id)) {
      var expSlot = id.slice(-1);
      requireFollowForFeature(
        "关注作者免费解锁存档导出",
        "1. 点击右上角「···」\n2. 点作者旁「关注」即可导出存档",
        function () { exportCard(expSlot); }
      );
      return;
    }
    if (id === "save") {
      renderSlots();
      if ($("save-sheet")) $("save-sheet").hidden = false;
      emitHook("sheetOpen", { sheet: "save", romId: romId(), playSec: getPlaySec() });
      return;
    }
    if (id === "hold") {
      state.holdPick = !state.holdPick;
      btn.classList.toggle("is-on", state.holdPick);
      toast(state.holdPick ? "再点一个键，它会保持按住" : "按住已取消");
      $("quick").hidden = true;
      return;
    }
    if (id === "fast") {
      state.fast = !state.fast;
      coreCall("setSpeed", state.fast ? 3 : 1);
      btn.classList.toggle("is-on", state.fast);
      syncFsMenuState();
      toast(state.fast ? "3 倍速" : "原速");
      return;
    }
    if (id === "sound") {
      state.muted = !state.muted;
      if (core && typeof core.setMute === "function") { try { core.setMute(state.muted); } catch (e2) {} }
      applyMute();
      var sw = $("sw-sound");
      if (sw) sw.classList.toggle("is-on", !state.muted);
      toast(state.muted ? "已静音" : "声音开");
      return;
    }
    if (id === "record") {
      toggleRecord(btn);
      return;
    }
    if (id === "reset") {
      if (!core || typeof core.reset !== "function") {
        toast("这个游戏不支持复位");
        return;
      }
      openResetConfirm();
      return;
    }
    if (id === "fullscreen") {
      try {
        if (document.fullscreenElement) document.exitFullscreen();
        else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
        else toast("这个容器不支持全屏");
      } catch (err2) { toast("全屏没打开"); }
      if ($("quick")) $("quick").hidden = true;
      return;
    }
    if (id === "vibrate") {
      state.vibrate = state.vibrate === false;
      savePrefs();
      var swv = $("sw-vibrate");
      if (swv) swv.classList.toggle("is-on", state.vibrate !== false);
      toast(state.vibrate !== false ? "按键震动已开" : "按键震动已关");
      return;
    }
    if (id === "gyro") {
      toggleGyro();
      return;
    }
    if (id === "gyro-inv") {
      state.gyroInvY = !state.gyroInvY;
      savePrefs();
      syncGyroUI();
      toast(state.gyroInvY ? "已切换为重力上下反转" : "已恢复默认重力上下方向");
      return;
    }
    if (id === "gyro-calib") {
      calibrateGyro(false);
      return;
    }
    if (id === "settings") {
      syncSetSheet();
      switchSettingsTab("common");
      if ($("set-sheet")) $("set-sheet").hidden = false;
      emitHook("sheetOpen", { sheet: "settings", romId: romId(), playSec: getPlaySec() });
      return;
    }
    if (id === "orient-portrait") {
      setOrient("portrait");
      return;
    }
    if (id === "orient") {
      setOrient(state.view === "landscape" ? "portrait" : "landscape");
      $("quick").hidden = true;
      return;
    }
    if (id === "color") {
      state.previewLookId = "";
      state.look = (state.look + 1) % LOOKS.length;
      state.lookChosen = true;
      savePrefs();
      applyLook();
      toast("配色：" + LOOK_NAME[state.look]);
    }
  }

  function setOrient(view) {
    releaseAll();
    state.view = view === "landscape" ? "landscape" : "portrait";
    document.body.classList.toggle("is-land", state.view === "landscape");
    if ($("view")) $("view").value = state.view;
    if ($("orient")) $("orient").textContent = state.view === "landscape" ? "竖屏" : "横屏";
    var chip = $("chip-orient");
    var chipSvg = '<span class="chip-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg></span>';
    if (chip) chip.innerHTML = chipSvg + (state.view === "landscape" ? "竖屏" : "横屏");
    if ($("land-menu")) $("land-menu").hidden = true;
    if (state.gyroOn) gyroNeedCalib = true;
    resize();
  }

  var SKIN_OK = { gba: 1, snes: 1, gbc: 1 };

  function selectSkin(id) {
    if (!M.DELTA_SKINS[id] || !SKIN_OK[id]) return;
    state.skin = id;
    state.profile = id === "snes" ? "diamond" : "two";
    savePrefs();
    var nodes = document.querySelectorAll("[data-skin]");
    for (var i = 0; i < nodes.length; i++) nodes[i].classList.toggle("is-on", nodes[i].getAttribute("data-skin") === id);
    resize();
  }

  function readControls() {
    if ($("view")) state.view = $("view").value;
    if ($("profile")) state.profile = $("profile").value;
    if ($("left")) state.left = $("left").value;
    if ($("theme") && $("theme").tagName === "SELECT") state.theme = $("theme").value;
    if ($("face")) state.face = $("face").value;
    releaseAll();
    state.held = {};
    resize();
  }

  function applyGame(id) {
    var preset = GAMES[id];
    state.game = id;
    state.profile = preset.profile;
    state.left = preset.left;
    state.theme = preset.theme;
    if ($("profile")) $("profile").value = state.profile;
    if ($("left")) $("left").value = state.left;
    if ($("theme") && $("theme").tagName === "SELECT") $("theme").value = state.theme;
    $("game").value = id;
    readControls();
    bindGame();
  }

  function applyQuery() {
    var q = new URLSearchParams(location.search);
    ["view", "profile", "left", "theme", "face", "game", "skin", "filter"].forEach(function (key) {
      if (!q.get(key)) return;
      state[key] = q.get(key);
      if ($(key)) $(key).value = q.get(key);
    });
    if (q.get("recmode")) state.recMode = q.get("recmode") === "full" ? "full" : "game";
    var lk = q.get("look");
    if (lk !== null && lk !== "") {
      var idx = LOOKS.indexOf(lk);
      if (idx >= 0) state.look = idx;
      else if (/^\d+$/.test(lk)) state.look = parseInt(lk, 10) % LOOKS.length;
    }
  }

  function mount() {
    canvas = $("screen");
    try {
      ctx = canvas.getContext("2d", { colorSpace: "srgb" }) || canvas.getContext("2d");
    } catch (_) {
      ctx = canvas.getContext("2d");
    }
    landCanvas = $("land-deck");
    try {
      landCtx = landCanvas ? (landCanvas.getContext("2d", { colorSpace: "srgb" }) || landCanvas.getContext("2d")) : null;
    } catch (_) {
      landCtx = landCanvas ? landCanvas.getContext("2d") : null;
    }
    frame = $("game-frame");
    loadPrefs();
    applyQuery();
    // 平板物理横屏打开时（未通过 URL 显式指定 view）默认启用横屏，避免把竖屏掌机硬塞进扁屏
    var initVw = document.documentElement.clientWidth || window.innerWidth || 390;
    var initVh = document.documentElement.clientHeight || window.innerHeight || 700;
    lastPhysLand = initVw > initVh;
    if (!new URLSearchParams(location.search).get("view") && Math.min(initVw, initVh) >= 600 && initVw > initVh) {
      state.view = "landscape";
    }
    applyLook();
    syncSetSheet();
    renderTools();
    selectSkin(state.skin);
    setOrient(state.view);
    var deck = $("deck-controls");
    if (deck) deck.addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-tool]");
      if (!btn) return;
      onTool(btn);
    });
    if ($("quick")) $("quick").addEventListener("click", function (ev) {
      var skinBtn = ev.target.closest("[data-skin]");
      if (skinBtn) {
        selectSkin(skinBtn.getAttribute("data-skin"));
        $("quick").hidden = true;
        return;
      }
      if (ev.target === $("quick")) {
        $("quick").hidden = true;
        return;
      }
      onTool(ev);
    });
    if ($("menu-btn")) $("menu-btn").addEventListener("click", function () { $("quick").hidden = !$("quick").hidden; });
    if ($("land-menu")) $("land-menu").addEventListener("click", function () {
      var q = $("quick");
      if (q) q.hidden = false;
    });
    if (new URLSearchParams(window.location.search).get("quick") && $("quick")) {
      $("quick").hidden = false;
    }
    if ($("chip-orient")) $("chip-orient").addEventListener("click", function () {
      if (this.blur) this.blur();
      setOrient(state.view === "landscape" ? "portrait" : "landscape");
    });
    if ($("chip-gyro")) $("chip-gyro").addEventListener("click", function () {
      if (this.blur) this.blur();
      toggleGyro();
    });
    if ($("chip-calib")) $("chip-calib").addEventListener("click", function () {
      if (this.blur) this.blur();
      calibrateGyro(false);
    });
    if ($("btn-fs-gyro")) $("btn-fs-gyro").addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (this.blur) this.blur();
      toggleGyro();
    });
    if ($("btn-fs-calib")) $("btn-fs-calib").addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (this.blur) this.blur();
      calibrateGyro(false);
    });
    if ($("chip-color")) $("chip-color").addEventListener("click", function () {
      if (this.blur) this.blur();
      state.look = (state.look + 1) % LOOKS.length;
      savePrefs();
      applyLook();
      toast("配色：" + LOOK_NAME[state.look]);
    });
    var styleRow = $("styles");
    if (styleRow) styleRow.addEventListener("click", function (ev) {
      var btn = ev.target.closest("[data-skin]");
      if (!btn) return;
      selectSkin(btn.getAttribute("data-skin"));
    });
    if ($("color-btn")) $("color-btn").addEventListener("click", function () {
      state.look = (state.look + 1) % LOOKS.length;
      applyLook();
      toast("配色：" + LOOK_NAME[state.look]);
    });
    if ($("orient")) $("orient").addEventListener("click", function () {
      setOrient(state.view === "landscape" ? "portrait" : "landscape");
    });
    ["view", "profile", "left", "theme", "face"].forEach(function (id) {
      if ($(id)) $(id).addEventListener("change", readControls);
    });
    $("game").addEventListener("change", function () {
      if (window.HANDHELD_LOCK) {
        $("game").value = window.HANDHELD_LOCK;
        return;
      }
      applyGame($("game").value);
    });
    var skin = $("skin");
    var wrap = $("skin-wrap") || skin;
    if (skin) skin.draggable = false;
    bindSkinInput(wrap);
    skin.addEventListener("load", function () { resize(); applyBodyFill(); });
    skin.addEventListener("error", function () { toast("按键图没有加载出来"); });
    if (window.HANDHELD_INLINE && window.GGEMU_CORE) {
      var startInlineCore = function () {
        var initRom = window.ROM_DATA || window.ROM_B64 || window.ROM_BASE64 || window.ROM_BUFFER || null;
        core = GGEMU_CORE;
        GGEMU_CORE.boot(initRom, {
          onReady: function () { resize(); },
          toast: function (msg) { toast(msg); }
        });
        syncCoreCheats();
        syncZapperScreen();
        inlineCoreReady = true;
      };
      var hasSyncRom = !!(window.ROM_DATA || window.ROM_B64 || window.ROM_BASE64 || window.ROM_BUFFER);
      if (!hasSyncRom && window.ROM_READY && typeof window.ROM_READY.then === "function") {
        toast("正在加载游戏…");
        window.ROM_READY.then(startInlineCore, function () { toast("游戏数据加载失败"); });
      } else {
        startInlineCore();
      }
    } else if (window.HANDHELD_INLINE || window.HANDHELD_LOCK) {
      toast("游戏内核没有加载出来");
    }
    setTimeout(resize, 300);
    window.addEventListener("blur", releaseAll);
    window.addEventListener("resize", function () {
      var rvw = document.documentElement.clientWidth || window.innerWidth || 390;
      var rvh = document.documentElement.clientHeight || window.innerHeight || 700;
      var physLand = rvw > rvh;
      if (!state.fullscreen && Math.min(rvw, rvh) >= 600 && lastPhysLand !== null && physLand !== lastPhysLand) {
        lastPhysLand = physLand;
        setOrient(physLand ? "landscape" : "portrait");
        return;
      }
      lastPhysLand = physLand;
      resize();
    });
    setInterval(pollCore, 300);
    syncCoreCheats();
    mountBrandGuideCards();
    ensureKeepScreenOn();
    resize();
    bindGame();
    requestAnimationFrame(frameDraw);
    if (/selftest=1/.test(location.search)) runSelftest();
  }

  function runSelftest() {
    var errors = [];
    function cfg(extra) {
      return M.build(Object.assign({
        view: "deck", profile: "two", left: "dpad", theme: "snes", face: "letter"
      }, extra));
    }
    var two = M.layout(cfg({}), 390, 800, 256 / 240);
    var a = two.hits.filter(function (h) { return h.id === "a"; })[0];
    var b = two.hits.filter(function (h) { return h.id === "b"; })[0];
    if (Math.hypot(a.x - b.x, a.y - b.y) < 76.8) errors.push("gap");
    if (a.text !== "A" || b.text !== "B") errors.push("letter");
    var role = M.layout(cfg({ face: "role" }), 390, 800, 256 / 240);
    if (role.hits.filter(function (h) { return h.id === "a"; })[0].text !== "跳跃") errors.push("role");
    var dia = M.layout(cfg({ profile: "diamond", left: "stick" }), 390, 800, 1.5);
    if (dia.hits.filter(function (h) { return h.kind === "circle"; }).length !== 4) errors.push("diamond");
    if (!dia.hits.some(function (h) { return h.kind === "stick"; })) errors.push("stick");
    var six = M.layout(cfg({ profile: "six", left: "stick" }), 390, 800, 384 / 224);
    if (six.hits.filter(function (h) { return h.kind === "circle"; }).length !== 6) errors.push("six");
    var caps = six.hits.filter(function (h) { return h.capsule; }).map(function (h) { return h.text; });
    if (caps.join("/") !== "投币/开始") errors.push("coin");
    var one = M.layout(cfg({ profile: "single" }), 390, 800, 256 / 240);
    if (one.hits.filter(function (h) { return h.kind === "circle"; }).length !== 1) errors.push("single");
    var over = M.layout(cfg({ view: "overlay", left: "float" }), 800, 560, 256 / 240);
    if (!over.hits.some(function (h) { return h.kind === "float"; })) errors.push("float");
    if (over.hits.some(function (h) { return h.kind === "dpad" || h.kind === "stick"; })) errors.push("float-static");
    var hit = M.hitAt(two.hits, a.x, a.y);
    if (!hit || hit.id !== "a") errors.push("hit");
    var tools = document.querySelectorAll("#lab-toolbar button, #lab-toolbar-sub button").length;
    if (tools !== 6) errors.push("tools" + tools);
    document.documentElement.setAttribute("data-selftest", errors.length ? errors.join(" ") : "pass");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
