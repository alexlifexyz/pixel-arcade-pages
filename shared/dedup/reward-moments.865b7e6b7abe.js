/*
 * reward-moments.js (v2.0.0)
 * 掌机公共增长、榜单与变现底座（Common 1）：
 * 1. 保留原全部能力：极夜黑金/红白20周年限定工艺壳、5 秒临时试穿、赞赏永久解锁、#hh-bonus-looks-box
 * 2. 跨工具共享三态状态机（S0 未确认关注 / S1 已确认关注或回流老粉 / S2 已赞赏永久免打扰）
 * 3. 积极版（2/5/8 分钟）安全间隙分级引导：仅监听 HandheldHooks（saveSuccess / cheatToggle / sheetOpen），严守单 rAF 铁律
 * 4. 通用游玩时长榜（board 1，零改模拟内核）+ 设置面板 #hh-rank-social-box 战绩与打卡卡
 * 5. 纯前端离线像素锐利实机拍立得 720x960 战报 postNote + 540x420 卡带小图 postComment（含复制降级）
 * 6. 全样式零 CSS gap，高对比度暖象牙/深墨蓝配色
 */
(function () {
  "use strict";

  if (window.__HANDHELD_REWARD_MOMENTS_INIT__) return;
  window.__HANDHELD_REWARD_MOMENTS_INIT__ = true;

  // 与 shared/h5-kit/growth-orchestrator.js 完全共享跨工具三态键
  var KEY_FOLLOWED = "xhs_go_followed_v1";
  var KEY_REWARDED = "xhs_go_rewarded_v1";
  var KEY_DAYS = "xhs_go_days_v1";
  var STORAGE_SUPPORTED_KEY = "xhs_hh_reward_supported_v1";
  var STORAGE_DAILY_PREFIX = "xhs_hh_rm_day_v1_";
  var STORAGE_COOLDOWN_PREFIX = "xhs_hh_rm_cd_v1_";
  var STORAGE_SOCIAL_PREFIX = "xhs_hh_rm_social_v1_";
  var STORAGE_PLAY_PREFIX = "xhs_hh_play_v1_";

  var COOLDOWN_MS = 48 * 3600 * 1000;
  var FOLLOW_THRESHOLD_SEC = 120; // 积极版：2 分钟关注引导
  var REWARD_THRESHOLD_SEC = 300; // 积极版：5 分钟赞赏引导
  var SOCIAL_THRESHOLD_SEC = 480; // 积极版：8 分钟晒图/评论引导
  var IDLE_GAP_MS = 4000; // 停手满 4 秒视为安全间隙（不打断激战）

  var BONUS_LOOKS = [
    { id: "look-blackgold", name: "极夜黑金", swatch: "linear-gradient(135deg,#252830 50%,#c89b44 100%)" },
    { id: "look-fc20", name: "红白20周年", swatch: "linear-gradient(135deg,#ab1824 52%,#dfb96c 100%)" }
  ];

  var bannerEl = null;
  var autoHideTimer = null;
  var previewTimer = null;
  var followed = false;
  var supported = false;
  var fromReferrer = false;
  var visitDays = 1;
  var sessionShown = 0;
  var savedTodayBaseSec = 0;
  var lastSubmittedMin = 0;
  var lastMyRank = 0;
  var lastInputAt = Date.now();
  var stylesInjected = false;

  function queryParam(name) {
    try {
      if (!window.location || !window.location.search) return "";
      return new URLSearchParams(window.location.search).get(name) || "";
    } catch (_) {
      return "";
    }
  }

  var isDebugForce = queryParam("debug_reward_moment") === "1";
  var debugGrowth = queryParam("debug_growth") || "";
  if (debugGrowth !== "follow" && debugGrowth !== "reward" && debugGrowth !== "note" && debugGrowth !== "comment") {
    debugGrowth = "";
  }
  var isAnyDebug = isDebugForce || !!debugGrowth;

  function todayStr() {
    var d = new Date();
    var m = String(d.getMonth() + 1);
    var day = String(d.getDate());
    return d.getFullYear() + "-" + (m.length < 2 ? "0" + m : m) + "-" + (day.length < 2 ? "0" + day : day);
  }

  function safeGetLocal(k) {
    try { return localStorage.getItem(k); } catch (_) { return null; }
  }

  function safeSetLocal(k, v) {
    try { localStorage.setItem(k, String(v)); } catch (_) {}
  }

  function readFlag(key, legacyKey) {
    var raw = safeGetLocal(key);
    if (raw === "1" || raw === "true") return true;
    if (raw && raw.charAt(0) === "{") {
      try {
        var obj = JSON.parse(raw);
        if (obj && (obj.followed || obj.rewarded || obj.supported)) return true;
      } catch (_) {}
    }
    if (legacyKey) {
      var lraw = safeGetLocal(legacyKey);
      if (lraw === "1" || lraw === "true") return true;
      if (lraw && lraw.charAt(0) === "{") {
        try {
          var lobj = JSON.parse(lraw);
          if (lobj && (lobj.followed || lobj.rewarded || lobj.supported)) return true;
        } catch (_) {}
      }
    }
    return false;
  }

  function writeBridge(key, val) {
    if (!window.xhsBridge || typeof window.xhsBridge.setItem !== "function") return;
    try { window.xhsBridge.setItem(key, val); } catch (_) {}
  }

  function readBridgeAsync(key, cb) {
    if (!window.xhsBridge || typeof window.xhsBridge.getItemAsync !== "function") {
      cb(null);
      return;
    }
    try {
      window.xhsBridge.getItemAsync(key, function (val) { cb(val); });
    } catch (_) {
      cb(null);
    }
  }

  function getHooks() {
    return window.HandheldHooks || null;
  }

  function getRomId() {
    var h = getHooks();
    if (h && typeof h.getRomId === "function") return h.getRomId() || "game";
    var cfg = window.GGEMU_CONFIG || {};
    return cfg.id || cfg.romId || "game";
  }

  function getGameName() {
    var cfg = window.GGEMU_CONFIG || {};
    var nm = cfg.name || cfg.title || "";
    if (!nm && typeof document !== "undefined" && document.title) {
      nm = document.title.replace(/\s*[-|].*$/, "").trim();
    }
    return nm || "经典掌机";
  }

  function loadTodayPlayBase() {
    var key = STORAGE_PLAY_PREFIX + getRomId();
    try {
      var raw = safeGetLocal(key);
      if (!raw) return 0;
      var obj = JSON.parse(raw);
      if (obj && obj.day === todayStr()) return Math.max(0, Number(obj.sec) || 0);
    } catch (_) {}
    return 0;
  }

  function saveTodayPlaySec(totalSec) {
    var key = STORAGE_PLAY_PREFIX + getRomId();
    try {
      safeSetLocal(key, JSON.stringify({ day: todayStr(), sec: Math.max(0, Math.round(totalSec)) }));
    } catch (_) {}
  }

  function getSessionPlaySec() {
    var h = getHooks();
    if (h && typeof h.getPlaySec === "function") return Math.max(0, Number(h.getPlaySec()) || 0);
    return 0;
  }

  function getPlaySec() {
    var s = getSessionPlaySec();
    return Math.max(s, savedTodayBaseSec + s);
  }

  function getPlayMins() {
    var sec = getPlaySec();
    if (sec >= 15 && sec < 60) return 1;
    return Math.floor(sec / 60);
  }

  function toast(msg) {
    var h = getHooks();
    if (h && typeof h.toast === "function") h.toast(msg);
  }

  function isModuleEnabled() {
    var cfg = window.GGEMU_CONFIG || {};
    if (cfg.rewardMoments === false) return false;
    if (cfg.edition === "pro") return false;
    return true;
  }

  function isRewardReady() {
    if (isAnyDebug) return true;
    var h = getHooks();
    if (h && typeof h.isRewardAvailable === "function") {
      return !!h.isRewardAvailable();
    }
    return !!(window.HandheldReward && window.HandheldReward.isAvailable && window.HandheldReward.isAvailable());
  }

  function ensureRewardReady(cb) {
    if (isRewardReady()) {
      cb(true);
      return;
    }
    if (window.xhsBridge && typeof window.xhsBridge.canReward === "function") {
      try {
        window.xhsBridge.canReward().then(function (st) {
          cb(!!(st && st.available));
        }).catch(function () { cb(false); });
        return;
      } catch (_) {}
    }
    cb(false);
  }

  function getStage() {
    if (supported) return "S2";
    if (followed || fromReferrer || visitDays >= 3) return "S1";
    return "S0";
  }

  function canPromptBase() {
    if (isAnyDebug) return true;
    if (!isModuleEnabled()) return false;
    if (sessionShown >= 1) return false;
    var rid = getRomId();
    if (safeGetLocal(STORAGE_DAILY_PREFIX + rid) === todayStr()) return false;
    var cdRaw = Number(safeGetLocal(STORAGE_COOLDOWN_PREFIX + rid) || 0);
    if (cdRaw > 0 && Date.now() - cdRaw < COOLDOWN_MS) return false;
    return true;
  }

  function markPromptShown() {
    if (isAnyDebug) return;
    sessionShown += 1;
    safeSetLocal(STORAGE_DAILY_PREFIX + getRomId(), todayStr());
  }

  function markDismissed() {
    if (isAnyDebug) return;
    safeSetLocal(STORAGE_COOLDOWN_PREFIX + getRomId(), String(Date.now()));
  }

  function recordVisitDay() {
    var list = [];
    try {
      var raw = safeGetLocal(KEY_DAYS);
      var arr = raw ? JSON.parse(raw) : [];
      if (Array.isArray(arr)) list = arr;
    } catch (_) {}
    var td = todayStr();
    if (list.indexOf(td) === -1) list.push(td);
    if (list.length > 30) list = list.slice(list.length - 30);
    visitDays = list.length;
    safeSetLocal(KEY_DAYS, JSON.stringify(list));
    writeBridge(KEY_DAYS, list);
  }

  function markFollowed() {
    followed = true;
    safeSetLocal(KEY_FOLLOWED, "1");
    writeBridge(KEY_FOLLOWED, { followed: true, at: Date.now() });
    toast("感谢老朋友关注，已点亮怀旧馆友徽章");
  }

  function disarmCloseRetention() {
    if (!window.xhsBridge || typeof window.xhsBridge.setCloseRetentionEnabled !== "function") return;
    try { window.xhsBridge.setCloseRetentionEnabled(false).catch(function () {}); } catch (_) {}
  }

  function persistSupportedState() {
    supported = true;
    safeSetLocal(STORAGE_SUPPORTED_KEY, "1");
    safeSetLocal(KEY_REWARDED, "1");
    writeBridge(STORAGE_SUPPORTED_KEY, { supported: true, at: Date.now() });
    writeBridge(KEY_REWARDED, { rewarded: true, at: Date.now() });
    disarmCloseRetention();
  }

  function hydrateSharedState() {
    recordVisitDay();
    followed = readFlag(KEY_FOLLOWED, "ggemu_author_followed");
    if (readFlag(KEY_REWARDED, STORAGE_SUPPORTED_KEY)) {
      supported = true;
      unlockBonusLooks(false);
    }
    readBridgeAsync(KEY_FOLLOWED, function (val) {
      if (val === "1" || val === 1 || (val && val.followed)) {
        followed = true;
        safeSetLocal(KEY_FOLLOWED, "1");
      }
    });
    readBridgeAsync(KEY_REWARDED, function (val) {
      if (val === "1" || val === 1 || (val && val.rewarded)) {
        supported = true;
        safeSetLocal(KEY_REWARDED, "1");
        safeSetLocal(STORAGE_SUPPORTED_KEY, "1");
        disarmCloseRetention();
        unlockBonusLooks(false);
      }
    });
    readBridgeAsync(STORAGE_SUPPORTED_KEY, function (val) {
      if (val === "1" || val === 1 || (val && val.supported)) {
        supported = true;
        safeSetLocal(KEY_REWARDED, "1");
        safeSetLocal(STORAGE_SUPPORTED_KEY, "1");
        disarmCloseRetention();
        unlockBonusLooks(false);
      }
    });
    if (window.xhsBridge && typeof window.xhsBridge.getReferrerInfo === "function") {
      try {
        window.xhsBridge.getReferrerInfo().then(function (ref) {
          if (ref && ref.appId) fromReferrer = true;
        }).catch(function () {});
      } catch (_) {}
    }
  }

  function copyTextSync(text) {
    var str = String(text || "");
    if (!str) return Promise.resolve(false);
    try {
      var ta = document.createElement("textarea");
      ta.value = str;
      ta.setAttribute("readonly", "readonly");
      ta.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0;pointer-events:none;";
      document.body.appendChild(ta);
      ta.select();
      var copied = false;
      try { copied = !!document.execCommand("copy"); } catch (_) {}
      document.body.removeChild(ta);
      if (copied) return Promise.resolve(true);
    } catch (_) {}
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(str).then(function () { return true; }).catch(function () { return false; });
    }
    return Promise.resolve(false);
  }

  function writeTempDataUrl(mt, dataUrl, suffix) {
    return new Promise(function (resolve, reject) {
      if (!mt || typeof mt.writeTempFile !== "function") {
        reject(new Error("no-writeTempFile"));
        return;
      }
      var settled = false;
      var timer = setTimeout(function () { fail(new Error("writeTempFile-timeout")); }, 15000);
      var ok = function (res) {
        if (settled) return;
        var p = typeof res === "string"
          ? res
          : (res && (res.filePath || res.tempFilePath || res.path || (res.data && res.data.filePath)));
        if (!p) { fail(new Error("empty-temp-path")); return; }
        settled = true;
        clearTimeout(timer);
        resolve(p);
      };
      var fail = function (err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err || new Error("write-fail"));
      };
      var sfx = suffix || ".png";
      var pureB64 = (typeof dataUrl === "string" && dataUrl.indexOf(",") > 0) ? dataUrl.split(",")[1] : dataUrl;
      var tryWrite = function (payload, encodingOpt, onErr) {
        var req = { data: payload, fileType: sfx, suffix: sfx, success: ok, fail: onErr };
        if (encodingOpt) req.encoding = encodingOpt;
        try {
          var ret = mt.writeTempFile(req);
          if (ret && typeof ret.then === "function") ret.then(ok, onErr);
        } catch (ex) {
          onErr(ex);
        }
      };
      tryWrite(dataUrl, null, function () {
        tryWrite(pureB64, "base64", fail);
      });
    });
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function trimToWidth(ctx, text, maxW) {
    var s = String(text || "");
    if (ctx.measureText(s).width <= maxW) return s;
    while (s.length > 2 && ctx.measureText(s + "...").width > maxW) {
      s = s.slice(0, -1);
    }
    return s + "...";
  }

  function getLiveGameCanvas() {
    var h = getHooks();
    if (h && typeof h.getCanvas === "function") {
      try {
        var c = h.getCanvas();
        if (c && c.width > 0 && c.height > 0) return c;
      } catch (_) {}
    }
    var scr = document.getElementById("screen");
    if (scr && scr.width > 0 && scr.height > 0) return scr;
    return null;
  }

  function buildPolaroidPosterDataUrl() {
    var cv = document.createElement("canvas");
    cv.width = 720;
    cv.height = 960;
    var ctx = cv.getContext("2d");

    var bg = ctx.createLinearGradient(0, 0, 0, 960);
    bg.addColorStop(0, "#141e33");
    bg.addColorStop(1, "#0b111d");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 720, 960);

    ctx.strokeStyle = "#c89e52";
    ctx.lineWidth = 4;
    roundRect(ctx, 22, 22, 676, 916, 26);
    ctx.stroke();

    ctx.strokeStyle = "rgba(232,192,118,0.34)";
    ctx.lineWidth = 1.5;
    roundRect(ctx, 34, 34, 652, 892, 20);
    ctx.stroke();

    var gName = getGameName();
    var mins = Math.max(1, getPlayMins());

    ctx.textAlign = "center";
    ctx.fillStyle = "#e8ba66";
    ctx.font = "700 20px PingFang SC, -apple-system, sans-serif";
    ctx.fillText("ALEX RETRO ARCHIVE  ·  童年掌机实机战报", 360, 84);

    ctx.fillStyle = "#fff9ee";
    ctx.font = "800 42px PingFang SC, -apple-system, sans-serif";
    ctx.fillText(trimToWidth(ctx, "《" + gName + "》", 600), 360, 146);

    // 拍立得复古相框
    ctx.fillStyle = "#f5ecd8";
    roundRect(ctx, 64, 184, 592, 488, 18);
    ctx.fill();

    ctx.fillStyle = "#0e1524";
    roundRect(ctx, 88, 208, 544, 396, 10);
    ctx.fill();

    var src = getLiveGameCanvas();
    if (src) {
      try {
        ctx.save();
        roundRect(ctx, 88, 208, 544, 396, 10);
        ctx.clip();
        ctx.imageSmoothingEnabled = false;
        var sw = src.width;
        var sh = src.height;
        var ratio = Math.min(544 / sw, 396 / sh);
        var dw = Math.round(sw * ratio);
        var dh = Math.round(sh * ratio);
        var dx = Math.round(88 + (544 - dw) / 2);
        var dy = Math.round(208 + (396 - dh) / 2);
        ctx.drawImage(src, 0, 0, sw, sh, dx, dy, dw, dh);
        ctx.restore();
      } catch (_) {}
    }

    ctx.fillStyle = "#182132";
    ctx.font = "700 22px PingFang SC, -apple-system, sans-serif";
    ctx.fillText("重温童年 " + mins + " 分钟  ·  手感还是当年的味道", 360, 644);

    // 战绩排位条
    ctx.fillStyle = "rgba(232,192,118,0.12)";
    roundRect(ctx, 64, 706, 592, 118, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(232,192,118,0.38)";
    ctx.lineWidth = 2;
    ctx.stroke();

    var rankLabel = lastMyRank > 0 ? ("今日排位第 " + lastMyRank + " 名") : "童年重温打卡成功";
    ctx.fillStyle = "#f5ecd8";
    ctx.font = "800 36px PingFang SC, -apple-system, sans-serif";
    ctx.fillText(rankLabel, 360, 760);

    ctx.fillStyle = "#ecd3a2";
    ctx.font = "600 20px PingFang SC, -apple-system, sans-serif";
    ctx.fillText("今日已重温 " + mins + " 分钟 · 评论区来接力", 360, 800);

    ctx.fillStyle = "#f5ecd8";
    ctx.font = "800 23px PingFang SC, -apple-system, sans-serif";
    ctx.fillText("Alex 游戏百宝箱", 360, 872);

    ctx.fillStyle = "#c0b296";
    ctx.font = "600 17px PingFang SC, -apple-system, sans-serif";
    ctx.fillText("小红书搜「Alex 游戏百宝箱」畅玩 290+ 款经典", 360, 904);

    return cv.toDataURL("image/png");
  }

  function buildCommentCardDataUrl() {
    var cv = document.createElement("canvas");
    cv.width = 540;
    cv.height = 420;
    var ctx = cv.getContext("2d");

    ctx.fillStyle = "#0e1524";
    ctx.fillRect(0, 0, 540, 420);

    ctx.fillStyle = "#f5ecd8";
    roundRect(ctx, 36, 28, 468, 364, 16);
    ctx.fill();

    ctx.fillStyle = "#121d2f";
    roundRect(ctx, 56, 48, 428, 260, 10);
    ctx.fill();

    var src = getLiveGameCanvas();
    if (src) {
      try {
        ctx.save();
        roundRect(ctx, 56, 48, 428, 260, 10);
        ctx.clip();
        ctx.imageSmoothingEnabled = false;
        var ratio = Math.min(428 / src.width, 260 / src.height);
        var dw = Math.round(src.width * ratio);
        var dh = Math.round(src.height * ratio);
        ctx.drawImage(src, 0, 0, src.width, src.height, Math.round(56 + (428 - dw) / 2), Math.round(48 + (260 - dh) / 2), dw, dh);
        ctx.restore();
      } catch (_) {}
    }

    ctx.textAlign = "center";
    ctx.fillStyle = "#182132";
    ctx.font = "800 24px PingFang SC, -apple-system, sans-serif";
    ctx.fillText(trimToWidth(ctx, "《" + getGameName() + "》打卡", 440), 270, 344);

    ctx.fillStyle = "#9d252e";
    ctx.font = "700 17px PingFang SC, -apple-system, sans-serif";
    var sub = lastMyRank > 0
      ? ("今日第 " + lastMyRank + " 名 · 已重温 " + Math.max(1, getPlayMins()) + " 分钟")
      : ("已重温 " + Math.max(1, getPlayMins()) + " 分钟 · Alex 游戏百宝箱");
    ctx.fillText(sub, 270, 374);

    return cv.toDataURL("image/png");
  }

  function getShortGameName() {
    var nm = getGameName();
    return nm.length > 9 ? nm.replace(/初代\s*\d{4}$/, "").replace(/\s*\d{4}$/, "").trim() : nm;
  }

  function pickNotePreset() {
    var gName = getShortGameName();
    var mins = Math.max(1, getPlayMins());
    var rankTxt = lastMyRank > 0 ? ("排第" + lastMyRank + "名") : "重温童年";
    var fitTitle = function (tpls) {
      for (var i = 0; i < tpls.length; i++) {
        if (tpls[i].length <= 20) return tpls[i];
      }
      return tpls[tpls.length - 1].slice(0, 20);
    };
    var list = [
      {
        title: fitTitle([
          "居然在手机上玩到了《" + gName + "》",
          "手机上居然能玩《" + gName + "》",
          "居然能重温《" + gName + "》",
          "童年经典《" + gName + "》"
        ]),
        content: "今天不知不觉重温了 " + mins + " 分钟，手感还是当年的味道，评论区说说你当年卡在过哪一关？\n\n#小红书小工具 #怀旧游戏 #童年回忆"
      },
      {
        title: fitTitle([
          "在《" + gName + "》" + rankTxt,
          "重温《" + gName + "》" + mins + "分钟",
          "今天打卡《" + gName + "》"
        ]),
        content: "点开直接玩不用找模拟器，今天已经泡在《" + gName + "》里 " + mins + " 分钟了，有没有同款老玩家来接力？\n\n#小红书小工具 #复古掌机 #童年游戏"
      },
      {
        title: fitTitle([
          "谁还记得童年这款《" + gName + "》",
          "还记得童年《" + gName + "》吗",
          "重温童年《" + gName + "》"
        ]),
        content: "随手拍了一张实机画面，音乐一响回忆全回来了，你当年通关过吗？\n\n#小红书小工具 #像素童年百宝箱 #怀旧游戏"
      }
    ];
    return list[Math.floor(Math.random() * list.length)];
  }

  function pickCommentPreset() {
    var gName = getGameName();
    var mins = Math.max(1, getPlayMins());
    var rankPart = lastMyRank > 0 ? ("，今日排位第 " + lastMyRank + " 名") : "";
    var list = [
      "刚玩了 " + mins + " 分钟《" + gName + "》" + rankPart + "，童年回忆直接拉满，有没有同款老玩家？",
      "《" + gName + "》这一关太经典了，大家当年都是怎么通关的？",
      "刚在百宝箱重温《" + gName + "》，手感还是当年的味道，来接力打卡！"
    ];
    return list[Math.floor(Math.random() * list.length)];
  }

  function triggerNoteShare(preset) {
    var chosen = preset || pickNotePreset();
    var dataUrl = buildPolaroidPosterDataUrl();
    var mt = window.xhs && window.xhs.miniTool;
    if (!mt || typeof mt.postNote !== "function") {
      copyTextSync(chosen.title + "\n" + chosen.content).then(function () {
        toast("已复制战报文字，请在小红书客户端内一键发笔记");
      });
      return Promise.resolve({ ok: false, reason: "unavailable" });
    }
    toast("正在生成实机战报配图...");
    return writeTempDataUrl(mt, dataUrl, ".png").then(function (fp) {
      return new Promise(function (resolve) {
        var done = false;
        var timer = setTimeout(function () {
          if (!done) { done = true; resolve({ ok: true, timeout: true }); }
        }, 12000);
        var ok = function () {
          if (done) return;
          done = true;
          clearTimeout(timer);
          toast("已打开笔记发布页");
          resolve({ ok: true });
        };
        var fail = function () {
          if (done) return;
          done = true;
          clearTimeout(timer);
          copyTextSync(chosen.title + "\n" + chosen.content);
          toast("拉起发布页未完成，已复制文案");
          resolve({ ok: false, reason: "fail" });
        };
        try {
          var ret = mt.postNote({
            pageType: "photo_publish",
            title: String(chosen.title || "").slice(0, 20),
            content: String(chosen.content || ""),
            mediaInfo: { image_resources: [{ url: fp }] },
            success: ok,
            fail: fail
          });
          if (ret && typeof ret.then === "function") ret.then(ok, fail);
        } catch (e) {
          fail(e);
        }
      });
    }).catch(function () {
      copyTextSync(chosen.title + "\n" + chosen.content);
      toast("配图生成失败，已复制文案");
      return { ok: false, reason: "write_fail" };
    });
  }

  function triggerCommentCheckin(presetText) {
    var text = String(presetText || pickCommentPreset()).trim();
    var copyP = copyTextSync(text);
    var mt = window.xhs && window.xhs.miniTool;
    var bridge = window.xhsBridge;
    var cardUrl = buildCommentCardDataUrl();
    var prepImg = (mt && typeof mt.writeTempFile === "function")
      ? writeTempDataUrl(mt, cardUrl, ".png").catch(function () { return ""; })
      : Promise.resolve("");

    return prepImg.then(function (imgPath) {
      if (!bridge || typeof bridge.postComment !== "function") {
        return copyP.then(function () {
          toast("已复制打卡文案，前往评论区粘贴即可");
          return { ok: false, routed: false, copied: true };
        });
      }
      return bridge.canPostComment().then(function (st) {
        if (!st || !st.available) {
          return copyP.then(function () {
            toast("已复制打卡文案，前往评论区粘贴即可");
            return { ok: false, routed: false, copied: true };
          });
        }
        return bridge.postComment({
          content: text,
          imagePath: imgPath || "",
          snapshotInfo: { type: "checkin", rom: getRomId(), mins: getPlayMins() },
          saveToAlbum: false,
          timeoutMs: 4000
        }).then(function (res) {
          if (res && res.ok && res.routed !== false) {
            toast("已唤起评论区，点击发送即可打卡");
            return { ok: true, routed: true };
          }
          return copyP.then(function () {
            toast("当前非笔记入口，已复制打卡文案可去评论区粘贴");
            return { ok: false, routed: false, copied: true };
          });
        }).catch(function () {
          return copyP.then(function () {
            toast("已复制打卡文案，前往评论区粘贴即可");
            return { ok: false, routed: false, copied: true };
          });
        });
      });
    });
  }

  function reportPlayMinutes(force) {
    var mins = Math.floor(getPlaySec() / 60);
    if (mins <= 0) return Promise.resolve(null);
    if (!force && mins <= lastSubmittedMin) return Promise.resolve(null);
    lastSubmittedMin = mins;
    if (window.xhsBridge && typeof window.xhsBridge.submitScore === "function") {
      try {
        return window.xhsBridge.submitScore({ board: 1, score: mins }).catch(function () { return null; });
      } catch (_) {}
    }
    return Promise.resolve(null);
  }

  function startScoreReporter() {
    var touchTrack = function () { lastInputAt = Date.now(); };
    var wrap = document.getElementById("skin-wrap");
    if (wrap && wrap.addEventListener) {
      wrap.addEventListener("pointerdown", touchTrack, { passive: true });
      wrap.addEventListener("touchstart", touchTrack, { passive: true });
    }
    setInterval(function () {
      if (document.hidden) return;
      var curTotal = getPlaySec();
      saveTodayPlaySec(curTotal);
      reportPlayMinutes(false);
      // 挂机或停手满 4 秒且无弹窗时自动检查积极版 2/5/8 分钟触发
      var h = getHooks();
      var modalBusy = h && typeof h.isModalOpen === "function" && h.isModalOpen();
      if (!modalBusy && (Date.now() - lastInputAt >= IDLE_GAP_MS)) {
        maybeTriggerByStage("idle", null);
      }
    }, 15000);
  }

  function injectStyles() {
    if (stylesInjected) return;
    stylesInjected = true;
    var st = document.createElement("style");
    st.id = "hh-reward-moments-style";
    st.textContent =
      "#hh-rm-card{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 64px);transform:translateX(-50%) translateY(18px);width:min(358px,calc(100vw - 24px));z-index:88;background:#0e1524;color:#fff9ee;border:1.5px solid rgba(232,192,118,0.62);border-radius:16px;padding:13px 14px;box-shadow:0 16px 38px rgba(0,0,0,0.56);opacity:0;pointer-events:none;transition:opacity .22s ease,transform .22s ease;font-family:PingFang SC,-apple-system,sans-serif;}" +
      "#hh-rm-card.is-show{opacity:1;pointer-events:auto;transform:translateX(-50%) translateY(0);}" +
      "#hh-rm-card .rm-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;}" +
      "#hh-rm-card .rm-badge{display:inline-block;padding:2px 9px;border-radius:999px;background:rgba(232,192,118,0.18);border:1px solid rgba(232,192,118,0.44);color:#f3dba8;font-size:11px;font-weight:700;letter-spacing:.3px;}" +
      "#hh-rm-card .rm-close{width:26px;height:26px;border:0;border-radius:999px;background:rgba(255,255,255,0.12);color:#fff9ee;font-size:16px;line-height:26px;text-align:center;padding:0;cursor:pointer;flex-shrink:0;}" +
      "#hh-rm-card .rm-title{font-size:15px;font-weight:800;color:#fff9ee;line-height:1.35;margin-bottom:4px;}" +
      "#hh-rm-card .rm-desc{font-size:12.5px;color:#dfd4be;line-height:1.5;margin-bottom:10px;}" +
      "#hh-rm-card .rm-preview{padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid rgba(232,192,118,0.22);color:#f5ecd8;font-size:12.5px;line-height:1.45;margin-bottom:10px;}" +
      "#hh-rm-card .rm-actions{display:flex;align-items:center;}" +
      "#hh-rm-card .rm-btn-primary{flex:1;height:39px;margin-right:8px;border:0;border-radius:10px;background:#f5ecd8;color:#131d2e;font-size:13.5px;font-weight:800;cursor:pointer;}" +
      "#hh-rm-card .rm-btn-primary:active{transform:scale(0.97);}" +
      "#hh-rm-card .rm-btn-later{height:39px;padding:0 13px;border:1px solid rgba(232,192,118,0.42);border-radius:10px;background:rgba(255,255,255,0.08);color:#fff9ee;font-size:12.5px;font-weight:700;cursor:pointer;white-space:nowrap;}" +
      "#hh-rm-card .rm-sub-link{display:block;width:100%;margin-top:8px;padding:2px 0 0;border:0;background:transparent;color:#ecd3a2;font-size:12px;font-weight:600;text-align:center;cursor:pointer;}" +
      "#hh-bonus-looks-box{margin-top:10px;padding:10px 11px;border-radius:12px;background:var(--modal-surface,rgba(255,255,255,0.06));border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.14));}" +
      "#hh-bonus-looks-box{margin-top:0;margin-bottom:10px;padding:9px 11px;border-radius:14px;background:var(--modal-surface,rgba(255,255,255,0.06));border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.12));}" +
      "#hh-bonus-looks-box .bl-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:7px;}" +
      "#hh-bonus-looks-box .bl-title{font-size:13px;font-weight:600;color:var(--modal-text,#f2f2f4);}" +
      "#hh-bonus-looks-box .bl-status{font-size:11px;color:var(--modal-sub,#a8b2c4);}" +
      "#hh-bonus-looks-box .bl-row{display:flex;align-items:center;}" +
      "#hh-bonus-looks-box .bl-btn{flex:1;display:flex;align-items:center;height:34px;padding:0 10px;margin-right:8px;border-radius:9px;border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.14));background:var(--modal-bg,rgba(0,0,0,0.22));color:var(--modal-text,#f2f2f4);font-size:12px;font-weight:600;cursor:pointer;text-align:left;}" +
      "#hh-bonus-looks-box .bl-btn:last-child{margin-right:0;}" +
      "#hh-bonus-looks-box .bl-btn.is-active{border-color:var(--modal-accent,#e8473b);background:var(--modal-accent,#e8473b);color:var(--modal-accenttext,#ffffff);}" +
      "#hh-bonus-looks-box .bl-dot{width:14px;height:14px;margin-right:7px;border-radius:999px;flex-shrink:0;border:1px solid rgba(255,255,255,0.45);}" +
      "#hh-rank-social-box{margin-top:10px;margin-bottom:10px;padding:10px 11px;border-radius:12px;background:#0e1524;border:1px solid rgba(232,192,118,0.42);color:#fff9ee;}" +
      "#hh-rank-social-box .rs-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;}" +
      "#hh-rank-social-box .rs-title{font-size:12.5px;font-weight:800;color:#f5ecd8;}" +
      "#hh-rank-social-box .rs-rank{font-size:11.5px;font-weight:700;color:#ecd3a2;}" +
      "#hh-rank-social-box .rs-row{display:flex;align-items:center;}" +
      "#hh-rank-social-box .rs-btn-sec{flex:1;height:33px;margin-right:8px;border-radius:9px;border:1px solid rgba(232,192,118,0.44);background:rgba(255,255,255,0.08);color:#fff9ee;font-size:12px;font-weight:700;cursor:pointer;}" +
      "#hh-rank-social-box .rs-btn-pri{flex:1.15;height:33px;border:0;border-radius:9px;background:#f5ecd8;color:#131d2e;font-size:12px;font-weight:800;cursor:pointer;}" +
      "#hh-save-social-row{display:flex;align-items:center;margin-top:10px;}" +
      "#hh-save-social-row button{flex:1;height:34px;border-radius:10px;font-size:12px;font-weight:700;cursor:pointer;}" +
      "#hh-save-social-row .ss-sec{margin-right:8px;border:1px solid rgba(232,192,118,0.46);background:rgba(14,21,36,0.92);color:#fff9ee;}" +
      "#hh-save-social-row .ss-pri{border:0;background:#f5ecd8;color:#131d2e;}" +
      "#hh-top-social-bar{position:fixed;top:max(12px,calc(env(safe-area-inset-top,0px) + 6px));left:14px;z-index:32;display:flex;align-items:center;pointer-events:auto;}" +
      "body.is-land #hh-top-social-bar,body.is-fullscreen #hh-top-social-bar{display:none!important;}" +
      "#hh-top-social-bar .ts-pill{display:inline-flex;align-items:center;height:30px;border-radius:999px;overflow:hidden;border:1px solid rgba(255,255,255,0.24);background:rgba(16,18,28,0.44);box-shadow:inset 0 1px 0 rgba(255,255,255,0.20),0 2px 8px rgba(0,0,0,0.18);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);}" +
      "body.is-light-shell #hh-top-social-bar .ts-pill{background:rgba(255,255,255,0.58);border-color:rgba(20,26,42,0.16);box-shadow:inset 0 1px 0 rgba(255,255,255,0.88),0 2px 8px rgba(0,0,0,0.07);}" +
      "#hh-top-social-bar .ts-btn{display:inline-flex;align-items:center;justify-content:center;height:100%;padding:0 10px;border:0;background:transparent;color:rgba(255,255,255,0.94);font:600 11.5px/1 PingFang SC,-apple-system,sans-serif;white-space:nowrap;cursor:pointer;touch-action:manipulation;}" +
      "body.is-light-shell #hh-top-social-bar .ts-btn{color:#181e2e;}" +
      "#hh-top-social-bar .ts-btn svg{width:13px;height:13px;margin-right:4px;flex-shrink:0;opacity:0.9;}" +
      "#hh-top-social-bar .ts-btn:active{background:rgba(255,255,255,0.16);}" +
      "body.is-light-shell #hh-top-social-bar .ts-btn:active{background:rgba(20,26,42,0.08);}" +
      "#hh-top-social-bar .ts-sep{width:1px;height:12px;background:rgba(255,255,255,0.24);flex-shrink:0;}" +
      "body.is-light-shell #hh-top-social-bar .ts-sep{background:rgba(20,26,42,0.16);}" +
      "#hh-rank-modal{position:fixed;top:0;right:0;bottom:0;left:0;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.58);padding:0 20px;}" +
      "#hh-rank-modal .rm-panel{width:100%;max-width:320px;background:var(--modal-bg,#26272b);color:var(--modal-text,#f2f2f4);border:1px solid var(--modal-border,rgba(255,255,255,0.14));border-radius:20px;padding:15px 16px 14px;box-shadow:0 20px 44px rgba(0,0,0,0.42);font-family:PingFang SC,-apple-system,sans-serif;}" +
      "#hh-rank-modal .rm-mhead{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;}" +
      "#hh-rank-modal .rm-mtitle{font-size:16px;font-weight:700;color:var(--modal-text,#f2f2f4);}" +
      "#hh-rank-modal .rm-mclose{width:30px;height:30px;border:0;border-radius:999px;background:var(--modal-closebg,rgba(255,255,255,0.12));color:var(--modal-closetext,#f2f2f4);font-size:18px;line-height:30px;text-align:center;padding:0;cursor:pointer;}" +
      "#hh-rank-modal .rm-stat{padding:12px;margin-bottom:12px;border-radius:14px;background:var(--modal-surface,rgba(255,255,255,0.06));border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.12));text-align:center;}" +
      "#hh-rank-modal .rm-snum{font-size:22px;font-weight:800;color:var(--modal-text,#f2f2f4);margin-bottom:3px;}" +
      "#hh-rank-modal .rm-ssub{font-size:12px;color:var(--modal-sub,rgba(255,255,255,0.72));}" +
      "#hh-rank-modal .rm-mbtn-pri{width:100%;height:40px;margin-bottom:8px;border:0;border-radius:11px;background:var(--modal-accent,#e8473b);color:var(--modal-accenttext,#fff);font-size:13.5px;font-weight:700;cursor:pointer;}" +
      "#hh-rank-modal .rm-mbtn-sec{width:100%;height:38px;border:1px solid var(--modal-surfaceborder,rgba(255,255,255,0.14));border-radius:11px;background:var(--modal-surface,rgba(255,255,255,0.08));color:var(--modal-text,#f2f2f4);font-size:13px;font-weight:600;cursor:pointer;}";
    document.head.appendChild(st);
  }

  function hideBanner(isUserDismiss) {
    if (autoHideTimer) {
      clearTimeout(autoHideTimer);
      autoHideTimer = null;
    }
    if (bannerEl) bannerEl.classList.remove("is-show");
    if (isUserDismiss) markDismissed();
  }

  function renderCard(kind, customOpts, recordLimit) {
    injectStyles();
    bannerEl = document.getElementById("hh-rm-card");
    if (!bannerEl) {
      bannerEl = document.createElement("div");
      bannerEl.id = "hh-rm-card";
      bannerEl.setAttribute("role", "dialog");
      bannerEl.setAttribute("aria-label", "互动提示");
      document.body.appendChild(bannerEl);
    }

    var opts = customOpts || {};
    var mins = Math.max(1, getPlayMins());
    var gName = getGameName();
    var notePreset = null;
    var commentText = "";
    var html = "";

    if (kind === "follow") {
      html =
        '<div class="rm-head">' +
          '<span class="rm-badge">重温童年 ' + mins + ' 分钟</span>' +
          '<button type="button" class="rm-close" data-rm-close="1" aria-label="关闭">×</button>' +
        '</div>' +
        '<div class="rm-title">找到童年手感了吗</div>' +
        '<div class="rm-desc">主页收录 290+ 款经典掌机持续上新，点右上角「···」关注，下次随时直玩不迷路。</div>' +
        '<div class="rm-actions">' +
          '<button type="button" class="rm-btn-primary" data-rm-act="follow">去关注</button>' +
          '<button type="button" class="rm-btn-later" data-rm-act="followed">我已关注</button>' +
        '</div>';
    } else if (kind === "reward") {
      var badge = opts.badge || ("重温童年 " + mins + " 分钟");
      var title = opts.title || "好玩的话，请作者喝杯咖啡吧";
      var desc = opts.desc || "维护 290+ 款经典掌机不易，自愿赞赏支持后将永久点亮「极夜黑金碳纤」与「红白20周年」两款工艺限定外壳。";
      var cta = opts.cta || "投币支持";
      var later = opts.later || "继续玩";
      html =
        '<div class="rm-head">' +
          '<span class="rm-badge">' + badge + '</span>' +
          '<button type="button" class="rm-close" data-rm-close="1" aria-label="关闭">×</button>' +
        '</div>' +
        '<div class="rm-title">' + title + '</div>' +
        '<div class="rm-desc">' + desc + '</div>' +
        '<div class="rm-actions">' +
          '<button type="button" class="rm-btn-primary" data-rm-act="reward">' + cta + '</button>' +
          '<button type="button" class="rm-btn-later" data-rm-close="1">' + later + '</button>' +
        '</div>';
    } else if (kind === "note") {
      notePreset = pickNotePreset();
      html =
        '<div class="rm-head">' +
          '<span class="rm-badge">晒出实机战报</span>' +
          '<button type="button" class="rm-close" data-rm-close="1" aria-label="关闭">×</button>' +
        '</div>' +
        '<div class="rm-title">帮你拍好了《' + gName + '》战报图</div>' +
        '<div class="rm-preview">「' + notePreset.title + '」</div>' +
        '<div class="rm-actions">' +
          '<button type="button" class="rm-btn-primary" data-rm-act="note">一键发图文笔记</button>' +
          '<button type="button" class="rm-btn-later" data-rm-close="1">稍后再晒</button>' +
        '</div>';
    } else {
      commentText = pickCommentPreset();
      html =
        '<div class="rm-head">' +
          '<span class="rm-badge">老玩家打卡</span>' +
          '<button type="button" class="rm-close" data-rm-close="1" aria-label="关闭">×</button>' +
        '</div>' +
        '<div class="rm-title">去评论区打个卡吧</div>' +
        '<div class="rm-preview">「' + commentText + '」</div>' +
        '<div class="rm-actions">' +
          '<button type="button" class="rm-btn-primary" data-rm-act="comment">去评论区打卡</button>' +
          '<button type="button" class="rm-btn-later" data-rm-close="1">先不了</button>' +
        '</div>' +
        '<button type="button" class="rm-sub-link" data-rm-act="note">改发图文笔记晒图 ›</button>';
    }

    bannerEl.innerHTML = html;

    var closeBtns = bannerEl.querySelectorAll("[data-rm-close]");
    for (var i = 0; i < closeBtns.length; i++) {
      closeBtns[i].onclick = function (ev) {
        ev.stopPropagation();
        hideBanner(true);
      };
    }

    var actBtns = bannerEl.querySelectorAll("[data-rm-act]");
    for (var j = 0; j < actBtns.length; j++) {
      actBtns[j].onclick = function (ev) {
        ev.stopPropagation();
        var act = this.getAttribute("data-rm-act");
        hideBanner(false);
        var h = getHooks();
        if (act === "follow") {
          if (h && typeof h.showFollowGuide === "function") h.showFollowGuide();
        } else if (act === "followed") {
          markFollowed();
        } else if (act === "reward") {
          if (h && typeof h.triggerReward === "function") h.triggerReward();
          else if (window.HandheldReward && typeof window.HandheldReward.trigger === "function") window.HandheldReward.trigger();
        } else if (act === "note") {
          triggerNoteShare(notePreset);
        } else if (act === "comment") {
          triggerCommentCheckin(commentText);
        }
      };
    }

    if (kind === "note" || kind === "comment") {
      safeSetLocal(STORAGE_SOCIAL_PREFIX + getRomId(), kind);
    }
    if (recordLimit) markPromptShown();

    void bannerEl.offsetWidth;
    bannerEl.classList.add("is-show");
    if (autoHideTimer) clearTimeout(autoHideTimer);
    autoHideTimer = setTimeout(function () { hideBanner(false); }, 12000);
    return true;
  }

  function pickSocialKind() {
    var last = safeGetLocal(STORAGE_SOCIAL_PREFIX + getRomId()) || "";
    if (last === "note") return "comment";
    if (last === "comment") return "note";
    return Math.random() < 0.55 ? "note" : "comment";
  }

  function showMomentCard(opts) {
    if (!canPromptBase()) return false;
    ensureRewardReady(function (ok) {
      if (!ok || !canPromptBase()) return;
      renderCard("reward", opts || {}, true);
    });
    return true;
  }

  function maybeTriggerByStage(reason, rewardOpts) {
    if (!canPromptBase()) return false;
    var sec = getPlaySec();
    var st = getStage();

    // S0 未确认关注：达到 2 分钟（积极版）先引导关注
    if (st === "S0" && (sec >= FOLLOW_THRESHOLD_SEC || reason === "saveSuccess" && sec >= 60)) {
      return renderCard("follow", {}, true);
    }
    // S1 已确认关注/回流老粉，未赞赏：情绪峰值（存档/开攻略）或满 5 分钟优先引导赞赏
    if (st === "S1") {
      if (isRewardReady() && (reason === "saveSuccess" || reason === "cheatToggle" || sec >= REWARD_THRESHOLD_SEC)) {
        return renderCard("reward", rewardOpts || {}, true);
      }
      if (!isRewardReady() && sec >= FOLLOW_THRESHOLD_SEC) {
        return renderCard(pickSocialKind(), {}, true);
      }
    }
    // S2 已赞赏永久免打扰赞赏弹窗，或长玩满 8 分钟穿插预制图文/评论打卡
    if (sec >= SOCIAL_THRESHOLD_SEC || (st === "S2" && (reason === "saveSuccess" || reason === "cheatToggle" || sec >= REWARD_THRESHOLD_SEC))) {
      return renderCard(pickSocialKind(), {}, true);
    }
    return false;
  }

  function unlockBonusLooks(autoApplyFirst) {
    var h = getHooks();
    if (!h || typeof h.unlockBonusLook !== "function") return;
    for (var i = 0; i < BONUS_LOOKS.length; i++) {
      h.unlockBonusLook(BONUS_LOOKS[i].id, BONUS_LOOKS[i].name);
    }
    if (autoApplyFirst && typeof h.setLookById === "function") {
      h.setLookById(BONUS_LOOKS[0].id, true);
      toast("感谢投币支持，已永久点亮极夜黑金碳纤与红白20周年限定壳");
    }
    renderBonusLookPicker();
  }

  function renderBonusLookPicker() {
    var commonSlot = document.getElementById("hh-set-common-looks");
    var moreSlot = document.getElementById("hh-set-more-looks");
    var commonPane = document.getElementById("hh-set-tab-common");
    var panel = document.querySelector("#set-sheet .panel");
    var host = commonSlot || moreSlot || commonPane || panel;
    if (!host) return;
    if (!supported && !isRewardReady()) return;

    injectStyles();
    var box = document.getElementById("hh-bonus-looks-box");
    if (!box) {
      box = document.createElement("div");
      box.id = "hh-bonus-looks-box";
    }
    if (commonSlot) {
      if (box.parentNode !== commonSlot) commonSlot.appendChild(box);
    } else if (moreSlot) {
      if (box.parentNode !== moreSlot) moreSlot.appendChild(box);
    } else if (commonPane) {
      if (box.parentNode !== commonPane) commonPane.appendChild(box);
    } else if (box.parentNode !== panel) {
      var resetBtn = panel.querySelector('[data-tool="reset"]');
      if (resetBtn && resetBtn.parentNode === panel) panel.insertBefore(box, resetBtn);
      else panel.appendChild(box);
    }

    var h = getHooks();
    var curLook = (h && typeof h.getLookId === "function") ? h.getLookId() : "";
    var btnsHtml = BONUS_LOOKS.map(function (item) {
      var active = supported && curLook === item.id;
      return (
        '<button type="button" class="bl-btn' + (active ? " is-active" : "") + '" data-bl-id="' + item.id + '">' +
          '<span class="bl-dot" style="background:' + item.swatch + '"></span>' +
          '<span>' + item.name + '</span>' +
        '</button>'
      );
    }).join("");

    box.innerHTML =
      '<div class="bl-head">' +
        '<span class="bl-title">纪念外壳</span>' +
        '<span class="bl-status">' + (supported ? "已解锁" : "可试穿 5 秒") + '</span>' +
      '</div>' +
      '<div class="bl-row">' + btnsHtml + '</div>';

    var btns = box.querySelectorAll("[data-bl-id]");
    for (var i = 0; i < btns.length; i++) {
      btns[i].onclick = function (ev) {
        ev.stopPropagation();
        var id = this.getAttribute("data-bl-id");
        var label = this.textContent || id;
        var hooks = getHooks();
        if (supported) {
          if (hooks && typeof hooks.setLookById === "function") {
            hooks.setLookById(id, false);
            renderBonusLookPicker();
          }
        } else {
          if (hooks && typeof hooks.previewLook === "function") {
            hooks.previewLook(id);
            var setSheet = document.getElementById("set-sheet");
            if (setSheet) setSheet.hidden = true;
            toast("限定工艺试穿 5 秒【" + label + "】，赞赏支持永久拥有");
            if (previewTimer) clearTimeout(previewTimer);
            previewTimer = setTimeout(function () {
              previewTimer = null;
              if (!supported && hooks && typeof hooks.previewLook === "function") {
                hooks.previewLook("");
                toast("试穿结束，赞赏支持即可永久解锁限定工艺壳");
              }
            }, 5000);
          }
          setTimeout(function () {
            if (!supported && hooks && typeof hooks.triggerReward === "function") {
              hooks.triggerReward();
            }
          }, 950);
        }
      };
    }
  }

  function renderRankSocialBox() {
    injectStyles();

    // 设置页顶部已有左上角常驻「战绩 / 晒图」入口，移除重复黑金战绩大卡保持设置页清爽
    var oldBox = document.getElementById("hh-rank-social-box");
    if (oldBox && oldBox.parentNode) oldBox.parentNode.removeChild(oldBox);

    // 同步挂载到「存档」弹窗底部（刚存完档顺手晒战报）
    renderSaveSocialRow();

    // 静默同步最新游玩分钟并刷新真实排位
    if (window.xhsBridge && typeof window.xhsBridge.getMyRank === "function") {
      reportPlayMinutes(false).then(function () {
        return window.xhsBridge.getMyRank({ board: 1, period: "day", realOnly: true });
      }).then(function (res) {
        var m = Math.max(0, getPlayMins());
        var txt = (res && Number(res.rank) > 0)
          ? (lastMyRank = Number(res.rank), "今日 " + m + " 分钟 · 第 " + lastMyRank + " 名")
          : ("今日重温 " + m + " 分钟");
        var mel = document.getElementById("hh-rm-modal-sub");
        if (mel) mel.textContent = txt;
      }).catch(function () {});
    }
  }

  function renderSaveSocialRow() {
    var sp = document.querySelector("#save-sheet .panel");
    if (!sp) return;
    if (document.getElementById("hh-save-social-row")) return;
    var row = document.createElement("div");
    row.id = "hh-save-social-row";
    row.innerHTML =
      '<button type="button" class="ss-sec" id="hh-ss-comment">评论区打卡</button>' +
      '<button type="button" class="ss-pri" id="hh-ss-note">晒实机战报</button>';
    var hint = sp.querySelector(".panel-hint");
    if (hint && hint.parentNode === sp) sp.insertBefore(row, hint);
    else sp.appendChild(row);
    var cBtn = row.querySelector("#hh-ss-comment");
    if (cBtn) cBtn.onclick = function (ev) { ev.stopPropagation(); triggerCommentCheckin(); };
    var nBtn = row.querySelector("#hh-ss-note");
    if (nBtn) nBtn.onclick = function (ev) { ev.stopPropagation(); triggerNoteShare(); };
  }

  function openRankModal() {
    injectStyles();
    var m = document.getElementById("hh-rank-modal");
    if (!m) {
      m = document.createElement("div");
      m.id = "hh-rank-modal";
      m.setAttribute("role", "dialog");
      m.setAttribute("aria-label", "重温战绩与打卡");
      document.body.appendChild(m);
      var h = getHooks();
      if (h && typeof h.registerModalId === "function") h.registerModalId("hh-rank-modal");
      m.addEventListener("click", function (ev) {
        if (ev.target === m) closeRankModal();
      });
    }
    var mins = Math.max(0, getPlayMins());
    var subTxt = lastMyRank > 0 ? ("今日 " + mins + " 分钟 · 第 " + lastMyRank + " 名") : ("今日重温 " + mins + " 分钟");
    m.innerHTML =
      '<div class="rm-panel">' +
        '<div class="rm-mhead">' +
          '<span class="rm-mtitle">《' + getShortGameName() + '》战绩</span>' +
          '<button type="button" class="rm-mclose" id="hh-rm-mclose" aria-label="关闭">×</button>' +
        '</div>' +
        '<div class="rm-stat">' +
          '<div class="rm-snum" id="hh-rm-modal-num">' + (lastMyRank > 0 ? ("第 " + lastMyRank + " 名") : (mins + " 分钟")) + '</div>' +
          '<div class="rm-ssub" id="hh-rm-modal-sub">' + subTxt + ' · 来评论区或发笔记打卡</div>' +
        '</div>' +
        '<button type="button" class="rm-mbtn-pri" id="hh-rm-modal-note">晒实机战报（图文笔记）</button>' +
        '<button type="button" class="rm-mbtn-sec" id="hh-rm-modal-comment">去评论区打卡</button>' +
      '</div>';
    m.hidden = false;
    var cb = m.querySelector("#hh-rm-mclose");
    if (cb) cb.onclick = closeRankModal;
    var nb = m.querySelector("#hh-rm-modal-note");
    if (nb) nb.onclick = function () { closeRankModal(); triggerNoteShare(); };
    var cmb = m.querySelector("#hh-rm-modal-comment");
    if (cmb) cmb.onclick = function () { closeRankModal(); triggerCommentCheckin(); };
    renderRankSocialBox();
  }

  function closeRankModal() {
    var m = document.getElementById("hh-rank-modal");
    if (m) m.hidden = true;
    setTimeout(function () { maybeTriggerByStage("rank_close", null); }, 350);
  }

  function alignTopSocialBar(bar) {
    if (!bar) return;
    var b = window.xhsBridge;
    if (!b || typeof b.getWindowInfoAsync !== "function") return;
    try {
      b.getWindowInfoAsync().then(function (info) {
        if (!info || !info.menuButtons) return;
        var cap = info.menuButtons.capsule;
        var back = info.menuButtons.back;
        if (cap && cap.top >= 0 && cap.height > 0) {
          var topPx = Math.round(cap.top + (cap.height - 30) / 2);
          bar.style.top = Math.max(6, topPx) + "px";
        }
        if (back && back.right > 0) {
          bar.style.left = Math.round(back.right + 8) + "px";
        }
      }).catch(function () {});
    } catch (_) {}
  }

  function renderTopSocialBar() {
    injectStyles();
    if (document.getElementById("hh-top-social-bar")) return;
    var bar = document.createElement("div");
    bar.id = "hh-top-social-bar";
    bar.innerHTML =
      '<div class="ts-pill">' +
        '<button type="button" class="ts-btn" id="hh-ts-rank">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/></svg>' +
          '<span>战绩</span>' +
        '</button>' +
        '<span class="ts-sep" aria-hidden="true"></span>' +
        '<button type="button" class="ts-btn" id="hh-ts-note">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>' +
          '<span>晒图</span>' +
        '</button>' +
      '</div>';
    document.body.appendChild(bar);
    alignTopSocialBar(bar);
    var rb = bar.querySelector("#hh-ts-rank");
    if (rb) rb.onclick = function (ev) { ev.stopPropagation(); openRankModal(); };
    var nb = bar.querySelector("#hh-ts-note");
    if (nb) nb.onclick = function (ev) { ev.stopPropagation(); triggerNoteShare(); };
  }

  function bindHooks() {
    var h = getHooks();
    if (!h || typeof h.on !== "function") return false;

    hydrateSharedState();
    savedTodayBaseSec = loadTodayPlayBase();
    renderTopSocialBar();
    renderBonusLookPicker();
    renderRankSocialBox();
    startScoreReporter();

    // 1. 情绪峰值一：首次手动存档成功后
    h.on("saveSuccess", function () {
      setTimeout(function () {
        maybeTriggerByStage("saveSuccess", {
          badge: "进度已稳妥保存",
          title: "好玩的话，请作者喝杯咖啡吧",
          desc: "维护 290+ 款童年经典掌机不易，自愿赞赏支持后将为您永久点亮「极夜黑金碳纤」与「红白20周年」工艺限定外壳。",
          cta: "投币支持",
          later: "继续玩"
        });
      }, 350);
    });

    // 2. 情绪峰值二：开启通关攻略开关后
    h.on("cheatToggle", function (info) {
      if (!info || !info.active) return;
      setTimeout(function () {
        maybeTriggerByStage("cheatToggle", {
          badge: "通关攻略已生效",
          title: "连夜适配手机手感与攻略不易",
          desc: "如果攻略帮你顺利过关，欢迎自愿投币支持更新，赞赏后立即点亮限定纪念外壳。",
          cta: "请喝咖啡",
          later: "知道了"
        });
      }, 350);
    });

    // 3. 情绪峰值三：主动切入设置/存档间隙（积极版 2/5/8 分钟分级调度）
    h.on("sheetOpen", function (info) {
      renderBonusLookPicker();
      renderRankSocialBox();
      var sec = Math.max(getPlaySec(), (info && typeof info.playSec === "number") ? info.playSec : 0);
      var mins = Math.max(1, Math.floor(sec / 60));
      setTimeout(function () {
        maybeTriggerByStage("sheetOpen", {
          badge: "重温童年 " + mins + " 分钟",
          title: "感谢你喜欢 Alex 游戏百宝箱",
          desc: "每一份自愿赞赏都能帮我们继续适配更多经典卡带，赞赏后立即点亮限定纪念外壳。",
          cta: "投币续杯",
          later: "下次再说"
        });
      }, 450);
    });

    h.on("rewardSuccess", function () {
      hideBanner(false);
      persistSupportedState();
      unlockBonusLooks(true);
    });

    h.on("rewardReady", function () {
      renderBonusLookPicker();
    });

    if (debugGrowth) {
      setTimeout(function () {
        renderBonusLookPicker();
        renderRankSocialBox();
        renderCard(debugGrowth, {}, false);
      }, 800);
    } else if (isDebugForce) {
      setTimeout(function () {
        renderBonusLookPicker();
        renderRankSocialBox();
        renderCard("reward", {
          badge: "重温童年 5 分钟",
          title: "感谢你喜欢 Alex 游戏百宝箱",
          desc: "维护 290+ 款童年经典掌机不易，自愿赞赏支持后将点亮极夜黑金与红白20周年纪念外壳。",
          cta: "投币支持",
          later: "继续玩"
        }, false);
      }, 800);
    }

    window.HandheldRewardMoments = {
      version: "2.1.0",
      getStage: getStage,
      getPlaySec: getPlaySec,
      isFollowed: function () { return followed || fromReferrer || visitDays >= 3; },
      isSupported: function () { return supported; },
      markFollowed: markFollowed,
      openRankModal: openRankModal,
      checkIdleNow: function () {
        lastInputAt = 0;
        savedTodayBaseSec = loadTodayPlayBase();
        return maybeTriggerByStage("idle", null);
      },
      showNow: showMomentCard,
      showCard: function (kind, opts) { return renderCard(kind, opts || {}, false); },
      buildPolaroidPosterDataUrl: buildPolaroidPosterDataUrl,
      triggerNoteShare: triggerNoteShare,
      triggerCommentCheckin: triggerCommentCheckin,
      unlockForTest: function () {
        persistSupportedState();
        unlockBonusLooks(true);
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
