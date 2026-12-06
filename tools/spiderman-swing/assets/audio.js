(function (root) {
  'use strict';

  var App = (root.SpiderSwingApp = root.SpiderSwingApp || {});
  var ctx = null;
  var masterGain = null;
  var bgmGain = null;
  var compressor = null;
  var recTapGain = null;
  var recDest = null;
  var recKeepAliveOsc = null;
  var recKeepAliveGain = null;
  var noiseBuffer = null;
  var whiteNoiseBuffer = null;
  var needReviveAfterNative = false;

  // 高空动态风声节点
  var windSource = null;
  var windFilter = null;
  var windGain = null;

  // 开屏即燃纽约高空合成配乐（128 BPM 16分音符序列调度器）
  var BGM_STEP_SEC = 60 / 128 / 4; // ~0.1171875s
  var bgmTimer = null;
  var bgmEnabled = true;
  var bgmStep = 0;
  var bgmNextTime = 0;
  var bgmMood = 'normal'; // 'normal' | 'hyper' | 'gameover'

  // 64 步 D 小调英雄主旋律（MIDI 音高，0 为休止，开局第一拍即奏响抓耳旋律）
  var BGM_MELODY_64 = [
    62, 0, 65, 0,  69, 0, 74, 0,  72, 0, 69, 0,  65, 69, 62, 0,
    58, 0, 62, 0,  65, 0, 70, 0,  69, 0, 65, 0,  62, 0, 0, 0,
    60, 0, 64, 0,  67, 0, 72, 0,  71, 0, 67, 0,  64, 67, 60, 0,
    57, 0, 61, 0,  64, 0, 69, 0,  67, 0, 64, 0,  61, 64, 69, 0
  ];

  // 64 步驱动感八度脉冲贝斯线（Dm -> Bb -> C -> A）
  var BGM_BASS_64 = [
    38, 38, 50, 38,  38, 38, 50, 38,  38, 38, 50, 38,  38, 50, 38, 48,
    34, 34, 46, 34,  34, 34, 46, 34,  34, 34, 46, 34,  34, 46, 36, 48,
    36, 36, 48, 36,  36, 36, 48, 36,  36, 36, 48, 36,  36, 48, 36, 43,
    33, 33, 45, 33,  33, 33, 45, 33,  33, 33, 45, 33,  36, 48, 33, 45
  ];

  // 16 步电子英雄鼓组律动（1=底鼓 2=军鼓 3=踩镲）
  var BGM_DRUM_16 = [
    1, 3, 3, 3,  2, 3, 1, 3,  1, 3, 1, 3,  2, 3, 3, 3
  ];

  // 超音速霓虹模式电子律动脉冲节点
  var hyperOscSub = null;
  var hyperOscLead = null;
  var hyperLfo = null;
  var hyperLfoDepth = null;
  var hyperFilter = null;
  var hyperGain = null;
  var hyperActive = false;

  var muted = false;
  var unlocked = false;
  var silentAudioEl = null;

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

  function ensureNoiseBuffers(c) {
    if (!c) return;
    if (!noiseBuffer) {
      try {
        var len = Math.floor(c.sampleRate * 1.6);
        var buf = c.createBuffer(1, len, c.sampleRate);
        var data = buf.getChannelData(0);
        var last = 0;
        for (var i = 0; i < len; i++) {
          var w = Math.random() * 2 - 1;
          last = (last + 0.07 * w) / 1.07;
          data[i] = Math.max(-1, Math.min(1, last * 2.1 + w * 0.35));
        }
        noiseBuffer = buf;
      } catch (e) {}
    }
    if (!whiteNoiseBuffer) {
      try {
        var wLen = Math.floor(c.sampleRate * 1.6);
        var wBuf = c.createBuffer(1, wLen, c.sampleRate);
        var wData = wBuf.getChannelData(0);
        for (var j = 0; j < wLen; j++) {
          wData[j] = Math.random() * 2 - 1;
        }
        whiteNoiseBuffer = wBuf;
      } catch (e) {}
    }
  }

  function ensureWindLoop(c) {
    if (windSource || !c || !masterGain) return;
    ensureNoiseBuffers(c);
    var buf = whiteNoiseBuffer || noiseBuffer;
    if (!buf) return;
    try {
      var src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      // 白噪声低通滤波器，随速度实时调制截止频率与共振
      var filt = c.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 260;
      filt.Q.value = 1.6;

      var g = c.createGain();
      g.gain.value = 0.0001;

      src.connect(filt);
      filt.connect(g);
      g.connect(masterGain);
      src.start(0);

      windSource = src;
      windFilter = filt;
      windGain = g;
    } catch (e) {}
  }

  function stopWindLoop() {
    try { if (windSource) { windSource.stop(); windSource.disconnect(); } } catch (e) {}
    try { if (windFilter) windFilter.disconnect(); } catch (e) {}
    try { if (windGain) windGain.disconnect(); } catch (e) {}
    windSource = null;
    windFilter = null;
    windGain = null;
  }

  function ensureHyperPulseLoop(c) {
    if (hyperOscSub || !c || !masterGain) return;
    try {
      // 轻快低频电子律动脉冲（赛博合成贝斯 + LFO 门控滤波）
      var sub = c.createOscillator();
      sub.type = 'triangle';
      sub.frequency.value = 65.41; // C2

      var lead = c.createOscillator();
      lead.type = 'sawtooth';
      lead.frequency.value = 130.81; // C3

      var filt = c.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 340;
      filt.Q.value = 3.2;

      // 4.5Hz 律动脉冲 LFO 驱动滤波器呼吸与节奏动感
      var lfo = c.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 4.6;

      var lfoDepth = c.createGain();
      lfoDepth.gain.value = 240;

      var g = c.createGain();
      g.gain.value = 0.0001;

      lfo.connect(lfoDepth);
      lfoDepth.connect(filt.frequency);

      sub.connect(filt);
      lead.connect(filt);
      filt.connect(g);
      g.connect(masterGain);

      sub.start(0);
      lead.start(0);
      lfo.start(0);

      hyperOscSub = sub;
      hyperOscLead = lead;
      hyperLfo = lfo;
      hyperLfoDepth = lfoDepth;
      hyperFilter = filt;
      hyperGain = g;
    } catch (e) {}
  }

  function destroyHyperPulseLoop() {
    try { if (hyperOscSub) { hyperOscSub.stop(); hyperOscSub.disconnect(); } } catch (e) {}
    try { if (hyperOscLead) { hyperOscLead.stop(); hyperOscLead.disconnect(); } } catch (e) {}
    try { if (hyperLfo) { hyperLfo.stop(); hyperLfo.disconnect(); } } catch (e) {}
    try { if (hyperLfoDepth) hyperLfoDepth.disconnect(); } catch (e) {}
    try { if (hyperFilter) hyperFilter.disconnect(); } catch (e) {}
    try { if (hyperGain) hyperGain.disconnect(); } catch (e) {}
    hyperOscSub = null;
    hyperOscLead = null;
    hyperLfo = null;
    hyperLfoDepth = null;
    hyperFilter = null;
    hyperGain = null;
    hyperActive = false;
  }

  function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  function getBgmTargetGain() {
    if (muted || !bgmEnabled) return 0.0001;
    if (bgmMood === 'gameover') return 0.36;
    if (bgmMood === 'hyper') return 0.95;
    return 0.85;
  }

  function syncBgmGain() {
    if (!ctx || !bgmGain) return;
    try {
      bgmGain.gain.setTargetAtTime(getBgmTargetGain(), ctx.currentTime, 0.08);
    } catch (e) {}
  }

  function scheduleBgmStepAt(stepIdx, when) {
    if (muted || !ctx || !bgmGain || ctx.state !== 'running') return;
    var isHyper = bgmMood === 'hyper';

    // 1. 驱动合成贝斯脉冲
    var bassMidi = BGM_BASS_64[stepIdx];
    if (bassMidi > 0) {
      var bf = midiToFreq(bassMidi);
      var bOsc = ctx.createOscillator();
      var bFilt = ctx.createBiquadFilter();
      var bGain = ctx.createGain();
      bOsc.type = 'sawtooth';
      bOsc.frequency.setValueAtTime(bf, when);
      bFilt.type = 'lowpass';
      bFilt.frequency.setValueAtTime(isHyper ? 520 : 380, when);
      bFilt.frequency.exponentialRampToValueAtTime(140, when + 0.095);
      bFilt.Q.value = 2.1;
      bGain.gain.setValueAtTime(0.0001, when);
      bGain.gain.linearRampToValueAtTime(0.19, when + 0.008);
      bGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.105);
      bOsc.connect(bFilt);
      bFilt.connect(bGain);
      bGain.connect(bgmGain);
      bOsc.start(when);
      bOsc.stop(when + 0.115);
    }

    // 2. 英雄合成主旋律 / 铜管钩子
    var melMidi = BGM_MELODY_64[stepIdx];
    if (melMidi > 0) {
      var mf = midiToFreq(isHyper ? melMidi + 12 : melMidi);
      var mOsc1 = ctx.createOscillator();
      var mOsc2 = ctx.createOscillator();
      var mFilt = ctx.createBiquadFilter();
      var mGain = ctx.createGain();
      mOsc1.type = 'sawtooth';
      mOsc2.type = 'triangle';
      mOsc1.frequency.setValueAtTime(mf * 0.997, when);
      mOsc2.frequency.setValueAtTime(mf * 1.004, when);
      var melDur = (stepIdx % 16 === 14) ? 0.14 : 0.21;
      mFilt.type = 'lowpass';
      mFilt.frequency.setValueAtTime(Math.min(4800, mf * 3.8), when);
      mFilt.frequency.exponentialRampToValueAtTime(Math.max(520, mf * 1.6), when + melDur);
      mFilt.Q.value = 1.6;
      mGain.gain.setValueAtTime(0.0001, when);
      mGain.gain.linearRampToValueAtTime(0.16, when + 0.014);
      mGain.gain.exponentialRampToValueAtTime(0.0001, when + melDur);
      mOsc1.connect(mFilt);
      mOsc2.connect(mFilt);
      mFilt.connect(mGain);
      mGain.connect(bgmGain);
      mOsc1.start(when);
      mOsc2.start(when);
      mOsc1.stop(when + melDur + 0.02);
      mOsc2.stop(when + melDur + 0.02);
    }

    // 3. 轻快电音鼓组（底鼓 / 军鼓 / 踩镲）
    var drum = BGM_DRUM_16[stepIdx % 16];
    if (drum === 1) {
      var kOsc = ctx.createOscillator();
      var kGain = ctx.createGain();
      kOsc.type = 'sine';
      kOsc.frequency.setValueAtTime(132, when);
      kOsc.frequency.exponentialRampToValueAtTime(42, when + 0.09);
      kGain.gain.setValueAtTime(0.28, when);
      kGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.11);
      kOsc.connect(kGain);
      kGain.connect(bgmGain);
      kOsc.start(when);
      kOsc.stop(when + 0.12);
    } else if (drum === 2) {
      if (whiteNoiseBuffer || noiseBuffer) {
        var snSrc = ctx.createBufferSource();
        snSrc.buffer = whiteNoiseBuffer || noiseBuffer;
        var snFilt = ctx.createBiquadFilter();
        snFilt.type = 'bandpass';
        snFilt.frequency.setValueAtTime(1850, when);
        snFilt.Q.value = 1.2;
        var snGain = ctx.createGain();
        snGain.gain.setValueAtTime(0.12, when);
        snGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.085);
        snSrc.connect(snFilt);
        snFilt.connect(snGain);
        snGain.connect(bgmGain);
        snSrc.start(when);
        snSrc.stop(when + 0.095);
      }
    } else if (drum === 3 && (whiteNoiseBuffer || noiseBuffer)) {
      var hhSrc = ctx.createBufferSource();
      hhSrc.buffer = whiteNoiseBuffer || noiseBuffer;
      var hhFilt = ctx.createBiquadFilter();
      hhFilt.type = 'highpass';
      hhFilt.frequency.setValueAtTime(6400, when);
      var hhGain = ctx.createGain();
      hhGain.gain.setValueAtTime(isHyper ? 0.055 : 0.038, when);
      hhGain.gain.exponentialRampToValueAtTime(0.0001, when + 0.032);
      hhSrc.connect(hhFilt);
      hhFilt.connect(hhGain);
      hhGain.connect(bgmGain);
      hhSrc.start(when);
      hhSrc.stop(when + 0.04);
    }
  }

  function pumpBgmScheduler() {
    if (muted || !bgmEnabled || !ctx || ctx.state !== 'running') return;
    var now = ctx.currentTime;
    if (bgmNextTime < now - 0.18 || bgmNextTime <= 0) {
      bgmNextTime = now + 0.015;
    }
    var lookahead = now + 0.16;
    var guard = 0;
    while (bgmNextTime < lookahead && guard < 6) {
      scheduleBgmStepAt(bgmStep, bgmNextTime);
      bgmNextTime += BGM_STEP_SEC;
      bgmStep = (bgmStep + 1) % 64;
      guard++;
    }
  }

  function startBgmScheduler() {
    bgmEnabled = true;
    if (muted) return;
    var c = ensureCtx();
    if (!c) return;
    syncBgmGain();
    if (!bgmTimer && typeof setInterval === 'function') {
      bgmTimer = setInterval(pumpBgmScheduler, 45);
    }
    pumpBgmScheduler();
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
    stopWindLoop();
    destroyHyperPulseLoop();
    try { if (recKeepAliveOsc) { recKeepAliveOsc.stop(); recKeepAliveOsc.disconnect(); } } catch (e) {}
    try { if (recKeepAliveGain) recKeepAliveGain.disconnect(); } catch (e) {}
    try { if (recTapGain) recTapGain.disconnect(); } catch (e) {}
    if (ctx) {
      try { if (ctx.state !== 'closed') ctx.close(); } catch (e) {}
    }
    ctx = null;
    masterGain = null;
    bgmGain = null;
    compressor = null;
    recTapGain = null;
    recDest = null;
    recKeepAliveOsc = null;
    recKeepAliveGain = null;
    noiseBuffer = null;
    whiteNoiseBuffer = null;
    unlocked = false;
  }

  function ensureCtx() {
    if (muted) return null;
    if (ctx && ctx.state === 'closed') {
      destroyCtxForRebuild();
    }
    if (!ctx) {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
        masterGain = ctx.createGain();
        masterGain.gain.value = 0.92;
        bgmGain = ctx.createGain();
        bgmGain.gain.value = getBgmTargetGain();
        bgmGain.connect(masterGain);

        if (typeof ctx.createDynamicsCompressor === 'function') {
          compressor = ctx.createDynamicsCompressor();
          compressor.threshold.value = -10;
          compressor.knee.value = 18;
          compressor.ratio.value = 4;
          compressor.attack.value = 0.004;
          compressor.release.value = 0.14;
          masterGain.connect(compressor);
          compressor.connect(ctx.destination);
        } else {
          masterGain.connect(ctx.destination);
        }

        // 独立录屏分流节点：仅从输出总线接出一次，绝不对 masterGain/compressor 执行 disconnect
        recTapGain = ctx.createGain();
        recTapGain.gain.value = 1.0;
        (compressor || masterGain).connect(recTapGain);

        ctx.onstatechange = function () {
          if (ctx && ctx.state === 'running' && !muted) {
            unlocked = true;
            bgmNextTime = ctx.currentTime + 0.01;
            if (bgmEnabled) startBgmScheduler();
          } else if (ctx && ctx.state === 'interrupted' && !muted) {
            try { ctx.resume(); } catch (e) {}
          }
        };
      } catch (e) {
        return null;
      }
    }
    if (ctx.state && ctx.state !== 'running') {
      try {
        var resP = ctx.resume();
        if (resP && typeof resP.then === 'function') {
          resP.then(function () {
            if (ctx && ctx.state === 'running' && !muted) {
              unlocked = true;
              bgmNextTime = ctx.currentTime + 0.01;
              if (bgmEnabled) startBgmScheduler();
            }
          }).catch(function () {
            destroyCtxForRebuild();
          });
        }
      } catch (e) {
        destroyCtxForRebuild();
      }
    }
    ensureNoiseBuffers(ctx);
    ensureWindLoop(ctx);
    return ctx;
  }

  function unlock(forceHard) {
    if (muted) return;
    var hard = !!forceHard || needReviveAfterNative;
    if (hard) needReviveAfterNative = false;

    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
    } catch (e) {}

    try {
      if (root.xhs && root.xhs.miniTool && typeof root.xhs.miniTool.enableAudio === 'function') {
        root.xhs.miniTool.enableAudio();
      }
    } catch (e) {}

    var el = ensureSilentMedia();
    if (el) {
      try {
        if (hard && !el.paused) {
          el.pause();
        }
        if (el.paused) {
          var p = el.play();
          if (p && typeof p.catch === 'function') p.catch(function () {});
        }
      } catch (e) {}
    }

    var c = ensureCtx();
    if (!c) return;
    if (c.state && c.state !== 'running') {
      try { c.resume(); } catch (e) {}
    }
    if (hard && c.state === 'running') {
      // 探测 AudioContext 时间轴是否被原生页冻结：若 220ms 后 currentTime 停滞则强制重建
      var snapTime = c.currentTime;
      setTimeout(function () {
        if (!muted && ctx === c && c.state !== 'closed') {
          if (c.state !== 'running' || Math.abs(c.currentTime - snapTime) < 0.005) {
            destroyCtxForRebuild();
            ensureCtx();
            if (bgmEnabled) startBgmScheduler();
          }
        }
      }, 220);
    }
    if (!unlocked || c.state !== 'running' || hard) {
      try {
        var buf = c.createBuffer(1, 1, c.sampleRate);
        var src = c.createBufferSource();
        src.buffer = buf;
        src.connect(masterGain || c.destination);
        src.start(0);
        if (c.state === 'running') unlocked = true;
      } catch (e) {}
    }
    if (bgmEnabled) {
      bgmNextTime = 0;
      startBgmScheduler();
    }
  }

  if (typeof root.addEventListener === 'function') {
    var wakeEvents = ['touchstart', 'touchend', 'pointerdown', 'pointerup', 'mousedown', 'click', 'keydown'];
    for (var i = 0; i < wakeEvents.length; i++) {
      root.addEventListener(wakeEvents[i], function () {
        if (!muted) unlock();
      }, { passive: true, capture: true });
    }
    root.addEventListener('pageshow', function () {
      if (!muted) unlock(true);
    });
  }

  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        needReviveAfterNative = true;
      } else if (!muted) {
        unlock(true);
        setTimeout(function () { if (!muted) unlock(true); }, 300);
      }
    });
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
    osc.frequency.setValueAtTime(Math.max(20, opts.f0 || 420), now);
    if (opts.fMid && opts.midAt) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.fMid), now + dur * opts.midAt);
    }
    if (opts.f1 && opts.f1 !== opts.f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.f1), now + dur);
    }
    var peak = opts.vol != null ? opts.vol : 0.25;
    var attack = opts.attack != null ? opts.attack : Math.min(0.012, dur * 0.2);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + Math.max(0.003, attack));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    if (opts.lpf) {
      var filt = c.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(opts.lpfStart || opts.lpf, now);
      if (opts.lpfPeak) {
        filt.frequency.exponentialRampToValueAtTime(opts.lpfPeak, now + Math.min(0.06, dur * 0.3));
      }
      if (opts.lpfEnd) {
        filt.frequency.exponentialRampToValueAtTime(opts.lpfEnd, now + dur);
      }
      filt.Q.value = opts.lpfQ || 1.2;
      osc.connect(filt);
      filt.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(masterGain || c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  // 电影感铜管/合成弦乐音色（双微失谐锯齿波 + 温暖低通滤波包络）
  function brassNote(freq, dur, delay, vol) {
    if (muted) return;
    var c = ensureCtx();
    if (!c) return;
    var now = c.currentTime + (delay || 0);
    var d = dur || 0.32;
    var v = vol != null ? vol : 0.14;

    var osc1 = c.createOscillator();
    var osc2 = c.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq * 0.996, now);
    osc2.frequency.setValueAtTime(freq * 1.004, now);

    var filt = c.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(Math.min(4800, freq * 2.2), now);
    filt.frequency.exponentialRampToValueAtTime(Math.min(5400, freq * 6.5), now + Math.min(0.055, d * 0.22));
    filt.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.9), now + d);
    filt.Q.value = 1.4;

    var gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(v, now + 0.022);
    gain.gain.setValueAtTime(v * 0.86, now + d * 0.55);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + d);

    osc1.connect(filt);
    osc2.connect(filt);
    filt.connect(gain);
    gain.connect(masterGain || c.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + d + 0.04);
    osc2.stop(now + d + 0.04);
  }

  function noiseBurst(opts) {
    if (muted) return;
    var c = ensureCtx();
    if (!c) return;
    ensureNoiseBuffers(c);
    var buf = opts.white ? (whiteNoiseBuffer || noiseBuffer) : (noiseBuffer || whiteNoiseBuffer);
    if (!buf) return;
    var now = c.currentTime + (opts.delay || 0);
    var dur = opts.dur || 0.12;
    var src = c.createBufferSource();
    src.buffer = buf;

    var filt = c.createBiquadFilter();
    filt.type = opts.filterType || 'bandpass';
    filt.frequency.setValueAtTime(opts.f0 || 1200, now);
    if (opts.f1 && opts.f1 !== opts.f0) {
      filt.frequency.exponentialRampToValueAtTime(Math.max(60, opts.f1), now + dur);
    }
    filt.Q.value = opts.q || 1.6;

    var gain = c.createGain();
    var peak = opts.vol != null ? opts.vol : 0.24;
    var attack = opts.attack != null ? opts.attack : Math.min(0.01, dur * 0.22);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + Math.max(0.002, attack));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filt);
    filt.connect(gain);
    gain.connect(masterGain || c.destination);
    src.start(now);
    src.stop(now + dur + 0.03);
  }

  var Sound = {
    unlock: unlock,
    activateAudio: unlock,
    resumeAudio: unlock,
    markNeedRevive: function () { needReviveAfterNative = true; },
    forceRevive: function () { unlock(true); },
    getAudioNode: function () { return compressor || masterGain; },

    connectRecordingAudio: function () {
      if (muted) return null;
      unlock();
      var c = ensureCtx();
      if (!c || typeof c.createMediaStreamDestination !== 'function') return null;
      try {
        if (c.state && c.state !== 'running') {
          try { c.resume(); } catch (e) {}
        }
        Sound.disconnectRecordingAudio();
        recDest = c.createMediaStreamDestination();
        if (!recTapGain) {
          recTapGain = c.createGain();
          recTapGain.gain.value = 1.0;
          var outNode = compressor || masterGain;
          if (outNode) outNode.connect(recTapGain);
        }
        recTapGain.connect(recDest);
        // 极微弱 0.0001 保活信号，避免 iOS MediaRecorder 因开头静默锁死首帧
        recKeepAliveOsc = c.createOscillator();
        recKeepAliveGain = c.createGain();
        recKeepAliveOsc.frequency.value = 60;
        recKeepAliveGain.gain.value = 0.0001;
        recKeepAliveOsc.connect(recKeepAliveGain);
        recKeepAliveGain.connect(recDest);
        recKeepAliveOsc.start();
        var tracks = recDest.stream && recDest.stream.getAudioTracks ? recDest.stream.getAudioTracks() : [];
        return (tracks.length > 0 && tracks[0].readyState === 'live') ? tracks[0] : null;
      } catch (e) {
        return null;
      }
    },

    disconnectRecordingAudio: function () {
      try { if (recKeepAliveOsc) { recKeepAliveOsc.stop(); recKeepAliveOsc.disconnect(); } } catch (e) {}
      try { if (recKeepAliveGain) recKeepAliveGain.disconnect(); } catch (e) {}
      // 仅断开独立分流节点 recTapGain，永不触碰 masterGain/compressor 主输出链路
      try { if (recTapGain) recTapGain.disconnect(); } catch (e) {}
      recKeepAliveOsc = null;
      recKeepAliveGain = null;
      recDest = null;
    },

    // 四重硬件静音锁
    setMuted: function (m) {
      muted = !!m;
      if (muted) {
        stopBgmScheduler();
        stopWindLoop();
        destroyHyperPulseLoop();
        if (bgmGain && ctx) {
          try { bgmGain.gain.setValueAtTime(0.0001, ctx.currentTime); } catch (e) {}
        }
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
          try { masterGain.gain.setValueAtTime(0.92, ctx.currentTime); } catch (e) {}
        }
        syncBgmGain();
        unlock();
        if (bgmEnabled) startBgmScheduler();
      }
    },
    startBgm: function () {
      bgmEnabled = true;
      startBgmScheduler();
    },
    stopBgm: function () {
      bgmEnabled = false;
      stopBgmScheduler();
    },
    isBgmPlaying: function () {
      return bgmEnabled && !muted;
    },
    setBgmMood: function (mood) {
      if (mood !== 'normal' && mood !== 'hyper' && mood !== 'gameover') mood = 'normal';
      if (bgmMood === mood) return;
      bgmMood = mood;
      syncBgmGain();
    },
    setMute: function (m) { Sound.setMuted(m); },
    isMuted: function () { return muted; },
    isMute: function () { return muted; },
    toggleMute: function () {
      Sound.setMuted(!muted);
      return muted;
    },

    // 1. 蛛丝发射三层叠加（机械咔嗒 + 破空扫频咻 + 锚点弹性低频啪），每次微调音高防机械重复
    playWebShoot: function () {
      if (muted) return;
      var jit = 0.93 + Math.random() * 0.15;

      // 层 1：腕部机械扣件高频“咔嗒”瞬态
      noiseBurst({ white: true, filterType: 'highpass', f0: 4200 * jit, f1: 6200 * jit, q: 1.8, dur: 0.024, attack: 0.002, vol: 0.24 });
      tone({ type: 'square', f0: 2450 * jit, f1: 980 * jit, dur: 0.022, attack: 0.002, vol: 0.11, lpf: 3600 });

      // 层 2：蛛丝高速破空带通扫频“咻”
      noiseBurst({ white: true, filterType: 'bandpass', f0: 780 * jit, f1: 4400 * jit, q: 2.6, dur: 0.105, delay: 0.006, vol: 0.34 });
      tone({ type: 'triangle', f0: 460 * jit, f1: 1620 * jit, dur: 0.085, delay: 0.008, vol: 0.18 });

      // 层 3：锚点黏着弹性低频“啪”
      tone({ type: 'sine', f0: 215 * jit, f1: 72 * jit, dur: 0.072, delay: 0.052, vol: 0.32 });
      noiseBurst({ filterType: 'bandpass', f0: 2300 * jit, f1: 1150 * jit, q: 1.5, dur: 0.042, delay: 0.052, vol: 0.26 });
    },

    // 2. 释放蛛丝：普通切线释放 或 Perfect Swing 低频音爆“咚”+ 英雄铜管/弦乐阶梯和弦
    playRelease: function (isPerfect, combo) {
      if (muted) return;
      if (!isPerfect) {
        var rJit = 0.94 + Math.random() * 0.12;
        noiseBurst({ filterType: 'bandpass', f0: 1450 * rJit, f1: 480 * rJit, q: 1.4, dur: 0.085, vol: 0.15 });
        tone({ type: 'triangle', f0: 320 * rJit, f1: 540 * rJit, dur: 0.075, vol: 0.11 });
        return;
      }

      // 随连击数 x1 -> x2 -> x3 -> x5 逐级升半音阶
      var cNum = Math.max(1, Number(combo) || 1);
      var semiStep = Math.min(12, cNum - 1);
      var pitchRatio = Math.pow(2, semiStep / 12);

      // 低频音爆“咚”
      tone({ type: 'sine', f0: 158, f1: 35, dur: 0.27, vol: 0.56 });
      tone({ type: 'triangle', f0: 238, f1: 58, dur: 0.19, vol: 0.3 });
      noiseBurst({ white: true, filterType: 'bandpass', f0: 560, f1: 3200, q: 1.1, dur: 0.17, vol: 0.28 });

      // 电影级英雄铜管/合成弦乐和弦（根音 + 五度 + 高八度 + 大三度光辉泛音）
      var rootFreq = 261.63 * pitchRatio; // C4 起步逐级升半音
      brassNote(rootFreq, 0.34, 0.015, 0.14);
      brassNote(rootFreq * 1.498, 0.34, 0.025, 0.12); // 纯五度
      brassNote(rootFreq * 2.0, 0.36, 0.04, 0.11);    // 高八度
      if (cNum >= 2) {
        // 连击提升叠加明亮大三度与高音弦乐闪光
        brassNote(rootFreq * 1.26, 0.32, 0.032, 0.09);
        tone({ type: 'triangle', f0: rootFreq * 2.52, f1: rootFreq * 3.0, dur: 0.24, delay: 0.05, vol: 0.15 });
      }
      if (cNum >= 4) {
        tone({ type: 'sine', f0: rootFreq * 4.0, f1: rootFreq * 4.04, dur: 0.26, delay: 0.065, vol: 0.13 });
      }
    },

    // 3. 高空动态风声：实时调制白噪声低通滤波器截止频率与音量
    updateWind: function (speedNorm, fallingFactor) {
      if (muted || !ctx || ctx.state !== 'running' || !windGain || !windFilter) return;
      var s = Math.max(0, Math.min(1.4, speedNorm || 0));
      var f = Math.max(0, Math.min(1, fallingFactor || 0));
      var targetVol = s > 0.18 ? Math.min(0.24, (s - 0.18) * 0.19 + f * 0.11) : 0.0001;
      var targetFreq = 210 + Math.pow(s, 1.25) * 1950 + f * 520;
      var targetQ = 1.2 + Math.min(2.4, s * 1.4 + f * 0.9);
      var now = ctx.currentTime;
      try {
        windGain.gain.setTargetAtTime(targetVol, now, 0.055);
        windFilter.frequency.setTargetAtTime(Math.min(3400, targetFreq), now, 0.055);
        windFilter.Q.setTargetAtTime(targetQ, now, 0.08);
      } catch (e) {}
    },

    silenceWind: function () {
      if (!ctx || !windGain) return;
      try { windGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.06); } catch (e) {}
    },

    // 4. 超音速霓虹模式电子律动脉冲控制（进入触发、退出平滑淡出）
    setHyperPulse: function (active) {
      var want = !!active && !muted;
      if (want === hyperActive) return;
      hyperActive = want;
      if (!ctx) return;
      var now = ctx.currentTime;
      if (want) {
        ensureHyperPulseLoop(ctx);
        if (hyperGain) {
          try { hyperGain.gain.setTargetAtTime(0.13, now, 0.18); } catch (e) {}
        }
      } else if (hyperGain) {
        try { hyperGain.gain.setTargetAtTime(0.0001, now, 0.16); } catch (e) {}
      }
    },

    stopHyperPulse: function () {
      Sound.setHyperPulse(false);
    },

    // 5. 连击达 x5 开启超音速霓虹模式
    playHyperEnter: function () {
      if (muted) return;
      var chord = [261.63, 329.63, 392.0, 523.25, 659.25];
      for (var i = 0; i < chord.length; i++) {
        brassNote(chord[i], 0.44, i * 0.032, 0.11);
      }
      tone({ type: 'sine', f0: 145, f1: 38, dur: 0.36, vol: 0.48 });
      noiseBurst({ white: true, filterType: 'bandpass', f0: 420, f1: 4200, q: 1.4, dur: 0.26, vol: 0.24 });
      Sound.setBgmMood('hyper');
      Sound.setHyperPulse(true);
    },

    // 6. 穿越空中黄金蛛网环：清脆琶音共振
    playRingBoost: function () {
      if (muted) return;
      var notes = [659.25, 830.61, 987.77, 1318.51, 1661.22];
      for (var i = 0; i < notes.length; i++) {
        tone({ type: 'sine', f0: notes[i], f1: notes[i] * 1.015, dur: 0.24, delay: i * 0.032, vol: 0.21 });
        tone({ type: 'triangle', f0: notes[i] * 2, f1: notes[i] * 2.01, dur: 0.16, delay: i * 0.032 + 0.01, vol: 0.08 });
      }
      tone({ type: 'sine', f0: 170, f1: 52, dur: 0.2, vol: 0.34 });
    },

    // 7. 踩踏反派无人机：金属弹性“嘣-叮”声
    playDroneStomp: function () {
      if (muted) return;
      // 金属弹性“嘣”
      tone({ type: 'triangle', f0: 150, fMid: 340, midAt: 0.35, f1: 112, dur: 0.16, vol: 0.36 });
      tone({ type: 'sawtooth', f0: 280, f1: 92, dur: 0.11, vol: 0.18, lpf: 1200 });
      noiseBurst({ filterType: 'bandpass', f0: 1950, f1: 820, q: 2.4, dur: 0.075, vol: 0.22 });
      // 清脆金属回弹“叮”
      tone({ type: 'sine', f0: 1318.5, f1: 1340, dur: 0.22, delay: 0.038, vol: 0.24 });
      tone({ type: 'sine', f0: 2637, f1: 2660, dur: 0.18, delay: 0.042, vol: 0.12 });
    },

    // 8. 穿过高架桥洞奖励提示音
    playBridgePass: function () {
      if (muted) return;
      noiseBurst({ filterType: 'bandpass', f0: 1200, f1: 420, q: 1.6, dur: 0.11, vol: 0.16 });
      tone({ type: 'triangle', f0: 587.33, f1: 880, dur: 0.12, vol: 0.19 });
      tone({ type: 'sine', f0: 880, f1: 1318.5, dur: 0.16, delay: 0.048, vol: 0.21 });
    },

    // 9. 落地/坠落冲击低频
    playFall: function () {
      Sound.silenceWind();
      Sound.stopHyperPulse();
      if (muted) return;
      tone({ type: 'sine', f0: 120, f1: 28, dur: 0.42, vol: 0.52 });
      tone({ type: 'triangle', f0: 290, f1: 64, dur: 0.36, vol: 0.26 });
      noiseBurst({ filterType: 'lowpass', f0: 540, f1: 110, q: 1.2, dur: 0.34, vol: 0.24 });
    },

    // 10. 破纪录凯旋和弦
    playRecordNew: function () {
      if (muted) return;
      var arp = [523.25, 659.25, 783.99, 1046.5];
      for (var i = 0; i < arp.length; i++) {
        tone({ type: 'sine', f0: arp[i], f1: arp[i] * 1.008, dur: 0.26, delay: i * 0.06, vol: 0.2 });
      }
      // 凯旋英雄铜管主和弦收束
      brassNote(261.63, 0.58, 0.18, 0.13);
      brassNote(329.63, 0.58, 0.18, 0.11);
      brassNote(392.0, 0.62, 0.2, 0.12);
      brassNote(523.25, 0.65, 0.22, 0.12);
    },

    // 11. 轻触 UI 交互音
    playClick: function () {
      if (muted) return;
      tone({ type: 'sine', f0: 880, f1: 1240, dur: 0.045, attack: 0.003, vol: 0.12 });
    },

    // 12. 陨星俯冲大招音效：雷霆下潜俯冲 + 能量聚能和弦
    playDiveUltimate: function () {
      if (muted) return;
      tone({ type: 'sawtooth', f0: 360, f1: 52, dur: 0.45, vol: 0.32, lpf: 1600 });
      tone({ type: 'sine', f0: 190, f1: 38, dur: 0.48, vol: 0.48 });
      noiseBurst({ white: true, filterType: 'bandpass', f0: 2600, f1: 420, q: 1.5, dur: 0.42, vol: 0.28 });
      brassNote(523.25, 0.38, 0.02, 0.11);
      brassNote(783.99, 0.42, 0.06, 0.11);
    },

    // 13. 手部射丝包裹敌人音效：急速束缚网射出 + 缠绕拉紧
    playWebWrap: function () {
      if (muted) return;
      noiseBurst({ white: true, filterType: 'bandpass', f0: 1400, f1: 4600, q: 2.2, dur: 0.09, vol: 0.28 });
      tone({ type: 'triangle', f0: 640, f1: 1840, dur: 0.08, vol: 0.2 });
      tone({ type: 'sine', f0: 310, f1: 110, dur: 0.09, delay: 0.06, vol: 0.28 });
      tone({ type: 'sine', f0: 1174.66, f1: 1396.91, dur: 0.14, delay: 0.08, vol: 0.15 });
    },

    // 14. 触碰斥力障碍回撤音效：反向弹射低沉嗡鸣
    playHazardHit: function () {
      if (muted) return;
      tone({ type: 'sawtooth', f0: 260, f1: 68, dur: 0.28, vol: 0.28, lpf: 920 });
      tone({ type: 'sine', f0: 160, f1: 42, dur: 0.34, vol: 0.46 });
      noiseBurst({ filterType: 'bandpass', f0: 820, f1: 220, q: 1.5, dur: 0.22, vol: 0.26 });
    },

    // 15. 进入时空黑洞大招：宇宙共振滑音 + 跃迁和弦
    playBlackHole: function () {
      if (muted) return;
      tone({ type: 'sine', f0: 110, f1: 660, dur: 0.65, vol: 0.36 });
      tone({ type: 'triangle', f0: 220, f1: 1320, dur: 0.72, delay: 0.05, vol: 0.24 });
      noiseBurst({ white: true, filterType: 'bandpass', f0: 320, f1: 3800, q: 2.0, dur: 0.58, vol: 0.26 });
      brassNote(293.66, 0.55, 0.08, 0.12);
      brassNote(440.0, 0.58, 0.14, 0.11);
      brassNote(587.33, 0.62, 0.2, 0.12);
    },

    // 16. 里程碑突破号角（普通 / 超级万米里程碑）
    playMilestone: function (isSuper) {
      if (muted) return;
      var notes = isSuper ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [523.25, 659.25, 783.99];
      for (var i = 0; i < notes.length; i++) {
        tone({ type: 'triangle', f0: notes[i], f1: notes[i] * 1.01, dur: 0.28, delay: i * 0.055, vol: 0.2 });
      }
      if (isSuper) {
        brassNote(261.63, 0.65, 0.12, 0.14);
        brassNote(392.0, 0.68, 0.16, 0.13);
        brassNote(523.25, 0.72, 0.2, 0.13);
      }
    },

    // 17. 生命救援急拉回弹音
    playLifeRescue: function () {
      if (muted) return;
      tone({ type: 'triangle', f0: 220, f1: 880, dur: 0.26, vol: 0.3 });
      tone({ type: 'sine', f0: 440, f1: 1174.66, dur: 0.28, delay: 0.06, vol: 0.24 });
      noiseBurst({ white: true, filterType: 'bandpass', f0: 700, f1: 3200, q: 1.5, dur: 0.22, vol: 0.2 });
    }
  };

  App.Sound = Sound;
})(typeof window !== 'undefined' ? window : globalThis);
