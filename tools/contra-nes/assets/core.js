// 魂斗罗初代 1988 NES 内核适配 (GGEMU_CORE for JSNES, v2.1 标准契约)
(function () {
  "use strict";

  var NES_W = 256;
  var NES_H = 240;
  var FPS = 60;
  var FRAME_MS = 1000 / FPS;
  var WARMUP_FRAMES = 280;

  var offscreenCanvas = null;
  var offscreenCtx = null;
  var imgData = null;
  var pixelBuf = null;

  function ensureCanvas() {
    if (offscreenCanvas) return;
    if (typeof document !== "undefined" && document.createElement) {
      offscreenCanvas = document.createElement("canvas");
      offscreenCanvas.width = NES_W;
      offscreenCanvas.height = NES_H;
      offscreenCtx = offscreenCanvas.getContext("2d", { alpha: false });
      imgData = offscreenCtx.createImageData(NES_W, NES_H);
      pixelBuf = new Uint32Array(imgData.data.buffer);
    }
  }

  var nes = null;
  var isBooted = false;
  var isPaused = false;
  var isMute = false;
  var speedMultiplier = 1;
  var turboTick = 0;
  var cachedBinaryRom = null;
  var hostCallbacks = null;

  // 通关攻略选项（默认全部关闭，保持原汁原味 3 人开局与单发步枪，支持随时双向关回原版）
  var guideOpts = {
    spread: false,
    lives: false,
    rapid: false
  };

  // 1P 按键与 8 帧轻触保持缓冲
  var rawButtons = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,
    b: false,
    ta: false,
    tb: false,
    select: false,
    start: false
  };
  var holdBuffer = { start: 0, select: 0 };

  // 2P 控制器状态跟踪 (双手柄独立)
  var startHoldFramesP2 = 0;
  var selectHoldFramesP2 = 0;
  var rawButtonsP2 = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,
    b: false,
    ta: false,
    tb: false,
    jump: false,
    select: false,
    start: false
  };

  // NES Controller 映射表
  // 0: A, 1: B, 2: Select, 3: Start, 4: Up, 5: Down, 6: Left, 7: Right
  var NES_BTN = {
    a: 0,
    b: 1,
    select: 2,
    start: 3,
    up: 4,
    down: 5,
    left: 6,
    right: 7
  };

  // 44100Hz 双声道环形缓冲区 + 四重硬件级静音锁
  var AUDIO_BUF_SIZE = 32768;
  var sampleBufL = new Float32Array(AUDIO_BUF_SIZE);
  var sampleBufR = new Float32Array(AUDIO_BUF_SIZE);
  var audioWritePtr = 0;
  var audioReadPtr = 0;
  var audioCtx = null;
  var audioScriptNode = null;
  var masterGain = null;
  var recDestNode = null;
  var audioCallbacks = 0;
  var audioSamples = 0;
  var audioPeak = 0;
  var audioPrimes = 0;
  var audioReadyFlag = false;
  var silentAudioEl = null;

  function audioAvailable() {
    return (audioWritePtr - Math.floor(audioReadPtr) + AUDIO_BUF_SIZE) & (AUDIO_BUF_SIZE - 1);
  }

  function clearAudioRing() {
    sampleBufL.fill(0);
    sampleBufR.fill(0);
    audioWritePtr = 0;
    audioReadPtr = 0;
  }

  function onAudioProcess(e) {
    audioCallbacks++;
    var outL = e.outputBuffer.getChannelData(0);
    var outR = e.outputBuffer.getChannelData(1);
    if (isMute) {
      outL.fill(0);
      outR.fill(0);
      return;
    }
    var rate = audioCtx && audioCtx.sampleRate ? audioCtx.sampleRate : 44100;
    var ratio = 44100 / rate;

    for (var i = 0; i < outL.length; i++) {
      if (audioAvailable() < 2) {
        outL[i] = 0;
        outR[i] = 0;
        continue;
      }
      var r = Math.floor(audioReadPtr);
      var frac = audioReadPtr - r;
      var nextR = (r + 1) & (AUDIO_BUF_SIZE - 1);
      var left = sampleBufL[r] + (sampleBufL[nextR] - sampleBufL[r]) * frac;
      var right = sampleBufR[r] + (sampleBufR[nextR] - sampleBufR[r]) * frac;
      outL[i] = left;
      outR[i] = right;
      if (left > audioPeak) audioPeak = left;
      if (-left > audioPeak) audioPeak = -left;
      audioReadPtr += ratio;
      if (audioReadPtr >= AUDIO_BUF_SIZE) {
        audioReadPtr -= AUDIO_BUF_SIZE;
      }
    }
  }

  function ensureSilentMediaElement() {
    if (isMute || silentAudioEl || typeof document === "undefined" || !document.createElement) return;
    try {
      var el = document.createElement("audio");
      el.setAttribute("playsinline", "");
      el.setAttribute("webkit-playsinline", "");
      el.loop = true;
      el.volume = 0.01;
      el.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
      el.style.display = "none";
      if (document.body && document.body.appendChild) {
        document.body.appendChild(el);
      }
      silentAudioEl = el;
    } catch (_) {}
  }

  function activateAudio(force) {
    if (isMute) return;
    var isForce = (force === true);
    if (!isForce && audioReadyFlag && audioCtx && audioCtx.state === "running" && audioScriptNode) {
      return;
    }
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}

    if (typeof window !== "undefined" && window.xhs && window.xhs.miniTool && (!audioReadyFlag || isForce)) {
      try {
        if (typeof window.xhs.miniTool.enableAudio === "function") {
          window.xhs.miniTool.enableAudio();
        }
      } catch (_) {}
    }

    ensureSilentMediaElement();
    if (silentAudioEl && typeof silentAudioEl.play === "function") {
      try {
        var pr = silentAudioEl.play();
        if (pr && typeof pr.catch === "function") pr.catch(function () {});
      } catch (_) {}
    }

    if (audioCtx && audioCtx.state === "closed") {
      audioCtx = null;
      audioScriptNode = null;
      masterGain = null;
    }

    if (!audioCtx && typeof window !== "undefined") {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        try {
          audioCtx = new AC({ sampleRate: 44100 });
        } catch (_) {
          audioCtx = new AC();
        }
      } catch (_) {
        audioCtx = null;
        return;
      }
    }

    if (audioCtx && (audioCtx.state === "suspended" || audioCtx.state === "interrupted")) {
      audioCtx.resume().catch(function () {});
    }

    // 播放 1 采样静音 BufferSource，激活移动端声卡通道
    if (audioCtx && audioPrimes < 5) {
      audioPrimes++;
      try {
        var dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || 44100);
        dummy.connect(audioCtx.destination);
        dummy.start(0);
      } catch (_) {}
    }

    if (audioCtx && !audioScriptNode) {
      try {
        masterGain = audioCtx.createGain();
        masterGain.gain.value = isMute ? 0 : 1;
        masterGain.connect(audioCtx.destination);

        audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
        audioScriptNode.onaudioprocess = onAudioProcess;
        audioScriptNode.connect(masterGain);
        if (recDestNode) {
          try { audioScriptNode.connect(recDestNode); } catch (_) {}
        }
        audioReadPtr = audioWritePtr;
        if (audioCtx.state === "running") audioReadyFlag = true;
      } catch (e) {
        console.warn("createScriptProcessor fail:", e);
      }
    }
    if (audioCtx && audioCtx.state === "running" && audioScriptNode) {
      audioReadyFlag = true;
    }
  }

  // 全手势及切回监听（静音状态下阻断唤醒）
  if (typeof document !== "undefined" && document.addEventListener) {
    ["touchstart", "touchend", "click", "keydown", "pointerdown", "mousedown"].forEach(function (evt) {
      document.addEventListener(evt, function () {
        if (!isMute) activateAudio();
      }, { capture: true, passive: true });
    });

    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible" && !isMute) {
        activateAudio(true);
      }
    });
  }

  function romStorageId() {
    var c = typeof window !== "undefined" ? window.GGEMU_CONFIG : null;
    return (c && (c.romId || c.title || c.gameId)) || "contra-nes";
  }

  function syncSlotsToBridge() {
    if (typeof window === "undefined" || !window.xhsBridge || typeof localStorage === "undefined") return;
    var rid = romStorageId();
    var keys = ["ggemu_slots_" + rid, "ggemu_slot_" + rid + "_1", "ggemu_slot_" + rid + "_2", "ggemu_slot_" + rid + "_3"];
    keys.forEach(function (k) {
      try {
        var raw = localStorage.getItem(k);
        if (!raw) return;
        var parsed = JSON.parse(raw);
        window.xhsBridge.setItem(k, parsed);
      } catch (_) {}
    });
  }

  var bridgeSyncTimer = null;
  function scheduleSyncSlotsToBridge() {
    if (typeof setTimeout !== "function") return;
    if (bridgeSyncTimer) clearTimeout(bridgeSyncTimer);
    bridgeSyncTimer = setTimeout(syncSlotsToBridge, 80);
  }

  function hydrateSlotsFromBridge() {
    if (typeof window === "undefined" || !window.xhsBridge || typeof localStorage === "undefined") return;
    if (typeof window.xhsBridge.getItemAsync !== "function") return;
    var rid = romStorageId();
    var keys = ["ggemu_slots_" + rid, "ggemu_slot_" + rid + "_1", "ggemu_slot_" + rid + "_2", "ggemu_slot_" + rid + "_3"];
    keys.forEach(function (k) {
      try {
        if (localStorage.getItem(k)) return;
        window.xhsBridge.getItemAsync(k, function (val) {
          if (val == null) return;
          try {
            if (!localStorage.getItem(k)) {
              localStorage.setItem(k, typeof val === "string" ? val : JSON.stringify(val));
            }
          } catch (_) {}
        });
      } catch (_) {}
    });
  }

  function decodeBase64ToBinary(b64) {
    if (!b64) return "";
    if (typeof b64 === "string" && b64.slice(0, 4) === "NES\x1a") return b64;
    return typeof atob === "function"
      ? atob(b64)
      : Buffer.from(b64, "base64").toString("binary");
  }

  function renderVideoFrame(buffer) {
    if (!buffer || !pixelBuf || !offscreenCtx || !imgData) return;
    for (var i = 0; i < NES_W * NES_H; i++) {
      pixelBuf[i] = 0xff000000 | buffer[i];
    }
    offscreenCtx.putImageData(imgData, 0, 0);
  }

  function handleAudioSample(left, right) {
    audioSamples++;
    if (isMute) return;
    var a = Math.abs(left) > Math.abs(right) ? Math.abs(left) : Math.abs(right);
    if (a > audioPeak) audioPeak = a;
    if (audioAvailable() > AUDIO_BUF_SIZE - 4096) return;
    sampleBufL[audioWritePtr] = left;
    sampleBufR[audioWritePtr] = right;
    audioWritePtr = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
  }

  // 关卡内应用通关攻略（仅在关卡游玩中 mem[0x0018] === 5 && mem[0x001D] === 1 时生效，双向可逆）
  function applyGuideNotes() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    var mem = nes.cpu.mem;
    if (mem[0x0018] !== 5 || mem[0x001D] !== 1) return;
    var isTwoP = mem[0x001F] === 1;
    if (guideOpts.lives) {
      if (mem[0x0032] < 29) mem[0x0032] = 29;
      if (isTwoP && mem[0x0033] < 29) mem[0x0033] = 29;
    }
    if (guideOpts.spread) {
      mem[0x00AA] = 3;
      if (isTwoP) mem[0x00AB] = 3;
    }
  }

  function warmupStartupFrames() {
    if (!nes) return;
    var cfg = (typeof window !== "undefined" && window.GGEMU_CONFIG) ? window.GGEMU_CONFIG : {};
    var n = typeof cfg.warmupFrames === "number" ? cfg.warmupFrames : WARMUP_FRAMES;
    for (var f = 0; f < n; f++) {
      nes.frame();
    }
    audioReadPtr = audioWritePtr;
  }

  function clearInputs() {
    for (var k in rawButtons) {
      if (Object.prototype.hasOwnProperty.call(rawButtons, k)) rawButtons[k] = false;
    }
    for (var k2 in rawButtonsP2) {
      if (Object.prototype.hasOwnProperty.call(rawButtonsP2, k2)) rawButtonsP2[k2] = false;
    }
    holdBuffer.start = 0;
    holdBuffer.select = 0;
    startHoldFramesP2 = 0;
    selectHoldFramesP2 = 0;
    if (nes && nes.controllers) {
      [1, 2].forEach(function (playerIndex) {
        var ctrl = nes.controllers[playerIndex];
        if (!ctrl) return;
        for (var btn in NES_BTN) {
          if (Object.prototype.hasOwnProperty.call(NES_BTN, btn)) {
            try { ctrl.buttonUp(NES_BTN[btn]); } catch (_) {}
          }
        }
      });
    }
  }

  // 精简即时存档：剔除每帧重建缓冲与只读 CHR/PRG 区
  function buildCompactSnapshot() {
    var full = nes.toJSON();
    if (full && full.ppu) {
      delete full.ppu.buffer;
      delete full.ppu.bgbuffer;
      delete full.ppu.pixrendered;
      delete full.ppu.vramMirrorTable;
      delete full.ppu.ptTile;
    }
    if (full && full.cpu && Array.isArray(full.cpu.mem) && full.cpu.mem.length > 0x0800) {
      full.cpu.mem = full.cpu.mem.slice(0, 0x0800);
    }
    return full;
  }

  function expandSnapshot(st) {
    if (!st || !st.ppu || !st.cpu) return st;
    var ppu = st.ppu;
    if (!ppu.buffer) ppu.buffer = new Array(NES_W * NES_H).fill(0);
    if (!ppu.bgbuffer) ppu.bgbuffer = new Array(NES_W * NES_H).fill(0);
    if (!ppu.pixrendered) ppu.pixrendered = new Array(NES_W * NES_H).fill(0);
    if (!ppu.vramMirrorTable && nes.ppu && nes.ppu.vramMirrorTable) {
      ppu.vramMirrorTable = Array.from(nes.ppu.vramMirrorTable);
    }
    if (!ppu.ptTile && nes.ppu && nes.ppu.ptTile) {
      ppu.ptTile = nes.ppu.ptTile.map(function (t) { return t.toJSON(); });
    }
    if (Array.isArray(st.cpu.mem) && st.cpu.mem.length < 65536 && nes.cpu && nes.cpu.mem) {
      var fullMem = Array.from(nes.cpu.mem);
      for (var i = 0; i < st.cpu.mem.length; i++) {
        fullMem[i] = st.cpu.mem[i];
      }
      st.cpu.mem = fullMem;
    }
    return st;
  }

  // 全局键盘映射（不创建文本框，不劫持焦点）
  var KEY_MAP = {
    KeyW: "up", ArrowUp: "up",
    KeyS: "down", ArrowDown: "down",
    KeyA: "left", ArrowLeft: "left",
    KeyD: "right", ArrowRight: "right",
    KeyJ: "b", KeyK: "a",
    KeyU: "tb", KeyI: "ta",
    ShiftLeft: "select", ShiftRight: "select",
    Enter: "start"
  };

  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("keydown", function (e) {
      var btn = KEY_MAP[e.code];
      if (btn) {
        rawButtons[btn] = true;
        if (btn === "start" || btn === "select") holdBuffer[btn] = 8;
        if (!isMute) activateAudio();
        if (e.preventDefault) e.preventDefault();
      }
    });
    window.addEventListener("keyup", function (e) {
      var btn = KEY_MAP[e.code];
      if (btn) {
        rawButtons[btn] = false;
        if (e.preventDefault) e.preventDefault();
      }
    });
  }

  var CAPSULES = [
    { id: "select", label: "选择" },
    { id: "start", label: "开始" }
  ];

  // 右侧钻石四键：下 B 开火、右 A 跳跃、上 X 连发射击、左 Y 连发跳跃
  var ACTIONS = [
    { id: "b", label: "开火", key: "Y" },
    { id: "a", label: "跳跃", key: "B" },
    { id: "tb", label: "连发", key: "X" },
    { id: "ta", label: "连跳", key: "A" }
  ];

  var lastTime = 0;
  var accumulator = 0;
  var fpsFrames = 0;
  var lastFpsTime = 0;

  var core = {
    id: "contra-nes",
    name: "魂斗罗初代 1988",
    pad: {
      stick: true,
      layout: "diamond",
      layoutConfig: {
        screenInset: 20,
        bezelInset: 10,
        bezelAbove: 46,
        band: 44,
        topPad: 14
      },
      actions: ACTIONS,
      geom: { rf: 0.68, dd: 1.63, hit: 10 },
      capsules: CAPSULES
    },

    video: function () {
      return { w: NES_W, h: NES_H };
    },

    source: function () {
      ensureCanvas();
      return offscreenCanvas;
    },

    ensureFocus: function () {
      if (typeof window !== "undefined" && typeof window.focus === "function") {
        try { window.focus(); } catch (_) {}
      }
    },

    boot: function (romBase64, host) {
      try {
        if (host) hostCallbacks = host;
        ensureCanvas();
        if (!isMute) activateAudio();
        var mod = (typeof window !== "undefined" && window.NES_MODULE)
          ? window.NES_MODULE
          : (typeof NES_MODULE !== "undefined" ? NES_MODULE : null);
        var NESClass = mod ? (mod.NES || (mod.default && (mod.default.NES || mod.default))) : null;
        if (!NESClass) {
          throw new Error("JSNES 内核未就绪 (NES_MODULE missing)");
        }

        nes = new NESClass({
          onFrame: renderVideoFrame,
          onAudioSample: handleAudioSample,
          sampleRate: 44100
        });

        var romStr = (typeof romBase64 === "string" && romBase64)
          ? romBase64
          : (typeof window !== "undefined" ? (window.CONTRA_ROM_BASE64 || window.ROM_DATA || "") : "");
        cachedBinaryRom = decodeBase64ToBinary(romStr);
        if (!cachedBinaryRom || cachedBinaryRom.length < 1000) {
          throw new Error("ROM 数据异常或缺失");
        }

        nes.loadROM(cachedBinaryRom);
        isBooted = true;
        lastTime = 0;
        accumulator = 0;
        clearInputs();
        clearAudioRing();
        warmupStartupFrames();
        hydrateSlotsFromBridge();

        if (hostCallbacks && typeof hostCallbacks.onReady === "function") {
          hostCallbacks.onReady();
        }
      } catch (err) {
        console.error("Contra boot failed:", err);
        if (hostCallbacks && typeof hostCallbacks.toast === "function") {
          hostCallbacks.toast("游戏启动失败：" + (err && err.message ? err.message : err));
        }
      }
    },

    reset: function () {
      try {
        if (!nes || !cachedBinaryRom) {
          var romFallback = (typeof window !== "undefined") ? (window.CONTRA_ROM_BASE64 || window.ROM_DATA || "") : "";
          this.boot(romFallback, hostCallbacks);
          return;
        }
        nes.loadROM(cachedBinaryRom);
        lastTime = 0;
        accumulator = 0;
        clearInputs();
        clearAudioRing();
        warmupStartupFrames();
        applyGuideNotes();
        if (!isMute) activateAudio();
      } catch (err) {
        console.error("复位异常:", err);
      }
    },

    tick: function () {
      if (!isBooted || isPaused || !nes) return;
      var isHeadless = typeof navigator !== "undefined" &&
        (navigator.webdriver || (typeof window !== "undefined" && !window.chrome) || /HeadlessChrome/.test(navigator.userAgent || ""));
      if (typeof document !== "undefined" && document.hidden && !isHeadless) {
        lastTime = 0;
        accumulator = 0;
        return;
      }

      var now = (typeof performance !== "undefined") ? performance.now() : Date.now();
      if (!lastTime) {
        lastTime = now;
        lastFpsTime = now;
        return;
      }

      var dt = Math.min(now - lastTime, 250) * speedMultiplier;
      lastTime = now;
      accumulator += dt;
      turboTick++;

      if (startHoldFramesP2 > 0) startHoldFramesP2--;
      if (selectHoldFramesP2 > 0) selectHoldFramesP2--;

      var isSel = rawButtons.select || (holdBuffer.select > 0);
      var isSt = rawButtons.start || (holdBuffer.start > 0);
      if (holdBuffer.select > 0) holdBuffer.select--;
      if (holdBuffer.start > 0) holdBuffer.start--;

      var effectiveStart = isSt || rawButtonsP2.start || (startHoldFramesP2 > 0);
      var effectiveSelect = isSel || rawButtonsP2.select || (selectHoldFramesP2 > 0);
      var effectiveStartP2 = rawButtonsP2.start || (startHoldFramesP2 > 0);
      var effectiveSelectP2 = rawButtonsP2.select || (selectHoldFramesP2 > 0);

      var setBtn = function (playerIndex, btnIndex, isDown) {
        if (isDown) nes.buttonDown(playerIndex, btnIndex);
        else nes.buttonUp(playerIndex, btnIndex);
      };

      // 1P 控制器同步
      setBtn(1, NES_BTN.up, rawButtons.up);
      setBtn(1, NES_BTN.down, rawButtons.down);
      setBtn(1, NES_BTN.left, rawButtons.left);
      setBtn(1, NES_BTN.right, rawButtons.right);
      setBtn(1, NES_BTN.select, effectiveSelect);
      setBtn(1, NES_BTN.start, effectiveStart);

      var isADown = rawButtons.a || (rawButtons.ta && (turboTick % 4 < 2));
      setBtn(1, NES_BTN.a, isADown);

      var bRapid = rawButtons.tb || (guideOpts.rapid && rawButtons.b);
      var isBDown = (rawButtons.b && !guideOpts.rapid) || (bRapid && (turboTick % 4 < 2));
      setBtn(1, NES_BTN.b, isBDown);

      // 2P 控制器同步
      setBtn(2, NES_BTN.up, rawButtonsP2.up);
      setBtn(2, NES_BTN.down, rawButtonsP2.down);
      setBtn(2, NES_BTN.left, rawButtonsP2.left);
      setBtn(2, NES_BTN.right, rawButtonsP2.right);
      setBtn(2, NES_BTN.select, effectiveSelectP2);
      setBtn(2, NES_BTN.start, effectiveStartP2);

      var isADownP2 = rawButtonsP2.a || ((rawButtonsP2.ta || rawButtonsP2.y) && (turboTick % 4 < 2));
      setBtn(2, NES_BTN.a, isADownP2);

      var bRapidP2 = rawButtonsP2.tb || rawButtonsP2.x || (guideOpts.rapid && rawButtonsP2.b);
      var isBDownP2 = (rawButtonsP2.b && !guideOpts.rapid) || (bRapidP2 && (turboTick % 4 < 2));
      setBtn(2, NES_BTN.b, isBDownP2);

      var stepCount = 0;
      var maxSteps = 4 * speedMultiplier;
      while (accumulator >= FRAME_MS && stepCount < maxSteps) {
        accumulator -= FRAME_MS;
        applyGuideNotes();
        nes.frame();
        fpsFrames++;
        stepCount++;
      }

      if (accumulator >= FRAME_MS) {
        accumulator = 0;
      }

      if (now - lastFpsTime >= 1000) {
        if (typeof window !== "undefined") {
          window.__contraFps = Math.round((fpsFrames * 1000) / (now - lastFpsTime));
        }
        fpsFrames = 0;
        lastFpsTime = now;
      }
    },

    setButton: function (btn, pressed, player) {
      if (!btn) return;
      var rawStr = String(btn);
      var isP2 = (player === 2 || rawStr.indexOf("p2_") === 0);
      var b = rawStr.toLowerCase().replace(/^btn-/, "").replace(/^p[12]_/, "");
      var target = isP2 ? rawButtonsP2 : rawButtons;
      var down = !!pressed;

      if (b === "up") target.up = down;
      else if (b === "down") target.down = down;
      else if (b === "left") target.left = down;
      else if (b === "right") target.right = down;
      else if (b === "a") target.a = down;
      else if (b === "b") target.b = down;
      else if (b === "ta" || b === "y") target.ta = down;
      else if (b === "tb" || b === "x") target.tb = down;
      else if (b === "jump") target.jump = down;
      else if (b === "start") {
        target.start = down;
        if (down) {
          if (isP2) startHoldFramesP2 = 8;
          else holdBuffer.start = 8;
        }
      } else if (b === "select") {
        target.select = down;
        if (down) {
          if (isP2) selectHoldFramesP2 = 8;
          else holdBuffer.select = 8;
        }
      }

      if (down && !isMute) activateAudio();
    },

    setPlayerMode: function (m) {
      var mode = Number(m) === 2 ? 2 : 1;
      if (nes && nes.cpu && nes.cpu.mem) {
        try {
          if (nes.cpu.mem[0x0018] !== 5 && nes.cpu.mem[0x001D] === 0) {
            nes.cpu.mem[0x001F] = (mode === 2 ? 1 : 0);
          } else if (mode === 2) {
            this.reset();
            if (nes.cpu && nes.cpu.mem) {
              nes.cpu.mem[0x001F] = 1;
            }
          }
        } catch (_) {}
      }
      return mode;
    },

    setPaused: function (paused) {
      isPaused = !!paused;
      if (isPaused) {
        lastTime = 0;
        accumulator = 0;
      }
    },

    isPaused: function () {
      return isPaused;
    },

    setSpeed: function (mul) {
      speedMultiplier = Math.max(1, Math.min(mul || 1, 5));
    },

    setSpeedMultiplier: function (mul) {
      this.setSpeed(mul);
    },

    getSpeed: function () {
      return speedMultiplier;
    },

    setMuted: function (muted) {
      isMute = !!muted;
      if (masterGain) masterGain.gain.value = isMute ? 0 : 1;
      if (isMute) {
        clearAudioRing();
        if (silentAudioEl && typeof silentAudioEl.pause === "function") {
          try { silentAudioEl.pause(); } catch (_) {}
        }
      } else {
        activateAudio(true);
      }
      return isMute;
    },

    setMute: function (muted) { return this.setMuted(muted); },
    isMuted: function () { return isMute; },
    isMute: function () { return isMute; },
    toggleMute: function () { return this.setMuted(!isMute); },

    saveState: function () {
      if (!nes) throw new Error("游戏未运行");
      return nes.toJSON();
    },

    loadState: function (state) {
      if (!nes) throw new Error("游戏未运行");
      if (!state) throw new Error("存档格式不兼容");
      nes.fromJSON(expandSnapshot(state));
    },

    exportState: function () {
      if (!nes) throw new Error("游戏未运行");
      scheduleSyncSlotsToBridge();
      var payload = JSON.stringify({
        v: 2,
        sys: "contra-nes",
        t: Date.now(),
        state: buildCompactSnapshot()
      });
      if (typeof window !== "undefined" && window.LZString && typeof window.LZString.compressToBase64 === "function") {
        return window.LZString.compressToBase64(payload);
      }
      return payload;
    },

    importState: function (stateStr) {
      if (!nes) throw new Error("游戏未运行");
      var raw = stateStr;
      if (typeof stateStr === "string" && typeof window !== "undefined" && window.LZString && typeof window.LZString.decompressFromBase64 === "function") {
        if (stateStr.charAt(0) !== "{") {
          try {
            var dec = window.LZString.decompressFromBase64(stateStr);
            if (dec) raw = dec;
          } catch (_) {}
        }
      }
      var obj = typeof raw === "string" ? JSON.parse(raw) : raw;
      if (!obj || obj.sys !== "contra-nes" || !obj.state) {
        throw new Error("存档格式不兼容");
      }
      nes.fromJSON(expandSnapshot(obj.state));
      lastTime = 0;
      accumulator = 0;
      clearInputs();
      clearAudioRing();
      applyGuideNotes();
      if (!isMute) activateAudio();
      return true;
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,

    connectRecordingAudio: function (destNode) {
      activateAudio();
      if (!audioCtx) return null;
      if (audioCtx.state === "suspended" || audioCtx.state === "interrupted") {
        audioCtx.resume().catch(function () {});
      }
      if (!audioScriptNode) {
        try {
          masterGain = audioCtx.createGain();
          masterGain.gain.value = isMute ? 0 : 1;
          masterGain.connect(audioCtx.destination);
          audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
          audioScriptNode.onaudioprocess = onAudioProcess;
          audioScriptNode.connect(masterGain);
          audioReadPtr = audioWritePtr;
        } catch (e) {
          console.warn("createScriptProcessor fail:", e);
        }
      }
      if (destNode) {
        recDestNode = destNode;
        if (audioScriptNode) {
          try { audioScriptNode.connect(destNode); } catch (_) {}
        }
        return null;
      }
      if (!audioScriptNode || typeof audioCtx.createMediaStreamDestination !== "function") {
        return null;
      }
      try {
        if (!core._recDest) {
          core._recDest = audioCtx.createMediaStreamDestination();
          audioScriptNode.connect(core._recDest);
        }
        var tracks = core._recDest.stream.getAudioTracks();
        return tracks && tracks.length ? tracks[0] : null;
      } catch (err) {
        console.error("接入录制音轨失败:", err);
        return null;
      }
    },

    getAudioNode: function () {
      return this.connectRecordingAudio();
    },

    getCheats: function () {
      return [
        { id: "spread", name: "S 散弹装备", desc: "关卡中配备经典扇形散弹枪，可随时关回单发步枪", active: !!guideOpts.spread },
        { id: "lives", name: "红隼后备援军", desc: "关卡中保持充足后备队员，可随时关回原版三人开局", active: !!guideOpts.lives },
        { id: "rapid", name: "自动连发扳机", desc: "按住 B 键自动连发射击，关闭恢复原版点射手感", active: !!guideOpts.rapid }
      ];
    },

    setCheat: function (id, active) {
      var on = !!active;
      if (id === "all") {
        guideOpts.spread = on;
        guideOpts.lives = on;
        guideOpts.rapid = on;
      } else if (Object.prototype.hasOwnProperty.call(guideOpts, id)) {
        guideOpts[id] = on;
      } else {
        return;
      }

      if (on) {
        applyGuideNotes();
      } else if (nes && nes.cpu && nes.cpu.mem) {
        var mem = nes.cpu.mem;
        if (mem[0x0018] === 5 && mem[0x001D] === 1) {
          if (id === "all" || id === "spread") {
            mem[0x00AA] = 0;
            if (mem[0x001F] === 1) mem[0x00AB] = 0;
          }
          if (id === "all" || id === "lives") {
            if (mem[0x0032] > 2) mem[0x0032] = 2;
            if (mem[0x001F] === 1 && mem[0x0033] > 2) mem[0x0033] = 2;
          }
        }
      }
    }
  };

  if (typeof window !== "undefined") {
    window.GGEMU_CORE = core;
    window.__contraDebug = {
      nes: function () { return nes; },
      diag: function () {
        var mem = nes && nes.cpu && nes.cpu.mem;
        return {
          mode: mem ? mem[0x0018] : null,
          inStage: mem ? (mem[0x0018] === 5 && mem[0x001D] === 1) : false,
          lives1P: mem ? mem[0x0032] : null,
          lives2P: mem ? mem[0x0033] : null,
          weapon1P: mem ? mem[0x00AA] : null,
          guides: {
            spread: guideOpts.spread,
            lives: guideOpts.lives,
            rapid: guideOpts.rapid
          },
          audio: audioCtx ? audioCtx.state : "none",
          audioCallbacks: audioCallbacks,
          audioSamples: audioSamples,
          audioPeak: Math.round(audioPeak * 1000) / 1000
        };
      }
    };
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = core;
  }
})();
