/* ---------- 全局异常上屏 ---------- */
(function () {
  var box = document.getElementById('fatal');
  function showFatal(msg) {
    try {
      box.textContent = '出错了：' + msg + '（可点右上角【重开】再试）';
      box.className = 'show';
    } catch (e) {}
  }
  window.addEventListener('error', function (e) {
    var t = e && e.target;
    /* 音视频/img 的加载 error 会冒到这里，但那是媒体事件不是代码崩了，别吓玩家 */
    if (t && t !== window && /^(AUDIO|VIDEO|IMG|LINK|SOURCE)$/.test(t.tagName || '')) return;
    if (!(e && (e.message || (t && t.tagName === 'SCRIPT')))) return;
    if (t && t.tagName === 'SCRIPT') {
      window.__LOADERR = (window.__LOADERR || '') + ' ' + String(t.src || '').split('/').pop();
      showFatal('引擎文件没取到：' + String(t.src || '').split('/').pop());
      return;
    }
    showFatal(e && e.message ? e.message : String(e));
  }, true);
  window.addEventListener('unhandledrejection', function (e) {
    var r = e && e.reason;
    /* 播放器的 AbortError/NotAllowedError 属于预期内的自动播放拦截，不上屏 */
    if (!r) return;
    var name = r.name || '';
    if (/^(NotAllowedError|AbortError|NotSupportedError|InvalidStateError|PlaybackError)$/.test(name)) return;
    if (!r.message) return;
    showFatal(r.message);
  });
  window.__showFatal = showFatal;
})();

/* ---------- 引擎全局开关（引擎脚本硬依赖） ---------- */
window.GAME_SOUND_ENABLED = true;
var GAME_SOUND_ENABLED = true;

/* ---------- 页面元素 ---------- */
var canvasEl = document.getElementById('canvas');
var stageEl = document.getElementById('stage');
var boardEl = document.getElementById('board');
var splashEl = document.getElementById('splash');
var startBtn = document.getElementById('start-btn');
var noteEl = document.getElementById('load-note');
var stepsEl = document.getElementById('steps');
var diagEl = document.getElementById('diag');
var hintEl = document.getElementById('hint');
var launchEl = document.getElementById('launch');
var chargeEl = document.getElementById('charge');
var launchLabel = document.getElementById('launch-label');
var scoreEl = document.getElementById('score');
var bestEl = document.getElementById('best');
var nickEl = document.getElementById('nick');
var avatarEl = document.getElementById('avatar');
var rankBtn = document.getElementById('btn-rank');
var restartBtn = document.getElementById('btn-restart');
var soundBtn = document.getElementById('btn-sound');
var overSheet = document.getElementById('over-sheet');
var overScoreEl = document.getElementById('over-score');
var overBestEl = document.getElementById('over-best');
var overShown = false;
var rankSheet = document.getElementById('rank-sheet');
var rankList = document.getElementById('rank-list');
var rankClose = document.getElementById('rank-close');
var rankSub = document.getElementById('rank-sub');

var engineReady = false;
var bootStage = 'idle';
var diagRunning = false;
var soundOn = true;
var canvasLocked = false;

function setHint(t) { if (hintEl) hintEl.textContent = t; }
function setNote(t, isErr) {
  if (!noteEl) return;
  noteEl.textContent = t;
  noteEl.className = isErr ? 'err' : '';
}

/* ---------- 台面裁切：只留左侧游戏区域（去掉顶部菜单条与右侧信息板） ---------- */
var STAGE_STRETCH = 1.10;
var CROP_TOP = 0.06;    /* 顶部 Game/Options/Help 菜单条高度占比 */
var CROP_RIGHT = 0.576; /* 右侧 Space Cadet 信息板左边界占比 */

/* 引擎按 canvas 的 CSS 尺寸定内部分辨率，必须先把 600×416 给它，
   否则会拿到错误的宽高比，台面被拉扁、裁切框也会歪 */
var NATIVE_W = 600, NATIVE_H = 416;

function seatCanvasBeforeBoot() {
  try {
    canvasEl.width = NATIVE_W;
    canvasEl.height = NATIVE_H;
    canvasEl.style.left = '0px';
    canvasEl.style.top = '0px';
    canvasEl.style.width = NATIVE_W + 'px';
    canvasEl.style.height = NATIVE_H + 'px';
  } catch (e) {}
}

function fitLayout() {
  if (!stageEl || !boardEl || !canvasEl) return;
  if (!canvasLocked && !engineReady) return;
  var w = canvasEl.width, h = canvasEl.height;
  if (!w || !h) return;
  var cropW = w * CROP_RIGHT;
  var cropH = h * (1 - CROP_TOP);
  var availW = stageEl.clientWidth - 14;
  var availH = stageEl.clientHeight - 8;
  if (availW <= 0 || availH <= 0) return;
  var k = Math.min(availW / cropW, availH / cropH);
  if (!(k > 0)) return;
  /* 台面本来只有 250×282 的比例，宽度占满屏幕后上下会留白；
     这里按 STAGE_STRETCH 轻微纵向拉伸，让画面更撑满（1.0 = 不拉伸） */
  var ky = k * STAGE_STRETCH;
  boardEl.style.width = Math.round(cropW * k) + 'px';
  boardEl.style.height = Math.round(cropH * ky) + 'px';
  canvasEl.style.width = Math.round(w * k) + 'px';
  canvasEl.style.height = Math.round(h * ky) + 'px';
  canvasEl.style.left = '0px';
  canvasEl.style.top = Math.round(-h * CROP_TOP * ky) + 'px';
}

/* 冻结 canvas 缓冲区尺寸：真机上尺寸一变 SDL 会重设 canvas.width 把画面清空 */
function lockCanvasSurface() {
  if (!canvasEl || canvasLocked) return;
  var w = canvasEl.width, h = canvasEl.height;
  if (!w || !h) return;
  canvasLocked = true;
  try {
    Object.defineProperty(canvasEl, 'width', { get: function () { return w; }, set: function () {}, configurable: false });
    Object.defineProperty(canvasEl, 'height', { get: function () { return h; }, set: function () {}, configurable: false });
  } catch (e) {}
}

/* ---------- Emscripten Module 配置（纯 JS 内核注入点） ---------- */
var Module = {
  preRun: [],
  postRun: [function () {
    engineReady = true;
    window.__BOOT_STAGE = 'ready';
    if (startBtn) { startBtn.disabled = false; startBtn.innerHTML = '开始游戏'; }
    setHint('点【开始游戏】进台面 · 按住【发射】蓄力，松手发球');
    try { enablePlatformAudio(); } catch (e) {}
    try { canvasEl.focus(); } catch (e) {}
    lockCanvasSurface();
    fitLayout();
  }],
  print: function (text) { if (window.console && console.log) console.log(text); },
  printErr: function (text) { if (window.console && console.warn) console.warn(text); },
  canvas: canvasEl,
  setStatus: function () {},
  totalDependencies: 0,
  monitorRunDependencies: function () {},
  instantiateWasm: function (imports, receiveInstance) {
    try {
      var exportsObj = window.__PINBALL_ASM_FACTORY(imports);
      receiveInstance({ exports: exportsObj }, null);
      return exportsObj;
    } catch (err) {
      setNote('引擎初始化失败：' + (err && err.message ? err.message : err), true);
      if (window.__showFatal) window.__showFatal(err && err.message ? err.message : err);
      return false;
    }
  }
};

/* ---------- 自带音频：引擎的 SDL 音频线程在这份构建里没编进来（永远零采样），
   所以背景音乐和音效由页面用「纯 JS 同步合成 Base64 WAV (<audio>) + WebAudio」双通道驱动，
   兼容 iOS 物理静音拨片、WKWebView 跨进程沙盒与无 Blob 权限环境 ---------- */
var audioCtx = null, masterGain = null, musicGain = null, sfxGain = null;
var musicTimer = null, musicNext = 0, musicStep = 0;
var wavUrl = null, fallbackEl = null, audioProbed = false, fallbackOn = false;
var fallbackLastTime = 0, fallbackAdvancing = false;
var sfxWavs = { flip: null, launch: null, score: null, over: null };
var sfxPool = [];
var SFX_POOL_SIZE = 5;
var sfxPoolIdx = 0;

/* 太空军校生的背景乐：A 小调四和弦缓慢铺底 + 轻巧琶音，单音合成、可无限循环 */
var CHORDS = [
  [57, 60, 64], /* Am */
  [53, 57, 60], /* F  */
  [48, 52, 55], /* C  */
  [55, 59, 62]  /* G  */
];
var ARP = [0, 2, 1, 2, 0, 2, 1, 2];
var STEP_SEC = 0.42;

function midiToFreq(m) { return 440 * Math.pow(2, (m - 69) / 12); }

/* 纯 JS 同步把 Float32 采样数组编码成 data:audio/wav;base64,...
   彻底规避 iOS WKWebView 跨进程沙盒中 <audio src="blob:..."> 报 MEDIA_ERR_SRC_NOT_SUPPORTED
   以及 OfflineAudioContext.then() 异步切 src 丢失用户手势调用栈的问题 */
