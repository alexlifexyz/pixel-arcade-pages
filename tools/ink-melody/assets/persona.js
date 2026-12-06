(function (root) {
  'use strict';

  // 5 维笔迹特征提取与 8 大古人书法人格判定引擎
  var PERSONAS = [
    {
      id: 'huaisu',
      title: '酒后狂草派',
      master: '晚年怀素',
      seal: '醉墨狂僧',
      badge: '疾风骤雨 · 飞白漫卷',
      summary: '运笔如惊蛇入草、飞白频出，精神状态领先截止日期四十八小时。',
      traits: ['笔速极快', '飞白恣意', '不拘成法']
    },
    {
      id: 'yan',
      title: '庙堂正气派',
      master: '壮年颜真卿',
      seal: '端方金石',
      badge: '浑厚雄强 · 稳若泰山',
      summary: '落笔沉着厚重、结构端严，天生适合做朋友圈和团队的定海神针。',
      traits: ['顿笔有力', '重心极稳', '气象宏阔']
    },
    {
      id: 'wang',
      title: '兰亭微醺派',
      master: '盛年王羲之',
      seal: '行云流水',
      badge: '外柔内刚 · 松弛有度',
      summary: '起承转合自带魏晋风流松弛感，看似佛系摸鱼，实则心中自有章法。',
      traits: ['节奏舒朗', '转折圆融', '格调清雅']
    },
    {
      id: 'huizong',
      title: '鹤骨瘦金派',
      master: '宋徽宗赵佶',
      seal: '瘦金铁画',
      badge: '锋芒清峭 · 细节美学',
      summary: '线条修长凌厉、审美极度在线，属于写个日常便签都要对齐网格线的玩家。',
      traits: ['锋芒毕露', '收放利落', '留白精致']
    },
    {
      id: 'sushi',
      title: '东坡闲适派',
      master: '中年苏东坡',
      seal: '墨戏人间',
      badge: '天真烂漫 · 浓淡皆宜',
      summary: '不纠结一笔一画的得失，有墨就写、有酒就喝，横竖都透着好心态。',
      traits: ['浓墨饱满', '不疾不徐', '随性通透']
    },
    {
      id: 'mifu',
      title: '八面出锋派',
      master: '颠才米芾',
      seal: '风樯阵马',
      badge: '跳跃灵动 · 痛快淋漓',
      summary: '笔画间藏着极强的节奏反差与跳跃感，脑回路清奇，灵感说来就来。',
      traits: ['节奏跳脱', '转折锐利', '个性鲜明']
    },
    {
      id: 'ouyang',
      title: '险峻严谨派',
      master: '晚年欧阳询',
      seal: '森严法度',
      badge: '骨力劲健 · 精密克制',
      summary: '每一转折都稳准狠且极少多余废笔，是当代高阶效率型实力选手。',
      traits: ['结构紧凑', '法度森严', '少有游移']
    },
    {
      id: 'zheng',
      title: '六分半书怪才派',
      master: '扬州郑板桥',
      seal: '难得糊涂',
      badge: '乱石铺街 · 妙趣横生',
      summary: '看似歪斜散落实则处处呼应，表面装作漫不经心，心里把事看得比谁都透。',
      traits: ['参差错落', '奇崛有趣', '大智若愚']
    }
  ];

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function analyze(strokes, stageW, stageH) {
    var w = stageW || 640;
    var h = stageH || 740;
    if (!strokes || !strokes.length) {
      return {
        persona: PERSONAS[2],
        metrics: {
          speedScore: 65,
          flyScore: 40,
          sharpScore: 60,
          densityScore: 55,
          balanceScore: 72
        }
      };
    }

    var totalPts = 0;
    var speedSum = 0;
    var flyCount = 0;
    var sharpTurns = 0;
    var turnSamples = 0;
    var minX = w;
    var maxX = 0;
    var minY = h;
    var maxY = 0;
    var sumX = 0;
    var sumY = 0;
    var widthSum = 0;

    for (var s = 0; s < strokes.length; s++) {
      var pts = strokes[s].points || [];
      for (var i = 0; i < pts.length; i++) {
        var p = pts[i];
        totalPts++;
        speedSum += p.speed || 0;
        widthSum += p.width || 12;
        if (p.fly) flyCount++;
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
        sumX += p.x;
        sumY += p.y;

        if (i >= 2) {
          var a = pts[i - 2];
          var b = pts[i - 1];
          var c = p;
          var v1x = b.x - a.x;
          var v1y = b.y - a.y;
          var v2x = c.x - b.x;
          var v2y = c.y - b.y;
          var l1 = Math.sqrt(v1x * v1x + v1y * v1y);
          var l2 = Math.sqrt(v2x * v2x + v2y * v2y);
          if (l1 > 3 && l2 > 3) {
            var dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
            turnSamples++;
            if (dot < 0.65) sharpTurns++;
          }
        }
      }
    }

    totalPts = Math.max(1, totalPts);
    var avgSpeed = speedSum / totalPts;
    var avgWidth = widthSum / totalPts;
    var flyRatio = flyCount / totalPts;
    var sharpRatio = turnSamples > 0 ? (sharpTurns / turnSamples) : 0.25;
    var boxArea = Math.max(1, (maxX - minX) * (maxY - minY));
    var areaRatio = boxArea / (w * h);
    var cx = sumX / totalPts;
    var cy = sumY / totalPts;
    var offsetDist = Math.sqrt(Math.pow((cx - w * 0.5) / w, 2) + Math.pow((cy - h * 0.52) / h, 2));

    var speedScore = Math.round(clamp(avgSpeed * 58, 18, 98));
    var flyScore = Math.round(clamp(flyRatio * 240 + 18, 15, 98));
    var sharpScore = Math.round(clamp(sharpRatio * 180 + 25, 20, 98));
    var densityScore = Math.round(clamp(areaRatio * 180 + (avgWidth / 28) * 35, 22, 98));
    var balanceScore = Math.round(clamp(96 - offsetDist * 190, 28, 98));

    // 基于 5 维得分精准映射 8 大古人书法人格
    var picked;
    if (speedScore >= 72 || flyScore >= 68) {
      picked = strokes.length <= 4 ? PERSONAS[0] : PERSONAS[5]; // 怀素 or 米芾
    } else if (sharpScore >= 66 && densityScore < 58) {
      picked = PERSONAS[3]; // 宋徽宗瘦金
    } else if (balanceScore >= 78 && densityScore >= 64) {
      picked = PERSONAS[1]; // 颜真卿
    } else if (balanceScore >= 76 && sharpScore >= 58) {
      picked = PERSONAS[6]; // 欧阳询
    } else if (balanceScore < 62) {
      picked = PERSONAS[7]; // 郑板桥
    } else if (densityScore >= 60 && speedScore < 55) {
      picked = PERSONAS[4]; // 苏东坡
    } else {
      picked = PERSONAS[2]; // 王羲之
    }

    return {
      persona: picked,
      metrics: {
        speedScore: speedScore,
        flyScore: flyScore,
        sharpScore: sharpScore,
        densityScore: densityScore,
        balanceScore: balanceScore
      }
    };
  }

  root.InkPersona = {
    PERSONAS: PERSONAS,
    analyze: analyze
  };
})(typeof window !== 'undefined' ? window : this);
