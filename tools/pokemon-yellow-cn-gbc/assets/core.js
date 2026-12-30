// 宝可梦黄中文版 (Pokemon Yellow CHS GBC) 核心适配器 (GGEMU_CORE)
// 遵循 AGENTS.md 规范：三款可选新掌机外壳 + 32768 环形缓冲区音频 + 59s 立体声录屏分流 + 纯内存复位 + 四重静音锁
(function() {
  "use strict";

  var GB_W = 160;
  var GB_H = 144;
  var FPS = 59.7275;
  var FRAME_MS = 1000 / FPS;

  var offscreenCanvas = null;
  var offscreenCtx = null;

  function getSrgbCtx(c) {
    if (!c || !c.getContext) return null;
    try { return c.getContext("2d", { colorSpace: "srgb" }) || c.getContext("2d"); } catch (_) { return c.getContext("2d"); }
  }

  if (typeof document !== "undefined" && document.createElement) {
    offscreenCanvas = document.createElement("canvas");
    offscreenCanvas.width = GB_W;
    offscreenCanvas.height = GB_H;
    offscreenCtx = getSrgbCtx(offscreenCanvas);
  }

  var gb = null;
  var isBooted = false;
  var isPaused = false;
  var isMute = false;
  var speedMultiplier = 1;
  var binaryRomStr = "";

  var startHoldFrames = 0;
  var selectHoldFrames = 0;

  var rawButtons = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,
    b: false,
    select: false,
    start: false
  };

  // Game Boy Joypad: 0: Right, 1: Left, 2: Up, 3: Down, 4: A, 5: B, 6: Select, 7: Start
  var GB_KEYS = {
    right: 0,
    left: 1,
    up: 2,
    down: 3,
    a: 4,
    b: 5,
    x: 4,
    y: 5,
    l: 6,
    r: 7,
    select: 6,
    start: 7
  };

  // 32768 环形缓冲区音频架构
  var AUDIO_BUF_SIZE = 32768;
  var sampleBufL = new Float32Array(AUDIO_BUF_SIZE);
  var sampleBufR = new Float32Array(AUDIO_BUF_SIZE);
  var audioWritePtr = 0;
  var audioReadPtr = 0;
  var audioPriming = true;
  var audioRateAdjust = 1.0;
  var audioLpL = 0;
  var audioLpR = 0;
  var audioLpAlpha = 1;
  var audioLastOutL = 0;
  var audioLastOutR = 0;

  var audioCtx = null;
  var audioScriptNode = null;
  var audioMasterGain = null;
  var recDestNode = null;
  var audioPrimes = 0;

  function __ggBindInitSound(inst) {
    if (!inst) return;
    inst.initSound = function() {
      this.audioResamplerFirstPassFactor = Math.max(Math.min(Math.floor(this.clocksPerSecond / 44100), Math.floor(0xFFFF / 0x1E0)), 1);
      this.downSampleInputDivider = 1 / (this.audioResamplerFirstPassFactor * 0xF0);
      this.audioHandle = {
        writeAudioNoCallback: function(buffer) { if (typeof pushAudioSamples === 'function') pushAudioSamples(buffer); },
        // 固定返回 16384 (> gb.bufferContainAmount=8192)，杜绝 audioUnderrunAdjustment 触发 3 倍 CPU 过载
        remainingBuffer: function() { return 16384; },
        changeVolume: function() {},
        register: function() {},
        unregister: function() {}
      };
      this.initAudioBuffer();
    };
  }

  function pushAudioSamples(interleaved) {
    if (isMute || !interleaved) return;
    var len = interleaved.length;
    var mask = AUDIO_BUF_SIZE - 1;
    var rInt = audioReadPtr | 0;
    for (var i = 0; i < len; i += 2) {
      var nextW = (audioWritePtr + 1) & mask;
      if (nextW === rInt) {
        // 缓冲满时推进读指针丢弃最旧样本，防止覆盖撕裂
        rInt = (rInt + 1) & mask;
        audioReadPtr = rInt;
      }
      sampleBufL[audioWritePtr] = interleaved[i];
      sampleBufR[audioWritePtr] = interleaved[i + 1] !== undefined ? interleaved[i + 1] : interleaved[i];
      audioWritePtr = nextW;
    }
  }

  function audioAvailable() {
    return (audioWritePtr - (audioReadPtr | 0)) & (AUDIO_BUF_SIZE - 1);
  }

  function onAudioProcess(e) {
    var outL = e.outputBuffer.getChannelData(0);
    var outR = e.outputBuffer.getChannelData(1);
    var count = outL.length;
    var mask = AUDIO_BUF_SIZE - 1;

    if (isMute || !isBooted) {
      outL.fill(0);
      outR.fill(0);
      audioLpL = 0;
      audioLpR = 0;
      audioLastOutL = 0;
      audioLastOutR = 0;
      audioPriming = true;
      return;
    }

    var ctxRate = (audioCtx && audioCtx.sampleRate) ? audioCtx.sampleRate : 44100;
    var nativeRate = (gb && gb.clocksPerSecond && gb.audioResamplerFirstPassFactor)
      ? (gb.clocksPerSecond / gb.audioResamplerFirstPassFactor)
      : 44150.57;
    var baseRatio = nativeRate / ctxRate;
    var need = count * baseRatio;
    var targetAvail = Math.round(need * 2.2);
    var maxAvail = Math.max(16384, Math.round(need * 6));
    var avail = audioAvailable();
    var lastL = audioLastOutL;
    var lastR = audioLastOutR;
    var i;

    if (audioPriming) {
      if (avail < Math.round(need * 1.4)) {
        for (i = 0; i < count; i++) {
          lastL *= 0.96;
          lastR *= 0.96;
          outL[i] = lastL;
          outR[i] = lastR;
        }
        audioLpL = lastL;
        audioLpR = lastR;
        audioLastOutL = lastL;
        audioLastOutR = lastR;
        return;
      }
      audioPriming = false;
    }

    if (avail > maxAvail) {
      audioReadPtr = (audioWritePtr - targetAvail) & mask;
      avail = targetAvail;
    }

    // 自适应 PLL 速率微调：44.1kHz/48kHz 与轻度掉帧下保持零欠载不断音
    var err = (avail - targetAvail) / Math.max(targetAvail, 1);
    var targetAdjust = (avail < need * 1.15)
      ? Math.max(0.70, (avail * 0.82) / Math.max(need, 1))
      : Math.max(0.78, Math.min(1.08, 1.0 + err * 0.16));
    audioRateAdjust = audioRateAdjust * 0.72 + targetAdjust * 0.28;
    var step = baseRatio * audioRateAdjust;

    var startIdx = audioReadPtr | 0;
    var consumed = audioReadPtr - startIdx;
    if (consumed < 0) consumed = 0;
    var lpL = audioLpL;
    var lpR = audioLpR;
    var alpha = audioLpAlpha;

    for (i = 0; i < count; i++) {
      var relIdx = consumed | 0;
      if (relIdx >= avail - 1) {
        break;
      }
      var i0 = (startIdx + relIdx) & mask;
      var i1 = (i0 + 1) & mask;
      var frac = consumed - relIdx;
      var rawL = sampleBufL[i0] + (sampleBufL[i1] - sampleBufL[i0]) * frac;
      var rawR = sampleBufR[i0] + (sampleBufR[i1] - sampleBufR[i0]) * frac;
      lpL += alpha * (rawL - lpL);
      lpR += alpha * (rawR - lpR);
      lastL = lpL;
      lastR = lpR;
      outL[i] = lastL;
      outR[i] = lastR;
      consumed += step;
    }
    for (; i < count; i++) {
      lastL *= 0.96;
      lastR *= 0.96;
      outL[i] = lastL;
      outR[i] = lastR;
    }
    var nextPtr = startIdx + consumed;
    while (nextPtr >= AUDIO_BUF_SIZE) nextPtr -= AUDIO_BUF_SIZE;
    audioReadPtr = nextPtr;
    audioLpL = lastL;
    audioLpR = lastR;
    audioLastOutL = lastL;
    audioLastOutR = lastR;
  }

  function initAudioContext() {
    if (audioCtx) return;
    var AC = typeof window !== "undefined" ? (window.AudioContext || window.webkitAudioContext) : null;
    if (!AC) return;

    try {
      // 直接使用系统默认采样率，避免 iOS 强指定 44100Hz 引发异常或二次劣化重采样
      audioCtx = new AC();
      var ctxRate = audioCtx.sampleRate || 48000;
      var rc = 1 / (2 * Math.PI * 9500);
      var dt = 1 / ctxRate;
      audioLpAlpha = dt / (rc + dt);

      if (audioCtx.createScriptProcessor) {
        audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
      } else if (audioCtx.createJavaScriptNode) {
        audioScriptNode = audioCtx.createJavaScriptNode(2048, 0, 2);
      }

      if (audioCtx.createGain) {
        audioMasterGain = audioCtx.createGain();
        audioMasterGain.gain.value = isMute ? 0 : 1;
      }

      if (audioScriptNode) {
        audioScriptNode.onaudioprocess = onAudioProcess;
        if (audioMasterGain) {
          audioScriptNode.connect(audioMasterGain);
          audioMasterGain.connect(audioCtx.destination);
        } else {
          audioScriptNode.connect(audioCtx.destination);
        }
      }
    } catch (e) {
      console.warn("[GB AUDIO] initAudioContext failed:", e);
    }
  }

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

    initAudioContext();

    if (audioMasterGain) {
      audioMasterGain.gain.value = isMute ? 0 : 1;
    }

    if (audioCtx && (audioCtx.state === "suspended" || audioCtx.state === "interrupted")) {
      audioCtx.resume().catch(function() {});
    }

    if (audioCtx && audioPrimes < 5) {
      audioPrimes++;
      try {
        var dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || 44100);
        dummy.connect(audioCtx.destination);
        dummy.start(0);
      } catch (_) {}
    }
  }

  function connectRecordingAudio() {
    activateAudio();
    if (!audioCtx) initAudioContext();
    if (!audioCtx) return null;

    try {
      if (!recDestNode && typeof audioCtx.createMediaStreamDestination === "function") {
        recDestNode = audioCtx.createMediaStreamDestination();
        if (audioScriptNode) {
          audioScriptNode.connect(recDestNode);
        }
      }
      if (recDestNode && recDestNode.stream) {
        var tracks = recDestNode.stream.getAudioTracks();
        if (tracks && tracks.length > 0) {
          return tracks[0];
        }
      }
    } catch (err) {
      console.warn("[GB AUDIO] connectRecordingAudio error:", err);
    }
    return null;
  }

  function audioDiag() {
    return {
      audioCtxState: audioCtx ? audioCtx.state : "none",
      sampleRate: audioCtx ? audioCtx.sampleRate : 0,
      audioPrimes: audioPrimes,
      writePtr: audioWritePtr,
      readPtr: audioReadPtr,
      isMute: isMute,
      available: audioAvailable()
    };
  }

  function toBinaryString(data) {
    if (!data) return "";
    if (typeof data === "string") return data;
    var u8 = null;
    if (data instanceof Uint8Array) {
      u8 = data;
    } else if (data && data.buffer instanceof ArrayBuffer) {
      u8 = new Uint8Array(data.buffer);
    } else if (data instanceof ArrayBuffer) {
      u8 = new Uint8Array(data);
    }
    if (u8) {
      var str = "";
      var CHUNK = 0x8000;
      for (var i = 0; i < u8.length; i += CHUNK) {
        str += String.fromCharCode.apply(null, u8.subarray(i, i + CHUNK));
      }
      return str;
    }
    return "";
  }

  var SRAM_KEY = "ggemu_sram_pokemon_yellow_cn_gbc";
  var lastSramSig = "";
  var sramCheckCounter = 0;

  function calcSramSig(arr) {
    if (!arr || !arr.length) return "";
    var sum = 0;
    for (var i = 0; i < arr.length; i += 7) {
      sum = (sum * 31 + (arr[i] & 0xFF)) | 0;
    }
    return arr.length + ":" + sum;
  }

  function loadSRAM() {
    try {
      if (typeof localStorage === "undefined") return [];
      var raw = localStorage.getItem(SRAM_KEY);
      if (!raw) return [];
      var json = raw;
      if (raw.charAt(0) !== "[" && typeof window !== "undefined" && window.LZString && typeof window.LZString.decompressFromBase64 === "function") {
        var decomp = window.LZString.decompressFromBase64(raw);
        if (decomp) json = decomp;
      }
      var arr = JSON.parse(json);
      if (Array.isArray(arr) && arr.length > 0) {
        lastSramSig = calcSramSig(arr);
        return arr;
      }
    } catch (_) {}
    return [];
  }

  function saveSRAM(force) {
    if (!gb || typeof gb.saveSRAMState !== "function" || typeof localStorage === "undefined") return;
    try {
      var sram = gb.saveSRAMState();
      if (!Array.isArray(sram) || sram.length === 0) return;
      var sig = calcSramSig(sram);
      if (!force && sig === lastSramSig) return;
      lastSramSig = sig;
      var json = JSON.stringify(sram);
      var out = (typeof window !== "undefined" && window.LZString && typeof window.LZString.compressToBase64 === "function")
        ? window.LZString.compressToBase64(json)
        : json;
      localStorage.setItem(SRAM_KEY, out);
    } catch (_) {}
  }

  function warmupTitle() {
    // 步进直达全彩中文皮卡丘标题画面
    for (var i = 1; i <= 700; i++) {
      if (i >= 180 && i < 200) gb.JoyPadEvent(7, true);
      else gb.JoyPadEvent(7, false);
      if (i > 400 && (i % 60 < 15)) gb.JoyPadEvent(4, true);
      else gb.JoyPadEvent(4, false);
      gb.run();
      gb.run();
    }
    gb.JoyPadEvent(4, false);
    gb.JoyPadEvent(7, false);
    audioReadPtr = audioWritePtr;
  }

  function bindAudioHandle() {
    gb.audioHandle = {
      writeAudioNoCallback: function(buffer) {
        pushAudioSamples(buffer);
      },
      // 固定返回 16384，防止读档重绑后触发 3 倍周期拉升
      remainingBuffer: function() {
        return 16384;
      },
      changeVolume: function() {},
      register: function() {},
      unregister: function() {}
    };
  }

  function boot(romInput, host) {
    if (isBooted && gb) {
      if (host && typeof host.onReady === "function") host.onReady();
      return;
    }

    var src = romInput || (typeof window !== "undefined" ? (window.ROM_BUFFER || window.ROM_DATA) : null);
    binaryRomStr = toBinaryString(src);

    if (!offscreenCanvas && typeof document !== "undefined" && document.createElement) {
      offscreenCanvas = document.createElement("canvas");
      offscreenCanvas.width = GB_W;
      offscreenCanvas.height = GB_H;
      offscreenCtx = offscreenCanvas.getContext("2d");
    }

    var GameBoyCoreClass = (typeof window !== "undefined" && window.GameBoyCore) ? window.GameBoyCore : null;
    if (!GameBoyCoreClass) {
      console.error("[GB CORE] GameBoyCore class not found!");
      return;
    }

    if (typeof window !== "undefined" && window.gbSettings) {
      window.gbSettings[1] = false;
      window.gbSettings[4] = true;
      // 精确对齐 GBC 59.7275Hz：每帧 2 次 gb.run() = 70224 周期
      window.gbSettings[6] = 1000 / (59.7275 * 2);
    }

    try {
      gb = new GameBoyCoreClass(offscreenCanvas, binaryRomStr);
      gb.openMBC = loadSRAM;
      __ggBindInitSound(gb);
      gb.start();

      if (typeof window !== "undefined" && window.gbSettings) {
        window.gbSettings[0] = true;
      }

      bindAudioHandle();
      gb.stopEmulator &= 1;
      warmupTitle();
      audioReadPtr = audioWritePtr;
      audioPriming = true;

      isBooted = true;
      console.log("[GB CORE] 宝可梦黄中文版 GBC 模拟内核加载就绪");

      if (host && typeof host.onReady === "function") {
        host.onReady();
      }
    } catch (e) {
      console.error("[GB CORE] 启动失败:", e);
    }
  }

  function reset() {
    if (!binaryRomStr) return;
    try {
      var GameBoyCoreClass = (typeof window !== "undefined" && window.GameBoyCore) ? window.GameBoyCore : null;
      if (!GameBoyCoreClass) return;

      if (typeof window !== "undefined" && window.gbSettings) {
        window.gbSettings[1] = false;
        window.gbSettings[4] = true;
        window.gbSettings[0] = !isMute;
        window.gbSettings[6] = 1000 / (59.7275 * 2);
      }

      gb = new GameBoyCoreClass(offscreenCanvas, binaryRomStr);
      gb.openMBC = loadSRAM;
      __ggBindInitSound(gb);
      gb.start();
      bindAudioHandle();
      gb.stopEmulator &= 1;

      startHoldFrames = 0;
      selectHoldFrames = 0;
      for (var k in rawButtons) rawButtons[k] = false;

      warmupTitle();
      audioReadPtr = audioWritePtr;
      audioPriming = true;
      activateAudio();
      console.log("[GB CORE] 纯内存复位成功");
    } catch (e) {
      console.error("[GB CORE] reset 失败:", e);
    }
  }

  var lastTime = 0;
  var accumulator = 0;

  function tick() {
    if (!isBooted || !gb || isPaused) return;

    var now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!lastTime) lastTime = now;

    var dt = Math.min(now - lastTime, 120) * speedMultiplier;
    lastTime = now;
    accumulator += dt;
    if (accumulator > FRAME_MS * 2 * speedMultiplier) {
      accumulator = FRAME_MS * 2 * speedMultiplier;
    }

    var maxSteps = Math.max(1, Math.min(2 * speedMultiplier, 4));
    var steps = 0;

    while (accumulator >= FRAME_MS && steps < maxSteps) {
      if (startHoldFrames > 0) {
        gb.JoyPadEvent(GB_KEYS.start, true);
        startHoldFrames--;
      } else if (!rawButtons.start) {
        gb.JoyPadEvent(GB_KEYS.start, false);
      }

      if (selectHoldFrames > 0) {
        gb.JoyPadEvent(GB_KEYS.select, true);
        selectHoldFrames--;
      } else if (!rawButtons.select) {
        gb.JoyPadEvent(GB_KEYS.select, false);
      }

      if (!isMute) {
        if (typeof window !== "undefined" && window.gbSettings && !window.gbSettings[0]) {
          window.gbSettings[0] = true;
        }
        if (gb && !gb.soundMasterEnabled) {
          gb.soundMasterEnabled = true;
        }
      }

      gb.run();
      gb.run();

      sramCheckCounter++;
      if (sramCheckCounter >= 90) {
        sramCheckCounter = 0;
        saveSRAM(false);
      }

      accumulator -= FRAME_MS;
      steps++;
    }
  }

  function setButton(btnId, pressed) {
    if (!btnId) return;
    activateAudio();
    var norm = String(btnId).toLowerCase().replace(/^btn-/, "");
    var isDown = !!pressed;

    if (norm === "start") {
      rawButtons.start = isDown;
      if (isDown) startHoldFrames = 8;
      if (gb) gb.JoyPadEvent(GB_KEYS.start, isDown || startHoldFrames > 0);
      return;
    }

    if (norm === "select") {
      rawButtons.select = isDown;
      if (isDown) selectHoldFrames = 8;
      if (gb) gb.JoyPadEvent(GB_KEYS.select, isDown || selectHoldFrames > 0);
      return;
    }

    if (GB_KEYS[norm] !== undefined) {
      if (norm in rawButtons) rawButtons[norm] = isDown;
      if (gb) gb.JoyPadEvent(GB_KEYS[norm], isDown);
    }
  }

  function setStick(dx, dy) {
    var THRESHOLD = 0.35;
    setButton("left", dx < -THRESHOLD);
    setButton("right", dx > THRESHOLD);
    setButton("up", dy < -THRESHOLD);
    setButton("down", dy > THRESHOLD);
  }

  function buttonDown(name) { setButton(name, true); }
  function buttonUp(name) { setButton(name, false); }

  function setSpeed(multiplier) {
    speedMultiplier = Math.max(1, Math.min(Number(multiplier) || 1, 3));
  }

  function getSpeed() { return speedMultiplier; }

  function toggleSpeed() {
    var newSpd = (speedMultiplier === 1) ? 3 : 1;
    setSpeed(newSpd);
    return newSpd;
  }

  function isMuted() { return isMute; }

  function setMute(mute) {
    isMute = !!mute;
    if (audioMasterGain) {
      audioMasterGain.gain.value = isMute ? 0 : 1;
    }
    if (isMute) {
      sampleBufL.fill(0);
      sampleBufR.fill(0);
      audioWritePtr = 0;
      audioReadPtr = 0;
      audioLpL = 0;
      audioLpR = 0;
      audioLastOutL = 0;
      audioLastOutR = 0;
      audioPriming = true;
    } else {
      audioPriming = true;
      activateAudio();
    }
    try {
      localStorage.setItem("ggemu_mute", isMute ? "true" : "false");
    } catch (_) {}
  }

  function exportState() {
    if (!gb) return null;
    try {
      saveSRAM(false);
      var stateObj = gb.saveState();
      // 剔除只读 2MB ROM，避免单份存档膨胀至 1.3MB+ 造成真机卡顿与 localStorage 爆配额
      if (Array.isArray(stateObj) && stateObj.length > 0) {
        stateObj[0] = null;
      }
      var payload = { v: 2, romStripped: true, state: stateObj };
      var json = JSON.stringify(payload);
      if (typeof window !== "undefined" && window.LZString && typeof window.LZString.compressToBase64 === "function") {
        return window.LZString.compressToBase64(json);
      }
      return json;
    } catch (e) {
      console.error("[GB CORE] exportState 失败:", e);
      return null;
    }
  }

  function decodeRawState(raw) {
    if (typeof raw === "object") return raw;
    var str = String(raw);
    var first = str.charAt(0);
    if (first === "{" || first === "[") {
      return JSON.parse(str);
    }
    var lz = (typeof window !== "undefined") ? window.LZString : null;
    if (lz) {
      var candidates = [];
      if (typeof lz.decompressFromBase64 === "function") {
        try { candidates.push(lz.decompressFromBase64(str)); } catch (_) {}
      }
      if (typeof lz.decompressFromUTF16 === "function") {
        try { candidates.push(lz.decompressFromUTF16(str)); } catch (_) {}
      }
      for (var i = 0; i < candidates.length; i++) {
        var c = candidates[i];
        if (c && (c.charAt(0) === "{" || c.charAt(0) === "[")) {
          try { return JSON.parse(c); } catch (_) {}
        }
      }
    }
    return JSON.parse(str);
  }

  function importState(raw) {
    if (!gb || !raw) return false;
    try {
      var parsed = decodeRawState(raw);
      var stateObj = (parsed && parsed.romStripped && Array.isArray(parsed.state))
        ? parsed.state
        : parsed;
      if (!Array.isArray(stateObj) || stateObj.length < 10) {
        return false;
      }
      if (!stateObj[0]) {
        if (gb.ROM && gb.ROM.length > 0 && typeof gb.fromTypedArray === "function") {
          stateObj[0] = gb.fromTypedArray(gb.ROM);
        } else if (binaryRomStr) {
          var romArr = new Array(binaryRomStr.length);
          for (var ri = 0; ri < binaryRomStr.length; ri++) romArr[ri] = binaryRomStr.charCodeAt(ri) & 0xFF;
          stateObj[0] = romArr;
        }
      }
      gb.returnFromState(stateObj);

      // 读档后清空全部按键态，防止残留卡键
      startHoldFrames = 0;
      selectHoldFrames = 0;
      for (var k in rawButtons) rawButtons[k] = false;
      for (var ji = 0; ji < 8; ji++) {
        try { gb.JoyPadEvent(ji, false); } catch (_) {}
      }

      // 关键修复：GBC returnFromState 内部会调用 initSound() 强行创建旧版 XAudioServer 并重置声音使能
      // 此处必须强制重绑环形缓冲区句柄、恢复内核声音使能并唤醒 WebAudio
      if (typeof window !== "undefined" && window.gbSettings) {
        window.gbSettings[0] = !isMute;
      }
      gb.soundMasterEnabled = !isMute;
      audioReadPtr = audioWritePtr;
      audioPriming = true;
      audioRateAdjust = 1.0;
      bindAudioHandle();
      activateAudio();

      // 立即将恢复的 frameBuffer 刷到离屏画布，确保切回画面瞬间同步
      try {
        if (typeof gb.prepareFrame === "function" && typeof gb.requestDraw === "function") {
          gb.prepareFrame();
          gb.requestDraw();
        }
      } catch (_) {}

      saveSRAM(true);
      return true;
    } catch (e) {
      console.error("[GB CORE] importState 失败:", e);
      return false;
    }
  }

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    ["pagehide", "beforeunload"].forEach(function(evt) {
      window.addEventListener(evt, function() { saveSRAM(false); });
    });
  }
  if (typeof document !== "undefined" && document.createElement) {
    document.addEventListener("visibilitychange", function() {
      if (document.visibilityState === "hidden") saveSRAM(false);
    });
    ["touchstart", "touchend", "click", "keydown", "mousedown"].forEach(function(evt) {
      document.addEventListener(evt, activateAudio, { capture: true, passive: true });
    });
  }

  window.GGEMU_CORE = {
    id: "pokemon-yellow-cn-gbc",
    name: "宝可梦黄中文版",
    ensureFocus: function() {
      if (typeof window !== "undefined" && typeof window.focus === "function") {
        try { window.focus(); } catch (_) {}
      }
    },
    video: function() { return { w: GB_W, h: GB_H }; },
    source: function() { return offscreenCanvas; },
    pad: {
      name: "宝可梦黄中文版",
      layout: "two-button",
      stick: false,
      actions: [
        { id: "a", key: "A", label: "A", color: "red" },
        { id: "b", key: "B", label: "B", color: "yellow" }
      ],
      capsules: [
        { id: "select", label: "选择" },
        { id: "start", label: "开始" }
      ]
    },
    boot: boot,
    reset: reset,
    tick: tick,
    setButton: setButton,
    setStick: setStick,
    buttonDown: buttonDown,
    buttonUp: buttonUp,
    setSpeed: setSpeed,
    setSpeedMultiplier: setSpeed,
    getSpeedMultiplier: getSpeed,
    getSpeed: getSpeed,
    toggleSpeed: toggleSpeed,
    isMuted: isMuted,
    isMute: isMuted,
    setMuted: setMute,
    setMute: setMute,
    toggleMute: function() { setMute(!isMute); return isMute; },
    saveState: exportState,
    loadState: importState,
    exportState: exportState,
    importState: importState,
    connectRecordingAudio: connectRecordingAudio,
    getAudioNode: connectRecordingAudio,
    activateAudio: activateAudio,
    resumeAudio: activateAudio,
    audioDiag: audioDiag
  };
})();
