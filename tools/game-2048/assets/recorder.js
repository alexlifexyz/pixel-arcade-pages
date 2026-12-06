/**
 * recorder.js
 * 《2048 经典高分挑战》59秒高画质录屏与小红书视频发布流
 * 遵循平台规范：59s / 32MB / 4x4棋盘实时渲染 / 音画配音立体声 / 全局 0 emoji
 */
(function(root) {
  "use strict";

  var DURATION_MS = 59000;
  var MAX_BYTES = 33554432; // 32MB
  var VIDEO_BPS = 1400000;
  var AUDIO_BPS = 96000;

  var isRecording = false;
  var mediaRecorder = null;
  var recordedChunks = [];
  var totalBytes = 0;
  var startTime = 0;
  var timerInterval = null;
  var autoStopTimer = null;
  var animFrameId = null;

  var recCanvas = null;
  var recCtx = null;

  // 安全获取游戏实例 (兼容 root.g2048Game / window.game)
  function getGame() {
    if (typeof window !== "undefined") {
      return window.g2048Game || window.game || null;
    }
    return root.g2048Game || root.game || null;
  }

  // 莫兰迪暗夜（默认 Catppuccin）旗舰方块色板
  var TILE_COLORS_DARK = {
    2: { bg: "#89b4fa", fg: "#181825" },
    4: { bg: "#74c7ec", fg: "#181825" },
    8: { bg: "#94e2d5", fg: "#181825" },
    16: { bg: "#a6e3a1", fg: "#181825" },
    32: { bg: "#f9e2af", fg: "#181825" },
    64: { bg: "#fab387", fg: "#181825" },
    128: { bg: "#f38ba8", fg: "#ffffff" },
    256: { bg: "#eba0ac", fg: "#ffffff" },
    512: { bg: "#cba6f7", fg: "#ffffff" },
    1024: { bg: "#b4befe", fg: "#ffffff" },
    2048: { bg: "#f5c2e7", fg: "#181825" },
    4096: { bg: "#ffd54f", fg: "#181825" },
    8192: { bg: "#ffb74d", fg: "#181825" },
    16384: { bg: "#ff8a65", fg: "#ffffff" }
  };

  // 经典暖阳/燕麦奶咖（Latte）方块色板
  var TILE_COLORS_LATTE = {
    2: { bg: "#eee4da", fg: "#4a453e" },
    4: { bg: "#ede0c8", fg: "#4a453e" },
    8: { bg: "#f2b179", fg: "#ffffff" },
    16: { bg: "#f59563", fg: "#ffffff" },
    32: { bg: "#f67c5f", fg: "#ffffff" },
    64: { bg: "#f65e3b", fg: "#ffffff" },
    128: { bg: "#edcf72", fg: "#ffffff" },
    256: { bg: "#edcc61", fg: "#ffffff" },
    512: { bg: "#edc850", fg: "#ffffff" },
    1024: { bg: "#edc53f", fg: "#ffffff" },
    2048: { bg: "#e6b800", fg: "#4a453e" },
    4096: { bg: "#d97706", fg: "#ffffff" }
  };

  function getTileColors(val) {
    var isLatte = (typeof document !== "undefined" && document.body && document.body.classList.contains("theme-latte"));
    var palette = isLatte ? TILE_COLORS_LATTE : TILE_COLORS_DARK;
    return palette[val] || { bg: "#3c3a32", fg: "#ffffff" };
  }

  // 稳健圆角矩形绘制器，绝不依赖未成熟的 roundRect
  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.arcTo(x + w, y, x + w, y + r, r);
      ctx.lineTo(x + w, y + h - r);
      ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
      ctx.lineTo(x + r, y + h);
      ctx.arcTo(x, y + h, x, y + h - r, r);
      ctx.lineTo(x, y + r);
      ctx.arcTo(x, y, x + r, y, r);
    }
    ctx.closePath();
  }

  function initCanvas() {
    if (!recCanvas) {
      recCanvas = document.createElement("canvas");
      recCanvas.width = 540;
      recCanvas.height = 960;
      recCtx = recCanvas.getContext("2d");
    }
  }

  function pickVideoMime() {
    var list = [
      "video/mp4;codecs=avc1.42E01E",
      "video/mp4",
      "video/webm;codecs=vp8",
      "video/webm"
    ];
    if (!window.MediaRecorder || typeof window.MediaRecorder.isTypeSupported !== "function") {
      return "";
    }
    for (var i = 0; i < list.length; i++) {
      if (window.MediaRecorder.isTypeSupported(list[i])) {
        return list[i];
      }
    }
    return "";
  }

  function showToast(msg) {
    if (typeof window.showToast === "function") {
      window.showToast(msg);
      return;
    }
    var t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    setTimeout(function() { t.classList.remove("show"); }, 2200);
  }

  function updateRecordBtnUI(recording, secLeft) {
    var btn = document.getElementById("btn-record");
    if (!btn) return;
    if (recording) {
      btn.classList.add("recording");
      btn.textContent = "录制中 " + secLeft + "s";
    } else {
      btn.classList.remove("recording");
      btn.textContent = "59s 录屏";
    }
  }

  // 实时合成绘制 2048 画布
  function renderCompositeFrame() {
    if (!recCtx) return;
    var w = 540;
    var h = 960;

    var isLatte = (typeof document !== "undefined" && document.body && document.body.classList.contains("theme-latte"));
    var gameInstance = getGame();

    // 1. 底层背景色
    recCtx.fillStyle = isLatte ? "#fbf9f5" : "#1e1e2e";
    recCtx.fillRect(0, 0, w, h);

    // 2. 顶部状态栏：Logo、副标、分数卡片
    recCtx.save();
    // 2048 标题
    recCtx.fillStyle = isLatte ? "#4a453e" : "#f5c2e7";
    recCtx.font = "900 48px -apple-system, BlinkMacSystemFont, sans-serif";
    recCtx.textAlign = "left";
    recCtx.textBaseline = "middle";
    recCtx.fillText("2048", 32, 60);

    recCtx.fillStyle = isLatte ? "#78716c" : "#a6adc8";
    recCtx.font = "600 14px -apple-system, BlinkMacSystemFont, sans-serif";
    recCtx.fillText("全国高分排行榜挑战", 32, 95);

    // 分数卡片
    var curScore = 0;
    var bestScore = 0;
    if (gameInstance) {
      curScore = gameInstance.score || 0;
      bestScore = gameInstance.bestScore || 0;
    }

    // SCORE
    recCtx.fillStyle = isLatte ? "rgba(74, 69, 62, 0.08)" : "rgba(255, 255, 255, 0.08)";
    drawRoundedRect(recCtx, w - 200, 38, 76, 56, 8);
    recCtx.fill();
    recCtx.fillStyle = isLatte ? "#78716c" : "#a6adc8";
    recCtx.font = "800 11px -apple-system, BlinkMacSystemFont, sans-serif";
    recCtx.textAlign = "center";
    recCtx.fillText("SCORE", w - 162, 52);
    recCtx.fillStyle = isLatte ? "#4a453e" : "#ffffff";
    recCtx.font = "900 18px -apple-system, BlinkMacSystemFont, sans-serif";
    recCtx.fillText(String(curScore), w - 162, 75);

    // BEST
    recCtx.fillStyle = isLatte ? "rgba(74, 69, 62, 0.08)" : "rgba(255, 255, 255, 0.08)";
    drawRoundedRect(recCtx, w - 112, 38, 80, 56, 8);
    recCtx.fill();
    recCtx.fillStyle = isLatte ? "#78716c" : "#a6adc8";
    recCtx.font = "800 11px -apple-system, BlinkMacSystemFont, sans-serif";
    recCtx.fillText("BEST", w - 72, 52);
    recCtx.fillStyle = isLatte ? "#d97706" : "#ffd166";
    recCtx.font = "900 18px -apple-system, BlinkMacSystemFont, sans-serif";
    recCtx.fillText(String(bestScore), w - 72, 75);
    recCtx.restore();

    // 3. 中部对弈区：自适应 4x4 大棋盘
    var boardX = 28;
    var boardY = 135;
    var boardSize = 484;
    var gap = 12;
    var cellSize = (boardSize - gap * 5) / 4;

    recCtx.save();
    // 棋盘大底槽
    recCtx.fillStyle = isLatte ? "#ede8df" : "#181825";
    drawRoundedRect(recCtx, boardX, boardY, boardSize, boardSize, 18);
    recCtx.fill();

    // 先画 16 个空白底格
    var r, c;
    for (r = 0; r < 4; r++) {
      for (c = 0; c < 4; c++) {
        var cx = boardX + gap + c * (cellSize + gap);
        var cy = boardY + gap + r * (cellSize + gap);
        recCtx.fillStyle = isLatte ? "rgba(0, 0, 0, 0.06)" : "rgba(255, 255, 255, 0.05)";
        drawRoundedRect(recCtx, cx, cy, cellSize, cellSize, 10);
        recCtx.fill();
      }
    }

    // 遍历当前棋盘真实方块
    if (gameInstance && gameInstance.grid && gameInstance.grid.cells) {
      var cells = gameInstance.grid.cells;
      for (var x = 0; x < 4; x++) {
        for (var y = 0; y < 4; y++) {
          var tile = cells[x][y];
          if (tile && tile.value) {
            var val = tile.value;
            // 注意 2048 坐标体系：x 代表列 (col)，y 代表行 (row)
            var tx = boardX + gap + x * (cellSize + gap);
            var ty = boardY + gap + y * (cellSize + gap);

            var clr = getTileColors(val);
            recCtx.fillStyle = clr.bg;
            drawRoundedRect(recCtx, tx, ty, cellSize, cellSize, 10);
            recCtx.fill();

            // 绘制数字文本
            recCtx.fillStyle = clr.fg;
            var fSize = 44;
            if (val >= 1024) fSize = 28;
            else if (val >= 128) fSize = 34;
            recCtx.font = "900 " + fSize + "px -apple-system, BlinkMacSystemFont, sans-serif";
            recCtx.textAlign = "center";
            recCtx.textBaseline = "middle";
            recCtx.fillText(String(val), tx + cellSize / 2, ty + cellSize / 2 + 2);
          }
        }
      }
    }
    recCtx.restore();

    // 4. 下方方向按键微缩面板
    recCtx.save();
    var dpadY = 645;
    var dirs = [
      { l: "← 左", x: 40 },
      { l: "↑ 上", x: 160 },
      { l: "↓ 下", x: 280 },
      { l: "→ 右", x: 400 }
    ];
    dirs.forEach(function(d) {
      recCtx.fillStyle = isLatte ? "rgba(74, 69, 62, 0.08)" : "rgba(255, 255, 255, 0.08)";
      drawRoundedRect(recCtx, d.x, dpadY, 100, 48, 12);
      recCtx.fill();

      recCtx.fillStyle = isLatte ? "#4a453e" : "#cdd6f4";
      recCtx.font = "700 16px -apple-system, BlinkMacSystemFont, sans-serif";
      recCtx.textAlign = "center";
      recCtx.textBaseline = "middle";
      recCtx.fillText(d.l, d.x + 50, dpadY + 24);
    });

    // 提示指引
    recCtx.fillStyle = isLatte ? "#78716c" : "#6c7086";
    recCtx.font = "600 14px -apple-system, BlinkMacSystemFont, sans-serif";
    recCtx.textAlign = "center";
    recCtx.fillText("滑动屏幕或点击方向键，合并相同方块", w / 2, 725);
    recCtx.restore();

    // 5. 底部品牌与小红书标识
    recCtx.save();
    recCtx.fillStyle = isLatte ? "rgba(74, 69, 62, 0.04)" : "rgba(255, 255, 255, 0.04)";
    drawRoundedRect(recCtx, 28, 760, w - 56, 120, 16);
    recCtx.fill();

    recCtx.fillStyle = isLatte ? "#4a453e" : "#f5c2e7";
    recCtx.font = "900 18px -apple-system, BlinkMacSystemFont, sans-serif";
    recCtx.textAlign = "center";
    recCtx.fillText("Alex 游戏百宝箱 · 2048高分对弈实录", w / 2, 800);

    recCtx.fillStyle = isLatte ? "#78716c" : "#a6adc8";
    recCtx.font = "600 14px -apple-system, BlinkMacSystemFont, sans-serif";
    recCtx.fillText("#2048高分挑战  #益智解谜  #小红书小工具", w / 2, 835);
    recCtx.restore();
  }

  function loop() {
    if (!isRecording) return;
    renderCompositeFrame();
    animFrameId = requestAnimationFrame(loop);
  }

  function startRecord() {
    if (isRecording) {
      stopRecord();
      return;
    }

    initCanvas();
    // 关键：在 captureStream 前同步绘制首帧，确保流持有完整画面
    renderCompositeFrame();

    if (window.Sound && typeof window.Sound.unlock === "function") {
      try { window.Sound.unlock(); } catch (_) {}
    }

    var mime = pickVideoMime();
    var stream;
    try {
      stream = recCanvas.captureStream(30);
    } catch (e) {
      showToast("当前环境暂不支持网页录屏");
      return;
    }

    if (window.Sound && typeof window.Sound.getRecordingAudioTrack === "function") {
      try {
        var audioTrack = window.Sound.getRecordingAudioTrack();
        if (audioTrack) stream.addTrack(audioTrack);
      } catch (e) {
        console.warn("加入音频轨警告:", e);
      }
    }

    var opts = {
      videoBitsPerSecond: VIDEO_BPS,
      audioBitsPerSecond: AUDIO_BPS
    };
    if (mime) opts.mimeType = mime;

    try {
      mediaRecorder = new MediaRecorder(stream, opts);
    } catch (e) {
      try {
        mediaRecorder = new MediaRecorder(stream);
      } catch (err) {
        showToast("录屏启动失败: " + (err && err.message ? err.message : err));
        return;
      }
    }

    recordedChunks = [];
    totalBytes = 0;
    isRecording = true;
    startTime = Date.now();

    mediaRecorder.ondataavailable = function(e) {
      if (e.data && e.data.size > 0) {
        recordedChunks.push(e.data);
        totalBytes += e.data.size;
        if (totalBytes >= MAX_BYTES && isRecording) {
          showToast("已达视频大小上限，自动结束");
          stopRecord();
        }
      }
    };

    mediaRecorder.onstop = function() {
      finishRecord(mediaRecorder.mimeType || mime);
    };

    mediaRecorder.start(500);
    loop();

    updateRecordBtnUI(true, Math.round(DURATION_MS / 1000));
    timerInterval = setInterval(function() {
      if (!isRecording) return;
      var left = Math.max(0, Math.ceil((DURATION_MS - (Date.now() - startTime)) / 1000));
      updateRecordBtnUI(true, left);
    }, 250);

    autoStopTimer = setTimeout(function() {
      stopRecord();
    }, DURATION_MS);

    showToast("录屏开始，最长 59 秒");
  }

  function stopRecord() {
    if (!isRecording) return;
    isRecording = false;
    clearInterval(timerInterval);
    clearTimeout(autoStopTimer);
    if (animFrameId) cancelAnimationFrame(animFrameId);
    updateRecordBtnUI(false);

    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      try { mediaRecorder.stop(); } catch (_) {}
    }
  }

  function finishRecord(mime) {
    var blob = new Blob(recordedChunks, { type: (mime || "video/webm").split(";")[0] });
    recordedChunks = [];
    if (!blob || blob.size === 0) {
      showToast("未录到有效画面，请重试");
      return;
    }

    showToast("正在处理视频，请稍候...");
    var reader = new FileReader();
    reader.onerror = function() {
      showToast("读取视频数据失败");
    };
    reader.onloadend = function() {
      var dataUrl = reader.result;
      var tool = window.xhs && window.xhs.miniTool;
      if (tool && typeof tool.writeTempFile === "function") {
        try {
          var p = tool.writeTempFile({ data: dataUrl });
          var onOk = function(res) {
            var filePath = res && (res.filePath || res.tempFilePath);
            if (filePath) {
              openVideoPublish(filePath);
            } else {
              downloadVideoFallback(blob);
            }
          };
          var onFail = function() { downloadVideoFallback(blob); };
          if (p && typeof p.then === "function") {
            p.then(onOk, onFail);
          } else {
            tool.writeTempFile({
              data: dataUrl,
              success: onOk,
              fail: onFail
            });
          }
        } catch (_) {
          downloadVideoFallback(blob);
        }
      } else {
        downloadVideoFallback(blob);
      }
    };
    reader.readAsDataURL(blob);
  }

  function openVideoPublish(filePath) {
    var tool = window.xhs && window.xhs.miniTool;
    if (!tool || typeof tool.postNote !== "function") {
      showToast("视频已生成，请在小红书内发布");
      return;
    }

    var gameInstance = getGame();
    var score = (gameInstance && gameInstance.score) || 2048;
    var titles = [
      "2048对弈实录，这把手感太顺了",
      "挑战2048万分对弈，看谁能超过我",
      "2048极限冲榜，连环合并太解压",
      "2048经典高分挑战，这波操作太细节",
      "全国2048冲榜实录，谁来打破记录"
    ];
    var title = titles[Math.floor(Math.random() * titles.length)].slice(0, 20);
    var content = "打出了我的 2048 精彩高分对弈！这局拿下了 " + score + " 分！连环合成声效与配音太解压了，不服来小红书挑战我的战绩！\n\n#小红书小工具 #2048高分挑战 #2048 #益智小游戏 #解压游戏 #Alex游戏百宝箱";

    try {
      var p = tool.postNote({
        title: title,
        content: content,
        pageType: "video_publish",
        mediaInfo: {
          video_resources: {
            video_url: filePath
          }
        }
      });
      if (p && typeof p.then === "function") {
        p.then(function() { showToast("即将打开发布页"); }, function() { showToast("发布页唤起失败"); });
      } else {
        showToast("即将打开发布页");
      }
    } catch (_) {
      showToast("发布唤起异常");
    }
  }

  function downloadVideoFallback(blob) {
    try {
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "game-2048-record.webm";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast("视频已生成并下载");
    } catch (_) {
      showToast("视频生成完成");
    }
  }

  function bindUI() {
    var btn = document.getElementById("btn-record");
    if (!btn || btn.getAttribute("data-bound") === "1") return;
    btn.setAttribute("data-bound", "1");
    var lastTrigger = 0;
    var clickHandler = function(e) {
      if (e) {
        if (e.preventDefault) e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();
      }
      var now = Date.now();
      if (now - lastTrigger < 350) return;
      lastTrigger = now;
      if (isRecording) {
        stopRecord();
      } else {
        startRecord();
      }
    };
    btn.addEventListener("touchend", clickHandler, { passive: false });
    btn.addEventListener("click", clickHandler);
  }

  root.G2048Recorder = {
    bindUI: bindUI,
    startRecord: startRecord,
    stopRecord: stopRecord,
    renderCompositeFrame: renderCompositeFrame,
    isRecording: function() { return isRecording; }
  };
})(typeof window !== "undefined" ? window : this);
