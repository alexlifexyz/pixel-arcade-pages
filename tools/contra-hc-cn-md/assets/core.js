/**
 * core.js - 世嘉 Mega Drive / Genesis 纯 JS (asm.js) 掌机通用内核适配器 (GGEMU_CORE)
 *
 * 架构特点:
 * 1. 基于 PicoDrive 纯 ES5 asm.js (无 WebAssembly 依赖)，100% 兼容小红书移动端沙盒与 iOS WKWebView
 * 2. 动态分辨率 (320x224 / 256x224 自动适配) + 宽屏防溢黑框 layoutConfig
 * 3. 现代 32768 环形缓冲区音频 + 线性插值重采样 + iOS 6 阶段破冰 + 四重静音锁 + 59s 录屏音频分流
 * 4. 标准 setButton 前缀规整契约 + 8 帧功能键防漏脉冲缓冲
 * 5. setSpeed / setSpeedMultiplier 3x 变速时间积分 + 自动降采样防爆音
 * 6. exportState / importState 配合 LZString 高效压缩即时存档与读档
 * 7. reset() 纯内存重启与秒开脉冲预热
 */
(function() {
  "use strict";

  var cfg = (typeof window !== "undefined" && window.GGEMU_CONFIG) ? window.GGEMU_CONFIG : {};
  var gameName = cfg.gameName || cfg.title || "世嘉游戏";
  var WARMUP_FRAMES = typeof cfg.warmupFrames === "number" ? cfg.warmupFrames : 60;
  var WARMUP_START_PULSES = !!cfg.warmupStartPulses;

  // 默认屏宽高 (MD H40)
  var curW = 320;
  var curH = 224;

  var offscreenCanvas = null;
  var offscreenCtx = null;
  var imgData = null;

  function ensureCanvasSize(w, h) {
    if (!offscreenCanvas && typeof document !== "undefined" && document.createElement) {
      offscreenCanvas = document.createElement("canvas");
      offscreenCanvas.width = w;
      offscreenCanvas.height = h;
      offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false });
    }
    if (offscreenCanvas && (offscreenCanvas.width !== w || offscreenCanvas.height !== h)) {
      offscreenCanvas.width = w;
      offscreenCanvas.height = h;
      imgData = null;
    }
    if (offscreenCtx && (!imgData || imgData.width !== w || imgData.height !== h)) {
      imgData = offscreenCtx.createImageData(w, h);
    }
    curW = w;
    curH = h;
  }

  ensureCanvasSize(curW, curH);

  // 核心句柄
  var M = null;
  var api = {};
  var BTN = {};
  var isBooted = false;
  var bootPending = false;
  var pendingHost = null;
  var speedMultiplier = 1;
  var lastTime = 0;
  var frameAccumulator = 0;
  var targetFrameMs = 1000 / 60;

  // 按键与 8 帧防漏缓冲
  var rawButtons = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, c: false, x: false, y: false, z: false,
    l: false, r: false, start: false, select: false, mode: false
  };
  var holdBuffer = { start: 0, select: 0 };
  var rawButtonsP2 = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, c: false, x: false, y: false, z: false,
    l: false, r: false, start: false, select: false, mode: false
  };
  var holdBufferP2 = { start: 0, select: 0 };

  // 生命数提升（默认开启，可在通关攻略中随时关闭恢复原版 3 条命）
  var LIVES_CHEAT_ON = true;
  var LIVES_RAM_OFFSET = 0xFA53; // 68K 工作 RAM 地址 FFFA53：OPTIONS 里的 PLAYERS 生命数
  var LIVES_CHEAT_VALUE = 99;
  var LIVES_ORIG_VALUE = 3;
  var workRamBase = -1;

  // 全武器补给：自动执行游戏内置的暂停指令（暂停后 ↑↑↓↓A、↑↑↓↓B、↑↑↓↓C）
  var weaponSeq = null;    // { steps: [{ mask, frames }], idx, left }
  var weaponSeqMask = 0;   // 指令执行期间实际送到手柄的按键掩码

  function buildWeaponSeq() {
    var steps = [];
    function add(mask, holdFrames, gapFrames) {
      steps.push({ mask: mask, frames: holdFrames });
      steps.push({ mask: 0, frames: gapFrames });
    }
    add(BTN.START, 5, 24);   // 先暂停
    var keys = ["UP", "UP", "DOWN", "DOWN", "A", "UP", "UP", "DOWN", "DOWN", "B", "UP", "UP", "DOWN", "DOWN", "C"];
    for (var i = 0; i < keys.length; i++) add(BTN[keys[i]], 5, 6);
    steps.push({ mask: 0, frames: 12 });
    add(BTN.START, 5, 8);    // 恢复游戏
    return steps;
  }

  function tickWeaponSeq() {
    if (!weaponSeq) { weaponSeqMask = 0; return; }
    var steps = weaponSeq.steps;
    if (!steps || weaponSeq.idx >= steps.length) {
      weaponSeq = null;
      weaponSeqMask = 0;
      return;
    }
    weaponSeqMask = steps[weaponSeq.idx].mask;
    weaponSeq.left--;
    if (weaponSeq.left <= 0) {
      weaponSeq.idx++;
      if (weaponSeq.idx < steps.length) weaponSeq.left = steps[weaponSeq.idx].frames;
      else { weaponSeq = null; weaponSeqMask = 0; }
    }
  }

  function findWorkRamBase() {
    if (workRamBase > 0) return workRamBase;
    if (!isBooted || !M || !api || typeof api.stateSave !== "function") return -1;
    try {
      if (!api.stateSave()) return -1;
      var ptr = api.getStateBuf();
      var size = api.getStateSize();
      if (!ptr || size <= 0x10075) return -1;
      var mem = M.HEAPU8;
      var st = mem.subarray(ptr, ptr + size);
      var PROBE_RAM_OFF = 0xFA40, PROBE_LEN = 48;
      var stOff = 0x75 + PROBE_RAM_OFF;
      for (var i = 0; i <= mem.length - PROBE_LEN; i++) {
        if (i >= ptr && i < ptr + size) continue;
        var ok = true;
        for (var j = 0; j < PROBE_LEN; j++) {
          if (mem[i + j] !== st[stOff + j]) { ok = false; break; }
        }
        if (ok) {
          workRamBase = i - PROBE_RAM_OFF;
          return workRamBase;
        }
      }
    } catch (_) {}
    return -1;
  }

  function enforceLivesCheat() {
    if (!isBooted) return;
    var base = (workRamBase > 0) ? workRamBase : findWorkRamBase();
    if (base < 0) return;
    var target = LIVES_CHEAT_ON ? LIVES_CHEAT_VALUE : LIVES_ORIG_VALUE;
    var addr = base + LIVES_RAM_OFFSET;
    if (M.HEAPU8[addr] !== target) M.HEAPU8[addr] = target;
  }

  // ==========================================
  // 现代 32768 环形缓冲区 (Ring Buffer) 音频架构
  // ==========================================
  var RING_SIZE = 32768;
  var ringL = new Float32Array(RING_SIZE);
  var ringR = new Float32Array(RING_SIZE);
  var audioWritePtr = 0;
  var audioReadPtr = 0.0;
  var MD_SAMPLE_RATE = 44100;

  var audioCtx = null;
  var audioScriptNode = null;
  var masterGainNode = null;
  var mediaStreamDest = null;
  var isMute = false;
  var primeCount = 0;
  var audioCallbacks = 0;

  try {
    if (typeof localStorage !== "undefined") {
      var savedSet = localStorage.getItem("ggemu_settings");
      if (savedSet) {
        var parsedSet = JSON.parse(savedSet);
        if (parsedSet && typeof parsedSet.sound === "boolean") {
          isMute = !parsedSet.sound;
        }
      }
    }
  } catch (_) {}

  function availableSamples() {
    var rFloor = Math.floor(audioReadPtr);
    return (audioWritePtr - rFloor + RING_SIZE) & (RING_SIZE - 1);
  }

  function clearAudioRing() {
    audioReadPtr = audioWritePtr;
    ringL.fill(0);
    ringR.fill(0);
  }

  function pushAudioSamples(audioData) {
    if (!audioData || !audioData.length || isMute) return;
    var samples = audioData.length >> 1;
    var stride = speedMultiplier > 1 ? Math.floor(speedMultiplier) : 1;
    // 防止写入积压过长产生延迟
    if (availableSamples() > 14000) return;

    for (var i = 0; i < samples; i += stride) {
      ringL[audioWritePtr] = audioData[i << 1] / 32768.0;
      ringR[audioWritePtr] = audioData[(i << 1) + 1] / 32768.0;
      audioWritePtr = (audioWritePtr + 1) & (RING_SIZE - 1);
    }
  }

  if (typeof window !== "undefined") {
    window.GENESIS_AUDIO_HOOK = pushAudioSamples;
  }

  function onAudioProcess(e) {
    audioCallbacks++;
    var outL = e.outputBuffer.getChannelData(0);
    var outR = e.outputBuffer.getChannelData(1);
    var len = outL.length;

    // 四重静音锁第 3 重：回调函数内绝对零输出
    if (isMute) {
      for (var z = 0; z < len; z++) {
        outL[z] = 0.0;
        outR[z] = 0.0;
      }
      return;
    }

    var hostRate = (audioCtx && audioCtx.sampleRate) ? audioCtx.sampleRate : 44100;
    var step = MD_SAMPLE_RATE / hostRate;

    for (var i = 0; i < len; i++) {
      if (availableSamples() < 2) {
        outL[i] = 0.0;
        outR[i] = 0.0;
        continue;
      }
      var idx0 = Math.floor(audioReadPtr) & (RING_SIZE - 1);
      var idx1 = (idx0 + 1) & (RING_SIZE - 1);
      var frac = audioReadPtr - Math.floor(audioReadPtr);
      outL[i] = ringL[idx0] + (ringL[idx1] - ringL[idx0]) * frac;
      outR[i] = ringR[idx0] + (ringR[idx1] - ringR[idx0]) * frac;

      audioReadPtr += step;
      if (audioReadPtr >= RING_SIZE) audioReadPtr -= RING_SIZE;
    }
  }

  function ensureAudioSession() {
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}
    try {
      if (typeof window !== "undefined" && window.xhs && window.xhs.setInnerAudioOption) {
        window.xhs.setInnerAudioOption({ obeyMuteSwitch: false });
      }
    } catch (_) {}
  }

  function activateAudio() {
    // 四重静音锁第 4 重：静音状态下绝对拒绝手势唤醒通电
    if (isMute) return;
    if (typeof window === "undefined") return;
    ensureAudioSession();

    if (audioCtx && audioCtx.state === "closed") {
      audioCtx = null;
      audioScriptNode = null;
      masterGainNode = null;
    }

    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        audioCtx = new AC();
      } catch (_) {
        audioCtx = null;
        return;
      }
    }

    if (!masterGainNode) {
      masterGainNode = audioCtx.createGain();
      masterGainNode.gain.value = isMute ? 0.0 : 1.0;
      masterGainNode.connect(audioCtx.destination);
    }

    if (audioCtx.state !== "running") {
      try { audioCtx.resume(); } catch (_) {}
    }

    // 6 阶段 iOS WebKit DAC 破冰脉冲
    if (primeCount < 6) {
      primeCount++;
      try {
        var bSrc = audioCtx.createBufferSource();
        bSrc.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate);
        bSrc.connect(masterGainNode);
        if (bSrc.start) bSrc.start(0);
      } catch (_) {}
    }

    if (!audioScriptNode && typeof audioCtx.createScriptProcessor === "function") {
      audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
      audioScriptNode.onaudioprocess = onAudioProcess;
      audioScriptNode.connect(masterGainNode);
      audioReadPtr = audioWritePtr;
    }
  }

  if (typeof document !== "undefined" && document.addEventListener) {
    ["touchstart", "touchend", "click", "keydown"].forEach(function(evt) {
      document.addEventListener(evt, function() {
        if (!isMute && (!audioScriptNode || primeCount < 6 || (audioCtx && audioCtx.state !== "running"))) {
          activateAudio();
        }
      }, true);
    });
  }

  // 键盘快捷映射 (配合全屏直控与桌面测试)
  var KEY_MAP = {
    38: "up", 87: "up",
    40: "down", 83: "down",
    37: "left", 65: "left",
    39: "right", 68: "right",
    74: "a",    // J -> A
    75: "b",    // K -> B
    76: "x",    // L -> X (MD C)
    85: "y",    // U -> Y (MD C)
    13: "start",
    16: "select"
  };

  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("keydown", function(ev) {
      var mapped = KEY_MAP[ev.keyCode];
      if (mapped && coreInstance) {
        coreInstance.setButton(mapped, true);
        if (ev.preventDefault) ev.preventDefault();
      }
    });
    window.addEventListener("keyup", function(ev) {
      var mapped = KEY_MAP[ev.keyCode];
      if (mapped && coreInstance) {
        coreInstance.setButton(mapped, false);
        if (ev.preventDefault) ev.preventDefault();
      }
    });
  }

  function computeMaskFrom(btns, hb) {
    var mask = 0;
    if (btns.up) mask |= BTN.UP;
    if (btns.down) mask |= BTN.DOWN;
    if (btns.left) mask |= BTN.LEFT;
    if (btns.right) mask |= BTN.RIGHT;
    if (btns.b) mask |= BTN.C;
    if (btns.a) mask |= BTN.B;
    if (btns.x) mask |= BTN.A;
    if (btns.y || btns.c || btns.l || btns.r) mask |= BTN.MODE;
    if (btns.start || hb.start > 0) mask |= BTN.START;
    if (btns.select || btns.mode || hb.select > 0) mask |= BTN.MODE;
    return mask;
  }

  function computeInputMask() { return computeMaskFrom(rawButtons, holdBuffer); }
  function computeInputMaskP2() { return computeMaskFrom(rawButtonsP2, holdBufferP2); }

  function tickHoldBuffers() {
    if (holdBuffer.start > 0) holdBuffer.start--;
    if (holdBuffer.select > 0) holdBuffer.select--;
    if (holdBufferP2.start > 0) holdBufferP2.start--;
    if (holdBufferP2.select > 0) holdBufferP2.select--;
  }

  function renderFrame() {
    if (!isBooted || !M || !offscreenCtx) return;
    var w = api.getVideoW();
    var h = api.getVideoH();
    if (w <= 0 || h <= 0) return;

    ensureCanvasSize(w, h);
    var ptr = api.getVideoBuf();
    if (!ptr) return;

    var pixels = imgData.data;
    var heap16 = M.HEAPU16;
    var base = ptr >> 1;
    var total = w * h;

    for (var i = 0; i < total; i++) {
      var px = heap16[base + i];
      var d = i << 2;
      pixels[d] = ((px >> 11) & 0x1f) << 3;
      pixels[d + 1] = ((px >> 5) & 0x3f) << 2;
      pixels[d + 2] = (px & 0x1f) << 3;
      pixels[d + 3] = 255;
    }

    offscreenCtx.putImageData(imgData, 0, 0);
  }

  function runWarmupFrames() {
    for (var f = 1; f <= WARMUP_FRAMES; f++) {
      var m = 0;
      if (WARMUP_START_PULSES) {
        if ((f >= 30 && f <= 35) || (f >= 90 && f <= 95) || (f >= 150 && f <= 155) || (f >= 210 && f <= 215)) {
          m = BTN.START;
        }
      }
      api.setInput(0, m);
      api.setInput(1, 0);
      api.runFrame();
    }
    api.setInput(0, 0);
    renderFrame();
  }

  function getRomBytes(romArg) {
    if (romArg instanceof ArrayBuffer) return new Uint8Array(romArg);
    if (romArg && romArg.buffer instanceof ArrayBuffer) return new Uint8Array(romArg.buffer, romArg.byteOffset, romArg.byteLength);
    if (typeof window !== "undefined") {
      if (window.ROM_BUFFER instanceof ArrayBuffer) return new Uint8Array(window.ROM_BUFFER);
      if (window.ROM_DATA instanceof ArrayBuffer) return new Uint8Array(window.ROM_DATA);
      if (typeof window.ROM_BASE64 === "string") {
        var bStr = window.atob(window.ROM_BASE64);
        var arr = new Uint8Array(bStr.length);
        for (var i = 0; i < bStr.length; i++) arr[i] = bStr.charCodeAt(i);
        return arr;
      }
    }
    return null;
  }

  function bytesToBase64(bytes) {
    var bin = "";
    var chunk = 32768;
    for (var i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    if (typeof window !== "undefined" && typeof window.btoa === "function") {
      return window.btoa(bin);
    }
    return Buffer.from(bytes).toString("base64");
  }

  function base64ToBytes(b64) {
    if (typeof window !== "undefined" && typeof window.atob === "function") {
      var bin = window.atob(b64);
      var out = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(b64, "base64"));
  }

  function finishBoot(romArg, host) {
    try {
      M = (typeof window !== "undefined" && window.GenesisModule) ? window.GenesisModule : null;
      if (!M) throw new Error("MD 内核模块未加载");

      api = {
        init: M.cwrap("pico_init", "number", []),
        getRomBuf: M.cwrap("pico_get_rom_buffer", "number", ["number"]),
        loadRom: M.cwrap("pico_load_rom", "number", ["string"]),
        reset: M.cwrap("pico_reset", null, []),
        setInput: M.cwrap("pico_set_input", null, ["number", "number"]),
        runFrame: M.cwrap("pico_run_frame", null, []),
        getVideoBuf: M.cwrap("pico_get_video_buffer", "number", []),
        getVideoW: M.cwrap("pico_get_video_width", "number", []),
        getVideoH: M.cwrap("pico_get_video_height", "number", []),
        isPal: M.cwrap("pico_is_pal", "number", []),
        stateSave: M.cwrap("pico_state_save", "number", []),
        stateLoad: M.cwrap("pico_state_load", "number", []),
        getStateBuf: M.cwrap("pico_get_state_buffer", "number", []),
        getStateSize: M.cwrap("pico_get_state_size", "number", []),
        getStateLoadBuf: M.cwrap("pico_get_state_load_buffer", "number", ["number"])
      };

      BTN = {
        UP: M.ccall("pico_get_button_up", "number", [], []),
        DOWN: M.ccall("pico_get_button_down", "number", [], []),
        LEFT: M.ccall("pico_get_button_left", "number", [], []),
        RIGHT: M.ccall("pico_get_button_right", "number", [], []),
        A: M.ccall("pico_get_button_a", "number", [], []),
        B: M.ccall("pico_get_button_b", "number", [], []),
        C: M.ccall("pico_get_button_c", "number", [], []),
        START: M.ccall("pico_get_button_start", "number", [], []),
        MODE: M.ccall("pico_get_button_mode", "number", [], [])
      };

      if (!api.init()) throw new Error("pico_init 初始化失败");

      var romBytes = getRomBytes(romArg);
      if (!romBytes || !romBytes.length) throw new Error("未找到有效 MD ROM 数据");

      var romPtr = api.getRomBuf(romBytes.length);
      if (!romPtr) throw new Error("分配 ROM 缓冲区失败");
      M.HEAPU8.set(romBytes, romPtr);

      if (!api.loadRom((cfg.gameId || "game") + ".md")) {
        throw new Error("加载 MD 卡带失败");
      }

      targetFrameMs = api.isPal() ? (1000 / 50) : (1000 / 60);
      isBooted = true;
      bootPending = false;

      // 清掉初始杂音并预热秒开大标题
      runWarmupFrames();
      clearAudioRing();
      lastTime = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
      frameAccumulator = 0;

      if (host && typeof host.onReady === "function") host.onReady();
    } catch (err) {
      bootPending = false;
      console.error("[MD CORE] boot error:", err);
      if (host && typeof host.toast === "function") {
        host.toast("启动失败: " + (err && err.message ? err.message : err));
      }
    }
  }

  var padConfig = {
    name: gameName,
    layout: "diamond",
    stick: false,
    layoutConfig: {
      screenInset: 22,
      bezelInset: 10,
      bezelAbove: 72,
      band: 48,
      topPad: 14
    },
    actions: [
      { id: "btn-b", key: "B", label: "跳跃", color: "yellow" },
      { id: "btn-a", key: "A", label: "射击", color: "red" },
      { id: "btn-x", key: "X", label: "切枪", color: "green" },
      { id: "btn-y", key: "Y", label: "锁定", color: "blue" }
    ],
    capsules: [
      { id: "btn-select", label: "选择" },
      { id: "btn-start", label: "开始" }
    ],
    shoulders: [
      { id: "btn-l", label: "L" },
      { id: "btn-r", label: "R" }
    ]
  };

  var coreInstance = {
    id: "md",
    name: "世嘉五代",
    pad: padConfig,

    video: function() {
      return { w: curW, h: curH };
    },

    source: function() {
      return offscreenCanvas;
    },

    boot: function(romArg, host) {
      if (isBooted) {
        if (host && typeof host.onReady === "function") host.onReady();
        return;
      }
      pendingHost = host || null;
      if (typeof window !== "undefined" && window.picoRuntimeReady) {
        finishBoot(romArg, pendingHost);
      } else if (!bootPending) {
        bootPending = true;
        var origReady = (typeof window !== "undefined") ? window.onPicoReady : null;
        if (typeof window !== "undefined") {
          window.onPicoReady = function() {
            if (typeof origReady === "function") {
              try { origReady(); } catch (_) {}
            }
            if (!isBooted) finishBoot(romArg, pendingHost);
          };
        }
      }
    },

    tick: function() {
      if (!isBooted) return;
      if (typeof document !== "undefined" && document.hidden) {
        lastTime = 0;
        frameAccumulator = 0;
        return;
      }
      var now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
      if (!lastTime) {
        lastTime = now;
        return;
      }
      var dt = Math.min(now - lastTime, 250) * speedMultiplier;
      lastTime = now;
      frameAccumulator += dt;

      var maxSteps = Math.max(3, Math.ceil(3 * speedMultiplier));
      var steps = 0;
      while (frameAccumulator >= targetFrameMs && steps < maxSteps) {
        tickWeaponSeq();
        if (weaponSeq) {
          api.setInput(0, weaponSeqMask);
        } else {
          api.setInput(0, computeInputMask());
        }
        api.setInput(1, computeInputMaskP2());
        api.runFrame();
        if (LIVES_CHEAT_ON) enforceLivesCheat();
        tickHoldBuffers();
        frameAccumulator -= targetFrameMs;
        steps++;
      }
      if (frameAccumulator >= targetFrameMs) frameAccumulator = 0;
      if (steps > 0) renderFrame();
    },

    setButton: function(btnId, pressed, player) {
      activateAudio();
      var isP2 = (player === 2 || String(btnId || "").startsWith("p2_"));
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "").replace(/^p[12]_/, "");
      var target = isP2 ? rawButtonsP2 : rawButtons;
      var hb = isP2 ? holdBufferP2 : holdBuffer;
      target[norm] = !!pressed;
      if (pressed && (norm === "start" || norm === "select")) {
        hb[norm] = 8;
      }
    },

    setSpeed: function(mult) {
      var n = Number(mult);
      speedMultiplier = (n && n > 1) ? Math.min(n, 6) : 1;
    },

    setSpeedMultiplier: function(mult) {
      coreInstance.setSpeed(mult);
    },

    setMute: function(muted) {
      isMute = !!muted;
      if (masterGainNode && audioCtx) {
        masterGainNode.gain.setValueAtTime(isMute ? 0.0 : 1.0, audioCtx.currentTime || 0);
      }
      if (isMute) {
        clearAudioRing();
      } else {
        activateAudio();
      }
    },

    isMuted: function() {
      return isMute;
    },

    isMute: function() {
      return isMute;
    },

    setMuted: function(muted) {
      coreInstance.setMute(muted);
    },

    toggleMute: function() {
      coreInstance.setMute(!isMute);
      return isMute;
    },

    getSpeed: function() {
      return speedMultiplier;
    },

    getSpeedMultiplier: function() {
      return speedMultiplier;
    },

    toggleSpeed: function() {
      coreInstance.setSpeed(speedMultiplier === 1 ? 3 : 1);
      return speedMultiplier;
    },

    buttonDown: function(btnId) {
      coreInstance.setButton(btnId, true);
    },

    buttonUp: function(btnId) {
      coreInstance.setButton(btnId, false);
    },

    getAudioNode: function() {
      return coreInstance.connectRecordingAudio();
    },

    saveState: function() {
      return coreInstance.exportState();
    },

    loadState: function(raw) {
      return coreInstance.importState(raw);
    },

    ensureFocus: function() {
      if (typeof window !== "undefined" && typeof window.focus === "function") { try { window.focus(); } catch (_) {} }
    },

    activateAudio: activateAudio,

    resumeAudio: function() {
      if (!isMute && audioCtx && audioCtx.state !== "running") {
        try { audioCtx.resume(); } catch (_) {}
      }
    },

    connectRecordingAudio: function() {
      activateAudio();
      if (!audioCtx || !audioScriptNode || typeof audioCtx.createMediaStreamDestination !== "function") {
        return null;
      }
      try {
        if (!mediaStreamDest) {
          mediaStreamDest = audioCtx.createMediaStreamDestination();
          audioScriptNode.connect(mediaStreamDest);
        }
        var tracks = mediaStreamDest.stream.getAudioTracks();
        return tracks && tracks.length ? tracks[0] : null;
      } catch (_) {
        return null;
      }
    },

    audioDiag: function() {
      return {
        ok: audioCallbacks > 0 && !!audioCtx && audioCtx.state === "running",
        contextState: audioCtx ? audioCtx.state : "none",
        sampleRate: audioCtx ? audioCtx.sampleRate : 0,
        callbacks: audioCallbacks,
        primes: primeCount,
        isMute: isMute
      };
    },

    exportState: function() {
      if (!isBooted) return null;
      try {
        if (!api.stateSave()) return null;
        var ptr = api.getStateBuf();
        var size = api.getStateSize();
        if (!ptr || size <= 0) return null;
        var bytes = new Uint8Array(M.HEAPU8.buffer, ptr, size);
        var b64 = bytesToBase64(bytes);
        var payload = JSON.stringify({ v: 1, sys: "md", s: b64 });
        var LZ = (typeof window !== "undefined" && window.LZString) ? window.LZString : null;
        if (LZ && typeof LZ.compressToUTF16 === "function") {
          return LZ.compressToUTF16(payload);
        }
        return payload;
      } catch (e) {
        console.error("[MD STATE] export error:", e);
        return null;
      }
    },

    importState: function(raw) {
      if (!isBooted || !raw) return false;
      try {
        var jsonStr = raw;
        var LZ = (typeof window !== "undefined" && window.LZString) ? window.LZString : null;
        if (LZ && typeof LZ.decompressFromUTF16 === "function") {
          var dec = LZ.decompressFromUTF16(raw);
          if (dec && dec.charAt(0) === "{") jsonStr = dec;
        }
        var obj = JSON.parse(jsonStr);
        if (!obj || obj.sys !== "md" || !obj.s) return false;
        var bytes = base64ToBytes(obj.s);
        var ptr = api.getStateLoadBuf(bytes.length);
        if (!ptr) return false;
        M.HEAPU8.set(bytes, ptr);
        var ok = api.stateLoad();
        if (ok) {
          clearAudioRing();
          renderFrame();
        }
        return !!ok;
      } catch (e) {
        console.error("[MD STATE] import error:", e);
        return false;
      }
    },

    // 通关攻略（图文指南 + 可逆生命数提升与全武器补给，不修改 ROM 数据）
    setCheat: function(id, on) {
      if (id === "lives") {
        LIVES_CHEAT_ON = !!on;
        if (isBooted) enforceLivesCheat();
        return true;
      }
      if (id === "allweapons") {
        if (!isBooted) return { ok: false, msg: "内核尚未就绪，请稍后再试" };
        if (weaponSeq) return { ok: true, msg: "全武器指令正在执行中" };
        var seqSteps = buildWeaponSeq();
        weaponSeq = { steps: seqSteps, idx: 0, left: seqSteps[0].frames };
        weaponSeqMask = 0;
        return { ok: true, msg: "已执行全武器指令，四把武器已补满" };
      }
      return false;
    },

    getCheats: function() {
      return [
        {
          id: "lives",
          type: "toggle",
          name: "开局命数 99",
          desc: "开局命数由原版 3 提升为 99，关闭后恢复原版 3",
          active: true
        },
        {
          id: "allweapons",
          type: "action",
          name: "补满全部武器",
          desc: "进入关卡后点击：自动执行暂停全武器指令，A / B / C / D 四把武器一次填满",
          btnText: "一键补满",
          okText: "已补满全部武器",
          failText: "请先进入关卡后再使用"
        },
        {
          id: "guide-controls",
          group: "新手入门",
          type: "guide",
          name: "按键操作与核心技巧",
          shortDesc: "三键操作、滑铲闪避、攀墙与射姿切换",
          btnText: "查看攻略",
          desc:
            "一、默认按键（掌机 A / B / C 对应 MD 手柄三键）\n" +
            "A 键：切换武器（暂停时也能切换）\n" +
            "B 键：射击，按住可连续开火\n" +
            "C 键：跳跃\n" +
            "方向键：移动与八方向瞄准\n" +
            "START：暂停 / 继续\n\n" +
            "二、进阶操作\n" +
            "1. 滑铲：按住斜下方向再按 C 跳跃，滑铲过程中不会受伤，还能直接撞伤小型敌人，是躲 Boss 弹幕的关键手段。\n" +
            "2. 攀墙与悬挂：贴近墙壁或天花板边缘即可攀附移动，挂在墙上也能开火；挂在平台、天花板或墙边时按「下 + C」可松手落下。\n" +
            "3. 射姿切换：按住 B 再按 A，可在「移动射击」与「站定八方向瞄准」两种射姿之间切换，清杂兵与打 Boss 各有所长。\n" +
            "4. 二段跳与缓降：仅机器人布朗尼可用，空中再按一次 C 触发二段跳，二段跳后按住 C 可缓缓下降。\n\n" +
            "三、武器系统\n" +
            "每关击落空投的字母徽章胶囊，可拾取 A / B / C / D 对应武器，最多携带四把，按 A 键轮换。四名角色的武器各不相同，角色阵亡后当前武器会掉落，记得优先捡回强力武器。"
        },
        {
          id: "guide-characters",
          group: "新手入门",
          type: "guide",
          name: "四主角特点与武器推荐",
          shortDesc: "雷、希娜、狼人方、机器人布朗尼怎么选",
          btnText: "查看攻略",
          desc:
            "一、雷（Ray）：均衡型全能战士\n" +
            "A 短激光连射 / B 手雷 / C 五向散弹 / D 追踪导弹。上手最稳，散弹清杂兵、追踪弹打移动目标，适合第一次游玩。\n\n" +
            "二、希娜（Sheena）：灵动型射击手\n" +
            "A 大口径机枪 / B 抛物线爆裂弹 / C 贯穿激光 / D 追踪光刃。滑铲距离长、身法最灵活，C 激光打大体型 Boss 伤害极高，D 追踪光刃清屏省心。\n\n" +
            "三、布拉德·方（狼人）：近战爆发型\n" +
            "A 锥形散弹 / B 爆裂拳 / C 火焰喷射 / D 蓄力精神炮。B 爆裂拳与 D 蓄力炮是公认的高伤害武器，贴近连打能快速解决 Boss；A 弹与 C 火焰射程较短，需要靠近输出。\n\n" +
            "四、布朗尼（机器人）：综合最强\n" +
            "A 蓝色追踪弹 / B 回旋镖 / C 超电磁溜溜球 / D 追踪弹球。体型小、自带二段跳与缓降，更容易躲开子弹；C 溜溜球追踪伤害极高，贴近 Boss 连续出手能快速打掉大半血条，新手老手都推荐。"
        },
        {
          id: "guide-routes",
          group: "路线与结局",
          type: "guide",
          name: "分支选择与六个结局",
          shortDesc: "两次关键选择与第 3 关隐藏斗技场",
          btnText: "查看攻略",
          desc:
            "一、第一次选择（第 1 关结束后）\n" +
            "1. 追击乔：直接追捕宿敌乔，进入空中追逐与公路追击路线。\n" +
            "2. 救援研究所：回防研究设施，保护异形样本，后续关卡与 Boss 完全不同。\n\n" +
            "二、第二次选择（第 4 关原始森林结束后）\n" +
            "主角陷入重围，选择「投降」或「战斗到底（拒绝）」，与第一次选择组合出四条主线：\n" +
            "1. 追击乔 + 战斗到底\n" +
            "2. 追击乔 + 投降\n" +
            "3. 救援研究所 + 战斗到底\n" +
            "4. 救援研究所 + 投降\n" +
            "四条路线通向不同关卡、不同最终 Boss 与四个主结局，剧情线各有燃点。\n\n" +
            "三、隐藏关与隐藏结局\n" +
            "第 3 关「垃圾场」是所有路线都要经过的公共关卡。Boss 门前有一道可以打碎的墙门：不要打开第一道门，直接跳到门上方墙壁一路向上爬，会遇到戴礼帽的外星人招募员，选择「试试看」即可进入隐藏关「超次元斗技场」，连续击败三名 Boss 后进入隐藏结局。\n\n" +
            "四、全结局省时建议\n" +
            "在两个选择点之前分别用掌机的「存档」功能各存一档，选完后读档改选另一项，就能用同一周目体验全部路线，不必从头再来。"
        },
        {
          id: "guide-stages",
          group: "过关要点",
          type: "guide",
          name: "各关难点与 Boss 打法",
          shortDesc: "第 1 至 4 关公共关卡与终盘要点",
          btnText: "查看攻略",
          desc:
            "一、第 1 关 城市街区\n" +
            "熟悉攀墙、滑铲和八方向瞄准。遇到空中炮台先站定瞄准再点射，不要贪位移；关底重装机械 Boss 攻击前摇明显，看准动作滑铲穿过弹幕，再从侧面集中输出。\n\n" +
            "二、第 2 关（两条线不同）\n" +
            "1. 追击乔线：公路机器人追击战。Boss 挥手横扫时才是输出窗口，其余时间保持奔跑拉开距离；它吐出炸弹时从空隙穿过。\n" +
            "2. 救援研究所线：开场挂在飞机上，先跳开连续 6 枚导弹并打掉导弹里钻出的小兵，再进入研究所。关底机械方块 Boss 会叠起红块，用散弹或激光打掉红块，在左右两面墙之间来回攀墙输出，重复 5 至 6 轮即可过关。\n\n" +
            "三、第 3 关 垃圾场\n" +
            "摩托杂兵成群出现，建议切换「站定射姿」在原地用连射武器清理。Boss 门前的墙可以爬上去触发隐藏关（详见「分支选择与六个结局」）。\n\n" +
            "四、第 4 关 原始森林\n" +
            "恐龙与机械兵的混合关卡，注意地面突进和背后偷袭。关底 Omni Bot 追逐战：进入长通道后立刻跳上天花板，保持在它前方；它发射激光时滑铲或换向，等它停下露出发光核心时集中火力。\n\n" +
            "五、终盘通用技巧\n" +
            "1. 打大体型 Boss 优先用贯穿类武器（希娜 C、狼人 C）。\n" +
            "2. 打高机动 Boss 用追踪类武器（希娜 D、布朗尼 C / D）。\n" +
            "3. 血量少时先换掉不心疼的武器再冲，阵亡后只会掉落当前武器。\n" +
            "4. 每个 Boss 都有固定攻击循环：先观察一轮弹幕再出手，用滑铲穿过直线弹幕最稳妥。"
        }
      ];
    },

    reset: function() {
      if (!isBooted) return;
      Object.keys(rawButtons).forEach(function(k) { rawButtons[k] = false; });
      Object.keys(rawButtonsP2).forEach(function(k) { rawButtonsP2[k] = false; });
      holdBuffer.start = 0;
      holdBuffer.select = 0;
      holdBufferP2.start = 0;
      holdBufferP2.select = 0;
      weaponSeq = null;
      weaponSeqMask = 0;
      api.reset();
      runWarmupFrames();
      clearAudioRing();
      frameAccumulator = 0;
      lastTime = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    }
  };

  if (typeof window !== "undefined") {
    window.GGEMU_CORE = coreInstance;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = coreInstance;
  }
})();
