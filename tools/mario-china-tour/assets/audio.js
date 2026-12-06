// 马里奥中国城市巡游 - WebAudio 八大城市民乐实时 PCM 音序与音效合成引擎
// 支持：124 BPM 节拍锁定无缝秒切 8 城民乐音色 / 59s 录屏音轨直连 / 四重硬件静音锁 / iOS 静音键穿透
(function (global) {
  "use strict";

  var SAMPLE_RATE = 44100;
  var BUF_SAMPLES = 2048;

  var audioCtx = null;
  var scriptNode = null;
  var masterGain = null;
  var recDest = null;
  var iosSilentEl = null;

  var isMuted = false;
  var isPaused = false;
  var isPlayingBgm = false;
  var speedMult = 1;
  var cityIndex = 0;

  // 124 BPM -> 每个 16 分音符约 0.121s (60 / 124 / 4 = 0.1209677s)
  var STEP_SEC = 0.121;
  var stepTimer = 0;
  var stepIdx = 0;

  // 64 步欢快冒险主旋律 (MIDI 音高，0 表示休止)
  // 切城时不断拍，配合动态地域调式与民乐音色瞬间切换城市风情
  var MELODY_64 = [
    76, 76,  0, 76,   0, 72, 76,  0,
    79,  0,  0,  0,  67,  0,  0,  0,
    72,  0,  0, 67,   0,  0, 64,  0,
     0, 69,  0, 71,   0, 70, 69,  0,
    67, 76, 79, 81,   0, 77, 79,  0,
    76,  0, 72, 74,  71,  0,  0,  0,
    72,  0, 76, 79,  81,  0, 79, 76,
    74, 72, 74, 76,  72,  0,  0,  0
  ];

  // 低音律动线 (MIDI)
  var BASS_64 = [
    48,  0, 55,  0,  48,  0, 55,  0,
    43,  0, 55,  0,  43,  0, 47,  0,
    48,  0, 52,  0,  43,  0, 47,  0,
    45,  0, 52,  0,  43,  0, 50,  0,
    41,  0, 48,  0,  43,  0, 55,  0,
    48,  0, 52,  0,  43,  0, 47,  0,
    41,  0, 48,  0,  45,  0, 52,  0,
    43,  0, 55,  0,  48,  0,  0,  0
  ];

  // 8 座城市代码顺序，严格与 MCT_CITIES.list 一一对应
  // 0:北京, 1:重庆, 2:成都, 3:上海, 4:广州, 5:西安, 6:哈尔滨, 7:杭州
  var CITY_IDS = ["bj", "cq", "cd", "sh", "gz", "xa", "hrb", "hz"];

  // 当前发音器状态
  var melVoice = { freq: 0, targetFreq: 0, phase: 0, phase2: 0, bellPhase: 0, env: 0, age: 0, active: false };
  var bassVoice = { freq: 0, phase: 0, env: 0, age: 0, active: false };
  var drumVoice = { kind: 0, env: 0, pitch: 120, phase: 0, noiseSeed: 24681 };

  // 并发音效池（最多 6 声部）
  var sfxVoices = [];

  function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  // 按地域文化修饰音阶与音区（保留旋律辨识度，同时呈现鲜明地域音乐性格）
  function mapNoteForCity(midi, cid) {
    if (!midi) return 0;
    var oct = Math.floor(midi / 12);
    var pc = midi % 12; // C=0, D=2, E=4, F=5, G=7, A=9, B=11
    if (cid === "bj") {
      // 北京京胡：高亢明亮五声宫调（F->E, Bb/B->A，上移大二度更清亮）
      if (pc === 5) pc = 4;
      else if (pc === 10 || pc === 11) pc = 9;
      return oct * 12 + pc + 2;
    }
    if (cid === "cq") {
      // 重庆川江号子：浑厚徵调律动（F->G, B->A，下移大二度雄浑有力）
      if (pc === 5) pc = 7;
      else if (pc === 10 || pc === 11) pc = 9;
      return oct * 12 + pc - 2;
    }
    if (cid === "cd") {
      // 成都竹笛扬琴：清润羽调五声（F->E, B->A，纯正原调竹韵）
      if (pc === 5) pc = 4;
      else if (pc === 10 || pc === 11) pc = 9;
      return oct * 12 + pc;
    }
    if (cid === "sh") {
      // 上海外滩爵士二胡：海派微蓝调七声音阶（Bb 蓝调音点缀）
      if (pc === 11) pc = 10;
      return oct * 12 + pc - 1;
    }
    if (cid === "gz") {
      // 广州粤剧高胡：岭南欢快乙反/明亮四度移调（+5 半音欢腾喜庆）
      if (pc === 5) pc = 4;
      else if (pc === 10) pc = 9;
      return oct * 12 + pc + 5;
    }
    if (cid === "xa") {
      // 西安秦风唢呐：西北商调微升四度苍劲色彩（F->F#, B->Bb，+3 半音穿透力极强）
      if (pc === 5) pc = 6;
      else if (pc === 11) pc = 10;
      return oct * 12 + pc + 3;
    }
    if (cid === "hrb") {
      // 哈尔滨俄式手风琴：斯拉夫和声小调冬日童话（E->Eb, A->Ab）
      if (pc === 4) pc = 3;
      else if (pc === 9) pc = 8;
      return oct * 12 + pc - 3;
    }
    // 杭州江南丝竹琵琶：温婉清商五声（F->E, B->A，+4 半音柔美清澈）
    if (pc === 5) pc = 4;
    else if (pc === 10 || pc === 11) pc = 9;
    return oct * 12 + pc + 4;
  }

  function triggerStep(step) {
    var cid = CITY_IDS[cityIndex % CITY_IDS.length];
    var rawMel = MELODY_64[step];
    var rawBass = BASS_64[step];

    if (rawMel > 0) {
      var mapped = mapNoteForCity(rawMel, cid);
      var f = midiToFreq(mapped);
      melVoice.targetFreq = f;
      if (cid === "bj") {
        // 京胡特色滑音起腔
        melVoice.freq = f * 0.92;
      } else if (cid === "xa") {
        // 唢呐上滑挑音
        melVoice.freq = f * 0.88;
      } else if (cid === "sh" && (step % 4 === 0)) {
        // 二胡轻柔揉滑
        melVoice.freq = f * 0.95;
      } else if (cid === "cq") {
        // 川江号子微扬起音
        melVoice.freq = f * 0.94;
      } else {
        melVoice.freq = f;
      }
      melVoice.env = 1.0;
      melVoice.age = 0;
      melVoice.active = true;
    }

    if (rawBass > 0) {
      var bMapped = mapNoteForCity(rawBass, cid);
      // 限制低音保持在浑厚舒适区
      while (bMapped > 58) bMapped -= 12;
      bassVoice.freq = midiToFreq(bMapped);
      bassVoice.env = 1.0;
      bassVoice.age = 0;
      bassVoice.active = true;
    }

    // 8 城特色打击乐节奏型
    // kind: 1=堂鼓/大鼓, 2=板鼓/踩镲噪点, 3=川剧金锣共鸣, 4=岭南木鱼清脆点拍, 5=冬日雪橇银铃
    var mod4 = step % 4;
    var mod8 = step % 8;
    if (cid === "bj") {
      // 北京：堂鼓重音 + 京剧板鼓清脆点拍
      if (mod8 === 0 || mod8 === 6) { drumVoice.kind = 1; drumVoice.env = 0.95; drumVoice.pitch = 105; }
      else if (mod4 === 2) { drumVoice.kind = 4; drumVoice.env = 0.65; drumVoice.pitch = 780; }
    } else if (cid === "cq") {
      // 重庆：川江大鼓 + 热闹川剧铜锣
      if (mod8 === 0 || mod8 === 3) { drumVoice.kind = 1; drumVoice.env = 1.0; drumVoice.pitch = 86; }
      else if (mod8 === 4 || mod8 === 6) { drumVoice.kind = 3; drumVoice.env = 0.82; drumVoice.pitch = 340; }
      else if (mod4 === 2) { drumVoice.kind = 2; drumVoice.env = 0.55; drumVoice.pitch = 420; }
    } else if (cid === "cd") {
      // 成都：轻快竹板与小堂鼓
      if (mod8 === 0) { drumVoice.kind = 1; drumVoice.env = 0.68; drumVoice.pitch = 112; }
      else if (mod4 === 2 || mod8 === 5) { drumVoice.kind = 4; drumVoice.env = 0.52; drumVoice.pitch = 640; }
    } else if (cid === "sh") {
      // 上海：老百乐门摇摆踩镲与爵士底鼓
      if (mod8 === 0 || mod8 === 4) { drumVoice.kind = 1; drumVoice.env = 0.78; drumVoice.pitch = 90; }
      else if (mod8 === 2 || mod8 === 5 || mod8 === 7) { drumVoice.kind = 2; drumVoice.env = 0.48; drumVoice.pitch = 720; }
    } else if (cid === "gz") {
      // 广州：清脆粤乐木鱼“笃笃”快拍 + 醒狮鼓
      if (mod8 === 0 || mod8 === 4) { drumVoice.kind = 1; drumVoice.env = 0.88; drumVoice.pitch = 118; }
      else if (mod4 === 1 || mod4 === 2 || mod8 === 7) { drumVoice.kind = 4; drumVoice.env = 0.78; drumVoice.pitch = 860; }
    } else if (cid === "xa") {
      // 西安：长安雄浑大鼓 + 金钹点拍
      if (mod8 === 0 || mod8 === 3 || mod8 === 6) { drumVoice.kind = 1; drumVoice.env = 0.98; drumVoice.pitch = 76; }
      else if (mod8 === 4) { drumVoice.kind = 3; drumVoice.env = 0.74; drumVoice.pitch = 410; }
    } else if (cid === "hrb") {
      // 哈尔滨：冰雪手风琴轻鼓 + 清脆雪橇铃铛
      if (mod4 === 0) { drumVoice.kind = 1; drumVoice.env = 0.72; drumVoice.pitch = 96; }
      else if (mod4 === 2) { drumVoice.kind = 5; drumVoice.env = 0.76; drumVoice.pitch = 2480; }
    } else {
      // 杭州：江南轻柔小鼓 + 碰铃玉音
      if (mod8 === 0) { drumVoice.kind = 1; drumVoice.env = 0.55; drumVoice.pitch = 108; }
      else if (mod8 === 4) { drumVoice.kind = 5; drumVoice.env = 0.62; drumVoice.pitch = 2093; }
    }
  }

  function fastNoise(voice) {
    voice.noiseSeed = (voice.noiseSeed * 1664525 + 1013904223) >>> 0;
    return ((voice.noiseSeed >>> 16) / 32768) - 1;
  }

  function sampleMelody(cid, dt) {
    if (!melVoice.active || melVoice.env < 0.002) return 0;
    melVoice.age += dt;

    if (melVoice.freq < melVoice.targetFreq) {
      melVoice.freq += (melVoice.targetFreq - melVoice.freq) * (cid === "xa" ? 0.0035 : 0.006);
    }

    var f = melVoice.freq;

    if (cid === "bj") {
      // 京胡：高亢琴筒共鸣（强二/三/四次谐波 + 戏曲揉弦颤音）
      var jhVib = 1 + 0.0065 * Math.sin(melVoice.age * 42);
      melVoice.phase = (melVoice.phase + f * jhVib * dt) % 1;
      var p2 = melVoice.phase * Math.PI * 2;
      var jh = Math.sin(p2) * 0.42 + Math.sin(p2 * 2) * 0.36 + Math.sin(p2 * 3) * 0.24 + Math.sin(p2 * 4) * 0.12;
      melVoice.env *= Math.exp(-dt * 3.8);
      return jh * melVoice.env * 0.24;
    }

    if (cid === "cq") {
      // 川江号子：洪亮号声与双声部一唱众和（主音 + 纯五度厚重共鸣）
      var cqVib = 1 + 0.004 * Math.sin(melVoice.age * 28);
      melVoice.phase = (melVoice.phase + f * cqVib * dt) % 1;
      melVoice.phase2 = (melVoice.phase2 + f * 1.498 * dt) % 1;
      var hz1 = Math.sin(melVoice.phase * Math.PI * 2) * 0.58 + (melVoice.phase < 0.42 ? 0.32 : -0.32);
      var hz2 = Math.sin(melVoice.phase2 * Math.PI * 2) * 0.35;
      melVoice.env *= Math.exp(-dt * 4.1);
      return (hz1 + hz2) * melVoice.env * 0.22;
    }

    if (cid === "cd") {
      // 成都竹笛 + 扬琴泛音：清亮正弦基波 + 笛膜二倍频 + 清脆扬琴弹拨瞬态
      var diVib = 1 + 0.005 * Math.sin(melVoice.age * 36);
      melVoice.phase = (melVoice.phase + f * diVib * dt) % 1;
      melVoice.phase2 = (melVoice.phase2 + f * 2.0 * dt) % 1;
      var flute = Math.sin(melVoice.phase * Math.PI * 2) * 0.68 + Math.sin(melVoice.phase2 * Math.PI * 2) * 0.22;
      var yqEnv = Math.exp(-melVoice.age * 16);
      var yangqin = (1 - 2 * Math.abs(melVoice.phase2 - 0.5)) * yqEnv * 0.42;
      melVoice.env *= Math.exp(-dt * 3.5);
      return (flute * melVoice.env + yangqin) * 0.23;
    }

    if (cid === "sh") {
      // 上海老爵士二胡：温润丝弦揉音 + 萨克斯铜管奇偶泛音
      var shVib = 1 + 0.006 * Math.sin(melVoice.age * 33);
      melVoice.phase = (melVoice.phase + f * shVib * dt) % 1;
      var sp = melVoice.phase * Math.PI * 2;
      var jazzErhu = Math.sin(sp) * 0.56 + Math.sin(sp * 3) * 0.24 + (melVoice.phase < 0.36 ? 0.20 : -0.20);
      melVoice.env *= Math.exp(-dt * 3.9);
      return jazzErhu * melVoice.env * 0.25;
    }

    if (cid === "gz") {
      // 广州粤剧高胡：甜亮纤细拉弦 + 清脆粤乐扬琴衬音
      var ghVib = 1 + 0.0055 * Math.sin(melVoice.age * 40);
      melVoice.phase = (melVoice.phase + f * ghVib * dt) % 1;
      var gp = melVoice.phase * Math.PI * 2;
      var gaohu = Math.sin(gp) * 0.50 + Math.sin(gp * 2) * 0.34 + (1 - 2 * Math.abs(melVoice.phase - 0.5)) * 0.26;
      melVoice.env *= Math.exp(-dt * 4.8);
      return gaohu * melVoice.env * 0.24;
    }

    if (cid === "xa") {
      // 西安唢呐 + 古筝：高密度双簧谐波簇（1~5 倍频）+ 低八度古筝扫弦尾韵
      var snVib = 1 + 0.007 * Math.sin(melVoice.age * 46);
      melVoice.phase = (melVoice.phase + f * snVib * dt) % 1;
      melVoice.phase2 = (melVoice.phase2 + f * 0.5 * dt) % 1;
      var xp = melVoice.phase * Math.PI * 2;
      var suona = Math.sin(xp) * 0.36 + Math.sin(xp * 2) * 0.32 + Math.sin(xp * 3) * 0.26 + Math.sin(xp * 4) * 0.18 + Math.sin(xp * 5) * 0.12;
      var zheng = Math.sin(melVoice.phase2 * Math.PI * 2) * Math.exp(-melVoice.age * 8.0) * 0.28;
      melVoice.env *= Math.exp(-dt * 3.6);
      return (suona * melVoice.env + zheng) * 0.21;
    }

    if (cid === "hrb") {
      // 哈尔滨俄式手风琴 + 晶莹冰铃泛音：双簧微失谐合唱 + 高频清亮泛音
      melVoice.phase = (melVoice.phase + f * dt) % 1;
      melVoice.phase2 = (melVoice.phase2 + f * 1.0082 * dt) % 1;
      melVoice.bellPhase = (melVoice.bellPhase + f * 3.0 * dt) % 1;
      var w1 = Math.sin(melVoice.phase * Math.PI * 2) * 0.52 + (melVoice.phase < 0.5 ? 0.32 : -0.32);
      var w2 = Math.sin(melVoice.phase2 * Math.PI * 2) * 0.52 + (melVoice.phase2 < 0.5 ? 0.32 : -0.32);
      var chime = Math.sin(melVoice.bellPhase * Math.PI * 2) * Math.exp(-melVoice.age * 14) * 0.28;
      melVoice.env *= Math.exp(-dt * 3.1);
      return ((w1 + w2) * 0.45 * melVoice.env + chime) * 0.24;
    }

    // 杭州江南琵琶 + 丝竹：珠落玉盘轮指包络调制 + 温润竹箫泛音
    var lunzhi = 0.64 + 0.36 * Math.sin(melVoice.age * 64);
    melVoice.phase = (melVoice.phase + f * dt) % 1;
    var snap = melVoice.age < 0.012 ? (2 * melVoice.phase - 1) * 0.35 : 0;
    var hp = melVoice.phase * Math.PI * 2;
    var pipa = (Math.sin(hp) * 0.62 + Math.sin(hp * 2) * 0.28 + (1 - 2 * Math.abs(melVoice.phase - 0.5)) * 0.22) * lunzhi + snap;
    melVoice.env *= Math.exp(-dt * 5.6);
    return pipa * melVoice.env * 0.25;
  }

  function sampleBass(cid, dt) {
    if (!bassVoice.active || bassVoice.env < 0.002) return 0;
    bassVoice.age += dt;
    bassVoice.phase = (bassVoice.phase + bassVoice.freq * dt) % 1;
    var tri = 1 - 4 * Math.abs(Math.round(bassVoice.phase - 0.25) - (bassVoice.phase - 0.25));
    var wave = (cid === "sh" || cid === "hrb") ? (tri * 0.65 + Math.sin(bassVoice.phase * Math.PI * 2) * 0.35) : tri;
    bassVoice.env *= Math.exp(-dt * 7.2);
    return wave * bassVoice.env * 0.20;
  }

  function sampleDrum(dt) {
    if (drumVoice.env < 0.002) return 0;
    var out = 0;
    if (drumVoice.kind === 1) {
      // 堂鼓 / 大鼓
      drumVoice.phase = (drumVoice.phase + drumVoice.pitch * dt) % 1;
      drumVoice.pitch = Math.max(46, drumVoice.pitch * (1 - dt * 8.5));
      out = Math.sin(drumVoice.phase * Math.PI * 2) * drumVoice.env * 0.24;
      drumVoice.env *= Math.exp(-dt * 14);
    } else if (drumVoice.kind === 2) {
      // 踩镲 / 板鼓短噪
      out = fastNoise(drumVoice) * drumVoice.env * 0.11;
      drumVoice.env *= Math.exp(-dt * 28);
    } else if (drumVoice.kind === 3) {
      // 川剧铜锣 / 金钹非谐波共鸣
      drumVoice.phase = (drumVoice.phase + drumVoice.pitch * dt) % 1;
      var gp = drumVoice.phase * Math.PI * 2;
      var gong = Math.sin(gp) * 0.5 + Math.sin(gp * 1.47) * 0.35 + fastNoise(drumVoice) * 0.18;
      out = gong * drumVoice.env * 0.18;
      drumVoice.env *= Math.exp(-dt * 9.5);
    } else if (drumVoice.kind === 4) {
      // 粤乐木鱼 / 檀板清脆空腔木音
      drumVoice.phase = (drumVoice.phase + drumVoice.pitch * dt) % 1;
      var mp = drumVoice.phase * Math.PI * 2;
      out = (Math.sin(mp) * 0.75 + Math.sin(mp * 2.4) * 0.25) * drumVoice.env * 0.20;
      drumVoice.env *= Math.exp(-dt * 34);
    } else if (drumVoice.kind === 5) {
      // 哈尔滨雪橇银铃 / 江南碰铃高频晶莹泛音
      drumVoice.phase = (drumVoice.phase + drumVoice.pitch * dt) % 1;
      var bp = drumVoice.phase * Math.PI * 2;
      out = (Math.sin(bp) * 0.65 + Math.sin(bp * 2.02) * 0.35) * drumVoice.env * 0.16;
      drumVoice.env *= Math.exp(-dt * 16);
    }
    return out;
  }

  function playSfx(name) {
    if (isMuted) return;
    if (sfxVoices.length >= 6) sfxVoices.shift();
    if (name === "jump") {
      sfxVoices.push({ type: "slide", f0: 260, f1: 680, dur: 0.14, t: 0, phase: 0, gain: 0.22 });
    } else if (name === "spring") {
      // 红油火锅跳板高弹音效
      sfxVoices.push({ type: "arp", notes: [330, 494, 659, 988], dur: 0.22, t: 0, phase: 0, gain: 0.24 });
    } else if (name === "coin") {
      sfxVoices.push({ type: "dual", f0: 988, f1: 1319, split: 0.06, dur: 0.22, t: 0, phase: 0, gain: 0.2 });
    } else if (name === "bump") {
      sfxVoices.push({ type: "slide", f0: 180, f1: 85, dur: 0.09, t: 0, phase: 0, gain: 0.24 });
    } else if (name === "break") {
      sfxVoices.push({ type: "slide", f0: 290, f1: 68, dur: 0.14, t: 0, phase: 0, gain: 0.28 });
    } else if (name === "stomp") {
      sfxVoices.push({ type: "slide", f0: 420, f1: 110, dur: 0.11, t: 0, phase: 0, gain: 0.25 });
    } else if (name === "powerup" || name === "1up") {
      sfxVoices.push({ type: "arp", notes: [523, 659, 784, 1046, 1319], dur: 0.35, t: 0, phase: 0, gain: 0.22 });
    } else if (name === "fire") {
      sfxVoices.push({ type: "slide", f0: 760, f1: 220, dur: 0.08, t: 0, phase: 0, gain: 0.18 });
    } else if (name === "hurt") {
      sfxVoices.push({ type: "slide", f0: 460, f1: 140, dur: 0.28, t: 0, phase: 0, gain: 0.24 });
    } else if (name === "portal") {
      // 高铁站台 / 城市牌坊切城叮咚和弦
      sfxVoices.push({ type: "arp", notes: [587, 784, 988, 1175], dur: 0.26, t: 0, phase: 0, gain: 0.22 });
    } else if (name === "clear") {
      sfxVoices.push({ type: "arp", notes: [523, 659, 784, 1046, 784, 1046, 1319], dur: 0.65, t: 0, phase: 0, gain: 0.24 });
    }
  }

  function sampleSfx(dt) {
    if (!sfxVoices.length) return 0;
    var sum = 0;
    for (var i = sfxVoices.length - 1; i >= 0; i--) {
      var v = sfxVoices[i];
      v.t += dt;
      if (v.t >= v.dur) {
        sfxVoices.splice(i, 1);
        continue;
      }
      var p = v.t / v.dur;
      var freq = 440;
      if (v.type === "slide") {
        freq = v.f0 + (v.f1 - v.f0) * p;
      } else if (v.type === "dual") {
        freq = v.t < v.split ? v.f0 : v.f1;
      } else if (v.type === "arp") {
        var idx = Math.min(v.notes.length - 1, Math.floor(p * v.notes.length));
        freq = v.notes[idx];
      }
      v.phase = (v.phase + freq * dt) % 1;
      var sq = v.phase < 0.5 ? 1 : -1;
      var env = 1 - p;
      sum += sq * env * v.gain;
    }
    return sum;
  }

  // 核心采样级无缝 PCM 合成函数（保持 124 BPM 主时钟不断拍）
  function renderSamples(outL, outR, count, sr) {
    if (isMuted) {
      if (outL && outL.fill) outL.fill(0);
      if (outR && outR.fill) outR.fill(0);
      return;
    }
    var cid = CITY_IDS[cityIndex % CITY_IDS.length];
    var dt = 1 / (sr || SAMPLE_RATE);
    var tempoScale = isPlayingBgm && !isPaused ? speedMult : 0;

    for (var i = 0; i < count; i++) {
      if (tempoScale > 0) {
        // 上海外滩复古爵士轻微摇摆步长，其余城市精准 124 BPM 节拍，两步之和恒等于 2 * STEP_SEC
        var curDur = STEP_SEC;
        if (cid === "sh") {
          curDur = (stepIdx % 2 === 0) ? STEP_SEC * 1.22 : STEP_SEC * 0.78;
        }
        stepTimer += dt * tempoScale;
        if (stepTimer >= curDur) {
          stepTimer -= curDur;
          triggerStep(stepIdx);
          stepIdx = (stepIdx + 1) % 64;
        }
      }

      var s = 0;
      if (isPlayingBgm && !isPaused) {
        s += sampleMelody(cid, dt);
        s += sampleBass(cid, dt);
        s += sampleDrum(dt);
      }
      s += sampleSfx(dt);

      // 软限幅防削波失真
      if (s > 0.85) s = 0.85;
      else if (s < -0.85) s = -0.85;
      outL[i] = s;
      outR[i] = s;
    }
  }

  function unlockIosPlayback() {
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession && navigator.audioSession.type !== "playback") {
        navigator.audioSession.type = "playback";
      }
    } catch (_) {}
    if (typeof document !== "undefined" && !iosSilentEl) {
      try {
        var el = document.createElement("audio");
        el.setAttribute("playsinline", "");
        el.setAttribute("webkit-playsinline", "");
        el.loop = true;
        el.volume = 0.01;
        el.src = "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
        iosSilentEl = el;
      } catch (_) {}
    }
    if (iosSilentEl && !isMuted) {
      try {
        var pr = iosSilentEl.play();
        if (pr && typeof pr.catch === "function") pr.catch(function () {});
      } catch (_) {}
    }
  }

  function activateAudio() {
    // 静音锁第 4 重：静音状态下拦截一切手势唤醒
    if (isMuted) return;
    unlockIosPlayback();
    if (typeof window === "undefined") return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;

    if (audioCtx && audioCtx.state === "closed") {
      audioCtx = null;
      scriptNode = null;
      masterGain = null;
      recDest = null;
    }

    if (!audioCtx) {
      try {
        audioCtx = new AC({ sampleRate: SAMPLE_RATE });
      } catch (_) {
        try { audioCtx = new AC(); } catch (__) { return; }
      }
      try {
        masterGain = audioCtx.createGain();
        masterGain.gain.value = isMuted ? 0 : 1;
        masterGain.connect(audioCtx.destination);

        scriptNode = audioCtx.createScriptProcessor(BUF_SAMPLES, 0, 2);
        scriptNode.onaudioprocess = function (ev) {
          var oL = ev.outputBuffer.getChannelData(0);
          var oR = ev.outputBuffer.getChannelData(1);
          renderSamples(oL, oR, oL.length, audioCtx.sampleRate || SAMPLE_RATE);
        };
        scriptNode.connect(masterGain);

        // 1 采样静音 BufferSource 硬件破冰
        var b = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || SAMPLE_RATE);
        var bs = audioCtx.createBufferSource();
        bs.buffer = b;
        bs.connect(masterGain);
        bs.start(0);
      } catch (_) {}
    }

    if (audioCtx && audioCtx.state !== "running") {
      try { audioCtx.resume().catch(function () {}); } catch (_) {}
      try {
        var b2 = audioCtx.createBuffer(1, 1, audioCtx.sampleRate || SAMPLE_RATE);
        var bs2 = audioCtx.createBufferSource();
        bs2.buffer = b2;
        if (masterGain) bs2.connect(masterGain);
        else bs2.connect(audioCtx.destination);
        bs2.start(0);
      } catch (_) {}
    }
    try {
      var mt = window.xhs && window.xhs.miniTool;
      if (mt && typeof mt.enableAudio === "function") mt.enableAudio();
    } catch (_) {}
  }

  function connectRecordingAudio() {
    activateAudio();
    if (!audioCtx || !masterGain || typeof audioCtx.createMediaStreamDestination !== "function") {
      return null;
    }
    try {
      var tracks = (recDest && recDest.stream) ? recDest.stream.getAudioTracks() : null;
      if (!tracks || !tracks.length || tracks[0].readyState !== "live") {
        if (recDest) {
          try { masterGain.disconnect(recDest); } catch (_) {}
        }
        recDest = audioCtx.createMediaStreamDestination();
        masterGain.connect(recDest);
        tracks = recDest.stream.getAudioTracks();
      }
      return tracks && tracks.length ? tracks[0] : null;
    } catch (_) {
      return null;
    }
  }

  // 四重硬件静音锁：1.主增益置0 2.renderSamples回调全零输出 3.清空发音器与音效缓冲 4.静音时阻断全局手势唤醒
  function setMute(m) {
    isMuted = !!m;
    if (masterGain) masterGain.gain.value = isMuted ? 0 : 1;
    if (isMuted) {
      sfxVoices.length = 0;
      melVoice.active = false;
      melVoice.env = 0;
      bassVoice.active = false;
      bassVoice.env = 0;
      drumVoice.env = 0;
      if (iosSilentEl) {
        try { iosSilentEl.pause(); } catch (_) {}
      }
    } else {
      activateAudio();
    }
  }

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    ["touchstart", "touchend", "click", "keydown", "mousedown"].forEach(function (evName) {
      document.addEventListener(evName, function () {
        if (!isMuted) activateAudio();
      }, { capture: true, passive: true });
    });
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && !isMuted) {
        activateAudio();
        setTimeout(function () { if (!isMuted) activateAudio(); }, 350);
      }
    });
  }

  var api = {
    activate: activateAudio,
    resume: activateAudio,
    connectRecordingAudio: connectRecordingAudio,
    setMute: setMute,
    isMuted: function () { return isMuted; },
    setPaused: function (p) { isPaused = !!p; },
    setSpeed: function (s) { speedMult = Math.max(1, Math.min(Number(s) || 1, 3)); },
    setBgmActive: function (on) { isPlayingBgm = !!on; },
    setCityIndex: function (idx) { cityIndex = ((idx % 8) + 8) % 8; },
    setCountryIndex: function (idx) { cityIndex = ((idx % 8) + 8) % 8; },
    playSfx: playSfx,
    resetSeq: function () {
      stepIdx = 0;
      stepTimer = 0;
      melVoice.active = false;
      melVoice.env = 0;
      bassVoice.active = false;
      bassVoice.env = 0;
      drumVoice.env = 0;
      sfxVoices.length = 0;
    },
    renderTestSamples: function (n) {
      var l = new Float32Array(n);
      var r = new Float32Array(n);
      renderSamples(l, r, n, SAMPLE_RATE);
      return { left: l, right: r };
    },
    diag: function () {
      return {
        muted: isMuted,
        bgm: isPlayingBgm,
        cityIndex: cityIndex,
        countryIndex: cityIndex,
        stepIdx: stepIdx,
        ctxState: audioCtx ? audioCtx.state : "none"
      };
    }
  };

  global.MCT_AUDIO = global.MWT_AUDIO = api;
})(typeof window !== "undefined" ? window : global);
