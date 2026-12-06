(function (root) {
  'use strict';

  var CFG = root.CrashRunConfig || {};
  var THEMES = CFG.themes || [];

  function makeCanvasTex(T, w, h, drawFn) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    var g = c.getContext('2d');
    drawFn(g, w, h);
    var tex = new T.CanvasTexture(c);
    if (T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function createTextures(T) {
    var crate = makeCanvasTex(T, 128, 128, function (g, w, h) {
      g.fillStyle = '#a86528';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#8b4f1b';
      for (var y = 0; y < h; y += 24) {
        g.fillRect(0, y, w, 3);
      }
      g.strokeStyle = '#5c2f0c';
      g.lineWidth = 14;
      g.strokeRect(7, 7, w - 14, h - 14);
      g.beginPath();
      g.moveTo(14, 14);
      g.lineTo(w - 14, h - 14);
      g.moveTo(w - 14, 14);
      g.lineTo(14, h - 14);
      g.stroke();
      g.fillStyle = '#d79647';
      g.fillRect(16, 16, w - 32, 6);
    });

    var bounce = makeCanvasTex(T, 128, 128, function (g, w, h) {
      g.fillStyle = '#c46a1c';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#542608';
      g.lineWidth = 12;
      g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = '#ffffff';
      for (var i = 0; i < 3; i++) {
        var yy = 28 + i * 28;
        g.fillRect(32, yy, w - 64, 10);
      }
      g.beginPath();
      g.moveTo(w / 2, 18);
      g.lineTo(w - 28, 52);
      g.lineTo(28, 52);
      g.closePath();
      g.fillStyle = '#20405a';
      g.fill();
    });

    var countdown = makeCanvasTex(T, 128, 128, function (g, w, h) {
      g.fillStyle = '#b91c1c';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#450a0a';
      g.lineWidth = 12;
      g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = '#ffffff';
      g.fillRect(18, 42, w - 36, 44);
      g.fillStyle = '#7f1d1d';
      g.font = 'bold 30px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('3·2·1', w / 2, h / 2 + 2);
    });

    var hazard = makeCanvasTex(T, 128, 128, function (g, w, h) {
      g.fillStyle = '#15803d';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#052e16';
      g.lineWidth = 12;
      g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(w / 2, 24);
      g.lineTo(w - 26, h - 28);
      g.lineTo(26, h - 28);
      g.closePath();
      g.fill();
      g.fillStyle = '#052e16';
      g.fillRect(w / 2 - 5, 50, 10, 26);
      g.fillRect(w / 2 - 5, 82, 10, 10);
    });

    var road = makeCanvasTex(T, 256, 256, function (g, w, h) {
      g.fillStyle = '#8b633c';
      g.fillRect(0, 0, w, h);
      // 跑道分割缝
      g.fillStyle = '#4f351e';
      g.fillRect(82, 0, 6, h);
      g.fillRect(168, 0, 6, h);
      // 石板横纹
      for (var y = 0; y < h; y += 32) {
        g.fillStyle = 'rgba(0,0,0,0.16)';
        g.fillRect(0, y, w, 3);
        g.fillStyle = 'rgba(255,255,255,0.08)';
        g.fillRect(0, y + 3, w, 2);
      }
      // 随机石斑纹理
      for (var i = 0; i < 65; i++) {
        g.fillStyle = i % 2 === 0 ? 'rgba(42,26,12,0.18)' : 'rgba(220,185,130,0.12)';
        g.fillRect((i * 73) % (w - 16), (i * 47) % (h - 12), 14, 8);
      }
    });
    road.wrapS = T.RepeatWrapping;
    road.wrapT = T.RepeatWrapping;
    road.repeat.set(1, 3);

    var boulder = makeCanvasTex(T, 256, 256, function (g, w, h) {
      g.fillStyle = '#6d6258';
      g.fillRect(0, 0, w, h);
      for (var i = 0; i < 90; i++) {
        g.fillStyle = i % 3 === 0 ? '#4e453d' : (i % 3 === 1 ? '#877a6e' : '#3a332d');
        g.beginPath();
        g.arc((i * 59) % w, (i * 97) % h, 10 + (i % 18), 0, Math.PI * 2);
        g.fill();
      }
      g.strokeStyle = '#2d2621';
      g.lineWidth = 4;
      for (var k = 0; k < 8; k++) {
        g.beginPath();
        g.moveTo((k * 37) % w, 0);
        g.lineTo(((k * 83) + 40) % w, h);
        g.stroke();
      }
    });

    return {
      crate: crate,
      bounce: bounce,
      countdown: countdown,
      hazard: hazard,
      road: road,
      boulder: boulder
    };
  }

  function buildCrashRig(T) {
    var rootGrp = new T.Group();
    var bodyGrp = new T.Group();
    rootGrp.add(bodyGrp);

    var matOrange = new T.MeshLambertMaterial({ color: 0xe85a1b });
    var matBelly = new T.MeshLambertMaterial({ color: 0xf4b678 });
    var matPants = new T.MeshLambertMaterial({ color: 0x1e4d9b });
    var matShoe = new T.MeshLambertMaterial({ color: 0xb91c1c });
    var matGlove = new T.MeshLambertMaterial({ color: 0xf8fafc });
    var matHair = new T.MeshLambertMaterial({ color: 0x3b1d0f });
    var matNose = new T.MeshLambertMaterial({ color: 0x111827 });

    // 躯干与胸腹
    var torso = new T.Mesh(new T.BoxGeometry(0.76, 0.72, 0.48), matOrange);
    torso.position.y = 0.88;
    bodyGrp.add(torso);

    var belly = new T.Mesh(new T.BoxGeometry(0.56, 0.56, 0.1), matBelly);
    belly.position.set(0, 0.86, 0.22);
    bodyGrp.add(belly);

    // 蓝牛仔短裤
    var pelvis = new T.Mesh(new T.BoxGeometry(0.68, 0.34, 0.46), matPants);
    pelvis.position.y = 0.44;
    bodyGrp.add(pelvis);

    // 头部与特征鼻子/眼睛/耳朵/莫西干
    var head = new T.Mesh(new T.BoxGeometry(0.66, 0.56, 0.56), matOrange);
    head.position.set(0, 1.52, 0.04);
    bodyGrp.add(head);

    var snout = new T.Mesh(new T.BoxGeometry(0.46, 0.24, 0.34), matBelly);
    snout.position.set(0, 1.4, 0.36);
    bodyGrp.add(snout);

    var nose = new T.Mesh(new T.SphereGeometry(0.09, 10, 10), matNose);
    nose.position.set(0, 1.48, 0.54);
    bodyGrp.add(nose);

    var eyeL = new T.Mesh(new T.BoxGeometry(0.16, 0.18, 0.06), matGlove);
    eyeL.position.set(-0.15, 1.58, 0.32);
    var eyeR = eyeL.clone();
    eyeR.position.x = 0.15;
    bodyGrp.add(eyeL, eyeR);

    var pupilL = new T.Mesh(new T.BoxGeometry(0.07, 0.09, 0.04), matNose);
    pupilL.position.set(-0.14, 1.57, 0.35);
    var pupilR = pupilL.clone();
    pupilR.position.x = 0.14;
    bodyGrp.add(pupilL, pupilR);

    var earL = new T.Mesh(new T.ConeGeometry(0.12, 0.34, 6), matOrange);
    earL.position.set(-0.36, 1.78, 0);
    earL.rotation.z = 0.48;
    var earR = earL.clone();
    earR.position.x = 0.36;
    earR.rotation.z = -0.48;
    bodyGrp.add(earL, earR);

    var mohawk = new T.Mesh(new T.BoxGeometry(0.2, 0.24, 0.34), matHair);
    mohawk.position.set(0, 1.88, -0.02);
    bodyGrp.add(mohawk);

    // 手臂与白手套
    var armL = new T.Group();
    armL.position.set(-0.46, 1.15, 0);
    var armLMesh = new T.Mesh(new T.BoxGeometry(0.18, 0.44, 0.18), matOrange);
    armLMesh.position.y = -0.18;
    var gloveL = new T.Mesh(new T.SphereGeometry(0.15, 10, 10), matGlove);
    gloveL.position.y = -0.42;
    armL.add(armLMesh, gloveL);
    bodyGrp.add(armL);

    var armR = armL.clone();
    armR.position.x = 0.46;
    bodyGrp.add(armR);

    // 腿部与大红鞋
    var legL = new T.Group();
    legL.position.set(-0.19, 0.36, 0);
    var legLMesh = new T.Mesh(new T.BoxGeometry(0.22, 0.26, 0.24), matPants);
    legLMesh.position.y = -0.12;
    var shoeL = new T.Mesh(new T.BoxGeometry(0.26, 0.16, 0.42), matShoe);
    shoeL.position.set(0, -0.28, 0.08);
    legL.add(legLMesh, shoeL);
    bodyGrp.add(legL);

    var legR = legL.clone();
    legR.position.x = 0.19;
    bodyGrp.add(legR);

    // 旋风大回转光环特效
    var spinRing = new T.Mesh(
      new T.TorusGeometry(1.12, 0.11, 8, 24),
      new T.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.85 })
    );
    spinRing.rotation.x = Math.PI / 2;
    spinRing.position.y = 0.9;
    spinRing.visible = false;
    rootGrp.add(spinRing);

    // 阿库阿库守护面具随身模型
    var maskGrp = new T.Group();
    var maskFace = new T.Mesh(new T.BoxGeometry(0.36, 0.44, 0.12), new T.MeshLambertMaterial({ color: 0x7c3f16 }));
    var feather1 = new T.Mesh(new T.BoxGeometry(0.1, 0.22, 0.08), new T.MeshLambertMaterial({ color: 0x16a34a }));
    feather1.position.set(-0.1, 0.3, 0);
    var feather2 = new T.Mesh(new T.BoxGeometry(0.1, 0.26, 0.08), new T.MeshLambertMaterial({ color: 0xdc2626 }));
    feather2.position.set(0.02, 0.33, 0);
    var feather3 = new T.Mesh(new T.BoxGeometry(0.1, 0.2, 0.08), new T.MeshLambertMaterial({ color: 0x2563eb }));
    feather3.position.set(0.14, 0.29, 0);
    maskGrp.add(maskFace, feather1, feather2, feather3);
    rootGrp.add(maskGrp);

    return {
      root: rootGrp,
      body: bodyGrp,
      armL: armL,
      armR: armR,
      legL: legL,
      legR: legR,
      spinRing: spinRing,
      mask: maskGrp
    };
  }

  function CrashBoulderRenderer(canvasEl, recCanvasEl) {
    this.canvas = canvasEl;
    this.recCanvas = recCanvasEl;
    this.recCtx = recCanvasEl ? recCanvasEl.getContext('2d') : null;
    this.hasWebGL = false;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.textures = null;
    this.particles = [];
    this.boulderDust = [];
    this.floatTexts = [];
    this.roadSegments = [];
    this.entityMeshes = {};
    this.lastTheme = -1;
    this.width = 393;
    this.height = 852;

    this.initWebGL();
  }

  CrashBoulderRenderer.prototype.initWebGL = function () {
    var T = root.THREE;
    if (!T || !this.canvas) return;
    try {
      this.renderer = new T.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true
      });
      this.renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2));
      this.scene = new T.Scene();
      this.scene.background = new T.Color(0x1f5f57);
      this.scene.fog = new T.Fog(0x22685e, 26, 95);

      this.camera = new T.PerspectiveCamera(60, 393 / 852, 0.5, 160);
      this.textures = createTextures(T);

      var hemi = new T.HemisphereLight(0xfffbeb, 0x1e293b, 0.95);
      this.scene.add(hemi);
      var dir = new T.DirectionalLight(0xffffff, 0.88);
      dir.position.set(8, 18, 14);
      this.scene.add(dir);

      this.rig = buildCrashRig(T);
      this.scene.add(this.rig.root);

      // 巨型追尾滚石（本体 + 突出石棱增加滚动感）
      this.boulderGrp = new T.Group();
      this.boulderMat = new T.MeshLambertMaterial({ map: this.textures.boulder, color: 0xffffff });
      var sphere = new T.Mesh(new T.IcosahedronGeometry(2.35, 2), this.boulderMat);
      this.boulderGrp.add(sphere);
      var nubGeo = new T.DodecahedronGeometry(0.7, 0);
      for (var n = 0; n < 8; n++) {
        var nub = new T.Mesh(nubGeo, this.boulderMat);
        var phi = (n / 8) * Math.PI * 2;
        var theta = (n % 2 === 0 ? 0.5 : -0.5);
        nub.position.set(Math.cos(phi) * 1.95, Math.sin(theta) * 1.75, Math.sin(phi) * 1.95);
        this.boulderGrp.add(nub);
      }
      this.scene.add(this.boulderGrp);

      // 角色脚底投影
      this.shadowMesh = new T.Mesh(
        new T.CircleGeometry(0.72, 16),
        new T.MeshBasicMaterial({ color: 0x090d16, transparent: true, opacity: 0.42 })
      );
      this.shadowMesh.rotation.x = -Math.PI / 2;
      this.shadowMesh.position.y = 0.03;
      this.scene.add(this.shadowMesh);

      // 循环跑道段（14 段 x 10m = 140m 连续覆盖）
      this.roadMat = new T.MeshLambertMaterial({ map: this.textures.road });
      this.trimMat = new T.MeshLambertMaterial({ color: 0x3b6e35 });
      this.pillarMat = new T.MeshLambertMaterial({ color: 0x5c4732 });
      this.torchMat = new T.MeshBasicMaterial({ color: 0xf59e0b });

      var laneGeo = new T.BoxGeometry(2.3, 0.9, 10.05);
      var wallGeo = new T.BoxGeometry(1.1, 1.5, 10.05);
      var pillarGeo = new T.BoxGeometry(0.9, 3.6, 0.9);
      var flameGeo = new T.SphereGeometry(0.32, 8, 8);

      for (var s = 0; s < 14; s++) {
        var segGrp = new T.Group();
        var lanes = [];
        for (var l = -1; l <= 1; l++) {
          var lMesh = new T.Mesh(laneGeo, this.roadMat);
          lMesh.position.set(-l * 2.35, -0.45, 0);
          segGrp.add(lMesh);
          lanes.push({ lane: l, mesh: lMesh });
        }
        var wallL = new T.Mesh(wallGeo, this.trimMat);
        wallL.position.set(-4.15, 0.15, 0);
        var wallR = wallL.clone();
        wallR.position.x = 4.15;
        segGrp.add(wallL, wallR);

        if (s % 2 === 0) {
          var pL = new T.Mesh(pillarGeo, this.pillarMat);
          pL.position.set(-4.4, 1.8, 0);
          var fL = new T.Mesh(flameGeo, this.torchMat);
          fL.position.set(-4.4, 3.85, 0);
          var pR = pL.clone();
          pR.position.x = 4.4;
          var fR = fL.clone();
          fR.position.x = 4.4;
          segGrp.add(pL, fL, pR, fR);
        }

        segGrp.position.z = (s - 2) * 10;
        this.scene.add(segGrp);
        this.roadSegments.push({ grp: segGrp, lanes: lanes, baseZ: (s - 2) * 10 });
      }

      // 预先构造常用几何与材质以复用
      this.geos = {
        box: new T.BoxGeometry(1.38, 1.38, 1.38),
        wumpa: new T.SphereGeometry(0.42, 12, 10),
        leaf: new T.ConeGeometry(0.14, 0.35, 5),
        bar: new T.BoxGeometry(2.1, 0.65, 0.65),
        post: new T.BoxGeometry(0.24, 2.2, 0.24),
        maskFace: new T.BoxGeometry(0.62, 0.78, 0.2),
        debris: new T.BoxGeometry(0.32, 0.18, 0.12)
      };
      this.mats = {
        crate: new T.MeshLambertMaterial({ map: this.textures.crate }),
        bounce: new T.MeshLambertMaterial({ map: this.textures.bounce }),
        countdown: new T.MeshLambertMaterial({ map: this.textures.countdown }),
        hazard: new T.MeshLambertMaterial({ map: this.textures.hazard }),
        wumpa: new T.MeshPhongMaterial({ color: 0xea580c, emissive: 0x6b2100, shininess: 65 }),
        leaf: new T.MeshLambertMaterial({ color: 0x16a34a }),
        bar: new T.MeshLambertMaterial({ color: 0x5c3a1e }),
        mask: new T.MeshLambertMaterial({ color: 0xd97706, emissive: 0x451a03 }),
        debris: new T.MeshLambertMaterial({ color: 0xb46927 })
      };

      this.hasWebGL = true;
    } catch (e) {
      this.hasWebGL = false;
    }
  };

  CrashBoulderRenderer.prototype.resize = function (w, h) {
    this.width = Math.max(200, Math.floor(w || 393));
    this.height = Math.max(300, Math.floor(h || 852));
    if (this.hasWebGL && this.renderer && this.camera) {
      this.renderer.setSize(this.width, this.height, false);
      this.camera.aspect = this.width / this.height;
      this.camera.updateProjectionMatrix();
    }
  };

  CrashBoulderRenderer.prototype.clearEntities = function () {
    var i;
    if (this.hasWebGL && this.scene) {
      var keys = Object.keys(this.entityMeshes);
      for (i = 0; i < keys.length; i++) {
        this.scene.remove(this.entityMeshes[keys[i]]);
        delete this.entityMeshes[keys[i]];
      }
      for (i = this.particles.length - 1; i >= 0; i--) {
        this.scene.remove(this.particles[i].mesh);
      }
    }
    this.particles.length = 0;
    this.floatTexts.length = 0;
  };

  CrashBoulderRenderer.prototype.applyTheme = function (themeIdx) {
    if (!this.hasWebGL || this.lastTheme === themeIdx) return;
    this.lastTheme = themeIdx;
    var th = THEMES[themeIdx] || THEMES[0];
    if (!th) return;
    var T = root.THREE;
    this.scene.background = new T.Color(th.skyBottom);
    this.scene.fog.color = new T.Color(th.fogColor);
    this.roadMat.color = new T.Color(th.groundColor);
    this.trimMat.color = new T.Color(th.trimColor);
    this.boulderMat.color = new T.Color(th.boulderColor);
  };

  CrashBoulderRenderer.prototype.spawnSmashParticles = function (x, y, z, colorHex) {
    if (!this.hasWebGL) return;
    var T = root.THREE;
    var mat = colorHex ? new T.MeshLambertMaterial({ color: colorHex }) : this.mats.debris;
    for (var i = 0; i < 8; i++) {
      var m = new T.Mesh(this.geos.debris, mat);
      m.position.set(x, y + 0.3, z);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 9,
        vy: 4 + Math.random() * 6,
        vz: (Math.random() - 0.5) * 7,
        life: 0.55
      });
    }
  };

  CrashBoulderRenderer.prototype.addFloatText = function (text, color) {
    this.floatTexts.push({ text: text, color: color || '#ffffff', life: 0.9, maxLife: 0.9 });
  };

  CrashBoulderRenderer.prototype.createEntityMesh = function (ent) {
    var T = root.THREE;
    var m;
    if (ent.kind === 'crate') {
      m = new T.Mesh(this.geos.box, this.mats.crate);
      m.position.set(ent.x, 0.7, ent.z);
    } else if (ent.kind === 'bounce') {
      m = new T.Mesh(this.geos.box, this.mats.bounce);
      m.position.set(ent.x, 0.7, ent.z);
    } else if (ent.kind === 'countdown') {
      m = new T.Mesh(this.geos.box, this.mats.countdown.clone());
      m.position.set(ent.x, 0.7, ent.z);
    } else if (ent.kind === 'hazard') {
      m = new T.Mesh(this.geos.box, this.mats.hazard);
      m.position.set(ent.x, 0.7, ent.z);
    } else if (ent.kind === 'wumpa') {
      m = new T.Group();
      var fruit = new T.Mesh(this.geos.wumpa, this.mats.wumpa);
      var leaf = new T.Mesh(this.geos.leaf, this.mats.leaf);
      leaf.position.y = 0.45;
      m.add(fruit, leaf);
      m.position.set(ent.x, ent.y, ent.z);
    } else if (ent.kind === 'mask') {
      m = new T.Mesh(this.geos.maskFace, this.mats.mask);
      m.position.set(ent.x, ent.y, ent.z);
    } else if (ent.kind === 'bar') {
      m = new T.Group();
      var beam = new T.Mesh(this.geos.bar, this.mats.bar);
      beam.position.y = 1.45;
      var pL = new T.Mesh(this.geos.post, this.mats.bar);
      pL.position.set(-0.95, 1.0, 0);
      var pR = pL.clone();
      pR.position.x = 0.95;
      m.add(beam, pL, pR);
      m.position.set(ent.x, 0, ent.z);
    }
    if (m) this.scene.add(m);
    return m;
  };

  CrashBoulderRenderer.prototype.syncEntities = function (sim) {
    var activeIds = {};
    var i, ent, mesh;
    for (i = 0; i < sim.entities.length; i++) {
      ent = sim.entities[i];
      if (!ent.alive) continue;
      if (ent.z < sim.player.z - 10 || ent.z > sim.player.z + 80) continue;
      activeIds[ent.id] = true;
      mesh = this.entityMeshes[ent.id];
      if (!mesh) {
        mesh = this.createEntityMesh(ent);
        if (mesh) this.entityMeshes[ent.id] = mesh;
      }
      if (mesh) {
        if (ent.kind === 'wumpa' || ent.kind === 'mask') {
          mesh.rotation.y = sim.time * 3.2 + ent.id;
          mesh.position.y = ent.y + Math.sin(sim.time * 4.5 + ent.id) * 0.14;
        } else if (ent.kind === 'countdown' && ent.triggered) {
          var pulse = Math.sin(sim.time * 28) > 0;
          mesh.material.emissive.setHex(pulse ? 0xef4444 : 0x000000);
          var sc = pulse ? 1.09 : 0.96;
          mesh.scale.set(sc, sc, sc);
        }
      }
    }
    var keys = Object.keys(this.entityMeshes);
    for (i = 0; i < keys.length; i++) {
      var id = keys[i];
      if (!activeIds[id]) {
        this.scene.remove(this.entityMeshes[id]);
        delete this.entityMeshes[id];
      }
    }
  };

  CrashBoulderRenderer.prototype.updateParticles = function (dt) {
    for (var i = this.particles.length - 1; i >= 0; i--) {
      var p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy -= 22 * dt;
      p.mesh.rotation.x += 12 * dt;
      p.mesh.rotation.y += 9 * dt;
    }
  };

  CrashBoulderRenderer.prototype.render = function (sim, dt) {
    var safeDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
    for (var fi = this.floatTexts.length - 1; fi >= 0; fi--) {
      this.floatTexts[fi].life -= safeDt;
      if (this.floatTexts[fi].life <= 0) this.floatTexts.splice(fi, 1);
    }

    if (this.hasWebGL) {
      this.applyTheme(sim.themeIdx);
      var p = sim.player;

      // 更新角色动作骨骼
      this.rig.root.position.set(p.x, p.y, p.z);
      this.rig.root.rotation.z = p.tilt;
      if (p.spinTimer > 0 || sim.rushTimer > 0) {
        this.rig.body.rotation.y = p.spinAngle;
        this.rig.spinRing.visible = true;
        this.rig.spinRing.rotation.z += safeDt * 18;
      } else {
        this.rig.body.rotation.y = 0;
        this.rig.spinRing.visible = false;
      }

      if (p.slideTimer > 0) {
        this.rig.body.rotation.x = -0.95;
        this.rig.body.position.y = -0.25;
      } else {
        this.rig.body.rotation.x = 0.14;
        this.rig.body.position.y = Math.abs(Math.sin(p.runCycle)) * 0.1;
      }

      var swing = p.grounded ? Math.sin(p.runCycle) * 0.78 : 0.45;
      this.rig.legL.rotation.x = swing;
      this.rig.legR.rotation.x = -swing;
      this.rig.armL.rotation.x = -swing * 0.9;
      this.rig.armR.rotation.x = swing * 0.9;

      // 守护面具环绕
      if (sim.masks > 0) {
        this.rig.mask.visible = true;
        var ang = sim.time * 4.2;
        this.rig.mask.position.set(Math.cos(ang) * 0.95, 1.35 + Math.sin(ang * 2) * 0.12, Math.sin(ang) * 0.95);
        this.rig.mask.rotation.y = -ang;
      } else {
        this.rig.mask.visible = false;
      }

      // 闪烁提示短暂保护态
      this.rig.root.visible = !(sim.invulnTimer > 0 && Math.floor(sim.invulnTimer * 16) % 2 === 0);

      // 巨石位置与翻滚（位于玩家身后并贴地压迫）
      var bBounce = Math.abs(Math.sin(sim.boulder.bouncePhase)) * 0.22;
      this.boulderGrp.position.set(p.x * 0.55, 2.2 + bBounce, sim.boulder.z);
      this.boulderGrp.rotation.x = sim.boulder.rotX;

      this.shadowMesh.position.set(p.x, 0.03, p.z);
      var shScale = Math.max(0.45, 1 - p.y * 0.16);
      this.shadowMesh.scale.set(shScale, shScale, 1);

      // 滚动跑道段与深渊断口控制
      var minSegZ = Math.floor(p.z / 10) * 10 - 20;
      for (var si = 0; si < this.roadSegments.length; si++) {
        var seg = this.roadSegments[si];
        var segZ = minSegZ + si * 10;
        seg.grp.position.z = segZ;
        for (var li = 0; li < seg.lanes.length; li++) {
          var lObj = seg.lanes[li];
          var hasPit = false;
          for (var pi = 0; pi < sim.pits.length; pi++) {
            var pit = sim.pits[pi];
            if (pit.lane === lObj.lane && pit.zStart < segZ + 4.5 && pit.zEnd > segZ - 4.5) {
              hasPit = true;
              break;
            }
          }
          lObj.mesh.visible = !hasPit;
        }
      }

      this.syncEntities(sim);
      this.updateParticles(safeDt);

      // 高俯视后方追尾相机：古惑狼背对玩家朝远方(+Z)狂奔，前方箱阵从远方迎面而来，巨石在底部身后翻滚紧追
      var shakeX = sim.shake > 0 ? (Math.random() - 0.5) * sim.shake * 0.7 : 0;
      var shakeY = sim.shake > 0 ? (Math.random() - 0.5) * sim.shake * 0.5 : 0;
      this.camera.position.set(p.x * 0.42 + shakeX, 9.2 + p.y * 0.35 + shakeY, p.z - 10.4);
      this.camera.lookAt(p.x * 0.46, 1.25 + p.y * 0.25, p.z + 9.5);

      this.renderer.render(this.scene, this.camera);
    } else {
      this.renderFallback2D(sim);
    }

    this.drawRecordingComposite(sim);
  };

  CrashBoulderRenderer.prototype.renderFallback2D = function (sim) {
    if (!this.canvas) return;
    var g = this.canvas.getContext('2d');
    if (!g) return;
    var w = this.canvas.width || 393;
    var h = this.canvas.height || 852;
    var th = THEMES[sim.themeIdx] || THEMES[0];
    g.fillStyle = th.skyBottom;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#6d4c2f';
    g.beginPath();
    g.moveTo(w * 0.34, h * 0.22);
    g.lineTo(w * 0.66, h * 0.22);
    g.lineTo(w * 0.94, h);
    g.lineTo(w * 0.06, h);
    g.closePath();
    g.fill();
    g.fillStyle = '#ea580c';
    g.beginPath();
    g.arc(w / 2 + (-sim.player.x * 22), h * 0.66 - sim.player.y * 18, 20, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#57534e';
    g.beginPath();
    g.arc(w / 2, h * 0.88, 66, 0, Math.PI * 2);
    g.fill();
  };

  CrashBoulderRenderer.prototype.drawRecordingComposite = function (sim) {
    var g = this.recCtx;
    if (!g || !this.recCanvas) return;
    var rw = this.recCanvas.width; // 384
    var rh = this.recCanvas.height; // 832
    g.clearRect(0, 0, rw, rh);
    if (this.canvas && this.canvas.width > 0 && this.canvas.height > 0) {
      g.drawImage(this.canvas, 0, 0, rw, rh);
    }

    // 合成顶部战绩状态条（深底高对比度纯白文字）
    g.fillStyle = 'rgba(15, 23, 42, 0.78)';
    g.fillRect(12, 56, rw - 24, 54);
    g.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    g.lineWidth = 1;
    g.strokeRect(12, 56, rw - 24, 54);

    g.fillStyle = '#ffffff';
    g.font = 'bold 16px sans-serif';
    g.textAlign = 'left';
    g.fillText('里程 ' + sim.distance + 'm', 24, 80);
    g.font = '13px sans-serif';
    g.fillText('芒果 ' + sim.wumpas + '  碎箱 ' + sim.cratesSmashed, 24, 100);

    var gapPct = Math.max(0, Math.min(1, (sim.boulder.gap - 1.2) / 6.5));
    g.textAlign = 'right';
    g.fillStyle = gapPct < 0.35 ? '#fca5a5' : '#ffffff';
    g.font = 'bold 14px sans-serif';
    g.fillText('巨石距 ' + sim.boulder.gap.toFixed(1) + 'm', rw - 24, 80);
    g.fillStyle = 'rgba(255,255,255,0.22)';
    g.fillRect(rw - 124, 90, 100, 8);
    g.fillStyle = gapPct < 0.35 ? '#ef4444' : '#38bdf8';
    g.fillRect(rw - 124, 90, Math.floor(100 * gapPct), 8);

    // 浮空连击提示
    if (sim.combo >= 2) {
      g.textAlign = 'center';
      g.fillStyle = 'rgba(15, 23, 42, 0.8)';
      g.fillRect(rw / 2 - 70, 120, 140, 28);
      g.fillStyle = '#ffffff';
      g.font = 'bold 15px sans-serif';
      g.fillText('旋风连击 x' + sim.combo, rw / 2, 139);
    }
  };

  root.CrashBoulderRenderer = CrashBoulderRenderer;
})(typeof window !== 'undefined' ? window : globalThis);
