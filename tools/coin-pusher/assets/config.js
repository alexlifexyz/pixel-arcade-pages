(function (root) {
  'use strict';

  var COLLECTIBLES = [
    { id: 'gem_azure', name: '海蓝宝石', rarity: '常见', value: 15, color: '#0284c7', accent: '#bae6fd', shape: 'diamond' },
    { id: 'gem_ruby', name: '红曜石心', rarity: '常见', value: 18, color: '#be123c', accent: '#fecdd3', shape: 'heart' },
    { id: 'gem_emerald', name: '翠绿祖母绿', rarity: '常见', value: 20, color: '#047857', accent: '#a7f3d0', shape: 'hex' },
    { id: 'badge_star', name: '亮星徽章', rarity: '精良', value: 25, color: '#1d4ed8', accent: '#bfdbfe', shape: 'star' },
    { id: 'badge_crown', name: '琥珀小皇冠', rarity: '精良', value: 30, color: '#b45309', accent: '#fde68a', shape: 'crown' },
    { id: 'toy_bear', name: '糖果小熊仔', rarity: '精良', value: 32, color: '#9d174d', accent: '#fbcfe8', shape: 'bear' },
    { id: 'toy_rocket', name: '复古小火箭', rarity: '稀有', value: 40, color: '#0f766e', accent: '#99f6e4', shape: 'rocket' },
    { id: 'toy_cat', name: '橘猫小摆件', rarity: '稀有', value: 45, color: '#c2410c', accent: '#fed7aa', shape: 'cat' },
    { id: 'badge_planet', name: '星环纪念章', rarity: '稀有', value: 50, color: '#4338ca', accent: '#c7d2fe', shape: 'planet' },
    { id: 'gem_prism', name: '幻彩棱镜石', rarity: '典藏', value: 65, color: '#6d28d9', accent: '#ddd6fe', shape: 'prism' },
    { id: 'toy_dino', name: '像素小恐龙', rarity: '典藏', value: 80, color: '#15803d', accent: '#bbf7d0', shape: 'dino' },
    { id: 'badge_legend', name: '实验室徽章', rarity: '传说', value: 100, color: '#0f766e', accent: '#ccfbf1', shape: 'trophy' }
  ];

  // 清新马卡龙桌面玩具与原木实验室风，彻底去除了传统红金暗黑机框
  var THEMES = [
    {
      id: 'nordic_sky',
      name: '晴空原木盘',
      unlockCount: 0,
      bgTop: '#0c2340',
      bgBottom: '#163861',
      frameOuter: '#1e4b7a',
      frameBezel: '#7dd3fc',
      backWallTop: '#163559',
      backWallBot: '#214d7a',
      deckBack: '#133152',
      deckFront: '#1b4470',
      sliderTop: '#e2e8f0',
      sliderTopShade: '#94a3b8',
      sliderFace: '#0284c7',
      stripeColor: '#38bdf8',
      accent: '#38bdf8'
    },
    {
      id: 'mint_studio',
      name: '薄荷冰晶盘',
      unlockCount: 3,
      bgTop: '#0a2b2b',
      bgBottom: '#134745',
      frameOuter: '#115e59',
      frameBezel: '#5eead4',
      backWallTop: '#0f3d3b',
      backWallBot: '#185451',
      deckBack: '#0d3634',
      deckFront: '#154d4a',
      sliderTop: '#e2e8f0',
      sliderTopShade: '#94a3b8',
      sliderFace: '#0d9488',
      stripeColor: '#2dd4bf',
      accent: '#5eead4'
    },
    {
      id: 'warm_wood',
      name: '暖阳胡桃盘',
      unlockCount: 6,
      bgTop: '#261810',
      bgBottom: '#3d2619',
      frameOuter: '#5c3824',
      frameBezel: '#fdba74',
      backWallTop: '#362115',
      backWallBot: '#4d2f1e',
      deckBack: '#2e1c12',
      deckFront: '#452b1c',
      sliderTop: '#f5f5f4',
      sliderTopShade: '#a8a29e',
      sliderFace: '#0369a1',
      stripeColor: '#38bdf8',
      accent: '#fb923c'
    }
  ];

  root.WaterfallDeskConfig = {
    appName: '桌面瀑布叠叠乐',
    brandName: '摸鱼解压实验室',
    slogan: '物理叠片滑落，触发全盘瀑布',
    shareTitle: '物理瀑布叠叠乐：一落下去全盘瀑布',
    shareContent:
      '把物理叠片滑盘装进手机里了！顶部弹珠钉阵叮当弹跳穿过双片门，悬崖边两层马卡龙圆片摇摇欲坠，两片下去直接整盘瀑布倾泻。\n\n' +
      '带护栏防侧漏、轻拍震盘和连落加速时刻，还能收集 12 款宝石徽章图鉴解锁不同桌面材质。\n\n' +
      '你最高一次连滑落了多少枚彩色圆片？评论区晒出你的战绩卡！\n\n' +
      '#小红书小工具 #摸鱼解压实验室 #桌面瀑布叠叠乐 #解压小游戏',
    recordFsMaxMs: 59000,
    recordFsMaxBytes: 33554432,
    collectibles: COLLECTIBLES,
    themes: THEMES
  };
})(typeof window !== 'undefined' ? window : global);
