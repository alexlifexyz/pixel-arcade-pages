/* 容器内异常可视上屏：避免真机脚本报错后整页静默无响应 */
(function () {
  function banner(msg) {
    try {
      var el = document.getElementById("js-error-banner");
      if (!el) {
        el = document.createElement("div");
        el.id = "js-error-banner";
        el.style.cssText = "position:fixed;left:8px;right:8px;top:96px;z-index:99999;background:#DC2626;color:#fff;font:12px/1.5 -apple-system,BlinkMacSystemFont,sans-serif;padding:8px 10px;border-radius:8px;word-break:break-all;box-shadow:0 4px 12px rgba(0,0,0,.3)";
        document.body.appendChild(el);
      }
      el.textContent = "运行异常：" + msg;
    } catch (e) {}
  }
  window.addEventListener("error", function (e) { banner((e && e.message) || "unknown"); });
  window.addEventListener("unhandledrejection", function (e) {
    var r = e && e.reason;
    banner((r && (r.message || r)) || "promise rejected");
  });
})();

/* 《一口吞掉我》主逻辑（离线版） */
/* ==========================================================================
   1. WEB AUDIO API PROCEDURAL SOUND ENGINE (Zero External Audio Files)
========================================================================== */
let soundEnabled = true;
let audioCtx = null;
let masterGainNode = null;
let recDestNode = null;
let recClockOsc = null;
let bgmStarted = false;
let bgmGain = null;
let bgmTimer = null;
let bgmNextTime = 0;
let bgmStep = 0;
let recClockGain = null;
let audioDummyDone = false;
let bgmPlayPending = false;
let bgmHtmlActive = false;
let bgmMasterConnected = false;
let bgmRecConnected = false;

// 每次启动默认开声音；历史静音状态不再跨会话保留，避免用户误以为没声音
try { localStorage.removeItem("fragile_sound"); } catch (e) {}
soundEnabled = true;

function initAudio() {
  forcePlaybackSession();
  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) audioCtx = new AudioContext();
  }
  if (audioCtx && !masterGainNode) {
    masterGainNode = audioCtx.createGain();
    masterGainNode.gain.value = soundEnabled ? 1 : 0;
    masterGainNode.connect(audioCtx.destination);
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  startBGM();
}

/* 离线欢快 BGM：8 小节循环，三角波旋律 + 正弦贝斯 + 高音气泡，全部走主增益，录屏可收录 */
var BGM_STEP = 0.15;
var BGM_MELODY = [523.25,659.25,783.99,659.25,523.25,659.25,783.99,880.00, 440.00,523.25,659.25,523.25,440.00,523.25,659.25,783.99, 349.23,440.00,523.25,440.00,349.23,440.00,523.25,587.33, 392.00,493.88,587.33,493.88,392.00,493.88,587.33,783.99];
var BGM_BASS = [130.81,196.00,130.81,196.00, 220.00,164.81,220.00,164.81, 174.61,261.63,174.61,261.63, 196.00,293.66,196.00,293.66];
var BGM_CHORDS = [[261.63,329.63,392.00],[220.00,261.63,329.63],[174.61,220.00,261.63],[196.00,246.94,293.66]];
var bgmNoiseBuf = null;

function bgmNoise(at, dur, vol, cutoff) {
  if (!bgmNoiseBuf) {
    bgmNoiseBuf = audioCtx.createBuffer(1, Math.floor(audioCtx.sampleRate), audioCtx.sampleRate);
    var data = bgmNoiseBuf.getChannelData(0);
    for (var i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  var src = audioCtx.createBufferSource(), filt = audioCtx.createBiquadFilter(), gain = audioCtx.createGain();
  src.buffer = bgmNoiseBuf;
  filt.type = "highpass"; filt.frequency.value = cutoff;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(filt); filt.connect(gain); gain.connect(bgmGain);
  src.start(at); src.stop(at + dur + 0.02);
}

function bgmKick(at) {
  var osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(150, at);
  osc.frequency.exponentialRampToValueAtTime(58, at + 0.1);
  gain.gain.setValueAtTime(0.13, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.13);
  osc.connect(gain); gain.connect(bgmGain);
  osc.start(at); osc.stop(at + 0.14);
}

function playBgmStep(step, at) {
  if (step % 2 === 0) {
    var m = BGM_MELODY[(step >> 1) % BGM_MELODY.length];
    if (m) bgmTone(m, at, 0.26, "triangle", 0.2);
  }
  if (step % 4 === 0) {
    var b = BGM_BASS[(step >> 2) % BGM_BASS.length];
    if (b) bgmTone(b, at, 0.42, "sine", 0.11);
  }
  if (step % 16 === 0) {
    var chords = BGM_CHORDS[(step / 16) % BGM_CHORDS.length];
    for (var c = 0; c < chords.length; c++) bgmTone(chords[c], at, 2.1, "triangle", 0.045);
  }
  if (step % 4 === 0) bgmKick(at);
  if (step % 8 === 4) bgmNoise(at, 0.09, 0.05, 1800);
  if (step % 2 === 0) bgmNoise(at, 0.035, step % 4 === 2 ? 0.035 : 0.018, 7000);
}

function bgmTone(freq, at, dur, type, vol) {
  var osc = audioCtx.createOscillator();
  var gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  osc.connect(gain);
  gain.connect(bgmGain);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.start(at);
  osc.stop(at + dur + 0.03);
}

function startBGM() {
  if (bgmStarted || !audioCtx || !masterGainNode) return;
  bgmStarted = true;
  bgmGain = audioCtx.createGain();
  bgmGain.gain.value = 0.5;
  bgmNextTime = audioCtx.currentTime + 0.05;
  bgmStep = 0;
  scheduleBGM();
  bgmTimer = setInterval(scheduleBGM, 250);
}

function connectBgmToMaster() {
  if (!bgmGain || !masterGainNode || bgmMasterConnected) return;
  try { bgmGain.connect(masterGainNode); bgmMasterConnected = true; } catch (e) {}
}

function unlockBgmAudio() {
  if (soundEnabled) connectBgmToMaster();
}

function scheduleBGM() {
  if (!audioCtx || !bgmStarted) return;
  if (!soundEnabled) {
    bgmNextTime = audioCtx.currentTime + 0.05;
    return;
  }
  var horizon = audioCtx.currentTime + 0.5;
  while (bgmNextTime < horizon) {
    playBgmStep(bgmStep, bgmNextTime);
    bgmStep = (bgmStep + 1) % (BGM_MELODY.length * 2);
    bgmNextTime += BGM_STEP;
  }
}

function forcePlaybackSession() {
  try {
    if (navigator.audioSession && navigator.audioSession.type !== "playback") {
      navigator.audioSession.type = "playback";
    }
  } catch (e) {}
}

function activateAudio() {
  forcePlaybackSession();
  initAudio();
  if (!audioCtx) return;
  try { audioCtx.resume(); } catch (e) {}
  if (!audioDummyDone) {
    try {
      const dummy = audioCtx.createBufferSource();
      dummy.buffer = audioCtx.createBuffer(1, 1, 44100);
      dummy.connect(audioCtx.destination);
      dummy.start(0);
      audioDummyDone = true;
    } catch (e) {}
  }
  try {
    if (window.xhs && window.xhs.miniTool && typeof window.xhs.miniTool.enableAudio === "function") {
      window.xhs.miniTool.enableAudio();
    }
  } catch (e) {}
  unlockBgmAudio();
}

/** 录屏音轨：把主增益并联到 MediaStreamDestination，无参调用直接返回有效 AudioTrack */
function connectRecordingAudio() {
  activateAudio();
  if (!audioCtx || !masterGainNode) return null;
  try {
    if (!recDestNode) {
      recDestNode = audioCtx.createMediaStreamDestination();
      masterGainNode.connect(recDestNode);
      if (bgmGain && !bgmRecConnected) {
        try { bgmGain.connect(recDestNode); bgmRecConnected = true; } catch (e) {}
      }
      // 静音时钟：保证音轨持续有采样，避免整段无音效时被封装器直接丢弃
      recClockOsc = audioCtx.createOscillator();
      recClockGain = audioCtx.createGain();
      recClockOsc.frequency.value = 1000;
      recClockGain.gain.value = 0.00001;
      recClockOsc.connect(recClockGain);
      recClockGain.connect(recDestNode);
      recClockOsc.start();
    }
    return recDestNode.stream.getAudioTracks()[0] || null;
  } catch (e) {
    return null;
  }
}

function playSFX(type) {
  if (!soundEnabled) return;
  initAudio();
  if (!audioCtx) return;

  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.connect(gain);
  gain.connect(masterGainNode || audioCtx.destination);

  if (type === 'boing') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.28);
    gain.gain.setValueAtTime(0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.28);
    osc.start(now);
    osc.stop(now + 0.29);
  } else if (type === 'zap') {
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.linearRampToValueAtTime(190, now + 0.18);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.19);
    osc.start(now);
    osc.stop(now + 0.2);
  } else if (type === 'dive') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(600, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.55);
    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.56);
    osc.start(now);
    osc.stop(now + 0.57);
  } else if (type === 'pop') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.09);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
    osc.start(now);
    osc.stop(now + 0.11);
  } else if (type === 'win') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.setValueAtTime(554, now + 0.1);
    osc.frequency.setValueAtTime(659, now + 0.2);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
    osc.start(now);
    osc.stop(now + 0.41);
  }
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  if (masterGainNode) masterGainNode.gain.value = soundEnabled ? 1 : 0;
  document.getElementById("btn-sound").textContent = soundEnabled ? "🔊" : "🔇";
  var el = document.getElementById("bgm-audio");
  toast(soundEnabled ? "声音已开启 🔊" : "已静音 🔇");
  if (!soundEnabled) {
    if (el) { try { el.pause(); } catch (e) {} }
  } else {
    activateAudio();
    startBGM();
    unlockBgmAudio();
    playSFX("pop");
  }
}