function pcmToWavDataUri(samples, sr) {
  var n = samples.length;
  var bytes = 44 + n * 2;
  var u8 = new Uint8Array(bytes);
  var v = new DataView(u8.buffer);
  function ws(off, str) { for (var q = 0; q < str.length; q++) u8[off + q] = str.charCodeAt(q); }
  ws(0, 'RIFF'); v.setUint32(4, bytes - 8, true); ws(8, 'WAVE');
  ws(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  ws(36, 'data'); v.setUint32(40, n * 2, true);
  for (var i = 0; i < n; i++) {
    var s = samples[i];
    if (s > 1) s = 1; else if (s < -1) s = -1;
    v.setInt16(44 + i * 2, s < 0 ? (s * 0x8000) | 0 : (s * 0x7FFF) | 0, true);
  }
  var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var out = [];
  var chunk = '';
  for (var j = 0; j < bytes; j += 3) {
    var b0 = u8[j], b1 = j + 1 < bytes ? u8[j + 1] : 0, b2 = j + 2 < bytes ? u8[j + 2] : 0;
    var trip = (b0 << 16) | (b1 << 8) | b2;
    chunk += chars[(trip >> 18) & 63] + chars[(trip >> 12) & 63] +
             (j + 1 < bytes ? chars[(trip >> 6) & 63] : '=') +
             (j + 2 < bytes ? chars[trip & 63] : '=');
    if (chunk.length >= 16384) { out.push(chunk); chunk = ''; }
  }
  if (chunk) out.push(chunk);
  return 'data:audio/wav;base64,' + out.join('');
}

function mixSynthNote(buf, sr, freq, startAt, dur, type, peak) {
  var i0 = Math.max(0, Math.floor(startAt * sr));
  var i1 = Math.min(buf.length, Math.floor((startAt + dur) * sr));
  var attack = Math.min(0.10, dur / 3);
  var iAtk = Math.max(1, Math.floor(attack * sr));
  var total = Math.max(1, i1 - i0);
  var twoPiF = 2 * Math.PI * freq / sr;
  for (var i = i0; i < i1; i++) {
    var k = i - i0;
    var env = k < iAtk ? peak * (k / iAtk) : peak * Math.pow(0.001, (k - iAtk) / Math.max(1, total - iAtk));
    var phase = (k * freq / sr) % 1;
    var w;
    if (type === 'triangle') {
      w = 1 - 4 * Math.abs(Math.round(phase - 0.25) - (phase - 0.25));
    } else if (type === 'sawtooth') {
      w = 2 * (phase - Math.floor(phase + 0.5));
    } else if (type === 'square') {
      w = phase < 0.5 ? 1 : -1;
    } else {
      w = Math.sin(k * twoPiF);
    }
    buf[i] += w * env;
  }
}

/* 同步构建主音乐与 4 个音效的 Base64 WAV（耗时约 4ms，首帧前即就绪） */
function b64ToBytes(b64) {
  var str = atob(b64), n = str.length, u8 = new Uint8Array(n);
  for (var i = 0; i < n; i++) u8[i] = str.charCodeAt(i);
  return u8;
}
function blobUrlFromB64(b64, mime) {
  try { return URL.createObjectURL(new Blob([b64ToBytes(b64)], { type: mime })); } catch (e) { return null; }
}
function buildMusicWav() {
  if (wavUrl) return wavUrl;
  /* 音频以 base64 放在 assets/audio-data.js 里（平台只允许 js 类型文件），
     <audio> 走 blob，WebAudio 走 decodeAudioData，两条路各自独立 */
  wavUrl = blobUrlFromB64(window.__BGM_B64 || '', 'audio/wav') || SILENT_WAV;
  var SFX = window.__SFX_B64 || {};
  sfxWavs.flip = blobUrlFromB64(SFX.flip || '', 'audio/wav');
  sfxWavs.launch = blobUrlFromB64(SFX.launch || '', 'audio/wav');
  sfxWavs.score = blobUrlFromB64(SFX.score || '', 'audio/wav');
  sfxWavs.over = blobUrlFromB64(SFX.over || '', 'audio/wav');
  return wavUrl;
}

/* 1 采样的静默 WAV 兜底常量 */
var SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=';
buildMusicWav();

function createInlineAudioEl(loop) {
  var el = document.createElement('audio');
  el.loop = !!loop;
  el.volume = 1.0;
  el.muted = false;
  el.preload = 'auto';
  el.setAttribute('playsinline', 'true');
  el.setAttribute('webkit-playsinline', 'true');
  el.setAttribute('x5-audio-playsinline', 'true');
  el.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;';
  try { (document.body || document.documentElement).appendChild(el); } catch (e) {}
  return el;
}

function playSfxWav(uri) {
  if (!soundOn || !uri) return;
  try {
    if (sfxPool.length < SFX_POOL_SIZE) {
      sfxPool.push(createInlineAudioEl(false));
    }
    var el = sfxPool[sfxPoolIdx % sfxPool.length];
    sfxPoolIdx++;
    if (el.src !== uri) el.src = uri;
    try { el.currentTime = 0; } catch (e) {}
    var p = el.play();
    if (p && p['catch']) p['catch'](function () {});
    else if (p && p.then) p.then(null, function () {});
  } catch (e) {}
}

/* 平台侧音频提权与静音拨片穿透（iOS 16.4+ navigator.audioSession + 小红书/微信宿主桥接） */
function enablePlatformAudio() {
  try {
    if (navigator.audioSession && navigator.audioSession.type !== 'playback') {
      navigator.audioSession.type = 'playback';
    }
  } catch (e) {}
  try { if (window.xhsBridge && typeof window.xhsBridge.enableAudio === 'function') window.xhsBridge.enableAudio(); } catch (e) {}
  try { if (window.xhs && window.xhs.miniTool && typeof window.xhs.miniTool.enableAudio === 'function') window.xhs.miniTool.enableAudio(); } catch (e) {}
  try { if (window.xhs && typeof window.xhs.setInnerAudioOption === 'function') window.xhs.setInnerAudioOption({ obeyMuteSwitch: false, mixWithOther: true }); } catch (e) {}
  try { if (window.wx && typeof window.wx.setInnerAudioOption === 'function') window.wx.setInnerAudioOption({ obeyMuteSwitch: false, mixWithOther: true }); } catch (e) {}
  /* 断开引擎 SDL 自带的零采样 ScriptProcessor，避免其在 iOS WKWebView 抢占硬件音频会话 */
  try {
    if (window.Module && Module.SDL2 && Module.SDL2.audioContext && Module.SDL2.audioContext !== audioCtx) {
      if (Module.SDL2.audio && Module.SDL2.audio.scriptProcessorNode) {
        Module.SDL2.audio.scriptProcessorNode.disconnect();
      }
      if (Module.SDL2.audioContext.state === 'running') {
        Module.SDL2.audioContext.suspend();
      }
    }
  } catch (e) {}
}

function syncDualChannelGain() {
  if (!musicGain || !audioCtx) return;
  try {
    /* 若 <audio> 播放器通道确认正在走字播放，则把 WebAudio 的音乐增益压到极低，防止双音轨叠音；
       若 <audio> 在沙盒内被拦截或未推进，则 WebAudio 保持满音量输出背景乐 */
    var target = (fallbackAdvancing && fallbackEl && !fallbackEl.paused) ? 0.0001 : 0.32;
    musicGain.gain.setValueAtTime(target, audioCtx.currentTime);
  } catch (e) {}
}

function ensureAudio() {
  try {
    enablePlatformAudio();
    var AC = window.AudioContext || window.webkitAudioContext;
    if (AC && !audioCtx) {
      audioCtx = new AC();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = soundOn ? 1.0 : 0;
      masterGain.connect(audioCtx.destination);
      musicGain = audioCtx.createGain();
      musicGain.gain.value = 0.32;
      musicGain.connect(masterGain);
      sfxGain = audioCtx.createGain();
      sfxGain.gain.value = 0.90;
      sfxGain.connect(masterGain);
    }
    if (audioCtx && soundOn) {
      /* 每次手势若 AudioContext 还没处于 running（含 suspended 或 iOS 特有的 interrupted），
         都在当前手势栈内打一发 1 采样静音源并调 resume() 唤醒底层 AudioUnit */
      if (audioCtx.state !== 'running') {
        try {
          var dummy = audioCtx.createBufferSource();
          dummy.buffer = audioCtx.createBuffer(1, 1, 22050);
          dummy.connect(audioCtx.destination);
          dummy.start(0);
        } catch (e) {}
        try {
          var pr = audioCtx.resume();
          if (pr && pr.then) pr.then(function () { startMusic(); syncDualChannelGain(); });
        } catch (e) {}
      }
      startMusic();
      syncDualChannelGain();
    }
  } catch (e) {}
}

function tone(freq, startAt, dur, type, peak, dest) {
  if (!audioCtx) return;
  var o = audioCtx.createOscillator();
  var g = audioCtx.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freq, startAt);
  g.gain.setValueAtTime(0.0001, startAt);
  g.gain.exponentialRampToValueAtTime(peak || 0.2, startAt + Math.min(0.12, dur / 3));
  g.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);
  o.connect(g);
  g.connect(dest || sfxGain);
  o.start(startAt);
  o.stop(startAt + dur + 0.02);
}

