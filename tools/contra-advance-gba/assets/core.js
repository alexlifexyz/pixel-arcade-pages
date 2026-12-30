// 32 位掌机巅峰神作《魂斗罗Advance》掌机驱动
// 遵循 AGENTS.md 与 pitfalls.md 掌机规范：拟物掌机 + 钻石四键 + 环形缓冲区音频 + 59s 录屏分流 + setButton 标准分发 + 8 帧防漏缓冲 + 纯内存 setRom 复位
(function() {
  'use strict';

  var gba = null;
  var canvas = null;
  if (typeof document !== 'undefined' && document.createElement) {
    canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 160;
  }
  var isMute = false;
  var speedMultiplier = 1;
  var animFrameId = null;
  var recAudioDest = null;
  var hostCallbacks = null;
  var targetRomData = null;
  var holdBuffers = {};
  var userPressed = {};

  // 通关攻略：开局命数 99（默认开启，可在通关攻略中随时关闭恢复原版 3 条命，不修改 ROM 数据）
  var livesCheatOn = true;
  var LIVES_FLAG_ADDR = 0x03001A66; // IWRAM 0x03001A66：游戏原生 99 命模式标志（0=原版 3 命，1=开局 100 命 / HUD 1P x99）
  var LIVES_IWRAM_ADDR = 0x03002C60; // IWRAM 0x03002C60：1P 剩余命数（开场画面 REST 与关卡 HUD 1P x 同源）
  var LIVES_CHEAT_VALUE = 99;
  var LIVES_ORIG_VALUE = 3;

  function readLivesFlag() {
    if (!gba || !gba.mmu || typeof gba.mmu.loadU16 !== 'function') return -1;
    try { return gba.mmu.loadU16(LIVES_FLAG_ADDR); } catch (_) { return -1; }
  }

  function writeLivesFlag(val) {
    if (!gba || !gba.mmu || typeof gba.mmu.store16 !== 'function') return false;
    try { gba.mmu.store16(LIVES_FLAG_ADDR, val & 0xFFFF); return true; } catch (_) { return false; }
  }

  function readLives() {
    if (!gba || !gba.mmu || typeof gba.mmu.loadU8 !== 'function') return -1;
    try { return gba.mmu.loadU8(LIVES_IWRAM_ADDR); } catch (_) { return -1; }
  }

  function writeLives(value) {
    if (!gba || !gba.mmu || typeof gba.mmu.store8 !== 'function') return false;
    try { gba.mmu.store8(LIVES_IWRAM_ADDR, value & 0xFF); return true; } catch (_) { return false; }
  }

  // 纯帧级命数维护：置位游戏原生 99 命标志 0x03001A66=1 让 ROM 进关同帧即绘出 1P x99，
  // 并将 0x03002C60 维护为 99（让开场 REST 显示 99 而非 00，且阵亡不减命）；
  // 严禁使用 addFreezeAddress 或包装 cpu.step。
  function enforceLivesCheat() {
    if (!livesCheatOn) return;
    if (readLivesFlag() !== 1) writeLivesFlag(1);
    var cur = readLives();
    if (cur >= 0 && cur !== LIVES_CHEAT_VALUE) {
      writeLives(LIVES_CHEAT_VALUE);
    }
  }

  // 1. 初始化掌机按键配置与布局 (严格遵循 diamond 钻石四键规范，GBA 宽屏紧凑自适应，中文胶囊键)
  var padConfig = {
    name: '魂斗罗Advance',
    layout: 'diamond',
    stick: false,
    layoutConfig: {
      screenInset: 22,
      bezelInset: 10,
      bezelAbove: 72,
      band: 48,
      topPad: 14
    },
    actions: [
      { id: 'btn-b', key: 'B', label: 'B', color: 'yellow' },
      { id: 'btn-a', key: 'A', label: 'A', color: 'red' },
      { id: 'btn-x', key: 'X', label: 'X', color: 'green' },
      { id: 'btn-y', key: 'Y', label: 'Y', color: 'blue' }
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
  function mapButtonToGbaKey(btnId) {
    if (!gba || !gba.keypad) return -1;
    var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
    switch (norm) {
      case 'up': return gba.keypad.UP;
      case 'down': return gba.keypad.DOWN;
      case 'left': return gba.keypad.LEFT;
      case 'right': return gba.keypad.RIGHT;
      case 'b': return gba.keypad.A;       // 正下方 B 键 -> 跳跃 (GBA 原生 A 键)
      case 'a': return gba.keypad.B;       // 正右方 A 键 -> 风弹抓怪 (GBA 原生 B 键)
      case 'x': return gba.keypad.B;       // 正上方 X 键 -> 连击风弹 (GBA 原生 B 键)
      case 'y': return gba.keypad.A;       // 正左方 Y 键 -> 跳跃 (GBA 原生 A 键)
      case 'l': return gba.keypad.L;
      case 'r': return gba.keypad.R;
      case 'start': return gba.keypad.START;
      case 'select': return gba.keypad.SELECT;
      case 'gba-a': return gba.keypad.A;
      case 'gba-b': return gba.keypad.B;
      case 'gba-l': return gba.keypad.L;
      case 'gba-r': return gba.keypad.R;
      default: return -1;
    }
  }

  // 3. 音频手势激活与录屏流分流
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

    if (!gba || !gba.audio) return;
    var ctx = gba.audio.context;

    if (ctx && ctx.state !== "running") {
      ctx.resume().catch(function() {});
    }

    if (ctx && gba.audio.jsAudio) {
      try {
        gba.audio.jsAudio.connect(ctx.destination);
      } catch (_) {}
    }

    if (gba.audio && !gba.audio.enabled) {
      gba.audio.writeEnable(1);
    }

    // 播放 1 个采样的静音 BufferSource，强制激活移动端 WebKit 底层硬件通电
    if (ctx && audioPrimes < 5) {
      audioPrimes++;
      try {
        var dummy = ctx.createBuffer(1, 1, 44100);
        var src = ctx.createBufferSource();
        src.buffer = dummy;
        src.connect(ctx.destination);
        src.start(0);
      } catch (_) {}
    }

    if (recAudioDest && gba.audio.connectRecordingAudio) {
      gba.audio.connectRecordingAudio(recAudioDest);
    }
  }

  // 全手势捕获破冰，杜绝无声
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    ['touchstart', 'touchend', 'click', 'keydown', 'pointerdown'].forEach(function(evt) {
      document.addEventListener(evt, function() {
        activateAudio();
      }, { passive: true, once: false });
    });
  }

  // 4. 导出符合掌机外壳契约的标准对象
  var coreInstance = {
    title: '魂斗罗Advance',
    padConfig: padConfig,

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
      try {
        gba = new (window.GameBoyAdvance || window.GBA)();
      } catch (e) {
        console.error('实例化 GameBoyAdvance 失败:', e);
        return;
      }

      if (canvas) {
        gba.setCanvas(canvas);
      }

      targetRomData = romData || window.ROM_DATA || window.ROM_BUFFER;
      if (targetRomData) {
        gba.setRom(targetRomData);
      }

      // 声音初始化与常开锁定
      if (gba.audio) {
        gba.audio.writeEnable(1);
        try {
          var savedMute = localStorage.getItem('contra-advance-gba_mute') || localStorage.getItem('ggemu_mute');
          if (savedMute !== null) {
            isMute = (savedMute === 'true');
            if (gba.audio.setMute) gba.audio.setMute(isMute);
          }
        } catch (_) {}
      }

      // 秒开穿透步进，直出全彩标题画面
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
      enforceLivesCheat();

      if (hostCallbacks && typeof hostCallbacks.onReady === 'function') {
        hostCallbacks.onReady();
      }
    },

    init: function(gameCanvas) {
      if (gameCanvas && gameCanvas.id !== 'screen') canvas = gameCanvas;
      coreInstance.boot(window.ROM_DATA || window.ROM_BUFFER, {
        onReady: function() {
          if (animFrameId) cancelAnimationFrame(animFrameId);
          function loop() {
            coreInstance.tick();
            animFrameId = requestAnimationFrame(loop);
          }
          loop();
        }
      });
    },

    reset: function() {
      if (!gba) return;
      if (targetRomData) {
        gba.setRom(targetRomData);
      }
      if (gba.keypad) {
        gba.keypad.currentDown = 0x03FF;
      }
      if (gba.audio && !isMute) {
        gba.audio.writeEnable(1);
      }
      holdBuffers = {};
      userPressed = {};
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
      enforceLivesCheat();
    },

    tick: function() {
      if (!gba) return;
      try {
        // 处理按键缓冲防漏帧
        for (var k in holdBuffers) {
          if (holdBuffers.hasOwnProperty(k)) {
            if (holdBuffers[k] > 0) {
              holdBuffers[k]--;
              if (holdBuffers[k] <= 0 && !userPressed[k]) {
                var idx = mapButtonToGbaKey(k);
                if (idx >= 0) {
                  gba.keypad.currentDown |= (1 << idx);
                }
              }
            }
          }
        }

        var steps = Math.max(1, Math.min(speedMultiplier, 3));
        var __drew = true;
        if (typeof gba.tickPaced === 'function') {
          __drew = gba.tickPaced(steps, livesCheatOn ? enforceLivesCheat : null) !== false;
        } else {
          for (var s = 0; s < steps; s++) {
            if (livesCheatOn) enforceLivesCheat();
            gba.step();
          }
        }
        // 通关攻略：帧级兜底校验命数（仅开启时维护为 99，关闭时零开销且不误砍正常奖命）
        if (livesCheatOn) enforceLivesCheat();
        return __drew;
      } catch (err) {}
    },

    setButton: function(btnId, pressed) {
      activateAudio();
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
      var keyIdx = mapButtonToGbaKey(norm);
      if (keyIdx >= 0 && gba && gba.keypad) {
        if (pressed) {
          userPressed[norm] = true;
          holdBuffers[norm] = 8;
          gba.keypad.currentDown &= ~(1 << keyIdx);
        } else {
          userPressed[norm] = false;
          if (!holdBuffers[norm] || holdBuffers[norm] <= 0) {
            gba.keypad.currentDown |= (1 << keyIdx);
          }
        }
      }
    },

    buttonDown: function(btnId) {
      coreInstance.setButton(btnId, true);
    },

    buttonUp: function(btnId) {
      coreInstance.setButton(btnId, false);
    },

    setSpeed: function(mul) {
      speedMultiplier = mul || 1;
    },

    setSpeedMultiplier: function(mul) {
      speedMultiplier = mul || 1;
    },

    isMuted: function() {
      return isMute;
    },

    setMuted: function(mute) {
      coreInstance.setMute(mute);
    },

    setMute: function(mute) {
      isMute = !!mute;
      try {
        localStorage.setItem('contra-advance-gba_mute', isMute ? 'true' : 'false');
        localStorage.setItem('ggemu_mute', isMute ? 'true' : 'false');
      } catch (e) {}
      if (gba && gba.audio && gba.audio.setMute) {
        gba.audio.setMute(isMute);
      }
      if (!isMute) {
        activateAudio();
      }
    },

    exportState: function() {
      if (!gba) return null;
      try {
        var rawState = gba.freeze();
        var jsonStr = JSON.stringify(rawState);
        var LZ = (typeof window !== 'undefined' && window.LZString) ? window.LZString : (typeof require !== 'undefined' ? require('../handheld/lzstring.js') : null);
        if (LZ && typeof LZ.compressToUTF16 === 'function') {
          return LZ.compressToUTF16(jsonStr);
        }
        return jsonStr;
      } catch (e) {
        console.error('存档导出失败:', e);
        return null;
      }
    },

    importState: function(compressed) {
      if (!gba || !compressed) return false;
      try {
        var jsonStr = compressed;
        var LZ = (typeof window !== 'undefined' && window.LZString) ? window.LZString : (typeof require !== 'undefined' ? require('../handheld/lzstring.js') : null);
        if (LZ && typeof LZ.decompressFromUTF16 === 'function') {
          var decomp = LZ.decompressFromUTF16(compressed);
          if (decomp) jsonStr = decomp;
        }
        var rawState = JSON.parse(jsonStr);
        gba.defrost(rawState);
        if (gba.audio && !isMute) {
          gba.audio.writeEnable(1);
        }
        if (livesCheatOn) {
          enforceLivesCheat();
        } else {
          writeLivesFlag(0);
        }
        return true;
      } catch (e) {
        console.error('存档读入失败:', e);
        return false;
      }
    },

    connectRecordingAudio: function(destNode) {
      activateAudio();
      if (!gba || !gba.audio) return null;

      if (!destNode && typeof AudioContext !== "undefined" && gba.audio.context) {
        if (!recAudioDest) {
          recAudioDest = gba.audio.context.createMediaStreamDestination();
        }
        destNode = recAudioDest;
      }

      if (gba.audio.connectRecordingAudio && destNode) {
        gba.audio.connectRecordingAudio(destNode);
      }

      if (destNode && destNode.stream) {
        var tracks = destNode.stream.getAudioTracks();
        if (tracks && tracks.length > 0) {
          return tracks[0];
        }
      }
      return null;
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,

    // 通关攻略（图文说明书 + 可逆的开局命数提升，不修改 ROM 数据）
    getCheats: function() {
      return [
        {
          id: "lives",
          type: "toggle",
          name: "开局命数 99",
          desc: "开局命数由原版 3 提升为 99，关闭后恢复原版 3",
          active: !!livesCheatOn
        },
        {
          id: "guide-manual",
          type: "guide",
          name: "完整说明书：操作、武器与系统",
          shortDesc: "掌机键位对照、L/R 瞄准技巧、全部武器字母含义与系统要点",
          btnText: "查看攻略",
          desc:
            "一、掌机键位对照（GBA 原机为 A 跳跃、B 射击）\n" +
            "1. 方向键：左右移动；按住「下」卧倒；卧倒或站立时配合方向键可八方向瞄准。\n" +
            "2. 跳跃：掌机面板上的 B 键与 Y 键都对应 GBA 的 A 键，两个键都能跳。\n" +
            "3. 射击：掌机面板上的 A 键与 X 键都对应 GBA 的 B 键，按住即可连发。\n" +
            "4. L 键（锁定方向）：按住 L 后再左右移动，角色会一直朝按下 L 那一刻的方向射击，适合边跑边打高处的炮台和胶囊机。\n" +
            "5. R 键（站定瞄准）：按住 R 角色原地不动，这时用方向键可以朝任意方向瞄准射击，打 Boss 弱点、拆炮台最稳。\n" +
            "6. 下 + 跳跃：从细薄的平台上一跃而下。\n" +
            "7. START 暂停 / 继续，SELECT 在本作里没有功能。\n\n" +
            "二、武器胶囊（击落空中飞过的鸟形胶囊机，按掉落字母拾取）\n" +
            "S 三向散弹：扇形覆盖，清杂兵、贴脸打 Boss 都强，全程最推荐优先拿。\n" +
            "L 穿透激光：按住可连成持续光束，打直线上的大小目标都高效，适合走廊和列车关。\n" +
            "H 追踪导弹：自动拐弯咬住目标，打移动快的 Boss 最省心。\n" +
            "C 重型爆破弹：直射大威力弹，适合点杀炮台与装甲目标。\n" +
            "F 火焰喷射：近距离持续灼烧，射程短要贴近用。\n" +
            "B 临时护盾：拾取后短时间内不会掉命，可以硬闯弹幕去抢武器。\n\n" +
            "三、系统要点\n" +
            "1. 本作是 SFC《魂斗罗精神》的 GBA 移植版：取消了双武器与炸弹，新增 L / R 锁定瞄准；原作的两个俯视关被换成了《魂斗罗铁血兵团》的列车关与实验室关，全程 6 大关。\n" +
            "2. 阵亡后当前武器会掉回默认步枪，保命优先；开场画面显示 REST 剩余命数，关卡中左上角「1P x 数字」显示当前还剩几格命。\n" +
            "3. 标题菜单 OPTION 里可调整 DIFFICULTY LEVEL：NOVICE 打完第 5 关即通关，NORMAL 才会进入第 6 关并打完整终局。\n" +
            "4. 每关都有小 Boss 与关底 Boss 两层考验，记住出生点位与弹幕节奏比硬冲更重要。\n" +
            "5. 卡关时先用掌机存档留一档，再放心硬闯。"
        },
        {
          id: "guide-enemies",
          type: "guide",
          name: "敌人图鉴与应对手册",
          shortDesc: "全流程常见杂兵、炮台与异形的识别与处理方法",
          btnText: "查看攻略",
          desc:
            "一、人形杂兵\n" +
            "1. 蓝衣枪兵：最常见的杂兵，成群从缺口或掩体后出现，用散弹一枪一片；别站在他们出现的门口正下方。\n" +
            "2. 红衣狙击手：占据墙顶、平台或高台，子弹快、喜欢点射，出现时优先用上斜方向或锁定瞄准打掉。\n" +
            "3. 近战剑士：只在列车关等室内段出现，冲刺速度很快，看到举刀就先拉开一个身位。\n" +
            "4. 喷火兵：背着燃料罐，靠近后喷火，打爆燃料罐可连带清场，远距离优先点掉。\n" +
            "5. 喷气背包兵：第 4 关空中出现，会跟踪你的位置扔炸弹，起跳后从侧面打。\n\n" +
            "二、机械目标\n" +
            "1. 固定炮台：架在墙上或屋顶，会先转向再连射，停顿时就是你回枪的时机。\n" +
            "2. 滚轮炮台：第 3 关常见，会滚动到指定点停下瞄准，等停下的一瞬间打掉最省子弹。\n" +
            "3. 坦克与自走炮：正面装甲厚，打底盘、履带或顶部舱盖；炮弹可以打爆。\n" +
            "4. 摩托追兵：第 2 关会贴地追列车，专门从背后打你，回头优先清掉。\n" +
            "5. 飞行胶囊机：鸟形，不主动攻击，击落后掉落字母武器，优先击落。\n\n" +
            "三、异形生物\n" +
            "1. 幼虫与飞虫：会成群涌来，用散弹或火焰清，别让它们贴近到屏幕边缘。\n" +
            "2. 肉嘴与孵化巢：墙壁和地上不断吐出飞虫或小怪，先拆巢再赶路。\n" +
            "3. 飞蛾翅异形：第 3 关空中扑击，走位保持横向移动，从下方朝上打。\n" +
            "4. 培养槽异形：第 5 关走廊两侧，靠近前先把槽体打碎。\n" +
            "5. 各类关底巨兽：弱点通常用红色标出，先拆外圈炮台与虫巢，再打红色核心。"
        },
        {
          id: "guide-stage1",
          type: "guide",
          name: "第 1 关 废墟都市：巨型变异龟",
          shortDesc: "开场拿护盾、S 散弹与 H 追踪导弹，Boss 打壳下红肉瘤",
          btnText: "查看攻略",
          desc:
            "一、路段推进\n" +
            "1. 开场先对空射击打爆前方的报废汽车，击落第一只鸟形胶囊机拿 B 护盾，开局就能硬吃几发子弹。\n" +
            "2. 踏上残破平台继续向前，击落第二只胶囊机拿 S 散弹；路边红色狙击手和炮台优先清掉。\n" +
            "3. 跳上高台后别忘了向右上方补几枪，打掉高处的胶囊机拿 H 追踪导弹。\n" +
            "4. 拿到 H 之后按住射击一路平推，留意从车后和窗口钻出来的近战兵与喷火兵。\n" +
            "5. 路段中段有塌陷路面与矮墙，跳跃时看准落点，不要停在敌人出生点正下方。\n\n" +
            "二、小 Boss\n" +
            "1. 第一道防御墙：先打掉墙上的炮口，再拆墙体；注意墙顶的红衣兵和从左侧涌来的蓝衣兵。\n" +
            "2. 第二道墙：弹幕更密，用散弹或追踪导弹隔着打，别贴脸。\n" +
            "3. 装甲战车：站到屏幕最左侧，对着车体底座一直打，看到它后撤就调整位置躲炮弹。\n\n" +
            "三、熔岩路段与 Boss\n" +
            "1. 地面喷发的火柱与岩浆要靠跳跃节奏通过，不要停在火柱正下方。\n" +
            "2. Boss 巨型变异龟：躲开嘴里吐出的火球与幼虫，先清掉龟壳上冒出的虫巢，再集中火力打龟壳下方的红色肉瘤，几轮即可击破。\n" +
            "3. 有 H 追踪导弹时绕着场地走位，边走边打；没有就用 S 散弹贴壳打。"
        },
        {
          id: "guide-stage2",
          type: "guide",
          name: "第 2 关 疾驰列车：车顶机器人",
          shortDesc: "车厢剑士、链条双机器人、激光机械臂与车头巨型机器人",
          btnText: "查看攻略",
          desc:
            "一、车厢与车顶\n" +
            "1. 车厢内是速度很快的近战剑士，保持距离用散弹或激光点射，别被贴身。\n" +
            "2. 车厢之间靠跳跃衔接，踩到断裂处会塌，起跳前先看落点。\n" +
            "3. 车厢里的补给胶囊藏在箱子上方，先打箱子再拾取，别错过 L 激光。\n" +
            "4. 车顶小 Boss：两台吊在链条上的机器人会左右摆动并打等离子炮，先集火右侧那台，再回头解决另一台，别站在两人中间。\n\n" +
            "二、车顶追击\n" +
            "1. 骑摩托的敌人会从地面贴着列车追上来，优先清掉，不要给它们开枪的机会。\n" +
            "2. 激光机械臂：直接打本体不掉血，躲开它的射线，等它自己出故障报废即可，别把子弹浪费在它身上。\n\n" +
            "三、Boss 巨型机器人\n" +
            "1. 它会追上列车并跳上车顶，落地砸击范围大，看到影子先横向跑开。\n" +
            "2. 用 H 追踪导弹或 S 散弹边走边打，别站在车头正下方硬顶；它抬手砸下时往反方向跳。\n" +
            "3. 打掉一条命左右它就会换招，留意它身体后仰后的连跳。"
        },
        {
          id: "guide-stage3",
          type: "guide",
          name: "第 3 关 工业区高空：钻头与双巨兵",
          shortDesc: "高压线塔悬吊、飞行钻头三形态、基地内双 Boss",
          btnText: "查看攻略",
          desc:
            "一、高空路段\n" +
            "1. 在高压线塔与钢架之间用跳跃和悬吊前进，掉下去会直接损失一命。\n" +
            "2. 滚轮炮台会先滚动再停下瞄准，等它停下的一瞬间打掉；飞蛾翅异形从空中扑来，用散弹或火焰清。\n" +
            "3. 钢架上方常有补给胶囊，拿到 L 激光或 S 散弹后再打钻头会轻松很多。\n\n" +
            "二、飞行钻头（三形态）\n" +
            "1. 第一形态：它会用翅膀把你带上高空，趁在它下方时朝上猛打；击破后它会高速旋转下坠，及时跳离，落下去后还会射出导弹。\n" +
            "2. 第二形态：沿墙向上攀爬时它带着机械触手追来，边爬边躲，等它钻墙露出一闪而过的红点再打。\n" +
            "3. 第三形态：继续往上，躲开它的冲撞，趁它撞墙卡住时集火弱点。\n\n" +
            "三、基地门口与室内\n" +
            "1. 飞行战斗模块会先扔手雷再投放士兵，趁它开舱露出红点时打，士兵落地前就打掉。\n" +
            "2. 炸开基地入口后进室内：墙上的炮口与成队士兵，清完再往上走，别被上下夹击。\n\n" +
            "四、双 Boss\n" +
            "1. 两台接着电缆的巨大人形机器人：可以挂在天花板上打；打掉腿后它们只剩头部乱滚，金色那只跳得很高，小心被偷袭。\n" +
            "2. 巨型金属骷髅：先打掉眼睛射出的光球，再集中打头；它靠近时利用两侧开合的墙体把它卡住，趁卡住时猛打头部。"
        },
        {
          id: "guide-stage4",
          type: "guide",
          name: "第 4 关 隧道追逐：战舰与火箭",
          shortDesc: "悬浮摩托躲手雷、打坦克、抓火箭打战舰引擎",
          btnText: "查看攻略",
          desc:
            "一、隧道与公路\n" +
            "1. 骑悬浮摩托在隧道里飞驰，飞行摩托敌人会往下丢手雷，左右换线闪开。\n" +
            "2. 冲出隧道后是自走坦克：它射出的炮弹可以打爆，集火车体底盘；同时注意喷气背包兵。\n" +
            "3. 低空掠过的巨型战舰会放电弧并投放士兵，躲开电弧、第一时间清掉落地的兵。\n" +
            "4. 摩托段会自动向前，方向键只管左右换线，别慌；能打掉的飞行敌人优先打掉。\n\n" +
            "二、两个小 Boss\n" +
            "1. 触手机器人：躲到屏幕最左侧，按住 R 站定朝右上方连射，它射来的导弹会被你的弹幕打掉。\n" +
            "2. 抓住直升机垂下的火箭被带上高空后，铁甲忍者会用钩索左右荡来，趁它荡到近处打身体；它收绳上来时会扔飞镖，跳起躲开。\n\n" +
            "三、Boss 巨型战舰引擎\n" +
            "1. 在飞来的火箭之间跳跃移动，先打掉引擎周围的炮台，解除力场护罩。\n" +
            "2. 护罩消失后集中火力打引擎核心，边打边换火箭落脚；火箭会往下沉，起跳要提前半拍。"
        },
        {
          id: "guide-stage5",
          type: "guide",
          name: "第 5 关 地下实验室：三连异形",
          shortDesc: "培养槽怪物、四触手机器、蜘蛛异形、蓝光巨人到大脑球",
          btnText: "查看攻略",
          desc:
            "一、实验室走廊\n" +
            "1. 技术走廊两侧的培养槽里异形会破缸而出，走近前先打碎槽体，别让它们贴脸。\n" +
            "2. 四触手机器：先打掉四条触手，之后它会加速冲撞，躲开后打本体。\n" +
            "3. 斜坡通道通到下一间：蜘蛛状异形会先标出路线再高速冲过来，看清路线提前躲，再回身打它。\n\n" +
            "二、Boss 三连\n" +
            "1. 蓝色能量巨人：头顶有倒计时，数到零会直线冲撞，看准时机跳过它；它还会浮空放电、扔能量弹。\n" +
            "2. 空间扭曲后是双头巨怪：先打掉一颗头再打另一颗，它的头会伸长脖子偷袭，注意躲开。\n" +
            "3. 再次空间扭曲后是大脑球：一堆头围着大脑组成的球，绕场移动别停，集中火力打中心的大脑。\n\n" +
            "三、难度提醒\n" +
            "打完这一关，NOVICE 新手难度就通关了；想进第 6 关并打完整终局，要在标题菜单 OPTION 里把 DIFFICULTY LEVEL 调到 NORMAL 再开新游戏。"
        },
        {
          id: "guide-stage6",
          type: "guide",
          name: "第 6 关 异形巢穴：主脑最终战",
          shortDesc: "蠕虫、心脏、蝎子蛙、飞龙、三头巨兽与主脑追击战",
          btnText: "查看攻略",
          desc:
            "一、巢穴入口到第一波小 Boss\n" +
            "1. 跑动的异形速度很快，边退边打，别被从背后包抄。\n" +
            "2. 巨型蠕虫：站在下层对着它的嘴一直打不要停；它吐出的小虫优先清掉。\n" +
            "3. 墙上和地上的肉嘴会不断飞出飞虫，先把肉嘴打掉再往前走。\n" +
            "4. 巨型心脏：先打掉上下四个孵化巢，再集中打心脏本体，别让蝎子状小怪越叠越多。\n\n" +
            "二、蝎子蛙与飞龙\n" +
            "1. 蝎子蛙：先躲开它的冲撞，再趁它朝天花板吐弹和眼射激光时打它的嘴；它钻地后从左侧跳回时，从它脚下穿过去。\n" +
            "2. 攀墙段会遇到银色金属飞龙：躲到屏幕上方或下方角落，等它撞墙后露出红点再打，撞墙后别急着追。\n\n" +
            "三、Boss 三头巨兽与主脑\n" +
            "1. 三头巨兽：先集火左爪（要打爪尖，不是爪身），再打掉左右眼，最后打头顶露出的脑子；脑子会放出旋转的宝珠，打中哪颗就会吃它对应的那一招，看清招式再见招拆招。\n" +
            "2. 击破后主脑会逃向直升机，NORMAL 难度下它会披着带刺的生物甲壳追上来：左右来回跑动，边跳边朝中间的单眼射击，它用顶刺冲上来时及时跳开。\n" +
            "3. 打完整场爆炸后，直升机飞出巢穴，回到城市广场接受市民欢呼，任务完成。"
        },
        {
          id: "guide-tips",
          type: "guide",
          name: "通关小技巧：难度、续关与存档",
          shortDesc: "难度选择、密码续关、武器优先级与保命要点",
          btnText: "查看攻略",
          desc:
            "一、难度与流程\n" +
            "1. 标题菜单 OPTION 里的 DIFFICULTY LEVEL 有 NOVICE 与 NORMAL 两档，默认是 NOVICE；NOVICE 打完第 5 关就结束，NORMAL 才能进入第 6 关并看到完整终局。\n" +
            "2. 认路口诀：1 城、2 车、3 塔、4 摩、5 所、6 巢。\n\n" +
            "二、续关与存档\n" +
            "1. 标题菜单选 1 PLAYER → CONTINUE GAME 会进入 PASSWORD 界面，可输入 12 位关卡密码跳关。\n" +
            "2. 掌机自带即时存档与回退，Boss 前存一档，试错成本最低。\n" +
            "3. 攻略里「开局命数 99」默认开启，关掉即恢复原版 3 条命，随时可切回。\n\n" +
            "三、通用打法\n" +
            "1. 武器优先级：S 散弹 ≥ H 追踪导弹 > L 激光 > C 爆破弹 > F 火焰。\n" +
            "2. 打 Boss 善用 R 站定瞄准，手不抖、方向准；跑图时用 L 锁定方向边走边清高处的炮台。\n" +
            "3. 阵亡后武器会掉回默认步枪，残血时先拉开距离保命，别为了一口胶囊硬吃弹幕。\n" +
            "4. 遇到连续弹幕先找屏幕边角站定，看清节奏再动，比乱跳更安全。"
        }
      ];
    },

    setCheat: function(id, on) {
      if (id === "lives") {
        livesCheatOn = !!on;
        if (livesCheatOn) {
          enforceLivesCheat();
        } else {
          writeLivesFlag(0);
          var cur = readLives();
          if (cur > LIVES_ORIG_VALUE) writeLives(LIVES_ORIG_VALUE);
        }
        return livesCheatOn;
      }
      return false;
    },

    audioDiag: function() {
      return {
        isMute: isMute,
        hasGba: !!gba,
        hasAudio: !!(gba && gba.audio),
        ctxState: (gba && gba.audio && gba.audio.context) ? gba.audio.context.state : "none",
        enabled: (gba && gba.audio) ? gba.audio.enabled : false
      };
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

  if (typeof window !== 'undefined') {
    window.GGEMU_CORE = coreInstance;
    window.GBA_CORE = coreInstance;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = coreInstance;
  }
})();
