// 套色 SEPARATIONS — 作品数据
// 每幅画的印版由 tools/separate.py 生成到 assets/layers/<slug>/meta.json

export const SITE = {
  title: '套色',
  latin: 'SEPARATIONS',
  issue: '卷一 · 试印本',
  edition: 'VOL. I — PROOF EDITION',
  year: '2026',
};

export const INK_KINDS = {
  haze: {
    key: 'haze',
    name: '雾蓝',
    latin: 'HAZE BLUE',
    hex: '#6E8CA6',
    note: '天空、海、屋顶的背光面，以及所有需要往后退的地方。它先落版，定下一幅画的空气与距离。',
  },
  cream: {
    key: 'cream',
    name: '奶油黄',
    latin: 'BUTTER YELLOW',
    hex: '#E5D3A3',
    note: '光。窗灯、海面的碎金、树冠受光的一面——它最后才点上去，像画刚醒过来。',
  },
  sage: {
    key: 'sage',
    name: '鼠尾草',
    latin: 'SAGE GREEN',
    hex: '#8A9A7B',
    note: '植物、山坡，以及所有从土里长出来的东西。它让硬邦邦的建筑软下来。',
  },
  vermilion: {
    key: 'vermilion',
    name: '朱砂',
    latin: 'VERMILION',
    hex: '#B0402C',
    note: '只用在最响的地方：花、旗、邮筒、车尾灯。面积最小，脾气最大。',
  },
  ink: {
    key: 'ink',
    name: '靛墨',
    latin: 'INDIGO INK',
    hex: '#2A3E4A',
    note: '轮廓、阴影与最重的结构。它不负责好看，负责让一切都站住。',
  },
};

export const PLATES = [
  {
    slug: 'plate-1',
    no: '01',
    roman: 'I',
    title: '海边市集',
    latin: 'HARBOUR MARKET',
    lede: '午后三点，坡道尽头的市集还没有收摊。渡轮在湾口拉了一声长笛，树叶把阳光筛成很多小块。',
    story: '坡道、遮阳篷、晒了一半的床单。雾蓝先把天空、海与屋顶的背光面铺好，奶油黄再点在海面与窗台上——像午后三点那层薄薄的光。鼠尾草负责树冠和山坡，朱砂只肯落在花束、旗帜和几只水果上；最后一块墨版收边，把轮廓与阴影压住。',
    ambient: 'rgba(229, 211, 163, .28)',
    tabColor: '#6E8CA6',
    edition: '17 / 50',
    printed: '2026.12',
    dir: 'assets/layers/plate-1',
    raw: 'assets/plates/plate-1.jpg',
  },
  {
    slug: 'plate-2',
    no: '02',
    roman: 'II',
    title: '山间邮局',
    latin: 'HILLSIDE POST',
    lede: '邮差推着自行车上了最后一段坡。云从山谷里翻过来，邮筒的红是这条山路上最响的一声。',
    story: '梯田、石阶、一间半山腰的邮局。大面积的雾蓝交给远山与屋檐的阴影，奶油黄留给信封、窗灯和晒着的玉米；鼠尾草一层层铺开山坡与树丛，朱砂只用在邮筒、旗子和自行车的尾灯上。',
    ambient: 'rgba(138, 154, 123, .22)',
    tabColor: '#8A9A7B',
    edition: '09 / 50',
    printed: '2026.12',
    dir: 'assets/layers/plate-2',
    raw: 'assets/plates/plate-2.jpg',
  },
  {
    slug: 'plate-3',
    no: '03',
    roman: 'III',
    title: '夜航电车',
    latin: 'NIGHT TRAM',
    lede: '末班电车从桥上经过，车窗一格一格亮着。河水把它翻了个面，又轻轻晃了晃。',
    story: '夜里的画要靠留白活着。雾蓝压成最深的底色，奶油黄只剩车窗与路灯几盏；鼠尾草退到河岸的树影里，朱砂是车尾灯在水面上的那道短痕。墨版把城市的轮廓钉在夜色里。',
    ambient: 'rgba(64, 88, 107, .20)',
    tabColor: '#40586B',
    edition: '23 / 50',
    printed: '2026.12',
    dir: 'assets/layers/plate-3',
    raw: 'assets/plates/plate-3.jpg',
  },
  {
    slug: 'plate-4',
    no: '04',
    roman: 'IV',
    title: '湖畔书屋',
    latin: 'LAKESIDE READING ROOM',
    lede: '湖上的雾还没散尽，栈桥尽头的小白屋刚亮起一盏窗灯。荷叶翻出水面，一只白鹭沿着岸边慢慢走。',
    story: '水面、栈桥、一棵垂柳。小白屋的米白墙面留出大片空白，雾蓝铺满湖面与远岸，也压在屋瓦的背光面；奶油黄点在小屋的窗灯、摊开的书页和柳叶受光的一面；鼠尾草负责荷叶、芦苇、岸边的草与垂下来的柳条；朱砂只落在烟囱、门帘、窗台的花和几朵荷花上；靛墨把屋檐、栈桥与白鹭的轮廓收住。',
    ambient: 'rgba(127, 160, 184, .22)',
    tabColor: '#7FA0B8',
    edition: '06 / 50',
    printed: '2026.12',
    dir: 'assets/layers/plate-4',
    raw: 'assets/plates/plate-4.jpg',
  },
  {
    slug: 'plate-5',
    no: '05',
    roman: 'V',
    title: '雪后山村',
    latin: 'SNOWBOUND VILLAGE',
    lede: '雪停在半夜。村口的钟楼还挂着霜，红灯笼在雪光里晃了一下，屋后的烟囱正冒出第一缕很慢的炊烟。',
    story: '雪把整座村子压成一张白纸。木屋、钟楼、松树和栅栏由靛墨勾出骨架，雪面的背光、屋檐下的暗部与远山的雾用雾蓝一层层铺开；松针是鼠尾草，覆着一层薄雪；奶油黄只留给窗里的灯和灯笼芯，是这幅画里唯一的暖处；朱砂用在窗上的剪纸、门口那盏灯笼和孩子的围巾上。',
    ambient: 'rgba(140, 164, 182, .22)',
    tabColor: '#2A3E4A',
    edition: '11 / 50',
    printed: '2026.12',
    dir: 'assets/layers/plate-5',
    raw: 'assets/plates/plate-5.jpg',
  },
  {
    slug: 'plate-6',
    no: '06',
    roman: 'VI',
    title: '黄昏麦田',
    latin: 'HARVEST AT DUSK',
    lede: '日头落到麦田尽头，风车还慢慢转着。稻草人站在路中间，一群归鸟排着队飞过，风把麦浪推出一道一道的纹。',
    story: '麦子占了大半张纸。奶油黄铺出受光的麦浪、风车帆布与谷仓木板，一垄一垄顺着风向起伏；雾蓝铺成天空、远山和麦垄背光面，让黄昏显得干净；鼠尾草留给远处的树线与篱笆；风车骨架、稻草人的竹竿和麦芒由靛墨用细线切开；朱砂只留给太阳、谷仓的门和稻草人的围巾，是全画最热的地方。',
    ambient: 'rgba(229, 211, 163, .20)',
    tabColor: '#B0402C',
    edition: '14 / 50',
    printed: '2026.12',
    dir: 'assets/layers/plate-6',
    raw: 'assets/plates/plate-6.jpg',
  },
];