function noiseBurst(startAt, dur, peak) {
  if (!audioCtx) return;
  var buf = audioCtx.createBuffer(1, Math.ceil(audioCtx.sampleRate * dur), audioCtx.sampleRate);
  var d = buf.getChannelData(0);
  for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  var src = audioCtx.createBufferSource();
  var g = audioCtx.createGain();
  var lp = audioCtx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2200;
  g.gain.value = peak || 0.18;
  src.buffer = buf;
  src.connect(lp); lp.connect(g); g.connect(sfxGain);
  src.start(startAt);
}

function scheduleStep(i, at) {
  var chord = CHORDS[Math.floor(i / 16) % CHORDS.length];
  var k = i % 8;
  /* 琶音 */
  var note = chord[ARP[k]] + (k >= 4 ? 12 : 0);
  tone(midiToFreq(note), at, 0.34, 'triangle', 0.42, musicGain);
  /* 每 16 步换和弦时补一层柔和铺底 */
  if (i % 16 === 0) {
    for (var c = 0; c < chord.length; c++) {
      tone(midiToFreq(chord[c] - 12), at, 3.4, 'sine', 0.24, musicGain);
    }
    tone(midiToFreq(chord[0] + 12), at, 3.0, 'sine', 0.15, musicGain);
  }
  /* 低音脉冲 */
  if (i % 4 === 0) tone(midiToFreq(chord[0] - 12), at, 0.5, 'sawtooth', 0.24, musicGain);
}

var bgmBuffer = null, bgmSource = null, bgmLoading = false;
function loadBgmBuffer(cb) {
  if (bgmBuffer || !audioCtx) { cb(); return; }
  if (bgmLoading) return;
  bgmLoading = true;
  try {
    var bytes = b64ToBytes(window.__BGM_B64 || '');
    audioCtx.decodeAudioData(bytes.buffer, function (buf) {
      bgmBuffer = buf; bgmLoading = false; cb();
    }, function () { bgmLoading = false; cb(); });
  } catch (e) { bgmLoading = false; cb(); }
}
function startMusic() {
  if (!audioCtx || !soundOn || bgmSource) return;
  loadBgmBuffer(function () {
    if (!audioCtx || !soundOn || bgmSource) return;
    if (bgmBuffer) {
      try {
        bgmSource = audioCtx.createBufferSource();
        bgmSource.buffer = bgmBuffer;
        bgmSource.loop = true;
        bgmSource.connect(musicGain);
        bgmSource.start(0);
        syncDualChannelGain();
        return;
      } catch (e) { bgmSource = null; }
    }
    startSynthMusic();
  });
}
function startSynthMusic() {
  if (!audioCtx || musicTimer) return;
  musicNext = audioCtx.currentTime + 0.06;
  musicStep = 0;
  musicTimer = setInterval(function () {
    if (!audioCtx || !soundOn) return;
    if (audioCtx.state !== 'running') return;
    syncDualChannelGain();
    var now = audioCtx.currentTime;
    if (musicNext < now) musicNext = now + 0.02;
    while (musicNext < now + 0.9) {
      scheduleStep(musicStep, musicNext);
      musicNext += STEP_SEC;
      musicStep++;
    }
  }, 160);
}

function stopMusic() {
  if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  if (bgmSource) { try { bgmSource.stop(0); } catch (e) {} try { bgmSource.disconnect(); } catch (e) {} bgmSource = null; }
}

/* 音效：WebAudio 实时合成 + <audio> Base64 WAV 双保险 */
function sfxFlip() {
  if (!soundOn) return;
  if (audioCtx && audioCtx.state === 'running') {
    noiseBurst(audioCtx.currentTime, 0.06, 0.14);
    tone(520, audioCtx.currentTime, 0.05, 'square', 0.05, sfxGain);
  }
  playSfxWav(sfxWavs.flip);
}
function sfxLaunch(power) {
  if (!soundOn) return;
  if (audioCtx && audioCtx.state === 'running') {
    var t = audioCtx.currentTime;
    var o = audioCtx.createOscillator();
    var g = audioCtx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(760 + 500 * (power || 1), t + 0.34);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.40);
    o.connect(g); g.connect(sfxGain);
    o.start(t); o.stop(t + 0.42);
  }
  playSfxWav(sfxWavs.launch);
}
function sfxScore() {
  if (!soundOn) return;
  if (audioCtx && audioCtx.state === 'running') {
    var t = audioCtx.currentTime;
    tone(1046, t, 0.09, 'square', 0.10, sfxGain);
    tone(1568, t + 0.07, 0.14, 'square', 0.08, sfxGain);
  } else {
    playSfxWav(sfxWavs.score);
  }
}
var lastBlip = 0;
function sfxScoreThrottled() {
  var now = Date.now();
  if (now - lastBlip < 350) return;
  lastBlip = now;
  sfxScore();
}
function sfxGameOver() {
  if (!soundOn) return;
  if (audioCtx && audioCtx.state === 'running') {
    var t = audioCtx.currentTime;
    tone(660, t, 0.22, 'triangle', 0.12, sfxGain);
    tone(440, t + 0.22, 0.30, 'triangle', 0.10, sfxGain);
    tone(330, t + 0.48, 0.42, 'triangle', 0.08, sfxGain);
  }
  playSfxWav(sfxWavs.over);
}

function startFallbackMusic() {
  if (!soundOn) return;
  try {
    if (!wavUrl) buildMusicWav();
    if (!fallbackEl) {
      fallbackEl = createInlineAudioEl(true);
      fallbackEl.src = wavUrl || SILENT_WAV;
      try { fallbackEl.volume = 0.42; } catch (e) {}
      fallbackEl.addEventListener('timeupdate', function () {
        if (fallbackEl.currentTime > 0.05 && fallbackEl.currentTime !== fallbackLastTime) {
          fallbackLastTime = fallbackEl.currentTime;
          fallbackAdvancing = true;
          syncDualChannelGain();
        }
      });
      fallbackEl.addEventListener('pause', function () {
        fallbackAdvancing = false;
        syncDualChannelGain();
      });
      fallbackEl.addEventListener('error', function () {
        fallbackAdvancing = false;
        syncDualChannelGain();
      });
    } else if (wavUrl && fallbackEl.src !== wavUrl) {
      fallbackEl.src = wavUrl;
    }
    fallbackOn = true;
    if (fallbackEl.paused) {
      var p2 = fallbackEl.play();
      if (p2 && p2.then) {
        p2.then(function () {
          syncDualChannelGain();
        })['catch'](function () {
          fallbackAdvancing = false;
          syncDualChannelGain();
        });
      }
    }
  } catch (e) {}
}

function stopFallbackMusic() {
  fallbackAdvancing = false;
  try { if (fallbackEl) fallbackEl.pause(); } catch (e) {}
}

/* ---------- 音频解锁：必须在真实用户手势捕获阶段同步触发 ---------- */
function unlockAudio() {
  if (!soundOn) return;
  enablePlatformAudio();
  ensureAudio();
  startFallbackMusic();
}

/* 使用 capture: true 在捕获阶段第一时间拦截所有触摸/点击/抬手事件，
   防止业务按钮上的 e.preventDefault() 吞掉 iOS WKWebView 必需的 touchend/click 激活手势 */
['touchstart', 'touchend', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'keydown'].forEach(function (evt) {
  window.addEventListener(evt, unlockAudio, true);
  document.addEventListener(evt, unlockAudio, true);
});

/* 看门狗：仅在用户手势已创建过 audioCtx 后辅助维持状态，绝不在无手势时提前 new AudioContext */
setInterval(function () {
  if (!soundOn) return;
  try {
    if (fallbackEl && !fallbackEl.paused && fallbackEl.currentTime > 0.05) {
      fallbackAdvancing = true;
    } else {
      fallbackAdvancing = false;
    }
    if (!audioCtx) return;
    syncDualChannelGain();
    if (audioCtx.state === 'running' && !musicTimer) {
      startMusic();
    }
  } catch (e) {}
}, 1000);

function probeAudio() { audioProbed = true; }

/* ---------- 键盘/触摸统一分发 ---------- */
/* 沙盒/真机里 iframe 往往没有 DOM 焦点，SDL 会把窗口判为未激活而不吃键；
   每次发键前补一次 focus 事件，让引擎认为窗口在前台。 */
function synthFocus() {
  try {
    if (canvasEl) canvasEl.focus();
    window.focus();
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('focus'));
  } catch (e) {}
}

function rawKeyDispatch(type, keyCode) {
  var used = 0;
  /* 兜底：直接调用引擎内部注册的键盘回调（绕过 DOM 事件分发，真机/沙盒里更稳） */
  try {
    if (!window.JSEvents || !JSEvents.eventHandlers) return;
    var ev = {
      type: type, keyCode: keyCode, which: keyCode, charCode: 0, location: 0,
      ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, repeat: false,
      timeStamp: (window.performance && performance.now) ? performance.now() : Date.now(),
      target: canvasEl, preventDefault: function () {}, stopPropagation: function () {}
    };
    for (var i = 0; i < JSEvents.eventHandlers.length; i++) {
      var h = JSEvents.eventHandlers[i];
      if (h && h.eventTypeString === type && typeof h.handlerFunc === 'function') { h.handlerFunc(ev); used++ }
    }
    return used;
  } catch (e) { return 0 }
}

