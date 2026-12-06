/**
 * audio.js
 * 《人类极限挑战》电影级 Web Audio 触感科技音效引擎
 * 采用双声道混合合成：重低音物理打击 + 晶体瞬态高频 + 电光多重泛音和弦
 * 具备四重音频破冰：enableAudio + audioSession.type=playback + 手势静音采样唤醒 + 扬声器/录屏双路分流
 */
(function(root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PeakAudio = factory();
  }
})(typeof self !== 'undefined' ? self : this, function() {
  "use strict";

  let audioCtx = null;
  let isMuted = false;
  let recDestNode = null;
  let isUnlocked = false;

  function initAudioContext() {
    if (!audioCtx && typeof window !== "undefined") {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        try {
          audioCtx = new AudioCtx();
        } catch (_) {}
      }
    }
    return audioCtx;
  }

  // 核心破冰：唤醒小红书容器通道与 iOS 底层硬件 DAC
  function unlock() {
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}

    if (typeof window !== "undefined" && window.xhs && window.xhs.miniTool) {
      try {
        if (typeof window.xhs.miniTool.enableAudio === "function") {
          window.xhs.miniTool.enableAudio();
        }
      } catch (_) {}
    }

    const ctx = initAudioContext();
    if (!ctx) return;

    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    if (!isUnlocked && ctx.state !== "closed") {
      isUnlocked = true;
      try {
        const dummy = ctx.createBufferSource();
        dummy.buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
        dummy.connect(ctx.destination);
        dummy.start(0);
      } catch (_) {}
    }
  }

  // 绑定全局手势监听，用户点触任意区域即刻破冰唤醒扬声器
  if (typeof document !== "undefined") {
    document.addEventListener("touchstart", unlock, { passive: true, capture: true });
    document.addEventListener("touchend", unlock, { passive: true, capture: true });
    document.addEventListener("click", unlock, { passive: true, capture: true });
  }

  function getAudioContext() {
    unlock();
    return audioCtx;
  }

  // 将音频节点同时输出给真机扬声器以及录屏音轨（双路独立，绝不互相串扰）
  function routeOutput(gainNode) {
    if (!gainNode || !audioCtx) return;
    try {
      gainNode.connect(audioCtx.destination);
    } catch (e) {
      console.warn("connect destination warn:", e);
    }
    if (recDestNode) {
      try {
        gainNode.connect(recDestNode);
      } catch (_) {}
    }
  }

  function getRecordingAudioTrack() {
    try {
      const ctx = getAudioContext();
      if (!ctx || typeof ctx.createMediaStreamDestination !== "function") return null;
      if (!recDestNode) {
        recDestNode = ctx.createMediaStreamDestination();
      }
      const stream = recDestNode.stream;
      const tracks = stream && stream.getAudioTracks();
      return (tracks && tracks.length) ? tracks[0] : null;
    } catch (e) {
      console.warn("getRecordingAudioTrack error:", e);
      return null;
    }
  }

  // 1. 高级机械轴触感打击音 (420Hz 清脆短脉冲 + 1400Hz 晶体金属瞬态)
  function playTap() {
    if (isMuted) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    // 分量 A: 中低音物理按压敲击 (420Hz -> 180Hz)
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = "sine";
    subOsc.frequency.setValueAtTime(420, t);
    subOsc.frequency.exponentialRampToValueAtTime(180, t + 0.05);
    subGain.gain.setValueAtTime(0.55, t);
    subGain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    subOsc.connect(subGain);
    routeOutput(subGain);
    subOsc.start(t);
    subOsc.stop(t + 0.05);

    // 分量 B: 晶体金属微咔 (1600Hz -> 800Hz)
    const clickOsc = ctx.createOscillator();
    const clickGain = ctx.createGain();
    clickOsc.type = "triangle";
    clickOsc.frequency.setValueAtTime(1600, t);
    clickOsc.frequency.exponentialRampToValueAtTime(800, t + 0.03);
    clickGain.gain.setValueAtTime(0.35, t);
    clickGain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    clickOsc.connect(clickGain);
    routeOutput(clickGain);
    clickOsc.start(t);
    clickOsc.stop(t + 0.03);
  }

  // 2. 专注凝视心跳准备双音 (低频双脉冲 "咚...咚...")
  function playReady() {
    if (isMuted) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    [0, 0.1].forEach((delay, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const st = t + delay;
      const vol = idx === 0 ? 0.45 : 0.35;

      osc.type = "triangle";
      osc.frequency.setValueAtTime(320, st);
      osc.frequency.exponentialRampToValueAtTime(140, st + 0.08);

      gain.gain.setValueAtTime(vol, st);
      gain.gain.exponentialRampToValueAtTime(0.001, st + 0.08);

      osc.connect(gain);
      routeOutput(gain);
      osc.start(st);
      osc.stop(st + 0.08);
    });
  }

  // 3. 绿光瞬发通电激发音 (三重电光科技和弦 1046Hz, 1318Hz, 1568Hz)
  function playGreen() {
    if (isMuted) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const freqs = [1046.5, 1318.5, 1567.98]; // C6, E6, G6
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.25, t + 0.12);

      gain.gain.setValueAtTime(0.35 / (idx + 1), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

      osc.connect(gain);
      routeOutput(gain);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  // 4. 抢跑与失误阻尼音
  function playWarning() {
    if (isMuted) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(260, t);
    osc.frequency.setValueAtTime(180, t + 0.1);

    gain.gain.setValueAtTime(0.4, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

    osc.connect(gain);
    routeOutput(gain);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  // 5. 突破纪录未来科技升级和弦 (C5 -> E5 -> G5 -> B5 -> C6)
  function playWin() {
    if (isMuted) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const freqs = [523.25, 659.25, 783.99, 987.77, 1046.50];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const st = t + idx * 0.07;

      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, st);

      gain.gain.setValueAtTime(0.35, st);
      gain.gain.exponentialRampToValueAtTime(0.001, st + 0.35);

      osc.connect(gain);
      routeOutput(gain);
      osc.start(st);
      osc.stop(st + 0.35);
    });
  }

  // 6. 相机截屏快门机械咔嚓音
  function playShutter() {
    if (isMuted) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    // 第一声微小预咔
    const click1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    click1.type = "sine";
    click1.frequency.setValueAtTime(900, t);
    gain1.gain.setValueAtTime(0.3, t);
    gain1.gain.exponentialRampToValueAtTime(0.001, t + 0.02);
    click1.connect(gain1);
    routeOutput(gain1);
    click1.start(t);
    click1.stop(t + 0.02);

    // 第二声主快门合拢
    const click2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    click2.type = "triangle";
    click2.frequency.setValueAtTime(400, t + 0.035);
    gain2.gain.setValueAtTime(0.38, t + 0.035);
    gain2.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    click2.connect(gain2);
    routeOutput(gain2);
    click2.start(t + 0.035);
    click2.stop(t + 0.09);
  }

  function playTick(isLast) {
    if (isMuted) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(isLast ? 1320 : 880, t);

    gain.gain.setValueAtTime(0.28, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);

    osc.connect(gain);
    routeOutput(gain);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  function toggleMute() {
    isMuted = !isMuted;
    return isMuted;
  }

  return {
    playTap: playTap,
    playReady: playReady,
    playGreen: playGreen,
    playWarning: playWarning,
    playWin: playWin,
    playShutter: playShutter,
    playTick: playTick,
    toggleMute: toggleMute,
    unlock: unlock,
    getAudioContext: getAudioContext,
    getRecordingAudioTrack: getRecordingAudioTrack,
    isMuted: () => isMuted
  };
});