/** 把 meta.json 里的一块墨版归一成 INK_KINDS 里的类型 */
export function resolveInkKind(ink, index) {
  const name = String((ink && ink.name) || '');
  // 先看 meta 里的规范名 / kind 字段，再看色值
  if (ink && ink.kind && INK_KINDS[ink.kind]) return INK_KINDS[ink.kind];
  if (/奶油|奶|黄|yellow|butter|cream/i.test(name)) return INK_KINDS.cream;
  if (/鼠尾草|绿|sage|green/i.test(name)) return INK_KINDS.sage;
  if (/朱砂|朱|琥珀|橙|红|verm|red/i.test(name)) return INK_KINDS.vermilion;
  if (/靛墨|墨|黑|ink|navy|indigo/i.test(name)) return INK_KINDS.ink;
  if (/雾蓝|雾|蓝|blue|haze/i.test(name)) return INK_KINDS.haze;

  const hex = String((ink && ink.hex) || '').replace('#', '');
  let r = 0, g = 0, b = 0;
  if (hex.length === 6 && /^[0-9a-fA-F]{6}$/.test(hex)) {
    r = parseInt(hex.slice(0, 2), 16);
    g = parseInt(hex.slice(2, 4), 16);
    b = parseInt(hex.slice(4, 6), 16);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const l = (max + min) / 2 / 255;
    const s = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
    let h = 0;
    if (max !== min) {
      const d = max - min;
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
      else if (max === g) h = ((b - r) / d + 2) * 60;
      else h = ((r - g) / d + 4) * 60;
    }
    if (l < 0.32) return INK_KINDS.ink;
    if (s < 0.16) return l > 0.6 ? INK_KINDS.cream : INK_KINDS.sage;
    if (h >= 168 && h <= 260) return INK_KINDS.haze;
    if (h >= 32 && h <= 72) return INK_KINDS.cream;
    if (h > 72 && h < 168) return INK_KINDS.sage;
    if (h < 32 || h > 330) return INK_KINDS.vermilion;
  }
  return INK_KINDS.ink;
}

export function formatPct(v) {
  if (v == null || Number.isNaN(v)) return '—';
  const n = v > 1 ? v : v * 100;
  return (n >= 10 ? n.toFixed(1) : n.toFixed(2)) + '%';
}
