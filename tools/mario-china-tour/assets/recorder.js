// 马里奥中国城市巡游 3D - 59 秒带音轨录屏与小红书视频笔记发布引擎
(function (root) {
  "use strict";

  var isRecording = false;
  var mediaRecorder = null;
  var recChunks = [];
  var recBytes = 0;
  var recStartAt = 0;
  var recTimer = null;
  var recTickTimer = null;
  var boundStream = null;
  var lastBlob = null;
  var lastTempPath = "";

  var cfg = root.GGEMU_CONFIG || {};
  var MAX_MS = cfg.recordFsMaxMs || 59000;
  var MAX_BYTES = cfg.recordFsMaxBytes || 33554432;

  function pickMimeType() {
    if (typeof MediaRecorder === "undefined") return "";
    var types = [
      "video/mp4;codecs=avc1.42E01E",
      "video/mp4;codecs=avc1,mp4a.40.2",
      "video/mp4",
      "video/webm;codecs=vp8,opus",
      "video/webm;codecs=vp8",
      "video/webm"
    ];
    for (var i = 0; i < types.length; i++) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(types[i])) {
        return types[i];
      }
    }
    return "";
  }

  function cleanupStream() {
    if (boundStream && typeof boundStream.getTracks === "function") {
      var tracks = boundStream.getTracks();
      for (var i = 0; i < tracks.length; i++) {
        if (tracks[i] && tracks[i].kind === "video") {
          try { tracks[i].stop(); } catch (e) {}
        }
      }
    }
    boundStream = null;
  }

  function writeTempDataUrl(mt, dataUrl, suffix) {
    return new Promise(function (resolve, reject) {
      if (!mt || typeof mt.writeTempFile !== "function") {
        reject(new Error("no-writeTempFile"));
        return;
      }
      var done = false;
      var ok = function (r) { if (!done) { done = true; resolve(r); } };
      var fail = function (e) { if (!done) { done = true; reject(e); } };
      try {
        var ret = mt.writeTempFile({
          data: dataUrl,
          suffix: suffix || ".mp4",
          success: ok,
          fail: fail
        });
        if (ret && typeof ret.then === "function") ret.then(ok, fail);
      } catch (e) {
        fail(e);
      }
    });
  }

  function downloadVideoBlob(blob, filename) {
    var objUrl = "";
    try {
      objUrl = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = objUrl;
      a.download = filename || "mario-china-tour-59s.webm";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {
    } finally {
      if (objUrl) {
        setTimeout(function () {
          try { URL.revokeObjectURL(objUrl); } catch (e) {}
        }, 10000);
      }
    }
  }

  function cleanupTemp(mt, filePath) {
    if (!mt || !filePath || typeof mt.removeTempFile !== "function") return;
    try { mt.removeTempFile({ filePath: filePath }); } catch (e) {}
  }

  var Recorder = {
    MAX_MS: MAX_MS,
    MAX_BYTES: MAX_BYTES,

    isRecording: function () {
      return isRecording;
    },

    getLastBlob: function () {
      return lastBlob;
    },

    start: function (canvasEl, opts) {
      if (isRecording) return false;
      opts = opts || {};
      if (!canvasEl || typeof canvasEl.captureStream !== "function" || typeof MediaRecorder === "undefined") {
        if (opts.onError) opts.onError(new Error("当前环境暂不支持 Canvas 录屏"));
        return false;
      }

      recChunks = [];
      recBytes = 0;
      recStartAt = Date.now();
      lastBlob = null;

      try {
        var videoStream = canvasEl.captureStream(30);
        var videoTrack = videoStream.getVideoTracks ? videoStream.getVideoTracks()[0] : null;
        if (!videoTrack) {
          if (opts.onError) opts.onError(new Error("无法获取视频轨道"));
          return false;
        }

        var tracks = [videoTrack];
        var AudioMod = root.MCT_AUDIO || root.MWT_AUDIO;
        if (AudioMod && typeof AudioMod.connectRecordingAudio === "function") {
          var audioTrack = AudioMod.connectRecordingAudio();
          if (audioTrack && audioTrack.readyState === "live") {
            tracks.push(audioTrack);
          }
        }

        var combinedStream = new MediaStream(tracks);
        boundStream = combinedStream;

        var mimeType = pickMimeType();
        var recOpts = { videoBitsPerSecond: 1800000, audioBitsPerSecond: 96000 };
        if (mimeType) recOpts.mimeType = mimeType;
        try {
          mediaRecorder = new MediaRecorder(combinedStream, recOpts);
        } catch (optErr) {
          mediaRecorder = new MediaRecorder(combinedStream);
        }

        mediaRecorder.ondataavailable = function (e) {
          if (e.data && e.data.size > 0) {
            recChunks.push(e.data);
            recBytes += e.data.size;
            if (recBytes >= MAX_BYTES) Recorder.stop();
          }
        };

        mediaRecorder.onstop = function () {
          isRecording = false;
          if (recTimer) { clearTimeout(recTimer); recTimer = null; }
          if (recTickTimer) { clearInterval(recTickTimer); recTickTimer = null; }
          cleanupStream();

          var usedMime = (mediaRecorder && mediaRecorder.mimeType) || mimeType || "video/webm";
          var blob = new Blob(recChunks, { type: usedMime.split(";")[0] });
          recChunks = [];
          lastBlob = blob;
          if (!blob || !blob.size) {
            if (opts.onError) opts.onError(new Error("未录到有效画面，请重试"));
            return;
          }
          var blobUrl = "";
          try { blobUrl = URL.createObjectURL(blob); } catch (e) {}
          if (opts.onFinish) {
            opts.onFinish({
              blob: blob,
              url: blobUrl,
              sizeBytes: recBytes,
              durationMs: Math.max(1000, Date.now() - recStartAt)
            });
          }
        };

        mediaRecorder.start(400);
        isRecording = true;
        if (opts.onStart) opts.onStart();

        recTimer = setTimeout(function () {
          if (isRecording) Recorder.stop();
        }, MAX_MS);

        recTickTimer = setInterval(function () {
          if (!isRecording) return;
          var elapsed = Date.now() - recStartAt;
          var remaining = Math.max(0, MAX_MS - elapsed);
          if (opts.onTick) opts.onTick(elapsed, remaining);
        }, 300);

        return true;
      } catch (err) {
        isRecording = false;
        cleanupStream();
        if (opts.onError) opts.onError(err);
        return false;
      }
    },

    stop: function () {
      if (!isRecording || !mediaRecorder) {
        isRecording = false;
        return false;
      }
      try {
        if (mediaRecorder.state !== "inactive") {
          mediaRecorder.stop();
          return true;
        }
      } catch (e) {}
      isRecording = false;
      return false;
    },

    postVideoNote: function (blob, meta, callback) {
      var mt = root.xhs && root.xhs.miniTool;
      var secs = (meta && meta.secs) || 10;
      var cityName = (meta && meta.cityName) || "北京";
      var score = (meta && Number(meta.score)) || 0;
      var title = ("3D马里奥打卡" + cityName + "！八城实景巡游").slice(0, 20);
      var content =
        "刚在 3D 全屏版《马里奥中国城市巡游》录了 " + secs + " 秒实况（当前站点：" + cityName +
        (score > 0 ? "，本局得分 " + score : "") +
        "）！\n故宫天坛、洪崖洞轻轨、熊猫竹海、东方明珠、广州塔、大雁塔、冰雪大世界、西湖八座中国名城实景搭配 124 BPM 民乐无缝切换，分享给朋友看看谁的家乡最出片！\n\n" +
        "#Alex游戏百宝箱 #马里奥中国城市巡游 #3D游戏 #中国城市 #小红书小工具";

      if (!mt || typeof mt.postNote !== "function" || typeof mt.writeTempFile !== "function" || !blob) {
        if (blob) {
          downloadVideoBlob(blob, "mario-china-tour-" + secs + "s.webm");
          if (callback) callback(false, "已保存 " + secs + " 秒录屏视频，可在小红书 App 内发布");
        } else {
          if (callback) callback(false, "未录到有效视频，请重试");
        }
        return;
      }

      if (lastTempPath) {
        cleanupTemp(mt, lastTempPath);
        lastTempPath = "";
      }

      try {
        var fr = new FileReader();
        fr.onerror = function () { if (callback) callback(false, "视频读取失败"); };
        fr.onloadend = function () {
          if (!fr.result) {
            if (callback) callback(false, "视频转码失败");
            return;
          }
          var writtenPath = "";
          writeTempDataUrl(mt, fr.result, ".mp4").then(function (r) {
            writtenPath = (r && (r.filePath || r.tempFilePath)) || "";
            if (!writtenPath) throw new Error("no-video-file");
            lastTempPath = writtenPath;
            return new Promise(function (resolve, reject) {
              var settled = false;
              var onOk = function (res) { if (!settled) { settled = true; resolve(res); } };
              var onFail = function (err) { if (!settled) { settled = true; reject(err); } };
              try {
                var ret = mt.postNote({
                  title: title,
                  content: content,
                  pageType: "video_publish",
                  mediaInfo: { video_resources: { video_url: writtenPath } },
                  success: onOk,
                  fail: onFail
                });
                if (ret && typeof ret.then === "function") ret.then(onOk, onFail);
              } catch (postErr) {
                onFail(postErr);
              }
            });
          }).then(function () {
            if (callback) callback(true, "即将打开视频笔记发布页");
            var fp = writtenPath;
            setTimeout(function () {
              cleanupTemp(mt, fp);
              if (lastTempPath === fp) lastTempPath = "";
            }, 15000);
          }, function () {
            if (writtenPath) {
              cleanupTemp(mt, writtenPath);
              if (lastTempPath === writtenPath) lastTempPath = "";
            }
            if (callback) callback(false, "视频发布唤起失败，可先保存视频");
          });
        };
        fr.readAsDataURL(blob);
      } catch (e) {
        if (callback) callback(false, "视频处理异常");
      }
    }
  };

  root.MCT_RECORDER = Recorder;
})(typeof window !== "undefined" ? window : global);
