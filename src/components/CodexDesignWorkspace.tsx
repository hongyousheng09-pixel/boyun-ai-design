import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  BookmarkPlus,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Columns2,
  Download,
  Eye,
  EyeOff,
  Film,
  Grid,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Loader2,
  MessageSquare,
  Minus,
  Package,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  SquareDashedMousePointer,
  Sun,
  Trash2,
  Type,
  Upload,
  X,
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
  UserRole,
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
import { ProofingSpecPanel } from './studio/ProofingSpecPanel';
import { AbComparePanel } from './studio/AbComparePanel';
import { CanvaLayoutPanel } from './studio/CanvaLayoutPanel';
import { KnowledgePickerDrawer, type KnowledgeImportMode } from './studio/KnowledgePickerDrawer';
import { swatches as CULTURAL_SWATCHES } from '../utils/bookmarkEdits';
import { studyFor, studyImages } from '../utils/designStudies';
import { buildPsdFromRealLayers, buildSingleImagePsdBuffer } from '../utils/psdExporter';
import { buildZipBlob, fetchImageAsBytes, triggerBlobDownload } from '../utils/zipBuilder';
import {
  applyRealLayerEdit,
  buildStudyPhysicalLayers,
  decomposeImageIntoRealLayers,
  extractRealLineart,
  traceLineartToTrueVectorSvg,
  type RealDecomposedLayer,
} from '../utils/imageLayerEngine';

interface CodexDesignWorkspaceProps {
  task: DesignTask;
  tasks: DesignTask[];
  isQuickMode: boolean;
  initialStage: DesignStage;
  initialTool?: string;
  externalOpenToolRequest?: { kind: 'canva'; nonce: number } | null;
  models: AIModelConfig[];
  routingRules: StageRoutingRule[];
  assignee: PilotDesigner;
  currentUserId?: string;
  currentUserName: string;
  currentUserRole?: UserRole;
  existingKnowledge?: KnowledgeAsset[];
  reusedPromptBanner: {
    title: string;
    prompt: string;
    modelId?: ModelId;
    image?: string;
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

interface CanvasTab {
  id: string;
  title: string;
  tag: string;
  kind: 'image' | 'ab' | 'proofing' | '3d' | 'video' | 'lighting' | 'typography' | 'bom' | 'canva';
  imageUrl: string;
  beforeUrl?: string;
  isLineart?: boolean;
  prompt?: string;
  /** True pixel-decomposed transparent RGBA layers */
  layers: RealDecomposedLayer[];
  canvasWidth: number;
  canvasHeight: number;
  decomposing?: boolean;
}

interface ChatQuickAction {
  label: string;
  action:
    | 'knowledge'
    | 'lineart'
    | 'concept'
    | 'proofing'
    | 'workflow_start'
    | 'workflow_next'
    | 'dispatch_prompt_generate'
    | 'open_revisions'
    | 'export_review_pkg'
    | 'export_psd'
    | 'export_zip'
    | 'archive_knowledge';
  primary?: boolean;
}

type GuidedWorkflowStepId = 'lineart' | 'concept' | 'multiview' | 'packaging' | 'review' | 'proofing';

interface GuidedWorkflowStepDef {
  id: GuidedWorkflowStepId;
  shortTitle: string;
  fullTitle: string;
  nextButtonLabel: string;
  autoPrompt: (task: DesignTask) => string;
}

const GUIDED_WORKFLOW_STEPS: GuidedWorkflowStepDef[] = [
  {
    id: 'lineart',
    shortTitle: '轮廓线稿提取',
    fullTitle: '特征锁定与轮廓线稿提取',
    nextButtonLabel: '满意，进入下一步：生成概念主方案',
    autoPrompt: (t) =>
      `严格依据文物原图「${t.artifactName}」提取高精度黑白白描轮廓线稿与核心纹样线，纯白纸底、纯黑均匀闭合线条，无阴影、无色块、无渐变、无任何文字或界面边框`,
  },
  {
    id: 'concept',
    shortTitle: '概念主方案',
    fullTitle: '概念主方案生成与像素分层',
    nextButtonLabel: '满意，进入下一步：生成同源三视图',
    autoPrompt: (t) =>
      `基于「${t.artifactName}」经典器型轮廓与核心纹样，设计「${t.title}」高端博物馆文创成品棚拍主方案（品类：${t.category}，材质工艺：${t.materials?.join('、') || '传统精工材质'}），暖米白石材展台自然柔光产品摄影，8K高清真实材质质感，严禁出现任何文字、标签、UI界面或流程图表`,
  },
  {
    id: 'multiview',
    shortTitle: '同源多视角三视图',
    fullTitle: '同源多视角三视图（正/侧/俯/拆解）',
    nextButtonLabel: '满意，进入下一步：延展配套包装礼盒',
    autoPrompt: (t) =>
      `严格锁定「${t.title}」主方案的器型比例、纹样与色卡，生成工业设计同源多视角三视图（正视图、侧视图、背视图及俯视细节），纯白无影棚拍背景，严禁出现任何文字排版、UI卡片或流程图`,
  },
  {
    id: 'packaging',
    shortTitle: '配套包装礼盒',
    fullTitle: '配套包装礼盒与内托方案',
    nextButtonLabel: '满意，进入下一步：审核定稿与送审',
    autoPrompt: (t) =>
      `延续「${t.title}」主方案纹样与色卡，设计配套高端博物馆文创特种纸烫金天地盖礼盒包装与定制开槽内托实拍效果图，暖石台柔和商业棚拍光影，8K真实纸张与烫金工艺细节，严禁出现任何UI界面、按钮或信息图表`,
  },
  {
    id: 'review',
    shortTitle: '审核定稿与送审',
    fullTitle: '审核批注整理与送审资料包',
    nextButtonLabel: '确认定稿，进入最后一步：生成打样工艺单',
    autoPrompt: () => '汇总本轮线稿、主方案、三视图与包装成果，准备审核定稿与送审资料包',
  },
  {
    id: 'proofing',
    shortTitle: '打样工艺单与交付',
    fullTitle: 'AI 生成打样工艺单（Tech Pack）与整包交付',
    nextButtonLabel: '全流程已完成',
    autoPrompt: () => '基于定稿版本自动生成生产打样工艺说明单（尺寸公差、材质工艺、潘通色号与人工确认清单）',
  },
];

const IMAGE_ANTI_UI_SUFFIX =
  '；严格输出纯产品设计实拍图或纯黑白白描线稿，画面中严禁出现任何网页UI界面、步骤流程图、文字说明卡片、按钮、信息图表或宣传海报排版';

type WorkflowControlCommand = 'start' | 'next' | 'redo' | 'stop' | null;

/**
 * Natural-language semantic classifier for guided 6-step workflow control.
 * Understands colloquial Chinese/English approvals ("挺好的接着来", "没问题往下走", "行", "ok", "就这个")
 * while STRICTLY refusing to advance when ANY negation or revision cue ("但是/改/换/太暗/不行/重做") is present!
 */
function detectWorkflowControl(rawText: string, activeStepIndex: number | null): WorkflowControlCommand {
  const t = rawText.trim();
  if (!t) return null;

  // 1. Explicit exit / pause guided mode
  if (/^(退出|结束|停止|取消|关闭|暂停)(全流程|流程|引导|步骤)?[吧了。！!]*$/.test(t)) {
    return 'stop';
  }

  // 2. Explicit start full workflow from Step 1 (covers "走全流程" / "按 6 步文创设计全流程从第 1 步开始..." / "开启6步全流程")
  if (
    /(走|按|开启|开始|启动|执行|跑|来一遍|帮我走|从头).{0,16}(全流程|完整流程|全链路|全部流程|整套流程|6\s*步|六步)|^(全流程|完整流程|一步一步来|按流程走|从头开始设计)[吧！!。]*$/i.test(
      t
    )
  ) {
    return 'start';
  }

  if (activeStepIndex === null) return null;

  // 3. Explicit redo current step
  if (/(重做|重画|重新生成|再来一遍|换一版|再出一版).{0,4}(这|当前|本)?(一步|步|个|张)?/.test(t) && !/下一步/.test(t)) {
    return 'redo';
  }

  // 4. STRICT NEGATION / REVISION GUARD — never falsely jump forward if user is asking for any tweak!
  const hasRevisionOrNegation =
    /但是|不过|可是|就是|稍微|有点|不太|不够|不行|不对|不满意|不好|别|不要|先别|等等|暂缓|修改|改一下|改成|改色|换个|换成|换釉|调一下|调整|太深|太浅|太暗|太亮|太小|太大|太粗|太细|去掉|删除|加上|加点|减少|偏|丑|糊|变形|重绘|框选/.test(
      t
    );
  if (hasRevisionOrNegation) return null;

  // 5. Explicit progression phrases (even inside longer natural sentences)
  if (
    /下一步|下一环节|下一阶段|下一项|下一个|往下走|继续走|接着来|接着做|继续下一步|进入下一|开始下一|做下一|走下一|推进到下一|直接下一/.test(
      t
    )
  ) {
    return 'next';
  }

  // 6. Natural colloquial approvals ("可以", "挺干净的，继续", "没问题", "满意", "就这个吧", "ok", "不错")
  const normalized = t.replace(/[，,。.！!？?~～、\s]+/g, '');
  if (
    normalized.length <= 16 &&
    /^(可以|行|好的|好|嗯|嗯嗯|是的|对|没问题|没有问题|不错|很不错|挺好|挺好的|很好|满意|很满意|漂亮|好看|干净|挺干净|舒服|完美|棒|很棒|赞|通过|过了|过|确认|确认通过|定下来|定稿|就这样|就这样吧|就这个|就这个吧|选这个|按这个来|继续|继续吧|走吧|来吧|开始吧|没意见|不用改|不用改了|不需要改了|挺好继续|可以继续|没问题继续|满意继续|ok|okay|yes|yep|next|go|done|pass|continue|proceed)(了|吧|呀|啊|哦|呢|的|哒)*$/i.test(
      normalized
    )
  ) {
    return 'next';
  }

  // Natural compound approval: positive word + progression/wrap-up word within short message
  if (
    t.length <= 28 &&
    /(可以|满意|没问题|不错|挺好|很好|好看|干净|舒服|通过|确认|行了|好了|搞定|ok)/i.test(t) &&
    /(继续|走|来|定|下|过|吧|了|就行|就这|出)/.test(t)
  ) {
    return 'next';
  }

  return null;
}

interface ThinkingStep {
  id: string;
  label: string;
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
  targetBadge?: string;
  thinkingSteps?: ThinkingStep[];
  thinkingCollapsed?: boolean;
  outputs?: ChatOutputCard[];
  outputsCollapsed?: boolean;
  quickActions?: ChatQuickAction[];
  modelUsed?: string;
}

interface SelectionRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundColor: '#FFFFFF',
  backgroundImage:
    'linear-gradient(45deg, #F1F1F4 25%, transparent 25%), linear-gradient(-45deg, #F1F1F4 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #F1F1F4 75%), linear-gradient(-45deg, transparent 75%, #F1F1F4 75%)',
  backgroundSize: '14px 14px',
  backgroundPosition: '0 0, 0 7px, 7px -7px, -7px 0',
};

const SMALL_CHECKER_STYLE: React.CSSProperties = {
  backgroundColor: '#FFFFFF',
  backgroundImage:
    'linear-gradient(45deg, #E7E7EC 25%, transparent 25%), linear-gradient(-45deg, #E7E7EC 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #E7E7EC 75%), linear-gradient(-45deg, transparent 75%, #E7E7EC 75%)',
  backgroundSize: '8px 8px',
  backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0',
};

/** Clean inline text renderer (converts **text** into semibold spans; zero raw markdown asterisks) */
function renderRichText(raw: string): React.ReactNode {
  const paragraphs = raw.split('\n');
  return paragraphs.map((line, pIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <span key={pIdx} className={pIdx > 0 ? 'block mt-1.5' : 'block'}>
        {parts.map((part, i) =>
          part.startsWith('**') && part.endsWith('**') ? (
            <strong key={i} className="font-semibold text-[#171717]">
              {part.slice(2, -2)}
            </strong>
          ) : (
            <React.Fragment key={i}>{part}</React.Fragment>
          )
        )}
      </span>
    );
  });
}

function getBoxOverlapRatio(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  if (x2 <= x1 || y2 <= y1) return 0;
  const inter = (x2 - x1) * (y2 - y1);
  return inter / Math.max(1, a.w * a.h);
}

