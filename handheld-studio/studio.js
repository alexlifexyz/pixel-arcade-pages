(function (root) {
  'use strict';

  var IS_STUDIO_SUBDIR = /\/handheld-studio\/(?:index\.html)?$/.test(location.pathname);
  var REPO_PREFIX = IS_STUDIO_SUBDIR ? '../' : './';
  var STUDIO_PREFIX = IS_STUDIO_SUBDIR ? './' : 'handheld-studio/';

  var runtimeMode = 'detecting'; // 'server' | 'static'
  var games = [];
  var activePlatform = 'ALL';
  var searchQuery = '';
  var currentGame = null;
  var currentSpeed = 1;
  var cheatsAllOn = false;
  var recMode = 'game'; // 'game' = 纯净游戏画面 | 'full' = 含掌机外壳
  var corePollTimer = null;
  var lastStageLabel = '';

  var mediaRecorder = null;
  var recStream = null;
  var recChunks = [];
  var recTimer = null;
  var recStartTs = 0;
  var REC_MAX_MS = 59000;

  var activeCardDownloadUrl = '';
  var activeCardDownloadName = '';
  var activeVideoBlob = null;
  var activeVideoUrl = '';
  var activeVideoName = '';

  var IDB_NAME = 'ggemu_studio_snaps_v1';
  var IDB_STORE = 'snapshots';
  var idbPromise = null;

  var CARD_W = 480;
  var CARD_H = 440;
  var CRC_TABLE = (function () {
    var t = [], c, n, k;
    for (n = 0; n < 256; n++) {
      c = n;
      for (k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  var FORWARD_KEYS = {
    KeyW: 1, ArrowUp: 1,
    KeyS: 1, ArrowDown: 1,
    KeyA: 1, ArrowLeft: 1,
    KeyD: 1, ArrowRight: 1,
    KeyJ: 1, KeyK: 1, Space: 1,
    KeyU: 1, KeyI: 1, KeyQ: 1, KeyE: 1,
    Enter: 1, ShiftLeft: 1, ShiftRight: 1
  };

  var elShell = document.querySelector('.studio-shell');
  var elMobileTopbar = document.getElementById('mobile-topbar');
  var elMobileToolsBtn = document.getElementById('btn-mobile-tools');
  var elMobileToolsDrawer = document.getElementById('mobile-tools-drawer');
  var elMobileTitle = document.getElementById('m-game-title');
  var elMobileDot = document.getElementById('m-status-dot');
  var elMobileRec = document.getElementById('btn-mobile-rec');
  var elMobileSpeedGroup = document.getElementById('m-speed-group');
  var mBtnCheats = document.getElementById('m-btn-cheats');
  var mBtnRecMode = document.getElementById('m-btn-recmode');
  var mBtnNote = document.getElementById('m-btn-note');
  var mBtnReload = document.getElementById('m-btn-reload');
  var elMobileSnapBadge = document.getElementById('mobile-snap-badge');
  var elStorageModeBadge = document.getElementById('storage-mode-badge');

  var elGameList = document.getElementById('game-list');
  var elGameCount = document.getElementById('game-count-label');
  var elSearch = document.getElementById('search-input');
  var elFilters = document.getElementById('platform-filters');

  var elCurTitle = document.getElementById('cur-game-title');
  var elCurMeta = document.getElementById('cur-game-meta');
  var elFrame = document.getElementById('game-frame');
  var elEmpty = document.getElementById('empty-stage');
  var elCoreStatus = document.getElementById('core-status');

  var elSpeedGroup = document.getElementById('speed-group');
  var btnCheatsAll = document.getElementById('btn-cheats-all');
  var btnRecMode = document.getElementById('btn-rec-mode');
  var btnOpenNote = document.getElementById('btn-open-note');
  var btnReload = document.getElementById('btn-reload-game');
  var btnRecord = document.getElementById('btn-record-59');

  var elWarpSec = document.getElementById('warp-section');
  var elWarpTitle = document.getElementById('warp-title');
  var elWarpGrid = document.getElementById('warp-grid');

  var elSnapLabel = document.getElementById('snap-label');
  var elSnapNote = document.getElementById('snap-note');
  var btnSaveSnap = document.getElementById('btn-save-snap');
  var elFileImport = document.getElementById('file-import');
  var elSnapCount = document.getElementById('snap-count');
  var elSnapList = document.getElementById('snap-list');
  var elToast = document.getElementById('studio-toast');

  var elCardModal = document.getElementById('card-modal');
  var elCardModalTitle = document.getElementById('card-modal-title');
  var elCardModalSub = document.getElementById('card-modal-sub');
  var elCardPreviewImg = document.getElementById('card-preview-img');
  var elCardQrImg = document.getElementById('card-qr-img');
  var elCardMobileUrl = document.getElementById('card-mobile-url');
  var btnShareCardPng = document.getElementById('btn-share-card-png');
  var btnDlCardPng = document.getElementById('btn-dl-card-png');
  var btnCloseCardModal = document.getElementById('btn-close-card-modal');
  var elCardExtraTitle = document.getElementById('card-extra-title');
  var elGamePreviewQrImg = document.getElementById('game-preview-qr-img');
  var elCardExtraHint = document.getElementById('card-extra-hint');

  var elNoteModal = document.getElementById('note-modal');
  var elNoteModalSub = document.getElementById('note-modal-sub');
  var elVideoPreviewWrap = document.getElementById('video-preview-wrap');
  var elNoteVideoPreview = document.getElementById('note-video-preview');
  var btnShareVideo = document.getElementById('btn-share-video');
  var btnDownloadVideo = document.getElementById('btn-download-video');
  var elVideoMetaPill = document.getElementById('video-meta-pill');
  var elNoteTitleInput = document.getElementById('note-title-input');
  var elNoteTitleCount = document.getElementById('note-title-count');
  var elNoteContentInput = document.getElementById('note-content-input');
  var elNoteContentCount = document.getElementById('note-content-count');
  var btnCopyTitle = document.getElementById('btn-copy-title');
  var btnCopyContent = document.getElementById('btn-copy-content');
  var btnCopyAll = document.getElementById('btn-copy-all');
  var btnCloseNoteModal = document.getElementById('btn-close-note-modal');

  var toastTimer = null;
  function toast(msg) {
    if (!elToast) return;
    elToast.textContent = msg;
    elToast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { elToast.classList.remove('show'); }, 2600);
  }

  function isMobileViewport() {
    return window.innerWidth <= 1060;
  }

  function closeMobileTools() {
    if (elMobileToolsDrawer) elMobileToolsDrawer.hidden = true;
    if (elMobileToolsBtn) elMobileToolsBtn.classList.remove('active');
  }

  function switchMobileTab(tab) {
    if (!elShell) return;
    closeMobileTools();
    elShell.setAttribute('data-mobile-tab', tab);
    if (elMobileTopbar) {
      var btns = elMobileTopbar.querySelectorAll('.m-top-btn[data-tab]');
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('active', btns[i].getAttribute('data-tab') === tab);
      }
    }
  }

  function getIframeWin() {
    try {
      return elFrame && elFrame.contentWindow ? elFrame.contentWindow : null;
    } catch (e) {
      return null;
    }
  }

  function getCore() {
    var win = getIframeWin();
    return win && win.GGEMU_CORE ? win.GGEMU_CORE : null;
  }

  function getIframeRomId() {
    var win = getIframeWin();
    var c = win && win.GGEMU_CONFIG;
    return (c && (c.romId || c.title || c.gameId)) || 'handheld-preview';
  }

  function activateAudioSafe(core) {
    if (core && typeof core.activateAudio === 'function') {
      try { core.activateAudio(); } catch (_) {}
    }
  }

  function focusGameFrame() {
    if (isMobileViewport()) return;
    var win = getIframeWin();
    if (win && typeof win.focus === 'function') {
      try { win.focus(); } catch (_) {}
    }
    if (elFrame && typeof elFrame.focus === 'function') {
      try { elFrame.focus(); } catch (_) {}
    }
  }

  /* ================= IndexedDB 本地持久化（纯静态模式） ================= */
  function openIdb() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('当前浏览器不支持 IndexedDB'));
        return;
      }
      var req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          var store = db.createObjectStore(IDB_STORE, { keyPath: 'id' });
          store.createIndex('gameId', 'gameId', { unique: false });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB 打开失败')); };
    });
    return idbPromise;
  }

  function idbListAll() {
    return openIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var req = tx.objectStore(IDB_STORE).getAll();
        req.onsuccess = function () { resolve(req.result || []); };
        req.onerror = function () { reject(req.error); };
      });
    }).catch(function () { return []; });
  }

  function idbListGame(gameId) {
    return openIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var idx = tx.objectStore(IDB_STORE).index('gameId');
        var req = idx.getAll(IDBKeyRange.only(gameId));
        req.onsuccess = function () {
          var rows = req.result || [];
          rows.sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
          resolve(rows);
        };
        req.onerror = function () { reject(req.error); };
      });
    }).catch(function () { return []; });
  }

  function idbGet(snapId) {
    return openIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readonly');
        var req = tx.objectStore(IDB_STORE).get(snapId);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function idbPut(rec) {
    return openIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        var req = tx.objectStore(IDB_STORE).put(rec);
        req.onsuccess = function () { resolve(rec); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function idbDelete(snapId) {
    return openIdb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(IDB_STORE, 'readwrite');
        var req = tx.objectStore(IDB_STORE).delete(snapId);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  /* ================= 画布查找与缩略图 ================= */
  function findShellCanvas() {
    var win = getIframeWin();
    if (!win || !win.document) return null;
    var list = win.document.querySelectorAll('canvas');
    var best = null;
    var bestArea = 0;
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      var area = (c.width || 0) * (c.height || 0);
      if (area > bestArea) {
        bestArea = area;
        best = c;
      }
    }
    return best;
  }

  function findSourceCanvas() {
    var core = getCore();
    if (core && typeof core.source === 'function') {
      try {
        var src = core.source();
        if (src && src.width && src.height && typeof src.captureStream === 'function') {
          return src;
        }
      } catch (_) {}
    }
    return null;
  }

  function findTargetRecordCanvas() {
    if (recMode === 'game') {
      return findSourceCanvas() || findShellCanvas();
    }
    return findShellCanvas() || findSourceCanvas();
  }

  function captureThumbDataUrl() {
    try {
      var c = findSourceCanvas() || findShellCanvas();
      if (!c || !c.width || !c.height) return '';
      var tw = 240;
      var th = 180;
      var tmp = document.createElement('canvas');
      tmp.width = tw;
      tmp.height = th;
      var g = tmp.getContext('2d');
      g.fillStyle = '#080b12';
      g.fillRect(0, 0, tw, th);
      var scale = Math.min(tw / c.width, th / c.height);
      var dw = Math.round(c.width * scale);
      var dh = Math.round(c.height * scale);
      var dx = Math.round((tw - dw) / 2);
      var dy = Math.round((th - dh) / 2);
      g.imageSmoothingEnabled = false;
      g.drawImage(c, dx, dy, dw, dh);
      return tmp.toDataURL('image/png');
    } catch (e) {
      return '';
    }
  }

  /* ================= GGSV 存档卡编解码（100% 对齐 lab.js） ================= */
  function crc32(bytes) {
    var c = 0xffffffff, i;
    for (i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function fingerprintStr(str) {
    var h = 2166136261, i;
    for (i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h += (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24);
    }
    return (h >>> 0).toString(16).toUpperCase().slice(0, 6);
  }

  function buildSaveCardDataUrl(rawState, snapLabel) {
    var win = getIframeWin();
    var romKey = getIframeRomId();
    var z = 0;
    var data = rawState;
    if (win && win.LZString && typeof win.LZString.compressToBase64 === 'function') {
      try {
        var comp = win.LZString.compressToBase64(rawState);
        if (comp && comp.length < rawState.length) {
          z = 1;
          data = comp;
        }
      } catch (_) {}
    }

    var payload = JSON.stringify({
      g: 'ggemu',
      v: 2,
      z: z,
      romId: romKey,
      core: romKey,
      t: Date.now(),
      data: data
    });
    var bytes = new TextEncoder().encode(payload);
    var total = 12 + bytes.length;
    var rows = Math.ceil(total / (CARD_W * 3));

    var c = document.createElement('canvas');
    c.width = CARD_W;
    c.height = CARD_H + rows;
    var g = c.getContext('2d');

    g.fillStyle = '#f4f1ea';
    g.fillRect(0, 0, CARD_W, CARD_H);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = '#26272b';
    g.font = '800 26px PingFang SC, sans-serif';
    g.fillText('GGEMU 存档卡', 24, 42);
    g.fillStyle = '#8a8a90';
    g.font = '600 13px PingFang SC, sans-serif';
    var stampStr = new Date().toLocaleString('zh-CN', { hour12: false });
    g.fillText((snapLabel || '关卡快照') + ' · ' + stampStr, 24, 72);

    g.fillStyle = '#26272b';
    g.font = '700 20px PingFang SC, sans-serif';
    var gameTitle = (currentGame && currentGame.title) || romKey;
    g.fillText(gameTitle.length > 20 ? gameTitle.slice(0, 20) + '…' : gameTitle, 24, 112);

    g.fillStyle = '#6f7078';
    g.font = '14px PingFang SC, sans-serif';
    g.fillText('整份进度已写进这张图的底部像素里', 24, 146);
    g.fillText('导入时选这张原图即可继续玩，勿裁剪或压缩', 24, 170);

    g.fillStyle = '#e4573d';
    g.fillRect(24, 200, CARD_W - 48, 104);
    g.fillStyle = '#ffffff';
    g.font = '700 18px PingFang SC, sans-serif';
    g.fillText('更多经典怀旧游戏', 44, 232);
    g.font = '12px PingFang SC, sans-serif';
    g.fillText('红白机 · GameBoy · GBA · 超任', 44, 262);
    g.font = '800 22px PingFang SC, sans-serif';
    g.fillText('Alex 游戏百宝箱', 44, 294);

    g.fillStyle = '#8a8a90';
    g.font = '12px PingFang SC, sans-serif';
    g.fillText('存档数据藏在下方像素条，请保存原图', 24, 336);
    g.fillText('数据 ' + Math.round(bytes.length / 1024) + 'KB · 指纹 ' + fingerprintStr(payload), 24, 360);

    var imgData = g.createImageData(CARD_W, rows);
    var d = imgData.data;
    var header = new Uint8Array(12);
    header[0] = 71; header[1] = 71; header[2] = 83; header[3] = 86;
    header[4] = (bytes.length >>> 24) & 255;
    header[5] = (bytes.length >>> 16) & 255;
    header[6] = (bytes.length >>> 8) & 255;
    header[7] = bytes.length & 255;
    var crc = crc32(bytes);
    header[8] = (crc >>> 24) & 255;
    header[9] = (crc >>> 16) & 255;
    header[10] = (crc >>> 8) & 255;
    header[11] = crc & 255;

    var pos = 0;
    var totalPixels = CARD_W * rows;
    for (var i = 0; i < totalPixels; i++) {
      var b0 = pos < 12 ? header[pos] : (pos - 12 < bytes.length ? bytes[pos - 12] : 0);
      pos++;
      var b1 = pos < 12 ? header[pos] : (pos - 12 < bytes.length ? bytes[pos - 12] : 0);
      pos++;
      var b2 = pos < 12 ? header[pos] : (pos - 12 < bytes.length ? bytes[pos - 12] : 0);
      pos++;
      d[4 * i] = b0;
      d[4 * i + 1] = b1;
      d[4 * i + 2] = b2;
      d[4 * i + 3] = 255;
    }
    g.putImageData(imgData, 0, CARD_H);
    return c.toDataURL('image/png');
  }

  function dataUrlToBlob(dataUrl) {
    var parts = dataUrl.split(',');
    var mime = parts[0].match(/:(.*?);/)[1];
    var bstr = atob(parts[1]);
    var n = bstr.length;
    var u8 = new Uint8Array(n);
    while (n--) u8[n] = bstr.charCodeAt(n);
    return new Blob([u8], { type: mime });
  }

  function canSystemShareFile(file) {
    try {
      return typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] });
    } catch (_) {
      return false;
    }
  }

  function fetchSnapshotState(gameId, sp) {
    if (sp.source === 'idb') {
      return idbGet(sp.id).then(function (rec) {
        return rec && rec.stateData ? rec.stateData : '';
      });
    }
    if (sp.source === 'preset') {
      var presetUrl = STUDIO_PREFIX + 'snapshots/' + encodeURIComponent(gameId) + '/' + encodeURIComponent(sp.id) + '.state';
      return fetch(presetUrl).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      });
    }
    return fetch(REPO_PREFIX + 'api/snapshot-data/' + encodeURIComponent(gameId) + '/' + encodeURIComponent(sp.id))
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data || !data.ok || !data.stateData) throw new Error('读取失败');
        return data.stateData;
      });
  }

  function openMobileCardModal(gameId, sp) {
    if (!currentGame) return;
    fetchSnapshotState(gameId, sp)
      .then(function (stateData) {
        var cardDataUrl = buildSaveCardDataUrl(stateData, sp.label);
        activeCardDownloadUrl = cardDataUrl;
        activeCardDownloadName = gameId + '_' + sp.id + '_card.png';

        if (elCardModalTitle) elCardModalTitle.textContent = '关卡存档卡 · ' + (sp.label || '关卡快照');
        if (elCardModalSub) elCardModalSub.textContent = (currentGame.title || currentGame.id) + '（与小红书端内存档卡 100% 互通）';
        if (elCardPreviewImg) elCardPreviewImg.src = cardDataUrl;

        if (btnShareCardPng) {
          var testBlob = dataUrlToBlob(cardDataUrl);
          var testFile = new File([testBlob], activeCardDownloadName, { type: 'image/png' });
          btnShareCardPng.hidden = !canSystemShareFile(testFile);
        }

        if (runtimeMode === 'server') {
          return fetch(REPO_PREFIX + 'api/card-image/' + encodeURIComponent(gameId) + '/' + encodeURIComponent(sp.id), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cardDataUrl: cardDataUrl })
          }).then(function (r) { return r.json(); });
        }
        return null;
      })
      .then(function (res) {
        if (res && res.ok) {
          if (elCardExtraTitle) elCardExtraTitle.textContent = '2. 手机扫码领图 / 进小红书小工具';
          if (elCardQrImg) { elCardQrImg.src = res.qrUrl; elCardQrImg.hidden = false; }
          if (elCardMobileUrl) elCardMobileUrl.textContent = res.mobileUrl;
          if (elGamePreviewQrImg) {
            if (currentGame.previewQrUrl) {
              elGamePreviewQrImg.src = currentGame.previewQrUrl;
              elGamePreviewQrImg.hidden = false;
            } else {
              elGamePreviewQrImg.hidden = true;
            }
          }
          if (elCardExtraHint) elCardExtraHint.textContent = '电脑打的关卡可扫上方码把原图存进手机；进小红书小工具后点底部「存档 - 导入存档卡」即可秒切发笔记。';
        } else {
          if (elCardExtraTitle) elCardExtraTitle.textContent = '2. 打开小红书对应小工具导入';
          if (elCardQrImg) elCardQrImg.hidden = true;
          if (elCardMobileUrl) elCardMobileUrl.textContent = '';
          if (elGamePreviewQrImg) {
            if (currentGame.previewQrUrl) {
              elGamePreviewQrImg.src = currentGame.previewQrUrl;
              elGamePreviewQrImg.hidden = false;
            } else {
              elGamePreviewQrImg.hidden = true;
            }
          }
          if (elCardExtraHint) elCardExtraHint.textContent = '1. 长按左侧存档卡存原图到相册；2. 打开小红书进入该小工具；3. 点「存档 - 导入存档卡」选刚保存的图片秒切关卡，录完直接拉起发笔记并自动关联小工具。';
        }
        if (elCardModal) elCardModal.hidden = false;
      })
      .catch(function (err) {
        toast('生成存档卡异常：' + (err && err.message ? err.message : String(err)));
      });
  }

  /* ================= 视频预览与发笔记助手 ================= */
  function buildNoteDraft() {
    var win = getIframeWin();
    var gCfg = (win && win.GGEMU_CONFIG) || {};
    var cCfg = (win && win.CONFIG) || {};
    var sub = (currentGame && currentGame.submitMeta) || {};
    var gameName = gCfg.gameName || cCfg.gameName || sub.appName || (currentGame && currentGame.title) || '经典掌机';

    var rawTitle = gCfg.shareTitle || cCfg.shareTitle || sub.shareTitle || '';
    if (!rawTitle) {
      var stagePart = lastStageLabel ? ('直接空降' + lastStageLabel + '，') : '';
      rawTitle = (stagePart + gameName + '还是当年的手感').slice(0, 20);
    }

    var rawContent = gCfg.shareContent || cCfg.shareContent || sub.shareContent || '';
    if (!rawContent) {
      var stageTip = lastStageLabel ? ('这次直接切到【' + lastStageLabel + '】实录一段操作，') : '翻出这款经典实录一段操作，';
      rawContent =
        stageTip + '配乐和手感还是当年那味！\n\n' +
        (sub.slogan ? ('核心体验：' + sub.slogan + '，手机上随时都能开一局。\n\n') : '') +
        '你们当年玩《' + gameName + '》最难忘哪一关？评论区聊聊！\n\n' +
        '#小红书小工具 #怀旧游戏 #经典游戏 #童年回忆 #复古掌机 #Alex游戏百宝箱';
    }
    return { title: rawTitle, content: rawContent, gameName: gameName };
  }

  function updateNoteCounters() {
    if (elNoteTitleInput && elNoteTitleCount) {
      var tLen = elNoteTitleInput.value.length;
      elNoteTitleCount.textContent = tLen + ' / 20';
      elNoteTitleCount.classList.toggle('warn', tLen > 20);
    }
    if (elNoteContentInput && elNoteContentCount) {
      elNoteContentCount.textContent = elNoteContentInput.value.length + ' 字';
    }
  }

  function triggerDownloadUrl(url, filename) {
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function openNoteModal(fromRecord, videoBlob, videoName) {
    if (!currentGame) { toast('请先选择一款游戏'); return; }
    var draft = buildNoteDraft();
    if (elNoteTitleInput) elNoteTitleInput.value = draft.title;
    if (elNoteContentInput) elNoteContentInput.value = draft.content;
    updateNoteCounters();

    if (fromRecord && videoBlob && elVideoPreviewWrap && elNoteVideoPreview) {
      if (activeVideoUrl) {
        try { URL.revokeObjectURL(activeVideoUrl); } catch (_) {}
      }
      activeVideoBlob = videoBlob;
      activeVideoName = videoName || 'handheld.mp4';
      activeVideoUrl = URL.createObjectURL(videoBlob);
      elNoteVideoPreview.src = activeVideoUrl;
      elVideoPreviewWrap.hidden = false;

      if (elVideoMetaPill) {
        elVideoMetaPill.textContent = (videoBlob.size / 1024 / 1024).toFixed(2) + ' MB · ' + activeVideoName.split('.').pop().toUpperCase();
      }
      if (btnShareVideo) {
        var vFile = new File([videoBlob], activeVideoName, { type: videoBlob.type || 'video/mp4' });
        btnShareVideo.hidden = !canSystemShareFile(vFile);
      }
      if (elNoteModalSub) {
        elNoteModalSub.textContent = '先在下方回放确认视频画面与声音，满意后再存相册/下载并复制文案发笔记';
      }
    } else {
      if (elVideoPreviewWrap) elVideoPreviewWrap.hidden = true;
      if (elNoteModalSub) {
        elNoteModalSub.textContent = '当前游戏：' + draft.gameName + '（已读取工程宣发配置）';
      }
    }

    if (elNoteModal) elNoteModal.hidden = false;
  }

  function copyText(str, okMsg) {
    if (!str) { toast('内容为空'); return; }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(str).then(function () {
        toast(okMsg);
      }).catch(function () {
        fallbackCopy(str, okMsg);
      });
      return;
    }
    fallbackCopy(str, okMsg);
  }

  function fallbackCopy(str, okMsg) {
    var ta = document.createElement('textarea');
    ta.value = str;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      toast(okMsg);
    } catch (_) {
      toast('复制失败，请手动全选复制');
    }
    document.body.removeChild(ta);
  }

  /* ================= 列表与快照渲染 ================= */
  function renderGameList() {
    if (!elGameList) return;
    var q = searchQuery.trim().toLowerCase();
    var filtered = [];
    var knownMain = { NES: 1, GBA: 1, CPS1: 1, GBC: 1, MD: 1 };
    for (var i = 0; i < games.length; i++) {
      var gm = games[i];
      if (activePlatform === 'HAS_SNAP' && gm.snapshotCount <= 0) continue;
      if (activePlatform === 'OTHER' && knownMain[gm.platform]) continue;
      if (activePlatform !== 'ALL' && activePlatform !== 'HAS_SNAP' && activePlatform !== 'OTHER' && gm.platform !== activePlatform) continue;
      if (q && gm.title.toLowerCase().indexOf(q) === -1 && gm.id.toLowerCase().indexOf(q) === -1) continue;
      filtered.push(gm);
    }

    elGameList.innerHTML = '';
    for (var j = 0; j < filtered.length; j++) {
      (function (gm) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'game-item' + (currentGame && currentGame.id === gm.id ? ' active' : '');

        if (gm.iconUrl) {
          var img = document.createElement('img');
          img.className = 'game-icon';
          img.src = gm.iconUrl;
          img.loading = 'lazy';
          img.alt = '';
          btn.appendChild(img);
        } else {
          var blankIcon = document.createElement('div');
          blankIcon.className = 'game-icon';
          btn.appendChild(blankIcon);
        }

        var meta = document.createElement('div');
        meta.className = 'game-meta';

        var nameEl = document.createElement('div');
        nameEl.className = 'game-name';
        nameEl.textContent = gm.title;

        var subEl = document.createElement('div');
        subEl.className = 'game-sub';

        var platTag = document.createElement('span');
        platTag.className = 'plat-tag';
        platTag.textContent = gm.platform;
        subEl.appendChild(platTag);

        var idSpan = document.createElement('span');
        idSpan.textContent = gm.id;
        subEl.appendChild(idSpan);

        if (gm.snapshotCount > 0) {
          var snapBadge = document.createElement('span');
          snapBadge.className = 'snap-badge';
          snapBadge.textContent = gm.snapshotCount + ' 关';
          subEl.appendChild(snapBadge);
        }

        meta.appendChild(nameEl);
        meta.appendChild(subEl);
        btn.appendChild(meta);
        btn.addEventListener('click', function () {
          selectGame(gm);
          if (isMobileViewport()) switchMobileTab('center');
        });
        elGameList.appendChild(btn);
      })(filtered[j]);
    }
  }

  function renderWarpPanel(gameId) {
    var cfg = root.STUDIO_WARPS && root.STUDIO_WARPS[gameId];
    if (!cfg || !elWarpSec || !elWarpGrid) {
      if (elWarpSec) elWarpSec.hidden = true;
      return;
    }
    elWarpSec.hidden = false;
    if (elWarpTitle) elWarpTitle.textContent = cfg.title;
    elWarpGrid.innerHTML = '';
    for (var i = 0; i < cfg.buttons.length; i++) {
      (function (b) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'warp-btn';
        btn.textContent = b.label;
        btn.addEventListener('click', function () {
          var win = getIframeWin();
          var core = getCore();
          if (!win || !core) { toast('游戏内核尚未就绪'); return; }
          var res = b.run(win, core);
          if (res && res.ok) {
            lastStageLabel = b.label;
            if (isMobileViewport()) switchMobileTab('center');
          }
          toast(res && res.msg ? res.msg : '已执行跳关');
          focusGameFrame();
        });
        elWarpGrid.appendChild(btn);
      })(cfg.buttons[i]);
    }
  }

  function downloadStateFile(gameId, sp) {
    fetchSnapshotState(gameId, sp)
      .then(function (stateData) {
        var blob = new Blob([stateData], { type: 'text/plain;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        triggerDownloadUrl(url, gameId + '_' + sp.id + '.state');
        setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
        toast('已导出快照文件 .state');
      })
      .catch(function () { toast('导出快照失败'); });
  }

  function fetchSnapshotsForGame(gm) {
    if (runtimeMode === 'server') {
      return fetch(REPO_PREFIX + 'api/snapshots/' + encodeURIComponent(gm.id))
        .then(function (r) { return r.json(); })
        .then(function (data) {
          var items = (data && data.snapshots) || [];
          return items.map(function (it) {
            it.source = 'server';
            if (it.thumbUrl && it.thumbUrl.indexOf('/handheld-studio/') === 0) {
              it.thumbUrl = STUDIO_PREFIX + it.thumbUrl.slice('/handheld-studio/'.length);
            }
            return it;
          });
        });
    }
    var presets = (gm.presets || []).map(function (p) {
      return {
        id: p.id,
        label: p.label,
        note: p.note,
        sizeKB: p.sizeKB,
        thumbUrl: p.hasThumb ? (STUDIO_PREFIX + 'snapshots/' + encodeURIComponent(gm.id) + '/' + encodeURIComponent(p.id) + '.png') : '',
        createdAt: p.createdAt,
        source: 'preset'
      };
    });
    return idbListGame(gm.id).then(function (localRows) {
      var locals = localRows.map(function (r) {
        return {
          id: r.id,
          label: r.label,
          note: r.note,
          sizeKB: r.sizeKB,
          thumbUrl: r.thumbDataUrl || '',
          createdAt: r.createdAt,
          source: 'idb'
        };
      });
      return locals.concat(presets);
    });
  }

  function loadSnapshots(gm) {
    if (!elSnapList || !gm) return;
    fetchSnapshotsForGame(gm)
      .then(function (list) {
        if (elSnapCount) elSnapCount.textContent = list.length + ' 个节点';
        if (elMobileSnapBadge) {
          elMobileSnapBadge.textContent = String(list.length);
          elMobileSnapBadge.hidden = list.length <= 0;
        }
        gm.snapshotCount = list.length;
        renderGameList();

        elSnapList.innerHTML = '';
        if (list.length === 0) {
          var empty = document.createElement('div');
          empty.className = 'snap-empty';
          empty.innerHTML = '当前游戏还没有保存关卡快照。<br>开启快进或一键护体，打到第 2 关或 Boss 房点上方「保存当前为关卡快照」，支持一键秒切、长按领存档卡及录屏。';
          elSnapList.appendChild(empty);
          return;
        }

        for (var i = 0; i < list.length; i++) {
          (function (sp) {
            var card = document.createElement('div');
            card.className = 'snap-card';

            if (sp.thumbUrl) {
              var thumbImg = document.createElement('img');
              thumbImg.className = 'snap-thumb';
              thumbImg.src = sp.thumbUrl;
              thumbImg.alt = '';
              card.appendChild(thumbImg);
            } else {
              var thumbBlank = document.createElement('div');
              thumbBlank.className = 'snap-thumb';
              card.appendChild(thumbBlank);
            }

            var info = document.createElement('div');
            info.className = 'snap-info';

            var labelRow = document.createElement('div');
            labelRow.className = 'snap-label-row';

            var labelEl = document.createElement('div');
            labelEl.className = 'snap-label';
            labelEl.textContent = sp.label || '关卡快照';
            labelRow.appendChild(labelEl);

            if (sp.source === 'preset' || sp.source === 'idb') {
              var tag = document.createElement('span');
              tag.className = 'snap-origin-tag' + (sp.source === 'preset' ? ' preset' : '');
              tag.textContent = sp.source === 'preset' ? '官方' : '本机';
              labelRow.appendChild(tag);
            }

            var meta1 = document.createElement('div');
            meta1.className = 'snap-meta';
            meta1.textContent = (sp.note ? sp.note + ' · ' : '') + (sp.sizeKB || 0) + ' KB';

            var meta2 = document.createElement('div');
            meta2.className = 'snap-meta';
            meta2.textContent = sp.createdAt || '';

            info.appendChild(labelRow);
            info.appendChild(meta1);
            info.appendChild(meta2);
            card.appendChild(info);

            var acts = document.createElement('div');
            acts.className = 'snap-actions';

            var topActs = document.createElement('div');
            topActs.className = 'snap-top-actions';

            var loadBtn = document.createElement('button');
            loadBtn.type = 'button';
            loadBtn.className = 'snap-load-btn';
            loadBtn.textContent = '秒切';
            loadBtn.addEventListener('click', function () { applySnapshot(gm.id, sp); });

            var mobileBtn = document.createElement('button');
            mobileBtn.type = 'button';
            mobileBtn.className = 'snap-mobile-btn';
            mobileBtn.textContent = '存档卡';
            mobileBtn.title = '生成相册存档卡图片，可在小红书小工具直接导入';
            mobileBtn.addEventListener('click', function () { openMobileCardModal(gm.id, sp); });

            topActs.appendChild(loadBtn);
            topActs.appendChild(mobileBtn);

            var subActs = document.createElement('div');
            subActs.className = 'snap-sub-actions';

            var dlBtn = document.createElement('button');
            dlBtn.type = 'button';
            dlBtn.className = 'snap-dl-btn';
            dlBtn.textContent = '导出';
            dlBtn.addEventListener('click', function () { downloadStateFile(gm.id, sp); });

            subActs.appendChild(dlBtn);
            if (sp.source !== 'preset') {
              var delBtn = document.createElement('button');
              delBtn.type = 'button';
              delBtn.className = 'snap-del-btn';
              delBtn.textContent = '删除';
              delBtn.addEventListener('click', function () { deleteSnapshot(gm, sp); });
              subActs.appendChild(delBtn);
            }

            acts.appendChild(topActs);
            acts.appendChild(subActs);
            card.appendChild(acts);
            elSnapList.appendChild(card);
          })(list[i]);
        }
      })
      .catch(function () {
        if (elSnapList) elSnapList.innerHTML = '<div class="snap-empty">读取快照失败</div>';
      });
  }

  function applySnapshot(gameId, sp) {
    var core = getCore();
    if (!core || typeof core.importState !== 'function') {
      toast('请等待游戏内核启动完成后再切关');
      return;
    }
    fetchSnapshotState(gameId, sp)
      .then(function (stateData) {
        return Promise.resolve(core.importState(stateData)).then(function () {
          activateAudioSafe(core);
          lastStageLabel = sp.label || '';
          toast('已秒切至关卡：' + sp.label);
          if (isMobileViewport()) switchMobileTab('center');
          focusGameFrame();
        });
      })
      .catch(function (err) {
        toast('切关失败：' + (err && err.message ? err.message : '内核拒绝导入'));
      });
  }

  function deleteSnapshot(gm, sp) {
    if (sp.source === 'idb') {
      idbDelete(sp.id).then(function () {
        toast('已删除本机快照');
        loadSnapshots(gm);
      });
      return;
    }
    fetch(REPO_PREFIX + 'api/snapshots/' + encodeURIComponent(gm.id) + '/' + encodeURIComponent(sp.id), { method: 'DELETE' })
      .then(function () {
        toast('已删除关卡快照');
        loadSnapshots(gm);
      });
  }

  function persistSnapshot(gm, label, note, stateStr, thumb) {
    if (runtimeMode === 'server') {
      return fetch(REPO_PREFIX + 'api/snapshots/' + encodeURIComponent(gm.id), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: label, note: note, stateData: stateStr, thumbDataUrl: thumb })
      }).then(function (r) { return r.json(); }).then(function (res) {
        if (!res || !res.ok) throw new Error((res && res.error) || '保存失败');
        return res.snapshot;
      });
    }
    var nowTs = Date.now();
    var rec = {
      id: 'idb_' + nowTs + '_' + Math.random().toString(16).slice(2, 6),
      gameId: gm.id,
      label: label,
      note: note,
      stateData: stateStr,
      thumbDataUrl: thumb,
      sizeKB: Math.round((new Blob([stateStr]).size / 1024) * 10) / 10,
      createdAt: new Date(nowTs).toLocaleString('zh-CN', { hour12: false }),
      ts: nowTs,
      source: 'idb'
    };
    return idbPut(rec);
  }

  function saveCurrentSnapshot() {
    if (!currentGame) { toast('请先选择一款游戏'); return; }
    var core = getCore();
    if (!core || typeof core.exportState !== 'function') {
      toast('游戏内核尚未就绪，请先点画面启动游戏');
      return;
    }
    var label = (elSnapLabel && elSnapLabel.value.trim()) || ('关卡节点 ' + new Date().toTimeString().slice(0, 5));
    var note = (elSnapNote && elSnapNote.value.trim()) || '';

    Promise.resolve(core.exportState()).then(function (rawState) {
      if (!rawState) { toast('内核返回空快照，请确认游戏已进入运行画面'); return null; }
      var stateStr = typeof rawState === 'string' ? rawState : JSON.stringify(rawState);
      var thumb = captureThumbDataUrl();
      return persistSnapshot(currentGame, label, note, stateStr, thumb);
    }).then(function (saved) {
      if (!saved) return;
      lastStageLabel = saved.label;
      if (elSnapLabel) elSnapLabel.value = '';
      if (elSnapNote) elSnapNote.value = '';
      toast('已保存关卡快照：' + saved.label);
      loadSnapshots(currentGame);
      focusGameFrame();
    }).catch(function (err) {
      toast('保存快照异常：' + (err && err.message ? err.message : String(err)));
    });
  }

  function decodePngSaveCard(file, onDecoded) {
    var url = URL.createObjectURL(file);
    var im = new Image();
    im.onload = function () {
      URL.revokeObjectURL(url);
      try {
        if (im.naturalWidth !== CARD_W || im.naturalHeight <= CARD_H) {
          throw new Error('尺寸不符合存档卡格式');
        }
        var cv = document.createElement('canvas');
        cv.width = im.naturalWidth;
        cv.height = im.naturalHeight;
        var g = cv.getContext('2d');
        g.drawImage(im, 0, 0);
        var px = g.getImageData(0, CARD_H, CARD_W, im.naturalHeight - CARD_H).data;
        var buf = new Uint8Array(Math.floor(px.length / 4) * 3);
        for (var i = 0; i < buf.length; i++) {
          buf[i] = px[4 * Math.floor(i / 3) + (i % 3)];
        }
        if (buf[0] !== 71 || buf[1] !== 71 || buf[2] !== 83 || buf[3] !== 86) {
          throw new Error('缺少 GGSV 存档卡标识');
        }
        var dv = new DataView(buf.buffer);
        var len = dv.getUint32(4);
        if (!len || len + 12 > buf.length) throw new Error('存档卡数据长度异常');
        var body = buf.slice(12, 12 + len);
        if (crc32(body) !== dv.getUint32(8)) throw new Error('存档卡校验失败');
        var obj = JSON.parse(new TextDecoder().decode(body));
        if (obj.g !== 'ggemu' || typeof obj.data !== 'string' || !obj.data) {
          throw new Error('存档卡内容无效');
        }
        var raw = obj.data;
        if (obj.z) {
          var win = getIframeWin();
          if (win && win.LZString && typeof win.LZString.decompressFromBase64 === 'function') {
            raw = win.LZString.decompressFromBase64(obj.data) || obj.data;
          }
        }
        onDecoded(null, { raw: raw, romId: obj.romId || '' });
      } catch (err) {
        onDecoded(err);
      }
    };
    im.onerror = function () {
      URL.revokeObjectURL(url);
      onDecoded(new Error('无法读取该 PNG 图片'));
    };
    im.src = url;
  }

  function importAndSaveState(text, label, note) {
    if (!currentGame) return;
    var core = getCore();
    var thumb = captureThumbDataUrl();
    persistSnapshot(currentGame, label, note, text, thumb)
      .then(function () {
        lastStageLabel = label;
        toast('已导入并保存快照：' + label);
        loadSnapshots(currentGame);
        if (core && typeof core.importState === 'function') {
          Promise.resolve(core.importState(text)).then(function () {
            activateAudioSafe(core);
            if (isMobileViewport()) switchMobileTab('center');
            focusGameFrame();
          }).catch(function () {});
        }
      })
      .catch(function () {
        toast('导入保存失败');
      });
  }

  function setSpeed(mult) {
    currentSpeed = mult;
    [elSpeedGroup, elMobileSpeedGroup].forEach(function (grp) {
      if (!grp) return;
      var btns = grp.querySelectorAll('.tool-btn');
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('active', Number(btns[i].getAttribute('data-speed')) === mult);
      }
    });
    var core = getCore();
    if (core && typeof core.setSpeed === 'function') {
      try {
        core.setSpeed(mult);
        var actual = typeof core.getSpeedMultiplier === 'function' ? core.getSpeedMultiplier() : mult;
        if (actual && actual !== mult) {
          toast('当前内核倍速上限为 ' + actual + 'x（已切换）');
        } else {
          toast('已切换至 ' + mult + 'x 倍速');
        }
      } catch (e) {}
    }
    focusGameFrame();
  }

  function toggleCheatsAll() {
    var core = getCore();
    if (!core || typeof core.getCheats !== 'function' || typeof core.setCheat !== 'function') {
      toast('当前游戏未配置通关攻略选项');
      return;
    }
    var list = core.getCheats() || [];
    var toggles = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (item && (!item.type || item.type === 'toggle')) {
        toggles.push(item);
      }
    }
    if (toggles.length === 0) {
      toast('当前游戏暂无可开关的护体选项');
      return;
    }
    cheatsAllOn = !cheatsAllOn;
    for (var j = 0; j < toggles.length; j++) {
      try { core.setCheat(toggles[j].id, cheatsAllOn); } catch (e) {}
    }
    if (btnCheatsAll) btnCheatsAll.classList.toggle('is-on', cheatsAllOn);
    if (mBtnCheats) mBtnCheats.classList.toggle('is-on', cheatsAllOn);
    toast(cheatsAllOn ? ('已一键开启 ' + toggles.length + ' 项护体攻略，冲关更轻松') : '已恢复原版难度');
    focusGameFrame();
  }

  function toggleRecMode() {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      toast('录屏进行中，请先停止录屏后再切换画面模式');
      return;
    }
    recMode = recMode === 'game' ? 'full' : 'game';
    [btnRecMode, mBtnRecMode].forEach(function (b) {
      if (!b) return;
      b.textContent = recMode === 'game' ? '录纯画面' : '录含掌机壳';
      b.classList.toggle('is-on', recMode === 'full');
    });
    toast(recMode === 'game' ? '录屏模式：纯净游戏原始画面（推荐）' : '录屏模式：含拟物掌机外壳与按键');
    focusGameFrame();
  }

  function cleanupRecStream() {
    if (!recStream) return;
    try {
      var tracks = recStream.getTracks();
      for (var i = 0; i < tracks.length; i++) {
        if (tracks[i] && tracks[i].kind === 'video') {
          try { tracks[i].stop(); } catch (_) {}
        }
      }
    } catch (_) {}
    recStream = null;
  }

  function stopRecording() {
    if (recTimer) { clearInterval(recTimer); recTimer = null; }
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      try { mediaRecorder.stop(); } catch (e) {}
    }
  }

  function toggleRecording() {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      stopRecording();
      return;
    }
    if (!currentGame) { toast('请先选择一款游戏'); return; }
    var c = findTargetRecordCanvas();
    if (!c || typeof c.captureStream !== 'function') {
      toast('未找到可录制的游戏画布，请先等游戏出画面');
      return;
    }

    var core = getCore();
    activateAudioSafe(core);

    var stream = c.captureStream(60);
    if (core && typeof core.connectRecordingAudio === 'function') {
      try {
        var audioTrack = core.connectRecordingAudio();
        if (audioTrack && audioTrack.readyState !== 'ended') {
          stream.addTrack(audioTrack);
        }
      } catch (e) {}
    }
    recStream = stream;

    recChunks = [];
    var mime = '';
    var cands = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm'
    ];
    for (var i = 0; i < cands.length; i++) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(cands[i])) {
        mime = cands[i];
        break;
      }
    }

    try {
      mediaRecorder = mime
        ? new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4500000 })
        : new MediaRecorder(stream);
    } catch (e) {
      cleanupRecStream();
      toast('当前浏览器不支持 MediaRecorder 录屏');
      return;
    }

    mediaRecorder.ondataavailable = function (ev) {
      if (ev.data && ev.data.size > 0) recChunks.push(ev.data);
    };
    mediaRecorder.onstop = function () {
      if (recTimer) { clearInterval(recTimer); recTimer = null; }
      cleanupRecStream();
      [btnRecord, elMobileRec].forEach(function (rb) {
        if (!rb) return;
        rb.classList.remove('recording');
        rb.textContent = '59s 录屏';
      });
      var finalType = (mediaRecorder && mediaRecorder.mimeType) || mime || 'video/webm';
      var ext = finalType.indexOf('mp4') !== -1 ? 'mp4' : 'webm';
      var blob = new Blob(recChunks, { type: finalType });
      var fileName = (currentGame ? currentGame.id : 'handheld') + '_' + recMode + '_' + Date.now() + '.' + ext;
      mediaRecorder = null;

      // 桌面端自动触发下载；手机端弹窗先让用户播放预览后再点「存相册 / 分享视频」
      if (!isMobileViewport()) {
        var dlUrl = URL.createObjectURL(blob);
        triggerDownloadUrl(dlUrl, fileName);
        setTimeout(function () { URL.revokeObjectURL(dlUrl); }, 5000);
        toast('录屏已导出 .' + ext + '（' + (blob.size / 1024 / 1024).toFixed(2) + ' MB）');
      } else {
        toast('录制完成，请在下方试看回放并保存相册');
      }
      openNoteModal(true, blob, fileName);
    };

    recStartTs = Date.now();
    mediaRecorder.start(250);
    [btnRecord, elMobileRec].forEach(function (rb) {
      if (!rb) return;
      rb.classList.add('recording');
      rb.textContent = '停止 59s';
    });
    toast('开始录制 59 秒带声实况（' + (recMode === 'game' ? '纯画面' : '含掌机壳') + '）');
    if (isMobileViewport()) switchMobileTab('center');
    focusGameFrame();

    recTimer = setInterval(function () {
      var elapsed = Date.now() - recStartTs;
      var rem = Math.max(0, Math.ceil((REC_MAX_MS - elapsed) / 1000));
      if (btnRecord) btnRecord.textContent = '停止 ' + rem + 's';
      if (elMobileRec) elMobileRec.textContent = '停止 ' + rem + 's';
      if (elapsed >= REC_MAX_MS) stopRecording();
    }, 250);
  }

  function pollCoreReady() {
    if (corePollTimer) clearInterval(corePollTimer);
    if (elCoreStatus) {
      elCoreStatus.textContent = '正在连接模拟内核...';
      elCoreStatus.classList.remove('ready');
    }
    if (elMobileDot) elMobileDot.classList.remove('ready');
    var tries = 0;
    corePollTimer = setInterval(function () {
      tries++;
      var core = getCore();
      if (core && typeof core.exportState === 'function') {
        clearInterval(corePollTimer);
        corePollTimer = null;
        if (elCoreStatus) {
          elCoreStatus.textContent = '内核已连接 · 支持键盘/触控/手柄与录屏';
          elCoreStatus.classList.add('ready');
        }
        if (elMobileDot) elMobileDot.classList.add('ready');
        if (currentSpeed !== 1 && typeof core.setSpeed === 'function') {
          try { core.setSpeed(currentSpeed); } catch (e) {}
        }
      } else if (tries > 60) {
        clearInterval(corePollTimer);
        corePollTimer = null;
        if (elCoreStatus) elCoreStatus.textContent = '内核响应超时，请点复位重试';
      }
    }, 250);
  }

  function selectGame(gm) {
    stopRecording();
    currentGame = gm;
    lastStageLabel = '';
    cheatsAllOn = false;
    if (btnCheatsAll) btnCheatsAll.classList.remove('is-on');
    if (mBtnCheats) mBtnCheats.classList.remove('is-on');
    if (elCurTitle) elCurTitle.textContent = gm.title;
    if (elMobileTitle) elMobileTitle.textContent = gm.title;
    if (elCurMeta) elCurMeta.textContent = gm.platform + ' · tools/' + gm.id + '/index.html';
    if (elEmpty) elEmpty.classList.add('hidden');
    if (elFrame) elFrame.src = gm.gameUrl;
    renderGameList();
    renderWarpPanel(gm.id);
    loadSnapshots(gm);
    pollCoreReady();
  }

  function isEditableFocused() {
    var ae = document.activeElement;
    if (!ae) return false;
    var tag = ae.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || ae.isContentEditable;
  }

  function isAnyModalOpen() {
    return (elCardModal && !elCardModal.hidden) || (elNoteModal && !elNoteModal.hidden);
  }

  function forwardKeyEvent(type, ev) {
    if (isEditableFocused() || isAnyModalOpen()) return;
    var kCode = ev.code || ev.key;
    if (!FORWARD_KEYS[kCode]) return;
    var win = getIframeWin();
    if (!win) return;
    try {
      var cloned = new KeyboardEvent(type, {
        key: ev.key,
        code: ev.code,
        keyCode: ev.keyCode,
        which: ev.which,
        bubbles: true,
        cancelable: true
      });
      win.dispatchEvent(cloned);
      if (ev.cancelable) ev.preventDefault();
    } catch (_) {}
  }

  function bindEvents() {
    if (elMobileTopbar) {
      var mTabBtns = elMobileTopbar.querySelectorAll('.m-top-btn[data-tab]');
      for (var m = 0; m < mTabBtns.length; m++) {
        mTabBtns[m].addEventListener('click', function () {
          var targetTab = this.getAttribute('data-tab') || 'center';
          var curTab = elShell ? elShell.getAttribute('data-mobile-tab') : 'center';
          switchMobileTab(curTab === targetTab ? 'center' : targetTab);
        });
      }
    }
    var backBtns = document.querySelectorAll('[data-back-center="1"]');
    for (var bIdx = 0; bIdx < backBtns.length; bIdx++) {
      backBtns[bIdx].addEventListener('click', function () {
        switchMobileTab('center');
      });
    }
    if (elMobileToolsBtn && elMobileToolsDrawer) {
      elMobileToolsBtn.addEventListener('click', function () {
        var nextHidden = !elMobileToolsDrawer.hidden;
        elMobileToolsDrawer.hidden = nextHidden;
        elMobileToolsBtn.classList.toggle('active', !nextHidden);
      });
    }
    if (elMobileSpeedGroup) {
      var msBtns = elMobileSpeedGroup.querySelectorAll('.tool-btn');
      for (var ms = 0; ms < msBtns.length; ms++) {
        msBtns[ms].addEventListener('click', function () {
          setSpeed(Number(this.getAttribute('data-speed') || 1));
          closeMobileTools();
        });
      }
    }
    if (mBtnCheats) mBtnCheats.addEventListener('click', function () { toggleCheatsAll(); closeMobileTools(); });
    if (mBtnRecMode) mBtnRecMode.addEventListener('click', function () { toggleRecMode(); closeMobileTools(); });
    if (mBtnNote) mBtnNote.addEventListener('click', function () { closeMobileTools(); openNoteModal(false, null, ''); });
    if (mBtnReload) mBtnReload.addEventListener('click', function () {
      closeMobileTools();
      if (!currentGame) return;
      selectGame(currentGame);
      switchMobileTab('center');
      toast('已重新载入 ' + currentGame.title);
    });
    if (elMobileRec) elMobileRec.addEventListener('click', function () { closeMobileTools(); toggleRecording(); });

    window.addEventListener('keydown', function (ev) {
      if (ev.code === 'Escape' && isAnyModalOpen()) {
        if (elCardModal) elCardModal.hidden = true;
        if (elNoteModal) elNoteModal.hidden = true;
        return;
      }
      forwardKeyEvent('keydown', ev);
    });
    window.addEventListener('keyup', function (ev) {
      forwardKeyEvent('keyup', ev);
    });

    if (elSearch) {
      elSearch.addEventListener('input', function () {
        searchQuery = elSearch.value || '';
        renderGameList();
      });
    }
    if (elFilters) {
      var chips = elFilters.querySelectorAll('.filter-chip');
      for (var i = 0; i < chips.length; i++) {
        chips[i].addEventListener('click', function () {
          activePlatform = this.getAttribute('data-plat') || 'ALL';
          for (var j = 0; j < chips.length; j++) chips[j].classList.remove('active');
          this.classList.add('active');
          renderGameList();
        });
      }
    }
    if (elSpeedGroup) {
      var sBtns = elSpeedGroup.querySelectorAll('.tool-btn');
      for (var s = 0; s < sBtns.length; s++) {
        sBtns[s].addEventListener('click', function () {
          setSpeed(Number(this.getAttribute('data-speed') || 1));
        });
      }
    }
    if (btnCheatsAll) btnCheatsAll.addEventListener('click', toggleCheatsAll);
    if (btnRecMode) btnRecMode.addEventListener('click', toggleRecMode);
    if (btnOpenNote) btnOpenNote.addEventListener('click', function () { openNoteModal(false, null, ''); });
    if (btnReload) {
      btnReload.addEventListener('click', function () {
        if (!currentGame) return;
        selectGame(currentGame);
        toast('已重新载入 ' + currentGame.title);
      });
    }
    if (btnRecord) btnRecord.addEventListener('click', toggleRecording);
    if (btnSaveSnap) btnSaveSnap.addEventListener('click', saveCurrentSnapshot);

    if (btnCloseCardModal) {
      btnCloseCardModal.addEventListener('click', function () {
        if (elCardModal) elCardModal.hidden = true;
      });
    }
    if (elCardModal) {
      elCardModal.addEventListener('click', function (ev) {
        if (ev.target === elCardModal) elCardModal.hidden = true;
      });
    }
    if (btnShareCardPng) {
      btnShareCardPng.addEventListener('click', function () {
        if (!activeCardDownloadUrl) return;
        var blob = dataUrlToBlob(activeCardDownloadUrl);
        var file = new File([blob], activeCardDownloadName || 'save-card.png', { type: 'image/png' });
        navigator.share({ files: [file], title: '关卡存档卡' }).catch(function () {});
      });
    }
    if (btnDlCardPng) {
      btnDlCardPng.addEventListener('click', function () {
        if (!activeCardDownloadUrl) return;
        triggerDownloadUrl(activeCardDownloadUrl, activeCardDownloadName || 'save-card.png');
        toast('已下载存档卡 PNG 原图');
      });
    }

    if (btnCloseNoteModal) {
      btnCloseNoteModal.addEventListener('click', function () {
        if (elNoteModal) elNoteModal.hidden = true;
        if (elNoteVideoPreview) elNoteVideoPreview.pause();
      });
    }
    if (elNoteModal) {
      elNoteModal.addEventListener('click', function (ev) {
        if (ev.target === elNoteModal) {
          elNoteModal.hidden = true;
          if (elNoteVideoPreview) elNoteVideoPreview.pause();
        }
      });
    }
    if (btnShareVideo) {
      btnShareVideo.addEventListener('click', function () {
        if (!activeVideoBlob) return;
        var vFile = new File([activeVideoBlob], activeVideoName || 'handheld.mp4', { type: activeVideoBlob.type || 'video/mp4' });
        navigator.share({ files: [vFile], title: (currentGame && currentGame.title) || '掌机实况视频' }).catch(function () {});
      });
    }
    if (btnDownloadVideo) {
      btnDownloadVideo.addEventListener('click', function () {
        if (!activeVideoBlob) return;
        var dlUrl = URL.createObjectURL(activeVideoBlob);
        triggerDownloadUrl(dlUrl, activeVideoName || 'handheld.mp4');
        setTimeout(function () { URL.revokeObjectURL(dlUrl); }, 5000);
        toast('已开始下载视频文件');
      });
    }
    if (elNoteTitleInput) elNoteTitleInput.addEventListener('input', updateNoteCounters);
    if (elNoteContentInput) elNoteContentInput.addEventListener('input', updateNoteCounters);
    if (btnCopyTitle) {
      btnCopyTitle.addEventListener('click', function () {
        copyText(elNoteTitleInput ? elNoteTitleInput.value : '', '已复制笔记标题');
      });
    }
    if (btnCopyContent) {
      btnCopyContent.addEventListener('click', function () {
        copyText(elNoteContentInput ? elNoteContentInput.value : '', '已复制笔记正文');
      });
    }
    if (btnCopyAll) {
      btnCopyAll.addEventListener('click', function () {
        var t = elNoteTitleInput ? elNoteTitleInput.value : '';
        var c = elNoteContentInput ? elNoteContentInput.value : '';
        copyText((t ? t + '\n\n' : '') + c, '已复制标题与正文');
      });
    }

    if (elFileImport) {
      elFileImport.addEventListener('change', function () {
        if (!currentGame) { toast('请先在左侧选择目标游戏'); elFileImport.value = ''; return; }
        var file = elFileImport.files && elFileImport.files[0];
        elFileImport.value = '';
        if (!file) return;
        var label = file.name.replace(/\.[^.]+$/, '').slice(0, 32) || '导入关卡';

        if (/\.png$/i.test(file.name) || file.type === 'image/png') {
          decodePngSaveCard(file, function (err, decoded) {
            if (err || !decoded) {
              toast('存档卡解码失败：' + (err && err.message ? err.message : '无效图片'));
              return;
            }
            var iframeRom = getIframeRomId();
            if (decoded.romId && decoded.romId !== iframeRom && decoded.romId !== currentGame.id) {
              toast('注意：存档卡来源为 ' + decoded.romId + '，请确认与当前游戏匹配');
              return;
            }
            importAndSaveState(decoded.raw, label, 'PNG 存档卡导入');
          });
          return;
        }

        var reader = new FileReader();
        reader.onload = function () {
          var text = String(reader.result || '');
          if (!text) { toast('导入文件内容为空'); return; }
          importAndSaveState(text, label, '外部快照导入');
        };
        reader.readAsText(file);
      });
    }
  }

  function normalizeGames(rawList, isStaticMode, idbRows) {
    var idbCountMap = {};
    if (Array.isArray(idbRows)) {
      for (var r = 0; r < idbRows.length; r++) {
        var gid = idbRows[r].gameId;
        idbCountMap[gid] = (idbCountMap[gid] || 0) + 1;
      }
    }
    return (rawList || []).map(function (g) {
      var presets = g.presets || [];
      var iconUrl = g.hasIcon ? (REPO_PREFIX + 'tools/' + encodeURIComponent(g.id) + '/icon.png') : '';
      var previewQrUrl = '';
      if (g.qrFile) {
        previewQrUrl = REPO_PREFIX + 'tools/' + encodeURIComponent(g.id) + '/' + encodeURIComponent(g.qrFile);
      } else if (g.previewQrUrl && g.previewQrUrl.indexOf('/tools/') === 0) {
        previewQrUrl = REPO_PREFIX + g.previewQrUrl.slice(1);
      }
      return {
        id: g.id,
        title: g.title || g.id,
        platform: g.platform || 'OTHER',
        hasIcon: !!g.hasIcon,
        iconUrl: iconUrl,
        previewQrUrl: previewQrUrl,
        gameUrl: REPO_PREFIX + 'tools/' + encodeURIComponent(g.id) + '/index.html',
        submitMeta: g.submitMeta || {},
        presets: presets,
        snapshotCount: isStaticMode ? (presets.length + (idbCountMap[g.id] || 0)) : (g.snapshotCount || 0)
      };
    });
  }

  function tryLoadFromServer() {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 1800) : null;
    return fetch(REPO_PREFIX + 'api/games', ctrl ? { signal: ctrl.signal } : undefined)
      .then(function (r) {
        if (timer) clearTimeout(timer);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        var ct = r.headers.get('content-type') || '';
        if (ct.indexOf('application/json') === -1) throw new Error('not-json');
        return r.json();
      })
      .then(function (data) {
        if (!data || !data.ok || !Array.isArray(data.games)) throw new Error('bad-payload');
        runtimeMode = 'server';
        return normalizeGames(data.games, false, null);
      });
  }

  function loadFromStatic() {
    runtimeMode = 'static';
    return Promise.all([
      fetch(STUDIO_PREFIX + 'static-data/manifest.json').then(function (r) {
        if (!r.ok) throw new Error('manifest not found');
        return r.json();
      }),
      idbListAll()
    ]).then(function (pair) {
      var data = pair[0];
      var idbRows = pair[1];
      return normalizeGames((data && data.games) || [], true, idbRows);
    });
  }

  function finishBoot(loadedGames) {
    games = loadedGames;
    if (elStorageModeBadge) {
      elStorageModeBadge.textContent = runtimeMode === 'server'
        ? '本地服务 · snapshots/'
        : '线上静态 · 浏览器存储';
    }
    if (elGameCount) {
      elGameCount.textContent = runtimeMode === 'server'
        ? ('已挂接 ' + games.length + ' 款掌机（本地硬盘模式）')
        : ('已挂接 ' + games.length + ' 款掌机（纯静态线上模式）');
    }
    renderGameList();
    for (var i = 0; i < games.length; i++) {
      if (games[i].id === 'mario-nes') {
        selectGame(games[i]);
        return;
      }
    }
    if (games.length > 0) selectGame(games[0]);
  }

  function boot() {
    bindEvents();
    tryLoadFromServer()
      .catch(function () { return loadFromStatic(); })
      .then(finishBoot)
      .catch(function () {
        if (elGameCount) elGameCount.textContent = '加载失败：未检测到服务或静态清单 manifest.json';
      });
  }

  boot();
})(typeof window !== 'undefined' ? window : globalThis);
