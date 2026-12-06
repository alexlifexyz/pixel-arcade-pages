(function (root) {
  'use strict';

  var App = (root.CatBoxApp = root.CatBoxApp || {});

  var CATS = [
    { lv: 0, id: 'white', name: '奶团小白', r: 21, score: 2, body: '#FFFDF8', belly: '#FFFFFF', deep: '#EAD7C8', ear: '#FFAEC9', pattern: 'none', eye: '#3D2636', desc: '刚睁眼的小奶团，轻飘飘软乎乎。' },
    { lv: 1, id: 'cream', name: '布丁奶黄', r: 27, score: 4, body: '#FFE58F', belly: '#FFF8D6', deep: '#E6B24C', ear: '#FF9EBB', pattern: 'spot', spot: '#F4A940', eye: '#3D2636', desc: '像焦糖布丁一样晃悠悠的奶黄猫。' },
    { lv: 2, id: 'calico', name: '芝士三花', r: 33, score: 8, body: '#FFF9F0', belly: '#FFFFFF', deep: '#E8D5C5', ear: '#FF9955', pattern: 'calico', spot: '#FF8C42', spot2: '#5A4A54', eye: '#3D2636', desc: '自带橘黑双色印记的元气三花。' },
    { lv: 3, id: 'black', name: '煤球黑猫', r: 39, score: 16, body: '#4A4458', belly: '#68607A', deep: '#2B2638', ear: '#FF85A8', pattern: 'none', eye: '#FFD84D', desc: '黑亮果冻质感配上一双大金眼。' },
    { lv: 4, id: 'blue', name: '海盐蓝猫', r: 46, score: 32, body: '#8FB8DE', belly: '#CBE2F7', deep: '#5B84B1', ear: '#FFA6C1', pattern: 'stripe', spot: '#6994C2', eye: '#FFB830', desc: '圆滚滚的发腮蓝胖子，极度好捏。' },
    { lv: 5, id: 'cow', name: '奶牛警长', r: 53, score: 64, body: '#FFFFFF', belly: '#FFF5F8', deep: '#D8D4DF', ear: '#484256', pattern: 'cow', spot: '#3F3A4D', eye: '#3D2636', desc: '戴着酷酷黑面罩的纸箱巡逻员。' },
    { lv: 6, id: 'ragdoll', name: '草莓布偶', r: 61, score: 128, body: '#FFEAF4', belly: '#FFFFFF', deep: '#E8B0CA', ear: '#C97A9E', pattern: 'mask', spot: '#D484A8', eye: '#4AA8FF', desc: '高颜值蓝眼仙女猫，自带粉嫩光晕。' },
    { lv: 7, id: 'siamese', name: '暹罗咖啡', r: 69, score: 256, body: '#F7E3C6', belly: '#FFF6E8', deep: '#C9A47B', ear: '#7D543C', pattern: 'mask', spot: '#7A523B', eye: '#48B8FF', desc: '越冷越糊的焦糖拿铁小暹罗。' },
    { lv: 8, id: 'orange', name: '霸道胖橘', r: 78, score: 512, body: '#FF9F43', belly: '#FFE2B3', deep: '#D96B16', ear: '#FF7B54', pattern: 'stripe', spot: '#DF6C18', eye: '#3D2636', desc: '十只橘猫九只胖，一屁股压扁半箱。' },
    { lv: 9, id: 'pancake', name: '软绵猫饼', r: 87, score: 1024, body: '#FF7BA9', belly: '#FFD6E6', deep: '#D94378', ear: '#FF5C8D', pattern: 'crown_mini', spot: '#FFE066', eye: '#3D2636', desc: '融化在纸箱里的巨型草莓大猫饼。' },
    { lv: 10, id: 'king', name: '招财猫皇', r: 96, score: 2048, body: '#FFD95A', belly: '#FFF8D4', deep: '#E09500', ear: '#FF5C8D', pattern: 'king', spot: '#FF4757', eye: '#3D2636', desc: '纸箱终极霸主！头戴金冠自带星光。' }
  ];

  var THEMES = {
    cardboard: {
      id: 'cardboard',
      name: '奶油牛皮纸箱',
      bgTop: '#FFF4E8',
      bgBot: '#FFE0C4',
      boxFill: '#FFF9F0',
      boxBorder: '#E5A970',
      boxOuter: '#F4C594',
      danger: '#FF4D6D'
    },
    sakura_star: {
      id: 'sakura_star',
      name: '限定樱花星猫窝',
      bgTop: '#FFF0F7',
      bgBot: '#FFD4EC',
      boxFill: '#FFF8FC',
      boxBorder: '#FF7EB3',
      boxOuter: '#FFB3D2',
      danger: '#FF3366'
    }
  };

  function getTitleByMaxLv(lv) {
    if (lv >= 10) return '终极猫皇铲屎官';
    if (lv >= 8) return '大橘饲养大师';
    if (lv >= 6) return '布偶猫窝馆长';
    if (lv >= 4) return '软猫装箱达人';
    return '见习撸猫学徒';
  }

  App.Data = {
    CATS: CATS,
    THEMES: THEMES,
    getTitleByMaxLv: getTitleByMaxLv
  };
})(window);
