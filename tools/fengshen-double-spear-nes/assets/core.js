// core.js - 《封神榜双火焰枪》(fengshen-double-spear-nes) 掌机 v2.1 内核适配器
(function () {
  "use strict";

  var NES_W = 256;
  var NES_H = 240;
  var FRAME_MS = 1000 / 60;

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
  var cachedRomStr = "";
  var isBooted = false;
  var isMute = false;
  var speedMultiplier = 1;
  var lastTime = 0;
  var accumulator = 0;
  var spearGranted = false;

  try {
    var savedSettings = typeof localStorage !== "undefined" ? localStorage.getItem("ggemu_settings") : null;
    if (savedSettings) {
      var parsed = JSON.parse(savedSettings);
      if (parsed && parsed.sound === false) isMute = true;
    }
  } catch (_) {}

  var rawButtons = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, select: false, start: false
  };
  var latchedButtons = {
    up: false, down: false, left: false, right: false,
    a: false, b: false
  };
  var holdBuffer = { start: 0, select: 0 };

  // 通关攻略状态（默认关闭，随时可关回原版）
  var guideState = {
    taiyi_ward: false,
    quiet_step: false
  };

  function applyGuideStep() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    var mem = nes.cpu.mem;

    // 首次开局进入陈塘关后（哪吒 1 级且兵器袋为空），在兵器袋首格备好 2 把火焰枪
    if (!spearGranted && mem[0x0500] === 1 && mem[0x0514] === 20 && mem[0x051C] === 20 && mem[0x0590] === 0 && mem[0x05D0] === 0) {
      mem[0x0590] = 0x11;
      mem[0x05D0] = 0x02;
      spearGranted = true;
    }

    if (guideState.taiyi_ward) {
      var hp = mem[0x0514] | (mem[0x0515] << 8);
      var maxHp = mem[0x051C] | (mem[0x051D] << 8);
      if (maxHp > 0 && maxHp <= 9999 && hp > 0 && hp < maxHp) {
        mem[0x0514] = mem[0x051C];
        mem[0x0515] = mem[0x051D];
      }
    }

    if (guideState.quiet_step) {
      mem[0x005B] = 1;
    }
  }

  function clearInputs() {
    for (var k in rawButtons) {
      if (rawButtons.hasOwnProperty(k)) rawButtons[k] = false;
    }
    for (var lk in latchedButtons) {
      if (latchedButtons.hasOwnProperty(lk)) latchedButtons[lk] = false;
    }
    holdBuffer.start = 0;
    holdBuffer.select = 0;
    if (nes) {
      for (var p in NES_BTN) {
        if (NES_BTN.hasOwnProperty(p)) nes.buttonUp(1, NES_BTN[p]);
      }
    }
  }

  var NES_BTN = {
    a: 0, b: 1, select: 2, start: 3,
    up: 4, down: 5, left: 6, right: 7
  };

  // 32768 环形音频缓冲区 + 四重硬件级静音锁
  var AUDIO_BUF_SIZE = 32768;
  var sampleBufL = new Float32Array(AUDIO_BUF_SIZE);
  var sampleBufR = new Float32Array(AUDIO_BUF_SIZE);
  var audioWritePtr = 0;
  var audioReadPtr = 0;
  var audioCtx = null;
  var audioScriptNode = null;
  var masterGain = null;
  var audioPrimes = 0;

  function audioAvailable() {
    return (audioWritePtr - Math.floor(audioReadPtr) + AUDIO_BUF_SIZE) & (AUDIO_BUF_SIZE - 1);
  }

  function clearAudioRing() {
    sampleBufL.fill(0);
    sampleBufR.fill(0);
    audioWritePtr = 0;
    audioReadPtr = 0;
  }

  function handleAudioSample(left, right) {
    if (isMute) return;
    if (audioAvailable() >= AUDIO_BUF_SIZE - 2) return;
    sampleBufL[audioWritePtr] = left;
    sampleBufR[audioWritePtr] = right;
    audioWritePtr = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
  }

  function onAudioProcess(e) {
    var outL = e.outputBuffer.getChannelData(0);
    var outR = e.outputBuffer.getChannelData(1);
    if (isMute) {
      outL.fill(0);
      outR.fill(0);
      return;
    }
    var rate = (audioCtx && audioCtx.sampleRate) ? audioCtx.sampleRate : 44100;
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
      outL[i] = sampleBufL[r] + (sampleBufL[nextR] - sampleBufL[r]) * frac;
      outR[i] = sampleBufR[r] + (sampleBufR[nextR] - sampleBufR[r]) * frac;
      audioReadPtr += ratio;
      if (audioReadPtr >= AUDIO_BUF_SIZE) audioReadPtr -= AUDIO_BUF_SIZE;
    }
  }

  function activateAudio() {
    if (isMute) return;
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}

    if (typeof window !== "undefined" && window.xhs && window.xhs.miniTool && typeof window.xhs.miniTool.enableAudio === "function") {
      try {
        (function () {
          var c = audioCtx;
          if (c && c.state === "running" && window.__ggEnableAudioTs) return;
          if (!c && window.__ggEnableAudioTs && Date.now() - window.__ggEnableAudioTs < 2500) return;
          window.__ggEnableAudioTs = Date.now();
          window.xhs.miniTool.enableAudio();
        })();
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
        try { audioCtx = new AC({ sampleRate: 44100 }); } catch (_) { audioCtx = new AC(); }
      } catch (_) {
        return;
      }
    }

    if (audioCtx && (audioCtx.state === "suspended" || audioCtx.state === "interrupted")) {
      audioCtx.resume().catch(function () {});
    }

    if (audioCtx && !audioScriptNode) {
      try {
        masterGain = audioCtx.createGain();
        masterGain.gain.value = isMute ? 0 : 1;
        masterGain.connect(audioCtx.destination);

        audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
        audioScriptNode.onaudioprocess = onAudioProcess;
        audioScriptNode.connect(masterGain);
        audioReadPtr = audioWritePtr;
      } catch (_) {}
    }

    if (audioCtx && audioPrimes < 4) {
      audioPrimes++;
      try {
        var dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || 44100);
        dummy.connect(audioCtx.destination);
        dummy.start(0);
      } catch (_) {}
    }
  }

  function renderVideoFrame(fb) {
    if (!pixelBuf || !offscreenCtx || !imgData) return;
    for (var i = 0; i < 61440; i++) {
      pixelBuf[i] = 0xFF000000 | fb[i];
    }
    offscreenCtx.putImageData(imgData, 0, 0);
  }

  function toBinaryString(romData) {
    if (!romData) return "";
    if (typeof romData === "string") {
      if (romData.slice(0, 4) === "NES\x1a") return romData;
      if (typeof atob === "function") return atob(romData);
      if (typeof Buffer !== "undefined") return Buffer.from(romData, "base64").toString("binary");
      return romData;
    }
    var bytes = (romData instanceof Uint8Array) ? romData : new Uint8Array(romData);
    var chunks = [];
    for (var i = 0; i < bytes.length; i += 8192) {
      var sub = bytes.subarray(i, Math.min(i + 8192, bytes.length));
      var s = "";
      for (var j = 0; j < sub.length; j++) s += String.fromCharCode(sub[j]);
      chunks.push(s);
    }
    return chunks.join("");
  }

  function warmupFrames() {
    var cfg = (typeof window !== "undefined" && window.GGEMU_CONFIG) ? window.GGEMU_CONFIG : {};
    var n = typeof cfg.warmupFrames === "number" ? cfg.warmupFrames : 200;
    if (!nes) return;
    for (var f = 0; f < n; f++) {
      nes.frame();
    }
    nes.buttonUp(1, NES_BTN.start);
    clearAudioRing();
  }

  var padConfig = {
    layout: "two-button",
    stick: false,
    actions: [
      { id: "b", label: "B" },
      { id: "a", label: "A" }
    ],
    capsules: [
      { id: "select", label: "SELECT" },
      { id: "start", label: "START" }
    ]
  };

  var core = {
    pad: padConfig,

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

    boot: function (romData, host) {
      try {
        ensureCanvas();
        var NESClass = (typeof window !== "undefined" && window.NES_MODULE && window.NES_MODULE.default)
          ? window.NES_MODULE.default
          : ((typeof NES_MODULE !== "undefined" && NES_MODULE.default) ? NES_MODULE.default : null);
        if (!NESClass) throw new Error("NES 模拟内核未加载");

        var src = romData || (typeof window !== "undefined" ? (window.ROM_BUFFER || window.ROM_DATA || window.ROM_BASE64) : null);
        cachedRomStr = toBinaryString(src);
        if (!cachedRomStr || cachedRomStr.length < 1000) throw new Error("ROM 数据无效");

        nes = new NESClass({
          onFrame: renderVideoFrame,
          onAudioSample: handleAudioSample,
          sampleRate: 44100
        });
        spearGranted = false;
        nes.loadROM(cachedRomStr);
        isBooted = true;
        warmupFrames();

        if (host && typeof host.onReady === "function") host.onReady();
      } catch (err) {
        if (host && typeof host.toast === "function") host.toast("启动失败：" + err.message);
        throw err;
      }
    },

    tick: function () {
      if (!isBooted || !nes) return;
      var now = (typeof performance !== "undefined") ? performance.now() : Date.now();
      if (!lastTime) {
        lastTime = now;
        return;
      }
      var dt = Math.min(now - lastTime, 250) * speedMultiplier;
      lastTime = now;
      accumulator += dt;

      var setBtn = function (idx, down) {
        if (down) nes.buttonDown(1, idx);
        else nes.buttonUp(1, idx);
      };
      var eff = function (k) {
        return !!(rawButtons[k] || latchedButtons[k]);
      };

      var maxSteps = 4 * speedMultiplier;
      var steps = 0;
      while (accumulator >= FRAME_MS && steps < maxSteps) {
        accumulator -= FRAME_MS;
        setBtn(NES_BTN.up, eff("up"));
        setBtn(NES_BTN.down, eff("down"));
        setBtn(NES_BTN.left, eff("left"));
        setBtn(NES_BTN.right, eff("right"));
        setBtn(NES_BTN.a, eff("a"));
        setBtn(NES_BTN.b, eff("b"));

        var selDown = rawButtons.select || holdBuffer.select > 0;
        var stDown = rawButtons.start || holdBuffer.start > 0;
        if (holdBuffer.select > 0) holdBuffer.select--;
        if (holdBuffer.start > 0) holdBuffer.start--;
        setBtn(NES_BTN.select, selDown);
        setBtn(NES_BTN.start, stDown);

        nes.frame();
        applyGuideStep();
        for (var lk in latchedButtons) {
          if (latchedButtons.hasOwnProperty(lk)) latchedButtons[lk] = false;
        }
        steps++;
      }
      if (accumulator >= FRAME_MS) accumulator = 0;
    },

    setButton: function (btnId, pressed) {
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
      var down = !!pressed;
      if (norm === "x") norm = "a";
      if (norm === "y") norm = "b";
      if (rawButtons.hasOwnProperty(norm)) {
        rawButtons[norm] = down;
        if (down && latchedButtons.hasOwnProperty(norm)) {
          latchedButtons[norm] = true;
        }
        if (down && (norm === "start" || norm === "select")) {
          holdBuffer[norm] = 8;
        }
      }
      if (down && !isMute) activateAudio();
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

    setMute: function (m) {
      isMute = !!m;
      if (masterGain) masterGain.gain.value = isMute ? 0 : 1;
      if (isMute) clearAudioRing();
    },

    setMuted: function (m) {
      this.setMute(m);
    },

    isMuted: function () {
      return isMute;
    },

    isMute: function () {
      return isMute;
    },

    toggleMute: function () {
      this.setMute(!isMute);
      return isMute;
    },

    getCheats: function () {
      return [
        { id: "taiyi_ward", name: "太乙护体续航", desc: "保持哪吒当前体力饱满，开局进城后兵器袋即含两把火焰枪", active: !!guideState.taiyi_ward },
        { id: "quiet_step", name: "御风轻步避敌", desc: "大地图与迷宫行军避开杂兵遇敌，关回立即还原原版遇敌", active: !!guideState.quiet_step }
      ];
    },

    setCheat: function (id, active) {
      var on = !!active;
      if (typeof id === "boolean") {
        guideState.taiyi_ward = id;
        guideState.quiet_step = id;
        if (!id && nes && nes.cpu && nes.cpu.mem) nes.cpu.mem[0x005B] = 0;
        return;
      }
      if (id === "all") {
        guideState.taiyi_ward = on;
        guideState.quiet_step = on;
        if (!on && nes && nes.cpu && nes.cpu.mem) nes.cpu.mem[0x005B] = 0;
        return;
      }
      if (guideState.hasOwnProperty(id)) {
        guideState[id] = on;
        if (id === "quiet_step" && !on && nes && nes.cpu && nes.cpu.mem) {
          nes.cpu.mem[0x005B] = 0;
        }
      }
    },

    connectRecordingAudio: function () {
      activateAudio();
      if (!audioCtx || !audioScriptNode || typeof audioCtx.createMediaStreamDestination !== "function") return null;
      try {
        if (!core._recDest) {
          core._recDest = audioCtx.createMediaStreamDestination();
          audioScriptNode.connect(core._recDest);
        }
        var tracks = core._recDest.stream.getAudioTracks();
        return tracks && tracks.length ? tracks[0] : null;
      } catch (_) {
        return null;
      }
    },

    getAudioNode: function () {
      return this.connectRecordingAudio();
    },

    audioDiag: function () {
      return { ok: !!(audioCtx && audioCtx.state === "running"), muted: isMute };
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,

    reset: function () {
      if (!nes || !cachedRomStr) return;
      clearInputs();
      clearAudioRing();
      spearGranted = false;
      nes.loadROM(cachedRomStr);
      lastTime = 0;
      accumulator = 0;
      warmupFrames();
      if (!isMute) activateAudio();
    },

    exportState: function () {
      if (!nes) return null;
      var json = JSON.stringify({ v: 1, plat: "nes", spearGranted: spearGranted, state: nes.toJSON() });
      if (typeof window !== "undefined" && window.LZString && window.LZString.compressToBase64) {
        return window.LZString.compressToBase64(json);
      }
      return json;
    },

    importState: function (raw) {
      if (!nes || !raw) return false;
      try {
        var json = raw;
        if (typeof window !== "undefined" && window.LZString && window.LZString.decompressFromBase64) {
          var dec = window.LZString.decompressFromBase64(raw);
          if (dec) json = dec;
        }
        var obj = JSON.parse(json);
        if (!obj || obj.plat !== "nes" || !obj.state) return false;
        clearInputs();
        clearAudioRing();
        spearGranted = !!obj.spearGranted;
        nes.fromJSON(obj.state);
        lastTime = 0;
        accumulator = 0;
        applyGuideStep();
        if (!isMute) activateAudio();
        return true;
      } catch (_) {
        return false;
      }
    }
  };

  if (typeof window !== "undefined") window.GGEMU_CORE = core;
  if (typeof module !== "undefined" && module.exports) module.exports = core;
})();
