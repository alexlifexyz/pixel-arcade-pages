(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.CloudCatData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var STAGE_W = 393;
  var STAGE_H = 852;

  // 精灵图在逻辑舞台中的绘制框（560x560 居中对齐）
  var SPRITE_BOX = {
    x: 13,
    y: 214,
    w: 367,
    h: 367,
    srcSize: 560
  };

  var CATS = [
    {
      id: 'orange_tabby',
      name: '大脸胖橘',
      titleTag: '干饭粘人精',
      sprite: 'assets/sprites/orange_tabby.png',
      unlockPurrPts: 0,
      cheekSoftness: 1.15,
      maxStretchPx: 22,
      bellyTolerance: 2,
      favoriteZone: 'cheek',
      purrGainRate: 1.0,
      purrBaseHz: 24,
      meowPitchHz: 375,
      voice: {
        baseHz: 375,
        peakMult: 1.32,
        endMult: 0.84,
        durMs: 380,
        waveform: 'sawtooth',
        f1: 720,
        f2: 1520,
        timbre: 'warm_chubby'
      },
      rig: {
        eyeL: [226, 154],
        eyeR: [334, 154],
        eyeRpx: 26,
        nose: [280, 184],
        cheekL: [168, 200],
        cheekR: [392, 200],
        earL: [176, 86],
        earR: [384, 86],
        chin: [280, 228],
        belly: [280, 382],
        furCover: '#DF954B'
      },
      palette: {
        coat: '#F2A252',
        coatShadow: '#D47E30',
        stripe: '#B85F1E',
        muzzle: '#FFF6E6',
        belly: '#FFF8EC',
        earInner: '#F4A4A4',
        eyeIris: '#C88A2E',
        nose: '#EE8A86',
        blush: '#F48F8F'
      },
      quotePurr: '手法不错，今晚准你多揉两分钟腮帮。',
      quoteSwat: '肚皮是饭后禁区，赏你三道粉爪印。'
    },
    {
      id: 'ragdoll',
      name: '海双布偶',
      titleTag: '玻璃心小仙女',
      sprite: 'assets/sprites/ragdoll.png',
      unlockPurrPts: 600,
      cheekSoftness: 1.06,
      maxStretchPx: 20,
      bellyTolerance: 1,
      favoriteZone: 'chin',
      purrGainRate: 1.12,
      purrBaseHz: 30,
      meowPitchHz: 635,
      voice: {
        baseHz: 635,
        peakMult: 1.44,
        endMult: 1.08,
        durMs: 340,
        waveform: 'triangle',
        f1: 960,
        f2: 2150,
        timbre: 'sweet_baby'
      },
      rig: {
        eyeL: [240, 142],
        eyeR: [320, 142],
        eyeRpx: 22,
        nose: [280, 168],
        cheekL: [190, 178],
        cheekR: [370, 178],
        earL: [192, 74],
        earR: [368, 74],
        chin: [280, 206],
        belly: [280, 362],
        furCover: '#6B5242'
      },
      palette: {
        coat: '#F8F3EC',
        coatShadow: '#DED3C5',
        stripe: '#6D5648',
        muzzle: '#FFFFFF',
        belly: '#FFFDF9',
        earInner: '#F2B6B6',
        eyeIris: '#4B9BE0',
        nose: '#F29BA2',
        blush: '#F7A6B2'
      },
      quotePurr: '下巴挠得很轻柔，本仙女勉强原谅你迟到。',
      quoteSwat: '没洗干净手不许碰本仙女的云朵肚皮！'
    },
    {
      id: 'calico',
      name: '傲娇三花',
      titleTag: '翻脸比翻书快',
      sprite: 'assets/sprites/calico.png',
      unlockPurrPts: 1800,
      cheekSoftness: 0.96,
      maxStretchPx: 19,
      bellyTolerance: 0,
      favoriteZone: 'ear',
      purrGainRate: 1.25,
      purrBaseHz: 27,
      meowPitchHz: 540,
      voice: {
        baseHz: 540,
        peakMult: 1.52,
        endMult: 0.96,
        durMs: 250,
        waveform: 'sawtooth',
        f1: 890,
        f2: 1960,
        timbre: 'sassy_crisp'
      },
      rig: {
        eyeL: [232, 164],
        eyeR: [328, 164],
        eyeRpx: 23,
        nose: [280, 194],
        cheekL: [184, 206],
        cheekR: [376, 206],
        earL: [186, 86],
        earR: [374, 86],
        chin: [280, 230],
        belly: [280, 372],
        furCover: '#F4EFE8'
      },
      palette: {
        coat: '#FFFBF4',
        coatShadow: '#E5DBC9',
        stripe: '#E6863E',
        patchDark: '#3B3430',
        muzzle: '#FFFFFF',
        belly: '#FFFDF8',
        earInner: '#F0A2A2',
        eyeIris: '#6FA856',
        nose: '#EA8B8B',
        blush: '#F49494'
      },
      quotePurr: '哼，也就揉耳尖这一下还算合我心意。',
      quoteSwat: '说了不给摸肚皮，还敢试探，直接拍飞！'
    },
    {
      id: 'british_blue',
      name: '发腮英短蓝猫',
      titleTag: '终极果冻肉饼',
      sprite: 'assets/sprites/british_blue.png',
      unlockPurrPts: 3600,
      cheekSoftness: 1.28,
      maxStretchPx: 26,
      bellyTolerance: 2,
      favoriteZone: 'cheek',
      purrGainRate: 1.2,
      purrBaseHz: 21,
      meowPitchHz: 315,
      voice: {
        baseHz: 315,
        peakMult: 1.22,
        endMult: 0.78,
        durMs: 420,
        waveform: 'triangle',
        f1: 620,
        f2: 1280,
        timbre: 'deep_plush'
      },
      rig: {
        eyeL: [232, 156],
        eyeR: [328, 156],
        eyeRpx: 25,
        nose: [280, 192],
        cheekL: [166, 212],
        cheekR: [394, 212],
        earL: [182, 82],
        earR: [378, 82],
        chin: [280, 238],
        belly: [280, 384],
        furCover: '#77828D'
      },
      palette: {
        coat: '#7D8B99',
        coatShadow: '#5E6B78',
        stripe: '#505C68',
        muzzle: '#9BA7B4',
        belly: '#A8B3BE',
        earInner: '#C49EA4',
        eyeIris: '#D98E2B',
        nose: '#58606B',
        blush: '#E68F98'
      },
      quotePurr: '腮帮够你捏一下午，呼噜声给你管够。',
      quoteSwat: '圆是圆了点，但肚皮不是拿来戳着玩的。'
    },
    {
      id: 'black_bombay',
      name: '煤球黑猫',
      titleTag: '暗夜粘人精灵',
      sprite: 'assets/sprites/black_bombay.png',
      unlockPurrPts: 6500,
      cheekSoftness: 1.08,
      maxStretchPx: 21,
      bellyTolerance: 1,
      favoriteZone: 'head',
      purrGainRate: 1.35,
      purrBaseHz: 26,
      meowPitchHz: 495,
      voice: {
        baseHz: 495,
        peakMult: 1.38,
        endMult: 0.90,
        durMs: 310,
        waveform: 'sine',
        f1: 810,
        f2: 1780,
        timbre: 'bright_elf'
      },
      rig: {
        eyeL: [238, 164],
        eyeR: [322, 164],
        eyeRpx: 22,
        nose: [280, 196],
        cheekL: [190, 206],
        cheekR: [370, 206],
        earL: [196, 86],
        earR: [364, 86],
        chin: [280, 232],
        belly: [280, 382],
        furCover: '#1F2026'
      },
      palette: {
        coat: '#2D2E35',
        coatShadow: '#1B1C22',
        stripe: '#3F414B',
        muzzle: '#373942',
        belly: '#3A3C45',
        earInner: '#7D5C62',
        eyeIris: '#F2C641',
        nose: '#4E4A52',
        blush: '#D97585'
      },
      quotePurr: '顺毛很舒服，今晚允许你当我的专属暖手宝。',
      quoteSwat: '天黑看不清也别乱摸肚皮，精准拍爪警告！'
    }
  ];

  // 与写实立绘对齐的逻辑舞台部位碰撞区
  var ZONES = {
    cheekL: { id: 'cheek', subId: 'cheekL', label: '左腮帮', cx: 132, cy: 356, r: 42, purrPerSec: 13 },
    cheekR: { id: 'cheek', subId: 'cheekR', label: '右腮帮', cx: 261, cy: 356, r: 42, purrPerSec: 13 },
    chin: { id: 'chin', subId: 'chin', label: '下巴颏', cx: 196, cy: 392, rx: 48, ry: 24, purrPerSec: 16 },
    earL: { id: 'ear', subId: 'earL', label: '左耳尖', cx: 134, cy: 268, r: 34, purrPerSec: 11 },
    earR: { id: 'ear', subId: 'earR', label: '右耳尖', cx: 259, cy: 268, r: 34, purrPerSec: 11 },
    head: { id: 'head', subId: 'head', label: '额头顶', cx: 196, cy: 286, rx: 52, ry: 28, purrPerSec: 11 },
    nose: { id: 'nose', subId: 'nose', label: '粉鼻尖', cx: 196, cy: 340, r: 18, purrPerSec: 7 },
    belly: { id: 'belly', subId: 'belly', label: '软肚皮', cx: 196, cy: 486, rx: 78, ry: 66, purrPerSec: 10 }
  };

  var ZONE_LABELS = {
    cheek: '软腮帮',
    chin: '下巴颏',
    ear: '软耳尖',
    head: '额头顶',
    nose: '粉鼻尖',
    belly: '软肚皮'
  };

  var AFFECTION_LEVELS = [
    { lv: 1, minPts: 0, label: '初来乍到' },
    { lv: 2, minPts: 180, label: '允许贴贴' },
    { lv: 3, minPts: 550, label: '呼噜常客' },
    { lv: 4, minPts: 1400, label: '翻肚求撸' },
    { lv: 5, minPts: 3000, label: '专属铲屎' }
  ];

  var WISH_POOL = [
    { type: 'zone', zone: 'cheek', targetSec: 2.2, rewardPts: 70, label: '揉揉软腮帮' },
    { type: 'zone', zone: 'chin', targetSec: 2.2, rewardPts: 75, label: '挠挠下巴颏' },
    { type: 'zone', zone: 'head', targetSec: 2.0, rewardPts: 65, label: '顺毛摸额头' },
    { type: 'zone', zone: 'ear', targetSec: 1.8, rewardPts: 70, label: '捏捏小耳尖' },
    { type: 'treat', zone: 'treat', targetSec: 1.0, rewardPts: 85, label: '投喂一颗冻干' }
  ];

  function getCatById(catId) {
    for (var i = 0; i < CATS.length; i++) {
      if (CATS[i].id === catId) return CATS[i];
    }
    return CATS[0];
  }

  function getAffectionInfo(catPts) {
    var pts = Math.max(0, Number(catPts) || 0);
    var cur = AFFECTION_LEVELS[0];
    var next = AFFECTION_LEVELS[1];
    for (var i = 0; i < AFFECTION_LEVELS.length; i++) {
      if (pts >= AFFECTION_LEVELS[i].minPts) {
        cur = AFFECTION_LEVELS[i];
        next = AFFECTION_LEVELS[i + 1] || null;
      }
    }
    return { lv: cur.lv, label: cur.label, nextPts: next ? next.minPts : null };
  }

  function computeTitle(summary) {
    summary = summary || {};
    var swatCount = Number(summary.swatCount) || 0;
    var pts = Number(summary.sessionPurrPts) || 0;
    var cheekPulls = Number(summary.cheekPullCount) || 0;
    var unlockedCount = Number(summary.unlockedCount) || 1;
    var timedPts = Number(summary.bestTimedPts) || 0;

    if (swatCount >= 3) {
      return { title: '满手粉爪印收藏家', color: '#B8456A' };
    }
    if (swatCount >= 1) {
      return { title: '肚皮试探勇士', color: '#D95B5B' };
    }
    if (unlockedCount >= CATS.length || timedPts >= 650) {
      return { title: '全员呼噜收割机', color: '#C98A28' };
    }
    if (cheekPulls >= 15) {
      return { title: '果冻捏脸艺术家', color: '#E6834C' };
    }
    if (pts >= 150) {
      return { title: '御用下巴首席', color: '#3A8E7E' };
    }
    return { title: '见习云铲屎官', color: '#7A6353' };
  }

  return {
    STAGE_W: STAGE_W,
    STAGE_H: STAGE_H,
    SPRITE_BOX: SPRITE_BOX,
    CATS: CATS,
    ZONES: ZONES,
    ZONE_LABELS: ZONE_LABELS,
    AFFECTION_LEVELS: AFFECTION_LEVELS,
    WISH_POOL: WISH_POOL,
    getCatById: getCatById,
    getAffectionInfo: getAffectionInfo,
    computeTitle: computeTitle
  };
});
