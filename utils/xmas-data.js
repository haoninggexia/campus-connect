// utils/xmas-data.js
// 圣诞树留言箱 —— 插画风资源与配置（与云函数 christmasTree 保持一致）

/* ============ 树主题（插画风） ============ */
// 每种主题：树冠配色（多层渐变）、树干、树顶装饰、灯串颜色
const TREE_THEMES = [
  { key: 'violet',  label: '紫雾松',   c1: '#b9a5f2', c2: '#6d4fc4', c3: '#4a2f96', trunk: '#2b1b46', lights: '#7fe4ff', topper: 'bow',   topperColor: '#2f4bd8' },
  { key: 'forest',  label: '松林绿',   c1: '#8fd08a', c2: '#3f8a52', c3: '#215c34', trunk: '#3a2a1c', lights: '#bff0a8', topper: 'star',  topperColor: '#ffe066' },
  { key: 'blush',   label: '雪原粉',   c1: '#ffd0e0', c2: '#f09ab8', c3: '#c9648c', trunk: '#4a3038', lights: '#fff0a8', topper: 'heart', topperColor: '#ff6f9c' },
  { key: 'frost',   label: '霜雪青',   c1: '#d8f2ff', c2: '#8fc9e8', c3: '#4d8fb5', trunk: '#2e3d4a', lights: '#ffffff', topper: 'snow',  topperColor: '#e8f6ff' },
  { key: 'amber',   label: '暖阳金',   c1: '#ffe3a3', c2: '#f0b354', c3: '#c07d24', trunk: '#4a3018', lights: '#fff3b0', topper: 'bell',  topperColor: '#ffd166' },
  { key: 'berry',   label: '莓果红',   c1: '#ffa9b8', c2: '#e05a74', c3: '#a8324a', trunk: '#40202a', lights: '#ffe08a', topper: 'candy', topperColor: '#ff5c8a' }
]

/* ============ 场景背景（插画风） ============ */
// bg: CSS 渐变；props: 场景点缀配置
const SCENES = [
  { key: 'dusk',    label: '暮色海岸', bg: 'linear-gradient(180deg,#7a4a2e 0%,#a9754a 42%,#e0b98c 78%,#f3ddb8 100%)', props: 'lighthouse',  moon: true,  snow: false },
  { key: 'night',   label: '星夜',     bg: 'linear-gradient(180deg,#161a3a 0%,#2a2350 45%,#4a3560 78%,#6b4a63 100%)', props: 'stars',       moon: false, snow: true  },
  { key: 'snow',    label: '雪原',     bg: 'linear-gradient(180deg,#5b7fa8 0%,#8fb3d0 40%,#c9dcea 72%,#f0f6fa 100%)', props: 'falling',     moon: true,  snow: true  },
  { key: 'forest',  label: '林间',     bg: 'linear-gradient(180deg,#1d3a2a 0%,#2f5c3f 45%,#5b8a5f 78%,#a8c79a 100%)', props: 'trees',       moon: false, snow: false },
  { key: 'candy',   label: '糖果屋',   bg: 'linear-gradient(180deg,#3d1f4d 0%,#7b3a63 42%,#c76b8e 72%,#f4b8c4 100%)', props: 'candy',       moon: false, snow: true  },
  { key: 'aurora',  label: '极光',     bg: 'linear-gradient(180deg,#081c33 0%,#124253 38%,#2d7a72 68%,#5fbf9a 100%)', props: 'aurora',      moon: false, snow: false }
]

/* ============ 树顶装饰 ============ */
const TOPPERS = [
  { key: 'bow',   label: '蝴蝶结', emoji: '🎀', art: 'bow' },
  { key: 'star',  label: '星星',   emoji: '⭐', art: 'star' },
  { key: 'heart', label: '爱心',   emoji: '💗', art: 'heart' },
  { key: 'bell',  label: '铃铛',   emoji: '🔔', art: 'bell' },
  { key: 'candy', label: '糖果',   emoji: '🍬', art: 'candy' },
  { key: 'snow',  label: '雪花',   emoji: '❄️', art: 'snow' }
]

