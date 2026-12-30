/**
 * xhs-bridge.js
 * 小红书小工具端能力的轻量封装，按官方容器文档实现：
 * - 客户端版本：先同步读 window.xhs.launchOptions，读不到再异步 getLaunchOptions；取不到按不支持处理。
 * - 存储：9.46+ 用容器 setStorage / getStorage（data 为 JSON 字符串），浏览器缓存只作低版本兜底。
 * - 振动：9.50+ 用 vibrateShort({ type })。
 * 所有端能力调用都先判空、再捕获失败，普通浏览器里静默降级。
 */
(function (root, factory) {
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.xhsBridge = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STORAGE_MIN = 9460;
  var WINDOW_MIN = 9490;
  var VIBRATE_MIN = 9500;
  var FOLLOW_MIN = 9510;
  var LEADERBOARD_MIN = 9510;
  var CLOUD_STORAGE_MIN = 9510;
  var SHARE_MIN = 9530;
  var REWARD_MIN = 9533;
  var KEEP_SCREEN_ON_MIN = 9550;
  var CAPSULE_MIN = 9550;
  var MEDIA_SAVE_MIN = 9560;

  var hasWindow = typeof window !== 'undefined';
  var isXhs = hasWindow && typeof window.xhs !== 'undefined';
  var version = -1;
  var cachedLaunchOptions = null;
  var versionPromise = null;

  function miniTool() {
    if (!hasWindow || !window.xhs) return null;
    return window.xhs.miniTool || null;
  }

  // preview.py 只往开发态预览 ZIP 注入该标志；正式包始终不含此标志。
  // 开发态不调用需发布配置授权的高级能力，避免容器原生权限提示干扰真机验收。
  function isPreviewMode() {
    return !!(hasWindow && window.XHS_PREVIEW_MODE === true);
  }

  function readBuildVersion(launchOptions) {
    var env = launchOptions && launchOptions.miniToolEnv;
    return Number(env && env.buildVersion) || 0;
  }

  function readSyncLaunchOptions() {
    if (!hasWindow) return null;
    return (window.xhs && window.xhs.launchOptions) || (window.$xhs && window.$xhs.launchOptions) || null;
  }

  function syncVersion() {
    try {
      var opts = readSyncLaunchOptions();
      if (opts && typeof opts === 'object') cachedLaunchOptions = opts;
      return Math.floor(readBuildVersion(opts) / 1000);
    } catch (e) {
      return 0;
    }
  }

  /** 返回 Promise<客户端版本>，如 9462 代表 9.46.2；取不到为 0。结果会缓存。 */
  function ready() {
    if (versionPromise) return versionPromise;
    var v = syncVersion();
    if (v > 0) {
      version = v;
      versionPromise = Promise.resolve(v);
      return versionPromise;
    }
    var tool = miniTool();
    if (!tool || typeof tool.getLaunchOptions !== 'function') {
      version = 0;
      versionPromise = Promise.resolve(0);
      return versionPromise;
    }
    versionPromise = new Promise(function (resolve) {
      var settled = false;
      var timer = null;
      var finish = function (res) {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (res && typeof res === 'object') cachedLaunchOptions = res;
        version = Math.floor(readBuildVersion(res) / 1000);
        resolve(version);
      };
      timer = setTimeout(function () {
        finish(null);
      }, 2000);
      try {
        var ret = tool.getLaunchOptions({
          success: finish,
          fail: function () {
            finish(null);
          }
        });
        if (ret && typeof ret.then === 'function') {
          ret.then(finish, function () {
            finish(null);
          });
        }
      } catch (e) {
        finish(null);
      }
    });
    return versionPromise;
  }

  function can(name, min) {
    var tool = miniTool();
    return !!tool && typeof tool[name] === 'function' && version >= Number(min || 0);
  }

  function getVersion() {
    if (version >= 0) return version;
    var v = syncVersion();
    if (v > 0) version = v;
    return v;
  }

  function isClientVersionAtLeast(min) {
    var target = Number(min) || 0;
    return ready().then(function (v) {
      return v >= target;
    });
  }

  function getLaunchOptions() {
    return ready().then(function () {
      return cachedLaunchOptions;
    });
  }

  function pickBoolFlag(obj, keys) {
    if (!obj || typeof obj !== 'object') return null;
    for (var i = 0; i < keys.length; i++) {
      var val = obj[keys[i]];
      if (typeof val === 'boolean') return val;
      if (val === 1 || val === '1' || val === 'true') return true;
      if (val === 0 || val === '0' || val === 'false') return false;
    }
    return null;
  }

  function readQueryFlag(name) {
    try {
      if (!hasWindow || !window.location || !window.location.search) return null;
      var q = new URLSearchParams(window.location.search);
      var raw = q.get(name);
      if (raw === '1' || raw === 'true') return true;
      if (raw === '0' || raw === 'false') return false;
    } catch (e) {}
    return null;
  }

  function readRewardConfig() {
    var qFlag = readQueryFlag('reward');
    if (qFlag !== null) return { mode: qFlag ? 'force_on' : 'force_off', enabled: qFlag };

    if (hasWindow && typeof window.XHS_REWARD_ENABLED === 'boolean') {
      return { mode: 'global', enabled: window.XHS_REWARD_ENABLED };
    }

    var cfg = hasWindow ? (window.GGEMU_CONFIG || window.CONFIG || window.APP_CONFIG || null) : null;
    if (cfg && typeof cfg.rewardEnabled === 'boolean') {
      return { mode: 'config', enabled: cfg.rewardEnabled };
    }

    var keys = ['rewardEnabled', 'enableReward', 'rewardAuthorEnabled', 'canReward', 'rewardSwitch'];
    if (cachedLaunchOptions) {
      var direct = pickBoolFlag(cachedLaunchOptions, keys);
      if (direct !== null) return { mode: 'launch_options', enabled: direct };
      var envFlag = pickBoolFlag(cachedLaunchOptions.miniToolEnv, keys);
      if (envFlag !== null) return { mode: 'launch_env', enabled: envFlag };
      var pubFlag = pickBoolFlag(cachedLaunchOptions.publishConfig || cachedLaunchOptions.extConfig, keys);
      if (pubFlag !== null) return { mode: 'launch_publish', enabled: pubFlag };
    }

    if (cfg && cfg.rewardEnabled === 'auto') {
      return { mode: 'auto', enabled: true };
    }

    return { mode: 'auto_default', enabled: true };
  }

  function invokeMiniToolApi(apiName, params, timeoutMs) {
    return new Promise(function (resolve) {
      var tool = miniTool();
      if (!tool || typeof tool[apiName] !== 'function') {
        resolve({ ok: false, reason: 'unavailable', errMsg: apiName + ' unavailable' });
        return;
      }
      var settled = false;
      var timer = null;
      var finish = function (payload) {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(payload);
      };
      if (timeoutMs && timeoutMs > 0) {
        timer = setTimeout(function () {
          finish({ ok: false, reason: 'timeout', errMsg: apiName + ':timeout' });
        }, timeoutMs);
      }
      var args = {};
      if (params && typeof params === 'object') {
        for (var k in params) {
          if (Object.prototype.hasOwnProperty.call(params, k)) args[k] = params[k];
        }
      }
      args.success = function (res) {
        var msg = (res && res.errMsg) || (apiName + ':ok');
        finish({ ok: true, data: res || {}, errMsg: msg });
      };
      args.fail = function (err) {
        var msg = (err && err.errMsg) || (apiName + ':fail');
        var code = err && typeof err.errCode === 'number' ? err.errCode : undefined;
        finish({ ok: false, reason: 'fail', errCode: code, errMsg: msg, error: err });
      };
      try {
        var ret = tool[apiName](args);
        if (ret && typeof ret.then === 'function') {
          ret.then(args.success, args.fail);
        }
      } catch (e) {
        finish({ ok: false, reason: 'exception', errMsg: (e && e.message) || (apiName + ':exception') });
      }
    });
  }

  var navigateInFlight = false;
  if (hasWindow && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') navigateInFlight = false;
    });
    window.addEventListener('pageshow', function () {
      navigateInFlight = false;
    });
  }

  function utf8ByteLength(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str).length;
    }
    try {
      return unescape(encodeURIComponent(str)).length;
    } catch (e) {
      return str.length * 3;
    }
  }

  function isPlainJsonObject(val) {
    return Object.prototype.toString.call(val) === '[object Object]';
  }

  function extractReferrer(opts) {
    if (!opts || typeof opts !== 'object') return null;
    var biz = opts.miniToolBizQuery;
    var ref = (biz && biz.referrerInfo) || opts.referrerInfo;
    if (!ref || typeof ref !== 'object') return null;
    var extra = isPlainJsonObject(ref.extraData) ? ref.extraData : {};
    return {
      appId: typeof ref.appId === 'string' ? ref.appId : '',
      extraData: extra
    };
  }

  function getReferrerInfoSync() {
    try {
      var syncOpts = readSyncLaunchOptions();
      var syncRef = extractReferrer(syncOpts);
      if (syncRef) return syncRef;
    } catch (e) {}
    try {
      if (cachedLaunchOptions) return extractReferrer(cachedLaunchOptions);
    } catch (e) {}
    return null;
  }

  function matchesTargetReferrer(ref, targetAppId, targetId) {
    if (!ref || typeof ref !== 'object') {
      return { directFromTarget: false, inStack: false };
    }
    var extra = isPlainJsonObject(ref.extraData) ? ref.extraData : {};
    var direct = !!(
      (targetAppId && ref.appId === targetAppId) ||
      (targetId && extra.from === targetId)
    );
    var inStack = direct || !!(
      extra.hallInStack === 1 ||
      extra.hallInStack === true ||
      (targetAppId && extra.rootHallAppId === targetAppId)
    );
    return { directFromTarget: direct, inStack: inStack };
  }

  function detectBackApi() {
    var tool = miniTool();
    var rootXhs = hasWindow && window.xhs ? window.xhs : null;
    var candidates = [
      { host: tool, scope: 'miniTool', name: 'navigateBackMiniTool', build: function (extra) { return { extraData: extra }; } },
      { host: tool, scope: 'miniTool', name: 'exitMiniTool', build: function () { return {}; } },
      { host: tool, scope: 'miniTool', name: 'closeMiniTool', build: function () { return {}; } },
      { host: tool, scope: 'miniTool', name: 'navigateBack', build: function () { return { delta: 1 }; } },
      { host: tool, scope: 'miniTool', name: 'closeWindow', build: function () { return {}; } },
      { host: tool, scope: 'miniTool', name: 'close', build: function () { return {}; } },
      { host: rootXhs, scope: 'xhs', name: 'navigateBackMiniTool', build: function (extra) { return { extraData: extra }; } },
      { host: rootXhs, scope: 'xhs', name: 'exitMiniTool', build: function () { return {}; } },
      { host: rootXhs, scope: 'xhs', name: 'closeMiniTool', build: function () { return {}; } },
      { host: rootXhs, scope: 'xhs', name: 'navigateBack', build: function () { return { delta: 1 }; } }
    ];
    for (var i = 0; i < candidates.length; i++) {
      var c = candidates[i];
      if (c.host && typeof c.host[c.name] === 'function') {
        return c;
      }
    }
    return null;
  }

  function invokeHostApi(host, apiName, params, timeoutMs) {
    return new Promise(function (resolve) {
      if (!host || typeof host[apiName] !== 'function') {
        resolve({ ok: false, reason: 'unavailable', errMsg: apiName + ' unavailable' });
        return;
      }
      var settled = false;
      var timer = null;
      var finish = function (payload) {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(payload);
      };
      if (timeoutMs && timeoutMs > 0) {
        timer = setTimeout(function () {
          finish({ ok: false, reason: 'timeout', errMsg: apiName + ':timeout' });
        }, timeoutMs);
      }
      var args = {};
      if (params && typeof params === 'object') {
        for (var k in params) {
          if (Object.prototype.hasOwnProperty.call(params, k)) args[k] = params[k];
        }
      }
      args.success = function (res) {
        var msg = (res && res.errMsg) || (apiName + ':ok');
        finish({ ok: true, data: res || {}, errMsg: msg });
      };
      args.fail = function (err) {
        var msg = (err && err.errMsg) || (apiName + ':fail');
        var code = err && typeof err.errCode === 'number' ? err.errCode : undefined;
        finish({ ok: false, reason: 'fail', errCode: code, errMsg: msg, error: err });
      };
      try {
        var ret = host[apiName](args);
        if (ret && typeof ret.then === 'function') {
          ret.then(args.success, args.fail);
        }
      } catch (e) {
        finish({ ok: false, reason: 'exception', errMsg: (e && e.message) || (apiName + ':exception') });
      }
    });
  }

  function classifyNavigateError(errCode) {
    // 10101(校验超时) / 15201(网络或服务异常) 允许重试，其余按不可恢复或需改配置处理
    var retryable = errCode === 10101 || errCode === 15201;
    var keepDisabled = errCode === 10001 || errCode === 10002 || errCode === 10003;
    return { retryable: retryable, keepDisabled: keepDisabled };
  }

  function quiet() {}

  function writeLocal(key, str) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, str);
    } catch (e) {}
  }

  function readLocal(key) {
    var raw = null;
    try {
      if (typeof localStorage !== 'undefined') raw = localStorage.getItem(key);
    } catch (e) {
      return null;
    }
    return parse(raw);
  }

  function parse(raw) {
    if (raw == null) return null;
    try {
      return JSON.parse(raw);
    } catch (e) {
      return raw;
    }
  }

  ready();

  return {
    isXhs: isXhs,
    isPreviewMode: isPreviewMode,
    ready: ready,
    can: can,
    getVersion: getVersion,
    isClientVersionAtLeast: isClientVersionAtLeast,
    getLaunchOptions: getLaunchOptions,

    /** 写入：浏览器缓存留一份同步副本；9.46+ 同时写容器 Storage（JSON 字符串）。 */
    setItem: function (key, value) {
      var str;
      try {
        str = JSON.stringify(value);
      } catch (e) {
        return;
      }
      if (typeof str !== 'string') return;
      writeLocal(key, str);
      ready().then(function () {
        if (!can('setStorage', STORAGE_MIN)) return;
        try {
          miniTool().setStorage({ key: key, data: str, fail: quiet });
        } catch (e) {}
      });
    },

    /** 同步读取浏览器缓存副本。可能为空或已被清理，权威值用 getItemAsync。 */
    getItem: function (key) {
      return readLocal(key);
    },

    /** 异步读取：9.46+ 读容器 Storage，失败或低版本回退浏览器缓存。callback(value|null)。 */
    getItemAsync: function (key, callback) {
      ready().then(function () {
        if (!can('getStorage', STORAGE_MIN)) {
          callback(readLocal(key));
          return;
        }
        try {
          miniTool().getStorage({
            key: key,
            success: function (res) {
              var val = parse(res && res.data);
              callback(val == null ? readLocal(key) : val);
            },
            fail: function () {
              callback(readLocal(key));
            }
          });
        } catch (e) {
          callback(readLocal(key));
        }
      });
    },

    /**
     * 短振动。9.50+ 用容器 vibrateShort；低版本或普通浏览器不振动。
     * @param {'light'|'medium'|'heavy'} type 振动强度
     */
    vibrate: function (type) {
      if (type !== 'light' && type !== 'medium' && type !== 'heavy') type = 'light';
      function fire() {
        if (!can('vibrateShort', VIBRATE_MIN)) return;
        try {
          miniTool().vibrateShort({ type: type, fail: quiet });
        } catch (e) {}
      }
      if (version >= 0) fire();
      else ready().then(fire);
    },

    /**
     * 容器窗口信息（9.49+）：尺寸、安全区和顶部原生按钮（back / me / share）的位置。
     * callback(info|null)；低版本或普通浏览器回调 null。
     */
    windowInfo: function (callback) {
      ready().then(function () {
        if (!can('getWindowInfo', WINDOW_MIN)) {
          callback(null);
          return;
        }
        try {
          miniTool().getWindowInfo({
            success: function (res) { callback(res || null); },
            fail: function () { callback(null); }
          });
        } catch (e) {
          callback(null);
        }
      });
    },

    /**
     * 提交排行榜成绩（9.51+ 内测能力）。
     * @param {{ board?: number, score: number }} params
     * @returns {Promise<{ score: number }>} 返回总榜历史最高分
     */
    submitScore: function (params) {
      var board = (params && params.board) || 1;
      var score = Number(params && params.score) || 0;
      saveGameLocalRecord(board, score);
      return ready().then(function () {
        var tool = miniTool();
        if (!isPreviewMode() && can('submitScore', LEADERBOARD_MIN) && typeof tool.submitScore === 'function') {
          return new Promise(function (resolve) {
            try {
              tool.submitScore({
                board: board,
                score: score,
                success: function (res) {
                  resolve(res || { score: score });
                },
                fail: function (err) {
                  resolve({ score: score });
                }
              });
            } catch (e) {
              resolve({ score: score });
            }
          });
        } else {
          return Promise.resolve({ score: score });
        }
      });
    },

    /**
     * 查询排行榜前 100 名榜单（9.51+ 内测能力）。
     * @param {{ board?: number, period?: 'all'|'month'|'week'|'day' }} params
     * @returns {Promise<{ data: Array<{ rank: number, score: number, nickname: string }> }>}
     */
    getRankList: function (params) {
      var board = (params && params.board) || 1;
      var period = (params && params.period) || 'day';
      var realOnly = !!(params && params.realOnly);
      return ready().then(function () {
        var tool = miniTool();
        if (!isPreviewMode() && can('getRankList', LEADERBOARD_MIN) && typeof tool.getRankList === 'function') {
          return new Promise(function (resolve) {
            try {
              tool.getRankList({
                board: board,
                period: period,
                success: function (res) {
                  var list = (res && Array.isArray(res.data)) ? res.data : [];
                  if (realOnly) {
                    resolve({ data: list, source: 'cloud' });
                  } else if (list.length > 0) {
                    resolve(res);
                  } else {
                    resolve({ data: getMockRankList(board), source: 'local' });
                  }
                },
                fail: function (err) {
                  if (realOnly) {
                    resolve({ data: [], source: 'error', errMsg: (err && (err.errMsg || err.message)) || 'getRankList failed' });
                  } else {
                    resolve({ data: getMockRankList(board), source: 'local' });
                  }
                }
              });
            } catch (e) {
              if (realOnly) {
                resolve({ data: [], source: 'error', errMsg: String(e || 'getRankList exception') });
              } else {
                resolve({ data: getMockRankList(board), source: 'local' });
              }
            }
          });
        } else {
          if (realOnly) {
            return Promise.resolve({ data: [], source: 'unavailable', errMsg: 'getRankList unavailable' });
          }
          return Promise.resolve({ data: getMockRankList(board), source: 'local' });
        }
      });
    },

    /**
     * 查询玩家本人的排行榜排名与成绩（9.51+ 内测能力）。
     * @param {{ board?: number, period?: 'all'|'month'|'week'|'day', realOnly?: boolean }} params
     * @returns {Promise<{ status: 'EXACT'|'OVER_LIMIT'|'NO_SCORE'|'NOT_PARTICIPATING', rank: number|null, score: number|null }>}
     */
    getMyRank: function (params) {
      var board = (params && params.board) || 1;
      var period = (params && params.period) || 'day';
      var realOnly = !!(params && params.realOnly);
      return ready().then(function () {
        var tool = miniTool();
        if (!isPreviewMode() && can('getMyRank', LEADERBOARD_MIN) && typeof tool.getMyRank === 'function') {
          return new Promise(function (resolve) {
            try {
              tool.getMyRank({
                board: board,
                period: period,
                success: function (res) {
                  if (realOnly) {
                    resolve(res ? Object.assign({ source: 'cloud' }, res) : { status: 'NO_SCORE', rank: null, score: null, source: 'cloud' });
                  } else {
                    resolve(res || getMockMyRank(board));
                  }
                },
                fail: function (err) {
                  if (realOnly) {
                    resolve({ status: 'UNAVAILABLE', rank: null, score: null, source: 'error', errMsg: (err && (err.errMsg || err.message)) || 'getMyRank failed' });
                  } else {
                    resolve(getMockMyRank(board));
                  }
                }
              });
            } catch (e) {
              if (realOnly) {
                resolve({ status: 'UNAVAILABLE', rank: null, score: null, source: 'error', errMsg: String(e || 'getMyRank exception') });
              } else {
                resolve(getMockMyRank(board));
              }
            }
          });
        } else {
          if (realOnly) {
            return Promise.resolve({ status: 'UNAVAILABLE', rank: null, score: null, source: 'unavailable' });
          }
          return Promise.resolve(getMockMyRank(board));
        }
      });
    },

    /**
     * 云存储：新增记录（9.51+ 内测能力，用户维度跨端持久化）
     */
    addCloudStorage: function (params) {
      var collection = params && params.collection;
      var items = params && params.items;
      return ready().then(function () {
        var tool = miniTool();
        if (!isPreviewMode() && can('addCloudStorage', CLOUD_STORAGE_MIN) && typeof tool.addCloudStorage === 'function') {
          return new Promise(function (resolve, reject) {
            tool.addCloudStorage({
              collection: collection,
              items: items,
              success: resolve,
              fail: function (err) {
                // 降级本地存储
                writeLocal('xhs_cloud_' + collection, JSON.stringify(items));
                resolve({ data: [{ id: 'local_' + Date.now(), status: 'SUCCESS' }] });
              }
            });
          });
        } else {
          writeLocal('xhs_cloud_' + collection, JSON.stringify(items));
          return Promise.resolve({ data: [{ id: 'local_' + Date.now(), status: 'SUCCESS' }] });
        }
      });
    },

    /**
     * 云存储：查询记录（9.51+ 内测能力）
     */
    queryCloudStorage: function (params) {
      var collection = params && params.collection;
      return ready().then(function () {
        var tool = miniTool();
        if (!isPreviewMode() && can('queryCloudStorage', CLOUD_STORAGE_MIN) && typeof tool.queryCloudStorage === 'function') {
          return new Promise(function (resolve) {
            tool.queryCloudStorage({
              collection: collection,
              limit: params && params.limit,
              success: resolve,
              fail: function () {
                var raw = readLocal('xhs_cloud_' + collection);
                var items = Array.isArray(raw) ? raw : (raw ? [raw] : []);
                resolve({ items: items });
              }
            });
          });
        } else {
          var raw = readLocal('xhs_cloud_' + collection);
          var items = Array.isArray(raw) ? raw : (raw ? [raw] : []);
          return Promise.resolve({ items: items });
        }
      });
    },

    /**
     * 获取用户头像与昵称信息 (配合 apiCloudStore 权限)
     */
    getUserProfile: function () {
      return ready().then(function () {
        var tool = miniTool();
        if (!tool || isPreviewMode()) {
          var cached = readLocal('xhs_user_profile');
          return Promise.resolve(cached);
        }
        return new Promise(function (resolve) {
          if (typeof tool.getUserProfile === 'function') {
            try {
              tool.getUserProfile({
                desc: '用于在全国巅峰排位榜中展示您的头像与昵称',
                success: function (res) {
                  var info = res && (res.userInfo || res);
                  if (info) {
                    writeLocal('xhs_user_profile', JSON.stringify(info));
                  }
                  resolve(info);
                },
                fail: function () {
                  var cached = readLocal('xhs_user_profile');
                  resolve(cached);
                }
              });
            } catch (e) {
              resolve(readLocal('xhs_user_profile'));
            }
          } else if (typeof tool.getUserInfo === 'function') {
            try {
              tool.getUserInfo({
                success: function (res) {
                  var info = res && (res.userInfo || res);
                  if (info) {
                    writeLocal('xhs_user_profile', JSON.stringify(info));
                  }
                  resolve(info);
                },
                fail: function () {
                  var cached = readLocal('xhs_user_profile');
                  resolve(cached);
                }
              });
            } catch (e) {
              resolve(readLocal('xhs_user_profile'));
            }
          } else {
            resolve(readLocal('xhs_user_profile'));
          }
        });
      });
    },

    /**
     * 云存储：整行覆盖更新记录（9.51+ 内测能力）
     */
    updateCloudStorage: function (params) {
      var collection = params && params.collection;
      var items = params && params.items;
      return ready().then(function () {
        var tool = miniTool();
        if (!isPreviewMode() && can('updateCloudStorage', CLOUD_STORAGE_MIN) && typeof tool.updateCloudStorage === 'function') {
          return new Promise(function (resolve) {
            try {
              tool.updateCloudStorage({
                collection: collection,
                items: items,
                success: resolve,
                fail: function () {
                  writeLocal('xhs_cloud_' + collection, JSON.stringify(items));
                  resolve({ data: [{ id: 'local_' + Date.now(), status: 'SUCCESS' }] });
                }
              });
            } catch (e) {
              writeLocal('xhs_cloud_' + collection, JSON.stringify(items));
              resolve({ data: [{ id: 'local_' + Date.now(), status: 'SUCCESS' }] });
            }
          });
        }
        writeLocal('xhs_cloud_' + collection, JSON.stringify(items));
        return Promise.resolve({ data: [{ id: 'local_' + Date.now(), status: 'SUCCESS' }] });
      });
    },

    /**
     * 云存储：删除记录（9.51+ 内测能力）
     */
    removeCloudStorage: function (params) {
      var collection = params && params.collection;
      var ids = params && params.ids;
      return ready().then(function () {
        var tool = miniTool();
        if (!isPreviewMode() && can('removeCloudStorage', CLOUD_STORAGE_MIN) && typeof tool.removeCloudStorage === 'function') {
          return new Promise(function (resolve) {
            try {
              tool.removeCloudStorage({
                collection: collection,
                ids: ids,
                success: resolve,
                fail: function () {
                  resolve({ data: [] });
                }
              });
            } catch (e) {
              resolve({ data: [] });
            }
          });
        }
        return Promise.resolve({ data: [] });
      });
    },

    /**
     * Promise 版窗口信息（9.49+；9.55+ 胶囊容器含 menuButtons.capsule 与 gestureArea）。
     */
    getWindowInfoAsync: function () {
      return ready().then(function () {
        if (!can('getWindowInfo', WINDOW_MIN)) return null;
        return invokeMiniToolApi('getWindowInfo', {}, 3000).then(function (res) {
          return res && res.ok ? res.data : null;
        });
      });
    },

    /**
     * 获取右上角原生胶囊矩形（9.55+ 胶囊容器返回，否则返回 null）。
     */
    getCapsuleRect: function () {
      return this.getWindowInfoAsync().then(function (info) {
        if (!info || !info.menuButtons) return null;
        if (info.menuButtons.capsule) return info.menuButtons.capsule;
        return null;
      });
    },

    /**
     * 分享小工具卡片或图片（9.53+，仅全屏容器可用，每用户每天最多 10 次）。
     * @param {{ type?: 'card'|'image', image_resource?: string }} params
     */
    share: function (params) {
      var type = (params && params.type) === 'image' ? 'image' : 'card';
      var img = params && params.image_resource;
      if (type === 'image' && !img) {
        return Promise.resolve({ ok: false, errCode: 10001, reason: 'invalid_params', errMsg: 'image_resource required' });
      }
      var payload = { type: type };
      if (type === 'image') payload.image_resource = img;
      return ready().then(function () {
        if (!can('share', SHARE_MIN)) {
          return { ok: false, reason: 'unavailable', errMsg: 'share unavailable' };
        }
        return invokeMiniToolApi('share', payload, 12000);
      });
    },

    /**
     * 屏幕常亮开关（9.55+，防止长时游玩自动锁屏）。
     * @param {boolean} keepScreenOn
     */
    setKeepScreenOn: function (keepScreenOn) {
      if (typeof keepScreenOn !== 'boolean') {
        return Promise.resolve({ ok: false, errCode: 10001, reason: 'invalid_params', errMsg: 'keepScreenOn must be boolean' });
      }
      return ready().then(function () {
        if (!can('setKeepScreenOn', KEEP_SCREEN_ON_MIN)) {
          return { ok: false, reason: 'unavailable', errMsg: 'setKeepScreenOn unavailable' };
        }
        return invokeMiniToolApi('setKeepScreenOn', { keepScreenOn: keepScreenOn }, 4000);
      });
    },

    /**
     * 统一媒体保存（9.56+ 支持图片/视频/Live Photo 批量保存，低版本单图回退 saveImageToPhotosAlbum）。
     * @param {Array<{ type: 'image'|'video'|'livePhoto', filePath?: string, coverFilePath?: string, videoFilePath?: string }>} items
     */
    saveMediaToPhotosAlbum: function (items) {
      if (!Array.isArray(items) || !items.length) {
        return Promise.resolve({ ok: false, errCode: 10001, reason: 'invalid_params', errMsg: 'items must be non-empty array' });
      }
      return ready().then(function () {
        var tool = miniTool();
        if (can('saveMediaToPhotosAlbum', MEDIA_SAVE_MIN)) {
          return invokeMiniToolApi('saveMediaToPhotosAlbum', { items: items }, 15000);
        }
        if (items.length === 1 && items[0] && items[0].type === 'image' && items[0].filePath &&
            tool && typeof tool.saveImageToPhotosAlbum === 'function') {
          return invokeMiniToolApi('saveImageToPhotosAlbum', { filePath: items[0].filePath }, 15000).then(function (res) {
            if (res && res.ok) {
              res.data = { errMsg: 'saveMediaToPhotosAlbum:ok', results: [{ index: 0, errCode: 0, errMsg: 'ok' }] };
            }
            return res;
          });
        }
        return { ok: false, reason: 'unavailable', errMsg: 'saveMediaToPhotosAlbum unavailable' };
      });
    },

    /**
     * 检测赞赏功能是否可用（9.53.3+ 且存在原生方法，并结合发布配置开关）。
     */
    canReward: function () {
      return ready().then(function (v) {
        if (isPreviewMode()) {
          return { available: false, supported: false, configured: false, mode: 'preview', version: v, reason: 'preview_mode' };
        }
        var cfg = readRewardConfig();
        var tool = miniTool();
        var hasMethod = !!tool && typeof tool.rewardAuthor === 'function';
        var versionOk = v >= REWARD_MIN;
        var forceOn = cfg.mode === 'force_on';
        var supported = forceOn || (versionOk && hasMethod);
        var configured = cfg.enabled === true;
        var reason = 'ok';
        if (!versionOk && !forceOn) reason = 'version_too_low';
        else if (!hasMethod && !forceOn) reason = 'method_missing';
        else if (!configured) reason = 'config_disabled';
        return {
          available: supported && configured,
          supported: supported,
          configured: configured,
          mode: cfg.mode,
          version: v,
          reason: reason
        };
      });
    },

    /**
     * 调起作者赞赏面板（9.53.3+ 内测能力；不返回实际支付金额，仅触发面板）。
     */
    rewardAuthor: function (options) {
      var timeoutMs = (options && options.timeoutMs) || 15000;
      if (isPreviewMode()) {
        return Promise.resolve({ ok: false, reason: 'preview_mode', errMsg: 'rewardAuthor disabled in preview' });
      }
      return ready().then(function (v) {
        var tool = miniTool();
        if (v < REWARD_MIN || !tool || typeof tool.rewardAuthor !== 'function') {
          return { ok: false, reason: 'unavailable', errMsg: 'rewardAuthor unavailable' };
        }
        return invokeMiniToolApi('rewardAuthor', {}, timeoutMs);
      });
    },

    /**
     * 设置关闭容器时是否允许拉起赞赏挽留（9.53.3+ 内测能力，必须传严格 boolean，仅当前容器有效）。
     * @param {boolean} enabled
     */
    setCloseRetentionEnabled: function (enabled) {
      if (typeof enabled !== 'boolean') {
        return Promise.resolve({ ok: false, errCode: 10001, reason: 'invalid_params', errMsg: 'enabled must be boolean' });
      }
      if (isPreviewMode()) {
        return Promise.resolve({ ok: false, reason: 'preview_mode', errMsg: 'setCloseRetentionEnabled disabled in preview' });
      }
      return ready().then(function (v) {
        var tool = miniTool();
        if (v < REWARD_MIN || !tool || typeof tool.setCloseRetentionEnabled !== 'function') {
          return { ok: false, reason: 'unavailable', errMsg: 'setCloseRetentionEnabled unavailable' };
        }
        return invokeMiniToolApi('setCloseRetentionEnabled', { enabled: enabled }, 4000);
      });
    },

    /**
     * 检测容器是否支持免费版跳转到独立付费版小工具（navigateToMiniTool）。
     * 官方未限定统一版本号，直接以 window.xhs.miniTool.navigateToMiniTool 函数存在为准。
     */
    canNavigateToMiniTool: function () {
      return ready().then(function (v) {
        var tool = miniTool();
        var supported = !!tool && typeof tool.navigateToMiniTool === 'function';
        var reason = supported ? 'ok' : (isXhs ? 'method_missing' : 'not_xhs');
        return {
          available: supported,
          supported: supported,
          version: v,
          reason: reason
        };
      });
    },

    /**
     * 跳转到同实名认证主体下的目标小工具（如免费版 -> 付费高级版）。
     * @param {{ appId: string, extraData?: Object, timeoutMs?: number }} params
     */
    navigateToMiniTool: function (params) {
      var appId = params && typeof params.appId === 'string' ? params.appId.trim() : '';
      if (!appId || appId.length > 128 || !/^[A-Za-z0-9-]+$/.test(appId)) {
        return Promise.resolve({
          ok: false,
          errCode: 10001,
          reason: 'invalid_params',
          retryable: false,
          keepDisabled: true,
          errMsg: 'appId must be 1-128 chars of letters, digits, or -'
        });
      }

      var hasExtra = !!(params && params.extraData !== undefined && params.extraData !== null);
      var payload = { appId: appId };
      if (hasExtra) {
        if (!isPlainJsonObject(params.extraData)) {
          return Promise.resolve({
            ok: false,
            errCode: 10001,
            reason: 'invalid_params',
            retryable: false,
            keepDisabled: true,
            errMsg: 'extraData must be a plain JSON object'
          });
        }
        var serialized;
        try {
          serialized = JSON.stringify(params.extraData);
        } catch (e) {
          return Promise.resolve({
            ok: false,
            errCode: 10001,
            reason: 'invalid_params',
            retryable: false,
            keepDisabled: true,
            errMsg: 'extraData must be JSON serializable'
          });
        }
        if (typeof serialized !== 'string' || utf8ByteLength(serialized) > 8192) {
          return Promise.resolve({
            ok: false,
            errCode: 10001,
            reason: 'invalid_params',
            retryable: false,
            keepDisabled: true,
            errMsg: 'extraData exceeds 8 KiB limit'
          });
        }
        payload.extraData = params.extraData;
      }

      if (navigateInFlight) {
        return Promise.resolve({
          ok: false,
          errCode: 30101,
          reason: 'in_flight',
          retryable: false,
          keepDisabled: false,
          errMsg: 'navigateToMiniTool already in flight'
        });
      }

      var timeoutMs = (params && params.timeoutMs) || 5000;
      navigateInFlight = true;
      return ready().then(function () {
        var tool = miniTool();
        if (!tool || typeof tool.navigateToMiniTool !== 'function') {
          navigateInFlight = false;
          return {
            ok: false,
            errCode: 10002,
            reason: 'unavailable',
            retryable: false,
            keepDisabled: true,
            errMsg: 'navigateToMiniTool unavailable'
          };
        }
        return invokeMiniToolApi('navigateToMiniTool', payload, timeoutMs).then(function (res) {
          navigateInFlight = false;
          if (res && res.ok) return res;
          var code = res && typeof res.errCode === 'number' ? res.errCode : undefined;
          if (res && res.reason === 'timeout' && code === undefined) code = 10101;
          var flags = classifyNavigateError(code);
          return {
            ok: false,
            errCode: code,
            reason: (res && res.reason) || 'fail',
            retryable: flags.retryable,
            keepDisabled: flags.keepDisabled,
            errMsg: (res && res.errMsg) || 'navigateToMiniTool:fail',
            error: res && res.error
          };
        }, function (err) {
          navigateInFlight = false;
          return {
            ok: false,
            reason: 'exception',
            retryable: true,
            keepDisabled: false,
            errMsg: (err && err.message) || 'navigateToMiniTool:exception'
          };
        });
      });
    },

    /**
     * 在目标（付费）小工具启动时读取来源免费版 appId 与透传 extraData。
     * 优先读同步 launchOptions，缺失时自动回退异步 getLaunchOptions。
     * @returns {Promise<{ appId: string, extraData: Object }|null>}
     */
    getReferrerInfo: function () {
      var syncRef = getReferrerInfoSync();
      if (syncRef) return Promise.resolve(syncRef);
      return getLaunchOptions().then(function (opts) {
        return extractReferrer(opts);
      });
    },

    getReferrerInfoSync: getReferrerInfoSync,

    isReferredFrom: function (targetAppId, targetId) {
      var ref = getReferrerInfoSync();
      return matchesTargetReferrer(ref, targetAppId, targetId).directFromTarget;
    },

    isHallInStack: function (targetAppId, targetId) {
      var ref = getReferrerInfoSync();
      return matchesTargetReferrer(ref, targetAppId, targetId).inStack;
    },

    /**
     * 运行时探测并调用宿主原生返回/退出 API（如 navigateBackMiniTool / exitMiniTool 等）。
     * 调用前异步尝试解除关闭挽留（不阻塞返回）。
     * @param {{ extraData?: Object, timeoutMs?: number }} params
     */
    navigateBackOrExit: function (params) {
      var opts = params || {};
      var extra = isPlainJsonObject(opts.extraData) ? opts.extraData : {};
      var timeoutMs = opts.timeoutMs || 3000;
      if (!isPreviewMode()) {
        try {
          var t = miniTool();
          if (t && typeof t.setCloseRetentionEnabled === 'function') {
            var r = t.setCloseRetentionEnabled({ enabled: false, success: quiet, fail: quiet });
            if (r && typeof r.then === 'function') r.then(quiet, quiet);
          }
        } catch (e) {}
      }
      var cand = detectBackApi();
      if (!cand) {
        return Promise.resolve({
          ok: false,
          reason: 'no_back_api',
          errMsg: 'no native back or exit api available'
        });
      }
      var payload = cand.build(extra);
      return invokeHostApi(cand.host, cand.name, payload, timeoutMs).then(function (res) {
        if (res && res.ok) {
          return { ok: true, method: cand.name, scope: cand.scope, data: res.data, errMsg: res.errMsg };
        }
        return {
          ok: false,
          reason: 'no_back_api',
          method: cand.name,
          errCode: res && res.errCode,
          errMsg: (res && res.errMsg) || (cand.name + ':fail')
        };
      });
    },

    /**
     * 统一智能跳转/回跳入口：
     * - 当来源直接是目标工具（如从像素童年百宝箱进入子小工具后点返回大厅）时，
     *   优先探测原生返回 API，失败后再兜底尝试 navigateToMiniTool，
     *   若仍被拦截则标记 isReturnToReferrer=true, inStack=true, backAttempted=true。
     * - 当来源不是目标工具但栈中已存在大厅（hallInStack）时，失败结果标记 inStack=true。
     * @param {{ appId: string, targetId?: string, extraData?: Object, timeoutMs?: number, preferBackWhenReferred?: boolean }} params
     */
    navigateOrReturnToMiniTool: function (params) {
      var self = this;
      var opts = params || {};
      var appId = typeof opts.appId === 'string' ? opts.appId.trim() : '';
      var targetId = typeof opts.targetId === 'string' ? opts.targetId.trim() : '';
      var preferBack = opts.preferBackWhenReferred !== false;
      var navParams = {
        appId: appId,
        extraData: opts.extraData,
        timeoutMs: opts.timeoutMs
      };
      var syncRef = getReferrerInfoSync();
      var refPromise = syncRef ? Promise.resolve(syncRef) : self.getReferrerInfo();
      return refPromise.then(function (ref) {
        var match = matchesTargetReferrer(ref, appId, targetId);
        if (preferBack && match.directFromTarget) {
          return self.navigateBackOrExit({
            extraData: opts.extraData,
            timeoutMs: 3000
          }).then(function (backRes) {
            if (backRes && backRes.ok) {
              return { ok: true, mode: 'back', method: backRes.method, scope: backRes.scope };
            }
            return self.navigateToMiniTool(navParams).then(function (navRes) {
              if (navRes && navRes.ok) {
                return { ok: true, mode: 'navigate', data: navRes.data, errMsg: navRes.errMsg };
              }
              var out = {};
              if (navRes && typeof navRes === 'object') {
                for (var k in navRes) {
                  if (Object.prototype.hasOwnProperty.call(navRes, k)) out[k] = navRes[k];
                }
              }
              out.ok = false;
              out.isReturnToReferrer = true;
              out.inStack = true;
              out.backAttempted = true;
              return out;
            });
          });
        }
        return self.navigateToMiniTool(navParams).then(function (navRes) {
          if (navRes && navRes.ok) {
            return { ok: true, mode: 'navigate', data: navRes.data, errMsg: navRes.errMsg };
          }
          if (match.inStack) {
            var out2 = {};
            if (navRes && typeof navRes === 'object') {
              for (var k2 in navRes) {
                if (Object.prototype.hasOwnProperty.call(navRes, k2)) out2[k2] = navRes[k2];
              }
            }
            out2.ok = false;
            out2.inStack = true;
            return out2;
          }
          return navRes;
        });
      });
    },

    /**
     * 检查当前容器是否支持拉起评论编辑器 (interactionOpenApi，客户端 9.49+)
     * @returns {Promise<{ available: boolean, version: number }>}
     */
    canPostComment: function () {
      return ready().then(function (v) {
        var tool = miniTool();
        var hasFn = !!tool && typeof tool.interactionOpenApi === 'function';
        return {
          available: hasFn && (!v || v >= 9490),
          version: v || 0
        };
      });
    },

    /**
     * 携带评论草稿（及可选本地临时图片、状态快照）直接拉起笔记评论编辑器
     * @param {{ content?: string, imagePath?: string, snapshotInfo?: Object|string, saveToAlbum?: boolean, timeoutMs?: number }} params
     * @returns {Promise<{ ok: boolean, data?: Object, reason?: string, errMsg?: string }>}
     */
    postComment: function (params) {
      var opts = params || {};
      return ready().then(function () {
        var tool = miniTool();
        if (!tool || typeof tool.interactionOpenApi !== 'function') {
          return { ok: false, reason: 'unavailable', errMsg: 'interactionOpenApi unavailable' };
        }
        var payload = { action: 'post_comment' };
        if (opts.content != null && String(opts.content).trim()) {
          payload.content = String(opts.content).trim();
        }
        if (opts.imagePath && String(opts.imagePath).trim()) {
          payload.media_bean = [{
            media_type: 'image',
            cover_image_url: String(opts.imagePath).trim()
          }];
        }
        if (opts.snapshotInfo != null) {
          try {
            var snapStr = typeof opts.snapshotInfo === 'string'
              ? opts.snapshotInfo
              : JSON.stringify(opts.snapshotInfo);
            if (snapStr && utf8ByteLength(snapStr) <= 2048) {
              payload.miniToolSnapshotInfo = snapStr;
            }
          } catch (e) {}
        }
        return new Promise(function (resolve) {
          var done = false;
          var timer = setTimeout(function () {
            if (!done) { done = true; resolve({ ok: false, routed: false, reason: 'timeout', errMsg: 'interactionOpenApi timeout' }); }
          }, opts.timeoutMs || 4000);
          var ok = function (res) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            if (res && typeof res === 'object' && res.routed === false) {
              resolve({ ok: false, routed: false, reason: 'not_routed', data: res, errMsg: 'comment route unavailable' });
              return;
            }
            resolve({ ok: true, routed: true, data: res });
          };
          var fail = function (err) {
            if (!done) {
              done = true;
              clearTimeout(timer);
              resolve({ ok: false, routed: false, reason: 'fail', errMsg: (err && (err.errMsg || err.message)) || String(err || 'fail') });
            }
          };
          var callArgs = {
            payload: payload,
            saveToAlbum: opts.saveToAlbum !== undefined ? !!opts.saveToAlbum : false,
            success: ok,
            fail: fail
          };
          try {
            var ret = tool.interactionOpenApi(callArgs);
            if (ret && typeof ret.then === 'function') {
              ret.then(ok, fail);
            }
          } catch (e) {
            fail(e);
          }
        });
      });
    }
  };

  // 本地真实历史成绩归档（当官方服务端为空或未联网时，展示玩家在本小工具中的真实挑战历程）
  function getGameLocalRecords(board) {
    var raw = readLocal('xhs_game_records_' + board);
    if (!Array.isArray(raw)) return [];
    return raw;
  }

  function saveGameLocalRecord(board, score) {
    if (!score || score <= 0) return;
    var list = getGameLocalRecords(board);
    var now = new Date();
    var timeStr = (now.getMonth() + 1) + "-" + now.getDate() + " " + (now.getHours() < 10 ? "0" : "") + now.getHours() + ":" + (now.getMinutes() < 10 ? "0" : "") + now.getMinutes();
    list.push({ score: score, time: timeStr });
    list.sort(function (a, b) { return b.score - a.score; });
    list = list.slice(0, 20);
    writeLocal('xhs_game_records_' + board, JSON.stringify(list));
    var maxScore = Number(readLocal('xhs_mock_max_score_' + board)) || 0;
    if (score > maxScore) {
      writeLocal('xhs_mock_max_score_' + board, String(score));
    }
  }

  function getMockRankList(board) {
    var records = getGameLocalRecords(board);
    var list = [];
    for (var i = 0; i < records.length; i++) {
      list.push({
        rank: i + 1,
        score: records[i].score,
        nickname: i === 0 ? "本机历史最高纪录" : ("挑战记录 #" + (i + 1) + " (" + records[i].time + ")")
      });
    }
    return list;
  }

  function getMockMyRank(board) {
    var records = getGameLocalRecords(board);
    if (!records.length) {
      var localMax = Number(readLocal('xhs_mock_max_score_' + board)) || 0;
      if (localMax > 0) {
        return { status: "EXACT", rank: 1, score: localMax };
      }
      return { status: "NO_SCORE", rank: null, score: null };
    }
    return { status: "EXACT", rank: 1, score: records[0].score };
  }
});
