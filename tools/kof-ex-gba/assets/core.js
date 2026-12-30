// 32 位掌机巅峰 ARPG 神作《拳皇EX：新血 中文版》(Shining Soul II Chinese) 掌机驱动
// 遵循 AGENTS.md 规范：超任钻石四键掌机 + 双肩键 + 十字键 + 环形缓冲区音频 + 59s 录屏分流 + 通关攻略笔记
(function() {
  'use strict';

  var gba = null;
  var canvas = null;
  var isMute = false;
  var speedMultiplier = 1;
  var animFrameId = null;
  var recAudioDest = null;
  var hostCallbacks = null;
  var guideNotesActive = false;

  // 1. 初始化掌机按键配置与布局 (遵循超任经典灰紫主题 + 钻石四键形态规范：layout: "diamond", stick: false)
  var padConfig = {
    name: '拳皇EX：新血',
    layout: 'diamond',
    stick: false,
    extra: { id: 'sp', label: '必杀' },
    layoutConfig: {
      screenInset: 22,
      bezelInset: 10,
      bezelAbove: 72,
      band: 48,
      topPad: 14
    },
    // 人机工效设计：
    // 钻石四键：
    // btn-b (黄色): 正下方施法 / 快捷补给 (映射至 GBA 原生 B 键)
    // btn-a (红色): 正右方主武器蓄力攻击 (映射至 GBA 原生 A 键)
    // btn-x (绿色): 正上方副武器 / 快捷使用 (映射至 GBA 原生 B 键)
    // btn-y (蓝色): 正左方状态查看 / 背包装备 (映射至 GBA 原生 SELECT 键)
    actions: [
      {
            "id": "btn-b",
            "key": "B",
            "label": "B",
            "color": "yellow"
      },
      {
            "id": "btn-a",
            "key": "A",
            "label": "A",
            "color": "red"
      },
      {
            "id": "btn-x",
            "key": "X",
            "label": "X",
            "color": "green"
      },
      {
            "id": "btn-y",
            "key": "Y",
            "label": "Y",
            "color": "blue"
      }
],
    shoulders: [
      { id: 'btn-l', label: 'L' },
      { id: 'btn-r', label: 'R' }
    ],
    capsules: [
      { id: 'btn-select', label: '选择' },
      { id: 'btn-start', label: '开始' }
    ]
  };

  // 2. 键位映射表 (映射至 GBA 硬件键位索引)
  function mapButtonToGbaKey(rawBtnId) {
    if (!gba || !gba.keypad) return -1;
    var norm = String(rawBtnId || "").toLowerCase().replace(/^btn-/, "");
    switch (norm) {
      case 'up': return gba.keypad.UP;
      case 'down': return gba.keypad.DOWN;
      case 'left': return gba.keypad.LEFT;
      case 'right': return gba.keypad.RIGHT;
      case 'a': return gba.keypad.A;       // 主武器蓄力攻击 / 确认
      case 'b': return gba.keypad.B;       // 施法 / 快捷补给 / 取消
      case 'x': return gba.keypad.L;       // 副武器 / 快捷补给
      case 'y': return gba.keypad.R;  // 状态查看 / 背包装备
      case 'l': return gba.keypad.L;       // 切换道具栏
      case 'r': return gba.keypad.R;       // 切换技能栏
      case 'select': return gba.keypad.SELECT;
      case 'start': return gba.keypad.START;
      case 'gba-a': return gba.keypad.A;
      case 'gba-b': return gba.keypad.B;
      case 'gba-l': return gba.keypad.L;
      case 'gba-r': return gba.keypad.R;
      default: return -1;
    }
  }

  // 扩展键：右侧“必杀”宏键（左右朝向自适应：面朝右 ↓↘→+拳，面朝左 ↓↙←+拳）
  var EXTRA_BTN = { id: 'sp', label: '必杀' };
  var SUPER_SEQ = [
    { down: 1 }, { down: 1 }, { down: 1 },
    { down: 1, fwd: 1 }, { down: 1, fwd: 1 }, { down: 1, fwd: 1 },
    { fwd: 1 }, { fwd: 1 },
    { fwd: 1, a: 1 }, { fwd: 1, a: 1 }, { fwd: 1, a: 1 },
    { a: 1 }, { a: 1 }, { a: 1 }
  ];
  var superActive = false;
  var superFrame = 0;
  var lastFacing = 1;
  var superDir = 1;
  var superCur = { down: false, left: false, right: false, a: false };
  var gbaReal = { down: false, left: false, right: false, a: false };
  var gbaApplied = { down: false, left: false, right: false, a: false };
  function superBit(k) {
    if (!gba || !gba.keypad) return -1;
    if (k === 'down') return gba.keypad.DOWN;
    if (k === 'left') return gba.keypad.LEFT;
    if (k === 'right') return gba.keypad.RIGHT;
    return gba.keypad.A;
  }
  function superApplyKey(k) {
    if (!gba || !gba.keypad) return;
    var want = !!gbaReal[k] || (superActive && !!superCur[k]);
    if (gbaApplied[k] === want) return;
    gbaApplied[k] = want;
    var bit = superBit(k);
    if (bit < 0) return;
    if (want) gba.keypad.currentDown &= ~(1 << bit);
    else gba.keypad.currentDown |= (1 << bit);
  }
  function superApplyAll() {
    superApplyKey('down');
    superApplyKey('left');
    superApplyKey('right');
    superApplyKey('a');
  }
  function superLoadFrame() {
    var f = SUPER_SEQ[superFrame] || null;
    superCur.down = !!(f && f.down);
    superCur.left = !!(f && f.fwd && superDir === -1);
    superCur.right = !!(f && f.fwd && superDir === 1);
    superCur.a = !!(f && f.a);
  }
  function superStart() {
    superDir = gbaReal.left ? -1 : (gbaReal.right ? 1 : lastFacing);
    superActive = true;
    superFrame = 0;
    superLoadFrame();
    superApplyAll();
  }
  function superStep() {
    if (!superActive) return;
    superFrame++;
    if (superFrame >= SUPER_SEQ.length) {
      superActive = false;
      superCur.down = superCur.left = superCur.right = superCur.a = false;
    } else {
      superLoadFrame();
    }
    superApplyAll();
  }
  function superReset() {
    superActive = false;
    superFrame = 0;
    lastFacing = 1;
    superDir = 1;
    superCur.down = superCur.left = superCur.right = superCur.a = false;
    gbaReal.down = gbaReal.left = gbaReal.right = gbaReal.a = false;
    gbaApplied.down = gbaApplied.left = gbaApplied.right = gbaApplied.a = false;
  }

  // 3. 音频激活与录屏流分流
  var audioPrimes = 0;
  function activateAudio() {
    if (isMute) return;
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}

    if (typeof window !== "undefined" && window.xhs && window.xhs.miniTool) {
      try {
        if (typeof window.xhs.miniTool.enableAudio === "function") {
          (function(){ var c = (typeof gba !== "undefined" && gba && gba.audio && gba.audio.context) || (typeof audioCtx !== "undefined" && audioCtx) || (typeof audioContext !== "undefined" && audioContext); if (c && c.state === "running" && window.__ggEnableAudioTs) return; if (!c && window.__ggEnableAudioTs && Date.now() - window.__ggEnableAudioTs < 2500) return; window.__ggEnableAudioTs = Date.now(); window.xhs.miniTool.enableAudio(); })();
        }
      } catch (_) {}
    }

    if (gba && gba.audio && gba.audio.context) {
      var ctx = gba.audio.context;
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        ctx.resume().catch(function() {});
      }
      if (gba.audio && !gba.audio.enabled) {
        gba.audio.writeEnable(1);
      }
      if (audioPrimes < 3 && ctx.state === 'running') {
        try {
          var buf = ctx.createBuffer(1, 1, 22050);
          var src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(ctx.destination);
          src.start(0);
          audioPrimes++;
        } catch (_) {}
      }
      if (recAudioDest) {
        if (gba.audio.connectRecordingAudio) {
          try { gba.audio.connectRecordingAudio(recAudioDest); } catch (_) {}
        }
        if (gba.audio.jsAudio) {
          try { gba.audio.jsAudio.connect(recAudioDest); } catch (_) {}
        }
      }
    }
  }

  // 4. PC 实体物理键盘纯内存映射监听
  function handleKeyEvent(e, isPressed) {
    if (!gba) return;
    var action = null;
    if (e.code) {
      switch (e.code) {
        case 'KeyW': case 'ArrowUp': action = 'up'; break;
        case 'KeyS': case 'ArrowDown': action = 'down'; break;
        case 'KeyA': case 'ArrowLeft': action = 'left'; break;
        case 'KeyD': case 'ArrowRight': action = 'right'; break;
        case 'KeyK': case 'KeyX': action = 'a'; break;
        case 'KeyJ': case 'KeyZ': action = 'b'; break;
        case 'KeyU': action = 'x'; break;
        case 'KeyI': action = 'y'; break;
        case 'KeyQ': action = 'l'; break;
        case 'KeyE': action = 'r'; break;
        case 'Enter': action = 'start'; break;
        case 'ShiftLeft': case 'ShiftRight': case 'Space': action = 'select'; break;
        default: break;
      }
    } else if (e.key) {
      if (e.key === 'ArrowUp') action = 'up';
      else if (e.key === 'ArrowDown') action = 'down';
      else if (e.key === 'ArrowLeft') action = 'left';
      else if (e.key === 'ArrowRight') action = 'right';
      else if (e.key === 'x' || e.key === 'X' || e.key === 'k' || e.key === 'K') action = 'a';
      else if (e.key === 'z' || e.key === 'Z' || e.key === 'j' || e.key === 'J') action = 'b';
      else if (e.key === 'u' || e.key === 'U') action = 'x';
      else if (e.key === 'i' || e.key === 'I') action = 'y';
      else if (e.key === 'q' || e.key === 'Q') action = 'l';
      else if (e.key === 'e' || e.key === 'E') action = 'r';
      else if (e.key === 'Enter') action = 'start';
      else if (e.key === 'Shift') action = 'select';
    }

    if (action) {
      coreInstance.setButton(action, isPressed);
      if (e.cancelable) {
        e.preventDefault();
      }
    }
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('keydown', function(e) { handleKeyEvent(e, true); }, false);
    window.addEventListener('keyup', function(e) { handleKeyEvent(e, false); }, false);
  }

  // 5. 轻量消息提示
  function showToast(msg) {
    if (typeof document === 'undefined') return;
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(function() {
      el.classList.remove('show');
    }, 2000);
  }

  // 6. 攻略笔记交互逻辑
  function bindGuideModal() {}

  // 7. 核心驱动对外接口
  var coreInstance = {
    name: '拳皇EX：新血',
    pad: padConfig,

    video: function() {
      return { w: 240, h: 160 };
    },

    source: function() {
      return canvas;
    },

    ensureFocus: function() {
      if (typeof window !== 'undefined' && typeof window.focus === 'function') {
        try { window.focus(); } catch (_) {}
      }
    },

    boot: function(romData, host) {
      hostCallbacks = host || {};

      // 准备纯内存独立离屏画布（严禁抢占外壳的 #screen 显示画布）
      if (!canvas && typeof document !== 'undefined') {
        canvas = document.createElement('canvas');
        canvas.width = 240;
        canvas.height = 160;
      }

      // 实例化 GBA 引擎
      if (!gba) {
        gba = new window.GameBoyAdvance();
        if (canvas) {
          gba.setCanvas(canvas);
        }
      }

      // 绑定攻略弹窗
      // bindGuideModal removed

      // 读取静音设置
      try {
        var savedMute = localStorage.getItem('shining_soul2_mute') || localStorage.getItem('ggemu_mute');
        if (savedMute !== null) {
          isMute = (savedMute === 'true');
        }
      } catch (e) {}
      if (gba.audio && gba.audio.setMute) {
        gba.audio.setMute(isMute);
      }

      // 处理 ROM 数据加载
      var targetRom = romData || window.ROM_BASE64 || window.ROM_DATA || window.ROM_BUFFER;
      if (!targetRom && window.ROM_READY && typeof window.ROM_READY.then === 'function') {
        window.ROM_READY.then(function(buf) {
          coreInstance.boot(buf, host);
        });
        return;
      }

      if (typeof targetRom === 'string') {
        try {
          var binaryString = atob(targetRom);
          var len = binaryString.length;
          var bytes = new Uint8Array(len);
          for (var i = 0; i < len; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          targetRom = bytes.buffer;
        } catch (err) {
          console.error('Base64 ROM 解码失败:', err);
        }
      }

      if (!targetRom) {
        console.error('未找到有效的 ROM 数据');
        if (hostCallbacks && hostCallbacks.toast) {
          hostCallbacks.toast('ROM 数据加载失败');
        }
        return;
      }

      var ok = gba.setRom(targetRom);
      if (!ok) {
        console.error('GBA 引擎载入 ROM 失败');
        if (hostCallbacks && hostCallbacks.toast) {
          hostCallbacks.toast('ROM 校验失败');
        }
        return;
      }

      // 极速冷启动：优先加载全彩标题画面快照（~30ms 秒开，避免 1500 帧同步预热卡死）
      var snapshotApplied = false;
      if (window.BOOT_SNAPSHOT) {
        try {
          snapshotApplied = coreInstance.loadState(window.BOOT_SNAPSHOT);
          if (snapshotApplied) {
            if (gba.audio) {
              gba.audio.writeEnable(1);
              if (gba.mmu) {
                gba.audio.writeSoundControlLo(gba.mmu.load16(0x04000080));
                gba.audio.writeSoundControlHi(gba.mmu.load16(0x04000082));
              }
            }
            if (gba.keypad) gba.keypad.currentDown = 0x03FF;
            gba.step();
            console.log('拳皇EX：新血 标题画面快照秒开就绪');
          }
        } catch (snapErr) {
          console.warn('快照恢复跳过，回退预热:', snapErr);
        }
      }
      if (!snapshotApplied) {
        // 开机秒开穿透兜底：执行预热脉冲步进
        try {
          for (var f = 0; f < 1500; f++) {
            gba.keypad.currentDown &= ~(1 << gba.keypad.START);
            gba.keypad.currentDown &= ~(1 << gba.keypad.A);
            gba.step();
          }
          if (gba.keypad) gba.keypad.currentDown = 0x03FF;
          for (var s = 0; s < 10; s++) gba.step();
        } catch (errStep) {
          console.warn('开机预热轻微异常:', errStep);
        }
      }

      // 确保按键初始化为全部未按下状态 (Active-Low: 0x03FF)
      if (gba.keypad) {
        gba.keypad.currentDown = 0x03FF;
      }

      console.log('拳皇EX：新血 中文版 GBA 引擎初始化成功，准备就绪');
      if (hostCallbacks && typeof hostCallbacks.onReady === 'function') {
        hostCallbacks.onReady();
      }
    },

    // 兼容 init 调用
    init: function(gameCanvas) {
      if (gameCanvas) canvas = gameCanvas;
      coreInstance.boot(window.ROM_DATA || window.ROM_BUFFER, {
        onReady: function() {
          if (animFrameId) cancelAnimationFrame(animFrameId);
          function loop() {
            coreInstance.tick();
            animFrameId = requestAnimationFrame(loop);
          }
          animFrameId = requestAnimationFrame(loop);
        }
      });
    },

    // 一键复位纯内存标准契约
    reset: function() {
      if (!gba) return;
      superReset();
      try {
        if (gba.audio) gba.audio.writeEnable(1);
        var rom = window.ROM_BASE64 || window.ROM_DATA || window.ROM_BUFFER;
        if (rom) {
          gba.setRom(rom);
        }
        if (gba.keypad) {
          gba.keypad.currentDown = 0x03FF;
        }
        var resetSnapOk = false;
        if (window.BOOT_SNAPSHOT) {
          try {
            resetSnapOk = coreInstance.loadState(window.BOOT_SNAPSHOT);
            if (resetSnapOk) {
              if (gba.audio) {
                gba.audio.writeEnable(1);
                if (gba.mmu) {
                  gba.audio.writeSoundControlLo(gba.mmu.load16(0x04000080));
                  gba.audio.writeSoundControlHi(gba.mmu.load16(0x04000082));
                }
              }
              if (gba.keypad) gba.keypad.currentDown = 0x03FF;
              gba.step();
            }
          } catch (_) { resetSnapOk = false; }
        }
        if (!resetSnapOk) {
          // 秒开预热步进兜底
          for (var f = 0; f < 1500; f++) {
            gba.keypad.currentDown &= ~(1 << gba.keypad.START);
            gba.keypad.currentDown &= ~(1 << gba.keypad.A);
            gba.step();
          }
          if (gba.keypad) gba.keypad.currentDown = 0x03FF;
          for (var s = 0; s < 10; s++) gba.step();
        }
        console.log('拳皇EX：新血 中文版 一键复位重启成功');
      } catch (e) {
        console.warn('reset warning:', e);
      }
    },

    // 帧步进接口 (由 shell.js 的 Ae() 循环每帧调用)
    tick: function() {
      if (!gba) return false;
      var drew = true;
      if (typeof gba.tickPaced === 'function') {
        drew = gba.tickPaced(speedMultiplier || 1) !== false;
      } else {
        var steps = speedMultiplier || 1;
        for (var s = 0; s < steps; s++) { gba.step(); }
      }
      if (superActive) superStep();
      return drew;
    },

    // 按键输入分发 (遵循 GBA 硬件 Active-Low 规范与前缀规整化)
    setButton: function(btnId, pressed) {
      activateAudio();
      var normE = String(btnId || "").toLowerCase().replace(/^btn-/, "");
      if (normE === EXTRA_BTN.id) {
        if (pressed && !superActive) superStart();
        return;
      }
      if (normE === "left" && pressed) lastFacing = -1;
      else if (normE === "right" && pressed) lastFacing = 1;
      var macroKey = (normE === "down" || normE === "left" || normE === "right" || normE === "a");
      if (macroKey) gbaReal[normE] = !!pressed;

      var keyIndex = mapButtonToGbaKey(btnId);
      if (keyIndex >= 0 && gba && gba.keypad) {
        if (macroKey) {
          superApplyKey(normE);
          return;
        }
        // GBA 硬件 KEYINPUT: 0 代表按下，1 代表松开
        if (pressed) {
          gba.keypad.currentDown &= ~(1 << keyIndex);
        } else {
          gba.keypad.currentDown |= (1 << keyIndex);
        }
      }
    },

    setSpeed: function(mul) {
      speedMultiplier = mul || 1;
    },

    setSpeedMultiplier: function(mul) {
      speedMultiplier = mul || 1;
    },

    getSpeedMultiplier: function() {
      return speedMultiplier;
    },

    toggleMute: function() {
      isMute = !isMute;
      if (gba && gba.audio && gba.audio.setMute) {
        gba.audio.setMute(isMute);
      }
      try {
        localStorage.setItem('shining_soul2_mute', String(isMute));
        localStorage.setItem('ggemu_mute', String(isMute));
      } catch (e) {}
      return isMute;
    },

    isMuted: function() {
      return isMute;
    },

    connectRecordingAudio: function(destNode) {
      activateAudio();
      if (!gba || !gba.audio) return null;
      var ctx = gba.audio.context;
      if (ctx && ctx.state !== "running") {
        ctx.resume().catch(function() {});
      }
      if (gba.audio && !gba.audio.enabled) {
        gba.audio.writeEnable(1);
      }
      if (destNode) {
        recAudioDest = destNode;
        if (gba.audio.connectRecordingAudio) {
          try { gba.audio.connectRecordingAudio(destNode); } catch (_) {}
        }
        if (gba.audio.jsAudio) {
          try { gba.audio.jsAudio.connect(destNode); } catch (_) {}
        }
        return null;
      }
      if (!ctx || typeof ctx.createMediaStreamDestination !== "function") {
        return null;
      }
      try {
        if (!recAudioDest) {
          recAudioDest = ctx.createMediaStreamDestination();
        }
        if (gba.audio.connectRecordingAudio) {
          try { gba.audio.connectRecordingAudio(recAudioDest); } catch (_) {}
        }
        if (gba.audio.jsAudio) {
          try { gba.audio.jsAudio.connect(recAudioDest); } catch (_) {}
        }
        var tracks = recAudioDest.stream ? recAudioDest.stream.getAudioTracks() : null;
        return tracks && tracks.length ? tracks[0] : null;
      } catch (err) {
        console.error("接入录制音轨失败:", err);
        return null;
      }
    },

    getAudioNode: function() {
      return this.connectRecordingAudio();
    },

    resumeAudio: function() {
      activateAudio();
    },

    // 即时存读档标准契约 (LZ-String 压缩防撑爆 LocalStorage)
    exportState: function() {
      if (!gba || typeof gba.freeze !== 'function') return null;
      try {
        var state = gba.freeze();
        var jsonStr = JSON.stringify(state);
        if (typeof window !== "undefined" && window.LZString && window.LZString.compressToBase64) {
          return window.LZString.compressToBase64(jsonStr);
        }
        return jsonStr;
      } catch (e) {
        console.error('即时存档失败:', e);
        return null;
      }
    },

    importState: function(compressed) {
      if (!gba || !compressed) return false;
      try {
        var jsonStr = compressed;
        if (typeof window !== "undefined" && window.LZString && window.LZString.decompressFromBase64) {
          var decompB64 = window.LZString.decompressFromBase64(compressed);
          if (decompB64) jsonStr = decompB64;
        }
        var state = JSON.parse(jsonStr);
        gba.defrost(state);
        if (gba.audio) gba.audio.writeEnable(1);
        return true;
      } catch (e) {
        console.error('即时读档失败:', e);
        return false;
      }
    },

    saveState: function() {
      return coreInstance.exportState();
    },

    loadState: function(compressed) {
      return coreInstance.importState(compressed);
    },

    destroy: function() {
      if (animFrameId) {
        cancelAnimationFrame(animFrameId);
        animFrameId = null;
      }
      if (gba) {
        if (gba.audio && gba.audio.clear) gba.audio.clear();
        gba = null;
      }
    }
  };

  // 全局挂载内核适配器
  if (typeof window !== 'undefined') {
    window.GGEMU_CORE = coreInstance;
    window.GBA_CORE = coreInstance;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = coreInstance;
  }
})();
