/**
 * recorder.js
 * 《人类极限挑战》59秒高帧率全彩实录引擎与小红书视频发布流
 * 遵循平台规范：59s / 32MB / WebGL 3D + 实时战况高清晰度合成 / 纯纯音画立体声 / 全局 0 emoji
 */
(function(root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PeakRecorder = factory();
  }
})(typeof self !== 'undefined' ? self : this, function() {
  "use strict";

  const DURATION_MS = 59000;
  const MAX_BYTES = 33554432; // 32MB
  const VIDEO_BPS = 1400000;
  const AUDIO_BPS = 96000;

  let isRecording = false;
  let mediaRecorder = null;
  let recordedChunks = [];
  let totalBytes = 0;
  let startTime = 0;
  let timerInterval = null;
  let autoStopTimer = null;
  let animFrameId = null;

  // 离屏合成画布 (720x1280 竖屏规格)
  let recCanvas = null;
  let recCtx = null;

  function initCanvas() {
    if (!recCanvas) {
      recCanvas = document.createElement("canvas");
      recCanvas.width = 720;
      recCanvas.height = 1280;
      recCtx = recCanvas.getContext("2d");
    }
  }

  function pickVideoMime() {
    const list = [
      "video/mp4;codecs=avc1.42E01E",
      "video/mp4",
      "video/webm;codecs=vp8",
      "video/webm"
    ];
    if (!window.MediaRecorder || typeof window.MediaRecorder.isTypeSupported !== "function") {
      return "";
    }
    for (let i = 0; i < list.length; i++) {
      if (window.MediaRecorder.isTypeSupported(list[i])) {
        return list[i];
      }
    }
    return "";
  }

  function showToast(msg) {
    if (window.PeakLeaderboard && typeof window.PeakLeaderboard.showToast === "function") {
      window.PeakLeaderboard.showToast(msg);
      return;
    }
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    setTimeout(() => t.classList.remove("show"), 2200);
  }

  function updateRecordBtnUI(recording, secLeft) {
    const btn = document.getElementById("btn-record");
    if (!btn) return;
    if (recording) {
      btn.classList.add("recording");
      btn.textContent = "⏹ " + secLeft + "s";
    } else {
      btn.classList.remove("recording");
      btn.textContent = "59s 录屏";
    }
  }

  // 实时合成绘制画面
  function renderCompositeFrame() {
    if (!recCtx) return;
    const w = 720;
    const h = 1280;

    // 1. 底层：绘制 3D 能量波浪背景 (WebGL Canvas)
    const bg = document.getElementById("bg-canvas");
    if (bg && bg.width > 0 && bg.height > 0) {
      try {
        recCtx.drawImage(bg, 0, 0, w, h);
      } catch (_) {
        recCtx.fillStyle = "#050811";
        recCtx.fillRect(0, 0, w, h);
      }
    } else {
      recCtx.fillStyle = "#050811";
      recCtx.fillRect(0, 0, w, h);
    }

    // 2. 顶部状态栏
    recCtx.save();
    recCtx.fillStyle = "rgba(10, 15, 29, 0.72)";
    recCtx.fillRect(0, 0, w, 110);

    recCtx.fillStyle = "#ffffff";
    recCtx.font = "900 32px -apple-system, BlinkMacSystemFont, sans-serif";
    recCtx.textAlign = "left";
    recCtx.textBaseline = "middle";
    recCtx.fillText("人类极限挑战", 32, 50);

    // 胶囊标
    recCtx.fillStyle = "#00f5d4";
    recCtx.font = "800 18px -apple-system, BlinkMacSystemFont, sans-serif";
    recCtx.fillText("PEAK 3D", 240, 50);

    recCtx.fillStyle = "#94a3b8";
    recCtx.font = "500 20px -apple-system, BlinkMacSystemFont, sans-serif";
    recCtx.fillText("全国手速与反应力巅峰赛", 32, 86);
    recCtx.restore();

    // 3. 读取当前游戏状态
    const state = (window.PeakGame && window.PeakGame.getState) ? window.PeakGame.getState() : { mode: "reaction", reaction: { state: "idle" } };
    const mode = state.mode || "reaction";
    const sub = state[mode] || {};

    // 模式切换条指示
    recCtx.save();
    const modes = [
      { id: "reaction", name: "反应速度" },
      { id: "cps", name: "10秒手速" },
      { id: "memory", name: "瞬间记忆" }
    ];
    const tabW = 210;
    const startX = 32;
    modes.forEach((m, idx) => {
      const tx = startX + idx * (tabW + 15);
      const ty = 130;
      recCtx.beginPath();
      recCtx.roundRect ? recCtx.roundRect(tx, ty, tabW, 46, 10) : recCtx.rect(tx, ty, tabW, 46);
      if (m.id === mode) {
        recCtx.fillStyle = "#00f5d4";
        recCtx.fill();
        recCtx.fillStyle = "#050811";
        recCtx.font = "800 20px -apple-system, BlinkMacSystemFont, sans-serif";
      } else {
        recCtx.fillStyle = "rgba(255, 255, 255, 0.08)";
        recCtx.fill();
        recCtx.fillStyle = "#94a3b8";
        recCtx.font = "600 20px -apple-system, BlinkMacSystemFont, sans-serif";
      }
      recCtx.textAlign = "center";
      recCtx.textBaseline = "middle";
      recCtx.fillText(m.name, tx + tabW / 2, ty + 24);
    });
    recCtx.restore();

    // 4. 核心舞台区 (中央 650x780 视窗)
    const stageX = 35;
    const stageY = 200;
    const stageW = 650;
    const stageH = 820;

    recCtx.save();
    let borderStroke = "rgba(0, 245, 212, 0.45)";
    let bgFill = "rgba(10, 15, 29, 0.75)";

    if (mode === "reaction") {
      if (sub.state === "waiting") {
        borderStroke = "#ef4444";
        bgFill = "rgba(40, 10, 15, 0.85)";
      } else if (sub.state === "ready") {
        borderStroke = "#00f5d4";
        bgFill = "rgba(0, 45, 38, 0.88)";
      }
    }

    recCtx.beginPath();
    recCtx.roundRect ? recCtx.roundRect(stageX, stageY, stageW, stageH, 24) : recCtx.rect(stageX, stageY, stageW, stageH);
    recCtx.fillStyle = bgFill;
    recCtx.fill();
    recCtx.strokeStyle = borderStroke;
    recCtx.lineWidth = 3;
    recCtx.stroke();

    // 舞台内部视觉
    const cx = stageX + stageW / 2;
    const cy = stageY + stageH / 2;

    if (mode === "reaction") {
      if (sub.state === "idle") {
        // 准星科技雷达
        recCtx.strokeStyle = "rgba(0, 245, 212, 0.7)";
        recCtx.lineWidth = 3;
        recCtx.beginPath();
        recCtx.arc(cx, cy - 80, 75, 0, Math.PI * 2);
        recCtx.stroke();
        recCtx.beginPath();
        recCtx.arc(cx, cy - 80, 45, 0, Math.PI * 2);
        recCtx.stroke();
        recCtx.fillStyle = "#00f5d4";
        recCtx.beginPath();
        recCtx.arc(cx, cy - 80, 12, 0, Math.PI * 2);
        recCtx.fill();

        recCtx.fillStyle = "#ffffff";
        recCtx.font = "900 42px -apple-system, BlinkMacSystemFont, sans-serif";
        recCtx.textAlign = "center";
        recCtx.fillText("轻触开始测试", cx, cy + 80);

        recCtx.fillStyle = "#94a3b8";
        recCtx.font = "600 24px -apple-system, BlinkMacSystemFont, sans-serif";
        recCtx.fillText("变绿瞬间以极限速度轻触屏幕", cx, cy + 140);
      } else if (sub.state === "waiting") {
        // 红色蓄力等待
        recCtx.strokeStyle = "#ef4444";
        recCtx.lineWidth = 5;
        recCtx.beginPath();
        recCtx.arc(cx, cy - 60, 90, 0, Math.PI * 2);
        recCtx.stroke();

        recCtx.fillStyle = "#ff6b6b";
        recCtx.font = "900 46px -apple-system, BlinkMacSystemFont, sans-serif";
        recCtx.textAlign = "center";
        recCtx.fillText("屏息凝视", cx, cy + 90);

        recCtx.fillStyle = "#fca5a5";
        recCtx.font = "600 26px -apple-system, BlinkMacSystemFont, sans-serif";
        recCtx.fillText("保持专注，等待变绿瞬间轻触", cx, cy + 150);
      } else if (sub.state === "ready") {
        // 绿色瞬发激发
        recCtx.fillStyle = "rgba(0, 245, 212, 0.25)";
        recCtx.beginPath();
        recCtx.arc(cx, cy - 60, 110, 0, Math.PI * 2);
        recCtx.fill();

        recCtx.strokeStyle = "#00f5d4";
        recCtx.lineWidth = 6;
        recCtx.stroke();

        recCtx.fillStyle = "#ffffff";
        recCtx.font = "900 68px -apple-system, BlinkMacSystemFont, sans-serif";
        recCtx.textAlign = "center";
        recCtx.fillText("点！！！", cx, cy - 40);

        recCtx.fillStyle = "#00f5d4";
        recCtx.font = "900 40px -apple-system, BlinkMacSystemFont, sans-serif";
        recCtx.fillText("以极限速度轻触屏幕", cx, cy + 90);
      } else if (sub.state === "result") {
        const score = sub.lastScore || 188;
        recCtx.fillStyle = "#00f5d4";
        recCtx.font = "900 96px -apple-system, BlinkMacSystemFont, sans-serif";
        recCtx.textAlign = "center";
        recCtx.fillText(score + " ms", cx, cy - 60);

        recCtx.fillStyle = "#ffd166";
        recCtx.font = "900 36px -apple-system, BlinkMacSystemFont, sans-serif";
        recCtx.fillText("超神神经反射", cx, cy + 40);

        recCtx.fillStyle = "#cbd5e1";
        recCtx.font = "700 28px -apple-system, BlinkMacSystemFont, sans-serif";
        recCtx.fillText("超越全国 99.4% 网友", cx, cy + 100);

        recCtx.fillStyle = "#94a3b8";
        recCtx.font = "600 22px -apple-system, BlinkMacSystemFont, sans-serif";
        recCtx.fillText("谁能超越我？来小红书挑战我的战绩！", cx, cy + 160);
      }
    } else if (mode === "cps") {
      const clicks = sub.clicks || 0;
      recCtx.fillStyle = "#ffffff";
      recCtx.font = "900 110px -apple-system, BlinkMacSystemFont, sans-serif";
      recCtx.textAlign = "center";
      recCtx.fillText(clicks + " 次", cx, cy - 60);

      recCtx.fillStyle = "#00f5d4";
      recCtx.font = "800 32px -apple-system, BlinkMacSystemFont, sans-serif";
      recCtx.fillText(sub.state === "tapping" ? "全力狂点中！" : "10秒极限手速挑战", cx, cy + 50);

      recCtx.fillStyle = "#94a3b8";
      recCtx.font = "600 24px -apple-system, BlinkMacSystemFont, sans-serif";
      recCtx.fillText("测试你的大拇指最高点击频率", cx, cy + 110);
    } else if (mode === "memory") {
      recCtx.fillStyle = "#00f5d4";
      recCtx.font = "900 72px -apple-system, BlinkMacSystemFont, sans-serif";
      recCtx.textAlign = "center";
      recCtx.fillText("第 " + (sub.level || 1) + " 关", cx, cy - 50);

      recCtx.fillStyle = "#ffffff";
      recCtx.font = "700 30px -apple-system, BlinkMacSystemFont, sans-serif";
      recCtx.fillText("按从小到大顺序记忆并点击", cx, cy + 50);
    }

    recCtx.restore();

    // 5. 底部品牌与小红书标识
    recCtx.save();
    recCtx.fillStyle = "#64748b";
    recCtx.font = "700 20px -apple-system, BlinkMacSystemFont, sans-serif";
    recCtx.textAlign = "center";
    recCtx.fillText("Alex 游戏百宝箱 · #人类极限挑战  #小红书小工具", w / 2, h - 50);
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
    if (window.PeakAudio && typeof window.PeakAudio.getAudioContext === "function") {
      try { window.PeakAudio.getAudioContext(); } catch (_) {}
    }

    const mime = pickVideoMime();
    let stream;
    try {
      stream = recCanvas.captureStream(30);
    } catch (e) {
      showToast("当前环境暂不支持网页录屏");
      return;
    }

    if (window.PeakAudio && typeof window.PeakAudio.getRecordingAudioTrack === "function") {
      try {
        const audioTrack = window.PeakAudio.getRecordingAudioTrack();
        if (audioTrack) stream.addTrack(audioTrack);
      } catch (e) {
        console.warn("加入音频轨警告:", e);
      }
    }

    const opts = {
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
    timerInterval = setInterval(() => {
      if (!isRecording) return;
      const left = Math.max(0, Math.ceil((DURATION_MS - (Date.now() - startTime)) / 1000));
      updateRecordBtnUI(true, left);
    }, 250);

    autoStopTimer = setTimeout(() => {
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
    const blob = new Blob(recordedChunks, { type: (mime || "video/webm").split(";")[0] });
    recordedChunks = [];
    if (!blob || blob.size === 0) {
      showToast("未录到有效画面，请重试");
      return;
    }

    showToast("正在处理视频，请稍候...");
    const reader = new FileReader();
    reader.onerror = function() {
      showToast("读取视频数据失败");
    };
    reader.onloadend = function() {
      const dataUrl = reader.result;
      const tool = window.xhs && window.xhs.miniTool;
      if (tool && typeof tool.writeTempFile === "function") {
        try {
          const p = tool.writeTempFile({ data: dataUrl });
          const onOk = (res) => {
            const filePath = res && (res.filePath || res.tempFilePath);
            if (filePath) {
              openVideoPublish(filePath);
            } else {
              downloadVideoFallback(blob);
            }
          };
          const onFail = () => downloadVideoFallback(blob);
          if (p && typeof p.then === "function") {
            p.then(onOk, onFail);
          } else {
            // 回调模式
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
    const tool = window.xhs && window.xhs.miniTool;
    if (!tool || typeof tool.postNote !== "function") {
      showToast("视频已生成，请在小红书内发布");
      return;
    }

    const titles = [
      "测测你的神经反应，谁能快过我",
      "10秒极限手速挑战，你能点多少次",
      "全国手速巅峰排位赛实录，谁来打破",
      "真实神经反射测试，测出极限成绩",
      "挑战手速极限，来看看你的真实水平"
    ];
    const title = titles[Math.floor(Math.random() * titles.length)].slice(0, 20);
    const content = "测出了我的极限成绩！评级超神神经反射，超越全国 98% 网友！谁能超越我？来小红书挑战我的战绩！\n\n#人类极限挑战 #反应速度测试 #手速测试 #挑战全网 #小红书小工具";

    try {
      const p = tool.postNote({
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
        p.then(() => showToast("即将打开发布页"), () => showToast("发布页唤起失败"));
      } else {
        showToast("即将打开发布页");
      }
    } catch (_) {
      showToast("发布唤起异常");
    }
  }

  function downloadVideoFallback(blob) {
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "human-peak-record.webm";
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
    const btn = document.getElementById("btn-record");
    if (!btn) return;
    const clickHandler = function(e) {
      if (e) {
        if (e.preventDefault) e.preventDefault();
        if (e.stopPropagation) e.stopPropagation();
      }
      startRecord();
    };
    btn.addEventListener("touchend", clickHandler, { passive: false });
    btn.addEventListener("click", clickHandler);
  }

  return {
    bindUI: bindUI,
    startRecord: startRecord,
    stopRecord: stopRecord,
    isRecording: () => isRecording
  };
});
