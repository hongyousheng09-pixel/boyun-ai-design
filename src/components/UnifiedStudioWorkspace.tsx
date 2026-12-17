import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  BookmarkPlus,
  Box,
  Check,
  ChevronUp,
  Columns2,
  Download,
  Eraser,
  FileText,
  Film,
  Grid,
  Layers,
  Loader2,
  MessageCircle,
  MessageSquarePlus,
  Package,
  Paintbrush,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Type,
  Upload,
  Wand2,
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
import { ZoomPanImage } from './ZoomPanImage';
import { WorkbenchModelSwitcher, type ThinkingEffort } from './WorkbenchModelSwitcher';
import { PsAiExportModal } from './PsAiExportModal';
import { ImageLightbox } from './ImageLightbox';
import { StudioSelect } from './StudioSelect';
import { ProjectAssetDrawer, type HandoffTarget, type ProjectAssetItem } from './ProjectAssetDrawer';
import { MultiImageLightingPanel } from './studio/MultiImageLightingPanel';
import { ArtTypographyPanel } from './studio/ArtTypographyPanel';
import { InspirationChatPanel } from './studio/InspirationChatPanel';
import { ExplodedBomPanel } from './studio/ExplodedBomPanel';
import { Jewelry3DPreviewPanel } from './studio/Jewelry3DPreviewPanel';
import { ProductVideoPanel } from './studio/ProductVideoPanel';
import { buildSingleImagePsdBuffer } from '../utils/psdExporter';
import { buildZipBlob, fetchImageAsBytes, triggerBlobDownload } from '../utils/zipBuilder';

export type StudioToolMode =
  | 'lineart'
  | 'concept'
  | 'inpaint'
  | 'multiview'
  | 'packaging'
  | 'inspiration'
  | 'lighting'
  | 'typography'
  | '3d'
  | 'video'
  | 'bom';

