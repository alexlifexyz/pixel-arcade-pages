(function (root) {
  'use strict';

  var Data = root.CloudCatData;
  var Renderer = root.CloudCatRenderer;

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function wrapTextLines(ctx, text, maxWidth) {
    var lines = [];
    var curr = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ctx.measureText(curr + ch).width > maxWidth && curr.length > 0) {
        lines.push(curr);
        curr = ch;
      } else {
        curr += ch;
      }
    }
    if (curr) lines.push(curr);
    return lines;
  }

  function formatDateStr() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '.' + m + '.' + day;
  }

  function renderReportCard(canvas, summary) {
    if (!canvas || !summary) return '';
    canvas.width = 720;
    canvas.height = 960;
    var ctx = canvas.getContext('2d');
    var fontStack = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
    var cat = Data.getCatById(summary.catId);

    // 1. 暖奶油手账纸底色 (#FDF6E9) + 顶部 14px 焦糖波点饰带
    ctx.fillStyle = '#FDF6E9';
    ctx.fillRect(0, 0, 720, 960);

    ctx.fillStyle = '#E6834C';
    ctx.fillRect(0, 0, 720, 14);
    ctx.fillStyle = '#FFF8E7';
    for (var dx = 18; dx < 720; dx += 28) {
      ctx.beginPath();
      ctx.arc(dx, 7, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. 顶部猫馆打卡页眉 (y: 0 ~ 142)
    var reportTitle = summary.swatCount >= 2 ? '今日主子赐爪报告' : '今日主子侍寝报告';
    ctx.fillStyle = '#3D2B1F';
    ctx.font = 'bold 40px ' + fontStack;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(reportTitle, 46, 72);

    ctx.fillStyle = '#7A6353';
    ctx.font = '600 20px ' + fontStack;
    ctx.fillText(cat.name + ' · ' + cat.titleTag, 46, 116);

    // 右上角圆形咖啡色猫爪营业邮戳含当日日期 YYYY.MM.DD
    ctx.save();
    ctx.translate(612, 78);
    ctx.rotate(-0.14);
    ctx.strokeStyle = '#7A5438';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 41, 0, Math.PI * 2);
    ctx.stroke();

    if (Renderer && Renderer.drawPawPrint) {
      Renderer.drawPawPrint(ctx, 0, -13, 0, 0.85, '#7A5438');
    }
    ctx.fillStyle = '#7A5438';
    ctx.font = 'bold 14px ' + fontStack;
    ctx.textAlign = 'center';
    ctx.fillText(formatDateStr(), 0, 22);
    ctx.restore();

    // 3. 主子情绪特写主框 (x: 46~674, y: 154~512)
    drawRoundedRect(ctx, 46, 154, 628, 358, 24);
    ctx.fillStyle = '#F7EAD5';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#DEC5A3';
    ctx.stroke();

    // 内部浅暖光环
    var innerGrad = ctx.createRadialGradient(360, 315, 25, 360, 315, 190);
    innerGrad.addColorStop(0, '#FFFDF7');
    innerGrad.addColorStop(1, 'rgba(255, 253, 247, 0)');
    ctx.fillStyle = innerGrad;
    ctx.beginPath();
    ctx.arc(360, 315, 190, 0, Math.PI * 2);
    ctx.fill();

    // 同源写实精灵图 + 动态情绪表情：零挨爪呈月牙眼呼噜侍寝态，挨过爪呈傲娇飞机耳态
    var isSwatted = summary.swatCount > 0;
    if (Renderer && Renderer.renderCatAvatar) {
      ctx.save();
      drawRoundedRect(ctx, 48, 156, 624, 354, 22);
      ctx.clip();
      Renderer.renderCatAvatar(ctx, cat, {
        mood: isSwatted ? 'AIRPLANE_EARS' : 'PURRING',
        airplaneRatio: isSwatted ? 0.9 : 0.0,
        breathPhase: 0.6,
        tailPhase: 0.3,
        nodes: {
          cheekL: { dx: 0, dy: 0 },
          cheekR: { dx: 0, dy: 0 },
          earL: { dx: 0, dy: 0 },
          earR: { dx: 0, dy: 0 },
          chin: { dx: 0, dy: 0 },
          head: { dx: 0, dy: 0 },
          belly: { dx: 0, dy: 0 }
        }
      }, {
        box: { x: 205, y: 170, w: 310, h: 310, srcSize: 560 },
        noWarp: !isSwatted
      });
      ctx.restore();
    }

    // 若挨过爪，在右上角叠加对应数量的半透明粉爪印
    if (isSwatted && Renderer && Renderer.drawPawPrint) {
      var showPaws = Math.min(5, summary.swatCount);
      for (var p = 0; p < showPaws; p++) {
        Renderer.drawPawPrint(ctx, 622 - p * 36, 200 + (p % 2) * 16, -0.25 + p * 0.14, 0.72, '#D95B5B');
      }
    }

    // 底部居中展示主子名 + 动态称号印章
    drawRoundedRect(ctx, 130, 444, 460, 52, 26);
    ctx.fillStyle = '#FFFDF7';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#DEC5A3';
    ctx.stroke();

    ctx.fillStyle = '#3D2B1F';
    ctx.font = 'bold 23px ' + fontStack;
    ctx.textAlign = 'center';
    ctx.fillText(cat.name + ' · ' + summary.title, 360, 470);

    // 印章盖章角标
    ctx.save();
    ctx.translate(585, 434);
    ctx.rotate(-0.18);
    drawRoundedRect(ctx, -66, -22, 132, 44, 10);
    ctx.fillStyle = 'rgba(255, 251, 244, 0.92)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = summary.titleColor || '#D95B5B';
    ctx.stroke();
    ctx.fillStyle = summary.titleColor || '#D95B5B';
    ctx.font = 'bold 18px ' + fontStack;
    ctx.textAlign = 'center';
    ctx.fillText(isSwatted ? '赐爪认证' : '呼噜认证', 0, 1);
    ctx.restore();

    // 4. 三栏撸猫核心指标 (x: 46~674, y: 532~656)
    var cards = [
      { label: '呼噜时长', value: summary.purrSec + ' 秒', color: '#3D2B1F' },
      { label: '亲密好感', value: summary.sessionPurrPts + ' 分', color: '#C45A28' },
      { label: '被赏爪印', value: summary.swatCount + ' 爪', color: summary.swatCount > 0 ? '#C93838' : '#3D2B1F' }
    ];
    for (var i = 0; i < cards.length; i++) {
      var cx = 46 + i * (198 + 17);
      drawRoundedRect(ctx, cx, 532, 198, 124, 18);
      ctx.fillStyle = '#FFFDF7';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#DEC5A3';
      ctx.stroke();

      ctx.fillStyle = '#7A6353';
      ctx.font = '600 20px ' + fontStack;
      ctx.textAlign = 'center';
      ctx.fillText(cards[i].label, cx + 99, 570);

      ctx.fillStyle = cards[i].color;
      ctx.font = 'bold 34px ' + fontStack;
      ctx.fillText(cards[i].value, cx + 99, 618);
    }

    // 5. 主子亲笔傲娇评语 (x: 46~674, y: 676~824)
    ctx.save();
    drawRoundedRect(ctx, 46, 676, 628, 148, 20);
    ctx.fillStyle = '#FFFBF4';
    ctx.fill();
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#C9A87E';
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#7A6353';
    ctx.font = 'bold 19px ' + fontStack;
    ctx.textAlign = 'left';
    ctx.fillText('主子亲笔批语：', 72, 708);

    ctx.fillStyle = '#3D2B1F';
    ctx.font = 'bold 23px ' + fontStack;
    var quoteLines = wrapTextLines(ctx, '「' + summary.quote + '」', 572);
    for (var q = 0; q < Math.min(2, quoteLines.length); q++) {
      ctx.fillText(quoteLines[q], 72, 744 + q * 30);
    }

    // 高频手法小标签
    drawRoundedRect(ctx, 72, 784, 240, 28, 14);
    ctx.fillStyle = '#F2E4CE';
    ctx.fill();
    ctx.fillStyle = '#5B402D';
    ctx.font = 'bold 16px ' + fontStack;
    ctx.textAlign = 'center';
    ctx.fillText('高频手法：' + (summary.favoriteActionLabel || '狂揉软腮帮'), 192, 798);

    // 6. 底部品牌署名条 (x: 0~720, y: 856~960)
    ctx.fillStyle = '#4A3528';
    ctx.fillRect(0, 856, 720, 104);

    ctx.fillStyle = '#FFFDF7';
    ctx.font = 'bold 30px ' + fontStack;
    ctx.textAlign = 'left';
    ctx.fillText('摸鱼解压实验室', 46, 894);

    ctx.fillStyle = '#F2C572';
    ctx.font = '600 20px ' + fontStack;
    ctx.fillText('云端撸猫馆 · 捏脸听呼噜', 46, 930);

    drawRoundedRect(ctx, 474, 884, 200, 48, 24);
    ctx.fillStyle = '#FFF5E1';
    ctx.fill();
    ctx.fillStyle = '#4A3528';
    ctx.font = 'bold 22px ' + fontStack;
    ctx.textAlign = 'center';
    ctx.fillText('#小红书小工具', 574, 908);

    return canvas.toDataURL('image/png');
  }

  function writeTempImageDataUrl(mt, dataUrl) {
    return new Promise(function (resolve, reject) {
      if (!mt || typeof mt.writeTempFile !== 'function') {
        reject(new Error('no-writeTempFile'));
        return;
      }
      var done = false;
      var ok = function (r) { if (!done) { done = true; resolve(r); } };
      var fail = function (e) { if (!done) { done = true; reject(e); } };
      try {
        var ret = mt.writeTempFile({
          data: dataUrl,
          fileType: '.png',
          suffix: '.png',
          success: ok,
          fail: fail
        });
        if (ret && typeof ret.then === 'function') ret.then(ok, fail);
      } catch (e) {
        fail(e);
      }
    });
  }

  function downloadDataUrl(dataUrl, filename) {
    try {
      var a = document.createElement('a');
      a.href = dataUrl;
      a.download = filename || 'cloud-cat-cafe-card.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {}
  }

  function saveCardToAlbum(canvas, callback) {
    var dataUrl = canvas.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;
    if (!mt || typeof mt.writeTempFile !== 'function' || typeof mt.saveImageToPhotosAlbum !== 'function') {
      downloadDataUrl(dataUrl, 'cloud-cat-cafe-report.png');
      if (callback) callback(false, '已下载 720x960 侍寝战绩卡');
      return;
    }

    var writtenPath = '';
    writeTempImageDataUrl(mt, dataUrl).then(function (r) {
      writtenPath = (r && (r.filePath || r.tempFilePath)) || '';
      if (!writtenPath) throw new Error('no-file');
      return new Promise(function (resolve, reject) {
        try {
          var ret = mt.saveImageToPhotosAlbum({
            filePath: writtenPath,
            success: resolve,
            fail: reject
          });
          if (ret && typeof ret.then === 'function') ret.then(resolve, reject);
        } catch (e) {
          reject(e);
        }
      });
    }).then(function () {
      if (writtenPath && typeof mt.removeTempFile === 'function') {
        setTimeout(function () {
          try { mt.removeTempFile({ filePath: writtenPath }); } catch (e) {}
        }, 12000);
      }
      if (callback) callback(true, '已保存侍寝战绩卡到相册');
    }).catch(function () {
      if (callback) callback(false, '保存相册失败，请检查权限');
    });
  }

  function postCardNote(canvas, summary, callback) {
    var dataUrl = canvas.toDataURL('image/png');
    var mt = root.xhs && root.xhs.miniTool;
    var cfg = root.CAT_CONFIG || {};
    summary = summary || {};
    var title = (cfg.shareTitle || '上班偷摸揉胖橘腮帮，呼噜震手太上头').slice(0, 20);
    var content = (cfg.toolTag || '#小红书小工具') + ' 今天在工位撸了「' +
      (summary.catName || '大脸胖橘') + '」' + (summary.purrSec || 0) + ' 秒，亲密分 ' +
      (summary.sessionPurrPts || 0) + ' 分，获封「' + (summary.title || '御用下巴首席') + '」！' +
      (summary.swatCount > 0 ? ('手欠摸肚皮被主子赏了 ' + summary.swatCount + ' 爪。') : '低频呼噜震手超解压！') +
      ' ' + (cfg.brandTag || '#摸鱼解压实验室') + ' #云端撸猫 #解压小游戏';

    if (!mt || typeof mt.writeTempFile !== 'function' || typeof mt.postNote !== 'function') {
      downloadDataUrl(dataUrl, 'cloud-cat-cafe-report.png');
      if (callback) callback(false, '已下载战绩卡图片，可在小红书发图文笔记');
      return;
    }

    var writtenPath = '';
    writeTempImageDataUrl(mt, dataUrl).then(function (r) {
      writtenPath = (r && (r.filePath || r.tempFilePath)) || '';
      if (!writtenPath) throw new Error('no-file');
      return new Promise(function (resolve, reject) {
        try {
          var ret = mt.postNote({
            title: title,
            content: content,
            pageType: 'photo_publish',
            mediaInfo: {
              image_resources: [{ url: writtenPath }]
            },
            success: resolve,
            fail: reject
          });
          if (ret && typeof ret.then === 'function') ret.then(resolve, reject);
        } catch (e) {
          reject(e);
        }
      });
    }).then(function () {
      if (writtenPath && typeof mt.removeTempFile === 'function') {
        setTimeout(function () {
          try { mt.removeTempFile({ filePath: writtenPath }); } catch (e) {}
        }, 15000);
      }
      if (callback) callback(true, '正在打开图文笔记发布页');
    }).catch(function () {
      if (callback) callback(false, '唤起发布页失败，请重试');
    });
  }

  root.CloudCatCard = {
    renderReportCard: renderReportCard,
    saveCardToAlbum: saveCardToAlbum,
    postCardNote: postCardNote
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
