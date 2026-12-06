(function (root) {
  'use strict';

  var ctx = null;
  var masterGain = null;
  var sfxGain = null;
  var purrMasterGain = null;
  var recTapGain = null;
  var recDest = null;

  var isMuted = false;
  var primed = false;
  var silentAudioEl = null;
  var whiteNoiseBuf = null;
  var pinkNoiseBuf = null;

  var decodedBuffers = {};
  var decodingStarted = false;

  var purrActive = false;
  var purrSource = null;
  var purrLoopGain = null;
  var purrFadeTimer = null;
  var currentPurrClip = 'purr_warm';
  var currentPurrRate = 1.0;

  // 五大品种专属真猫实录呼噜音色（彻底移除所有合成猫叫，仅保留自然真猫呼噜与轻柔物理触感音）
  var CAT_AUDIO_PROFILE = {
    orange_tabby: { purrClip: 'purr_warm', purrRate: 0.96 },
    ragdoll:      { purrClip: 'purr_soft', purrRate: 1.04 },
    calico:       { purrClip: 'purr_soft', purrRate: 0.98 },
    british_blue: { purrClip: 'purr_deep', purrRate: 0.94 },
    black_bombay: { purrClip: 'purr_warm', purrRate: 1.02 }
  };

  function base64ToArrayBuffer(b64) {
    var bin = atob(b64);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes.buffer;
  }

  function decodeAllClips() {
    if (!ctx || decodingStarted) return;
    var clips = root.CAT_AUDIO_CLIPS;
    if (!clips) return;
    decodingStarted = true;
    var keys = Object.keys(clips);
    for (var i = 0; i < keys.length; i++) {
      (function (k) {
        try {
          var buf = base64ToArrayBuffer(clips[k]);
          ctx.decodeAudioData(buf, function (audioBuf) {
            decodedBuffers[k] = audioBuf;
            if (purrActive && !purrSource && !isMuted && k === currentPurrClip) {
              startRealPurrLoop();
            }
          }, function () {});
        } catch (e) {}
      })(keys[i]);
    }
  }

  function ensureContext() {
    if (ctx) return ctx;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      masterGain = ctx.createGain();
      sfxGain = ctx.createGain();
      purrMasterGain = ctx.createGain();
      recTapGain = ctx.createGain();

      masterGain.gain.value = isMuted ? 0 : 0.95;
      recTapGain.gain.value = isMuted ? 0 : 0.95;
      sfxGain.gain.value = 0.85;
      purrMasterGain.gain.value = 0.0;

      sfxGain.connect(masterGain);
      purrMasterGain.connect(masterGain);
      masterGain.connect(ctx.destination);

      sfxGain.connect(recTapGain);
      purrMasterGain.connect(recTapGain);
      decodeAllClips();
    } catch (e) {
      ctx = null;
    }
    return ctx;
  }

  function getWhiteNoiseBuffer() {
    if (!ctx) return null;
    if (whiteNoiseBuf && whiteNoiseBuf.sampleRate === ctx.sampleRate) return whiteNoiseBuf;
    var sr = ctx.sampleRate || 44100;
    var len = sr * 2;
    var buf = ctx.createBuffer(1, len, sr);
    var ch = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    whiteNoiseBuf = buf;
    return buf;
  }

  function getPinkNoiseBuffer() {
    if (!ctx) return null;
    if (pinkNoiseBuf && pinkNoiseBuf.sampleRate === ctx.sampleRate) return pinkNoiseBuf;
    var sr = ctx.sampleRate || 44100;
    var len = sr * 2;
    var buf = ctx.createBuffer(1, len, sr);
    var ch = buf.getChannelData(0);
    var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (var i = 0; i < len; i++) {
      var w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      ch[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    pinkNoiseBuf = buf;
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
    if (c.state !== 'running' && typeof c.resume === 'function') {
      try { c.resume().catch(function () {}); } catch (e) {}
    }
    decodeAllClips();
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
    if (recDest && recTapGain) {
      try { recTapGain.connect(recDest); } catch (e) {}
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
        try { masterGain.gain.setValueAtTime(0.95, ctx.currentTime); } catch (e) {}
      }
      if (recTapGain) {
        try { recTapGain.gain.setValueAtTime(0.95, ctx.currentTime); } catch (e) {}
      }
    }
    if (silentAudioEl && silentAudioEl.paused) {
      try { silentAudioEl.play().catch(function () {}); } catch (e) {}
    }
  }

  function scheduleRevive() {
    if (isMuted || !primed) return;
    resume();
    setTimeout(resume, 120);
    setTimeout(resume, 450);
    setTimeout(resume, 1100);
  }

  function stopPurrImmediate() {
    if (purrSource) {
      try { purrSource.stop(); } catch (e) {}
      try { purrSource.disconnect(); } catch (e) {}
      purrSource = null;
    }
    if (purrLoopGain) {
      try { purrLoopGain.disconnect(); } catch (e) {}
      purrLoopGain = null;
    }
  }

  function startRealPurrLoop() {
    if (!ctx || isMuted || !purrActive) return;
    var buf = decodedBuffers[currentPurrClip] || decodedBuffers.purr_warm || decodedBuffers.purr_deep;
    if (!buf) return;
    stopPurrImmediate();
    try {
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.playbackRate.value = currentPurrRate;

      var g = ctx.createGain();
      g.gain.value = 0.94;

      src.connect(g);
      g.connect(purrMasterGain);
      src.start(0);
      purrSource = src;
      purrLoopGain = g;
    } catch (e) {
      purrSource = null;
    }
  }

  function setPurrActive(active, baseHz, intensity, catId) {
    purrActive = !!active;
    if (purrFadeTimer) {
      clearTimeout(purrFadeTimer);
      purrFadeTimer = null;
    }

    var prof = CAT_AUDIO_PROFILE[catId] || CAT_AUDIO_PROFILE.orange_tabby;
    var prevClip = currentPurrClip;
    if (catId && prof) {
      currentPurrClip = prof.purrClip;
      currentPurrRate = prof.purrRate;
    } else if (baseHz) {
      currentPurrClip = baseHz <= 23 ? 'purr_deep' : (baseHz >= 28 ? 'purr_soft' : 'purr_warm');
      currentPurrRate = Math.max(0.88, Math.min(1.10, baseHz / 25));
    }

    if (!purrActive || isMuted) {
      if (ctx && purrMasterGain) {
        try {
          var tOff = ctx.currentTime;
          purrMasterGain.gain.cancelScheduledValues(tOff);
          purrMasterGain.gain.setValueAtTime(purrMasterGain.gain.value, tOff);
          purrMasterGain.gain.linearRampToValueAtTime(0, tOff + 0.45);
        } catch (e) {}
      }
      purrFadeTimer = setTimeout(stopPurrImmediate, 480);
      return;
    }

    var c = ensureContext();
    if (!c) return;
    if (c.state !== 'running' && typeof c.resume === 'function') {
      try { c.resume().catch(function () {}); } catch (e) {}
    }

    var inten = Math.max(0.50, Math.min(1.0, Number(intensity) || 0.88));
    if (!purrSource || prevClip !== currentPurrClip) {
      startRealPurrLoop();
    } else {
      try { purrSource.playbackRate.setTargetAtTime(currentPurrRate, c.currentTime, 0.12); } catch (e) {}
    }

    if (purrMasterGain) {
      try {
        var t = c.currentTime;
        purrMasterGain.gain.cancelScheduledValues(t);
        purrMasterGain.gain.setValueAtTime(purrMasterGain.gain.value, t);
        purrMasterGain.gain.linearRampToValueAtTime(0.95 * inten, t + 0.32);
      } catch (e) {}
    }
  }

  function setMute(m) {
    isMuted = !!m;
    if (ctx) {
      var t = ctx.currentTime;
      if (masterGain) {
        try { masterGain.gain.setValueAtTime(isMuted ? 0 : 0.95, t); } catch (e) {}
      }
      if (recTapGain) {
        try { recTapGain.gain.setValueAtTime(isMuted ? 0 : 0.95, t); } catch (e) {}
      }
      if (purrMasterGain && isMuted) {
        try { purrMasterGain.gain.setValueAtTime(0, t); } catch (e) {}
      }
    }
    if (isMuted) {
      stopPurrImmediate();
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

  function connectRecordingAudio() {
    activate();
    var c = ensureContext();
    if (!c || typeof c.createMediaStreamDestination !== 'function') return null;
    if (!recDest || (recDest.stream && recDest.stream.getAudioTracks().every(function (t) { return t.readyState !== 'live'; }))) {
      recDest = c.createMediaStreamDestination();
      if (recTapGain) {
        try { recTapGain.connect(recDest); } catch (e) {}
      }
    }
    var tracks = recDest.stream.getAudioTracks();
    return tracks && tracks.length > 0 ? tracks[0] : null;
  }

  function disconnectRecordingAudio() {
    if (recDest && recTapGain) {
      try { recTapGain.disconnect(recDest); } catch (e) {}
    }
    recDest = null;
  }

  function playNoiseBurst(startTime, dur, filterType, freqStart, freqEnd, q, vol, peakFilterFreq, usePink) {
    if (!ctx || isMuted) return;
    var buf = usePink ? getPinkNoiseBuffer() : getWhiteNoiseBuffer();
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

    var tailNode = flt;
    if (peakFilterFreq) {
      var pk = ctx.createBiquadFilter();
      pk.type = 'peaking';
      pk.frequency.setValueAtTime(peakFilterFreq, startTime);
      pk.gain.value = 6;
      flt.connect(pk);
      tailNode = pk;
    }

    var g = ctx.createGain();
    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(vol, startTime + Math.min(0.018, dur * 0.28));
    g.gain.exponentialRampToValueAtTime(0.001, startTime + dur);

    src.connect(flt);
    tailNode.connect(g);
    g.connect(sfxGain);
    src.start(startTime);
    src.stop(startTime + dur + 0.03);
  }

  function playTone(startTime, dur, type, f0, f1, vol, filterCfg) {
    if (!ctx || isMuted) return;
    var osc = ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(f0, startTime);
    if (f1 && f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), startTime + dur);
    }

    var nodeOut = osc;
    if (filterCfg) {
      var flt = ctx.createBiquadFilter();
      flt.type = filterCfg.type || 'lowpass';
      flt.frequency.setValueAtTime(filterCfg.freq || 1000, startTime);
      if (filterCfg.q) flt.Q.value = filterCfg.q;
      osc.connect(flt);
      nodeOut = flt;
    }

    var g = ctx.createGain();
    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(vol, startTime + Math.min(0.012, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.001, startTime + dur);

    nodeOut.connect(g);
    g.connect(sfxGain);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.03);
  }

  function play(sfxName, params) {
    if (isMuted) return;
    if (!ctx) activate();
    if (!ctx || isMuted) return;
    if (ctx.state !== 'running' && typeof ctx.resume === 'function') {
      try { ctx.resume().catch(function () {}); } catch (e) {}
    }
    params = params || {};
    var t = ctx.currentTime;

    // 彻底关闭所有合成猫叫，避免任何怪异电子感
    if (sfxName === 'sfx_meow_sweet') {
      return;
    }

    if (sfxName === 'sfx_cheek_squish') {
      playNoiseBurst(t, 0.09, 'lowpass', 620, 320, 0.8, 0.055, 0, true);
      return;
    }

    if (sfxName === 'sfx_ear_rub') {
      playNoiseBurst(t, 0.095, 'bandpass', 1420, 1150, 1.4, 0.055, 0, true);
      return;
    }

    if (sfxName === 'sfx_chin_scratch') {
      playNoiseBurst(t, 0.048, 'bandpass', 1850, 1650, 1.5, 0.05, 0, true);
      playNoiseBurst(t + 0.068, 0.048, 'bandpass', 1950, 1750, 1.5, 0.05, 0, true);
      return;
    }

    // 背面拍屁股（毛绒蓬松轻拍声）
    if (sfxName === 'sfx_butt_pat') {
      playTone(t, 0.075, 'sine', 120, 68, 0.22, { type: 'lowpass', freq: 340 });
      playNoiseBurst(t, 0.06, 'lowpass', 780, 320, 0.9, 0.09, 0, true);
      return;
    }

    // 散步软垫轻脚步声
    if (sfxName === 'sfx_pawstep') {
      playNoiseBurst(t, 0.045, 'lowpass', 480, 220, 0.7, 0.032, 0, true);
      return;
    }

    if (sfxName === 'sfx_meow_sneeze') {
      playNoiseBurst(t, 0.04, 'bandpass', 2600, 3800, 1.3, 0.08, 0, false);
      playNoiseBurst(t + 0.055, 0.085, 'bandpass', 2200, 1100, 1.2, 0.12, 0, true);
      return;
    }

    if (sfxName === 'sfx_meow_grumpy') {
      // 温和低沉耳抖/警示轻闷音（无怪异合成叫声）
      playTone(t, 0.08, 'sine', 115, 76, 0.14, { type: 'lowpass', freq: 260 });
      playNoiseBurst(t, 0.09, 'bandpass', 1100, 650, 1.2, 0.07, 0, true);
      return;
    }

    if (sfxName === 'sfx_swat_slap') {
      // 柔软肉垫拍屏闷响 + 轻风声（无合成叫声）
      playTone(t, 0.07, 'sine', 165, 58, 0.28);
      playNoiseBurst(t, 0.07, 'lowpass', 1100, 360, 1.0, 0.20, 0, true);
      return;
    }

    if (sfxName === 'sfx_treat_crunch') {
      for (var i = 0; i < 3; i++) {
        playNoiseBurst(t + i * 0.10, 0.058, 'highpass', 1650, 2100, 1.0, 0.18, 3800, false);
      }
      return;
    }

    if (sfxName === 'sfx_yawn') {
      playNoiseBurst(t, 0.34, 'bandpass', 850, 480, 1.5, 0.04, 0, true);
      return;
    }

    if (sfxName === 'sfx_cat_switch') {
      playTone(t, 0.18, 'sine', 1318.5, 1318.5, 0.10, { type: 'highpass', freq: 1000 });
      playTone(t + 0.024, 0.20, 'sine', 1975.5, 1975.5, 0.07, { type: 'highpass', freq: 1000 });
      return;
    }

    if (sfxName === 'sfx_wish_done') {
      var notes = [587.33, 783.99, 987.77];
      for (var w = 0; w < notes.length; w++) {
        playTone(t + w * 0.058, 0.24, 'sine', notes[w], notes[w], 0.13);
      }
      return;
    }

    if (sfxName === 'sfx_card_stamp') {
      playTone(t, 0.075, 'triangle', 135, 62, 0.24, { type: 'lowpass', freq: 900 });
      var chord = [523.25, 659.25, 783.99];
      for (var k = 0; k < chord.length; k++) {
        playTone(t + 0.045, 0.34, 'sine', chord[k], chord[k], 0.11);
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

  root.CloudCatAudio = {
    activate: activate,
    resume: resume,
    scheduleRevive: scheduleRevive,
    setMute: setMute,
    isMuted: getMuted,
    toggleMute: toggleMute,
    connectRecordingAudio: connectRecordingAudio,
    disconnectRecordingAudio: disconnectRecordingAudio,
    setPurrActive: setPurrActive,
    play: play
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
