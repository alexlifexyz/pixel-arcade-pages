// 马里奥中国城市巡游 3D - 角色、8 城专属头饰、8 城宏伟地标建筑群与特色立体道具建模工厂
(function (global) {
  "use strict";

  // 1. 立体马里奥主角 + 8 座中国城市专属 3D 头饰 + 吉祥灯笼披风
  function buildMario(T, mats) {
    var g = new T.Group();

    var belly = new T.Mesh(new T.CylinderGeometry(0.25, 0.28, 0.44, 14), mats.suit);
    belly.position.y = 0.44;
    belly.castShadow = true;
    g.add(belly);

    var chest = new T.Mesh(new T.CylinderGeometry(0.27, 0.26, 0.23, 14), mats.shirt);
    chest.position.y = 0.59;
    chest.castShadow = true;
    g.add(chest);

    var strapL = new T.Mesh(new T.BoxGeometry(0.08, 0.24, 0.08), mats.suit);
    strapL.position.set(0.18, 0.58, 0.11);
    var strapR = strapL.clone();
    strapR.position.z = -0.11;
    var btnMat = new T.MeshPhongMaterial({ color: 0xffe048, shininess: 90 });
    var btnL = new T.Mesh(new T.SphereGeometry(0.048, 8, 8), btnMat);
    btnL.position.set(0.24, 0.48, 0.11);
    var btnR = btnL.clone();
    btnR.position.z = -0.11;
    g.add(strapL, strapR, btnL, btnR);

    // 灯笼烟花装吉祥红金披风
    var cape = new T.Mesh(new T.BoxGeometry(0.07, 0.48, 0.50), new T.MeshLambertMaterial({ color: 0xe62820 }));
    cape.position.set(-0.28, 0.44, 0);
    cape.rotation.z = 0.22;
    cape.visible = false;
    var capeTrim = new T.Mesh(new T.BoxGeometry(0.08, 0.08, 0.52), new T.MeshBasicMaterial({ color: 0xffe048 }));
    capeTrim.position.set(0, -0.21, 0);
    cape.add(capeTrim);
    g.add(cape);

    var head = new T.Mesh(new T.SphereGeometry(0.29, 16, 12), mats.skin);
    head.position.y = 0.91;
    head.castShadow = true;
    g.add(head);

    var nose = new T.Mesh(new T.SphereGeometry(0.12, 10, 8), mats.skin);
    nose.position.set(0.27, 0.88, 0);
    g.add(nose);

    var eyeMat = new T.MeshBasicMaterial({ color: 0x161620 });
    var glintMat = new T.MeshBasicMaterial({ color: 0xffffff });
    var eyeL = new T.Mesh(new T.BoxGeometry(0.06, 0.11, 0.06), eyeMat);
    eyeL.position.set(0.23, 0.95, 0.105);
    var eyeR = eyeL.clone();
    eyeR.position.z = -0.105;
    var gL = new T.Mesh(new T.BoxGeometry(0.022, 0.035, 0.035), glintMat);
    gL.position.set(0.26, 0.97, 0.11);
    var gR = gL.clone();
    gR.position.z = -0.09;
    g.add(eyeL, eyeR, gL, gR);

    var stache = new T.Mesh(new T.BoxGeometry(0.15, 0.075, 0.31), new T.MeshLambertMaterial({ color: 0x2a1408 }));
    stache.position.set(0.24, 0.79, 0);
    g.add(stache);

    var bootMat = new T.MeshLambertMaterial({ color: 0x623014 });
    var legL = new T.Group();
    legL.position.set(0, 0.24, 0.13);
    var lUpper = new T.Mesh(new T.CylinderGeometry(0.09, 0.09, 0.18, 8), mats.suit);
    lUpper.position.y = -0.06;
    var lBoot = new T.Mesh(new T.SphereGeometry(0.125, 10, 8), bootMat);
    lBoot.scale.set(1.25, 0.8, 0.95);
    lBoot.position.set(0.04, -0.16, 0);
    legL.add(lUpper, lBoot);

    var legR = legL.clone();
    legR.position.z = -0.13;
    g.add(legL, legR);

    var gloveMat = new T.MeshPhongMaterial({ color: 0xffffff, shininess: 40 });
    var armL = new T.Group();
    armL.position.set(0, 0.62, 0.31);
    var aSleeve = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 0.22, 8), mats.shirt);
    aSleeve.position.y = -0.1;
    var aGlove = new T.Mesh(new T.SphereGeometry(0.115, 10, 8), gloveMat);
    aGlove.position.y = -0.22;
    armL.add(aSleeve, aGlove);

    var armR = armL.clone();
    armR.position.z = -0.31;
    g.add(armL, armR);

    // 8 座中国名城专属 3D 头饰
    var hatRoot = new T.Group();
    hatRoot.position.y = 1.12;
    g.add(hatRoot);
    var hats = [];

    for (var i = 0; i < 8; i++) {
      var hg = new T.Group();
      hg.visible = (i === 0);
      if (i === 0) {
        // 北京：故宫红金瓜皮帽 + 金珠顶
        var cap0 = new T.Mesh(new T.SphereGeometry(0.31, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), mats.hatMain);
        cap0.position.y = -0.02;
        var rim0 = new T.Mesh(new T.TorusGeometry(0.30, 0.04, 6, 16), mats.hatTrim);
        rim0.rotation.x = Math.PI / 2;
        var bead = new T.Mesh(new T.SphereGeometry(0.09, 10, 8), mats.hatTrim);
        bead.position.y = 0.31;
        hg.add(cap0, rim0, bead);
      } else if (i === 1) {
        // 重庆：巴渝红金额带 + 小金椒徽
        var band1 = new T.Mesh(new T.CylinderGeometry(0.31, 0.31, 0.14, 14), mats.hatMain);
        var chili = new T.Mesh(new T.ConeGeometry(0.08, 0.24, 8), mats.hatTrim);
        chili.position.set(0.28, 0.05, 0);
        chili.rotation.z = -0.5;
        var tail1 = new T.Mesh(new T.BoxGeometry(0.28, 0.07, 0.08), mats.hatTrim);
        tail1.position.set(-0.34, -0.02, 0);
        hg.add(band1, chili, tail1);
      } else if (i === 2) {
        // 成都：超萌黑白熊猫双耳帽
        var pdWhite = new T.MeshLambertMaterial({ color: 0xfafafa });
        var pdBlack = new T.MeshLambertMaterial({ color: 0x181a20 });
        var pCap = new T.Mesh(new T.SphereGeometry(0.31, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), pdWhite);
        pCap.position.y = -0.02;
        var ear1 = new T.Mesh(new T.SphereGeometry(0.12, 10, 8), pdBlack);
        ear1.position.set(0, 0.24, 0.21);
        var ear2 = ear1.clone();
        ear2.position.z = -0.21;
        hg.add(pCap, ear1, ear2);
      } else if (i === 3) {
        // 上海：海派深蓝霓虹礼帽
        var brim3 = new T.Mesh(new T.CylinderGeometry(0.44, 0.44, 0.05, 16), mats.hatMain);
        var crown3 = new T.Mesh(new T.CylinderGeometry(0.25, 0.28, 0.26, 14), mats.hatMain);
        crown3.position.y = 0.14;
        var neonRing = new T.Mesh(new T.TorusGeometry(0.27, 0.032, 6, 16), new T.MeshBasicMaterial({ color: 0xff4498 }));
        neonRing.rotation.x = Math.PI / 2;
        neonRing.position.y = 0.06;
        hg.add(brim3, crown3, neonRing);
      } else if (i === 4) {
        // 广州：喜庆岭南醒狮绒球帽
        var lionCap = new T.Mesh(new T.SphereGeometry(0.32, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), mats.hatMain);
        var pom = new T.Mesh(new T.SphereGeometry(0.11, 10, 8), new T.MeshBasicMaterial({ color: 0xffe048 }));
        pom.position.set(0.08, 0.34, 0);
        var brow = new T.Mesh(new T.BoxGeometry(0.12, 0.09, 0.48), new T.MeshLambertMaterial({ color: 0xffe048 }));
        brow.position.set(0.24, 0.06, 0);
        hg.add(lionCap, pom, brow);
      } else if (i === 5) {
        // 西安：大唐古风高冠
        var base5 = new T.Mesh(new T.CylinderGeometry(0.28, 0.30, 0.16, 12), mats.hatMain);
        var top5 = new T.Mesh(new T.BoxGeometry(0.26, 0.22, 0.32), mats.hatMain);
        top5.position.y = 0.16;
        var pin5 = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, 0.62, 8), new T.MeshBasicMaterial({ color: 0xffe058 }));
        pin5.rotation.x = Math.PI / 2;
        pin5.position.y = 0.18;
        hg.add(base5, top5, pin5);
      } else if (i === 6) {
        // 哈尔滨：东北暖绒雷锋护耳帽 + 冰蓝星徽
        var furMat = new T.MeshLambertMaterial({ color: 0x304878 });
        var furTrim = new T.MeshLambertMaterial({ color: 0xeaf6ff });
        var fur = new T.Mesh(new T.BoxGeometry(0.54, 0.26, 0.60), furMat);
        fur.position.y = 0.05;
        var visor6 = new T.Mesh(new T.BoxGeometry(0.14, 0.22, 0.54), furTrim);
        visor6.position.set(0.25, 0.06, 0);
        var earL6 = new T.Mesh(new T.BoxGeometry(0.22, 0.28, 0.10), furMat);
        earL6.position.set(0, -0.14, 0.32);
        var earR6 = earL6.clone(); earR6.position.z = -0.32;
        var iceStar = new T.Mesh(new T.OctahedronGeometry(0.08), new T.MeshBasicMaterial({ color: 0x58d4ff }));
        iceStar.position.set(0.33, 0.07, 0);
        hg.add(fur, visor6, earL6, earR6, iceStar);
      } else {
        // 杭州：江南青竹斗笠 + 粉荷花饰
        var douli = new T.Mesh(new T.ConeGeometry(0.56, 0.24, 16), mats.hatMain);
        douli.position.y = 0.10;
        var lotusBud = new T.Mesh(new T.SphereGeometry(0.09, 8, 8), new T.MeshBasicMaterial({ color: 0xff88b0 }));
        lotusBud.position.set(0.26, 0.14, 0);
        hg.add(douli, lotusBud);
      }
      hatRoot.add(hg);
      hats.push(hg);
    }

    return {
      group: g,
      limbs: { legL: legL, legR: legR, armL: armL, armR: armR },
      hats: hats,
      cape: cape
    };
  }

  // 2. 8 城差异化 3D 敌人单元
  function buildEnemyUnit(T, mats) {
    var eg = new T.Group();
    var eb = new T.Mesh(new T.SphereGeometry(0.42, 12, 10), mats.enemyBody);
    eb.position.y = 0.44;
    eb.castShadow = true;
    var eFace = new T.Mesh(new T.BoxGeometry(0.44, 0.24, 0.44), mats.enemyAccent);
    eFace.position.set(0, 0.46, 0.24);
    var eye1 = new T.Mesh(new T.BoxGeometry(0.1, 0.12, 0.08), new T.MeshBasicMaterial({ color: 0x000000 }));
    eye1.position.set(-0.12, 0.52, 0.45);
    var eye2 = eye1.clone(); eye2.position.x = 0.12;

    var footMat = new T.MeshLambertMaterial({ color: 0x3a2010 });
    var footL = new T.Mesh(new T.SphereGeometry(0.14, 8, 6), footMat);
    footL.position.set(-0.18, 0.1, 0.05);
    var footR = footL.clone(); footR.position.x = 0.18;

    var shell = new T.Mesh(new T.SphereGeometry(0.46, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.65), mats.koopaShell);
    shell.position.y = 0.32;
    shell.castShadow = true;

    var accRoot = new T.Group();
    var accs = [];
    for (var i = 0; i < 8; i++) {
      var ag = new T.Group();
      ag.visible = (i === 0);
      if (i === 0) {
        // 北京：京剧红金冠
        var bjHat = new T.Mesh(new T.CylinderGeometry(0.36, 0.40, 0.18, 12), new T.MeshLambertMaterial({ color: 0xd02020 }));
        bjHat.position.y = 0.84;
        var bjGem = new T.Mesh(new T.SphereGeometry(0.11, 8, 8), new T.MeshBasicMaterial({ color: 0xffe048 }));
        bjGem.position.set(0, 0.96, 0.18);
        ag.add(bjHat, bjGem);
      } else if (i === 1) {
        // 重庆：小火椒顶饰
        var cqCap = new T.Mesh(new T.ConeGeometry(0.28, 0.38, 10), new T.MeshBasicMaterial({ color: 0xff3818 }));
        cqCap.position.y = 0.94;
        ag.add(cqCap);
      } else if (i === 2) {
        // 成都：小熊猫圆耳
        var pEarMat = new T.MeshLambertMaterial({ color: 0x16161c });
        var pe1 = new T.Mesh(new T.SphereGeometry(0.15, 8, 8), pEarMat);
        pe1.position.set(-0.26, 0.82, 0);
        var pe2 = pe1.clone(); pe2.position.x = 0.26;
        ag.add(pe1, pe2);
      } else if (i === 3) {
        // 上海：霓虹墨镜
        var shShades = new T.Mesh(new T.BoxGeometry(0.58, 0.16, 0.12), new T.MeshBasicMaterial({ color: 0x2ce8dc }));
        shShades.position.set(0, 0.54, 0.44);
        ag.add(shShades);
      } else if (i === 4) {
        // 广州：小醒狮绒球头饰
        var gzHorn = new T.Mesh(new T.SphereGeometry(0.16, 8, 8), new T.MeshBasicMaterial({ color: 0xffe048 }));
        gzHorn.position.set(0, 0.92, 0.08);
        ag.add(gzHorn);
      } else if (i === 5) {
        // 西安：小兵马俑发髻
        var xaBun = new T.Mesh(new T.CylinderGeometry(0.14, 0.16, 0.22, 8), new T.MeshLambertMaterial({ color: 0x9c6e4c }));
        xaBun.position.set(0.1, 0.9, 0);
        ag.add(xaBun);
      } else if (i === 6) {
        // 哈尔滨：冰晶小圆帽
        var hrbCap = new T.Mesh(new T.ConeGeometry(0.34, 0.34, 10), new T.MeshBasicMaterial({ color: 0x8ce4ff }));
        hrbCap.position.y = 0.92;
        ag.add(hrbCap);
      } else {
        // 杭州：小荷叶帽
        var hzLeaf = new T.Mesh(new T.CylinderGeometry(0.46, 0.46, 0.08, 12), new T.MeshLambertMaterial({ color: 0x34b878 }));
        hzLeaf.position.y = 0.86;
        ag.add(hzLeaf);
      }
      accRoot.add(ag);
      accs.push(ag);
    }

    eg.add(eb, eFace, eye1, eye2, footL, footR, shell, accRoot);
    eg._shell = shell;
    eg._body = eb;
    eg._face = eFace;
    eg._accRoot = accRoot;
    eg._accs = accs;
    eg._footL = footL;
    eg._footR = footR;
    return eg;
  }

  function buildPiranhaUnit(T) {
    var g = new T.Group();
    var stem = new T.Mesh(new T.CylinderGeometry(0.14, 0.14, 0.7, 8), new T.MeshLambertMaterial({ color: 0x28a848 }));
    stem.position.y = 0.35;
    var head = new T.Mesh(new T.SphereGeometry(0.34, 10, 8), new T.MeshLambertMaterial({ color: 0xe82824 }));
    head.position.y = 0.85;
    var spot1 = new T.Mesh(new T.SphereGeometry(0.09, 6, 6), new T.MeshBasicMaterial({ color: 0xffffff }));
    spot1.position.set(0.2, 0.9, 0.22);
    var spot2 = spot1.clone(); spot2.position.set(-0.22, 0.85, 0.2);
    var mouth = new T.Mesh(new T.BoxGeometry(0.46, 0.16, 0.38), new T.MeshBasicMaterial({ color: 0xffffff }));
    mouth.position.set(0, 1.04, 0.08);
    g.add(stem, head, spot1, spot2, mouth);
    g._head = head;
    g._mouth = mouth;
    return g;
  }

  // 3. 特色 3D 收集物单元（北京为冰糖葫芦，其他城市为旋转金币）
  function buildCollectibleUnit(T, coinMat) {
    var g = new T.Group();

    // 标准 3D 金币
    var coinGeo = new T.CylinderGeometry(0.34, 0.34, 0.12, 14);
    coinGeo.rotateX(Math.PI / 2);
    var coin = new T.Mesh(coinGeo, coinMat);
    g.add(coin);

    // 北京专属 3D 冰糖葫芦串（竹签 + 3颗亮红糖衣山楂）
    var tanghulu = new T.Group();
    var stick = new T.Mesh(new T.CylinderGeometry(0.032, 0.032, 1.05, 6), new T.MeshLambertMaterial({ color: 0xe8c47c }));
    stick.position.y = -0.08;
    var berryMat = new T.MeshPhongMaterial({ color: 0xe81c24, emissive: 0x440808, shininess: 120 });
    var b1 = new T.Mesh(new T.SphereGeometry(0.18, 10, 8), berryMat);
    b1.position.y = 0.34;
    var b2 = new T.Mesh(new T.SphereGeometry(0.19, 10, 8), berryMat);
    b2.position.y = 0.06;
    var b3 = new T.Mesh(new T.SphereGeometry(0.18, 10, 8), berryMat);
    b3.position.y = -0.22;
    tanghulu.add(stick, b1, b2, b3);
    tanghulu.rotation.z = -0.22;
    tanghulu.visible = false;
    g.add(tanghulu);

    g._coin = coin;
    g._tanghulu = tanghulu;
    return g;
  }

  // 4. 重庆专属 3D 红油火锅高弹跳板
  function buildHotpotSpring(T) {
    var g = new T.Group();
    var copperMat = new T.MeshPhongMaterial({ color: 0xd89430, shininess: 85 });
    var rimMat = new T.MeshPhongMaterial({ color: 0xffe068, shininess: 100 });
    var brothMat = new T.MeshBasicMaterial({ color: 0xf02c14 });
    var pot = new T.Mesh(new T.CylinderGeometry(0.76, 0.62, 0.42, 16), copperMat);
    pot.position.y = 0.21;
    var rim = new T.Mesh(new T.TorusGeometry(0.76, 0.07, 8, 16), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.42;
    var broth = new T.Mesh(new T.CircleGeometry(0.70, 16), brothMat);
    broth.rotation.x = -Math.PI / 2;
    broth.position.y = 0.43;
    // 锅内辣椒与气泡
    var pep1 = new T.Mesh(new T.SphereGeometry(0.11, 8, 6), new T.MeshBasicMaterial({ color: 0xffd038 }));
    pep1.position.set(0.24, 0.46, 0.14);
    var pep2 = new T.Mesh(new T.SphereGeometry(0.09, 8, 6), new T.MeshBasicMaterial({ color: 0xff8028 }));
    pep2.position.set(-0.22, 0.46, -0.15);
    g.add(pot, rim, broth, pep1, pep2);
    g._pot = pot;
    g._broth = broth;
    return g;
  }

  // 5. 杭州专属 3D 西湖翠绿荷叶浮台
  function buildLotusPlatform(T) {
    var g = new T.Group();
    var leafMat = new T.MeshLambertMaterial({ color: 0x2eb86c });
    var veinMat = new T.MeshBasicMaterial({ color: 0x7ef0a8 });
    var leaf = new T.Mesh(new T.CylinderGeometry(1.15, 1.05, 0.18, 18), leafMat);
    var vein = new T.Mesh(new T.CylinderGeometry(0.28, 0.28, 0.20, 10), veinMat);
    var flower = new T.Mesh(new T.SphereGeometry(0.24, 10, 8), new T.MeshLambertMaterial({ color: 0xff88b4 }));
    flower.position.set(-0.68, 0.22, -0.35);
    g.add(leaf, vein, flower);
    return g;
  }

  // 6. 中国 8 大名城巨型高辨识度 3D 实景地标建筑群（大气磅礴、轮廓一眼秒认、极简去碎块）
  function buildAllLandmarks(T, textures) {
    var landmarkGroups = [];
    var dynamicRefs = {
      cqTrains: [],
      shBeacons: [],
      gzRings: []
    };

    var SPAN = 30;
    for (var i = 0; i < 8; i++) {
      var group = new T.Group();
      group.visible = (i === 0);

      for (var rep = 0; rep < 2; rep++) {
        var unit = new T.Group();
        unit.position.set(rep * SPAN, 0, -9.8);

        if (i === 0) {
          // ===== 1. 北京：故宫太和殿 + 三层蓝顶天坛祈年殿 + 长城烽火台 =====
          // 远景万里长城与雄伟烽火台
          var gwMat = new T.MeshLambertMaterial({ color: 0x5c6c84 });
          var gwWall = new T.Mesh(new T.BoxGeometry(28, 2.5, 1.4), gwMat);
          gwWall.position.set(14, 1.25, -4.5);
          unit.add(gwWall);
          var gwTower = new T.Mesh(new T.BoxGeometry(3.4, 5.2, 2.4), new T.MeshLambertMaterial({ color: 0x4b5b72 }));
          gwTower.position.set(25.5, 2.6, -4.2);
          unit.add(gwTower);
          for (var mb = 24.3; mb <= 26.7; mb += 0.8) {
            var cren = new T.Mesh(new T.BoxGeometry(0.45, 0.55, 2.4), gwMat);
            cren.position.set(mb, 5.45, -4.2);
            unit.add(cren);
          }

          // 故宫太和殿（汉白玉台基 + 朱红大殿 + 双层重檐鎏金琉璃瓦顶）
          var marbleMat = new T.MeshLambertMaterial({ color: 0xf2ece2 });
          var redWallMat = new T.MeshLambertMaterial({ color: 0xb81e1a });
          var goldRoofMat = new T.MeshPhongMaterial({ color: 0xf6b824, emissive: 0x3c2200, shininess: 60 });
          var goldRidgeMat = new T.MeshBasicMaterial({ color: 0xffe878 });

          var terrace1 = new T.Mesh(new T.BoxGeometry(10.6, 1.1, 4.4), marbleMat);
          terrace1.position.set(5.2, 0.55, 0);
          var terrace2 = new T.Mesh(new T.BoxGeometry(9.4, 0.8, 3.8), marbleMat);
          terrace2.position.set(5.2, 1.5, 0);
          var hallBody = new T.Mesh(new T.BoxGeometry(8.2, 2.8, 3.0), redWallMat);
          hallBody.position.set(5.2, 3.3, 0);
          var gateArch = new T.Mesh(new T.BoxGeometry(1.7, 1.9, 3.12), new T.MeshBasicMaterial({ color: 0x340808 }));
          gateArch.position.set(5.2, 2.85, 0);
          var plaque = new T.Mesh(new T.BoxGeometry(1.8, 0.62, 3.16), new T.MeshBasicMaterial({ color: 0x1a3878 }));
          plaque.position.set(5.2, 4.25, 0);
          // 重檐金瓦屋顶
          var eaveLow = new T.Mesh(new T.BoxGeometry(10.2, 0.72, 4.2), goldRoofMat);
          eaveLow.position.set(5.2, 5.0, 0);
          var midUpper = new T.Mesh(new T.BoxGeometry(6.8, 1.1, 2.6), redWallMat);
          midUpper.position.set(5.2, 5.85, 0);
          var roofTop = new T.Mesh(new T.ConeGeometry(5.8, 2.1, 4), goldRoofMat);
          roofTop.rotation.y = Math.PI / 4;
          roofTop.scale.set(1.25, 1, 0.58);
          roofTop.position.set(5.2, 7.25, 0);
          var ridge = new T.Mesh(new T.BoxGeometry(4.8, 0.28, 0.36), goldRidgeMat);
          ridge.position.set(5.2, 8.22, 0);
          unit.add(terrace1, terrace2, hallBody, gateArch, plaque, eaveLow, midUpper, roofTop, ridge);

          // 天坛祈年殿（三层标志性皇家宝石蓝圆顶 + 汉白玉祈谷坛 + 鎏金宝顶）
          var ttX = 18.2;
          var blueRoofMat = new T.MeshPhongMaterial({ color: 0x1b4eb8, emissive: 0x0a1c54, shininess: 75 });
          var ttBase1 = new T.Mesh(new T.CylinderGeometry(4.2, 4.6, 1.0, 20), marbleMat);
          ttBase1.position.set(ttX, 0.5, -0.5);
          var ttBase2 = new T.Mesh(new T.CylinderGeometry(3.4, 3.7, 0.8, 20), marbleMat);
          ttBase2.position.set(ttX, 1.4, -0.5);
          var ttDrum = new T.Mesh(new T.CylinderGeometry(2.6, 2.7, 2.3, 18), redWallMat);
          ttDrum.position.set(ttX, 2.9, -0.5);
          var ttRoof1 = new T.Mesh(new T.ConeGeometry(3.8, 1.35, 20), blueRoofMat);
          ttRoof1.position.set(ttX, 4.55, -0.5);
          var ttDrum2 = new T.Mesh(new T.CylinderGeometry(2.0, 2.1, 1.3, 18), redWallMat);
          ttDrum2.position.set(ttX, 5.55, -0.5);
          var ttRoof2 = new T.Mesh(new T.ConeGeometry(3.1, 1.35, 20), blueRoofMat);
          ttRoof2.position.set(ttX, 6.65, -0.5);
          var ttRoof3 = new T.Mesh(new T.ConeGeometry(2.35, 1.75, 20), blueRoofMat);
          ttRoof3.position.set(ttX, 8.1, -0.5);
          var ttSpire = new T.Mesh(new T.SphereGeometry(0.42, 12, 10), goldRidgeMat);
          ttSpire.position.set(ttX, 9.2, -0.5);
          unit.add(ttBase1, ttBase2, ttDrum, ttRoof1, ttDrum2, ttRoof2, ttRoof3, ttSpire);

        } else if (i === 1) {
          // ===== 2. 重庆：金碧辉煌洪崖洞层叠吊脚楼 + 李子坝轻轨穿楼与运行 3D 轻轨列车 =====
          var hyMat = new T.MeshLambertMaterial({ map: textures.hongya, emissive: 0x3e1e06 });
          var hyRoofMat = new T.MeshLambertMaterial({ color: 0x261816 });
          var hyGold = new T.MeshBasicMaterial({ color: 0xffcc48 });
          var hyRed = new T.MeshBasicMaterial({ color: 0xf02818 });

          // 洪崖洞三层错落崖壁吊脚楼
          var hy1 = new T.Mesh(new T.BoxGeometry(9.2, 4.4, 3.6), hyMat);
          hy1.position.set(5.5, 2.2, -0.8);
          var hy2 = new T.Mesh(new T.BoxGeometry(7.6, 3.4, 3.2), hyMat);
          hy2.position.set(5.5, 6.0, -1.0);
          var hy3 = new T.Mesh(new T.BoxGeometry(5.4, 2.6, 2.8), hyMat);
          hy3.position.set(5.5, 8.8, -1.2);
          var hyEave1 = new T.Mesh(new T.BoxGeometry(10.0, 0.36, 4.0), hyGold);
          hyEave1.position.set(5.5, 4.45, -0.8);
          var hyEave2 = new T.Mesh(new T.BoxGeometry(8.4, 0.36, 3.6), hyGold);
          hyEave2.position.set(5.5, 7.7, -1.0);
          var hyTopRoof = new T.Mesh(new T.ConeGeometry(4.3, 1.5, 4), hyRoofMat);
          hyTopRoof.rotation.y = Math.PI / 4;
          hyTopRoof.scale.set(1.2, 1, 0.7);
          hyTopRoof.position.set(5.5, 10.7, -1.2);
          unit.add(hy1, hy2, hy3, hyEave1, hyEave2, hyTopRoof);

          // 亮红灯笼串
          for (var lq = 0; lq < 4; lq++) {
            var lant = new T.Mesh(new T.SphereGeometry(0.32, 8, 8), hyRed);
            lant.position.set(2.2 + lq * 2.2, 4.0, 1.15);
            unit.add(lant);
          }

          // 李子坝轻轨穿楼大楼（左右立柱+顶部楼体+中空轨道穿楼洞口）
          var lzX = 19.8;
          var lzMat = new T.MeshLambertMaterial({ color: 0x3b486c });
          var lzL = new T.Mesh(new T.BoxGeometry(2.2, 9.6, 3.4), lzMat);
          lzL.position.set(lzX - 2.6, 4.8, -0.5);
          var lzR = new T.Mesh(new T.BoxGeometry(2.2, 9.6, 3.4), lzMat);
          lzR.position.set(lzX + 2.6, 4.8, -0.5);
          var lzTop = new T.Mesh(new T.BoxGeometry(7.6, 3.8, 3.6), lzMat);
          lzTop.position.set(lzX, 7.9, -0.5);
          var lzBase = new T.Mesh(new T.BoxGeometry(7.6, 3.4, 3.4), new T.MeshLambertMaterial({ color: 0x2c3654 }));
          lzBase.position.set(lzX, 1.7, -0.5);
          var lzHole = new T.Mesh(new T.BoxGeometry(3.2, 2.6, 3.65), new T.MeshBasicMaterial({ color: 0x0a0c16 }));
          lzHole.position.set(lzX, 4.7, -0.5);
          // 穿楼高架混凝土轨道梁
          var rail = new T.Mesh(new T.BoxGeometry(30, 0.65, 1.2), new T.MeshLambertMaterial({ color: 0x8a94ac }));
          rail.position.set(14, 3.5, 0.5);
          var railGlow = new T.Mesh(new T.BoxGeometry(30, 0.16, 1.3), hyGold);
          railGlow.position.set(14, 3.85, 0.5);
          unit.add(lzL, lzR, lzTop, lzBase, lzHole, rail, railGlow);

          // 真实运行的 3D 轻轨列车（3 节银白绿蓝流线车厢）
          var trainGrp = new T.Group();
          var bodyMat = new T.MeshPhongMaterial({ color: 0xf4f8ff, shininess: 80 });
          var winMat = new T.MeshBasicMaterial({ color: 0x1e88e5 });
          var stripeMat = new T.MeshBasicMaterial({ color: 0x28c878 });
          for (var car = 0; car < 3; car++) {
            var carM = new T.Mesh(new T.BoxGeometry(2.3, 1.05, 1.0), bodyMat);
            carM.position.set(car * 2.55, 0, 0);
            var winM = new T.Mesh(new T.BoxGeometry(1.9, 0.42, 1.04), winMat);
            winM.position.set(car * 2.55, 0.14, 0);
            var strM = new T.Mesh(new T.BoxGeometry(2.32, 0.18, 1.03), stripeMat);
            strM.position.set(car * 2.55, -0.26, 0);
            trainGrp.add(carM, winM, strM);
          }
          trainGrp.position.set(0, 4.45, 0.5);
          unit.add(trainGrp);
          dynamicRefs.cqTrains.push(trainGrp);

        } else if (i === 2) {
          // ===== 3. 成都：巨型超萌 3D 大熊猫雕像 + 翠绿立体竹海 + 青瓦古风牌坊 =====
          var pdW = new T.MeshPhongMaterial({ color: 0xfbfcfb, shininess: 35 });
          var pdB = new T.MeshLambertMaterial({ color: 0x181a20 });
          var pdEyeW = new T.MeshBasicMaterial({ color: 0xffffff });
          var bamG = new T.MeshLambertMaterial({ color: 0x2ca852 });
          var bamHi = new T.MeshLambertMaterial({ color: 0x6ce888 });

          // 巨型立体大熊猫坐像（圆润大身子 + 大圆头 + 黑圆耳 + 标志黑眼圈 + 抱翠竹！）
          var panda = new T.Group();
          panda.position.set(7.0, 0, -0.4);
          var pBelly = new T.Mesh(new T.SphereGeometry(2.9, 18, 14), pdW);
          pBelly.scale.set(1.05, 1.12, 0.95);
          pBelly.position.set(0, 2.8, 0);
          var pShoulder = new T.Mesh(new T.CylinderGeometry(2.65, 2.95, 1.35, 16), pdB);
          pShoulder.position.set(0, 4.4, 0);
          var pHead = new T.Mesh(new T.SphereGeometry(2.35, 18, 14), pdW);
          pHead.position.set(0, 6.75, 0.25);
          var pEarL = new T.Mesh(new T.SphereGeometry(0.85, 12, 10), pdB);
          pEarL.position.set(-1.75, 8.6, 0.2);
          var pEarR = pEarL.clone(); pEarR.position.x = 1.75;
          // 标志性斜椭圆大黑眼圈 + 亮白眼神光
          var pPatchL = new T.Mesh(new T.SphereGeometry(0.68, 12, 10), pdB);
          pPatchL.scale.set(0.85, 1.15, 0.45);
          pPatchL.rotation.z = 0.28;
          pPatchL.position.set(-0.92, 7.05, 2.25);
          var pPatchR = pPatchL.clone();
          pPatchR.rotation.z = -0.28;
          pPatchR.position.x = 0.92;
          var pEyeL = new T.Mesh(new T.SphereGeometry(0.22, 8, 8), pdEyeW);
          pEyeL.position.set(-0.85, 7.18, 2.52);
          var pEyeR = pEyeL.clone(); pEyeR.position.x = 0.85;
          var pNose = new T.Mesh(new T.SphereGeometry(0.38, 10, 8), pdB);
          pNose.scale.set(1.25, 0.8, 0.8);
          pNose.position.set(0, 6.25, 2.5);
          // 黑胖手臂与坐脚 + 手抱青竹
          var pArmL = new T.Mesh(new T.SphereGeometry(1.0, 12, 10), pdB);
          pArmL.scale.set(0.85, 1.45, 0.85);
          pArmL.rotation.z = 0.45;
          pArmL.position.set(-2.25, 3.9, 1.2);
          var pArmR = pArmL.clone();
          pArmR.rotation.z = -0.45;
          pArmR.position.x = 2.25;
          var pFootL = new T.Mesh(new T.SphereGeometry(1.15, 12, 10), pdB);
          pFootL.position.set(-1.75, 1.1, 1.75);
          var pFootR = pFootL.clone(); pFootR.position.x = 1.75;
          var holdBamboo = new T.Mesh(new T.CylinderGeometry(0.22, 0.25, 5.2, 8), bamG);
          holdBamboo.rotation.z = -0.32;
          holdBamboo.position.set(2.3, 4.4, 1.8);
          panda.add(pBelly, pShoulder, pHead, pEarL, pEarR, pPatchL, pPatchR, pEyeL, pEyeR, pNose, pArmL, pArmR, pFootL, pFootR, holdBamboo);
          unit.add(panda);

          // 翠绿 3D 竹海群
          var bamXs = [-2.0, -0.2, 13.5, 15.2, 24.8, 26.5];
          for (var bk = 0; bk < bamXs.length; bk++) {
            var bh = 8.4 + (bk % 3) * 1.6;
            var stalk = new T.Mesh(new T.CylinderGeometry(0.24, 0.30, bh, 8), bamG);
            stalk.position.set(bamXs[bk], bh * 0.5, -1.8 - (bk % 2) * 1.4);
            var leafCluster = new T.Mesh(new T.SphereGeometry(1.15, 10, 8), bamHi);
            leafCluster.scale.set(1.3, 0.75, 0.9);
            leafCluster.position.set(bamXs[bk] + (bk % 2 ? 0.6 : -0.6), bh - 0.8, -1.6 - (bk % 2) * 1.4);
            unit.add(stalk, leafCluster);
          }

          // 青瓦古风牌坊（锦官竹韵）
          var pfX = 19.6;
          var pfWood = new T.MeshLambertMaterial({ color: 0x7a3420 });
          var pfRoof = new T.MeshLambertMaterial({ color: 0x36444a });
          var colL = new T.Mesh(new T.CylinderGeometry(0.32, 0.36, 5.6, 10), pfWood);
          colL.position.set(pfX - 2.6, 2.8, -0.5);
          var colR = colL.clone(); colR.position.x = pfX + 2.6;
          var beam = new T.Mesh(new T.BoxGeometry(6.8, 0.7, 0.9), pfWood);
          beam.position.set(pfX, 5.2, -0.5);
          var signCd = new T.Mesh(new T.BoxGeometry(3.2, 1.1, 0.45), new T.MeshBasicMaterial({ map: textures.cdSign }));
          signCd.position.set(pfX, 5.95, -0.35);
          var roofCd = new T.Mesh(new T.BoxGeometry(7.8, 0.65, 1.7), pfRoof);
          roofCd.position.set(pfX, 6.75, -0.5);
          unit.add(colL, colR, beam, signCd, roofCd);

        } else if (i === 3) {
          // ===== 4. 上海：标志性粉紫三球发光东方明珠塔 + 外滩陆家嘴摩天群 + 赛博江面光影 =====
          var pearlPink = new T.MeshPhongMaterial({ color: 0xff3b94, emissive: 0x701040, shininess: 110 });
          var pearlSilver = new T.MeshPhongMaterial({ color: 0xc8d8f0, shininess: 90 });
          var cyanGlow = new T.MeshBasicMaterial({ color: 0x38f4ec });

          var opX = 8.0;
          // 东方明珠三根标志性斜撑腿
          for (var legIdx = -1; legIdx <= 1; legIdx++) {
            var leg = new T.Mesh(new T.CylinderGeometry(0.28, 0.36, 5.2, 10), pearlSilver);
            leg.position.set(opX + legIdx * 1.15, 2.2, legIdx === 0 ? -0.9 : 0.4);
            leg.rotation.z = legIdx * 0.36;
            unit.add(leg);
          }
          var coreShaft = new T.Mesh(new T.CylinderGeometry(0.45, 0.56, 10.6, 12), pearlSilver);
          coreShaft.position.set(opX, 5.3, -0.4);
          var lowerBall = new T.Mesh(new T.SphereGeometry(1.75, 18, 14), pearlPink);
          lowerBall.position.set(opX, 4.4, -0.4);
          var upperBall = new T.Mesh(new T.SphereGeometry(1.32, 16, 12), pearlPink);
          upperBall.position.set(opX, 8.2, -0.4);
          var topCap = new T.Mesh(new T.SphereGeometry(0.76, 14, 10), pearlPink);
          topCap.position.set(opX, 10.4, -0.4);
          var antenna = new T.Mesh(new T.CylinderGeometry(0.08, 0.22, 3.2, 8), cyanGlow);
          antenna.position.set(opX, 12.2, -0.4);
          var beaconSh = new T.Mesh(new T.SphereGeometry(0.34, 10, 10), new T.MeshBasicMaterial({ color: 0xffffff }));
          beaconSh.position.set(opX, 13.8, -0.4);
          unit.add(coreShaft, lowerBall, upperBall, topCap, antenna, beaconSh);
          dynamicRefs.shBeacons.push(beaconSh);

          // 陆家嘴摩天楼天际线（上海中心流线塔 + 环球金融中心）
          var skyMat = new T.MeshLambertMaterial({ map: textures.shanghaiTower, emissive: 0x161c42 });
          var swfc = new T.Mesh(new T.BoxGeometry(3.2, 10.8, 2.6), skyMat);
          swfc.position.set(17.5, 5.4, -2.0);
          var swfcHole = new T.Mesh(new T.BoxGeometry(1.6, 1.3, 2.75), new T.MeshBasicMaterial({ color: 0x24306e }));
          swfcHole.position.set(17.5, 9.5, -2.0);
          var shCenter = new T.Mesh(new T.CylinderGeometry(1.0, 2.1, 12.4, 10), skyMat);
          shCenter.position.set(22.4, 6.2, -2.4);
          var bundClock = new T.Mesh(new T.BoxGeometry(4.4, 5.2, 2.4), new T.MeshLambertMaterial({ color: 0x706878 }));
          bundClock.position.set(-0.5, 2.6, -1.2);
          var clockTop = new T.Mesh(new T.ConeGeometry(1.3, 2.4, 4), new T.MeshLambertMaterial({ color: 0x2ce8dc }));
          clockTop.rotation.y = Math.PI / 4;
          clockTop.position.set(-0.5, 6.4, -1.2);
          // 霓虹江面反光带
          var riverStrip = new T.Mesh(new T.BoxGeometry(28, 0.22, 2.4), new T.MeshBasicMaterial({ color: 0x2488cc }));
          riverStrip.position.set(13, 0.15, 0.8);
          unit.add(swfc, swfcHole, shCenter, bundClock, clockTop, riverStrip);

        } else if (i === 4) {
          // ===== 5. 广州：纤腰扭转渐变彩虹小蛮腰（广州塔）+ 岭南骑楼招牌灯箱 + 喜庆醒狮元素 =====
          var gzX = 18.8;
          var towerSteel = new T.MeshPhongMaterial({ color: 0xdce4f4, shininess: 90 });
          // 小蛮腰标志性上下宽、中腰纤细双曲线沙漏结构
          var waistBot = new T.Mesh(new T.CylinderGeometry(1.05, 2.45, 5.0, 18), towerSteel);
          waistBot.position.set(gzX, 2.5, -0.6);
          var waistMid = new T.Mesh(new T.CylinderGeometry(1.15, 1.05, 2.2, 18), towerSteel);
          waistMid.position.set(gzX, 5.9, -0.6);
          var waistTop = new T.Mesh(new T.CylinderGeometry(1.95, 1.15, 3.8, 18), towerSteel);
          waistTop.position.set(gzX, 8.7, -0.6);
          var gzSpire = new T.Mesh(new T.CylinderGeometry(0.08, 0.22, 3.4, 8), new T.MeshBasicMaterial({ color: 0xffe060 }));
          gzSpire.position.set(gzX, 12.1, -0.6);
          unit.add(waistBot, waistMid, waistTop, gzSpire);

          // 彩虹发光灯环（6 道渐变色环绕小蛮腰）
          var rCols = [0xff3b58, 0xff9828, 0xffe438, 0x34e078, 0x30c8ff, 0xc864ff];
          var rYs = [1.8, 3.4, 5.0, 6.6, 8.2, 9.8];
          var rRad = [2.15, 1.60, 1.16, 1.18, 1.52, 1.90];
          for (var ri = 0; ri < rCols.length; ri++) {
            var ringMat = new T.MeshBasicMaterial({ color: rCols[ri] });
            var ringMesh = new T.Mesh(new T.TorusGeometry(rRad[ri], 0.16, 8, 20), ringMat);
            ringMesh.rotation.x = Math.PI / 2;
            ringMesh.position.set(gzX, rYs[ri], -0.6);
            ringMesh._baseHueIdx = ri;
            unit.add(ringMesh);
            dynamicRefs.gzRings.push(ringMesh);
          }

          // 岭南骑楼街 + 醒目茶楼招牌灯箱 + 金红醒狮彩饰
          var qlWall = new T.Mesh(new T.BoxGeometry(10.0, 5.8, 3.2), new T.MeshLambertMaterial({ color: 0xd49654 }));
          qlWall.position.set(5.2, 2.9, -0.6);
          var qlTrim = new T.Mesh(new T.BoxGeometry(10.4, 0.55, 3.5), new T.MeshLambertMaterial({ color: 0xf8e0a4 }));
          qlTrim.position.set(5.2, 5.95, -0.6);
          var archHole1 = new T.Mesh(new T.BoxGeometry(2.2, 2.4, 3.32), new T.MeshBasicMaterial({ color: 0x2c1c18 }));
          archHole1.position.set(2.8, 1.2, -0.6);
          var archHole2 = archHole1.clone(); archHole2.position.x = 7.6;
          var signBox = new T.Mesh(new T.BoxGeometry(4.4, 1.6, 0.5), new T.MeshBasicMaterial({ map: textures.gzSign }));
          signBox.position.set(5.2, 4.2, 1.15);
          // 喜庆立体醒狮头雕饰
          var lionHead = new T.Mesh(new T.SphereGeometry(1.15, 12, 10), new T.MeshLambertMaterial({ color: 0xe02820 }));
          lionHead.position.set(5.2, 7.1, -0.2);
          var lionMane = new T.Mesh(new T.TorusGeometry(1.18, 0.24, 8, 16), new T.MeshBasicMaterial({ color: 0xffe048 }));
          lionMane.position.set(5.2, 7.1, -0.1);
          unit.add(qlWall, qlTrim, archHole1, archHole2, signBox, lionHead, lionMane);

        } else if (i === 5) {
          // ===== 6. 西安：七层方塔大雁塔 + 红灯笼古城墙城楼 + 立体兵马俑武士雕像列阵 =====
          var pagodaMat = new T.MeshLambertMaterial({ color: 0xc28a58 });
          var eaveMat = new T.MeshLambertMaterial({ color: 0x8a5430 });
          var dyX = 5.8;
          // 大雁塔七层逐级收分方塔
          for (var t7 = 0; t7 < 7; t7++) {
            var tw = 5.4 - t7 * 0.52;
            var th = 1.22;
            var ty = 0.65 + t7 * 1.26;
            var tierBox = new T.Mesh(new T.BoxGeometry(tw, th, tw * 0.78), pagodaMat);
            tierBox.position.set(dyX, ty, -0.8);
            var tierEave = new T.Mesh(new T.BoxGeometry(tw + 0.62, 0.24, tw * 0.78 + 0.52), eaveMat);
            tierEave.position.set(dyX, ty + th * 0.5 + 0.08, -0.8);
            var winArch = new T.Mesh(new T.BoxGeometry(0.56, 0.68, tw * 0.78 + 0.08), new T.MeshBasicMaterial({ color: 0x3c1e10 }));
            winArch.position.set(dyX, ty, -0.8);
            unit.add(tierBox, tierEave, winArch);
          }
          var dyTop = new T.Mesh(new T.ConeGeometry(1.5, 1.5, 4), new T.MeshLambertMaterial({ color: 0xe6b848 }));
          dyTop.rotation.y = Math.PI / 4;
          dyTop.position.set(dyX, 10.1, -0.8);
          unit.add(dyTop);

          // 西安古城墙与宏伟红灯笼箭楼
          var xWallMat = new T.MeshLambertMaterial({ color: 0x6c605a });
          var xWall = new T.Mesh(new T.BoxGeometry(14.5, 3.6, 2.8), xWallMat);
          xWall.position.set(19.5, 1.8, -1.5);
          var xTower = new T.Mesh(new T.BoxGeometry(7.2, 2.8, 2.6), new T.MeshLambertMaterial({ color: 0x9c261e }));
          xTower.position.set(19.5, 4.9, -1.5);
          var xRoof = new T.Mesh(new T.ConeGeometry(5.6, 2.0, 4), new T.MeshLambertMaterial({ color: 0x3b3842 }));
          xRoof.rotation.y = Math.PI / 4;
          xRoof.scale.set(1.25, 1, 0.65);
          xRoof.position.set(19.5, 7.2, -1.5);
          unit.add(xWall, xTower, xRoof);

          // 红灯笼挂饰
          var xaRed = new T.MeshBasicMaterial({ color: 0xf4281c });
          for (var xl = 0; xl < 3; xl++) {
            var xLan = new T.Mesh(new T.SphereGeometry(0.36, 8, 8), xaRed);
            xLan.position.set(17.2 + xl * 2.3, 4.6, 0.05);
            unit.add(xLan);
          }

          // 立体兵马俑武士雕像列阵（4 尊整齐排列的陶土武士）
          var terraMat = new T.MeshLambertMaterial({ color: 0xb68b66 });
          var armorMat = new T.MeshLambertMaterial({ color: 0x7c563a });
          for (var wIdx = 0; wIdx < 4; wIdx++) {
            var wx = 14.0 + wIdx * 3.4;
            var wBody = new T.Mesh(new T.CylinderGeometry(0.52, 0.62, 2.0, 10), armorMat);
            wBody.position.set(wx, 1.0, 1.2);
            var wHead = new T.Mesh(new T.SphereGeometry(0.42, 10, 8), terraMat);
            wHead.position.set(wx, 2.35, 1.2);
            var wBun = new T.Mesh(new T.CylinderGeometry(0.14, 0.16, 0.28, 8), terraMat);
            wBun.position.set(wx + 0.14, 2.8, 1.2);
            unit.add(wBody, wHead, wBun);
          }

        } else if (i === 6) {
          // ===== 7. 哈尔滨：半透明晶莹冰蓝发光冰雪大世界城堡 + 绿色洋葱顶圣索菲亚教堂 =====
          var iceMat = new T.MeshPhongMaterial({
            color: 0x8ae8ff,
            emissive: 0x1c6ca8,
            shininess: 140,
            transparent: true,
            opacity: 0.86
          });
          var iceTipMat = new T.MeshBasicMaterial({ color: 0xe6fbff });
          var iceGlowMat = new T.MeshBasicMaterial({ color: 0x58e4ff });

          // 冰雪大世界水晶冰雕城堡
          var icBase = new T.Mesh(new T.BoxGeometry(9.6, 4.6, 3.2), iceMat);
          icBase.position.set(6.0, 2.3, -0.8);
          var icArch = new T.Mesh(new T.BoxGeometry(2.4, 2.8, 3.35), new T.MeshBasicMaterial({ color: 0x164274 }));
          icArch.position.set(6.0, 1.4, -0.8);
          unit.add(icBase, icArch);
          var spXs = [2.2, 4.6, 7.4, 9.8];
          var spHs = [7.4, 9.8, 9.8, 7.4];
          for (var si = 0; si < spXs.length; si++) {
            var colIce = new T.Mesh(new T.CylinderGeometry(0.68, 0.82, spHs[si], 8), iceMat);
            colIce.position.set(spXs[si], spHs[si] * 0.5, -0.8);
            var spireIce = new T.Mesh(new T.ConeGeometry(0.88, 2.2, 8), iceTipMat);
            spireIce.position.set(spXs[si], spHs[si] + 1.0, -0.8);
            unit.add(colIce, spireIce);
          }
          var iceCrown = new T.Mesh(new T.OctahedronGeometry(0.75), iceGlowMat);
          iceCrown.position.set(6.0, 11.4, -0.8);
          unit.add(iceCrown);

          // 圣索菲亚教堂（红砖教堂主体 + 醒目墨绿洋葱大穹顶 + 金色塔尖）
          var sfX = 19.6;
          var brickRed = new T.MeshLambertMaterial({ color: 0x9c382c });
          var onionGreen = new T.MeshPhongMaterial({ color: 0x1e6c4c, emissive: 0x082418, shininess: 80 });
          var sfGold = new T.MeshBasicMaterial({ color: 0xffe058 });

          var sfWall = new T.Mesh(new T.BoxGeometry(8.6, 4.6, 3.4), brickRed);
          sfWall.position.set(sfX, 2.3, -0.8);
          var sfDrum = new T.Mesh(new T.CylinderGeometry(1.75, 1.95, 2.4, 14), brickRed);
          sfDrum.position.set(sfX, 5.6, -0.8);
          var sfMainDome = new T.Mesh(new T.SphereGeometry(2.15, 16, 12), onionGreen);
          sfMainDome.scale.set(1, 1.15, 1);
          sfMainDome.position.set(sfX, 8.0, -0.8);
          var sfMainTip = new T.Mesh(new T.ConeGeometry(0.85, 2.1, 10), onionGreen);
          sfMainTip.position.set(sfX, 10.2, -0.8);
          var sfCross = new T.Mesh(new T.BoxGeometry(0.24, 1.1, 0.24), sfGold);
          sfCross.position.set(sfX, 11.4, -0.8);
          var sfCrossH = new T.Mesh(new T.BoxGeometry(0.76, 0.22, 0.22), sfGold);
          sfCrossH.position.set(sfX, 11.55, -0.8);

          var sideDomeL = new T.Mesh(new T.SphereGeometry(1.05, 12, 10), onionGreen);
          sideDomeL.position.set(sfX - 3.2, 5.6, -0.8);
          var sideDomeR = sideDomeL.clone(); sideDomeR.position.x = sfX + 3.2;
          unit.add(sfWall, sfDrum, sfMainDome, sfMainTip, sfCross, sfCrossH, sideDomeL, sideDomeR);

        } else {
          // ===== 8. 杭州：古铜八角雷峰塔 + 西湖断桥立体白色拱桥 + 碧水荷塘 =====
          var bronzeMat = new T.MeshPhongMaterial({ color: 0xb07638, emissive: 0x2a1806, shininess: 75 });
          var eaveGold = new T.MeshPhongMaterial({ color: 0xe6a83c, shininess: 90 });
          var lfX = 5.4;

          var lfBase = new T.Mesh(new T.CylinderGeometry(3.2, 3.6, 1.2, 8), new T.MeshLambertMaterial({ color: 0x7c7468 }));
          lfBase.position.set(lfX, 0.6, -0.8);
          unit.add(lfBase);
          for (var lt = 0; lt < 5; lt++) {
            var rad = 2.5 - lt * 0.28;
            var ly = 1.9 + lt * 1.55;
            var bodyL = new T.Mesh(new T.CylinderGeometry(rad * 0.85, rad * 0.92, 1.35, 8), bronzeMat);
            bodyL.position.set(lfX, ly, -0.8);
            var roofL = new T.Mesh(new T.ConeGeometry(rad * 1.38, 0.68, 8), eaveGold);
            roofL.position.set(lfX, ly + 0.85, -0.8);
            unit.add(bodyL, roofL);
          }
          var lfSpire = new T.Mesh(new T.CylinderGeometry(0.08, 0.2, 2.2, 8), new T.MeshBasicMaterial({ color: 0xffe468 }));
          lfSpire.position.set(lfX, 10.3, -0.8);
          unit.add(lfSpire);

          // 西湖断桥立体白色拱桥 + 碧水荷塘
          var brX = 18.8;
          var whiteStone = new T.MeshLambertMaterial({ color: 0xf2f4f0 });
          var lakeWater = new T.MeshBasicMaterial({ color: 0x269894 });
          var lake = new T.Mesh(new T.BoxGeometry(16.0, 0.3, 4.2), lakeWater);
          lake.position.set(brX, 0.15, 0.2);
          // 拱桥左坡、桥顶、右坡与圆拱洞
          var brL = new T.Mesh(new T.BoxGeometry(4.6, 1.2, 2.0), whiteStone);
          brL.position.set(brX - 3.8, 1.4, -0.4);
          brL.rotation.z = 0.26;
          var brR = new T.Mesh(new T.BoxGeometry(4.6, 1.2, 2.0), whiteStone);
          brR.position.set(brX + 3.8, 1.4, -0.4);
          brR.rotation.z = -0.26;
          var brMid = new T.Mesh(new T.BoxGeometry(4.8, 1.0, 2.0), whiteStone);
          brMid.position.set(brX, 2.4, -0.4);
          var brRail = new T.Mesh(new T.BoxGeometry(12.2, 0.42, 0.22), whiteStone);
          brRail.position.set(brX, 3.05, 0.55);
          // 碧水荷叶与粉色荷花点缀
          var bgLeafMat = new T.MeshLambertMaterial({ color: 0x2eb86c });
          var bgLotusMat = new T.MeshBasicMaterial({ color: 0xff88b4 });
          for (var hl = 0; hl < 4; hl++) {
            var lx = 12.6 + hl * 3.8;
            var pad = new T.Mesh(new T.CylinderGeometry(0.95, 0.95, 0.12, 12), bgLeafMat);
            pad.position.set(lx, 0.36, 1.3);
            var flw = new T.Mesh(new T.SphereGeometry(0.28, 8, 8), bgLotusMat);
            flw.position.set(lx + 0.15, 0.62, 1.3);
            unit.add(pad, flw);
          }
          unit.add(lake, brL, brR, brMid, brRail);
        }

        group.add(unit);
      }
      landmarkGroups.push(group);
    }

    return {
      groups: landmarkGroups,
      dynamic: dynamicRefs,
      span: SPAN
    };
  }

  global.MCT3D_MODELS = global.MWT3D_MODELS = {
    buildMario: buildMario,
    buildEnemyUnit: buildEnemyUnit,
    buildPiranhaUnit: buildPiranhaUnit,
    buildCollectibleUnit: buildCollectibleUnit,
    buildHotpotSpring: buildHotpotSpring,
    buildLotusPlatform: buildLotusPlatform,
    buildAllLandmarks: buildAllLandmarks
  };
})(typeof window !== "undefined" ? window : global);
