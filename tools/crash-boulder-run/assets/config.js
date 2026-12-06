(function (root) {
  'use strict';

  root.CrashRunConfig = {
    toolId: 'crash-boulder-run',
    appName: '古惑狼：巨石逃亡',
    brandName: '摸鱼解压实验室',
    recordFsMaxMs: 59000,
    recordFsMaxBytes: 33554432,
    shareTitle: '巨石在身后狂追太刺激，古惑狼旋风碎箱逃亡',
    shareContent:
      '谁还记得古惑狼被巨大滚石贴脸追着跑的名场面，每次起跑心跳都跟着提速。\n\n' +
      '现在单指左右划屏换道、上划飞跃深渊与红箱、点击触发招牌旋风转狂碎芒果木箱，跑出属于你的最高逃亡里程。你最多坚持了多少米？\n\n' +
      '#小红书小工具 #古惑狼 #巨石大逃亡 #解压跑酷 #摸鱼解压实验室',
    themes: [
      {
        id: 'jungle',
        name: '热带古迹',
        minDist: 0,
        skyTop: '#0f3d4c',
        skyBottom: '#2d7a6f',
        fogColor: 0x22685e,
        groundColor: 0x8a643b,
        trimColor: 0x3b6e35,
        boulderColor: 0x6b6054,
        boulderType: 'rock'
      },
      {
        id: 'ice',
        name: '极地冰原',
        minDist: 450,
        skyTop: '#0d2b4e',
        skyBottom: '#2d6ea3',
        fogColor: 0x235b8a,
        groundColor: 0xbfdcf2,
        trimColor: 0x5c96c7,
        boulderColor: 0xe6f3ff,
        boulderType: 'snow'
      },
      {
        id: 'lava',
        name: '火山神庙',
        minDist: 950,
        skyTop: '#2b1318',
        skyBottom: '#6e281d',
        fogColor: 0x5a2016,
        groundColor: 0x45322e,
        trimColor: 0xb54422,
        boulderColor: 0x382a27,
        boulderType: 'magma'
      }
    ],
    titles: [
      { minDist: 0, label: '丛林新兵' },
      { minDist: 250, label: '旋风碎箱手' },
      { minDist: 600, label: '滚石逃生专家' },
      { minDist: 1000, label: '神庙疾风传说' },
      { minDist: 1600, label: '古惑狼王' }
    ]
  };
})(typeof window !== 'undefined' ? window : globalThis);
