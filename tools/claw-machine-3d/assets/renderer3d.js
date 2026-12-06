(function (root) {
  'use strict';

  var DATA = root.CM_DATA;
  var B = DATA.BOUNDS;
  var T = root.THREE;

  var CABINET_THEMES = [
    {
      id: 'cream_mint',
      name: '奶油薄荷',
      darkUi: false,
      bgTop: '#ebe4f0', bgMid: '#e2e6f0', bgBot: '#cfd7e6',
      floor: '#d5dce8',
      cream: '#fbf6ef', base: '#8ed6be', accent: '#f6a6b8', trim: '#e6c27a',
      marqueeA: '#f49bb0', marqueeB: '#f8b4c4', marqueeC: '#8ed6be',
      backTop: '#fdf5f8', backBot: '#e8f7f1', dotColor: 'rgba(246,166,184,0.25)',
      btnHex: '#ff6b8b'
    },
    {
      id: 'starfall_emerald',
      name: '复古墨绿',
      darkUi: false,
      bgTop: '#e7e2ec', bgMid: '#dcdbe6', bgBot: '#cbd0de',
      floor: '#cfd4e0',
      cream: '#f5efe4', base: '#19544b', accent: '#123e38', trim: '#e2bc72',
      marqueeA: '#133d36', marqueeB: '#1d5c52', marqueeC: '#133d36',
      backTop: '#f5f2ea', backBot: '#e3ece8', dotColor: 'rgba(226,188,114,0.28)',
      btnHex: '#c84b31'
    },
    {
      id: 'sea_salt',
      name: '海盐晴空',
      darkUi: false,
      bgTop: '#e3eef8', bgMid: '#d8e8f5', bgBot: '#c6dcf0',
      floor: '#cddfed',
      cream: '#f9fbfe', base: '#7cb5d9', accent: '#f7c59f', trim: '#dce4ef',
      marqueeA: '#68a6cf', marqueeB: '#89c0e0', marqueeC: '#f7c59f',
      backTop: '#f2f8fd', backBot: '#e6f1fa', dotColor: 'rgba(124,181,217,0.28)',
      btnHex: '#4a90d9'
    },
    {
      id: 'taro_milk',
      name: '芋泥奶冻',
      darkUi: false,
      bgTop: '#ede6f7', bgMid: '#e5def2', bgBot: '#d6cce8',
      floor: '#d8cfe8',
      cream: '#fcf9ff', base: '#b59ee0', accent: '#f2b8d0', trim: '#e6bfa8',
      marqueeA: '#a387d6', marqueeB: '#bfa9e6', marqueeC: '#f2b8d0',
      backTop: '#f9f5ff', backBot: '#f0e8fb', dotColor: 'rgba(181,158,224,0.28)',
      btnHex: '#9b72cf'
    },
    {
      id: 'obsidian_gold',
      name: '暗夜黑金',
      darkUi: true,
      bgTop: '#1d2233', bgMid: '#171c2b', bgBot: '#111522',
      floor: '#1a2030',
      cream: '#2a3040', base: '#181c26', accent: '#30374a', trim: '#e8c06e',
      marqueeA: '#1b202e', marqueeB: '#283044', marqueeC: '#1b202e',
      backTop: '#242a3a', backBot: '#1a1f2c', dotColor: 'rgba(232,192,110,0.22)',
      btnHex: '#e0a538'
    }
  ];

  function linColor(hex) {
    var c = new T.Color(hex);
    if (typeof c.convertSRGBToLinear === 'function') c.convertSRGBToLinear();
    return c;
  }

  function makeCanvasTex(w, h, drawFn) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    var g = c.getContext('2d');
    drawFn(g, w, h);
    var tex = new T.CanvasTexture(c);
    if (T.sRGBEncoding !== undefined) tex.encoding = T.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  function roundRectPath(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  // 生成影棚级 IBL 环境反射贴图
  function buildStudioEnvMap(renderer) {
    if (!T.PMREMGenerator) return null;
    var pmrem = new T.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    var envScene = new T.Scene();
    envScene.background = linColor('#dce0eb');

    var topBox = new T.Mesh(
      new T.PlaneGeometry(16, 16),
      new T.MeshBasicMaterial({ color: linColor('#fffaf2'), side: T.DoubleSide })
    );
    topBox.position.set(0, 7, 0);
    topBox.rotation.x = Math.PI / 2;
    envScene.add(topBox);

    var leftPanel = new T.Mesh(
      new T.PlaneGeometry(14, 10),
      new T.MeshBasicMaterial({ color: linColor('#ffdbe6'), side: T.DoubleSide })
    );
    leftPanel.position.set(-8, 2, 2);
    leftPanel.rotation.y = Math.PI / 2;
    envScene.add(leftPanel);

    var rightPanel = new T.Mesh(
      new T.PlaneGeometry(14, 10),
      new T.MeshBasicMaterial({ color: linColor('#d4f5ec'), side: T.DoubleSide })
    );
    rightPanel.position.set(8, 2, 2);
    rightPanel.rotation.y = -Math.PI / 2;
    envScene.add(rightPanel);

    var frontStrip = new T.Mesh(
      new T.PlaneGeometry(3, 12),
      new T.MeshBasicMaterial({ color: linColor('#ffffff'), side: T.DoubleSide })
    );
    frontStrip.position.set(4, 3, 9);
    frontStrip.lookAt(0, 1, 0);
    envScene.add(frontStrip);

    var floor = new T.Mesh(
      new T.PlaneGeometry(24, 24),
      new T.MeshBasicMaterial({ color: linColor('#6c758a'), side: T.DoubleSide })
    );
    floor.position.set(0, -6, 0);
    floor.rotation.x = -Math.PI / 2;
    envScene.add(floor);

    var rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    return rt.texture;
  }

  // 程序化长绒毛质感纹理（微纤维凹凸 + 双层 Shell Fur Alpha）
  var sharedPlushCache = null;
  function getSharedPlushMaps() {
    if (sharedPlushCache) return sharedPlushCache;

    var bumpTex = makeCanvasTex(256, 256, function (g, w, h) {
      g.fillStyle = '#808080';
      g.fillRect(0, 0, w, h);
      for (var i = 0; i < 6500; i++) {
        var x = (i * 97) % w;
        var y = (i * 53 + Math.floor(i / 256) * 19) % h;
        var ang = ((i * 31) % 360) * Math.PI / 180;
        var len = 4 + (i % 5);
        var shade = 95 + (i % 90);
        g.strokeStyle = 'rgb(' + shade + ',' + shade + ',' + shade + ')';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        g.stroke();
      }
    });
    bumpTex.wrapS = T.RepeatWrapping;
    bumpTex.wrapT = T.RepeatWrapping;
    bumpTex.repeat.set(3, 3);

    function makeShellAlphaTex(density, dotR) {
      var tex = makeCanvasTex(256, 256, function (g, w, h) {
        g.clearRect(0, 0, w, h);
        for (var i = 0; i < density; i++) {
          var x = ((i * 173 + 29) % w);
          var y = ((i * 131 + 71) % h);
          var r = dotR * (0.7 + ((i * 17) % 10) * 0.06);
          g.fillStyle = 'rgba(255,255,255,0.92)';
          g.beginPath();
          g.arc(x, y, r, 0, Math.PI * 2);
          g.fill();
        }
      });
      tex.wrapS = T.RepeatWrapping;
      tex.wrapT = T.RepeatWrapping;
      tex.repeat.set(4, 4);
      return tex;
    }

    sharedPlushCache = {
      bumpTex: bumpTex,
      furShell1: makeShellAlphaTex(3400, 1.85),
      furShell2: makeShellAlphaTex(2100, 1.35)
    };
    return sharedPlushCache;
  }

  function makePlushBaseTexture(bodyHex, cheekHex, hasFace, shape) {
    return makeCanvasTex(256, 256, function (g, w, h) {
      g.fillStyle = bodyHex;
      g.fillRect(0, 0, w, h);

      for (var i = 0; i < 3600; i++) {
        var x = (i * 89) % w;
        var y = (i * 67 + Math.floor(i / 256) * 23) % h;
        var ang = ((i * 41) % 360) * Math.PI / 180;
        var len = 3 + (i % 5);
        g.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(90,60,50,0.09)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        g.stroke();
      }

      // 企鹅白色心形脸蛋面罩
      if (hasFace && shape === 'penguin') {
        g.fillStyle = '#fff8f0';
        g.beginPath();
        g.ellipse(w * 0.43, h * 0.56, 36, 40, -0.1, 0, Math.PI * 2);
        g.ellipse(w * 0.57, h * 0.56, 36, 40, 0.1, 0, Math.PI * 2);
        g.fill();
      }

      // 熊猫招牌黑眼圈
      if (hasFace && shape === 'panda') {
        g.fillStyle = '#262938';
        g.beginPath();
        g.ellipse(w * 0.40, h * 0.49, 17, 21, 0.22, 0, Math.PI * 2);
        g.ellipse(w * 0.60, h * 0.49, 17, 21, -0.22, 0, Math.PI * 2);
        g.fill();
      }

      // 柔软布偶中线缝合针脚
      g.strokeStyle = 'rgba(95, 70, 62, 0.16)';
      g.lineWidth = 1.5;
      g.setLineDash([4, 4]);
      g.beginPath();
      g.moveTo(w * 0.5, 8);
      g.lineTo(w * 0.5, h * 0.34);
      g.stroke();
      g.setLineDash([]);

      if (hasFace) {
        var cxL = w * 0.35;
        var cxR = w * 0.65;
        var cy = h * 0.58;
        for (var ci = 0; ci < 2; ci++) {
          var cx = ci === 0 ? cxL : cxR;
          var rg = g.createRadialGradient(cx, cy, 3, cx, cy, 26);
          rg.addColorStop(0, cheekHex || '#f69eb0');
          rg.addColorStop(1, 'rgba(246,158,176,0)');
          g.fillStyle = rg;
          g.globalAlpha = 0.72;
          g.beginPath();
          g.arc(cx, cy, 26, 0, Math.PI * 2);
          g.fill();
        }
        g.globalAlpha = 1;

        if (shape !== 'chick' && shape !== 'penguin') {
          g.fillStyle = '#4a3238';
          g.beginPath();
          g.ellipse(w * 0.5, h * 0.55, 6.5, 4.5, 0, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = '#4a3238';
          g.lineWidth = 3.2;
          g.lineCap = 'round';
          g.beginPath();
          g.arc(w * 0.5 - 7.5, h * 0.585, 7.5, 0.15 * Math.PI, 0.85 * Math.PI);
          g.stroke();
          g.beginPath();
          g.arc(w * 0.5 + 7.5, h * 0.585, 7.5, 0.15 * Math.PI, 0.85 * Math.PI);
          g.stroke();
        }
      }
    });
  }

  function makePlushGeo(radius, wSeg, hSeg, bumpAmp) {
    var geo = new T.SphereGeometry(radius, wSeg || 22, hSeg || 18);
    var pos = geo.attributes.position;
    var amp = bumpAmp || 0.048;
    for (var i = 0; i < pos.count; i++) {
      var vx = pos.getX(i);
      var vy = pos.getY(i);
      var vz = pos.getZ(i);
      var n = Math.sin(vx * 36) * Math.cos(vy * 34) * Math.sin(vz * 38) * 0.55
            + Math.sin((vx + vy) * 58) * Math.cos((vy - vz) * 54) * 0.45;
      var k = 1.0 + n * amp;
      pos.setXYZ(i, vx * k, vy * k, vz * k);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function addFurShells(parent, geo, baseHex, maps) {
    var tint1 = new T.Color(baseHex).lerp(new T.Color('#ffffff'), 0.12);
    var tint2 = new T.Color(baseHex).lerp(new T.Color('#ffffff'), 0.24);
    var tint3 = new T.Color(baseHex).lerp(new T.Color('#fffaf2'), 0.34);
    if (typeof tint1.convertSRGBToLinear === 'function') {
      tint1.convertSRGBToLinear();
      tint2.convertSRGBToLinear();
      tint3.convertSRGBToLinear();
    }

    var layers = [
      { tint: tint1, map: maps.furShell1, op: 0.82, sc: 1.045 },
      { tint: tint2, map: maps.furShell2, op: 0.62, sc: 1.095 },
      { tint: tint3, map: maps.furShell2, op: 0.38, sc: 1.145 }
    ];
    for (var i = 0; i < layers.length; i++) {
      var L = layers[i];
      var m = new T.MeshLambertMaterial({
        color: L.tint,
        alphaMap: L.map,
        transparent: true,
        opacity: L.op,
        alphaTest: 0.12,
        depthWrite: false
      });
      var sh = new T.Mesh(geo, m);
      sh.scale.set(L.sc, L.sc, L.sc);
      parent.add(sh);
    }
  }

  // 支持全部 24 款差异化外形毛绒公仔的统一 3D 构造器
  function createDollMesh(doll, faceCache) {
    var group = new T.Group();
    var maps = getSharedPlushMaps();
    var dollKey = doll.dollId || doll.id || 'pudding_bear';
    var sh = doll.shape || 'bear';

    if (!faceCache[dollKey + '_body']) {
      faceCache[dollKey + '_body'] = makePlushBaseTexture(doll.bodyColor, doll.cheekColor, false, sh);
      faceCache[dollKey + '_head'] = makePlushBaseTexture(doll.bodyColor, doll.cheekColor, true, sh);
      faceCache[dollKey + '_acc'] = makePlushBaseTexture(doll.accentColor, doll.cheekColor, false, sh);
    }

    var plushMat = new T.MeshStandardMaterial({
      map: faceCache[dollKey + '_body'],
      bumpMap: maps.bumpTex,
      bumpScale: 0.046,
      roughness: 0.98,
      metalness: 0.0
    });
    var headPlushMat = new T.MeshStandardMaterial({
      map: faceCache[dollKey + '_head'],
      bumpMap: maps.bumpTex,
      bumpScale: 0.038,
      roughness: 0.97,
      metalness: 0.0
    });
    var accPlushMat = new T.MeshStandardMaterial({
      map: faceCache[dollKey + '_acc'],
      bumpMap: maps.bumpTex,
      bumpScale: 0.042,
      roughness: 0.97,
      metalness: 0.0
    });
    var buttonEyeMat = new T.MeshPhysicalMaterial({
      color: linColor('#17141c'),
      roughness: 0.06,
      metalness: 0.05,
      clearcoat: 1.0
    });
    var eyeGlintMat = new T.MeshBasicMaterial({ color: linColor('#ffffff') });
    var goldMat = new T.MeshStandardMaterial({
      color: linColor('#f6c358'),
      metalness: 0.92,
      roughness: 0.18,
      emissive: linColor('#4d3300')
    });
    var orangeMat = new T.MeshStandardMaterial({ color: linColor('#ff8c24'), roughness: 0.52, metalness: 0.02 });
    var leafMat = new T.MeshStandardMaterial({ color: linColor('#4caf50'), roughness: 0.65 });

    var r = doll.r || doll.radius || 0.25;

    // 1. 身体造型（水母/章鱼/鲸鱼/海豹等带专属体态比例）
    var torsoGeo = makePlushGeo(r * 0.72, 22, 18, 0.055);
    var torsoWrap = new T.Group();
    if (sh === 'whale' || sh === 'seal' || sh === 'narwhal') {
      torsoWrap.scale.set(1.06, 0.84, 1.24);
    } else if (sh === 'octopus' || sh === 'jellyfish') {
      torsoWrap.scale.set(0.92, 0.76, 0.92);
    } else if (sh === 'capybara') {
      torsoWrap.scale.set(1.08, 0.92, 1.08);
    } else {
      torsoWrap.scale.set(1.02, 0.94, 0.96);
    }
    torsoWrap.position.y = -r * 0.32;
    var torso = new T.Mesh(torsoGeo, plushMat);
    torso.castShadow = true;
    torso.receiveShadow = true;
    torsoWrap.add(torso);
    addFurShells(torsoWrap, torsoGeo, doll.bodyColor, maps);
    group.add(torsoWrap);

    // 软萌拼接肚皮
    if (sh !== 'octopus' && sh !== 'jellyfish') {
      var belly = new T.Mesh(new T.SphereGeometry(r * 0.46, 14, 12), accPlushMat);
      belly.position.set(0, -r * 0.30, r * 0.34);
      group.add(belly);
    }

    // 四肢 / 鳍翅
    var pawGeo = new T.SphereGeometry(r * 0.25, 10, 10);
    if (sh === 'octopus') {
      // 8 只软萌卷卷触手
      for (var ti = 0; ti < 8; ti++) {
        var tang = (ti / 8) * Math.PI * 2;
        var tent = new T.Mesh(new T.SphereGeometry(r * 0.24, 10, 10), accPlushMat);
        tent.scale.set(1.0, 0.78, 1.35);
        tent.position.set(Math.cos(tang) * r * 0.64, -r * 0.62, Math.sin(tang) * r * 0.64);
        tent.rotation.y = -tang;
        group.add(tent);
      }
    } else if (sh === 'jellyfish') {
      // 垂坠丝带触须
      for (var ji = 0; ji < 6; ji++) {
        var jang = (ji / 6) * Math.PI * 2;
        var rib = new T.Mesh(new T.CylinderGeometry(r * 0.06, r * 0.04, r * 0.72, 8), accPlushMat);
        rib.position.set(Math.cos(jang) * r * 0.36, -r * 0.74, Math.sin(jang) * r * 0.36);
        group.add(rib);
      }
    } else if (sh === 'whale' || sh === 'seal' || sh === 'narwhal') {
      var finGeo = new T.SphereGeometry(r * 0.24, 10, 8);
      var finL = new T.Mesh(finGeo, plushMat);
      finL.scale.set(1.3, 0.45, 0.85);
      finL.position.set(-r * 0.74, -r * 0.34, r * 0.05);
      finL.rotation.z = -0.35;
      var finR = finL.clone(); finR.position.x = r * 0.74; finR.rotation.z = 0.35;
      var tail = new T.Mesh(new T.SphereGeometry(r * 0.28, 10, 8), accPlushMat);
      tail.scale.set(1.4, 0.4, 0.9);
      tail.position.set(0, -r * 0.26, -r * 0.88);
      tail.rotation.x = 0.35;
      group.add(finL, finR, tail);
    } else {
      var armMat = (sh === 'panda' || sh === 'penguin') ? accPlushMat : plushMat;
      var armL = new T.Mesh(pawGeo, armMat); armL.position.set(-r * 0.62, -r * 0.22, r * 0.18);
      var armR = armL.clone(); armR.position.x = r * 0.62;
      var footL = new T.Mesh(pawGeo, accPlushMat); footL.position.set(-r * 0.36, -r * 0.76, r * 0.18);
      var footR = footL.clone(); footR.position.x = r * 0.36;
      group.add(armL, armR, footL, footR);
    }

    // 2. 毛茸茸大头 + 立体玻璃纽扣眼
    var headGeo = makePlushGeo(r * 0.76, 24, 18, 0.046);
    var headWrap = new T.Group();
    headWrap.position.y = r * 0.42;
    if (sh === 'capybara') {
      headWrap.scale.set(1.06, 0.88, 1.12);
    } else if (sh === 'jellyfish') {
      headWrap.scale.set(1.14, 0.88, 1.14);
    }
    var head = new T.Mesh(headGeo, headPlushMat);
    head.rotation.y = -Math.PI / 2;
    head.castShadow = true;
    head.receiveShadow = true;
    headWrap.add(head);
    addFurShells(headWrap, headGeo, doll.bodyColor, maps);

    // 立体纽扣眼（青蛙改在头顶眼包上）
    if (sh !== 'frog') {
      for (var ei = 0; ei < 2; ei++) {
        var side = ei === 0 ? -1 : 1;
        var eye = new T.Mesh(new T.SphereGeometry(r * 0.105, 12, 10), buttonEyeMat);
        eye.position.set(side * r * 0.27, r * 0.04, r * 0.68);
        var glint = new T.Mesh(new T.SphereGeometry(r * 0.036, 8, 8), eyeGlintMat);
        glint.position.set(side * r * 0.27 - r * 0.03, r * 0.075, r * 0.765);
        headWrap.add(eye, glint);
      }
    }
    group.add(headWrap);

    // 3. 24 款公仔专属辨识度配饰与轮廓
    if (sh === 'bear' || sh === 'crown_bear' || sh === 'panda' || sh === 'donut_bear') {
      var earGeo = makePlushGeo(r * 0.27, 14, 12, 0.06);
      var earMat = (sh === 'panda') ? accPlushMat : plushMat;
      var earHex = (sh === 'panda') ? doll.accentColor : doll.bodyColor;
      var earL = new T.Mesh(earGeo, earMat); earL.position.set(-r * 0.56, r * 0.98, 0);
      var earR = earL.clone(); earR.position.x = r * 0.56;
      addFurShells(earL, earGeo, earHex, maps);
      addFurShells(earR, earGeo, earHex, maps);
      group.add(earL, earR);

      if (sh === 'crown_bear' || sh === 'donut_bear') {
        var crown = new T.Mesh(new T.CylinderGeometry(r * 0.34, r * 0.24, r * 0.30, 8), goldMat);
        crown.position.set(0, r * 1.26, 0);
        crown.castShadow = true;
        group.add(crown);
      }
      if (sh === 'donut_bear') {
        var donut = new T.Mesh(new T.TorusGeometry(r * 0.66, r * 0.19, 12, 24), accPlushMat);
        donut.rotation.x = Math.PI / 2;
        donut.position.set(0, -r * 0.08, 0);
        group.add(donut);
      }
    } else if (sh === 'bunny') {
      var bEarGeo = new T.CylinderGeometry(r * 0.14, r * 0.19, r * 0.94, 12);
      var bEarL = new T.Mesh(bEarGeo, accPlushMat);
      bEarL.position.set(-r * 0.64, r * 0.76, 0); bEarL.rotation.z = 0.42;
      var bEarR = bEarL.clone(); bEarR.position.x = r * 0.64; bEarR.rotation.z = -0.42;
      addFurShells(bEarL, bEarGeo, doll.accentColor, maps);
      addFurShells(bEarR, bEarGeo, doll.accentColor, maps);
      group.add(bEarL, bEarR);
    } else if (sh === 'dino') {
      for (var si = 0; si < 3; si++) {
        var spk = new T.Mesh(new T.ConeGeometry(r * 0.16, r * 0.30, 8), accPlushMat);
        spk.position.set(0, r * (1.14 - si * 0.28), -r * (0.18 + si * 0.22));
        spk.rotation.x = -0.55 - si * 0.35;
        group.add(spk);
      }
    } else if (sh === 'cat') {
      var cEarGeo = new T.ConeGeometry(r * 0.25, r * 0.42, 10);
      var cEarL = new T.Mesh(cEarGeo, accPlushMat); cEarL.position.set(-r * 0.50, r * 1.05, 0); cEarL.rotation.z = 0.24;
      var cEarR = cEarL.clone(); cEarR.position.x = r * 0.50; cEarR.rotation.z = -0.24;
      var bow = new T.Mesh(new T.TorusGeometry(r * 0.16, r * 0.06, 8, 14), accPlushMat);
      bow.position.set(r * 0.32, r * 1.06, r * 0.24);
      group.add(cEarL, cEarR, bow);
    } else if (sh === 'sheep' || sh === 'alpaca') {
      var puffGeo = new T.SphereGeometry(r * 0.25, 10, 10);
      for (var fi = 0; fi < 7; fi++) {
        var ang = (fi / 7) * Math.PI * 2;
        var puff = new T.Mesh(puffGeo, plushMat);
        puff.position.set(Math.cos(ang) * r * 0.56, r * 0.90, Math.sin(ang) * r * 0.42);
        addFurShells(puff, puffGeo, doll.bodyColor, maps);
        group.add(puff);
      }
      if (sh === 'alpaca') {
        var aEarL = new T.Mesh(new T.ConeGeometry(r * 0.16, r * 0.48, 10), accPlushMat);
        aEarL.position.set(-r * 0.42, r * 1.18, 0); aEarL.rotation.z = 0.18;
        var aEarR = aEarL.clone(); aEarR.position.x = r * 0.42; aEarR.rotation.z = -0.18;
        group.add(aEarL, aEarR);
      }
    } else if (sh === 'shiba' || sh === 'fox') {
      var fH = sh === 'fox' ? r * 0.56 : r * 0.38;
      var sEarL = new T.Mesh(new T.ConeGeometry(r * 0.22, fH, 10), sh === 'fox' ? accPlushMat : plushMat);
      sEarL.position.set(-r * 0.50, r * (sh === 'fox' ? 1.12 : 1.04), 0); sEarL.rotation.z = 0.26;
      var sEarR = sEarL.clone(); sEarR.position.x = r * 0.50; sEarR.rotation.z = -0.26;
      group.add(sEarL, sEarR);
      if (sh === 'fox') {
        var foxTail = new T.Mesh(makePlushGeo(r * 0.44, 14, 12, 0.06), plushMat);
        foxTail.scale.set(0.85, 1.25, 0.85);
        foxTail.position.set(0, -r * 0.22, -r * 0.86);
        foxTail.rotation.x = -0.45;
        group.add(foxTail);
      }
    } else if (sh === 'astro') {
      var helmet = new T.Mesh(
        new T.SphereGeometry(r * 0.94, 20, 16),
        new T.MeshPhysicalMaterial({
          color: linColor('#e0f2fe'),
          roughness: 0.06,
          metalness: 0.1,
          transparent: true,
          opacity: 0.28,
          clearcoat: 1.0
        })
      );
      helmet.position.y = r * 0.42;
      var ring = new T.Mesh(new T.TorusGeometry(r * 0.70, r * 0.07, 10, 24), accPlushMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = r * 0.02;
      group.add(helmet, ring);
    } else if (sh === 'frog') {
      for (var fe = 0; fe < 2; fe++) {
        var fSide = fe === 0 ? -1 : 1;
        var bulge = new T.Mesh(makePlushGeo(r * 0.28, 14, 12, 0.05), plushMat);
        bulge.position.set(fSide * r * 0.42, r * 1.04, r * 0.20);
        var fEye = new T.Mesh(new T.SphereGeometry(r * 0.13, 12, 10), buttonEyeMat);
        fEye.position.set(fSide * r * 0.42, r * 1.06, r * 0.44);
        var fGlint = new T.Mesh(new T.SphereGeometry(r * 0.045, 8, 8), eyeGlintMat);
        fGlint.position.set(fSide * r * 0.42 - r * 0.03, r * 1.10, r * 0.54);
        group.add(bulge, fEye, fGlint);
      }
    } else if (sh === 'chick') {
      var beak = new T.Mesh(new T.ConeGeometry(r * 0.18, r * 0.30, 8), orangeMat);
      beak.rotation.x = Math.PI / 2;
      beak.position.set(0, r * 0.34, r * 0.80);
      group.add(beak);
      for (var ci2 = -1; ci2 <= 1; ci2++) {
        var tuft = new T.Mesh(new T.ConeGeometry(r * 0.10, r * 0.28, 8), accPlushMat);
        tuft.position.set(ci2 * r * 0.16, r * 1.22, 0);
        tuft.rotation.z = -ci2 * 0.35;
        group.add(tuft);
      }
    } else if (sh === 'penguin') {
      var pBeak = new T.Mesh(new T.ConeGeometry(r * 0.19, r * 0.28, 8), orangeMat);
      pBeak.rotation.x = Math.PI / 2;
      pBeak.scale.set(1.2, 1, 0.6);
      pBeak.position.set(0, r * 0.34, r * 0.78);
      group.add(pBeak);
    } else if (sh === 'capybara') {
      // 小巧圆耳 + 头顶一颗网红小橘子与绿叶！
      var capEarL = new T.Mesh(new T.SphereGeometry(r * 0.17, 10, 10), plushMat);
      capEarL.position.set(-r * 0.56, r * 0.88, -r * 0.10);
      var capEarR = capEarL.clone(); capEarR.position.x = r * 0.56;
      var tangerine = new T.Mesh(new T.SphereGeometry(r * 0.28, 16, 12), orangeMat);
      tangerine.scale.set(1.12, 0.90, 1.12);
      tangerine.position.set(0, r * 1.26, r * 0.04);
      var leaf = new T.Mesh(new T.SphereGeometry(r * 0.11, 8, 8), leafMat);
      leaf.scale.set(1.5, 0.35, 0.8);
      leaf.position.set(r * 0.12, r * 1.50, r * 0.04);
      leaf.rotation.z = 0.4;
      group.add(capEarL, capEarR, tangerine, leaf);
    } else if (sh === 'whale') {
      var waterMat = new T.MeshPhysicalMaterial({
        color: linColor('#bae6fd'),
        roughness: 0.1,
        transparent: true,
        opacity: 0.75,
        clearcoat: 1.0
      });
      var spoutStem = new T.Mesh(new T.CylinderGeometry(r * 0.06, r * 0.10, r * 0.34, 10), waterMat);
      spoutStem.position.set(0, r * 1.24, 0);
      var dropL = new T.Mesh(new T.SphereGeometry(r * 0.13, 10, 8), waterMat);
      dropL.position.set(-r * 0.18, r * 1.38, 0);
      var dropR = dropL.clone(); dropR.position.x = r * 0.18;
      group.add(spoutStem, dropL, dropR);
    } else if (sh === 'axolotl') {
      // 珊瑚六角龙两侧各 3 根羽状外鳃
      for (var as = -1; as <= 1; as += 2) {
        for (var ag = 0; ag < 3; ag++) {
          var gill = new T.Mesh(new T.CylinderGeometry(r * 0.07, r * 0.09, r * 0.46, 8), accPlushMat);
          gill.position.set(as * r * 0.82, r * (0.64 - ag * 0.20), r * 0.05);
          gill.rotation.z = -as * (1.05 + ag * 0.24);
          group.add(gill);
        }
      }
    } else if (sh === 'narwhal') {
      var horn = new T.Mesh(new T.ConeGeometry(r * 0.13, r * 0.78, 12), goldMat);
      horn.position.set(0, r * 0.74, r * 0.76);
      horn.rotation.x = 1.05;
      group.add(horn);
    } else if (sh === 'jellyfish') {
      var capMat = new T.MeshPhysicalMaterial({
        color: linColor('#ede9fe'),
        roughness: 0.15,
        transparent: true,
        opacity: 0.55,
        clearcoat: 0.9
      });
      var frill = new T.Mesh(new T.TorusGeometry(r * 0.78, r * 0.14, 10, 24), capMat);
      frill.rotation.x = Math.PI / 2;
      frill.position.set(0, r * 0.16, 0);
      group.add(frill);
    } else if (sh === 'otter') {
      var oEarL = new T.Mesh(new T.SphereGeometry(r * 0.18, 10, 10), plushMat);
      oEarL.position.set(-r * 0.58, r * 0.88, 0);
      var oEarR = oEarL.clone(); oEarR.position.x = r * 0.58;
      var shell = new T.Mesh(new T.CylinderGeometry(r * 0.34, r * 0.20, r * 0.12, 7), goldMat);
      shell.rotation.x = Math.PI / 2;
      shell.position.set(0, -r * 0.26, r * 0.64);
      group.add(oEarL, oEarR, shell);
    } else if (sh === 'aurora_dragon') {
      var hornL = new T.Mesh(new T.ConeGeometry(r * 0.11, r * 0.42, 10), goldMat);
      hornL.position.set(-r * 0.34, r * 1.18, 0); hornL.rotation.z = 0.25;
      var hornR = hornL.clone(); hornR.position.x = r * 0.34; hornR.rotation.z = -0.25;
      var wingMat = new T.MeshPhysicalMaterial({
        color: linColor('#c4b5fd'),
        emissive: linColor('#4c1d95'),
        roughness: 0.12,
        transparent: true,
        opacity: 0.78,
        clearcoat: 1.0
      });
      var wingL = new T.Mesh(new T.ConeGeometry(r * 0.32, r * 0.76, 4), wingMat);
      wingL.scale.set(0.35, 1.0, 1.0);
      wingL.position.set(-r * 0.78, -r * 0.10, -r * 0.45);
      wingL.rotation.z = 0.95;
      wingL.rotation.y = 0.4;
      var wingR = wingL.clone();
      wingR.position.x = r * 0.78;
      wingR.rotation.z = -0.95;
      wingR.rotation.y = -0.4;
      group.add(hornL, hornR, wingL, wingR);
    }

    return group;
  }

  // 绘制背面品牌灯箱广告贴图（摸鱼解压实验室 Logo + 关注引导）
  function makeBackAdTexture(th) {
    return makeCanvasTex(512, 560, function (g, w, h) {
      var isDark = !!th.darkUi;
      var gr = g.createLinearGradient(0, 0, 0, h);
      if (isDark) {
        gr.addColorStop(0, '#22283a');
        gr.addColorStop(1, '#141926');
      } else {
        gr.addColorStop(0, '#fffcf8');
        gr.addColorStop(1, th.backBot || '#eaf5f0');
      }
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);

      // 边框装饰
      g.strokeStyle = th.trim || '#e6c27a';
      g.lineWidth = 14;
      roundRectPath(g, 18, 18, w - 36, h - 36, 30);
      g.stroke();

      g.strokeStyle = isDark ? 'rgba(232,192,110,0.35)' : 'rgba(230,194,122,0.45)';
      g.lineWidth = 3;
      roundRectPath(g, 34, 34, w - 68, h - 68, 22);
      g.stroke();

      // 顶部标签
      g.fillStyle = th.marqueeA || '#f49bb0';
      roundRectPath(g, 118, 56, 276, 42, 21);
      g.fill();
      g.fillStyle = '#ffffff';
      g.font = 'bold 21px -apple-system, "PingFang SC", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('官方原创 3D 小工具', w / 2, 77);

      // 居中品牌圆形徽章 Logo（几何星光 + 抓爪意象）
      var cx = w / 2;
      var cy = 192;
      var logoGrad = g.createLinearGradient(cx - 66, cy - 66, cx + 66, cy + 66);
      logoGrad.addColorStop(0, th.marqueeA || '#f49bb0');
      logoGrad.addColorStop(1, th.base || '#8ed6be');
      g.fillStyle = logoGrad;
      g.beginPath();
      g.arc(cx, cy, 66, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = th.trim || '#e6c27a';
      g.lineWidth = 6;
      g.stroke();

      // 徽章内高光字母印记
      g.fillStyle = '#ffffff';
      g.font = 'bold 34px -apple-system, "PingFang SC", sans-serif';
      g.fillText('MOYU', cx, cy - 10);
      g.font = 'bold 18px -apple-system, "PingFang SC", sans-serif';
      g.fillStyle = '#fff8eb';
      g.fillText('LAB 3D', cx, cy + 24);

      // 品牌主标题
      g.fillStyle = isDark ? '#f8fafc' : '#1e293b';
      g.font = 'bold 42px -apple-system, "PingFang SC", sans-serif';
      g.fillText('摸鱼解压实验室', w / 2, 306);

      // 副标卖点
      g.fillStyle = isDark ? '#cbd5e1' : '#475569';
      g.font = '600 22px -apple-system, "PingFang SC", sans-serif';
      g.fillText('小红书原创 3D 解压合集', w / 2, 352);
      g.font = '500 19px -apple-system, "PingFang SC", sans-serif';
      g.fillText('关注作者即刻解锁「甜品烘焙季」盲盒池', w / 2, 388);

      // 醒目可点击 CTA 胶囊按钮视觉
      var btnGrad = g.createLinearGradient(86, 424, 426, 492);
      btnGrad.addColorStop(0, th.btnHex || '#ff6b8b');
      btnGrad.addColorStop(1, th.marqueeA || '#e05378');
      g.fillStyle = btnGrad;
      roundRectPath(g, 84, 426, 344, 72, 36);
      g.fill();
      g.strokeStyle = '#fff7e6';
      g.lineWidth = 3;
      g.stroke();

      g.fillStyle = '#ffffff';
      g.font = 'bold 28px -apple-system, "PingFang SC", sans-serif';
      g.fillText('+ 点此关注作者主页', w / 2, 463);
    });
  }

  function createRenderer3D(canvas) {
    var renderer = new T.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    if (T.ACESFilmicToneMapping !== undefined) {
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.04;
    }
    if (T.sRGBEncoding !== undefined) {
      renderer.outputEncoding = T.sRGBEncoding;
    }

    var scene = new T.Scene();
    var bgTex = makeCanvasTex(256, 512, function (g, w, h) {
      var grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#ebe4f0');
      grad.addColorStop(0.55, '#e2e6f0');
      grad.addColorStop(1, '#cfd7e6');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    });
    scene.background = bgTex;

    var envTex = buildStudioEnvMap(renderer);
    if (envTex) scene.environment = envTex;

    var camera = new T.PerspectiveCamera(36, 393 / 852, 0.1, 60);

    var hemi = new T.HemisphereLight(linColor('#fffaf5'), linColor('#b8c4db'), 0.68);
    scene.add(hemi);

    var keyLight = new T.DirectionalLight(linColor('#fff6e8'), 1.05);
    keyLight.position.set(4.5, 9.5, 6.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 25;
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 5;
    keyLight.shadow.camera.bottom = -4;
    scene.add(keyLight);

    // 背面补光灯，让转到背面时广告灯箱与烤漆同样清晰通透
    var backLight = new T.DirectionalLight(linColor('#f5f7ff'), 0.55);
    backLight.position.set(-3.5, 5.5, -6.5);
    scene.add(backLight);

    var innerLed = new T.PointLight(linColor('#fff0dc'), 0.85, 7);
    innerLed.position.set(0, 2.35, 0.1);
    scene.add(innerLed);

    var shadowFloor = new T.Mesh(
      new T.CircleGeometry(4.2, 48),
      new T.MeshStandardMaterial({ color: linColor('#d5dce8'), roughness: 0.92, metalness: 0.0 })
    );
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.position.y = -1.62;
    shadowFloor.receiveShadow = true;
    scene.add(shadowFloor);

    // =====================================================
    // 精雕 3D 抓娃娃机本体
    // =====================================================
    var cabinet = new T.Group();
    scene.add(cabinet);

    var matCream = new T.MeshPhysicalMaterial({ color: linColor('#fbf6ef'), roughness: 0.24, metalness: 0.04, clearcoat: 0.72, clearcoatRoughness: 0.18 });
    var matMint = new T.MeshPhysicalMaterial({ color: linColor('#8ed6be'), roughness: 0.26, metalness: 0.05, clearcoat: 0.68, clearcoatRoughness: 0.20 });
    var matPink = new T.MeshPhysicalMaterial({ color: linColor('#f6a6b8'), roughness: 0.25, metalness: 0.05, clearcoat: 0.70, clearcoatRoughness: 0.18 });
    var matGold = new T.MeshStandardMaterial({ color: linColor('#e6c27a'), metalness: 0.92, roughness: 0.20 });
    var matChrome = new T.MeshStandardMaterial({ color: linColor('#e2e8f0'), metalness: 0.96, roughness: 0.12 });
    var matGlass = new T.MeshPhysicalMaterial({
      color: linColor('#ffffff'),
      roughness: 0.05,
      metalness: 0.08,
      transparent: true,
      opacity: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      depthWrite: false
    });

    // 1. 下部底座箱体
    var baseBox = new T.Mesh(new T.BoxGeometry(2.68, 1.56, 2.22), matMint);
    baseBox.position.set(0, -0.82, 0);
    baseBox.castShadow = true;
    baseBox.receiveShadow = true;
    cabinet.add(baseBox);

    var plinth = new T.Mesh(new T.BoxGeometry(2.74, 0.16, 2.28), matCream);
    plinth.position.set(0, -1.52, 0);
    var goldBeltBot = new T.Mesh(new T.BoxGeometry(2.72, 0.05, 2.26), matGold);
    goldBeltBot.position.set(0, -0.05, 0);
    var goldBeltMid = new T.Mesh(new T.BoxGeometry(2.72, 0.045, 2.26), matGold);
    goldBeltMid.position.set(0, -1.42, 0);
    cabinet.add(plinth, goldBeltBot, goldBeltMid);

    var frontPanel = new T.Mesh(new T.BoxGeometry(2.38, 0.96, 0.08), matCream);
    frontPanel.position.set(0, -0.88, 1.11);
    cabinet.add(frontPanel);

    var chuteDoor = new T.Mesh(
      new T.BoxGeometry(0.84, 0.56, 0.10),
      new T.MeshStandardMaterial({ color: linColor('#2b3245'), roughness: 0.5 })
    );
    chuteDoor.position.set(-0.68, -0.96, 1.12);
    var chuteFrame = new T.Mesh(new T.BoxGeometry(0.92, 0.64, 0.06), matGold);
    chuteFrame.position.set(-0.68, -0.96, 1.13);
    cabinet.add(chuteFrame, chuteDoor);

    var ventPanel = new T.Mesh(new T.BoxGeometry(0.96, 0.44, 0.08), matPink);
    ventPanel.position.set(0.56, -0.96, 1.13);
    cabinet.add(ventPanel);

    // 控制台 + 3D 摇杆与大按钮
    var deck = new T.Mesh(new T.BoxGeometry(2.68, 0.24, 0.54), matPink);
    deck.position.set(0, -0.18, 1.32);
    deck.castShadow = true;
    cabinet.add(deck);

    var deckTrim = new T.Mesh(new T.BoxGeometry(2.72, 0.05, 0.56), matGold);
    deckTrim.position.set(0, -0.06, 1.32);
    cabinet.add(deckTrim);

    var joyPivot = new T.Group();
    joyPivot.position.set(-0.56, -0.04, 1.34);
    var joyBase = new T.Mesh(new T.CylinderGeometry(0.14, 0.16, 0.06, 18), matGold);
    var joyShaft = new T.Mesh(new T.CylinderGeometry(0.028, 0.028, 0.22, 12), matChrome);
    joyShaft.position.y = 0.11;
    var joyBall = new T.Mesh(new T.SphereGeometry(0.095, 16, 14), matCream);
    joyBall.position.y = 0.24;
    joyPivot.add(joyBase, joyShaft, joyBall);
    cabinet.add(joyPivot);

    var btnBezel = new T.Mesh(new T.CylinderGeometry(0.16, 0.18, 0.06, 20), matGold);
    btnBezel.position.set(0.52, -0.04, 1.34);
    var btnCap = new T.Mesh(
      new T.CylinderGeometry(0.13, 0.13, 0.08, 20),
      new T.MeshPhysicalMaterial({ color: linColor('#ff6b8b'), emissive: linColor('#5c1226'), roughness: 0.15, clearcoat: 0.9 })
    );
    btnCap.position.set(0.52, 0.01, 1.34);
    cabinet.add(btnBezel, btnCap);

    // 2. 柜内底板与出货口
    var floorRight = new T.Mesh(new T.BoxGeometry(1.66, 0.08, 1.98), matCream);
    floorRight.position.set(0.42, -0.04, 0.0);
    floorRight.receiveShadow = true;
    var floorBackLeft = new T.Mesh(new T.BoxGeometry(0.84, 0.08, 1.24), matCream);
    floorBackLeft.position.set(-0.82, -0.04, -0.37);
    floorBackLeft.receiveShadow = true;
    cabinet.add(floorRight, floorBackLeft);

    var chuteWell = new T.Mesh(
      new T.BoxGeometry(0.76, 0.85, 0.72),
      new T.MeshStandardMaterial({ color: linColor('#1e2436'), roughness: 0.8 })
    );
    chuteWell.position.set(-0.79, -0.44, 0.61);
    cabinet.add(chuteWell);

    var acrylicMat = new T.MeshPhysicalMaterial({
      color: linColor('#fff0f5'),
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.38,
      clearcoat: 1.0
    });
    var divX = new T.Mesh(new T.BoxGeometry(0.04, B.dividerH, 0.74), acrylicMat);
    divX.position.set(B.chuteMaxX, B.dividerH * 0.5, 0.60);
    var divZ = new T.Mesh(new T.BoxGeometry(0.76, B.dividerH, 0.04), acrylicMat);
    divZ.position.set(-0.79, B.dividerH * 0.5, B.chuteMinZ);
    var divRimX = new T.Mesh(new T.BoxGeometry(0.05, 0.035, 0.75), matGold);
    divRimX.position.set(B.chuteMaxX, B.dividerH + 0.01, 0.60);
    var divRimZ = new T.Mesh(new T.BoxGeometry(0.77, 0.035, 0.05), matGold);
    divRimZ.position.set(-0.79, B.dividerH + 0.01, B.chuteMinZ);
    cabinet.add(divX, divZ, divRimX, divRimZ);

    // 3. 四根立柱 + 柜内波点背板 + 背面可点击品牌广告灯箱！
    var pillarCoords = [[-1.26, 1.04], [1.26, 1.04], [-1.26, -1.04], [1.26, -1.04]];
    var ledMat = new T.MeshBasicMaterial({ color: linColor('#fff7e6') });
    for (var pi = 0; pi < pillarCoords.length; pi++) {
      var px = pillarCoords[pi][0];
      var pz = pillarCoords[pi][1];
      var pil = new T.Mesh(new T.BoxGeometry(0.16, 2.66, 0.16), matCream);
      pil.position.set(px, 1.29, pz);
      pil.castShadow = true;
      cabinet.add(pil);

      var goldEdge = new T.Mesh(new T.BoxGeometry(0.04, 2.66, 0.04), matGold);
      goldEdge.position.set(px * 1.04, 1.29, pz * 1.04);
      cabinet.add(goldEdge);

      if (pz > 0) {
        var strip = new T.Mesh(new T.BoxGeometry(0.035, 2.45, 0.035), ledMat);
        strip.position.set(px * 0.92, 1.28, pz * 0.92);
        cabinet.add(strip);
      }
    }

    var backTex = makeCanvasTex(512, 512, function (g, w, h) {
      var gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#fdf5f8');
      gr.addColorStop(1, '#e8f7f1');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(246, 166, 184, 0.25)';
      for (var y = 32; y < h; y += 64) {
        for (var x = 32; x < w; x += 64) {
          g.beginPath();
          g.arc(x + ((y / 64) % 2) * 32, y, 7, 0, Math.PI * 2);
          g.fill();
        }
      }
    });
    var backWall = new T.Mesh(
      new T.BoxGeometry(2.54, 2.62, 0.08),
      new T.MeshStandardMaterial({ map: backTex, roughness: 0.65 })
    );
    backWall.position.set(0, 1.29, -1.04);
    backWall.receiveShadow = true;
    cabinet.add(backWall);

    // 背面嵌入式金属发光广告灯箱（朝向 -Z，旋转到机台背面一眼可见，可直接点击触发关注）
    var backAdFrame = new T.Mesh(new T.BoxGeometry(2.26, 2.42, 0.06), matGold);
    backAdFrame.position.set(0, 1.29, -1.10);
    var backAdTex = makeBackAdTexture(CABINET_THEMES[0]);
    var backAdPoster = new T.Mesh(
      new T.PlaneGeometry(2.14, 2.30),
      new T.MeshStandardMaterial({
        map: backAdTex,
        emissive: linColor('#262228'),
        emissiveMap: backAdTex,
        roughness: 0.26,
        metalness: 0.04
      })
    );
    backAdPoster.rotation.y = Math.PI;
    backAdPoster.position.set(0, 1.29, -1.135);
    cabinet.add(backAdFrame, backAdPoster);

    var glassFront = new T.Mesh(new T.PlaneGeometry(2.38, 2.52), matGlass);
    glassFront.position.set(0, 1.28, 1.06);
    var glassLeft = new T.Mesh(new T.PlaneGeometry(1.94, 2.52), matGlass);
    glassLeft.rotation.y = -Math.PI / 2;
    glassLeft.position.set(-1.28, 1.28, 0);
    var glassRight = new T.Mesh(new T.PlaneGeometry(1.94, 2.52), matGlass);
    glassRight.rotation.y = Math.PI / 2;
    glassRight.position.set(1.28, 1.28, 0);
    cabinet.add(glassFront, glassLeft, glassRight);

    // 4. 顶部全封闭立体顶盖 + 镶金天窗 + 拱形招牌顶冠 + 背面底部品牌铭牌
    var roof = new T.Mesh(new T.BoxGeometry(2.74, 0.26, 2.26), matCream);
    roof.position.set(0, 2.74, 0);
    roof.castShadow = true;
    var roofTrim = new T.Mesh(new T.BoxGeometry(2.78, 0.06, 2.30), matGold);
    roofTrim.position.set(0, 2.60, 0);
    var roofTopCap = new T.Mesh(new T.BoxGeometry(2.56, 0.14, 2.08), matPink);
    roofTopCap.position.set(0, 2.93, 0);
    var roofSkylightFrame = new T.Mesh(new T.BoxGeometry(2.12, 0.06, 1.56), matGold);
    roofSkylightFrame.position.set(0, 3.01, -0.06);
    var roofSkylightGlass = new T.Mesh(new T.BoxGeometry(1.94, 0.07, 1.38), matCream);
    roofSkylightGlass.position.set(0, 3.015, -0.06);
    var roofFinial = new T.Mesh(new T.SphereGeometry(0.11, 14, 12), matGold);
    roofFinial.position.set(0, 3.38, 0.96);

    var rearPanel = new T.Mesh(new T.BoxGeometry(2.26, 1.12, 0.08), matCream);
    rearPanel.position.set(0, -0.82, -1.12);
    var rearPlaqueTex = makeCanvasTex(512, 160, function (g, w, h) {
      g.fillStyle = '#1e293b';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#e6c27a';
      g.lineWidth = 8;
      g.strokeRect(8, 8, w - 16, h - 16);
      g.fillStyle = '#f6d794';
      g.font = 'bold 34px -apple-system, "PingFang SC", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('MOYU LAB · 摸鱼解压实验室', w / 2, 58);
      g.fillStyle = '#e2e8f0';
      g.font = '600 22px -apple-system, "PingFang SC", sans-serif';
      g.fillText('点上方灯箱关注主页 · 解锁隐藏甜品盲盒池', w / 2, 110);
    });
    var rearPlaque = new T.Mesh(
      new T.PlaneGeometry(1.94, 0.58),
      new T.MeshStandardMaterial({ map: rearPlaqueTex, roughness: 0.35 })
    );
    rearPlaque.rotation.y = Math.PI;
    rearPlaque.position.set(0, -0.82, -1.168);

    cabinet.add(roof, roofTrim, roofTopCap, roofSkylightFrame, roofSkylightGlass, roofFinial, rearPanel, rearPlaque);

    var marqueeTex = makeCanvasTex(512, 140, function (g, w, h) {
      var gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, '#f49bb0');
      gr.addColorStop(0.5, '#f8b4c4');
      gr.addColorStop(1, '#8ed6be');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#e6c27a';
      g.lineWidth = 10;
      g.strokeRect(8, 8, w - 16, h - 16);
      g.fillStyle = '#ffffff';
      g.font = 'bold 48px -apple-system, "PingFang SC", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('DREAM CLAW', w / 2, h / 2 - 14);
      g.font = 'bold 24px -apple-system, "PingFang SC", sans-serif';
      g.fillStyle = '#fff9f0';
      g.fillText('奶油星光娃娃机', w / 2, h / 2 + 34);
    });
    var marqueeBoard = new T.Mesh(
      new T.BoxGeometry(2.42, 0.54, 0.14),
      new T.MeshStandardMaterial({ map: marqueeTex, emissive: linColor('#3a252c'), emissiveMap: marqueeTex, roughness: 0.22 })
    );
    marqueeBoard.position.set(0, 3.04, 1.02);
    cabinet.add(marqueeBoard);

    var crownArch = new T.Mesh(new T.CylinderGeometry(1.18, 1.18, 0.10, 32, 1, false, 0, Math.PI), matGold);
    crownArch.rotation.z = Math.PI / 2;
    crownArch.rotation.y = Math.PI / 2;
    crownArch.scale.set(0.32, 1, 1);
    crownArch.position.set(0, 3.12, 0.96);
    cabinet.add(crownArch);

    // 5. 顶轨金属天车 + 精准对称 120 度三爪机械臂（彻底修复双爪重叠问题）
    var railBridge = new T.Mesh(new T.BoxGeometry(2.38, 0.08, 0.10), matChrome);
    railBridge.position.set(0, B.railY, 0);
    cabinet.add(railBridge);

    var carriage = new T.Mesh(new T.BoxGeometry(0.28, 0.14, 0.26), matGold);
    carriage.position.set(0, B.railY - 0.04, 0);
    cabinet.add(carriage);

    var cable = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 1.0, 8), matChrome);
    cabinet.add(cable);

    var clawHub = new T.Group();
    cabinet.add(clawHub);

    var hubMatNormal = matChrome;
    var hubMatPower = new T.MeshStandardMaterial({
      color: linColor('#ffd054'),
      metalness: 0.95,
      roughness: 0.14,
      emissive: linColor('#8a5a00')
    });

    var hubCore = new T.Mesh(new T.CylinderGeometry(0.11, 0.14, 0.22, 18), hubMatNormal);
    hubCore.castShadow = true;
    clawHub.add(hubCore);

    var powerAura = new T.Mesh(
      new T.TorusGeometry(0.26, 0.025, 10, 28),
      new T.MeshBasicMaterial({ color: linColor('#ffd86b'), transparent: true, opacity: 0.85 })
    );
    powerAura.rotation.x = Math.PI / 2;
    powerAura.position.y = -0.06;
    powerAura.visible = false;
    clawHub.add(powerAura);

    // 3 根严格 120 度均布弧形金属爪指（30° / 150° / 270°，配合 -Math.sin(ang) 对齐 Three.js 右手系 Y 轴旋转）
    var fingers = [];
    for (var fi = 0; fi < 3; fi++) {
      var fPivot = new T.Group();
      var ang = (fi / 3) * Math.PI * 2 + Math.PI / 6;
      fPivot.rotation.y = ang;
      fPivot.position.set(Math.cos(ang) * 0.10, -0.08, -Math.sin(ang) * 0.10);

      var upper = new T.Mesh(new T.CylinderGeometry(0.022, 0.026, 0.24, 10), hubMatNormal);
      upper.position.set(0.065, -0.095, 0);
      upper.rotation.z = 0.56;
      var lower = new T.Mesh(new T.CylinderGeometry(0.020, 0.015, 0.27, 10), hubMatNormal);
      lower.position.set(0.092, -0.30, 0);
      lower.rotation.z = -0.28;
      var tip = new T.Mesh(new T.SphereGeometry(0.030, 8, 8), matPink);
      tip.position.set(0.052, -0.43, 0);

      var armGroup = new T.Group();
      armGroup.add(upper, lower, tip);
      fPivot.add(armGroup);
      clawHub.add(fPivot);
      fingers.push({ arm: armGroup, upper: upper, lower: lower });
    }

    var aimRing = new T.Mesh(
      new T.RingGeometry(0.22, 0.28, 28),
      new T.MeshBasicMaterial({ color: linColor('#f26b8a'), transparent: true, opacity: 0.72, side: T.DoubleSide })
    );
    aimRing.rotation.x = -Math.PI / 2;
    aimRing.position.y = 0.015;
    cabinet.add(aimRing);

    var dollMeshes = {};
    var faceCache = {};
    var sparks = [];

    function spawnWinBurst(originX, originY, originZ) {
      var geo = new T.OctahedronGeometry(0.065, 0);
      var palette = ['#f6a6b8', '#8ed6be', '#ffd054', '#ffffff'];
      var ox = originX !== undefined ? originX : -0.75;
      var oy = originY !== undefined ? originY : 0.2;
      var oz = originZ !== undefined ? originZ : 0.65;
      for (var i = 0; i < 32; i++) {
        var ang = Math.random() * Math.PI * 2;
        var spd = 1.2 + Math.random() * 2.6;
        var pm = new T.Mesh(geo, new T.MeshBasicMaterial({ color: linColor(palette[i % palette.length]), transparent: true, opacity: 1 }));
        pm.position.set(ox, oy, oz);
        cabinet.add(pm);
        sparks.push({
          mesh: pm,
          vx: Math.cos(ang) * spd,
          vy: 1.8 + Math.random() * 2.8,
          vz: Math.sin(ang) * spd,
          life: 0.9 + Math.random() * 0.4,
          maxLife: 1.3
        });
      }
    }

    // 360° 自由环视 + 正/侧双视角 + 缩放
    var camState = {
      mode: 'front',
      targetAzimuth: 0.0,
      azimuth: 0.0,
      targetElevation: 0.18,
      elevation: 0.18,
      baseRadius: 11.4,
      targetRadius: 11.4,
      radius: 11.4
    };

    function computeBaseRadius(aspect) {
      var a = Math.max(0.42, Math.min(1.4, aspect || 0.46));
      return Math.max(8.2, Math.min(13.2, 5.85 / a));
    }

    function setCameraView(mode) {
      camState.mode = mode;
      camState.targetRadius = camState.baseRadius;
      if (mode === 'side') {
        camState.targetAzimuth = Math.PI * 0.46;
        camState.targetElevation = 0.15;
      } else if (mode === 'back') {
        camState.targetAzimuth = Math.PI;
        camState.targetElevation = 0.12;
      } else {
        camState.targetAzimuth = 0.0;
        camState.targetElevation = 0.18;
      }
    }

    function orbitBy(deltaX, deltaY) {
      camState.mode = 'orbit';
      camState.targetAzimuth -= deltaX * 0.008;
      camState.targetElevation = Math.max(-0.10, Math.min(0.96, camState.targetElevation + deltaY * 0.006));
    }

    function zoomBy(delta) {
      var minR = camState.baseRadius * 0.52;
      var maxR = camState.baseRadius * 1.48;
      camState.targetRadius = Math.max(minR, Math.min(maxR, camState.targetRadius + delta));
    }

    function isViewingBack() {
      var norm = ((camState.azimuth % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
      return Math.abs(norm) > 2.05;
    }

    // 3D 射线检测：点击背面广告灯箱或铭牌即可触发关注
    var raycaster = new T.Raycaster();
    var pickTargets = [backAdPoster, backAdFrame, rearPlaque];
    function pickBackAd(clientX, clientY) {
      if (!isViewingBack()) return false;
      var rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      var ndc = new T.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      var hits = raycaster.intersectObjects(pickTargets, false);
      return hits && hits.length > 0;
    }

    function resize(w, h) {
      var sw = Math.max(1, w || 393);
      var sh = Math.max(1, h || 852);
      renderer.setSize(sw, sh, false);
      camera.aspect = sw / sh;
      camera.updateProjectionMatrix();
      var nextBase = computeBaseRadius(camera.aspect);
      var ratio = camState.baseRadius > 0 ? (camState.targetRadius / camState.baseRadius) : 1;
      camState.baseRadius = nextBase;
      camState.targetRadius = nextBase * ratio;
      camState.radius = camState.targetRadius;
    }

    function render(state, dt) {
      var safeDt = Math.min(Math.max(dt || 0.016, 0), 0.05);

      for (var ei = 0; ei < state.events.length; ei++) {
        if (state.events[ei].type === 'win_doll') spawnWinBurst(-0.75, 0.2, 0.65);
        if (state.events[ei].type === 'gift_boost' || state.events[ei].type === 'series_switched') {
          spawnWinBurst(0, 1.35, 0.15);
        }
      }

      var alive = {};
      for (var i = 0; i < state.dolls.length; i++) {
        var d = state.dolls[i];
        if (d.won) continue;
        alive[d.uid] = true;
        var dm = dollMeshes[d.uid];
        if (!dm) {
          dm = createDollMesh(d, faceCache);
          cabinet.add(dm);
          dollMeshes[d.uid] = dm;
        }
        dm.position.set(d.x, d.y, d.z);
        dm.rotation.set(d.rx, d.ry, d.rz);
      }
      for (var oldId in dollMeshes) {
        if (!alive[oldId]) {
          cabinet.remove(dollMeshes[oldId]);
          delete dollMeshes[oldId];
        }
      }

      railBridge.position.z = state.clawZ;
      carriage.position.set(state.clawX, B.railY - 0.04, state.clawZ);

      var cableLen = Math.max(0.08, B.railY - state.clawY - 0.12);
      cable.scale.set(1, cableLen, 1);
      cable.position.set(state.clawX, B.railY - 0.06 - cableLen * 0.5, state.clawZ);

      clawHub.position.set(state.clawX, state.clawY, state.clawZ);
      clawHub.rotation.set(state.clawSwayZ, 0, -state.clawSwayX);

      var activeMat = state.powerClawActive ? hubMatPower : hubMatNormal;
      if (hubCore.material !== activeMat) {
        hubCore.material = activeMat;
        for (var k = 0; k < fingers.length; k++) {
          fingers[k].upper.material = activeMat;
          fingers[k].lower.material = activeMat;
        }
      }
      powerAura.visible = !!state.powerClawActive;
      if (powerAura.visible) {
        var ps = 1 + Math.sin(state.time * 7) * 0.10;
        powerAura.scale.set(ps, ps, 1);
      }

      // 三爪平滑开合，待机即呈现清晰三叉轮廓，绝不并拢成双爪
      var openRad = Math.max(0.06, (state.clawOpen - 0.16) * 0.92 + 0.14);
      for (var f = 0; f < fingers.length; f++) {
        fingers[f].arm.rotation.z = openRad;
      }

      aimRing.position.set(state.clawX, 0.02, state.clawZ);
      aimRing.visible = state.clawPhase === 'ready';
      if (aimRing.visible) {
        var as = 1 + Math.sin(state.time * 5) * 0.06;
        aimRing.scale.set(as, as, 1);
      }

      joyPivot.rotation.z = -state.joyX * 0.36;
      joyPivot.rotation.x = state.joyZ * 0.36;
      btnCap.position.y = state.dropPressed ? -0.02 : 0.01;

      var nextSparks = [];
      for (var si = 0; si < sparks.length; si++) {
        var sp = sparks[si];
        sp.life -= safeDt;
        if (sp.life <= 0) {
          cabinet.remove(sp.mesh);
          continue;
        }
        sp.mesh.position.x += sp.vx * safeDt;
        sp.mesh.position.y += sp.vy * safeDt;
        sp.mesh.position.z += sp.vz * safeDt;
        sp.vy -= 6.5 * safeDt;
        sp.mesh.rotation.x += safeDt * 7;
        sp.mesh.rotation.y += safeDt * 5;
        sp.mesh.material.opacity = sp.life / sp.maxLife;
        nextSparks.push(sp);
      }
      sparks = nextSparks;

      camState.azimuth += (camState.targetAzimuth - camState.azimuth) * Math.min(1, safeDt * 7);
      camState.elevation += (camState.targetElevation - camState.elevation) * Math.min(1, safeDt * 7);
      camState.radius += (camState.targetRadius - camState.radius) * Math.min(1, safeDt * 8);
      var r = camState.radius;
      var cx = Math.sin(camState.azimuth) * Math.cos(camState.elevation) * r;
      var cy = 0.78 + Math.sin(camState.elevation) * r;
      var cz = Math.cos(camState.azimuth) * Math.cos(camState.elevation) * r;
      camera.position.set(cx, cy, cz);
      camera.lookAt(0, 0.68, 0);

      renderer.render(scene, camera);
    }

    var themeIndex = 0;

    function applyTheme(idx) {
      themeIndex = ((idx || 0) % CABINET_THEMES.length + CABINET_THEMES.length) % CABINET_THEMES.length;
      var th = CABINET_THEMES[themeIndex];

      scene.background = makeCanvasTex(256, 512, function (g, w, h) {
        var grad = g.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, th.bgTop);
        grad.addColorStop(0.55, th.bgMid);
        grad.addColorStop(1, th.bgBot);
        g.fillStyle = grad;
        g.fillRect(0, 0, w, h);
      });
      shadowFloor.material.color.copy(linColor(th.floor));

      matCream.color.copy(linColor(th.cream));
      matMint.color.copy(linColor(th.base));
      matPink.color.copy(linColor(th.accent));
      matGold.color.copy(linColor(th.trim));
      btnCap.material.color.copy(linColor(th.btnHex));

      backWall.material.map = makeCanvasTex(512, 512, function (g, w, h) {
        var gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, th.backTop);
        gr.addColorStop(1, th.backBot);
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
        g.fillStyle = th.dotColor;
        for (var y = 32; y < h; y += 64) {
          for (var x = 32; x < w; x += 64) {
            g.beginPath();
            g.arc(x + ((y / 64) % 2) * 32, y, 7, 0, Math.PI * 2);
            g.fill();
          }
        }
      });
      backWall.material.needsUpdate = true;

      var newAd = makeBackAdTexture(th);
      backAdPoster.material.map = newAd;
      backAdPoster.material.emissiveMap = newAd;
      backAdPoster.material.needsUpdate = true;

      var newMarquee = makeCanvasTex(512, 140, function (g, w, h) {
        var gr = g.createLinearGradient(0, 0, w, 0);
        gr.addColorStop(0, th.marqueeA);
        gr.addColorStop(0.5, th.marqueeB);
        gr.addColorStop(1, th.marqueeC);
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
        g.strokeStyle = th.trim;
        g.lineWidth = 10;
        g.strokeRect(8, 8, w - 16, h - 16);
        g.fillStyle = '#ffffff';
        g.font = 'bold 48px -apple-system, "PingFang SC", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('DREAM CLAW', w / 2, h / 2 - 14);
        g.font = 'bold 24px -apple-system, "PingFang SC", sans-serif';
        g.fillStyle = '#fff9f0';
        g.fillText('奶油星光娃娃机', w / 2, h / 2 + 34);
      });
      marqueeBoard.material.map = newMarquee;
      marqueeBoard.material.emissiveMap = newMarquee;
      marqueeBoard.material.needsUpdate = true;

      return th;
    }

    return {
      resize: resize,
      render: render,
      setCameraView: setCameraView,
      orbitBy: orbitBy,
      zoomBy: zoomBy,
      applyTheme: applyTheme,
      pickBackAd: pickBackAd,
      isViewingBack: isViewingBack,
      spawnGiftBurst: function () { spawnWinBurst(0, 1.35, 0.15); },
      getThemes: function () { return CABINET_THEMES; },
      getThemeIndex: function () { return themeIndex; },
      getCameraMode: function () { return camState.mode; }
    };
  }

  // =====================================================
  // 单共享 WebGL 离屏快照 + 360 度 3D 盲盒检视台
  // （避免创建多个 WebGLContext 导致移动端黑屏）
  // =====================================================
  function createDollPreviewer() {
    var offCanvas = document.createElement('canvas');
    offCanvas.width = 240;
    offCanvas.height = 240;

    var prevRenderer = new T.WebGLRenderer({
      canvas: offCanvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true
    });
    prevRenderer.setPixelRatio(1);
    if (T.ACESFilmicToneMapping !== undefined) {
      prevRenderer.toneMapping = T.ACESFilmicToneMapping;
      prevRenderer.toneMappingExposure = 1.06;
    }
    if (T.sRGBEncoding !== undefined) {
      prevRenderer.outputEncoding = T.sRGBEncoding;
    }

    var pScene = new T.Scene();
    var pCam = new T.PerspectiveCamera(34, 1, 0.1, 20);
    pCam.position.set(0.32, 0.28, 1.82);
    pCam.lookAt(0, 0.06, 0);

    var pHemi = new T.HemisphereLight(linColor('#fffdf8'), linColor('#c7d2e8'), 0.85);
    var pKey = new T.DirectionalLight(linColor('#fff8ed'), 1.05);
    pKey.position.set(2.4, 3.6, 3.2);
    var pRim = new T.DirectionalLight(linColor('#ffdbe8'), 0.45);
    pRim.position.set(-2.5, 1.8, -2.2);
    pScene.add(pHemi, pKey, pRim);

    // 检视台旋转底座
    var pedestal = new T.Group();
    var pedTop = new T.Mesh(
      new T.CylinderGeometry(0.46, 0.52, 0.08, 32),
      new T.MeshStandardMaterial({ color: linColor('#fbf6ef'), roughness: 0.3, metalness: 0.08 })
    );
    var pedRim = new T.Mesh(
      new T.TorusGeometry(0.47, 0.022, 10, 36),
      new T.MeshStandardMaterial({ color: linColor('#e6c27a'), roughness: 0.22, metalness: 0.92 })
    );
    pedRim.rotation.x = Math.PI / 2;
    pedRim.position.y = 0.035;
    pedestal.add(pedTop, pedRim);
    pedestal.position.y = -0.34;
    pedestal.visible = false;
    pScene.add(pedestal);

    var dollHolder = new T.Group();
    pScene.add(dollHolder);

    var pFaceCache = {};
    var thumbUrlCache = {};
    var thumbCanvasCache = {};

    function setActiveMesh(dollId) {
      while (dollHolder.children.length > 0) {
        dollHolder.remove(dollHolder.children[0]);
      }
      var proto = DATA.DOLL_MAP[dollId] || DATA.DOLLS[0];
      var m = createDollMesh(proto, pFaceCache);
      dollHolder.add(m);
      return proto;
    }

    function renderThumb(dollId) {
      if (thumbCanvasCache[dollId]) return thumbCanvasCache[dollId];
      prevRenderer.setSize(192, 192, false);
      pCam.aspect = 1;
      pCam.updateProjectionMatrix();
      pCam.position.set(0.28, 0.26, 1.72);
      pCam.lookAt(0, 0.08, 0);

      pedestal.visible = false;
      setActiveMesh(dollId);
      dollHolder.rotation.set(0.06, -0.26, 0);
      dollHolder.position.set(0, 0.02, 0);
      prevRenderer.render(pScene, pCam);

      var snap = document.createElement('canvas');
      snap.width = 192;
      snap.height = 192;
      snap.getContext('2d').drawImage(offCanvas, 0, 0);
      thumbCanvasCache[dollId] = snap;
      thumbUrlCache[dollId] = snap.toDataURL('image/png');
      return snap;
    }

    function getThumbUrl(dollId) {
      if (!thumbUrlCache[dollId]) renderThumb(dollId);
      return thumbUrlCache[dollId];
    }

    function getThumbCanvas(dollId) {
      if (!thumbCanvasCache[dollId]) renderThumb(dollId);
      return thumbCanvasCache[dollId];
    }

    // 交互式 360 度检视台状态（通过 2D blit 将共享 WebGL 输出绘制到目标检视画布）
    var inspect = {
      active: false,
      targetCanvas: null,
      targetCtx: null,
      dollId: null,
      rotY: -0.35,
      rotX: 0.12,
      zoom: 1.85,
      dragging: false,
      rafId: null
    };

    function drawInspectFrame() {
      if (!inspect.active || !inspect.targetCanvas || !inspect.targetCtx) return;
      if (!inspect.dragging) inspect.rotY += 0.012;
      var w = inspect.targetCanvas.width || 300;
      var h = inspect.targetCanvas.height || 300;
      if (offCanvas.width !== w || offCanvas.height !== h) {
        prevRenderer.setSize(w, h, false);
        pCam.aspect = w / h;
        pCam.updateProjectionMatrix();
      }
      pCam.position.set(0, 0.24, inspect.zoom);
      pCam.lookAt(0, 0.05, 0);

      pedestal.visible = true;
      pedestal.rotation.y = inspect.rotY;
      dollHolder.rotation.set(inspect.rotX, inspect.rotY, 0);
      dollHolder.position.set(0, 0.02, 0);
      prevRenderer.render(pScene, pCam);

      inspect.targetCtx.clearRect(0, 0, w, h);
      inspect.targetCtx.drawImage(offCanvas, 0, 0, w, h);
      inspect.rafId = requestAnimationFrame(drawInspectFrame);
    }

    function startInspect(targetCanvas, dollId) {
      stopInspect();
      inspect.active = true;
      inspect.targetCanvas = targetCanvas;
      inspect.targetCtx = targetCanvas.getContext('2d');
      inspect.dollId = dollId;
      inspect.rotY = -0.32;
      inspect.rotX = 0.10;
      inspect.zoom = 1.88;
      inspect.dragging = false;
      setActiveMesh(dollId);
      drawInspectFrame();
    }

    function stopInspect() {
      inspect.active = false;
      if (inspect.rafId) {
        cancelAnimationFrame(inspect.rafId);
        inspect.rafId = null;
      }
    }

    function inspectDrag(dx, dy) {
      inspect.rotY += dx * 0.014;
      inspect.rotX = Math.max(-0.65, Math.min(0.85, inspect.rotX + dy * 0.011));
    }

    function inspectZoom(delta) {
      inspect.zoom = Math.max(1.20, Math.min(2.65, inspect.zoom + delta));
    }

    function setInspectDragging(v) {
      inspect.dragging = !!v;
    }

    return {
      getThumbUrl: getThumbUrl,
      getThumbCanvas: getThumbCanvas,
      startInspect: startInspect,
      stopInspect: stopInspect,
      inspectDrag: inspectDrag,
      inspectZoom: inspectZoom,
      setInspectDragging: setInspectDragging
    };
  }

  root.CM_RENDERER3D = {
    createRenderer3D: createRenderer3D,
    createDollPreviewer: createDollPreviewer
  };
})(typeof window !== 'undefined' ? window : globalThis);
