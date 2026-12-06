(function (root) {
  'use strict';

  var App = (root.MochiApp = root.MochiApp || {});
  var ctx = null;
  var masterGain = null;
  var recDest = null;
  var recKeepAliveOsc = null;
  var recKeepAliveGain = null;
  var muted = false;
  var unlocked = false;
  var silentAudioEl = null;
  var bgmTimer = null;
  var bgmStep = 0;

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
        masterGain.gain.value = 0.85;
        masterGain.connect(ctx.destination);
      } catch (e) {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      try { ctx.resume(); } catch (e) {}
    }
    return ctx;
  }

  function startBgm() {
    if (bgmTimer || muted) return;
    // 轻快治愈的马卡龙八音盒旋律（C大调五声音阶循环）
    var melody = [
      523.25, 659.25, 783.99, 659.25,
      880.00, 783.99, 659.25, 587.33,
      523.25, 587.33, 659.25, 783.99,
      659.25, 523.25, 587.33, 0
    ];
    var bass = [
      261.63, 0, 196.00, 0,
      220.00, 0, 196.00, 0,
      174.61, 0, 196.00, 0,
      261.63, 0, 196.00, 0
    ];
    bgmTimer = setInterval(function () {
      if (muted || !ctx || ctx.state !== 'running') return;
      if (typeof document !== 'undefined' && document.hidden) return;
      var idx = bgmStep % melody.length;
      bgmStep++;
      var f = melody[idx];
      if (f > 0) {
        tone({ type: 'sine', f0: f, f1: f * 1.003, dur: 0.24, vol: 0.055 });
      }
      var bf = bass[idx];
      if (bf > 0) {
        tone({ type: 'triangle', f0: bf, f1: bf, dur: 0.32, vol: 0.045 });
      }
    }, 340);
  }

  function stopBgm() {
    if (bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }

  function unlock() {
    if (muted) return;
    try {
      if (root.xhs && root.xhs.miniTool && typeof root.xhs.miniTool.enableAudio === 'function') {
        root.xhs.miniTool.enableAudio();
      }
    } catch (e) {}

    // 1. 隐藏 <audio> 穿透 iOS 静音键
    var el = ensureSilentMedia();
    if (el && el.paused) {
      try {
        var p = el.play();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } catch (e) {}
    }

    // 2. WebAudio 硬件破冰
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
    startBgm();
  }

  // 全局手势自动唤醒（含 touchstart / touchend / pointerdown / click，适配 iOS WKWebView）
  if (typeof root.addEventListener === 'function') {
    var wakeEvents = ['touchstart', 'touchend', 'pointerdown', 'click'];
    for (var i = 0; i < wakeEvents.length; i++) {
      root.addEventListener(wakeEvents[i], function () {
        if (!muted) unlock();
      }, { passive: true, capture: true });
    }
  }

  function tone(opts) {
    if (muted) return;
    var c = ensureCtx();
    if (!c) return;
    var now = c.currentTime + (opts.delay || 0);
    var dur = opts.dur || 0.14;
    var osc = c.createOscillator();
    var gain = c.createGain();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(opts.f0 || 420, now);
    if (opts.f1 && opts.f1 !== opts.f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, opts.f1), now + dur);
    }
    var peak = opts.vol != null ? opts.vol : 0.28;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + Math.min(0.014, dur * 0.22));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(masterGain || c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.025);
  }

  var Sound = {
    unlock: unlock,
    connectRecordingAudio: function () {
      if (muted) return null;
      unlock();
      var c = ensureCtx();
      if (!c || typeof c.createMediaStreamDestination !== 'function') return null;
      try {
        if (c.state === 'suspended') {
          try { c.resume(); } catch (e) {}
        }
        // 每次录屏重建干净的 MediaStreamDestination，避免复用已 ended 的旧音轨
        Sound.disconnectRecordingAudio();
        recDest = c.createMediaStreamDestination();
        if (masterGain) masterGain.connect(recDest);
        // 注入极微弱无声保活流，防止 iOS MediaRecorder 因开头无声丢弃音轨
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
        if (recKeepAliveOsc) { recKeepAliveOsc.stop(); recKeepAliveOsc.disconnect(); }
      } catch (e) {}
      try {
        if (recKeepAliveGain) recKeepAliveGain.disconnect();
      } catch (e) {}
      try {
        if (masterGain && recDest) masterGain.disconnect(recDest);
      } catch (e) {}
      recKeepAliveOsc = null;
      recKeepAliveGain = null;
      recDest = null;
    },
    setMuted: function (m) {
      muted = !!m;
      if (muted) {
        stopBgm();
        if (masterGain && ctx) {
          try { masterGain.gain.setValueAtTime(0, ctx.currentTime); } catch (e) {}
        }
        if (silentAudioEl && !silentAudioEl.paused) {
          try { silentAudioEl.pause(); } catch (e) {}
        }
        if (ctx && ctx.state === 'running') {
          try { ctx.suspend(); } catch (e) {}
        }
      } else {
        if (masterGain && ctx) {
          try { masterGain.gain.setValueAtTime(0.85, ctx.currentTime); } catch (e) {}
        }
        unlock();
      }
    },
    isMuted: function () { return muted; },
    // Q弹软糯“啵叽”配音
    poke: function () {
      var base = 420 + Math.random() * 140;
      tone({ type: 'sine', f0: base, f1: base * 1.82, dur: 0.12, vol: 0.32 });
      tone({ type: 'triangle', f0: base * 1.6, f1: base * 0.95, dur: 0.1, delay: 0.035, vol: 0.18 });
    },
    // 拉长回弹“duang~”颤音
    snap: function () {
      var base = 210 + Math.random() * 45;
      tone({ type: 'sine', f0: base, f1: base * 2.25, dur: 0.17, vol: 0.34 });
      tone({ type: 'triangle', f0: base * 1.9, f1: base * 1.15, dur: 0.18, delay: 0.06, vol: 0.22 });
    },
    // 撞墙软糯拍打音
    bounce: function (strength) {
      var s = Math.min(1, Math.max(0.3, strength || 0.7));
      var base = 170 + s * 100;
      tone({ type: 'sine', f0: base * 1.35, f1: base * 0.68, dur: 0.12, vol: 0.28 * s });
      tone({ type: 'triangle', f0: base * 0.95, f1: base * 1.55, dur: 0.13, delay: 0.04, vol: 0.18 * s });
    },
    // 揉头顺毛开心“咪呜”风铃音
    purr: function () {
      var notes = [587.33, 659.25, 783.99, 880, 1046.5];
      var f = notes[Math.floor(Math.random() * notes.length)];
      tone({ type: 'sine', f0: f, f1: f * 1.15, dur: 0.14, vol: 0.2 });
    },
    // 喂食“啊呜”咀嚼双连音
    chomp: function () {
      tone({ type: 'triangle', f0: 320, f1: 580, dur: 0.09, vol: 0.3 });
      tone({ type: 'sine', f0: 420, f1: 760, dur: 0.11, delay: 0.085, vol: 0.28 });
    },
    chili: function () {
      tone({ type: 'sawtooth', f0: 280, f1: 720, dur: 0.19, vol: 0.16 });
      tone({ type: 'triangle', f0: 560, f1: 960, dur: 0.16, delay: 0.06, vol: 0.2 });
    },
    frost: function () {
      tone({ type: 'sine', f0: 1046, f1: 1568, dur: 0.16, vol: 0.22 });
      tone({ type: 'sine', f0: 1318, f1: 2093, dur: 0.19, delay: 0.055, vol: 0.18 });
    },
    serve: function () {
      var chord = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < chord.length; i++) {
        tone({ type: 'triangle', f0: chord[i], f1: chord[i] * 1.02, dur: 0.28, delay: i * 0.065, vol: 0.22 });
      }
    },
    unlockNew: function () {
      var arp = [587.33, 739.99, 880, 1174.66, 1479.98];
      for (var i = 0; i < arp.length; i++) {
        tone({ type: 'sine', f0: arp[i], f1: arp[i] * 1.01, dur: 0.28, delay: i * 0.055, vol: 0.24 });
      }
    },
    coin: function () {
      tone({ type: 'sine', f0: 987.77, f1: 1318.5, dur: 0.13, vol: 0.24 });
      tone({ type: 'sine', f0: 1318.5, f1: 1760, dur: 0.18, delay: 0.055, vol: 0.22 });
    }
  };

  App.Sound = Sound;
})(window);
