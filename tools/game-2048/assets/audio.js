/**
 * audio.js
 * 2048 专业极简木质打击乐与和弦合成音效引擎 (零外部音频依赖，纯 Web Audio 合成)
 * 具备 iOS WebKit 硬件通电破冰与小红书容器 enableAudio 契约与立体声录屏分流
 */
(function(root) {
  "use strict";

  var ctx = null;
  var isMuted = false;
  var unlocked = false;
  var recDestNode = null;

  try {
    isMuted = localStorage.getItem("g2048_sound_muted") === "1";
  } catch(e) {}

  function getAudioContext() {
    if (!ctx) {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        try {
          ctx = new AudioCtx();
        } catch (_) {}
      }
    }
    return ctx;
  }

  // 深度唤醒硬件 DAC 与小红书容器通道
  function unlock() {
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}

    if (window.xhs && window.xhs.miniTool && typeof window.xhs.miniTool.enableAudio === "function") {
      try { window.xhs.miniTool.enableAudio(); } catch(e) {}
    }

    var ac = getAudioContext();
    if (!ac) return;

    if (ac.state === "suspended") {
      try { ac.resume(); } catch(e) {}
    }

    if (!unlocked) {
      try {
        var dummy = ac.createBuffer(1, 1, 22050);
        var src = ac.createBufferSource();
        src.buffer = dummy;
        src.connect(ac.destination);
        src.start(0);
        unlocked = true;
      } catch(e) {}
    }
  }

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    ["touchstart", "touchend", "touchmove", "click", "keydown", "mousedown"].forEach(function(evt) {
      window.addEventListener(evt, unlock, { once: false, passive: true });
    });
  }

  // 双路输出分流：同时输出到物理扬声器与录屏音频轨
  function routeOutput(node) {
    if (!node) return;
    var ac = getAudioContext();
    if (!ac) return;
    try {
      node.connect(ac.destination);
    } catch (_) {}
    if (recDestNode) {
      try {
        node.connect(recDestNode);
      } catch (_) {}
    }
  }

  function getRecordingAudioTrack() {
    try {
      var ac = getAudioContext();
      if (!ac || typeof ac.createMediaStreamDestination !== "function") return null;
      if (!recDestNode) {
        recDestNode = ac.createMediaStreamDestination();
      }
      var stream = recDestNode.stream;
      var tracks = stream && stream.getAudioTracks();
      return (tracks && tracks.length) ? tracks[0] : null;
    } catch (e) {
      return null;
    }
  }

  var Sound = {
    isMuted: function() {
      return isMuted;
    },
    setMute: function(muted) {
      isMuted = !!muted;
      try {
        localStorage.setItem("g2048_sound_muted", isMuted ? "1" : "0");
      } catch(e) {}
    },
    unlock: unlock,
    getRecordingAudioTrack: getRecordingAudioTrack,

    // 兼容接口：彻底杜绝任何多余的人声口播
    playVoice: function(key) {
      if (isMuted) return;
      if (key === "undo") {
        this.playUndo();
      } else if (key === "start") {
        this.playStart();
      } else if (key === "over") {
        this.playGameOver();
      }
    },

    // 滑动清脆木质短促音
    playSlide: function() {
      if (isMuted) return;
      unlock();
      var ac = getAudioContext();
      if (!ac) return;
      if (ac.state === "suspended") {
        try { ac.resume(); } catch(e) {}
      }

      try {
        var osc = ac.createOscillator();
        var gain = ac.createGain();
        osc.type = "sine";
        var t = ac.currentTime;
        osc.frequency.setValueAtTime(360, t);
        osc.frequency.exponentialRampToValueAtTime(520, t + 0.05);
        gain.gain.setValueAtTime(0.25, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        osc.connect(gain);
        routeOutput(gain);
        osc.start(t);
        osc.stop(t + 0.05);
      } catch(e) {}
    },

    // 撤回清脆回弹倒退音（纯正现代极简木质微泡回弹，绝无任何口播）
    playUndo: function() {
      if (isMuted) return;
      unlock();
      var ac = getAudioContext();
      if (!ac) return;
      if (ac.state === "suspended") {
        try { ac.resume(); } catch(e) {}
      }

      try {
        var osc = ac.createOscillator();
        var gain = ac.createGain();
        osc.type = "triangle";
        var t = ac.currentTime;
        osc.frequency.setValueAtTime(580, t);
        osc.frequency.exponentialRampToValueAtTime(320, t + 0.07);
        gain.gain.setValueAtTime(0.35, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
        osc.connect(gain);
        routeOutput(gain);
        osc.start(t);
        osc.stop(t + 0.07);
      } catch(e) {}
    },

    // 方块合并马林巴木质打击音 (音高根据数值提升，清澈温润)
    playMerge: function(val) {
      if (isMuted) return;
      unlock();
      var ac = getAudioContext();
      if (!ac) return;
      if (ac.state === "suspended") {
        try { ac.resume(); } catch(e) {}
      }

      try {
        var baseFreq = 349.23; // F4
        var pitchMap = {
          4: 392.00,   // G4
          8: 440.00,   // A4
          16: 493.88,  // B4
          32: 523.25,  // C5
          64: 587.33,  // D5
          128: 659.25, // E5
          256: 698.46, // F5
          512: 783.99, // G5
          1024: 880.00,// A5
          2048: 1046.50// C6
        };
        var freq = pitchMap[val] || (baseFreq * Math.min(val / 4, 3.5));
        var t = ac.currentTime;

        var osc1 = ac.createOscillator();
        var osc2 = ac.createOscillator();
        var gain = ac.createGain();

        osc1.type = "triangle";
        osc2.type = "sine";
        osc1.frequency.setValueAtTime(freq, t);
        osc2.frequency.setValueAtTime(freq * 2.01, t);

        gain.gain.setValueAtTime(0.45, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);

        osc1.connect(gain);
        osc2.connect(gain);
        routeOutput(gain);

        osc1.start(t);
        osc2.start(t);
        osc1.stop(t + 0.18);
        osc2.stop(t + 0.18);
      } catch(e) {}
    },

    // 开局/重置清脆双音提示
    playStart: function() {
      if (isMuted) return;
      unlock();
      var ac = getAudioContext();
      if (!ac) return;
      try {
        var t = ac.currentTime;
        [523.25, 659.25].forEach(function(freq, i) {
          var osc = ac.createOscillator();
          var gain = ac.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, t + i * 0.06);
          gain.gain.setValueAtTime(0.25, t + i * 0.06);
          gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.1);
          osc.connect(gain);
          routeOutput(gain);
          osc.start(t + i * 0.06);
          osc.stop(t + i * 0.06 + 0.1);
        });
      } catch(e) {}
    },

    // 棋盘满结束轻音
    playGameOver: function() {
      if (isMuted) return;
      unlock();
      var ac = getAudioContext();
      if (!ac) return;
      try {
        var t = ac.currentTime;
        [440.00, 349.23].forEach(function(freq, i) {
          var osc = ac.createOscillator();
          var gain = ac.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, t + i * 0.08);
          gain.gain.setValueAtTime(0.25, t + i * 0.08);
          gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.08 + 0.15);
          osc.connect(gain);
          routeOutput(gain);
          osc.start(t + i * 0.08);
          osc.stop(t + i * 0.08 + 0.15);
        });
      } catch(e) {}
    },

    // 达成 2048 华丽升阶清亮和弦
    playVictory: function() {
      if (isMuted) return;
      unlock();
      var ac = getAudioContext();
      if (!ac) return;
      if (ac.state === "suspended") {
        try { ac.resume(); } catch(e) {}
      }

      try {
        var notes = [523.25, 659.25, 783.99, 1046.50];
        notes.forEach(function(f, idx) {
          var t = ac.currentTime + idx * 0.08;
          var osc = ac.createOscillator();
          var gain = ac.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(f, t);
          gain.gain.setValueAtTime(0.38, t);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
          osc.connect(gain);
          routeOutput(gain);
          osc.start(t);
          osc.stop(t + 0.3);
        });
      } catch(e) {}
    }
  };

  root.Sound = Sound;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = Sound;
  }
})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : this));
