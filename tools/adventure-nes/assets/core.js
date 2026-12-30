!function () {
  "use strict";

  const NES_W = 256;
  const NES_H = 240;

  // NES 标准手柄按键索引
  const NES_BTN = {
    a: 0,       // 跳跃
    b: 1,       // 飞斧 / 奔跑加速
    select: 2,  // 选择
    start: 3,   // 开始
    up: 4,      // 向上
    down: 5,    // 趴下蹲伏 / 滑板减速
    left: 6,    // 向左跑
    right: 7    // 向右跑
  };

  let nes = null;
  let isBooted = false;
  let isPaused = false;
  let turboTimer = 0;
  let speedMultiplier = 1;
  /* V21_ADVENTURE_CHEATS */
  const cheatOpts = {
    reserve: false,
    fruit: false,
    shield: false,
    fire: false,
    axe: false,
    skate: false
  };
  const cheatBackup = { reserve: null, weapon: null };
  function isAdventure1Stage(mem) {
    const gm = mem[0x00F8], pa = mem[0x00FC];
    return (gm === 3 || gm === 4) && (pa === 0 || pa === 1 || pa === 127);
  }
  function applyCheats() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    const mem = nes.cpu.mem;
    if (!isAdventure1Stage(mem)) return;
    if (cheatOpts.reserve) {
      if (cheatBackup.reserve === null) cheatBackup.reserve = mem[0x003F];
      if (mem[0x003F] < 9) mem[0x003F] = 9;
    }
    if (cheatOpts.fruit && mem[0x0011] < 16) mem[0x0011] = 16;
    if (cheatOpts.shield) mem[0x0075] = 1;
    if (cheatOpts.fire) {
      if (cheatBackup.weapon === null) cheatBackup.weapon = mem[0x00FD];
      mem[0x00FD] = 2;
    } else if (cheatOpts.axe) {
      if (cheatBackup.weapon === null) cheatBackup.weapon = mem[0x00FD];
      if (mem[0x00FD] === 0) mem[0x00FD] = 1;
    }
    if (cheatOpts.skate) mem[0x006E] = 1;
  }
  let lastTime = 0;
  let accumulator = 0;
  const FRAME_MS = 1000 / 60;

  // 按键防漏保底计数器 (确保真机轻点也能维持 8 帧被 NES CPU 完整采样)
  let startHoldFrames = 0;
  let selectHoldFrames = 0;

  let isMuted = false;
  try {
    const savedSettings = localStorage.getItem("ggemu_settings");
    if (savedSettings) {
      const parsed = JSON.parse(savedSettings);
      if (parsed && parsed.sound === false) isMuted = true;
    }
  } catch (_) {}

  // 离线渲染画板
  const offscreen = document.createElement("canvas");
  offscreen.width = NES_W;
  offscreen.height = NES_H;
  const offscreenCtx = offscreen.getContext("2d");
  const imgData = offscreenCtx.createImageData(NES_W, NES_H);
  const pixelBuf = new Uint32Array(imgData.data.buffer);

  // 音频系统 (44100Hz 双声道环形缓冲区，对齐成熟稳定驱动)
  const AUDIO_BUF_SIZE = 32768;
  const sampleBufL = new Float32Array(AUDIO_BUF_SIZE);
  const sampleBufR = new Float32Array(AUDIO_BUF_SIZE);
  let audioWritePtr = 0;
  let audioReadPtr = 0;
  let audioCtx = null;
  let audioScriptNode = null;
  let audioPrimes = 0;
  let audioCallbacks = 0;

  function audioAvailable() {
    return (audioWritePtr - Math.floor(audioReadPtr) + AUDIO_BUF_SIZE) % AUDIO_BUF_SIZE;
  }

  function onAudioProcess(e) {
    audioCallbacks++;
    const outL = e.outputBuffer.getChannelData(0);
    const outR = e.outputBuffer.getChannelData(1);

    if (isMuted) {
      for (let i = 0; i < outL.length; i++) {
        outL[i] = 0;
        outR[i] = 0;
      }
      return;
    }

    const ratio = 44100 / (audioCtx ? audioCtx.sampleRate : 44100);

    for (let i = 0; i < outL.length; i++) {
      if (audioAvailable() < 2) {
        outL[i] = 0;
        outR[i] = 0;
        continue;
      }
      const r = Math.floor(audioReadPtr);
      const frac = audioReadPtr - r;
      const nextR = (r + 1) & (AUDIO_BUF_SIZE - 1);
      outL[i] = sampleBufL[r] + (sampleBufL[nextR] - sampleBufL[r]) * frac;
      outR[i] = sampleBufR[r] + (sampleBufR[nextR] - sampleBufR[r]) * frac;
      audioReadPtr += ratio;
      if (audioReadPtr >= AUDIO_BUF_SIZE) {
        audioReadPtr -= AUDIO_BUF_SIZE;
      }
    }
  }

  function ensureAudioNodes() {
    if (!audioCtx) return;
    if (!audioScriptNode && typeof audioCtx.createScriptProcessor === "function") {
      try {
        audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
        audioScriptNode.onaudioprocess = onAudioProcess;
        audioScriptNode.connect(audioCtx.destination);
        audioReadPtr = audioWritePtr;
      } catch (e) {
        console.warn("createScriptProcessor fail:", e);
      }
    }
  }

  function initAudioContext() {
    try {
      if (navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}

    if (audioCtx && audioCtx.state === "closed") {
      audioCtx = null;
      audioScriptNode = null;
    }
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        audioCtx = new AC();
      } catch (e) {
        return;
      }
    }

    if (audioCtx.state === "suspended") {
      audioCtx.resume().then(() => {
        ensureAudioNodes();
      }).catch(() => {});
    }

    // 播放 1 个采样的静音 BufferSource，强制彻底唤醒 iOS 底层物理音频硬件
    if (audioCtx && audioPrimes < 5) {
      audioPrimes++;
      try {
        const dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate);
        dummy.connect(audioCtx.destination);
        dummy.start(0);
      } catch (_) {}
    }

    ensureAudioNodes();
  }

  function activateAudio() {
    try {
      initAudioContext();
    } catch (_) {}
  }

  // 手机全事件捕获监听，用户任意点触瞬间激活 WebAudio
  ["touchstart", "touchend", "click", "keydown", "mousedown"].forEach((evt) => {
    document.addEventListener(evt, () => {
      activateAudio();
    }, { capture: true, passive: true });
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      activateAudio();
    }
  });

  function renderVideoFrame(buffer) {
    for (let i = 0; i < NES_W * NES_H; i++) {
      pixelBuf[i] = 0xff000000 | buffer[i];
    }
    offscreenCtx.putImageData(imgData, 0, 0);
  }

  function handleAudioSample(left, right) {
    if (audioAvailable() > AUDIO_BUF_SIZE - 4096) return;
    sampleBufL[audioWritePtr] = left;
    sampleBufR[audioWritePtr] = right;
    audioWritePtr = (audioWritePtr + 1) & (AUDIO_BUF_SIZE - 1);
  }

  // 虚拟按键状态缓存
  const rawButtons = {
    a: false,
    b: false,
    x: false,     // Turbo B (极速连掷飞斧)
    select: false,
    start: false,
    up: false,
    down: false,
    left: false,
    right: false
  };

  // 全局暴露 GGEMU_CORE 内核适配器
  window.GGEMU_CORE = {
    // 经典 FC 两键布局规范（遵从 AGENTS.md）
    pad: {
      layout: "two-button",
      stick: false,
      actions: [
        { id: "a", label: "A", sub: "跳跃", col: 2, row: 1 },
        { id: "b", label: "B", sub: "飞斧/奔跑", col: 1, row: 2 },
        { id: "x", label: "X", sub: "连发", col: 2, row: 0 }
      ],
      capsules: [
        { id: "select", label: "SELECT", width: 44 },
        { id: "start", label: "START", width: 44 }
      ]
    },

    video: function () {
      return { w: NES_W, h: NES_H };
    },

    source: function () {
      return offscreen;
    },

    activateAudio: activateAudio,
    resumeAudio: function () {
      if (audioCtx && audioCtx.state !== "running") {
        audioCtx.resume().catch(() => {});
      }
    },

    setMuted: function (m) {
      isMuted = !!m;
    },

    isMuted: function () {
      return isMuted;
    },

    saveState: function () {
      if (!nes) throw new Error("游戏未运行");
      return nes.toJSON();
    },

    loadState: function (state) {
      if (!nes) throw new Error("游戏未运行");
      if (!state) throw new Error("存档格式不兼容");
      nes.fromJSON(state);
      audioReadPtr = audioWritePtr;
    },

    getState: function () {
      if (!nes) throw new Error("游戏未运行");
      return nes.toJSON();
    },

    exportState: function () {
      if (!nes) throw new Error("游戏未运行");
      return JSON.stringify({
        v: 1,
        sys: "adventure-nes",
        t: Date.now(),
        state: nes.toJSON()
      });
    },

    importState: function (stateStr) {
      if (!nes) throw new Error("游戏未运行");
      const obj = JSON.parse(stateStr);
      if (obj && obj.state) {
        nes.fromJSON(obj.state);
        audioReadPtr = audioWritePtr;
      } else {
        throw new Error("存档格式错误");
      }
    },

    captureScreen: function () {
      if (!nes) throw new Error("游戏未运行");
      return offscreen;
    },

    renderTo: function (ctx, x, y, w, h) {
      if (!nes) return;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(offscreen, 0, 0, NES_W, NES_H, x, y, w, h);
    },

    getNativeResolution: function () {
      return { width: NES_W, height: NES_H };
    },

    boot: function (romBase64, host) {
      isPaused = false;
      try {
        activateAudio();
        if (!window.NES_MODULE || !window.NES_MODULE.default) {
          throw new Error("JSNES 内核未就绪 (NES_MODULE missing)");
        }
        const NESClass = window.NES_MODULE.default;

        nes = new NESClass({
          onFrame: renderVideoFrame,
          onAudioSample: handleAudioSample,
          sampleRate: 44100
        });

        const rawBase64 = (typeof romBase64 === "string" && romBase64.length > 100)
          ? romBase64
          : (typeof window.ADVENTURE_ROM_BASE64 === "string" && window.ADVENTURE_ROM_BASE64.length > 100)
            ? window.ADVENTURE_ROM_BASE64
            : (typeof window.ROM_DATA === "string" && window.ROM_DATA.length > 100)
              ? window.ROM_DATA
              : "";

        const rawBin = atob(rawBase64);
        if (!rawBin || rawBin.length < 1000) {
          throw new Error("ROM 镜像缺失，请检查 rom.js");
        }

        nes.loadROM(rawBin);
        isBooted = true;

        // 预热 5 帧完成 PPU 图层就绪并开始播放经典开场背景音
        for (let f = 0; f < 5; f++) nes.frame();
        audioReadPtr = audioWritePtr;

        lastTime = performance.now();
        isPaused = false;
        console.log("高桥名人的冒险岛 JSNES 内核启动成功");

        if (host && typeof host.onReady === "function") {
          host.onReady();
        }
      } catch (err) {
        console.error("boot 启动失败:", err);
        if (host && typeof host.onError === "function") {
          host.onError(err);
        }
        throw err;
      }
    },

    tick: function () {
      if (!isBooted || !nes || isPaused) return;

      const now = performance.now();
      if (!lastTime) {
        lastTime = now;
        return;
      }
      const dt = Math.min(now - lastTime, 250) * speedMultiplier;
      lastTime = now;
      accumulator += dt;

      turboTimer = (turboTimer + 1) % 6;
      const turboPulse = rawButtons.x && (turboTimer < 3);

      // 8 帧按键防漏保底
      const effectiveStart = rawButtons.start || (startHoldFrames > 0);
      if (startHoldFrames > 0) startHoldFrames--;

      const effectiveSelect = rawButtons.select || (selectHoldFrames > 0);
      if (selectHoldFrames > 0) selectHoldFrames--;

      // 严格使用 JSNES 标准按键 API
      const setBtn = (btnIndex, isDown) => {
        if (isDown) {
          nes.buttonDown(1, btnIndex);
        } else {
          nes.buttonUp(1, btnIndex);
        }
      };

      setBtn(NES_BTN.start, effectiveStart);
      setBtn(NES_BTN.select, effectiveSelect);
      setBtn(NES_BTN.a, rawButtons.a);
      setBtn(NES_BTN.b, rawButtons.b || turboPulse);
      setBtn(NES_BTN.up, rawButtons.up);
      setBtn(NES_BTN.down, rawButtons.down);
      setBtn(NES_BTN.left, rawButtons.left);
      setBtn(NES_BTN.right, rawButtons.right);

      let stepCount = 0;
      const maxSteps = 3 * speedMultiplier;
      while (accumulator >= FRAME_MS && stepCount < maxSteps) {
        accumulator -= FRAME_MS;
        stepCount++;
        applyCheats();
        nes.frame();
      }

      if (accumulator >= FRAME_MS) {
        accumulator = 0;
      }
    },

    setSpeed: function (mul) {
      speedMultiplier = Math.max(1, mul || 1);
    },

    getSpeed: function () {
      return speedMultiplier;
    },

    setButton: function (btn, down) {
      activateAudio();
      if (!btn) return;
      const norm = String(btn || "").toLowerCase().replace(/^btn-/, "");

      if (norm === "start") {
        rawButtons.start = !!down;
        if (down) startHoldFrames = 8; // 保底维持 8 帧，确保 100% 触发进关
      } else if (norm === "select") {
        rawButtons.select = !!down;
        if (down) selectHoldFrames = 8; // 保底维持 8 帧
      } else if (norm === "a") {
        rawButtons.a = !!down;
      } else if (norm === "b") {
        rawButtons.b = !!down;
      } else if (norm === "x") {
        rawButtons.x = !!down;
      } else if (rawButtons.hasOwnProperty(norm)) {
        rawButtons[norm] = !!down;
      }
    },

    setPause: function (p) {
      isPaused = p;
    },

    isPaused: function () {
      return isPaused;
    },

    reset: function () {
      if (nes) {
        cheatBackup.reserve = null;
        cheatBackup.weapon = null;
        nes.reset();
        audioReadPtr = audioWritePtr;
      }
    },

    // 录屏音频接入接口：将实时 WebAudio 输出流分流提供给 MediaRecorder
    connectRecordingAudio: function () {
      initAudioContext();
      if (!audioCtx) return null;
      ensureAudioNodes();
      if (!audioScriptNode || typeof audioCtx.createMediaStreamDestination !== "function") {
        return null;
      }
      try {
        const dest = audioCtx.createMediaStreamDestination();
        audioScriptNode.connect(dest);
        const tracks = dest.stream.getAudioTracks();
        return tracks && tracks.length ? tracks[0] : null;
      } catch (err) {
        console.error("接入录制音轨失败:", err);
        return null;
      }
    },

    audioDiag: function () {
      return {
        ok: audioCallbacks > 0 && !!audioCtx && audioCtx.state === "running",
        contextState: audioCtx ? audioCtx.state : "none",
        sampleRate: audioCtx ? audioCtx.sampleRate : 0,
        callbacks: audioCallbacks,
        nodeAttached: !!audioScriptNode,
        primes: audioPrimes
      };
    },

    getCheats: function () {
      return [
        { id: 'reserve', group: '生存续航', name: '生命数加满', desc: '保持 9 条生命储备，随时可取消恢复原版挑战次数', active: !!cheatOpts.reserve },
        { id: 'fruit', group: '生存续航', name: '热带水果体力', desc: '保持体力槽饱满，避免奔跑途中饥饿掉血', active: !!cheatOpts.fruit },
        { id: 'shield', group: '生存续航', name: '星光护体', desc: '开启闪光防护状态，免疫撞怪与滚石伤害', active: !!cheatOpts.shield },
        { id: 'fire', group: '武器与坐骑', name: '火球神装', desc: '装备强力火球武器，可击碎石头障碍与前方怪物', active: !!cheatOpts.fire },
        { id: 'axe', group: '武器与坐骑', name: '石斧开局装备', desc: '关卡中保持携带石斧，不必空手闯关', active: !!cheatOpts.axe },
        { id: 'skate', group: '武器与坐骑', name: '滑板冲刺', desc: '随时踏上滑板高速冲关，取消后恢复步行状态', active: !!cheatOpts.skate },
        {
          id: 'guide',
          group: '过关指南',
          type: 'guide',
          name: '操作技巧与选关秘诀',
          shortDesc: '滑板减速技巧、藏蛋分布与第八关实用攻略',
          btnText: '查看攻略',
          desc: '一、核心操作技巧\n1. 踩上滑板后若遇到窄平台，按住【←】或【↓】可适当减速稳住节奏，配合长按【A】完成大跳。\n2. 按住【B】奔跑加速可跳得更远，第 8 关等长距悬崖必须助跑起跳。\n\n二、隐藏蛋与道具要点\n1. 空手跳跃时若画面突然闪出隐藏蛋，通常藏着滑板、蜂蜜护身或加命红心。\n2. 红色火球比石斧射程更稳，还能击碎拦路的岩石。\n\n三、快速闯关建议\n建议先勾选「生命数加满」与「热带水果体力」熟悉跳跃节奏；卡关时可再配合「火球神装」或「星光护体」轻松通关，随时可取消恢复原版体验。'
        }
      ];
    },
    setCheat: function (id, on) {
      if (!(id in cheatOpts)) return;
      cheatOpts[id] = !!on;
      if (cheatOpts[id]) {
        applyCheats();
        return;
      }
      if (!nes || !nes.cpu || !nes.cpu.mem) return;
      const mem = nes.cpu.mem;
      if (!isAdventure1Stage(mem)) return;
      if (id === 'reserve') {
        if (cheatBackup.reserve !== null) {
          mem[0x003F] = Math.min(mem[0x003F], cheatBackup.reserve);
          cheatBackup.reserve = null;
        }
      } else if (id === 'fruit') {
        if (mem[0x0011] > 8) mem[0x0011] = 8;
      } else if (id === 'shield') {
        mem[0x0075] = 0;
      } else if (id === 'skate') {
        mem[0x006E] = 0;
      } else if (id === 'fire') {
        if (cheatOpts.axe) {
          mem[0x00FD] = 1;
        } else {
          mem[0x00FD] = cheatBackup.weapon !== null ? cheatBackup.weapon : 0;
          cheatBackup.weapon = null;
        }
      } else if (id === 'axe') {
        if (!cheatOpts.fire) {
          mem[0x00FD] = cheatBackup.weapon !== null ? cheatBackup.weapon : 0;
          cheatBackup.weapon = null;
        }
      }
    }
  };
}();
