import type { DesignTask } from '../../types';

export type CanvasNodeType =
  | 'artifact'
  | 'dna'
  | 'image'
  | 'narrative'
  | 'proofing';

export type ImageNodeRole =
  | 'artifact'
  | 'reference'
  | 'lineart'
  | 'pattern'
  | 'concept'
  | 'series'
  | 'material'
  | 'scene'
  | 'multiview'
  | 'exploded'
  | 'packaging'
  | 'sample'
  | 'edited'
  | 'video';

export interface ArtifactProposal {
  id: string;
  name: string;
  category: string;
  material: string;
  hook: string;
  imagePrompt: string;
}

export interface ArtifactDnaData {
  artifactName: string;
  dynasty: string;
  silhouette: string;
  culturalStory: string;
  motifs: string[];
  activeMotifs: string[];
  colorPalette: { name: string; hex: string }[];
  proposals: ArtifactProposal[];
  analyzedByAi?: boolean;
}

export interface CanvasReviewPin {
  id: string;
  xPct: number;
  yPct: number;
  stage: '公司初审' | '公司二审' | '博物馆初审' | '博物馆终审';
  author: string;
  content: string;
  /** Optional deadline for addressing this annotation (e.g. '2026-12-22 18:00') */
  dueAt?: string;
  priority?: '高' | '普通';
  /** Designer reply / reverse feedback back to supervisor */
  replies?: { id: string; author: string; role?: string; content: string; createdAt: string }[];
  resolved: boolean;
  createdAt: string;
}

export interface NarrativeCardData {
  seriesNames: string[];
  culturalOrigin: string;
  designTranslation: string;
  sellingPoints: string[];
  socialCopy: string;
}

export interface ProofingCardData {
  title: string;
  dimensions: string;
  materialSpec: string;
  surfaceCraft: string;
  colorStandard: string;
  packagingSpec: string;
  qcChecklist: string[];
}

export interface CanvasNode {
  authorId?: string;
  authorName?: string;
  id: string;
  type: CanvasNodeType;
  role: ImageNodeRole;
  title: string;
  badge: string;
  x: number;
  y: number;
  width: number;
  imageUrl?: string;
  /** Playable product showcase video URL (cloud AI MP4 or recorded WebM persisted in /uploads) */
  videoUrl?: string;
  videoDurationSec?: number;
  videoModelLabel?: string;
  /** Reference material metadata when imported from project Reference Material Library */
  refSource?: string;
  refUsageNote?: string;
  refViewAngle?: string;
  /** Auto-vectorized sanitized SVG URL for lineart cards (rendered directly on canvas; imageUrl keeps original raster for editing/PSD) */
  svgUrl?: string;
  svgPathCount?: number;
  svgAnchorCount?: number;
  beforeUrl?: string;
  prompt?: string;
  negativePrompt?: string;
  seed?: number;
  seedSupported?: boolean;
  referenceConditioned?: boolean;
  refWeight?: number;
  executionMode?: string;
  modelLabel?: string;
  isMaster?: boolean;
  isFinalApproved?: boolean;
  /** User manually dragged this card into a specific stage swimlane; preserved across tidy operations */
  customStage?: '01_source' | '02_lineart' | '03_concept' | '04_views' | '05_proofing';
  loading?: boolean;
  loadingText?: string;
  errorText?: string;
  /** Collaborative sync metadata for conflict-safe multi-designer canvas merge */
  updatedAt?: number;
  updatedBy?: string;
  /** Explicitly promoted by designer from personal workspace into shared public delivery zone */
  inPublicZone?: boolean;
  pins?: CanvasReviewPin[];
  dna?: ArtifactDnaData;
  narrative?: NarrativeCardData;
  proofing?: ProofingCardData;
}

export interface CanvasEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
}

export interface CraftMaterialPreset {
  id: string;
  name: string;
  tier: string;
  swatch: string;
  promptSuffix: string;
}

