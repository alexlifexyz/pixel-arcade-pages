(function (root) {
  'use strict';

  var App = (root.CatBoxApp = root.CatBoxApp || {});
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
        masterGain.gain.value = 0.88;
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

  function tone(opts) {
    if (muted) return;
    var c = ensureCtx();
    if (!c) return;
    var now = c.currentTime + (opts.delay || 0);
    var dur = opts.dur || 0.14;
    var osc = c.createOscillator();
    var gain = c.createGain();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(opts.f0 || 520, now);
    if (opts.f1 && opts.f1 !== opts.f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.f1), now + dur);
    }
    var peak = opts.vol != null ? opts.vol : 0.24;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + Math.min(0.01, dur * 0.18));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(masterGain || c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.025);
  }

  function startBgm() {
    if (bgmTimer || muted) return;
    // 欢快萌系跳跃马林巴/尤克里里旋律（F大调 160 BPM，每拍 190ms）
    var lead = [
      698.46, 0, 880.00, 1046.5,  1174.66, 1046.5, 880.00, 0,
      783.99, 0, 880.00, 1046.5,  880.00, 0, 698.46, 0,
      698.46, 783.99, 880.00, 1046.5,  1396.91, 0, 1174.66, 1046.5,
      880.00, 1046.5, 783.99, 0,  698.46, 0, 0, 0
    ];
    var bass = [
      349.23, 0, 0, 261.63,  293.66, 0, 349.23, 0,
      261.63, 0, 0, 329.63,  349.23, 0, 261.63, 0,
      349.23, 0, 293.66, 0,  233.08, 0, 293.66, 0,
      261.63, 0, 329.63, 0,  349.23, 0, 261.63, 0
    ];
    bgmTimer = setInterval(function () {
      if (muted || !ctx || ctx.state !== 'running') return;
      if (typeof document !== 'undefined' && document.hidden) return;
      var idx = bgmStep % lead.length;
      bgmStep++;
      var f = lead[idx];
      if (f > 0) {
        // 跳跃马林巴清脆泛音
        tone({ type: 'sine', f0: f, f1: f * 1.006, dur: 0.14, vol: 0.068 });
        tone({ type: 'triangle', f0: f * 2, f1: f * 2, dur: 0.06, vol: 0.022 });
      }
      var bf = bass[idx];
      if (bf > 0) {
        tone({ type: 'triangle', f0: bf, f1: bf * 0.99, dur: 0.16, vol: 0.055 });
      }
    }, 195);
  }

  function stopBgm() {
    if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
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
    startBgm();
  }

  if (typeof root.addEventListener === 'function') {
    var wake = ['touchstart', 'touchend', 'pointerdown', 'click'];
    for (var i = 0; i < wake.length; i++) {
      root.addEventListener(wake[i], function () {
        if (!muted) unlock();
      }, { passive: true, capture: true });
    }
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
        Sound.disconnectRecordingAudio();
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
      try { if (recKeepAliveOsc) { recKeepAliveOsc.stop(); recKeepAliveOsc.disconnect(); } } catch (e) {}
      try { if (recKeepAliveGain) recKeepAliveGain.disconnect(); } catch (e) {}
      try { if (masterGain && recDest) masterGain.disconnect(recDest); } catch (e) {}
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
          try { masterGain.gain.setValueAtTime(0.88, ctx.currentTime); } catch (e) {}
        }
        unlock();
      }
    },
    isMuted: function () { return muted; },
    // 清脆可爱泡泡“啵！”丢猫音
    drop: function () {
      var b = 560 + Math.random() * 90;
      tone({ type: 'sine', f0: b, f1: b * 1.48, dur: 0.08, vol: 0.26 });
    },
    // Q弹软糯“啾叽”碰撞音
    squish: function (strength) {
      var s = Math.min(1, Math.max(0.3, strength || 0.55));
      var base = 340 + s * 160;
      tone({ type: 'sine', f0: base, f1: base * 1.65, dur: 0.085, vol: 0.19 * s });
    },
    // 超甜欢快“小奶猫喵呜 + 糖果叮咚”合成音
    merge: function (lv) {
      var scale = [698.46, 783.99, 880, 987.77, 1046.5, 1174.66, 1318.5, 1396.91, 1567.98, 1760, 2093];
      var f = scale[Math.min(scale.length - 1, lv || 0)];
      // 软萌上扬小奶音
      tone({ type: 'sine', f0: f * 0.78, f1: f * 1.24, dur: 0.11, vol: 0.3 });
      // 清甜糖果叮咚和弦
      tone({ type: 'triangle', f0: f, f1: f * 1.02, dur: 0.14, delay: 0.055, vol: 0.25 });
      tone({ type: 'sine', f0: f * 1.25, f1: f * 1.28, dur: 0.18, delay: 0.095, vol: 0.22 });
      if (lv >= 6) {
        tone({ type: 'sine', f0: f * 1.5, f1: f * 1.54, dur: 0.24, delay: 0.14, vol: 0.24 });
      }
    },
    shake: function () {
      var notes = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < notes.length; i++) {
        tone({ type: 'triangle', f0: notes[i], f1: notes[i] * 1.12, dur: 0.09, delay: i * 0.04, vol: 0.24 });
      }
    },
    magic: function () {
      var arp = [698.46, 880, 1046.5, 1396.91, 1760];
      for (var i = 0; i < arp.length; i++) {
        tone({ type: 'sine', f0: arp[i], f1: arp[i] * 1.03, dur: 0.2, delay: i * 0.048, vol: 0.24 });
      }
    },
    gameOver: function () {
      tone({ type: 'triangle', f0: 523.25, f1: 392.00, dur: 0.18, vol: 0.24 });
      tone({ type: 'triangle', f0: 392.00, f1: 329.63, dur: 0.24, delay: 0.15, vol: 0.22 });
    }
  };

  App.Sound = Sound;
})(window);