interface UnifiedStudioWorkspaceProps {
  task: DesignTask;
  tasks: DesignTask[];
  isQuickMode: boolean;
  initialStage: DesignStage;
  initialTool?: StudioToolMode;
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

interface FilmstripItem {
  id: string;
  url: string;
  label: string;
  tag: string;
  kind: 'master' | 'concept' | 'lineart' | 'inpaint' | 'multiview' | 'packaging' | 'artifact' | 'typography';
  conceptId?: string;
  prompt?: string;
  isLineart?: boolean;
  isTypography?: boolean;
}

function getGlazePresets(task: DesignTask) {
  const txt = `${task.title} ${task.category} ${task.artifactName}`;
  if (/茶具|山水/.test(txt)) {
    return [
      { id: 'ruyao', name: '汝窑天青釉', swatch: '#8CB0B5', filter: 'hue-rotate(12deg) saturate(0.82) brightness(1.08)', desc: '改为温润汝窑天青釉配极细泥金山脊线' },
      { id: 'shiqing', name: '深石青金峦', swatch: '#2B5968', filter: 'hue-rotate(24deg) saturate(1.22) contrast(1.06)', desc: '加深石青矿物釉面层次与泥金描边' },
      { id: 'yuebai', name: '米白素瓷', swatch: '#E7E3D7', filter: 'saturate(0.35) brightness(1.12)', desc: '转为清雅米白素瓷，保留下部青绿山峦' },
    ];
  }
  if (/香囊|饰品|耳饰/.test(txt)) {
    return [
      { id: 'nanhong', name: '做旧银嵌南红', swatch: '#9E3E33', filter: 'saturate(0.75) hue-rotate(-18deg) contrast(1.08)', desc: '金属改为做旧纯银鎏金，垂坠改镶暖调南红珠' },
      { id: 'gilt', name: '哑光古法鎏金', swatch: '#C69B4F', filter: 'saturate(1.18) brightness(1.04)', desc: '强化 18K 哑光古法鎏金质感，降低镜面高光' },
      { id: 'jade', name: '和田青白玉珠', swatch: '#C8D3C6', filter: 'saturate(0.55) brightness(1.08)', desc: '底部垂坠替换为温润青白玉珠' },
    ];
  }
  if (/玉琮|良渚/.test(txt)) {
    return [
      { id: 'biyu', name: '碧玉鎏金', swatch: '#4B6B5C', filter: 'hue-rotate(22deg) saturate(1.15) brightness(0.95)', desc: '玉料调整为深邃和田碧玉，微雕神人纹更清晰' },
      { id: 'huangyu', name: '沁色黄玉', swatch: '#B99A5B', filter: 'sepia(0.28) saturate(1.15) brightness(1.02)', desc: '调整为古韵沁色黄玉，配拉丝黄铜倒角' },
      { id: 'baiyu', name: '羊脂青白玉', swatch: '#DFDFD6', filter: 'saturate(0.35) brightness(1.1)', desc: '转为温润柔光青白玉，弱化暗部杂质' },
    ];
  }
  return [
    { id: 'yingqing', name: '影青霁蓝釉', swatch: '#4C7E9E', filter: 'hue-rotate(38deg) saturate(1.25)', desc: '将涂抹区釉面转为影青霁蓝冷珐琅，保留金边不变' },
    { id: 'yuebai', name: '官窑月白釉', swatch: '#D8DFDE', filter: 'saturate(0.32) brightness(1.12)', desc: '将涂抹区转为温润官窑月白开片釉' },
    { id: 'cinnabar', name: '宫墙朱砂釉', swatch: '#A84A3E', filter: 'hue-rotate(-148deg) saturate(1.15)', desc: '将涂抹区切换为故宫朱砂红珐琅' },
  ];
}

function stageToInitialTool(stage: DesignStage): StudioToolMode {
  if (stage === 'lineart') return 'lineart';
  if (stage === 'deepen') return 'inpaint';
  return 'concept';
}

export const UnifiedStudioWorkspace: React.FC<UnifiedStudioWorkspaceProps> = ({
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

  // Build unified Filmstrip in natural creation pipeline order:
  // ① 文物原图 -> ② 提取线稿 -> ③ 定稿主方案 -> ④ 局部重绘 -> ⑤ 同源三视图 -> ⑥ 包装延伸 -> 其他方案
  const filmstrip: FilmstripItem[] = useMemo(() => {
    const items: FilmstripItem[] = [];
    const seenUrl = new Set<string>();
    const add = (it: FilmstripItem) => {
      if (!it.url || seenUrl.has(it.url)) return;
      seenUrl.add(it.url);
      items.push(it);
    };

    if (task.artifactImage) {
      add({
        id: 'artifact',
        url: task.artifactImage,
        label: task.artifactName,
        tag: '① 原图',
        kind: 'artifact',
      });
    }
    if (task.lineartImage) {
      add({
        id: 'lineart',
        url: task.lineartImage,
        label: '提取线稿',
        tag: '② 线稿',
        kind: 'lineart',
        isLineart: true,
      });
    }
    if (masterConcept?.image) {
      add({
        id: `c-${masterConcept.id}`,
        url: masterConcept.image,
        label: masterConcept.title,
        tag: '③ 主方案',
        kind: 'master',
        conceptId: masterConcept.id,
        prompt: masterConcept.prompt,
        isTypography: masterConcept.styleTag.includes('艺术字'),
      });
    }
    if (task.inpaintAfterImage && task.inpaintAfterImage !== masterConcept?.image) {
      add({
        id: 'inpaint-latest',
        url: task.inpaintAfterImage,
        label: '局部重绘配色稿',
        tag: '④ 重绘',
        kind: 'inpaint',
      });
    }
    if (task.multiviewImage) {
      add({
        id: 'multiview',
        url: task.multiviewImage,
        label: '同源四视角',
        tag: '⑤ 三视图',
        kind: 'multiview',
      });
    }
    if (task.packagingImage) {
      add({
        id: 'packaging',
        url: task.packagingImage,
        label: '包装延伸图',
        tag: '⑥ 包装',
        kind: 'packaging',
      });
    }
    for (const c of task.concepts) {
      add({
        id: `c-${c.id}`,
        url: c.image,
        label: c.title,
        tag: c.styleTag.includes('艺术字') ? '艺术字' : c.styleTag.includes('本地导入') ? '导入图' : '备选方案',
        kind: c.styleTag.includes('艺术字') ? 'typography' : 'concept',
        conceptId: c.id,
        prompt: c.prompt,
        isTypography: c.styleTag.includes('艺术字'),
      });
    }
    return items;
  }, [task, masterConcept]);

  // Core studio states
  const [tool, setTool] = useState<StudioToolMode>(() => initialTool || stageToInitialTool(initialStage));
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [activeUrl, setActiveUrl] = useState<string>(() => {
    if (initialStage === 'lineart') return task.lineartImage || task.artifactImage;
    return masterConcept?.image || task.artifactImage;
  });
  const [compareMode, setCompareMode] = useState(false);
  const [compareLayout, setCompareLayout] = useState<'side' | 'slider'>('side');
  const [compareTargetUrl, setCompareTargetUrl] = useState<string>('');
  const [compareSplit, setCompareSplit] = useState(50);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Active model (auto-follows tool + routing rules, manually overridable)
  const [selectedModel, setSelectedModel] = useState<ModelId>('jimeng');
  const [selectedModelVersion, setSelectedModelVersion] = useState<string>('doubao-seedream-4-5');
  const [thinkingEffort, setThinkingEffort] = useState<ThinkingEffort>('High');
  const [isAutoRouted, setIsAutoRouted] = useState<boolean>(true);
  const [autoRouteReason, setAutoRouteReason] = useState<string>('概念生图');

  // Tool-specific lightweight parameters
  const glazePresets = useMemo(() => getGlazePresets(task), [task]);
  const [selectedGlazeId, setSelectedGlazeId] = useState(glazePresets[0].id);
  const [promptText, setPromptText] = useState(
    masterConcept?.prompt ||
      `${task.artifactName}灵感文创，${task.category}，材质：${task.materials.join('、')}，博物馆文创棚拍`
  );
  const [useLineartRef, setUseLineartRef] = useState(true);
  const [inpaintPrompt, setInpaintPrompt] = useState(glazePresets[0].desc);
  const [inpaintKeep, setInpaintKeep] = useState(
    task.consistency.immutableElements[0] || `保持「${task.artifactName}」整体造型与纹样不变`
  );
  const [mvLayout, setMvLayout] = useState<'四视角+组件拆解' | '正/侧/背工程三视图' | '材质微距多角度'>('四视角+组件拆解');
  const [mvPrompt, setMvPrompt] = useState(
    `基于当前主图生成严格等比例同源四视角（正视、侧视、背视、拆解图），保持全部纹样与材质一致，纯白底棚拍`
  );
  const [pkgBoxType, setPkgBoxType] = useState<'天地盖硬盒' | '抽屉式礼盒' | '翻盖磁吸盒' | '手提礼袋套装'>('天地盖硬盒');
  const [pkgCraft, setPkgCraft] = useState('特种纸烫金 + 浮雕激凸');
  const [pkgPrompt, setPkgPrompt] = useState(
    `沿用当前产品主色卡与核心纹样，高端博物馆文创天地盖硬盒包装，特种纸烫金 + 浮雕激凸，米白丝绸内衬，棚拍柔和自然光`
  );
  const [lineStyle, setLineStyle] = useState<'vector' | 'minimal' | 'detailed'>('vector');
  const [lineDenoise, setLineDenoise] = useState(68);
  const [lineTouchupMode, setLineTouchupMode] = useState(false);

  // Brush / Mask canvas state (shared clean brush engine for Inpaint & Lineart touchup)
  const [brushTool, setBrushTool] = useState<'brush' | 'eraser'>('brush');
  const [brushSize, setBrushSize] = useState(28);
  const [brushCursor, setBrushCursor] = useState({ x: 0, y: 0, visible: false });
  const [hasMaskStrokes, setHasMaskStrokes] = useState(false);
  const [undoCount, setUndoCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const undoStackRef = useRef<ImageData[]>([]);
  const redoStackRef = useRef<ImageData[]>([]);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);

  // Async action loading states
  const [isWorking, setIsWorking] = useState(false);
  const [isRefining, setIsRefining] = useState(false);
  const [isZipping, setIsZipping] = useState(false);

  // Drawers & modals (quiet until clicked!)
  const [drawerOpen, setDrawerOpen] = useState<'notes' | 'brief' | null>(null);
  const [exportModal, setExportModal] = useState<'illustrator' | 'photoshop' | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; title: string } | null>(null);
  const [kbDialogOpen, setKbDialogOpen] = useState(false);
  const [kbTitle, setKbTitle] = useState(`${task.title} · 定稿方案`);
  const [kbPhilosophy, setKbPhilosophy] = useState(
    `提取「${task.artifactName}」核心纹样与比例，结合现代工艺转译落地。`
  );
  const [kbScope, setKbScope] = useState<PermissionScope>(
    task.authScope === 'project_only' ? 'restricted' : 'enterprise'
  );
  const [sampleRound, setSampleRound] = useState<'首次打样' | '二次打样' | '终审样品'>('首次打样');
  const [sampleFeedback, setSampleFeedback] = useState('');
  const [samplePhotoUrl, setSamplePhotoUrl] = useState('');

  const revisionNotes: RevisionNote[] = task.revisionNotes ?? [];
  const unresolvedNotes = revisionNotes.filter((n) => !n.resolved);
  const artTypoItem = filmstrip.find((f) => f.isTypography);

  // Reset cleanly when switching to a different project (with sessionStorage context restore!)
  useEffect(() => {
    let saved: { activeUrl?: string; tool?: StudioToolMode; promptText?: string } | null = null;
    try {
      const raw = sessionStorage.getItem(`boyun_studio_v2_${task.id}`);
      if (raw) saved = JSON.parse(raw);
    } catch {
      saved = null;
    }
    const nextMaster =
      task.concepts.find((c) => c.id === task.consistency.masterConceptId) ||
      task.concepts.find((c) => c.isMaster) ||
      task.concepts[0];
    setActiveUrl(saved?.activeUrl || nextMaster?.image || task.artifactImage);
    setTool(saved?.tool || stageToInitialTool(initialStage));
    setPromptText(
      saved?.promptText ||
        nextMaster?.prompt ||
        `${task.artifactName}灵感文创，${task.category}，材质：${task.materials.join('、')}，博物馆文创棚拍`
    );
    const gp = getGlazePresets(task);
    setSelectedGlazeId(gp[0].id);
    setInpaintPrompt(gp[0].desc);
    setInpaintKeep(task.consistency.immutableElements[0] || `保持「${task.artifactName}」整体造型不变`);
    setCompareMode(false);
    setLineTouchupMode(false);
    setKbTitle(`${task.title} · 定稿方案`);
    clearMaskCanvas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id]);

  // Persist per-project studio context so switching to Knowledge Base or another project never loses state
  useEffect(() => {
    if (!task.id) return;
    try {
      sessionStorage.setItem(
        `boyun_studio_v2_${task.id}`,
        JSON.stringify({ activeUrl, tool, promptText })
      );
    } catch {
      // ignore
    }
  }, [task.id, activeUrl, tool, promptText]);

  // Apply knowledge-base reused prompt if user came from Knowledge Base
  useEffect(() => {
    if (reusedPromptBanner) {
      setPromptText(reusedPromptBanner.prompt);
      setTool('concept');
    }
  }, [reusedPromptBanner]);

  // Auto-route optimal AI model whenever dock tool changes
  const computeAutoModel = (t: StudioToolMode) => {
    const pickRule = (ruleId: string, fb: ModelId): ModelId => {
      const rule = routingRules.find((r) => r.id === ruleId);
      const cands = [rule?.primaryModelId, rule?.fallbackModelId, fb].filter(Boolean) as ModelId[];
      for (const cid of cands) {
        const found = models.find((m) => m.id === cid);
        if (!found || found.enabled) return cid;
      }
      return models.find((m) => m.enabled)?.id || fb;
    };
    const verOf = (pid: ModelId, intent: 'lineart' | 'image' | 'chat' | 'deepen' | '3d' | 'video') => {
      if (pid === 'liblib') return intent === 'lineart' ? 'liblib-lineart-v2' : 'liblib-flux-pro';
      if (pid === 'jimeng') return 'doubao-seedream-4-5';
      if (pid === 'doubao') return intent === 'chat' ? 'doubao-pro' : 'doubao-seed-2-0';
      if (pid === 'chatgpt') return intent === 'image' ? 'gpt-image-1' : 'gpt-6.3-astra';
      if (pid === 'roco') return 'roco-jewelry-3d-v2';
      if (pid === 'kling') return 'kling-2-1';
      return models.find((m) => m.id === pid)?.apiConfig?.modelVersion || '';
    };

    if (t === 'lineart') {
      const pid = pickRule('lineart', 'liblib');
      return { pid, ver: verOf(pid, 'lineart'), effort: 'Medium' as ThinkingEffort, reason: '线稿提取' };
    }
    if (t === 'inspiration' || t === 'bom') {
      const pid = pickRule('prompt', 'chatgpt');
      return { pid, ver: verOf(pid, 'chat'), effort: 'High' as ThinkingEffort, reason: t === 'bom' ? '工艺与部件' : '灵感对话' };
    }
    if (t === '3d') {
      const pid = pickRule('jewelry', 'roco');
      return { pid, ver: verOf(pid, '3d'), effort: 'High' as ThinkingEffort, reason: '3D 预演' };
    }
    if (t === 'video') {
      return { pid: 'kling', ver: 'kling-2-1', effort: 'High' as ThinkingEffort, reason: '动态视频' };
    }
    if (t === 'inpaint' || t === 'multiview' || t === 'lighting') {
      const pid = pickRule('deepen', 'liblib');
      return { pid, ver: verOf(pid, 'deepen'), effort: 'High' as ThinkingEffort, reason: t === 'inpaint' ? '局部重绘' : t === 'lighting' ? '多图融图' : '同源三视图' };
    }
    const pid = task.category.includes('饰品') ? pickRule('jewelry', 'roco') : pickRule('concept', 'jimeng');
    return {
      pid,
      ver: verOf(pid, 'image'),
      effort: 'High' as ThinkingEffort,
      reason: t === 'packaging' ? '包装延伸' : t === 'typography' ? '国风艺术字' : '概念生图',
    };
  };

  useEffect(() => {
    const rec = computeAutoModel(tool);
    setSelectedModel(rec.pid);
    setSelectedModelVersion(rec.ver);
    setThinkingEffort(rec.effort);
    setAutoRouteReason(rec.reason);
    setIsAutoRouted(true);
    // Sync project stage silently for task list tracking
    if (tool === 'lineart') onChangeStage('lineart');
    else if (tool === 'concept' || tool === 'inspiration' || tool === 'lighting' || tool === 'typography') onChangeStage('concept');
    else onChangeStage('deepen');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, task.id, routingRules]);

  const activeAsset: FilmstripItem = useMemo(() => {
    return filmstrip.find((f) => f.url === activeUrl) || filmstrip[0] || {
      id: 'empty',
      url: task.artifactImage,
      label: task.artifactName,
      tag: '文物原图',
      kind: 'artifact',
    };
  }, [filmstrip, activeUrl, task]);

  const activeProviderCfg = models.find((m) => m.id === selectedModel);
  const currentEngineHasKey = Boolean(
    activeProviderCfg?.apiConfig?.apiKey || activeProviderCfg?.apiConfig?.personalApiKey
  );

  // Brush / Mask helpers
  const clearMaskCanvas = () => {
    const c = maskCanvasRef.current;
    const ctx = c?.getContext('2d');
    if (c && ctx) ctx.clearRect(0, 0, c.width, c.height);
    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoCount(0);
    setRedoCount(0);
    setHasMaskStrokes(false);
  };

  const handleBrushUndo = () => {
    const c = maskCanvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx || undoStackRef.current.length === 0) return;
    const cur = ctx.getImageData(0, 0, c.width, c.height);
    const prev = undoStackRef.current.pop()!;
    redoStackRef.current.push(cur);
    ctx.putImageData(prev, 0, 0);
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
  };

