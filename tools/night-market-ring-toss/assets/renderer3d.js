(function (root) {
  'use strict';

  var DATA = root.RT_DATA;
  var T = root.THREE;

  function linColor(hex) {
    var c = new T.Color(hex);
    if (typeof c.convertSRGBToLinear === 'function') c.convertSRGBToLinear();
    return c;
  }

  function toWorld(x, z, y) {
    return {
      x: (x || 0) * 3.05,
      y: (y || 0) * 4.2,
      z: 3.05 - (z || 0) * 6.5
    };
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

  // 影棚级夜市暖光 IBL 环境反射（消除塑料感，让玻璃/陶瓷/金属/木纹/毛绒呈现真实质感反差）
  function buildNightMarketEnvMap(renderer) {
    if (!T.PMREMGenerator) return null;
    var pmrem = new T.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    var envScene = new T.Scene();
    envScene.background = linColor('#26324d');

    var warmOverhead = new T.Mesh(
      new T.PlaneGeometry(18, 18),
      new T.MeshBasicMaterial({ color: linColor('#ffeed2'), side: T.DoubleSide })
    );
    warmOverhead.position.set(0, 7.5, 0);
    warmOverhead.rotation.x = Math.PI / 2;
    envScene.add(warmOverhead);

    var lanternLeft = new T.Mesh(
      new T.PlaneGeometry(12, 8),
      new T.MeshBasicMaterial({ color: linColor('#ffc57a'), side: T.DoubleSide })
    );
    lanternLeft.position.set(-8, 3, -2);
    lanternLeft.rotation.y = Math.PI / 2;
    envScene.add(lanternLeft);

    var coolRight = new T.Mesh(
      new T.PlaneGeometry(12, 8),
      new T.MeshBasicMaterial({ color: linColor('#9bc5eb'), side: T.DoubleSide })
    );
    coolRight.position.set(8, 3, 2);
    coolRight.rotation.y = -Math.PI / 2;
    envScene.add(coolRight);

    var frontStrip = new T.Mesh(
      new T.PlaneGeometry(4, 10),
      new T.MeshBasicMaterial({ color: linColor('#fff7eb'), side: T.DoubleSide })
    );
    frontStrip.position.set(3, 4, 9);
    frontStrip.lookAt(0, 1, 0);
    envScene.add(frontStrip);

    var darkGround = new T.Mesh(
      new T.PlaneGeometry(24, 24),
      new T.MeshBasicMaterial({ color: linColor('#3a3330'), side: T.DoubleSide })
    );
    darkGround.position.set(0, -6, 0);
    darkGround.rotation.x = -Math.PI / 2;
    envScene.add(darkGround);

    var rt = pmrem.fromScene(envScene, 0.045);
    pmrem.dispose();
    return rt.texture;
  }

  // 共享毛绒/木纹/拉丝金属程序化凹凸与壳层绒毛贴图
  var sharedMaps = null;
  function getSharedMaps() {
    if (sharedMaps) return sharedMaps;

    var plushBump = makeCanvasTex(256, 256, function (g, w, h) {
      g.fillStyle = '#808080';
      g.fillRect(0, 0, w, h);
      for (var i = 0; i < 6000; i++) {
        var x = (i * 97) % w;
        var y = (i * 53 + Math.floor(i / 256) * 19) % h;
        var ang = ((i * 31) % 360) * Math.PI / 180;
        var len = 4 + (i % 5);
        var shade = 92 + (i % 92);
        g.strokeStyle = 'rgb(' + shade + ',' + shade + ',' + shade + ')';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        g.stroke();
      }
    });
    plushBump.wrapS = T.RepeatWrapping;
    plushBump.wrapT = T.RepeatWrapping;
    plushBump.repeat.set(3, 3);

    function makeShellAlpha(density, dotR) {
      var tex = makeCanvasTex(256, 256, function (g, w, h) {
        g.clearRect(0, 0, w, h);
        for (var i = 0; i < density; i++) {
          var x = (i * 173 + 29) % w;
          var y = (i * 131 + 71) % h;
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

    var woodBump = makeCanvasTex(256, 256, function (g, w, h) {
      g.fillStyle = '#808080';
      g.fillRect(0, 0, w, h);
      for (var y = 0; y < h; y += 3) {
        var v = 112 + Math.floor(Math.sin(y * 0.22) * 18 + ((y * 17) % 24));
        g.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
        g.fillRect(0, y, w, 2);
      }
      g.fillStyle = '#404040';
      for (var p = 0; p < h; p += 64) {
        g.fillRect(0, p, w, 2);
      }
    });
    woodBump.wrapS = T.RepeatWrapping;
    woodBump.wrapT = T.RepeatWrapping;
    woodBump.repeat.set(2, 3);

    var fabricBump = makeCanvasTex(128, 128, function (g, w, h) {
      g.fillStyle = '#808080';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(200,200,200,0.45)';
      g.lineWidth = 1;
      for (var i = 0; i < w; i += 4) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke();
        g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke();
      }
    });
    fabricBump.wrapS = T.RepeatWrapping;
    fabricBump.wrapT = T.RepeatWrapping;
    fabricBump.repeat.set(3, 3);

    sharedMaps = {
      plushBump: plushBump,
      furShell1: makeShellAlpha(3200, 1.85),
      furShell2: makeShellAlpha(1900, 1.35),
      woodBump: woodBump,
      fabricBump: fabricBump
    };
    return sharedMaps;
  }

  function makePlushGeo(radius, wSeg, hSeg, bumpAmp) {
    var geo = new T.SphereGeometry(radius, wSeg || 20, hSeg || 16);
    var pos = geo.attributes.position;
    var amp = bumpAmp || 0.048;
    for (var i = 0; i < pos.count; i++) {
      var vx = pos.getX(i);
      var vy = pos.getY(i);
      var vz = pos.getZ(i);
      var n = Math.sin(vx * 34) * Math.cos(vy * 32) * Math.sin(vz * 36) * 0.55
            + Math.sin((vx + vy) * 54) * Math.cos((vy - vz) * 50) * 0.45;
      var k = 1.0 + n * amp;
      pos.setXYZ(i, vx * k, vy * k, vz * k);
    }
    geo.computeVertexNormals();
    return geo;
  }

  function addFurShells(parent, geo, baseHex, maps) {
    var tint1 = new T.Color(baseHex).lerp(new T.Color('#ffffff'), 0.14);
    var tint2 = new T.Color(baseHex).lerp(new T.Color('#fffaf2'), 0.28);
    if (typeof tint1.convertSRGBToLinear === 'function') {
      tint1.convertSRGBToLinear();
      tint2.convertSRGBToLinear();
    }
    var layers = [
      { tint: tint1, map: maps.furShell1, op: 0.80, sc: 1.045 },
      { tint: tint2, map: maps.furShell2, op: 0.52, sc: 1.095 }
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

  function makePlushColorTex(baseHex) {
    return makeCanvasTex(256, 256, function (g, w, h) {
      g.fillStyle = baseHex;
      g.fillRect(0, 0, w, h);
      for (var i = 0; i < 3200; i++) {
        var x = (i * 89) % w;
        var y = (i * 67 + Math.floor(i / 256) * 23) % h;
        var ang = ((i * 41) % 360) * Math.PI / 180;
        var len = 3 + (i % 5);
        g.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(60,40,35,0.10)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        g.stroke();
      }
    });
  }

  function createSharedTextures() {
    var maps = getSharedMaps();

    function makeTableTex(baseHex, plankHex, grainCol, borderCol) {
      var tex = makeCanvasTex(512, 512, function (g, w, h) {
        g.fillStyle = baseHex;
        g.fillRect(0, 0, w, h);
        // 真实木板拼接与细密木纹/布纹质感
        for (var y = 0; y < h; y += 64) {
          g.fillStyle = (y / 64) % 2 === 0 ? baseHex : plankHex;
          g.fillRect(0, y, w, 64);
          g.fillStyle = 'rgba(25, 18, 12, 0.16)';
          g.fillRect(0, y, w, 2);
        }
        for (var i = 0; i < 2400; i++) {
          var rx = (i * 97) % w;
          var ry = (i * 137) % h;
          g.fillStyle = i % 2 === 0 ? grainCol : 'rgba(255,255,255,0.05)';
          g.fillRect(rx, ry, 18 + (i % 24), 1.5);
        }
        g.strokeStyle = borderCol;
        g.lineWidth = 3;
        g.strokeRect(8, 8, w - 16, h - 16);
      });
      tex.wrapS = T.RepeatWrapping;
      tex.wrapT = T.RepeatWrapping;
      tex.repeat.set(2, 3);
      return tex;
    }

    var porcelainTex = makeCanvasTex(256, 256, function (g, w, h) {
      g.fillStyle = '#f2f6fc';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#1b4999';
      g.fillRect(0, 22, w, 16);
      g.fillRect(0, 200, w, 18);
      g.strokeStyle = '#1b4999';
      g.lineWidth = 3;
      for (var x = 24; x < w; x += 48) {
        g.beginPath();
        g.arc(x, 120, 18, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#f2f6fc';
        g.beginPath();
        g.arc(x, 120, 8, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#1b4999';
        g.beginPath();
        g.arc(x, 120, 3, 0, Math.PI * 2);
        g.fill();
      }
    });

    var sodaLabelTex = makeCanvasTex(256, 128, function (g, w, h) {
      g.fillStyle = '#fef3c7';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#15803d';
      g.fillRect(0, 12, w, 14);
      g.fillRect(0, h - 26, w, 14);
      g.fillStyle = '#14532d';
      g.font = 'bold 34px -apple-system, "PingFang SC", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('青柠汽水', w / 2, h / 2);
    });

    var lanternTex = makeCanvasTex(128, 128, function (g, w, h) {
      var gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#c83e2b');
      gr.addColorStop(0.5, '#f59e42');
      gr.addColorStop(1, '#c83e2b');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(90, 24, 12, 0.35)';
      g.lineWidth = 2;
      for (var y = 12; y < h; y += 14) {
        g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
      }
    });

    var sparkTex = makeCanvasTex(64, 64, function (g, w, h) {
      var grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.4, 'rgba(255,210,110,0.85)');
      grad.addColorStop(1, 'rgba(255,130,40,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    });

    return {
      wood: makeTableTex('#b88b5a', '#ad8050', 'rgba(65, 40, 18, 0.14)', 'rgba(255, 244, 224, 0.22)'),
      mint: makeTableTex('#6ba08a', '#60947f', 'rgba(25, 55, 42, 0.12)', 'rgba(255, 255, 255, 0.20)'),
      lawn: makeTableTex('#4d8c65', '#447f5b', 'rgba(18, 52, 30, 0.16)', 'rgba(255, 255, 255, 0.18)'),
      slate: makeTableTex('#687a90', '#5e7085', 'rgba(24, 34, 48, 0.16)', 'rgba(255, 248, 230, 0.22)'),
      royal: makeTableTex('#31476e', '#2a3e61', 'rgba(14, 24, 42, 0.18)', 'rgba(245, 212, 138, 0.24)'),
      porcelainTex: porcelainTex,
      sodaLabelTex: sodaLabelTex,
      lanternTex: lanternTex,
      sparkTex: sparkTex,
      woodBump: maps.woodBump,
      fabricBump: maps.fabricBump
    };
  }

  function makeEpicCrownSprite() {
    var tex = makeCanvasTex(140, 56, function (g, w, h) {
      g.clearRect(0, 0, w, h);
      g.fillStyle = '#991b1b';
      g.beginPath();
      g.moveTo(20, 8);
      g.arcTo(w - 8, 8, w - 8, h - 8, 20);
      g.arcTo(w - 8, h - 8, 8, h - 8, 20);
      g.arcTo(8, h - 8, 8, 8, 20);
      g.arcTo(8, 8, w - 8, 8, 20);
      g.closePath();
      g.fill();
      g.strokeStyle = '#f5c85c';
      g.lineWidth = 4;
      g.stroke();
      g.fillStyle = '#ffffff';
      g.font = 'bold 26px -apple-system, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('镇摊大奖', w / 2, h / 2 + 1);
    });
    var mat = new T.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    var sp = new T.Sprite(mat);
    sp.scale.set(0.92, 0.36, 1);
    return sp;
  }

  // 高写实材质体系奖品构造器：毛绒/羽毛/透明玻璃/釉面瓷器/拉丝金属/实木分化
  function buildPrizeMesh(prize, textures) {
    var group = new T.Group();
    var maps = getSharedMaps();

    // 实木纹理圆底座（哑光胡桃木 + 凹凸木纹）
    var baseMat = new T.MeshStandardMaterial({
      color: linColor('#6f4a2e'),
      bumpMap: maps.woodBump,
      bumpScale: 0.02,
      roughness: 0.76,
      metalness: 0.02
    });
    var base = new T.Mesh(new T.CylinderGeometry(0.32, 0.36, 0.08, 22), baseMat);
    base.position.y = 0.04;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    var ringCol = prize.rarity === 'epic' ? '#f5b82e' : (prize.rarity === 'rare' ? '#38bdf8' : '#e2c496');
    var haloMat = new T.MeshBasicMaterial({
      color: linColor(ringCol),
      transparent: true,
      opacity: prize.rarity === 'epic' ? 0.85 : 0.30,
      side: T.DoubleSide
    });
    var halo = new T.Mesh(new T.RingGeometry(0.37, prize.rarity === 'epic' ? 0.50 : 0.43, 28), haloMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.015;
    group.add(halo);
    if (prize.rarity === 'epic') group.userData.epicHalo = halo;

    var bodyGroup = new T.Group();
    bodyGroup.position.y = 0.08;
    group.add(bodyGroup);
    group.userData.bodyGroup = bodyGroup;

    var col = linColor(prize.color);
    var acc = linColor(prize.accent);
    var shape = prize.shape;
    var tagY = 1.32;

    var buttonEyeMat = new T.MeshPhysicalMaterial({
      color: linColor('#15131a'),
      roughness: 0.05,
      metalness: 0.05,
      clearcoat: 1.0
    });
    var eyeGlintMat = new T.MeshBasicMaterial({ color: linColor('#ffffff') });

    function makePlushMat(hex) {
      return new T.MeshStandardMaterial({
        map: makePlushColorTex(hex),
        bumpMap: maps.plushBump,
        bumpScale: 0.045,
        roughness: 0.96,
        metalness: 0.0
      });
    }

    if (shape === 'tall_bottle') {
      // 真实透明绿玻璃汽水瓶 + 内部汽水液柱 + 复古纸标 + 金属瓶盖
      var pts = [
        new T.Vector2(0.0, 0.0), new T.Vector2(0.18, 0.0), new T.Vector2(0.19, 0.56),
        new T.Vector2(0.09, 0.80), new T.Vector2(0.085, 1.06), new T.Vector2(0.105, 1.08), new T.Vector2(0.0, 1.08)
      ];
      var liquid = new T.Mesh(
        new T.CylinderGeometry(0.155, 0.16, 0.62, 18),
        new T.MeshPhysicalMaterial({ color: linColor('#84cc16'), roughness: 0.12, transparent: true, opacity: 0.82 })
      );
      liquid.position.y = 0.34;
      var bottle = new T.Mesh(
        new T.LatheGeometry(pts, 22),
        new T.MeshPhysicalMaterial({
          color: col,
          roughness: 0.06,
          metalness: 0.05,
          transparent: true,
          opacity: 0.56,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04
        })
      );
      bottle.castShadow = true;
      var lbl = new T.Mesh(
        new T.CylinderGeometry(0.196, 0.196, 0.25, 22, 1, true),
        new T.MeshStandardMaterial({ map: textures.sodaLabelTex, roughness: 0.72 })
      );
      lbl.position.y = 0.32;
      var cap = new T.Mesh(
        new T.CylinderGeometry(0.10, 0.10, 0.06, 16),
        new T.MeshStandardMaterial({ color: linColor('#e2e8f0'), metalness: 0.90, roughness: 0.18 })
      );
      cap.position.y = 1.10;
      bodyGroup.add(liquid, bottle, lbl, cap);
    } else if (shape === 'tanghulu') {
      // 真实竹签 + 晶莹拉丝糖衣山楂串
      var stick = new T.Mesh(
        new T.CylinderGeometry(0.028, 0.030, 1.24, 10),
        new T.MeshStandardMaterial({ color: linColor('#dfc088'), bumpMap: maps.woodBump, bumpScale: 0.02, roughness: 0.82 })
      );
      stick.position.y = 0.62;
      stick.castShadow = true;
      bodyGroup.add(stick);
      var berryMat = new T.MeshPhysicalMaterial({
        color: linColor('#c81e2b'),
        roughness: 0.06,
        metalness: 0.05,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03
      });
      var sugarMat = new T.MeshStandardMaterial({ color: linColor('#fff7d6'), roughness: 0.35 });
      for (var bi = 0; bi < 4; bi++) {
        var berry = new T.Mesh(makePlushGeo(0.155, 16, 14, 0.025), berryMat);
        berry.position.y = 0.36 + bi * 0.25;
        berry.castShadow = true;
        bodyGroup.add(berry);
        var sesame = new T.Mesh(new T.SphereGeometry(0.022, 6, 6), sugarMat);
        sesame.position.set(0.12 * (bi % 2 ? 1 : -1), 0.38 + bi * 0.25, 0.10);
        bodyGroup.add(sesame);
      }
    } else if (shape === 'red_can') {
      // 烤漆马口铁大红罐 + 金属卷边盖
      var can = new T.Mesh(
        new T.CylinderGeometry(0.28, 0.28, 0.56, 24),
        new T.MeshPhysicalMaterial({ color: col, roughness: 0.22, metalness: 0.55, clearcoat: 0.6 })
      );
      can.position.y = 0.28;
      can.castShadow = true;
      var band = new T.Mesh(
        new T.CylinderGeometry(0.286, 0.286, 0.18, 24, 1, true),
        new T.MeshStandardMaterial({ color: linColor('#fff8eb'), roughness: 0.62 })
      );
      band.position.y = 0.28;
      var lid = new T.Mesh(
        new T.CylinderGeometry(0.26, 0.275, 0.05, 24),
        new T.MeshStandardMaterial({ color: linColor('#f5c85c'), metalness: 0.90, roughness: 0.18 })
      );
      lid.position.y = 0.57;
      bodyGroup.add(can, band, lid);
    } else if (shape === 'lollipop') {
      var lStick = new T.Mesh(new T.CylinderGeometry(0.030, 0.030, 0.86, 10), new T.MeshStandardMaterial({ color: linColor('#f5efe6'), roughness: 0.72 }));
      lStick.position.y = 0.43;
      bodyGroup.add(lStick);
      var disc = new T.Mesh(
        new T.CylinderGeometry(0.32, 0.32, 0.10, 24),
        new T.MeshPhysicalMaterial({ color: col, roughness: 0.10, clearcoat: 1.0, clearcoatRoughness: 0.05 })
      );
      disc.rotation.x = Math.PI / 2;
      disc.position.y = 0.92;
      disc.castShadow = true;
      var ring1 = new T.Mesh(new T.TorusGeometry(0.20, 0.042, 10, 24), new T.MeshPhysicalMaterial({ color: acc, roughness: 0.12, clearcoat: 1.0 }));
      ring1.position.set(0, 0.92, 0.036);
      var ring2 = new T.Mesh(new T.TorusGeometry(0.10, 0.034, 10, 20), new T.MeshPhysicalMaterial({ color: linColor('#fde047'), roughness: 0.12, clearcoat: 1.0 }));
      ring2.position.set(0, 0.92, 0.046);
      bodyGroup.add(disc, ring1, ring2);
    } else if (shape === 'lion_head') {
      // 毛绒刺绣醒狮迎春偶（三层壳层白绒毛 + 哑光绒布狮头 + 鎏金角）
      var lhMat = makePlushMat('#cc2424');
      var goldMat = new T.MeshStandardMaterial({ color: acc, metalness: 0.90, roughness: 0.18 });
      var furMat = makePlushMat('#faf6f0');
      var lHeadGeo = makePlushGeo(0.36, 20, 16, 0.045);
      var lHeadWrap = new T.Group();
      lHeadWrap.scale.set(1.06, 0.92, 0.88);
      lHeadWrap.position.y = 0.44;
      var lHead = new T.Mesh(lHeadGeo, lhMat);
      lHead.castShadow = true;
      lHeadWrap.add(lHead);
      addFurShells(lHeadWrap, lHeadGeo, '#cc2424', maps);

      var horn = new T.Mesh(new T.ConeGeometry(0.085, 0.28, 12), goldMat);
      horn.position.set(0, 0.86, 0.04);
      var puffGeo = makePlushGeo(0.12, 12, 10, 0.06);
      for (var pf = -2; pf <= 2; pf++) {
        var pTop = new T.Mesh(puffGeo, furMat);
        pTop.position.set(pf * 0.15, 0.72, 0.06);
        addFurShells(pTop, puffGeo, '#faf6f0', maps);
        bodyGroup.add(pTop);
      }
      var eyeW = new T.Mesh(new T.SphereGeometry(0.10, 14, 12), new T.MeshPhysicalMaterial({ color: linColor('#ffffff'), roughness: 0.1, clearcoat: 0.9 }));
      eyeW.position.set(-0.16, 0.50, 0.28);
      var eyeWR = eyeW.clone(); eyeWR.position.x = 0.16;
      var pupil = new T.Mesh(new T.SphereGeometry(0.055, 10, 10), buttonEyeMat);
      pupil.position.set(-0.16, 0.50, 0.36);
      var pupilR = pupil.clone(); pupilR.position.x = 0.16;
      var nose = new T.Mesh(new T.SphereGeometry(0.10, 12, 10), goldMat);
      nose.position.set(0, 0.34, 0.32);
      bodyGroup.add(lHeadWrap, horn, eyeW, eyeWR, pupil, pupilR, nose);
      tagY = 1.48;
    } else if (shape === 'duck') {
      // 毛绒软萌大黄鸭（哑光暖黄羊羔绒 + 双层毛边 + 玻璃纽扣眼）
      var dMat = makePlushMat('#f5c438');
      var bodyGeo = makePlushGeo(0.28, 18, 14, 0.05);
      var bodyWrap = new T.Group();
      bodyWrap.scale.set(1.05, 0.84, 1.22);
      bodyWrap.position.y = 0.23;
      var body = new T.Mesh(bodyGeo, dMat); body.castShadow = true;
      bodyWrap.add(body);
      addFurShells(bodyWrap, bodyGeo, '#f5c438', maps);

      var headGeo = makePlushGeo(0.20, 18, 14, 0.045);
      var headWrap = new T.Group();
      headWrap.position.set(0, 0.53, 0.08);
      var head = new T.Mesh(headGeo, dMat); head.castShadow = true;
      headWrap.add(head);
      addFurShells(headWrap, headGeo, '#f5c438', maps);

      var bill = new T.Mesh(new T.ConeGeometry(0.09, 0.17, 12), makePlushMat('#f26e29'));
      bill.rotation.x = Math.PI / 2;
      bill.position.set(0, 0.50, 0.29);
      for (var de = 0; de < 2; de++) {
        var s = de === 0 ? -1 : 1;
        var e = new T.Mesh(new T.SphereGeometry(0.036, 10, 8), buttonEyeMat);
        e.position.set(s * 0.085, 0.57, 0.23);
        var gl = new T.Mesh(new T.SphereGeometry(0.012, 6, 6), eyeGlintMat);
        gl.position.set(s * 0.085 - 0.01, 0.585, 0.262);
        bodyGroup.add(e, gl);
      }
      bodyGroup.add(bodyWrap, headWrap, bill);
    } else if (shape === 'bunny') {
      // 超软毛绒长耳玉兔（三层绒毛壳 + 丝带围巾 + 亮黑玻璃纽扣眼）
      var bnMat = makePlushMat('#fff3f5');
      var pkMat = makePlushMat('#f28ca8');
      var bnGeo = makePlushGeo(0.25, 18, 14, 0.052);
      var bnWrap = new T.Group();
      bnWrap.scale.set(1, 1.12, 0.95); bnWrap.position.y = 0.28;
      var bnBody = new T.Mesh(bnGeo, bnMat); bnBody.castShadow = true;
      bnWrap.add(bnBody);
      addFurShells(bnWrap, bnGeo, '#fff3f5', maps);

      var hdGeo = makePlushGeo(0.20, 18, 14, 0.048);
      var hdWrap = new T.Group(); hdWrap.position.y = 0.64;
      var bnHead = new T.Mesh(hdGeo, bnMat); bnHead.castShadow = true;
      hdWrap.add(bnHead);
      addFurShells(hdWrap, hdGeo, '#fff3f5', maps);

      var earGeo = new T.CylinderGeometry(0.052, 0.068, 0.50, 12);
      var earL = new T.Mesh(earGeo, pkMat);
      earL.position.set(-0.095, 1.02, 0); earL.rotation.z = 0.14; earL.castShadow = true;
      var earR = earL.clone(); earR.position.x = 0.095; earR.rotation.z = -0.14;
      addFurShells(earL, earGeo, '#f28ca8', maps);
      addFurShells(earR, earGeo, '#f28ca8', maps);

      var scarf = new T.Mesh(new T.TorusGeometry(0.16, 0.042, 10, 18), pkMat);
      scarf.rotation.x = Math.PI / 2; scarf.position.y = 0.48;
      for (var be = 0; be < 2; be++) {
        var bs = be === 0 ? -1 : 1;
        var bEye = new T.Mesh(new T.SphereGeometry(0.032, 10, 8), buttonEyeMat);
        bEye.position.set(bs * 0.08, 0.67, 0.18);
        var bGl = new T.Mesh(new T.SphereGeometry(0.011, 6, 6), eyeGlintMat);
        bGl.position.set(bs * 0.08 - 0.008, 0.682, 0.208);
        bodyGroup.add(bEye, bGl);
      }
      bodyGroup.add(bnWrap, hdWrap, earL, earR, scarf);
    } else if (shape === 'robot') {
      // 复古拉丝铁皮机器人（高金属度 + 烤漆 + 发光目镜）
      var rbMat = new T.MeshPhysicalMaterial({ color: col, roughness: 0.22, metalness: 0.78, clearcoat: 0.45 });
      var acMat = new T.MeshStandardMaterial({ color: acc, roughness: 0.20, metalness: 0.82 });
      var torso = new T.Mesh(new T.BoxGeometry(0.46, 0.48, 0.32), rbMat);
      torso.position.y = 0.34; torso.castShadow = true;
      var rHead = new T.Mesh(new T.BoxGeometry(0.36, 0.30, 0.30), rbMat);
      rHead.position.y = 0.76; rHead.castShadow = true;
      var visor = new T.Mesh(new T.BoxGeometry(0.28, 0.09, 0.04), new T.MeshStandardMaterial({ color: linColor('#fde047'), emissive: linColor('#ca8a04'), roughness: 0.12 }));
      visor.position.set(0, 0.78, 0.15);
      var armL = new T.Mesh(new T.BoxGeometry(0.11, 0.36, 0.11), acMat); armL.position.set(-0.32, 0.38, 0);
      var armR = armL.clone(); armR.position.x = 0.32;
      var ant = new T.Mesh(new T.CylinderGeometry(0.02, 0.02, 0.24, 8), acMat); ant.position.y = 1.02;
      bodyGroup.add(torso, rHead, visor, armL, armR, ant);
    } else if (shape === 'crab') {
      var crMat = new T.MeshPhysicalMaterial({ color: col, roughness: 0.26, metalness: 0.35, clearcoat: 0.55 });
      var shell = new T.Mesh(new T.SphereGeometry(0.28, 18, 14), crMat);
      shell.scale.set(1.3, 0.62, 0.95); shell.position.y = 0.22; shell.castShadow = true;
      var clawL = new T.Mesh(new T.SphereGeometry(0.13, 12, 10), crMat); clawL.position.set(-0.36, 0.42, 0.12);
      var clawR = clawL.clone(); clawR.position.x = 0.36;
      var key = new T.Mesh(new T.TorusGeometry(0.10, 0.025, 8, 16), new T.MeshStandardMaterial({ color: linColor('#f5b82e'), metalness: 0.92, roughness: 0.16 }));
      key.position.set(0, 0.46, -0.05);
      bodyGroup.add(shell, clawL, clawR, key);
      group.userData.spinKey = key;
    } else if (shape === 'cat') {
      // 釉面陶瓷招财猫（清透白瓷釉 + 红绒项圈 + 铜铃铛）
      var cMat = new T.MeshPhysicalMaterial({ color: linColor('#fff7eb'), roughness: 0.10, metalness: 0.02, clearcoat: 1.0, clearcoatRoughness: 0.05 });
      var cBody = new T.Mesh(new T.SphereGeometry(0.30, 20, 16), cMat);
      cBody.scale.set(1, 1.1, 0.95); cBody.position.y = 0.34; cBody.castShadow = true;
      var cHead = new T.Mesh(new T.SphereGeometry(0.25, 20, 16), cMat); cHead.position.y = 0.76; cHead.castShadow = true;
      var cEarMat = new T.MeshStandardMaterial({ color: col, bumpMap: maps.fabricBump, bumpScale: 0.02, roughness: 0.65 });
      var cEarL = new T.Mesh(new T.ConeGeometry(0.09, 0.22, 10), cEarMat); cEarL.position.set(-0.17, 0.99, 0); cEarL.rotation.z = 0.22;
      var cEarR = cEarL.clone(); cEarR.position.x = 0.17; cEarR.rotation.z = -0.22;
      var collar = new T.Mesh(new T.TorusGeometry(0.21, 0.04, 10, 20), cEarMat); collar.rotation.x = Math.PI / 2; collar.position.y = 0.55;
      var bell = new T.Mesh(new T.SphereGeometry(0.08, 14, 12), new T.MeshStandardMaterial({ color: linColor('#f5c85c'), metalness: 0.92, roughness: 0.16 }));
      bell.position.set(0, 0.50, 0.24);
      var paw = new T.Mesh(new T.CylinderGeometry(0.06, 0.07, 0.28, 12), cMat); paw.position.set(0.28, 0.72, 0.12); paw.rotation.z = -0.3;
      bodyGroup.add(cBody, cHead, cEarL, cEarR, collar, bell, paw);
      group.userData.wavePaw = paw;
      tagY = 1.44;
    } else if (shape === 'wine_jar') {
      // 青瓷釉面女儿红酒坛 + 粗糙红棉布封口 + 麻绳扎口
      var jPts = [
        new T.Vector2(0.0, 0.0), new T.Vector2(0.20, 0.0), new T.Vector2(0.32, 0.30),
        new T.Vector2(0.24, 0.56), new T.Vector2(0.14, 0.66), new T.Vector2(0.0, 0.66)
      ];
      var jar = new T.Mesh(new T.LatheGeometry(jPts, 22), new T.MeshPhysicalMaterial({ color: col, roughness: 0.12, metalness: 0.04, clearcoat: 0.92 }));
      jar.castShadow = true;
      var cloth = new T.Mesh(new T.CylinderGeometry(0.15, 0.20, 0.15, 16), new T.MeshStandardMaterial({ color: acc, bumpMap: maps.fabricBump, bumpScale: 0.03, roughness: 0.92 }));
      cloth.position.y = 0.68;
      var rope = new T.Mesh(new T.TorusGeometry(0.17, 0.02, 8, 18), new T.MeshStandardMaterial({ color: linColor('#d6b485'), roughness: 0.92 }));
      rope.rotation.x = Math.PI / 2; rope.position.y = 0.62;
      bodyGroup.add(jar, cloth, rope);
    } else if (shape === 'pinwheel') {
      var pwPole = new T.Mesh(new T.CylinderGeometry(0.028, 0.032, 1.02, 10), new T.MeshStandardMaterial({ color: linColor('#d9bc8c'), bumpMap: maps.woodBump, bumpScale: 0.02, roughness: 0.80 }));
      pwPole.position.y = 0.51;
      bodyGroup.add(pwPole);
      var wheel = new T.Group();
      wheel.position.set(0, 1.0, 0.06);
      var bCols = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6'];
      for (var wi = 0; wi < 4; wi++) {
        var blade = new T.Mesh(new T.BoxGeometry(0.34, 0.13, 0.022), new T.MeshPhysicalMaterial({ color: linColor(bCols[wi]), roughness: 0.25, clearcoat: 0.4 }));
        var wa = wi * Math.PI / 2;
        blade.position.set(Math.cos(wa) * 0.17, Math.sin(wa) * 0.17, 0);
        blade.rotation.z = wa;
        wheel.add(blade);
      }
      var hub = new T.Mesh(new T.SphereGeometry(0.06, 10, 10), new T.MeshStandardMaterial({ color: linColor('#f5c85c'), metalness: 0.85, roughness: 0.2 }));
      wheel.add(hub);
      bodyGroup.add(wheel);
      group.userData.spinWheel = wheel;
    } else if (shape === 'panda') {
      // 超软毛绒抱竹大熊猫（三层壳层白毛 + 绒面黑耳/黑眼圈 + 玻璃纽扣眼 + 翠竹）
      var wMat = makePlushMat('#fbfaf7');
      var blkMat = makePlushMat('#222633');
      var pbGeo = makePlushGeo(0.28, 18, 14, 0.052);
      var pbWrap = new T.Group(); pbWrap.position.y = 0.28;
      var pBod = new T.Mesh(pbGeo, wMat); pBod.castShadow = true;
      pbWrap.add(pBod);
      addFurShells(pbWrap, pbGeo, '#fbfaf7', maps);

      var phGeo = makePlushGeo(0.24, 18, 14, 0.048);
      var phWrap = new T.Group(); phWrap.position.y = 0.68;
      var pHd = new T.Mesh(phGeo, wMat); pHd.castShadow = true;
      phWrap.add(pHd);
      addFurShells(phWrap, phGeo, '#fbfaf7', maps);

      var peL = new T.Mesh(makePlushGeo(0.09, 12, 10, 0.05), blkMat); peL.position.set(-0.19, 0.88, 0);
      var peR = peL.clone(); peR.position.x = 0.19;
      var patchL = new T.Mesh(new T.SphereGeometry(0.068, 10, 10), blkMat); patchL.position.set(-0.09, 0.71, 0.195);
      var patchR = patchL.clone(); patchR.position.x = 0.09;
      for (var pe = 0; pe < 2; pe++) {
        var ps = pe === 0 ? -1 : 1;
        var pEye = new T.Mesh(new T.SphereGeometry(0.026, 8, 8), buttonEyeMat);
        pEye.position.set(ps * 0.09, 0.72, 0.248);
        var pGl = new T.Mesh(new T.SphereGeometry(0.009, 6, 6), eyeGlintMat);
        pGl.position.set(ps * 0.09 - 0.008, 0.73, 0.268);
        bodyGroup.add(pEye, pGl);
      }
      var bamboo = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 0.65, 10), new T.MeshStandardMaterial({ color: acc, bumpMap: maps.woodBump, bumpScale: 0.02, roughness: 0.55 }));
      bamboo.position.set(0.26, 0.42, 0.12); bamboo.rotation.z = -0.18;
      bodyGroup.add(pbWrap, phWrap, peL, peR, patchL, patchR, bamboo);
    } else if (shape === 'goose') {
      // 写实毛绒羽毛庙会大白鹅（暖白蓬松羽绒壳层 + 立体收拢翅膀 + 橙红扁嘴 + 红丝带 + 亮黑眼）
      var gMat = makePlushMat('#fbfaf5');
      var gbGeo = makePlushGeo(0.32, 22, 16, 0.052);
      var gBodyWrap = new T.Group();
      gBodyWrap.scale.set(1.0, 0.78, 1.32); gBodyWrap.position.y = 0.26;
      var gBody = new T.Mesh(gbGeo, gMat); gBody.castShadow = true;
      gBodyWrap.add(gBody);
      addFurShells(gBodyWrap, gbGeo, '#fbfaf5', maps);

      // 立体羽毛翅膀与翘尾
      var wingGeo = makePlushGeo(0.22, 14, 12, 0.05);
      var wL = new T.Mesh(wingGeo, gMat); wL.scale.set(0.38, 0.82, 1.38); wL.position.set(-0.29, 0.28, -0.04);
      var wR = wL.clone(); wR.position.x = 0.29;
      bodyGroup.add(gBodyWrap, wL, wR);

      var neckPivot = new T.Group(); neckPivot.position.set(0, 0.38, 0.18); bodyGroup.add(neckPivot);
      group.userData.gooseNeck = neckPivot;
      var neck = new T.Mesh(new T.CylinderGeometry(0.10, 0.135, 0.78, 16), gMat); neck.position.y = 0.39; neck.castShadow = true;
      var ghGeo = makePlushGeo(0.18, 18, 14, 0.045);
      var ghWrap = new T.Group(); ghWrap.position.y = 0.82;
      var gHead = new T.Mesh(ghGeo, gMat); gHead.castShadow = true;
      ghWrap.add(gHead);
      addFurShells(ghWrap, ghGeo, '#fbfaf5', maps);

      var gBeak = new T.Mesh(new T.ConeGeometry(0.088, 0.24, 12), new T.MeshStandardMaterial({ color: acc, roughness: 0.45 }));
      gBeak.rotation.x = Math.PI / 2; gBeak.scale.set(1.1, 1.0, 0.65); gBeak.position.set(0, 0.80, 0.24);
      for (var ge = 0; ge < 2; ge++) {
        var gs = ge === 0 ? -1 : 1;
        var gEye = new T.Mesh(new T.SphereGeometry(0.032, 10, 8), buttonEyeMat);
        gEye.position.set(gs * 0.082, 0.86, 0.145);
        var gGl = new T.Mesh(new T.SphereGeometry(0.011, 6, 6), eyeGlintMat);
        gGl.position.set(gs * 0.082 - 0.008, 0.872, 0.172);
        neckPivot.add(gEye, gGl);
      }
      var gRibbon = new T.Mesh(new T.TorusGeometry(0.14, 0.036, 8, 18), new T.MeshStandardMaterial({ color: linColor('#c81e2b'), bumpMap: maps.fabricBump, bumpScale: 0.02, roughness: 0.78 }));
      gRibbon.rotation.x = Math.PI / 2; gRibbon.position.y = 0.14;
      neckPivot.add(neck, ghWrap, gBeak, gRibbon);
      tagY = 1.62;
    } else if (shape === 'vase') {
      var vPts = [
        new T.Vector2(0.0, 0.0), new T.Vector2(0.18, 0.0), new T.Vector2(0.28, 0.36),
        new T.Vector2(0.12, 0.68), new T.Vector2(0.11, 0.96), new T.Vector2(0.16, 1.06), new T.Vector2(0.0, 1.06)
      ];
      var vase = new T.Mesh(
        new T.LatheGeometry(vPts, 24),
        new T.MeshPhysicalMaterial({ map: textures.porcelainTex, roughness: 0.08, metalness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.04 })
      );
      vase.castShadow = true;
      bodyGroup.add(vase);
    } else if (shape === 'gourd') {
      var gdMat = new T.MeshPhysicalMaterial({ color: col, roughness: 0.10, metalness: 0.05, clearcoat: 0.95, emissive: linColor('#04291c') });
      var gBot = new T.Mesh(new T.SphereGeometry(0.26, 18, 14), gdMat); gBot.position.y = 0.26; gBot.castShadow = true;
      var gTop = new T.Mesh(new T.SphereGeometry(0.18, 16, 12), gdMat); gTop.position.y = 0.64; gTop.castShadow = true;
      var tie = new T.Mesh(new T.TorusGeometry(0.16, 0.032, 8, 16), new T.MeshStandardMaterial({ color: acc, bumpMap: maps.fabricBump, roughness: 0.78 }));
      tie.rotation.x = Math.PI / 2; tie.position.y = 0.48;
      bodyGroup.add(gBot, gTop, tie);
    } else if (shape === 'drum') {
      var dPole = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 0.62, 10), new T.MeshStandardMaterial({ color: linColor('#8b5a2b'), bumpMap: maps.woodBump, bumpScale: 0.02, roughness: 0.78 }));
      dPole.position.y = 0.31;
      var dBody = new T.Mesh(new T.CylinderGeometry(0.26, 0.26, 0.14, 22), new T.MeshPhysicalMaterial({ color: col, roughness: 0.25, clearcoat: 0.55 }));
      dBody.rotation.x = Math.PI / 2; dBody.position.y = 0.72; dBody.castShadow = true;
      var dFace = new T.Mesh(new T.CylinderGeometry(0.22, 0.22, 0.155, 22), new T.MeshStandardMaterial({ color: acc, bumpMap: maps.fabricBump, bumpScale: 0.015, roughness: 0.85 }));
      dFace.rotation.x = Math.PI / 2; dFace.position.y = 0.72;
      bodyGroup.add(dPole, dBody, dFace);
    } else if (shape === 'gift_box') {
      var box = new T.Mesh(new T.BoxGeometry(0.54, 0.52, 0.54), new T.MeshStandardMaterial({ color: col, bumpMap: maps.fabricBump, bumpScale: 0.015, roughness: 0.68 }));
      box.position.y = 0.26; box.castShadow = true;
      var ribMat = new T.MeshStandardMaterial({ color: acc, metalness: 0.86, roughness: 0.20 });
      var rib1 = new T.Mesh(new T.BoxGeometry(0.56, 0.54, 0.10), ribMat); rib1.position.y = 0.26;
      var rib2 = new T.Mesh(new T.BoxGeometry(0.10, 0.54, 0.56), ribMat); rib2.position.y = 0.26;
      var bowTop = new T.Mesh(new T.TorusGeometry(0.12, 0.04, 10, 18), ribMat); bowTop.position.y = 0.58;
      bodyGroup.add(box, rib1, rib2, bowTop);
    } else if (shape === 'ingot_pile') {
      var basin = new T.Mesh(new T.CylinderGeometry(0.36, 0.24, 0.32, 20), new T.MeshPhysicalMaterial({ color: linColor('#9e1b1b'), roughness: 0.22, metalness: 0.15, clearcoat: 0.8 }));
      basin.position.y = 0.16; basin.castShadow = true;
      var gM = new T.MeshStandardMaterial({ color: col, metalness: 0.94, roughness: 0.14, emissive: linColor('#4d3000') });
      var ing1 = new T.Mesh(new T.SphereGeometry(0.22, 16, 12), gM); ing1.scale.set(1.4, 0.7, 0.85); ing1.position.set(0, 0.42, 0); ing1.castShadow = true;
      var ing2 = new T.Mesh(new T.SphereGeometry(0.14, 14, 10), gM); ing2.position.set(0, 0.58, 0);
      bodyGroup.add(basin, ing1, ing2);
      tagY = 1.24;
    } else {
      var hh = new T.Mesh(new T.BoxGeometry(0.52, 0.80, 0.16), new T.MeshPhysicalMaterial({ color: col, roughness: 0.26, metalness: 0.25, clearcoat: 0.45 }));
      hh.position.y = 0.42; hh.castShadow = true;
      var scr = new T.Mesh(new T.BoxGeometry(0.38, 0.30, 0.03), new T.MeshPhysicalMaterial({ color: linColor('#4ade80'), emissive: linColor('#15803d'), roughness: 0.06, clearcoat: 1.0 }));
      scr.position.set(0, 0.56, 0.08);
      var btnA = new T.Mesh(new T.CylinderGeometry(0.055, 0.055, 0.04, 12), new T.MeshStandardMaterial({ color: acc, roughness: 0.35 }));
      btnA.rotation.x = Math.PI / 2; btnA.position.set(0.13, 0.24, 0.09);
      bodyGroup.add(hh, scr, btnA);
      tagY = 1.28;
    }

    if (prize.rarity === 'epic') {
      var crown = makeEpicCrownSprite();
      crown.position.set(0, tagY, 0);
      group.add(crown);
    }

    return group;
  }

  function createRingMesh(colorHex, isGold) {
    var r = isGold ? 0.42 : 0.33;
    var tube = isGold ? 0.064 : 0.054;
    var geo = new T.TorusGeometry(r, tube, 14, 34);
    var mat = new T.MeshPhysicalMaterial({
      color: linColor(colorHex || '#ff3b4e'),
      roughness: isGold ? 0.14 : 0.28,
      metalness: isGold ? 0.92 : 0.06,
      clearcoat: isGold ? 0.8 : 0.35,
      emissive: isGold ? linColor('#5c3800') : linColor('#0c0205')
    });
    var mesh = new T.Mesh(geo, mat);
    mesh.castShadow = true;
    return mesh;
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
      renderer.toneMappingExposure = 0.98;
    }
    if (T.sRGBEncoding !== undefined) {
      renderer.outputEncoding = T.sRGBEncoding;
    }

    var scene = new T.Scene();
    scene.background = linColor('#2b466b');
    scene.fog = new T.FogExp2(linColor('#2b466b'), 0.020);

    var envTex = buildNightMarketEnvMap(renderer);
    if (envTex) scene.environment = envTex;

    var camera = new T.PerspectiveCamera(40, 393 / 852, 0.1, 80);
    var textures = createSharedTextures();

    // 真实夜市暖光主灯 + 月光冷补光
    var hemi = new T.HemisphereLight(linColor('#fff8ed'), linColor('#6c82a8'), 0.65);
    scene.add(hemi);

    var keyLight = new T.DirectionalLight(linColor('#fff3dc'), 1.05);
    keyLight.position.set(3.8, 10.2, 6.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 30;
    keyLight.shadow.camera.left = -6.5;
    keyLight.shadow.camera.right = 6.5;
    keyLight.shadow.camera.top = 7;
    keyLight.shadow.camera.bottom = -7;
    scene.add(keyLight);

    var lanternPoint = new T.PointLight(linColor('#ffcb7d'), 0.65, 16);
    lanternPoint.position.set(0, 3.0, -2.0);
    scene.add(lanternPoint);

    var rimFill = new T.PointLight(linColor('#7dd3fc'), 0.35, 14);
    rimFill.position.set(-4.0, 2.5, 5.2);
    scene.add(rimFill);

    // =====================================================
    // 真实木质夜市套圈摊舞台（带实木凹凸纹、地面承影、灯笼串与麻绳围栏）
    // =====================================================
    var stallGroup = new T.Group();
    scene.add(stallGroup);

    // 夜市石板地面
    var streetGround = new T.Mesh(
      new T.CircleGeometry(14, 48),
      new T.MeshStandardMaterial({ color: linColor('#1e283b'), roughness: 0.92, metalness: 0.02 })
    );
    streetGround.rotation.x = -Math.PI / 2;
    streetGround.position.set(0, -0.42, -0.45);
    streetGround.receiveShadow = true;
    stallGroup.add(streetGround);

    var matMesh = new T.Mesh(
      new T.BoxGeometry(7.2, 0.4, 7.8),
      new T.MeshStandardMaterial({
        map: textures.wood,
        bumpMap: textures.woodBump,
        bumpScale: 0.028,
        roughness: 0.80,
        metalness: 0.02
      })
    );
    matMesh.position.set(0, -0.2, -0.55);
    matMesh.receiveShadow = true;
    stallGroup.add(matMesh);

    var trimMat = new T.MeshStandardMaterial({ color: linColor('#c89c4d'), metalness: 0.82, roughness: 0.26 });
    var woodRailMat = new T.MeshStandardMaterial({
      color: linColor('#8a5a34'),
      bumpMap: textures.woodBump,
      bumpScale: 0.025,
      roughness: 0.78
    });
    var sideL = new T.Mesh(new T.BoxGeometry(0.20, 0.50, 7.9), woodRailMat);
    sideL.position.set(-3.66, -0.17, -0.55);
    var sideR = sideL.clone(); sideR.position.x = 3.66;
    var frontRail = new T.Mesh(new T.BoxGeometry(7.52, 0.36, 0.34), woodRailMat);
    frontRail.position.set(0, -0.04, 3.30);
    var backRail = new T.Mesh(new T.BoxGeometry(7.52, 0.88, 0.24), woodRailMat);
    backRail.position.set(0, 0.24, -4.45);
    stallGroup.add(sideL, sideR, frontRail, backRail);

    // 夜市灯笼架与纸质灯笼串
    var pL = new T.Mesh(new T.CylinderGeometry(0.11, 0.13, 2.5, 12), woodRailMat);
    pL.position.set(-3.55, 1.05, -4.25);
    var pR = pL.clone(); pR.position.x = 3.55;
    stallGroup.add(pL, pR);

    var beam = new T.Mesh(new T.CylinderGeometry(0.055, 0.055, 7.2, 10), trimMat);
    beam.rotation.z = Math.PI / 2;
    beam.position.set(0, 2.25, -4.25);
    stallGroup.add(beam);

    var lanterns = [];
    for (var li = 0; li < 5; li++) {
      var lx = -2.5 + li * 1.25;
      var lGroup = new T.Group();
      lGroup.position.set(lx, 2.22, -4.25);
      var lBody = new T.Mesh(
        new T.SphereGeometry(0.25, 18, 14),
        new T.MeshStandardMaterial({
          map: textures.lanternTex,
          emissive: linColor(li % 2 === 0 ? '#d96b27' : '#d49a3a'),
          emissiveIntensity: 0.62,
          roughness: 0.68
        })
      );
      lBody.scale.set(1, 1.16, 1);
      lBody.position.y = -0.30;
      var capT = new T.Mesh(new T.CylinderGeometry(0.10, 0.10, 0.07, 10), trimMat);
      capT.position.y = -0.04;
      var capB = capT.clone(); capB.position.y = -0.56;
      lGroup.add(lBody, capT, capB);
      stallGroup.add(lGroup);
      lanterns.push({ group: lGroup, body: lBody, phase: li * 1.15 });
    }

    // 漂浮暖光微尘
    var dustCount = 42;
    var dustPos = new Float32Array(dustCount * 3);
    for (var di = 0; di < dustCount; di++) {
      dustPos[di * 3] = (Math.random() - 0.5) * 8.5;
      dustPos[di * 3 + 1] = 0.5 + Math.random() * 2.8;
      dustPos[di * 3 + 2] = -4 + Math.random() * 7.8;
    }
    var dustGeo = new T.BufferGeometry();
    dustGeo.setAttribute('position', new T.BufferAttribute(dustPos, 3));
    var dustPoints = new T.Points(
      dustGeo,
      new T.PointsMaterial({ map: textures.sparkTex, size: 0.22, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false })
    );
    scene.add(dustPoints);

    var prizeMeshes = {};
    var ringMeshes = {};
    var currentStallId = '';

    var aimDots = [];
    var aimDotGeo = new T.SphereGeometry(0.068, 10, 10);
    var aimDotMat = new T.MeshBasicMaterial({ color: linColor('#fff3c4'), transparent: true, opacity: 0.92 });
    for (var ai = 0; ai < 14; ai++) {
      var dot = new T.Mesh(aimDotGeo, aimDotMat);
      dot.visible = false;
      scene.add(dot);
      aimDots.push(dot);
    }

    var aimTargetRing = new T.Mesh(
      new T.RingGeometry(0.32, 0.42, 32),
      new T.MeshBasicMaterial({ color: linColor('#f5c85c'), transparent: true, opacity: 0.9, side: T.DoubleSide })
    );
    aimTargetRing.rotation.x = -Math.PI / 2;
    aimTargetRing.position.y = 0.025;
    aimTargetRing.visible = false;
    scene.add(aimTargetRing);

    var dockRing = createRingMesh('#ff3b4e', false);
    scene.add(dockRing);
    var dockIsGold = false;
    var dockColor = '#ff3b4e';

    var vfxEffects = [];
    var camZoomPunch = 0;

    // 自由环绕多方位视角控制（拉开舒适距离 + 支持 360 度旋转与双指缩放）
    var camState = {
      targetAzimuth: 0.0,
      azimuth: 0.0,
      targetElevation: 0.46,
      elevation: 0.46,
      baseRadius: 12.8,
      targetRadius: 12.8,
      radius: 12.8
    };

    function computeBaseRadius(aspect) {
      var a = Math.max(0.42, Math.min(1.4, aspect || 0.46));
      return Math.max(9.6, Math.min(15.2, 6.45 / a));
    }

    function setAzimuth(az) {
      camState.targetAzimuth = az;
    }

    function rotateBy(deltaAz, deltaEl) {
      camState.targetAzimuth += deltaAz;
      if (typeof deltaEl === 'number') {
        camState.targetElevation = Math.max(0.22, Math.min(0.82, camState.targetElevation + deltaEl));
      }
    }

    function zoomBy(delta) {
      var minR = camState.baseRadius * 0.68;
      var maxR = camState.baseRadius * 1.38;
      camState.targetRadius = Math.max(minR, Math.min(maxR, camState.targetRadius + delta));
    }

    function spawnWave(wx, wz, colorHex, maxScale) {
      var wave = new T.Mesh(
        new T.RingGeometry(0.24, 0.40, 32),
        new T.MeshBasicMaterial({ color: linColor(colorHex), transparent: true, opacity: 0.92, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false })
      );
      wave.rotation.x = -Math.PI / 2;
      wave.position.set(wx, 0.04, wz);
      scene.add(wave);
      vfxEffects.push({ kind: 'wave', mesh: wave, life: 0.58, maxLife: 0.58, maxScale: maxScale || 2.5 });
    }

    function spawnCatchVfx(wx, wz, colorHex, isEpic) {
      spawnWave(wx, wz, isEpic ? '#f5c85c' : colorHex, isEpic ? 4.2 : 2.6);
      if (isEpic) {
        var beam = new T.Mesh(
          new T.CylinderGeometry(0.36, 0.60, 4.6, 20, 1, true),
          new T.MeshBasicMaterial({ color: linColor('#f5c85c'), transparent: true, opacity: 0.52, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false })
        );
        beam.position.set(wx, 2.3, wz);
        scene.add(beam);
        vfxEffects.push({ kind: 'beam', mesh: beam, life: 0.95, maxLife: 0.95 });
        camZoomPunch = 0.70;
      } else {
        camZoomPunch = 0.25;
      }

      var count = isEpic ? 34 : 16;
      var pGeo = new T.OctahedronGeometry(0.075, 0);
      for (var i = 0; i < count; i++) {
        var ang = Math.random() * Math.PI * 2;
        var spd = 1.4 + Math.random() * (isEpic ? 3.2 : 2.0);
        var pm = new T.Mesh(pGeo, new T.MeshBasicMaterial({
          color: linColor(i % 2 === 0 ? '#ffd86b' : colorHex),
          transparent: true,
          opacity: 1,
          blending: T.AdditiveBlending
        }));
        pm.position.set(wx, 0.45, wz);
        scene.add(pm);
        vfxEffects.push({
          kind: 'spark',
          mesh: pm,
          vx: Math.cos(ang) * spd,
          vy: 2.2 + Math.random() * 3.0,
          vz: Math.sin(ang) * spd,
          life: 0.72 + Math.random() * 0.35,
          maxLife: 1.07
        });
      }
    }

    function spawnRimSpark(wx, wz) {
      var pGeo = new T.BoxGeometry(0.06, 0.06, 0.06);
      for (var i = 0; i < 8; i++) {
        var ang = Math.random() * Math.PI * 2;
        var pm = new T.Mesh(pGeo, new T.MeshBasicMaterial({ color: linColor('#ffe8b6'), transparent: true, opacity: 0.9 }));
        pm.position.set(wx, 0.55, wz);
        scene.add(pm);
        vfxEffects.push({
          kind: 'spark',
          mesh: pm,
          vx: Math.cos(ang) * 1.8,
          vy: 1.5 + Math.random() * 1.4,
          vz: Math.sin(ang) * 1.8,
          life: 0.35,
          maxLife: 0.35
        });
      }
    }

    function syncStall(state) {
      var stall = DATA.STALLS[state.stallIndex] || DATA.STALLS[0];
      if (currentStallId !== stall.id) {
        currentStallId = stall.id;
        scene.background = linColor(stall.skyTop);
        scene.fog.color = linColor(stall.skyTop);
        matMesh.material.map = textures[stall.matTheme] || textures.wood;
        matMesh.material.needsUpdate = true;

        for (var k in prizeMeshes) scene.remove(prizeMeshes[k]);
        prizeMeshes = {};
        for (var rk in ringMeshes) scene.remove(ringMeshes[rk]);
        ringMeshes = {};
      }

      var alivePrizes = {};
      for (var i = 0; i < state.prizes.length; i++) {
        var p = state.prizes[i];
        alivePrizes[p.uid] = true;
        if (!prizeMeshes[p.uid]) {
          var mesh = buildPrizeMesh(p, textures);
          var wp = toWorld(p.x, p.z, 0);
          mesh.position.set(wp.x, 0, wp.z);
          scene.add(mesh);
          prizeMeshes[p.uid] = mesh;
        }
      }
      for (var oldUid in prizeMeshes) {
        if (!alivePrizes[oldUid]) {
          scene.remove(prizeMeshes[oldUid]);
          delete prizeMeshes[oldUid];
        }
      }
    }

    function resize(w, h) {
      var safeW = Math.max(1, w || 393);
      var safeH = Math.max(1, h || 852);
      renderer.setSize(safeW, safeH, false);
      camera.aspect = safeW / safeH;
      camera.updateProjectionMatrix();
      var nextBase = computeBaseRadius(camera.aspect);
      var ratio = camState.baseRadius > 0 ? (camState.targetRadius / camState.baseRadius) : 1;
      camState.baseRadius = nextBase;
      camState.targetRadius = nextBase * ratio;
      camState.radius = camState.targetRadius;
    }

    function projectToScreen(x, z, y, cssW, cssH) {
      var wp = toWorld(x, z, y);
      var v = new T.Vector3(wp.x, wp.y, wp.z);
      v.project(camera);
      return {
        x: (v.x * 0.5 + 0.5) * cssW,
        y: (-v.y * 0.5 + 0.5) * cssH
      };
    }

    function render(state, engine, dt) {
      syncStall(state);
      var safeDt = Math.min(Math.max(dt || 0.016, 0), 0.05);

      for (var ei = 0; ei < state.events.length; ei++) {
        var ev = state.events[ei];
        if (ev.type === 'catch') {
          var cw = toWorld(ev.payload.x, ev.payload.z, 0);
          spawnCatchVfx(cw.x, cw.z, ev.payload.rarity === 'epic' ? '#f5c85c' : '#2dd4bf', ev.payload.rarity === 'epic');
        } else if (ev.type === 'rim_bounce' || ev.type === 'goose_dodge') {
          var rw = toWorld(ev.payload.x, ev.payload.z, 0);
          spawnRimSpark(rw.x, rw.z);
        } else if (ev.type === 'refill') {
          var rf = toWorld(ev.payload.x, ev.payload.z, 0);
          spawnWave(rf.x, rf.z, '#38bdf8', 1.9);
        }
      }

      var comboBoost = state.combo >= 2 ? 0.35 : 0;
      lanternPoint.intensity = 0.65 + comboBoost * 0.6 + Math.sin(state.time * 3.5) * 0.08;
      for (var li = 0; li < lanterns.length; li++) {
        lanterns[li].group.rotation.z = Math.sin(state.time * 1.9 + lanterns[li].phase) * 0.08;
        lanterns[li].body.material.emissiveIntensity = 0.62 + comboBoost * 0.5;
      }

      dustPoints.rotation.y = Math.sin(state.time * 0.25) * 0.07;

      for (var i = 0; i < state.prizes.length; i++) {
        var p = state.prizes[i];
        var pm = prizeMeshes[p.uid];
        if (!pm) continue;

        if (p.caught && p.caughtAnim <= 0) {
          pm.visible = false;
          continue;
        }
        pm.visible = true;
        var wp = toWorld(p.x, p.z, 0);
        var jumpY = p.caughtAnim > 0 ? Math.sin(p.caughtAnim * Math.PI) * 1.2 : 0;
        var spawnScale = p.spawnAnim > 0 ? Math.max(0.05, 1.0 - p.spawnAnim * 0.85) : 1.0;
        pm.scale.set(spawnScale, spawnScale, spawnScale);
        pm.position.set(wp.x, jumpY, wp.z);

        var bg = pm.userData.bodyGroup;
        if (bg) {
          bg.rotation.z = p.wobble > 0 ? Math.sin(p.wobble * 28) * 0.22 * p.wobble : 0;
          bg.rotation.y = p.caughtAnim > 0 ? (1 - p.caughtAnim) * Math.PI * 2 : 0;
        }
        if (pm.userData.gooseNeck) {
          pm.userData.gooseNeck.scale.y = 1.0 - p.duckAmount * 0.56;
          pm.userData.gooseNeck.rotation.x = p.duckAmount * 0.35;
        }
        if (pm.userData.wavePaw) pm.userData.wavePaw.rotation.x = Math.sin(state.time * 4.2) * 0.45;
        if (pm.userData.spinKey) pm.userData.spinKey.rotation.y = state.time * 4.5;
        if (pm.userData.spinWheel) pm.userData.spinWheel.rotation.z = -state.time * 5.2;
        if (pm.userData.epicHalo) {
          var hs = 1.0 + Math.sin(state.time * 3.5) * 0.09;
          pm.userData.epicHalo.scale.set(hs, hs, 1);
        }
      }

      // 同步空中高抛圈与贴地滚圈（真实滚轮姿态 + 减速倾倒晃动）
      var aliveIds = {};
      var allRings = state.settledRings.concat(state.activeRings);
      for (var r = 0; r < allRings.length; r++) {
        var rg = allRings[r];
        aliveIds[rg.uid] = true;
        var rm = ringMeshes[rg.uid];
        if (!rm) {
          rm = createRingMesh(rg.color, rg.isGold);
          scene.add(rm);
          ringMeshes[rg.uid] = rm;
        }
        var rwp = toWorld(rg.x, rg.z, rg.y);
        rm.position.set(rwp.x, Math.max(0.055, rwp.y), rwp.z);
        if (rg.settled) {
          rm.rotation.set(Math.PI / 2, 0, rg.spin * 0.2);
        } else if (rg.mode === 'roll') {
          // 立起像车轮一样沿前进方向滚动，减速时逐渐倾斜倒平
          var tipTilt = (rg.tipping || 0) * (Math.PI / 2) + Math.sin(rg.rollAngle * 0.6) * 0.14 * (rg.tipping || 0);
          rm.rotation.order = 'YXZ';
          rm.rotation.set(tipTilt, -(rg.heading || 0) + Math.PI / 2, -rg.rollAngle);
        } else {
          rm.rotation.order = 'XYZ';
          var wob = rg.tiltAmp || 0.34;
          rm.rotation.set(Math.PI / 2 + Math.sin(rg.spin * 0.55) * wob, Math.cos(rg.spin * 0.48) * (wob * 0.72), rg.spin);
        }
      }
      for (var oldId in ringMeshes) {
        if (!aliveIds[oldId]) {
          scene.remove(ringMeshes[oldId]);
          delete ringMeshes[oldId];
        }
      }

      // 随当前环绕方位动态停靠待抛/待滚彩圈（站在哪一边，圈就在哪一边出手！）
      if (state.ringsLeft > 0 && state.phase === 'playing') {
        var nextCol = state.goldRingReady ? '#f5b82e' : DATA.RING_COLORS[state.nextRingColorIdx % DATA.RING_COLORS.length];
        if (dockIsGold !== state.goldRingReady || dockColor !== nextCol) {
          scene.remove(dockRing);
          dockRing = createRingMesh(nextCol, state.goldRingReady);
          scene.add(dockRing);
          dockIsGold = state.goldRingReady;
          dockColor = nextCol;
        }
        dockRing.visible = true;
        var basis = engine.getLaunchBasis(state.launchAzimuth);
        var pullBack = state.aiming ? state.aimPower * 0.14 : 0;
        var latShift = state.aiming ? state.aimX * 0.22 : 0;
        var dPos = toWorld(
          basis.startX - basis.fwdX * pullBack + basis.rightX * latShift,
          basis.startZ - basis.fwdZ * pullBack + basis.rightZ * latShift,
          state.throwMode === 'roll' ? 0.085 : (0.14 + Math.sin(state.time * 3.5) * 0.015)
        );
        dockRing.position.set(dPos.x, Math.max(0.36, dPos.y), dPos.z);
        if (state.throwMode === 'roll') {
          dockRing.rotation.order = 'YXZ';
          dockRing.rotation.set(0, -state.launchAzimuth + Math.PI / 2, state.time * 1.4);
        } else {
          dockRing.rotation.order = 'XYZ';
          dockRing.rotation.set(Math.PI / 2 - (state.aiming ? 0.22 : 0.08), 0, state.time * 0.8);
        }
      } else {
        dockRing.visible = false;
      }

      // 瞄准轨迹预览（高抛显示立体抛物线，滚圈显示贴地滚动轨道）
      if (state.aiming && state.ringsLeft > 0 && state.phase === 'playing') {
        var pts = engine.previewTrajectory(state.aimX, state.aimPower, state.throwMode, state.launchAzimuth);
        for (var j = 0; j < aimDots.length; j++) {
          if (j < pts.length) {
            var ap = toWorld(pts[j].x, pts[j].z, pts[j].y);
            aimDots[j].position.set(ap.x, Math.max(0.06, ap.y), ap.z);
            var s = 1.0 - (j / pts.length) * 0.42;
            aimDots[j].scale.set(s, s, s);
            aimDots[j].visible = true;
          } else {
            aimDots[j].visible = false;
          }
        }
        var lastPt = pts[pts.length - 1];
        if (lastPt) {
          var lp = toWorld(lastPt.x, lastPt.z, 0);
          aimTargetRing.position.set(lp.x, 0.035, lp.z);
          var pulse = 1.0 + Math.sin(state.time * 8) * 0.08;
          aimTargetRing.scale.set(pulse, pulse, 1);
          aimTargetRing.visible = true;
        }
      } else {
        for (var j2 = 0; j2 < aimDots.length; j2++) aimDots[j2].visible = false;
        aimTargetRing.visible = false;
      }

      var nextVfx = [];
      for (var vi = 0; vi < vfxEffects.length; vi++) {
        var ef = vfxEffects[vi];
        ef.life -= safeDt;
        if (ef.life <= 0) {
          scene.remove(ef.mesh);
          continue;
        }
        var ratio = ef.life / ef.maxLife;
        if (ef.kind === 'wave') {
          var sc = 1 + (1 - ratio) * ef.maxScale;
          ef.mesh.scale.set(sc, sc, 1);
          ef.mesh.material.opacity = ratio * 0.9;
        } else if (ef.kind === 'beam') {
          ef.mesh.scale.set(0.6 + ratio * 0.6, 1, 0.6 + ratio * 0.6);
          ef.mesh.material.opacity = ratio * 0.52;
        } else if (ef.kind === 'spark') {
          ef.mesh.position.x += ef.vx * safeDt;
          ef.mesh.position.y += ef.vy * safeDt;
          ef.mesh.position.z += ef.vz * safeDt;
          ef.vy -= 7.2 * safeDt;
          ef.mesh.rotation.x += safeDt * 8;
          ef.mesh.rotation.y += safeDt * 6;
          ef.mesh.material.opacity = ratio;
        }
        nextVfx.push(ef);
      }
      vfxEffects = nextVfx;

      // 环绕摊位中心平滑运镜（拉开纵深，可自由绕摊换方位）
      camZoomPunch = Math.max(0, camZoomPunch - safeDt * 2.2);
      camState.azimuth += (camState.targetAzimuth - camState.azimuth) * Math.min(1, safeDt * 7.5);
      camState.elevation += (camState.targetElevation - camState.elevation) * Math.min(1, safeDt * 7.5);
      camState.radius += (camState.targetRadius - camState.radius) * Math.min(1, safeDt * 8.0);

      var lookCenter = { x: 0, y: 0.30, z: -0.46 };
      var effR = Math.max(6.5, camState.radius - camZoomPunch * 0.95);
      var aimNudge = state.aiming ? state.aimX * 0.06 : 0;
      var az = camState.azimuth + aimNudge;
      var cx = lookCenter.x + Math.sin(az) * Math.cos(camState.elevation) * effR;
      var cy = lookCenter.y + Math.sin(camState.elevation) * effR;
      var cz = lookCenter.z + Math.cos(az) * Math.cos(camState.elevation) * effR;

      camera.position.set(cx, cy, cz);
      if (state.shakeTime > 0) {
        var sAmp = state.shakeAmp * 0.024;
        camera.position.x += Math.sin(state.time * 85) * sAmp;
        camera.position.y += Math.cos(state.time * 75) * sAmp * 0.7;
      }
      camera.lookAt(lookCenter.x, lookCenter.y, lookCenter.z);

      renderer.render(scene, camera);
    }

    return {
      resize: resize,
      render: render,
      projectToScreen: projectToScreen,
      setAzimuth: setAzimuth,
      rotateBy: rotateBy,
      zoomBy: zoomBy,
      getAzimuth: function () { return camState.targetAzimuth; }
    };
  }

  root.RT_RENDERER3D = {
    createRenderer3D: createRenderer3D,
    _buildPrizeMesh: buildPrizeMesh,
    _createSharedTextures: createSharedTextures
  };
})(typeof window !== 'undefined' ? window : globalThis);