export const CodexDesignWorkspace: React.FC<CodexDesignWorkspaceProps> = ({
  task,
  tasks,
  isQuickMode,
  initialStage,
  initialTool,
  externalOpenToolRequest,
  models,
  routingRules,
  assignee: _assignee,
  currentUserId,
  currentUserName,
  currentUserRole,
  existingKnowledge = [],
  reusedPromptBanner,
  onClearReusedBanner,
  onBackToHub,
  onChangeStage: _onChangeStage,
  onUpdateTask,
  onArchiveQuickToProject,
  onArchiveToKnowledge,
  onJumpToKnowledge,
  onJumpToModels,
  onAiCallCompleted,
  onNotify,
}) => {
  const masterConcept = useMemo(
    () =>
      task.concepts.find((c) => c.id === task.consistency.masterConceptId) ||
      task.concepts.find((c) => c.isMaster) ||
      task.concepts[0] ||
      null,
    [task.concepts, task.consistency.masterConceptId]
  );

  const matchedStudy = useMemo(() => studyFor(task), [task]);

  // Build project artwork catalog (always consistent with current project; for the 5 museum studies use lossless main.webp!)
  const projectGallery = useMemo<ChatOutputCard[]>(() => {
    const list: ChatOutputCard[] = [];
    const seen = new Set<string>();
    const add = (item: ChatOutputCard) => {
      if (!item.imageUrl || seen.has(item.imageUrl)) return;
      seen.add(item.imageUrl);
      list.push(item);
    };
    if (matchedStudy) {
      const sImgs = studyImages(matchedStudy, 'main');
      add({
        id: 'study-main',
        title: `${matchedStudy.name}（真部件分层）`,
        tag: '主方案',
        imageUrl: sImgs.main,
        beforeUrl: matchedStudy.original,
        prompt: matchedStudy.prompt,
      });
    } else if (masterConcept) {
      add({
        id: `c-${masterConcept.id}`,
        title: masterConcept.title,
        tag: '主方案',
        imageUrl: masterConcept.image,
        beforeUrl: task.artifactImage,
        prompt: masterConcept.prompt,
      });
    }
    if (task.artifactImage) {
      add({
        id: 'artifact',
        title: task.artifactName || '文物原图',
        tag: '文物原图',
        imageUrl: task.artifactImage,
      });
    }
    if (task.lineartImage) {
      add({
        id: 'lineart',
        title: '提取轮廓线稿',
        tag: '线稿',
        imageUrl: task.lineartImage,
        beforeUrl: task.artifactImage,
        isLineart: true,
      });
    }
    if (task.multiviewImage) {
      add({
        id: 'multiview',
        title: '同源多视角三视图',
        tag: '三视图',
        imageUrl: task.multiviewImage,
        beforeUrl: masterConcept?.image,
      });
    }
    if (task.packagingImage) {
      add({
        id: 'packaging',
        title: '包装礼盒方案',
        tag: '包装',
        imageUrl: task.packagingImage,
        beforeUrl: masterConcept?.image,
      });
    }
    if (task.inpaintAfterImage) {
      add({
        id: 'inpaint',
        title: '局部精修配色版',
        tag: '精修版',
        imageUrl: task.inpaintAfterImage,
        beforeUrl: task.inpaintBeforeImage || masterConcept?.image,
      });
    }
    task.concepts
      .filter((c) => c.id !== masterConcept?.id)
      .forEach((c) =>
        add({
          id: `c-${c.id}`,
          title: c.title,
          tag: '备选方案',
          imageUrl: c.image,
          beforeUrl: task.artifactImage,
          prompt: c.prompt,
        })
      );
    return list;
  }, [task, masterConcept]);

  // Cache real pixel decomposition per imageUrl+isLineart so tab switching is instant
  const layerCacheRef = useRef<
    Map<string, { layers: RealDecomposedLayer[]; width: number; height: number }>
  >(new Map());

  // Per-project persistent workspace context (survives project switching, tab navigation, refresh, and cross-role review!)
  const wsStorageKey = `boyun_ws_ctx_${task.id}`;
  const persistedCtx = useMemo(() => {
    try {
      const raw = localStorage.getItem(wsStorageKey);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return null;
  }, [wsStorageKey]);

  // ==================== RIGHT CANVAS TABS STATE ====================
  const [tabs, setTabs] = useState<CanvasTab[]>(() => {
    if (Array.isArray(persistedCtx?.tabs) && persistedCtx.tabs.length > 0) {
      return persistedCtx.tabs.map(
        (t: {
          id: string;
          title: string;
          tag: string;
          kind: CanvasTab['kind'];
          imageUrl: string;
          beforeUrl?: string;
          isLineart?: boolean;
          prompt?: string;
        }) => ({
          id: t.id,
          title: t.title,
          tag: t.tag,
          kind: t.kind || 'image',
          imageUrl: t.imageUrl || '',
          beforeUrl: t.beforeUrl,
          isLineart: t.isLineart,
          prompt: t.prompt,
          layers: [],
          canvasWidth: 640,
          canvasHeight: 640,
          decomposing: false,
        })
      );
    }
    const preferred =
      initialStage === 'lineart' || initialTool === 'lineart'
        ? projectGallery.find((g) => g.isLineart) || projectGallery[0]
        : projectGallery[0];
    if (!preferred) return [];
    return [
      {
        id: `tab-${preferred.id}`,
        title: preferred.title,
        tag: preferred.tag,
        kind: 'image',
        imageUrl: preferred.imageUrl,
        beforeUrl: preferred.beforeUrl,
        isLineart: preferred.isLineart,
        prompt: preferred.prompt,
        layers: [],
        canvasWidth: 640,
        canvasHeight: 640,
        decomposing: true,
      },
    ];
  });
  const [activeTabId, setActiveTabId] = useState<string>(() => {
    if (typeof persistedCtx?.activeTabId === 'string' && persistedCtx.activeTabId) {
      return persistedCtx.activeTabId;
    }
    const preferred =
      initialStage === 'lineart' || initialTool === 'lineart'
        ? projectGallery.find((g) => g.isLineart) || projectGallery[0]
        : projectGallery[0];
    return preferred ? `tab-${preferred.id}` : '';
  });

  const [layerUndoStack, setLayerUndoStack] = useState<Record<string, RealDecomposedLayer[][]>>({});
  const [recoloringLayer, setRecoloringLayer] = useState(false);

  // Word-spec native controls: Feature Profile Drawer (Step 04), Inline Keep Prompt (Step 05)
  const [pinMode] = useState(false);
  const [showFeatureDrawer, setShowFeatureDrawer] = useState(false);
  const [newImmutableText, setNewImmutableText] = useState('');
  const [inlineKeepText, setInlineKeepText] = useState('');

  // FR-08 Lineart refinement controls
  const [lineartStyle, setLineartStyle] = useState<'vector' | 'minimal' | 'fine'>('vector');
  const [lineartSimplify, setLineartSimplify] = useState<number>(52);
  const [lineartRemoveBg, setLineartRemoveBg] = useState<boolean>(false);
  const [regeneratingLineart, setRegeneratingLineart] = useState(false);
  const [exportingSvg, setExportingSvg] = useState(false);

  // Trigger REAL zero-speckle layer decomposition:
  // - For any of the 5 museum study main artworks -> build razor-sharp physical part layers from lossless main/accent diff!
  // - For lineart / uploaded photos -> clean soft-feathered background + intact subject (ZERO K-Means confetti!)
  const decomposeTabIfNeeded = useCallback(
    async (tabId: string, imageUrl: string, isLineart?: boolean) => {
      if (!imageUrl) return;
      const isStudyMain =
        Boolean(matchedStudy) &&
        !isLineart &&
        (tabId === 'tab-study-main' || imageUrl === (matchedStudy ? studyImages(matchedStudy, 'main').main : ''));
      const cacheKey = isStudyMain
        ? `study::${matchedStudy!.slug}`
        : `${imageUrl}::${isLineart ? 'line' : 'img'}`;
      const cached = layerCacheRef.current.get(cacheKey);
      if (cached) {
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  layers: cached.layers.map((l) => ({ ...l })),
                  canvasWidth: cached.width,
                  canvasHeight: cached.height,
                  decomposing: false,
                }
              : t
          )
        );
        return;
      }
      try {
        const decomposed =
          isStudyMain && matchedStudy
            ? await buildStudyPhysicalLayers({
                slug: matchedStudy.slug,
                mainUrl: studyImages(matchedStudy, 'main').main,
                accentUrl: studyImages(matchedStudy, 'accent').accent,
                motifUrl: studyImages(matchedStudy, 'main').motif,
                targetName: matchedStudy.target,
                protectLabel: matchedStudy.protect,
                baseColorLabel: matchedStudy.colors[0],
                accentColorLabel: matchedStudy.colors[1],
                accentSwatchHex: matchedStudy.swatch,
                motifName: matchedStudy.motif,
              })
            : await decomposeImageIntoRealLayers(imageUrl, {
                isLineart,
                maxDim: 760,
              });
        layerCacheRef.current.set(cacheKey, decomposed);
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  layers: decomposed.layers.map((l) => ({ ...l })),
                  canvasWidth: decomposed.width,
                  canvasHeight: decomposed.height,
                  decomposing: false,
                }
              : t
          )
        );
      } catch {
        setTabs((prev) => prev.map((t) => (t.id === tabId ? { ...t, decomposing: false } : t)));
      }
    },
    [matchedStudy]
  );

  // Decompose initial tab on mount
  useEffect(() => {
    const preferred =
      initialStage === 'lineart' || initialTool === 'lineart'
        ? projectGallery.find((g) => g.isLineart) || projectGallery[0]
        : projectGallery[0];
    if (preferred) {
      void decomposeTabIfNeeded(`tab-${preferred.id}`, preferred.imageUrl, preferred.isLineart);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id]);

  // Open initial special tool if launched from quick tool card
  useEffect(() => {
    if (
      initialTool &&
      ['3d', 'video', 'lighting', 'typography', 'bom'].includes(initialTool)
    ) {
      openSpecialTab(initialTool as Exclude<CanvasTab['kind'], 'image'>);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTool]);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0] || null,
    [tabs, activeTabId]
  );

  // ==================== CONVERSATION STREAM STATE (Persisted per project!) ====================
  const buildWelcomeTurn = (): ChatTurn => ({
    id: 'init-1',
    role: 'assistant',
    timestamp: '项目已载入',
    thinkingCollapsed: true,
    thinkingSteps: [
      {
        id: 's1',
        label: `载入项目上下文：${task.museum} · ${task.artifactName}`,
        status: 'done',
      },
      {
        id: 's2',
        label: `锁定工艺与色彩约束（${task.consistency.colorPalette.map((c) => c.name).join('、') || '原器主色'}）`,
        status: 'done',
      },
      {
        id: 's3',
        label: `已整理 ${projectGallery.length} 张项目图稿并就绪实时设计画布`,
        status: 'done',
      },
    ],
    text: `已进入「${task.title}」连续设计空间。${masterConcept?.prompt ? `\n立项提示词已自动带入：「${masterConcept.prompt.slice(0, 90)}${masterConcept.prompt.length > 90 ? '...' : ''}」，可直接一键直出图或开启 6 步全流程。` : '你可以直接输入「走全流程」让我按 6 个环节一步步带你做、每步停下来等你确认；也可以点击下方任意图稿在右侧展开画布。'}`,
    quickActions: [
      ...(masterConcept?.prompt
        ? [{ label: '按立项提示词直接出图', action: 'dispatch_prompt_generate' as const, primary: true }]
        : []),
      {
        label: '开启 6 步全流程（逐步确认）',
        action: 'workflow_start',
        primary: !masterConcept?.prompt,
      },
    ],
    outputs: projectGallery,
    outputsCollapsed: false,
  });

  const [turns, setTurns] = useState<ChatTurn[]>(() => {
    const welcome = buildWelcomeTurn();
    const savedLocal = Array.isArray(persistedCtx?.turns) ? (persistedCtx.turns as ChatTurn[]) : null;
    const savedRemote = Array.isArray(task.chatHistory) && task.chatHistory.length > 0 ? task.chatHistory : null;
    const restored =
      savedLocal && savedLocal.length > 1
        ? savedLocal
        : savedRemote
          ? [
              welcome,
              ...savedRemote.map((h) => ({
                ...h,
                thinkingCollapsed: true,
                outputsCollapsed: false,
              })),
            ]
          : null;
    if (restored && restored.length > 0) {
      // Keep init-1 gallery strip synced with latest task assets while preserving all conversation turns!
      return restored.map((t) =>
        t.id === 'init-1' ? { ...welcome, outputsCollapsed: t.outputsCollapsed ?? false } : t
      );
    }
    return [welcome];
  });

  // Guided 6-step conversational workflow state (persisted per project so switching tasks never loses current step!)
  const initialStep =
    typeof persistedCtx?.workflowStepIndex === 'number' ? persistedCtx.workflowStepIndex : null;
  const [workflowStepIndex, setWorkflowStepIndex] = useState<number | null>(initialStep);
  const workflowStepIndexRef = useRef<number | null>(initialStep);
  const setGuidedStep = useCallback((idx: number | null) => {
    workflowStepIndexRef.current = idx;
    setWorkflowStepIndex(idx);
  }, []);

  const [composerText, setComposerText] = useState('');
  const [attachedImage, setAttachedImage] = useState<{ url: string; label: string } | null>(null);
  const [isThinking, setIsThinking] = useState(false);
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [showTabPicker, setShowTabPicker] = useState(false);
  const [showNextGenMenu, setShowNextGenMenu] = useState(false);

  // Model & routing state (persists user's manual model lock so auto-route NEVER overrides a manual pick!)
  const savedManualPref = (() => {
    try {
      const raw = localStorage.getItem('boyun_manual_model_pref');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();
  const [thinkingEffort, setThinkingEffort] = useState<ThinkingEffort>(
    savedManualPref?.effort || 'High'
  );
  const [autoRouteEnabled, setAutoRouteEnabled] = useState<boolean>(!savedManualPref);
  const [selectedModelId, setSelectedModelId] = useState<ModelId>(() => {
    if (savedManualPref?.providerId && models.some((m) => m.id === savedManualPref.providerId && m.enabled)) {
      return savedManualPref.providerId as ModelId;
    }
    const rule = routingRules.find((r) => r.id === initialStage);
    return rule?.primaryModelId || models[0]?.id || 'jimeng';
  });
  const [selectedSubModelName, setSelectedSubModelName] = useState<string>(
    savedManualPref?.modelVersion || ''
  );
  const [selectedDisplayLabel, setSelectedDisplayLabel] = useState<string>(
    savedManualPref?.displayLabel || ''
  );

  // Right canvas inspector state (clean wide canvas by default; AI part selection replaces cluttered fake layers!)
  const [zoom, setZoom] = useState(100);
  const [showLayersPanel] = useState(false);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectionRect, setSelectionRect] = useState<SelectionRect | null>(null);
  const [inlineComment, setInlineComment] = useState('');
  const [isDraggingBox, setIsDraggingBox] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const canvasFrameRef = useRef<HTMLDivElement | null>(null);
  const [compareBefore, setCompareBefore] = useState(false);
  const [compareSlider, setCompareSlider] = useState(50);

  // AI Vision Direct Click-to-Select Object + Master Visual Lock (persisted globally by imageUrl AND per-project so switching projects/tabs/refresh NEVER re-scans!)
  const [detectedPartsByUrl, setDetectedPartsByUrl] = useState<
    Record<string, { id: string; name: string; kind: 'object' | 'detail'; box: SelectionRect }[]>
  >(() => {
    let globalMap: Record<
      string,
      { id: string; name: string; kind: 'object' | 'detail'; box: SelectionRect }[]
    > = {};
    try {
      const raw = localStorage.getItem('boyun_detected_parts_cache');
      if (raw) globalMap = JSON.parse(raw) || {};
    } catch {
      // ignore
    }
    const perProject =
      persistedCtx?.detectedPartsByUrl && typeof persistedCtx.detectedPartsByUrl === 'object'
        ? persistedCtx.detectedPartsByUrl
        : {};
    return { ...globalMap, ...perProject };
  });
  const [selectedPartName, setSelectedPartName] = useState<string>('');
  const [detectingParts, setDetectingParts] = useState(false);
  const [clickProbePoint, setClickProbePoint] = useState<{ x: number; y: number } | null>(null);
  const [lockedMasterUrl, setLockedMasterUrl] = useState<string>(
    () => task.concepts?.find((c) => c.isMaster)?.image || ''
  );
  const [abAutoRunNonce, setAbAutoRunNonce] = useState<number>(0);
  const [abTheme, setAbTheme] = useState<string>('');
  useEffect(() => {
    setLockedMasterUrl(task.concepts?.find((c) => c.isMaster)?.image || '');
    setSelectedPartName('');
    setAbTheme('');
  }, [task.id]);

  // Persist workspace context (chat turns, open tabs, activeTabId, workflow step, detected parts) automatically!
  const lastSavedChatCountRef = useRef<number>(task.chatHistory?.length || 0);
  useEffect(() => {
    const safeUrl = (u?: string) => (u && (!u.startsWith('data:') || u.length < 18000) ? u : '');
    const cleanTurns = turns.slice(-40).map((t) => ({
      id: t.id,
      role: t.role,
      text: t.text,
      timestamp: t.timestamp,
      targetBadge: t.targetBadge,
      modelUsed: t.modelUsed,
      thinkingCollapsed: true,
      thinkingSteps: t.thinkingSteps?.map((s) => ({ ...s, status: 'done' as const })),
      outputsCollapsed: t.outputsCollapsed,
      attachedImage: t.attachedImage && safeUrl(t.attachedImage.url) ? t.attachedImage : undefined,
      outputs: t.outputs
        ?.filter((o) => Boolean(safeUrl(o.imageUrl)))
        .map((o) => ({
          id: o.id,
          title: o.title,
          tag: o.tag,
          imageUrl: o.imageUrl,
          beforeUrl: safeUrl(o.beforeUrl) || undefined,
          isLineart: o.isLineart,
          prompt: o.prompt,
        })),
      quickActions: t.quickActions,
    }));
    const cleanTabs = tabs.slice(-10).map((t) => ({
      id: t.id,
      title: t.title,
      tag: t.tag,
      kind: t.kind,
      imageUrl: safeUrl(t.imageUrl),
      beforeUrl: safeUrl(t.beforeUrl) || undefined,
      isLineart: t.isLineart,
      prompt: t.prompt,
    }));
    try {
      localStorage.setItem(
        wsStorageKey,
        JSON.stringify({
          turns: cleanTurns,
          tabs: cleanTabs,
          activeTabId,
          workflowStepIndex,
          detectedPartsByUrl,
        })
      );
      if (Object.keys(detectedPartsByUrl).length > 0) {
        const prevGlobal = JSON.parse(localStorage.getItem('boyun_detected_parts_cache') || '{}');
        localStorage.setItem(
          'boyun_detected_parts_cache',
          JSON.stringify({ ...prevGlobal, ...detectedPartsByUrl })
        );
      }
    } catch {
      // ignore storage quota
    }

    // Also sync completed conversation turns into SQLite task.chatHistory so cross-device / supervisor views keep full context!
    if (!isThinking && !isQuickMode && !reviewOnlyMode) {
      const nonInitTurns = cleanTurns
        .filter((t) => t.id !== 'init-1' && t.text && t.timestamp !== '思考中')
        .map((t) => ({
          id: t.id,
          role: t.role,
          text: t.text,
          timestamp: t.timestamp,
          targetBadge: t.targetBadge,
          modelUsed: t.modelUsed,
          outputs: t.outputs,
        }));
      if (nonInitTurns.length > 0 && nonInitTurns.length !== lastSavedChatCountRef.current) {
        lastSavedChatCountRef.current = nonInitTurns.length;
        onUpdateTask({ ...task, chatHistory: nonInitTurns });
      }
    }
  }, [turns, tabs, activeTabId, workflowStepIndex, detectedPartsByUrl, isThinking, wsStorageKey]);

  // Secondary drawers & modals
  const isReviewingOthersProject =
    currentUserRole === 'lead' && !isQuickMode && Boolean(currentUserId) && task.assigneeId !== currentUserId;
  const [reviewOnlyMode, setReviewOnlyMode] = useState<boolean>(isReviewingOthersProject);
  useEffect(() => {
    setReviewOnlyMode(isReviewingOthersProject);
  }, [task.id, isReviewingOthersProject]);
  const [showRevisionsDrawer, setShowRevisionsDrawer] = useState(false);
  const [showContextDrawer, setShowContextDrawer] = useState(false);
  const [showKnowledgeDrawer, setShowKnowledgeDrawer] = useState(false);
  const [showSnapshotsDrawer, setShowSnapshotsDrawer] = useState(false);
  const [snapshots, setSnapshots] = useState<
    { id: number; operatorName: string; actionLabel: string; rev: number; createdAt: string }[]
  >([]);
  const [loadingSnapshots, setLoadingSnapshots] = useState(false);
  const [rollingBackId, setRollingBackId] = useState<number | null>(null);

  const loadTaskSnapshots = useCallback(async () => {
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
  }, [isQuickMode, task.id]);

  const handleRollbackToSnapshot = async (snapId: number) => {
    if (!window.confirm('确认将项目回滚到此历史版本？系统会自动备份当前状态，回滚本身也可随时撤销。')) return;
    setRollingBackId(snapId);
    try {
      const res = await api.rollbackTaskSnapshot(task.id, snapId);
      onUpdateTask(res.task);
      const restoredMain =
        res.task.concepts?.find((c) => c.isMaster) || res.task.concepts?.[0];
      const restoredImg = restoredMain?.image || res.task.artifactImage;
      if (restoredImg) {
        setTabs([]);
        openImageInRightPane({
          id: `restored-${Date.now()}`,
          title: restoredMain?.title || res.task.title,
          tag: '已回滚版本',
          imageUrl: restoredImg,
          prompt: restoredMain?.prompt,
        });
      }
      setTurns((prev) => [
        ...prev,
        {
          id: `rb-turn-${Date.now()}`,
          role: 'assistant',
          timestamp: '刚刚',
          text: '已将项目回滚至所选历史快照，右侧画布已同步刷新（回滚前的状态已自动安全备份，随时可撤销）。',
        },
      ]);
      setShowSnapshotsDrawer(false);
      onNotify('已一键回滚至所选历史版本（当前版本已自动安全备份）');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '回滚失败，请稍后重试');
    } finally {
      setRollingBackId(null);
    }
  };

  const addSupervisorReviewNote = (content: string, boundRegion?: string) => {
    const clean = content.trim();
    if (!clean) return;
    const note: RevisionNote = {
      id: `rev-${Date.now()}`,
      source: '公司初审',
      reviewStage: '公司初审',
      author: currentUserName,
      versionRef: `v${(task.versions?.length || 0) + 1}.0`,
      boundAssetTitle: activeTab?.kind === 'image' ? activeTab.title : task.title,
      boundRegion: boundRegion || undefined,
      content: clean,
      resolved: false,
      createdAt: '刚刚',
    };
    onUpdateTask({ ...task, revisionNotes: [note, ...(task.revisionNotes || [])] });
    setTurns((prev) => [
      ...prev,
      {
        id: `rev-turn-${Date.now()}`,
        role: 'assistant',
        timestamp: '刚刚',
        text: `已登记审阅修改意见（未改动设计师原图）：${boundRegion ? `【${boundRegion}】` : ''}${clean}\n设计师进入项目后将立即看到待改提醒并可一键按此意见改稿。`,
        quickActions: [{ label: '查看全部批注', action: 'open_revisions' }],
      },
    ]);
    onNotify(`已向设计师发出修改意见${boundRegion ? `（${boundRegion}）` : ''}，原图保持未动`);
  };
  const [importedKnowledgeRef, setImportedKnowledgeRef] = useState<{
    title: string;
    prompt: string;
    image?: string;
    museum?: string;
    tags?: string[];
  } | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; title: string } | null>(null);
  const [showQuickArchiveModal, setShowQuickArchiveModal] = useState(false);
  const [quickTargetTaskId, setQuickTargetTaskId] = useState(tasks[0]?.id || '');
  const [showArchiveKnowledgeModal, setShowArchiveKnowledgeModal] = useState(false);
  const [knowledgePermission, setKnowledgePermission] = useState<PermissionScope>('department');
  const [newRevAuthor, setNewRevAuthor] = useState(currentUserName);
  const [newRevRole, setNewRevRole] = useState<
    '公司初审' | '公司二审' | '博物馆初审' | '博物馆终审' | '设计师自记' | '样品反馈'
  >('博物馆初审');
  const [newRevContent, setNewRevContent] = useState('');
  const [exportingPsd, setExportingPsd] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);

  // Close open drawers/popovers cleanly with Escape key
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lightboxImage) setLightboxImage(null);
      else if (showNextGenMenu) setShowNextGenMenu(false);
      else if (showSnapshotsDrawer) setShowSnapshotsDrawer(false);
      else if (showKnowledgeDrawer) setShowKnowledgeDrawer(false);
      else if (showFeatureDrawer) setShowFeatureDrawer(false);
      else if (showContextDrawer) setShowContextDrawer(false);
      else if (showRevisionsDrawer) setShowRevisionsDrawer(false);
      else if (showExportModal) setShowExportModal(false);
      else if (showQuickArchiveModal) setShowQuickArchiveModal(false);
      else if (showArchiveKnowledgeModal) setShowArchiveKnowledgeModal(false);
      else if (selectedLayerId) {
        setSelectedLayerId(null);
        setSelectionRect(null);
        setSelectMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    lightboxImage,
    showSnapshotsDrawer,
    showKnowledgeDrawer,
    showFeatureDrawer,
    showContextDrawer,
    showRevisionsDrawer,
    showExportModal,
    showQuickArchiveModal,
    showArchiveKnowledgeModal,
    selectedLayerId,
  ]);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatScrollRef.current?.scrollTo({
      top: chatScrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [turns.length, isThinking]);

  const applyImportedKnowledgeToTask = useCallback(
    (
      payload: {
        title: string;
        prompt?: string;
        image?: string;
        modelId?: ModelId;
        museum?: string;
        category?: string;
        tags?: string[];
      },
      mode: KnowledgeImportMode = 'all',
      persistIntoTask = true
    ) => {
      const includeImage = mode === 'all' || mode === 'image_only';
      const includePrompt = mode === 'all' || mode === 'prompt_only';
      if (reviewOnlyMode && persistIntoTask) {
        onNotify('当前为审阅防误改模式，已阻止写入设计师项目；如需亲自引入请先点顶部「审阅防误改 · 切换编辑」');
        return;
      }

      if (includeImage && payload.image) {
        setAttachedImage({ url: payload.image, label: `知识库 · ${payload.title}` });
        if (persistIntoTask) {
          const already = (task.concepts || []).some(
            (c) => c.image === payload.image && c.styleTag === '知识库引入'
          );
          if (!already) {
            const kbConcept: ConceptVariant = {
              id: `c-kb-${Date.now()}`,
              title: `知识库引入 · ${payload.title}`,
              styleTag: '知识库引入',
              image: payload.image,
              modelId: payload.modelId || 'liblib',
              prompt: payload.prompt || `参考知识库资产「${payload.title}」`,
              seed: Math.floor(10000000 + Math.random() * 89999999),
              aspectRatio: '1:1',
              createdAt: '刚刚',
              isMaster: false,
              notes: `来自设计知识库（${payload.museum || '馆藏'}）`,
            };
            onUpdateTask({
              ...task,
              customRefImage: { name: `知识库·${payload.title}`, url: payload.image },
              concepts: [...task.concepts, kbConcept],
            });
          }
        }
        const refCard: ChatOutputCard = {
          id: `kb-ref-${Date.now()}`,
          title: `知识库参考 · ${payload.title}`,
          tag: '知识库引入',
          imageUrl: payload.image,
          prompt: payload.prompt,
        };
        openImageInRightPane(refCard);
      }

      if (includePrompt && payload.prompt) {
        setImportedKnowledgeRef({
          title: payload.title,
          prompt: payload.prompt,
          image: includeImage ? payload.image : undefined,
          museum: payload.museum,
          tags: payload.tags,
        });
      } else if (includeImage && payload.image) {
        setImportedKnowledgeRef({
          title: payload.title,
          prompt: '',
          image: payload.image,
          museum: payload.museum,
          tags: payload.tags,
        });
      }

      const modeLabel =
        mode === 'all'
          ? '成品图、参考图与提示词'
          : mode === 'image_only'
            ? '参考图（已加入素材池并展开画布）'
            : '提示词参考胶囊';
      onNotify(`已将「${payload.title}」的${modeLabel}引入当前设计任务`);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [task, onUpdateTask, onNotify]
  );

  useEffect(() => {
    if (reusedPromptBanner) {
      applyImportedKnowledgeToTask(reusedPromptBanner, 'all', false);
      onClearReusedBanner();
    }
  }, [reusedPromptBanner, onClearReusedBanner, applyImportedKnowledgeToTask]);

  // Close popovers on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setShowPlusMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const openRevisions = (task.revisionNotes || []).filter((r) => !r.resolved);

  const stageForIntent = (intent: string): DesignStage => {
    if (intent === 'lineart') return 'lineart';
    if (intent === 'concept' || intent === 'packaging') return 'concept';
    if (intent === 'review' || intent === 'proofing' || intent === 'chat') return 'archive';
    return 'deepen';
  };

  const [autoRouteReason, setAutoRouteReason] = useState<string>('当前环节');

  const routeModelForIntent = (intent: string) => {
    if (!autoRouteEnabled) {
      const m = models.find((x) => x.id === selectedModelId) || models[0];
      return {
        pid: (m?.id || 'jimeng') as ModelId,
        modelVersion: selectedSubModelName || m?.apiConfig?.modelVersion || '',
        label: selectedDisplayLabel || selectedSubModelName || m?.apiConfig?.modelVersion || m?.name || '当前所选模型',
        effort: thinkingEffort,
        reason: '已锁定手动模型',
      };
    }

    // Best-fit default sub-model & reasoning depth per design stage (respects Model Center routing rules!)
    const INTENT_PRESETS: Record<
      string,
      { defaultPid: ModelId; version: string; label: string; effort: ThinkingEffort; reason: string }
    > = {
      lineart: {
        defaultPid: 'liblib',
        version: 'liblib-lineart-v2',
        label: 'Liblib Lineart',
        effort: 'Medium',
        reason: '线稿提取环节',
      },
      concept: {
        defaultPid: 'jimeng',
        version: 'doubao-seedream-4-5',
        label: '即梦 Seedream 4.5',
        effort: 'High',
        reason: '概念生图环节',
      },
      multiview: {
        defaultPid: 'liblib',
        version: 'liblib-flux-pro',
        label: 'Liblib Flux',
        effort: 'High',
        reason: '同源多视角深化',
      },
      inpaint: {
        defaultPid: 'liblib',
        version: 'liblib-flux-pro',
        label: 'Liblib Flux',
        effort: 'High',
        reason: '局部像素重绘',
      },
      packaging: {
        defaultPid: 'jimeng',
        version: 'doubao-seedream-4-5',
        label: '即梦 Seedream 4.5',
        effort: 'High',
        reason: '包装与艺术字延展',
      },
      review: {
        defaultPid: 'chatgpt',
        version: 'gpt-6.3-astra',
        label: 'GPT-6.3 Astra',
        effort: 'High',
        reason: '审核批注与送审整理',
      },
      proofing: {
        defaultPid: 'chatgpt',
        version: 'gpt-6.3-astra',
        label: 'GPT-6.3 Astra',
        effort: 'Extra High',
        reason: '打样工艺单与公差规范',
      },
      chat: {
        defaultPid: 'chatgpt',
        version: 'gpt-6.3-astra',
        label: 'GPT-6.3 Astra',
        effort: 'Medium',
        reason: '文化寓意与策略对话',
      },
    };

    const preset = INTENT_PRESETS[intent] || INTENT_PRESETS.concept;
    const stage = stageForIntent(intent);
    const rule = routingRules.find((r) => r.id === stage);
    const hasKey = (m?: AIModelConfig) =>
      Boolean(m && m.enabled && (m.apiConfig.apiKey?.trim() || m.apiConfig.personalApiKey?.trim()));
    const configuredModels = models.filter((m) => hasKey(m));
    const isVisualIntent = ['lineart', 'concept', 'multiview', 'inpaint', 'packaging'].includes(intent);

    // Preferred provider from Model Center routing rule or stage preset
    const preferredPid: ModelId =
      intent === 'review' || intent === 'proofing' || intent === 'chat'
        ? preset.defaultPid
        : (rule?.primaryModelId as ModelId) || preset.defaultPid;

    let chosenModel = models.find((x) => x.id === preferredPid && x.enabled) || models[0];
    let fallbackReasonSuffix = '';

    // Key-aware smart fallback: if user connected 1 (or a subset of) real API keys and the ideal specialist has NO key,
    // automatically route to the best AVAILABLE key-configured provider instead of switching to an unconfigured one!
    if (configuredModels.length > 0 && !hasKey(chosenModel)) {
      if (configuredModels.length === 1) {
        chosenModel = configuredModels[0];
        fallbackReasonSuffix = '（自动复用唯一已接 Key）';
      } else {
        const visualOrder: ModelId[] = ['liblib', 'jimeng', 'doubao', 'chatgpt', 'roco'];
        const textOrder: ModelId[] = ['chatgpt', 'doubao', 'jimeng', 'liblib', 'roco'];
        const order = isVisualIntent ? visualOrder : textOrder;
        const picked =
          order
            .map((id) => configuredModels.find((m) => m.id === id))
            .find(Boolean) || configuredModels[0];
        chosenModel = picked;
        fallbackReasonSuffix = '（自动匹配已接 Key 引擎）';
      }
    }

    const resolvedPid = (chosenModel?.id || preferredPid) as ModelId;
    // Smart sub-model selection inside the chosen provider (e.g. if user ONLY connected ChatGPT,
    // visual steps auto-use GPT Image 1 while review/proofing auto-use GPT-6.3 Astra!)
    let resolvedVersion = chosenModel?.apiConfig?.modelVersion || preset.version;
    let resolvedLabel = chosenModel?.name || resolvedVersion || preset.label;

    if (resolvedPid === preset.defaultPid) {
      resolvedVersion = preset.version;
      resolvedLabel = preset.label;
    } else if (resolvedPid === 'chatgpt') {
      resolvedVersion = isVisualIntent ? 'gpt-image-2.6' : 'gpt-6.3-astra';
      resolvedLabel = isVisualIntent ? 'GPT Image 2.6' : 'GPT-6.3 Astra';
    } else if (resolvedPid === 'liblib') {
      resolvedVersion = intent === 'lineart' ? 'liblib-lineart-v2' : 'liblib-flux-pro';
      resolvedLabel = intent === 'lineart' ? 'Liblib Lineart' : 'Liblib Flux';
    } else if (resolvedPid === 'jimeng') {
      resolvedVersion = 'doubao-seedream-4-5';
      resolvedLabel = '即梦 Seedream 4.5';
    } else if (resolvedPid === 'doubao') {
      resolvedVersion = isVisualIntent ? 'doubao-seed-2-0' : 'doubao-pro';
      resolvedLabel = isVisualIntent ? '豆包 Seed 2.0' : '豆包 Pro';
    } else if (resolvedPid === 'roco') {
      resolvedVersion = 'roco-jewelry-3d-v2';
      resolvedLabel = 'Roco-AI 3D';
    }

    // Live-sync the bottom-left WorkbenchModelSwitcher pill so the designer sees the exact model & effort switched!
    setSelectedModelId(resolvedPid);
    setSelectedSubModelName(resolvedVersion);
    setSelectedDisplayLabel(resolvedLabel);
    setThinkingEffort(preset.effort);
    setAutoRouteReason(`${preset.reason}${fallbackReasonSuffix}`);

    return {
      pid: resolvedPid,
      modelVersion: resolvedVersion,
      label: resolvedLabel,
      effort: preset.effort,
      reason: `${preset.reason}${fallbackReasonSuffix}`,
    };
  };

  // ==================== TAB MANAGEMENT ====================
  const openImageInRightPane = useCallback(
    (card: ChatOutputCard, prebuiltLayers?: { layers: RealDecomposedLayer[]; width: number; height: number }) => {
      const tabId = `tab-${card.id}`;
      setTabs((prev) => {
        const exists = prev.find((t) => t.id === tabId);
        if (exists) {
          if (prebuiltLayers) {
            return prev.map((t) =>
              t.id === tabId
                ? {
                    ...t,
                    imageUrl: card.imageUrl,
                    layers: prebuiltLayers.layers,
                    canvasWidth: prebuiltLayers.width,
                    canvasHeight: prebuiltLayers.height,
                    decomposing: false,
                  }
                : t
            );
          }
          return prev;
        }
        return [
          ...prev,
          {
            id: tabId,
            title: card.title,
            tag: card.tag,
            kind: 'image',
            imageUrl: card.imageUrl,
            beforeUrl: card.beforeUrl,
            isLineart: card.isLineart,
            prompt: card.prompt,
            layers: prebuiltLayers?.layers || [],
            canvasWidth: prebuiltLayers?.width || 640,
            canvasHeight: prebuiltLayers?.height || 640,
            decomposing: !prebuiltLayers,
          },
        ];
      });
      setActiveTabId(tabId);
      setSelectionRect(null);
      setSelectedLayerId(null);
      setSelectMode(false);
      setCompareBefore(false);
      setZoom(100);
      setShowTabPicker(false);

      if (!prebuiltLayers) {
        void decomposeTabIfNeeded(tabId, card.imageUrl, card.isLineart);
      }
    },
    [decomposeTabIfNeeded]
  );

  const openSpecialTab = (kind: Exclude<CanvasTab['kind'], 'image'>) => {
    const titleMap: Record<Exclude<CanvasTab['kind'], 'image'>, string> = {
      ab: 'A/B/C 多方案同屏',
      canva: '精修与排版画布',
      proofing: '打样工艺单与样品反馈',
      '3d': '3D 建模预演',
      video: '动态视频展示',
      lighting: '多图融图打光',
      typography: '国风艺术字',
      bom: '组件与材质清单',
    };
    const currentImageUrl =
      (activeTab?.kind === 'image' && activeTab.imageUrl) ||
      lockedMasterUrl ||
      masterConcept?.image ||
      task.artifactImage;
    const id = `tab-tool-${kind}`;
    setTabs((prev) => {
      const existing = prev.find((t) => t.id === id);
      if (existing) {
        if (kind === 'canva' && currentImageUrl && existing.imageUrl !== currentImageUrl) {
          return prev.map((t) => (t.id === id ? { ...t, imageUrl: currentImageUrl } : t));
        }
        return prev;
      }
      return [
        ...prev,
        {
          id,
          title: titleMap[kind],
          tag:
            kind === 'ab'
              ? '多方案比稿'
              : kind === 'canva'
                ? '精修与排版'
                : kind === 'proofing'
                  ? '打样与样品'
                  : '专业工坊',
          kind,
          imageUrl: currentImageUrl,
          layers: [],
          canvasWidth: 640,
          canvasHeight: 640,
        },
      ];
    });
    setActiveTabId(id);
    setShowPlusMenu(false);
    setShowTabPicker(false);
  };

  useEffect(() => {
    if (externalOpenToolRequest?.kind === 'canva') {
      openSpecialTab('canva');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalOpenToolRequest?.nonce]);

  const handleSaveLayoutBackToProject = (newImageUrl: string, title: string) => {
    const variantId = `c-layout-${Date.now()}`;
    const newVariant: ConceptVariant = {
      id: variantId,
      title,
      image: newImageUrl,
      modelId: selectedModelId,
      prompt: `${task.title} · ${title}`,
      seed: Math.floor(10000000 + Math.random() * 89999999),
      aspectRatio: '1:1',
      isMaster: false,
      createdAt: '刚刚',
      styleTag: '精修排版',
      notes: '精修与排版画布回传定稿',
    };
    const nextSnap = {
      id: `v-layout-${Date.now()}`,
      version: `v${(task.versions?.length || 0) + 1}.0`,
      stage: 'deepen' as DesignStage,
      title,
      image: newImageUrl,
      modelId: selectedModelId,
      author: currentUserName,
      timestamp: '刚刚',
      note: '精修与排版画布回传版本',
    };
    onUpdateTask({
      ...task,
      stage: 'deepen',
      concepts: [newVariant, ...(task.concepts || [])],
      versions: [nextSnap, ...(task.versions || [])],
    });
    const savedCard: ChatOutputCard = {
      id: variantId,
      title,
      tag: '精修排版',
      imageUrl: newImageUrl,
      beforeUrl: lockedMasterUrl || masterConcept?.image || task.artifactImage,
      prompt: newVariant.prompt,
    };
    setTurns((prev) => [
      ...prev,
      {
        id: `layout-save-${Date.now()}`,
        role: 'assistant',
        timestamp: '刚刚',
        text: `已从「精修与排版画布」保存新版本「${title}」并归档至当前项目版本记录。`,
        cards: [savedCard],
      },
    ]);
    openImageInRightPane(savedCard);
  };

  // Real pixel-alpha hit-testing on canvas click (pick the exact top-most visible object layer under cursor!)
  const pickRealLayerAtPercent = async (
    layers: RealDecomposedLayer[],
    xPct: number,
    yPct: number
  ): Promise<RealDecomposedLayer | null> => {
    const candidates = [...layers]
      .reverse()
      .filter((l) => l.visible && l.kind !== 'background' && l.dataUrl);
    for (const layer of candidates) {
      const b = layer.bbox;
      if (xPct < b.x || xPct > b.x + b.w || yPct < b.y || yPct > b.y + b.h) continue;
      try {
        const hit = await new Promise<boolean>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            const c = document.createElement('canvas');
            c.width = img.naturalWidth || 1;
            c.height = img.naturalHeight || 1;
            const ctx = c.getContext('2d');
            if (!ctx) return resolve(false);
            ctx.drawImage(img, 0, 0);
            const px = Math.max(0, Math.min(c.width - 1, Math.round((xPct / 100) * c.width)));
            const py = Math.max(0, Math.min(c.height - 1, Math.round((yPct / 100) * c.height)));
            const a = ctx.getImageData(px, py, 1, 1).data[3];
            resolve(a > 24);
          };
          img.onerror = () => resolve(false);
          img.src = layer.dataUrl;
        });
        if (hit) return layer;
      } catch {
        // continue
      }
    }
    return null;
  };

  // Export Printable A4 Museum/Company Review Brief Package (Word P1 Requirement!)
  const handleExportReviewPackage = () => {
    const safe = (s: string) =>
      String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const revRows = (task.revisionNotes || []).length
      ? (task.revisionNotes || [])
          .map(
            (r) => `
      <tr>
        <td><strong>${safe(r.reviewStage || r.source)}</strong></td>
        <td>${safe(r.boundAssetTitle || '当前主稿')}${r.boundRegion ? ` (${safe(r.boundRegion)})` : ''}</td>
        <td>${safe(r.content)}</td>
        <td>${safe(r.author || currentUserName)} · ${safe(r.createdAt || r.versionRef)}</td>
        <td>${r.resolved ? '✓ 已改完' : '待修改'}</td>
      </tr>`
          )
          .join('')
      : '<tr><td colspan="5" style="text-align:center;color:#888;">暂无待改意见，已准备送审</td></tr>';

    const swatchesHtml = (task.consistency?.colorPalette || [])
      .map(
        (c) =>
          `<span style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border:1px solid #e4e4e7;border-radius:6px;margin-right:8px;"><i style="width:12px;height:12px;border-radius:50%;background:${safe(c.hex)};display:inline-block;"></i>${safe(c.name)} ${safe(c.hex)}</span>`
      )
      .join('');

    const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>文创设计送审资料包 · ${safe(task.title)}</title>
<style>
  body { font-family: "Microsoft YaHei", "PingFang SC", sans-serif; color: #171717; margin: 0; padding: 28px; font-size: 13px; line-height: 1.65; }
  .sheet { max-width: 880px; margin: 0 auto; border: 1px solid #d4d4d8; padding: 28px 32px; }
  h1 { font-size: 20px; margin: 0 0 6px; }
  .meta { color: #6b7280; font-size: 12px; margin-bottom: 18px; }
  h2 { font-size: 14px; margin: 20px 0 10px; padding-left: 8px; border-left: 3px solid #2563eb; }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; }
  figure { margin: 0; border: 1px solid #e4e4e7; padding: 10px; text-align: center; }
  figure img { max-width: 100%; max-height: 240px; object-fit: contain; }
  figcaption { font-size: 11.5px; color: #52525b; margin-top: 6px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th, td { border: 1px solid #e4e4e7; padding: 7px 10px; text-align: left; }
  th { background: #f8f8fa; }
  .sign { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 24px; padding-top: 14px; border-top: 1px dashed #d4d4d8; font-size: 12px; }
  @media print { body { padding: 0; } .sheet { border: none; } }
</style>
</head>
<body>
<div class="sheet">
  <h1>博韵云创 · 博物馆文创设计送审资料包</h1>
  <div class="meta">项目编号：${safe(task.code)} ｜ 馆藏授权来源：${safe(task.museum)} · ${safe(task.dynasty)}「${safe(task.artifactName)}」 ｜ 负责人：${safe(currentUserName)}</div>

  <h2>一、核心图稿对照（文物原型 → 线稿 → 正式成品 → 三视图 / 包装）</h2>
  <div class="grid">
    ${task.artifactImage ? `<figure><img src="${safe(task.artifactImage)}" /><figcaption>文物原型：${safe(task.artifactName)}</figcaption></figure>` : ''}
    ${task.lineartImage ? `<figure><img src="${safe(task.lineartImage)}" /><figcaption>提取白描线稿</figcaption></figure>` : ''}
    <figure><img src="${safe(matchedStudy ? studyImages(matchedStudy, 'main').main : masterConcept?.image || task.artifactImage)}" /><figcaption>正式定稿主方案</figcaption></figure>
    ${task.multiviewImage ? `<figure><img src="${safe(task.multiviewImage)}" /><figcaption>同源三视图参考</figcaption></figure>` : ''}
    ${task.packagingImage ? `<figure><img src="${safe(task.packagingImage)}" /><figcaption>配套礼盒包装方案</figcaption></figure>` : ''}
  </div>

  <h2>二、产品特征档案与设计约束</h2>
  <p><strong>核心器型：</strong>${safe(task.consistency?.silhouette || task.category)} ｜ <strong>纹样布局：</strong>${safe(task.consistency?.motifPlacement || '延续原作主纹样')}</p>
  <p><strong>工艺与材质：</strong>${safe(task.materials?.join('、') || '')} ｜ ${safe(task.constraints || '')}</p>
  <p><strong>锁定色卡：</strong>${swatchesHtml || '原器主色'}</p>
  <p><strong>不可变约束：</strong>${safe((task.consistency?.immutableElements || []).join('；') || '核心纹样比例与器型保持不变')}</p>

  <h2>三、历次审核意见与修改闭环记录</h2>
  <table>
    <tr><th style="width:14%">审核节点</th><th style="width:20%">绑定图稿</th><th>审核与修改意见</th><th style="width:18%">登记人</th><th style="width:10%">状态</th></tr>
    ${revRows}
  </table>

  <div class="sign">
    <div>公司初审/二审意见：____________</div>
    <div>博物馆初审意见：____________</div>
    <div>博物馆终审签核：____________</div>
  </div>
</div>
</body>
</html>`;
    const safeName = `${task.code}_${task.title}_送审资料包.html`.replace(/[\\/:*?"<>|]/g, '_');
    triggerBlobDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), safeName);
    onNotify(`已导出 A4 打印级《送审资料包》：${safeName}`);
  };

  // Colleague-grade luminance-preserving swatch recoloring directly on the selected real layer + Undo history!
  const handleApplySwatchToSelectedLayer = async (hex: string, label: string) => {
    if (reviewOnlyMode) {
      onNotify('当前为审阅防误改模式，不会改动设计师图层；如需亲自调色请先点顶部「切换编辑」');
      return;
    }
    if (!activeTab || activeTab.kind !== 'image' || !selectedLayerId || recoloringLayer) return;
    const target = activeTab.layers.find((l) => l.id === selectedLayerId);
    if (!target) return;

    setRecoloringLayer(true);
    try {
      // Save current layers snapshot to Undo stack
      setLayerUndoStack((prev) => ({
        ...prev,
        [activeTab.id]: [...(prev[activeTab.id] || []).slice(-29), activeTab.layers.map((l) => ({ ...l }))],
      }));

      if (!hex) {
        // Restore original decomposed layer from cache
        const isStudyMain =
          Boolean(matchedStudy) &&
          !activeTab.isLineart &&
          (activeTab.id === 'tab-study-main' ||
            activeTab.imageUrl === (matchedStudy ? studyImages(matchedStudy, 'main').main : ''));
        const cacheKey = isStudyMain
          ? `study::${matchedStudy!.slug}`
          : `${activeTab.imageUrl}::${activeTab.isLineart ? 'line' : 'img'}`;
        const cached = layerCacheRef.current.get(cacheKey);
        const origLayer = cached?.layers.find((l) => l.id === target.id);
        if (origLayer) {
          setTabs((prev) =>
            prev.map((t) =>
              t.id === activeTab.id
                ? { ...t, layers: t.layers.map((l) => (l.id === target.id ? { ...origLayer } : l)) }
                : t
            )
          );
          onNotify(`已将「${target.name}」还原为原色`);
        }
        return;
      }

      const nextDataUrl = await applyRealLayerEdit(target.dataUrl, hex, null);
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTab.id
            ? {
                ...t,
                layers: t.layers.map((l) =>
                  l.id === target.id ? { ...l, dataUrl: nextDataUrl, swatchHex: hex } : l
                ),
              }
            : t
        )
      );
      onNotify(`已保留高光将「${target.name}」调色为 ${label}`);
    } finally {
      setRecoloringLayer(false);
    }
  };

  const handleUndoLayerEdit = () => {
    if (!activeTab) return;
    const stack = layerUndoStack[activeTab.id] || [];
    if (stack.length === 0) return;
    const previous = stack[stack.length - 1];
    setLayerUndoStack((prev) => ({ ...prev, [activeTab.id]: stack.slice(0, -1) }));
    setTabs((prev) =>
      prev.map((t) => (t.id === activeTab.id ? { ...t, layers: previous } : t))
    );
    onNotify('已撤销上一次图层修改');
  };

  const closeTab = (tabId: string) => {
    setTabs((prev) => {
      const next = prev.filter((t) => t.id !== tabId);
      if (activeTabId === tabId) {
        setActiveTabId(next[next.length - 1]?.id || '');
      }
      return next;
    });
  };

  // ==================== REAL CANVAS BOX SELECTION & LAYER CLICK ====================
  // Clicking a layer highlights its EXACT physical pixel contour (NO ugly box rectangle, NO dark selectMode bar!)
  const handleSelectLayerForEdit = (layer: RealDecomposedLayer) => {
    if (selectedLayerId === layer.id && !selectMode) {
      setSelectedLayerId(null);
      return;
    }
    setSelectedLayerId(layer.id);
    setSelectMode(false);
    setSelectionRect(null);
    setCompareBefore(false);
    setTimeout(() => inlineInputRef.current?.focus(), 40);
  };

  const toggleLayerVisibility = (layerId: string) => {
    if (!activeTab) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? {
              ...t,
              layers: t.layers.map((l) => (l.id === layerId ? { ...l, visible: !l.visible } : l)),
            }
          : t
      )
    );
  };

  const updateLayerOpacity = (layerId: string, opacity: number) => {
    if (!activeTab) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? {
              ...t,
              layers: t.layers.map((l) => (l.id === layerId ? { ...l, opacity } : l)),
            }
          : t
      )
    );
  };

  const resetAllLayersVisible = () => {
    if (!activeTab) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? {
              ...t,
              layers: t.layers.map((l) => ({
                ...l,
                visible: l.kind !== 'contour' || Boolean(t.isLineart),
                opacity: l.kind === 'contour' && !t.isLineart ? 0.7 : 1,
              })),
            }
          : t
      )
    );
  };

  const getRelativePercent = (e: React.MouseEvent): { x: number; y: number } | null => {
    const el = canvasFrameRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - r.top) / r.height) * 100));
    return { x, y };
  };

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (compareBefore) return;
    if ((e.target as HTMLElement).closest('[data-inline-bubble="true"]')) return;
    const pt = getRelativePercent(e);
    if (!pt) return;

    // Element Pinning Mode on Artifact photo (Word Step 01!)
    if (pinMode && activeTab?.kind === 'image') {
      if (reviewOnlyMode) {
        onNotify('当前为审阅防误改模式，不会改动设计师的文物标注；如需编辑请先点顶部「切换编辑」');
        return;
      }
      const existingPins = task.elementPins || [];
      const nextNum = existingPins.length + 1;
      const defaultName = `核心纹样元素 #${nextNum}`;
      const newPin: ElementPin = {
        id: `pin-${Date.now()}`,
        x: Math.round(pt.x),
        y: Math.round(pt.y),
        label: defaultName,
        detail: `标注位置 (${Math.round(pt.x)}%, ${Math.round(pt.y)}%)`,
      };
      onUpdateTask({ ...task, elementPins: [...existingPins, newPin] });
      onNotify(`已添加文物元素标注「${defaultName}」`);
      return;
    }

    if (!selectMode) {
      // DIRECT CLICK-TO-IDENTIFY (like Photoshop Object Selection / SAM):
      // Click directly on a teapot / cup / box / dragon -> AI automatically recognizes what you clicked & selects it!
      if (activeTab?.kind === 'image') {
        const imgUrl = activeTab.imageUrl;
        const cachedParts = detectedPartsByUrl[imgUrl];
        if (cachedParts && cachedParts.length > 0) {
          const hit = cachedParts
            .filter(
              (p) =>
                pt.x >= p.box.x - 2 &&
                pt.x <= p.box.x + p.box.w + 2 &&
                pt.y >= p.box.y - 2 &&
                pt.y <= p.box.y + p.box.h + 2
            )
            .sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h)[0];
          if (hit) {
            setSelectedPartName(hit.name);
            setSelectedLayerId(null);
            setSelectionRect(hit.box);
            setTimeout(() => inlineInputRef.current?.focus(), 30);
            onNotify(`已自动选中「${hit.name}」，直接输入修改要求即可局改`);
            return;
          }
        }
        // First click on this image (or clicked an unrecognized spot): call Vision click-to-identify!
        const hasAnyKey = models.some(
          (m) => m.enabled && Boolean(m.apiConfig.apiKey?.trim() || m.apiConfig.personalApiKey?.trim())
        );
        if (hasAnyKey) {
          void handleDetectPartsOnCanvas('', pt);
          return;
        }
        // Fallback to local layer hit-test when no Vision API key is configured
        if (activeTab.layers.length > 0) {
          void pickRealLayerAtPercent(activeTab.layers, pt.x, pt.y).then((hit) => {
            if (hit) {
              handleSelectLayerForEdit(hit);
            }
          });
        }
      }
      return;
    }

    dragStartRef.current = pt;
    setIsDraggingBox(true);
    setSelectedLayerId(null);
    setSelectionRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingBox || !dragStartRef.current) return;
    const pt = getRelativePercent(e);
    if (!pt) return;
    const x = Math.min(dragStartRef.current.x, pt.x);
    const y = Math.min(dragStartRef.current.y, pt.y);
    const w = Math.abs(pt.x - dragStartRef.current.x);
    const h = Math.abs(pt.y - dragStartRef.current.y);
    setSelectionRect({ x, y, w, h });
  };

  const handleCanvasMouseUp = () => {
    if (!isDraggingBox) return;
    setIsDraggingBox(false);
    dragStartRef.current = null;
    setSelectionRect((prev) => {
      if (!prev) return null;
      const box =
        prev.w < 3 || prev.h < 3
          ? {
              x: Math.max(4, prev.x - 14),
              y: Math.max(4, prev.y - 12),
              w: Math.min(28, 96 - Math.max(4, prev.x - 14)),
              h: Math.min(24, 96 - Math.max(4, prev.y - 12)),
            }
          : prev;

      // Auto-match the best overlapping visible foreground real layer so user knows which layer is targeted!
      if (activeTab && activeTab.layers.length > 0) {
        const fgCandidates = activeTab.layers.filter(
          (l) => l.visible && l.kind !== 'background' && l.kind !== 'contour'
        );
        let best: RealDecomposedLayer | null = null;
        let bestScore = 0;
        for (const cand of fgCandidates) {
          const score = getBoxOverlapRatio(box, cand.bbox);
          if (score > bestScore) {
            bestScore = score;
            best = cand;
          }
        }
        if (best && bestScore > 0.12) {
          setSelectedLayerId(best.id);
        }
      }
      return box;
    });
    setTimeout(() => inlineInputRef.current?.focus(), 40);
  };

  // ==================== FR-08 CLEAN LINEART REGENERATION & EXPORTS ====================
  const handleRegenerateLineart = async (override?: {
    style?: 'vector' | 'minimal' | 'fine';
    simplify?: number;
    removeBg?: boolean;
  }) => {
    if (reviewOnlyMode) {
      onNotify('当前为审阅防误改模式，已阻止重绘线稿；如需亲自修改请先点顶部「审阅防误改 · 切换编辑」');
      return;
    }
    if (!activeTab || activeTab.kind !== 'image' || regeneratingLineart) return;
    const style = override?.style ?? lineartStyle;
    const simplify = override?.simplify ?? lineartSimplify;
    const removeBg = override?.removeBg ?? lineartRemoveBg;
    const sourceForLine = activeTab.beforeUrl || masterConcept?.image || task.artifactImage;
    if (!sourceForLine) return;

    setRegeneratingLineart(true);
    try {
      const extracted = await extractRealLineart(sourceForLine, {
        style,
        simplify,
        removeBg,
        size: 900,
      });
      const res = await api.aiLineart({
        taskId: task.id,
        modelId: selectedModelId,
        modelVersion: selectedSubModelName || undefined,
        sourceImageUrl: sourceForLine,
        style,
        denoise: simplify,
        localLineartDataUrl: extracted.compositeDataUrl,
      });
      const outUrl = res.resultUrl || extracted.compositeDataUrl;

      // Immediately decompose into genuine transparent ink + paper background layers!
      const dec = await decomposeImageIntoRealLayers(outUrl, { isLineart: true, maxDim: 720 });
      const adjustedLayers = dec.layers.map((l) =>
        l.kind === 'background' ? { ...l, visible: !removeBg } : l
      );

      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTab.id
            ? {
                ...t,
                imageUrl: outUrl,
                isLineart: true,
                layers: adjustedLayers,
                canvasWidth: dec.width,
                canvasHeight: dec.height,
                decomposing: false,
              }
            : t
        )
      );

      const snap = {
        id: `v-line-${Date.now()}`,
        version: `v${(task.versions?.length || 0) + 1}.0`,
        stage: 'lineart' as DesignStage,
        title: res.executionMode === 'live' ? `AI 语义白描线稿（${style}）` : `轮廓线稿预览（简化 ${simplify}%）`,
        image: outUrl,
        modelId: selectedModelId,
        author: currentUserName,
        timestamp: '刚刚',
        note: `风格：${style} · 简化细节 ${simplify}% · ${removeBg ? '去背景透明底' : '白底白描'}`,
      };
      const baseTask = res.task || task;
      onUpdateTask({ ...baseTask, lineartImage: outUrl, versions: [snap, ...(baseTask.versions || [])] });
      onAiCallCompleted?.();
      onNotify(res.notice || '已重新生成线稿');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '重新生成线稿失败');
    } finally {
      setRegeneratingLineart(false);
    }
  };

  const handleToggleLineartRemoveBg = (nextRemoveBg: boolean) => {
    setLineartRemoveBg(nextRemoveBg);
    if (!activeTab) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? {
              ...t,
              layers: t.layers.map((l) =>
                l.kind === 'background' ? { ...l, visible: !nextRemoveBg } : l
              ),
            }
          : t
      )
    );
  };

  const handleExportTransparentLineartPng = () => {
    if (!activeTab || activeTab.kind !== 'image') return;
    const inkLayer = activeTab.layers.find((l) => l.kind === 'contour') || activeTab.layers[activeTab.layers.length - 1];
    const url = inkLayer?.dataUrl || activeTab.imageUrl;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${task.code}_${activeTab.title}_透明黑线_供平板描线.png`.replace(/[\\/:*?"<>|]/g, '_');
    a.click();
    onNotify('已导出透明底黑线 PNG，可直接导入 iPad Procreate / 画板软件继续加工');
  };

  const handleExportTrueVectorSvg = async () => {
    if (!activeTab || activeTab.kind !== 'image' || exportingSvg) return;
    setExportingSvg(true);
    try {
      const inkLayer = activeTab.layers.find((l) => l.kind === 'contour');
      const src = inkLayer?.dataUrl || activeTab.imageUrl;
      const { svgString, pathCount } = await traceLineartToTrueVectorSvg(src, `${task.title} 矢量线稿`);
      const safeName = `${task.code}_${activeTab.title}_可编辑矢量线稿.svg`.replace(/[\\/:*?"<>|]/g, '_');
      triggerBlobDownload(new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' }), safeName);
      onNotify(`已导出真矢量 SVG（含 ${pathCount} 条可拉锚点路径），可在 Illustrator / CorelDRAW 直接编辑`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'SVG 矢量追踪导出失败');
    } finally {
      setExportingSvg(false);
    }
  };

  // ==================== CORE ENGINE: MULTIMODAL AGENT -> PIXEL-LOCKED AI GENERATION / CLICK-TO-SELECT ====================
  const handleDetectPartsOnCanvas = async (
    instruction = '',
    clickPt?: { x: number; y: number }
  ) => {
    if (!activeTab || activeTab.kind !== 'image' || detectingParts) return;
    setDetectingParts(true);
    if (clickPt) setClickProbePoint(clickPt);
    try {
      const res = await api.aiDetectParts({
        taskId: task.id,
        imageUrl: activeTab.imageUrl,
        instruction,
        clickPoint: clickPt ? { x: Math.round(clickPt.x * 10), y: Math.round(clickPt.y * 10) } : null,
        modelId: selectedModelId,
        modelVersion: selectedSubModelName || undefined,
      });
      const parts = res.parts || [];
      setDetectedPartsByUrl((prev) => ({ ...prev, [activeTab.imageUrl]: parts }));
      if (res.clickedPart) {
        setSelectedPartName(res.clickedPart.name);
        setSelectedLayerId(null);
        setSelectionRect(res.clickedPart.box);
        setSelectMode(false);
        setTimeout(() => inlineInputRef.current?.focus(), 40);
        onNotify(`AI 已识别并选中「${res.clickedPart.name}」（其余 ${Math.max(0, parts.length - 1)} 件器物已缓存，点击即秒选）`);
      } else if (parts.length > 0) {
        onNotify(`AI 已识别出 ${parts.length} 个独立器物，直接点击画布任意物体即可精准局改`);
      } else {
        onNotify('未检测到明显独立物体，可点「框选局改」自由拖框指定修改区域');
      }
      return parts;
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'AI 物体识别失败，请检查模型 Key 或稍后重试');
      return [];
    } finally {
      setDetectingParts(false);
      setClickProbePoint(null);
    }
  };

  const handleLockCurrentAsMaster = () => {
    if (!activeTab || activeTab.kind !== 'image') return;
    if (reviewOnlyMode) {
      onNotify('当前为审阅防误改模式，如需锁定主基准请先切换编辑');
      return;
    }
    const url = activeTab.imageUrl;
    setLockedMasterUrl(url);
    const existing = (task.concepts || []).find((c) => c.image === url);
    const nextConcepts = existing
      ? task.concepts.map((c) => ({ ...c, isMaster: c.image === url }))
      : [
          {
            id: `c-master-${Date.now()}`,
            title: activeTab.title || '锁定主基准方案',
            styleTag: task.category,
            image: url,
            modelId: selectedModelId,
            prompt: activeTab.prompt || task.brief,
            seed: task.consistency?.seedLock || 420819,
            aspectRatio: '1:1' as const,
            createdAt: '刚刚',
            isMaster: true,
            notes: '已锁定为本项目视觉主基准（三视图/拆分图/包装将严格锚定此图像素）',
          },
          ...(task.concepts || []).map((c) => ({ ...c, isMaster: false })),
        ];
    onUpdateTask({ ...task, concepts: nextConcepts });
    onNotify(`已将「${activeTab.title}」锁定为主基准图，后续三视图/拆分图/包装将强制锚定此图像素`);
  };

  const executeDesignPrompt = async (opts: {
    prompt: string;
    explicitIntent?:
      | 'lineart'
      | 'concept'
      | 'ab_compare'
      | 'inpaint'
      | 'multiview'
      | 'exploded'
      | 'packaging'
      | 'batch_suite'
      | 'detect_parts'
      | 'review'
      | 'proofing'
      | 'chat';
    targetImageUrl?: string;
    targetLayer?: RealDecomposedLayer | null;
    targetPartName?: string;
    region?: SelectionRect | null;
    attached?: { url: string; label: string } | null;
    guidedStepIdx?: number | null;
  }) => {
    if (reviewOnlyMode) {
      onNotify('当前为审阅防误改模式，已拦截直接生图/改稿操作；如需亲自代改，请先点顶部「审阅防误改 · 切换编辑」');
      return;
    }
    const text = opts.prompt.trim();
    if (!text || isThinking) return;

    // 0. Check guided 6-step conversational workflow control ("走全流程" / "可以/没问题/下一步" / "重做这一步" / "退出全流程")
    let activeGuidedStep: number | null =
      opts.guidedStepIdx !== undefined ? opts.guidedStepIdx : null;
    let effectivePrompt = text;
    let intent = opts.explicitIntent;
    let aiKeepPrompt = '';
    let aiAgentReply = '';
    let aiAgentThoughts: string[] = [];
    let aiRefRole: 'artifact' | 'master' | 'active' | 'knowledge_ref' | '' = '';
    let aiSegmentHint = '';

    if (activeGuidedStep !== null && GUIDED_WORKFLOW_STEPS[activeGuidedStep]) {
      setGuidedStep(activeGuidedStep);
      intent = intent || GUIDED_WORKFLOW_STEPS[activeGuidedStep].id;
      effectivePrompt = GUIDED_WORKFLOW_STEPS[activeGuidedStep].autoPrompt(task);
    } else if (!intent && !opts.region && !opts.targetLayer && !opts.targetPartName) {
      const cmd = detectWorkflowControl(text, workflowStepIndexRef.current);
      if (cmd === 'stop') {
        setGuidedStep(null);
        setTurns((prev) => [
          ...prev,
          { id: `u-${Date.now()}`, role: 'user', text, timestamp: '刚刚' },
          {
            id: `a-${Date.now() + 1}`,
            role: 'assistant',
            timestamp: '刚刚',
            text: '已暂停全流程引导模式。你随时可以直接自由对话、AI 识别部件局改或使用画布顶部一键交付条。',
          },
        ]);
        return;
      }
      if (cmd === 'start') {
        activeGuidedStep = 0;
        setGuidedStep(0);
        intent = GUIDED_WORKFLOW_STEPS[0].id;
        effectivePrompt = GUIDED_WORKFLOW_STEPS[0].autoPrompt(task);
      } else if (cmd === 'redo' && workflowStepIndexRef.current !== null) {
        const curIdx = workflowStepIndexRef.current;
        activeGuidedStep = curIdx;
        intent = GUIDED_WORKFLOW_STEPS[curIdx].id;
        effectivePrompt = GUIDED_WORKFLOW_STEPS[curIdx].autoPrompt(task);
      } else if (cmd === 'next' && workflowStepIndexRef.current !== null) {
        const nextIdx = workflowStepIndexRef.current + 1;
        if (nextIdx < GUIDED_WORKFLOW_STEPS.length) {
          activeGuidedStep = nextIdx;
          setGuidedStep(nextIdx);
          intent = GUIDED_WORKFLOW_STEPS[nextIdx].id;
          effectivePrompt = GUIDED_WORKFLOW_STEPS[nextIdx].autoPrompt(task);
        } else {
          setGuidedStep(null);
          setTurns((prev) => [
            ...prev,
            { id: `u-${Date.now()}`, role: 'user', text, timestamp: '刚刚' },
            {
              id: `a-${Date.now() + 1}`,
              role: 'assistant',
              timestamp: '刚刚',
              text: '本项目的全流程已全部走完！你可以直接导出分层 PSD、打包全套交付件，或一键沉淀到设计知识库。',
              quickActions: [
                { label: '导出分层 PSD', action: 'export_psd', primary: true },
                { label: '打包全套交付件', action: 'export_zip' },
                { label: '沉淀至知识库', action: 'archive_knowledge' },
              ],
            },
          ]);
          return;
        }
      }
    }

    // Real multi-turn history for live LLM calls
    const recentChatHistory: { role: 'user' | 'assistant'; content: string }[] = turns
      .slice(-8)
      .filter((t) => t.text && t.id !== 'init-1')
      .map((t) => ({ role: t.role, content: t.text.slice(0, 1200) }));

    const hasAnyLiveKey = models.some(
      (m) => m.enabled && Boolean(m.apiConfig.apiKey?.trim() || m.apiConfig.personalApiKey?.trim())
    );

    // 1. TRUE MULTIMODAL AGENT ORCHESTRATION when user types freely & a real API key is connected!
    // Replaces brittle regex keyword matching: GPT actually SEES the canvas image & understands natural human requests!
    const partLabel = opts.targetPartName || selectedPartName || opts.targetLayer?.name || '';
    const targetBadge = partLabel
      ? `${partLabel}${opts.region ? ' · 框选区' : ''}`
      : opts.region
        ? `画布框选 (${Math.round(opts.region.x)}%, ${Math.round(opts.region.y)}%)`
        : undefined;

    const activeCanvasImg =
      opts.attached?.url ||
      opts.targetImageUrl ||
      (activeTab?.kind === 'image' ? activeTab.imageUrl : '') ||
      lockedMasterUrl ||
      masterConcept?.image ||
      task.artifactImage;

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      timestamp: '刚刚',
      attachedImage:
        opts.attached ||
        (opts.region && activeCanvasImg ? { url: activeCanvasImg, label: activeTab?.title || '当前图稿' } : undefined),
      targetBadge,
    };

    const assistantId = `a-${Date.now() + 1}`;
    const initialSteps: ThinkingStep[] = [
      { id: 't1', label: '理解需求并观察当前画布与文物原型特征', status: 'running' },
      { id: 't2', label: '锁定视觉一致性参考并执行对应设计动作', status: 'running' },
    ];

    setTurns((prev) => [
      ...prev,
      userTurn,
      {
        id: assistantId,
        role: 'assistant',
        text: '',
        timestamp: '思考中',
        thinkingSteps: initialSteps,
        thinkingCollapsed: false,
        modelUsed: `${selectedDisplayLabel || selectedSubModelName || 'AI 智能体'} · ${thinkingEffort}`,
      },
    ]);
    setIsThinking(true);
    setSelectionRect(null);
    setSelectMode(false);
    setInlineComment('');

    const updateTurn = (patch: Partial<ChatTurn>) => {
      setTurns((prev) => prev.map((t) => (t.id === assistantId ? { ...t, ...patch } : t)));
    };

    try {
      // Run real Multimodal Agent Orchestration if user typed freely (no forced explicitIntent & no region)
      if (!intent && !opts.region && !opts.targetLayer && !opts.targetPartName && hasAnyLiveKey) {
        const orch = await api.aiOrchestrate({
          taskId: task.id,
          taskTitle: task.title,
          museum: task.museum,
          artifactName: task.artifactName,
          dynasty: task.dynasty,
          category: task.category,
          materials: task.materials,
          constraints: task.constraints,
          colorPalette: task.consistency?.colorPalette || [],
          immutableElements: task.consistency?.immutableElements || [],
          activeImageUrl: activeCanvasImg,
          activeTabTitle: activeTab?.title || task.title,
          hasMasterImage: Boolean(lockedMasterUrl || masterConcept?.image),
          selectedPartName: partLabel,
          knowledgeRefTitle: importedKnowledgeRef?.title || '',
          knowledgeRefPrompt: importedKnowledgeRef?.prompt || '',
          workflowStepIndex: workflowStepIndexRef.current,
          messages: [...recentChatHistory, { role: 'user', content: text }],
          modelId: selectedModelId,
          modelVersion: selectedSubModelName || undefined,
        });
        if (orch.executionMode === 'live' && orch.decision) {
          intent = orch.decision.action;
          aiAgentReply = orch.decision.reply || '';
          aiAgentThoughts = orch.decision.thought || [];
          if (orch.decision.imagePrompt) effectivePrompt = orch.decision.imagePrompt;
          if (orch.decision.keepPrompt) aiKeepPrompt = orch.decision.keepPrompt;
          if (orch.decision.referenceRole) aiRefRole = orch.decision.referenceRole;
          if (orch.decision.segmentHint) aiSegmentHint = orch.decision.segmentHint;
          if (aiAgentThoughts.length > 0) {
            updateTurn({
              thinkingSteps: aiAgentThoughts.map((label, i) => ({
                id: `ot-${i}`,
                label,
                status: i === aiAgentThoughts.length - 1 && intent !== 'chat' ? 'running' : 'done',
              })),
            });
          }
        }
      }

      // Fallback local intent classifier ONLY when no live API key or orchestration fell back
      if (!intent) {
        if (opts.region || opts.targetLayer || opts.targetPartName || /修改|改色|局部|换釉|变细|加粗|重绘|去掉|替换|提亮|加深|做矮|做宽|改一下/.test(text)) {
          intent = 'inpaint';
        } else if (/a\s*\/?\s*b\s*\/?\s*c|多方案|三个方案|3个方案|比稿|不同方向对比/i.test(text)) {
          intent = 'ab_compare';
        } else if (/识别|选中|分图层|拆层|拆部件/.test(text)) {
          intent = 'detect_parts';
        } else if (/一键套图|全套深化/.test(text)) {
          intent = 'batch_suite';
        } else if (/拆分|组合图|爆炸图|拆解图|结构分解/.test(text)) {
          intent = 'exploded';
        } else if (/打样|工艺单|tech\s*pack|潘通|公差|发厂/i.test(text)) {
          intent = 'proofing';
        } else if (/送审|审阅|初审|终审|定稿|批注/.test(text)) {
          intent = 'review';
        } else if (/线稿|描线|轮廓|矢量/.test(text)) {
          intent = 'lineart';
        } else if (/三视图|四视角|正视图|侧视图|背视图/.test(text)) {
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
      // Prefer explicitly locked Master, OR the currently viewed generated concept tab, OR task master concept, OR artifact image
      const activeIsProductDesign =
        activeTab?.kind === 'image' &&
        !activeTab.isLineart &&
        activeTab.imageUrl !== task.artifactImage &&
        !['三视图', '拆分组合图', '包装'].includes(activeTab.tag);
      const lockedMasterRef =
        lockedMasterUrl ||
        (activeIsProductDesign ? activeTab.imageUrl : '') ||
        masterConcept?.image ||
        task.artifactImage;
      const artifactRefUrl = task.artifactImage || lockedMasterRef;
      const sourceUrl =
        opts.attached?.url ||
        opts.targetImageUrl ||
        (aiRefRole === 'artifact'
          ? artifactRefUrl
          : aiRefRole === 'master'
            ? lockedMasterRef
            : aiRefRole === 'knowledge_ref' && importedKnowledgeRef?.image
              ? importedKnowledgeRef.image
              : intent === 'lineart' || intent === 'concept'
                ? artifactRefUrl
                : intent === 'multiview' || intent === 'exploded' || intent === 'packaging' || intent === 'batch_suite'
                  ? lockedMasterRef
                  : activeCanvasImg);

      const guidedStepMeta =
        activeGuidedStep !== null ? GUIDED_WORKFLOW_STEPS[activeGuidedStep] : null;

      // Clean footer: NO duplicate "满意，进入下一步" button inside chat (composer top bar ALREADY shows Next Step!)
      const buildGuidedFooter = (baseText: string): { text: string; quickActions?: ChatQuickAction[] } => {
        return { text: baseText };
      };

      const liveKeyProvider =
        models.find(
          (m) =>
            m.id === routed.pid &&
            m.enabled &&
            Boolean(m.apiConfig.apiKey?.trim() || m.apiConfig.personalApiKey?.trim())
        ) ||
        models.find(
          (m) =>
            m.enabled &&
            Boolean(m.apiConfig.apiKey?.trim() || m.apiConfig.personalApiKey?.trim())
        ) ||
        null;

      const requestLiveDialogue = async (
        fallbackText: string,
        actionContext: string
      ): Promise<{ text: string; steps: ThinkingStep[] }> => {
        const doneSteps =
          aiAgentThoughts.length > 0
            ? aiAgentThoughts.map((label, i) => ({ id: `ot-${i}`, label, status: 'done' as const }))
            : initialSteps.map((s) => ({ ...s, status: 'done' as const }));
        if (aiAgentReply) {
          return { text: aiAgentReply, steps: doneSteps };
        }
        if (!liveKeyProvider) {
          return { text: fallbackText, steps: doneSteps };
        }
        try {
          const chatModelVer =
            liveKeyProvider.id === routed.pid
              ? routed.modelVersion && !/image|dall/i.test(routed.modelVersion)
                ? routed.modelVersion
                : liveKeyProvider.id === 'chatgpt'
                  ? 'gpt-6.3-astra'
                  : liveKeyProvider.apiConfig.modelVersion || undefined
              : liveKeyProvider.apiConfig.modelVersion || undefined;
          const chatRes = await api.aiChat({
            taskId: task.id,
            taskTitle: task.title,
            museum: task.museum,
            artifactName: task.artifactName,
            dynasty: task.dynasty,
            category: task.category,
            modelId: liveKeyProvider.id,
            modelVersion: chatModelVer,
            systemInstruction:
              `你是博韵云创博物馆文创 AI 设计助手（当前项目：${task.title}，博物馆：${task.museum}，文物原型：${task.artifactName}，核心色卡：${task.consistency.colorPalette.map((c) => `${c.name}(${c.hex})`).join('、') || '原器主色'}）。` +
              (guidedStepMeta
                ? `当前刚完成第 ${activeGuidedStep! + 1}/6 步「${guidedStepMeta.fullTitle}」（${actionContext}）。请直接针对这一步的成果给出简短专业点评（80~160字），严禁自创其他步骤编号或让用户选 A/B/C。`
                : `设计师刚执行了画布操作：${actionContext}。请直接以专业文创设计总监口吻简洁点评（80~180字），严禁套用模板废话。`),
            messages: [
              ...recentChatHistory,
              {
                role: 'user',
                content: guidedStepMeta
                  ? `请简短点评刚刚完成的「${guidedStepMeta.fullTitle}」画布成果`
                  : targetBadge
                    ? `[选中区域：${targetBadge}] ${text}`
                    : text,
              },
            ],
          });
          if (chatRes.reply && (chatRes.executionMode === 'live' || chatRes.executionMode === 'live_error')) {
            const realSteps: ThinkingStep[] = chatRes.reasoning
              ? chatRes.reasoning
                  .split(/\n+/)
                  .map((l) => l.trim())
                  .filter(Boolean)
                  .slice(0, 6)
                  .map((l, idx) => ({ id: `r-${idx}`, label: l, status: 'done' as const }))
              : doneSteps;
            return { text: chatRes.reply, steps: realSteps };
          }
        } catch {
          // fallback below
        }
        return { text: fallbackText, steps: doneSteps };
      };

      const consistencyAnchor = [
        `严格锚定参考图的真实文物器型、核心纹样、结构比例与釉色材质（文物原型：${task.artifactName}，核心器型：${task.consistency?.silhouette || task.category}，色卡：${task.consistency?.colorPalette?.map((c) => c.name).join('、') || '原器主色'}）`,
        task.materials?.length ? `材质工艺：${task.materials.join('、')}` : '',
      ]
        .filter(Boolean)
        .join('；');

      updateTurn({ modelUsed: `${routed.label} · ${routed.effort}` });

      if (intent === 'ab_compare') {
        const cleanedTheme = text
          .replace(/^(请|帮我)?(生成|出|做|打开)?(一下)?(a\s*\/?\s*b\s*\/?\s*c|多方案|三个方案|3个方案|同屏|比稿|对比)[：:\s，,]*/i, '')
          .trim();
        setAbTheme(cleanedTheme);
        openSpecialTab('ab');
        setAbAutoRunNonce((n) => n + 1);
        updateTurn({
          timestamp: '刚刚',
          thinkingSteps:
            aiAgentThoughts.length > 0
              ? aiAgentThoughts.map((label, i) => ({ id: `ab-${i}`, label, status: 'done' }))
              : [
                  { id: 'ab-1', label: `锚定文物原图「${task.artifactName}」像素特征`, status: 'done' },
                  { id: 'ab-2', label: '在右侧打开 A/B/C 多方案同屏比稿台并启动 3 方向并行生图', status: 'done' },
                ],
          thinkingCollapsed: true,
          text:
            aiAgentReply ||
            `已在右侧打开「A/B/C 多方案同屏比稿台」，正在以文物原图像素为基准并行生成 **方案 A（典藏复刻）/ 方案 B（新中式雅致）/ 方案 C（当代轻奢）**。出图后可左右滑块对照原图、单独重出某一个方向，或一键选定主基准进入三视图与包装深化。`,
        });
      } else if (intent === 'detect_parts') {
        const parts = (await handleDetectPartsOnCanvas(aiSegmentHint || text)) || [];
        updateTurn({
          timestamp: '刚刚',
          thinkingSteps:
            aiAgentThoughts.length > 0
              ? aiAgentThoughts.map((label, i) => ({ id: `dp-${i}`, label, status: 'done' }))
              : [{ id: 'dp-1', label: `视觉识别画布文物与独立部件（共 ${parts.length} 处）`, status: 'done' }],
          thinkingCollapsed: true,
          text:
            parts.length > 0
              ? `${aiAgentReply ? `${aiAgentReply}\n\n` : ''}已在右侧画布自动框选出 **${parts.length} 个独立部件**（${parts.map((p) => `「${p.name}」`).join('、')}）。直接在画布上点击任意高亮框或顶部部件标签，即可针对该部位精准局部修改，其余部分保持不变。`
              : '暂未在当前画面识别出可拆分的独立部件，你可以直接点画布上方「框选局改」拖拽任意区域进行修改。',
        });
      } else if (intent === 'batch_suite') {
        // ONE-CLICK CONSISTENT DELIVERABLE SUITE: Multiview + Exploded View + Packaging ALL locked to the EXACT same Master Image!
        const suiteOutputs: ChatOutputCard[] = [];
        const suiteSteps: ThinkingStep[] = [
          { id: 'bs-1', label: '① 锚定主基准图像素生成同源多视角三视图', status: 'running' },
          { id: 'bs-2', label: '② 锚定主基准图像素生成拆分组合图（结构拆解）', status: 'running' },
          { id: 'bs-3', label: '③ 锚定主基准图像素延展配套礼盒包装图', status: 'running' },
        ];
        updateTurn({ thinkingSteps: suiteSteps, text: '正在以当前锁定主基准图为唯一像素锚点，一键生成「三视图 + 拆分组合图 + 配套包装」高一致性套图...' });

        const specs: { key: 'mv' | 'exp' | 'pkg'; title: string; tag: string; prompt: string; fallback: string }[] = [
          {
            key: 'mv',
            title: '同源多视角三视图',
            tag: '三视图',
            prompt: `${consistencyAnchor}；严格保持参考图中器物的造型、纹样、釉色和比例完全一致，生成专业工业设计正视图、侧视图、背视图与俯视图四视角排版，纯白无影棚拍背景${IMAGE_ANTI_UI_SUFFIX}`,
            fallback: task.multiviewImage || lockedMasterRef,
          },
          {
            key: 'exp',
            title: '产品拆分组合结构图',
            tag: '拆分组合图',
            prompt: `${consistencyAnchor}；严格基于参考图中完全相同的文创产品，生成专业工业设计爆炸拆分组合图（Exploded View），将器身主体、纹样装饰件、底座/配件沿垂直或轴测方向整齐拉开展示装配结构关系，纯白无影棚拍背景，超清细节${IMAGE_ANTI_UI_SUFFIX}`,
            fallback: task.multiviewImage || lockedMasterRef,
          },
          {
            key: 'pkg',
            title: '配套礼盒包装方案',
            tag: '包装',
            prompt: `${consistencyAnchor}；将参考图中**完全相同的这一件产品**置入量身定制的博物馆高端特种纸烫金天地盖礼盒与丝绸开槽内托中，礼盒外观延续该器物的核心色卡与极简烫金纹样，暖石台商业棚拍光影${IMAGE_ANTI_UI_SUFFIX}`,
            fallback: task.packagingImage || lockedMasterRef,
          },
        ];

        let latestTask = { ...task };
        const errors: string[] = [];
        for (let i = 0; i < specs.length; i++) {
          const sp = specs[i];
          const res = await api.aiGenerate({
            taskId: task.id,
            modelId: routed.pid,
            modelVersion: routed.modelVersion || undefined,
            prompt: sp.prompt,
            styleTag: sp.tag,
            referenceImageUrl: lockedMasterRef,
            fallbackImage: sp.fallback,
          });
          suiteSteps[i] = { ...suiteSteps[i], status: 'done' };
          updateTurn({ thinkingSteps: [...suiteSteps] });
          if (res.executionMode === 'live_error' || !res.variant?.image) {
            errors.push(`${sp.title}失败（${res.errorMessage || res.notice}）`);
            continue;
          }
          const outUrl = res.variant.image;
          const snap = {
            id: `v-${sp.key}-${Date.now()}-${i}`,
            version: `v${(latestTask.versions?.length || 0) + 1}.0`,
            stage: 'deepen' as DesignStage,
            title: sp.title,
            image: outUrl,
            modelId: routed.pid,
            author: currentUserName,
            timestamp: '刚刚',
            note: `一键套图（锚定主基准像素）· ${sp.title}`,
          };
          latestTask = {
            ...latestTask,
            stage: 'deepen',
            multiviewImage: sp.key === 'mv' ? outUrl : latestTask.multiviewImage,
            packagingImage: sp.key === 'pkg' ? outUrl : latestTask.packagingImage,
            concepts: [res.variant, ...(latestTask.concepts || [])],
            versions: [snap, ...(latestTask.versions || [])],
          };
          const card: ChatOutputCard = {
            id: `suite-${sp.key}-${Date.now()}-${i}`,
            title: sp.title,
            tag: sp.tag,
            imageUrl: outUrl,
            beforeUrl: lockedMasterRef,
            prompt: sp.prompt,
          };
          suiteOutputs.push(card);
          openImageInRightPane(card);
        }
        onUpdateTask(latestTask);
        onAiCallCompleted?.();
        updateTurn({
          timestamp: '刚刚',
          thinkingSteps: suiteSteps,
          thinkingCollapsed: true,
          text:
            suiteOutputs.length > 0
              ? `已锚定同一张主基准图像素完成 **${suiteOutputs.length}/3 张** 同源深化套图（${suiteOutputs.map((c) => c.title).join('、')}），均已在右侧标签页展开。${errors.length ? `\n\n部分失败：${errors.join('；')}` : ''}`
              : `一键套图调用失败：${errors.join('；')}`,
          outputs: suiteOutputs,
        });
      } else if (intent === 'lineart') {
        const useExistingCuratedLineart =
          !opts.attached &&
          Boolean(task.lineartImage) &&
          !task.lineartImage.startsWith('/uploads/lineart-');
        let outUrl = task.lineartImage || '';
        let resNotice = '';
        let execMode: 'live' | 'local' = 'local';

        const extracted = await extractRealLineart(sourceUrl, {
          style: lineartStyle,
          simplify: lineartSimplify,
          removeBg: lineartRemoveBg,
          size: 900,
        });
        const res = await api.aiLineart({
          taskId: task.id,
          modelId: routed.pid,
          modelVersion: routed.modelVersion || undefined,
          sourceImageUrl: sourceUrl,
          style: lineartStyle,
          denoise: lineartSimplify,
          prompt: `${effectivePrompt}${IMAGE_ANTI_UI_SUFFIX}`,
          localLineartDataUrl: useExistingCuratedLineart ? undefined : extracted.compositeDataUrl,
        });
        execMode = res.executionMode === 'live' ? 'live' : 'local';
        resNotice = res.notice || '';
        outUrl =
          execMode === 'live'
            ? res.resultUrl || extracted.compositeDataUrl
            : useExistingCuratedLineart
              ? task.lineartImage
              : res.resultUrl || extracted.compositeDataUrl;

        const snap = {
          id: `v-line-${Date.now()}`,
          version: `v${(task.versions?.length || 0) + 1}.0`,
          stage: 'lineart' as DesignStage,
          title: execMode === 'live' ? 'AI 语义白描线稿' : '轮廓线稿提取',
          image: outUrl,
          modelId: routed.pid,
          author: currentUserName,
          timestamp: '刚刚',
          note: effectivePrompt,
        };
        const baseTask = res.task || task;
        onUpdateTask({ ...baseTask, stage: 'lineart', lineartImage: outUrl, versions: [snap, ...(baseTask.versions || [])] });
        onAiCallCompleted?.();
        const card: ChatOutputCard = {
          id: `line-${Date.now()}`,
          title: '提取轮廓线稿',
          tag: '线稿',
          imageUrl: outUrl,
          beforeUrl: sourceUrl,
          isLineart: true,
        };
        const baseLineMsg =
          execMode === 'live'
            ? `${resNotice || '已基于原图提取高闭合黑白白描线稿'}，支持原图对照、去背景与一键导出透明 PNG / 矢量 SVG / PSD。`
            : '已提取高闭合轮廓白描线稿，支持去背景、简化细节及导出透明 PNG / 矢量 SVG / PSD。';
        const liveLine = await requestLiveDialogue(
          baseLineMsg,
          `提取轮廓线稿（${execMode === 'live' ? '已基于文物原图像素完成 AI 白描线稿' : '画布已提取白描线稿'}）`
        );
        const formatted = buildGuidedFooter(liveLine.text);
        updateTurn({
          timestamp: '刚刚',
          thinkingSteps: liveLine.steps,
          thinkingCollapsed: true,
          text: formatted.text,
          quickActions: formatted.quickActions,
          outputs: [card],
        });
        openImageInRightPane(card);
      } else if (intent === 'inpaint') {
        // REAL INSTRUCTION-DRIVEN PIXEL EDIT via gpt-image-2.6 /images/edits (NO broken solid-white mask blocking edits!)
        const box = opts.region || null;
        const regionHint = partLabel
          ? `重点修改「${partLabel}」部位`
          : box
            ? `重点修改画面坐标区域（左 ${Math.round(box.x)}%-${Math.round(box.x + box.w)}%，上 ${Math.round(box.y)}%-${Math.round(box.y + box.h)}%）`
            : '针对当前画布中的主体对象执行精准改稿';

        const editPrompt = [
          `${regionHint}：${effectivePrompt}`,
          `以参考图为基础直接修改画面，确保修改效果清晰可见、工艺质感真实自然，绝不返回与原图无变化的图像`,
          IMAGE_ANTI_UI_SUFFIX,
        ].join('；');

        // Dynamic keepPrompt: NEVER contradict what the user asked to change!
        const finalKeepPrompt =
          aiKeepPrompt ||
          inlineKeepText.trim() ||
          '除本次明确要求修改的部位和特征外，其余未提及区域的造型比例、背景构图与材质质感保持高度一致';

        const res = await api.aiInpaint({
          taskId: task.id,
          modelId: routed.pid,
          modelVersion: routed.modelVersion || undefined,
          sourceImageUrl: activeCanvasImg,
          prompt: editPrompt,
          keepPrompt: finalKeepPrompt,
          glazeName: partLabel || text.slice(0, 10),
        });

        const isCloudReturnedNew = Boolean(res.resultUrl) && res.executionMode === 'live';
        if (!isCloudReturnedNew && hasAnyLiveKey) {
          updateTurn({
            timestamp: '修改失败',
            thinkingSteps: initialSteps.map((s) => ({ ...s, status: 'done' })),
            thinkingCollapsed: true,
            text: `本次云端图像修改未成功：${res.notice || '上游生图接口返回异常或超时'}。请稍后重试或检查模型中心接口状态。`,
          });
          return;
        }
        const outUrl = res.resultUrl || activeCanvasImg;

        const snap = {
          id: `v-inp-${Date.now()}`,
          version: `v${(task.versions?.length || 0) + 1}.0`,
          stage: 'deepen' as DesignStage,
          title: `局部修改 · ${partLabel || text.slice(0, 10)}`,
          image: outUrl,
          modelId: routed.pid,
          author: currentUserName,
          timestamp: '刚刚',
          note: `${targetBadge ? `[${targetBadge}] ` : ''}${text}`,
        };
        onUpdateTask({
          ...task,
          inpaintBeforeImage: activeCanvasImg,
          inpaintAfterImage: outUrl,
          versions: [snap, ...(task.versions || [])],
        });
        onAiCallCompleted?.();

        const card: ChatOutputCard = {
          id: `inp-${Date.now()}`,
          title: `修改版 · ${partLabel || text.slice(0, 10)}`,
          tag: '局部修改',
          imageUrl: outUrl,
          beforeUrl: activeCanvasImg,
          isLineart: activeTab?.isLineart,
          prompt: editPrompt,
        };

        const liveInp = await requestLiveDialogue(
          `已基于当前图稿完成${targetBadge ? `「${targetBadge}」` : '所选区域'}的精准修改，点击画布上方「对照」可左右拉动对比修改前后效果。`,
          `对${targetBadge ? `「${targetBadge}」` : '当前图稿'}执行修改「${text}」`
        );
        const formattedInp = buildGuidedFooter(liveInp.text);
        updateTurn({
          timestamp: '刚刚',
          thinkingSteps: liveInp.steps,
          thinkingCollapsed: true,
          text: formattedInp.text,
          quickActions: formattedInp.quickActions,
          outputs: [card],
        });
        setSelectedPartName('');
        openImageInRightPane(card);
      } else if (intent === 'multiview') {
        const mvPrompt = `${consistencyAnchor}；${effectivePrompt}；严格保持与参考图完全相同的器型轮廓、纹样位置、釉色和材质，纯白背景展示正视图、侧视图、背视图与俯视图${IMAGE_ANTI_UI_SUFFIX}`;
        const res = await api.aiGenerate({
          taskId: task.id,
          modelId: routed.pid,
          modelVersion: routed.modelVersion || undefined,
          prompt: mvPrompt,
          styleTag: '同源三视图',
          referenceImageUrl: lockedMasterRef,
          fallbackImage: task.multiviewImage || lockedMasterRef,
        });
        if (res.executionMode === 'live_error' || !res.variant?.image) {
          updateTurn({
            timestamp: '生成失败',
            thinkingSteps: initialSteps.map((s) => ({ ...s, status: 'done' })),
            thinkingCollapsed: true,
            text: `同源三视图生成失败：${res.errorMessage || res.notice || '云端接口超时'}，请稍后重试。`,
          });
          return;
        }
        const outUrl = res.variant.image;
        const snap = {
          id: `v-mv-${Date.now()}`,
          version: `v${(task.versions?.length || 0) + 1}.0`,
          stage: 'deepen' as DesignStage,
          title: '同源多视角三视图',
          image: outUrl,
          modelId: routed.pid,
          author: currentUserName,
          timestamp: '刚刚',
          note: effectivePrompt,
        };
        onUpdateTask({ ...task, multiviewImage: outUrl, versions: [snap, ...(task.versions || [])] });
        onAiCallCompleted?.();
        const card: ChatOutputCard = {
          id: `mv-${Date.now()}`,
          title: '同源多视角三视图',
          tag: '三视图',
          imageUrl: outUrl,
          beforeUrl: lockedMasterRef,
          prompt: mvPrompt,
        };
        const liveMv = await requestLiveDialogue(
          `已严格锚定主基准图像素生成同源多视角三视图${res.referenceConditioned ? '（图生图像素一致性锁定）' : ''}，可直接对照原图或点击「AI 识别选中部件」精修单个视角。`,
          `锚定主基准图生成同源多视角三视图`
        );
        const formattedMv = buildGuidedFooter(liveMv.text);
        updateTurn({
          timestamp: '刚刚',
          thinkingSteps: liveMv.steps,
          thinkingCollapsed: true,
          text: formattedMv.text,
          quickActions: formattedMv.quickActions,
          outputs: [card],
        });
        openImageInRightPane(card);
      } else if (intent === 'exploded') {
        const expPrompt = `${consistencyAnchor}；${effectivePrompt}；严格基于参考图中完全相同的文创产品，生成专业工业设计拆分组合图（Exploded View 爆炸结构分解图），清晰展现主体器身、装饰纹样件、开合盖/连接件及底座配件的垂直拆解装配关系，纯白无影棚拍背景，超清商业级渲染${IMAGE_ANTI_UI_SUFFIX}`;
        const res = await api.aiGenerate({
          taskId: task.id,
          modelId: routed.pid,
          modelVersion: routed.modelVersion || undefined,
          prompt: expPrompt,
          styleTag: '拆分组合图',
          referenceImageUrl: lockedMasterRef,
          fallbackImage: task.multiviewImage || lockedMasterRef,
        });
        if (res.executionMode === 'live_error' || !res.variant?.image) {
          updateTurn({
            timestamp: '生成失败',
            thinkingSteps: initialSteps.map((s) => ({ ...s, status: 'done' })),
            thinkingCollapsed: true,
            text: `拆分组合图生成失败：${res.errorMessage || res.notice || '云端接口超时'}，请稍后重试。`,
          });
          return;
        }
        const outUrl = res.variant.image;
        const snap = {
          id: `v-exp-${Date.now()}`,
          version: `v${(task.versions?.length || 0) + 1}.0`,
          stage: 'deepen' as DesignStage,
          title: '产品拆分组合图',
          image: outUrl,
          modelId: routed.pid,
          author: currentUserName,
          timestamp: '刚刚',
          note: effectivePrompt,
        };
        onUpdateTask({
          ...task,
          stage: 'deepen',
          concepts: [res.variant, ...(task.concepts || [])],
          versions: [snap, ...(task.versions || [])],
        });
        onAiCallCompleted?.();
        const card: ChatOutputCard = {
          id: `exp-${Date.now()}`,
          title: '产品拆分组合结构图',
          tag: '拆分组合图',
          imageUrl: outUrl,
          beforeUrl: lockedMasterRef,
          prompt: expPrompt,
        };
        const liveExp = await requestLiveDialogue(
          `已严格锚定主基准图像素生成产品拆分组合图（爆炸装配结构图），各组件工艺层次与装配关系清晰直观，可直接用于评审和发厂打样。`,
          `锚定主基准图生成产品拆分组合图`
        );
        const formattedExp = buildGuidedFooter(liveExp.text);
        updateTurn({
          timestamp: '刚刚',
          thinkingSteps: liveExp.steps,
          thinkingCollapsed: true,
          text: formattedExp.text,
          quickActions: formattedExp.quickActions,
          outputs: [card],
        });
        openImageInRightPane(card);
      } else if (intent === 'packaging') {
        const pkgPrompt = `${consistencyAnchor}；${effectivePrompt}；将参考图中**完全相同的这件文创产品**装入量身定制的博物馆高端特种纸烫金天地盖礼盒与开槽内托中，盒内产品造型、纹样与色泽必须与参考图 100% 一致，礼盒设计延续同一色卡与纹样语言，商业棚拍实拍质感${IMAGE_ANTI_UI_SUFFIX}`;
        const res = await api.aiGenerate({
          taskId: task.id,
          modelId: routed.pid,
          modelVersion: routed.modelVersion || undefined,
          prompt: pkgPrompt,
          styleTag: '包装礼盒',
          referenceImageUrl: lockedMasterRef,
          fallbackImage: task.packagingImage || lockedMasterRef,
        });
        if (res.executionMode === 'live_error' || !res.variant?.image) {
          updateTurn({
            timestamp: '生成失败',
            thinkingSteps: initialSteps.map((s) => ({ ...s, status: 'done' })),
            thinkingCollapsed: true,
            text: `配套包装方案生成失败：${res.errorMessage || res.notice || '云端接口超时'}，请稍后重试。`,
          });
          return;
        }
        const outUrl = res.variant.image;
        const snap = {
          id: `v-pkg-${Date.now()}`,
          version: `v${(task.versions?.length || 0) + 1}.0`,
          stage: 'deepen' as DesignStage,
          title: `包装方案 · ${task.title.slice(0, 10)}`,
          image: outUrl,
          modelId: routed.pid,
          author: currentUserName,
          timestamp: '刚刚',
          note: effectivePrompt,
        };
        onUpdateTask({ ...task, packagingImage: outUrl, versions: [snap, ...(task.versions || [])] });
        onAiCallCompleted?.();
        const card: ChatOutputCard = {
          id: `pkg-${Date.now()}`,
          title: '包装礼盒方案',
          tag: '包装',
          imageUrl: outUrl,
          beforeUrl: lockedMasterRef,
          prompt: pkgPrompt,
        };
        const livePkg = await requestLiveDialogue(
          `已锚定主基准图像素延展配套包装礼盒方案，盒内器物与主方案严格一致，盒面延续同一馆藏色卡与烫金工艺。`,
          `锚定主基准图延展配套包装礼盒方案`
        );
        const formattedPkg = buildGuidedFooter(livePkg.text);
        updateTurn({
          timestamp: '刚刚',
          thinkingSteps: livePkg.steps,
          thinkingCollapsed: true,
          text: formattedPkg.text,
          quickActions: formattedPkg.quickActions,
          outputs: [card],
        });
        openImageInRightPane(card);
      } else if (intent === 'concept') {
        const curatedStudyMain = matchedStudy ? studyImages(matchedStudy, 'main').main : '';
        const isMetaOrShortPrompt =
          effectivePrompt.length < 22 || /全流程|流程|下一步|确认|继续/.test(effectivePrompt);
        const kbHint = importedKnowledgeRef
          ? `；参考已引入的知识库风格与工艺表达（${importedKnowledgeRef.title}：${importedKnowledgeRef.prompt.slice(0, 120)}）`
          : '';
        const conceptVisualPrompt = isMetaOrShortPrompt
          ? `${consistencyAnchor}；基于参考文物原图进行高辨识度博物馆文创衍生产品化设计，品类：${task.category}，具体要求：${effectivePrompt}${kbHint}，暖米白石材展台自然柔光商业棚拍，8K 真实材质细节${IMAGE_ANTI_UI_SUFFIX}`
          : `${consistencyAnchor}；${effectivePrompt}${kbHint}${IMAGE_ANTI_UI_SUFFIX}`;
        const res = await api.aiGenerate({
          taskId: task.id,
          modelId: routed.pid,
          modelVersion: routed.modelVersion || undefined,
          prompt: conceptVisualPrompt,
          styleTag: task.category,
          referenceImageUrl: opts.attached?.url || artifactRefUrl,
          styleRefImageUrl: importedKnowledgeRef?.image || '',
          fallbackImage: curatedStudyMain || masterConcept?.image || task.artifactImage,
        });
        if (res.executionMode === 'live_error' || (!res.variant?.image && hasAnyLiveKey)) {
          updateTurn({
            timestamp: '生成失败',
            thinkingSteps: initialSteps.map((s) => ({ ...s, status: 'done' })),
            thinkingCollapsed: true,
            text: `正式产品方案生成失败：${res.errorMessage || res.notice || '云端接口超时'}，请稍后重试。`,
          });
          return;
        }
        const outUrl =
          res.executionMode === 'live'
            ? res.variant?.image || curatedStudyMain || masterConcept?.image || task.artifactImage
            : curatedStudyMain || res.variant?.image || masterConcept?.image || task.artifactImage;
        const newConcept: ConceptVariant = res.variant
          ? { ...res.variant, image: outUrl, isMaster: true }
          : {
              id: `c-${Date.now()}`,
              title: `方案 · ${effectivePrompt.slice(0, 12)}`,
              image: outUrl,
              modelId: routed.pid,
              prompt: conceptVisualPrompt,
              seed: Math.floor(10000000 + Math.random() * 89999999),
              aspectRatio: '1:1',
              isMaster: true,
              createdAt: '刚刚',
              styleTag: task.category,
            };
        // Automatically lock newly generated concept as Master Reference so subsequent Multiview/Exploded/Packaging match IT!
        setLockedMasterUrl(outUrl);
        const snap = {
          id: `v-gen-${Date.now()}`,
          version: `v${(task.versions?.length || 0) + 1}.0`,
          stage: 'concept' as DesignStage,
          title: newConcept.title,
          image: outUrl,
          modelId: routed.pid,
          author: currentUserName,
          timestamp: '刚刚',
          note: conceptVisualPrompt,
        };
        onUpdateTask({
          ...task,
          stage: 'concept',
          concepts: [newConcept, ...(task.concepts || []).map((c) => ({ ...c, isMaster: false }))],
          versions: [snap, ...(task.versions || [])],
        });
        onAiCallCompleted?.();
        const card: ChatOutputCard = {
          id: `gen-${newConcept.id}`,
          title: activeGuidedStep !== null ? `${task.title.split('·')[0].trim()} · 正式主方案` : newConcept.title,
          tag: '主方案',
          imageUrl: outUrl,
          beforeUrl: task.artifactImage,
          prompt: conceptVisualPrompt,
        };
        const liveGen = await requestLiveDialogue(
          `已严格参考文物原图像素生成正式文创产品主方案并自动锁定为主基准图。满意后可直接点画布上方「同源三视图 / 拆分组合图 / 配套包装」或「一键套图」继续深化，不满意则点「AI 识别选中部件」精准局改。`,
          `基于文物原图像素生成正式概念主方案`
        );
        const formattedGen = buildGuidedFooter(liveGen.text);
        updateTurn({
          timestamp: '刚刚',
          thinkingSteps: liveGen.steps,
          thinkingCollapsed: true,
          text: formattedGen.text,
          quickActions: formattedGen.quickActions,
          outputs: [card],
        });
        openImageInRightPane(card);
      } else if (intent === 'review') {
        onUpdateTask({ ...task, stage: 'archive' });
        const fallbackRev = [
          `已自动汇总「${task.title}」本轮核心图稿（文物原型、轮廓线稿、概念主方案、同源三视图、配套包装礼盒）以及锁定色卡（${task.consistency.colorPalette.map((c) => c.name).join('、') || '原器主色'}）。`,
          '你可以直接点下方按钮登记公司初审/二审/博物馆意见，或一键导出 A4 打印版送审资料包。',
        ].join('\n');
        const liveRev = await requestLiveDialogue(
          fallbackRev,
          '进入第 5 步「审核定稿与送审资料包」，请对本项目当前的器型、纹样还原度、釉色一致性与包装配套给出送审前核心自检意见（3条精炼要点）'
        );
        const formattedRev = buildGuidedFooter(liveRev.text);
        updateTurn({
          timestamp: '刚刚',
          thinkingSteps: liveRev.steps,
          thinkingCollapsed: true,
          text: formattedRev.text,
          quickActions: [
            { label: '打开批注与送审', action: 'open_revisions' },
            { label: '导出 A4 送审包', action: 'export_review_pkg' },
            ...(formattedRev.quickActions || []),
          ],
        });
      } else if (intent === 'proofing') {
        openSpecialTab('proofing');
        onUpdateTask({ ...task, stage: 'archive' });
        setGuidedStep(null);
        const fallbackProof =
          activeGuidedStep !== null
            ? '【第 6/6 步 · 打样工艺单与整包交付】全流程 6 步已全部走通！右侧已自动打开《打样工艺说明单（Tech Pack）》并带入本项目定稿版本、尺寸公差、材质工艺与潘通对色表。请在右侧勾选「5 项人工确认技术要求清单」后导出 A4 打样单。'
            : '已在右侧打开《打样工艺说明单（Tech Pack）》，支持 AI 辅助生成打样说明、人工核对 5 项技术要求清单、关联首样/二样实物照片对照及导出 A4 打样单。';
        const liveProof = await requestLiveDialogue(
          fallbackProof,
          '进入第 6 步「发厂打样工艺说明单（Tech Pack）」，右侧已打开打样单，请针对本项目材质、尺寸公差、潘通对色及首样验收给出关键防坑提醒'
        );
        updateTurn({
          timestamp: '刚刚',
          thinkingSteps: liveProof.steps,
          thinkingCollapsed: true,
          text: liveProof.text,
          quickActions: [
            { label: '打包全套交付件 (ZIP)', action: 'export_zip', primary: true },
            { label: '导出 300DPI 分层 PSD', action: 'export_psd' },
            { label: '沉淀至设计知识库', action: 'archive_knowledge' },
          ],
        });
      } else {
        let replyText = aiAgentReply || '';
        let realThinkingSteps =
          aiAgentThoughts.length > 0
            ? aiAgentThoughts.map((label, i) => ({ id: `ot-${i}`, label, status: 'done' as const }))
            : initialSteps.map((s) => ({ ...s, status: 'done' as const }));
        if (!replyText) {
          try {
            const chatProviderId = liveKeyProvider?.id || routed.pid;
            const safeChatVersion =
              routed.modelVersion && !/image|dall/i.test(routed.modelVersion)
                ? routed.modelVersion
                : chatProviderId === 'chatgpt'
                  ? 'gpt-6.3-astra'
                  : liveKeyProvider?.apiConfig?.modelVersion || undefined;
            const res = await api.aiChat({
              taskId: task.id,
              taskTitle: task.title,
              museum: task.museum,
              artifactName: task.artifactName,
              dynasty: task.dynasty,
              category: task.category,
              modelId: chatProviderId,
              modelVersion: safeChatVersion,
              messages: [...recentChatHistory, { role: 'user', content: text }],
            });
            replyText = res.reply;
            if (res.reasoning) {
              realThinkingSteps = res.reasoning
                .split(/\n+/)
                .map((l) => l.trim())
                .filter(Boolean)
                .slice(0, 6)
                .map((l, idx) => ({ id: `rc-${idx}`, label: l, status: 'done' as const }));
            }
          } catch (err) {
            replyText =
              liveKeyProvider
                ? `云端模型调用失败：${err instanceof Error ? err.message : '网络或接口异常'}，请检查模型 Key 与接口配置。`
                : `结合「${task.artifactName}」器物特征，建议保持主色卡（${task.consistency.colorPalette.map((c) => c.name).join('、') || '原器主色'}）与核心纹样比例不变；如需直接改图，点击「AI 识别选中部件」或「框选局改」即可执行。`;
          }
        }
        onAiCallCompleted?.();
        const formattedChat = buildGuidedFooter(replyText);
        updateTurn({
          timestamp: '刚刚',
          thinkingSteps: realThinkingSteps,
          thinkingCollapsed: true,
          text: formattedChat.text,
          quickActions: formattedChat.quickActions,
        });
      }
    } catch (err) {
      updateTurn({
        timestamp: '执行失败',
        thinkingSteps: initialSteps.map((s) => ({ ...s, status: 'done' })),
        text: err instanceof Error ? err.message : '调用失败，请检查模型 Key 配置或稍后重试。',
      });
    } finally {
      setIsThinking(false);
    }
  };

  const handleSendFromComposer = () => {
    const text = composerText.trim();
    if (!text) return;
    setComposerText('');
    if (reviewOnlyMode) {
      const targetLayer = activeTab?.kind === 'image' ? activeTab.layers.find((l) => l.id === selectedLayerId) : null;
      addSupervisorReviewNote(text, targetLayer?.name);
      return;
    }
    const attached = attachedImage;
    setAttachedImage(null);
    void executeDesignPrompt({ prompt: text, attached });
  };

  const handleSubmitInlineLayerEdit = () => {
    const text = inlineComment.trim();
    if (!text || !activeTab) return;
    const targetLayer = activeTab.layers.find((l) => l.id === selectedLayerId) || null;
    const effectivePartName = selectedPartName || targetLayer?.name || '';
    if (reviewOnlyMode) {
      const regionLabel =
        effectivePartName ||
        (selectionRect ? `框选区(${Math.round(selectionRect.x)}%,${Math.round(selectionRect.y)}%)` : undefined);
      addSupervisorReviewNote(text, regionLabel);
      setInlineComment('');
      setInlineKeepText('');
      setSelectionRect(null);
      setSelectedPartName('');
      setSelectMode(false);
      return;
    }
    const keepSuffix = inlineKeepText.trim() ? `（保持不变：${inlineKeepText.trim()}）` : '';
    setInlineKeepText('');
    void executeDesignPrompt({
      prompt: `${text}${keepSuffix}`,
      explicitIntent: 'inpaint',
      targetImageUrl: activeTab.imageUrl,
      targetLayer,
      targetPartName: effectivePartName || undefined,
      region: selectionRect,
    });
  };

  // ==================== REAL MULTI-LAYER PSD EXPORT ====================
  const handleDownloadRealLayeredPsd = async () => {
    if (!activeTab || activeTab.kind !== 'image') return;
    setExportingPsd(true);
    try {
      let layersToExport = activeTab.layers;
      if (layersToExport.length === 0) {
        const dec = await decomposeImageIntoRealLayers(activeTab.imageUrl, {
          isLineart: activeTab.isLineart,
          maxDim: 1024,
        });
        layersToExport = dec.layers;
      }
      const { buffer, layerCount } = await buildPsdFromRealLayers({
        layers: layersToExport,
        projectTitle: task.title,
        task,
        sizePx: 1536,
        dpi: 300,
      });
      const safeName = `${task.code}_${activeTab.title}_真实分层.psd`.replace(/[\\/:*?"<>|]/g, '_');
      triggerBlobDownload(new Blob([buffer], { type: 'application/octet-stream' }), safeName);
      onNotify(`已导出真实 ${layerCount} 个独立透明图层的 PSD：${safeName}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'PSD 导出失败');
    } finally {
      setExportingPsd(false);
    }
  };

  const handleExportProjectZip = async () => {
    setExportingZip(true);
    try {
      const files: { name: string; data: Uint8Array }[] = [];
      let idx = 1;
      for (const item of projectGallery.slice(0, 6)) {
        try {
          const bytes = await fetchImageAsBytes(item.imageUrl);
          if (bytes) {
            files.push({
              name: `01_高清图稿/${String(idx).padStart(2, '0')}_${item.tag}_${item.title.replace(/[\\/:*?"<>|]/g, '_')}.png`,
              data: bytes,
            });
          }
          const dec = await decomposeImageIntoRealLayers(item.imageUrl, {
            isLineart: item.isLineart,
            maxDim: 1024,
          });
          const { buffer } =
            dec.layers.length > 0
              ? await buildPsdFromRealLayers({
                  layers: dec.layers,
                  projectTitle: task.title,
                  task,
                  sizePx: 1536,
                  dpi: 300,
                })
              : await buildSingleImagePsdBuffer({
                  imageSrc: item.imageUrl,
                  layerTitle: item.title,
                  projectTitle: task.title,
                  task,
                  sizePx: 1536,
                  isLineart: item.isLineart,
                });
          files.push({
            name: `02_真实分层PSD/${String(idx).padStart(2, '0')}_${item.tag}_${item.title.replace(/[\\/:*?"<>|]/g, '_')}.psd`,
            data: new Uint8Array(buffer),
          });
          idx++;
        } catch {
          // skip unloadable
        }
      }
      const zip = buildZipBlob(files);
      triggerBlobDownload(zip, `${task.code}_全套独立真分层交付件.zip`);
      onNotify(`已打包 ${files.length} 个独立真实分层交付文件`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '打包失败');
    } finally {
      setExportingZip(false);
    }
  };

  const handleUploadLocalImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (reviewOnlyMode) {
      e.target.value = '';
      onNotify('当前为审阅防误改模式，已阻止上传覆盖项目素材；如需亲自修改请先点顶部「切换编辑」');
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      let finalUrl = dataUrl;
      try {
        const up = await api.uploadDataUrl(dataUrl, 'ref');
        finalUrl = up.url;
      } catch {
        // local dataUrl fallback
      }
      const label = file.name.replace(/\.[^.]+$/, '');
      setAttachedImage({ url: finalUrl, label });
      openImageInRightPane({
        id: `up-${Date.now()}`,
        title: label,
        tag: '文物原图',
        imageUrl: finalUrl,
      });
      setTurns((prev) => [
        ...prev,
        {
          id: `up-guide-${Date.now()}`,
          role: 'assistant',
          timestamp: '刚刚',
          text: `已导入文物参考图「${label}」并在右侧完成实心物体分层。按文创设计流程，你可以直接选择下一步：`,
          quickActions: [
            { label: '① 查知识库同类文物参考', action: 'knowledge' },
            { label: '② 提取轮廓与纹样线稿（FR-08）', action: 'lineart' },
            { label: '③ 生成文创概念方案', action: 'concept' },
            { label: '④ 填写打样工艺单与样品反馈', action: 'proofing' },
          ],
        },
      ]);
      onNotify(`已导入「${label}」，可按左侧引导进入下一步`);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleAddRevisionNote = () => {
    if (!newRevContent.trim()) return;
    const note: RevisionNote = {
      id: `rev-${Date.now()}`,
      source: newRevRole,
      reviewStage: newRevRole,
      author: newRevAuthor.trim() || currentUserName,
      versionRef: `v${(task.versions?.length || 0) + 1}.0`,
      boundAssetTitle: activeTab?.kind === 'image' ? activeTab.title : undefined,
      boundRegion: selectionRect
        ? `${Math.round(selectionRect.x)}%,${Math.round(selectionRect.y)}%`
        : undefined,
      content: newRevContent.trim(),
      resolved: false,
      createdAt: '刚刚',
    };
    onUpdateTask({ ...task, revisionNotes: [note, ...(task.revisionNotes || [])] });
    setNewRevContent('');
    onNotify(`已登记「${newRevRole}」修改意见并绑定当前图稿`);
  };

  const handleDrawerHandoff = (target: HandoffTarget, asset: ProjectAssetItem) => {
    setShowContextDrawer(false);
    if (target === 'video') {
      openSpecialTab('video');
      return;
    }
    openImageInRightPane({
      id: asset.id,
      title: asset.label,
      tag: asset.tag,
      imageUrl: asset.url,
      isLineart: asset.isLineart,
    });
    if (target === 'inpaint') {
      setSelectMode(true);
    }
  };

  const handleSaveToKnowledge = () => {
    const targetImg = activeTab?.kind === 'image' ? activeTab.imageUrl : masterConcept?.image || task.artifactImage;
    onArchiveToKnowledge({
      id: `ka-${Date.now()}`,
      type: 'case',
      title: `${task.title} · ${activeTab?.title || '定稿成果'}`,
      museum: task.museum,
      dynasty: task.dynasty,
      category: task.category,
      image: targetImg,
      prompt: activeTab?.prompt || masterConcept?.prompt || task.brief,
      designPhilosophy: `${task.artifactName} — ${task.constraints || '文创衍生设计'}`,
      modelId: selectedModelId,
      author: currentUserName,
      department: '设计部',
      scope: knowledgePermission,
      tags: [task.dynasty, task.category, '真实分层'].filter(Boolean),
      reuseCount: 0,
      createdAt: new Date().toISOString().slice(0, 10),
    });
    setShowArchiveKnowledgeModal(false);
    onNotify('已沉淀至企业设计知识库');
  };

  const hasRightPane = tabs.length > 0;
  const selectedLayerObj = useMemo(
    () => activeTab?.layers.find((l) => l.id === selectedLayerId) || null,
    [activeTab, selectedLayerId]
  );

  // ==================== RENDER ====================
  return (
    <div className="h-[100dvh] max-h-[100dvh] flex flex-col bg-[#FFFFFF] text-[#171717] overflow-hidden select-none">
      {/* ==================== TOP SLIM STUDIO HEADER ==================== */}
      <header className="h-12 shrink-0 px-3.5 bg-[#FFFFFF] border-b border-black/[0.07] flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-2 min-w-0 shrink">
          <button
            type="button"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1 text-[12px] text-[#6B7280] hover:text-[#171717] px-2 py-1 rounded-lg hover:bg-black/[0.04] transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            项目列表
          </button>
          <span className="text-black/[0.15] shrink-0">/</span>
          <div className="flex items-center gap-1.5 min-w-0">
            {task.artifactImage && (
              <img
                src={task.artifactImage}
                alt={task.artifactName}
                className="w-5 h-5 rounded object-cover border border-black/[0.08] shrink-0"
              />
            )}
            <span className="text-[12.5px] font-semibold text-[#171717] truncate max-w-[180px] xl:max-w-[260px]">
              {task.title}
            </span>
            <span className="hidden 2xl:inline text-[11px] text-[#9CA3AF] truncate max-w-[140px]">
              {task.museum}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0 whitespace-nowrap">
          {isQuickMode && (
            <button
              type="button"
              onClick={() => setShowQuickArchiveModal(true)}
              className="inline-flex items-center gap-1 text-[11.5px] font-medium px-2.5 py-1.5 rounded-lg bg-[#171717] text-white hover:bg-[#2F2F2F] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Archive className="w-3.5 h-3.5" />
              归档至项目
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowFeatureDrawer(true)}
            className="inline-flex items-center gap-1 text-[11.5px] text-[#4B5563] hover:text-[#171717] hover:bg-black/[0.04] px-2 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            特征档案
          </button>
          <button
            type="button"
            onClick={() => openSpecialTab('proofing')}
            className="inline-flex items-center gap-1 text-[11.5px] text-[#4B5563] hover:text-[#171717] hover:bg-black/[0.04] px-2 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            打样与样品
            {(task.sampleRecords?.length || 0) > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-medium bg-[#F4F4F5] text-[#171717]">
                {task.sampleRecords?.length}
              </span>
            )}
          </button>
          {isReviewingOthersProject && (
            <button
              type="button"
              onClick={() => {
                const next = !reviewOnlyMode;
                setReviewOnlyMode(next);
                onNotify(
                  next
                    ? '已切回「审阅批注模式」：点击画布/输入建议均只记批注，不会误改设计师原图'
                    : '已切至「接管编辑模式」：修改前系统会自动留存历史快照，随时可一键回滚'
                );
              }}
              title={
                reviewOnlyMode
                  ? '当前为只读审阅防误改模式，点击可切换为直接编辑'
                  : '当前可直接编辑设计师项目，点击切回防误改审阅模式'
              }
              className={`inline-flex items-center gap-1 text-[11.5px] font-medium px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                reviewOnlyMode
                  ? 'bg-[#FEF3C7] text-[#B45309] border-[#F59E0B]/35 hover:bg-[#FDE68A]'
                  : 'bg-[#E9F3F1] text-[#135B56] border-[#135B56]/30 hover:bg-[#DCECE9]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {reviewOnlyMode ? '审阅防误改 · 切换编辑' : '接管编辑中 · 回审阅'}
            </button>
          )}
          {!isQuickMode && (
            <button
              type="button"
              onClick={() => {
                setShowSnapshotsDrawer(true);
                void loadTaskSnapshots();
              }}
              title="查看每次保存的自动快照，误改可 1 秒回滚"
              className="inline-flex items-center gap-1 text-[11.5px] text-[#4B5563] hover:text-[#171717] hover:bg-black/[0.04] px-2 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              历史回滚
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowRevisionsDrawer(true)}
            className="inline-flex items-center gap-1 text-[11.5px] text-[#4B5563] hover:text-[#171717] hover:bg-black/[0.04] px-2 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            批注与送审
            {openRevisions.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-medium bg-[#EFF6FF] text-[#2563EB]">
                {openRevisions.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowKnowledgeDrawer(true)}
            className="inline-flex items-center gap-1 text-[11.5px] text-[#4B5563] hover:text-[#135B56] hover:bg-[#E9F3F1]/70 px-2 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5" />
            引入知识库
          </button>
          <button
            type="button"
            onClick={() => setShowContextDrawer(true)}
            className="inline-flex items-center gap-1 text-[11.5px] text-[#4B5563] hover:text-[#171717] hover:bg-black/[0.04] px-2 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Archive className="w-3.5 h-3.5" />
            素材池
          </button>
          <button
            type="button"
            disabled={exportingZip}
            onClick={handleExportProjectZip}
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#171717] bg-[#F3F4F6] hover:bg-[#E5E7EB] px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {exportingZip ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            打包交付件
          </button>
        </div>
      </header>

      {/* ==================== MAIN SPLIT WORKSPACE ==================== */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* ==================== LEFT: CODEX CONVERSATION PANE ==================== */}
        <section
          className={`flex flex-col bg-[#FFFFFF] min-h-0 transition-all duration-200 ${
            hasRightPane
              ? 'w-[410px] xl:w-[450px] shrink-0 border-r border-black/[0.07]'
              : 'flex-1 min-w-0'
          }`}
        >
          {/* Unresolved Supervisor / Museum Review Feedback Banner */}
          {/* Supervisor Review-Only Protection Banner */}
          {reviewOnlyMode && (
            <div className="px-4 py-2 bg-[#FEF3C7] border-b border-[#F59E0B]/30 flex items-center justify-between gap-2 text-[11.5px]">
              <div className="flex items-center gap-1.5 text-[#92400E] font-medium truncate">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#D97706]" />
                <span className="truncate">
                  审阅防误改已锁定：原图只读，画布点选或输入仅发修改意见
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReviewOnlyMode(false);
                  onNotify('已切换为「接管编辑」模式，改稿前系统仍会自动备份快照');
                }}
                className="px-2 py-0.5 rounded-md bg-white hover:bg-[#FFFBEB] text-[#92400E] border border-[#F59E0B]/40 text-[11px] font-medium shrink-0 cursor-pointer"
              >
                切为编辑
              </button>
            </div>
          )}

          {openRevisions.length > 0 && (
            <div className="px-4 py-2 bg-[#FFFBEB] border-b border-[#F59E0B]/25 flex items-center justify-between gap-2 text-[11.5px]">
              <div className="flex items-center gap-1.5 text-[#B45309] font-medium truncate">
                <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  有 {openRevisions.length} 条审阅修改意见待处理（最新：{openRevisions[0].author || '主管'}）
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowRevisionsDrawer(true)}
                className="px-2 py-0.5 rounded-md bg-[#F59E0B] hover:bg-[#D97706] text-white text-[11px] font-medium shrink-0 cursor-pointer"
              >
                查看并改稿
              </button>
            </div>
          )}

          {/* Full-width scroll container so scrollbar ALWAYS sits neatly on the right edge, NEVER dangling mid-page! */}
          <div
            ref={chatScrollRef}
            className="flex-1 min-h-0 overflow-y-auto select-text"
          >
            <div
              className={`w-full mx-auto py-6 space-y-6 ${
                hasRightPane ? 'px-5' : 'max-w-[920px] px-8'
              }`}
            >
              {turns.map((turn) => (
                <div key={turn.id} className="space-y-2.5">
                  {turn.role === 'user' ? (
                    /* USER MESSAGE: Clean light-gray rounded bubble aligned right, Codex style */
                    <div className="flex flex-col items-end gap-1.5">
                      {turn.targetBadge && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2563EB] bg-[#EFF6FF] px-2.5 py-0.5 rounded-full">
                          <SquareDashedMousePointer className="w-3 h-3" />
                          {turn.targetBadge}
                        </span>
                      )}
                      <div className="max-w-[88%] rounded-2xl bg-[#F4F4F5] text-[#171717] px-4 py-2.5 text-[13.5px] leading-relaxed">
                        {turn.attachedImage && (
                          <div className="mb-2 flex items-center gap-2 bg-white/90 border border-black/[0.06] rounded-xl p-1.5 pr-2.5 w-fit">
                            <img
                              src={turn.attachedImage.url}
                              alt={turn.attachedImage.label}
                              className="w-7 h-7 rounded-lg object-cover"
                            />
                            <span className="text-[11px] text-[#4B5563] max-w-[160px] truncate">
                              {turn.attachedImage.label}
                            </span>
                          </div>
                        )}
                        <div className="whitespace-pre-wrap">{turn.text}</div>
                      </div>
                    </div>
                  ) : (
                    /* ASSISTANT TURN: Ultra-clean borderless Codex flow */
                    <div className="space-y-3">
                      {/* Minimalist Thinking Collapsible Row */}
                      {turn.thinkingSteps && turn.thinkingSteps.length > 0 && (
                        <div>
                          <button
                            type="button"
                            onClick={() =>
                              setTurns((prev) =>
                                prev.map((t) =>
                                  t.id === turn.id
                                    ? { ...t, thinkingCollapsed: !t.thinkingCollapsed }
                                    : t
                                )
                              )
                            }
                            className="inline-flex items-center gap-1.5 text-[12px] text-[#6B7280] hover:text-[#171717] transition-colors cursor-pointer"
                          >
                            {turn.thinkingSteps.some((s) => s.status === 'running') ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2563EB]" />
                            ) : (
                              <span className="w-1.5 h-1.5 rounded-full bg-[#9CA3AF]" />
                            )}
                            <span>
                              {turn.thinkingSteps.some((s) => s.status === 'running')
                                ? '正在思考与处理'
                                : `已完成思考（${turn.thinkingSteps.length} 步）`}
                            </span>
                            {turn.thinkingCollapsed ? (
                              <ChevronRight className="w-3.5 h-3.5 text-[#9CA3AF]" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-[#9CA3AF]" />
                            )}
                          </button>

                          {!turn.thinkingCollapsed && (
                            <div className="mt-2 ml-1.5 pl-3 border-l border-black/[0.09] space-y-1.5">
                              {turn.thinkingSteps.map((st) => (
                                <div
                                  key={st.id}
                                  className="flex items-start gap-2 text-[12px] text-[#6B7280] leading-relaxed"
                                >
                                  {st.status === 'running' ? (
                                    <Loader2 className="w-3 h-3 mt-1 shrink-0 animate-spin text-[#2563EB]" />
                                  ) : (
                                    <Check className="w-3 h-3 mt-1 shrink-0 text-[#9CA3AF]" />
                                  )}
                                  <span>{st.label}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Crisp Typography Body */}
                      {turn.text && (
                        <div className="text-[13.5px] leading-[1.7] text-[#262626]">
                          {renderRichText(turn.text)}
                        </div>
                      )}

                      {/* Proactive Post-Upload / Next-Step Action Chips */}
                      {turn.quickActions && turn.quickActions.length > 0 && (() => {
                        const EDIT_ONLY_ACTIONS = new Set([
                          'dispatch_prompt_generate',
                          'workflow_start',
                          'workflow_next',
                          'lineart',
                          'concept',
                        ]);
                        const visibleActions = reviewOnlyMode
                          ? turn.quickActions.filter((qa) => !EDIT_ONLY_ACTIONS.has(qa.action))
                          : turn.quickActions;
                        if (visibleActions.length === 0) return null;
                        return (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {visibleActions.map((qa) => (
                            <button
                              key={qa.label}
                              type="button"
                              onClick={() => {
                                if (qa.action === 'knowledge') {
                                  onJumpToKnowledge();
                                } else if (qa.action === 'dispatch_prompt_generate') {
                                  const dispatchPrompt =
                                    masterConcept?.prompt ||
                                    `${task.artifactName}灵感${task.category}文创设计，${task.brief}`;
                                  void executeDesignPrompt({
                                    prompt: dispatchPrompt,
                                    explicitIntent: 'concept',
                                  });
                                } else if (qa.action === 'workflow_start') {
                                  void executeDesignPrompt({
                                    prompt: '开启 6 步文创设计全流程（从第 1 步轮廓线稿提取开始，每步确认后再推进）',
                                    explicitIntent: 'lineart',
                                    guidedStepIdx: 0,
                                  });
                                } else if (qa.action === 'workflow_next') {
                                  void executeDesignPrompt({ prompt: '可以，进入下一步' });
                                } else if (qa.action === 'open_revisions') {
                                  setShowRevisionsDrawer(true);
                                } else if (qa.action === 'export_review_pkg') {
                                  handleExportReviewPackage();
                                } else if (qa.action === 'export_psd') {
                                  void handleDownloadRealLayeredPsd();
                                } else if (qa.action === 'export_zip') {
                                  void handleExportProjectZip();
                                } else if (qa.action === 'archive_knowledge') {
                                  setShowArchiveKnowledgeModal(true);
                                } else if (qa.action === 'lineart') {
                                  void executeDesignPrompt({
                                    prompt: '由当前文物图提取轮廓与纹样生成干净线稿',
                                    explicitIntent: 'lineart',
                                  });
                                } else if (qa.action === 'concept') {
                                  void executeDesignPrompt({
                                    prompt: `结合「${task.artifactName}」与已上传文物图，生成文创产品概念方案`,
                                    explicitIntent: 'concept',
                                  });
                                } else if (qa.action === 'proofing') {
                                  openSpecialTab('proofing');
                                }
                              }}
                              className={`px-2.5 py-1.5 rounded-xl text-[12px] font-medium border transition-colors cursor-pointer ${
                                qa.primary
                                  ? 'bg-[#171717] hover:bg-[#262626] text-white border-[#171717]'
                                  : 'bg-[#F4F4F5] hover:bg-[#EFF6FF] hover:text-[#2563EB] text-[#171717] border-black/[0.06]'
                              }`}
                            >
                              {qa.label}
                            </button>
                          ))}
                        </div>
                        );
                      })()}

                      {/* Compact Refined Image Output Strip (matching Codex thumbnail aesthetics!) */}
                      {turn.outputs && turn.outputs.length > 0 && (
                        <div className="space-y-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              setTurns((prev) =>
                                prev.map((t) =>
                                  t.id === turn.id
                                    ? { ...t, outputsCollapsed: !t.outputsCollapsed }
                                    : t
                                )
                              )
                            }
                            className="inline-flex items-center gap-1.5 text-[12px] text-[#6B7280] hover:text-[#171717] transition-colors cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5 text-[#9CA3AF]" />
                            <span>已关联 {turn.outputs.length} 张分层图稿</span>
                            {turn.outputsCollapsed ? (
                              <ChevronRight className="w-3.5 h-3.5 text-[#9CA3AF]" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-[#9CA3AF]" />
                            )}
                          </button>

                          {!turn.outputsCollapsed && (
                            <div
                              className={`grid gap-2.5 ${
                                hasRightPane
                                  ? turn.outputs.length === 1
                                    ? 'grid-cols-1 max-w-[260px]'
                                    : 'grid-cols-2'
                                  : turn.outputs.length === 1
                                    ? 'grid-cols-1 max-w-[300px]'
                                    : 'grid-cols-3 sm:grid-cols-4'
                              }`}
                            >
                              {turn.outputs.map((card) => {
                                const isActiveInRight =
                                  activeTab?.kind === 'image' && activeTab.imageUrl === card.imageUrl;
                                return (
                                  <button
                                    key={card.id}
                                    type="button"
                                    onClick={() => openImageInRightPane(card)}
                                    className={`group text-left rounded-xl overflow-hidden bg-white border transition-all cursor-pointer ${
                                      isActiveInRight
                                        ? 'border-[#2563EB] ring-2 ring-[#2563EB]/15'
                                        : 'border-black/[0.08] hover:border-black/[0.2] hover:shadow-[0_4px_14px_rgba(0,0,0,0.06)]'
                                    }`}
                                  >
                                    <div className="aspect-[4/3] bg-[#F7F7F8] overflow-hidden relative">
                                      <img
                                        src={card.imageUrl}
                                        alt={card.title}
                                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                                      />
                                    </div>
                                    <div className="px-2.5 py-2 flex items-center justify-between gap-1.5">
                                      <span className="text-[11.5px] font-medium text-[#171717] truncate">
                                        {card.title}
                                      </span>
                                      <span className="text-[10px] text-[#9CA3AF] shrink-0">
                                        {card.tag}
                                      </span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {turn.modelUsed && (
                        <div className="text-[11px] text-[#9CA3AF]">{turn.modelUsed}</div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* ==================== ULTRA-CLEAN CODEX COMPOSER ==================== */}
          <div className="shrink-0 bg-white pt-1.5 pb-3">
            <div className={`w-full mx-auto ${hasRightPane ? 'px-4' : 'max-w-[920px] px-8'}`}>
              <div className="relative rounded-2xl border border-black/[0.11] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.03)] focus-within:border-black/[0.24] transition-colors">
                {attachedImage && (
                  <div className="px-3.5 pt-3 flex items-center gap-2">
                    <div className="inline-flex items-center gap-2 bg-[#F4F4F5] rounded-xl p-1 pr-2">
                      <img
                        src={attachedImage.url}
                        alt={attachedImage.label}
                        className="w-7 h-7 rounded-lg object-cover"
                      />
                      <span className="text-[11.5px] text-[#374151] max-w-[180px] truncate">
                        {attachedImage.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAttachedImage(null)}
                        className="text-[#9CA3AF] hover:text-[#171717] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {/* Imported FR-05 Knowledge Asset Reference Card (Structured instead of dumping raw text into composer!) */}
                {importedKnowledgeRef && (
                  <div className="px-3.5 py-2 border-b border-black/[0.06] bg-[#F7FAF9] flex items-start justify-between gap-2 text-[11px]">
                    <div className="flex items-start gap-2 min-w-0">
                      {importedKnowledgeRef.image && (
                        <img
                          src={importedKnowledgeRef.image}
                          alt={importedKnowledgeRef.title}
                          className="w-9 h-9 rounded-lg object-cover border border-black/[0.08] shrink-0 mt-0.5"
                        />
                      )}
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-semibold text-[#135B56] truncate">
                          已引入知识库：{importedKnowledgeRef.title}
                        </div>
                        {importedKnowledgeRef.prompt && (
                          <div className="text-[#525252] line-clamp-1">
                            {importedKnowledgeRef.prompt}
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 pt-0.5 flex-wrap">
                          <button
                            type="button"
                            disabled={isThinking}
                            onClick={() => {
                              const p = importedKnowledgeRef.prompt
                                ? `结合当前项目「${task.title}」文物元素，参考引入的知识库成品与工艺提示词生成新方案：${importedKnowledgeRef.prompt}`
                                : `参考已引入的知识库成品「${importedKnowledgeRef.title}」工艺风格，为当前项目「${task.title}」生成新文创方案`;
                              const img = importedKnowledgeRef.image
                                ? { url: importedKnowledgeRef.image, label: `知识库 · ${importedKnowledgeRef.title}` }
                                : attachedImage;
                              setImportedKnowledgeRef(null);
                              setAttachedImage(null);
                              void executeDesignPrompt({ prompt: p, explicitIntent: 'concept', attached: img });
                            }}
                            className="px-2 py-0.5 rounded-md bg-[#135B56] hover:bg-[#0B4A47] text-white text-[10.5px] font-medium cursor-pointer disabled:opacity-50"
                          >
                            融合本项目出图
                          </button>
                          {importedKnowledgeRef.prompt && (
                            <button
                              type="button"
                              onClick={() => {
                                setComposerText(importedKnowledgeRef.prompt);
                                setImportedKnowledgeRef(null);
                              }}
                              className="px-2 py-0.5 rounded-md bg-white border border-black/[0.08] hover:border-[#135B56]/40 text-[#374151] text-[10.5px] font-medium cursor-pointer"
                            >
                              填入输入框改写
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setImportedKnowledgeRef(null)}
                      className="p-0.5 text-[#9CA3AF] hover:text-[#171717] cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Subtle Guided Workflow Status Bar (ONLY visible while running 6-step pipeline!) */}
                {workflowStepIndex !== null && GUIDED_WORKFLOW_STEPS[workflowStepIndex] && (
                  <div className="px-3.5 py-2 border-b border-black/[0.06] bg-[#F8FAFC] rounded-t-[20px] flex items-center justify-between gap-2 text-[11.5px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB] shrink-0" />
                      <span className="font-semibold text-[#171717] shrink-0">
                        全流程 {workflowStepIndex + 1}/6
                      </span>
                      <span className="text-[#6B7280] truncate">
                        {GUIDED_WORKFLOW_STEPS[workflowStepIndex].shortTitle} · 待你确认
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {workflowStepIndex + 1 < GUIDED_WORKFLOW_STEPS.length && (
                        <button
                          type="button"
                          disabled={isThinking}
                          onClick={() => void executeDesignPrompt({ prompt: '可以，进入下一步' })}
                          className="px-2 py-0.5 rounded-lg bg-[#171717] hover:bg-[#262626] text-white text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50"
                        >
                          下一步 →
                        </button>
                      )}
                      <button
                        type="button"
                        title="暂停全流程引导"
                        onClick={() => setGuidedStep(null)}
                        className="p-0.5 text-[#9CA3AF] hover:text-[#171717] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                <textarea
                  rows={2}
                  value={composerText}
                  onChange={(e) => setComposerText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendFromComposer();
                    }
                  }}
                  placeholder={
                    reviewOnlyMode
                      ? '当前为审阅防误改模式：输入修改意见发给设计师（不会改动原图），或直接点击画布图层定点批注...'
                      : workflowStepIndex !== null && workflowStepIndex + 1 < GUIDED_WORKFLOW_STEPS.length
                        ? `满意请直接说「可以 / 没问题 / 下一步」进入「${GUIDED_WORKFLOW_STEPS[workflowStepIndex + 1].shortTitle}」，或输入修改意见...`
                        : '输入「走全流程」按 6 步逐步确认，或直接描述你的设计修改要求...'
                  }
                  className="w-full px-4 pt-3 pb-1.5 text-[13.5px] text-[#171717] placeholder:text-[#9CA3AF] bg-transparent outline-none resize-none leading-relaxed"
                />

                <div className="px-2.5 pb-2.5 pt-1 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 min-w-0">
                    {/* Clean "+" Popover Menu (Zero cluttered pills above composer!) */}
                    <div ref={plusMenuRef} className="relative">
                      <button
                        type="button"
                        title={reviewOnlyMode ? '审阅防误改模式下已锁定生图菜单' : '设计动作与专业工坊'}
                        onClick={() => {
                          if (reviewOnlyMode) {
                            onNotify('当前为审阅防误改模式，仅支持批注提意见；如需调用 AI 生图请先点顶部「切换编辑」');
                            return;
                          }
                          setShowPlusMenu((v) => !v);
                        }}
                        className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                          reviewOnlyMode
                            ? 'text-[#D1D5DB] cursor-not-allowed'
                            : showPlusMenu
                              ? 'bg-[#171717] text-white'
                              : 'text-[#6B7280] hover:text-[#171717] hover:bg-black/[0.05]'
                        }`}
                      >
                        <Plus className="w-4 h-4" />
                      </button>

                      {showPlusMenu && (
                        <div className="absolute left-0 bottom-10 z-50 w-[236px] rounded-2xl bg-white border border-black/[0.09] shadow-[0_12px_36px_rgba(0,0,0,0.12)] p-1.5 space-y-0.5">
                          <div className="px-2.5 py-1 text-[10.5px] font-medium text-[#9CA3AF]">
                            快捷设计流程
                          </div>
                          {[
                            {
                              label: '开启 6 步全流程（逐步确认）',
                              icon: <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" />,
                              run: () =>
                                void executeDesignPrompt({
                                  prompt: '开启 6 步文创设计全流程（从第 1 步轮廓线稿提取开始，每步确认后再推进）',
                                  explicitIntent: 'lineart',
                                  guidedStepIdx: 0,
                                }),
                            },
                            {
                              label: '提取透明轮廓线稿',
                              icon: <Pencil className="w-3.5 h-3.5" />,
                              run: () =>
                                void executeDesignPrompt({
                                  prompt: '提取当前图稿的精细透明轮廓线稿',
                                  explicitIntent: 'lineart',
                                }),
                            },
                            {
                              label: '基于当前图生成新方案',
                              icon: <Sparkles className="w-3.5 h-3.5" />,
                              run: () =>
                                void executeDesignPrompt({
                                  prompt: `延续「${task.artifactName}」神韵与主色卡，生成新版文创方案`,
                                  explicitIntent: 'concept',
                                }),
                            },
                            {
                              label: '生成同源三视图',
                              icon: <Columns2 className="w-3.5 h-3.5" />,
                              run: () =>
                                void executeDesignPrompt({
                                  prompt: '锁定主方案器型与纹样，输出正/侧/背同源三视图',
                                  explicitIntent: 'multiview',
                                }),
                            },
                            {
                              label: '延展配套包装礼盒',
                              icon: <Package className="w-3.5 h-3.5" />,
                              run: () =>
                                void executeDesignPrompt({
                                  prompt: '为当前主方案延展特种纸烫金天地盖礼盒包装',
                                  explicitIntent: 'packaging',
                                }),
                            },
                          ].map((act) => (
                            <button
                              key={act.label}
                              type="button"
                              onClick={() => {
                                setShowPlusMenu(false);
                                act.run();
                              }}
                              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-[12.5px] text-[#171717] hover:bg-[#F4F4F5] transition-colors cursor-pointer text-left"
                            >
                              <span className="text-[#6B7280]">{act.icon}</span>
                              {act.label}
                            </button>
                          ))}

                          <div className="my-1 border-t border-black/[0.06]" />
                          <div className="px-2.5 py-1 text-[10.5px] font-medium text-[#9CA3AF]">
                            深化与专业工坊
                          </div>
                          {[
                            { label: 'A/B/C 多方案同屏比稿', kind: 'ab' as const, icon: <Columns2 className="w-3.5 h-3.5 text-[#135B56]" /> },
                            { label: '精修与排版画布（去白底/分层PSD）', kind: 'canva' as const, icon: <LayoutTemplate className="w-3.5 h-3.5 text-[#135B56]" /> },
                            { label: '打样工艺单与样品对照', kind: 'proofing' as const, icon: <ClipboardCheck className="w-3.5 h-3.5 text-[#2563EB]" /> },
                            { label: '国风艺术字', kind: 'typography' as const, icon: <Type className="w-3.5 h-3.5" /> },
                            { label: '多图融图打光', kind: 'lighting' as const, icon: <Sun className="w-3.5 h-3.5" /> },
                            { label: '3D 建模预演', kind: '3d' as const, icon: <Box className="w-3.5 h-3.5" /> },
                            { label: '动态展示视频', kind: 'video' as const, icon: <Film className="w-3.5 h-3.5" /> },
                            { label: '组件与材质清单', kind: 'bom' as const, icon: <Grid className="w-3.5 h-3.5" /> },
                          ].map((tool) => (
                            <button
                              key={tool.kind}
                              type="button"
                              onClick={() => openSpecialTab(tool.kind)}
                              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-[12.5px] text-[#171717] hover:bg-[#F4F4F5] transition-colors cursor-pointer text-left"
                            >
                              <span className="text-[#6B7280]">{tool.icon}</span>
                              {tool.label}
                            </button>
                          ))}

                          <div className="my-1 border-t border-black/[0.06]" />
                          <button
                            type="button"
                            onClick={() => {
                              setShowPlusMenu(false);
                              uploadInputRef.current?.click();
                            }}
                            className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-[12.5px] text-[#171717] hover:bg-[#F4F4F5] transition-colors cursor-pointer text-left"
                          >
                            <Upload className="w-3.5 h-3.5 text-[#6B7280]" />
                            上传本地参考图
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowPlusMenu(false);
                              onJumpToKnowledge();
                            }}
                            className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-[12.5px] text-[#171717] hover:bg-[#F4F4F5] transition-colors cursor-pointer text-left"
                          >
                            <BookmarkPlus className="w-3.5 h-3.5 text-[#6B7280]" />
                            引用知识库提示词
                          </button>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      title={reviewOnlyMode ? '审阅防误改模式下已锁定上传' : '上传参考图'}
                      onClick={() => {
                        if (reviewOnlyMode) {
                          onNotify('当前为审阅防误改模式，已锁定上传；如需修改项目请先点顶部「切换编辑」');
                          return;
                        }
                        uploadInputRef.current?.click();
                      }}
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                        reviewOnlyMode
                          ? 'text-[#D1D5DB] cursor-not-allowed'
                          : 'text-[#6B7280] hover:text-[#171717] hover:bg-black/[0.05] cursor-pointer'
                      }`}
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                    </button>
                    <input
                      ref={uploadInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={handleUploadLocalImage}
                    />

                    <div className="ml-0.5">
                      <WorkbenchModelSwitcher
                        models={models}
                        selectedModelId={selectedModelId}
                        selectedModelVersion={selectedSubModelName}
                        thinkingEffort={thinkingEffort}
                        isAutoRouted={autoRouteEnabled}
                        autoRouteReason={autoRouteReason}
                        onResetAutoRoute={() => {
                          setAutoRouteEnabled(true);
                          try {
                            localStorage.removeItem('boyun_manual_model_pref');
                          } catch {
                            // ignore
                          }
                          onNotify('已恢复按环节自动匹配推荐模型');
                        }}
                        onSelectModel={(pid, mVer, dispLabel, eff) => {
                          setSelectedModelId(pid);
                          setSelectedSubModelName(mVer);
                          setSelectedDisplayLabel(dispLabel);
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
                          onNotify(`已锁定使用「${dispLabel}（${eff}）」，后续环节不会自动切换`);
                        }}
                        onOpenModelCenter={() => onJumpToModels?.()}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isThinking || !composerText.trim()}
                    onClick={handleSendFromComposer}
                    title={reviewOnlyMode ? '发送审阅修改意见（不改动设计师原图）' : '发送指令'}
                    className={`w-8 h-8 rounded-full text-white disabled:bg-[#E5E7EB] disabled:text-[#9CA3AF] flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                      reviewOnlyMode
                        ? 'bg-[#D97706] hover:bg-[#B45309]'
                        : 'bg-[#171717] hover:bg-[#333333]'
                    }`}
                  >
                    {isThinking ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ArrowUp className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ==================== RIGHT PANE: LAYERED CANVAS OR BALANCED PROJECT GALLERY RAIL ==================== */}
        {hasRightPane && activeTab ? (
          <section className="flex-1 min-w-0 flex flex-col bg-[#F7F7F8] overflow-hidden">
            {/* CODEX-STYLE TAB BAR */}
            <div className="h-11 shrink-0 px-3 bg-[#F7F7F8] border-b border-black/[0.07] flex items-center gap-1.5 overflow-x-auto">
              {tabs.map((tab) => {
                const isActive = tab.id === activeTab.id;
                return (
                  <div
                    key={tab.id}
                    onClick={() => {
                      setActiveTabId(tab.id);
                      setSelectionRect(null);
                      setSelectedLayerId(null);
                      setSelectMode(false);
                      setCompareBefore(false);
                    }}
                    className={`group flex items-center gap-2 px-3 h-8 rounded-lg text-[12px] cursor-pointer transition-all max-w-[200px] shrink-0 ${
                      isActive
                        ? 'bg-white text-[#171717] font-medium shadow-[0_1px_2px_rgba(0,0,0,0.06)] border border-black/[0.06]'
                        : 'text-[#6B7280] hover:text-[#171717] hover:bg-black/[0.04]'
                    }`}
                  >
                    <span className="truncate">{tab.title}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        closeTab(tab.id);
                      }}
                      className="text-[#9CA3AF] hover:text-[#171717] opacity-60 group-hover:opacity-100 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}

              {/* Add Tab "+" Button */}
              <div className="relative">
                <button
                  type="button"
                  title="打开其他图稿或工坊"
                  onClick={() => setShowTabPicker((v) => !v)}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#6B7280] hover:text-[#171717] hover:bg-black/[0.05] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
                {showTabPicker && (
                  <div className="absolute left-0 top-9 z-50 w-[230px] rounded-xl bg-white border border-black/[0.09] shadow-[0_10px_30px_rgba(0,0,0,0.12)] p-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => openSpecialTab('ab')}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[12px] font-medium text-[#135B56] bg-[#E9F3F1]/60 hover:bg-[#E9F3F1] cursor-pointer text-left mb-1"
                    >
                      <Columns2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate flex-1">A/B/C 多方案同屏比稿</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openSpecialTab('canva')}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[12px] font-medium text-[#1A1D1C] bg-[#FAF8F4] hover:bg-[#EFECE5] cursor-pointer text-left mb-1"
                    >
                      <LayoutTemplate className="w-3.5 h-3.5 shrink-0 text-[#135B56]" />
                      <span className="truncate flex-1">精修与排版画布</span>
                    </button>
                    <div className="px-2.5 py-1 text-[10.5px] font-medium text-[#9CA3AF]">
                      项目图稿
                    </div>
                    {projectGallery.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => openImageInRightPane(g)}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[12px] text-[#171717] hover:bg-[#F4F4F5] cursor-pointer text-left"
                      >
                        <img
                          src={g.imageUrl}
                          alt={g.title}
                          className="w-6 h-6 rounded object-cover shrink-0 border border-black/[0.08]"
                        />
                        <span className="truncate flex-1">{g.title}</span>
                        <span className="text-[10px] text-[#9CA3AF]">{g.tag}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {activeTab.kind === 'image' ? (
              <>
                {/* ULTRA-CLEAN SINGLE-ROW CANVAS TOOLBAR (Minimalist Codex Studio feel!) */}
                <div className="h-11 shrink-0 px-4 bg-white border-b border-black/[0.06] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        const next = !selectMode;
                        setSelectMode(next);
                        if (!next) {
                          setSelectionRect(null);
                          setSelectedLayerId(null);
                          setSelectedPartName('');
                        } else {
                          setCompareBefore(false);
                        }
                      }}
                      title="直接点击画布任意器物即可 AI 自动识别选中，或点此自由框选区域"
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        reviewOnlyMode
                          ? selectMode
                            ? 'bg-[#D97706] text-white'
                            : 'bg-[#FEF3C7] text-[#B45309] hover:bg-[#FDE68A]'
                          : selectMode
                            ? 'bg-[#2563EB] text-white'
                            : 'bg-[#F4F4F5] text-[#171717] hover:bg-[#E5E7EB]'
                      }`}
                    >
                      <SquareDashedMousePointer className="w-3.5 h-3.5" />
                      {reviewOnlyMode ? '定点批注' : '框选'}
                    </button>

                    {!reviewOnlyMode && (
                      <div className="relative">
                        <button
                          type="button"
                          disabled={isThinking}
                          onClick={() => setShowNextGenMenu((v) => !v)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[12px] font-medium bg-[#135B56] hover:bg-[#0B4A47] text-white transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          深化出图
                          <ChevronDown className="w-3 h-3 opacity-80" />
                        </button>
                        {showNextGenMenu && (
                          <div className="absolute left-0 top-9 z-50 w-[238px] rounded-2xl bg-white border border-black/[0.1] shadow-[0_14px_38px_rgba(0,0,0,0.14)] p-1.5 space-y-0.5">
                            <div className="px-2.5 py-1.5 flex items-center gap-2 border-b border-black/[0.06] mb-1">
                              {(lockedMasterUrl || masterConcept?.image || task.artifactImage) && (
                                <img
                                  src={lockedMasterUrl || masterConcept?.image || task.artifactImage}
                                  alt="锚定基准"
                                  className="w-6 h-6 rounded object-cover border border-black/[0.1] shrink-0"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="text-[10.5px] font-semibold text-[#171717] truncate">
                                  已锚定当前基准像素
                                </div>
                                <div className="text-[10px] text-[#6B7280] truncate">
                                  三视图/拆分/包装均保持一致
                                </div>
                              </div>
                            </div>
                            {[
                              {
                                label: '提取白描线稿',
                                sub: '基于文物原图',
                                run: () =>
                                  void executeDesignPrompt({
                                    prompt: `严格基于文物原图「${task.artifactName}」提取干净闭合黑白白描轮廓线稿`,
                                    explicitIntent: 'lineart',
                                  }),
                              },
                              {
                                label: '生成正式产品图',
                                sub: '基于文物原图',
                                run: () =>
                                  void executeDesignPrompt({
                                    prompt:
                                      masterConcept?.prompt ||
                                      `基于文物原图「${task.artifactName}」设计高端「${task.title}」正式文创产品棚拍主方案`,
                                    explicitIntent: 'concept',
                                  }),
                              },
                              {
                                label: 'A/B/C 多方案同屏比稿',
                                sub: '3 方向并排选稿',
                                run: () => {
                                  openSpecialTab('ab');
                                  setAbAutoRunNonce((n) => n + 1);
                                },
                              },
                              {
                                label: '同源多视角三视图',
                                sub: '锚定主基准',
                                run: () =>
                                  void executeDesignPrompt({
                                    prompt: `锚定当前主基准图输出「${task.title}」正/侧/背/俯同源多视角三视图`,
                                    explicitIntent: 'multiview',
                                  }),
                              },
                              {
                                label: '产品拆分组合图',
                                sub: '爆炸结构拆解',
                                run: () =>
                                  void executeDesignPrompt({
                                    prompt: `锚定当前主基准图输出「${task.title}」工业设计拆分组合爆炸结构图`,
                                    explicitIntent: 'exploded',
                                  }),
                              },
                              {
                                label: '配套礼盒包装图',
                                sub: '同源器物装盒',
                                run: () =>
                                  void executeDesignPrompt({
                                    prompt: `锚定当前主基准图延展「${task.title}」特种纸烫金礼盒与内托包装方案`,
                                    explicitIntent: 'packaging',
                                  }),
                              },
                            ].map((item) => (
                              <button
                                key={item.label}
                                type="button"
                                onClick={() => {
                                  setShowNextGenMenu(false);
                                  item.run();
                                }}
                                className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[12px] text-[#171717] hover:bg-[#F4F4F5] transition-colors cursor-pointer text-left"
                              >
                                <span className="font-medium">{item.label}</span>
                                <span className="text-[10px] text-[#9CA3AF]">{item.sub}</span>
                              </button>
                            ))}
                            <div className="my-1 border-t border-black/[0.06]" />
                            <button
                              type="button"
                              onClick={() => {
                                setShowNextGenMenu(false);
                                openSpecialTab('canva');
                              }}
                              className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[12px] text-[#135B56] hover:bg-[#E9F3F1]/70 transition-colors cursor-pointer text-left"
                            >
                              <span className="font-medium inline-flex items-center gap-1.5">
                                <LayoutTemplate className="w-3.5 h-3.5" />
                                精修与排版画布
                              </span>
                              <span className="text-[10px] text-[#6B7280]">去白底/分层PSD</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setShowNextGenMenu(false);
                                void executeDesignPrompt({
                                  prompt: '基于当前锁定主基准图一键生成同源三视图、拆分组合图与配套包装礼盒三件套',
                                  explicitIntent: 'batch_suite',
                                });
                              }}
                              className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#171717] hover:bg-[#333333] text-white text-[12px] font-medium cursor-pointer"
                            >
                              <Sparkles className="w-3 h-3 text-[#FBBF24]" />
                              一键出套图（三视图+拆分+包装）
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {!reviewOnlyMode && (
                      <button
                        type="button"
                        onClick={handleLockCurrentAsMaster}
                        title="锁定此图为主基准，后续三视图/拆分图/包装均锚定此图像素"
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          lockedMasterUrl === activeTab.imageUrl
                            ? 'bg-[#E9F3F1] text-[#135B56]'
                            : 'text-[#6B7280] hover:text-[#171717] hover:bg-black/[0.04]'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {lockedMasterUrl === activeTab.imageUrl ? '主基准' : '设为基准'}
                      </button>
                    )}

                    {detectingParts && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#135B56] ml-1">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        识别物体中...
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {/* Zoom controls */}
                    <div className="inline-flex items-center gap-0.5 text-[11.5px] text-[#4B5563] bg-[#F4F4F5] rounded-lg px-1 py-0.5">
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.max(50, z - 25))}
                        className="w-6 h-6 rounded-md hover:bg-white flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-10 text-center font-mono text-[11px]">{zoom}%</span>
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.min(200, z + 25))}
                        className="w-6 h-6 rounded-md hover:bg-white flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    {activeTab.beforeUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setCompareBefore((v) => !v);
                          setSelectMode(false);
                          setSelectionRect(null);
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11.5px] transition-colors cursor-pointer whitespace-nowrap ${
                          compareBefore
                            ? 'bg-[#171717] text-white'
                            : 'text-[#4B5563] hover:bg-black/[0.05]'
                        }`}
                      >
                        <Columns2 className="w-3.5 h-3.5" />
                        对照
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={exportingPsd}
                      onClick={handleDownloadRealLayeredPsd}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11.5px] font-medium text-[#171717] bg-[#F4F4F5] hover:bg-[#E5E7EB] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {exportingPsd ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      导出 PSD
                    </button>

                    <button
                      type="button"
                      title="将当前图稿与提示词一键沉淀到知识库"
                      onClick={() => setShowArchiveKnowledgeModal(true)}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-[#6B7280] hover:text-[#135B56] hover:bg-[#E9F3F1]/70 transition-colors cursor-pointer"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* AI-DETECTED CLICKABLE PARTS STRIP (Cached per imageUrl — click any pill or click image directly!) */}
                {(detectedPartsByUrl[activeTab.imageUrl]?.length || 0) > 0 && (
                  <div className="shrink-0 px-3.5 py-1.5 bg-[#EFF6FF]/70 border-b border-[#2563EB]/15 flex items-center gap-1.5 overflow-x-auto text-[11.5px]">
                    <span className="text-[11px] font-medium text-[#1D4ED8] shrink-0">
                      已识别器物（点图或点标签切换）：
                    </span>
                    {detectedPartsByUrl[activeTab.imageUrl].map((part) => {
                      const active = selectedPartName === part.name;
                      return (
                        <button
                          key={part.id}
                          type="button"
                          onClick={() => {
                            setSelectedPartName(part.name);
                            setSelectedLayerId(null);
                            setSelectionRect(part.box);
                            setSelectMode(false);
                            setCompareBefore(false);
                            setTimeout(() => inlineInputRef.current?.focus(), 40);
                          }}
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-[#2563EB] text-white shadow-sm'
                              : 'bg-white text-[#1D4ED8] border border-[#2563EB]/25 hover:bg-[#DBEAFE]'
                          }`}
                        >
                          {part.name}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        setDetectedPartsByUrl((prev) => ({ ...prev, [activeTab.imageUrl]: [] }));
                        setSelectedPartName('');
                        setSelectionRect(null);
                      }}
                      className="ml-auto text-[11px] text-[#6B7280] hover:text-[#171717] cursor-pointer shrink-0"
                    >
                      清除选框
                    </button>
                  </div>
                )}

                {/* FR-08 LINEART REFINEMENT & MULTI-FORMAT EXPORT STRIP (shown cleanly when editing lineart!) */}
                {activeTab.isLineart && (
                  <div className="shrink-0 px-4 py-2 bg-[#FAFAFB] border-b border-black/[0.06] flex flex-wrap items-center justify-between gap-2.5 text-[11.5px]">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="inline-flex items-center bg-white border border-black/[0.08] rounded-lg p-0.5">
                        {(
                          [
                            { id: 'vector', label: '标准矢量' },
                            { id: 'minimal', label: '极简轮廓' },
                            { id: 'fine', label: '精细白描' },
                          ] as const
                        ).map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => setLineartStyle(st.id)}
                            className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                              lineartStyle === st.id
                                ? 'bg-[#171717] text-white font-medium'
                                : 'text-[#6B7280] hover:text-[#171717]'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>

                      <label className="inline-flex items-center gap-1.5 text-[#4B5563] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={lineartRemoveBg}
                          onChange={(e) => handleToggleLineartRemoveBg(e.target.checked)}
                          className="accent-[#2563EB] rounded cursor-pointer"
                        />
                        去背景（透明黑线）
                      </label>

                      <div className="inline-flex items-center gap-2 text-[#4B5563]">
                        <span>简化细节</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={lineartSimplify}
                          onChange={(e) => setLineartSimplify(Number(e.target.value))}
                          className="w-20 accent-[#2563EB] h-1 cursor-pointer"
                        />
                        <span className="font-mono text-[11px] text-[#171717] w-7">
                          {lineartSimplify}%
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={regeneratingLineart}
                        onClick={() => void handleRegenerateLineart()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-black/[0.1] hover:border-black/[0.25] text-[#171717] font-medium transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {regeneratingLineart ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <RotateCcw className="w-3 h-3" />
                        )}
                        重新生成
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleExportTransparentLineartPng}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-black/[0.09] hover:border-black/[0.25] text-[#374151] cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        透明 PNG（平板）
                      </button>
                      <button
                        type="button"
                        disabled={exportingSvg}
                        onClick={handleExportTrueVectorSvg}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-black/[0.09] hover:border-black/[0.25] text-[#374151] cursor-pointer disabled:opacity-50"
                      >
                        {exportingSvg ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Download className="w-3 h-3" />
                        )}
                        矢量 SVG（AI）
                      </button>
                    </div>
                  </div>
                )}

                {/* CENTER ARTBOARD + RIGHT REAL LAYERS INSPECTOR */}
                <div className="flex-1 min-h-0 flex overflow-hidden">
                  {/* ARTBOARD STAGE — Exact aspect-ratio fit (ZERO top/bottom letterbox gaps, ZERO coordinate drift!) */}
                  <div className="flex-1 min-w-0 relative overflow-auto flex items-center justify-center p-4 md:p-6 bg-[#F7F7F8]">
                    <div
                      ref={canvasFrameRef}
                      onMouseDown={handleCanvasMouseDown}
                      onMouseMove={handleCanvasMouseMove}
                      onMouseUp={handleCanvasMouseUp}
                      onMouseLeave={handleCanvasMouseUp}
                      style={{
                        width: `calc(min(92%, ${Math.round((activeTab.canvasWidth / Math.max(1, activeTab.canvasHeight)) * 72)}vh) * ${zoom / 100})`,
                        aspectRatio: `${activeTab.canvasWidth} / ${activeTab.canvasHeight}`,
                        ...CHECKERBOARD_STYLE,
                      }}
                      className={`relative shrink-0 rounded-xl border border-black/[0.08] shadow-[0_4px_28px_rgba(0,0,0,0.07)] overflow-visible ${
                        (selectMode || pinMode) && !compareBefore ? 'cursor-crosshair' : 'cursor-pointer'
                      }`}
                    >
                      {/* REAL PIXEL-DECOMPOSED LAYER STACK! */}
                      <div className="absolute inset-0 rounded-xl overflow-hidden">
                        {compareBefore && activeTab.beforeUrl ? (
                          <div className="relative w-full h-full">
                            <img
                              src={activeTab.imageUrl}
                              alt={activeTab.title}
                              draggable={false}
                              className="w-full h-full object-contain"
                            />
                            <div
                              className="absolute inset-0 overflow-hidden"
                              style={{ clipPath: `inset(0 ${100 - compareSlider}% 0 0)` }}
                            >
                              <img
                                src={activeTab.beforeUrl}
                                alt="对照原图"
                                draggable={false}
                                className="w-full h-full object-contain"
                              />
                            </div>
                            <div
                              className="absolute inset-y-0 w-0.5 bg-white shadow"
                              style={{ left: `${compareSlider}%` }}
                            />
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={compareSlider}
                              onChange={(e) => setCompareSlider(Number(e.target.value))}
                              className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
                            />
                          </div>
                        ) : activeTab.layers.length > 0 ? (
                          activeTab.layers.map((layer) => {
                            if (!layer.visible) return null;
                            const isSelected = selectedLayerId === layer.id;
                            const isDimmedBySelection =
                              Boolean(selectedLayerId) && !isSelected && !selectionRect;
                            return (
                              <img
                                key={layer.id}
                                src={layer.dataUrl}
                                alt={layer.name}
                                draggable={false}
                                style={{
                                  opacity: isDimmedBySelection ? layer.opacity * 0.45 : layer.opacity,
                                  mixBlendMode: layer.blendMode === 'multiply' ? 'multiply' : 'normal',
                                  filter:
                                    isSelected && !selectionRect && layer.kind !== 'background'
                                      ? 'drop-shadow(0 0 1.8px #2563EB) drop-shadow(0 0 6px rgba(37,99,235,0.45))'
                                      : undefined,
                                }}
                                className="absolute inset-0 w-full h-full object-fill transition-all duration-200 pointer-events-none"
                              />
                            );
                          })
                        ) : (
                          <img
                            src={activeTab.imageUrl}
                            alt={activeTab.title}
                            draggable={false}
                            className="w-full h-full object-fill pointer-events-none"
                          />
                        )}
                      </div>

                      {/* Subtle unobtrusive decomposing pill */}
                      {activeTab.decomposing && (
                        <div className="absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/95 border border-black/[0.08] shadow-sm text-[11px] text-[#4B5563]">
                          <Loader2 className="w-3 h-3 animate-spin text-[#2563EB]" />
                          正在按像素拆解真实图层...
                        </div>
                      )}

                      {/* Artifact Cultural Element Pins (Word Step 01!) */}
                      {activeTab.tag === '文物原图' && !compareBefore && (task.elementPins || []).length > 0 && (
                        <>
                          {(task.elementPins || []).map((pin, pIdx) => (
                            <div
                              key={pin.id}
                              style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
                              className="absolute z-25 -translate-x-1/2 -translate-y-1/2 group"
                            >
                              <div className="w-6 h-6 rounded-full bg-[#2563EB] text-white text-[11px] font-semibold flex items-center justify-center ring-2 ring-white shadow-md">
                                {pIdx + 1}
                              </div>
                              <div className="absolute left-7 top-1/2 -translate-y-1/2 whitespace-nowrap bg-white/95 border border-black/[0.1] shadow-md rounded-lg px-2 py-1 text-[11px] text-[#171717] flex items-center gap-1.5">
                                <span>{pin.label}</span>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onUpdateTask({
                                      ...task,
                                      elementPins: (task.elementPins || []).filter((p) => p.id !== pin.id),
                                    });
                                  }}
                                  className="text-[#9CA3AF] hover:text-red-500 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </>
                      )}

                      {/* 1) LAYER-CLICK INLINE MODIFICATION BUBBLE (NO ugly rectangle — anchored cleanly next to the glowing silhouette!) */}
                      {selectedLayerObj && !selectionRect && !compareBefore && (
                        <div
                          data-inline-bubble="true"
                          style={{
                            top:
                              selectedLayerObj.bbox.y + selectedLayerObj.bbox.h > 64
                                ? `${Math.max(4, selectedLayerObj.bbox.y - 3)}%`
                                : `${Math.min(86, selectedLayerObj.bbox.y + selectedLayerObj.bbox.h + 2)}%`,
                            left: `${Math.min(54, Math.max(4, selectedLayerObj.bbox.x))}%`,
                            transform:
                              selectedLayerObj.bbox.y + selectedLayerObj.bbox.h > 64
                                ? 'translateY(-100%)'
                                : undefined,
                          }}
                          className="pointer-events-auto absolute z-30 w-[316px] rounded-2xl bg-white/98 backdrop-blur-md border border-black/[0.1] shadow-[0_12px_36px_rgba(0,0,0,0.14)] p-2.5 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 px-1">
                            <span
                              className={`inline-flex items-center gap-1.5 text-[11px] font-medium truncate ${
                                reviewOnlyMode ? 'text-[#B45309]' : 'text-[#2563EB]'
                              }`}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-black/[0.15] shrink-0"
                                style={{ backgroundColor: selectedLayerObj.swatchHex }}
                              />
                              {reviewOnlyMode
                                ? `审阅批注（不改原图）：${selectedLayerObj.name}`
                                : `已选中图层：${selectedLayerObj.name}`}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedLayerId(null)}
                              className="text-[#9CA3AF] hover:text-[#171717] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <input
                              ref={inlineInputRef}
                              type="text"
                              value={inlineComment}
                              onChange={(e) => setInlineComment(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSubmitInlineLayerEdit();
                                } else if (e.key === 'Escape') {
                                  setSelectedLayerId(null);
                                }
                              }}
                              placeholder={
                                reviewOnlyMode
                                  ? `给设计师提「${selectedLayerObj.name}」修改建议...`
                                  : `针对「${selectedLayerObj.name}」提出修改要求`
                              }
                              className="flex-1 text-[12.5px] text-[#171717] placeholder:text-[#9CA3AF] bg-[#F7F7F8] px-3 py-1.5 rounded-xl outline-none focus:bg-white focus:ring-1 focus:ring-[#2563EB]/40"
                            />
                            <button
                              type="button"
                              disabled={!inlineComment.trim() || isThinking}
                              onClick={handleSubmitInlineLayerEdit}
                              title={reviewOnlyMode ? '发给设计师修改（记入批注）' : '立即执行图层修改'}
                              className={`w-7 h-7 rounded-full disabled:bg-[#D1D5DB] text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                reviewOnlyMode
                                  ? 'bg-[#D97706] hover:bg-[#B45309]'
                                  : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {!reviewOnlyMode && (
                            <input
                              type="text"
                              value={inlineKeepText}
                              onChange={(e) => setInlineKeepText(e.target.value)}
                              placeholder="保持不变（选填，默认锁定其余图层与主轮廓）"
                              className="w-full text-[11px] text-[#4B5563] placeholder:text-[#9CA3AF] bg-[#FAFAFB] px-2.5 py-1 rounded-lg border border-black/[0.06] outline-none focus:bg-white"
                            />
                          )}

                          <div className="flex flex-wrap gap-1 px-0.5">
                            {(reviewOnlyMode
                              ? ['此处釉色再通透些', '纹样比例需微调', '边缘金线需强化', '整体色调偏暗请提亮']
                              : activeTab.isLineart
                                ? ['擦除该处杂线', '简化局部细节', '加粗轮廓线条', '变细柔和过渡']
                                : ['改成汝窑天青釉', '边缘加鎏金勾线', '提亮该层质感', '色调加深沉稳']
                            ).map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setInlineComment(preset)}
                                className="text-[10.5px] text-[#6B7280] hover:text-[#171717] bg-[#F4F4F5] hover:bg-[#E5E7EB] px-2 py-0.5 rounded-md transition-colors cursor-pointer"
                              >
                                {preset}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* 1.4) PULSING CLICK-TO-IDENTIFY TARGET RIPPLE while Vision recognizes clicked object */}
                      {clickProbePoint && detectingParts && (
                        <div
                          style={{ left: `${clickProbePoint.x}%`, top: `${clickProbePoint.y}%` }}
                          className="absolute z-30 -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center gap-1.5"
                        >
                          <span className="w-7 h-7 rounded-full border-2 border-[#135B56] bg-[#135B56]/20 animate-ping" />
                          <span className="px-2 py-0.5 rounded-full bg-[#171717]/90 text-white text-[10.5px] whitespace-nowrap shadow-md">
                            AI 正在识别你点击的物体...
                          </span>
                        </div>
                      )}

                      {/* 1.5) AI-DETECTED CLICKABLE PART BOXES directly over canvas */}
                      {!compareBefore &&
                        (detectedPartsByUrl[activeTab.imageUrl] || []).map((part) => {
                          const isChosen = selectedPartName === part.name;
                          return (
                            <button
                              key={part.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedPartName(part.name);
                                setSelectedLayerId(null);
                                setSelectionRect(part.box);
                                setSelectMode(false);
                                setTimeout(() => inlineInputRef.current?.focus(), 40);
                              }}
                              style={{
                                left: `${part.box.x}%`,
                                top: `${part.box.y}%`,
                                width: `${part.box.w}%`,
                                height: `${part.box.h}%`,
                              }}
                              className={`absolute z-20 rounded-[4px] border transition-all cursor-pointer group ${
                                isChosen
                                  ? 'border-[#2563EB] bg-[#2563EB]/[0.08] border-2'
                                  : 'border-[#2563EB]/65 border-dashed hover:border-solid hover:bg-[#2563EB]/[0.08]'
                              }`}
                            >
                              <span
                                className={`absolute -top-5 left-0 px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap shadow-sm ${
                                  isChosen
                                    ? 'bg-[#2563EB] text-white'
                                    : 'bg-white/95 text-[#1D4ED8] border border-[#2563EB]/30 group-hover:bg-[#2563EB] group-hover:text-white'
                                }`}
                              >
                                {part.name}
                              </span>
                            </button>
                          );
                        })}

                      {/* 2) MANUAL DRAG-BOX SELECTION (OR AI-SELECTED PART BOX!) */}
                      {selectionRect && !compareBefore && (
                        <div
                          style={{
                            left: `${selectionRect.x}%`,
                            top: `${selectionRect.y}%`,
                            width: `${selectionRect.w}%`,
                            height: `${selectionRect.h}%`,
                          }}
                          className={`absolute z-30 border-[1.5px] border-dashed rounded-[3px] pointer-events-none ${
                            reviewOnlyMode
                              ? 'border-[#D97706] bg-[#F59E0B]/[0.07]'
                              : 'border-[#2563EB] bg-[#2563EB]/[0.05]'
                          }`}
                        >
                          {/* Signature top-right anchor dot */}
                          <span
                            className={`absolute -top-2 -right-2 w-4 h-4 rounded-full ring-2 ring-white shadow-sm ${
                              reviewOnlyMode ? 'bg-[#D97706]' : 'bg-[#2563EB]'
                            }`}
                          />

                          {/* Signature Codex floating inline modification / review bubble */}
                          {!isDraggingBox && selectionRect.w > 2 && (
                            <div
                              data-inline-bubble="true"
                              style={{
                                top: selectionRect.y + selectionRect.h > 72 ? undefined : 'calc(100% + 10px)',
                                bottom: selectionRect.y + selectionRect.h > 72 ? 'calc(100% + 10px)' : undefined,
                                left: selectionRect.x > 55 ? 'auto' : '0px',
                                right: selectionRect.x > 55 ? '0px' : 'auto',
                              }}
                              className="pointer-events-auto absolute w-[320px] rounded-2xl bg-white border border-black/[0.1] shadow-[0_10px_32px_rgba(0,0,0,0.14)] p-2.5 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2 px-1">
                                <span
                                  className={`inline-flex items-center gap-1.5 text-[11px] font-medium truncate ${
                                    reviewOnlyMode ? 'text-[#B45309]' : 'text-[#2563EB]'
                                  }`}
                                >
                                  {selectedPartName ? (
                                    <>{reviewOnlyMode ? `审阅批注 · ${selectedPartName}` : `AI 已选中 · ${selectedPartName}`}</>
                                  ) : selectedLayerObj ? (
                                    <>
                                      <span
                                        className="w-2.5 h-2.5 rounded-full border border-black/[0.15] shrink-0"
                                        style={{ backgroundColor: selectedLayerObj.swatchHex }}
                                      />
                                      {reviewOnlyMode ? `审阅批注 · ${selectedLayerObj.name}` : selectedLayerObj.name}
                                    </>
                                  ) : reviewOnlyMode ? (
                                    '定点框选 · 审阅意见（不改原图）'
                                  ) : (
                                    '局部框选修改'
                                  )}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectionRect(null);
                                    setSelectedLayerId(null);
                                  }}
                                  className="text-[#9CA3AF] hover:text-[#171717] cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <input
                                  ref={inlineInputRef}
                                  type="text"
                                  value={inlineComment}
                                  onChange={(e) => setInlineComment(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSubmitInlineLayerEdit();
                                    } else if (e.key === 'Escape') {
                                      setSelectionRect(null);
                                      setSelectedLayerId(null);
                                    }
                                  }}
                                  placeholder={
                                    reviewOnlyMode
                                      ? '写下修改建议发给设计师（不会改动原图）'
                                      : '要改哪里（描述修改要求）'
                                  }
                                  className={`flex-1 text-[12.5px] text-[#171717] placeholder:text-[#9CA3AF] bg-[#F7F7F8] px-3 py-1.5 rounded-xl outline-none focus:bg-white focus:ring-1 ${
                                    reviewOnlyMode ? 'focus:ring-[#D97706]/40' : 'focus:ring-[#2563EB]/40'
                                  }`}
                                />
                                <button
                                  type="button"
                                  disabled={!inlineComment.trim() || isThinking}
                                  onClick={handleSubmitInlineLayerEdit}
                                  className={`w-7 h-7 rounded-full disabled:bg-[#D1D5DB] text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                    reviewOnlyMode
                                      ? 'bg-[#D97706] hover:bg-[#B45309]'
                                      : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
                                  }`}
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              {!reviewOnlyMode && (
                                <input
                                  type="text"
                                  value={inlineKeepText}
                                  onChange={(e) => setInlineKeepText(e.target.value)}
                                  placeholder="保持不变（选填，默认锁定其余未选图层与主轮廓）"
                                  className="w-full text-[11px] text-[#4B5563] placeholder:text-[#9CA3AF] bg-[#FAFAFB] px-2.5 py-1 rounded-lg border border-black/[0.06] outline-none focus:bg-white"
                                />
                              )}

                              <div className="flex flex-wrap gap-1 px-0.5">
                                {(reviewOnlyMode
                                  ? ['此处釉色再通透些', '纹样比例需微调', '边缘金线需强化', '整体色调偏暗请提亮']
                                  : activeTab.isLineart
                                    ? ['擦除该处杂线', '简化局部细节', '加粗轮廓线条', '变细柔和过渡']
                                    : ['改成汝窑天青釉', '边缘加鎏金勾线', '提亮该层质感', '色调加深沉稳']
                                ).map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => setInlineComment(preset)}
                                    className="text-[10.5px] text-[#6B7280] hover:text-[#171717] bg-[#F4F4F5] hover:bg-[#E5E7EB] px-2 py-0.5 rounded-md transition-colors cursor-pointer"
                                  >
                                    {preset}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Codex Signature Dark Bottom Floating Bar ONLY when actively in manual drag-box mode — stays cleanly inside stage! */}
                    {selectMode && !compareBefore && (
                      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-3 px-4 py-2 rounded-full bg-[#1F1F23] text-white text-[12px] shadow-[0_8px_24px_rgba(0,0,0,0.22)] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <SquareDashedMousePointer
                            className={`w-3.5 h-3.5 ${reviewOnlyMode ? 'text-[#FBBF24]' : 'text-[#60A5FA]'}`}
                          />
                          {reviewOnlyMode
                            ? '在画布上拖拽框选局部区域，发出定点审阅意见（不改动原图）'
                            : '在画布上拖拽框选局部区域以提出修改要求'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectMode(false);
                            setSelectionRect(null);
                            setSelectedLayerId(null);
                          }}
                          className="px-2.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11.5px] cursor-pointer"
                        >
                          取消
                        </button>
                      </div>
                    )}
                  </div>

                  {/* ==================== REAL PIXEL LAYERS SIDEBAR ==================== */}
                  {showLayersPanel && (
                    <aside className="w-[258px] shrink-0 bg-white border-l border-black/[0.07] flex flex-col overflow-hidden">
                      <div className="px-3.5 py-2.5 border-b border-black/[0.06] flex items-center justify-between">
                        <span className="text-[12px] font-semibold text-[#171717] flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-[#6B7280]" />
                          真实图层（{activeTab.layers.length}）
                        </span>
                        <button
                          type="button"
                          title="还原全部图层默认状态"
                          onClick={resetAllLayersVisible}
                          className="text-[11px] text-[#6B7280] hover:text-[#171717] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          还原
                        </button>
                      </div>

                      <div className="flex-1 overflow-y-auto p-2 space-y-1">
                        {activeTab.decomposing ? (
                          <div className="py-10 text-center space-y-2">
                            <Loader2 className="w-4 h-4 animate-spin text-[#2563EB] mx-auto" />
                            <div className="text-[11.5px] text-[#6B7280]">
                              正在分析像素边界与色域拆层...
                            </div>
                          </div>
                        ) : activeTab.layers.length === 0 ? (
                          <div className="py-10 text-center text-[11.5px] text-[#9CA3AF]">
                            暂无可拆解图层
                          </div>
                        ) : (
                          [...activeTab.layers].reverse().map((layer) => {
                            const isSelected = selectedLayerId === layer.id;
                            return (
                              <div
                                key={layer.id}
                                onClick={() => handleSelectLayerForEdit(layer)}
                                className={`group flex items-center gap-2.5 p-2 rounded-xl border transition-all cursor-pointer ${
                                  isSelected
                                    ? 'bg-[#EFF6FF] border-[#2563EB]/40'
                                    : 'bg-white border-transparent hover:bg-[#F7F7F8] hover:border-black/[0.05]'
                                }`}
                              >
                                {/* Real transparent PNG layer thumbnail over checkerboard! */}
                                <div
                                  style={SMALL_CHECKER_STYLE}
                                  className="w-10 h-10 rounded-lg border border-black/[0.1] overflow-hidden shrink-0 flex items-center justify-center"
                                >
                                  <img
                                    src={layer.dataUrl}
                                    alt={layer.name}
                                    className={`w-full h-full object-contain ${
                                      layer.visible ? 'opacity-100' : 'opacity-30'
                                    }`}
                                  />
                                </div>

                                <div className="flex-1 min-w-0">
                                  <div
                                    className={`text-[12px] truncate ${
                                      isSelected
                                        ? 'font-semibold text-[#1D4ED8]'
                                        : layer.visible
                                          ? 'font-medium text-[#171717]'
                                          : 'text-[#9CA3AF] line-through'
                                    }`}
                                  >
                                    {layer.name}
                                  </div>
                                  <div className="flex items-center gap-1.5 mt-0.5 text-[10.5px] text-[#9CA3AF]">
                                    <span
                                      className="w-2 h-2 rounded-full border border-black/[0.12] shrink-0"
                                      style={{ backgroundColor: layer.swatchHex }}
                                    />
                                    <span>占画幅 {layer.coveragePct}%</span>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  title={layer.visible ? '隐藏该图层' : '显示该图层'}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleLayerVisibility(layer.id);
                                  }}
                                  className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                    layer.visible
                                      ? 'text-[#6B7280] hover:text-[#171717] hover:bg-black/[0.06]'
                                      : 'text-[#D1D5DB] hover:text-[#6B7280]'
                                  }`}
                                >
                                  {layer.visible ? (
                                    <Eye className="w-3.5 h-3.5" />
                                  ) : (
                                    <EyeOff className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>

                      {/* Selected Layer Highlight-Preserving Recolor Swatches + Opacity + Undo (compact so NEVER clipped at bottom!) */}
                      <div className="p-2.5 border-t border-black/[0.06] bg-[#FAFAFB] space-y-2 shrink-0">
                        {selectedLayerObj ? (
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <div
                                  style={SMALL_CHECKER_STYLE}
                                  className="w-9 h-9 rounded-lg border border-black/[0.1] overflow-hidden shrink-0"
                                >
                                  <img
                                    src={selectedLayerObj.dataUrl}
                                    alt={selectedLayerObj.name}
                                    className="w-full h-full object-contain"
                                  />
                                </div>
                                <span className="text-[11.5px] font-semibold text-[#171717] truncate">
                                  {selectedLayerObj.name}
                                </span>
                              </div>
                              {(layerUndoStack[activeTab.id]?.length || 0) > 0 && (
                                <button
                                  type="button"
                                  onClick={handleUndoLayerEdit}
                                  className="text-[11px] text-[#2563EB] hover:underline shrink-0 cursor-pointer"
                                >
                                  撤销
                                </button>
                              )}
                            </div>

                            {selectedLayerObj.kind !== 'contour' && !reviewOnlyMode && (
                              <div className="space-y-1">
                                <div className="text-[10.5px] text-[#6B7280]">
                                  保留高光快速换色（实时更新该图层）
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {CULTURAL_SWATCHES.map(([swName, swVal]) => (
                                    <button
                                      key={swName}
                                      type="button"
                                      title={swName}
                                      disabled={recoloringLayer}
                                      onClick={() => void handleApplySwatchToSelectedLayer(swVal, swName)}
                                      style={{ backgroundColor: swVal || '#F7F5EF' }}
                                      className="w-6 h-6 rounded-full border border-black/[0.15] flex items-center justify-center text-[9.5px] text-[#374151] hover:scale-110 transition-transform cursor-pointer disabled:opacity-40"
                                    >
                                      {!swVal ? '原' : selectedLayerObj.swatchHex === swVal ? <Check className="w-3 h-3 text-white" /> : null}
                                    </button>
                                  ))}
                                  <input
                                    type="color"
                                    title="自定义颜色"
                                    value={selectedLayerObj.swatchHex || '#108259'}
                                    onChange={(e) =>
                                      void handleApplySwatchToSelectedLayer(e.target.value, e.target.value)
                                    }
                                    className="w-6 h-6 rounded-full border border-black/[0.15] cursor-pointer p-0 overflow-hidden"
                                  />
                                </div>
                              </div>
                            )}

                            {reviewOnlyMode ? (
                              <div className="text-[11px] text-[#B45309] bg-[#FFFBEB] border border-[#F59E0B]/25 rounded-lg px-2.5 py-1.5 leading-relaxed">
                                审阅防误改已锁定：可在画布浮窗中针对「{selectedLayerObj.name}」写修改意见，不会改动设计师图层。
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[11px] text-[#6B7280]">
                                  <span>不透明度</span>
                                  <span className="font-mono text-[#171717]">
                                    {Math.round(selectedLayerObj.opacity * 100)}%
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={10}
                                  max={100}
                                  value={Math.round(selectedLayerObj.opacity * 100)}
                                  onChange={(e) =>
                                    updateLayerOpacity(selectedLayerObj.id, Number(e.target.value) / 100)
                                  }
                                  className="w-full accent-[#2563EB] h-1 cursor-pointer"
                                />
                              </div>
                            )}
                          </div>
                        ) : (
                          <p className="text-[11px] text-[#6B7280] leading-relaxed">
                            {reviewOnlyMode
                              ? '审阅防误改模式：点击任意图层或画布部件即可针对该处发修改意见，不会改动原图。'
                              : '直接在画布上点击任意物件（或点上方图层）即可锁定该层、用保留高光色板一键换色或框选精修。'}
                          </p>
                        )}
                      </div>
                    </aside>
                  )}
                </div>
              </>
            ) : activeTab.kind === 'canva' ? (
              /* PURE MIT OPEN-SOURCE FABRIC.JS RETOUCH & CULTURAL LAYOUT STUDIO + TRUE LAYERED PSD EXPORT */
              <div className="flex-1 min-h-0 overflow-hidden">
                <CanvaLayoutPanel
                  task={task}
                  initialImageUrl={activeTab.imageUrl || lockedMasterUrl || masterConcept?.image || task.artifactImage}
                  initialTitle={masterConcept?.title || task.title}
                  reviewOnlyMode={reviewOnlyMode}
                  onSaveBackToProject={handleSaveLayoutBackToProject}
                  onNotify={onNotify}
                />
              </div>
            ) : activeTab.kind === 'proofing' ? (
              /* NATIVE WORD-SPEC PROOFING TECH PACK & SAMPLE COMPARISON PANEL */
              <div className="flex-1 min-h-0 overflow-y-auto p-6 bg-[#F7F7F8]">
                <div className="max-w-6xl mx-auto">
                  <ProofingSpecPanel
                    task={task}
                    masterImage={
                      matchedStudy
                        ? studyImages(matchedStudy, 'main').main
                        : masterConcept?.image || task.artifactImage
                    }
                    currentUserName={currentUserName}
                    onUpdateTask={(updated) => {
                      if (reviewOnlyMode) {
                        onNotify('当前为审阅防误改模式，已阻止修改打样工艺单；如需亲自修改请先点顶部「切换编辑」');
                        return;
                      }
                      onUpdateTask(updated);
                    }}
                    onJumpToReviseWithFeedback={(fb) => {
                      setComposerText(fb);
                      const mainCard = projectGallery[0];
                      if (mainCard) openImageInRightPane(mainCard);
                      onNotify('已将样品返工意见带入左侧对话，可直接提出修改');
                    }}
                    onNotify={onNotify}
                  />
                </div>
              </div>
            ) : (
              /* SPECIALIZED STUDIO TOOL EMBEDDED IN TAB */
              <div className="flex-1 min-h-0 overflow-y-auto p-4 xl:p-5 bg-[#F7F7F8]">
                <div className="max-w-[1360px] mx-auto">
                  {activeTab.kind === 'ab' && (
                    <AbComparePanel
                      task={task}
                      modelId={selectedModelId}
                      modelVersion={selectedSubModelName || undefined}
                      referenceImageUrl={task.artifactImage || masterConcept?.image || ''}
                      styleRefImageUrl={importedKnowledgeRef?.image}
                      lockedMasterUrl={lockedMasterUrl}
                      reviewOnlyMode={reviewOnlyMode}
                      autoRunNonce={abAutoRunNonce}
                      customTheme={abTheme}
                      onSelectMaster={(chosen) => {
                        setLockedMasterUrl(chosen.image);
                        const exists = (task.concepts || []).some((c) => c.image === chosen.image);
                        const nextConcepts = exists
                          ? task.concepts.map((c) => ({ ...c, isMaster: c.image === chosen.image }))
                          : [{ ...chosen, isMaster: true }, ...(task.concepts || []).map((c) => ({ ...c, isMaster: false }))];
                        onUpdateTask({ ...task, stage: 'concept', concepts: nextConcepts });
                        openImageInRightPane({
                          id: `master-${chosen.id}`,
                          title: chosen.title,
                          tag: '主基准',
                          imageUrl: chosen.image,
                          beforeUrl: task.artifactImage,
                          prompt: chosen.prompt,
                        });
                        setTurns((prev) => [
                          ...prev,
                          {
                            id: `ab-pick-${Date.now()}`,
                            role: 'assistant',
                            timestamp: '刚刚',
                            text: `已选定「${chosen.title}」并锁定为本项目视觉主基准！现在可直接点击画布上方「同源三视图」「拆分组合图」「配套包装图」或「一键套图(3合1)」，所有深化图都将强制锚定此方案像素。`,
                          },
                        ]);
                        onNotify(`已锁定「${chosen.title}」为主基准图并切回主画布`);
                      }}
                      onSaveVariantsToTask={(newVariants) => {
                        const existingImgs = new Set((task.concepts || []).map((c) => c.image));
                        const fresh = newVariants.filter((v) => !existingImgs.has(v.image));
                        if (fresh.length === 0) return;
                        const snaps = fresh.map((v, idx) => ({
                          id: `v-ab-${Date.now()}-${idx}`,
                          version: `v${(task.versions?.length || 0) + idx + 1}.0`,
                          stage: 'concept' as DesignStage,
                          title: v.title,
                          image: v.image,
                          modelId: v.modelId,
                          author: currentUserName,
                          timestamp: '刚刚',
                          note: v.notes || 'A/B/C 多方案比稿',
                        }));
                        onUpdateTask({
                          ...task,
                          stage: 'concept',
                          concepts: [...fresh, ...(task.concepts || [])],
                          versions: [...snaps, ...(task.versions || [])],
                        });
                      }}
                      onArchiveVariant={(variant) => {
                        onArchiveToKnowledge({
                          id: `ka-${Date.now()}`,
                          type: 'case',
                          title: variant.title,
                          museum: task.museum,
                          dynasty: task.dynasty,
                          category: task.category,
                          image: variant.image,
                          prompt: variant.prompt,
                          designPhilosophy: variant.notes || `${task.artifactName} · ${variant.styleTag}`,
                          modelId: variant.modelId,
                          author: currentUserName,
                          department: '设计部',
                          scope: 'department',
                          tags: [task.dynasty, task.category, variant.styleTag].filter(Boolean),
                          reuseCount: 0,
                          createdAt: new Date().toISOString().slice(0, 10),
                        });
                        onNotify(`已将「${variant.title}」沉淀至设计知识库`);
                      }}
                      onSupervisorRecommend={(_slot, badge, comment) => {
                        addSupervisorReviewNote(comment, badge);
                      }}
                      onOpenLightbox={(src, title) => setLightboxImage({ src, title })}
                      onNotify={onNotify}
                      onAiCallCompleted={onAiCallCompleted}
                    />
                  )}
                  {activeTab.kind === 'lighting' && (
                    <MultiImageLightingPanel
                      task={task}
                      defaultSubjectImage={masterConcept?.image || task.artifactImage}
                      onSaveAsConcept={(imgUrl, title, prompt) => {
                        const card: ChatOutputCard = {
                          id: `lit-${Date.now()}`,
                          title,
                          tag: '打光融图',
                          imageUrl: imgUrl,
                          beforeUrl: masterConcept?.image,
                          prompt,
                        };
                        openImageInRightPane(card);
                      }}
                      onOpenLightbox={(src, title) => setLightboxImage({ src, title })}
                      onNotify={onNotify}
                    />
                  )}
                  {activeTab.kind === 'typography' && (
                    <ArtTypographyPanel
                      task={task}
                      onSaveAsConcept={(imgUrl, title, prompt) => {
                        const card: ChatOutputCard = {
                          id: `typo-${Date.now()}`,
                          title,
                          tag: '艺术字',
                          imageUrl: imgUrl,
                          prompt,
                        };
                        openImageInRightPane(card);
                      }}
                      onNotify={onNotify}
                    />
                  )}
                  {activeTab.kind === 'bom' && (
                    <ExplodedBomPanel
                      task={task}
                      masterImage={masterConcept?.image || task.artifactImage}
                      onNotify={onNotify}
                    />
                  )}
                  {activeTab.kind === '3d' && (
                    <Jewelry3DPreviewPanel task={task} onNotify={onNotify} />
                  )}
                  {activeTab.kind === 'video' && (
                    <ProductVideoPanel
                      task={task}
                      masterImage={masterConcept?.image || task.artifactImage}
                      onNotify={onNotify}
                    />
                  )}
                </div>
              </div>
            )}
          </section>
        ) : (
          /* ==================== WHEN ALL TABS CLOSED: SLEEK BALANCED PROJECT GALLERY RAIL (NO HOLLOW WHITESPACE!) ==================== */
          <aside className="hidden lg:flex w-[320px] xl:w-[350px] shrink-0 border-l border-black/[0.07] bg-[#FAFAFB] flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-black/[0.06] flex items-center justify-between">
              <span className="text-[12px] font-semibold text-[#171717]">
                项目图稿与分层画布
              </span>
              <span className="text-[11px] text-[#9CA3AF]">{projectGallery.length} 张</span>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {/* Clickable Artwork Grid */}
              <div className="grid grid-cols-2 gap-2.5">
                {projectGallery.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => openImageInRightPane(g)}
                    className="group text-left rounded-xl overflow-hidden bg-white border border-black/[0.07] hover:border-[#2563EB]/50 hover:shadow-[0_4px_14px_rgba(0,0,0,0.06)] transition-all cursor-pointer"
                  >
                    <div className="aspect-[4/3] bg-[#F4F4F5] overflow-hidden">
                      <img
                        src={g.imageUrl}
                        alt={g.title}
                        className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-300"
                      />
                    </div>
                    <div className="px-2 py-1.5">
                      <div className="text-[11.5px] font-medium text-[#171717] truncate">
                        {g.title}
                      </div>
                      <div className="text-[10px] text-[#9CA3AF]">{g.tag} · 点此分层</div>
                    </div>
                  </button>
                ))}
              </div>

              {/* Project Color Palette & Specs */}
              {task.consistency.colorPalette.length > 0 && (
                <div className="space-y-2 pt-3 border-t border-black/[0.06]">
                  <div className="text-[11px] font-medium text-[#6B7280]">锁定色卡与约束</div>
                  <div className="flex flex-wrap gap-1.5">
                    {task.consistency.colorPalette.map((c) => (
                      <span
                        key={c.name}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white border border-black/[0.07] text-[11px] text-[#374151]"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-black/[0.1]"
                          style={{ backgroundColor: c.hex }}
                        />
                        {c.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Studio Launchers */}
              <div className="space-y-2 pt-3 border-t border-black/[0.06]">
                <div className="text-[11px] font-medium text-[#6B7280]">专业工坊</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { label: '国风艺术字', kind: 'typography' as const, icon: <Type className="w-3.5 h-3.5" /> },
                    { label: '多图打光', kind: 'lighting' as const, icon: <Sun className="w-3.5 h-3.5" /> },
                    { label: '3D 预演', kind: '3d' as const, icon: <Box className="w-3.5 h-3.5" /> },
                    { label: '展示视频', kind: 'video' as const, icon: <Film className="w-3.5 h-3.5" /> },
                  ].map((s) => (
                    <button
                      key={s.kind}
                      type="button"
                      onClick={() => openSpecialTab(s.kind)}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-xl bg-white border border-black/[0.07] hover:border-black/[0.2] text-[12px] text-[#374151] transition-colors cursor-pointer"
                    >
                      <span className="text-[#6B7280]">{s.icon}</span>
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* ==================== PRODUCT FEATURE PROFILE DRAWER (WORD P0: 产品特征档案与针对性纠偏) ==================== */}
      {showFeatureDrawer && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[1px] flex justify-end"
          onClick={() => setShowFeatureDrawer(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] bg-white h-full shadow-2xl border-l border-black/[0.08] flex flex-col"
          >
            <div className="px-5 py-4 border-b border-black/[0.07] flex items-center justify-between">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-[#171717]">
                <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
                产品特征档案（一致性控制）
              </div>
              <button
                type="button"
                onClick={() => setShowFeatureDrawer(false)}
                className="w-7 h-7 rounded-lg hover:bg-black/[0.05] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4 text-[#6B7280]" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-[12px]">
              <div className="p-3 rounded-xl bg-[#FAFAFB] border border-black/[0.07] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[#6B7280]">特征种子号（可复现锁定）</span>
                  <span className="font-mono font-semibold text-[#171717]">
                    Seed #{task.consistency.seedLock}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#6B7280]">参考图约束权重</span>
                  <span className="font-mono text-[#171717]">
                    {Math.round((task.consistency.refWeight || 0.85) * 100)}%
                  </span>
                </div>
              </div>

              {reviewOnlyMode && (
                <div className="px-3 py-2 rounded-xl bg-[#FEF3C7] border border-[#F59E0B]/30 text-[11.5px] text-[#92400E]">
                  审阅防误改模式：产品特征档案当前只读，避免误改设计师锁定参数；如需修改请先点顶部「切换编辑」。
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-[#6B7280] font-medium block">核心器型轮廓</label>
                <input
                  value={task.consistency.silhouette}
                  readOnly={reviewOnlyMode}
                  onChange={(e) => {
                    if (reviewOnlyMode) return;
                    onUpdateTask({
                      ...task,
                      consistency: { ...task.consistency, silhouette: e.target.value },
                    });
                  }}
                  className={`w-full px-3 py-2 rounded-xl border border-black/[0.09] outline-none ${
                    reviewOnlyMode
                      ? 'bg-[#F4F4F5] text-[#6B7280] cursor-not-allowed'
                      : 'bg-[#FAFAFB] focus:bg-white focus:border-[#2563EB]'
                  }`}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[#6B7280] font-medium block">纹样位置与结构关系</label>
                <input
                  value={task.consistency.motifPlacement}
                  readOnly={reviewOnlyMode}
                  onChange={(e) => {
                    if (reviewOnlyMode) return;
                    onUpdateTask({
                      ...task,
                      consistency: { ...task.consistency, motifPlacement: e.target.value },
                    });
                  }}
                  className={`w-full px-3 py-2 rounded-xl border border-black/[0.09] outline-none ${
                    reviewOnlyMode
                      ? 'bg-[#F4F4F5] text-[#6B7280] cursor-not-allowed'
                      : 'bg-[#FAFAFB] focus:bg-white focus:border-[#2563EB]'
                  }`}
                />
              </div>

              <div className="space-y-2">
                <div className="text-[#6B7280] font-medium">锁定主色卡</div>
                <div className="flex flex-wrap gap-1.5">
                  {(task.consistency.colorPalette || []).map((c) => (
                    <span
                      key={c.name}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAFAFB] border border-black/[0.08]"
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-black/[0.15]"
                        style={{ backgroundColor: c.hex }}
                      />
                      <span>{c.name}</span>
                      <span className="font-mono text-[10.5px] text-[#9CA3AF]">{c.hex}</span>
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[#6B7280] font-medium">不可变约束元素（生成/改图强制保留）</div>
                <div className="space-y-1.5">
                  {(task.consistency.immutableElements || []).map((el, idx) => (
                    <div
                      key={`${el}-${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[#FAFAFB] border border-black/[0.07]"
                    >
                      <span className="text-[#171717]">{el}</span>
                      {!reviewOnlyMode && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateTask({
                              ...task,
                              consistency: {
                                ...task.consistency,
                                immutableElements: task.consistency.immutableElements.filter(
                                  (_, i) => i !== idx
                                ),
                              },
                            })
                          }
                          className="text-[#9CA3AF] hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {!reviewOnlyMode && (
                  <div className="flex gap-1.5">
                    <input
                      value={newImmutableText}
                      onChange={(e) => setNewImmutableText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && newImmutableText.trim()) {
                          onUpdateTask({
                            ...task,
                            consistency: {
                              ...task.consistency,
                              immutableElements: [
                                ...(task.consistency.immutableElements || []),
                                newImmutableText.trim(),
                              ],
                            },
                          });
                          setNewImmutableText('');
                        }
                      }}
                      placeholder="添加不可变约束（如：碗口双线金边不变）"
                      className="flex-1 px-3 py-1.5 rounded-xl bg-white border border-black/[0.1] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newImmutableText.trim()) return;
                        onUpdateTask({
                          ...task,
                          consistency: {
                            ...task.consistency,
                            immutableElements: [
                              ...(task.consistency.immutableElements || []),
                              newImmutableText.trim(),
                            ],
                          },
                        });
                        setNewImmutableText('');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#171717] text-white cursor-pointer"
                    >
                      添加
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-3 border-t border-black/[0.07]">
                <div className="text-[#6B7280] font-medium">
                  针对失败原因快速纠偏（调整约束，避免重复抽卡）
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { label: '纹样变形纠偏', fix: '锁定核心纹样对称比例与线条完整度，禁止纹样拉伸变形，其余结构保持不变' },
                    { label: '釉色色偏纠偏', fix: `严格按锁定主色卡（${task.consistency.colorPalette.map((c) => c.name).join('、')}）校正发色，去除过饱和与偏灰` },
                    { label: '材质失真纠偏', fix: `强化「${task.materials.join(' / ')}」真实材质质感与自然漫反射光影，消除塑料感` },
                    { label: '三视图比例纠偏', fix: '严格对齐正视图、侧视图与背视图的器型高度、口径比例与纹样起止高度' },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        setComposerText(item.fix);
                        setShowFeatureDrawer(false);
                        onNotify(`已将「${item.label}」约束带入对话`);
                      }}
                      className="px-2.5 py-2 rounded-xl bg-[#FAFAFB] hover:bg-[#EFF6FF] hover:text-[#2563EB] border border-black/[0.08] text-left transition-colors cursor-pointer"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== REVISIONS & REVIEW PACKAGE DRAWER ==================== */}
      {showRevisionsDrawer && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[1px] flex justify-end"
          onClick={() => setShowRevisionsDrawer(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[420px] bg-white h-full shadow-2xl border-l border-black/[0.08] flex flex-col"
          >
            <div className="px-5 py-4 border-b border-black/[0.07] flex items-center justify-between gap-2">
              <div className="text-[14px] font-semibold text-[#171717]">审核批注与送审资料包</div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleExportReviewPackage}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#2563EB] text-[11.5px] font-medium cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  导出送审包
                </button>
                <button
                  type="button"
                  onClick={() => setShowRevisionsDrawer(false)}
                  className="w-7 h-7 rounded-lg hover:bg-black/[0.05] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4 text-[#6B7280]" />
                </button>
              </div>
            </div>
            <div className="p-4 border-b border-black/[0.06] space-y-2.5 bg-[#FAFAFB]">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newRevAuthor}
                  onChange={(e) => setNewRevAuthor(e.target.value)}
                  placeholder="提议人"
                  className="w-24 text-[12px] px-2.5 py-1.5 rounded-lg bg-white border border-black/[0.1] outline-none"
                />
                <StudioSelect
                  size="sm"
                  value={newRevRole}
                  onChange={(v) =>
                    setNewRevRole(
                      v as '公司初审' | '公司二审' | '博物馆初审' | '博物馆终审' | '设计师自记' | '样品反馈'
                    )
                  }
                  options={[
                    { value: '公司初审', label: '公司初审' },
                    { value: '公司二审', label: '公司二审' },
                    { value: '博物馆初审', label: '博物馆初审' },
                    { value: '博物馆终审', label: '博物馆终审' },
                    { value: '设计师自记', label: '设计师自记' },
                    { value: '样品反馈', label: '样品反馈' },
                  ]}
                  className="flex-1"
                />
              </div>
              {activeTab?.kind === 'image' && (
                <div className="text-[11px] text-[#6B7280]">
                  将自动绑定当前图稿：<span className="font-medium text-[#171717]">{activeTab.title}</span>
                  {selectionRect ? `（选区 ${Math.round(selectionRect.x)}%, ${Math.round(selectionRect.y)}%）` : ''}
                </div>
              )}
              <textarea
                rows={2}
                value={newRevContent}
                onChange={(e) => setNewRevContent(e.target.value)}
                placeholder="记录具体的结构、釉色或纹样修改意见..."
                className="w-full text-[12.5px] px-3 py-2 rounded-xl bg-white border border-black/[0.1] outline-none resize-none"
              />
              <button
                type="button"
                onClick={handleAddRevisionNote}
                className="w-full py-1.5 rounded-xl bg-[#171717] text-white text-[12px] font-medium hover:bg-[#333333] cursor-pointer"
              >
                登记审核/修改意见
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {(task.revisionNotes || []).length === 0 ? (
                <div className="text-center py-12 text-[12px] text-[#9CA3AF]">
                  暂无审核批注，可在此登记公司初审/二审及博物馆意见
                </div>
              ) : (
                (task.revisionNotes || []).map((rev) => (
                  <div
                    key={rev.id}
                    className={`p-3.5 rounded-xl border space-y-2 ${
                      rev.resolved
                        ? 'bg-[#FAFAFB] border-black/[0.05] opacity-60'
                        : 'bg-white border-black/[0.09]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#6B7280]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-[#F4F4F5] text-[#171717] font-medium shrink-0">
                          {rev.reviewStage || rev.source}
                        </span>
                        <span className="truncate">{rev.author || currentUserName}</span>
                      </div>
                      <span className="shrink-0">{rev.createdAt || rev.versionRef}</span>
                    </div>
                    {rev.boundAssetTitle && (
                      <div className="text-[10.5px] text-[#2563EB]">
                        绑定图稿：{rev.boundAssetTitle}
                        {rev.boundRegion ? ` · 区域(${rev.boundRegion})` : ''}
                      </div>
                    )}
                    <p className="text-[12.5px] text-[#262626] leading-relaxed">{rev.content}</p>
                    <div className="flex items-center justify-end gap-2">
                      {!rev.resolved && (
                        <>
                          {!reviewOnlyMode && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowRevisionsDrawer(false);
                                const matchedLayer =
                                  activeTab?.kind === 'image' && rev.boundRegion
                                    ? activeTab.layers.find((l) => l.name === rev.boundRegion) || null
                                    : null;
                                void executeDesignPrompt({
                                  prompt: rev.boundRegion
                                    ? `按审阅意见修改「${rev.boundRegion}」：${rev.content}`
                                    : `按审阅意见修改：${rev.content}`,
                                  explicitIntent: 'inpaint',
                                  targetImageUrl: activeTab?.kind === 'image' ? activeTab.imageUrl : undefined,
                                  targetLayer: matchedLayer,
                                });
                              }}
                              className="text-[11.5px] font-medium text-white bg-[#135B56] hover:bg-[#0B4A47] px-2.5 py-1 rounded-lg cursor-pointer"
                            >
                              一键让 AI 改稿
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setComposerText(rev.content);
                              setShowRevisionsDrawer(false);
                              onNotify('已带入对话框，可直接发送修改');
                            }}
                            className="text-[11.5px] font-medium text-[#2563EB] bg-[#EFF6FF] hover:bg-[#DBEAFE] px-2.5 py-1 rounded-lg cursor-pointer"
                          >
                            带入对话
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateTask({
                            ...task,
                            revisionNotes: (task.revisionNotes || []).map((r) =>
                              r.id === rev.id ? { ...r, resolved: !r.resolved } : r
                            ),
                          })
                        }
                        className="text-[11.5px] text-[#6B7280] hover:text-[#171717] px-2 py-1 rounded-lg bg-[#F4F4F5] cursor-pointer"
                      >
                        {rev.resolved ? '重新打开' : '标为已改'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== TASK SNAPSHOT HISTORY & ONE-CLICK ROLLBACK DRAWER ==================== */}
      {showSnapshotsDrawer && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex justify-end"
          onClick={() => setShowSnapshotsDrawer(false)}
        >
          <div
            className="w-full max-w-[440px] bg-white h-full shadow-2xl flex flex-col border-l border-black/[0.08]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-black/[0.07] flex items-center justify-between">
              <div>
                <h3 className="text-[14px] font-semibold text-[#171717] flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-[#135B56]" />
                  项目历史快照与一键回滚
                </h3>
                <p className="text-[11px] text-[#6B7280] mt-0.5">
                  每次修改都会自动留存完整快照（最近 20 版），误改可 1 秒恢复
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSnapshotsDrawer(false)}
                className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#171717] hover:bg-[#F4F4F5] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {loadingSnapshots ? (
                <div className="py-12 text-center text-xs text-[#8C877E] flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  正在读取历史快照...
                </div>
              ) : snapshots.length === 0 ? (
                <div className="py-12 text-center space-y-1">
                  <div className="text-xs font-medium text-[#525252]">暂无历史修改快照</div>
                  <div className="text-[11px] text-[#9CA3AF]">
                    后续每次改稿、批注或保存都会自动生成可回滚快照
                  </div>
                </div>
              ) : (
                snapshots.map((snap) => (
                  <div
                    key={snap.id}
                    className="rounded-2xl border border-black/[0.08] bg-[#FAFAFA] p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-[#171717] truncate">
                        {snap.actionLabel}
                      </div>
                      <div className="text-[11px] text-[#6B7280] mt-0.5">
                        操作人：{snap.operatorName} · 版本 r{snap.rev} · {snap.createdAt}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={rollingBackId === snap.id}
                      onClick={() => void handleRollbackToSnapshot(snap.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0B4A47] text-white text-[11px] font-medium shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {rollingBackId === snap.id ? '恢复中...' : '恢复到此版'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== FR-05 IN-WORKSPACE KNOWLEDGE PICKER DRAWER ==================== */}
      <KnowledgePickerDrawer
        open={showKnowledgeDrawer}
        assets={existingKnowledge}
        currentTaskTitle={task.title}
        currentCanvasImage={activeTab?.kind === 'image' ? activeTab.imageUrl : masterConcept?.image || task.artifactImage}
        onClose={() => setShowKnowledgeDrawer(false)}
        onImport={(asset, mode) => {
          applyImportedKnowledgeToTask(
            {
              title: asset.title,
              prompt: asset.prompt || `参考「${asset.title}」：${asset.designPhilosophy}`,
              image: asset.image,
              modelId: asset.modelId,
              museum: asset.museum,
              category: asset.category,
              tags: asset.tags,
            },
            mode,
            true
          );
          api.reuseKnowledge(asset.id).catch(() => {});
          setShowKnowledgeDrawer(false);
        }}
        onOpenFullKnowledge={onJumpToKnowledge}
      />

      {/* ==================== PROJECT ARCHIVE & SAMPLES DRAWER ==================== */}
      <ProjectAssetDrawer
        open={showContextDrawer}
        task={task}
        assets={projectGallery.map((g) => ({
          id: g.id,
          label: g.title,
          tag: g.tag,
          url: g.imageUrl,
          isLineart: g.isLineart,
        }))}
        revisionNotes={task.revisionNotes || []}
        currentUserName={currentUserName}
        onClose={() => setShowContextDrawer(false)}
        onHandoff={handleDrawerHandoff}
        onPreviewImage={(src, title) => setLightboxImage({ src, title })}
        onAddRevisionNote={(source, content) => {
          const note: RevisionNote = {
            id: `rev-${Date.now()}`,
            source,
            author: currentUserName,
            versionRef: `v${(task.versions?.length || 0) + 1}.0`,
            content,
            resolved: false,
            createdAt: '刚刚',
          };
          onUpdateTask({ ...task, revisionNotes: [note, ...(task.revisionNotes || [])] });
          onNotify('已记录修改意见');
        }}
        onToggleRevisionResolved={(noteId) =>
          onUpdateTask({
            ...task,
            revisionNotes: (task.revisionNotes || []).map((r) =>
              r.id === noteId ? { ...r, resolved: !r.resolved } : r
            ),
          })
        }
        onDeleteRevisionNote={(noteId) =>
          onUpdateTask({
            ...task,
            revisionNotes: (task.revisionNotes || []).filter((r) => r.id !== noteId),
          })
        }
        onApplyRevisionToCurrentStep={(note) => {
          setComposerText(note.content);
          setShowContextDrawer(false);
          onNotify('已将修改意见带入对话');
        }}
      />

      {/* ==================== ARCHIVE TO KNOWLEDGE MODAL ==================== */}
      {showArchiveKnowledgeModal && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-[400px] rounded-2xl bg-white border border-black/[0.08] shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-[14px] font-semibold text-[#171717]">沉淀至企业设计知识库</div>
              <button
                type="button"
                onClick={() => setShowArchiveKnowledgeModal(false)}
                className="text-[#9CA3AF] hover:text-[#171717] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <label className="text-[12px] text-[#6B7280]">可见范围</label>
              <StudioSelect
                value={knowledgePermission}
                onChange={(v) => setKnowledgePermission(v as PermissionScope)}
                options={[
                  { value: 'enterprise', label: '全公司设计师可见' },
                  { value: 'department', label: '本部门可见' },
                  { value: 'personal', label: '仅自己可见' },
                ]}
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowArchiveKnowledgeModal(false)}
                className="px-3.5 py-1.5 rounded-xl text-[12px] text-[#6B7280] hover:bg-[#F4F4F5] cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSaveToKnowledge}
                className="px-4 py-1.5 rounded-xl text-[12px] font-medium bg-[#171717] text-white hover:bg-[#333333] cursor-pointer"
              >
                确认入库
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== QUICK MODE ARCHIVE MODAL ==================== */}
      {showQuickArchiveModal && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-[400px] rounded-2xl bg-white border border-black/[0.08] shadow-2xl p-5 space-y-4">
            <div className="text-[14px] font-semibold text-[#171717]">归档至正式文创项目</div>
            <StudioSelect
              value={quickTargetTaskId}
              onChange={setQuickTargetTaskId}
              options={tasks.map((t) => ({ value: t.id, label: `${t.code} · ${t.title}` }))}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowQuickArchiveModal(false)}
                className="px-3.5 py-1.5 rounded-xl text-[12px] text-[#6B7280] hover:bg-[#F4F4F5] cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowQuickArchiveModal(false);
                  onArchiveQuickToProject(quickTargetTaskId);
                }}
                className="px-4 py-1.5 rounded-xl text-[12px] font-medium bg-[#171717] text-white hover:bg-[#333333] cursor-pointer"
              >
                确认归档
              </button>
            </div>
          </div>
        </div>
      )}

      {showExportModal && (
        <PsAiExportModal
          mode="photoshop"
          task={task}
          projectTitle={task.title}
          previewImage={activeTab?.imageUrl || masterConcept?.image || task.artifactImage}
          onClose={() => setShowExportModal(false)}
          onConfirmExport={(msg) => {
            setShowExportModal(false);
            onNotify(msg);
          }}
        />
      )}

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
