(function (root) {
  'use strict';

  var App = (root.GeoDashApp = root.GeoDashApp || {});

  var CUBE_SIZE = 34;
  var GROUND_Y = 0;       // 相对地面高度 (0 为地面顶面，向上为正)
  var CEIL_Y = 340;       // 天花板高度（重力反转或飞船模式上限）
  var GRAVITY = 2650;     // 重力加速度 px/s^2
  var JUMP_VEL = 795;     // 起跳初速度 px/s
  var PAD_VEL = 1090;     // 跳板弹射速度
  var ORB_VEL = 780;      // 空中跳环弹射速度
  var SHIP_THRUST = 1950; // 飞船向上推力
  var SHIP_GRAV = 1280;   // 飞船重力

  // 障碍与机关类型:
  // 'spike'      : 正立尖刺 (x, y, w, h)
  // 'cspike'     : 倒立尖刺（挂天花板/平台底）
  // 'block'      : 方块平台 (x, y, w, h)
  // 'pad-yellow' : 黄色高弹跳板
  // 'pad-blue'   : 蓝色重力反转跳板
  // 'orb-yellow' : 黄色空中跳环
  // 'orb-blue'   : 蓝色重力反转跳环
  // 'portal-ship': 切换飞船传送门
  // 'portal-cube': 切回方块传送门
  // 'portal-flip': 重力反转传送门 (dir: -1 倒立 / 1 正立)

  function buildLevelObjects(levelIdx) {
    var objs = [];
    var x = 620;

    function addSpike(px, py, count) {
      count = count || 1;
      for (var i = 0; i < count; i++) {
        objs.push({ type: 'spike', x: px + i * 32, y: py || 0, w: 32, h: 34 });
      }
    }
    function addCSpike(px, py, count) {
      count = count || 1;
      for (var i = 0; i < count; i++) {
        objs.push({ type: 'cspike', x: px + i * 32, y: py, w: 32, h: 34 });
      }
    }
    function addBlock(px, py, w, h) {
      objs.push({ type: 'block', x: px, y: py, w: w || 40, h: h || 40 });
    }
    function addPad(px, py, kind) {
      objs.push({ type: kind || 'pad-yellow', x: px, y: py || 0, w: 36, h: 12, used: false });
    }
    function addOrb(px, py, kind) {
      objs.push({ type: kind || 'orb-yellow', x: px, y: py, r: 17, used: false });
    }
    function addPortal(px, kind, dir) {
      objs.push({ type: kind, x: px, y: 0, w: 38, h: CEIL_Y, dir: dir || 1, used: false });
    }

    if (levelIdx === 0) {
      // 关卡1：霓虹序曲（入门节奏，单刺、台阶、双刺、黄跳板、黄跳环）
      addSpike(620, 0, 1);
      addSpike(980, 0, 1);
      addBlock(1340, 0, 46, 38);
      addBlock(1460, 0, 46, 76);
      addBlock(1580, 0, 46, 114);
      addSpike(1980, 0, 2);
      addPad(2360, 0, 'pad-yellow');
      addBlock(2540, 110, 140, 32);
      addSpike(2610, 142, 1);
      addSpike(3020, 0, 2);
      addBlock(3380, 0, 120, 42);
      addSpike(3420, 42, 1);
      addOrb(3760, 95, 'orb-yellow');
      addSpike(3740, 0, 3);
      addBlock(4180, 0, 80, 40);
      addBlock(4340, 0, 80, 80);
      addBlock(4500, 0, 80, 40);
      addSpike(4860, 0, 2);
      addPad(5220, 0, 'pad-yellow');
      addBlock(5420, 120, 180, 30);
      addOrb(5740, 165, 'orb-yellow');
      addSpike(5710, 0, 3);
      // 中段小飞船体验
      addPortal(6200, 'portal-ship');
      addBlock(6650, 0, 70, 100);
      addBlock(7050, 200, 70, 140);
      addBlock(7450, 0, 70, 130);
      addBlock(7850, 190, 70, 150);
      addBlock(8250, 0, 70, 110);
      addPortal(8650, 'portal-cube');
      // 尾段经典连跳
      addSpike(9100, 0, 1);
      addSpike(9460, 0, 2);
      addBlock(9860, 0, 46, 42);
      addOrb(10120, 110, 'orb-yellow');
      addSpike(10090, 0, 3);
      addPad(10550, 0, 'pad-yellow');
      addBlock(10760, 125, 160, 32);
      addSpike(11260, 0, 2);
      addBlock(11680, 0, 56, 44);
      addBlock(11840, 0, 56, 88);
      addSpike(12280, 0, 2);
      addOrb(12680, 95, 'orb-yellow');
      addSpike(12650, 0, 3);
      addSpike(13200, 0, 2);
      addBlock(13650, 0, 110, 42);
      addSpike(14080, 0, 2);
    } else if (levelIdx === 1) {
      // 关卡2：时空反转（引入蓝垫、蓝跳环、重力反转门与飞船交替）
      addSpike(640, 0, 2);
      addBlock(1020, 0, 90, 42);
      addPad(1050, 42, 'pad-blue');
      // 倒立天花板段
      addCSpike(1420, CEIL_Y - 34, 2);
      addBlock(1820, CEIL_Y - 46, 120, 46);
      addCSpike(1865, CEIL_Y - 80, 1);
      addOrb(2260, CEIL_Y - 105, 'orb-blue');
      addCSpike(2220, CEIL_Y - 34, 3);
      // 回到正立
      addSpike(2680, 0, 2);
      addPad(3060, 0, 'pad-yellow');
      addBlock(3280, 120, 160, 32);
      addOrb(3600, 165, 'orb-blue');
      addCSpike(3980, CEIL_Y - 34, 2);
      addPortal(4420, 'portal-flip', 1);
      addSpike(4820, 0, 2);
      // 飞船通道
      addPortal(5240, 'portal-ship');
      addBlock(5680, 0, 64, 125);
      addBlock(6080, 200, 64, 140);
      addBlock(6480, 0, 64, 145);
      addBlock(6880, 185, 64, 155);
      addSpike(7280, 0, 2);
      addCSpike(7280, CEIL_Y - 34, 2);
      addPortal(7720, 'portal-cube');
      // 双重跳跃冲刺
      addSpike(8160, 0, 2);
      addBlock(8540, 0, 48, 44);
      addBlock(8700, 0, 48, 88);
      addOrb(8980, 150, 'orb-yellow');
      addSpike(8950, 0, 3);
      addPad(9420, 0, 'pad-blue');
      addCSpike(9820, CEIL_Y - 34, 2);
      addBlock(10220, CEIL_Y - 52, 130, 52);
      addPortal(10680, 'portal-flip', 1);
      addSpike(11100, 0, 2);
      addOrb(11520, 95, 'orb-yellow');
      addSpike(11490, 0, 3);
      addPad(11980, 0, 'pad-yellow');
      addBlock(12200, 125, 180, 32);
      addSpike(12720, 0, 2);
      addPortal(13150, 'portal-ship');
      addBlock(13600, 0, 64, 135);
      addBlock(14020, 195, 64, 145);
      addBlock(14440, 0, 64, 145);
      addPortal(14900, 'portal-cube');
      addSpike(15380, 0, 2);
      addOrb(15800, 100, 'orb-yellow');
      addSpike(15770, 0, 3);
      addSpike(16350, 0, 2);
    } else if (levelIdx === 2) {
      // 关卡3：极限超频（高密度三连刺、连续跳环、飞船穿针）
      addSpike(620, 0, 2);
      addOrb(980, 95, 'orb-yellow');
      addSpike(950, 0, 3);
      addBlock(1360, 0, 50, 46);
      addBlock(1510, 0, 50, 92);
      addBlock(1660, 0, 50, 138);
      addPad(1670, 138, 'pad-blue');
      addCSpike(2080, CEIL_Y - 34, 3);
      addOrb(2480, CEIL_Y - 105, 'orb-blue');
      addCSpike(2440, CEIL_Y - 34, 3);
      addSpike(2860, 0, 3);
      addOrb(2890, 95, 'orb-yellow');
      addPad(3300, 0, 'pad-yellow');
      addBlock(3520, 130, 140, 32);
      addOrb(3820, 175, 'orb-yellow');
      addSpike(3790, 0, 3);
      addPortal(4240, 'portal-ship');
      for (var s = 0; s < 6; s++) {
        var bx = 4680 + s * 420;
        if (s % 2 === 0) {
          addBlock(bx, 0, 60, 145 + (s % 3) * 15);
          addBlock(bx, 275, 60, 65);
        } else {
          addBlock(bx, 185 - (s % 2) * 15, 60, 155);
          addBlock(bx, 0, 60, 55);
        }
      }
      addPortal(7260, 'portal-cube');
      addSpike(7680, 0, 2);
      addOrb(8060, 95, 'orb-yellow');
      addSpike(8030, 0, 3);
      addPad(8460, 0, 'pad-blue');
      addCSpike(8880, CEIL_Y - 34, 2);
      addBlock(9260, CEIL_Y - 56, 120, 56);
      addOrb(9580, CEIL_Y - 125, 'orb-blue');
      addSpike(9980, 0, 2);
      addBlock(10380, 0, 56, 48);
      addSpike(10560, 0, 2);
      addOrb(10960, 98, 'orb-yellow');
      addSpike(10930, 0, 3);
      addPortal(11420, 'portal-ship');
      for (var k = 0; k < 5; k++) {
        var kx = 11850 + k * 410;
        addBlock(kx, k % 2 === 0 ? 0 : 190, 60, 150);
      }
      addPortal(14000, 'portal-cube');
      addSpike(14460, 0, 2);
      addPad(14880, 0, 'pad-yellow');
      addBlock(15100, 130, 160, 32);
      addOrb(15420, 175, 'orb-yellow');
      addSpike(15390, 0, 3);
      addSpike(15900, 0, 3);
      addOrb(15930, 95, 'orb-yellow');
      addBlock(16420, 0, 80, 48);
      addBlock(16660, 0, 80, 96);
      addSpike(17120, 0, 2);
      addOrb(17560, 95, 'orb-yellow');
      addSpike(17530, 0, 3);
      addSpike(18200, 0, 2);
    }

    return objs;
  }

  function createEngine() {
    var levelIdx = 0;
    var levelCfg = App.Config.levels[0];
    var objects = [];
    var particles = [];
    var trail = [];
    var checkpoints = [];

    var state = 'ready'; // 'ready' | 'playing' | 'dead' | 'won'
    var practiceMode = false;
    var attempts = 1;
    var deadTimer = 0;
    var checkpointTimer = 0;
    var endlessNextX = 720;
    var endlessSeed = 1337;

    var player = {
      x: 0,
      y: 0,
      vy: 0,
      rot: 0,
      mode: 'cube',   // 'cube' | 'ship'
      gravityDir: 1,  // 1 正立 | -1 倒立
      grounded: true,
      onBlock: false
    };

    var holding = false;
    var autoPilot = false;
    var jumpBuffer = 0; // 秒
    var shakeTimer = 0;
    var winNotified = false;
    var savedCheckpoint = null;

    function nextRand() {
      endlessSeed = (endlessSeed * 1664525 + 1013904223) >>> 0;
      return endlessSeed / 4294967296;
    }

    function appendEndlessChunk() {
      var r = nextRand();
      var x = endlessNextX;
      if (r < 0.28) {
        objects.push({ type: 'spike', x: x, y: 0, w: 32, h: 34 });
        if (nextRand() > 0.45) {
          objects.push({ type: 'spike', x: x + 32, y: 0, w: 32, h: 34 });
        }
        endlessNextX += 380;
      } else if (r < 0.52) {
        objects.push({ type: 'block', x: x, y: 0, w: 48, h: 42 });
        objects.push({ type: 'block', x: x + 150, y: 0, w: 48, h: 84 });
        endlessNextX += 460;
      } else if (r < 0.74) {
        objects.push({ type: 'pad-yellow', x: x, y: 0, w: 36, h: 12, used: false });
        objects.push({ type: 'block', x: x + 190, y: 120, w: 130, h: 30 });
        endlessNextX += 520;
      } else {
        objects.push({ type: 'spike', x: x, y: 0, w: 32, h: 34 });
        objects.push({ type: 'spike', x: x + 32, y: 0, w: 32, h: 34 });
        objects.push({ type: 'spike', x: x + 64, y: 0, w: 32, h: 34 });
        objects.push({ type: 'orb-yellow', x: x + 32, y: 98, r: 17, used: false });
        endlessNextX += 460;
      }
    }

    function resetPlayerToStart() {
      if (practiceMode && savedCheckpoint) {
        player.x = savedCheckpoint.x;
        player.y = savedCheckpoint.y;
        player.vy = 0;
        player.rot = 0;
        player.mode = savedCheckpoint.mode;
        player.gravityDir = savedCheckpoint.gravityDir;
        player.grounded = true;
      } else {
        player.x = 0;
        player.y = 0;
        player.vy = 0;
        player.rot = 0;
        player.mode = 'cube';
        player.gravityDir = 1;
        player.grounded = true;
      }
      trail = [];
      for (var i = 0; i < objects.length; i++) {
        if (objects[i].x >= player.x - 40) {
          objects[i].used = false;
        }
      }
    }

    function loadLevel(idx, keepAttempts) {
      levelIdx = Math.max(0, Math.min(App.Config.levels.length - 1, idx || 0));
      levelCfg = App.Config.levels[levelIdx];
      if (!keepAttempts) attempts = 1;
      savedCheckpoint = null;
      checkpoints = [];
      particles = [];
      winNotified = false;
      endlessSeed = 1337;
      endlessNextX = 680;
      objects = levelIdx === 3 ? [] : buildLevelObjects(levelIdx);
      if (levelIdx === 3) {
        for (var i = 0; i < 8; i++) appendEndlessChunk();
      }
      resetPlayerToStart();
      state = 'playing';
      App.Audio.startBgm(levelCfg.bpm, levelIdx);
    }

    function setReady(idx) {
      loadLevel(idx || 0, false);
      state = 'ready';
      App.Audio.stopBgm();
    }

    function startPlay() {
      if (state === 'ready') {
        state = 'playing';
        App.Audio.activate();
        App.Audio.startBgm(levelCfg.bpm, levelIdx);
      } else if (state === 'won') {
        loadLevel(levelIdx, false);
      }
    }

    function triggerInput(isDown) {
      holding = !!isDown;
      if (isDown) {
        App.Audio.activate();
        if (state === 'ready') {
          startPlay();
          return;
        }
        if (state === 'playing') {
          jumpBuffer = 0.135; // 约 8 帧预输入缓冲
          checkOrbTrigger();
        }
      }
    }

    function checkOrbTrigger() {
      if (player.mode !== 'cube') return false;
      var cx = player.x + CUBE_SIZE * 0.5;
      var cy = player.y + CUBE_SIZE * 0.5;
      for (var i = 0; i < objects.length; i++) {
        var o = objects[i];
        if (o.used) continue;
        if (o.type === 'orb-yellow' || o.type === 'orb-blue') {
          var dx = cx - o.x;
          var dy = cy - o.y;
          if (dx * dx + dy * dy <= (o.r + 24) * (o.r + 24)) {
            o.used = true;
            jumpBuffer = 0;
            if (o.type === 'orb-blue') {
              player.gravityDir = -player.gravityDir;
              player.vy = player.gravityDir * 440;
            } else {
              player.vy = player.gravityDir * ORB_VEL;
            }
            player.grounded = false;
            App.Audio.playOrb();
            spawnBurst(o.x, o.y, o.type === 'orb-blue' ? '#38bdf8' : '#facc15', 10);
            return true;
          }
        }
      }
      return false;
    }

    function spawnBurst(wx, wy, color, count) {
      for (var i = 0; i < count; i++) {
        var ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        var spd = 120 + Math.random() * 260;
        particles.push({
          x: wx,
          y: wy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: 4 + Math.random() * 5,
          life: 0.45 + Math.random() * 0.2,
          maxLife: 0.65,
          color: color
        });
      }
    }

    function getProgressPct() {
      if (levelCfg.length <= 0) return 0;
      return Math.max(0, Math.min(100, (player.x / levelCfg.length) * 100));
    }

    function getDistanceMeters() {
      return Math.floor(player.x / 42);
    }

    function die() {
      if (state !== 'playing') return;
      state = 'dead';
      deadTimer = 0.42;
      shakeTimer = 0.25;
      App.Audio.playCrash();
      spawnBurst(player.x + CUBE_SIZE * 0.5, player.y + CUBE_SIZE * 0.5, levelCfg.accent, 18);
      var pct = getProgressPct();
      var dist = getDistanceMeters();
      var res = App.Leaderboard.recordAttempt(levelCfg.id, pct, dist, practiceMode);
      if (root.xhsBridge && typeof root.xhsBridge.vibrate === 'function') {
        try { root.xhsBridge.vibrate('medium'); } catch (e) {}
      }
      if (typeof App.onAttemptEnd === 'function') {
        App.onAttemptEnd({
          won: false,
          pct: Math.floor(pct),
          dist: dist,
          attempts: attempts,
          isNewRecord: res.isNewRecord,
          practiceMode: practiceMode
        });
      }
    }

    function win() {
      if (winNotified) return;
      winNotified = true;
      state = 'won';
      App.Audio.stopBgm();
      App.Audio.playWin();
      spawnBurst(player.x + CUBE_SIZE * 0.5, player.y + CUBE_SIZE * 0.5, '#fde047', 26);
      var res = App.Leaderboard.recordAttempt(levelCfg.id, 100, getDistanceMeters(), practiceMode);
      if (typeof App.onAttemptEnd === 'function') {
        App.onAttemptEnd({
          won: true,
          pct: 100,
          dist: getDistanceMeters(),
          attempts: attempts,
          isNewRecord: res.isNewRecord,
          practiceMode: practiceMode
        });
      }
    }

    function runAutoPilot() {
      if (!autoPilot || state !== 'playing') return;
      var cx = player.x + CUBE_SIZE * 0.5;
      var cy = player.y + CUBE_SIZE * 0.5;

      if (player.mode === 'ship') {
        var targetY = 165;
        for (var i = 0; i < objects.length; i++) {
          var o = objects[i];
          if (o.type === 'block' && o.x + o.w > player.x && o.x < player.x + 260) {
            if (o.y <= 20 && o.y + o.h < 220) {
              targetY = Math.max(targetY, o.y + o.h + 52);
            } else if (o.y > 120) {
              targetY = Math.min(targetY, o.y - 54);
            }
          }
        }
        var err = targetY - player.y;
        holding = player.gravityDir > 0 ? (err > player.vy * 0.16) : (err < player.vy * 0.16);
        return;
      }

      // Cube 模式：检测空中跳环与前方尖刺/方块
      holding = false;
      for (var j = 0; j < objects.length; j++) {
        var obj = objects[j];
        if (!obj.used && (obj.type === 'orb-yellow' || obj.type === 'orb-blue')) {
          var dx = cx - obj.x;
          var dy = cy - obj.y;
          if (dx >= -18 && dx <= 16 && dy * dy <= (obj.r + 22) * (obj.r + 22)) {
            checkOrbTrigger();
            return;
          }
        }
      }

      if (!player.grounded) return;

      for (var k = 0; k < objects.length; k++) {
        var ob = objects[k];
        var dist = ob.x - (player.x + CUBE_SIZE);
        if (dist < -10 || dist > 105) continue;
        if (ob.type === 'spike' && Math.abs(ob.y - player.y) < 30 && dist <= 75) {
          jumpBuffer = 0.08;
          holding = true;
          return;
        }
        if (ob.type === 'cspike' && player.gravityDir < 0 && Math.abs((ob.y + ob.h) - (player.y + CUBE_SIZE)) < 30 && dist <= 75) {
          jumpBuffer = 0.08;
          holding = true;
          return;
        }
        var blkDist = player.y > 0 ? 88 : 50;
        if (ob.type === 'block' && ob.y <= player.y + 8 && ob.y + ob.h > player.y + 12 && dist <= blkDist) {
          jumpBuffer = 0.08;
          holding = true;
          return;
        }
      }
    }

    function step(dt) {
      dt = Math.min(dt, 0.04);
      App.Audio.update(dt);
      runAutoPilot();

      if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

      // 更新粒子
      for (var p = particles.length - 1; p >= 0; p--) {
        var pt = particles[p];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy -= 480 * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(p, 1);
      }

      if (state === 'dead') {
        deadTimer -= dt;
        if (deadTimer <= 0) {
          attempts += 1;
          resetPlayerToStart();
          state = 'playing';
        }
        return;
      }

      if (state !== 'playing') return;

      // 无尽模式动态追加障碍
      if (levelIdx === 3 && endlessNextX < player.x + 1800) {
        appendEndlessChunk();
      }

      // 练习模式每 2.2 秒在地面安全处插旗
      if (practiceMode && player.grounded) {
        checkpointTimer += dt;
        if (checkpointTimer >= 2.2) {
          checkpointTimer = 0;
          savedCheckpoint = {
            x: player.x,
            y: player.y,
            mode: player.mode,
            gravityDir: player.gravityDir
          };
          checkpoints.push({ x: player.x, y: player.y });
        }
      }

      if (jumpBuffer > 0) jumpBuffer = Math.max(0, jumpBuffer - dt);

      var prevY = player.y;
      player.x += levelCfg.speed * dt;

      // 垂直物理
      if (player.mode === 'cube') {
        if ((holding || jumpBuffer > 0) && player.grounded) {
          player.vy = player.gravityDir * JUMP_VEL;
          player.grounded = false;
          jumpBuffer = 0;
          App.Audio.playJump();
        }
        player.vy -= player.gravityDir * GRAVITY * dt;
        player.y += player.vy * dt;

        if (!player.grounded) {
          player.rot += player.gravityDir * 6.4 * dt;
        } else {
          // 对齐 90 度
          var targetRot = Math.round(player.rot / (Math.PI * 0.5)) * (Math.PI * 0.5);
          player.rot += (targetRot - player.rot) * Math.min(1, dt * 18);
        }
      } else {
        // 飞船模式
        var acc = holding ? (player.gravityDir * SHIP_THRUST) : (-player.gravityDir * SHIP_GRAV);
        player.vy += acc * dt;
        player.vy = Math.max(-520, Math.min(520, player.vy));
        player.y += player.vy * dt;
        player.rot = Math.max(-0.55, Math.min(0.55, -player.vy * 0.0011));
      }

      // 拖尾轨迹
      trail.push({ x: player.x + CUBE_SIZE * 0.3, y: player.y + CUBE_SIZE * 0.5, life: 0.25 });
      for (var t = trail.length - 1; t >= 0; t--) {
        trail[t].life -= dt;
        if (trail[t].life <= 0) trail.splice(t, 1);
      }

      // 地面与天花板约束
      player.grounded = false;
      if (player.y <= GROUND_Y) {
        player.y = GROUND_Y;
        if (player.vy < 0) player.vy = 0;
        if (player.gravityDir > 0 || player.mode === 'ship') player.grounded = true;
      }
      if (player.y + CUBE_SIZE >= CEIL_Y) {
        player.y = CEIL_Y - CUBE_SIZE;
        if (player.vy > 0) player.vy = 0;
        if (player.gravityDir < 0 || player.mode === 'ship') player.grounded = true;
      }

      // 碰撞检测（温和公平碰撞箱）
      var px1 = player.x + 5;
      var px2 = player.x + CUBE_SIZE - 5;
      var py1 = player.y + 4;
      var py2 = player.y + CUBE_SIZE - 4;

      for (var i = 0; i < objects.length; i++) {
        var o = objects[i];
        if (o.x > player.x + 120 || (o.x + (o.w || 40)) < player.x - 80) continue;

        if (o.type === 'spike' || o.type === 'cspike') {
          // 尖刺收窄碰撞盒，手感更公平
          var sx1 = o.x + 8;
          var sx2 = o.x + o.w - 8;
          var sy1 = o.y + 5;
          var sy2 = o.y + o.h - 6;
          if (px2 > sx1 && px1 < sx2 && py2 > sy1 && py1 < sy2) {
            die();
            return;
          }
        } else if (o.type === 'block') {
          var bx1 = o.x;
          var bx2 = o.x + o.w;
          var by1 = o.y;
          var by2 = o.y + o.h;
          if (px2 > bx1 && px1 < bx2 && py2 > by1 && py1 < by2) {
            if (player.gravityDir > 0 && prevY >= by2 - 12 && player.vy <= 0) {
              player.y = by2;
              player.vy = 0;
              player.grounded = true;
            } else if (player.gravityDir < 0 && (prevY + CUBE_SIZE) <= by1 + 12 && player.vy >= 0) {
              player.y = by1 - CUBE_SIZE;
              player.vy = 0;
              player.grounded = true;
            } else if (player.mode === 'ship' && prevY >= by2 - 14) {
              player.y = by2;
              player.vy = 0;
            } else if (player.mode === 'ship' && (prevY + CUBE_SIZE) <= by1 + 14) {
              player.y = by1 - CUBE_SIZE;
              player.vy = 0;
            } else {
              die();
              return;
            }
          }
        } else if (o.type === 'pad-yellow' || o.type === 'pad-blue') {
          if (!o.used && px2 > o.x && px1 < o.x + o.w && py2 > o.y && py1 < o.y + o.h + 6) {
            o.used = true;
            if (o.type === 'pad-blue') {
              player.gravityDir = -player.gravityDir;
              player.vy = player.gravityDir * 520;
            } else {
              player.vy = player.gravityDir * PAD_VEL;
            }
            player.grounded = false;
            App.Audio.playOrb();
            spawnBurst(o.x + o.w * 0.5, o.y + 8, o.type === 'pad-blue' ? '#38bdf8' : '#facc15', 8);
          }
        } else if (o.type === 'portal-ship' || o.type === 'portal-cube' || o.type === 'portal-flip') {
          if (!o.used && player.x + CUBE_SIZE > o.x && player.x < o.x + o.w) {
            o.used = true;
            if (o.type === 'portal-ship') {
              player.mode = 'ship';
              player.vy *= 0.4;
            } else if (o.type === 'portal-cube') {
              player.mode = 'cube';
              player.gravityDir = 1;
            } else if (o.type === 'portal-flip') {
              player.gravityDir = o.dir || -player.gravityDir;
              player.vy = 0;
            }
            App.Audio.playPortal();
            spawnBurst(o.x + o.w * 0.5, player.y + CUBE_SIZE * 0.5, '#e879f9', 12);
          }
        }
      }

      if (levelCfg.length > 0 && player.x >= levelCfg.length) {
        win();
      }
    }

    function togglePractice() {
      practiceMode = !practiceMode;
      if (!practiceMode) {
        savedCheckpoint = null;
        checkpoints = [];
      }
      return practiceMode;
    }

    return {
      loadLevel: loadLevel,
      setReady: setReady,
      startPlay: startPlay,
      triggerInput: triggerInput,
      setAutoPilot: function (on) { autoPilot = !!on; },
      isAutoPilot: function () { return autoPilot; },
      step: step,
      togglePractice: togglePractice,
      getState: function () { return state; },
      getPlayer: function () { return player; },
      getLevel: function () { return levelCfg; },
      getLevelIndex: function () { return levelIdx; },
      getObjects: function () { return objects; },
      getParticles: function () { return particles; },
      getTrail: function () { return trail; },
      getCheckpoints: function () { return checkpoints; },
      getAttempts: function () { return attempts; },
      getProgressPct: getProgressPct,
      getDistanceMeters: getDistanceMeters,
      getShake: function () { return shakeTimer; },
      isPractice: function () { return practiceMode; }
    };
  }

  App.Physics = {
    CUBE_SIZE: CUBE_SIZE,
    CEIL_Y: CEIL_Y,
    createEngine: createEngine
  };
})(typeof window !== 'undefined' ? window : globalThis);