/* ============ 挂件图库（原型的贴纸挂件） ============ */
// cat: 对应分类 Tab
const ORNAMENTS = [
  // 全部 / 热门
  { key: 'santa',    label: '圣诞老人', emoji: '🎅', cat: 'hot' },
  { key: 'hotpot',   label: '小火锅',   emoji: '🍲', cat: 'hot' },
  { key: 'money',    label: '马上有钱', emoji: '🐷', cat: 'hot' },
  { key: 'graduate', label: '一定上岸', emoji: '🎯', cat: 'hot' },
  { key: 'punch',    label: '准点打卡', emoji: '⏰', cat: 'hot' },
  { key: 'capybara', label: '卡皮巴拉', emoji: '🦫', cat: 'hot' },
  { key: 'eye',      label: '显眼包',   emoji: '👜', cat: 'hot' },
  { key: 'cat',      label: '圣诞小猫', emoji: '🐱', cat: 'hot' },
  { key: 'pancake',  label: '画大饼',   emoji: '🥞', cat: 'hot' },
  { key: 'puppy',    label: '小趴菜',   emoji: '🐶', cat: 'hot' },
  // 玩梗
  { key: 'roast',    label: '已老实',   emoji: '🙈', cat: 'meme' },
  { key: 'sleep',    label: '先睡了',   emoji: '😴', cat: 'meme' },
  { key: 'rich',     label: '财务自由', emoji: '💸', cat: 'meme' },
  { key: 'cry',      label: '别问了',   emoji: '😭', cat: 'meme' },
  { key: 'thumb',    label: '干得漂亮', emoji: '👍', cat: 'meme' },
  { key: 'brain',    label: '带带我',   emoji: '🧠', cat: 'meme' },
  { key: 'run',      label: '开溜了',   emoji: '🏃', cat: 'meme' },
  { key: 'tea',      label: '喝茶看戏', emoji: '🍵', cat: 'meme' },
  { key: 'fire',     label: '别卷了',   emoji: '🔥', cat: 'meme' },
  { key: 'ghost',    label: '已读乱回', emoji: '👻', cat: 'meme' },
  // 心动好运
  { key: 'love',     label: '心动',     emoji: '💖', cat: 'luck' },
  { key: 'lucky',    label: '好运',     emoji: '🍀', cat: 'luck' },
  { key: 'coin',     label: '暴富',     emoji: '🪙', cat: 'luck' },
  { key: 'rabbit',   label: '好运兔',   emoji: '🐰', cat: 'luck' },
  { key: 'moon',     label: '好梦',     emoji: '🌙', cat: 'luck' },
  { key: 'flower',   label: '花开',     emoji: '🌸', cat: 'luck' },
  { key: 'cake',     label: '生日',     emoji: '🎂', cat: 'luck' },
  { key: 'rainbow',  label: '彩虹',     emoji: '🌈', cat: 'luck' },
  { key: 'star2',    label: '闪耀',     emoji: '🌟', cat: 'luck' },
  { key: 'four',     label: '四季平安', emoji: '🍀', cat: 'luck' },
  // 经典
  { key: 'gift',     label: '礼物',     emoji: '🎁', cat: 'classic' },
  { key: 'candle',   label: '蜡烛',     emoji: '🕯️', cat: 'classic' },
  { key: 'letter',   label: '情书',     emoji: '💌', cat: 'classic' },
  { key: 'wine',     label: '热饮',     emoji: '☕', cat: 'classic' },
  { key: 'scarf',    label: '围巾',     emoji: '🧣', cat: 'classic' },
  { key: 'mitten',   label: '手套',     emoji: '🧤', cat: 'classic' },
  { key: 'bell2',    label: '铃铛',     emoji: '🔔', cat: 'classic' },
  { key: 'candy2',   label: '糖果',     emoji: '🍬', cat: 'classic' },
  { key: 'snowman2', label: '雪人',     emoji: '⛄', cat: 'classic' },
  { key: 'tree2',    label: '小树',     emoji: '🌲', cat: 'classic' },
  { key: 'snowman',  label: '小雪人',   emoji: '⛄', cat: 'classic' },
  { key: 'pumpkin',  label: '小南瓜',   emoji: '🎃', cat: 'classic' }
]

