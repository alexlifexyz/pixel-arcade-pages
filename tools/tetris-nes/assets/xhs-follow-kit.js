(function (root) {
  'use strict';

  // 非掌机 H5 小工具统一公共关注底座（双账号自动识别 + 原生弹窗优先 + 右上角兜底 + 已关注淡出隐藏）
  var FOLLOW_STORAGE_PREFIX = 'xhs_fk_followed_';
  var pulseTimer = null;
  var guideTimer = null;
  var toastTimer = null;
  var followInFlight = false;

  function detectBrand() {
    var cfgs = [
      root.BH_CONFIG, root.RT_CONFIG, root.CM_CONFIG, root.F1Config, root.F1_CONFIG,
      root.GD_CONFIG, root.SM_CONFIG, root.CrashRunConfig, root.GAME_CONFIG, root.APP_CONFIG
    ];
    for (var i = 0; i < cfgs.length; i++) {
      if (cfgs[i] && cfgs[i].brandName) {
        var bn = String(cfgs[i].brandName);
        if (bn.indexOf('百宝箱') !== -1) {
          return { id: 'baibaoxiang', name: 'Alex 游戏百宝箱', chipText: '关注玩 200+ 经典 ›', desc: '主页收录 200+ 款经典游戏' };
        }
        if (bn.indexOf('解压') !== -1) {
          return { id: 'jieyashi', name: '摸鱼解压实验室', chipText: '关注玩更多解压 ›', desc: '主页收录多款原创解压小工具' };
        }
      }
    }
    var title = (typeof document !== 'undefined' && document.title) ? document.title : '';
    if (/马里奥|蜘蛛侠|F1|街霸|三国志|弹珠|俄罗斯方块/.test(title)) {
      return { id: 'baibaoxiang', name: 'Alex 游戏百宝箱', chipText: '关注玩 200+ 经典 ›', desc: '主页收录 200+ 款经典游戏' };
    }
    return { id: 'jieyashi', name: '摸鱼解压实验室', chipText: '关注玩更多解压 ›', desc: '主页收录多款原创解压小工具' };
  }

  var BRAND = detectBrand();
  var FOLLOW_KEY = FOLLOW_STORAGE_PREFIX + BRAND.id;

  function isFollowed() {
    try {
      return localStorage.getItem(FOLLOW_KEY) === '1' || localStorage.getItem('ggemu_author_followed') === '1';
    } catch (e) {
      return false;
    }
  }

  function setFollowedFlag() {
    try { localStorage.setItem(FOLLOW_KEY, '1'); } catch (e) {}
  }

  function showToast(msg) {
    if (typeof document === 'undefined' || !msg) return;
    var el = document.getElementById('xhs-fk-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'xhs-fk-toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('is-show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      if (el) el.classList.remove('is-show');
    }, 2400);
  }

  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById('xhs-fk-style')) return;
    var st = document.createElement('style');
    st.id = 'xhs-fk-style';
    st.textContent =
      '@keyframes fkBreath{0%,100%{border-color:rgba(255,255,255,0.72);box-shadow:0 2px 10px rgba(255,255,255,0.22);}50%{border-color:rgba(255,255,255,0.24);box-shadow:0 2px 6px rgba(0,0,0,0.18);}}' +
      '@keyframes fkDotPulse{0%,100%{box-shadow:0 0 0 0 rgba(244,63,94,0.58);}50%{box-shadow:0 0 0 4px rgba(244,63,94,0);}}' +
      '@keyframes fkSheen{0%{transform:translateX(-140%) skewX(-22deg);opacity:0;}14%{opacity:0.72;}46%{transform:translateX(260%) skewX(-22deg);opacity:0;}100%{transform:translateX(260%) skewX(-22deg);opacity:0;}}' +
      '#xhs-fk-chip{position:fixed;left:12px;top:max(12px,calc(env(safe-area-inset-top,0px) + 8px));z-index:9990;height:30px;padding:0 11px;border-radius:15px;border:1px solid rgba(255,255,255,0.56);background:rgba(18,22,34,0.82);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);color:#ffffff;font:600 11.5px/1 -apple-system,PingFang SC,sans-serif;letter-spacing:0.2px;display:inline-flex;align-items:center;overflow:hidden;white-space:nowrap;cursor:pointer;touch-action:manipulation;animation:fkBreath 2.2s ease-in-out infinite;transition:opacity .32s ease,transform .32s ease,border-color .25s ease,background .25s ease;}' +
      '#xhs-fk-chip::after{content:"";position:absolute;top:-4px;bottom:-4px;left:0;width:36%;background:linear-gradient(90deg,rgba(255,255,255,0),rgba(255,255,255,0.48),rgba(255,255,255,0));pointer-events:none;animation:fkSheen 2.5s ease-in-out infinite;}' +
      '#xhs-fk-chip .fk-dot{width:6px;height:6px;border-radius:50%;background:#f43f5e;margin-right:6px;flex-shrink:0;animation:fkDotPulse 1.6s ease-in-out infinite;}' +
      '#xhs-fk-chip.is-calmed{animation:none;border-color:rgba(255,255,255,0.22);background:rgba(18,22,34,0.68);box-shadow:0 2px 6px rgba(0,0,0,0.16);}' +
      '#xhs-fk-chip.is-calmed::after,#xhs-fk-chip.is-followed::after{animation:none;opacity:0;}' +
      '#xhs-fk-chip.is-calmed .fk-dot{animation:none;opacity:0.8;}' +
      '#xhs-fk-chip.is-followed{animation:none;border-color:rgba(34,197,94,0.75);background:rgba(20,54,36,0.88);}' +
      '#xhs-fk-chip.is-followed .fk-dot{background:#22c55e;animation:none;}' +
      '#xhs-fk-chip.is-hiding{opacity:0;transform:scale(0.92);pointer-events:none;}' +
      '#xhs-fk-chip.is-hidden{display:none !important;}' +
      '#xhs-fk-reward{position:fixed;left:12px;top:max(50px,calc(env(safe-area-inset-top,0px) + 46px));z-index:9990;height:26px;padding:0 10px;border-radius:13px;border:1px solid rgba(255,255,255,0.55);background:rgba(232,71,59,0.94);color:#ffffff;font:600 11px/1 -apple-system,PingFang SC,sans-serif;display:none;align-items:center;white-space:nowrap;cursor:pointer;touch-action:manipulation;box-shadow:0 2px 8px rgba(0,0,0,0.22);}' +
      '#xhs-fk-reward.is-show{display:inline-flex;}' +
      '#xhs-fk-guide{position:fixed;right:12px;top:max(58px,calc(env(safe-area-inset-top,0px) + 54px));z-index:9995;width:246px;opacity:0;transform:translateY(-6px);pointer-events:none;transition:opacity .22s ease,transform .22s ease;}' +
      '#xhs-fk-guide.is-show{opacity:1;transform:translateY(0);pointer-events:auto;}' +
      '#xhs-fk-guide .fk-arrow{position:absolute;top:-6px;right:52px;width:12px;height:12px;transform:rotate(45deg);background:rgba(20,24,36,0.96);border-left:1px solid rgba(255,255,255,0.42);border-top:1px solid rgba(255,255,255,0.42);}' +
      '#xhs-fk-guide .fk-box{position:relative;padding:10px 13px;border-radius:14px;background:rgba(20,24,36,0.96);border:1px solid rgba(255,255,255,0.42);box-shadow:0 10px 26px rgba(0,0,0,0.42);color:#ffffff;}' +
      '#xhs-fk-guide .fk-gt{font:700 12.5px/1.3 -apple-system,PingFang SC,sans-serif;margin-bottom:5px;}' +
      '#xhs-fk-guide .fk-gs{font:11.5px/1.5 -apple-system,PingFang SC,sans-serif;color:rgba(255,255,255,0.84);white-space:pre-line;}' +
      '#xhs-fk-guide .fk-reward-btn{display:none;margin-top:9px;width:100%;height:32px;border:0;border-radius:10px;background:#e8473b;color:#ffffff;font:700 12px/1 -apple-system,PingFang SC,sans-serif;cursor:pointer;touch-action:manipulation;}' +
      '#xhs-fk-guide .fk-reward-btn.is-show{display:block;}' +
      '#xhs-fk-toast{position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:9998;background:rgba(20,24,36,0.94);border:1px solid rgba(255,255,255,0.28);color:#ffffff;padding:8px 16px;border-radius:18px;font:600 13px/1.3 -apple-system,PingFang SC,sans-serif;opacity:0;pointer-events:none;transition:opacity .2s ease;white-space:nowrap;}' +
      '#xhs-fk-toast.is-show{opacity:1;}';
    var targetHead = document.head || document.body;
    if (targetHead) targetHead.appendChild(st);
  }

  function hideMenuGuide() {
    if (guideTimer) { clearTimeout(guideTimer); guideTimer = null; }
    var el = typeof document !== 'undefined' ? document.getElementById('xhs-fk-guide') : null;
    if (el && el.classList) el.classList.remove('is-show');
  }

  function showMenuGuide(title, stepText, force) {
    if (typeof document === 'undefined') return;
    // 默认仅在兜底或主动触发时展示，避免与顶部胶囊打架
    if (!force && !isFollowed()) {
      pulse(3000);
      return;
    }
    injectStyles();
    var el = document.getElementById('xhs-fk-guide');
    if (!el) {
      el = document.createElement('div');
      el.id = 'xhs-fk-guide';
      el.innerHTML =
        '<div class="fk-arrow"></div>' +
        '<div class="fk-box"><div class="fk-gt"></div><div class="fk-gs"></div><button type="button" class="fk-reward-btn">赞赏支持作者</button></div>';
      document.body.appendChild(el);
      var rwBtn = el.querySelector('.fk-reward-btn');
      if (rwBtn) {
        rwBtn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          hideMenuGuide();
          triggerReward();
        });
      }
      el.addEventListener('click', function (ev) {
        ev.stopPropagation();
        hideMenuGuide();
      });
    }
    var gt = el.querySelector('.fk-gt');
    var gs = el.querySelector('.fk-gs');
    var rw = el.querySelector('.fk-reward-btn');
    if (gt) gt.textContent = title || BRAND.name;
    if (gs) gs.textContent = stepText || ('1. 点击右上角「···」\n2. 点作者旁「关注」进主页\n' + BRAND.desc);
    if (rw) {
      checkRewardAvailable().then(function (ok) {
        if (rw && rw.classList) rw.classList.toggle('is-show', !!ok);
      });
    }
    if (el.classList) el.classList.add('is-show');
    if (guideTimer) clearTimeout(guideTimer);
    guideTimer = setTimeout(hideMenuGuide, 6000);
  }

  function calmChip() {
    if (pulseTimer) { clearTimeout(pulseTimer); pulseTimer = null; }
    var chip = typeof document !== 'undefined' ? document.getElementById('xhs-fk-chip') : null;
    if (chip) chip.classList.add('is-calmed');
  }

  function pulse(ms) {
    if (isFollowed() || typeof document === 'undefined') return;
    var chip = document.getElementById('xhs-fk-chip');
    if (!chip) return;
    chip.classList.remove('is-calmed');
    if (pulseTimer) clearTimeout(pulseTimer);
    pulseTimer = setTimeout(function () {
      pulseTimer = null;
      if (chip) chip.classList.add('is-calmed');
    }, ms || 3000);
  }

  function syncChipUI(justFollowed) {
    if (typeof document === 'undefined') return;
    var chip = document.getElementById('xhs-fk-chip');
    if (!chip) return;
    var txt = chip.querySelector('.fk-txt');
    if (isFollowed()) {
      chip.classList.remove('is-hiding', 'is-hidden');
      chip.classList.add('is-followed', 'is-calmed');
      if (justFollowed) {
        if (txt) txt.textContent = '已关注 · 欢迎回来';
        setTimeout(function () {
          var t = chip && chip.querySelector('.fk-txt');
          if (t) t.textContent = '百宝箱 200+ ›';
        }, 1800);
      } else {
        if (txt) txt.textContent = '百宝箱 200+ ›';
      }
    } else {
      chip.classList.remove('is-followed', 'is-hiding', 'is-hidden');
      if (txt) txt.textContent = BRAND.chipText;
    }
  }

  function trigger(titleText, stepText, onSuccessCb, onFallbackCb) {
    var fbTitle = titleText || BRAND.name;
    var fbStep = stepText || ('1. 点击右上角「···」\n2. 点作者旁「关注」进主页\n' + BRAND.desc);
    if (isFollowed()) {
      showMenuGuide(fbTitle, fbStep, true);
      if (typeof onSuccessCb === 'function') onSuccessCb();
      return;
    }
    if (followInFlight) return;
    var mt = root.xhs && root.xhs.miniTool;
    if (mt && typeof mt.followAuthor === 'function') {
      followInFlight = true;
      try {
        var settled = false;
        var onOk = function (res) {
          if (settled) return;
          settled = true;
          followInFlight = false;
          if (!res || res.follow_status !== 0) {
            setFollowedFlag();
            syncChipUI(true);
            showToast('关注成功，欢迎常来「' + BRAND.name + '」');
            if (typeof onSuccessCb === 'function') onSuccessCb();
          } else {
            showToast('关注「' + BRAND.name + '」即可解锁更多内容');
          }
        };
        var onFail = function () {
          if (settled) return;
          settled = true;
          followInFlight = false;
          showMenuGuide(fbTitle, fbStep, true);
          if (typeof onFallbackCb === 'function') onFallbackCb();
        };
        var ret = mt.followAuthor({ success: onOk, fail: onFail });
        if (ret && typeof ret.then === 'function') ret.then(onOk, onFail);
        return;
      } catch (e) {
        followInFlight = false;
      }
    }
    showMenuGuide(fbTitle, fbStep, true);
    if (typeof onFallbackCb === 'function') onFallbackCb();
  }

  function requireFollow(titleText, proceedFn) {
    if (isFollowed()) {
      if (typeof proceedFn === 'function') proceedFn();
      return;
    }
    var mt = root.xhs && root.xhs.miniTool;
    if (mt && typeof mt.followAuthor === 'function') {
      trigger(titleText || '关注作者免费解锁', '', proceedFn, proceedFn);
      return;
    }
    pulse(3000);
    showMenuGuide(titleText || BRAND.name, '', true);
    if (typeof proceedFn === 'function') proceedFn();
  }

  var rewardInFlight = false;
  var retentionArmed = false;

  function detectRewardSupportFallback() {
    return new Promise(function (resolve) {
      var mt = root.xhs && root.xhs.miniTool;
      if (!mt || typeof mt.rewardAuthor !== 'function') {
        resolve(false);
        return;
      }
      try {
        var lo = root.xhs && root.xhs.launchOptions;
        var bv = lo && lo.miniToolEnv && Number(lo.miniToolEnv.buildVersion);
        if (bv > 0) {
          resolve(Math.floor(bv / 1000) >= 9533);
          return;
        }
        if (typeof mt.getLaunchOptions === 'function') {
          mt.getLaunchOptions({
            success: function (res) {
              var v = res && res.miniToolEnv && Number(res.miniToolEnv.buildVersion);
              resolve(v > 0 ? Math.floor(v / 1000) >= 9533 : false);
            },
            fail: function () { resolve(false); }
          });
          return;
        }
      } catch (e) {}
      resolve(false);
    });
  }

  function checkRewardAvailable() {
    if (root.xhsBridge && typeof root.xhsBridge.canReward === 'function') {
      return root.xhsBridge.canReward().then(function (st) { return !!(st && st.available); }).catch(function () { return false; });
    }
    return detectRewardSupportFallback();
  }

  function armCloseRetention() {
    if (retentionArmed) return Promise.resolve(true);
    return checkRewardAvailable().then(function (ok) {
      if (!ok || retentionArmed) return false;
      retentionArmed = true;
      if (root.xhsBridge && typeof root.xhsBridge.setCloseRetentionEnabled === 'function') {
        return root.xhsBridge.setCloseRetentionEnabled(true).then(function (r) {
          if (!r || !r.ok) retentionArmed = false;
          return !!(r && r.ok);
        }).catch(function () { retentionArmed = false; return false; });
      }
      var mt = root.xhs && root.xhs.miniTool;
      if (!mt || typeof mt.setCloseRetentionEnabled !== 'function') {
        retentionArmed = false;
        return false;
      }
      return new Promise(function (resolve) {
        try {
          mt.setCloseRetentionEnabled({
            enabled: true,
            success: function () { resolve(true); },
            fail: function () { retentionArmed = false; resolve(false); }
          });
        } catch (e) { retentionArmed = false; resolve(false); }
      });
    });
  }

  function triggerReward() {
    if (rewardInFlight) return Promise.resolve({ ok: false });
    rewardInFlight = true;
    var finish = function (ok, reason) {
      rewardInFlight = false;
      if (ok) {
        armCloseRetention();
        showToast('感谢您的支持，祝您玩得开心');
      } else if (reason === 'unavailable') {
        showToast('赞赏功能准备中，感谢心意');
      } else {
        showToast('赞赏窗口已关闭');
      }
    };
    if (root.xhsBridge && typeof root.xhsBridge.rewardAuthor === 'function') {
      return root.xhsBridge.rewardAuthor({ timeoutMs: 15000 }).then(function (res) {
        finish(!!(res && res.ok), res && res.reason);
        return res;
      }).catch(function () {
        finish(false, 'unavailable');
        return { ok: false };
      });
    }
    return detectRewardSupportFallback().then(function (ok) {
      var mt = root.xhs && root.xhs.miniTool;
      if (!ok || !mt || typeof mt.rewardAuthor !== 'function') {
        finish(false, 'unavailable');
        return { ok: false, reason: 'unavailable' };
      }
      return new Promise(function (resolve) {
        var settled = false;
        var timer = setTimeout(function () {
          if (settled) return;
          settled = true;
          finish(false, 'timeout');
          resolve({ ok: false, reason: 'timeout' });
        }, 15000);
        try {
          var ret = mt.rewardAuthor({
            success: function () {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              finish(true, 'ok');
              resolve({ ok: true });
            },
            fail: function () {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              finish(false, 'fail');
              resolve({ ok: false, reason: 'fail' });
            }
          });
          if (ret && typeof ret.then === 'function') {
            ret.then(function () {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              finish(true, 'ok');
              resolve({ ok: true });
            }, function () {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              finish(false, 'fail');
              resolve({ ok: false, reason: 'fail' });
            });
          }
        } catch (e) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          finish(false, 'exception');
          resolve({ ok: false, reason: 'exception' });
        }
      });
    });
  }

  function createRewardCard(descText) {
    if (typeof document === 'undefined') return null;
    var card = document.createElement('div');
    card.style.cssText = 'margin-top:10px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.28);display:flex;align-items:center;justify-content:space-between;';
    card.innerHTML =
      '<div style="flex:1;min-width:0;padding-right:10px;text-align:left;">' +
        '<div style="font:600 12.5px/1.3 -apple-system,PingFang SC,sans-serif;color:#ffffff;">支持创作者</div>' +
        '<div style="margin-top:3px;font:11px/1.4 -apple-system,PingFang SC,sans-serif;color:rgba(255,255,255,0.72);">' + (descText || '喜欢这款小工具，欢迎自愿赞赏支持维护') + '</div>' +
      '</div>' +
      '<button type="button" style="flex-shrink:0;height:28px;padding:0 11px;border:1px solid rgba(255,255,255,0.45);border-radius:14px;background:rgba(255,255,255,0.12);color:#ffffff;font:600 11.5px/1 -apple-system,PingFang SC,sans-serif;">赞赏支持</button>';
    card.addEventListener('click', function (ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      triggerReward();
    });
    return card;
  }

  function mount() {
    if (typeof document === 'undefined' || !document.body) return;
    injectStyles();
    if (!document.getElementById('xhs-fk-chip')) {
      var chip = document.createElement('button');
      chip.id = 'xhs-fk-chip';
      chip.type = 'button';
      chip.innerHTML = '<span class="fk-dot"></span><span class="fk-txt">' + BRAND.chipText + '</span>';
      document.body.appendChild(chip);
      chip.addEventListener('click', function (ev) {
        ev.stopPropagation();
        calmChip();
        trigger();
      });
      document.addEventListener('pointerdown', function (ev) {
        if (chip && !chip.contains(ev.target)) calmChip();
      }, { passive: true });
    }
    if (!document.getElementById('xhs-fk-reward')) {
      var rw = document.createElement('button');
      rw.id = 'xhs-fk-reward';
      rw.type = 'button';
      rw.textContent = '赞赏支持';
      document.body.appendChild(rw);
      rw.addEventListener('click', function (ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        triggerReward();
      });
      checkRewardAvailable().then(function (ok) {
        if (rw && rw.classList) rw.classList.toggle('is-show', !!ok);
      });
    }
    syncChipUI(false);
    if (!isFollowed()) pulse(4000);
    setTimeout(armCloseRetention, 25000);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
    else mount();
  }

  function requestFollowAuthor(opts) {
    var cfg = (opts && typeof opts === 'object') ? opts : {};
    var done = typeof cfg.onDone === 'function' ? cfg.onDone : function () {};
    if (isFollowed()) {
      done(true);
      return;
    }
    var mt = root.xhs && root.xhs.miniTool;
    if (mt && typeof mt.followAuthor === 'function') {
      trigger(
        cfg.title || BRAND.name,
        cfg.stepText || '',
        function () { done(true); },
        function () { done(false); }
      );
      return;
    }
    showMenuGuide(cfg.title || BRAND.name, cfg.stepText || '', true);
    done(false);
  }

  function createBrandCard() {
    if (typeof document === 'undefined') return null;
    var card = document.createElement('div');
    card.style.cssText = 'margin-top:10px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.28);display:flex;align-items:center;justify-content:space-between;';
    card.innerHTML =
      '<div style="flex:1;min-width:0;padding-right:10px;text-align:left;">' +
        '<div style="font:600 12.5px/1.3 -apple-system,PingFang SC,sans-serif;color:#ffffff;">' + BRAND.name + '</div>' +
        '<div style="margin-top:3px;font:11px/1.4 -apple-system,PingFang SC,sans-serif;color:rgba(255,255,255,0.72);">' + BRAND.desc + '</div>' +
      '</div>' +
      '<button type="button" style="flex-shrink:0;height:28px;padding:0 11px;border:1px solid rgba(255,255,255,0.45);border-radius:14px;background:rgba(255,255,255,0.12);color:#ffffff;font:600 11.5px/1 -apple-system,PingFang SC,sans-serif;">' + (isFollowed() ? '进主页' : '关注主页') + '</button>';
    card.addEventListener('click', function (ev) {
      if (ev && ev.stopPropagation) ev.stopPropagation();
      trigger();
    });
    return card;
  }

  var api = {
    brand: BRAND,
    isFollowed: isFollowed,
    trigger: trigger,
    pulse: pulse,
    calm: calmChip,
    requireFollow: requireFollow,
    showMenuGuide: showMenuGuide,
    openCollectionModal: function () { trigger(); },
    closeCollectionModal: hideMenuGuide,
    requestFollowAuthor: requestFollowAuthor,
    showMilestoneNudge: function () { pulse(3000); },
    showCardGuide: function () { trigger(); },
    hideCardGuide: hideMenuGuide,
    queryFollowStatus: function () { syncChipUI(false); },
    showBubble: function () { pulse(3000); },
    hideBubble: hideMenuGuide,
    createBrandCard: createBrandCard,
    canReward: checkRewardAvailable,
    triggerReward: triggerReward,
    armCloseRetention: armCloseRetention,
    createRewardCard: createRewardCard,
    triggerSmartFollow: function (reason) { trigger(reason); },
    triggerRecordBubble: function () { pulse(3000); },
    showTwoStepGuide: function () { trigger(); },
    hide: hideMenuGuide
  };

  root.XhsFollowKit = api;
  root.FollowNudge = api;
  root.F1FollowNudge = api;
  root.GeoDashApp = root.GeoDashApp || {};
  root.GeoDashApp.FollowNudge = api;
  root.SpiderSwingApp = root.SpiderSwingApp || {};
  root.SpiderSwingApp.Nudge = api;
  root.WaterfallDeskGuide = api;
  root.CrashRunGuide = api;
  root.InkGuide = api;
})(typeof window !== 'undefined' ? window : globalThis);
