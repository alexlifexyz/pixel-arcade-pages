/**
 * core.js - 《激龟快打 SFC / 忍者神龟：锦标赛格斗》(jojo-sfc) 掌机内核适配器
 *
 * 研发规范与契约实现:
 * 1. 标准钻石四键掌机 (layout: "diamond", stick: false)
 * 2. 细长中文胶囊功能键 (「选择」与「开始」，8 帧触控防漏脉冲缓冲)
 * 3. B 键弱踢、A 键强踢、Y 键弱拳、X 键强拳，L/R 肩键
 * 4. 3× 加速单步推进: speedMultiplier > 1 时单帧额外执行 (speedMultiplier - 1) 次单步推进
 * 5. 开机秒开脉冲穿透，直达 100% 全彩大标题
 * 6. 现代 32768 环形缓冲区 (Ring Buffer) + onaudioprocess 线性插值重采样
 * 7. iOS WebKit 6 阶段 DAC 通电破冰 + 四重硬件级静音锁 + 59s 录屏音频闭环 (connectRecordingAudio)
 * 8. 即时存档/读档标准双接口契约 (exportState / importState) 配合 LZString 压缩
 * 9. core.reset() 纯内存重置并预热秒开标题
 * 10. 设置与声音彻底解耦，严禁私自监听底栏 DOM
 */

