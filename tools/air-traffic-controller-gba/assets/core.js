// GBA 硬核机场塔台模拟调度神作《我是航空管制员 中文版》(Air Traffic Controller) 掌机驱动
// 遵循 AGENTS.md 规范：两键掌机 + 实体机械十字键 + 32768 环形缓冲区音频 + 59s 录屏分流
(function() {
  'use strict';

  var gba = null;
  var canvas = null;
  var isMute = false;
  var speedMultiplier = 1;
  var animFrameId = null;
  var recAudioDest = null;
  var hostCallbacks = null;
  var targetRomData = null;

  // 物理按键状态与 8 帧防漏缓冲
  var physicalKeys = {};
  var holdBuffers = {
    start: 0,
    select: 0
  };

  // 1. 初始化掌机按键配置与布局 (严格遵循两键十字掌机形态规范：layout: "two-button", stick: false)
  var padConfig = {
    name: '我是航空管制员',
    layout: 'two-button',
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
      { id: 'btn-a', key: 'A', label: 'A', color: 'red' }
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
      case 'a': return gba.keypad.A;
      case 'b': return gba.keypad.B;
      case 'l': return gba.keypad.L;
      case 'r': return gba.keypad.R;
      case 'start': return gba.keypad.START;
      case 'select': return gba.keypad.SELECT;
      default: return -1;
    }
  }

  // 开机预热步进：配合脉冲穿透开场等待，直达全彩高辨识度主标题画面
  function warmupToTitle() {
    if (!gba) return;
    try {
      for (var f = 1; f <= 350; f++) {
        if (f < 340 && (f % 45 >= 20 && f % 45 < 28)) {
          gba.keypad.currentDown &= ~((1 << gba.keypad.START) | (1 << gba.keypad.A));
        } else {
          gba.keypad.currentDown = 0x03FF;
        }
        gba.step();
      }
    } catch (errStep) {
      console.warn('开机预热轻微异常:', errStep);
    }
    if (gba.keypad) {
      gba.keypad.currentDown = 0x03FF;
    }
  }

  // 3. 音频手势激活、四重硬件静音锁与录屏流分流
  var audioPrimes = 0;
  var audioReadyFlag = false;
  var iosKeepAliveAudio = null;

  function ensureIosKeepAliveAudio() {
    if (iosKeepAliveAudio || typeof document === "undefined" || typeof document.createElement !== "function") return;
    try {
      var a = document.createElement("audio");
      a.setAttribute("playsinline", "");
      a.setAttribute("webkit-playsinline", "");
      a.loop = true;
      a.volume = 0.01;
      a.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
      a.style.display = "none";
      if (document.body && typeof document.body.appendChild === "function") {
        document.body.appendChild(a);
      }
      iosKeepAliveAudio = a;
    } catch (_) {}
  }

  function clearAudioBuffers() {
    if (!gba || !gba.audio) return;
    var aud = gba.audio;
    try {
      if (aud.buffers && aud.buffers[0] && aud.buffers[1]) {
        if (typeof aud.buffers[0].fill === "function") aud.buffers[0].fill(0);
        if (typeof aud.buffers[1].fill === "function") aud.buffers[1].fill(0);
      }
      if (Array.isArray(aud.fifoA)) aud.fifoA.length = 0;
      if (Array.isArray(aud.fifoB)) aud.fifoB.length = 0;
      aud.fifoASample = 0;
      aud.fifoBSample = 0;
      aud.samplePointer = 0;
      aud.outputPointer = 0;
      aud.backup = 0;
    } catch (_) {}
  }

  function syncAudioHardwareLock() {
    if (!gba || !gba.audio) return;
    var aud = gba.audio;
    aud.masterEnable = !isMute;
    aud.masterVolume = isMute ? 0 : 1.0;
    if (typeof aud.setMute === "function") {
      try { aud.setMute(isMute); } catch (_) {}
    }
    if (isMute) {
      audioReadyFlag = false;
      clearAudioBuffers();
      if (iosKeepAliveAudio && typeof iosKeepAliveAudio.pause === "function") {
        try { iosKeepAliveAudio.pause(); } catch (_) {}
      }
      if (aud.context && aud.context.state === "running" && typeof aud.context.suspend === "function") {
        try { aud.context.suspend().catch(function() {}); } catch (_) {}
      }
    } else {
      if (aud.context && aud.jsAudio && typeof aud.jsAudio.connect === "function") {
        try { aud.jsAudio.connect(aud.context.destination); } catch (_) {}
      }
      if (!aud.enabled && typeof aud.writeEnable === "function") {
        try { aud.writeEnable(1); } catch (_) {}
      }
    }
  }

  function activateAudio(force) {
    if (isMute) return;
    var isForce = (force === true);
    if (!isForce && audioReadyFlag && gba && gba.audio && gba.audio.context && gba.audio.context.state === "running" && gba.audio.enabled && (!iosKeepAliveAudio || !iosKeepAliveAudio.paused)) {
      return;
    }

    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}

    if (typeof window !== "undefined" && window.xhs && window.xhs.miniTool && (!audioReadyFlag || isForce)) {
      try {
        if (typeof window.xhs.miniTool.enableAudio === "function") {
          window.xhs.miniTool.enableAudio();
        }
      } catch (_) {}
    }

    ensureIosKeepAliveAudio();
    if (iosKeepAliveAudio && iosKeepAliveAudio.paused && typeof iosKeepAliveAudio.play === "function") {
      try {
        var p = iosKeepAliveAudio.play();
        if (p && typeof p.catch === "function") p.catch(function() {});
      } catch (_) {}
    }

    if (!gba || !gba.audio) return;
    var aud = gba.audio;
    aud.masterEnable = true;
    aud.masterVolume = 1.0;

    var ctx = aud.context;
    if (ctx) {
      if ((ctx.state === "suspended" || ctx.state === "interrupted") && typeof ctx.resume === "function") {
        try { ctx.resume().catch(function() {}); } catch (_) {}
      }
      if ((!audioReadyFlag || isForce) && aud.jsAudio && typeof aud.jsAudio.connect === "function") {
        try { aud.jsAudio.connect(ctx.destination); } catch (_) {}
      }
      if (!aud.enabled && typeof aud.writeEnable === "function") {
        try { aud.writeEnable(1); } catch (_) {}
      }
      // 播放 1 个采样的静音 BufferSource，强制激活移动端 WebKit 底层硬件通电
      if (audioPrimes < 5 && typeof ctx.createBuffer === "function" && typeof ctx.createBufferSource === "function") {
        audioPrimes++;
        try {
          var dummy = ctx.createBufferSource();
          dummy.buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
          dummy.connect(ctx.destination);
          dummy.start(0);
        } catch (_) {}
      }
      if (recAudioDest && aud.connectRecordingAudio && (!audioReadyFlag || isForce)) {
        try { aud.connectRecordingAudio(recAudioDest); } catch (_) {}
      }
      if (ctx.state === "running" && aud.enabled) {
        audioReadyFlag = true;
      }
    }
  }

  // 绑定全手势捕获破冰（移除高频 touchmove，避免滑动时反复触发跨桥调用）
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    ["touchstart", "touchend", "click", "keydown", "mousedown"].forEach(function(evt) {
      document.addEventListener(evt, activateAudio, { capture: true, passive: true });
    });
  }

  // 4. 核心驱动对外接口
  var coreInstance = {
    name: '我是航空管制员',
    pad: padConfig,

    video: function() {
      return { w: 240, h: 160 };
    },

    source: function() {
      return canvas;
    },

    boot: function(romData, host) {
      hostCallbacks = host || {};

      // 准备离屏/主画布
      if (!canvas && typeof document !== 'undefined' && document.createElement) {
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

      // 读取用户偏好静音设置
      try {
        var savedMute = localStorage.getItem('air_traffic_controller_gba_mute') || localStorage.getItem('ggemu_mute');
        if (savedMute !== null) {
          isMute = (savedMute === 'true');
        }
      } catch (e) {}
      syncAudioHardwareLock();

      // 处理 ROM 数据加载
      var targetRom = romData || window.ROM_DATA || window.ROM_BUFFER;
      if (!targetRom && window.ROM_READY && typeof window.ROM_READY.then === 'function') {
        window.ROM_READY.then(function(buf) {
          coreInstance.boot(buf, host);
        });
        return;
      }

      // Base64 解码支持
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

      targetRomData = targetRom;
      var ok = gba.setRom(targetRom);
      if (!ok) {
        console.error('GBA 引擎载入 ROM 失败');
        if (hostCallbacks && hostCallbacks.toast) {
          hostCallbacks.toast('ROM 校验失败');
        }
        return;
      }

      // 开机预热：直达开场全彩主标题就绪状态
      warmupToTitle();

      console.log('我是航空管制员模拟引擎初始化成功，准备就绪');
      coreInstance._gba = gba;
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
      console.log('执行我是航空管制员内存复位');
      try {
        var rom = targetRomData || window.ROM_BUFFER || window.ROM_DATA;
        if (rom) {
          gba.setRom(rom);
        }
        if (gba.keypad) {
          gba.keypad.currentDown = 0x03FF;
        }
        holdBuffers.start = 0;
        holdBuffers.select = 0;
        physicalKeys = {};
        audioReadyFlag = false;
        warmupToTitle();
        syncAudioHardwareLock();
        if (!isMute) {
          activateAudio(true);
        }
        console.log('我是航空管制员复位成功，重新就绪');
      } catch (e) {
        console.error('复位失败:', e);
      }
    },

    // 逐帧步进渲染循环
    tick: function() {
      if (!gba) return;
      try {
        // 处理功能键 8 帧防漏缓冲
        if (holdBuffers.start > 0) {
          holdBuffers.start--;
          if (holdBuffers.start === 0 && !physicalKeys['start']) {
            if (gba.keypad) gba.keypad.currentDown |= (1 << gba.keypad.START);
          }
        }
        if (holdBuffers.select > 0) {
          holdBuffers.select--;
          if (holdBuffers.select === 0 && !physicalKeys['select']) {
            if (gba.keypad) gba.keypad.currentDown |= (1 << gba.keypad.SELECT);
          }
        }

        // 多倍速推进
        var steps = Math.max(1, Math.min(speedMultiplier, 3));
        for (var s = 0; s < steps; s++) {
          gba.step();
        }
      } catch (err) {
        // 容错防 crash
      }
    },

    // 掌机外壳按键核心契约 setButton(btnId, isPressed)
    setButton: function(btnId, pressed) {
      activateAudio();
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
      physicalKeys[norm] = !!pressed;

      if (norm === 'start') {
        if (pressed) {
          holdBuffers.start = 8;
          if (gba && gba.keypad) gba.keypad.currentDown &= ~(1 << gba.keypad.START);
        } else if (holdBuffers.start <= 0) {
          if (gba && gba.keypad) gba.keypad.currentDown |= (1 << gba.keypad.START);
        }
        return;
      }

      if (norm === 'select') {
        if (pressed) {
          holdBuffers.select = 8;
          if (gba && gba.keypad) gba.keypad.currentDown &= ~(1 << gba.keypad.SELECT);
        } else if (holdBuffers.select <= 0) {
          if (gba && gba.keypad) gba.keypad.currentDown |= (1 << gba.keypad.SELECT);
        }
        return;
      }

      var keyIdx = mapButtonToGbaKey(btnId);
      if (keyIdx >= 0 && gba && gba.keypad) {
        // GBA KEYINPUT 寄存器为 Active-Low (0 代表按下，1 代表松开)
        if (pressed) {
          gba.keypad.currentDown &= ~(1 << keyIdx);
        } else {
          gba.keypad.currentDown |= (1 << keyIdx);
        }
      }
    },

    // 兼容按键事件响应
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

    isMute: function() {
      return isMute;
    },

    setMuted: function(mute) {
      coreInstance.setMute(mute);
    },

    setMute: function(mute) {
      isMute = !!mute;
      try {
        localStorage.setItem('air_traffic_controller_gba_mute', isMute ? 'true' : 'false');
        localStorage.setItem('ggemu_mute', isMute ? 'true' : 'false');
      } catch (e) {}
      syncAudioHardwareLock();
      if (!isMute) {
        activateAudio(true);
      }
    },

    toggleMute: function() {
      coreInstance.setMute(!isMute);
      return isMute;
    },

    exportState: function() {
      if (!gba) return null;
      try {
        var rawState = gba.freeze();
        var jsonStr = JSON.stringify(rawState);
        if (typeof window.LZString !== 'undefined') {
          return window.LZString.compressToUTF16(jsonStr);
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
        if (typeof window.LZString !== 'undefined') {
          var decomp = window.LZString.decompressFromUTF16(compressed);
          if (decomp) jsonStr = decomp;
        }
        var rawState = JSON.parse(jsonStr);
        gba.defrost(rawState);
        audioReadyFlag = false;
        syncAudioHardwareLock();
        if (!isMute) {
          activateAudio(true);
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
    resumeAudio: function() { activateAudio(true); },
    audioDiag: function() {
      return {
        isMute: isMute,
        hasGba: !!gba,
        hasAudio: !!(gba && gba.audio),
        ctxState: (gba && gba.audio && gba.audio.context) ? gba.audio.context.state : "none",
        enabled: (gba && gba.audio) ? gba.audio.enabled : false
      };
    }
  };

  window.GGEMU_CORE = coreInstance;
})();