export const CRAFT_MATERIALS: CraftMaterialPreset[] = [
  {
    id: 'celadon',
    name: '汝窑天青青瓷',
    tier: '典藏釉瓷 · 冰裂开片',
    swatch: '#7EA5A2',
    promptSuffix:
      '将主体材质重塑为宋代汝窑天青釉高温瓷器，细腻开片冰裂纹质感，温润如玉，局部口沿与纹样保留古法泥金描边',
  },
  {
    id: 'gilded_bronze',
    name: '古法鎏金黄铜',
    tier: '古法重工 · 礼盒级',
    swatch: '#C8A35F',
    promptSuffix:
      '将主体材质重塑为精工失蜡法铸造黄铜古法鎏金，拉丝哑光与浮雕镜面高光对比，呈现博物馆级厚重金属肌理',
  },
  {
    id: 'cloisonne',
    name: '景泰蓝掐丝珐琅',
    tier: '非遗工艺 · 金丝釉彩',
    swatch: '#1F5673',
    promptSuffix:
      '将主体材质重塑为传统铜胎掐丝珐琅景泰蓝工艺，细腻金丝勾勒纹样边界，填入宝石蓝、松石绿与朱砂釉料，温润晶莹',
  },
  {
    id: 'liuli',
    name: '脱蜡透明琉璃',
    tier: '通透雅玩 · 光影层次',
    swatch: '#B9935A',
    promptSuffix:
      '将主体材质重塑为古法脱蜡半透明渐变琥珀青琉璃，内部通透折射柔光，光影层次极度高级',
  },
  {
    id: 'walnut_brass',
    name: '黑胡桃木 + 黄铜',
    tier: '当代新中式 · 温润木金',
    swatch: '#5B4033',
    promptSuffix:
      '将主体材质重塑为天然北美黑胡桃木精雕木纹，镶嵌精细黄铜纹样件，温润哑光木蜡油质感，当代东方极简美学',
  },
  {
    id: 'enamel_metal',
    name: '锌合金烤漆伴手礼',
    tier: '立体浮雕 · 伴手礼',
    swatch: '#9E3A2F',
    promptSuffix:
      '将主体材质重塑为博物馆热销锌合金立体浮雕金属烤漆工艺，精致仿古金镀层配饱满矿物彩釉，适合人气文创伴手礼',
  },
];

export interface SeriesMatrixPreset {
  id: string;
  label: string;
  category: string;
  promptHint: string;
}

export const SERIES_MATRIX_PRESETS: SeriesMatrixPreset[] = [
  {
    id: 'hero_vessel',
    label: '主打茶器 / 桌面摆件',
    category: '茶具 / 桌面雅器',
    promptHint: '主打旗舰文创产品（新中式功夫茶具或桌面雕塑摆件），暖米白石材展台自然柔光商业棚拍，8K高清真实质感',
  },
  {
    id: 'fridge_magnet',
    label: '立体金属冰箱贴',
    category: '金属冰箱贴 / 徽章',
    promptHint: '博物馆文创店最热销的立体锌合金烤漆鎏金冰箱贴（附精巧可动/流沙细节），干净暖灰石材微距棚拍，清晰金属浮雕质感',
  },
  {
    id: 'silk_scarf_or_bag',
    label: '国风真丝方巾 / 礼袋',
    category: '软文创 · 丝巾/手提袋',
    promptHint: '将文物核心纹样优雅转译到高级桑蚕丝真丝方巾与配套文创帆布手提袋上，自然垂坠褶皱与高级布光静物棚拍',
  },
  {
    id: 'gift_box',
    label: '联名精装礼盒套装',
    category: '配套礼盒包装',
    promptHint: '博物馆联名高端特种纸烫金礼盒包装，半开启状态露出内部定型绒布内托与同源文创主品，顶级商业包装棚拍，严禁乱码文字',
  },
];

