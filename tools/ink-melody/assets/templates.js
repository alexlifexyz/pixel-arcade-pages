(function (root) {
  'use strict';

  // 108 经典名帖字库 + 玩家自选加字 + 笔画骨架/字形双模引导与评分引擎
  var GRID_X = 60;
  var GRID_Y = 110;
  var GRID_SIZE = 520;
  var CUSTOM_STORAGE_KEY = 'ink_melody_custom_chars_v1';

  // 核心 6 字保留精密编码笔画序与流光引导
  var STROKE_GUIDES = {
    '永': [
      [[0.46, 0.14], [0.51, 0.21]],
      [[0.31, 0.30], [0.50, 0.28], [0.50, 0.85], [0.43, 0.78]],
      [[0.20, 0.48], [0.36, 0.45], [0.19, 0.72]],
      [[0.73, 0.36], [0.56, 0.50]],
      [[0.51, 0.48], [0.68, 0.68], [0.85, 0.80]]
    ],
    '之': [
      [[0.48, 0.17], [0.53, 0.26]],
      [[0.26, 0.42], [0.66, 0.35], [0.32, 0.69]],
      [[0.20, 0.67], [0.36, 0.75], [0.64, 0.80], [0.85, 0.76]]
    ],
    '风': [
      [[0.26, 0.24], [0.25, 0.54], [0.17, 0.82]],
      [[0.26, 0.24], [0.68, 0.20], [0.71, 0.55], [0.79, 0.82], [0.85, 0.71]],
      [[0.58, 0.37], [0.38, 0.68]],
      [[0.39, 0.44], [0.58, 0.69]]
    ],
    '金': [
      [[0.50, 0.14], [0.32, 0.34], [0.16, 0.50]],
      [[0.50, 0.14], [0.68, 0.34], [0.86, 0.49]],
      [[0.33, 0.44], [0.67, 0.43]],
      [[0.27, 0.59], [0.73, 0.58]],
      [[0.50, 0.44], [0.50, 0.82]],
      [[0.31, 0.67], [0.38, 0.76]],
      [[0.69, 0.66], [0.60, 0.76]],
      [[0.20, 0.83], [0.80, 0.82]]
    ],
    '墨': [
      [[0.28, 0.18], [0.30, 0.36]],
      [[0.28, 0.18], [0.72, 0.17], [0.70, 0.35]],
      [[0.34, 0.27], [0.64, 0.26]],
      [[0.29, 0.36], [0.70, 0.35]],
      [[0.50, 0.18], [0.50, 0.56]],
      [[0.26, 0.47], [0.74, 0.45]],
      [[0.21, 0.58], [0.79, 0.56]],
      [[0.24, 0.65], [0.38, 0.69], [0.58, 0.69], [0.78, 0.68]],
      [[0.30, 0.76], [0.70, 0.75]],
      [[0.50, 0.68], [0.50, 0.85]],
      [[0.18, 0.86], [0.82, 0.85]]
    ],
    '狂': [
      [[0.34, 0.21], [0.22, 0.38], [0.37, 0.56], [0.31, 0.84], [0.21, 0.75]],
      [[0.20, 0.54], [0.42, 0.39]],
      [[0.46, 0.31], [0.78, 0.28], [0.61, 0.50], [0.76, 0.49], [0.58, 0.79], [0.84, 0.78]]
    ]
  };

  // 压缩名帖字表：[字, 碑帖名, 书家与风格, styleId, themeId, 临帖要诀]
  // 合计 108 个不重复经典汉字
  var RAW_ENTRIES = [
    // 主推 6 大镇馆名帖字
    ['永', '《多宝塔碑》', '颜真卿 · 楷书', 'kaishu', 'kaishu', '永字八法入门：落笔沉稳，竖画正直，末笔捺出厚重波磔'],
    ['之', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '全帖二十余个之字各有风貌，运笔如行云流水'],
    ['风', '《寒食帖》', '苏轼 · 行书', 'xingshu', 'xingshu', '几笔撇画轻灵如风拂竹叶，外框宽博而内势呼应'],
    ['金', '《瘦金千字文》', '宋徽宗 · 瘦金', 'shoujin', 'kaishu', '起笔收笔皆有游丝锐锋，长撇斜捺若仙鹤展翼'],
    ['墨', '《蜀素帖》', '米芾 · 行书', 'xingshu', 'xingshu', '八面出锋、沉着痛快，上密下稳中带有跳跃节奏'],
    ['狂', '《自叙帖》', '怀素 · 狂草', 'caoshu', 'caoshu', '放手快速挥毫，笔断意连，越快越能拉出潇洒飞白'],

    // 王羲之《兰亭序》经典字群（24 字）
    ['和', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '左禾右口大小参差，右口收紧而左撇舒朗'],
    ['九', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '斜撇借势带出横折弯钩，转折处圆转自然'],
    ['年', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '三横间距匀称中带微斜，末竖挺拔贯通全局'],
    ['岁', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '山头紧凑居上，斜戈舒展托住重心'],
    ['暮', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '层次虽多而不显拥挤，横画轻重交替'],
    ['春', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '三横连带呼应，撇捺如伞盖笼罩下方日字'],
    ['初', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '左衣旁略长，右刀部紧贴靠上，左右生姿'],
    ['会', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '人字头覆盖宽博，下方云字笔势轻灵收束'],
    ['山', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '中竖挺立为脊梁，左右两竖内敛略斜呼应'],
    ['阴', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '双耳旁劲挺，右月部微倾形成险中求稳'],
    ['兰', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '两点呼应生情，底横厚重稳托整字'],
    ['亭', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '宝盖舒展如亭檐，末笔竖钩凌空收锋'],
    ['修', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '三撇如飞雁排列，斜度递增各有神采'],
    ['事', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '横画长短错落有致，一竖穿心稳住奇姿'],
    ['群', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '左君右羊左收右放，羊部三横简练利落'],
    ['贤', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '上部紧实如城郭，下部贝字清朗留白'],
    ['惠', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '中竖贯穿上部，心字底三点顾盼生姿'],
    ['畅', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '左申右易一气呵成，长撇舒展如清风拂面'],
    ['怀', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '竖心旁点挑呼应，右不字稳中求变'],
    ['幽', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '双幺字对称中有错位，外框包而不死'],
    ['清', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '三点水连笔若流泉，青字竖直月瘦'],
    ['流', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '右部上点领势，下部三笔如水波荡漾'],
    ['映', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '日旁小巧偏上，央字撇捺左右开张'],
    ['乐', '《兰亭序》', '王羲之 · 行书', 'xingshu', 'xingshu', '中竖定脊，左右两点呼应灵动'],

    // 颜真卿 / 欧阳询 / 柳公权 楷书经典（26 字）
    ['仁', '《多宝塔碑》', '颜真卿 · 楷书', 'kaishu', 'kaishu', '单人旁竖画厚重，二字上短下长稳重'],
    ['义', '《颜勤礼碑》', '颜真卿 · 楷书', 'kaishu', 'kaishu', '高点领全局，交叉撇捺厚实雄浑'],
    ['礼', '《玄秘塔碑》', '柳公权 · 楷书', 'kaishu', 'kaishu', '示字旁骨力劲健，竖弯钩圆转刚毅'],
    ['智', '《九成宫醴泉铭》', '欧阳询 · 楷书', 'kaishu', 'kaishu', '知字高耸险峻，日字方正严整'],
    ['信', '《多宝塔碑》', '颜真卿 · 楷书', 'kaishu', 'kaishu', '言字三横参差平行，右口饱满厚实'],
    ['德', '《颜勤礼碑》', '颜真卿 · 楷书', 'kaishu', 'kaishu', '双人旁起势峻拔，心字底沉稳厚重'],
    ['正', '《九成宫醴泉铭》', '欧阳询 · 楷书', 'kaishu', 'kaishu', '五笔结构如铁柱银钩，底横微拱托全字'],
    ['气', '《玄秘塔碑》', '柳公权 · 楷书', 'kaishu', 'kaishu', '横折斜钩外拓如弓，内部留白清朗'],
    ['忠', '《颜勤礼碑》', '颜真卿 · 楷书', 'kaishu', 'kaishu', '中字居中端正，心字卧钩厚实沉着'],
    ['孝', '《多宝塔碑》', '颜真卿 · 楷书', 'kaishu', 'kaishu', '老字头长撇斜贯，子字横画有力'],
    ['文', '《九成宫醴泉铭》', '欧阳询 · 楷书', 'kaishu', 'kaishu', '首点居中领势，撇捺相交开张有度'],
    ['道', '《多宝塔碑》', '颜真卿 · 楷书', 'kaishu', 'kaishu', '首字端庄居中，走之底一波三折平稳拖出'],
    ['真', '《颜勤礼碑》', '颜真卿 · 楷书', 'kaishu', 'kaishu', '内三横平行等距，底两点稳如磐石'],
    ['善', '《九成宫醴泉铭》', '欧阳询 · 楷书', 'kaishu', 'kaishu', '中横拉长统领上下，口字方整严谨'],
    ['美', '《玄秘塔碑》', '柳公权 · 楷书', 'kaishu', 'kaishu', '羊头紧凑，大字撇捺对称展开'],
    ['安', '《多宝塔碑》', '颜真卿 · 楷书', 'kaishu', 'kaishu', '宝盖头稳健覆顶，女字长横舒展平衡'],
    ['宁', '《玄秘塔碑》', '柳公权 · 楷书', 'kaishu', 'kaishu', '骨力清瘦挺拔，竖钩刚劲如铁丝'],
    ['静', '《九成宫醴泉铭》', '欧阳询 · 楷书', 'kaishu', 'kaishu', '青争左右均衡，竖钩垂露沉稳'],
    ['明', '《多宝塔碑》', '颜真卿 · 楷书', 'kaishu', 'kaishu', '日窄月宽左右照应，颜体饱满气象'],
    ['月', '《九成宫醴泉铭》', '欧阳询 · 楷书', 'kaishu', 'kaishu', '左撇清瘦，右竖钩挺直微带弧势'],
    ['天', '《玄秘塔碑》', '柳公权 · 楷书', 'kaishu', 'kaishu', '二横微仰，撇捺张开大气堂皇'],
    ['地', '《多宝塔碑》', '颜真卿 · 楷书', 'kaishu', 'kaishu', '土旁小巧提势，也字竖弯钩舒朗'],
    ['光', '《颜勤礼碑》', '颜真卿 · 楷书', 'kaishu', 'kaishu', '上三笔紧凑向心，竖弯钩开阔有力'],
    ['华', '《九成宫醴泉铭》', '欧阳询 · 楷书', 'kaishu', 'kaishu', '上华下十比例精密，中竖如柱擎天'],
    ['国', '《多宝塔碑》', '颜真卿 · 楷书', 'kaishu', 'kaishu', '外框饱满略方正，内或部疏密得宜'],
    ['福', '《玄秘塔碑》', '柳公权 · 楷书', 'kaishu', 'kaishu', '左窄右宽，田部匀称方正迎祥'],
    ['寿', '《多宝塔碑》', '颜真卿 · 楷书', 'kaishu', 'kaishu', '上横叠排齐整，寸部竖钩厚重稳健'],

    // 苏轼 / 米芾 / 黄庭坚 行书经典（22 字）
    ['江', '《前赤壁赋》', '苏轼 · 行书', 'xingshu', 'xingshu', '左水轻盈点挑，右工字粗重稳压右下'],
    ['水', '《寒食帖》', '苏轼 · 行书', 'xingshu', 'xingshu', '中竖重按出钩，左右笔势收放强烈对比'],
    ['云', '《蜀素帖》', '米芾 · 行书', 'xingshu', 'xingshu', '二横短促有力，下方折转痛快淋漓'],
    ['雨', '《寒食帖》', '苏轼 · 行书', 'xingshu', 'xingshu', '四点如雨丝斜洒，外框厚重微斜'],
    ['夜', '《寒食帖》', '苏轼 · 行书', 'xingshu', 'xingshu', '点横轻落，右下长捺沉郁苍茫'],
    ['孤', '《前赤壁赋》', '苏轼 · 行书', 'xingshu', 'xingshu', '子旁紧凑清瘦，瓜字舒展孤清'],
    ['舟', '《前赤壁赋》', '苏轼 · 行书', 'xingshu', 'xingshu', '一横贯穿如轻舟横江，上下两点呼应'],
    ['梦', '《蜀素帖》', '米芾 · 行书', 'xingshu', 'xingshu', '双木错落参差，夕字飞白流转'],
    ['游', '《蜀素帖》', '米芾 · 行书', 'xingshu', 'xingshu', '三部排列紧凑而笔势跳跃灵动'],
    ['神', '《研山铭》', '米芾 · 行书', 'xingshu', 'xingshu', '申字中竖如长枪直落，气贯全篇'],
    ['龙', '《蜀素帖》', '米芾 · 行书', 'xingshu', 'xingshu', '笔意矫健蜿蜒，末笔钩势腾空而起'],
    ['海', '《虹县诗》', '米芾 · 行书', 'xingshu', 'xingshu', '三点水急促跃动，每字开阔包容'],
    ['岳', '《蜀素帖》', '米芾 · 行书', 'xingshu', 'xingshu', '丘稳山宽，上下交错巍峨雄壮'],
    ['诗', '《寒食帖》', '苏轼 · 行书', 'xingshu', 'xingshu', '左言简省流畅，右寺长横昂扬'],
    ['酒', '《寒食帖》', '苏轼 · 行书', 'xingshu', 'xingshu', '水旁轻快，酉部厚实如满杯醇酒'],
    ['茶', '《黄州寒食》', '苏轼 · 行书', 'xingshu', 'xingshu', '草头舒朗，中间人字开阔盖住木字'],
    ['月', '《松风阁》', '黄庭坚 · 行书', 'xingshu', 'xingshu', '借重长横错位，黄字长枪大戟感'],
    ['松', '《松风阁诗》', '黄庭坚 · 行书', 'xingshu', 'xingshu', '木旁精炼，公字八字舒展如松枝'],
    ['阁', '《松风阁诗》', '黄庭坚 · 行书', 'xingshu', 'xingshu', '门框略开张，内部各字清朗独立'],
    ['烟', '《前赤壁赋》', '苏轼 · 行书', 'xingshu', 'xingshu', '火旁跳动轻灵，因字方圆结合'],
    ['波', '《前赤壁赋》', '苏轼 · 行书', 'xingshu', 'xingshu', '右皮斜撇长放，似江面水波涌动'],
    ['平', '《苕溪诗帖》', '米芾 · 行书', 'xingshu', 'xingshu', '中横极长而稳，一竖立中气足'],

    // 宋徽宗《瘦金体》经典（14 字）
    ['鹤', '《瑞鹤图题跋》', '宋徽宗 · 瘦金', 'shoujin', 'kaishu', '线条细劲如铁画，鸟部转折带竹节顿笔'],
    ['竹', '《瘦金千字文》', '宋徽宗 · 瘦金', 'shoujin', 'kaishu', '双立如修竹挺拔，撇画锐利收锋'],
    ['梅', '《秾芳诗帖》', '宋徽宗 · 瘦金', 'shoujin', 'kaishu', '木旁峭拔，每字横钩利落似寒梅铁枝'],
    ['菊', '《秾芳诗帖》', '宋徽宗 · 瘦金', 'shoujin', 'kaishu', '外包斜钩弹性十足，内部米字精巧'],
    ['霜', '《瘦金千字文》', '宋徽宗 · 瘦金', 'shoujin', 'kaishu', '雨头扁阔压势，下相字修长清寒'],
    ['雪', '《瘦金千字文》', '宋徽宗 · 瘦金', 'shoujin', 'kaishu', '点画清脆如冰晶落盘，结构匀净'],
    ['玉', '《瘦金千字文》', '宋徽宗 · 瘦金', 'shoujin', 'kaishu', '三横微斜带钩，末点如珠玉坠地'],
    ['露', '《秾芳诗帖》', '宋徽宗 · 瘦金', 'shoujin', 'kaishu', '上下笔画繁而不乱，每笔皆见竹节锋'],
    ['芳', '《秾芳诗帖》', '宋徽宗 · 瘦金', 'shoujin', 'kaishu', '草头轻盈舒展，方字横折钩清峻'],
    ['香', '《秾芳诗帖》', '宋徽宗 · 瘦金', 'shoujin', 'kaishu', '禾头撇捺飘逸，日底窄稳收束'],
    ['翠', '《瘦金千字文》', '宋徽宗 · 瘦金', 'shoujin', 'kaishu', '羽头灵动飞扬，卒字长横托起羽翼'],
    ['飞', '《瘦金千字文》', '宋徽宗 · 瘦金', 'shoujin', 'kaishu', '斜钩大幅弧张，两点轻点如羽翎'],
    ['秋', '《瘦金千字文》', '宋徽宗 · 瘦金', 'shoujin', 'kaishu', '左禾清劲，右火斜捺如秋风扫叶'],
    ['寒', '《瘦金千字文》', '宋徽宗 · 瘦金', 'shoujin', 'kaishu', '宝盖峻整，撇捺舒展如寒鸦展翅'],

    // 怀素《自叙帖》/ 张旭《古诗四帖》 狂草经典（16 字）
    ['醉', '《自叙帖》', '怀素 · 狂草', 'caoshu', 'caoshu', '借醉意连笔纵横，左窄右放飞白骤现'],
    ['草', '《自叙帖》', '怀素 · 狂草', 'caoshu', 'caoshu', '草头化为连绵曲线，一竖直落贯穿'],
    ['圣', '《古诗四帖》', '张旭 · 狂草', 'caoshu', 'caoshu', '右上回环绕转，下土一笔稳重收束'],
    ['疾', '《自叙帖》', '怀素 · 狂草', 'caoshu', 'caoshu', '长撇破空而出，矢部迅疾连扫'],
    ['电', '《自叙帖》', '怀素 · 狂草', 'caoshu', 'caoshu', '中竖弯钩如闪电劈空，收尾迅猛'],
    ['惊', '《古诗四帖》', '张旭 · 狂草', 'caoshu', 'caoshu', '竖心一点带出连绵笔势，马字奔腾'],
    ['雷', '《自叙帖》', '怀素 · 狂草', 'caoshu', 'caoshu', '雨头横画劲道奔放，田部连圈绕转'],
    ['骤', '《自叙帖》', '怀素 · 狂草', 'caoshu', 'caoshu', '线条疾走如骤马奔雷，大胆留白'],
    ['旋', '《自叙帖》', '怀素 · 狂草', 'caoshu', 'caoshu', '回旋圆转如舞剑，节奏极富律动感'],
    ['舞', '《古诗四帖》', '张旭 · 狂草', 'caoshu', 'caoshu', '多横简省为波浪连笔，如公孙剑舞'],
    ['剑', '《古诗四帖》', '张旭 · 狂草', 'caoshu', 'caoshu', '左敛右纵，右竖钩一剑劈空收笔'],
    ['歌', '《自叙帖》', '怀素 · 狂草', 'caoshu', 'caoshu', '可字连绕成环，欠字飞白潇洒收尾'],
    ['啸', '《自叙帖》', '怀素 · 狂草', 'caoshu', 'caoshu', '口小右阔，末笔长放似长啸山林'],
    ['心', '《自叙帖》', '怀素 · 狂草', 'caoshu', 'caoshu', '一笔连带三点如行云骤雨，极具张力'],
    ['意', '《自叙帖》', '怀素 · 狂草', 'caoshu', 'caoshu', '音心上下连绵贯通，重轻节奏分明'],
    ['归', '《古诗四帖》', '张旭 · 狂草', 'caoshu', 'caoshu', '左竖短促，右扫部宽博一气收归']
  ];

  // 去重并构造标准 LEVELS
  var LEVELS = [];
  var seenChars = {};
  for (var i = 0; i < RAW_ENTRIES.length; i++) {
    var row = RAW_ENTRIES[i];
    var ch = row[0];
    if (seenChars[ch]) continue;
    seenChars[ch] = true;
    LEVELS.push({
      id: 'char_' + i,
      char: ch,
      manuscript: row[1],
      title: row[1] + ' · ' + ch,
      master: row[2],
      style: row[3],
      themeId: row[4],
      tip: row[5],
      strokes: STROKE_GUIDES[ch] || null,
      isCustom: false
    });
  }

  // 自定义字库加载与存储
  function loadCustomChars() {
    var list = null;
    try {
      if (root.xhsBridge && typeof root.xhsBridge.getItem === 'function') {
        list = root.xhsBridge.getItem(CUSTOM_STORAGE_KEY);
      } else if (typeof localStorage !== 'undefined') {
        var raw = localStorage.getItem(CUSTOM_STORAGE_KEY);
        list = raw ? JSON.parse(raw) : null;
      }
    } catch (e) {}
    return Array.isArray(list) ? list : [];
  }

  function saveCustomChars(list) {
    try {
      if (root.xhsBridge && typeof root.xhsBridge.setItem === 'function') {
        root.xhsBridge.setItem(CUSTOM_STORAGE_KEY, list);
      } else if (typeof localStorage !== 'undefined') {
        localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(list));
      }
    } catch (e) {}
  }

  var customLevels = [];
  function hydrateCustomChars() {
    var saved = loadCustomChars();
    customLevels = [];
    for (var i = 0; i < saved.length; i++) {
      var item = saved[i];
      if (!item || !item.char) continue;
      customLevels.push(makeCustomLevel(item.char, item.style || 'xingshu'));
    }
  }

  function makeCustomLevel(ch, style) {
    var st = style || 'xingshu';
    var theme = st === 'caoshu' ? 'caoshu' : (st === 'kaishu' || st === 'shoujin' ? 'kaishu' : 'xingshu');
    var styleLabel = st === 'caoshu' ? '狂草自选' : (st === 'kaishu' ? '楷书自选' : (st === 'shoujin' ? '瘦金自选' : '行书自选'));
    return {
      id: 'custom_' + ch,
      char: ch,
      manuscript: '自选字帖',
      title: '自选字帖 · ' + ch,
      master: styleLabel,
      style: 'custom',
      themeId: theme,
      tip: '随心运笔临摹「' + ch + '」字，快慢节奏将即时谱成五声音阶乐章',
      strokes: STROKE_GUIDES[ch] || null,
      isCustom: true
    };
  }

  function addCustomChars(text, style) {
    var clean = String(text || '').replace(/\s+/g, '');
    if (!clean) return [];
    var chars = clean.split('');
    var added = [];
    var saved = loadCustomChars();

    for (var i = 0; i < chars.length; i++) {
      var ch = chars[i];
      if (!ch || added.length >= 6) continue;
      // 更新或追加到自选列表顶部
      var existsIdx = -1;
      for (var j = 0; j < saved.length; j++) {
        if (saved[j].char === ch) { existsIdx = j; break; }
      }
      var entry = { char: ch, style: style || 'xingshu' };
      if (existsIdx >= 0) {
        saved.splice(existsIdx, 1);
      }
      saved.unshift(entry);
      added.push(makeCustomLevel(ch, style));
    }
    if (saved.length > 40) saved = saved.slice(0, 40);
    saveCustomChars(saved);
    hydrateCustomChars();
    return added;
  }

  function removeCustomChar(ch) {
    var saved = loadCustomChars().filter(function (item) { return item && item.char !== ch; });
    saveCustomChars(saved);
    hydrateCustomChars();
  }

  function getCustomLevels() {
    return customLevels.slice();
  }

  function getAllLevels() {
    return customLevels.concat(LEVELS);
  }

  hydrateCustomChars();

  // 离屏字形阴影缓存（用于全部 108+ 名帖字与任意自选汉字显示淡墨范字及掩码打分）
  var glyphCanvas = null;
  var glyphCtx = null;
  var lastGlyphKey = '';

  function ensureGlyphShadow(level) {
    if (typeof document === 'undefined' || !document.createElement || !level || !level.char) return null;
    if (!glyphCanvas) {
      glyphCanvas = document.createElement('canvas');
      glyphCanvas.width = GRID_SIZE;
      glyphCanvas.height = GRID_SIZE;
      glyphCtx = glyphCanvas.getContext('2d');
    }
    var key = level.char + '|' + (level.style || 'xingshu');
    if (lastGlyphKey === key) return glyphCanvas;
    lastGlyphKey = key;

    glyphCtx.clearRect(0, 0, GRID_SIZE, GRID_SIZE);
    glyphCtx.save();
    glyphCtx.fillStyle = 'rgba(58, 44, 32, 0.14)';
    var fontStack = level.style === 'shoujin'
      ? '"PingFang SC", "Songti SC", "STSong", serif'
      : '"STKaiti", "Kaiti SC", "KaiTi", "Songti SC", "STSong", serif';
    var weight = level.style === 'shoujin' ? '400' : '600';
    glyphCtx.font = weight + ' ' + Math.round(GRID_SIZE * 0.78) + 'px ' + fontStack;
    glyphCtx.textAlign = 'center';
    glyphCtx.textBaseline = 'middle';
    glyphCtx.fillText(level.char, GRID_SIZE * 0.5, GRID_SIZE * 0.53);
    glyphCtx.restore();
    return glyphCanvas;
  }

  function toStagePoint(normPt) {
    return {
      x: GRID_X + normPt[0] * GRID_SIZE,
      y: GRID_Y + normPt[1] * GRID_SIZE
    };
  }

  // 绘制名帖淡墨虚影：若含笔画序列则叠加流光引笔，否则展示高清楷/宋水墨底影
  function drawGuide(ctx, level, pulse, completedStrokeCount) {
    if (!level) return;
    ctx.save();

    if (!level.strokes) {
      var shadowC = ensureGlyphShadow(level);
      if (shadowC) {
        ctx.drawImage(shadowC, GRID_X, GRID_Y);
      }
      // 柔和提示外框呼吸点
      var alpha = 0.25 + 0.15 * Math.sin(pulse || 0);
      ctx.fillStyle = 'rgba(168, 46, 36, ' + alpha.toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(GRID_X + 20, GRID_Y + 20, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    // 1. 整体淡墨范字底影（含编码笔画骨架）
    for (var s = 0; s < level.strokes.length; s++) {
      var poly = level.strokes[s];
      if (!poly || poly.length < 2) continue;
      var isDone = s < (completedStrokeCount || 0);
      var isNext = s === (completedStrokeCount || 0);

      ctx.beginPath();
      var p0 = toStagePoint(poly[0]);
      ctx.moveTo(p0.x, p0.y);
      for (var i = 1; i < poly.length; i++) {
        var pi = toStagePoint(poly[i]);
        ctx.lineTo(pi.x, pi.y);
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = isNext ? 26 : 22;
      ctx.strokeStyle = isDone
        ? 'rgba(130, 96, 62, 0.07)'
        : (isNext ? 'rgba(164, 52, 42, 0.16)' : 'rgba(60, 48, 36, 0.10)');
      ctx.stroke();
    }

    // 2. 当前引导笔画的流光行笔点
    var nextIdx = Math.min(level.strokes.length - 1, completedStrokeCount || 0);
    var curStroke = level.strokes[nextIdx];
    if (curStroke && curStroke.length >= 2) {
      var segTotal = curStroke.length - 1;
      var tCycle = (pulse * 0.45) % 1;
      var segPos = tCycle * segTotal;
      var segIdx = Math.min(segTotal - 1, Math.floor(segPos));
      var segT = segPos - segIdx;
      var a = toStagePoint(curStroke[segIdx]);
      var b = toStagePoint(curStroke[segIdx + 1]);
      var gx = a.x + (b.x - a.x) * segT;
      var gy = a.y + (b.y - a.y) * segT;

      var glow = ctx.createRadialGradient(gx, gy, 2, gx, gy, 18);
      glow.addColorStop(0, 'rgba(184, 48, 36, 0.72)');
      glow.addColorStop(0.5, 'rgba(218, 128, 44, 0.28)');
      glow.addColorStop(1, 'rgba(218, 128, 44, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(gx, gy, 18, 0, Math.PI * 2);
      ctx.fill();

      var startP = toStagePoint(curStroke[0]);
      ctx.fillStyle = 'rgba(176, 42, 34, 0.75)';
      ctx.beginPath();
      ctx.arc(startP.x, startP.y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFF7EA';
      ctx.font = '700 13px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(nextIdx + 1), startP.x, startP.y + 0.5);
    }
    ctx.restore();
  }

  function samplePolyline(poly, stepCount) {
    var out = [];
    if (!poly || poly.length < 2) return out;
    for (var i = 0; i < poly.length - 1; i++) {
      var a = poly[i];
      var b = poly[i + 1];
      for (var k = 0; k < stepCount; k++) {
        var t = k / stepCount;
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    out.push(poly[poly.length - 1]);
    return out;
  }

  // 通用双掩码重叠评分（适用于所有 108 个名帖字以及任意自选汉字）
  function computeMaskShapeScore(userStrokes, level) {
    if (typeof document === 'undefined' || !document.createElement) {
      // 无 DOM 环境（Node 单测）回退覆盖度评估
      return Math.min(94, 72 + Math.min(20, userStrokes.length * 4));
    }
    var S = 64;
    var refC = document.createElement('canvas');
    refC.width = S;
    refC.height = S;
    var rCtx = refC.getContext('2d');
    rCtx.fillStyle = '#000000';
    rCtx.font = '600 50px "STKaiti", "Kaiti SC", "Songti SC", serif';
    rCtx.textAlign = 'center';
    rCtx.textBaseline = 'middle';
    rCtx.fillText(level.char, S * 0.5, S * 0.53);

    var usrC = document.createElement('canvas');
    usrC.width = S;
    usrC.height = S;
    var uCtx = usrC.getContext('2d');
    uCtx.strokeStyle = '#000000';
    uCtx.fillStyle = '#000000';
    uCtx.lineCap = 'round';
    uCtx.lineJoin = 'round';
    uCtx.lineWidth = 4.6;

    for (var s = 0; s < userStrokes.length; s++) {
      var pts = userStrokes[s].points || [];
      if (!pts.length) continue;
      if (pts.length === 1) {
        uCtx.beginPath();
        uCtx.arc(((pts[0].x - GRID_X) / GRID_SIZE) * S, ((pts[0].y - GRID_Y) / GRID_SIZE) * S, 2.3, 0, Math.PI * 2);
        uCtx.fill();
        continue;
      }
      uCtx.beginPath();
      uCtx.moveTo(((pts[0].x - GRID_X) / GRID_SIZE) * S, ((pts[0].y - GRID_Y) / GRID_SIZE) * S);
      for (var i = 1; i < pts.length; i++) {
        uCtx.lineTo(((pts[i].x - GRID_X) / GRID_SIZE) * S, ((pts[i].y - GRID_Y) / GRID_SIZE) * S);
      }
      uCtx.stroke();
    }

    var refData = rCtx.getImageData(0, 0, S, S).data;
    var usrData = uCtx.getImageData(0, 0, S, S).data;

    var refCount = 0;
    var usrCount = 0;
    var hitRef = 0;
    var hitUsr = 0;

    function hasInkNear(data, x, y, radius) {
      for (var dy = -radius; dy <= radius; dy++) {
        var ny = y + dy;
        if (ny < 0 || ny >= S) continue;
        for (var dx = -radius; dx <= radius; dx++) {
          var nx = x + dx;
          if (nx < 0 || nx >= S) continue;
          if (data[(ny * S + nx) * 4 + 3] > 32) return true;
        }
      }
      return false;
    }

    for (var y = 0; y < S; y++) {
      for (var x = 0; x < S; x++) {
        var idx = (y * S + x) * 4 + 3;
        var isRef = refData[idx] > 32;
        var isUsr = usrData[idx] > 32;
        if (isRef) {
          refCount++;
          if (hasInkNear(usrData, x, y, 2)) hitRef++;
        }
        if (isUsr) {
          usrCount++;
          if (hasInkNear(refData, x, y, 2)) hitUsr++;
        }
      }
    }

    if (refCount === 0 || usrCount === 0) return 60;
    var recall = hitRef / refCount;
    var precision = hitUsr / usrCount;
    var f1 = (recall + precision) > 0 ? (2 * recall * precision) / (recall + precision) : 0;
    return Math.round(Math.max(54, Math.min(98, 48 + f1 * 56)));
  }

  function evaluateMatch(userStrokes, level) {
    if (!userStrokes || !userStrokes.length || !level) {
      return {
        total: 0,
        grade: 'B',
        shapeScore: 0,
        rhythmScore: 0,
        inkScore: 0,
        comment: '尚未落笔，轻触宣纸即可奏曲'
      };
    }

    var userPts = [];
    var flyCount = 0;
    var totalPts = 0;
    var speedSum = 0;
    var maxSpeed = 0;

    for (var s = 0; s < userStrokes.length; s++) {
      var pts = userStrokes[s].points || [];
      for (var i = 0; i < pts.length; i++) {
        totalPts++;
        speedSum += pts[i].speed || 0;
        if (pts[i].speed > maxSpeed) maxSpeed = pts[i].speed;
        if (pts[i].fly) flyCount++;
        if (i % 2 === 0 || i === pts.length - 1) {
          userPts.push([
            (pts[i].x - GRID_X) / GRID_SIZE,
            (pts[i].y - GRID_Y) / GRID_SIZE
          ]);
        }
      }
    }

    if (userPts.length < 4) {
      return {
        total: 42,
        grade: 'B',
        shapeScore: 38,
        rhythmScore: 45,
        inkScore: 44,
        comment: '墨迹过短，多挥洒几笔更有韵味'
      };
    }

    var shapeScore = 75;
    if (level.strokes && level.strokes.length) {
      var tmplPts = [];
      for (var t = 0; t < level.strokes.length; t++) {
        var sampled = samplePolyline(level.strokes[t], 8);
        for (var k = 0; k < sampled.length; k++) {
          tmplPts.push(sampled[k]);
        }
      }

      var sumT2U = 0;
      for (var a = 0; a < tmplPts.length; a++) {
        var minD = 999;
        for (var b = 0; b < userPts.length; b++) {
          var dx = tmplPts[a][0] - userPts[b][0];
          var dy = tmplPts[a][1] - userPts[b][1];
          var d = Math.sqrt(dx * dx + dy * dy);
          if (d < minD) minD = d;
        }
        sumT2U += minD;
      }
      var avgT2U = sumT2U / tmplPts.length;

      var sumU2T = 0;
      for (var c = 0; c < userPts.length; c++) {
        var minD2 = 999;
        for (var dIdx = 0; dIdx < tmplPts.length; dIdx++) {
          var dx2 = userPts[c][0] - tmplPts[dIdx][0];
          var dy2 = userPts[c][1] - tmplPts[dIdx][1];
          var dd = Math.sqrt(dx2 * dx2 + dy2 * dy2);
          if (dd < minD2) minD2 = dd;
        }
        sumU2T += minD2;
      }
      var avgU2T = sumU2T / userPts.length;

      var chamfer = avgT2U * 0.56 + avgU2T * 0.44;
      shapeScore = Math.round(Math.max(48, Math.min(99, 102 - chamfer * 215)));
    } else {
      shapeScore = computeMaskShapeScore(userStrokes, level);
    }

    var avgSpeed = speedSum / Math.max(1, totalPts);
    var flyRatio = flyCount / Math.max(1, totalPts);
    var rhythmScore = 78;
    if (level.themeId === 'kaishu') {
      rhythmScore = Math.round(Math.max(62, Math.min(98, 95 - Math.abs(avgSpeed - 0.55) * 32)));
    } else if (level.themeId === 'caoshu') {
      rhythmScore = Math.round(Math.max(64, Math.min(99, 72 + Math.min(20, maxSpeed * 9) + Math.min(8, flyRatio * 28))));
    } else {
      rhythmScore = Math.round(Math.max(66, Math.min(98, 92 - Math.abs(avgSpeed - 0.85) * 24)));
    }

    var targetCount = (level.strokes && level.strokes.length) ? level.strokes.length : 5;
    var strokeFit = 1 - Math.min(1, Math.abs(userStrokes.length - targetCount) / Math.max(4, targetCount));
    var inkScore = Math.round(Math.max(66, Math.min(98, 72 + strokeFit * 18 + Math.min(8, flyRatio * 30))));

    var total = Math.round(shapeScore * 0.5 + rhythmScore * 0.28 + inkScore * 0.22);
    var grade = total >= 88 ? 'S' : (total >= 76 ? 'A' : 'B');
    var comment = grade === 'S'
      ? ('神形兼备！笔势深得' + level.master + '真传')
      : (grade === 'A'
        ? ('墨韵流畅，已有' + level.master.split('·')[0].trim() + '几分气度')
        : '自成一格，颇具破格放逸之趣');

    return {
      total: total,
      grade: grade,
      shapeScore: shapeScore,
      rhythmScore: rhythmScore,
      inkScore: inkScore,
      comment: comment
    };
  }

  root.InkTemplates = {
    LEVELS: LEVELS,
    GRID_X: GRID_X,
    GRID_Y: GRID_Y,
    GRID_SIZE: GRID_SIZE,
    drawGuide: drawGuide,
    evaluateMatch: evaluateMatch,
    getAllLevels: getAllLevels,
    getCustomLevels: getCustomLevels,
    addCustomChars: addCustomChars,
    removeCustomChar: removeCustomChar
  };
})(typeof window !== 'undefined' ? window : this);
