(function (root) {
  'use strict';

  var STAGE_W = 393;
  var STAGE_H = 852;

  var SPRITE_PATHS = {
    tool_sand_pump: 'assets/sprites/tool_sand_pump.png',
    tool_salt_bottle: 'assets/sprites/tool_salt_bottle.png',
    tool_iron_shovel: 'assets/sprites/tool_iron_shovel.png',
    tool_reef_tongs: 'assets/sprites/tool_reef_tongs.png',
    tool_hand_net: 'assets/sprites/tool_hand_net.png',
    tool_flashlight: 'assets/sprites/tool_flashlight.png',
    item_sand_crab: 'assets/sprites/item_sand_crab.png',
    item_razor_clam: 'assets/sprites/item_razor_clam.png',
    item_cat_eye_snail: 'assets/sprites/item_cat_eye_snail.png',
    item_flower_clam: 'assets/sprites/item_flower_clam.png',
    item_mantis_shrimp: 'assets/sprites/item_mantis_shrimp.png',
    item_blue_flower_crab: 'assets/sprites/item_blue_flower_crab.png',
    item_red_roe_mud_crab: 'assets/sprites/item_red_roe_mud_crab.png',
    item_dark_stone_crab: 'assets/sprites/item_dark_stone_crab.png',
    item_king_mud_crab: 'assets/sprites/item_king_mud_crab.png',
    item_jade_lobster: 'assets/sprites/item_jade_lobster.png',
    item_short_octopus: 'assets/sprites/item_short_octopus.png',
    item_purple_urchin: 'assets/sprites/item_purple_urchin.png',
    prop_bucket: 'assets/sprites/prop_bucket.png',
    prop_seagull: 'assets/sprites/prop_seagull.png'
  };

  var SPRITES = {};
  var spritesLoaded = false;

  function loadSprites(onReady) {
    if (typeof Image === 'undefined') return;
    if (spritesLoaded) return;
    spritesLoaded = true;
    for (var key in SPRITE_PATHS) {
      if (!Object.prototype.hasOwnProperty.call(SPRITE_PATHS, key)) continue;
      (function (k, src) {
        var img = new Image();
        img.onload = function () {
          SPRITES[k] = img;
          if (onReady) onReady(k, img);
        };
        img.src = src;
      })(key, SPRITE_PATHS[key]);
    }
  }

  function getSprite(key) {
    var img = SPRITES[key];
    return (img && img.complete && img.naturalWidth > 0) ? img : null;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function drawSpriteCentered(ctx, img, cx, cy, targetSize, angle, shadow) {
    var iw = img.naturalWidth || img.width;
    var ih = img.naturalHeight || img.height;
    var sc = targetSize / Math.max(iw, ih);
    var dw = iw * sc;
    var dh = ih * sc;
    ctx.save();
    ctx.translate(cx, cy);
    if (angle) ctx.rotate(angle);
    if (shadow) {
      ctx.shadowColor = 'rgba(20, 32, 40, 0.32)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
    }
    ctx.drawImage(img, -dw * 0.5, -dh * 0.5, dw, dh);
    ctx.restore();
  }

  function drawProceduralCritter(ctx, itemId, cx, cy, scale, t) {
    var sc = scale || 1;
    t = t || 0;
    ctx.save();
    ctx.translate(cx, cy);

    if (itemId === 'sand_worm') {
      ctx.strokeStyle = '#6E3F35';
      ctx.lineWidth = 12 * sc;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-22 * sc, 8 * sc);
      ctx.bezierCurveTo(-10 * sc, -18 * sc, 8 * sc, 20 * sc, 22 * sc, -6 * sc);
      ctx.stroke();
      ctx.strokeStyle = '#E59F8E';
      ctx.lineWidth = 8.5 * sc;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,240,232,0.55)';
      ctx.lineWidth = 2.6 * sc;
      ctx.stroke();
    } else if (itemId === 'mudskipper') {
      ctx.fillStyle = '#5B6E68';
      ctx.strokeStyle = '#2B3632';
      ctx.lineWidth = 2 * sc;
      ctx.beginPath();
      ctx.ellipse(-2 * sc, 2 * sc, 22 * sc, 10 * sc, -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#47A8BD';
      ctx.beginPath();
      ctx.moveTo(-10 * sc, -6 * sc);
      ctx.quadraticCurveTo(0, -22 * sc, 10 * sc, -6 * sc);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(13 * sc, -6 * sc, 4.5 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1A2426';
      ctx.beginPath();
      ctx.arc(14 * sc, -6 * sc, 2.2 * sc, 0, Math.PI * 2);
      ctx.fill();
    } else if (itemId === 'gag_flipflop') {
      ctx.rotate(-0.28);
      ctx.fillStyle = '#D94B43';
      ctx.strokeStyle = '#6B1F1B';
      ctx.lineWidth = 2 * sc;
      ctx.beginPath();
      ctx.ellipse(0, 0, 14 * sc, 26 * sc, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#F7F5EE';
      ctx.beginPath();
      ctx.ellipse(0, 0, 10.5 * sc, 22.5 * sc, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#D94B43';
      ctx.lineWidth = 4 * sc;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-8 * sc, 4 * sc);
      ctx.lineTo(0, -14 * sc);
      ctx.lineTo(8 * sc, 4 * sc);
      ctx.stroke();
      ctx.fillStyle = 'rgba(110,75,40,0.45)';
      ctx.beginPath();
      ctx.arc(-4 * sc, 11 * sc, 3.5 * sc, 0, Math.PI * 2);
      ctx.arc(5 * sc, -5 * sc, 2.5 * sc, 0, Math.PI * 2);
      ctx.fill();
    } else if (itemId === 'gag_bottle') {
      ctx.rotate(0.25);
      ctx.fillStyle = 'rgba(122, 209, 182, 0.85)';
      ctx.strokeStyle = '#2E6F5E';
      ctx.lineWidth = 2 * sc;
      roundRectPath(ctx, -10 * sc, -8 * sc, 20 * sc, 30 * sc, 6 * sc);
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(-4 * sc, -20 * sc, 8 * sc, 13 * sc);
      ctx.strokeRect(-4 * sc, -20 * sc, 8 * sc, 13 * sc);
      ctx.fillStyle = '#B87B4B';
      ctx.fillRect(-4.5 * sc, -24 * sc, 9 * sc, 5 * sc);
      ctx.fillStyle = '#FFF5D6';
      ctx.fillRect(-5 * sc, 0, 10 * sc, 15 * sc);
    } else if (itemId === 'gag_rust_can') {
      ctx.fillStyle = '#9BA5AB';
      ctx.strokeStyle = '#4B555B';
      ctx.lineWidth = 2 * sc;
      roundRectPath(ctx, -12 * sc, -16 * sc, 24 * sc, 32 * sc, 4 * sc);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#3F7D4C';
      ctx.lineWidth = 4.5 * sc;
      ctx.beginPath();
      ctx.moveTo(-12 * sc, -4 * sc);
      ctx.quadraticCurveTo(0, 6 * sc, 12 * sc, -2 * sc);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#E86F3A';
      ctx.beginPath();
      ctx.arc(0, 0, 18 * sc, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawCritter(ctx, itemId, cx, cy, scale, t, angle) {
    var spr = getSprite('item_' + itemId);
    if (spr) {
      var target = 56 * (scale || 1);
      drawSpriteCentered(ctx, spr, cx, cy, target, angle || 0, true);
      return;
    }
    drawProceduralCritter(ctx, itemId, cx, cy, scale, t);
  }

  function drawToolIcon(ctx, toolId, cx, cy, scale, chargeRatio, swingAngle) {
    var spr = getSprite('tool_' + toolId);
    if (spr) {
      var liftOffset = (toolId === 'sand_pump' && chargeRatio) ? (-chargeRatio * 10) : 0;
      drawSpriteCentered(ctx, spr, cx, cy + liftOffset, 56 * (scale || 1), swingAngle || 0, true);
      return;
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#7B8B96';
    ctx.fillRect(-8 * (scale || 1), -18 * (scale || 1), 16 * (scale || 1), 36 * (scale || 1));
    ctx.restore();
  }

  function createRenderer(canvas) {
    var ctx = canvas.getContext('2d');
    var viewW = STAGE_W;
    var viewH = STAGE_H;
    var dpr = 1;
    var scale = 1;
    var offsetX = 0;
    var offsetY = 0;

    var particles = [];
    var rings = [];
    var popups = [];
    var surfFoam = [];
    var hitStopTimer = 0;
    var shakeTimer = 0;
    var goldFlashTimer = 0;

    // 确定性沙滩纹理：细沙颗粒、空贝壳、海草、鹅卵石、浅水洼
    var grains = [];
    var shells = [];
    var puddles = [
      { x: 108, y: 310, rx: 48, ry: 22 },
      { x: 282, y: 446, rx: 54, ry: 24 },
      { x: 136, y: 604, rx: 44, ry: 20 }
    ];
    var gulls = [
      { x: 55, y: 175, vx: 26, vy: 7, size: 42, phase: 0.4 },
      { x: 290, y: 255, vx: -22, vy: 5, size: 35, phase: 2.1 },
      { x: 160, y: 340, vx: 19, vy: -4, size: 30, phase: 4.0 }
    ];
    var jumpFish = [];
    var fishCooldown = 1.8;
    var boats = [
      { x: 40, y: 74, speed: 7.5, scale: 0.9, dir: 1 },
      { x: 310, y: 86, speed: -5.2, scale: 0.72, dir: -1 }
    ];

    var seed = 918273;
    function nextRand() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }
    for (var gi = 0; gi < 220; gi++) {
      grains.push({
        x: nextRand() * STAGE_W,
        y: 120 + nextRand() * (STAGE_H - 220),
        r: 0.8 + nextRand() * 2.0,
        light: gi % 2 === 0
      });
    }
    for (var si = 0; si < 18; si++) {
      shells.push({
        x: 24 + nextRand() * (STAGE_W - 48),
        y: 155 + nextRand() * 510,
        size: 5 + nextRand() * 6,
        rot: nextRand() * Math.PI * 2,
        kind: si % 3
      });
    }

    function resize() {
      var rect = canvas.getBoundingClientRect();
      viewW = Math.max(100, rect.width || STAGE_W);
      viewH = Math.max(100, rect.height || STAGE_H);
      dpr = Math.min(root.devicePixelRatio || 1, 2);
      canvas.width = Math.round(viewW * dpr);
      canvas.height = Math.round(viewH * dpr);
      scale = Math.min(viewW / STAGE_W, viewH / STAGE_H);
      offsetX = (viewW - STAGE_W * scale) * 0.5;
      offsetY = (viewH - STAGE_H * scale) * 0.5;
    }

    function screenToLogic(clientX, clientY) {
      var rect = canvas.getBoundingClientRect();
      return {
        lx: (clientX - rect.left - offsetX) / scale,
        ly: (clientY - rect.top - offsetY) / scale
      };
    }

    function spawnBurst(x, y, color, count, speedMax) {
      for (var i = 0; i < count; i++) {
        var ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        var spd = 90 + Math.random() * speedMax;
        particles.push({
          x: x,
          y: y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 90,
          r: 2.5 + Math.random() * 4.5,
          color: color,
          life: 0.45 + Math.random() * 0.25,
          maxLife: 0.7
        });
      }
    }

    function triggerFx(ev) {
      if (!ev) return;
      if (ev.type === 'CATCH_NEEDS_WASH') {
        hitStopTimer = 0.06;
        spawnBurst(ev.x, ev.y, '#B88A52', 14, 160);
        rings.push({ x: ev.x, y: ev.y, r: 14, maxR: 62, life: 0.42, maxLife: 0.42, gold: true });
      } else if (ev.type === 'CATCH_SUCCESS') {
        var isRare = !!ev.isRare;
        if (isRare) goldFlashTimer = 0.36;
        spawnBurst(334, 650, isRare ? '#FFD147' : '#8AD5E6', 12, 130);
        popups.push({
          x: 280,
          y: 590,
          text: ev.item.name + ' 入桶',
          sub: (ev.liangStr || '') + ' · 约 ' + (ev.rmbValue || 0) + ' 元',
          color: isRare ? '#FFD147' : '#FFFDF7',
          life: 1.25,
          maxLife: 1.25
        });
      } else if (ev.type === 'CATCH_RELEASED') {
        rings.push({ x: 196, y: 160, r: 16, maxR: 72, life: 0.5, maxLife: 0.5, gold: true });
        popups.push({
          x: 196,
          y: 340,
          text: '放生积福 +' + ev.luckGain + ' 幸运值',
          sub: ev.isBerried ? '护海抱卵母蟹，下波必出大货' : '回归大海',
          color: '#7CE8B5',
          life: 1.4,
          maxLife: 1.4
        });
      } else if (ev.type === 'CRITTER_FLEEING') {
        spawnBurst(ev.x, ev.y, '#8AD5E6', 12, 130);
        popups.push({ x: ev.x, y: ev.y - 24, text: '快用手抄网兜住！', sub: '', color: '#FFD147', life: 1.0, maxLife: 1.0 });
      } else if (ev.type === 'SALT_SPRINKLED') {
        spawnBurst(ev.x, ev.y - 14, '#FFFFFF', 16, 95);
      } else if (ev.type === 'SHOVEL_HIT') {
        spawnBurst(ev.x, ev.y, '#D9AE6C', 8, 120);
        popups.push({ x: ev.x, y: ev.y - 18, text: '再铲一下', sub: '', color: '#FFFDF7', life: 0.55, maxLife: 0.55 });
      } else if (ev.type === 'ROCK_LIFTED') {
        spawnBurst(ev.x, ev.y, '#6E6663', 10, 110);
        popups.push({ x: ev.x, y: ev.y - 24, text: '快点抓住！', sub: '', color: '#FFD147', life: 0.75, maxLife: 0.75 });
      } else if (ev.type === 'CREVICE_REVEALED') {
        spawnBurst(ev.x, ev.y, '#FFF2A6', 10, 100);
        popups.push({ x: ev.x, y: ev.y - 24, text: '照出大货！快点抓', sub: '', color: '#FFD147', life: 0.85, maxLife: 0.85 });
      } else if (ev.type === 'WRONG_TOOL') {
        shakeTimer = 0.28;
        popups.push({ x: ev.x, y: ev.y - 22, text: ev.tipText || '换个工具试试', sub: '', color: '#FF9E8A', life: 1.15, maxLife: 1.15 });
      } else if (ev.type === 'PUMP_UNDERCHARGED') {
        spawnBurst(ev.x, ev.y, '#E8D5B5', 6, 70);
        popups.push({ x: ev.x, y: ev.y - 18, text: '蓄满金环再松手', sub: '', color: '#FFE5B4', life: 0.85, maxLife: 0.85 });
      }
    }

    function updateFx(dt, tideY) {
      if (hitStopTimer > 0) hitStopTimer = Math.max(0, hitStopTimer - dt);
      if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);
      if (goldFlashTimer > 0) goldFlashTimer = Math.max(0, goldFlashTimer - dt);

      // 浪花碎沫粒子
      if (typeof tideY === 'number' && surfFoam.length < 48 && Math.random() < 0.65) {
        var fx = Math.random() * STAGE_W;
        surfFoam.push({
          x: fx,
          y: tideY + (Math.random() - 0.5) * 8,
          r: 2 + Math.random() * 4.5,
          vx: (Math.random() - 0.5) * 18,
          vy: 10 + Math.random() * 14,
          life: 0.65 + Math.random() * 0.5,
          maxLife: 1.15
        });
      }
      for (var sf = surfFoam.length - 1; sf >= 0; sf--) {
        var f = surfFoam[sf];
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.life -= dt;
        if (f.life <= 0) surfFoam.splice(sf, 1);
      }

      // 海鸥与远景小渔船巡游
      for (var gi = 0; gi < gulls.length; gi++) {
        var gl = gulls[gi];
        gl.x += gl.vx * dt;
        gl.y += gl.vy * dt;
        gl.phase += dt * 4.5;
        if (gl.x > STAGE_W + 60) { gl.x = -50; gl.y = 135 + Math.random() * 210; }
        if (gl.x < -60) { gl.x = STAGE_W + 50; gl.y = 135 + Math.random() * 210; }
        if (gl.y > 440 || gl.y < 110) gl.vy *= -1;
      }
      // 海面小鱼跳跃特效
      if (typeof tideY === 'number' && tideY > 82) {
        fishCooldown -= dt;
        if (fishCooldown <= 0) {
          fishCooldown = 2.6 + Math.random() * 2.4;
          var fxStart = 36 + Math.random() * (STAGE_W - 72);
          var fyStart = Math.max(68, Math.min(tideY - 12, 72 + Math.random() * Math.max(12, tideY - 90)));
          var dir = Math.random() < 0.5 ? 1 : -1;
          jumpFish.push({
            x: fxStart,
            y: fyStart,
            baseY: fyStart,
            vx: dir * (38 + Math.random() * 24),
            vy: -(105 + Math.random() * 35),
            size: 0.8 + Math.random() * 0.45
          });
          spawnBurst(fxStart, fyStart, '#FFFFFF', 6, 45);
        }
      }
      for (var jfi = jumpFish.length - 1; jfi >= 0; jfi--) {
        var jf = jumpFish[jfi];
        jf.x += jf.vx * dt;
        jf.y += jf.vy * dt;
        jf.vy += 290 * dt;
        if (jf.y > jf.baseY + 4 && jf.vy > 0) {
          spawnBurst(jf.x, jf.baseY, '#E6F9FF', 7, 52);
          jumpFish.splice(jfi, 1);
        }
      }
      for (var bi = 0; bi < boats.length; bi++) {
        var bt = boats[bi];
        bt.x += bt.speed * dt;
        if (bt.x > STAGE_W + 60) bt.x = -60;
        if (bt.x < -60) bt.x = STAGE_W + 60;
      }

      for (var i = particles.length - 1; i >= 0; i--) {
        var p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 580 * dt;
        p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
      for (var j = rings.length - 1; j >= 0; j--) {
        var r = rings[j];
        r.life -= dt;
        if (r.life <= 0) rings.splice(j, 1);
      }
      for (var k = popups.length - 1; k >= 0; k--) {
        var pop = popups[k];
        pop.y -= 28 * dt;
        pop.life -= dt;
        if (pop.life <= 0) popups.splice(k, 1);
      }
    }

    function drawFishingBoat(bx, by, sc, dir, nowSec) {
      ctx.save();
      ctx.translate(bx, by + Math.sin(nowSec * 2 + bx) * 1.6);
      ctx.scale(dir * sc, sc);
      // 船尾白浪波纹
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-26, 7);
      ctx.lineTo(-44, 11);
      ctx.moveTo(-22, 8);
      ctx.lineTo(-36, 4);
      ctx.stroke();

      // 木船船体
      ctx.fillStyle = '#734525';
      ctx.strokeStyle = '#3B2210';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-24, 0);
      ctx.lineTo(24, 0);
      ctx.lineTo(17, 9);
      ctx.lineTo(-19, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 蓝红渔船彩条与小驾驶舱
      ctx.fillStyle = '#2E6F95';
      ctx.fillRect(-16, 2, 32, 3);
      ctx.fillStyle = '#FFFDF7';
      ctx.fillRect(-8, -9, 13, 9);
      ctx.fillStyle = '#D9534F';
      ctx.fillRect(-10, -11, 17, 3);
      // 桅杆与小三角旗
      ctx.strokeStyle = '#3B2210';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(6, -16);
      ctx.stroke();
      ctx.fillStyle = '#E86F3A';
      ctx.beginPath();
      ctx.moveTo(6, -16);
      ctx.lineTo(15, -13);
      ctx.lineTo(6, -10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function drawSeagulls(nowSec) {
      var gullSpr = getSprite('prop_seagull');
      for (var i = 0; i < gulls.length; i++) {
        var g = gulls[i];
        var flap = Math.sin(g.phase);
        // 沙滩投射软阴影
        ctx.save();
        ctx.fillStyle = 'rgba(40, 30, 18, 0.14)';
        ctx.beginPath();
        ctx.ellipse(g.x + 18, g.y + 42, 16, 6, 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (gullSpr) {
          ctx.save();
          ctx.translate(g.x, g.y + flap * 3);
          ctx.scale(g.vx < 0 ? -1 : 1, 0.86 + Math.abs(flap) * 0.16);
          drawSpriteCentered(ctx, gullSpr, 0, 0, g.size || 38, flap * 0.08, false);
          ctx.restore();
        } else {
          ctx.save();
          ctx.translate(g.x, g.y);
          ctx.strokeStyle = '#FFFDF7';
          ctx.lineWidth = 2.8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-14, flap * 6);
          ctx.quadraticCurveTo(-7, -7 + flap * 2, 0, 0);
          ctx.quadraticCurveTo(7, -7 + flap * 2, 14, flap * 6);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    function drawSpot(sp, nowSec, isCharging, activeTool) {
      var x = sp.x;
      var y = sp.y;
      var clue = sp.clueType;
      var bob = Math.sin(sp.wobblePhase || nowSec * 3);

      ctx.save();

      if (sp.isPity || sp.isFirstGuide) {
        var pr = 30 + bob * 4;
        ctx.strokeStyle = sp.isFirstGuide ? 'rgba(255,255,255,0.78)' : 'rgba(244,193,82,0.82)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(x, y, pr, pr * 0.62, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (clue === 'double_hole' || clue === 'giant_bubble_hole') {
        var big = clue === 'giant_bubble_hole' ? 1.28 : 1.0;
        ctx.fillStyle = 'rgba(55, 36, 15, 0.30)';
        ctx.beginPath();
        ctx.ellipse(x, y + 2, 26 * big, 14 * big, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#322010';
        ctx.beginPath();
        ctx.ellipse(x - 7 * big, y, 7 * big, 5 * big, 0, 0, Math.PI * 2);
        ctx.ellipse(x + 8 * big, y + 2, 5.5 * big, 4 * big, 0, 0, Math.PI * 2);
        ctx.fill();
        var bPhase = (nowSec * 1.4 + sp.id * 0.37) % 1;
        ctx.strokeStyle = 'rgba(255, 255, 255, ' + (1 - bPhase).toFixed(2) + ')';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x - 4 * big, y - bPhase * 22, (4 + bPhase * 5) * big, 0, Math.PI * 2);
        ctx.stroke();
      } else if (clue === 'figure8_hole') {
        ctx.fillStyle = 'rgba(255,255,255,0.38)';
        ctx.beginPath();
        ctx.ellipse(x, y, 16, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2E1E12';
        ctx.beginPath();
        ctx.arc(x - 4, y, 5.5, 0, Math.PI * 2);
        ctx.arc(x + 4, y, 5.5, 0, Math.PI * 2);
        ctx.fill();
        var sPhase = (nowSec * 1.1 + sp.id * 0.5) % 1.4;
        if (sPhase < 0.35) {
          ctx.strokeStyle = 'rgba(235, 250, 255, 0.85)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x, y - 2);
          ctx.quadraticCurveTo(x + 6, y - 18, x + 10, y - 8);
          ctx.stroke();
        }
      } else if (clue === 'sand_trail') {
        ctx.strokeStyle = 'rgba(72, 48, 22, 0.34)';
        ctx.lineWidth = 12;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x - 24, y + 10);
        ctx.quadraticCurveTo(x - 6, y - 6, x, y);
        ctx.stroke();
        var mGrad = ctx.createRadialGradient(x - 4, y - 4, 2, x, y, 18);
        mGrad.addColorStop(0, '#F7E2B6');
        mGrad.addColorStop(1, '#B8894B');
        ctx.fillStyle = mGrad;
        ctx.beginPath();
        ctx.ellipse(x, y, 17, 11, 0, Math.PI, Math.PI * 2);
        ctx.fill();
      } else if (clue === 'mound_cluster' || clue === 'mud_ripple' || clue === 'spout_hole') {
        var hillGrad = ctx.createRadialGradient(x - 5, y - 5, 2, x, y, 22);
        hillGrad.addColorStop(0, clue === 'mud_ripple' ? '#A48D75' : '#F6E1B8');
        hillGrad.addColorStop(1, clue === 'mud_ripple' ? '#584535' : '#B7884A');
        ctx.fillStyle = hillGrad;
        ctx.beginPath();
        ctx.ellipse(x, y + 3, 22, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3B2614';
        ctx.beginPath();
        ctx.arc(x - 6, y - 1, 2.5, 0, Math.PI * 2);
        ctx.arc(x + 5, y + 1, 2.5, 0, Math.PI * 2);
        ctx.arc(x, y + 5, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (clue === 'reef_crevice' || clue === 'dark_crevice') {
        var isDark = clue === 'dark_crevice';
        ctx.fillStyle = isDark ? 'rgba(14, 22, 28, 0.86)' : 'rgba(42, 95, 116, 0.55)';
        ctx.beginPath();
        ctx.ellipse(x, y + 8, 28, 14, 0, 0, Math.PI * 2);
        ctx.fill();

        if (isDark && sp.state === 'active') {
          // 暗穴里一闪一闪反光的小蟹眼，提示玩家用手电筒照
          var eyeGlow = 0.55 + 0.45 * Math.sin(nowSec * 5 + sp.id);
          ctx.fillStyle = 'rgba(255, 238, 120, ' + eyeGlow.toFixed(2) + ')';
          ctx.beginPath();
          ctx.arc(x - 5, y + 7, 2.2, 0, Math.PI * 2);
          ctx.arc(x + 5, y + 7, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }

        if (sp.state === 'exposed') {
          drawCritter(ctx, sp.item.id, x, y + 2, 0.96, nowSec);
          ctx.strokeStyle = '#FFD147';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(x, y + 2, 26 + bob * 3, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (!isDark || sp.state !== 'exposed') {
          ctx.save();
          if (sp.state === 'exposed') {
            ctx.translate(x - 6, y - 24);
            ctx.rotate(-0.48);
          } else {
            ctx.translate(x, y);
            if (isCharging) ctx.translate((Math.random() - 0.5) * 3, 0);
          }
          ctx.fillStyle = isDark ? '#322E2D' : '#4A4341';
          ctx.strokeStyle = '#1E1B1A';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-26, 6);
          ctx.lineTo(-19, -15);
          ctx.lineTo(4, -19);
          ctx.lineTo(25, -8);
          ctx.lineTo(22, 10);
          ctx.lineTo(-8, 13);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#6A615D';
          ctx.beginPath();
          ctx.moveTo(-16, -12);
          ctx.lineTo(3, -15);
          ctx.lineTo(14, -7);
          ctx.lineTo(-5, -4);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      if (sp.state === 'salting') {
        ctx.fillStyle = '#FFFFFF';
        for (var si = 0; si < 7; si++) {
          ctx.fillRect(x - 10 + si * 3.5, y - 3 + (si % 2) * 3, 2.5, 2.5);
        }
      } else if (sp.state === 'popped') {
        drawCritter(ctx, sp.item.id, x, y - 16, 0.92, nowSec);
        ctx.strokeStyle = '#FFD147';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(x, y - 16, 23 + bob * 2.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (sp.isFirstGuide && !isCharging) {
        var arrY = y - 38 - Math.abs(bob) * 14;
        ctx.fillStyle = 'rgba(255,253,247,0.95)';
        ctx.strokeStyle = '#E86F3A';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, arrY - 14);
        ctx.lineTo(x - 11, arrY);
        ctx.lineTo(x - 4, arrY);
        ctx.lineTo(x - 4, arrY + 14);
        ctx.lineTo(x + 4, arrY + 14);
        ctx.lineTo(x + 4, arrY);
        ctx.lineTo(x + 11, arrY);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      if (isCharging && sp.charge > 0) {
        if (activeTool === 'flashlight') {
          var beamGrad = ctx.createRadialGradient(x, y, 4, x, y, 52);
          beamGrad.addColorStop(0, 'rgba(255, 245, 160, 0.65)');
          beamGrad.addColorStop(1, 'rgba(255, 245, 160, 0)');
          ctx.fillStyle = beamGrad;
          ctx.beginPath();
          ctx.arc(x, y, 52, 0, Math.PI * 2);
          ctx.fill();
        }
        var inSweet = sp.charge >= 0.75;
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(x, y, 36, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = inSweet ? '#F4C152' : '#47A8BD';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(x, y, 36, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * sp.charge);
        ctx.stroke();
      }

      ctx.restore();
    }

    function drawRecordingOverlay(state, nowSec, recOverlay) {
      if (!recOverlay || !recOverlay.active) return;

      // 1. 顶部状态栏镜像 (y: 60 ~ 102)
      var dataMod = root.BeihaiData;
      var scObj = (dataMod && dataMod.SCENE_MAP[state.sceneId]) || { name: '北海金滩' };
      ctx.save();
      ctx.fillStyle = 'rgba(255, 251, 242, 0.92)';
      ctx.strokeStyle = '#DEC7A1';
      ctx.lineWidth = 1.5;
      roundRectPath(ctx, 10, 60, 92, 38, 19);
      ctx.fill();
      ctx.stroke();
      roundRectPath(ctx, 108, 60, 126, 38, 19);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#23333D';
      ctx.font = '700 13px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(scObj.name.slice(0, 5), 56, 79);
      ctx.fillStyle = state.isFrenzy ? '#C9382B' : '#2E6F95';
      ctx.fillText(state.remaining.toFixed(1) + 's  ' + (state.walletCoins + state.totalCoins) + '币', 171, 79);

      // 2. 底部 6 工具栏镜像 (y: 748 ~ 852)
      ctx.fillStyle = 'rgba(255, 250, 240, 0.95)';
      ctx.strokeStyle = '#DEC7A1';
      ctx.lineWidth = 2;
      roundRectPath(ctx, 0, 748, STAGE_W, 110, 18);
      ctx.fill();
      ctx.stroke();

      var tools = (dataMod && dataMod.TOOLS) || [];
      for (var ti = 0; ti < tools.length; ti++) {
        var tl = tools[ti];
        var tx = 8 + ti * 63.5;
        var ty = tl.id === state.activeTool ? 750 : 756;
        ctx.fillStyle = tl.id === state.activeTool ? '#FFF6EB' : '#FFFDF7';
        ctx.strokeStyle = tl.id === state.activeTool ? '#E86F3A' : '#DEC7A1';
        ctx.lineWidth = tl.id === state.activeTool ? 2 : 1.5;
        roundRectPath(ctx, tx, ty, 58, 80, 12);
        ctx.fill();
        ctx.stroke();
        drawToolIcon(ctx, tl.id, tx + 29, ty + 28, 0.68, 0.15, 0);
        ctx.fillStyle = '#23333D';
        ctx.font = '700 11px "PingFang SC", sans-serif';
        ctx.fillText(tl.name, tx + 29, ty + 64);
      }

      // 3. 当前打开的弹窗镜像（确保 MediaRecorder 完整录下搓洗、称重与入桶画面）
      var modal = recOverlay.modal;
      if (!modal) {
        ctx.restore();
        return;
      }

      ctx.fillStyle = 'rgba(29, 53, 71, 0.56)';
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);

      if (modal === 'wash' && state.pendingCatch) {
        var pc = state.pendingCatch;
        ctx.fillStyle = '#FAF3E4';
        ctx.strokeStyle = '#C9A472';
        ctx.lineWidth = 2;
        roundRectPath(ctx, 20, 178, 353, 480, 22);
        ctx.fill();
        ctx.stroke();

        var isClean = pc.mudRatio <= 0.05;
        ctx.fillStyle = '#1D3547';
        ctx.font = '700 17px "PingFang SC", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(isClean ? '洗净亮出真容！' : '抓到货啦！划动水洗泥沙', 36, 208);

        ctx.fillStyle = isClean ? '#389E7E' : '#E86F3A';
        roundRectPath(ctx, 278, 193, 78, 28, 14);
        ctx.fill();
        ctx.fillStyle = '#FFFDF7';
        ctx.font = '700 12px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(isClean ? (pc.isBerried ? '抱卵/幼苗' : '已洗净') : ('搓洗 ' + Math.round((1 - pc.mudRatio) * 100) + '%'), 317, 207);

        // 搓洗进度条
        ctx.fillStyle = '#E5D6BC';
        roundRectPath(ctx, 36, 228, 321, 8, 4);
        ctx.fill();
        ctx.fillStyle = '#389E7E';
        roundRectPath(ctx, 36, 228, Math.max(8, 321 * (1 - pc.mudRatio)), 8, 4);
        ctx.fill();

        // 嵌入实时搓洗画布帧
        if (recOverlay.washCanvas) {
          ctx.save();
          roundRectPath(ctx, 36, 248, 321, 224, 14);
          ctx.clip();
          ctx.drawImage(recOverlay.washCanvas, 36, 248, 321, 224);
          ctx.restore();
          ctx.strokeStyle = '#C9A472';
          ctx.lineWidth = 2;
          roundRectPath(ctx, 36, 248, 321, 224, 14);
          ctx.stroke();
        }

        // 实称两钱与菜市参考价框
        ctx.fillStyle = '#FFFDF7';
        ctx.strokeStyle = '#DEC7A1';
        ctx.lineWidth = 1.5;
        roundRectPath(ctx, 36, 484, 321, 76, 14);
        ctx.fill();
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#1D3547';
        ctx.font = '700 15px "PingFang SC", sans-serif';
        ctx.fillText(isClean ? (pc.name + ' · 实称 ' + pc.liangStr + ' (' + pc.weightG + 'g)') : '满身淤泥看不清，来回搓洗看看', 48, 510);
        ctx.fillStyle = '#E86F3A';
        ctx.font = '600 13px "PingFang SC", sans-serif';
        var subLine = isClean
          ? (pc.category === 'gag' ? ('收进环保袋 +' + pc.price + ' 币') : ('北海菜市约 ' + pc.rmbValue.toFixed(1) + ' 元 (+' + pc.price + ' 币)'))
          : '洗净后可查看几两重量与北海菜市参考价';
        ctx.fillText(subLine, 48, 536);

        // 底部交互按钮镜像
        if (!isClean) {
          ctx.fillStyle = '#E86F3A';
          roundRectPath(ctx, 36, 574, 321, 44, 14);
          ctx.fill();
          ctx.fillStyle = '#FFFDF7';
          ctx.font = '700 15px "PingFang SC", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('甩水冲净', 196.5, 596);
        } else if (pc.category === 'gag') {
          ctx.fillStyle = '#2E6F95';
          roundRectPath(ctx, 36, 574, 321, 44, 14);
          ctx.fill();
          ctx.fillStyle = '#FFFDF7';
          ctx.font = '700 15px "PingFang SC", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('收进环保袋', 196.5, 596);
        } else {
          ctx.fillStyle = '#FFFDF7';
          ctx.strokeStyle = '#DEC7A1';
          roundRectPath(ctx, 36, 574, 155, 44, 14);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#2E6F95';
          roundRectPath(ctx, 202, 574, 155, 44, 14);
          ctx.fill();
          ctx.font = '700 14px "PingFang SC", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#23333D';
          ctx.fillText('放生回大海', 113.5, 596);
          ctx.fillStyle = '#FFFDF7';
          ctx.fillText('收进海鲜桶', 279.5, 596);
        }
      } else if (modal === 'bucket') {
        ctx.fillStyle = '#FAF3E4';
        ctx.strokeStyle = '#C9A472';
        ctx.lineWidth = 2;
        roundRectPath(ctx, 20, 168, 353, 500, 22);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1D3547';
        ctx.font = '700 18px "PingFang SC", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('我的赶海海鲜桶', 38, 202);
        ctx.fillStyle = '#E86F3A';
        ctx.font = '600 14px "PingFang SC", sans-serif';
        ctx.fillText('共 ' + state.bucket.length + ' 件 · 菜市约 ' + Number(state.totalRmb || 0).toFixed(1) + ' 元', 38, 232);
        var showItems = state.bucket.slice(-5).reverse();
        for (var bi = 0; bi < showItems.length; bi++) {
          var ry = 254 + bi * 74;
          ctx.fillStyle = '#FFFDF7';
          ctx.strokeStyle = '#E5D3B3';
          roundRectPath(ctx, 36, ry, 321, 64, 14);
          ctx.fill();
          ctx.stroke();
          drawCritter(ctx, showItems[bi].itemId, 68, ry + 32, 0.72, nowSec);
          ctx.fillStyle = '#1D3547';
          ctx.font = '700 14px "PingFang SC", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(showItems[bi].name, 102, ry + 24);
          ctx.fillStyle = '#62737D';
          ctx.font = '600 12px "PingFang SC", sans-serif';
          ctx.fillText('实称 ' + showItems[bi].liangStr + ' (' + showItems[bi].weightG + 'g)', 102, ry + 44);
          ctx.fillStyle = '#E86F3A';
          ctx.font = '700 14px "PingFang SC", sans-serif';
          ctx.textAlign = 'right';
          ctx.fillText('约 ' + Number(showItems[bi].rmbValue || 0).toFixed(1) + ' 元', 344, ry + 32);
        }
      } else if (modal === 'result' && state.lastSummary) {
        var sm = state.lastSummary;
        ctx.fillStyle = '#FAF3E4';
        ctx.strokeStyle = '#C9A472';
        ctx.lineWidth = 2;
        roundRectPath(ctx, 20, 180, 353, 460, 22);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1D3547';
        ctx.font = '700 18px "PingFang SC", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('北海码头过秤算账', 38, 214);
        ctx.fillStyle = sm.titleColor || '#E86F3A';
        roundRectPath(ctx, 250, 198, 106, 28, 14);
        ctx.fill();
        ctx.fillStyle = '#FFFDF7';
        ctx.font = '700 13px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(sm.title, 303, 212);

        ctx.fillStyle = '#FFFDF7';
        ctx.strokeStyle = '#DEC7A1';
        roundRectPath(ctx, 36, 240, 321, 86, 16);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#E86F3A';
        ctx.font = '700 22px "PingFang SC", sans-serif';
        ctx.fillText(sm.totalCoins + ' 币 (约 ' + Number(sm.totalRmb || 0).toFixed(1) + ' 元)', 196.5, 272);
        ctx.fillStyle = '#62737D';
        ctx.font = '600 13px "PingFang SC", sans-serif';
        ctx.fillText('实称 ' + (sm.totalLiangStr || '') + ' · 共 ' + sm.itemCount + ' 只', 196.5, 304);

        var hl = (sm.highlights || []).slice(0, 4);
        for (var hi = 0; hi < hl.length; hi++) {
          var hy = 342 + hi * 58;
          ctx.fillStyle = '#FFFDF7';
          roundRectPath(ctx, 36, hy, 321, 50, 12);
          ctx.fill();
          drawCritter(ctx, hl[hi].itemId, 64, hy + 25, 0.58, nowSec);
          ctx.fillStyle = '#1D3547';
          ctx.font = '700 14px "PingFang SC", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(hl[hi].name + ' x' + hl[hi].count, 96, hy + 26);
          ctx.fillStyle = '#E86F3A';
          ctx.textAlign = 'right';
          ctx.fillText(hl[hi].totalPrice + ' 币', 344, hy + 26);
        }
      } else if (modal === 'card' && recOverlay.cardCanvas) {
        ctx.fillStyle = '#FAF3E4';
        ctx.strokeStyle = '#C9A472';
        roundRectPath(ctx, 28, 120, 337, 560, 20);
        ctx.fill();
        ctx.stroke();
        ctx.drawImage(recOverlay.cardCanvas, 42, 136, 309, 412);
      }

      ctx.restore();
    }

    function render(state, pointerState, nowSec, recOverlay) {
      var dataMod = root.BeihaiData;
      var scene = (dataMod && dataMod.SCENE_MAP[state.sceneId]) || {
        sandTop: '#E9C98E',
        sandBot: '#CE9F5B',
        wetColor: '#B58443',
        waterDeep: '#1E6478',
        waterShallow: '#48A9B8',
        name: '北海金滩'
      };

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      var bgGrad = ctx.createLinearGradient(0, 0, 0, viewH);
      bgGrad.addColorStop(0, scene.sandTop);
      bgGrad.addColorStop(1, scene.sandBot);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, viewW, viewH);

      var sx = shakeTimer > 0 ? (Math.random() - 0.5) * 10 : 0;
      var sy = shakeTimer > 0 ? (Math.random() - 0.5) * 8 : 0;
      ctx.translate(offsetX + sx, offsetY + sy);
      ctx.scale(scale, scale);

      var tideY = state.tideY || 128;

      // 1. 退潮后湿沙反光水膜渐变（比海浪前沿超前 ~36px）
      var wetGrad = ctx.createLinearGradient(0, Math.max(100, tideY - 20), 0, tideY + 46);
      wetGrad.addColorStop(0, scene.wetColor);
      wetGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = wetGrad;
      ctx.fillRect(0, Math.max(100, tideY - 20), STAGE_W, 66);

      // 2. 浅水洼倒影与波纹
      for (var pdi = 0; pdi < puddles.length; pdi++) {
        var pd = puddles[pdi];
        if (pd.y < tideY + 12) continue;
        var pGrad = ctx.createRadialGradient(pd.x - 8, pd.y - 4, 4, pd.x, pd.y, pd.rx);
        pGrad.addColorStop(0, 'rgba(130, 214, 232, 0.48)');
        pGrad.addColorStop(1, 'rgba(72, 169, 184, 0.14)');
        ctx.fillStyle = pGrad;
        ctx.beginPath();
        ctx.ellipse(pd.x, pd.y, pd.rx, pd.ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. 沙滩细节：沙粒、散落空贝壳与海草
      for (var gi = 0; gi < grains.length; gi++) {
        var g = grains[gi];
        ctx.fillStyle = g.light ? 'rgba(255,255,255,0.20)' : 'rgba(65,42,18,0.13)';
        ctx.beginPath();
        ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (var shi = 0; shi < shells.length; shi++) {
        var sh = shells[shi];
        if (sh.y < tideY + 18) continue;
        ctx.save();
        ctx.translate(sh.x, sh.y);
        ctx.rotate(sh.rot);
        ctx.fillStyle = sh.kind === 0 ? 'rgba(255, 248, 235, 0.72)' : (sh.kind === 1 ? 'rgba(232, 198, 165, 0.72)' : 'rgba(63, 125, 76, 0.45)');
        if (sh.kind === 2) {
          ctx.fillRect(-sh.size, -1.5, sh.size * 2, 3);
        } else {
          ctx.beginPath();
          ctx.ellipse(0, 0, sh.size, sh.size * 0.7, 0, 0, Math.PI);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // 4. 活跃穴位与水洼逃跑目标
      for (var i = 0; i < state.spots.length; i++) {
        var sp = state.spots[i];
        drawSpot(sp, nowSec, state.chargingSpotId === sp.id, state.activeTool);
      }

      // 4b. 沙滩上横向爬行的活螃蟹（带小沙印，可直接点击抓取）
      var roamers = state.roamingCrabs || [];
      for (var rci = 0; rci < roamers.length; rci++) {
        var rc = roamers[rci];
        ctx.save();
        var trailDir = rc.vx >= 0 ? -1 : 1;
        ctx.fillStyle = 'rgba(72, 48, 22, 0.25)';
        for (var fp = 1; fp <= 4; fp++) {
          ctx.beginPath();
          ctx.arc(rc.x + trailDir * fp * 10, rc.y + 8 + (fp % 2) * 3, 2, 0, Math.PI * 2);
          ctx.fill();
        }
        drawCritter(ctx, rc.item.id, rc.x, rc.y, 0.85, nowSec, Math.sin(rc.wobble) * 0.14);
        ctx.restore();
      }

      var fleeing = state.fleeingTargets || [];
      for (var fi = 0; fi < fleeing.length; fi++) {
        var ft = fleeing[fi];
        // 水花尾迹与逃窜靶环
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(ft.x, ft.y + 8, 24 + Math.sin(ft.wobble) * 4, 12, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#FFD147';
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(ft.x, ft.y, 30, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        drawCritter(ctx, ft.item.id, ft.x, ft.y, 0.95, nowSec, Math.sin(ft.wobble) * 0.18);
        ctx.restore();
      }

      // 5. 多层立体海水 + 远景渔船 + 翻卷白浪泡沫
      ctx.save();
      var seaGrad = ctx.createLinearGradient(0, 0, 0, tideY + 12);
      seaGrad.addColorStop(0, scene.waterDeep);
      seaGrad.addColorStop(0.55, scene.waterShallow);
      seaGrad.addColorStop(1, 'rgba(136, 222, 235, 0.72)');
      ctx.beginPath();
      ctx.moveTo(-20, -40);
      ctx.lineTo(STAGE_W + 20, -40);
      ctx.lineTo(STAGE_W + 20, tideY);
      for (var wx = STAGE_W + 20; wx >= -20; wx -= 12) {
        var wy = tideY + Math.sin(wx * 0.028 + nowSec * 3.0) * 6 + Math.cos(wx * 0.055 - nowSec * 2.2) * 3;
        ctx.lineTo(wx, wy);
      }
      ctx.closePath();
      ctx.fillStyle = seaGrad;
      ctx.fill();

      // 海面波光微闪
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      for (var spk = 0; spk < 10; spk++) {
        var sxPos = ((spk * 47 + nowSec * 16) % (STAGE_W - 20)) + 10;
        var syPos = 66 + (spk % 4) * 14;
        if (syPos < tideY - 12) {
          ctx.fillRect(sxPos, syPos, 10 + (spk % 3) * 4, 2);
        }
      }

      // 远景北海渔船
      for (var bi = 0; bi < boats.length; bi++) {
        var bt = boats[bi];
        if (bt.y < tideY - 16) {
          drawFishingBoat(bt.x, bt.y, bt.scale, bt.dir, nowSec);
        }
      }

      // 海面跃起的小鱼
      for (var jfi = 0; jfi < jumpFish.length; jfi++) {
        var jf = jumpFish[jfi];
        var ang = Math.atan2(jf.vy, jf.vx);
        ctx.save();
        ctx.translate(jf.x, jf.y);
        ctx.rotate(ang);
        ctx.scale(jf.size, jf.size);
        ctx.fillStyle = '#E8F7FC';
        ctx.strokeStyle = '#2B5B73';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, 11, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#7AD4E6';
        ctx.beginPath();
        ctx.moveTo(-9, 0);
        ctx.lineTo(-16, -4.5);
        ctx.lineTo(-16, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1D3547';
        ctx.beginPath();
        ctx.arc(6, -1, 1.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 双层翻卷白浪沫线
      ctx.beginPath();
      for (var fx = -20; fx <= STAGE_W + 20; fx += 10) {
        var fy = tideY + Math.sin(fx * 0.028 + nowSec * 3.0) * 6 + Math.cos(fx * 0.055 - nowSec * 2.2) * 3;
        if (fx === -20) ctx.moveTo(fx, fy);
        else ctx.lineTo(fx, fy);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      for (var fx2 = -20; fx2 <= STAGE_W + 20; fx2 += 12) {
        var fy2 = tideY - 10 + Math.sin(fx2 * 0.032 + nowSec * 2.4 + 1.5) * 4;
        if (fx2 === -20) ctx.moveTo(fx2, fy2);
        else ctx.lineTo(fx2, fy2);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
      ctx.lineWidth = 3.5;
      ctx.stroke();

      // 浪花碎片气泡
      for (var sf = 0; sf < surfFoam.length; sf++) {
        var f = surfFoam[sf];
        ctx.fillStyle = 'rgba(255, 255, 255, ' + (f.life / f.maxLife * 0.75).toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 6. 水波环与飞溅粒子
      for (var ri = 0; ri < rings.length; ri++) {
        var rg = rings[ri];
        var prog = 1 - rg.life / rg.maxLife;
        var rad = rg.r + (rg.maxR - rg.r) * prog;
        ctx.strokeStyle = rg.gold
          ? ('rgba(244, 193, 82, ' + (1 - prog).toFixed(2) + ')')
          : ('rgba(255, 255, 255, ' + (1 - prog).toFixed(2) + ')');
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rad, 0, Math.PI * 2);
        ctx.stroke();
      }

      for (var pi = 0; pi < particles.length; pi++) {
        var pt = particles[pi];
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // 7. 盘旋飞过沙滩的海鸥与投影
      drawSeagulls(nowSec);

      // 8. 按压操作时的写实工具跟随
      if (state.chargingSpotId != null) {
        for (var ci = 0; ci < state.spots.length; ci++) {
          if (state.spots[ci].id === state.chargingSpotId) {
            var csp = state.spots[ci];
            drawToolIcon(ctx, state.activeTool, csp.x + 22, csp.y - 36, 1.15, csp.charge, 0);
            break;
          }
        }
      } else if (pointerState && pointerState.down && pointerState.ly >= 124 && pointerState.ly <= 698) {
        drawToolIcon(ctx, state.activeTool, pointerState.lx + 20, pointerState.ly - 32, 1.05, 0, 0);
      }

      // 9. 连击徽章与右下角真实海鲜桶（可点击查看详情）
      if (state.combo >= 2) {
        ctx.save();
        ctx.fillStyle = 'rgba(232, 111, 58, 0.94)';
        roundRectPath(ctx, 276, 136, 102, 32, 16);
        ctx.fill();
        ctx.fillStyle = '#FFFDF7';
        ctx.font = '700 14px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('连击 x' + state.combo, 327, 152);
        ctx.restore();
      }

      ctx.save();
      ctx.translate(334, 640);
      ctx.fillStyle = 'rgba(255, 251, 242, 0.90)';
      ctx.strokeStyle = '#C99D62';
      ctx.lineWidth = 2;
      roundRectPath(ctx, -40, -34, 80, 74, 16);
      ctx.fill();
      ctx.stroke();

      var bSpr = getSprite('prop_bucket');
      if (bSpr) {
        drawSpriteCentered(ctx, bSpr, 0, -6, 42, 0, false);
      } else {
        ctx.fillStyle = '#E86F3A';
        ctx.fillRect(-16, -20, 32, 28);
      }
      ctx.fillStyle = '#1D3547';
      ctx.font = '700 12px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state.bucket.length + ' 只 · 点开桶', 0, 29);
      ctx.restore();

      // 浮字提示
      for (var ppi = 0; ppi < popups.length; ppi++) {
        var pop = popups[ppi];
        var alpha = Math.min(1, pop.life / 0.35);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '700 17px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#1D3547';
        ctx.strokeText(pop.text, pop.x, pop.y);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
        if (pop.sub) {
          ctx.font = '600 13px "PingFang SC", sans-serif';
          ctx.strokeText(pop.sub, pop.x, pop.y + 18);
          ctx.fillStyle = '#FFFDF7';
          ctx.fillText(pop.sub, pop.x, pop.y + 18);
        }
        ctx.restore();
      }

      if (goldFlashTimer > 0) {
        ctx.strokeStyle = 'rgba(244, 193, 82, ' + (goldFlashTimer / 0.36 * 0.78).toFixed(2) + ')';
        ctx.lineWidth = 14;
        ctx.strokeRect(7, 7, STAGE_W - 14, STAGE_H - 14);
      }

      drawRecordingOverlay(state, nowSec, recOverlay);

      ctx.restore();
    }

    resize();

    return {
      resize: resize,
      screenToLogic: screenToLogic,
      triggerFx: triggerFx,
      updateFx: updateFx,
      isHitStopped: function () { return hitStopTimer > 0; },
      render: render
    };
  }

  root.BeihaiRenderer = {
    STAGE_W: STAGE_W,
    STAGE_H: STAGE_H,
    loadSprites: loadSprites,
    getSprite: getSprite,
    drawCritter: drawCritter,
    drawToolIcon: drawToolIcon,
    createRenderer: createRenderer
  };
})(typeof window !== 'undefined' ? window : globalThis);
