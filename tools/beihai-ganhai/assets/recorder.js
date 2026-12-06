(function (root) {
  'use strict';

  // 59 秒带音轨画布录屏与一键发布视频笔记（含 900ms 防卡死兜底与仅停视频轨保音轨）
  var isRecording = false;
  var recStopping = false;
  var mediaRecorder = null;
  var recChunks = [];
  var recBytes = 0;
  var recStartAt = 0;
  var recTimer = null;
  var recTickTimer = null;
  var recFallbackTimer = null;
  var boundStream = null;
  var lastBlob = null;

  function getCfg() {
    return root.BH_CONFIG || {};
  }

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
        // 仅停止视频采集轨，严禁停掉 WebAudio 音轨导致页面失声
        if (tracks[i] && tracks[i].kind === 'video') {
          try { tracks[i].stop(); } catch (e) {}
        }
      }
    }
    boundStream = null;
  }

  function downloadVideoBlob(blob, filename) {
    var objUrl = '';
    try {
      objUrl = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = objUrl;
      a.download = filename || 'beihai-ganhai-record.webm';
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
        var ret = mt.writeTempFile({
          data: dataUrl,
          fileType: suffix || '.mp4',
          suffix: suffix || '.mp4',
          success: ok,
          fail: fail
        });
        if (ret && typeof ret.then === 'function') ret.then(ok, fail);
      } catch (e) {
        fail(e);
      }
    });
  }

  var XhsRecorder = {
    isRecording: function () {
      return isRecording;
    },

    getLastBlob: function () {
      return lastBlob;
    },

    start: function (canvasEl, opts) {
      if (isRecording || recStopping) return false;
      opts = opts || {};
      if (!canvasEl || typeof canvasEl.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
        if (opts.onError) opts.onError(new Error('当前环境暂不支持画布录屏'));
        return false;
      }

      var cfg = getCfg();
      var maxMs = cfg.recordFsMaxMs || 59000;
      var maxBytes = cfg.recordFsMaxBytes || 33554432;
      var fps = cfg.recordFps || 30;

      recChunks = [];
      recBytes = 0;
      recStartAt = Date.now();
      lastBlob = null;

      function finalizeRecord() {
        if (!isRecording && !recStopping) return;
        isRecording = false;
        recStopping = false;
        if (recTimer) { clearTimeout(recTimer); recTimer = null; }
        if (recTickTimer) { clearInterval(recTickTimer); recTickTimer = null; }
        if (recFallbackTimer) { clearTimeout(recFallbackTimer); recFallbackTimer = null; }
        if (root.BeihaiAudio && typeof root.BeihaiAudio.disconnectRecordingAudio === 'function') {
          root.BeihaiAudio.disconnectRecordingAudio();
        }
        cleanupStream();

        var usedMime = (mediaRecorder && mediaRecorder.mimeType) || 'video/webm';
        var blob = new Blob(recChunks, { type: usedMime.split(';')[0] });
        recChunks = [];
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
            url: blobUrl,
            sizeBytes: recBytes,
            durationMs: Math.max(1000, Date.now() - recStartAt)
          });
        }
      }

      try {
        var videoStream = canvasEl.captureStream(fps);
        var videoTrack = videoStream.getVideoTracks ? videoStream.getVideoTracks()[0] : null;
        if (!videoTrack) {
          if (opts.onError) opts.onError(new Error('无法获取视频轨道'));
          return false;
        }

        var tracks = [videoTrack];
        if (root.BeihaiAudio && typeof root.BeihaiAudio.connectRecordingAudio === 'function') {
          var audioTrack = root.BeihaiAudio.connectRecordingAudio();
          if (audioTrack) tracks.push(audioTrack);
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
            if (recBytes >= maxBytes && !recStopping) {
              XhsRecorder.stop();
            }
          }
        };

        mediaRecorder.onstop = finalizeRecord;
        mediaRecorder.onerror = function () {
          finalizeRecord();
        };

        mediaRecorder._finalizeFallback = finalizeRecord;
        mediaRecorder.start(400);
        isRecording = true;

        if (opts.onStart) opts.onStart();

        recTimer = setTimeout(function () {
          if (isRecording) XhsRecorder.stop();
        }, maxMs);

        recTickTimer = setInterval(function () {
          if (!isRecording) return;
          var elapsed = Date.now() - recStartAt;
          var remaining = Math.max(0, maxMs - elapsed);
          if (opts.onTick) opts.onTick(elapsed, remaining);
        }, 250);

        return true;
      } catch (err) {
        isRecording = false;
        recStopping = false;
        cleanupStream();
        if (opts.onError) opts.onError(err);
        return false;
      }
    },

    stop: function () {
      if (!isRecording || !mediaRecorder || recStopping) {
        return false;
      }
      recStopping = true;
      try {
        if (typeof mediaRecorder.requestData === 'function' && mediaRecorder.state === 'recording') {
          try { mediaRecorder.requestData(); } catch (e) {}
        }
        if (mediaRecorder.state !== 'inactive') {
          mediaRecorder.stop();
        }
      } catch (e) {}

      recFallbackTimer = setTimeout(function () {
        if (recStopping && mediaRecorder && typeof mediaRecorder._finalizeFallback === 'function') {
          mediaRecorder._finalizeFallback();
        }
      }, 900);
      return true;
    },

    postVideoNote: function (blob, meta, callback) {
      var mt = root.xhs && root.xhs.miniTool;
      var cfg = getCfg();
      meta = meta || {};
      var secs = meta.secs || 12;
      var coins = meta.coins || 0;
      var topItem = meta.topItemName || '';

      var title = topItem
        ? ('北海赶海抽沙枪一拉，吸出' + topItem).slice(0, 20)
        : (cfg.shareTitle || '一管抽沙枪下去，沙洞里居然吸出这玩意').slice(0, 20);

      var detailLine = coins > 0
        ? ('刚刚退潮赶海 60 秒过秤卖了 ' + coins + ' 北海币' + (topItem ? ('，镇桶之宝是' + topItem) : '') + '！')
        : '抽沙枪对准冒泡沙洞一按一拉，清脆负压响配上爆桶收获太解压了。';

      var content = (cfg.toolTag || '#小红书小工具') + ' 实录 ' + secs + ' 秒《北海赶海：抽沙抓蟹》！\n' +
        detailLine + '\n' +
        '你们一局最高能挖多少北海币？\n\n' +
        (cfg.brandTag || '#摸鱼解压实验室') + ' #北海赶海 #赶海解压小游戏';

      if (!mt || typeof mt.writeTempFile !== 'function' || typeof mt.postNote !== 'function') {
        var ext = (blob && blob.type && blob.type.indexOf('mp4') >= 0) ? '.mp4' : '.webm';
        downloadVideoBlob(blob, 'beihai-ganhai-' + secs + 's' + ext);
        if (callback) callback(false, '已录制 ' + secs + ' 秒赶海视频并下载');
        return;
      }

      var settled = false;
      var safetyTimer = setTimeout(function () {
        if (!settled) {
          settled = true;
          if (callback) callback(false, '视频处理超时，请重试');
        }
      }, 15000);

      var reader = new FileReader();
      reader.onerror = function () {
        if (settled) return;
        settled = true;
        clearTimeout(safetyTimer);
        if (callback) callback(false, '视频读取失败');
      };
      reader.onloadend = function () {
        if (settled) return;
        if (!reader.result) {
          settled = true;
          clearTimeout(safetyTimer);
          if (callback) callback(false, '视频编码为空');
          return;
        }
        var writtenPath = '';
        writeTempDataUrl(mt, reader.result, '.mp4').then(function (r) {
          writtenPath = (r && (r.filePath || r.tempFilePath)) || '';
          if (!writtenPath) throw new Error('no-video-file');
          return new Promise(function (resolve, reject) {
            try {
              var ret = mt.postNote({
                title: title,
                content: content,
                pageType: 'video_publish',
                mediaInfo: { video_resources: { video_url: writtenPath } },
                success: resolve,
                fail: reject
              });
              if (ret && typeof ret.then === 'function') ret.then(resolve, reject);
            } catch (e) {
              reject(e);
            }
          });
        }).then(function () {
          if (settled) return;
          settled = true;
          clearTimeout(safetyTimer);
          if (writtenPath && typeof mt.removeTempFile === 'function') {
            var p = writtenPath;
            setTimeout(function () {
              try { mt.removeTempFile({ filePath: p }); } catch (e) {}
            }, 15000);
          }
          if (callback) callback(true, '正在打开视频笔记发布页');
        }).catch(function () {
          if (settled) return;
          settled = true;
          clearTimeout(safetyTimer);
          if (callback) callback(false, '唤起视频发布页失败，请重试');
        });
      };
      reader.readAsDataURL(blob);
    }
  };

  root.XhsRecorder = XhsRecorder;
})(typeof window !== 'undefined' ? window : globalThis);