const ORNAMENT_CATS = [
  { key: 'all',     label: '全部' },
  { key: 'hot',     label: '热门' },
  { key: 'meme',    label: '玩梗' },
  { key: 'luck',    label: '心动好运' },
  { key: 'classic', label: '经典' }
]

/* ============ 智能提问（随机一条 / 换个问题） ============ */
const SMART_QUESTIONS = [
  '你见过{z}像猫一样自在的时刻吗？',
  '{z}今年最想完成的一件事是什么？',
  '如果明天不用上班，{z}会做什么？',
  '{z}最近一次偷偷开心是因为什么？',
  '你眼里的{z}是什么样的？',
  '{z}做过最勇敢的一件事是什么？',
  '如果送{z}一份礼物，你会选什么？',
  '{z}最想收到的祝福是什么？',
  '这一年，{z}有什么想对自己说的？',
  '你和{z}之间有什么只有你们懂的事？',
  '{z}此刻最想吃的东西是什么？',
  '你有没有一个只属于{z}的奇怪习惯？'
]

/* ============ 随机祝福句 ============ */
const RANDOM_BLESSINGS = [
  '愿你被世界温柔以待，也被自己好好爱着。',
  '新的一年，愿你所愿皆成真。',
  '愿你所有的努力都有回响，所有的等待都有答案。',
  '愿你眼里有光，心里有暖，脚下有路。',
  '愿你此去经年，归来仍是少年。',
  '愿你被岁月温柔以待，也被生活厚待。',
  '愿你今晚有梦，明早有光。',
  '愿你Christmas平安喜乐，万事顺遂。',
  '愿你一路生花，繁花似锦。',
  '愿你有酒有肉有朋友，有梦有光有归途。'
]

/* ============ 挂件在树上的布局槽位（插画比例） ============ */
// 归一化坐标 (x%, y%)，从树顶往下铺开
const ORNAMENT_SLOTS = [
  { x: 50, y: 30 }, { x: 36, y: 35 }, { x: 64, y: 36 },
  { x: 27, y: 45 }, { x: 50, y: 46 }, { x: 73, y: 46 },
  { x: 21, y: 56 }, { x: 38, y: 57 }, { x: 62, y: 58 }, { x: 80, y: 56 },
  { x: 27, y: 67 }, { x: 44, y: 67 }, { x: 57, y: 68 }, { x: 73, y: 66 },
  { x: 33, y: 78 }, { x: 50, y: 78 }, { x: 67, y: 77 },
  { x: 40, y: 87 }, { x: 60, y: 87 }
]

const MAX_TREE_ORNAMENTS = 19

function findTheme(key) {
  return TREE_THEMES.find(t => t.key === key) || TREE_THEMES[0]
}
function findScene(key) {
  return SCENES.find(s => s.key === key) || SCENES[0]
}
function findTopper(key) {
  return TOPPERS.find(t => t.key === key) || TOPPERS[0]
}
function findOrnament(key) {
  return ORNAMENTS.find(o => o.key === key) || null
}
function ornamentsByCat(cat) {
  if (!cat || cat === 'all') return ORNAMENTS.slice()
  return ORNAMENTS.filter(o => o.cat === cat)
}
function pickSmartQuestion(name, seed) {
  const idx = typeof seed === 'number' ? seed % SMART_QUESTIONS.length : Math.floor(Math.random() * SMART_QUESTIONS.length)
  return SMART_QUESTIONS[(idx + SMART_QUESTIONS.length) % SMART_QUESTIONS.length].replace('{z}', name || 'TA')
}
function pickRandomBlessing(seed) {
  const idx = typeof seed === 'number' ? seed % RANDOM_BLESSINGS.length : Math.floor(Math.random() * RANDOM_BLESSINGS.length)
  return RANDOM_BLESSINGS[(idx + RANDOM_BLESSINGS.length) % RANDOM_BLESSINGS.length]
}

module.exports = {
  TREE_THEMES,
  SCENES,
  TOPPERS,
  ORNAMENTS,
  ORNAMENT_CATS,
  SMART_QUESTIONS,
  RANDOM_BLESSINGS,
  ORNAMENT_SLOTS,
  MAX_TREE_ORNAMENTS,
  findTheme,
  findScene,
  findTopper,
  findOrnament,
  ornamentsByCat,
  pickSmartQuestion,
  pickRandomBlessing
}
