import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowUp,
  BookmarkPlus,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Columns2,
  Download,
  Eye,
  EyeOff,
  FileText,
  Film,
  Grid,
  Layers,
  Loader2,
  MessageSquarePlus,
  Minus,
  Package,
  Paperclip,
  Pencil,
  Plus,
  Sparkles,
  SquareDashedMousePointer,
  Sun,
  Type,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import type {
  AIModelConfig,
  ConceptVariant,
  DesignStage,
  DesignTask,
  KnowledgeAsset,
  ModelId,
  PermissionScope,
  PilotDesigner,
  RevisionNote,
  StageRoutingRule,
} from '../types';
import { api } from '../api';
import { WorkbenchModelSwitcher, type ThinkingEffort } from './WorkbenchModelSwitcher';
import { PsAiExportModal } from './PsAiExportModal';
import { ImageLightbox } from './ImageLightbox';
import { StudioSelect } from './StudioSelect';
import { ProjectAssetDrawer, type HandoffTarget, type ProjectAssetItem } from './ProjectAssetDrawer';
import { MultiImageLightingPanel } from './studio/MultiImageLightingPanel';
import { ArtTypographyPanel } from './studio/ArtTypographyPanel';
import { ExplodedBomPanel } from './studio/ExplodedBomPanel';
import { Jewelry3DPreviewPanel } from './studio/Jewelry3DPreviewPanel';
import { ProductVideoPanel } from './studio/ProductVideoPanel';
import { buildSingleImagePsdBuffer } from '../utils/psdExporter';
import { buildZipBlob, fetchImageAsBytes, triggerBlobDownload } from '../utils/zipBuilder';

interface CodexDesignWorkspaceProps {
  task: DesignTask;
  tasks: DesignTask[];
  isQuickMode: boolean;
  initialStage: DesignStage;
  initialTool?: string;
  models: AIModelConfig[];
  routingRules: StageRoutingRule[];
  assignee: PilotDesigner;
  currentUserName: string;
  reusedPromptBanner: { title: string; prompt: string; modelId?: ModelId } | null;
  onClearReusedBanner: () => void;
  onBackToHub: () => void;
  onChangeStage: (stage: DesignStage) => void;
  onUpdateTask: (updated: DesignTask) => void;
  onArchiveQuickToProject: (targetTaskId: string) => void;
  onArchiveToKnowledge: (asset: KnowledgeAsset) => void;
  onJumpToKnowledge: () => void;
  onJumpToModels?: () => void;
  onAiCallCompleted?: () => void;
  onNotify: (msg: string) => void;
}

interface ImageLayer {
  id: string;
  name: string;
  role: 'background' | 'subject' | 'lineart' | 'adjustment' | 'annotation';
  visible: boolean;
  opacity: number;
  url?: string;
  filterCss?: string;
  badge: string;
  /** Normalized default focus box (0-100%) when clicking this layer to edit */
  focusBox: { x: number; y: number; w: number; h: number };
}

interface CanvasTab {
  id: string;
  title: string;
  tag: string;
  kind: 'image' | '3d' | 'video' | 'lighting' | 'typography' | 'bom';
  imageUrl: string;
  beforeUrl?: string;
  isLineart?: boolean;
  prompt?: string;
  layers: ImageLayer[];
}

interface ThinkingStep {
  id: string;
  label: string;
  detail?: string;
  status: 'running' | 'done';
}

interface ChatOutputCard {
  id: string;
  title: string;
  tag: string;
  imageUrl: string;
  beforeUrl?: string;
  isLineart?: boolean;
  prompt?: string;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  attachedImage?: { url: string; label: string };
  targetBadge?: string; // e.g. "图层：02 主体器型与釉色层 · 框选区域"
  thinkingSteps?: ThinkingStep[];
  thinkingCollapsed?: boolean;
  outputs?: ChatOutputCard[];
  modelUsed?: string;
}

interface SelectionRect {
  x: number; // percent 0..100
  y: number;
  w: number;
  h: number;
}

function createLayersForImage(
  imageUrl: string,
  task: DesignTask,
  opts?: { isLineart?: boolean; beforeUrl?: string; adjustmentLabel?: string }
): ImageLayer[] {
  const layers: ImageLayer[] = [
    {
      id: 'layer-bg',
      name: '00 背景与展台光影层',
      role: 'background',
      visible: true,
      opacity: 1,
      badge: '底色/场景',
      focusBox: { x: 6, y: 6, w: 88, h: 88 },
    },
    {
      id: 'layer-subject',
      name: opts?.isLineart ? '01 轮廓线稿主体层（透明黑线）' : '01 核心器型与釉色主体层',
      role: 'subject',
      visible: true,
      opacity: 1,
      url: imageUrl,
      badge: opts?.isLineart ? '矢量线稿' : '主体材质',
      focusBox: { x: 18, y: 18, w: 64, h: 64 },
    },
  ];

  if (!opts?.isLineart && task.lineartImage) {
    layers.push({
      id: 'layer-lineart',
      name: '02 纹样轮廓线稿参考层',
      role: 'lineart',
      visible: false,
      opacity: 0.45,
      url: task.lineartImage,
      badge: '正片叠底',
      focusBox: { x: 22, y: 24, w: 56, h: 52 },
    });
  }

  if (opts?.beforeUrl && opts.beforeUrl !== imageUrl) {
    layers.push({
      id: 'layer-adjust',
      name: `03 局部修改层（${opts.adjustmentLabel || '重绘'}）`,
      role: 'adjustment',
      visible: true,
      opacity: 1,
      url: imageUrl,
      badge: '可开关对比',
      focusBox: { x: 25, y: 25, w: 50, h: 50 },
    });
  }

  layers.push({
    id: 'layer-anno',
    name: '04 色卡与尺寸工艺标注层',
    role: 'annotation',
    visible: false,
    opacity: 1,
    badge: '规范标注',
    focusBox: { x: 8, y: 76, w: 84, h: 18 },
  });

  return layers;
}

function buildInitialConversation(task: DesignTask): ChatTurn[] {
  const master =
    task.concepts.find((c) => c.id === task.consistency.masterConceptId) ||
    task.concepts.find((c) => c.isMaster) ||
    task.concepts[0];

  const turns: ChatTurn[] = [
    {
      id: `init-brief-${task.id}`,
      role: 'assistant',
      timestamp: '项目建档',
      text: `已加载文创项目 **「${task.title}」**（${task.museum} · ${task.dynasty} · ${task.category}）。\n\n点击下方任意图稿可在右侧展开**分层画布**，点选图层或直接拖拉蓝色虚线框即可提出局部修改要求；也可以直接在底部输入下一步想法。`,
      thinkingCollapsed: true,
      thinkingSteps: [
        { id: 's1', label: `读取文物原型：${task.artifactName}`, status: 'done' },
        { id: 's2', label: `加载工艺与材质要求：${task.materials.join('、')}`, status: 'done' },
        { id: 's3', label: `汇总项目已有阶段图稿与色卡规范`, status: 'done' },
      ],
      outputs: [
        ...(task.artifactImage
          ? [{ id: 'out-art', title: task.artifactName, tag: '文物原图', imageUrl: task.artifactImage }]
          : []),
        ...(task.lineartImage
          ? [{ id: 'out-line', title: '提取轮廓线稿', tag: '线稿', imageUrl: task.lineartImage, beforeUrl: task.artifactImage, isLineart: true }]
          : []),
      ],
    },
  ];

  const designOutputs: ChatOutputCard[] = [];
  if (master?.image) {
    designOutputs.push({
      id: `out-master-${master.id}`,
      title: master.title,
      tag: '主方案',
      imageUrl: master.image,
      prompt: master.prompt,
    });
  }
  if (task.inpaintAfterImage && task.inpaintAfterImage !== master?.image) {
    designOutputs.push({
      id: 'out-inpaint',
      title: '局部重绘配色稿',
      tag: '局部重绘',
      imageUrl: task.inpaintAfterImage,
      beforeUrl: master?.image || task.inpaintBeforeImage,
    });
  }
  if (task.multiviewImage) {
    designOutputs.push({
      id: 'out-mv',
      title: '同源四视角工程图',
      tag: '三视图',
      imageUrl: task.multiviewImage,
      beforeUrl: master?.image,
    });
  }
  if (task.packagingImage && task.packagingImage !== master?.image) {
    designOutputs.push({
      id: 'out-pkg',
      title: '礼盒包装延伸图',
      tag: '包装延伸',
      imageUrl: task.packagingImage,
      beforeUrl: master?.image,
    });
  }
  for (const c of task.concepts) {
    if (c.id === master?.id) continue;
    if (designOutputs.some((o) => o.imageUrl === c.image)) continue;
    designOutputs.push({
      id: `out-c-${c.id}`,
      title: c.title,
      tag: c.styleTag.includes('艺术字') ? '国风艺术字' : '备选方案',
      imageUrl: c.image,
      prompt: c.prompt,
    });
  }

  if (designOutputs.length > 0) {
    turns.push({
      id: `init-assets-${task.id}`,
      role: 'assistant',
      timestamp: '当前阶段成果',
      text: `当前项目已沉淀 ${designOutputs.length} 张分层成果图。点任意一张在右侧打开分层画布，选中任意图层或拉框输入修改意见，我会立即思考并产出新版。`,
      outputs: designOutputs,
    });
  }

  return turns;
}

