(function (root) {
  'use strict';

  var ctx = null;
  var masterGain = null;
  var sfxGain = null;
  var ambientGain = null;
  var bgmGain = null;
  var ambientSrc = null;
  var ambientFilter = null;
  var recDest = null;
  var isMuted = false;
  var primed = false;
  var silentAudioEl = null;
  var noiseBuffer = null;

  // 海岛轻快木吉他 / 尤克里里循环和弦 (C - G - Am - F 五声拨弦)
  var BGM_NOTES = [
    261.63, 329.63, 392.00, 523.25, 392.00, 329.63, 392.00, 523.25,
    196.00, 293.66, 392.00, 493.88, 392.00, 293.66, 392.00, 493.88,
    220.00, 329.63, 440.00, 523.25, 440.00, 329.63, 440.00, 523.25,
    174.61, 261.63, 349.23, 440.00, 349.23, 261.63, 349.23, 440.00
  ];
  var bgmStep = 0;
  var nextBgmTime = 0;
  var bgmPlaying = false;

  function ensureContext() {
    if (ctx) return ctx;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      masterGain = ctx.createGain();
      sfxGain = ctx.createGain();
      ambientGain = ctx.createGain();
      bgmGain = ctx.createGain();

      masterGain.gain.value = isMuted ? 0 : 0.88;
      sfxGain.gain.value = 0.86;
      ambientGain.gain.value = 0.16;
      bgmGain.gain.value = 0.24;

      sfxGain.connect(masterGain);
      ambientGain.connect(masterGain);
      bgmGain.connect(masterGain);
      masterGain.connect(ctx.destination);
    } catch (e) {
      ctx = null;
    }
    return ctx;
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

  function startAmbientSurf() {
    if (!ctx || isMuted || ambientSrc) return;
    var buf = getNoiseBuffer();
    if (!buf) return;
    try {
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 360;
      lp.Q.value = 0.8;
      src.connect(lp);
      lp.connect(ambientGain);
      src.start(0);
      ambientSrc = src;
      ambientFilter = lp;
    } catch (e) {}
  }

  function playUkulelePluck(time, freq) {
    if (!ctx || isMuted || !bgmGain) return;
    var osc = ctx.createOscillator();
    var osc2 = ctx.createOscillator();
    var lp = ctx.createBiquadFilter();
    var g = ctx.createGain();
    osc.type = 'triangle';
    osc2.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 2, time);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2400, time);
    lp.frequency.exponentialRampToValueAtTime(680, time + 0.36);

    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(0.24, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.42);

    osc.connect(lp);
    osc2.connect(lp);
    lp.connect(g);
    g.connect(bgmGain);
    osc.start(time);
    osc2.start(time);
    osc.stop(time + 0.44);
    osc2.stop(time + 0.44);
  }

  function activate() {
    if (isMuted) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession && navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
    } catch (e) {}
    if (root.xhs && root.xhs.miniTool && typeof root.xhs.miniTool.enableAudio === 'function') {
      try { root.xhs.miniTool.enableAudio(); } catch (e) {}
    }

    var c = ensureContext();
    if (!c) return;
    if (c.state === 'suspended' && typeof c.resume === 'function') {
      try { c.resume().catch(function () {}); } catch (e) {}
    }
    if (!primed) {
      primed = true;
      try {
        var buf = c.createBuffer(1, 1, c.sampleRate || 44100);
        var src = c.createBufferSource();
        src.buffer = buf;
        src.connect(c.destination);
        src.start(0);
      } catch (e) {}
      setupSilentMedia();
    }
    if (silentAudioEl && silentAudioEl.paused) {
      try { silentAudioEl.play().catch(function () {}); } catch (e) {}
    }
    startAmbientSurf();
    if (!bgmPlaying) {
      bgmPlaying = true;
      nextBgmTime = c.currentTime + 0.06;
    }
    if (recDest && masterGain) {
      try { masterGain.connect(recDest); } catch (e) {}
    }
  }

  function resume() {
    if (isMuted) return;
    activate();
    if (ctx) {
      if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
        try { ctx.resume().catch(function () {}); } catch (e) {}
      }
      if (masterGain) {
        try { masterGain.gain.setValueAtTime(0.88, ctx.currentTime); } catch (e) {}
      }
      nextBgmTime = ctx.currentTime + 0.05;
    }
    if (silentAudioEl && silentAudioEl.paused) {
      try { silentAudioEl.play().catch(function () {}); } catch (e) {}
    }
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
        masterGain.gain.setValueAtTime(isMuted ? 0 : 0.88, ctx.currentTime);
      } catch (e) {}
    }
    if (isMuted && silentAudioEl) {
      try { silentAudioEl.pause(); } catch (e) {}
    } else if (!isMuted) {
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

  function connectRecordingAudio() {
    activate();
    var c = ensureContext();
    if (!c || typeof c.createMediaStreamDestination !== 'function') return null;
    if (!recDest || (recDest.stream && recDest.stream.getAudioTracks().every(function (t) { return t.readyState !== 'live'; }))) {
      recDest = c.createMediaStreamDestination();
      if (masterGain) {
        try { masterGain.connect(recDest); } catch (e) {}
      }
    }
    var tracks = recDest.stream.getAudioTracks();
    return tracks && tracks.length > 0 ? tracks[0] : null;
  }

  function disconnectRecordingAudio() {
    if (recDest && masterGain) {
      try { masterGain.disconnect(recDest); } catch (e) {}
    }
    recDest = null;
  }

  function playNoiseBurst(startTime, dur, filterType, freqStart, freqEnd, q, vol) {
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
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(vol, startTime + Math.min(0.01, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(sfxGain);
    src.start(startTime);
    src.stop(startTime + dur + 0.02);
  }

  function playTone(startTime, dur, type, f0, f1, vol) {
    if (!ctx || isMuted) return;
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(f0, startTime);
    if (f1 && f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), startTime + dur);
    }
    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(vol, startTime + Math.min(0.008, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  function play(sfxName, params) {
    if (isMuted) return;
    if (!ctx) activate();
    if (!ctx || isMuted) return;
    params = params || {};
    var t = ctx.currentTime;

    if (sfxName === 'sfx_pump_charge') {
      playNoiseBurst(t, 0.14, 'bandpass', 280, 760, 3.2, 0.18);
      playTone(t, 0.14, 'triangle', 160, 310, 0.12);
      return;
    }
    if (sfxName === 'sfx_pump_pop') {
      playTone(t, 0.12, 'sine', 190, 55, 0.65);
      playNoiseBurst(t, 0.10, 'lowpass', 1400, 320, 1.0, 0.45);
      return;
    }
    if (sfxName === 'sfx_salt_shake') {
      for (var i = 0; i < 3; i++) {
        playNoiseBurst(t + i * 0.055, 0.045, 'highpass', 3800, 5800, 1.2, 0.22);
      }
      return;
    }
    if (sfxName === 'sfx_razor_shoot') {
      playTone(t, 0.13, 'sine', 320, 880, 0.32);
      playNoiseBurst(t, 0.12, 'bandpass', 1800, 900, 1.8, 0.20);
      return;
    }
    if (sfxName === 'sfx_shovel_dig') {
      playNoiseBurst(t, 0.09, 'bandpass', 650, 420, 1.4, 0.34);
      playTone(t, 0.07, 'triangle', 140, 75, 0.28);
      return;
    }
    if (sfxName === 'sfx_rock_lift') {
      playNoiseBurst(t, 0.19, 'lowpass', 420, 220, 1.8, 0.38);
      playTone(t, 0.18, 'sawtooth', 95, 60, 0.18);
      return;
    }
    if (sfxName === 'sfx_net_swoosh') {
      playNoiseBurst(t, 0.16, 'bandpass', 1200, 480, 2.1, 0.32);
      return;
    }
    if (sfxName === 'sfx_flashlight_click') {
      playTone(t, 0.03, 'square', 1600, 900, 0.16);
      playTone(t + 0.04, 0.14, 'sine', 660, 990, 0.14);
      return;
    }
    if (sfxName === 'sfx_water_scrub') {
      playNoiseBurst(t, 0.09, 'bandpass', 1500, 2600, 1.6, 0.28);
      return;
    }
    if (sfxName === 'sfx_wash_clean') {
      playTone(t, 0.18, 'sine', 659.25, 880, 0.22);
      playTone(t + 0.07, 0.25, 'sine', 1046.5, 1318.5, 0.24);
      return;
    }
    if (sfxName === 'sfx_release_chime') {
      playTone(t, 0.22, 'sine', 523.25, 659.25, 0.20);
      playTone(t + 0.09, 0.28, 'sine', 783.99, 1046.5, 0.20);
      return;
    }
    if (sfxName === 'sfx_seagull') {
      playTone(t, 0.18, 'triangle', 1480, 1960, 0.09);
      playTone(t + 0.22, 0.24, 'triangle', 1760, 1280, 0.08);
      return;
    }
    if (sfxName === 'sfx_boat_horn') {
      playTone(t, 0.45, 'sawtooth', 148, 144, 0.07);
      return;
    }
    if (sfxName === 'sfx_catch_splash') {
      var semi = Math.min(8, Number(params.combo) || 0);
      var mult = Math.pow(2, semi / 12);
      playTone(t, 0.16, 'sine', 523.25 * mult, 523.25 * mult, 0.26);
      playTone(t + 0.045, 0.20, 'sine', 783.99 * mult, 783.99 * mult, 0.24);
      playNoiseBurst(t, 0.09, 'bandpass', 2400, 1800, 1.4, 0.16);
      return;
    }
    if (sfxName === 'sfx_rare_fanfare') {
      var notes = [523.25, 659.25, 783.99, 1046.5];
      for (var k = 0; k < notes.length; k++) {
        playTone(t + k * 0.065, 0.36, 'triangle', notes[k], notes[k], 0.26);
        playTone(t + k * 0.065, 0.32, 'sine', notes[k] * 2, notes[k] * 2, 0.08);
      }
      return;
    }
    if (sfxName === 'sfx_pinch_gag') {
      playTone(t, 0.24, 'square', 460, 160, 0.14);
      playTone(t + 0.22, 0.08, 'sine', 110, 90, 0.22);
      return;
    }
    if (sfxName === 'sfx_scale_tick') {
      if (params.finish) {
        playTone(t, 0.18, 'sine', 880, 880, 0.24);
        playTone(t + 0.06, 0.26, 'sine', 1318.5, 1318.5, 0.26);
      } else {
        playTone(t, 0.028, 'sine', 1100, 1050, 0.14);
      }
    }
  }

  function updateAmbient(isFrenzy) {
    if (!ctx || isMuted) return;
    if (ambientFilter) {
      var targetFreq = isFrenzy ? 580 : 360;
      try {
        ambientFilter.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.2);
      } catch (e) {}
    }
    if (bgmPlaying && ctx.state === 'running') {
      var stepDur = isFrenzy ? 0.26 : 0.34;
      while (nextBgmTime < ctx.currentTime + 0.14) {
        if (nextBgmTime < ctx.currentTime - 0.1) {
          nextBgmTime = ctx.currentTime + 0.04;
        }
        playUkulelePluck(nextBgmTime, BGM_NOTES[bgmStep % BGM_NOTES.length]);
        bgmStep += 1;
        nextBgmTime += stepDur;
      }
    }
  }

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) scheduleRevive();
    });
  }
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('pageshow', scheduleRevive);
    window.addEventListener('focus', scheduleRevive);
  }

  root.BeihaiAudio = {
    activate: activate,
    resume: resume,
    scheduleRevive: scheduleRevive,
    setMute: setMute,
    isMuted: getMuted,
    toggleMute: toggleMute,
    connectRecordingAudio: connectRecordingAudio,
    disconnectRecordingAudio: disconnectRecordingAudio,
    play: play,
    updateAmbient: updateAmbient
  };
})(typeof window !== 'undefined' ? window : globalThis);
