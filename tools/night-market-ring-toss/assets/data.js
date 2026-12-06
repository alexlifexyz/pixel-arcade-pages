(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.RT_DATA = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var PRIZES = {
    tall_bottle: { id: 'tall_bottle', name: '青柠老汽水', rarity: 'common', score: 15, estValue: 15, neckR: 0.090, rimR: 0.145, color: '#16a34a', accent: '#fef08a', shape: 'tall_bottle' },
    tanghulu: { id: 'tanghulu', name: '冰糖葫芦串', rarity: 'common', score: 22, estValue: 20, neckR: 0.088, rimR: 0.142, color: '#dc2626', accent: '#fde68a', shape: 'tanghulu' },
    red_can: { id: 'red_can', name: '喜庆大红罐', rarity: 'common', score: 18, estValue: 18, neckR: 0.090, rimR: 0.145, color: '#e11d48', accent: '#ffffff', shape: 'red_can' },
    lollipop: { id: 'lollipop', name: '彩虹波板糖', rarity: 'common', score: 24, estValue: 24, neckR: 0.086, rimR: 0.140, color: '#ec4899', accent: '#38bdf8', shape: 'lollipop' },
    lion_head: { id: 'lion_head', name: '醒狮迎春偶', rarity: 'epic', score: 130, estValue: 128, neckR: 0.076, rimR: 0.132, color: '#dc2626', accent: '#f5b82e', shape: 'lion_head' },

    duck: { id: 'duck', name: '大黄鸭公仔', rarity: 'common', score: 20, estValue: 22, neckR: 0.086, rimR: 0.140, color: '#f5b700', accent: '#ff5a1f', shape: 'duck' },
    bunny: { id: 'bunny', name: '长耳玉兔偶', rarity: 'rare', score: 42, estValue: 45, neckR: 0.082, rimR: 0.136, color: '#f472b6', accent: '#fff1f2', shape: 'bunny' },
    robot: { id: 'robot', name: '铁皮机器人', rarity: 'rare', score: 56, estValue: 58, neckR: 0.080, rimR: 0.136, color: '#2563eb', accent: '#facc15', shape: 'robot' },
    crab_toy: { id: 'crab_toy', name: '发条大螃蟹', rarity: 'rare', score: 60, estValue: 62, neckR: 0.078, rimR: 0.134, color: '#ea580c', accent: '#ffedd5', shape: 'crab' },
    lucky_cat: { id: 'lucky_cat', name: '招财大福猫', rarity: 'epic', score: 145, estValue: 148, neckR: 0.074, rimR: 0.130, color: '#d62828', accent: '#fff7e8', shape: 'cat' },

    wine_jar: { id: 'wine_jar', name: '青瓷女儿红', rarity: 'common', score: 28, estValue: 30, neckR: 0.084, rimR: 0.138, color: '#0d9488', accent: '#dc2626', shape: 'wine_jar' },
    pinwheel: { id: 'pinwheel', name: '转运七彩风车', rarity: 'rare', score: 48, estValue: 48, neckR: 0.082, rimR: 0.136, color: '#f97316', accent: '#38bdf8', shape: 'pinwheel' },
    panda: { id: 'panda', name: '抱竹大熊猫', rarity: 'rare', score: 68, estValue: 68, neckR: 0.078, rimR: 0.134, color: '#111827', accent: '#22c55e', shape: 'panda' },
    goose: { id: 'goose', name: '庙会大白鹅', rarity: 'epic', score: 180, estValue: 188, neckR: 0.076, rimR: 0.136, color: '#ffffff', accent: '#ff661a', shape: 'goose' },

    vase: { id: 'vase', name: '青花细颈瓶', rarity: 'rare', score: 66, estValue: 68, neckR: 0.076, rimR: 0.132, color: '#1b4fa8', accent: '#edf4ff', shape: 'vase' },
    gourd: { id: 'gourd', name: '翡翠福葫芦', rarity: 'rare', score: 78, estValue: 82, neckR: 0.074, rimR: 0.130, color: '#059669', accent: '#dc2626', shape: 'gourd' },
    drum: { id: 'drum', name: '朱红拨浪鼓', rarity: 'rare', score: 54, estValue: 55, neckR: 0.080, rimR: 0.134, color: '#b91c1c', accent: '#fef3c7', shape: 'drum' },
    gift_box: { id: 'gift_box', name: '新年福礼盒', rarity: 'rare', score: 88, estValue: 88, neckR: 0.078, rimR: 0.134, color: '#dc2626', accent: '#facc15', shape: 'gift_box' },
    ingot_pile: { id: 'ingot_pile', name: '鎏金聚宝盆', rarity: 'epic', score: 200, estValue: 208, neckR: 0.074, rimR: 0.130, color: '#f59e0b', accent: '#fef08a', shape: 'ingot_pile' },
    handheld_box: { id: 'handheld_box', name: '复古掌机礼盒', rarity: 'epic', score: 240, estValue: 248, neckR: 0.072, rimR: 0.128, color: '#243b82', accent: '#ff3b4e', shape: 'handheld' }
  };

  var STALLS = [
    {
      id: 'level1_fair',
      level: 1,
      name: '第 1 关 · 庙会甜品摊',
      subtitle: '目标套中 4 件，开启新年好彩头',
      targetCatches: 4,
      ringsPerRound: 15,
      windMax: 0.0,
      skyTop: '#31527d',
      matTheme: 'wood',
      refillPool: ['tall_bottle', 'tanghulu', 'red_can', 'lollipop'],
      layout: [
        { prize: 'tall_bottle', x: -0.62, z: 0.24 },
        { prize: 'red_can', x: -0.20, z: 0.27 },
        { prize: 'tanghulu', x: 0.22, z: 0.27 },
        { prize: 'tall_bottle', x: 0.62, z: 0.24 },
        { prize: 'lollipop', x: -0.48, z: 0.50 },
        { prize: 'red_can', x: 0.00, z: 0.48 },
        { prize: 'tanghulu', x: 0.48, z: 0.50 },
        { prize: 'lollipop', x: -0.36, z: 0.73 },
        { prize: 'tanghulu', x: 0.36, z: 0.73 },
        { prize: 'lion_head', x: 0.00, z: 0.87 }
      ]
    },
    {
      id: 'level2_toys',
      level: 2,
      name: '第 2 关 · 童年玩具摊',
      subtitle: '目标套中 5 件，抓准横移螃蟹提前量',
      targetCatches: 5,
      ringsPerRound: 15,
      windMax: 0.0,
      skyTop: '#2e5c6e',
      matTheme: 'mint',
      refillPool: ['duck', 'bunny', 'robot', 'crab_toy'],
      layout: [
        { prize: 'duck', x: -0.60, z: 0.24 },
        { prize: 'bunny', x: -0.20, z: 0.27 },
        { prize: 'robot', x: 0.20, z: 0.27 },
        { prize: 'duck', x: 0.60, z: 0.24 },
        { prize: 'crab_toy', x: -0.40, z: 0.50, moveAmp: 0.16, moveSpeed: 1.45 },
        { prize: 'robot', x: 0.00, z: 0.49 },
        { prize: 'crab_toy', x: 0.40, z: 0.50, moveAmp: 0.16, moveSpeed: 1.65, phase: 2.0 },
        { prize: 'bunny', x: -0.40, z: 0.73 },
        { prize: 'robot', x: 0.40, z: 0.73 },
        { prize: 'lucky_cat', x: 0.00, z: 0.87 }
      ]
    },
    {
      id: 'level3_goose',
      level: 3,
      name: '第 3 关 · 庙会套活鹅',
      subtitle: '目标套中 5 件，趁大白鹅抬头果断出手',
      targetCatches: 5,
      ringsPerRound: 15,
      windMax: 0.0,
      skyTop: '#2a5f6b',
      matTheme: 'lawn',
      refillPool: ['wine_jar', 'pinwheel', 'panda', 'duck'],
      layout: [
        { prize: 'wine_jar', x: -0.62, z: 0.24 },
        { prize: 'pinwheel', x: -0.22, z: 0.27 },
        { prize: 'wine_jar', x: 0.22, z: 0.27 },
        { prize: 'pinwheel', x: 0.62, z: 0.24 },
        { prize: 'crab_toy', x: -0.42, z: 0.50, moveAmp: 0.17, moveSpeed: 1.55 },
        { prize: 'panda', x: 0.00, z: 0.49 },
        { prize: 'crab_toy', x: 0.42, z: 0.50, moveAmp: 0.17, moveSpeed: 1.75, phase: 2.1 },
        { prize: 'panda', x: -0.44, z: 0.75 },
        { prize: 'pinwheel', x: 0.44, z: 0.75 },
        { prize: 'goose', x: 0.00, z: 0.85, duckSpeed: 1.45 }
      ]
    },
    {
      id: 'level4_heritage',
      level: 4,
      name: '第 4 关 · 非遗年货摊',
      subtitle: '目标套中 6 件，注意庙会微风偏移',
      targetCatches: 6,
      ringsPerRound: 15,
      windMax: 0.055,
      skyTop: '#364d73',
      matTheme: 'slate',
      refillPool: ['drum', 'vase', 'gourd', 'gift_box'],
      layout: [
        { prize: 'drum', x: -0.58, z: 0.25 },
        { prize: 'gift_box', x: -0.18, z: 0.27 },
        { prize: 'drum', x: 0.20, z: 0.27 },
        { prize: 'vase', x: 0.60, z: 0.25 },
        { prize: 'gourd', x: -0.48, z: 0.50 },
        { prize: 'gift_box', x: 0.00, z: 0.50 },
        { prize: 'vase', x: 0.48, z: 0.50 },
        { prize: 'gourd', x: -0.38, z: 0.74 },
        { prize: 'gift_box', x: 0.38, z: 0.74 },
        { prize: 'ingot_pile', x: 0.00, z: 0.87 }
      ]
    },
    {
      id: 'level5_grand',
      level: 5,
      name: '第 5 关 · 新春豪礼摊',
      subtitle: '目标套中 6 件，拿下镇摊掌机礼盒',
      targetCatches: 6,
      ringsPerRound: 15,
      windMax: 0.065,
      skyTop: '#283d63',
      matTheme: 'royal',
      refillPool: ['tanghulu', 'robot', 'pinwheel', 'panda', 'gift_box'],
      layout: [
        { prize: 'tanghulu', x: -0.58, z: 0.25 },
        { prize: 'robot', x: -0.18, z: 0.27 },
        { prize: 'pinwheel', x: 0.20, z: 0.27 },
        { prize: 'gift_box', x: 0.60, z: 0.25 },
        { prize: 'crab_toy', x: -0.44, z: 0.50, moveAmp: 0.16, moveSpeed: 1.7 },
        { prize: 'panda', x: 0.00, z: 0.50 },
        { prize: 'crab_toy', x: 0.44, z: 0.50, moveAmp: 0.16, moveSpeed: 1.8, phase: 1.8 },
        { prize: 'lion_head', x: -0.38, z: 0.74 },
        { prize: 'goose', x: 0.38, z: 0.74, duckSpeed: 1.55 },
        { prize: 'handheld_box', x: 0.00, z: 0.88 }
      ]
    }
  ];

  var RING_COLORS = ['#ff3b4e', '#00c2a8', '#2f80ed', '#ff7a00', '#a855f7'];

  return {
    STAGE_W: 393,
    STAGE_H: 852,
    PRIZES: PRIZES,
    STALLS: STALLS,
    RING_COLORS: RING_COLORS
  };
});
