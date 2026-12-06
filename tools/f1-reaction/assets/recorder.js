(function (root) {
  'use strict';

  var isRecording = false;
  var mediaRecorder = null;
  var recChunks = [];
  var recBytes = 0;
  var recStartAt = 0;
  var recTimer = null;
  var recTickTimer = null;
  var boundStream = null;
  var lastBlob = null;
  var lastTempPath = '';

  var MAX_MS = (root.F1Config && root.F1Config.recordFsMaxMs) || 59000;
  var MAX_BYTES = (root.F1Config && root.F1Config.recordFsMaxBytes) || 33554432;

  function pickMimeType() {
    if (typeof MediaRecorder === 'undefined') return '';
    var types = [
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    for (var i = 0; i < types.length; i++) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(types[i])) {
        return types[i];
      }
    }
    return '';
  }

  function cleanupStream() {
    if (boundStream && typeof boundStream.getTracks === 'function') {
      var tracks = boundStream.getTracks();
      for (var i = 0; i < tracks.length; i++) {
        try { tracks[i].stop(); } catch (e) {}
      }
    }
    boundStream = null;
  }

  function writeTempDataUrl(mt, dataUrl, suffix) {
    return new Promise(function (resolve, reject) {
      if (!mt || typeof mt.writeTempFile !== 'function') {
        reject(new Error('no-writeTempFile'));
        return;
      }
      var done = false;
      var ok = function (r) { if (!done) { done = true; resolve(r); } };
      var fail = function (e) { if (!done) { done = true; reject(e); } };
      try {
        var ret = mt.writeTempFile({
          data: dataUrl,
          suffix: suffix || '.mp4',
          success: ok,
          fail: fail
        });
        if (ret && typeof ret.then === 'function') {
          ret.then(ok, fail);
        }
      } catch (e) {
        fail(e);
      }
    });
  }

  function downloadVideoBlob(blob, filename) {
    var objUrl = '';
    try {
      objUrl = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = objUrl;
      a.download = filename || 'f1-reaction-record.webm';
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
    if (!mt || !filePath || typeof mt.removeTempFile !== 'function') return;
    try { mt.removeTempFile({ filePath: filePath }); } catch (e) {}
  }

  var F1Recorder = {
    isRecording: function () {
      return isRecording;
    },

    getLastBlob: function () {
      return lastBlob;
    },

    start: function (canvasEl, opts) {
      if (isRecording) return false;
      opts = opts || {};
      if (!canvasEl || typeof canvasEl.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
        if (opts.onError) opts.onError(new Error('当前环境暂不支持 Canvas 录屏'));
        return false;
      }

      recChunks = [];
      recBytes = 0;
      recStartAt = Date.now();
      lastBlob = null;

      try {
        var videoStream = canvasEl.captureStream(root.F1Config ? root.F1Config.recordFps : 30);
        var videoTrack = videoStream.getVideoTracks ? videoStream.getVideoTracks()[0] : null;
        if (!videoTrack) {
          if (opts.onError) opts.onError(new Error('无法获取视频轨道'));
          return false;
        }

        var tracks = [videoTrack];
        if (root.F1Audio && typeof root.F1Audio.connectRecordingAudio === 'function') {
          var audioTrack = root.F1Audio.connectRecordingAudio();
          if (audioTrack) {
            tracks.push(audioTrack);
          }
        }

        var combinedStream = new MediaStream(tracks);
        boundStream = combinedStream;

        var mimeType = pickMimeType();
        var recOpts = { videoBitsPerSecond: 1600000, audioBitsPerSecond: 96000 };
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
            if (recBytes >= MAX_BYTES) {
              F1Recorder.stop();
            }
          }
        };

        mediaRecorder.onstop = function () {
          isRecording = false;
          if (recTimer) { clearTimeout(recTimer); recTimer = null; }
          if (recTickTimer) { clearInterval(recTickTimer); recTickTimer = null; }
          if (root.F1Audio && typeof root.F1Audio.disconnectRecordingAudio === 'function') {
            root.F1Audio.disconnectRecordingAudio();
          }
          cleanupStream();

          var usedMime = (mediaRecorder && mediaRecorder.mimeType) || mimeType || 'video/webm';
          var blob = new Blob(recChunks, { type: usedMime.split(';')[0] });
          recChunks = [];
          lastBlob = blob;
          if (!blob || !blob.size) {
            if (opts.onError) opts.onError(new Error('未录到有效画面，请重试'));
            return;
          }
          var blobUrl = '';
          try {
            blobUrl = URL.createObjectURL(blob);
          } catch (e) {}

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
          if (isRecording) F1Recorder.stop();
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
        if (mediaRecorder.state !== 'inactive') {
          mediaRecorder.stop();
          return true;
        }
      } catch (e) {}
      isRecording = false;
      return false;
    },

    postVideoNote: function (blob, meta, callback) {
      var mt = root.xhs && root.xhs.miniTool;
      var cfg = root.F1Config || {};
      var secs = (meta && meta.secs) || 10;
      var bestMs = (meta && Number(meta.bestMs)) || 0;
      var bestText = bestMs > 0 ? ((bestMs / 1000).toFixed(3) + '秒') : '';
      var tierTitle = (meta && meta.tierTitle) || '';
      var duelHeadline = (meta && meta.duelHeadline) || '';
      var title = bestMs > 0
        ? (bestMs <= 185
          ? ('F1发车' + bestText + '！领先现役冠军幽灵车')
          : ('五灯全灭弹射' + bestText + '！你能跑进0.2s吗')).slice(0, 20)
        : ('五盏红灯熄灭瞬间，你能跑进0.2秒吗').slice(0, 20);
      var content = bestMs > 0
        ? ((cfg.toolTag || '#小红书小工具') + ' 刚在《F1 极速发车反应》录了一段 ' + secs + ' 秒围场座舱实录！\n' +
          '五盏红灯依次点亮伴随 V6 引擎蓄力轰鸣，全灭瞬间弹射起步跑出 ' + bestText +
          (tierTitle ? ('（' + tierTitle + '）') : '') +
          (duelHeadline ? ('，直道对决：' + duelHeadline) : '') +
          '。\n15 颗换挡 LED 拉满的紧张感太上头了，你们第一把测出多少秒？评论区晒成绩比比手速！\n\n' +
          (cfg.brandTag || '#Alex游戏百宝箱') + ' #F1极速发车反应 #反应速度测试 #F1发车')
        : ((cfg.toolTag || '#小红书小工具') + ' 实录 ' + secs + ' 秒《F1 极速发车反应》围场座舱挑战！\n' +
          '五盏红灯按 0.85 秒节奏依次点亮，随机潜伏后全灭瞬间弹射起步，还能和 0.185 秒现役冠军幽灵车直道同框冲刺。分享给朋友一起来测毫秒反应！\n\n' +
          (cfg.brandTag || '#Alex游戏百宝箱') + ' #F1极速发车反应 #反应速度测试 #手速挑战');

      if (!mt || typeof mt.postNote !== 'function' || typeof mt.writeTempFile !== 'function' || !blob) {
        if (blob) {
          downloadVideoBlob(blob, 'f1-reaction-' + secs + 's.webm');
          if (callback) callback(false, '已录制 ' + secs + ' 秒视频，请在小红书 App 内发布');
        } else {
          if (callback) callback(false, '未录到有效视频，请重试');
        }
        return;
      }

      if (lastTempPath) {
        cleanupTemp(mt, lastTempPath);
        lastTempPath = '';
      }

      try {
        var fr = new FileReader();
        fr.onerror = function () {
          if (callback) callback(false, '视频读取失败');
        };
        fr.onloadend = function () {
          if (!fr.result) {
            if (callback) callback(false, '视频转码失败');
            return;
          }
          var writtenPath = '';
          writeTempDataUrl(mt, fr.result, '.mp4').then(function (r) {
            writtenPath = (r && (r.filePath || r.tempFilePath)) || '';
            if (!writtenPath) throw new Error('no-video-file');
            lastTempPath = writtenPath;
            return new Promise(function (resolve, reject) {
              var settled = false;
              var onOk = function (res) { if (!settled) { settled = true; resolve(res); } };
              var onFail = function (err) { if (!settled) { settled = true; reject(err); } };
              try {
                var ret = mt.postNote({
                  title: title,
                  content: content,
                  pageType: 'video_publish',
                  mediaInfo: { video_resources: { video_url: writtenPath } },
                  success: onOk,
                  fail: onFail
                });
                if (ret && typeof ret.then === 'function') {
                  ret.then(onOk, onFail);
                }
              } catch (postErr) {
                onFail(postErr);
              }
            });
          }).then(function () {
            if (callback) callback(true, '即将打开视频笔记发布页');
            var fp = writtenPath;
            setTimeout(function () {
              cleanupTemp(mt, fp);
              if (lastTempPath === fp) lastTempPath = '';
            }, 15000);
          }, function () {
            if (writtenPath) {
              cleanupTemp(mt, writtenPath);
              if (lastTempPath === writtenPath) lastTempPath = '';
            }
            if (callback) callback(false, '视频发布唤起失败，请重试');
          });
        };
        fr.readAsDataURL(blob);
      } catch (e) {
        if (callback) callback(false, '视频处理异常');
      }
    }
  };

  root.F1Recorder = F1Recorder;
})(typeof window !== 'undefined' ? window : this);
