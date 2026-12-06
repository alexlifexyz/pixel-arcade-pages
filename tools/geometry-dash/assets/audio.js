(function (root) {
  'use strict';

  var App = (root.GeoDashApp = root.GeoDashApp || {});

  var ctx = null;
  var masterGain = null;
  var bgmGain = null;
  var sfxGain = null;
  var recDest = null;
  var isMuted = false;
  var bgmRunning = false;
  var currentBpm = 128;
  var currentLevelIdx = 0;
  var stepIndex = 0;
  var nextNoteTime = 0;
  var beatPulse = 0;
  var silentAudioEl = null;
  var primed = false;

  // 各关卡五声/电音分解和弦音阶 (MIDI)
  var LEVEL_PATTERNS = [
    [60, 64, 67, 72, 67, 64, 62, 65, 69, 74, 69, 65, 57, 60, 64, 69],
    [57, 60, 64, 69, 64, 60, 55, 59, 62, 67, 62, 59, 53, 57, 60, 65],
    [52, 55, 59, 64, 67, 64, 59, 55, 50, 54, 57, 62, 66, 62, 57, 54],
    [55, 59, 62, 67, 71, 67, 62, 59, 53, 57, 60, 65, 69, 65, 60, 57]
  ];

  function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  function ensureContext() {
    if (ctx) return ctx;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      masterGain = ctx.createGain();
      bgmGain = ctx.createGain();
      sfxGain = ctx.createGain();

      masterGain.gain.value = isMuted ? 0 : 0.85;
      bgmGain.gain.value = 0.42;
      sfxGain.gain.value = 0.72;

      bgmGain.connect(masterGain);
      sfxGain.connect(masterGain);
      masterGain.connect(ctx.destination);
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  function setupSilentMedia() {
    if (silentAudioEl || typeof document === 'undefined') return;
    try {
      var audio = document.createElement('audio');
      audio.setAttribute('playsinline', '');
      audio.setAttribute('webkit-playsinline', '');
      audio.loop = true;
      audio.volume = 0.001;
      // 极短静音 WAV Data URI
      audio.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
      silentAudioEl = audio;
    } catch (e) {}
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
    if (c.state === 'suspended') {
      try { c.resume(); } catch (e) {}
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
      if (silentAudioEl) {
        try { silentAudioEl.play().catch(function () {}); } catch (e) {}
      }
    }
    if (recDest && masterGain) {
      try { masterGain.connect(recDest); } catch (e) {}
    }
  }

  function playKick(time) {
    if (!ctx || isMuted) return;
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.11);
    g.gain.setValueAtTime(0.95, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
    osc.connect(g);
    g.connect(bgmGain);
    osc.start(time);
    osc.stop(time + 0.15);
    beatPulse = 1.0;
  }

  function playHiHat(time, open) {
    if (!ctx || isMuted) return;
    var len = open ? 0.09 : 0.035;
    var bufSize = Math.floor((ctx.sampleRate || 44100) * len);
    var buf = ctx.createBuffer(1, bufSize, ctx.sampleRate || 44100);
    var data = buf.getChannelData(0);
    for (var i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.35));
    }
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6800;
    var g = ctx.createGain();
    g.gain.setValueAtTime(open ? 0.28 : 0.18, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + len);
    src.connect(hp);
    hp.connect(g);
    g.connect(bgmGain);
    src.start(time);
  }

  function playSynthNote(time, freq, dur, type, vol) {
    if (!ctx || isMuted) return;
    var osc = ctx.createOscillator();
    var flt = ctx.createBiquadFilter();
    var g = ctx.createGain();
    osc.type = type || 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(2200, time);
    flt.frequency.exponentialRampToValueAtTime(520, time + dur);
    g.gain.setValueAtTime(vol || 0.22, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(flt);
    flt.connect(g);
    g.connect(bgmGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  function scheduleBgm() {
    if (!bgmRunning || !ctx || isMuted) return;
    var secPer16th = 60 / currentBpm / 4;
    if (nextNoteTime < ctx.currentTime || nextNoteTime > ctx.currentTime + 0.5) {
      nextNoteTime = ctx.currentTime + 0.02;
    }
    var pat = LEVEL_PATTERNS[currentLevelIdx % LEVEL_PATTERNS.length];
    while (nextNoteTime < ctx.currentTime + 0.14) {
      var s = stepIndex % 16;
      if (s % 4 === 0) {
        playKick(nextNoteTime);
      }
      if (s % 4 === 2) {
        playHiHat(nextNoteTime, false);
      } else if (s % 2 === 1) {
        playHiHat(nextNoteTime, s === 7 || s === 15);
      }
      var note = pat[s];
      playSynthNote(nextNoteTime, midiToFreq(note), secPer16th * 0.88, 'sawtooth', 0.18);
      if (s % 4 === 0) {
        playSynthNote(nextNoteTime, midiToFreq(note - 24), secPer16th * 1.8, 'triangle', 0.34);
      }
      nextNoteTime += secPer16th;
      stepIndex++;
    }
  }

  function startBgm(bpm, levelIdx) {
    currentBpm = bpm || 128;
    currentLevelIdx = levelIdx || 0;
    bgmRunning = true;
    stepIndex = 0;
    if (ctx) {
      nextNoteTime = ctx.currentTime + 0.02;
    }
  }

  function stopBgm() {
    bgmRunning = false;
  }

  function update(dt) {
    beatPulse = Math.max(0, beatPulse - dt * 5.2);
    if (bgmRunning && ctx && ctx.state === 'running' && !isMuted) {
      scheduleBgm();
    }
  }

  function playJump() {
    if (!ctx || isMuted) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(290, t);
    osc.frequency.exponentialRampToValueAtTime(620, t + 0.075);
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  function playOrb() {
    if (!ctx || isMuted) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(480, t);
    osc.frequency.exponentialRampToValueAtTime(1080, t + 0.11);
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start(t);
    osc.stop(t + 0.13);
  }

  function playPortal() {
    if (!ctx || isMuted) return;
    var t = ctx.currentTime;
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, t);
    osc.frequency.exponentialRampToValueAtTime(920, t + 0.16);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    osc.connect(g);
    g.connect(sfxGain);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  function playCrash() {
    if (!ctx || isMuted) return;
    var t = ctx.currentTime;
    var len = 0.22;
    var bufSize = Math.floor((ctx.sampleRate || 44100) * len);
    var buf = ctx.createBuffer(1, bufSize, ctx.sampleRate || 44100);
    var data = buf.getChannelData(0);
    for (var i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.28));
    }
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1100;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    src.connect(lp);
    lp.connect(g);
    g.connect(sfxGain);
    src.start(t);
  }

  function playWin() {
    if (!ctx || isMuted) return;
    var t = ctx.currentTime;
    var notes = [523.25, 659.25, 783.99, 1046.5];
    for (var i = 0; i < notes.length; i++) {
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], t + i * 0.08);
      g.gain.setValueAtTime(0.25, t + i * 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.08 + 0.35);
      osc.connect(g);
      g.connect(sfxGain);
      osc.start(t + i * 0.08);
      osc.stop(t + i * 0.08 + 0.36);
    }
  }

  function setMuted(mute) {
    isMuted = !!mute;
    if (masterGain && ctx) {
      masterGain.gain.setValueAtTime(isMuted ? 0 : 0.85, ctx.currentTime);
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

  function getBeatPulse() {
    return beatPulse;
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

  function revive() {
    if (isMuted) return;
    activate();
    if (ctx) {
      if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
        try { ctx.resume().catch(function () {}); } catch (e) {}
      }
      if (masterGain) {
        try { masterGain.gain.setValueAtTime(0.85, ctx.currentTime); } catch (e) {}
      }
      if (bgmRunning) {
        nextNoteTime = ctx.currentTime + 0.02;
      }
    }
    if (silentAudioEl && silentAudioEl.paused) {
      try { silentAudioEl.play().catch(function () {}); } catch (e) {}
    }
  }

  function scheduleRevive() {
    if (isMuted) return;
    revive();
    setTimeout(revive, 120);
    setTimeout(revive, 450);
    setTimeout(revive, 1100);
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

  App.Audio = {
    activate: activate,
    revive: revive,
    scheduleRevive: scheduleRevive,
    startBgm: startBgm,
    stopBgm: stopBgm,
    update: update,
    playJump: playJump,
    playOrb: playOrb,
    playPortal: playPortal,
    playCrash: playCrash,
    playWin: playWin,
    setMuted: setMuted,
    isMuted: getMuted,
    getBeatPulse: getBeatPulse,
    connectRecordingAudio: connectRecordingAudio
  };
})(typeof window !== 'undefined' ? window : globalThis);
