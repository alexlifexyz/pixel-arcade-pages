(function (root) {
  'use strict';

  function activateCoreAudio(core) {
    if (core && typeof core.activateAudio === 'function') {
      try { core.activateAudio(); } catch (_) {}
    }
  }

  function warpMarioNes(win, worldIdx, stageIdx, areaDesc) {
    var dbg = win && win.__marioDebug;
    var nes = dbg && typeof dbg.nes === 'function' ? dbg.nes() : null;
    var mem = nes && nes.cpu && nes.cpu.mem;
    if (!mem) {
      return { ok: false, msg: '未检测到马里奥 NES 内存实例，请先进入游戏画面' };
    }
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
    activateCoreAudio(win.GGEMU_CORE);
    return { ok: true, msg: '已实时跳转至马里奥 ' + areaDesc };
  }

  root.STUDIO_WARPS = {
    'mario-nes': {
      title: '超级马里奥 · 实时内存跳关',
      buttons: [
        { label: '1-2 地下关', run: function (win) { return warpMarioNes(win, 0, 1, '1-2 地下关'); } },
        { label: '2-1 弹簧平原', run: function (win) { return warpMarioNes(win, 1, 0, '2-1 弹簧平原'); } },
        { label: '4-1 刺猬高能', run: function (win) { return warpMarioNes(win, 3, 0, '4-1 刺猬高能'); } },
        { label: '8-1 终极冲刺', run: function (win) { return warpMarioNes(win, 7, 0, '8-1 终极冲刺'); } },
        { label: '8-4 库巴城堡', run: function (win) { return warpMarioNes(win, 7, 3, '8-4 库巴城堡'); } }
      ]
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
