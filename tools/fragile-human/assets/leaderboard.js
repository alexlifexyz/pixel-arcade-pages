/**
 * leaderboard.js
 * 《一口吞掉我》小红书原生排行榜适配器
 * - 账号名/头像：走 xhsBridge.getUserProfile（容器授权，不做手输假账号）
 * - 成绩提交：xhsBridge.submitScore（9.51+ 内测能力）
 * - 榜单读取：getRankList / getMyRank（9.51+）
 * - 无端内能力时只展示本机真实挑战记录，绝不伪造“全服第 N 名”
 */
(function (root, factory) {
  if (typeof define === "function" && define.amd) {
    define([], factory);
  } else if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.FragileRank = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var BOARD = 1;
  var BEST_KEY = "fragile_best_v1";
  var PROFILE_KEY = "fragile_profile_v1";
  var MASK_KEY = "fragile_mask_v1";
  var LOCAL_KEY = "xhs_game_records_" + BOARD;

  var period = "all";
  var profile = readJSON(PROFILE_KEY) || { nickname: "", avatarText: "", authorized: false };
  var mask = false;
  try { mask = localStorage.getItem(MASK_KEY) === "1"; } catch (e) {}
  var lastResult = null;
  var lastSubmit = null;
  var loading = false;

  function bridge() {
    return window.xhsBridge || null;
  }

  function readJSON(key) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function writeJSON(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }

  function hasNativeRank() {
    var tool = window.xhs && window.xhs.miniTool;
    return !!(tool && typeof tool.getRankList === "function" && typeof tool.getMyRank === "function");
  }

  function nowLabel() {
    var d = new Date();
    var mm = d.getMonth() + 1;
    var dd = d.getDate();
    var hh = d.getHours();
    var mi = d.getMinutes();
    return mm + "-" + dd + " " + (hh < 10 ? "0" : "") + hh + ":" + (mi < 10 ? "0" : "") + mi;
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function shorten(name) {
    var s = String(name || "").trim();
    if (!s) return "";
    if (s.length <= 10) return s;
    return s.slice(0, 9) + "…";
  }

  function masked(name) {
    var s = String(name || "");
    if (!mask || s.length <= 2) return s;
    return s.charAt(0) + "***" + s.charAt(s.length - 1);
  }

  function avatarOf(name) {
    var s = String(name || "薯").trim();
    return s ? s.charAt(0) : "薯";
  }

  function avatarClass(name) {
    var colors = ["avatar-a", "avatar-b", "avatar-c", "avatar-d", "avatar-e"];
    var sum = 0;
    var s = String(name || "");
    for (var i = 0; i < s.length; i++) sum += s.charCodeAt(i);
    return colors[sum % colors.length];
  }

  function setStatus(text, tone) {
    var el = document.getElementById("lb-status");
    if (!el) return;
    el.textContent = text || "";
    el.style.color = tone === "warn" ? "#B45309" : "#6C2BD9";
  }

  function getBest() {
    var best = readJSON(BEST_KEY) || null;
    if (!best) return { score: 0, endingTitle: "" };
    return best;
  }

  function saveBest(score, endingTitle) {
    var best = getBest();
    if (!best.score || score > best.score) {
      best = { score: score, endingTitle: endingTitle || "", time: nowLabel() };
      writeJSON(BEST_KEY, best);
    }
    return best;
  }

  function localRecords() {
    var list = readJSON(LOCAL_KEY);
    if (!Array.isArray(list)) return [];
    return list.map(function (item, idx) {
      return {
        rank: idx + 1,
        score: Number(item && item.score) || 0,
        nickname: idx === 0 ? "我在本机的最高纪录" : "本机挑战记录 " + (item.time || "")
      };
    });
  }

  function syncProfile(force) {
    if (profile && profile.authorized && !force) return Promise.resolve(profile);
    var b = bridge();
    if (!b || typeof b.getUserProfile !== "function") {
      profile = normalizeProfile(profile);
      return Promise.resolve(profile);
    }
    return b.getUserProfile().then(function (info) {
      profile = normalizeProfile(info);
      if (profile.authorized) writeJSON(PROFILE_KEY, profile);
      renderMe();
      return profile;
    }).catch(function () {
      profile = normalizeProfile(profile);
      renderMe();
      return profile;
    });
  }

  function normalizeProfile(info) {
    if (!info || typeof info !== "object") {
      return { nickname: profile.nickname || "小红书玩家", avatarText: profile.avatarText || "薯", authorized: !!profile.authorized };
    }
    var name = info.nickName || info.nickname || info.userName || "";
    if (!name) {
      return { nickname: profile.nickname || "小红书玩家", avatarText: profile.avatarText || "薯", authorized: !!profile.authorized };
    }
    return { nickname: String(name).slice(0, 24), avatarText: avatarOf(name), authorized: true };
  }

  function renderMe() {
    var name = profile.nickname || "小红书玩家";
    var nameEl = document.getElementById("lb-my-name");
    if (nameEl) nameEl.textContent = "@" + (mask ? masked(name) : shorten(name));
    var av = document.getElementById("lb-my-avatar");
    if (av) av.textContent = avatarOf(name);
    var best = getBest();
    var bestEl = document.getElementById("lb-my-best");
    if (bestEl) {
      bestEl.textContent = best.score
        ? "最高耐造分：" + best.score + " · " + (best.endingTitle || "已上榜")
        : "还没通关，钻进嘴巴冲个分吧";
    }
    var maskBtn = document.getElementById("lb-mask-btn");
    if (maskBtn) maskBtn.textContent = "我的昵称打码：" + (mask ? "开" : "关");
    var tabs = document.querySelectorAll(".rank-tab");
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle("is-active", tabs[i].id === "lb-tab-" + period);
    }
  }

  function rowHtml(item, isMe) {
    var badge = item.rank === 1 ? "🥇" : item.rank === 2 ? "🥈" : item.rank === 3 ? "🥉" : "#" + item.rank;
    var name = isMe && mask ? masked(item.nickname) : shorten(item.nickname);
    return (
      '<div class="neo-card-sm lb-row p-2 flex items-center justify-between' + (isMe ? " is-me" : "") + '">' +
        '<div class="flex items-center min-w-0">' +
          '<span class="w-7 text-center font-black text-xs shrink-0">' + escapeHtml(badge) + "</span>" +
          '<span class="lb-avatar ' + avatarClass(item.nickname) + '">' + escapeHtml(avatarOf(item.nickname)) + "</span>" +
          '<span class="text-xs font-black truncate ml-1.5">' + escapeHtml(name) +
            (isMe ? '<span class="ml-1 px-1 py-0.5 rounded bg-[#FF4769] text-white text-[9px]">我</span>' : "") +
          "</span>" +
        "</div>" +
        '<span class="text-xs font-black text-[#FF4769] shrink-0">' + Number(item.score || 0) + "</span>" +
      "</div>"
    );
  }

  function renderList(list, myRank, mode, note) {
    var box = document.getElementById("leaderboard-list");
    if (!box) return;
    var html = "";
    if (mode === "local") {
      html += '<div class="text-[10px] font-bold text-[#B45309] leading-snug mb-1">本机挑战记录（只在当前设备可见，进 App 后自动参与全站榜）</div>';
    }
    if (note) {
      html += '<div class="text-[10px] font-bold text-[#6C2BD9] leading-snug mb-1">' + escapeHtml(note) + "</div>";
    }
    if (!list || !list.length) {
      html += '<div class="neo-card-sm p-4 bg-white text-center text-[11px] font-bold text-gray-500">还没有记录，先钻进嘴巴闯一关吧</div>';
    } else {
      for (var i = 0; i < list.length; i++) {
        var item = list[i];
        var mine = isMine(item.nickname);
        html += rowHtml(item, mine);
      }
    }
    if (myRank && myRank.rank && myRank.status === "OVER_LIMIT") {
      html += '<div class="text-[10px] font-bold text-gray-600 text-center pt-1">你的成绩已进入全服前 100 之外，榜单仅展示前 100 名</div>';
    }
    box.innerHTML = html;
  }

  function isMine(name) {
    var mine = profile.nickname || "";
    if (!mine) return false;
    return String(name || "").trim() === mine.trim();
  }

  function fetchBoard(manual) {
    if (loading) return Promise.resolve();
    loading = true;
    if (manual) setStatus("正在刷新榜单…");
    renderMe();

    var b = bridge();
    var native = hasNativeRank();
    var profileReady = syncProfile(false);

    return profileReady.then(function () {
      renderMe();
      if (!b) {
        renderList(localRecords(), null, "local");
        setStatus("浏览器预览模式：只显示本机记录", "warn");
        loading = false;
        return;
      }

      if (!native) {
        renderList(localRecords(), null, "local");
        setStatus("当前版本没有开放全站榜，先记录在本机；用小红书 App 打开即可参与", "warn");
        loading = false;
        return;
      }

      return Promise.all([
        b.getRankList({ board: BOARD, period: period }),
        b.getMyRank({ board: BOARD, period: period })
      ]).then(function (res) {
        var list = (res[0] && res[0].data) || [];
        var my = res[1] || {};
        var note = "";
        var statusText = "";
        if (my.status === "EXACT" && my.rank) {
          statusText = "全站" + (period === "day" ? "今日" : "总") + "榜第 " + my.rank + " 名";
        } else if (my.status === "OVER_LIMIT") {
          statusText = "已冲进全服前 100 之外，榜单只展示前 100";
        } else if (my.status === "NO_SCORE") {
          statusText = "本期还没有成绩，通一关就能上榜";
        } else if (my.status === "NOT_PARTICIPATING") {
          statusText = "全站榜暂未开放，你的成绩已记录在本机";
        } else {
          statusText = "榜单已同步";
        }
        if (list.length === 0) note = "榜单暂无数据，稍后刷新看看";
        renderList(list, my, "native", note);
        setStatus(statusText);
        loading = false;
      }).catch(function () {
        renderList(localRecords(), null, "local");
        setStatus("榜单读取失败，已回退到本机记录", "warn");
        loading = false;
      });
    });
  }

  /**
   * 结算提交
   * @returns {Promise<{score:number, summary:string, sub:string, mode:string, rank:number|null}>}
   */
  function submitScore(score, endingTitle) {
    score = Math.max(0, Math.floor(Number(score) || 0));
    var best = saveBest(score, endingTitle);
    var b = bridge();
    var native = hasNativeRank();

    if (!b || !native) {
      lastSubmit = {
        score: score,
        rank: null,
        mode: "local",
        summary: "@" + (profile.nickname || "小红书玩家") + " · 本机最高 " + best.score + " 分",
        sub: "本机记录已更新 · 用小红书 App 打开可参与全站榜"
      };
      renderMe();
      return Promise.resolve(lastSubmit);
    }

    return Promise.resolve(b.submitScore({ board: BOARD, score: score })).then(function (res) {
      return Promise.resolve(b.getMyRank({ board: BOARD, period: "all" })).then(function (my) {
        var rank = my && my.rank ? my.rank : null;
        var summary;
        if (my && my.status === "EXACT" && rank) {
          summary = "@" + shorten(profile.nickname || "小红书玩家") + " · 全站第 " + rank + " 名";
        } else if (my && my.status === "OVER_LIMIT") {
          summary = "@" + shorten(profile.nickname || "小红书玩家") + " · 已冲进全服前 100";
        } else {
          summary = "@" + shorten(profile.nickname || "小红书玩家") + " · 成绩已提交";
        }
        lastSubmit = {
          score: score,
          rank: rank,
          mode: "native",
          summary: summary,
          sub: "耐造指数 " + score + " 分 · " + (my && my.status === "EXACT" && rank ? "全站总榜第 " + rank + " 名" : "榜单稍后刷新")
        };
        renderMe();
        return lastSubmit;
      });
    }).catch(function () {
      lastSubmit = {
        score: score,
        rank: null,
        mode: "local",
        summary: "@" + (profile.nickname || "小红书玩家") + " · 本机最高 " + best.score + " 分",
        sub: "提交失败，成绩已保存在本机"
      };
      return lastSubmit;
    });
  }

  function show(manual) {
    renderMe();
    fetchBoard(!!manual);
  }

  function setPeriod(p) {
    period = p === "day" ? "day" : "all";
    renderMe();
    fetchBoard(true);
  }

  function toggleMask() {
    mask = !mask;
    try { localStorage.setItem(MASK_KEY, mask ? "1" : "0"); } catch (e) {}
    renderMe();
    fetchBoard(false);
  }

  function init() {
    syncProfile(false);
    renderMe();
  }

  return {
    init: init,
    show: show,
    refresh: fetchBoard,
    submitScore: submitScore,
    setPeriod: setPeriod,
    toggleMask: toggleMask,
    getBest: getBest,
    getProfile: function () { return profile; },
    getLastSubmit: function () { return lastSubmit; },
    hasNativeRank: hasNativeRank,
    _escape: escapeHtml
  };
});
