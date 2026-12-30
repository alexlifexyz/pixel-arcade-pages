// 仙剑奇侠传 GBA 9 卷通用 FLASH1M 跨卷续档与本地持久化模块
// 支持：1) 游戏内 Flash 自动持久化  2) 预置开卷初始档注入  3) 跨工具 extraData 直传  4) 免输入框继承码导入导出
(function (root) {
  'use strict';

  var MAGIC = 'PGBASAV1';
  var PREFIX = 'PALF1:';
  var FLASH_SIZE = 131072; // 128 KB FLASH1M

  function bytesToBinStr(u8) {
    var out = [];
    for (var i = 0; i < u8.length; i += 4096) {
      var chunk = u8.subarray(i, Math.min(i + 4096, u8.length));
      out.push(String.fromCharCode.apply(null, chunk));
    }
    return out.join('');
  }

  function binStrToBytes(str) {
    var len = str.length;
    var u8 = new Uint8Array(len);
    for (var i = 0; i < len; i++) {
      u8[i] = str.charCodeAt(i) & 0xFF;
    }
    return u8;
  }

  function hasMagic(u8) {
    if (!u8 || u8.length < 16) return false;
    var m0 = MAGIC.charCodeAt(0);
    for (var i = 0; i <= u8.length - 8; i++) {
      if (u8[i] === m0) {
        var ok = true;
        for (var j = 1; j < 8; j++) {
          if (u8[i + j] !== MAGIC.charCodeAt(j)) { ok = false; break; }
        }
        if (ok) return true;
      }
    }
    return false;
  }

  // 将 128 KB Flash 中实际有效字节裁剪并用 LZString 压缩为短码（单槽约 1.2~2.2 KB）
  function packFlash(bufferLike) {
    if (!bufferLike) return null;
    var u8 = bufferLike instanceof Uint8Array ? bufferLike : new Uint8Array(bufferLike);
    var end = u8.length;
    while (end > 0 && (u8[end - 1] === 0x00 || u8[end - 1] === 0xFF)) {
      end--;
    }
    if (end < 20) return null;
    var trimmed = u8.subarray(0, end);
    if (!hasMagic(trimmed)) return null;
    var bin = bytesToBinStr(trimmed);
    var lz = root.LZString;
    if (lz && typeof lz.compressToEncodedURIComponent === 'function') {
      return PREFIX + lz.compressToEncodedURIComponent(bin);
    }
    return PREFIX + 'B64:' + btoa(bin);
  }

  // 将短码解包还原为 Uint8Array（并校验 PGBASAV1 魔数）
  function unpackFlash(rawCode) {
    if (!rawCode || typeof rawCode !== 'string') return null;
    var code = rawCode.trim().replace(/\s+/g, '');
    if (code.indexOf(PREFIX) !== 0) return null;
    var body = code.slice(PREFIX.length);
    var bin = null;
    try {
      if (body.indexOf('B64:') === 0) {
        bin = atob(body.slice(4));
      } else if (root.LZString && typeof root.LZString.decompressFromEncodedURIComponent === 'function') {
        bin = root.LZString.decompressFromEncodedURIComponent(body);
      }
    } catch (_) {
      return null;
    }
    if (!bin || bin.length < 20 || bin.length > FLASH_SIZE) return null;
    var u8 = binStrToBytes(bin);
    if (!hasMagic(u8)) return null;
    return u8;
  }

  function applyFlashBytes(gba, u8) {
    if (!gba || !gba.mmu || !gba.mmu.save || !gba.mmu.save.buffer || !u8) return false;
    var dst = new Uint8Array(gba.mmu.save.buffer);
    dst.fill(0);
    dst.set(u8.subarray(0, Math.min(u8.length, dst.length)));
    gba.mmu.save.writePending = false;
    return true;
  }

  function storageKeyOf() {
    var cfg = root.GGEMU_CONFIG || {};
    var id = cfg.gameId || cfg.romId || 'xianjian-gba';
    return 'pal_flash_save_' + id;
  }

  function saveLocal(code) {
    if (!code) return;
    try { localStorage.setItem(storageKeyOf(), code); } catch (_) {}
  }

  function loadLocal() {
    try { return localStorage.getItem(storageKeyOf()) || null; } catch (_) { return null; }
  }

  function toast(msg) {
    if (typeof document === 'undefined') return;
    var el = document.getElementById('lab-toast') || document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._palTimer);
    el._palTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 2600);
  }

  function copyText(text) {
    return new Promise(function (resolve) {
      try {
        if (root.xhs && root.xhs.miniTool && typeof root.xhs.miniTool.setClipboardData === 'function') {
          root.xhs.miniTool.setClipboardData({
            data: text,
            success: function () { resolve(true); },
            fail: function () { resolve(false); }
          });
          return;
        }
      } catch (_) {}
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text).then(function () { resolve(true); }, function () { resolve(false); });
        return;
      }
      resolve(false);
    });
  }

  var api = {
    packFlash: packFlash,
    unpackFlash: unpackFlash,
    applyFlashBytes: applyFlashBytes,
    saveLocal: saveLocal,
    loadLocal: loadLocal,

    // 开机阶段按优先级恢复 Flash：1.跨工具直传 > 2.本机已存进度 > 3.预置开卷初始档
    initOnBoot: function (gba, onImportedAsync) {
      var appliedSource = 'none';
      var localCode = loadLocal();
      if (localCode) {
        var uLocal = unpackFlash(localCode);
        if (uLocal && applyFlashBytes(gba, uLocal)) {
          appliedSource = 'local';
        }
      }
      if (appliedSource === 'none' && typeof root.PAL_DEFAULT_FLASH_CODE === 'string' && root.PAL_DEFAULT_FLASH_CODE) {
        var uDef = unpackFlash(root.PAL_DEFAULT_FLASH_CODE);
        if (uDef && applyFlashBytes(gba, uDef)) {
          appliedSource = 'default';
        }
      }
      // 异步检测小红书跨工具来源 extraData.palFlash（若上一卷带档跳来则覆盖并回调重载）
      if (root.xhsBridge && typeof root.xhsBridge.getReferrerInfo === 'function') {
        try {
          Promise.resolve(root.xhsBridge.getReferrerInfo()).then(function (ref) {
            var code = ref && ref.extraData && typeof ref.extraData.palFlash === 'string' ? ref.extraData.palFlash : '';
            if (!code) return;
            var uRef = unpackFlash(code);
            if (!uRef) return;
            if (applyFlashBytes(gba, uRef)) {
              saveLocal(code);
              toast('已自动继承上一卷存档，请选舊的回憶读取');
              if (typeof onImportedAsync === 'function') onImportedAsync();
            }
          }).catch(function () {});
        } catch (_) {}
      }
      return appliedSource;
    },

    // 防抖持久化游戏内 Flash 写入
    _saveTimer: null,
    pollAutoSave: function (gba) {
      if (!gba || !gba.mmu || !gba.mmu.save || !gba.mmu.save.writePending) return;
      gba.mmu.save.writePending = false;
      clearTimeout(api._saveTimer);
      api._saveTimer = setTimeout(function () {
        var code = packFlash(gba.mmu.save.buffer);
        if (code) saveLocal(code);
      }, 600);
    },

    // 导出当前游戏内进度码到剪贴板
    exportCodeToClipboard: function (gba) {
      var code = (gba && gba.mmu && gba.mmu.save) ? packFlash(gba.mmu.save.buffer) : null;
      if (!code) {
        toast('请先在游戏内「系統-儲存進度」存一次档');
        return Promise.resolve({ ok: false, reason: 'empty' });
      }
      saveLocal(code);
      return copyText(code).then(function (ok) {
        if (ok) {
          toast('跨卷进度码已复制（' + code.length + ' 字符）');
        } else {
          toast('剪贴板受限，进度码已缓存到本地');
        }
        return { ok: ok, code: code };
      });
    },

    // 由用户主动粘贴上一卷进度码并重载（不读取系统剪贴板，规避 JS-DEV-002）
    importCodeFromClipboard: function (gba, onReload) {
      return new Promise(function (resolve) {
        var candidate = '';
        if (typeof root.prompt === 'function') {
          candidate = root.prompt('请粘贴上一卷复制的跨卷进度码（以 PALF1: 开头）：') || '';
        }
        var u8 = unpackFlash(candidate);
        if (!u8) {
          toast('未识别到有效跨卷进度码（需 PALF1: 开头）');
          resolve({ ok: false, reason: 'invalid' });
          return;
        }
        applyFlashBytes(gba, u8);
        saveLocal(candidate.trim());
        toast('跨卷进度导入成功，请选舊的回憶读取');
        if (typeof onReload === 'function') onReload();
        resolve({ ok: true, bytes: u8.length });
      });
    },

    // 一键带档跳转下一卷（当 config.nextVolAppId 配置后激活）
    jumpToNextVolume: function (gba) {
      var cfg = root.GGEMU_CONFIG || {};
      var nextAppId = cfg.nextVolAppId || '';
      if (!nextAppId) {
        toast('下一卷尚未开放，请先复制进度码保存');
        return Promise.resolve({ ok: false, reason: 'no_next_appid' });
      }
      var code = (gba && gba.mmu && gba.mmu.save) ? packFlash(gba.mmu.save.buffer) : null;
      if (!code) {
        toast('请先在游戏内「系統-儲存進度」保存当前进度');
        return Promise.resolve({ ok: false, reason: 'empty' });
      }
      saveLocal(code);
      if (root.xhsBridge && typeof root.xhsBridge.navigateToMiniTool === 'function') {
        return root.xhsBridge.navigateToMiniTool({
          appId: nextAppId,
          extraData: { palFlash: code }
        });
      }
      toast('请在小红书 App 内使用一键带档跳转');
      return Promise.resolve({ ok: false, reason: 'no_bridge' });
    },

    // 绑定设置弹窗与跨卷续档弹窗交互（零 <input> / <textarea>）
    bindModal: function (getCore) {
      if (typeof document === 'undefined') return;
      var sheet = document.getElementById('pal-transfer-sheet');
      var setSheet = document.getElementById('set-sheet');
      var btnNext = document.getElementById('btn-pal-next-vol');
      var cfg = root.GGEMU_CONFIG || {};
      if (btnNext) {
        btnNext.hidden = !(cfg.nextVolAppId && String(cfg.nextVolAppId).trim());
      }
      document.addEventListener('click', function (e) {
        var t = e.target && e.target.closest ? e.target.closest('[data-tool]') : null;
        if (!t) return;
        var tool = t.getAttribute('data-tool');
        if (tool === 'pal-transfer') {
          if (setSheet) setSheet.hidden = true;
          if (sheet) sheet.hidden = false;
        } else if (tool === 'close-pal-transfer') {
          if (sheet) sheet.hidden = true;
        } else if (tool === 'pal-export') {
          var c1 = getCore && getCore();
          if (c1 && typeof c1.exportFlashCode === 'function') c1.exportFlashCode();
        } else if (tool === 'pal-import') {
          var c2 = getCore && getCore();
          if (c2 && typeof c2.importFlashCode === 'function') {
            c2.importFlashCode().then(function (r) {
              if (r && r.ok && sheet) sheet.hidden = true;
            });
          }
        } else if (tool === 'pal-next-vol') {
          var c3 = getCore && getCore();
          if (c3 && typeof c3.jumpToNextVolume === 'function') c3.jumpToNextVolume();
        }
      });
      if (sheet) {
        sheet.addEventListener('click', function (e) {
          if (e.target === sheet) sheet.hidden = true;
        });
      }
    }
  };

  root.PAL_FLASH_TRANSFER = api;
})(typeof window !== 'undefined' ? window : globalThis);