function sendKey(keyName, codeStr, keyCode, isDown) {
  var type = isDown ? 'keydown' : 'keyup';
  var init = {
    key: keyName, code: codeStr, keyCode: keyCode, which: keyCode,
    charCode: 0, bubbles: true, cancelable: true, view: window
  };
  synthFocus();
  /* 引擎内部回调能直接吃到就用它（真机 WKWebView 里 DOM 键盘事件经常被过滤），否则退回 DOM */
  if (rawKeyDispatch(type, keyCode) > 0) return;
  try {
    canvasEl.dispatchEvent(new KeyboardEvent(type, init));
  } catch (e) {
    var ev = document.createEvent('Event');
    ev.initEvent(type, true, true);
    ev.key = keyName; ev.code = codeStr; ev.keyCode = keyCode; ev.which = keyCode;
    canvasEl.dispatchEvent(ev);
  }
}

/* 引擎原生接受鼠标：点台面底部能把弹珠放出去。键盘不通时用它兜底 */
function pokeTable(phase) {
  try {
    if (!canvasEl) return;
    var r = canvasEl.getBoundingClientRect();
    var x = r.left + r.width * 0.66, y = r.top + r.height * 0.93;
    var type = phase === 'down' ? 'mousedown' : 'mouseup';
    var ev = new MouseEvent(type, {
      clientX: x, clientY: y, bubbles: true, cancelable: true, view: window,
      button: 0, buttons: phase === 'down' ? 1 : 0
    });
    canvasEl.dispatchEvent(ev);
  } catch (e) {}
}

