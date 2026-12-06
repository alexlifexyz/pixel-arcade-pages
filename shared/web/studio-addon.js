// shared/web/studio-addon.js
// 为 play.html 原生增强：关卡快照秒切 / 实时跳关 / 一键护体 / GGSV 手机存档卡 / 录后视频回放与小红书文案复制
(function (root) {
  'use strict';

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

  var studioMetaMap = null;
  var presetManifestMap = null;
  var cheatsAllOn = false;
  var lastStageLabel = '';

  var activeVideoBlob = null;
  var activeVideoUrl = '';
  var activeVideoName = '';
  var activeCardUrl = '';
  var activeCardName = '';

  function wp() { return root.WEB_PLAYER || null; }
  function getCore() { var p = wp(); return p && p.getCore ? p.getCore() : null; }
  function getGame() { var p = wp(); return p && p.getGame ? p.getGame() : null; }
  function getFrameWin() {
    var p = wp();
    try { return p && p.frame && p.frame.contentWindow ? p.frame.contentWindow : null; } catch (_) { return null; }
  }
  function toast(msg, kind) {
    var p = wp();
    if (p && typeof p.toast === 'function') p.toast(msg, kind);
  }
  function ensureAudio() {
    var p = wp();
    if (p && typeof p.ensureAudioActive === 'function') p.ensureAudioActive();
  }
  function closeSaveModal() {
    var p = wp();
    if (p && p.saveManager && typeof p.saveManager.close === 'function') p.saveManager.close();
  }

  /* ---------------- IndexedDB 关卡快照存储 ---------------- */
  function openIdb() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('浏览器不支持 IndexedDB'));
        return;
      }
      var req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          var st = db.createObjectStore(IDB_STORE, { keyPath: 'id' });
          st.createIndex('gameId', 'gameId', { unique: false });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB 打开失败')); };
    });
    return idbPromise;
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

  /* ---------------- 静态清单加载 ---------------- */
  function loadStudioMeta() {
    if (studioMetaMap) return Promise.resolve(studioMetaMap);
    return fetch('shared/web/studio-meta.json')
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (d) { studioMetaMap = d || {}; return studioMetaMap; })
      .catch(function () { studioMetaMap = {}; return studioMetaMap; });
  }

  function loadPresetsMap() {
    if (presetManifestMap) return Promise.resolve(presetManifestMap);
    return fetch('handheld-studio/static-data/manifest.json')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        var map = {};
        if (d && Array.isArray(d.games)) {
          for (var i = 0; i < d.games.length; i++) {
            var g = d.games[i];
            if (g && g.id && Array.isArray(g.presets) && g.presets.length) {
              map[g.id] = g.presets;
            }
          }
        }
        presetManifestMap = map;
        return map;
      })
      .catch(function () { presetManifestMap = {}; return {}; });
  }

  /* ---------------- 缩略图与 GGSV 存档卡编解码 ---------------- */
  function captureThumbDataUrl() {
    try {
      var core = getCore();
      var src = core && typeof core.source === 'function' ? core.source() : null;
      if (!src || !src.width || !src.height) return '';
      var tw = 200, th = 150;
      var tmp = document.createElement('canvas');
      tmp.width = tw; tmp.height = th;
      var g = tmp.getContext('2d');
      g.fillStyle = '#080b12';
      g.fillRect(0, 0, tw, th);
      var scale = Math.min(tw / src.width, th / src.height);
      var dw = Math.round(src.width * scale);
      var dh = Math.round(src.height * scale);
      g.imageSmoothingEnabled = false;
      g.drawImage(src, Math.round((tw - dw) / 2), Math.round((th - dh) / 2), dw, dh);
      return tmp.toDataURL('image/png');
    } catch (_) {
      return '';
    }
  }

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

  function getIframeRomId() {
    var win = getFrameWin();
    var c = win && win.GGEMU_CONFIG;
    return (c && (c.romId || c.title || c.gameId)) || 'handheld-preview';
  }

  function buildSaveCardDataUrl(rawState, snapLabel) {
    var win = getFrameWin();
    var gm = getGame();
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
    g.fillText((snapLabel || '关卡快照') + ' · ' + new Date().toLocaleString('zh-CN', { hour12: false }), 24, 72);

    g.fillStyle = '#26272b';
    g.font = '700 20px PingFang SC, sans-serif';
    var gameTitle = (gm && gm.title) || romKey;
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
          var win = getFrameWin();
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

  function triggerDownload(url, filename) {
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  /* ---------------- 一键护体 ---------------- */
  function toggleCheatsAll() {
    var core = getCore();
    if (!core || typeof core.getCheats !== 'function' || typeof core.setCheat !== 'function') {
      toast('当前游戏未配置通关攻略选项');
      return;
    }
    var list = core.getCheats() || [];
    var toggles = list.filter(function (it) { return it && (!it.type || it.type === 'toggle'); });
    if (!toggles.length) {
      toast('当前游戏暂无可开关的护体选项');
      return;
    }
    cheatsAllOn = !cheatsAllOn;
    for (var i = 0; i < toggles.length; i++) {
      try { core.setCheat(toggles[i].id, cheatsAllOn); } catch (_) {}
    }
    var b1 = document.getElementById('tool-cheat');
    var b2 = document.getElementById('stage-btn-cheat');
    if (b1) b1.classList.toggle('active', cheatsAllOn);
    if (b2) {
      b2.classList.toggle('active', cheatsAllOn);
      b2.textContent = cheatsAllOn ? '护体已开' : '一键护体';
    }
    toast(cheatsAllOn ? ('已开启 ' + toggles.length + ' 项护体攻略，冲关更轻松') : '已恢复原版难度', 'success');
  }

  /* ---------------- 存档卡弹窗 ---------------- */
  function openCardModal(rawState, label) {
    var gm = getGame();
    var gid = gm ? gm.id : 'game';
    var url = buildSaveCardDataUrl(rawState, label);
    activeCardUrl = url;
    activeCardName = gid + '_' + Date.now() + '_card.png';

    var modal = document.getElementById('card-modal');
    var img = document.getElementById('card-preview-img');
    var titleEl = document.getElementById('card-modal-title');
    var shareBtn = document.getElementById('btn-share-card-png');
    if (titleEl) titleEl.textContent = (gm ? gm.title : gid) + ' · 手机存档卡';
    if (img) img.src = url;
    if (shareBtn) {
      var blob = dataUrlToBlob(url);
      var f = new File([blob], activeCardName, { type: 'image/png' });
      shareBtn.hidden = !canSystemShareFile(f);
    }
    if (modal) modal.classList.add('show');
  }

  /* ---------------- 关卡快照列表与操作 ---------------- */
  function fetchStageState(gid, sp) {
    if (sp.source === 'idb') {
      return idbGet(sp.id).then(function (rec) { return rec && rec.stateData ? rec.stateData : ''; });
    }
    return fetch('handheld-studio/snapshots/' + encodeURIComponent(gid) + '/' + encodeURIComponent(sp.id) + '.state')
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); });
  }

  function renderWarpButtons() {
    var box = document.getElementById('stage-warp-box');
    var grid = document.getElementById('stage-warp-grid');
    var titleEl = document.getElementById('stage-warp-title');
    var gm = getGame();
    var core = getCore();
    var cfg = gm && root.STUDIO_WARPS && root.STUDIO_WARPS[gm.id];
    var cheatsList = (core && typeof core.getCheats === 'function') ? (core.getCheats() || []) : [];
    var actionItems = cheatsList.filter(function (it) { return it && it.type === 'action'; });
    var toggleItems = cheatsList.filter(function (it) { return it && (!it.type || it.type === 'toggle'); });

    if (!box || !grid) return;
    if (!cfg && !actionItems.length && !toggleItems.length) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    if (titleEl) {
      titleEl.textContent = cfg ? cfg.title : ((gm ? gm.title : '') + ' · 快捷跳关与辅助');
    }
    grid.innerHTML = '';

    if (cfg && Array.isArray(cfg.buttons)) {
      for (var i = 0; i < cfg.buttons.length; i++) {
        (function (b) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'stage-warp-btn';
          btn.textContent = b.label;
          btn.addEventListener('click', function () {
            var win = getFrameWin();
            if (!win) { toast('游戏未就绪', 'error'); return; }
            var res = b.run(win);
            if (res && res.ok) {
              lastStageLabel = b.label;
              closeSaveModal();
              toast(res.msg, 'success');
            } else {
              toast((res && res.msg) || '请先进入关卡后再跳关', 'error');
            }
          });
          grid.appendChild(btn);
        })(cfg.buttons[i]);
      }
    }

    actionItems.forEach(function (it) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'stage-warp-btn';
      btn.textContent = it.btnText || it.name;
      btn.title = it.desc || it.name || '';
      btn.addEventListener('click', function () {
        if (!core || typeof core.setCheat !== 'function') return;
        var res = false;
        try { res = core.setCheat(it.id, true); } catch (_) { res = false; }
        if (res && typeof res === 'object') {
          if (res.ok === false) {
            toast(res.msg || it.failText || '请先进入关卡后再操作', 'error');
            return;
          }
          if (res.close !== false) closeSaveModal();
          toast(res.msg || it.okText || ('已执行：' + (it.btnText || it.name)), 'success');
          return;
        }
        if (res === false) {
          toast(it.failText || '请先进入关卡后再操作', 'error');
          return;
        }
        closeSaveModal();
        toast(it.okText || ('已执行：' + (it.btnText || it.name)), 'success');
      });
      grid.appendChild(btn);
    });

    toggleItems.forEach(function (it) {
      var btn = document.createElement('button');
      btn.type = 'button';
      var isOn = !!it.active;
      btn.className = 'save-action-btn' + (isOn ? ' active' : '');
      btn.style.height = '28px';
      btn.style.borderColor = isOn ? 'rgba(16, 185, 129, 0.65)' : '';
      btn.style.color = isOn ? '#34d399' : '';
      btn.textContent = (isOn ? '已开: ' : '') + it.name;
      btn.title = it.desc || '';
      btn.addEventListener('click', function () {
        if (!core || typeof core.setCheat !== 'function') return;
        isOn = !isOn;
        try { core.setCheat(it.id, isOn); } catch (_) {}
        it.active = isOn;
        btn.textContent = (isOn ? '已开: ' : '') + it.name;
        btn.style.borderColor = isOn ? 'rgba(16, 185, 129, 0.65)' : '';
        btn.style.color = isOn ? '#34d399' : '';
        toast((isOn ? '已开启：' : '已关闭：') + it.name, isOn ? 'success' : undefined);
      });
      grid.appendChild(btn);
    });
  }

  function renderStageList() {
    var container = document.getElementById('stage-snap-list');
    var gm = getGame();
    if (!container || !gm) return;
    renderWarpButtons();

    Promise.all([loadPresetsMap(), idbListGame(gm.id)]).then(function (pair) {
      var presets = (pair[0][gm.id] || []).map(function (p) {
        return {
          id: p.id,
          label: p.label,
          note: p.note,
          sizeKB: p.sizeKB,
          thumbUrl: p.hasThumb ? ('handheld-studio/snapshots/' + encodeURIComponent(gm.id) + '/' + encodeURIComponent(p.id) + '.png') : '',
          createdAt: p.createdAt,
          source: 'preset'
        };
      });
      var locals = pair[1].map(function (r) {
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
      var list = locals.concat(presets);
      container.innerHTML = '';
      if (!list.length) {
        var empty = document.createElement('div');
        empty.className = 'stage-empty-tip';
        empty.textContent = '暂无关卡节点。开启护体或 8× 加速打到第 2/3 关后点上方「存为关卡节点」，支持无限保存、秒切和生成手机相册存档卡。';
        container.appendChild(empty);
        return;
      }

      list.forEach(function (sp) {
        var card = document.createElement('div');
        card.className = 'stage-snap-card';

        if (sp.thumbUrl) {
          var img = document.createElement('img');
          img.className = 'stage-snap-thumb';
          img.src = sp.thumbUrl;
          img.alt = '';
          card.appendChild(img);
        } else {
          var blank = document.createElement('div');
          blank.className = 'stage-snap-thumb';
          card.appendChild(blank);
        }

        var info = document.createElement('div');
        info.className = 'stage-snap-info';
        var titleRow = document.createElement('div');
        titleRow.className = 'stage-snap-title-row';
        var t = document.createElement('span');
        t.className = 'stage-snap-title';
        t.textContent = sp.label || '关卡快照';
        var tag = document.createElement('span');
        tag.className = 'stage-origin-tag ' + sp.source;
        tag.textContent = sp.source === 'preset' ? '官方' : '本机';
        titleRow.appendChild(t);
        titleRow.appendChild(tag);

        var meta = document.createElement('div');
        meta.className = 'stage-snap-meta';
        meta.textContent = (sp.note ? sp.note + ' · ' : '') + (sp.sizeKB || 0) + ' KB · ' + (sp.createdAt || '');
        info.appendChild(titleRow);
        info.appendChild(meta);

        var acts = document.createElement('div');
        acts.className = 'stage-snap-acts';

        var goBtn = document.createElement('button');
        goBtn.type = 'button';
        goBtn.className = 'slot-btn load';
        goBtn.textContent = '秒切';
        goBtn.addEventListener('click', function () {
          var core = getCore();
          if (!core || typeof core.importState !== 'function') { toast('游戏尚未就绪', 'error'); return; }
          fetchStageState(gm.id, sp).then(function (raw) {
            core.importState(raw);
            ensureAudio();
            lastStageLabel = sp.label || '';
            closeSaveModal();
            toast('已秒切至关卡：' + sp.label, 'success');
          }).catch(function () { toast('读取快照失败', 'error'); });
        });

        var cardBtn = document.createElement('button');
        cardBtn.type = 'button';
        cardBtn.className = 'slot-btn save';
        cardBtn.textContent = '存档卡';
        cardBtn.addEventListener('click', function () {
          fetchStageState(gm.id, sp).then(function (raw) {
            openCardModal(raw, sp.label);
          }).catch(function () { toast('生成存档卡失败', 'error'); });
        });

        acts.appendChild(goBtn);
        acts.appendChild(cardBtn);

        if (sp.source === 'idb') {
          var delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'slot-btn delete';
          delBtn.textContent = '删';
          delBtn.addEventListener('click', function () {
            idbDelete(sp.id).then(function () {
              toast('已删除关卡快照');
              renderStageList();
            });
          });
          acts.appendChild(delBtn);
        }

        card.appendChild(info);
        card.appendChild(acts);
        container.appendChild(card);
      });
    });
  }

  function saveCurrentStageSnapshot() {
    var core = getCore();
    var gm = getGame();
    if (!core || typeof core.exportState !== 'function' || !gm) {
      toast('当前游戏未准备好存档', 'error');
      return;
    }
    var inputEl = document.getElementById('stage-label-input');
    var label = (inputEl && inputEl.value.trim()) || ('关卡节点 ' + new Date().toTimeString().slice(0, 5));
    Promise.resolve(core.exportState()).then(function (rawState) {
      if (!rawState) throw new Error('内核返回空快照');
      var stateStr = typeof rawState === 'string' ? rawState : JSON.stringify(rawState);
      var nowTs = Date.now();
      var rec = {
        id: 'idb_' + nowTs + '_' + Math.random().toString(16).slice(2, 6),
        gameId: gm.id,
        label: label,
        note: '',
        stateData: stateStr,
        thumbDataUrl: captureThumbDataUrl(),
        sizeKB: Math.round((new Blob([stateStr]).size / 1024) * 10) / 10,
        createdAt: new Date(nowTs).toLocaleString('zh-CN', { hour12: false }),
        ts: nowTs,
        source: 'idb'
      };
      return idbPut(rec).then(function () { return rec; });
    }).then(function (rec) {
      lastStageLabel = rec.label;
      if (inputEl) inputEl.value = '';
      toast('已存为关卡节点：' + rec.label, 'success');
      renderStageList();
    }).catch(function (err) {
      toast('保存失败：' + (err && err.message ? err.message : String(err)), 'error');
    });
  }

  /* ---------------- 录后视频回放 + 小红书文案助手 ---------------- */
  function buildNoteDraft(gm) {
    var win = getFrameWin();
    var gCfg = (win && win.GGEMU_CONFIG) || {};
    var cCfg = (win && win.CONFIG) || {};
    var meta = (gm && studioMetaMap && studioMetaMap[gm.id]) || {};
    var gameName = gCfg.gameName || cCfg.gameName || meta.gameName || meta.appName || (gm && gm.title) || '经典掌机';

    var rawTitle = gCfg.shareTitle || cCfg.shareTitle || meta.shareTitle || '';
    if (!rawTitle) {
      var stagePart = lastStageLabel ? ('空降' + lastStageLabel + '，') : '';
      rawTitle = (stagePart + gameName + '还是当年的味').slice(0, 20);
    }

    var rawContent = gCfg.shareContent || cCfg.shareContent || meta.shareContent || '';
    if (!rawContent) {
      var stageTip = lastStageLabel ? ('这次直接切到【' + lastStageLabel + '】实录一段操作，') : '翻出这款经典实录一段操作，';
      rawContent =
        stageTip + '配乐和手感还是当年那味！\n\n' +
        (meta.slogan ? ('玩法亮点：' + meta.slogan + '，手机点开就能玩。\n\n') : '') +
        '你们当年玩《' + gameName + '》卡在哪一关？评论区聊聊！\n\n' +
        '#小红书小工具 #怀旧游戏 #经典游戏 #童年回忆 #复古掌机 #Alex游戏百宝箱';
    }
    return { title: rawTitle, content: rawContent, gameName: gameName };
  }

  function updateNoteCounters() {
    var tIn = document.getElementById('note-title-input');
    var tCnt = document.getElementById('note-title-count');
    var cIn = document.getElementById('note-content-input');
    var cCnt = document.getElementById('note-content-count');
    if (tIn && tCnt) {
      var len = tIn.value.length;
      tCnt.textContent = len + ' / 20';
      tCnt.classList.toggle('warn', len > 20);
    }
    if (cIn && cCnt) {
      cCnt.textContent = cIn.value.length + ' 字';
    }
  }

  function openNoteModal(fromRecord, blob, filename) {
    var gm = getGame();
    loadStudioMeta().then(function () {
      var draft = buildNoteDraft(gm);
      var modal = document.getElementById('note-modal');
      var subEl = document.getElementById('note-modal-sub');
      var vWrap = document.getElementById('video-preview-wrap');
      var vEl = document.getElementById('note-video-preview');
      var vPill = document.getElementById('video-meta-pill');
      var shareBtn = document.getElementById('btn-share-video');
      var tIn = document.getElementById('note-title-input');
      var cIn = document.getElementById('note-content-input');

      if (tIn) tIn.value = draft.title;
      if (cIn) cIn.value = draft.content;
      updateNoteCounters();

      if (fromRecord && blob && vWrap && vEl) {
        if (activeVideoUrl) { try { URL.revokeObjectURL(activeVideoUrl); } catch (_) {} }
        activeVideoBlob = blob;
        activeVideoName = filename || 'handheld-59s.mp4';
        activeVideoUrl = URL.createObjectURL(blob);
        vEl.src = activeVideoUrl;
        vWrap.hidden = false;
        if (vPill) vPill.textContent = (blob.size / 1024 / 1024).toFixed(2) + ' MB · ' + activeVideoName.split('.').pop().toUpperCase();
        if (shareBtn) {
          var vFile = new File([blob], activeCardName || activeVideoName, { type: blob.type || 'video/mp4' });
          shareBtn.hidden = !canSystemShareFile(vFile);
        }
        if (subEl) subEl.textContent = '先试看下方录好的画面与声音，满意后存相册并复制标题正文去小红书发布';
      } else {
        if (vWrap) vWrap.hidden = true;
        if (subEl) subEl.textContent = draft.gameName + ' · 已自动载入标题与正文';
      }
      var tEl = document.getElementById('web-toast');
      if (tEl) tEl.classList.remove('show');
      if (modal) modal.classList.add('show');
    });
  }

  function copyStr(str, okMsg) {
    if (!str) return;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(str).then(function () { toast(okMsg, 'success'); }).catch(function () { fallbackCopy(str, okMsg); });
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
    try { document.execCommand('copy'); toast(okMsg, 'success'); } catch (_) { toast('请手动全选复制', 'error'); }
    document.body.removeChild(ta);
  }

  /* ---------------- Tab 切换与事件绑定 ---------------- */
  function setSaveModalTab(tabName) {
    var btns = document.querySelectorAll('.save-tab-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', btns[i].getAttribute('data-save-tab') === tabName);
    }
    var pStage = document.getElementById('save-pane-stage');
    var pSlots = document.getElementById('save-pane-slots');
    if (pStage) pStage.hidden = tabName !== 'stage';
    if (pSlots) pSlots.hidden = tabName !== 'slots';
    if (tabName === 'stage') renderStageList();
  }

  function bindEvents() {
    loadStudioMeta();
    loadPresetsMap();

    var tabBtns = document.querySelectorAll('.save-tab-btn');
    for (var i = 0; i < tabBtns.length; i++) {
      tabBtns[i].addEventListener('click', function () {
        setSaveModalTab(this.getAttribute('data-save-tab') || 'stage');
      });
    }

    var btnStageSave = document.getElementById('btn-stage-save');
    if (btnStageSave) btnStageSave.addEventListener('click', saveCurrentStageSnapshot);

    var btnOpenStage = document.getElementById('tool-stage');
    if (btnOpenStage) {
      btnOpenStage.addEventListener('click', function () {
        var p = wp();
        if (p && p.saveManager) p.saveManager.open();
        setSaveModalTab('stage');
      });
    }

    var btnSaveMgr = document.getElementById('btn-save-manager');
    if (btnSaveMgr) {
      btnSaveMgr.addEventListener('click', function () {
        setSaveModalTab('stage');
      });
    }

    var btnToolSave = document.getElementById('tool-save');
    var btnToolLoad = document.getElementById('tool-load');
    if (btnToolSave) btnToolSave.addEventListener('click', function () { setSaveModalTab('slots'); });
    if (btnToolLoad) btnToolLoad.addEventListener('click', function () { setSaveModalTab('slots'); });

    var btnCheat1 = document.getElementById('tool-cheat');
    var btnCheat2 = document.getElementById('stage-btn-cheat');
    if (btnCheat1) btnCheat1.addEventListener('click', toggleCheatsAll);
    if (btnCheat2) btnCheat2.addEventListener('click', toggleCheatsAll);

    var btnStageRec = document.getElementById('stage-btn-record');
    if (btnStageRec) {
      btnStageRec.addEventListener('click', function () {
        closeSaveModal();
        var p = wp();
        if (p && typeof p.toggleRecord === 'function') p.toggleRecord();
      });
    }

    var btnStageNote = document.getElementById('stage-btn-note');
    if (btnStageNote) {
      btnStageNote.addEventListener('click', function () {
        closeSaveModal();
        openNoteModal(false, null, '');
      });
    }

    var btnStageFast = document.getElementById('stage-btn-fast');
    if (btnStageFast) {
      btnStageFast.addEventListener('click', function () {
        var f = document.getElementById('tool-fast');
        if (f) f.click();
        var p = wp();
        if (p && typeof p.getSpeed === 'function') {
          btnStageFast.textContent = p.getSpeed() + '× 倍速';
        }
      });
    }

    var btnGenCurCard = document.getElementById('btn-gen-cur-card');
    if (btnGenCurCard) {
      btnGenCurCard.addEventListener('click', function () {
        var core = getCore();
        if (!core || typeof core.exportState !== 'function') { toast('请先进入游戏画面', 'error'); return; }
        Promise.resolve(core.exportState()).then(function (raw) {
          if (!raw) throw new Error('空快照');
          openCardModal(typeof raw === 'string' ? raw : JSON.stringify(raw), lastStageLabel || '当前进度');
        }).catch(function () { toast('导出存档卡失败', 'error'); });
      });
    }

    // 存档卡弹窗事件
    var cardModal = document.getElementById('card-modal');
    var btnCloseCard = document.getElementById('btn-close-card-modal');
    var btnDlCard = document.getElementById('btn-dl-card-png');
    var btnShareCard = document.getElementById('btn-share-card-png');
    if (btnCloseCard && cardModal) btnCloseCard.addEventListener('click', function () { cardModal.classList.remove('show'); });
    if (cardModal) cardModal.addEventListener('click', function (e) { if (e.target === cardModal) cardModal.classList.remove('show'); });
    if (btnDlCard) btnDlCard.addEventListener('click', function () { if (activeCardUrl) { triggerDownload(activeCardUrl, activeCardName); toast('已下载存档卡 PNG', 'success'); } });
    if (btnShareCard) {
      btnShareCard.addEventListener('click', function () {
        if (!activeCardUrl) return;
        var f = new File([dataUrlToBlob(activeCardUrl)], activeCardName || 'save-card.png', { type: 'image/png' });
        navigator.share({ files: [f], title: '手机存档卡' }).catch(function () {});
      });
    }

    // PNG 存档卡直接导入兼容
    var inputImportPng = document.getElementById('input-import-png-card');
    if (inputImportPng) {
      inputImportPng.addEventListener('change', function () {
        var file = inputImportPng.files && inputImportPng.files[0];
        inputImportPng.value = '';
        if (!file) return;
        decodePngSaveCard(file, function (err, decoded) {
          if (err || !decoded) {
            toast('存档卡解码失败：' + (err && err.message ? err.message : '无效图片'), 'error');
            return;
          }
          var core = getCore();
          var gm = getGame();
          if (core && typeof core.importState === 'function') {
            core.importState(decoded.raw);
            ensureAudio();
          }
          if (gm) {
            var nowTs = Date.now();
            idbPut({
              id: 'idb_' + nowTs,
              gameId: gm.id,
              label: file.name.replace(/\.[^.]+$/, '').slice(0, 24) || '导入存档卡',
              note: 'PNG 存档卡',
              stateData: decoded.raw,
              thumbDataUrl: captureThumbDataUrl(),
              sizeKB: Math.round((new Blob([decoded.raw]).size / 1024) * 10) / 10,
              createdAt: new Date(nowTs).toLocaleString('zh-CN', { hour12: false }),
              ts: nowTs,
              source: 'idb'
            }).then(renderStageList);
          }
          closeSaveModal();
          toast('已导入存档卡并空降该进度！', 'success');
        });
      });
    }

    // 视频预览与文案弹窗事件
    var noteModal = document.getElementById('note-modal');
    var btnCloseNote = document.getElementById('btn-close-note-modal');
    var vEl = document.getElementById('note-video-preview');
    var btnShareVid = document.getElementById('btn-share-video');
    var btnDlVid = document.getElementById('btn-download-video');
    if (btnCloseNote && noteModal) btnCloseNote.addEventListener('click', function () { noteModal.classList.remove('show'); if (vEl) vEl.pause(); });
    if (noteModal) noteModal.addEventListener('click', function (e) { if (e.target === noteModal) { noteModal.classList.remove('show'); if (vEl) vEl.pause(); } });
    if (btnShareVid) {
      btnShareVid.addEventListener('click', function () {
        if (!activeVideoBlob) return;
        var vf = new File([activeVideoBlob], activeVideoName || 'handheld-59s.mp4', { type: activeVideoBlob.type || 'video/mp4' });
        navigator.share({ files: [vf], title: '掌机实况视频' }).catch(function () {});
      });
    }
    if (btnDlVid) {
      btnDlVid.addEventListener('click', function () {
        if (!activeVideoBlob) return;
        var u = URL.createObjectURL(activeVideoBlob);
        triggerDownload(u, activeVideoName || 'handheld-59s.mp4');
        setTimeout(function () { URL.revokeObjectURL(u); }, 5000);
        toast('已开始保存视频文件', 'success');
      });
    }

    var tIn = document.getElementById('note-title-input');
    var cIn = document.getElementById('note-content-input');
    if (tIn) tIn.addEventListener('input', updateNoteCounters);
    if (cIn) cIn.addEventListener('input', updateNoteCounters);
    var bCpT = document.getElementById('btn-copy-title');
    var bCpC = document.getElementById('btn-copy-content');
    var bCpA = document.getElementById('btn-copy-all');
    if (bCpT) bCpT.addEventListener('click', function () { copyStr(tIn ? tIn.value : '', '已复制笔记标题'); });
    if (bCpC) bCpC.addEventListener('click', function () { copyStr(cIn ? cIn.value : '', '已复制笔记正文'); });
    if (bCpA) bCpA.addEventListener('click', function () {
      var t = tIn ? tIn.value : '';
      var c = cIn ? cIn.value : '';
      copyStr((t ? t + '\n\n' : '') + c, '已复制标题与正文');
    });
  }

  root.WEB_PLAYER_STUDIO = {
    onRecorded: function (blob, filename) {
      openNoteModal(true, blob, filename);
    },
    onStageLabel: function (lbl) {
      lastStageLabel = lbl || '';
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindEvents);
  } else {
    bindEvents();
  }
})(typeof window !== 'undefined' ? window : globalThis);
