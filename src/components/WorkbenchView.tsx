import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Lock,
  Unlock,
  Wand2,
  Download,
  BookMarked,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  Upload,
  Paintbrush,
  Package,
  Grid,
  BookOpen,
  Plus,
  MapPin,
  ExternalLink,
  ShieldCheck,
  RotateCcw,
  Columns2,
  X,
  AlertCircle,
  Loader2,
  Paperclip,
  BookmarkPlus,
  Trash2,
  Pencil,
  Eye,
  Maximize2,
  Sun,
  Type,
  Layers,
  Box,
  Film,
  Star,
  LayoutGrid,
  MessageSquare,
  FileText,
  Eraser,
  MessageCircle,
  Zap,
  Archive,
  Check,
} from 'lucide-react';
import type {
  AIModelConfig,
  ConceptVariant,
  DesignStage,
  DesignTask,
  ElementPin,
  KnowledgeAsset,
  ModelId,
  PermissionScope,
  PilotDesigner,
  RevisionNote,
  StageRoutingRule,
} from '../types';
import { PsAiExportModal } from './PsAiExportModal';
import { ImageLightbox } from './ImageLightbox';
import { StudioSelect } from './StudioSelect';
import { ZoomPanImage } from './ZoomPanImage';
import { WorkbenchModelSwitcher, type ThinkingEffort } from './WorkbenchModelSwitcher';
import {
  ProjectAssetDrawer,
  type HandoffTarget,
  type ProjectAssetItem,
} from './ProjectAssetDrawer';
import { api } from '../api';
import { MultiImageLightingPanel } from './studio/MultiImageLightingPanel';
import { ArtTypographyPanel } from './studio/ArtTypographyPanel';
import { ExplodedBomPanel } from './studio/ExplodedBomPanel';
import { Jewelry3DPreviewPanel } from './studio/Jewelry3DPreviewPanel';
import { ProductVideoPanel } from './studio/ProductVideoPanel';
import { InspirationChatPanel } from './studio/InspirationChatPanel';
import { buildZipBlob, fetchImageAsBytes, triggerBlobDownload } from '../utils/zipBuilder';
import { buildSingleImagePsdBuffer } from '../utils/psdExporter';
import {
  createQuickStudioTask,
  getCategoryWorkflowPreset,
  type QuickToolKey,
} from '../utils/workflowPresets';

interface WorkbenchViewProps {
  tasks: DesignTask[];
  viewMode: 'hub' | 'editor';
  activeTaskId: string;
  activeStage: DesignStage;
  models: AIModelConfig[];
  routingRules?: StageRoutingRule[];
  designers: PilotDesigner[];
  currentUserId?: string;
  currentUserName?: string;
  existingKnowledge: KnowledgeAsset[];
  reusedPromptBanner: { title: string; prompt: string; modelId?: ModelId } | null;
  onClearReusedBanner: () => void;
  onEnterProject: (taskId: string, stage?: DesignStage) => void;
  onBackToHub: () => void;
  onChangeStage: (stage: DesignStage) => void;
  onUpdateTask: (updated: DesignTask) => void;
  onArchiveToKnowledge: (asset: KnowledgeAsset) => void;
  onJumpToKnowledge: () => void;
  onJumpToModels?: () => void;
  onAiCallCompleted?: () => void;
  onNotify: (msg: string) => void;
}

interface GenJob {
  id: string;
  title: string;
  modelName: string;
  status: 'running' | 'success' | 'error';
  progress: number;
  errorMsg?: string;
  retryAction?: () => void;
}

const STAGES: { id: DesignStage; num: string; title: string }[] = [
  { id: 'lineart', num: '01', title: '线稿提取' },
  { id: 'concept', num: '02', title: '概念生成' },
  { id: 'deepen', num: '03', title: '深化出图' },
  { id: 'archive', num: '04', title: '导出与沉淀' },
];

const QUICK_TEMPLATES: { id: string; label: string; model: ModelId; prompt: string }[] = [
  {
    id: 'tpl-magnet',
    label: '金属珐琅冰箱贴',
    model: 'liblib',
    prompt: '宋韵博物馆文创金属冷珐琅冰箱贴，半透明玉质粉青釉面，1.8mm 仿古哑光金描边，多层浮雕纹样，棚拍暖米白纯色底，柔和漫反射光影',
  },
  {
    id: 'tpl-jewelry',
    label: '花丝 3D 饰品',
    model: 'roco',
    prompt: '盛唐古法哑光鎏金镂空花丝耳饰，精雕缠枝纹样，底部悬垂青白玉珠，珠宝微距 3D 渲染，柔和浅暖灰纯色背景',
  },
  {
    id: 'tpl-pack',
    label: '烫金礼盒与艺术字',
    model: 'jimeng',
    prompt: '高端博物馆文创天地盖硬质礼盒，青瓷色压纹特种纸，极简烫金浮雕线稿与中式书法艺术字题签，右下角朱砂小印，米白丝绸内衬',
  },
  {
    id: 'tpl-tea',
    label: '茶具器物灵感初探',
    model: 'doubao',
    prompt: '青绿山水便携旅行功夫茶具套装，高温青白瓷配低饱和度石青石绿手绘山峦，泥金线描云气，暖光桌面陈列摄影',
  },
];

interface InpaintPreset {
  id: string;
  name: string;
  swatch: string;
  cssFilter: string;
  desc: string;
  useGeneratedTarget?: boolean;
}

function getProjectInpaintPresets(task: DesignTask): InpaintPreset[] {
  const txt = `${task.title} ${task.category} ${task.artifactName}`;
  if (/茶具|山水/.test(txt)) {
    return [
      {
        id: 'ruyao',
        name: '汝窑天青金峰釉',
        swatch: '#7EA5A8',
        cssFilter: 'hue-rotate(-14deg) saturate(0.88) brightness(1.08) contrast(1.04)',
        desc: '将茶壶与品茗杯釉面调整为温润汝窑天青釉，保留泥金山峦线条与礼盒结构不变',
        useGeneratedTarget: true,
      },
      {
        id: 'shiqing',
        name: '深石青泥金釉',
        swatch: '#2C596B',
        cssFilter: 'hue-rotate(12deg) saturate(1.18) brightness(0.95) contrast(1.08)',
        desc: '加深矿物石青釉层饱和度，突出泥金山脊勾线与高温瓷光泽',
      },
      {
        id: 'songbai',
        name: '定窑象牙白瓷',
        swatch: '#E5DEC9',
        cssFilter: 'saturate(0.28) brightness(1.14) contrast(1.05)',
        desc: '转为温润定窑象牙白瓷底釉，仅留极细金线勾勒远山轮廓',
      },
      {
        id: 'zhuhe',
        name: '朱砂秋山限定釉',
        swatch: '#A64D3E',
        cssFilter: 'hue-rotate(-155deg) saturate(1.15) brightness(0.96)',
        desc: '将山峦釉彩转为朱砂暖金秋山限定配色，礼盒保持黛蓝不变',
      },
    ];
  }
  if (/饰品|耳饰|香囊|花丝/.test(txt)) {
    return [
      {
        id: 'silver-agate',
        name: '做旧纯银嵌南红',
        swatch: '#B44536',
        cssFilter: 'saturate(0.45) contrast(1.08) brightness(1.02)',
        desc: '球壳改为做旧氧化纯银配局部鎏金高光，底部玉珠替换为温润南红玛瑙珠',
        useGeneratedTarget: true,
      },
      {
        id: 'rose-gold',
        name: '18K 玫瑰古法金',
        swatch: '#C98A74',
        cssFilter: 'hue-rotate(-24deg) saturate(1.16) brightness(1.03)',
        desc: '将黄金色相柔和转为 18K 哑光玫瑰金，保留缠枝葡萄花丝镂空疏密度',
      },
      {
        id: 'enamel-blue',
        name: '点翠烧蓝鎏金',
        swatch: '#2A6382',
        cssFilter: 'hue-rotate(145deg) saturate(1.22) contrast(1.06)',
        desc: '在花丝间隙注入宫廷点翠烧蓝釉彩，保留古法金外框与耳钩结构',
      },
      {
        id: 'jade-green',
        name: '翠绿翡翠吊坠',
        swatch: '#4A8B6F',
        cssFilter: 'hue-rotate(85deg) saturate(1.18) brightness(0.98)',
        desc: '保留古法哑光金镂空球体，将底部吊坠替换为满绿冰种翡翠珠',
      },
    ];
  }
  if (/玉琮|良渚|镇纸/.test(txt)) {
    return [
      {
        id: 'spinach-jade',
        name: '碧玉菠菜绿嵌金',
        swatch: '#2F6B4F',
        cssFilter: 'hue-rotate(55deg) saturate(1.32) brightness(0.92) contrast(1.08)',
        desc: '将青白玉主体替换为通透碧玉菠菜绿，保留 18K 哑光金阴刻神人兽面纹与黄铜包边',
        useGeneratedTarget: true,
      },
      {
        id: 'mutton-fat',
        name: '羊脂暖白玉',
        swatch: '#EBE5D5',
        cssFilter: 'saturate(0.25) brightness(1.12) contrast(1.04)',
        desc: '玉质调亮为温润羊脂暖白玉，微雕神人兽面纹金线更加清晰克制',
      },
      {
        id: 'ink-jade',
        name: '墨玉玄青鎏金',
        swatch: '#303937',
        cssFilter: 'saturate(0.35) brightness(0.76) contrast(1.18)',
        desc: '转为沉稳墨玉玄青质感，增强拉丝黄铜倒角边框的冷暖对比',
      },
      {
        id: 'ancient-ochre',
        name: '古沁黄玉包浆',
        swatch: '#C49A52',
        cssFilter: 'sepia(0.38) saturate(1.15) brightness(0.98)',
        desc: '模拟良渚传世古玉自然黄沁包浆肌理，保留阶梯倒角与书签造型不变',
      },
    ];
  }
  if (/礼盒|包装/.test(txt)) {
    return [
      {
        id: 'song-indigo',
        name: '宋墨靛蓝烫玫瑰金',
        swatch: '#294052',
        cssFilter: 'hue-rotate(28deg) saturate(1.22) brightness(0.88) contrast(1.08)',
        desc: '礼盒特种纸调整为深宋墨靛蓝色，莲瓣线稿改用哑光玫瑰金激凸烫印',
        useGeneratedTarget: true,
      },
      {
        id: 'cinnabar-box',
        name: '宫墙朱砂红礼盒',
        swatch: '#9B3F35',
        cssFilter: 'hue-rotate(-150deg) saturate(1.18) brightness(0.92)',
        desc: '切换为节庆宫墙朱砂红特种纸天地盖，保留米白丝绸内托与印章比例',
      },
      {
        id: 'linen-cream',
        name: '宣纸米白压凹',
        swatch: '#E8E0D0',
        cssFilter: 'saturate(0.22) brightness(1.16) contrast(1.04)',
        desc: '改为极简宣纸米白无墨压凹工艺，仅在右下角保留朱砂小印',
      },
      {
        id: 'celadon-deep',
        name: '深窑青釉烫哑金',
        swatch: '#3A635E',
        cssFilter: 'saturate(1.15) brightness(0.94) contrast(1.06)',
        desc: '加深青瓷压纹特种纸底色，强化烫金莲瓣浮雕线稿对比度',
      },
    ];
  }
  return [
    {
      id: 'yingqing',
      name: '影青霁蓝釉',
      swatch: '#4C7E9E',
      cssFilter: 'hue-rotate(38deg) saturate(1.25) contrast(1.04)',
      desc: '保留 16 瓣仰莲与古金边不变，釉面转为影青霁蓝',
      useGeneratedTarget: true,
    },
    {
      id: 'yuebai',
      name: '官窑月白釉',
      swatch: '#D8DFDE',
      cssFilter: 'saturate(0.32) brightness(1.12) contrast(1.06)',
      desc: '保留浮雕层次，釉面转为温润官窑月白开片',
    },
    {
      id: 'cinnabar',
      name: '宫墙朱砂釉',
      swatch: '#A84A3E',
      cssFilter: 'hue-rotate(-148deg) saturate(1.15) brightness(0.96)',
      desc: '保留原器型与金边结构，切换为故宫朱砂红珐琅',
    },
    {
      id: 'amber',
      name: '鎏金琥珀釉',
      swatch: '#B9873E',
      cssFilter: 'hue-rotate(-105deg) saturate(1.12) brightness(1.02)',
      desc: '保持所有细节锁定，切换为暖金茶珀冷珐琅',
    },
  ];
}

const FAILURE_FIXES = [
  {
    id: 'motif',
    label: '纹样变形',
    actionDesc: '参考图权重 +5%，强化纹样边界约束',
    weightDelta: 0.05,
    extraImmutable: '锁定对称纹样几何节点，禁止边缘简化变形',
  },
  {
    id: 'color',
    label: '釉色偏灰',
    actionDesc: '锁定标准色卡与柔和棚拍漫反射光源',
    weightDelta: 0.02,
    extraImmutable: '严格遵循锁定色卡明度与清透釉面反光',
  },
  {
    id: 'material',
    label: '材质显塑料感',
    actionDesc: '注入冷珐琅微开片与哑光拉丝金属质感词',
    weightDelta: 0.03,
    extraImmutable: '禁用镜面塑料高光，保留哑光拉丝金属与玉质釉层',
  },
  {
    id: 'ratio',
    label: '三视图比例失调',
    actionDesc: '锁定正/侧/背等比投影与外径 68mm 基准',
    weightDelta: 0.05,
    extraImmutable: '三视图严格等比正交投影，厚度与直径比不变',
  },
];

const EXTERNAL_REF_SOURCES = [
  {
    id: 'ext-1',
    title: '龙泉窑青瓷刻莲瓣纹碗（侧仰光高清图录）',
    source: '浙江省博物馆数字典藏 · 馆方授权库',
    internal: true,
    verified: true,
    image: '/assets/artifact_celadon.jpg',
  },
  {
    id: 'ext-2',
    title: '南宋青瓷仰莲瓣纹拓片参考',
    source: '外部学术检索：中国陶瓷纹样图典（需人工核验版权）',
    internal: false,
    verified: false,
    image: '/assets/lineart_celadon.jpg',
  },
  {
    id: 'ext-3',
    title: '盛唐葡萄花鸟纹镂空构图参照',
    source: '陕西历史博物馆授权图库',
    internal: true,
    verified: true,
    image: '/assets/artifact_tang_sachet.jpg',
  },
];