function vibrate(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

/* ---------- 按住型按键：按住期间脉冲重发，防丢键 ---------- */
function bindHold(el, onDown, onRepeat, onUp) {
  if (!el) return;
  var active = false;
  var repeater = null;

  function press(e) {
    if (e && e.cancelable !== false && e.preventDefault) e.preventDefault();
    if (active) return;
    active = true;
    el.classList.add('pressing');
    vibrate(8);
    unlockAudio();
    if (onDown) onDown();
    if (repeater) { clearInterval(repeater); repeater = null; }
    if (onRepeat) repeater = setInterval(onRepeat, 120);
  }
  function release(e) {
    if (e && e.preventDefault) e.preventDefault();
    unlockAudio();
    if (!active) return;
    active = false;
    el.classList.remove('pressing');
    if (repeater) { clearInterval(repeater); repeater = null; }
    if (onUp) onUp();
  }

  el.addEventListener('pointerdown', press);
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('pointerleave', release);
  el.addEventListener('touchstart', press, { passive: false });
  el.addEventListener('touchend', release, { passive: false });
  el.addEventListener('touchcancel', release, { passive: false });
  el.addEventListener('mousedown', press);
  el.addEventListener('mouseup', release);
  window.addEventListener('blur', function () { if (active) release(); });
}

/* 左右半屏挡板 */
bindHold(document.getElementById('zone-left'),
  function () { sendKey('z', 'KeyZ', 90, true); sfxFlip(); },
  function () { sendKey('z', 'KeyZ', 90, true); },
  function () { sendKey('z', 'KeyZ', 90, false); });
bindHold(document.getElementById('zone-right'),
  function () { sendKey('/', 'Slash', 191, true); sfxFlip(); },
  function () { sendKey('/', 'Slash', 191, true); },
  function () { sendKey('/', 'Slash', 191, false); });

/* 发射：按住蓄力；轻点也自动蓄满再发射 */
var LAUNCH_FULL_MS = 4000;
var autoStarted = false;
var launchDown = false, launchT0 = 0, launchPulse = null, launchRaf = null;

function paintCharge(p) {
  if (p > 1) p = 1;
  if (chargeEl) chargeEl.style.width = Math.round(p * 100) + '%';
}
function chargeTick() {
  var p = (Date.now() - launchT0) / LAUNCH_FULL_MS;
  paintCharge(p);
  if (p < 1) launchRaf = requestAnimationFrame(chargeTick);
}
/* 按住发射时的摩托式蓄力声：
   走 <audio> playback 通道（和背景乐同一条路，真机才听得到），
   按住期间用 playbackRate 从 0.6 拉到 2.2，音调随弹簧下压一起变高 */
var revEl = null, revRamp = null;
function ensureRevEl() {
  if (revEl) return revEl;
  try {
    var url = blobUrlFromB64(window.__CHARGE_B64 || '', 'audio/wav');
    if (!url) return null;
    revEl = createInlineAudioEl(true);
    revEl.src = url;
    revEl.loop = true;
    revEl.volume = 0.85;
    revEl.addEventListener('error', function () {});
  } catch (e) { revEl = null; }
  return revEl;
}
function startChargeSound() {
  if (!soundOn) return;
  var el = ensureRevEl();
  if (!el) return;
  try {
    el.playbackRate = 0.62;
    var started = el.play();
    if (started && started['catch']) started['catch'](function () {});
  } catch (e) {}
  if (revRamp) clearInterval(revRamp);
  var t0 = Date.now();
  revRamp = setInterval(function () {
    var k = Math.min(1, (Date.now() - t0) / LAUNCH_FULL_MS);
    try { el.playbackRate = 0.62 + 1.55 * k; } catch (e) {}
    if (k >= 1 && revRamp) { clearInterval(revRamp); revRamp = null; }
  }, 80);
}
function stopChargeSound() {
  if (revRamp) { clearInterval(revRamp); revRamp = null; }
  if (!revEl) return;
  try { revEl.pause(); revEl.currentTime = 0; } catch (e) {}
}

/* ---------- 暂停 ---------- */
var paused = false;
var pauseSheetEl = document.getElementById('pause-sheet');
var pauseBtn2 = document.getElementById('btn-pause');
var pauseGoBtn = document.getElementById('pause-go');

function releaseAllDown() {
  if (launchDown) {
    launchDown = false;
    if (launchPulse) { clearInterval(launchPulse); launchPulse = null; }
    if (launchRaf) { cancelAnimationFrame(launchRaf); launchRaf = null; }
    paintCharge(0);
    if (launchEl) launchEl.classList.remove('pressing');
    if (launchLabel) launchLabel.textContent = '按住发射';
    sendKey(' ', 'Space', 32, false);
  }
  try { stopChargeSound(); } catch (e) {}
  try { sendKey('z', 'KeyZ', 90, false); sendKey('/', 'Slash', 191, false); } catch (e) {}
}
function setPaused(on) {
  if (!engineReady) return;
  if (on) {
    if (!(Module && typeof Module.pauseMainLoop === 'function')) return;
    releaseAllDown();
    try { Module.pauseMainLoop(); } catch (e) {}
    paused = true;
    if (pauseSheetEl) pauseSheetEl.className = 'on';
    if (pauseBtn2) pauseBtn2.textContent = '继续';
    setHint('已暂停，点【继续】接着打');
  } else {
    try { if (Module && typeof Module.resumeMainLoop === 'function') Module.resumeMainLoop(); } catch (e) {}
    paused = false;
    if (pauseSheetEl) pauseSheetEl.className = '';
    if (pauseBtn2) pauseBtn2.textContent = '暂停';
    setHint('继续，按住【发射】把弹珠送上去');
  }
}
function togglePause() { setPaused(!paused); }

function launchPress(e) {
  if (e && e.cancelable !== false && e.preventDefault) e.preventDefault();
  if (launchDown) return;
  launchDown = true;
  launchT0 = Date.now();
  launchEl.classList.add('pressing');
  vibrate(8);
  unlockAudio();
  sendKey(' ', 'Space', 32, true);
  startChargeSound();
  if (launchPulse) clearInterval(launchPulse);
  launchPulse = setInterval(function () { sendKey(' ', 'Space', 32, true); }, 120);
  if (launchRaf) cancelAnimationFrame(launchRaf);
  chargeTick();
  if (launchLabel) launchLabel.textContent = '蓄力中…';
  setHint('弹簧在蓄力，松手就发射');
}
function finishLaunch() {
  var heldMs = Date.now() - launchT0;
  try { sfxLaunch(Math.min(1, heldMs / LAUNCH_FULL_MS)); } catch (e) {}
  if (launchPulse) { clearInterval(launchPulse); launchPulse = null; }
  if (launchRaf) { cancelAnimationFrame(launchRaf); launchRaf = null; }
  paintCharge(0);
  launchEl.classList.remove('pressing');
  if (launchLabel) launchLabel.textContent = '按住发射';
  sendKey(' ', 'Space', 32, false);
  var now = Date.now();
  if (lastLaunchTs && now - lastLaunchTs > 4000 && ballNo < 3) {
    ballNo++;
    paintBalls();
    if (ballNo === 3) setHint('这是最后一颗球了，稳住');
  }
  lastLaunchTs = now;
  setHint(ballNo >= 3 ? '最后一颗球，掉了就结算' : '球掉了就再按住【发射】补一颗');
  vibrate(20);
}
function launchRelease(e) {
  if (e && e.preventDefault) e.preventDefault();
  unlockAudio();
  if (!launchDown) return;
  launchDown = false;
  stopChargeSound();
  var remain = LAUNCH_FULL_MS - (Date.now() - launchT0);
  if (remain > 0) {
    if (launchLabel) launchLabel.textContent = '蓄满发射…';
    setTimeout(finishLaunch, remain);
  } else {
    finishLaunch();
  }
}
launchEl.addEventListener('pointerdown', launchPress);
launchEl.addEventListener('pointerup', launchRelease);
launchEl.addEventListener('pointercancel', launchRelease);
launchEl.addEventListener('pointerleave', launchRelease);
launchEl.addEventListener('touchstart', launchPress, { passive: false });
launchEl.addEventListener('touchend', launchRelease, { passive: false });
launchEl.addEventListener('touchcancel', launchRelease, { passive: false });
launchEl.addEventListener('mousedown', launchPress);
launchEl.addEventListener('mouseup', launchRelease);
window.addEventListener('blur', function () { if (launchDown) launchRelease(); });

canvasEl.addEventListener('pointerdown', function () { try { canvasEl.focus(); } catch (e) {} });

/* ---------- 新局 / 重开 ---------- */
var scorePrev = -1;
var ballNo = 1;
var ballsEl = document.getElementById('balls');
var lastLaunchTs = 0;
var lastScoreChangeTs = Date.now();
var lastInputTs = Date.now();
var idleStage = 0;
var sessionBest = 0;
var storedBest = 0;
var lastSubmitted = -1;

function paintBalls() {
  if (!ballsEl) return;
  ballsEl.textContent = '第 ' + ballNo + ' 颗 · 共 3 颗';
}
function startNewGame() {
  sendKey('F2', 'F2', 113, true);
  setTimeout(function () { sendKey('F2', 'F2', 113, false); }, 60);
  setHint('按住【发射】蓄力，松手发射 · 左右半屏是挡板');
  scorePrev = -1;
  sessionBest = 0;
  ballNo = 1;
  lastLaunchTs = 0;
  idleStage = 0;
  paintBalls();
}
function dismissEngineDialog() {
  /* 原版球打完后会弹它自己的 High Scores 模态窗（Ok/Cancel/Clear）把台面卡住；
     这个弹窗只认 Esc/回车，所以卡住时补一发 Esc 再按 F2 */
  sendKey('Escape', 'Escape', 27, true);
  setTimeout(function () {
    sendKey('Escape', 'Escape', 27, false);
    setTimeout(function () { startNewGame(); }, 120);
  }, 60);
}
function hardReload() {
  try { flushScore(); } catch (e) {}
  try { location.reload(); } catch (e) {}
}
function restartGame() {
  var before = scoreEl ? (scoreEl.textContent || '') : '';
  flushScore();
  startNewGame();
  setHint('新的一局开始了，按住【发射】把弹珠送上去');
  vibrate(15);
  /* F2 没生效（分数还是原样）说明台面被弹窗卡住了：先 Esc 关弹窗重开，再不行整页重载 */
  setTimeout(function () {
    if (!before || before === '0') return;
    var now = scoreEl ? (scoreEl.textContent || '') : '';
    if (now !== before) return;
    dismissEngineDialog();
    setTimeout(function () {
      var now2 = scoreEl ? (scoreEl.textContent || '') : '';
      if (now2 === before) hardReload();
    }, 1500);
  }, 2200);
}

function restartGameAndClearTip() {
  try { var fb = document.getElementById('fatal'); if (fb) { fb.className = ''; fb.textContent = ''; } } catch (e) {}
  restartGame();
}
var lastRestartTap = 0;
function restartTap() {
  var now = Date.now();
  if (now - lastRestartTap < 1600) { hardReload(); return; }
  lastRestartTap = now;
  restartGameAndClearTip();
}
restartBtn.addEventListener('click', restartTap);
restartBtn.addEventListener('touchend', function (e) { if (e.cancelable) e.preventDefault(); restartTap(); }, { passive: false });

/* ---------- 声音 ---------- */
function refreshSoundBtn() {
  soundBtn.textContent = soundOn ? '声音' : '静音';
  soundBtn.style.opacity = soundOn ? '1' : '0.55';
}
function toggleSound() {
  soundOn = !soundOn;
  refreshSoundBtn();
  try { window.GAME_SOUND_ENABLED = soundOn; GAME_SOUND_ENABLED = soundOn; } catch (e) {}
  try {
    if (soundOn) {
      unlockAudio();
      if (masterGain) masterGain.gain.value = 1.0;
      startMusic();
      startFallbackMusic();
    } else {
      if (masterGain) masterGain.gain.value = 0;
      stopMusic();
      stopFallbackMusic();
    }
  } catch (e) {}
  setHint(soundOn ? '音乐已打开' : '已静音');
}
soundBtn.addEventListener('click', toggleSound);
soundBtn.addEventListener('touchend', function (e) { if (e.cancelable) e.preventDefault(); toggleSound(); }, { passive: false });

/* ---------- 分数：直接读引擎内存里的当前得分 ----------
   同一个得分在堆里存了两份（镜像固定相差 0x7B0C），但基址随平台内存布局漂移：
   WebKit(iOS/真机/官方模拟器) 0x13ef01c，Chromium 桌面 0x13ef244。
   因此不写死地址，而是「两份必须相等」这个结构特征做运行时自校验。 ---------- */
var SCORE_ANCHORS = [0x13ef01c, 0x13ef244];
var SCORE_MIRROR = 0x7B0C;
var SCORE_MAX = 9999999;
var scoreAddr = (function () {
  var ua = String(navigator.userAgent || '');
  var isWebKit = /AppleWebKit/.test(ua) && !/Chrome|CriOS|Edg/.test(ua);
  return isWebKit ? SCORE_ANCHORS[0] : SCORE_ANCHORS[1];
})();

function pairScore(addr) {
  var h = Module.HEAP32;
  if (!h) return -1;
  var v = h[addr >> 2];
  if (!(v >= 0 && v <= SCORE_MAX)) return -1;
  var m = h[(addr + SCORE_MIRROR) >> 2];
  return m === v ? v : -1;
}

function readScore() {
  var v = pairScore(scoreAddr);
  if (v >= 0) return v;
  for (var i = 0; i < SCORE_ANCHORS.length; i++) {
    var w = pairScore(SCORE_ANCHORS[i]);
    if (w >= 0) { scoreAddr = SCORE_ANCHORS[i]; return w; }
  }
  return -1;
}

function fmt(n) {
  var s = String(Math.max(0, n || 0)), out = '', c = 0;
  for (var i = s.length - 1; i >= 0; i--) { out = s.charAt(i) + out; if (++c % 3 === 0 && i > 0) out = ',' + out; }
  return out;
}

function paintScore(n) {
  if (scoreEl) scoreEl.textContent = fmt(n);
  if (bestEl) bestEl.textContent = '最高 ' + fmt(Math.max(storedBest, sessionBest));
}

var lastScoreSeen = -1;
function tickScore() {
  if (!engineReady) return;
  var s = readScore();
  if (s < 0) return;
  if (s !== lastScoreSeen) { lastScoreSeen = s; lastScoreChangeTs = Date.now(); idleStage = 0; }
  /* 地址自校验失败时不要动画面，避免闪出脏数字 */
  /* 分数大幅回落（换局/重开）→ 先把上一局结算掉 */
  if (scorePrev > 1000 && s < scorePrev && s <= scorePrev / 3) {
    flushScore();
    try { sfxGameOver(); } catch (e) {}
    sessionBest = s;
  }
  if (scorePrev >= 0 && s > scorePrev + 20) sfxScoreThrottled();
  scorePrev = s;
  if (s > sessionBest) sessionBest = s;
  paintScore(s);
}
setInterval(tickScore, 250);

/* 最后一颗球打完后原版会弹它自己的 High Scores 模态窗把台面吃掉。
   这里做个看护：最后一颗球阶段，分数和操作都静止 15 秒，就当成一局结束，
   先补一发 Esc 把原版窗关掉，再用我们自己的结束面板把它盖住。 */
setInterval(function () {
  if (!engineReady || !lastLaunchTs || ballNo < 3 || idleStage >= 1 || overShown) return;
  if (REC.on || paused) return;
  var idleMs = Date.now() - Math.max(lastScoreChangeTs, lastInputTs);
  if (idleMs > 15000) {
    idleStage = 1;
    sendKey('Escape', 'Escape', 27, true);
    setTimeout(function () { sendKey('Escape', 'Escape', 27, false); }, 60);
    flushScore();
    showOver();
  }
}, 500);
['pointerdown', 'touchstart', 'keydown'].forEach(function (ev) {
  window.addEventListener(ev, function () { lastInputTs = Date.now(); idleStage = 0; }, true);
});

/* 结算：本局最高分提交榜单 */
function flushScore() {
  var peak = Math.max(sessionBest, scorePrev);
  if (peak <= 0 || peak === lastSubmitted) return;
  lastSubmitted = peak;
  if (peak > storedBest) {
    storedBest = peak;
    try { localStorage.setItem('pinball_best', String(peak)); } catch (e) {}
  }
  paintScore(scorePrev > 0 ? scorePrev : 0);
  try {
    if (window.xhsBridge && typeof window.xhsBridge.submitScore === 'function') {
      window.xhsBridge.submitScore({ board: 1, score: peak });
    }
  } catch (e) {}
}

window.addEventListener('pagehide', flushScore);
document.addEventListener('visibilitychange', function () {
  if (document.hidden) {
    flushScore();
    try { if (audioCtx && audioCtx.state === 'running') audioCtx.suspend(); stopMusic(); stopFallbackMusic(); } catch (e) {}
  } else if (soundOn) {
    try {
      ensureAudio(); startMusic();
      if (fallbackOn && fallbackEl) {
        var pr = fallbackEl.play();
        if (pr && pr['catch']) pr['catch'](function () {});
      }
    } catch (e) {}
  }
});

/* ---------- 头像 / 昵称 ---------- */
function pickAvatar(info) {
  if (!info) return '';
  return info.avatarUrl || info.avatar || info.headImgUrl || info.headimgurl || info.avatar_url || '';
}
function pickNick(info) {
  if (!info) return '';
  return info.nickname || info.nickName || info.nick_name || info.name || '';
}
function loadProfile() {
  try {
    if (!window.xhsBridge || typeof window.xhsBridge.getUserProfile !== 'function') return;
    window.xhsBridge.getUserProfile().then(function (info) {
      var av = pickAvatar(info), nn = pickNick(info);
      if (av && avatarEl) avatarEl.src = av;
      if (nn && nickEl) nickEl.textContent = nn;
    })['catch'](function () {});
  } catch (e) {}
}

/* ---------- 排行榜 ---------- */
function esc(s) {
  return String(s == null ? '' : s).replace(/[<>&"]/g, function (c) {
    return ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c];
  });
}

