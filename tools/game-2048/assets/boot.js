/**
 * boot.js
 * 2048 启动、触控与视口适配。
 * 必须外置：小红书容器 CSP 不执行 index.html 里的内联脚本。
 * 内联脚本被丢弃时，GameManager 不会创建，棋盘没有数字，按钮也没有监听。
 */
(function(root) {
  "use strict";

  function showError(prefix, err) {
    var box = document.getElementById("debug-error-box");
    if (!box) return;
    var msg = err && err.message ? err.message : String(err || "");
    box.style.display = "block";
    box.textContent = prefix + msg;
  }

  root.addEventListener("error", function(e) {
    showError("Err: ", e && (e.message || e.error || e));
  });
  root.addEventListener("unhandledrejection", function(e) {
    var reason = e && e.reason;
    showError("Rej: ", reason || e);
  });

  root.bindAction = function(target, handler) {
    var el = typeof target === "string" ? document.getElementById(target) : target;
    if (!el || el.getAttribute("data-bound") === "1") return;
    el.setAttribute("data-bound", "1");
    var lastTrigger = 0;
    var lastPointer = 0;

    function doAction(e) {
      var now = Date.now();
      if (now - lastTrigger < 50) return;
      lastTrigger = now;
      if (root.Sound) {
        try { root.Sound.unlock(); } catch (err) {}
      }
      try {
        handler(e);
      } catch (err) {
        showError("Btn: ", err);
      }
    }

    function press() { el.classList.add("btn-pressed"); }
    function release() { el.classList.remove("btn-pressed"); }

    function fromTouch(e) {
      lastPointer = Date.now();
      release();
      if (e && e.cancelable && (e.type === "touchend" || (e.type === "pointerup" && e.pointerType === "touch"))) {
        try { e.preventDefault(); } catch (err) {}
      }
      doAction(e);
    }

    if (root.PointerEvent) {
      el.addEventListener("pointerdown", press);
      el.addEventListener("pointerup", fromTouch);
      el.addEventListener("pointercancel", release);
      el.addEventListener("pointerleave", release);
    }

    el.addEventListener("touchstart", press, { passive: true });
    el.addEventListener("touchend", fromTouch, { passive: false });
    el.addEventListener("touchcancel", release, { passive: true });
    el.addEventListener("click", function(e) {
      if (Date.now() - lastPointer < 700) return;
      doAction(e);
    });
  };

  root.bindClick = root.bindAction;
  root.bindFastClick = root.bindAction;

  function buttonBottom(button) {
    if (!button || typeof button.bottom !== "number") return 0;
    return button.bottom;
  }

  function applyWindowInsets() {
    var tool = root.xhs && root.xhs.miniTool;
    if (!tool || typeof tool.getWindowInfo !== "function") return;
    var pending = tool.getWindowInfo();
    if (!pending || typeof pending.then !== "function") return;
    pending.then(function(info) {
      if (!info) return;
      var top = 0;
      if (typeof info.statusBarHeight === "number") top = info.statusBarHeight;
      if (info.safeArea && typeof info.safeArea.top === "number") {
        top = Math.max(top, info.safeArea.top);
      }
      var menu = info.menuButtons || {};
      top = Math.max(top, buttonBottom(menu.back), buttonBottom(menu.me), buttonBottom(menu.share));
      var app = document.getElementById("app");
      if (app && top > 0) {
        app.style.paddingTop = Math.ceil(top + 12) + "px";
      }
      fitBoard();
    }).catch(function() {});
  }

  function fitBoard() {
    var board = document.getElementById("game-container");
    var stage = document.getElementById("stage-area");
    if (!board || !stage) return;
    board.style.width = "100%";
    board.style.height = "0px";
    board.style.paddingBottom = "0px";
    var availW = stage.clientWidth || board.parentNode.clientWidth || 300;
    var availH = stage.clientHeight || availW;
    var size = Math.floor(Math.min(availW, availH > 80 ? availH : availW, 360));
    if (size < 140) size = Math.floor(Math.min(availW, 360));
    board.style.width = size + "px";
    board.style.height = size + "px";
    if (root.g2048UI && typeof root.g2048UI.relayout === "function") {
      root.g2048UI.relayout();
    }
  }

  root.fit2048Board = fitBoard;

  function initApp() {
    if (root.Sound) {
      try { root.Sound.unlock(); } catch (e) {}
    }

    var game = new root.GameManager(4, "g2048_state");
    var ui = new root.UIManager(game);
    root.g2048Game = game;
    root.g2048UI = ui;
    root.game = game;
    if (typeof window !== "undefined") {
      window.game = game;
      window.g2048Game = game;
      window.g2048UI = ui;
    }
    fitBoard();

    root.bindAction("btn-dir-left", function() { ui.handleMove(3); });
    root.bindAction("btn-dir-up", function() { ui.handleMove(0); });
    root.bindAction("btn-dir-down", function() { ui.handleMove(2); });
    root.bindAction("btn-dir-right", function() { ui.handleMove(1); });

    root.bindAction("btn-bar-undo", function() { ui.handleUndo(); });

    var btnTheme = document.getElementById("btn-theme");
    if (btnTheme) {
      var THEMES = [
        { id: "catppuccin", name: "莫兰迪暗夜", nextBtn: "奶咖", cls: "", toast: "已切换至莫兰迪暗夜主题" },
        { id: "latte", name: "燕麦奶咖", nextBtn: "薄荷", cls: "theme-latte", toast: "已切换至燕麦奶咖主题" },
        { id: "mint", name: "薄荷清晨", nextBtn: "暮霞", cls: "theme-mint", toast: "已切换至薄荷清晨主题" },
        { id: "sunset", name: "落日暮霞", nextBtn: "冰蓝", cls: "theme-sunset", toast: "已切换至落日暮霞主题" },
        { id: "ocean", name: "冰川深蓝", nextBtn: "暗夜", cls: "theme-ocean", toast: "已切换至冰川深蓝主题" }
      ];

      var themeIndex = 0;
      try {
        var savedId = localStorage.getItem("g2048_theme") || "catppuccin";
        for (var i = 0; i < THEMES.length; i++) {
          if (THEMES[i].id === savedId) {
            themeIndex = i;
            break;
          }
        }
      } catch (e) {}

      var applyTheme = function(index) {
        var current = THEMES[index];
        THEMES.forEach(function(t) {
          if (t.cls) document.body.classList.remove(t.cls);
        });
        if (current.cls) {
          document.body.classList.add(current.cls);
        }
        btnTheme.textContent = current.nextBtn;
      };
      applyTheme(themeIndex);

      root.bindAction("btn-theme", function() {
        themeIndex = (themeIndex + 1) % THEMES.length;
        var next = THEMES[themeIndex];
        applyTheme(themeIndex);
        try { localStorage.setItem("g2048_theme", next.id); } catch (e) {}
        if (root.Sound) { try { root.Sound.playSlide(); } catch (e) {} }
        root.showToast(next.toast);
      });
    }

    var guideModal = document.getElementById("guide-modal");
    var guideOpenedAt = 0;
    function closeGuide() {
      if (!guideModal) return;
      guideModal.style.display = "none";
      guideModal.classList.remove("open");
    }
    root.bindAction("btn-guide", function() {
      if (!guideModal) return;
      guideOpenedAt = Date.now();
      guideModal.style.display = "flex";
      guideModal.classList.add("open");
    });
    root.bindAction("guide-close", closeGuide);
    if (guideModal) {
      guideModal.addEventListener("click", function(e) {
        if (Date.now() - guideOpenedAt < 450) return;
        if (e.target === guideModal) closeGuide();
      });
    }

    root.bindAction("btn-bar-restart", function() { ui.handleRestart(); });

    var btnReset = document.getElementById("btn-reset");
    var resetArmed = false;
    var resetTimer = null;
    if (btnReset) {
      root.bindAction("btn-reset", function() {
        if (!resetArmed) {
          resetArmed = true;
          btnReset.textContent = "确认重置？";
          btnReset.classList.add("btn-armed");
          root.showToast("再次点击以确认重置当前对局");
          if (root.Sound) { try { root.Sound.playSlide(); } catch (e) {} }
          clearTimeout(resetTimer);
          resetTimer = setTimeout(function() {
            resetArmed = false;
            btnReset.textContent = "复位";
            btnReset.classList.remove("btn-armed");
          }, 4000);
        } else {
          resetArmed = false;
          clearTimeout(resetTimer);
          btnReset.textContent = "复位";
          btnReset.classList.remove("btn-armed");
          ui.handleRestart();
          root.showToast("已重置对局");
        }
      });
    }

    root.bindAction("btn-leaderboard", function() {
      if (root.openLeaderboard) root.openLeaderboard(game.score);
    });

    var btnSound = document.getElementById("btn-sound");
    if (btnSound) {
      var updateSoundUI = function() {
        var muted = root.Sound && root.Sound.isMuted();
        btnSound.textContent = muted ? "静音" : "声音";
        btnSound.style.opacity = muted ? "0.6" : "1";
      };
      updateSoundUI();
      root.bindAction("btn-sound", function() {
        if (!root.Sound) return;
        var nextMuted = !root.Sound.isMuted();
        root.Sound.setMute(nextMuted);
        updateSoundUI();
        if (!nextMuted) {
          try { root.Sound.playSlide(); } catch (e) {}
        }
        root.showToast(nextMuted ? "已静音" : "声音已开启");
      });
    }

    if (root.G2048Recorder && typeof root.G2048Recorder.bindUI === "function") {
      root.G2048Recorder.bindUI();
    }

    applyWindowInsets();
    root.addEventListener("resize", fitBoard);
    root.addEventListener("orientationchange", function() {
      setTimeout(fitBoard, 60);
    });
    setTimeout(fitBoard, 60);
    setTimeout(function() {
      var tiles = document.querySelectorAll("#tile-container .tile-inner");
      if (!tiles.length && root.g2048UI) {
        root.g2048UI.handleRestart();
        fitBoard();
      }
    }, 240);

    initG2048FollowNudge();
  }

  var g2048NudgeShown = false;
  function extractG2048FollowStatus(res) {
    if (!res) return -1;
    if (typeof res.follow_status === "number") return res.follow_status;
    if (typeof res.followStatus === "number") return res.followStatus;
    if (res.data && typeof res.data.follow_status === "number") return res.data.follow_status;
    return -1;
  }

  function syncG2048FollowUI(followed) {
    var btns = document.querySelectorAll(".g2048-fn-card .gfn-cb");
    for (var i = 0; i < btns.length; i++) {
      btns[i].textContent = followed ? "已关注" : "关注作者";
    }
  }

  function queryG2048FollowStatus(cb) {
    if (cb) cb(-1);
  }

  function callG2048FollowAuthor(cb) {
    if (cb) cb(false);
  }

  function renderG2048NudgeBar() {
    return;
  }

  root.triggerG2048FollowNudge = function() {
    return;
  };

  function initG2048FollowNudge() {
    if (!document.getElementById("g2048-fn-style")) {
      var st = document.createElement("style");
      st.id = "g2048-fn-style";
      st.textContent =
        ".g2048-fn-card{margin-top:12px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);display:flex;align-items:center;justify-content:space-between;}" +
        ".g2048-fn-card .gfn-ci{flex:1;min-width:0;text-align:left;}" +
        ".g2048-fn-card .gfn-ct{font:600 12.5px/1.3 PingFang SC,sans-serif;color:#fff;}" +
        ".g2048-fn-card .gfn-cd{margin-top:2px;font:11px/1.35 PingFang SC,sans-serif;color:rgba(255,255,255,0.72);}";
      document.head.appendChild(st);
    }
    var targets = [
      { sel: "#leaderboard-modal .modal-body", id: "g2048-fn-lb-card" },
      { sel: "#guide-modal .modal-body", id: "g2048-fn-guide-card" }
    ];
    for (var i = 0; i < targets.length; i++) {
      var box = document.querySelector(targets[i].sel);
      if (box && !document.getElementById(targets[i].id)) {
        var card = document.createElement("div");
        card.id = targets[i].id;
        card.className = "g2048-fn-card";
        card.innerHTML =
          '<div class="gfn-ci"><div class="gfn-ct">Alex 游戏百宝箱</div><div class="gfn-cd">点右上角「···」关注主页，发现更多经典小游戏</div></div>';
        box.appendChild(card);
      }
    }
  }

  root.showToast = function(msg) {
    var t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(root._toastTimer);
    root._toastTimer = setTimeout(function() {
      t.classList.remove("show");
    }, 1800);
  };

  function start() {
    try {
      initApp();
    } catch (err) {
      showError("Boot: ", err);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})(typeof window !== "undefined" ? window : this);