  const handleBrushRedo = () => {
    const c = maskCanvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx || redoStackRef.current.length === 0) return;
    const cur = ctx.getImageData(0, 0, c.width, c.height);
    const next = redoStackRef.current.pop()!;
    undoStackRef.current.push(cur);
    ctx.putImageData(next, 0, 0);
    setUndoCount(undoStackRef.current.length);
    setRedoCount(redoStackRef.current.length);
  };

  // Local image import (click or drag-and-drop right into the project Filmstrip!)
  const handleImportLocalFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (!file.type.startsWith('image/')) {
      onNotify('请上传 PNG / JPG / WebP 图片文件');
      return;
    }
    try {
      const up = await api.uploadFile(file);
      const newVar: ConceptVariant = {
        id: `c-imp-${Date.now()}`,
        title: file.name.replace(/\.[^.]+$/, '').slice(0, 18),
        styleTag: '本地导入',
        image: up.url,
        modelId: 'liblib',
        prompt: `设计师本地导入图稿：${file.name}`,
        seed: Math.floor(10000000 + Math.random() * 89999999),
        aspectRatio: '1:1',
        createdAt: '刚刚',
      };
      onUpdateTask({ ...task, concepts: [newVar, ...task.concepts] });
      setActiveUrl(up.url);
      onNotify(`已导入「${newVar.title}」到本项目图流，可直接涂抹改图、出三视图或导出 PSD`);
    } catch (err) {
      onNotify(err instanceof Error ? `导入失败：${err.message}` : '图片导入失败');
    }
  };

  // 1. Extract real Sobel ink lineart from current canvas image
  const handleExtractLineart = async () => {
    const src = activeAsset.url || task.artifactImage;
    if (!src) return;
    setIsWorking(true);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('无法读取原图'));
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
      const dw = img.naturalWidth * sc;
      const dh = img.naturalHeight * sc;
      ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);

      const imgData = ctx.getImageData(0, 0, size, size);
      const d = imgData.data;
      const gray = new Float32Array(size * size);
      for (let i = 0; i < size * size; i++) {
        gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
      }
      const threshold = lineStyle === 'minimal' ? 46 : lineStyle === 'detailed' ? 20 : 32;
      const denoiseFactor = 0.6 + (lineDenoise / 100) * 0.9;
      const out = ctx.createImageData(size, size);
      for (let y = 1; y < size - 1; y++) {
        for (let x = 1; x < size - 1; x++) {
          const i = y * size + x;
          const gx =
            -gray[i - size - 1] + gray[i - size + 1] - 2 * gray[i - 1] + 2 * gray[i + 1] - gray[i + size - 1] + gray[i + size + 1];
          const gy =
            -gray[i - size - 1] - 2 * gray[i - size] - gray[i - size + 1] + gray[i + size - 1] + 2 * gray[i + size] + gray[i + size + 1];
          const mag = Math.sqrt(gx * gx + gy * gy) / denoiseFactor;
          const ink = mag > threshold ? Math.max(20, 255 - Math.min(255, (mag - threshold) * 3.8)) : 255;
          const o = i * 4;
          out.data[o] = ink;
          out.data[o + 1] = ink;
          out.data[o + 2] = ink;
          out.data[o + 3] = 255;
        }
      }
      ctx.putImageData(out, 0, 0);
      const dataUrl = canvas.toDataURL('image/png');
      const res = await api.aiLineart({
        taskId: task.id,
        style: lineStyle,
        denoise: lineDenoise,
        localLineartDataUrl: dataUrl,
      });
      const lineUrl = res.resultUrl || dataUrl;
      const snap = {
        id: `v-line-${Date.now()}`,
        version: `v1.${(task.versions?.length || 0) + 1}`,
        stage: 'lineart' as DesignStage,
        title: `提取线稿（${lineStyle === 'minimal' ? '极简压铸' : lineStyle === 'detailed' ? '精细线描' : '标准矢量'}）`,
        image: lineUrl,
        modelId: selectedModel,
        author: currentUserName,
        timestamp: '刚刚',
        note: `基于「${activeAsset.label}」提取清晰轮廓线稿`,
      };
      onUpdateTask({ ...task, lineartImage: lineUrl, versions: [snap, ...(task.versions || [])] });
      setActiveUrl(lineUrl);
      setCompareMode(true);
      onAiCallCompleted?.();
      onNotify('已提取最新线稿并加入左侧图流（可拖动中间滑块对照原图，或直接点右上角导出透明线稿 PSD）');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '线稿提取失败');
    } finally {
      setIsWorking(false);
    }
  };

  // Save manual lineart brush touchup
  const handleSaveLineTouchup = async () => {
    const overlay = maskCanvasRef.current;
    if (!overlay || !activeAsset.url) return;
    setIsWorking(true);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('底图加载失败'));
        el.src = activeAsset.url;
      });
      const out = document.createElement('canvas');
      out.width = 1080;
      out.height = 1080;
      const ctx = out.getContext('2d')!;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, 1080, 1080);
      const sc = Math.min(1080 / img.naturalWidth, 1080 / img.naturalHeight);
      ctx.drawImage(img, (1080 - img.naturalWidth * sc) / 2, (1080 - img.naturalHeight * sc) / 2, img.naturalWidth * sc, img.naturalHeight * sc);
      ctx.drawImage(overlay, 0, 0, 1080, 1080);
      const dataUrl = out.toDataURL('image/png');
      const up = await api.uploadDataUrl(dataUrl, 'lineart-touchup');
      onUpdateTask({ ...task, lineartImage: up.url });
      setActiveUrl(up.url);
      clearMaskCanvas();
      setLineTouchupMode(false);
      onNotify('手绘修线已保存为最新线稿');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '保存修线失败');
    } finally {
      setIsWorking(false);
    }
  };

  // 2. Refine prompt with AI
  const handleRefinePrompt = async () => {
    setIsRefining(true);
    try {
      const res = await api.aiChat({
        taskId: task.id,
        taskTitle: task.title,
        museum: task.museum,
        artifactName: task.artifactName,
        dynasty: task.dynasty,
        category: task.category,
        modelId: 'chatgpt',
        messages: [{ role: 'user', content: `请帮我把这条文创生图提示词润色得更专业、更具材质和棚拍光影细节，直接输出优化后的中文提示词：${promptText}` }],
      });
      const match = /提示词[：:]\s*([^\n]+)/.exec(res.reply);
      setPromptText((match ? match[1] : res.reply).trim().slice(0, 320));
      onAiCallCompleted?.();
      onNotify('提示词已润色优化');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '润色失败');
    } finally {
      setIsRefining(false);
    }
  };

  // 3. Generate Concept / Multiview / Packaging directly from active canvas image!
  const handleGenerateAction = async (kind: 'concept' | 'multiview' | 'packaging') => {
    setIsWorking(true);
    try {
      const prompt =
        kind === 'multiview'
          ? mvPrompt
          : kind === 'packaging'
            ? pkgPrompt
            : `${promptText}${useLineartRef && task.lineartImage ? '（参考当前项目提取线稿轮廓）' : ''}`;
      const res = await api.aiGenerate({
        taskId: task.id,
        modelId: selectedModel,
        modelVersion: selectedModelVersion || undefined,
        prompt,
        styleTag: kind === 'multiview' ? mvLayout : kind === 'packaging' ? pkgBoxType : 'AI 概念方案',
        fallbackImage:
          kind === 'multiview'
            ? task.multiviewImage || activeAsset.url
            : kind === 'packaging'
              ? task.packagingImage || activeAsset.url
              : activeAsset.url,
      });

      if (!res.variant) {
        onNotify(res.errorMessage || res.notice || '云端生图失败，请稍后重试');
        return;
      }
      const outUrl = res.variant.image;
      const snap = {
        id: `v-${kind}-${Date.now()}`,
        version: `v${(task.versions?.length || 0) + 1}.0`,
        stage: (kind === 'concept' ? 'concept' : 'deepen') as DesignStage,
        title: kind === 'multiview' ? `三视图 · ${mvLayout}` : kind === 'packaging' ? `包装 · ${pkgBoxType}` : res.variant.title,
        image: outUrl,
        modelId: selectedModel,
        author: currentUserName,
        timestamp: '刚刚',
        note: prompt.slice(0, 90),
      };

      if (kind === 'multiview') {
        onUpdateTask({ ...task, multiviewImage: outUrl, versions: [snap, ...(task.versions || [])] });
      } else if (kind === 'packaging') {
        onUpdateTask({ ...task, packagingImage: outUrl, versions: [snap, ...(task.versions || [])] });
      } else {
        onUpdateTask({
          ...task,
          concepts: [res.variant, ...task.concepts],
          versions: [snap, ...(task.versions || [])],
        });
      }
      setActiveUrl(outUrl);
      onAiCallCompleted?.();
      onNotify(
        res.executionMode === 'live'
          ? `云端模型已生成新图并加入左侧图流`
          : `当前引擎尚未配置正式 API Key（${res.notice}），请在模型中心填 Key 后真实出图，或在左侧导入本地图`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '生成失败');
    } finally {
      setIsWorking(false);
    }
  };

  // 4. Masked Inpainting directly on the active canvas image!
  const handleRunInpaint = async () => {
    if (!activeAsset.url) return;
    setIsWorking(true);
    try {
      const glaze = glazePresets.find((g) => g.id === selectedGlazeId) ?? glazePresets[0];
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('底图加载失败'));
        el.src = activeAsset.url;
      });
      const size = 1024;
      const baseCvs = document.createElement('canvas');
      baseCvs.width = size;
      baseCvs.height = size;
      const bctx = baseCvs.getContext('2d')!;
      bctx.drawImage(img, 0, 0, size, size);

      const fxCvs = document.createElement('canvas');
      fxCvs.width = size;
      fxCvs.height = size;
      const fctx = fxCvs.getContext('2d')!;
      fctx.filter = glaze.filter;
      fctx.drawImage(img, 0, 0, size, size);

      const maskCvs = maskCanvasRef.current;
      let maskDataUrl = '';
      if (hasMaskStrokes && maskCvs) {
        maskDataUrl = maskCvs.toDataURL('image/png');
        const maskedFx = document.createElement('canvas');
        maskedFx.width = size;
        maskedFx.height = size;
        const mctx = maskedFx.getContext('2d')!;
        mctx.drawImage(fxCvs, 0, 0, size, size);
        mctx.globalCompositeOperation = 'destination-in';
        mctx.drawImage(maskCvs, 0, 0, size, size);
        bctx.drawImage(maskedFx, 0, 0, size, size);
      } else {
        bctx.drawImage(fxCvs, 0, 0, size, size);
      }
      const compositeDataUrl = baseCvs.toDataURL('image/png');

      const res = await api.aiInpaint({
        taskId: task.id,
        modelId: selectedModel,
        modelVersion: selectedModelVersion || undefined,
        sourceImageUrl: activeAsset.url,
        maskDataUrl,
        localCompositeDataUrl: compositeDataUrl,
        prompt: inpaintPrompt,
        keepPrompt: inpaintKeep,
        glazeName: glaze.name,
      });

      const nextConcept: ConceptVariant = {
        id: `c-inp-${Date.now()}`,
        title: `局部重绘 · ${glaze.name}`,
        styleTag: '局部重绘',
        image: res.resultUrl,
        modelId: selectedModel,
        prompt: inpaintPrompt,
        seed: task.consistency.seedLock,
        aspectRatio: '1:1',
        createdAt: '刚刚',
      };
      onUpdateTask({
        ...task,
        inpaintAfterImage: res.resultUrl,
        concepts: [nextConcept, ...task.concepts],
        versions: res.task?.versions || task.versions,
      });
      setActiveUrl(res.resultUrl);
      clearMaskCanvas();
      setCompareMode(true);
      onAiCallCompleted?.();
      onNotify(res.notice || '局部重绘完成并已加入左侧图流，可拖动对比前后效果');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '局部重绘失败');
    } finally {
      setIsWorking(false);
    }
  };

  // Standalone single-image PSD export for the current canvas image (ZERO cross-image stacking!)
  const handleExportCurrentPsd = async (item: FilmstripItem = activeAsset) => {
    try {
      onNotify(`正在导出「${item.label}」独立分层 PSD...`);
      const res = await buildSingleImagePsdBuffer({
        imageSrc: item.url,
        layerTitle: item.label,
        projectTitle: task.title,
        task,
        sizePx: 2048,
        dpi: 300,
        isLineart: item.isLineart,
        includeAnnotation: true,
      });
      const blob = new Blob([res.buffer], { type: 'image/vnd.adobe.photoshop' });
      const safe = `${task.code}_${item.label.slice(0, 14).replace(/[\\/:*?"<>|]/g, '_')}.psd`;
      triggerBlobDownload(blob, safe);
      onNotify(`已导出「${item.label}」独立分层 .PSD（共 ${res.layerCount} 个独立图层，画面干净无叠加）`);
    } catch (err) {
      onNotify(err instanceof Error ? `导出失败：${err.message}` : '导出 PSD 失败');
    }
  };

  // Full deliverable ZIP (with separate standalone PSDs!)
  const handleDownloadFullZip = async () => {
    setIsZipping(true);
    try {
      const entries: { name: string; data: Uint8Array | string }[] = [
        {
          name: '00_项目设计说明.txt',
          data: [
            `项目：${task.code} ${task.title}`,
            `博物馆 / 文物：${task.museum} · ${task.artifactName}（${task.dynasty}）`,
            `品类与材质：${task.category} ｜ ${task.materials.join('、')}`,
            `工艺要求：${task.constraints}`,
            `主提示词：${promptText}`,
          ].join('\n'),
        },
      ];
      let idx = 1;
      for (const item of filmstrip.slice(0, 8)) {
        const prefix = String(idx).padStart(2, '0');
        const cleanName = item.label.slice(0, 14).replace(/[\\/:*?"<>|]/g, '_');
        const rawBytes = await fetchImageAsBytes(item.url);
        if (rawBytes) entries.push({ name: `高清原图/${prefix}_${cleanName}.png`, data: rawBytes });
        try {
          const psd = await buildSingleImagePsdBuffer({
            imageSrc: item.url,
            layerTitle: item.label,
            projectTitle: task.title,
            task,
            sizePx: 1536,
            dpi: 300,
            isLineart: item.isLineart,
            includeAnnotation: true,
          });
          entries.push({ name: `PSD独立分层稿/${prefix}_${cleanName}.psd`, data: new Uint8Array(psd.buffer) });
        } catch {
          // keep resilient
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

  const handleSetAsMaster = (item: FilmstripItem) => {
    if (item.conceptId) {
      onUpdateTask({
        ...task,
        concepts: task.concepts.map((c) => ({ ...c, isMaster: c.id === item.conceptId })),
        consistency: { ...task.consistency, masterConceptId: item.conceptId, locked: true },
      });
      onNotify(`已将「${item.label}」设为项目主方案`);
    } else {
      const promoted: ConceptVariant = {
        id: `c-main-${Date.now()}`,
        title: item.label,
        styleTag: item.tag,
        image: item.url,
        modelId: selectedModel,
        prompt: promptText,
        seed: task.consistency.seedLock,
        aspectRatio: '1:1',
        createdAt: '刚刚',
        isMaster: true,
      };
      onUpdateTask({
        ...task,
        concepts: [promoted, ...task.concepts.map((c) => ({ ...c, isMaster: false }))],
        consistency: { ...task.consistency, masterConceptId: promoted.id, locked: true },
      });
      onNotify(`已将「${item.label}」设为项目主方案`);
    }
  };

  const handleAddRevision = (source: string, content: string) => {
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
    onNotify(`${currentUserName} 已登记「${source}」`);
  };

  const handleDrawerHandoff = (target: HandoffTarget, asset: ProjectAssetItem) => {
    setActiveUrl(asset.url);
    if (target === 'psd') {
      const found = filmstrip.find((f) => f.url === asset.url);
      handleExportCurrentPsd(found || activeAsset);
    } else if (target === 'inpaint') {
      setTool('inpaint');
    } else if (target === 'multiview') {
      setTool('multiview');
    } else if (target === 'packaging') {
      setTool('packaging');
    } else if (target === 'video') {
      setTool('video');
    }
  };

  const isExtensionTool =
    tool === 'inspiration' ||
    tool === 'lighting' ||
    tool === 'typography' ||
    tool === '3d' ||
    tool === 'video' ||
    tool === 'bom';

  // Natural next-step recommendation when clicking any image in the Filmstrip (zero guesswork!)
  const recommendedToolForAsset = (item: FilmstripItem): { tool: StudioToolMode; hint: string } => {
    if (item.kind === 'artifact') return { tool: 'lineart', hint: '已自动切到「提线稿」，也可直接点「生概念」' };
    if (item.kind === 'lineart') return { tool: 'concept', hint: '已自动切到「生概念」（自动关联此线稿轮廓）' };
    if (item.kind === 'master' || item.kind === 'concept')
      return { tool: 'inpaint', hint: '已自动切到「涂抹改图」，也可直接「出三视图 / 延包装」' };
    if (item.kind === 'inpaint') return { tool: 'multiview', hint: '已自动切到「出三视图」，也可直接「延包装」' };
    if (item.kind === 'multiview' || item.kind === 'typography')
      return { tool: 'packaging', hint: '已自动切到「延包装」，也可直接导出独立 PSD' };
    return { tool: 'packaging', hint: '全套图纸已齐，可直接单下 PSD 或打包交付件' };
  };

  const handleSelectFilmstripItem = (item: FilmstripItem) => {
    setActiveUrl(item.url);
    setCompareMode(false);
    setCompareTargetUrl('');
    const rec = recommendedToolForAsset(item);
    setTool(rec.tool);
    if (item.kind === 'lineart') setUseLineartRef(true);
    if (item.prompt) setPromptText(item.prompt);
  };

  const openSmartCompare = () => {
    if (compareMode) {
      setCompareMode(false);
      return;
    }
    // Only use split slider for truly pixel-aligned pairs (lineart vs artifact, inpaint vs master);
    // Use clean Side-by-Side 2-up view for cross-composition assets (e.g. painting vs tea box)!
    const isPixelAligned = activeAsset.kind === 'lineart' || activeAsset.kind === 'inpaint';
    setCompareLayout(isPixelAligned ? 'slider' : 'side');
    if (activeAsset.kind === 'lineart') {
      setCompareTargetUrl(task.artifactImage || masterConcept?.image || '');
    } else if (activeAsset.kind === 'inpaint') {
      setCompareTargetUrl(masterConcept?.image || task.inpaintBeforeImage || task.artifactImage || '');
    } else if (activeAsset.kind === 'multiview' || activeAsset.kind === 'packaging') {
      setCompareTargetUrl(masterConcept?.image || task.artifactImage || '');
    } else {
      setCompareTargetUrl(task.artifactImage || filmstrip.find((f) => f.url !== activeAsset.url)?.url || '');
    }
    setCompareMode(true);
  };

  const compareItem =
    filmstrip.find((f) => f.url === compareTargetUrl) ||
    filmstrip.find((f) => f.url !== activeAsset.url) ||
    activeAsset;

  return (
    <div
      className="h-screen flex flex-col overflow-hidden bg-[#F1EEE8] relative"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        handleImportLocalFiles(e.dataTransfer.files);
      }}
    >
      {/* Drag-and-Drop Overlay */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-50 bg-[#135B56]/15 backdrop-blur-[2px] border-4 border-dashed border-[#135B56] flex items-center justify-center pointer-events-none">
          <div className="px-6 py-4 rounded-2xl bg-white shadow-xl text-sm font-semibold text-[#135B56]">
            松开鼠标，直接把这张本地图导入当前项目图流
          </div>
        </div>
      )}

      {/* 1. Clean 52px Single-Row Studio Header */}
      <header className="h-[52px] shrink-0 bg-[#FAF9F5]/95 backdrop-blur-md border-b border-[#1C1917]/[0.07] px-4 flex items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#5C5954] hover:text-[#1A1816] hover:bg-[#EFECE5] cursor-pointer transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            全部项目
          </button>
          <span className="text-[#D4CFC5]">/</span>
          {isQuickMode ? (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FBF5E8] text-[#A67B35] text-[11px] font-semibold">
                <Zap className="w-3 h-3" /> 自由创作
              </span>
              {tasks.length > 0 && (
                <StudioSelect
                  size="sm"
                  value=""
                  placeholder="归档至项目..."
                  onChange={(val) => val && onArchiveQuickToProject(val)}
                  className="w-[148px]"
                  options={tasks.map((t) => ({ value: t.id, label: t.title.slice(0, 12), sublabel: t.museum }))}
                />
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setDrawerOpen('brief')}
              title="点击查看文物背景、工艺要求与打样留痕"
              className="flex items-center gap-2 px-2 py-1 rounded-xl hover:bg-[#EFECE5]/70 cursor-pointer min-w-0 transition-colors"
            >
              {task.artifactImage && (
                <img
                  src={task.artifactImage}
                  alt={task.artifactName}
                  className="w-6 h-6 rounded-lg object-cover border border-black/[0.08] shrink-0"
                />
              )}
              <span className="text-[13px] font-semibold text-[#1A1816] truncate max-w-[240px] xl:max-w-[360px]">
                {task.title}
              </span>
              <span className="hidden lg:inline text-[11px] text-[#8C877E] truncate">
                · {task.museum}
              </span>
            </button>
          )}
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <WorkbenchModelSwitcher
            models={models}
            selectedModelId={selectedModel}
            selectedModelVersion={selectedModelVersion}
            thinkingEffort={thinkingEffort}
            isAutoRouted={isAutoRouted}
            autoRouteReason={autoRouteReason}
            onResetAutoRoute={() => {
              const rec = computeAutoModel(tool);
              setSelectedModel(rec.pid);
              setSelectedModelVersion(rec.ver);
              setThinkingEffort(rec.effort);
              setAutoRouteReason(rec.reason);
              setIsAutoRouted(true);
              onNotify(`已恢复按「${rec.reason}」自动匹配模型`);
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

          <button
            type="button"
            onClick={() => setDrawerOpen('notes')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#1C1917]/[0.09] bg-white hover:bg-[#FAF8F4] text-xs font-medium text-[#5C5954] hover:text-[#1A1816] cursor-pointer transition-colors"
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
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#1C1917]/[0.09] bg-white hover:bg-[#FAF8F4] text-xs font-medium text-[#5C5954] hover:text-[#1A1816] cursor-pointer transition-colors"
          >
            <FileText className="w-3.5 h-3.5 text-[#135B56]" />
            档案与打样
          </button>

          <button
            type="button"
            onClick={() => setExportModal(tool === 'lineart' ? 'illustrator' : 'photoshop')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#135B56] hover:bg-[#0D4642] text-white text-xs font-medium cursor-pointer transition-colors shadow-[0_2px_8px_rgba(19,91,86,0.2)]"
          >
            <Download className="w-3.5 h-3.5" />
            导出 {tool === 'lineart' ? 'Ai' : 'PSD'}
          </button>
        </div>
      </header>

      {/* 2. Main 3-Zone Designer Studio: [Left Filmstrip] + [Giant Center Canvas] + [Right Compact Command Rail] */}
      <div className="flex-1 flex overflow-hidden">
        {/* LEFT SLIM FILMSTRIP (124px): All evolving images of this project — click any to work on it! */}
        <aside className="w-[124px] shrink-0 bg-[#FAF9F5] border-r border-[#1C1917]/[0.07] flex flex-col overflow-hidden">
          <div className="p-2.5 border-b border-[#1C1917]/[0.06]">
            <label className="w-full py-2 px-2 rounded-xl border border-dashed border-[#135B56]/40 bg-[#E9F3F1]/50 hover:bg-[#E9F3F1] text-[#135B56] text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors">
              <Plus className="w-3.5 h-3.5" />
              导入本地图
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  handleImportLocalFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
            {filmstrip.map((item) => {
              const selected = item.url === activeAsset.url;
              return (
                <div
                  key={item.id}
                  onClick={() => handleSelectFilmstripItem(item)}
                  className={`group relative rounded-xl overflow-hidden cursor-pointer transition-all border ${
                    selected
                      ? 'border-[#135B56] ring-2 ring-[#135B56]/25 bg-white shadow-sm'
                      : 'border-[#1C1917]/[0.08] bg-white hover:border-[#135B56]/45'
                  }`}
                >
                  <div className="aspect-square bg-[#F4F1EA] overflow-hidden relative">
                    <img
                      src={item.url}
                      alt={item.label}
                      className="w-full h-full object-cover"
                    />
                    <span
                      className={`absolute top-1 left-1 px-1.5 py-0.2 rounded text-[9px] font-medium backdrop-blur-sm ${
                        item.kind === 'master'
                          ? 'bg-[#135B56] text-white'
                          : 'bg-[#1A1816]/65 text-white'
                      }`}
                    >
                      {item.tag}
                    </span>

                    {/* Subtle hover actions: Set Master / Delete extra concept */}
                    <div
                      className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {item.kind !== 'master' && (
                        <button
                          type="button"
                          title="设为主方案"
                          onClick={() => handleSetAsMaster(item)}
                          className="w-5 h-5 rounded-md bg-white/90 hover:bg-[#135B56] text-[#5C5954] hover:text-white flex items-center justify-center shadow-xs cursor-pointer"
                        >
                          <Star className="w-3 h-3" />
                        </button>
                      )}
                      {item.conceptId && task.concepts.length > 1 && (
                        <button
                          type="button"
                          title="删除此图"
                          onClick={() => {
                            const next = task.concepts.filter((c) => c.id !== item.conceptId);
                            onUpdateTask({ ...task, concepts: next });
                            if (activeUrl === item.url && next[0]) setActiveUrl(next[0].image);
                          }}
                          className="w-5 h-5 rounded-md bg-white/90 hover:bg-[#B91C1C] text-[#5C5954] hover:text-white flex items-center justify-center shadow-xs cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="px-1.5 py-1 text-[10px] text-[#4B4843] truncate font-medium">
                    {item.label}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* CENTER GIANT IMMERSIVE CANVAS (~72% width) */}
        <main className="flex-1 flex flex-col overflow-hidden relative bg-[#EFECE5]">
          {isExtensionTool ? (
            /* Seamless Extension Tool View with 1-click return to Main Canvas */
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="px-4 py-2 bg-[#FAF9F5] border-b border-[#1C1917]/[0.07] flex items-center justify-between shrink-0">
                <button
                  type="button"
                  onClick={() => setTool('concept')}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white border border-[#1C1917]/[0.1] hover:border-[#135B56] text-xs font-medium text-[#1A1816] cursor-pointer transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-[#135B56]" />
                  返回主画布
                </button>
                <span className="text-xs text-[#6E6A63]">
                  当前正在使用当前项目图稿「{activeAsset.label}」 · 产出将自动加入左侧图流
                </span>
                <div className="w-20" />
              </div>

              <div className="flex-1 flex overflow-hidden">
                {tool === 'inspiration' && (
                  <InspirationChatPanel
                    key={task.id}
                    task={task}
                    onAiCallCompleted={onAiCallCompleted}
                    onNotify={onNotify}
                    onApplyPrompt={(p) => {
                      setPromptText(p);
                      setTool('concept');
                      onNotify('已把灵感提示词带回主画布');
                    }}
                  />
                )}
                {tool === 'lighting' && (
                  <MultiImageLightingPanel
                    key={task.id}
                    task={task}
                    defaultSubjectImage={activeAsset.url}
                    onOpenLightbox={(src, title) => setLightbox({ src, title })}
                    onNotify={onNotify}
                    onSaveAsConcept={async (dataUrl, title, prompt) => {
                      let url = dataUrl;
                      try {
                        url = (await api.uploadDataUrl(dataUrl, 'lighting')).url;
                      } catch {
                        // fallback
                      }
                      const v: ConceptVariant = {
                        id: `c-lit-${Date.now()}`,
                        title,
                        styleTag: '多图融图',
                        image: url,
                        modelId: 'liblib',
                        prompt,
                        seed: Math.floor(10000000 + Math.random() * 89999999),
                        aspectRatio: '1:1',
                        createdAt: '刚刚',
                      };
                      onUpdateTask({ ...task, concepts: [v, ...task.concepts] });
                      setActiveUrl(url);
                      setTool('concept');
                      onNotify(`已保存「${title}」到左侧图流`);
                    }}
                  />
                )}
                {tool === 'typography' && (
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
                      const v: ConceptVariant = {
                        id: `c-type-${Date.now()}`,
                        title,
                        styleTag: '国风艺术字',
                        image: url,
                        modelId: 'jimeng',
                        prompt,
                        seed: Math.floor(10000000 + Math.random() * 89999999),
                        aspectRatio: '1:1',
                        createdAt: '刚刚',
                      };
                      onUpdateTask({ ...task, concepts: [v, ...task.concepts] });
                      setActiveUrl(url);
                      setTool('packaging');
                      onNotify(`已保存艺术字「${title}」到左侧图流，可直接贴入礼盒包装`);
                    }}
                  />
                )}
                {tool === '3d' && <Jewelry3DPreviewPanel key={task.id} task={task} onNotify={onNotify} />}
                {tool === 'video' && (
                  <ProductVideoPanel key={task.id} task={task} masterImage={activeAsset.url} onNotify={onNotify} />
                )}
                {tool === 'bom' && (
                  <ExplodedBomPanel key={task.id} task={task} masterImage={activeAsset.url} onNotify={onNotify} />
                )}
              </div>
            </div>
          ) : (
            /* Primary Gallery Canvas */
            <div className="flex-1 flex flex-col overflow-hidden relative p-5 pb-20">
              {/* Subtle Floating Top Bar inside Canvas */}
              <div className="flex items-center justify-between gap-2 mb-3 shrink-0">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/85 backdrop-blur-md border border-[#1C1917]/[0.07] text-xs shadow-xs">
                  <span className="px-1.5 py-0.5 rounded bg-[#E9F3F1] text-[#135B56] text-[10px] font-semibold">
                    {activeAsset.tag}
                  </span>
                  <span className="font-medium text-[#1A1816] max-w-[260px] truncate">
                    {activeAsset.label}
                  </span>
                </div>

                {/* Brush Toolbar when in Inpaint or Lineart-Touchup */}
                {(tool === 'inpaint' || (tool === 'lineart' && lineTouchupMode)) && !compareMode && (
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/95 backdrop-blur-md border border-[#135B56]/25 shadow-sm text-xs">
                    <button
                      type="button"
                      onClick={() => setBrushTool('brush')}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg cursor-pointer ${
                        brushTool === 'brush' ? 'bg-[#135B56] text-white' : 'text-[#5C5954] hover:bg-[#F3F0E9]'
                      }`}
                    >
                      <Paintbrush className="w-3 h-3" /> 画笔
                    </button>
                    <button
                      type="button"
                      onClick={() => setBrushTool('eraser')}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg cursor-pointer ${
                        brushTool === 'eraser' ? 'bg-[#135B56] text-white' : 'text-[#5C5954] hover:bg-[#F3F0E9]'
                      }`}
                    >
                      <Eraser className="w-3 h-3" /> 橡皮
                    </button>
                    <input
                      type="range"
                      min={8}
                      max={72}
                      value={brushSize}
                      onChange={(e) => setBrushSize(Number(e.target.value))}
                      className="w-16 accent-[#135B56]"
                      title="笔刷粗细"
                    />
                    <button
                      type="button"
                      disabled={undoCount === 0}
                      onClick={handleBrushUndo}
                      className="text-[11px] text-[#5C5954] hover:text-[#135B56] disabled:opacity-35 cursor-pointer"
                    >
                      撤销
                    </button>
                    <button
                      type="button"
                      disabled={redoCount === 0}
                      onClick={handleBrushRedo}
                      className="text-[11px] text-[#5C5954] hover:text-[#135B56] disabled:opacity-35 cursor-pointer"
                    >
                      重做
                    </button>
                    <button
                      type="button"
                      onClick={clearMaskCanvas}
                      className="text-[11px] text-[#8C877E] hover:text-[#B91C1C] cursor-pointer"
                    >
                      清空
                    </button>
                  </div>
                )}

                {/* Quick Direct Canvas Actions */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={openSmartCompare}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                      compareMode
                        ? 'bg-[#135B56] border-[#135B56] text-white'
                        : 'bg-white/85 border-[#1C1917]/[0.08] text-[#5C5954] hover:bg-white'
                    }`}
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                    {compareMode ? '退出对比' : '对比参考'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setKbDialogOpen(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/85 border border-[#1C1917]/[0.08] hover:bg-white text-xs font-medium text-[#5C5954] hover:text-[#135B56] cursor-pointer transition-colors"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    存知识库
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportCurrentPsd(activeAsset)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/85 border border-[#1C1917]/[0.08] hover:bg-white text-xs font-medium text-[#5C5954] hover:text-[#135B56] cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    单下 PSD
                  </button>
                </div>
              </div>

              {/* Hero Artwork Frame */}
              <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-2.5">
                {compareMode ? (
                  <div className="w-full h-full flex flex-col items-center gap-2.5 min-h-0">
                    {/* Compare Control Strip: Pick ANY project image + Side-by-Side / Slider toggle */}
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-white/95 border border-[#1C1917]/[0.08] shadow-xs text-xs shrink-0">
                      <span className="text-[#8C877E] text-[11px]">左侧对照图：</span>
                      <StudioSelect
                        size="sm"
                        value={compareItem.url}
                        onChange={(v) => setCompareTargetUrl(v)}
                        className="w-[180px]"
                        options={filmstrip
                          .filter((f) => f.url !== activeAsset.url)
                          .map((f) => ({ value: f.url, label: `${f.tag} · ${f.label}` }))}
                      />
                      <div className="flex items-center bg-[#EFECE5] p-0.5 rounded-lg text-[11px]">
                        <button
                          type="button"
                          onClick={() => setCompareLayout('side')}
                          className={`px-2 py-0.5 rounded-md cursor-pointer ${
                            compareLayout === 'side' ? 'bg-white text-[#135B56] font-semibold shadow-2xs' : 'text-[#6E6A63]'
                          }`}
                        >
                          并排对比
                        </button>
                        <button
                          type="button"
                          onClick={() => setCompareLayout('slider')}
                          className={`px-2 py-0.5 rounded-md cursor-pointer ${
                            compareLayout === 'slider' ? 'bg-white text-[#135B56] font-semibold shadow-2xs' : 'text-[#6E6A63]'
                          }`}
                        >
                          滑块叠加
                        </button>
                      </div>
                    </div>

                    {compareLayout === 'side' ? (
                      <div className="flex-1 min-h-0 w-full max-w-[1040px] grid grid-cols-2 gap-4">
                        <div className="relative rounded-[20px] overflow-hidden bg-white border border-[#1C1917]/[0.07] shadow-sm flex items-center justify-center p-3">
                          <img src={compareItem.url} alt={compareItem.label} className="max-w-full max-h-full object-contain" />
                          <span className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-[#1A1816]/75 text-white text-[10.5px]">
                            对照：{compareItem.tag} · {compareItem.label}
                          </span>
                        </div>
                        <div className="relative rounded-[20px] overflow-hidden bg-white border border-[#135B56]/30 shadow-sm flex items-center justify-center p-3">
                          <img src={activeAsset.url} alt={activeAsset.label} className="max-w-full max-h-full object-contain" />
                          <span className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-[#135B56] text-white text-[10.5px]">
                            当前：{activeAsset.tag} · {activeAsset.label}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="relative flex-1 min-h-0 max-h-[calc(100vh-235px)] aspect-square rounded-[22px] overflow-hidden bg-white shadow-[0_20px_56px_rgba(28,25,23,0.12)] border border-[#1C1917]/[0.07] select-none">
                        <img
                          src={activeAsset.url}
                          alt="当前图"
                          className="w-full h-full object-contain bg-white"
                        />
                        <div
                          className="absolute inset-0 overflow-hidden"
                          style={{ clipPath: `inset(0 ${100 - compareSplit}% 0 0)` }}
                        >
                          <img
                            src={compareItem.url}
                            alt={compareItem.label}
                            className="w-full h-full object-contain bg-white"
                          />
                        </div>
                        <div
                          className="absolute top-0 bottom-0 w-[2px] bg-white shadow-[0_0_12px_rgba(0,0,0,0.45)] pointer-events-none"
                          style={{ left: `${compareSplit}%` }}
                        >
                          <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-white text-[#1A1816] flex items-center justify-center shadow-lg text-xs font-bold border border-black/10">
                            ⇄
                          </div>
                        </div>
                        <span className="absolute bottom-3 left-3 px-2 py-0.5 rounded-md bg-black/65 text-white text-[10px]">
                          {compareItem.tag} · {compareItem.label}
                        </span>
                        <span className="absolute bottom-3 right-3 px-2 py-0.5 rounded-md bg-[#135B56]/90 text-white text-[10px]">
                          {activeAsset.tag} · {activeAsset.label}
                        </span>
                        <input
                          type="range"
                          min={5}
                          max={95}
                          value={compareSplit}
                          onChange={(e) => setCompareSplit(Number(e.target.value))}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10"
                        />
                      </div>
                    )}
                  </div>
                ) : tool === 'inpaint' || (tool === 'lineart' && lineTouchupMode) ? (
                  /* Direct Smooth Paint Canvas right on the Hero Artwork */
                  <div className="relative h-full max-h-[calc(100vh-195px)] aspect-square rounded-[22px] overflow-hidden bg-white shadow-[0_20px_56px_rgba(28,25,23,0.12)] border border-[#1C1917]/[0.07] select-none">
                    <img
                      src={activeAsset.url}
                      alt={activeAsset.label}
                      className="w-full h-full object-contain bg-white pointer-events-none"
                    />
                    <canvas
                      ref={maskCanvasRef}
                      width={1080}
                      height={1080}
                      onPointerDown={(e) => {
                        const c = maskCanvasRef.current;
                        const ctx = c?.getContext('2d');
                        if (!c || !ctx) return;
                        c.setPointerCapture(e.pointerId);
                        undoStackRef.current = [...undoStackRef.current.slice(-24), ctx.getImageData(0, 0, c.width, c.height)];
                        redoStackRef.current = [];
                        setUndoCount(undoStackRef.current.length);
                        setRedoCount(0);
                        const rect = c.getBoundingClientRect();
                        const scaleX = c.width / rect.width;
                        const x = (e.clientX - rect.left) * scaleX;
                        const y = (e.clientY - rect.top) * (c.height / rect.height);
                        drawingRef.current = true;
                        lastPtRef.current = { x, y };
                        ctx.save();
                        ctx.globalCompositeOperation = brushTool === 'eraser' ? 'destination-out' : 'source-over';
                        ctx.fillStyle = tool === 'lineart' ? '#1A1816' : '#135B56';
                        ctx.beginPath();
                        ctx.arc(x, y, (brushSize * scaleX) / 2, 0, Math.PI * 2);
                        ctx.fill();
                        ctx.restore();
                        if (brushTool === 'brush') setHasMaskStrokes(true);
                      }}
                      onPointerMove={(e) => {
                        const c = maskCanvasRef.current;
                        if (!c) return;
                        const rect = c.getBoundingClientRect();
                        setBrushCursor({ x: e.clientX - rect.left, y: e.clientY - rect.top, visible: true });
                        if (!drawingRef.current || !lastPtRef.current) return;
                        const ctx = c.getContext('2d');
                        if (!ctx) return;
                        const scaleX = c.width / rect.width;
                        const x = (e.clientX - rect.left) * scaleX;
                        const y = (e.clientY - rect.top) * (c.height / rect.height);
                        ctx.save();
                        ctx.globalCompositeOperation = brushTool === 'eraser' ? 'destination-out' : 'source-over';
                        ctx.strokeStyle = tool === 'lineart' ? '#1A1816' : '#135B56';
                        ctx.lineCap = 'round';
                        ctx.lineJoin = 'round';
                        ctx.lineWidth = brushSize * scaleX;
                        ctx.beginPath();
                        ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y);
                        ctx.lineTo(x, y);
                        ctx.stroke();
                        ctx.restore();
                        lastPtRef.current = { x, y };
                        if (brushTool === 'brush') setHasMaskStrokes(true);
                      }}
                      onPointerUp={(e) => {
                        const c = maskCanvasRef.current;
                        if (c && c.hasPointerCapture(e.pointerId)) c.releasePointerCapture(e.pointerId);
                        drawingRef.current = false;
                        lastPtRef.current = null;
                      }}
                      onPointerLeave={() => {
                        setBrushCursor((p) => ({ ...p, visible: false }));
                        drawingRef.current = false;
                        lastPtRef.current = null;
                      }}
                      className={`absolute inset-0 w-full h-full cursor-none touch-none ${
                        tool === 'inpaint' ? 'opacity-45' : 'opacity-100'
                      }`}
                    />
                    {brushCursor.visible && (
                      <div
                        className="pointer-events-none absolute rounded-full border-2 border-[#135B56] bg-[#135B56]/10"
                        style={{
                          width: brushSize,
                          height: brushSize,
                          left: brushCursor.x - brushSize / 2,
                          top: brushCursor.y - brushSize / 2,
                        }}
                      />
                    )}
                    <span className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#1A1816]/75 text-white text-[11px] pointer-events-none">
                      {tool === 'inpaint'
                        ? '直接涂抹想修改的局部区域，然后在右侧点「按涂抹区重绘」'
                        : '直接修补线条，完成后在右侧点「保存修线」'}
                    </span>
                  </div>
                ) : (
                  /* Crisp Zoom & Pan Gallery Image */
                  <div className="w-full h-full max-w-[920px] flex items-center justify-center">
                    <ZoomPanImage
                      src={activeAsset.url}
                      alt={activeAsset.label}
                      maxHeightClass="h-[calc(100vh-195px)] w-full"
                      objectFit="contain"
                    />
                  </div>
                )}
              </div>

              {/* Floating Bottom Designer Action Dock (Figma / Lovart Style!) */}
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 p-1.5 rounded-2xl bg-[#FCFBF8]/95 backdrop-blur-xl border border-[#1C1917]/[0.1] shadow-[0_12px_36px_rgba(28,25,23,0.14)]">
                {(
                  [
                    { id: 'lineart', label: '提线稿', icon: <Pencil className="w-3.5 h-3.5" /> },
                    { id: 'concept', label: '生概念', icon: <Sparkles className="w-3.5 h-3.5" /> },
                    { id: 'inpaint', label: '涂抹改图', icon: <Paintbrush className="w-3.5 h-3.5" /> },
                    { id: 'multiview', label: '出三视图', icon: <Grid className="w-3.5 h-3.5" /> },
                    { id: 'packaging', label: '延包装', icon: <Package className="w-3.5 h-3.5" /> },
                  ] as const
                ).map((item) => {
                  const active = tool === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTool(item.id);
                        setMoreMenuOpen(false);
                        setCompareMode(false);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer transition-all ${
                        active
                          ? 'bg-[#135B56] text-white shadow-[0_2px_8px_rgba(19,91,86,0.28)]'
                          : 'text-[#5C5954] hover:text-[#1A1816] hover:bg-[#EFECE5]'
                      }`}
                    >
                      {item.icon}
                      {item.label}
                    </button>
                  );
                })}

                {/* More Tools Upward Popover */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setMoreMenuOpen((v) => !v)}
                    className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer transition-all ${
                      moreMenuOpen
                        ? 'bg-[#EFECE5] text-[#1A1816]'
                        : 'text-[#5C5954] hover:text-[#1A1816] hover:bg-[#EFECE5]'
                    }`}
                  >
                    更多
                    <ChevronUp className={`w-3.5 h-3.5 transition-transform ${moreMenuOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {moreMenuOpen && (
                    <div className="absolute bottom-full right-0 mb-2 w-48 rounded-2xl bg-[#FCFBF8] border border-[#1C1917]/[0.1] shadow-[0_14px_38px_rgba(28,25,23,0.16)] p-1.5 space-y-0.5">
                      {(
                        [
                          { id: 'inspiration', label: '灵感对话', icon: <MessageCircle className="w-3.5 h-3.5 text-[#135B56]" /> },
                          { id: 'lighting', label: '多图融图打光', icon: <Sun className="w-3.5 h-3.5 text-[#A67B35]" /> },
                          { id: 'typography', label: '国风艺术字', icon: <Type className="w-3.5 h-3.5 text-[#7C3AED]" /> },
                          { id: '3d', label: '3D 建模预演', icon: <Box className="w-3.5 h-3.5 text-[#2563EB]" /> },
                          { id: 'video', label: '动态展示视频', icon: <Film className="w-3.5 h-3.5 text-[#0D9488]" /> },
                          { id: 'bom', label: '部件工艺清单', icon: <Layers className="w-3.5 h-3.5 text-[#5C5954]" /> },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setTool(m.id);
                            setMoreMenuOpen(false);
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-[#1A1816] hover:bg-[#EFECE5] cursor-pointer transition-colors"
                        >
                          {m.icon}
                          {m.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>

        {/* RIGHT MINIMALIST COMMAND RAIL (312px — One screen, zero clutter!) */}
        {!isExtensionTool && (
          <aside className="w-[312px] shrink-0 bg-[#FCFBF8] border-l border-[#1C1917]/[0.07] p-4 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-4">
              {/* Target Image Indicator + Clear Auto-Matched Next-Step Hint */}
              <div className="p-2.5 rounded-xl bg-[#F4F1EA] space-y-2">
                <div className="flex items-center gap-2.5">
                  <img
                    src={activeAsset.url}
                    alt={activeAsset.label}
                    className="w-9 h-9 rounded-lg object-cover border border-black/[0.08] bg-white shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] text-[#8C877E]">{activeAsset.tag} · 当前画布</div>
                    <div className="text-xs font-semibold text-[#1A1816] truncate">{activeAsset.label}</div>
                  </div>
                </div>
                <div className="text-[10.5px] text-[#135B56] bg-[#E9F3F1]/80 px-2 py-1 rounded-lg leading-snug">
                  {recommendedToolForAsset(activeAsset).hint}
                </div>
              </div>

              {/* Tool-Specific Clean Controls */}
              {tool === 'lineart' && (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[#5C5954]">线稿风格</div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'vector', label: '标准矢量' },
                          { id: 'minimal', label: '极简压铸' },
                          { id: 'detailed', label: '精细线描' },
                        ] as const
                      ).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setLineStyle(st.id)}
                          className={`py-2 rounded-xl border text-xs font-medium cursor-pointer transition-all ${
                            lineStyle === st.id
                              ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56]'
                              : 'border-[#1C1917]/[0.08] bg-white text-[#5C5954]'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs text-[#5C5954]">
                      <span>杂点简化</span>
                      <span className="font-mono">{lineDenoise}%</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={95}
                      value={lineDenoise}
                      onChange={(e) => setLineDenoise(Number(e.target.value))}
                      className="w-full accent-[#135B56]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setLineTouchupMode((v) => !v);
                      setCompareMode(false);
                    }}
                    className={`w-full py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                      lineTouchupMode
                        ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56]'
                        : 'border-[#1C1917]/[0.1] bg-white text-[#4B4843] hover:bg-[#F5F3EE]'
                    }`}
                  >
                    {lineTouchupMode ? '退出画笔修线' : '进入画笔手动修线'}
                  </button>
                  {lineTouchupMode && (
                    <button
                      type="button"
                      disabled={isWorking}
                      onClick={handleSaveLineTouchup}
                      className="w-full py-2.5 rounded-xl bg-[#1A1816] text-white text-xs font-medium cursor-pointer"
                    >
                      保存修线结果
                    </button>
                  )}
                </div>
              )}

              {tool === 'concept' && (
                <div className="space-y-3.5">
                  {reusedPromptBanner && (
                    <div className="p-2.5 rounded-xl bg-[#E9F3F1] text-[11px] text-[#135B56] flex items-center justify-between gap-2">
                      <span className="truncate">已引用知识库：{reusedPromptBanner.title}</span>
                      <button type="button" onClick={onClearReusedBanner} className="cursor-pointer">
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-[#5C5954]">设计提示词</label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={onJumpToKnowledge}
                          className="text-[11px] text-[#7A756D] hover:text-[#135B56] cursor-pointer"
                        >
                          引用知识库
                        </button>
                        <button
                          type="button"
                          disabled={isRefining}
                          onClick={handleRefinePrompt}
                          className="text-[11px] font-medium text-[#135B56] hover:underline cursor-pointer disabled:opacity-50"
                        >
                          {isRefining ? '润色中...' : 'AI 润色'}
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={5}
                      value={promptText}
                      onChange={(e) => setPromptText(e.target.value)}
                      placeholder="直接描述想要的文创器型、纹样、材质与棚拍光影..."
                      className="w-full p-3 rounded-xl border border-[#1C1917]/[0.1] bg-white text-xs leading-relaxed focus:outline-none focus:border-[#135B56] resize-none"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-[#5C5954] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={useLineartRef}
                      onChange={(e) => setUseLineartRef(e.target.checked)}
                      className="accent-[#135B56]"
                    />
                    结合当前项目线稿控制轮廓
                  </label>
                </div>
              )}

              {tool === 'inpaint' && (
                <div className="space-y-3.5">
                  {unresolvedNotes.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-[#FFFBEB] border border-[#F59E0B]/30 space-y-1.5">
                      <div className="text-[10.5px] font-semibold text-[#B45309]">待改批注（点一下带入）</div>
                      {unresolvedNotes.slice(0, 2).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => setInpaintPrompt(n.content)}
                          className="w-full text-left px-2 py-1 rounded-lg bg-white text-[11px] text-[#78350F] truncate cursor-pointer"
                        >
                          {n.content}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[#5C5954]">釉色 / 材质快选</div>
                    <div className="flex flex-wrap gap-1.5">
                      {glazePresets.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            setSelectedGlazeId(g.id);
                            setInpaintPrompt(g.desc);
                          }}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium cursor-pointer transition-all ${
                            selectedGlazeId === g.id
                              ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56]'
                              : 'border-[#1C1917]/[0.08] bg-white text-[#5C5954]'
                          }`}
                        >
                          <span className="w-3 h-3 rounded-full border border-black/15" style={{ backgroundColor: g.swatch }} />
                          {g.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#5C5954]">要改成什么效果</label>
                    <textarea
                      rows={3}
                      value={inpaintPrompt}
                      onChange={(e) => setInpaintPrompt(e.target.value)}
                      placeholder="描述涂抹区域想换的颜色、材质或细节..."
                      className="w-full p-2.5 rounded-xl border border-[#1C1917]/[0.1] bg-white text-xs leading-relaxed focus:outline-none focus:border-[#135B56] resize-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-[#7A756D]">保持不变</label>
                    <input
                      type="text"
                      value={inpaintKeep}
                      onChange={(e) => setInpaintKeep(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-[#1C1917]/[0.09] bg-white text-xs focus:outline-none focus:border-[#135B56]"
                    />
                  </div>
                </div>
              )}

              {tool === 'multiview' && (
                <div className="space-y-3.5">
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[#5C5954]">视图排布</div>
                    <div className="space-y-1.5">
                      {(['四视角+组件拆解', '正/侧/背工程三视图', '材质微距多角度'] as const).map((lay) => (
                        <button
                          key={lay}
                          type="button"
                          onClick={() => {
                            setMvLayout(lay);
                            setMvPrompt(`基于当前主图「${activeAsset.label}」生成严格等比例同源${lay}，保持全部纹样与材质一致，纯白底棚拍`);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-all ${
                            mvLayout === lay
                              ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56]'
                              : 'border-[#1C1917]/[0.08] bg-white text-[#5C5954]'
                          }`}
                        >
                          {lay}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#5C5954]">出图说明</label>
                    <textarea
                      rows={4}
                      value={mvPrompt}
                      onChange={(e) => setMvPrompt(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-[#1C1917]/[0.1] bg-white text-xs leading-relaxed focus:outline-none focus:border-[#135B56] resize-none"
                    />
                  </div>
                </div>
              )}

              {tool === 'packaging' && (
                <div className="space-y-3.5">
                  {artTypoItem && (
                    <div className="p-2 rounded-xl bg-[#E9F3F1]/70 border border-[#135B56]/25 flex items-center gap-2">
                      <img src={artTypoItem.url} alt={artTypoItem.label} className="w-8 h-8 rounded-lg object-cover bg-white shrink-0" />
                      <div className="min-w-0 flex-1 text-[11px] text-[#135B56] truncate">
                        已自动附带艺术字：{artTypoItem.label}
                      </div>
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[#5C5954]">盒型结构</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['天地盖硬盒', '抽屉式礼盒', '翻盖磁吸盒', '手提礼袋套装'] as const).map((box) => (
                        <button
                          key={box}
                          type="button"
                          onClick={() => {
                            setPkgBoxType(box);
                            setPkgPrompt(`沿用「${activeAsset.label}」色卡与核心纹样，高端博物馆文创${box}包装，${pkgCraft}，米白丝绸内衬，棚拍自然光`);
                          }}
                          className={`py-1.5 px-2 rounded-xl border text-[11px] font-medium cursor-pointer ${
                            pkgBoxType === box
                              ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56]'
                              : 'border-[#1C1917]/[0.08] bg-white text-[#5C5954]'
                          }`}
                        >
                          {box}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-[#5C5954]">纸张与工艺</div>
                    <div className="flex flex-wrap gap-1.5">
                      {['特种纸烫金 + 浮雕激凸', '青瓷压纹 + 哑光金线', '宣纸触感 + 镂空开窗'].map((cr) => (
                        <button
                          key={cr}
                          type="button"
                          onClick={() => {
                            setPkgCraft(cr);
                            setPkgPrompt(`沿用「${activeAsset.label}」色卡与核心纹样，高端博物馆文创${pkgBoxType}包装，${cr}，米白丝绸内衬，棚拍自然光`);
                          }}
                          className={`px-2 py-1 rounded-lg border text-[10.5px] cursor-pointer ${
                            pkgCraft === cr
                              ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56] font-medium'
                              : 'border-[#1C1917]/[0.08] bg-white text-[#5C5954]'
                          }`}
                        >
                          {cr}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#5C5954]">包装提示词</label>
                    <textarea
                      rows={3}
                      value={pkgPrompt}
                      onChange={(e) => setPkgPrompt(e.target.value)}
                      className="w-full p-2.5 rounded-xl border border-[#1C1917]/[0.1] bg-white text-xs leading-relaxed focus:outline-none focus:border-[#135B56] resize-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Primary CTA + Honest Key Status + Quick ZIP */}
            <div className="pt-4 border-t border-[#1C1917]/[0.07] space-y-2.5">
              <button
                type="button"
                disabled={isWorking}
                onClick={() => {
                  if (tool === 'lineart') handleExtractLineart();
                  else if (tool === 'inpaint') handleRunInpaint();
                  else if (tool === 'multiview') handleGenerateAction('multiview');
                  else if (tool === 'packaging') handleGenerateAction('packaging');
                  else handleGenerateAction('concept');
                }}
                className="w-full py-3 rounded-xl bg-[#135B56] hover:bg-[#0D4642] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-55 transition-colors shadow-[0_4px_14px_rgba(19,91,86,0.22)]"
              >
                {isWorking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                {isWorking
                  ? '正在生成...'
                  : tool === 'lineart'
                    ? '提取清晰线稿'
                    : tool === 'inpaint'
                      ? '按涂抹区重绘'
                      : tool === 'multiview'
                        ? '基于当前图生成三视图'
                        : tool === 'packaging'
                          ? '基于当前图生成包装'
                          : '生成新方案'}
              </button>

              {!currentEngineHasKey && tool !== 'lineart' && (
                <div className="text-[10.5px] text-[#8C877E] text-center leading-relaxed">
                  当前模型未绑定云端 Key ·{' '}
                  <button
                    type="button"
                    onClick={() => onJumpToModels?.()}
                    className="text-[#135B56] hover:underline cursor-pointer"
                  >
                    去绑定 Key 真实出图
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={isZipping}
                onClick={handleDownloadFullZip}
                className="w-full py-2 rounded-xl border border-[#1C1917]/[0.1] bg-white hover:bg-[#F5F3EE] text-[#4B4843] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
              >
                {isZipping ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5 text-[#135B56]" />}
                {isZipping ? '正在打包交付件...' : '一键打包全套交付件 (.ZIP)'}
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* Slide-Over Drawer: Real Feedback & Project Asset Handoff */}
      <ProjectAssetDrawer
        open={drawerOpen === 'notes'}
        initialTab="notes"
        task={task}
        assets={filmstrip.map((f) => ({
          id: f.id,
          label: f.label,
          tag: f.tag,
          url: f.url,
          isLineart: f.isLineart,
          isTypography: f.isTypography,
        }))}
        revisionNotes={revisionNotes}
        currentUserName={currentUserName}
        onClose={() => setDrawerOpen(null)}
        onHandoff={handleDrawerHandoff}
        onPreviewImage={(src, title) => setLightbox({ src, title })}
        onAddRevisionNote={handleAddRevision}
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
          setTool('inpaint');
          setInpaintPrompt(note.content);
          onNotify(`已将「${note.source}」带入涂抹改图指令`);
        }}
      />

      {/* Slide-Over Drawer: Project Brief, Cultural Context & Physical Sample Records */}
      {drawerOpen === 'brief' && (
        <div
          className="fixed inset-0 z-50 bg-black/20 backdrop-blur-[1px] flex justify-end"
          onClick={() => setDrawerOpen(null)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-[400px] max-w-[92vw] h-full bg-[#FCFBF8] border-l border-[#1C1917]/[0.1] shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#1C1917]/[0.07] bg-white flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold text-[#1A1816]">项目档案与打样留痕</div>
                <div className="text-[11px] text-[#8C877E] mt-0.5">
                  {task.code} · {task.museum} · {assignee.name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3F0E9] text-[#7A756D] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              <div className="space-y-2">
                <div className="font-semibold text-[#1A1816]">文物原型与设计要求</div>
                <div className="p-3 rounded-xl bg-white border border-[#1C1917]/[0.07] space-y-1.5 text-[#4B4843] leading-relaxed">
                  <div><span className="text-[#8C877E]">文物：</span>{task.artifactName}（{task.dynasty}）</div>
                  <div><span className="text-[#8C877E]">品类：</span>{task.category}</div>
                  <div><span className="text-[#8C877E]">材质：</span>{task.materials.join('、')}</div>
                  <div><span className="text-[#8C877E]">工艺与尺寸：</span>{task.constraints}</div>
                </div>
              </div>

              {/* Color Swatches */}
              {task.consistency.colorPalette.length > 0 && (
                <div className="space-y-2">
                  <div className="font-semibold text-[#1A1816]">项目参考色卡</div>
                  <div className="flex flex-wrap gap-2">
                    {task.consistency.colorPalette.map((cp) => (
                      <span
                        key={cp.hex}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-[#1C1917]/[0.08] font-mono text-[11px]"
                      >
                        <span className="w-3.5 h-3.5 rounded-full border border-black/15" style={{ backgroundColor: cp.hex }} />
                        {cp.name} {cp.hex}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Physical Sample Traceability (First / Second Sample) */}
              <div className="space-y-2.5 pt-2 border-t border-[#1C1917]/[0.07]">
                <div className="font-semibold text-[#1A1816]">打样样品留痕（首样 / 二样）</div>
                {(task.sampleRecords || []).map((sr) => (
                  <div key={sr.id} className="p-2.5 rounded-xl bg-white border border-[#1C1917]/[0.07] flex items-start gap-2.5">
                    {sr.photoUrl && (
                      <img
                        src={sr.photoUrl}
                        alt={sr.round}
                        onClick={() => setLightbox({ src: sr.photoUrl!, title: `${sr.round}样品` })}
                        className="w-11 h-11 rounded-lg object-cover border border-black/[0.08] shrink-0 cursor-zoom-in"
                      />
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
                            setTool('inpaint');
                            setInpaintPrompt(`按${sr.round}样品反馈修改：${sr.feedback}`);
                            setDrawerOpen(null);
                            onNotify(`已带入${sr.round}反馈进入涂抹改图`);
                          }}
                          className="text-[10.5px] font-medium text-[#135B56] hover:underline cursor-pointer"
                        >
                          带此反馈回画布改图 →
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
                    <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#1C1917]/[0.1] bg-[#FAF8F4] hover:border-[#135B56] text-[11px] text-[#5C5954] cursor-pointer">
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
                            const up = await api.uploadFile(f);
                            setSamplePhotoUrl(up.url);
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
                      placeholder="录入实样反馈..."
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
                        onNotify(`已登记「${rec.round}」样品留痕`);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#135B56] text-white text-xs font-medium cursor-pointer"
                    >
                      登记
                    </button>
                  </div>
                </div>
              </div>

              {/* Project Completion Toggle */}
              <div className="pt-2 border-t border-[#1C1917]/[0.07] space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    const nextStatus = task.status === 'completed' ? 'in_progress' : 'completed';
                    onUpdateTask({ ...task, status: nextStatus, stage: nextStatus === 'completed' ? 'archive' : task.stage });
                    onNotify(nextStatus === 'completed' ? '项目已标记完成' : '项目已重新设为进行中');
                  }}
                  className="w-full py-2.5 rounded-xl border border-[#135B56]/30 bg-[#E9F3F1] text-[#135B56] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  {task.status === 'completed' ? '项目已完成（点击重新开启）' : '标记本项目定稿完成'}
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Quick Knowledge Base Archive Dialog */}
      {kbDialogOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setKbDialogOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white border border-black/[0.08] shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-[#1A1816]">将当前画布成果存入设计知识库</div>
              <button type="button" onClick={() => setKbDialogOpen(false)} className="text-[#8C877E] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#FAF8F4]">
              <img src={activeAsset.url} alt={activeAsset.label} className="w-12 h-12 rounded-lg object-cover shrink-0" />
              <div className="min-w-0 text-xs">
                <div className="font-semibold text-[#1A1816] truncate">{activeAsset.label}</div>
                <div className="text-[#8C877E] truncate mt-0.5">{task.museum} · {task.category}</div>
              </div>
            </div>
            <div className="space-y-2.5 text-xs">
              <div>
                <label className="block text-[#5C5954] mb-1">案例标题</label>
                <input
                  type="text"
                  value={kbTitle}
                  onChange={(e) => setKbTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#1C1917]/[0.1] focus:outline-none focus:border-[#135B56]"
                />
              </div>
              <div>
                <label className="block text-[#5C5954] mb-1">设计理念 / 经验备注</label>
                <textarea
                  rows={2}
                  value={kbPhilosophy}
                  onChange={(e) => setKbPhilosophy(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-[#1C1917]/[0.1] focus:outline-none focus:border-[#135B56] resize-none"
                />
              </div>
              <div>
                <label className="block text-[#5C5954] mb-1">可见权限</label>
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
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setKbDialogOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-black/[0.1] text-xs text-[#5C5954] cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  onArchiveToKnowledge({
                    id: `kb-${Date.now()}`,
                    type: 'case',
                    title: kbTitle.trim() || activeAsset.label,
                    museum: task.museum,
                    dynasty: task.dynasty,
                    category: task.category,
                    tags: [task.dynasty, activeAsset.tag, task.category.split('/')[0].trim()],
                    image: activeAsset.url,
                    referenceImage: task.artifactImage,
                    prompt: activeAsset.prompt || promptText,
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
                className="px-4 py-2 rounded-xl bg-[#135B56] hover:bg-[#0D4642] text-white text-xs font-medium cursor-pointer"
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
          previewImage={activeAsset.url}
          onClose={() => setExportModal(null)}
          onConfirmExport={onNotify}
        />
      )}

      {lightbox && (
        <ImageLightbox
          src={lightbox.src}
          title={lightbox.title}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
};
