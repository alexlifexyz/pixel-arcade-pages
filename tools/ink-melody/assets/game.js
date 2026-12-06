(function (root) {
  'use strict';

  // 《一笔成曲：墨韵演奏家》主控制器
  var engine = null;
  var mode = 'master'; // 'master' 名帖奏乐 | 'free' 自由测字
  var activeLevelId = '';
  var brushId = 'jianhao';
  var inkId = 'nongmo';
  var instrumentId = 'xingshu';
  var showGrid = true;
  var rafId = 0;
  var lastFrameMs = 0;
  var lastReviewData = null;

  // 字库过滤与自选风格状态
  var libFilterStyle = 'all';
  var libQuery = '';
  var customStyle = 'xingshu';

  function $(id) {
    return typeof document !== 'undefined' ? document.getElementById(id) : null;
  }

  function bindTap(el, fn) {
    if (!el || typeof el.addEventListener !== 'function') return;
    var lastTouchAt = 0;
    el.addEventListener('touchend', function (ev) {
      if (ev) {
        ev.stopPropagation();
        if (ev.cancelable) ev.preventDefault();
      }
      lastTouchAt = Date.now();
      fn(ev);
    }, { passive: false });
    el.addEventListener('click', function (ev) {
      if (ev) ev.stopPropagation();
      if (Date.now() - lastTouchAt < 350) return;
      fn(ev);
    });
  }

  function showToast(msg) {
    var el = $('toast-bar');
    if (!el || !msg) return;
    el.textContent = msg;
    el.classList.add('show');
    if (el._t) clearTimeout(el._t);
    el._t = setTimeout(function () {
      el.classList.remove('show');
    }, 2400);
  }

  function getAllLevels() {
    if (root.InkTemplates && typeof root.InkTemplates.getAllLevels === 'function') {
      return root.InkTemplates.getAllLevels();
    }
    return (root.InkTemplates && root.InkTemplates.LEVELS) || [];
  }

  function currentLevel() {
    var all = getAllLevels();
    if (!all.length) return null;
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === activeLevelId) return all[i];
    }
    activeLevelId = all[0].id;
    return all[0];
  }

  function findInstrumentName(id) {
    var list = (root.InkConfig && root.InkConfig.instruments) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i].name;
    }
    return '古筝竹箫';
  }

  function syncUndoButton() {
    var btn = $('btn-undo');
    if (!btn || !engine) return;
    var count = engine.strokes ? engine.strokes.length : 0;
    btn.disabled = count === 0;
    btn.textContent = count > 0 ? ('退一笔(' + count + ')') : '退一笔';
  }

  // 动态渲染顶部 5 枚快捷选字按钮（当前字必在视野中，左右邻近名帖可单手速切）
  function renderQuickLevelBar() {
    var levelBar = $('master-level-bar');
    if (!levelBar) return;
    var all = getAllLevels();
    if (!all.length) return;

    var curIdx = 0;
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === activeLevelId) { curIdx = i; break; }
    }

    var maxChips = 5;
    var start = Math.max(0, Math.min(all.length - maxChips, curIdx - 2));
    var end = Math.min(all.length, start + maxChips);

    levelBar.innerHTML = '';
    for (var j = start; j < end; j++) {
      (function (lv) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'level-chip' + (lv.id === activeLevelId ? ' active' : '');
        btn.setAttribute('data-level-id', lv.id);
        btn.textContent = lv.char;
        bindTap(btn, function () {
          if (root.InkAudio) root.InkAudio.playClick();
          selectLevelById(lv.id);
        });
        levelBar.appendChild(btn);
      })(all[j]);
    }
  }

  function syncTopHud() {
    var lv = currentLevel();
    var titleEl = $('stage-subtitle');
    var tipEl = $('stage-tip');
    var barWrap = $('master-bar-wrap');
    var modeMasterBtn = $('btn-mode-master');
    var modeFreeBtn = $('btn-mode-free');

    if (modeMasterBtn) modeMasterBtn.classList.toggle('active', mode === 'master');
    if (modeFreeBtn) modeFreeBtn.classList.toggle('active', mode === 'free');
    if (barWrap) barWrap.style.display = mode === 'master' ? 'flex' : 'none';

    if (mode === 'master' && lv) {
      if (titleEl) titleEl.textContent = lv.title + '（' + lv.master + '）';
      if (tipEl) tipEl.textContent = lv.tip;
      if (engine) {
        engine.setGuideLevel(lv);
        engine.setWatermark(lv.title);
      }
      renderQuickLevelBar();
    } else {
      if (titleEl) titleEl.textContent = '素宣自由写字 · 一字测书法人格';
      if (tipEl) tipEl.textContent = '写你的名字或今日心情，运笔快慢将实时生成专属五声音阶古风旋律';
      if (engine) {
        engine.setGuideLevel(null);
        engine.setWatermark('自由写意');
      }
    }

    var instBtns = typeof document !== 'undefined' ? document.querySelectorAll('[data-inst]') : [];
    for (var i = 0; i < instBtns.length; i++) {
      instBtns[i].classList.toggle('active', instBtns[i].getAttribute('data-inst') === instrumentId);
    }

    var brushBtns = typeof document !== 'undefined' ? document.querySelectorAll('[data-brush]') : [];
    for (var b = 0; b < brushBtns.length; b++) {
      brushBtns[b].classList.toggle('active', brushBtns[b].getAttribute('data-brush') === brushId);
    }
    var inkBtns = typeof document !== 'undefined' ? document.querySelectorAll('[data-ink]') : [];
    for (var k = 0; k < inkBtns.length; k++) {
      inkBtns[k].classList.toggle('active', inkBtns[k].getAttribute('data-ink') === inkId);
    }
    syncUndoButton();
  }

  function updateNoteHud(mapped) {
    var pill = $('note-hud-pill');
    if (!pill) return;
    if (!mapped) {
      pill.textContent = '音色：' + findInstrumentName(instrumentId);
      return;
    }
    pill.textContent = '音阶：' + mapped.name + ' · ' + findInstrumentName(instrumentId);
  }

  function switchMode(newMode) {
    mode = newMode === 'free' ? 'free' : 'master';
    if (engine) engine.clear();
    if (root.InkAudio) root.InkAudio.clearEvents();
    if (mode === 'master') {
      var lv = currentLevel();
      if (lv && lv.themeId) {
        instrumentId = lv.themeId;
        if (root.InkAudio) root.InkAudio.setTheme(instrumentId);
      }
    }
    syncTopHud();
    updateNoteHud(null);
  }

  function selectLevelById(id) {
    var all = getAllLevels();
    if (!all.length) return;
    var found = null;
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === id) { found = all[i]; break; }
    }
    if (!found) found = all[0];
    activeLevelId = found.id;
    mode = 'master';
    if (found.themeId) {
      instrumentId = found.themeId;
      if (root.InkAudio) root.InkAudio.setTheme(instrumentId);
    }
    if (engine) engine.clear();
    if (root.InkAudio) root.InkAudio.clearEvents();
    syncTopHud();
    updateNoteHud(null);
  }

  function selectLevel(idx) {
    var all = getAllLevels();
    if (!all.length) return;
    var safeIdx = ((idx % all.length) + all.length) % all.length;
    selectLevelById(all[safeIdx].id);
  }

  // 名帖字库弹窗逻辑
  function renderLibraryGrid() {
    var grid = $('lib-grid');
    var countEl = $('lib-count-label');
    if (!grid) return;

    var all = getAllLevels();
    if (countEl) {
      var presetCount = (root.InkTemplates && root.InkTemplates.LEVELS) ? root.InkTemplates.LEVELS.length : 108;
      var customCount = (root.InkTemplates && root.InkTemplates.getCustomLevels) ? root.InkTemplates.getCustomLevels().length : 0;
      countEl.textContent = customCount > 0
        ? ('名帖大字库（' + presetCount + ' 帖 + ' + customCount + ' 自选）')
        : ('名帖大字库（' + presetCount + ' 字）');
    }

    var q = String(libQuery || '').trim();
    var filtered = all.filter(function (lv) {
      if (libFilterStyle === 'custom') {
        if (!lv.isCustom) return false;
      } else if (libFilterStyle !== 'all') {
        if (lv.style !== libFilterStyle) return false;
      }
      if (q) {
        var hay = lv.char + ' ' + lv.title + ' ' + lv.master + ' ' + lv.manuscript;
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    grid.innerHTML = '';
    if (!filtered.length) {
      var empty = document.createElement('div');
      empty.className = 'res-desc';
      empty.style.padding = '24px 8px';
      empty.style.width = '100%';
      empty.style.textAlign = 'center';
      empty.textContent = libFilterStyle === 'custom'
        ? '还没有添加自选字，点右上角「+ 加字」试试写自己的名字吧'
        : '未找到匹配字帖，换个关键词试试';
      grid.appendChild(empty);
      return;
    }

    for (var i = 0; i < filtered.length; i++) {
      (function (lv) {
        var tile = document.createElement('div');
        tile.className = 'lib-tile' + (lv.id === activeLevelId ? ' active' : '');
        tile.innerHTML =
          '<span class="lib-tile-char"></span>' +
          '<span class="lib-tile-sub"></span>';
        tile.querySelector('.lib-tile-char').textContent = lv.char;
        tile.querySelector('.lib-tile-sub').textContent = lv.manuscript.replace(/[《》]/g, '');

        if (lv.isCustom) {
          var delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'lib-tile-del';
          delBtn.textContent = '×';
          bindTap(delBtn, function (ev) {
            if (ev) ev.stopPropagation();
            if (root.InkTemplates && root.InkTemplates.removeCustomChar) {
              root.InkTemplates.removeCustomChar(lv.char);
            }
            if (activeLevelId === lv.id) {
              selectLevel(0);
            }
            renderLibraryGrid();
            showToast('已移除自选字「' + lv.char + '」');
          });
          tile.appendChild(delBtn);
        }

        bindTap(tile, function () {
          if (root.InkAudio) root.InkAudio.playClick();
          selectLevelById(lv.id);
          closeLibraryModal();
          showToast('已切换至 ' + lv.title);
        });
        grid.appendChild(tile);
      })(filtered[i]);
    }
  }

  function openLibraryModal() {
    var modal = $('library-modal');
    if (!modal) return;
    renderLibraryGrid();
    modal.classList.add('open');
    modal.style.display = 'flex';
  }

  function closeLibraryModal() {
    var input = $('lib-search-input');
    if (input && typeof input.blur === 'function') input.blur();
    var modal = $('library-modal');
    if (modal) {
      modal.classList.remove('open');
      modal.style.display = 'none';
    }
  }

  function openCustomCharModal() {
    var modal = $('custom-char-modal');
    if (!modal) return;
    modal.classList.add('open');
    modal.style.display = 'flex';
  }

  function closeCustomCharModal() {
    var input = $('custom-char-input');
    if (input && typeof input.blur === 'function') input.blur();
    var modal = $('custom-char-modal');
    if (modal) {
      modal.classList.remove('open');
      modal.style.display = 'none';
    }
  }

  function handleConfirmCustomChars() {
    var input = $('custom-char-input');
    var val = input ? String(input.value || '').trim() : '';
    if (!val) {
      showToast('请先输入想要书写的汉字');
      return;
    }
    if (!root.InkTemplates || typeof root.InkTemplates.addCustomChars !== 'function') return;
    var added = root.InkTemplates.addCustomChars(val, customStyle);
    if (!added.length) {
      showToast('未识别到有效文字，请重新输入');
      return;
    }
    if (input) {
      input.value = '';
      if (typeof input.blur === 'function') input.blur();
    }
    closeCustomCharModal();
    closeLibraryModal();
    selectLevelById(added[0].id);
    showToast('已添加「' + added.map(function (x) { return x.char; }).join(' ') + '」并载入宣纸');
  }

  function handleUndoStroke() {
    if (!engine) return;
    var removed = engine.undoLastStroke();
    if (!removed) {
      showToast('当前尚未落笔，无需回退');
      syncUndoButton();
      return;
    }
    if (root.InkAudio) root.InkAudio.playClick();
    syncUndoButton();
    var left = engine.strokes.length;
    showToast(left > 0 ? ('已退回上一笔，当前剩 ' + left + ' 笔') : '已退回至空白宣纸');
  }

  function buildReviewData() {
    var strokes = engine ? engine.strokes : [];
    var personaRes = root.InkPersona
      ? root.InkPersona.analyze(strokes, 640, 740)
      : { persona: { title: '兰亭微醺派', master: '王羲之', seal: '行云流水', badge: '外柔内刚', summary: '笔势清雅从容' }, metrics: {} };

    var lv = mode === 'master' ? currentLevel() : null;
    var matchRes = (mode === 'master' && lv && root.InkTemplates)
      ? root.InkTemplates.evaluateMatch(strokes, lv)
      : null;

    var notes = root.InkAudio ? root.InkAudio.getNoteEvents() : [];

    return {
      mode: mode,
      modeLabel: lv ? ((lv.isCustom ? '自选练字 · ' : '名帖临摹 · ') + lv.title) : '自由写字 · 书法人格',
      level: lv,
      match: matchRes,
      persona: personaRes.persona,
      metrics: personaRes.metrics,
      noteEvents: notes,
      inkCanvas: engine ? engine.getInkLayerCanvas() : null
    };
  }

  function openResultModal() {
    if (!engine || !engine.hasInk()) {
      showToast('请先在宣纸上写几个笔画再品鉴');
      return;
    }
    if (root.InkAudio) root.InkAudio.playSealStamp();

    var data = buildReviewData();
    lastReviewData = data;

    var modal = $('result-modal');
    if (!modal) return;

    var previewCanvas = $('card-preview-canvas');
    if (previewCanvas && root.InkCard) {
      var fullCard = root.InkCard.renderPostcardCanvas(data);
      if (fullCard) {
        previewCanvas.width = fullCard.width;
        previewCanvas.height = fullCard.height;
        previewCanvas.getContext('2d').drawImage(fullCard, 0, 0);
      }
    }

    var badgeEl = $('res-badge');
    var titleEl = $('res-title');
    var descEl = $('res-desc');
    var metricsEl = $('res-metrics');

    if (data.match) {
      if (badgeEl) badgeEl.textContent = '名帖品鉴 · ' + data.match.grade + ' 级 (' + data.match.total + ' 分)';
      if (titleEl) titleEl.textContent = data.persona.title + ' · ' + data.persona.master;
      if (descEl) descEl.textContent = data.match.comment + '。' + data.persona.summary;
      if (metricsEl) {
        metricsEl.textContent = '形似 ' + data.match.shapeScore + '  |  韵律 ' + data.match.rhythmScore + '  |  墨韵 ' + data.match.inkScore;
      }
    } else {
      if (badgeEl) badgeEl.textContent = '书法人格诊断 · ' + data.persona.badge;
      if (titleEl) titleEl.textContent = data.persona.title + '（' + data.persona.master + '）';
      if (descEl) descEl.textContent = data.persona.summary;
      if (metricsEl && data.metrics) {
        metricsEl.textContent = '笔速 ' + data.metrics.speedScore + '  |  飞白 ' + data.metrics.flyScore + '  |  锋芒 ' + data.metrics.sharpScore;
      }
    }

    modal.classList.add('open');
    modal.style.display = 'flex';
  }

  function closeResultModal() {
    var modal = $('result-modal');
    if (modal) {
      modal.classList.remove('open');
      modal.style.display = 'none';
    }
  }

  function handleReplay() {
    if (!engine || !engine.hasInk()) {
      showToast('宣纸尚空，请先写一字');
      return;
    }
    if (root.InkAudio) root.InkAudio.activate();
    showToast('正在一笔一画重放运笔与乐声...');
    engine.startReplay(function (pt, isStart) {
      if (root.InkAudio) {
        var mapped = root.InkAudio.triggerStrokePoint(pt.y / 740, pt.speed || 0.5, isStart, false);
        if (mapped) updateNoteHud(mapped);
      }
    }, function () {
      if (root.InkAudio) root.InkAudio.setGrindLevel(0);
      showToast('回放完毕');
    });
  }

  function handleToggleRecord() {
    if (!root.InkRecorder) return;
    var recBtn = $('btn-record');
    if (root.InkRecorder.isRecording()) {
      root.InkRecorder.stop();
      return;
    }
    if (root.InkAudio) root.InkAudio.activate();
    var stage = $('stage-canvas');
    var started = root.InkRecorder.start(stage, {
      onStart: function () {
        if (recBtn) {
          recBtn.textContent = '停止 0s';
          recBtn.classList.add('recording');
        }
        showToast('开始录制水墨奏曲实录（上限 59 秒）');
      },
      onTick: function (elapsed) {
        if (recBtn) {
          recBtn.textContent = '停止 ' + Math.floor(elapsed / 1000) + 's';
        }
      },
      onFinish: function (res) {
        if (recBtn) {
          recBtn.textContent = '录屏 59s';
          recBtn.classList.remove('recording');
        }
        var secs = Math.max(1, Math.round((res.durationMs || 2000) / 1000));
        var d = buildReviewData();
        root.InkRecorder.postVideoNote(res.blob, {
          secs: secs,
          hasInk: engine ? engine.hasInk() : false,
          mode: d ? d.mode : 'master',
          levelTitle: (d && d.level) ? d.level.title : '',
          char: (d && d.level) ? d.level.char : '',
          personaTitle: (d && d.persona) ? d.persona.title : '兰亭微醺派'
        }, function (ok, msg) {
          showToast(msg || (ok ? '视频笔记已准备' : '录屏已保存'));
        });
      },
      onError: function (err) {
        if (recBtn) {
          recBtn.textContent = '录屏 59s';
          recBtn.classList.remove('recording');
        }
        showToast((err && err.message) || '录屏未能启动');
      }
    });
    if (!started && recBtn) {
      recBtn.textContent = '录屏 59s';
      recBtn.classList.remove('recording');
    }
  }

  function setupCanvasPointerEvents(canvas) {
    if (!canvas || !engine) return;
    var activeMouse = false;

    function onStart(clientX, clientY) {
      if (root.InkAudio) root.InkAudio.activate();
      var pos = engine.clientToStage(clientX, clientY);
      var pt = engine.beginStroke(pos.x, pos.y, Date.now());
      if (root.InkAudio) {
        var mapped = root.InkAudio.triggerStrokePoint(pt.y / 740, 0.35, true, true);
        if (mapped) updateNoteHud(mapped);
      }
      syncUndoButton();
    }

    function onMove(clientX, clientY) {
      var pos = engine.clientToStage(clientX, clientY);
      var pt = engine.moveStroke(pos.x, pos.y, Date.now());
      if (pt && root.InkAudio) {
        var mapped = root.InkAudio.triggerStrokePoint(pt.y / 740, pt.speed, false, true);
        if (mapped) updateNoteHud(mapped);
      }
    }

    function onEnd() {
      engine.endStroke();
      if (root.InkAudio) root.InkAudio.setGrindLevel(0);
      syncUndoButton();
    }

    canvas.addEventListener('touchstart', function (ev) {
      if (ev.cancelable) ev.preventDefault();
      if (!ev.touches || !ev.touches.length) return;
      onStart(ev.touches[0].clientX, ev.touches[0].clientY);
    }, { passive: false });

    canvas.addEventListener('touchmove', function (ev) {
      if (ev.cancelable) ev.preventDefault();
      if (!ev.touches || !ev.touches.length) return;
      onMove(ev.touches[0].clientX, ev.touches[0].clientY);
    }, { passive: false });

    canvas.addEventListener('touchend', function (ev) {
      if (ev.cancelable) ev.preventDefault();
      onEnd();
    }, { passive: false });

    canvas.addEventListener('touchcancel', function () {
      onEnd();
    });

    canvas.addEventListener('mousedown', function (ev) {
      activeMouse = true;
      onStart(ev.clientX, ev.clientY);
    });
    window.addEventListener('mousemove', function (ev) {
      if (!activeMouse) return;
      onMove(ev.clientX, ev.clientY);
    });
    window.addEventListener('mouseup', function () {
      if (!activeMouse) return;
      activeMouse = false;
      onEnd();
    });
  }

  function applyXhsSafeInset() {
    if (root.xhsBridge && typeof root.xhsBridge.windowInfo === 'function') {
      root.xhsBridge.windowInfo(function (info) {
        if (!info || typeof document === 'undefined') return;
        var topPx = 60;
        if (info.menuButtonRect && info.menuButtonRect.bottom) {
          topPx = Math.max(60, Math.ceil(info.menuButtonRect.bottom + 8));
        } else if (info.safeArea && info.safeArea.top) {
          topPx = Math.max(60, Math.ceil(info.safeArea.top + 52));
        }
        document.documentElement.style.setProperty('--xhs-top-inset', topPx + 'px');
      });
    }
  }

  function tickLoop(now) {
    if (!lastFrameMs) lastFrameMs = now;
    var dt = Math.min(50, Math.max(4, now - lastFrameMs));
    lastFrameMs = now;
    if (engine) {
      engine.update(dt);
      engine.render();
    }
    rafId = root.requestAnimationFrame(tickLoop);
  }

  function init() {
    var canvas = $('stage-canvas');
    if (canvas && root.InkBrushEngine) {
      engine = new root.InkBrushEngine(canvas);
      setupCanvasPointerEvents(canvas);
    }

    bindTap($('btn-mode-master'), function () {
      if (root.InkAudio) root.InkAudio.playClick();
      switchMode('master');
    });
    bindTap($('btn-mode-free'), function () {
      if (root.InkAudio) root.InkAudio.playClick();
      switchMode('free');
    });

    bindTap($('btn-sound'), function () {
      if (!root.InkAudio) return;
      var m = root.InkAudio.toggleMute();
      var el = $('btn-sound');
      if (el) el.textContent = m ? '静音' : '声景';
      showToast(m ? '已关闭古风声景' : '已开启古风声景');
    });

    bindTap($('btn-grid'), function () {
      showGrid = !showGrid;
      if (engine) engine.setGrid(showGrid);
      var el = $('btn-grid');
      if (el) el.textContent = showGrid ? '米字格' : '素宣';
      if (root.InkAudio) root.InkAudio.playClick();
    });

    bindTap($('btn-record'), handleToggleRecord);

    // 逐笔回退 / 重写 / 回放 / 出卡
    bindTap($('btn-undo'), handleUndoStroke);

    bindTap($('btn-clear'), function () {
      if (engine) engine.clear();
      if (root.InkAudio) {
        root.InkAudio.clearEvents();
        root.InkAudio.playChordClear();
      }
      syncUndoButton();
      updateNoteHud(null);
      showToast('已换新宣纸');
    });

    bindTap($('btn-replay'), handleReplay);
    bindTap($('btn-card'), openResultModal);

    // 108+ 字库弹窗绑定
    bindTap($('btn-open-library'), openLibraryModal);
    bindTap($('btn-close-library'), closeLibraryModal);
    bindTap($('btn-lib-to-custom'), openCustomCharModal);
    bindTap($('btn-random-char'), function () {
      var all = getAllLevels();
      if (!all.length) return;
      var pick = all[Math.floor(Math.random() * all.length)];
      selectLevelById(pick.id);
      closeLibraryModal();
      showToast('随机抽到 ' + pick.title);
    });

    var searchInput = $('lib-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        libQuery = searchInput.value || '';
        renderLibraryGrid();
      });
    }

    var tabEls = typeof document !== 'undefined' ? document.querySelectorAll('.lib-tab[data-style]') : [];
    for (var ti = 0; ti < tabEls.length; ti++) {
      (function (el) {
        bindTap(el, function () {
          libFilterStyle = el.getAttribute('data-style') || 'all';
          for (var x = 0; x < tabEls.length; x++) {
            tabEls[x].classList.toggle('active', tabEls[x] === el);
          }
          renderLibraryGrid();
        });
      })(tabEls[ti]);
    }

    // 自定义加字弹窗绑定
    bindTap($('btn-open-custom'), openCustomCharModal);
    bindTap($('btn-close-custom'), closeCustomCharModal);
    bindTap($('btn-confirm-custom'), handleConfirmCustomChars);

    var quickBtns = typeof document !== 'undefined' ? document.querySelectorAll('.quick-char-pill[data-qchar]') : [];
    for (var qi = 0; qi < quickBtns.length; qi++) {
      (function (el) {
        bindTap(el, function () {
          var inp = $('custom-char-input');
          if (inp) inp.value = el.getAttribute('data-qchar') || '';
        });
      })(quickBtns[qi]);
    }

    var cStyleBtns = typeof document !== 'undefined' ? document.querySelectorAll('[data-cstyle]') : [];
    for (var ci = 0; ci < cStyleBtns.length; ci++) {
      (function (el) {
        bindTap(el, function () {
          customStyle = el.getAttribute('data-cstyle') || 'xingshu';
          for (var x = 0; x < cStyleBtns.length; x++) {
            cStyleBtns[x].classList.toggle('active', cStyleBtns[x] === el);
          }
        });
      })(cStyleBtns[ci]);
    }

    // 明信片 & 合集弹窗绑定
    bindTap($('btn-close-result'), closeResultModal);
    bindTap($('btn-save-card'), function () {
      if (!lastReviewData || !root.InkCard) return;
      root.InkCard.saveToAlbum(lastReviewData, function (ok, msg) {
        showToast(msg);
        if (ok && root.InkGuide) {
          root.InkGuide.showMenuGuide('摸鱼解压实验室 · 墨宝已留存', '1. 点击右上角「···」  2. 进主页畅玩更多原创解压小工具');
        }
      });
    });
    bindTap($('btn-post-card'), function () {
      if (!lastReviewData || !root.InkCard) return;
      root.InkCard.postImageNote(lastReviewData, function (ok, msg) {
        showToast(msg);
      });
    });

    bindTap($('btn-more-tools'), function () {
      if (root.InkGuide) root.InkGuide.openCollectionModal();
    });
    bindTap($('btn-close-collection'), function () {
      if (root.InkGuide) root.InkGuide.closeCollectionModal();
    });
    bindTap($('btn-trigger-top-guide'), function () {
      if (root.InkGuide) {
        root.InkGuide.closeCollectionModal();
        root.InkGuide.showMenuGuide('摸鱼解压实验室', '1. 点击右上角「···」  2. 点作者旁进主页体验更多解压小工具', true);
      }
    });

    // 音色、笔毫、墨色切换
    var instEls = typeof document !== 'undefined' ? document.querySelectorAll('[data-inst]') : [];
    for (var ii = 0; ii < instEls.length; ii++) {
      (function (el) {
        bindTap(el, function () {
          instrumentId = el.getAttribute('data-inst');
          if (root.InkAudio) {
            root.InkAudio.activate();
            root.InkAudio.setTheme(instrumentId);
            root.InkAudio.triggerStrokePoint(0.42, 0.7, true, false);
          }
          syncTopHud();
          updateNoteHud(null);
        });
      })(instEls[ii]);
    }

    var brushEls = typeof document !== 'undefined' ? document.querySelectorAll('[data-brush]') : [];
    for (var bi = 0; bi < brushEls.length; bi++) {
      (function (el) {
        bindTap(el, function () {
          brushId = el.getAttribute('data-brush');
          if (engine) engine.setBrush(brushId);
          if (root.InkAudio) root.InkAudio.playClick();
          syncTopHud();
        });
      })(brushEls[bi]);
    }

    var inkEls = typeof document !== 'undefined' ? document.querySelectorAll('[data-ink]') : [];
    for (var ki = 0; ki < inkEls.length; ki++) {
      (function (el) {
        bindTap(el, function () {
          inkId = el.getAttribute('data-ink');
          if (engine) engine.setInk(inkId);
          if (root.InkAudio) root.InkAudio.playClick();
          syncTopHud();
        });
      })(inkEls[ki]);
    }

    selectLevel(0);
    applyXhsSafeInset();
    if (typeof root.requestAnimationFrame === 'function') {
      rafId = root.requestAnimationFrame(tickLoop);
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  root.InkGame = {
    init: init,
    switchMode: switchMode,
    selectLevel: selectLevel,
    selectLevelById: selectLevelById,
    handleUndoStroke: handleUndoStroke,
    buildReviewData: buildReviewData,
    getEngine: function () { return engine; }
  };
})(typeof window !== 'undefined' ? window : this);