export const CodexDesignWorkspace: React.FC<CodexDesignWorkspaceProps> = ({
  task,
  tasks,
  isQuickMode,
  initialStage,
  initialTool,
  models,
  routingRules,
  assignee,
  currentUserName,
  reusedPromptBanner,
  onClearReusedBanner,
  onBackToHub,
  onChangeStage,
  onUpdateTask,
  onArchiveQuickToProject,
  onArchiveToKnowledge,
  onJumpToKnowledge,
  onJumpToModels,
  onAiCallCompleted,
  onNotify,
}) => {
  const masterConcept =
    task.concepts.find((c) => c.id === task.consistency.masterConceptId) ||
    task.concepts.find((c) => c.isMaster) ||
    task.concepts[0];

  // Conversation state (persisted per project in sessionStorage so switching projects never loses thread!)
  const [turns, setTurns] = useState<ChatTurn[]>(() => {
    try {
      const saved = sessionStorage.getItem(`boyun_codex_chat_${task.id}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return buildInitialConversation(task);
  });

  // Right-hand Tabbed Layered Inspector Pane
  const [openTabs, setOpenTabs] = useState<CanvasTab[]>(() => {
    const initialImg =
      initialStage === 'lineart'
        ? task.lineartImage || task.artifactImage
        : masterConcept?.image || task.artifactImage;
    if (!initialImg) return [];
    const title = initialStage === 'lineart' ? '提取轮廓线稿' : masterConcept?.title || task.title;
    const isLine = initialStage === 'lineart' && Boolean(task.lineartImage);
    return [
      {
        id: 'tab-initial',
        title,
        tag: isLine ? '线稿' : '主方案',
        kind: 'image',
        imageUrl: initialImg,
        beforeUrl: isLine ? task.artifactImage : undefined,
        isLineart: isLine,
        prompt: masterConcept?.prompt,
        layers: createLayersForImage(initialImg, task, { isLineart: isLine }),
      },
    ];
  });
  const [activeTabId, setActiveTabId] = useState<string>('tab-initial');

  // Interactive Layer Selection & Codex-Style Blue Dashed Region Annotation!
  const [layersPanelOpen, setLayersPanelOpen] = useState(true);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectionRect, setSelectionRect] = useState<SelectionRect | null>(null);
  const [isDraggingBox, setIsDraggingBox] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const canvasStageRef = useRef<HTMLDivElement | null>(null);
  const [inlineComment, setInlineComment] = useState('');
  const [zoomPct, setZoomPct] = useState(100);
  const [compareMode, setCompareMode] = useState(false);
  const [compareSplit, setCompareSplit] = useState(50);

  // Composer state
  const [inputText, setInputText] = useState('');
  const [attachedFile, setAttachedFile] = useState<{ url: string; label: string } | null>(null);
  const [isThinking, setIsThinking] = useState(false);
  const [selectedModel, setSelectedModel] = useState<ModelId>('jimeng');
  const [selectedModelVersion, setSelectedModelVersion] = useState<string>('doubao-seedream-4-5');
  const [thinkingEffort, setThinkingEffort] = useState<ThinkingEffort>('High');
  const [isAutoRouted, setIsAutoRouted] = useState(true);
  const [autoRouteReason, setAutoRouteReason] = useState('智能路由');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Secondary Drawers & Modals (completely tucked away until clicked)
  const [drawerOpen, setDrawerOpen] = useState<'notes' | 'brief' | null>(null);
  const [exportModal, setExportModal] = useState<'illustrator' | 'photoshop' | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; title: string } | null>(null);
  const [kbDialogOpen, setKbDialogOpen] = useState(false);
  const [kbTitle, setKbTitle] = useState(`${task.title} · 定稿方案`);
  const [kbPhilosophy, setKbPhilosophy] = useState(`提取「${task.artifactName}」核心纹样与比例，结合现代工艺落地。`);
  const [kbScope, setKbScope] = useState<PermissionScope>(task.authScope === 'project_only' ? 'restricted' : 'enterprise');
  const [isZipping, setIsZipping] = useState(false);
  const [sampleRound, setSampleRound] = useState<'首次打样' | '二次打样' | '终审样品'>('首次打样');
  const [sampleFeedback, setSampleFeedback] = useState('');
  const [samplePhotoUrl, setSamplePhotoUrl] = useState('');

  const revisionNotes: RevisionNote[] = task.revisionNotes ?? [];
  const unresolvedNotes = revisionNotes.filter((n) => !n.resolved);
  const activeTab = openTabs.find((t) => t.id === activeTabId) || openTabs[0] || null;

  // Open extension tool tab if launched from Hub Quick Tools (typography / lighting / 3d / video)
  useEffect(() => {
    if (initialTool && ['typography', 'lighting', '3d', 'video', 'bom'].includes(initialTool)) {
      openSpecialTab(initialTool as Exclude<CanvasTab['kind'], 'image'>);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTool]);

  // Persist per-project conversation
  useEffect(() => {
    if (!task.id) return;
    try {
      sessionStorage.setItem(`boyun_codex_chat_${task.id}`, JSON.stringify(turns.slice(-40)));
    } catch {
      // ignore
    }
  }, [task.id, turns]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns.length, isThinking]);

  useEffect(() => {
    if (reusedPromptBanner) {
      setInputText(`参考「${reusedPromptBanner.title}」生成新方案：${reusedPromptBanner.prompt}`);
    }
  }, [reusedPromptBanner]);

  const openImageInRightPane = (card: ChatOutputCard) => {
    const existing = openTabs.find((t) => t.kind === 'image' && t.imageUrl === card.imageUrl);
    if (existing) {
      setActiveTabId(existing.id);
      setSelectionRect(null);
      setSelectedLayerId(null);
      setCompareMode(false);
      return;
    }
    const newTab: CanvasTab = {
      id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: card.title,
      tag: card.tag,
      kind: 'image',
      imageUrl: card.imageUrl,
      beforeUrl: card.beforeUrl,
      isLineart: card.isLineart,
      prompt: card.prompt,
      layers: createLayersForImage(card.imageUrl, task, {
        isLineart: card.isLineart,
        beforeUrl: card.beforeUrl,
        adjustmentLabel: card.tag,
      }),
    };
    setOpenTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTab.id);
    setSelectionRect(null);
    setSelectedLayerId(null);
    setCompareMode(false);
    setZoomPct(100);
  };

  const openSpecialTab = (kind: Exclude<CanvasTab['kind'], 'image'>) => {
    const existing = openTabs.find((t) => t.kind === kind);
    if (existing) {
      setActiveTabId(existing.id);
      return;
    }
    const titleMap: Record<Exclude<CanvasTab['kind'], 'image'>, string> = {
      '3d': '3D 建模预演',
      video: '动态视频展示',
      lighting: '多图融图打光',
      typography: '国风艺术字',
      bom: '部件工艺清单',
    };
    const tab: CanvasTab = {
      id: `tab-${kind}-${Date.now()}`,
      title: titleMap[kind],
      tag: '专项工具',
      kind,
      imageUrl: activeTab?.imageUrl || masterConcept?.image || task.artifactImage,
      layers: [],
    };
    setOpenTabs((prev) => [...prev, tab]);
    setActiveTabId(tab.id);
  };

  const closeTab = (tabId: string) => {
    setOpenTabs((prev) => {
      const next = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        setActiveTabId(next[next.length - 1]?.id || '');
      }
      return next;
    });
    setSelectionRect(null);
    setSelectedLayerId(null);
  };

  const toggleLayerVisibility = (tabId: string, layerId: string) => {
    setOpenTabs((prev) =>
      prev.map((tab) =>
        tab.id !== tabId
          ? tab
          : {
              ...tab,
              layers: tab.layers.map((l) => (l.id === layerId ? { ...l, visible: !l.visible } : l)),
            }
      )
    );
  };

  // Click any layer in the Layers Panel -> highlight its box on canvas + pop open inline edit bubble!
  const handleSelectLayerForEdit = (layer: ImageLayer) => {
    setSelectedLayerId(layer.id);
    setSelectMode(true);
    setCompareMode(false);
    setSelectionRect(layer.focusBox);
    setInlineComment('');
  };

  // Pick optimal model automatically for any natural-language user intent
  const routeModelForIntent = (intent: 'lineart' | 'concept' | 'inpaint' | 'multiview' | 'packaging' | 'chat') => {
    if (!isAutoRouted) return { pid: selectedModel, ver: selectedModelVersion, label: selectedModelVersion || selectedModel };
    const pickRule = (ruleId: string, fb: ModelId) =>
      routingRules.find((r) => r.id === ruleId)?.primaryModelId || fb;
    if (intent === 'lineart') {
      const pid = pickRule('lineart', 'liblib');
      setSelectedModel(pid);
      setSelectedModelVersion('liblib-lineart-v2');
      setAutoRouteReason('线稿提取');
      return { pid, ver: 'liblib-lineart-v2', label: 'Liblib Lineart' };
    }
    if (intent === 'inpaint' || intent === 'multiview') {
      const pid = pickRule('deepen', 'liblib');
      setSelectedModel(pid);
      setSelectedModelVersion('liblib-flux-pro');
      setAutoRouteReason(intent === 'inpaint' ? '图层局部重绘' : '同源三视图');
      return { pid, ver: 'liblib-flux-pro', label: 'Liblib Flux' };
    }
    if (intent === 'chat') {
      const pid = pickRule('prompt', 'chatgpt');
      setSelectedModel(pid);
      setSelectedModelVersion('gpt-6.3-astra');
      setAutoRouteReason('灵感与策略');
      return { pid, ver: 'gpt-6.3-astra', label: 'GPT-6.3 Astra' };
    }
    const pid = pickRule('concept', 'jimeng');
    setSelectedModel(pid);
    setSelectedModelVersion('doubao-seedream-4-5');
    setAutoRouteReason(intent === 'packaging' ? '礼盒包装延伸' : '概念方案生图');
    return { pid, ver: 'doubao-seedream-4-5', label: '即梦 Seedream 4.5' };
  };

  // Real Sobel Lineart extraction helper
  const runLocalSobelLineart = async (src: string): Promise<string> => {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('底图加载失败'));
      el.src = src;
    });
    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, size, size);
    const sc = Math.min(size / img.naturalWidth, size / img.naturalHeight);
    ctx.drawImage(img, (size - img.naturalWidth * sc) / 2, (size - img.naturalHeight * sc) / 2, img.naturalWidth * sc, img.naturalHeight * sc);
    const imgData = ctx.getImageData(0, 0, size, size);
    const d = imgData.data;
    const gray = new Float32Array(size * size);
    for (let i = 0; i < size * size; i++) gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    const out = ctx.createImageData(size, size);
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const i = y * size + x;
        const gx = -gray[i - size - 1] + gray[i - size + 1] - 2 * gray[i - 1] + 2 * gray[i + 1] - gray[i + size - 1] + gray[i + size + 1];
        const gy = -gray[i - size - 1] - 2 * gray[i - size] - gray[i - size + 1] + gray[i + size - 1] + 2 * gray[i + size] + gray[i + size + 1];
        const mag = Math.sqrt(gx * gx + gy * gy) / 1.15;
        const ink = mag > 30 ? Math.max(20, 255 - Math.min(255, (mag - 30) * 3.8)) : 255;
        const o = i * 4;
        out.data[o] = ink;
        out.data[o + 1] = ink;
        out.data[o + 2] = ink;
        out.data[o + 3] = 255;
      }
    }
    ctx.putImageData(out, 0, 0);
    return canvas.toDataURL('image/png');
  };

  // Real box-masked local composite for precise regional inpaint
  const runRegionalInpaintComposite = async (
    src: string,
    rect: SelectionRect,
    instruction: string
  ): Promise<{ compositeDataUrl: string; maskDataUrl: string }> => {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('底图加载失败'));
      el.src = src;
    });
    const size = 1024;
    const base = document.createElement('canvas');
    base.width = size;
    base.height = size;
    const bctx = base.getContext('2d')!;
    bctx.drawImage(img, 0, 0, size, size);

    // Choose nuanced color/material filter matching the user's Chinese instruction
    let filter = 'hue-rotate(16deg) saturate(1.18) brightness(1.04)';
    if (/天青|浅青|影青|淡蓝|蓝/.test(instruction)) filter = 'hue-rotate(34deg) saturate(1.22) brightness(1.06)';
    else if (/朱砂|红|南红|暖/.test(instruction)) filter = 'hue-rotate(-140deg) saturate(1.18) brightness(0.98)';
    else if (/鎏金|金|黄|琥珀|暖金/.test(instruction)) filter = 'sepia(0.35) saturate(1.32) brightness(1.04)';
    else if (/月白|米白|浅|亮|素/.test(instruction)) filter = 'saturate(0.45) brightness(1.12) contrast(1.04)';
    else if (/深|暗|墨|黑/.test(instruction)) filter = 'brightness(0.84) contrast(1.12) saturate(1.1)';

    const fx = document.createElement('canvas');
    fx.width = size;
    fx.height = size;
    const fctx = fx.getContext('2d')!;
    fctx.filter = filter;
    fctx.drawImage(img, 0, 0, size, size);

    // Feather mask strictly inside the user's drawn blue dashed box!
    const mask = document.createElement('canvas');
    mask.width = size;
    mask.height = size;
    const mctx = mask.getContext('2d')!;
    const rx = (rect.x / 100) * size;
    const ry = (rect.y / 100) * size;
    const rw = Math.max(24, (rect.w / 100) * size);
    const rh = Math.max(24, (rect.h / 100) * size);
    mctx.fillStyle = '#FFFFFF';
    mctx.filter = 'blur(8px)';
    mctx.fillRect(rx, ry, rw, rh);

    const cut = document.createElement('canvas');
    cut.width = size;
    cut.height = size;
    const cctx = cut.getContext('2d')!;
    cctx.drawImage(fx, 0, 0);
    cctx.globalCompositeOperation = 'destination-in';
    cctx.drawImage(mask, 0, 0);
    bctx.drawImage(cut, 0, 0);

    return {
      compositeDataUrl: base.toDataURL('image/png'),
      maskDataUrl: mask.toDataURL('image/png'),
    };
  };

  // CORE ENGINE: Run Codex-style Thinking Flow -> Real Backend Execution -> Output Layered Image Card!
  const executeDesignPrompt = async (opts: {
    prompt: string;
    explicitIntent?: 'lineart' | 'concept' | 'inpaint' | 'multiview' | 'packaging' | 'chat';
    targetImageUrl?: string;
    targetLayer?: ImageLayer | null;
    region?: SelectionRect | null;
    attached?: { url: string; label: string } | null;
  }) => {
    const text = opts.prompt.trim();
    if (!text || isThinking) return;

    // Infer natural intent when user types freely in chat
    let intent = opts.explicitIntent;
    if (!intent) {
      if (opts.region || opts.targetLayer || /修改|改色|局部|换釉|变细|加粗|重绘|去掉|替换/.test(text)) {
        intent = 'inpaint';
      } else if (/线稿|描线|轮廓|矢量/.test(text)) {
        intent = 'lineart';
      } else if (/三视图|四视角|正视图|侧视图|背视图|拆解/.test(text)) {
        intent = 'multiview';
      } else if (/包装|礼盒|天地盖|内托|外盒/.test(text)) {
        intent = 'packaging';
      } else if (/生成|画|设计|方案|概念|出图|风格/.test(text)) {
        intent = 'concept';
      } else {
        intent = 'chat';
      }
    }

    const routed = routeModelForIntent(intent);
    const sourceUrl =
      opts.attached?.url ||
      opts.targetImageUrl ||
      (activeTab?.kind === 'image' ? activeTab.imageUrl : '') ||
      masterConcept?.image ||
      task.artifactImage;

    const targetBadge = opts.targetLayer
      ? `图层：${opts.targetLayer.name}${opts.region ? ` · 选区 (${Math.round(opts.region.x)}%, ${Math.round(opts.region.y)}%)` : ''}`
      : opts.region
        ? `画布框选区 (${Math.round(opts.region.x)}%, ${Math.round(opts.region.y)}% · ${Math.round(opts.region.w)}×${Math.round(opts.region.h)}%)`
        : undefined;

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      timestamp: '刚刚',
      attachedImage: opts.attached || (opts.region && sourceUrl ? { url: sourceUrl, label: activeTab?.title || '当前图层' } : undefined),
      targetBadge,
    };

    const assistantId = `a-${Date.now() + 1}`;
    const initialSteps: ThinkingStep[] =
      intent === 'inpaint'
        ? [
            { id: 't1', label: `定位目标图层与框选区域${opts.targetLayer ? `（${opts.targetLayer.name}）` : ''}`, status: 'running' },
            { id: 't2', label: `锁定非选区纹样与结构不变，调用 ${routed.label} 执行精准修改`, status: 'running' },
            { id: 't3', label: '合成新版分层画布并同步项目版本记录', status: 'running' },
          ]
        : intent === 'lineart'
          ? [
              { id: 't1', label: '读取当前底图并提取核心轮廓边缘', status: 'running' },
              { id: 't2', label: '自动去白底生成透明黑线图层', status: 'running' },
            ]
          : intent === 'chat'
            ? [
                { id: 't1', label: `结合「${task.artifactName}」文化背景与工艺约束思考方案`, status: 'running' },
                { id: 't2', label: `调用 ${routed.label} 生成可执行设计建议与提示词`, status: 'running' },
              ]
            : [
                { id: 't1', label: `继承项目上下文（${task.museum} · 锁定主色卡与参考图）`, status: 'running' },
                { id: 't2', label: `路由至 ${routed.label}（${thinkingEffort}）生成高清成果`, status: 'running' },
                { id: 't3', label: '构建独立分层结构并写入项目图稿', status: 'running' },
              ];

    const pendingAssistant: ChatTurn = {
      id: assistantId,
      role: 'assistant',
      text: '',
      timestamp: '思考中...',
      thinkingSteps: initialSteps,
      thinkingCollapsed: false,
      modelUsed: `${routed.label} · ${thinkingEffort}`,
    };

    setTurns((prev) => [...prev, userTurn, pendingAssistant]);
    setIsThinking(true);
    setSelectionRect(null);
    setSelectMode(false);
    setInlineComment('');

    const updateTurn = (patch: Partial<ChatTurn>) => {
      setTurns((prev) => prev.map((t) => (t.id === assistantId ? { ...t, ...patch } : t)));
    };

    try {
      if (intent === 'lineart') {
        const lineDataUrl = await runLocalSobelLineart(sourceUrl);
        const res = await api.aiLineart({
          taskId: task.id,
          style: 'vector',
          denoise: 68,
          localLineartDataUrl: lineDataUrl,
        });
        const outUrl = res.resultUrl || lineDataUrl;
        const snap = {
          id: `v-line-${Date.now()}`,
          version: `v${(task.versions?.length || 0) + 1}.0`,
          stage: 'lineart' as DesignStage,
          title: '对话提取透明线稿',
          image: outUrl,
          modelId: routed.pid,
          author: currentUserName,
          timestamp: '刚刚',
          note: text.slice(0, 80),
        };
        onUpdateTask({ ...task, lineartImage: outUrl, versions: [snap, ...(task.versions || [])] });
        const card: ChatOutputCard = {
          id: `card-${Date.now()}`,
          title: '提取透明轮廓线稿',
          tag: '线稿',
          imageUrl: outUrl,
          beforeUrl: sourceUrl,
          isLineart: true,
        };
        updateTurn({
          timestamp: '刚刚',
          thinkingSteps: initialSteps.map((s) => ({ ...s, status: 'done' })),
          thinkingCollapsed: true,
          text: '已完成清晰轮廓线稿提取并自动去白底。已在右侧分层画布打开，你可以直接点「导出分层 PSD / Ai 矢量」，或继续对我说「按这张线稿生成概念方案」。',
          outputs: [card],
        });
        openImageInRightPane(card);
        onChangeStage('lineart');
      } else if (intent === 'inpaint') {
        const box = opts.region || opts.targetLayer?.focusBox || { x: 20, y: 20, w: 60, h: 60 };
        const { compositeDataUrl, maskDataUrl } = await runRegionalInpaintComposite(sourceUrl, box, text);
        const res = await api.aiInpaint({
          taskId: task.id,
          modelId: routed.pid,
          modelVersion: routed.ver || undefined,
          sourceImageUrl: sourceUrl,
          maskDataUrl,
          localCompositeDataUrl: compositeDataUrl,
          prompt: text,
          keepPrompt: opts.targetLayer
            ? `仅修改「${opts.targetLayer.name}」，其余未选中图层与结构完全锁定不变`
            : '非框选区域造型与纹样保持不变',
          glazeName: opts.targetLayer ? opts.targetLayer.badge : '框选局部修改',
        });
        const outUrl = res.resultUrl;
        const newVar: ConceptVariant = {
          id: `c-mod-${Date.now()}`,
          title: `局部修改 · ${text.slice(0, 12)}`,
          styleTag: '图层修改',
          image: outUrl,
          modelId: routed.pid,
          prompt: text,
          seed: task.consistency.seedLock,
          aspectRatio: '1:1',
          createdAt: '刚刚',
        };
        onUpdateTask({
          ...task,
          inpaintAfterImage: outUrl,
          concepts: [newVar, ...task.concepts],
          versions: res.task?.versions || task.versions,
        });
        const card: ChatOutputCard = {
          id: `card-${Date.now()}`,
          title: newVar.title,
          tag: opts.targetLayer ? `已改·${opts.targetLayer.badge}` : '框选修改版',
          imageUrl: outUrl,
          beforeUrl: sourceUrl,
          prompt: text,
        };
        updateTurn({
          timestamp: '刚刚',
          thinkingSteps: initialSteps.map((s) => ({ ...s, status: 'done' })),
          thinkingCollapsed: true,
          text:
            res.executionMode === 'live'
              ? `已按你指定的${opts.targetLayer ? `图层「${opts.targetLayer.name}」` : '框选区域'}完成云端精准局部修改，非选区纹样保持锁定不变。右侧画布已自动切至新版并生成独立「03 局部修改层」，可开关图层或点「对比」查看改前改后。`
              : `已按你的${opts.targetLayer ? `图层「${opts.targetLayer.name}」` : '精准框选区'}完成像素级局部修改并更新右侧分层画布（在模型中心绑定云端 Key 后将自动走云端重绘大模型）。可点右侧图层栏开关「03 局部修改层」直接对比效果。`,
          outputs: [card],
        });
        openImageInRightPane(card);
        onChangeStage('deepen');
      } else if (intent === 'chat') {
        const res = await api.aiChat({
          taskId: task.id,
          taskTitle: task.title,
          museum: task.museum,
          artifactName: task.artifactName,
          dynasty: task.dynasty,
          category: task.category,
          modelId: routed.pid,
          modelVersion: routed.ver || undefined,
          messages: [{ role: 'user', content: text }],
        });
        updateTurn({
          timestamp: '刚刚',
          thinkingSteps: initialSteps.map((s) => ({ ...s, status: 'done' })),
          thinkingCollapsed: true,
          text: res.reply,
        });
      } else {
        // concept / multiview / packaging
        const res = await api.aiGenerate({
          taskId: task.id,
          modelId: routed.pid,
          modelVersion: routed.ver || undefined,
          prompt: `${task.artifactName}（${task.museum}）${text}`,
          styleTag: intent === 'multiview' ? '同源四视角' : intent === 'packaging' ? '礼盒包装' : '概念方案',
          fallbackImage:
            intent === 'multiview'
              ? task.multiviewImage || sourceUrl
              : intent === 'packaging'
                ? task.packagingImage || sourceUrl
                : sourceUrl,
        });
        const outUrl = res.variant.image;
        const snap = {
          id: `v-gen-${Date.now()}`,
          version: `v${(task.versions?.length || 0) + 1}.0`,
          stage: (intent === 'concept' ? 'concept' : 'deepen') as DesignStage,
          title: intent === 'multiview' ? '同源四视角工程图' : intent === 'packaging' ? '礼盒包装延伸图' : res.variant.title,
          image: outUrl,
          modelId: routed.pid,
          author: currentUserName,
          timestamp: '刚刚',
          note: text.slice(0, 90),
        };
        if (intent === 'multiview') {
          onUpdateTask({ ...task, multiviewImage: outUrl, versions: [snap, ...(task.versions || [])] });
        } else if (intent === 'packaging') {
          onUpdateTask({ ...task, packagingImage: outUrl, versions: [snap, ...(task.versions || [])] });
        } else {
          onUpdateTask({ ...task, concepts: [res.variant, ...task.concepts], versions: [snap, ...(task.versions || [])] });
        }
        const card: ChatOutputCard = {
          id: `card-${Date.now()}`,
          title: snap.title,
          tag: intent === 'multiview' ? '三视图' : intent === 'packaging' ? '包装' : '概念方案',
          imageUrl: outUrl,
          beforeUrl: sourceUrl,
          prompt: text,
        };
        updateTurn({
          timestamp: '刚刚',
          thinkingSteps: initialSteps.map((s) => ({ ...s, status: 'done' })),
          thinkingCollapsed: true,
          text:
            res.executionMode === 'live'
              ? `已生成「${snap.title}」并在右侧打开分层画布。你可以直接点击任意图层或在图上拉框提出下一轮修改。`
              : `已按项目上下文输出「${snap.title}」并在右侧打开分层画布（注：${res.notice}）。你可以继续在右侧点选图层或拉框修改，也可直接上传外部成品图接力编辑。`,
          outputs: [card],
        });
        openImageInRightPane(card);
        onChangeStage(intent === 'concept' ? 'concept' : 'deepen');
      }
      onAiCallCompleted?.();
    } catch (err) {
      updateTurn({
        timestamp: '刚刚',
        thinkingSteps: initialSteps.map((s) => ({ ...s, status: 'done' })),
        thinkingCollapsed: true,
        text: `执行未完成：${err instanceof Error ? err.message : '请稍后重试'}`,
      });
    } finally {
      setIsThinking(false);
    }
  };

  // Dragging blue dashed selection rectangle on right canvas (1:1 Codex Doc Review UX!)
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!selectMode || !canvasStageRef.current) return;
    if ((e.target as HTMLElement).closest('[data-inline-bubble="true"]')) return;
    const rect = canvasStageRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    dragStartRef.current = { x, y };
    setSelectedLayerId(null);
    setSelectionRect({ x, y, w: 0, h: 0 });
    setIsDraggingBox(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingBox || !dragStartRef.current || !canvasStageRef.current) return;
    const rect = canvasStageRef.current.getBoundingClientRect();
    const cx = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const cy = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    const sx = dragStartRef.current.x;
    const sy = dragStartRef.current.y;
    setSelectionRect({
      x: Math.min(sx, cx),
      y: Math.min(sy, cy),
      w: Math.abs(cx - sx),
      h: Math.abs(cy - sy),
    });
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingBox) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    setIsDraggingBox(false);
    dragStartRef.current = null;
    if (selectionRect && (selectionRect.w < 4 || selectionRect.h < 4)) {
      // Single click creates a clean centered 36x28% box around click point
      setSelectionRect({
        x: Math.max(2, Math.min(62, selectionRect.x - 18)),
        y: Math.max(2, Math.min(70, selectionRect.y - 14)),
        w: 36,
        h: 28,
      });
    }
  };

  const handleSubmitInlineBoxEdit = () => {
    if (!inlineComment.trim() || !activeTab) return;
    const targetLayer = activeTab.layers.find((l) => l.id === selectedLayerId) || null;
    executeDesignPrompt({
      prompt: inlineComment.trim(),
      explicitIntent: 'inpaint',
      targetImageUrl: activeTab.imageUrl,
      targetLayer,
      region: selectionRect,
    });
  };

  const handleUploadAttach = async (file: File | undefined) => {
    if (!file) return;
    try {
      const up = await api.uploadFile(file);
      const label = file.name.replace(/\.[^.]+$/, '').slice(0, 18);
      setAttachedFile({ url: up.url, label });
      openImageInRightPane({
        id: `up-${Date.now()}`,
        title: label,
        tag: '本地导入',
        imageUrl: up.url,
      });
      onNotify(`已导入「${label}」，可在右侧直接框选修改或在下方输入指令`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '上传失败');
    }
  };

  const handleExportActiveTabPsd = async () => {
    if (!activeTab || activeTab.kind !== 'image') return;
    try {
      onNotify(`正在生成「${activeTab.title}」独立分层 PSD...`);
      const res = await buildSingleImagePsdBuffer({
        imageSrc: activeTab.imageUrl,
        layerTitle: activeTab.title,
        projectTitle: task.title,
        task,
        sizePx: 2048,
        dpi: 300,
        isLineart: activeTab.isLineart,
        includeAnnotation: true,
      });
      const blob = new Blob([res.buffer], { type: 'image/vnd.adobe.photoshop' });
      triggerBlobDownload(blob, `${task.code}_${activeTab.title.slice(0, 14).replace(/[\\/:*?"<>|]/g, '_')}.psd`);
      onNotify(`已导出「${activeTab.title}」独立分层 .PSD（共 ${res.layerCount} 个独立图层，画面干净无叠加）`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '导出失败');
    }
  };

  const handleDownloadFullZip = async () => {
    setIsZipping(true);
    try {
      const entries: { name: string; data: Uint8Array | string }[] = [
        {
          name: '00_项目设计说明.txt',
          data: [
            `项目：${task.code} ${task.title}`,
            `馆藏文物：${task.museum} · ${task.artifactName}（${task.dynasty}）`,
            `品类材质：${task.category} ｜ ${task.materials.join('、')}`,
            `工艺要求：${task.constraints}`,
          ].join('\n'),
        },
      ];
      const allCards = turns.flatMap((t) => t.outputs || []);
      const seen = new Set<string>();
      let idx = 1;
      for (const c of allCards) {
        if (!c.imageUrl || seen.has(c.imageUrl)) continue;
        seen.add(c.imageUrl);
        const prefix = String(idx).padStart(2, '0');
        const clean = c.title.slice(0, 14).replace(/[\\/:*?"<>|]/g, '_');
        const raw = await fetchImageAsBytes(c.imageUrl);
        if (raw) entries.push({ name: `高清原图/${prefix}_${clean}.png`, data: raw });
        try {
          const psd = await buildSingleImagePsdBuffer({
            imageSrc: c.imageUrl,
            layerTitle: c.title,
            projectTitle: task.title,
            task,
            sizePx: 1536,
            dpi: 300,
            isLineart: c.isLineart,
            includeAnnotation: true,
          });
          entries.push({ name: `PSD独立分层稿/${prefix}_${clean}.psd`, data: new Uint8Array(psd.buffer) });
        } catch {
          // continue
        }
        idx++;
      }
      const zipBlob = buildZipBlob(entries);
      triggerBlobDownload(zipBlob, `${task.code}_${task.title.slice(0, 14)}_全套交付件.zip`);
      onNotify(`已打包全套交付件 .ZIP（共 ${entries.length} 个文件，含一图一档独立分层 PSD）`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '打包失败');
    } finally {
      setIsZipping(false);
    }
  };

  // Deduplicated assets list for Drawer
  const drawerAssets: ProjectAssetItem[] = useMemo(() => {
    const seen = new Set<string>();
    const list: ProjectAssetItem[] = [];
    for (const turn of turns) {
      for (const c of turn.outputs || []) {
        if (!c.imageUrl || seen.has(c.imageUrl)) continue;
        seen.add(c.imageUrl);
        list.push({ id: c.id, label: c.title, tag: c.tag, url: c.imageUrl, isLineart: c.isLineart });
      }
    }
    return list;
  }, [turns]);

  const handleDrawerHandoff = (target: HandoffTarget, asset: ProjectAssetItem) => {
    if (target === 'psd') {
      openImageInRightPane({ id: asset.id, title: asset.label, tag: asset.tag, imageUrl: asset.url, isLineart: asset.isLineart });
      setTimeout(() => handleExportActiveTabPsd(), 80);
      return;
    }
    if (target === 'video') {
      openSpecialTab('video');
      return;
    }
    openImageInRightPane({ id: asset.id, title: asset.label, tag: asset.tag, imageUrl: asset.url, isLineart: asset.isLineart });
    if (target === 'inpaint') {
      setSelectMode(true);
      onNotify(`已在右侧打开「${asset.label}」，直接拉框或点图层即可提修改`);
    } else if (target === 'multiview') {
      executeDesignPrompt({ prompt: `基于「${asset.label}」生成严格等比例同源四视角工程图`, explicitIntent: 'multiview', targetImageUrl: asset.url });
    } else if (target === 'packaging') {
      executeDesignPrompt({ prompt: `沿用「${asset.label}」核心纹样与色卡延展天地盖礼盒包装`, explicitIntent: 'packaging', targetImageUrl: asset.url });
    }
  };

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-[#FAF9F6]">
      {/* Top 48px Codex-Clean Header */}
      <header className="h-12 shrink-0 bg-white border-b border-[#1C1917]/[0.07] px-4 flex items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-[#5C5954] hover:text-[#1A1816] hover:bg-[#F3F0E9] cursor-pointer transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            全部项目
          </button>
          <span className="text-[#D4CFC5]">/</span>
          {isQuickMode ? (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FBF5E8] text-[#A67B35] text-[11px] font-semibold">
                <Zap className="w-3 h-3" /> 自由创作对话
              </span>
              {tasks.length > 0 && (
                <StudioSelect
                  size="sm"
                  value=""
                  placeholder="归档至项目..."
                  onChange={(val) => val && onArchiveQuickToProject(val)}
                  className="w-[150px]"
                  options={tasks.map((t) => ({ value: t.id, label: t.title.slice(0, 12), sublabel: t.museum }))}
                />
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setDrawerOpen('brief')}
              className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-[#F3F0E9] cursor-pointer min-w-0 transition-colors"
            >
              {task.artifactImage && (
                <img src={task.artifactImage} alt={task.artifactName} className="w-5 h-5 rounded-md object-cover border border-black/[0.08] shrink-0" />
              )}
              <span className="text-[13px] font-semibold text-[#1A1816] truncate max-w-[260px]">
                {task.title}
              </span>
              <span className="hidden xl:inline text-[11px] text-[#8C877E] truncate">· {task.museum}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDrawerOpen('notes')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#1C1917]/[0.09] bg-white hover:bg-[#FAF8F4] text-xs font-medium text-[#5C5954] cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5 text-[#135B56]" />
            批注
            {unresolvedNotes.length > 0 && (
              <span className="px-1.5 rounded-full bg-[#FEF3C7] text-[#B45309] text-[10px] font-semibold">
                {unresolvedNotes.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen('brief')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#1C1917]/[0.09] bg-white hover:bg-[#FAF8F4] text-xs font-medium text-[#5C5954] cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-[#135B56]" />
            档案与打样
          </button>
          <button
            type="button"
            disabled={isZipping}
            onClick={handleDownloadFullZip}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#1C1917]/[0.09] bg-white hover:bg-[#FAF8F4] text-xs font-medium text-[#5C5954] cursor-pointer disabled:opacity-50"
          >
            {isZipping ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5 text-[#135B56]" />}
            打包交付件
          </button>
        </div>
      </header>

      {/* Main Split Workspace: [Left Codex Conversation Thread] + [Right Tabbed Layered Canvas Inspector] */}
      <div className="flex-1 flex overflow-hidden">
        {/* LEFT PANE: Codex-Style Continuous Design Conversation */}
        <section
          className={`flex flex-col bg-[#FAF9F6] border-r border-[#1C1917]/[0.08] overflow-hidden transition-all ${
            openTabs.length > 0 ? 'w-[430px] xl:w-[470px] shrink-0' : 'flex-1 max-w-3xl mx-auto border-r-0'
          }`}
        >
          {/* Scrollable Messages & Collapsible Thinking Steps */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
            {turns.map((turn) => (
              <div key={turn.id} className="space-y-2.5">
                {turn.role === 'user' ? (
                  <div className="flex justify-end">
                    <div className="max-w-[88%] rounded-2xl rounded-tr-md bg-[#EFECE5] px-3.5 py-2.5 text-[12.5px] text-[#1A1816] space-y-1.5">
                      {turn.targetBadge && (
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/90 text-[#135B56] text-[10.5px] font-medium border border-[#135B56]/20">
                          <Layers className="w-3 h-3" />
                          {turn.targetBadge}
                        </div>
                      )}
                      {turn.attachedImage && (
                        <div className="flex items-center gap-2 p-1.5 rounded-lg bg-white/75 border border-black/[0.06]">
                          <img src={turn.attachedImage.url} alt={turn.attachedImage.label} className="w-8 h-8 rounded object-cover shrink-0" />
                          <span className="text-[11px] text-[#5C5954] truncate">{turn.attachedImage.label}</span>
                        </div>
                      )}
                      <div className="leading-relaxed whitespace-pre-wrap">{turn.text}</div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {/* Collapsible Thinking & Tool Execution Steps (Codex Style!) */}
                    {turn.thinkingSteps && turn.thinkingSteps.length > 0 && (
                      <div className="rounded-xl bg-white/75 border border-[#1C1917]/[0.07] overflow-hidden">
                        <button
                          type="button"
                          onClick={() =>
                            setTurns((prev) =>
                              prev.map((t) =>
                                t.id === turn.id ? { ...t, thinkingCollapsed: !t.thinkingCollapsed } : t
                              )
                            )
                          }
                          className="w-full px-3 py-1.5 flex items-center justify-between text-[11px] text-[#7A756D] hover:text-[#1A1816] cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            {turn.thinkingSteps.some((s) => s.status === 'running') ? (
                              <Loader2 className="w-3 h-3 animate-spin text-[#135B56]" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3 text-[#135B56]" />
                            )}
                            {turn.thinkingSteps.some((s) => s.status === 'running')
                              ? 'AI 正在思考并执行设计步骤...'
                              : `已完成思考流程（${turn.thinkingSteps.length} 步）${turn.modelUsed ? ` · ${turn.modelUsed}` : ''}`}
                          </span>
                          {turn.thinkingCollapsed ? (
                            <ChevronRight className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {!turn.thinkingCollapsed && (
                          <div className="px-3 pb-2.5 pt-1 border-t border-[#1C1917]/[0.05] space-y-1.5">
                            {turn.thinkingSteps.map((st) => (
                              <div key={st.id} className="flex items-center gap-2 text-[11px] text-[#5C5954]">
                                {st.status === 'running' ? (
                                  <Loader2 className="w-3 h-3 animate-spin text-[#135B56] shrink-0" />
                                ) : (
                                  <Check className="w-3 h-3 text-[#135B56] shrink-0" />
                                )}
                                <span>{st.label}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Assistant Text */}
                    {turn.text && (
                      <div className="text-[12.5px] text-[#2A2825] leading-relaxed whitespace-pre-wrap px-0.5">
                        {turn.text}
                      </div>
                    )}

                    {/* Clickable Output Image Cards (Click -> Opens in Right Layered Inspector!) */}
                    {turn.outputs && turn.outputs.length > 0 && (
                      <div className="grid grid-cols-2 gap-2 pt-0.5">
                        {turn.outputs.map((card) => {
                          const isOpened = activeTab?.kind === 'image' && activeTab.imageUrl === card.imageUrl;
                          return (
                            <button
                              key={card.id}
                              type="button"
                              onClick={() => openImageInRightPane(card)}
                              className={`group text-left rounded-xl overflow-hidden border transition-all cursor-pointer bg-white ${
                                isOpened
                                  ? 'border-[#135B56] ring-2 ring-[#135B56]/20 shadow-sm'
                                  : 'border-[#1C1917]/[0.08] hover:border-[#135B56]/45'
                              }`}
                            >
                              <div className="aspect-[4/3] bg-[#F4F1EA] relative overflow-hidden">
                                <img
                                  src={card.imageUrl}
                                  alt={card.title}
                                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                                />
                                <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#1A1816]/70 text-white text-[9.5px] font-medium backdrop-blur-xs">
                                  {card.tag}
                                </span>
                                <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-white/92 text-[#135B56] text-[9.5px] font-medium opacity-0 group-hover:opacity-100 transition-opacity shadow-xs">
                                  点击分层查看 →
                                </span>
                              </div>
                              <div className="px-2.5 py-1.5 text-[11px] font-medium text-[#1A1816] truncate">
                                {card.title}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          {/* Codex-Style Bottom Composer */}
          <div className="p-3 bg-white border-t border-[#1C1917]/[0.07] space-y-2">
            {/* Quick One-Click Design Intent Chips */}
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
              {[
                { label: '提取线稿', icon: <Pencil className="w-3 h-3" />, action: () => executeDesignPrompt({ prompt: '提取当前底图的清晰透明轮廓线稿', explicitIntent: 'lineart' }) },
                { label: '生成新方案', icon: <Sparkles className="w-3 h-3" />, action: () => executeDesignPrompt({ prompt: `基于「${task.artifactName}」生成一套新的博物馆文创概念方案`, explicitIntent: 'concept' }) },
                { label: '出三视图', icon: <Grid className="w-3 h-3" />, action: () => executeDesignPrompt({ prompt: `基于当前画布图生成严格同源四视角与结构拆解图`, explicitIntent: 'multiview' }) },
                { label: '延展包装', icon: <Package className="w-3 h-3" />, action: () => executeDesignPrompt({ prompt: `沿用当前产品主色卡与核心纹样延展天地盖烫金礼盒包装`, explicitIntent: 'packaging' }) },
                { label: '国风艺术字', icon: <Type className="w-3 h-3" />, action: () => openSpecialTab('typography') },
                { label: '多图融图', icon: <Sun className="w-3 h-3" />, action: () => openSpecialTab('lighting') },
                { label: '3D 预演', icon: <Box className="w-3 h-3" />, action: () => openSpecialTab('3d') },
                { label: '动态视频', icon: <Film className="w-3 h-3" />, action: () => openSpecialTab('video') },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={isThinking}
                  onClick={chip.action}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F5F3EE] hover:bg-[#E9F3F1] hover:text-[#135B56] text-[10.5px] font-medium text-[#5C5954] shrink-0 cursor-pointer disabled:opacity-45 transition-colors"
                >
                  {chip.icon}
                  {chip.label}
                </button>
              ))}
            </div>

            {reusedPromptBanner && (
              <div className="px-2.5 py-1.5 rounded-lg bg-[#E9F3F1] text-[11px] text-[#135B56] flex items-center justify-between gap-2">
                <span className="truncate">已引入知识库：{reusedPromptBanner.title}</span>
                <button type="button" onClick={onClearReusedBanner} className="cursor-pointer">
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {attachedFile && (
              <div className="px-2.5 py-1.5 rounded-lg bg-[#F5F3EE] flex items-center justify-between gap-2 text-[11px]">
                <span className="flex items-center gap-2 min-w-0">
                  <img src={attachedFile.url} alt={attachedFile.label} className="w-6 h-6 rounded object-cover" />
                  <span className="truncate text-[#1A1816]">{attachedFile.label}</span>
                </span>
                <button type="button" onClick={() => setAttachedFile(null)} className="text-[#8C877E] cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Main Input Box (Codex Aesthetic) */}
            <div className="rounded-2xl border border-[#1C1917]/[0.12] bg-[#FCFBF8] focus-within:border-[#135B56] transition-colors p-2.5 space-y-2">
              <textarea
                rows={2}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    const p = inputText;
                    const att = attachedFile;
                    setInputText('');
                    setAttachedFile(null);
                    executeDesignPrompt({ prompt: p, attached: att });
                  }
                }}
                placeholder="直接说你想怎么做（例如：把釉色改成汝窑天青 / 按线稿出新方案 / 给这个壶配个烫金天地盖礼盒）..."
                className="w-full bg-transparent text-xs text-[#1A1816] placeholder:text-[#9C968E] focus:outline-none resize-none leading-relaxed"
              />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <label
                    title="上传参考图 / 本地图稿"
                    className="w-7 h-7 rounded-lg hover:bg-[#EFECE5] text-[#5C5954] flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        handleUploadAttach(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    title="从知识库引入参考"
                    onClick={onJumpToKnowledge}
                    className="w-7 h-7 rounded-lg hover:bg-[#EFECE5] text-[#5C5954] flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                  </button>
                  <WorkbenchModelSwitcher
                    models={models}
                    selectedModelId={selectedModel}
                    selectedModelVersion={selectedModelVersion}
                    thinkingEffort={thinkingEffort}
                    isAutoRouted={isAutoRouted}
                    autoRouteReason={autoRouteReason}
                    onResetAutoRoute={() => {
                      setIsAutoRouted(true);
                      onNotify('已恢复按对话意图自动切换最适模型');
                    }}
                    onSelectModel={(pid, ver, label, eff) => {
                      setSelectedModel(pid);
                      setSelectedModelVersion(ver);
                      setThinkingEffort(eff);
                      setIsAutoRouted(false);
                      onNotify(`已切换模型：${label} (${eff})`);
                    }}
                    onOpenModelCenter={() => onJumpToModels?.()}
                  />
                </div>

                <button
                  type="button"
                  disabled={isThinking || !inputText.trim()}
                  onClick={() => {
                    const p = inputText;
                    const att = attachedFile;
                    setInputText('');
                    setAttachedFile(null);
                    executeDesignPrompt({ prompt: p, attached: att });
                  }}
                  className="w-8 h-8 rounded-full bg-[#1A1816] hover:bg-[#135B56] text-white flex items-center justify-center cursor-pointer disabled:opacity-35 transition-colors shrink-0"
                >
                  {isThinking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT PANE: Codex-Style Tabbed Layered Canvas Inspector + Blue Dashed Box Inline Revision */}
        {openTabs.length > 0 && activeTab && (
          <main className="flex-1 flex flex-col overflow-hidden bg-[#F5F4F0]">
            {/* Top Document/Canvas Tabs Strip (Exact Codex Multi-Tab Feel!) */}
            <div className="h-10 shrink-0 bg-[#FAF9F6] border-b border-[#1C1917]/[0.07] px-2 flex items-center gap-1 overflow-x-auto">
              {openTabs.map((tab) => {
                const isAct = tab.id === activeTab.id;
                return (
                  <div
                    key={tab.id}
                    onClick={() => {
                      setActiveTabId(tab.id);
                      setSelectionRect(null);
                      setSelectedLayerId(null);
                      setCompareMode(false);
                    }}
                    className={`group flex items-center gap-2 px-3 py-1.5 rounded-t-xl text-xs cursor-pointer transition-colors shrink-0 max-w-[200px] ${
                      isAct
                        ? 'bg-white text-[#1A1816] font-medium border border-b-0 border-[#1C1917]/[0.08] shadow-2xs'
                        : 'text-[#6E6A63] hover:text-[#1A1816] hover:bg-[#EFECE5]/60'
                    }`}
                  >
                    <span className="truncate">{tab.title}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        closeTab(tab.id);
                      }}
                      className="p-0.5 rounded hover:bg-[#EFECE5] text-[#8C877E] hover:text-[#1A1816] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            {activeTab.kind !== 'image' ? (
              <div className="flex-1 flex overflow-hidden bg-white">
                {activeTab.kind === '3d' && <Jewelry3DPreviewPanel key={task.id} task={task} onNotify={onNotify} />}
                {activeTab.kind === 'video' && (
                  <ProductVideoPanel key={task.id} task={task} masterImage={activeTab.imageUrl} onNotify={onNotify} />
                )}
                {activeTab.kind === 'bom' && (
                  <ExplodedBomPanel key={task.id} task={task} masterImage={activeTab.imageUrl} onNotify={onNotify} />
                )}
                {activeTab.kind === 'lighting' && (
                  <MultiImageLightingPanel
                    key={task.id}
                    task={task}
                    defaultSubjectImage={activeTab.imageUrl}
                    onOpenLightbox={(src, title) => setLightbox({ src, title })}
                    onNotify={onNotify}
                    onSaveAsConcept={async (dataUrl, title, prompt) => {
                      let url = dataUrl;
                      try {
                        url = (await api.uploadDataUrl(dataUrl, 'lighting')).url;
                      } catch {
                        // fallback
                      }
                      const card: ChatOutputCard = { id: `lit-${Date.now()}`, title, tag: '多图融图', imageUrl: url, prompt };
                      setTurns((prev) => [
                        ...prev,
                        { id: `a-lit-${Date.now()}`, role: 'assistant', timestamp: '刚刚', text: `已保存多图融图打光成果「${title}」，点击可继续分层修改或导出 PSD。`, outputs: [card] },
                      ]);
                      openImageInRightPane(card);
                    }}
                  />
                )}
                {activeTab.kind === 'typography' && (
                  <ArtTypographyPanel
                    key={task.id}
                    task={task}
                    onNotify={onNotify}
                    onSaveAsConcept={async (dataUrl, title, prompt) => {
                      let url = dataUrl;
                      try {
                        url = (await api.uploadDataUrl(dataUrl, 'typo')).url;
                      } catch {
                        // fallback
                      }
                      const card: ChatOutputCard = { id: `typ-${Date.now()}`, title, tag: '国风艺术字', imageUrl: url, prompt };
                      setTurns((prev) => [
                        ...prev,
                        { id: `a-typ-${Date.now()}`, role: 'assistant', timestamp: '刚刚', text: `已生成国风艺术字「${title}」，你可以继续说「把这个艺术字烫金贴到礼盒封面上」。`, outputs: [card] },
                      ]);
                      openImageInRightPane(card);
                    }}
                  />
                )}
              </div>
            ) : (
              /* Interactive Layered Image Inspector + Blue Dashed Box Inline Revision */
              <>
                {/* Inspector Toolbar (Exact Codex Toolbar Layout!) */}
                <div className="h-11 shrink-0 bg-white border-b border-[#1C1917]/[0.07] px-4 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-semibold text-[#1A1816] truncate max-w-[180px]">{activeTab.title}</span>
                    {/* Codex Signature Button: "提出修改要求" */}
                    <button
                      type="button"
                      onClick={() => {
                        const next = !selectMode;
                        setSelectMode(next);
                        setCompareMode(false);
                        if (!next) {
                          setSelectionRect(null);
                          setSelectedLayerId(null);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-all ${
                        selectMode
                          ? 'bg-[#E8F2FF] border-[#2563EB]/45 text-[#1D4ED8] shadow-2xs'
                          : 'bg-[#F0F7FF] border-[#3B82F6]/30 text-[#1D4ED8] hover:bg-[#E0EEFF]'
                      }`}
                    >
                      <SquareDashedMousePointer className="w-3.5 h-3.5" />
                      提出修改要求
                    </button>

                    <button
                      type="button"
                      onClick={() => setLayersPanelOpen((v) => !v)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                        layersPanelOpen
                          ? 'bg-[#E9F3F1] border-[#135B56]/35 text-[#135B56]'
                          : 'bg-white border-[#1C1917]/[0.09] text-[#5C5954] hover:bg-[#FAF8F4]'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      图层 ({activeTab.layers.length})
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeTab.beforeUrl && activeTab.beforeUrl !== activeTab.imageUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setCompareMode((v) => !v);
                          setSelectMode(false);
                          setSelectionRect(null);
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${
                          compareMode
                            ? 'bg-[#135B56] border-[#135B56] text-white'
                            : 'bg-white border-[#1C1917]/[0.09] text-[#5C5954] hover:bg-[#FAF8F4]'
                        }`}
                      >
                        <Columns2 className="w-3 h-3" />
                        {compareMode ? '退出对比' : '改前对比'}
                      </button>
                    )}

                    {/* Zoom Controls */}
                    <div className="inline-flex items-center border border-[#1C1917]/[0.09] rounded-lg bg-[#FAF9F6] px-1 py-0.5 text-[11px] text-[#5C5954]">
                      <button
                        type="button"
                        onClick={() => setZoomPct((z) => Math.max(60, z - 20))}
                        className="p-0.5 hover:text-[#1A1816] cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="px-1.5 font-mono">{zoomPct}%</span>
                      <button
                        type="button"
                        onClick={() => setZoomPct((z) => Math.min(200, z + 20))}
                        className="p-0.5 hover:text-[#1A1816] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    <button
                      type="button"
                      title="存入企业知识库"
                      onClick={() => {
                        setKbTitle(`${task.title.split('·')[0].trim()} · ${activeTab.title}`);
                        setKbDialogOpen(true);
                      }}
                      className="p-1.5 rounded-lg border border-[#1C1917]/[0.09] bg-white hover:border-[#135B56] text-[#5C5954] hover:text-[#135B56] cursor-pointer"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={handleExportActiveTabPsd}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#135B56] hover:bg-[#0D4642] text-white text-[11px] font-medium cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      导出分层 PSD
                    </button>
                  </div>
                </div>

                {/* Canvas Body + Interactive Right Layers Panel */}
                <div className="flex-1 flex overflow-hidden relative">
                  {/* Center Layered Artboard */}
                  <div className="flex-1 overflow-auto flex items-center justify-center p-6 relative">
                    <div
                      ref={canvasStageRef}
                      onPointerDown={handleStagePointerDown}
                      onPointerMove={handleStagePointerMove}
                      onPointerUp={handleStagePointerUp}
                      style={{
                        width: `${Math.min(680, Math.round(540 * (zoomPct / 100)))}px`,
                      }}
                      className={`relative aspect-square rounded-2xl shadow-[0_14px_44px_rgba(28,25,23,0.1)] border border-[#1C1917]/[0.08] overflow-visible select-none bg-white ${
                        selectMode ? 'cursor-crosshair' : 'cursor-default'
                      }`}
                    >
                      {/* Clipped Composite Layers Stack */}
                      <div className="absolute inset-0 rounded-2xl overflow-hidden bg-checkerboard">
                        {compareMode && activeTab.beforeUrl ? (
                          <>
                            <img src={activeTab.imageUrl} alt="新版" className="w-full h-full object-contain bg-white" />
                            <div
                              className="absolute inset-0 overflow-hidden"
                              style={{ clipPath: `inset(0 ${100 - compareSplit}% 0 0)` }}
                            >
                              <img src={activeTab.beforeUrl} alt="修改前" className="w-full h-full object-contain bg-white" />
                            </div>
                            <div
                              className="absolute top-0 bottom-0 w-[2px] bg-white shadow-[0_0_10px_rgba(0,0,0,0.45)] pointer-events-none"
                              style={{ left: `${compareSplit}%` }}
                            >
                              <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-7 h-7 rounded-full bg-white text-[#1A1816] flex items-center justify-center shadow text-xs font-bold">
                                ⇄
                              </div>
                            </div>
                            <input
                              type="range"
                              min={5}
                              max={95}
                              value={compareSplit}
                              onChange={(e) => setCompareSplit(Number(e.target.value))}
                              className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10"
                            />
                          </>
                        ) : (
                          <>
                            {/* Layer 00: Solid Paper Background */}
                            {activeTab.layers.find((l) => l.role === 'background')?.visible && (
                              <div className="absolute inset-0 bg-white" />
                            )}

                            {/* Layer 01: Main Subject / Lineart */}
                            {activeTab.layers.find((l) => l.role === 'subject')?.visible && (
                              <img
                                src={
                                  activeTab.layers.find((l) => l.role === 'adjustment') &&
                                  !activeTab.layers.find((l) => l.role === 'adjustment')?.visible &&
                                  activeTab.beforeUrl
                                    ? activeTab.beforeUrl
                                    : activeTab.imageUrl
                                }
                                alt={activeTab.title}
                                className={`absolute inset-0 w-full h-full object-contain pointer-events-none ${
                                  activeTab.isLineart ? 'mix-blend-multiply' : ''
                                }`}
                              />
                            )}

                            {/* Layer 02: Transparent Lineart Reference Overlay */}
                            {activeTab.layers.find((l) => l.role === 'lineart')?.visible &&
                              activeTab.layers.find((l) => l.role === 'lineart')?.url && (
                                <img
                                  src={activeTab.layers.find((l) => l.role === 'lineart')!.url}
                                  alt="线稿层"
                                  className="absolute inset-0 w-full h-full object-contain mix-blend-multiply opacity-45 pointer-events-none"
                                />
                              )}

                            {/* Layer 04: Color Palette & Craft Annotation Overlay */}
                            {activeTab.layers.find((l) => l.role === 'annotation')?.visible && (
                              <div className="absolute inset-x-3 bottom-3 p-2.5 rounded-xl bg-white/92 backdrop-blur-sm border border-[#1C1917]/[0.1] pointer-events-none flex items-center justify-between gap-2 text-[10.5px]">
                                <div className="flex items-center gap-2 flex-wrap">
                                  {task.consistency.colorPalette.slice(0, 4).map((cp) => (
                                    <span key={cp.hex} className="inline-flex items-center gap-1 font-mono text-[#1A1816]">
                                      <span className="w-3 h-3 rounded-sm border border-black/15" style={{ backgroundColor: cp.hex }} />
                                      {cp.name} {cp.hex}
                                    </span>
                                  ))}
                                </div>
                                <span className="text-[#6E6A63] truncate max-w-[200px]">{task.constraints}</span>
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      {/* CODEX SIGNATURE BLUE DASHED SELECTION BOX + FLOATING INLINE COMMENT BUBBLE! */}
                      {selectionRect && selectionRect.w > 2 && selectionRect.h > 2 && (
                        <div
                          style={{
                            left: `${selectionRect.x}%`,
                            top: `${selectionRect.y}%`,
                            width: `${selectionRect.w}%`,
                            height: `${selectionRect.h}%`,
                          }}
                          className="absolute z-20 border-2 border-dashed border-[#2563EB] bg-[#3B82F6]/[0.09] rounded-lg pointer-events-none"
                        >
                          {/* Top-Right Blue Anchor Dot (exact match to Codex screenshot!) */}
                          <span className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-[#2563EB] border-2 border-white shadow-sm" />

                          {/* Selected Layer Tag */}
                          {selectedLayerId && (
                            <span className="absolute -top-6 left-0 px-2 py-0.5 rounded-md bg-[#2563EB] text-white text-[10px] font-medium whitespace-nowrap shadow-xs">
                              {activeTab.layers.find((l) => l.id === selectedLayerId)?.name}
                            </span>
                          )}

                          {/* Floating Inline Input Bubble right below the box! */}
                          {!isDraggingBox && (
                            <div
                              data-inline-bubble="true"
                              onPointerDown={(e) => e.stopPropagation()}
                              className="pointer-events-auto absolute left-0 top-full mt-2.5 w-[290px] sm:w-[320px] rounded-2xl bg-white border border-[#1C1917]/[0.12] shadow-[0_14px_38px_rgba(28,25,23,0.18)] p-2 flex items-center gap-2 z-30"
                            >
                              <input
                                type="text"
                                autoFocus
                                value={inlineComment}
                                onChange={(e) => setInlineComment(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && inlineComment.trim()) {
                                    e.preventDefault();
                                    handleSubmitInlineBoxEdit();
                                  } else if (e.key === 'Escape') {
                                    setSelectionRect(null);
                                    setSelectedLayerId(null);
                                  }
                                }}
                                placeholder="描述修改或提出问题..."
                                className="flex-1 px-2 py-1 text-xs text-[#1A1816] placeholder:text-[#9C968E] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={!inlineComment.trim() || isThinking}
                                onClick={handleSubmitInlineBoxEdit}
                                title="发送修改要求给 AI"
                                className="w-7 h-7 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] text-white flex items-center justify-center cursor-pointer disabled:opacity-35 transition-colors shrink-0"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Codex Signature Bottom Dark Floating Pill when in Selection Mode */}
                    {selectMode && (
                      <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-3 px-4 py-2 rounded-full bg-[#1F2329]/92 text-white text-xs shadow-xl backdrop-blur-md">
                        <span className="inline-flex items-center gap-1.5">
                          <SquareDashedMousePointer className="w-3.5 h-3.5 text-[#60A5FA]" />
                          在图上拖动框选区域，或点击右侧任意图层提出修改要求
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectMode(false);
                            setSelectionRect(null);
                            setSelectedLayerId(null);
                          }}
                          className="text-[#CBD5E1] hover:text-white font-medium cursor-pointer border-l border-white/20 pl-3"
                        >
                          取消
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Interactive Right Layers Sidebar (Click any layer to edit OR toggle eye icon!) */}
                  {layersPanelOpen && (
                    <aside className="w-[236px] shrink-0 bg-white border-l border-[#1C1917]/[0.07] flex flex-col overflow-hidden">
                      <div className="px-3.5 py-2.5 border-b border-[#1C1917]/[0.06] flex items-center justify-between">
                        <span className="text-[11.5px] font-semibold text-[#1A1816] flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-[#135B56]" />
                          图像图层
                        </span>
                        <span className="text-[10px] text-[#8C877E]">点击图层提修改</span>
                      </div>
                      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
                        {[...activeTab.layers].reverse().map((layer) => {
                          const isSel = selectedLayerId === layer.id;
                          return (
                            <div
                              key={layer.id}
                              onClick={() => handleSelectLayerForEdit(layer)}
                              className={`group p-2 rounded-xl border text-xs cursor-pointer transition-all flex items-center gap-2 ${
                                isSel
                                  ? 'bg-[#EFF6FF] border-[#2563EB]/45 text-[#1D4ED8]'
                                  : layer.visible
                                    ? 'bg-[#FAF9F6] border-[#1C1917]/[0.07] text-[#1A1816] hover:border-[#135B56]/40'
                                    : 'bg-white border-dashed border-[#1C1917]/[0.08] text-[#9C968E] opacity-70'
                              }`}
                            >
                              <button
                                type="button"
                                title={layer.visible ? '隐藏此图层' : '显示此图层'}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleLayerVisibility(activeTab.id, layer.id);
                                }}
                                className="p-1 rounded-md hover:bg-black/[0.06] cursor-pointer shrink-0"
                              >
                                {layer.visible ? (
                                  <Eye className="w-3.5 h-3.5 text-[#135B56]" />
                                ) : (
                                  <EyeOff className="w-3.5 h-3.5 text-[#A59F95]" />
                                )}
                              </button>
                              <div className="min-w-0 flex-1">
                                <div className="text-[11px] font-medium truncate">{layer.name}</div>
                                <div className="text-[9.5px] text-[#8C877E] mt-0.5">{layer.badge}</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div className="p-2.5 border-t border-[#1C1917]/[0.06] bg-[#FAF9F6] space-y-1.5">
                        <button
                          type="button"
                          onClick={() => setExportModal('photoshop')}
                          className="w-full py-1.5 rounded-lg border border-[#1C1917]/[0.1] bg-white hover:border-[#135B56] hover:text-[#135B56] text-[11px] font-medium text-[#4B4843] cursor-pointer transition-colors"
                        >
                          多图批量导出独立 PSD
                        </button>
                      </div>
                    </aside>
                  )}
                </div>
              </>
            )}
          </main>
        )}
      </div>

      {/* Drawers & Modals */}
      <ProjectAssetDrawer
        open={drawerOpen === 'notes'}
        initialTab="notes"
        task={task}
        assets={drawerAssets}
        revisionNotes={revisionNotes}
        currentUserName={currentUserName}
        onClose={() => setDrawerOpen(null)}
        onHandoff={handleDrawerHandoff}
        onPreviewImage={(src, title) => setLightbox({ src, title })}
        onAddRevisionNote={(source, content) => {
          const next: RevisionNote = {
            id: `rev-${Date.now()}`,
            source,
            author: currentUserName,
            createdAt: '刚刚',
            content,
            versionRef: task.versions[0]?.version || 'v1.0',
            resolved: false,
          };
          onUpdateTask({ ...task, revisionNotes: [next, ...revisionNotes] });
          onNotify(`${currentUserName} 已提交「${source}」`);
        }}
        onToggleRevisionResolved={(id) =>
          onUpdateTask({
            ...task,
            revisionNotes: revisionNotes.map((n) => (n.id === id ? { ...n, resolved: !n.resolved } : n)),
          })
        }
        onDeleteRevisionNote={(id) =>
          onUpdateTask({ ...task, revisionNotes: revisionNotes.filter((n) => n.id !== id) })
        }
        onApplyRevisionToCurrentStep={(note) => {
          setInputText(`按${note.source}修改：${note.content}`);
          onNotify(`已将「${note.source}」填入对话输入框，回车即可让 AI 执行修改`);
        }}
      />

      {drawerOpen === 'brief' && (
        <div className="fixed inset-0 z-50 bg-black/20 backdrop-blur-[1px] flex justify-end" onClick={() => setDrawerOpen(null)}>
          <aside onClick={(e) => e.stopPropagation()} className="w-[400px] max-w-[92vw] h-full bg-[#FCFBF8] border-l border-[#1C1917]/[0.1] shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[#1C1917]/[0.07] bg-white flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold text-[#1A1816]">项目档案与打样留痕</div>
                <div className="text-[11px] text-[#8C877E] mt-0.5">{task.code} · {task.museum} · {assignee.name}</div>
              </div>
              <button type="button" onClick={() => setDrawerOpen(null)} className="p-1.5 rounded-lg hover:bg-[#F3F0E9] text-[#7A756D] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              <div className="p-3 rounded-xl bg-white border border-[#1C1917]/[0.07] space-y-1.5 text-[#4B4843] leading-relaxed">
                <div><span className="text-[#8C877E]">文物原型：</span>{task.artifactName}（{task.dynasty}）</div>
                <div><span className="text-[#8C877E]">品类材质：</span>{task.category} · {task.materials.join('、')}</div>
                <div><span className="text-[#8C877E]">工艺尺寸：</span>{task.constraints}</div>
              </div>

              <div className="space-y-2.5">
                <div className="font-semibold text-[#1A1816]">打样样品留痕（首样 / 二样）</div>
                {(task.sampleRecords || []).map((sr) => (
                  <div key={sr.id} className="p-2.5 rounded-xl bg-white border border-[#1C1917]/[0.07] flex items-start gap-2.5">
                    {sr.photoUrl && (
                      <img src={sr.photoUrl} alt={sr.round} onClick={() => setLightbox({ src: sr.photoUrl!, title: sr.round })} className="w-11 h-11 rounded-lg object-cover shrink-0 cursor-zoom-in" />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-[#E9F3F1] text-[#135B56] text-[10px] font-medium">{sr.round}</span>
                        <span className="text-[10px] text-[#8C877E]">{sr.status}</span>
                      </div>
                      <p className="text-[11px] text-[#1A1816]">{sr.feedback}</p>
                      {sr.status === '需修改' && (
                        <button
                          type="button"
                          onClick={() => {
                            setInputText(`按${sr.round}样品反馈修改：${sr.feedback}`);
                            setDrawerOpen(null);
                            onNotify('已把样品反馈带入对话输入框');
                          }}
                          className="text-[10.5px] font-medium text-[#135B56] hover:underline cursor-pointer"
                        >
                          带入对话直接改图 →
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                <div className="p-3 rounded-xl bg-white border border-[#1C1917]/[0.08] space-y-2">
                  <div className="flex items-center gap-2">
                    <StudioSelect
                      value={sampleRound}
                      onChange={(v) => setSampleRound(v as '首次打样' | '二次打样' | '终审样品')}
                      size="sm"
                      className="w-[104px]"
                      options={[
                        { value: '首次打样', label: '首次打样' },
                        { value: '二次打样', label: '二次打样' },
                        { value: '终审样品', label: '终审样品' },
                      ]}
                    />
                    <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#1C1917]/[0.1] bg-[#FAF8F4] text-[11px] text-[#5C5954] cursor-pointer">
                      <Upload className="w-3 h-3 text-[#135B56]" />
                      {samplePhotoUrl ? '已传样品照' : '传样品照'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          try {
                            setSamplePhotoUrl((await api.uploadFile(f)).url);
                          } catch {
                            // ignore
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={sampleFeedback}
                      onChange={(e) => setSampleFeedback(e.target.value)}
                      placeholder="记录实样反馈..."
                      className="flex-1 px-2.5 py-1.5 rounded-xl border border-[#1C1917]/[0.1] text-xs focus:outline-none focus:border-[#135B56]"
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
                        onUpdateTask({ ...task, sampleRecords: [rec, ...(task.sampleRecords || [])] });
                        setSampleFeedback('');
                        setSamplePhotoUrl('');
                        onNotify(`已登记「${rec.round}」样品记录`);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#135B56] text-white text-xs font-medium cursor-pointer"
                    >
                      登记
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {kbDialogOpen && activeTab && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4" onClick={() => setKbDialogOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl bg-white border border-black/[0.08] shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-[#1A1816]">将当前图层成果存入设计知识库</div>
              <button type="button" onClick={() => setKbDialogOpen(false)} className="text-[#8C877E] cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#FAF8F4]">
              <img src={activeTab.imageUrl} alt={activeTab.title} className="w-12 h-12 rounded-lg object-cover shrink-0" />
              <div className="min-w-0 text-xs">
                <div className="font-semibold text-[#1A1816] truncate">{activeTab.title}</div>
                <div className="text-[#8C877E] truncate mt-0.5">{task.museum} · {task.category}</div>
              </div>
            </div>
            <div className="space-y-2.5 text-xs">
              <input type="text" value={kbTitle} onChange={(e) => setKbTitle(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#1C1917]/[0.1] focus:outline-none focus:border-[#135B56]" />
              <textarea rows={2} value={kbPhilosophy} onChange={(e) => setKbPhilosophy(e.target.value)} className="w-full p-2.5 rounded-xl border border-[#1C1917]/[0.1] focus:outline-none focus:border-[#135B56] resize-none" />
              <StudioSelect
                value={kbScope}
                onChange={(v) => setKbScope(v as PermissionScope)}
                size="sm"
                options={[
                  { value: 'enterprise', label: '全设计部共享' },
                  { value: 'department', label: '仅本小组可见' },
                  { value: 'restricted', label: '仅授权项目组可见' },
                  { value: 'personal', label: '仅个人收藏' },
                ]}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setKbDialogOpen(false)} className="px-3.5 py-2 rounded-xl border border-black/[0.1] text-xs text-[#5C5954] cursor-pointer">取消</button>
              <button
                type="button"
                onClick={() => {
                  onArchiveToKnowledge({
                    id: `kb-${Date.now()}`,
                    type: 'case',
                    title: kbTitle.trim() || activeTab.title,
                    museum: task.museum,
                    dynasty: task.dynasty,
                    category: task.category,
                    tags: [task.dynasty, activeTab.tag],
                    image: activeTab.imageUrl,
                    referenceImage: task.artifactImage,
                    prompt: activeTab.prompt || '',
                    modelId: selectedModel,
                    designPhilosophy: kbPhilosophy,
                    author: currentUserName,
                    department: assignee.group,
                    scope: kbScope,
                    createdAt: '刚刚',
                    reuseCount: 0,
                  });
                  setKbDialogOpen(false);
                }}
                className="px-4 py-2 rounded-xl bg-[#135B56] text-white text-xs font-medium cursor-pointer"
              >
                确认入库
              </button>
            </div>
          </div>
        </div>
      )}

      {exportModal && (
        <PsAiExportModal
          mode={exportModal}
          task={task}
          projectTitle={task.title}
          previewImage={activeTab?.imageUrl || masterConcept?.image || task.artifactImage}
          onClose={() => setExportModal(null)}
          onConfirmExport={onNotify}
        />
      )}

      {lightbox && <ImageLightbox src={lightbox.src} title={lightbox.title} onClose={() => setLightbox(null)} />}
    </div>
  );
};
