(function (root) {
  'use strict';

  var ctx = null;
  var masterGain = null;
  var sfxGain = null;
  var bgmGain = null;
  var recTapGain = null;
  var recDest = null;
  var recKeepAliveOsc = null;
  var recKeepAliveGain = null;
  var isMuted = false;
  var primed = false;
  var silentAudioEl = null;
  var noiseBuffer = null;

  var PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50];

  // 治愈系慢拍轻音乐：Cmaj7 - Am7 - Fmaj7 - G6 五声 Kalimba 温和琶音
  var BGM_SEQ = [
    261.63, 329.63, 392.00, 493.88, 523.25, 493.88, 392.00, 329.63,
    220.00, 261.63, 329.63, 392.00, 440.00, 392.00, 329.63, 261.63,
    174.61, 220.00, 261.63, 329.63, 349.23, 329.63, 261.63, 220.00,
    196.00, 246.94, 293.66, 329.63, 392.00, 329.63, 293.66, 246.94
  ];
  var BGM_STEP_SEC = 0.42;
  var bgmStep = 0;
  var nextBgmTime = 0;
  var bgmTimer = null;

  function buildAudioGraph() {
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      masterGain = ctx.createGain();
      sfxGain = ctx.createGain();
      bgmGain = ctx.createGain();
      recTapGain = ctx.createGain();

      masterGain.gain.value = isMuted ? 0 : 0.90;
      sfxGain.gain.value = 0.92;
      bgmGain.gain.value = 0.16;
      recTapGain.gain.value = 1.0;

      sfxGain.connect(masterGain);
      bgmGain.connect(masterGain);
      // 主输出直连喇叭；录屏分流仅挂接独立 recTapGain，永不调用 masterGain.disconnect()
      masterGain.connect(ctx.destination);
      masterGain.connect(recTapGain);
      noiseBuffer = null;
      primed = false;
      nextBgmTime = 0;
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  function ensureContext() {
    if (ctx && ctx.state === 'closed') {
      ctx = null;
    }
    if (ctx) return ctx;
    return buildAudioGraph();
  }

  function rebuildContextIfDead() {
    if (!ctx) return buildAudioGraph();
    if (ctx.state === 'closed') {
      try { disconnectRecordingAudio(); } catch (e) {}
      ctx = null;
      return buildAudioGraph();
    }
    return ctx;
  }

  function playSilentBreakIce(c) {
    if (!c || c.state === 'closed') return;
    try {
      var buf = c.createBuffer(1, 1, c.sampleRate || 44100);
      var src = c.createBufferSource();
      src.buffer = buf;
      src.connect(c.destination);
      src.start(0);
    } catch (e) {}
  }

  function getNoiseBuffer() {
    if (!ctx) return null;
    if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
    var sr = ctx.sampleRate || 44100;
    var len = sr * 2;
    var buf = ctx.createBuffer(1, len, sr);
    var ch = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buf;
    return buf;
  }

  function setupSilentMedia() {
    if (silentAudioEl || typeof document === 'undefined') return;
    try {
      var audio = document.createElement('audio');
      audio.setAttribute('playsinline', '');
      audio.setAttribute('webkit-playsinline', '');
      audio.loop = true;
      audio.volume = 0.001;
      audio.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
      silentAudioEl = audio;
    } catch (e) {}
  }

  function scheduleBgmNote(time, freq, stepIdx) {
    if (!ctx || !bgmGain || isMuted || ctx.state !== 'running') return;
    try {
      var osc = ctx.createOscillator();
      var overtone = ctx.createOscillator();
      var lp = ctx.createBiquadFilter();
      var g = ctx.createGain();

      osc.type = 'sine';
      overtone.type = 'triangle';
      osc.frequency.setValueAtTime(freq, time);
      overtone.frequency.setValueAtTime(freq * 2, time);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1450, time);
      lp.frequency.exponentialRampToValueAtTime(520, time + 0.65);

      var peak = (stepIdx % 8 === 0) ? 0.28 : 0.18;
      g.gain.setValueAtTime(0.0005, time);
      g.gain.linearRampToValueAtTime(peak, time + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0005, time + 0.85);

      var overGain = ctx.createGain();
      overGain.gain.value = 0.16;

      osc.connect(lp);
      overtone.connect(overGain);
      overGain.connect(lp);
      lp.connect(g);
      g.connect(bgmGain);

      osc.start(time);
      overtone.start(time);
      osc.stop(time + 0.90);
      overtone.stop(time + 0.90);
    } catch (e) {}
  }

  function pumpBgmScheduler() {
    if (!ctx || isMuted || ctx.state !== 'running') return;
    var horizon = ctx.currentTime + 0.25;
    if (!nextBgmTime || nextBgmTime < ctx.currentTime - 0.15) {
      nextBgmTime = ctx.currentTime + 0.04;
    }
    var guard = 0;
    while (nextBgmTime < horizon && guard < 6) {
      var freq = BGM_SEQ[bgmStep % BGM_SEQ.length];
      scheduleBgmNote(nextBgmTime, freq, bgmStep);
      nextBgmTime += BGM_STEP_SEC;
      bgmStep = (bgmStep + 1) % BGM_SEQ.length;
      guard += 1;
    }
  }

  function startBgmLoop() {
    if (bgmTimer || isMuted) return;
    if (ctx && (!nextBgmTime || nextBgmTime < ctx.currentTime)) {
      nextBgmTime = ctx.currentTime + 0.05;
    }
    bgmTimer = setInterval(pumpBgmScheduler, 100);
    pumpBgmScheduler();
  }

  function stopBgmLoop() {
    if (bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }

  function wakeAudioSessionAndMedia() {
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
    } catch (e) {}
    if (root.xhs && root.xhs.miniTool && typeof root.xhs.miniTool.enableAudio === 'function') {
      try { root.xhs.miniTool.enableAudio(); } catch (e) {}
    }
    setupSilentMedia();
    if (silentAudioEl && silentAudioEl.paused) {
      try { silentAudioEl.play().catch(function () {}); } catch (e) {}
    }
  }

  function activate() {
    if (isMuted) return;
    wakeAudioSessionAndMedia();
    var c = rebuildContextIfDead();
    if (!c) return;

    // 关键修复：判断 !== 'running'，同时覆盖 suspended 与 iOS 返回后的 interrupted 状态
    if (c.state !== 'running') {
      if (typeof c.resume === 'function') {
        try {
          c.resume().then(function () {
            if (masterGain && c.state === 'running') {
              try { masterGain.gain.setValueAtTime(0.90, c.currentTime); } catch (e) {}
            }
            nextBgmTime = c.currentTime + 0.04;
            pumpBgmScheduler();
          }).catch(function () {
            // 若原 AudioContext 在 iOS 录屏跳出后进入死锁态，下次手势尝试安全重建
            try { c.close(); } catch (err) {}
            ctx = null;
            var fresh = buildAudioGraph();
            if (fresh && typeof fresh.resume === 'function') {
              try { fresh.resume(); } catch (e2) {}
              playSilentBreakIce(fresh);
            }
          });
        } catch (e) {}
      }
      playSilentBreakIce(c);
    } else if (!primed) {
      primed = true;
      playSilentBreakIce(c);
    }

    if (masterGain && c.state === 'running') {
      try { masterGain.gain.setValueAtTime(0.90, c.currentTime); } catch (e) {}
    }
    if (bgmGain && c.state === 'running') {
      try { bgmGain.gain.setValueAtTime(0.16, c.currentTime); } catch (e) {}
    }
    if (recDest && recTapGain) {
      try { recTapGain.connect(recDest); } catch (e) {}
    }
    startBgmLoop();
  }

  function resume() {
    if (isMuted) return;
    activate();
    if (ctx) {
      if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
        try { ctx.resume().then(pumpBgmScheduler).catch(function () {}); } catch (e) {}
      }
      if (masterGain) {
        try { masterGain.gain.setValueAtTime(0.90, ctx.currentTime); } catch (e) {}
      }
      if (bgmGain) {
        try { bgmGain.gain.setValueAtTime(0.16, ctx.currentTime); } catch (e) {}
      }
      nextBgmTime = ctx.currentTime + 0.04;
    }
    if (silentAudioEl && silentAudioEl.paused) {
      try { silentAudioEl.play().catch(function () {}); } catch (e) {}
    }
    startBgmLoop();
  }

  function scheduleRevive() {
    if (isMuted) return;
    resume();
    setTimeout(resume, 120);
    setTimeout(resume, 450);
    setTimeout(resume, 1100);
  }

  function setMute(m) {
    isMuted = !!m;
    if (masterGain && ctx) {
      try {
        masterGain.gain.setValueAtTime(isMuted ? 0 : 0.90, ctx.currentTime);
      } catch (e) {}
    }
    if (bgmGain && ctx) {
      try {
        bgmGain.gain.setValueAtTime(isMuted ? 0 : 0.16, ctx.currentTime);
      } catch (e) {}
    }
    if (isMuted) {
      stopBgmLoop();
      if (silentAudioEl) {
        try { silentAudioEl.pause(); } catch (e) {}
      }
    } else {
      activate();
    }
  }

  function getMuted() {
    return isMuted;
  }

  function toggleMute() {
    setMute(!isMuted);
    return isMuted;
  }

  function disconnectRecordingAudio() {
    try {
      if (recKeepAliveOsc) {
        recKeepAliveOsc.stop();
        recKeepAliveOsc.disconnect();
      }
    } catch (e) {}
    try {
      if (recKeepAliveGain) recKeepAliveGain.disconnect();
    } catch (e) {}
    // 仅断开 recTapGain 分流输出，绝对不碰 masterGain -> ctx.destination 主链路
    try {
      if (recTapGain) recTapGain.disconnect();
    } catch (e) {}
    recKeepAliveOsc = null;
    recKeepAliveGain = null;
    recDest = null;
  }

  function connectRecordingAudio() {
    if (!isMuted) activate();
    var c = ensureContext();
    if (!c || typeof c.createMediaStreamDestination !== 'function') return null;
    try {
      if (c.state !== 'running' && typeof c.resume === 'function') {
        try { c.resume(); } catch (e) {}
      }
      disconnectRecordingAudio();
      recDest = c.createMediaStreamDestination();
      if (recTapGain) {
        try { recTapGain.connect(recDest); } catch (e) {}
      }
      recKeepAliveOsc = c.createOscillator();
      recKeepAliveGain = c.createGain();
      recKeepAliveOsc.frequency.value = 60;
      recKeepAliveGain.gain.value = 0.00005;
      recKeepAliveOsc.connect(recKeepAliveGain);
      recKeepAliveGain.connect(recDest);
      recKeepAliveOsc.start();
      var tracks = recDest.stream && recDest.stream.getAudioTracks ? recDest.stream.getAudioTracks() : [];
      return tracks && tracks.length > 0 ? tracks[0] : null;
    } catch (e) {
      return null;
    }
  }

  function playFilteredNoise(startTime, dur, filterType, freqStart, freqEnd, q, peakGain, attackMs) {
    if (!ctx || isMuted) return;
    var buf = getNoiseBuffer();
    if (!buf) return;
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var flt = ctx.createBiquadFilter();
    flt.type = filterType || 'bandpass';
    flt.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd && freqEnd !== freqStart) {
      flt.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + dur);
    }
    if (q) flt.Q.value = q;
    var atk = Math.min(dur * 0.4, (attackMs || 2) / 1000);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0005, startTime);
    g.gain.linearRampToValueAtTime(peakGain, startTime + Math.max(0.001, atk));
    g.gain.exponentialRampToValueAtTime(0.0005, startTime + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(sfxGain);
    src.start(startTime);
    src.stop(startTime + dur + 0.02);
  }

  function playTone(startTime, dur, type, f0, f1, peakGain, attackMs, filterType, filterFreq) {
    if (!ctx || isMuted) return;
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(f0, startTime);
    if (f1 && f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, f1), startTime + dur);
    }
    var atk = Math.min(dur * 0.4, (attackMs || 2) / 1000);
    g.gain.setValueAtTime(0.0005, startTime);
    g.gain.linearRampToValueAtTime(peakGain, startTime + Math.max(0.001, atk));
    g.gain.exponentialRampToValueAtTime(0.0005, startTime + dur);

    if (filterType && filterFreq) {
      var flt = ctx.createBiquadFilter();
      flt.type = filterType;
      flt.frequency.setValueAtTime(filterFreq, startTime);
      osc.connect(flt);
      flt.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(sfxGain);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  function jitterPitch() {
    return 0.95 + Math.random() * 0.10;
  }

  function play(sfxName, params) {
    if (isMuted) return;
    if (!ctx || ctx.state !== 'running') activate();
    if (!ctx || isMuted) return;
    params = params || {};
    var t = ctx.currentTime;
    var jit = jitterPitch();

    if (sfxName === 'sfx_plastic_creak') {
      playFilteredNoise(t, 0.045, 'bandpass', 2600, 2780, 4.5, 0.06, 8);
      playTone(t, 0.045, 'triangle', 420 * jit, 600 * jit, 0.03, 10, 'bandpass', 2600);
      return;
    }

    if (sfxName === 'sfx_pop_crystal') {
      playTone(t, 0.038, 'sine', 680 * jit, 145 * jit, 0.46, 1.5);
      playFilteredNoise(t, 0.008, 'bandpass', 2200, 1800, 1.6, 0.34, 1);
      return;
    }

    if (sfxName === 'sfx_pop_frosted') {
      playTone(t, 0.048, 'sine', 460 * jit, 115 * jit, 0.42, 2, 'lowpass', 1350);
      playFilteredNoise(t, 0.016, 'lowpass', 1350, 720, 1.1, 0.28, 2);
      return;
    }

    if (sfxName === 'sfx_pop_amber') {
      playTone(t, 0.056, 'triangle', 390 * jit, 92 * jit, 0.36, 2, 'lowpass', 1100);
      playTone(t + 0.004, 0.065, 'sine', 240 * jit, 74 * jit, 0.24, 3, 'lowpass', 1100);
      playFilteredNoise(t, 0.014, 'lowpass', 1100, 480, 2.2, 0.20, 2);
      return;
    }

    if (sfxName === 'sfx_pop_pearl') {
      playTone(t, 0.038, 'sine', 680 * jit, 145 * jit, 0.42, 1.5);
      playFilteredNoise(t, 0.008, 'bandpass', 2200, 1800, 1.6, 0.30, 1);
      var noteIdx = typeof params.noteIndex === 'number' && params.noteIndex >= 0
        ? (params.noteIndex % PENTATONIC_HZ.length)
        : Math.floor(Math.random() * PENTATONIC_HZ.length);
      var noteHz = PENTATONIC_HZ[noteIdx] * (params.octaveBoost ? 2 : 1);
      playTone(t + 0.005, 0.11, 'sine', noteHz, noteHz * 1.01, 0.11, 2, 'highpass', 900);
      return;
    }

    if (sfxName === 'sfx_pop_jumbo') {
      playTone(t, 0.078, 'sine', 280 * jit, 58 * jit, 0.38, 2);
      playTone(t, 0.082, 'sine', 140 * jit, 42 * jit, 0.30, 2);
      playFilteredNoise(t, 0.052, 'lowpass', 1800, 380, 1.1, 0.36, 1.5);
      return;
    }

    if (sfxName === 'sfx_pop_dud') {
      playFilteredNoise(t, 0.17, 'bandpass', 3200, 1400, 1.8, 0.12, 12);
      return;
    }

    if (sfxName === 'sfx_twist_squeeze') {
      playFilteredNoise(t, 0.14, 'bandpass', 900, 1500, 2.5, 0.14, 15);
      playFilteredNoise(t + 0.03, 0.15, 'bandpass', 2800, 2100, 3.0, 0.10, 15);
      playTone(t, 0.15, 'triangle', 165, 240, 0.09, 20, 'lowpass', 1200);
      return;
    }

    if (sfxName === 'sfx_tear_sheet') {
      for (var i = 0; i < 6; i++) {
        var stepT = t + i * 0.038;
        var g = i < 4 ? 0.24 : 0.14;
        playFilteredNoise(stepT, 0.044, 'highpass', 1600, 4200, 1.2, g, 2);
      }
      playFilteredNoise(t + 0.21, 0.045, 'bandpass', 4200, 2400, 2.0, 0.18, 2);
      return;
    }

    if (sfxName === 'sfx_roll_complete') {
      var chord = [523.25, 783.99, 1046.50];
      for (var c = 0; c < chord.length; c++) {
        playTone(t + c * 0.07, 0.35, 'sine', chord[c], chord[c], 0.16, 4, 'lowpass', 2800);
      }
      return;
    }
  }

  root.BubbleAudio = {
    activate: activate,
    resume: resume,
    scheduleRevive: scheduleRevive,
    setMute: setMute,
    isMuted: getMuted,
    toggleMute: toggleMute,
    connectRecordingAudio: connectRecordingAudio,
    disconnectRecordingAudio: disconnectRecordingAudio,
    play: play
  };
})(typeof window !== 'undefined' ? window : globalThis);
