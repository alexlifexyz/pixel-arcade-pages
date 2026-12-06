// 32 位掌机巅峰神作《超级马里奥赛车》官方掌机驱动
// 遵循 AGENTS.md 与 pitfalls.md 避坑准则：纯内存离屏 Canvas + 300 帧 START+A 秒开穿透 + 8 帧防漏缓冲 + 全量按键映射 + LZString 存档 + reset 重挂载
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
  var GBA_FRAME_MS = 1000 / 59.7275;
  var lastTickMs = 0;
  var frameAccumMs = 0;
  var renderSkippedStreak = 0;
  var audioConnected = false;
  var recAudioConnected = false;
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

  // 1. 初始化掌机按键配置与布局 (严格遵循 diamond 钻石四键规范，GBA 宽屏紧凑自适应，中文胶囊键)
  var padConfig = {
    name: '超级马里奥赛车',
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

  // 2. 键位映射表 (映射至 GBA 硬件键位索引，完备覆盖各种机型与皮肤模式)
  function mapButtonToGbaKey(btnId) {
    if (!gba || !gba.keypad) return -1;
    var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
    switch (norm) {
      case 'up': return gba.keypad.UP;
      case 'down': return gba.keypad.DOWN;
      case 'left': return gba.keypad.LEFT;
      case 'right': return gba.keypad.RIGHT;
      // 四键超任模式：正下方 B 键对齐 GBA A 键 (黄金人机工效落点，选单确认与跳跃)
      case 'b': return gba.keypad.A;
      case 'a': return gba.keypad.B;
      case 'x': return gba.keypad.R;
      case 'y': return gba.keypad.L;
      // GBA 双大键模式
      case 'gba-a': return gba.keypad.A;
      case 'gba-b': return gba.keypad.B;
      // 肩键
      case 'l':
      case 'gba-l': return gba.keypad.L;
      case 'r':
      case 'gba-r': return gba.keypad.R;
      // 功能键
      case 'start': return gba.keypad.START;
      case 'select': return gba.keypad.SELECT;
      default: return -1;
    }
  }

  // 3. 音频手势激活与录屏流分流
  var audioPrimes = 0;
  function activateAudio(force) {
    if (isMute) return;
    var isForce = (force === true);
    var ctx = (gba && gba.audio) ? gba.audio.context : null;
    if (!isForce && audioConnected && ctx && ctx.state === "running" && gba.audio.enabled && (!recAudioDest || recAudioConnected) && (!iosKeepAliveAudio || !iosKeepAliveAudio.paused)) {
      return;
    }
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}

    if (typeof window !== "undefined" && window.xhs && window.xhs.miniTool && (!audioConnected || isForce)) {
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
    ctx = gba.audio.context;

    if (ctx && ctx.state !== "running") {
      ctx.resume().catch(function() {});
    }

    if (ctx && gba.audio.jsAudio && (!audioConnected || isForce)) {
      try {
        gba.audio.jsAudio.connect(ctx.destination);
        audioConnected = true;
      } catch (_) {}
    }

    if (gba.audio && !gba.audio.enabled) {
      gba.audio.writeEnable(1);
      audioConnected = true;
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

    if (recAudioDest && gba.audio.connectRecordingAudio && (!recAudioConnected || isForce)) {
      gba.audio.connectRecordingAudio(recAudioDest);
      recAudioConnected = true;
    }
  }

  // 仅在实质手势与页面切回时激活音频，避免 touchmove 高频桥接抖动
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    ['touchstart', 'touchend', 'click', 'keydown', 'pointerdown'].forEach(function(evt) {
      document.addEventListener(evt, function() {
        activateAudio(evt === 'touchstart' || evt === 'click');
      }, { passive: true, once: false });
    });
    document.addEventListener('visibilitychange', function() {
      if (!document.hidden) activateAudio(true);
    });
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    ['pageshow', 'focus'].forEach(function(evt) {
      window.addEventListener(evt, function() { activateAudio(true); });
    });
  }

  // 4. 导出符合掌机外壳契约的标准对象
  var coreInstance = {
    title: '超级马里奥赛车',
    name: '超级马里奥赛车',
    padConfig: padConfig,

    video: function() {
      return { w: 240, h: 160 };
    },

    // 返回纯内存独立离屏 Canvas，杜绝抢占外壳 #screen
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
      audioConnected = false;
      recAudioConnected = false;
      if (gba.audio) {
        gba.audio.writeEnable(1);
        audioConnected = true;
        try {
          var savedMute = localStorage.getItem('mario-kart-gba_mute') || localStorage.getItem('ggemu_mute');
          if (savedMute !== null) {
            isMute = (savedMute === 'true');
            if (gba.audio.setMute) gba.audio.setMute(isMute);
          }
        } catch (_) {}
      }

      // 秒开穿透步进：300 帧交替注入 START + A 脉冲，前 295 帧跳过光栅化加速直达选单
      var rp = gba.video && gba.video.renderPath;
      for (var f = 0; f < 300; f++) {
        if (rp) rp.skipRender = (f < 295);
        if (f % 40 < 20) {
          gba.keypad.currentDown &= ~(1 << gba.keypad.START);
          gba.keypad.currentDown &= ~(1 << gba.keypad.A);
        } else {
          gba.keypad.currentDown |= (1 << gba.keypad.START);
          gba.keypad.currentDown |= (1 << gba.keypad.A);
        }
        gba.step();
      }
      if (rp) rp.skipRender = false;
      if (gba.keypad) gba.keypad.currentDown = 0x03FF;
      if (gba.audio && typeof gba.audio.sampleMask === 'number') {
        gba.audio.outputPointer = (gba.audio.samplePointer - 4608) & gba.audio.sampleMask;
      }
      lastTickMs = 0;
      frameAccumMs = 0;
      renderSkippedStreak = 0;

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
      audioConnected = false;
      recAudioConnected = false;
      if (targetRomData) {
        gba.setRom(targetRomData);
      }
      if (gba.keypad) {
        gba.keypad.currentDown = 0x03FF;
      }
      if (gba.audio) {
        if (!isMute) {
          gba.audio.writeEnable(1);
          audioConnected = true;
        } else if (gba.audio.setMute) {
          gba.audio.setMute(true);
        }
      }
      holdBuffers = {};
      userPressed = {};
      var rp = gba.video && gba.video.renderPath;
      for (var f = 0; f < 300; f++) {
        if (rp) rp.skipRender = (f < 295);
        if (f % 40 < 20) {
          gba.keypad.currentDown &= ~(1 << gba.keypad.START);
          gba.keypad.currentDown &= ~(1 << gba.keypad.A);
        } else {
          gba.keypad.currentDown |= (1 << gba.keypad.START);
          gba.keypad.currentDown |= (1 << gba.keypad.A);
        }
        gba.step();
      }
      if (rp) rp.skipRender = false;
      if (gba.keypad) gba.keypad.currentDown = 0x03FF;
      if (gba.audio && typeof gba.audio.sampleMask === 'number') {
        gba.audio.outputPointer = (gba.audio.samplePointer - 4608) & gba.audio.sampleMask;
      }
      lastTickMs = 0;
      frameAccumMs = 0;
      renderSkippedStreak = 0;
    },

    tick: function() {
      if (!gba) return;
      try {
        // 处理按键缓冲防漏帧 (8 帧维持)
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

        var rp = gba.video && gba.video.renderPath;
        if (speedMultiplier > 1) {
          var fastSteps = Math.max(1, Math.min(speedMultiplier | 0, 3));
          for (var fs = 0; fs < fastSteps; fs++) {
            if (rp) rp.skipRender = (fs < fastSteps - 1);
            gba.step();
          }
          if (rp) rp.skipRender = false;
          lastTickMs = 0;
          frameAccumMs = 0;
          return;
        }

        var now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (!lastTickMs) {
          lastTickMs = now;
          frameAccumMs = GBA_FRAME_MS;
        } else {
          var dt = now - lastTickMs;
          lastTickMs = now;
          if (dt < 0) dt = 0;
          if (dt > 66) dt = 66;
          frameAccumMs += dt;
        }

        var aud = gba.audio;
        var audioRunning = !!(aud && aud.enabled && !isMute && aud.context && aud.context.state === 'running');
        var avail = (audioRunning && typeof aud.getBufferedSamples === 'function') ? aud.getBufferedSamples() : 4608;

        // 防止 120Hz ProMotion 屏幕以 2 倍速运行
        if (frameAccumMs < GBA_FRAME_MS * 0.58 && (!audioRunning || avail >= 4800)) {
          return;
        }

        var steps = 1;
        if (frameAccumMs >= GBA_FRAME_MS * 1.85 || (audioRunning && avail < 3600)) {
          steps = 2;
        }
        frameAccumMs -= steps * GBA_FRAME_MS;
        if (frameAccumMs < -GBA_FRAME_MS) frameAccumMs = -GBA_FRAME_MS;
        if (frameAccumMs > GBA_FRAME_MS * 2) frameAccumMs = GBA_FRAME_MS * 2;

        for (var s = 0; s < steps; s++) {
          var isLast = (s === steps - 1);
          var emergencySkip = isLast && audioRunning && avail < 2600 && renderSkippedStreak < 1;
          if (rp) rp.skipRender = (!isLast || emergencySkip);
          gba.step();
          if (emergencySkip) renderSkippedStreak++;
          else if (isLast) renderSkippedStreak = 0;
        }
        if (rp) rp.skipRender = false;
      } catch (err) {
        if (gba && gba.video && gba.video.renderPath) {
          gba.video.renderPath.skipRender = false;
        }
      }
    },

    // 标准按键输入分发接口 (8 帧触控防漏缓冲 + Active-Low 电平)
    setButton: function(btnId, pressed) {
      activateAudio();
      if (!gba || !gba.keypad) return;
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");

      // START 键注入 A 键确认双保险
      if (norm === 'start') {
        if (pressed) {
          userPressed['start'] = true;
          holdBuffers['start'] = 8;
          userPressed['a'] = true;
          holdBuffers['a'] = 8;
          gba.keypad.currentDown &= ~(1 << gba.keypad.START);
          gba.keypad.currentDown &= ~(1 << gba.keypad.A);
        } else {
          userPressed['start'] = false;
          userPressed['a'] = false;
          if (holdBuffers['start'] <= 0) {
            gba.keypad.currentDown |= (1 << gba.keypad.START);
          }
          if (holdBuffers['a'] <= 0) {
            gba.keypad.currentDown |= (1 << gba.keypad.A);
          }
        }
        return;
      }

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
        localStorage.setItem('mario-kart-gba_mute', isMute ? 'true' : 'false');
        localStorage.setItem('ggemu_mute', isMute ? 'true' : 'false');
      } catch (e) {}
      if (gba && gba.audio && gba.audio.setMute) {
        gba.audio.setMute(isMute);
      }
      if (isMute) {
        if (iosKeepAliveAudio && typeof iosKeepAliveAudio.pause === "function") {
          try { iosKeepAliveAudio.pause(); } catch (_) {}
        }
      } else {
        if (gba && gba.audio && typeof gba.audio.sampleMask === 'number') {
          gba.audio.outputPointer = (gba.audio.samplePointer - 4608) & gba.audio.sampleMask;
        }
        activateAudio(true);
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
        if (gba.audio) {
          if (gba.audio.setMute) gba.audio.setMute(isMute);
          if (!isMute) {
            gba.audio.writeEnable(1);
            if (typeof gba.audio.sampleMask === 'number') {
              gba.audio.outputPointer = (gba.audio.samplePointer - 4608) & gba.audio.sampleMask;
            }
            activateAudio(true);
          }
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
        if (destNode === recAudioDest) recAudioConnected = true;
      }

      if (destNode && destNode.stream) {
        var tracks = destNode.stream.getAudioTracks();
        if (tracks && tracks.length > 0) {
          return tracks[0];
        }
      }
      return null;
    },

    getAudioNode: function() {
      return coreInstance.connectRecordingAudio();
    },

    activateAudio: activateAudio,
    resumeAudio: activateAudio,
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
