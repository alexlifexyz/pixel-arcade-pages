// core-nes.js - 纯净 NES/FC 标准内核适配器 (GGEMU_CORE for JSNES)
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

  var rawButtons = {
    up: false, down: false, left: false, right: false,
    a: false, b: false, select: false, start: false
  };
  var holdBuffer = { start: 0, select: 0 };

  var cheatsState = {
    hearts: false,
    fruit: false,
    shield: false,
    weapons: false,
    eggs: false,
    specials: false
  };
  var cheatBackup = {
    maxHp: null,
    fruit: null,
    c9C: null,
    c9D: null,
    c9E: null,
    c9F: null
  };

  function isAdventure4Gameplay(mem) {
    return !!mem && mem[0x008E] === 16;
  }

  function applyCheats() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    var mem = nes.cpu.mem;
    if (!isAdventure4Gameplay(mem)) return;

    if (cheatsState.hearts) {
      if (cheatBackup.maxHp === null) cheatBackup.maxHp = mem[0x0086];
      if (mem[0x0086] < 0x20) mem[0x0086] = 0x20;
      if (mem[0x0085] < 0x20) mem[0x0085] = 0x20;
    }
    if (cheatsState.fruit) {
      if (cheatBackup.fruit === null) cheatBackup.fruit = mem[0x0087];
      if (mem[0x0087] < 8) mem[0x0087] = 8;
    }
    if (cheatsState.shield) {
      mem[0x076F] = 1;
    }
    if (cheatsState.weapons) {
      if (cheatBackup.c9C === null) {
        cheatBackup.c9C = mem[0x009C];
        cheatBackup.c9D = mem[0x009D];
      }
      mem[0x009C] |= 0xF0;
      mem[0x009D] = 0xFF;
    }
    if (cheatsState.eggs) {
      if (cheatBackup.c9F === null) cheatBackup.c9F = mem[0x009F];
      mem[0x009F] |= 0xE0;
    }
    if (cheatsState.specials) {
      if (cheatBackup.c9E === null) cheatBackup.c9E = mem[0x009E];
      mem[0x009E] |= 0xFC;
    }
  }

  var NES_BTN = {
    a: 0, b: 1, select: 2, start: 3,
    up: 4, down: 5, left: 6, right: 7
  };

  // --- 32768 环形音频缓冲区 + 四重硬件级静音锁 ---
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
      try { window.xhs.miniTool.enableAudio(); } catch (_) {}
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
    var n = typeof cfg.warmupFrames === "number" ? cfg.warmupFrames : 45;
    if (!nes) return;
    for (var f = 0; f < n; f++) {
      if (f >= 15 && f < 25) nes.buttonDown(1, NES_BTN.start);
      else nes.buttonUp(1, NES_BTN.start);
      nes.frame();
    }
    nes.buttonUp(1, NES_BTN.start);
    audioReadPtr = audioWritePtr;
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

      setBtn(NES_BTN.up, rawButtons.up);
      setBtn(NES_BTN.down, rawButtons.down);
      setBtn(NES_BTN.left, rawButtons.left);
      setBtn(NES_BTN.right, rawButtons.right);
      setBtn(NES_BTN.a, rawButtons.a);
      setBtn(NES_BTN.b, rawButtons.b);

      var selDown = rawButtons.select || holdBuffer.select > 0;
      var stDown = rawButtons.start || holdBuffer.start > 0;
      if (holdBuffer.select > 0) holdBuffer.select--;
      if (holdBuffer.start > 0) holdBuffer.start--;
      setBtn(NES_BTN.select, selDown);
      setBtn(NES_BTN.start, stDown);

      var maxSteps = 4 * speedMultiplier;
      var steps = 0;
      while (accumulator >= FRAME_MS && steps < maxSteps) {
        accumulator -= FRAME_MS;
        applyCheats();
        nes.frame();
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
      cheatBackup.maxHp = null;
      cheatBackup.fruit = null;
      cheatBackup.c9C = null;
      cheatBackup.c9D = null;
      cheatBackup.c9E = null;
      cheatBackup.c9F = null;
      nes.loadROM(cachedRomStr);
      lastTime = 0;
      accumulator = 0;
      warmupFrames();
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
        nes.fromJSON(obj.state);
        return true;
      } catch (_) {
        return false;
      }
    },

    getCheats: function () {
      return [
        { id: "hearts", group: "生命与续航", name: "生命数与心心加满", desc: "红心上限与当前体力全部拉满至 8 颗满红心", active: !!cheatsState.hearts },
        { id: "fruit", group: "生命与续航", name: "水果体力加满", desc: "苹果储量维持 10 颗满格，随时回血不缺补给", active: !!cheatsState.fruit },
        { id: "shield", group: "生命与续航", name: "星光护体", desc: "开启闪光防护状态，抵御怪物碰撞伤害", active: !!cheatsState.shield },
        { id: "weapons", group: "技能与全道具", name: "武器与道具全解锁", desc: "骨头、石锤、火把、滑板、回旋镖等 12 件套全开", active: !!cheatsState.weapons },
        { id: "eggs", group: "技能与全道具", name: "P/J/D 能力蛋全满", desc: "右侧三枚核心能力蛋全部解锁，轻松翻越地形", active: !!cheatsState.eggs },
        { id: "specials", group: "技能与全道具", name: "特别道具全解锁", desc: "心之容器、药水、回家券、红龙蛋、罗盘等 6 件全开", active: !!cheatsState.specials },
        {
          id: "guide",
          group: "过关指南",
          type: "guide",
          name: "道具切换与通关指引",
          shortDesc: "武器道具菜单用法、能力蛋功能与探险顺序",
          btnText: "查看攻略",
          desc: "一、按键与换装说明\n1. 游戏中按【开始】键打开「道具选择」界面，可自由切换已解锁的 12 件武器与防具、3 枚能力蛋及 6 件特别道具。\n2. 【B】键使用主手武器（如石斧、回旋镖、火把、滑板等），【A】键跳跃，贴近门洞按【↑】进入。\n\n二、全技能道具作用\n1. 能力蛋 P/J/D：分别对应冲刺加速、高跳强化与下滑铲地，能直接穿过原版卡关的狭窄岩缝与高崖。\n2. 特别道具：罗盘可查看全岛地图与 Boss 位置，回家券可瞬间传送回小屋补给。\n\n三、快速通关建议\n建议勾选「生命数与心心加满」加上「武器与道具全解锁」和「P/J/D 能力蛋全满」，开启后按一下【开始】键再退出菜单即可刷新全部 8 颗红心与全套装备，随时取消即可恢复原版探索体验。"
        }
      ];
    },

    setCheat: function (id, active) {
      if (!cheatsState.hasOwnProperty(id)) return;
      cheatsState[id] = !!active;
      if (cheatsState[id]) {
        applyCheats();
        return;
      }
      if (!nes || !nes.cpu || !nes.cpu.mem) return;
      var mem = nes.cpu.mem;
      if (!isAdventure4Gameplay(mem)) return;

      if (id === "hearts") {
        mem[0x0086] = cheatBackup.maxHp !== null ? cheatBackup.maxHp : 8;
        if (mem[0x0085] > mem[0x0086]) mem[0x0085] = mem[0x0086];
        cheatBackup.maxHp = null;
      } else if (id === "fruit") {
        mem[0x0087] = cheatBackup.fruit !== null ? cheatBackup.fruit : 0;
        cheatBackup.fruit = null;
      } else if (id === "shield") {
        mem[0x076F] = 0;
      } else if (id === "weapons") {
        mem[0x009C] = cheatBackup.c9C !== null ? cheatBackup.c9C : 0;
        mem[0x009D] = cheatBackup.c9D !== null ? cheatBackup.c9D : 0x80;
        cheatBackup.c9C = null;
        cheatBackup.c9D = null;
      } else if (id === "eggs") {
        mem[0x009F] = cheatBackup.c9F !== null ? cheatBackup.c9F : 0;
        cheatBackup.c9F = null;
      } else if (id === "specials") {
        mem[0x009E] = cheatBackup.c9E !== null ? cheatBackup.c9E : 0;
        cheatBackup.c9E = null;
      }
    }
  };

  if (typeof window !== "undefined") window.GGEMU_CORE = core;
  if (typeof module !== "undefined" && module.exports) module.exports = core;
})();
