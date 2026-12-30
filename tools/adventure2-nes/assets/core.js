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
    reserve: false,
    fruit: false,
    bag: false,
    axe: false,
    dinoRed: false,
    dinoBlue: false,
    dinoWing: false,
    dinoWater: false,
    skate: false
  };
  var MOUNT_MAP = {
    dinoRed: 0x20,
    dinoBlue: 0x30,
    dinoWing: 0x40,
    dinoWater: 0x50,
    skate: 0x10
  };
  var activeMountId = "";
  var cheatBackup = { lives7D2: null, weapon: null, mount: null, bag: null };

  function isPrepScreen(mem) {
    return !!mem && mem[0x008E] === 0 && mem[0x0078] === 2 && mem[0x008C] === 1;
  }

  function isInStage(mem) {
    return !!mem && mem[0x008E] === 15 && mem[0x0078] === 1 && mem[0x008C] === 2;
  }

  function resolveMountId() {
    if (activeMountId && cheatsState[activeMountId]) return activeMountId;
    var order = ["dinoRed", "dinoBlue", "dinoWing", "dinoWater", "skate"];
    for (var i = 0; i < order.length; i++) {
      if (cheatsState[order[i]]) return order[i];
    }
    return "";
  }

  function applyCheats() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    var mem = nes.cpu.mem;
    var inStage = isInStage(mem);
    var inPrep = isPrepScreen(mem);
    if (!inStage && !inPrep) return;

    if (cheatsState.reserve) {
      if (cheatBackup.lives7D2 === null) {
        cheatBackup.lives7D2 = mem[0x07D2];
      }
      if (mem[0x07D2] < 9) mem[0x07D2] = 9;
    }
    if (cheatsState.bag) {
      if (!cheatBackup.bag) {
        cheatBackup.bag = [];
        for (var a = 0x07C8; a <= 0x07CC; a++) cheatBackup.bag.push(mem[a]);
      }
      for (var b = 0x07C8; b <= 0x07CC; b++) {
        if (mem[b] < 9) mem[b] = 9;
      }
    }
    if (!inStage || mem[0x0081] !== 0) return;

    if (cheatsState.fruit && mem[0x07D3] > 0 && mem[0x07D3] < 16) mem[0x07D3] = 16;
    if (cheatsState.axe) {
      if (cheatBackup.weapon === null) cheatBackup.weapon = mem[0x07D5];
      if (mem[0x07D5] === 0) mem[0x07D5] = 1;
    }
    var mId = resolveMountId();
    if (mId) {
      if (cheatBackup.mount === null) cheatBackup.mount = mem[0x007C];
      mem[0x007C] = MOUNT_MAP[mId];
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
      for (var key in rawButtons) {
        if (rawButtons.hasOwnProperty(key)) rawButtons[key] = false;
      }
      holdBuffer.start = 0;
      holdBuffer.select = 0;
      cheatBackup.lives7D2 = null;
      cheatBackup.weapon = null;
      cheatBackup.mount = null;
      cheatBackup.bag = null;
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
        nes.fromJSON(obj.state);
        audioReadPtr = audioWritePtr;
        if (!isMute) activateAudio();
        return true;
      } catch (_) {
        return false;
      }
    },

    getCheats: function () {
      return [
        { id: "reserve", group: "生存续航", name: "生命数加满", desc: "保持 9 条生命储备，随时可取消恢复原版挑战次数", active: !!cheatsState.reserve },
        { id: "fruit", group: "生存续航", name: "体力槽加满", desc: "保持 16 格能量饱满，避免奔跑途中饥饿掉血", active: !!cheatsState.fruit },
        { id: "bag", group: "武器与技能", name: "技能与行囊全满", desc: "关前 5 格行囊（四龙与石斧）各备 9 份，进关自由搭配", active: !!cheatsState.bag },
        { id: "axe", group: "武器与技能", name: "石斧装备", desc: "关卡中保持携带石斧投掷攻击，不必空手闯关", active: !!cheatsState.axe },
        { id: "dinoRed", group: "恐龙伙伴与滑板", name: "红火龙坐骑", desc: "骑乘喷火红龙，可踏岩浆地面并喷吐火球", active: !!cheatsState.dinoRed },
        { id: "dinoBlue", group: "恐龙伙伴与滑板", name: "蓝冰龙坐骑", desc: "骑乘冰霜蓝龙，冰雪地形不打滑且尾击范围更大", active: !!cheatsState.dinoBlue },
        { id: "dinoWing", group: "恐龙伙伴与滑板", name: "飞天翼龙坐骑", desc: "骑乘紫色翼龙，空中滑翔并向下投掷飞石", active: !!cheatsState.dinoWing },
        { id: "dinoWater", group: "恐龙伙伴与滑板", name: "水龙坐骑", desc: "骑乘水龙伙伴，水下关卡游泳提速且转向灵活", active: !!cheatsState.dinoWater },
        { id: "skate", group: "恐龙伙伴与滑板", name: "滑板冲刺", desc: "随时踏上滑板高速冲关，取消后恢复步行状态", active: !!cheatsState.skate },
        {
          id: "guide",
          group: "过关指南",
          type: "guide",
          name: "四龙特性与闯关指引",
          shortDesc: "八大岛地形适配、行囊用法与隐藏蛋说明",
          btnText: "查看攻略",
          desc: "一、关前行囊与选龙技巧\n1. 每关开始前会进入行囊界面，勾选「技能与行囊全满」后可直接用方向键和【A】键挑选红火龙、蓝冰龙、翼龙、水龙或石斧带入关卡。\n2. 骑乘恐龙时还可抵挡一次碰怪失误，容错率远高于徒步。\n\n二、四只恐龙伙伴分工\n1. 红火龙：熔岩地带不掉血，适合火山岛与洞窟关。\n2. 蓝冰龙：冰面不打滑，扫尾攻击距离远，适合冰雪岛。\n3. 飞天翼龙：按住【A】可振翅飞越连续深坑，按【B】向下投石。\n4. 水龙：水下关游动极快，轻松躲避水中障碍。\n\n三、实用通关建议\n推荐先勾选「生命数加满」与「体力槽加满」，再根据关卡地形切换对应恐龙或滑板，随时取消复选框即可恢复原版体验。"
        }
      ];
    },

    setCheat: function (id, enabled) {
      if (!cheatsState.hasOwnProperty(id)) return;
      cheatsState[id] = !!enabled;
      if (id in MOUNT_MAP && cheatsState[id]) activeMountId = id;
      if (cheatsState[id]) {
        applyCheats();
        return;
      }
      if (!nes || !nes.cpu || !nes.cpu.mem) return;
      var mem = nes.cpu.mem;
      if (!isInStage(mem) && !isPrepScreen(mem)) return;

      if (id === "reserve") {
        if (cheatBackup.lives7D2 !== null) {
          mem[0x07D2] = Math.min(mem[0x07D2], cheatBackup.lives7D2);
          cheatBackup.lives7D2 = null;
        }
      } else if (id === "bag") {
        if (cheatBackup.bag) {
          for (var i = 0; i < 5; i++) mem[0x07C8 + i] = cheatBackup.bag[i];
          cheatBackup.bag = null;
        }
      } else if (isInStage(mem)) {
        if (id === "axe") {
          mem[0x07D5] = cheatBackup.weapon !== null ? cheatBackup.weapon : 0;
          cheatBackup.weapon = null;
        } else if (id in MOUNT_MAP) {
          if (activeMountId === id) activeMountId = "";
          var nextMount = resolveMountId();
          if (nextMount) {
            mem[0x007C] = MOUNT_MAP[nextMount];
          } else {
            mem[0x007C] = cheatBackup.mount !== null ? cheatBackup.mount : 0;
            cheatBackup.mount = null;
          }
        }
      }
    }
  };

  if (typeof window !== "undefined") window.GGEMU_CORE = core;
  if (typeof module !== "undefined" && module.exports) module.exports = core;
})();
