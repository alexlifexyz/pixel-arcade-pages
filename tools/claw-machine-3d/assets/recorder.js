(function (root) {
  'use strict';

  // 59 秒带音轨画布录屏与一键发布视频笔记（对齐最新正本：通用 video/mp4 优先、禁 MP4 timeslice 与 requestData、1600ms 停录兜底、仅停视频轨保音轨）
  var recorder = null;
  var recChunks = [];
  var recBytes = 0;
  var recStartAt = 0;
  var recTimer = null;
  var recTickTimer = null;
  var recStopFallbackTimer = null;
  var recPublishGuardTimer = null;
  var recStream = null;
  var recVideoTrack = null;
  var recStopping = false;
  var recBusy = false;
  var recMimeUsed = '';
  var lastTempPath = '';
  var lastBlob = null;

  function getCfg() {
    return root.CM_CONFIG || {};
  }

  function getMaxMs() {
    return getCfg().recordFsMaxMs || 59000;
  }

  function getMaxBytes() {
    return getCfg().recordFsMaxBytes || 33554432;
  }

  function pickMimeType() {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
    var list = [
      'video/mp4',
      'video/mp4;codecs=avc1.640028,mp4a.40.2',
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4;codecs=avc1.42E01E',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp8',
      'video/webm'
    ];
    for (var i = 0; i < list.length; i++) {
      if (MediaRecorder.isTypeSupported(list[i])) return list[i];
    }
    return '';
  }

  function clearTimers() {
    if (recTimer) { clearTimeout(recTimer); recTimer = null; }
    if (recTickTimer) { clearInterval(recTickTimer); recTickTimer = null; }
    if (recStopFallbackTimer) { clearTimeout(recStopFallbackTimer); recStopFallbackTimer = null; }
  }

  function cleanupStream() {
    if (recStream && typeof recStream.getTracks === 'function') {
      var tracks = recStream.getTracks();
      for (var i = 0; i < tracks.length; i++) {
        // 仅停止视频采集轨，严禁停掉 WebAudio 音轨导致页面失声
        if (tracks[i] && tracks[i].kind === 'video') {
          try { tracks[i].stop(); } catch (e) {}
        }
      }
    }
    recStream = null;
    recVideoTrack = null;
  }

  function cleanupTempFile(mt, filePath) {
    if (!filePath || !mt) return;
    try {
      if (typeof mt.removeTempFile === 'function') {
        Promise.resolve(mt.removeTempFile({ filePath: filePath })).catch(function () {});
      } else if (typeof mt.removeSavedFile === 'function') {
        Promise.resolve(mt.removeSavedFile({ filePath: filePath })).catch(function () {});
      }
    } catch (e) {}
  }

  function downloadVideoBlob(blob, filename) {
    var objUrl = '';
    try {
      objUrl = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = objUrl;
      a.download = filename || 'claw-machine-3d.mp4';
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
        var sfx = suffix || '.mp4';
        var ret = mt.writeTempFile({
          data: dataUrl,
          fileType: sfx,
          suffix: sfx,
          success: ok,
          fail: fail
        });
        if (ret && typeof ret.then === 'function') ret.then(ok, fail);
      } catch (e) {
        fail(e);
      }
    });
  }

  function callPostNote(mt, params) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var ok = function (r) { if (!done) { done = true; resolve(r); } };
      var fail = function (e) { if (!done) { done = true; reject(e); } };
      try {
        var req = Object.assign({}, params, { success: ok, fail: fail });
        var ret = mt.postNote(req);
        if (ret && typeof ret.then === 'function') ret.then(ok, fail);
        else if (!ret) ok();
      } catch (err) {
        fail(err);
      }
    });
  }

  var XhsRecorder = {
    isRecording: function () {
      return !!recorder && !recStopping;
    },

    isBusy: function () {
      return recBusy || recStopping;
    },

    getRemainSec: function () {
      var maxMs = getMaxMs();
      if (!recorder) return Math.ceil(maxMs / 1000);
      var elapsed = Math.floor((Date.now() - recStartAt) / 1000);
      return Math.max(0, Math.ceil(maxMs / 1000) - elapsed);
    },

    requestFrame: function () {
      if (recVideoTrack && typeof recVideoTrack.requestFrame === 'function') {
        try { recVideoTrack.requestFrame(); } catch (e) {}
      }
    },

    getLastBlob: function () {
      return lastBlob;
    },

    start: function (canvasEl, opts) {
      opts = opts || {};
      if (recBusy || recorder || recStopping) return false;
      if (!canvasEl || typeof canvasEl.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
        if (opts.onError) opts.onError(new Error('当前环境暂不支持画布录屏'));
        return false;
      }

      var maxMs = getMaxMs();
      var maxBytes = getMaxBytes();
      var fps = getCfg().recordFps || 30;

      function finalizeRecord(mimeHint) {
        if (!recorder && !recStopping) return;
        clearTimers();
        var usedMime = (recorder && recorder.mimeType) || mimeHint || recMimeUsed || 'video/mp4';
        if (recorder) {
          try {
            recorder.ondataavailable = null;
            recorder.onstop = null;
            recorder.onerror = null;
          } catch (e) {}
        }
        recorder = null;
        recStopping = false;
        cleanupStream();

        var secs = Math.max(1, Math.round((Date.now() - recStartAt) / 1000));
        var chunks = recChunks.slice();
        var totalBytes = recBytes;
        recChunks = [];
        recBytes = 0;

        var cleanMime = usedMime.split(';')[0] || 'video/mp4';
        var blob = chunks.length ? new Blob(chunks, { type: cleanMime }) : null;
        lastBlob = blob;

        if (!blob || !blob.size) {
          if (opts.onError) opts.onError(new Error('未录到有效画面，请重试'));
          return;
        }
        var blobUrl = '';
        try { blobUrl = URL.createObjectURL(blob); } catch (e) {}

        if (opts.onFinish) {
          opts.onFinish({
            blob: blob,
            mime: cleanMime,
            url: blobUrl,
            sizeBytes: totalBytes,
            secs: secs,
            durationMs: Math.max(1000, Date.now() - recStartAt)
          });
        }
      }

      try {
        cleanupStream();
        clearTimers();
        if (opts.onPreDraw) opts.onPreDraw();

        var mime = pickMimeType();
        recMimeUsed = mime;
        var recOpts = { videoBitsPerSecond: 1400000, audioBitsPerSecond: 96000 };
        if (mime) recOpts.mimeType = mime;

        recChunks = [];
        recBytes = 0;
        recStopping = false;

        var stream = canvasEl.captureStream(fps);
        var videoTracks = stream.getVideoTracks ? stream.getVideoTracks() : [];
        if (!videoTracks.length) {
          if (opts.onError) opts.onError(new Error('无法获取视频轨道'));
          return false;
        }
        recVideoTrack = videoTracks[0];

        var audioTrack = null;
        if (typeof opts.getAudioTrack === 'function') {
          audioTrack = opts.getAudioTrack();
        } else if (root.CM_AUDIO && typeof root.CM_AUDIO.connectRecordingAudio === 'function') {
          audioTrack = root.CM_AUDIO.connectRecordingAudio();
        }
        if (audioTrack && audioTrack.readyState === 'live') {
          try { stream.addTrack(audioTrack); } catch (e) {}
        }
        recStream = stream;

        try {
          recorder = new MediaRecorder(stream, recOpts);
        } catch (optErr) {
          recorder = new MediaRecorder(stream);
        }

        var actualMime = (recorder && recorder.mimeType) || mime || '';
        recMimeUsed = actualMime;
        recorder.ondataavailable = function (ev) {
          if (ev && ev.data && ev.data.size > 0) {
            recChunks.push(ev.data);
            recBytes += ev.data.size;
            if (recBytes >= maxBytes && !recStopping) {
              XhsRecorder.stop();
            }
          }
        };
        recorder.onstop = function () { finalizeRecord(actualMime); };
        recorder.onerror = function () { finalizeRecord(actualMime); };
        recorder._finalize = finalizeRecord;

        // MP4 严禁传 timeslice 与调 requestData，WebM 保持 500ms 分片
        if (actualMime.indexOf('mp4') >= 0 || !actualMime) {
          recorder.start();
        } else {
          recorder.start(500);
        }

        recStartAt = Date.now();
        if (opts.onStart) opts.onStart();
        if (opts.onTick) opts.onTick(0, maxMs);

        recTickTimer = setInterval(function () {
          if (recStopping || !recorder) return;
          var elapsed = Date.now() - recStartAt;
          var remaining = Math.max(0, maxMs - elapsed);
          if (opts.onTick) opts.onTick(elapsed, remaining);
          if (remaining <= 0) XhsRecorder.stop();
        }, 250);

        recTimer = setTimeout(function () {
          if (recorder && !recStopping) XhsRecorder.stop();
        }, maxMs);

        return true;
      } catch (err) {
        recorder = null;
        recStopping = false;
        cleanupStream();
        clearTimers();
        if (opts.onError) opts.onError(err);
        return false;
      }
    },

    stop: function () {
      clearTimers();
      if (!recorder) {
        recStopping = false;
        cleanupStream();
        return false;
      }
      if (recStopping) return false;
      recStopping = true;

      if (recorder.state && recorder.state !== 'inactive') {
        var fin = recorder._finalize;
        recStopFallbackTimer = setTimeout(function () {
          if (fin) fin(recMimeUsed);
        }, 1600);
        try {
          recorder.stop();
        } catch (e) {
          if (fin) fin(recMimeUsed);
        }
      } else if (recorder._finalize) {
        recorder._finalize(recMimeUsed);
      }
      return true;
    },

    postVideoNote: function (blob, meta, callback) {
      if (!blob || !blob.size) {
        if (callback) callback(false, '未录到有效画面');
        return;
      }
      recBusy = true;
      var mt = root.xhs && root.xhs.miniTool;
      var cfg = getCfg();
      meta = meta || {};
      var secs = meta.secs || 12;
      var caughtCount = meta.caughtCount || 0;
      var score = meta.score || 0;
      var lastDollName = meta.lastDollName || '';

      var title = lastDollName
        ? ('切到侧面一瞄准，一爪带走' + lastDollName).slice(0, 20)
        : (cfg.shareTitle || '切到侧面一瞄准，居然一爪带走隐藏款星光熊').slice(0, 20);

      var detailLine = caughtCount > 0
        ? ('刚刚在奶油星光娃娃机里录了 ' + secs + ' 秒实况，稳稳夹中 ' + caughtCount + ' 只盲盒拿下 ' + score + ' 分' + (lastDollName ? ('，刚收入' + lastDollName) : '') + '。')
        : '手机上也能 360 度环视机台、切侧面视角精准对位，看着三爪缓缓收紧把娃娃丢进出货口太解压了。';

      var content =
        '逛商场看到奶油色盲盒娃娃机就走不动路，这次直接把整台 3D 娃娃机搬进了手机。\n\n' +
        detailLine + '\n\n' +
        '你们第一只夹出来的是草莓猫还是隐藏款星光熊？\n\n' +
        (cfg.toolTag || '#小红书小工具') + ' ' + (cfg.brandTag || '#摸鱼解压实验室') + ' #抓娃娃机 #盲盒解压小游戏';

      var videoSuffix = (blob.type && blob.type.indexOf('webm') >= 0 && blob.type.indexOf('mp4') < 0) ? '.webm' : '.mp4';
      var doneFlag = false;

      if (recPublishGuardTimer) {
        clearTimeout(recPublishGuardTimer);
        recPublishGuardTimer = null;
      }
      var finish = function (ok, msg) {
        if (doneFlag) return;
        doneFlag = true;
        if (recPublishGuardTimer) {
          clearTimeout(recPublishGuardTimer);
          recPublishGuardTimer = null;
        }
        recBusy = false;
        if (root.CM_AUDIO && typeof root.CM_AUDIO.resume === 'function') {
          root.CM_AUDIO.resume();
        }
        if (callback) callback(ok, msg);
      };
      recPublishGuardTimer = setTimeout(function () { finish(true, '录屏处理已完成'); }, 15000);

      if (!mt || typeof mt.writeTempFile !== 'function' || typeof mt.postNote !== 'function') {
        downloadVideoBlob(blob, 'claw-machine-3d-' + secs + 's' + videoSuffix);
        finish(true, '已录制 ' + secs + ' 秒实况视频并导出');
        return;
      }

      if (lastTempPath) {
        cleanupTempFile(mt, lastTempPath);
        lastTempPath = '';
      }

      var reader = new FileReader();
      reader.onerror = function () { finish(false, '视频读取失败'); };
      reader.onloadend = function () {
        if (!reader.result) { finish(false, '视频编码为空'); return; }
        var writtenPath = '';
        writeTempDataUrl(mt, reader.result, videoSuffix)
          .then(function (r) {
            writtenPath = (r && (r.filePath || r.tempFilePath || r.path)) || '';
            if (!writtenPath) throw new Error('no-video-file');
            lastTempPath = writtenPath;
            return callPostNote(mt, {
              title: title,
              content: content,
              pageType: 'video_publish',
              mediaInfo: { video_resources: { video_url: writtenPath } }
            });
          })
          .then(
            function () {
              finish(true, '正在打开视频笔记发布页');
              var fp = writtenPath;
              setTimeout(function () {
                cleanupTempFile(mt, fp);
                if (lastTempPath === fp) lastTempPath = '';
              }, 15000);
            },
            function () {
              if (writtenPath) cleanupTempFile(mt, writtenPath);
              downloadVideoBlob(blob, 'claw-machine-3d-' + secs + 's' + videoSuffix);
              finish(false, '唤起视频发布页失败，已尝试本地导出');
            }
          );
      };
      reader.readAsDataURL(blob);
    }
  };

  root.XhsRecorder = XhsRecorder;
})(typeof window !== 'undefined' ? window : globalThis);