/* 全手势破冰：任何一次触摸/点击都能把音频和震动唤醒 */
["touchstart", "touchend", "touchmove", "click", "keydown", "mousedown"].forEach(function (evt) {
  document.addEventListener(evt, function () { activateAudio(); }, { passive: true });
});
document.addEventListener("visibilitychange", function () {
  if (document.visibilityState === "visible") {
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    if (soundEnabled) unlockBgmAudio();
  }
});

window.FragileAudio = {
  activateAudio: activateAudio,
  playSFX: playSFX,
  resumeAudio: activateAudio,
  connectRecordingAudio: connectRecordingAudio,
  setMuted: function (m) {
    soundEnabled = !m;
    if (masterGainNode) masterGainNode.gain.value = soundEnabled ? 1 : 0;
    document.getElementById("btn-sound").textContent = soundEnabled ? "🔊" : "🔇";
  },
  isMuted: function () { return !soundEnabled; },
  isMute: function () { return !soundEnabled; }
};

/* ==========================================================================
   2. GAME DATA: EXTERIOR PARTS, 10 CHAPTERS & 8 ENDINGS
========================================================================== */
const EXTERIOR_PARTS = {
  hair: {
    title: "头顶 · 仅剩的三根呆毛",
    avatar: "⚡",
    bubble: "别拔了！这三根是本打工人最后的 Wi-Fi 信号天线，再拔头顶就要反光当镜子了！",
    anim: "anim-zap",
    sfx: "zap"
  },
  eyes: {
    title: "双眼 · 熬夜熊猫黑眼圈",
    avatar: "🐼",
    bubble: "大脑已欠费停机，当前全靠一口仙气和早晨那杯冰美式强行吊着！",
    anim: "anim-jelly",
    sfx: "boing"
  },
  ears: {
    title: "双耳 · 加班红温散热器",
    avatar: "🔥",
    bubble: "刚听完老板画的三个大饼，双耳正在超频散热，请勿拍打！",
    anim: "anim-zap",
    sfx: "zap"
  },
  belly: {
    title: "肚腩 · 隔夜火锅波波罐",
    avatar: "🍲",
    bubble: "Duang~ 里面装的根本不是腹肌，是去年冬天攒下的牛油火锅底料和全糖波波！",
    anim: "anim-jelly",
    sfx: "boing"
  },
  legs: {
    title: "双腿 · 工位无意识抖腿马达",
    avatar: "🦵",
    bubble: "每分钟自动震动 180 次，不仅能缓解焦虑，还能顺便给脚底板的凉拖鞋发电！",
    anim: "anim-zap",
    sfx: "boing"
  }
};

const CHAPTERS = [
  {
    id: 1,
    organ: "口腔蹦迪厅",
    time: "01:30",
    host: "体外阿哲：边刷短视频边猛吸一口冰镇全糖波波！",
    bgHex: 0xff4769,
    fogHex: 0x4a0e2e,
    npcAvatar: "🦷",
    npcName: "智齿老大爷 · 歪脖老赵",
    dialog: "“哟，新来的黑糖波波？我只负责长歪和半夜发炎，干活是不可能的。趁上下臼齿还没合拢，看准空隙冲过去！”",
    mgType: "timing",
    mgInstruction: "看准绿色安全区，点击定格躲开臼齿！",
    dropItem: "🦷老赵的金牙",
    choices: [
      { text: "🚀 顺着舌苔滑梯冲向【第2站·扁桃体安检】", nextChapter: 2 }
    ]
  },
  {
    id: 2,
    organ: "扁桃体安检门",
    time: "01:35",
    host: "体外阿哲：吸管吸太猛呛了一口，喉咙微微发痒…",
    bgHex: 0xf43f5e,
    fogHex: 0x3b0764,
    npcAvatar: "👮",
    npcName: "白细胞保安队长 · 白胖",
    dialog: "“站住！凌晨一点半还有可疑颗粒闯关？快帮我把潜伏在奶茶里的 3 个熬夜细菌揪出来，否则全员拉响警报！”",
    mgType: "target",
    mgInstruction: "点击上方 3D 视窗里漂浮的 3 个绿色细菌！",
    targetCount: 3,
    dropItem: "🪪白胖保安证",
    choices: [
      { text: "👮 持证正规通行 ➡️【第3站·咽喉十字路口】", nextChapter: 3 },
      { text: "😈 调皮溜进左边免票【气管风洞】", endingId: "end_sneeze" }
    ]
  },
  {
    id: 3,
    organ: "咽喉十字路口 & 食道过山车",
    time: "01:42",
    host: "体外阿哲：仰头灌了一大口冰可乐，打了个长嗝！",
    bgHex: 0xa855f7,
    fogHex: 0x2e1065,
    npcAvatar: "🚦",
    npcName: "会厌交警 · 瞌睡老张",
    dialog: "“哈欠……差点把气管大门当成食道打开！前面食道过山车正在经历可乐气泡逆流，快狂戳屏幕稳住潜艇！”",
    mgType: "mash",
    mgInstruction: "狂戳按钮抵抗可乐气泡逆流！",
    dropItem: "🫧可乐推进器",
    choices: [
      { text: "🎢 一路俯冲掉进【第4站·胃部温泉大澡堂】", nextChapter: 4 }
    ]
  },
  {
    id: 4,
    organ: "胃部温泉大澡堂",
    time: "01:55",
    host: "体外阿哲：吃完宵夜怕长胖，又吞了两片健胃消食片…",
    bgHex: 0x84cc16,
    fogHex: 0x1a2e05,
    npcAvatar: "👨‍🍳",
    npcName: "胃大厨 · 崩溃老胃",
    dialog: "“这祖宗到底想干嘛？！冰奶茶配变态辣火锅，最后还砸两片消食片！胃酸水位暴涨，快把食材和垃圾分拣开！”",
    mgType: "sort",
    mgInstruction: "分拣 3 件胃里漂浮物（左排毒 / 右吸收）",
    sortQueue: [
      { icon: "🌶️", name: "隔夜变态辣油", correct: "left" },
      { icon: "🧋", name: "Q弹黑糖珍珠", correct: "right" },
      { icon: "💊", name: "过期健胃消食片", correct: "left" }
    ],
    dropItem: "🧪抗酸粘液瓶",
    triggerFollowHook: true,
    choices: [
      { text: "🚪 穿过幽门进入【第5站·十二指肠十字街】", nextChapter: 5 }
    ]
  },
  {
    id: 5,
    organ: "幽门收费站 & 十二指肠",
    time: "02:10",
    host: "体外阿哲：躺在床上准备睡觉，突然想起明天早会PPT没做…",
    bgHex: 0xf59e0b,
    fogHex: 0x451a03,
    npcAvatar: "🚧",
    npcName: "幽门铁面收费员 · 老铁",
    dialog: "“深夜十二指肠严禁超速！想拿到通往肝脏与大脑指挥部的跨界路条，先在红色警戒线前精准踩一脚刹车！”",
    mgType: "timing",
    mgInstruction: "看准绿色安全区，精准踩下幽门刹车！",
    dropItem: "🎫血管高速通行证",
    choices: [
      { text: "🏭 右转拐进【第6站·肝脏午夜缝纫厂】", nextChapter: 6 }
    ]
  },
  {
    id: 6,
    organ: "肝脏午夜缝纫厂 & 胆囊室",
    time: "02:25",
    host: "体外阿哲：越想越精神，打开购物软件开始领凌晨大额券…",
    bgHex: 0x10b981,
    fogHex: 0x064e3b,
    npcAvatar: "🧵",
    npcName: "肝帝老大哥 · 秃头老李",
    dialog: "“说好十一点睡觉，两点半还在领满减券！害得我通宵踩缝纫机排毒！快帮我把 3 团熬夜黑气毒素点掉！”",
    mgType: "target",
    mgInstruction: "点击清除 3D 视窗里的 3 团熬夜毒素！",
    targetCount: 3,
    dropItem: "🔫胆汁高压水枪",
    choices: [
      { text: "🩸 缩小100倍潜入血管！前往【第7站·大脑指挥部】", nextChapter: 7 }
    ]
  },
  {
    id: 7,
    organ: "血液高架桥 & 恋爱脑指挥部",
    time: "02:45",
    host: "体外阿哲：听着伤感网抑云，手指悬在暗恋对象聊天框上方…",
    bgHex: 0x8b5cf6,
    fogHex: 0x2e1065,
    npcAvatar: "🧠",
    npcName: "理智小人 vs 恋爱脑小人",
    dialog: "“警报！恋爱脑小人抢走了键盘，正准备发‘在吗，睡了吗’！快狂戳屏幕配合理智小人拔掉他的深夜 Wi-Fi 插头！”",
    mgType: "mash",
    mgInstruction: "狂戳按钮！帮理智小人拔掉熬夜网线！",
    dropItem: "🔌断网插头",
    choices: [
      { text: "😴 成功断网！阿哲秒睡，滑向【第8站·小肠绒毛夜市】", nextChapter: 8 },
      { text: "💘 放任发送表白消息（触发隐藏社死结局）", endingId: "end_lovebrain" }
    ]
  },
  {
    id: 8,
    organ: "小肠绒毛夜市",
    time: "06:30",
    host: "体外阿哲：睡梦中砸吧嘴，小肠正在疯狂吸收昨夜热量…",
    bgHex: 0xec4899,
    fogHex: 0x500724,
    npcAvatar: "🐙",
    npcName: "绒毛夜市摊主 · 胖婶",
    dialog: "“来来来，全糖珍珠的热量别浪费，全给你变成腰间游泳圈！快把高热量糖分全分拣到垃圾桶，保卫阿哲的腰围！”",
    mgType: "sort",
    mgInstruction: "保卫腰围！垃圾热量丢左边，维生素放右边",
    sortQueue: [
      { icon: "🧁", name: "反式脂肪酸奶油", correct: "left" },
      { icon: "🥬", name: "唯一一片青菜叶", correct: "right" },
      { icon: "🥤", name: "双倍芝士奶盖", correct: "left" }
    ],
    dropItem: "📏微米小蛮腰勋章",
    choices: [
      { text: "🏃 逃出夜市，前往【第9站·盲肠与阑尾死胡同】", nextChapter: 9 },
      { text: "🛋️ 躺平被吸收，在肚腩永久安家", endingId: "end_fat" }
    ]
  },
  {
    id: 9,
    organ: "盲肠死胡同 & 阑尾躺平屋",
    time: "07:50",
    host: "体外阿哲：闹钟响了三遍才惊醒，胡乱套上裤子冲向地铁站！",
    bgHex: 0x14b8a6,
    fogHex: 0x134e4a,
    npcAvatar: "💣",
    npcName: "阑尾躺平青年 · 阿尾",
    dialog: "“嘘！千万别把昨晚那颗辣椒籽掉进我这死胡同里！看准绿色拆弹区，把这颗定时辣椒炸弹稳稳送走！”",
    mgType: "timing",
    mgInstruction: "看准绿色安全区，拆掉阑尾辣椒籽危机！",
    dropItem: "🧯黄金灭火器",
    choices: [
      { text: "🚇 抵达终局！【第10站·结肠早高峰与括约肌保卫战】", nextChapter: 10 }
    ]
  },
  {
    id: 10,
    organ: "结肠早高峰 & 括约肌终局",
    time: "08:15",
    host: "体外阿哲：早高峰地铁 3 号线挤成沙丁鱼罐头，离公司还有 3 站，肚子突然剧痛！",
    bgHex: 0xff4769,
    fogHex: 0x4c0519,
    npcAvatar: "🫡",
    npcName: "括约肌老将军 · 铁闸",
    dialog: "“全体都有！内部压强已突破 1000%，冰美式与变态辣正在联合冲锋！死守最后 3 站地铁，撑住就是人生赢家！”",
    mgType: "mash",
    mgInstruction: "最终BOSS战！狂戳死守括约肌防线！",
    dropItem: "🏆早高峰生存勋章",
    choices: [
      { text: "🚽 冲进公司带薪厕所！（解锁顺畅金奖结局）", endingId: "end_toilet" },
      { text: "💨 化作一缕轻烟，在满员电梯深藏功与名", endingId: "end_fart" },
      { text: "🔥 释放昨晚【🌶️变态辣锅】终极奥义！", endingId: "end_spicy", requireBuff: "chili" }
    ]
  }
];

