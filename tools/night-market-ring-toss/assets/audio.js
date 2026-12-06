(function (root) {
  'use strict';

  var ctx = null;
  var masterGain = null;
  var recTapGain = null;
  var recDest = null;
  var muted = false;
  var silentAudioEl = null;
  var activated = false;
  var bgmTimer = null;
  var bgmStep = 0;
  var voiceBuffers = {};
  var voicesDecoded = false;
  var lastVoAt = 0;

  var SILENT_WAV_DATA_URI =
    'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

  // 夏夜夜市漫步轻快电钢/木琴和弦律动 (112 BPM 柔和惬意循环，温和不刺耳)
  var BGM_LEAD = [
    659.25, 0, 783.99, 0, 880.00, 0, 783.99, 659.25,
    587.33, 0, 659.25, 0, 523.25, 0, 0, 0,
    523.25, 0, 659.25, 0, 783.99, 0, 659.25, 587.33,
    523.25, 0, 440.00, 0, 392.00, 0, 0, 0,
    440.00, 0, 523.25, 0, 659.25, 0, 587.33, 523.25,
    440.00, 0, 523.25, 0, 587.33, 0, 0, 0,
    587.33, 0, 659.25, 0, 783.99, 0, 659.25, 587.33,
    523.25, 0, 587.33, 0, 523.25, 0, 0, 0
  ];
  var BGM_BASS = [
    130.81, 0, 0, 196.00, 130.81, 0, 196.00, 0,
    130.81, 0, 0, 196.00, 130.81, 0, 164.81, 0,
    110.00, 0, 0, 164.81, 110.00, 0, 164.81, 0,
    110.00, 0, 0, 164.81, 110.00, 0, 146.83, 0,
    174.61, 0, 0, 220.00, 174.61, 0, 220.00, 0,
    146.83, 0, 0, 220.00, 146.83, 0, 196.00, 0,
    196.00, 0, 0, 246.94, 196.00, 0, 246.94, 0,
    196.00, 0, 146.83, 0, 130.81, 0, 0, 0
  ];
  var BGM_CHORDS = [
    [261.63, 329.63, 392.00, 493.88],
    [220.00, 261.63, 329.63, 392.00],
    [174.61, 220.00, 261.63, 329.63],
    [196.00, 246.94, 293.66, 329.63]
  ];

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

  function decodeVoices(c) {
    if (voicesDecoded || !c || !root.RT_VOICES) return;
    voicesDecoded = true;
    var keys = Object.keys(root.RT_VOICES);
    for (var i = 0; i < keys.length; i++) {
      (function (key) {
        try {
          var b64 = root.RT_VOICES[key];
          var bin = atob(b64);
          var len = bin.length;
          var bytes = new Uint8Array(len);
          for (var j = 0; j < len; j++) bytes[j] = bin.charCodeAt(j);
          c.decodeAudioData(bytes.buffer.slice(0), function (buf) {
            voiceBuffers[key] = buf;
          }, function () {});
        } catch (e) {}
      })(keys[i]);
    }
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
      decodeVoices(ctx);
    }
    return ctx;
  }

  var lastPickedByGroup = {};
  function playVoice(groupName, force) {
    if (muted) return;
    var c = ensureContext();
    if (!c) return;
    var now = Date.now();
    if (!force && now - lastVoAt < 1300) return;
    var groups = root.RT_VOICE_GROUPS || {};
    var pool = groups[groupName];
    var key = groupName;
    if (pool && pool.length > 0) {
      if (pool.length === 1) {
        key = pool[0];
      } else {
        var prev = lastPickedByGroup[groupName];
        var cand = pool.filter(function (k) { return k !== prev && voiceBuffers[k]; });
        if (!cand.length) cand = pool;
        key = cand[Math.floor(Math.random() * cand.length)];
        lastPickedByGroup[groupName] = key;
      }
    }
    var buf = voiceBuffers[key];
    if (!buf) return;
    lastVoAt = now;
    try {
      var src = c.createBufferSource();
      src.buffer = buf;
      var g = c.createGain();
      g.gain.value = 1.08;
      src.connect(g);
      g.connect(masterGain);
      src.start(0);
    } catch (e) {}
  }

  function playWarmNote(freq, dur, vol, type, cutoff) {
    if (muted || !ctx || freq <= 0) return;
    var t0 = ctx.currentTime;
    var osc = ctx.createOscillator();
    var filt = ctx.createBiquadFilter();
    var g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(cutoff || 1500, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol || 0.04, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(filt);
    filt.connect(g);
    g.connect(masterGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function startBgmLoop() {
    if (bgmTimer || typeof setInterval === 'undefined') return;
    bgmTimer = setInterval(function () {
      if (muted || !ctx || ctx.state !== 'running') return;
      var idx = bgmStep % BGM_LEAD.length;
      var lead = BGM_LEAD[idx];
      var bass = BGM_BASS[idx];
      bgmStep++;

      // 温暖电钢/木琴旋律（经过低通滤波柔和化）
      if (lead > 0) {
        playWarmNote(lead, 0.24, 0.048, 'triangle', 1400);
        playWarmNote(lead, 0.28, 0.032, 'sine', 1800);
      }
      // 柔和温暖的贝斯律动
      if (bass > 0) {
        playWarmNote(bass, 0.28, 0.055, 'sine', 600);
      }
      // 每小节首拍轻轻铺垫电钢和弦
      if (idx % 16 === 0) {
        var chord = BGM_CHORDS[Math.floor(idx / 16) % BGM_CHORDS.length];
        for (var ci = 0; ci < chord.length; ci++) {
          playWarmNote(chord[ci], 0.85, 0.018, 'sine', 1100);
        }
      }
      // 极轻柔的夏夜沙锤/轻拍脉冲，避免闷响敲鼓
      if (idx % 4 === 0) {
        playTone(105, 58, 0.09, 'sine', 0.055, 0);
      } else if (idx % 4 === 2) {
        playNoise(0.035, 3600, 0.018, 0);
      }
    }, 178);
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
    decodeVoices(c);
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
    startBgmLoop();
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
      setTimeout(function () {
        if (!muted) kickHardware();
      }, delays[i]);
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
      try {
        recTapGain.gain.setValueAtTime(muted ? 0 : 0.92, ctx.currentTime);
      } catch (e) {
        recTapGain.gain.value = muted ? 0 : 0.92;
      }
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

  function playTone(freqStart, freqEnd, dur, type, vol, delay) {
    if (muted) return;
    var c = ensureContext();
    if (!c) return;
    if (c.state !== 'running') kickHardware();
    var t0 = c.currentTime + (delay || 0);
    var osc = c.createOscillator();
    var g = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freqStart, t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol || 0.35, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(masterGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function playNoise(dur, filterFreq, vol, delay) {
    if (muted) return;
    var c = ensureContext();
    if (!c) return;
    var t0 = c.currentTime + (delay || 0);
    var len = Math.max(1, Math.floor(c.sampleRate * dur));
    var buf = c.createBuffer(1, len, c.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
    }
    var src = c.createBufferSource();
    src.buffer = buf;
    var filt = c.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(filterFreq || 1200, t0);
    filt.Q.value = 1.4;
    var g = c.createGain();
    g.gain.setValueAtTime(vol || 0.32, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(masterGain);
    src.start(t0);
  }

  function playGong() {
    // 过年大铜锣“咣——”
    playTone(196, 182, 0.75, 'sawtooth', 0.24, 0);
    playTone(294, 280, 0.65, 'triangle', 0.26, 0);
    playTone(588, 560, 0.50, 'sine', 0.18, 0);
    playNoise(0.28, 2200, 0.25, 0);
  }

  function playFirecrackers() {
    for (var i = 0; i < 6; i++) {
      playNoise(0.04, 1800 + i * 260, 0.22, 0.05 + i * 0.065);
    }
  }

  function playThrow(isGold) {
    playNoise(0.13, isGold ? 2100 : 1400, 0.34, 0);
    playTone(isGold ? 460 : 300, isGold ? 960 : 620, 0.14, 'triangle', 0.30, 0);
  }

  function playRimBounce() {
    playTone(980, 520, 0.06, 'triangle', 0.42, 0);
    playNoise(0.05, 2600, 0.32, 0);
    playTone(820, 460, 0.05, 'triangle', 0.25, 0.07);
    playVoice('miss', false);
  }

  function playFloorHit() {
    playTone(230, 95, 0.08, 'sine', 0.28, 0);
    playNoise(0.06, 750, 0.20, 0);
  }

  function playCatch(combo, isEpic) {
    playTone(580, 740, 0.08, 'triangle', 0.34, 0);
    var base = 523.25 * Math.pow(1.06, Math.min(combo || 1, 8));
    playTone(base, base * 1.01, 0.18, 'triangle', 0.36, 0.04);
    playTone(base * 1.25, base * 1.26, 0.22, 'sine', 0.34, 0.10);
    playTone(base * 1.5, base * 1.51, 0.26, 'triangle', 0.32, 0.16);
    if (isEpic) {
      playGong();
      playFirecrackers();
      playVoice('epic', true);
    } else {
      playVoice('catch', false);
    }
  }

  function playRefill() {
    playTone(340, 680, 0.12, 'sine', 0.22, 0);
  }

  function playGooseDodge() {
    playTone(420, 300, 0.15, 'sawtooth', 0.26, 0);
    playTone(460, 320, 0.15, 'sawtooth', 0.24, 0.14);
    playVoice('miss', false);
  }

  function playRoundOver(passed) {
    if (passed) {
      playGong();
      playFirecrackers();
      playVoice('clear', true);
    } else {
      var notes = [440, 392, 349];
      for (var i = 0; i < notes.length; i++) {
        playTone(notes[i], notes[i], 0.24, 'triangle', 0.30, i * 0.11);
      }
      playVoice('miss', true);
    }
  }

  function playClick() {
    playTone(680, 440, 0.05, 'triangle', 0.24, 0);
  }

  root.RT_AUDIO = {
    activate: activate,
    resume: resume,
    setMute: setMute,
    isMuted: isMuted,
    toggleMute: toggleMute,
    connectRecordingAudio: connectRecordingAudio,
    disconnectRecordingAudio: disconnectRecordingAudio,
    playThrow: playThrow,
    playRimBounce: playRimBounce,
    playFloorHit: playFloorHit,
    playCatch: playCatch,
    playRefill: playRefill,
    playGooseDodge: playGooseDodge,
    playRoundOver: playRoundOver,
    playClick: playClick
  };
})(typeof window !== 'undefined' ? window : globalThis);
