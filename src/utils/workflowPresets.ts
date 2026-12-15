import type { DesignStage, DesignTask, ModelId } from '../types';

export type DeepenTabKey =
  | 'inpaint'
  | 'multiview'
  | 'packaging'
  | 'bom'
  | '3d'
  | 'video'
  | 'compare';

export type ConceptTabKey = 'generate' | 'chat' | 'lighting' | 'typography';

export interface CategoryWorkflowPreset {
  key: 'jewelry' | 'packaging' | 'artifact';
  label: string;
  recommendedModel: ModelId;
  recommendedConceptTab: ConceptTabKey;
  recommendedDeepenTab: DeepenTabKey;
  recommendedStartStage: DesignStage;
  tip: string;
}

export function getCategoryWorkflowPreset(category = '', title = ''): CategoryWorkflowPreset {
  const text = `${category} ${title}`;
  if (/饰品|耳饰|胸针|香囊|首饰|项链|发簪|戒指/.test(text)) {
    return {
      key: 'jewelry',
      label: '饰品珠宝专项流程',
      recommendedModel: 'roco',
      recommendedConceptTab: 'generate',
      recommendedDeepenTab: '3d',
      recommendedStartStage: 'concept',
      tip: '已匹配 Roco-AI 饰品引擎，推荐优先使用「概念出图 → 3D 预演 / 材质拆解」',
    };
  }
  if (/礼盒|包装|伴手礼|手提袋|封套|插画/.test(text)) {
    return {
      key: 'packaging',
      label: '礼盒包装专项流程',
      recommendedModel: 'jimeng',
      recommendedConceptTab: 'typography',
      recommendedDeepenTab: 'packaging',
      recommendedStartStage: 'concept',
      tip: '已匹配即梦视觉引擎，推荐优先使用「艺术字排版 / 多图融图 → 包装延伸」',
    };
  }
  return {
    key: 'artifact',
    label: '文创器物全流程',
    recommendedModel: 'liblib',
    recommendedConceptTab: 'generate',
    recommendedDeepenTab: 'multiview',
    recommendedStartStage: 'lineart',
    tip: '已匹配 Liblib 器物引擎，推荐「线稿提取 → 概念生图 → 同源三视图与局部重绘」',
  };
}

export type QuickToolKey =
  | 'lineart'
  | 'typography'
  | 'lighting'
  | 'inpaint'
  | '3d'
  | 'video';

export function createQuickStudioTask(
  userId: string,
  userName: string,
  fallbackImage = '/assets/concept_celadon_a.jpg'
): DesignTask {
  return {
    id: 'quick-studio-draft',
    code: 'QUICK-STUDIO',
    title: '自由创作草稿（免立项）',
    museum: '自由创作',
    artifactName: '自定义素材',
    dynasty: '宋韵',
    authScope: 'enterprise_shared',
    category: '快捷创作',
    materials: ['冷珐琅', '仿古鎏金', '特种纸'],
    constraints: '自由创作模式，满意后可一键归档至任意项目或沉淀至知识库',
    brief: '免建任务直接调用单点创作工具，支持上传任意本地图片即时修线、做艺术字、融图打光、局部重绘、3D 预演与短视频生成。',
    assigneeId: userId,
    dispatchedBy: userName,
    dispatchedAt: '实时草稿',
    dueDate: new Date().toISOString().slice(0, 10),
    priority: '中',
    status: 'in_progress',
    stage: 'concept',
    artifactImage: fallbackImage,
    lineartImage: '/assets/lineart_celadon.jpg',
    concepts: [
      {
        id: 'quick-c-1',
        title: '当前创作画布主图',
        styleTag: '自由创作',
        image: fallbackImage,
        modelId: 'liblib',
        prompt: '博物馆文创产品精品棚拍，温润质感与细腻工艺细节',
        seed: 88421093,
        aspectRatio: '1:1',
        createdAt: '刚刚',
        isMaster: true,
      },
    ],
    consistency: {
      locked: false,
      masterConceptId: 'quick-c-1',
      silhouette: '自由创作主体轮廓',
      motifPlacement: '核心纹样居中展示',
      colorPalette: [
        { name: '龙泉粉青', hex: '#7FA59B' },
        { name: '哑光古金', hex: '#B89352' },
        { name: '宣纸米白', hex: '#F3EFE6' },
      ],
      materialFinish: '半透冷珐琅 + 哑光古金',
      immutableElements: ['保持主体轮廓比例稳定'],
      seedLock: 88421093,
      refWeight: 0.85,
    },
    multiviewImage: '/assets/multiview_celadon.jpg',
    packagingImage: '/assets/packaging_celadon.jpg',
    inpaintBeforeImage: fallbackImage,
    inpaintAfterImage: fallbackImage,
    versions: [],
    baselineLineartHours: 2.0,
    actualLineartHours: 0.3,
    baselineDeepenHours: 4.0,
    actualDeepenHours: 0.8,
  };
}
