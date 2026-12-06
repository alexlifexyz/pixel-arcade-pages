(function (root) {
  'use strict';

  var App = (root.GeoDashApp = root.GeoDashApp || {});

  App.Config = {
    appName: '霓虹方块冲刺',
    brandName: '摸鱼解压实验室',
    recordFsMaxMs: 59000,
    recordFsMaxBytes: 33554432,
    shareTitle: '方块踩着电音起飞，这节奏太上头了',
    shareContent:
      '#小红书小工具 踩着电音节拍跳跃翻转、躲避尖刺与重力反转！0.4秒极速重开手感太丝滑，看看你能冲到第几关多少进度？\n\n#摸鱼解压实验室 #霓虹方块冲刺 #音游跑酷 #节奏挑战 #解压小游戏',
    levels: [
      {
        id: 'stereo-pulse',
        name: '霓虹序曲',
        sub: '128 BPM · 经典方块节奏入门',
        bpm: 128,
        speed: 350,
        accent: '#38bdf8',
        bgTop: '#07142b',
        bgBot: '#0f294a',
        ground: '#0a1f3d',
        length: 14800
      },
      {
        id: 'gravity-flip',
        name: '时空反转',
        sub: '136 BPM · 重力传送门与飞船',
        bpm: 136,
        speed: 385,
        accent: '#c084fc',
        bgTop: '#16092e',
        bgBot: '#2b1055',
        ground: '#1e0b3e',
        length: 17200
      },
      {
        id: 'electro-overdrive',
        name: '极限超频',
        sub: '145 BPM · 高密跳环与极速冲刺',
        bpm: 145,
        speed: 420,
        accent: '#fb7185',
        bgTop: '#240814',
        bgBot: '#450a22',
        ground: '#2f0718',
        length: 19600
      },
      {
        id: 'endless-dash',
        name: '无尽超频',
        sub: '140 BPM · 无尽节拍冲榜挑战',
        bpm: 140,
        speed: 390,
        accent: '#34d399',
        bgTop: '#06201b',
        bgBot: '#0d3b32',
        ground: '#082922',
        length: 0
      }
    ],
    ranks: [
      { minPct: 0, name: '节奏见习生', sub: '刚踩上第一拍的起点' },
      { minPct: 25, name: '霓虹跳跃者', sub: '开始掌握尖刺与跳板节奏' },
      { minPct: 50, name: '电音冲刺手', sub: '半程冲刺稳如节拍器' },
      { minPct: 80, name: '几何追风者', sub: '离终点只差临门一跃' },
      { minPct: 100, name: '超频节奏大师', sub: '完美踩点零失误通关全曲' }
    ]
  };

  App.getRankTitle = function (pct) {
    var list = App.Config.ranks;
    var pick = list[0];
    for (var i = 0; i < list.length; i++) {
      if (pct >= list[i].minPct) pick = list[i];
    }
    return pick;
  };
})(typeof window !== 'undefined' ? window : globalThis);
