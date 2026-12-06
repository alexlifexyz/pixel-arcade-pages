(function (root) {
  'use strict';

  // 光滑马卡龙积木圆片贴图（晴空桌面叠叠乐风格）
  function buildDiscSprite(kind, angleIdx) {
    if (typeof document === 'undefined') return null;
    var size = 72;
    var cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    var c = cv.getContext('2d');
    var cx = size * 0.5;
    var cy = size * 0.5;
    var r = 31;

    // 0/1/2/3 分别为珊瑚橙、蜜桃粉、薄荷绿、天青蓝（aqua）
    var palettes = [
      { rimDark: '#c2410c', rimLight: '#fed7aa', faceA: '#fb923c', faceB: '#ea580c', inner: '#9a3412', dot: '#fff7ed' },
      { rimDark: '#be185d', rimLight: '#fbcfe8', faceA: '#f472b6', faceB: '#db2777', inner: '#9d174d', dot: '#fdf2f8' },
      { rimDark: '#047857', rimLight: '#a7f3d0', faceA: '#34d399', faceB: '#059669', inner: '#065f46', dot: '#ecfdf5' },
      { rimDark: '#0369a1', rimLight: '#bae6fd', faceA: '#38bdf8', faceB: '#0284c7', inner: '#0c4a6e', dot: '#f0f9ff' }
    ];
    var pal = kind === 'aqua' ? palettes[3] : palettes[angleIdx % 3];

    c.save();
    c.translate(cx, cy);

    var rot = angleIdx * 0.78;
    var gx = Math.cos(rot) * r;
    var gy = Math.sin(rot) * r;
    var grad = c.createLinearGradient(-gx, -gy, gx, gy);
    grad.addColorStop(0, pal.rimLight);
    grad.addColorStop(0.35, pal.faceA);
    grad.addColorStop(0.75, pal.faceB);
    grad.addColorStop(1, pal.rimDark);

    // 圆润外圈无锯齿
    c.fillStyle = grad;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();

    c.strokeStyle = pal.rimLight;
    c.lineWidth = 2.2;
    c.beginPath();
    c.arc(0, 0, r - 1.5, 0, Math.PI * 2);
    c.stroke();

    // 积木同心圆凹槽
    c.strokeStyle = pal.inner;
    c.lineWidth = 2.2;
    c.beginPath();
    c.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    c.stroke();

    // 中心温和圆润几何菱花
    c.fillStyle = pal.dot;
    c.beginPath();
    c.arc(0, 0, r * 0.28, 0, Math.PI * 2);
    c.fill();

    // 亚克力高光月牙
    c.rotate(-0.55 + rot * 0.15);
    c.fillStyle = 'rgba(255, 255, 255, 0.34)';
    c.beginPath();
    c.ellipse(0, -r * 0.45, r * 0.52, r * 0.16, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();

    return cv;
  }

  function WaterfallRenderer(canvas, config) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.config = config;
    this.themeIdx = 0;
    this.width = 393;
    this.height = 852;
    this.safeTop = 108;
    this.safeBottom = 730;

    this.baseSprites = [];
    this.aquaSprites = [];
    for (var i = 0; i < 4; i++) {
      this.baseSprites.push(buildDiscSprite('base', i));
      this.aquaSprites.push(buildDiscSprite('aqua', i));
    }
  }

  WaterfallRenderer.prototype.setSize = function (w, h) {
    this.width = w;
    this.height = h;
  };

  WaterfallRenderer.prototype.setSafeBounds = function (topY, bottomY) {
    if (typeof topY === 'number' && topY > 40) this.safeTop = topY;
    if (typeof bottomY === 'number' && bottomY > this.safeTop + 260) this.safeBottom = bottomY;
  };

  WaterfallRenderer.prototype.setTheme = function (idx) {
    var themes = this.config.themes;
    if (idx >= 0 && idx < themes.length) {
      this.themeIdx = idx;
    }
  };

  WaterfallRenderer.prototype._metrics = function () {
    var w = this.width;
    var h = this.height;
    var frameW = Math.min(w - 14, 378);
    var cx = w * 0.5;
    var headerTop = this.safeTop;
    var trayBot = Math.min(h - 106, this.safeBottom);
    var avail = Math.max(320, trayBot - headerTop);
    var bannerH = 26;
    var pegTop = headerTop + bannerH + 4;
    var pegH = Math.round(avail * 0.245);
    var pegBot = pegTop + pegH;
    var deckTop = pegBot - 3;
    var hopperH = Math.max(48, Math.round(avail * 0.105));
    var deckBot = trayBot - hopperH;
    return {
      w: w,
      h: h,
      cx: cx,
      frameW: frameW,
      headerTop: headerTop,
      pegTop: pegTop,
      pegBot: pegBot,
      deckTop: deckTop,
      deckBot: deckBot,
      trayBot: trayBot
    };
  };

  WaterfallRenderer.prototype.projectPeg = function (px, py) {
    var m = this._metrics();
    var halfW = m.frameW * 0.41;
    var sx = m.cx + (px / 156) * halfW;
    var sy = m.pegTop + (py / 148) * (m.pegBot - m.pegTop);
    return { x: sx, y: sy, scale: halfW / 156 };
  };

  WaterfallRenderer.prototype.project = function (x, y, z) {
    var m = this._metrics();
    var t = Math.max(-0.15, Math.min(1.45, y / 420));
    var persp = Math.pow(Math.max(0.02, t), 1.15);
    var sy = m.deckTop + persp * (m.deckBot - m.deckTop);
    var halfTop = m.frameW * 0.405;
    var halfBot = m.frameW * 0.475;
    var scale = (halfTop + t * (halfBot - halfTop)) / 156;
    var sx = m.cx + x * scale;
    var sz = (z || 0) * scale * 1.16;
    return { x: sx, y: sy - sz, scale: scale, groundY: sy };
  };

  WaterfallRenderer.prototype.screenToBoardX = function (screenX) {
    var m = this._metrics();
    var halfW = m.frameW * 0.41;
    return ((screenX - m.cx) / halfW) * 156;
  };

  WaterfallRenderer.prototype._drawDeckDisc = function (ctx, x, y, z, r, kind, meta, tilt, variant) {
    var p = this.project(x, y, z);
    var rx = r * p.scale;
    var ry = rx * 0.62;
    var thick = Math.max(3.6, 5.4 * p.scale);

    var gp = this.project(x, y, Math.max(0, z - 6));
    ctx.fillStyle = z > 14 ? 'rgba(2, 6, 23, 0.30)' : 'rgba(2, 6, 23, 0.38)';
    ctx.beginPath();
    ctx.ellipse(p.x + 1.5, gp.y + 3.2, rx * 0.96, ry * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();

    var sideColors = ['#9a3412', '#9d174d', '#065f46', '#0c4a6e'];
    var sideHis = ['#ea580c', '#db2777', '#059669', '#0284c7'];
    var idx = kind === 'aqua' ? 3 : ((variant || 0) % 3);
    var sideColor = sideColors[idx];
    var sideHi = sideHis[idx];
    if (kind === 'collectible' && meta) {
      sideColor = '#0f172a';
      sideHi = meta.color;
    }

    ctx.save();
    ctx.translate(p.x, p.y);
    if (tilt) ctx.rotate(tilt * 0.35);

    var sideGrad = ctx.createLinearGradient(-rx, 0, rx, 0);
    sideGrad.addColorStop(0, sideColor);
    sideGrad.addColorStop(0.5, sideHi);
    sideGrad.addColorStop(1, sideColor);
    ctx.fillStyle = sideGrad;
    ctx.beginPath();
    ctx.ellipse(0, thick, rx, ry, 0, 0, Math.PI);
    ctx.lineTo(-rx, 0);
    ctx.ellipse(0, 0, rx, ry, 0, Math.PI, 0, true);
    ctx.closePath();
    ctx.fill();

    if (kind === 'collectible' && meta) {
      var gGrad = ctx.createLinearGradient(0, -ry, 0, ry);
      gGrad.addColorStop(0, meta.accent);
      gGrad.addColorStop(0.45, meta.color);
      gGrad.addColorStop(1, '#0f172a');
      ctx.fillStyle = gGrad;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.5, 2 * p.scale);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = meta.accent;
      ctx.beginPath();
      ctx.moveTo(0, -ry * 0.65);
      ctx.lineTo(rx * 0.55, 0);
      ctx.lineTo(0, ry * 0.65);
      ctx.lineTo(-rx * 0.55, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      var sprites = kind === 'aqua' ? this.aquaSprites : this.baseSprites;
      var sp = sprites[(variant || 0) % sprites.length];
      if (sp) {
        ctx.drawImage(sp, -rx * 1.04, -ry * 1.04, rx * 2.08, ry * 2.08);
      }
    }

    ctx.restore();
  };

  WaterfallRenderer.prototype._drawFrame = function (ctx, sim, m, theme) {
    var outerL = m.cx - m.frameW * 0.5;
    var outerR = m.cx + m.frameW * 0.5;

    // 晴空亚克力桌面框架（去掉传统灯珠跑马灯与红金框）
    var cabGrad = ctx.createLinearGradient(outerL, 0, outerR, 0);
    cabGrad.addColorStop(0, '#0f172a');
    cabGrad.addColorStop(0.05, theme.frameOuter);
    cabGrad.addColorStop(0.95, theme.frameOuter);
    cabGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = cabGrad;
    ctx.beginPath();
    ctx.roundRect(outerL, m.headerTop, m.frameW, m.trayBot - m.headerTop + 8, 18);
    ctx.fill();

    ctx.strokeStyle = theme.frameBezel;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // 顶部实验台铭牌
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.beginPath();
    ctx.roundRect(outerL + 10, m.headerTop + 4, m.frameW - 20, 22, 8);
    ctx.fill();
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#e0f2fe';
    ctx.font = '800 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sim.rushTimer > 0 ? 'CASCADE TIME  全盘瀑布连落中' : 'WATERFALL DESK  桌面瀑布叠叠乐', m.cx, m.headerTop + 15);

    // 两侧柔和呼吸灯条（替换密集圆灯泡）
    var barAlpha = sim.rushTimer > 0 ? (0.55 + 0.45 * Math.sin(sim.time * 12)) : 0.45;
    ctx.fillStyle = 'rgba(125, 211, 252, ' + barAlpha.toFixed(2) + ')';
    ctx.beginPath();
    ctx.roundRect(outerL + 6, m.pegTop + 8, 4, m.deckBot - m.pegTop - 16, 2);
    ctx.roundRect(outerR - 10, m.pegTop + 8, 4, m.deckBot - m.pegTop - 16, 2);
    ctx.fill();

    // 上部竖直透明亚克力钉阵区
    var pegInnerL = m.cx - m.frameW * 0.425;
    var pegInnerW = m.frameW * 0.85;
    var pegGrad = ctx.createLinearGradient(0, m.pegTop, 0, m.pegBot);
    pegGrad.addColorStop(0, theme.backWallTop);
    pegGrad.addColorStop(1, theme.backWallBot);
    ctx.fillStyle = pegGrad;
    ctx.fillRect(pegInnerL, m.pegTop, pegInnerW, m.pegBot - m.pegTop);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    for (var gx = pegInnerL + 20; gx < pegInnerL + pegInnerW; gx += 26) {
      ctx.beginPath();
      ctx.moveTo(gx, m.pegTop);
      ctx.lineTo(gx, m.pegBot);
      ctx.stroke();
    }

    // 移动双片门
    var gateP = this.projectPeg(sim.splitGateX, 123);
    var gw = 46 * gateP.scale;
    ctx.save();
    ctx.fillStyle = sim.splitGateFlash > 0 ? 'rgba(56, 189, 248, 0.6)' : 'rgba(15, 23, 42, 0.86)';
    ctx.strokeStyle = sim.splitGateFlash > 0 ? '#ffffff' : '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(gateP.x - gw * 0.5, gateP.y - 10, gw, 20, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 11px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('双片门', gateP.x, gateP.y + 0.5);
    ctx.restore();

    // 立体圆钉
    for (var p = 0; p < sim.pegs.length; p++) {
      var peg = sim.pegs[p];
      var pp = this.projectPeg(peg.x, peg.y);
      var pr = peg.r * pp.scale;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.arc(pp.x + 1.5, pp.y + 2.5, pr, 0, Math.PI * 2);
      ctx.fill();

      var pGrad = ctx.createRadialGradient(pp.x - pr * 0.3, pp.y - pr * 0.3, 1, pp.x, pp.y, pr);
      pGrad.addColorStop(0, '#ffffff');
      pGrad.addColorStop(0.55, peg.hitFlash > 0 ? '#38bdf8' : '#cbd5e1');
      pGrad.addColorStop(1, '#475569');
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.arc(pp.x, pp.y, pr, 0, Math.PI * 2);
      ctx.fill();
    }

    // 顶部投片滑轨与漏斗
    var railL = this.projectPeg(-150, 8);
    var railR = this.projectPeg(150, 8);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(railL.x, railL.y);
    ctx.lineTo(railR.x, railR.y);
    ctx.stroke();

    var chuteP = this.projectPeg(sim.chuteX, 10);
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(chuteP.x - 16, chuteP.y - 11);
    ctx.lineTo(chuteP.x + 16, chuteP.y - 11);
    ctx.lineTo(chuteP.x + 10, chuteP.y + 9);
    ctx.lineTo(chuteP.x - 10, chuteP.y + 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 滑槽口露半截圆片提示落点
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(chuteP.x, chuteP.y + 8, 6, 0, Math.PI);
    ctx.fill();

    // 钉阵中下落的圆片
    for (var pc = 0; pc < sim.pegDiscs.length; pc++) {
      var disc = sim.pegDiscs[pc];
      var cp = this.projectPeg(disc.x, disc.y);
      var cr = disc.r * cp.scale;
      var sp = (disc.kind === 'aqua' ? this.aquaSprites : this.baseSprites)[0];
      ctx.save();
      ctx.translate(cp.x, cp.y);
      ctx.rotate(disc.rot);
      if (sp) {
        ctx.drawImage(sp, -cr, -cr, cr * 2, cr * 2);
      }
      ctx.restore();
    }

    // 透明亚克力玻璃高光带
    ctx.save();
    ctx.beginPath();
    ctx.rect(pegInnerL, m.pegTop, pegInnerW, m.pegBot - m.pegTop);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.beginPath();
    ctx.moveTo(pegInnerL + 20, m.pegTop);
    ctx.lineTo(pegInnerL + 75, m.pegTop);
    ctx.lineTo(pegInnerL + 15, m.pegBot);
    ctx.lineTo(pegInnerL - 40, m.pegBot);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  WaterfallRenderer.prototype.renderTo = function (targetCtx, targetW, targetH, sim, hudState) {
    var prevCtx = this.ctx;
    var prevW = this.width;
    var prevH = this.height;
    var prevTop = this.safeTop;
    var prevBot = this.safeBottom;

    this.ctx = targetCtx;
    this.width = targetW;
    this.height = targetH;
    this.safeTop = 58;
    this.safeBottom = targetH - 22;
    this.render(sim, hudState);

    this.ctx = prevCtx;
    this.width = prevW;
    this.height = prevH;
    this.safeTop = prevTop;
    this.safeBottom = prevBot;
  };

  WaterfallRenderer.prototype.render = function (sim, hudState) {
    var ctx = this.ctx;
    var m = this._metrics();
    var theme = this.config.themes[this.themeIdx] || this.config.themes[0];

    ctx.save();
    var bgGrad = ctx.createLinearGradient(0, 0, 0, m.h);
    bgGrad.addColorStop(0, theme.bgTop);
    bgGrad.addColorStop(1, theme.bgBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, m.w, m.h);

    if (sim.shakeTimer > 0) {
      var amp = sim.shakeTimer * 13;
      ctx.translate(Math.sin(sim.time * 68) * amp, Math.cos(sim.time * 54) * amp * 0.55);
    }

    this._drawFrame(ctx, sim, m, theme);

    var pBL = this.project(-156, 0, 0);
    var pBR = this.project(156, 0, 0);
    var pFL = this.project(-156, 420, 0);
    var pFR = this.project(156, 420, 0);
    var pDiagL = this.project(-156, 348, 0);
    var pDiagR = this.project(156, 348, 0);

    var wTopL = this.project(-156, 0, 36);
    var wBotL = this.project(-156, 420, 26);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.beginPath();
    ctx.moveTo(wTopL.x, wTopL.y);
    ctx.lineTo(pBL.x, pBL.y);
    ctx.lineTo(pFL.x, pFL.y);
    ctx.lineTo(wBotL.x, wBotL.y);
    ctx.closePath();
    ctx.fill();

    var wTopR = this.project(156, 0, 36);
    var wBotR = this.project(156, 420, 26);
    ctx.beginPath();
    ctx.moveTo(wTopR.x, wTopR.y);
    ctx.lineTo(pBR.x, pBR.y);
    ctx.lineTo(pFR.x, pFR.y);
    ctx.lineTo(wBotR.x, wBotR.y);
    ctx.closePath();
    ctx.fill();

    var deckGrad = ctx.createLinearGradient(0, pBL.y, 0, pFL.y);
    deckGrad.addColorStop(0, theme.deckBack);
    deckGrad.addColorStop(1, theme.deckFront);
    ctx.fillStyle = deckGrad;
    ctx.beginPath();
    ctx.moveTo(pBL.x, pBL.y);
    ctx.lineTo(pBR.x, pBR.y);
    ctx.lineTo(pFR.x, pFR.y);
    ctx.lineTo(pFL.x, pFL.y);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(125, 211, 252, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pDiagL.x, pDiagL.y);
    ctx.lineTo(pFL.x, pFL.y);
    ctx.moveTo(pDiagR.x, pDiagR.y);
    ctx.lineTo(pFR.x, pFR.y);
    ctx.stroke();

    var shelfZ = 18;
    var slideBackL = this.project(-154, 24, shelfZ);
    var slideBackR = this.project(154, 24, shelfZ);
    var slideFrontL = this.project(-154, sim.sliderY, shelfZ);
    var slideFrontR = this.project(154, sim.sliderY, shelfZ);
    var slideBaseL = this.project(-154, sim.sliderY, 0);
    var slideBaseR = this.project(154, sim.sliderY, 0);

    var pTopGrad = ctx.createLinearGradient(0, slideBackL.y, 0, slideFrontL.y);
    pTopGrad.addColorStop(0, theme.sliderTopShade);
    pTopGrad.addColorStop(1, theme.sliderTop);
    ctx.fillStyle = pTopGrad;
    ctx.beginPath();
    ctx.moveTo(slideBackL.x, slideBackL.y);
    ctx.lineTo(slideBackR.x, slideBackR.y);
    ctx.lineTo(slideFrontR.x, slideFrontR.y);
    ctx.lineTo(slideFrontL.x, slideFrontL.y);
    ctx.closePath();
    ctx.fill();

    var bwL = this.project(-154, 78, shelfZ + 14);
    var bwR = this.project(154, 78, shelfZ + 14);
    var bwBaseL = this.project(-154, 78, shelfZ);
    var bwBaseR = this.project(154, 78, shelfZ);
    ctx.fillStyle = 'rgba(186, 230, 253, 0.16)';
    ctx.beginPath();
    ctx.moveTo(bwL.x, bwL.y);
    ctx.lineTo(bwR.x, bwR.y);
    ctx.lineTo(bwBaseR.x, bwBaseR.y);
    ctx.lineTo(bwBaseL.x, bwBaseL.y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(bwL.x, bwL.y);
    ctx.lineTo(bwR.x, bwR.y);
    ctx.stroke();

    // 滑块立体前立面（蓝白清爽斜纹，替换红黑警示条）
    ctx.fillStyle = theme.sliderFace;
    ctx.beginPath();
    ctx.moveTo(slideFrontL.x, slideFrontL.y);
    ctx.lineTo(slideFrontR.x, slideFrontR.y);
    ctx.lineTo(slideBaseR.x, slideBaseR.y);
    ctx.lineTo(slideBaseL.x, slideBaseL.y);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    var faceW = slideFrontR.x - slideFrontL.x;
    for (var sx = -20; sx < faceW + 20; sx += 24) {
      ctx.beginPath();
      ctx.moveTo(slideFrontL.x + sx, slideFrontL.y);
      ctx.lineTo(slideFrontL.x + sx + 10, slideFrontL.y);
      ctx.lineTo(slideFrontL.x + sx + 2, slideBaseL.y);
      ctx.lineTo(slideFrontL.x + sx - 8, slideBaseL.y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(slideFrontL.x, slideFrontL.y);
    ctx.lineTo(slideFrontR.x, slideFrontR.y);
    ctx.stroke();

    if (sim.guardTimer > 0) {
      ctx.fillStyle = 'rgba(14, 165, 233, 0.35)';
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2;
      var gLT = this.project(-156, 348, 26);
      var gLFT = this.project(-156, 420, 26);
      ctx.beginPath();
      ctx.moveTo(pDiagL.x, pDiagL.y);
      ctx.lineTo(pFL.x, pFL.y);
      ctx.lineTo(gLFT.x, gLFT.y);
      ctx.lineTo(gLT.x, gLT.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      var gRT = this.project(156, 348, 26);
      var gRFT = this.project(156, 420, 26);
      ctx.beginPath();
      ctx.moveTo(pDiagR.x, pDiagR.y);
      ctx.lineTo(pFR.x, pFR.y);
      ctx.lineTo(gRFT.x, gRFT.y);
      ctx.lineTo(gRT.x, gRT.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.fillStyle = '#071326';
    ctx.beginPath();
    ctx.moveTo(pFL.x, pFL.y);
    ctx.lineTo(pFR.x, pFR.y);
    ctx.lineTo(pFR.x - 6, m.trayBot - 22);
    ctx.lineTo(pFL.x + 6, m.trayBot - 22);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = sim.rushTimer > 0 ? 'rgba(56, 189, 248, 0.65)' : 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pFL.x, pFL.y);
    ctx.lineTo(pFR.x, pFR.y);
    ctx.stroke();

    var sorted = sim.discs.slice().sort(function (a, b) {
      var layerA = a.isShelf ? 1 : 0;
      var layerB = b.isShelf ? 1 : 0;
      if (layerA !== layerB) return layerA - layerB;
      if (Math.abs(a.z - b.z) > 2.5) return a.z - b.z;
      return a.y - b.y;
    });
    for (var i = 0; i < sorted.length; i++) {
      var c = sorted[i];
      this._drawDeckDisc(ctx, c.x, c.y, c.z, c.r, c.kind, c.meta, c.tilt, c.variant);
    }

    for (var f = 0; f < sim.fallingDiscs.length; f++) {
      var fc = sim.fallingDiscs[f];
      this._drawDeckDisc(ctx, fc.x, fc.y, fc.z, fc.r, fc.kind, fc.meta, fc.rot, 1);
    }

    var hopperY = m.trayBot - 16;
    var hopperGrad = ctx.createLinearGradient(0, hopperY - 22, 0, m.trayBot + 6);
    hopperGrad.addColorStop(0, '#1e3a5f');
    hopperGrad.addColorStop(0.55, '#335c85');
    hopperGrad.addColorStop(1, '#0f1f38');
    ctx.fillStyle = hopperGrad;
    ctx.strokeStyle = theme.frameBezel;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(pFL.x + 12, hopperY - 18, (pFR.x - pFL.x) - 24, 34, [6, 6, 18, 18]);
    ctx.fill();
    ctx.stroke();

    for (var tc = 0; tc < sim.trayDiscs.length; tc++) {
      var tItem = sim.trayDiscs[tc];
      var tx = m.cx + tItem.x;
      var ty = hopperY + tItem.yOff;
      var tsp = (tItem.kind === 'aqua' ? this.aquaSprites : this.baseSprites)[tItem.variant % 4];
      if (tsp) {
        ctx.drawImage(tsp, tx - 11, ty - 7, 22, 14);
      }
    }

    for (var k = 0; k < sim.popups.length; k++) {
      var pop = sim.popups[k];
      var pp = this.project(pop.x, pop.y, 26);
      var alpha = Math.min(1, pop.life / (pop.maxLife * 0.45));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 14px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(2, 6, 23, 0.9)';
      ctx.lineWidth = 3.5;
      ctx.strokeText(pop.text, pp.x, pp.y);
      ctx.fillStyle = pop.color || '#ffffff';
      ctx.fillText(pop.text, pp.x, pp.y);
      ctx.restore();
    }

    if (hudState && hudState.isRecording) {
      var barY = Math.max(10, m.headerTop - 46);
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.beginPath();
      ctx.roundRect(10, barY, m.w - 20, 40, 10);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 14px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText('得分 ' + sim.score + '  |  片 ' + sim.stockDiscs, 22, barY + 20);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#7dd3fc';
      ctx.fillText('录制中 ' + hudState.remainSec + 's', m.w - 22, barY + 20);
      ctx.restore();
    }

    ctx.restore();
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WaterfallRenderer;
  } else {
    root.WaterfallDeskRenderer = WaterfallRenderer;
  }
})(typeof window !== 'undefined' ? window : global);