export function buildDefaultDnaFromTask(task: DesignTask): ArtifactDnaData {
  const palette =
    task.consistency?.colorPalette?.length > 0
      ? task.consistency.colorPalette
      : [
          { name: '天青釉', hex: '#7EA5A2' },
          { name: '古法赤金', hex: '#C8A35F' },
          { name: '故宫朱砂', hex: '#9E2A22' },
          { name: '宣纸暖白', hex: '#F3EFE6' },
        ];
  const motifs = [
    task.artifactName ? `${task.artifactName.slice(0, 6)}主纹` : '经典核心纹样',
    task.consistency?.motifPlacement?.slice(0, 10) || '传统对称布局',
    task.consistency?.silhouette?.slice(0, 10) || '经典馆藏器型',
    task.dynasty ? `${task.dynasty}工艺神韵` : '东方国风美学',
  ];
  const baseName = (task.artifactName || task.title || '馆藏文物').split('·')[0].trim();
  const baseMat = (task.materials || ['高温陶瓷', '古法鎏金']).join('、');

  return {
    artifactName: task.artifactName || task.title,
    dynasty: task.dynasty || '传世馆藏',
    silhouette: task.consistency?.silhouette || `${baseName}经典器型比例与核心轮廓`,
    culturalStory:
      task.brief ||
      `萃取${task.museum || '博物馆'}馆藏「${baseName}」的经典器型神韵与纹样秩序，以当代生活美学转译为兼具文化厚重感与日常实用性的文创系列。`,
    motifs,
    activeMotifs: motifs.slice(0, 3),
    colorPalette: palette,
    analyzedByAi: false,
    proposals: [
      {
        id: 'p1',
        name: `${baseName.slice(0, 4)} · 雅器主品`,
        category: task.category || '茶具 / 陶瓷摆件',
        material: baseMat,
        hook: '忠实延续馆藏器型神韵与主纹样，适合旗舰礼赠主打款',
        imagePrompt: `严格锚定文物原图「${baseName}」的核心纹样与经典比例，设计高端博物馆联名「${task.category || '文创器物'}」，采用${baseMat}，暖米白天然石材展台自然柔光产品摄影，8K高清微距材质细节，严禁出现任何文字、标签或UI边框`,
      },
      {
        id: 'p2',
        name: `${baseName.slice(0, 4)} · 爆款冰箱贴`,
        category: '金属立体冰箱贴',
        material: '锌合金立体浮雕 + 仿古鎏金 + 矿物烤漆',
        hook: '博物馆文创店人气伴手礼单品，轻巧精致且还原文物精髓',
        imagePrompt: `严格提取文物原图「${baseName}」最具辨识度的主体造型与核心纹样，设计精致的博物馆热销立体金属烤漆鎏金冰箱贴，厚重微浮雕细节与饱满釉彩，浅暖灰石材微距静物商业摄影，严禁任何文字或水印`,
      },
      {
        id: 'p3',
        name: `${baseName.slice(0, 4)} · 掐丝胸针`,
        category: '轻奢配饰 / 胸针耳饰',
        material: '925银镀古法金 + 掐丝珐琅 + 天然珍珠点缀',
        hook: '提炼局部核心纹样做减法穿戴设计，兼具东方高级感与日常百搭',
        imagePrompt: `从文物原图「${baseName}」提炼核心几何与瑞兽纹样，设计极具东方高级感的古法金掐丝珐琅胸针配饰，极简几何重构，置放于米白丝绸与洞石展示台上，柔和珠宝微距棚拍，严禁任何文字或水印`,
      },
      {
        id: 'p4',
        name: `${baseName.slice(0, 4)} · 琉璃香器`,
        category: '桌面香插 / 雅玩镇纸',
        material: '古法脱蜡半透明琉璃 + 黑胡桃木底座',
        hook: '光影通透的新中式书房雅玩，切中年轻白领情绪疗愈与送礼场景',
        imagePrompt: `以文物原图「${baseName}」的经典轮廓为灵感，设计新中式书房桌面半透明渐变琉璃香插摆件，搭配哑光黑胡桃木底座与一缕淡雅轻烟，东方禅意窗影自然柔光商业棚拍，严禁任何文字或水印`,
      },
    ],
  };
}

