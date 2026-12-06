(function (root) {
  'use strict';

  var InkConfig = {
    appName: '一笔成曲',
    fullTitle: '一笔成曲：墨韵演奏家',
    brandName: '摸鱼解压实验室',
    brandTag: '#摸鱼解压实验室',
    toolTag: '#小红书小工具',
    campaignTags: '#还是书法有意思 #书法vibecoding',
    footerMotto: '指尖试墨千遍，不如案头提笔一回',

    // 59 秒带音轨录屏硬上限配置
    recordFsMaxMs: 59000,
    recordFsMaxBytes: 33554432,
    recordFps: 30,

    // 笔毫规格
    brushes: [
      {
        id: 'jianhao',
        name: '兼毫',
        desc: '软硬适中',
        minWidth: 5.5,
        maxWidth: 22,
        flyThreshold: 1.35,
        bleedRate: 0.9
      },
      {
        id: 'langhao',
        name: '狼毫',
        desc: '锋利飞白',
        minWidth: 3.5,
        maxWidth: 16,
        flyThreshold: 0.95,
        bleedRate: 0.55
      },
      {
        id: 'doubi',
        name: '斗笔',
        desc: '浑厚浓墨',
        minWidth: 9.0,
        maxWidth: 32,
        flyThreshold: 1.75,
        bleedRate: 1.25
      }
    ],

    // 墨色选项
    inks: [
      {
        id: 'nongmo',
        name: '松烟浓墨',
        rgb: [22, 20, 18],
        swatch: '#1A1816'
      },
      {
        id: 'qingmo',
        name: '淡墨微青',
        rgb: [46, 58, 66],
        swatch: '#384852'
      },
      {
        id: 'zhusha',
        name: '御用朱砂',
        rgb: [176, 38, 30],
        swatch: '#B0261E'
      }
    ],

    // 音色主题（对应名帖风格与五声音阶配器）
    instruments: [
      {
        id: 'kaishu',
        name: '编钟古琴',
        short: '楷韵',
        desc: '沉稳清越，顿笔如钟'
      },
      {
        id: 'xingshu',
        name: '古筝竹箫',
        short: '行云',
        desc: '连绵流转，滑音泛响'
      },
      {
        id: 'caoshu',
        name: '疾风琵琶',
        short: '狂草',
        desc: '清脆利落，飞白激昂'
      }
    ],

    // 中国五声音阶（宫商角徵羽）频率表，保证任意运笔皆和谐悦耳
    pentatonicFreqs: [
      261.63, 293.66, 329.63, 392.00, 440.00,
      523.25, 587.33, 659.25, 783.99, 880.00,
      1046.50
    ],
    pentatonicNames: ['宫', '商', '角', '徵', '羽'],

    // 笔记文案（严格不含风控词、敏感词与任何表情符号）
    shareTitle: '写一个字自动谱曲，测测你的书法人格',
    shareTags: '#小红书小工具 #还是书法有意思 #书法vibecoding #摸鱼解压实验室'
  };

  root.InkConfig = InkConfig;
})(typeof window !== 'undefined' ? window : this);
