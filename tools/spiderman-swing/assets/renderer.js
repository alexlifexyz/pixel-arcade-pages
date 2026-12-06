(function (root) {
  'use strict';

  var App = (root.SpiderSwingApp = root.SpiderSwingApp || {});

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpColor(c1, c2, t) {
    var r = Math.round(lerp(c1[0], c2[0], t));
    var g = Math.round(lerp(c1[1], c2[1], t));
    var b = Math.round(lerp(c1[2], c2[2], t));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  // 6 款战衣皮肤元数据与矢量色板（全数局内成就解锁，无任何敏感词）
  var SUITS = [
    {
      id: 'classic',
      name: '经典蓝红',
      tag: '初始默认',
      unlockDesc: '默认开启',
      head: '#F21D3C',
      chest: '#E61E3C',
      waist: '#1842A8',
      legBack: '#1842A8',
      legFront: '#E61E3C',
      arm: '#E61E3C',
      scarf: '#E61E3C',
      eyeFill: '#FFFFFF',
      eyeStroke: '#141222',
      emblem: '#12121D',
      trailRgb: '235, 32, 62',
      webColor: '#FFFFFF',
      capeStyle: 'scarf',
      eyeStyle: 'classic',
      checkUnlock: function () { return true; },
      progressText: function () { return '已解锁'; }
    },
    {
      id: 'darkknight',
      name: '暗夜黑影',
      tag: '暗黑潜行',
      unlockDesc: '单局达 1500 米或累计游玩 2 局',
      head: '#1E222D',
      chest: '#262B38',
      waist: '#141720',
      legBack: '#12151E',
      legFront: '#282E3D',
      arm: '#262B38',
      scarf: '#151822',
      eyeFill: '#FBBF24',
      eyeStroke: '#090B10',
      emblem: '#F59E0B',
      trailRgb: '148, 163, 184',
      webColor: '#CBD5E1',
      capeStyle: 'bat',
      eyeStyle: 'sharp',
      checkUnlock: function (stats) {
        return (stats.bestMeters || 0) >= 1500 || (stats.gamesPlayed || 0) >= 2;
      },
      progressText: function (stats) {
        return '最佳 ' + Math.min(1500, stats.bestMeters || 0) + '/1500米 · 局数 ' + Math.min(2, stats.gamesPlayed || 0) + '/2';
      }
    },
    {
      id: 'gold',
      name: '黄金战甲',
      tag: '流金机甲',
      unlockDesc: '累计荡丝总里程达 10000 米',
      head: '#F59E0B',
      chest: '#B91C1C',
      waist: '#D97706',
      legBack: '#92400E',
      legFront: '#FBBF24',
      arm: '#FBBF24',
      scarf: '#FDE047',
      eyeFill: '#E0F2FE',
      eyeStroke: '#451A03',
      emblem: '#FEF08A',
      trailRgb: '251, 191, 36',
      webColor: '#FEF08A',
      capeStyle: 'legs',
      eyeStyle: 'tech',
      checkUnlock: function (stats) {
        return (stats.totalMeters || 0) >= 10000;
      },
      progressText: function (stats) {
        return '累计 ' + Math.min(10000, stats.totalMeters || 0) + '/10000米';
      }
    },
    {
      id: 'venom',
      name: '共生体黑潮',
      tag: '暗影异形',
      unlockDesc: '累计裹丝或踩踏 20 个敌人',
      head: '#0B0D14',
      chest: '#11141F',
      waist: '#07090E',
      legBack: '#090B12',
      legFront: '#161B29',
      arm: '#0F131D',
      scarf: '#0B0D14',
      eyeFill: '#FFFFFF',
      eyeStroke: '#334155',
      emblem: '#F8FAFC',
      trailRgb: '51, 65, 85',
      webColor: '#94A3B8',
      capeStyle: 'tendril',
      eyeStyle: 'jagged',
      checkUnlock: function (stats) {
        return (stats.totalEnemies || 0) >= 20;
      },
      progressText: function (stats) {
        return '消灭敌人 ' + Math.min(20, stats.totalEnemies || 0) + '/20';
      }
    },
    {
      id: 'myth',
      name: '神话雷霆',
      tag: '玄金神甲',
      unlockDesc: '累计触发 3 次时空黑洞穿梭',
      head: '#7C2D12',
      chest: '#991B1B',
      waist: '#B45309',
      legBack: '#451A03',
      legFront: '#F59E0B',
      arm: '#D97706',
      scarf: '#F59E0B',
      eyeFill: '#38BDF8',
      eyeStroke: '#451A03',
      emblem: '#FDE047',
      trailRgb: '56, 189, 248',
      webColor: '#FDE047',
      capeStyle: 'ribbon',
      eyeStyle: 'classic',
      checkUnlock: function (stats) {
        return (stats.totalBlackHoles || 0) >= 3;
      },
      progressText: function (stats) {
        return '黑洞穿梭 ' + Math.min(3, stats.totalBlackHoles || 0) + '/3次';
      }
    },
    {
      id: 'cyber',
      name: '赛博幽灵',
      tag: '全息霓虹',
      unlockDesc: '累计达成 30 次完美释放',
      head: '#3B0764',
      chest: '#4C1D95',
      waist: '#1E1B4B',
      legBack: '#1E1B4B',
      legFront: '#06B6D4',
      arm: '#7E22CE',
      scarf: '#00E5FF',
      eyeFill: '#00F0FF',
      eyeStroke: '#090D1F',
      emblem: '#F472B6',
      trailRgb: '0, 229, 255',
      webColor: '#67E8F9',
      capeStyle: 'scarf',
      eyeStyle: 'tech',
      checkUnlock: function (stats) {
        return (stats.totalPerfects || 0) >= 30;
      },
      progressText: function (stats) {
        return '完美释放 ' + Math.min(30, stats.totalPerfects || 0) + '/30次';
      }
    }
  ];

  function getSuitById(id) {
    for (var i = 0; i < SUITS.length; i++) {
      if (SUITS[i].id === id) return SUITS[i];
    }
    return SUITS[0];
  }

  App.Suits = {
    list: SUITS,
    getById: getSuitById
  };

  // 5 大主题生态视觉色板（每 2500 米平滑过渡到下一生态，横屏下可饱览全貌细节）
  var BIOME_THEMES = [
    {
      id: 'city',
      name: '霓虹摩天都市',
      skyTop: [16, 14, 42], skyMid: [96, 28, 72], skyLow: [228, 86, 62], skyBot: [28, 14, 42],
      sunCore: 'rgba(255, 226, 130, 0.88)', sunRing: 'rgba(255, 96, 82, 0.42)',
      farFill: [34, 20, 58], midFill: [20, 16, 40],
      win1: 'rgba(255, 209, 118, 0.56)', win2: 'rgba(0, 229, 255, 0.50)',
      abyssMode: 'traffic'
    },
    {
      id: 'forest',
      name: '迷雾巨木森林',
      skyTop: [8, 32, 34], skyMid: [22, 76, 68], skyLow: [122, 186, 118], skyBot: [10, 34, 28],
      sunCore: 'rgba(220, 252, 231, 0.85)', sunRing: 'rgba(74, 222, 128, 0.35)',
      farFill: [14, 48, 42], midFill: [10, 34, 30],
      win1: 'rgba(134, 239, 172, 0.55)', win2: 'rgba(250, 204, 21, 0.48)',
      abyssMode: 'mist'
    },
    {
      id: 'ruins',
      name: '荒漠无人废墟',
      skyTop: [46, 20, 26], skyMid: [134, 52, 34], skyLow: [232, 134, 62], skyBot: [52, 26, 20],
      sunCore: 'rgba(254, 215, 170, 0.90)', sunRing: 'rgba(234, 88, 12, 0.45)',
      farFill: [68, 32, 28], midFill: [42, 22, 20],
      win1: 'rgba(251, 146, 60, 0.55)', win2: 'rgba(253, 224, 71, 0.42)',
      abyssMode: 'sand'
    },
    {
      id: 'valley',
      name: '幽深奇峰山谷',
      skyTop: [12, 28, 54], skyMid: [30, 74, 118], skyLow: [104, 174, 208], skyBot: [14, 34, 58],
      sunCore: 'rgba(224, 242, 254, 0.86)', sunRing: 'rgba(56, 189, 248, 0.42)',
      farFill: [20, 46, 78], midFill: [14, 30, 54],
      win1: 'rgba(186, 230, 253, 0.58)', win2: 'rgba(110, 231, 183, 0.46)',
      abyssMode: 'cloud'
    },
    {
      id: 'space',
      name: '外星异星轨道',
      skyTop: [5, 8, 24], skyMid: [26, 16, 66], skyLow: [88, 34, 124], skyBot: [8, 10, 32],
      sunCore: 'rgba(196, 181, 253, 0.88)', sunRing: 'rgba(56, 189, 248, 0.45)',
      farFill: [24, 16, 56], midFill: [14, 12, 38],
      win1: 'rgba(56, 189, 248, 0.65)', win2: 'rgba(232, 121, 249, 0.60)',
      abyssMode: 'stars'
    }
  ];

  function getThemeBlend(st) {
    var span = (App.Physics && App.Physics.BIOME_SPAN_METERS) || 2500;
    var meters = Math.max(0, Number(st && st.distanceMeters) || 0);
    var pos = (meters / span) % BIOME_THEMES.length;
    var idxA = Math.floor(pos) % BIOME_THEMES.length;
    var idxB = (idxA + 1) % BIOME_THEMES.length;
    var frac = pos - Math.floor(pos);
    var t = frac > 0.85 ? ((frac - 0.85) / 0.15) : 0;
    return { a: BIOME_THEMES[idxA], b: BIOME_THEMES[idxB], t: t, idx: idxA };
  }

  function drawSky(ctx, w, h, neon, time, themeInfo) {
    var ta = themeInfo.a;
    var tb = themeInfo.b;
    var tt = themeInfo.t;
    var topRgb = [lerp(ta.skyTop[0], tb.skyTop[0], tt), lerp(ta.skyTop[1], tb.skyTop[1], tt), lerp(ta.skyTop[2], tb.skyTop[2], tt)];
    var midRgb = [lerp(ta.skyMid[0], tb.skyMid[0], tt), lerp(ta.skyMid[1], tb.skyMid[1], tt), lerp(ta.skyMid[2], tb.skyMid[2], tt)];
    var lowRgb = [lerp(ta.skyLow[0], tb.skyLow[0], tt), lerp(ta.skyLow[1], tb.skyLow[1], tt), lerp(ta.skyLow[2], tb.skyLow[2], tt)];
    var botRgb = [lerp(ta.skyBot[0], tb.skyBot[0], tt), lerp(ta.skyBot[1], tb.skyBot[1], tt), lerp(ta.skyBot[2], tb.skyBot[2], tt)];

    var topCol = lerpColor(topRgb, [6, 8, 28], neon * 0.55);
    var midCol = lerpColor(midRgb, [28, 12, 68], neon * 0.55);
    var lowCol = lerpColor(lowRgb, [198, 22, 74], neon * 0.55);
    var botCol = lerpColor(botRgb, [10, 20, 52], neon * 0.55);

    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, topCol);
    grad.addColorStop(0.38, midCol);
    grad.addColorStop(0.74, lowCol);
    grad.addColorStop(1, botCol);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 外星轨道双星星环 / 森林光柱 / 异星流星
    if (ta.id === 'space' || tb.id === 'space') {
      var spA = (ta.id === 'space' ? 1 - tt : 0) + (tb.id === 'space' ? tt : 0);
      ctx.save();
      ctx.globalAlpha = spA * 0.85;
      // 闪烁星辰
      for (var stI = 0; stI < 34; stI++) {
        var sx = ((stI * 137) % Math.max(400, Math.floor(w))) + Math.sin(time + stI) * 2;
        var sy = ((stI * 73) % Math.floor(h * 0.68));
        var sr = (stI % 3 === 0) ? 2.1 : 1.2;
        ctx.fillStyle = stI % 4 === 0 ? '#67E8F9' : '#FFFFFF';
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
      // 带光环巨行星
      var px = w * 0.74;
      var py = h * 0.25;
      var pGrad = ctx.createRadialGradient(px - 10, py - 10, 6, px, py, 44);
      pGrad.addColorStop(0, '#E879F9');
      pGrad.addColorStop(0.7, '#4C1D95');
      pGrad.addColorStop(1, '#1E1B4B');
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.arc(px, py, 40, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.75)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(px, py, 74, 16, -0.26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (ta.id === 'forest' || tb.id === 'forest') {
      var foA = (ta.id === 'forest' ? 1 - tt : 0) + (tb.id === 'forest' ? tt : 0);
      ctx.save();
      ctx.globalAlpha = foA * 0.25;
      for (var ray = 0; ray < 4; ray++) {
        var rx0 = w * (0.15 + ray * 0.24);
        var rayGrad = ctx.createLinearGradient(rx0, 0, rx0 - 60, h * 0.8);
        rayGrad.addColorStop(0, 'rgba(187, 247, 208, 0.65)');
        rayGrad.addColorStop(1, 'rgba(187, 247, 208, 0)');
        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(rx0, 0);
        ctx.lineTo(rx0 + 46, 0);
        ctx.lineTo(rx0 - 30, h * 0.85);
        ctx.lineTo(rx0 - 95, h * 0.85);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    // 天际主光轮
    var sunX = w * 0.68;
    var sunY = h * 0.34;
    var sunR = Math.min(w, h) * 0.24;
    var sunGlow = ctx.createRadialGradient(sunX, sunY, sunR * 0.15, sunX, sunY, sunR * 1.9);
    if (neon < 0.5) {
      sunGlow.addColorStop(0, ta.sunCore);
      sunGlow.addColorStop(0.45, ta.sunRing);
      sunGlow.addColorStop(1, 'rgba(255, 60, 90, 0)');
    } else {
      sunGlow.addColorStop(0, 'rgba(0, 232, 255, 0.65)');
      sunGlow.addColorStop(0.48, 'rgba(255, 32, 96, 0.38)');
      sunGlow.addColorStop(1, 'rgba(20, 12, 60, 0)');
    }
    ctx.fillStyle = sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR * 1.9, 0, Math.PI * 2);
    ctx.fill();

    if (neon > 0.08) {
      ctx.save();
      ctx.globalAlpha = neon * 0.22;
      for (var i = 0; i < 4; i++) {
        var bx = ((i * 180 - time * 24) % (w + 160) + (w + 160)) % (w + 160) - 80;
        var bGrad = ctx.createLinearGradient(bx, 0, bx, h * 0.85);
        bGrad.addColorStop(0, i % 2 === 0 ? '#00E5FF' : '#FF2458');
        bGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = bGrad;
        ctx.fillRect(bx, 0, 22, h * 0.85);
      }
      ctx.restore();
    }
  }

  function drawParallaxBackdrop(ctx, w, h, camX, neon, themeInfo, time) {
    var ta = themeInfo.a;
    var tb = themeInfo.b;
    var tt = themeInfo.t;
    var farBase = [lerp(ta.farFill[0], tb.farFill[0], tt), lerp(ta.farFill[1], tb.farFill[1], tt), lerp(ta.farFill[2], tb.farFill[2], tt)];
    var midBase = [lerp(ta.midFill[0], tb.midFill[0], tt), lerp(ta.midFill[1], tb.midFill[1], tt), lerp(ta.midFill[2], tb.midFill[2], tt)];
    var biomeId = ta.id;

    // 1. 远景剪影（随 5 大生态完全改换轮廓，横屏视野下极为细腻）
    var farOffset = -((camX * 0.12) % 420);
    ctx.fillStyle = lerpColor(farBase, [14, 18, 52], neon * 0.45);
    for (var rx = farOffset - 420; rx < w + 420; rx += 420) {
      if (biomeId === 'forest') {
        // 层峦松林尖峰剪影
        for (var ft = 0; ft < 5; ft++) {
          var fx = rx + ft * 84;
          var topY = h * (0.30 + (ft % 3) * 0.06);
          ctx.beginPath();
          ctx.moveTo(fx, h);
          ctx.lineTo(fx + 42, topY);
          ctx.lineTo(fx + 88, h);
          ctx.closePath();
          ctx.fill();
        }
      } else if (biomeId === 'ruins') {
        // 风蚀石柱与废厂烟囱剪影
        ctx.fillRect(rx + 28, h * 0.36, 48, h * 0.64);
        ctx.fillRect(rx + 96, h * 0.28, 20, h * 0.72);
        ctx.fillRect(rx + 124, h * 0.31, 18, h * 0.69);
        ctx.beginPath();
        ctx.moveTo(rx + 185, h);
        ctx.lineTo(rx + 205, h * 0.42);
        ctx.lineTo(rx + 265, h * 0.44);
        ctx.lineTo(rx + 285, h);
        ctx.closePath();
        ctx.fill();
        ctx.fillRect(rx + 320, h * 0.34, 64, h * 0.66);
      } else if (biomeId === 'valley') {
        // 陡峭险峰与远景悬瀑
        ctx.beginPath();
        ctx.moveTo(rx, h);
        ctx.lineTo(rx + 75, h * 0.24);
        ctx.lineTo(rx + 150, h * 0.46);
        ctx.lineTo(rx + 240, h * 0.20);
        ctx.lineTo(rx + 330, h * 0.44);
        ctx.lineTo(rx + 420, h * 0.28);
        ctx.lineTo(rx + 420, h);
        ctx.closePath();
        ctx.fill();
        // 银白飞瀑
        ctx.fillStyle = 'rgba(186, 230, 253, 0.32)';
        ctx.fillRect(rx + 234, h * 0.26, 12, h * 0.65);
        ctx.fillStyle = lerpColor(farBase, [14, 18, 52], neon * 0.45);
      } else if (biomeId === 'space') {
        // 悬浮陨石山与外星尖塔轮廓
        ctx.beginPath();
        ctx.moveTo(rx + 35, h * 0.46);
        ctx.lineTo(rx + 75, h * 0.18);
        ctx.lineTo(rx + 115, h * 0.46);
        ctx.lineTo(rx + 85, h * 0.56);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(rx + 270, h * 0.38, 66, 24, -0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(rx + 260, h * 0.16, 14, h * 0.24);
      } else {
        // 纽约都市帝国大厦天际线
        ctx.fillRect(rx + 42, h * 0.33, 52, h * 0.7);
        ctx.fillRect(rx + 52, h * 0.26, 32, h * 0.1);
        ctx.fillRect(rx + 62, h * 0.21, 12, h * 0.06);
        ctx.fillRect(rx + 67, h * 0.15, 3, h * 0.07);
        ctx.fillRect(rx + 106, h * 0.42, 62, h * 0.6);
        ctx.fillRect(rx + 178, h * 0.36, 48, h * 0.66);
        ctx.fillRect(rx + 236, h * 0.46, 74, h * 0.56);
        ctx.fillRect(rx + 320, h * 0.31, 56, h * 0.72);
        ctx.fillRect(rx + 382, h * 0.44, 34, h * 0.58);
      }
    }

    // 2. 中景建筑/树木/岩壁细节
    var midOffset = -((camX * 0.34) % 320);
    var midFill = lerpColor(midBase, [10, 14, 36], neon * 0.45);
    var winCol = neon > 0.45 ? 'rgba(0, 229, 255, 0.58)' : ta.win1;
    var altWinCol = neon > 0.45 ? 'rgba(255, 42, 95, 0.62)' : ta.win2;

    for (var mx = midOffset - 320; mx < w + 320; mx += 320) {
      if (biomeId === 'forest') {
        for (var t = 0; t < 4; t++) {
          var tx = mx + t * 80;
          var ty = h * (0.46 + (t % 2) * 0.08);
          ctx.fillStyle = midFill;
          ctx.fillRect(tx + 22, ty, 16, h - ty);
          ctx.beginPath();
          ctx.arc(tx + 30, ty, 38, 0, Math.PI * 2);
          ctx.fill();
        }
        // 萤火虫微光
        ctx.fillStyle = winCol;
        for (var ff = 0; ff < 4; ff++) {
          var ffx = mx + 35 + ff * 76 + Math.sin(time * 2 + ff) * 8;
          var ffy = h * 0.55 + Math.cos(time * 2.4 + ff * 2) * 28;
          ctx.beginPath();
          ctx.arc(ffx, ffy, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (biomeId === 'ruins') {
        var rSpecs = [[8, h * 0.52, 68], [94, h * 0.45, 74], [186, h * 0.54, 64], [264, h * 0.48, 52]];
        for (var rs = 0; rs < rSpecs.length; rs++) {
          var rx0 = mx + rSpecs[rs][0];
          var ry0 = rSpecs[rs][1];
          var rw0 = rSpecs[rs][2];
          ctx.fillStyle = midFill;
          ctx.beginPath();
          ctx.moveTo(rx0, h);
          ctx.lineTo(rx0, ry0 + 16);
          ctx.lineTo(rx0 + rw0 * 0.45, ry0);
          ctx.lineTo(rx0 + rw0, ry0 + 22);
          ctx.lineTo(rx0 + rw0, h);
          ctx.closePath();
          ctx.fill();
        }
      } else if (biomeId === 'valley') {
        ctx.fillStyle = midFill;
        for (var v = 0; v < 3; v++) {
          var vx = mx + v * 108;
          var vy = h * (0.46 + (v % 2) * 0.09);
          ctx.beginPath();
          ctx.moveTo(vx, h);
          ctx.lineTo(vx + 22, vy);
          ctx.lineTo(vx + 72, vy + 12);
          ctx.lineTo(vx + 96, h);
          ctx.closePath();
          ctx.fill();
        }
      } else if (biomeId === 'space') {
        ctx.fillStyle = midFill;
        for (var sp = 0; sp < 3; sp++) {
          var spx = mx + 46 + sp * 104;
          var spy = h * (0.44 + (sp % 2) * 0.11);
          ctx.beginPath();
          ctx.moveTo(spx, spy - 28);
          ctx.lineTo(spx + 26, spy + 12);
          ctx.lineTo(spx, spy + 56);
          ctx.lineTo(spx - 26, spy + 12);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = sp % 2 === 0 ? winCol : altWinCol;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      } else {
        var specs = [[0, h * 0.48, 72], [84, h * 0.41, 66], [162, h * 0.52, 78], [250, h * 0.44, 62]];
        for (var s = 0; s < specs.length; s++) {
          var sx = mx + specs[s][0];
          var sy = specs[s][1];
          var sw = specs[s][2];
          ctx.fillStyle = midFill;
          ctx.fillRect(sx, sy, sw, h - sy);
          if (neon > 0.15) {
            ctx.strokeStyle = s % 2 === 0 ? 'rgba(0,229,255,' + (neon * 0.45) + ')' : 'rgba(255,42,95,' + (neon * 0.45) + ')';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, h - sy);
          }
          for (var wy = sy + 14; wy < h - 85; wy += 18) {
            for (var wx = sx + 9; wx < sx + sw - 12; wx += 14) {
              if (((Math.floor(wx) + Math.floor(wy) + s * 7) % 5) === 0) continue;
              ctx.fillStyle = ((Math.floor(wx + wy) % 7) === 0) ? altWinCol : winCol;
              ctx.fillRect(wx, wy, 7, 9);
            }
          }
        }
      }
    }
  }

  function drawAbyssFloor(ctx, w, h, camX, time, neon, themeInfo) {
    var mode = themeInfo.a.abyssMode || 'traffic';
    var abyssTop = h - 105;
    var abyssGrad = ctx.createLinearGradient(0, abyssTop, 0, h);
    abyssGrad.addColorStop(0, 'rgba(12, 8, 26, 0)');
    abyssGrad.addColorStop(0.55, 'rgba(10, 12, 24, 0.72)');
    abyssGrad.addColorStop(1, 'rgba(6, 7, 16, 0.96)');
    ctx.fillStyle = abyssGrad;
    ctx.fillRect(0, abyssTop, w, 105);

    if (mode === 'traffic') {
      var streakStretch = 1 + neon * 1.4;
      for (var i = 0; i < 16; i++) {
        var laneY = h - 14 - (i % 5) * 14;
        var dir = i % 2 === 0 ? 1 : -1;
        var spd = (150 + (i % 4) * 65) * (1 + neon * 0.8);
        var rawX = (i * 97 - camX * 0.8 + dir * time * spd);
        var sx = ((rawX % (w + 180)) + (w + 180)) % (w + 180) - 90;
        var len = (24 + (i % 3) * 18) * streakStretch;
        ctx.fillStyle = dir > 0
          ? (neon > 0.5 ? 'rgba(0, 232, 255, 0.85)' : 'rgba(255, 245, 210, 0.78)')
          : 'rgba(255, 42, 82, 0.88)';
        ctx.fillRect(sx, laneY, len, 3);
      }
    } else if (mode === 'mist' || mode === 'cloud') {
      var mistCol = mode === 'mist' ? 'rgba(134, 239, 172, 0.22)' : 'rgba(186, 230, 253, 0.26)';
      ctx.fillStyle = mistCol;
      for (var m = 0; m < 10; m++) {
        var mx = (((m * 140 - camX * 0.45 - time * 35) % (w + 200)) + (w + 200)) % (w + 200) - 100;
        var my = h - 30 - (m % 3) * 18;
        ctx.beginPath();
        ctx.ellipse(mx, my, 88, 22, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (mode === 'sand') {
      for (var sd = 0; sd < 18; sd++) {
        var sdx = (((sd * 110 - camX * 0.75 - time * 180) % (w + 140)) + (w + 140)) % (w + 140) - 70;
        var sdy = h - 18 - (sd % 5) * 13;
        ctx.fillStyle = 'rgba(251, 146, 60, 0.45)';
        ctx.fillRect(sdx, sdy, 36, 2.5);
      }
    } else {
      for (var stI = 0; stI < 18; stI++) {
        var stx = (((stI * 120 - camX * 0.7 - time * 210) % (w + 160)) + (w + 160)) % (w + 160) - 80;
        var sty = h - 18 - (stI % 4) * 15;
        ctx.fillStyle = stI % 2 === 0 ? 'rgba(56, 189, 248, 0.72)' : 'rgba(232, 121, 249, 0.68)';
        ctx.fillRect(stx, sty, 28, 2.5);
      }
    }
  }

  function drawBuildingsAndAnchors(ctx, st, scale, offsetX, offsetY) {
    var camX = st.camX;
    var camY = st.camY;
    var neon = st.neonBlend;
    var maxScreenX = st.viewW * scale + 240;

    for (var i = 0; i < st.buildings.length; i++) {
      var b = st.buildings[i];
      var bx = (b.x - camX) * scale + offsetX;
      var by = (b.y - camY) * scale + offsetY;
      var bw = b.w * scale;
      if (bx + bw < -180 || bx > maxScreenX) continue;

      var biome = b.biome || 0;
      if (biome === 1) {
        // 迷雾巨木森林：粗壮树干 + 多层绿荫华盖 + 悬挂枝条锚点
        ctx.fillStyle = '#3B2314';
        ctx.fillRect(bx + bw * 0.36, by + 18 * scale, bw * 0.28, 490 * scale);
        ctx.fillStyle = '#29170D';
        ctx.fillRect(bx + bw * 0.48, by + 18 * scale, bw * 0.16, 490 * scale);
        // 树冠分层叶片
        ctx.fillStyle = '#14532D';
        ctx.beginPath();
        ctx.ellipse(bx + bw * 0.5, by + 12 * scale, bw * 0.62, 34 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#166534';
        ctx.beginPath();
        ctx.ellipse(bx + bw * 0.35, by - 4 * scale, bw * 0.44, 24 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#22C55E';
        ctx.fillRect(bx + bw * 0.12, by + 4 * scale, bw * 0.76, 3 * scale);
        if (b.hasCrane) {
          var branchEndX = (b.x + b.w + 56 - camX) * scale + offsetX;
          var branchY = (Math.max(92, b.y - 42) - camY) * scale + offsetY;
          ctx.strokeStyle = '#65A30D';
          ctx.lineWidth = 4.5 * scale;
          ctx.beginPath();
          ctx.moveTo(bx + bw * 0.6, by + 8 * scale);
          ctx.quadraticCurveTo(bx + bw * 0.9, branchY - 8 * scale, branchEndX, branchY);
          ctx.stroke();
        }
      } else if (biome === 2) {
        // 荒漠无人废墟：风化残墙 + 裸露钢筋 + 锈蚀风力塔
        var rGrad = ctx.createLinearGradient(0, by, 0, by + 480 * scale);
        rGrad.addColorStop(0, 'rgba(78, 42, 32, 0.95)');
        rGrad.addColorStop(0.4, 'rgba(54, 28, 22, 0.62)');
        rGrad.addColorStop(1, 'rgba(30, 16, 12, 0.10)');
        ctx.fillStyle = rGrad;
        ctx.beginPath();
        ctx.moveTo(bx, by + 480 * scale);
        ctx.lineTo(bx, by + 14 * scale);
        ctx.lineTo(bx + bw * 0.25, by);
        ctx.lineTo(bx + bw * 0.58, by + 16 * scale);
        ctx.lineTo(bx + bw * 0.82, by + 4 * scale);
        ctx.lineTo(bx + bw, by + 20 * scale);
        ctx.lineTo(bx + bw, by + 480 * scale);
        ctx.closePath();
        ctx.fill();
        // 废弃楼体窗口孔洞
        ctx.fillStyle = 'rgba(251, 146, 60, 0.35)';
        var rCols = Math.max(2, Math.floor((bw - 18 * scale) / (22 * scale)));
        for (var rr = 0; rr < 2; rr++) {
          for (var rc = 0; rc < rCols; rc++) {
            if (((b.winSeed + rr + rc) % 3) === 0) continue;
            ctx.fillRect(bx + 12 * scale + rc * 22 * scale, by + (24 + rr * 22) * scale, 11 * scale, 12 * scale);
          }
        }
        // 屋顶裸露钢筋
        ctx.strokeStyle = '#9A3412';
        ctx.lineWidth = 2 * scale;
        ctx.beginPath();
        ctx.moveTo(bx + bw * 0.28, by);
        ctx.lineTo(bx + bw * 0.26, by - 18 * scale);
        ctx.moveTo(bx + bw * 0.82, by + 4 * scale);
        ctx.lineTo(bx + bw * 0.86, by - 14 * scale);
        ctx.stroke();
        if (b.hasCrane) {
          var wtX2 = bx + bw * 0.72;
          var wty = (Math.max(92, b.y - 42) - camY) * scale + offsetY;
          var wtipX = (b.x + b.w + 56 - camX) * scale + offsetX;
          ctx.strokeStyle = '#FB923C';
          ctx.lineWidth = 2.6 * scale;
          ctx.beginPath();
          ctx.moveTo(wtX2, by + 10 * scale);
          ctx.lineTo(wtX2, wty);
          ctx.lineTo(wtipX, wty);
          ctx.stroke();
        }
      } else if (biome === 3) {
        // 幽深奇峰山谷：峭壁石柱 + 松枝 + 山间缆车索道锚杆
        var vGrad = ctx.createLinearGradient(0, by, 0, by + 480 * scale);
        vGrad.addColorStop(0, 'rgba(30, 58, 92, 0.96)');
        vGrad.addColorStop(0.45, 'rgba(20, 40, 68, 0.62)');
        vGrad.addColorStop(1, 'rgba(10, 22, 42, 0.12)');
        ctx.fillStyle = vGrad;
        ctx.beginPath();
        ctx.moveTo(bx + 12 * scale, by + 480 * scale);
        ctx.lineTo(bx, by + 26 * scale);
        ctx.lineTo(bx + bw * 0.45, by);
        ctx.lineTo(bx + bw, by + 22 * scale);
        ctx.lineTo(bx + bw - 10 * scale, by + 480 * scale);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
        ctx.lineWidth = 2.2 * scale;
        ctx.beginPath();
        ctx.moveTo(bx, by + 26 * scale);
        ctx.lineTo(bx + bw * 0.45, by);
        ctx.lineTo(bx + bw, by + 22 * scale);
        ctx.stroke();
        if (b.hasCrane) {
          var pylX = bx + bw * 0.72;
          var pylY = (Math.max(92, b.y - 42) - camY) * scale + offsetY;
          var pylTip = (b.x + b.w + 56 - camX) * scale + offsetX;
          ctx.strokeStyle = '#7DD3FC';
          ctx.lineWidth = 2.4 * scale;
          ctx.beginPath();
          ctx.moveTo(pylX, by + 12 * scale);
          ctx.lineTo(pylX, pylY);
          ctx.lineTo(pylTip, pylY);
          ctx.stroke();
        }
      } else if (biome === 4) {
        // 外星异星轨道：悬浮水晶陨石块 + 能量光柱
        ctx.fillStyle = 'rgba(49, 26, 94, 0.94)';
        ctx.beginPath();
        ctx.moveTo(bx, by + 24 * scale);
        ctx.lineTo(bx + bw * 0.35, by);
        ctx.lineTo(bx + bw, by + 18 * scale);
        ctx.lineTo(bx + bw * 0.75, by + 115 * scale);
        ctx.lineTo(bx + bw * 0.25, by + 125 * scale);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#E879F9';
        ctx.lineWidth = 2.4 * scale;
        ctx.stroke();
        // 水晶尖刺
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.moveTo(bx + bw * 0.42, by);
        ctx.lineTo(bx + bw * 0.52, by - 36 * scale);
        ctx.lineTo(bx + bw * 0.62, by);
        ctx.closePath();
        ctx.fill();
        if (b.hasCrane) {
          var orbX = (b.x + b.w + 56 - camX) * scale + offsetX;
          var orbY = (Math.max(92, b.y - 42) - camY) * scale + offsetY;
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
          ctx.lineWidth = 2 * scale;
          ctx.beginPath();
          ctx.moveTo(bx + bw * 0.65, by + 8 * scale);
          ctx.lineTo(orbX, orbY);
          ctx.stroke();
        }
      } else {
        // 经典摩天都市：精致窗灯、天台细节、霓虹招牌与塔吊
        var bGrad = ctx.createLinearGradient(0, by, 0, by + 480 * scale);
        if (neon > 0.45) {
          bGrad.addColorStop(0, 'rgba(18, 20, 48, 0.94)');
          bGrad.addColorStop(0.26, 'rgba(12, 14, 34, 0.58)');
          bGrad.addColorStop(1, 'rgba(8, 10, 26, 0.12)');
        } else {
          bGrad.addColorStop(0, 'rgba(24, 18, 42, 0.94)');
          bGrad.addColorStop(0.28, 'rgba(20, 14, 36, 0.56)');
          bGrad.addColorStop(1, 'rgba(16, 12, 30, 0.10)');
        }
        ctx.fillStyle = bGrad;
        ctx.fillRect(bx, by, bw, 480 * scale);

        // 建筑立柱暗纹与顶栏霓虹边条
        ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.fillRect(bx + bw * 0.12, by + 8 * scale, 4 * scale, 220 * scale);
        ctx.fillRect(bx + bw * 0.84, by + 8 * scale, 4 * scale, 220 * scale);
        ctx.fillStyle = neon > 0.4 ? b.neonColor : '#FF6B5A';
        ctx.fillRect(bx, by, bw, 4 * scale);

        // 精细窗灯矩阵（3 排）
        ctx.fillStyle = neon > 0.45 ? 'rgba(0, 232, 255, 0.62)' : 'rgba(255, 224, 130, 0.64)';
        var cols = Math.max(2, Math.floor((bw - 18 * scale) / (18 * scale)));
        for (var r = 0; r < 4; r++) {
          for (var c = 0; c < cols; c++) {
            if (((b.winSeed + r * 5 + c * 3) % 4) === 0) continue;
            ctx.fillRect(bx + 10 * scale + c * 18 * scale, by + (14 + r * 19) * scale, 9 * scale, 11 * scale);
          }
        }

        if (b.hasWaterTower) {
          var wtX = bx + bw * 0.22;
          ctx.fillStyle = '#18142E';
          ctx.fillRect(wtX, by - 26 * scale, 22 * scale, 18 * scale);
          ctx.beginPath();
          ctx.moveTo(wtX - 3 * scale, by - 26 * scale);
          ctx.lineTo(wtX + 11 * scale, by - 36 * scale);
          ctx.lineTo(wtX + 25 * scale, by - 26 * scale);
          ctx.closePath();
          ctx.fill();
          ctx.fillRect(wtX + 3 * scale, by - 8 * scale, 3 * scale, 8 * scale);
          ctx.fillRect(wtX + 16 * scale, by - 8 * scale, 3 * scale, 8 * scale);
        } else if (b.hasSpire) {
          var spX = bx + bw * 0.5;
          ctx.fillStyle = '#201A3B';
          ctx.fillRect(spX - 10 * scale, by - 22 * scale, 20 * scale, 22 * scale);
          ctx.fillRect(spX - 2 * scale, by - 64 * scale, 4 * scale, 42 * scale);
          ctx.fillStyle = '#FF2A55';
          ctx.beginPath();
          ctx.arc(spX, by - 66 * scale, 3.5 * scale, 0, Math.PI * 2);
          ctx.fill();
        }

        if (b.hasCrane) {
          var towerX = bx + bw * 0.72;
          var topY = Math.max(92, b.y - 42);
          var ty = (topY - camY) * scale + offsetY;
          var tipX = (b.x + b.w + 56 - camX) * scale + offsetX;
          ctx.strokeStyle = neon > 0.4 ? '#00E5FF' : '#FFB84D';
          ctx.lineWidth = 2.6 * scale;
          ctx.beginPath();
          ctx.moveTo(towerX, by);
          ctx.lineTo(towerX, ty);
          ctx.lineTo(tipX, ty);
          ctx.moveTo(towerX, ty - 14 * scale);
          ctx.lineTo(tipX, ty);
          ctx.moveTo(towerX, ty - 14 * scale);
          ctx.lineTo(towerX - 24 * scale, ty);
          ctx.stroke();
        }
      }
    }

    // 可挂蛛丝锚点标记
    for (var j = 0; j < st.anchors.length; j++) {
      var a = st.anchors[j];
      var ax = (a.x - camX) * scale + offsetX;
      var ay = (a.y - camY) * scale + offsetY;
      if (ax < -40 || ax > maxScreenX) continue;

      var isActive = st.web.active && st.web.anchorId === a.id;
      var isAhead = a.x > st.hero.x + 20 && a.x < st.hero.x + 380;
      var pulse = 0.5 + 0.5 * Math.sin(a.pulse);

      if (isActive) {
        var activeCol = st.web.inPerfectWindow ? '#FFD84D' : '#00E5FF';
        ctx.strokeStyle = activeCol;
        ctx.lineWidth = (st.web.inPerfectWindow ? 3.5 : 2.5) * scale;
        ctx.beginPath();
        ctx.arc(ax, ay, (11 + pulse * 6) * scale, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ax, ay, 5.5 * scale, 0, Math.PI * 2);
        ctx.fill();
      } else if (isAhead) {
        ctx.strokeStyle = a.type === 'crane' ? 'rgba(255, 216, 77, 0.85)' : 'rgba(255, 255, 255, 0.65)';
        ctx.lineWidth = 2 * scale;
        ctx.beginPath();
        ctx.arc(ax, ay, (7.5 + pulse * 4) * scale, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = a.type === 'crane' ? '#FFD84D' : '#FF4769';
        ctx.beginPath();
        ctx.arc(ax, ay, 3.6 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawEntities(ctx, st, scale, offsetX, offsetY) {
    var camX = st.camX;
    var camY = st.camY;
    var neon = st.neonBlend;
    var maxScreenX = st.viewW * scale + 180;

    // 1. 高架桥洞 / 生态通道
    for (var i = 0; i < st.bridges.length; i++) {
      var br = st.bridges[i];
      var bx = (br.x - camX) * scale + offsetX;
      var bw = br.w * scale;
      var topY = (br.topBottomY - camY) * scale + offsetY;
      var botY = (br.bottomTopY - camY) * scale + offsetY;
      if (bx + bw < -80 || bx > maxScreenX) continue;

      var brBody = br.biome === 1 ? '#29170D' : (br.biome === 2 ? '#422014' : '#1C1B33');
      var brAccent = br.biome === 1 ? '#4ADE80' : (br.biome === 2 ? '#FB923C' : (neon > 0.4 ? '#00E5FF' : '#FF3B5C'));
      ctx.fillStyle = brBody;
      ctx.fillRect(bx, topY - 46 * scale, bw, 46 * scale);
      ctx.fillStyle = brAccent;
      ctx.fillRect(bx, topY - 5 * scale, bw, 5 * scale);

      ctx.fillStyle = brBody;
      ctx.fillRect(bx, botY, bw, 36 * scale);
      ctx.fillRect(bx + 10 * scale, botY + 36 * scale, 14 * scale, 360 * scale);
      ctx.fillRect(bx + bw - 24 * scale, botY + 36 * scale, 14 * scale, 360 * scale);
      ctx.fillStyle = '#70F8BA';
      ctx.fillRect(bx, botY, bw, 4 * scale);

      ctx.strokeStyle = 'rgba(112, 248, 186, 0.55)';
      ctx.lineWidth = 2.5 * scale;
      var cy = (topY + botY) * 0.5;
      var cx = bx + bw * 0.5;
      ctx.beginPath();
      ctx.moveTo(cx - 14 * scale, cy - 10 * scale);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx - 14 * scale, cy + 10 * scale);
      ctx.moveTo(cx + 2 * scale, cy - 10 * scale);
      ctx.lineTo(cx + 16 * scale, cy);
      ctx.lineTo(cx + 2 * scale, cy + 10 * scale);
      ctx.stroke();
    }

    // 2. 空中黄金蛛网环
    for (var r = 0; r < st.rings.length; r++) {
      var ring = st.rings[r];
      if (ring.collected) continue;
      var rx = (ring.x - camX) * scale + offsetX;
      var ry = (ring.y - camY) * scale + offsetY;
      var rr = ring.r * scale;
      if (rx + rr < -40 || rx - rr > maxScreenX) continue;

      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(ring.rot);
      ctx.strokeStyle = 'rgba(255, 216, 77, 0.35)';
      ctx.lineWidth = 9 * scale;
      ctx.beginPath();
      ctx.arc(0, 0, rr, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#FFD84D';
      ctx.lineWidth = 3.2 * scale;
      ctx.beginPath();
      ctx.arc(0, 0, rr, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 244, 184, 0.72)';
      ctx.lineWidth = 1.2 * scale;
      for (var k = 0; k < 8; k++) {
        var ang = (k * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, rr * 0.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. 惩罚性红紫斥力漩涡门（分等级显示 -300 / -500 / -1000 / -2000）
    if (st.hazards) {
      for (var hi = 0; hi < st.hazards.length; hi++) {
        var hz = st.hazards[hi];
        var hzx = (hz.x - camX) * scale + offsetX;
        var hzy = (hz.y - camY) * scale + offsetY;
        var hzr = hz.r * scale;
        if (hzx + hzr < -40 || hzx - hzr > maxScreenX) continue;

        var isHeavy = (hz.tierLoss || 60) >= 220;
        ctx.save();
        ctx.translate(hzx, hzy);
        if (hz.cooldown > 0) ctx.globalAlpha = 0.35;

        // 红紫危险光晕
        var hGrad = ctx.createRadialGradient(0, 0, hzr * 0.15, 0, 0, hzr * (isHeavy ? 1.65 : 1.45));
        hGrad.addColorStop(0, isHeavy ? 'rgba(127, 29, 29, 0.95)' : 'rgba(136, 19, 55, 0.9)');
        hGrad.addColorStop(0.55, isHeavy ? 'rgba(225, 29, 72, 0.6)' : 'rgba(225, 29, 72, 0.45)');
        hGrad.addColorStop(1, 'rgba(192, 132, 252, 0)');
        ctx.fillStyle = hGrad;
        ctx.beginPath();
        ctx.arc(0, 0, hzr * (isHeavy ? 1.65 : 1.45), 0, Math.PI * 2);
        ctx.fill();

        // 逆转尖刺锯齿环
        ctx.save();
        ctx.rotate(hz.rot);
        ctx.strokeStyle = isHeavy ? '#FDA4AF' : '#FB7185';
        ctx.lineWidth = (isHeavy ? 3.2 : 2.6) * scale;
        ctx.beginPath();
        for (var spk = 0; spk < 12; spk++) {
          var a1 = (spk / 12) * Math.PI * 2;
          var a2 = ((spk + 0.5) / 12) * Math.PI * 2;
          var rOut = hzr * 1.14;
          var rIn = hzr * 0.84;
          if (spk === 0) ctx.moveTo(Math.cos(a1) * rOut, Math.sin(a1) * rOut);
          else ctx.lineTo(Math.cos(a1) * rOut, Math.sin(a1) * rOut);
          ctx.lineTo(Math.cos(a2) * rIn, Math.sin(a2) * rIn);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();

        // 中心向后倒退双箭头 + 扣减档位标记
        ctx.strokeStyle = '#FECDD3';
        ctx.lineWidth = 2.4 * scale;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(2 * scale, -10 * scale);
        ctx.lineTo(-6 * scale, -4 * scale);
        ctx.lineTo(2 * scale, 2 * scale);
        ctx.moveTo(9 * scale, -10 * scale);
        ctx.lineTo(1 * scale, -4 * scale);
        ctx.lineTo(9 * scale, 2 * scale);
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 ' + Math.max(10, Math.round(11 * scale)) + 'px -apple-system, sans-serif';
        ctx.fillText('-' + (hz.tierLoss || 60), 0, 14 * scale);

        ctx.restore();
      }
    }

    // 4. 时空黑洞传送门（+5000米时空穿梭）
    if (st.blackHoles) {
      for (var bi = 0; bi < st.blackHoles.length; bi++) {
        var bh = st.blackHoles[bi];
        if (bh.collected) continue;
        var bhx = (bh.x - camX) * scale + offsetX;
        var bhy = (bh.y - camY) * scale + offsetY;
        var bhr = bh.r * scale;
        if (bhx + bhr * 2 < -40 || bhx - bhr * 2 > maxScreenX) continue;

        ctx.save();
        ctx.translate(bhx, bhy);
        var bg = ctx.createRadialGradient(0, 0, bhr * 0.2, 0, 0, bhr * 1.75);
        bg.addColorStop(0, 'rgba(15, 23, 42, 0.98)');
        bg.addColorStop(0.45, 'rgba(168, 85, 247, 0.72)');
        bg.addColorStop(0.75, 'rgba(56, 189, 248, 0.38)');
        bg.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(0, 0, bhr * 1.75, 0, Math.PI * 2);
        ctx.fill();

        // 吸积盘螺旋臂
        ctx.save();
        ctx.rotate(bh.rot);
        for (var arm = 0; arm < 3; arm++) {
          ctx.rotate((Math.PI * 2) / 3);
          ctx.strokeStyle = arm % 2 === 0 ? '#E879F9' : '#38BDF8';
          ctx.lineWidth = 3 * scale;
          ctx.beginPath();
          ctx.arc(bhr * 0.32, 0, bhr * 0.78, 0.1, Math.PI * 1.1);
          ctx.stroke();
        }
        ctx.restore();

        // 漆黑事件视界内核 + 亮白边缘
        ctx.fillStyle = '#030712';
        ctx.strokeStyle = '#F0ABFC';
        ctx.lineWidth = 2.6 * scale;
        ctx.beginPath();
        ctx.arc(0, 0, bhr * 0.46, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5. 反派巡逻无人机（含普通、高危炸弹、炮击攻击型与被蜘蛛大网捕获坠落态）
    var lockTarget = null;
    var bestLockDist = 1e9;
    for (var ld = 0; ld < st.drones.length; ld++) {
      var cand = st.drones[ld];
      if (cand.stomped || cand.wrapped) continue;
      var ldx = cand.x - st.hero.x;
      var ldy = cand.y - st.hero.y;
      if (ldx >= -60 && ldx <= 520 && Math.abs(ldy) <= 300) {
        var ldist = Math.sqrt(ldx * ldx + ldy * ldy);
        if (ldist < bestLockDist) {
          bestLockDist = ldist;
          lockTarget = cand;
        }
      }
    }

    for (var d = 0; d < st.drones.length; d++) {
      var dr = st.drones[d];
      var dx = (dr.x - camX) * scale + offsetX;
      var dy = (dr.y - camY) * scale + offsetY;
      var drR = dr.r * scale;
      if (dx + drR < -60 || dx - drR > maxScreenX) continue;

      // 炮击型无人机蓄力瞄准警告线
      if (!dr.wrapped && !dr.stomped && dr.kind === 'shooter' && dr.chargeTimer > 0) {
        var hxAim = (st.hero.x - camX) * scale + offsetX;
        var hyAim = (st.hero.y - camY) * scale + offsetY;
        ctx.save();
        ctx.strokeStyle = 'rgba(244, 63, 94, ' + Math.min(0.85, 0.25 + dr.chargeTimer) + ')';
        ctx.lineWidth = 1.6 * scale;
        ctx.setLineDash([6 * scale, 6 * scale]);
        ctx.beginPath();
        ctx.moveTo(dx, dy);
        ctx.lineTo(hxAim, hyAim);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(dx, dy);
      if (dr.wrapped) {
        ctx.rotate(dr.phase);
        ctx.globalAlpha = Math.max(0, 1 - dr.wrapTimer * 0.85);
      } else if (dr.stomped) {
        ctx.rotate(dr.stompAnim * 9);
        ctx.globalAlpha = Math.max(0, 1 - dr.stompAnim * 2.2);
      }

      var isHazard = dr.kind === 'hazard';
      var isShooter = dr.kind === 'shooter';
      if (!dr.stomped && !dr.wrapped) {
        var scanGrad = ctx.createLinearGradient(0, 0, 0, 88 * scale);
        scanGrad.addColorStop(0, isShooter ? 'rgba(225, 29, 72, 0.52)' : (isHazard ? 'rgba(244, 63, 94, 0.48)' : 'rgba(255, 42, 85, 0.34)'));
        scanGrad.addColorStop(1, 'rgba(255, 42, 85, 0)');
        ctx.fillStyle = scanGrad;
        ctx.beginPath();
        ctx.moveTo(-10 * scale, 8 * scale);
        ctx.lineTo(-34 * scale, 88 * scale);
        ctx.lineTo(34 * scale, 88 * scale);
        ctx.lineTo(10 * scale, 8 * scale);
        ctx.closePath();
        ctx.fill();
      }

      if (!dr.wrapped) {
        ctx.strokeStyle = (isHazard || isShooter) ? '#FB7185' : '#FFD84D';
        ctx.lineWidth = 2.5 * scale;
        ctx.beginPath();
        ctx.arc(0, -drR * 0.55, drR * 0.65, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      }

      ctx.fillStyle = isShooter ? '#31102F' : (isHazard ? '#4C0519' : '#2B1B3D');
      ctx.strokeStyle = isShooter ? '#F43F5E' : (isHazard ? '#FB7185' : '#FF3358');
      ctx.lineWidth = 2.2 * scale;
      ctx.beginPath();
      ctx.ellipse(0, 0, drR * 1.1, drR * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 炮击机前端双炮管
      if (isShooter) {
        ctx.fillStyle = '#E11D48';
        ctx.fillRect(-drR * 1.35, -drR * 0.16, drR * 0.45, drR * 0.32);
      }

      ctx.fillStyle = isShooter ? '#FB7185' : (isHazard ? '#FDE047' : '#FF2A55');
      ctx.beginPath();
      ctx.arc(0, 0, drR * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-drR * 0.1, -drR * 0.1, drR * 0.1, 0, Math.PI * 2);
      ctx.fill();

      if (!dr.wrapped) {
        var bladeW = (10 + Math.sin(st.time * 42 + d) * 6) * scale;
        ctx.strokeStyle = '#E2ECFF';
        ctx.lineWidth = 2 * scale;
        ctx.beginPath();
        ctx.moveTo(-drR * 1.25 - bladeW, -drR * 0.5);
        ctx.lineTo(-drR * 1.25 + bladeW, -drR * 0.5);
        ctx.moveTo(drR * 1.25 - bladeW, -drR * 0.5);
        ctx.lineTo(drR * 1.25 + bladeW, -drR * 0.5);
        ctx.stroke();
      } else {
        // 真实蛛网网格紧缚包裹敌机（张开的蛛网纹理，绝非单调白块）
        var wrapR = drR * 1.48;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2 * scale;
        for (var sp = 0; sp < 8; sp++) {
          var sAng = (sp * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(sAng) * wrapR, Math.sin(sAng) * wrapR);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(241, 245, 249, 0.92)';
        ctx.lineWidth = 1.6 * scale;
        for (var ringN = 1; ringN <= 3; ringN++) {
          var rrW = wrapR * (ringN / 3);
          ctx.beginPath();
          for (var sp2 = 0; sp2 <= 8; sp2++) {
            var aW = (sp2 * Math.PI) / 4;
            var pxW = Math.cos(aW) * rrW;
            var pyW = Math.sin(aW) * rrW;
            if (sp2 === 0) ctx.moveTo(pxW, pyW);
            else ctx.lineTo(pxW, pyW);
          }
          ctx.stroke();
        }
      }

      if (dr === lockTarget) {
        var lockR = drR * 1.65 + Math.sin(st.time * 10) * 3 * scale;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
        ctx.lineWidth = 2 * scale;
        ctx.beginPath();
        ctx.arc(0, 0, lockR, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }

    // 5.5 敌机发射的追踪等离子弹
    if (st.enemyBullets) {
      for (var bi2 = 0; bi2 < st.enemyBullets.length; bi2++) {
        var bl = st.enemyBullets[bi2];
        var blx = (bl.x - camX) * scale + offsetX;
        var bly = (bl.y - camY) * scale + offsetY;
        var blr = bl.r * scale;
        if (blx + blr < -30 || blx - blr > maxScreenX) continue;
        ctx.save();
        ctx.translate(blx, bly);
        var bGrad = ctx.createRadialGradient(0, 0, blr * 0.2, 0, 0, blr * 1.9);
        bGrad.addColorStop(0, '#FFFFFF');
        bGrad.addColorStop(0.45, '#F43F5E');
        bGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
        ctx.fillStyle = bGrad;
        ctx.beginPath();
        ctx.arc(0, 0, blr * 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FECDD3';
        ctx.beginPath();
        ctx.arc(0, 0, blr * 0.75, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 6. 陨星俯冲大招能量球
    if (st.diveOrbs && st.diveOrbs.length) {
      for (var o = 0; o < st.diveOrbs.length; o++) {
        var orb = st.diveOrbs[o];
        if (orb.collected) continue;
        var ox = (orb.x - camX) * scale + offsetX;
        var oy = (orb.y - camY) * scale + offsetY;
        var oR = orb.r * scale;
        if (ox + oR < -40 || ox - oR > maxScreenX) continue;

        var pulse = 0.5 + 0.5 * Math.sin(orb.pulse || 0);
        ctx.save();
        ctx.translate(ox, oy);
        var og = ctx.createRadialGradient(0, 0, oR * 0.2, 0, 0, oR * 1.45);
        og.addColorStop(0, 'rgba(0, 240, 255, 0.92)');
        og.addColorStop(0.55, 'rgba(139, 92, 246, 0.48)');
        og.addColorStop(1, 'rgba(0, 229, 255, 0)');
        ctx.fillStyle = og;
        ctx.beginPath();
        ctx.arc(0, 0, oR * 1.45, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.rotate(st.time * 2.8 + o);
        ctx.strokeStyle = '#00F0FF';
        ctx.lineWidth = 2.6 * scale;
        ctx.beginPath();
        ctx.ellipse(0, 0, oR * 1.05, oR * 0.45, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.rotate(-st.time * 2.4 + o);
        ctx.strokeStyle = '#FFD84D';
        ctx.lineWidth = 2.4 * scale;
        ctx.beginPath();
        ctx.ellipse(0, 0, oR * 0.45, oR * 1.05, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 0, (10 + pulse * 3) * scale, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2.4 * scale;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-6 * scale, -3 * scale);
        ctx.lineTo(0, 3 * scale);
        ctx.lineTo(6 * scale, -3 * scale);
        ctx.moveTo(-5 * scale, 3 * scale);
        ctx.lineTo(0, 8 * scale);
        ctx.lineTo(5 * scale, 3 * scale);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function drawWebLine(ctx, st, scale, offsetX, offsetY, suit) {
    var camX = st.camX;
    var camY = st.camY;

    // 1. 手部射出并绽放张开的辐射状蜘蛛大网（网住敌机与拦截子弹）
    if (st.wrapNets) {
      for (var w = 0; w < st.wrapNets.length; w++) {
        var wn = st.wrapNets[w];
        var prog = 1 - Math.max(0, wn.life / wn.maxLife);
        var flyT = Math.min(1, prog * 2.4);
        var fadeAlpha = wn.life / wn.maxLife;
        var sx = (wn.sx - camX) * scale + offsetX;
        var sy = (wn.sy - camY) * scale + offsetY;
        var tx = (wn.tx - camX) * scale + offsetX;
        var ty = (wn.ty - camY) * scale + offsetY;
        var curX = sx + (tx - sx) * flyT;
        var curY = sy + (ty - sy) * flyT;
        var curR = (16 + wn.maxR * Math.sin(Math.min(1, prog * 1.8) * Math.PI * 0.5)) * scale;

        ctx.save();
        ctx.globalAlpha = Math.min(1, fadeAlpha * 1.6);

        // 牵引主丝
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 2.4 * scale;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(curX, curY);
        ctx.stroke();

        // 展开的放射状圆形八边形蜘蛛大网
        ctx.translate(curX, curY);
        ctx.strokeStyle = wn.hit ? '#FFFFFF' : '#E2E8F0';
        ctx.lineWidth = 2.2 * scale;
        for (var sp = 0; sp < 8; sp++) {
          var ang = (sp * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(ang) * curR, Math.sin(ang) * curR);
          ctx.stroke();
        }
        ctx.lineWidth = 1.6 * scale;
        for (var ringN = 1; ringN <= 3; ringN++) {
          var rr = curR * (ringN / 3);
          ctx.beginPath();
          for (var sp2 = 0; sp2 <= 8; sp2++) {
            var a2 = (sp2 * Math.PI) / 4;
            var px = Math.cos(a2) * rr;
            var py = Math.sin(a2) * rr;
            if (sp2 === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    if (!st.web.active) return;
    var hx = (st.hero.x - camX) * scale + offsetX;
    var hy = (st.hero.y - camY) * scale + offsetY;
    var ax = (st.web.ax - camX) * scale + offsetX;
    var ay = (st.web.ay - camY) * scale + offsetY;
    var p = st.web.shootProgress;
    var tipX = hx + (ax - hx) * p;
    var tipY = hy + (ay - hy) * p;

    ctx.save();
    if (st.web.inPerfectWindow) {
      ctx.strokeStyle = 'rgba(255, 216, 77, 0.52)';
      ctx.lineWidth = 8.5 * scale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
    } else if (st.hyperMode) {
      ctx.strokeStyle = 'rgba(0, 229, 255, 0.4)';
      ctx.lineWidth = 6 * scale;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
    }

    ctx.strokeStyle = st.web.inPerfectWindow ? '#FFF5B8' : suit.webColor;
    ctx.lineWidth = (2.4 + Math.min(1.4, st.web.tension * 0.6)) * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (p < 0.98) {
      var steps = 10;
      var nx = -(tipY - hy);
      var ny = tipX - hx;
      var nLen = Math.sqrt(nx * nx + ny * ny) || 1;
      nx /= nLen;
      ny /= nLen;
      ctx.moveTo(hx, hy);
      for (var i = 1; i <= steps; i++) {
        var t = i / steps;
        var wave = Math.sin(t * Math.PI * 3) * (1 - p) * 14 * scale;
        ctx.lineTo(hx + (tipX - hx) * t + nx * wave, hy + (tipY - hy) * t + ny * wave);
      }
    } else {
      ctx.moveTo(hx, hy);
      ctx.lineTo(tipX, tipY);
    }
    ctx.stroke();

    if (st.web.inPerfectWindow) {
      ctx.strokeStyle = '#FFD84D';
      ctx.lineWidth = 2.6 * scale;
      ctx.beginPath();
      ctx.arc(hx, hy, 28 * scale, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSpiderHero(ctx, st, scale, offsetX, offsetY, suit) {
    var camX = st.camX;
    var camY = st.camY;
    var h = st.hero;
    var hx = (h.x - camX) * scale + offsetX;
    var hy = (h.y - camY) * scale + offsetY;

    // 护盾保护光环
    if (st.shieldTimer > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, ' + (0.45 + 0.35 * Math.sin(st.time * 18)) + ')';
      ctx.lineWidth = 3 * scale;
      ctx.beginPath();
      ctx.arc(hx, hy, 31 * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 陨星俯冲护盾
    if (st.diveMode) {
      ctx.save();
      ctx.translate(hx, hy);
      var diveAng = Math.atan2(h.vy, Math.max(120, h.vx));
      ctx.rotate(diveAng);

      var aura = ctx.createRadialGradient(0, 0, 6 * scale, 0, 0, 74 * scale);
      aura.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      aura.addColorStop(0.35, 'rgba(0, 240, 255, 0.65)');
      aura.addColorStop(0.7, 'rgba(255, 46, 88, 0.35)');
      aura.addColorStop(1, 'rgba(0, 229, 255, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 74 * scale, 0, Math.PI * 2);
      ctx.fill();

      var coneGrad = ctx.createLinearGradient(34 * scale, 0, -96 * scale, 0);
      coneGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      coneGrad.addColorStop(0.4, 'rgba(0, 240, 255, 0.65)');
      coneGrad.addColorStop(1, 'rgba(255, 216, 77, 0)');
      ctx.strokeStyle = coneGrad;
      ctx.lineWidth = 4.2 * scale;
      ctx.beginPath();
      ctx.moveTo(-78 * scale, -34 * scale);
      ctx.quadraticCurveTo(-8 * scale, -22 * scale, 34 * scale, 0);
      ctx.quadraticCurveTo(-8 * scale, 22 * scale, -78 * scale, 34 * scale);
      ctx.stroke();
      ctx.restore();
    }

    // 战衣对应高速残影拖尾
    if (h.trail.length > 1) {
      ctx.save();
      for (var i = 1; i < h.trail.length; i++) {
        var prev = h.trail[i - 1];
        var curr = h.trail[i];
        var ratio = i / h.trail.length;
        var px = (prev.x - camX) * scale + offsetX;
        var py = (prev.y - camY) * scale + offsetY;
        var cx = (curr.x - camX) * scale + offsetX;
        var cy = (curr.y - camY) * scale + offsetY;

        ctx.strokeStyle = curr.hyper
          ? (i % 2 === 0 ? 'rgba(0, 229, 255, ' + (ratio * 0.72) + ')' : 'rgba(' + suit.trailRgb + ', ' + (ratio * 0.78) + ')')
          : 'rgba(' + suit.trailRgb + ', ' + (ratio * 0.62) + ')';
        ctx.lineWidth = (3 + ratio * 13) * scale;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(cx, cy);
        ctx.stroke();

        if (curr.hyper && i % 3 === 0) {
          ctx.fillStyle = i % 6 === 0 ? 'rgba(0, 229, 255, ' + (ratio * 0.34) + ')' : 'rgba(' + suit.trailRgb + ', ' + (ratio * 0.34) + ')';
          ctx.beginPath();
          ctx.arc(cx, cy, 13 * scale * ratio, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 战衣本体矢量绘制
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(h.angle);

    var wave = Math.sin(h.scarfWave) * 7 * scale;
    // 披风 / 机械蛛爪 / 触须 / 神话飘带
    if (suit.capeStyle === 'bat') {
      // 暗夜黑影锯齿蝙蝠披风
      ctx.fillStyle = suit.scarf;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.2 * scale;
      ctx.beginPath();
      ctx.moveTo(-4 * scale, -3 * scale);
      ctx.quadraticCurveTo(-24 * scale, -14 * scale + wave, -40 * scale, -2 * scale - wave * 0.5);
      ctx.lineTo(-32 * scale, 4 * scale - wave * 0.3);
      ctx.lineTo(-38 * scale, 12 * scale - wave * 0.6);
      ctx.lineTo(-24 * scale, 9 * scale + wave * 0.3);
      ctx.lineTo(-2 * scale, 5 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (suit.capeStyle === 'legs') {
      // 黄金战甲背部金色机械蛛爪
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 2.8 * scale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-3 * scale, -2 * scale);
      ctx.lineTo(-18 * scale, -16 * scale + wave * 0.3);
      ctx.lineTo(-32 * scale, -6 * scale);
      ctx.moveTo(-3 * scale, 2 * scale);
      ctx.lineTo(-20 * scale, 8 * scale - wave * 0.3);
      ctx.lineTo(-34 * scale, 18 * scale);
      ctx.stroke();
    } else if (suit.capeStyle === 'tendril') {
      // 毒液共生体暗影触须
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 3.2 * scale;
      ctx.beginPath();
      ctx.moveTo(-4 * scale, -2 * scale);
      ctx.quadraticCurveTo(-20 * scale, -12 * scale + wave, -36 * scale, -5 * scale - wave);
      ctx.moveTo(-4 * scale, 3 * scale);
      ctx.quadraticCurveTo(-18 * scale, 12 * scale - wave, -32 * scale, 14 * scale + wave * 0.5);
      ctx.stroke();
    } else {
      ctx.fillStyle = suit.scarf;
      ctx.beginPath();
      ctx.moveTo(-4 * scale, -2 * scale);
      ctx.quadraticCurveTo(-22 * scale, -6 * scale + wave, -36 * scale, 2 * scale - wave * 0.7);
      ctx.lineTo(-30 * scale, 10 * scale - wave * 0.5);
      ctx.quadraticCurveTo(-16 * scale, 4 * scale + wave * 0.4, -2 * scale, 4 * scale);
      ctx.closePath();
      ctx.fill();
    }

    // 后腿
    ctx.strokeStyle = suit.legBack;
    ctx.lineWidth = 5.2 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-2 * scale, 6 * scale);
    ctx.lineTo(-10 * scale, 16 * scale);
    ctx.lineTo(-4 * scale, 22 * scale);
    ctx.stroke();

    // 前腿
    ctx.strokeStyle = suit.legFront;
    ctx.lineWidth = 5.2 * scale;
    ctx.beginPath();
    ctx.moveTo(3 * scale, 6 * scale);
    ctx.lineTo(12 * scale, 13 * scale);
    ctx.lineTo(8 * scale, 20 * scale);
    ctx.stroke();

    // 躯干
    ctx.fillStyle = suit.waist;
    ctx.beginPath();
    ctx.ellipse(0, 4 * scale, 7.5 * scale, 10 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = suit.chest;
    ctx.beginPath();
    ctx.ellipse(1 * scale, -1 * scale, 7.2 * scale, 6.8 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // 胸口徽记
    ctx.fillStyle = suit.emblem;
    ctx.beginPath();
    ctx.arc(2 * scale, -1 * scale, 2.4 * scale, 0, Math.PI * 2);
    ctx.fill();

    // 手臂
    ctx.strokeStyle = suit.arm;
    ctx.lineWidth = 4.6 * scale;
    ctx.beginPath();
    ctx.moveTo(4 * scale, -4 * scale);
    if (st.web.active) ctx.lineTo(8 * scale, -17 * scale);
    else ctx.lineTo(15 * scale, -8 * scale);
    ctx.stroke();

    // 头部面罩
    ctx.fillStyle = suit.head;
    ctx.strokeStyle = suit.eyeStroke;
    ctx.lineWidth = 1.6 * scale;
    ctx.beginPath();
    ctx.arc(3 * scale, -11 * scale, 9.2 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 暗夜黑影耳尖 / 神话头冠点缀
    if (suit.capeStyle === 'bat') {
      ctx.fillStyle = suit.head;
      ctx.beginPath();
      ctx.moveTo(-1 * scale, -18 * scale);
      ctx.lineTo(-3 * scale, -26 * scale);
      ctx.lineTo(4 * scale, -19 * scale);
      ctx.closePath();
      ctx.fill();
    } else if (suit.id === 'myth') {
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.moveTo(0, -20 * scale);
      ctx.lineTo(3 * scale, -25 * scale);
      ctx.lineTo(6 * scale, -20 * scale);
      ctx.closePath();
      ctx.fill();
    }

    // 眼罩
    ctx.fillStyle = suit.eyeFill;
    ctx.strokeStyle = suit.eyeStroke;
    ctx.lineWidth = 1.8 * scale;
    ctx.beginPath();
    if (suit.eyeStyle === 'jagged') {
      ctx.moveTo(1 * scale, -13 * scale);
      ctx.lineTo(8 * scale, -18 * scale);
      ctx.lineTo(12 * scale, -12 * scale);
      ctx.lineTo(6 * scale, -9 * scale);
    } else if (suit.eyeStyle === 'sharp') {
      ctx.moveTo(3 * scale, -12.5 * scale);
      ctx.lineTo(11.5 * scale, -14.5 * scale);
      ctx.lineTo(8.5 * scale, -9.5 * scale);
    } else {
      ctx.moveTo(2 * scale, -13 * scale);
      ctx.quadraticCurveTo(8 * scale, -17 * scale, 11.5 * scale, -12.5 * scale);
      ctx.quadraticCurveTo(8 * scale, -8.5 * scale, 2 * scale, -10.5 * scale);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function drawWormholeTunnel(ctx, st, w, h) {
    if (!st.wormholeMode) return;
    ctx.save();
    var cx = w * 0.5;
    var cy = h * 0.48;
    var maxR = Math.max(w, h) * 0.78;

    // 深邃虫洞紫青漩涡叠加
    var tunnelBg = ctx.createRadialGradient(cx, cy, 12, cx, cy, maxR);
    tunnelBg.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    tunnelBg.addColorStop(0.18, 'rgba(56, 189, 248, 0.75)');
    tunnelBg.addColorStop(0.45, 'rgba(168, 85, 247, 0.55)');
    tunnelBg.addColorStop(1, 'rgba(15, 23, 42, 0.65)');
    ctx.fillStyle = tunnelBg;
    ctx.fillRect(0, 0, w, h);

    // 收缩光环
    for (var ring = 0; ring < 7; ring++) {
      var phase = ((st.time * 2.8 + ring / 7) % 1);
      var rad = maxR * (1 - phase);
      ctx.strokeStyle = ring % 2 === 0 ? 'rgba(103, 232, 249, ' + (phase * 0.8) + ')' : 'rgba(232, 121, 249, ' + (phase * 0.8) + ')';
      ctx.lineWidth = 3 + (1 - phase) * 5;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 中央时空跃迁跳字
    var gained = Math.max(0, st.wormholeDisplayMeters - st.wormholeStartMeters);
    ctx.textAlign = 'center';
    ctx.font = '900 ' + Math.round(Math.min(w, h) * 0.085) + 'px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillStyle = '#0F172A';
    ctx.fillText('时空跃迁 +' + gained + ' 米', cx + 2, cy - 68 + 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('时空跃迁 +' + gained + ' 米', cx, cy - 68);
    ctx.restore();
  }

  function drawMilestoneBanner(ctx, st, w, h) {
    var mb = st.milestoneBanner;
    if (!mb) return;
    var alpha = Math.min(1, mb.timer * 2.2) * Math.min(1, (mb.maxTimer - mb.timer + 0.25) * 4);
    ctx.save();
    ctx.globalAlpha = alpha;
    var bw = Math.min(340, w - 36);
    var bh = 62;
    var bx = (w - bw) * 0.5;
    var by = h * 0.21;

    var grad = ctx.createLinearGradient(bx, by, bx + bw, by);
    if (mb.isSuper) {
      grad.addColorStop(0, 'rgba(126, 34, 206, 0.92)');
      grad.addColorStop(0.5, 'rgba(217, 119, 6, 0.94)');
      grad.addColorStop(1, 'rgba(219, 39, 119, 0.92)');
    } else {
      grad.addColorStop(0, 'rgba(15, 23, 42, 0.9)');
      grad.addColorStop(1, 'rgba(30, 58, 138, 0.9)');
    }
    ctx.fillStyle = grad;
    roundRectPath(ctx, bx, by, bw, bh, 18);
    ctx.fill();
    ctx.strokeStyle = mb.isSuper ? '#FDE047' : '#38BDF8';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = mb.isSuper ? '#FEF08A' : '#FFFFFF';
    ctx.font = '900 20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(mb.title, w * 0.5, by + 27);

    ctx.fillStyle = '#E2E8F0';
    ctx.font = '700 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(mb.sub, w * 0.5, by + 48);
    ctx.restore();
  }

  function drawEffects(ctx, st, w, h, scale, offsetX, offsetY) {
    var camX = st.camX;
    var camY = st.camY;

    for (var i = 0; i < st.shockwaves.length; i++) {
      var sw = st.shockwaves[i];
      var alpha = Math.max(0, sw.life / sw.maxLife);
      var sx = (sw.x - camX) * scale + offsetX;
      var sy = (sw.y - camY) * scale + offsetY;
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = (2 + alpha * 6) * scale;
      ctx.beginPath();
      ctx.arc(sx, sy, sw.r * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (var p = 0; p < st.particles.length; p++) {
      var pt = st.particles[p];
      var pa = Math.max(0, pt.life / pt.maxLife);
      var px = (pt.x - camX) * scale + offsetX;
      var py = (pt.y - camY) * scale + offsetY;
      ctx.save();
      ctx.globalAlpha = pa;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(px, py, pt.size * scale * pa, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (var f = 0; f < st.floatingTexts.length; f++) {
      var ft = st.floatingTexts[f];
      var fa = Math.max(0, ft.life / ft.maxLife);
      var fx = (ft.x - camX) * scale + offsetX;
      var fy = (ft.y - camY) * scale + offsetY;
      ctx.save();
      ctx.globalAlpha = fa;
      var fontPx = Math.max(13, Math.round(18 * ft.scale * scale));
      ctx.font = '900 ' + fontPx + 'px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = Math.max(2.5, 4 * scale);
      ctx.strokeStyle = 'rgba(10, 10, 22, 0.88)';
      ctx.strokeText(ft.text, fx, fy);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, fx, fy);
      ctx.restore();
    }

    if (st.speedLineAlpha > 0.04) {
      ctx.save();
      ctx.globalAlpha = st.speedLineAlpha * 0.62;
      var lineCount = st.hyperMode || st.wormholeMode ? 24 : 14;
      var cx = w * 0.5;
      var cy = h * 0.48;
      var outerR = Math.max(w, h) * 0.78;
      for (var k = 0; k < lineCount; k++) {
        var ang = (k / lineCount) * Math.PI * 2 + Math.sin(st.time * 18 + k) * 0.05;
        var innerR = Math.min(w, h) * (0.38 + ((k * 37) % 10) * 0.018);
        ctx.strokeStyle = st.wormholeMode ? (k % 2 === 0 ? '#E879F9' : '#38BDF8') : (st.hyperMode ? (k % 2 === 0 ? '#00E5FF' : '#FF2458') : '#FFFFFF');
        ctx.lineWidth = (1.5 + (k % 3)) * scale;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * innerR, cy + Math.sin(ang) * innerR);
        ctx.lineTo(cx + Math.cos(ang) * outerR, cy + Math.sin(ang) * outerR);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawStage(ctx, engine, canvasW, canvasH) {
    var st = engine.state;
    // 横屏模式下将缩放放大到至少 0.72，保证主角与建筑细节清晰大尺寸呈现在眼前
    var isLandscape = canvasW > canvasH;
    var scale = isLandscape ? Math.max(canvasH / engine.WORLD_H, 0.72) : (canvasH / engine.WORLD_H);
    var offsetX = 0;
    var offsetY = 0;

    if (st.shakeTimer > 0) {
      var amp = st.shakeAmp * (st.shakeTimer / 0.25) * scale;
      offsetX = (Math.random() - 0.5) * 2 * amp;
      offsetY = (Math.random() - 0.5) * 2 * amp;
    }

    var suit = getSuitById(st.suitId);
    var themeInfo = getThemeBlend(st);
    drawSky(ctx, canvasW, canvasH, st.neonBlend, st.time, themeInfo);
    drawParallaxBackdrop(ctx, canvasW, canvasH, st.camX, st.neonBlend, themeInfo, st.time);
    drawAbyssFloor(ctx, canvasW, canvasH, st.camX, st.time, st.neonBlend, themeInfo);
    drawBuildingsAndAnchors(ctx, st, scale, offsetX, offsetY);
    drawEntities(ctx, st, scale, offsetX, offsetY);
    drawWebLine(ctx, st, scale, offsetX, offsetY, suit);
    drawSpiderHero(ctx, st, scale, offsetX, offsetY, suit);
    drawWormholeTunnel(ctx, st, canvasW, canvasH);
    drawEffects(ctx, st, canvasW, canvasH, scale, offsetX, offsetY);
    drawMilestoneBanner(ctx, st, canvasW, canvasH);

    if (st.neonBlend > 0.15) {
      ctx.save();
      var edgeGrad = ctx.createLinearGradient(0, 0, canvasW, 0);
      edgeGrad.addColorStop(0, 'rgba(255, 36, 88, ' + (st.neonBlend * 0.32) + ')');
      edgeGrad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
      edgeGrad.addColorStop(1, 'rgba(0, 229, 255, ' + (st.neonBlend * 0.32) + ')');
      ctx.fillStyle = edgeGrad;
      ctx.fillRect(0, 0, canvasW, canvasH);
      ctx.restore();
    }
  }

  function formatMeters(m) {
    var s = String(Math.max(0, Math.floor(m || 0)));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' 米';
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function drawPosterBackdrop(ctx, W, H) {
    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#090B24');
    bg.addColorStop(0.45, '#1D1042');
    bg.addColorStop(0.78, '#7A143B');
    bg.addColorStop(1, '#0C122B');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(W * 0.5, 315);
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.14)';
    ctx.lineWidth = 2;
    for (var r = 65; r <= 340; r += 55) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (var k = 0; k < 12; k++) {
      var a = (k * Math.PI) / 6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 380, Math.sin(a) * 380);
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = 'rgba(8, 10, 26, 0.65)';
    var towers = [
      [20, 420, 90], [125, 360, 82], [225, 390, 96],
      [335, 300, 74], [425, 370, 92], [530, 340, 86], [628, 410, 76]
    ];
    for (var t = 0; t < towers.length; t++) {
      ctx.fillRect(towers[t][0], towers[t][1], towers[t][2], H - towers[t][1]);
    }
    ctx.fillRect(368, 235, 8, 65);

    ctx.strokeStyle = '#FFD84D';
    ctx.lineWidth = 6;
    roundRectPath(ctx, 22, 22, W - 44, H - 44, 28);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.5)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, 34, 34, W - 68, H - 68, 22);
    ctx.stroke();
  }

  function drawPosterFooter(ctx, W) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFD84D';
    ctx.font = '900 28px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('Alex 游戏百宝箱', W * 0.5, 868);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.font = '600 20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('在小红书搜「蜘蛛侠：城市荡丝」一起比比谁荡得更远', W * 0.5, 906);
  }

  function truncateCanvasText(ctx, text, maxWidth) {
    var s = String(text == null ? '' : text);
    if (ctx.measureText(s).width <= maxWidth) return s;
    while (s.length > 1 && ctx.measureText(s + '...').width > maxWidth) {
      s = s.slice(0, -1);
    }
    return s + '...';
  }

  function renderScoreCard(canvas, summary, bestMeters) {
    var W = 720;
    var H = 960;
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');

    drawPosterBackdrop(ctx, W, H);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#00E5FF';
    ctx.font = '800 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('SKYLINE SWING EXPEDITION REPORT', W * 0.5, 86);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 52px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('蜘蛛侠：城市荡丝', W * 0.5, 148);

    ctx.save();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(W * 0.52, 290);
    ctx.lineTo(W * 0.84, 178);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 42, 85, 0.82)';
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(W * 0.25, 345);
    ctx.quadraticCurveTo(W * 0.39, 340, W * 0.5, 296);
    ctx.stroke();

    ctx.translate(W * 0.5, 296);
    ctx.rotate(-0.22);
    ctx.fillStyle = '#1842A8';
    ctx.beginPath();
    ctx.ellipse(0, 14, 18, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F21D3C';
    ctx.beginPath();
    ctx.arc(4, -22, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#12121D';
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(2, -26);
    ctx.quadraticCurveTo(18, -36, 26, -24);
    ctx.quadraticCurveTo(18, -14, 2, -20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = 'rgba(11, 14, 34, 0.88)';
    roundRectPath(ctx, 56, 396, W - 112, 412, 24);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 51, 88, 0.72)';
    ctx.lineWidth = 3;
    ctx.stroke();

    var titleName = summary.titleName || '友善好邻居';
    ctx.fillStyle = '#FF2A58';
    roundRectPath(ctx, 130, 424, W - 260, 56, 28);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 28px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(titleName, W * 0.5, 462);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.font = '700 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('本局最高抵达：' + (summary.biomeName || '霓虹摩天都市'), W * 0.5, 524);

    ctx.fillStyle = '#FFD84D';
    ctx.font = '900 84px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(formatMeters(summary.meters), W * 0.5, 616);

    var stats = [
      { label: '最高连击 / 黑洞', val: 'x' + (summary.maxCombo || 0) + ' / ' + (summary.blackHolesEntered || 0), col: '#00E5FF' },
      { label: '裹丝 / 踩踏', val: (summary.dronesWrapped || 0) + ' / ' + (summary.dronesStomped || 0), col: '#70F8BA' },
      { label: '历史最佳', val: formatMeters(Math.max(summary.meters || 0, bestMeters || 0)), col: '#FF758F' }
    ];
    for (var s = 0; s < stats.length; s++) {
      var bx = 80 + s * 194;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
      roundRectPath(ctx, bx, 660, 174, 118, 16);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.font = '700 18px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(stats[s].label, bx + 87, 700);
      ctx.fillStyle = stats[s].col;
      ctx.font = '900 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(stats[s].val, bx + 87, 746);
    }

    drawPosterFooter(ctx, W);
  }

  function renderLeaderboardPoster(canvas, opts) {
    var cfg = opts || {};
    var W = 720;
    var H = 960;
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');

    drawPosterBackdrop(ctx, W, H);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#00E5FF';
    ctx.font = '800 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('NEW YORK SKYLINE RANKING', W * 0.5, 88);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 44px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(cfg.posterTitle || '高空荡丝排行榜', W * 0.5, 146);

    var myRank = cfg.myRank || { rank: 1, score: 0, nickname: '我（当前账号）', titleName: '友善好邻居' };
    ctx.fillStyle = 'rgba(11, 16, 40, 0.92)';
    roundRectPath(ctx, 56, 178, W - 112, 134, 22);
    ctx.fill();
    ctx.strokeStyle = '#00E5FF';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#00E5FF';
    ctx.font = '800 20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText((cfg.periodLabel || '日榜') + ' · 我的排位', 84, 218);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '900 30px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(truncateCanvasText(ctx, myRank.nickname || '我（当前账号）', 310), 84, 258);

    ctx.fillStyle = 'rgba(255, 216, 77, 0.9)';
    ctx.font = '700 20px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(myRank.titleName || '友善好邻居', 84, 290);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#FFD84D';
    ctx.font = '900 40px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('第 ' + (myRank.rank || 1) + ' 名', W - 84, 246);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 26px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(formatMeters(myRank.score || 0), W - 84, 286);

    ctx.fillStyle = 'rgba(10, 13, 32, 0.88)';
    roundRectPath(ctx, 56, 336, W - 112, 480, 22);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 51, 88, 0.65)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    var rows = Array.isArray(cfg.list) ? cfg.list.slice(0, 5) : [];
    for (var i = 0; i < rows.length; i++) {
      var item = rows[i];
      var ry = 358 + i * 90;
      ctx.fillStyle = item.isMe ? 'rgba(0, 229, 255, 0.14)' : 'rgba(255, 255, 255, 0.05)';
      roundRectPath(ctx, 76, ry, W - 152, 76, 14);
      ctx.fill();
      if (item.isMe || item.rank === 1) {
        ctx.strokeStyle = item.isMe ? 'rgba(0, 229, 255, 0.7)' : 'rgba(255, 216, 77, 0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      var badgeBg = item.rank === 1 ? '#FFD84D' : (item.rank === 2 ? '#CBD5E1' : (item.rank === 3 ? '#F59E6C' : 'rgba(255,255,255,0.14)'));
      var badgeFg = item.rank <= 3 ? '#141226' : '#FFFFFF';
      var badgeTxt = item.rank === 1 ? '冠' : (item.rank === 2 ? '亚' : (item.rank === 3 ? '季' : String(item.rank || (i + 1))));

      ctx.fillStyle = badgeBg;
      roundRectPath(ctx, 94, ry + 14, 48, 48, 12);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = badgeFg;
      ctx.font = '900 22px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(badgeTxt, 118, ry + 46);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 24px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(truncateCanvasText(ctx, item.nickname || '纽约蛛丝侠', 280), 160, ry + 36);

      ctx.fillStyle = 'rgba(255, 216, 77, 0.85)';
      ctx.font = '600 18px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(item.titleName || '友善好邻居', 160, ry + 62);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#FFD84D';
      ctx.font = '900 26px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.fillText(formatMeters(item.score || 0), W - 96, ry + 48);
    }

    drawPosterFooter(ctx, W);
  }

  App.Renderer = {
    drawStage: drawStage,
    renderScoreCard: renderScoreCard,
    renderLeaderboardPoster: renderLeaderboardPoster,
    formatMeters: formatMeters,
    BIOME_THEMES: BIOME_THEMES
  };
})(typeof window !== 'undefined' ? window : globalThis);