export const WorkbenchView: React.FC<WorkbenchViewProps> = ({
  tasks,
  viewMode,
  activeTaskId,
  activeStage,
  models,
  routingRules = [],
  designers,
  currentUserId,
  currentUserName,
  existingKnowledge,
  reusedPromptBanner,
  onClearReusedBanner,
  onEnterProject,
  onBackToHub,
  onChangeStage,
  onUpdateTask: onUpdateTaskProp,
  onArchiveToKnowledge,
  onJumpToKnowledge,
  onJumpToModels,
  onAiCallCompleted,
  onNotify,
}) => {
  const [quickTask, setQuickTask] = useState<DesignTask | null>(null);
  const [isPackagingZip, setIsPackagingZip] = useState(false);
  const isQuickMode = Boolean(quickTask);

  const task =
    quickTask ??
    tasks.find((t) => t.id === activeTaskId) ??
    tasks[0] ??
    createQuickStudioTask(
      currentUserId || designers[0]?.id || 'd-00',
      currentUserName || designers[0]?.name || '设计师'
    );
  const assignee =
    designers.find((d) => d.id === task.assigneeId) ??
    designers[0] ?? {
      id: 'd-00',
      name: currentUserName || '设计师',
      group: '设计部',
      avatarInitials: '设',
    };
  const onUpdateTask = (updated: DesignTask) => {
    if (quickTask) {
      setQuickTask(updated);
    } else {
      onUpdateTaskProp(updated);
    }
  };
  const workflowPreset = getCategoryWorkflowPreset(task.category, task.title);

  // Stage 01 Lineart & Artifact states
  const [splitPercent, setSplitPercent] = useState(50);
  const [lineartViewMode, setLineartViewMode] = useState<
    'aligned' | 'pins' | 'vector_pair' | 'transparent' | 'touchup'
  >('aligned');
  const [touchupTool, setTouchupTool] = useState<'pen' | 'eraser'>('pen');
  const [touchupSize, setTouchupSize] = useState(5);
  const [touchupUndoCount, setTouchupUndoCount] = useState(0);
  const [touchupRedoCount, setTouchupRedoCount] = useState(0);
  const [touchupCursor, setTouchupCursor] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });
  const [lineartHistory, setLineartHistory] = useState<{ id: string; url: string; label: string }[]>([]);
  const touchupCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const touchupUndoStackRef = useRef<ImageData[]>([]);
  const touchupRedoStackRef = useRef<ImageData[]>([]);
  const touchupLastPtRef = useRef<{ x: number; y: number } | null>(null);
  const touchupDrawingRef = useRef(false);
  const [showProjectBriefDrawer, setShowProjectBriefDrawer] = useState(false);
  const [lineStyle, setLineStyle] = useState<'vector' | 'minimal' | 'detailed'>('vector');
  const [simplifyLevel, setSimplifyLevel] = useState(68);
  const [removeBg, setRemoveBg] = useState(true);
  const [isExtractingLineart, setIsExtractingLineart] = useState(false);
  const [activePinId, setActivePinId] = useState<string | null>(task.elementPins?.[0]?.id ?? null);
  const [addingPinMode, setAddingPinMode] = useState(false);
  const [editingPinId, setEditingPinId] = useState<string | null>(null);
  const [editPinLabel, setEditPinLabel] = useState('');
  const [editPinDetail, setEditPinDetail] = useState('');
  const [showRefSourceModal, setShowRefSourceModal] = useState(false);
  const [showMeetingModal, setShowMeetingModal] = useState(false);
  const [meetingFileUrl, setMeetingFileUrl] = useState<string | null>(null);
  const [verifiedExtIds, setVerifiedExtIds] = useState<Record<string, boolean>>({ 'ext-1': true, 'ext-3': true });

  // Stage 02 Concept states
  const [conceptSubMode, setConceptSubMode] = useState<'generate' | 'lighting' | 'typography' | 'inspiration'>('generate');
  const [selectedModel, setSelectedModel] = useState<ModelId>('liblib');
  const [selectedModelVersion, setSelectedModelVersion] = useState<string>('liblib-lineart-v2');
  const [thinkingEffort, setThinkingEffort] = useState<ThinkingEffort>('Medium');
  const [isAutoRouted, setIsAutoRouted] = useState<boolean>(true);
  const [autoRouteReason, setAutoRouteReason] = useState<string>('线稿提取');
  const [promptText, setPromptText] = useState(
    task.concepts[0]?.prompt ||
      `${task.artifactName}灵感文创，${task.category}，材质：${task.materials.join('、')}，博物馆文创棚拍`
  );
  const [negativePrompt, setNegativePrompt] = useState(
    '低清晰度、杂乱背景、纹样扭曲变形、廉价塑料反光、多余文字水印'
  );
  const [starredConceptIds, setStarredConceptIds] = useState<string[]>(() =>
    task.concepts[0] ? [task.concepts[0].id] : []
  );
  const [onlyStarredConcepts, setOnlyStarredConcepts] = useState(false);
  const [useLineartControl, setUseLineartControl] = useState(true);
  const [useArtifactRef, setUseArtifactRef] = useState(true);
  const [isGeneratingConcept, setIsGeneratingConcept] = useState(false);
  const [isRefiningPrompt, setIsRefiningPrompt] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [showSecurityPolicy, setShowSecurityPolicy] = useState(false);

  // Stage 03 Deepening states
  const [deepenSubTab, setDeepenSubTab] = useState<
    'multiview' | 'inpaint' | 'packaging' | 'bom' | '3d' | 'video' | 'group_compare'
  >('multiview');
  const projectInpaintPresets = getProjectInpaintPresets(task);
  const [selectedGlaze, setSelectedGlaze] = useState(projectInpaintPresets[0].id);
  const [inpaintInstruction, setInpaintInstruction] = useState(projectInpaintPresets[0].desc);
  const [inpaintKeepText, setInpaintKeepText] = useState(
    '16 瓣仰莲浮雕轮廓、仿古哑光金描边与整体外径比例完全锁定不变'
  );
  const [inpaintApplied, setInpaintApplied] = useState(false);
  const [inpaintResultUrl, setInpaintResultUrl] = useState<string>('');
  const [inpaintHistory, setInpaintHistory] = useState<{ id: string; url: string; label: string }[]>([]);
  const [inpaintHistoryIdx, setInpaintHistoryIdx] = useState<number>(-1);
  const [inpaintSplit, setInpaintSplit] = useState(50);
  const [inpaintMaskMode, setInpaintMaskMode] = useState(true);
  const [maskBrushSize, setMaskBrushSize] = useState(32);
  const [maskTool, setMaskTool] = useState<'brush' | 'eraser'>('brush');
  const [maskCursor, setMaskCursor] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });
  const [hasPaintedMask, setHasPaintedMask] = useState(false);
  const [maskUndoCount, setMaskUndoCount] = useState(0);
  const [maskRedoCount, setMaskRedoCount] = useState(0);
  const inpaintMaskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskUndoStackRef = useRef<ImageData[]>([]);
  const maskRedoStackRef = useRef<ImageData[]>([]);
  const maskLastPtRef = useRef<{ x: number; y: number } | null>(null);
  const maskDrawingRef = useRef(false);
  const [isDeepening, setIsDeepening] = useState(false);
  const [pkgBoxType, setPkgBoxType] = useState<'天地盖硬盒' | '抽屉式礼盒' | '翻盖磁吸盒' | '手提礼袋套装'>('天地盖硬盒');
  const [pkgCraft, setPkgCraft] = useState<string>('特种纸烫金 + 浮雕激凸');
  const [pkgModel, setPkgModel] = useState<ModelId>('jimeng');
  const [pkgPrompt, setPkgPrompt] = useState<string>(
    `沿用「${task.artifactName}」主方案色卡与核心矢量纹样，高端博物馆文创天地盖硬盒包装，特种纸烫金 + 浮雕激凸，米白丝绸内衬，极简留白与朱砂小印章，棚拍柔和自然光`
  );
  const [pkgHistory, setPkgHistory] = useState<{ id: string; url: string; label: string }[]>([]);
  const [isGeneratingPkg, setIsGeneratingPkg] = useState(false);

  const [mvLayout, setMvLayout] = useState<'四视角+组件拆解' | '正/侧/背工程三视图' | '材质微距多角度'>('四视角+组件拆解');
  const [mvPrompt, setMvPrompt] = useState<string>(
    `基于主方案（Seed ${task.consistency.seedLock}）生成严格等比例同源四视角（正视、侧视、背视、拆解图），保持全部不可变元素零漂移，纯白底工业棚拍`
  );
  const [mvHistory, setMvHistory] = useState<{ id: string; url: string; label: string }[]>([]);
  const [isGeneratingMv, setIsGeneratingMv] = useState(false);
  const [newImmutable, setNewImmutable] = useState('');
  const [editingImmutableIdx, setEditingImmutableIdx] = useState<number | null>(null);
  const [editingImmutableText, setEditingImmutableText] = useState('');

  // Stage 04 Archive & Revision Notes states
  const [kbTitle, setKbTitle] = useState(`${task.title} · 定稿方案与参数`);
  const [kbPhilosophy, setKbPhilosophy] = useState(
    `提取${task.artifactName}核心纹样与比例，线稿阶段导出 SVG 至 Illustrator 微调，深化阶段锁定产品特征档案生成同源四视角并输出分层 PSD 至 Photoshop 精修。`
  );
  const [kbScope, setKbScope] = useState<PermissionScope>(
    task.authScope === 'project_only' ? 'restricted' : 'enterprise'
  );
  const [kbTags, setKbTags] = useState(`${task.dynasty}, ${task.category.split('/')[0].trim()}, PS/Ai衔接`);
  const [archivedDone, setArchivedDone] = useState(false);
  const [newRevisionText, setNewRevisionText] = useState('');
  const [newRevisionSource, setNewRevisionSource] = useState('博物馆意见');
  const [sampleRound, setSampleRound] = useState<'首次打样' | '二次打样' | '终审样品'>('首次打样');
  const [sampleFeedback, setSampleFeedback] = useState('');
  const [samplePhotoUrl, setSamplePhotoUrl] = useState('');
  const [showVersionDiff, setShowVersionDiff] = useState(false);

  // Real revision notes only (zero fake placeholder notes!)
  const revisionNotes: RevisionNote[] = task.revisionNotes ?? [];
  const saveRevisionNotes = (next: RevisionNote[]) => {
    onUpdateTask({ ...task, revisionNotes: next });
  };

  // Option 1: True cross-step asset handoff & collapsible Project Asset + Real Feedback Drawer
  const [assetDrawerOpen, setAssetDrawerOpen] = useState(false);
  const [assetDrawerTab, setAssetDrawerTab] = useState<'assets' | 'notes'>('assets');
  const [inpaintSourceOverride, setInpaintSourceOverride] = useState<string>('');
  const [pkgArtTypoOverlay, setPkgArtTypoOverlay] = useState<{ title: string; url: string } | null>(null);
  const [videoSourceOverride, setVideoSourceOverride] = useState<string>('');
  const [bomSourceOverride, setBomSourceOverride] = useState<string>('');
  const [multiviewStaleForMaster, setMultiviewStaleForMaster] = useState<boolean>(false);

  // Generation Task Queue (status, error, retry)
  const [jobs, setJobs] = useState<GenJob[]>([]);
  const [queueOpen, setQueueOpen] = useState(false);

  const [exportModal, setExportModal] = useState<'illustrator' | 'photoshop' | 'bundle' | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; title: string; subtitle?: string } | null>(null);

  useEffect(() => {
    const defaultPrompt =
      task.concepts[0]?.prompt ||
      `${task.artifactName}灵感文创，${task.category}，材质：${task.materials.join('、')}，博物馆文创棚拍`;
    const nextPresets = getProjectInpaintPresets(task);
    const defaultInpaintKeep =
      task.consistency.immutableElements[0] || `保持「${task.artifactName}」核心纹样与外轮廓锁定不变`;
    const defaultPkgPrompt = `沿用「${task.artifactName}」主方案色卡与核心矢量纹样，高端博物馆文创${pkgBoxType}包装，${pkgCraft}，米白丝绸内衬，极简留白与朱砂小印章，棚拍柔和自然光`;
    const defaultMvPrompt = `基于主方案（Seed ${task.consistency.seedLock}）生成严格等比例同源${mvLayout}，保持全部不可变元素零漂移，纯白底工业棚拍`;

    // Restore per-project preserved workbench context so switching tabs/stages/projects never loses work!
    let savedCtx: Partial<{
      conceptSubMode: 'generate' | 'lighting' | 'typography' | 'inspiration';
      deepenSubTab: 'multiview' | 'inpaint' | 'packaging' | 'bom' | '3d' | 'video' | 'group_compare';
      promptText: string;
      negativePrompt: string;
      inpaintInstruction: string;
      inpaintKeepText: string;
      mvPrompt: string;
      pkgPrompt: string;
      useLineartControl: boolean;
      useArtifactRef: boolean;
    }> | null = null;
    try {
      const raw = sessionStorage.getItem(`boyun_ctx_${task.id}`);
      if (raw) savedCtx = JSON.parse(raw);
    } catch {
      savedCtx = null;
    }

    setPromptText(savedCtx?.promptText ?? defaultPrompt);
    if (savedCtx?.negativePrompt !== undefined) setNegativePrompt(savedCtx.negativePrompt);
    setConceptSubMode(savedCtx?.conceptSubMode ?? 'generate');
    setDeepenSubTab(savedCtx?.deepenSubTab ?? 'multiview');
    if (savedCtx?.useLineartControl !== undefined) setUseLineartControl(savedCtx.useLineartControl);
    if (savedCtx?.useArtifactRef !== undefined) setUseArtifactRef(savedCtx.useArtifactRef);
    setStarredConceptIds(task.concepts[0] ? [task.concepts[0].id] : []);
    setOnlyStarredConcepts(false);
    setKbTitle(`${task.title} · 定稿方案与参数`);
    setKbPhilosophy(
      `提取${task.artifactName}核心纹样与比例，线稿阶段导出 SVG 至 Illustrator 微调，深化阶段锁定产品特征档案生成同源四视角并输出分层 PSD 至 Photoshop 精修。`
    );
    setKbScope(task.authScope === 'project_only' ? 'restricted' : 'enterprise');
    setSelectedGlaze(nextPresets[0].id);
    setInpaintInstruction(savedCtx?.inpaintInstruction ?? nextPresets[0].desc);
    setInpaintKeepText(savedCtx?.inpaintKeepText ?? defaultInpaintKeep);
    setInpaintResultUrl('');
    setInpaintHistory([]);
    setInpaintSourceOverride('');
    setVideoSourceOverride('');
    setBomSourceOverride('');
    setMultiviewStaleForMaster(false);
    const autoTypo = task.concepts.find((c) => c.styleTag.includes('艺术字'));
    setPkgArtTypoOverlay(autoTypo ? { title: autoTypo.title, url: autoTypo.image } : null);
    setInpaintHistoryIdx(-1);
    setInpaintApplied(false);
    setHasPaintedMask(false);
    setMaskUndoCount(0);
    setMaskRedoCount(0);
    maskUndoStackRef.current = [];
    maskRedoStackRef.current = [];
    setTouchupUndoCount(0);
    setTouchupRedoCount(0);
    touchupUndoStackRef.current = [];
    touchupRedoStackRef.current = [];
    setLineartHistory([]);
    setMvHistory([]);
    setInpaintMaskMode(true);
    setPkgHistory([]);
    setPkgPrompt(savedCtx?.pkgPrompt ?? defaultPkgPrompt);
    setMvPrompt(savedCtx?.mvPrompt ?? defaultMvPrompt);
    setShowVersionDiff(false);
    setArchivedDone(false);
    setMeetingFileUrl(null);
    setCompareIds([]);
    setActivePinId(task.elementPins?.[0]?.id ?? null);
    setEditingPinId(null);
    setEditingImmutableIdx(null);
  }, [task.id]);

  // Continuously persist active project context so switching stages / tabs never drops prompts or sub-tool position
  useEffect(() => {
    if (!task.id) return;
    try {
      sessionStorage.setItem(
        `boyun_ctx_${task.id}`,
        JSON.stringify({
          conceptSubMode,
          deepenSubTab,
          promptText,
          negativePrompt,
          inpaintInstruction,
          inpaintKeepText,
          mvPrompt,
          pkgPrompt,
          useLineartControl,
          useArtifactRef,
        })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [
    task.id,
    conceptSubMode,
    deepenSubTab,
    promptText,
    negativePrompt,
    inpaintInstruction,
    inpaintKeepText,
    mvPrompt,
    pkgPrompt,
    useLineartControl,
    useArtifactRef,
  ]);

  useEffect(() => {
    if (reusedPromptBanner) {
      setPromptText(reusedPromptBanner.prompt);
      if (reusedPromptBanner.modelId) {
        const reusedEngine = models.find((m) => m.id === reusedPromptBanner.modelId);
        if (reusedEngine?.enabled) {
          setSelectedModel(reusedPromptBanner.modelId);
          setSelectedModelVersion(reusedEngine.apiConfig.modelVersion || '');
          setIsAutoRouted(false);
        }
      }
    }
  }, [reusedPromptBanner, models]);

  // Helper: map providerId -> default flagship version for a given task context
  const defaultVersionForProvider = (
    providerId: ModelId,
    intent: 'lineart' | 'image' | 'chat' | 'deepen' | '3d' | 'video'
  ): string => {
    if (providerId === 'liblib') return intent === 'lineart' ? 'liblib-lineart-v2' : 'liblib-flux-pro';
    if (providerId === 'jimeng') return 'doubao-seedream-4-5';
    if (providerId === 'doubao') return intent === 'chat' ? 'doubao-pro' : 'doubao-seed-2-0';
    if (providerId === 'chatgpt') return intent === 'image' ? 'gpt-image-1' : 'gpt-6.3-astra';
    if (providerId === 'roco') return 'roco-jewelry-3d-v2';
    if (providerId === 'gemini') return 'gemini-4-neon';
    if (providerId === 'claude') return 'claude-opus-5-5';
    if (providerId === 'deepseek') return 'deepseek-v4';
    if (providerId === 'flux') return 'flux-2-pro';
    if (providerId === 'kling') return 'kling-2-1';
    if (providerId === 'wanxiang') return 'wanx-2-5';
    return models.find((m) => m.id === providerId)?.apiConfig?.modelVersion || '';
  };

  // Resolve the optimal model automatically based on current stage, sub-tool, category & Model Center routing rules
  const computeRecommendedModel = (): {
    providerId: ModelId;
    modelVersion: string;
    effort: ThinkingEffort;
    reason: string;
  } => {
    const pickFromRule = (ruleId: string, fallbackId: ModelId): ModelId => {
      const rule = routingRules.find((r) => r.id === ruleId);
      const candidates = [rule?.primaryModelId, rule?.fallbackModelId, fallbackId].filter(
        Boolean
      ) as ModelId[];
      for (const cid of candidates) {
        const found = models.find((m) => m.id === cid);
        if (!found || found.enabled) return cid;
      }
      return models.find((m) => m.enabled)?.id || fallbackId;
    };

    if (activeStage === 'lineart') {
      const pid = pickFromRule('lineart', 'liblib');
      return {
        providerId: pid,
        modelVersion: defaultVersionForProvider(pid, 'lineart'),
        effort: 'Medium',
        reason: '线稿提取',
      };
    }

    if (activeStage === 'concept') {
      if (conceptSubMode === 'inspiration') {
        const pid = pickFromRule('prompt', 'chatgpt');
        return {
          providerId: pid,
          modelVersion: defaultVersionForProvider(pid, 'chat'),
          effort: 'High',
          reason: '灵感对话与提示词',
        };
      }
      if (conceptSubMode === 'lighting') {
        const pid = pickFromRule('deepen', 'liblib');
        return {
          providerId: pid,
          modelVersion: defaultVersionForProvider(pid, 'deepen'),
          effort: 'High',
          reason: '多图融图打光',
        };
      }
      if (conceptSubMode === 'typography') {
        const pid = pickFromRule('concept', 'jimeng');
        return {
          providerId: pid,
          modelVersion: defaultVersionForProvider(pid, 'image'),
          effort: 'High',
          reason: '国风艺术字生成',
        };
      }
      // Main concept image generation
      if (task.category.includes('饰品')) {
        const pid = pickFromRule('jewelry', 'roco');
        return {
          providerId: pid,
          modelVersion: defaultVersionForProvider(pid, '3d'),
          effort: 'High',
          reason: '饰品概念生图',
        };
      }
      const pid = pickFromRule('concept', 'jimeng');
      return {
        providerId: pid,
        modelVersion: defaultVersionForProvider(pid, 'image'),
        effort: 'High',
        reason: '概念生图',
      };
    }

    if (activeStage === 'deepen') {
      if (deepenSubTab === '3d') {
        const pid = pickFromRule('jewelry', 'roco');
        return {
          providerId: pid,
          modelVersion: defaultVersionForProvider(pid, '3d'),
          effort: 'High',
          reason: '3D 建模预演',
        };
      }
      if (deepenSubTab === 'video') {
        return {
          providerId: 'kling',
          modelVersion: 'kling-2-1',
          effort: 'High',
          reason: '动态视频展示',
        };
      }
      if (deepenSubTab === 'packaging') {
        const pid = pickFromRule('concept', 'jimeng');
        return {
          providerId: pid,
          modelVersion: defaultVersionForProvider(pid, 'image'),
          effort: 'High',
          reason: '包装礼盒延伸',
        };
      }
      if (deepenSubTab === 'bom') {
        const pid = pickFromRule('prompt', 'chatgpt');
        return {
          providerId: pid,
          modelVersion: defaultVersionForProvider(pid, 'chat'),
          effort: 'Medium',
          reason: '工艺与部件清单',
        };
      }
      const pid = pickFromRule('deepen', 'liblib');
      return {
        providerId: pid,
        modelVersion: defaultVersionForProvider(pid, 'deepen'),
        effort: 'High',
        reason: deepenSubTab === 'inpaint' ? '局部重绘' : '多视角套图',
      };
    }

    // Stage 04: Archive & Export
    const pid = pickFromRule('prompt', 'chatgpt');
    return {
      providerId: pid,
      modelVersion: defaultVersionForProvider(pid, 'chat'),
      effort: 'Medium',
      reason: '定稿说明与沉淀',
    };
  };

  // Automatically follow the stage/sub-tool routing rules whenever moving to a new step or tool!
  useEffect(() => {
    const rec = computeRecommendedModel();
    setSelectedModel(rec.providerId);
    setSelectedModelVersion(rec.modelVersion);
    setThinkingEffort(rec.effort);
    setAutoRouteReason(rec.reason);
    setIsAutoRouted(true);
    if (activeStage === 'deepen' && deepenSubTab === 'packaging') {
      setPkgModel(rec.providerId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStage, conceptSubMode, deepenSubTab, task.id, routingRules]);

  useEffect(() => {
    const cur = models.find((m) => m.id === selectedModel);
    // Only fall back if an explicitly registered provider was disabled (preserve Frontier picks like Gemini/Claude/Kling!)
    if (cur && !cur.enabled) {
      const firstEnabled = models.find((m) => m.enabled);
      if (firstEnabled) {
        setSelectedModel(firstEnabled.id);
        setSelectedModelVersion(firstEnabled.apiConfig.modelVersion || '');
      }
    }
  }, [models, selectedModel]);

  const masterConcept =
    task.concepts.find((c) => c.id === task.consistency.masterConceptId) ||
    task.concepts.find((c) => c.isMaster) ||
    task.concepts[0];

  const activeGlazeObj =
    projectInpaintPresets.find((g) => g.id === selectedGlaze) ?? projectInpaintPresets[0];

  const pins: ElementPin[] =
    task.elementPins !== undefined
      ? task.elementPins
      : [
          {
            id: `default-pin-${task.id}`,
            x: 48,
            y: 48,
            label: '核心纹样主体',
            detail: `提取 ${task.artifactName} 主体比例与装饰纹样，保持结构对称性。`,
          },
        ];

  // Helper to push & run a job in the visible Task Queue
  const enqueueJob = (title: string, modelName: string, onSuccess: () => void, simulateFailOnce = false) => {
    const id = `job-${Date.now()}`;
    setQueueOpen(true);
    setJobs((prev) => [
      { id, title, modelName, status: 'running', progress: 35 },
      ...prev.slice(0, 4),
    ]);

    setTimeout(() => {
      setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, progress: 78 } : j)));
    }, 350);

    setTimeout(() => {
      if (simulateFailOnce) {
        setJobs((prev) =>
          prev.map((j) =>
            j.id === id
              ? {
                  ...j,
                  status: 'error',
                  progress: 100,
                  errorMsg: `${modelName} 算力节点响应超时（504），支持一键重试`,
                  retryAction: () => enqueueJob(title, modelName, onSuccess, false),
                }
              : j
          )
        );
        onNotify(`${modelName} 节点暂时超时，可在右下角任务队列一键重试`);
      } else {
        setJobs((prev) =>
          prev.map((j) =>
            j.id === id
              ? {
                  ...j,
                  status: 'success',
                  progress: 100,
                  retryAction: () => enqueueJob(title, modelName, onSuccess, false),
                }
              : j
          )
        );
        onSuccess();
      }
    }, 800);
  };

  const uploadAssetFile = async (file: File): Promise<string> => {
    try {
      const res = await api.uploadFile(file);
      return res.url;
    } catch {
      return URL.createObjectURL(file);
    }
  };

  const handleExtractLineart = async () => {
    setIsExtractingLineart(true);
    try {
      // Real Canvas Sobel edge extraction on the project's actual uploaded artifact image
      let localLineartDataUrl: string | undefined;
      if (task.artifactImage) {
        try {
          const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.crossOrigin = 'anonymous';
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error('load failed'));
            el.src = task.artifactImage;
          });
          const size = 960;
          const srcCanvas = document.createElement('canvas');
          srcCanvas.width = size;
          srcCanvas.height = size;
          const sctx = srcCanvas.getContext('2d')!;
          sctx.fillStyle = '#FFFFFF';
          sctx.fillRect(0, 0, size, size);
          const sc = Math.min(size / img.naturalWidth, size / img.naturalHeight);
          const dw = img.naturalWidth * sc;
          const dh = img.naturalHeight * sc;
          sctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);

          const srcData = sctx.getImageData(0, 0, size, size);
          const gray = new Float32Array(size * size);
          for (let i = 0; i < size * size; i++) {
            const p = i * 4;
            gray[i] = 0.299 * srcData.data[p] + 0.587 * srcData.data[p + 1] + 0.114 * srcData.data[p + 2];
          }
          const outData = sctx.createImageData(size, size);
          const threshold =
            lineStyle === 'minimal'
              ? 42 + simplifyLevel * 0.45
              : lineStyle === 'detailed'
                ? 18 + simplifyLevel * 0.22
                : 28 + simplifyLevel * 0.32;
          const gain = lineStyle === 'minimal' ? 2.4 : lineStyle === 'detailed' ? 1.9 : 2.1;

          for (let y = 1; y < size - 1; y++) {
            for (let x = 1; x < size - 1; x++) {
              const idx = y * size + x;
              const gx =
                -gray[idx - size - 1] +
                gray[idx - size + 1] -
                2 * gray[idx - 1] +
                2 * gray[idx + 1] -
                gray[idx + size - 1] +
                gray[idx + size + 1];
              const gy =
                -gray[idx - size - 1] -
                2 * gray[idx - size] -
                gray[idx - size + 1] +
                gray[idx + size - 1] +
                2 * gray[idx + size] +
                gray[idx + size + 1];
              const mag = Math.sqrt(gx * gx + gy * gy) * 0.35;
              const ink = mag > threshold ? Math.max(24, Math.min(255, 255 - (mag - threshold) * gain)) : 255;
              const p = idx * 4;
              outData.data[p] = ink;
              outData.data[p + 1] = ink;
              outData.data[p + 2] = ink;
              outData.data[p + 3] = 255;
            }
          }
          sctx.putImageData(outData, 0, 0);
          localLineartDataUrl = srcCanvas.toDataURL('image/png');
        } catch {
          // fallback to server handling
        }
      }

      if (isQuickMode && localLineartDataUrl) {
        if (task.lineartImage) {
          setLineartHistory((prev) => [
            { id: `la-${Date.now()}`, url: task.lineartImage, label: `提取前版本 #${prev.length + 1}` },
            ...prev,
          ]);
        }
        onUpdateTask({ ...task, lineartImage: localLineartDataUrl });
        onNotify(`已完成实时矢量轮廓线稿提取（简化 ${simplifyLevel}%）`);
        return;
      }

      const prevLineart = task.lineartImage;
      const res = await api.aiLineart({
        taskId: task.id,
        style: lineStyle,
        denoise: simplifyLevel,
        localLineartDataUrl,
      });
      if (prevLineart) {
        setLineartHistory((prev) => [
          { id: `la-${Date.now()}`, url: prevLineart, label: `提取前版本 #${prev.length + 1}` },
          ...prev,
        ]);
      }
      if (res.task) onUpdateTask(res.task);
      onAiCallCompleted?.();
      onNotify(`已完成真实轮廓线稿提取并写入数据库（去背景${removeBg ? '已开启' : '关闭'} · 简化 ${simplifyLevel}% · ${res.latencyMs}ms）`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '线稿提取失败');
    } finally {
      setIsExtractingLineart(false);
    }
  };

  const handleAdvanceToConceptWithSync = () => {
    // Pipeline continuity: automatically carry Stage 01 element annotations into consistency immutable elements
    const pinSummaries = (task.elementPins || []).map((p) => `${p.label}：${p.detail.slice(0, 34)}`);
    const existing = new Set(task.consistency.immutableElements);
    const additions = pinSummaries.filter(
      (s) => !Array.from(existing).some((e) => e.includes(s.split('：')[0]))
    );
    if (additions.length > 0) {
      onUpdateTask({
        ...task,
        consistency: {
          ...task.consistency,
          immutableElements: [...task.consistency.immutableElements, ...additions],
        },
      });
      onNotify(`已自动将 ${additions.length} 条文物标注同步至产品特征档案与生图参考`);
    }
    onChangeStage('concept');
  };

  const handleSyncInpaintAsMaster = () => {
    const latestUrl = inpaintResultUrl || task.inpaintAfterImage;
    if (!latestUrl) return;
    const newMasterId = `c-inp-${Date.now()}`;
    const newVariant: ConceptVariant = {
      id: newMasterId,
      title: `局部重绘定稿 · ${activeGlazeObj?.name || '精修版'}`,
      styleTag: '局部重绘定稿',
      image: latestUrl,
      modelId: 'liblib',
      prompt: `${inpaintInstruction}（保持：${inpaintKeepText}）`,
      seed: task.consistency.seedLock,
      aspectRatio: '1:1',
      createdAt: '刚刚',
      isMaster: true,
      notes: '由阶段 03 局部重绘同步为当前最新主方案，已联动后续三视图、材质拆分与展示视频。',
    };
    const updatedConcepts = [
      newVariant,
      ...task.concepts.map((c) => ({ ...c, isMaster: false })),
    ];
    const snap = {
      id: `v-sync-${Date.now()}`,
      version: `v2.${task.versions.length + 1}`,
      stage: 'deepen' as DesignStage,
      title: '局部重绘结果同步为最新主方案',
      image: latestUrl,
      modelId: 'liblib' as ModelId,
      author: assignee.name,
      timestamp: '刚刚',
      note: '已设为项目最新主方案，三视图、材质拆解与展示视频主图已同步更新。',
    };
    onUpdateTask({
      ...task,
      concepts: updatedConcepts,
      inpaintBeforeImage: latestUrl,
      inpaintAfterImage: latestUrl,
      consistency: {
        ...task.consistency,
        locked: true,
        masterConceptId: newMasterId,
      },
      versions: [snap, ...task.versions],
    });
    onNotify('已将局部重绘结果同步为最新主方案，材质拆解 / 展示视频 / 阶段 04 已联动更新');
  };

  const handleLaunchQuickTool = (tool: QuickToolKey) => {
    const defaultImg = tasks[0]?.concepts?.[0]?.image || tasks[0]?.artifactImage || '/assets/concept_celadon_a.jpg';
    const draft = createQuickStudioTask(
      currentUserId || designers[0]?.id || 'd-00',
      currentUserName || designers[0]?.name || '设计师',
      defaultImg
    );
    setQuickTask(draft);
    if (tool === 'lineart') {
      onChangeStage('lineart');
      setLineartViewMode('touchup');
    } else if (tool === 'typography') {
      onChangeStage('concept');
      setConceptSubMode('typography');
    } else if (tool === 'lighting') {
      onChangeStage('concept');
      setConceptSubMode('lighting');
    } else if (tool === 'inpaint') {
      onChangeStage('deepen');
      setDeepenSubTab('inpaint');
      setInpaintMaskMode(true);
    } else if (tool === '3d') {
      onChangeStage('deepen');
      setDeepenSubTab('3d');
    } else if (tool === 'video') {
      onChangeStage('deepen');
      setDeepenSubTab('video');
    }
    onNotify('已进入自由创作模式（免立项），可直接上传图片创作并随时归档到任意项目');
  };

  const handleArchiveQuickToProject = (targetTaskId: string) => {
    const target = tasks.find((t) => t.id === targetTaskId);
    if (!target || !quickTask) return;
    const latestImg =
      quickTask.concepts[0]?.image || quickTask.inpaintAfterImage || quickTask.artifactImage;
    const variant: ConceptVariant = {
      id: `c-quick-${Date.now()}`,
      title: `快捷工作台导入 · ${activeStage === 'deepen' ? deepenSubTab : conceptSubMode}`,
      styleTag: '快捷创作导入',
      image: latestImg,
      modelId: selectedModel,
      prompt: promptText || quickTask.concepts[0]?.prompt || '快捷创作成果',
      seed: Math.floor(10000000 + Math.random() * 89999999),
      aspectRatio: '1:1',
      createdAt: '刚刚',
      notes: '由自由创作快捷工作台一键归档并入当前项目。',
    };
    onUpdateTaskProp({
      ...target,
      concepts: [variant, ...target.concepts],
    });
    setQuickTask(null);
    onEnterProject(target.id, 'concept');
    onNotify(`已将自由创作成果归档至项目「${target.title}」`);
  };

  const handleDownloadFullZip = async () => {
    setIsPackagingZip(true);
    try {
      const entries: { name: string; data: Uint8Array | string }[] = [];
      const specMd = [
        `# ${task.title}`,
        ``,
        `- **项目编号**：${task.code}`,
        `- **合作博物馆**：${task.museum}`,
        `- **文物原型**：${task.artifactName}（${task.dynasty}）`,
        `- **文创品类**：${task.category}`,
        `- **材质与工艺**：${task.materials.join('、')}`,
        `- **尺寸与交付要求**：${task.constraints}`,
        `- **负责设计师**：${assignee.name}（${assignee.group}）`,
        `- **锁定种子**：Seed ${task.consistency.seedLock}（参考权重 ${Math.round(task.consistency.refWeight * 100)}%）`,
        ``,
        `## 一、设计理念与方向说明`,
        task.brief,
        ``,
        `## 二、锁定标准色卡`,
        ...task.consistency.colorPalette.map((c) => `- ${c.name}：\`${c.hex}\``),
        ``,
        `## 三、产品不可变特征约束`,
        ...task.consistency.immutableElements.map((el, i) => `${i + 1}. ${el}`),
        ``,
        `## 四、修改留痕记录`,
        ...(revisionNotes.length > 0
          ? revisionNotes.map(
              (r) => `- [${r.resolved ? '已完成' : '待处理'}] (${r.source} · ${r.versionRef}) ${r.content}`
            )
          : ['- 暂无修改意见记录']),
        ``,
        `## 五、概念提示词与版本记录`,
        ...task.concepts.map(
          (c, i) => `${i + 1}. **${c.title}**${c.isMaster ? '（主方案）' : ''} · ${c.modelId} · Seed ${c.seed}\n   - 提示词：${c.prompt}`
        ),
      ].join('\n');

      entries.push({ name: '00_项目交付说明与工艺清单.md', data: specMd });
      entries.push({
        name: 'project_manifest.json',
        data: JSON.stringify(
          {
            code: task.code,
            title: task.title,
            museum: task.museum,
            artifactName: task.artifactName,
            dynasty: task.dynasty,
            category: task.category,
            materials: task.materials,
            constraints: task.constraints,
            assignee: { name: assignee.name, group: assignee.group },
            consistency: task.consistency,
            exportedAt: new Date().toISOString(),
          },
          null,
          2
        ),
      });

      const imageTasks: { name: string; url?: string }[] = [
        { name: '01_提取线稿.png', url: task.lineartImage },
        { name: '02_定稿主方案.png', url: masterConcept?.image || task.concepts[0]?.image },
        { name: '03_局部重绘定稿.png', url: inpaintResultUrl || task.inpaintAfterImage },
        { name: '04_同源三视图.png', url: task.multiviewImage },
        { name: '05_包装延伸图.png', url: task.packagingImage },
        { name: '06_文物原型参考图.png', url: task.artifactImage },
      ];

      for (const item of imageTasks) {
        if (!item.url) continue;
        const bytes = await fetchImageAsBytes(item.url);
        if (bytes && bytes.length > 0) {
          entries.push({ name: item.name, data: bytes });
        }
      }

      // Generate clean, standalone multi-layer .PSD files (one per image, zero cross-image stacking!)
      const psdTargets: { filename: string; title: string; url?: string; isLineart?: boolean }[] = [
        { filename: 'PSD独立分层稿/01_透明抠底线稿.psd', title: '透明抠底线稿', url: task.lineartImage, isLineart: true },
        { filename: 'PSD独立分层稿/02_定稿主方案.psd', title: '定稿主方案', url: masterConcept?.image || task.concepts[0]?.image },
        { filename: 'PSD独立分层稿/03_局部重绘定稿.psd', title: '局部重绘定稿', url: inpaintResultUrl || task.inpaintAfterImage },
        { filename: 'PSD独立分层稿/04_同源四视角.psd', title: '同源四视角', url: task.multiviewImage },
        { filename: 'PSD独立分层稿/05_包装延伸图.psd', title: '包装延伸图', url: task.packagingImage },
        { filename: 'PSD独立分层稿/06_文物原型参考.psd', title: '文物原型参考', url: task.artifactImage },
      ];
      let psdCount = 0;
      for (const item of psdTargets) {
        if (!item.url) continue;
        try {
          const psdRes = await buildSingleImagePsdBuffer({
            imageSrc: item.url,
            layerTitle: item.title,
            projectTitle: task.title,
            task,
            sizePx: 1536,
            dpi: 300,
            isLineart: item.isLineart,
            includeAnnotation: true,
          });
          entries.push({
            name: item.filename,
            data: new Uint8Array(psdRes.buffer),
          });
          psdCount += 1;
        } catch {
          // keep zip export resilient per sheet
        }
      }

      const zipBlob = buildZipBlob(entries);
      triggerBlobDownload(zipBlob, `${task.code}_${task.title.slice(0, 14)}_全套交付件.zip`);
      onNotify(`已打包全套交付件 .ZIP（共 ${entries.length} 个文件，含 ${psdCount} 份一图一档独立分层 .PSD、高清原图与说明文档）`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '打包交付件失败');
    } finally {
      setIsPackagingZip(false);
    }
  };

  const handleAddPinOnClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!addingPinMode) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    const newPin: ElementPin = {
      id: `pin-${Date.now()}`,
      x: Math.max(8, Math.min(92, x)),
      y: Math.max(8, Math.min(92, y)),
      label: `纹样特征 #${pins.length + 1}`,
      detail: '请填写该部位的纹样特征或工艺要求',
    };
    onUpdateTask({ ...task, elementPins: [...pins, newPin] });
    setActivePinId(newPin.id);
    setEditingPinId(newPin.id);
    setEditPinLabel(newPin.label);
    setEditPinDetail(newPin.detail);
    setAddingPinMode(false);
    onNotify('已添加标注点，请在右侧完善名称与说明');
  };

  const handleStartEditPin = (pin: ElementPin) => {
    setActivePinId(pin.id);
    setEditingPinId(pin.id);
    setEditPinLabel(pin.label);
    setEditPinDetail(pin.detail);
  };

  const handleSavePinEdit = (pinId: string) => {
    const updatedPins = pins.map((p) =>
      p.id === pinId
        ? {
            ...p,
            label: editPinLabel.trim() || p.label,
            detail: editPinDetail.trim() || p.detail,
          }
        : p
    );
    onUpdateTask({ ...task, elementPins: updatedPins });
    setEditingPinId(null);
    onNotify('已更新元素标注');
  };

  const handleDeletePin = (pinId: string) => {
    const nextPins = pins.filter((p) => p.id !== pinId);
    onUpdateTask({ ...task, elementPins: nextPins });
    if (activePinId === pinId) {
      setActivePinId(nextPins[0]?.id ?? null);
    }
    if (editingPinId === pinId) {
      setEditingPinId(null);
    }
    onNotify('已删除该元素标注');
  };

  const handleDeleteConcept = (conceptId: string) => {
    if (task.concepts.length <= 1) {
      onNotify('至少需保留一个概念方案');
      return;
    }
    const nextConcepts = task.concepts.filter((c) => c.id !== conceptId);
    const wasMaster = task.consistency.masterConceptId === conceptId;
    if (wasMaster && nextConcepts[0]) {
      nextConcepts[0] = { ...nextConcepts[0], isMaster: true };
    }
    setCompareIds((prev) => prev.filter((id) => id !== conceptId));
    onUpdateTask({
      ...task,
      concepts: nextConcepts,
      consistency: wasMaster
        ? { ...task.consistency, masterConceptId: nextConcepts[0]?.id ?? '' }
        : task.consistency,
    });
    onNotify('已删除该概念方案');
  };

  const handleChatGPTRefine = async () => {
    setIsRefiningPrompt(true);
    try {
      const res = await api.aiChat({
        taskId: task.id,
        taskTitle: task.title,
        museum: task.museum,
        artifactName: task.artifactName,
        dynasty: task.dynasty,
        category: task.category,
        modelId: 'chatgpt',
        messages: [
          {
            role: 'user',
            content: `请帮我把下面这条文创设计提示词润色为更专业的高清棚拍出图提示词：${promptText}`,
          },
        ],
      });
      const promptMatch = /提示词[：:]\s*([^\n]+)/.exec(res.reply);
      if (promptMatch?.[1]) {
        setPromptText(promptMatch[1].trim());
      } else {
        setPromptText((prev) =>
          prev.includes('柔和漫反射')
            ? prev
            : `${prev}；凸显${task.dynasty}器物端庄气韵，表面细腻釉面玉质感与柔和漫反射高光，微距棚拍构图`
        );
      }
      onAiCallCompleted?.();
      onNotify(
        `提示词已润色（${res.executionMode === 'live' ? 'ChatGPT 云端实时' : '本地文创策略引擎'} · ${res.latencyMs}ms）`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '提示词润色失败');
    } finally {
      setIsRefiningPrompt(false);
    }
  };

  const handleGenerateConcept = async () => {
    setIsGeneratingConcept(true);
    const modelInfo = models.find((m) => m.id === selectedModel);
    const jobId = `job-${Date.now()}`;
    setJobs((prev) => [
      { id: jobId, title: `生成概念方案 · ${task.title.slice(0, 8)}`, modelName: modelInfo?.shortName ?? 'Liblib', status: 'running', progress: 42 },
      ...prev.slice(0, 5),
    ]);
    try {
      const pool = [
        '/assets/concept_celadon_a.jpg',
        '/assets/concept_celadon_b.jpg',
        '/assets/concept_celadon_inpaint.jpg',
        '/assets/packaging_celadon.jpg',
      ];
      const fallbackImg = task.category.includes('饰品')
        ? '/assets/jewelry_tang_sachet.jpg'
        : pool[task.concepts.length % pool.length];

      const res = await api.aiGenerate({
        taskId: task.id,
        modelId: selectedModel,
        modelVersion: selectedModelVersion || undefined,
        prompt: promptText,
        negativePrompt,
        aspectRatio: '1:1',
        styleTag: useLineartControl ? '线稿约束' : '自由创意',
        fallbackImage: fallbackImg,
      });
      if (res.task) {
        onUpdateTask({ ...res.task, stage: 'concept', status: 'in_progress' });
      }
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, status: 'success', progress: 100 } : j))
      );
      onAiCallCompleted?.();
      onNotify(`${res.notice}（Seed ${res.variant.seed} · ${res.latencyMs}ms）`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '概念生图失败';
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, status: 'error', progress: 100, errorMsg: msg } : j))
      );
      onNotify(msg);
    } finally {
      setIsGeneratingConcept(false);
    }
  };

  const handleSelectMaster = (concept: ConceptVariant) => {
    const masterSnap = {
      id: `v-master-${Date.now()}`,
      version: `v2.${(task.versions?.length || 0) + 1}`,
      stage: 'concept' as DesignStage,
      title: `锁定主方案 · ${concept.title}`,
      image: concept.image,
      modelId: concept.modelId,
      author: currentUserName || assignee.name,
      timestamp: '刚刚',
      note: `锁定 Seed ${concept.seed}，已自动同步至 03 深化出图（三视图 / 局部重绘 / 包装延伸）上下文`,
    };
    if (concept.prompt) setPromptText(concept.prompt);
    setMvPrompt(
      `基于主方案「${concept.title}」（Seed ${concept.seed}）生成严格等比例同源${mvLayout}，延续「${(concept.prompt || task.artifactName).slice(0, 64)}」，保持全部不可变元素零漂移，纯白底工业棚拍`
    );
    setPkgPrompt(
      `沿用主方案「${concept.title}」色卡与核心矢量纹样，高端博物馆文创${pkgBoxType}包装，${pkgCraft}，米白丝绸内衬，极简留白与朱砂小印章，棚拍柔和自然光`
    );
    setInpaintResultUrl('');
    setInpaintApplied(false);
    const switchedToDifferentMaster = task.consistency.masterConceptId !== concept.id;
    setMultiviewStaleForMaster(switchedToDifferentMaster);
    onUpdateTask({
      ...task,
      stage: 'deepen',
      concepts: task.concepts.map((c) => ({ ...c, isMaster: c.id === concept.id })),
      versions: [masterSnap, ...(task.versions || [])],
      consistency: {
        ...task.consistency,
        locked: true,
        masterConceptId: concept.id,
        seedLock: concept.seed,
      },
    });
    onChangeStage('deepen');
    onNotify(`已锁定主方案「${concept.title}」，特征种子与提示词已自动带入深化出图`);
  };

  const handleQuickArchiveConcept = (c: ConceptVariant) => {
    const modelName = models.find((m) => m.id === c.modelId)?.shortName ?? 'Liblib';
    onArchiveToKnowledge({
      id: `kb-c-${Date.now()}`,
      type: 'case',
      title: `${task.title.split('·')[0].trim()} · ${c.title}`,
      museum: task.museum,
      dynasty: task.dynasty,
      category: task.category,
      tags: [task.dynasty, c.styleTag, modelName],
      image: c.image,
      referenceImage: task.artifactImage,
      prompt: c.prompt,
      modelId: c.modelId,
      paramsSummary: `${modelName} · Seed ${c.seed} · ${c.aspectRatio}`,
      designPhilosophy: c.notes || `由 ${assignee.name} 从概念方案池一键收藏入库，保留完整提示词与种子参数供团队复用。`,
      author: assignee.name,
      department: assignee.group,
      scope: task.authScope === 'project_only' ? 'restricted' : 'enterprise',
      createdAt: '刚刚',
      reuseCount: 0,
    });
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const handleApplyFailureFix = (fix: (typeof FAILURE_FIXES)[number]) => {
    const nextWeight = Math.min(0.95, Number((task.consistency.refWeight + fix.weightDelta).toFixed(2)));
    const exists = task.consistency.immutableElements.includes(fix.extraImmutable);
    onUpdateTask({
      ...task,
      consistency: {
        ...task.consistency,
        locked: true,
        refWeight: nextWeight,
        immutableElements: exists
          ? task.consistency.immutableElements
          : [...task.consistency.immutableElements, fix.extraImmutable],
      },
    });
    onNotify(`已针对「${fix.label}」自动纠偏：特征权重调至 ${Math.round(nextWeight * 100)}% 并追加约束`);
  };

  // Build a pixel-accurate masked composite on an offscreen Canvas so ONLY painted areas are modified!
  const buildMaskedInpaintComposite = async (
    baseSrc: string,
    maskCanvas: HTMLCanvasElement | null,
    useMask: boolean
  ): Promise<{ compositeDataUrl: string; maskDataUrl: string }> => {
    const size = 1024;
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('无法加载基础方案图片'));
      el.src = baseSrc;
    });

    // Cover-crop base image to square 1024x1024 matching the preview viewport
    const sMin = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - sMin) / 2;
    const sy = (img.naturalHeight - sMin) / 2;

    const out = document.createElement('canvas');
    out.width = size;
    out.height = size;
    const octx = out.getContext('2d')!;
    octx.drawImage(img, sx, sy, sMin, sMin, 0, 0, size, size);

    // Build modified glaze/material layer (prefer real generated inpaint target image when available!)
    const mod = document.createElement('canvas');
    mod.width = size;
    mod.height = size;
    const mctx = mod.getContext('2d')!;
    let usedRealTarget = false;
    if (
      activeGlazeObj.useGeneratedTarget &&
      task.inpaintAfterImage &&
      task.inpaintAfterImage !== baseSrc
    ) {
      try {
        const targetImg = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.crossOrigin = 'anonymous';
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('target load failed'));
          el.src = task.inpaintAfterImage;
        });
        const tMin = Math.min(targetImg.naturalWidth, targetImg.naturalHeight);
        const tsx = (targetImg.naturalWidth - tMin) / 2;
        const tsy = (targetImg.naturalHeight - tMin) / 2;
        mctx.drawImage(targetImg, tsx, tsy, tMin, tMin, 0, 0, size, size);
        usedRealTarget = true;
      } catch {
        usedRealTarget = false;
      }
    }
    if (!usedRealTarget) {
      mctx.filter = activeGlazeObj.cssFilter;
      mctx.drawImage(img, sx, sy, sMin, sMin, 0, 0, size, size);
      mctx.filter = 'none';
      // Subtle glaze pigment infusion
      mctx.globalCompositeOperation = 'color';
      mctx.fillStyle = `${activeGlazeObj.swatch}66`;
      mctx.fillRect(0, 0, size, size);
      mctx.globalCompositeOperation = 'source-over';
    }

    let maskDataUrl = '';
    if (useMask && maskCanvas) {
      // Export clean high-res feathered mask PNG
      const maskScaled = document.createElement('canvas');
      maskScaled.width = size;
      maskScaled.height = size;
      const msCtx = maskScaled.getContext('2d')!;
      msCtx.filter = 'blur(8px)';
      msCtx.drawImage(maskCanvas, 0, 0, size, size);
      msCtx.filter = 'none';
      maskDataUrl = maskScaled.toDataURL('image/png');

      // Clip modified layer strictly to user's painted mask!
      mctx.globalCompositeOperation = 'destination-in';
      mctx.drawImage(maskScaled, 0, 0, size, size);
      mctx.globalCompositeOperation = 'source-over';
    }

    octx.drawImage(mod, 0, 0);
    return {
      compositeDataUrl: out.toDataURL('image/png'),
      maskDataUrl,
    };
  };

  const handleUndoTouchup = () => {
    const c = touchupCanvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx || touchupUndoStackRef.current.length === 0) return;
    const cur = ctx.getImageData(0, 0, c.width, c.height);
    touchupRedoStackRef.current = [...touchupRedoStackRef.current.slice(-29), cur];
    const prev = touchupUndoStackRef.current.pop()!;
    ctx.putImageData(prev, 0, 0);
    setTouchupUndoCount(touchupUndoStackRef.current.length);
    setTouchupRedoCount(touchupRedoStackRef.current.length);
  };

  const handleRedoTouchup = () => {
    const c = touchupCanvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx || touchupRedoStackRef.current.length === 0) return;
    const cur = ctx.getImageData(0, 0, c.width, c.height);
    touchupUndoStackRef.current = [...touchupUndoStackRef.current.slice(-29), cur];
    const next = touchupRedoStackRef.current.pop()!;
    ctx.putImageData(next, 0, 0);
    setTouchupUndoCount(touchupUndoStackRef.current.length);
    setTouchupRedoCount(touchupRedoStackRef.current.length);
  };

  const handleRollbackLineart = () => {
    if (lineartHistory.length === 0) return;
    const [latest, ...rest] = lineartHistory;
    setLineartHistory(rest);
    onUpdateTask({ ...task, lineartImage: latest.url });
    onNotify(`已回退至上一版线稿：${latest.label}`);
  };

  useEffect(() => {
    if (activeStage !== 'lineart' || lineartViewMode !== 'touchup') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleRedoTouchup();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedoTouchup();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndoTouchup();
      } else if (e.key === '[') {
        setTouchupSize((s) => Math.max(2, s - 2));
      } else if (e.key === ']') {
        setTouchupSize((s) => Math.min(28, s + 2));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeStage, lineartViewMode]);

  const handleUndoMaskStroke = () => {
    const c = inpaintMaskCanvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx || maskUndoStackRef.current.length === 0) return;
    const cur = ctx.getImageData(0, 0, c.width, c.height);
    maskRedoStackRef.current = [...maskRedoStackRef.current.slice(-24), cur];
    const prevImg = maskUndoStackRef.current.pop()!;
    ctx.putImageData(prevImg, 0, 0);
    setMaskUndoCount(maskUndoStackRef.current.length);
    setMaskRedoCount(maskRedoStackRef.current.length);
    const data = prevImg.data;
    let hasAlpha = false;
    for (let i = 3; i < data.length; i += 16) {
      if (data[i] > 0) {
        hasAlpha = true;
        break;
      }
    }
    setHasPaintedMask(hasAlpha);
  };

  const handleRedoMaskStroke = () => {
    const c = inpaintMaskCanvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx || maskRedoStackRef.current.length === 0) return;
    const cur = ctx.getImageData(0, 0, c.width, c.height);
    maskUndoStackRef.current = [...maskUndoStackRef.current.slice(-24), cur];
    const nextImg = maskRedoStackRef.current.pop()!;
    ctx.putImageData(nextImg, 0, 0);
    setMaskUndoCount(maskUndoStackRef.current.length);
    setMaskRedoCount(maskRedoStackRef.current.length);
    const data = nextImg.data;
    let hasAlpha = false;
    for (let i = 3; i < data.length; i += 16) {
      if (data[i] > 0) {
        hasAlpha = true;
        break;
      }
    }
    setHasPaintedMask(hasAlpha);
  };

  useEffect(() => {
    if (activeStage !== 'deepen' || deepenSubTab !== 'inpaint' || !inpaintMaskMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleRedoMaskStroke();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedoMaskStroke();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndoMaskStroke();
      } else if (e.key === '[') {
        setMaskBrushSize((s) => Math.max(10, s - 4));
      } else if (e.key === ']') {
        setMaskBrushSize((s) => Math.min(72, s + 4));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeStage, deepenSubTab, inpaintMaskMode]);

  const handleRollbackInpaintStep = () => {
    if (inpaintHistoryIdx < 0) return;
    const nextIdx = inpaintHistoryIdx - 1;
    setInpaintHistoryIdx(nextIdx);
    if (nextIdx < 0) {
      const baseImg = masterConcept?.image || task.inpaintBeforeImage;
      setInpaintResultUrl('');
      setInpaintApplied(false);
      onUpdateTask({ ...task, inpaintAfterImage: baseImg });
      onNotify('已回退至主方案原图');
    } else {
      const target = inpaintHistory[nextIdx];
      setInpaintResultUrl(target.url);
      setInpaintApplied(true);
      onUpdateTask({ ...task, inpaintAfterImage: target.url });
      onNotify(`已回退至上一版局部重绘：${target.label}`);
    }
  };

  const handleResetInpaintToMaster = () => {
    const baseImg = masterConcept?.image || task.inpaintBeforeImage;
    setInpaintHistoryIdx(-1);
    setInpaintResultUrl('');
    setInpaintApplied(false);
    const c = inpaintMaskCanvasRef.current;
    c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
    maskUndoStackRef.current = [];
    setMaskUndoCount(0);
    setHasPaintedMask(false);
    setInpaintMaskMode(true);
    onUpdateTask({ ...task, inpaintAfterImage: baseImg });
    onNotify('已还原为主方案原图并清空重绘选区');
  };

  const handleRunInpaint = async () => {
    const baseSrc =
      (inpaintHistoryIdx >= 0 && inpaintHistory[inpaintHistoryIdx]?.url) ||
      inpaintResultUrl ||
      inpaintSourceOverride ||
      masterConcept?.image ||
      task.inpaintBeforeImage ||
      task.artifactImage;
    if (!baseSrc) {
      onNotify('当前项目暂无主方案图片');
      return;
    }
    setIsDeepening(true);
    const jobId = `job-${Date.now()}`;
    setJobs((prev) => [
      {
        id: jobId,
        title: `局部重绘 · ${activeGlazeObj.name}`,
        modelName: 'Liblib 局部重绘',
        status: 'running',
        progress: 45,
      },
      ...prev.slice(0, 5),
    ]);
    try {
      const { compositeDataUrl, maskDataUrl } = await buildMaskedInpaintComposite(
        baseSrc,
        inpaintMaskCanvasRef.current,
        hasPaintedMask
      );

      const res = await api.aiInpaint({
        taskId: task.id,
        modelId: selectedModel || 'liblib',
        modelVersion: selectedModelVersion || undefined,
        sourceImageUrl: baseSrc,
        maskDataUrl,
        localCompositeDataUrl: compositeDataUrl,
        prompt: inpaintInstruction,
        keepPrompt: inpaintKeepText,
        glazeName: activeGlazeObj.name,
      });

      const truncated = inpaintHistory.slice(0, inpaintHistoryIdx + 1);
      const nextEntry = {
        id: `inp-${Date.now()}`,
        url: res.resultUrl,
        label: `第 ${truncated.length + 1} 版 · ${activeGlazeObj.name}`,
      };
      const nextList = [...truncated, nextEntry];
      setInpaintHistory(nextList);
      setInpaintHistoryIdx(nextList.length - 1);
      setInpaintResultUrl(res.resultUrl);
      setInpaintApplied(true);
      setInpaintMaskMode(false);
      // Clear painted brush overlay after applying so subsequent passes start clean
      const c = inpaintMaskCanvasRef.current;
      c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
      maskUndoStackRef.current = [];
      setMaskUndoCount(0);
      setHasPaintedMask(false);
      if (res.task) onUpdateTask(res.task);
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, status: 'success', progress: 100 } : j))
      );
      onAiCallCompleted?.();
      onNotify(`${res.notice}（${res.latencyMs}ms）`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '局部重绘失败';
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, status: 'error', progress: 100, errorMsg: msg } : j))
      );
      onNotify(msg);
    } finally {
      setIsDeepening(false);
    }
  };

  const handleGeneratePackaging = async () => {
    if (!pkgPrompt.trim()) {
      onNotify('请先输入包装延伸提示词');
      return;
    }
    setIsGeneratingPkg(true);
    const modelInfo = models.find((m) => m.id === pkgModel);
    const jobId = `job-pkg-${Date.now()}`;
    setJobs((prev) => [
      {
        id: jobId,
        title: `包装延伸 · ${pkgBoxType}`,
        modelName: modelInfo?.shortName || '即梦',
        status: 'running',
        progress: 40,
      },
      ...prev.slice(0, 5),
    ]);
    try {
      const nextFallback = task.packagingImage || masterConcept?.image || task.artifactImage;
      const res = await api.aiGenerate({
        taskId: task.id,
        modelId: pkgModel,
        modelVersion: pkgModel === selectedModel ? selectedModelVersion || undefined : undefined,
        prompt: pkgPrompt,
        aspectRatio: '4:3',
        styleTag: `包装延伸 · ${pkgBoxType}`,
        fallbackImage: nextFallback,
      });
      const newUrl = res.variant.image;
      const entry = {
        id: `pkg-${Date.now()}`,
        url: newUrl,
        label: `${pkgBoxType} · ${modelInfo?.shortName || pkgModel}`,
      };
      setPkgHistory((prev) => [entry, ...prev]);
      const baseTask = res.task || task;
      onUpdateTask({
        ...baseTask,
        packagingImage: newUrl,
        versions: [
          {
            id: `v-pkg-${Date.now()}`,
            version: `v2.${(baseTask.versions?.length || 0) + 1}`,
            stage: 'deepen',
            title: `包装延伸 · ${pkgBoxType}`,
            image: newUrl,
            modelId: pkgModel,
            author: assignee.name,
            timestamp: '刚刚',
            note: `提示词：${pkgPrompt.slice(0, 90)}`,
          },
          ...(baseTask.versions || []),
        ],
      });
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, status: 'success', progress: 100 } : j))
      );
      onAiCallCompleted?.();
      onNotify(`${res.notice}（已更新包装预览并写入版本库 · ${res.latencyMs}ms）`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '包装生成失败';
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, status: 'error', progress: 100, errorMsg: msg } : j))
      );
      onNotify(msg);
    } finally {
      setIsGeneratingPkg(false);
    }
  };

  const handleGenerateMultiview = async () => {
    if (!mvPrompt.trim()) {
      onNotify('请先输入三视图提示词');
      return;
    }
    setIsGeneratingMv(true);
    const jobId = `job-mv-${Date.now()}`;
    setJobs((prev) => [
      {
        id: jobId,
        title: `同源三视图 · ${mvLayout}`,
        modelName: 'Liblib',
        status: 'running',
        progress: 45,
      },
      ...prev.slice(0, 5),
    ]);
    try {
      const res = await api.aiGenerate({
        taskId: task.id,
        modelId: selectedModel || 'liblib',
        modelVersion: selectedModelVersion || undefined,
        prompt: mvPrompt,
        aspectRatio: '4:3',
        styleTag: `同源三视图 · ${mvLayout}`,
        fallbackImage: task.multiviewImage,
      });
      const newUrl = res.variant.image;
      const baseTask = res.task || task;
      setMvHistory((prev) => [
        { id: `mv-${Date.now()}`, url: newUrl, label: mvLayout },
        ...(prev.length === 0 && task.multiviewImage
          ? [{ id: 'mv-init', url: task.multiviewImage, label: '原三视图' }]
          : prev),
      ]);
      onUpdateTask({
        ...baseTask,
        multiviewImage: newUrl,
        versions: [
          {
            id: `v-mv-${Date.now()}`,
            version: `v2.${(baseTask.versions?.length || 0) + 1}`,
            stage: 'deepen',
            title: `同源三视图 · ${mvLayout}`,
            image: newUrl,
            modelId: 'liblib',
            author: assignee.name,
            timestamp: '刚刚',
            note: `Seed ${task.consistency.seedLock} · ${mvPrompt.slice(0, 80)}`,
          },
          ...(baseTask.versions || []),
        ],
      });
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, status: 'success', progress: 100 } : j))
      );
      onAiCallCompleted?.();
      onNotify(`${res.notice}（已更新同源三视图并入库版本 · ${res.latencyMs}ms）`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '三视图生成失败';
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, status: 'error', progress: 100, errorMsg: msg } : j))
      );
      onNotify(msg);
    } finally {
      setMultiviewStaleForMaster(false);
      setIsGeneratingMv(false);
    }
  };

  const handleRollbackVersion = (v: {
    version: string;
    stage: DesignStage;
    title: string;
    image: string;
    modelId: ModelId;
  }) => {
    const nextPatch: Partial<DesignTask> = {};
    if (v.stage === 'lineart') {
      nextPatch.lineartImage = v.image;
    } else if (v.stage === 'deepen') {
      nextPatch.inpaintAfterImage = v.image;
      setInpaintResultUrl(v.image);
      setInpaintApplied(true);
    } else if (v.stage === 'concept' && task.concepts.length > 0) {
      nextPatch.concepts = task.concepts.map((c, idx) =>
        idx === 0 ? { ...c, image: v.image, isMaster: true } : c
      );
    }
    const rollbackSnap = {
      id: `v-rb-${Date.now()}`,
      version: `v${task.versions.length + 1}.0`,
      stage: v.stage,
      title: `回退恢复自 ${v.version} · ${v.title}`,
      image: v.image,
      modelId: v.modelId,
      author: assignee.name,
      timestamp: '刚刚',
      note: `已从历史版本 ${v.version} 恢复画布成果并写入数据库`,
    };
    onUpdateTask({
      ...task,
      ...nextPatch,
      stage: v.stage,
      versions: [rollbackSnap, ...task.versions],
    });
    onChangeStage(v.stage);
    onNotify(`已真实回退至 ${v.version}（${v.title}）并写入版本记录`);
  };

  const handleSaveTouchupLineart = async () => {
    const overlay = touchupCanvasRef.current;
    const baseSrc = task.lineartImage || task.artifactImage;
    if (!overlay || !baseSrc) return;
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('底图加载失败'));
        el.src = baseSrc;
      });
      const out = document.createElement('canvas');
      out.width = 1024;
      out.height = 1024;
      const ctx = out.getContext('2d')!;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, 1024, 1024);
      const scale = Math.min(1024 / img.naturalWidth, 1024 / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (1024 - dw) / 2, (1024 - dh) / 2, dw, dh);
      ctx.drawImage(overlay, 0, 0, 1024, 1024);

      const dataUrl = out.toDataURL('image/png');
      const prevLineart = task.lineartImage;
      const res = await api.aiLineart({
        taskId: task.id,
        style: `${lineStyle}-手修`,
        denoise: simplifyLevel,
        localLineartDataUrl: dataUrl,
      });
      if (prevLineart) {
        setLineartHistory((prev) => [
          { id: `la-${Date.now()}`, url: prevLineart, label: `修线前版本 #${prev.length + 1}` },
          ...prev,
        ]);
      }
      if (res.task) onUpdateTask(res.task);
      overlay.getContext('2d')?.clearRect(0, 0, overlay.width, overlay.height);
      touchupUndoStackRef.current = [];
      touchupRedoStackRef.current = [];
      setTouchupUndoCount(0);
      setTouchupRedoCount(0);
      onAiCallCompleted?.();
      onNotify('局部修线已合成并持久化保存到项目线稿（支持随时回退上一版）');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存修线失败');
    }
  };

  const handleAddImmutable = () => {
    if (!newImmutable.trim()) return;
    onUpdateTask({
      ...task,
      consistency: {
        ...task.consistency,
        immutableElements: [...task.consistency.immutableElements, newImmutable.trim()],
      },
    });
    setNewImmutable('');
  };

  const handleSaveImmutableEdit = (idx: number) => {
    if (!editingImmutableText.trim()) return;
    const next = task.consistency.immutableElements.map((item, i) =>
      i === idx ? editingImmutableText.trim() : item
    );
    onUpdateTask({
      ...task,
      consistency: { ...task.consistency, immutableElements: next },
    });
    setEditingImmutableIdx(null);
    onNotify('已更新不可变元素约束');
  };

  const handleDeleteImmutable = (idx: number) => {
    const next = task.consistency.immutableElements.filter((_, i) => i !== idx);
    onUpdateTask({
      ...task,
      consistency: { ...task.consistency, immutableElements: next },
    });
    if (editingImmutableIdx === idx) setEditingImmutableIdx(null);
    onNotify('已删除该约束项');
  };

  // Deduplication check for Stage 04 One-Click Archive
  const duplicateCandidate = existingKnowledge.find(
    (k) => k.museum === task.museum && k.title.slice(0, 6) === kbTitle.slice(0, 6)
  );

  const handleOneClickArchive = (e: React.FormEvent) => {
    e.preventDefault();
    const asset: KnowledgeAsset = {
      id: `kb-${Date.now()}`,
      type: 'case',
      title: kbTitle,
      museum: task.museum,
      dynasty: task.dynasty,
      category: task.category,
      tags: kbTags.split(/[,，、]/).map((s) => s.trim()).filter(Boolean),
      image: masterConcept?.image || task.artifactImage,
      referenceImage: task.artifactImage,
      prompt: masterConcept?.prompt || promptText,
      negativePrompt: negativePrompt.trim() || undefined,
      modelId: masterConcept?.modelId || selectedModel,
      paramsSummary: `${models.find((m) => m.id === (masterConcept?.modelId || selectedModel))?.shortName} · Seed ${task.consistency.seedLock}`,
      designPhilosophy: kbPhilosophy,
      author: assignee.name,
      department: assignee.group,
      scope: kbScope,
      authNote: kbScope === 'restricted' ? `馆方项目授权素材：仅限 ${task.museum} 项目组调用` : undefined,
      createdAt: '刚刚',
      reuseCount: 1,
      recommended: true,
    };
    onArchiveToKnowledge(asset);
    const archivedSnap = {
      id: `v-arch-${Date.now()}`,
      version: `v${task.versions.length + 1}.0`,
      stage: 'archive' as DesignStage,
      title: `定稿归档入库 · ${kbTitle.slice(0, 18)}`,
      image: masterConcept?.image || task.artifactImage,
      modelId: masterConcept?.modelId || selectedModel,
      author: assignee.name,
      timestamp: '刚刚',
      note: '已沉淀至企业设计知识库并自动完结项目状态。',
      archivedToKB: true,
    };
    onUpdateTask({
      ...task,
      status: 'completed',
      stage: 'archive',
      versions: [archivedSnap, ...task.versions],
    });
    setArchivedDone(true);
  };

  const comparedConcepts = compareIds
    .map((id) => task.concepts.find((c) => c.id === id))
    .filter(Boolean) as ConceptVariant[];

  // ==================== HUB VIEW: ALL ACCESSIBLE WORKSPACES GALLERY ====================
  if (viewMode === 'hub' && !isQuickMode) {
    const stageNameMap: Record<DesignStage, string> = {
      lineart: '01 线稿提取',
      concept: '02 概念生成',
      deepen: '03 深化出图',
      archive: '04 导出与沉淀',
    };

    const quickTools: { id: QuickToolKey; title: string; sub: string; icon: React.ReactNode; accent: string }[] = [
      { id: 'lineart', title: '快速提线稿 / 修线', sub: '上传图即提轮廓并导出矢量', icon: <Pencil className="w-4 h-4" />, accent: '#135B56' },
      { id: 'typography', title: '国风艺术字排版', sub: '12 字体风格 × 8 种金石质感', icon: <Type className="w-4 h-4" />, accent: '#6E49B8' },
      { id: 'lighting', title: '多图融图打光', sub: '主体 + 场景 + 材质联合布光', icon: <Sun className="w-4 h-4" />, accent: '#A97C36' },
      { id: 'inpaint', title: '单图局部重绘', sub: '画笔涂抹精准改釉色与结构', icon: <Paintbrush className="w-4 h-4" />, accent: '#135B56' },
      { id: '3d', title: '3D 建模预演', sub: '实时旋转预览与导出 .OBJ', icon: <Box className="w-4 h-4" />, accent: '#8E6D3B' },
      { id: 'video', title: '图生展示短视频', sub: '8 种运镜 × 8 种文创光影', icon: <Film className="w-4 h-4" />, accent: '#5D45A0' },
    ];

    return (
      <div className="w-full px-6 md:px-8 xl:px-10 2xl:px-12 py-8 space-y-7">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#1C1917]/[0.065]">
          <div>
            <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#B08948] mb-1.5">
              <span className="w-5 h-[1.5px] bg-[#B08948]/70 rounded-full" />
              Design Studio Workbench
            </div>
            <h1 className="font-serif-cn text-[30px] font-semibold tracking-tight text-[#1A1816] leading-tight">
              AI 设计工作台
            </h1>
            <p className="text-[13px] text-[#7A756D] mt-1.5">
              既可免立项直用单点创作工具，也可进入文创项目画布执行完整四阶段工作流 · 共 {tasks.length} 个项目
            </p>
          </div>
          <div className="inline-flex items-center gap-2 text-xs text-[#5C5954] bg-white/90 border border-[#1C1917]/[0.08] px-4 py-2 rounded-xl shadow-[0_2px_8px_rgba(28,25,23,0.03)] self-start sm:self-auto">
            <span className="w-1.5 h-1.5 rounded-full bg-[#135B56]" />
            已集成 Liblib · 即梦 · 豆包 · ChatGPT · Roco-AI
          </div>
        </div>

        {/* Quick Single-Point Studio Tools (No Project Creation Needed) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#1A1816]">
              <Zap className="w-3.5 h-3.5 text-[#B08948]" />
              快捷单点工具 · 免立项直接用
            </div>
            <span className="text-[11px] text-[#8C877E]">上传任意本地图片即时创作，满意后再一键归档到项目或知识库</span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            {quickTools.map((qt) => (
              <button
                key={qt.id}
                type="button"
                onClick={() => handleLaunchQuickTool(qt.id)}
                className="group studio-card studio-card-hover rounded-2xl p-4 text-left flex flex-col justify-between gap-2.5 cursor-pointer"
              >
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105"
                  style={{ backgroundColor: `${qt.accent}14`, color: qt.accent }}
                >
                  {qt.icon}
                </div>
                <div>
                  <div className="text-[13px] font-semibold text-[#1A1816] group-hover:text-[#135B56] transition-colors">
                    {qt.title}
                  </div>
                  <div className="text-[11px] text-[#8C877E] mt-0.5 line-clamp-1">{qt.sub}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Project Workspaces Header */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-[#1A1816]">我的项目工作空间（{tasks.length}）</div>
            <span className="text-[11px] text-[#8C877E]">点击卡片进入完整流程，或点右下角 01–04 阶段数字直达对应画布</span>
          </div>
          {tasks.length === 0 ? (
            <div className="studio-card rounded-2xl p-10 text-center space-y-2">
              <div className="text-sm font-semibold text-[#1A1816]">当前暂无进行中的立项任务</div>
              <p className="text-xs text-[#8C877E]">
                你可以直接使用上方的「快捷单点工具」自由创作，或前往「项目与任务」新建正式文创项目。
              </p>
            </div>
          ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-6">
          {tasks.map((t) => {
            const owner = designers.find((d) => d.id === t.assigneeId) ?? designers[0];
            const cover = t.concepts[0]?.image || t.artifactImage;
            return (
              <div
                key={t.id}
                onClick={() => onEnterProject(t.id)}
                className="group studio-card studio-card-hover rounded-[22px] overflow-hidden flex flex-col cursor-pointer"
              >
                <div className="relative aspect-[16/11] bg-[#EFECE5] overflow-hidden">
                  {cover ? (
                    <img
                      src={cover}
                      alt={t.title}
                      className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-700 ease-out"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-[#8C877E]">
                      待上传原图
                    </div>
                  )}
                  <span className="absolute top-3.5 left-3.5 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-[#1A1816]/70 backdrop-blur-md text-[#FAF9F6] tracking-wide">
                    {t.status === 'pending'
                      ? '待开始'
                      : t.status === 'completed'
                        ? '已完成'
                        : stageNameMap[t.stage]}
                  </span>
                  <div className="absolute inset-x-0 bottom-0 p-3.5 bg-gradient-to-t from-[#1A1816]/65 via-[#1A1816]/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex justify-end">
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white/95 text-[#1A1816] text-xs font-semibold shadow-lg">
                      进入画布 <ArrowRight className="w-3.5 h-3.5 text-[#135B56]" />
                    </span>
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between space-y-3.5">
                  <div>
                    <div className="text-[11px] font-medium text-[#8C877E] mb-1 truncate">
                      {t.museum} · {t.category}
                    </div>
                    <h3 className="font-serif-cn text-[16px] font-semibold text-[#1A1816] group-hover:text-[#135B56] transition-colors line-clamp-1">
                      {t.title}
                    </h3>
                  </div>

                  {/* Quick Stage Entry Pills */}
                  <div
                    className="flex items-center justify-between pt-3 border-t border-[#1C1917]/[0.06] text-[11px]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="flex items-center gap-2 text-[#5C5954] font-medium">
                      <span className="w-6 h-6 rounded-full bg-gradient-to-br from-[#2B3533] to-[#1A201F] text-[#FAF8F4] text-[10px] font-semibold flex items-center justify-center ring-1 ring-[#D4B475]/30">
                        {owner.avatarInitials}
                      </span>
                      {owner.name}
                    </span>
                    <div className="flex items-center gap-1 bg-[#F5F3EE] p-0.5 rounded-lg">
                      {STAGES.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          title={`直接进入：${st.title}`}
                          onClick={() => onEnterProject(t.id, st.id)}
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono cursor-pointer transition-all ${
                            t.stage === st.id
                              ? 'bg-white text-[#135B56] font-semibold shadow-[0_1px_2px_rgba(28,25,23,0.08)]'
                              : 'text-[#8C877E] hover:text-[#1A1816]'
                          }`}
                        >
                          {st.num}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
          )}
        </div>
      </div>
    );
  }

  // Aggregate all real images in this project for unified handoff
  const projectAssetItems: ProjectAssetItem[] = (() => {
    const seen = new Set<string>();
    const list: ProjectAssetItem[] = [];
    const push = (item: ProjectAssetItem) => {
      if (!item.url || seen.has(item.url)) return;
      seen.add(item.url);
      list.push(item);
    };
    const latestInpaint = inpaintResultUrl || task.inpaintAfterImage;
    if (latestInpaint) {
      push({ id: 'asset-inpaint', label: '最新局部重绘稿', tag: '03 局部重绘', url: latestInpaint });
    }
    if (masterConcept?.image) {
      push({
        id: `asset-master-${masterConcept.id}`,
        label: masterConcept.title,
        tag: '02 定稿主方案',
        url: masterConcept.image,
        isTypography: masterConcept.styleTag.includes('艺术字'),
      });
    }
    for (const c of task.concepts || []) {
      push({
        id: `asset-c-${c.id}`,
        label: c.title,
        tag: c.styleTag.includes('艺术字') ? '02 国风艺术字' : c.styleTag.includes('融图') ? '02 多图融图' : '02 概念方案',
        url: c.image,
        isTypography: c.styleTag.includes('艺术字'),
      });
    }
    if (task.multiviewImage) {
      push({ id: 'asset-mv', label: '同源四视角工程图', tag: '03 三视图', url: task.multiviewImage });
    }
    if (task.packagingImage) {
      push({ id: 'asset-pkg', label: '礼盒包装延伸图', tag: '03 包装延伸', url: task.packagingImage });
    }
    if (task.lineartImage) {
      push({ id: 'asset-lineart', label: '提取轮廓线稿', tag: '01 线稿', url: task.lineartImage, isLineart: true });
    }
    if (task.artifactImage) {
      push({ id: 'asset-artifact', label: task.artifactName, tag: '文物原型', url: task.artifactImage });
    }
    return list;
  })();

  const handleHandoffAsset = async (target: HandoffTarget, asset: ProjectAssetItem) => {
    if (target === 'psd') {
      try {
        onNotify(`正在为「${asset.label}」生成独立分层 PSD...`);
        const res = await buildSingleImagePsdBuffer({
          imageSrc: asset.url,
          layerTitle: asset.label,
          projectTitle: task.title,
          task,
          sizePx: 2048,
          dpi: 300,
          isLineart: asset.isLineart,
          includeAnnotation: true,
        });
        const blob = new Blob([res.buffer], { type: 'image/vnd.adobe.photoshop' });
        const safe = `${task.code}_${asset.label.slice(0, 14).replace(/[\\/:*?"<>|]/g, '_')}.psd`;
        triggerBlobDownload(blob, safe);
        onNotify(`已导出「${asset.label}」独立分层 PSD（共 ${res.layerCount} 个图层，画面无叠加）`);
      } catch (err) {
        onNotify(err instanceof Error ? `导出失败：${err.message}` : '导出失败');
      }
      return;
    }

    if (target === 'inpaint') {
      setInpaintSourceOverride(asset.url);
      setInpaintResultUrl('');
      setInpaintApplied(false);
      setInpaintMaskMode(true);
      onChangeStage('deepen');
      setDeepenSubTab('inpaint');
      onNotify(`已将「${asset.label}」带入 03 局部重绘作为底图`);
      return;
    }

    if (target === 'multiview') {
      setMvPrompt(
        `基于「${asset.label}」（Seed ${task.consistency.seedLock}）生成严格等比例同源${mvLayout}，保持全部核心纹样与材质结构零漂移，纯白底工业棚拍`
      );
      setBomSourceOverride(asset.url);
      setMultiviewStaleForMaster(true);
      onChangeStage('deepen');
      setDeepenSubTab('multiview');
      onNotify(`已将「${asset.label}」带入 03 同源四视角，点击左侧「重新生成」即可按此图出图`);
      return;
    }

    if (target === 'packaging') {
      if (asset.isTypography || asset.isLineart) {
        setPkgArtTypoOverlay({ title: asset.label, url: asset.url });
        setPkgPrompt((prev) =>
          prev.includes(asset.label)
            ? prev
            : `${prev}；封面烫金融入「${asset.label}」视觉主题排版`
        );
        onNotify(`已将「${asset.label}」贴入 03 包装延伸参考`);
      } else {
        setPkgPrompt(
          `沿用「${asset.label}」主体色卡与核心纹样，高端博物馆文创${pkgBoxType}包装，${pkgCraft}，米白丝绸内衬，极简留白与朱砂印章，棚拍柔和自然光`
        );
        onNotify(`已将「${asset.label}」带入 03 包装延伸`);
      }
      onChangeStage('deepen');
      setDeepenSubTab('packaging');
      return;
    }

    if (target === 'video') {
      setVideoSourceOverride(asset.url);
      onChangeStage('deepen');
      setDeepenSubTab('video');
      onNotify(`已将「${asset.label}」带入 03 动态视频首帧`);
    }
  };

  const handleApplyRevisionNote = (note: RevisionNote) => {
    if (activeStage === 'concept') {
      setConceptSubMode('generate');
      setPromptText((prev) =>
        prev.includes(note.content) ? prev : `${prev}；按${note.source}修改：${note.content}`
      );
      onNotify(`已将「${note.source}」带入 02 概念生图提示词`);
    } else if (activeStage === 'deepen' && deepenSubTab === 'packaging') {
      setPkgPrompt((prev) =>
        prev.includes(note.content) ? prev : `${prev}；按${note.source}调整：${note.content}`
      );
      onNotify(`已将「${note.source}」带入包装延伸提示词`);
    } else if (activeStage === 'deepen' && deepenSubTab === 'multiview') {
      setMvPrompt((prev) =>
        prev.includes(note.content) ? prev : `${prev}；按${note.source}修正：${note.content}`
      );
      onNotify(`已将「${note.source}」带入同源四视角提示词`);
    } else {
      onChangeStage('deepen');
      setDeepenSubTab('inpaint');
      setInpaintInstruction(`按${note.source}修改：${note.content}`);
      onNotify(`已直达 03 局部重绘并自动填入「${note.source}」修改指令`);
    }
  };

  const handleAddRevisionNote = (source: string, content: string) => {
    const newNote: RevisionNote = {
      id: `rev-${Date.now()}`,
      source,
      author: currentUserName || assignee.name,
      createdAt: '刚刚',
      content,
      versionRef: task.versions[0]?.version || 'v1.0',
      resolved: false,
    };
    saveRevisionNotes([newNote, ...revisionNotes]);
    onNotify(`${newNote.author} 已提交「${source}」修改意见`);
  };

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-[#F5F3EE] relative">
      {/* Hidden SVG Smooth Paper-Ink Edge Filter for Clean Lineart Overlay */}
      <svg className="hidden" aria-hidden="true">
        <defs>
          <filter id="studio-ink-edge" colorInterpolationFilters="sRGB">
            <feColorMatrix type="saturate" values="0" result="gray" />
            <feGaussianBlur in="gray" stdDeviation="0.9" result="smooth" />
            <feConvolveMatrix
              in="smooth"
              order="3"
              kernelMatrix="-1 -1 -1 -1 8 -1 -1 -1 -1"
              preserveAlpha="true"
              result="edges"
            />
            <feComponentTransfer in="edges" result="inverted">
              <feFuncR type="linear" slope="-2.2" intercept="1.0" />
              <feFuncG type="linear" slope="-2.2" intercept="1.0" />
              <feFuncB type="linear" slope="-2.2" intercept="1.0" />
            </feComponentTransfer>
          </filter>
        </defs>
      </svg>

      {/* Compact 56px Top Studio Toolbar (Clean Breadcrumb, No Clunky Dropdown) */}
      <header className="h-14 shrink-0 bg-[#FAF9F5]/95 backdrop-blur-md border-b border-[#1C1917]/[0.07] px-5 flex items-center justify-between gap-4 z-20">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (isQuickMode) {
                setQuickTask(null);
              }
              onBackToHub();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#5C5954] hover:text-[#1A1816] hover:bg-[#EFECE5] cursor-pointer transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            全部工作台
          </button>
          <span className="text-[#D4CFC5] select-none">/</span>
          {isQuickMode ? (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FBF5E8] text-[#A67B35] text-[11px] font-semibold border border-[#E5D3AF]">
                <Zap className="w-3 h-3" /> 自由创作 · 免立项
              </span>
              {tasks.length > 0 && (
                <StudioSelect
                  size="sm"
                  value=""
                  placeholder="归档成果至项目..."
                  onChange={(val) => {
                    if (val) handleArchiveQuickToProject(val);
                  }}
                  className="w-[168px]"
                  options={tasks.map((t) => ({
                    value: t.id,
                    label: t.title.slice(0, 14),
                    sublabel: t.museum,
                  }))}
                />
              )}
            </div>
          ) : (
            <>
              {task.artifactImage ? (
                <img
                  src={task.artifactImage}
                  alt={task.artifactName}
                  className="w-6 h-6 rounded-lg object-cover border border-[#1C1917]/[0.08] shrink-0"
                />
              ) : (
                <div className="w-6 h-6 rounded-lg bg-[#EFECE5] border border-[#1C1917]/[0.06] shrink-0" />
              )}
              <span className="text-[13.5px] font-semibold text-[#1A1816] truncate max-w-[220px] xl:max-w-[320px]">
                {task.title}
              </span>
            </>
          )}
        </div>

        {/* Center 4-Stage Segmented Control */}
        <div className="flex items-center gap-1 bg-[#EFECE5]/90 p-1 rounded-xl border border-[#1C1917]/[0.05] shrink-0">
          {STAGES.map((st) => {
            const active = activeStage === st.id;
            return (
              <button
                key={st.id}
                onClick={() => onChangeStage(st.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? 'bg-white text-[#1A1816] shadow-[0_1px_3px_rgba(28,25,23,0.08)]'
                    : 'text-[#6E6A63] hover:text-[#1A1816]'
                }`}
              >
                <span className={`font-mono text-[10px] ${active ? 'text-[#135B56] font-semibold' : 'text-[#8C877E]'}`}>
                  {st.num}
                </span>
                {st.title}
              </button>
            );
          })}
        </div>

        {/* Right Actions: Live Global Model Switcher + Project Brief + Queue + Export */}
        <div className="flex items-center gap-2 shrink-0">
          <WorkbenchModelSwitcher
            models={models}
            selectedModelId={selectedModel}
            selectedModelVersion={selectedModelVersion}
            thinkingEffort={thinkingEffort}
            isAutoRouted={isAutoRouted}
            autoRouteReason={autoRouteReason}
            onResetAutoRoute={() => {
              const rec = computeRecommendedModel();
              setSelectedModel(rec.providerId);
              setSelectedModelVersion(rec.modelVersion);
              setThinkingEffort(rec.effort);
              setAutoRouteReason(rec.reason);
              setIsAutoRouted(true);
              onNotify(`已恢复按「${rec.reason}」环节自动匹配最适模型`);
            }}
            onSelectModel={(providerId, version, label, effort) => {
              setSelectedModel(providerId);
              setSelectedModelVersion(version);
              setThinkingEffort(effort);
              setPkgModel(providerId);
              setIsAutoRouted(false);
              onNotify(`当前步骤已手动切换为：${label} (${effort})，进入下一步将自动切回推荐模型`);
            }}
            onOpenModelCenter={() => onJumpToModels?.()}
          />
          <button
            type="button"
            onClick={() => {
              setAssetDrawerTab('assets');
              setAssetDrawerOpen(true);
            }}
            className="relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#1C1917]/[0.09] bg-white hover:bg-[#FAF9F5] text-xs font-medium text-[#5C5954] hover:text-[#1A1816] cursor-pointer transition-all shadow-[0_1px_2px_rgba(28,25,23,0.03)]"
          >
            <Layers className="w-3.5 h-3.5 text-[#135B56]" />
            素材与批注
            {revisionNotes.filter((n) => !n.resolved).length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-[#FEF3C7] text-[#B45309] text-[10px] font-semibold">
                {revisionNotes.filter((n) => !n.resolved).length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowProjectBriefDrawer(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#1C1917]/[0.09] bg-white hover:bg-[#FAF9F5] text-xs font-medium text-[#5C5954] hover:text-[#1A1816] cursor-pointer transition-all shadow-[0_1px_2px_rgba(28,25,23,0.03)]"
          >
            <FileText className="w-3.5 h-3.5 text-[#135B56]" />
            项目档案
          </button>
          <button
            onClick={() => setQueueOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-all shadow-[0_1px_2px_rgba(28,25,23,0.03)] ${
              jobs.some((j) => j.status === 'running')
                ? 'border-[#135B56]/35 bg-[#E9F3F1] text-[#135B56]'
                : 'border-[#1C1917]/[0.09] bg-white text-[#5C5954] hover:bg-[#FAF9F5]'
            }`}
          >
            {jobs.some((j) => j.status === 'running') ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-[#135B56]" />
            )}
            队列 {jobs.length > 0 ? `(${jobs.length})` : ''}
          </button>

          <button
            onClick={() => setExportModal(activeStage === 'lineart' ? 'illustrator' : 'photoshop')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#135B56] hover:bg-[#0D4642] text-white text-xs font-medium cursor-pointer transition-all shadow-[0_2px_8px_rgba(19,91,86,0.22)]"
          >
            <Download className="w-3.5 h-3.5" />
            导出 {activeStage === 'lineart' ? 'Ai' : 'Ps'}
          </button>
        </div>
      </header>

      {/* Reused Knowledge Banner */}
      {reusedPromptBanner && (
        <div className="bg-[#EBF5F4] border-b border-[#0F5F5B]/15 px-5 py-2 text-xs text-[#0F5F5B] flex items-center justify-between">
          <span className="flex items-center gap-2">
            <BookOpen className="w-3.5 h-3.5" />
            已从知识库导入「{reusedPromptBanner.title}」的提示词与引擎参数
          </span>
          <button onClick={onClearReusedBanner} className="font-medium hover:underline cursor-pointer">
            关闭
          </button>
        </div>
      )}

      {/* ==================== STUDIO WORKSPACE BODY ==================== */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* ---------- STAGE 01: ARTIFACT ANNOTATIONS & LINEART ---------- */}
        {activeStage === 'lineart' && (
          <>
            <aside className="w-[336px] shrink-0 bg-white border-r border-black/[0.07] p-5 overflow-y-auto flex flex-col justify-between">
              <div className="space-y-5">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <h2 className="text-sm font-semibold text-[#111318]">素材与线稿提取</h2>
                    <span className="text-[11px] font-medium text-[#0F5F5B] bg-[#EBF5F4] px-2 py-0.5 rounded-md">
                      Liblib Lineart
                    </span>
                  </div>
                  <p className="text-xs text-[#868C98]">
                    {task.museum} · {task.artifactName}
                  </p>
                  {task.meetingNotesFile ? (
                    <div className="mt-2 flex items-center justify-between gap-1.5 text-[11px] text-[#525866] bg-[#F7F8FA] border border-black/[0.06] px-2.5 py-1.5 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setShowMeetingModal(true)}
                        title="点击查看会议纪要内容"
                        className="flex items-center gap-1.5 min-w-0 text-left hover:text-[#0F5F5B] cursor-pointer"
                      >
                        <Paperclip className="w-3 h-3 text-[#0F5F5B] shrink-0" />
                        <span className="truncate font-medium">{task.meetingNotesFile}</span>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          title="查看附件"
                          onClick={() => setShowMeetingModal(true)}
                          className="p-0.5 text-[#868C98] hover:text-[#0F5F5B] cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                        </button>
                        <label
                          title="替换附件"
                          className="p-0.5 text-[#868C98] hover:text-[#0F5F5B] cursor-pointer"
                        >
                          <Upload className="w-3 h-3" />
                          <input
                            type="file"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (f) {
                                const url = await uploadAssetFile(f);
                                setMeetingFileUrl(url);
                                onUpdateTask({ ...task, meetingNotesFile: f.name, meetingNotesUrl: url });
                                onNotify(`已上传并保存新附件「${f.name}」`);
                              }
                              e.target.value = '';
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          title="删除附件"
                          onClick={() => {
                            onUpdateTask({ ...task, meetingNotesFile: undefined, meetingNotesUrl: undefined });
                            setMeetingFileUrl(null);
                            onNotify('已删除会议纪要附件');
                          }}
                          className="p-0.5 text-[#868C98] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-[#0F5F5B] hover:underline cursor-pointer">
                      <Paperclip className="w-3 h-3" />
                      上传立项会议纪要 / 设计要求
                      <input
                        type="file"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            const url = await uploadAssetFile(f);
                            setMeetingFileUrl(url);
                            onUpdateTask({ ...task, meetingNotesFile: f.name, meetingNotesUrl: url });
                            onNotify(`已上传附件「${f.name}」`);
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                </div>

                {/* Current Artifact Preview Card + Always-Available Upload / View / Delete */}
                {task.artifactImage ? (
                  <div className="p-2.5 rounded-xl border border-black/[0.08] bg-[#FAFBFD] space-y-2.5">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        title="点击查看原图"
                        onClick={() =>
                          setLightbox({
                            src: task.artifactImage,
                            title: task.artifactFileName || task.artifactName,
                            subtitle: task.artifactFileName ? '已上传原图' : `${task.museum} · 默认文物原图`,
                          })
                        }
                        className="relative w-12 h-12 rounded-lg overflow-hidden bg-white border border-black/[0.08] shrink-0 cursor-zoom-in group"
                      >
                        <img
                          src={task.artifactImage}
                          alt="当前原图"
                          className="w-full h-full object-contain"
                        />
                        <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                          <Eye className="w-3.5 h-3.5" />
                        </span>
                      </button>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-medium text-[#111318] truncate">
                          {task.artifactFileName || task.artifactName}
                        </div>
                        <div className="text-[11px] text-[#868C98] mt-0.5">
                          {task.artifactFileName ? '已上传自定义原图' : '当前项目原图'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            src: task.artifactImage,
                            title: task.artifactFileName || task.artifactName,
                            subtitle: task.artifactFileName ? '已上传原图 · 支持缩放与下载' : `${task.museum} · 原图`,
                          })
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-white border border-black/[0.08] hover:border-[#0F5F5B]/40 text-[11px] font-medium text-[#111318] cursor-pointer transition-colors"
                      >
                        <Eye className="w-3 h-3 text-[#0F5F5B]" /> 看原图
                      </button>

                      <label className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-[#EBF5F4] hover:bg-[#DDEFEB] text-[11px] font-medium text-[#0F5F5B] cursor-pointer transition-colors">
                        <Upload className="w-3 h-3" />
                        更换原图
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (f) {
                              const url = await uploadAssetFile(f);
                              onUpdateTask({
                                ...task,
                                defaultArtifactImage: task.defaultArtifactImage || task.artifactImage,
                                artifactImage: url,
                                artifactFileName: f.name,
                              });
                              setLineartViewMode('aligned');
                              onNotify(`已上传「${f.name}」`);
                            }
                            e.target.value = '';
                          }}
                        />
                      </label>

                      <button
                        type="button"
                        title="删除当前图片"
                        onClick={() => {
                          onUpdateTask({
                            ...task,
                            defaultArtifactImage: task.defaultArtifactImage || task.artifactImage,
                            artifactImage: '',
                            artifactFileName: undefined,
                          });
                          onNotify('已删除当前原图，可重新上传');
                        }}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-black/[0.08] hover:border-[#B91C1C]/40 hover:text-[#B91C1C] text-[11px] font-medium text-[#525866] cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3 h-3" /> 删除
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl border border-dashed border-black/[0.15] bg-[#FAFBFD] text-center space-y-2">
                    <div className="text-xs text-[#666D7A]">当前暂无原图</div>
                    <div className="flex items-center justify-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F5F5B] hover:bg-[#0B4A47] text-white text-xs font-medium cursor-pointer transition-colors">
                        <Upload className="w-3.5 h-3.5" />
                        上传本地原图
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (f) {
                              const url = await uploadAssetFile(f);
                              onUpdateTask({
                                ...task,
                                artifactImage: url,
                                artifactFileName: f.name,
                              });
                              setLineartViewMode('aligned');
                              onNotify(`已上传「${f.name}」`);
                            }
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {task.defaultArtifactImage && (
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateTask({
                              ...task,
                              artifactImage: task.defaultArtifactImage!,
                              artifactFileName: undefined,
                            });
                            onNotify('已恢复默认文物原图');
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-black/[0.1] bg-white text-xs text-[#525866] hover:text-[#111318] cursor-pointer"
                        >
                          恢复默认图
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <button
                  onClick={() => setShowRefSourceModal(true)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[#F7F8FA] hover:bg-[#EFF2F5] text-xs font-medium text-[#111318] cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <ExternalLink className="w-3.5 h-3.5 text-[#0F5F5B]" />
                    外部文物来源核验
                  </span>
                  <span className="text-[11px] text-[#0F5F5B]">3 份来源</span>
                </button>

                {/* Enterprise KB Similar Artifact Recommendation (PRD 4.1) */}
                {existingKnowledge.length > 0 && (
                  <div className="rounded-xl border border-black/[0.06] bg-[#FAFBFD] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[#111318] flex items-center gap-1">
                        <BookOpen className="w-3 h-3 text-[#0F5F5B]" />
                        企业知识库同类推荐
                      </span>
                      <button
                        type="button"
                        onClick={onJumpToKnowledge}
                        className="text-[10px] text-[#0F5F5B] hover:underline cursor-pointer"
                      >
                        全部检索
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {existingKnowledge
                        .slice()
                        .sort((a, b) => {
                          const scoreA = a.museum === task.museum ? 2 : a.category === task.category ? 1 : 0;
                          const scoreB = b.museum === task.museum ? 2 : b.category === task.category ? 1 : 0;
                          return scoreB - scoreA;
                        })
                        .slice(0, 2)
                        .map((k) => (
                          <div
                            key={k.id}
                            className="flex items-center gap-2 p-1.5 rounded-lg bg-white border border-black/[0.05] hover:border-[#0F5F5B]/40 transition-colors"
                          >
                            <img
                              src={k.image}
                              alt={k.title}
                              onClick={() =>
                                setLightbox({
                                  src: k.image,
                                  title: k.title,
                                  subtitle: `${k.museum} · 知识库同类参考`,
                                })
                              }
                              className="w-9 h-9 rounded-md object-cover cursor-zoom-in shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] font-medium text-[#111318] truncate">
                                {k.title}
                              </div>
                              <div className="text-[10px] text-[#868C98] truncate">{k.museum}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                if (k.prompt) setPromptText(k.prompt);
                                onUpdateTask({
                                  ...task,
                                  customRefImage: { name: `知识库·${k.title}`, url: k.image },
                                });
                                onNotify(`已引用知识库「${k.title}」为参考图与提示词`);
                              }}
                              className="px-2 py-1 rounded-md bg-[#EBF5F4] text-[#0F5F5B] text-[10px] font-medium hover:bg-[#DDEFEB] cursor-pointer shrink-0"
                            >
                              引用
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {/* Style + Background Removal */}
                <div className="space-y-2.5">
                  <label className="text-xs font-medium text-[#525866]">线条风格</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'vector', label: '标准矢量' },
                        { id: 'minimal', label: '极简压铸' },
                        { id: 'detailed', label: '精细暗刻' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        onClick={() => setLineStyle(m.id)}
                        className={`py-2 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                          lineStyle === m.id
                            ? 'border-[#0F5F5B] bg-[#EBF5F4] text-[#0F5F5B]'
                            : 'border-black/[0.08] text-[#525866] hover:bg-[#F5F6F8]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <label className="flex items-center justify-between pt-1 text-xs text-[#525866] cursor-pointer">
                    <span>自动去背景（透明通道）</span>
                    <input
                      type="checkbox"
                      checked={removeBg}
                      onChange={(e) => setRemoveBg(e.target.checked)}
                      className="accent-[#0F5F5B] w-3.5 h-3.5"
                    />
                  </label>
                </div>

                {/* Simplification Slider */}
                <div className="space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#525866]">去噪与锚点简化</span>
                    <span className="font-mono font-semibold text-[#0F5F5B]">{simplifyLevel}%</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={90}
                    value={simplifyLevel}
                    onChange={(e) => setSimplifyLevel(Number(e.target.value))}
                    className="w-full studio-slider"
                  />
                </div>

                {/* Actions + Real File Input for Sketch */}
                <div className="space-y-2">
                  <button
                    onClick={handleExtractLineart}
                    disabled={isExtractingLineart}
                    className="w-full py-2.5 rounded-xl bg-[#0F5F5B] hover:bg-[#0B4A47] text-white text-xs font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isExtractingLineart ? 'animate-spin' : ''}`} />
                    {isExtractingLineart ? '提取中...' : '重新提取 AI 线稿'}
                  </button>

                  <label className="w-full py-2.5 rounded-xl border border-black/[0.09] hover:bg-[#F5F6F8] text-[#111318] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-[#525866]" />
                    上传本地手绘 / PS·Ai 草图
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          const url = await uploadAssetFile(f);
                          onUpdateTask({ ...task, sketchImage: { name: f.name, url } });
                          setLineartViewMode('vector_pair');
                          onNotify(`已上传手绘原稿「${f.name}」并载入对照画布`);
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {task.sketchImage && (
                    <div className="text-[11px] text-[#0F5F5B] bg-[#EBF5F4] p-2 rounded-xl flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            src: task.sketchImage!.url,
                            title: task.sketchImage!.name,
                            subtitle: '已上传的本地手绘 / PS·Ai 原稿',
                          })
                        }
                        className="flex items-center gap-2 min-w-0 text-left cursor-pointer group"
                      >
                        <img
                          src={task.sketchImage.url}
                          alt={task.sketchImage.name}
                          className="w-8 h-8 rounded-md object-cover border border-black/10 shrink-0 bg-white"
                        />
                        <div className="min-w-0">
                          <div className="font-medium text-[#111318] truncate">{task.sketchImage.name}</div>
                          <div className="text-[10px] text-[#0F5F5B] group-hover:underline">点击查看原图</div>
                        </div>
                      </button>
                      <button
                        type="button"
                        title="移除已上传草图"
                        onClick={() => {
                          onUpdateTask({ ...task, sketchImage: undefined });
                          onNotify('已删除上传的手绘草图');
                        }}
                        className="p-1 text-[#525866] hover:text-[#B91C1C] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Adobe Export */}
                <div className="pt-4 border-t border-black/[0.06] space-y-2">
                  <div className="text-xs font-medium text-[#525866]">导出至专业软件</div>
                  <button
                    onClick={() => setExportModal('illustrator')}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl border border-black/[0.08] hover:border-[#0F5F5B]/40 text-xs font-medium text-[#111318] cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded bg-[#330000] text-[#FF9A00] text-[10px] font-bold flex items-center justify-center">
                        Ai
                      </span>
                      导出 SVG / AI 矢量线稿
                    </span>
                    <Download className="w-3.5 h-3.5 text-[#868C98]" />
                  </button>
                  <button
                    onClick={() => setExportModal('photoshop')}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl border border-black/[0.08] hover:border-[#0F5F5B]/40 text-xs font-medium text-[#111318] cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <span className="w-5 h-5 rounded bg-[#001E36] text-[#31A8FF] text-[10px] font-bold flex items-center justify-center">
                        Ps
                      </span>
                      导出 300DPI 透明线稿 PSD
                    </span>
                    <Download className="w-3.5 h-3.5 text-[#868C98]" />
                  </button>
                </div>
              </div>

              <div className="mt-5 space-y-2">
                <button
                  type="button"
                  onClick={handleAdvanceToConceptWithSync}
                  className="studio-btn-primary w-full py-2.5 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  下一步：概念生成（同步标注特征）
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <div className="flex items-center justify-between text-[11px] text-[#7A756D] px-1">
                  <span>无需提取线稿？</span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onChangeStage('concept')}
                      className="text-[#135B56] hover:underline cursor-pointer font-medium"
                    >
                      跳过直达概念
                    </button>
                    <span className="text-[#D4CFC5]">·</span>
                    <button
                      type="button"
                      onClick={() => onChangeStage('deepen')}
                      className="text-[#135B56] hover:underline cursor-pointer font-medium"
                    >
                      已有成图直达深化
                    </button>
                  </div>
                </div>
              </div>
            </aside>

            {/* Right Dot-Grid Canvas */}
            <section className="flex-1 bg-studio-grid relative flex flex-col items-center justify-center p-8 overflow-hidden">
              {!task.artifactImage && lineartViewMode !== 'transparent' ? (
                <label className="w-full max-w-[520px] aspect-square rounded-2xl border-2 border-dashed border-black/[0.14] hover:border-[#0F5F5B] bg-white/90 flex flex-col items-center justify-center gap-3 cursor-pointer shadow-sm transition-colors">
                  <div className="w-12 h-12 rounded-2xl bg-[#EBF5F4] text-[#0F5F5B] flex items-center justify-center">
                    <Upload className="w-6 h-6" />
                  </div>
                  <div className="text-sm font-semibold text-[#111318]">点击上传文物 / 素材原图</div>
                  <div className="text-xs text-[#868C98]">上传后立即支持实时轮廓校对、元素标注与线稿导出</div>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const url = await uploadAssetFile(f);
                        onUpdateTask({ ...task, artifactImage: url, artifactFileName: f.name });
                        onNotify(`已上传并持久化「${f.name}」`);
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
              ) : (
              <>
              {lineartViewMode === 'aligned' && (
                <div className="relative w-full max-w-[min(78vh,860px)] aspect-square rounded-2xl overflow-hidden bg-white shadow-[0_20px_50px_rgba(28,25,23,0.12)] border border-[#1C1917]/[0.07] select-none">
                  <img
                    src={task.artifactImage}
                    alt="像素级线稿校对"
                    className="w-full h-full object-contain bg-white"
                    style={{ filter: 'url(#studio-ink-edge)' }}
                  />
                  <div
                    className="absolute inset-0 overflow-hidden bg-white"
                    style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                  >
                    <img src={task.artifactImage} alt="文物原型" className="w-full h-full object-contain bg-white" />
                  </div>
                  <div
                    className="absolute top-0 bottom-0 w-[2px] bg-white shadow-[0_0_12px_rgba(0,0,0,0.35)] pointer-events-none"
                    style={{ left: `${splitPercent}%` }}
                  >
                    <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-white text-[#111318] flex items-center justify-center shadow-lg text-xs font-bold border border-black/10">
                      ⇄
                    </div>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={95}
                    value={splitPercent}
                    onChange={(e) => setSplitPercent(Number(e.target.value))}
                    aria-label="原图与线稿校对滑块"
                    className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10"
                  />
                  <span className="absolute top-3.5 left-3.5 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur-md text-white">
                    文物原图
                  </span>
                  <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5 z-20">
                    <span className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-white/90 backdrop-blur-md text-[#111318]">
                      实时轮廓提取
                    </span>
                    <button
                      type="button"
                      title="全屏查看文物原图"
                      onClick={() =>
                        setLightbox({
                          src: task.artifactImage,
                          title: task.artifactName,
                          subtitle: `${task.museum} · 原图查看`,
                        })
                      }
                      className="p-1.5 rounded-lg bg-black/60 hover:bg-black/80 text-white backdrop-blur-md cursor-pointer transition-colors"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Cultural Element Annotation Mode (PRD 4.1 元素标注) */}
              {lineartViewMode === 'pins' && (
                <div className="flex flex-col lg:flex-row items-center justify-center gap-6 w-full max-w-[1320px]">
                  <div
                    onClick={handleAddPinOnClick}
                    className={`relative w-full max-w-[min(74vh,720px)] aspect-square rounded-2xl overflow-hidden bg-white shadow-[0_20px_50px_rgba(28,25,23,0.12)] border border-[#1C1917]/[0.07] ${
                      addingPinMode ? 'cursor-crosshair ring-2 ring-[#0F5F5B]' : ''
                    }`}
                  >
                    <img src={task.artifactImage} alt="文物元素标注" className="w-full h-full object-cover" />
                    {pins.map((pin, idx) => {
                      const active = activePinId === pin.id;
                      return (
                        <button
                          key={pin.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActivePinId(pin.id);
                          }}
                          style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                          className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center shadow-lg transition-transform cursor-pointer ${
                            active
                              ? 'bg-[#0F5F5B] text-white scale-115 ring-4 ring-white/80'
                              : 'bg-white text-[#111318] hover:scale-110'
                          }`}
                        >
                          {idx + 1}
                        </button>
                      );
                    })}
                    <div className="absolute top-3.5 left-3.5 flex items-center gap-2">
                      <span className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur-md text-white">
                        文物纹样与结构标注（{pins.length} 处）
                      </span>
                    </div>
                  </div>

                  {/* Annotation Cards Panel */}
                  <div className="w-full lg:w-[340px] bg-white rounded-2xl border border-black/[0.07] p-4 shadow-md space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#111318] flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#0F5F5B]" /> 关键元素提取清单
                      </span>
                      <button
                        onClick={() => setAddingPinMode((v) => !v)}
                        className={`text-[11px] px-2.5 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
                          addingPinMode
                            ? 'bg-[#0F5F5B] text-white'
                            : 'bg-[#F2F3F6] text-[#111318] hover:bg-[#E5E7EC]'
                        }`}
                      >
                        {addingPinMode ? '请在左侧点击落点' : '+ 标注新元素'}
                      </button>
                    </div>
                    <div className="space-y-2 max-h-[380px] overflow-y-auto">
                      {pins.length === 0 ? (
                        <div className="text-center py-8 px-3 text-xs text-[#868C98] bg-[#FAFBFD] rounded-xl border border-dashed border-black/[0.08]">
                          暂无元素标注，点击上方「+ 标注新元素」后在左图点击落点即可添加
                        </div>
                      ) : (
                        pins.map((pin, idx) => {
                          const active = activePinId === pin.id;
                          const isEditing = editingPinId === pin.id;
                          return (
                            <div
                              key={pin.id}
                              onClick={() => setActivePinId(pin.id)}
                              className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                                active
                                  ? 'border-[#0F5F5B] bg-[#EBF5F4]/60'
                                  : 'border-black/[0.06] bg-[#FAFBFD] hover:border-black/15'
                              }`}
                            >
                              {isEditing ? (
                                <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
                                  <div className="flex items-center gap-2">
                                    <span className="w-5 h-5 rounded-full bg-[#0F5F5B] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                                      {idx + 1}
                                    </span>
                                    <input
                                      type="text"
                                      autoFocus
                                      value={editPinLabel}
                                      onChange={(e) => setEditPinLabel(e.target.value)}
                                      placeholder="标注名称"
                                      className="flex-1 px-2 py-1 rounded-lg border border-[#0F5F5B]/50 bg-white text-xs font-medium text-[#111318] focus:outline-none"
                                    />
                                  </div>
                                  <textarea
                                    rows={2}
                                    value={editPinDetail}
                                    onChange={(e) => setEditPinDetail(e.target.value)}
                                    placeholder="填写纹样特征或工艺提取说明..."
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/[0.12] bg-white text-[11px] leading-relaxed focus:outline-none focus:border-[#0F5F5B] resize-none"
                                  />
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setEditingPinId(null)}
                                      className="px-2.5 py-1 rounded-lg text-[11px] text-[#525866] hover:bg-black/5 cursor-pointer"
                                    >
                                      取消
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleSavePinEdit(pin.id)}
                                      className="px-2.5 py-1 rounded-lg bg-[#0F5F5B] text-white text-[11px] font-medium cursor-pointer"
                                    >
                                      保存
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <div className="flex items-center justify-between gap-2 mb-1">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="w-5 h-5 rounded-full bg-[#0F5F5B] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                                        {idx + 1}
                                      </span>
                                      <span className="text-xs font-semibold text-[#111318] truncate">
                                        {pin.label}
                                      </span>
                                    </div>
                                    <div
                                      className="flex items-center gap-1 shrink-0"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <button
                                        type="button"
                                        title="修改标注"
                                        onClick={() => handleStartEditPin(pin)}
                                        className="p-1 rounded-md text-[#868C98] hover:text-[#0F5F5B] hover:bg-white cursor-pointer transition-colors"
                                      >
                                        <Pencil className="w-3 h-3" />
                                      </button>
                                      <button
                                        type="button"
                                        title="删除标注"
                                        onClick={() => handleDeletePin(pin.id)}
                                        className="p-1 rounded-md text-[#868C98] hover:text-[#B91C1C] hover:bg-white cursor-pointer transition-colors"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>
                                  <p className="text-[11px] text-[#525866] leading-relaxed pl-7">{pin.detail}</p>
                                </>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              )}

              {lineartViewMode === 'vector_pair' && (
                <div className="grid grid-cols-2 gap-6 w-full max-w-[1320px]">
                  <div className="rounded-2xl overflow-hidden bg-white shadow-[0_16px_40px_rgba(17,19,24,0.1)] border border-black/[0.06] aspect-square relative">
                    <img
                      src={task.sketchImage?.url || task.artifactImage}
                      alt="参考原图"
                      className="w-full h-full object-contain bg-white"
                    />
                    <span className="absolute bottom-3 left-3 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-black/60 text-white">
                      {task.sketchImage ? `手绘稿：${task.sketchImage.name}` : '文物原型参考'}
                    </span>
                  </div>
                  <div className="rounded-2xl overflow-hidden bg-white shadow-[0_16px_40px_rgba(17,19,24,0.1)] border border-black/[0.06] aspect-square relative">
                    <img src={task.lineartImage} alt="AI 矢量线稿" className="w-full h-full object-contain p-4" />
                    <span className="absolute bottom-3 left-3 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-[#0F5F5B] text-white">
                      AI 重绘矢量线稿
                    </span>
                  </div>
                </div>
              )}

              {lineartViewMode === 'transparent' && (
                <div className="w-full max-w-[min(78vh,860px)] aspect-square rounded-2xl overflow-hidden bg-checkerboard shadow-[0_20px_50px_rgba(28,25,23,0.12)] border border-[#1C1917]/[0.07] flex items-center justify-center relative">
                  <img
                    src={task.lineartImage}
                    alt="透明通道线稿"
                    className="w-full h-full object-contain mix-blend-multiply p-6"
                  />
                  <span className="absolute top-3.5 left-3.5 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-[#111318] text-white">
                    透明通道预览
                  </span>
                </div>
              )}

              {lineartViewMode === 'touchup' && (
                <div className="w-full max-w-[min(74vh,820px)] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white/95 backdrop-blur-md px-3.5 py-2 rounded-xl border border-[#1C1917]/[0.08] shadow-xs text-xs">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setTouchupTool('pen')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                          touchupTool === 'pen'
                            ? 'bg-[#135B56] text-white'
                            : 'bg-[#F2EFE8] text-[#5C5954] hover:text-[#1A1816]'
                        }`}
                      >
                        <Pencil className="w-3 h-3" /> 补线画笔
                      </button>
                      <button
                        type="button"
                        onClick={() => setTouchupTool('eraser')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                          touchupTool === 'eraser'
                            ? 'bg-[#B91C1C] text-white'
                            : 'bg-[#F2EFE8] text-[#5C5954] hover:text-[#1A1816]'
                        }`}
                      >
                        <Eraser className="w-3 h-3" /> 去噪橡皮
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] text-[#8C877E] font-mono w-11">{touchupSize}px</span>
                      <input
                        type="range"
                        min={2}
                        max={28}
                        value={touchupSize}
                        onChange={(e) => setTouchupSize(Number(e.target.value))}
                        className="w-16 studio-slider"
                      />
                      <button
                        type="button"
                        disabled={touchupUndoCount === 0}
                        title="撤销上一笔 (Ctrl+Z)"
                        onClick={handleUndoTouchup}
                        className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#5C5954] hover:text-[#135B56] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <RotateCcw className="w-3 h-3" /> 撤销
                      </button>
                      <button
                        type="button"
                        disabled={touchupRedoCount === 0}
                        title="重做 (Ctrl+Y)"
                        onClick={handleRedoTouchup}
                        className="text-[11px] font-medium text-[#5C5954] hover:text-[#135B56] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                      >
                        重做
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const c = touchupCanvasRef.current;
                          const ctx = c?.getContext('2d');
                          if (c && ctx) {
                            const snap = ctx.getImageData(0, 0, c.width, c.height);
                            touchupUndoStackRef.current = [...touchupUndoStackRef.current.slice(-29), snap];
                            touchupRedoStackRef.current = [];
                            setTouchupUndoCount(touchupUndoStackRef.current.length);
                            setTouchupRedoCount(0);
                            ctx.clearRect(0, 0, c.width, c.height);
                          }
                          onNotify('已清空画布笔迹（可按 Ctrl+Z 撤销）');
                        }}
                        className="text-[11px] text-[#8C877E] hover:text-[#B91C1C] cursor-pointer"
                      >
                        清空
                      </button>
                      {lineartHistory.length > 0 && (
                        <button
                          type="button"
                          onClick={handleRollbackLineart}
                          className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-[#FAF8F4] border border-[#1C1917]/[0.1] text-[11px] font-medium text-[#135B56] hover:bg-[#E9F3F1] cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" /> 回退线稿
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleSaveTouchupLineart}
                        className="px-2.5 py-1 rounded-lg bg-[#135B56] hover:bg-[#0D4642] text-white text-[11px] font-medium cursor-pointer transition-colors"
                      >
                        保存修线
                      </button>
                    </div>
                  </div>
                  <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-white shadow-[0_20px_50px_rgba(28,25,23,0.12)] border border-[#1C1917]/[0.07] select-none">
                    <img
                      src={lineartHistory.length > 0 ? task.lineartImage : task.artifactImage}
                      alt="线稿局部修线底图"
                      className="w-full h-full object-contain bg-white pointer-events-none select-none"
                      style={lineartHistory.length > 0 ? undefined : { filter: 'url(#studio-ink-edge)' }}
                    />
                    <canvas
                      ref={touchupCanvasRef}
                      width={1080}
                      height={1080}
                      onPointerDown={(e) => {
                        const c = touchupCanvasRef.current;
                        const ctx = c?.getContext('2d');
                        if (!c || !ctx) return;
                        c.setPointerCapture(e.pointerId);
                        const snap = ctx.getImageData(0, 0, c.width, c.height);
                        touchupUndoStackRef.current = [...touchupUndoStackRef.current.slice(-29), snap];
                        touchupRedoStackRef.current = [];
                        setTouchupUndoCount(touchupUndoStackRef.current.length);
                        setTouchupRedoCount(0);

                        const rect = c.getBoundingClientRect();
                        const scaleX = c.width / rect.width;
                        const x = (e.clientX - rect.left) * scaleX;
                        const y = (e.clientY - rect.top) * (c.height / rect.height);
                        touchupDrawingRef.current = true;
                        touchupLastPtRef.current = { x, y };

                        const radius = (touchupSize * (touchupTool === 'eraser' ? 2.2 : 1) * scaleX) / 2;
                        ctx.fillStyle = touchupTool === 'eraser' ? '#FFFFFF' : '#1A1816';
                        ctx.beginPath();
                        ctx.arc(x, y, radius, 0, Math.PI * 2);
                        ctx.fill();
                      }}
                      onPointerMove={(e) => {
                        const c = touchupCanvasRef.current;
                        if (!c) return;
                        const rect = c.getBoundingClientRect();
                        setTouchupCursor({
                          x: e.clientX - rect.left,
                          y: e.clientY - rect.top,
                          visible: true,
                        });
                        if (!touchupDrawingRef.current || !touchupLastPtRef.current) return;
                        const ctx = c.getContext('2d');
                        if (!ctx) return;
                        const scaleX = c.width / rect.width;
                        const x = (e.clientX - rect.left) * scaleX;
                        const y = (e.clientY - rect.top) * (c.height / rect.height);
                        const prev = touchupLastPtRef.current;
                        const midX = (prev.x + x) / 2;
                        const midY = (prev.y + y) / 2;

                        ctx.lineCap = 'round';
                        ctx.lineJoin = 'round';
                        ctx.lineWidth = touchupSize * (touchupTool === 'eraser' ? 2.2 : 1) * scaleX;
                        ctx.strokeStyle = touchupTool === 'eraser' ? '#FFFFFF' : '#1A1816';
                        ctx.beginPath();
                        ctx.moveTo(prev.x, prev.y);
                        ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
                        ctx.lineTo(x, y);
                        ctx.stroke();
                        touchupLastPtRef.current = { x, y };
                      }}
                      onPointerUp={(e) => {
                        const c = touchupCanvasRef.current;
                        if (c && c.hasPointerCapture(e.pointerId)) {
                          c.releasePointerCapture(e.pointerId);
                        }
                        touchupDrawingRef.current = false;
                        touchupLastPtRef.current = null;
                      }}
                      onPointerLeave={() => {
                        setTouchupCursor((prev) => ({ ...prev, visible: false }));
                        if (!touchupDrawingRef.current) touchupLastPtRef.current = null;
                      }}
                      className="absolute inset-0 w-full h-full cursor-none touch-none"
                    />
                    {touchupCursor.visible && (
                      <div
                        className="pointer-events-none absolute z-20 rounded-full -translate-x-1/2 -translate-y-1/2"
                        style={{
                          left: touchupCursor.x,
                          top: touchupCursor.y,
                          width: Math.max(8, touchupSize * (touchupTool === 'eraser' ? 2.2 : 1)),
                          height: Math.max(8, touchupSize * (touchupTool === 'eraser' ? 2.2 : 1)),
                          border:
                            touchupTool === 'eraser'
                              ? '1.5px dashed rgba(185, 28, 28, 0.9)'
                              : '1.5px solid rgba(19, 91, 86, 0.95)',
                          backgroundColor:
                            touchupTool === 'eraser'
                              ? 'rgba(255, 255, 255, 0.45)'
                              : 'rgba(19, 91, 86, 0.12)',
                          boxShadow: '0 0 0 1px rgba(255,255,255,0.85)',
                        }}
                      />
                    )}
                    <span className="absolute bottom-3 left-3 text-[10px] font-medium px-2.5 py-1 rounded-lg bg-[#1A1816]/65 backdrop-blur-md text-white pointer-events-none">
                      按住左键丝滑补线或擦除 · Ctrl+Z 撤销 · Ctrl+Y 重做 · [ / ] 调粗细
                    </span>
                  </div>
                </div>
              )}
              </>
              )}

              {/* Floating Bottom Canvas Mode Pill */}
              <div className="mt-6 inline-flex flex-wrap items-center gap-1 bg-white/92 backdrop-blur-md p-1.5 rounded-2xl shadow-[0_8px_28px_rgba(28,25,23,0.1)] border border-[#1C1917]/[0.08]">
                {(
                  [
                    { id: 'aligned', label: '像素对齐校对' },
                    { id: 'touchup', label: '局部修线' },
                    { id: 'pins', label: '元素标注' },
                    { id: 'vector_pair', label: '原图 / 矢量并排' },
                    { id: 'transparent', label: '透明通道' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    onClick={() => setLineartViewMode(mode.id)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-all ${
                      lineartViewMode === mode.id
                        ? 'bg-[#135B56] text-white shadow-[0_2px_8px_rgba(19,91,86,0.25)]'
                        : 'text-[#5C5954] hover:text-[#1A1816] hover:bg-[#F5F3EE]'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </section>
          </>
        )}

        {/* ---------- STAGE 02: CONCEPT GENERATION, MULTI-IMAGE LIGHTING & ART TYPOGRAPHY ---------- */}
        {activeStage === 'concept' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Stage 02 Studio Sub-Mode Switcher (Grouped: Core Flow vs Creative Extensions) */}
            <div className="h-12 shrink-0 bg-[#FAF9F5]/95 border-b border-[#1C1917]/[0.06] px-5 flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1.5">
                <div className="inline-flex items-center gap-1 bg-[#EFECE5]/90 p-1 rounded-xl">
                  <span className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[#8C877E]">
                    主线
                  </span>
                  <button
                    type="button"
                    onClick={() => setConceptSubMode('generate')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-all ${
                      conceptSubMode === 'generate'
                        ? 'bg-white text-[#1A1816] shadow-[0_1px_3px_rgba(28,25,23,0.08)]'
                        : 'text-[#6E6A63] hover:text-[#1A1816]'
                    }`}
                  >
                    <Wand2 className="w-3.5 h-3.5 text-[#0F5F5B]" /> 概念生图
                  </button>
                </div>

                <span className="w-px h-4 bg-[#1C1917]/[0.1] mx-0.5" />

                <div className="inline-flex items-center gap-1 bg-[#EFECE5]/65 p-1 rounded-xl">
                  <span className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[#8C877E]">
                    拓展工具
                  </span>
                  <button
                    type="button"
                    onClick={() => setConceptSubMode('inspiration')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-all ${
                      conceptSubMode === 'inspiration'
                        ? 'bg-white text-[#111318] shadow-2xs'
                        : 'text-[#525866] hover:text-[#111318]'
                    }`}
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-[#108962]" /> 灵感对话
                  </button>
                  <button
                    type="button"
                    onClick={() => setConceptSubMode('lighting')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-all ${
                      conceptSubMode === 'lighting'
                        ? 'bg-white text-[#111318] shadow-2xs'
                        : 'text-[#525866] hover:text-[#111318]'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5 text-[#A97C36]" /> 多图融图打光
                  </button>
                  <button
                    type="button"
                    onClick={() => setConceptSubMode('typography')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-all ${
                      conceptSubMode === 'typography'
                        ? 'bg-white text-[#111318] shadow-2xs'
                        : 'text-[#525866] hover:text-[#111318]'
                    }`}
                  >
                    <Type className="w-3.5 h-3.5 text-[#6E49B8]" /> 国风艺术字
                    {workflowPreset.recommendedConceptTab === 'typography' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#135B56]" title="当前品类推荐" />
                    )}
                  </button>
                </div>
              </div>
              <span className="text-[11px] text-[#7A756D] hidden xl:inline truncate max-w-[380px]">
                {workflowPreset.tip}
              </span>
            </div>

            {/* Keep Stage 02 sub-tools mounted via CSS hidden so switching tabs never loses conversation or draft state! */}
            <div className={conceptSubMode === 'lighting' ? 'flex-1 flex overflow-hidden' : 'hidden'}>
              <MultiImageLightingPanel
                key={task.id}
                task={task}
                defaultSubjectImage={masterConcept?.image || task.artifactImage}
                onOpenLightbox={(src, title) => setLightbox({ src, title })}
                onNotify={onNotify}
                onSaveAsConcept={async (dataUrl, title, prompt) => {
                  let imageUrl = dataUrl;
                  try {
                    const saved = await api.uploadDataUrl(dataUrl, 'lighting');
                    imageUrl = saved.url;
                  } catch {
                    // keep dataUrl fallback
                  }
                  const newVariant: ConceptVariant = {
                    id: `c-lit-${Date.now()}`,
                    title,
                    styleTag: '多图融图打光',
                    image: imageUrl,
                    modelId: 'liblib',
                    prompt,
                    seed: Math.floor(10000000 + Math.random() * 89999999),
                    aspectRatio: '1:1',
                    createdAt: '刚刚',
                  };
                  const snap = {
                    id: `v-lit-${Date.now()}`,
                    version: `v2.${(task.versions?.length || 0) + 1}`,
                    stage: 'concept' as DesignStage,
                    title: `多图融图打光 · ${title}`,
                    image: imageUrl,
                    modelId: 'liblib' as ModelId,
                    author: currentUserName || assignee.name,
                    timestamp: '刚刚',
                    note: prompt.slice(0, 90),
                  };
                  onUpdateTask({
                    ...task,
                    concepts: [newVariant, ...task.concepts],
                    versions: [snap, ...(task.versions || [])],
                  });
                  setConceptSubMode('generate');
                  onNotify(`已保存融图打光成果「${title}」到概念方案与项目历史版本`);
                }}
              />
            </div>

            <div className={conceptSubMode === 'typography' ? 'flex-1 flex overflow-hidden' : 'hidden'}>
              <ArtTypographyPanel
                key={task.id}
                task={task}
                onNotify={onNotify}
                onSaveAsConcept={async (dataUrl, title, prompt) => {
                  let imageUrl = dataUrl;
                  try {
                    const saved = await api.uploadDataUrl(dataUrl, 'typo');
                    imageUrl = saved.url;
                  } catch {
                    // keep dataUrl fallback
                  }
                  const newVariant: ConceptVariant = {
                    id: `c-type-${Date.now()}`,
                    title,
                    styleTag: '国风艺术字',
                    image: imageUrl,
                    modelId: 'jimeng',
                    prompt,
                    seed: Math.floor(10000000 + Math.random() * 89999999),
                    aspectRatio: '1:1',
                    createdAt: '刚刚',
                  };
                  const snap = {
                    id: `v-type-${Date.now()}`,
                    version: `v2.${(task.versions?.length || 0) + 1}`,
                    stage: 'concept' as DesignStage,
                    title: `国风艺术字 · ${title}`,
                    image: imageUrl,
                    modelId: 'jimeng' as ModelId,
                    author: currentUserName || assignee.name,
                    timestamp: '刚刚',
                    note: prompt.slice(0, 90),
                  };
                  onUpdateTask({
                    ...task,
                    concepts: [newVariant, ...task.concepts],
                    versions: [snap, ...(task.versions || [])],
                  });
                  setConceptSubMode('generate');
                  onNotify(`已保存国风艺术字「${title}」到当前项目方案与历史版本`);
                }}
              />
            </div>

            <div className={conceptSubMode === 'inspiration' ? 'flex-1 flex overflow-hidden' : 'hidden'}>
              <InspirationChatPanel
                key={task.id}
                task={task}
                onAiCallCompleted={onAiCallCompleted}
                onNotify={onNotify}
                onApplyPrompt={(suggested) => {
                  setPromptText(suggested);
                  setConceptSubMode('generate');
                  onNotify('已将创意提示词同步至生图面板与项目上下文');
                }}
              />
            </div>

            {conceptSubMode === 'generate' && (
            <div className="flex-1 flex overflow-hidden">
            <aside className="w-[364px] shrink-0 bg-white border-r border-black/[0.07] p-5 overflow-y-auto space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#111318]">生成引擎</h2>
                <button
                  onClick={onJumpToKnowledge}
                  className="text-xs font-medium text-[#0F5F5B] hover:underline cursor-pointer"
                >
                  从知识库引入
                </button>
              </div>

              {/* Dynamic Engines Selector (Auto-includes newly added custom models!) */}
              <div className="flex flex-wrap gap-1.5">
                {models.map((m) => {
                  const selected = selectedModel === m.id;
                  return (
                    <button
                      key={m.id}
                      disabled={!m.enabled}
                      onClick={() => {
                        setSelectedModel(m.id);
                        setSelectedModelVersion(defaultVersionForProvider(m.id, 'image'));
                        setIsAutoRouted(false);
                      }}
                      className={`py-1.5 px-2.5 rounded-xl border text-center transition-all cursor-pointer disabled:opacity-40 flex-1 min-w-[60px] ${
                        selected
                          ? 'border-[#0F5F5B] bg-[#EBF5F4] text-[#0F5F5B]'
                          : 'border-black/[0.08] bg-white text-[#525866] hover:bg-[#F5F6F8]'
                      }`}
                    >
                      <div className="text-[11px] font-semibold truncate">{m.shortName}</div>
                    </button>
                  );
                })}
              </div>

              {/* Quick Operation Templates (常用操作模板化) */}
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-[#525866]">文创场景模板</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {QUICK_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        const targetEngine = models.find((m) => m.id === tpl.model);
                        if (targetEngine?.enabled) {
                          setSelectedModel(tpl.model);
                          setSelectedModelVersion(defaultVersionForProvider(tpl.model, 'image'));
                          setIsAutoRouted(false);
                        }
                        setPromptText(tpl.prompt);
                        onNotify(
                          targetEngine?.enabled
                            ? `已套用模板「${tpl.label}」，自动切换至 ${targetEngine.shortName}`
                            : `已套用模板「${tpl.label}」（${targetEngine?.shortName ?? ''} 已停用，沿用当前引擎）`
                        );
                      }}
                      className="text-left px-2.5 py-2 rounded-xl border border-black/[0.07] bg-[#FAFBFD] hover:border-[#0F5F5B]/50 hover:bg-[#EBF5F4]/40 text-[11px] font-medium text-[#111318] cursor-pointer transition-colors truncate"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Reference Constraints + Local Image Upload */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#525866]">参考图约束</span>
                  <label className="text-[11px] font-medium text-[#0F5F5B] hover:underline cursor-pointer">
                    + 上传参考图
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          const url = await uploadAssetFile(f);
                          onUpdateTask({
                            ...task,
                            customRefImage: { name: f.name, url },
                          });
                          onNotify(`已上传并挂载本地参考图「${f.name}」`);
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex items-center justify-between gap-1.5 p-2 rounded-xl border border-black/[0.08] bg-[#FAFBFD]">
                    <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!task.artifactImage}
                        checked={useArtifactRef && !!task.artifactImage}
                        onChange={(e) => setUseArtifactRef(e.target.checked)}
                        className="accent-[#0F5F5B]"
                      />
                      {task.artifactImage ? (
                        <img src={task.artifactImage} alt="原型" className="w-7 h-7 rounded-md object-cover shrink-0" />
                      ) : (
                        <div className="w-7 h-7 rounded-md bg-[#ECEEF2] shrink-0" />
                      )}
                      <span className="text-xs font-medium text-[#111318] truncate">
                        {task.artifactImage ? '文物原图' : '无原图'}
                      </span>
                    </label>
                    {task.artifactImage && (
                      <button
                        type="button"
                        title="查看文物原图"
                        onClick={() =>
                          setLightbox({ src: task.artifactImage, title: task.artifactFileName || task.artifactName, subtitle: '文物原型参考图' })
                        }
                        className="p-1 text-[#868C98] hover:text-[#0F5F5B] cursor-pointer shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1.5 p-2 rounded-xl border border-black/[0.08] bg-[#FAFBFD]">
                    <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useLineartControl}
                        onChange={(e) => setUseLineartControl(e.target.checked)}
                        className="accent-[#0F5F5B]"
                      />
                      <img src={task.lineartImage} alt="线稿" className="w-7 h-7 rounded-md object-contain bg-white shrink-0" />
                      <span className="text-xs font-medium text-[#111318] truncate">轮廓线稿</span>
                    </label>
                    <button
                      type="button"
                      title="查看线稿原图"
                      onClick={() =>
                        setLightbox({ src: task.lineartImage, title: `${task.artifactName} · 轮廓线稿`, subtitle: '阶段 01 线稿约束图' })
                      }
                      className="p-1 text-[#868C98] hover:text-[#0F5F5B] cursor-pointer shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {task.customRefImage && (
                  <div className="flex items-center justify-between p-2 rounded-xl border border-[#0F5F5B]/30 bg-[#EBF5F4]/40 text-xs gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setLightbox({
                          src: task.customRefImage!.url,
                          title: task.customRefImage!.name,
                          subtitle: '已上传的自定义参考原图',
                        })
                      }
                      className="flex items-center gap-2 min-w-0 text-left cursor-pointer group"
                    >
                      <img src={task.customRefImage.url} alt="自定义参考" className="w-8 h-8 rounded object-cover shrink-0 bg-white" />
                      <div className="min-w-0">
                        <div className="truncate text-[#111318] font-medium">{task.customRefImage.name}</div>
                        <div className="text-[10px] text-[#0F5F5B] group-hover:underline">点击查看原图</div>
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title="查看原图"
                        onClick={() =>
                          setLightbox({
                            src: task.customRefImage!.url,
                            title: task.customRefImage!.name,
                            subtitle: '已上传的自定义参考原图',
                          })
                        }
                        className="p-1 text-[#0F5F5B] hover:bg-white rounded cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="删除参考图"
                        onClick={() => {
                          onUpdateTask({ ...task, customRefImage: undefined });
                          onNotify('已删除自定义参考图');
                        }}
                        className="p-1 text-[#868C98] hover:text-[#B91C1C] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Prompt Box */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#525866]">设计提示词</label>
                  <button
                    type="button"
                    onClick={handleChatGPTRefine}
                    disabled={isRefiningPrompt}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F5F5B] hover:underline cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    {isRefiningPrompt ? '润色中...' : 'ChatGPT 润色'}
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  className="w-full p-3 rounded-xl border border-black/[0.1] text-xs leading-relaxed focus:outline-none focus:border-[#0F5F5B] resize-none"
                />
                {pins.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    <span className="text-[10px] text-[#8C877E]">继承 01 标注（点击插入）：</span>
                    {pins.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          if (!promptText.includes(p.label)) {
                            setPromptText((prev) => `${prev.trim().replace(/[，,]$/, '')}，${p.label}`);
                            onNotify(`已将标注「${p.label}」插入设计提示词`);
                          }
                        }}
                        className="px-2 py-0.5 rounded-md bg-[#E9F3F1] hover:bg-[#D7EBE8] text-[#135B56] text-[10px] font-medium cursor-pointer transition-colors"
                      >
                        + {p.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Negative Prompt Box (PRD 4.2) */}
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[#868C98]">反向提示词（排除干扰元素）</label>
                <input
                  type="text"
                  value={negativePrompt}
                  onChange={(e) => setNegativePrompt(e.target.value)}
                  placeholder="例：纹样变形、杂乱背景、廉价反光..."
                  className="w-full px-3 py-2 rounded-xl border border-black/[0.08] bg-[#FAFBFD] text-[11px] text-[#525866] focus:outline-none focus:border-[#0F5F5B] focus:bg-white"
                />
              </div>

              {/* External Model Data Security Policy Indicator */}
              {task.authScope === 'project_only' && (
                <button
                  type="button"
                  onClick={() => setShowSecurityPolicy((v) => !v)}
                  className="w-full text-left px-3 py-2 rounded-xl bg-[#F7F8FA] hover:bg-[#EFF2F5] text-[11px] text-[#525866] flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#0F5F5B] shrink-0" />
                    馆方受限素材外发保护已开启
                  </span>
                  <span className="text-[#0F5F5B] font-medium">{showSecurityPolicy ? '收起' : '策略'}</span>
                </button>
              )}
              {showSecurityPolicy && (
                <div className="p-3 rounded-xl bg-[#EBF5F4]/60 text-[11px] text-[#0F5F5B] space-y-1 leading-relaxed">
                  <div>· 第三方接口走企业 API 通道，不参与模型再训练</div>
                  <div>· 原图自动去除 EXIF 与馆藏编号水印后传输</div>
                  <div>· 生成结果仅归档至本项目授权空间</div>
                </div>
              )}

              <button
                onClick={handleGenerateConcept}
                disabled={isGeneratingConcept}
                className="w-full py-2.5 rounded-xl bg-[#0F5F5B] hover:bg-[#0B4A47] text-white text-xs font-medium flex items-center justify-center gap-2 shadow-xs cursor-pointer disabled:opacity-60 transition-colors"
              >
                <Wand2 className={`w-4 h-4 ${isGeneratingConcept ? 'animate-pulse' : ''}`} />
                {isGeneratingConcept
                  ? '生成中...'
                  : `使用 ${models.find((m) => m.id === selectedModel)?.shortName} 生成方案`}
              </button>
            </aside>

            {/* Right 2x2 Visual Concept Gallery + Side-by-Side Compare + Quick Bookmark */}
            <section className="flex-1 bg-studio-grid p-6 overflow-y-auto">
              <div className="max-w-[960px] mx-auto space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-sm font-semibold text-[#111318]">
                      概念方案（{task.concepts.length}）
                    </h3>
                    <button
                      type="button"
                      onClick={() => setOnlyStarredConcepts((v) => !v)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                        onlyStarredConcepts
                          ? 'bg-[#FEF6E7] text-[#A97C36] border border-[#A97C36]/30'
                          : 'bg-white text-[#525866] border border-black/[0.07] hover:text-[#111318]'
                      }`}
                    >
                      <Star className={`w-3 h-3 ${onlyStarredConcepts ? 'fill-[#A97C36]' : ''}`} />
                      已收藏 ({starredConceptIds.length})
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={(onlyStarredConcepts ? starredConceptIds.length : task.concepts.length) === 0}
                      onClick={() => {
                        const list = onlyStarredConcepts
                          ? task.concepts.filter((c) => starredConceptIds.includes(c.id))
                          : task.concepts;
                        if (list.length === 0) return;
                        list.forEach((c, idx) => {
                          setTimeout(() => {
                            const a = document.createElement('a');
                            a.href = c.image;
                            a.download = `${task.code}_方案${idx + 1}_${c.title}.png`;
                            a.click();
                          }, idx * 180);
                        });
                        onNotify(`已触发批量导出 ${list.length} 张概念方案图`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-black/[0.07] hover:border-[#0F5F5B]/45 hover:text-[#0F5F5B] text-xs font-medium text-[#525866] cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <Download className="w-3.5 h-3.5" />
                      批量导出 ({onlyStarredConcepts ? starredConceptIds.length : task.concepts.length})
                    </button>
                    <button
                      disabled={compareIds.length < 2}
                      onClick={() => setShowCompareModal(true)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                        compareIds.length === 2
                          ? 'bg-[#111318] text-white shadow-xs'
                          : 'bg-white text-[#868C98] border border-black/[0.07] cursor-not-allowed'
                      }`}
                    >
                      <Columns2 className="w-3.5 h-3.5" />
                      并排对照 ({compareIds.length}/2)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {task.concepts
                    .filter((c) => !onlyStarredConcepts || starredConceptIds.includes(c.id))
                    .map((c) => {
                    const isMaster = c.id === masterConcept?.id;
                    const isComparing = compareIds.includes(c.id);
                    const isStarred = starredConceptIds.includes(c.id);
                    const modelBadge = models.find((m) => m.id === c.modelId);
                    return (
                      <div
                        key={c.id}
                        className={`group bg-white rounded-2xl overflow-hidden transition-all shadow-[0_2px_10px_rgba(17,19,24,0.06)] ${
                          isMaster
                            ? 'ring-2 ring-[#0F5F5B]'
                            : isComparing
                              ? 'ring-2 ring-[#111318]'
                              : 'border border-black/[0.06] hover:shadow-[0_12px_28px_rgba(17,19,24,0.1)]'
                        }`}
                      >
                        <div className="relative aspect-[4/3] bg-[#F2F3F6] overflow-hidden">
                          <img
                            src={c.image}
                            alt={c.title}
                            onClick={() =>
                              setLightbox({
                                src: c.image,
                                title: c.title,
                                subtitle: `${modelBadge?.name ?? ''} · Seed #${c.seed}`,
                              })
                            }
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 cursor-zoom-in"
                          />
                          <div className="absolute top-3 left-3 flex items-center gap-1.5">
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-md text-white">
                              {modelBadge?.shortName}
                            </span>
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-white/88 backdrop-blur-md text-[#111318]">
                              #{c.seed}
                            </span>
                          </div>

                          <div className="absolute top-3 right-3 flex items-center gap-1.5">
                            <button
                              type="button"
                              title={isStarred ? '取消收藏' : '收藏方案'}
                              onClick={() =>
                                setStarredConceptIds((prev) =>
                                  prev.includes(c.id)
                                    ? prev.filter((id) => id !== c.id)
                                    : [...prev, c.id]
                                )
                              }
                              className={`p-1 rounded-md backdrop-blur-md cursor-pointer transition-colors ${
                                isStarred
                                  ? 'bg-[#FEF6E7] text-[#A97C36]'
                                  : 'bg-white/88 text-[#525866] hover:bg-white'
                              }`}
                            >
                              <Star className={`w-3 h-3 ${isStarred ? 'fill-[#A97C36]' : ''}`} />
                            </button>
                            <button
                              type="button"
                              title="勾选加入并排对照"
                              onClick={() => toggleCompare(c.id)}
                              className={`text-[10px] font-medium px-2 py-0.5 rounded-md backdrop-blur-md cursor-pointer transition-colors ${
                                isComparing
                                  ? 'bg-[#111318] text-white'
                                  : 'bg-white/88 text-[#111318] hover:bg-white'
                              }`}
                            >
                              {isComparing ? '已选对比' : '+ 对比'}
                            </button>
                            {isMaster && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#0F5F5B] text-white">
                                <Lock className="w-2.5 h-2.5" /> 主方案
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="p-4 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#111318] truncate">{c.title}</div>
                            <div className="text-[11px] text-[#868C98] mt-0.5 truncate">
                              {c.styleTag} · {c.createdAt}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              title="一键收藏入知识库"
                              onClick={() => handleQuickArchiveConcept(c)}
                              className="p-2 rounded-xl border border-black/[0.08] text-[#525866] hover:text-[#0F5F5B] hover:border-[#0F5F5B]/40 cursor-pointer transition-colors"
                            >
                              <BookmarkPlus className="w-3.5 h-3.5" />
                            </button>
                            {task.concepts.length > 1 && (
                              <button
                                type="button"
                                title="删除此方案"
                                onClick={() => handleDeleteConcept(c.id)}
                                className="p-2 rounded-xl border border-black/[0.08] text-[#868C98] hover:text-[#B91C1C] hover:border-[#B91C1C]/40 cursor-pointer transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              onClick={() => handleSelectMaster(c)}
                              className={`px-3 py-2 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                                isMaster
                                  ? 'bg-[#0F5F5B] text-white hover:bg-[#0B4A47]'
                                  : 'bg-[#F2F3F6] text-[#111318] hover:bg-[#111318] hover:text-white'
                              }`}
                            >
                              {isMaster ? '去深化出图' : '设为主方案'}
                            </button>
                          </div>
                        </div>

                        {/* Direct Step-to-Step Handoff Bar on Every Stage 02 Card */}
                        <div className="px-4 py-2 bg-[#FAF8F4] border-t border-[#1C1917]/[0.05] flex items-center justify-between gap-1.5 text-[10.5px]">
                          <span className="text-[#8C877E] shrink-0">直接送往</span>
                          <div className="flex items-center gap-1 flex-wrap justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                handleHandoffAsset('inpaint', {
                                  id: c.id,
                                  label: c.title,
                                  tag: c.styleTag,
                                  url: c.image,
                                })
                              }
                              className="px-2 py-0.5 rounded-md bg-white border border-[#1C1917]/[0.08] text-[#4B4843] hover:border-[#135B56] hover:text-[#135B56] cursor-pointer transition-colors"
                            >
                              局部重绘
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleHandoffAsset('multiview', {
                                  id: c.id,
                                  label: c.title,
                                  tag: c.styleTag,
                                  url: c.image,
                                })
                              }
                              className="px-2 py-0.5 rounded-md bg-white border border-[#1C1917]/[0.08] text-[#4B4843] hover:border-[#135B56] hover:text-[#135B56] cursor-pointer transition-colors"
                            >
                              出三视图
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleHandoffAsset('packaging', {
                                  id: c.id,
                                  label: c.title,
                                  tag: c.styleTag,
                                  url: c.image,
                                  isTypography: c.styleTag.includes('艺术字'),
                                })
                              }
                              className="px-2 py-0.5 rounded-md bg-white border border-[#1C1917]/[0.08] text-[#4B4843] hover:border-[#135B56] hover:text-[#135B56] cursor-pointer transition-colors"
                            >
                              {c.styleTag.includes('艺术字') ? '贴到包装' : '延包装'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleHandoffAsset('video', {
                                  id: c.id,
                                  label: c.title,
                                  tag: c.styleTag,
                                  url: c.image,
                                })
                              }
                              className="px-2 py-0.5 rounded-md bg-white border border-[#1C1917]/[0.08] text-[#4B4843] hover:border-[#135B56] hover:text-[#135B56] cursor-pointer transition-colors"
                            >
                              做视频
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
            </div>
            )}
          </div>
        )}

        {/* ---------- STAGE 03: CONSISTENCY LOCK, TARGETED FIX & DEEPENING ---------- */}
        {activeStage === 'deepen' && (
          <>
            <aside className="w-[356px] shrink-0 bg-[#FCFBF8] border-r border-[#1C1917]/[0.07] p-5 overflow-y-auto space-y-5">
              {/* Inherited Master Anchor from Stage 02 (Unifies 02 -> 03 Context!) */}
              <div className="p-3 rounded-2xl bg-white border border-[#135B56]/20 shadow-[0_2px_10px_rgba(19,91,86,0.05)] flex items-center gap-3">
                {masterConcept?.image || task.artifactImage ? (
                  <img
                    src={masterConcept?.image || task.artifactImage}
                    alt={masterConcept?.title || task.title}
                    onClick={() =>
                      setLightbox({
                        src: masterConcept?.image || task.artifactImage,
                        title: `02 步锁定主方案 · ${masterConcept?.title || task.title}`,
                      })
                    }
                    className="w-12 h-12 rounded-xl object-cover border border-black/[0.06] shrink-0 cursor-zoom-in"
                  />
                ) : null}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#E9F3F1] text-[#135B56]">
                      承接自 02 步主方案
                    </span>
                    <button
                      type="button"
                      onClick={() => onChangeStage('concept')}
                      className="text-[10.5px] text-[#7A756D] hover:text-[#135B56] hover:underline cursor-pointer shrink-0"
                    >
                      更换主方案
                    </button>
                  </div>
                  <div className="text-xs font-semibold text-[#1A1816] truncate mt-1">
                    {masterConcept?.title || task.title}
                  </div>
                  <div className="text-[10px] text-[#8C877E] font-mono truncate">
                    Seed #{task.consistency.seedLock} · 特征档案已锁定
                  </div>
                </div>
              </div>

              {/* Packaging Extension Prompt & Regeneration Console (surfaced at TOP when on packaging tab!) */}
              {deepenSubTab === 'packaging' && (
                <div className="p-4 rounded-2xl bg-white border border-[#135B56]/25 shadow-[0_4px_18px_rgba(19,91,86,0.08)] space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#1A1816] flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5 text-[#135B56]" />
                      包装延伸重绘控制台
                    </span>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#E9F3F1] text-[#135B56]">
                      沿用主色卡
                    </span>
                  </div>

                  {/* Inherited Art Typography from Stage 02 (if created or handed off!) */}
                  {pkgArtTypoOverlay && (
                    <div className="p-2 rounded-xl bg-[#FAF8F4] border border-[#135B56]/25 flex items-center gap-2.5">
                      <img
                        src={pkgArtTypoOverlay.url}
                        alt={pkgArtTypoOverlay.title}
                        className="w-9 h-9 rounded-lg object-cover border border-black/[0.08] shrink-0 bg-white"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-semibold text-[#135B56]">已承接 02 步视觉/艺术字</div>
                        <div className="text-[11px] text-[#1A1816] truncate">{pkgArtTypoOverlay.title}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPkgArtTypoOverlay(null)}
                        className="text-[10px] text-[#8C877E] hover:text-[#B91C1C] cursor-pointer shrink-0"
                      >
                        移除
                      </button>
                    </div>
                  )}

                  {/* Box Structure */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-[#5C5954]">1. 盒型结构</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['天地盖硬盒', '抽屉式礼盒', '翻盖磁吸盒', '手提礼袋套装'] as const).map((box) => (
                        <button
                          key={box}
                          type="button"
                          onClick={() => {
                            setPkgBoxType(box);
                            setPkgPrompt(
                              `沿用「${task.artifactName}」主方案色卡与核心矢量纹样，高端博物馆文创${box}包装，${pkgCraft}，丝绸内衬，极简留白与朱砂印章，棚拍柔和自然光`
                            );
                          }}
                          className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-medium cursor-pointer transition-all ${
                            pkgBoxType === box
                              ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56]'
                              : 'border-[#1C1917]/[0.08] text-[#5C5954] hover:bg-[#FAF8F4]'
                          }`}
                        >
                          {box}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Paper & Craft */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-[#5C5954]">2. 纸张与印后工艺</div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        '特种纸烫金 + 浮雕激凸',
                        '青瓷压纹 + 哑光金线',
                        '宣纸触感 + 镂空开窗',
                        '黑金暗纹 + 丝带封口',
                      ].map((craft) => (
                        <button
                          key={craft}
                          type="button"
                          onClick={() => {
                            setPkgCraft(craft);
                            setPkgPrompt(
                              `沿用「${task.artifactName}」主方案色卡与核心矢量纹样，高端博物馆文创${pkgBoxType}包装，${craft}，米白丝绸内衬，棚拍柔和自然光`
                            );
                          }}
                          className={`px-2 py-1 rounded-lg text-[10.5px] border cursor-pointer transition-all ${
                            pkgCraft === craft
                              ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56] font-medium'
                              : 'border-[#1C1917]/[0.08] bg-[#FAF8F4] text-[#5C5954] hover:border-[#135B56]/35'
                          }`}
                        >
                          {craft}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Engine */}
                  <div className="space-y-1">
                    <div className="text-[11px] font-medium text-[#5C5954]">3. 生成引擎</div>
                    <div className="flex flex-wrap gap-1.5">
                      {models
                        .filter((m) => m.enabled)
                        .map((mObj) => (
                          <button
                            key={mObj.id}
                            type="button"
                            onClick={() => setPkgModel(mObj.id)}
                            className={`py-1.5 px-2.5 rounded-xl border text-[11px] font-medium cursor-pointer transition-all flex-1 min-w-[64px] ${
                              pkgModel === mObj.id
                                ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56]'
                                : 'border-[#1C1917]/[0.08] text-[#5C5954] hover:bg-[#FAF8F4]'
                            }`}
                          >
                            {mObj.shortName}
                          </button>
                        ))}
                    </div>
                  </div>

                  {/* Prompt */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#5C5954]">
                      4. 包装提示词（不满意可直接修改重做）
                    </label>
                    <textarea
                      rows={3}
                      value={pkgPrompt}
                      onChange={(e) => setPkgPrompt(e.target.value)}
                      placeholder="输入你想要的礼盒材质、开盒方式、构图、烫金题字位置..."
                      className="w-full p-2.5 rounded-xl border border-[#1C1917]/[0.1] bg-[#FCFBF8] text-xs leading-relaxed focus:outline-none focus:border-[#135B56] resize-none"
                    />
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={isGeneratingPkg}
                      onClick={handleGeneratePackaging}
                      className="studio-btn-primary w-full py-2.5 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {isGeneratingPkg ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      {isGeneratingPkg ? '正在按提示词生成包装...' : '按提示词重新生成包装'}
                    </button>

                    <label className="w-full py-2 rounded-xl border border-dashed border-[#1C1917]/[0.16] hover:border-[#135B56] bg-[#FAF8F4] text-[11px] font-medium text-[#5C5954] hover:text-[#135B56] flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      上传自有包装参考 / 刀模图替换
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            const url = await uploadAssetFile(f);
                            setPkgHistory((prev) => [
                              { id: `pkg-up-${Date.now()}`, url, label: `本地上传 · ${f.name.slice(0, 8)}` },
                              ...prev,
                            ]);
                            onUpdateTask({ ...task, packagingImage: url });
                            onNotify(`已上传并更新包装参考图「${f.name}」`);
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* Multiview Prompt & Regeneration Console (surfaced at TOP when on multiview tab!) */}
              {deepenSubTab === 'multiview' && (
                <div className="p-4 rounded-2xl bg-white border border-[#135B56]/25 shadow-[0_4px_18px_rgba(19,91,86,0.08)] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#1A1816] flex items-center gap-1.5">
                      <Grid className="w-3.5 h-3.5 text-[#135B56]" />
                      同源三视图重出控制台
                    </span>
                    <span className="text-[10px] font-mono text-[#135B56] bg-[#E9F3F1] px-2 py-0.5 rounded-full">
                      Seed {task.consistency.seedLock}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['四视角+组件拆解', '正/侧/背工程三视图', '材质微距多角度'] as const).map((lay) => (
                      <button
                        key={lay}
                        type="button"
                        onClick={() => {
                          setMvLayout(lay);
                          setMvPrompt(
                            `基于主方案（Seed ${task.consistency.seedLock}）生成严格等比例同源${lay}，保持全部不可变元素零漂移，纯白底工业棚拍`
                          );
                        }}
                        className={`px-1.5 py-1.5 rounded-lg border text-[10px] font-medium cursor-pointer transition-all truncate ${
                          mvLayout === lay
                            ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56]'
                            : 'border-[#1C1917]/[0.08] text-[#5C5954] hover:bg-[#FAF8F4]'
                        }`}
                      >
                        {lay}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    value={mvPrompt}
                    onChange={(e) => setMvPrompt(e.target.value)}
                    placeholder="可调整视角要求、比例约束或细节补充..."
                    className="w-full p-2.5 rounded-xl border border-[#1C1917]/[0.1] bg-[#FCFBF8] text-xs leading-relaxed focus:outline-none focus:border-[#135B56] resize-none"
                  />
                  <button
                    type="button"
                    disabled={isGeneratingMv}
                    onClick={handleGenerateMultiview}
                    className="studio-btn-primary w-full py-2 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {isGeneratingMv ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    {isGeneratingMv ? '正在重新生成三视图...' : '按提示词重新生成三视图'}
                  </button>
                </div>
              )}

              {/* When in Inpaint sub-tab, surface the Inpaint Controls RIGHT AT THE TOP (zero scrolling!) */}
              {deepenSubTab === 'inpaint' && (
                <div className="p-4 rounded-2xl bg-white border border-[#135B56]/25 shadow-[0_4px_18px_rgba(19,91,86,0.08)] space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#1A1816] flex items-center gap-1.5">
                      <Paintbrush className="w-3.5 h-3.5 text-[#135B56]" />
                      局部重绘控制台
                    </span>
                    <span
                      className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                        hasPaintedMask
                          ? 'bg-[#E9F3F1] text-[#135B56]'
                          : 'bg-[#FBF5E8] text-[#A67B35]'
                      }`}
                    >
                      {hasPaintedMask ? '已涂抹画笔选区 ✓' : '可在右侧画布涂抹选区'}
                    </span>
                  </div>

                  {/* Step 1: Quick glaze/material preset */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-[#5C5954]">1. 快捷釉色 / 材质目标</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {projectInpaintPresets.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            setSelectedGlaze(g.id);
                            setInpaintInstruction(g.desc);
                          }}
                          className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-all ${
                            selectedGlaze === g.id
                              ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56]'
                              : 'border-[#1C1917]/[0.08] text-[#5C5954] hover:bg-[#FAF8F4]'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                            style={{ backgroundColor: g.swatch }}
                          />
                          <span className="truncate">{g.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Unresolved Revision Notes Quick-Apply Strip (Closes Swimlane Step 10 Loop!) */}
                  {revisionNotes.some((n) => !n.resolved) && (
                    <div className="p-2.5 rounded-xl bg-[#FFFBEB] border border-[#F59E0B]/35 space-y-1.5">
                      <div className="text-[10.5px] font-semibold text-[#B45309]">
                        待处理修改意见（点击一键带入修改要求）
                      </div>
                      <div className="space-y-1 max-h-24 overflow-y-auto">
                        {revisionNotes
                          .filter((n) => !n.resolved)
                          .map((note) => (
                            <button
                              key={note.id}
                              type="button"
                              onClick={() => {
                                setInpaintInstruction(`按${note.source}修改：${note.content}`);
                                onNotify(`已将「${note.source}」填入重绘指令`);
                              }}
                              className="w-full text-left px-2 py-1.5 rounded-lg bg-white/90 hover:bg-white border border-[#F59E0B]/25 text-[11px] text-[#78350F] line-clamp-2 cursor-pointer transition-colors"
                            >
                              <span className="font-semibold mr-1">[{note.source}]</span>
                              {note.content}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}

                  {/* Step 2: Explicit "what to change" */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#5C5954]">
                      2. 指定要改哪里 / 目标效果
                    </label>
                    <textarea
                      rows={2}
                      value={inpaintInstruction}
                      onChange={(e) => setInpaintInstruction(e.target.value)}
                      placeholder="例：将涂抹的莲瓣釉面替换为影青霁蓝冷珐琅，增强玉质通透感..."
                      className="w-full p-2.5 rounded-xl border border-[#1C1917]/[0.1] bg-[#FCFBF8] text-xs leading-relaxed focus:outline-none focus:border-[#135B56] resize-none"
                    />
                  </div>

                  {/* Step 3: Explicit "what to keep unchanged" */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-[#135B56]">
                      3. 保持不变区域（不可漂移约束）
                    </label>
                    <input
                      type="text"
                      value={inpaintKeepText}
                      onChange={(e) => setInpaintKeepText(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-[#135B56]/25 bg-[#E9F3F1]/45 text-[11px] text-[#135B56] focus:outline-none focus:border-[#135B56]"
                    />
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setInpaintMaskMode(true)}
                      className={`px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                        inpaintMaskMode
                          ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56]'
                          : 'border-[#1C1917]/[0.1] bg-white text-[#5C5954] hover:text-[#1A1816]'
                      }`}
                    >
                      画笔选区
                    </button>
                    <button
                      type="button"
                      onClick={handleRunInpaint}
                      disabled={isDeepening}
                      className="studio-btn-primary flex-1 py-2.5 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {isDeepening ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Paintbrush className="w-3.5 h-3.5" />
                      )}
                      {isDeepening ? '执行局部重绘中...' : '应用局部重绘并入库版本'}
                    </button>
                  </div>
                  {(inpaintApplied || inpaintHistory.length > 0) && (
                    <button
                      type="button"
                      onClick={handleSyncInpaintAsMaster}
                      className="w-full py-2 rounded-xl border border-[#135B56]/35 bg-[#E9F3F1] hover:bg-[#D7EBE8] text-[#135B56] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" />
                      将此重绘结果同步为项目最新主方案
                    </button>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {task.consistency.locked ? (
                    <Lock className="w-4 h-4 text-[#0F5F5B]" />
                  ) : (
                    <Unlock className="w-4 h-4 text-[#868C98]" />
                  )}
                  <h2 className="text-sm font-semibold text-[#111318]">产品特征档案</h2>
                </div>
                <button
                  onClick={() =>
                    onUpdateTask({
                      ...task,
                      consistency: { ...task.consistency, locked: !task.consistency.locked },
                    })
                  }
                  className={`text-[11px] px-2.5 py-1 rounded-full font-medium cursor-pointer ${
                    task.consistency.locked
                      ? 'bg-[#EBF5F4] text-[#0F5F5B]'
                      : 'bg-[#F0F2F5] text-[#666D7A]'
                  }`}
                >
                  {task.consistency.locked ? '特征已锁定' : '未锁定'}
                </button>
              </div>

              {masterConcept && (
                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#F7F8FA]">
                  <img
                    src={masterConcept.image}
                    alt="主方案"
                    title="点击查看主方案原图"
                    onClick={() =>
                      setLightbox({
                        src: masterConcept.image,
                        title: masterConcept.title,
                        subtitle: `主方案原图 · Seed ${task.consistency.seedLock}`,
                      })
                    }
                    className="w-12 h-12 rounded-lg object-cover shrink-0 cursor-zoom-in hover:opacity-90 transition-opacity"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#111318] truncate">
                      {masterConcept.title}
                    </div>
                    <div className="text-[11px] font-mono text-[#868C98] mt-0.5">
                      Seed {task.consistency.seedLock} · 权重 {Math.round(task.consistency.refWeight * 100)}%
                    </div>
                  </div>
                </div>
              )}

              {/* Targeted Failure-Cause Adjustment (PRD 4.2 针对失败原因调整约束) */}
              <div className="space-y-2">
                <div className="text-xs font-medium text-[#525866]">针对性纠偏（调整约束，避免重抽）</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {FAILURE_FIXES.map((fix) => (
                    <button
                      key={fix.id}
                      type="button"
                      title={fix.actionDesc}
                      onClick={() => handleApplyFailureFix(fix)}
                      className="text-left px-2.5 py-2 rounded-xl border border-black/[0.07] bg-[#FAFBFD] hover:border-[#0F5F5B]/50 hover:bg-[#EBF5F4]/40 text-[11px] font-medium text-[#111318] cursor-pointer transition-colors"
                    >
                      {fix.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <div className="text-[11px] text-[#868C98] mb-1.5">锁定色卡</div>
                  <div className="flex flex-wrap gap-1.5">
                    {task.consistency.colorPalette.map((sw) => (
                      <span
                        key={sw.name}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#F7F8FA] text-[11px] text-[#111318]"
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-black/10"
                          style={{ backgroundColor: sw.hex }}
                        />
                        {sw.name}
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] text-[#868C98] mb-1.5">不可变元素</div>
                  <ul className="space-y-1.5 mb-2">
                    {task.consistency.immutableElements.map((item, idx) => (
                      <li
                        key={idx}
                        className="group flex items-start justify-between gap-2 text-[11px] text-[#111318] bg-[#F7F8FA] px-2.5 py-2 rounded-lg"
                      >
                        {editingImmutableIdx === idx ? (
                          <div className="flex-1 flex items-center gap-1.5">
                            <input
                              type="text"
                              autoFocus
                              value={editingImmutableText}
                              onChange={(e) => setEditingImmutableText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveImmutableEdit(idx);
                                if (e.key === 'Escape') setEditingImmutableIdx(null);
                              }}
                              className="flex-1 px-2 py-0.5 rounded bg-white border border-[#0F5F5B] text-[11px] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveImmutableEdit(idx)}
                              className="text-[#0F5F5B] font-medium cursor-pointer"
                            >
                              保存
                            </button>
                          </div>
                        ) : (
                          <>
                            <span className="flex items-start gap-2 flex-1 min-w-0">
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#0F5F5B] shrink-0 mt-0.5" />
                              <span className="break-words">{item}</span>
                            </span>
                            <span className="flex items-center gap-0.5 shrink-0 opacity-60 group-hover:opacity-100 transition-opacity">
                              <button
                                type="button"
                                title="修改约束"
                                onClick={() => {
                                  setEditingImmutableIdx(idx);
                                  setEditingImmutableText(item);
                                }}
                                className="p-0.5 rounded hover:text-[#0F5F5B] cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                title="删除约束"
                                onClick={() => handleDeleteImmutable(idx)}
                                className="p-0.5 rounded hover:text-[#B91C1C] cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </span>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newImmutable}
                      onChange={(e) => setNewImmutable(e.target.value)}
                      placeholder="添加必须保留的元素..."
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-black/[0.1] text-xs focus:outline-none focus:border-[#0F5F5B]"
                    />
                    <button
                      type="button"
                      onClick={handleAddImmutable}
                      className="px-2.5 py-1.5 rounded-lg bg-[#F2F3F6] hover:bg-[#E5E7EC] text-[#111318] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-[#1C1917]/[0.06] flex gap-2">
                <button
                  onClick={() => setExportModal('photoshop')}
                  className="flex-1 py-2 rounded-xl border border-[#1C1917]/[0.1] bg-white hover:bg-[#FAF8F4] text-xs font-medium text-[#1A1816] cursor-pointer"
                >
                  导出 PSD
                </button>
                <button
                  onClick={() => onChangeStage('archive')}
                  className="studio-btn-primary flex-1 py-2 rounded-xl text-xs font-medium cursor-pointer"
                >
                  下一步：沉淀
                </button>
              </div>
            </aside>

            {/* Right Deepening Canvas: Multiview, Inpaint, Packaging, Exploded BOM, 3D Preview, Video, Group Compare */}
            <section className="flex-1 bg-studio-grid relative flex flex-col items-center p-6 overflow-y-auto">
              <div className="mb-5 flex flex-wrap items-center justify-center gap-2 shrink-0">
                <div className="inline-flex flex-wrap items-center gap-1.5 bg-white/94 backdrop-blur-md p-1.5 rounded-2xl shadow-[0_6px_22px_rgba(28,25,23,0.08)] border border-[#1C1917]/[0.07]">
                  <span className="px-2 text-[10px] font-semibold uppercase tracking-wider text-[#8C877E]">
                    核心深化
                  </span>
                  {(
                    [
                      { id: 'inpaint', label: '局部重绘', icon: <Paintbrush className="w-3.5 h-3.5" /> },
                      { id: 'multiview', label: '同源三视图', icon: <Grid className="w-3.5 h-3.5" /> },
                      { id: 'packaging', label: '包装延伸', icon: <Package className="w-3.5 h-3.5" /> },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setDeepenSubTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-all ${
                        deepenSubTab === tab.id
                          ? 'bg-[#135B56] text-white shadow-[0_2px_8px_rgba(19,91,86,0.22)]'
                          : 'text-[#5C5954] hover:text-[#1A1816] hover:bg-[#F5F3EE]'
                      }`}
                    >
                      {tab.icon} {tab.label}
                      {workflowPreset.recommendedDeepenTab === tab.id && deepenSubTab !== tab.id && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#B08948]" title="当前品类推荐" />
                      )}
                    </button>
                  ))}

                  <span className="w-px h-5 bg-[#1C1917]/[0.1] mx-1" />

                  <span className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#8C877E]">
                    专项交付
                  </span>
                  {(
                    [
                      { id: 'bom', label: '材质组件拆分', icon: <Layers className="w-3.5 h-3.5" /> },
                      { id: '3d', label: '3D 建模预演', icon: <Box className="w-3.5 h-3.5" /> },
                      { id: 'video', label: '展示视频', icon: <Film className="w-3.5 h-3.5" /> },
                      { id: 'group_compare', label: '同组对照', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setDeepenSubTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-all ${
                        deepenSubTab === tab.id
                          ? 'bg-[#135B56] text-white shadow-[0_2px_8px_rgba(19,91,86,0.22)]'
                          : 'text-[#5C5954] hover:text-[#1A1816] hover:bg-[#F5F3EE]'
                      }`}
                    >
                      {tab.icon} {tab.label}
                      {workflowPreset.recommendedDeepenTab === tab.id && deepenSubTab !== tab.id && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#B08948]" title="当前品类推荐" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              {deepenSubTab === 'multiview' && (
                <div className="w-full space-y-3">
                  {multiviewStaleForMaster && (
                    <div className="px-4 py-2.5 rounded-2xl bg-[#FFFBEB] border border-[#F59E0B]/40 flex items-center justify-between gap-3 text-xs text-[#92400E]">
                      <span>
                        已切换新主方案「{masterConcept?.title || task.title}」，下方三视图仍为上一方案的历史图，请点击左侧「按提示词重新生成三视图」同步为当前主方案同源图。
                      </span>
                      <button
                        type="button"
                        onClick={() => setMultiviewStaleForMaster(false)}
                        className="text-[11px] font-medium text-[#B45309] hover:underline shrink-0 cursor-pointer"
                      >
                        知道了
                      </button>
                    </div>
                  )}
                  <div className="w-full studio-card rounded-[22px] p-5">
                    <ZoomPanImage
                      src={task.multiviewImage}
                      alt="同源四视角与拆解组件图"
                      maxHeightClass="h-[calc(100vh-230px)] min-h-[500px]"
                      objectFit="contain"
                    />
                    <div className="mt-4 pt-3 border-t border-[#1C1917]/[0.06] flex items-center justify-between text-xs text-[#6E6A63]">
                      <span>正视 · 侧视 · 磁吸背视 · 三层组件拆解（Seed {task.consistency.seedLock}）</span>
                      <button
                        onClick={() => setExportModal('photoshop')}
                        className="text-[#135B56] font-medium hover:underline cursor-pointer"
                      >
                        导出分层 PSD 进 Photoshop →
                      </button>
                    </div>
                  </div>
                  {mvHistory.length > 0 && (
                    <div className="bg-white/95 rounded-2xl border border-[#1C1917]/[0.07] p-3 space-y-2 shadow-xs">
                      <div className="text-[11px] font-medium text-[#5C5954]">
                        三视图版本历史（点击缩略图随时切换 / 回退）
                      </div>
                      <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                        {mvHistory.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              onUpdateTask({ ...task, multiviewImage: item.url });
                              onNotify(`已切换至三视图版本：${item.label}`);
                            }}
                            className={`shrink-0 flex items-center gap-1.5 px-2 py-1.5 rounded-xl border text-[11px] cursor-pointer transition-all ${
                              task.multiviewImage === item.url
                                ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56] font-semibold'
                                : 'border-[#1C1917]/[0.08] bg-[#FAF8F4] text-[#5C5954] hover:border-[#135B56]/40'
                            }`}
                          >
                            <img src={item.url} alt={item.label} className="w-7 h-7 rounded-lg object-cover" />
                            <span>{item.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {deepenSubTab === 'inpaint' && (
                <div className="w-full max-w-[min(72vh,780px)] space-y-2.5">
                  <div className="flex items-center justify-between gap-2 bg-white px-3.5 py-2 rounded-xl border border-black/[0.07] shadow-2xs text-xs">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setInpaintMaskMode(false)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                          !inpaintMaskMode
                            ? 'bg-[#111318] text-white'
                            : 'bg-[#F2F3F6] text-[#525866]'
                        }`}
                      >
                        滑块校对
                      </button>
                      <button
                        type="button"
                        onClick={() => setInpaintMaskMode(true)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                          inpaintMaskMode
                            ? 'bg-[#0F5F5B] text-white'
                            : 'bg-[#F2F3F6] text-[#525866]'
                        }`}
                      >
                        <Paintbrush className="w-3 h-3" /> 涂抹重绘选区
                      </button>
                    </div>
                    {inpaintMaskMode ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center bg-[#F2EFE8] p-0.5 rounded-lg">
                          <button
                            type="button"
                            onClick={() => setMaskTool('brush')}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-all ${
                              maskTool === 'brush'
                                ? 'bg-white text-[#135B56] shadow-2xs'
                                : 'text-[#6E6A63] hover:text-[#1A1816]'
                            }`}
                          >
                            <Paintbrush className="w-3 h-3" /> 涂抹
                          </button>
                          <button
                            type="button"
                            onClick={() => setMaskTool('eraser')}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-all ${
                              maskTool === 'eraser'
                                ? 'bg-white text-[#B91C1C] shadow-2xs'
                                : 'text-[#6E6A63] hover:text-[#1A1816]'
                            }`}
                          >
                            <Eraser className="w-3 h-3" /> 擦除
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-[#8C877E] font-mono w-10">
                            {maskBrushSize}px
                          </span>
                          <input
                            type="range"
                            min={10}
                            max={72}
                            value={maskBrushSize}
                            onChange={(e) => setMaskBrushSize(Number(e.target.value))}
                            className="w-16 studio-slider"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={maskUndoCount === 0}
                          title="撤销 (Ctrl+Z)"
                          onClick={handleUndoMaskStroke}
                          className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#5C5954] hover:text-[#135B56] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <RotateCcw className="w-3 h-3" /> 撤销
                        </button>
                        <button
                          type="button"
                          disabled={maskRedoCount === 0}
                          title="重做 (Ctrl+Y)"
                          onClick={handleRedoMaskStroke}
                          className="text-[11px] font-medium text-[#5C5954] hover:text-[#135B56] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                        >
                          重做
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const c = inpaintMaskCanvasRef.current;
                            const ctx = c?.getContext('2d');
                            if (c && ctx) {
                              const snap = ctx.getImageData(0, 0, c.width, c.height);
                              maskUndoStackRef.current = [...maskUndoStackRef.current.slice(-24), snap];
                              maskRedoStackRef.current = [];
                              setMaskUndoCount(maskUndoStackRef.current.length);
                              setMaskRedoCount(0);
                              ctx.clearRect(0, 0, c.width, c.height);
                            }
                            setHasPaintedMask(false);
                          }}
                          className="text-[11px] text-[#8C877E] hover:text-[#B91C1C] cursor-pointer"
                        >
                          清除
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={inpaintHistoryIdx < 0}
                          onClick={handleRollbackInpaintStep}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FAF8F4] border border-[#1C1917]/[0.08] text-[11px] font-medium text-[#5C5954] hover:text-[#135B56] hover:border-[#135B56]/35 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" /> 回退上一版
                        </button>
                        <button
                          type="button"
                          disabled={!inpaintApplied && !inpaintResultUrl}
                          onClick={handleResetInpaintToMaster}
                          className="text-[11px] text-[#8C877E] hover:text-[#B91C1C] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                        >
                          还原原图
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="relative w-full aspect-square rounded-2xl overflow-hidden bg-white shadow-[0_20px_50px_rgba(28,25,23,0.12)] border border-[#1C1917]/[0.07] select-none">
                    <img
                      src={
                        inpaintResultUrl || (inpaintApplied && task.inpaintAfterImage)
                          ? inpaintResultUrl || task.inpaintAfterImage
                          : inpaintSourceOverride || masterConcept?.image || task.inpaintBeforeImage
                      }
                      alt="局部重绘结果"
                      className="w-full h-full object-cover transition-all duration-300"
                    />
                    {!inpaintMaskMode && (
                      <>
                        <div
                          className="absolute inset-0 overflow-hidden"
                          style={{ clipPath: `inset(0 ${100 - inpaintSplit}% 0 0)` }}
                        >
                          <img
                            src={inpaintSourceOverride || masterConcept?.image || task.inpaintBeforeImage}
                            alt="主方案原稿"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div
                          className="absolute top-0 bottom-0 w-[2px] bg-white shadow-[0_0_12px_rgba(0,0,0,0.4)] pointer-events-none"
                          style={{ left: `${inpaintSplit}%` }}
                        >
                          <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-white text-[#111318] flex items-center justify-center shadow-lg text-xs font-bold border border-black/10">
                            ⇄
                          </div>
                        </div>
                        <input
                          type="range"
                          min={5}
                          max={95}
                          value={inpaintSplit}
                          onChange={(e) => setInpaintSplit(Number(e.target.value))}
                          aria-label="局部重绘对比滑块"
                          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10"
                        />
                      </>
                    )}

                    {/* Pro Smooth Quick-Mask Painting Canvas (Opaque strokes + uniform CSS opacity = zero blotches!) */}
                    <canvas
                      ref={inpaintMaskCanvasRef}
                      width={1080}
                      height={1080}
                      onPointerDown={(e) => {
                        if (!inpaintMaskMode) return;
                        const c = inpaintMaskCanvasRef.current;
                        if (!c) return;
                        const ctx = c.getContext('2d');
                        if (!ctx) return;
                        c.setPointerCapture(e.pointerId);
                        const snap = ctx.getImageData(0, 0, c.width, c.height);
                        maskUndoStackRef.current = [...maskUndoStackRef.current.slice(-24), snap];
                        maskRedoStackRef.current = [];
                        setMaskUndoCount(maskUndoStackRef.current.length);
                        setMaskRedoCount(0);

                        const rect = c.getBoundingClientRect();
                        const scaleX = c.width / rect.width;
                        const x = (e.clientX - rect.left) * scaleX;
                        const y = (e.clientY - rect.top) * (c.height / rect.height);
                        maskDrawingRef.current = true;
                        maskLastPtRef.current = { x, y };

                        ctx.save();
                        ctx.globalCompositeOperation =
                          maskTool === 'eraser' ? 'destination-out' : 'source-over';
                        ctx.fillStyle = '#135B56';
                        ctx.beginPath();
                        ctx.arc(x, y, (maskBrushSize * scaleX) / 2, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.restore();
                        if (maskTool === 'brush') setHasPaintedMask(true);
                      }}
                      onPointerMove={(e) => {
                        const c = inpaintMaskCanvasRef.current;
                        if (!c || !inpaintMaskMode) return;
                        const rect = c.getBoundingClientRect();
                        setMaskCursor({
                          x: e.clientX - rect.left,
                          y: e.clientY - rect.top,
                          visible: true,
                        });
                        if (!maskDrawingRef.current || !maskLastPtRef.current) return;
                        const ctx = c.getContext('2d');
                        if (!ctx) return;
                        const scaleX = c.width / rect.width;
                        const x = (e.clientX - rect.left) * scaleX;
                        const y = (e.clientY - rect.top) * (c.height / rect.height);
                        const prev = maskLastPtRef.current;
                        const midX = (prev.x + x) / 2;
                        const midY = (prev.y + y) / 2;

                        ctx.save();
                        ctx.globalCompositeOperation =
                          maskTool === 'eraser' ? 'destination-out' : 'source-over';
                        ctx.strokeStyle = '#135B56';
                        ctx.lineCap = 'round';
                        ctx.lineJoin = 'round';
                        ctx.lineWidth = maskBrushSize * scaleX;
                        ctx.beginPath();
                        ctx.moveTo(prev.x, prev.y);
                        ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
                        ctx.lineTo(x, y);
                        ctx.stroke();
                        ctx.restore();

                        maskLastPtRef.current = { x, y };
                        if (maskTool === 'brush') setHasPaintedMask(true);
                      }}
                      onPointerUp={(e) => {
                        const c = inpaintMaskCanvasRef.current;
                        if (c && c.hasPointerCapture(e.pointerId)) {
                          c.releasePointerCapture(e.pointerId);
                        }
                        if (maskDrawingRef.current && maskTool === 'eraser' && c) {
                          const ctx = c.getContext('2d');
                          const data = ctx?.getImageData(0, 0, c.width, c.height).data;
                          if (data) {
                            let anyAlpha = false;
                            for (let i = 3; i < data.length; i += 64) {
                              if (data[i] > 0) {
                                anyAlpha = true;
                                break;
                              }
                            }
                            setHasPaintedMask(anyAlpha);
                          }
                        }
                        maskDrawingRef.current = false;
                        maskLastPtRef.current = null;
                      }}
                      onPointerLeave={() => {
                        setMaskCursor((prev) => ({ ...prev, visible: false }));
                        if (!maskDrawingRef.current) maskLastPtRef.current = null;
                      }}
                      className={`absolute inset-0 w-full h-full z-20 touch-none transition-opacity ${
                        inpaintMaskMode
                          ? 'cursor-none pointer-events-auto opacity-50'
                          : 'pointer-events-none opacity-0'
                      }`}
                    />

                    {/* Real-Size Floating Brush Ring Cursor */}
                    {inpaintMaskMode && maskCursor.visible && (
                      <div
                        className="pointer-events-none absolute z-30 rounded-full -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
                        style={{
                          left: maskCursor.x,
                          top: maskCursor.y,
                          width: maskBrushSize,
                          height: maskBrushSize,
                          border:
                            maskTool === 'eraser'
                              ? '2px dashed rgba(220, 38, 38, 0.9)'
                              : '2px solid rgba(19, 91, 86, 0.95)',
                          backgroundColor:
                            maskTool === 'eraser'
                              ? 'rgba(255, 255, 255, 0.28)'
                              : 'rgba(19, 91, 86, 0.16)',
                          boxShadow: '0 0 0 1px rgba(255,255,255,0.85)',
                        }}
                      >
                        <span
                          className={`w-1 h-1 rounded-full ${
                            maskTool === 'eraser' ? 'bg-[#DC2626]' : 'bg-[#135B56]'
                          }`}
                        />
                      </div>
                    )}

                    <span className="absolute top-3.5 left-3.5 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur-md text-white z-30 pointer-events-none">
                      {inpaintMaskMode
                        ? hasPaintedMask
                          ? '已涂抹重绘蒙版选区（可撤销一笔或点击左侧应用重绘）'
                          : '按住左键涂抹需要局部修改的区域'
                        : `原主方案 · ${task.artifactName.slice(0, 6)}`}
                    </span>
                    {!inpaintMaskMode && (
                      <span className="absolute top-3.5 right-3.5 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-[#135B56] text-white z-30 pointer-events-none">
                        {inpaintHistoryIdx >= 0
                          ? inpaintHistory[inpaintHistoryIdx]?.label
                          : `局部重绘 · ${activeGlazeObj.name}`}
                      </span>
                    )}
                  </div>

                  {/* Visual Inpaint History & Instant 1-Click Rollback Strip */}
                  {inpaintHistory.length > 0 && (
                    <div className="bg-white/95 rounded-2xl border border-[#1C1917]/[0.07] p-3 space-y-2 shadow-xs">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-[#5C5954]">
                          本次重绘历史（点击缩略图随时回退 / 切换）
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={inpaintHistoryIdx < 0}
                            onClick={handleRollbackInpaintStep}
                            className="inline-flex items-center gap-1 text-[#135B56] hover:underline disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed font-medium"
                          >
                            <RotateCcw className="w-3 h-3" /> 回退上一版
                          </button>
                          <button
                            type="button"
                            onClick={handleResetInpaintToMaster}
                            className="text-[#8C877E] hover:text-[#B91C1C] cursor-pointer"
                          >
                            还原原图
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                        <button
                          type="button"
                          onClick={handleResetInpaintToMaster}
                          className={`shrink-0 flex items-center gap-1.5 px-2 py-1.5 rounded-xl border text-[11px] cursor-pointer transition-all ${
                            inpaintHistoryIdx === -1
                              ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56] font-semibold'
                              : 'border-[#1C1917]/[0.08] bg-[#FAF8F4] text-[#5C5954] hover:border-[#135B56]/40'
                          }`}
                        >
                          <img
                            src={masterConcept?.image || task.inpaintBeforeImage}
                            alt="原主方案"
                            className="w-7 h-7 rounded-lg object-cover"
                          />
                          <span>原主方案</span>
                        </button>
                        {inpaintHistory.map((item, idx) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setInpaintHistoryIdx(idx);
                              setInpaintResultUrl(item.url);
                              setInpaintApplied(true);
                              setInpaintMaskMode(false);
                              onUpdateTask({ ...task, inpaintAfterImage: item.url });
                              onNotify(`已切换回：${item.label}`);
                            }}
                            className={`shrink-0 flex items-center gap-1.5 px-2 py-1.5 rounded-xl border text-[11px] cursor-pointer transition-all ${
                              inpaintHistoryIdx === idx
                                ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56] font-semibold'
                                : 'border-[#1C1917]/[0.08] bg-[#FAF8F4] text-[#5C5954] hover:border-[#135B56]/40'
                            }`}
                          >
                            <img
                              src={item.url}
                              alt={item.label}
                              className="w-7 h-7 rounded-lg object-cover"
                            />
                            <span>{item.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Direct Next-Step Handoff Bar for Inpainted Output */}
                  {(inpaintResultUrl || task.inpaintAfterImage) && (
                    <div className="bg-white/95 rounded-2xl border border-[#135B56]/20 p-3 flex flex-wrap items-center justify-between gap-2 shadow-xs">
                      <span className="text-[11px] font-medium text-[#135B56]">
                        基于当前重绘结果直接接力下一步：
                      </span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {[
                          { target: 'multiview' as HandoffTarget, text: '→ 出三视图' },
                          { target: 'packaging' as HandoffTarget, text: '→ 延包装' },
                          { target: 'video' as HandoffTarget, text: '→ 做视频' },
                          { target: 'psd' as HandoffTarget, text: '→ 单下 PSD' },
                        ].map((act) => (
                          <button
                            key={act.target}
                            type="button"
                            onClick={() =>
                              handleHandoffAsset(act.target, {
                                id: 'inpaint-latest',
                                label: `局部重绘_${activeGlazeObj.name}`,
                                tag: '03 局部重绘',
                                url: inpaintResultUrl || task.inpaintAfterImage,
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-[#E9F3F1] hover:bg-[#135B56] hover:text-white text-[#135B56] text-[11px] font-medium cursor-pointer transition-colors"
                          >
                            {act.text}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {deepenSubTab === 'packaging' && (
                <div className="w-full space-y-3">
                  <div className="studio-card rounded-[22px] p-5">
                    <ZoomPanImage
                      src={task.packagingImage}
                      alt="礼盒包装参考"
                      maxHeightClass="h-[calc(100vh-230px)] min-h-[500px]"
                      objectFit="cover"
                    />
                    <div className="mt-4 pt-3 border-t border-[#1C1917]/[0.06] flex items-center justify-between text-xs text-[#6E6A63]">
                      <span>
                        当前方案：{pkgBoxType} · {pkgCraft}（可在左侧修改提示词重做）
                      </span>
                      <button
                        onClick={() => setExportModal('illustrator')}
                        className="text-[#135B56] font-medium hover:underline cursor-pointer"
                      >
                        导出包装参考至 Illustrator →
                      </button>
                    </div>
                  </div>

                  {pkgHistory.length > 0 && (
                    <div className="bg-white/95 rounded-2xl border border-[#1C1917]/[0.07] p-3 space-y-2 shadow-xs">
                      <div className="text-[11px] font-medium text-[#5C5954]">
                        包装版本历史（点击缩略图随时切换 / 回退）
                      </div>
                      <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                        {pkgHistory.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              onUpdateTask({ ...task, packagingImage: item.url });
                              onNotify(`已切换至包装版本：${item.label}`);
                            }}
                            className={`shrink-0 flex items-center gap-1.5 px-2 py-1.5 rounded-xl border text-[11px] cursor-pointer transition-all ${
                              task.packagingImage === item.url
                                ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56] font-semibold'
                                : 'border-[#1C1917]/[0.08] bg-[#FAF8F4] text-[#5C5954] hover:border-[#135B56]/40'
                            }`}
                          >
                            <img src={item.url} alt={item.label} className="w-7 h-7 rounded-lg object-cover" />
                            <span>{item.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {deepenSubTab === 'bom' && (
                <ExplodedBomPanel
                  key={task.id}
                  task={task}
                  masterImage={bomSourceOverride || inpaintResultUrl || masterConcept?.image || task.artifactImage}
                  onNotify={onNotify}
                />
              )}

              {deepenSubTab === '3d' && (
                <Jewelry3DPreviewPanel key={task.id} task={task} onNotify={onNotify} />
              )}

              {deepenSubTab === 'video' && (
                <ProductVideoPanel
                  key={task.id}
                  task={task}
                  masterImage={videoSourceOverride || inpaintResultUrl || masterConcept?.image || task.artifactImage}
                  onNotify={onNotify}
                />
              )}

              {deepenSubTab === 'group_compare' && (
                <div className="w-full space-y-4">
                  <div className="bg-white rounded-2xl border border-black/[0.07] p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                    <div className="text-xs font-semibold text-[#111318]">
                      同组产品一致性 4 宫格校对（Seed {task.consistency.seedLock} · 权重 {Math.round(task.consistency.refWeight * 100)}%）
                    </div>
                    <div className="flex items-center gap-2">
                      {task.consistency.colorPalette.map((cp) => (
                        <span
                          key={cp.hex}
                          className="inline-flex items-center gap-1 text-[11px] text-[#525866] bg-[#F5F6F8] px-2 py-0.5 rounded-md font-mono"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/15"
                            style={{ backgroundColor: cp.hex }}
                          />
                          {cp.name}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[
                      { label: '01 定稿主方案', img: masterConcept?.image || task.artifactImage, filter: 'none' },
                      { label: '02 同源三视图与结构', img: task.multiviewImage, filter: 'none' },
                      {
                        label: `03 局部重绘 (${activeGlazeObj.name})`,
                        img: inpaintResultUrl || task.inpaintAfterImage || masterConcept?.image || task.inpaintBeforeImage,
                        filter: inpaintResultUrl || task.inpaintAfterImage ? 'none' : activeGlazeObj.cssFilter,
                      },
                      { label: '04 礼盒包装视觉', img: task.packagingImage, filter: 'none' },
                    ].map((card) => (
                      <div
                        key={card.label}
                        className="bg-white rounded-2xl border border-black/[0.07] overflow-hidden shadow-xs"
                      >
                        <div className="px-4 py-2.5 border-b border-black/[0.05] flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#111318]">{card.label}</span>
                          <button
                            type="button"
                            onClick={() => setLightbox({ src: card.img, title: `${task.title} · ${card.label}` })}
                            className="text-[11px] text-[#0F5F5B] hover:underline cursor-pointer"
                          >
                            放大核对
                          </button>
                        </div>
                        <div className="aspect-[4/3] bg-[#F7F8FA] overflow-hidden">
                          <img
                            src={card.img}
                            alt={card.label}
                            style={{ filter: card.filter }}
                            onClick={() => setLightbox({ src: card.img, title: `${task.title} · ${card.label}` })}
                            className="w-full h-full object-cover cursor-zoom-in"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        {/* ---------- STAGE 04: VERSION ROLLBACK, EXPORT & DEDUPE ARCHIVE ---------- */}
        {activeStage === 'archive' && (
          <div className="flex-1 overflow-y-auto p-6 md:p-8 xl:p-10">
            <div className="w-full max-w-[1640px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 studio-card rounded-[22px] p-6 space-y-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-[#111318]">版本追踪与修改记录</h2>
                  {task.versions.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => setShowVersionDiff((v) => !v)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                        showVersionDiff
                          ? 'bg-[#111318] text-white'
                          : 'bg-[#F5F6F8] text-[#525866] hover:text-[#111318]'
                      }`}
                    >
                      <Columns2 className="w-3.5 h-3.5" />
                      {showVersionDiff ? '收起前后对照' : '前后版本对照'}
                    </button>
                  )}
                </div>

                {showVersionDiff && task.versions.length >= 2 && (
                  <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-[#F7F8FA] border border-black/[0.06]">
                    {[task.versions[task.versions.length - 1], task.versions[0]].map((ver, idx) => (
                      <div key={ver.id} className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-[#111318] flex items-center justify-between">
                          <span>{idx === 0 ? '改前版本' : '最新定稿'} · {ver.version}</span>
                          <span className="text-[10px] font-normal text-[#868C98]">{ver.timestamp}</span>
                        </div>
                        <img
                          src={ver.image}
                          alt={ver.title}
                          onClick={() => setLightbox({ src: ver.image, title: `${ver.version} · ${ver.title}` })}
                          className="w-full aspect-[4/3] object-cover rounded-lg border border-black/[0.06] cursor-zoom-in"
                        />
                        <div className="text-[10px] text-[#666D7A] line-clamp-2">{ver.note}</div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-3">
                  {(task.versions.length > 0
                    ? task.versions
                    : [
                        {
                          id: 'v-cur',
                          version: 'v1.0',
                          stage: 'deepen' as DesignStage,
                          title: '当前项目定稿成果',
                          image: masterConcept?.image || task.artifactImage,
                          modelId: masterConcept?.modelId || ('liblib' as ModelId),
                          author: assignee.name,
                          timestamp: '刚刚',
                          note: '已完成线稿提取与一致性深化出图。',
                        },
                      ]
                  ).map((v) => (
                    <div
                      key={v.id}
                      className="flex items-start gap-3.5 p-3 rounded-xl bg-[#F7F8FA]"
                    >
                      <img
                        src={v.image}
                        alt={v.title}
                        title="点击查看版本原图"
                        onClick={() =>
                          setLightbox({
                            src: v.image,
                            title: `${v.version} · ${v.title}`,
                            subtitle: `${v.author} · ${v.timestamp}`,
                          })
                        }
                        className="w-14 h-14 rounded-lg object-cover bg-white border border-black/[0.06] shrink-0 cursor-zoom-in"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#111318] truncate">
                            <span className="font-mono text-[#0F5F5B] mr-1.5">{v.version}</span>
                            {v.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRollbackVersion(v)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#525866] hover:text-[#135B56] shrink-0 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" /> 回退
                          </button>
                        </div>
                        <p className="text-[11px] text-[#666D7A] mt-1 leading-relaxed">{v.note}</p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Structured Revision Notes (PRD 5.1 Feedback Traceability - No Approval Workflow) */}
                <div className="pt-4 border-t border-black/[0.06] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#111318] flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-[#0F5F5B]" />
                      修改意见记录（馆方 / 内部留痕）
                    </span>
                    <span className="text-[11px] text-[#868C98]">
                      已处理 {revisionNotes.filter((r) => r.resolved).length}/{revisionNotes.length}
                    </span>
                  </div>

                  <div className="space-y-2 max-h-40 overflow-y-auto">
                    {revisionNotes.map((note) => (
                      <div
                        key={note.id}
                        className="flex items-start justify-between gap-2 p-2.5 rounded-xl bg-[#FAFBFD] border border-black/[0.05] text-xs"
                      >
                        <label className="flex items-start gap-2 cursor-pointer flex-1 min-w-0">
                          <input
                            type="checkbox"
                            checked={note.resolved}
                            onChange={() =>
                              saveRevisionNotes(
                                revisionNotes.map((n) =>
                                  n.id === note.id ? { ...n, resolved: !n.resolved } : n
                                )
                              )
                            }
                            className="accent-[#0F5F5B] mt-0.5 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#EBF5F4] text-[#0F5F5B]">
                                {note.source}
                              </span>
                              <span className="text-[10px] font-mono text-[#868C98]">{note.versionRef}</span>
                            </div>
                            <div
                              className={`text-[11px] mt-1 leading-relaxed ${
                                note.resolved ? 'line-through text-[#9CA3AF]' : 'text-[#111318]'
                              }`}
                            >
                              {note.content}
                            </div>
                          </div>
                        </label>
                        <div className="flex items-center gap-1 shrink-0">
                          {!note.resolved && (
                            <button
                              type="button"
                              title="携带此意见跳转至 03 局部重绘直接修改"
                              onClick={() => {
                                onChangeStage('deepen');
                                setDeepenSubTab('inpaint');
                                setInpaintInstruction(`按${note.source}修改：${note.content}`);
                                onNotify(`已携带「${note.source}」直达 03 局部重绘`);
                              }}
                              className="px-2 py-1 rounded-lg bg-[#E9F3F1] hover:bg-[#DCECE9] text-[#135B56] text-[10px] font-medium cursor-pointer"
                            >
                              去修改
                            </button>
                          )}
                          <button
                            type="button"
                            title="删除记录"
                            onClick={() =>
                              saveRevisionNotes(revisionNotes.filter((n) => n.id !== note.id))
                            }
                            className="p-1 text-[#9CA3AF] hover:text-[#B91C1C] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <StudioSelect
                      value={newRevisionSource}
                      onChange={setNewRevisionSource}
                      size="sm"
                      className="w-[114px] shrink-0"
                      options={[
                        { value: '博物馆意见', label: '博物馆意见' },
                        { value: '样品反馈', label: '样品反馈' },
                        { value: '设计复盘', label: '设计复盘' },
                        { value: '内部反馈', label: '内部反馈' },
                      ]}
                    />
                    <input
                      type="text"
                      value={newRevisionText}
                      onChange={(e) => setNewRevisionText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newRevisionText.trim()) {
                          e.preventDefault();
                          handleAddRevisionNote(newRevisionSource, newRevisionText.trim());
                          setNewRevisionText('');
                        }
                      }}
                      placeholder="录入修改意见，回车添加..."
                      className="flex-1 px-2.5 py-1.5 rounded-xl border border-[#1C1917]/[0.1] bg-white text-xs focus:outline-none focus:border-[#135B56]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newRevisionText.trim()) return;
                        saveRevisionNotes([
                          {
                            id: `rev-${Date.now()}`,
                            source: newRevisionSource,
                            content: newRevisionText.trim(),
                            versionRef: task.versions[0]?.version || 'v1.0',
                            resolved: false,
                          },
                          ...revisionNotes,
                        ]);
                        setNewRevisionText('');
                        onNotify('已登记修改意见记录');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#F2F3F6] hover:bg-[#111318] hover:text-white text-xs font-medium cursor-pointer transition-colors"
                    >
                      添加
                    </button>
                  </div>
                </div>

                {/* Swimlane Step 12/14: Sample Photo & Feedback Traceability (First / Second Sample -> Back to 03 Deepen Loop) */}
                <div className="pt-4 border-t border-black/[0.06] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#111318] flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5 text-[#0F5F5B]" />
                      打样样品留痕与版本关联（首样 / 二样）
                    </span>
                    <span className="text-[11px] text-[#868C98]">
                      {(task.sampleRecords || []).length} 条样品记录
                    </span>
                  </div>

                  {(task.sampleRecords || []).length > 0 && (
                    <div className="space-y-2 max-h-44 overflow-y-auto">
                      {(task.sampleRecords || []).map((sr) => (
                        <div
                          key={sr.id}
                          className="p-2.5 rounded-xl bg-[#FAFBFD] border border-black/[0.06] flex items-start gap-2.5 text-xs"
                        >
                          {sr.photoUrl ? (
                            <img
                              src={sr.photoUrl}
                              alt={sr.round}
                              onClick={() => setLightbox({ src: sr.photoUrl!, title: `${sr.round}样品照片 · ${sr.linkedVersion}` })}
                              className="w-11 h-11 rounded-lg object-cover border border-black/[0.08] shrink-0 cursor-zoom-in"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-lg bg-[#EFECE5] text-[#8C877E] text-[10px] flex items-center justify-center shrink-0">
                              无图
                            </div>
                          )}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#EBF5F4] text-[#0F5F5B]">
                                {sr.round}
                              </span>
                              <span className="text-[10px] font-mono text-[#868C98]">
                                关联 {sr.linkedVersion}
                              </span>
                              <span
                                className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                                  sr.status === '已确认'
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-amber-50 text-amber-700'
                                }`}
                              >
                                {sr.status}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#111318] leading-relaxed">{sr.feedback}</p>
                            <div className="flex items-center gap-1.5 pt-0.5">
                              {sr.status === '需修改' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const noteContent = `[${sr.round}] ${sr.feedback}`;
                                    if (!revisionNotes.some((r) => r.content === noteContent)) {
                                      saveRevisionNotes([
                                        {
                                          id: `rev-sample-${Date.now()}`,
                                          source: '样品反馈',
                                          content: noteContent,
                                          versionRef: sr.linkedVersion,
                                          resolved: false,
                                        },
                                        ...revisionNotes,
                                      ]);
                                    }
                                    onChangeStage('deepen');
                                    setDeepenSubTab('inpaint');
                                    setInpaintInstruction(`按${sr.round}样品反馈修改：${sr.feedback}`);
                                    onNotify(`已带入「${sr.round}」反馈跳回 03 深化局部重绘`);
                                  }}
                                  className="px-2 py-0.5 rounded-md bg-[#E9F3F1] hover:bg-[#DCECE9] text-[#135B56] text-[10px] font-medium cursor-pointer"
                                >
                                  按样品反馈返工 → 03 修改
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  const next = (task.sampleRecords || []).map((x) =>
                                    x.id === sr.id
                                      ? { ...x, status: x.status === '已确认' ? ('需修改' as const) : ('已确认' as const) }
                                      : x
                                  );
                                  onUpdateTask({ ...task, sampleRecords: next });
                                }}
                                className="px-2 py-0.5 rounded-md border border-black/[0.08] bg-white hover:bg-[#F4F1EA] text-[10px] text-[#5C5954] cursor-pointer"
                              >
                                {sr.status === '已确认' ? '改为需修改' : '确认样品通过'}
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2 p-2.5 rounded-xl bg-[#FAF8F4] border border-[#1C1917]/[0.07]">
                    <div className="flex items-center gap-1.5">
                      <StudioSelect
                        value={sampleRound}
                        onChange={(v) => setSampleRound(v as '首次打样' | '二次打样' | '终审样品')}
                        size="sm"
                        className="w-[104px] shrink-0"
                        options={[
                          { value: '首次打样', label: '首次打样' },
                          { value: '二次打样', label: '二次打样' },
                          { value: '终审样品', label: '终审样品' },
                        ]}
                      />
                      <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#1C1917]/[0.1] bg-white hover:border-[#135B56] text-[11px] text-[#5C5954] cursor-pointer shrink-0">
                        <Upload className="w-3 h-3 text-[#135B56]" />
                        {samplePhotoUrl ? '已传样品照' : '上传样品照'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            try {
                              const up = await api.uploadFile(f);
                              setSamplePhotoUrl(up.url);
                              onNotify('样品照片已上传，录入反馈后点击登记即可关联当前定稿版本');
                            } catch {
                              const reader = new FileReader();
                              reader.onload = () => setSamplePhotoUrl(String(reader.result || ''));
                              reader.readAsDataURL(f);
                            }
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {samplePhotoUrl && (
                        <img
                          src={samplePhotoUrl}
                          alt="样品预览"
                          className="w-7 h-7 rounded-lg object-cover border border-black/[0.08] shrink-0"
                        />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={sampleFeedback}
                        onChange={(e) => setSampleFeedback(e.target.value)}
                        placeholder="记录实样色差、尺寸、工艺反馈（如：釉色偏深、金边略宽0.3mm）..."
                        className="flex-1 px-2.5 py-1.5 rounded-xl border border-[#1C1917]/[0.1] bg-white text-xs focus:outline-none focus:border-[#135B56]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!sampleFeedback.trim()) return;
                          const rec = {
                            id: `smp-${Date.now()}`,
                            round: sampleRound,
                            photoUrl: samplePhotoUrl || undefined,
                            feedback: sampleFeedback.trim(),
                            status: sampleRound === '终审样品' ? ('已确认' as const) : ('需修改' as const),
                            linkedVersion: task.versions[0]?.version || 'v1.0',
                            createdAt: '刚刚',
                          };
                          onUpdateTask({
                            ...task,
                            sampleRecords: [rec, ...(task.sampleRecords || [])],
                          });
                          setSampleFeedback('');
                          setSamplePhotoUrl('');
                          onNotify(`已登记「${rec.round}」样品记录并关联定稿 ${rec.linkedVersion}`);
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-[#135B56] hover:bg-[#0D4642] text-white text-xs font-medium cursor-pointer shrink-0"
                      >
                        登记
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={isPackagingZip}
                    onClick={handleDownloadFullZip}
                    className="studio-btn-primary w-full py-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {isPackagingZip ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Archive className="w-4 h-4" />
                    )}
                    {isPackagingZip ? '正在打包全套交付件...' : '一键打包全套交付件 (.ZIP)'}
                  </button>
                  <button
                    onClick={() => setExportModal('bundle')}
                    className="w-full py-2.5 rounded-xl bg-[#111318] hover:bg-[#242830] text-white text-xs font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    导出 Adobe 专业包（PSD 分层 + Ai 矢量）
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const canvas = document.createElement('canvas');
                      canvas.width = 2000;
                      canvas.height = 1400;
                      const ctx = canvas.getContext('2d');
                      if (!ctx) return;
                      ctx.fillStyle = '#FFFFFF';
                      ctx.fillRect(0, 0, 2000, 1400);
                      ctx.fillStyle = '#0F5F5B';
                      ctx.fillRect(0, 0, 2000, 116);
                      ctx.fillStyle = '#FFFFFF';
                      ctx.font = '700 36px "Microsoft YaHei", sans-serif';
                      ctx.fillText(`博韵云创 · 定稿设计规格汇总单 | ${task.code}`, 64, 72);

                      ctx.fillStyle = '#111318';
                      ctx.font = '700 32px "Microsoft YaHei", sans-serif';
                      ctx.fillText(task.title, 64, 195);
                      ctx.fillStyle = '#525866';
                      ctx.font = '400 22px "Microsoft YaHei", sans-serif';
                      ctx.fillText(
                        `馆藏原型：${task.museum} · ${task.artifactName}（${task.dynasty}）  |  品类：${task.category}`,
                        64,
                        245
                      );
                      ctx.fillText(`材质清单：${task.materials.join('、')}`, 64, 290);
                      ctx.fillText(`尺寸与交付要求：${task.constraints}`, 64, 335);

                      // Color Palette Swatches
                      ctx.fillStyle = '#111318';
                      ctx.font = '700 24px "Microsoft YaHei", sans-serif';
                      ctx.fillText('一、锁定标准色卡', 64, 415);
                      task.consistency.colorPalette.forEach((cp, i) => {
                        const sx = 64 + i * 280;
                        ctx.fillStyle = cp.hex;
                        ctx.fillRect(sx, 440, 64, 44);
                        ctx.strokeStyle = '#CBD5E1';
                        ctx.strokeRect(sx, 440, 64, 44);
                        ctx.fillStyle = '#111318';
                        ctx.font = '600 20px "Microsoft YaHei", sans-serif';
                        ctx.fillText(cp.name, sx + 78, 462);
                        ctx.fillStyle = '#64748B';
                        ctx.font = '400 18px monospace';
                        ctx.fillText(cp.hex, sx + 78, 486);
                      });

                      // Immutable Constraints
                      ctx.fillStyle = '#111318';
                      ctx.font = '700 24px "Microsoft YaHei", sans-serif';
                      ctx.fillText('二、产品一致性锁定要素', 64, 565);
                      ctx.fillStyle = '#334155';
                      ctx.font = '400 21px "Microsoft YaHei", sans-serif';
                      task.consistency.immutableElements.forEach((el, i) => {
                        ctx.fillText(`${i + 1}. ${el}`, 80, 610 + i * 42);
                      });

                      // Revision notes summary
                      const revStartY = 660 + task.consistency.immutableElements.length * 42;
                      ctx.fillStyle = '#111318';
                      ctx.font = '700 24px "Microsoft YaHei", sans-serif';
                      ctx.fillText('三、修改意见与定稿留痕', 64, revStartY);
                      ctx.font = '400 21px "Microsoft YaHei", sans-serif';
                      revisionNotes.slice(0, 6).forEach((rn, i) => {
                        ctx.fillStyle = rn.resolved ? '#0F5F5B' : '#B45309';
                        ctx.fillText(
                          `[${rn.resolved ? '已修改' : '待处理'}] (${rn.source} · ${rn.versionRef}) ${rn.content}`,
                          80,
                          revStartY + 46 + i * 42
                        );
                      });

                      ctx.fillStyle = '#94A3B8';
                      ctx.font = '400 19px monospace';
                      ctx.fillText(
                        `负责人：${assignee.name}（${assignee.group}） · Seed ${task.consistency.seedLock} · 博韵云创 AI 设计平台`,
                        64,
                        1345
                      );

                      const a = document.createElement('a');
                      a.href = canvas.toDataURL('image/png');
                      a.download = `${task.code}_定稿设计规格汇总单.png`;
                      a.click();
                      onNotify('已导出定稿设计规格汇总单 PNG（含尺寸、色卡、锁定要素与修改留痕）');
                    }}
                    className="w-full py-2.5 rounded-xl border border-black/[0.1] bg-white hover:border-[#0F5F5B] hover:text-[#0F5F5B] text-[#111318] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    导出定稿设计规格汇总单 (PNG)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextStatus = task.status === 'completed' ? 'in_progress' : 'completed';
                      onUpdateTask({ ...task, status: nextStatus, stage: 'archive' });
                      onNotify(
                        nextStatus === 'completed'
                          ? `已标记项目完成：${task.title}`
                          : `已重新开启项目为进行中：${task.title}`
                      );
                    }}
                    className={`w-full py-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      task.status === 'completed'
                        ? 'border-[#0F5F5B]/30 bg-[#EBF5F4] text-[#0F5F5B] hover:bg-[#DDF0EE]'
                        : 'border-black/[0.1] bg-white text-[#111318] hover:border-[#0F5F5B] hover:text-[#0F5F5B]'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {task.status === 'completed' ? '项目已完成（点击重新开启）' : '标记本项目已完成'}
                  </button>
                </div>
              </div>

              <div className="lg:col-span-6 bg-white rounded-2xl border border-black/[0.06] p-6 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
                <h2 className="text-base font-semibold text-[#111318] mb-1">一键沉淀至设计知识库</h2>
                <p className="text-xs text-[#868C98] mb-5">
                  已自动关联原图、提示词、引擎与随机种子，补充理念与权限即可共享复用
                </p>

                {archivedDone ? (
                  <div className="rounded-2xl bg-[#EBF5F4] p-7 text-center space-y-3">
                    <CheckCircle2 className="w-10 h-10 text-[#0F5F5B] mx-auto" />
                    <div className="text-sm font-semibold text-[#111318]">已沉淀入库</div>
                    <p className="text-xs text-[#525866]">
                      团队成员现可在设计知识库中检索并一键复用本次方案与提示词。
                    </p>
                    <button
                      onClick={onJumpToKnowledge}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F5F5B] text-white text-xs font-medium cursor-pointer"
                    >
                      前往设计知识库
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleOneClickArchive} className="space-y-4">
                    <div className="flex items-center gap-3 p-3 rounded-xl bg-[#F7F8FA]">
                      <img
                        src={masterConcept?.image || task.artifactImage}
                        alt="成品预览"
                        className="w-14 h-14 rounded-lg object-cover shrink-0"
                      />
                      <div className="min-w-0 text-[11px] space-y-0.5">
                        <div className="font-semibold text-[#0F5F5B]">已自动携带完整生成参数</div>
                        <div className="text-[#525866] truncate">{task.museum} · {task.artifactName}</div>
                        <div className="text-[#868C98] font-mono">Seed {task.consistency.seedLock}</div>
                      </div>
                    </div>

                    {duplicateCandidate && (
                      <div className="p-3 rounded-xl bg-[#FEF6E7] text-xs text-[#9A6E26] flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          去重提示：知识库已存在同馆同类条目「{duplicateCandidate.title}」，确认入库将自动保存为独立新版本。
                        </span>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-medium text-[#525866] mb-1">案例标题</label>
                      <input
                        type="text"
                        value={kbTitle}
                        onChange={(e) => setKbTitle(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs focus:outline-none focus:border-[#0F5F5B]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#525866] mb-1">设计理念与复盘</label>
                      <textarea
                        rows={3}
                        value={kbPhilosophy}
                        onChange={(e) => setKbPhilosophy(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs leading-relaxed focus:outline-none focus:border-[#0F5F5B]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#525866] mb-1">标签</label>
                        <input
                          type="text"
                          value={kbTags}
                          onChange={(e) => setKbTags(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#5C5954] mb-1">共享权限</label>
                        <StudioSelect
                          value={kbScope}
                          onChange={(v) => setKbScope(v as PermissionScope)}
                          size="sm"
                          options={[
                            { value: 'enterprise', label: '企业全员共享' },
                            { value: 'department', label: '本部门共享' },
                            { value: 'restricted', label: '馆方受限授权' },
                            { value: 'personal', label: '仅个人可见' },
                          ]}
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-xl bg-[#0F5F5B] hover:bg-[#0B4A47] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <BookMarked className="w-4 h-4" />
                      一键沉淀入库
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Project Brief & Cultural Context Slide-Over Drawer (PRD 3.1) */}
      {showProjectBriefDrawer && (
        <div
          className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex justify-end"
          onClick={() => setShowProjectBriefDrawer(false)}
        >
          <div
            className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#111318]">项目档案与馆藏上下文</h3>
                <p className="text-[11px] text-[#868C98] font-mono mt-0.5">{task.code}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowProjectBriefDrawer(false)}
                className="p-1.5 rounded-lg hover:bg-[#F5F6F8] text-[#868C98] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-5 overflow-y-auto text-xs flex-1">
              <div className="flex items-start gap-3.5 p-3 rounded-2xl bg-[#FAFBFD] border border-black/[0.06]">
                {task.artifactImage && (
                  <img
                    src={task.artifactImage}
                    alt={task.artifactName}
                    onClick={() =>
                      setLightbox({
                        src: task.artifactImage,
                        title: task.artifactName,
                        subtitle: `${task.museum} · ${task.dynasty}`,
                      })
                    }
                    className="w-16 h-16 rounded-xl object-cover shrink-0 cursor-zoom-in border border-black/[0.07]"
                  />
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-[#111318] leading-snug">{task.title}</div>
                  <div className="text-[11px] text-[#666D7A] mt-1">
                    {task.museum} · {task.dynasty} · {task.artifactName}
                  </div>
                  <div className="mt-1.5 inline-flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded bg-[#EBF5F4] text-[#0F5F5B] text-[10px] font-medium">
                      {task.category}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#F2F3F6] text-[#525866] text-[10px]">
                      {task.authScope === 'project_only' ? '馆方项目授权' : '企业公共授权'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[#868C98]">设计方向说明</div>
                <p className="text-[#111318] leading-relaxed bg-[#FAFBFD] p-3 rounded-xl border border-black/[0.05]">
                  {task.brief}
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[#868C98]">材质与工艺清单</div>
                <div className="flex flex-wrap gap-1.5">
                  {task.materials.map((m) => (
                    <span
                      key={m}
                      className="px-2.5 py-1 rounded-lg bg-[#F5F6F8] text-[#111318] text-[11px] font-medium"
                    >
                      {m}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[#868C98]">尺寸与交付约束</div>
                <div className="p-3 rounded-xl bg-[#FEF6E7]/70 text-[#9A6E26] leading-relaxed">
                  {task.constraints}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-black/[0.06]">
                <div className="p-3 rounded-xl bg-[#FAFBFD]">
                  <div className="text-[10px] text-[#868C98]">负责设计师</div>
                  <div className="font-semibold text-[#111318] mt-0.5">
                    {assignee.name}（{assignee.group}）
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#FAFBFD]">
                  <div className="text-[10px] text-[#868C98]">目标交付日期</div>
                  <div className="font-semibold text-[#111318] font-mono mt-0.5">{task.dueDate}</div>
                </div>
              </div>

              {task.meetingNotesFile && (
                <div className="pt-2 border-t border-black/[0.06]">
                  <div className="text-[11px] font-semibold text-[#868C98] mb-1.5">立项会议纪要</div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProjectBriefDrawer(false);
                      setShowMeetingModal(true);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#EBF5F4]/60 hover:bg-[#EBF5F4] text-[#0F5F5B] font-medium cursor-pointer transition-colors"
                  >
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <Paperclip className="w-3.5 h-3.5 shrink-0" />
                      {task.meetingNotesFile}
                    </span>
                    <span className="text-[11px] shrink-0">查看 →</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Generation Queue Panel (PRD 5.2 状态/错误原因/重试) */}
      {queueOpen && (
        <div className="fixed bottom-5 right-5 z-40 w-[340px] bg-white rounded-2xl border border-black/[0.08] shadow-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-black/[0.06] flex items-center justify-between bg-[#FAFBFD]">
            <span className="text-xs font-semibold text-[#111318]">生成任务队列</span>
            <div className="flex items-center gap-2">
              {jobs.some((j) => j.status !== 'running') && (
                <button
                  type="button"
                  onClick={() => setJobs((prev) => prev.filter((j) => j.status === 'running'))}
                  className="text-[11px] text-[#868C98] hover:text-[#111318] cursor-pointer"
                >
                  清空记录
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  enqueueJob(
                    '重绘超清细节节点',
                    models.find((m) => m.id === selectedModel)?.shortName ?? 'Liblib',
                    () => onNotify('重试成功：超清细节已完成生成'),
                    true
                  )
                }
                className="text-[11px] text-[#0F5F5B] hover:underline cursor-pointer"
              >
                异常重试演练
              </button>
              <button
                onClick={() => setQueueOpen(false)}
                className="p-1 rounded hover:bg-[#ECEEF2] text-[#868C98] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="p-3 space-y-2 max-h-[260px] overflow-y-auto">
            {jobs.length === 0 ? (
              <div className="text-center py-5 text-xs text-[#868C98]">暂无运行中的生成任务</div>
            ) : (
              jobs.map((job) => (
                <div key={job.id} className="p-2.5 rounded-xl bg-[#F7F8FA] space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#111318] truncate">{job.title}</span>
                    <span className="text-[10px] text-[#868C98] shrink-0">{job.modelName}</span>
                  </div>
                  {job.status === 'running' && (
                    <div className="h-1.5 rounded-full bg-[#E5E7EC] overflow-hidden">
                      <div
                        className="h-full bg-[#0F5F5B] rounded-full transition-all duration-300"
                        style={{ width: `${job.progress}%` }}
                      />
                    </div>
                  )}
                  {job.status === 'success' && (
                    <div className="flex items-center justify-between text-[11px] text-[#0F5F5B]">
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> 已完成
                      </span>
                      {job.retryAction && (
                        <button onClick={job.retryAction} className="text-[#525866] hover:text-[#111318] cursor-pointer">
                          重新运行
                        </button>
                      )}
                    </div>
                  )}
                  {job.status === 'error' && (
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#B91C1C]">
                      <span className="truncate">{job.errorMsg}</span>
                      {job.retryAction && (
                        <button
                          onClick={job.retryAction}
                          className="shrink-0 px-2 py-0.5 rounded bg-[#B91C1C] text-white font-medium cursor-pointer"
                        >
                          重试
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Side-by-Side Concept Comparison Modal */}
      {showCompareModal && comparedConcepts.length === 2 && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[3px] flex items-center justify-center p-4"
          onClick={() => setShowCompareModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-black/[0.08] w-full max-w-4xl max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#111318]">多方案并排细节对照</h3>
              <button
                onClick={() => setShowCompareModal(false)}
                className="p-1.5 rounded-lg hover:bg-[#F5F6F8] text-[#868C98] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
              {comparedConcepts.map((c) => (
                <div key={c.id} className="space-y-3">
                  <img
                    src={c.image}
                    alt={c.title}
                    className="w-full aspect-square object-cover rounded-xl bg-[#F2F3F6]"
                  />
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-semibold text-[#111318]">{c.title}</div>
                      <div className="text-xs text-[#868C98] font-mono">
                        {models.find((m) => m.id === c.modelId)?.name} · Seed {c.seed}
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        handleSelectMaster(c);
                        setShowCompareModal(false);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#0F5F5B] text-white text-xs font-medium cursor-pointer"
                    >
                      选为主方案
                    </button>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F7F8FA] text-xs text-[#525866] leading-relaxed">
                    {c.prompt}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Similar Artifact & External Source Verification Modal */}
      {showRefSourceModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[3px] flex items-center justify-center p-4"
          onClick={() => setShowRefSourceModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-black/[0.08] w-full max-w-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#111318]">同类文物素材与外部检索来源核验</h3>
                <p className="text-[11px] text-[#868C98] mt-0.5">
                  优先展示企业已授权文物库；外部检索结果保留来源供人工核验后引入
                </p>
              </div>
              <button
                onClick={() => setShowRefSourceModal(false)}
                className="p-1.5 rounded-lg hover:bg-[#F5F6F8] text-[#868C98] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              {EXTERNAL_REF_SOURCES.map((item) => {
                const isVerified = !!verifiedExtIds[item.id];
                return (
                  <div
                    key={item.id}
                    className="flex items-center gap-4 p-3 rounded-xl border border-black/[0.07] bg-[#FAFBFD]"
                  >
                    <img
                      src={item.image}
                      alt={item.title}
                      title="点击查看原图"
                      onClick={() =>
                        setLightbox({
                          src: item.image,
                          title: item.title,
                          subtitle: item.source,
                        })
                      }
                      className="w-16 h-16 rounded-lg object-cover shrink-0 bg-white border border-black/[0.06] cursor-zoom-in"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold text-[#111318] truncate">{item.title}</div>
                      <div className="text-[11px] text-[#666D7A] mt-0.5 truncate">{item.source}</div>
                      <div className="mt-1.5">
                        <span
                          className={`text-[10px] font-medium px-2 py-0.5 rounded-md ${
                            item.internal
                              ? 'bg-[#EBF5F4] text-[#0F5F5B]'
                              : isVerified
                                ? 'bg-[#EFF6FF] text-[#2563EB]'
                                : 'bg-[#FEF6E7] text-[#A97C36]'
                          }`}
                        >
                          {item.internal ? '企业授权库' : isVerified ? '外部来源·已人工核验' : '外部来源·待人工核验'}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setVerifiedExtIds((prev) => ({ ...prev, [item.id]: true }));
                        onNotify(`已核验并引入参考素材「${item.title}」`);
                      }}
                      className="shrink-0 px-3 py-1.5 rounded-lg bg-[#111318] hover:bg-[#0F5F5B] text-white text-xs font-medium cursor-pointer transition-colors"
                    >
                      {isVerified ? '已引入' : '核验并引入'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Meeting Notes / Design Brief Document Preview Modal */}
      {showMeetingModal && task.meetingNotesFile && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[3px] flex items-center justify-center p-4"
          onClick={() => setShowMeetingModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-black/[0.08] w-full max-w-lg overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <Paperclip className="w-4 h-4 text-[#0F5F5B] shrink-0" />
                <h3 className="text-sm font-semibold text-[#111318] truncate">
                  {task.meetingNotesFile}
                </h3>
              </div>
              <button
                onClick={() => setShowMeetingModal(false)}
                className="p-1.5 rounded-lg hover:bg-[#F5F6F8] text-[#868C98] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              {(meetingFileUrl || task.meetingNotesUrl) && /\.(png|jpe?g|webp|gif)$/i.test(task.meetingNotesFile) ? (
                <img
                  src={meetingFileUrl || task.meetingNotesUrl}
                  alt={task.meetingNotesFile}
                  className="w-full max-h-[340px] object-contain rounded-xl border border-black/[0.06] bg-[#FAFBFD]"
                />
              ) : (
                <div className="rounded-xl bg-[#F7F8FA] p-4 space-y-3 leading-relaxed text-[#111318]">
                  <div className="font-semibold text-sm">{task.title} · 立项评审结论</div>
                  <div>
                    <span className="text-[#868C98]">馆藏原型：</span>
                    {task.museum} · {task.artifactName}（{task.dynasty}）
                  </div>
                  <div>
                    <span className="text-[#868C98]">品类与材质：</span>
                    {task.category} · {task.materials.join(' / ')}
                  </div>
                  <div>
                    <span className="text-[#868C98]">尺寸与交付约束：</span>
                    {task.constraints}
                  </div>
                  <div>
                    <span className="text-[#868C98]">会议设计方向：</span>
                    {task.brief}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-black/[0.06]">
                <button
                  type="button"
                  onClick={() => {
                    onUpdateTask({ ...task, meetingNotesFile: undefined, meetingNotesUrl: undefined });
                    setMeetingFileUrl(null);
                    setShowMeetingModal(false);
                    onNotify('已删除该会议纪要附件');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#B91C1C] hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> 删除此附件
                </button>
                <div className="flex items-center gap-2">
                  {(meetingFileUrl || task.meetingNotesUrl) && (
                    <a
                      href={meetingFileUrl || task.meetingNotesUrl}
                      download={task.meetingNotesFile}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-black/[0.1] text-xs font-medium text-[#111318] hover:bg-[#F5F6F8]"
                    >
                      <Download className="w-3.5 h-3.5" /> 下载原件
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowMeetingModal(false)}
                    className="px-4 py-1.5 rounded-xl bg-[#111318] text-white text-xs font-medium cursor-pointer"
                  >
                    关闭
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {exportModal && (
        <PsAiExportModal
          mode={exportModal}
          task={task}
          projectTitle={task.title}
          previewImage={
            exportModal === 'illustrator'
              ? task.lineartImage || task.artifactImage
              : masterConcept?.image || task.artifactImage
          }
          onClose={() => setExportModal(null)}
          onConfirmExport={onNotify}
        />
      )}

      {lightbox && (
        <ImageLightbox
          src={lightbox.src}
          title={lightbox.title}
          subtitle={lightbox.subtitle}
          onClose={() => setLightbox(null)}
        />
      )}

      <ProjectAssetDrawer
        open={assetDrawerOpen}
        initialTab={assetDrawerTab}
        task={task}
        assets={projectAssetItems}
        revisionNotes={revisionNotes}
        currentUserName={currentUserName || assignee.name}
        onClose={() => setAssetDrawerOpen(false)}
        onHandoff={handleHandoffAsset}
        onPreviewImage={(src, title) => setLightbox({ src, title })}
        onAddRevisionNote={handleAddRevisionNote}
        onToggleRevisionResolved={(noteId) => {
          saveRevisionNotes(
            revisionNotes.map((n) => (n.id === noteId ? { ...n, resolved: !n.resolved } : n))
          );
        }}
        onDeleteRevisionNote={(noteId) => {
          saveRevisionNotes(revisionNotes.filter((n) => n.id !== noteId));
        }}
        onApplyRevisionToCurrentStep={handleApplyRevisionNote}
      />
    </div>
  );
};
