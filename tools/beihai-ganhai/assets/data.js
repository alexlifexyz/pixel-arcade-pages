(function (root, factory) {
  var data = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = data;
  }
  root.BeihaiData = data;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SCENES = [
    {
      id: 'gold_beach',
      name: '北海金滩',
      cost: 0,
      spotCount: 5,
      durationSec: 60,
      sandTop: '#E9C98E',
      sandBot: '#CE9F5B',
      wetColor: '#B58443',
      waterDeep: '#1E6478',
      waterShallow: '#48A9B8',
      accent: '#E86F3A',
      desc: '退潮暖金细沙，黄沙蟹、大竹蛏与皮皮虾频频吐泡'
    },
    {
      id: 'silver_beach',
      name: '北海银滩',
      cost: 800,
      spotCount: 6,
      durationSec: 60,
      sandTop: '#E8E6DC',
      sandBot: '#C9C6B8',
      wetColor: '#A8A494',
      waterDeep: '#226C82',
      waterShallow: '#58BAC8',
      accent: '#2E6F95',
      desc: '十里石英细白滩，沙虫、兰花梭子蟹与皮皮虾最肥美'
    },
    {
      id: 'mangrove_mud',
      name: '红树林泥滩',
      cost: 2400,
      spotCount: 6,
      durationSec: 60,
      sandTop: '#876E56',
      sandBot: '#5A4635',
      wetColor: '#413124',
      waterDeep: '#21545E',
      waterShallow: '#3F8A96',
      accent: '#D99A1E',
      desc: '肥沃深褐红树林淤泥，出没红膏大青蟹与锯缘青蟹王'
    },
    {
      id: 'weizhou_reef',
      name: '涠洲岛火山礁石区',
      cost: 5500,
      spotCount: 7,
      durationSec: 60,
      sandTop: '#564E4B',
      sandBot: '#352F2D',
      wetColor: '#25201F',
      waterDeep: '#1C5366',
      waterShallow: '#4690A4',
      accent: '#389E7E',
      desc: '海蚀火山岩潮坑，手电照缝、翻石可遇短蛸与锦绣龙虾'
    }
  ];

  var TOOLS = [
    {
      id: 'sand_pump',
      name: '抽沙枪',
      shortHint: '按住蓄力至金环松手',
      costs: [0, 300, 750, 1600, 3200],
      maxLevel: 5
    },
    {
      id: 'salt_bottle',
      name: '细盐瓶',
      shortHint: '点 8 字孔撒盐逼出竹蛏',
      costs: [0, 260, 680, 1450, 2900],
      maxLevel: 5
    },
    {
      id: 'iron_shovel',
      name: '小铁铲',
      shortHint: '沙包鼓起快速连铲两次',
      costs: [0, 240, 620, 1300, 2600],
      maxLevel: 5
    },
    {
      id: 'reef_tongs',
      name: '赶海夹',
      shortHint: '按住掀开礁石并夹住海货',
      costs: [0, 350, 880, 1850, 3600],
      maxLevel: 5
    },
    {
      id: 'hand_net',
      name: '手抄网',
      shortHint: '专捞逃进水洼的虾蟹鱼',
      costs: [0, 280, 720, 1500, 3000],
      maxLevel: 5
    },
    {
      id: 'flashlight',
      name: '探照灯',
      shortHint: '照亮石缝暗坑找隐藏大货',
      costs: [0, 320, 800, 1700, 3400],
      maxLevel: 5
    }
  ];

  // rmbPerJin 为北海菜市场参考单价（元/斤），pricePerJin 为折算北海币基准
  var ITEMS = [
    {
      id: 'sand_crab',
      name: '北海黄沙蟹',
      category: 'seafood',
      rarity: 'common',
      scenes: ['gold_beach', 'silver_beach'],
      clueType: 'double_hole',
      bestTool: 'sand_pump',
      altTool: 'iron_shovel',
      wrongToolEffect: 'flee_fast',
      weightRangeG: [130, 270],
      pricePerJin: 160,
      rmbPerJin: 32,
      canFleePuddle: true,
      fleeChance: 0.25,
      berriedChance: 0.12,
      escapeSec: 5.8,
      visualHint: '两颗并排小圆洞，边缘有细碎沙球与间歇微泡'
    },
    {
      id: 'razor_clam',
      name: '金滩大竹蛏',
      category: 'seafood',
      rarity: 'common',
      scenes: ['gold_beach', 'silver_beach', 'mangrove_mud'],
      clueType: 'figure8_hole',
      bestTool: 'salt_bottle',
      altTool: null,
      wrongToolEffect: 'retract_deep',
      weightRangeG: [70, 145],
      pricePerJin: 210,
      rmbPerJin: 28,
      canFleePuddle: false,
      fleeChance: 0,
      berriedChance: 0,
      escapeSec: 6.2,
      visualHint: '清晰 8 字形双孔，偶有细水柱轻喷'
    },
    {
      id: 'cat_eye_snail',
      name: '猫眼螺',
      category: 'seafood',
      rarity: 'common',
      scenes: ['gold_beach', 'silver_beach'],
      clueType: 'sand_trail',
      bestTool: 'iron_shovel',
      altTool: 'sand_pump',
      wrongToolEffect: 'burrow_hide',
      weightRangeG: [85, 180],
      pricePerJin: 180,
      rmbPerJin: 26,
      canFleePuddle: false,
      fleeChance: 0,
      berriedChance: 0,
      escapeSec: 6.5,
      visualHint: '湿沙表面弯曲拖痕，尽头有半球形隆起'
    },
    {
      id: 'flower_clam',
      name: '花蛤群',
      category: 'seafood',
      rarity: 'common',
      scenes: ['gold_beach', 'silver_beach', 'weizhou_reef'],
      clueType: 'mound_cluster',
      bestTool: 'iron_shovel',
      altTool: null,
      wrongToolEffect: 'splash_only',
      weightRangeG: [160, 320],
      pricePerJin: 110,
      rmbPerJin: 14,
      canFleePuddle: false,
      fleeChance: 0,
      berriedChance: 0,
      escapeSec: 7.0,
      visualHint: '三四个细密针孔围成的小沙包，渗出浅水圈'
    },
    {
      id: 'mantis_shrimp',
      name: '北海皮皮虾',
      category: 'seafood',
      rarity: 'uncommon',
      scenes: ['gold_beach', 'silver_beach', 'mangrove_mud'],
      clueType: 'spout_hole',
      bestTool: 'sand_pump',
      altTool: 'hand_net',
      wrongToolEffect: 'flee_fast',
      weightRangeG: [110, 210],
      pricePerJin: 380,
      rmbPerJin: 58,
      canFleePuddle: true,
      fleeChance: 0.65,
      berriedChance: 0.10,
      escapeSec: 5.0,
      visualHint: '火山口状沙孔间歇喷水，出土后极爱窜入浅水洼'
    },
    {
      id: 'sand_worm',
      name: '北海大沙虫',
      category: 'seafood',
      rarity: 'uncommon',
      scenes: ['silver_beach', 'mangrove_mud'],
      clueType: 'spout_hole',
      bestTool: 'sand_pump',
      altTool: 'salt_bottle',
      wrongToolEffect: 'retract_deep',
      weightRangeG: [95, 190],
      pricePerJin: 480,
      rmbPerJin: 120,
      canFleePuddle: false,
      fleeChance: 0,
      berriedChance: 0,
      escapeSec: 4.8,
      visualHint: '沙丘顶口每隔 1.2 秒喷出细水箭'
    },
    {
      id: 'blue_flower_crab',
      name: '银滩兰花蟹',
      category: 'seafood',
      rarity: 'uncommon',
      scenes: ['silver_beach', 'weizhou_reef'],
      clueType: 'double_hole',
      bestTool: 'sand_pump',
      altTool: 'reef_tongs',
      wrongToolEffect: 'pinch_shake',
      weightRangeG: [240, 440],
      pricePerJin: 340,
      rmbPerJin: 52,
      canFleePuddle: true,
      fleeChance: 0.45,
      berriedChance: 0.16,
      escapeSec: 4.8,
      visualHint: '较大双孔带浅蓝微泡，洞口隐约露细足'
    },
    {
      id: 'mudskipper',
      name: '红树林弹涂鱼',
      category: 'seafood',
      rarity: 'uncommon',
      scenes: ['mangrove_mud'],
      clueType: 'mud_ripple',
      bestTool: 'hand_net',
      altTool: 'iron_shovel',
      wrongToolEffect: 'jump_escape',
      weightRangeG: [110, 220],
      pricePerJin: 360,
      rmbPerJin: 45,
      canFleePuddle: true,
      fleeChance: 0.70,
      berriedChance: 0,
      escapeSec: 4.5,
      visualHint: '深泥洼里探出圆鼓眼珠，需用抄网兜住'
    },
    {
      id: 'red_roe_mud_crab',
      name: '红膏大青蟹',
      category: 'seafood',
      rarity: 'rare',
      scenes: ['gold_beach', 'mangrove_mud', 'weizhou_reef'],
      clueType: 'giant_bubble_hole',
      bestTool: 'sand_pump',
      altTool: null,
      wrongToolEffect: 'pinch_shake',
      weightRangeG: [460, 790],
      pricePerJin: 520,
      rmbPerJin: 88,
      canFleePuddle: true,
      fleeChance: 0.50,
      berriedChance: 0.18,
      escapeSec: 4.6,
      visualHint: '直径偏大的深泥洞，翻涌粗大水泡并泛暖金微光'
    },
    {
      id: 'short_octopus',
      name: '涠洲岛短蛸八爪鱼',
      category: 'seafood',
      rarity: 'rare',
      scenes: ['silver_beach', 'weizhou_reef'],
      clueType: 'reef_crevice',
      bestTool: 'reef_tongs',
      altTool: 'hand_net',
      wrongToolEffect: 'ink_puff',
      weightRangeG: [280, 520],
      pricePerJin: 560,
      rmbPerJin: 64,
      canFleePuddle: true,
      fleeChance: 0.55,
      berriedChance: 0,
      escapeSec: 4.6,
      visualHint: '礁石压缝边缘偶尔探出卷曲触手尖'
    },
    {
      id: 'purple_urchin',
      name: '火山岩紫海胆',
      category: 'seafood',
      rarity: 'rare',
      scenes: ['weizhou_reef'],
      clueType: 'reef_crevice',
      bestTool: 'reef_tongs',
      altTool: null,
      wrongToolEffect: 'pinch_shake',
      weightRangeG: [180, 340],
      pricePerJin: 620,
      rmbPerJin: 95,
      canFleePuddle: false,
      fleeChance: 0,
      berriedChance: 0,
      escapeSec: 5.2,
      visualHint: '火山石缝水洼中露出深紫放射状短刺剪影'
    },
    {
      id: 'dark_stone_crab',
      name: '石缝暗穴石头蟹',
      category: 'seafood',
      rarity: 'rare',
      scenes: ['gold_beach', 'silver_beach', 'mangrove_mud', 'weizhou_reef'],
      clueType: 'dark_crevice',
      bestTool: 'flashlight',
      altTool: 'reef_tongs',
      wrongToolEffect: 'pinch_shake',
      weightRangeG: [350, 640],
      pricePerJin: 540,
      rmbPerJin: 78,
      canFleePuddle: true,
      fleeChance: 0.40,
      berriedChance: 0.18,
      escapeSec: 5.5,
      visualHint: '阴暗深石缝里隐约闪烁两粒反光蟹眼，手电一照现身'
    },
    {
      id: 'king_mud_crab',
      name: '锯缘青蟹王',
      category: 'seafood',
      rarity: 'epic',
      scenes: ['mangrove_mud'],
      clueType: 'giant_bubble_hole',
      bestTool: 'sand_pump',
      altTool: null,
      wrongToolEffect: 'pinch_shake',
      weightRangeG: [860, 1320],
      pricePerJin: 780,
      rmbPerJin: 128,
      canFleePuddle: true,
      fleeChance: 0.60,
      berriedChance: 0.22,
      escapeSec: 4.5,
      visualHint: '特大泥洞伴随金色涟漪与双螯轻敲洞壁震波'
    },
    {
      id: 'jade_lobster',
      name: '翡翠锦绣龙虾',
      category: 'seafood',
      rarity: 'epic',
      scenes: ['weizhou_reef'],
      clueType: 'dark_crevice',
      bestTool: 'flashlight',
      altTool: 'reef_tongs',
      wrongToolEffect: 'flee_fast',
      weightRangeG: [720, 1180],
      pricePerJin: 960,
      rmbPerJin: 198,
      canFleePuddle: true,
      fleeChance: 0.70,
      berriedChance: 0.15,
      escapeSec: 4.3,
      visualHint: '大型深礁暗缝闪出翠绿长须与金色反光，强光一照现原形'
    },
    {
      id: 'gag_flipflop',
      name: '单只红白人字拖',
      category: 'gag',
      rarity: 'gag',
      scenes: ['gold_beach', 'silver_beach', 'mangrove_mud', 'weizhou_reef'],
      clueType: 'mound_cluster',
      bestTool: 'iron_shovel',
      altTool: 'sand_pump',
      wrongToolEffect: 'none',
      weightRangeG: [190, 240],
      pricePerJin: 20,
      rmbPerJin: 0,
      canFleePuddle: false,
      fleeChance: 0,
      berriedChance: 0,
      escapeSec: 8.0,
      visualHint: '略显平整的半埋沙包，洗干净发现是别人丢的拖鞋'
    },
    {
      id: 'gag_bottle',
      name: '神秘漂流玻璃瓶',
      category: 'gag',
      rarity: 'gag',
      scenes: ['gold_beach', 'silver_beach', 'weizhou_reef'],
      clueType: 'sand_trail',
      bestTool: 'iron_shovel',
      altTool: 'reef_tongs',
      wrongToolEffect: 'none',
      weightRangeG: [260, 320],
      pricePerJin: 300,
      rmbPerJin: 10,
      canFleePuddle: false,
      fleeChance: 0,
      berriedChance: 0,
      escapeSec: 7.5,
      visualHint: '湿沙下露出一角浅绿反光玻璃，洗净开瓶送北海币彩蛋'
    },
    {
      id: 'gag_rust_can',
      name: '海苔缠绕旧铁罐',
      category: 'gag',
      rarity: 'gag',
      scenes: ['mangrove_mud', 'weizhou_reef'],
      clueType: 'double_hole',
      bestTool: 'sand_pump',
      altTool: 'iron_shovel',
      wrongToolEffect: 'none',
      weightRangeG: [140, 180],
      pricePerJin: 30,
      rmbPerJin: 2,
      canFleePuddle: false,
      fleeChance: 0,
      berriedChance: 0,
      escapeSec: 7.0,
      visualHint: '普通双孔但气泡略歪，环保回收奖励 25 北海币清洁费'
    }
  ];

  var RARITY_META = {
    common: { label: '常见', color: '#8B9AA3', weight: 42 },
    uncommon: { label: '精良', color: '#389E7E', weight: 30 },
    rare: { label: '稀有', color: '#E86F3A', weight: 14 },
    epic: { label: '传说', color: '#D99A1E', weight: 5 },
    gag: { label: '彩蛋', color: '#7B68EE', weight: 9 }
  };

  var TOOL_MAP = {};
  for (var ti = 0; ti < TOOLS.length; ti++) TOOL_MAP[TOOLS[ti].id] = TOOLS[ti];

  var SCENE_MAP = {};
  for (var si = 0; si < SCENES.length; si++) SCENE_MAP[SCENES[si].id] = SCENES[si];

  var ITEM_MAP = {};
  for (var ii = 0; ii < ITEMS.length; ii++) ITEM_MAP[ITEMS[ii].id] = ITEMS[ii];

  function formatWeightLiang(weightG) {
    // 1斤 = 500g = 10两 => 1两 = 50g
    var liang = weightG / 50;
    var whole = Math.floor(liang);
    var rem = Math.round((liang - whole) * 10);
    if (rem === 10) {
      whole += 1;
      rem = 0;
    }
    return whole + '两' + (rem > 0 ? rem : '');
  }

  function getToolStats(toolId, level) {
    var lv = Math.max(1, Math.min(5, Number(level) || 1));
    if (toolId === 'sand_pump') {
      return {
        chargeSec: Math.max(0.31, Number((0.55 - (lv - 1) * 0.06).toFixed(2))),
        pullPower: Number((1.0 + (lv - 1) * 0.18).toFixed(2)),
        weightBonus: Number((1.0 + (lv - 1) * 0.08).toFixed(2))
      };
    }
    if (toolId === 'salt_bottle') {
      return {
        waitSec: Math.max(0.33, Number((0.65 - (lv - 1) * 0.08).toFixed(2))),
        staySec: Number((1.6 + (lv - 1) * 0.25).toFixed(2)),
        doubleChance: Number(((lv - 1) * 0.06).toFixed(2))
      };
    }
    if (toolId === 'iron_shovel') {
      return {
        hitsNeeded: 2,
        hitRadius: 42 + (lv - 1) * 5,
        critChance: lv >= 3 ? Number((0.35 + (lv - 3) * 0.175).toFixed(3)) : 0
      };
    }
    if (toolId === 'reef_tongs') {
      return {
        liftSec: Math.max(0.20, Number((0.40 - (lv - 1) * 0.05).toFixed(2))),
        exposeSec: Number((1.8 + (lv - 1) * 0.30).toFixed(2)),
        shieldChance: Number(((lv - 1) * 0.15).toFixed(2))
      };
    }
    if (toolId === 'hand_net') {
      return {
        hitRadius: 54 + (lv - 1) * 6,
        bonusMult: Number((1.05 + (lv - 1) * 0.06).toFixed(2))
      };
    }
    return {
      revealSec: Math.max(0.18, Number((0.35 - (lv - 1) * 0.04).toFixed(2))),
      exposeSec: Number((2.2 + (lv - 1) * 0.35).toFixed(2)),
      rareBoost: Number((1.0 + (lv - 1) * 0.12).toFixed(2))
    };
  }

  function getRoundTitle(totalCoins, hasEpic, gagCount, releaseCount) {
    if (releaseCount >= 2 && totalCoins >= 400) {
      return { title: '南海护海锦鲤', color: '#389E7E', sub: '放生积福出好货，生态渔民典范' };
    }
    if (gagCount >= 2 && totalCoins < 1200) {
      return { title: '环保捡漏大师', color: '#7B68EE', sub: '海滩清洁全靠你，彩蛋拉满' };
    }
    if (hasEpic || totalCoins >= 2200) {
      return { title: '北海蟹王传奇', color: '#C9382B', sub: '巨物满桶，码头抢着收货' };
    }
    if (totalCoins >= 1200) {
      return { title: '滩涂爆桶王', color: '#E86F3A', sub: '手速与眼力齐飞，赚得盆满钵满' };
    }
    if (totalCoins >= 600) {
      return { title: '抽沙老渔民', color: '#2E6F95', sub: '看孔辨货稳准狠，桶里不空' };
    }
    if (totalCoins >= 200) {
      return { title: '湿沙挖宝手', color: '#389E7E', sub: '赶海手感渐入佳境，继续冲' };
    }
    return { title: '海风散步员', color: '#62737D', sub: '吹着海风摸两把，下局再爆桶' };
  }

  return {
    SCENES: SCENES,
    TOOLS: TOOLS,
    ITEMS: ITEMS,
    RARITY_META: RARITY_META,
    TOOL_MAP: TOOL_MAP,
    SCENE_MAP: SCENE_MAP,
    ITEM_MAP: ITEM_MAP,
    formatWeightLiang: formatWeightLiang,
    getToolStats: getToolStats,
    getRoundTitle: getRoundTitle
  };
});
