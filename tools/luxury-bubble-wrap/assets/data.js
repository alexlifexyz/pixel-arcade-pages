(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BubbleWrapData = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var MATERIALS = [
    {
      id: 'clear_crystal',
      code: 'NO.01',
      name: '晶透光学膜',
      shortName: '晶透膜',
      unlockPopped: 0,
      bgColor: '#E8E3D9',
      bgAccent: '#DFD8CB',
      sheetTint: 'rgba(255,255,255,0.22)',
      bubbleCore: 'rgba(255,255,255,0.16)',
      bubbleMid: 'rgba(218,232,240,0.34)',
      bubbleRim: 'rgba(176,196,210,0.48)',
      causticColor: 'rgba(220,242,255,0.46)',
      swatchA: '#F5F9FC',
      swatchB: '#C4D7E3',
      textDark: true,
      sfxPop: 'sfx_pop_crystal',
      soundDesc: '清脆经典透明啵声'
    },
    {
      id: 'frosted_glass',
      code: 'NO.02',
      name: '磨砂雾面膜',
      shortName: '磨砂膜',
      unlockPopped: 120,
      bgColor: '#DCE3E6',
      bgAccent: '#CFD9DD',
      sheetTint: 'rgba(250,252,255,0.36)',
      bubbleCore: 'rgba(255,255,255,0.38)',
      bubbleMid: 'rgba(232,240,245,0.56)',
      bubbleRim: 'rgba(165,184,196,0.52)',
      causticColor: 'rgba(255,255,255,0.44)',
      swatchA: '#FFFFFF',
      swatchB: '#B8C9D4',
      textDark: true,
      sfxPop: 'sfx_pop_frosted',
      soundDesc: '厚实微闷噗啵声'
    },
    {
      id: 'amber_honey',
      code: 'NO.03',
      name: '琥珀蜂蜜膜',
      shortName: '琥珀膜',
      unlockPopped: 360,
      bgColor: '#4A3B32',
      bgAccent: '#3D3028',
      sheetTint: 'rgba(235,168,62,0.18)',
      bubbleCore: 'rgba(255,234,190,0.28)',
      bubbleMid: 'rgba(235,168,62,0.40)',
      bubbleRim: 'rgba(176,108,24,0.58)',
      causticColor: 'rgba(255,210,120,0.50)',
      swatchA: '#F7D286',
      swatchB: '#B96B1C',
      textDark: false,
      sfxPop: 'sfx_pop_amber',
      soundDesc: '醇厚温暖中低频脆响'
    },
    {
      id: 'holographic_pearl',
      code: 'NO.04',
      name: '极光珠光膜',
      shortName: '极光膜',
      unlockPopped: 750,
      bgColor: '#242B33',
      bgAccent: '#1B2128',
      sheetTint: 'rgba(121,226,242,0.14)',
      bubbleCore: 'rgba(255,255,255,0.24)',
      bubbleMid: 'rgba(160,218,242,0.34)',
      bubbleRim: 'rgba(246,166,215,0.52)',
      causticColor: 'rgba(121,226,242,0.52)',
      swatchA: '#79E2F2',
      swatchB: '#F6A6D7',
      textDark: false,
      sfxPop: 'sfx_pop_pearl',
      soundDesc: '清越水晶泛音脆响'
    }
  ];

  var BUBBLE_TYPES = [
    {
      id: 'standard_round',
      name: '标准饱满圆泡',
      category: 'normal',
      rarity: 'common',
      materials: ['clear_crystal', 'frosted_glass', 'amber_honey', 'holographic_pearl'],
      radiusPx: 27,
      pressThreshold: 0.72,
      elasticity: 0.85,
      pitchOffsetSemitone: 0,
      scoreValue: 10,
      spawnWeight: 68,
      visualHint: '饱满圆润气囊，左上角清晰弯月高光'
    },
    {
      id: 'jumbo_pillow',
      name: '巨无霸枕头大泡',
      category: 'special',
      rarity: 'uncommon',
      materials: ['clear_crystal', 'frosted_glass', 'amber_honey', 'holographic_pearl'],
      radiusPx: 35,
      pressThreshold: 0.92,
      elasticity: 0.92,
      pitchOffsetSemitone: -7,
      scoreValue: 35,
      spawnWeight: 10,
      visualHint: '体积更大且略带微椭鼓胀，按压需多停留40ms，压破低频巨响'
    },
    {
      id: 'heart_bubble',
      name: '心形限定气泡',
      category: 'special',
      rarity: 'uncommon',
      materials: ['frosted_glass', 'holographic_pearl'],
      radiusPx: 28,
      pressThreshold: 0.70,
      elasticity: 0.88,
      pitchOffsetSemitone: 4,
      scoreValue: 30,
      spawnWeight: 7,
      visualHint: '柔和双瓣心形轮廓，透出淡蔷薇粉折射边缘'
    },
    {
      id: 'twin_bubble',
      name: '连体双胞胎泡',
      category: 'special',
      rarity: 'uncommon',
      materials: ['clear_crystal', 'amber_honey', 'holographic_pearl'],
      radiusPx: 27,
      pressThreshold: 0.78,
      elasticity: 0.80,
      pitchOffsetSemitone: 2,
      scoreValue: 45,
      spawnWeight: 6,
      visualHint: '两颗相邻气泡间有透明气道相连，压破一颗会延迟65ms连锁顶破另一颗'
    },
    {
      id: 'scale_chime',
      name: '五声音阶彩虹泡',
      category: 'special',
      rarity: 'rare',
      materials: ['clear_crystal', 'frosted_glass', 'amber_honey', 'holographic_pearl'],
      radiusPx: 28,
      pressThreshold: 0.65,
      elasticity: 0.90,
      pitchOffsetSemitone: 7,
      scoreValue: 55,
      spawnWeight: 4,
      visualHint: '边缘环绕淡青金双色光圈，压破按宫商角徵羽顺序奏出清越和声'
    },
    {
      id: 'gold_foil',
      name: '隐藏金箔气泡',
      category: 'rare',
      rarity: 'epic',
      materials: ['amber_honey', 'holographic_pearl', 'clear_crystal'],
      radiusPx: 29,
      pressThreshold: 0.82,
      elasticity: 0.86,
      pitchOffsetSemitone: 12,
      scoreValue: 120,
      spawnWeight: 2,
      visualHint: '气囊内悬浮3片微小金色箔片随晃动轻颤，压破炸开细碎金粉微粒'
    },
    {
      id: 'dud_flat',
      name: '半瘪漏气哑泡',
      category: 'gag',
      rarity: 'gag',
      materials: ['clear_crystal', 'frosted_glass', 'amber_honey'],
      radiusPx: 26,
      pressThreshold: 0.50,
      elasticity: 0.35,
      pitchOffsetSemitone: -12,
      scoreValue: 15,
      spawnWeight: 3,
      visualHint: '高光暗淡且表面略带一道浅凹纹，按下去发出真实漏气嘶声并弹趣味轻提示'
    }
  ];

  var RARITY_META = {
    common: { label: '常规', color: '#4A5863' },
    uncommon: { label: '精选', color: '#176B5E' },
    rare: { label: '稀有', color: '#1E4E79' },
    epic: { label: '典藏', color: '#8A4B08' },
    gag: { label: '彩蛋', color: '#563D9E' }
  };

  var MATERIAL_MAP = {};
  for (var mi = 0; mi < MATERIALS.length; mi++) {
    MATERIAL_MAP[MATERIALS[mi].id] = MATERIALS[mi];
  }

  var BUBBLE_MAP = {};
  for (var bi = 0; bi < BUBBLE_TYPES.length; bi++) {
    BUBBLE_MAP[BUBBLE_TYPES[bi].id] = BUBBLE_TYPES[bi];
  }

  function resolveTitle(stats) {
    stats = stats || {};
    var dudCount = Number(stats.dudCount || 0);
    var twistPopped = Number(stats.twistPopped || 0);
    var peakCPS = Number(stats.peakCPS || 0);
    var scaleCount = Number(stats.scaleCount || 0);
    var rollsCleared = Number(stats.rollsCleared || 0);
    var sessionPopped = Number(stats.sessionPopped || 0);
    var materialId = stats.materialId || 'clear_crystal';

    if (dudCount >= 3) {
      return { title: '哑泡精准探测器', color: '#563D9E', comment: '居然被你摸出一串漏气哑泡，手感雷达拉满了' };
    }
    if (twistPopped >= 20) {
      return { title: '拧卷声效收藏家', color: '#8A4B08', comment: '擅长整排拧转的声效控，连环爆豆听不够' };
    }
    if (peakCPS >= 8.5) {
      return { title: '极速横扫手速王', color: '#A83B1E', comment: '手指化作残影，一排横扫过去全是清脆波普声' };
    }
    if (scaleCount >= 3 || (materialId === 'holographic_pearl' && rollsCleared >= 1)) {
      return { title: '指尖音阶演奏家', color: '#1E4E79', comment: '把极光泡泡纸按出了五声音阶的轻盈节奏' };
    }
    if (rollsCleared >= 1 || sessionPopped >= 35) {
      return { title: '强迫症清卷标兵', color: '#176B5E', comment: '整整齐齐捏平每一颗气泡，强迫症看了极度舒适' };
    }
    return { title: '佛系轻压体验官', color: '#3B4A54', comment: '慢悠悠一颗颗细品按压回弹，摸鱼就要这份松弛感' };
  }

  var BACKDROP_THEMES = [
    {
      id: 'sea_salt',
      name: '海盐天青',
      bgTop: '#C5DCE7',
      bgBottom: '#A6C6D6',
      swatch: '#9EC4D6',
      texture: 'linen',
      textDark: true
    },
    {
      id: 'sage_mist',
      name: '鼠尾草绿',
      bgTop: '#CFE0D4',
      bgBottom: '#A9C4B2',
      swatch: '#98BA9F',
      texture: 'slate',
      textDark: true
    },
    {
      id: 'sakura_cream',
      name: '樱雾奶粉',
      bgTop: '#F1D9DE',
      bgBottom: '#DFBCC4',
      swatch: '#E4AEB9',
      texture: 'linen',
      textDark: true
    },
    {
      id: 'walnut_warm',
      name: '焦糖胡桃',
      bgTop: '#6A4F3E',
      bgBottom: '#433025',
      swatch: '#7B563E',
      texture: 'wood',
      textDark: false
    },
    {
      id: 'midnight_aurora',
      name: '曜石星空',
      bgTop: '#242E3D',
      bgBottom: '#151B25',
      swatch: '#273448',
      texture: 'brushed',
      textDark: false
    }
  ];

  var THEME_MAP = {};
  for (var ti = 0; ti < BACKDROP_THEMES.length; ti++) {
    THEME_MAP[BACKDROP_THEMES[ti].id] = BACKDROP_THEMES[ti];
  }

  return {
    STAGE_W: 393,
    STAGE_H: 852,
    GRID_COLS: 5,
    GRID_ROWS: 7,
    SHEET_CAPACITY: 35,
    MATERIALS: MATERIALS,
    MATERIAL_MAP: MATERIAL_MAP,
    BACKDROP_THEMES: BACKDROP_THEMES,
    THEME_MAP: THEME_MAP,
    BUBBLE_TYPES: BUBBLE_TYPES,
    BUBBLE_MAP: BUBBLE_MAP,
    RARITY_META: RARITY_META,
    resolveTitle: resolveTitle
  };
});