const ENDINGS = {
  end_sneeze: {
    code: "#01",
    rarity: "SR 级奇葩出口",
    title: "【人间喷嚏加农炮】",
    icon: "🤧",
    desc: "你调皮钻进了左边的气管风洞，被纤毛保洁阿姨当成可疑异物，伴随一声震耳欲聋的“阿嚏”，以160km/h时速从鼻孔弹射出局！",
    spoiler: "下次在扁桃体安检门选择正规通道，就能深入胃部与大脑指挥部！"
  },
  end_lovebrain: {
    code: "#02",
    rarity: "SSR 级社死名场面",
    title: "【凌晨三点撤回失败】",
    icon: "📱",
    desc: "你纵容恋爱脑小人发出了一段 200 字小作文，结果超过 2 分钟无法撤回！阿哲在床上用脚趾抠出了一座三室一厅。",
    spoiler: "第7站帮理智小人拔掉网线，就能顺利挺进早高峰终局保卫战！"
  },
  end_fat: {
    code: "#03",
    rarity: "R 级佛系归宿",
    title: "【腰间盘的钉子户】",
    icon: "🍩",
    desc: "你被热情的小肠绒毛成功挽留，光荣转化为高贵的脂肪细胞，从此在阿哲的肚腩上永久安家，夏天负责随风摇摆。",
    spoiler: "坚持闯过第10站结肠早高峰，能解锁更刺激的带薪厕所结局！"
  },
  end_toilet: {
    code: "#04",
    rarity: "SSR 级打工人巅峰",
    title: "【带薪拉屎五星金奖】",
    icon: "🚽",
    desc: "在括约肌老将军的死守下，阿哲成功打卡进公司并冲进 1 号隔间！伴随一声清脆的冲水声，他露出了打工人一天中最欣慰的微笑。",
    spoiler: "行前投喂【🌶️变态辣锅】并闯到第10站，可解锁隐藏 UR 级结局！"
  },
  end_fart: {
    code: "#05",
    rarity: "SR 级无声刺客",
    title: "【早高峰电梯社交刺客】",
    icon: "💨",
    desc: "你机智地搭乘肠道甲烷顺风车，化作一缕无声却极具存在感的轻烟，在满员电梯里悄然释放，深藏功与名。",
    spoiler: "试试解锁全部 8 个奇葩出口图鉴，看看还能从哪里逃出来！"
  },
  end_spicy: {
    code: "#06",
    rarity: "UR 级传说隐藏结局",
    title: "【红莲业火·喷射战士】",
    icon: "🚀",
    desc: "行前投喂的【变态辣火锅】在终局彻底觉醒！你化身一道炽热的红莲脉冲，带着阿哲体验了什么叫真正的灵魂升天。",
    spoiler: "恭喜解锁最高稀有度 UR 结局！快生成海报发小红书晒图吧！"
  },
  end_shield_god: {
    code: "#07",
    rarity: "UR 级黄金VIP结局",
    title: "【金钟罩养生修仙王】",
    icon: "👑",
    desc: "凭借关注领取的 200% 黄金护盾，你帮阿哲净化了所有熬夜毒素，阿哲破天荒在早高峰地铁上神清气爽地背起了英语单词！",
    spoiler: "已解锁黄金护盾专属路线！"
  },
  end_coffee_rush: {
    code: "#08",
    rarity: "SR 级心率狂飙结局",
    title: "【冰美式永动机】",
    icon: "⚡",
    desc: "行前灌下的冰美式让心脏蹦迪到了 160 迈，你顺着主动脉直接冲上了阿哲的头顶，把他仅剩的三根呆毛电成了爆炸头！",
    spoiler: "试试不同行前投喂道具，体验更多身体奇遇！"
  }
};

/* ==========================================================================
   3. STATE MANAGEMENT & LOCAL STORAGE
========================================================================== */
function safeEndings() {
  try {
    var v = JSON.parse(localStorage.getItem("azhe_endings") || "[]");
    return Array.isArray(v) ? v : [];
  } catch (e) { return []; }
}

let state = {
  currentChapter: 1,
  maxChapter: 1,
  shield: 100,
  buff: "boba",
  buffName: "普通黑糖珍珠",
  xray: false,
  followed: false,
  followPending: null,
  inventory: [],
  unlockedEndings: safeEndings(),
  mgDone: false,
  mgCount: 0,
  timingPos: 0,
  timingDir: 1,
  timingTimer: null,
  mashVal: 25,
  mashTimer: null,
  sortIdx: 0,
  lastRankSummary: "",
  lastDialog: "",
  score: 0,
  ending: null
};

function updateHUD() {
  document.getElementById("shield-badge").textContent = `🛡️${state.shield}%`;
  document.getElementById("ending-count").textContent = state.unlockedEndings.length;

  const invBar = document.getElementById("inventory-bar");
  if (state.inventory.length === 0) {
    invBar.innerHTML = `<span class="text-[10px] font-black text-white/75 shrink-0">🎒战利品:</span><span class="px-2 py-0.5 rounded-full bg-white/15 text-white text-[10px] font-bold">暂无（通关关卡可掉落）</span>`;
  } else {
    invBar.innerHTML = `<span class="text-[10px] font-black text-white/75 shrink-0">🎒战利品:</span>` +
      state.inventory.map(item => `<span class="px-2 py-0.5 rounded-full bg-[#FFBE0B] text-[#1E1B2E] text-[10px] font-black shrink-0">${item}</span>`).join("");
  }
}

/* ==========================================================================
   4. STAGE 1: EXTERIOR INTERACTIONS & EYE TRACKING
========================================================================== */
document.addEventListener("pointermove", (e) => {
  const stageExt = document.getElementById("stage-exterior");
  if (stageExt.classList.contains("hidden")) return;
  const rect = stageExt.getBoundingClientRect();
  const dx = Math.max(-1, Math.min(1, (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)));
  const dy = Math.max(-1, Math.min(1, (e.clientY - (rect.top + rect.height * 0.42)) / (rect.height / 2)));
  const ox = dx * 5;
  const oy = dy * 4;

  const pl = document.getElementById("pupil-left");
  const pr = document.getElementById("pupil-right");
  if (pl && pr) {
    pl.setAttribute("cx", 102 + ox);
    pl.setAttribute("cy", 80 + oy);
    pr.setAttribute("cx", 158 + ox);
    pr.setAttribute("cy", 80 + oy);
  }
});

