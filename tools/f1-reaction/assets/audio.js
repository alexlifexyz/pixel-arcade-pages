(function (root) {
  'use strict';

  var ctx = null;
  var masterGain = null;
  var recDest = null;
  var recKeepAliveOsc = null;
  var recKeepAliveGain = null;
  var muted = false;
  var unlocked = false;
  var silentAudioEl = null;

  // V6 涡轮混合动力怠速蓄力合成器节点
  var idleState = {
    active: false,
    osc1: null,
    osc2: null,
    lfo: null,
    lfoGain: null,
    filter: null,
    gain: null
  };

  // 极短静音 WAV（8kHz 8-bit mono），用于穿透 iOS 物理静音键
  var SILENT_WAV_URI =
    'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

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

  function ensureCtx() {
    if (muted) return null;
    if (!ctx) {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        masterGain = ctx.createGain();
        masterGain.gain.value = 0.90;
        masterGain.connect(ctx.destination);
      } catch (e) {
        return null;
      }
    }
    if (ctx && ctx.state === 'suspended') {
      try { ctx.resume(); } catch (e) {}
    }
    return ctx;
  }

  function unlock() {
    if (muted) return;
    try {
      if (root.xhs && root.xhs.miniTool && typeof root.xhs.miniTool.enableAudio === 'function') {
        root.xhs.miniTool.enableAudio();
      }
    } catch (e) {}

    var el = ensureSilentMedia();
    if (el && el.paused) {
      try {
        var p = el.play();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } catch (e) {}
    }

    var c = ensureCtx();
    if (!c) return;
    if (c.state === 'suspended') {
      try { c.resume(); } catch (e) {}
    }
    if (!unlocked) {
      unlocked = true;
      try {
        var buf = c.createBuffer(1, 1, c.sampleRate);
        var src = c.createBufferSource();
        src.buffer = buf;
        src.connect(masterGain || c.destination);
        src.start(0);
      } catch (e) {}
    }
  }

  // 全局手势唤醒监听（静音时严格拦截）
  if (typeof root.addEventListener === 'function') {
    var wakeEvents = ['touchstart', 'touchend', 'pointerdown', 'click'];
    for (var i = 0; i < wakeEvents.length; i++) {
      root.addEventListener(wakeEvents[i], function () {
        if (!muted) unlock();
      }, { passive: true, capture: true });
    }
  }

  // 启动 V6 涡轮引擎低沉抖动怠速声（按住弹射蓄力或点灯等待时调用）
  function startIdleEngine() {
    if (muted) return;
    var c = ensureCtx();
    if (!c) return;
    unlock();
    if (idleState.active) return;

    try {
      var now = c.currentTime;
      var osc1 = c.createOscillator();
      var osc2 = c.createOscillator();
      var lfo = c.createOscillator();
      var lfoGain = c.createGain();
      var filter = c.createBiquadFilter();
      var gain = c.createGain();

      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(64, now);

      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(128.5, now);

      // 涡轮气缸脉动调制
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(14, now);
      lfoGain.gain.setValueAtTime(5.5, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(280, now);
      filter.Q.value = 3.2;

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.14);

      lfo.connect(lfoGain);
      lfoGain.connect(osc1.frequency);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain || c.destination);

      osc1.start(now);
      osc2.start(now);
      lfo.start(now);

      idleState.active = true;
      idleState.osc1 = osc1;
      idleState.osc2 = osc2;
      idleState.lfo = lfo;
      idleState.lfoGain = lfoGain;
      idleState.filter = filter;
      idleState.gain = gain;
    } catch (e) {
      stopIdleEngine();
    }
  }

  // 根据 0..1 转速系数实时推高引擎音高与滤波亮度
  function setIdleRpm(norm01) {
    if (!idleState.active || !ctx || muted) return;
    var v = Math.max(0, Math.min(1, Number(norm01) || 0));
    var now = ctx.currentTime;
    var baseHz = 62 + v * 118;
    try {
      if (idleState.osc1) idleState.osc1.frequency.setTargetAtTime(baseHz, now, 0.05);
      if (idleState.osc2) idleState.osc2.frequency.setTargetAtTime(baseHz * 2.01, now, 0.05);
      if (idleState.lfo) idleState.lfo.frequency.setTargetAtTime(13 + v * 18, now, 0.06);
      if (idleState.filter) idleState.filter.frequency.setTargetAtTime(260 + v * 860, now, 0.06);
      if (idleState.gain) idleState.gain.gain.setTargetAtTime(0.11 + v * 0.09, now, 0.05);
    } catch (e) {}
  }

  function stopIdleEngine() {
    if (!idleState.active) return;
    idleState.active = false;
    var nodes = [idleState.osc1, idleState.osc2, idleState.lfo];
    var now = ctx ? ctx.currentTime : 0;
    try {
      if (idleState.gain && ctx) {
        idleState.gain.gain.cancelScheduledValues(now);
        idleState.gain.gain.setTargetAtTime(0.0001, now, 0.025);
      }
    } catch (e) {}
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (!n) continue;
      try {
        n.stop(now + 0.06);
      } catch (e) {
        try { n.stop(); } catch (e2) {}
      }
    }
    idleState.osc1 = null;
    idleState.osc2 = null;
    idleState.lfo = null;
    idleState.lfoGain = null;
    idleState.filter = null;
    idleState.gain = null;
  }

  // F1 红灯点亮低频经典蜂鸣音（带清脆泛音）
  function playBeep(step) {
    if (muted) return;
    var c = ensureCtx();
    if (!c) return;
    unlock();
    var now = c.currentTime;
    var dur = 0.19;
    var baseFreq = 420 + (step ? (step - 1) * 10 : 0);

    var osc = c.createOscillator();
    var sub = c.createOscillator();
    var filter = c.createBiquadFilter();
    var gain = c.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(baseFreq, now);

    sub.type = 'sine';
    sub.frequency.setValueAtTime(baseFreq * 0.5, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1450, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.30, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain || c.destination);

    osc.start(now);
    sub.start(now);
    osc.stop(now + dur + 0.02);
    sub.stop(now + dur + 0.02);
  }

  // 5 灯全灭或起步弹射：V6 全油门拉高转速轰鸣 + 换挡升调 + 气浪噪声
  function playRev() {
    if (muted) return;
    var c = ensureCtx();
    if (!c) return;
    unlock();
    stopIdleEngine();

    var now = c.currentTime;
    var dur = 0.72;

    var osc1 = c.createOscillator();
    var osc2 = c.createOscillator();
    var filter = c.createBiquadFilter();
    var gain = c.createGain();

    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(105, now);
    osc1.frequency.exponentialRampToValueAtTime(340, now + 0.24);
    // 换入 2 档微回落后再次拉升
    osc1.frequency.setValueAtTime(245, now + 0.27);
    osc1.frequency.exponentialRampToValueAtTime(460, now + 0.62);

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(210, now);
    osc2.frequency.exponentialRampToValueAtTime(680, now + 0.24);
    osc2.frequency.setValueAtTime(490, now + 0.27);
    osc2.frequency.exponentialRampToValueAtTime(920, now + 0.62);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(2800, now + 0.35);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.36, now + 0.03);
    gain.gain.setValueAtTime(0.30, now + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain || c.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur + 0.03);
    osc2.stop(now + dur + 0.03);

    // 叠加涡轮尾排风噪
    try {
      var bufferSize = Math.floor(c.sampleRate * dur);
      var noiseBuffer = c.createBuffer(1, bufferSize, c.sampleRate);
      var output = noiseBuffer.getChannelData(0);
      for (var i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }
      var whiteNoise = c.createBufferSource();
      whiteNoise.buffer = noiseBuffer;

      var noiseFilter = c.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(520, now);
      noiseFilter.frequency.exponentialRampToValueAtTime(1650, now + 0.32);
      noiseFilter.Q.value = 1.8;

      var noiseGain = c.createGain();
      noiseGain.gain.setValueAtTime(0.0001, now);
      noiseGain.gain.linearRampToValueAtTime(0.20, now + 0.03);
      noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      whiteNoise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(masterGain || c.destination);

      whiteNoise.start(now);
      whiteNoise.stop(now + dur + 0.02);
    } catch (e) {}
  }

  // 抢跑双音频警报（880Hz / 587Hz 交替）
  function playJumpStart() {
    stopIdleEngine();
    if (muted) return;
    var c = ensureCtx();
    if (!c) return;
    unlock();
    var now = c.currentTime;

    for (var i = 0; i < 4; i++) {
      var t = now + i * 0.105;
      var f = i % 2 === 0 ? 880 : 587;
      var osc = c.createOscillator();
      var gain = c.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(f, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.26, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.088);

      osc.connect(gain);
      gain.connect(masterGain || c.destination);
      osc.start(t);
      osc.stop(t + 0.095);
    }
  }

  // 碳纤维换挡拨片清脆按压音
  function playClick() {
    if (muted) return;
    var c = ensureCtx();
    if (!c) return;
    var now = c.currentTime;
    var osc = c.createOscillator();
    var gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1320, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.028);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);

    osc.connect(gain);
    gain.connect(masterGain || c.destination);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  // 破纪录 / 领先冠军欢呼和弦
  function playCheer() {
    if (muted) return;
    var c = ensureCtx();
    if (!c) return;
    unlock();
    var now = c.currentTime;
    var notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    for (var i = 0; i < notes.length; i++) {
      var t = now + i * 0.065;
      var osc = c.createOscillator();
      var gain = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

      osc.connect(gain);
      gain.connect(masterGain || c.destination);
      osc.start(t);
      osc.stop(t + 0.30);
    }
  }

  var F1Audio = {
    unlock: unlock,
    ensureCtx: ensureCtx,
    startIdleEngine: startIdleEngine,
    setIdleRpm: setIdleRpm,
    stopIdleEngine: stopIdleEngine,
    playBeep: playBeep,
    playRev: playRev,
    playJumpStart: playJumpStart,
    playClick: playClick,
    playCheer: playCheer,

    setMuted: function (m) {
      muted = !!m;
      if (muted) {
        stopIdleEngine();
      }
      if (masterGain && ctx) {
        try {
          masterGain.gain.setValueAtTime(muted ? 0 : 0.90, ctx.currentTime);
        } catch (e) {}
      }
      if (silentAudioEl) {
        if (muted) {
          try { silentAudioEl.pause(); } catch (e) {}
        } else {
          try {
            var p = silentAudioEl.play();
            if (p && p.catch) p.catch(function () {});
          } catch (e) {}
        }
      }
    },

    isMuted: function () {
      return muted;
    },

    toggleMute: function () {
      this.setMuted(!muted);
      return muted;
    },

    // 录屏保活音轨接入：新建 MediaStreamDestination 并注入微弱无声保活流
    connectRecordingAudio: function () {
      if (muted) return null;
      unlock();
      var c = ensureCtx();
      if (!c || typeof c.createMediaStreamDestination !== 'function') return null;
      try {
        if (c.state === 'suspended') {
          try { c.resume(); } catch (e) {}
        }
        F1Audio.disconnectRecordingAudio();
        recDest = c.createMediaStreamDestination();
        if (masterGain) masterGain.connect(recDest);

        recKeepAliveOsc = c.createOscillator();
        recKeepAliveGain = c.createGain();
        recKeepAliveOsc.frequency.value = 60;
        recKeepAliveGain.gain.value = 0.00005;
        recKeepAliveOsc.connect(recKeepAliveGain);
        recKeepAliveGain.connect(recDest);
        recKeepAliveOsc.start();

        var tracks = recDest.stream && recDest.stream.getAudioTracks ? recDest.stream.getAudioTracks() : [];
        return tracks.length > 0 ? tracks[0] : null;
      } catch (e) {
        return null;
      }
    },

    disconnectRecordingAudio: function () {
      try {
        if (recKeepAliveOsc) {
          recKeepAliveOsc.stop();
          recKeepAliveOsc.disconnect();
          recKeepAliveOsc = null;
        }
      } catch (e) {}
      try {
        if (recKeepAliveGain) {
          recKeepAliveGain.disconnect();
          recKeepAliveGain = null;
        }
      } catch (e) {}
      try {
        if (masterGain && recDest) {
          masterGain.disconnect(recDest);
        }
      } catch (e) {}
      recDest = null;
    }
  };

  root.F1Audio = F1Audio;
})(typeof window !== 'undefined' ? window : this);
