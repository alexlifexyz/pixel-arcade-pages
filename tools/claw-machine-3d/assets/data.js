(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CM_DATA = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var SERIES = [
    {
      id: 'cream_pets',
      name: '奶油萌宠季',
      shortName: '奶油萌宠',
      subtitle: '软萌羊羔绒经典系列 · 8 款盲盒',
      unlockType: 'free',
      unlockLabel: '已免费开放',
      accent: '#f6a6b8',
      previewDollId: 'starlight_crown'
    },
    {
      id: 'sweet_bakery',
      name: '甜品烘焙季',
      shortName: '甜品烘焙',
      subtitle: '顶橘水豚与焦糖萌友 · 8 款盲盒',
      unlockType: 'follow',
      unlockLabel: '关注作者解锁',
      accent: '#f59e0b',
      previewDollId: 'caramel_capy'
    },
    {
      id: 'deep_sea',
      name: '深海星梦季',
      shortName: '深海星梦',
      subtitle: '珊瑚六角龙与极光龙 · 8 款盲盒',
      unlockType: 'gift',
      unlockLabel: '送星光礼物解锁',
      accent: '#38bdf8',
      previewDollId: 'coral_axolotl'
    }
  ];

  var DOLLS = [
    // ================= 1. 奶油萌宠季（默认 8 款） =================
    {
      id: 'pudding_bear',
      seriesId: 'cream_pets',
      name: '奶油布丁熊',
      rarity: 'common',
      rarityLabel: '经典款',
      score: 30,
      radius: 0.255,
      weight: 1.0,
      bodyColor: '#f3d5a5',
      accentColor: '#c98a4b',
      cheekColor: '#f48ca3',
      shape: 'bear',
      desc: '蓬松焦糖奶油绒毛，抱着软乎乎像刚出炉的布丁。'
    },
    {
      id: 'sakura_bunny',
      seriesId: 'cream_pets',
      name: '樱花垂耳兔',
      rarity: 'common',
      rarityLabel: '经典款',
      score: 35,
      radius: 0.25,
      weight: 0.95,
      bodyColor: '#f9d6e0',
      accentColor: '#f28ca8',
      cheekColor: '#ff7b9c',
      shape: 'bunny',
      desc: '一对超长粉嫩垂耳，轻轻晃动时自带春日樱花气息。'
    },
    {
      id: 'mint_dino',
      seriesId: 'cream_pets',
      name: '薄荷小奶龙',
      rarity: 'common',
      rarityLabel: '经典款',
      score: 40,
      radius: 0.26,
      weight: 1.05,
      bodyColor: '#9be0c8',
      accentColor: '#5cb89b',
      cheekColor: '#f69aa8',
      shape: 'dino',
      desc: '背脊排着三颗软软三角背鳍，看似凶萌实则超黏人。'
    },
    {
      id: 'strawberry_cat',
      seriesId: 'cream_pets',
      name: '草莓布丁猫',
      rarity: 'rare',
      rarityLabel: '人气款',
      score: 55,
      radius: 0.25,
      weight: 1.0,
      bodyColor: '#fff4f6',
      accentColor: '#f26b8a',
      cheekColor: '#ff8da6',
      shape: 'cat',
      desc: '耳畔别着草莓丝带结，是甜品店里的头号招牌猫掌柜。'
    },
    {
      id: 'cloud_sheep',
      seriesId: 'cream_pets',
      name: '云朵棉花羊',
      rarity: 'rare',
      rarityLabel: '人气款',
      score: 60,
      radius: 0.26,
      weight: 0.92,
      bodyColor: '#eef4fb',
      accentColor: '#9ab6e0',
      cheekColor: '#f69eb0',
      shape: 'sheep',
      desc: '头顶环绕七朵蓬松羊羔绒泡芙卷，揉起来超级解压。'
    },
    {
      id: 'peach_shiba',
      seriesId: 'cream_pets',
      name: '蜜桃柴犬团',
      rarity: 'rare',
      rarityLabel: '人气款',
      score: 65,
      radius: 0.255,
      weight: 1.05,
      bodyColor: '#f6b888',
      accentColor: '#fff5e8',
      cheekColor: '#f28482',
      shape: 'shiba',
      desc: '圆鼓鼓蜜桃色大脸盘，笑起来自带治愈系满分元气。'
    },
    {
      id: 'astro_cub',
      seriesId: 'cream_pets',
      name: '星际宇航熊',
      rarity: 'epic',
      rarityLabel: '珍藏款',
      score: 95,
      radius: 0.265,
      weight: 1.12,
      bodyColor: '#d9e6f7',
      accentColor: '#5b8def',
      cheekColor: '#f598b0',
      shape: 'astro',
      desc: '戴着透明琉璃宇航头盔，准备搭乘爪机飞向银河系。'
    },
    {
      id: 'starlight_crown',
      seriesId: 'cream_pets',
      name: '星光皇冠熊',
      rarity: 'hidden',
      rarityLabel: '隐藏款',
      score: 160,
      radius: 0.265,
      weight: 1.10,
      bodyColor: '#ffe7b3',
      accentColor: '#e5a93c',
      cheekColor: '#f47b96',
      shape: 'crown_bear',
      desc: '头戴拉丝鎏金小皇冠的限定馆长，整台娃娃机的幸运之星。'
    },

    // ================= 2. 甜品烘焙季（关注解锁 8 款） =================
    {
      id: 'matcha_frog',
      seriesId: 'sweet_bakery',
      name: '抹茶大眼蛙',
      rarity: 'common',
      rarityLabel: '经典款',
      score: 35,
      radius: 0.255,
      weight: 0.98,
      bodyColor: '#a8d98e',
      accentColor: '#5d9b4d',
      cheekColor: '#f799a8',
      shape: 'frog',
      desc: '头顶一对圆溜溜大眼包，泡在宇治抹茶奶盖里发呆。'
    },
    {
      id: 'mango_chick',
      seriesId: 'sweet_bakery',
      name: '芒果胖胖鸡',
      rarity: 'common',
      rarityLabel: '经典款',
      score: 40,
      radius: 0.25,
      weight: 0.96,
      bodyColor: '#ffe07d',
      accentColor: '#f59e0b',
      cheekColor: '#fb8a8a',
      shape: 'chick',
      desc: '头顶三撮翘翘呆毛配小橙嘴，圆滚滚像一颗熟透大芒果。'
    },
    {
      id: 'choco_penguin',
      seriesId: 'sweet_bakery',
      name: '可可企鹅崽',
      rarity: 'common',
      rarityLabel: '经典款',
      score: 45,
      radius: 0.255,
      weight: 1.04,
      bodyColor: '#594a4e',
      accentColor: '#fff6ec',
      cheekColor: '#f497a9',
      shape: 'penguin',
      desc: '黑巧毛绒外衣搭配奶白肚皮，走路摇摇晃晃超爱贴贴。'
    },
    {
      id: 'taro_fox',
      seriesId: 'sweet_bakery',
      name: '芋泥九尾狐',
      rarity: 'rare',
      rarityLabel: '人气款',
      score: 60,
      radius: 0.255,
      weight: 1.0,
      bodyColor: '#d4c1f0',
      accentColor: '#9b72cf',
      cheekColor: '#f698b6',
      shape: 'fox',
      desc: '尖尖紫薯大耳朵配身后蓬松毛绒大尾，温柔又带点小调皮。'
    },
    {
      id: 'berry_panda',
      seriesId: 'sweet_bakery',
      name: '莓果圆滚熊',
      rarity: 'rare',
      rarityLabel: '人气款',
      score: 65,
      radius: 0.26,
      weight: 1.06,
      bodyColor: '#fcfaf7',
      accentColor: '#2d3142',
      cheekColor: '#f47b96',
      shape: 'panda',
      desc: '经典黑白圆耳与招牌黑眼圈，最喜欢在机台里打滚卖萌。'
    },
    {
      id: 'cream_alpaca',
      seriesId: 'sweet_bakery',
      name: '奶盖羊驼宝',
      rarity: 'rare',
      rarityLabel: '人气款',
      score: 70,
      radius: 0.255,
      weight: 1.0,
      bodyColor: '#f8efe4',
      accentColor: '#d6a97a',
      cheekColor: '#f598a8',
      shape: 'alpaca',
      desc: '自带蓬松卷毛刘海与两只竖立长耳，气质慵懒的甜品鉴赏家。'
    },
    {
      id: 'caramel_capy',
      seriesId: 'sweet_bakery',
      name: '焦糖水豚君',
      rarity: 'epic',
      rarityLabel: '珍藏款',
      score: 105,
      radius: 0.265,
      weight: 1.12,
      bodyColor: '#b98962',
      accentColor: '#ff8c24',
      cheekColor: '#e88b7d',
      shape: 'capybara',
      desc: '头顶稳稳顶着一颗带叶小橘子，情绪永远稳定零内耗。'
    },
    {
      id: 'golden_donut_bear',
      seriesId: 'sweet_bakery',
      name: '鎏金甜甜圈熊',
      rarity: 'hidden',
      rarityLabel: '隐藏款',
      score: 180,
      radius: 0.265,
      weight: 1.12,
      bodyColor: '#ffe0a8',
      accentColor: '#f472b6',
      cheekColor: '#fb7185',
      shape: 'donut_bear',
      desc: '套着草莓糖霜甜甜圈救生圈与鎏金王冠，甜品季压轴藏品。'
    },

    // ================= 3. 深海星梦季（送礼物解锁 8 款） =================
    {
      id: 'bubble_octo',
      seriesId: 'deep_sea',
      name: '泡泡小章鱼',
      rarity: 'common',
      rarityLabel: '经典款',
      score: 40,
      radius: 0.255,
      weight: 0.96,
      bodyColor: '#f8a5c2',
      accentColor: '#e66794',
      cheekColor: '#ff7b9c',
      shape: 'octopus',
      desc: '裙摆般环绕着八只软萌卷触手，最爱吹出粉色海盐泡泡。'
    },
    {
      id: 'jelly_whale',
      seriesId: 'deep_sea',
      name: '果冻蓝鲸宝',
      rarity: 'common',
      rarityLabel: '经典款',
      score: 45,
      radius: 0.26,
      weight: 1.05,
      bodyColor: '#7ec4ef',
      accentColor: '#e0f2fe',
      cheekColor: '#f69eb0',
      shape: 'whale',
      desc: '头顶冒出一簇晶莹水柱喷泉，肚皮像清凉海盐果冻。'
    },
    {
      id: 'pearl_seal',
      seriesId: 'deep_sea',
      name: '珍珠海豹团',
      rarity: 'common',
      rarityLabel: '经典款',
      score: 45,
      radius: 0.255,
      weight: 1.02,
      bodyColor: '#e6edf5',
      accentColor: '#94a3b8',
      cheekColor: '#f497a9',
      shape: 'seal',
      desc: '糯米团子般的胖海豹，甩着翘翘尾鳍在冰面上滑行。'
    },
    {
      id: 'coral_axolotl',
      seriesId: 'deep_sea',
      name: '珊瑚六角龙',
      rarity: 'rare',
      rarityLabel: '人气款',
      score: 70,
      radius: 0.255,
      weight: 0.98,
      bodyColor: '#ffd6e5',
      accentColor: '#ff5d8f',
      cheekColor: '#ff8da6',
      shape: 'axolotl',
      desc: '脸颊两侧舒展着六根珊瑚羽状外鳃，永远挂着治愈微笑。'
    },
    {
      id: 'star_narwhal',
      seriesId: 'deep_sea',
      name: '星尘独角鲸',
      rarity: 'rare',
      rarityLabel: '人气款',
      score: 75,
      radius: 0.26,
      weight: 1.04,
      bodyColor: '#b7c9f2',
      accentColor: '#f6c358',
      cheekColor: '#f598b0',
      shape: 'narwhal',
      desc: '额前闪耀着螺旋金色长角，传说碰到它就会欧气满满。'
    },
    {
      id: 'moon_jelly',
      seriesId: 'deep_sea',
      name: '月光水母酱',
      rarity: 'rare',
      rarityLabel: '人气款',
      score: 75,
      radius: 0.255,
      weight: 0.92,
      bodyColor: '#d9d2fc',
      accentColor: '#9f87f5',
      cheekColor: '#f799b8',
      shape: 'jellyfish',
      desc: '顶着梦幻荷叶边半透伞帽，在深海星空里轻盈漂浮。'
    },
    {
      id: 'shell_otter',
      seriesId: 'deep_sea',
      name: '贝壳海獭君',
      rarity: 'epic',
      rarityLabel: '珍藏款',
      score: 110,
      radius: 0.26,
      weight: 1.08,
      bodyColor: '#c9a686',
      accentColor: '#f6c358',
      cheekColor: '#f28c98',
      shape: 'otter',
      desc: '怀里紧紧抱着一颗鎏金大扇贝，睡觉也要牵着小伙伴的手。'
    },
    {
      id: 'aurora_dragon',
      seriesId: 'deep_sea',
      name: '极光水晶龙',
      rarity: 'hidden',
      rarityLabel: '隐藏款',
      score: 200,
      radius: 0.265,
      weight: 1.14,
      bodyColor: '#c7f2eb',
      accentColor: '#a78bfa',
      cheekColor: '#f472b6',
      shape: 'aurora_dragon',
      desc: '展开半透明极光双翼与金色龙角，深海星梦季至臻隐藏款。'
    }
  ];

  var DOLL_MAP = {};
  var SERIES_MAP = {};
  var SERIES_DOLLS = {};

  for (var s = 0; s < SERIES.length; s++) {
    SERIES_MAP[SERIES[s].id] = SERIES[s];
    SERIES_DOLLS[SERIES[s].id] = [];
  }
  for (var i = 0; i < DOLLS.length; i++) {
    DOLL_MAP[DOLLS[i].id] = DOLLS[i];
    if (SERIES_DOLLS[DOLLS[i].seriesId]) {
      SERIES_DOLLS[DOLLS[i].seriesId].push(DOLLS[i]);
    }
  }

  function getSeriesDolls(seriesId) {
    return SERIES_DOLLS[seriesId] || SERIES_DOLLS.cream_pets;
  }

  var BOUNDS = {
    minX: -1.12,
    maxX: 1.12,
    minZ: -0.92,
    maxZ: 0.92,
    floorY: 0.0,
    railY: 2.38,
    chuteMaxX: -0.42,
    chuteMinZ: 0.24,
    dividerH: 0.50
  };

  return {
    SERIES: SERIES,
    SERIES_MAP: SERIES_MAP,
    DOLLS: DOLLS,
    DOLL_MAP: DOLL_MAP,
    getSeriesDolls: getSeriesDolls,
    BOUNDS: BOUNDS
  };
});
