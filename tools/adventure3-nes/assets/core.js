/**
 * core.js - 《冒险岛 3》(Adventure Island 3 / adventure3-nes) 掌机内核适配器
 *
 * 遵循标准避坑全书规范:
 * 1. 标准两键大药丸掌机 (layout: "two-button", stick: false)
 * 2. 经典按键映射:
 *    - 正圆 A 键: 跳跃 / 恐龙骑乘动作 (Jump / Dino Action)
 *    - 正圆 B 键: 投掷飞斧/回旋镖 / 按住冲刺加速 (Throw Axe / Dash)
 * 3. 细长中文胶囊键 (「选择」与「开始」，8帧按压缓冲，大热区)
 * 4. 双层底栏标准契约:
 *    - 第 1 层: 存档、3× 加速、设置、59s 录制
 *    - 第 2 层: 左侧【复位】(reset标准契约+纯内存重置预热)、右侧【声音】(四重硬件静音锁)
 * 5. 设置与声音彻底解耦，内核严禁私绑任何底栏 DOM 事件
 * 6. 3× 加速时间积分公式: dt = Math.min(now - lastTime, 250) * speedMultiplier
 * 7. 开机 25 帧轻量秒开预热穿透 (保证首屏 0.1s 直出全彩大标题)
 * 8. Web Audio 全手势破冰与 59s / 32MB 录屏音频闭环 (connectRecordingAudio 返回有效音轨)
 * 9. 即时存档/读档标准契约 (exportState / importState / saveState / loadState)
 * 10. 保持原汁原味机台纯净逻辑，纯原味街机手感
 */