function pokePart(partKey) {
  const data = EXTERIOR_PARTS[partKey];
  if (!data) return;
  playSFX(data.sfx);

  document.getElementById("ext-part-title").textContent = data.title;
  document.getElementById("ext-avatar").textContent = data.avatar;
  document.getElementById("ext-bubble").textContent = data.bubble;

  const svgBox = document.getElementById("azhe-svg-box");
  svgBox.classList.remove("anim-jelly", "anim-zap");
  void svgBox.offsetWidth;
  svgBox.classList.add(data.anim);
}

function toggleXray() {
  state.xray = !state.xray;
  playSFX("pop");
  const shell = document.getElementById("app-shell");
  const btn = document.getElementById("btn-xray");
  if (state.xray) {
    shell.classList.add("xray-active");
    btn.textContent = "🩻 X光透视: 开";
    btn.classList.add("bg-[#6C2BD9]", "text-white");
    document.getElementById("ext-bubble").textContent = "透视镜已开启！快看胃部大澡堂里，胃大厨正在疯狂加班搅拌波波！";
  } else {
    shell.classList.remove("xray-active");
    btn.textContent = "🩻 X光透视: 关";
    btn.classList.remove("bg-[#6C2BD9]", "text-white");
  }
}

function feedItem(buffKey, label, desc) {
  state.buff = buffKey;
  state.buffName = label;
  playSFX("pop");

  if (buffKey === "boba") state.shield = Math.max(state.shield, 120);
  if (buffKey === "coffee") state.shield = Math.max(state.shield, 110);

  document.getElementById("active-buff-label").textContent = `当前装备：${label}`;
  document.getElementById("ext-part-title").textContent = `投喂成功 · ${label}`;
  document.getElementById("ext-avatar").textContent = "😋";
  document.getElementById("ext-bubble").textContent = `咕咚！阿哲一口吞下了【${label}】（${desc}）！现在点击嘴巴马上开始漂流！`;
  updateHUD();

  const svgBox = document.getElementById("azhe-svg-box");
  svgBox.classList.remove("anim-jelly");
  void svgBox.offsetWidth;
  svgBox.classList.add("anim-jelly");
}

function enterMouth() {
  activateAudio();
  startBGM();
  connectBgmToMaster();
  playSFX("dive");
  const svgBox = document.getElementById("azhe-svg-box");
  svgBox.classList.remove("anim-float");
  svgBox.classList.add("anim-dive");

  setTimeout(() => {
    svgBox.classList.remove("anim-dive");
    svgBox.classList.add("anim-float");
    document.getElementById("stage-exterior").classList.add("hidden");
    const interior = document.getElementById("stage-interior");
    interior.classList.remove("hidden");
    interior.classList.add("flex");
    document.getElementById("header-sub").textContent = "第一人称潜艇内腔模式";

    initThreeTunnel();
    loadChapter(1);
  }, 560);
}

function returnToExterior() {
  clearMiniTimers();
  document.getElementById("stage-interior").classList.add("hidden");
  document.getElementById("stage-interior").classList.remove("flex");
  document.getElementById("stage-exterior").classList.remove("hidden");
  document.getElementById("header-sub").textContent = "体外怪癖体检模式";
  document.getElementById("host-time").textContent = "01:30";
  document.getElementById("host-status").textContent = "体外阿哲：正在等待你的下一次点击体验…";
}

/* ==========================================================================
   5. THREE.JS REAL-TIME 3D ORGAN TUNNEL ENGINE
========================================================================== */
let scene, camera, renderer, tunnelMesh, ringGroup, particleGroup;
let threeReady = false;
let camYaw = 0, camPitch = 0, isDragging = false, lastX = 0, lastY = 0;
let tunnelProgress = 0;

function initThreeTunnel() {
  if (threeReady) return;
  const canvas = document.getElementById("three-canvas");
  if (!window.THREE) {
    document.getElementById("css-tunnel-fallback").classList.remove("hidden");
    return;
  }

  try {
    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x4a0e2e, 0.045);

    const w = canvas.clientWidth || 390;
    const h = canvas.clientHeight || 700;
    camera = new THREE.PerspectiveCamera(70, w / h, 0.1, 100);

    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    const points = [];
    for (let i = 0; i <= 20; i++) {
      const z = -i * 6;
      const x = Math.sin(i * 0.45) * 3.2;
      const y = Math.cos(i * 0.35) * 2.4;
      points.push(new THREE.Vector3(x, y, z));
    }
    const curve = new THREE.CatmullRomCurve3(points);
    const tubeGeo = new THREE.TubeGeometry(curve, 120, 3.6, 24, false);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0xff4769,
      roughness: 0.45,
      metalness: 0.1,
      side: THREE.BackSide,
      wireframe: false
    });
    tunnelMesh = new THREE.Mesh(tubeGeo, tubeMat);
    scene.add(tunnelMesh);

    ringGroup = new THREE.Group();
    for (let i = 1; i < 20; i++) {
      const pt = curve.getPointAt(i / 20);
      const tangent = curve.getTangentAt(i / 20);
      const rGeo = new THREE.TorusGeometry(3.15, 0.14, 10, 32);
      const rMat = new THREE.MeshBasicMaterial({ color: 0xffbe0b, transparent: true, opacity: 0.45 });
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.position.copy(pt);
      ring.lookAt(pt.clone().add(tangent));
      ringGroup.add(ring);
    }
    scene.add(ringGroup);

    particleGroup = new THREE.Group();
    const pGeo = new THREE.SphereGeometry(0.22, 12, 12);
    for (let i = 0; i < 45; i++) {
      const pMat = new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x1e1b2e : 0xffffff });
      const p = new THREE.Mesh(pGeo, pMat);
      const t = Math.random();
      const pt = curve.getPointAt(t);
      p.position.set(
        pt.x + (Math.random() - 0.5) * 3.5,
        pt.y + (Math.random() - 0.5) * 3.5,
        pt.z
      );
      particleGroup.add(p);
    }
    scene.add(particleGroup);

    const ambient = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambient);
    const pointLight = new THREE.PointLight(0xffbe0b, 1.4, 30);
    scene.add(pointLight);

    const viewport = document.getElementById("cockpit-viewport");
    viewport.addEventListener("pointerdown", (e) => {
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    });
    window.addEventListener("pointermove", (e) => {
      if (!isDragging) return;
      camYaw -= (e.clientX - lastX) * 0.006;
      camPitch -= (e.clientY - lastY) * 0.006;
      camYaw = Math.max(-0.65, Math.min(0.65, camYaw));
      camPitch = Math.max(-0.45, Math.min(0.45, camPitch));
      lastX = e.clientX;
      lastY = e.clientY;
    });
    window.addEventListener("pointerup", () => { isDragging = false; });

    threeReady = true;
    animateThree(curve, pointLight);
  } catch (err) {
    document.getElementById("css-tunnel-fallback").classList.remove("hidden");
  }
}

function animateThree(curve, pointLight) {
  requestAnimationFrame(() => animateThree(curve, pointLight));
  if (!threeReady || document.getElementById("stage-interior").classList.contains("hidden")) return;

  tunnelProgress += 0.0022;
  if (tunnelProgress > 0.85) tunnelProgress = 0.05;

  const pos = curve.getPointAt(tunnelProgress);
  const look = curve.getPointAt(Math.min(0.98, tunnelProgress + 0.06));
  camera.position.copy(pos);
  pointLight.position.copy(pos);

  camera.lookAt(look);
  camera.rotation.y += camYaw;
  camera.rotation.x += camPitch;

  renderer.render(scene, camera);
}

function updateThreeTheme(bgHex, fogHex) {
  if (!threeReady || !tunnelMesh) return;
  tunnelMesh.material.color.setHex(bgHex);
  scene.fog.color.setHex(fogHex);
  scene.background = new THREE.Color(fogHex);
}

/* ==========================================================================
   6. CHAPTER ENGINE & 4 INTERACTIVE MINI-GAMES
========================================================================== */
function clearMiniTimers() {
  if (state.timingTimer) clearInterval(state.timingTimer);
  if (state.mashTimer) clearInterval(state.mashTimer);
}

