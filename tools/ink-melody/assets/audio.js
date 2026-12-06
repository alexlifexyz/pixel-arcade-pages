(function (root) {
  'use strict';

  // 五声音阶实时声景合成器（楷书编钟古琴 / 行书古筝竹箫 / 草书疾风琵琶 + 磨墨白噪音）
  var ctx = null;
  var masterGain = null;
  var recDest = null;
  var recConnected = false;
  var muted = false;
  var activeTheme = 'xingshu';
  var lastNoteAt = 0;
  var grindNode = null;
  var grindGain = null;
  var noiseBuffer = null;
  var noteEvents = [];
  var silentAudioEl = null;

  var PENTA = (root.InkConfig && root.InkConfig.pentatonicFreqs) || [
    261.63, 293.66, 329.63, 392.00, 440.00,
    523.25, 587.33, 659.25, 783.99, 880.00, 1046.50
  ];
  var PENTA_NAMES = (root.InkConfig && root.InkConfig.pentatonicNames) || ['宫', '商', '角', '徵', '羽'];

  function ensureAudio() {
    if (typeof window === 'undefined') return null;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) {
      ctx = new AC();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.72;
      masterGain.connect(ctx.destination);
      initGrindNoise();
    }
    if (ctx.state === 'suspended') {
      try { ctx.resume(); } catch (e) {}
    }
    return ctx;
  }

  function initGrindNoise() {
    if (!ctx || grindNode) return;
    try {
      var len = Math.floor(ctx.sampleRate * 1.5);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = noiseBuffer.getChannelData(0);
      for (var i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.4;
      }
      grindNode = ctx.createBufferSource();
      grindNode.buffer = noiseBuffer;
      grindNode.loop = true;

      var filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1150;
      filter.Q.value = 1.8;

      grindGain = ctx.createGain();
      grindGain.gain.value = 0;

      grindNode.connect(filter);
      filter.connect(grindGain);
      grindGain.connect(masterGain);
      grindNode.start();
    } catch (e) {}
  }

  function unlockSilentHardware() {
    var c = ensureAudio();
    if (!c || muted) return;
    try {
      var buf = c.createBuffer(1, 1, c.sampleRate);
      var src = c.createBufferSource();
      src.buffer = buf;
      src.connect(c.destination);
      src.start(0);
    } catch (e) {}

    var mt = root.xhs && root.xhs.miniTool;
    if (mt && typeof mt.enableAudio === 'function') {
      try { mt.enableAudio(); } catch (e) {}
    }

    if (typeof document !== 'undefined' && !silentAudioEl) {
      try {
        silentAudioEl = document.createElement('audio');
        silentAudioEl.setAttribute('playsinline', '');
        silentAudioEl.setAttribute('webkit-playsinline', '');
        silentAudioEl.loop = true;
        silentAudioEl.volume = 0.001;
        silentAudioEl.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
        var p = silentAudioEl.play();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } catch (e) {}
    }
  }

  // 根据舞台坐标 Y（越高音越清亮）和速度映射到五声音阶
  function mapYToPentatonic(yNorm, speed) {
    var inv = 1 - Math.max(0, Math.min(1, yNorm));
    var speedBoost = speed > 1.2 ? 1 : 0;
    var idx = Math.min(PENTA.length - 1, Math.max(0, Math.floor(inv * (PENTA.length - 1)) + speedBoost));
    return {
      freq: PENTA[idx],
      idx: idx,
      name: PENTA_NAMES[idx % PENTA_NAMES.length]
    };
  }

  function playNote(freq, theme, velocity, isAccent) {
    var c = ensureAudio();
    if (!c || !masterGain || muted) return;
    var now = c.currentTime;
    var vel = Math.max(0.15, Math.min(1, velocity || 0.55));
    var t = theme || activeTheme;

    try {
      if (t === 'kaishu') {
        // 楷书：编钟泛音 + 沉稳古琴拨弦
        var osc = c.createOscillator();
        var mod = c.createOscillator();
        var modGain = c.createGain();
        var env = c.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * 0.5, now);
        mod.type = 'sine';
        mod.frequency.setValueAtTime(freq * 1.5, now);
        modGain.gain.setValueAtTime(isAccent ? 120 : 55, now);
        modGain.gain.exponentialRampToValueAtTime(2, now + 0.55);

        mod.connect(modGain);
        modGain.connect(osc.frequency);

        env.gain.setValueAtTime(0.001, now);
        env.gain.linearRampToValueAtTime(0.24 * vel, now + 0.014);
        env.gain.exponentialRampToValueAtTime(0.001, now + (isAccent ? 1.45 : 0.95));

        osc.connect(env);
        env.connect(masterGain);
        osc.start(now);
        mod.start(now);
        osc.stop(now + 1.5);
        mod.stop(now + 1.5);

        if (isAccent) {
          playDrumThud(c, now, 0.22 * vel);
        }
      } else if (t === 'caoshu') {
        // 狂草：清脆琵琶弹挑 + 疾风竹笛泛音
        var pOsc = c.createOscillator();
        var pFilter = c.createBiquadFilter();
        var pEnv = c.createGain();

        pOsc.type = 'sawtooth';
        pOsc.frequency.setValueAtTime(freq * 1.03, now);
        pOsc.frequency.exponentialRampToValueAtTime(freq, now + 0.045);

        pFilter.type = 'bandpass';
        pFilter.frequency.setValueAtTime(freq * 2.8, now);
        pFilter.frequency.exponentialRampToValueAtTime(freq * 1.1, now + 0.35);
        pFilter.Q.value = 2.6;

        pEnv.gain.setValueAtTime(0.001, now);
        pEnv.gain.linearRampToValueAtTime(0.26 * vel, now + 0.006);
        pEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

        pOsc.connect(pFilter);
        pFilter.connect(pEnv);
        pEnv.connect(masterGain);
        pOsc.start(now);
        pOsc.stop(now + 0.46);

        if (isAccent || vel > 0.72) {
          // 疾笛气息高音点缀
          var fOsc = c.createOscillator();
          var fEnv = c.createGain();
          fOsc.type = 'triangle';
          fOsc.frequency.setValueAtTime(freq * 2, now);
          fEnv.gain.setValueAtTime(0.001, now);
          fEnv.gain.linearRampToValueAtTime(0.07 * vel, now + 0.04);
          fEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
          fOsc.connect(fEnv);
          fEnv.connect(masterGain);
          fOsc.start(now);
          fOsc.stop(now + 0.5);
        }
      } else {
        // 行书（默认）：古筝拨弦 + 柔和竹箫延音
        var zOsc = c.createOscillator();
        var zSub = c.createOscillator();
        var zFilter = c.createBiquadFilter();
        var zEnv = c.createGain();

        zOsc.type = 'triangle';
        zOsc.frequency.setValueAtTime(freq * 1.012, now);
        zOsc.frequency.exponentialRampToValueAtTime(freq, now + 0.06);

        zSub.type = 'sine';
        zSub.frequency.setValueAtTime(freq * 2, now);

        zFilter.type = 'lowpass';
        zFilter.frequency.setValueAtTime(2400 + vel * 1800, now);
        zFilter.frequency.exponentialRampToValueAtTime(680, now + 0.75);

        zEnv.gain.setValueAtTime(0.001, now);
        zEnv.gain.linearRampToValueAtTime(0.22 * vel, now + 0.01);
        zEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.88);

        zOsc.connect(zFilter);
        zSub.connect(zFilter);
        zFilter.connect(zEnv);
        zEnv.connect(masterGain);
        zOsc.start(now);
        zSub.start(now);
        zOsc.stop(now + 0.92);
        zSub.stop(now + 0.92);
      }
    } catch (e) {}
  }

  function playDrumThud(c, now, gainVal) {
    try {
      var dOsc = c.createOscillator();
      var dEnv = c.createGain();
      dOsc.type = 'sine';
      dOsc.frequency.setValueAtTime(118, now);
      dOsc.frequency.exponentialRampToValueAtTime(46, now + 0.24);
      dEnv.gain.setValueAtTime(gainVal, now);
      dEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      dOsc.connect(dEnv);
      dEnv.connect(masterGain);
      dOsc.start(now);
      dOsc.stop(now + 0.34);
    } catch (e) {}
  }

  var InkAudio = {
    activate: function () {
      unlockSilentHardware();
    },

    setTheme: function (themeId) {
      activeTheme = themeId || 'xingshu';
    },

    getTheme: function () {
      return activeTheme;
    },

    setMuted: function (m) {
      muted = !!m;
      if (masterGain && ctx) {
        masterGain.gain.setValueAtTime(muted ? 0 : 0.72, ctx.currentTime);
      }
      if (grindGain && ctx && muted) {
        grindGain.gain.setValueAtTime(0, ctx.currentTime);
      }
    },

    isMuted: function () {
      return muted;
    },

    toggleMute: function () {
      this.setMuted(!muted);
      return muted;
    },

    clearEvents: function () {
      noteEvents = [];
    },

    getNoteEvents: function () {
      return noteEvents.slice();
    },

    // 根据运笔点实时触发音符与记录乐谱波形
    triggerStrokePoint: function (yNorm, speed, isStart, recordEvent) {
      var now = Date.now();
      var minGapMs = activeTheme === 'caoshu' ? 58 : (activeTheme === 'xingshu' ? 85 : 120);
      if (!isStart && now - lastNoteAt < minGapMs) {
        this.setGrindLevel(Math.min(0.03, speed * 0.015));
        return null;
      }
      lastNoteAt = now;

      var mapped = mapYToPentatonic(yNorm, speed);
      var velocity = Math.max(0.28, Math.min(0.95, 0.42 + speed * 0.28));
      playNote(mapped.freq, activeTheme, velocity, isStart);
      this.setGrindLevel(Math.min(0.032, speed * 0.018));

      if (recordEvent !== false) {
        noteEvents.push({
          t: now,
          freq: mapped.freq,
          idx: mapped.idx,
          name: mapped.name,
          vel: velocity
        });
        if (noteEvents.length > 160) {
          noteEvents.shift();
        }
      }
      return mapped;
    },

    setGrindLevel: function (level) {
      if (!grindGain || !ctx || muted) return;
      try {
        grindGain.gain.setTargetAtTime(Math.max(0, Math.min(0.04, level || 0)), ctx.currentTime, 0.04);
      } catch (e) {}
    },

    playClick: function () {
      var c = ensureAudio();
      if (!c || !masterGain || muted) return;
      try {
        var now = c.currentTime;
        var osc = c.createOscillator();
        var env = c.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(660, now);
        osc.frequency.exponentialRampToValueAtTime(380, now + 0.05);
        env.gain.setValueAtTime(0.08, now);
        env.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.connect(env);
        env.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.07);
      } catch (e) {}
    },

    playSealStamp: function () {
      var c = ensureAudio();
      if (!c || !masterGain || muted) return;
      try {
        var now = c.currentTime;
        playDrumThud(c, now, 0.28);
        playNote(523.25, 'kaishu', 0.6, true);
      } catch (e) {}
    },

    playChordClear: function () {
      var c = ensureAudio();
      if (!c || !masterGain || muted) return;
      var notes = [261.63, 329.63, 392.00, 523.25, 659.25];
      for (var i = 0; i < notes.length; i++) {
        (function (freq, delayMs) {
          setTimeout(function () {
            playNote(freq, 'xingshu', 0.65, false);
          }, delayMs);
        })(notes[i], i * 95);
      }
    },

    connectRecordingAudio: function () {
      var c = ensureAudio();
      if (!c || !masterGain || typeof c.createMediaStreamDestination !== 'function') {
        return null;
      }
      if (!recDest) {
        recDest = c.createMediaStreamDestination();
      }
      if (!recConnected) {
        try {
          masterGain.connect(recDest);
          recConnected = true;
        } catch (e) {}
      }
      var tracks = recDest.stream ? recDest.stream.getAudioTracks() : [];
      return tracks.length ? tracks[0] : null;
    },

    disconnectRecordingAudio: function () {
      if (masterGain && recDest && recConnected) {
        try {
          masterGain.disconnect(recDest);
        } catch (e) {}
        recConnected = false;
      }
    }
  };

  root.InkAudio = InkAudio;
})(typeof window !== 'undefined' ? window : this);