function renderRank(list, peak, myRank, loading, subText) {
  if (!rankList) return;
  var rows = '';
  if (loading) {
    rows = '<div class="rank-row"><div class="rank-name">正在拉榜单…</div></div>';
  } else {
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      rows += '<div class="rank-row' + (it.me ? ' me' : '') + '">'
        + '<div class="rank-no">' + (it.rank || (i + 1)) + '</div>'
        + '<div class="rank-av">' + (it.avatar ? '<img src="' + esc(it.avatar) + '" alt="" style="width:100%;height:100%;border-radius:50%;object-fit:cover">' : '') + '</div>'
        + '<div class="rank-name">' + esc(it.nickname || '玩家') + '</div>'
        + '<div class="rank-score">' + fmt(it.score) + '</div>'
        + '</div>';
    }
    if (!list.length) rows = '<div class="rank-row"><div class="rank-name">今天还没人上榜，先打一局</div></div>';
  }
  rankList.innerHTML = rows;
  if (rankSub) rankSub.textContent = subText || ('今日榜 · 本局最高 ' + fmt(peak));
}

var PERIOD_LABEL = { day: '日榜', week: '周榜', month: '月榜', all: '总榜' };

function rankNickOf(it) {
  var u = (it && it.user) || {};
  return (it && (it.nickname || it.nickName || it.name)) || u.nickname || u.nickName || u.name || '小红书玩家';
}
function rankAvatarOf(it) {
  var u = (it && it.user) || {};
  var keys = ['avatar', 'avatarUrl', 'headImg', 'headImgUrl', 'headUrl', 'portrait', 'image', 'icon'];
  for (var i = 0; i < keys.length; i++) {
    if (typeof it[keys[i]] === 'string' && it[keys[i]].indexOf('http') === 0) return it[keys[i]];
    if (typeof u[keys[i]] === 'string' && u[keys[i]].indexOf('http') === 0) return u[keys[i]];
  }
  return '';
}
function rankScoreOf(it) {
  var keys = ['score', 'value', 'bestScore', 'maxScore'];
  for (var i = 0; i < keys.length; i++) if (typeof it[keys[i]] === 'number' && isFinite(it[keys[i]])) return it[keys[i]];
  return Number(it && it.score) || 0;
}
/* 直接问平台要原始榜单：绕开桥接里“拉不到就造假数据”的兜底，才能判断是真没人还是没拉到 */
function platformRankList(board, period) {
  var mt = window.xhs && window.xhs.miniTool;
  if (!mt || typeof mt.getRankList !== 'function') return Promise.resolve(null);
  return new Promise(function (resolve) {
    var done = false;
    var timer = setTimeout(function () { if (!done) { done = true; resolve(null); } }, 5000);
    function ok(res) { if (done) return; done = true; clearTimeout(timer); resolve(res || null); }
    function no() { if (done) return; done = true; clearTimeout(timer); resolve(null); }
    try {
      var ret = mt.getRankList({ board: board, period: period, success: ok, fail: no });
      if (ret && typeof ret.then === 'function') ret.then(ok, no);
    } catch (e) { no(); }
  });
}
function platformMyRank(board, period) {
  var mt = window.xhs && window.xhs.miniTool;
  if (!mt || typeof mt.getMyRank !== 'function') return Promise.resolve(null);
  return new Promise(function (resolve) {
    var done = false;
    var timer = setTimeout(function () { if (!done) { done = true; resolve(null); } }, 5000);
    function ok(res) { if (done) return; done = true; clearTimeout(timer); resolve(res || null); }
    try {
      var ret = mt.getMyRank({ board: board, period: period, success: ok, fail: function () { ok(null); } });
      if (ret && typeof ret.then === 'function') ret.then(ok, function () { ok(null); });
    } catch (e) { ok(null); }
  });
}

function openRank() {
  if (!rankSheet) return;
  rankSheet.className = 'on';
  unlockAudio();
  var peak = Math.max(sessionBest, scorePrev, storedBest, 0);
  var myName = (nickEl && nickEl.textContent) || '我';
  var myAvatar = (avatarEl && avatarEl.src) || '';
  renderRank([], peak, 0, true, '今日榜 · 正在拉小红书全网榜…');

  function selfRow(rank) {
    return { rank: rank || 1, nickname: myName, score: peak, me: true, avatar: myAvatar };
  }
  function toRows(data) {
    var out = [];
    for (var i = 0; i < data.length; i++) {
      var r = data[i] || {};
      out.push({
        rank: Number(r.rank) || (i + 1),
        nickname: rankNickOf(r),
        score: rankScoreOf(r),
        avatar: rankAvatarOf(r),
        me: rankNickOf(r) === myName
      });
    }
    return out;
  }
  /* 日榜没人就退到周榜、月榜、总榜，哪个先拉到人就用哪个 */
  var order = ['day', 'week', 'month', 'all'];
  function tryPeriod(idx) {
    if (idx >= order.length) { doneNoData(); return; }
    var period = order[idx];
    platformRankList(1, period).then(function (res) {
      var data = (res && res.data) || [];
      if (!data.length) { tryPeriod(idx + 1); return; }
      finish(period, toRows(data));
    }, function () { tryPeriod(idx + 1); });
  }
  function finish(period, rows) {
    platformMyRank(1, period).then(function (my) {
      var myRank = (my && my.status === 'EXACT' && my.rank) ? Number(my.rank) || 0 : 0;
      var hasMe = false;
      for (var i = 0; i < rows.length; i++) if (rows[i].me) hasMe = true;
      if (!hasMe && peak > 0) rows.push(selfRow(rows.length + 1));
      var sub = '小红书全网 · ' + PERIOD_LABEL[period] + ' · ' + rows.length + ' 人';
      if (myRank) sub = '我的排名 第 ' + myRank + ' 名 · ' + PERIOD_LABEL[period] + ' ' + rows.length + ' 人';
      renderRank(rows, peak, myRank, false, sub);
    });
  }
  function doneNoData() {
    var rows = [];
    if (peak > 0) rows.push(selfRow(1));
    if (!rows.length) { renderRank([], peak, 0, false, '今日榜 · 榜单还空着，先打一局'); return; }
    renderRank(rows, peak, 0, false, '榜单还没拉到其他玩家 · 本机记录 ' + fmt(peak));
  }
  tryPeriod(0);
}

