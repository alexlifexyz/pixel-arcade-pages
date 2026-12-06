(function (root) {
  'use strict';

  var App = (root.GeoDashApp = root.GeoDashApp || {});

  function init() {
    var canvas = document.getElementById('game-canvas');
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var engine = App.Physics.createEngine();

    var readyOverlay = document.getElementById('ready-overlay');
    var readySub = document.getElementById('ready-sub');
    var btnStart = document.getElementById('btn-start');
    var btnLevel = document.getElementById('btn-level');
    var attemptTag = document.getElementById('attempt-tag');
    var progressFill = document.getElementById('progress-fill');
    var progressText = document.getElementById('progress-text');
    var btnPractice = document.getElementById('btn-practice');
    var btnBoard = document.getElementById('btn-board');
    var btnRec = document.getElementById('btn-rec');
    var btnMute = document.getElementById('btn-mute');
    var toastEl = document.getElementById('toast');

    var levelModal = document.getElementById('level-modal');
    var boardModal = document.getElementById('board-modal');
    var resultModal = document.getElementById('result-modal');
    var resultTitle = document.getElementById('result-title');
    var resultImg = document.getElementById('result-img');

    var toastTimer = null;
    var lastResultDataUrl = '';
    var recording = false;
    var recStopping = false;
    var mediaRecorder = null;
    var recChunks = [];
    var recTimer = null;
    var recTickTimer = null;
    var recFallbackTimer = null;
    var recStartMs = 0;
    var recStream = null;
    var lastTempVideoPath = '';

    function downloadUrl(url, filename) {
      try {
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } catch (e) {}
    }

    function recMime() {
      var list = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'];
      if (!root.MediaRecorder || typeof root.MediaRecorder.isTypeSupported !== 'function') return '';
      for (var i = 0; i < list.length; i++) {
        if (root.MediaRecorder.isTypeSupported(list[i])) return list[i];
      }
      return '';
    }

    function cleanupRecStream() {
      if (recStream && typeof recStream.getTracks === 'function') {
        var tracks = recStream.getTracks();
        for (var i = 0; i < tracks.length; i++) {
          if (tracks[i].kind === 'video') {
            try { tracks[i].stop(); } catch (e) {}
          }
        }
      }
      recStream = null;
    }

    function cleanupTempFile(mt, filePath) {
      if (!mt || !filePath || typeof mt.removeTempFile !== 'function') return;
      try { mt.removeTempFile({ filePath: filePath }); } catch (e) {}
    }

    function writeTempFile(mt, dataUrl, suffix) {
      return new Promise(function (resolve, reject) {
        var done = false;
        var ok = function (r) { if (!done) { done = true; resolve(r); } };
        var fail = function (e) { if (!done) { done = true; reject(e); } };
        try {
          var req = { data: dataUrl, suffix: suffix || '.mp4', success: ok, fail: fail };
          var ret = mt.writeTempFile(req);
          if (ret && typeof ret.then === 'function') ret.then(ok, fail);
        } catch (err) {
          fail(err);
        }
      });
    }

    function showToast(msg) {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.classList.add('show');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () {
        toastEl.classList.remove('show');
      }, 2400);
    }

    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = window.innerWidth || 393;
      var h = window.innerHeight || 852;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function syncHud() {
      var lvl = engine.getLevel();
      var idx = engine.getLevelIndex();
      btnLevel.textContent = (idx + 1) + '. ' + lvl.name;
      attemptTag.textContent = '第 ' + engine.getAttempts() + ' 次';
      if (lvl.length > 0) {
        var pct = Math.floor(engine.getProgressPct());
        progressFill.style.width = pct + '%';
        progressText.textContent = pct + '%';
      } else {
        var dist = engine.getDistanceMeters();
        var loopPct = (dist % 100);
        progressFill.style.width = loopPct + '%';
        progressText.textContent = dist + 'm';
      }
      if (readySub) {
        readySub.textContent = lvl.sub;
      }
    }

    function openResultCard(info) {
      var lvl = engine.getLevel();
      lastResultDataUrl = App.Renderer.buildResultCardDataUrl({
        levelName: lvl.name,
        accent: lvl.accent,
        pct: info.pct,
        dist: info.dist,
        attempts: info.attempts,
        won: info.won,
        isEndless: lvl.length <= 0
      });
      resultImg.src = lastResultDataUrl;
      resultTitle.textContent = info.won ? '恭喜完美通关！' : '刷新挑战战绩卡';
      resultModal.hidden = false;
      if (App.FollowNudge) {
        App.FollowNudge.showBubble(info.won ? '通关留念！看 200+ 经典游戏合集' : '新纪录达成！更多魔性小游戏在主页');
      }
    }

    App.onAttemptEnd = function (info) {
      if (info.won) {
        openResultCard(info);
      } else if (info.isNewRecord && info.pct >= 30) {
        showToast('刷新个人纪录：' + (engine.getLevel().length > 0 ? info.pct + '%' : info.dist + 'm'));
      }
    };

    function renderLevelModal() {
      var listEl = document.getElementById('level-list');
      var rec = App.Leaderboard.loadRecords();
      var cur = engine.getLevelIndex();
      listEl.innerHTML = '';

      var demoBtn = document.createElement('button');
      demoBtn.type = 'button';
      demoBtn.className = 'level-item';
      demoBtn.style.borderColor = '#fde047';
      demoBtn.innerHTML =
        '<div><div class="level-name" style="color:#fde047">AI 高燃卡点演示</div>' +
        '<div class="level-sub">自动踩点连跳与飞船穿梭（点击屏幕随时接管）</div></div>' +
        '<div class="level-pct">演示</div>';
      demoBtn.addEventListener('click', function () {
        startAutoDemo(cur);
      });
      listEl.appendChild(demoBtn);
      for (var i = 0; i < App.Config.levels.length; i++) {
        (function (idx) {
          var lv = App.Config.levels[idx];
          var item = document.createElement('button');
          item.type = 'button';
          item.className = 'level-item' + (idx === cur ? ' is-active' : '');
          var best = lv.length > 0 ? ((rec.bestPctByLevel[lv.id] || 0) + '%') : (rec.bestEndlessDist + 'm');
          item.innerHTML =
            '<div><div class="level-name">' + (idx + 1) + '. ' + lv.name + '</div>' +
            '<div class="level-sub">' + lv.sub + '</div></div>' +
            '<div class="level-pct">' + best + '</div>';
          item.addEventListener('click', function () {
            levelModal.hidden = true;
            readyOverlay.hidden = true;
            engine.loadLevel(idx, false);
            syncHud();
          });
          listEl.appendChild(item);
        })(i);
      }
      var slot = document.getElementById('level-brand-slot');
      if (slot && !slot.firstChild && App.FollowNudge) {
        slot.appendChild(App.FollowNudge.createBrandCard());
      }
    }

    function renderBoardModal() {
      var listEl = document.getElementById('board-list');
      var rows = App.Leaderboard.getBoardRows();
      listEl.innerHTML = '';
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        var div = document.createElement('div');
        div.className = 'board-row' + (r.isMe ? ' is-me' : '');
        div.innerHTML =
          '<span>' + (i + 1) + '. ' + r.name + '</span>' +
          '<span>' + r.label + '</span>';
        listEl.appendChild(div);
      }
      var slot = document.getElementById('board-brand-slot');
      if (slot && !slot.firstChild && App.FollowNudge) {
        slot.appendChild(App.FollowNudge.createBrandCard());
      }
    }

    function finalizeRecording() {
      if (!recording && !recStopping) return;
      recording = false;
      recStopping = false;
      btnRec.classList.remove('is-rec');
      btnRec.textContent = '录屏';
      if (recTimer) { clearTimeout(recTimer); recTimer = null; }
      if (recTickTimer) { clearInterval(recTickTimer); recTickTimer = null; }
      if (recFallbackTimer) { clearTimeout(recFallbackTimer); recFallbackTimer = null; }
      cleanupRecStream();
      if (!recChunks.length) {
        showToast('录屏完成（未捕获到有效视频帧）');
        return;
      }
      var mime = ((mediaRecorder && mediaRecorder.mimeType) || 'video/webm').split(';')[0];
      var ext = mime.indexOf('mp4') >= 0 ? '.mp4' : '.webm';
      var blob = new Blob(recChunks, { type: mime });
      var secs = Math.max(1, Math.round((Date.now() - recStartMs) / 1000));
      recChunks = [];
      if (blob.size > App.Config.recordFsMaxBytes) {
        showToast('视频体积较大，建议缩短录制时长');
        return;
      }

      var mt = root.xhs && root.xhs.miniTool;
      if (!mt || typeof mt.writeTempFile !== 'function' || typeof mt.postNote !== 'function') {
        var objUrl = URL.createObjectURL(blob);
        downloadUrl(objUrl, '几何冲刺-' + secs + 's' + ext);
        showToast('录好了 ' + secs + ' 秒');
        setTimeout(function () { try { URL.revokeObjectURL(objUrl); } catch (e) {} }, 10000);
        return;
      }

      if (lastTempVideoPath) {
        cleanupTempFile(mt, lastTempVideoPath);
        lastTempVideoPath = '';
      }

      btnRec.textContent = '处理中';
      showToast('正在生成视频…');
      var fr = new FileReader();
      fr.onerror = function () {
        btnRec.textContent = '录屏';
        showToast('视频读取失败');
      };
      fr.onloadend = function () {
        if (!fr.result) {
          btnRec.textContent = '录屏';
          showToast('视频转码失败');
          return;
        }
        var writtenPath = '';
        writeTempFile(mt, fr.result, '.mp4').then(function (r) {
          writtenPath = (r && (r.filePath || r.tempFilePath)) || '';
          if (!writtenPath) throw new Error('没有拿到视频文件');
          lastTempVideoPath = writtenPath;
          return mt.postNote({
            title: App.Config.shareTitle,
            content: App.Config.shareContent,
            pageType: 'video_publish',
            mediaInfo: { video_resources: { video_url: writtenPath } }
          });
        }).then(function () {
          btnRec.textContent = '录屏';
          showToast('即将打开发布页');
          App.Audio.scheduleRevive();
          var p = writtenPath;
          setTimeout(function () {
            cleanupTempFile(mt, p);
            if (lastTempVideoPath === p) lastTempVideoPath = '';
          }, 15000);
        }, function (err) {
          btnRec.textContent = '录屏';
          if (writtenPath) {
            cleanupTempFile(mt, writtenPath);
            if (lastTempVideoPath === writtenPath) lastTempVideoPath = '';
          }
          showToast('发布失败：' + ((err && (err.errMsg || err.message)) || '写入超时'));
          App.Audio.scheduleRevive();
        });
      };
      fr.readAsDataURL(blob);
    }

    function updateRecCountdown() {
      if (!recording) return;
      var elapsed = Date.now() - recStartMs;
      var remain = Math.max(0, Math.ceil((App.Config.recordFsMaxMs - elapsed) / 1000));
      btnRec.textContent = remain + 's';
    }

    function toggleRecording() {
      if (recording) {
        if (recStopping) return;
        recStopping = true;
        try {
          if (mediaRecorder && mediaRecorder.state === 'recording') {
            if (typeof mediaRecorder.requestData === 'function') mediaRecorder.requestData();
            mediaRecorder.stop();
          }
        } catch (e) {}
        recFallbackTimer = setTimeout(finalizeRecording, 900);
        return;
      }

      if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
        showToast('当前浏览器不支持画布录屏');
        return;
      }
      try {
        var videoStream = canvas.captureStream(30);
        var videoTrack = videoStream.getVideoTracks ? videoStream.getVideoTracks()[0] : null;
        if (!videoTrack) {
          showToast('无法获取视频轨道');
          return;
        }
        var tracks = [videoTrack];
        var audioTrack = App.Audio.connectRecordingAudio();
        if (audioTrack) tracks.push(audioTrack);
        recStream = new MediaStream(tracks);
        recChunks = [];
        var mime = recMime();
        var recOpts = { videoBitsPerSecond: 1600000, audioBitsPerSecond: 96000 };
        if (mime) recOpts.mimeType = mime;
        try {
          mediaRecorder = new MediaRecorder(recStream, recOpts);
        } catch (optErr) {
          mediaRecorder = new MediaRecorder(recStream);
        }
        mediaRecorder.ondataavailable = function (ev) {
          if (ev.data && ev.data.size > 0) recChunks.push(ev.data);
        };
        mediaRecorder.onstop = finalizeRecording;
        mediaRecorder.onerror = finalizeRecording;
        recStartMs = Date.now();
        mediaRecorder.start(500);
        recording = true;
        btnRec.classList.add('is-rec');
        updateRecCountdown();
        recTickTimer = setInterval(updateRecCountdown, 500);
        showToast('开始录屏（59s 倒计时，再点一次停止并发布）');
        recTimer = setTimeout(function () {
          if (recording) toggleRecording();
        }, App.Config.recordFsMaxMs);
      } catch (e) {
        cleanupRecStream();
        showToast('录屏启动失败');
      }
    }

    // 交互绑定
    btnStart.addEventListener('click', function () {
      readyOverlay.hidden = true;
      engine.startPlay();
    });

    canvas.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (!readyOverlay.hidden) readyOverlay.hidden = true;
      if (engine.isAutoPilot()) engine.setAutoPilot(false);
      engine.triggerInput(true);
    });
    window.addEventListener('pointerup', function () {
      engine.triggerInput(false);
    });
    window.addEventListener('pointercancel', function () {
      engine.triggerInput(false);
    });

    window.addEventListener('keydown', function (e) {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (!readyOverlay.hidden) readyOverlay.hidden = true;
        if (!e.repeat) engine.triggerInput(true);
      }
    });
    window.addEventListener('keyup', function (e) {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        engine.triggerInput(false);
      }
    });

    btnLevel.addEventListener('click', function () {
      renderLevelModal();
      levelModal.hidden = false;
    });
    document.getElementById('close-level').addEventListener('click', function () {
      levelModal.hidden = true;
    });

    btnPractice.addEventListener('click', function () {
      var on = engine.togglePractice();
      btnPractice.classList.toggle('is-on', on);
      showToast(on ? '练习插旗已开启：自动保存检查点' : '练习插旗已关闭：计入正式纪录');
    });

    btnBoard.addEventListener('click', function () {
      renderBoardModal();
      boardModal.hidden = false;
    });
    document.getElementById('close-board').addEventListener('click', function () {
      boardModal.hidden = true;
    });

    btnRec.addEventListener('click', toggleRecording);

    btnMute.addEventListener('click', function () {
      var next = !App.Audio.isMuted();
      App.Audio.setMuted(next);
      btnMute.textContent = next ? '静音' : '声音';
      btnMute.classList.toggle('is-on', !next);
    });

    document.getElementById('close-result').addEventListener('click', function () {
      resultModal.hidden = true;
    });
    document.getElementById('btn-retry').addEventListener('click', function () {
      resultModal.hidden = true;
      engine.loadLevel(engine.getLevelIndex(), false);
    });
    document.getElementById('btn-save-card').addEventListener('click', function () {
      if (!lastResultDataUrl) return;
      var mt = root.xhs && root.xhs.miniTool;
      if (mt && typeof mt.saveImageToPhotosAlbum === 'function' && typeof mt.writeTempFile === 'function') {
        writeTempFile(mt, lastResultDataUrl, '.png').then(function (r) {
          var p = (r && (r.filePath || r.tempFilePath)) || '';
          if (!p) throw new Error('no-img');
          return mt.saveImageToPhotosAlbum({
            filePath: p,
            success: function () { showToast('战绩卡已保存到相册'); },
            fail: function () { showToast('保存失败，请长按图片保存'); }
          });
        }).catch(function () {
          showToast('保存失败，请长按图片保存');
        });
      } else {
        downloadUrl(lastResultDataUrl, '几何冲刺-战绩卡.png');
        showToast('战绩卡已下载');
      }
    });
    document.getElementById('btn-post-card').addEventListener('click', function () {
      if (!lastResultDataUrl) return;
      var mt = root.xhs && root.xhs.miniTool;
      if (!mt || typeof mt.writeTempFile !== 'function' || typeof mt.postNote !== 'function') {
        downloadUrl(lastResultDataUrl, '几何冲刺-战绩卡.png');
        showToast('战绩卡已下载，可配文发笔记');
        return;
      }
      writeTempFile(mt, lastResultDataUrl, '.png').then(function (r) {
        var path = (r && (r.filePath || r.tempFilePath)) || '';
        if (!path) throw new Error('no-img');
        return mt.postNote({
          title: App.Config.shareTitle,
          content: App.Config.shareContent,
          pageType: 'photo_publish',
          mediaInfo: { image_resources: [{ url: path }] }
        });
      }).then(function () {
        showToast('已调起图文笔记发布');
      }, function () {
        showToast('请先保存战绩卡再发笔记');
      });
    });

    var resSlot = document.getElementById('result-brand-slot');
    if (resSlot && App.FollowNudge) {
      resSlot.appendChild(App.FollowNudge.createBrandCard());
    }

    function startAutoDemo(lvlIdx) {
      readyOverlay.hidden = true;
      levelModal.hidden = true;
      boardModal.hidden = true;
      resultModal.hidden = true;
      engine.loadLevel(lvlIdx || 0, false);
      engine.setAutoPilot(true);
      App.Audio.activate();
      showToast('AI 高燃卡点演示中（点击屏幕接管控制）');
    }

    window.addEventListener('resize', resize);
    resize();
    engine.setReady(0);
    syncHud();

    App.game = {
      engine: engine,
      showToast: showToast,
      openResultCard: openResultCard,
      startAutoDemo: startAutoDemo,
      toggleRecording: toggleRecording
    };

    try {
      var qs = String(window.location.search || '');
      if (qs.indexOf('demo=1') >= 0) {
        startAutoDemo(0);
      }
    } catch (e) {}

    var lastTime = performance.now();
    function loop(now) {
      var dt = (now - lastTime) / 1000;
      lastTime = now;
      var modalOpen = !levelModal.hidden || !boardModal.hidden || !resultModal.hidden;
      if (!modalOpen) {
        engine.step(dt);
        syncHud();
      }
      App.Renderer.renderFrame(ctx, window.innerWidth || 393, window.innerHeight || 852, engine);
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