function loadChapter(chId) {
  clearMiniTimers();
  const ch = CHAPTERS.find(c => c.id === chId) || CHAPTERS[0];
  state.currentChapter = ch.id;
  state.maxChapter = Math.max(state.maxChapter || 1, ch.id);
  state.mgDone = false;
  state.mgCount = 0;
  state.lastDialog = ch.dialog;

  document.getElementById("host-time").textContent = ch.time;
  document.getElementById("host-status").textContent = ch.host;
  document.getElementById("chapter-badge").textContent = `第 ${ch.id}/10 站`;
  document.getElementById("organ-title").textContent = ch.organ;

  updateThreeTheme(ch.bgHex, ch.fogHex);

  if (ch.id === 4 || ch.id === 10) {
    document.getElementById("splatter-layer").classList.remove("hidden");
  } else {
    document.getElementById("splatter-layer").classList.add("hidden");
  }

  document.getElementById("npc-avatar").textContent = ch.npcAvatar;
  document.getElementById("npc-name").textContent = ch.npcName;
  document.getElementById("npc-dialog").textContent = ch.dialog;

  document.getElementById("minigame-box").classList.remove("hidden");
  document.getElementById("choices-box").classList.add("hidden");
  document.getElementById("mg-timing").classList.add("hidden");
  document.getElementById("mg-target").classList.add("hidden");
  document.getElementById("mg-sort").classList.add("hidden");
  document.getElementById("mg-mash").classList.add("hidden");
  document.getElementById("target-arena").innerHTML = "";
  document.getElementById("mg-instruction").textContent = ch.mgInstruction;

  if (ch.mgType === "timing") {
    document.getElementById("mini-type-tag").textContent = "🎯时机定格";
    document.getElementById("mg-progress").textContent = "0 / 1";
    document.getElementById("mg-timing").classList.remove("hidden");
    state.timingPos = 0;
    state.timingDir = 1;
    state.timingTimer = setInterval(() => {
      state.timingPos += state.timingDir * 3.5;
      if (state.timingPos >= 94) { state.timingPos = 94; state.timingDir = -1; }
      if (state.timingPos <= 0) { state.timingPos = 0; state.timingDir = 1; }
      document.getElementById("timing-cursor").style.left = state.timingPos + "%";
    }, 25);
  } else if (ch.mgType === "target") {
    document.getElementById("mini-type-tag").textContent = "🦠清除移动靶";
    document.getElementById("mg-progress").textContent = `0 / ${ch.targetCount}`;
    document.getElementById("mg-target").classList.remove("hidden");
    spawnTargets(ch.targetCount);
  } else if (ch.mgType === "sort") {
    document.getElementById("mini-type-tag").textContent = "⚖️左右分拣";
    state.sortIdx = 0;
    document.getElementById("mg-progress").textContent = `0 / ${ch.sortQueue.length}`;
    document.getElementById("mg-sort").classList.remove("hidden");
    renderSortItem(ch);
  } else if (ch.mgType === "mash") {
    document.getElementById("mini-type-tag").textContent = "⚡狂戳抗压";
    state.mashVal = 28;
    document.getElementById("mg-progress").textContent = "28%";
    document.getElementById("mash-bar").style.width = "28%";
    document.getElementById("mg-mash").classList.remove("hidden");
    state.mashTimer = setInterval(() => {
      state.mashVal = Math.max(8, state.mashVal - 2.5);
      document.getElementById("mash-bar").style.width = state.mashVal + "%";
      document.getElementById("mg-progress").textContent = Math.round(state.mashVal) + "%";
    }, 120);
  }
}

function handleTimingTap() {
  if (state.mgDone) return;
  if (state.timingPos >= 32 && state.timingPos <= 66) {
    playSFX("win");
    document.getElementById("mg-progress").textContent = "1 / 1 ✅";
    completeChapterMiniGame();
  } else {
    playSFX("zap");
    document.getElementById("mg-instruction").textContent = "❌ 差一点！再试一次，瞄准中间绿色区！";
  }
}

function spawnTargets(count) {
  const arena = document.getElementById("target-arena");
  arena.innerHTML = "";
  for (let i = 0; i < count; i++) {
    const btn = document.createElement("button");
    btn.className = "neo-btn absolute w-14 h-14 rounded-full bg-[#84CC16] text-2xl flex items-center justify-center animate-bounce";
    btn.style.left = (12 + i * 28 + Math.random() * 8) + "%";
    btn.style.top = (15 + (i % 2) * 42) + "%";
    btn.textContent = "🦠";
    btn.onclick = () => {
      if (btn.dataset.hit) return;
      btn.dataset.hit = "1";
      playSFX("pop");
      btn.textContent = "💥";
      btn.classList.add("opacity-0", "scale-150", "transition-all");
      state.mgCount++;
      document.getElementById("mg-progress").textContent = `${state.mgCount} / ${count}`;
      if (state.mgCount >= count) {
        setTimeout(() => completeChapterMiniGame(), 220);
      }
    };
    arena.appendChild(btn);
  }
}

function renderSortItem(ch) {
  const item = ch.sortQueue[state.sortIdx];
  document.getElementById("sort-item-icon").textContent = item.icon;
  document.getElementById("sort-item-name").textContent = item.name;
}

function handleSortChoice(dir) {
  if (state.mgDone) return;
  const ch = CHAPTERS.find(c => c.id === state.currentChapter);
  const item = ch.sortQueue[state.sortIdx];
  if (item.correct === dir) {
    playSFX("pop");
    state.sortIdx++;
    document.getElementById("mg-progress").textContent = `${state.sortIdx} / ${ch.sortQueue.length}`;
    if (state.sortIdx >= ch.sortQueue.length) {
      completeChapterMiniGame();
    } else {
      renderSortItem(ch);
    }
  } else {
    playSFX("zap");
    document.getElementById("mg-instruction").textContent = "❌ 分错啦！看清楚是毒素还是营养再丢！";
  }
}

function handleMashTap() {
  if (state.mgDone) return;
  playSFX("pop");
  state.mashVal = Math.min(100, state.mashVal + 14);
  document.getElementById("mash-bar").style.width = state.mashVal + "%";
  document.getElementById("mg-progress").textContent = Math.round(state.mashVal) + "%";
  if (state.mashVal >= 100) {
    completeChapterMiniGame();
  }
}

function completeChapterMiniGame() {
  clearMiniTimers();
  state.mgDone = true;
  playSFX("win");

  const ch = CHAPTERS.find(c => c.id === state.currentChapter);
  if (ch.dropItem && !state.inventory.includes(ch.dropItem)) {
    state.inventory.push(ch.dropItem);
    updateHUD();
  }

  showMiniGameClear(ch);
}

function showMiniGameClear(ch) {
  const overlay = document.getElementById("mg-clear");
  const num = document.getElementById("mg-clear-num");
  const sub = document.getElementById("mg-clear-sub");
  if (!overlay || !num) { renderChapterChoices(ch); return; }

  num.textContent = ch.mgType === "mash" ? "100" : "100%";
  sub.textContent = "挑战成功 · 获得【" + (ch.dropItem || "战利品") + "】";
  overlay.classList.remove("hidden");
  num.classList.remove("mg-pop");
  void num.offsetWidth;
  num.classList.add("mg-pop");

  let closed = false;
  let canClose = false;
  setTimeout(function () { canClose = true; }, 450);

  function finish() {
    if (!canClose || closed) return;
    closed = true;
    overlay.classList.add("hidden");
    renderChapterChoices(ch);
  }
  overlay.onclick = finish;
  setTimeout(finish, 1700);
}

function renderChapterChoices(ch) {
  document.getElementById("minigame-box").classList.add("hidden");
  const choicesBox = document.getElementById("choices-box");
  choicesBox.classList.remove("hidden");
  choicesBox.innerHTML = `<div class="text-[11px] font-black text-[#00C49A]">✅ 挑战成功！获得战利品【${ch.dropItem}】，请选择前进路线：</div>`;
  // 短暂锁定路线按钮，避免连点手指落到刚出现的按钮上
  choicesBox.style.pointerEvents = "none";
  setTimeout(function () { choicesBox.style.pointerEvents = ""; }, 700);

  ch.choices.forEach(choice => {
    if (choice.requireBuff && state.buff !== choice.requireBuff) return;
    const btn = document.createElement("button");
    btn.className = "neo-btn w-full py-2.5 px-3 rounded-xl bg-[#FFBE0B] text-[#1E1B2E] font-black text-xs text-left flex items-center justify-between";
    btn.innerHTML = `<span>${choice.text}</span><span>➡️</span>`;
    btn.onclick = () => {
      if (choice.endingId) {
        triggerEnding(choice.endingId);
      } else if (ch.triggerFollowHook && !state.followed) {
        openFollowModal(false, choice.nextChapter);
      } else {
        loadChapter(choice.nextChapter);
      }
    };
    choicesBox.appendChild(btn);
  });

  if (ch.id === 10 && state.followed) {
    const vipBtn = document.createElement("button");
    vipBtn.className = "neo-btn w-full py-2.5 px-3 rounded-xl bg-[#6C2BD9] text-white font-black text-xs text-left flex items-center justify-between";
    vipBtn.innerHTML = `<span>👑 带着 200% 黄金护盾，直冲终极净化！</span><span>UR</span>`;
    vipBtn.onclick = () => triggerEnding("end_shield_god");
    choicesBox.appendChild(vipBtn);
  }
  if (ch.id === 10 && state.buff === "coffee") {
    const coffeeBtn = document.createElement("button");
    coffeeBtn.className = "neo-btn w-full py-2.5 px-3 rounded-xl bg-[#38BDF8] text-[#1E1B2E] font-black text-xs text-left flex items-center justify-between";
    coffeeBtn.innerHTML = `<span>☕ 引爆行前【冰美式】心率200迈冲向头顶！</span><span>SR</span>`;
    coffeeBtn.onclick = () => triggerEnding("end_coffee_rush");
    choicesBox.appendChild(coffeeBtn);
  }
}

function wipeWindshield() {
  playSFX("boing");
  const fx = document.getElementById("wiper-effect");
  if (fx) {
    fx.classList.remove("hidden");
    fx.classList.remove("active");
    void fx.offsetWidth;
    fx.classList.add("active");
    setTimeout(function () {
      fx.classList.add("hidden");
      fx.classList.remove("active");
    }, 1200);
  }
  const layer = document.getElementById("splatter-layer");
  if (layer && !layer.classList.contains("hidden")) {
    layer.style.transition = "opacity .28s ease";
    layer.style.opacity = "0";
    setTimeout(function () {
      layer.classList.add("hidden");
      layer.style.opacity = "";
      layer.style.transition = "";
    }, 320);
  }
  toast("雨刮器刮干净了，继续冲！");
}

/* ==========================================================================
   7. FOLLOW-GATE CONVERSION HOOK (第4关高潮转换钩子)
========================================================================== */
let pendingNextChapter = 5;

function openFollowModal(isPreview = false, nextCh = 5) {
  playSFX("zap");
  pendingNextChapter = nextCh;
  document.getElementById("modal-follow").classList.remove("hidden");
}

