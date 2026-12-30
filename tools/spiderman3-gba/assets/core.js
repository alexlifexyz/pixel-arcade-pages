// 32 位掌机巅峰 ARPG 神作《蜘蛛侠3 中文版》(Shining Soul II Chinese) 掌机驱动
// 遵循 AGENTS.md 规范：超任钻石四键掌机 + 双肩键 + 十字键 + 环形缓冲区音频 + 59s 录屏分流 + 通关攻略笔记
(function() {
  'use strict';

  var gba = null;
  var canvas = null;
  var isMute = false;
  var speedMultiplier = 1;
  var animFrameId = null;
  var recAudioDest = null;
  var hostCallbacks = null;
  var guideNotesActive = false;

  // 1. 初始化掌机按键配置与布局 (遵循超任经典灰紫主题 + 钻石四键形态规范：layout: "diamond", stick: false)
  var padConfig = {
    name: '蜘蛛侠3',
    layout: 'diamond',
    stick: false,
    layoutConfig: {
      screenInset: 22,
      bezelInset: 10,
      bezelAbove: 72,
      band: 48,
      topPad: 14
    },
    // 人机工效设计：
    // 钻石四键：
    // btn-b (黄色): 正下方施法 / 快捷补给 (映射至 GBA 原生 B 键)
    // btn-a (红色): 正右方主武器蓄力攻击 (映射至 GBA 原生 A 键)
    // btn-x (绿色): 正上方副武器 / 快捷使用 (映射至 GBA 原生 B 键)
    // btn-y (蓝色): 正左方状态查看 / 背包装备 (映射至 GBA 原生 SELECT 键)
    actions: [
      {
            "id": "btn-b",
            "key": "B",
            "label": "B",
            "color": "yellow"
      },
      {
            "id": "btn-a",
            "key": "A",
            "label": "A",
            "color": "red"
      },
      {
            "id": "btn-x",
            "key": "X",
            "label": "X",
            "color": "green"
      },
      {
            "id": "btn-y",
            "key": "Y",
            "label": "Y",
            "color": "blue"
      }
],
    shoulders: [
      { id: 'btn-l', label: 'L' },
      { id: 'btn-r', label: 'R' }
    ],
    capsules: [
      { id: 'btn-select', label: '选择' },
      { id: 'btn-start', label: '开始' }
    ]
  };

  // 2. 键位映射表 (映射至 GBA 硬件键位索引)
  function mapButtonToGbaKey(rawBtnId) {
    if (!gba || !gba.keypad) return -1;
    var norm = String(rawBtnId || "").toLowerCase().replace(/^btn-/, "");
    switch (norm) {
      case 'up': return gba.keypad.UP;
      case 'down': return gba.keypad.DOWN;
      case 'left': return gba.keypad.LEFT;
      case 'right': return gba.keypad.RIGHT;
      case 'a': return gba.keypad.A;       // 主武器蓄力攻击 / 确认
      case 'b': return gba.keypad.B;       // 施法 / 快捷补给 / 取消
      case 'x': return gba.keypad.L;       // 副武器 / 快捷补给
      case 'y': return gba.keypad.R;  // 状态查看 / 背包装备
      case 'l': return gba.keypad.L;       // 切换道具栏
      case 'r': return gba.keypad.R;       // 切换技能栏
      case 'select': return gba.keypad.SELECT;
      case 'start': return gba.keypad.START;
      case 'gba-a': return gba.keypad.A;
      case 'gba-b': return gba.keypad.B;
      case 'gba-l': return gba.keypad.L;
      case 'gba-r': return gba.keypad.R;
      default: return -1;
    }
  }

  // 3. 音频激活与录屏流分流
  var audioPrimes = 0;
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

    if (gba && gba.audio && gba.audio.context) {
      var ctx = gba.audio.context;
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        ctx.resume().catch(function() {});
      }
      if (gba.audio && !gba.audio.enabled) {
        gba.audio.writeEnable(1);
      }
      if (audioPrimes < 3 && ctx.state === 'running') {
        try {
          var buf = ctx.createBuffer(1, 1, 22050);
          var src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(ctx.destination);
          src.start(0);
          audioPrimes++;
        } catch (_) {}
      }
      if (recAudioDest) {
        if (gba.audio.connectRecordingAudio) {
          try { gba.audio.connectRecordingAudio(recAudioDest); } catch (_) {}
        }
        if (gba.audio.jsAudio) {
          try { gba.audio.jsAudio.connect(recAudioDest); } catch (_) {}
        }
      }
    }
  }

  // 4. PC 实体物理键盘纯内存映射监听
  function handleKeyEvent(e, isPressed) {
    if (!gba) return;
    var action = null;
    if (e.code) {
      switch (e.code) {
        case 'KeyW': case 'ArrowUp': action = 'up'; break;
        case 'KeyS': case 'ArrowDown': action = 'down'; break;
        case 'KeyA': case 'ArrowLeft': action = 'left'; break;
        case 'KeyD': case 'ArrowRight': action = 'right'; break;
        case 'KeyK': case 'KeyX': action = 'a'; break;
        case 'KeyJ': case 'KeyZ': action = 'b'; break;
        case 'KeyU': action = 'x'; break;
        case 'KeyI': action = 'y'; break;
        case 'KeyQ': action = 'l'; break;
        case 'KeyE': action = 'r'; break;
        case 'Enter': action = 'start'; break;
        case 'ShiftLeft': case 'ShiftRight': case 'Space': action = 'select'; break;
        default: break;
      }
    } else if (e.key) {
      if (e.key === 'ArrowUp') action = 'up';
      else if (e.key === 'ArrowDown') action = 'down';
      else if (e.key === 'ArrowLeft') action = 'left';
      else if (e.key === 'ArrowRight') action = 'right';
      else if (e.key === 'x' || e.key === 'X' || e.key === 'k' || e.key === 'K') action = 'a';
      else if (e.key === 'z' || e.key === 'Z' || e.key === 'j' || e.key === 'J') action = 'b';
      else if (e.key === 'u' || e.key === 'U') action = 'x';
      else if (e.key === 'i' || e.key === 'I') action = 'y';
      else if (e.key === 'q' || e.key === 'Q') action = 'l';
      else if (e.key === 'e' || e.key === 'E') action = 'r';
      else if (e.key === 'Enter') action = 'start';
      else if (e.key === 'Shift') action = 'select';
    }

    if (action) {
      coreInstance.setButton(action, isPressed);
      if (e.cancelable) {
        e.preventDefault();
      }
    }
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('keydown', function(e) { handleKeyEvent(e, true); }, false);
    window.addEventListener('keyup', function(e) { handleKeyEvent(e, false); }, false);
  }

  // 5. 轻量消息提示
  function showToast(msg) {
    if (typeof document === 'undefined') return;
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(function() {
      el.classList.remove('show');
    }, 2000);
  }

  // 6. 通关攻略：生命维持 + 跳过本关解锁下一关（默认关闭，支持随时恢复原版）
  // 实测：生命格数按字节存放，1 个单位对应血条 1 格，写入后 HUD 立即同步
  var ADDR_HP = 0x0200B59C;
  // 静态引擎全局指针：仅在关卡战斗场景内指向有效 EWRAM 实例（全 15 关均为 0x0200xxxx），标题/菜单/任务地图/过场动画均为 0
  var ADDR_STAGE_PTR = 0x02000020;
  // 静态引擎全局指针：指向关卡进度管理器
  // +0x04 为引擎主状态机（6=任务地图, 7=关卡可操控态, 8=关卡开场提示/演出态, 2=关卡暂停/退出确认, 12=标题）
  // +0x58 为章节数 4（各章关卡数 5/4/4/2，合计 15 关），随后每 8 字节为 {关卡数, 关卡数组指针}，每关 0x14 字节，+0x10 为状态：0=未解锁 1=已解锁 2=已通关
  var ADDR_MISSION_MGR_PTR = 0x02008CAC;
  var ENGINE_STATE_PAUSE = 2;
  var ENGINE_STATE_MAP = 6;
  var ENGINE_STATE_STAGE_PLAY = 7;
  var ENGINE_STATE_STAGE_INTRO = 8;
  var ENGINE_STATE_TITLE = 12;
  var HP_FULL = 8;
  var cheatsState = { hpPulse: false };
  var hpMaxSeen = 0;
  var skipPlan = null;

  function isEwramPtr(ptr) {
    return ptr >= 0x02000000 && ptr < 0x02040000;
  }

  function readU32(addr) {
    if (!gba || !gba.mmu || typeof gba.mmu.load32 !== 'function') return 0;
    try { return gba.mmu.load32(addr) >>> 0; } catch (_) { return 0; }
  }

  function writeU32(addr, val) {
    if (!gba || !gba.mmu || typeof gba.mmu.store32 !== 'function') return false;
    try { gba.mmu.store32(addr, val >>> 0); return true; } catch (_) { return false; }
  }

  function readHp() {
    if (!gba || !gba.mmu) return -1;
    try { return gba.mmu.loadU8(ADDR_HP); } catch (_) { return -1; }
  }

  function writeHp(value) {
    if (!gba || !gba.mmu) return;
    try {
      gba.mmu.store8(ADDR_HP, value);
      gba.mmu.store8(ADDR_HP + 1, 0);
      gba.mmu.store8(ADDR_HP + 2, 0);
      gba.mmu.store8(ADDR_HP + 3, 0);
    } catch (_) {}
  }

  function getEngineState() {
    var mgr = readU32(ADDR_MISSION_MGR_PTR);
    if (!isEwramPtr(mgr)) return -1;
    return readU32(mgr + 0x04);
  }

  function isStagePtrValid() {
    return isEwramPtr(readU32(ADDR_STAGE_PTR));
  }

  function isInStage() {
    if (!gba || !gba.mmu) return false;
    // 全 15 关实测：0x02000020 在所有关卡内均指向有效 EWRAM 实例，标题/地图/过场均为 0；
    // 旧版依赖 0x03000F90 === 1 会在第 4/5/8/9/10/15 关误判为 false，现改用主状态机 mgr+0x04 双重校验
    if (!isStagePtrValid()) return false;
    var st = getEngineState();
    return st !== ENGINE_STATE_MAP && st !== ENGINE_STATE_TITLE;
  }

  function unlockNextMissionInMemory() {
    var mgr = readU32(ADDR_MISSION_MGR_PTR);
    if (!isEwramPtr(mgr)) return { ok: false, allUnlocked: false, nextStageNum: 0, total: 0 };
    var numChapters = readU32(mgr + 0x58);
    if (numChapters < 1 || numChapters > 8) return { ok: false, allUnlocked: false, nextStageNum: 0, total: 0 };
    var missions = [];
    var c, m, cnt, arr, entry;
    for (c = 0; c < numChapters; c++) {
      cnt = readU32(mgr + 0x5C + c * 8);
      arr = readU32(mgr + 0x60 + c * 8);
      if (cnt === 0 || cnt > 16 || !isEwramPtr(arr)) continue;
      for (m = 0; m < cnt; m++) {
        entry = arr + m * 0x14;
        missions.push({ entry: entry, status: readU32(entry + 0x10) });
      }
    }
    if (!missions.length) return { ok: false, allUnlocked: false, nextStageNum: 0, total: 0 };
    var firstLocked = -1;
    for (var i = 0; i < missions.length; i++) {
      if (missions[i].status === 0) {
        firstLocked = i;
        break;
      }
    }
    if (firstLocked === -1) {
      return { ok: true, allUnlocked: true, nextStageNum: missions.length, total: missions.length };
    }
    if (firstLocked > 0 && missions[firstLocked - 1].status === 1) {
      writeU32(missions[firstLocked - 1].entry + 0x10, 2);
    }
    writeU32(missions[firstLocked].entry + 0x10, 1);
    return { ok: true, allUnlocked: false, nextStageNum: firstLocked + 1, total: missions.length };
  }

  function applyCheatsInTick() {
    if (!cheatsState.hpPulse) return;
    // 离开关卡（回到任务地图/菜单/过场）即重置本关血量上限记忆，避免误写非关卡内存
    if (!isInStage()) { hpMaxSeen = 0; return; }
    var hp = readHp();
    if (hp <= 0 || hp > HP_FULL) return;
    if (hp > hpMaxSeen) hpMaxSeen = hp;
    // 原版 Hero 模式满血 4 格，Spider 模式 8 格，按实测上限恢复，避免血条溢出
    var target = hpMaxSeen >= 5 ? hpMaxSeen : 4;
    if (hp < target) writeHp(target);
  }

  function releaseAllKeys() {
    if (gba && gba.keypad) {
      gba.keypad.currentDown = 0x03FF;
    }
  }

  function pressGbaKey(keyIndex, pressed) {
    if (!gba || !gba.keypad || keyIndex < 0) return;
    if (pressed) {
      gba.keypad.currentDown &= ~(1 << keyIndex);
    } else {
      gba.keypad.currentDown |= (1 << keyIndex);
    }
  }

  function buildSkipPlan(focusNextOnMap) {
    return {
      phase: 'ENSURE_GAMEPLAY',
      focusNextOnMap: !!focusNextOnMap,
      elapsed: 0,
      maxFrames: 480,
      activeKey: -1,
      holdLeft: 0,
      waitLeft: 0,
      retries: 0,
      seqIdx: 0,
      quitSeq: [
        { btn: 'down', hold: 6, gap: 16 },
        { btn: 'a', hold: 6, gap: 28 },
        { btn: 'down', hold: 6, gap: 16 },
        { btn: 'a', hold: 6, gap: 10 }
      ]
    };
  }

  function queueSkipTap(plan, btnName, hold, gap) {
    plan.activeKey = mapButtonToGbaKey(btnName);
    plan.holdLeft = hold;
    plan.waitLeft = gap;
  }

  function finishSkipPlan() {
    skipPlan = null;
    releaseAllKeys();
  }

  function tickSkipPlan() {
    if (!skipPlan) return;
    var plan = skipPlan;
    plan.elapsed++;
    if (plan.elapsed > plan.maxFrames) {
      finishSkipPlan();
      return;
    }

    // 正在执行单次按键脉冲（按住 -> 松开等待）
    if (plan.holdLeft > 0) {
      if (plan.activeKey >= 0) pressGbaKey(plan.activeKey, true);
      plan.holdLeft--;
      if (plan.holdLeft === 0 && plan.activeKey >= 0) {
        pressGbaKey(plan.activeKey, false);
        plan.activeKey = -1;
      }
      return;
    }
    if (plan.waitLeft > 0) {
      plan.waitLeft--;
      return;
    }

    var st = getEngineState();
    var onMap = (st === ENGINE_STATE_MAP && !isStagePtrValid());

    if (plan.phase === 'ENSURE_GAMEPLAY') {
      if (onMap) {
        plan.phase = 'MAP_SETTLE';
        plan.waitLeft = 20;
        return;
      }
      if (st === ENGINE_STATE_STAGE_PLAY) {
        plan.phase = 'OPEN_PAUSE';
        plan.retries = 0;
        return;
      }
      // 刚进关（st=8 开场提示）或玩家提前手动暂停（st=2 光标位置未知）均先按一次 START 归一化到战斗态
      if (plan.retries < 6) {
        plan.retries++;
        queueSkipTap(plan, 'start', 6, 22);
        return;
      }
      plan.phase = 'OPEN_PAUSE';
      plan.retries = 0;
      return;
    }

    if (plan.phase === 'OPEN_PAUSE') {
      if (onMap) {
        plan.phase = 'MAP_SETTLE';
        plan.waitLeft = 20;
        return;
      }
      if (st === ENGINE_STATE_PAUSE) {
        plan.phase = 'QUIT_SEQUENCE';
        plan.seqIdx = 0;
        return;
      }
      if (plan.retries < 5) {
        plan.retries++;
        queueSkipTap(plan, 'start', 6, 26);
        return;
      }
      finishSkipPlan();
      return;
    }

    if (plan.phase === 'QUIT_SEQUENCE') {
      if (onMap) {
        plan.phase = 'MAP_SETTLE';
        plan.waitLeft = 20;
        return;
      }
      if (plan.seqIdx < plan.quitSeq.length) {
        var step = plan.quitSeq[plan.seqIdx++];
        queueSkipTap(plan, step.btn, step.hold, step.gap);
        return;
      }
      plan.phase = 'WAIT_MAP';
      plan.retries = 0;
      return;
    }

    if (plan.phase === 'WAIT_MAP') {
      if (onMap) {
        plan.phase = 'MAP_SETTLE';
        plan.waitLeft = 20;
        return;
      }
      plan.retries++;
      if (plan.retries > 180) {
        finishSkipPlan();
      }
      return;
    }

    if (plan.phase === 'MAP_SETTLE') {
      if (plan.focusNextOnMap) {
        plan.phase = 'PRESS_RIGHT';
        queueSkipTap(plan, 'right', 6, 24);
      } else {
        finishSkipPlan();
      }
      return;
    }

    if (plan.phase === 'PRESS_RIGHT') {
      finishSkipPlan();
    }
  }

  function skipCurrentStage() {
    if (!isInStage()) {
      return { ok: false, msg: "请先进入关卡后再跳过" };
    }
    if (skipPlan) {
      return {
        ok: true,
        close: true,
        msg: "正在跳过本关，前往下一关"
      };
    }
    var unlockRes = unlockNextMissionInMemory();
    releaseAllKeys();
    skipPlan = buildSkipPlan(unlockRes.ok && !unlockRes.allUnlocked);
    if (unlockRes.ok && !unlockRes.allUnlocked) {
      return {
        ok: true,
        close: true,
        msg: "已跳过本关并解锁第 " + unlockRes.nextStageNum + "/" + unlockRes.total + " 关，返回地图按 A 进入"
      };
    }
    if (unlockRes.ok && unlockRes.allUnlocked) {
      return {
        ok: true,
        close: true,
        msg: "全部 " + unlockRes.total + " 关均已解锁，正在返回任务地图"
      };
    }
    return {
      ok: true,
      close: true,
      msg: "正在退出当前关卡，回到任务地图"
    };
  }

  // 7. 攻略笔记交互逻辑
  function bindGuideModal() {}

  // 8. 核心驱动对外接口
  var coreInstance = {
    name: '蜘蛛侠3',
    pad: padConfig,

    video: function() {
      return { w: 240, h: 160 };
    },

    source: function() {
      return canvas;
    },

    ensureFocus: function() {
      if (typeof window !== 'undefined' && typeof window.focus === 'function') {
        try { window.focus(); } catch (_) {}
      }
    },

    boot: function(romData, host) {
      hostCallbacks = host || {};

      // 准备纯内存独立离屏画布（严禁抢占外壳的 #screen 显示画布）
      if (!canvas && typeof document !== 'undefined') {
        canvas = document.createElement('canvas');
        canvas.width = 240;
        canvas.height = 160;
      }

      // 实例化 GBA 引擎
      if (!gba) {
        gba = new window.GameBoyAdvance();
        if (canvas) {
          gba.setCanvas(canvas);
        }
      }

      // 绑定攻略弹窗
      // bindGuideModal removed

      // 读取静音设置
      try {
        var savedMute = localStorage.getItem('shining_soul2_mute') || localStorage.getItem('ggemu_mute');
        if (savedMute !== null) {
          isMute = (savedMute === 'true');
        }
      } catch (e) {}
      if (gba.audio && gba.audio.setMute) {
        gba.audio.setMute(isMute);
      }

      // 处理 ROM 数据加载
      var targetRom = romData || window.ROM_BASE64 || window.ROM_DATA || window.ROM_BUFFER;
      if (!targetRom && window.ROM_READY && typeof window.ROM_READY.then === 'function') {
        window.ROM_READY.then(function(buf) {
          coreInstance.boot(buf, host);
        });
        return;
      }

      if (typeof targetRom === 'string') {
        try {
          var binaryString = atob(targetRom);
          var len = binaryString.length;
          var bytes = new Uint8Array(len);
          for (var i = 0; i < len; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          targetRom = bytes.buffer;
        } catch (err) {
          console.error('Base64 ROM 解码失败:', err);
        }
      }

      if (!targetRom) {
        console.error('未找到有效的 ROM 数据');
        if (hostCallbacks && hostCallbacks.toast) {
          hostCallbacks.toast('ROM 数据加载失败');
        }
        return;
      }

      var ok = gba.setRom(targetRom);
      if (!ok) {
        console.error('GBA 引擎载入 ROM 失败');
        if (hostCallbacks && hostCallbacks.toast) {
          hostCallbacks.toast('ROM 校验失败');
        }
        return;
      }

      // 开机秒开穿透：执行预热脉冲步进（跳过 Sega/Atlus 标志），0.2秒内直达100%着色全彩大标题
      try {
        for (var f = 0; f < 300; f++) {
          if (f % 40 < 20) {
            gba.keypad.currentDown &= ~(1 << gba.keypad.START);
            gba.keypad.currentDown &= ~(1 << gba.keypad.A);
          } else {
            gba.keypad.currentDown |= (1 << gba.keypad.START);
            gba.keypad.currentDown |= (1 << gba.keypad.A);
          }
          gba.step();
        }
        if (gba.keypad) {
          gba.keypad.currentDown = 0x03FF;
        }
        for (var s = 0; s < 10; s++) {
          gba.step();
        }
      } catch (errStep) {
        console.warn('开机预热轻微异常:', errStep);
      }

      // 确保按键初始化为全部未按下状态 (Active-Low: 0x03FF)
      if (gba.keypad) {
        gba.keypad.currentDown = 0x03FF;
      }

      console.log('蜘蛛侠3 中文版 GBA 引擎初始化成功，准备就绪');
      if (hostCallbacks && typeof hostCallbacks.onReady === 'function') {
        hostCallbacks.onReady();
      }
    },

    // 兼容 init 调用
    init: function(gameCanvas) {
      if (gameCanvas) canvas = gameCanvas;
      coreInstance.boot(window.ROM_DATA || window.ROM_BUFFER, {
        onReady: function() {
          if (animFrameId) cancelAnimationFrame(animFrameId);
          function loop() {
            coreInstance.tick();
            animFrameId = requestAnimationFrame(loop);
          }
          animFrameId = requestAnimationFrame(loop);
        }
      });
    },

    // 一键复位纯内存标准契约
    reset: function() {
      if (!gba) return;
      skipPlan = null;
      hpMaxSeen = 0;
      try {
        if (gba.audio) gba.audio.writeEnable(1);
        var rom = window.ROM_BASE64 || window.ROM_DATA || window.ROM_BUFFER;
        if (rom) {
          gba.setRom(rom);
        }
        if (gba.keypad) {
          gba.keypad.currentDown = 0x03FF;
        }
        // 秒开预热步进
        for (var f = 0; f < 300; f++) {
          if (f % 40 < 20) {
            gba.keypad.currentDown &= ~(1 << gba.keypad.START);
            gba.keypad.currentDown &= ~(1 << gba.keypad.A);
          } else {
            gba.keypad.currentDown |= (1 << gba.keypad.START);
            gba.keypad.currentDown |= (1 << gba.keypad.A);
          }
          gba.step();
        }
        if (gba.keypad) {
          gba.keypad.currentDown = 0x03FF;
        }
        for (var s = 0; s < 10; s++) {
          gba.step();
        }
        console.log('蜘蛛侠3 中文版 一键复位重启成功');
      } catch (e) {
        console.warn('reset warning:', e);
      }
    },

    // 帧步进接口 (由 shell.js 的 Ae() 循环每帧调用)
    tick: function() {
      if (!gba) return;
      tickSkipPlan();
      var steps = skipPlan ? 1 : (speedMultiplier || 1);
      var __drew = true;
      if (typeof gba.tickPaced === 'function') {
        __drew = gba.tickPaced(steps) !== false;
      } else {
        for (var s = 0; s < steps; s++) { gba.step(); }
      }
      applyCheatsInTick();
      return __drew;
    },

    // 按键输入分发 (遵循 GBA 硬件 Active-Low 规范与前缀规整化)
    setButton: function(btnId, pressed) {
      activateAudio();
      if (skipPlan) return;

      var keyIndex = mapButtonToGbaKey(btnId);
      if (keyIndex >= 0 && gba && gba.keypad) {
        // GBA 硬件 KEYINPUT: 0 代表按下，1 代表松开
        if (pressed) {
          gba.keypad.currentDown &= ~(1 << keyIndex);
        } else {
          gba.keypad.currentDown |= (1 << keyIndex);
        }
      }
    },

    setSpeed: function(mul) {
      speedMultiplier = mul || 1;
    },

    setSpeedMultiplier: function(mul) {
      speedMultiplier = mul || 1;
    },

    getSpeedMultiplier: function() {
      return speedMultiplier;
    },

    toggleMute: function() {
      isMute = !isMute;
      if (gba && gba.audio && gba.audio.setMute) {
        gba.audio.setMute(isMute);
      }
      try {
        localStorage.setItem('shining_soul2_mute', String(isMute));
        localStorage.setItem('ggemu_mute', String(isMute));
      } catch (e) {}
      return isMute;
    },

    isMuted: function() {
      return isMute;
    },

    connectRecordingAudio: function(destNode) {
      activateAudio();
      if (!gba || !gba.audio) return null;
      var ctx = gba.audio.context;
      if (ctx && ctx.state !== "running") {
        ctx.resume().catch(function() {});
      }
      if (gba.audio && !gba.audio.enabled) {
        gba.audio.writeEnable(1);
      }
      if (destNode) {
        recAudioDest = destNode;
        if (gba.audio.connectRecordingAudio) {
          try { gba.audio.connectRecordingAudio(destNode); } catch (_) {}
        }
        if (gba.audio.jsAudio) {
          try { gba.audio.jsAudio.connect(destNode); } catch (_) {}
        }
        return null;
      }
      if (!ctx || typeof ctx.createMediaStreamDestination !== "function") {
        return null;
      }
      try {
        if (!recAudioDest) {
          recAudioDest = ctx.createMediaStreamDestination();
        }
        if (gba.audio.connectRecordingAudio) {
          try { gba.audio.connectRecordingAudio(recAudioDest); } catch (_) {}
        }
        if (gba.audio.jsAudio) {
          try { gba.audio.jsAudio.connect(recAudioDest); } catch (_) {}
        }
        var tracks = recAudioDest.stream ? recAudioDest.stream.getAudioTracks() : null;
        return tracks && tracks.length ? tracks[0] : null;
      } catch (err) {
        console.error("接入录制音轨失败:", err);
        return null;
      }
    },

    getAudioNode: function() {
      return this.connectRecordingAudio();
    },

    resumeAudio: function() {
      activateAudio();
    },

    // 即时存读档标准契约 (LZ-String 压缩防撑爆 LocalStorage)
    exportState: function() {
      if (!gba || typeof gba.freeze !== 'function') return null;
      try {
        var state = gba.freeze();
        var jsonStr = JSON.stringify(state);
        if (typeof window !== "undefined" && window.LZString && window.LZString.compressToBase64) {
          return window.LZString.compressToBase64(jsonStr);
        }
        return jsonStr;
      } catch (e) {
        console.error('即时存档失败:', e);
        return null;
      }
    },

    importState: function(compressed) {
      if (!gba || !compressed) return false;
      skipPlan = null;
      hpMaxSeen = 0;
      try {
        var jsonStr = compressed;
        if (typeof window !== "undefined" && window.LZString && window.LZString.decompressFromBase64) {
          var decompB64 = window.LZString.decompressFromBase64(compressed);
          if (decompB64) jsonStr = decompB64;
        }
        var state = JSON.parse(jsonStr);
        gba.defrost(state);
        if (gba.audio) gba.audio.writeEnable(1);
        return true;
      } catch (e) {
        console.error('即时读档失败:', e);
        return false;
      }
    },

    saveState: function() {
      return coreInstance.exportState();
    },

    // 通关攻略条目（默认全部关闭，玩家可随时取消恢复原版难度）
    getCheats: function() {
      return [
        {
          id: 'hpPulse',
          name: '战衣生命维持',
          desc: '血量被打空之前自动补满，硬扛 Boss 连招不再一碰就倒',
          active: !!cheatsState.hpPulse
        },
        {
          id: 'skipStage',
          type: 'action',
          name: '跳过本关（解锁下一关）',
          desc: '卡关时直接标记通过并解锁下一关，自动回到任务地图并选中新关卡，按 A 即可开玩',
          btnText: '跳过本关',
          okText: '已跳过本关并解锁下一关',
          failText: '请先进入关卡后再跳过'
        },
        {
          id: 'guideLevel1',
          type: 'guide',
          name: '第 1 关 Search and Rescue 怎么走',
          shortDesc: '救人拆弹路线',
          desc: '关卡目标是把被困的市民救出来。先打掉周围的小兵清场，找到平民附近的水管阀门并打开，浇灭火焰后救出市民；接着顺着通道取得钥匙，打开控制门；门后还有一颗定时炸弹，靠近拆除；最后打倒守门的喽罗拿到第二把钥匙，通过控制门即过关。走不通时按 SELECT 看当前任务提示。',
          btnText: '查看路线'
        },
        {
          id: 'guideBattle',
          type: 'guide',
          name: '打不过时的操作要点',
          shortDesc: '连招与走位',
          desc: 'B 是拳击，连按可以打出三连，把敌人打到浮空后跳起按 A 补一脚伤害最高；A 起跳后在空中再按 A 可以用蛛丝连跳，用来跨越高台甩开围殴；R 朝敌人吐丝可以短暂缠住对方，趁这个空档先解决远程兵；L 是组合键，配合方向可以放出范围招式。被围住时先拉开距离，别在原地硬拼。',
          btnText: '查看要点'
        }
      ];
    },

    setCheat: function(id, on) {
      if (id === 'skipStage') {
        return on ? skipCurrentStage() : false;
      }
      if (id === 'hpPulse') {
        cheatsState.hpPulse = !!on;
        if (cheatsState.hpPulse) applyCheatsInTick();
        return !!cheatsState.hpPulse;
      }
      return false;
    },

    loadState: function(compressed) {
      return coreInstance.importState(compressed);
    },

    destroy: function() {
      if (animFrameId) {
        cancelAnimationFrame(animFrameId);
        animFrameId = null;
      }
      if (gba) {
        if (gba.audio && gba.audio.clear) gba.audio.clear();
        gba = null;
      }
    }
  };

  // 全局挂载内核适配器
  if (typeof window !== 'undefined') {
    window.GGEMU_CORE = coreInstance;
    window.GBA_CORE = coreInstance;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = coreInstance;
  }
})();
