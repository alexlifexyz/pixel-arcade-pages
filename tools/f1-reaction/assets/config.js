(function (root) {
  'use strict';

  var F1Config = {
    appName: 'F1 极速发车反应',
    brandName: 'Alex 游戏百宝箱',
    brandTag: '#Alex游戏百宝箱',
    toolTag: '#小红书小工具',

    // 59 秒带音轨录屏硬上限配置
    recordFsMaxMs: 59000,
    recordFsMaxBytes: 33554432,
    recordFps: 30,

    // F1 发车灯节奏配置（毫秒）
    lightCount: 5,
    lightStepMs: 850,
    holdMinMs: 650,
    holdMaxMs: 3100,
    jumpStartLockMs: 360,
    seriesRounds: 5,

    // 现役冠军幽灵车发车直道基准反应时间（毫秒）
    championGhostMs: 185,
    championGhostName: '现役冠军幽灵车',

    // 操控模式与挑战模式默认值
    defaultControlMode: 'launch', // 'launch' 弹射起步 | 'tap' 极速拍停
    defaultChallengeMode: 'single', // 'single' 单次冲刺 | 'series' 5连发排位

    // 排行榜配置：正向积分 = max(1, 10000 - ms)
    leaderboard: {
      scoreBase: 10000,
      boardSingle: 1,
      boardSeries: 2,
      periods: [
        { id: 'day', label: '日榜', posterTitle: '今日围场极速榜' },
        { id: 'week', label: '周榜', posterTitle: '本周围场极速榜' },
        { id: 'month', label: '月榜', posterTitle: '本月围场极速榜' },
        { id: 'all', label: '全年榜', posterTitle: '全年围场总冠军榜' }
      ]
    },

    // 5 档反应时间评级（毫秒）
    tiers: [
      {
        id: 'champion',
        maxMs: 159,
        title: 'F1 现役冠军级',
        shortTitle: '冠军级',
        sub: '非人类外星反应',
        badge: 'CHAMPION REFLEX',
        color: '#FFD43B',
        glow: 'rgba(255, 212, 59, 0.55)',
        quip: '红灯刚灭你就已经冲进一号弯，围场领队正在连夜联系你'
      },
      {
        id: 'pro',
        maxMs: 210,
        title: '职业车手级',
        shortTitle: '职业级',
        sub: '弹射起步稳守前排',
        badge: 'PRO DRIVER',
        color: '#00F5A0',
        glow: 'rgba(0, 245, 160, 0.50)',
        quip: '离合释放干脆利落，标准排位赛前排发车反应水准'
      },
      {
        id: 'street',
        maxMs: 260,
        title: '街头飙车高手',
        shortTitle: '高手级',
        sub: '神经反射在线',
        badge: 'STREET RACER',
        color: '#38BDF8',
        glow: 'rgba(56, 189, 248, 0.48)',
        quip: '起步已经甩开一大半对手，再练两把冲进 0.200 秒大关'
      },
      {
        id: 'human',
        maxMs: 320,
        title: '普通人类平均线',
        shortTitle: '稳健级',
        sub: '稳健起步有提速空间',
        badge: 'DAILY DRIVER',
        color: '#FB923C',
        glow: 'rgba(251, 146, 60, 0.46)',
        quip: '标准的日常人类反射速度，后排赛车已从两侧呼啸超车'
      },
      {
        id: 'sloth',
        maxMs: 999999,
        title: '树懒散步级',
        shortTitle: '休闲级',
        sub: '差点在发车格打盹',
        badge: 'CRUISE MODE',
        color: '#FF4D6D',
        glow: 'rgba(255, 77, 109, 0.48)',
        quip: '前车都快跑完第一圈了，你才刚把脚慢慢搭上油门踏板'
      }
    ],

    // 5 连发稳定度评级
    stabilityGrades: [
      { grade: 'S', title: '精密发车机器', color: '#FFD43B', desc: '毫秒级误差控制，天生排位赛大心脏' },
      { grade: 'A', title: '稳定职业车手', color: '#00F5A0', desc: '五连发节奏极稳，极少出现心态波动' },
      { grade: 'B', title: '起伏拉锯车手', color: '#38BDF8', desc: '偶有惊艳发挥，稳住呼吸还能更快' },
      { grade: 'C', title: '心跳加速选手', color: '#FB923C', desc: '五把落差有点大，建议深呼吸再战' }
    ],

    // 笔记文案（严格不含风控词、敏感词与任何表情符号）
    shareTitle: '五盏红灯熄灭瞬间，你能跑进0.2秒吗',
    shareTags: '#小红书小工具 #Alex游戏百宝箱 #F1极速发车反应 #反应速度测试'
  };

  root.F1Config = F1Config;
})(typeof window !== 'undefined' ? window : this);