function claimFollowReward() {
  const grant = () => {
    playSFX("win");
    state.followed = true;
    try { localStorage.setItem("ggemu_author_followed", "1"); } catch (_) {}
    syncFragileFollowUI(true);
    state.shield = 200;
    if (!state.inventory.includes("👑金卡贴纸")) {
      state.inventory.push("👑金卡贴纸");
    }
    updateHUD();
    document.getElementById("modal-follow").classList.add("hidden");

    if (!document.getElementById("stage-interior").classList.contains("hidden")) {
      loadChapter(pendingNextChapter);
    } else {
      document.getElementById("ext-bubble").textContent = "已免费领取【200%黄金护盾 + 金卡贴纸】，点右上角「···」关注主页看更多新作";
    }
  };

  grant();
}

function skipFollowReward() {
  document.getElementById("modal-follow").classList.add("hidden");
  if (!document.getElementById("stage-interior").classList.contains("hidden")) {
    loadChapter(pendingNextChapter);
  }
}

/* ==========================================================================
   8. ENDING REPORT CARD & CANVAS POSTER GENERATOR
========================================================================== */
function triggerEnding(endingId) {
  clearMiniTimers();
  playSFX("win");
  const end = ENDINGS[endingId] || ENDINGS.end_toilet;

  if (!state.unlockedEndings.includes(endingId)) {
    state.unlockedEndings.push(endingId);
    localStorage.setItem("azhe_endings", JSON.stringify(state.unlockedEndings));
  }
  updateHUD();

  document.getElementById("stage-interior").classList.add("hidden");
  document.getElementById("stage-interior").classList.remove("flex");
  const stageEnd = document.getElementById("stage-ending");
  stageEnd.classList.remove("hidden");
  stageEnd.classList.add("flex");
  document.getElementById("poster-preview-wrap").classList.add("hidden");

  document.getElementById("end-rarity").textContent = end.rarity;
  document.getElementById("end-code").textContent = `图鉴编号 ${end.code}`;
  document.getElementById("end-title").textContent = end.title;
  document.getElementById("end-icon").textContent = end.icon;
  document.getElementById("end-desc").textContent = end.desc;
  document.getElementById("end-stat-ch").textContent = `第 ${state.currentChapter} 站`;
  document.getElementById("end-stat-shield").textContent = `${state.shield}%`;
  document.getElementById("end-stat-items").textContent = `${state.inventory.length} 件`;
  document.getElementById("end-spoiler").textContent = end.spoiler;

  state.ending = { id: endingId, title: end.title, rarity: end.rarity, desc: end.desc, icon: end.icon };

  // 真实提交小红书排行榜；没有端内接口时只记本机最高分
  const score = computeScore(end);
  state.score = score;
  const nameEl = document.getElementById("end-rank-title");
  const subEl = document.getElementById("end-rank-sub");
  const avatarEl = document.getElementById("end-user-avatar");
  if (nameEl) nameEl.textContent = "@读取账号中 · 正在同步榜单";
  if (subEl) subEl.textContent = "耐造指数 " + score + " 分 · 正在读取小红书榜单";
  if (avatarEl) avatarEl.textContent = "薯";

  const rankPromise = (window.FragileRank && typeof FragileRank.submitScore === "function")
    ? FragileRank.submitScore(score, end.title)
    : Promise.resolve({ summary: "本机最高 " + score + " 分", sub: "本机记录已更新", mode: "local", score: score });

  rankPromise.then(function (r) {
    state.lastRankSummary = r.summary || "";
    if (nameEl) nameEl.textContent = r.summary || "成绩已记录";
    if (subEl) subEl.textContent = r.sub || ("耐造指数 " + score + " 分");
    const profile = window.FragileRank ? FragileRank.getProfile() : null;
    if (avatarEl && profile && profile.nickname) avatarEl.textContent = profile.nickname.charAt(0);
  }).catch(function () {
    if (nameEl) nameEl.textContent = "本机最高 " + score + " 分";
    if (subEl) subEl.textContent = "榜单同步失败，成绩已保存在本机";
  });

  setTimeout(maybeShowFragileNudgeBar, 1500);
}

function computeScore(end) {
  let rarityBonus = 100;
  if (end && end.rarity && end.rarity.indexOf("UR") >= 0) rarityBonus = 1000;
  else if (end && end.rarity && end.rarity.indexOf("SSR") >= 0) rarityBonus = 600;
  else if (end && end.rarity && end.rarity.indexOf("SR") >= 0) rarityBonus = 300;
  return (state.currentChapter * 120) + (state.shield * 5) + (state.inventory.length * 80) + rarityBonus;
}

function generateSharePoster() {
  playSFX("pop");
  const canvas = document.createElement("canvas");
  canvas.width = 750;
  canvas.height = 1000;
  const ctx = canvas.getContext("2d");

  const end = state.ending || { title: document.getElementById("end-title").textContent, rarity: document.getElementById("end-rarity").textContent, desc: document.getElementById("end-desc").textContent, icon: document.getElementById("end-icon").textContent };
  const profile = (window.FragileRank && FragileRank.getProfile()) || { nickname: "小红书玩家" };
  const best = (window.FragileRank && FragileRank.getBest()) || { score: state.score || 0 };
  const rankTag = state.lastRankSummary || ("@" + (profile.nickname || "小红书玩家") + " · 耐造指数 " + (state.score || best.score || 0));

  ctx.fillStyle = "#FFFDF7";
  ctx.fillRect(0, 0, 750, 1000);
  ctx.strokeStyle = "#1E1B2E";
  ctx.lineWidth = 10;
  ctx.strokeRect(28, 28, 694, 944);

  ctx.fillStyle = "#FF4769";
  ctx.fillRect(28, 28, 694, 110);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "900 34px -apple-system, 'PingFang SC', sans-serif";
  ctx.fillText("🧋 一口吞掉我 · 人体漂流诊断书", 56, 95);

  ctx.fillStyle = "#FFBE0B";
  ctx.fillRect(56, 165, 250, 46);
  ctx.fillStyle = "#1E1B2E";
  ctx.font = "900 22px -apple-system, 'PingFang SC', sans-serif";
  ctx.fillText(end.rarity || "SR", 72, 196);

  ctx.fillStyle = "#1E1B2E";
  ctx.fillRect(320, 165, 374, 46);
  ctx.fillStyle = "#FFBE0B";
  ctx.font = "900 18px -apple-system, 'PingFang SC', sans-serif";
  ctx.fillText(rankTag.slice(0, 24), 334, 195);

  ctx.textAlign = "center";
  ctx.font = "110px sans-serif";
  ctx.fillText(end.icon || "🧋", 375, 335);

  ctx.fillStyle = "#1E1B2E";
  ctx.font = "900 42px -apple-system, 'PingFang SC', sans-serif";
  ctx.fillText((end.title || "脆皮打工人").slice(0, 14), 375, 412);

  ctx.textAlign = "left";
  ctx.font = "bold 25px -apple-system, 'PingFang SC', sans-serif";
  ctx.fillStyle = "#334155";
  const desc = String(end.desc || "");
  let line = "", y = 478;
  for (let i = 0; i < desc.length; i++) {
    line += desc[i];
    if (ctx.measureText(line).width > 610 || i === desc.length - 1) {
      ctx.fillText(line, 65, y);
      line = "";
      y += 40;
      if (y > 690) break;
    }
  }

  ctx.fillStyle = "#F3E8FF";
  ctx.fillRect(56, 710, 638, 132);
  ctx.strokeStyle = "#1E1B2E";
  ctx.lineWidth = 4;
  ctx.strokeRect(56, 710, 638, 132);

  ctx.fillStyle = "#6C2BD9";
  ctx.font = "900 24px -apple-system, 'PingFang SC', sans-serif";
  ctx.fillText("小红书玩家：@" + (profile.nickname || "小红书玩家"), 78, 758);
  ctx.fillText("耐造分：" + (state.score || best.score || 0) + "   |   闯关深度：" + state.currentChapter + "/10 站", 78, 802);
  ctx.fillText("已解锁图鉴：" + state.unlockedEndings.length + "/8", 78, 838);

  ctx.fillStyle = "#1E1B2E";
  ctx.font = "900 22px -apple-system, 'PingFang SC', sans-serif";
  ctx.fillText("📸 存图发小红书，带话题 #Demo #TECHIRL", 65, 910);
  ctx.fillStyle = "#6C2BD9";
  ctx.font = "900 22px -apple-system, 'PingFang SC', sans-serif";
  ctx.fillText("Alex 游戏百宝箱 · #小红书小工具", 65, 944);

  state.posterDataUrl = canvas.toDataURL("image/png");
  document.getElementById("poster-img").src = state.posterDataUrl;
  document.getElementById("poster-preview-wrap").classList.remove("hidden");
  toast("海报已生成，可存相册或直接发笔记");
}

function currentPosterNote() {
  const end = state.ending || { title: "脆皮打工人" };
  return {
    title: ("钻进打工人肚子，我抽到了" + (end.title || "奇葩结局")).slice(0, 20),
    content: "从嘴巴钻进打工人身体，连闯 " + state.currentChapter + " 站，最后抽到「" + (end.title || "奇葩结局") + "」！\n耐造分 " + (state.score || 0) + " 分，已解锁 " + state.unlockedEndings.length + "/8 个结局。\n你也来试一口？\n\n#小红书小工具 #Demo #TECHIRL #脆皮打工人 #解压小游戏",
    image: state.posterDataUrl || ""
  };
}

