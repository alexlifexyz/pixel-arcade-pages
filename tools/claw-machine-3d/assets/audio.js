(function (root) {
  'use strict';

  var ctx = null;
  var masterGain = null;
  var recTapGain = null;
  var recDest = null;
  var muted = false;
  var silentAudioEl = null;
  var activated = false;

  var bgmBuffer = null;
  var bgmSource = null;
  var bgmDecoding = false;
  var bgmGain = null;

  var SILENT_WAV_DATA_URI =
    'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  function ensureSilentAudio() {
    if (typeof document === 'undefined' || silentAudioEl) return;
    try {
      var a = document.createElement('audio');
      a.setAttribute('playsinline', '');
      a.setAttribute('webkit-playsinline', '');
      a.loop = true;
      a.volume = 0.01;
      a.src = SILENT_WAV_DATA_URI;
      a.style.display = 'none';
      document.body.appendChild(a);
      silentAudioEl = a;
    } catch (e) {}
  }

  function startBgmIfReady() {
    if (muted || !ctx || !bgmBuffer || bgmSource) return;
    try {
      var src = ctx.createBufferSource();
      src.buffer = bgmBuffer;
      src.loop = true;
      if (!bgmGain) {
        bgmGain = ctx.createGain();
        bgmGain.gain.value = 0.42;
        bgmGain.connect(masterGain);
      }
      src.connect(bgmGain);
      src.start(0);
      bgmSource = src;
    } catch (e) {}
  }

  function decodeBgm(c) {
    if (bgmDecoding || bgmBuffer || !c || !root.CM_BGM_MP3) return;
    bgmDecoding = true;
    try {
      var bin = atob(root.CM_BGM_MP3);
      var len = bin.length;
      var bytes = new Uint8Array(len);
      for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
      c.decodeAudioData(bytes.buffer.slice(0), function (buf) {
        bgmBuffer = buf;
        startBgmIfReady();
      }, function () {});
    } catch (e) {}
  }

  function ensureContext() {
    if (typeof window === 'undefined') return null;
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.92;
      masterGain.connect(ctx.destination);

      recTapGain = ctx.createGain();
      recTapGain.gain.value = muted ? 0 : 0.92;
      masterGain.connect(recTapGain);
      decodeBgm(ctx);
    }
    return ctx;
  }

  function setAudioSessionPlayback() {
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
    } catch (e) {}
  }

  function kickHardware() {
    if (muted) return;
    setAudioSessionPlayback();
    var c = ensureContext();
    if (!c) return;
    if (c.state !== 'running') {
      try { c.resume(); } catch (e) {}
    }
    decodeBgm(c);
    startBgmIfReady();
    try {
      var buf = c.createBuffer(1, 1, 22050);
      var src = c.createBufferSource();
      src.buffer = buf;
      src.connect(masterGain);
      src.start(0);
    } catch (e) {}

    ensureSilentAudio();
    if (silentAudioEl) {
      try {
        var p = silentAudioEl.play();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } catch (e) {}
    }

    try {
      if (root.xhs && root.xhs.miniTool && typeof root.xhs.miniTool.enableAudio === 'function') {
        root.xhs.miniTool.enableAudio();
      }
    } catch (e) {}
  }

  function activate() {
    activated = true;
    if (muted) return;
    kickHardware();
  }

  function resume() {
    if (muted) return;
    var delays = [0, 120, 450, 1100, 2200];
    for (var i = 0; i < delays.length; i++) {
      setTimeout(function () { if (!muted) kickHardware(); }, delays[i]);
    }
  }

  function setMute(m) {
    muted = !!m;
    if (masterGain && ctx) {
      try {
        masterGain.gain.cancelScheduledValues(ctx.currentTime);
        masterGain.gain.setValueAtTime(muted ? 0 : 0.92, ctx.currentTime);
      } catch (e) {
        masterGain.gain.value = muted ? 0 : 0.92;
      }
    }
    if (recTapGain && ctx) {
      try { recTapGain.gain.setValueAtTime(muted ? 0 : 0.92, ctx.currentTime); } catch (e) { recTapGain.gain.value = muted ? 0 : 0.92; }
    }
    if (muted && silentAudioEl) {
      try { silentAudioEl.pause(); } catch (e) {}
    } else if (!muted && activated) {
      kickHardware();
    }
    return muted;
  }

  function isMuted() { return muted; }
  function toggleMute() { return setMute(!muted); }

  function connectRecordingAudio() {
    var c = ensureContext();
    if (!c || typeof c.createMediaStreamDestination !== 'function') return null;
    if (!muted) kickHardware();
    if (!recDest) {
      recDest = c.createMediaStreamDestination();
      recTapGain.connect(recDest);
    }
    var tracks = recDest.stream.getAudioTracks();
    return tracks && tracks.length ? tracks[0] : null;
  }

  function disconnectRecordingAudio() {}

  function playTone(f0, f1, dur, type, vol, delay) {
    if (muted) return;
    var c = ensureContext();
    if (!c) return;
    if (c.state !== 'running') kickHardware();
    var t0 = c.currentTime + (delay || 0);
    var osc = c.createOscillator();
    var g = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(f0, t0);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol || 0.25, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function playNoise(dur, freq, vol, delay) {
    if (muted) return;
    var c = ensureContext();
    if (!c) return;
    var t0 = c.currentTime + (delay || 0);
    var len = Math.max(1, Math.floor(c.sampleRate * dur));
    var buf = c.createBuffer(1, len, c.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.4));
    var src = c.createBufferSource();
    src.buffer = buf;
    var filt = c.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(freq || 1400, t0);
    filt.Q.value = 1.6;
    var g = c.createGain();
    g.gain.setValueAtTime(vol || 0.22, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(masterGain);
    src.start(t0);
  }

  function playClick() {
    playTone(760, 480, 0.045, 'triangle', 0.22, 0);
  }

  function playClawDrop(isPower) {
    // 机械按下咔哒声 + 电机下放音
    playNoise(0.04, 2200, 0.22, 0);
    playTone(isPower ? 520 : 340, isPower ? 880 : 180, 0.28, 'triangle', 0.22, 0.02);
  }

  function playClawClose() {
    // 三爪金属收紧咔哒声
    playNoise(0.055, 3100, 0.26, 0);
    playTone(480, 260, 0.11, 'sine', 0.20, 0);
  }

  function playGrabbed(isPower) {
    playTone(isPower ? 660 : 520, isPower ? 990 : 680, 0.15, 'triangle', 0.24, 0);
  }

  function playSlip() {
    playTone(440, 220, 0.20, 'sine', 0.24, 0);
  }

  function playThud(strength) {
    playTone(150, 75, 0.08, 'sine', 0.14 * (strength || 0.7), 0);
  }

  function playWin(isHidden) {
    var notes = isHidden ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [523.25, 659.25, 783.99, 1046.5];
    for (var i = 0; i < notes.length; i++) {
      playTone(notes[i], notes[i] * 1.005, 0.28, 'triangle', 0.30, i * 0.09);
      playTone(notes[i] * 2, notes[i] * 2, 0.18, 'sine', 0.10, i * 0.09);
    }
  }

  function playPowerReady() {
    playTone(587.33, 880, 0.16, 'triangle', 0.26, 0);
    playTone(880, 1174.66, 0.24, 'sine', 0.24, 0.12);
  }

  root.CM_AUDIO = {
    activate: activate,
    resume: resume,
    setMute: setMute,
    isMuted: isMuted,
    toggleMute: toggleMute,
    connectRecordingAudio: connectRecordingAudio,
    disconnectRecordingAudio: disconnectRecordingAudio,
    playClick: playClick,
    playClawDrop: playClawDrop,
    playClawClose: playClawClose,
    playGrabbed: playGrabbed,
    playSlip: playSlip,
    playThud: playThud,
    playWin: playWin,
    playPowerReady: playPowerReady
  };
})(typeof window !== 'undefined' ? window : globalThis);
