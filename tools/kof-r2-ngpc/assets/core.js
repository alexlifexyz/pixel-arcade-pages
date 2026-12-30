// SNK 掌机独占格斗《拳皇R-2》(kof-r2-ngpc) NGPC 驱动内核
// 两键 A/B + Option + A+B 同按宏；开机无按键定点预热；32768 环形缓冲音频 + 59s 立体声录屏音轨
(function() {
  'use strict';

  var NGPC_W = 160;
  var NGPC_H = 152;

  var mod = null;
  var screenCanvas = null;
  var screenCtx = null;
  var isBooted = false;
  var isMute = false;
  var speedMultiplier = 1;
  var hostCallbacks = null;

  var baseSnapshot = null;
  var romPtr = 0;
  var romLen = 0;

  // 1. 掌机按键配置（两键 A/B + 双肩键宏 + 开始/选择胶囊）
  var padConfig = {
    name: '拳皇R-2',
    layout: 'two-button',
    stick: false,
    extra: { id: 'sp', label: '必杀' },
    layoutConfig: {
      screenInset: 22,
      bezelInset: 10,
      bezelAbove: 72,
      band: 48,
      topPad: 14
    },
    actions: [
      { id: 'btn-b', key: 'B', label: 'B', color: 'yellow' },
      { id: 'btn-a', key: 'A', label: 'A', color: 'red' }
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

  // 2. 按键状态与硬件位映射
  // NGPC 硬件位：bit0=A 拳 / bit3=Option / bit4..7 方向 / bit8=B 脚
  var BIT_A = 0;
  var BIT_OPTION = 3;
  var BIT_UP = 4;
  var BIT_DOWN = 5;
  var BIT_LEFT = 6;
  var BIT_RIGHT = 7;
  var BIT_B = 8;

  var keyState = {
    up: false,
    down: false,
    left: false,
    right: false,
    btnA: false,
    btnB: false,
    option: false,
    comboAB: false,
    turboA: false
  };

  var turboTick = 0;

  // 扩展键：右侧“必杀”宏键（左右朝向自适应：面朝右 ↓↘→+拳，面朝左 ↓↙←+拳）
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
  function superLoadFrame() {
    var f = SUPER_SEQ[superFrame] || null;
    superCur.down = !!(f && f.down);
    superCur.left = !!(f && f.fwd && superDir === -1);
    superCur.right = !!(f && f.fwd && superDir === 1);
    superCur.a = !!(f && f.a);
  }
  function superAdvance() {
    if (!superActive) return;
    superFrame++;
    if (superFrame >= SUPER_SEQ.length) {
      superActive = false;
      superCur.down = superCur.left = superCur.right = superCur.a = false;
    } else {
      superLoadFrame();
    }
  }

  // 开机定点预热：无按键步进 N 帧直达标题画面（帧数来自 config.js 的 warmupFrames）
  function warmupFrames() {
    if (!mod || typeof mod.stepFrame !== 'function') return;
    var cfg = (typeof window !== 'undefined' && window.GGEMU_CONFIG) ? window.GGEMU_CONFIG : {};
    var n = (typeof cfg.warmupFrames === 'number' && cfg.warmupFrames > 0) ? Math.floor(cfg.warmupFrames) : 0;
    if (!n) return;
    keyState.up = false; keyState.down = false; keyState.left = false; keyState.right = false;
    keyState.btnA = false; keyState.btnB = false; keyState.option = false;
    keyState.comboAB = false; keyState.turboA = false;
    updateInputMask();
    // 内核主循环按 performance.now() 的帧间隔推进，预热时临时接管时钟每帧 +16.666ms
    var perf = (typeof performance !== 'undefined') ? performance : null;
    var origNow = (perf && typeof perf.now === 'function') ? perf.now : null;
    var virtualNow = origNow ? origNow.call(perf) : Date.now();
    var patched = false;
    if (perf && origNow) {
      try {
        perf.now = function () { virtualNow += 16.666; return virtualNow; };
        patched = (perf.now !== origNow);
      } catch (_) { patched = false; }
    }
    for (var i = 0; i < n; i++) mod.stepFrame();
    if (patched) {
      try {
        delete perf.now;
        if (perf.now !== origNow) perf.now = origNow;
      } catch (_) {}
    }
    try {
      var f64 = new Float64Array(mod.HEAPU8.buffer);
      var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      f64[6189] = now;
      f64[6190] = 0;
    } catch (_) {}
  }

  // 纯净暂停/继续游戏 (直接挂起/恢复步进与音频，绝不重启 Emscripten 内部 rAF 防止双 rAF 竞态频闪)
  var isCorePaused = false;
  function togglePause() {
    if (!mod) return;
    isCorePaused = !isCorePaused;
    if (isCorePaused) {
      if (audioCtx && typeof audioCtx.suspend === 'function' && audioCtx.state === 'running') {
        try { audioCtx.suspend(); } catch (_) {}
      }
      showToast('游戏已暂停 (再次点击【选择】继续)');
    } else {
      if (mod.HEAPU8) {
        try {
          var f64 = new Float64Array(mod.HEAPU8.buffer);
          f64[6189] = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          f64[6190] = 0;
        } catch (_) {}
      }
      if (audioCtx && typeof audioCtx.resume === 'function' && audioCtx.state === 'suspended') {
        try { audioCtx.resume(); } catch (_) {}
      }
      showToast('游戏已继续');
    }
  }

  function updateInputMask() {
    if (!mod || typeof mod._set_input !== 'function') return;
    var mask = 0;
    var aDown = keyState.btnA || keyState.comboAB || (superActive && superCur.a);
    var bDown = keyState.btnB || keyState.comboAB;
    if (keyState.turboA) {
      turboTick++;
      if ((turboTick % 4) < 2) aDown = true;
    }
    if (aDown) mask |= (1 << BIT_A);
    if (bDown) mask |= (1 << BIT_B);
    if (keyState.option) mask |= (1 << BIT_OPTION);
    if (keyState.up) mask |= (1 << BIT_UP);
    if (keyState.down || (superActive && superCur.down)) mask |= (1 << BIT_DOWN);
    if (keyState.left || (superActive && superCur.left)) mask |= (1 << BIT_LEFT);
    if (keyState.right || (superActive && superCur.right)) mask |= (1 << BIT_RIGHT);
    mod._set_input(mask);
  }

  // 3. Web Audio 32768 环形缓冲区音频架构与录屏分流
  var AUDIO_BUF_SIZE = 32768;
  var sampleBufL = new Float32Array(AUDIO_BUF_SIZE);
  var sampleBufR = new Float32Array(AUDIO_BUF_SIZE);
  var audioWritePtr = 0;
  var audioReadPtr = 0;
  var audioCtx = null;
  var audioScriptNode = null;
  var audioPrimes = 0;
  var audioCallbacks = 0;
  var recAudioDest = null;

  try {
    var savedMute = localStorage.getItem('kof_r2_mute') || localStorage.getItem('ggemu_mute');
    if (savedMute !== null) {
      isMute = (savedMute === 'true');
    }
  } catch (_) {}

  function audioAvailable() {
    return (audioWritePtr - Math.floor(audioReadPtr) + AUDIO_BUF_SIZE) % AUDIO_BUF_SIZE;
  }

  function onAudioProcess(e) {
    audioCallbacks++;
    var outL = e.outputBuffer.getChannelData(0);
    var outR = e.outputBuffer.getChannelData(1);

    if (isMute) {
      for (var i = 0; i < outL.length; i++) {
        outL[i] = 0;
        outR[i] = 0;
      }
      return;
    }

    var ratio = 44100 / (audioCtx ? audioCtx.sampleRate : 44100);

    for (var j = 0; j < outL.length; j++) {
      if (audioAvailable() < 2) {
        outL[j] = 0;
        outR[j] = 0;
        continue;
      }
      var r = Math.floor(audioReadPtr);
      var frac = audioReadPtr - r;
      var nextR = (r + 1) & (AUDIO_BUF_SIZE - 1);
      outL[j] = sampleBufL[r] + (sampleBufL[nextR] - sampleBufL[r]) * frac;
      outR[j] = sampleBufR[r] + (sampleBufR[nextR] - sampleBufR[r]) * frac;
      audioReadPtr += ratio;
      if (audioReadPtr >= AUDIO_BUF_SIZE) {
        audioReadPtr -= AUDIO_BUF_SIZE;
      }
    }
  }

  function ensureAudioNodes() {
    if (!audioCtx) return;
    if (!audioScriptNode && typeof audioCtx.createScriptProcessor === 'function') {
      try {
        audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
        audioScriptNode.onaudioprocess = onAudioProcess;
        audioScriptNode.connect(audioCtx.destination);
        if (recAudioDest) {
          try { audioScriptNode.connect(recAudioDest); } catch (_) {}
        }
        audioReadPtr = audioWritePtr;
      } catch (e) {
        console.warn('createScriptProcessor 失败:', e);
      }
    }
  }

  function initAudioContext() {
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
    } catch (_) {}

    if (audioCtx && audioCtx.state === 'closed') {
      audioCtx = null;
      audioScriptNode = null;
    }
    if (!audioCtx && typeof window !== 'undefined') {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        try {
          audioCtx = new AC();
        } catch (_) {}
      }
    }

    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().then(function() {
        ensureAudioNodes();
      }).catch(function() {});
    }

    // 播放 1 个采样的静音 BufferSource，强制唤醒底层移动端 DAC 硬件通电
    if (audioCtx && audioPrimes < 5) {
      audioPrimes++;
      try {
        var dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || 44100);
        dummy.connect(audioCtx.destination);
        dummy.start(0);
      } catch (_) {}
    }

    ensureAudioNodes();
  }

  function activateAudio() {
    if (isMute) return;
    try {
      if (typeof window !== 'undefined' && window.xhs && window.xhs.miniTool && typeof window.xhs.miniTool.enableAudio === 'function') {
        (function(){ var c = (typeof gba !== "undefined" && gba && gba.audio && gba.audio.context) || (typeof audioCtx !== "undefined" && audioCtx) || (typeof audioContext !== "undefined" && audioContext); if (c && c.state === "running" && window.__ggEnableAudioTs) return; if (!c && window.__ggEnableAudioTs && Date.now() - window.__ggEnableAudioTs < 2500) return; window.__ggEnableAudioTs = Date.now(); window.xhs.miniTool.enableAudio(); })();
      }
      initAudioContext();
    } catch (_) {}
  }

  // 绑定全手势捕获破冰
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    ['touchstart', 'touchend', 'click', 'keydown', 'mousedown'].forEach(function(evt) {
      document.addEventListener(evt, function() {
        activateAudio();
      }, { capture: true, passive: true });
    });
  }

  // 引擎声音采样推入回调
  function onAudioPush(ptr, frames) {
    if (!mod || !mod.HEAPU8 || frames <= 0) return;
    var i16 = new Int16Array(mod.HEAPU8.buffer, ptr, frames * 2);
    for (var i = 0; i < frames; i++) {
      sampleBufL[audioWritePtr] = i16[i * 2] / 32768.0;
      sampleBufR[audioWritePtr] = i16[i * 2 + 1] / 32768.0;
      audioWritePtr = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
    }
  }

  function showToast(msg) {
    if (typeof document === 'undefined') return;
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    setTimeout(function() {
      t.classList.remove('show');
    }, 2000);
  }

  // 4. 核心驱动对外接口
  var coreInstance = {
    id: 'kof-r2-ngpc',
    name: '拳皇R-2',
    pad: padConfig,

    video: function() {
      return { w: NGPC_W, h: NGPC_H };
    },

    source: function() {
      if (mod && mod._off) return mod._off;
      if (screenCanvas) return screenCanvas;
      return null;
    },

    boot: function(romData, host) {
      hostCallbacks = host || {};
      if (isBooted && mod) {
        if (hostCallbacks && typeof hostCallbacks.onReady === 'function') {
          hostCallbacks.onReady();
        }
        return;
      }

      if (typeof document !== 'undefined') {
        // 使用独立 160x152 离屏画布，避免抓到 v2.1 前台主画布 #screen 触发 dpr 缩放叠加与抢画
        if (!screenCanvas) {
          screenCanvas = document.createElement('canvas');
          screenCanvas.width = NGPC_W;
          screenCanvas.height = NGPC_H;
        }
        screenCtx = screenCanvas.getContext('2d');
      }

      var rawRom = null;
      if (romData instanceof ArrayBuffer) {
        rawRom = new Uint8Array(romData);
      } else if (romData instanceof Uint8Array) {
        rawRom = romData;
      } else if (typeof window !== 'undefined' && window.ROM_BUFFER) {
        rawRom = new Uint8Array(window.ROM_BUFFER);
      } else if (typeof window !== 'undefined' && window.ROM_DATA) {
        rawRom = new Uint8Array(window.ROM_DATA);
      }

      if (!rawRom || rawRom.length < 1000) {
        console.error('ROM 数据缺失或未就绪');
        return;
      }

      activateAudio();

      var createModuleFn = (typeof window !== 'undefined' && window.createNgpcModule)
        ? window.createNgpcModule
        : (typeof global !== 'undefined' && global.createNgpcModule ? global.createNgpcModule : null);

      if (typeof createModuleFn !== 'function') {
        console.error('createNgpcModule 未定义，无法启动 NGPC 引擎');
        return;
      }

      var moduleConfig = {
        canvas: screenCanvas,
        noInitialRun: true,
        audioPush: onAudioPush,
        onRuntimeInitialized: function() {
          try {
            mod._main(0, 0);
          } catch (e) {
            console.warn('_main 初始化提示:', e);
          }

          romLen = rawRom.length;
          romPtr = mod._malloc(romLen);
          mod.HEAPU8.set(rawRom, romPtr);
          var loadRes = mod._load_rom(romPtr, romLen);
          console.log('NGPC 卡带载入状态:', loadRes);

          // 记录初始快照用于极速复位与增量存档 (严格仅快照 0 到 romPtr 的静态数据段)
          // 绝对不碰 romPtr 之后的只读卡带 ROM (4MB) 以及运行栈 Stack 区，杜绝内存踩踏与 C 循环死锁
          baseSnapshot = new Uint8Array(mod.HEAPU8.subarray(0, romPtr));
          isBooted = true;

          // 立即停用 Emscripten 内部第二条 requestAnimationFrame 主循环，
          // 统一交由 handheld/lab.js 单 rAF 顶部 core.tick() -> stepFrame() 同步步进，根治 iOS WKWebView 双 rAF 竞态频闪
          if (typeof mod.pauseMainLoop === 'function') {
            try { mod.pauseMainLoop(); } catch (_) {}
          }
          if (typeof document !== 'undefined' && !mod._off) {
            try {
              var offCv = document.createElement('canvas');
              offCv.width = NGPC_W;
              offCv.height = NGPC_H;
              if (offCv && typeof offCv.getContext === 'function') {
                try { offCv.getContext('2d', { colorSpace: 'srgb' }) || offCv.getContext('2d'); } catch (_) { offCv.getContext('2d'); }
              }
              mod._off = offCv;
            } catch (_) {}
          }

          // 极速冷启动：优先恢复标题画面增量快照（~30ms 秒开，避免 2000+ 帧同步预热卡死）
          var bootSnapOk = false;
          if (typeof window !== 'undefined' && window.BOOT_SNAPSHOT && typeof coreInstance.importState === 'function') {
            try {
              bootSnapOk = coreInstance.importState(window.BOOT_SNAPSHOT);
              if (bootSnapOk) {
                try {
                  var f64b = new Float64Array(mod.HEAPU8.buffer);
                  var nowB = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
                  f64b[6189] = nowB;
                  f64b[6190] = 0;
                } catch (_) {}
                if (typeof mod.stepFrame === 'function') mod.stepFrame();
              }
            } catch (eSnap) {
              bootSnapOk = false;
            }
          }
          if (!bootSnapOk) {
            try {
              warmupFrames();
            } catch (eWarm) {
              console.warn('开机预热轻微异常:', eWarm);
            }
          }

          if (hostCallbacks && typeof hostCallbacks.onReady === 'function') {
            hostCallbacks.onReady();
          }
        }
      };

      mod = createModuleFn(moduleConfig);
      if (typeof window !== 'undefined') {
        window.__mod = mod;
      }
    },

    setButton: function(btnId, pressed) {
      if (!btnId) return;
      var norm = String(btnId).toLowerCase().replace(/^btn-/, '');
      var isDown = !!pressed;

      switch (norm) {
        case 'up':
          keyState.up = isDown;
          break;
        case 'down':
          keyState.down = isDown;
          break;
        case 'left':
          keyState.left = isDown;
          if (isDown) lastFacing = -1;
          break;
        case 'right':
          keyState.right = isDown;
          if (isDown) lastFacing = 1;
          break;
        // A 键：拳（轻点轻拳 / 长按重拳；菜单确认，对应 NGPC bit 0）
        case 'a':
          keyState.btnA = isDown;
          break;
        // B 键：脚（轻点轻脚 / 长按重脚；菜单取消，对应 NGPC bit 8）
        case 'b':
          keyState.btnB = isDown;
          break;
        // 左肩键 L：A+B 同按宏（击飞攻击 / 紧急回避 / ↓+AB 爆气）
        case 'l':
        case 'ab':
          keyState.comboAB = isDown;
          break;
        // 右肩键 R：A 键连打宏（挣脱投技 / 连续轻拳）
        case 'r':
        case 'turbo':
          keyState.turboA = isDown;
          break;
        // 开始胶囊键：NGPC Option 键（游戏内按住暂停 / 模式选择时切简化指令）
        case 'start':
        case 'option':
          keyState.option = isDown;
          break;
        // 选择胶囊键：外壳级暂停 / 继续
        case 'select':
          if (isDown) {
            togglePause();
          }
          break;
        // 扩展键：左右朝向自适应必杀宏
        case 'sp':
          if (isDown && !superActive) {
            superDir = keyState.left ? -1 : (keyState.right ? 1 : lastFacing);
            superActive = true;
            superFrame = 0;
            superLoadFrame();
          }
          break;
        default:
          break;
      }

      updateInputMask();
    },

    tick: function(dt) {
      if (!isBooted || !mod || isCorePaused) return;
      if (superActive) superAdvance();
      updateInputMask();
      if (typeof mod.stepFrame === 'function') {
        mod.stepFrame();
        if (speedMultiplier > 1 && mod.HEAPU8) {
          try {
            var f64 = new Float64Array(mod.HEAPU8.buffer);
            for (var s = 1; s < speedMultiplier; s++) {
              f64[6190] += 16.7;
              mod.stepFrame();
            }
          } catch (_) {}
        }
      }
    },

    setSpeedMultiplier: function(mult) {
      speedMultiplier = Math.max(1, Math.min(mult || 1, 3));
      showToast(speedMultiplier > 1 ? ('已开启 ' + speedMultiplier + '× 极速模式') : '已恢复 1× 原生速度');
    },

    setSpeed: function(mult) {
      coreInstance.setSpeedMultiplier(mult);
    },

    setMute: function(mute) {
      isMute = !!mute;
      try {
        localStorage.setItem('kof_r2_mute', String(isMute));
        localStorage.setItem('ggemu_mute', String(isMute));
      } catch (_) {}
      if (isMute) {
        audioReadPtr = audioWritePtr;
      }
      // 严格遵照指示：开机静默就绪，不要弹任何“游戏声音已开启”干扰用户！
    },

    setMuted: function(mute) {
      coreInstance.setMute(mute);
    },

    isMuted: function() {
      return isMute;
    },

    isPaused: function() {
      return isCorePaused;
    },

    reset: function() {
      if (!mod || !baseSnapshot || !isBooted) return;
      try {
        isCorePaused = false;
        mod.HEAPU8.set(baseSnapshot, 0);
        try {
          var f64 = new Float64Array(mod.HEAPU8.buffer);
          var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          f64[6189] = now;
          f64[6190] = 0;
        } catch (_) {}
        keyState.up = false; keyState.down = false; keyState.left = false; keyState.right = false;
        keyState.btnA = false; keyState.btnB = false; keyState.option = false;
        keyState.comboAB = false; keyState.turboA = false;
        superActive = false;
        superFrame = 0;
        lastFacing = 1;
        superDir = 1;
        superCur.down = superCur.left = superCur.right = superCur.a = false;
        updateInputMask();
        // 复位后优先恢复标题快照，失败回退预热
        var rstSnapOk = false;
        if (typeof window !== 'undefined' && window.BOOT_SNAPSHOT && typeof coreInstance.importState === 'function') {
          try {
            rstSnapOk = coreInstance.importState(window.BOOT_SNAPSHOT);
            if (rstSnapOk) {
              var f64r = new Float64Array(mod.HEAPU8.buffer);
              f64r[6189] = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
              f64r[6190] = 0;
              if (typeof mod.stepFrame === 'function') mod.stepFrame();
            }
          } catch (_) { rstSnapOk = false; }
        }
        if (!rstSnapOk) warmupFrames();
        activateAudio();
        showToast('已复位到开机初始状态');
      } catch (e) {
        console.error('复位异常:', e);
      }
    },

    exportState: function() {
      if (!mod || !mod.HEAPU8 || !baseSnapshot) return null;
      try {
        var cur = mod.HEAPU8;
        var PAGE = 1024; // 1KB 紧凑页面

        // 方案 A：关键物理硬件白名单区间 (跳过 96KB 屏幕临时像素缓存 0x8C000-0xA4000，跳过 0x200000 后的音频/堆栈)
        var SAFE_RANGES = [
          { start: 0x0000C000, end: 0x00018000 }, // 48KB: CPU寄存器/定时器/硬件控制位
          { start: 0x0018C000, end: 0x001D5000 }, // 292KB: NGPC Main RAM / VRAM / Sprites / Palette
          { start: 0x001EC000, end: 0x001ED000 }, // 4KB: NGPC 辅助控制状态
          { start: 0x00644000, end: 0x00645000 }  // 4KB: NGPC Z80/T6W28 音频核心状态（修复冷启动快照与读档静音）
        ];

        var dirtyPages = [];
        for (var r = 0; r < SAFE_RANGES.length; r++) {
          var range = SAFE_RANGES[r];
          if (range.end > baseSnapshot.length || range.end > cur.length) continue;
          for (var p = range.start; p < range.end; p += PAGE) {
            var isDiff = false;
            for (var i = 0; i < PAGE; i++) {
              if (cur[p + i] !== baseSnapshot[p + i]) {
                isDiff = true;
                break;
              }
            }
            if (isDiff) {
              dirtyPages.push(p / PAGE);
            }
          }
        }

        // 打包格式：[2字节页面索引 + 1024字节数据] ...
        var packed = new Uint8Array(dirtyPages.length * (2 + PAGE));
        var view = new DataView(packed.buffer);
        var offset = 0;
        for (var d = 0; d < dirtyPages.length; d++) {
          var pageIdx = dirtyPages[d];
          view.setUint16(offset, pageIdx, true);
          offset += 2;
          packed.set(cur.subarray(pageIdx * PAGE, pageIdx * PAGE + PAGE), offset);
          offset += PAGE;
        }

        // 极速 32KB 分段 Base64 编码 (耗时仅 1ms，杜绝任何栈溢出与 GC 停顿)
        var CHUNK_SIZE = 0x8000;
        var strArr = [];
        for (var k = 0; k < packed.length; k += CHUNK_SIZE) {
          strArr.push(String.fromCharCode.apply(null, packed.subarray(k, k + CHUNK_SIZE)));
        }
        var packedB64 = btoa(strArr.join(''));

        var payload = {
          magic: 'KOF_R2_FAST_V4',
          v: 4,
          pageSize: PAGE,
          sys: 'kof-r2-ngpc',
          time: Date.now(),
          pages: dirtyPages.length,
          data: packedB64
        };

        // 返回原生 JSON 字符串，交由外壳 shell.js 的 et(t) 统一执行单层 LZString 压缩
        // 彻底杜绝双重 LZString 压缩导致的 CPU 暴涨与移动端几分钟假死
        return JSON.stringify(payload);
      } catch (e) {
        console.error('exportState 失败:', e);
        return null;
      }
    },

    importState: function(stateStr) {
      if (!mod || !mod.HEAPU8 || !baseSnapshot || !stateStr) return false;
      try {
        var rawStr = stateStr;
        if (typeof stateStr === 'string' && stateStr.charAt(0) !== '{') {
          if (typeof window !== 'undefined' && window.LZString && typeof window.LZString.decompressFromBase64 === 'function') {
            var decomp = window.LZString.decompressFromBase64(stateStr);
            if (decomp && decomp.charAt(0) === '{') rawStr = decomp;
          }
          if (typeof rawStr === 'string' && rawStr.charAt(0) !== '{') {
            try { rawStr = atob(rawStr); } catch (_) {}
          }
        }
        var payload = typeof rawStr === 'string' ? JSON.parse(rawStr) : rawStr;
        if (!payload || payload.magic !== 'KOF_R2_FAST_V4' || typeof payload.data !== 'string') return false;

        var PAGE = payload.pageSize || 1024;
        var SAFE_RANGES = [
          { start: 0x0000C000, end: 0x00018000 },
          { start: 0x0018C000, end: 0x001D5000 },
          { start: 0x001EC000, end: 0x001ED000 },
          { start: 0x00644000, end: 0x00645000 }
        ];
        for (var r = 0; r < SAFE_RANGES.length; r++) {
          var s = SAFE_RANGES[r].start;
          var len = SAFE_RANGES[r].end - s;
          if (s + len > baseSnapshot.length || s + len > mod.HEAPU8.length) continue;
          mod.HEAPU8.set(baseSnapshot.subarray(s, s + len), s);
        }
        if (payload.data.length > 0) {
          var binStr = atob(payload.data);
          var binLen = binStr.length;
          var binU8 = new Uint8Array(binLen);
          for (var b = 0; b < binLen; b++) binU8[b] = binStr.charCodeAt(b);
          var binView = new DataView(binU8.buffer);
          var stride = 2 + PAGE;
          var numPages = Math.floor(binLen / stride);
          var rOff = 0;
          for (var p = 0; p < numPages; p++) {
            var targetPage = binView.getUint16(rOff, true);
            rOff += 2;
            var targetOffset = targetPage * PAGE;
            if (targetOffset + PAGE <= mod.HEAPU8.length) {
              mod.HEAPU8.set(binU8.subarray(rOff, rOff + PAGE), targetOffset);
            }
            rOff += PAGE;
          }
        }
        try {
          var f64 = new Float64Array(mod.HEAPU8.buffer);
          var curNow = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          f64[6189] = curNow;
          f64[6190] = 0;
        } catch (_) {}
        activateAudio();
        return true;
      } catch (e) {
        console.error('importState 失败:', e);
        return false;
      }
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,

    connectRecordingAudio: function() {
      activateAudio();
      try {
        if (!audioCtx) initAudioContext();
        if (audioCtx) {
          if (!recAudioDest && typeof audioCtx.createMediaStreamDestination === 'function') {
            recAudioDest = audioCtx.createMediaStreamDestination();
            if (audioScriptNode) {
              try { audioScriptNode.connect(recAudioDest); } catch (_) {}
            }
          }
          if (recAudioDest && recAudioDest.stream) {
            var tracks = recAudioDest.stream.getAudioTracks();
            if (tracks && tracks.length > 0) {
              return tracks[0];
            }
          }
        }
      } catch (e) {
        console.warn('connectRecordingAudio 失败:', e);
      }
      return null;
    },

    audioDiag: function() {
      return {
        '声道采样写入': audioWritePtr,
        '声道采样读取': Math.floor(audioReadPtr),
        '回调次数': audioCallbacks,
        '静音状态': isMute ? '已静音' : '开启',
        'DAC通电': audioPrimes > 0 ? '已通电' : '未就绪'
      };
    }
  };

  if (typeof window !== 'undefined') {
    window.GGEMU_CORE = coreInstance;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = coreInstance;
  }
})();
