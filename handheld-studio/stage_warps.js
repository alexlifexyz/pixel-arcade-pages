(function (root) {
  'use strict';

  function activateCoreAudio(core) {
    if (core && typeof core.activateAudio === 'function') {
      try { core.activateAudio(); } catch (_) {}
    }
  }

  function getNesMemFromRoot(obj) {
    if (!obj) return null;
    if (obj.cpu && Array.isArray(obj.cpu.mem)) return obj.cpu.mem;
    if (obj.state && obj.state.cpu && Array.isArray(obj.state.cpu.mem)) return obj.state.cpu.mem;
    if (obj.nes && obj.nes.cpu && Array.isArray(obj.nes.cpu.mem)) return obj.nes.cpu.mem;
    return null;
  }

  function unpackState(win, raw) {
    if (!raw) return null;
    if (typeof raw === 'object') return { mode: 'obj', data: raw };
    var str = String(raw);
    var lz = win && win.LZString;
    if (str.indexOf('LZ:') === 0 && lz && typeof lz.decompressFromUTF16 === 'function') {
      try {
        return { mode: 'lz_prefix_u16', data: JSON.parse(lz.decompressFromUTF16(str.slice(3))) };
      } catch (_) {}
    }
    try {
      return { mode: 'json', data: JSON.parse(str) };
    } catch (_) {}
    if (lz) {
      if (typeof lz.decompressFromBase64 === 'function') {
        try {
          var b = lz.decompressFromBase64(str);
          if (b && b.charAt(0) === '{') return { mode: 'lz_b64', data: JSON.parse(b) };
        } catch (_) {}
      }
      if (typeof lz.decompressFromUTF16 === 'function') {
        try {
          var u = lz.decompressFromUTF16(str);
          if (u && u.charAt(0) === '{') return { mode: 'lz_u16', data: JSON.parse(u) };
        } catch (_) {}
      }
    }
    return null;
  }

  function repackState(win, packed) {
    if (packed.mode === 'obj') return packed.data;
    var j = JSON.stringify(packed.data);
    var lz = win && win.LZString;
    if (packed.mode === 'json') return j;
    if (packed.mode === 'lz_b64' && lz) return lz.compressToBase64(j);
    if (packed.mode === 'lz_u16' && lz) return lz.compressToUTF16(j);
    if (packed.mode === 'lz_prefix_u16' && lz) return 'LZ:' + lz.compressToUTF16(j);
    return j;
  }

  function getLiveNesMem(win) {
    if (!win) return null;
    var dbg = win.__marioDebug || win.__kungfuDebug || win.__contraDebug;
    var nes = dbg && typeof dbg.nes === 'function' ? dbg.nes() : null;
    return (nes && nes.cpu && nes.cpu.mem) ? nes.cpu.mem : null;
  }

  function patchNesRam(win, fn) {
    var liveMem = getLiveNesMem(win);
    if (liveMem) {
      var directRes = fn(liveMem);
      if (directRes && directRes.ok === false) return directRes;
      activateCoreAudio(win.GGEMU_CORE);
      return directRes || { ok: true };
    }
    var core = win && win.GGEMU_CORE;
    if (!core || typeof core.exportState !== 'function' || typeof core.importState !== 'function') {
      return { ok: false, msg: '游戏尚未就绪，请稍候重试' };
    }
    var packed = unpackState(win, core.exportState());
    var mem = packed ? getNesMemFromRoot(packed.data) : null;
    if (!mem) {
      return { ok: false, msg: '无法读取模拟内存，请先进入游戏画面' };
    }
    var res = fn(mem);
    if (res && res.ok === false) return res;
    core.importState(repackState(win, packed));
    activateCoreAudio(core);
    return res || { ok: true };
  }

  function warpSmb1(win, worldIdx, stageIdx, areaDesc) {
    var res = patchNesRam(win, function (mem) {
      if (mem[0x0770] !== 1) {
        return { ok: false, msg: '请先按 开始(Enter) 进入第 1 关后，再点击实时跳关' };
      }
      mem[0x075F] = worldIdx;
      mem[0x075C] = stageIdx;
      mem[0x0760] = stageIdx;
      mem[0x075A] = Math.max(mem[0x075A], 5);
      mem[0x0756] = 2;
      mem[0x0770] = 1;
      mem[0x0772] = 0;
      return { ok: true, msg: '已实时跳转至 ' + areaDesc };
    });
    return res;
  }

  function makeSmb1Entry(title) {
    return {
      title: title,
      buttons: [
        { label: '1-2 地下关', run: function (win) { return warpSmb1(win, 0, 1, '1-2 地下关'); } },
        { label: '2-1 第二大关', run: function (win) { return warpSmb1(win, 1, 0, '2-1 第二大关'); } },
        { label: '4-1 高能关卡', run: function (win) { return warpSmb1(win, 3, 0, '4-1 高能关卡'); } },
        { label: '8-1 终极冲刺', run: function (win) { return warpSmb1(win, 7, 0, '8-1 终极冲刺'); } },
        { label: '8-4 最终城堡', run: function (win) { return warpSmb1(win, 7, 3, '8-4 最终城堡'); } }
      ]
    };
  }

  root.STUDIO_WARPS = {
    'mario-nes': {
      title: '超级马里奥 · 实时内存跳关',
      buttons: [
        { label: '1-2 地下关', run: function (win) { return warpSmb1(win, 0, 1, '1-2 地下关'); } },
        { label: '2-1 弹簧平原', run: function (win) { return warpSmb1(win, 1, 0, '2-1 弹簧平原'); } },
        { label: '4-1 刺猬高能', run: function (win) { return warpSmb1(win, 3, 0, '4-1 刺猬高能'); } },
        { label: '8-1 终极冲刺', run: function (win) { return warpSmb1(win, 7, 0, '8-1 终极冲刺'); } },
        { label: '8-4 库巴城堡', run: function (win) { return warpSmb1(win, 7, 3, '8-4 库巴城堡'); } }
      ]
    },
    'mario-in-zebes-nes': makeSmb1Entry('银河马里奥 · 实时内存跳关'),
    'touhou-mario-nes': makeSmb1Entry('东方马里奥 · 实时内存跳关'),
    'mario2-nes': makeSmb1Entry('超级马里奥 2 · 实时内存跳关'),
    'mario-crossover-nes': makeSmb1Entry('马里奥跨界乱斗 · 实时内存跳关'),
    'smb-airman-nes': {
      title: '超级马里奥空气人 · 实时内存跳关',
      buttons: [
        { label: '1-2 地下关', run: function (win) { return warpSmb1(win, 0, 1, '1-2 地下关'); } },
        { label: '2-1 木人森林', run: function (win) { return warpSmb1(win, 1, 0, '2-1 木人森林 (WOOD MAN)'); } },
        { label: '4-1 高能关卡', run: function (win) { return warpSmb1(win, 3, 0, '4-1 高能关卡'); } },
        { label: '8-1 终极冲刺', run: function (win) { return warpSmb1(win, 7, 0, '8-1 终极冲刺'); } }
      ]
    },
    'tank-nes': {
      title: '坦克大战 90 · 选关界面实时跳关（亦可直接用下方官方秒切）',
      buttons: [5, 10, 20, 35].map(function (st) {
        return {
          label: '第 ' + st + ' 关',
          run: function (win) {
            return patchNesRam(win, function (mem) {
              mem[0x0a] = st;
              mem[0x0301] = st;
              return { ok: true, msg: '已将关数设至第 ' + st + ' 关（在 STAGE 选关屏按 Start 进关，或点下方官方「秒切」直达战局）' };
            });
          }
        };
      })
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
