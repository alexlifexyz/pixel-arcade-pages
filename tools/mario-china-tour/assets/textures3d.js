// 马里奥中国城市巡游 3D - 程序化高质感 CanvasTexture 贴图工厂
(function (global) {
  "use strict";

  function makeCanvasTex(THREE, w, h, drawFn, repeat) {
    var cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    var g = cv.getContext("2d");
    drawFn(g, w, h);
    var tex = new THREE.CanvasTexture(cv);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    if (repeat) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    }
    return tex;
  }

  function makeSkyTex(THREE, c) {
    return makeCanvasTex(THREE, 16, 256, function (g, w, h) {
      var grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, c.skyTop);
      grad.addColorStop(0.55, c.skyMid || c.skyBot);
      grad.addColorStop(1, c.skyBot);
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);
    }, false);
  }

  function makeGroundTopTex(THREE, c) {
    return makeCanvasTex(THREE, 64, 64, function (g) {
      g.fillStyle = c.groundTop;
      g.fillRect(0, 0, 64, 64);

      if (c.id === "bj") {
        // 北京朱红宫殿金边琉璃砖
        g.strokeStyle = "#f8cc48";
        g.lineWidth = 4;
        g.strokeRect(3, 3, 58, 58);
        g.strokeStyle = "rgba(96,18,12,0.36)";
        g.lineWidth = 2;
        g.strokeRect(13, 13, 38, 38);
      } else if (c.id === "cq") {
        // 重庆暖金灯影石阶
        g.fillStyle = "rgba(255,232,144,0.22)";
        g.fillRect(0, 0, 64, 14);
        g.strokeStyle = "#7a2c10";
        g.lineWidth = 3;
        g.strokeRect(2, 2, 60, 60);
        g.fillStyle = "#d8341c";
        g.fillRect(24, 24, 16, 16);
      } else if (c.id === "cd") {
        // 成都青苔竹韵石板
        g.fillStyle = "rgba(255,255,255,0.14)";
        g.fillRect(0, 0, 64, 10);
        g.strokeStyle = "rgba(24,84,48,0.4)";
        g.lineWidth = 2;
        g.strokeRect(3, 3, 58, 58);
        g.fillStyle = "#88f0a4";
        g.fillRect(10, 22, 16, 4);
        g.fillRect(36, 42, 18, 4);
      } else if (c.id === "sh") {
        // 上海外滩赛博霓虹地砖
        g.fillStyle = "#162448";
        g.fillRect(4, 4, 56, 56);
        g.strokeStyle = "#2ce8dc";
        g.lineWidth = 3;
        g.strokeRect(3, 3, 58, 58);
        g.fillStyle = "#ff4498";
        g.fillRect(8, 29, 48, 5);
      } else if (c.id === "gz") {
        // 广州岭南彩瓷花砖
        g.strokeStyle = "#ffe088";
        g.lineWidth = 3;
        g.strokeRect(4, 4, 56, 56);
        g.fillStyle = "#dc2820";
        g.fillRect(20, 20, 24, 24);
        g.fillStyle = "#ffe060";
        g.fillRect(26, 26, 12, 12);
      } else if (c.id === "xa") {
        // 西安古都青砖城道
        g.strokeStyle = "#ffe090";
        g.lineWidth = 2;
        g.strokeRect(3, 3, 58, 58);
        g.fillStyle = "rgba(70,32,16,0.28)";
        g.fillRect(0, 31, 64, 3);
        g.fillRect(31, 0, 3, 31);
        g.fillRect(16, 34, 3, 30);
      } else if (c.id === "hrb") {
        // 哈尔滨晶莹剔透冰面反光斜纹
        g.fillStyle = "#e8f8ff";
        g.fillRect(0, 0, 64, 64);
        g.fillStyle = "#9cd8fc";
        g.beginPath();
        g.moveTo(0, 22); g.lineTo(22, 0); g.lineTo(36, 0); g.lineTo(0, 36);
        g.closePath();
        g.fill();
        g.beginPath();
        g.moveTo(28, 64); g.lineTo(64, 28); g.lineTo(64, 42); g.lineTo(42, 64);
        g.closePath();
        g.fill();
        g.strokeStyle = "#ffffff";
        g.lineWidth = 3;
        g.strokeRect(2, 2, 60, 60);
      } else {
        // 杭州西湖翠堤青石
        g.fillStyle = "rgba(255,255,255,0.16)";
        g.fillRect(0, 0, 64, 12);
        g.strokeStyle = "rgba(18,74,60,0.35)";
        g.lineWidth = 2;
        g.strokeRect(2, 2, 60, 60);
        g.fillStyle = "#ff98b8";
        g.fillRect(42, 18, 10, 6);
        g.fillRect(12, 42, 10, 6);
      }

      // 清晰顶面亮边增强立体感
      g.fillStyle = "rgba(255,255,255,0.26)";
      g.fillRect(0, 0, 64, 4);
    }, false);
  }

  function makePortalFlagTex(THREE, c) {
    return makeCanvasTex(THREE, 256, 88, function (g, w, h) {
      var grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, c.bannerBg);
      grad.addColorStop(1, "#181420");
      g.fillStyle = grad;
      g.fillRect(0, 0, w, h);

      var fc = c.flagColors || [c.bannerBg, "#ffe060", "#ffffff"];
      g.fillStyle = fc[0]; g.fillRect(0, 0, w, 10);
      g.fillStyle = fc[1]; g.fillRect(0, h - 10, w, 10);

      g.strokeStyle = "#ffe070";
      g.lineWidth = 5;
      g.strokeRect(4, 4, w - 8, h - 8);

      g.fillStyle = "#ffffff";
      g.font = "bold 36px PingFang SC, Hiragino Sans GB, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(c.zh + " · " + c.code, w / 2, h / 2 - 4);

      g.fillStyle = "#ffe890";
      g.font = "bold 16px PingFang SC, sans-serif";
      g.fillText("下一站切换", w / 2, h - 22);
    }, false);
  }

  function makeAbyssTex(THREE, style) {
    return makeCanvasTex(THREE, 64, 64, function (g) {
      if (style === "lava") {
        g.fillStyle = "#7a1608";
        g.fillRect(0, 0, 64, 64);
        g.fillStyle = "#e84014";
        g.fillRect(0, 10, 64, 12);
        g.fillRect(0, 40, 64, 14);
        g.fillStyle = "#ffc438";
        g.fillRect(8, 14, 24, 4);
        g.fillRect(32, 44, 24, 5);
      } else if (style === "ice") {
        g.fillStyle = "#103a68";
        g.fillRect(0, 0, 64, 64);
        g.fillStyle = "#40b4f0";
        g.fillRect(0, 10, 64, 10);
        g.fillRect(0, 40, 64, 10);
        g.fillStyle = "#d4f8ff";
        g.fillRect(8, 13, 26, 3);
        g.fillRect(28, 43, 24, 3);
      } else {
        g.fillStyle = "#0e3c62";
        g.fillRect(0, 0, 64, 64);
        g.fillStyle = "#1e88b8";
        g.fillRect(0, 8, 64, 12);
        g.fillRect(0, 38, 64, 12);
        g.fillStyle = "#98ecff";
        g.fillRect(10, 12, 22, 3);
        g.fillRect(34, 42, 22, 3);
      }
    }, true);
  }

  function createAll(THREE, Cities) {
    var qBlock = makeCanvasTex(THREE, 64, 64, function (g) {
      var grad = g.createLinearGradient(0, 0, 0, 64);
      grad.addColorStop(0, "#ffdc58");
      grad.addColorStop(1, "#e09414");
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      g.strokeStyle = "#5c3008";
      g.lineWidth = 4;
      g.strokeRect(2, 2, 60, 60);
      g.fillStyle = "#fff8d0";
      g.fillRect(8, 8, 6, 6); g.fillRect(50, 8, 6, 6);
      g.fillRect(8, 50, 6, 6); g.fillRect(50, 50, 6, 6);
      g.fillStyle = "#482004";
      g.font = "bold 40px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("?", 34, 35);
      g.fillStyle = "#ffffff";
      g.fillText("?", 32, 33);
    }, false);

    var brick = makeCanvasTex(THREE, 64, 64, function (g) {
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = "rgba(0,0,0,0.34)";
      g.fillRect(0, 30, 64, 4);
      g.fillRect(0, 60, 64, 4);
      g.fillRect(30, 0, 4, 30);
      g.fillRect(14, 34, 4, 26);
      g.fillRect(46, 34, 4, 26);
      g.fillStyle = "rgba(255,255,255,0.28)";
      g.fillRect(2, 2, 26, 4);
      g.fillRect(36, 2, 26, 4);
      g.fillRect(18, 36, 26, 4);
    }, false);

    var stone = makeCanvasTex(THREE, 64, 64, function (g) {
      g.fillStyle = "#dcd4c8";
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = "rgba(255,255,255,0.45)";
      g.fillRect(0, 0, 64, 6);
      g.fillRect(0, 0, 6, 64);
      g.fillStyle = "rgba(0,0,0,0.32)";
      g.fillRect(0, 58, 64, 6);
      g.fillRect(58, 0, 6, 64);
      g.strokeStyle = "rgba(0,0,0,0.2)";
      g.lineWidth = 2;
      g.strokeRect(10, 10, 44, 44);
    }, false);

    var curb = makeCanvasTex(THREE, 64, 64, function (g) {
      g.fillStyle = "#ffd420";
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = "#1c1c20";
      for (var i = -64; i < 128; i += 24) {
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i + 12, 0);
        g.lineTo(i - 20, 64);
        g.lineTo(i - 32, 64);
        g.closePath();
        g.fill();
      }
    }, false);

    // 洪崖洞暖金窗格贴图
    var hongya = makeCanvasTex(THREE, 128, 128, function (g) {
      g.fillStyle = "#5a2410";
      g.fillRect(0, 0, 128, 128);
      for (var y = 10; y < 120; y += 22) {
        g.fillStyle = "#f4a828";
        g.fillRect(0, y - 4, 128, 4);
        for (var x = 10; x < 118; x += 20) {
          g.fillStyle = ((x + y) % 3 === 0) ? "#ffec88" : "#ffb838";
          g.fillRect(x, y + 2, 12, 12);
          g.fillStyle = "#7a2c10";
          g.fillRect(x + 5, y + 2, 2, 12);
        }
      }
    }, false);

    // 上海陆家嘴霓虹玻璃幕墙贴图
    var shanghaiTower = makeCanvasTex(THREE, 64, 128, function (g) {
      g.fillStyle = "#182452";
      g.fillRect(0, 0, 64, 128);
      for (var y = 8; y < 120; y += 12) {
        for (var x = 6; x < 58; x += 12) {
          var pick = (x + y) % 5;
          g.fillStyle = pick === 0 ? "#2ce8dc" : (pick === 1 ? "#ff4c9c" : (pick === 2 ? "#ffe480" : "#344a84"));
          g.fillRect(x, y, 8, 7);
        }
      }
    }, false);

    // 广州岭南早茶招牌贴图
    var gzSign = makeCanvasTex(THREE, 128, 48, function (g, w, h) {
      g.fillStyle = "#c81e1c";
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "#ffd848";
      g.lineWidth = 4;
      g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = "#ffe870";
      g.font = "bold 24px PingFang SC, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("岭南茶楼", w / 2, h / 2 + 1);
    }, false);

    // 成都古风牌坊匾额
    var cdSign = makeCanvasTex(THREE, 128, 44, function (g, w, h) {
      g.fillStyle = "#222c30";
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "#e8c454";
      g.lineWidth = 4;
      g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = "#f4dc78";
      g.font = "bold 22px PingFang SC, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("锦官竹韵", w / 2, h / 2 + 1);
    }, false);

    var skies = Cities.list.map(function (c) { return makeSkyTex(THREE, c); });
    var groundTops = Cities.list.map(function (c) { return makeGroundTopTex(THREE, c); });
    var portalFlags = Cities.list.map(function (c) { return makePortalFlagTex(THREE, c); });

    return {
      qBlock: qBlock,
      brick: brick,
      stone: stone,
      curb: curb,
      hongya: hongya,
      shanghaiTower: shanghaiTower,
      gzSign: gzSign,
      cdSign: cdSign,
      skies: skies,
      groundTops: groundTops,
      portalFlags: portalFlags,
      abyssLava: makeAbyssTex(THREE, "lava"),
      abyssSea: makeAbyssTex(THREE, "sea"),
      abyssIce: makeAbyssTex(THREE, "ice")
    };
  }

  global.MCT3D_TEXTURES = global.MWT3D_TEXTURES = {
    createAll: createAll
  };
})(typeof window !== "undefined" ? window : global);
