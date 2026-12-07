(function (root) {
  'use strict';

  var BRAND = {
    id: 'jieyashi',
    name: '摸鱼解压实验室',
    chipText: '更多解压合集 ›',
    desc: '主页收录多款原创解压小工具'
  };

  var pulseTimer = null;
  var guideTimer = null;

  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById('xhs-fk-style')) return;
    var st = document.createElement('style');
    st.id = 'xhs-fk-style';
    st.textContent =
      '@keyframes fkBreath{0%,100%{border-color:rgba(125,211,252,0.72);box-shadow:0 2px 10px rgba(56,189,248,0.22);}50%{border-color:rgba(125,211,252,0.24);box-shadow:0 2px 6px rgba(0,0,0,0.18);}}' +
      '#xhs-fk-chip{position:fixed;left:12px;top:max(12px,calc(env(safe-area-inset-top,0px) + 8px));z-index:9990;height:30px;padding:0 12px;border-radius:15px;border:1px solid rgba(125,211,252,0.56);background:rgba(15,23,42,0.86);color:#ffffff;font:600 12px/1 -apple-system,PingFang SC,sans-serif;display:inline-flex;align-items:center;white-space:nowrap;cursor:pointer;touch-action:manipulation;animation:fkBreath 2.4s ease-in-out infinite;transition:border-color .25s ease,background .25s ease;}' +
      '#xhs-fk-chip .fk-dot{width:6px;height:6px;border-radius:50%;background:#38bdf8;margin-right:6px;flex-shrink:0;}' +
      '#xhs-fk-chip.is-calmed{animation:none;border-color:rgba(148,163,184,0.3);background:rgba(15,23,42,0.72);}' +
      '#xhs-fk-guide{position:fixed;right:12px;top:calc(var(--xhs-top-inset, 60px) + 2px);z-index:9995;width:246px;opacity:0;transform:translateY(-6px);pointer-events:none;transition:opacity .22s ease,transform .22s ease;}' +
      '#xhs-fk-guide.is-show{opacity:1;transform:translateY(0);pointer-events:auto;}' +
      '#xhs-fk-guide .fk-arrow{position:absolute;top:-6px;right:54px;width:12px;height:12px;transform:rotate(45deg);background:rgba(15,23,42,0.96);border-left:1px solid rgba(125,211,252,0.48);border-top:1px solid rgba(125,211,252,0.48);}' +
      '#xhs-fk-guide .fk-box{position:relative;padding:10px 13px;border-radius:14px;background:rgba(15,23,42,0.96);border:1px solid rgba(125,211,252,0.48);box-shadow:0 10px 26px rgba(0,0,0,0.42);color:#ffffff;}' +
      '#xhs-fk-guide .fk-gt{font:700 13px/1.3 -apple-system,PingFang SC,sans-serif;margin-bottom:5px;color:#ffffff;}' +
      '#xhs-fk-guide .fk-gs{font:12px/1.5 -apple-system,PingFang SC,sans-serif;color:#e2e8f0;white-space:pre-line;}';
    var targetHead = document.head || document.body;
    if (targetHead) targetHead.appendChild(st);
  }

  function hideMenuGuide() {
    if (guideTimer) { clearTimeout(guideTimer); guideTimer = null; }
    var el = typeof document !== 'undefined' ? document.getElementById('xhs-fk-guide') : null;
    if (el && el.classList) el.classList.remove('is-show');
  }

  function showMenuGuide(title, stepText) {
    if (typeof document === 'undefined') return;
    injectStyles();
    var el = document.getElementById('xhs-fk-guide');
    if (!el) {
      el = document.createElement('div');
      el.id = 'xhs-fk-guide';
      el.innerHTML =
        '<div class="fk-arrow"></div>' +
        '<div class="fk-box"><div class="fk-gt"></div><div class="fk-gs"></div></div>';
      document.body.appendChild(el);
      el.addEventListener('click', function (ev) {
        ev.stopPropagation();
        hideMenuGuide();
      });
    }
    var gt = el.querySelector('.fk-gt');
    var gs = el.querySelector('.fk-gs');
    if (gt) gt.textContent = title || BRAND.name;
    if (gs) gs.textContent = stepText || ('1. 点击右上角「···」\n2. 点作者头像旁进入主页\n' + BRAND.desc);
    el.classList.add('is-show');
    if (guideTimer) clearTimeout(guideTimer);
    guideTimer = setTimeout(hideMenuGuide, 6000);
  }

  function calmChip() {
    if (pulseTimer) { clearTimeout(pulseTimer); pulseTimer = null; }
    var chip = typeof document !== 'undefined' ? document.getElementById('xhs-fk-chip') : null;
    if (chip) chip.classList.add('is-calmed');
  }

  function pulse(ms) {
    if (typeof document === 'undefined') return;
    var chip = document.getElementById('xhs-fk-chip');
    if (!chip) return;
    chip.classList.remove('is-calmed');
    if (pulseTimer) clearTimeout(pulseTimer);
    pulseTimer = setTimeout(function () {
      pulseTimer = null;
      if (chip) chip.classList.add('is-calmed');
    }, ms || 3500);
  }

  function trigger(titleText, stepText) {
    calmChip();
    showMenuGuide(titleText || BRAND.name, stepText || '');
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
        trigger();
      });
      document.addEventListener('pointerdown', function (ev) {
        if (chip && !chip.contains(ev.target)) calmChip();
      }, { passive: true });
    }
    pulse(3500);
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
    else mount();
  }

  var api = {
    brand: BRAND,
    trigger: trigger,
    pulse: pulse,
    calm: calmChip,
    showMenuGuide: showMenuGuide,
    hide: hideMenuGuide
  };

  root.SerpentGuide = api;
})(typeof window !== 'undefined' ? window : globalThis);