(function() {
  "use strict";

  // NES 标准按键索引
  const NES_BTN = {
    a: 0,      // A 键: 跳跃 / 浮空
    b: 1,      // B 键: 投掷石斧 / 回旋镖 / 奔跑冲刺
    select: 2, // 选择键: 道具与恐龙选择
    start: 3,  // 开始键: 暂停 / 确认
    up: 4,     // 上: 向上爬藤蔓 / 进洞
    down: 5,   // 下: 下蹲 / 骑龙俯冲或缩壳
    left: 6,   // 左: 向左跑动
    right: 7   // 右: 向右跑动
  };

  // 原始按键状态
  const rawButtons = {
    up: false,
    down: false,
    left: false,
    right: false,
    a: false,
    b: false,
    select: false,
    start: false
  };

  // 胶囊键缓冲守卫 (8帧脉冲防漏按)
  let startHoldFrames = 0;
  let selectHoldFrames = 0;

  // 画面渲染尺寸
  const SCREEN_WIDTH = 256;
  const SCREEN_HEIGHT = 240;

  // 离屏渲染缓冲
  const offscreenCanvas = (typeof document !== "undefined" && document.createElement)
    ? document.createElement("canvas")
    : { width: SCREEN_WIDTH, height: SCREEN_HEIGHT, getContext: () => null };
  offscreenCanvas.width = SCREEN_WIDTH;
  offscreenCanvas.height = SCREEN_HEIGHT;
  const offscreenCtx = (typeof offscreenCanvas.getContext === "function")
    ? offscreenCanvas.getContext("2d", { alpha: false })
    : null;
  const offscreenImageData = offscreenCtx
    ? offscreenCtx.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT)
    : { data: new Uint32Array(SCREEN_WIDTH * SCREEN_HEIGHT) };
  const offscreenBuf32 = new Uint32Array(offscreenImageData.data.buffer);

  // 模拟器实例引用与 ROM 二进制缓存
  let nes = null;
  let cachedRomBinary = null;

  // 运行速度倍率与时间积分
  let speedMultiplier = 1;
  let lastTime = 0;
  let accumulator = 0;
  const FRAME_MS = 1000 / 60;

  // 通关攻略开关状态与可逆备份
  const cheatOpts = {
    reserve: false,
    fruit: false,
    crystal: false,
    bag: false,
    boomerang: false,
    axe: false,
    dinoRed: false,
    dinoWing: false,
    dinoBlue: false,
    dinoTrike: false,
    skate: false
  };
  const MOUNT_MAP = {
    dinoRed: 0x30,
    dinoWing: 0x50,
    dinoBlue: 0x40,
    dinoTrike: 0x60,
    skate: 0x70
  };
  let activeMountId = "";
  const cheatBackup = { lives394: null, lives8C: null, weapon: null, mount: null, bag: null };

  function isPrepScreen(mem) {
    return mem[0x008E] === 0 && mem[0x0078] === 2;
  }

  function isInStage(mem) {
    return mem[0x008E] === 15 && mem[0x0078] === 1;
  }

  function resolveMountId() {
    if (activeMountId && cheatOpts[activeMountId]) return activeMountId;
    const order = ["dinoRed", "dinoWing", "dinoBlue", "dinoTrike", "skate"];
    for (let i = 0; i < order.length; i++) {
      if (cheatOpts[order[i]]) return order[i];
    }
    return "";
  }

  function applyCheats() {
    if (!nes || !nes.cpu || !nes.cpu.mem) return;
    const mem = nes.cpu.mem;
    const inStage = isInStage(mem);
    const inPrep = isPrepScreen(mem);
    if (!inStage && !inPrep) return;

    if (cheatOpts.reserve) {
      if (cheatBackup.lives394 === null) {
        cheatBackup.lives394 = mem[0x0394];
        cheatBackup.lives8C = mem[0x008C];
      }
      if (mem[0x0394] < 9) mem[0x0394] = 9;
      if (mem[0x008C] < 9) mem[0x008C] = 9;
    }
    if (cheatOpts.bag) {
      if (!cheatBackup.bag) {
        cheatBackup.bag = [];
        for (let a = 0x0380; a <= 0x0387; a++) cheatBackup.bag.push(mem[a]);
      }
      for (let a = 0x0380; a <= 0x0387; a++) {
        if (mem[a] < 9) mem[a] = 9;
      }
    }
    if (!inStage) return;

    if (cheatOpts.fruit && mem[0x0390] < 16) mem[0x0390] = 16;
    if (cheatOpts.crystal) mem[0x038D] = 1;
    if (cheatOpts.boomerang) {
      if (cheatBackup.weapon === null) cheatBackup.weapon = mem[0x0081];
      mem[0x0081] = 2;
    } else if (cheatOpts.axe) {
      if (cheatBackup.weapon === null) cheatBackup.weapon = mem[0x0081];
      if (mem[0x0081] === 0) mem[0x0081] = 1;
    }
    const mId = resolveMountId();
    if (mId) {
      if (cheatBackup.mount === null) cheatBackup.mount = mem[0x007C];
      mem[0x007C] = MOUNT_MAP[mId];
    }
  }

  // Web Audio 环形缓冲区 (32768)
  const AUDIO_BUF_SIZE = 32768;
  const audioRingL = new Float32Array(AUDIO_BUF_SIZE);
  const audioRingR = new Float32Array(AUDIO_BUF_SIZE);
  let audioWritePtr = 0;
  let audioReadPtr = 0;
  let audioCtx = null;
  let audioScriptNode = null;
  let audioMediaDest = null;
  let audioPrimes = 0;
  let isMute = false;
  let audioCallbacks = 0;

  // 初始化 Web Audio
  function initAudioContext() {
    if (audioCtx) return;
    const AudioContextClass = (typeof window !== "undefined")
      ? (window.AudioContext || window.webkitAudioContext)
      : null;
    if (!AudioContextClass) return;

    try {
      audioCtx = new AudioContextClass({ latencyHint: "interactive" });
    } catch (_) {
      try {
        audioCtx = new AudioContextClass();
      } catch (e) {
        console.warn("AudioContext 初始化失败:", e);
        return;
      }
    }

    if (!audioCtx) return;

    const bufferSize = 2048;
    if (typeof audioCtx.createScriptProcessor === "function") {
      audioScriptNode = audioCtx.createScriptProcessor(bufferSize, 0, 2);
    } else if (typeof audioCtx.createJavaScriptNode === "function") {
      audioScriptNode = audioCtx.createJavaScriptNode(bufferSize, 0, 2);
    }

    if (audioScriptNode) {
      audioScriptNode.onaudioprocess = onAudioProcess;
      audioScriptNode.connect(audioCtx.destination);
    }
  }

  // 移动端全手势破冰激活
  function activateAudio() {
    if (isMute) return;

    try {
      if (typeof navigator !== "undefined" && navigator.audioSession) {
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

    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(function() {});
    }

    if (audioCtx && audioPrimes < 5) {
      audioPrimes++;
      try {
        const dummy = audioCtx.createBufferSource();
        dummy.buffer = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || 44100);
        dummy.connect(audioCtx.destination);
        dummy.start(0);
      } catch (_) {}
    }
  }

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    ["touchstart", "touchend", "click", "keydown", "mousedown"].forEach(function(evt) {
      document.addEventListener(evt, activateAudio, { capture: true, passive: true });
    });
  }

  function onAudioProcess(e) {
    audioCallbacks++;
    const outL = e.outputBuffer.getChannelData(0);
    const outR = e.outputBuffer.getChannelData(1);
    const count = outL.length;

    // 四重硬件静音锁：静音时直接全零输出
    if (isMute) {
      for (let i = 0; i < count; i++) {
        outL[i] = 0;
        outR[i] = 0;
      }
      return;
    }

    const avail = (audioWritePtr - audioReadPtr + AUDIO_BUF_SIZE) % AUDIO_BUF_SIZE;
    if (avail < count) {
      for (let i = 0; i < count; i++) {
        outL[i] = 0;
        outR[i] = 0;
      }
      return;
    }

    for (let i = 0; i < count; i++) {
      outL[i] = audioRingL[audioReadPtr];
      outR[i] = audioRingR[audioReadPtr];
      audioReadPtr = (audioReadPtr + 1) % AUDIO_BUF_SIZE;
    }
  }

  // 创建 NES 实例与挂载回调
  function createNESInstance(NESClass) {
    return new NESClass({
      onFrame: function(frameBuffer) {
        if (!offscreenCtx) return;
        for (let i = 0; i < 256 * 240; i++) {
          offscreenBuf32[i] = 0xFF000000 | frameBuffer[i];
        }
        offscreenCtx.putImageData(offscreenImageData, 0, 0);
      },
      onAudioSample: function(left, right) {
        if (isMute) return;
        const nextPtr = (audioWritePtr + 1) % AUDIO_BUF_SIZE;
        if (nextPtr !== audioReadPtr) {
          audioRingL[audioWritePtr] = left;
          audioRingR[audioWritePtr] = right;
          audioWritePtr = nextPtr;
        }
      },
      sampleRate: (audioCtx && audioCtx.sampleRate) ? audioCtx.sampleRate : 44100
    });
  }

  // 主循环步进函数
  function tick() {
    if (!nes) return;

    // 1. 胶囊键缓冲衰减
    const effectiveStart = rawButtons.start || (startHoldFrames > 0);
    if (startHoldFrames > 0) startHoldFrames--;

    const effectiveSelect = rawButtons.select || (selectHoldFrames > 0);
    if (selectHoldFrames > 0) selectHoldFrames--;

    // 2. 将按键状态写入 NES 控制器
    const setBtn = (btnIndex, isDown) => {
      if (isDown) {
        nes.buttonDown(1, btnIndex);
      } else {
        nes.buttonUp(1, btnIndex);
      }
    };

    setBtn(NES_BTN.up, rawButtons.up);
    setBtn(NES_BTN.down, rawButtons.down);
    setBtn(NES_BTN.left, rawButtons.left);
    setBtn(NES_BTN.right, rawButtons.right);
    setBtn(NES_BTN.b, rawButtons.b);
    setBtn(NES_BTN.a, rawButtons.a);
    setBtn(NES_BTN.start, effectiveStart);
    setBtn(NES_BTN.select, effectiveSelect);

    // 3. 3× 加速时间积分步进 (严格遵循公式: 增量乘以倍率)
    const now = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    if (lastTime === 0) lastTime = now;
    const dt = Math.min(now - lastTime, 250) * speedMultiplier;
    lastTime = now;
    accumulator += dt;

    const maxSteps = 4 * speedMultiplier;
    let steps = 0;
    while (accumulator >= FRAME_MS && steps < maxSteps) {
      applyCheats();
      nes.frame();
      accumulator -= FRAME_MS;
      steps++;
    }
  }

  // 获取 JSNES 构造函数
  function getNESClass() {
    const NESModule = (typeof window !== "undefined" && window.NES_MODULE) ? window.NES_MODULE :
                      ((typeof NES_MODULE !== "undefined") ? NES_MODULE : null);
    return NESModule ? (NESModule.default || NESModule.NES || NESModule) :
           ((typeof window !== "undefined" && window.jsnes && window.jsnes.NES) ? window.jsnes.NES : null);
  }

  // 核心实例
  const coreInstance = {
    id: "adventure3-nes",
    name: "冒险岛3",
    pad: {
      layout: "two-button",
      stick: false,
      actions: [
        { id: "a", key: "A", label: "A" }, // A 键: 跳跃 / 恐龙浮空
        { id: "b", key: "B", label: "B" }  // B 键: 投掷飞斧/回旋镖 / 冲刺加速
      ],
      capsules: [
        { id: "select", label: "选择" },
        { id: "start", label: "开始" }
      ]
    },

    boot: function(arg1, arg2) {
      const romData = typeof arg1 === "string" ? arg1 : (typeof window !== "undefined" ? window.ROM_DATA : null);
      const host = (arg2 && typeof arg2 === "object") ? arg2 : ((arg1 && typeof arg1 === "object") ? arg1 : null);

      if (!romData) {
        console.error("ROM_DATA 为空，无法启动冒险岛3");
        return;
      }

      const NESClass = getNESClass();
      if (!NESClass) {
        console.error("JSNES 内核未就绪 (NES_MODULE missing)");
        return;
      }

      initAudioContext();
      nes = createNESInstance(NESClass);

      // 将 Base64 解码为二进制 ROM 并缓存加载
      if (typeof atob === "function") {
        cachedRomBinary = atob(romData);
      } else if (typeof Buffer !== "undefined") {
        cachedRomBinary = Buffer.from(romData, "base64").toString("binary");
      }

      try {
        nes.loadROM(cachedRomBinary);
      } catch (e) {
        console.error("冒险岛3 ROM 加载失败:", e);
        return;
      }

      // 开机 25 帧轻量秒开预热穿透 (保证首屏 0.1s 直出全彩标题画面)
      try {
        for (let i = 0; i < 25; i++) {
          nes.frame();
        }
      } catch (err) {
        console.warn("预热步进警告:", err);
      }

      if (host && typeof host.onReady === "function") {
        host.onReady();
      }
    },

    reset: function() {
      if (!cachedRomBinary) {
        console.warn("无 ROM 缓存，无法重置");
        return;
      }
      const NESClass = getNESClass();
      if (!NESClass) return;

      // 纯内存重置
      nes = createNESInstance(NESClass);
      try {
        nes.loadROM(cachedRomBinary);
      } catch (e) {
        console.error("重置加载 ROM 失败:", e);
        return;
      }

      // 重置按键状态与缓冲
      Object.keys(rawButtons).forEach(k => { rawButtons[k] = false; });
      startHoldFrames = 0;
      selectHoldFrames = 0;
      accumulator = 0;
      lastTime = 0;
      cheatBackup.lives394 = null;
      cheatBackup.lives8C = null;
      cheatBackup.weapon = null;
      cheatBackup.mount = null;
      cheatBackup.bag = null;

      // 清空音频环形缓冲区
      audioWritePtr = 0;
      audioReadPtr = 0;
      audioRingL.fill(0);
      audioRingR.fill(0);

      // 25 帧预热秒开大标题
      try {
        for (let i = 0; i < 25; i++) {
          nes.frame();
        }
      } catch (_) {}

      // 激活声音
      activateAudio();
    },

    tick: tick,

    source: function() {
      return offscreenCanvas;
    },

    video: function() {
      return { w: SCREEN_WIDTH, h: SCREEN_HEIGHT };
    },

    setButton: function(btn, isDown) {
      if (!btn) return;
      const b = String(btn).toLowerCase().replace(/^btn-/, "");
      if (rawButtons.hasOwnProperty(b)) {
        rawButtons[b] = !!isDown;
        if (isDown) {
          if (b === "start") startHoldFrames = 8;
          if (b === "select") selectHoldFrames = 8;
          activateAudio();
        }
      }
    },

    setSpeed: function(mul) {
      speedMultiplier = Math.max(1, Math.min(3, mul || 1));
      accumulator = 0;
      lastTime = 0;
    },

    setSpeedMultiplier: function(mul) {
      this.setSpeed(mul);
    },

    getSpeed: function() {
      return speedMultiplier;
    },

    toggleSpeed: function() {
      const newSpd = (speedMultiplier === 1) ? 3 : 1;
      this.setSpeed(newSpd);
      return newSpd;
    },

    isMuted: function() {
      return isMute;
    },

    setMute: function(val) {
      isMute = !!val;
      if (isMute) {
        audioWritePtr = 0;
        audioReadPtr = 0;
        audioRingL.fill(0);
        audioRingR.fill(0);
      }
      return isMute;
    },

    setMuted: function(val) {
      return this.setMute(val);
    },

    toggleMute: function() {
      return this.setMute(!isMute);
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,

    connectRecordingAudio: function() {
      activateAudio();
      if (!audioCtx) initAudioContext();
      if (!audioCtx) return null;

      try {
        if (!audioMediaDest && typeof audioCtx.createMediaStreamDestination === "function") {
          audioMediaDest = audioCtx.createMediaStreamDestination();
          if (audioScriptNode) {
            audioScriptNode.connect(audioMediaDest);
          }
        }
        if (audioMediaDest && audioMediaDest.stream) {
          const tracks = audioMediaDest.stream.getAudioTracks();
          if (tracks && tracks.length > 0) {
            return tracks[0];
          }
        }
      } catch (e) {
        console.warn("connectRecordingAudio error:", e);
      }
      return null;
    },

    audioDiag: function() {
      return {
        audioCtxState: audioCtx ? audioCtx.state : "none",
        sampleRate: audioCtx ? audioCtx.sampleRate : 0,
        callbacks: audioCallbacks,
        primes: audioPrimes,
        writePtr: audioWritePtr,
        readPtr: audioReadPtr,
        isMute: isMute
      };
    },

    saveState: function() {
      if (!nes) return null;
      try {
        return JSON.stringify(nes.toJSON());
      } catch (e) {
        console.error("saveState error:", e);
        return null;
      }
    },

    loadState: function(jsonStr) {
      if (!nes || !jsonStr) return false;
      try {
        const obj = (typeof jsonStr === "string") ? JSON.parse(jsonStr) : jsonStr;
        nes.fromJSON(obj);
        return true;
      } catch (e) {
        console.error("loadState error:", e);
        return false;
      }
    },

    exportState: function() {
      return this.saveState();
    },

    importState: function(data) {
      return this.loadState(data);
    },

    getCheats: function() {
      return [
        { id: "reserve", group: "生存续航", name: "生命数加满", desc: "保持 9 条生命储备，随时可取消恢复原版挑战次数", active: !!cheatOpts.reserve },
        { id: "fruit", group: "生存续航", name: "体力槽加满", desc: "保持 16 格能量饱满，避免奔跑途中饥饿掉血", active: !!cheatOpts.fruit },
        { id: "crystal", group: "生存续航", name: "星光水晶护体", desc: "开启星光水晶防护，免疫怪物碰撞伤害", active: !!cheatOpts.crystal },
        { id: "bag", group: "武器与技能", name: "技能与行囊全满", desc: "关前 8 格行囊（五龙、回旋镖、石斧、水晶）各备 9 份", active: !!cheatOpts.bag },
        { id: "boomerang", group: "武器与技能", name: "双头回旋镖", desc: "装备回旋镖武器，支持斜抛并自动飞回手边", active: !!cheatOpts.boomerang },
        { id: "axe", group: "武器与技能", name: "石斧装备", desc: "关卡中保持携带基础石斧投掷攻击", active: !!cheatOpts.axe },
        { id: "dinoRed", group: "恐龙伙伴与滑板", name: "红火龙坐骑", desc: "骑乘喷火红龙，可踏岩浆地面并喷吐火球", active: !!cheatOpts.dinoRed },
        { id: "dinoWing", group: "恐龙伙伴与滑板", name: "飞天翼龙坐骑", desc: "骑乘紫色翼龙，空中滑翔并向下投掷飞石", active: !!cheatOpts.dinoWing },
        { id: "dinoBlue", group: "恐龙伙伴与滑板", name: "蓝冰龙坐骑", desc: "骑乘冰霜蓝龙，冰面不打滑且尾击范围更大", active: !!cheatOpts.dinoBlue },
        { id: "dinoTrike", group: "恐龙伙伴与滑板", name: "三角龙坐骑", desc: "骑乘重装三角龙，翻滚冲撞扫清前方障碍", active: !!cheatOpts.dinoTrike },
        { id: "skate", group: "恐龙伙伴与滑板", name: "滑板冲刺", desc: "随时踏上滑板高速冲关，取消后恢复步行", active: !!cheatOpts.skate },
        {
          id: "guide",
          group: "过关指南",
          type: "guide",
          name: "五龙特性与选关指南",
          shortDesc: "标题页选关操作方法与八大岛地形搭配建议",
          btnText: "查看攻略",
          desc: "一、原生选关操作\n在标题画面按顺序输入【↓ ↑ ← → B A B A】即可调出选关菜单，直接挑战任意海岛。\n\n二、五龙伙伴分工\n1. 红火龙：熔岩地带不掉血，适合火山与洞窟关。\n2. 蓝冰龙：冰雪地形不打滑，扫尾攻击距离远。\n3. 翼龙：可振翅滑翔越过连续深坑，按【B】投石。\n4. 三角龙：高速滚冲撞碎障碍，平地推进极稳。\n5. 水龙：水下关卡游泳速度大幅提升，转向灵活。\n\n三、实用通关搭配\n先勾选「技能与行囊全满」即可在每关开头自由挑恐龙与道具；遇到高难关卡可同时打开「双头回旋镖」与「星光水晶护体」，随时取消都能恢复原版手感。"
        }
      ];
    },

    setCheat: function(id, enabled) {
      if (!(id in cheatOpts)) return;
      cheatOpts[id] = !!enabled;
      if (id in MOUNT_MAP && cheatOpts[id]) activeMountId = id;
      if (cheatOpts[id]) {
        applyCheats();
        return;
      }
      if (!nes || !nes.cpu || !nes.cpu.mem) return;
      const mem = nes.cpu.mem;
      if (!isInStage(mem) && !isPrepScreen(mem)) return;

      if (id === "reserve") {
        if (cheatBackup.lives394 !== null) {
          mem[0x0394] = Math.min(mem[0x0394], cheatBackup.lives394);
          mem[0x008C] = Math.min(mem[0x008C], cheatBackup.lives8C);
          cheatBackup.lives394 = null;
          cheatBackup.lives8C = null;
        }
      } else if (id === "bag") {
        if (cheatBackup.bag) {
          for (let i = 0; i < 8; i++) mem[0x0380 + i] = cheatBackup.bag[i];
          cheatBackup.bag = null;
        }
      } else if (isInStage(mem)) {
        if (id === "crystal") {
          mem[0x038D] = 0;
        } else if (id === "boomerang") {
          if (cheatOpts.axe) {
            mem[0x0081] = 1;
          } else {
            mem[0x0081] = cheatBackup.weapon !== null ? cheatBackup.weapon : 0;
            cheatBackup.weapon = null;
          }
        } else if (id === "axe") {
          if (!cheatOpts.boomerang) {
            mem[0x0081] = cheatBackup.weapon !== null ? cheatBackup.weapon : 0;
            cheatBackup.weapon = null;
          }
        } else if (id in MOUNT_MAP) {
          if (activeMountId === id) activeMountId = "";
          const nextMount = resolveMountId();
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

  if (typeof window !== "undefined") {
    window.GGEMU_CORE = coreInstance;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = coreInstance;
  }
})();
