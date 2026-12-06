(function (root) {
  'use strict';

  var App = (root.CatBoxApp = root.CatBoxApp || {});
  var STORE_KEY = 'cat_box_save_v1';
  var FOLLOW_KEY = 'cat_box_follow_bar_ts';

  var save = {
    bestScore: 0,
    unlockedLv: 0,
    muted: false,
    followPerks: false,
    themeId: 'cardboard'
  };

  var run = {
    score: 0,
    maxLv: 0,
    mergeCount: 0,
    curLv: 0,
    nextLv: 1,
    aimX: 180,
    aiming: false,
    dropCd: 0,
    gameOver: false,
    shakeLeft: 1,
    magicLeft: 1,
    dangerRatio: 0
  };

  var canvas, ctx, nextCanvas;
  var stageW = 360, stageH = 480, dpr = 1;
  var box = { left: 22, right: 338, top: 68, bottom: 462, dangerY: 122 };
  var phys = null;
  var particles = [];
  var timeSec = 0;
  var lastTs = 0;
  var started = false;
  var followShownThisSession = false;

  // 59 秒带音效录屏状态
  var recorder = null;
  var recChunks = [];
  var recBytes = 0;
  var recTimer = null;
  var recTickTimer = null;
  var recStartAt = 0;
  var recBusy = false;
  var recStream = null;
  var lastTempPath = '';
  var rankPeriod = 'day';
  var cachedRankList = [];
  var cachedMyRank = null;

  function $(id) { return document.getElementById(id); }

  function persistSave() {
    if (root.xhsBridge && typeof root.xhsBridge.setStorage === 'function') {
      root.xhsBridge.setStorage(STORE_KEY, save);
    } else {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(save)); } catch (e) {}
    }
  }

  function loadSave(cb) {
    function apply(data) {
      if (data && typeof data === 'object') {
        if (typeof data.bestScore === 'number') save.bestScore = data.bestScore;
        if (typeof data.unlockedLv === 'number') save.unlockedLv = data.unlockedLv;
        if (typeof data.muted === 'boolean') save.muted = data.muted;
        if (typeof data.followPerks === 'boolean') save.followPerks = data.followPerks;
        if (data.themeId && App.Data.THEMES[data.themeId]) save.themeId = data.themeId;
      }
      App.Sound.setMuted(save.muted);
      if (cb) cb();
    }
    if (root.xhsBridge && typeof root.xhsBridge.getStorage === 'function') {
      root.xhsBridge.getStorage(STORE_KEY).then(apply).catch(function () { apply(null); });
    } else {
      try {
        var raw = localStorage.getItem(STORE_KEY);
        apply(raw ? JSON.parse(raw) : null);
      } catch (e) { apply(null); }
    }
  }

  function vibrateLight() {
    try {
      if (root.xhsBridge && typeof root.xhsBridge.vibrate === 'function') {
        root.xhsBridge.vibrate('light');
      }
    } catch (e) {}
  }

  function showToast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove('show'); }, 1900);
  }

  function spawnParticles(x, y, kind, color, count, text) {
    if (kind === 'text') {
      particles.push({
        x: x, y: y, vx: (Math.random() - 0.5) * 16, vy: -58,
        size: 16, color: color || '#FF5C8D', kind: 'text', text: text,
        life: 0.95, maxLife: 0.95, rot: 0
      });
      return;
    }
    for (var i = 0; i < (count || 8); i++) {
      var ang = Math.random() * Math.PI * 2;
      var spd = 45 + Math.random() * 125;
      particles.push({
        x: x, y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        size: 4 + Math.random() * 5.5,
        color: color || '#FF8EB2',
        kind: kind || 'dot',
        life: 0.55 + Math.random() * 0.45,
        maxLife: 1.0,
        rot: Math.random() * Math.PI
      });
    }
  }

  function pickDropLv() {
    var r = Math.random();
    if (r < 0.36) return 0;
    if (r < 0.68) return 1;
    if (r < 0.88) return 2;
    return 3;
  }

  function drawNextPreview() {
    if (!nextCanvas) return;
    var nctx = nextCanvas.getContext('2d');
    nctx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
    App.Renderer.drawCat(nctx, { lv: run.nextLv, x: 24, y: 26, r: 16, angle: 0, expr: 'idle' }, 0, true);
  }

  function updateHud() {
    $('hud-score').textContent = run.score;
    $('hud-best').textContent = Math.max(run.score, save.bestScore);
    $('btn-shake-cnt').textContent = run.shakeLeft;
    $('btn-magic-cnt').textContent = run.magicLeft;
    $('btn-sound').textContent = save.muted ? '静音' : '音效';
    var giftBtn = $('btn-follow-gift');
    if (giftBtn) {
      giftBtn.classList.toggle('claimed', !!save.followPerks);
      giftBtn.textContent = save.followPerks ? '特权已生效' : '关注领道具';
    }
    var themeBtn = $('btn-toggle-theme');
    if (themeBtn) {
      themeBtn.style.display = save.followPerks ? 'inline-block' : 'none';
      themeBtn.textContent = save.themeId === 'sakura_star' ? '切纸箱' : '樱花窝';
    }
    drawNextPreview();
  }

  function resetRound() {
    run.score = 0;
    run.maxLv = 0;
    run.mergeCount = 0;
    run.curLv = 0;
    run.nextLv = 1;
    run.aimX = (box.left + box.right) * 0.5;
    run.aiming = false;
    run.dropCd = 0;
    run.gameOver = false;
    run.dangerRatio = 0;
    run.shakeLeft = save.followPerks ? 3 : 1;
    run.magicLeft = save.followPerks ? 2 : 1;
    particles = [];

    phys = new App.Physics.CatPhysics(box);
    phys.onSquishSound = function (str) { App.Sound.squish(str); };
    phys.onMerge = function (newCat) {
      var spec = App.Data.CATS[newCat.lv];
      run.score += spec.score;
      run.mergeCount += 1;
      if (newCat.lv > run.maxLv) run.maxLv = newCat.lv;
      if (newCat.lv > save.unlockedLv) {
        save.unlockedLv = newCat.lv;
      }
      if (run.score > save.bestScore) save.bestScore = run.score;
      persistSave();
      submitScoreToRank(run.score);

      App.Sound.merge(newCat.lv);
      vibrateLight();
      spawnParticles(newCat.x, newCat.y, 'heart', '#FF5C8D', 8);
      spawnParticles(newCat.x, newCat.y, 'star', '#FFD43B', newCat.lv >= 7 ? 16 : 6);
      spawnParticles(newCat.x, newCat.y - newCat.r * 0.5, 'text', '#FF4D88', 1, spec.name + ' +' + spec.score);

      if (newCat.lv === 10) {
        showToast('恭喜合成终极招财猫皇！');
        spawnParticles(stageW * 0.5, stageH * 0.35, 'star', '#FFD43B', 26);
      } else if (newCat.lv >= 5 && !save.followPerks) {
        maybeShowFollowBar();
      }
      updateHud();
    };
    updateHud();
  }

  function clampAimX(x) {
    var r = App.Data.CATS[run.curLv].r;
    return Math.max(box.left + r + 2, Math.min(box.right - r - 2, x));
  }

  function dropCurrentCat() {
    if (run.gameOver || run.dropCd > 0) return;
    var r = App.Data.CATS[run.curLv].r;
    var x = clampAimX(run.aimX);
    var y = box.top + r + 2;
    phys.spawn(run.curLv, x, y);
    App.Sound.drop();
    run.curLv = run.nextLv;
    run.nextLv = pickDropLv();
    run.dropCd = 0.36;
    run.aimX = clampAimX(run.aimX);
    updateHud();
  }

  function useShakeProp() {
    if (run.gameOver) return;
    if (run.shakeLeft <= 0) {
      if (!save.followPerks) {
        openGiftModal();
        showToast('关注 Alex 游戏百宝箱，每局晃箱升级为 3 次');
      } else {
        showToast('本局晃晃纸箱次数已用完');
      }
      return;
    }
    run.shakeLeft -= 1;
    phys.shakeAll();
    App.Sound.shake();
    vibrateLight();
    spawnParticles(stageW * 0.5, stageH * 0.45, 'star', '#FFD43B', 12);
    showToast('纸箱大晃动！猫咪重新排排坐');
    updateHud();
  }

  function useMagicProp() {
    if (run.gameOver) return;
    if (run.magicLeft <= 0) {
      if (!save.followPerks) {
        openGiftModal();
        showToast('关注 Alex 游戏百宝箱，免费解锁魔法升阶补给');
      } else {
        showToast('本局魔法升阶次数已用完');
      }
      return;
    }
    if (!phys || phys.cats.length === 0) {
      showToast('箱子里还没有小猫哦');
      return;
    }
    // 找箱子里最小等级的小猫，将最多 2 只同级小猫原地升 1 级
    var minLv = 99;
    for (var i = 0; i < phys.cats.length; i++) {
      if (phys.cats[i].lv < minLv && phys.cats[i].lv < 6) minLv = phys.cats[i].lv;
    }
    if (minLv >= 99) {
      showToast('箱子里都是大猫啦');
      return;
    }
    var upgraded = 0;
    for (var j = 0; j < phys.cats.length && upgraded < 2; j++) {
      var c = phys.cats[j];
      if (c.lv === minLv) {
        c.lv += 1;
        var sp = App.Data.CATS[c.lv];
        c.r = sp.r;
        c.mass = sp.r * sp.r;
        c.triggerSquish(0.28, 0);
        c.expr = 'happy';
        c.exprTimer = 1.2;
        spawnParticles(c.x, c.y, 'star', '#FFD43B', 10);
        upgraded++;
      }
    }
    if (upgraded > 0) {
      run.magicLeft -= 1;
      App.Sound.magic();
      vibrateLight();
      showToast('魔法升阶！' + upgraded + ' 只小猫原地长大');
      updateHud();
    }
  }

  function triggerGameOver() {
    if (run.gameOver) return;
    run.gameOver = true;
    App.Sound.gameOver();
    if (run.score > save.bestScore) {
      save.bestScore = run.score;
      persistSave();
    }
    submitScoreToRank(run.score);
    openCertModal(true);
    if (!save.followPerks) maybeShowFollowBar();
  }

  function openCertModal(isGameOver) {
    var cv = $('cert-canvas');
    App.Renderer.renderCertificateCard(cv, run.score, save.bestScore, run.maxLv, run.mergeCount);
    $('cert-title').textContent = isGameOver ? '猫箱满满！本局结算' : '撸猫认证证书（可保存发笔记）';
    $('btn-restart-from-cert').style.display = isGameOver ? 'inline-block' : 'none';
    var promo = $('cert-follow-card');
    if (promo) promo.style.display = save.followPerks ? 'none' : 'flex';
    $('modal-cert').classList.add('open');
  }

  function openDexModal() {
    var grid = $('dex-grid');
    grid.innerHTML = '';
    var list = App.Data.CATS;
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      var unlocked = i <= save.unlockedLv;
      var card = document.createElement('div');
      card.className = 'dex-card' + (unlocked ? '' : ' locked');

      var cv = document.createElement('canvas');
      cv.width = 92;
      cv.height = 92;
      cv.className = 'dex-thumb';
      if (unlocked) {
        App.Renderer.drawCat(cv.getContext('2d'), { lv: i, x: 46, y: 50, r: 30, angle: 0, expr: 'happy' }, 0, true);
      } else {
        var ctx2 = cv.getContext('2d');
        ctx2.fillStyle = '#E8DCE3';
        ctx2.beginPath();
        ctx2.arc(46, 50, 28, 0, Math.PI * 2);
        ctx2.fill();
        ctx2.fillStyle = '#B09AA8';
        ctx2.font = 'bold 22px sans-serif';
        ctx2.textAlign = 'center';
        ctx2.textBaseline = 'middle';
        ctx2.fillText('?', 46, 52);
      }
      card.appendChild(cv);

      var nm = document.createElement('div');
      nm.className = 'dex-name';
      nm.textContent = (i + 1) + '级 · ' + (unlocked ? c.name : '待合成');
      card.appendChild(nm);

      var ds = document.createElement('div');
      ds.className = 'dex-hint';
      ds.textContent = unlocked ? c.desc : ('合成出第 ' + (i + 1) + ' 级猫咪解锁');
      card.appendChild(ds);
      grid.appendChild(card);
    }
    $('dex-summary').textContent = '已进化解锁 ' + (save.unlockedLv + 1) + ' / ' + list.length + ' 级软猫';
    $('modal-dex').classList.add('open');
  }

  function grantFollowPerks() {
    var first = !save.followPerks;
    save.followPerks = true;
    save.themeId = 'sakura_star';
    if (first) {
      run.shakeLeft = Math.max(run.shakeLeft + 2, 3);
      run.magicLeft = Math.max(run.magicLeft + 1, 2);
    }
    persistSave();
    App.Sound.magic();
    updateHud();
    $('modal-gift').classList.remove('open');
    spawnParticles(stageW * 0.5, stageH * 0.35, 'star', '#FFD43B', 20);
    spawnParticles(stageW * 0.5, stageH * 0.35, 'heart', '#FF5C8D', 12);
    showToast('已免费领取限定樱花猫窝与道具翻倍，点右上角「···」关注主页看更多新作');
  }

  function openGiftModal() {
    var cv = $('gift-king-canvas');
    if (cv) {
      var gctx = cv.getContext('2d');
      gctx.clearRect(0, 0, cv.width, cv.height);
      App.Renderer.drawCat(gctx, { lv: 10, x: 80, y: 92, r: 54, angle: 0, expr: 'happy' }, 0, true);
    }
    var btn = $('btn-claim-follow');
    if (btn) {
      btn.textContent = save.followPerks ? '已领取限定大礼' : '免费领取限定大礼';
      btn.disabled = !!save.followPerks;
    }
    $('modal-gift').classList.add('open');
  }

  function maybeShowFollowBar() {
    // 顶部自动弹出的假按钮浮条已移除
    return;
  }

  function triggerFollowAuthor() {
    var bar = $('follow-bar');
    if (bar) bar.classList.remove('show');
    grantFollowPerks();
  }

  // ===== 临时文件、证书保存、图文发笔记 & 59 秒带音效录屏 =====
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

  function writeTempFile(mt, dataUrl, suffix) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var ok = function (r) { if (!done) { done = true; resolve(r); } };
      var fail = function (e) { if (!done) { done = true; reject(e); } };
      try {
        var ret = mt.writeTempFile({ data: dataUrl, suffix: suffix || '.png', success: ok, fail: fail });
        if (ret && typeof ret.then === 'function') ret.then(ok, fail);
      } catch (err) { fail(err); }
    });
  }

  function downloadDataUrl(url, name) {
    try {
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast('已保存 ' + name);
    } catch (e) {
      showToast('保存失败，可直接手机截屏');
    }
  }

  function saveCertImage() {
    var c = $('cert-canvas');
    if (!c) return;
    var url = c.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;
    if (mt && typeof mt.saveImageToPhotosAlbum === 'function' && typeof mt.writeTempFile === 'function') {
      var p = '';
      showToast('正在保存证书到相册…');
      writeTempFile(mt, url, '.png').then(function (r) {
        p = (r && (r.filePath || r.tempFilePath)) || '';
        if (!p) throw new Error('no-temp');
        return mt.saveImageToPhotosAlbum({ filePath: p });
      }).then(function () {
        cleanupTempFile(mt, p);
        showToast('撸猫证书已保存到相册');
      }, function () {
        cleanupTempFile(mt, p);
        showToast('保存失败，可直接手机截屏');
      });
      return;
    }
    downloadDataUrl(url, '软猫装箱子-撸猫证书.png');
  }

  function postCertNote() {
    var c = $('cert-canvas');
    if (!c) return;
    var url = c.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;
    var spec = App.Data.CATS[run.maxLv] || App.Data.CATS[0];
    var title = ('在纸箱里合出' + spec.name + '，软猫挤扁太萌了').slice(0, 20);
    var content =
      '#小红书小工具 在软猫装箱子里把软绵绵的小猫塞满纸箱，一口气合出了「' + spec.name + '」，拿下 ' + run.score + ' 分！' +
      '猫咪被挤扁的表情超治愈，快喊朋友一起来挑战合出招财猫皇吧。\n\n' +
      '#Alex游戏百宝箱 #软猫装箱子 #合成小游戏 #解压小游戏';

    if (!mt || typeof mt.postNote !== 'function') {
      showToast('已生成高清证书，保存后可直接发小红书');
      downloadDataUrl(url, '软猫装箱子-撸猫证书.png');
      return;
    }
    function callPost(imgRef, cleanupPath) {
      return Promise.resolve(mt.postNote({
        title: title,
        content: content,
        pageType: 'photo_publish',
        mediaInfo: { image_resources: [{ url: imgRef }] }
      })).then(function () {
        showToast('即将打开图文发布页');
        if (cleanupPath) setTimeout(function () { cleanupTempFile(mt, cleanupPath); }, 15000);
      });
    }
    showToast('正在准备图文笔记…');
    if (typeof mt.writeTempFile === 'function') {
      var writtenPath = '';
      writeTempFile(mt, url, '.png').then(function (r) {
        writtenPath = (r && (r.filePath || r.tempFilePath)) || '';
        if (!writtenPath) throw new Error('no-img');
        return callPost(writtenPath, writtenPath);
      }).catch(function () {
        if (writtenPath) cleanupTempFile(mt, writtenPath);
        return callPost(url, '').catch(function () {
          if (typeof mt.share === 'function') {
            try { mt.share({ type: 'image', image_resource: url }); return; } catch (e) {}
          }
          showToast('打开发布页失败，可先保存证书');
        });
      });
    } else {
      callPost(url, '').catch(function () { showToast('打开发布页失败，可先保存证书'); });
    }
  }

  function recMime() {
    var list = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'];
    if (!root.MediaRecorder || typeof root.MediaRecorder.isTypeSupported !== 'function') return '';
    for (var i = 0; i < list.length; i++) {
      if (root.MediaRecorder.isTypeSupported(list[i])) return list[i];
    }
    return '';
  }

  function setRecBtn(label, on) {
    var btn = $('btn-record');
    if (!btn) return;
    btn.textContent = label;
    btn.classList.toggle('rec-on', !!on);
  }

  function cleanupRecStream() {
    if (recStream && typeof recStream.getTracks === 'function') {
      var tracks = recStream.getTracks();
      for (var i = 0; i < tracks.length; i++) {
        try { tracks[i].stop(); } catch (e) {}
      }
    }
    recStream = null;
    if (App.Sound && typeof App.Sound.disconnectRecordingAudio === 'function') {
      App.Sound.disconnectRecordingAudio();
    }
  }

  function publishVideo(blob, secs) {
    recBusy = true;
    setRecBtn('处理中', false);
    var mt = root.xhs && root.xhs.miniTool;
    var finish = function (msg) {
      recBusy = false;
      setRecBtn('录屏', false);
      if (msg) showToast(msg);
    };
    if (!mt || typeof mt.writeTempFile !== 'function' || typeof mt.postNote !== 'function') {
      finish('已录制 ' + secs + ' 秒视频');
      try {
        var objUrl = URL.createObjectURL(blob);
        downloadDataUrl(objUrl, '软猫装箱子-' + secs + 's.webm');
        setTimeout(function () { try { URL.revokeObjectURL(objUrl); } catch (e) {} }, 10000);
      } catch (e) {}
      return;
    }
    if (lastTempPath) { cleanupTempFile(mt, lastTempPath); lastTempPath = ''; }
    var spec = App.Data.CATS[run.maxLv] || App.Data.CATS[0];
    var title = ('软猫挤满纸箱合出' + spec.name + '，太上头了').slice(0, 20);
    var content =
      '#小红书小工具 录了一段 ' + secs + ' 秒软猫装箱子实录！每只小猫都软乎乎会挤扁发声，摸鱼解压神器，分享给爱猫的朋友一起来玩。\n\n' +
      '#Alex游戏百宝箱 #软猫装箱子 #合成小游戏 #治愈系';

    showToast('正在生成视频笔记…');
    var fr = new FileReader();
    fr.onerror = function () { finish('视频读取失败'); };
    fr.onloadend = function () {
      if (!fr.result) { finish('视频转码失败'); return; }
      var writtenPath = '';
      writeTempFile(mt, fr.result, '.mp4').then(function (r) {
        writtenPath = (r && (r.filePath || r.tempFilePath)) || '';
        if (!writtenPath) throw new Error('no-video');
        lastTempPath = writtenPath;
        return mt.postNote({
          title: title,
          content: content,
          pageType: 'video_publish',
          mediaInfo: { video_resources: { video_url: writtenPath } }
        });
      }).then(function () {
        finish('即将打开视频发布页');
        var fp = writtenPath;
        setTimeout(function () {
          cleanupTempFile(mt, fp);
          if (lastTempPath === fp) lastTempPath = '';
        }, 15000);
      }, function () {
        if (writtenPath) cleanupTempFile(mt, writtenPath);
        finish('视频发布失败，请重试');
      });
    };
    fr.readAsDataURL(blob);
  }

  function stopRecord() {
    if (recTimer) { clearTimeout(recTimer); recTimer = null; }
    if (recTickTimer) { clearInterval(recTickTimer); recTickTimer = null; }
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.stop(); } catch (e) {}
    }
  }

  function toggleRecord() {
    if (recBusy) { showToast('视频处理中，请稍候'); return; }
    if (recorder) { stopRecord(); return; }
    if (!canvas || !canvas.captureStream || !root.MediaRecorder) {
      showToast('当前环境暂不支持录屏');
      return;
    }
    try {
      cleanupRecStream();
      var mime = recMime();
      var opts = { videoBitsPerSecond: 1400000, audioBitsPerSecond: 96000 };
      if (mime) opts.mimeType = mime;
      recChunks = [];
      recBytes = 0;

      var stream = canvas.captureStream(30);
      var audioTrack = App.Sound.connectRecordingAudio();
      if (audioTrack) {
        try { stream.addTrack(audioTrack); } catch (e) {}
      }
      recStream = stream;

      recorder = new MediaRecorder(stream, opts);
      recorder.ondataavailable = function (ev) {
        if (ev.data && ev.data.size) { recChunks.push(ev.data); recBytes += ev.data.size; }
        if (recBytes > 33554432) { showToast('视频体积达上限，自动收尾'); stopRecord(); }
      };
      recorder.onstop = function () {
        if (recTimer) { clearTimeout(recTimer); recTimer = null; }
        if (recTickTimer) { clearInterval(recTickTimer); recTickTimer = null; }
        var usedMime = (recorder && recorder.mimeType) || mime || 'video/webm';
        recorder = null;
        cleanupRecStream();
        var secs = Math.max(1, Math.round((Date.now() - recStartAt) / 1000));
        var blob = new Blob(recChunks, { type: usedMime.split(';')[0] });
        if (!blob.size) { setRecBtn('录屏', false); showToast('未录到有效画面'); return; }
        publishVideo(blob, secs);
      };
      recorder.start(500);
      recStartAt = Date.now();
      recTimer = setTimeout(stopRecord, 59000);
      setRecBtn('录制 59s', true);
      showToast('开始录屏（最长59秒），录完可直接发笔记分享');
      recTickTimer = setInterval(function () {
        if (!recorder) return;
        var left = Math.max(0, 59 - Math.floor((Date.now() - recStartAt) / 1000));
        setRecBtn('录制 ' + left + 's', true);
      }, 500);
    } catch (e) {
      recorder = null;
      cleanupRecStream();
      setRecBtn('录屏', false);
      showToast('录屏启动失败');
    }
  }

  function resizeStage() {
    var wrap = $('stage-wrap');
    if (!wrap || !canvas) return;
    var rect = wrap.getBoundingClientRect();
    stageW = Math.max(280, Math.floor(rect.width));
    stageH = Math.max(320, Math.floor(rect.height));
    dpr = Math.min(2, root.devicePixelRatio || 1);
    canvas.width = Math.floor(stageW * dpr);
    canvas.height = Math.floor(stageH * dpr);
    ctx = canvas.getContext('2d', { colorSpace: 'srgb' }) || canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var boxW = Math.min(stageW - 36, 360);
    var left = Math.floor((stageW - boxW) * 0.5);
    box = {
      left: left,
      right: left + boxW,
      top: 76,
      bottom: stageH - 16,
      dangerY: 132
    };
    if (phys) phys.setBox(box);
    run.aimX = clampAimX(run.aimX || stageW * 0.5);
  }

  function stepFrame(dt) {
    timeSec += dt;
    if (run.dropCd > 0) run.dropCd = Math.max(0, run.dropCd - dt);

    if (phys && !run.gameOver) {
      var over = phys.step(dt);
      run.dangerRatio = Math.min(1, over / 2.8);
      if (over >= 2.8) {
        triggerGameOver();
      }
    }

    for (var i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind !== 'text') p.vy += 200 * dt;
      p.rot += dt * 3;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  function renderFrame() {
    ctx.clearRect(0, 0, stageW, stageH);
    var theme = App.Data.THEMES[save.themeId] || App.Data.THEMES.cardboard;
    App.Renderer.drawStage(ctx, stageW, stageH, box, theme, run.dangerRatio, timeSec);

    // 瞄准虚线与待投放小猫
    if (!run.gameOver && run.dropCd <= 0.12) {
      var spec = App.Data.CATS[run.curLv];
      var ax = clampAimX(run.aimX);
      var ay = 40;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 110, 160, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(ax, ay + spec.r);
      ctx.lineTo(ax, box.bottom - 4);
      ctx.stroke();
      ctx.restore();

      App.Renderer.drawCat(ctx, { lv: run.curLv, x: ax, y: ay, r: spec.r, angle: 0, expr: 'idle' }, timeSec, true);
    }

    if (phys) {
      for (var i = 0; i < phys.cats.length; i++) {
        App.Renderer.drawCat(ctx, phys.cats[i], timeSec, false);
      }
    }
    App.Renderer.drawParticles(ctx, particles);
  }

  function loop(ts) {
    if (!started) return;
    if (!lastTs) lastTs = ts;
    var dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    stepFrame(dt);
    renderFrame();
    root.requestAnimationFrame(loop);
  }

  function bindEvents() {
    function posX(ev) {
      var rect = canvas.getBoundingClientRect();
      return ev.clientX - rect.left;
    }
    canvas.addEventListener('pointerdown', function (ev) {
      ev.preventDefault();
      App.Sound.unlock();
      if (run.gameOver) return;
      run.aiming = true;
      run.aimX = clampAimX(posX(ev));
    });
    root.addEventListener('pointermove', function (ev) {
      if (!run.aiming || run.gameOver) return;
      run.aimX = clampAimX(posX(ev));
    });
    root.addEventListener('pointerup', function () {
      if (!run.aiming || run.gameOver) return;
      run.aiming = false;
      dropCurrentCat();
    });
    root.addEventListener('pointercancel', function () { run.aiming = false; });
    root.addEventListener('resize', resizeStage);

    $('btn-shake').onclick = function () { App.Sound.unlock(); useShakeProp(); };
    $('btn-magic').onclick = function () { App.Sound.unlock(); useMagicProp(); };
    $('btn-dex').onclick = function () { App.Sound.unlock(); openDexModal(); };
    $('btn-rank').onclick = function () { App.Sound.unlock(); openRankModal(); };
    $('rank-tab-day').onclick = function () { App.Sound.unlock(); loadRankData('day'); };
    $('rank-tab-all').onclick = function () { App.Sound.unlock(); loadRankData('all'); };
    $('btn-save-rank').onclick = function () { App.Sound.unlock(); exportRankPoster('save'); };
    $('btn-post-rank').onclick = function () { App.Sound.unlock(); exportRankPoster('post'); };
    $('btn-rank-follow').onclick = function () { App.Sound.unlock(); triggerFollowAuthor(); };
    $('btn-cert').onclick = function () { App.Sound.unlock(); openCertModal(false); };
    $('btn-restart').onclick = function () { App.Sound.unlock(); resetRound(); showToast('已重新开启新猫箱'); };
    $('btn-restart-from-cert').onclick = function () { $('modal-cert').classList.remove('open'); resetRound(); };
    $('btn-sound').onclick = function () {
      save.muted = !save.muted;
      App.Sound.setMuted(save.muted);
      if (!save.muted) App.Sound.unlock();
      persistSave();
      updateHud();
    };
    $('btn-record').onclick = function () { App.Sound.unlock(); toggleRecord(); };
    $('btn-save-cert').onclick = function () { App.Sound.unlock(); saveCertImage(); };
    $('btn-post-cert').onclick = function () { App.Sound.unlock(); postCertNote(); };

    $('btn-follow-gift').onclick = function () { App.Sound.unlock(); openGiftModal(); };
    $('btn-claim-follow').onclick = function () { App.Sound.unlock(); triggerFollowAuthor(); };
    $('btn-cert-follow').onclick = function () { App.Sound.unlock(); triggerFollowAuthor(); };
    $('btn-follow-go').onclick = function () { App.Sound.unlock(); triggerFollowAuthor(); };
    $('btn-follow-close').onclick = function () { $('follow-bar').classList.remove('show'); };
    $('btn-toggle-theme').onclick = function () {
      App.Sound.unlock();
      save.themeId = save.themeId === 'sakura_star' ? 'cardboard' : 'sakura_star';
      persistSave();
      updateHud();
      showToast('已切换：' + App.Data.THEMES[save.themeId].name);
    };

    var closes = document.querySelectorAll('[data-close]');
    for (var i = 0; i < closes.length; i++) {
      closes[i].onclick = function () {
        var el = $(this.getAttribute('data-close'));
        if (el) el.classList.remove('open');
      };
    }
  }

  function submitScoreToRank(score) {
    if (!score || score <= 0) return;
    if (root.xhsBridge && typeof root.xhsBridge.submitScore === 'function') {
      try { root.xhsBridge.submitScore(score, 1); } catch (e) {}
    }
  }

  function loadRankData(period) {
    rankPeriod = period || 'day';
    $('rank-tab-day').classList.toggle('active', rankPeriod === 'day');
    $('rank-tab-all').classList.toggle('active', rankPeriod === 'all');
    var listEl = $('rank-list');
    listEl.innerHTML = '<div style="text-align:center;font-size:12px;color:#9A5C78;padding:24px 0;">正在拉取榜单…</div>';
    $('rank-me-bar').textContent = '我的排名：加载中…';
    var promo = $('rank-follow-card');
    if (promo) promo.style.display = save.followPerks ? 'none' : 'flex';

    var bestNow = Math.max(run.score, save.bestScore);
    if (bestNow > 0) submitScoreToRank(bestNow);

    var pList = (root.xhsBridge && typeof root.xhsBridge.getRankList === 'function')
      ? root.xhsBridge.getRankList({ board: 1, period: rankPeriod, limit: 20 })
      : Promise.resolve({ data: [] });
    var pMe = (root.xhsBridge && typeof root.xhsBridge.getMyRank === 'function')
      ? root.xhsBridge.getMyRank({ board: 1, period: rankPeriod })
      : Promise.resolve({ status: 'NO_SCORE', rank: null, score: bestNow });
    var pProf = (root.xhsBridge && typeof root.xhsBridge.getUserProfile === 'function')
      ? root.xhsBridge.getUserProfile().catch(function () { return null; })
      : Promise.resolve(null);

    Promise.all([pList, pMe, pProf]).then(function (res) {
      var rawArr = (res[0] && res[0].data) || [];
      var me = res[1] || { rank: null, score: bestNow };
      var prof = res[2] || null;
      var myNick = (prof && (prof.nickName || prof.nickname || prof.name)) || '我（当前账号）';
      var myScoreVal = Math.max(bestNow, (me && me.score) || 0);

      // 过滤掉本地兜底生成的旧占位条目，确保真实账号始终上榜并按分排序
      var merged = [];
      var hasMeInServer = false;
      for (var i = 0; i < rawArr.length; i++) {
        var it = rawArr[i];
        var nm = String(it.nickname || '');
        if (nm.indexOf('本机历史最高纪录') !== -1 || nm.indexOf('挑战记录 #') !== -1) continue;
        if (it.isSelf || nm === myNick) {
          hasMeInServer = true;
          merged.push({ nickname: myNick, score: Math.max(myScoreVal, it.score || 0), isMe: true });
        } else {
          merged.push({ nickname: nm || '撸猫达人', score: it.score || 0, isMe: false });
        }
      }
      if (!hasMeInServer) {
        merged.push({ nickname: myNick, score: myScoreVal, isMe: true });
      }
      merged.sort(function (a, b) { return (b.score - a.score) || (b.isMe ? 1 : -1); });

      var myRankNum = 1;
      for (var k = 0; k < merged.length; k++) {
        merged[k].rank = k + 1;
        if (merged[k].isMe) myRankNum = k + 1;
      }
      if (me && me.rank && me.rank > 0 && hasMeInServer) myRankNum = me.rank;

      cachedRankList = merged;
      cachedMyRank = { rank: myRankNum, score: myScoreVal, nickname: myNick };

      listEl.innerHTML = '';
      for (var j = 0; j < merged.length; j++) {
        var item = merged[j];
        var row = document.createElement('div');
        row.className = 'rank-row' + (j === 0 ? ' top1' : '');
        var tag = item.isMe ? '（我）' : '';
        row.innerHTML =
          '<div class="rank-no">NO.' + item.rank + '</div>' +
          '<div class="rank-nick">' + String(item.nickname).replace(/</g, '&lt;') + tag + '</div>' +
          '<div class="rank-score">' + item.score + ' 分</div>';
        listEl.appendChild(row);
      }
      $('rank-me-bar').textContent = myNick + '：第 ' + myRankNum + ' 名  |  最高 ' + myScoreVal + ' 分';
    });
  }

  function openRankModal() {
    $('modal-rank').classList.add('open');
    loadRankData(rankPeriod);
  }

  function exportRankPoster(mode) {
    var cv = $('rank-export-canvas');
    var bestNow = Math.max(run.score, save.bestScore);
    var pLabel = rankPeriod === 'day' ? '今日全国榜' : '总榜排名';
    App.Renderer.renderRankCard(cv, pLabel, cachedMyRank, cachedRankList, bestNow, Math.max(run.maxLv, save.unlockedLv));
    var url = cv.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;

    if (mode === 'save') {
      if (mt && typeof mt.saveImageToPhotosAlbum === 'function' && typeof mt.writeTempFile === 'function') {
        var p = '';
        showToast('正在保存榜单图到相册…');
        writeTempFile(mt, url, '.png').then(function (r) {
          p = (r && (r.filePath || r.tempFilePath)) || '';
          if (!p) throw new Error('no-temp');
          return mt.saveImageToPhotosAlbum({ filePath: p });
        }).then(function () {
          cleanupTempFile(mt, p);
          showToast('榜单战绩图已保存到相册');
        }, function () {
          cleanupTempFile(mt, p);
          showToast('保存失败，可直接手机截屏');
        });
        return;
      }
      downloadDataUrl(url, '软猫装箱子-排行榜.png');
      return;
    }

    var rkTxt = (cachedMyRank && cachedMyRank.rank) ? ('第' + cachedMyRank.rank + '名') : '新晋上榜';
    var title = ('软猫装箱子冲上' + rkTxt + '，谁来挑战！').slice(0, 20);
    var content =
      '#小红书小工具 我在软猫装箱子打出了 ' + bestNow + ' 分，目前排名' + rkTxt + '！软绵绵的小猫塞满纸箱太解压了，快叫朋友来比比谁能先合出招财猫皇。\n\n' +
      '#Alex游戏百宝箱 #软猫装箱子 #合成小游戏 #解压小游戏';

    if (!mt || typeof mt.postNote !== 'function') {
      showToast('已生成高清榜单图，保存后可直接发小红书');
      downloadDataUrl(url, '软猫装箱子-排行榜.png');
      return;
    }
    function callPost(imgRef, cleanupPath) {
      return Promise.resolve(mt.postNote({
        title: title,
        content: content,
        pageType: 'photo_publish',
        mediaInfo: { image_resources: [{ url: imgRef }] }
      })).then(function () {
        showToast('即将打开图文发布页');
        if (cleanupPath) setTimeout(function () { cleanupTempFile(mt, cleanupPath); }, 15000);
      });
    }
    showToast('正在准备榜单图文笔记…');
    if (typeof mt.writeTempFile === 'function') {
      var wp = '';
      writeTempFile(mt, url, '.png').then(function (r) {
        wp = (r && (r.filePath || r.tempFilePath)) || '';
        if (!wp) throw new Error('no-img');
        return callPost(wp, wp);
      }).catch(function () {
        if (wp) cleanupTempFile(mt, wp);
        return callPost(url, '').catch(function () { showToast('打开发布页失败，可先保存榜单图'); });
      });
    } else {
      callPost(url, '').catch(function () { showToast('打开发布页失败，可先保存榜单图'); });
    }
  }

  function start() {
    canvas = $('stage');
    nextCanvas = $('next-cat-canvas');
    bindEvents();
    loadSave(function () {
      resizeStage();
      resetRound();
      started = true;
      root.requestAnimationFrame(loop);
    });
  }

  App.Game = { start: start, getRun: function () { return run; }, getSave: function () { return save; } };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})(window);
