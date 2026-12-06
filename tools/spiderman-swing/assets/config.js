(function (root) {
  'use strict';

  var App = (root.SpiderSwingApp = root.SpiderSwingApp || {});

  App.Config = {
    appName: '蜘蛛侠：城市荡丝',
    brandName: 'Alex 游戏百宝箱',
    recordFsMaxMs: 59000,
    recordFsMaxBytes: 33554432,
    shareTitle: '横屏穿梭五大秘境，十连荡丝召唤时空黑洞狂飙五千米',
    shareContent:
      '单指发射蛛丝在摩天楼、巨木森林、荒漠废墟与外星轨道之间飞跃，躲避斥力漩涡、手部射丝将巡逻机裹成白茧坠落，连荡十回合还能开启时空黑洞直接跃迁 5000 米！\n\n支持一键切换横屏视野与 6 套战衣解锁，快来比比谁能冲破两万米大关。\n\n#小红书小工具 #Alex游戏百宝箱 #蜘蛛侠城市荡丝 #解压小游戏 #休闲动作',
    titles: [
      { minMeters: 0, name: '友善好邻居', sub: '摩天都市初露锋芒' },
      { minMeters: 1000, name: '高空飞翼侠', sub: '霓虹高楼如履平地' },
      { minMeters: 2500, name: '林海破风者', sub: '巨木藤蔓间自由穿梭' },
      { minMeters: 5000, name: '荒漠斥力征服者', sub: '无人废墟逆风突围' },
      { minMeters: 7500, name: '奇峰索道大师', sub: '悬崖云海之上御风而行' },
      { minMeters: 10000, name: '星际黑洞传奇', sub: '跨越万米迈入异星轨道' },
      { minMeters: 20000, name: '多元宇宙领航员', sub: '两万米超时空霸主' }
    ]
  };

  App.getCityTitle = function (meters) {
    var list = App.Config.titles;
    var pick = list[0];
    for (var i = 0; i < list.length; i++) {
      if (meters >= list[i].minMeters) pick = list[i];
    }
    return pick;
  };
})(typeof window !== 'undefined' ? window : globalThis);