function savePosterToAlbum() {
  if (!state.posterDataUrl) return;
  playSFX("pop");
  var poster = state.posterDataUrl;
  function fallback() { downloadDataUrl(poster, "fragile-human-poster.png"); }
  callNative("writeTempFile", { data: poster }, function (res) {
    var filePath = res && (res.filePath || res.tempFilePath || res.path);
    if (!filePath) { fallback(); return; }
    callNative("saveImageToPhotosAlbum", { filePath: filePath },
      function () { toast("海报已保存到相册"); }, fallback);
  }, function () {
    callNative("saveImageToPhotosAlbum", { filePath: poster },
      function () { toast("海报已保存到相册"); }, fallback);
  });
}

function sharePosterNote() {
  if (!state.posterDataUrl) { toast("请先生成海报"); return; }
  var note = currentPosterNote();
  var poster = state.posterDataUrl;
  function publish(imageUrl) {
    callNative("postNote", {
      title: note.title,
      content: note.content,
      pageType: "image_publish",
      mediaInfo: { image_resources: [{ url: imageUrl }] }
    }, function () { toast("已打开发布页"); }, function () {
      toast("发布页唤起失败，可先存相册再发");
      downloadDataUrl(poster, "fragile-human-poster.png");
    });
  }
  callNative("writeTempFile", { data: poster }, function (res) {
    var filePath = res && (res.filePath || res.tempFilePath || res.path);
    publish(filePath || poster);
  }, function () { publish(poster); });
}

function callNative(name, params, onOk, onFail) {
  var tool = window.xhs && window.xhs.miniTool;
  if (!tool || typeof tool[name] !== "function") {
    if (onFail) onFail();
    return;
  }
  var settled = false;
  function ok(res) { if (settled) return; settled = true; if (onOk) onOk(res); }
  function bad(err) { if (settled) return; settled = true; if (onFail) onFail(err); }
  var opts = {};
  Object.keys(params || {}).forEach(function (k) { opts[k] = params[k]; });
  opts.success = ok;
  opts.fail = bad;
  try {
    var ret = tool[name](opts);
    if (ret && typeof ret.then === "function") ret.then(ok, bad);
  } catch (e) { bad(e); }
}

function downloadDataUrl(dataUrl, filename) {
  try {
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    toast("图片已下载到本机");
  } catch (e) {
    toast("保存失败，请长按图片保存");
  }
}

function restartGame() {
  clearMiniTimers();
  state.currentChapter = 1;
  state.score = 0;
  state.ending = null;
  state.lastSubmit = null;
  state.mgDone = false;
  state.lastDialog = "";
  state.shield = state.followed ? 200 : 100;
  state.inventory = state.followed ? ["👑金卡贴纸"] : [];
  updateHUD();

  document.getElementById("stage-ending").classList.add("hidden");
  document.getElementById("stage-ending").classList.remove("flex");
  document.getElementById("stage-interior").classList.add("hidden");
  document.getElementById("stage-interior").classList.remove("flex");
  document.getElementById("stage-exterior").classList.remove("hidden");
  document.getElementById("poster-preview-wrap").classList.add("hidden");
  document.getElementById("header-sub").textContent = "体外怪癖体检模式";
  document.getElementById("host-time").textContent = "01:30";
  document.getElementById("host-status").textContent = "体外阿哲：边刷手机边猛吸全糖黑糖波波奶茶…";
  document.getElementById("ext-bubble").textContent = "又来体检啦！这次想先戳哪个部位？";
}

/* ==========================================================================
   9. MODALS: 10-STATION MAP & 8-ENDING GALLERY
========================================================================== */
function openMapModal() {
  playSFX("pop");
  const list = document.getElementById("map-list");
  list.innerHTML = CHAPTERS.map(ch => {
    const isCurrent = ch.id === state.currentChapter;
    const unlocked = ch.id <= (state.maxChapter || 1);
    return `
      <div ${unlocked ? `data-tap="jumpToChapter(${ch.id})"` : ""} class="neo-card-sm p-2.5 flex items-center justify-between ${isCurrent ? 'bg-[#FEF3C7]' : 'bg-white'} ${unlocked ? 'cursor-pointer' : 'opacity-60'}">
        <div class="flex items-center gap-2 min-w-0">
          <span class="text-xl">${ch.npcAvatar}</span>
          <div class="truncate">
            <div class="text-xs font-black">第 ${ch.id} 站 · ${ch.organ}</div>
            <div class="text-[10px] font-bold text-gray-500 truncate">${ch.time} · ${ch.npcName}</div>
          </div>
        </div>
        <span class="px-2 py-0.5 rounded ${isCurrent ? 'bg-[#FF4769] text-white' : unlocked ? 'bg-[#1E1B2E] text-white' : 'bg-gray-300 text-gray-600'} text-[10px] font-black shrink-0">
          ${isCurrent ? "当前" : unlocked ? "已解锁" : "待解锁"}
        </span>
      </div>
    `;
  }).join("");
  document.getElementById("modal-map").classList.remove("hidden");
}

function jumpToChapter(chId) {
  if (chId > (state.maxChapter || 1)) {
    toast("这一站还没解锁，先顺着胃道往下闯");
    return;
  }
  closeModal("modal-map");
  document.getElementById("stage-exterior").classList.add("hidden");
  document.getElementById("stage-ending").classList.add("hidden");
  const interior = document.getElementById("stage-interior");
  interior.classList.remove("hidden");
  interior.classList.add("flex");
  initThreeTunnel();
  loadChapter(chId);
}

function openCollectionModal() {
  playSFX("pop");
  const list = document.getElementById("collection-list");
  list.innerHTML = Object.entries(ENDINGS).map(([id, end]) => {
    const unlocked = state.unlockedEndings.includes(id);
    return `
      <div class="neo-card-sm p-2.5 ${unlocked ? 'bg-white' : 'bg-gray-100 opacity-70'}">
        <div class="flex items-center justify-between">
          <span class="text-2xl">${unlocked ? end.icon : '❓'}</span>
          <span class="text-[10px] font-black text-[#6C2BD9]">${end.code}</span>
        </div>
        <div class="text-xs font-black mt-1">${unlocked ? end.title : '未解锁奇葩出口'}</div>
        <div class="text-[10px] font-bold text-gray-500 mt-0.5 line-clamp-2">${unlocked ? end.rarity : '继续探索不同分支与投喂道具解锁'}</div>
      </div>
    `;
  }).join("");
  document.getElementById("modal-collection").classList.remove("hidden");
}

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}

/* ==========================================================================
   10. 小红书容器适配 / 榜单入口 / 59 秒实录 UI
========================================================================== */
var toastTimer = null;
function toast(msg) {
  var el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2400);
}

/* 读取容器窗口信息，动态避让顶部返回键与分享胶囊 */
function applyWindowInsets() {
  function applyInfo(info) {
    if (!info) return;
    var top = 0;
    if (typeof info.statusBarHeight === "number") top = info.statusBarHeight;
    if (info.safeArea && typeof info.safeArea.top === "number") {
      top = Math.max(top, info.safeArea.top);
    }
    // 只避让状态栏/刘海；原生返回键与分享胶囊由左右内边距横向避让
    var header = document.getElementById("app-header");
    if (header) {
      header.style.paddingTop = Math.max(46, Math.ceil(top + 8)) + "px";
    }
    resizeThreeViewport();
  }

  if (window.xhsBridge && typeof window.xhsBridge.windowInfo === "function") {
    window.xhsBridge.windowInfo(applyInfo);
    return;
  }
  var tool = window.xhs && window.xhs.miniTool;
  if (!tool || typeof tool.getWindowInfo !== "function") return;
  try {
    tool.getWindowInfo({ success: applyInfo, fail: function () {} });
  } catch (e) {}
}

