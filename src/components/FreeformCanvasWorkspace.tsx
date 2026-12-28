import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  BookmarkPlus,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Cloud,
  Columns2,
  Copy,
  Dices,
  Download,
  Expand,
  FileText,
  Film,
  GitBranch,
  Grid,
  HelpCircle,
  History,
  ImagePlus,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  Loader2,
  Lock,
  MapPin,
  Maximize2,
  MessageSquareReply,
  Minus,
  MousePointer2,
  Package,
  Palette,
  Paperclip,
  PenTool,
  Pencil,
  Plus,
  Redo2,
  RefreshCw,
  Ruler,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Target,
  Trash2,
  Type,
  Undo2,
  Upload,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { api } from '../api';
import type {
  AIModelConfig,
  CanvasCollaborator,
  ConceptVariant,
  DesignStage,
  DesignTask,
  KnowledgeAsset,
  ModelId,
  PermissionScope,
  PilotDesigner,
  RevisionNote,
  StageRoutingRule,
  UserRole,
} from '../types';
import { WorkbenchModelSwitcher, type ThinkingEffort } from './WorkbenchModelSwitcher';
import { KnowledgePickerDrawer, type KnowledgeImportMode } from './studio/KnowledgePickerDrawer';
import { ImageLightbox } from './ImageLightbox';
import { PatternMockupModal } from './canvas/PatternMockupModal';
import { PointEditModal, type PointEditSubmitPayload } from './canvas/PointEditModal';
import { ReferenceMaterialDrawer, VIEW_ANGLE_LABELS } from './canvas/ReferenceMaterialDrawer';
import { ReviewProofingDrawer } from './canvas/ReviewProofingDrawer';
import {
  CRAFT_MATERIALS,
  SERIES_MATRIX_PRESETS,
  buildInitialCanvasFromTask,
  type ArtifactProposal,
  type CanvasEdge,
  type CanvasNode,
  type CanvasReviewPin,
  type NarrativeCardData,
  type ProofingCardData,
} from './canvas/types';
import { buildZipBlob, triggerBlobDownload, type ZipEntryInput } from '../utils/zipBuilder';
import { exportSelectedImages } from './canvas/exportSelectedImages';

// Code-split heavy professional engines (Fabric.js, Three.js, Vectorizer/ag-psd, Typography, Video) so initial load stays ultra-fast
const CanvaLayoutPanel = lazy(() =>
  import('./studio/CanvaLayoutPanel').then((m) => ({ default: m.CanvaLayoutPanel }))
);
const ArtTypographyPanel = lazy(() =>
  import('./studio/ArtTypographyPanel').then((m) => ({ default: m.ArtTypographyPanel }))
);
const Jewelry3DPreviewPanel = lazy(() =>
  import('./studio/Jewelry3DPreviewPanel').then((m) => ({ default: m.Jewelry3DPreviewPanel }))
);
const ProductVideoPanel = lazy(() =>
  import('./studio/ProductVideoPanel').then((m) => ({ default: m.ProductVideoPanel }))
);
const LineartExportModal = lazy(() =>
  import('./canvas/LineartExportModal').then((m) => ({ default: m.LineartExportModal }))
);
const DimensionProofingModal = lazy(() =>
  import('./canvas/DimensionProofingModal').then((m) => ({ default: m.DimensionProofingModal }))
);

interface FreeformCanvasWorkspaceProps {
  task: DesignTask;
  tasks: DesignTask[];
  isQuickMode: boolean;
  initialStage: DesignStage;
  initialTool?: string;
  externalOpenToolRequest?: { kind: 'canva'; nonce: number } | null;
  onClearExternalToolRequest?: () => void;
  models: AIModelConfig[];
  routingRules: StageRoutingRule[];
  assignee: PilotDesigner;
  designers?: PilotDesigner[];
  currentUserId?: string;
  currentUserName: string;
  currentUserRole?: UserRole;
  existingKnowledge?: KnowledgeAsset[];
  reusedPromptBanner: {
    title: string;
    prompt: string;
    modelId?: ModelId;
    image?: string;
    referenceImage?: string;
    museum?: string;
    category?: string;
    tags?: string[];
  } | null;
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

type OpenMenu = 'none' | 'pattern' | 'material' | 'scene_land' | 'tidy' | 'exportSelected';
type TidyLayoutMode = 'stage' | 'author' | 'tree' | 'grid';
type CanvasStageKey = '01_source' | '02_lineart' | '03_concept' | '04_views' | '05_proofing';

const AUTHOR_ZONE_PALETTE = [
  { bg: 'rgba(233, 243, 241, 0.72)', border: 'rgba(19, 91, 86, 0.24)', accent: '#0D5C54' },
  { bg: 'rgba(238, 244, 255, 0.74)', border: 'rgba(37, 99, 235, 0.22)', accent: '#2563EB' },
  { bg: 'rgba(245, 240, 255, 0.74)', border: 'rgba(124, 58, 237, 0.22)', accent: '#7C3AED' },
  { bg: 'rgba(255, 247, 237, 0.74)', border: 'rgba(217, 119, 6, 0.24)', accent: '#D97706' },
  { bg: 'rgba(253, 242, 248, 0.74)', border: 'rgba(219, 39, 119, 0.22)', accent: '#DB2777' },
];

function getAuthorZoneStyle(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return AUTHOR_ZONE_PALETTE[h % AUTHOR_ZONE_PALETTE.length];
}

const CANVAS_STAGE_DEFS: {
  key: CanvasStageKey;
  label: string;
  bg: string;
  border: string;
  accent: string;
}[] = [
  { key: '01_source', label: '01 文物与基因', bg: 'rgba(244, 240, 232, 0.72)', border: 'rgba(138, 121, 93, 0.22)', accent: '#6B5B45' },
  { key: '02_lineart', label: '02 线稿与纹样', bg: 'rgba(238, 242, 246, 0.72)', border: 'rgba(71, 85, 105, 0.2)', accent: '#334155' },
  { key: '03_concept', label: '03 创意与方案', bg: 'rgba(233, 243, 241, 0.68)', border: 'rgba(19, 91, 86, 0.22)', accent: '#135B56' },
  { key: '04_views', label: '04 三视图与展陈', bg: 'rgba(251, 245, 232, 0.72)', border: 'rgba(181, 142, 73, 0.25)', accent: '#9A6E26' },
  { key: '05_proofing', label: '05 打样与提案', bg: 'rgba(239, 239, 248, 0.72)', border: 'rgba(91, 82, 163, 0.2)', accent: '#4C4391' },
];

function resolveNodeStageKey(
  n: Pick<CanvasNode, 'type' | 'role' | 'badge' | 'title' | 'customStage'>
): CanvasStageKey {
  if (n.customStage) return n.customStage;
  const badge = n.badge || '';
  const title = n.title || '';
  if (n.type === 'artifact' || n.type === 'dna' || n.role === 'reference' || badge === '上传参考' || badge === '本地拖入' || title.startsWith('上传参考')) {
    return '01_source';
  }
  if (n.role === 'lineart' || n.role === 'pattern' || /线稿|纹样|样机/.test(badge)) {
    return '02_lineart';
  }
  if (n.type === 'proofing' || n.type === 'narrative' || n.role === 'sample' || /打样图|工艺单|文化叙事|实物样/.test(badge) || /工程打样图/.test(title)) {
    return '05_proofing';
  }
  if (
    n.role === 'multiview' ||
    n.role === 'exploded' ||
    n.role === 'packaging' ||
    n.role === 'scene' ||
    /multiview|三视图|拆分|爆炸|礼盒|展陈|实拍/i.test(badge) ||
    /三视图/.test(title)
  ) {
    return '04_views';
  }
  return '03_concept';
}

export const FreeformCanvasWorkspace: React.FC<FreeformCanvasWorkspaceProps> = ({
  task,
  tasks,
  isQuickMode,
  initialStage,
  initialTool,
  externalOpenToolRequest,
  onClearExternalToolRequest,
  models,
  routingRules,
  assignee,
  designers = [],
  currentUserId,
  currentUserName,
  currentUserRole,
  existingKnowledge = [],
  reusedPromptBanner,
  onClearReusedBanner,
  onBackToHub,
  onUpdateTask,
  onArchiveQuickToProject,
  onArchiveToKnowledge,
  onJumpToKnowledge,
  onJumpToModels,
  onAiCallCompleted,
  onNotify,
}) => {
  const storageKey = `boyun_freeform_canvas_v1_${task.id}`;

  // ==================== PERSISTED FREEFORM CANVAS STATE (MERGES NEW SQLITE ASSETS CLEANLY!) ====================
  const initialGraph = useMemo(() => {
    const freshFromTask = buildInitialCanvasFromTask(task);
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.nodes) && parsed.nodes.length > 0) {
          const cachedNodes = parsed.nodes.map((n: CanvasNode & { priceTier?: string }) => {
            const cleaned: CanvasNode = { ...n, loading: false };
            delete (cleaned as { priceTier?: string }).priceTier;
            if (cleaned.dna?.proposals) {
              cleaned.dna = {
                ...cleaned.dna,
                proposals: cleaned.dna.proposals.map((p) => {
                  const cp = { ...p };
                  delete (cp as { priceTier?: string }).priceTier;
                  if (cp.hook) {
                    cp.hook = cp.hook
                      .replace(/打造高客单礼赠主打款/g, '适合旗舰礼赠主打款')
                      .replace(/且单价亲民/g, '且轻巧精致');
                  }
                  return cp;
                }),
              };
            }
            return cleaned;
          }) as CanvasNode[];
          const cachedEdges = (Array.isArray(parsed.edges) ? parsed.edges : []) as CanvasEdge[];
          const seenUrls = new Set(cachedNodes.map((n) => n.imageUrl).filter(Boolean));
          const extraNodes: CanvasNode[] = [];
          const extraEdges: CanvasEdge[] = [];
          const maxRight = Math.max(760, ...cachedNodes.map((n) => n.x + n.width));
          let extraIdx = 0;
          for (const fn of freshFromTask.nodes) {
            if (fn.imageUrl && !seenUrls.has(fn.imageUrl)) {
              seenUrls.add(fn.imageUrl);
              extraNodes.push({ ...fn, x: maxRight + 64, y: 80 + extraIdx * 400 });
              const matchedEdge = freshFromTask.edges.find((e) => e.to === fn.id);
              if (matchedEdge && cachedNodes.some((cn) => cn.id === matchedEdge.from)) {
                extraEdges.push(matchedEdge);
              }
              extraIdx++;
            }
          }
          return {
            nodes: [...cachedNodes, ...extraNodes],
            edges: [...cachedEdges, ...extraEdges],
          };
        }
      }
    } catch {
      // fallback to task hydration
    }
    return freshFromTask;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  const [nodes, setNodes] = useState<CanvasNode[]>(initialGraph.nodes);
  const [edges, setEdges] = useState<CanvasEdge[]>(initialGraph.edges);
  const nodesRef = useRef<CanvasNode[]>(nodes);
  nodesRef.current = nodes;
  const edgesRef = useRef<CanvasEdge[]>(edges);
  edgesRef.current = edges;
  const taskRef = useRef<DesignTask>(task);
  taskRef.current = task;
  const isMountedRef = useRef<boolean>(true);
  const deletedNodeIdsRef = useRef<Set<string>>(new Set());
  const tombstonesRef = useRef<Record<string, number>>({});
  const nodeVersionsRef = useRef<Map<string, { sig: string; updatedAt: number; updatedBy?: string }>>(new Map());
  const [onlineCollaborators, setOnlineCollaborators] = useState<CanvasCollaborator[]>([]);
  const [showCollabCursors, setShowCollabCursors] = useState<boolean>(true);
  const [followingUserId, setFollowingUserId] = useState<string | null>(null);
  /** Multi-person canvas anti-chaos focus filter: 'all' | 'mine' | 'public' | <authorName> */
  const [authorFilter, setAuthorFilter] = useState<string>('all');
  const lastCursorSendRef = useRef<{ ts: number; x: number; y: number; activity: string; nodeId: string }>({
    ts: 0,
    x: NaN,
    y: NaN,
    activity: 'idle',
    nodeId: '',
  });
  const dragDepthRef = useRef<number>(0);

  const computeNodeSignature = (n: CanvasNode) =>
    JSON.stringify({
      t: n.type,
      r: n.role,
      ti: n.title,
      b: n.badge,
      x: Math.round(n.x),
      y: Math.round(n.y),
      w: Math.round(n.width),
      img: n.imageUrl || '',
      svg: n.svgUrl || '',
      p: n.prompt || '',
      m: Boolean(n.isMaster),
      fa: Boolean(n.isFinalApproved),
      pz: Boolean(n.inPublicZone),
      cs: n.customStage || '',
      pins: n.pins || [],
      dna: n.dna || null,
      nar: n.narrative || null,
      prf: n.proofing || null,
    });

  const recordNodeVersionsFromRemote = useCallback((list: CanvasNode[], fallbackTs: number) => {
    const map = nodeVersionsRef.current;
    for (const n of list) {
      if (!n?.id || n.loading) continue;
      map.set(n.id, {
        sig: computeNodeSignature(n),
        updatedAt: Number(n.updatedAt || fallbackTs || Date.now()),
        updatedBy: n.updatedBy,
      });
    }
  }, []);

  const markNodesDeleted = useCallback((ids: Iterable<string>) => {
    const now = Date.now();
    for (const id of ids) {
      if (!id) continue;
      deletedNodeIdsRef.current.add(id);
      tombstonesRef.current[id] = now;
    }
  }, []);

  // Multi-assignee team & Supervisor / Reviewer read-only review protection
  const taskAssigneeIds = useMemo(
    () =>
      Array.from(
        new Set(
          (Array.isArray(task.assigneeIds) && task.assigneeIds.length > 0
            ? task.assigneeIds
            : [task.assigneeId]
          ).filter(Boolean)
        )
      ),
    [task.assigneeId, task.assigneeIds]
  );
  const taskCollaborators = useMemo(
    () =>
      taskAssigneeIds
        .map((id) => designers.find((d) => d.id === id))
        .filter((d): d is PilotDesigner => Boolean(d)),
    [taskAssigneeIds, designers]
  );
  const otherOnlineCollaborators = useMemo(
    () => onlineCollaborators.filter((c) => c.userId !== currentUserId),
    [onlineCollaborators, currentUserId]
  );
  const isStrictReviewer = currentUserRole === 'reviewer';
  const isGroupOrPublicViewer =
    currentUserRole === 'designer' &&
    !isQuickMode &&
    Boolean(currentUserId && !taskAssigneeIds.includes(currentUserId));
  const isReviewingOthers =
    isStrictReviewer ||
    isGroupOrPublicViewer ||
    (currentUserRole === 'lead' && !isQuickMode && Boolean(currentUserId && !taskAssigneeIds.includes(currentUserId)));
  const [reviewOnlyMode, setReviewOnlyMode] = useState<boolean>(isReviewingOthers);
  useEffect(() => {
    setReviewOnlyMode(isStrictReviewer || isGroupOrPublicViewer || isReviewingOthers);
  }, [task.id, isStrictReviewer, isGroupOrPublicViewer, isReviewingOthers]);

  // 40-Step Canvas Undo / Redo History Stack (Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y)
  type CanvasHistoryEntry = { label: string; nodes: CanvasNode[]; edges: CanvasEdge[] };
  const undoStackRef = useRef<CanvasHistoryEntry[]>([]);
  const redoStackRef = useRef<CanvasHistoryEntry[]>([]);
  const [historyMeta, setHistoryMeta] = useState<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });

  const cloneGraphForHistory = (ns: CanvasNode[], es: CanvasEdge[]) => ({
    nodes: JSON.parse(
      JSON.stringify(ns.map((n) => ({ ...n, loading: false, loadingText: undefined })))
    ) as CanvasNode[],
    edges: JSON.parse(JSON.stringify(es)) as CanvasEdge[],
  });

  const syncHistoryMeta = useCallback(() => {
    setHistoryMeta({
      canUndo: undoStackRef.current.length > 0,
      canRedo: redoStackRef.current.length > 0,
    });
  }, []);

  const pushUndoSnapshot = useCallback(
    (label: string, overrideNodes?: CanvasNode[], overrideEdges?: CanvasEdge[]) => {
      const snap = cloneGraphForHistory(
        overrideNodes || nodesRef.current,
        overrideEdges || edgesRef.current
      );
      undoStackRef.current = [...undoStackRef.current.slice(-39), { label, ...snap }];
      redoStackRef.current = [];
      syncHistoryMeta();
    },
    [syncHistoryMeta]
  );

  const handleUndo = useCallback(() => {
    if (reviewOnlyMode) {
      onNotify('当前为只读审阅模式，无法撤销画布改动');
      return;
    }
    const prevEntry = undoStackRef.current.pop();
    if (!prevEntry) return;
    const currentSnap = cloneGraphForHistory(nodesRef.current, edgesRef.current);
    redoStackRef.current = [...redoStackRef.current.slice(-39), { label: prevEntry.label, ...currentSnap }];
    // If undo restores previously deleted cards, clear their tombstones so cloud sync keeps them
    for (const n of prevEntry.nodes) {
      deletedNodeIdsRef.current.delete(n.id);
      delete tombstonesRef.current[n.id];
    }
    nodesRef.current = prevEntry.nodes;
    edgesRef.current = prevEntry.edges;
    setNodes(prevEntry.nodes);
    setEdges(prevEntry.edges);
    syncHistoryMeta();
    onNotify(`已回退上一步（撤销：${prevEntry.label}）`);
  }, [reviewOnlyMode, syncHistoryMeta, onNotify]);

  const handleRedo = useCallback(() => {
    if (reviewOnlyMode) return;
    const nextEntry = redoStackRef.current.pop();
    if (!nextEntry) return;
    const currentSnap = cloneGraphForHistory(nodesRef.current, edgesRef.current);
    undoStackRef.current = [...undoStackRef.current.slice(-39), { label: nextEntry.label, ...currentSnap }];
    nodesRef.current = nextEntry.nodes;
    edgesRef.current = nextEntry.edges;
    setNodes(nextEntry.nodes);
    setEdges(nextEntry.edges);
    syncHistoryMeta();
    onNotify(`已重做（${nextEntry.label}）`);
  }, [reviewOnlyMode, syncHistoryMeta, onNotify]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const master = initialGraph.nodes.find((n) => n.isMaster);
    return [master?.id || initialGraph.nodes[0]?.id || ''].filter(Boolean);
  });
  const selectedIdsRef = useRef<string[]>(selectedIds);
  selectedIdsRef.current = selectedIds;

  // Infinite Canvas Viewport (pan + zoom) with refs for silky 60fps window-level drag & cursor-centered wheel zoom
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 40, y: 24 });
  const [zoom, setZoom] = useState<number>(0.82);
  const [isDraggingCanvas, setIsDraggingCanvas] = useState<boolean>(false);
  const panRef = useRef(pan);
  const zoomRef = useRef(zoom);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const worldLayerRef = useRef<HTMLDivElement | null>(null);
  const edgeSvgRef = useRef<SVGSVGElement | null>(null);
  const dragRafRef = useRef<number | null>(null);
  const pendingDragActionRef = useRef<(() => void) | null>(null);
  const panDragRef = useRef<{ startX: number; startY: number; origPanX: number; origPanY: number; moved?: boolean } | null>(null);
  const nodeDragRef = useRef<{
    items: { id: string; origX: number; origY: number; el: HTMLElement | null }[];
    startClientX: number;
    startClientY: number;
    lastDx: number;
    lastDy: number;
    moved: boolean;
    beforeNodes: CanvasNode[];
    beforeEdges: CanvasEdge[];
  } | null>(null);
  if (!panDragRef.current) panRef.current = pan;
  zoomRef.current = zoom;
  const suppressNextCardClickRef = useRef<boolean>(false);

  // Model selector state (persisted manual lock)
  const savedManualPref = (() => {
    try {
      const raw = localStorage.getItem('boyun_manual_model_pref');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();
  const [thinkingEffort, setThinkingEffort] = useState<ThinkingEffort>(savedManualPref?.effort || 'High');
  const [autoRouteEnabled, setAutoRouteEnabled] = useState<boolean>(!savedManualPref);
  const [selectedModelId, setSelectedModelId] = useState<ModelId>(() => {
    const isReady = (m?: AIModelConfig) =>
      Boolean(m && m.enabled && (m.apiConfig?.apiKey || m.apiConfig?.personalApiKey));
    if (savedManualPref?.providerId) {
      const savedM = models.find((m) => m.id === savedManualPref.providerId);
      if (isReady(savedM) || (savedM?.enabled && !models.some(isReady))) {
        return savedManualPref.providerId as ModelId;
      }
    }
    const rule = routingRules.find((r) => r.id === initialStage);
    const ruleModel = rule ? models.find((m) => m.id === rule.primaryModelId) : undefined;
    if (isReady(ruleModel)) return ruleModel!.id;
    const anyReady =
      models.find((m) => m.id === 'chatgpt' && isReady(m)) || models.find(isReady);
    if (anyReady) return anyReady.id;
    return rule?.primaryModelId || models.find((m) => m.enabled)?.id || 'chatgpt';
  });
  const [selectedSubModelName, setSelectedSubModelName] = useState<string>(savedManualPref?.modelVersion || '');

  // Command dock & menus
  const [commandInput, setCommandInput] = useState('');
  const [isCommandRunning, setIsCommandRunning] = useState(false);
  const [openMenu, setOpenMenu] = useState<OpenMenu>('none');
  const [pickedMaterials, setPickedMaterials] = useState<string[]>(['celadon', 'gilded_bronze', 'cloisonne']);
  const [analyzingDna, setAnalyzingDna] = useState(false);
  const [pinMode, setPinMode] = useState(false);
  const [pinStage, setPinStage] = useState<CanvasReviewPin['stage']>('公司初审');
  const [activePinPopover, setActivePinPopover] = useState<{ nodeId: string; pin: CanvasReviewPin } | null>(null);
  const [pendingPinDraft, setPendingPinDraft] = useState<{
    nodeId: string;
    xPct: number;
    yPct: number;
    content: string;
    dueAt?: string;
    priority?: '高' | '普通';
  } | null>(null);
  const [pinReplyText, setPinReplyText] = useState('');
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedbackCategory, setFeedbackCategory] = useState('已完成改稿，请主管复核');
  const [feedbackContent, setFeedbackContent] = useState('');
  const [feedbackDueAt, setFeedbackDueAt] = useState('');
  const [sendingFeedback, setSendingFeedback] = useState(false);

  // Modals & drawers
  const [showKnowledgeDrawer, setShowKnowledgeDrawer] = useState(false);
  const [showRefMaterialDrawer, setShowRefMaterialDrawer] = useState(false);
  const [showReviewProofingDrawer, setShowReviewProofingDrawer] = useState(false);
  const [showSnapshotsDrawer, setShowSnapshotsDrawer] = useState(false);
  const inFlightActionKeysRef = useRef<Set<string>>(new Set());
  const [snapshots, setSnapshots] = useState<
    { id: number; operatorName: string; actionLabel: string; rev: number; hasCanvasGraph?: boolean; createdAt: string }[]
  >([]);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [multiCompareNodes, setMultiCompareNodes] = useState<CanvasNode[] | null>(null);
  const [showFeatureProfileModal, setShowFeatureProfileModal] = useState(false);
  const [customMotifInput, setCustomMotifInput] = useState('');
  const [customColorInput, setCustomColorInput] = useState('');
  const [retryReasonsByNode, setRetryReasonsByNode] = useState<Record<string, string[]>>({});
  const [brokenImgNodes, setBrokenImgNodes] = useState<Record<string, boolean>>({});
  const autoFittedTaskRef = useRef<string>('');
  const loadingNodeCount = useMemo(() => nodes.filter((n) => n.loading).length, [nodes]);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(null);
  const [compareModalPair, setCompareModalPair] = useState<{ left: CanvasNode; right: CanvasNode } | null>(null);
  const [compareSlider, setCompareSlider] = useState(50);
  const [patternModalNode, setPatternModalNode] = useState<CanvasNode | null>(null);
  const [pointEditModal, setPointEditModal] = useState<{ node: CanvasNode; initialPrompt?: string } | null>(null);
  const [lineartModalNode, setLineartModalNode] = useState<CanvasNode | null>(null);
  const [dimensionModalNode, setDimensionModalNode] = useState<CanvasNode | null>(null);
  const [layoutModalNode, setLayoutModalNode] = useState<CanvasNode | null>(null);
  const [studioModal, setStudioModal] = useState<'none' | 'typography' | '3d' | 'video'>('none');
  const [edgeMode, setEdgeMode] = useState<'focus' | 'all' | 'hidden'>(() => {
    try {
      const saved = localStorage.getItem('boyun_canvas_edge_mode');
      if (saved === 'focus' || saved === 'all' || saved === 'hidden') return saved;
    } catch {
      // ignore
    }
    return 'focus';
  });
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [stageSections, setStageSections] = useState<
    { id: string; label: string; count: number; x: number; y: number; w: number; h: number; bg: string; border: string; accent: string }[]
  >(() => {
    try {
      const raw = localStorage.getItem(`${storageKey}__sections`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const stageSectionsRef = useRef(stageSections);
  stageSectionsRef.current = stageSections;

  // Debounced persist of stage swimlane sections (avoids blocking drag/resize frames with sync localStorage I/O)
  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        if (stageSections.length > 0) {
          localStorage.setItem(`${storageKey}__sections`, JSON.stringify(stageSections));
        } else {
          localStorage.removeItem(`${storageKey}__sections`);
        }
      } catch {
        // ignore
      }
    }, 350);
    return () => window.clearTimeout(t);
  }, [stageSections, storageKey]);
  const [inspectNodeDraft, setInspectNodeDraft] = useState<{
    node: CanvasNode;
    title: string;
    prompt: string;
    negativePrompt: string;
    seed: string;
  } | null>(null);
  const [cloudSyncState, setCloudSyncState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [cloudHydrateTick, setCloudHydrateTick] = useState(0);
  const localSavedAtRef = useRef<number>(0);
  const cloudHydratedTaskRef = useRef<string>('');
  const skipNextCloudSaveRef = useRef<boolean>(false);
  const lastSyncedPinsSigRef = useRef<string>('');
  const [marqueeBox, setMarqueeBox] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const marqueeRef = useRef<{ startX: number; startY: number; curX: number; curY: number } | null>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [exportingSelection, setExportingSelection] = useState(false);
  const [packingZip, setPackingZip] = useState(false);
  const [archiveDraft, setArchiveDraft] = useState<{
    node: CanvasNode;
    title: string;
    scope: PermissionScope;
    designPhilosophy: string;
    applicableScene: string;
    tags: string;
  } | null>(null);
  const [restrictedGuardModal, setRestrictedGuardModal] = useState<{
    actionLabel: string;
    onConfirm: () => void;
  } | null>(null);
  const restrictedAckRef = useRef<boolean>(false);
  const consumedInitialToolRef = useRef<string | undefined>(undefined);
  const [showQuickArchiveModal, setShowQuickArchiveModal] = useState(false);
  const [quickArchiveTargetId, setQuickArchiveTargetId] = useState<string>(tasks[0]?.id || '');
  const [isDragOverFile, setIsDragOverFile] = useState(false);

  // Interactive Beginner Workflow Guide (auto-advances as designer completes steps; dismissible with × or 不再提示)
  const [guideVisible, setGuideVisible] = useState<boolean>(() => {
    try {
      return localStorage.getItem('boyun_canvas_guide_dismissed') !== '1';
    } catch {
      return true;
    }
  });
  const [guideManualStep, setGuideManualStep] = useState<number | null>(null);
  const commandInputRef = useRef<HTMLInputElement | null>(null);

  // Sync per-task restricted outbound confirmation from sessionStorage
  useEffect(() => {
    try {
      restrictedAckRef.current = sessionStorage.getItem(`boyun_restricted_ack_${task.id}`) === '1';
    } catch {
      restrictedAckRef.current = false;
    }
  }, [task.id]);

  // Honor quick-entry tool launch from Workbench Hub (艺术字 / 3D / 短视频 / 线稿 / 局部改图)
  useEffect(() => {
    if (!initialTool || consumedInitialToolRef.current === `${task.id}:${initialTool}`) return;
    consumedInitialToolRef.current = `${task.id}:${initialTool}`;
    if (initialTool === 'typography') {
      setStudioModal('typography');
    } else if (initialTool === '3d') {
      setStudioModal('3d');
    } else if (initialTool === 'video') {
      setStudioModal('video');
    } else if (initialTool === 'lineart') {
      const target = nodesRef.current.find((n) => n.role === 'lineart' && n.imageUrl) || nodesRef.current.find((n) => n.imageUrl);
      if (target) setLineartModalNode(target);
      else onNotify('已进入线稿工坊：请先拖入或上传文物图/手绘线稿，再点「纹样 / 线稿」处理');
    } else if (initialTool === 'lighting') {
      onNotify('已进入多图融图画布：拖入或上传 2 张参考图后按住 Shift 多选，点击「跨图混搭融图」即可');
    } else if (initialTool === 'inpaint') {
      const target = nodesRef.current.find((n) => n.isMaster && n.imageUrl) || nodesRef.current.find((n) => n.imageUrl);
      if (target) setPointEditModal({ node: target });
      else onNotify('已进入局部改图：请先拖入或上传图片，双击图片即可「指哪改哪」');
    }
  }, [initialTool, task.id]);

  // Outbound safety guard for museum-authorized restricted projects (馆方项目授权防泄密提醒)
  const ensureOutboundAllowed = useCallback(
    (actionLabel: string, proceed: () => void): boolean => {
      if (taskRef.current.authScope !== 'project_only' || restrictedAckRef.current) {
        return true;
      }
      setRestrictedGuardModal({
        actionLabel,
        onConfirm: () => {
          restrictedAckRef.current = true;
          try {
            sessionStorage.setItem(`boyun_restricted_ack_${taskRef.current.id}`, '1');
          } catch {
            // ignore
          }
          setRestrictedGuardModal(null);
          proceed();
        },
      });
      return false;
    },
    []
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sampleUploadInputRef = useRef<HTMLInputElement | null>(null);
  const sampleTargetNodeRef = useRef<CanvasNode | null>(null);

  // Debounced auto-persist canvas state per project (350ms debounce prevents sync disk-write stutter during drag!)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const safeUrl = (u?: string) => (u && u.startsWith('data:') && u.length > 150000 ? '' : u);
        const cleanNodes = nodes.map((n) => ({
          ...n,
          imageUrl: safeUrl(n.imageUrl),
          svgUrl: safeUrl(n.svgUrl),
          beforeUrl: safeUrl(n.beforeUrl),
          loading: false,
          loadingText: undefined,
        }));
        const nowTs = Date.now();
        localStorage.setItem(storageKey, JSON.stringify({ nodes: cleanNodes, edges, savedAt: nowTs }));
        if (cloudHydratedTaskRef.current === taskRef.current.id) {
          localSavedAtRef.current = nowTs;
        }
      } catch {
        // ignore storage quota
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [nodes, edges, storageKey]);

  // Cross-device SQLite canvas graph hydration (pull newer server layout/cards when opening a project)
  useEffect(() => {
    if (isQuickMode || !task.id) {
      cloudHydratedTaskRef.current = '';
      setCloudSyncState('idle');
      return;
    }
    let cancelled = false;
    cloudHydratedTaskRef.current = '';
    let localTs = 0;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.savedAt === 'number') localTs = parsed.savedAt;
      }
    } catch {
      localTs = 0;
    }
    localSavedAtRef.current = localTs;
    const calcPinsSig = (list: CanvasNode[]) =>
      list
        .map((n) => `${n.id}:${(n.pins || []).map((p) => `${p.id}:${p.resolved ? 1 : 0}:${p.content}`).join(',')}`)
        .join('|');
    lastSyncedPinsSigRef.current = calcPinsSig(nodesRef.current);

    void api
      .getTaskCanvas(task.id, { activeNodeId: selectedIdsRef.current[0] || '' })
      .then((res) => {
        if (cancelled) return;
        if (Array.isArray(res.collaborators)) {
          setOnlineCollaborators(res.collaborators);
        }
        const serverNodes = Array.isArray(res.graph?.nodes) ? (res.graph!.nodes as CanvasNode[]) : [];
        const serverEdges = Array.isArray(res.graph?.edges) ? (res.graph!.edges as CanvasEdge[]) : [];
        const serverSections = Array.isArray(res.graph?.stageSections)
          ? (res.graph!.stageSections as typeof stageSections)
          : null;
        if (serverNodes.length > 0 && res.updatedAt > localTs) {
          const cleanedNodes = serverNodes.map((n) => ({ ...n, loading: false, loadingText: undefined }));
          const freshFromTask = buildInitialCanvasFromTask(taskRef.current);
          const seenUrls = new Set(cleanedNodes.map((n) => n.imageUrl).filter(Boolean));
          const extraNodes: CanvasNode[] = [];
          const extraEdges: CanvasEdge[] = [];
          const maxRight = Math.max(760, ...cleanedNodes.map((n) => n.x + n.width));
          let extraIdx = 0;
          for (const fn of freshFromTask.nodes) {
            if (fn.imageUrl && !seenUrls.has(fn.imageUrl)) {
              seenUrls.add(fn.imageUrl);
              extraNodes.push({ ...fn, x: maxRight + 64, y: 80 + extraIdx * 400 });
              const matchedEdge = freshFromTask.edges.find((e) => e.to === fn.id);
              if (matchedEdge && cleanedNodes.some((cn) => cn.id === matchedEdge.from)) {
                extraEdges.push(matchedEdge);
              }
              extraIdx++;
            }
          }
          const mergedNodes = [...cleanedNodes, ...extraNodes];
          const mergedEdges = [...serverEdges, ...extraEdges];
          skipNextCloudSaveRef.current = extraNodes.length === 0;
          localSavedAtRef.current = res.updatedAt;
          lastSyncedPinsSigRef.current = calcPinsSig(mergedNodes);
          recordNodeVersionsFromRemote(cleanedNodes, res.updatedAt);
          nodesRef.current = mergedNodes;
          setNodes(mergedNodes);
          setEdges(mergedEdges);
          if (serverSections) setStageSections(serverSections);
          try {
            localStorage.setItem(
              storageKey,
              JSON.stringify({ nodes: mergedNodes, edges: mergedEdges, savedAt: res.updatedAt })
            );
            if (serverSections && serverSections.length > 0) {
              localStorage.setItem(`${storageKey}__sections`, JSON.stringify(serverSections));
            }
          } catch {
            // ignore
          }
          setCloudSyncState('saved');
        } else if (res.updatedAt > 0 && res.updatedAt >= localTs) {
          skipNextCloudSaveRef.current = true;
          localSavedAtRef.current = res.updatedAt;
          recordNodeVersionsFromRemote(nodesRef.current, res.updatedAt);
          setCloudSyncState('saved');
        } else {
          recordNodeVersionsFromRemote(nodesRef.current, localTs || Date.now());
          skipNextCloudSaveRef.current = false;
        }
        cloudHydratedTaskRef.current = task.id;
        setCloudHydrateTick((t) => t + 1);
      })
      .catch(() => {
        if (cancelled) return;
        cloudHydratedTaskRef.current = task.id;
        setCloudSyncState('idle');
      });

    return () => {
      cancelled = true;
    };
  }, [task.id, isQuickMode, storageKey, recordNodeVersionsFromRemote]);

  // Real-time Multi-Designer Same-Canvas Live Sync: SSE (instant cursors + graph updates) + 3s fallback poll
  useEffect(() => {
    if (isQuickMode || !task.id || cloudHydratedTaskRef.current !== task.id) return;
    let active = true;
    const pullRemoteCanvas = () => {
      if (!active || document.visibilityState !== 'visible') return;
      void api
        .getTaskCanvas(task.id, {
          since: localSavedAtRef.current,
          activeNodeId: selectedIdsRef.current[0] || '',
        })
        .then((res) => {
          if (!active) return;
          if (Array.isArray(res.collaborators)) {
            setOnlineCollaborators(res.collaborators);
          }
          if (
            res.unchanged ||
            !res.graph ||
            !Array.isArray(res.graph.nodes) ||
            res.updatedAt <= localSavedAtRef.current
          ) {
            return;
          }
          // Avoid disrupting active local drag; next tick will reconcile smoothly
          if (nodeDragRef.current || panDragRef.current) return;

          const remoteNodes = (res.graph.nodes as CanvasNode[]).map((n) => ({
            ...n,
            loading: false,
            loadingText: undefined,
          }));
          const remoteEdges = Array.isArray(res.graph.edges) ? (res.graph.edges as CanvasEdge[]) : [];
          const remoteSections = Array.isArray(res.graph.stageSections)
            ? (res.graph.stageSections as typeof stageSections)
            : null;
          const remoteIdSet = new Set(remoteNodes.map((n) => n.id));
          // Preserve any in-flight local loading placeholder cards
          const localInFlight = nodesRef.current.filter((n) => n.loading && !remoteIdSet.has(n.id));
          const reconciledNodes = [...remoteNodes, ...localInFlight];

          recordNodeVersionsFromRemote(remoteNodes, res.updatedAt);
          skipNextCloudSaveRef.current = true;
          localSavedAtRef.current = res.updatedAt;
          lastSyncedPinsSigRef.current = reconciledNodes
            .map((n) => `${n.id}:${(n.pins || []).map((p) => `${p.id}:${p.resolved ? 1 : 0}:${p.content}`).join(',')}`)
            .join('|');
          nodesRef.current = reconciledNodes;
          edgesRef.current = remoteEdges;
          setNodes(reconciledNodes);
          setEdges(remoteEdges);
          if (remoteSections) setStageSections(remoteSections);
          setCloudSyncState('saved');
          try {
            localStorage.setItem(
              storageKey,
              JSON.stringify({ nodes: remoteNodes, edges: remoteEdges, savedAt: res.updatedAt })
            );
          } catch {
            // ignore
          }
          if (res.updatedBy && res.updatedBy !== currentUserName) {
            onNotify(`协作者「${res.updatedBy}」更新了画布，已自动同步`);
          }
        })
        .catch(() => {
          // silent transient network hiccup; retries on next tick
        });
    };

    let es: EventSource | null = null;
    try {
      es = new EventSource(api.getCanvasStreamUrl(task.id), { withCredentials: true });
      es.addEventListener('presence', (ev) => {
        if (!active) return;
        try {
          const data = JSON.parse((ev as MessageEvent).data);
          if (Array.isArray(data?.collaborators)) {
            setOnlineCollaborators(data.collaborators);
          }
        } catch {
          // ignore malformed event
        }
      });
      es.addEventListener('canvas_updated', () => {
        if (!active) return;
        pullRemoteCanvas();
      });
    } catch {
      // Fallback polling below handles environments without EventSource
    }

    const handleBeforeUnload = () => {
      void api.leaveCanvasPresence(task.id).catch(() => {});
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    const timer = window.setInterval(pullRemoteCanvas, 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      es?.close();
      void api.leaveCanvasPresence(task.id).catch(() => {});
    };
  }, [task.id, isQuickMode, cloudHydrateTick, storageKey, currentUserName, onNotify, recordNodeVersionsFromRemote]);

  // Immediately broadcast active selected card changes so teammates see selection highlight at once
  useEffect(() => {
    if (isQuickMode || !task.id || cloudHydratedTaskRef.current !== task.id) return;
    const nodeId = selectedIds[0] || '';
    if (lastCursorSendRef.current.nodeId === nodeId) return;
    lastCursorSendRef.current.nodeId = nodeId;
    void api.updateCanvasPresence(task.id, { activeNodeId: nodeId }).catch(() => {});
  }, [selectedIds, task.id, isQuickMode, cloudHydrateTick]);

  // Follow Mode (即时设计 / Figma style): smoothly pan viewport to followed collaborator's cursor or active card
  const focusOnCollaborator = useCallback((collab: CanvasCollaborator) => {
    const vp = viewportRef.current;
    if (!vp) return;
    let targetX = typeof collab.cursorX === 'number' ? collab.cursorX : NaN;
    let targetY = typeof collab.cursorY === 'number' ? collab.cursorY : NaN;
    if (!Number.isFinite(targetX) || !Number.isFinite(targetY)) {
      const activeNode = nodesRef.current.find((n) => n.id === collab.activeNodeId);
      if (!activeNode) return;
      targetX = activeNode.x + activeNode.width / 2;
      targetY = activeNode.y + 180;
    }
    const z = zoomRef.current;
    const nextPanX = Math.round(vp.clientWidth / 2 - targetX * z);
    const nextPanY = Math.round(vp.clientHeight / 2 - targetY * z);
    if (Math.abs(nextPanX - panRef.current.x) < 4 && Math.abs(nextPanY - panRef.current.y) < 4) return;
    panRef.current = { x: nextPanX, y: nextPanY };
    setPan({ x: nextPanX, y: nextPanY });
  }, []);

  useEffect(() => {
    if (!followingUserId) return;
    const target = otherOnlineCollaborators.find((c) => c.userId === followingUserId);
    if (!target) {
      setFollowingUserId(null);
      return;
    }
    if (nodeDragRef.current || panDragRef.current) return;
    focusOnCollaborator(target);
  }, [followingUserId, otherOnlineCollaborators, focusOnCollaborator]);

  // Debounced SQLite cloud canvas sync (1200ms, conflict-safe per-node merge & tombstones)
  useEffect(() => {
    if (isQuickMode || !task.id || cloudHydratedTaskRef.current !== task.id) return;
    if (skipNextCloudSaveRef.current) {
      skipNextCloudSaveRef.current = false;
      return;
    }
    const pinsSig = nodes
      .map((n) => `${n.id}:${(n.pins || []).map((p) => `${p.id}:${p.resolved ? 1 : 0}:${p.content}`).join(',')}`)
      .join('|');
    if (reviewOnlyMode && pinsSig === lastSyncedPinsSigRef.current) return;
    if (nodes.some((n) => n.loading)) return;

    const timer = window.setTimeout(() => {
      if (nodeDragRef.current || panDragRef.current) return;
      if (nodesRef.current.some((n) => n.loading)) return;
      const safeUrl = (u?: string) => (u && u.startsWith('data:') && u.length > 180000 ? '' : u);
      const savedAt = Date.now();
      const versionMap = nodeVersionsRef.current;
      const cleanNodes = nodesRef.current.map((n) => {
        const cleaned: CanvasNode = {
          ...n,
          imageUrl: safeUrl(n.imageUrl),
          svgUrl: safeUrl(n.svgUrl),
          beforeUrl: safeUrl(n.beforeUrl),
          loading: false,
          loadingText: undefined,
        };
        const sig = computeNodeSignature(cleaned);
        const prevVer = versionMap.get(cleaned.id);
        if (!prevVer || prevVer.sig !== sig) {
          cleaned.updatedAt = savedAt;
          cleaned.updatedBy = currentUserName;
          versionMap.set(cleaned.id, { sig, updatedAt: savedAt, updatedBy: currentUserName });
        } else {
          cleaned.updatedAt = prevVer.updatedAt;
          cleaned.updatedBy = prevVer.updatedBy || cleaned.updatedBy;
        }
        return cleaned;
      });
      setCloudSyncState('saving');
      void api
        .saveTaskCanvas(task.id, {
          nodes: cleanNodes,
          edges,
          stageSections: stageSectionsRef.current,
          tombstones: tombstonesRef.current,
          activeNodeId: selectedIdsRef.current[0] || '',
          savedAt,
        })
        .then((res) => {
          localSavedAtRef.current = res.savedAt || savedAt;
          lastSyncedPinsSigRef.current = pinsSig;
          if (Array.isArray(res.collaborators)) {
            setOnlineCollaborators(res.collaborators);
          }
          if (res.mergedFromOthers && res.graph && Array.isArray(res.graph.nodes)) {
            const mergedNodes = (res.graph.nodes as CanvasNode[]).map((n) => ({
              ...n,
              loading: false,
              loadingText: undefined,
            }));
            const mergedEdges = Array.isArray(res.graph.edges) ? (res.graph.edges as CanvasEdge[]) : edges;
            const mergedIdSet = new Set(mergedNodes.map((n) => n.id));
            const localInFlight = nodesRef.current.filter((n) => n.loading && !mergedIdSet.has(n.id));
            const finalNodes = [...mergedNodes, ...localInFlight];
            recordNodeVersionsFromRemote(mergedNodes, res.savedAt || savedAt);
            skipNextCloudSaveRef.current = true;
            nodesRef.current = finalNodes;
            edgesRef.current = mergedEdges;
            setNodes(finalNodes);
            setEdges(mergedEdges);
            onNotify('已自动合并协作者的新改动，未覆盖彼此画布内容');
          }
          setCloudSyncState('saved');
          try {
            localStorage.setItem(
              storageKey,
              JSON.stringify({ nodes: cleanNodes, edges, savedAt: res.savedAt || savedAt })
            );
          } catch {
            // ignore
          }
        })
        .catch(() => {
          setCloudSyncState('error');
        });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [nodes, edges, stageSections, task.id, isQuickMode, reviewOnlyMode, cloudHydrateTick, storageKey, currentUserName, onNotify, recordNodeVersionsFromRemote]);

  // Handle reused knowledge banner -> drop finished image + original reference image + fill prompt!
  useEffect(() => {
    if (!reusedPromptBanner) return;
    if (reusedPromptBanner.image) {
      const baseId = Date.now();
      const id = `node-ref-${baseId}`;
      const toAdd: CanvasNode[] = [
        {
          id,
          type: 'image',
          role: 'reference',
          title: `灵感参考 · ${reusedPromptBanner.title}`,
          badge: '知识库参考',
          x: 60,
          y: 820,
          width: 280,
          imageUrl: reusedPromptBanner.image,
          prompt: reusedPromptBanner.prompt,
          pins: [],
        },
      ];
      if (reusedPromptBanner.referenceImage && reusedPromptBanner.referenceImage !== reusedPromptBanner.image) {
        toAdd.push({
          id: `node-ref-orig-${baseId}`,
          type: 'image',
          role: 'reference',
          title: `关联原图 · ${reusedPromptBanner.title}`,
          badge: '原始参考图',
          x: 370,
          y: 820,
          width: 260,
          imageUrl: reusedPromptBanner.referenceImage,
          pins: [],
        });
      }
      setNodes((prev) => [...prev, ...toAdd]);
      setSelectedIds(toAdd.map((n) => n.id));
      if (reusedPromptBanner.prompt) setCommandInput(reusedPromptBanner.prompt);
      onNotify(
        toAdd.length > 1
          ? `已引入「${reusedPromptBanner.title}」的成品图、原始参考图及提示词！`
          : `已将知识库灵感「${reusedPromptBanner.title}」与提示词引入画布！`
      );
    } else if (reusedPromptBanner.prompt) {
      setCommandInput(reusedPromptBanner.prompt);
    }
    onClearReusedBanner();
  }, [reusedPromptBanner, onClearReusedBanner, onNotify]);

  // Open Fabric layout canvas when sidebar shortcut clicked (and immediately consume request so switching projects NEVER re-opens it!)
  useEffect(() => {
    if (externalOpenToolRequest?.kind === 'canva') {
      const target =
        nodes.find((n) => selectedIds.includes(n.id) && n.imageUrl) ||
        nodes.find((n) => n.isMaster && n.imageUrl) ||
        nodes.find((n) => n.imageUrl);
      if (target) setLayoutModalNode(target);
      onClearExternalToolRequest?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalOpenToolRequest?.nonce]);

  const selectedNodes = useMemo(
    () => nodes.filter((n) => selectedIds.includes(n.id)),
    [nodes, selectedIds]
  );
  const primarySelected = selectedNodes[0] || null;
  const selectedImages = selectedNodes.filter((node) => !node.loading && (node.imageUrl || node.svgUrl));
  const dnaNode = useMemo(() => nodes.find((n) => n.type === 'dna') || null, [nodes]);
  const artifactNode = useMemo(() => nodes.find((n) => n.type === 'artifact') || null, [nodes]);
  const masterNode = useMemo(
    () => nodes.find((n) => n.isMaster && n.imageUrl) || artifactNode || null,
    [nodes, artifactNode]
  );

  // ==================== HELPER: TIGHT NEAREST-SLOT CHILD PLACEMENT (NO HUGE GAPS!) ====================
  const getLiveNodeRect = useCallback((n: CanvasNode) => {
    const curZ = zoomRef.current || 1;
    const el = viewportRef.current?.querySelector(`[data-node-id="${n.id}"]`) as HTMLElement | null;
    if (el) {
      const r = el.getBoundingClientRect();
      return {
        x: n.x,
        y: n.y,
        w: Math.max(n.width, Math.ceil(r.width / curZ)),
        h: Math.max(260, Math.ceil(r.height / curZ)),
      };
    }
    return {
      x: n.x,
      y: n.y,
      w: n.width,
      h: n.type === 'dna' ? 760 : n.type === 'narrative' || n.type === 'proofing' ? 460 : 380,
    };
  }, []);

  const computeChildPosition = useCallback(
    (
      parent: CanvasNode | null,
      _offsetIndex = 0,
      targetHint?: Partial<Pick<CanvasNode, 'type' | 'role' | 'badge' | 'title' | 'customStage'>>
    ): { x: number; y: number } => {
      const liveNodes = nodesRef.current;
      const rects = liveNodes.map((n) => getLiveNodeRect(n));
      const gapX = 44;
      const gapY = 38;
      const cardW = 300;
      const cardH = 382;

      const overlapsAny = (tx: number, ty: number) =>
        rects.some(
          (r) =>
            !(
              tx + cardW + 18 <= r.x ||
              tx >= r.x + r.w + 18 ||
              ty + cardH + 18 <= r.y ||
              ty >= r.y + r.h + 18
            )
        );

      // If stage swimlanes are active, drop ONLY the new card neatly inside its matching stage column
      // without ever moving or rearranging any existing card the user already placed!
      const liveSections = stageSectionsRef.current;
      if (liveSections.length > 0 && targetHint) {
        const stageKey = resolveNodeStageKey({
          type: targetHint.type || 'image',
          role: targetHint.role || 'concept',
          badge: targetHint.badge || '',
          title: targetHint.title || '',
          customStage: targetHint.customStage,
        });
        const sec =
          liveSections.find((s) => s.id === `zone_author_${currentUserName}`) ||
          liveSections.find((s) => s.id === stageKey);
        if (sec) {
          const padX = 22;
          const padTop = 52;
          const subGap = 24;
          const rowGap = 28;
          const subCols = sec.w >= 620 ? 2 : 1;
          const colXs = Array.from({ length: subCols }, (_, i) => sec.x + padX + i * (cardW + subGap));
          // Try finding the highest (smallest Y) non-overlapping slot inside this stage's column(s)
          const secNodeBottoms = colXs.map((cx) => {
            const inCol = rects.filter((r) => Math.abs(r.x - cx) < 110 && r.y >= sec.y - 20);
            if (inCol.length === 0) return sec.y + padTop;
            return Math.max(...inCol.map((r) => r.y + r.h)) + rowGap;
          });
          // Sort columns by shortest bottom first so the card fills empty slots neatly
          const ordered = colXs
            .map((cx, i) => ({ cx, y: secNodeBottoms[i] }))
            .sort((a, b) => a.y - b.y);
          for (const slot of ordered) {
            let cy = slot.y;
            for (let step = 0; step < 12; step++) {
              if (!overlapsAny(slot.cx, cy)) return { x: slot.cx, y: cy };
              cy += cardH + rowGap;
            }
          }
          return { x: ordered[0].cx, y: ordered[0].y };
        }
      }

      const parentRect = parent ? getLiveNodeRect(parent) : { x: 60, y: 80, w: 300, h: 382 };
      const anchorX = parentRect.x + parentRect.w + gapX;
      const anchorY = parentRect.y;

      // Build compact, real-grid-aligned candidate positions right beside & below parent (preferring closest Euclidean distance!)
      const candidateCols: number[] = [];
      for (let c = 0; c < 4; c++) candidateCols.push(anchorX + c * (cardW + gapX));
      // Also consider aligned X columns of existing cards to the right of parent
      rects.forEach((r) => {
        if (r.x >= parentRect.x + parentRect.w - 20 && !candidateCols.some((cx) => Math.abs(cx - r.x) < 40)) {
          candidateCols.push(r.x);
        }
      });

      const candidateRows = new Set<number>([anchorY]);
      rects.forEach((r) => {
        candidateRows.add(r.y);
        candidateRows.add(r.y + r.h + gapY);
      });
      // Add regular compact row bands from anchorY downward
      for (let k = 1; k <= 5; k++) candidateRows.add(anchorY + k * (cardH + gapY));

      let best: { x: number; y: number; score: number } | null = null;
      for (const tx of candidateCols) {
        for (const ty of candidateRows) {
          if (ty < 40) continue;
          if (overlapsAny(tx, ty)) continue;
          // Prefer slots tightly close to parent (slightly favoring same horizontal band & immediate right columns)
          const dx = tx - anchorX;
          const dy = ty - anchorY;
          const score = Math.hypot(dx * 0.9, dy * 1.15);
          if (!best || score < best.score) {
            best = { x: Math.round(tx), y: Math.round(ty), score };
          }
        }
      }
      return best ? { x: best.x, y: best.y } : { x: anchorX, y: anchorY + cardH + gapY };
    },
    [getLiveNodeRect]
  );

  // Upload inline data:image/* results (from Fabric layout / Lineart cleanup / Pattern mockup / Art typography) to /uploads/
  // so high-res exports NEVER vanish on page refresh or hit localStorage 5MB quota!
  const persistDataUrlToServer = useCallback(async (rawUrl: string, baseName: string): Promise<string> => {
    if (!rawUrl || !rawUrl.startsWith('data:image/')) return rawUrl;
    try {
      const m = rawUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (!m) return rawUrl;
      const mime = m[1];
      const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
      const bin = atob(m[2]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const safeName = (baseName || 'canvas_export').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 24);
      const file = new File([bytes], `${safeName}_${Date.now()}.${ext}`, { type: mime });
      const uploaded = await api.uploadFile(file);
      return uploaded?.url || rawUrl;
    } catch {
      return rawUrl;
    }
  }, []);

  // Sync generated image into SQLite task using live taskRef (deduplicates by imageUrl to prevent concurrent duplicates!)
  const persistImageIntoTask = useCallback(
    (
      imageUrl: string,
      title: string,
      role: CanvasNode['role'],
      prompt: string,
      isMaster = false
    ) => {
      if (reviewOnlyMode || !isMountedRef.current) return;
      const curTask = taskRef.current;
      const variant: ConceptVariant = {
        id: `c-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        title,
        image: imageUrl,
        modelId: selectedModelId,
        prompt,
        seed: Math.floor(10000000 + Math.random() * 89999999),
        aspectRatio: '1:1',
        isMaster,
        createdAt: '刚刚',
        styleTag: role,
      };
      const snap = {
        id: `v-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        version: `v${(curTask.versions?.length || 0) + 1}.0`,
        stage: (role === 'lineart' ? 'lineart' : role === 'multiview' || role === 'packaging' ? 'deepen' : 'concept') as DesignStage,
        title,
        image: imageUrl,
        modelId: selectedModelId,
        author: currentUserName,
        timestamp: '刚刚',
        note: prompt.slice(0, 60),
      };
      const existingDeduped = (curTask.concepts || [])
        .filter((c) => c.image !== imageUrl)
        .map((c) => (isMaster ? { ...c, isMaster: false } : c));
      const patch: Partial<DesignTask> = {
        concepts: [variant, ...existingDeduped],
        versions: [snap, ...(curTask.versions || [])],
      };
      if (role === 'lineart') patch.lineartImage = imageUrl;
      if (role === 'multiview') patch.multiviewImage = imageUrl;
      if (role === 'packaging') patch.packagingImage = imageUrl;
      const nextTask: DesignTask = { ...curTask, ...patch };
      taskRef.current = nextTask;
      onUpdateTask(nextTask);
    },
    [reviewOnlyMode, selectedModelId, currentUserName, onUpdateTask]
  );

  // ==================== FIT ALL NODES IN VIEWPORT (AUTO-CENTERED WITH REAL DOM HEIGHTS) ====================
  const handleFitAll = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp || nodes.length === 0) return;
    const curZ = zoomRef.current || 1;
    const getH = (n: CanvasNode) => {
      const el = vp.querySelector(`[data-node-id="${n.id}"]`) as HTMLElement | null;
      if (el) return Math.max(260, Math.ceil(el.getBoundingClientRect().height / curZ));
      return n.type === 'dna' ? 840 : n.type === 'narrative' || n.type === 'proofing' ? 500 : 400;
    };
    const minX = Math.min(...nodes.map((n) => n.x)) - 32;
    const minY = Math.min(...nodes.map((n) => n.y)) - 32;
    const maxX = Math.max(...nodes.map((n) => n.x + n.width)) + 32;
    const maxY = Math.max(...nodes.map((n) => n.y + getH(n))) + 32;
    const contentW = Math.max(400, maxX - minX);
    const contentH = Math.max(320, maxY - minY);
    const vpW = vp.clientWidth;
    const vpH = Math.max(260, vp.clientHeight - 140);
    const nextZoom = Number(Math.max(0.28, Math.min(1.0, Math.min(vpW / contentW, vpH / contentH))).toFixed(2));
    const nextPanX = Math.round((vpW - contentW * nextZoom) / 2 - minX * nextZoom);
    const nextPanY = Math.round(52 + (vpH - contentH * nextZoom) / 2 - minY * nextZoom);
    zoomRef.current = nextZoom;
    panRef.current = { x: nextPanX, y: nextPanY };
    setZoom(nextZoom);
    setPan({ x: nextPanX, y: nextPanY });
  }, [nodes]);

  // Auto-fit canvas neatly right when opening a project (restore its saved swimlane frames if any)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`${storageKey}__sections`);
      setStageSections(raw ? (JSON.parse(raw) || []) : []);
    } catch {
      setStageSections([]);
    }
    const raf = requestAnimationFrame(() => handleFitAll());
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id]);

  // Keep active stage section frame heights & card counts synced with live cards (NEVER moves any card or runs mid-drag!)
  useEffect(() => {
    if (stageSectionsRef.current.length === 0 || nodeDragRef.current || panDragRef.current) return;
    setStageSections((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev.map((sec) => {
        const inside = nodes.filter((n) => {
          const cx = n.x + n.width / 2;
          return cx >= sec.x - 10 && cx <= sec.x + sec.w + 10 && n.y >= sec.y - 20;
        });
        const count = inside.length;
        const maxBottom =
          inside.length > 0
            ? Math.max(...inside.map((n) => {
                const r = getLiveNodeRect(n);
                return r.y + r.h;
              }))
            : sec.y + 420;
        const desiredH = Math.max(460, maxBottom - sec.y + 24);
        if (count !== sec.count || Math.abs(desiredH - sec.h) > 6) {
          changed = true;
          return { ...sec, count, h: desiredH };
        }
        return sec;
      });
      return changed ? next : prev;
    });
  }, [nodes, getLiveNodeRect]);

  const getNodeStageKey = (n: CanvasNode): CanvasStageKey => resolveNodeStageKey(n);

  const getNodeAuthorName = useCallback(
    (n: CanvasNode): string => (n.updatedBy && n.updatedBy.trim()) || assignee?.name || currentUserName,
    [assignee?.name, currentUserName]
  );

  const isNodeInPublicZone = useCallback(
    (n: CanvasNode): boolean =>
      Boolean(
        n.inPublicZone ||
          n.isMaster ||
          n.isFinalApproved ||
          n.type === 'artifact' ||
          n.type === 'dna' ||
          n.type === 'proofing' ||
          n.type === 'narrative'
      ),
    []
  );

  const distinctCardAuthors = useMemo(() => {
    const names = new Set<string>();
    for (const m of taskCollaborators) {
      if (m.name) names.add(m.name);
    }
    for (const n of nodes) {
      if (n.updatedBy) names.add(n.updatedBy);
    }
    return Array.from(names);
  }, [taskCollaborators, nodes]);

  const handleTidySelectedOrAll = (
    selectedOnly = false,
    mode: TidyLayoutMode = 'stage',
    onlyMine = false
  ) => {
    setOpenMenu('none');
    const mineIds = onlyMine
      ? nodes
          .filter(
            (n) =>
              n.type !== 'artifact' &&
              n.type !== 'dna' &&
              getNodeAuthorName(n) === currentUserName
          )
          .map((n) => n.id)
      : [];
    if (onlyMine && mineIds.length === 0) {
      onNotify('当前画布暂无可单独整理的本人卡片');
      return;
    }
    const isSubset = onlyMine || (selectedOnly && selectedIds.length >= 2);
    const targets = onlyMine ? mineIds : isSubset ? selectedIds : nodes.map((n) => n.id);
    if (targets.length === 0) return;
    pushUndoSnapshot(
      onlyMine
        ? '仅整理我创建的卡片'
        : isSubset
          ? '对齐所选卡片'
          : mode === 'author'
            ? '按协作者分工作区整理画布'
            : mode === 'stage'
              ? '按阶段分列整理画布'
              : mode === 'tree'
                ? '按父子脉络整理画布'
                : '按紧凑网格整理画布'
    );
    const targetNodes = nodes.filter((n) => targets.includes(n.id));
    const startX = isSubset ? Math.min(...targetNodes.map((n) => n.x)) : 64;
    const startY = isSubset ? Math.min(...targetNodes.map((n) => n.y)) : 88;

    const curZoom = zoomRef.current || 1;
    const getRealSize = (n: CanvasNode) => {
      const el = viewportRef.current?.querySelector(`[data-node-id="${n.id}"]`) as HTMLElement | null;
      if (el) {
        const rect = el.getBoundingClientRect();
        return {
          w: Math.max(n.width, Math.ceil(rect.width / curZoom)),
          h: Math.max(240, Math.ceil(rect.height / curZoom)),
        };
      }
      return {
        w: n.width,
        h: n.type === 'dna' ? 840 : n.type === 'narrative' || n.type === 'proofing' ? 560 : 400,
      };
    };

    const posMap = new Map<string, { x: number; y: number }>();
    const nextSections: typeof stageSections = [];
    let maxX = startX;
    let maxY = startY;

    if (!isSubset && mode === 'author') {
      // Multi-person anti-chaos layout: 1 shared Public Delivery Zone + 1 personal workspace column per collaborator!
      const padX = 22;
      const padTop = 52;
      const padBot = 24;
      const rowGap = 28;
      const colGap = 68;
      let curX = startX;

      const publicNodes = targetNodes.filter((n) => isNodeInPublicZone(n));
      const personalBuckets = new Map<string, CanvasNode[]>();
      for (const n of targetNodes) {
        if (isNodeInPublicZone(n)) continue;
        const author = getNodeAuthorName(n);
        if (!personalBuckets.has(author)) personalBuckets.set(author, []);
        personalBuckets.get(author)!.push(n);
      }

      const zones: {
        id: string;
        label: string;
        list: CanvasNode[];
        bg: string;
        border: string;
        accent: string;
      }[] = [];
      if (publicNodes.length > 0) {
        zones.push({
          id: 'zone_public',
          label: '公共主基准与交付区',
          list: publicNodes,
          bg: 'rgba(251, 245, 232, 0.78)',
          border: 'rgba(181, 142, 73, 0.30)',
          accent: '#9A6E26',
        });
      }
      for (const [author, list] of personalBuckets.entries()) {
        const pal = getAuthorZoneStyle(author);
        zones.push({
          id: `zone_author_${author}`,
          label: `${author} 的个人工作区`,
          list,
          bg: pal.bg,
          border: pal.border,
          accent: pal.accent,
        });
      }

      for (const z of zones) {
        const list = [...z.list].sort((a, b) => {
          if (a.type === 'artifact') return -1;
          if (b.type === 'artifact') return 1;
          if (a.isMaster) return -1;
          if (b.isMaster) return 1;
          return a.y - b.y || a.x - b.x;
        });
        const subCols = list.length >= 5 ? 2 : 1;
        const subGap = 24;
        const subW = new Array<number>(subCols).fill(300);
        list.forEach((n, idx) => {
          const sc = idx % subCols;
          subW[sc] = Math.max(subW[sc], getRealSize(n).w);
        });
        const subY = new Array<number>(subCols).fill(startY + padTop);
        const subX: number[] = [];
        let sx = curX + padX;
        for (let sc = 0; sc < subCols; sc++) {
          subX.push(sx);
          sx += subW[sc] + subGap;
        }
        list.forEach((n, idx) => {
          const sz = getRealSize(n);
          let bestSc = idx % subCols;
          if (subCols > 1) bestSc = subY[0] <= subY[1] ? 0 : 1;
          posMap.set(n.id, { x: subX[bestSc], y: subY[bestSc] });
          subY[bestSc] += sz.h + rowGap;
        });
        const secW = subW.reduce((a, b) => a + b, 0) + (subCols - 1) * subGap + padX * 2;
        const secH = Math.max(...subY) - rowGap - startY + padBot;
        nextSections.push({
          id: z.id,
          label: z.label,
          count: list.length,
          x: curX,
          y: startY,
          w: secW,
          h: secH,
          bg: z.bg,
          border: z.border,
          accent: z.accent,
        });
        maxX = Math.max(maxX, curX + secW);
        maxY = Math.max(maxY, startY + secH);
        curX += secW + colGap;
      }
      setStageSections(nextSections);
    } else if (!isSubset && mode === 'stage') {
      // 5 clean Figma-style left-to-right design workflow swimlane columns!
      const STAGE_DEFS = CANVAS_STAGE_DEFS;
      const padX = 22;
      const padTop = 52;
      const padBot = 24;
      const rowGap = 28;
      const colGap = 68;
      let curX = startX;

      for (const st of STAGE_DEFS) {
        const list = targetNodes
          .filter((n) => getNodeStageKey(n) === st.key)
          .sort((a, b) => {
            if (a.type === 'artifact') return -1;
            if (b.type === 'artifact') return 1;
            if (a.isMaster) return -1;
            if (b.isMaster) return 1;
            return (a.y - b.y) || (a.x - b.x);
          });
        if (list.length === 0) continue;
        // If a stage has >= 5 cards, wrap neatly into 2 balanced sub-columns inside the same section frame!
        const subCols = list.length >= 5 ? 2 : 1;
        const subGap = 24;
        const subW = new Array<number>(subCols).fill(300);
        list.forEach((n, idx) => {
          const sc = idx % subCols;
          subW[sc] = Math.max(subW[sc], getRealSize(n).w);
        });
        const subY = new Array<number>(subCols).fill(startY + padTop);
        const subX: number[] = [];
        let sx = curX + padX;
        for (let sc = 0; sc < subCols; sc++) {
          subX.push(sx);
          sx += subW[sc] + subGap;
        }
        list.forEach((n, idx) => {
          const sz = getRealSize(n);
          // Pick shortest sub-column for balanced vertical balance
          let bestSc = idx % subCols;
          if (subCols > 1) {
            bestSc = subY[0] <= subY[1] ? 0 : 1;
          }
          posMap.set(n.id, { x: subX[bestSc], y: subY[bestSc] });
          subY[bestSc] += sz.h + rowGap;
        });
        const secW = subW.reduce((a, b) => a + b, 0) + (subCols - 1) * subGap + padX * 2;
        const secH = Math.max(...subY) - rowGap - startY + padBot;
        nextSections.push({
          id: st.key,
          label: st.label,
          count: list.length,
          x: curX,
          y: startY,
          w: secW,
          h: secH,
          bg: st.bg,
          border: st.border,
          accent: st.accent,
        });
        maxX = Math.max(maxX, curX + secW);
        maxY = Math.max(maxY, startY + secH);
        curX += secW + colGap;
      }
      setStageSections(nextSections);
    } else if (!isSubset && mode === 'tree') {
      // Hierarchical left-to-right mindmap tree layout (zero backward edges, barycenter-sorted to minimize crossings!)
      const idSet = new Set(targetNodes.map((n) => n.id));
      const inDeg = new Map<string, number>();
      const childrenOf = new Map<string, string[]>();
      const parentOf = new Map<string, string>();
      targetNodes.forEach((n) => {
        inDeg.set(n.id, 0);
        childrenOf.set(n.id, []);
      });
      edges.forEach((e) => {
        if (!idSet.has(e.from) || !idSet.has(e.to) || e.from === e.to) return;
        inDeg.set(e.to, (inDeg.get(e.to) || 0) + 1);
        childrenOf.get(e.from)!.push(e.to);
        if (!parentOf.has(e.to)) parentOf.set(e.to, e.from);
      });
      const depth = new Map<string, number>();
      const queue: string[] = [];
      targetNodes
        .filter((n) => (inDeg.get(n.id) || 0) === 0)
        .sort((a, b) => (a.type === 'artifact' ? -1 : b.type === 'artifact' ? 1 : a.y - b.y))
        .forEach((n) => {
          depth.set(n.id, 0);
          queue.push(n.id);
        });
      while (queue.length > 0) {
        const u = queue.shift()!;
        const du = depth.get(u) || 0;
        for (const v of childrenOf.get(u) || []) {
          if (!depth.has(v)) {
            depth.set(v, du + 1);
            queue.push(v);
          }
        }
      }
      targetNodes.forEach((n) => {
        if (!depth.has(n.id)) depth.set(n.id, 0);
      });
      const maxD = Math.max(0, ...Array.from(depth.values()));
      const colGap = 110;
      const rowGap = 28;
      let curX = startX;
      for (let d = 0; d <= maxD; d++) {
        const colNodes = targetNodes
          .filter((n) => depth.get(n.id) === d)
          .sort((a, b) => {
            const pa = parentOf.get(a.id);
            const pb = parentOf.get(b.id);
            const ya = pa && posMap.has(pa) ? posMap.get(pa)!.y : a.y;
            const yb = pb && posMap.has(pb) ? posMap.get(pb)!.y : b.y;
            return ya - yb || (a.isMaster ? -1 : b.isMaster ? 1 : a.y - b.y);
          });
        if (colNodes.length === 0) continue;
        const colW = Math.max(300, ...colNodes.map((n) => getRealSize(n).w));
        let curY = startY;
        for (const n of colNodes) {
          const sz = getRealSize(n);
          posMap.set(n.id, { x: curX, y: curY });
          curY += sz.h + rowGap;
          maxY = Math.max(maxY, curY - rowGap);
        }
        maxX = Math.max(maxX, curX + colW);
        curX += colW + colGap;
      }
      setStageSections([]);
    } else {
      // Compact masonry grid
      const cols = Math.min(4, Math.max(2, targetNodes.length));
      const colGap = 40;
      const rowGap = 32;
      const colWidths = new Array<number>(cols).fill(300);
      targetNodes.forEach((n, i) => {
        const c = i % cols;
        colWidths[c] = Math.max(colWidths[c], getRealSize(n).w);
      });
      const colX: number[] = [];
      let curX = startX;
      for (let c = 0; c < cols; c++) {
        colX.push(curX);
        curX += colWidths[c] + colGap;
      }
      const colY = new Array<number>(cols).fill(startY);
      targetNodes.forEach((n) => {
        let bestC = 0;
        for (let c = 1; c < cols; c++) {
          if (colY[c] < colY[bestC]) bestC = c;
        }
        const sz = getRealSize(n);
        posMap.set(n.id, { x: colX[bestC], y: colY[bestC] });
        colY[bestC] += sz.h + rowGap;
        maxX = Math.max(maxX, colX[bestC] + sz.w);
        maxY = Math.max(maxY, colY[bestC] - rowGap);
      });
      if (!isSubset) setStageSections([]);
    }

    setNodes((prev) =>
      prev.map((n) => {
        const p = posMap.get(n.id);
        return p ? { ...n, x: p.x, y: p.y } : n;
      })
    );

    // For full-canvas tidy, smoothly fit the entire clean layout into view; for subset align, stay on subset!
    const vp = viewportRef.current;
    if (vp) {
      const contentW = Math.max(480, maxX - startX + 80);
      const contentH = Math.max(360, maxY - startY + 80);
      const vpW = vp.clientWidth;
      const vpH = Math.max(280, vp.clientHeight - 135);
      const nextZoom = Number(Math.max(0.26, Math.min(0.95, Math.min(vpW / contentW, vpH / contentH))).toFixed(2));
      const nextPanX = Math.round((vpW - contentW * nextZoom) / 2 - (startX - 40) * nextZoom);
      const nextPanY = Math.round(50 + (vpH - contentH * nextZoom) / 2 - (startY - 40) * nextZoom);
      zoomRef.current = nextZoom;
      panRef.current = { x: nextPanX, y: nextPanY };
      setZoom(nextZoom);
      setPan({ x: nextPanX, y: nextPanY });
    }
    if (!isSubset) {
      if (mode === 'stage' && edgeMode === 'all') {
        setEdgeMode('focus');
        try { localStorage.setItem('boyun_canvas_edge_mode', 'focus'); } catch { /* ignore */ }
      }
      onNotify(
        mode === 'stage'
          ? '已按「文物→线稿→方案→三视图展陈→打样」5 阶段分列排布，悬停或选中卡片即可查看连线'
          : mode === 'tree'
            ? '已按父子创作脉络从左到右展开，减少连线交叉'
            : '已按实际高度紧凑网格排布'
      );
    } else {
      onNotify('已对齐所选卡片');
    }
  };

  // ==================== SUPERPOWER 1: AI ARTIFACT DNA DECONSTRUCTION ====================
  const handleAnalyzeArtifactDna = async () => {
    if (reviewOnlyMode) {
      onNotify('当前为只读审阅模式，已锁定文物基因改写；如需编辑请点右上角「切换编辑」');
      return;
    }
    const targetImg = artifactNode?.imageUrl || task.artifactImage;
    if (!targetImg || analyzingDna) {
      if (!targetImg) onNotify('请先向画布上传或拖入一张文物原图');
      return;
    }
    if (!ensureOutboundAllowed('AI 深度识图与基因解构', () => void handleAnalyzeArtifactDna())) {
      return;
    }
    setAnalyzingDna(true);
    try {
      const res = await api.aiArtifactDna({
        taskId: task.id,
        imageUrl: targetImg,
        artifactName: task.artifactName,
        museum: task.museum,
        modelId: selectedModelId,
        modelVersion: selectedSubModelName || undefined,
      });
      onAiCallCompleted?.();
      if (res.dna) {
        const nextDna = {
          ...res.dna,
          activeMotifs: (res.dna.motifs || []).slice(0, 3),
          analyzedByAi: true,
        };
        setNodes((prev) =>
          prev.map((n) => (n.type === 'dna' ? { ...n, dna: nextDna } : n))
        );
        onNotify(`AI 已解构「${res.dna.artifactName}」核心纹样与色卡，并生成 4 个爆款文创方向！`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? `文物基因解析失败：${err.message}` : '文物基因解析失败');
    } finally {
      setAnalyzingDna(false);
    }
  };

  // ==================== CORE REAL IMAGE GENERATOR SPAWNING A CONNECTED CANVAS NODE ====================
  const spawnGeneratedNode = async (opts: {
    parentIds: string[];
    edgeLabel: string;
    role: CanvasNode['role'];
    title: string;
    badge: string;
    prompt: string;
    negativePrompt?: string;
    seed?: number | null;
    referenceImageUrl: string;
    styleRefImageUrl?: string;
    extraRefImageUrls?: string[];
    offsetIndex?: number;
    stageHint?: DesignStage;
    fixedPos?: { x: number; y: number };
  }): Promise<CanvasNode | null> => {
    if (reviewOnlyMode) {
      onNotify('当前为只读审阅防误改模式，无法生图；可扎图钉批注，或点右上角「切换编辑」');
      return null;
    }
    if (!ensureOutboundAllowed(`AI 生成「${opts.title}」`, () => void spawnGeneratedNode(opts))) {
      return null;
    }
    const dedupKey = `${opts.parentIds.join(',')}:${opts.role}:${opts.badge}:${opts.title}:${opts.prompt.trim().slice(0, 80)}`;
    if (inFlightActionKeysRef.current.has(dedupKey)) {
      onNotify(`「${opts.title}」正在生成中，已自动拦截重复提交，请等待当前结果返回`);
      return null;
    }
    inFlightActionKeysRef.current.add(dedupKey);
    const primaryParent = nodes.find((n) => n.id === opts.parentIds[0]) || null;
    const pos =
      opts.fixedPos ||
      computeChildPosition(primaryParent, opts.offsetIndex || 0, {
        type: 'image',
        role: opts.role,
        badge: opts.badge,
        title: opts.title,
      });
    const nodeId = `node-gen-${Date.now()}-${Math.floor(Math.random() * 9999)}`;

    // Inject active DNA motifs + locked 7-field Product Feature Profile cleanly (idempotent on retry!)
    const activeMotifs = dnaNode?.dna?.activeMotifs || [];
    const motifClause =
      activeMotifs.length > 0 ? `【核心保留文物基因：${activeMotifs.join('、')}】` : '';
    const cp = taskRef.current.consistency;
    const profileParts: string[] = [];
    if (cp?.locked) {
      if (cp.silhouette) profileParts.push(`核心外形:${cp.silhouette}`);
      if (cp.motifPlacement) profileParts.push(`纹样位置:${cp.motifPlacement}`);
      if (cp.structureRelation) profileParts.push(`结构关系:${cp.structureRelation}`);
      if (cp.proportion) profileParts.push(`比例:${cp.proportion}`);
      if (cp.materialFinish) profileParts.push(`材质:${cp.materialFinish}`);
      if (cp.colorPalette?.length) profileParts.push(`色彩:${cp.colorPalette.map((c) => c.name).join('/')}`);
      if (cp.immutableElements?.length) profileParts.push(`不可变元素:${cp.immutableElements.join('、')}`);
    }
    const profileClause = profileParts.length > 0 ? `【产品特征档案约束：${profileParts.join('；')}】` : '';
    const strippedPrompt = opts.prompt
      .replace(/^【核心保留文物基因：[^】]*】/, '')
      .replace(/^【产品特征档案约束：[^】]*】/, '')
      .replace(/。严格禁止在画面中生成任何文字、水印、标签或UI界面框。?$/, '')
      .trim();
    const finalPrompt = `${motifClause}${profileClause}${strippedPrompt}。严格禁止在画面中生成任何文字、水印、标签或UI界面框。`;

    const placeholder: CanvasNode = {
      id: nodeId,
      type: 'image',
      role: opts.role,
      title: opts.title,
      badge: opts.badge,
      x: pos.x,
      y: pos.y,
      width: 300,
      beforeUrl: opts.referenceImageUrl,
      prompt: finalPrompt,
      negativePrompt: opts.negativePrompt?.trim() || undefined,
      seed: typeof opts.seed === 'number' && Number.isFinite(opts.seed) ? opts.seed : undefined,
      loading: true,
      loadingText: `正在生成「${opts.title}」...`,
      pins: [],
    };

    const newEdges: CanvasEdge[] = opts.parentIds
      .filter(Boolean)
      .map((pid, i) => ({
        id: `edge-${pid}-${nodeId}-${i}`,
        from: pid,
        to: nodeId,
        label: i === 0 ? opts.edgeLabel : '混搭参考',
      }));

    pushUndoSnapshot(`生成「${opts.title}」`);
    setNodes((prev) => {
      const next = [...prev, placeholder];
      nodesRef.current = next;
      return next;
    });
    setEdges((prev) => [...prev, ...newEdges]);

    try {
      // Task-based automatic model routing when autoRouteEnabled is active (only picks enabled models with configured keys)
      let effectiveModelId = selectedModelId;
      let effectiveModelVersion = selectedSubModelName || undefined;
      if (autoRouteEnabled && models.length > 0) {
        const readyIds = new Set(
          models
            .filter((m) => m.enabled && Boolean(m.apiConfig?.apiKey || m.apiConfig?.personalApiKey))
            .map((m) => m.id)
        );
        const prefOrder = [
          ...(opts.role === 'lineart' || opts.role === 'pattern'
            ? ['chatgpt', 'liblib', 'jimeng', 'doubao']
            : opts.role === 'multiview' || opts.role === 'exploded' || opts.role === 'material' || opts.role === 'edited'
              ? ['chatgpt', 'liblib', 'jimeng', 'doubao']
              : ['chatgpt', 'jimeng', 'doubao', 'liblib']),
          ...Array.from(readyIds),
        ];
        const picked = prefOrder.find((id) => readyIds.has(id));
        if (picked && picked !== selectedModelId) {
          effectiveModelId = picked;
          effectiveModelVersion = undefined;
        }
      }
      const effectiveSeed =
        typeof opts.seed === 'number' && Number.isFinite(opts.seed)
          ? opts.seed
          : cp?.locked && cp.seedLock
            ? cp.seedLock
            : undefined;
      const effectiveRefWeight = cp?.locked && typeof cp.refWeight === 'number' ? cp.refWeight : undefined;
      const effectiveImmutable = cp?.locked && cp.immutableElements?.length ? cp.immutableElements : undefined;
      const res = await api.aiGenerate({
        taskId: taskRef.current.id,
        prompt: finalPrompt,
        negativePrompt: opts.negativePrompt?.trim() || undefined,
        seed: effectiveSeed,
        refWeight: effectiveRefWeight,
        immutableElements: effectiveImmutable,
        modelId: effectiveModelId,
        modelVersion: effectiveModelVersion,
        aspectRatio: '1:1',
        styleTag: opts.badge,
        referenceImageUrl: opts.referenceImageUrl,
        styleRefImageUrl: opts.styleRefImageUrl,
        extraRefImageUrls: opts.extraRefImageUrls,
      });
      if (!isMountedRef.current || deletedNodeIdsRef.current.has(nodeId)) return null;
      onAiCallCompleted?.();
      const imageUrl = res.variant?.image;
      if (!imageUrl) {
        throw new Error(res.errorMessage || '模型未返回图片');
      }
      let completedNode: CanvasNode | null = null;
      setNodes((prev) =>
        prev.map((n) => {
          if (n.id !== nodeId) return n;
          // Preserve live x/y/pins/selection flags so dragging a generating card NEVER snaps back!
          completedNode = {
            ...n,
            imageUrl,
            loading: false,
            loadingText: undefined,
            errorText: undefined,
            modelLabel:
              res.executionMode && res.executionMode !== 'live'
                ? '本地预演（未配 Key）'
                : `${res.modelUsed || selectedSubModelName || selectedModelId}${
                    res.referenceConditioned ? ' · 已锁图' : ''
                  }`,
            seed: res.seed ?? n.seed,
            seedSupported: res.seedSupported,
            refWeight: res.refWeight ?? effectiveRefWeight ?? n.refWeight,
            executionMode: res.executionMode,
            referenceConditioned: res.referenceConditioned,
          };
          return completedNode;
        })
      );
      persistImageIntoTask(imageUrl, opts.title, opts.role, finalPrompt, false);
      return completedNode || { ...placeholder, imageUrl, loading: false };
    } catch (err) {
      if (!isMountedRef.current || deletedNodeIdsRef.current.has(nodeId)) return null;
      const rawMsg = err instanceof Error ? err.message : '生成失败';
      const msg = /aborted|abort|timeout/i.test(rawMsg)
        ? '上游生图请求超时（排队较久或同时生图过多），请稍后点击重试或减少并发数量'
        : rawMsg;
      setNodes((prev) =>
        prev.map((n) =>
          n.id === nodeId ? { ...n, loading: false, loadingText: undefined, errorText: msg } : n
        )
      );
      onNotify(`「${opts.title}」生成失败：${msg}`);
      return null;
    } finally {
      inFlightActionKeysRef.current.delete(dedupKey);
    }
  };

  // ==================== NON-BLOCKING BACKGROUND POINT-EDIT (指哪改哪原地画布加载卡) ====================
  const handleRunPointEditInBackground = async (
    srcNode: CanvasNode,
    payload: PointEditSubmitPayload
  ) => {
    if (!srcNode.imageUrl) return;
    if (reviewOnlyMode) {
      onNotify('当前为只读审阅防误改模式，无法执行局部精修');
      return;
    }
    if (
      !ensureOutboundAllowed(`局部精修「${payload.regionLabel}」`, () =>
        void handleRunPointEditInBackground(srcNode, payload)
      )
    ) {
      return;
    }

    const pos = computeChildPosition(srcNode, 0, {
      type: 'image',
      role: 'edited',
      badge: '局部精修',
      title: payload.title,
    });
    const nid = `node-edit-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    const placeholder: CanvasNode = {
      id: nid,
      type: 'image',
      role: 'edited',
      title: payload.title,
      badge: '局部精修',
      x: pos.x,
      y: pos.y,
      width: 300,
      beforeUrl: srcNode.imageUrl,
      prompt: payload.prompt,
      loading: true,
      loadingText: `正在精修「${payload.regionLabel}」...`,
      pins: [],
    };
    pushUndoSnapshot(`指哪改哪「${payload.title}」`);
    setNodes((prev) => {
      const next = [...prev, placeholder];
      nodesRef.current = next;
      return next;
    });
    setEdges((prev) => [
      ...prev,
      { id: `e-ed-${srcNode.id}-${nid}`, from: srcNode.id, to: nid, label: '局部精修' },
    ]);
    setSelectedIds([nid]);
    onNotify(`已派发「${payload.regionLabel}」局部精修到画布，加载中可自由拖动或继续操作`);

    try {
      const res = await api.aiInpaint({
        taskId: taskRef.current.id,
        sourceImageUrl: srcNode.imageUrl,
        prompt: payload.prompt,
        keepPrompt: payload.keepPrompt,
        glazeName: payload.regionLabel,
        modelId: selectedModelId,
        modelVersion: selectedSubModelName || undefined,
      });
      if (!isMountedRef.current || deletedNodeIdsRef.current.has(nid)) return;
      onAiCallCompleted?.();
      if (res.executionMode === 'live_error' || !res.resultUrl) {
        throw new Error(res.errorMessage || res.notice || '云端局部精修未返回结果图');
      }
      setNodes((prev) =>
        prev.map((n) =>
          n.id === nid
            ? {
                ...n,
                imageUrl: res.resultUrl,
                loading: false,
                loadingText: undefined,
                errorText: undefined,
                executionMode: res.executionMode,
                modelLabel:
                  res.executionMode && res.executionMode !== 'live'
                    ? '本地预演（未配 Key）'
                    : res.modelUsed || selectedSubModelName || selectedModelId,
              }
            : n
        )
      );
      persistImageIntoTask(res.resultUrl, payload.title, 'edited', payload.prompt, false);
      onNotify(
        res.executionMode && res.executionMode !== 'live'
          ? `未配置云端 Key，已生成「${payload.regionLabel}」本地预演卡`
          : `「${payload.regionLabel}」局部精修完成，可点卡片底部「对照」滑块查看前后差异`
      );
    } catch (err) {
      if (!isMountedRef.current || deletedNodeIdsRef.current.has(nid)) return;
      const rawMsg = err instanceof Error ? err.message : '局部精修失败';
      const msg = /aborted|abort|timeout/i.test(rawMsg)
        ? '局部精修请求超时，请稍后重试'
        : rawMsg;
      setNodes((prev) =>
        prev.map((n) =>
          n.id === nid ? { ...n, loading: false, loadingText: undefined, errorText: msg } : n
        )
      );
      onNotify(`「${payload.regionLabel}」精修失败：${msg}`);
    }
  };

  // ==================== SUPERPOWER 2: ONE ARTIFACT -> FULL SERIES MATRIX (一器生万物) ====================
  const handleExplodeSeriesMatrix = async (sourceNode: CanvasNode) => {
    if (!sourceNode.imageUrl) return;
    setOpenMenu('none');
    onNotify('正在基于同一文物基因错峰裂变整套文创系列（主品 → 冰箱贴 → 丝巾/礼袋 → 礼盒）...');
    for (let i = 0; i < SERIES_MATRIX_PRESETS.length; i++) {
      if (!isMountedRef.current) break;
      const item = SERIES_MATRIX_PRESETS[i];
      const res = await spawnGeneratedNode({
        parentIds: [sourceNode.id],
        edgeLabel: item.category,
        role: 'series',
        title: `${(task.artifactName || task.title).slice(0, 8)} · ${item.label}`,
        badge: '系列矩阵',
        prompt: `基于参考文物图「${task.artifactName}」的统一视觉基因、核心纹样与传统配色，设计整套博物馆联名系列中的「${item.label}」：${item.promptHint}`,
        referenceImageUrl: sourceNode.imageUrl,
        offsetIndex: i,
        stageHint: 'concept',
      });
      // Stop early on 429 rate limit to protect user's API quota
      if (!res) break;
    }
  };

  // ==================== SUPERPOWER 3: CRAFT MATERIAL FITTING ROOM (6 大非遗与工业材质试衣间) ====================
  const handleRunMaterialFitting = async (sourceNode: CanvasNode) => {
    if (!sourceNode.imageUrl || pickedMaterials.length === 0) return;
    setOpenMenu('none');
    const chosen = CRAFT_MATERIALS.filter((m) => pickedMaterials.includes(m.id));
    onNotify(`正在锁死当前器型，同屏试穿 ${chosen.length} 种非遗/工业材质...`);
    for (let i = 0; i < chosen.length; i++) {
      if (!isMountedRef.current) break;
      const mat = chosen[i];
      const res = await spawnGeneratedNode({
        parentIds: [sourceNode.id],
        edgeLabel: mat.name,
        role: 'material',
        title: `${sourceNode.title.slice(0, 10)} · ${mat.name}`,
        badge: mat.name,
        prompt: `严格锁死参考图的器型轮廓、视角构图与核心纹样布局保持 100% 不变，仅替换产品本体材质工艺：${mat.promptSuffix}，顶级博物馆文创商业棚拍柔光，8K真实微距肌理`,
        referenceImageUrl: sourceNode.imageUrl,
        offsetIndex: i,
        stageHint: 'deepen',
      });
      if (!res) break;
    }
  };

  // ==================== SUPERPOWER 4: CROSS-IMAGE FUSION (支持 2~6 件多产品同框合成海报 / 跨图混搭) ====================
  const handleMultiCardFusion = async (customHint?: string) => {
    const imgCards = selectedNodes.filter((n) => Boolean(n.imageUrl));
    if (imgCards.length < 2) {
      onNotify('请按住 Shift 选中 2～6 张产品图或参考图后再点击「跨图混搭融图」');
      return;
    }
    const picked = imgCards.slice(0, 6);
    if (imgCards.length > 6) {
      onNotify(`已自动选取前 6 张产品图参与多图合成海报（共选中 ${imgCards.length} 张）`);
    }
    const base = picked[0];
    const ref = picked[1];
    const extras = picked.slice(2);
    const productListText = picked.map((c, idx) => `图${idx + 1}「${c.title}」`).join('、');
    const hint = customHint?.trim()
      ? picked.length >= 3
        ? `【严格要求：共提供 ${picked.length} 张产品参考图（${productListText}），必须将全部 ${picked.length} 件产品完整同框呈现在同一张画面中，严禁遗漏任何一件产品，保持各自原始器型与工艺细节】${customHint.trim()}`
        : customHint.trim()
      : picked.length >= 3
        ? `将选中的全部 ${picked.length} 件产品（${productListText}）完整同框合成到一张高端博物馆文创商业海报中：严禁遗漏任何一件产品，完整保留每件产品的原始造型、纹样、金属/材质光泽与比例层次，统一高级丝绒展台陈列构图与影棚柔光，8K 超清商业摄影质感`
        : `将「${base.title}」的核心纹样、文化基因与配色，与「${ref.title}」的造型结构及陈列质感深度融合，创作一款高审美博物馆联名成品，高级棚拍柔光，8K 微距材质细节`;
    await spawnGeneratedNode({
      parentIds: picked.map((n) => n.id),
      edgeLabel: picked.length >= 3 ? `多品合图(${picked.length}件)` : '跨图混搭',
      role: 'concept',
      title:
        picked.length >= 3
          ? `多品合成海报(${picked.length}件) · ${base.title.slice(0, 6)}等`
          : `跨图融创 · ${base.title.slice(0, 6)}×${ref.title.slice(0, 6)}`,
      badge: picked.length >= 3 ? `多品合图 ${picked.length}件` : '跨图混搭',
      prompt: hint,
      referenceImageUrl: base.imageUrl!,
      styleRefImageUrl: ref.imageUrl!,
      extraRefImageUrls: extras.map((n) => n.imageUrl!).filter(Boolean),
      stageHint: 'concept',
    });
  };

  // ==================== SUPERPOWER 5: LINEART (DEDICATED /api/ai/lineart + AUTO SVG) / SEAMLESS PATTERN ====================
  const handleExtractLineartOrPattern = async (
    sourceNode: CanvasNode,
    mode: 'lineart' | 'pattern',
    lineartStyle: 'vector' | 'minimal' | 'fine' = 'vector'
  ) => {
    if (!sourceNode.imageUrl) return;
    setOpenMenu('none');

    if (mode === 'lineart') {
      if (reviewOnlyMode) {
        onNotify('当前为只读审阅防误改模式，无法提取线稿');
        return;
      }
      if (!ensureOutboundAllowed('AI 提取白描线稿（自动转 SVG）', () => void handleExtractLineartOrPattern(sourceNode, 'lineart', lineartStyle))) {
        return;
      }
      const styleLabel = lineartStyle === 'minimal' ? '极简压铸' : lineartStyle === 'fine' ? '精细工笔' : '白描线稿';
      const pos = computeChildPosition(sourceNode, 0, {
        type: 'image',
        role: 'lineart',
        badge: '白描线稿',
        title: `${sourceNode.title.slice(0, 10)} · ${styleLabel}`,
      });
      const nodeId = `node-lineart-${Date.now()}-${Math.floor(Math.random() * 9999)}`;
      const placeholder: CanvasNode = {
        id: nodeId,
        type: 'image',
        role: 'lineart',
        title: `${sourceNode.title.slice(0, 10)} · ${styleLabel}`,
        badge: styleLabel,
        x: pos.x,
        y: pos.y,
        width: 300,
        beforeUrl: sourceNode.imageUrl,
        loading: true,
        loadingText: `正在调用专用线稿接口提取「${styleLabel}」...`,
        pins: [],
      };
      pushUndoSnapshot(`提取${styleLabel}`);
      setNodes((prev) => {
        const next = [...prev, placeholder];
        nodesRef.current = next;
        return next;
      });
      setEdges((prev) => [
        ...prev,
        { id: `edge-${sourceNode.id}-${nodeId}`, from: sourceNode.id, to: nodeId, label: styleLabel },
      ]);
      try {
        const res = await api.aiLineart({
          taskId: taskRef.current.id,
          modelId: selectedModelId,
          modelVersion: selectedSubModelName || undefined,
          sourceImageUrl: sourceNode.imageUrl,
          style: lineartStyle,
          denoise: lineartStyle === 'minimal' ? 82 : lineartStyle === 'fine' ? 45 : 68,
        });
        if (!isMountedRef.current || deletedNodeIdsRef.current.has(nodeId)) return;
        onAiCallCompleted?.();
        if (!res.resultUrl) {
          throw new Error(res.errorMessage || res.notice || '线稿提取失败');
        }
        // Immediately show raster while auto-vectorizing into crisp editable SVG!
        setNodes((prev) =>
          prev.map((n) =>
            n.id === nodeId
              ? {
                  ...n,
                  imageUrl: res.resultUrl,
                  loading: false,
                  loadingText: undefined,
                  executionMode: res.executionMode,
                  modelLabel:
                    res.executionMode === 'live'
                      ? `${res.modelUsed || '专用线稿引擎'} · 矢量化中...`
                      : '本地轮廓预演',
                }
              : n
          )
        );
        // Auto-vectorize PNG -> true closed SVG <path> and persist via sanitized /api/uploads/svg
        try {
          const { processLineartForExport } = await import('../utils/lineartVectorizer');
          let vec = await processLineartForExport(res.resultUrl, {
            threshold: 188,
            speckleSize: lineartStyle === 'minimal' ? 10 : 5,
            strokeWeight: 0,
            simplify: lineartStyle === 'minimal' ? 1.8 : lineartStyle === 'fine' ? 0.9 : 1.2,
            inkColor: '#141414',
            maxSize: 1024,
          });
          // Retry with higher threshold / edge fallback if fine light-gray lines produced a nearly blank SVG
          if (vec.pathCount < 6) {
            const retryVec = await processLineartForExport(res.resultUrl, {
              threshold: 222,
              speckleSize: 2,
              strokeWeight: 1,
              simplify: 0.9,
              inkColor: '#141414',
              maxSize: 1024,
              mode: 'auto',
            });
            if (retryVec.pathCount > vec.pathCount) vec = retryVec;
          }
          if (!isMountedRef.current || deletedNodeIdsRef.current.has(nodeId)) return;
          if (vec.pathCount < 3) {
            // Keep crisp raster AI lineart instead of overwriting with an empty SVG
            setNodes((prev) =>
              prev.map((n) =>
                n.id === nodeId
                  ? {
                      ...n,
                      modelLabel:
                        res.executionMode === 'live'
                          ? `${res.modelUsed || '专用线稿引擎'} · 高清线稿`
                          : '本地轮廓预演',
                    }
                  : n
              )
            );
            onNotify(`「${styleLabel}」线稿已生成（可在右下角点「导出线稿」精细调节 SVG 阈值）`);
          } else {
            const uploadedSvg = await api.uploadLineartSvg(vec.svgString, 'lineart');
            setNodes((prev) =>
              prev.map((n) =>
                n.id === nodeId
                  ? {
                      ...n,
                      svgUrl: uploadedSvg.url,
                      svgPathCount: vec.pathCount,
                      svgAnchorCount: vec.anchorCount,
                      modelLabel:
                        res.executionMode === 'live'
                          ? `SVG 矢量 · ${vec.pathCount} 路径`
                          : `本地轮廓预演 · ${vec.pathCount} 路径`,
                    }
                  : n
              )
            );
            onNotify(`「${styleLabel}」已自动转为闭合 SVG 矢量（${vec.pathCount} 条路径）并直接渲染于画布！`);
          }
        } catch {
          // Keep clean raster if vectorization fails
          setNodes((prev) =>
            prev.map((n) =>
              n.id === nodeId
                ? {
                    ...n,
                    modelLabel: res.executionMode === 'live' ? `${res.modelUsed || '专用线稿引擎'} · 已锁图` : '本地轮廓预演',
                  }
                : n
            )
          );
        }
      } catch (err) {
        if (!isMountedRef.current || deletedNodeIdsRef.current.has(nodeId)) return;
        const raw = err instanceof Error ? err.message : '线稿提取失败';
        const msg = /aborted|abort|timeout/i.test(raw)
          ? '线稿提取请求超时，请稍后重试'
          : raw;
        setNodes((prev) =>
          prev.map((n) =>
            n.id === nodeId ? { ...n, loading: false, loadingText: undefined, errorText: msg } : n
          )
        );
        onNotify(`线稿提取失败：${msg}`);
      }
      return;
    }

    const created = await spawnGeneratedNode({
      parentIds: [sourceNode.id],
      edgeLabel: '扒取纹样',
      role: 'pattern',
      title: `${sourceNode.title.slice(0, 10)} · 高清平面纹样`,
      badge: '四方纹样母版',
      prompt: `从参考文物图中精准扒取最具代表性的核心花纹与吉祥纹样，拉平去透视重绘为一张正面平视、对称工整、可直接四方连续无缝平铺的高清国风装饰纹样母版，色彩纯粹饱满，边缘干净利落`,
      referenceImageUrl: sourceNode.imageUrl,
      stageHint: 'lineart',
    });
    if (created) {
      setPatternModalNode(created);
    }
  };

  // ==================== SUPERPOWER 6: SCENE / MODEL WEAR / MULTIVIEW / SINGLE-VIEW / COMPONENTS / UPSCALE / PACKAGING ====================
  const handleSpawnDerivedView = async (
    sourceNode: CanvasNode,
    kind:
      | 'exhibition'
      | 'model_wear'
      | 'multiview'
      | 'view_front'
      | 'view_side'
      | 'view_back'
      | 'view_top'
      | 'exploded'
      | 'components'
      | 'upscale'
      | 'packaging'
  ) => {
    if (!sourceNode.imageUrl) return;
    setOpenMenu('none');
    const cfg = {
      exhibition: {
        title: `${sourceNode.title.slice(0, 10)} · 展柜/茶席氛围`,
        badge: '展陈实拍',
        edgeLabel: '场景陈列',
        role: 'scene' as const,
        prompt: `将参考图中的文创产品保持 100% 外观、纹样与比例不变，置入高端博物馆文创展厅与新中式禅意茶席氛围场景中，柔和射灯与温润自然光影，电影级静物商业陈列摄影`,
      },
      model_wear: {
        title: `${sourceNode.title.slice(0, 10)} · 上身/手持实拍`,
        badge: '实拍种草',
        edgeLabel: '手持佩戴',
        role: 'scene' as const,
        prompt: `将参考图中的文创产品保持 100% 原貌不变，拍摄极具高级感的新中式生活实拍图（如穿素雅国风服饰的模特优雅佩戴/温润素手轻捧茶器或展品），小红书杂志级自然光人像静物摄影`,
      },
      multiview: {
        title: `${sourceNode.title.slice(0, 10)} · 同源三视图`,
        badge: '同源三视图',
        edgeLabel: '三视图',
        role: 'multiview' as const,
        prompt: `必须 100% 严格像素级锚定输入参考图中的同一件完整器物！完整保留从顶到底的每一个结构部件（例如：顶盖/尖顶、器身/腹部、镂空纹样、高足/柄座、底托/承盘、双耳等），严禁删减任何底座、承盘或高足部件，严禁把细高器型压扁或改色！请彻底移除原图深色背景，统一输出纯白 #FFFFFF 无影背景的工业设计标准 2×2 正交多视角三视图合集（四宫格等比例整齐排列）：左上格为正视图（0° 正面平视）、右上格为右侧视图（90° 侧面平视，可见侧面轮廓与盘龙/耳饰侧向立体结构）、左下格为背视图（180° 背面平视）、右下格为俯视图（正上方 90° 垂直向下俯拍，呈正圆/真实顶面轮廓，清晰看到顶部镂空与底盘圆环）。四个视图必须相机角度截然不同，严禁把同一张正面照片复制三遍并排，严禁保留深灰/黑色背景，严禁出现任何文字或标尺数字`,
      },
      exploded: {
        title: `${sourceNode.title.slice(0, 10)} · 拆分爆炸图`,
        badge: '结构拆分',
        edgeLabel: '爆炸拆解',
        role: 'exploded' as const,
        prompt: `严格锚定参考图的同一件文创产品，输出工业设计结构拆分组合爆炸图，清晰展示主体、盖件、装饰纹样件、底座及配件之间的空间装配关系，纯白无影棚拍背景`,
      },
      packaging: {
        title: `${sourceNode.title.slice(0, 10)} · 配套礼盒包装`,
        badge: '配套礼盒',
        edgeLabel: '礼盒包装',
        role: 'packaging' as const,
        prompt: `为参考图中的同一件文创产品延展高端博物馆联名特种纸烫金礼盒包装，礼盒半开启展示定制绒布/EVA内托与盒内完全一致的同源文创成品，高级商业包装摄影`,
      },
      view_front: {
        title: `${sourceNode.title.slice(0, 10)} · 正视图 (0°)`,
        badge: '正视图',
        edgeLabel: '正视图',
        role: 'multiview' as const,
        prompt: `严格锚定参考图的同一件完整文创产品，输出纯白 #FFFFFF 无影背景的 0° 正面平视正交工程单视图（非四宫格，单张居中完整展示），完整保留从顶到底的器型轮廓、比例、纹样与底座，严禁裁切与文字`,
      },
      view_side: {
        title: `${sourceNode.title.slice(0, 10)} · 侧视图 (90°)`,
        badge: '侧视图',
        edgeLabel: '侧视图',
        role: 'multiview' as const,
        prompt: `严格锚定参考图的同一件完整文创产品，将相机旋转至 90° 正右侧水平平视，输出纯白 #FFFFFF 无影背景的工业设计正交侧视单视图（单张居中完整展示），准确呈现侧面厚度、弧度、镂空与耳饰/盘龙侧向结构，严禁文字`,
      },
      view_back: {
        title: `${sourceNode.title.slice(0, 10)} · 背视图 (180°)`,
        badge: '背视图',
        edgeLabel: '背视图',
        role: 'multiview' as const,
        prompt: `将参考图中的文创产品在水平面上严格绕垂直轴旋转整整 180°，从正后方（完全背面）水平平视拍摄，输出纯白 #FFFFFF 无影背景的正交工程背视单视图（单张居中完整展示）。严禁直接复用或复制正面朝向！必须真实呈现背面结构特征：若为耳饰/吊坠，耳钩弯弧方向必须与正面左右相反（或背向观察者），露出背面焊接点/扣环/合页/背扣；若为器物/徽章，必须展示背面衔接纹样、底托后侧或背面平素收口与卡扣，整体轮廓、材质与配色与正面严格一致，严禁文字`,
      },
      view_top: {
        title: `${sourceNode.title.slice(0, 10)} · 俯视图 (顶拍)`,
        badge: '俯视图',
        edgeLabel: '俯视图',
        role: 'multiview' as const,
        prompt: `严格锚定参考图的同一件完整文创产品，将相机置于正上方 90° 垂直向下俯拍，输出纯白 #FFFFFF 无影背景的正交俯视单视图（单张居中完整展示），清晰呈现顶部开口、盖面镂空纹样及底盘外圆同心比例，严禁文字`,
      },
      components: {
        title: `${sourceNode.title.slice(0, 10)} · 独立组件图`,
        badge: '组件单件',
        edgeLabel: '组件图',
        role: 'exploded' as const,
        prompt: `严格锚定参考图的同一件文创产品，将其拆解为各自独立平铺整齐排列的零部件单件图（例如顶盖件、器身主体、内胆/香插、连接件/卡扣、底座/承盘等），纯白 #FFFFFF 无影棚拍背景，便于工厂开模清点与核对，严禁文字标注`,
      },
      upscale: {
        title: `${sourceNode.title.slice(0, 10)} · 高清细节放大`,
        badge: '高清放大',
        edgeLabel: '细节放大',
        role: 'edited' as const,
        prompt: `严格 100% 像素级保持参考图的构图、视角、器型轮廓、纹样位置与配色完全不变，不改动任何设计内容，仅执行 8K 超清细节放大修复：锐化雕花/错金/釉面开片微距肌理，去除模糊、噪点与压缩伪影，提升商业棚拍光影质感`,
      },
    }[kind];

    await spawnGeneratedNode({
      parentIds: [sourceNode.id],
      edgeLabel: cfg.edgeLabel,
      role: cfg.role,
      title: cfg.title,
      badge: cfg.badge,
      prompt: cfg.prompt,
      referenceImageUrl: sourceNode.imageUrl,
      stageHint: 'deepen',
    });
  };

  // ==================== SUPERPOWER 7: CULTURAL NARRATIVE PITCH & FACTORY PROOFING CARD ====================
  const handleSpawnNarrativeOrProofing = async (
    mode: 'pitch' | 'proofing',
    retryNodeId?: string,
    customDimensions?: string
  ) => {
    if (reviewOnlyMode) {
      onNotify('只读审阅模式下不可新建卡片');
      return;
    }
    setOpenMenu('none');
    const anchor = primarySelected?.imageUrl ? primarySelected : masterNode || artifactNode;
    const nodeId = retryNodeId || `node-${mode}-${Date.now()}`;
    const loadingText =
      mode === 'pitch' ? 'AI 正在提炼国风命名与文化典故...' : 'AI 正在起草工厂打样工艺标准...';

    if (retryNodeId) {
      setNodes((prev) =>
        prev.map((n) =>
          n.id === retryNodeId
            ? { ...n, loading: true, loadingText, errorText: undefined }
            : n
        )
      );
    } else {
      const pos = computeChildPosition(anchor, 0, {
        type: mode === 'pitch' ? 'narrative' : 'proofing',
        role: 'edited',
        badge: mode === 'pitch' ? '文化叙事' : '打样工艺单',
      });
      const placeholder: CanvasNode = {
        id: nodeId,
        type: mode === 'pitch' ? 'narrative' : 'proofing',
        role: 'edited',
        title: mode === 'pitch' ? '文化叙事与馆长提案卡' : '工厂打样工艺说明卡',
        badge: mode === 'pitch' ? '文化叙事' : '打样工艺单',
        x: pos.x,
        y: pos.y,
        width: 350,
        loading: true,
        loadingText,
      };
      pushUndoSnapshot(mode === 'pitch' ? '新建文化叙事卡' : '新建打样工艺单');
      setNodes((prev) => [...prev, placeholder]);
      if (anchor) {
        setEdges((prev) => [
          ...prev,
          { id: `e-${anchor.id}-${nodeId}`, from: anchor.id, to: nodeId, label: mode === 'pitch' ? '文化叙事' : '打样单' },
        ]);
      }
    }

    try {
      const res = await api.aiCulturalNarrative({
        taskId: task.id,
        mode,
        imageUrl: anchor?.imageUrl || masterNode?.imageUrl || task.artifactImage,
        taskTitle: task.title,
        museum: task.museum,
        artifactName: task.artifactName,
        dynasty: task.dynasty,
        materials: (task.materials || []).join('、'),
        selectedCardTitles: selectedNodes.map((n) => n.title),
        customDimensions,
        modelId: selectedModelId,
        modelVersion: selectedSubModelName || undefined,
      });
      if (!isMountedRef.current || deletedNodeIdsRef.current.has(nodeId)) return;
      onAiCallCompleted?.();
      setNodes((prev) =>
        prev.map((n) =>
          n.id === nodeId
            ? {
                ...n,
                loading: false,
                loadingText: undefined,
                errorText: undefined,
                narrative: mode === 'pitch' ? (res.payload as unknown as NarrativeCardData) : undefined,
                proofing: mode === 'proofing' ? (res.payload as unknown as ProofingCardData) : undefined,
              }
            : n
        )
      );
      setSelectedIds([nodeId]);
      onNotify(mode === 'pitch' ? '已生成文化命名、典故背书与卖点提案卡' : '已生成工厂打样工艺说明卡（尺寸公差请人工复核）');
    } catch (err) {
      if (!isMountedRef.current || deletedNodeIdsRef.current.has(nodeId)) return;
      const rawMsg = err instanceof Error ? err.message : '生成失败';
      const msg = /aborted|abort|timeout/i.test(rawMsg)
        ? '上游生图请求超时（排队较久或同时生图过多），请稍后点击重试或减少并发数量'
        : rawMsg;
      setNodes((prev) =>
        prev.map((n) => (n.id === nodeId ? { ...n, loading: false, loadingText: undefined, errorText: msg } : n))
      );
      onNotify(`生成失败：${msg}`);
    }
  };

  // ==================== BOTTOM FLOATING LOVART COMMAND DOCK ====================
  const handleRunFreeformCommand = async () => {
    const text = commandInput.trim();
    if (!text || isCommandRunning) return;
    if (reviewOnlyMode) {
      onNotify('只读审阅模式下不可直接生图；请点击「扎钉批注」在图上留审阅意见，或点右上角「切换编辑」');
      return;
    }
    setIsCommandRunning(true);
    setCommandInput('');
    try {
      // Multi-selected fusion command
      const selectedImgs = selectedNodes.filter((n) => Boolean(n.imageUrl));
      if (selectedImgs.length >= 2) {
        await handleMultiCardFusion(text);
        return;
      }

      // Narrative / naming / proofing intent shortcut
      if (/命名|文案|故事|典故|卖点|提案/.test(text) && !/画|生成.*图|设计一个|改成/.test(text)) {
        await handleSpawnNarrativeOrProofing('pitch');
        return;
      }
      if (/打样|工艺单|工厂|尺寸|公差/.test(text) && !/画|生成.*图/.test(text)) {
        await handleSpawnNarrativeOrProofing('proofing');
        return;
      }

      const anchor = selectedImgs[0] || masterNode || artifactNode;
      if (!anchor?.imageUrl) {
        onNotify('请先向画布拖入一张文物或参考图片');
        return;
      }

      // Unified AI Orchestrator (D-04): routes complex/multi-step requests through /api/ai/orchestrate
      if (/多步编排|智能编排|一键出全套|全套策划|自动规划/.test(text)) {
        await handleRunOrchestrate(text, anchor);
        return;
      }

      // Single-view orthographic intent routing
      if (/正视图|正面图/.test(text) && !/三视图|四视图/.test(text)) {
        await handleSpawnDerivedView(anchor, 'view_front');
        return;
      }
      if (/侧视图|侧面图/.test(text) && !/三视图|四视图/.test(text)) {
        await handleSpawnDerivedView(anchor, 'view_side');
        return;
      }
      if (/背视图|背面图/.test(text) && !/三视图|四视图/.test(text)) {
        await handleSpawnDerivedView(anchor, 'view_back');
        return;
      }
      if (/俯视图|顶视图/.test(text) && !/三视图|四视图/.test(text)) {
        await handleSpawnDerivedView(anchor, 'view_top');
        return;
      }
      if (/三视图|多视角|四视图|orthographic/i.test(text)) {
        await handleSpawnDerivedView(anchor, 'multiview');
        return;
      }
      if (/爆炸图|拆分图|结构拆解|拆解图/.test(text)) {
        await handleSpawnDerivedView(anchor, 'exploded');
        return;
      }
      if (/白描|线稿|提取轮廓|轮廓线/.test(text) && !/四方|样机|礼盒|颜色|上色/.test(text)) {
        await handleExtractLineartOrPattern(anchor, 'lineart');
        return;
      }
      if (/配套礼盒|做个礼盒|礼盒包装|包装盒/.test(text)) {
        await handleSpawnDerivedView(anchor, 'packaging');
        return;
      }
      if (/展柜|茶席|展陈|场景实拍|陈列/.test(text)) {
        await handleSpawnDerivedView(anchor, 'exhibition');
        return;
      }
      if (/上身|佩戴|手持|模特实拍|种草图/.test(text)) {
        await handleSpawnDerivedView(anchor, 'model_wear');
        return;
      }
      if (/尺寸标注|打样图|标尺寸|长宽高/.test(text)) {
        setDimensionModalNode(anchor);
        return;
      }

      // Direct AI generation anchored tightly on selected card's pixels + active DNA motifs!
      await spawnGeneratedNode({
        parentIds: [anchor.id],
        edgeLabel: text.slice(0, 8),
        role: 'concept',
        title: `${text.slice(0, 14)}`,
        badge: 'AI 自由创作',
        prompt: `严格参考并锚定输入图片的文物基因与核心视觉特征，响应设计师指令：${text}。输出高审美博物馆文创级成品棚拍图，8K真实材质光影`,
        referenceImageUrl: anchor.imageUrl,
        stageHint: 'concept',
      });
    } finally {
      setIsCommandRunning(false);
    }
  };

  // Unified AI Multi-Step Orchestrator (/api/ai/orchestrate)
  const handleRunOrchestrate = async (overrideText?: string, overrideAnchor?: CanvasNode) => {
    const text = (overrideText ?? commandInput).trim();
    if (!text) return;
    if (reviewOnlyMode) {
      onNotify('当前为只读审阅防误改模式，无法执行智能编排');
      return;
    }
    const anchor = overrideAnchor || selectedNodes.find((n) => n.imageUrl) || masterNode || artifactNode;
    if (!anchor?.imageUrl) {
      onNotify('请先向画布拖入一张文物或参考图片');
      return;
    }
    if (!overrideText) setCommandInput('');
    setIsCommandRunning(true);
    onNotify('正在由 AI 统一编排调度下一步工作流...');
    try {
      const res = await api.aiOrchestrate({
        taskId: taskRef.current.id,
        taskTitle: taskRef.current.title,
        museum: taskRef.current.museum,
        artifactName: taskRef.current.artifactName,
        dynasty: taskRef.current.dynasty,
        category: taskRef.current.category,
        materials: taskRef.current.materials,
        constraints: taskRef.current.constraints,
        immutableElements: taskRef.current.consistency?.immutableElements || [],
        messages: [{ role: 'user', content: text }],
        modelId: selectedModelId,
        modelVersion: selectedSubModelName || undefined,
      });
      onAiCallCompleted?.();
      const dec = res.decision;
      if (!dec) {
        onNotify(res.errorMessage || '编排调度未返回执行决策');
        return;
      }
      if (dec.reply) onNotify(`AI 编排：${dec.reply.slice(0, 80)}`);
      const refNode =
        dec.referenceRole === 'artifact' && artifactNode?.imageUrl
          ? artifactNode
          : dec.referenceRole === 'master' && masterNode?.imageUrl
            ? masterNode
            : anchor;
      if (dec.action === 'lineart') {
        await handleExtractLineartOrPattern(refNode, 'lineart');
      } else if (dec.action === 'multiview') {
        await handleSpawnDerivedView(refNode, 'multiview');
      } else if (dec.action === 'exploded') {
        await handleSpawnDerivedView(refNode, 'exploded');
      } else if (dec.action === 'packaging') {
        await handleSpawnDerivedView(refNode, 'packaging');
      } else if (dec.action === 'proofing') {
        await handleSpawnNarrativeOrProofing('proofing');
      } else if (dec.action === 'batch_suite') {
        void handleSpawnDerivedView(refNode, 'multiview');
        void handleSpawnDerivedView(refNode, 'packaging');
        void handleSpawnNarrativeOrProofing('proofing');
      } else if (dec.action === 'inpaint') {
        setPointEditModal({ node: refNode, initialPrompt: dec.imagePrompt || text });
      } else if (dec.action === 'concept' || dec.action === 'ab_compare') {
        await spawnGeneratedNode({
          parentIds: [refNode.id],
          edgeLabel: '智能编排',
          role: 'concept',
          title: `编排 · ${text.slice(0, 12)}`,
          badge: '智能编排',
          prompt: dec.imagePrompt || text,
          referenceImageUrl: refNode.imageUrl!,
          stageHint: 'concept',
        });
      }
    } catch (err) {
      onNotify(err instanceof Error ? `智能编排失败：${err.message}` : '智能编排失败');
    } finally {
      setIsCommandRunning(false);
    }
  };

  // ==================== LOCAL FILE UPLOAD (DROP ONTO CANVAS OR SAMPLE UPLOAD) ====================
  const handleUploadImageFiles = async (filesInput: File[] | FileList | null, asSampleFor?: CanvasNode | null) => {
    const fileArr = filesInput ? Array.from(filesInput) : [];
    if (fileArr.length === 0) return;
    if (reviewOnlyMode) {
      onNotify('只读审阅模式下不可上传图片');
      return;
    }
    pushUndoSnapshot(asSampleFor ? '上传工厂打样照' : '上传本地参考图');
    let lastPlaced: { x: number; y: number } | null = null;
    for (let i = 0; i < fileArr.length; i++) {
      const file = fileArr[i];
      if (!file.type.startsWith('image/') && !/\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name)) continue;
      try {
        let imageUrl = '';
        try {
          const uploaded = await api.uploadFile(file);
          imageUrl = uploaded.url;
        } catch {
          imageUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('读取本地图片失败'));
            reader.readAsDataURL(file);
          });
        }
        const cleanTitle = file.name.replace(/\.[^.]+$/, '');
        const pos = computeChildPosition(asSampleFor || primarySelected || null, i, {
          type: 'image',
          role: asSampleFor ? 'sample' : 'reference',
          badge: asSampleFor ? '工厂实物样' : '本地拖入',
        });
        lastPlaced = pos;
        const nid = `node-up-${Date.now()}-${i}`;
        const newNode: CanvasNode = {
          id: nid,
          type: 'image',
          role: asSampleFor ? 'sample' : 'reference',
          title: asSampleFor ? `工厂打样实物 · ${cleanTitle}` : `上传参考 · ${cleanTitle}`,
          badge: asSampleFor ? '工厂实物样' : '本地拖入',
          x: pos.x,
          y: pos.y,
          width: 300,
          imageUrl,
          beforeUrl: asSampleFor?.imageUrl,
          pins: [],
        };
        setNodes((prev) => [...prev, newNode]);
        if (asSampleFor) {
          setEdges((prev) => [
            ...prev,
            { id: `e-smp-${asSampleFor.id}-${nid}`, from: asSampleFor.id, to: nid, label: '实物打样对照' },
          ]);
          setCompareModalPair({ left: asSampleFor, right: newNode });
          onNotify('已贴入工厂实物打样照并开启定稿↔实物并排验收！');
        } else {
          setSelectedIds([nid]);
          onNotify(`已将「${cleanTitle}」放入自由画布（按住 Shift 多选即可跨图混搭融图）`);
        }
      } catch (err) {
        onNotify(err instanceof Error ? `上传失败：${err.message}` : '上传失败');
      }
    }
    // Smoothly bring the newly uploaded image card right into the center of the user's screen
    if (lastPlaced && viewportRef.current) {
      const vp = viewportRef.current;
      const curZoom = zoomRef.current || 1;
      const nextPanX = Math.round(vp.clientWidth / 2 - (lastPlaced.x + 150) * curZoom);
      const nextPanY = Math.round((vp.clientHeight - 90) / 2 - (lastPlaced.y + 180) * curZoom);
      panRef.current = { x: nextPanX, y: nextPanY };
      setPan({ x: nextPanX, y: nextPanY });
    }
  };

  const formatQuickDeadline = (offsetDays: number, hour = 18) => {
    const d = new Date(Date.now() + offsetDays * 86400_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(hour)}:00`;
  };

  // ==================== FIGMA-STYLE REVIEW PINS (WITH DEADLINE & INSTANT POP-UP REMINDER) ====================
  const handleSaveNewPin = () => {
    if (!pendingPinDraft || !pendingPinDraft.content.trim()) return;
    pushUndoSnapshot('新增图钉批注');
    const dueAt = (pendingPinDraft.dueAt || '').trim();
    const priority = pendingPinDraft.priority || '普通';
    const newPin: CanvasReviewPin = {
      id: `pin-${Date.now()}`,
      xPct: pendingPinDraft.xPct,
      yPct: pendingPinDraft.yPct,
      stage: pinStage,
      author: currentUserName,
      content: pendingPinDraft.content.trim(),
      dueAt: dueAt || undefined,
      priority,
      replies: [],
      resolved: false,
      createdAt: '刚刚',
    };
    setNodes((prev) =>
      prev.map((n) => (n.id === pendingPinDraft.nodeId ? { ...n, pins: [...(n.pins || []), newPin] } : n))
    );
    const targetNode = nodes.find((n) => n.id === pendingPinDraft.nodeId);
    const revNote: RevisionNote = {
      id: newPin.id,
      source: pinStage,
      reviewStage: pinStage,
      author: currentUserName,
      versionRef: `v${(task.versions?.length || 0) + 1}.0`,
      boundAssetTitle: targetNode?.title || task.title,
      boundRegion: `坐标(${Math.round(newPin.xPct)}%, ${Math.round(newPin.yPct)}%)${dueAt ? ` · 截止 ${dueAt}` : ''}`,
      content: newPin.content,
      resolved: false,
      createdAt: '刚刚',
    };
    if (!isStrictReviewer && !isGroupOrPublicViewer) {
      onUpdateTask({ ...task, revisionNotes: [revNote, ...(task.revisionNotes || [])] });
    }
    if (!isQuickMode) {
      void api
        .createNotification({
          taskId: task.id,
          taskTitle: task.title,
          kind: 'pin_comment',
          category: pinStage,
          content: newPin.content,
          dueAt,
          priority,
          nodeId: pendingPinDraft.nodeId,
          pinId: newPin.id,
        })
        .catch(() => {});
    }
    setPendingPinDraft(null);
    setPinMode(false);
    onNotify(
      dueAt
        ? `已扎下「${pinStage}」批注（截止 ${dueAt}），已弹出提醒通知相关设计师`
        : `已在该位置扎下「${pinStage}」批注图钉并通知协作者`
    );
  };

  const handleSendDesignerFeedback = async () => {
    const content = feedbackContent.trim();
    if (!content || isQuickMode) return;
    setSendingFeedback(true);
    try {
      const res = await api.createNotification({
        taskId: task.id,
        taskTitle: task.title,
        kind: 'designer_feedback',
        category: feedbackCategory,
        content,
        dueAt: feedbackDueAt.trim(),
        priority: feedbackCategory.includes('延期') || feedbackCategory.includes('请示') ? '高' : '普通',
        nodeId: primarySelected?.id || '',
      });
      setShowFeedbackModal(false);
      setFeedbackContent('');
      setFeedbackDueAt('');
      onNotify(
        res.recipientCount > 0
          ? `已向主管发送「${feedbackCategory}」反向反馈（实时弹窗提醒已送达）`
          : `已记录「${feedbackCategory}」反馈`
      );
    } catch (err) {
      onNotify(err instanceof Error ? `发送反馈失败：${err.message}` : '发送反馈失败');
    } finally {
      setSendingFeedback(false);
    }
  };

  const handleExportSelected = async (mode: 'zip' | 'individual') => {
    if (reviewOnlyMode || exportingSelection || !selectedImages.length) return;
    setOpenMenu('none');
    setExportingSelection(true);
    if (mode === 'individual') onNotify('浏览器可能询问是否允许多次下载，请点允许');
    try {
      const { exported, skipped } = await exportSelectedImages(selectedImages, task.title, mode);
      const result = mode === 'zip' ? `已打包 ${exported} 张图片和导出清单` : `已请求下载 ${exported} 张图片和导出清单`;
      onNotify(skipped.length ? `${result}。已跳过：${skipped.join('、')}` : result);
    } catch (err) {
      onNotify(err instanceof Error ? `导出失败：${err.message}` : '导出失败');
    } finally {
      setExportingSelection(false);
    }
  };

  // ==================== EXPORT PRINTABLE CURATOR PROPOSAL BOARD & FULL REVIEW ZIP ====================
  const buildProposalBoardHtml = (imgPathMapper?: (n: CanvasNode, idx: number) => string) => {
    const safe = (s: string) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const pickedImgs =
      selectedNodes.filter((n) => n.imageUrl).length > 0
        ? selectedNodes.filter((n) => n.imageUrl)
        : nodes.filter((n) => n.imageUrl).slice(0, 8);
    const narrative = nodes.find((n) => n.type === 'narrative')?.narrative;
    const dna = dnaNode?.dna;
    const origin = window.location.origin;
    const absUrl = (u?: string) => (!u ? '' : u.startsWith('http') || u.startsWith('data:') ? u : `${origin}${u}`);

    return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${safe(task.title)} · 博物馆文创提案板</title>
<style>
  body { font-family: "Songti SC", "PingFang SC", "Microsoft YaHei", serif; background: #F5F2EA; color: #1A1D1C; margin: 0; padding: 36px; }
  .board { max-width: 1020px; margin: 0 auto; background: #FFFDF9; border: 1px solid #D8CEBC; padding: 40px 44px; box-shadow: 0 12px 40px rgba(0,0,0,0.06); }
  .eyebrow { font-family: sans-serif; font-size: 11px; letter-spacing: 3px; color: #B58E49; text-transform: uppercase; }
  h1 { font-size: 30px; margin: 8px 0 6px; letter-spacing: 1px; }
  .meta { font-family: sans-serif; font-size: 13px; color: #6A6E6B; border-bottom: 1px solid #E8E1D3; padding-bottom: 16px; margin-bottom: 24px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin: 20px 0; }
  .card { border: 1px solid #E5DFD3; background: #fff; padding: 10px; border-radius: 8px; }
  .card img { width: 100%; aspect-ratio: 1 / 1; object-fit: cover; border-radius: 4px; display: block; }
  .card .cap { font-family: sans-serif; font-size: 12px; font-weight: 600; margin-top: 8px; }
  .card .sub { font-family: sans-serif; font-size: 11px; color: #7A7F7C; }
  .story { background: #FAF7F0; border-left: 3px solid #135B56; padding: 16px 20px; margin: 20px 0; font-size: 14px; line-height: 1.8; }
  .swatches { display: flex; gap: 10px; margin-top: 12px; font-family: sans-serif; font-size: 11px; flex-wrap: wrap; }
  .sw { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border: 1px solid #E5DFD3; border-radius: 99px; background: #fff; }
  .dot { width: 12px; height: 12px; border-radius: 50%; display: inline-block; }
  @media print { body { background: #fff; padding: 0; } .board { border: none; box-shadow: none; } }
</style>
</head>
<body>
<div class="board">
  <div class="eyebrow">BOYUN MUSEUM CULTURAL CREATIVE PROPOSAL · 博韵云创</div>
  <h1>${safe(narrative?.seriesNames?.[0] || task.title)}</h1>
  <div class="meta">馆藏出处：${safe(task.museum)} · ${safe(task.dynasty)}「${safe(task.artifactName)}」 ｜ 主创：${safe(currentUserName)} ｜ 导出日期：${new Date().toISOString().slice(0, 10)}</div>
  <div class="story">
    <strong>文化基因与转译叙事：</strong><br/>
    ${safe(narrative?.culturalOrigin || dna?.culturalStory || task.brief)}
    ${narrative?.designTranslation ? `<br/><br/><strong>当代转译逻辑：</strong>${safe(narrative.designTranslation)}` : ''}
    ${dna?.colorPalette?.length ? `<div class="swatches">${dna.colorPalette.map((c) => `<span class="sw"><span class="dot" style="background:${safe(c.hex)}"></span>${safe(c.name)} ${safe(c.hex)}</span>`).join('')}</div>` : ''}
  </div>
  <div class="grid">
    ${pickedImgs.map((n, idx) => `<div class="card"><img src="${safe(imgPathMapper ? imgPathMapper(n, idx) : absUrl(n.imageUrl))}" /><div class="cap">${safe(n.title)}</div><div class="sub">${safe(n.badge)}</div></div>`).join('')}
  </div>
</div>
</body>
</html>`;
  };

  const handleExportProposalBoard = () => {
    setShowExportMenu(false);
    const html = buildProposalBoardHtml();
    triggerBlobDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${task.title.slice(0, 18)}_馆长提案板.html`);
    onNotify('已导出 A4 打印级《博物馆文创提案板》，浏览器打开即可直接给馆长汇报或打印 PDF');
  };

  const handleExportReviewZip = async () => {
    if (packingZip) return;
    setShowExportMenu(false);
    setPackingZip(true);
    onNotify('正在打包整套送审资料包（图片 + 提案板 + 批注工艺清单 + PSD）...');
    try {
      const entries: ZipEntryInput[] = [];
      const cleanName = (s: string) => String(s || '图稿').replace(/[\\/:*?"<>|\r\n]+/g, '_').trim().slice(0, 24);
      const pickedImgs =
        selectedNodes.filter((n) => n.imageUrl && !n.loading).length > 0
          ? selectedNodes.filter((n) => n.imageUrl && !n.loading)
          : nodes.filter((n) => n.imageUrl && !n.loading);

      // Ensure artifact image is always included in the review package
      const exportImgNodes = [...pickedImgs];
      if (artifactNode?.imageUrl && !exportImgNodes.some((n) => n.id === artifactNode.id)) {
        exportImgNodes.unshift(artifactNode);
      }

      const fetchImageBytes = async (url: string): Promise<{ bytes: Uint8Array; ext: string } | null> => {
        try {
          if (url.startsWith('data:')) {
            const match = url.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
            if (!match) return null;
            const ext = match[1].includes('png') ? 'png' : match[1].includes('webp') ? 'webp' : 'jpg';
            const bin = atob(match[2]);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            return { bytes, ext };
          }
          const resp = await fetch(url);
          if (!resp.ok) return null;
          const ct = resp.headers.get('content-type') || '';
          const buf = await resp.arrayBuffer();
          const ext = ct.includes('png') || /\.png($|\?)/i.test(url)
            ? 'png'
            : ct.includes('webp') || /\.webp($|\?)/i.test(url)
              ? 'webp'
              : 'jpg';
          return { bytes: new Uint8Array(buf), ext };
        } catch {
          return null;
        }
      };

      const zipPathByNodeId = new Map<string, string>();
      const usedNames = new Set<string>();
      for (let i = 0; i < exportImgNodes.length; i++) {
        const n = exportImgNodes[i];
        if (!n.imageUrl) continue;
        const fetched = await fetchImageBytes(n.imageUrl);
        if (!fetched) continue;
        const folder =
          n.type === 'artifact'
            ? '02_文物原图'
            : n.role === 'lineart' || n.role === 'pattern'
              ? '03_线稿与纹样'
              : '04_设计方案与深化图';
        let fname = `${folder}/${String(i + 1).padStart(2, '0')}_${cleanName(n.title)}.${fetched.ext}`;
        if (usedNames.has(fname)) {
          fname = `${folder}/${String(i + 1).padStart(2, '0')}_${cleanName(n.title)}_${i}.${fetched.ext}`;
        }
        usedNames.add(fname);
        zipPathByNodeId.set(n.id, fname);
        entries.push({ name: fname, data: fetched.bytes });

        // Also pack true vector .SVG alongside lineart raster for Adobe Illustrator
        if (n.svgUrl) {
          try {
            const svgResp = await fetch(n.svgUrl);
            if (svgResp.ok) {
              const svgText = await svgResp.text();
              if (svgText.includes('<svg')) {
                entries.push({
                  name: `03_线稿与纹样/${String(i + 1).padStart(2, '0')}_${cleanName(n.title)}_闭合矢量.svg`,
                  data: svgText,
                });
              }
            }
          } catch {
            // non-fatal
          }
        }
      }

      // Pack original uploaded meeting notes / design brief attachment if present
      if (task.meetingNotesUrl && task.meetingNotesFile) {
        try {
          const docResp = await fetch(task.meetingNotesUrl);
          if (docResp.ok) {
            const docBytes = new Uint8Array(await docResp.arrayBuffer());
            if (docBytes.length > 0) {
              entries.push({
                name: `01_项目立项附件/${task.meetingNotesFile.replace(/[\\/:*?"<>|]/g, '_')}`,
                data: docBytes,
              });
            }
          }
        } catch {
          // non-fatal
        }
      }

      // 00_Proposal Board HTML with relative local paths inside the ZIP
      const boardHtml = buildProposalBoardHtml((n) => zipPathByNodeId.get(n.id) || n.imageUrl || '');
      entries.push({ name: '00_馆长汇报提案板.html', data: boardHtml });

      // 01_Project Brief, DNA, Review Pins & Proofing Spec Markdown
      const allPins = nodes.flatMap((n) => (n.pins || []).map((p) => ({ card: n.title, ...p })));
      const narrative = nodes.find((n) => n.type === 'narrative')?.narrative;
      const proofing = nodes.find((n) => n.type === 'proofing')?.proofing;
      const mdLines: string[] = [
        `# ${task.title} · 送审与打样资料清单`,
        ``,
        `- **馆藏出处**：${task.museum} · ${task.dynasty}「${task.artifactName}」`,
        `- **文创品类**：${task.category}`,
        `- **核心材质**：${(task.materials || []).join('、') || '待定'}`,
        `- **尺寸与工艺约束**：${task.constraints || '按馆方与工艺师最终复核为准'}`,
        `- **授权范围**：${task.authScope === 'project_only' ? '馆方项目授权（仅限本项目使用）' : '常规内部项目'}`,
        `- **导出人 / 日期**：${currentUserName} · ${new Date().toISOString().slice(0, 10)}`,
        ``,
        `## 一、设计方向与文物基因`,
        dnaNode?.dna?.culturalStory || task.brief || '',
        dnaNode?.dna?.motifs?.length ? `\n- **核心纹样基因**：${dnaNode.dna.motifs.join('、')}` : '',
        dnaNode?.dna?.colorPalette?.length
          ? `- **传统色标**：${dnaNode.dna.colorPalette.map((c) => `${c.name}(${c.hex})`).join('、')}`
          : '',
      ];

      if (task.consistency && (task.consistency.locked || task.consistency.silhouette || task.consistency.immutableElements?.length)) {
        const cp = task.consistency;
        mdLines.push(
          ``,
          `## 产品特征档案（一致性约束）`,
          `- **锁定状态**：${cp.locked ? '已锁定并自动注入生图' : '未锁定'}`,
          cp.silhouette ? `- **核心外形**：${cp.silhouette}` : '',
          cp.motifPlacement ? `- **纹样位置**：${cp.motifPlacement}` : '',
          cp.structureRelation ? `- **结构关系**：${cp.structureRelation}` : '',
          cp.proportion ? `- **比例规范**：${cp.proportion}` : '',
          cp.materialFinish ? `- **材质工艺**：${cp.materialFinish}` : '',
          cp.immutableElements?.length ? `- **不可变元素**：${cp.immutableElements.join('、')}` : '',
          `- **锁定种子 / 参考权重**：Seed=${cp.seedLock || '随机'} / refWeight=${(cp.refWeight ?? 0.85).toFixed(2)}`
        );
      }

      if (narrative) {
        mdLines.push(
          ``,
          `## 二、文化叙事与命名提案`,
          `- **推荐系列命名**：${(narrative.seriesNames || []).join(' / ')}`,
          `- **文物典故**：${narrative.culturalOrigin}`,
          `- **当代转译**：${narrative.designTranslation}`,
          `- **核心卖点**：\n${(narrative.sellingPoints || []).map((s) => `  - ${s}`).join('\n')}`
        );
      }

      if (proofing) {
        mdLines.push(
          ``,
          `## 三、工厂打样工艺说明（需工程与工艺师实测确认）`,
          `- **标题**：${proofing.title}`,
          `- **参考尺寸**：${proofing.dimensions}`,
          `- **材质标准**：${proofing.materialSpec}`,
          `- **表面工艺**：${proofing.surfaceCraft}`,
          `- **色号要求**：${proofing.colorStandard}`,
          `- **包装刀模**：${proofing.packagingSpec}`,
          `- **首样验收清单**：\n${(proofing.qcChecklist || []).map((q) => `  - [ ] ${q}`).join('\n')}`
        );
      }

      if (allPins.length > 0) {
        mdLines.push(
          ``,
          `## 四、审阅批注与修改记录（共 ${allPins.length} 条）`,
          ...allPins.map(
            (p, idx) =>
              `${idx + 1}. [${p.resolved ? '已修改' : '待修改'}] **${p.stage}** · ${p.author}（关联图稿：${p.card}）：${p.content}`
          )
        );
      }

      entries.push({ name: '01_项目说明与批注工艺清单.md', data: mdLines.filter((l) => l !== undefined).join('\n') });

      // 05_PSD for primary/master concept image
      const psdTarget =
        (primarySelected?.imageUrl ? primarySelected : null) ||
        masterNode ||
        exportImgNodes.find((n) => n.type === 'image' && n.imageUrl);
      if (psdTarget?.imageUrl) {
        try {
          const { buildSingleImagePsdBuffer } = await import('../utils/psdExporter');
          const psdRes = await buildSingleImagePsdBuffer({
            imageSrc: psdTarget.imageUrl,
            layerTitle: psdTarget.title,
            projectTitle: task.title,
            task,
            isLineart: psdTarget.role === 'lineart',
          });
          entries.push({
            name: `05_Photoshop精修文件/${cleanName(psdTarget.title)}.psd`,
            data: new Uint8Array(psdRes.buffer),
          });
        } catch {
          // keep ZIP export resilient even if single PSD fails
        }
      }

      const zipBlob = buildZipBlob(entries);
      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      triggerBlobDownload(zipBlob, `${cleanName(task.title)}_送审资料包_${dateStr}.zip`);
      onNotify(`已打包送审资料包（含 ${entries.length} 个文件：提案板、高清图稿、SVG矢量线稿、附件清单与 PSD）`);
    } catch (err) {
      onNotify(err instanceof Error ? `打包失败：${err.message}` : '打包送审资料失败');
    } finally {
      setPackingZip(false);
    }
  };

  // ==================== EXPORT SINGLE NODE PSD & RAW ORIGINAL IMAGE ====================
  const handleQuickExportPsd = async (node: CanvasNode) => {
    if (!node.imageUrl) return;
    try {
      const { buildSingleImagePsdBuffer } = await import('../utils/psdExporter');
      const res = await buildSingleImagePsdBuffer({
        imageSrc: node.imageUrl,
        layerTitle: node.title,
        projectTitle: task.title,
        task,
        isLineart: node.role === 'lineart',
      });
      triggerBlobDownload(new Blob([res.buffer], { type: 'application/octet-stream' }), `${node.title.slice(0, 18)}.psd`);
      onNotify(`已导出「${node.title}」PSD 文件，可直接拖入本地 Photoshop 精修`);
    } catch (err) {
      onNotify(err instanceof Error ? `导出 PSD 失败：${err.message}` : '导出 PSD 失败');
    }
  };

  const handleDownloadOriginalImage = async (node: CanvasNode) => {
    if (!node.imageUrl) return;
    try {
      const resp = await fetch(node.imageUrl);
      const blob = await resp.blob();
      const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
      const safeName = (node.title || '文创成图').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 24);
      triggerBlobDownload(blob, `${safeName}.${ext}`);
      onNotify(`已下载高清原图「${node.title}」`);
    } catch {
      onNotify('下载原图失败，请右键图片另存为');
    }
  };

  // ==================== SILKY WINDOW-LEVEL PAN, CARD DRAG, SHIFT MARQUEE & CURSOR-CENTERED WHEEL ZOOM ====================
  useEffect(() => {
    const scheduleFrame = (fn: () => void) => {
      pendingDragActionRef.current = fn;
      if (dragRafRef.current === null) {
        dragRafRef.current = requestAnimationFrame(() => {
          dragRafRef.current = null;
          const run = pendingDragActionRef.current;
          pendingDragActionRef.current = null;
          if (run) run();
        });
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (marqueeRef.current && viewportRef.current) {
        const rect = viewportRef.current.getBoundingClientRect();
        const curX = e.clientX - rect.left;
        const curY = e.clientY - rect.top;
        marqueeRef.current.curX = curX;
        marqueeRef.current.curY = curY;
        const x = Math.min(marqueeRef.current.startX, curX);
        const y = Math.min(marqueeRef.current.startY, curY);
        const w = Math.abs(curX - marqueeRef.current.startX);
        const h = Math.abs(curY - marqueeRef.current.startY);
        if (w > 4 || h > 4) {
          scheduleFrame(() => setMarqueeBox({ x, y, w, h }));
        }
        return;
      }
      if (nodeDragRef.current) {
        const d = nodeDragRef.current;
        const dist = Math.hypot(e.clientX - d.startClientX, e.clientY - d.startClientY);
        if (!d.moved && dist < 4) return;
        const firstMove = !d.moved;
        d.moved = true;
        suppressNextCardClickRef.current = true;
        const curZoom = zoomRef.current || 1;
        const dx = Math.round((e.clientX - d.startClientX) / curZoom);
        const dy = Math.round((e.clientY - d.startClientY) / curZoom);
        d.lastDx = dx;
        d.lastDy = dy;
        // Pure GPU-composited transform (0 React re-renders, 0 layout reflows, 0 SVG redraws during drag!)
        scheduleFrame(() => {
          if (firstMove && edgeSvgRef.current) {
            edgeSvgRef.current.style.opacity = '0.15';
          }
          for (const it of d.items) {
            if (it.el) {
              it.el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
              it.el.style.willChange = 'transform';
              it.el.style.zIndex = '40';
            }
          }
        });
        return;
      }
      if (panDragRef.current) {
        const p = panDragRef.current;
        const nextX = Math.round(p.origPanX + (e.clientX - p.startX));
        const nextY = Math.round(p.origPanY + (e.clientY - p.startY));
        p.moved = true;
        panRef.current = { x: nextX, y: nextY };
        // Pure GPU-composited canvas pan (0 React re-renders while dragging!)
        scheduleFrame(() => {
          if (worldLayerRef.current) {
            worldLayerRef.current.style.transform = `translate3d(${nextX}px, ${nextY}px, 0) scale(${zoomRef.current})`;
          }
          if (viewportRef.current) {
            viewportRef.current.style.backgroundPosition = `${nextX}px ${nextY}px`;
          }
        });
      }
    };

    const onPointerUp = () => {
      if (dragRafRef.current !== null) {
        cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = null;
        pendingDragActionRef.current = null;
      }
      if (marqueeRef.current) {
        const m = marqueeRef.current;
        marqueeRef.current = null;
        setMarqueeBox(null);
        const x1 = Math.min(m.startX, m.curX);
        const y1 = Math.min(m.startY, m.curY);
        const x2 = Math.max(m.startX, m.curX);
        const y2 = Math.max(m.startY, m.curY);
        if (x2 - x1 > 8 || y2 - y1 > 8) {
          const curZ = zoomRef.current || 1;
          const curP = panRef.current;
          const wx1 = (x1 - curP.x) / curZ;
          const wy1 = (y1 - curP.y) / curZ;
          const wx2 = (x2 - curP.x) / curZ;
          const wy2 = (y2 - curP.y) / curZ;
          const hits = nodesRef.current
            .filter((n) => {
              const nh = n.type === 'dna' ? 740 : n.type === 'narrative' || n.type === 'proofing' ? 440 : 375;
              return !(n.x + n.width < wx1 || n.x > wx2 || n.y + nh < wy1 || n.y > wy2);
            })
            .map((n) => n.id);
          if (hits.length > 0) setSelectedIds(hits);
        }
      }
      if (panDragRef.current) {
        const finishedPan = panDragRef.current;
        panDragRef.current = null;
        setIsDraggingCanvas(false);
        if (finishedPan.moved) {
          // Commit final GPU pan coordinate to React state ONCE on release
          setPan({ ...panRef.current });
        }
      }
      if (nodeDragRef.current) {
        const finished = nodeDragRef.current;
        nodeDragRef.current = null;
        if (edgeSvgRef.current) {
          edgeSvgRef.current.style.opacity = '';
        }
        for (const it of finished.items) {
          if (it.el) {
            it.el.style.transform = '';
            it.el.style.willChange = '';
            it.el.style.zIndex = '';
          }
        }
        if (finished.moved) {
          const { lastDx, lastDy } = finished;
          const itemMap = new Map(finished.items.map((it) => [it.id, it]));
          // Check if dropped into a different stage swimlane so future manual "整理" preserves it
          const liveSections = stageSectionsRef.current;
          const stageUpdates = new Map<string, string>();
          let lastLabel = '';
          let lastTitle = '';
          const validStageIds = new Set<string>(CANVAS_STAGE_DEFS.map((d) => d.key));
          const nextNodes = nodesRef.current.map((n) => {
            const it = itemMap.get(n.id);
            if (!it) return n;
            const nx = Math.round(it.origX + lastDx);
            const ny = Math.round(it.origY + lastDy);
            const movedNode = { ...n, x: nx, y: ny };
            if (liveSections.length > 0) {
              const cx = nx + n.width / 2;
              const hit = liveSections.find((s) => cx >= s.x - 10 && cx <= s.x + s.w + 10 && ny >= s.y - 40);
              if (hit) {
                if (hit.id === 'zone_public' && !n.inPublicZone) {
                  movedNode.inPublicZone = true;
                  stageUpdates.set(n.id, hit.id);
                  lastLabel = hit.label;
                  lastTitle = n.title;
                } else if (hit.id.startsWith('zone_author_') && n.inPublicZone) {
                  movedNode.inPublicZone = false;
                  stageUpdates.set(n.id, hit.id);
                  lastLabel = hit.label;
                  lastTitle = n.title;
                } else if (validStageIds.has(hit.id) && resolveNodeStageKey(n) !== hit.id) {
                  stageUpdates.set(n.id, hit.id);
                  lastLabel = hit.label;
                  lastTitle = n.title;
                  movedNode.customStage = hit.id as CanvasStageKey;
                }
              }
            }
            return movedNode;
          });
          pushUndoSnapshot('移动卡片', finished.beforeNodes, finished.beforeEdges);
          nodesRef.current = nextNodes;
          // Commit final card coordinates to React state ONCE on release!
          setNodes(nextNodes);
          if (stageUpdates.size > 0) {
            onNotify(
              stageUpdates.size === 1
                ? `已记住「${lastTitle.slice(0, 12)}」归入「${lastLabel}」，点「整理」时将保持此分类`
                : `已记住 ${stageUpdates.size} 张卡片的手动分组位置`
            );
          }
        }
        setTimeout(() => {
          suppressNextCardClickRef.current = false;
        }, 40);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      if (dragRafRef.current !== null) {
        cancelAnimationFrame(dragRafRef.current);
        dragRafRef.current = null;
      }
    };
  }, [pushUndoSnapshot]);

  // Ctrl+Z Undo / Ctrl+Shift+Z or Ctrl+Y Redo / Space Lightbox / Delete / Backspace / Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxImage) setLightboxImage(null);
        else if (inspectNodeDraft) setInspectNodeDraft(null);
        else if (restrictedGuardModal) setRestrictedGuardModal(null);
        else if (archiveDraft) setArchiveDraft(null);
        else if (pendingPinDraft) setPendingPinDraft(null);
        else if (activePinPopover) setActivePinPopover(null);
        else if (pointEditModal) setPointEditModal(null);
        else if (lineartModalNode) setLineartModalNode(null);
        else if (patternModalNode) setPatternModalNode(null);
        else if (layoutModalNode) setLayoutModalNode(null);
        else if (studioModal !== 'none') setStudioModal('none');
        else if (compareModalPair) setCompareModalPair(null);
        else if (showQuickArchiveModal) setShowQuickArchiveModal(false);
        else if (showKnowledgeDrawer) setShowKnowledgeDrawer(false);
        else if (showSnapshotsDrawer) setShowSnapshotsDrawer(false);
        else if (showExportMenu) setShowExportMenu(false);
        else if (openMenu !== 'none') setOpenMenu('none');
        else if (pinMode) setPinMode(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (isQuickMode || reviewOnlyMode || savingSnapshot) return;
        setSavingSnapshot(true);
        const safeUrl = (u?: string) => (u && u.startsWith('data:') && u.length > 180000 ? '' : u);
        const cleanNodes = nodesRef.current.map((n) => ({
          ...n,
          imageUrl: safeUrl(n.imageUrl),
          svgUrl: safeUrl(n.svgUrl),
          beforeUrl: safeUrl(n.beforeUrl),
          loading: false,
          loadingText: undefined,
        }));
        void api
          .createTaskSnapshot(taskRef.current.id, '快捷键 Ctrl+S 画布快照', {
            nodes: cleanNodes,
            edges,
            stageSections: stageSectionsRef.current,
            savedAt: Date.now(),
          })
          .then(() => onNotify('已按 Ctrl+S 保存当前完整画布快照（可在右上角「历史回滚」恢复）'))
          .catch((err) => onNotify(err instanceof Error ? `快照保存失败：${err.message}` : '快照保存失败'))
          .finally(() => setSavingSnapshot(false));
        return;
      }

      const target = e.target as HTMLElement | null;
      const inEditable =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (inEditable) return;

      // Space key: instant full-screen Lightbox toggle for selected image card (Figma/Eagle UX)
      const modalOpen = Boolean(
        layoutModalNode ||
          patternModalNode ||
          pointEditModal ||
          lineartModalNode ||
          studioModal !== 'none' ||
          archiveDraft ||
          inspectNodeDraft ||
          restrictedGuardModal ||
          pendingPinDraft ||
          activePinPopover
      );
      if (e.code === 'Space' && !modalOpen) {
        if (lightboxImage) {
          e.preventDefault();
          setLightboxImage(null);
          return;
        }
        const selImg = nodes.find((n) => selectedIds.includes(n.id) && n.imageUrl && !n.loading);
        if (selImg?.imageUrl) {
          e.preventDefault();
          setLightboxImage({ src: selImg.imageUrl, title: selImg.title });
          return;
        }
      }

      if (!modalOpen && (e.ctrlKey || e.metaKey)) {
        const k = e.key.toLowerCase();
        if (k === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
          return;
        }
        if ((k === 'z' && e.shiftKey) || k === 'y') {
          e.preventDefault();
          handleRedo();
          return;
        }
      }

      if (reviewOnlyMode) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.length === 0) return;
        const removable = new Set(
          nodes.filter((n) => selectedIds.includes(n.id) && n.type !== 'artifact' && n.type !== 'dna').map((n) => n.id)
        );
        if (removable.size === 0) return;
        e.preventDefault();
        pushUndoSnapshot('删除卡片');
        markNodesDeleted(removable);
        setNodes((prev) => prev.filter((n) => !removable.has(n.id)));
        setEdges((prev) => prev.filter((ed) => !removable.has(ed.from) && !removable.has(ed.to)));
        setSelectedIds((prev) => prev.filter((id) => !removable.has(id)));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    reviewOnlyMode,
    selectedIds,
    nodes,
    lightboxImage,
    inspectNodeDraft,
    restrictedGuardModal,
    archiveDraft,
    pendingPinDraft,
    activePinPopover,
    pointEditModal,
    lineartModalNode,
    patternModalNode,
    layoutModalNode,
    studioModal,
    compareModalPair,
    showQuickArchiveModal,
    showKnowledgeDrawer,
    showSnapshotsDrawer,
    showExportMenu,
    openMenu,
    pinMode,
    handleUndo,
    handleRedo,
    pushUndoSnapshot,
  ]);

  // Auto fit-to-view once on initial project open so small laptop viewports never clip cards
  useEffect(() => {
    if (autoFittedTaskRef.current === task.id) return;
    autoFittedTaskRef.current = task.id;
    const t = window.setTimeout(() => {
      handleFitAll();
    }, 180);
    return () => window.clearTimeout(t);
  }, [task.id, handleFitAll]);

  // Direct Mouse-Wheel Zoom centered right on the cursor (no Ctrl key required!)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      // Allow natural scrolling inside floating popovers/menus if any
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-canvas-ui]')) return;
      e.preventDefault();

      const rect = el.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const oldZoom = zoomRef.current;
      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      const nextZoom = Number(Math.max(0.25, Math.min(2.0, oldZoom * factor)).toFixed(3));
      if (nextZoom === oldZoom) return;

      const oldPan = panRef.current;
      const ratio = nextZoom / oldZoom;
      const nextPanX = Math.round(mouseX - (mouseX - oldPan.x) * ratio);
      const nextPanY = Math.round(mouseY - (mouseY - oldPan.y) * ratio);

      zoomRef.current = nextZoom;
      panRef.current = { x: nextPanX, y: nextPanY };
      setZoom(nextZoom);
      setPan({ x: nextPanX, y: nextPanY });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isQuickMode || !task.id || cloudHydratedTaskRef.current !== task.id) return;
    const vp = viewportRef.current;
    if (!vp) return;
    const now = Date.now();
    const last = lastCursorSendRef.current;
    const activity: 'moving' | 'dragging' = nodeDragRef.current ? 'dragging' : 'moving';
    if (now - last.ts < 110 && last.activity === activity) return;
    const rect = vp.getBoundingClientRect();
    const worldX = Math.round((e.clientX - rect.left - panRef.current.x) / zoomRef.current);
    const worldY = Math.round((e.clientY - rect.top - panRef.current.y) / zoomRef.current);
    if (
      last.activity === activity &&
      Math.abs(worldX - last.x) < 4 &&
      Math.abs(worldY - last.y) < 4 &&
      now - last.ts < 2500
    ) {
      return;
    }
    const activeNodeId = selectedIdsRef.current[0] || '';
    lastCursorSendRef.current = { ts: now, x: worldX, y: worldY, activity, nodeId: activeNodeId };
    void api
      .updateCanvasPresence(task.id, {
        cursorX: worldX,
        cursorY: worldY,
        activeNodeId,
        activity,
      })
      .catch(() => {});
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-canvas-ui]')) return;
    // Middle-mouse button pans anywhere; left-click pans on any empty canvas space outside cards
    const isMiddle = e.button === 1;
    if (!isMiddle && target?.closest('[data-canvas-card]')) return;
    if (e.button !== 0 && !isMiddle) return;

    e.preventDefault();
    if (followingUserId) setFollowingUserId(null);
    setOpenMenu('none');
    setShowExportMenu(false);
    setActivePinPopover(null);
    // Shift + left-drag on empty canvas draws a rubber-band multi-selection box!
    if (!isMiddle && e.shiftKey && viewportRef.current) {
      const rect = viewportRef.current.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      marqueeRef.current = { startX: sx, startY: sy, curX: sx, curY: sy };
      return;
    }
    if (!isMiddle) setSelectedIds([]);
    panDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origPanX: panRef.current.x,
      origPanY: panRef.current.y,
    };
    setIsDraggingCanvas(true);
  };

  const loadSnapshots = async () => {
    if (isQuickMode) return;
    setLoadingSnapshots(true);
    try {
      const res = await api.getTaskSnapshots(task.id);
      setSnapshots(res.snapshots || []);
    } catch {
      setSnapshots([]);
    } finally {
      setLoadingSnapshots(false);
    }
  };

  const totalPinCount = useMemo(
    () => nodes.reduce((acc, n) => acc + (n.pins?.filter((p) => !p.resolved).length || 0), 0),
    [nodes]
  );

  // Auto-detecting 6-step beginner workflow coach based on real canvas progress
  const guideProgress = useMemo(() => {
    const hasArtifact = Boolean(artifactNode?.imageUrl || task.artifactImage);
    const hasAnalyzedDna = Boolean(dnaNode?.dna?.analyzedByAi);
    const hasLineart = nodes.some((n) => n.role === 'lineart' && Boolean(n.imageUrl) && !n.loading);
    const hasConcept = nodes.some(
      (n) => (n.role === 'concept' || n.role === 'series') && Boolean(n.imageUrl) && !n.loading
    );
    const hasMaster = nodes.some((n) => Boolean(n.isMaster) && Boolean(n.imageUrl));
    const hasRefined = nodes.some(
      (n) =>
        (n.role === 'edited' || n.role === 'material' || n.role === 'pattern') &&
        Boolean(n.imageUrl) &&
        !n.loading
    );
    const hasDeepened = nodes.some(
      (n) =>
        (n.role === 'multiview' || n.role === 'exploded' || n.role === 'packaging' || n.role === 'scene') &&
        Boolean(n.imageUrl) &&
        !n.loading
    ) || nodes.some((n) => n.type === 'proofing' && !n.loading);

    const stepDone = [
      hasArtifact && (hasAnalyzedDna || hasLineart || hasConcept),
      hasLineart,
      hasConcept && hasMaster,
      hasRefined || totalPinCount > 0,
      hasDeepened,
      false,
    ];
    const autoStepIdx = stepDone.findIndex((d) => !d);
    return {
      hasArtifact,
      stepDone,
      autoStepIdx: autoStepIdx === -1 ? 5 : autoStepIdx,
    };
  }, [artifactNode, task.artifactImage, dnaNode, nodes, totalPinCount]);

  // Reset manual step override when canvas progress moves forward naturally
  const prevAutoStepRef = useRef<number>(guideProgress.autoStepIdx);
  useEffect(() => {
    if (guideProgress.autoStepIdx > prevAutoStepRef.current) {
      setGuideManualStep(null);
    }
    prevAutoStepRef.current = guideProgress.autoStepIdx;
  }, [guideProgress.autoStepIdx]);

  const activeGuideIdx = guideManualStep !== null ? guideManualStep : guideProgress.autoStepIdx;

  const guideStepItems = [
    {
      title: guideProgress.hasArtifact ? '识图解构文物基因' : '上传文物原型图',
      desc: guideProgress.hasArtifact
        ? '文物原图已就位！点「AI 深度识图」拆解核心纹样基因与传统色卡，后续生图会自动锚定。'
        : '先点击右上角「拖入参考图」或直接把电脑里的文物图片拖进画布开始创作。',
      ctaLabel: guideProgress.hasArtifact ? (analyzingDna ? '正在识图...' : '立即 AI 深度识图') : '上传文物原图',
      disabled: analyzingDna || reviewOnlyMode,
      onAction: () => {
        if (!guideProgress.hasArtifact) {
          fileInputRef.current?.click();
        } else {
          void handleAnalyzeArtifactDna();
        }
      },
    },
    {
      title: '提取白描线稿（可导 SVG / PSD）',
      desc: '先从文物原图提纯黑白线稿；线稿出图后点卡片右下角「导出线稿」可直接导给 PS/Procreate 或 Illustrator。',
      ctaLabel: '一键从原图提线稿',
      disabled: !artifactNode?.imageUrl || reviewOnlyMode,
      onAction: () => {
        if (artifactNode?.imageUrl) {
          setSelectedIds([artifactNode.id]);
          void handleExtractLineartOrPattern(artifactNode, 'lineart');
        }
      },
    },
    {
      title: '生成概念方案并锁定主基准',
      desc: '点基因卡下方推荐方向，或在底部输入框直接说大白话出方案；挑出最满意的图点底部「基准 ★」锁定。',
      ctaLabel: '去底部输入创意想法',
      disabled: reviewOnlyMode,
      onAction: () => {
        if (artifactNode) setSelectedIds([artifactNode.id]);
        commandInputRef.current?.focus();
      },
    },
    {
      title: '局部精修 / 材质试穿 / 批注',
      desc: '双击主方案可「指哪改哪」局部改稿；点底部「材质试衣间」锁器型换材质，或点「批注」扎钉记录修改意见。',
      ctaLabel: '对主方案指哪改哪',
      disabled: !(masterNode?.imageUrl || primarySelected?.imageUrl) || reviewOnlyMode,
      onAction: () => {
        const target = primarySelected?.imageUrl ? primarySelected : masterNode;
        if (target?.imageUrl) {
          setSelectedIds([target.id]);
          setPointEditModal({ node: target });
        }
      },
    },
    {
      title: '展陈深化、三视图与打样工艺单',
      desc: '选中主方案点底部「展陈与落地」，可一键出同源三视图、爆炸拆分图、配套礼盒、工艺单或进精修排版画布。',
      ctaLabel: '打开「展陈与落地」菜单',
      disabled: !(masterNode?.imageUrl || primarySelected?.imageUrl),
      onAction: () => {
        const target = primarySelected?.imageUrl ? primarySelected : masterNode;
        if (target) {
          setSelectedIds([target.id]);
          setOpenMenu('scene_land');
        }
      },
    },
    {
      title: '沉淀知识库 & 打包送审交付',
      desc: '点定稿图右上角书签确认沉淀知识库，再点顶部「导出 / 打包」一键下载送审资料包（.ZIP）走线下审批或发厂。',
      ctaLabel: packingZip ? '正在打包...' : '一键打包送审资料 (.ZIP)',
      disabled: packingZip,
      onAction: () => void handleExportReviewZip(),
    },
  ];
  const currentGuideStep = guideStepItems[activeGuideIdx] || guideStepItems[0];

  return (
    <div
      className="h-full w-full flex flex-col bg-[#F4F3EF] relative overflow-hidden select-none"
      onDragEnter={(e) => {
        e.preventDefault();
        dragDepthRef.current += 1;
        setIsDragOverFile(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setIsDragOverFile(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepthRef.current = 0;
        setIsDragOverFile(false);
        void handleUploadImageFiles(Array.from(e.dataTransfer.files || []));
      }}
    >
      {/* ==================== TOP SLIM FLOATING HEADER ==================== */}
      <header className="h-12 shrink-0 px-3 bg-white/95 backdrop-blur-md border-b border-[#1A1D1C]/[0.07] flex items-center justify-between gap-2 z-30">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-[#545956] hover:text-[#1A1D1C] hover:bg-black/[0.04] cursor-pointer shrink-0 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            返回
          </button>
          <span className="h-4 w-px bg-black/10 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                title={task.title}
                className="text-xs font-semibold text-[#1A1D1C] truncate max-w-[120px] lg:max-w-[180px] 2xl:max-w-[280px]"
              >
                {task.title}
              </span>
              <span className="hidden xl:inline-flex px-1.5 py-0.5 rounded bg-[#135B56]/10 text-[#135B56] text-[10px] font-semibold shrink-0 whitespace-nowrap">
                自由画布
              </span>
            </div>
          </div>

          <div className="hidden md:block shrink-0">
            <WorkbenchModelSwitcher
              models={models}
              selectedModelId={selectedModelId}
              selectedModelVersion={selectedSubModelName}
              thinkingEffort={thinkingEffort}
              isAutoRouted={autoRouteEnabled}
              onResetAutoRoute={() => {
                setAutoRouteEnabled(true);
                try {
                  localStorage.removeItem('boyun_manual_model_pref');
                } catch {
                  // ignore
                }
                onNotify('已恢复自动推荐模型');
              }}
              onSelectModel={(pid, mVer, dispLabel, eff) => {
                setSelectedModelId(pid);
                setSelectedSubModelName(mVer);
                setThinkingEffort(eff);
                setAutoRouteEnabled(false);
                try {
                  localStorage.setItem(
                    'boyun_manual_model_pref',
                    JSON.stringify({ providerId: pid, modelVersion: mVer, displayLabel: dispLabel, effort: eff })
                  );
                } catch {
                  // ignore
                }
              }}
              onOpenModelCenter={() => onJumpToModels?.()}
            />
          </div>
        </div>

        {/* Right Clean Utility Strip (collaborators + actions) */}
        <div className="flex items-center gap-1.5 shrink-0">
          {!isQuickMode && (onlineCollaborators.length > 0 || taskCollaborators.length > 1) && (
            <div className="hidden lg:inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#F4F8F7] border border-[#135B56]/18 text-[11px] text-[#135B56]">
              <div className="flex items-center -space-x-1">
                {(onlineCollaborators.length > 0
                  ? onlineCollaborators.slice(0, 5).map((c) => ({
                      id: c.userId,
                      name: c.name,
                      initials: c.avatarInitials,
                      color: c.color,
                      online: true,
                      isSelf: c.userId === currentUserId,
                      collab: c,
                    }))
                  : taskCollaborators.slice(0, 5).map((m, idx) => ({
                      id: m.id,
                      name: m.name,
                      initials: m.avatarInitials,
                      color: idx === 0 ? '#1A201F' : '#135B56',
                      online: false,
                      isSelf: m.id === currentUserId,
                      collab: null as CanvasCollaborator | null,
                    }))
                ).map((item) => {
                  const isFollowing = followingUserId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!item.online || item.isSelf}
                      onClick={() => {
                        if (!item.collab || item.isSelf) return;
                        if (isFollowing) {
                          setFollowingUserId(null);
                          onNotify(`已退出跟随「${item.name}」的视角`);
                        } else {
                          setFollowingUserId(item.id);
                          focusOnCollaborator(item.collab);
                          onNotify(`正在跟随「${item.name}」的画布视角（拖拽空白处自动退出）`);
                        }
                      }}
                      title={
                        item.isSelf
                          ? `${item.name}（本人 · 当前在线）`
                          : item.online
                            ? isFollowing
                              ? `正在跟随「${item.name}」的视角（点击退出）`
                              : `${item.name} 在线 · 点击定位并跟随 TA 的视角`
                            : `${item.name}（项目协作者 · 当前离线）`
                      }
                      style={{ backgroundColor: item.color }}
                      className={`relative w-5 h-5 rounded-full text-white text-[9.5px] font-semibold flex items-center justify-center transition-transform ${
                        isFollowing
                          ? 'ring-2 ring-offset-1 ring-[#135B56] scale-110 z-10 cursor-pointer'
                          : item.online && !item.isSelf
                            ? 'ring-2 ring-white hover:scale-110 hover:z-10 cursor-pointer'
                            : 'ring-2 ring-white cursor-default'
                      }`}
                    >
                      {item.initials.slice(0, 1)}
                      {item.online && (
                        <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-1 ring-white" />
                      )}
                    </button>
                  );
                })}
              </div>
              <span
                title={
                  `项目协作者：${taskCollaborators.map((m, i) => `${m.name}${i === 0 ? '（主负责）' : ''}`).join('、') || assignee.name}` +
                  (onlineCollaborators.length > 0
                    ? `\n当前在线：${onlineCollaborators.map((c) => c.name).join('、')}（点击同事头像可跟随视角）`
                    : '')
                }
                className="font-medium whitespace-nowrap inline-flex items-center gap-1 pl-0.5"
              >
                {otherOnlineCollaborators.length > 0 ? (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    {onlineCollaborators.length}人实时协作中
                  </>
                ) : (
                  <>
                    <Users className="w-3 h-3" />
                    {taskCollaborators.length > 1
                      ? `${taskCollaborators.length}人协作 · ${onlineCollaborators.length || 1}人在线`
                      : '画布在线'}
                  </>
                )}
              </span>
              <button
                type="button"
                onClick={() => setShowCollabCursors((v) => !v)}
                title={showCollabCursors ? '隐藏协作者实时鼠标光标' : '显示协作者实时鼠标光标'}
                className={`ml-0.5 p-1 rounded-md transition-colors cursor-pointer ${
                  showCollabCursors
                    ? 'bg-[#135B56]/12 text-[#135B56] hover:bg-[#135B56]/20'
                    : 'text-[#8C877E] hover:bg-black/[0.05]'
                }`}
              >
                <MousePointer2 className="w-3 h-3" />
              </button>
            </div>
          )}
          {isStrictReviewer ? (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-[#FEF3C7] text-[#B45309] border border-[#F59E0B]/40 whitespace-nowrap">
              <Lock className="w-3 h-3" />
              审核 · 只读批注
            </span>
          ) : isGroupOrPublicViewer ? (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-[#EEF2FF] text-[#3730A3] border border-[#C7D2FE] whitespace-nowrap">
              <Lock className="w-3 h-3" />
              {task.visibilityScope === 'public_shared' ? '公共共享 · 只读参考' : '同组共享 · 只读参考'}
            </span>
          ) : isReviewingOthers ? (
            <button
              type="button"
              onClick={() => setReviewOnlyMode((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                reviewOnlyMode
                  ? 'bg-[#FEF3C7] text-[#B45309] border border-[#F59E0B]/40'
                  : 'bg-[#E9F3F1] text-[#135B56] border border-[#135B56]/25'
              }`}
            >
              <Lock className="w-3 h-3" />
              {reviewOnlyMode ? '只读审阅 · 切编辑' : '主管编辑中'}
            </button>
          ) : null}

          {!isQuickMode && currentUserRole === 'designer' && !isGroupOrPublicViewer && (
            <button
              type="button"
              onClick={() => setShowFeedbackModal(true)}
              title="向设计主管发起反向反馈、改稿复核请示或延期申请"
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium text-[#3730A3] bg-[#EEF2FF] border border-[#C7D2FE] hover:bg-[#E0E7FF] cursor-pointer whitespace-nowrap"
            >
              <MessageSquareReply className="w-3.5 h-3.5" />
              反馈主管
            </button>
          )}

          {!isStrictReviewer && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium text-[#1A1D1C] bg-[#FAF8F4] border border-black/[0.08] hover:border-[#135B56]/40 cursor-pointer whitespace-nowrap"
            >
              <ImagePlus className="w-3.5 h-3.5 text-[#135B56]" />
              <span className="hidden xl:inline">拖入参考图</span>
              <span className="xl:hidden">传图</span>
            </button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const picked = Array.from(e.target.files || []);
              e.target.value = '';
              void handleUploadImageFiles(picked);
            }}
          />
          <input
            ref={sampleUploadInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const picked = Array.from(e.target.files || []);
              e.target.value = '';
              void handleUploadImageFiles(picked, sampleTargetNodeRef.current);
            }}
          />

          {!isQuickMode && task.meetingNotesFile && task.meetingNotesUrl && (
            <a
              href={task.meetingNotesUrl}
              target="_blank"
              rel="noreferrer"
              download={task.meetingNotesFile}
              title={`下载会议纪要 / 设计要求：${task.meetingNotesFile}`}
              className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium text-[#135B56] bg-[#E9F3F1]/80 hover:bg-[#D4EAE6] border border-[#135B56]/15 max-w-[150px]"
            >
              <Paperclip className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">会议纪要</span>
            </a>
          )}

          {(() => {
            const relatedCount = existingKnowledge.filter(
              (a) =>
                (task.museum && a.museum === task.museum) ||
                (task.category && a.category && a.category.includes(task.category.slice(0, 2)))
            ).length;
            return (
              <button
                type="button"
                onClick={() => setShowKnowledgeDrawer(true)}
                title={relatedCount > 0 ? `已匹配 ${relatedCount} 份同馆/同品类参考资产，点击查看并引入` : '打开知识库抽屉'}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium text-[#545956] hover:text-[#1A1D1C] hover:bg-black/[0.04] cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5" />
                知识库
                {relatedCount > 0 && (
                  <span className="hidden 2xl:inline px-1.5 py-0.2 rounded-full bg-[#E9F3F1] text-[#135B56] text-[10px] font-semibold">
                    推荐 {relatedCount}
                  </span>
                )}
              </button>
            );
          })()}

          {isQuickMode && tasks.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuickArchiveTargetId(tasks[0]?.id || '');
                setShowQuickArchiveModal(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium text-[#135B56] bg-[#E9F3F1] hover:bg-[#D4EAE6] cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              归档到项目
            </button>
          )}

          {!isQuickMode && (
            <>
              <button
                type="button"
                onClick={() => setShowRefMaterialDrawer(true)}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium text-[#545956] hover:text-[#135B56] hover:bg-[#135B56]/[0.06] cursor-pointer whitespace-nowrap"
                title="管理本项目参考素材（批量上传、来源说明、正/侧/细节视角标记与检索带入画布）"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>参考素材</span>
                {(task.referenceMaterials?.length || 0) > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#135B56]/10 text-[#135B56] text-[10px] font-semibold">
                    {task.referenceMaterials?.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowReviewProofingDrawer(true)}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium text-[#545956] hover:text-[#135B56] hover:bg-[#135B56]/[0.06] cursor-pointer whitespace-nowrap"
                title="管理正式稿版本、公司/馆方评审结论与多轮工厂打样定样台账"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>审稿打样</span>
                {((task.revisionNotes || []).filter((r) => !r.resolved).length > 0 ||
                  (task.sampleRecords || []).some((s) => s.isFinalConfirmed)) && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-semibold ${
                      (task.sampleRecords || []).some((s) => s.isFinalConfirmed)
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {(task.sampleRecords || []).some((s) => s.isFinalConfirmed)
                      ? '已定样'
                      : `${(task.revisionNotes || []).filter((r) => !r.resolved).length}待改`}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowSnapshotsDrawer(true);
                  void loadSnapshots();
                }}
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium text-[#545956] hover:text-[#1A1D1C] hover:bg-black/[0.04] cursor-pointer whitespace-nowrap"
              >
                <History className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">历史回滚</span>
                <span className="xl:hidden">历史</span>
              </button>
            </>
          )}

          <div className="relative" data-canvas-ui="true">
            <button
              type="button"
              disabled={packingZip}
              onClick={() => setShowExportMenu((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0F4945] text-white text-[11px] font-medium cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {packingZip ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Archive className="w-3.5 h-3.5" />}
              {packingZip ? '打包中...' : '导出 / 打包'}
              <ChevronDown className="w-3 h-3 opacity-80" />
            </button>
            {showExportMenu && (
              <div className="absolute right-0 top-10 w-[260px] rounded-2xl bg-white text-[#1A1D1C] shadow-2xl border border-black/10 p-1.5 space-y-1 z-50">
                <button
                  type="button"
                  onClick={() => void handleExportReviewZip()}
                  className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[#E9F3F1] cursor-pointer group"
                >
                  <div className="text-xs font-semibold text-[#135B56] flex items-center gap-1.5">
                    <Archive className="w-3.5 h-3.5" />
                    一键打包送审资料包（.ZIP）
                  </div>
                  <div className="text-[10.5px] text-[#545956] mt-0.5 leading-snug">
                    含提案板、高清方案图、线稿、工艺批注清单与 PSD，直接外发走线下审批/打样
                  </div>
                </button>
                <button
                  type="button"
                  onClick={handleExportProposalBoard}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#F4F3EF] cursor-pointer"
                >
                  <div className="text-xs font-semibold text-[#1A1D1C] flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[#545956]" />
                    仅导出馆长提案板（HTML / 打印 PDF）
                  </div>
                  <div className="text-[10.5px] text-[#7A7F7C] mt-0.5">
                    A4 排版汇总文化叙事、传统色标与核心方案
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ==================== INFINITE VISUAL DOT-GRID CANVAS ==================== */}
      <div
        ref={viewportRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        className={`flex-1 min-h-0 relative overflow-hidden touch-none ${
          isDraggingCanvas ? 'cursor-grabbing' : pinMode ? 'cursor-crosshair' : 'cursor-grab'
        }`}
        style={{
          backgroundColor: '#F3F1EC',
          backgroundImage: 'radial-gradient(rgba(26,29,28,0.12) 1.15px, transparent 1.15px)',
          backgroundSize: `${Math.max(10, Math.round(22 * zoom))}px ${Math.max(10, Math.round(22 * zoom))}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`,
        }}
      >
        {/* Follow Teammate Viewport Banner (即时设计 / Figma style) */}
        {followingUserId && (() => {
          const followed = otherOnlineCollaborators.find((c) => c.userId === followingUserId);
          if (!followed) return null;
          return (
            <div
              data-canvas-ui="true"
              style={{ borderColor: followed.color, backgroundColor: `${followed.color}14` }}
              className="absolute top-3 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-2 px-3 py-1.5 rounded-full backdrop-blur-md border shadow-sm text-[11.5px] font-medium"
            >
              <span
                style={{ backgroundColor: followed.color }}
                className="w-2 h-2 rounded-full animate-pulse"
              />
              <span style={{ color: followed.color }}>
                正在跟随「{followed.name}」的视角
              </span>
              <button
                type="button"
                onClick={() => setFollowingUserId(null)}
                className="px-2 py-0.5 rounded-full bg-white/90 text-[#1A1D1C] text-[10.5px] hover:bg-white cursor-pointer border border-black/10"
              >
                退出跟随
              </button>
            </div>
          );
        })()}

        {/* Subtle top-left quick stats & multi-person focus filter bar */}
        <div data-canvas-ui="true" className="absolute top-3 left-3.5 z-20 flex flex-col items-start gap-1.5 pointer-events-none">
          <div className="pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/90 backdrop-blur-md border border-black/[0.07] shadow-xs text-[11px] text-[#545956]">
            <span>画布节点 <strong className="text-[#1A1D1C]">{nodes.length}</strong></span>
            {loadingNodeCount > 0 && (
              <>
                <span className="w-px h-3 bg-black/10" />
                <span className="inline-flex items-center gap-1 text-[#135B56] font-semibold">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  生成中 {loadingNodeCount} 张
                </span>
              </>
            )}
            {!isQuickMode && cloudSyncState === 'saving' && (
              <>
                <span className="w-px h-3 bg-black/10" />
                <span className="inline-flex items-center gap-1 text-[#6B7280]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  云端同步中
                </span>
              </>
            )}
            {!isQuickMode && cloudSyncState === 'saved' && (
              <>
                <span className="w-px h-3 bg-black/10" />
                <span className="inline-flex items-center gap-1 text-[#135B56] font-medium" title="画布排布、连线与工艺文字卡已保存至服务器，换电脑或主管打开自动同步">
                  <Cloud className="w-3 h-3" />
                  已云端同步
                </span>
              </>
            )}
            {totalPinCount > 0 && (
              <>
                <span className="w-px h-3 bg-black/10" />
                <span className="text-[#D97706] font-medium">待处理批注 {totalPinCount}</span>
              </>
            )}
            {!isQuickMode && (
              <>
                <span className="w-px h-3 bg-black/10" />
                <button
                  type="button"
                  onClick={() => setShowFeatureProfileModal(true)}
                  className={`inline-flex items-center gap-1 font-medium cursor-pointer hover:underline ${
                    task.consistency?.locked ? 'text-[#B45309]' : 'text-[#545956]'
                  }`}
                  title="查看或编辑 7 项产品特征档案（锁定后生图自动注入一致性约束）"
                >
                  <ShieldCheck className="w-3 h-3" />
                  {task.consistency?.locked ? '特征档案已锁' : '特征档案'}
                </button>
              </>
            )}
            <span className="w-px h-3 bg-black/10 hidden sm:inline" />
            <span className="text-[#868B87] hidden sm:inline">
              滚轮缩放 · 拖拽空白平移 · Shift 拖框多选 · 空格看大图
            </span>
          </div>
          {!isQuickMode && (taskCollaborators.length > 1 || distinctCardAuthors.length > 1) && (
            <div className="pointer-events-auto inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/92 backdrop-blur-md border border-black/[0.07] shadow-xs text-[10.5px]">
              <span className="text-[#868B87] pl-1 pr-0.5">视角降噪:</span>
              {[
                { id: 'all', label: '全部' },
                { id: 'mine', label: '只看我的' },
                { id: 'public', label: '公共交付区' },
                ...distinctCardAuthors
                  .filter((name) => name !== currentUserName)
                  .slice(0, 4)
                  .map((name) => ({ id: name, label: name })),
              ].map((pill) => {
                const active = authorFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setAuthorFilter(pill.id)}
                    className={`px-2 py-0.5 rounded-full font-medium cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#135B56] text-white'
                        : 'text-[#545956] hover:bg-black/[0.05]'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Non-Intrusive Auto-Advancing Beginner Workflow Coach Card (dismissible via × or 不再提示) */}
        {guideVisible && !reviewOnlyMode && (
          <div
            data-canvas-ui="true"
            className="absolute top-[52px] left-3.5 z-20 w-[288px] rounded-2xl bg-white/95 backdrop-blur-md border border-[#135B56]/20 shadow-[0_10px_30px_rgba(26,29,28,0.1)] p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="px-1.5 py-0.5 rounded-md bg-[#E9F3F1] text-[#135B56] text-[10px] font-bold shrink-0">
                  新手引导 {activeGuideIdx + 1}/6
                </span>
                {guideProgress.stepDone[activeGuideIdx] && (
                  <span className="text-[10px] text-[#10B981] font-semibold">✓ 已完成</span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setGuideVisible(false);
                    try {
                      localStorage.setItem('boyun_canvas_guide_dismissed', '1');
                    } catch {
                      // ignore
                    }
                    onNotify('已关闭新手引导，随时可点右上角「?」重新打开');
                  }}
                  className="text-[10.5px] text-[#868B87] hover:text-[#1A1D1C] cursor-pointer"
                >
                  不再提示
                </button>
                <button
                  type="button"
                  title="暂时关闭引导"
                  onClick={() => setGuideVisible(false)}
                  className="p-0.5 rounded hover:bg-black/5 text-[#868B87] hover:text-[#1A1D1C] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Clickable 6-step progress segments */}
            <div className="grid grid-cols-6 gap-1">
              {guideStepItems.map((st, i) => {
                const isDone = guideProgress.stepDone[i];
                const isCur = i === activeGuideIdx;
                return (
                  <button
                    key={st.title}
                    type="button"
                    title={`第 ${i + 1} 步：${st.title}`}
                    onClick={() => setGuideManualStep(i)}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      isCur
                        ? 'bg-[#135B56]'
                        : isDone
                          ? 'bg-[#135B56]/45 hover:bg-[#135B56]/70'
                          : 'bg-black/10 hover:bg-black/20'
                    }`}
                  />
                );
              })}
            </div>

            <div>
              <div className="text-xs font-bold text-[#1A1D1C]">{currentGuideStep.title}</div>
              <p className="text-[11px] text-[#545956] leading-relaxed mt-1">{currentGuideStep.desc}</p>
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                disabled={currentGuideStep.disabled}
                onClick={currentGuideStep.onAction}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0F4945] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-45 transition-colors"
              >
                <Sparkles className="w-3 h-3" />
                {currentGuideStep.ctaLabel}
              </button>
              <div className="inline-flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  disabled={activeGuideIdx === 0}
                  title="上一步提示"
                  onClick={() => setGuideManualStep(Math.max(0, activeGuideIdx - 1))}
                  className="p-1 rounded-lg hover:bg-black/5 text-[#545956] disabled:opacity-30 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={activeGuideIdx === guideStepItems.length - 1}
                  title="下一步提示"
                  onClick={() => setGuideManualStep(Math.min(guideStepItems.length - 1, activeGuideIdx + 1))}
                  className="p-1 rounded-lg hover:bg-black/5 text-[#545956] disabled:opacity-30 cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Always-Visible Top-Right Undo/Redo, Zoom & Fit Controls */}
        <div
          data-canvas-ui="true"
          className="absolute top-3 right-3.5 z-20 flex items-center gap-1 bg-white/95 backdrop-blur-md rounded-xl border border-black/[0.08] shadow-sm p-1 text-[11px] text-[#545956]"
        >
          <button
            type="button"
            disabled={!historyMeta.canUndo || reviewOnlyMode}
            title="撤销上一步画布操作 (Ctrl+Z)"
            onClick={handleUndo}
            className="px-2 h-7 rounded-lg hover:bg-black/5 flex items-center gap-1 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed font-medium"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">回退</span>
          </button>
          <button
            type="button"
            disabled={!historyMeta.canRedo || reviewOnlyMode}
            title="重做 (Ctrl+Shift+Z)"
            onClick={handleRedo}
            className="w-7 h-7 rounded-lg hover:bg-black/5 flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <span className="w-px h-4 bg-black/10 mx-0.5" />
          <button
            type="button"
            title="缩小"
            onClick={() => setZoom((z) => Number(Math.max(0.25, z - 0.12).toFixed(2)))}
            className="w-7 h-7 rounded-lg hover:bg-black/5 flex items-center justify-center cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="w-10 text-center font-mono text-[11px]">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            title="放大"
            onClick={() => setZoom((z) => Number(Math.min(2.0, z + 0.12).toFixed(2)))}
            className="w-7 h-7 rounded-lg hover:bg-black/5 flex items-center justify-center cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <span className="w-px h-4 bg-black/10 mx-0.5" />
          <button
            type="button"
            title="全景居中适应画布"
            onClick={handleFitAll}
            className="px-2 h-7 rounded-lg hover:bg-black/5 flex items-center gap-1 cursor-pointer font-medium"
          >
            <Expand className="w-3.5 h-3.5" />
            <span>全景</span>
          </button>
          {!reviewOnlyMode && selectedImages.length > 0 && (
            <div className="relative">
              <button type="button" disabled={exportingSelection} aria-expanded={openMenu === 'exportSelected'}
                onClick={() => setOpenMenu((menu) => menu === 'exportSelected' ? 'none' : 'exportSelected')}
                className="flex h-7 items-center gap-1 whitespace-nowrap rounded-lg px-2 font-medium text-[#135B56] hover:bg-[#E9F3F1] disabled:opacity-50">
                {exportingSelection ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                导出选中（{selectedImages.length}）
              </button>
              {openMenu === 'exportSelected' && (
                <div className="absolute right-0 top-9 z-50 w-52 rounded-xl border border-black/10 bg-white p-1.5 shadow-xl">
                  <button type="button" onClick={() => void handleExportSelected('zip')}
                    className="block w-full rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-[#E9F3F1]">
                    合并为 ZIP
                  </button>
                  <button type="button" onClick={() => void handleExportSelected('individual')}
                    className="block w-full rounded-lg px-3 py-2 text-left text-xs font-medium hover:bg-[#E9F3F1]">
                    逐张下载
                    <span className="mt-1 block text-[11px] font-normal text-[#6B706D]">将保存到浏览器下载目录</span>
                  </button>
                </div>
              )}
            </div>
          )}
          <div className="relative">
            <button
              type="button"
              title="选择画布整理排布方式"
              onClick={() => setOpenMenu((m) => (m === 'tidy' ? 'none' : 'tidy'))}
              className={`px-2 h-7 rounded-lg flex items-center gap-1 cursor-pointer transition-colors ${
                openMenu === 'tidy' ? 'bg-[#E9F3F1] text-[#135B56] font-medium' : 'hover:bg-black/5'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">整理</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
            {openMenu === 'tidy' && (
              <div className="absolute right-0 top-9 w-[225px] rounded-2xl bg-white shadow-2xl border border-black/10 p-1.5 space-y-0.5 z-50">
                <button
                  type="button"
                  onClick={() => handleTidySelectedOrAll(false, 'author')}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#EEF2FF] cursor-pointer"
                >
                  <div className="text-xs font-semibold text-[#3730A3]">按协作者分工作区（多人防乱）</div>
                  <div className="text-[10px] text-[#6E7370]">公共交付区 + 每位设计师专属分区</div>
                </button>
                <button
                  type="button"
                  onClick={() => handleTidySelectedOrAll(false, 'grid', true)}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#F4F3EF] cursor-pointer"
                >
                  <div className="text-xs font-semibold text-[#1A1D1C]">仅整理我创建的卡片</div>
                  <div className="text-[10px] text-[#6E7370]">只排自己的草稿，不打乱同事布局</div>
                </button>
                <div className="my-1 border-t border-black/[0.06]" />
                <button
                  type="button"
                  onClick={() => handleTidySelectedOrAll(false, 'stage')}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#E9F3F1] cursor-pointer"
                >
                  <div className="text-xs font-semibold text-[#135B56]">按阶段分列（推荐）</div>
                  <div className="text-[10px] text-[#6E7370]">文物→线稿→方案→三视图→打样</div>
                </button>
                <button
                  type="button"
                  onClick={() => handleTidySelectedOrAll(false, 'tree')}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#F4F3EF] cursor-pointer"
                >
                  <div className="text-xs font-semibold text-[#1A1D1C]">按父子脉络展开</div>
                  <div className="text-[10px] text-[#6E7370]">思维导图式左→右树状防交叉</div>
                </button>
                <button
                  type="button"
                  onClick={() => handleTidySelectedOrAll(false, 'grid')}
                  className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#F4F3EF] cursor-pointer"
                >
                  <div className="text-xs font-semibold text-[#1A1D1C]">紧凑网格平铺</div>
                  <div className="text-[10px] text-[#6E7370]">按实际高度瀑布流并排对比</div>
                </button>
                {stageSections.length > 0 && (
                  <>
                    <div className="my-1 border-t border-black/[0.06]" />
                    <button
                      type="button"
                      onClick={() => {
                        setStageSections([]);
                        setOpenMenu('none');
                      }}
                      className="w-full text-left px-3 py-1.5 rounded-xl hover:bg-[#F4F3EF] text-[11px] text-[#6E7370] cursor-pointer"
                    >
                      隐藏阶段分组背景框
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            title="切换连线显示：悬停/选中时显示 / 全部显示 / 隐藏连线"
            onClick={() =>
              setEdgeMode((m) => {
                const next = m === 'focus' ? 'hidden' : m === 'hidden' ? 'all' : 'focus';
                try { localStorage.setItem('boyun_canvas_edge_mode', next); } catch { /* ignore */ }
                return next;
              })
            }
            className={`px-2 h-7 rounded-lg flex items-center gap-1 cursor-pointer transition-colors ${
              edgeMode === 'hidden'
                ? 'text-[#9CA3AF] hover:bg-black/5'
                : edgeMode === 'all'
                  ? 'bg-[#E9F3F1] text-[#135B56] font-medium'
                  : 'hover:bg-black/5'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">
              {edgeMode === 'focus' ? '聚焦线' : edgeMode === 'all' ? '全连线' : '无连线'}
            </span>
          </button>
          {!reviewOnlyMode && (
            <button
              type="button"
              title={guideVisible ? '收起新手流程引导' : '打开新手流程引导'}
              onClick={() => {
                const next = !guideVisible;
                setGuideVisible(next);
                if (next) {
                  setGuideManualStep(null);
                  try {
                    localStorage.removeItem('boyun_canvas_guide_dismissed');
                  } catch {
                    // ignore
                  }
                }
              }}
              className={`w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                guideVisible ? 'bg-[#E9F3F1] text-[#135B56]' : 'hover:bg-black/5 text-[#545956]'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Pin mode active banner */}
        {pinMode && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#1A1D1C] text-white text-xs shadow-lg">
            <MapPin className="w-3.5 h-3.5 text-[#FBBF24]" />
            <span>请直接点击任意图片卡片上的具体位置扎钉批注</span>
            <select
              value={pinStage}
              onChange={(e) => setPinStage(e.target.value as CanvasReviewPin['stage'])}
              className="bg-white/15 text-white text-[11px] rounded-md px-1.5 py-0.5 outline-none"
            >
              <option value="公司初审" className="text-black">公司初审</option>
              <option value="公司二审" className="text-black">公司二审</option>
              <option value="博物馆初审" className="text-black">博物馆初审</option>
              <option value="博物馆终审" className="text-black">博物馆终审</option>
            </select>
            <button
              type="button"
              onClick={() => setPinMode(false)}
              className="ml-1 px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-[11px] cursor-pointer"
            >
              取消
            </button>
          </div>
        )}

        {/* World Space Transform Layer (GPU-composited via ref for zero-render 120fps panning) */}
        <div
          ref={worldLayerRef}
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: '0 0',
            willChange: 'transform',
          }}
          className="absolute inset-0 pointer-events-none"
        >
          {/* Figma-Style Stage Swimlane Section Backdrops (rendered when organized by stage) */}
          {stageSections.map((sec) => (
            <div
              key={sec.id}
              style={{
                left: sec.x,
                top: sec.y,
                width: sec.w,
                height: sec.h,
                backgroundColor: sec.bg,
                borderColor: sec.border,
              }}
              className="absolute rounded-[24px] border pointer-events-none"
            >
              <div className="px-5 pt-3.5 flex items-center gap-2">
                <span
                  style={{ color: sec.accent }}
                  className="text-xs font-bold tracking-wide"
                >
                  {sec.label}
                </span>
                <span
                  style={{ color: sec.accent, borderColor: sec.border }}
                  className="px-1.5 py-0.5 rounded-full bg-white/80 border text-[10px] font-mono font-semibold leading-none"
                >
                  {sec.count}
                </span>
              </div>
            </div>
          ))}

          {/* Clean Orthogonal Elbow / Gutter-Routed SVG Lineage Connectors (hover/select focus hides clutter!) */}
          {edgeMode !== 'hidden' && (
          <svg
            ref={edgeSvgRef}
            width="8000"
            height="8000"
            className="absolute top-0 left-0 overflow-visible pointer-events-none"
          >
            {edges.map((edge, edgeIdx) => {
              const fromNode = nodes.find((n) => n.id === edge.from);
              const toNode = nodes.find((n) => n.id === edge.to);
              if (!fromNode || !toNode) return null;

              const activeSet = hoveredNodeId
                ? new Set([hoveredNodeId])
                : new Set(selectedIds);
              const isHighlighted = activeSet.has(edge.from) || activeSet.has(edge.to);
              // In focus mode, completely hide unrelated edges so 15+ cards NEVER look like spaghetti!
              if (edgeMode === 'focus' && !isHighlighted) return null;

              const fH = fromNode.type === 'dna' ? 740 : fromNode.type === 'narrative' || fromNode.type === 'proofing' ? 520 : 375;
              const tH = toNode.type === 'dna' ? 740 : toNode.type === 'narrative' || toNode.type === 'proofing' ? 520 : 375;
              const fCx = fromNode.x + fromNode.width / 2;
              const fCy = fromNode.y + fH / 2;
              const tCx = toNode.x + toNode.width / 2;
              const tCy = toNode.y + tH / 2;
              const dx = tCx - fCx;
              const dy = tCy - fCy;
              const laneOffset = ((edgeIdx % 5) - 2) * 8;

              let x1: number, y1: number, x2: number, y2: number, path: string;
              let labelX: number, labelY: number;

              if (Math.abs(dx) >= 120) {
                const goRight = dx >= 0;
                x1 = goRight ? fromNode.x + fromNode.width : fromNode.x;
                y1 = fromNode.y + Math.min(120, fH * 0.35);
                x2 = goRight ? toNode.x : toNode.x + toNode.width;
                y2 = toNode.y + Math.min(120, tH * 0.35);
                // Smooth rounded orthogonal elbow routed neatly through the column gutter
                const midX = (x1 + x2) / 2 + laneOffset;
                const r = Math.min(14, Math.abs(midX - x1) / 2, Math.abs(x2 - midX) / 2, Math.abs(y2 - y1) / 2);
                const sy = y2 >= y1 ? 1 : -1;
                const sx = goRight ? 1 : -1;
                if (r >= 3) {
                  path =
                    `M ${x1} ${y1} ` +
                    `L ${midX - sx * r} ${y1} ` +
                    `Q ${midX} ${y1} ${midX} ${y1 + sy * r} ` +
                    `L ${midX} ${y2 - sy * r} ` +
                    `Q ${midX} ${y2} ${midX + sx * r} ${y2} ` +
                    `L ${x2} ${y2}`;
                } else {
                  path = `M ${x1} ${y1} L ${x2} ${y2}`;
                }
                labelX = midX;
                labelY = (y1 + y2) / 2;
              } else {
                const goDown = dy >= 0;
                x1 = fCx + laneOffset;
                y1 = goDown ? fromNode.y + fH : fromNode.y;
                x2 = tCx + laneOffset;
                y2 = goDown ? toNode.y : toNode.y + tH;
                const midY = (y1 + y2) / 2;
                path = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
                labelX = (x1 + x2) / 2;
                labelY = midY;
              }

              const showLabel = Boolean(edge.label) && isHighlighted;
              return (
                <g key={edge.id} style={{ opacity: isHighlighted ? 0.92 : 0.32 }}>
                  <path
                    d={path}
                    fill="none"
                    stroke={isHighlighted ? '#135B56' : '#A8A29E'}
                    strokeWidth={isHighlighted ? 2.2 : 1.35}
                    strokeDasharray={edge.label === '混搭参考' ? '6 4' : undefined}
                  />
                  <circle cx={x1} cy={y1} r={isHighlighted ? 3.2 : 2.2} fill={isHighlighted ? '#135B56' : '#A8A29E'} />
                  <circle cx={x2} cy={y2} r={isHighlighted ? 4 : 2.8} fill={isHighlighted ? '#135B56' : '#A8A29E'} />
                  {showLabel && edge.label && (
                    <g transform={`translate(${labelX}, ${labelY})`}>
                      <rect
                        x={-36}
                        y={-11}
                        width={72}
                        height={22}
                        rx={11}
                        fill="#FFFFFF"
                        stroke={isHighlighted ? '#135B56' : '#DDD7CA'}
                        strokeWidth={1}
                      />
                      <text
                        x={0}
                        y={4}
                        textAnchor="middle"
                        fontSize={10.5}
                        fill={isHighlighted ? '#135B56' : '#6A6E6B'}
                        fontWeight={600}
                      >
                        {edge.label.slice(0, 6)}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
          )}

          {/* Canvas Cards */}
          {nodes.map((node) => {
            const isSel = selectedIds.includes(node.id);
            const toggleSelect = (e: React.MouseEvent) => {
              e.stopPropagation();
              if (suppressNextCardClickRef.current) return;
              if (e.shiftKey) {
                setSelectedIds((prev) =>
                  prev.includes(node.id) ? prev.filter((id) => id !== node.id) : [...prev, node.id]
                );
              } else {
                setSelectedIds([node.id]);
              }
            };

            const startDragNode = (e: React.PointerEvent) => {
              if (e.button !== 0 || pinMode) return;
              const target = e.target as HTMLElement | null;
              if (target?.closest('button, input, textarea, select, a')) return;
              e.stopPropagation();
              const alreadySelected = selectedIds.includes(node.id);
              const dragIds = alreadySelected && selectedIds.length > 1 ? selectedIds : [node.id];
              if (!alreadySelected && !e.shiftKey) {
                setSelectedIds([node.id]);
              }
              const items = nodesRef.current
                .filter((n) => dragIds.includes(n.id))
                .map((n) => ({
                  id: n.id,
                  origX: n.x,
                  origY: n.y,
                  el: viewportRef.current?.querySelector(`[data-node-id="${n.id}"]`) as HTMLElement | null,
                }));
              nodeDragRef.current = {
                items,
                startClientX: e.clientX,
                startClientY: e.clientY,
                lastDx: 0,
                lastDy: 0,
                moved: false,
                beforeNodes: nodesRef.current,
                beforeEdges: edgesRef.current,
              };
            };

            const activeOthersOnNode = otherOnlineCollaborators.filter((c) => c.activeNodeId === node.id);
            const firstOtherCollab = activeOthersOnNode[0];
            const someoneDraggingThis = activeOthersOnNode.some((c) => c.activity === 'dragging');
            const cardAuthor = getNodeAuthorName(node);
            const cardInPublic = isNodeInPublicZone(node);
            const isDimmedByFilter =
              authorFilter === 'mine'
                ? cardAuthor !== currentUserName && node.type !== 'artifact' && node.type !== 'dna'
                : authorFilter === 'public'
                  ? !cardInPublic
                  : authorFilter !== 'all'
                    ? cardAuthor !== authorFilter && node.type !== 'artifact' && node.type !== 'dna'
                    : false;

            return (
              <div
                key={node.id}
                data-canvas-card="true"
                data-node-id={node.id}
                onClick={toggleSelect}
                onPointerDown={startDragNode}
                onMouseEnter={() => {
                  if (!nodeDragRef.current && !panDragRef.current) setHoveredNodeId(node.id);
                }}
                onMouseLeave={() => {
                  if (!nodeDragRef.current && !panDragRef.current) {
                    setHoveredNodeId((cur) => (cur === node.id ? null : cur));
                  }
                }}
                style={{
                  left: node.x,
                  top: node.y,
                  width: node.width,
                  contain: 'layout style',
                  opacity: isDimmedByFilter ? 0.16 : 1,
                  filter: isDimmedByFilter ? 'saturate(0.2)' : undefined,
                  ...(firstOtherCollab && !isSel
                    ? { boxShadow: `0 0 0 2px ${firstOtherCollab.color}, 0 10px 28px rgba(0,0,0,0.09)` }
                    : {}),
                }}
                className={`absolute pointer-events-auto rounded-2xl bg-white transition-all cursor-grab active:cursor-grabbing ${
                  node.isMaster
                    ? isSel
                      ? 'ring-2 ring-[#C8A35F] shadow-[0_14px_38px_rgba(200,163,95,0.28)]'
                      : 'ring-2 ring-[#C8A35F]/75 shadow-[0_10px_28px_rgba(200,163,95,0.18)]'
                    : isSel
                      ? 'ring-2 ring-[#135B56] shadow-[0_14px_38px_rgba(19,91,86,0.18)]'
                      : 'ring-1 ring-black/[0.08] shadow-[0_6px_22px_rgba(26,29,28,0.07)] hover:ring-black/20'
                }`}
              >
                {activeOthersOnNode.length > 0 && (
                  <div
                    style={{ backgroundColor: firstOtherCollab.color }}
                    className="absolute -top-6 left-2 z-20 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium text-white shadow-sm pointer-events-none whitespace-nowrap"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                    {activeOthersOnNode.map((c) => c.name).join('、')}
                    {someoneDraggingThis ? ' 正在拖动编辑' : ' 正在查看'}
                  </div>
                )}
                {/* Draggable Card Header */}
                <div
                  onPointerDown={startDragNode}
                  className="px-3 py-2 border-b border-black/[0.06] flex items-center justify-between gap-2 cursor-move rounded-t-2xl bg-[#FAF9F6]"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      title="勾选多选用于跨图混搭或生成提案板"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedIds((prev) =>
                          prev.includes(node.id) ? prev.filter((id) => id !== node.id) : [...prev, node.id]
                        );
                      }}
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer ${
                        isSel ? 'bg-[#135B56] border-[#135B56] text-white' : 'border-black/20 bg-white'
                      }`}
                    >
                      {isSel && <Check className="w-2.5 h-2.5" />}
                    </button>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                        node.isMaster
                          ? 'bg-[#FEF3C7] text-[#B45309]'
                          : node.type === 'artifact'
                            ? 'bg-[#1A1D1C] text-[#F6EBD4]'
                            : node.type === 'dna'
                              ? 'bg-[#135B56] text-white'
                              : 'bg-[#E9F3F1] text-[#135B56]'
                      }`}
                    >
                      {node.badge}
                    </span>
                    <button
                      type="button"
                      title={`${node.title}（点击改名或查看完整提示词）`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setInspectNodeDraft({
                          node,
                          title: node.title,
                          prompt: node.prompt || '',
                          negativePrompt: node.negativePrompt || '',
                          seed: node.seed != null ? String(node.seed) : '',
                        });
                      }}
                      className="text-[11.5px] font-semibold text-[#1A1D1C] hover:text-[#135B56] truncate text-left cursor-pointer"
                    >
                      {node.title}
                    </button>
                  </div>

                  {/* Quick actions on card header — Author badge + Public zone toggle + Delete */}
                  <div className="flex items-center gap-0.5 shrink-0">
                    {node.type !== 'artifact' && node.type !== 'dna' && (
                      <span
                        title={`创建/修改人：${cardAuthor}${cardInPublic ? ' · 已在公共交付区' : ' · 个人草稿区'}`}
                        style={{ backgroundColor: getAuthorZoneStyle(cardAuthor).accent }}
                        className="w-4 h-4 rounded-full text-white text-[9px] font-semibold flex items-center justify-center mr-0.5 shrink-0"
                      >
                        {cardAuthor.slice(-1)}
                      </span>
                    )}
                    {node.type === 'image' && !node.loading && !reviewOnlyMode && (
                      <button
                        type="button"
                        title={
                          node.inPublicZone || node.isMaster
                            ? '已在公共交付区（点击移回个人草稿区）'
                            : '推入公共交付区（多人按人分区时归入公共区供主管审阅）'
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          const nextVal = !node.inPublicZone;
                          setNodes((prev) =>
                            prev.map((x) => (x.id === node.id ? { ...x, inPublicZone: nextVal } : x))
                          );
                          onNotify(nextVal ? `已将「${node.title}」推入公共交付区` : `已将「${node.title}」移回个人草稿区`);
                        }}
                        className={`px-1 py-0.5 rounded text-[9.5px] font-medium cursor-pointer transition-colors ${
                          node.inPublicZone || node.isMaster
                            ? 'bg-[#FEF3C7] text-[#B45309]'
                            : 'text-[#8C877E] hover:bg-black/5 hover:text-[#135B56]'
                        }`}
                      >
                        {node.inPublicZone || node.isMaster ? '公共区' : '推公共'}
                      </button>
                    )}
                    {node.imageUrl && !node.loading && (
                      <>
                        <button
                          type="button"
                          title="放大查看"
                          onClick={(e) => {
                            e.stopPropagation();
                            setLightboxImage({ src: node.imageUrl!, title: node.title });
                          }}
                          className="p-1 rounded hover:bg-black/5 text-[#6E7370] cursor-pointer"
                        >
                          <Maximize2 className="w-3 h-3" />
                        </button>
                        {!reviewOnlyMode && (
                          <button
                            type="button"
                            title="确认权限并沉淀到企业知识库"
                            onClick={(e) => {
                              e.stopPropagation();
                              setArchiveDraft({
                                node,
                                title: node.title,
                                scope: task.authScope === 'project_only' ? 'restricted' : 'department',
                                designPhilosophy: dnaNode?.dna?.culturalStory || task.brief || '',
                                applicableScene: `${task.category || '文创衍生'} / 礼赠陈列`,
                                tags: [task.dynasty, task.category, node.badge].filter(Boolean).join('、'),
                              });
                            }}
                            className="p-1 rounded hover:bg-black/5 text-[#B58E49] cursor-pointer"
                          >
                            <BookmarkPlus className="w-3 h-3" />
                          </button>
                        )}
                      </>
                    )}
                    {node.type !== 'artifact' && node.type !== 'dna' && !reviewOnlyMode && (
                      <button
                        type="button"
                        title="删除此卡片 (Delete)"
                        onClick={(e) => {
                          e.stopPropagation();
                          pushUndoSnapshot(`删除「${node.title}」`);
                          markNodesDeleted([node.id]);
                          setNodes((prev) => prev.filter((x) => x.id !== node.id));
                          setEdges((prev) => prev.filter((ed) => ed.from !== node.id && ed.to !== node.id));
                          setSelectedIds((prev) => prev.filter((id) => id !== node.id));
                        }}
                        className="p-1 rounded hover:bg-[#FEF2F2] text-[#9CA3AF] hover:text-[#B91C1C] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* ==================== BODY BY NODE TYPE ==================== */}
                {/* 1. ARTIFACT DNA & 4 PROPOSAL CARDS */}
                {node.type === 'dna' && node.dna && (
                  <div className="p-3.5 space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-[#1A1D1C] text-[13px]">{node.dna.artifactName}</div>
                        <div className="text-[11px] text-[#7A7F7C] mt-0.5">{node.dna.dynasty} · {node.dna.silhouette}</div>
                      </div>
                      <button
                        type="button"
                        disabled={analyzingDna}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleAnalyzeArtifactDna();
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E9F3F1] hover:bg-[#D4EAE6] text-[#135B56] text-[10.5px] font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        {analyzingDna ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                        {node.dna.analyzedByAi ? '重析基因' : 'AI 深度识图'}
                      </button>
                    </div>

                    <p className="text-[11px] text-[#545956] leading-relaxed bg-[#FAF8F4] p-2 rounded-xl border border-black/[0.04]">
                      {node.dna.culturalStory}
                    </p>

                    {/* Toggleable Motif DNA Chips */}
                    <div>
                      <div className="text-[10.5px] font-semibold text-[#6E7370] mb-1.5">
                        核心纹样基因（点击开关，生图自动锚定）
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {node.dna.motifs.map((m) => {
                          const active = node.dna!.activeMotifs.includes(m);
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (reviewOnlyMode) {
                                  onNotify('当前为只读审阅模式，已锁定基因标签编辑');
                                  return;
                                }
                                setNodes((prev) =>
                                  prev.map((item) => {
                                    if (item.id !== node.id || !item.dna) return item;
                                    const next = item.dna.activeMotifs.includes(m)
                                      ? item.dna.activeMotifs.filter((x) => x !== m)
                                      : [...item.dna.activeMotifs, m];
                                    return { ...item, dna: { ...item.dna, activeMotifs: next } };
                                  })
                                );
                              }}
                              className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium cursor-pointer transition-all ${
                                active
                                  ? 'bg-[#135B56] text-white'
                                  : 'bg-[#F3F2EE] text-[#7A7F7C] line-through'
                              }`}
                            >
                              {m}
                            </button>
                          );
                        })}
                        {!reviewOnlyMode && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              const val = customMotifInput.trim();
                              if (!val || !node.dna) return;
                              if (node.dna.motifs.includes(val)) {
                                setCustomMotifInput('');
                                return;
                              }
                              setNodes((prev) =>
                                prev.map((item) =>
                                  item.id === node.id && item.dna
                                    ? {
                                        ...item,
                                        dna: {
                                          ...item.dna,
                                          motifs: [...item.dna.motifs, val],
                                          activeMotifs: [...item.dna.activeMotifs, val],
                                        },
                                      }
                                    : item
                                )
                              );
                              setCustomMotifInput('');
                            }}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center"
                          >
                            <input
                              type="text"
                              value={customMotifInput}
                              onChange={(e) => setCustomMotifInput(e.target.value)}
                              placeholder="+ 标注元素"
                              className="w-20 focus:w-28 transition-all px-2 py-0.5 rounded-full border border-dashed border-black/20 text-[10px] outline-none focus:border-[#135B56] bg-white"
                            />
                          </form>
                        )}
                      </div>
                    </div>

                    {/* Extracted Traditional Color Swatches */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {node.dna.colorPalette.map((c) => (
                        <span
                          key={`${c.name}-${c.hex}`}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[#FAF8F4] border border-black/[0.06] text-[10px] text-[#545956]"
                        >
                          <span className="w-2.5 h-2.5 rounded-full border border-black/15" style={{ backgroundColor: c.hex }} />
                          {c.name}
                        </span>
                      ))}
                    </div>

                    {/* 4 One-Click Cultural-Creative Direction Cards */}
                    <div className="pt-1 border-t border-black/[0.06] space-y-1.5">
                      <div className="text-[10.5px] font-semibold text-[#135B56] flex items-center gap-1">
                        <Sparkles className="w-3 h-3" />
                        点一下直接出高审美爆款成品（免写长提示词）
                      </div>
                      {node.dna.proposals.map((prop: ArtifactProposal, idx: number) => (
                        <button
                          key={prop.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const srcUrl = artifactNode?.imageUrl || task.artifactImage;
                            if (!srcUrl) {
                              onNotify('当前项目尚未上传文物原图，请先点右上角「拖入参考图」上传文物图片');
                              return;
                            }
                            void spawnGeneratedNode({
                              parentIds: [node.id],
                              edgeLabel: prop.category.slice(0, 6),
                              role: 'concept',
                              title: prop.name,
                              badge: prop.category.split('/').pop()?.trim().slice(0, 8) || prop.category.slice(0, 8),
                              prompt: prop.imagePrompt,
                              referenceImageUrl: srcUrl,
                              offsetIndex: idx,
                              stageHint: 'concept',
                            });
                          }}
                          className="w-full text-left p-2 rounded-xl border border-black/[0.08] hover:border-[#135B56] hover:bg-[#135B56]/[0.04] transition-all cursor-pointer group"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-semibold text-[#1A1D1C] group-hover:text-[#135B56] text-[11.5px]">
                              {prop.name}
                            </span>
                            {prop.category && (
                              <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-[#F4F3EF] text-[#545956] font-medium shrink-0">
                                {prop.category.split('/')[0].trim().slice(0, 8)}
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] text-[#6E7370] mt-0.5 line-clamp-2">{prop.hook}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 2. CULTURAL NARRATIVE CARD */}
                {node.type === 'narrative' && (
                  <div className="p-3.5 text-xs space-y-2.5">
                    {node.loading ? (
                      <div className="py-10 flex flex-col items-center gap-2 text-[#135B56]">
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span>{node.loadingText}</span>
                      </div>
                    ) : node.narrative ? (
                      <>
                        <div>
                          <div className="text-[10px] font-semibold text-[#B58E49] uppercase">推荐雅致系列命名</div>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {(node.narrative.seriesNames || []).map((nm) => (
                              <span key={nm} className="px-2 py-0.5 rounded-md bg-[#FAF3E3] text-[#7A571A] font-semibold text-[11px]">
                                {nm}
                              </span>
                            ))}
                          </div>
                        </div>
                        <div className="bg-[#FAF8F4] p-2.5 rounded-xl text-[11px] leading-relaxed text-[#3C403E]">
                          <strong>文物典故背书：</strong>{node.narrative.culturalOrigin}
                        </div>
                        <div className="text-[11px] leading-relaxed text-[#545956]">
                          <strong>当代转译：</strong>{node.narrative.designTranslation}
                        </div>
                        <div className="space-y-1">
                          {(node.narrative.sellingPoints || []).map((pt, i) => (
                            <div key={i} className="text-[11px] text-[#135B56] flex items-start gap-1">
                              <span>✦</span>
                              <span>{pt}</span>
                            </div>
                          ))}
                        </div>
                        {node.narrative.socialCopy && (
                          <div className="p-2 rounded-lg bg-[#F4F3EF] text-[10.5px] text-[#545956] leading-relaxed">
                            <strong>种草文案：</strong>{node.narrative.socialCopy}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="py-5 text-center space-y-2.5">
                        <div className="text-xs font-semibold text-[#B91C1C]">
                          {node.errorText ? '文化叙事生成未成功' : '上次生成未完成（已中断）'}
                        </div>
                        {node.errorText && (
                          <div className="text-[10.5px] text-[#6B7280] leading-relaxed">{node.errorText}</div>
                        )}
                        {!reviewOnlyMode && (
                          <div className="flex items-center justify-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleSpawnNarrativeOrProofing('pitch', node.id);
                              }}
                              className="px-3 py-1 rounded-lg bg-[#135B56] hover:bg-[#0F4945] text-white text-[11px] font-medium cursor-pointer"
                            >
                              重新生成
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                pushUndoSnapshot(`删除「${node.title}」`);
                                deletedNodeIdsRef.current.add(node.id);
                                setNodes((prev) => prev.filter((x) => x.id !== node.id));
                                setEdges((prev) => prev.filter((ed) => ed.from !== node.id && ed.to !== node.id));
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white border border-black/15 hover:border-[#B91C1C] hover:text-[#B91C1C] text-[#545956] text-[11px] cursor-pointer"
                            >
                              删除卡片
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* 3. FACTORY PROOFING SPEC CARD */}
                {node.type === 'proofing' && (
                  <div className="p-3.5 text-xs space-y-2">
                    {node.loading ? (
                      <div className="py-10 flex flex-col items-center gap-2 text-[#135B56]">
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span>{node.loadingText}</span>
                      </div>
                    ) : node.proofing ? (
                      <>
                        <div className="font-bold text-[#1A1D1C] text-[12.5px]">{node.proofing.title}</div>
                        <div className="space-y-1.5 text-[11px] text-[#4C514E]">
                          <div><strong>参考尺寸：</strong>{node.proofing.dimensions}</div>
                          <div><strong>材质标准：</strong>{node.proofing.materialSpec}</div>
                          <div><strong>表面工艺：</strong>{node.proofing.surfaceCraft}</div>
                          <div><strong>色号要求：</strong>{node.proofing.colorStandard}</div>
                          <div><strong>包装刀模：</strong>{node.proofing.packagingSpec}</div>
                        </div>
                        <div className="pt-1.5 border-t border-black/[0.06] space-y-1">
                          <div className="text-[10.5px] font-semibold text-[#135B56]">首样验收核查清单：</div>
                          {(node.proofing.qcChecklist || []).map((item, i) => (
                            <div key={i} className="text-[10.5px] text-[#545956]">☐ {item}</div>
                          ))}
                        </div>
                        <div className="text-[10px] text-[#B45309] bg-[#FEF3C7]/60 px-2 py-1 rounded">
                          注：AI 辅助工艺说明不代替工程图纸，尺寸公差须由工艺师与工厂实测确认。
                        </div>
                        {!reviewOnlyMode && (masterNode || artifactNode) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDimensionModalNode(masterNode || artifactNode || null);
                            }}
                            className="w-full mt-1 py-1.5 px-2.5 rounded-lg bg-[#E9F3F1] hover:bg-[#D4EAE6] text-[#135B56] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Ruler className="w-3.5 h-3.5" />
                            输入长宽高生成工程尺寸标注图
                          </button>
                        )}
                      </>
                    ) : (
                      <div className="py-5 text-center space-y-2.5">
                        <div className="text-xs font-semibold text-[#B91C1C]">
                          {node.errorText ? '打样工艺单生成未成功' : '上次生成未完成（已中断）'}
                        </div>
                        {node.errorText && (
                          <div className="text-[10.5px] text-[#6B7280] leading-relaxed">{node.errorText}</div>
                        )}
                        {!reviewOnlyMode && (
                          <div className="flex items-center justify-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleSpawnNarrativeOrProofing('proofing', node.id);
                              }}
                              className="px-3 py-1 rounded-lg bg-[#135B56] hover:bg-[#0F4945] text-white text-[11px] font-medium cursor-pointer"
                            >
                              重新生成
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                pushUndoSnapshot(`删除「${node.title}」`);
                                deletedNodeIdsRef.current.add(node.id);
                                setNodes((prev) => prev.filter((x) => x.id !== node.id));
                                setEdges((prev) => prev.filter((ed) => ed.from !== node.id && ed.to !== node.id));
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white border border-black/15 hover:border-[#B91C1C] hover:text-[#B91C1C] text-[#545956] text-[11px] cursor-pointer"
                            >
                              删除卡片
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* 4. ARTIFACT & DESIGN IMAGE CARDS */}
                {(node.type === 'artifact' || node.type === 'image') && (
                  <div className="p-2">
                    <div
                      onClick={(e) => {
                        if (!pinMode || !node.imageUrl) return;
                        e.stopPropagation();
                        const rect = e.currentTarget.getBoundingClientRect();
                        const xPct = Math.max(4, Math.min(96, ((e.clientX - rect.left) / rect.width) * 100));
                        const yPct = Math.max(4, Math.min(96, ((e.clientY - rect.top) / rect.height) * 100));
                        setPendingPinDraft({ nodeId: node.id, xPct, yPct, content: '' });
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (node.imageUrl && !pinMode) {
                          if (reviewOnlyMode) {
                            onNotify('当前为只读审阅模式，已锁定局部改稿；请点底部「批注」扎钉或点右上角「切换编辑」');
                            return;
                          }
                          setPointEditModal({ node });
                        }
                      }}
                      className="relative w-full aspect-square rounded-xl overflow-hidden bg-[#ECEAE4] flex items-center justify-center"
                    >
                      {node.loading ? (
                        <div className="flex flex-col items-center gap-2 text-[#135B56] px-4 text-center">
                          <Loader2 className="w-6 h-6 animate-spin" />
                          <span className="text-xs font-medium">{node.loadingText || 'AI 正在生成中...'}</span>
                        </div>
                      ) : node.errorText ? (
                        <div className="p-4 text-center space-y-2.5">
                          <div className="text-xs font-semibold text-[#B91C1C]">生成未成功</div>
                          <div className="text-[10.5px] text-[#6B7280] leading-relaxed line-clamp-5">{node.errorText}</div>
                          {!reviewOnlyMode && (
                            <div className="space-y-2 pt-1">
                              {node.prompt && node.beforeUrl && (
                                <div className="flex flex-wrap justify-center gap-1" onClick={(e) => e.stopPropagation()}>
                                  {[
                                    { id: 'shape', label: '器型漂移', fix: '必须严格锁死原图器型轮廓与剪影', neg: '器型变形、改变轮廓' },
                                    { id: 'motif', label: '纹样丢失', fix: '完整保留原图核心雕刻与纹样细节', neg: '纹样简化丢失、空白表面' },
                                    { id: 'angle', label: '视角未变', fix: '必须按指令真实旋转相机视角，严禁复制正面图', neg: '重复相同视角' },
                                    { id: 'text', label: '出现文字', fix: '画面纯净无任何文字水印标尺', neg: '文字、水印、英文、标签、数字' },
                                    { id: 'mat', label: '材质不符', fix: '强化真实物理材质微距质感与色泽', neg: '廉价塑料感、油腻反光' },
                                    { id: 'ratio', label: '比例压扁', fix: '严格保持高宽比例与底座承盘完整', neg: '压扁、拉宽、缺失底座' },
                                  ].map((r) => {
                                    const active = (retryReasonsByNode[node.id] || []).includes(r.id);
                                    return (
                                      <button
                                        key={r.id}
                                        type="button"
                                        onClick={() =>
                                          setRetryReasonsByNode((prev) => {
                                            const cur = prev[node.id] || [];
                                            return {
                                              ...prev,
                                              [node.id]: cur.includes(r.id) ? cur.filter((x) => x !== r.id) : [...cur, r.id],
                                            };
                                          })
                                        }
                                        className={`px-1.5 py-0.5 rounded text-[9.5px] border cursor-pointer ${
                                          active
                                            ? 'bg-[#FEF3C7] border-[#D97706] text-[#92400E] font-semibold'
                                            : 'bg-white border-black/10 text-[#6B7280] hover:border-black/25'
                                        }`}
                                      >
                                        {r.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                              <div className="flex items-center justify-center gap-2">
                              {node.prompt && node.beforeUrl && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const pickedIds = retryReasonsByNode[node.id] || [];
                                    const reasonMap: Record<string, { fix: string; neg: string }> = {
                                      shape: { fix: '必须严格锁死原图器型轮廓与剪影', neg: '器型变形、改变轮廓' },
                                      motif: { fix: '完整保留原图核心雕刻与纹样细节', neg: '纹样简化丢失' },
                                      angle: { fix: '必须按指令真实旋转相机视角，严禁复制正面图', neg: '重复相同视角' },
                                      text: { fix: '画面纯净无任何文字水印标尺', neg: '文字、水印、英文、标签' },
                                      mat: { fix: '强化真实物理材质微距质感与色泽', neg: '廉价塑料感' },
                                      ratio: { fix: '严格保持高宽比例与底座承盘完整', neg: '压扁、拉宽、缺失底座' },
                                    };
                                    const fixes = pickedIds.map((id) => reasonMap[id]?.fix).filter(Boolean);
                                    const negs = pickedIds.map((id) => reasonMap[id]?.neg).filter(Boolean);
                                    const extraPrompt = fixes.length > 0 ? ` 【针对性修正约束：${fixes.join('；')}】` : '';
                                    const nextNeg = [node.negativePrompt, ...negs].filter(Boolean).join('、');
                                    const parentEdge = edges.find((ed) => ed.to === node.id);
                                    setNodes((prev) => prev.filter((x) => x.id !== node.id));
                                    setEdges((prev) => prev.filter((ed) => ed.from !== node.id && ed.to !== node.id));
                                    void spawnGeneratedNode({
                                      parentIds: parentEdge ? [parentEdge.from] : [],
                                      edgeLabel: parentEdge?.label || '修正重试',
                                      role: node.role,
                                      title: node.title,
                                      badge: node.badge,
                                      prompt: `${node.prompt!}${extraPrompt}`,
                                      negativePrompt: nextNeg || undefined,
                                      seed: node.seed,
                                      referenceImageUrl: node.beforeUrl!,
                                      fixedPos: { x: node.x, y: node.y },
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-[#135B56] hover:bg-[#0F4945] text-white text-[11px] font-medium cursor-pointer"
                                >
                                  {(retryReasonsByNode[node.id] || []).length > 0 ? '按修正约束重试' : '重试'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  pushUndoSnapshot(`删除「${node.title}」`);
                                  deletedNodeIdsRef.current.add(node.id);
                                  setNodes((prev) => prev.filter((x) => x.id !== node.id));
                                  setEdges((prev) => prev.filter((ed) => ed.from !== node.id && ed.to !== node.id));
                                  setSelectedIds((prev) => prev.filter((id) => id !== node.id));
                                }}
                                className="px-2.5 py-1 rounded-lg bg-white border border-black/15 hover:border-[#B91C1C] hover:text-[#B91C1C] text-[#545956] text-[11px] font-medium cursor-pointer"
                              >
                                删除卡片
                              </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ) : node.videoUrl ? (
                        <div className="relative w-full h-full bg-[#141717] flex items-center justify-center">
                          <video
                            src={node.videoUrl}
                            poster={node.imageUrl}
                            controls
                            loop
                            muted
                            playsInline
                            onClick={(e) => e.stopPropagation()}
                            className="w-full h-full object-contain"
                          />
                          <a
                            href={node.videoUrl}
                            download={`${node.title}.mp4`}
                            onClick={(e) => e.stopPropagation()}
                            className="absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/65 hover:bg-[#135B56] text-white text-[10px] font-medium backdrop-blur-xs"
                          >
                            <Download className="w-3 h-3" /> 下载短片
                          </a>
                        </div>
                      ) : node.svgUrl || node.imageUrl ? (
                        brokenImgNodes[node.id] ? (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 text-center bg-[#FAF8F4]">
                            <span className="text-xs font-medium text-[#7A756D]">图片暂未加载成功</span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setBrokenImgNodes((prev) => {
                                  const next = { ...prev };
                                  delete next[node.id];
                                  return next;
                                });
                              }}
                              className="px-2.5 py-1 rounded-lg bg-white border border-black/12 text-[11px] text-[#135B56] font-medium hover:border-[#135B56] cursor-pointer"
                            >
                              重新加载
                            </button>
                          </div>
                        ) : (
                          <img
                            src={node.svgUrl || node.imageUrl}
                            alt={node.title}
                            draggable={false}
                            onError={() =>
                              setBrokenImgNodes((prev) => ({ ...prev, [node.id]: true }))
                            }
                            className={`w-full h-full ${node.svgUrl ? 'object-contain bg-white p-1.5' : 'object-cover'}`}
                          />
                        )
                      ) : null}

                      {/* Figma-Style Review Pins directly on image */}
                      {(node.pins || []).map((pin, idx) => (
                        <button
                          key={pin.id}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActivePinPopover({ nodeId: node.id, pin });
                          }}
                          style={{ left: `${pin.xPct}%`, top: `${pin.yPct}%` }}
                          className={`absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center shadow-md ring-2 ring-white cursor-pointer transition-transform hover:scale-110 ${
                            pin.resolved ? 'bg-[#10B981] text-white' : 'bg-[#F59E0B] text-white'
                          }`}
                        >
                          {idx + 1}
                        </button>
                      ))}

                      {node.executionMode && node.executionMode !== 'live' && (
                        <span
                          title="当前未调用云端真实模型，此图为本地预演/兜底预览；前往模型中心配置 API Key 后即可真实生成"
                          className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF3C7]/95 text-[#92400E] border border-[#F59E0B]/50 text-[10px] font-semibold shadow-sm backdrop-blur-xs"
                        >
                          本地预演 · 未调用真实模型
                        </span>
                      )}

                      {node.svgUrl && (
                        <span
                          title={`真实闭合 SVG 矢量图（${node.svgPathCount ?? 0} 条路径 / ${node.svgAnchorCount ?? 0} 锚点），可直接导入 Illustrator 编辑`}
                          className="absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#135B56]/92 text-white text-[9.5px] font-semibold shadow-sm backdrop-blur-xs"
                        >
                          SVG 矢量
                        </span>
                      )}

                      {node.isFinalApproved && (
                        <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#135B56] text-white text-[10px] font-semibold shadow-sm">
                          <CheckCircle2 className="w-3 h-3" />
                          终审定稿
                        </span>
                      )}
                    </div>

                    {/* Footer quick tags on image card */}
                    {node.imageUrl && !node.loading && (
                      <div className="mt-2 px-1 flex items-center justify-between gap-1 text-[10.5px] text-[#7A7F7C]">
                        <span className="truncate">{node.modelLabel || '已锚定原图基因'}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {node.beforeUrl && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCompareModalPair({
                                  left: { ...node, title: '修改前 / 原参考', imageUrl: node.beforeUrl },
                                  right: node,
                                });
                              }}
                              className="hover:text-[#135B56] font-medium cursor-pointer"
                            >
                              对照
                            </button>
                          )}
                          {node.role === 'lineart' && (
                            <button
                              type="button"
                              title="去噪透明抠底 · 导出 PS 分层 PSD 与 Illustrator 闭合矢量 SVG"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLineartModalNode(node);
                              }}
                              className="text-[#135B56] hover:underline font-semibold cursor-pointer"
                            >
                              导出线稿
                            </button>
                          )}
                          {node.svgUrl && (
                            <a
                              href={node.svgUrl}
                              download={`${(node.title || '白描线稿').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 24)}.svg`}
                              onClick={(e) => e.stopPropagation()}
                              title="直接下载闭合矢量 .SVG 文件（可直接导入 Illustrator 编辑路径）"
                              className="text-[#135B56] hover:underline font-semibold cursor-pointer"
                            >
                              SVG
                            </a>
                          )}
                          {(node.role === 'artifact' ||
                            node.role === 'multiview' ||
                            node.role === 'packaging' ||
                            node.role === 'exploded' ||
                            node.role === 'concept' ||
                            node.role === 'edited' ||
                            node.role === 'lineart') && (
                            <button
                              type="button"
                              title="输入长宽高参数，生成带虚线工程标尺的打样尺寸标注图"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDimensionModalNode(node);
                              }}
                              className="text-[#135B56] hover:underline font-semibold cursor-pointer"
                            >
                              尺寸标注
                            </button>
                          )}
                          <button
                            type="button"
                            title="下载高清原图 (PNG/JPG)"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDownloadOriginalImage(node);
                            }}
                            className="hover:text-[#135B56] font-medium cursor-pointer"
                          >
                            原图
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleQuickExportPsd(node);
                            }}
                            className="hover:text-[#135B56] font-medium cursor-pointer"
                          >
                            PSD
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* 即时设计 / Figma Style Multiplayer Live Cursors (world-space anchored, inverse-scaled for crisp constant size) */}
          {showCollabCursors &&
            !isQuickMode &&
            otherOnlineCollaborators.map((collab) => {
              if (typeof collab.cursorX !== 'number' || typeof collab.cursorY !== 'number') return null;
              const isIdle = collab.cursorUpdatedAt ? Date.now() - collab.cursorUpdatedAt > 12_000 : false;
              const activityTag =
                collab.activity === 'dragging'
                  ? '拖拽中'
                  : collab.role === 'reviewer'
                    ? '审阅'
                    : '';
              return (
                <div
                  key={`cursor-${collab.userId}`}
                  data-collab-cursor={collab.userId}
                  style={{
                    transform: `translate3d(${collab.cursorX}px, ${collab.cursorY}px, 0)`,
                    transition: 'transform 140ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms ease',
                    opacity: isIdle ? 0.45 : 1,
                  }}
                  className="absolute top-0 left-0 z-50 pointer-events-none select-none will-change-transform"
                >
                  <div
                    style={{
                      transform: `scale(${1 / zoom})`,
                      transformOrigin: '0 0',
                    }}
                  >
                    {/* Crisp Vector Arrow Cursor (tip anchored cleanly at 0,0) */}
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 20 20"
                      fill="none"
                      className="drop-shadow-[0_2px_4px_rgba(0,0,0,0.28)]"
                    >
                      <path
                        d="M2.5 2L17 8.4L10.4 10.6L8.2 17.2L2.5 2Z"
                        fill={collab.color}
                        stroke="#FFFFFF"
                        strokeWidth="1.6"
                        strokeLinejoin="round"
                      />
                    </svg>
                    {/* Floating Colored Name Tag Pill */}
                    <div
                      style={{ backgroundColor: collab.color }}
                      className="absolute top-[15px] left-[13px] inline-flex items-center gap-1 px-2 py-0.5 rounded-full rounded-tl-[4px] text-white text-[11px] font-semibold tracking-wide whitespace-nowrap shadow-[0_3px_10px_rgba(0,0,0,0.2)] ring-1 ring-white/80"
                    >
                      <span>{collab.name}</span>
                      {activityTag && (
                        <span className="text-[9.5px] font-normal px-1 py-0.2 rounded-full bg-white/20">
                          {activityTag}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
        </div>

        {/* ==================== FLOATING CONTEXT ACTION BAR (LOVART / FIGMA MAGIC) ==================== */}
        {selectedNodes.length > 0 && (
          <div
            data-canvas-ui="true"
            className="absolute bottom-[68px] left-1/2 -translate-x-1/2 z-30 w-max max-w-[calc(100%-24px)] flex items-center gap-1 px-2 py-1.5 rounded-2xl bg-[#1A1D1C]/95 text-white shadow-[0_14px_38px_rgba(0,0,0,0.28)] backdrop-blur-md border border-white/10"
          >
            {selectedNodes.length >= 2 ? (
              /* MULTI-SELECT ACTION BAR */
              <>
                <span className="px-2 text-[11px] text-white/70 whitespace-nowrap shrink-0">已选 {selectedNodes.length} 张</span>
                <button
                  type="button"
                  onClick={() => void handleMultiCardFusion()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#135B56] hover:bg-[#19726C] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  跨图混搭融图
                </button>
                <button
                  type="button"
                  onClick={() => void handleSpawnNarrativeOrProofing('pitch')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl hover:bg-white/10 text-xs cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#FBBF24]" />
                  AI 文化叙事
                </button>
                <button
                  type="button"
                  onClick={handleExportProposalBoard}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl hover:bg-white/10 text-xs cursor-pointer whitespace-nowrap shrink-0"
                >
                  <FileText className="w-3.5 h-3.5" />
                  生成馆长提案板
                </button>
                {selectedNodes.filter((n) => n.imageUrl).length >= 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        const imgs = selectedNodes.filter((n) => n.imageUrl);
                        if (imgs.length >= 3) {
                          setMultiCompareNodes(imgs.slice(0, 4));
                        } else {
                          setCompareModalPair({ left: imgs[0], right: imgs[1] });
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl hover:bg-white/10 text-xs cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Columns2 className="w-3.5 h-3.5" />
                      {selectedNodes.filter((n) => n.imageUrl).length >= 3
                        ? `同屏对照 (${Math.min(4, selectedNodes.filter((n) => n.imageUrl).length)}张)`
                        : '并排对比'}
                    </button>
                )}
                <button
                  type="button"
                  onClick={() => handleTidySelectedOrAll(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl hover:bg-white/10 text-xs cursor-pointer whitespace-nowrap shrink-0"
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  对齐
                </button>
              </>
            ) : primarySelected?.imageUrl ? (
              /* SINGLE IMAGE CARD 6 SUPERPOWERS BAR */
              <>
                <button
                  type="button"
                  onClick={() => void handleExplodeSeriesMatrix(primarySelected)}
                  title="一器生万物：一键裂变出同一视觉基因的茶具/冰箱贴/丝巾/礼盒整套系列"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#135B56] hover:bg-[#19726C] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#FBBF24]" />
                  裂变全系列
                </button>

                {/* Pattern / Lineart Popover */}
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'pattern' ? 'none' : 'pattern'))}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl hover:bg-white/10 text-xs cursor-pointer whitespace-nowrap"
                  >
                    <Grid className="w-3.5 h-3.5 text-[#5EEAD4]" />
                    纹样 / 线稿
                  </button>
                  {openMenu === 'pattern' && (
                    <div className="absolute bottom-full mb-2.5 left-0 z-50 w-[268px] rounded-2xl bg-white text-[#1A1D1C] shadow-2xl border border-black/10 p-1.5 space-y-1">
                      <button
                        type="button"
                        onClick={() => void handleExtractLineartOrPattern(primarySelected, 'lineart', 'vector')}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#F4F3EF] cursor-pointer"
                      >
                        <div className="text-xs font-semibold">AI 提取白描线稿（自动转 SVG）</div>
                        <div className="text-[10px] text-[#7A7F7C]">直连专用描线接口，出图自动矢量渲染于画布</div>
                      </button>
                      <div className="grid grid-cols-3 gap-1 px-2 pb-1">
                        {(
                          [
                            { id: 'vector', label: '标准白描' },
                            { id: 'minimal', label: '极简压铸' },
                            { id: 'fine', label: '精细工笔' },
                          ] as const
                        ).map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => void handleExtractLineartOrPattern(primarySelected, 'lineart', st.id)}
                            className="py-1 rounded-lg bg-[#FAF8F4] hover:bg-[#E9F3F1] hover:text-[#135B56] border border-black/[0.06] text-[10px] font-medium cursor-pointer"
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu('none');
                          setLineartModalNode(primarySelected);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#E9F3F1] text-[#135B56] cursor-pointer"
                      >
                        <div className="text-xs font-semibold flex items-center gap-1">
                          <PenTool className="w-3 h-3 shrink-0" />
                          <span>
                            {primarySelected.role === 'lineart'
                              ? '线稿精修导出（PNG / PSD / SVG）'
                              : '打开线稿精修工坊（自动轮廓提线）'}
                          </span>
                        </div>
                        <div className="text-[10px] text-[#545956]">
                          {primarySelected.role === 'lineart'
                            ? '去灰底噪点 · 适配 Procreate/PS 铺色与 AI 工艺制版'
                            : '彩图将自动边缘提线；如需精细工笔建议先点上方 AI 提线稿'}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExtractLineartOrPattern(primarySelected, 'pattern')}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#F4F3EF] cursor-pointer"
                      >
                        <div className="text-xs font-semibold">AI 扒取平面纹样 + 四方样机</div>
                        <div className="text-[10px] text-[#7A7F7C]">拉平花纹，实时贴丝巾/礼盒/杯身</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu('none');
                          setPatternModalNode(primarySelected);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#F4F3EF] cursor-pointer"
                      >
                        <div className="text-xs font-semibold">直接用此图做四方连续样机</div>
                        <div className="text-[10px] text-[#7A7F7C]">本地秒出丝巾/茶杯/帆布袋/手机壳</div>
                      </button>
                    </div>
                  )}
                </div>

                {/* Craft Material Fitting Room Popover */}
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'material' ? 'none' : 'material'))}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl hover:bg-white/10 text-xs cursor-pointer whitespace-nowrap"
                  >
                    <Palette className="w-3.5 h-3.5 text-[#FCD34D]" />
                    材质试衣间
                  </button>
                  {openMenu === 'material' && (
                    <div className="absolute bottom-full mb-2.5 left-0 z-50 w-[290px] rounded-2xl bg-white text-[#1A1D1C] shadow-2xl border border-black/10 p-3 space-y-2.5">
                      <div className="text-xs font-bold">锁死当前器型，同屏试穿多种工艺材质</div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {CRAFT_MATERIALS.map((mat) => {
                          const checked = pickedMaterials.includes(mat.id);
                          return (
                            <button
                              key={mat.id}
                              type="button"
                              onClick={() =>
                                setPickedMaterials((prev) =>
                                  prev.includes(mat.id) ? prev.filter((x) => x !== mat.id) : [...prev, mat.id].slice(0, 4)
                                )
                              }
                              className={`p-2 rounded-xl border text-left cursor-pointer transition-all ${
                                checked ? 'border-[#135B56] bg-[#135B56]/[0.06]' : 'border-black/10 hover:border-black/25'
                              }`}
                            >
                              <div className="flex items-center gap-1.5">
                                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: mat.swatch }} />
                                <span className="text-[11px] font-semibold truncate">{mat.name}</span>
                              </div>
                              <div className="text-[9.5px] text-[#868B87] mt-0.5">{mat.tier}</div>
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        disabled={pickedMaterials.length === 0}
                        onClick={() => void handleRunMaterialFitting(primarySelected)}
                        className="w-full py-2 rounded-xl bg-[#135B56] hover:bg-[#0F4945] text-white text-xs font-semibold cursor-pointer disabled:opacity-45"
                      >
                        一键试穿所选 {pickedMaterials.length} 种材质
                      </button>
                      <div className="pt-2 border-t border-black/[0.07] space-y-1.5">
                        <div className="text-[10.5px] font-semibold text-[#545956]">一键颜色替换（锁死造型与材质）</div>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            { name: '天青釉', hex: '#7FA9A0' },
                            { name: '故宫朱红', hex: '#9E2A2B' },
                            { name: '古法鎏金', hex: '#C49A45' },
                            { name: '月白瓷', hex: '#EAECEF' },
                            { name: '墨玉黑', hex: '#232629' },
                            { name: '敦煌石绿', hex: '#3B7A69' },
                          ].map((c) => (
                            <button
                              key={c.name}
                              type="button"
                              onClick={() => {
                                setOpenMenu('none');
                                void spawnGeneratedNode({
                                  parentIds: [primarySelected.id],
                                  edgeLabel: `换色·${c.name}`,
                                  role: 'material',
                                  title: `${primarySelected.title.slice(0, 10)} · ${c.name}`,
                                  badge: '颜色替换',
                                  prompt: `严格 100% 锁死参考图的器型轮廓、视角、背景与纹样布局不变，仅将产品主体配色替换为「${c.name}」（传统色系 ${c.hex}），保留原有光影与材质细节`,
                                  referenceImageUrl: primarySelected.imageUrl!,
                                  stageHint: 'deepen',
                                });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-black/10 hover:border-[#135B56] text-[10px] cursor-pointer"
                            >
                              <span className="w-2.5 h-2.5 rounded-full border border-black/15" style={{ backgroundColor: c.hex }} />
                              {c.name}
                            </button>
                          ))}
                        </div>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const col = customColorInput.trim();
                            if (!col) return;
                            setCustomColorInput('');
                            setOpenMenu('none');
                            void spawnGeneratedNode({
                              parentIds: [primarySelected.id],
                              edgeLabel: `换色·${col.slice(0, 4)}`,
                              role: 'material',
                              title: `${primarySelected.title.slice(0, 10)} · ${col}`,
                              badge: '颜色替换',
                              prompt: `严格 100% 锁死参考图的器型轮廓、视角、背景与纹样布局不变，仅将产品主体配色替换为「${col}」，保留原有光影与材质细节`,
                              referenceImageUrl: primarySelected.imageUrl!,
                              stageHint: 'deepen',
                            });
                          }}
                          className="flex gap-1"
                        >
                          <input
                            type="text"
                            value={customColorInput}
                            onChange={(e) => setCustomColorInput(e.target.value)}
                            placeholder="自定义颜色/色号（如 豆绿）"
                            className="flex-1 px-2 py-1 rounded-lg border border-black/12 text-[10.5px] outline-none focus:border-[#135B56]"
                          />
                          <button type="submit" className="px-2 py-1 rounded-lg bg-[#E9F3F1] text-[#135B56] text-[10.5px] font-semibold cursor-pointer">
                            换色
                          </button>
                        </form>
                      </div>
                    </div>
                  )}
                </div>

                {/* Point & Edit */}
                <button
                  type="button"
                  onClick={() => {
                    if (reviewOnlyMode) {
                      onNotify('当前为只读审阅模式，已锁定局部改稿；请点「批注」扎钉或点右上角「切换编辑」');
                      return;
                    }
                    setPointEditModal({ node: primarySelected });
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl hover:bg-white/10 text-xs cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Target className="w-3.5 h-3.5 text-[#93C5FD]" />
                  指哪改哪
                </button>

                {/* Scene, Deepen & Production Popover */}
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setOpenMenu((m) => (m === 'scene_land' ? 'none' : 'scene_land'))}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl hover:bg-white/10 text-xs cursor-pointer whitespace-nowrap"
                  >
                    <Package className="w-3.5 h-3.5 text-[#FDBA74]" />
                    展陈与落地
                  </button>
                  {openMenu === 'scene_land' && (
                    <div className="absolute bottom-full mb-2.5 right-0 z-50 w-[245px] rounded-2xl bg-white text-[#1A1D1C] shadow-2xl border border-black/10 p-1.5 space-y-0.5">
                      <div className="px-2.5 py-1 text-[10px] font-semibold text-[#9CA3AF]">卖相展示与氛围实拍</div>
                      <button
                        type="button"
                        onClick={() => void handleSpawnDerivedView(primarySelected, 'exhibition')}
                        className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-[#F4F3EF] text-xs cursor-pointer"
                      >
                        🏛️ 放进博物馆展柜 / 茶席氛围
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSpawnDerivedView(primarySelected, 'model_wear')}
                        className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-[#F4F3EF] text-xs cursor-pointer"
                      >
                        ✨ 模特佩戴 / 手持实拍种草图
                      </button>
                      <div className="my-1 border-t border-black/[0.06]" />
                      <div className="px-2.5 py-1 text-[10px] font-semibold text-[#9CA3AF]">同源深化与工厂打样</div>
                      <button
                        type="button"
                        onClick={() => void handleSpawnDerivedView(primarySelected, 'multiview')}
                        className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-[#F4F3EF] text-xs cursor-pointer"
                      >
                        📐 同源多视角三视图（2×2 合集）
                      </button>
                      <div className="grid grid-cols-4 gap-1 px-1.5 py-0.5">
                        {(
                          [
                            { k: 'view_front', label: '正视' },
                            { k: 'view_side', label: '侧视' },
                            { k: 'view_back', label: '背视' },
                            { k: 'view_top', label: '俯视' },
                          ] as const
                        ).map((v) => (
                          <button
                            key={v.k}
                            type="button"
                            onClick={() => void handleSpawnDerivedView(primarySelected, v.k)}
                            className="py-1 rounded-lg bg-[#FAF8F4] hover:bg-[#E9F3F1] hover:text-[#135B56] border border-black/[0.06] text-[10.5px] font-medium cursor-pointer"
                          >
                            {v.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleSpawnDerivedView(primarySelected, 'exploded')}
                        className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-[#F4F3EF] text-xs cursor-pointer"
                      >
                        🧩 结构拆分爆炸图
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSpawnDerivedView(primarySelected, 'components')}
                        className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-[#F4F3EF] text-xs cursor-pointer"
                      >
                        🔩 独立组件单件图（平铺清点）
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSpawnDerivedView(primarySelected, 'upscale')}
                        className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-[#F4F3EF] text-xs cursor-pointer"
                      >
                        🔍 细节放大 / 超清肌理修复
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSpawnDerivedView(primarySelected, 'packaging')}
                        className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-[#F4F3EF] text-xs cursor-pointer"
                      >
                        🎁 配套特种纸烫金礼盒
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu('none');
                          setDimensionModalNode(primarySelected);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-xl bg-[#E9F3F1]/75 hover:bg-[#E9F3F1] text-[#135B56] font-semibold text-xs cursor-pointer flex items-center gap-1.5"
                      >
                        <Ruler className="w-3.5 h-3.5 shrink-0" />
                        尺寸标注打样图（输入长×宽×高）
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSpawnNarrativeOrProofing('proofing')}
                        className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-[#F4F3EF] text-xs cursor-pointer"
                      >
                        📋 AI 起草工厂打样工艺单
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu('none');
                          sampleTargetNodeRef.current = primarySelected;
                          sampleUploadInputRef.current?.click();
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-[#F4F3EF] text-xs cursor-pointer"
                      >
                        📷 上传工厂首样与定稿并排验收
                      </button>
                      <div className="my-1 border-t border-black/[0.06]" />
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu('none');
                          setLayoutModalNode(primarySelected);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-[#E9F3F1] text-[#135B56] font-semibold text-xs cursor-pointer flex items-center gap-1.5"
                      >
                        <LayoutTemplate className="w-3.5 h-3.5" />
                        精修排版画布（去白底/真分层PSD）
                      </button>
                      <div className="my-1 border-t border-black/[0.06]" />
                      <div className="px-2.5 py-1 text-[10px] font-semibold text-[#9CA3AF]">专项创作工具</div>
                      <div className="grid grid-cols-3 gap-1 px-1 pb-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu('none');
                            setStudioModal('typography');
                          }}
                          className="flex flex-col items-center gap-1 py-2 px-1 rounded-xl hover:bg-[#F4F3EF] text-[10.5px] font-medium text-[#1A1D1C] cursor-pointer"
                        >
                          <Type className="w-3.5 h-3.5 text-[#6E49B8]" />
                          国风艺术字
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu('none');
                            setStudioModal('3d');
                          }}
                          className="flex flex-col items-center gap-1 py-2 px-1 rounded-xl hover:bg-[#F4F3EF] text-[10.5px] font-medium text-[#1A1D1C] cursor-pointer"
                        >
                          <Box className="w-3.5 h-3.5 text-[#8E6D3B]" />
                          3D 预演
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu('none');
                            setStudioModal('video');
                          }}
                          className="flex flex-col items-center gap-1 py-2 px-1 rounded-xl hover:bg-[#F4F3EF] text-[10.5px] font-medium text-[#1A1D1C] cursor-pointer"
                        >
                          <Film className="w-3.5 h-3.5 text-[#5D45A0]" />
                          图生短视频
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <span className="h-4 w-px bg-white/15 mx-0.5" />

                <button
                  type="button"
                  onClick={() => {
                    if (reviewOnlyMode) {
                      onNotify('只读审阅模式下不可变更主基准');
                      return;
                    }
                    pushUndoSnapshot('切换主基准');
                    setNodes((prev) =>
                      prev.map((n) => ({
                        ...n,
                        isMaster: n.id === primarySelected.id,
                        badge: n.id === primarySelected.id ? '主基准 ★' : n.badge === '主基准 ★' ? '创意方案' : n.badge,
                      }))
                    );
                    if (!isQuickMode) {
                      const prevCp = task.consistency;
                      const nextCp = {
                        locked: true,
                        masterConceptId: primarySelected.id,
                        silhouette:
                          (prevCp?.silhouette && !prevCp.silhouette.includes('自动提取') ? prevCp.silhouette : '') ||
                          dnaNode?.dna?.silhouette ||
                          `${task.artifactName}核心器型轮廓`,
                        motifPlacement: prevCp?.motifPlacement || (dnaNode?.dna?.activeMotifs || []).join('、') || '主体对称主纹样',
                        structureRelation: prevCp?.structureRelation || '顶盖、器身主体与底座承盘完整衔接',
                        proportion: prevCp?.proportion || '严格保持主基准图高宽比例',
                        colorPalette: prevCp?.colorPalette?.length ? prevCp.colorPalette : dnaNode?.dna?.colorPalette || [],
                        materialFinish: prevCp?.materialFinish || (task.materials || []).join('、') || '延续主基准材质工艺',
                        immutableElements: prevCp?.immutableElements?.length
                          ? prevCp.immutableElements
                          : (dnaNode?.dna?.activeMotifs || []).slice(0, 4),
                        seedLock: primarySelected.seed || prevCp?.seedLock || 0,
                        refWeight: prevCp?.refWeight || 0.85,
                      };
                      onUpdateTask({ ...task, consistency: nextCp });
                    }
                    onNotify(`已锚定「${primarySelected.title}」为主基准并更新产品特征档案（点左上角「特征档案已锁」可微调 7 项约束）`);
                  }}
                  title="锁定为视觉主基准"
                  className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                    primarySelected.isMaster ? 'bg-[#C8A35F]/25 text-[#FCD34D]' : 'hover:bg-white/10'
                  }`}
                >
                  <Star className="w-3.5 h-3.5" />
                  基准
                </button>

                <button
                  type="button"
                  onClick={() => setPinMode((v) => !v)}
                  title="Figma 式在图片具体位置扎钉留批注"
                  className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                    pinMode ? 'bg-[#F59E0B] text-white' : 'hover:bg-white/10'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  批注
                </button>
              </>
            ) : null}
          </div>
        )}

        {/* ==================== BOTTOM-CENTER FLOATING LOVART AI COMMAND DOCK ==================== */}
        <div
          data-canvas-ui="true"
          className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 w-[min(740px,calc(100%-32px))]"
        >
          <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-[0_12px_36px_rgba(26,29,28,0.14)] border border-black/[0.09] px-3 py-2 flex items-center gap-2">
            {/* Selected Anchor Chip */}
            <div className="hidden sm:flex items-center gap-1 px-2 py-1 rounded-xl bg-[#FAF8F4] border border-black/[0.07] text-[11px] text-[#545956] shrink-0 max-w-[190px]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#135B56] shrink-0" />
              <span className="truncate">
                {selectedNodes.length >= 2
                  ? `混搭 ${selectedNodes.length} 张图`
                  : primarySelected
                    ? `锚定: ${primarySelected.title.slice(0, 10)}`
                    : '全局文物基因'}
              </span>
            </div>

            <input
              ref={commandInputRef}
              type="text"
              disabled={reviewOnlyMode}
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !reviewOnlyMode) void handleRunFreeformCommand();
              }}
              placeholder={
                reviewOnlyMode
                  ? '当前为只读审阅模式，仅支持查看与扎图钉批注'
                  : selectedNodes.length >= 2
                    ? '输入混搭想法（如：取图1的龙纹配色，融合图2的极简杯型结构）...'
                    : '说大白话即可创作（如：把这件文物做成馆藏立体冰箱贴 / 写一份馆长汇报命名文案）...'
              }
              className="flex-1 bg-transparent text-xs sm:text-[13px] text-[#1A1D1C] placeholder:text-[#9CA3AF] outline-none disabled:cursor-not-allowed disabled:opacity-70"
            />

            <button
              type="button"
              disabled={!commandInput.trim() || isCommandRunning || reviewOnlyMode}
              onClick={() => void handleRunOrchestrate()}
              title="调用统一 AI 编排引擎（/api/ai/orchestrate），自动判断并执行线稿/概念/三视图/全套/工艺单"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 h-8 rounded-xl bg-[#E9F3F1] hover:bg-[#D4EAE6] text-[#135B56] text-[11px] font-semibold shrink-0 cursor-pointer disabled:opacity-40 transition-colors"
            >
              <GitBranch className="w-3.5 h-3.5" />
              智能编排
            </button>

            <button
              type="button"
              disabled={!commandInput.trim() || isCommandRunning}
              onClick={() => void handleRunFreeformCommand()}
              className="w-8 h-8 rounded-xl bg-[#135B56] hover:bg-[#0F4945] text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40 transition-colors"
            >
              {isCommandRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Shift Rubber-Band Marquee Selection Rectangle */}
        {marqueeBox && (
          <div
            style={{
              left: marqueeBox.x,
              top: marqueeBox.y,
              width: marqueeBox.w,
              height: marqueeBox.h,
            }}
            className="absolute z-30 pointer-events-none border-2 border-[#135B56] bg-[#135B56]/10 rounded-lg"
          />
        )}

        {/* Drag-over local image file overlay */}
        {isDragOverFile && (
          <div className="absolute inset-0 z-40 bg-[#135B56]/12 border-2 border-dashed border-[#135B56] flex items-center justify-center pointer-events-none">
            <div className="px-6 py-4 rounded-2xl bg-white shadow-xl flex items-center gap-3 text-sm font-semibold text-[#135B56]">
              <Upload className="w-5 h-5" />
              松手将文物图 / 爆款参考图 / 工厂实物图直接放入自由画布
            </div>
          </div>
        )}
      </div>

      {/* ==================== POPOVER: CREATE NEW REVIEW PIN ==================== */}
      {pendingPinDraft && (
        <div className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4">
          <div className="w-full max-w-[380px] bg-white rounded-2xl shadow-2xl border border-black/10 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#1A1D1C] flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-[#F59E0B]" />
                添加「{pinStage}」图钉批注
              </span>
              <button
                type="button"
                onClick={() => setPendingPinDraft(null)}
                className="p-1 rounded hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={3}
              autoFocus
              value={pendingPinDraft.content}
              onChange={(e) => setPendingPinDraft({ ...pendingPinDraft, content: e.target.value })}
              placeholder="写下此处修改建议（例如：此处龙纹鳞片再清晰些，釉色偏冷建议调暖）..."
              className="w-full p-2.5 rounded-xl border border-black/15 text-xs outline-none focus:border-[#135B56]"
            />
            <div className="space-y-1.5 pt-0.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-[#545956] inline-flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#D97706]" />
                  修改截止时间（将弹出提醒通知设计师）
                </span>
                <div className="inline-flex items-center gap-1">
                  {(['普通', '高'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPendingPinDraft({ ...pendingPinDraft, priority: p })}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-medium cursor-pointer border ${
                        (pendingPinDraft.priority || '普通') === p
                          ? p === '高'
                            ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                            : 'bg-[#135B56] text-white border-[#135B56]'
                          : 'bg-[#FAF8F4] text-[#545956] border-black/10'
                      }`}
                    >
                      {p === '高' ? '加急' : '普通'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                {[
                  { label: '今天 18:00', val: formatQuickDeadline(0, 18) },
                  { label: '明天 18:00', val: formatQuickDeadline(1, 18) },
                  { label: '3 天内', val: formatQuickDeadline(3, 18) },
                  { label: '不限时间', val: '' },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setPendingPinDraft({ ...pendingPinDraft, dueAt: opt.val })}
                    className={`px-2 py-1 rounded-lg text-[10.5px] border cursor-pointer ${
                      (pendingPinDraft.dueAt || '') === opt.val
                        ? 'bg-[#FEF3C7] text-[#B45309] border-[#F59E0B]/50 font-semibold'
                        : 'bg-[#FAF8F4] text-[#545956] border-black/10 hover:border-[#135B56]/40'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <input
                type="datetime-local"
                value={pendingPinDraft.dueAt ? pendingPinDraft.dueAt.replace(' ', 'T') : ''}
                onChange={(e) =>
                  setPendingPinDraft({
                    ...pendingPinDraft,
                    dueAt: e.target.value ? e.target.value.replace('T', ' ') : '',
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-black/12 text-[11px] text-[#1A1D1C]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingPinDraft(null)}
                className="px-3 py-1.5 rounded-lg text-xs text-[#6B7280] hover:bg-black/5 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveNewPin}
                className="px-4 py-1.5 rounded-lg bg-[#135B56] text-white text-xs font-semibold cursor-pointer"
              >
                确认扎钉
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== POPOVER: VIEW & ACT ON EXISTING REVIEW PIN ==================== */}
      {activePinPopover && (
        <div className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4">
          <div className="w-full max-w-[400px] bg-white rounded-2xl shadow-2xl border border-black/10 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded-md bg-[#FEF3C7] text-[#B45309] text-[11px] font-semibold">
                {activePinPopover.pin.stage} · {activePinPopover.pin.author}
              </span>
              <button
                type="button"
                onClick={() => setActivePinPopover(null)}
                className="p-1 rounded hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#1A1D1C] leading-relaxed bg-[#FAF8F4] p-3 rounded-xl">
              {activePinPopover.pin.content}
            </p>
            {activePinPopover.pin.dueAt && (
              <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FEF3C7] text-[#B45309] text-[11px] font-medium">
                <Clock className="w-3 h-3" />
                截止时间：{activePinPopover.pin.dueAt}
                {activePinPopover.pin.priority === '高' && (
                  <span className="ml-1 px-1.5 py-0.2 rounded bg-[#B91C1C] text-white text-[9.5px]">加急</span>
                )}
              </div>
            )}
            {(activePinPopover.pin.replies || []).length > 0 && (
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {(activePinPopover.pin.replies || []).map((rep) => (
                  <div
                    key={rep.id}
                    className="text-[11px] px-2.5 py-1.5 rounded-xl bg-[#E9F3F1]/75 text-[#135B56] border border-[#135B56]/15"
                  >
                    <span className="font-semibold">{rep.author}：</span>
                    {rep.content}
                    <span className="ml-1.5 text-[10px] opacity-70">{rep.createdAt}</span>
                  </div>
                ))}
              </div>
            )}
            {!isQuickMode && (
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={pinReplyText}
                  onChange={(e) => setPinReplyText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && pinReplyText.trim()) {
                      const txt = pinReplyText.trim();
                      const newReply = {
                        id: `rep-${Date.now()}`,
                        author: currentUserName,
                        role: currentUserRole,
                        content: txt,
                        createdAt: '刚刚',
                      };
                      setNodes((prev) =>
                        prev.map((n) =>
                          n.id === activePinPopover.nodeId
                            ? {
                                ...n,
                                pins: (n.pins || []).map((p) =>
                                  p.id === activePinPopover.pin.id
                                    ? { ...p, replies: [...(p.replies || []), newReply] }
                                    : p
                                ),
                              }
                            : n
                        )
                      );
                      setActivePinPopover({
                        ...activePinPopover,
                        pin: {
                          ...activePinPopover.pin,
                          replies: [...(activePinPopover.pin.replies || []), newReply],
                        },
                      });
                      setPinReplyText('');
                      void api
                        .createNotification({
                          taskId: task.id,
                          taskTitle: task.title,
                          kind: currentUserRole === 'lead' ? 'feedback_reply' : 'designer_feedback',
                          category: currentUserRole === 'lead' ? '主管回复批注' : '设计师批注反向反馈',
                          content: txt,
                          dueAt: activePinPopover.pin.dueAt || '',
                          nodeId: activePinPopover.nodeId,
                          pinId: activePinPopover.pin.id,
                        })
                        .catch(() => {});
                      onNotify('已发送回复并弹出提醒通知对方');
                    }
                  }}
                  placeholder={currentUserRole === 'lead' ? '补充回复给设计师...' : '反向反馈给主管（如：已按要求改完，请复核）...'}
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-black/15 text-xs outline-none focus:border-[#135B56]"
                />
                <button
                  type="button"
                  disabled={!pinReplyText.trim()}
                  onClick={() => {
                    const txt = pinReplyText.trim();
                    if (!txt) return;
                    const newReply = {
                      id: `rep-${Date.now()}`,
                      author: currentUserName,
                      role: currentUserRole,
                      content: txt,
                      createdAt: '刚刚',
                    };
                    setNodes((prev) =>
                      prev.map((n) =>
                        n.id === activePinPopover.nodeId
                          ? {
                              ...n,
                              pins: (n.pins || []).map((p) =>
                                p.id === activePinPopover.pin.id
                                  ? { ...p, replies: [...(p.replies || []), newReply] }
                                  : p
                              ),
                            }
                          : n
                      )
                    );
                    setActivePinPopover({
                      ...activePinPopover,
                      pin: {
                        ...activePinPopover.pin,
                        replies: [...(activePinPopover.pin.replies || []), newReply],
                      },
                    });
                    setPinReplyText('');
                    void api
                      .createNotification({
                        taskId: task.id,
                        taskTitle: task.title,
                        kind: currentUserRole === 'lead' ? 'feedback_reply' : 'designer_feedback',
                        category: currentUserRole === 'lead' ? '主管回复批注' : '设计师批注反向反馈',
                        content: txt,
                        dueAt: activePinPopover.pin.dueAt || '',
                        nodeId: activePinPopover.nodeId,
                        pinId: activePinPopover.pin.id,
                      })
                      .catch(() => {});
                    onNotify('已发送回复并弹出提醒通知对方');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#3730A3] hover:bg-[#312E81] text-white text-xs font-medium cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  反馈回复
                </button>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    pushUndoSnapshot('切换批注解决状态');
                    setNodes((prev) =>
                      prev.map((n) =>
                        n.id === activePinPopover.nodeId
                          ? {
                              ...n,
                              pins: (n.pins || []).map((p) =>
                                p.id === activePinPopover.pin.id ? { ...p, resolved: !p.resolved } : p
                              ),
                            }
                          : n
                      )
                    );
                    setActivePinPopover(null);
                    onNotify('已更新批注解决状态');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-black/12 text-xs text-[#1A1D1C] hover:bg-[#FAF8F4] cursor-pointer"
                >
                  <ClipboardCheck className="w-3.5 h-3.5 text-[#135B56]" />
                  {activePinPopover.pin.resolved ? '重新打开' : '标记已修改'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const pinId = activePinPopover.pin.id;
                    const nid = activePinPopover.nodeId;
                    pushUndoSnapshot('删除图钉批注');
                    setNodes((prev) =>
                      prev.map((n) =>
                        n.id === nid ? { ...n, pins: (n.pins || []).filter((p) => p.id !== pinId) } : n
                      )
                    );
                    onUpdateTask({
                      ...taskRef.current,
                      revisionNotes: (taskRef.current.revisionNotes || []).filter((r) => r.id !== pinId),
                    });
                    setActivePinPopover(null);
                    onNotify('已删除该条图钉批注（可按 Ctrl+Z 恢复）');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-black/12 text-xs text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  删除批注
                </button>
              </div>
              {!reviewOnlyMode && (
                <button
                  type="button"
                  onClick={() => {
                    const target = nodes.find((n) => n.id === activePinPopover.nodeId);
                    const content = activePinPopover.pin.content;
                    setActivePinPopover(null);
                    if (target) setPointEditModal({ node: target, initialPrompt: content });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0F4945] text-white text-xs font-semibold cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  一键按批注 AI 改稿
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: DESIGNER REVERSE FEEDBACK TO SUPERVISOR ==================== */}
      {showFeedbackModal && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setShowFeedbackModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] bg-white rounded-2xl shadow-2xl border border-black/10 p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquareReply className="w-4 h-4 text-[#3730A3]" />
                <span className="text-sm font-bold text-[#1A1D1C]">向主管发送反向反馈</span>
              </div>
              <button
                type="button"
                onClick={() => setShowFeedbackModal(false)}
                className="p-1 rounded-lg hover:bg-black/5 text-[#545956] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-[11px] text-[#656A67]">
              项目：<span className="font-medium text-[#1A1D1C]">{task.title}</span>
              {primarySelected && (
                <span className="ml-2 text-[#135B56]">· 关联卡片：{primarySelected.title}</span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                '已完成改稿，请主管复核',
                '工艺/尺寸需主管与馆方确认',
                '申请调整截止时间或增援',
                '阶段成果汇报与意见征询',
              ].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFeedbackCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] border cursor-pointer ${
                    feedbackCategory === cat
                      ? 'bg-[#EEF2FF] text-[#3730A3] border-[#6366F1] font-semibold'
                      : 'bg-[#FAF8F4] text-[#545956] border-black/10 hover:border-[#3730A3]/40'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <textarea
              rows={4}
              autoFocus
              value={feedbackContent}
              onChange={(e) => setFeedbackContent(e.target.value)}
              placeholder="请填写具体进展、遇到的工艺疑问或需要主管拍板的事项，提交后将在主管端即时弹窗提醒..."
              className="w-full p-3 rounded-xl border border-black/15 text-xs outline-none focus:border-[#3730A3]"
            />
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-[#545956] inline-flex items-center gap-1">
                <Clock className="w-3 h-3 text-[#3730A3]" />
                期望主管确认截止时间（选填）
              </label>
              <input
                type="datetime-local"
                value={feedbackDueAt ? feedbackDueAt.replace(' ', 'T') : ''}
                onChange={(e) =>
                  setFeedbackDueAt(e.target.value ? e.target.value.replace('T', ' ') : '')
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-black/12 text-[11px]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowFeedbackModal(false)}
                className="px-3.5 py-1.5 rounded-lg text-xs text-[#6B7280] hover:bg-black/5 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={sendingFeedback || !feedbackContent.trim()}
                onClick={() => void handleSendDesignerFeedback()}
                className="px-4 py-1.5 rounded-lg bg-[#3730A3] hover:bg-[#312E81] text-white text-xs font-semibold cursor-pointer disabled:opacity-45"
              >
                {sendingFeedback ? '发送中...' : '发送反馈（弹窗通知主管）'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: SEAMLESS PATTERN & REAL CARRIER MOCKUP ==================== */}
      {patternModalNode?.imageUrl && (
        <PatternMockupModal
          sourceImageUrl={patternModalNode.imageUrl}
          sourceTitle={patternModalNode.title}
          paletteHexes={(dnaNode?.dna?.colorPalette || []).map((c) => c.hex)}
          reviewOnlyMode={reviewOnlyMode}
          onAddMockupToCanvas={async (imgUrl, title) => {
            const persistedUrl = await persistDataUrlToServer(imgUrl, title);
            pushUndoSnapshot(`贴入样机「${title}」`);
            const pos = computeChildPosition(patternModalNode, 0, {
              type: 'image',
              role: 'pattern',
              badge: '四方样机',
            });
            const nid = `node-pat-${Date.now()}`;
            setNodes((prev) => [
              ...prev,
              {
                id: nid,
                type: 'image',
                role: 'pattern',
                title,
                badge: '纹样样机',
                x: pos.x,
                y: pos.y,
                width: 300,
                imageUrl: persistedUrl,
                beforeUrl: patternModalNode.imageUrl,
                pins: [],
              },
            ]);
            setEdges((prev) => [
              ...prev,
              { id: `e-pat-${patternModalNode.id}-${nid}`, from: patternModalNode.id, to: nid, label: '实物贴图' },
            ]);
            persistImageIntoTask(persistedUrl, title, 'pattern', `四方连续纹样样机：${title}`, false);
            setSelectedIds([nid]);
            onNotify(`已将「${title}」永久保存并贴入自由画布！`);
          }}
          onClose={() => setPatternModalNode(null)}
          onNotify={onNotify}
        />
      )}

      {/* ==================== MODAL: POINT-AND-EDIT (指哪改哪 — 非阻塞画布加载) ==================== */}
      {pointEditModal?.node.imageUrl && (
        <PointEditModal
          taskId={task.id}
          sourceImageUrl={pointEditModal.node.imageUrl}
          sourceTitle={pointEditModal.node.title}
          modelId={selectedModelId}
          modelVersion={selectedSubModelName || undefined}
          initialInstruction={pointEditModal.initialPrompt}
          onSubmitEdit={(payload) => {
            const src = pointEditModal.node;
            void handleRunPointEditInBackground(src, payload);
          }}
          onClose={() => setPointEditModal(null)}
          onNotify={onNotify}
          onAiCallCompleted={onAiCallCompleted}
        />
      )}

      {/* ==================== MODAL: FABRIC.JS RETOUCH, LAYOUT & LAYERED PSD ==================== */}
      {layoutModalNode?.imageUrl && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3">
          <div className="w-full h-full max-w-[1320px] max-h-[92vh] bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-black/15">
            <div className="h-10 px-3.5 bg-[#1A1D1C] text-white flex items-center justify-between text-xs shrink-0">
              <span className="flex items-center gap-1.5 font-semibold">
                <Layers className="w-3.5 h-3.5 text-[#5EEAD4]" />
                精修与排版画布 · 去白底 / 调色 / 印章 / 导出真分层 PSD
              </span>
              <button
                type="button"
                onClick={() => setLayoutModalNode(null)}
                className="px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                返回自由画布
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <Suspense
                fallback={
                  <div className="h-full flex items-center justify-center gap-2 text-xs text-[#135B56]">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    正在加载精修与排版引擎...
                  </div>
                }
              >
                <CanvaLayoutPanel
                  task={task}
                  initialImageUrl={layoutModalNode.imageUrl}
                  initialTitle={layoutModalNode.title}
                  reviewOnlyMode={reviewOnlyMode}
                  onSaveBackToProject={async (newUrl, title) => {
                    const persistedUrl = await persistDataUrlToServer(newUrl, title);
                    pushUndoSnapshot(`排版回传「${title}」`);
                    const pos = computeChildPosition(layoutModalNode, 0, {
                      type: 'image',
                      role: 'edited',
                      badge: '精修排版',
                    });
                    const nid = `node-lay-${Date.now()}`;
                    setNodes((prev) => [
                      ...prev,
                      {
                        id: nid,
                        type: 'image',
                        role: 'edited',
                        title,
                        badge: '精修排版',
                        x: pos.x,
                        y: pos.y,
                        width: 300,
                        imageUrl: persistedUrl,
                        beforeUrl: layoutModalNode.imageUrl,
                        pins: [],
                      },
                    ]);
                    setEdges((prev) => [
                      ...prev,
                      { id: `e-lay-${layoutModalNode.id}-${nid}`, from: layoutModalNode.id, to: nid, label: '排版定稿' },
                    ]);
                    persistImageIntoTask(persistedUrl, title, 'edited', title, false);
                    setLayoutModalNode(null);
                    setSelectedIds([nid]);
                  }}
                  onNotify={onNotify}
                />
              </Suspense>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: SIDE-BY-SIDE & SLIDER COMPARISON ==================== */}
      {compareModalPair && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-[920px] bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col">
            <div className="h-12 px-4 border-b border-black/[0.07] flex items-center justify-between">
              <span className="text-xs font-bold text-[#1A1D1C]">
                并排与滑块对照：{compareModalPair.left.title} ↔ {compareModalPair.right.title}
              </span>
              <button
                type="button"
                onClick={() => setCompareModalPair(null)}
                className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-[#ECEAE4] grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#545956]">{compareModalPair.left.title}</div>
                <img
                  src={compareModalPair.left.imageUrl}
                  alt={compareModalPair.left.title}
                  className="w-full aspect-square object-cover rounded-xl shadow border border-black/10 bg-white"
                />
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-[#135B56]">{compareModalPair.right.title}</div>
                <div className="relative w-full aspect-square rounded-xl overflow-hidden shadow border border-black/10 bg-white">
                  <img
                    src={compareModalPair.right.imageUrl}
                    alt={compareModalPair.right.title}
                    className="w-full h-full object-cover"
                  />
                  <div
                    style={{ clipPath: `inset(0 ${100 - compareSlider}% 0 0)` }}
                    className="absolute inset-0"
                  >
                    <img
                      src={compareModalPair.left.imageUrl}
                      alt="before"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div
                    style={{ left: `${compareSlider}%` }}
                    className="absolute top-0 bottom-0 w-0.5 bg-white shadow"
                  />
                </div>
                <div className="flex items-center gap-2 pt-1 text-[11px] text-[#545956]">
                  <span>左图</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={compareSlider}
                    onChange={(e) => setCompareSlider(Number(e.target.value))}
                    className="flex-1 accent-[#135B56] cursor-pointer"
                  />
                  <span>右图</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== DRAWER: KNOWLEDGE PICKER ==================== */}
      {showKnowledgeDrawer && (
        <KnowledgePickerDrawer
          open={showKnowledgeDrawer}
          assets={existingKnowledge}
          currentTaskTitle={task.title}
          currentCanvasImage={primarySelected?.imageUrl || artifactNode?.imageUrl || task.artifactImage}
          onClose={() => setShowKnowledgeDrawer(false)}
          onOpenFullKnowledge={() => {
            setShowKnowledgeDrawer(false);
            onJumpToKnowledge();
          }}
          onImport={(asset: KnowledgeAsset, mode: KnowledgeImportMode) => {
            if (reviewOnlyMode) {
              onNotify('当前为只读审阅模式，无法向设计师画布写入参考图');
              return;
            }
            if (mode === 'prompt_only') {
              const p = asset.prompt || `参考「${asset.title}」：${asset.designPhilosophy}`;
              setCommandInput(p);
              setShowKnowledgeDrawer(false);
              commandInputRef.current?.focus();
              onNotify(`已将「${asset.title}」的提示词填入底部输入框`);
              return;
            }
            pushUndoSnapshot(`引入知识库「${asset.title}」`);
            const pos = computeChildPosition(primarySelected || artifactNode || null, 0, {
              type: 'image',
              role: 'reference',
              badge: '上传参考',
            });
            const baseId = Date.now();
            const nid = `node-kb-${baseId}`;
            const toAdd: CanvasNode[] = [
              {
                id: nid,
                type: 'image',
                role: 'reference',
                title: `知识库 · ${asset.title}`,
                badge: '灵感参考',
                x: pos.x,
                y: pos.y,
                width: 280,
                imageUrl: asset.image,
                prompt: asset.prompt,
                negativePrompt: asset.negativePrompt,
                pins: [],
              },
            ];
            if (mode === 'all' && asset.referenceImage && asset.referenceImage !== asset.image) {
              toAdd.push({
                id: `node-kb-ref-${baseId}`,
                type: 'image',
                role: 'reference',
                title: `关联原图 · ${asset.title}`,
                badge: '原始参考图',
                x: pos.x + 305,
                y: pos.y,
                width: 260,
                imageUrl: asset.referenceImage,
                pins: [],
              });
            }
            setNodes((prev) => [...prev, ...toAdd]);
            setSelectedIds(toAdd.map((n) => n.id));
            if (mode === 'all' && asset.prompt) setCommandInput(asset.prompt);
            setShowKnowledgeDrawer(false);
            onNotify(
              mode === 'all'
                ? `已引入「${asset.title}」${toAdd.length > 1 ? '（含成品图、原始参考图与提示词）' : '（含成品图与提示词）'}`
                : `已将知识库参考图「${asset.title}」放入画布`
            );
          }}
        />
      )}

      {/* ==================== DRAWER: VERSION SNAPSHOTS ROLLBACK ==================== */}
      {showSnapshotsDrawer && (
        <div className="fixed inset-0 z-50 bg-black/35 flex justify-end">
          <div className="w-full max-w-[380px] bg-white h-full shadow-2xl flex flex-col">
            <div className="h-12 px-4 border-b border-black/[0.08] flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#1A1D1C]">项目历史快照与一键回滚</span>
              <div className="flex items-center gap-1.5">
                {!reviewOnlyMode && (
                  <button
                    type="button"
                    disabled={savingSnapshot}
                    onClick={async () => {
                      const label = window.prompt('输入快照备注（留空默认「手动保存画布快照」）', '阶段里程碑画布快照');
                      if (label === null) return;
                      setSavingSnapshot(true);
                      try {
                        const safeUrl = (u?: string) => (u && u.startsWith('data:') && u.length > 180000 ? '' : u);
                        const cleanNodes = nodesRef.current.map((n) => ({
                          ...n,
                          imageUrl: safeUrl(n.imageUrl),
                          beforeUrl: safeUrl(n.beforeUrl),
                          loading: false,
                          loadingText: undefined,
                        }));
                        await api.createTaskSnapshot(task.id, label.trim() || '手动保存画布快照', {
                          nodes: cleanNodes,
                          edges,
                          stageSections: stageSectionsRef.current,
                          savedAt: Date.now(),
                        });
                        await loadSnapshots();
                        onNotify('已保存完整画布快照（含卡片坐标、泳道、连线与文字卡）');
                      } catch (err) {
                        onNotify(err instanceof Error ? `保存快照失败：${err.message}` : '保存快照失败');
                      } finally {
                        setSavingSnapshot(false);
                      }
                    }}
                    className="px-2 py-1 rounded-lg bg-[#135B56] hover:bg-[#0F4945] text-white text-[10.5px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {savingSnapshot ? '保存中...' : '+ 保存快照'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowSnapshotsDrawer(false)}
                  className="p-1 rounded hover:bg-black/5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {loadingSnapshots ? (
                <div className="py-12 text-center text-xs text-[#868B87]">加载历史版本中...</div>
              ) : snapshots.length === 0 ? (
                <div className="py-12 text-center text-xs text-[#868B87]">暂无历史快照，每次保存更新将自动留档</div>
              ) : (
                snapshots.map((s) => (
                  <div key={s.id} className="p-3 rounded-xl border border-black/[0.08] bg-[#FAF9F6] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#1A1D1C] truncate">v{s.rev} · {s.actionLabel}</div>
                      <div className="text-[10.5px] text-[#868B87]">
                        {s.operatorName} · {s.createdAt}
                        {s.hasCanvasGraph && <span className="ml-1 text-[#135B56] font-medium">· 含完整画布</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={reviewOnlyMode}
                      onClick={async () => {
                        if (reviewOnlyMode) {
                          onNotify('只读审阅模式下不可回滚设计师项目，请先点右上角「切换编辑」');
                          return;
                        }
                        if (!window.confirm('确认回滚至该历史快照？当前状态会自动备份。')) return;
                        try {
                          const res = await api.rollbackTaskSnapshot(task.id, s.id);
                          pushUndoSnapshot(`历史回滚至 v${s.rev}`);
                          onUpdateTask(res.task);
                          if (res.canvasGraph && Array.isArray(res.canvasGraph.nodes) && res.canvasGraph.nodes.length > 0) {
                            const rNodes = (res.canvasGraph.nodes as CanvasNode[]).map((n) => ({ ...n, loading: false }));
                            const rEdges = Array.isArray(res.canvasGraph.edges) ? (res.canvasGraph.edges as CanvasEdge[]) : [];
                            const rSections = Array.isArray(res.canvasGraph.stageSections)
                              ? (res.canvasGraph.stageSections as typeof stageSections)
                              : [];
                            skipNextCloudSaveRef.current = true;
                            localSavedAtRef.current = res.canvasUpdatedAt || Date.now();
                            setNodes(rNodes);
                            setEdges(rEdges);
                            setStageSections(rSections);
                            try {
                              localStorage.setItem(storageKey, JSON.stringify({ nodes: rNodes, edges: rEdges, savedAt: localSavedAtRef.current }));
                              localStorage.setItem(`${storageKey}__sections`, JSON.stringify(rSections));
                            } catch { /* ignore */ }
                            onNotify('已完整回滚至该历史快照（含画布排布、泳道与文字卡）');
                          } else {
                            const rebuilt = buildInitialCanvasFromTask(res.task);
                            setNodes(rebuilt.nodes);
                            setEdges(rebuilt.edges);
                            onNotify('已回滚至所选历史快照并刷新画布（可按 Ctrl+Z 撤销）');
                          }
                          setShowSnapshotsDrawer(false);
                        } catch (err) {
                          onNotify(err instanceof Error ? err.message : '回滚失败');
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-black/12 hover:border-[#135B56] text-[11px] font-medium cursor-pointer shrink-0"
                    >
                      回滚
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: QUICK ARCHIVE TO OFFICIAL PROJECT ==================== */}
      {showQuickArchiveModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="w-full max-w-[400px] bg-white rounded-2xl shadow-2xl border border-black/10 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[#1A1D1C]">将自由创作成果归档至正式项目</span>
              <button
                type="button"
                onClick={() => setShowQuickArchiveModal(false)}
                className="p-1 rounded hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <select
              value={quickArchiveTargetId}
              onChange={(e) => setQuickArchiveTargetId(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-black/15 text-xs bg-[#FAF9F6] outline-none focus:border-[#135B56]"
            >
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}（{t.museum}）
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowQuickArchiveModal(false)}
                className="px-3 py-1.5 rounded-lg text-xs text-[#6B7280] hover:bg-black/5 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={!quickArchiveTargetId}
                onClick={() => {
                  setShowQuickArchiveModal(false);
                  onArchiveQuickToProject(quickArchiveTargetId);
                }}
                className="px-4 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0F4945] text-white text-xs font-semibold cursor-pointer disabled:opacity-45"
              >
                确认归档
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: DIMENSION CALLOUT PROOFING STUDIO (长×宽×高打样尺寸标注图) ==================== */}
      {dimensionModalNode?.imageUrl && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center">
              <div className="px-4 py-3 rounded-xl bg-white shadow-lg flex items-center gap-2 text-xs text-[#135B56]">
                <Loader2 className="w-4 h-4 animate-spin" />
                正在加载打样尺寸标注工作台...
              </div>
            </div>
          }
        >
          <DimensionProofingModal
            sourceNode={dimensionModalNode}
            allImageNodes={nodes.filter((n) => Boolean(n.imageUrl) && !n.loading)}
            existingProofing={nodes.find((n) => n.type === 'proofing' && n.proofing)?.proofing}
            dnaColors={dnaNode?.dna?.colorPalette}
            taskTitle={task.title}
            museum={task.museum}
            designerName={currentUserName}
            defaultMaterials={(task.materials || []).join('、')}
            onClose={() => setDimensionModalNode(null)}
            onApplyToCanvas={async (pngDataUrl, title, spec) => {
              const persistedUrl = await persistDataUrlToServer(pngDataUrl, title);
              pushUndoSnapshot(`工程打样图「${title}」`);
              const pos = computeChildPosition(dimensionModalNode, 0, {
                type: 'image',
                role: 'multiview',
                badge: '工程打样图',
                title,
              });
              const nid = `node-dim-${Date.now()}`;
              setNodes((prev) => [
                ...prev,
                {
                  id: nid,
                  type: 'image',
                  role: 'multiview',
                  title,
                  badge: '工程打样图',
                  x: pos.x,
                  y: pos.y,
                  width: 340,
                  imageUrl: persistedUrl,
                  beforeUrl: dimensionModalNode.imageUrl,
                  prompt: `工厂打样尺寸标注：${spec.summaryText} · ${spec.materialNote}`,
                  modelLabel: `${spec.length}×${spec.width}×${spec.height}${spec.unit}`,
                  pins: [],
                },
              ]);
              setEdges((prev) => [
                ...prev,
                {
                  id: `e-dim-${dimensionModalNode.id}-${nid}`,
                  from: dimensionModalNode.id,
                  to: nid,
                  label: `${spec.length}×${spec.width}×${spec.height}${spec.unit}`,
                },
              ]);
              persistImageIntoTask(
                persistedUrl,
                title,
                'multiview',
                `打样尺寸：${spec.summaryText}`,
                false
              );
              setSelectedIds([nid]);
              onNotify(`已生成 A3 工程打样图（${spec.summaryText}）并贴回画布！`);
            }}
            onGenerateProofingSpec={(spec) => {
              void handleSpawnNarrativeOrProofing(
                'proofing',
                undefined,
                `${spec.summaryText}；材质：${spec.materialNote}；工艺：${spec.craftNote}；色号：${spec.colorNote}`
              );
            }}
            onGenerateAiByDimensions={(spec, targetKind) => {
              const src = dimensionModalNode;
              const ratioDesc = `长 ${spec.length}${spec.unit} × 宽 ${spec.width}${spec.unit} × 高 ${spec.height}${spec.unit}`;
              const prompt =
                targetKind === 'lineart'
                  ? `严格锚定参考图的同一件文物/文创产品，保持真实比例（${ratioDesc}）与全部纹样细节，提取工业设计打样级高精度纯白底黑色正视工程线稿（闭合均匀细实线、清晰表达外轮廓与浮雕纹样、无灰底无阴影无渐变），严禁出现任何文字或数字`
                  : `必须 100% 严格像素级锚定输入参考图的同一件完整器物，完整保留从顶到底全部结构部件（顶盖、器身、高足/柄座、底托/承盘等），严格保持实物长宽高比例（${ratioDesc}），彻底移除原图深色背景，输出纯白 #FFFFFF 无影背景的工业设计标准 2×2 正交多视角三视图合集：左上正视图（0°）、右上右侧视图（90°）、左下背视图（180°）、右下俯视图（正上方 90° 垂直向下俯拍，呈真实顶面与底盘圆环轮廓）。工艺质感：${spec.materialNote}。四个视图角度必须截然不同，严禁把同一张正面图复制并排，严禁出现任何文字或乱码`;
              void spawnGeneratedNode({
                parentIds: [src.id],
                edgeLabel: `${ratioDesc} ${targetKind === 'lineart' ? '工程线稿' : '定寸三视图'}`,
                role: targetKind,
                title: `${src.title.slice(0, 10)} · ${targetKind === 'lineart' ? '工程线稿' : '定寸三视图'} ${spec.length}×${spec.width}×${spec.height}${spec.unit}`,
                badge: targetKind === 'lineart' ? '工程线稿' : '定寸三视图',
                prompt,
                referenceImageUrl: src.imageUrl!,
                stageHint: 'deepen',
              });
            }}
          />
        </Suspense>
      )}

      {/* ==================== MODAL: LINEART CLEANUP + TRANSPARENT PNG / MULTIPLY PSD / VECTOR SVG ==================== */}
      {lineartModalNode?.imageUrl && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center">
              <div className="px-4 py-3 rounded-xl bg-white shadow-lg flex items-center gap-2 text-xs text-[#135B56]">
                <Loader2 className="w-4 h-4 animate-spin" />
                正在加载线稿矢量工坊...
              </div>
            </div>
          }
        >
          <LineartExportModal
            sourceImageUrl={lineartModalNode.imageUrl}
            originalRefUrl={lineartModalNode.beforeUrl || artifactNode?.imageUrl || task.artifactImage}
            sourceTitle={lineartModalNode.title}
            isLineartSource={lineartModalNode.role === 'lineart'}
            reviewOnlyMode={reviewOnlyMode}
            onTriggerAiLineart={() => void handleExtractLineartOrPattern(lineartModalNode, 'lineart', 'vector')}
            onAddCleanLineartToCanvas={async (transparentDataUrl, title) => {
              const persistedUrl = await persistDataUrlToServer(transparentDataUrl, title);
              pushUndoSnapshot(`线稿精修「${title}」`);
              const pos = computeChildPosition(lineartModalNode, 0, {
                type: 'image',
                role: 'lineart',
                badge: '精修透明线稿',
                title,
              });
              const nid = `node-lineclean-${Date.now()}`;
              setNodes((prev) => [
                ...prev,
                {
                  id: nid,
                  type: 'image',
                  role: 'lineart',
                  title,
                  badge: '精修透明线稿',
                  x: pos.x,
                  y: pos.y,
                  width: 300,
                  imageUrl: persistedUrl,
                  beforeUrl: lineartModalNode.imageUrl,
                  pins: [],
                },
              ]);
              setEdges((prev) => [
                ...prev,
                { id: `e-lc-${lineartModalNode.id}-${nid}`, from: lineartModalNode.id, to: nid, label: '透明精修' },
              ]);
              persistImageIntoTask(persistedUrl, title, 'lineart', title, false);
              setSelectedIds([nid]);
              onNotify(`已将去噪透明线稿「${title}」永久保存并贴入自由画布！`);
            }}
            onClose={() => setLineartModalNode(null)}
            onNotify={onNotify}
          />
        </Suspense>
      )}

      {/* ==================== MODAL: SPECIALIZED STUDIO TOOLS (国风艺术字 / 3D 预演 / 图生短视频) ==================== */}
      {studioModal !== 'none' && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3"
          onClick={() => setStudioModal('none')}
        >
          <div
            className="w-full h-full max-w-[1260px] max-h-[90vh] bg-[#FAF9F6] rounded-2xl shadow-2xl overflow-hidden flex flex-col border border-black/15"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-11 px-4 bg-[#1A1D1C] text-white flex items-center justify-between text-xs shrink-0">
              <span className="flex items-center gap-2 font-semibold">
                {studioModal === 'typography' && <Type className="w-3.5 h-3.5 text-[#C4B5FD]" />}
                {studioModal === '3d' && <Box className="w-3.5 h-3.5 text-[#FCD34D]" />}
                {studioModal === 'video' && <Film className="w-3.5 h-3.5 text-[#A5B4FC]" />}
                {studioModal === 'typography'
                  ? '国风艺术字工坊 · 书法题字与烫金印章'
                  : studioModal === '3d'
                    ? '3D 建模与材质预演 · 360° 审视与 GLB/OBJ 导出'
                    : '图生短视频预演 · 博物馆展陈运镜与打光'}
              </span>
              <button
                type="button"
                onClick={() => setStudioModal('none')}
                className="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                返回自由画布
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-4">
              <Suspense
                fallback={
                  <div className="h-64 flex items-center justify-center gap-2 text-xs text-[#135B56]">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    正在加载专项创作引擎...
                  </div>
                }
              >
                {studioModal === 'typography' && (
                  <ArtTypographyPanel
                    task={task}
                    onSaveAsConcept={async (dataUrl, title, prompt) => {
                      const persistedUrl = await persistDataUrlToServer(dataUrl, title);
                      pushUndoSnapshot(`艺术字「${title}」`);
                      const anchor = primarySelected || masterNode || artifactNode || null;
                      const pos = computeChildPosition(anchor, 0, {
                        type: 'image',
                        role: 'concept',
                        badge: '国风艺术字',
                        title,
                      });
                      const nid = `node-typo-${Date.now()}`;
                      setNodes((prev) => [
                        ...prev,
                        {
                          id: nid,
                          type: 'image',
                          role: 'concept',
                          title,
                          badge: '国风艺术字',
                          x: pos.x,
                          y: pos.y,
                          width: 300,
                          imageUrl: persistedUrl,
                          prompt,
                          pins: [],
                        },
                      ]);
                      if (anchor) {
                        setEdges((prev) => [
                          ...prev,
                          { id: `e-typo-${anchor.id}-${nid}`, from: anchor.id, to: nid, label: '题字设计' },
                        ]);
                      }
                      persistImageIntoTask(persistedUrl, title, 'concept', prompt, false);
                      setSelectedIds([nid]);
                      setStudioModal('none');
                      onNotify(`已将艺术字「${title}」永久保存并贴入自由画布！`);
                    }}
                    onNotify={onNotify}
                  />
                )}
                {studioModal === '3d' && (
                  <Jewelry3DPreviewPanel
                    task={{
                      ...task,
                      concepts:
                        primarySelected?.imageUrl
                          ? [
                              {
                                id: primarySelected.id,
                                title: primarySelected.title,
                                image: primarySelected.imageUrl,
                                modelId: selectedModelId,
                                prompt: primarySelected.prompt || task.brief,
                                seed: 10000001,
                                aspectRatio: '1:1',
                                isMaster: true,
                                createdAt: '当前选中',
                                styleTag: primarySelected.badge,
                              },
                              ...task.concepts.filter((c) => c.image !== primarySelected.imageUrl),
                            ]
                          : task.concepts,
                    }}
                    onNotify={onNotify}
                  />
                )}
                {studioModal === 'video' && (
                  <ProductVideoPanel
                    task={task}
                    masterImage={primarySelected?.imageUrl || masterNode?.imageUrl || task.artifactImage}
                    onVideoCreated={({ videoUrl, title, durationSec, modelLabel, prompt }) => {
                      const anchor = primarySelected || masterNode || nodes[0] || null;
                      const pos = computeChildPosition(anchor, 0, {
                        type: 'image',
                        role: 'video',
                        badge: '展示短视频',
                        title,
                      });
                      const vidId = `node-video-${Date.now()}-${Math.floor(Math.random() * 999)}`;
                      const newVideoNode: CanvasNode = {
                        id: vidId,
                        type: 'image',
                        role: 'video',
                        title,
                        badge: '展示短视频',
                        x: pos.x,
                        y: pos.y,
                        width: 320,
                        imageUrl: anchor?.imageUrl || task.artifactImage,
                        videoUrl,
                        videoDurationSec: durationSec,
                        videoModelLabel: modelLabel,
                        modelLabel,
                        prompt,
                        authorId: currentUserId,
                        authorName: currentUserName,
                        updatedAt: Date.now(),
                        updatedBy: currentUserName,
                        pins: [],
                      };
                      pushUndoSnapshot(`回写产品展示短视频「${title}」`);
                      setNodes((prev) => [...prev, newVideoNode]);
                      if (anchor) {
                        setEdges((prev) => [
                          ...prev,
                          { id: `e-vid-${anchor.id}-${vidId}`, from: anchor.id, to: vidId, label: '展示短视频' },
                        ]);
                      }
                      setSelectedIds([vidId]);
                      setStudioModal('none');
                    }}
                    onNotify={onNotify}
                  />
                )}
              </Suspense>
            </div>
          </div>
        </div>
      )}

      {/* ==================== DRAWER: PROJECT REFERENCE MATERIAL LIBRARY ==================== */}
      {showRefMaterialDrawer && (
        <ReferenceMaterialDrawer
          task={task}
          currentUserName={currentUserName}
          isReviewer={reviewOnlyMode}
          onUpdateTask={onUpdateTask}
          onImportToCanvas={(items) => {
            const baseX = (nodes[0]?.x ?? 80) - 340;
            const baseY = nodes[0]?.y ?? 80;
            const created: CanvasNode[] = items.map((item, idx) => ({
              id: `node-refmat-${Date.now()}-${idx}-${Math.floor(Math.random() * 999)}`,
              type: 'image',
              role: item.materialType === 'hand_sketch' ? 'lineart' : 'reference',
              title: `${item.name}（${VIEW_ANGLE_LABELS[item.viewAngle]}）`,
              badge: `参考 · ${VIEW_ANGLE_LABELS[item.viewAngle]}`,
              x: baseX,
              y: baseY + idx * 350,
              width: 280,
              imageUrl: item.url,
              refSource: item.source,
              refUsageNote: item.usageNote,
              refViewAngle: VIEW_ANGLE_LABELS[item.viewAngle],
              prompt: `来源：${item.source}；说明：${item.usageNote}`,
              authorId: currentUserId,
              authorName: currentUserName,
              updatedAt: Date.now(),
              updatedBy: currentUserName,
              pins: [],
            }));
            pushUndoSnapshot(`带入 ${created.length} 份项目参考素材`);
            setNodes((prev) => [...prev, ...created]);
            setSelectedIds(created.map((c) => c.id));
            setShowRefMaterialDrawer(false);
            onNotify(`已将 ${created.length} 份参考素材带入画布（保留来源与视角标注）`);
          }}
          onClose={() => setShowRefMaterialDrawer(false)}
          onNotify={onNotify}
        />
      )}

      {/* ==================== DRAWER: FORMAL VERSIONS, REVIEWS & FACTORY PROOFING ==================== */}
      {showReviewProofingDrawer && (
        <ReviewProofingDrawer
          task={task}
          canvasNodes={nodes}
          currentUserName={currentUserName}
          isReviewer={reviewOnlyMode}
          onUpdateTask={onUpdateTask}
          onCompareImages={(pair) => {
            const pseudoNodes: CanvasNode[] = pair.map((p, idx) => ({
              id: `cmp-${idx}-${Date.now()}`,
              type: 'image',
              role: 'concept',
              title: p.title,
              badge: p.badge || '版本对比',
              x: 0,
              y: 0,
              width: 300,
              imageUrl: p.imageUrl,
            }));
            setShowReviewProofingDrawer(false);
            setMultiCompareNodes(pseudoNodes);
          }}
          onClose={() => setShowReviewProofingDrawer(false)}
          onNotify={onNotify}
        />
      )}

      {/* ==================== MODAL: KNOWLEDGE ARCHIVE CONFIRMATION (权限确认与理念补录) ==================== */}
      {archiveDraft && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setArchiveDraft(null)}
        >
          <div
            className="w-full max-w-[480px] bg-white rounded-2xl shadow-2xl border border-black/10 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-12 px-5 border-b border-black/[0.07] flex items-center justify-between bg-[#FAF9F6]">
              <span className="text-sm font-bold text-[#1A1D1C] flex items-center gap-1.5">
                <BookmarkPlus className="w-4 h-4 text-[#B58E49]" />
                确认沉淀至企业设计知识库
              </span>
              <button
                type="button"
                onClick={() => setArchiveDraft(null)}
                className="p-1 rounded-lg hover:bg-black/5 text-[#545956] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#FAF8F4] border border-black/[0.06]">
                {archiveDraft.node.imageUrl && (
                  <img
                    src={archiveDraft.node.imageUrl}
                    alt={archiveDraft.title}
                    className="w-16 h-16 rounded-lg object-cover border border-black/10 shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1 text-[11px] text-[#545956]">
                  <div className="font-semibold text-[#1A1D1C] truncate">{task.museum} · {task.dynasty}</div>
                  <div className="truncate">自动关联：参考原图 · 模型 {archiveDraft.node.modelLabel || selectedModelId} · 提示词</div>
                  {task.authScope === 'project_only' && (
                    <div className="text-[#B91C1C] font-medium">馆方项目授权素材：已默认设为「馆方受限」</div>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#1A1D1C]">案例标题</label>
                <input
                  type="text"
                  value={archiveDraft.title}
                  onChange={(e) => setArchiveDraft({ ...archiveDraft, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-black/15 text-xs outline-none focus:border-[#135B56]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#1A1D1C]">共享权限范围（确认后入库，避免未定稿误发全员）</label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'personal', label: '个人草稿', sub: '仅自己可见与复用' },
                      { id: 'department', label: '部门共享', sub: '本设计组内复用' },
                      { id: 'enterprise', label: '全员共享', sub: '全体设计师可检索' },
                      { id: 'restricted', label: '馆方受限', sub: '受授权约束，仅限授权人' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setArchiveDraft({ ...archiveDraft, scope: opt.id })}
                      className={`p-2 rounded-xl border text-left cursor-pointer transition-all ${
                        archiveDraft.scope === opt.id
                          ? 'border-[#135B56] bg-[#E9F3F1]/70'
                          : 'border-black/10 hover:border-black/25'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#1A1D1C]">{opt.label}</div>
                      <div className="text-[10px] text-[#6E7370]">
                        {opt.id === 'enterprise' && currentUserRole !== 'lead' ? '提交后待主管确认发布' : opt.sub}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {(() => {
                const dup =
                  archiveDraft.title.trim().length >= 3
                    ? existingKnowledge.find(
                        (k) =>
                          k.image === archiveDraft.node.imageUrl ||
                          k.title.toLowerCase() === archiveDraft.title.trim().toLowerCase()
                      )
                    : undefined;
                if (!dup) return null;
                return (
                  <div className="px-3 py-2 rounded-xl bg-[#FEF3C7]/80 border border-[#F59E0B]/35 text-[11px] text-[#92400E]">
                    去重提醒：知识库中已有相同或同名条目「{dup.title}」，请核对避免重复收录。
                  </div>
                );
              })()}

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#1A1D1C]">适用场景</label>
                <input
                  type="text"
                  value={archiveDraft.applicableScene}
                  onChange={(e) => setArchiveDraft({ ...archiveDraft, applicableScene: e.target.value })}
                  placeholder="如：书房雅器、博物馆伴手礼、节庆联名礼盒..."
                  className="w-full px-3 py-1.5 rounded-xl border border-black/15 text-xs outline-none focus:border-[#135B56]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#1A1D1C]">设计理念</label>
                <textarea
                  rows={3}
                  value={archiveDraft.designPhilosophy}
                  onChange={(e) => setArchiveDraft({ ...archiveDraft, designPhilosophy: e.target.value })}
                  placeholder="简要记录纹样提取思路、材质工艺经验或适用文创品类..."
                  className="w-full px-3 py-2 rounded-xl border border-black/15 text-xs outline-none focus:border-[#135B56]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#1A1D1C]">检索标签（顿号或逗号分隔）</label>
                <input
                  type="text"
                  value={archiveDraft.tags}
                  onChange={(e) => setArchiveDraft({ ...archiveDraft, tags: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-black/15 text-xs outline-none focus:border-[#135B56]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-black/[0.06]">
                <button
                  type="button"
                  onClick={() => setArchiveDraft(null)}
                  className="px-3.5 py-1.5 rounded-lg text-xs text-[#6B7280] hover:bg-black/5 cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const tagsArr = archiveDraft.tags
                      .split(/[、,，\s]+/)
                      .map((t) => t.trim())
                      .filter(Boolean);
                    const paramBits = [
                      archiveDraft.node.modelLabel || selectedModelId,
                      archiveDraft.node.seed != null ? `Seed: ${archiveDraft.node.seed}` : '',
                      archiveDraft.node.referenceConditioned ? '图生图锁一致' : '',
                    ].filter(Boolean);
                    onArchiveToKnowledge({
                      id: `ka-${Date.now()}`,
                      type: archiveDraft.node.role === 'artifact' ? 'artifact' : 'case',
                      title: archiveDraft.title.trim() || archiveDraft.node.title,
                      museum: task.museum,
                      dynasty: task.dynasty,
                      category: task.category,
                      image: archiveDraft.node.imageUrl!,
                      referenceImage: archiveDraft.node.beforeUrl || task.artifactImage || undefined,
                      prompt:
                        archiveDraft.node.prompt ||
                        `${task.title} · ${archiveDraft.title.trim() || archiveDraft.node.title}`,
                      negativePrompt: archiveDraft.node.negativePrompt || undefined,
                      paramsSummary: paramBits.join(' · ') || undefined,
                      designPhilosophy: archiveDraft.designPhilosophy.trim() || task.brief,
                      applicableScene: archiveDraft.applicableScene.trim() || undefined,
                      sourceTaskId: task.id,
                      sourceTaskTitle: task.title,
                      version: archiveDraft.node.badge,
                      modelId: selectedModelId,
                      author: currentUserName,
                      department: '设计部',
                      scope: archiveDraft.scope,
                      tags: tagsArr.length > 0 ? tagsArr : [task.dynasty, task.category].filter(Boolean),
                      reuseCount: 0,
                      createdAt: new Date().toISOString().slice(0, 10),
                    });
                    setArchiveDraft(null);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0F4945] text-white text-xs font-semibold cursor-pointer"
                >
                  确认沉淀入库
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: RESTRICTED MUSEUM ASSET OUTBOUND COMPLIANCE GUARD ==================== */}
      {restrictedGuardModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setRestrictedGuardModal(null)}
        >
          <div
            className="w-full max-w-[430px] bg-white rounded-2xl shadow-2xl border border-[#F59E0B]/40 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-bold text-[#1A1D1C]">馆方受限素材外发提醒</div>
                <p className="text-xs text-[#545956] leading-relaxed">
                  本项目已标记为<strong>「馆方项目授权（仅限本项目使用）」</strong>。即将执行「{restrictedGuardModal.actionLabel}」，会将参考图发送至当前选中的外部 AI 模型（{selectedSubModelName || selectedModelId}）。
                </p>
                <p className="text-[11px] text-[#7A7F7C] leading-relaxed">
                  请确认馆方授权允许使用已配置的企业中转/关闭训练模式的外部接口；确认后本次会话内不再重复提示。
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRestrictedGuardModal(null)}
                className="px-3.5 py-1.5 rounded-lg text-xs text-[#6B7280] hover:bg-black/5 cursor-pointer"
              >
                暂不外发
              </button>
              <button
                type="button"
                onClick={restrictedGuardModal.onConfirm}
                className="px-4 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0F4945] text-white text-xs font-semibold cursor-pointer"
              >
                已核实授权，继续执行
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CARD INSPECTOR (改名 / 查看微调提示词再生成 / 原图直下) ==================== */}
      {inspectNodeDraft && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setInspectNodeDraft(null)}
        >
          <div
            className="w-full max-w-[500px] bg-white rounded-2xl shadow-2xl border border-black/10 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-12 px-5 border-b border-black/[0.07] flex items-center justify-between bg-[#FAF9F6]">
              <span className="text-sm font-bold text-[#1A1D1C] flex items-center gap-1.5">
                <Pencil className="w-4 h-4 text-[#135B56]" />
                卡片命名与提示词微调
              </span>
              <button
                type="button"
                onClick={() => setInspectNodeDraft(null)}
                className="p-1 rounded-lg hover:bg-black/5 text-[#545956] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {inspectNodeDraft.node.imageUrl && (
                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#FAF8F4] border border-black/[0.06]">
                  <img
                    src={inspectNodeDraft.node.imageUrl}
                    alt={inspectNodeDraft.title}
                    className="w-16 h-16 rounded-lg object-cover border border-black/10 shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1 text-[11px] text-[#545956]">
                    <div className="font-semibold text-[#1A1D1C]">{inspectNodeDraft.node.badge}</div>
                    <div className="truncate">
                      出图引擎：{inspectNodeDraft.node.modelLabel || '本地/已锚定原图'}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDownloadOriginalImage(inspectNodeDraft.node)}
                      className="inline-flex items-center gap-1 text-[#135B56] font-medium hover:underline cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      下载高清原图
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#1A1D1C]">卡片名称</label>
                <input
                  type="text"
                  disabled={reviewOnlyMode}
                  value={inspectNodeDraft.title}
                  onChange={(e) => setInspectNodeDraft({ ...inspectNodeDraft, title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-black/15 text-xs outline-none focus:border-[#135B56] disabled:bg-[#F4F3EF]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#1A1D1C]">生成提示词（可复制或微调后再出一张）</label>
                  {inspectNodeDraft.prompt.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(inspectNodeDraft.prompt);
                        onNotify('已复制完整提示词');
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-[#135B56] hover:underline cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      复制
                    </button>
                  )}
                </div>
                <textarea
                  rows={4}
                  value={inspectNodeDraft.prompt}
                  onChange={(e) => setInspectNodeDraft({ ...inspectNodeDraft, prompt: e.target.value })}
                  placeholder="此卡暂无提示词，可直接写下修改方向点击下方「按微调提示词再出一张」..."
                  className="w-full px-3 py-2 rounded-xl border border-black/15 text-xs leading-relaxed outline-none focus:border-[#135B56]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#1A1D1C]">反向提示词（严禁出现）</label>
                  <input
                    type="text"
                    disabled={reviewOnlyMode}
                    value={inspectNodeDraft.negativePrompt}
                    onChange={(e) => setInspectNodeDraft({ ...inspectNodeDraft, negativePrompt: e.target.value })}
                    placeholder="如：现代塑料感、畸变、水印文字..."
                    className="w-full px-3 py-1.5 rounded-xl border border-black/15 text-xs outline-none focus:border-[#135B56] disabled:bg-[#F4F3EF]"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-[#1A1D1C]">随机种子（Seed 复现）</label>
                    {!reviewOnlyMode && (
                      <button
                        type="button"
                        onClick={() =>
                          setInspectNodeDraft({
                            ...inspectNodeDraft,
                            seed: String(Math.floor(Math.random() * 2147483647)),
                          })
                        }
                        className="inline-flex items-center gap-0.5 text-[10.5px] text-[#135B56] hover:underline cursor-pointer"
                      >
                        <Dices className="w-3 h-3" />
                        随机
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={reviewOnlyMode}
                    value={inspectNodeDraft.seed}
                    onChange={(e) =>
                      setInspectNodeDraft({
                        ...inspectNodeDraft,
                        seed: e.target.value.replace(/[^\d]/g, '').slice(0, 10),
                      })
                    }
                    placeholder="留空随机（如 428193）"
                    className="w-full px-3 py-1.5 rounded-xl border border-black/15 text-xs outline-none focus:border-[#135B56] disabled:bg-[#F4F3EF]"
                  />
                  {inspectNodeDraft.node.seedSupported === false && (
                    <p className="text-[10px] text-[#B45309] leading-snug">
                      注：当前 GPT-Image 系列接口暂不支持固定 Seed，切换至 Liblib / Flux 等引擎时将严格按此种子复现。
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/[0.06]">
                {!reviewOnlyMode && inspectNodeDraft.node.imageUrl && inspectNodeDraft.prompt.trim() ? (
                  <button
                    type="button"
                    onClick={() => {
                      const src = inspectNodeDraft.node;
                      const nextPrompt = inspectNodeDraft.prompt.trim();
                      const nextNeg = inspectNodeDraft.negativePrompt.trim();
                      const parsedSeed = inspectNodeDraft.seed.trim() ? Number(inspectNodeDraft.seed.trim()) : null;
                      const nextTitle = `${(inspectNodeDraft.title.trim() || src.title).slice(0, 12)} · 微调版`;
                      setInspectNodeDraft(null);
                      void spawnGeneratedNode({
                        parentIds: [src.id],
                        edgeLabel: '提示词微调',
                        role: src.role === 'artifact' ? 'concept' : src.role,
                        title: nextTitle,
                        badge: '微调版本',
                        prompt: nextPrompt,
                        negativePrompt: nextNeg || undefined,
                        seed: parsedSeed !== null && Number.isFinite(parsedSeed) ? parsedSeed : null,
                        referenceImageUrl: src.beforeUrl || src.imageUrl!,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E9F3F1] hover:bg-[#D4EAE6] text-[#135B56] text-xs font-semibold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    按微调提示词再出一张
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setInspectNodeDraft(null)}
                    className="px-3 py-1.5 rounded-lg text-xs text-[#6B7280] hover:bg-black/5 cursor-pointer"
                  >
                    关闭
                  </button>
                  {!reviewOnlyMode && (
                    <button
                      type="button"
                      onClick={() => {
                        const nid = inspectNodeDraft.node.id;
                        const nextTitle = inspectNodeDraft.title.trim() || inspectNodeDraft.node.title;
                        const nextPrompt = inspectNodeDraft.prompt;
                        const nextNeg = inspectNodeDraft.negativePrompt.trim();
                        const parsedSeed = inspectNodeDraft.seed.trim() ? Number(inspectNodeDraft.seed.trim()) : undefined;
                        pushUndoSnapshot(`修改卡片名称「${nextTitle}」`);
                        setNodes((prev) =>
                          prev.map((n) =>
                            n.id === nid
                              ? {
                                  ...n,
                                  title: nextTitle,
                                  prompt: nextPrompt || n.prompt,
                                  negativePrompt: nextNeg || undefined,
                                  seed: parsedSeed !== undefined && Number.isFinite(parsedSeed) ? parsedSeed : undefined,
                                }
                              : n
                          )
                        );
                        setInspectNodeDraft(null);
                        onNotify('已更新卡片名称与生成参数记录');
                      }}
                      className="px-4 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0F4945] text-white text-xs font-semibold cursor-pointer"
                    >
                      保存修改
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: 7-FIELD PRODUCT FEATURE PROFILE (产品特征档案) ==================== */}
      {showFeatureProfileModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setShowFeatureProfileModal(false)}
        >
          <div
            className="w-full max-w-[540px] max-h-[88vh] bg-white rounded-2xl shadow-2xl border border-black/10 overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-12 px-5 border-b border-black/[0.07] flex items-center justify-between bg-[#FAF9F6]">
              <span className="text-sm font-bold text-[#1A1D1C] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#135B56]" />
                产品特征档案（7 项一致性约束）
              </span>
              <button
                type="button"
                onClick={() => setShowFeatureProfileModal(false)}
                className="p-1 rounded-lg hover:bg-black/5 text-[#545956] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 text-xs">
              <label className="flex items-center justify-between p-2.5 rounded-xl bg-[#E9F3F1]/70 border border-[#135B56]/15 cursor-pointer">
                <span className="font-semibold text-[#135B56]">生图时自动注入以下特征档案约束</span>
                <input
                  type="checkbox"
                  disabled={reviewOnlyMode}
                  checked={Boolean(task.consistency?.locked)}
                  onChange={(e) =>
                    onUpdateTask({
                      ...task,
                      consistency: {
                        masterConceptId: task.consistency?.masterConceptId || masterNode?.id || '',
                        silhouette: task.consistency?.silhouette || dnaNode?.dna?.silhouette || '',
                        motifPlacement: task.consistency?.motifPlacement || '',
                        structureRelation: task.consistency?.structureRelation || '',
                        proportion: task.consistency?.proportion || '',
                        colorPalette: task.consistency?.colorPalette || dnaNode?.dna?.colorPalette || [],
                        materialFinish: task.consistency?.materialFinish || (task.materials || []).join('、'),
                        immutableElements: task.consistency?.immutableElements || dnaNode?.dna?.activeMotifs || [],
                        seedLock: task.consistency?.seedLock || 0,
                        refWeight: task.consistency?.refWeight || 0.85,
                        locked: e.target.checked,
                      },
                    })
                  }
                  className="accent-[#135B56] w-4 h-4"
                />
              </label>
              {(
                [
                  { key: 'silhouette', label: '1. 核心外形', placeholder: '如：尖顶镂空博山盖、高足承盘、细长竖向轮廓' },
                  { key: 'motifPlacement', label: '2. 纹样位置', placeholder: '如：盖面叠峦瑞兽、器腹错金云气纹、底盘卷云边' },
                  { key: 'structureRelation', label: '3. 结构关系', placeholder: '如：顶盖子母口扣合、盘龙支柱连接炉腹与承盘' },
                  { key: 'proportion', label: '4. 比例规范', placeholder: '如：通高:最大外径 ≈ 1.68:1，严禁压扁' },
                  { key: 'materialFinish', label: '5. 材质工艺', placeholder: '如：仿古青铜做旧、错金描金、天青釉开片' },
                ] as const
              ).map((f) => (
                <div key={f.key} className="space-y-1">
                  <label className="font-medium text-[#1A1D1C]">{f.label}</label>
                  <input
                    type="text"
                    disabled={reviewOnlyMode}
                    value={(task.consistency?.[f.key] as string) || ''}
                    onChange={(e) =>
                      onUpdateTask({
                        ...task,
                        consistency: {
                          locked: Boolean(task.consistency?.locked),
                          masterConceptId: task.consistency?.masterConceptId || masterNode?.id || '',
                          silhouette: task.consistency?.silhouette || '',
                          motifPlacement: task.consistency?.motifPlacement || '',
                          structureRelation: task.consistency?.structureRelation || '',
                          proportion: task.consistency?.proportion || '',
                          colorPalette: task.consistency?.colorPalette || dnaNode?.dna?.colorPalette || [],
                          materialFinish: task.consistency?.materialFinish || '',
                          immutableElements: task.consistency?.immutableElements || [],
                          seedLock: task.consistency?.seedLock || 0,
                          refWeight: task.consistency?.refWeight || 0.85,
                          [f.key]: e.target.value,
                        },
                      })
                    }
                    placeholder={f.placeholder}
                    className="w-full px-3 py-1.5 rounded-xl border border-black/15 outline-none focus:border-[#135B56] disabled:bg-[#F4F3EF]"
                  />
                </div>
              ))}
              <div className="space-y-1">
                <label className="font-medium text-[#1A1D1C]">6. 色彩约束（色卡）</label>
                <div className="flex flex-wrap gap-1.5">
                  {(task.consistency?.colorPalette?.length ? task.consistency.colorPalette : dnaNode?.dna?.colorPalette || []).map((c) => (
                    <span
                      key={`${c.name}-${c.hex}`}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FAF8F4] border border-black/[0.08] text-[11px]"
                    >
                      <span className="w-3 h-3 rounded-full border border-black/15" style={{ backgroundColor: c.hex }} />
                      {c.name} ({c.hex})
                    </span>
                  ))}
                  {!(task.consistency?.colorPalette?.length || dnaNode?.dna?.colorPalette?.length) && (
                    <span className="text-[#868B87]">请先点「AI 深度识图」提取传统色卡</span>
                  )}
                </div>
              </div>
              <div className="space-y-1">
                <label className="font-medium text-[#1A1D1C]">7. 不可变元素（顿号分隔）</label>
                <input
                  type="text"
                  disabled={reviewOnlyMode}
                  value={(task.consistency?.immutableElements || []).join('、')}
                  onChange={(e) =>
                    onUpdateTask({
                      ...task,
                      consistency: {
                        locked: Boolean(task.consistency?.locked),
                        masterConceptId: task.consistency?.masterConceptId || masterNode?.id || '',
                        silhouette: task.consistency?.silhouette || '',
                        motifPlacement: task.consistency?.motifPlacement || '',
                        structureRelation: task.consistency?.structureRelation || '',
                        proportion: task.consistency?.proportion || '',
                        colorPalette: task.consistency?.colorPalette || dnaNode?.dna?.colorPalette || [],
                        materialFinish: task.consistency?.materialFinish || '',
                        seedLock: task.consistency?.seedLock || 0,
                        refWeight: task.consistency?.refWeight || 0.85,
                        immutableElements: e.target.value
                          .split(/[、,，]/)
                          .map((s) => s.trim())
                          .filter(Boolean),
                      },
                    })
                  }
                  placeholder="如：盘龙支柱、镂空博山尖顶、圆形承盘"
                  className="w-full px-3 py-1.5 rounded-xl border border-black/15 outline-none focus:border-[#135B56] disabled:bg-[#F4F3EF]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-black/[0.06]">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="font-medium text-[#1A1D1C]">锁定种子（seedLock）</label>
                    {!reviewOnlyMode && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateTask({
                            ...task,
                            consistency: {
                              locked: Boolean(task.consistency?.locked),
                              masterConceptId: task.consistency?.masterConceptId || masterNode?.id || '',
                              silhouette: task.consistency?.silhouette || '',
                              motifPlacement: task.consistency?.motifPlacement || '',
                              structureRelation: task.consistency?.structureRelation || '',
                              proportion: task.consistency?.proportion || '',
                              colorPalette: task.consistency?.colorPalette || dnaNode?.dna?.colorPalette || [],
                              materialFinish: task.consistency?.materialFinish || '',
                              immutableElements: task.consistency?.immutableElements || [],
                              refWeight: task.consistency?.refWeight || 0.85,
                              seedLock: Math.floor(10000000 + Math.random() * 89999999),
                            },
                          })
                        }
                        className="text-[10.5px] text-[#135B56] hover:underline cursor-pointer"
                      >
                        随机
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    disabled={reviewOnlyMode}
                    value={task.consistency?.seedLock ? String(task.consistency.seedLock) : ''}
                    onChange={(e) => {
                      const val = Number(e.target.value.replace(/[^\d]/g, '').slice(0, 10)) || 0;
                      onUpdateTask({
                        ...task,
                        consistency: {
                          locked: Boolean(task.consistency?.locked),
                          masterConceptId: task.consistency?.masterConceptId || masterNode?.id || '',
                          silhouette: task.consistency?.silhouette || '',
                          motifPlacement: task.consistency?.motifPlacement || '',
                          structureRelation: task.consistency?.structureRelation || '',
                          proportion: task.consistency?.proportion || '',
                          colorPalette: task.consistency?.colorPalette || dnaNode?.dna?.colorPalette || [],
                          materialFinish: task.consistency?.materialFinish || '',
                          immutableElements: task.consistency?.immutableElements || [],
                          refWeight: task.consistency?.refWeight || 0.85,
                          seedLock: val,
                        },
                      });
                    }}
                    placeholder="锁定后连出图自动沿用"
                    className="w-full px-3 py-1.5 rounded-xl border border-black/15 outline-none focus:border-[#135B56] disabled:bg-[#F4F3EF]"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="font-medium text-[#1A1D1C]">参考权重（refWeight）</label>
                    <span className="font-mono text-[#135B56] font-semibold">
                      {(task.consistency?.refWeight ?? 0.85).toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    disabled={reviewOnlyMode}
                    value={task.consistency?.refWeight ?? 0.85}
                    onChange={(e) =>
                      onUpdateTask({
                        ...task,
                        consistency: {
                          locked: Boolean(task.consistency?.locked),
                          masterConceptId: task.consistency?.masterConceptId || masterNode?.id || '',
                          silhouette: task.consistency?.silhouette || '',
                          motifPlacement: task.consistency?.motifPlacement || '',
                          structureRelation: task.consistency?.structureRelation || '',
                          proportion: task.consistency?.proportion || '',
                          colorPalette: task.consistency?.colorPalette || dnaNode?.dna?.colorPalette || [],
                          materialFinish: task.consistency?.materialFinish || '',
                          immutableElements: task.consistency?.immutableElements || [],
                          seedLock: task.consistency?.seedLock || 0,
                          refWeight: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full accent-[#135B56] mt-2"
                  />
                </div>
              </div>
            </div>
            <div className="px-5 py-3 border-t border-black/[0.06] flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setShowFeatureProfileModal(false);
                  onNotify('产品特征档案已同步保存');
                }}
                className="px-4 py-1.5 rounded-lg bg-[#135B56] text-white text-xs font-semibold cursor-pointer"
              >
                完成
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: MULTI-IMAGE COMPARE (2-4张同屏对照) ==================== */}
      {multiCompareNodes && multiCompareNodes.length >= 2 && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setMultiCompareNodes(null)}
        >
          <div
            className="w-full max-w-[1200px] max-h-[90vh] bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-12 px-5 border-b border-black/[0.08] flex items-center justify-between bg-[#FAF9F6]">
              <span className="text-sm font-bold text-[#1A1D1C] flex items-center gap-1.5">
                <Columns2 className="w-4 h-4 text-[#135B56]" />
                同组多图同屏对照检查（{multiCompareNodes.length} 张）
              </span>
              <button
                type="button"
                onClick={() => setMultiCompareNodes(null)}
                className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              className={`p-5 overflow-auto grid gap-4 ${
                multiCompareNodes.length === 2
                  ? 'grid-cols-2'
                  : multiCompareNodes.length === 3
                    ? 'grid-cols-3'
                    : 'grid-cols-2 lg:grid-cols-4'
              }`}
            >
              {multiCompareNodes.map((n, i) => (
                <div key={n.id} className="rounded-xl border border-black/[0.08] overflow-hidden bg-[#FAF9F6] flex flex-col">
                  <img src={n.imageUrl} alt={n.title} className="w-full aspect-square object-contain bg-white" />
                  <div className="p-3 space-y-1 text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-[#135B56] text-white text-[10px] font-bold">
                        {String.fromCharCode(65 + i)}
                      </span>
                      <span className="font-semibold text-[#1A1D1C] truncate">{n.title}</span>
                    </div>
                    <div className="text-[10.5px] text-[#7A7F7C] truncate">
                      {n.badge} {n.modelLabel ? `· ${n.modelLabel}` : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================== LIGHTBOX ==================== */}
      {lightboxImage && (
        <ImageLightbox
          src={lightboxImage.src}
          title={lightboxImage.title}
          onClose={() => setLightboxImage(null)}
        />
      )}
    </div>
  );
};