/* ---------- 本局结束面板 ---------- */
function showOver() {
  if (!overSheet) return;
  var peak = Math.max(sessionBest, scorePrev, storedBest, 0);
  if (overScoreEl) overScoreEl.textContent = fmt(peak);
  if (overBestEl) overBestEl.textContent = '最高 ' + fmt(Math.max(storedBest, sessionBest));
  overSheet.className = 'on';
  overShown = true;
  try { sfxGameOver(); } catch (e) {}
  setTimeout(maybeShowPinballNudgeBar, 1500);
}
function hideOver() {
  if (!overSheet) return;
  overSheet.className = '';
  overShown = false;
}
function overAgainTap() {
  hideOver();
  flushScore();
  ballNo = 1;
  paintBalls();
  dismissEngineDialog();
  setHint('新的一局开始了，按住【发射】把弹珠送上去');
  vibrate(20);
}
function shotCardDataUrl() {
  var W = 750, H = 1000;
  var c = document.createElement('canvas');
  c.width = W; c.height = H;
  var x = c.getContext('2d');
  var g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#121826'); g.addColorStop(1, '#070910');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#d4af37'; x.lineWidth = 4; x.strokeRect(18, 18, W - 36, H - 36);
  x.strokeStyle = 'rgba(212,175,55,0.35)'; x.lineWidth = 1; x.strokeRect(30, 30, W - 60, H - 60);
  x.textAlign = 'center';
  x.fillStyle = '#f6de8c'; x.font = '700 44px -apple-system, "PingFang SC", sans-serif';
  x.fillText('三维弹珠 · 太空军校生', W / 2, 120);
  x.fillStyle = 'rgba(255,255,255,0.5)'; x.font = '400 22px -apple-system, "PingFang SC", sans-serif';
  x.fillText('本局成绩', W / 2, 180);
  x.fillStyle = '#ffd60a'; x.font = '800 96px ui-monospace, Menlo, monospace';
  x.fillText(fmt(Math.max(sessionBest, scorePrev)), W / 2, 320);
  x.fillStyle = 'rgba(255,255,255,0.66)'; x.font = '400 26px -apple-system, "PingFang SC", sans-serif';
  x.fillText('最高 ' + fmt(Math.max(storedBest, sessionBest)), W / 2, 390);
  x.fillStyle = 'rgba(255,255,255,0.34)'; x.font = '400 22px -apple-system, "PingFang SC", sans-serif';
  x.fillText('三颗球 · 每日榜', W / 2, 440);
  /* 三颗球的小插画，别让中间空着 */
  for (var i = 0; i < 3; i++) {
    var cx = W / 2 + (i - 1) * 92, cy = 620, r = 26;
    var rg = x.createRadialGradient(cx - 8, cy - 10, 4, cx, cy, r);
    rg.addColorStop(0, i === 2 ? '#7fd3ff' : '#ffe9a3');
    rg.addColorStop(1, i === 2 ? '#1d63a8' : '#a8862f');
    x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fillStyle = rg; x.fill();
    x.strokeStyle = 'rgba(255,255,255,0.28)'; x.lineWidth = 1.5; x.stroke();
  }
  x.fillStyle = 'rgba(255,255,255,0.2)'; x.fillRect(W / 2 - 120, 520, 240, 1);
  x.fillStyle = 'rgba(255,255,255,0.2)'; x.fillRect(W / 2 - 120, 720, 240, 1);
  x.fillStyle = 'rgba(255,255,255,0.55)'; x.font = '400 24px -apple-system, "PingFang SC", sans-serif';
  x.fillText('按住发射，弹珠冲上轨道', W / 2, 790);
  x.fillStyle = '#f0e4c4'; x.font = '600 30px -apple-system, "PingFang SC", sans-serif';
  x.fillText('Alex 游戏百宝箱', W / 2, H - 80);
  return c.toDataURL('image/png');
}
function saveImageDataUrl(dataUrl) {
  var mt = (window.xhs && window.xhs.miniTool) || null;
  function download() {
    try {
      var a2 = document.createElement('a');
      a2.href = dataUrl; a2.download = 'pinball_' + Date.now() + '.png';
      document.body.appendChild(a2); a2.click(); document.body.removeChild(a2);
      setHint('截图已导出');
    } catch (e) { setHint('截图失败，再试一次'); }
  }
  if (!mt || typeof mt.writeTempFile !== 'function' || typeof mt.saveImageToPhotosAlbum !== 'function') { download(); return; }
  setHint('正在保存截图…');
  Promise.resolve(mt.writeTempFile({ data: dataUrl })).then(function (res) {
    var path = res && (res.filePath || res.tempFilePath);
    if (!path) { download(); return; }
    Promise.resolve(mt.saveImageToPhotosAlbum({ filePath: path })).then(function () {
      setHint('截图已保存到相册');
    }, function () { setHint('保存失败，请检查相册权限'); });
  }, function () { download(); });
}
function overShotTap() {
  try { saveImageDataUrl(shotCardDataUrl()); } catch (e) { setHint('截图失败，再试一次'); }
}

function closeRank() { if (rankSheet) rankSheet.className = ''; }
var overAgainBtn = document.getElementById('over-again');
var overShotBtn = document.getElementById('over-shot');
var overCloseBtn = document.getElementById('over-close');
if (pauseBtn2) pauseBtn2.addEventListener('click', togglePause);
if (pauseGoBtn) pauseGoBtn.addEventListener('click', function () { setPaused(false); });
if (overAgainBtn) overAgainBtn.addEventListener('click', overAgainTap);
if (overShotBtn) overShotBtn.addEventListener('click', overShotTap);
if (overCloseBtn) overCloseBtn.addEventListener('click', hideOver);
rankBtn.addEventListener('click', openRank);
rankBtn.addEventListener('touchend', function (e) { if (e.cancelable) e.preventDefault(); openRank(); }, { passive: false });
rankClose.addEventListener('click', closeRank);
rankSheet.addEventListener('click', function (e) { if (e.target === rankSheet) closeRank(); });

/* ---------- 启动流程 ---------- */
function markStage(stage, msg) {
  bootStage = stage;
  window.__BOOT_STAGE = stage;
  if (msg) setNote(msg);
}

function failBoot(msg) {
  if (engineReady) return;
  markStage('failed', msg + '，请返回重新进一次');
  if (startBtn) { startBtn.disabled = false; startBtn.innerHTML = '重试'; }
  if (window.__showFatal) window.__showFatal(msg + '｜阶段：' + bootStage);
}

function splashStart(e) {
  if (e && e.cancelable !== false && e.preventDefault) e.preventDefault();
  unlockAudio();
  if (bootStage === 'failed') { try { location.reload(); } catch (err) {} return; }
  if (engineReady) {
    if (splashEl) splashEl.className = 'hide';
    setHint('按住【发射】蓄力，松手发射 · 左右半屏是挡板');
    synthFocus();
    startNewGame();
    return;
  }
  if (startBtn) {
    startBtn.disabled = true;
    startBtn.innerHTML = '正在启动…';
  }
  markStage('waiting', '台面正在铺开，马上就好…');
}

if (splashEl) {
  splashEl.addEventListener('pointerdown', splashStart);
  splashEl.addEventListener('click', splashStart);
  splashEl.addEventListener('touchstart', function () { unlockAudio(); }, { passive: true });
}
startBtn.addEventListener('click', splashStart);
startBtn.addEventListener('pointerdown', splashStart);

function renderSteps() {
  if (!stepsEl) return;
  var asmOk = typeof window.__PINBALL_ASM_FACTORY !== 'undefined';
  var glueOk = typeof window.Module !== 'undefined';
  var loadErr = window.__LOADERR || '';
  var i1 = engineReady ? '✓' : (loadErr.indexOf('engine.asm.js') >= 0 ? '✕' : (asmOk ? '✓' : '…'));
  var i2 = engineReady ? '✓' : (loadErr.indexOf('engine.js') >= 0 ? '✕' : (glueOk ? '✓' : '…'));
  var i3 = engineReady ? '✓' : '等待中';
  stepsEl.textContent = '① 核心 ' + i1 + ' ·  ② 主程序 ' + i2 + ' ·  ③ 台面 ' + i3;
}
setInterval(renderSteps, 400);

