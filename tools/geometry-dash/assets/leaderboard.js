(function (root) {
  'use strict';

  var App = (root.GeoDashApp = root.GeoDashApp || {});
  var STORAGE_KEY = 'gd_neon_records_v1';

  var SEED_BOARD = [
    { name: '霓虹节拍侠', score: 100, label: '3关全通' },
    { name: '电音小方块', score: 100, label: '2关通关' },
    { name: '摸鱼律动王', score: 86, label: '极限超频 86%' },
    { name: '手速天花板', score: 72, label: '时空反转 72%' },
    { name: '踩点小能手', score: 54, label: '霓虹序曲 54%' }
  ];

  function loadRecords() {
    var base = {
      bestPctByLevel: {},
      bestEndlessDist: 0,
      totalAttempts: 0,
      clearedLevels: {}
    };
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          base.bestPctByLevel = parsed.bestPctByLevel || {};
          base.bestEndlessDist = Number(parsed.bestEndlessDist) || 0;
          base.totalAttempts = Number(parsed.totalAttempts) || 0;
          base.clearedLevels = parsed.clearedLevels || {};
        }
      }
    } catch (e) {}
    return base;
  }

  function saveRecords(rec) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rec));
    } catch (e) {}
    if (root.xhsBridge && typeof root.xhsBridge.setCloudStorage === 'function') {
      try {
        root.xhsBridge.setCloudStorage({
          key: 'gd_best_endless',
          value: String(rec.bestEndlessDist || 0)
        });
      } catch (e) {}
    }
  }

  function recordAttempt(levelId, pct, distMeters, isPractice) {
    var rec = loadRecords();
    rec.totalAttempts += 1;
    var isNewRecord = false;

    if (!isPractice) {
      if (levelId === 'endless-dash') {
        if (distMeters > rec.bestEndlessDist) {
          rec.bestEndlessDist = Math.floor(distMeters);
          isNewRecord = true;
        }
      } else {
        var prev = rec.bestPctByLevel[levelId] || 0;
        if (pct > prev) {
          rec.bestPctByLevel[levelId] = Math.min(100, Math.floor(pct));
          isNewRecord = true;
        }
        if (pct >= 100) {
          rec.clearedLevels[levelId] = true;
        }
      }
    }

    saveRecords(rec);
    return { records: rec, isNewRecord: isNewRecord };
  }

  function getBoardRows() {
    var rec = loadRecords();
    var bestScore = 0;
    var keys = Object.keys(rec.bestPctByLevel);
    for (var i = 0; i < keys.length; i++) {
      if (rec.bestPctByLevel[keys[i]] > bestScore) {
        bestScore = rec.bestPctByLevel[keys[i]];
      }
    }
    var clearedCount = Object.keys(rec.clearedLevels).length;
    var meLabel = clearedCount > 0
      ? ('已通 ' + clearedCount + ' 关 · 无尽 ' + rec.bestEndlessDist + 'm')
      : ('最高进度 ' + bestScore + '% · 无尽 ' + rec.bestEndlessDist + 'm');

    var rows = SEED_BOARD.slice();
    rows.push({
      name: '我（当前挑战）',
      score: bestScore,
      label: meLabel,
      isMe: true
    });
    rows.sort(function (a, b) {
      return b.score - a.score;
    });
    return rows;
  }

  App.Leaderboard = {
    loadRecords: loadRecords,
    saveRecords: saveRecords,
    recordAttempt: recordAttempt,
    getBoardRows: getBoardRows
  };
})(typeof window !== 'undefined' ? window : globalThis);
