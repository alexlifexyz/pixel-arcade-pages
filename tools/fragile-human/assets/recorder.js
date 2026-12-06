/**
 * recorder.js
 * 《一口吞掉我》59 秒竖屏实录引擎
 * - 720×1280 离屏合成画布，实时抓取游戏状态重绘
 * - 接入游戏 Web Audio 主增益（实时音效）
 * - 59 秒 / 32MB 双闸门
 * - 录完走 writeTempFile → 存相册 / postNote 发笔记
 */
(function (root, factory) {
  if (typeof define === "function" && define.amd) {
    define([], factory);
  } else if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.FragileRecorder = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var W = 720;
  var H = 1280;
  var DURATION_MS = 59000;
  var MAX_BYTES = 33554432;
  var VIDEO_BPS = 1400000;
  var AUDIO_BPS = 96000;

  var INK = "#1E1B2E";
  var CREAM = "#FFFDF7";
  var CORAL = "#FF4769";
  var YELLOW = "#FFBE0B";
  var PURPLE = "#6C2BD9";
  var MINT = "#00C49A";
  var SKY = "#38BDF8";

  var canvas = null;
  var ctx = null;
  var heroImg = null;
  var heroPromise = null;

  var isRecording = false;
  var mediaRecorder = null;
  var chunks = [];
  var totalBytes = 0;
  var startTime = 0;
  var autoStopTimer = null;
  var rafId = null;
  var opts = {};
  var stopping = false;
  var actualMime = "";

  function initCanvas() {
    if (canvas) return;
    canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    ctx = canvas.getContext("2d");
  }

  function isApple() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  function pickMime() {
    var list = isApple()
      ? [
          "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
          "video/mp4;codecs=avc1.420020,mp4a.40.2",
          "video/mp4"
        ]
      : [
          "video/mp4;codecs=avc1.420020,opus",
          "video/mp4;codecs=avc1.42E01E,opus",
          "video/webm;codecs=vp9,opus",
          "video/webm;codecs=vp8,opus",
          "video/mp4",
          "video/webm"
        ];
    if (!window.MediaRecorder || typeof window.MediaRecorder.isTypeSupported !== "function") return "";
    for (var i = 0; i < list.length; i++) {
      if (window.MediaRecorder.isTypeSupported(list[i])) return list[i];
    }
    return "";
  }

  function rr(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function box(x, y, w, h, bg, border, radius) {
    ctx.fillStyle = bg;
    rr(x, y, w, h, radius || 18);
    ctx.fill();
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
  }

  function wrapText(text, x, y, maxWidth, lineHeight, maxLines) {
    var chars = String(text || "");
    var line = "";
    var lines = 0;
    for (var i = 0; i < chars.length; i++) {
      var test = line + chars[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y + lines * lineHeight);
        line = chars[i];
        lines++;
        if (maxLines && lines >= maxLines - 1) {
          line += chars.slice(i + 1);
          break;
        }
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, y + lines * lineHeight);
    return lines + 1;
  }

  function loadHero() {
    if (heroPromise) return heroPromise;
    heroPromise = new Promise(function (resolve) {
      try {
        var svg = document.querySelector("#azhe-svg-box svg");
        if (!svg) { resolve(null); return; }
        var xml = new XMLSerializer().serializeToString(svg);
        var data = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
        var img = new Image();
        img.onload = function () { heroImg = img; resolve(img); };
        img.onerror = function () { resolve(null); };
        img.src = data;
      } catch (e) {
        resolve(null);
      }
    });
    return heroPromise;
  }

  function drawBackground(t) {
    ctx.fillStyle = CREAM;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.fillStyle = "rgba(30,27,46,0.06)";
    var offset = (t * 0.02) % 36;
    for (var y = -36; y < H; y += 36) {
      for (var x = 0; x < W; x += 36) {
        ctx.beginPath();
        ctx.arc(x + (Math.floor(y / 36) % 2) * 18, y + offset, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // 顶部珊瑚色标题带
    ctx.fillStyle = CORAL;
    ctx.fillRect(0, 0, W, 156);
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fillRect(0, 148, W, 8);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "900 38px -apple-system, 'PingFang SC', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("🧋 一口吞掉我", 34, 64);

    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.font = "800 22px -apple-system, 'PingFang SC', sans-serif";
    ctx.fillText("脆皮打工人历险记 · 从嘴巴钻进身体", 34, 108);

    var sec = Math.min(59, Math.floor(t));
    var mm = Math.floor(sec / 60);
    var ss = sec % 60;
    var timeText = (mm < 10 ? "0" : "") + mm + ":" + (ss < 10 ? "0" : "") + ss;
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.font = "900 22px -apple-system, 'PingFang SC', sans-serif";
    ctx.fillText(timeText + " / 00:59", W - 34, 62);

    ctx.fillStyle = "#FF3B5C";
    ctx.beginPath();
    ctx.arc(W - 92, 104, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    ctx.font = "800 17px -apple-system, 'PingFang SC', sans-serif";
    ctx.fillText("REC", W - 34, 110);
  }

  function drawFooter(snap) {
    ctx.fillStyle = INK;
    ctx.fillRect(0, H - 160, W, 160);

    ctx.textAlign = "center";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "900 26px -apple-system, 'PingFang SC', sans-serif";
    ctx.fillText("Alex 游戏百宝箱", W / 2, H - 96);

    ctx.fillStyle = YELLOW;
    ctx.font = "900 20px -apple-system, 'PingFang SC', sans-serif";
    ctx.fillText("#小红书小工具  #Demo  #TECHIRL", W / 2, H - 58);

    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = "800 17px -apple-system, 'PingFang SC', sans-serif";
    ctx.fillText("@" + (snap.nickname || "小红书玩家") + " · 耐造分 " + (snap.score || 0), W / 2, H - 26);
  }

  function drawChip(text, x, y, bg, color, size) {
    ctx.font = "900 " + (size || 20) + "px -apple-system, 'PingFang SC', sans-serif";
    var w = ctx.measureText(text).width + 28;
    box(x, y, w, 38, bg, null, 19);
    ctx.fillStyle = color;
    ctx.textAlign = "left";
    ctx.fillText(text, x + 14, y + 27);
    return w;
  }

  function drawExterior(snap, t) {
    var pill = snap.partTitle || "头顶 · 仅剩的三根呆毛";
    ctx.font = "900 22px -apple-system, 'PingFang SC', sans-serif";
    var pw = Math.min(W - 80, ctx.measureText(pill).width + 36);
    box((W - pw) / 2, 192, pw, 46, YELLOW, INK, 23);
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.fillText(pill, W / 2, 223);

    var bob = Math.sin(t * 1.8) * 8;
    var targetH = 420;
    var targetW = targetH * 260 / 320;
    if (heroImg) {
      ctx.drawImage(heroImg, (W - targetW) / 2, 262 + bob, targetW, targetH);
    } else {
      ctx.fillStyle = "#FFE4C4";
      rr((W - 300) / 2, 282 + bob, 300, 360, 80);
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.font = "120px sans-serif";
      ctx.fillText("🧋", W / 2, 500);
    }

    // 气泡对话
    box(44, 742, W - 88, 176, "#FFFFFF", INK, 22);
    ctx.fillStyle = CORAL;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 20, 742);
    ctx.lineTo(W / 2 + 20, 742);
    ctx.lineTo(W / 2, 762);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = INK;
    ctx.font = "700 24px -apple-system, 'PingFang SC', sans-serif";
    ctx.textAlign = "left";
    wrapText(snap.speech || "戳一戳我，看看哪儿最脆！", 68, 792, W - 136, 34, 3);

    // 状态条
    var x = 44;
    x += drawChip("🛡️ 护盾 " + snap.shield + "%", x, 952, "#E0E7FF", INK, 19) + 12;
    x += drawChip("🍹 " + (snap.buffName || "普通黑糖珍珠"), x, 952, "#FEF3C7", INK, 19) + 12;
    if (x < W - 80) x += drawChip("🎒 " + (snap.inventory.length || 0) + " 件", x, 952, "#D1FAE5", INK, 19);

    ctx.fillStyle = "rgba(30,27,46,0.55)";
    ctx.font = "800 20px -apple-system, 'PingFang SC', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("戳身体任意部位 · 投喂道具 · 钻进嘴巴开始漂流", W / 2, 1034);
  }

  function drawTunnelFallback(vx, vy, vw, vh, t) {
    var cx = vx + vw / 2, cy = vy + vh / 2;
    var grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(vw, vh) * 0.72);
    grad.addColorStop(0, "#2A0F1E");
    grad.addColorStop(0.45, "#7A1030");
    grad.addColorStop(0.78, "#C81E45");
    grad.addColorStop(1, "#FF4769");
    ctx.fillStyle = grad;
    ctx.fillRect(vx, vy, vw, vh);

    for (var i = 0; i < 8; i++) {
      var phase = ((t * 0.55 + i / 8) % 1);
      var r = 34 + phase * Math.min(vw, vh) * 0.58;
      ctx.strokeStyle = "rgba(255,190,11," + (0.45 * (1 - phase) + 0.1) + ")";
      ctx.lineWidth = 7 + phase * 9;
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 1.18, r * 0.86, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (var d = 0; d < 10; d++) {
      var a = d * 2.1 + t * 0.6;
      var rr = 30 + ((d * 47 + t * 90) % (vw * 0.55));
      var px = cx + Math.cos(a) * rr;
      var py = cy + Math.sin(a) * rr * 0.7;
      ctx.fillStyle = d % 3 === 0 ? "#FFBE0B" : d % 3 === 1 ? "#FFFFFF" : "#1E1B2E";
      ctx.beginPath();
      ctx.arc(px, py, 9 + (d % 4) * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.textAlign = "center";
    ctx.font = "800 22px -apple-system, 'PingFang SC', sans-serif";
    ctx.fillText("3D 内腔漂流中", cx, vy + vh - 26);
  }

  function drawInterior(snap, t) {
    // 章节胶囊
    var chapterText = "第 " + (snap.chapterId || 1) + "/10 站 · " + (snap.chapterTime || "01:30");
    drawChip(chapterText, 40, 190, CORAL, "#FFFFFF", 20);

    ctx.fillStyle = INK;
    ctx.font = "900 34px -apple-system, 'PingFang SC', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText((snap.chapterOrgan || "胃大厨的加班厨房").slice(0, 14), 42, 278);

    // 3D 内腔视窗
    var vx = 40, vy = 302, vw = W - 80, vh = 470;
    box(vx, vy, vw, vh, "#2A0F1E", INK, 26);
    if (window.FragileGame && typeof window.FragileGame.presentThree === "function") {
      window.FragileGame.presentThree();
    }
    var three = document.getElementById("three-canvas");
    if (three && three.width > 0 && three.height > 0) {
      var targetAspect = (vw - 6) / (vh - 6);
      var srcAspect = three.width / three.height;
      var sx = 0, sy = 0, sw = three.width, sh = three.height;
      if (srcAspect < targetAspect) {
        sh = sw / targetAspect;
        sy = (three.height - sh) * 0.34;
      } else {
        sw = sh * targetAspect;
        sx = (three.width - sw) / 2;
      }
      ctx.save();
      rr(vx + 3, vy + 3, vw - 6, vh - 6, 23);
      ctx.clip();
      try {
        // 先铺洋红哨兵：如果 WebGL drawImage 在手机上画不出来，洋红会留下
        ctx.fillStyle = "#FF00FF";
        ctx.fillRect(vx + 3, vy + 3, vw - 6, vh - 6);
        ctx.drawImage(three, sx, sy, sw, sh, vx + 3, vy + 3, vw - 6, vh - 6);
        var row = ctx.getImageData(vx + 10, vy + vh * 0.5, vw - 20, 1).data;
        var magenta = 0, dark = 0, count = 0;
        for (var bi = 0; bi < row.length; bi += 16) {
          var r = row[bi], g = row[bi + 1], b = row[bi + 2];
          if (r > 235 && g < 40 && b > 235) magenta++;
          if (r + g + b < 40) dark++;
          count++;
        }
        if (count && (magenta > count * 0.15 || dark > count * 0.5)) {
          drawTunnelFallback(vx + 3, vy + 3, vw - 6, vh - 6, t);
        }
      } catch (e) {
        drawTunnelFallback(vx + 3, vy + 3, vw - 6, vh - 6, t);
      }
      ctx.restore();
    } else {
      ctx.save();
      rr(vx + 3, vy + 3, vw - 6, vh - 6, 23);
      ctx.clip();
      drawTunnelFallback(vx + 3, vy + 3, vw - 6, vh - 6, t);
      ctx.restore();
    }
    // 视窗四角刻度，像潜艇舱
    ctx.strokeStyle = "rgba(255,190,11,0.55)";
    ctx.lineWidth = 3;
    [[vx + 24, vy + 24, 1, 1], [vx + vw - 24, vy + 24, -1, 1], [vx + 24, vy + vh - 24, 1, -1], [vx + vw - 24, vy + vh - 24, -1, -1]].forEach(function (c) {
      ctx.beginPath();
      ctx.moveTo(c[0], c[1]);
      ctx.lineTo(c[0] + c[2] * 26, c[1]);
      ctx.moveTo(c[0], c[1]);
      ctx.lineTo(c[0], c[1] + c[3] * 26);
      ctx.stroke();
    });

    // 小游戏 HUD
    var hy = 800;
    ctx.fillStyle = INK;
    ctx.font = "900 22px -apple-system, 'PingFang SC', sans-serif";
    ctx.textAlign = "left";
    var taskText = snap.mgDone ? "✅ 本关通过，选择前进路线" : (snap.mgInstruction || "完成本关小游戏");
    ctx.fillText(taskText.slice(0, 22), 44, hy);

    var barX = 44, barY = hy + 22, barW = W - 88, barH = 30;
    if (!snap.mgDone) {
      if (snap.mgType === "timing") {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;
        box(barX, barY, barW, barH, "#FFFFFF", null, 15);
        ctx.strokeRect(barX, barY, barW, barH);
        ctx.fillStyle = "#BBF7D0";
        ctx.fillRect(barX + barW * 0.32, barY + 4, barW * 0.34, barH - 8);
        var px = Math.max(0, Math.min(94, snap.timingPos || 0));
        ctx.fillStyle = CORAL;
        ctx.fillRect(barX + barW * px / 100 - 4, barY - 6, 8, barH + 12);
        ctx.fillStyle = INK;
        ctx.font = "800 18px -apple-system, 'PingFang SC', sans-serif";
        ctx.fillText("瞄准中间绿色区，点一下定格", 44, barY + 70);
      } else if (snap.mgType === "mash") {
        box(barX, barY, barW, barH, "#FFFFFF", null, 15);
        ctx.fillStyle = CORAL;
        ctx.fillRect(barX + 4, barY + 4, (barW - 8) * Math.min(100, snap.mashVal || 0) / 100, barH - 8);
        ctx.fillStyle = INK;
        ctx.font = "900 22px -apple-system, 'PingFang SC', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(Math.round(snap.mashVal || 0) + "%", W / 2, barY + 23);
        ctx.textAlign = "left";
        ctx.font = "800 18px -apple-system, 'PingFang SC', sans-serif";
        ctx.fillText("疯狂点击，把抗压条戳到 100%", 44, barY + 70);
      } else if (snap.mgType === "target") {
        ctx.fillStyle = INK;
        ctx.font = "900 28px -apple-system, 'PingFang SC', sans-serif";
        ctx.fillText("🦠 " + (snap.mgCount || 0) + " / " + (snap.targetCount || 3), 44, barY + 30);
        ctx.font = "800 18px -apple-system, 'PingFang SC', sans-serif";
        ctx.fillStyle = "rgba(30,27,46,0.7)";
        ctx.fillText("点击飘来飘去的病毒小圆点，全部清掉", 44, barY + 70);
      } else if (snap.mgType === "sort") {
        ctx.fillStyle = INK;
        ctx.font = "900 28px -apple-system, 'PingFang SC', sans-serif";
        ctx.fillText("⚖️ 已分拣 " + (snap.sortIdx || 0) + " / " + (snap.sortTotal || 3), 44, barY + 30);
        ctx.font = "800 18px -apple-system, 'PingFang SC', sans-serif";
        ctx.fillStyle = "rgba(30,27,46,0.7)";
        ctx.fillText("左边丢毒素，右边丢营养", 44, barY + 70);
      }
    } else {
      ctx.fillStyle = MINT;
      ctx.font = "900 26px -apple-system, 'PingFang SC', sans-serif";
      ctx.fillText("✅ 战利品已入袋，继续下一站", 44, barY + 32);
    }

    // NPC 卡片
    var ny = 960;
    box(40, ny, W - 80, 130, "#FFFFFF", INK, 20);
    ctx.fillStyle = "#FEF3C7";
    rr(54, ny + 18, 72, 72, 36);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.font = "40px sans-serif";
    ctx.fillText(snap.npcAvatar || "🫀", 90, ny + 68);

    ctx.textAlign = "left";
    ctx.fillStyle = CORAL;
    ctx.font = "900 20px -apple-system, 'PingFang SC', sans-serif";
    ctx.fillText((snap.npcName || "器官NPC").slice(0, 12), 142, ny + 40);
    ctx.fillStyle = INK;
    ctx.font = "700 20px -apple-system, 'PingFang SC', sans-serif";
    wrapText(snap.dialog || "", 142, ny + 72, W - 190, 28, 3);

    // 护盾 / 战利品
    ctx.fillStyle = "rgba(30,27,46,0.55)";
    ctx.font = "800 18px -apple-system, 'PingFang SC', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("🛡️ " + snap.shield + "%    🎒 " + (snap.inventory.join(" / ") || "暂无战利品"), W / 2, 1114);
  }

  function drawEnding(snap) {
    var end = snap.ending || { title: "脆皮打工人漂流结束", rarity: "SR", desc: "你从嘴巴钻进身体，一路闯到了终点。", icon: "🧋" };

    ctx.textAlign = "center";
    ctx.font = "120px sans-serif";
    ctx.fillText(end.icon || "🧋", W / 2, 380);

    ctx.fillStyle = YELLOW;
    ctx.font = "900 24px -apple-system, 'PingFang SC', sans-serif";
    ctx.fillText(end.rarity || "SR", W / 2, 434);

    ctx.fillStyle = INK;
    ctx.font = "900 44px -apple-system, 'PingFang SC', sans-serif";
    ctx.fillText((end.title || "奇葩结局").slice(0, 14), W / 2, 500);

    box(44, 540, W - 88, 190, "#FFFFFF", INK, 22);
    ctx.fillStyle = INK;
    ctx.font = "700 24px -apple-system, 'PingFang SC', sans-serif";
    ctx.textAlign = "left";
    wrapText(end.desc || "", 68, 586, W - 136, 34, 4);

    box(44, 760, W - 88, 112, "#F3E8FF", INK, 20);
    ctx.fillStyle = PURPLE;
    ctx.font = "900 24px -apple-system, 'PingFang SC', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("耐造分 " + (snap.score || 0) + " · 闯关 " + snap.chapterId + "/10 站 · 图鉴 " + snap.endingCount + "/8", W / 2, 806);
    ctx.fillStyle = INK;
    ctx.font = "800 20px -apple-system, 'PingFang SC', sans-serif";
    ctx.fillText((snap.rankSummary || "本机成绩已记录").slice(0, 28), W / 2, 844);

    ctx.fillStyle = "rgba(30,27,46,0.6)";
    ctx.font = "800 22px -apple-system, 'PingFang SC', sans-serif";
    ctx.fillText("你也来钻一口，看看抽到什么结局？", W / 2, 934);
  }

  function renderFrame() {
    if (!ctx) return;
    var t = (Date.now() - startTime) / 1000;
    var snap = (window.FragileGame && window.FragileGame.getSnapshot)
      ? window.FragileGame.getSnapshot()
      : { stage: "exterior", nickname: "小红书玩家", shield: 100, inventory: [], speech: "", partTitle: "", buffName: "", chapterId: 1, dialog: "" };

    drawBackground(t);

    if (snap.stage === "interior") {
      drawInterior(snap, t);
    } else if (snap.stage === "ending") {
      drawEnding(snap);
    } else {
      drawExterior(snap, t);
    }

    drawFooter(snap);
  }

  function loop() {
    if (!isRecording) return;
    renderFrame();
    rafId = requestAnimationFrame(loop);
  }

  function begin() {
    initCanvas();
    renderFrame();

    var mime = pickMime();
    var videoStream;
    try {
      videoStream = canvas.captureStream(30);
    } catch (e) {
      fail("当前环境不支持网页录屏");
      return;
    }

    var audioTrack = (window.FragileAudio && typeof window.FragileAudio.connectRecordingAudio === "function")
      ? window.FragileAudio.connectRecordingAudio()
      : null;
    var tracks = [];
    if (videoStream.getVideoTracks().length) tracks.push(videoStream.getVideoTracks()[0]);
    if (audioTrack) tracks.push(audioTrack);
    var stream = new MediaStream(tracks);

    var mrecOpts = { videoBitsPerSecond: VIDEO_BPS, audioBitsPerSecond: AUDIO_BPS };
    if (mime) mrecOpts.mimeType = mime;

    try {
      mediaRecorder = new MediaRecorder(stream, mrecOpts);
    } catch (e) {
      try {
        mediaRecorder = new MediaRecorder(stream);
      } catch (err) {
        fail("录屏启动失败：" + ((err && err.message) || err));
        return;
      }
    }

    chunks = [];
    totalBytes = 0;
    stopping = false;
    isRecording = true;
    startTime = Date.now();

    mediaRecorder.ondataavailable = function (e) {
      if (e.data && e.data.size > 0) {
        chunks.push(e.data);
        totalBytes += e.data.size;
        if (totalBytes >= MAX_BYTES && isRecording) {
          stop();
        }
      }
    };

    mediaRecorder.onstop = function () {
      finish(actualMime || mediaRecorder.mimeType || "video/webm");
    };

    mediaRecorder.onerror = function () {
      fail("录制过程中断");
    };

    mediaRecorder.start(500);
    actualMime = mediaRecorder.mimeType || mime || "video/webm";
    loop();

    clearTimeout(autoStopTimer);
    autoStopTimer = setTimeout(function () {
      if (isRecording) stop();
    }, DURATION_MS);
  }

  function fail(msg) {
    isRecording = false;
    clearTimeout(autoStopTimer);
    if (rafId) cancelAnimationFrame(rafId);
    if (opts && typeof opts.onError === "function") opts.onError(msg);
  }

  function finish(mime) {
    isRecording = false;
    clearTimeout(autoStopTimer);
    if (rafId) cancelAnimationFrame(rafId);

    var blob = new Blob(chunks, { type: (mime || "video/webm").split(";")[0] });
    chunks = [];
    if (!blob || blob.size === 0) {
      fail("这次没有录到画面");
      return;
    }
    var seconds = Math.max(1, Math.round((Date.now() - startTime) / 1000));
    if (opts && typeof opts.onFinish === "function") {
      opts.onFinish({ blob: blob, bytes: blob.size, seconds: seconds, mime: mime });
    }
  }

  function start(options) {
    if (isRecording) return;
    opts = options || {};
    if (!window.MediaRecorder) {
      fail("当前环境不支持网页录屏");
      return;
    }

    loadHero().then(function () {
      begin();
    });
  }

  function stop() {
    if (!isRecording || stopping) return;
    stopping = true;
    isRecording = false;
    clearTimeout(autoStopTimer);
    if (rafId) cancelAnimationFrame(rafId);
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      try { mediaRecorder.stop(); } catch (e) { finish(mediaRecorder.mimeType); }
    }
  }

  function getSecondsLeft() {
    if (!isRecording) return 0;
    return Math.max(0, Math.ceil((DURATION_MS - (Date.now() - startTime)) / 1000));
  }

  return {
    start: start,
    stop: stop,
    isRecording: function () { return isRecording; },
    getSecondsLeft: getSecondsLeft,
    DURATION_MS: DURATION_MS,
    MAX_BYTES: MAX_BYTES
  };
});