(function() {
  "use strict";

  // SFC 手柄按键掩码定义 (Super Nintendo Controller 1)
  const SFC_BTN_MASK = {
    up: 2048,
    down: 1024,
    left: 512,
    right: 256,
    a: 128,      // A 键: 强踢
    b: 32768,    // B 键: 弱踢
    x: 64,       // X 键: 强拳
    y: 16384,    // Y 键: 弱拳
    l: 32,       // L 键: 挑衅/辅助
    r: 16,       // R 键: 挑衅/辅助
    start: 4096, // 开始键
    select: 8192 // 选择键
  };

  // 原始按键状态 (1P & 2P 独立)
  const rawButtons = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,
    b: false,
    x: false,
    y: false,
    l: false,
    r: false,
    start: false,
    select: false
  };
  const rawButtonsP2 = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,
    b: false,
    x: false,
    y: false,
    l: false,
    r: false,
    start: false,
    select: false
  };

  // 功能键 8 帧触控防漏缓冲
  let startHoldFrames = 0;
  let selectHoldFrames = 0;
  let startHoldFramesP2 = 0;
  let selectHoldFramesP2 = 0;

  // 画面渲染规格 (SFC 标准解析度: 256x224)
  const SCREEN_WIDTH = 256;
  const SCREEN_HEIGHT = 224;

  // 启用外部单一 rAF 主循环模式，阻止 sfc.min.js 创建第二条 rAF 或空壳 AudioContext
  window.SUPERNINTENDO_EXTERNAL_LOOP = true;

  // 模拟器状态与时间累加
  let isBooted = false;
  let speedMultiplier = 1;
  let hostCallbacks = null;
  let lastRenderTime = 0;
  const SFC_FRAME_MS = 1000 / 60.0988;

  // ==========================================
  // 现代 32768 环形缓冲区 (Ring Buffer) 音频架构
  // ==========================================
  const RING_SIZE = 32768;
  const ringBufferL = new Float32Array(RING_SIZE);
  const ringBufferR = new Float32Array(RING_SIZE);
  let audioWritePtr = 0;
  let audioReadPtr = 0.0;
  let lastTogglePos = -1;
  let primeCount = 0;

  let audioCtx = null;
  let audioScriptNode = null;
  let masterGainNode = null;
  let recTapGain = null;
  let mediaStreamDest = null;
  let isMute = false;

  // 读取持久化静音配置
  try {
    if (typeof localStorage !== "undefined") {
      const savedSettings = localStorage.getItem("ggemu_settings");
      if (savedSettings) {
        const parsed = JSON.parse(savedSettings);
        if (parsed && typeof parsed.sound === "boolean") {
          isMute = !parsed.sound;
        }
      }
    }
  } catch (_) {}

  // 掌机外壳按键布局配置 (严格遵守 diamond 规范与黄金自适应黑框间距)
  const padConfig = {
    name: "JOJO奇妙冒险SFC",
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
      { id: "btn-b", key: "B", label: "B", color: "yellow" },
      { id: "btn-a", key: "A", label: "A", color: "red" },
      { id: "btn-x", key: "X", label: "X", color: "green" },
      { id: "btn-y", key: "Y", label: "Y", color: "blue" }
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

  // Base64 转 ArrayBuffer
  function base64ToArrayBuffer(base64) {
    const binaryStr = window.atob(base64);
    const len = binaryStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    return bytes.buffer;
  }

  // 复用底层视图，避免每帧重复构造 TypedArray 产生 GC 抖动
  let audioHeapI32 = null;
  let audioHeapBuf = null;
  let audioSoundPtr = -1;
  let audioSoundF32 = null;
  // 依据实际产流速率动态校准播放时钟，掉帧降速时自动同步避免长期欠载咔哒声
  let measuredProdRate = 35900;
  let prodWinSamples = 0;
  let prodWinStart = 0;

  // Ping-Pong 双缓冲精准翻转推流 (比率严格保持 1:1 杜绝重复帧与积压)
  function pushAudioSamples(ptr, heapF32) {
    if (!ptr || !heapF32) return;
    const mod = window.SuperNintendoModule;
    if (!mod || !mod.HEAP8) return;

    if (!audioHeapI32 || audioHeapBuf !== mod.HEAP8.buffer) {
      audioHeapI32 = new Int32Array(mod.HEAP8.buffer);
      audioHeapBuf = mod.HEAP8.buffer;
      audioSoundPtr = -1;
      audioSoundF32 = null;
    }
    const curToggle = audioHeapI32[24052];
    if (curToggle === lastTogglePos) {
      // 这一帧 C 内核在累加未产出新 2048 块，直接跳过
      return;
    }
    lastTogglePos = curToggle;

    if (audioSoundPtr !== ptr || !audioSoundF32) {
      audioSoundF32 = new Float32Array(heapF32.buffer, ptr, 4096);
      audioSoundPtr = ptr;
    }
    const soundBuf = audioSoundF32;
    const nowMs = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    if (!prodWinStart) prodWinStart = nowMs;
    prodWinSamples += 2048;
    if (nowMs - prodWinStart >= 1000) {
      const span = nowMs - prodWinStart;
      if (span <= 2500) {
        const measured = prodWinSamples * 1000 / span;
        if (measured >= 12000 && measured <= 40000) {
          measuredProdRate = measuredProdRate * 0.6 + measured * 0.4;
        }
      }
      prodWinSamples = 0;
      prodWinStart = nowMs;
    }
    for (let i = 0; i < 2048; i++) {
      ringBufferL[audioWritePtr] = soundBuf[i];
      ringBufferR[audioWritePtr] = soundBuf[i + 2048];
      audioWritePtr = (audioWritePtr + 1) & (RING_SIZE - 1);
    }
  }

  // 挂载全局音频钩子，接收 sfc.min.js 的音频数据
  window.SUPERNINTENDO_AUDIO_HOOK = pushAudioSamples;

  // onaudioprocess 线性插值重采样回调
  function onAudioProcess(e) {
    const outL = e.outputBuffer.getChannelData(0);
    const outR = e.outputBuffer.getChannelData(1);
    const outLen = outL.length;

    // 四重硬件级静音锁
    if (isMute) {
      for (let i = 0; i < outLen; i++) {
        outL[i] = 0.0;
        outR[i] = 0.0;
      }
      return;
    }

    const hostSampleRate = (audioCtx && audioCtx.sampleRate) ? audioCtx.sampleRate : 44100;
    // 使用实测产流速率作为基准时钟，与内核真实产率对齐，消除长期慢漏与降频欠载
    const sfcSampleRate = measuredProdRate;
    const baseStep = sfcSampleRate / hostSampleRate;

    // 计算当前环形缓冲区内可用采样量
    let available = audioWritePtr - Math.floor(audioReadPtr);
    if (available < 0) available += RING_SIZE;

    // 缓冲区保护: 若积压超过 24576 样本，回落到 8192（约 228ms）抗震水位，避免一两次掉帧就触发欠载
    if (available > 24576) {
      audioReadPtr = (audioWritePtr - 8192 + RING_SIZE) & (RING_SIZE - 1);
      available = 8192;
    }

    // 自适应采样时钟: 低水位略放慢消费回填缓冲，高水位略加快回落，最大偏移 1.5% 听感不可察
    let step = baseStep;
    if (available < 4096) step = baseStep * 0.985;
    else if (available < 6144) step = baseStep * 0.994;
    else if (available > 14336) step = baseStep * 1.005;

    if (available < 2) {
      for (let i = 0; i < outLen; i++) {
        outL[i] = 0.0;
        outR[i] = 0.0;
      }
      return;
    }

    // 线性插值重采样（按实际可用量截断，缺口只补零不整块静音）
    const startRead = audioReadPtr;
    let i = 0;
    for (; i < outLen; i++) {
      let dist = audioReadPtr - startRead;
      if (dist < 0) dist += RING_SIZE;
      if (dist >= available - 1) break;

      const idx0 = Math.floor(audioReadPtr);
      const idx1 = (idx0 + 1) & (RING_SIZE - 1);
      const frac = audioReadPtr - idx0;

      const sL0 = ringBufferL[idx0];
      const sL1 = ringBufferL[idx1];
      const sR0 = ringBufferR[idx0];
      const sR1 = ringBufferR[idx1];

      outL[i] = sL0 + (sL1 - sL0) * frac;
      outR[i] = sR0 + (sR1 - sR0) * frac;

      audioReadPtr += step;
      if (audioReadPtr >= RING_SIZE) audioReadPtr -= RING_SIZE;
    }
    if (i < outLen) {
      for (; i < outLen; i++) {
        outL[i] = 0.0;
        outR[i] = 0.0;
      }
      audioReadPtr = audioWritePtr;
    }
  }

  // 统一音频激活与初始化
  function activateAudio() {
    // 1. iOS AudioSession 提权至 playback (穿透 iPhone 侧边静音物理开关)
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}

    // 2. 借助 audio 标签唤醒系统媒体通道
    try {
      if (typeof document !== "undefined") {
        const bgmEl = document.getElementById("bgm-unlocker");
        if (bgmEl && bgmEl.paused) {
          bgmEl.play().catch(function() {});
        }
      }
    } catch (_) {}

    if (audioCtx && audioCtx.state === "closed") {
      audioCtx = null;
      audioScriptNode = null;
      masterGainNode = null;
      recTapGain = null;
      mediaStreamDest = null;
      window.SUPERNINTENDO_AUDIO_CONTEXT = null;
      window.SUPERNINTENDO_MASTER_GAIN = null;
    }

    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      try {
        audioCtx = new AudioContextClass();
      } catch (_) {
        audioCtx = null;
        return;
      }

      masterGainNode = audioCtx.createGain();
      masterGainNode.gain.value = isMute ? 0.0 : 1.0;
      masterGainNode.connect(audioCtx.destination);
      recTapGain = audioCtx.createGain();
      recTapGain.gain.value = 1.0;
      masterGainNode.connect(recTapGain);
      window.SUPERNINTENDO_AUDIO_CONTEXT = audioCtx;
      window.SUPERNINTENDO_MASTER_GAIN = masterGainNode;
    }

    if (!isMute && audioCtx && audioCtx.state !== "running" && audioCtx.state !== "closed") {
      try { audioCtx.resume().catch(function() {}); } catch (_) {}
    }

    // 3. 移动端 WebKit DAC 通电破冰 (播放 1 样本微脉冲解锁 CoreAudio 硬件总线)
    if (!isMute && audioCtx && primeCount < 6) {
      primeCount++;
      try {
        const dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || 44100);
        dummy.connect(audioCtx.destination);
        if (dummy.start) dummy.start(0);
        else if (dummy.noteOn) dummy.noteOn(0);
      } catch (_) {}
    }

    // 4. 小红书客户端沙盒静音锁穿透
    if (!isMute) {
      try {
        if (typeof window !== "undefined" && window.xhs && window.xhs.miniTool && typeof window.xhs.miniTool.enableAudio === "function") {
          (function(){ var c = (typeof gba !== "undefined" && gba && gba.audio && gba.audio.context) || (typeof audioCtx !== "undefined" && audioCtx) || (typeof audioContext !== "undefined" && audioContext); if (c && c.state === "running" && window.__ggEnableAudioTs) return; if (!c && window.__ggEnableAudioTs && Date.now() - window.__ggEnableAudioTs < 2500) return; window.__ggEnableAudioTs = Date.now(); window.xhs.miniTool.enableAudio(); })();
        }
      } catch (_) {}
    }

    // 5. 在当前手势调用栈内直接同步创建并挂载 scriptNode
    if (audioCtx && !audioScriptNode) {
      try {
        if (typeof audioCtx.createScriptProcessor === "function") {
          audioScriptNode = audioCtx.createScriptProcessor(2048, 0, 2);
          audioScriptNode.onaudioprocess = onAudioProcess;
          if (masterGainNode) {
            audioScriptNode.connect(masterGainNode);
          } else {
            audioScriptNode.connect(audioCtx.destination);
          }
          if (mediaStreamDest && recTapGain) {
            try { recTapGain.connect(mediaStreamDest); } catch (_) {}
          }
          audioReadPtr = audioWritePtr;
        }
      } catch (e) {
        console.warn("[SFC Audio] createScriptProcessor error:", e);
      }
    }
  }

  // 注册全量手势监听与前后台切回多重自愈 (防录屏发笔记返回失声)
  if (typeof window !== "undefined") {
    const AUDIO_GESTURES = ["touchstart", "touchend", "click", "keydown", "mousedown"];
    AUDIO_GESTURES.forEach(function(evt) {
      window.addEventListener(evt, function() {
        if (isMute) return;
        if (!audioScriptNode || primeCount < 6 || (audioCtx && audioCtx.state !== "running")) {
          activateAudio();
        }
      }, { passive: true, capture: true });
      document.addEventListener(evt, function() {
        if (isMute) return;
        if (!audioScriptNode || primeCount < 6 || (audioCtx && audioCtx.state !== "running")) {
          activateAudio();
        }
      }, { passive: true, capture: true });
    });

    function scheduleRevive() {
      if (isMute) return;
      const revive = function(resetPtr) {
        if (isMute) return;
        activateAudio();
        // 仅在恢复时积压超过 8192 样本才裁剪旧数据，避免把正常缓冲清空造成返回后连续断音
        if (resetPtr) {
          let avail = audioWritePtr - Math.floor(audioReadPtr);
          if (avail < 0) avail += RING_SIZE;
          if (avail > 8192) {
            audioReadPtr = (audioWritePtr - 4096 + RING_SIZE) & (RING_SIZE - 1);
          }
        }
      };
      revive(true);
      setTimeout(function() { revive(false); }, 120);
      setTimeout(function() { revive(false); }, 450);
      setTimeout(function() { revive(false); }, 1100);
    }
    window.addEventListener("pageshow", scheduleRevive, { passive: true });
    window.addEventListener("focus", scheduleRevive, { passive: true });
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", function() {
        if (!document.hidden) scheduleRevive();
      }, { passive: true });
    }
  }

  function buildSfcMask(btnMap, stHold, selHold) {
    let mask = 0;
    if (btnMap.up) mask |= SFC_BTN_MASK.up;
    if (btnMap.down) mask |= SFC_BTN_MASK.down;
    if (btnMap.left) mask |= SFC_BTN_MASK.left;
    if (btnMap.right) mask |= SFC_BTN_MASK.right;
    if (btnMap.a) mask |= SFC_BTN_MASK.a;
    if (btnMap.b) mask |= SFC_BTN_MASK.b;
    if (btnMap.x) mask |= SFC_BTN_MASK.x;
    if (btnMap.y) mask |= SFC_BTN_MASK.y;
    if (btnMap.l) mask |= SFC_BTN_MASK.l;
    if (btnMap.r) mask |= SFC_BTN_MASK.r;
    if (btnMap.start || stHold > 0) mask |= SFC_BTN_MASK.start;
    if (btnMap.select || selHold > 0) mask |= SFC_BTN_MASK.select;
    return mask;
  }

  // 同步原生 SFC 手柄掩码 (1P & 2P)
  function syncKeyInput() {
    window.SUPERNINTENDO_KEY_INPUT_1 = buildSfcMask(rawButtons, startHoldFrames, selectHoldFrames);
    window.SUPERNINTENDO_KEY_INPUT_2 = buildSfcMask(rawButtonsP2, startHoldFramesP2, selectHoldFramesP2);
  }

  // 掌机内核导出对象
  const coreInstance = {
    name: "JOJO奇妙冒险SFC",

    // 按键布局与工业设计规范配置
    get pad() {
      return padConfig;
    },

    // 离屏渲染源与规格契约
    source: function() {
      return window.SUPERNINTENDO_CANVAS || null;
    },

    video: function() {
      return {
        w: SCREEN_WIDTH,
        h: SCREEN_HEIGHT
      };
    },

    // 内核初始化与启动契约
    boot: function(romBase64, host) {
      hostCallbacks = host || null;

      // 提取 ROM 数据
      let romBuffer = null;
      if (window.ROM_BUFFER instanceof ArrayBuffer) {
        romBuffer = window.ROM_BUFFER;
      } else if (window.ROM_DATA instanceof ArrayBuffer) {
        romBuffer = window.ROM_DATA;
      } else if (typeof window.ROM_DATA === "string" && window.ROM_DATA.length > 100) {
        romBuffer = base64ToArrayBuffer(window.ROM_DATA);
      } else if (typeof romBase64 === "string" && romBase64.length > 100) {
        romBuffer = base64ToArrayBuffer(romBase64);
      }

      if (!romBuffer) {
        console.error("[SFC Core] Missing valid ROM buffer data");
        return;
      }

      // 异步守护等待 asm.js 模块完全初始化
      const waitAndBoot = function() {
        const mod = window.SuperNintendoModule;
        if (!mod || typeof mod._my_malloc !== "function" || typeof mod._startWithRom !== "function") {
          setTimeout(waitAndBoot, 30);
          return;
        }

        try {
          // 确保 DOM 容器存在
          let containerEl = document.getElementById("sfc-container") || document.getElementById("sfc-viewport-container");
          if (!containerEl && typeof document.createElement === "function") {
            try {
              containerEl = document.createElement("div");
              containerEl.id = "sfc-container";
              containerEl.style.display = "none";
              (document.body || document.documentElement || document).appendChild(containerEl);
            } catch (_) {}
          }
          const targetContainerId = (containerEl && typeof containerEl.id === "string" && containerEl.id) ? containerEl.id : "sfc-container";

          // 挂载 ROM 并初始化模拟器 (禁用 sfc.min.js 自主 rAF 与空壳 AudioContext)
          window.SUPERNINTENDO_EXTERNAL_LOOP = true;
          activateAudio();
          if (typeof window.embedSuperNintendo === "function") {
            window.embedSuperNintendo({
              name: "JOJO奇妙冒险SFC",
              rom: romBuffer,
              container: targetContainerId
            });
          }

          // 核心秒开脉冲穿透: 穿透 Konami 版权与开场片头，直达标题画面
          if (typeof window.stepSuperNintendoFrame === "function") {
            for (let f = 0; f < 360; f++) {
              if (f % 90 < 12) {
                window.SUPERNINTENDO_KEY_INPUT_1 = SFC_BTN_MASK.start | SFC_BTN_MASK.a;
              } else {
                window.SUPERNINTENDO_KEY_INPUT_1 = 0;
              }
              window.stepSuperNintendoFrame();
            }
            window.SUPERNINTENDO_KEY_INPUT_1 = 0;
          }
          if (typeof window.stepSuperNintendoRenderFrame === "function") {
            window.stepSuperNintendoRenderFrame();
          }

          lastRenderTime = 0;
          isBooted = true;

          // 触发外壳就绪渲染循环
          if (hostCallbacks && typeof hostCallbacks.onReady === "function") {
            hostCallbacks.onReady();
          }
        } catch (err) {
          console.error("[SFC Core] Boot exception:", err);
          if (hostCallbacks && typeof hostCallbacks.onReady === "function") {
            hostCallbacks.onReady();
          }
        }
      };

      waitAndBoot();
      return true;
    },

    // 外壳触摸分发标准契约 (setButton 与前缀规整化，支持 1P / 2P)
    setButton: function(btnId, isPressed, player) {
      if (isPressed) {
        activateAudio();
      }

      const isP2 = (player === 2 || String(btnId || "").startsWith("p2_"));
      const norm = String(btnId || "").toLowerCase().replace(/^btn-/, "").replace(/^p[12]_/, "");
      const pressed = !!isPressed;
      const target = isP2 ? rawButtonsP2 : rawButtons;

      if (target.hasOwnProperty(norm)) {
        target[norm] = pressed;

        // 家用机功能键 8 帧防漏缓冲
        if (norm === "start" && pressed) {
          if (isP2) startHoldFramesP2 = 8;
          else startHoldFrames = 8;
        }
        if (norm === "select" && pressed) {
          if (isP2) selectHoldFramesP2 = 8;
          else selectHoldFrames = 8;
        }

        syncKeyInput();
      }
    },

    // 外壳主循环驱动契约 (单步推进与加速时间积分)
    tick: function() {
      // 守护内核主循环存活 (防失焦休眠假死)
      window.SUPERNINTENDO_GAME_RUNNING = true;

      // 维护 8 帧防漏缓冲倒计时 (1P & 2P)
      let holdChanged = false;
      if (startHoldFrames > 0 && !rawButtons.start) {
        startHoldFrames--;
        holdChanged = true;
      }
      if (selectHoldFrames > 0 && !rawButtons.select) {
        selectHoldFrames--;
        holdChanged = true;
      }
      if (startHoldFramesP2 > 0 && !rawButtonsP2.start) {
        startHoldFramesP2--;
        holdChanged = true;
      }
      if (selectHoldFramesP2 > 0 && !rawButtonsP2.select) {
        selectHoldFramesP2--;
        holdChanged = true;
      }
      if (holdChanged) {
        syncKeyInput();
      }

      // 单一 rAF 主循环驱动: 60.0988fps 精准节流并在 paintFrame drawImage 之前完成 putImageData + audio hook
      const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
      if (lastRenderTime === 0) {
        lastRenderTime = now;
      }
      const elapsed = now - lastRenderTime;
      if (elapsed >= SFC_FRAME_MS - 1) {
        if (elapsed > SFC_FRAME_MS * 3) {
          lastRenderTime = now;
        } else {
          lastRenderTime += SFC_FRAME_MS;
        }
        // 3× 加速先额外推进逻辑帧，最后执行带渲染帧的步进
        if (speedMultiplier > 1 && typeof window.stepSuperNintendoFrame === "function") {
          const extraSteps = speedMultiplier - 1;
          for (let i = 0; i < extraSteps; i++) {
            window.stepSuperNintendoFrame();
          }
        }
        if (typeof window.stepSuperNintendoRenderFrame === "function") {
          window.stepSuperNintendoRenderFrame();
        }
        return true;
      }
      return false;
    },

    // 速度倍率设置契约
    setSpeed: function(multiplier) {
      speedMultiplier = Math.max(1, Math.min(3, multiplier || 1));
    },

    setSpeedMultiplier: function(multiplier) {
      this.setSpeed(multiplier);
    },

    // 纯内存即时存档导出契约
    exportState: function() {
      try {
        if (typeof window.getSuperNintendoState === "function") {
          const stateBuf = window.getSuperNintendoState();
          if (!stateBuf || !stateBuf.length) return null;

          let binaryStr = "";
          const len = stateBuf.length;
          const chunkSize = 8192;
          for (let i = 0; i < len; i += chunkSize) {
            const chunk = stateBuf.subarray(i, Math.min(i + chunkSize, len));
            binaryStr += String.fromCharCode.apply(null, chunk);
          }

          if (window.LZString && typeof window.LZString.compressToBase64 === "function") {
            return window.LZString.compressToBase64(binaryStr);
          }
          return window.btoa(binaryStr);
        }
      } catch (e) {
        console.error("[SFC exportState error]", e);
      }
      return null;
    },

    // 纯内存即时存档载入契约
    importState: function(rawStateStr) {
      try {
        if (!rawStateStr || typeof window.setSuperNintendoState !== "function") return false;

        let binaryStr = "";
        if (window.LZString && typeof window.LZString.decompressFromBase64 === "function") {
          binaryStr = window.LZString.decompressFromBase64(rawStateStr);
        }
        if (!binaryStr) {
          binaryStr = window.atob(rawStateStr);
        }
        if (!binaryStr) return false;

        const len = binaryStr.length;
        const stateBuf = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          stateBuf[i] = binaryStr.charCodeAt(i);
        }

        const ok = window.setSuperNintendoState(stateBuf);
        return !!ok;
      } catch (e) {
        console.error("[SFC importState error]", e);
        return false;
      }
    },

    // 纯内存重置复位契约
    reset: function() {
      try {
        if (typeof window.resetSuperNintendo === "function") {
          window.resetSuperNintendo();
        }

        // 清理按键状态 (1P & 2P)
        for (const k in rawButtons) {
          if (rawButtons.hasOwnProperty(k)) rawButtons[k] = false;
        }
        for (const k in rawButtonsP2) {
          if (rawButtonsP2.hasOwnProperty(k)) rawButtonsP2[k] = false;
        }
        startHoldFrames = 0;
        selectHoldFrames = 0;
        startHoldFramesP2 = 0;
        selectHoldFramesP2 = 0;
        window.SUPERNINTENDO_KEY_INPUT_1 = 0;
        window.SUPERNINTENDO_KEY_INPUT_2 = 0;

        // 秒开穿透步进 240 帧直达全彩标题
        if (typeof window.stepSuperNintendoFrame === "function") {
          for (let f = 0; f < 360; f++) {
            if (f % 90 < 12) {
              window.SUPERNINTENDO_KEY_INPUT_1 = SFC_BTN_MASK.start | SFC_BTN_MASK.a;
            } else {
              window.SUPERNINTENDO_KEY_INPUT_1 = 0;
            }
            window.stepSuperNintendoFrame();
          }
          window.SUPERNINTENDO_KEY_INPUT_1 = 0;
        }
        if (typeof window.stepSuperNintendoRenderFrame === "function") {
          window.stepSuperNintendoRenderFrame();
        }
        lastRenderTime = 0;
        audioReadPtr = audioWritePtr;

        // 重新确保声音状态
        if (masterGainNode) {
          masterGainNode.gain.value = isMute ? 0.0 : 1.0;
        }
        if (!isMute) activateAudio();

        return true;
      } catch (err) {
        console.error("[SFC reset error]", err);
        return false;
      }
    },

    // 59s 录屏音频闭环契约
    getAudioNode: function() { return this.connectRecordingAudio(); },

    connectRecordingAudio: function() {
      activateAudio();
      if (!audioCtx || typeof audioCtx.createMediaStreamDestination !== "function") return null;

      try {
        const existingTracks = (mediaStreamDest && mediaStreamDest.stream) ? mediaStreamDest.stream.getAudioTracks() : null;
        const hasLive = existingTracks && existingTracks.length > 0 && existingTracks[0].readyState === "live";
        if (!hasLive) {
          if (mediaStreamDest && recTapGain) {
            try { recTapGain.disconnect(mediaStreamDest); } catch (_) {}
          }
          mediaStreamDest = audioCtx.createMediaStreamDestination();
          if (recTapGain) {
            try { recTapGain.connect(mediaStreamDest); } catch (_) {}
          } else if (masterGainNode) {
            try { masterGainNode.connect(mediaStreamDest); } catch (_) {}
          }
        }
        if (mediaStreamDest && mediaStreamDest.stream) {
          const tracks = mediaStreamDest.stream.getAudioTracks();
          if (tracks && tracks.length > 0) {
            return tracks[0];
          }
        }
      } catch (err) {
        console.warn("[SFC connectRecordingAudio error]", err);
      }
      return null;
    },

    // 录屏结束后彻底释放 MediaStreamDestination，避免 iOS 音频会话停留在采集模式导致持续卡顿
    stopRecordingAudio: function() {
      try {
        if (mediaStreamDest) {
          if (recTapGain) {
            try { recTapGain.disconnect(mediaStreamDest); } catch (_) {}
          }
          if (masterGainNode) {
            try { masterGainNode.disconnect(mediaStreamDest); } catch (_) {}
          }
          try {
            const tracks = mediaStreamDest.stream ? mediaStreamDest.stream.getTracks() : [];
            for (let i = 0; i < tracks.length; i++) {
              try { tracks[i].stop(); } catch (_) {}
            }
          } catch (_) {}
        }
      } catch (_) {}
      mediaStreamDest = null;
    },

    // 手势破冰与音频恢复接口
    activateAudio: function() {
      activateAudio();
    },
    resumeAudio: function() {
      activateAudio();
    },

    // 适配 shell.js 的声音控制双向契约
    setMuted: function(muted) {
      isMute = !!muted;
      window.SUPERNINTENDO_SOUND_ENABLED = !isMute;
      if (masterGainNode) {
        masterGainNode.gain.value = isMute ? 0.0 : 1.0;
      }
      if (!isMute) activateAudio();
    },

    setMute: function(muted) {
      this.setMuted(muted);
    },

    setSound: function(enabled) {
      this.setMuted(!enabled);
    },

    isMuted: function() { return isMute; },
    isMute: function() { return isMute; },

    toggleMute: function() {
      this.setMuted(!isMute);
      return isMute;
    },

    // 焦点纯粹性契约
    ensureFocus: function() {
      if (typeof window !== "undefined" && window.focus) {
        try { window.focus(); } catch (_) {}
      }
    },

    // 内置英中菜单与按键对照（仅文字指引，不修改内存）
    getCheats: function() {
      var guideText =
        "【基础按键】\n" +
        "・方向键：移动角色 / 切换菜单选项\n" +
        "・A 键：确认 / 对话 / 调查\n" +
        "・B 键：取消 / 返回上一级菜单\n" +
        "・X 键：打开主菜单（状态/道具/队伍）\n" +
        "・START：进入游戏或跳过部分过场\n\n" +
        "【战斗指令英中对照】\n" +
        "・Attack（攻击）：普通物理攻击\n" +
        "・Stand（替身）：召唤替身发动专属能力\n" +
        "・Tactics -> Idea!（战术/灵感）：遇到强敌打不动时必试，常触发剧情破局\n" +
        "・Item（道具）：回复体力或解除异常状态\n" +
        "・Defend（防御）：减少本回合伤害\n" +
        "・Run（撤退）：尝试脱离普通遭遇战\n\n" +
        "【上手小贴士】\n" +
        "・本版本已打入完整英文补丁，剧情与菜单均为英文。\n" +
        "・挑战强敌前建议先点击底部「存档」即时保存进度。";
      return [
        {
          id: "jojo_cn_menu_guide",
          type: "guide",
          name: "英中菜单与按键对照",
          shortDesc: "点击展开英文界面、替身战斗与 Idea! 破局提示",
          btnText: "查看对照",
          title: "JOJO奇妙冒险SFC 英中对照",
          desc: guideText,
          text: guideText
        }
      ];
    },

    setCheat: function() {
      return false;
    }
  };

  // 全局导出适配器
  window.GGEMU_CORE = coreInstance;
})();