function resizeThreeViewport() {
  if (!threeReady || !renderer || !camera) return;
  var canvas = document.getElementById("three-canvas");
  if (!canvas) return;
  var w = canvas.clientWidth || 390;
  var h = canvas.clientHeight || 600;
  if (w <= 0 || h <= 0) return;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

window.addEventListener("resize", function () {
  clearTimeout(window.__fragileResizeTimer);
  window.__fragileResizeTimer = setTimeout(resizeThreeViewport, 180);
});

function openLeaderboardModal() {
  playSFX("pop");
  document.getElementById("modal-leaderboard").classList.remove("hidden");
  if (window.FragileRank) FragileRank.show(false);
}

function refreshLeaderboard(manual) {
  if (!window.FragileRank) return;
  FragileRank.refresh(!!manual);
  toast(manual ? "正在刷新榜单" : "榜单已更新");
}

/* ---------------- 59 秒实录 ---------------- */
var recTimer = null;

function onRecordButton() {
  if (window.FragileRecorder && FragileRecorder.isRecording()) {
    FragileRecorder.stop();
    return;
  }
  // 和其他小工具一致：点一下直接开录，再点一下停止并打开发布页
  startRecording();
}

function openRecorderPanel() {
  playSFX("pop");
  if (window.FragileRecorder && FragileRecorder.isRecording()) {
    FragileRecorder.stop();
    return;
  }
  document.getElementById("modal-record").classList.remove("hidden");
  var hint = document.getElementById("rec-hint");
  if (hint) {
    hint.textContent = window.MediaRecorder
      ? "录制会自动截取当前游戏画面，不采集摄像头"
      : "当前浏览器不支持网页录屏，请用小红书 App 打开";
  }
}

function startRecording() {
  closeModal("modal-record");
  if (!window.FragileRecorder) {
    toast("录屏模块未加载");
    return;
  }
  activateAudio();
  FragileRecorder.start({
    onFinish: onRecordingFinished,
    onError: function (msg) {
      stopRecordUI();
      toast(msg || "录屏启动失败");
    }
  });
  var btn = document.getElementById("btn-record");
  if (btn) {
    btn.classList.add("is-recording");
    btn.textContent = "⏹ 59s";
  }
  clearInterval(recTimer);
  recTimer = setInterval(function () {
    var r = window.FragileRecorder;
    if (!r || !r.isRecording()) return;
    var left = r.getSecondsLeft();
    if (btn) btn.textContent = "⏹ " + left + "s";
  }, 400);
  toast("开始录制，最长 59 秒");
}

function stopRecordUI() {
  clearInterval(recTimer);
  recTimer = null;
  var btn = document.getElementById("btn-record");
  if (btn) {
    btn.classList.remove("is-recording");
    btn.textContent = "⏺ 录屏";
  }
}

function onRecordingFinished(result) {
  stopRecordUI();
  if (!result || !result.blob || result.bytes <= 0) {
    toast("这次没录到画面，再试一次");
    return;
  }
  state.recResult = result;
  playSFX("win");
  toast("录屏完成，正在打开发布页…");
  setTimeout(function () { shareRecordingNote(); }, 350);
}

function closeVideoModal() {
  document.getElementById("modal-video").classList.add("hidden");
  var video = document.getElementById("rec-video");
  if (video) {
    try { video.pause(); } catch (e) {}
  }
}

function recBlobToDataUrl(callback) {
  if (!state.recResult || !state.recResult.blob) { callback(null); return; }
  var reader = new FileReader();
  reader.onloadend = function () { callback(reader.result); };
  reader.onerror = function () { callback(null); };
  reader.readAsDataURL(state.recResult.blob);
}

function saveRecordingToAlbum() {
  if (!state.recResult) { toast("还没有可保存的实录"); return; }
  toast("正在生成视频文件…");
  recBlobToDataUrl(function (dataUrl) {
    if (!dataUrl) { toast("视频读取失败"); return; }
    callNative("writeTempFile", { data: dataUrl }, function (res) {
      var filePath = res && (res.filePath || res.tempFilePath || res.path);
      if (!filePath) { toast("保存失败，请重试"); return; }
      callNative("saveVideoToPhotosAlbum", { filePath: filePath },
        function () { toast("实录已保存到相册"); },
        function () { downloadRecording(); });
    }, function () { downloadRecording(); });
  });
}

function shareRecordingNote() {
  if (!state.recResult) { toast("还没有可发布的实录"); return; }
  var title = "Demo｜钻进打工人肚子闯10站";
  var content = "59 秒实录：从嘴巴钻进打工人身体，一路闯到第 " + state.currentChapter + " 站，最后抽到「" + ((state.ending && state.ending.title) || "奇葩结局") + "」。\n耐造分 " + (state.score || 0) + " 分，已解锁 " + state.unlockedEndings.length + "/8 个结局。\n\n#小红书小工具 #Demo #TECHIRL #脆皮打工人 #解压小游戏";
  toast("正在准备发布…");
  recBlobToDataUrl(function (dataUrl) {
    if (!dataUrl) { toast("视频读取失败"); return; }
    callNative("writeTempFile", { data: dataUrl }, function (res) {
      var filePath = res && (res.filePath || res.tempFilePath || res.path);
      if (!filePath) { downloadRecording(); return; }
      callNative("postNote", {
        title: title.slice(0, 20),
        content: content,
        pageType: "video_publish",
        mediaInfo: { video_resources: { video_url: filePath } }
      }, function () { toast("已打开发布页"); }, function () { downloadRecording(); });
    }, function () { downloadRecording(); });
  });
}

function downloadRecording() {
  if (!state.recResult || !state.recResult.blob) { toast("还没有可保存的实录"); return; }
  try {
    var url = URL.createObjectURL(state.recResult.blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "fragile-human-demo.webm";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    toast("视频已下载到本机");
  } catch (e) {
    toast("保存失败，请长按视频保存");
  }
}

/* 录屏合成器读取的实时快照 */
window.FragileGame = {
  presentThree: function () {
    try {
      if (threeReady && renderer && scene && camera) renderer.render(scene, camera);
    } catch (e) {}
  },
  getSnapshot: function () {
    var ch = CHAPTERS.find(function (c) { return c.id === state.currentChapter; }) || CHAPTERS[0];
    var exterior = !document.getElementById("stage-exterior").classList.contains("hidden");
    var ending = !document.getElementById("stage-ending").classList.contains("hidden");
    var profile = (window.FragileRank && FragileRank.getProfile()) || { nickname: "小红书玩家" };
    return {
      stage: ending ? "ending" : exterior ? "exterior" : "interior",
      nickname: profile.nickname || "小红书玩家",
      partTitle: document.getElementById("ext-part-title").textContent,
      speech: document.getElementById("ext-bubble").textContent,
      buffName: state.buffName,
      feedLabel: document.getElementById("active-buff-label").textContent,
      shield: state.shield,
      xray: state.xray,
      chapterId: state.currentChapter,
      chapterOrgan: ch.organ,
      chapterTime: ch.time,
      npcName: ch.npcName,
      npcAvatar: ch.npcAvatar,
      dialog: state.lastDialog || ch.dialog,
      mgType: ch.mgType,
      mgDone: state.mgDone,
      mgInstruction: ch.mgInstruction,
      timingPos: state.timingPos,
      mashVal: state.mashVal,
      mgCount: state.mgCount,
      targetCount: ch.targetCount || 3,
      sortIdx: state.sortIdx,
      sortTotal: (ch.sortQueue && ch.sortQueue.length) || 3,
      inventory: state.inventory.slice(),
      ending: state.ending,
      score: state.score || 0,
      endingCount: state.unlockedEndings.length,
      rankSummary: state.lastRankSummary
    };
  }
};

/* ---------------- 启动 ---------------- */
updateHUD();
document.getElementById("btn-sound").textContent = soundEnabled ? "🔊" : "🔇";
if (window.FragileRank) FragileRank.init();
applyWindowInsets();


/* ==========================================================================
   11. 容器内联事件兼容：onclick 在小红书容器会被 CSP 拦截，统一走 data-tap 委托
========================================================================== */
function tapArgList(raw) {
  var out = [], re = /'([^']*)'|"([^"]*)"|(-?\d+(?:\.\d+)?)/g, m;
  while ((m = re.exec(raw))) {
    out.push(m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : Number(m[3])));
  }
  return out;
}

function tapRun(code) {
  if (!code) return;
  var m = /^\s*([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\((.*)\)\s*$/.exec(code);
  if (!m) return;
  var fn = window, parts = m[1].split(".");
  for (var i = 0; i < parts.length; i++) {
    if (fn == null) return;
    fn = fn[parts[i]];
  }
  if (typeof fn !== "function") return;
  try { fn.apply(null, tapArgList(m[2])); } catch (err) { console.error(err); }
}

document.addEventListener("click", function (e) {
  var el = e.target && e.target.closest ? e.target.closest("[data-tap]") : null;
  if (!el) return;
  var code = el.getAttribute("data-tap");
  if (!code) return;
  e.preventDefault();
  tapRun(code);
}, false);

var fragileNudgeShown = false;
function extractFragileFollowStatus(res) {
  if (!res) return -1;
  if (typeof res.follow_status === "number") return res.follow_status;
  if (typeof res.followStatus === "number") return res.followStatus;
  if (res.data && typeof res.data.follow_status === "number") return res.data.follow_status;
  if (res && (res.follow_status === "0" || res.followStatus === "0")) return 0;
  return -1;
}

function syncFragileFollowUI(followed) {
  var btns = document.querySelectorAll(".fragile-fn-card .ffn-cb");
  for (var i = 0; i < btns.length; i++) {
    btns[i].textContent = followed ? "已关注" : "关注作者";
  }
}

function queryFragileFollowStatus(cb) {
  if (cb) cb(-1);
}

function callFragileFollowAuthor(cb) {
  if (cb) cb(false);
}

function renderFragileNudgeBar() {
  return;
}

function maybeShowFragileNudgeBar() {
  return;
}

function initFragileFollowNudge() {
  if (!document.getElementById("fragile-fn-style")) {
    var st = document.createElement("style");
    st.id = "fragile-fn-style";
    st.textContent =
      ".fragile-fn-card{margin:8px 12px 10px;padding:10px 12px;border-radius:12px;background:#FEF3C7;border:2px solid #1E1B2E;display:flex;align-items:center;justify-content:space-between;}" +
      ".fragile-fn-card .ffn-ci{flex:1;min-width:0;text-align:left;}" +
      ".fragile-fn-card .ffn-ct{font:700 12.5px/1.3 PingFang SC,sans-serif;color:#1E1B2E;}" +
      ".fragile-fn-card .ffn-cd{margin-top:2px;font:11px/1.35 PingFang SC,sans-serif;color:#6B7280;}";
    document.head.appendChild(st);
  }
  var modalCards = [
    { sel: "#modal-leaderboard .neo-card", id: "fragile-fn-lb-card" },
    { sel: "#modal-collection .neo-card", id: "fragile-fn-col-card" }
  ];
  for (var i = 0; i < modalCards.length; i++) {
    var box = document.querySelector(modalCards[i].sel);
    if (box && !document.getElementById(modalCards[i].id)) {
      var card = document.createElement("div");
      card.id = modalCards[i].id;
      card.className = "fragile-fn-card";
      card.innerHTML =
        '<div class="ffn-ci"><div class="ffn-ct">Alex 游戏百宝箱</div><div class="ffn-cd">点右上角「···」关注主页，发现更多经典小游戏</div></div>';
      box.appendChild(card);
    }
  }
}
initFragileFollowNudge();