export function buildInitialCanvasFromTask(task: DesignTask): {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
} {
  const nodes: CanvasNode[] = [];
  const edges: CanvasEdge[] = [];

  const artifactNodeId = 'node-artifact';
  const dnaNodeId = 'node-dna';

  if (task.artifactImage) {
    nodes.push({
      id: artifactNodeId,
      type: 'artifact',
      role: 'artifact',
      title: task.artifactName || '文物原型图',
      badge: `${task.dynasty || '馆藏'} · 文物原图`,
      x: 60,
      y: 80,
      width: 280,
      imageUrl: task.artifactImage,
      pins: [],
    });
  }

  nodes.push({
    id: dnaNodeId,
    type: 'dna',
    role: 'artifact',
    title: '文物基因与创意破题',
    badge: 'AI 创意总监',
    x: 390,
    y: 80,
    width: 340,
    dna: buildDefaultDnaFromTask(task),
  });

  if (task.artifactImage) {
    edges.push({ id: 'e-art-dna', from: artifactNodeId, to: dnaNodeId, label: '基因解构' });
  }

  const authorForImage = (url: string) => {
    const concept = task.concepts?.find((c) => c.image === url);
    return { authorId: concept?.authorId, authorName: concept?.authorName };
  };

  // Hydrate existing lineart
  if (task.lineartImage) {
    nodes.push({
      ...authorForImage(task.lineartImage),
      id: 'node-lineart',
      type: 'image',
      role: 'lineart',
      title: '提取白描线稿',
      badge: '线稿提取',
      x: 60,
      y: 460,
      width: 280,
      imageUrl: task.lineartImage,
      beforeUrl: task.artifactImage,
      pins: [],
    });
    if (task.artifactImage) {
      edges.push({ id: 'e-art-line', from: artifactNodeId, to: 'node-lineart', label: '提线稿' });
    }
  }

  // Hydrate existing concepts cleanly to the right of DNA card
  const seenUrls = new Set<string>([task.artifactImage, task.lineartImage].filter(Boolean));
  let masterNodeId = artifactNodeId;
  let conceptIdx = 0;

  (task.concepts || []).forEach((c) => {
    if (!c.image || seenUrls.has(c.image)) return;
    seenUrls.add(c.image);
    const nid = `node-concept-${c.id}`;
    const isMaster = Boolean(c.isMaster) || conceptIdx === 0;
    if (isMaster) masterNodeId = nid;

    nodes.push({
      id: nid,
      authorId: c.authorId,
      authorName: c.authorName,
      type: 'image',
      role: 'concept',
      title: c.title || `文创方案 #${conceptIdx + 1}`,
      badge: isMaster ? '主基准 ★' : c.styleTag || '创意方案',
      x: 790,
      y: 80 + conceptIdx * 365,
      width: 300,
      imageUrl: c.image,
      beforeUrl: task.artifactImage,
      prompt: c.prompt,
      isMaster,
      pins: [],
    });
    edges.push({
      id: `e-dna-${nid}`,
      from: dnaNodeId,
      to: nid,
      label: isMaster ? '主方案' : '创意发散',
    });
    conceptIdx++;
  });

  // Hydrate multiview & packaging connected to master concept
  let deepenIdx = 0;
  if (task.multiviewImage && !seenUrls.has(task.multiviewImage)) {
    seenUrls.add(task.multiviewImage);
    nodes.push({
      ...authorForImage(task.multiviewImage),
      id: 'node-multiview',
      type: 'image',
      role: 'multiview',
      title: '同源多视角三视图',
      badge: '三视图',
      x: 1160,
      y: 80 + deepenIdx * 365,
      width: 300,
      imageUrl: task.multiviewImage,
      beforeUrl: task.artifactImage,
      pins: [],
    });
    edges.push({ id: 'e-m-mv', from: masterNodeId, to: 'node-multiview', label: '同源三视图' });
    deepenIdx++;
  }
  if (task.packagingImage && !seenUrls.has(task.packagingImage)) {
    seenUrls.add(task.packagingImage);
    nodes.push({
      ...authorForImage(task.packagingImage),
      id: 'node-packaging',
      type: 'image',
      role: 'packaging',
      title: '配套礼盒包装方案',
      badge: '礼盒包装',
      x: 1160,
      y: 80 + deepenIdx * 365,
      width: 300,
      imageUrl: task.packagingImage,
      beforeUrl: task.artifactImage,
      pins: [],
    });
    edges.push({ id: 'e-m-pkg', from: masterNodeId, to: 'node-packaging', label: '配套包装' });
  }

  return { nodes, edges };
}
