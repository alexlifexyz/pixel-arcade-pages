// core.js - 《封神榜格斗版》(fengshen-fighting-nes) 掌机 v2.1 内核适配器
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

  try {
    var savedSettings = typeof localStorage !== "undefined" ? localStorage.getItem("ggemu_settings") : null;
    if (savedSettings) {
      var parsed = JSON.parse(savedSettings);
      if (parsed && parsed.sound === false) isMute = true;
    }
  } catch (_) {}

  var rawButtons = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, x: false, y: false,
    select: false, start: false
  };
  var latchedButtons = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, x: false, y: false
  };
  var holdBuffer = { start: 0, select: 0 };

  // 通关攻略状态（默认关闭，随时可关回原版）
  var guideState = {
    vitality: false
  };

  function applyGuideStep() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    if (!guideState.vitality) return;
    var mem = nes.cpu.mem;
    // 仅在 1P 与对手双方都已入场且处于对局中时维持 1P 满体力 0xC0
    if (mem[0x0082] > 0 && mem[0x0087] > 0 && mem[0x0082] < 0xC0) {
      mem[0x0082] = 0xC0;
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
    if (!nes) return;
    var restored = false;
    try {
      var lzData = (typeof window !== "undefined" && window.BOOT_STATE_LZ) ? window.BOOT_STATE_LZ : null;
      var lzs = (typeof window !== "undefined" && window.LZString) ? window.LZString : (typeof LZString !== "undefined" ? LZString : null);
      if (lzData && lzs && typeof lzs.decompressFromBase64 === "function") {
        var dec = lzs.decompressFromBase64(lzData);
        if (dec) {
          nes.fromJSON(JSON.parse(dec));
          nes.frame();
          nes.frame();
          restored = true;
        }
      }
    } catch (_) {
      restored = false;
    }
    if (!restored) {
      var cfg = (typeof window !== "undefined" && window.GGEMU_CONFIG) ? window.GGEMU_CONFIG : {};
      var n = typeof cfg.warmupFrames === "number" ? cfg.warmupFrames : 180;
      for (var f = 0; f < n; f++) {
        nes.frame();
      }
    }
    nes.buttonUp(1, NES_BTN.start);
    clearAudioRing();
  }

  // 四键格斗映射：B 轻拳，A 重腿，Y 一键 A+B 聚气/气功蓄力，X 快捷重击
  var padConfig = {
    layout: "diamond",
    stick: false,
    actions: [
      { id: "b", label: "B" },
      { id: "a", label: "A" },
      { id: "x", label: "X" },
      { id: "y", label: "Y" }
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
        var inBattle = !!(nes.cpu && nes.cpu.mem && nes.cpu.mem[0x0082] > 0 && nes.cpu.mem[0x0087] > 0);
        var selDown = rawButtons.select || holdBuffer.select > 0;
        var stDown = rawButtons.start || holdBuffer.start > 0;
        if (holdBuffer.select > 0) holdBuffer.select--;
        if (holdBuffer.start > 0) holdBuffer.start--;

        setBtn(NES_BTN.up, eff("up"));
        setBtn(NES_BTN.down, eff("down"));
        setBtn(NES_BTN.left, eff("left"));
        setBtn(NES_BTN.right, eff("right"));
        setBtn(NES_BTN.a, eff("a") || eff("x") || eff("y") || (!inBattle && stDown));
        setBtn(NES_BTN.b, eff("b") || eff("y"));
        setBtn(NES_BTN.select, selDown);
        setBtn(NES_BTN.start, inBattle ? stDown : false);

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
        {
          id: "play_guide",
          type: "guide",
          name: "操作出招与对局攻略",
          shortDesc: "点击查看：选人开战、发波搓招与背对背转身技巧",
          btnText: "查看攻略",
          desc: "一、快速开战与选人\n1. 开机已跳过漫长片头直达「過關斬將」单人闯关八人选人界面，使用摇杆挑选姜子牙、杨戬、雷震子、黄天化、黄飞虎、韦护、土行孙、哪吒共八位角色，按【A】、【B】或【START】即可开战。\n\n二、基础按键与出招\n1. 摇杆：左右移动、下蹲防守、上拉起跳；快速双击【→ →】或【← ←】可向前/后疾冲。\n2. 【B】：近身拳脚普攻（贴脸连点压制对手）。\n3. 【A】：重击踢腿与聚波起手；【X】快捷重击，【Y】一键聚气（等价同时按 A+B）。\n4. 远程发波：面朝右侧时在摇杆上快速滑出【↓ →】接【A】即可聚出元气光弹远程打击（面朝左侧改为【↓ ←】接【A】）；【SELECT】可触发冲刺步法。\n\n三、实用对局技巧\n若双方在空中或疾冲贴身交错后短暂背对背，只需向上轻跳一下或松手回中立姿势，落地后角色便会自动转回面向对手；也可随时开启下方「乾坤护体」稳步练招。"
        },
        { id: "vitality", name: "乾坤护体", desc: "对战中维持 1P 体力饱满，随时可关回原版难度", active: !!guideState.vitality }
      ];
    },

    setCheat: function (id, active) {
      if (typeof id === "boolean") {
        guideState.vitality = id;
        return;
      }
      if (id === "all") {
        guideState.vitality = !!active;
        return;
      }
      if (guideState.hasOwnProperty(id)) {
        guideState[id] = !!active;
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
      nes.loadROM(cachedRomStr);
      lastTime = 0;
      accumulator = 0;
      warmupFrames();
      if (!isMute) activateAudio();
    },

    exportState: function () {
      if (!nes) return null;
      var json = JSON.stringify({ v: 1, plat: "nes", state: nes.toJSON() });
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
