// 马里奥中国城市巡游 3D - Three.js 3D 场景渲染管线 (360x338)、动态天气粒子与高清中文 HUD
(function (global) {
  "use strict";

  var W = 393;
  var H = 852;
  var World = global.MCT3D_WORLD || global.MWT3D_WORLD;
  var Cities = global.MCT_CITIES || global.MWT_COUNTRIES;
  var TexFactory = global.MCT3D_TEXTURES || global.MWT3D_TEXTURES;
  var ModelFactory = global.MCT3D_MODELS || global.MWT3D_MODELS;

  var compCanvas = null;
  var compCtx = null;
  var glCanvas = null;
  var renderer = null;
  var scene = null;
  var camera = null;
  var hasWebGL = false;
  var glLost = false;

  function ensureCanvasObjects(targetCanvas) {
    if (targetCanvas && (!compCanvas || compCanvas !== targetCanvas)) {
      compCanvas = targetCanvas;
    } else if (!compCanvas && typeof document !== "undefined" && document.createElement) {
      compCanvas = document.createElement("canvas");
    }
    if (compCanvas) {
      if (compCanvas.width !== W) compCanvas.width = W;
      if (compCanvas.height !== H) compCanvas.height = H;
      try {
        compCtx = compCanvas.getContext("2d", { alpha: false, colorSpace: "srgb" }) || compCanvas.getContext("2d", { alpha: false });
      } catch (_) {
        compCtx = compCanvas.getContext("2d");
      }
      if (compCtx) compCtx.imageSmoothingEnabled = false;
    }

    if (!glCanvas && typeof document !== "undefined" && document.createElement) {
      glCanvas = document.createElement("canvas");
      glCanvas.width = W;
      glCanvas.height = H;
      if (typeof glCanvas.addEventListener === "function") {
        glCanvas.addEventListener("webglcontextlost", function (ev) {
          if (ev && ev.preventDefault) ev.preventDefault();
          glLost = true;
        }, false);
        glCanvas.addEventListener("webglcontextrestored", function () {
          glLost = false;
          lastCityApplied = -1;
        }, false);
      }
    }
  }

  ensureCanvasObjects(null);

  var mats = {};
  var textures = null;
  var landmarkGroups = [];
  var landmarkDynamic = { cqTrains: [], shBeacons: [], gzRings: [] };
  var marioRig = null;
  var shadowMesh = null;
  var portalMeshes = [];
  var springMeshes = [];
  var lotusMeshes = [];
  var flagGroup = null;
  var flagCloth = null;
  var castleGroup = null;

  var blockPool = [];
  var pipePool = [];
  var curbPool = [];
  var pitGlowPool = [];
  var coinPool = [];
  var enemyPool = [];
  var piranhaPool = [];
  var itemPool = [];
  var firePool = [];
  var debrisPool = [];
  var hemiLight = null;
  var dirLight = null;
  var sunMesh = null;
  var abyssFloor = null;
  var lookAheadX = 0;

  var lastCityApplied = -1;

  function initMaterials() {
    var T = global.THREE;
    textures = TexFactory.createAll(T, Cities);

    mats.groundTop = new T.MeshLambertMaterial({ color: 0xffffff, map: textures.groundTops[0] });
    mats.groundBody = new T.MeshLambertMaterial({ color: 0x7e1c16, map: textures.brick });
    mats.brick = new T.MeshLambertMaterial({ color: 0xb42820, map: textures.brick });
    mats.qBlock = new T.MeshLambertMaterial({ map: textures.qBlock, emissive: 0x3a2000 });
    mats.emptyBlock = new T.MeshLambertMaterial({ color: 0x6e5c52 });
    mats.stone = new T.MeshLambertMaterial({ color: 0xd0c6b8, map: textures.stone });
    mats.pipe = new T.MeshPhongMaterial({ color: 0xb82820, shininess: 70 });
    mats.curb = new T.MeshLambertMaterial({ map: textures.curb, emissive: 0x2a1c00 });
    mats.pitSurface = new T.MeshBasicMaterial({ map: textures.abyssLava, transparent: true, opacity: 0.92 });
    mats.coin = new T.MeshPhongMaterial({ color: 0xffd82c, emissive: 0x553800, shininess: 95 });
    mats.enemyBody = new T.MeshLambertMaterial({ color: 0x2c2834 });
    mats.enemyAccent = new T.MeshLambertMaterial({ color: 0xf4e8d0 });
    mats.koopaShell = new T.MeshPhongMaterial({ color: 0x24a048, shininess: 65 });
    mats.suit = new T.MeshLambertMaterial({ color: 0x244898 });
    mats.shirt = new T.MeshLambertMaterial({ color: 0xc82424 });
    mats.skin = new T.MeshLambertMaterial({ color: 0xffcfa0 });
    mats.hatMain = new T.MeshLambertMaterial({ color: 0xc82424 });
    mats.hatTrim = new T.MeshLambertMaterial({ color: 0xf6c840 });
    mats.fireball = new T.MeshBasicMaterial({ color: 0xff6010 });
  }

  function buildWorldPools() {
    var T = global.THREE;

    // 地面与浮空方块池
    var boxGeo = new T.BoxGeometry(1, 2.4, 2.4);
    var topGeo = new T.BoxGeometry(1.01, 0.28, 2.48);
    for (var i = 0; i < 160; i++) {
      var mesh = new T.Mesh(boxGeo, mats.groundBody);
      mesh.receiveShadow = true;
      var cap = new T.Mesh(topGeo, mats.groundTop);
      cap.position.y = 1.2;
      cap.receiveShadow = true;
      mesh.add(cap);
      mesh.visible = false;
      mesh._cap = cap;
      scene.add(mesh);
      blockPool.push(mesh);
    }

    // 深渊底盘
    var abGeo = new T.PlaneGeometry(90, 34);
    abGeo.rotateX(-Math.PI / 2);
    abyssFloor = new T.Mesh(abGeo, new T.MeshBasicMaterial({ color: 0x0c1426 }));
    abyssFloor.position.set(0, -1.75, -4);
    scene.add(abyssFloor);

    // 浮空砖块池
    var fGeo = new T.BoxGeometry(0.98, 0.98, 1.12);
    for (var f = 0; f < 72; f++) {
      var fm = new T.Mesh(fGeo, mats.brick);
      fm.castShadow = true;
      fm.receiveShadow = true;
      fm.visible = false;
      scene.add(fm);
      blockPool.push(fm);
      fm._isFloat = true;
    }

    // 3D 水管池
    var pBodyGeo = new T.CylinderGeometry(0.86, 0.86, 1.0, 14);
    var pRimGeo = new T.CylinderGeometry(1.02, 1.02, 0.44, 14);
    var pHoleGeo = new T.CircleGeometry(0.76, 14);
    pHoleGeo.rotateX(-Math.PI / 2);
    var pHoleMat = new T.MeshBasicMaterial({ color: 0x0a0d12 });
    for (var p = 0; p < 12; p++) {
      var pg = new T.Group();
      var pb = new T.Mesh(pBodyGeo, mats.pipe);
      pb.castShadow = true;
      pb.receiveShadow = true;
      var pr = new T.Mesh(pRimGeo, mats.pipe);
      pr.castShadow = true;
      var phole = new T.Mesh(pHoleGeo, pHoleMat);
      pg.add(pb, pr, phole);
      pg._body = pb;
      pg._rim = pr;
      pg._hole = phole;
      pg.visible = false;
      scene.add(pg);
      pipePool.push(pg);
    }

    // 坑口警示路缘 + 脉动立柱警示灯
    var curbGeo = new T.BoxGeometry(0.46, 0.34, 2.52);
    var postGeo = new T.CylinderGeometry(0.07, 0.09, 0.72, 8);
    var lampGeo = new T.SphereGeometry(0.14, 8, 8);
    var postMat = new T.MeshLambertMaterial({ color: 0x262832 });
    for (var cb = 0; cb < 20; cb++) {
      var cg = new T.Group();
      var cm = new T.Mesh(curbGeo, mats.curb);
      var post = new T.Mesh(postGeo, postMat);
      post.position.set(0, 0.46, 0.92);
      var lamp = new T.Mesh(lampGeo, new T.MeshBasicMaterial({ color: 0xff3b20 }));
      lamp.position.set(0, 0.86, 0.92);
      cg.add(cm, post, lamp);
      cg._lamp = lamp;
      cg.visible = false;
      scene.add(cg);
      curbPool.push(cg);
    }

    // 坑底动态滚动纹理平面
    var pitGeo = new T.PlaneGeometry(1, 2.6);
    pitGeo.rotateX(-Math.PI / 2);
    for (var pg2 = 0; pg2 < 10; pg2++) {
      var pm = new T.Mesh(pitGeo, mats.pitSurface);
      pm.visible = false;
      scene.add(pm);
      pitGlowPool.push(pm);
    }

    // 重庆红油火锅弹跳板池
    for (var si = 0; si < 6; si++) {
      var sg = ModelFactory.buildHotpotSpring(T);
      sg.visible = false;
      scene.add(sg);
      springMeshes.push(sg);
    }

    // 杭州西湖荷叶浮台池
    for (var li = 0; li < 8; li++) {
      var lg = ModelFactory.buildLotusPlatform(T);
      lg.visible = false;
      scene.add(lg);
      lotusMeshes.push(lg);
    }

    // 3D 收集物池（北京冰糖葫芦 + 其他城旋转金币）
    for (var ci = 0; ci < 20; ci++) {
      var cmesh = ModelFactory.buildCollectibleUnit(T, mats.coin);
      cmesh.visible = false;
      scene.add(cmesh);
      coinPool.push(cmesh);
    }

    // 8 城差异化 3D 敌人池 + 食人花池
    for (var ei = 0; ei < 20; ei++) {
      var eg = ModelFactory.buildEnemyUnit(T, mats);
      eg.visible = false;
      scene.add(eg);
      enemyPool.push(eg);
    }
    for (var pri = 0; pri < 8; pri++) {
      var prg = ModelFactory.buildPiranhaUnit(T);
      prg.visible = false;
      scene.add(prg);
      piranhaPool.push(prg);
    }

    // 道具池
    for (var ii = 0; ii < 6; ii++) {
      var ig = new T.Group();
      var capMat = new T.MeshLambertMaterial({ color: 0xe82820 });
      var icap = new T.Mesh(new T.SphereGeometry(0.42, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), capMat);
      icap.position.y = 0.45;
      var stem = new T.Mesh(new T.CylinderGeometry(0.22, 0.26, 0.45, 8), new T.MeshLambertMaterial({ color: 0xffe4b8 }));
      stem.position.y = 0.22;
      ig.add(icap, stem);
      ig._capMat = capMat;
      ig.visible = false;
      scene.add(ig);
      itemPool.push(ig);
    }

    var fbGeo = new T.SphereGeometry(0.22, 8, 8);
    for (var fi = 0; fi < 6; fi++) {
      var fb = new T.Mesh(fbGeo, mats.fireball);
      fb.visible = false;
      scene.add(fb);
      firePool.push(fb);
    }

    var debGeo = new T.BoxGeometry(0.34, 0.30, 0.34);
    for (var dbi = 0; dbi < 36; dbi++) {
      var dbm = new T.Mesh(debGeo, mats.brick);
      dbm.visible = false;
      scene.add(dbm);
      debrisPool.push(dbm);
    }

    // 4 个中国风 3D 牌坊传送门
    for (var pt = 0; pt < 4; pt++) {
      var pGroup = new T.Group();
      var colMat = new T.MeshLambertMaterial({ color: 0xd42420 });
      var goldTrim = new T.MeshBasicMaterial({ color: 0xffe060 });
      var cL = new T.Mesh(new T.CylinderGeometry(0.15, 0.19, 3.6, 8), colMat);
      cL.position.set(0, 1.8, -0.84);
      var cR = cL.clone(); cR.position.z = 0.84;
      var ring = new T.Mesh(new T.TorusGeometry(0.92, 0.10, 8, 20), goldTrim);
      ring.position.set(0, 1.85, 0);
      ring.rotation.y = Math.PI / 2;
      var eave = new T.Mesh(new T.BoxGeometry(0.6, 0.24, 2.4), goldTrim);
      eave.position.set(0, 3.45, 0);
      var signMat = new T.MeshBasicMaterial({ map: textures.portalFlags[0] });
      var topSign = new T.Mesh(new T.BoxGeometry(2.35, 0.84, 0.34), signMat);
      topSign.position.set(0, 4.02, 0);
      pGroup.add(cL, cR, ring, eave, topSign);
      pGroup._ring = ring;
      pGroup._signMat = signMat;
      scene.add(pGroup);
      portalMeshes.push(pGroup);
    }

    // 终点旗杆与城门城堡
    flagGroup = new T.Group();
    var pole = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 7.6, 8), new T.MeshLambertMaterial({ color: 0xf0f4ff }));
    pole.position.set(188.5, 5.8, 0);
    var finial = new T.Mesh(new T.SphereGeometry(0.26, 10, 10), new T.MeshBasicMaterial({ color: 0xffe040 }));
    finial.position.set(188.5, 9.7, 0);
    flagCloth = new T.Mesh(new T.BoxGeometry(1.2, 0.7, 0.12), mats.hatMain);
    flagCloth.position.set(187.9, 8.5, 0);
    flagGroup.add(pole, finial, flagCloth);
    scene.add(flagGroup);

    castleGroup = new T.Group();
    var cWall = new T.Mesh(new T.BoxGeometry(3.6, 3.6, 2.8), mats.brick);
    cWall.position.set(195.5, 3.8, 0);
    var cTop = new T.Mesh(new T.BoxGeometry(2.2, 1.7, 2.1), mats.brick);
    cTop.position.set(195.5, 6.4, 0);
    var cDoor = new T.Mesh(new T.BoxGeometry(1.1, 1.7, 2.9), new T.MeshBasicMaterial({ color: 0x14121c }));
    cDoor.position.set(195.5, 2.85, 0);
    castleGroup.add(cWall, cTop, cDoor);
    for (var mt = -1.3; mt <= 1.31; mt += 0.65) {
      var merlon = new T.Mesh(new T.BoxGeometry(0.4, 0.4, 2.8), mats.brick);
      merlon.position.set(195.5 + mt, 5.8, 0);
      castleGroup.add(merlon);
    }
    scene.add(castleGroup);
  }

  function resize(w, h) {
    var nw = Math.max(240, Math.round(Number(w) || W));
    var nh = Math.max(240, Math.round(Number(h) || H));
    W = nw;
    H = nh;
    if (compCanvas) {
      if (compCanvas.width !== W) compCanvas.width = W;
      if (compCanvas.height !== H) compCanvas.height = H;
      if (compCtx) compCtx.imageSmoothingEnabled = false;
    }
    if (glCanvas) {
      glCanvas.width = W;
      glCanvas.height = H;
    }
    if (renderer && hasWebGL) {
      renderer.setSize(W, H, false);
    }
    if (camera) {
      camera.aspect = W / H;
      camera.updateProjectionMatrix();
    }
  }

  function initThree(targetCanvas) {
    ensureCanvasObjects(targetCanvas || null);
    if (!glCanvas || typeof global.THREE === "undefined") return;
    if (renderer && scene && camera) {
      resize(W, H);
      return;
    }
    try {
      var T = global.THREE;
      renderer = new T.WebGLRenderer({
        canvas: glCanvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance"
      });
      renderer.setPixelRatio(1);
      renderer.setSize(W, H, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = T.PCFSoftShadowMap;

      scene = new T.Scene();
      camera = new T.PerspectiveCamera(44, W / H, 0.5, 95);

      hemiLight = new T.HemisphereLight(0xffffff, 0x3b4264, 0.88);
      scene.add(hemiLight);

      dirLight = new T.DirectionalLight(0xfff6e4, 1.0);
      dirLight.position.set(8, 16, 10);
      dirLight.castShadow = true;
      dirLight.shadow.mapSize.width = 512;
      dirLight.shadow.mapSize.height = 512;
      dirLight.shadow.camera.near = 2;
      dirLight.shadow.camera.far = 36;
      dirLight.shadow.camera.left = -12;
      dirLight.shadow.camera.right = 12;
      dirLight.shadow.camera.top = 12;
      dirLight.shadow.camera.bottom = -8;
      scene.add(dirLight);
      scene.add(dirLight.target);

      sunMesh = new T.Mesh(new T.SphereGeometry(1.7, 12, 12), new T.MeshBasicMaterial({ color: 0xfff4b0 }));
      scene.add(sunMesh);

      initMaterials();

      marioRig = ModelFactory.buildMario(T, mats);
      scene.add(marioRig.group);

      var shGeo = new T.CircleGeometry(0.46, 16);
      shadowMesh = new T.Mesh(shGeo, new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42 }));
      shadowMesh.rotation.x = -Math.PI / 2;
      scene.add(shadowMesh);

      var lm = ModelFactory.buildAllLandmarks(T, textures);
      landmarkGroups = lm.groups || [];
      landmarkDynamic = lm.dynamic || { cqTrains: [], shBeacons: [], gzRings: [] };
      for (var lg = 0; lg < landmarkGroups.length; lg++) scene.add(landmarkGroups[lg]);

      buildWorldPools();
      hasWebGL = true;
      glLost = false;
    } catch (err) {
      hasWebGL = false;
    }
  }

  function applyCityTheme3D(idx) {
    if (!hasWebGL || idx === lastCityApplied) return;
    lastCityApplied = idx;
    var c = Cities.get(idx);
    scene.background = textures.skies[idx % textures.skies.length];
    scene.fog = new global.THREE.Fog(c.fogColor || c.skyBot, 18, 46);

    if (hemiLight) {
      hemiLight.color.setHex(c.hemiSky || 0xffffff);
      hemiLight.groundColor.setHex(c.hemiGround || 0x3b4264);
    }
    if (dirLight) {
      dirLight.color.setHex(c.lightColor || 0xfff6e4);
      dirLight.intensity = c.lightIntensity || 1.0;
    }
    if (sunMesh && sunMesh.material) {
      sunMesh.material.color.setHex(c.sunColor || 0xfff4b0);
    }

    mats.groundTop.map = textures.groundTops[idx % textures.groundTops.length];
    mats.groundTop.needsUpdate = true;
    mats.groundBody.color.set(c.groundBody);
    mats.brick.color.set(c.brickFill);
    mats.pipe.color.set(c.pipeMain);
    mats.hatMain.color.set(c.hatMain);
    mats.hatTrim.color.set(c.hatTrim);
    mats.suit.color.set(c.suitMain);
    mats.enemyBody.color.set(c.enemyColor);
    mats.enemyAccent.color.set(c.enemyAccent);

    var abStyle = c.abyssStyle || "lava";
    mats.pitSurface.map = abStyle === "ice" ? textures.abyssIce : (abStyle === "sea" ? textures.abyssSea : textures.abyssLava);
    mats.pitSurface.needsUpdate = true;

    for (var i = 0; i < landmarkGroups.length; i++) {
      landmarkGroups[i].visible = (i === idx);
    }
    for (var h = 0; h < marioRig.hats.length; h++) {
      marioRig.hats[h].visible = (h === idx);
    }
    for (var ei = 0; ei < enemyPool.length; ei++) {
      var accs = enemyPool[ei]._accs;
      for (var ai = 0; ai < accs.length; ai++) accs[ai].visible = (ai === idx);
    }
  }

  function syncSceneFromWorld(st) {
    applyCityTheme3D(st.countryIdx);
    var curCity = Cities.get(st.countryIdx);
    var p = st.player;
    var isTitle = (st.mode === "title");
    var camX = isTitle ? ((st.frame * 0.032) % 36) : st.camX;
    var isPortrait = H > W;

    var targetLook = (!isTitle && p) ? (p.dir * 0.65) : 0;
    lookAheadX += (targetLook - lookAheadX) * 0.08;
    var focusX = camX + (isPortrait ? 5.6 : 6.2) + lookAheadX;

    // 横屏收窄 FOV 并适度拉远相机，消除超广角边缘横向拉伸与上下压扁感
    var baseFov = isPortrait ? 52 : 39;
    var pulse = st.fovPulse > 0 ? Math.sin((st.fovPulse / 10) * Math.PI) * 2.2 : 0;
    if (camera.fov !== baseFov + pulse || Math.abs(camera.aspect - (W / H)) > 0.002) {
      camera.fov = baseFov + pulse;
      camera.aspect = W / H;
      camera.updateProjectionMatrix();
    }

    var shX = st.shakeTimer > 0 ? ((st.shakeTimer % 2 === 0 ? 1 : -1) * 0.14) : 0;
    var shY = st.shakeTimer > 0 ? ((st.shakeTimer % 3 === 0 ? 1 : -1) * 0.1) : 0;

    if (isTitle) {
      camera.position.set(focusX + 0.6, isPortrait ? 7.6 : 7.3, isPortrait ? 16.2 : 14.8);
      camera.lookAt(focusX + 1.0, isPortrait ? 4.8 : 4.7, -1.8);
    } else {
      camera.position.set(focusX + 0.2 + shX, (isPortrait ? 8.3 : 8.1) + shY, (isPortrait ? 16.8 : 15.6) - pulse * 0.12);
      camera.lookAt(focusX + 0.4, isPortrait ? 5.2 : 4.9, -0.6);
    }

    dirLight.position.set(focusX + 6, 15, 9);
    dirLight.target.position.set(focusX, 2, 0);
    dirLight.target.updateMatrixWorld();

    sunMesh.position.set(focusX + 9.0, 12.0, -19);
    if (abyssFloor) abyssFloor.position.x = focusX;

    if (mats.pitSurface.map) {
      mats.pitSurface.map.offset.x = (st.frame * 0.012) % 1;
      mats.pitSurface.map.offset.y = (st.frame * 0.008) % 1;
    }

    // 8 城宏伟地标建筑群视差循环与动态特效
    var lg = landmarkGroups[st.countryIdx];
    if (lg) {
      var parX = camX * 0.45;
      var baseSnap = Math.floor(parX / 30) * 30;
      lg.position.x = baseSnap - camX * 0.45 + camX - (isTitle ? 1.5 : 6);
    }
    if (st.countryIdx === 1 && landmarkDynamic.cqTrains) {
      for (var ti = 0; ti < landmarkDynamic.cqTrains.length; ti++) {
        landmarkDynamic.cqTrains[ti].position.x = ((st.frame * 0.09 + ti * 6) % 28) - 3;
      }
    }
    if (st.countryIdx === 3 && landmarkDynamic.shBeacons) {
      var bScale = 0.85 + 0.45 * Math.sin(st.frame * 0.14);
      for (var bi = 0; bi < landmarkDynamic.shBeacons.length; bi++) {
        landmarkDynamic.shBeacons[bi].scale.set(bScale, bScale, bScale);
      }
    }
    if (st.countryIdx === 4 && landmarkDynamic.gzRings) {
      var rCols = [0xff3b58, 0xff9828, 0xffe438, 0x34e078, 0x30c8ff, 0xc864ff];
      var shift = Math.floor(st.frame / 14);
      for (var ri = 0; ri < landmarkDynamic.gzRings.length; ri++) {
        var rMesh = landmarkDynamic.gzRings[ri];
        var cIdx = ((rMesh._baseHueIdx || ri) + shift) % rCols.length;
        rMesh.material.color.setHex(rCols[cIdx]);
      }
    }

    // 同步马里奥 3D 姿态
    var pxPos = isTitle ? (focusX - 2.3) : (p ? p.x + p.w * 0.5 : 3.0);
    var pyPos = isTitle ? (2.0 + Math.abs(Math.sin(st.frame * 0.085)) * 1.25) : (p ? p.y : 2.0);
    marioRig.group.position.set(pxPos, pyPos, 0);

    var baseScale = (!isTitle && p && p.big) ? 1.34 : 0.98;
    var sxS = baseScale, syS = baseScale, szS = baseScale;
    if (!isTitle && p) {
      if (p.crouching) {
        syS *= 0.68; sxS *= 1.16; szS *= 1.16;
      } else if (p.squash > 0) {
        var f1 = p.squash / 7;
        syS *= (1 + 0.18 * f1); sxS *= (1 - 0.1 * f1); szS *= (1 - 0.1 * f1);
      } else if (p.squash < 0) {
        var f2 = -p.squash / 6;
        syS *= (1 - 0.2 * f2); sxS *= (1 + 0.14 * f2); szS *= (1 + 0.14 * f2);
      }
    }
    marioRig.group.scale.set(sxS, syS, szS);
    marioRig.group.rotation.y = isTitle ? -0.35 : ((!isTitle && p && p.dir < 0) ? Math.PI : 0);
    marioRig.group.rotation.z = (!isTitle && p && Math.abs(p.vx) > 0.05) ? -0.14 : 0;
    marioRig.group.visible = isTitle || !(p && p.invuln > 0 && Math.floor(p.invuln / 3) % 2 === 1);
    marioRig.cape.visible = !isTitle && !!(p && p.fire);

    if (p && p.fire) {
      mats.suit.color.setHex(0xffffff);
      mats.shirt.color.setHex(0xf03020);
    } else {
      mats.suit.color.set(curCity.suitMain);
      mats.shirt.color.set(curCity.hatMain);
    }

    var swing = isTitle ? Math.sin(st.frame * 0.28) * 0.72 : (p && Math.abs(p.vx) > 0.01 ? Math.sin(p.walkAnim * 0.35) * 0.75 : 0);
    marioRig.limbs.legL.rotation.z = swing;
    marioRig.limbs.legR.rotation.z = -swing;
    marioRig.limbs.armL.rotation.z = (!isTitle && p && !p.onGround) ? 2.5 : -swing;
    marioRig.limbs.armR.rotation.z = (!isTitle && p && !p.onGround) ? -0.4 : swing;

    var gY = World.groundBelow(pxPos, pyPos + 0.1);
    if (gY >= 0) {
      shadowMesh.visible = true;
      shadowMesh.position.set(pxPos, gY + 0.02, 0);
      var dist = Math.max(0, pyPos - gY);
      var shScale = Math.max(0.35, 1 - dist * 0.12);
      shadowMesh.scale.set(shScale, shScale, 1);
      shadowMesh.material.opacity = Math.max(0.14, 0.45 - dist * 0.06);
    } else {
      shadowMesh.visible = false;
    }

    // 可视区地形
    var startCol = Math.max(0, Math.floor(camX) - 2);
    var endCol = Math.min(st.mapCols - 1, Math.ceil(camX) + 20);
    var groundIdx = 0;
    var floatIdx = 160;
    var pipeIdx = 0;
    var usedPipes = {};

    for (var b = 0; b < blockPool.length; b++) blockPool[b].visible = false;
    for (var pp = 0; pp < pipePool.length; pp++) pipePool[pp].visible = false;

    for (var c = startCol; c <= endCol; c++) {
      if (st.grid[1][c] === 1 && groundIdx < 160) {
        var gm = blockPool[groundIdx++];
        gm.visible = true;
        gm.scale.set(1, 1, 1);
        gm.position.set(c + 0.5, 0.66, 0);
        gm.material = mats.groundBody;
        gm._cap.visible = true;
      }

      for (var y = 2; y < World.ROWS; y++) {
        var t = st.grid[y][c];
        if (!t || t === 11) continue;
        if (t === 7 && !usedPipes[c]) {
          usedPipes[c] = true;
          if (pipeIdx < pipePool.length) {
            var pipeH = (y - 2) + 1;
            var pg = pipePool[pipeIdx++];
            pg.visible = true;
            pg.position.set(c + 1.0, 2.0, 0);
            pg._body.scale.set(1, pipeH, 1);
            pg._body.position.y = pipeH * 0.5;
            pg._rim.position.y = pipeH - 0.22;
            pg._hole.position.y = pipeH + 0.01;
          }
        } else if (t >= 2 && t <= 6 && floatIdx < blockPool.length) {
          var fm = blockPool[floatIdx++];
          fm.visible = true;
          var bump = st.blockBumps[y + "," + c] || 0;
          var bumpOff = bump > 0 ? Math.sin((bump / 10) * Math.PI) * 0.28 : 0;
          fm.position.set(c + 0.5, y + 0.5 + bumpOff, 0);
          fm.material = (t === 3 || t === 4) ? mats.qBlock : (t === 5 ? mats.emptyBlock : (t === 6 ? mats.stone : mats.brick));
        }
      }
    }

    // 坑位警示路缘与深渊平面
    for (var cb = 0; cb < curbPool.length; cb++) curbPool[cb].visible = false;
    for (var pg3 = 0; pg3 < pitGlowPool.length; pg3++) pitGlowPool[pg3].visible = false;
    var cbUsed = 0, pgUsed = 0;
    var blinkLamp = (Math.floor(st.frame / 14) % 2 === 0) ? 0xff2c18 : 0xffe048;

    for (var k = 0; k < st.pits.length; k++) {
      var pit = st.pits[k];
      if (pit.endCol < startCol - 2 || pit.startCol > endCol + 2) continue;
      var pw = pit.endCol - pit.startCol + 1;
      if (pgUsed < pitGlowPool.length) {
        var pm = pitGlowPool[pgUsed++];
        pm.visible = true;
        pm.scale.set(pw, 1, 1);
        pm.position.set(pit.startCol + pw * 0.5, -0.45 + Math.sin(st.frame * 0.1 + k) * 0.08, 0);
      }
      if (cbUsed + 1 < curbPool.length) {
        var cL = curbPool[cbUsed++];
        cL.visible = true;
        cL.position.set(pit.startCol - 0.22, 2.08, 0);
        cL._lamp.material.color.setHex(blinkLamp);
        var cR = curbPool[cbUsed++];
        cR.visible = true;
        cR.position.set(pit.endCol + 1.22, 2.08, 0);
        cR._lamp.material.color.setHex(blinkLamp);
      }
    }

    // 重庆红油火锅高弹跳板
    for (var si = 0; si < springMeshes.length; si++) springMeshes[si].visible = false;
    if (!isTitle && curCity && curCity.hotpotSpring && st.springs) {
      var spMeshIdx = 0;
      for (var sj = 0; sj < st.springs.length && spMeshIdx < springMeshes.length; sj++) {
        var spObj = st.springs[sj];
        if (spObj.x < startCol - 2 || spObj.x > endCol + 2) continue;
        var sm = springMeshes[spMeshIdx++];
        sm.visible = true;
        var squish = spObj.bounceTimer > 0 ? (1 + Math.sin((spObj.bounceTimer / 16) * Math.PI) * 0.35) : 1;
        sm.position.set(spObj.x, spObj.y, 0);
        sm.scale.set(1.0 / Math.sqrt(squish), squish, 1.0 / Math.sqrt(squish));
      }
    }

    // 杭州西湖荷叶浮台
    for (var li = 0; li < lotusMeshes.length; li++) lotusMeshes[li].visible = false;
    if (!isTitle && curCity && curCity.lotusFloat && st.lotusPads) {
      var lpMeshIdx = 0;
      for (var lj = 0; lj < st.lotusPads.length && lpMeshIdx < lotusMeshes.length; lj++) {
        var lpObj = st.lotusPads[lj];
        if (lpObj.x < startCol - 3 || lpObj.x > endCol + 3) continue;
        var lm = lotusMeshes[lpMeshIdx++];
        lm.visible = true;
        lm.position.set(lpObj.x, lpObj.y - 0.08, 0);
        lm.rotation.y = Math.sin(st.frame * 0.03 + lj) * 0.15;
      }
    }

    // 4 个中国风 3D 牌坊传送门
    for (var pt = 0; pt < portalMeshes.length; pt++) {
      var pmObj = portalMeshes[pt];
      var pData = st.portals[pt];
      if (!pData || isTitle) { pmObj.visible = false; continue; }
      pmObj.visible = true;
      pmObj.position.set(pData.col + 0.5, 2.0, 0);
      pmObj._signMat.map = textures.portalFlags[pData.targetCountry % textures.portalFlags.length];
      pmObj._signMat.needsUpdate = true;
      pmObj._ring.rotation.z = st.frame * 0.08;
      pmObj._ring.material.color.setHex(pData.triggered ? 0x607080 : 0xffe040);
    }

    flagGroup.visible = !isTitle;
    castleGroup.visible = !isTitle;
    if (!isTitle) flagCloth.position.y = st.flagY;

    // 3D 收集物（北京冰糖葫芦 / 其他城金币）
    var cUsed = 0;
    for (var cn = 0; cn < coinPool.length; cn++) coinPool[cn].visible = false;
    if (!isTitle) {
      var isBj = (st.countryIdx === 0);
      for (var ci = 0; ci < st.coinsList.length; ci++) {
        var cObj = st.coinsList[ci];
        if (cObj.taken || cObj.x < startCol || cObj.x > endCol || cUsed >= coinPool.length) continue;
        var cm = coinPool[cUsed++];
        cm.visible = true;
        cm._coin.visible = !isBj;
        cm._tanghulu.visible = isBj;
        cm.position.set(cObj.x, cObj.y + Math.sin(st.frame * 0.1 + ci) * 0.12, 0);
        cm.rotation.y = st.frame * 0.09 + ci;
      }
    }

    // 3D 食人花
    var prUsed = 0;
    for (var pri = 0; pri < piranhaPool.length; pri++) piranhaPool[pri].visible = false;
    if (!isTitle) {
      for (var prj = 0; prj < st.piranhas.length; prj++) {
        var ph = st.piranhas[prj];
        if (!ph.alive || ph.x < startCol - 1 || ph.x > endCol + 1 || prUsed >= piranhaPool.length) continue;
        var prm = piranhaPool[prUsed++];
        prm.visible = (ph.y > ph.baseY - 0.85);
        prm.position.set(ph.x, ph.y, 0);
        prm._mouth.scale.y = 0.6 + 0.6 * Math.abs(Math.sin(st.frame * 0.22));
      }
    }

    // 8 城差异化 3D 敌人
    var eUsed = 0;
    for (var eni = 0; eni < enemyPool.length; eni++) enemyPool[eni].visible = false;
    if (!isTitle) {
      for (var ei = 0; ei < st.enemies.length; ei++) {
        var eObj = st.enemies[ei];
        if (eObj.x < startCol - 2 || eObj.x > endCol + 2 || eUsed >= enemyPool.length) continue;
        var em = enemyPool[eUsed++];
        em.visible = true;
        em.position.set(eObj.x + 0.45, eObj.y, 0);
        em.scale.set(1, eObj.alive ? 1 : 0.25, 1);
        var isKoopa = (eObj.kind === "koopa");
        em._shell.visible = isKoopa;
        em._body.visible = !(isKoopa && eObj.shell);
        em._face.visible = !(isKoopa && eObj.shell);
        em._accRoot.visible = !isKoopa;
        var stepW = Math.sin(st.frame * 0.25 + ei) * 0.1;
        em._footL.position.z = 0.05 + stepW;
        em._footR.position.z = 0.05 - stepW;
        if (eObj.shell && eObj.shellMoving) em.rotation.y += 0.35;
        else em.rotation.y = eObj.vx > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      }
    }

    for (var ii = 0; ii < itemPool.length; ii++) {
      var im = itemPool[ii];
      var it = !isTitle ? st.items[ii] : null;
      im.visible = !!(it && it.alive);
      if (im.visible) {
        im.position.set(it.x + 0.45, it.y, 0);
        im._capMat.color.setHex(it.kind === "1up" ? 0x28b848 : (it.kind === "flower" ? 0xff9020 : 0xe82820));
      }
    }
    for (var fi = 0; fi < firePool.length; fi++) {
      var fm2 = firePool[fi];
      var fb = !isTitle ? st.fireballs[fi] : null;
      fm2.visible = !!fb;
      if (fm2.visible) fm2.position.set(fb.x, fb.y, 0);
    }
    var debrisList = !isTitle && st.brickDebris ? st.brickDebris : [];
    for (var dbi = 0; dbi < debrisPool.length; dbi++) {
      var dm = debrisPool[dbi];
      var db = debrisList[dbi];
      dm.visible = !!db;
      if (dm.visible) {
        dm.position.set(db.x, db.y, db.z);
        dm.rotation.set(db.rx, db.ry, db.rz);
        var fadeS = db.scale * Math.min(1, db.life / 10);
        dm.scale.set(fadeS, fadeS, fadeS);
      }
    }
  }

  function projectToScreen(wx, wy, wz) {
    if (!hasWebGL || !camera || typeof global.THREE === "undefined") {
      return { x: W * 0.5, y: H * 0.4 };
    }
    var v = new global.THREE.Vector3(wx, wy, wz || 0);
    v.project(camera);
    return {
      x: (v.x * 0.5 + 0.5) * W,
      y: (-v.y * 0.5 + 0.5) * H
    };
  }

  function countVisited(mask) {
    var cnt = 0;
    for (var i = 0; i < 8; i++) {
      if (mask & (1 << i)) cnt++;
    }
    return cnt;
  }

  function drawOverlayHUD(st) {
    if (!compCtx) return;
    if (st.mode === "title") return;

    // 仅保留 3D -> 2D 投影得分飘字，主画面无切城弹窗与多余遮挡
    for (var j = 0; j < st.popups.length; j++) {
      var pp = st.popups[j];
      var scr = projectToScreen(pp.x, pp.y, 0);
      var tx = Math.max(40, Math.min(W - 40, scr.x));
      var ty = Math.max(96, Math.min(H - 96, scr.y));
      compCtx.font = "800 14px PingFang SC, monospace";
      compCtx.textAlign = "center";
      compCtx.fillStyle = "rgba(12, 14, 24, 0.85)";
      compCtx.fillText(pp.text, tx + 1.5, ty + 1.5);
      compCtx.fillStyle = pp.color || "#ffffff";
      compCtx.fillText(pp.text, tx, ty);
    }
  }

  function renderFrame() {
    if (!compCtx) return;
    if (compCanvas && compCanvas.parentElement) {
      var cw = compCanvas.parentElement.clientWidth;
      var ch = compCanvas.parentElement.clientHeight;
      if (cw >= 240 && ch >= 240 && (Math.abs(cw - W) > 1 || Math.abs(ch - H) > 1)) {
        resize(cw, ch);
      }
    }
    var st = World.state();
    if (hasWebGL && !glLost) {
      syncSceneFromWorld(st);
      renderer.render(scene, camera);
      compCtx.drawImage(glCanvas, 0, 0, W, H);
    } else {
      var c = Cities.get(st.countryIdx);
      var grad = compCtx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, c.skyTop);
      grad.addColorStop(0.55, c.skyMid || c.skyBot);
      grad.addColorStop(1, c.skyBot);
      compCtx.fillStyle = grad;
      compCtx.fillRect(0, 0, W, H);
      compCtx.fillStyle = c.groundTop;
      compCtx.fillRect(0, H - 140, W, 24);
      compCtx.fillStyle = c.groundBody;
      compCtx.fillRect(0, H - 116, W, 116);
    }
    drawOverlayHUD(st);
  }

  global.MCT3D_RENDERER = global.MWT3D_RENDERER = {
    get W() { return W; },
    get H() { return H; },
    getSize: function () { return { w: W, h: H }; },
    resize: resize,
    init: initThree,
    render: renderFrame,
    canvas: function () { return compCanvas; },
    isWebGL: function () { return hasWebGL && !glLost; }
  };
})(typeof window !== "undefined" ? window : global);
