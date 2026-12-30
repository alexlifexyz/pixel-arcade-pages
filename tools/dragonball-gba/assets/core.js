// 《龙珠大冒险》(TGB v2.172 简体中文版) 最新拟物掌机驱动
// 遵循 AGENTS.md 与 pitfalls.md 避坑准则：纯内存离屏 Canvas + 秒开穿透 + 8 帧防漏缓冲 + setButton 标准分发 + LZString 存档 + 纯内存重挂载复位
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
  var audioConnected = false;
  var minHoldFrames = {};
  var userPressed = {};

  var padConfig = {
    name: '龙珠大冒险',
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

  function mapButtonToGbaKey(btnId) {
    if (!gba || !gba.keypad) return -1;
    var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
    switch (norm) {
      case 'up': return gba.keypad.UP;
      case 'down': return gba.keypad.DOWN;
      case 'left': return gba.keypad.LEFT;
      case 'right': return gba.keypad.RIGHT;
      case 'b': return gba.keypad.A;
      case 'a': return gba.keypad.B;
      case 'x': return gba.keypad.R;
      case 'y': return gba.keypad.L;
      case 'gba-a': return gba.keypad.A;
      case 'gba-b': return gba.keypad.B;
      case 'l':
      case 'gba-l': return gba.keypad.L;
      case 'r':
      case 'gba-r': return gba.keypad.R;
      case 'start': return gba.keypad.START;
      case 'select': return gba.keypad.SELECT;
      default: return -1;
    }
  }

  function runBootWarmup() {
    if (!gba || !gba.keypad) return;
    gba.keypad.currentDown = 0x03FF;
      for (var f = 0; f < 300; f++) {
        gba.keypad.currentDown = 0x03FF;
        if (f >= 120 && f <= 280 && (f % 60 < 15)) {
          gba.keypad.currentDown &= ~(1 << gba.keypad.START);
        }
        gba.step();
      }
    gba.keypad.currentDown = 0x03FF;
  }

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

    if (ctx && gba.audio.jsAudio && !audioConnected) {
      try {
        gba.audio.jsAudio.connect(ctx.destination);
        audioConnected = true;
      } catch (_) {}
    }

    if (gba.audio && !gba.audio.enabled) {
      gba.audio.writeEnable(1);
    }

    if (ctx && audioPrimes < 5) {
      audioPrimes++;
      try {
        var dummy = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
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

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    ['touchstart', 'touchend', 'click', 'keydown', 'pointerdown'].forEach(function(evt) {
      document.addEventListener(evt, function() {
        activateAudio();
      }, { passive: true, once: false });
    });
  }

  var coreInstance = {
    id: 'dragonball-gba',
    title: '龙珠大冒险',
    name: '龙珠大冒险',
    padConfig: padConfig,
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
      targetRomData = romData || (typeof window !== 'undefined' ? (window.ROM_BUFFER || window.ROM_DATA) : null);

      if (!canvas && typeof document !== 'undefined' && document.createElement) {
        canvas = document.createElement('canvas');
        canvas.width = 240;
        canvas.height = 160;
      }

      var GBAClass = (typeof window !== 'undefined') ? (window.GameBoyAdvance || window.GBA) : null;
      if (!GBAClass) {
        console.error('[GBA CORE] GameBoyAdvance class not found!');
        return;
      }

      try {
        gba = new GBAClass();
        audioConnected = false;
        gba.setCanvas(canvas);
        if (targetRomData) {
          gba.setRom(targetRomData);
        }
      } catch (e) {
        console.error('[GBA CORE] 初始化失败:', e);
        return;
      }

      try {
        var savedMute = localStorage.getItem('dragonball-gba_mute') || localStorage.getItem('ggemu_mute');
        if (savedMute !== null) {
          isMute = (savedMute === 'true');
        }
      } catch (_) {}

      if (gba.audio) {
        if (gba.audio.setMute) gba.audio.setMute(isMute);
        if (!isMute) {
          gba.audio.writeEnable(1);
        }
      }

      minHoldFrames = {};
      userPressed = {};
      runBootWarmup();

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
        activateAudio();
      }
      minHoldFrames = {};
      userPressed = {};
      runBootWarmup();
    },

    tick: function() {
      if (!gba) return;
      try {
        function syncKeypad() {
          if (!gba || !gba.keypad) return;
          var mask = 0x03FF;
          var k, idx;
          for (k in userPressed) {
            if (userPressed.hasOwnProperty(k) && userPressed[k]) {
              idx = mapButtonToGbaKey(k);
              if (idx >= 0) mask &= ~(1 << idx);
            }
          }
          for (k in minHoldFrames) {
            if (minHoldFrames.hasOwnProperty(k) && minHoldFrames[k] > 0) {
              idx = mapButtonToGbaKey(k);
              if (idx >= 0) mask &= ~(1 << idx);
            }
          }
          gba.keypad.currentDown = mask;
        }

        function onBeforeStep() {
          syncKeypad();
          for (var k in minHoldFrames) {
            if (minHoldFrames.hasOwnProperty(k) && minHoldFrames[k] > 0) {
              minHoldFrames[k]--;
            }
          }
        }

        if (!isMute && gba.audio && !gba.audio.enabled) {
          gba.audio.writeEnable(1);
        }

        var steps = Math.max(1, Math.min(speedMultiplier, 3));
        if (typeof gba.tickPaced === 'function') {
          return gba.tickPaced(steps, onBeforeStep) !== false;
        } else {
          for (var s = 0; s < steps; s++) {
            onBeforeStep();
            gba.step();
          }
        }
        syncKeypad();
      } catch (err) {}
    },

    setButton: function(btnId, pressed) {
      activateAudio();
      var norm = String(btnId || "").toLowerCase().replace(/^btn-/, "");
      var keyIdx = mapButtonToGbaKey(norm);
      if (keyIdx < 0 || !gba || !gba.keypad) return;

      if (pressed) {
        userPressed[norm] = true;
        // 方向键与动作键仅保底 1 帧防同帧漏采样，松手即刻释放，确保双击疾跑与高频连招零粘滞；仅 START/SELECT 保底 4 帧
        minHoldFrames[norm] = (norm === 'start' || norm === 'select') ? 4 : 1;
      } else {
        userPressed[norm] = false;
      }

      var mask = 0x03FF;
      var k, idx;
      for (k in userPressed) {
        if (userPressed.hasOwnProperty(k) && userPressed[k]) {
          idx = mapButtonToGbaKey(k);
          if (idx >= 0) mask &= ~(1 << idx);
        }
      }
      for (k in minHoldFrames) {
        if (minHoldFrames.hasOwnProperty(k) && minHoldFrames[k] > 0) {
          idx = mapButtonToGbaKey(k);
          if (idx >= 0) mask &= ~(1 << idx);
        }
      }
      gba.keypad.currentDown = mask;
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

    isMute: function() {
      return isMute;
    },

    toggleMute: function() {
      coreInstance.setMute(!isMute);
      return isMute;
    },

    setMuted: function(mute) {
      coreInstance.setMute(mute);
    },

    setMute: function(mute) {
      isMute = !!mute;
      try {
        localStorage.setItem('dragonball-gba_mute', isMute ? 'true' : 'false');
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
          activateAudio();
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

    getAudioNode: function() {
      return (gba && gba.audio && gba.audio.jsAudio) ? gba.audio.jsAudio : null;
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
      audioConnected = false;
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
