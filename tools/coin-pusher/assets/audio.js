(function (root) {
  'use strict';

  var ctx = null;
  var masterGain = null;
  var bgmGain = null;
  var recTapGain = null;
  var recDest = null;
  var recKeepAliveOsc = null;
  var recKeepAliveGain = null;
  var noiseBuffer = null;
  var muted = false;
  var unlocked = false;
  var silentAudioEl = null;
  var needReviveAfterNative = false;

  // 欢快合成配乐（124 BPM 16分音符序列调度器）
  var BGM_STEP_SEC = 60 / 124 / 4;
  var bgmTimer = null;
  var bgmEnabled = true;
  var bgmStep = 0;
  var bgmNextTime = 0;
  var bgmRush = false;

  var BGM_MELODY_64 = [
    72, 0, 76, 0,  79, 0, 76, 0,  84, 0, 79, 0,  76, 79, 72, 0,
    74, 0, 77, 0,  81, 0, 79, 0,  77, 0, 74, 0,  71, 0, 74, 0,
    72, 0, 76, 0,  79, 0, 84, 0,  83, 0, 79, 0,  76, 79, 84, 0,
    77, 0, 81, 0,  79, 0, 76, 0,  74, 0, 79, 0,  72, 0, 0, 0
  ];

  var BGM_BASS_64 = [
    48, 0, 60, 0,  48, 0, 60, 0,  48, 0, 60, 0,  55, 0, 60, 0,
    53, 0, 65, 0,  53, 0, 65, 0,  55, 0, 67, 0,  55, 0, 62, 0,
    48, 0, 60, 0,  48, 0, 60, 0,  52, 0, 64, 0,  57, 0, 69, 0,
    53, 0, 65, 0,  55, 0, 67, 0,  48, 0, 55, 0,  48, 0, 60, 0
  ];

  var BGM_DRUM_16 = [
    1, 3, 2, 3,  1, 3, 2, 3,  1, 3, 2, 3,  1, 1, 2, 3
  ];

  var SILENT_WAV_URI =
    'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  function ensureSilentMedia() {
    if (silentAudioEl || typeof document === 'undefined') return silentAudioEl;
    try {
      var el = document.createElement('audio');
      el.setAttribute('playsinline', '');
      el.setAttribute('webkit-playsinline', '');
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0.01;
      el.src = SILENT_WAV_URI;
      el.style.display = 'none';
      (document.body || document.documentElement).appendChild(el);
      silentAudioEl = el;
    } catch (e) {}
    return silentAudioEl;
  }

  function ensureNoiseBuf(c) {
    if (!c || noiseBuffer) return noiseBuffer;
    try {
      var len = Math.floor(c.sampleRate * 0.25);
      var buf = c.createBuffer(1, len, c.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) {
        d[i] = Math.random() * 2 - 1;
      }
      noiseBuffer = buf;
    } catch (e) {}
    return noiseBuffer;
  }

  function stopBgmScheduler() {
    if (bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
    bgmNextTime = 0;
  }

  function destroyCtxForRebuild() {
    stopBgmScheduler();
    try { if (recKeepAliveOsc) { recKeepAliveOsc.stop(); recKeepAliveOsc.disconnect(); } } catch (e) {}
    try { if (recKeepAliveGain) recKeepAliveGain.disconnect(); } catch (e) {}
    try { if (recTapGain) recTapGain.disconnect(); } catch (e) {}
    if (ctx) {
      try { if (ctx.state !== 'closed') ctx.close(); } catch (e) {}
    }
    ctx = null;
    masterGain = null;
    bgmGain = null;
    recTapGain = null;
    recDest = null;
    recKeepAliveOsc = null;
    recKeepAliveGain = null;
    noiseBuffer = null;
    unlocked = false;
  }

  function ensureContext() {
    if (muted) return null;
    if (ctx && ctx.state === 'closed') destroyCtxForRebuild();
    if (ctx) return ctx;
    if (typeof window === 'undefined') return null;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.84;
      masterGain.connect(ctx.destination);

      bgmGain = ctx.createGain();
      bgmGain.gain.value = bgmRush ? 0.42 : 0.34;
      bgmGain.connect(masterGain);

      recTapGain = ctx.createGain();
      recTapGain.gain.value = muted ? 0 : 0.92;
      masterGain.connect(recTapGain);
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  function scheduleBgmStep(stepIdx, at) {
    if (!ctx || !bgmGain || muted) return;
    var pitchShift = bgmRush ? 2 : 0;
    var mel = BGM_MELODY_64[stepIdx % BGM_MELODY_64.length];
    var bass = BGM_BASS_64[stepIdx % BGM_BASS_64.length];
    var drum = BGM_DRUM_16[stepIdx % BGM_DRUM_16.length];

    if (mel > 0) {
      try {
        var o1 = ctx.createOscillator();
        var g1 = ctx.createGain();
        o1.type = bgmRush ? 'square' : 'triangle';
        o1.frequency.setValueAtTime(midiToFreq(mel + pitchShift), at);
        g1.gain.setValueAtTime(0.0001, at);
        g1.gain.linearRampToValueAtTime(0.14, at + 0.01);
        g1.gain.exponentialRampToValueAtTime(0.0001, at + 0.16);
        o1.connect(g1);
        g1.connect(bgmGain);
        o1.start(at);
        o1.stop(at + 0.17);
      } catch (e) {}
    }

    if (bass > 0) {
      try {
        var o2 = ctx.createOscillator();
        var g2 = ctx.createGain();
        o2.type = 'sine';
        o2.frequency.setValueAtTime(midiToFreq(bass + pitchShift), at);
        g2.gain.setValueAtTime(0.0001, at);
        g2.gain.linearRampToValueAtTime(0.18, at + 0.008);
        g2.gain.exponentialRampToValueAtTime(0.0001, at + 0.13);
        o2.connect(g2);
        g2.connect(bgmGain);
        o2.start(at);
        o2.stop(at + 0.14);
      } catch (e) {}
    }

    if (drum === 1) {
      try {
        var dk = ctx.createOscillator();
        var dg = ctx.createGain();
        dk.type = 'sine';
        dk.frequency.setValueAtTime(125, at);
        dk.frequency.exponentialRampToValueAtTime(44, at + 0.09);
        dg.gain.setValueAtTime(0.22, at);
        dg.gain.exponentialRampToValueAtTime(0.0001, at + 0.1);
        dk.connect(dg);
        dg.connect(bgmGain);
        dk.start(at);
        dk.stop(at + 0.11);
      } catch (e) {}
    } else if (drum === 2 || drum === 3) {
      var nb = ensureNoiseBuf(ctx);
      if (nb) {
        try {
          var ns = ctx.createBufferSource();
          ns.buffer = nb;
          var flt = ctx.createBiquadFilter();
          flt.type = 'highpass';
          flt.frequency.value = drum === 2 ? 1600 : 4800;
          var ng = ctx.createGain();
          ng.gain.setValueAtTime(drum === 2 ? 0.09 : 0.035, at);
          ng.gain.exponentialRampToValueAtTime(0.0001, at + (drum === 2 ? 0.08 : 0.035));
          ns.connect(flt);
          flt.connect(ng);
          ng.connect(bgmGain);
          ns.start(at);
          ns.stop(at + 0.09);
        } catch (e) {}
      }
    }
  }

  function pumpBgmScheduler() {
    if (muted || !bgmEnabled || !ctx || ctx.state !== 'running') return;
    var stepSec = bgmRush ? BGM_STEP_SEC * 0.88 : BGM_STEP_SEC;
    var now = ctx.currentTime;
    if (!bgmNextTime || bgmNextTime < now - 0.15) {
      bgmNextTime = now + 0.02;
    }
    var guard = 0;
    while (bgmNextTime < now + 0.16 && guard < 8) {
      scheduleBgmStep(bgmStep, bgmNextTime);
      bgmStep = (bgmStep + 1) % 64;
      bgmNextTime += stepSec;
      guard++;
    }
  }

  function startBgmScheduler() {
    bgmEnabled = true;
    if (muted) return;
    var c = ensureContext();
    if (!c) return;
    if (!bgmTimer && typeof setInterval === 'function') {
      bgmTimer = setInterval(pumpBgmScheduler, 45);
    }
    pumpBgmScheduler();
  }

  function setRushMood(on) {
    bgmRush = !!on;
    if (bgmGain && ctx) {
      try { bgmGain.gain.setValueAtTime(bgmRush ? 0.42 : 0.34, ctx.currentTime); } catch (e) {}
    }
  }

  function unlockInternal(hard) {
    if (muted) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
    } catch (e) {}

    try {
      if (root.xhs && root.xhs.miniTool && typeof root.xhs.miniTool.enableAudio === 'function') {
        root.xhs.miniTool.enableAudio();
      } else if (root.xhsBridge && typeof root.xhsBridge.enableAudio === 'function') {
        root.xhsBridge.enableAudio();
      }
    } catch (e) {}

    var el = ensureSilentMedia();
    if (el) {
      try {
        if (hard && !el.paused) el.pause();
        if (el.paused) {
          var p = el.play();
          if (p && typeof p.catch === 'function') p.catch(function () {});
        }
      } catch (e) {}
    }

    var c = ensureContext();
    if (!c) return;
    if (c.state !== 'running') {
      try { c.resume(); } catch (e) {}
    }
    if (!unlocked) {
      try {
        var b = c.createBuffer(1, 1, 22050);
        var s = c.createBufferSource();
        s.buffer = b;
        s.connect(c.destination);
        s.start(0);
        unlocked = true;
      } catch (e) {}
    }

    if (bgmEnabled) startBgmScheduler();

    if (hard && c.state === 'running') {
      var snapTime = c.currentTime;
      setTimeout(function () {
        if (!muted && ctx === c && c.state !== 'closed') {
          if (c.state !== 'running' || Math.abs(c.currentTime - snapTime) < 0.005) {
            destroyCtxForRebuild();
            ensureContext();
            if (bgmEnabled) startBgmScheduler();
          }
        }
      }, 220);
    }
  }

  function unlock() {
    if (needReviveAfterNative) {
      needReviveAfterNative = false;
      unlockInternal(true);
      return;
    }
    unlockInternal(false);
  }

  function forceRevive() {
    unlockInternal(true);
  }

  function markNeedRevive() {
    needReviveAfterNative = true;
  }

  function reviveOnShow() {
    if (muted) return;
    var delays = [0, 120, 450, 1100, 2200];
    for (var i = 0; i < delays.length; i++) {
      setTimeout(function () {
        if (!muted) unlockInternal(true);
      }, delays[i]);
    }
  }

  function setMuted(m) {
    muted = !!m;
    if (muted) stopBgmScheduler();
    if (masterGain && ctx) {
      try { masterGain.gain.setValueAtTime(muted ? 0 : 0.84, ctx.currentTime); } catch (e) { masterGain.gain.value = muted ? 0 : 0.84; }
    }
    if (recTapGain && ctx) {
      try { recTapGain.gain.setValueAtTime(muted ? 0 : 0.92, ctx.currentTime); } catch (e) { recTapGain.gain.value = muted ? 0 : 0.92; }
    }
    if (muted && silentAudioEl && !silentAudioEl.paused) {
      try { silentAudioEl.pause(); } catch (e) {}
    } else if (!muted) {
      unlockInternal(true);
    }
    return muted;
  }

  function isMuted() {
    return muted;
  }

  function toggleMute() {
    return setMuted(!muted);
  }

  function connectRecordingAudio() {
    var c = ensureContext();
    if (!c || typeof c.createMediaStreamDestination !== 'function') return null;
    if (!muted) unlockInternal(false);
    try {
      if (!recDest) {
        recDest = c.createMediaStreamDestination();
        recTapGain.connect(recDest);
      }
      if (!recKeepAliveOsc) {
        recKeepAliveOsc = c.createOscillator();
        recKeepAliveGain = c.createGain();
        recKeepAliveOsc.frequency.value = 120;
        recKeepAliveGain.gain.value = 0.0001;
        recKeepAliveOsc.connect(recKeepAliveGain);
        recKeepAliveGain.connect(recDest);
        recKeepAliveOsc.start();
      }
      var tracks = recDest.stream.getAudioTracks();
      return tracks && tracks.length ? tracks[0] : null;
    } catch (e) {
      return null;
    }
  }

  function disconnectRecordingAudio() {
    // 保留 recTapGain 到 recDest 连接不硬断，防止 WebKit 音频会话异常暂停
  }

  function playTone(freq, dur, type, gainVal, slideTo) {
    if (muted) return;
    var c = ensureContext();
    if (!c || c.state !== 'running') return;
    var now = c.currentTime;
    try {
      var osc = c.createOscillator();
      var g = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + dur);
      }
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(gainVal || 0.18, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.01);
    } catch (e) {}
  }

  function playDrop() {
    playTone(1320 + Math.random() * 140, 0.09, 'triangle', 0.16, 920);
  }

  function playClink(intensity) {
    var base = 1850 + Math.random() * 550;
    var amp = Math.min(0.18, 0.07 + (intensity || 0.5) * 0.08);
    playTone(base, 0.075, 'sine', amp);
    playTone(base * 1.48, 0.055, 'triangle', amp * 0.45);
  }

  function playScore(combo) {
    var step = Math.min(12, Math.max(0, (combo || 1) - 1));
    var scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];
    var freq = scale[step % scale.length] * (step >= 8 ? 1.5 : 1);
    playTone(freq, 0.14, 'sine', 0.18);
    playTone(freq * 2, 0.09, 'triangle', 0.08);
  }

  function playCollectible() {
    var notes = [659.25, 880, 1174.66, 1567.98];
    for (var i = 0; i < notes.length; i++) {
      (function (idx) {
        setTimeout(function () {
          playTone(notes[idx], 0.2, 'sine', 0.18);
        }, idx * 55);
      })(i);
    }
  }

  function playShake() {
    playTone(125, 0.24, 'sawtooth', 0.22, 46);
  }

  function playRush() {
    var notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    for (var i = 0; i < notes.length; i++) {
      (function (idx) {
        setTimeout(function () {
          playTone(notes[idx], 0.22, 'triangle', 0.19);
        }, idx * 70);
      })(i);
    }
  }

  if (typeof document !== 'undefined') {
    var onGesture = function () { unlock(); };
    document.addEventListener('touchstart', onGesture, { passive: true });
    document.addEventListener('pointerdown', onGesture, { passive: true });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) reviveOnShow();
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', reviveOnShow);
      window.addEventListener('focus', reviveOnShow);
    }
  }

  var api = {
    unlock: unlock,
    forceRevive: forceRevive,
    markNeedRevive: markNeedRevive,
    reviveOnShow: reviveOnShow,
    setRushMood: setRushMood,
    setMuted: setMuted,
    setMute: setMuted,
    isMuted: isMuted,
    isMute: isMuted,
    toggleMute: toggleMute,
    connectRecordingAudio: connectRecordingAudio,
    disconnectRecordingAudio: disconnectRecordingAudio,
    playDrop: playDrop,
    playClink: playClink,
    playScore: playScore,
    playCollectible: playCollectible,
    playShake: playShake,
    playRush: playRush
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.WaterfallDeskAudio = api;
  }
})(typeof window !== 'undefined' ? window : global);
