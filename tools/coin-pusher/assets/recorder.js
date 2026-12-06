(function (root) {
  'use strict';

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

  var MAX_MS = (root.WaterfallDeskConfig && root.WaterfallDeskConfig.recordFsMaxMs) || 59000;
  var MAX_BYTES = (root.WaterfallDeskConfig && root.WaterfallDeskConfig.recordFsMaxBytes) || 33554432;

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
        if (tracks[i] && tracks[i].kind === 'video') {
          try { tracks[i].stop(); } catch (e) {}
        }
      }
    }
    recStream = null;
    recVideoTrack = null;
    if (root.WaterfallDeskAudio && typeof root.WaterfallDeskAudio.disconnectRecordingAudio === 'function') {
      root.WaterfallDeskAudio.disconnectRecordingAudio();
    }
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

  function downloadBlob(blob, filename) {
    var objUrl = '';
    try {
      objUrl = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = objUrl;
      a.download = filename || 'waterfall-desk.mp4';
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
      var done = false;
      var ok = function (r) { if (!done) { done = true; resolve(r); } };
      var fail = function (e) { if (!done) { done = true; reject(e); } };
      try {
        var sfx = suffix || '.mp4';
        var ret = mt.writeTempFile({ data: dataUrl, fileType: sfx, suffix: sfx, success: ok, fail: fail });
        if (ret && typeof ret.then === 'function') ret.then(ok, fail);
      } catch (err) {
        fail(err);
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

  var WaterfallDeskRecorder = {
    isRecording: function () {
      return !!recorder && !recStopping;
    },

    isBusy: function () {
      return recBusy || recStopping;
    },

    getStartAt: function () {
      return recStartAt;
    },

    getRemainSec: function () {
      if (!recorder) return Math.ceil(MAX_MS / 1000);
      var elapsed = Math.floor((Date.now() - recStartAt) / 1000);
      return Math.max(0, Math.ceil(MAX_MS / 1000) - elapsed);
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

      function finalizeRecord(mimeHint) {
        if (!recorder && !recStopping) return;
        clearTimers();
        var usedMime = (recorder && recorder.mimeType) || mimeHint || recMimeUsed || 'video/webm';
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
        recChunks = [];
        recBytes = 0;

        var cleanMime = usedMime.split(';')[0] || 'video/mp4';
        var blob = chunks.length ? new Blob(chunks, { type: cleanMime }) : null;
        lastBlob = blob;
        if (!blob || !blob.size) {
          if (opts.onStop) opts.onStop(null, cleanMime, secs);
          return;
        }
        if (opts.onStop) opts.onStop(blob, cleanMime, secs);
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

        var stream = canvasEl.captureStream(30);
        var videoTracks = stream.getVideoTracks ? stream.getVideoTracks() : [];
        if (!videoTracks.length) {
          if (opts.onError) opts.onError(new Error('无法获取画面流'));
          return false;
        }
        recVideoTrack = videoTracks[0];
        if (root.WaterfallDeskAudio && typeof root.WaterfallDeskAudio.connectRecordingAudio === 'function') {
          var audioTrack = root.WaterfallDeskAudio.connectRecordingAudio();
          if (audioTrack && audioTrack.readyState === 'live') {
            try { stream.addTrack(audioTrack); } catch (e) {}
          }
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
          if (ev && ev.data && ev.data.size) {
            recChunks.push(ev.data);
            recBytes += ev.data.size;
            if (recBytes >= MAX_BYTES && !recStopping) {
              WaterfallDeskRecorder.stop();
            }
          }
        };
        recorder.onstop = function () { finalizeRecord(actualMime); };
        recorder.onerror = function () { finalizeRecord(actualMime); };
        recorder._finalize = finalizeRecord;

        if (actualMime.indexOf('mp4') >= 0 || !actualMime) {
          recorder.start();
        } else {
          recorder.start(500);
        }

        recStartAt = Date.now();
        var maxSecs = Math.round(MAX_MS / 1000);
        if (opts.onTick) opts.onTick(maxSecs);

        recTickTimer = setInterval(function () {
          if (recStopping || !recorder) return;
          var rem = WaterfallDeskRecorder.getRemainSec();
          if (opts.onTick) opts.onTick(rem);
          if (rem <= 0) WaterfallDeskRecorder.stop();
        }, 500);

        recTimer = setTimeout(function () {
          WaterfallDeskRecorder.stop();
        }, MAX_MS);

        return true;
      } catch (e) {
        recorder = null;
        recStopping = false;
        cleanupStream();
        clearTimers();
        if (opts.onError) opts.onError(e);
        return false;
      }
    },

    stop: function () {
      clearTimers();
      if (!recorder) {
        recStopping = false;
        cleanupStream();
        return;
      }
      if (recStopping) return;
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
    },

    exportOrPublish: function (blob, mime, cfg, secs, onDone) {
      if (!blob || !blob.size) {
        if (onDone) onDone(false, '未录到有效画面');
        return;
      }
      recBusy = true;
      var mt = root.xhs && root.xhs.miniTool;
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
        if (root.WaterfallDeskAudio) root.WaterfallDeskAudio.reviveOnShow();
        if (onDone) onDone(ok, msg);
      };
      recPublishGuardTimer = setTimeout(function () {
        finish(true, '录屏处理已结束');
      }, 15000);

      if (!mt || typeof mt.writeTempFile !== 'function' || typeof mt.postNote !== 'function') {
        downloadBlob(blob, 'waterfall-desk-' + (secs || 1) + 's' + videoSuffix);
        finish(true, '已录制 ' + (secs || 1) + ' 秒视频');
        return;
      }

      if (lastTempPath) {
        cleanupTempFile(mt, lastTempPath);
        lastTempPath = '';
      }

      var fr = new FileReader();
      fr.onerror = function () {
        finish(false, '视频读取失败');
      };
      fr.onloadend = function () {
        if (!fr.result) {
          finish(false, '视频转码失败');
          return;
        }
        var writtenPath = '';
        writeTempDataUrl(mt, fr.result, videoSuffix)
          .then(function (r) {
            writtenPath = (r && (r.filePath || r.tempFilePath || r.path)) || '';
            if (!writtenPath) throw new Error('no-video-file');
            lastTempPath = writtenPath;
            return callPostNote(mt, {
              title: (cfg && cfg.shareTitle) || '物理瀑布叠叠乐：一落下去全盘瀑布',
              content: (cfg && cfg.shareContent) || '',
              pageType: 'video_publish',
              mediaInfo: { video_resources: { video_url: writtenPath } }
            });
          })
          .then(
            function () {
              if (root.WaterfallDeskAudio && typeof root.WaterfallDeskAudio.markNeedRevive === 'function') {
                root.WaterfallDeskAudio.markNeedRevive();
              }
              finish(true, '即将打开视频发布页');
              var fp = writtenPath;
              setTimeout(function () {
                cleanupTempFile(mt, fp);
                if (lastTempPath === fp) lastTempPath = '';
              }, 15000);
            },
            function () {
              if (root.WaterfallDeskAudio && typeof root.WaterfallDeskAudio.markNeedRevive === 'function') {
                root.WaterfallDeskAudio.markNeedRevive();
              }
              if (writtenPath) cleanupTempFile(mt, writtenPath);
              downloadBlob(blob, 'waterfall-desk-' + (secs || 1) + 's' + videoSuffix);
              finish(false, '唤起视频发布页失败，已尝试保存本地');
            }
          );
      };
      fr.readAsDataURL(blob);
    }
  };

  root.WaterfallDeskRecorder = WaterfallDeskRecorder;
})(typeof window !== 'undefined' ? window : global);
