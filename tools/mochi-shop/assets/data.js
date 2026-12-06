(function (root) {
  'use strict';

  var App = (root.MochiApp = root.MochiApp || {});

  var INGREDIENTS = [
    {
      id: 'strawberry',
      name: '草莓',
      tag: '甜润',
      color: '#FF5C8D',
      light: '#FFB3C9',
      deep: '#D92B63',
      rim: '#FFE3EC',
      accent: '#4CD964',
      particle: 'seed',
      phys: { bounce: 1.04, stretch: 1.0, friction: 0.985, alpha: 0.94 }
    },
    {
      id: 'matcha',
      name: '抹茶',
      tag: '清香',
      color: '#4FD17C',
      light: '#B2F5C8',
      deep: '#1F9D55',
      rim: '#E3FCEC',
      accent: '#2B6CB0',
      particle: 'leaf',
      phys: { bounce: 1.02, stretch: 1.02, friction: 0.985, alpha: 0.95 }
    },
    {
      id: 'mango',
      name: '芒果',
      tag: '绵密',
      color: '#FFB82E',
      light: '#FFE28A',
      deep: '#E07B00',
      rim: '#FFF6D1',
      accent: '#FF6B35',
      particle: 'spark',
      phys: { bounce: 1.05, stretch: 1.06, friction: 0.985, alpha: 0.93 }
    },
    {
      id: 'blueberry',
      name: '蓝莓',
      tag: '果冻',
      color: '#6C63FF',
      light: '#B8B3FF',
      deep: '#4136C9',
      rim: '#E8E6FF',
      accent: '#FF7AD9',
      particle: 'bubble',
      phys: { bounce: 1.08, stretch: 1.03, friction: 0.988, alpha: 0.9 }
    },
    {
      id: 'cheese',
      name: '芝士',
      tag: '拉丝',
      color: '#FFD95A',
      light: '#FFF1B8',
      deep: '#E69F00',
      rim: '#FFFBE6',
      accent: '#FFFFFF',
      particle: 'ribbon',
      phys: { bounce: 0.96, stretch: 1.35, friction: 0.975, alpha: 0.96 }
    },
    {
      id: 'redbean',
      name: '红豆',
      tag: '软糯',
      color: '#C84B6E',
      light: '#F3A6BC',
      deep: '#8B2243',
      rim: '#FCE4EC',
      accent: '#FFD166',
      particle: 'bean',
      phys: { bounce: 1.0, stretch: 1.12, friction: 0.98, alpha: 0.97 }
    },
    {
      id: 'chili',
      name: '辣椒',
      tag: '暴走',
      color: '#FF4757',
      light: '#FF9AA2',
      deep: '#C0192A',
      rim: '#FFD6DA',
      accent: '#FFD32A',
      particle: 'flame',
      phys: { bounce: 1.24, stretch: 1.05, friction: 0.992, alpha: 0.94 }
    },
    {
      id: 'ice',
      name: '冰块',
      tag: '透心凉',
      color: '#48DBFB',
      light: '#C4F4FF',
      deep: '#0ABDE3',
      rim: '#FFFFFF',
      accent: '#A8E6FF',
      particle: 'crystal',
      phys: { bounce: 1.06, stretch: 0.92, friction: 0.998, alpha: 0.78 }
    }
  ];

  var ING_MAP = {};
  for (var i = 0; i < INGREDIENTS.length; i++) {
    ING_MAP[INGREDIENTS[i].id] = INGREDIENTS[i];
  }

  var VARIETIES = [
    {
      id: 'plain',
      name: '奶油白团子',
      rarity: '基础',
      desc: '白白胖胖的原味糯米大福，戳一下能晃三秒。',
      hint: '默认解锁',
      req: [],
      special: null,
      primary: '#FFF7E8',
      secondary: '#FFFFFF',
      deep: '#F0C59B',
      rim: '#E07A9E',
      outline: '#DF7A9D',
      alpha: 0.98,
      deco: 'none',
      particle: 'spark'
    },
    {
      id: 'unicorn_star',
      name: '星钻独角兽团',
      rarity: '限定',
      desc: '关注 Alex 游戏百宝箱解锁的梦幻彩虹独角兽果冻团！',
      hint: '关注作者免费领取',
      req: [],
      special: 'follow_gift',
      primary: '#FF6EC7',
      secondary: '#62D8FF',
      deep: '#8E54FF',
      rim: '#FFF6A8',
      alpha: 0.9,
      deco: 'unicorn',
      marble: true,
      particle: 'spark'
    },
    {
      id: 'strawberry_daifuku',
      name: '草莓奶油大福',
      rarity: '常驻',
      desc: '一口爆汁的粉嫩果冻团，头顶冒出元气小绿叶。',
      hint: '喂食：草莓',
      req: ['strawberry'],
      special: null,
      primary: '#FF6B9A',
      secondary: '#FFC2D6',
      deep: '#D82E68',
      rim: '#FFF0F5',
      alpha: 0.92,
      deco: 'leaf',
      particle: 'seed'
    },
    {
      id: 'matcha_mochi',
      name: '宇治抹茶团',
      rarity: '常驻',
      desc: '清香软糯的森系小团子，揉头会飘出淡淡茶粉。',
      hint: '喂食：抹茶',
      req: ['matcha'],
      special: null,
      primary: '#4CD47E',
      secondary: '#B6F5CB',
      deep: '#1E9B52',
      rim: '#ECFFF2',
      alpha: 0.93,
      deco: 'tea',
      particle: 'leaf'
    },
    {
      id: 'mango_jelly',
      name: '黄金芒果冻',
      rarity: '常驻',
      desc: '像阳光一样通透的果冻布丁，弹跳自带甜香。',
      hint: '喂食：芒果',
      req: ['mango'],
      special: null,
      primary: '#FFB92E',
      secondary: '#FFE794',
      deep: '#DC7700',
      rim: '#FFF9DF',
      alpha: 0.9,
      deco: 'halo',
      particle: 'spark'
    },
    {
      id: 'blueberry_boba',
      name: '蓝莓波波团',
      rarity: '常驻',
      desc: '晶莹紫蓝果冻质感，肚子里藏着 Q 弹小波波。',
      hint: '喂食：蓝莓',
      req: ['blueberry'],
      special: null,
      primary: '#7367FF',
      secondary: '#C2BDFF',
      deep: '#4134C4',
      rim: '#F0EEFF',
      alpha: 0.88,
      deco: 'crown',
      particle: 'bubble'
    },
    {
      id: 'cheese_pull',
      name: '爆浆芝士球',
      rarity: '常驻',
      desc: '超级能拉丝的浓香芝士团，拉成面条也能弹回原样。',
      hint: '喂食：芝士',
      req: ['cheese'],
      special: null,
      primary: '#FFD84D',
      secondary: '#FFF3B8',
      deep: '#E09600',
      rim: '#FFFDF0',
      alpha: 0.95,
      deco: 'drip',
      particle: 'ribbon'
    },
    {
      id: 'redbean_mochi',
      name: '蜜意红豆团',
      rarity: '常驻',
      desc: '裹满绵密红豆沙的复古甜品团，手感扎实又温柔。',
      hint: '喂食：红豆',
      req: ['redbean'],
      special: null,
      primary: '#D4567B',
      secondary: '#F8B8CB',
      deep: '#912346',
      rim: '#FFF0F5',
      alpha: 0.95,
      deco: 'ribbon',
      particle: 'bean'
    },
    {
      id: 'chili_pop',
      name: '火焰辣椒仔',
      rarity: '常驻',
      desc: '吃辣后原地起飞的小暴脾气，弹力直接拉满。',
      hint: '喂食：辣椒',
      req: ['chili'],
      special: null,
      primary: '#FF4B5C',
      secondary: '#FFA5AE',
      deep: '#BE1628',
      rim: '#FFE6E8',
      alpha: 0.93,
      deco: 'horns',
      particle: 'flame'
    },
    {
      id: 'ice_snow',
      name: '冰晶雪媚娘',
      rarity: '常驻',
      desc: '通透冰凉的水润团子，在盘子里滑溜溜抓不住。',
      hint: '喂食：冰块',
      req: ['ice'],
      special: null,
      primary: '#4AD9FF',
      secondary: '#CCF5FF',
      deep: '#079EC7',
      rim: '#FFFFFF',
      alpha: 0.78,
      deco: 'crystal',
      particle: 'crystal'
    },
    {
      id: 'strawberry_cheese',
      name: '草莓芝士奶盖',
      rarity: '双拼',
      desc: '粉白黄大理石双拼，又甜又拉丝的甜品铺人气王。',
      hint: '双拼：草莓 + 芝士',
      req: ['strawberry', 'cheese'],
      special: null,
      primary: '#FF6B9A',
      secondary: '#FFE066',
      deep: '#D82E68',
      rim: '#FFF8E7',
      alpha: 0.92,
      deco: 'drip',
      marble: true,
      particle: 'seed'
    },
    {
      id: 'matcha_redbean',
      name: '抹茶红豆大福',
      rarity: '双拼',
      desc: '经典宇治抹茶裹红豆，甜而不腻的日系招牌。',
      hint: '双拼：抹茶 + 红豆',
      req: ['matcha', 'redbean'],
      special: null,
      primary: '#4CD47E',
      secondary: '#E26A8D',
      deep: '#1F9650',
      rim: '#EEFFF4',
      alpha: 0.94,
      deco: 'tea',
      marble: true,
      particle: 'bean'
    },
    {
      id: 'mango_pomelo',
      name: '杨枝甘露冻',
      rarity: '双拼',
      desc: '冰凉芒果果冻混合椰奶光晕，夏日一口降温。',
      hint: '双拼：芒果 + 冰块',
      req: ['mango', 'ice'],
      special: null,
      primary: '#FFC038',
      secondary: '#7CE8FF',
      deep: '#DC7D00',
      rim: '#FFFFFF',
      alpha: 0.82,
      deco: 'crystal',
      marble: true,
      particle: 'crystal'
    },
    {
      id: 'berry_mousse',
      name: '莓果双拼慕斯',
      rarity: '双拼',
      desc: '草莓粉与蓝莓紫交织的梦幻马卡龙渐变团。',
      hint: '双拼：草莓 + 蓝莓',
      req: ['strawberry', 'blueberry'],
      special: null,
      primary: '#FF66A3',
      secondary: '#7C70FF',
      deep: '#A12A82',
      rim: '#FFF0FA',
      alpha: 0.88,
      deco: 'crown',
      marble: true,
      particle: 'bubble'
    },
    {
      id: 'cheese_redbean',
      name: '芝士红豆烧',
      rarity: '双拼',
      desc: '拉丝芝士遇上软糯红豆，一捏就冒出治愈香气。',
      hint: '双拼：芝士 + 红豆',
      req: ['cheese', 'redbean'],
      special: null,
      primary: '#FFD54F',
      secondary: '#D4567B',
      deep: '#C66A00',
      rim: '#FFF8E1',
      alpha: 0.94,
      deco: 'ribbon',
      marble: true,
      particle: 'ribbon'
    },
    {
      id: 'lava_demon',
      name: '暴躁熔岩团',
      rarity: '变异',
      desc: '炽热芝士与辣椒剧烈摔打觉醒，长出迷你小恶魔角。',
      hint: '变异：辣椒 + 芝士 + Q弹度达75',
      req: ['chili', 'cheese'],
      special: 'bounce75',
      primary: '#FF3D5A',
      secondary: '#FFD32A',
      deep: '#A90D24',
      rim: '#FFF0B3',
      alpha: 0.92,
      deco: 'horns',
      marble: true,
      particle: 'flame'
    },
    {
      id: 'raindrop_cake',
      name: '水晶水信玄饼',
      rarity: '变异',
      desc: '近乎全透明的蓝莓冰晶，轻柔顺毛后绽放星芒。',
      hint: '变异：蓝莓 + 冰块 + 开心值达85',
      req: ['blueberry', 'ice'],
      special: 'mood85',
      primary: '#74B9FF',
      secondary: '#A29BFE',
      deep: '#3B68D6',
      rim: '#FFFFFF',
      alpha: 0.68,
      deco: 'crystal',
      marble: true,
      particle: 'crystal'
    },
    {
      id: 'ice_fire',
      name: '冰火鸳鸯团',
      rarity: '变异',
      desc: '左半边冒火右半边结霜的奇幻双面果冻团。',
      hint: '变异：辣椒 + 冰块',
      req: ['chili', 'ice'],
      special: null,
      primary: '#FF4B5C',
      secondary: '#4AD9FF',
      deep: '#7E2B86',
      rim: '#FFFFFF',
      alpha: 0.85,
      deco: 'halo',
      marble: true,
      particle: 'spark'
    },
    {
      id: 'nebula_dizzy',
      name: '晕乎星云团',
      rarity: '彩蛋',
      desc: '被抛飞撞墙太多次后悟道成仙，浑身散发星河光芒。',
      hint: '彩蛋：单局连续抛甩弹撞 8 次触发',
      req: [],
      special: 'fling8',
      primary: '#A855F7',
      secondary: '#FF6EC7',
      deep: '#4C1D95',
      rim: '#E0F2FE',
      alpha: 0.84,
      deco: 'nebula',
      marble: true,
      particle: 'spark'
    }
  ];

  var VARIETY_MAP = {};
  for (var j = 0; j < VARIETIES.length; j++) {
    VARIETY_MAP[VARIETIES[j].id] = VARIETIES[j];
  }

  var CUSTOMERS = [
    { id: 'bunny', name: '桃桃兔', color: '#FF9EBB', ear: 'bunny' },
    { id: 'cat', name: '布丁猫', color: '#FFC46B', ear: 'cat' },
    { id: 'bear', name: '焦糖熊', color: '#D49A6A', ear: 'bear' },
    { id: 'frog', name: '薄荷蛙', color: '#7BE0A0', ear: 'frog' },
    { id: 'fox', name: '蜜柑狐', color: '#FF8A5B', ear: 'fox' },
    { id: 'panda', name: '团团熊', color: '#9BA8B5', ear: 'bear' }
  ];

  // 24 个精心编排的主线订单，之后进入无限随机大师订单
  var LEVELS = [
    { lv: 1, customer: 'bunny', title: '开张第一单', reqIng: ['strawberry'], bounce: 40, stretch: 0, mood: 60, reward: 60, tip: '喂草莓，甩一甩或揉头让它开心！' },
    { lv: 2, customer: 'frog', title: '清香午后茶', reqIng: ['matcha'], bounce: 50, stretch: 0, mood: 60, reward: 70, tip: '喂抹茶，多拍拍甩甩提高Q弹度' },
    { lv: 3, customer: 'cat', title: '拉丝芝士控', reqIng: ['cheese'], bounce: 30, stretch: 55, mood: 55, reward: 80, tip: '喂芝士，按住团子往两侧拉长！' },
    { lv: 4, customer: 'bear', title: '阳光芒果冻', reqIng: ['mango'], bounce: 60, stretch: 0, mood: 70, reward: 85, tip: '喂芒果，拍出弹性再画圈顺毛' },
    { lv: 5, customer: 'fox', title: '晶莹波波球', reqIng: ['blueberry'], bounce: 55, stretch: 40, mood: 65, reward: 95, tip: '蓝莓团又弹又能拉，别忘哄开心' },
    { lv: 6, customer: 'panda', title: '复古红豆沙', reqIng: ['redbean'], bounce: 50, stretch: 50, mood: 75, reward: 100, tip: '温柔画圈揉搓，开心值涨得最快' },
    { lv: 7, customer: 'bunny', title: '招牌草莓奶盖', reqIng: ['strawberry', 'cheese'], bounce: 45, stretch: 65, mood: 65, reward: 120, tip: '依次喂草莓和芝士，合成双拼！' },
    { lv: 8, customer: 'frog', title: '宇治金时大福', reqIng: ['matcha', 'redbean'], bounce: 65, stretch: 45, mood: 70, reward: 125, tip: '抹茶配红豆，拍打拉丝都要到位' },
    { lv: 9, customer: 'fox', title: '冰爽雪媚娘', reqIng: ['ice'], bounce: 70, stretch: 0, mood: 70, reward: 130, tip: '冰块团很滑溜，甩起来撞墙弹跳' },
    { lv: 10, customer: 'cat', title: '暴走小辣椒', reqIng: ['chili'], bounce: 80, stretch: 0, mood: 60, reward: 140, tip: '吃辣椒会乱跳！趁机攒满Q弹度' },
    { lv: 11, customer: 'bear', title: '夏日杨枝甘露', reqIng: ['mango', 'ice'], bounce: 70, stretch: 40, mood: 75, reward: 150, tip: '芒果加冰块，清爽又水润' },
    { lv: 12, customer: 'bunny', title: '梦幻莓果慕斯', reqIng: ['strawberry', 'blueberry'], bounce: 65, stretch: 60, mood: 80, reward: 160, tip: '草莓配蓝莓，解锁梦幻渐变双拼' },
    { lv: 13, customer: 'panda', title: '暖心芝士红豆', reqIng: ['cheese', 'redbean'], bounce: 50, stretch: 80, mood: 75, reward: 170, tip: '把芝士红豆拉到极致长！' },
    { lv: 14, customer: 'fox', title: '冰火两重天', reqIng: ['chili', 'ice'], bounce: 85, stretch: 45, mood: 70, reward: 185, tip: '辣椒加冰块，触发稀有冰火鸳鸯团' },
    { lv: 15, customer: 'cat', title: '觉醒熔岩恶魔', reqIng: ['chili', 'cheese'], bounce: 80, stretch: 70, mood: 65, reward: 200, tip: '辣椒+芝士且Q弹达75触发变异！' },
    { lv: 16, customer: 'frog', title: '透明水信玄饼', reqIng: ['blueberry', 'ice'], bounce: 65, stretch: 50, mood: 88, reward: 210, tip: '蓝莓+冰块+超高开心值触发水晶变异' },
    { lv: 17, customer: 'bunny', title: '极弹草莓大师', reqIng: ['strawberry'], bounce: 92, stretch: 60, mood: 85, reward: 220, tip: '升级工坊木槌或粉质能更快达标' },
    { lv: 18, customer: 'bear', title: '超长拉丝挑战', reqIng: ['strawberry', 'cheese'], bounce: 65, stretch: 92, mood: 80, reward: 235, tip: '反复向不同方向拉扯芝士大福' },
    { lv: 19, customer: 'panda', title: '治愈系满格', reqIng: ['matcha', 'redbean'], bounce: 75, stretch: 65, mood: 95, reward: 245, tip: '画圈顺毛哄到满格开心值' },
    { lv: 20, customer: 'fox', title: '果冻冰晶派对', reqIng: ['mango', 'ice'], bounce: 88, stretch: 65, mood: 85, reward: 260, tip: '高弹性+拉丝+好心情缺一不可' },
    { lv: 21, customer: 'cat', title: '熔岩拉丝风暴', reqIng: ['chili', 'cheese'], bounce: 92, stretch: 88, mood: 75, reward: 280, tip: '暴躁熔岩团的终极考验' },
    { lv: 22, customer: 'bunny', title: '莓果皇冠大福', reqIng: ['strawberry', 'blueberry'], bounce: 85, stretch: 85, mood: 92, reward: 300, tip: '三项指标全部逼近满分' },
    { lv: 23, customer: 'frog', title: '水晶玄饼传说', reqIng: ['blueberry', 'ice'], bounce: 88, stretch: 75, mood: 95, reward: 320, tip: '像呵护水晶一样揉出完美玄饼' },
    { lv: 24, customer: 'bear', title: '甜品铺毕业考', reqIng: ['chili', 'ice'], bounce: 95, stretch: 85, mood: 92, reward: 360, tip: '冰火鸳鸯巅峰订单，冲刺三星！' }
  ];

  var UPGRADES = [
    {
      id: 'flour',
      name: '特级糯米粉',
      desc: '提升每次拍打与弹跳获得的 Q 弹度',
      maxLv: 5,
      baseCost: 80,
      costStep: 75,
      effectText: function (lv) { return 'Q弹增速 +' + (lv * 20) + '%'; }
    },
    {
      id: 'mallet',
      name: '柔韧拉伸膏',
      desc: '提升拉扯时的拉丝进度与手感回弹',
      maxLv: 5,
      baseCost: 90,
      costStep: 80,
      effectText: function (lv) { return '拉丝增速 +' + (lv * 22) + '%'; }
    },
    {
      id: 'sugar',
      name: '治愈糖霜粉',
      desc: '揉头顺毛与喂食获得的开心值大幅提升',
      maxLv: 5,
      baseCost: 85,
      costStep: 75,
      effectText: function (lv) { return '开心增速 +' + (lv * 22) + '%'; }
    },
    {
      id: 'box',
      name: '高颜礼盒包装',
      desc: '每笔订单出餐获得的糯米币收益提升',
      maxLv: 5,
      baseCost: 110,
      costStep: 95,
      effectText: function (lv) { return '金币收益 +' + (lv * 25) + '%'; }
    }
  ];

  var THEMES = [
    {
      id: 'strawberry_milk',
      name: '草莓奶昔台',
      cost: 0,
      bgTop: '#FFF0F6',
      bgMid: '#FFE0EE',
      bgBot: '#FFD1E6',
      tableTop: '#FFF7FA',
      tableEdge: '#FFB8D2',
      dot: 'rgba(255, 118, 168, 0.16)',
      accent: '#FF5C8D'
    },
    {
      id: 'mint_soda',
      name: '薄荷海盐桌',
      cost: 180,
      bgTop: '#EBFFF6',
      bgMid: '#D4FCEB',
      bgBot: '#BDF5E0',
      tableTop: '#F4FFFA',
      tableEdge: '#8AE8C2',
      dot: 'rgba(46, 204, 138, 0.16)',
      accent: '#18B877'
    },
    {
      id: 'peach_fizz',
      name: '蜜桃橘子汽水',
      cost: 280,
      bgTop: '#FFF6EB',
      bgMid: '#FFE6C9',
      bgBot: '#FFD4A8',
      tableTop: '#FFFBF5',
      tableEdge: '#FFB97A',
      dot: 'rgba(255, 145, 77, 0.16)',
      accent: '#FF7F3F'
    },
    {
      id: 'star_berry',
      name: '星河蓝莓夜',
      cost: 420,
      bgTop: '#EEF0FF',
      bgMid: '#DCE0FF',
      bgBot: '#C9CFFF',
      tableTop: '#F6F7FF',
      tableEdge: '#A3AEFF',
      dot: 'rgba(108, 99, 255, 0.16)',
      accent: '#6C63FF'
    }
  ];

  function getLevelConfig(lv) {
    if (lv <= LEVELS.length) return LEVELS[lv - 1];
    // 无尽随机大师订单
    var seed = lv * 9301 + 49297;
    function rand() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }
    var pairs = [
      ['strawberry', 'cheese'],
      ['matcha', 'redbean'],
      ['mango', 'ice'],
      ['strawberry', 'blueberry'],
      ['cheese', 'redbean'],
      ['chili', 'cheese'],
      ['blueberry', 'ice'],
      ['chili', 'ice']
    ];
    var pick = pairs[Math.floor(rand() * pairs.length)];
    var cust = CUSTOMERS[Math.floor(rand() * CUSTOMERS.length)];
    return {
      lv: lv,
      customer: cust.id,
      title: '大师特调 #' + lv,
      reqIng: pick.slice(),
      bounce: 75 + Math.floor(rand() * 20),
      stretch: 65 + Math.floor(rand() * 25),
      mood: 80 + Math.floor(rand() * 15),
      reward: 320 + Math.min(200, (lv - 24) * 15),
      tip: '双拼大师单，尽量把三项拉满冲三星！'
    };
  }

  function resolveVariety(eatenList, stats) {
    var has = {};
    for (var i = 0; i < eatenList.length; i++) has[eatenList[i]] = true;

    // 彩蛋优先
    if (stats && stats.flingCount >= 8) {
      return VARIETY_MAP.nebula_dizzy;
    }
    // 变异优先
    if (has.chili && has.cheese && stats && stats.bounce >= 75) {
      return VARIETY_MAP.lava_demon;
    }
    if (has.blueberry && has.ice && stats && stats.mood >= 85) {
      return VARIETY_MAP.raindrop_cake;
    }
    if (has.chili && has.ice) {
      return VARIETY_MAP.ice_fire;
    }
    // 双拼
    if (has.strawberry && has.cheese) return VARIETY_MAP.strawberry_cheese;
    if (has.matcha && has.redbean) return VARIETY_MAP.matcha_redbean;
    if (has.mango && has.ice) return VARIETY_MAP.mango_pomelo;
    if (has.strawberry && has.blueberry) return VARIETY_MAP.berry_mousse;
    if (has.cheese && has.redbean) return VARIETY_MAP.cheese_redbean;

    // 单味按最近吃的
    if (eatenList.length > 0) {
      var last = eatenList[eatenList.length - 1];
      var singleMap = {
        strawberry: VARIETY_MAP.strawberry_daifuku,
        matcha: VARIETY_MAP.matcha_mochi,
        mango: VARIETY_MAP.mango_jelly,
        blueberry: VARIETY_MAP.blueberry_boba,
        cheese: VARIETY_MAP.cheese_pull,
        redbean: VARIETY_MAP.redbean_mochi,
        chili: VARIETY_MAP.chili_pop,
        ice: VARIETY_MAP.ice_snow
      };
      if (singleMap[last]) return singleMap[last];
    }
    return VARIETY_MAP.plain;
  }

  App.Data = {
    INGREDIENTS: INGREDIENTS,
    ING_MAP: ING_MAP,
    VARIETIES: VARIETIES,
    VARIETY_MAP: VARIETY_MAP,
    CUSTOMERS: CUSTOMERS,
    LEVELS: LEVELS,
    UPGRADES: UPGRADES,
    THEMES: THEMES,
    getLevelConfig: getLevelConfig,
    resolveVariety: resolveVariety
  };
})(window);