/* 真机自检：启动卡住时把读数打到启动门上 */
var diagLines = [];
function diagLine(s) {
  diagLines.push(s);
  if (diagEl) { diagEl.className = 'on'; diagEl.textContent = diagLines.join('\n'); }
}
function probeFile(url, label) {
  var t0 = Date.now();
  try {
    fetch(url, { method: 'HEAD' }).then(function (r) {
      diagLine('取' + label + ' HTTP' + r.status + ' ' + (r.headers.get('content-length') || '?') + 'B ' + (Date.now() - t0) + 'ms');
    })['catch'](function (e) {
      diagLine('取' + label + '失败 ' + (e && e.message ? String(e.message).slice(0, 40) : 'err'));
    });
  } catch (e) { diagLine('取' + label + '不可用'); }
}
function runDiag() {
  if (diagRunning) return;
  diagRunning = true;
  diagLines = [];
  if (diagEl) diagEl.textContent = '';
  diagLine('机型 ' + String(navigator.userAgent || '').replace(/^[^(]*\(/, '(').slice(0, 74));
  diagLine('视口 ' + window.innerWidth + '×' + window.innerHeight + ' dpr' + (window.devicePixelRatio || 1));
  diagLine('① 核心 ' + (typeof window.__PINBALL_ASM_FACTORY !== 'undefined' ? '已载入' : '未载入') + '｜脚本错误 ' + (window.__LOADERR || '无'));
  diagLine('② 主程序 ' + (typeof window.Module !== 'undefined' ? '已载入' : '未载入'));
  diagLine('③ 台面 ' + (canvasEl.width ? canvasEl.width + '×' + canvasEl.height : '未绘制') + '｜阶段 ' + bootStage);
  try {
    var gl = canvasEl.getContext('webgl') || canvasEl.getContext('experimental-webgl');
    diagLine('WebGL ' + (gl ? '可用' : '不可用'));
  } catch (err) { diagLine('WebGL 异常'); }
  diagLine('把这一框截图发我即可');
  probeFile('assets/engine.asm.js', '核心');
  probeFile('assets/engine.js', '主程序');
}

setTimeout(function () { if (!engineReady) { markStage('slow', '加载比平时慢一点，再等几秒…'); runDiag(); } }, 6000);
setTimeout(function () { if (!engineReady) failBoot('启动超时，没有等到台面画面'); }, 28000);

/* ---------- 初始化 ---------- */
try {
  var savedBest = Number(localStorage.getItem('pinball_best')) || 0;
  storedBest = savedBest;
  sessionBest = savedBest;
} catch (e) {}
paintScore(0);
refreshSoundBtn();
loadProfile();
seatCanvasBeforeBoot();
window.addEventListener('resize', function () { fitLayout(); });
window.addEventListener('orientationchange', function () { setTimeout(fitLayout, 350); });

/* ---------- 59 秒录屏（canvas 画面 + 背景乐音轨，录完存相册/分享） ---------- */
var recBtn = document.getElementById('btn-record');
var recBadge = null;
var recDest = null;
function ensureRecAudio() {
  if (!audioCtx) return null;
  try {
    if (!recDest) {
      recDest = audioCtx.createMediaStreamDestination();
      var g = audioCtx.createGain();
      g.gain.value = 1.0;
      g.connect(recDest);
      window.__recGain = g;
      if (bgmSource) { try { bgmSource.connect(g); } catch (e) {} }
    }
    return recDest.stream.getAudioTracks()[0] || null;
  } catch (e) { return null; }
}
var REC = { mr: null, chunks: [], bytes: 0, t0: 0, timer: null, maxSec: 59, maxBytes: 33554432, on: false };
function pickRecMime() {
  var c = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'];
  if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
  for (var i = 0; i < c.length; i++) if (MediaRecorder.isTypeSupported(c[i])) return c[i];
  return '';
}
function recTick() {
  var left = Math.max(0, REC.maxSec - Math.floor((Date.now() - REC.t0) / 1000));
  if (recBadge) recBadge.textContent = '● 录制中 ' + left + 's';
  if (recBtn) recBtn.textContent = '停 ' + left + 's';
}
function startRecording() {
  if (!window.MediaRecorder) { setHint('这台机器不支持录屏'); return; }
  if (!canvasEl || !canvasEl.captureStream) { setHint('这台机器不支持录屏'); return; }
  try {
    var stream = canvasEl.captureStream(30);
    var track = ensureRecAudio();
    if (track) { try { stream.addTrack(track); } catch (e) {} }
    var mime = pickRecMime();
    var opts = { videoBitsPerSecond: 1300000, audioBitsPerSecond: 96000 };
    if (mime) opts.mimeType = mime;
    REC.chunks = []; REC.bytes = 0; REC.on = true; REC.t0 = Date.now();
    REC.mr = new MediaRecorder(stream, opts);
    REC.mr.ondataavailable = function (e) {
      if (e.data && e.data.size) { REC.chunks.push(e.data); REC.bytes += e.data.size; }
    };
    REC.mr.onstop = finishRecording;
    REC.mr.start(500);
    if (recBtn) { recBtn.classList.add('on'); recBtn.textContent = '停 ' + REC.maxSec + 's'; }
    if (recBadge) recBadge.classList.add('show');
    setHint('录制中，最长 59 秒');
    REC.timer = setInterval(function () {
      recTick();
      if (Date.now() - REC.t0 >= REC.maxSec * 1000) stopRecording();
    }, 250);
  } catch (e) {
    REC.on = false;
    setHint('录制启动失败');
  }
}
function stopRecording() {
  if (!REC.on) return;
  REC.on = false;
  if (REC.timer) { clearInterval(REC.timer); REC.timer = null; }
  if (recBtn) { recBtn.classList.remove('on'); recBtn.textContent = '处理中'; }
  if (recBadge) recBadge.classList.remove('show');
  try { if (REC.mr && REC.mr.state !== 'inactive') REC.mr.stop(); } catch (e) {}
}
function recShareTitle(score) {
  var t = '弹珠台打出' + (score || '') + '分，来挑战';
  if (!score) t = '三维弹珠太空军校生，试试能打多少分';
  return t.length > 20 ? t.slice(0, 20) : t;
}
function recShareContent(score) {
  var c = '刚在《三维弹珠：太空军校生》打出 ' + (score || 0) + ' 分，弹珠一上轨道就停不下来。\n\n#小红书小工具 #怀旧游戏 #经典游戏 #童年回忆';
  return c.length > 1000 ? c.slice(0, 1000) : c;
}
function finishRecording() {
  var mime = (REC.mr && REC.mr.mimeType) || 'video/webm';
  var blob = new Blob(REC.chunks, { type: mime.split(';')[0] });
  if (recBtn) { recBtn.textContent = '录屏'; recBtn.classList.remove('on'); }
  window.__recBlobSize = blob.size;
  if (!blob.size) { setHint('没录到画面，再录一次'); return; }
  setHint('正在生成视频…');
  var mt = (window.xhs && window.xhs.miniTool) || null;
  var scoreTxt = (scoreEl && scoreEl.textContent ? scoreEl.textContent : '').replace(/[^0-9]/g, '');
  var fr = new FileReader();
  fr.onloadend = function () {
    var dataUrl = fr.result;
    function fallbackExport() {
      try {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'pinball_' + Date.now() + '.webm';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setHint('视频已导出');
      } catch (e) { setHint('视频处理失败'); }
    }
    if (!mt || typeof mt.writeTempFile !== 'function') { fallbackExport(); return; }
    var p;
    try { p = mt.writeTempFile({ data: dataUrl }); } catch (e) { p = null; }
    Promise.resolve(p).then(function (res) {
      var path = res && (res.filePath || res.tempFilePath);
      if (!path) { fallbackExport(); return; }
      if (typeof mt.postNote === 'function') {
        var q;
        try {
          q = mt.postNote({
            title: recShareTitle(scoreTxt),
            content: recShareContent(scoreTxt),
            pageType: 'video_publish',
            mediaInfo: { video_resources: { video_url: path } }
          });
        } catch (e) { q = null; }
        Promise.resolve(q).then(function () { setHint('即将打开发布页'); },
          function () { setHint('发布页没打开，再点一次录屏试试'); });
      } else if (typeof mt.saveVideoToPhotosAlbum === 'function') {
        var q2 = mt.saveVideoToPhotosAlbum({ filePath: path });
        Promise.resolve(q2).then(function () { setHint('视频已保存到相册'); },
          function () { setHint('保存失败，请检查相册权限'); });
      } else { setHint('视频已生成'); }
    }, function () { setHint('视频保存失败，再试一次'); });
  };
  try { fr.readAsDataURL(blob); } catch (e) { setHint('视频处理失败'); }
}
if (recBtn) {
  var recTap = function (e) {
    if (e && e.cancelable && e.preventDefault) e.preventDefault();
    unlockAudio();
    if (REC.on) stopRecording(); else startRecording();
  };
  recBtn.addEventListener('click', recTap);
  recBtn.addEventListener('touchend', recTap, { passive: false });
}

var pinballNudgeShown = false;
function extractPinballFollowStatus(res) {
  if (!res) return -1;
  if (typeof res.follow_status === 'number') return res.follow_status;
  if (typeof res.followStatus === 'number') return res.followStatus;
  if (res.data && typeof res.data.follow_status === 'number') return res.data.follow_status;
  return -1;
}
function syncPinballFollowUI(followed) {
  var btns = document.querySelectorAll('.pb-fn-card .pbfn-cb');
  for (var i = 0; i < btns.length; i++) {
    btns[i].textContent = followed ? '已关注' : '关注作者';
  }
}
function queryPinballFollowStatus(cb) {
  if (cb) cb(-1);
}
function callPinballFollowAuthor(cb) {
  if (cb) cb(false);
}
function renderPinballNudgeBar() {
  return;
}
function maybeShowPinballNudgeBar() {
  return;
}
function initPinballFollowNudge() {
  if (!document.getElementById('pb-fn-style')) {
    var st = document.createElement('style');
    st.id = 'pb-fn-style';
    st.textContent =
      '.pb-fn-card{margin-top:10px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);display:flex;align-items:center;justify-content:space-between;}' +
      '.pb-fn-card .pbfn-ci{flex:1;min-width:0;text-align:left;}' +
      '.pb-fn-card .pbfn-ct{font:600 12.5px/1.3 PingFang SC,sans-serif;color:#fff;}' +
      '.pb-fn-card .pbfn-cd{margin-top:2px;font:11px/1.35 PingFang SC,sans-serif;color:rgba(255,255,255,0.72);}';
    document.head.appendChild(st);
  }
  var targets = [
    { sel: '#rank-panel', id: 'pb-fn-rank-card' },
    { sel: '#over-panel', id: 'pb-fn-over-card' }
  ];
  for (var i = 0; i < targets.length; i++) {
    var box = document.querySelector(targets[i].sel);
    if (box && !document.getElementById(targets[i].id)) {
      var card = document.createElement('div');
      card.id = targets[i].id;
      card.className = 'pb-fn-card';
      card.innerHTML =
        '<div class="pbfn-ci"><div class="pbfn-ct">Alex 游戏百宝箱</div><div class="pbfn-cd">点右上角「···」关注主页，发现更多经典小游戏</div></div>';
      box.appendChild(card);
    }
  }
}
initPinballFollowNudge();
