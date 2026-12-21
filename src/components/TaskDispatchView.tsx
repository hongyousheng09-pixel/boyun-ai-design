import React, { useState, useEffect } from 'react';
import {
  Plus,
  Send,
  ArrowUpRight,
  Clock,
  Shield,
  X,
  UserRoundPen,
  Search,
  Paperclip,
  Trash2,
  Pencil,
  Upload,
  Eye,
  Sparkles,
  Wand2,
  Loader2,
  RotateCcw,
  MessageSquare,
  Users,
  Check,
} from 'lucide-react';
import type { DesignStage, DesignTask, KnowledgeAsset, PilotDesigner, ProjectVisibilityScope, TaskStatus, UserRole } from '../types';
import { ImageLightbox } from './ImageLightbox';
import { StudioSelect } from './StudioSelect';
import { OutcomesGalleryView } from './OutcomesGalleryView';
import { getCategoryWorkflowPreset } from '../utils/workflowPresets';
import { api } from '../api';

interface TaskDispatchViewProps {
  tasks: DesignTask[];
  designers: PilotDesigner[];
  groups?: string[];
  currentRole: UserRole;
  currentDesignerId: string;
  currentUserName?: string;
  initialDesignerFilter?: string;
  onClearInitialDesignerFilter?: () => void;
  onOpenInWorkbench: (taskId: string, stage?: DesignStage) => void;
  onCreateTask: (newTask: DesignTask) => void;
  onReassignTask: (taskId: string, newAssigneeIds: string[]) => void;
  onUpdateTaskStatus: (taskId: string, status: TaskStatus) => void;
  onUpdateTask: (updated: DesignTask) => void;
  onDeleteTask: (taskId: string) => void;
  onRestoreTask?: (restored: DesignTask) => void;
  onClearSampleData?: () => void;
  onArchiveToKnowledge?: (asset: KnowledgeAsset) => void;
  onNotify?: (msg: string) => void;
}

const STAGE_META: Record<DesignStage, { label: string; idx: number }> = {
  lineart: { label: '素材与线稿', idx: 1 },
  concept: { label: '概念生成', idx: 2 },
  deepen: { label: '深化出图', idx: 3 },
  archive: { label: '导出与沉淀', idx: 4 },
};

const PROTOTYPE_PRESETS = [
  {
    name: '南宋龙泉窑粉青釉刻莲瓣纹碗',
    museum: '浙江省博物馆',
    dynasty: '南宋',
    artifactImage: '/assets/artifact_celadon.jpg',
    lineartImage: '/assets/lineart_celadon.jpg',
    defaultConcept: '/assets/concept_celadon_a.jpg',
    multiview: '/assets/multiview_celadon.jpg',
    packaging: '/assets/packaging_celadon.jpg',
  },
  {
    name: '唐葡萄花鸟纹银香囊',
    museum: '陕西历史博物馆',
    dynasty: '盛唐',
    artifactImage: '/assets/artifact_tang_sachet.jpg',
    lineartImage: '/assets/lineart_tang_sachet.jpg',
    defaultConcept: '/assets/jewelry_tang_sachet.jpg',
    multiview: '/assets/jewelry_tang_sachet.jpg',
    packaging: '/assets/packaging_celadon.jpg',
  },
  {
    name: '北宋青绿山水长卷意象',
    museum: '故宫博物院公共纹样',
    dynasty: '北宋',
    artifactImage: '/assets/concept_landscape_tea.jpg',
    lineartImage: '/assets/lineart_celadon.jpg',
    defaultConcept: '/assets/concept_landscape_tea.jpg',
    multiview: '/assets/concept_landscape_tea.jpg',
    packaging: '/assets/packaging_celadon.jpg',
  },
];

export const TaskDispatchView: React.FC<TaskDispatchViewProps> = ({
  tasks,
  designers,
  groups = [],
  currentRole,
  currentDesignerId,
  currentUserName = '张总监',
  initialDesignerFilter = 'all',
  onClearInitialDesignerFilter,
  onOpenInWorkbench,
  onCreateTask,
  onReassignTask,
  onUpdateTaskStatus,
  onUpdateTask,
  onDeleteTask,
  onRestoreTask,
  onClearSampleData,
  onArchiveToKnowledge,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'projects' | 'outcomes'>('projects');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [showTrashDrawer, setShowTrashDrawer] = useState(false);
  const [trashedItems, setTrashedItems] = useState<
    {
      id: string;
      title: string;
      code: string;
      museum: string;
      category: string;
      deletedAt: string;
      deletedBy: string;
      task: DesignTask;
    }[]
  >([]);
  const [loadingTrash, setLoadingTrash] = useState(false);

  const loadTrashedTasks = async () => {
    if (currentRole !== 'lead') return;
    setLoadingTrash(true);
    try {
      const res = await api.getTrashedTasks();
      setTrashedItems(res.trashed || []);
    } catch {
      // ignore
    } finally {
      setLoadingTrash(false);
    }
  };

  useEffect(() => {
    if (currentRole === 'lead') {
      void loadTrashedTasks();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentRole, tasks.length]);
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [designerFilter, setDesignerFilter] = useState<string>(initialDesignerFilter);

  useEffect(() => {
    if (initialDesignerFilter && initialDesignerFilter !== 'all') {
      setOnlyMine(false);
      setDesignerFilter(initialDesignerFilter);
      onClearInitialDesignerFilter?.();
    }
  }, [initialDesignerFilter]);
  const [searchText, setSearchText] = useState('');
  const [onlyMine, setOnlyMine] = useState<boolean>(false);
  const [showCreateDrawer, setShowCreateDrawer] = useState<boolean>(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [reassigningTaskId, setReassigningTaskId] = useState<string | null>(null);
  const [reassignDraftIds, setReassignDraftIds] = useState<string[]>([]);
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState<string | null>(null);
  const [meetingNotesFile, setMeetingNotesFile] = useState<string>('');
  const [meetingNotesUrl, setMeetingNotesUrl] = useState<string>('');
  const [uploadingMeetingFile, setUploadingMeetingFile] = useState<boolean>(false);
  const [customArtifactUrl, setCustomArtifactUrl] = useState<string | null>(null);
  const [customArtifactName, setCustomArtifactName] = useState<string>('');
  const [customMuseumName, setCustomMuseumName] = useState<string>('浙江省博物馆');
  const [customDynasty, setCustomDynasty] = useState<string>('');
  const [customColorPalette, setCustomColorPalette] = useState<{ name: string; hex: string }[] | null>(null);
  const [readyPrompt, setReadyPrompt] = useState<string>('');
  const [analyzingArtifact, setAnalyzingArtifact] = useState(false);
  const [polishingBrief, setPolishingBrief] = useState(false);
  const [analyzeStatusMsg, setAnalyzeStatusMsg] = useState<string>('');
  const [previewLightbox, setPreviewLightbox] = useState<{ src: string; title: string } | null>(null);

  const CATEGORY_SPEC_PRESETS: { match: RegExp; materials: string; constraints: string }[] = [
    {
      match: /茶具|陶瓷|摆件|瓷|壶|杯/,
      materials: '高温青白瓷、釉下矿物彩绘、仿古泥金描边、天然胡桃木配件',
      constraints: '快客壶约 108×92×118mm、品茗杯约 62×50mm，烧制公差 ±1.5mm；需输出同源三视图与 300DPI 分层 PSD',
    },
    {
      match: /饰品|耳饰|耳坠|吊坠|胸针|项链|香囊/,
      materials: 'S925 银镀 18K 哑光古金、古法花丝镂空镶嵌、天然青白玉水滴珠',
      constraints: '单只总长约 46mm、克重 ≤4.5g，防过敏防勾丝倒角；需输出 3D 预演结构与分层精修图',
    },
    {
      match: /礼盒|包装|天地盖|艺术字/,
      materials: '1200g 灰板裱 150g 艺术特种纸、局部烫哑光古金、高密度 EVA / 缎面内托',
      constraints: '盒盖套接间隙 0.8~1.2mm，预留 3mm 出血与刀模线；需输出 AI 矢量刀模与 PS 立体样机',
    },
    {
      match: /书签|文具|折扇|镇纸/,
      materials: '0.5mm 腐蚀镂空 H62 黄铜镀古金、局部半透冷珐琅填色、手工真丝流苏挂绳',
      constraints: '外廓约 130×36mm、边角全圆角防割处理；需输出闭合 AI 矢量线稿与 300DPI 分层 PSD',
    },
    {
      match: /冰箱贴|金属|徽章|香插/,
      materials: '仿古镀金锌合金压铸、半透矿物冷珐琅填釉、背嵌强力钕铁硼磁铁',
      constraints: '外径约 68mm、厚度 4.5mm、压铸公差 ±0.15mm；需输出 AI 矢量线稿与分层 PSD',
    },
  ];

  const handleCategoryChange = (nextCat: string) => {
    setCategory(nextCat);
    const matched = CATEGORY_SPEC_PRESETS.find((p) => p.match.test(nextCat));
    if (matched) {
      setMaterials(matched.materials);
      setConstraints(matched.constraints);
    }
    const artName = customArtifactName.trim() || PROTOTYPE_PRESETS[presetIdx]?.name || '馆藏文物';
    if (!title.trim() || title.includes('·')) {
      const prefix = artName.slice(0, 10);
      const shortCat = nextCat.split('/')[0].trim();
      setTitle(`${prefix} · ${shortCat}文创设计`);
    }
    // Automatically refresh readyPrompt if it already existed so category & prompt stay 100% aligned
    if (readyPrompt.trim()) {
      const mText = matched?.materials || materials;
      setReadyPrompt(
        `${customDynasty || '馆藏'}${artName}灵感「${nextCat}」文创产品设计，核心材质：${mText}，保留文物经典器型轮廓与核心纹样比例，现代极简国风审美，博物馆级高端文创产品棚拍，暖米白石材展台，柔光箱漫反射自然光影，8K 超清材质细节`
      );
    }
  };

  const handleAiOptimizeBriefAndPrompt = async (mode: 'polish_all' | 'prompt_only') => {
    setPolishingBrief(true);
    const artName = customArtifactName.trim() || PROTOTYPE_PRESETS[presetIdx]?.name || '馆藏文物';
    const museumName = customMuseumName.trim() || PROTOTYPE_PRESETS[presetIdx]?.museum || '博物馆';
    try {
      const sys =
        mode === 'polish_all'
          ? `你是资深博物馆文创设计总监。请根据立项信息，仅输出一个合法 JSON 对象（不要多余文字或 Markdown 围栏）：` +
            `{"title":"优化后的项目名称(14-24字)","materials":"优化后的材质与工艺(用顿号分隔)","constraints":"精准的尺寸公差与PS/AI交付要求","brief":"专业润色后的设计方向说明(60-110字)","imagePrompt":"可直接交给 AI 生图引擎执行的专业中文棚拍生图提示词(70-130字，含主体、纹样、材质、展台、光影、构图)"}`
          : `你是顶级博物馆文创 AI 生图提示词专家。请仅输出一条可直接交给生图引擎执行的专业中文棚拍提示词（不要引号、不要前缀解释、70-130字，包含器型结构、纹样转译、材质质感、展台光影、8K高清细节）。`;

      const userMsg =
        `文物原型：${artName}（${customDynasty || '传统馆藏'} · ${museumName}）\n` +
        `文创品类：${category}\n` +
        `当前材质工艺：${materials}\n` +
        `当前尺寸要求：${constraints}\n` +
        `主管/设计师输入的设计方向想法：${brief.trim() || `将「${artName}」转译为现代高质感${category}文创产品`}`;

      const res = await api.aiChat({
        taskTitle: title || artName,
        museum: museumName,
        artifactName: artName,
        dynasty: customDynasty || '传统',
        category,
        modelId: 'chatgpt',
        modelVersion: 'gpt-6.3-astra',
        systemInstruction: sys,
        messages: [{ role: 'user', content: userMsg }],
      });

      const raw = (res.reply || '').trim();
      if (mode === 'polish_all') {
        const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
        const jm = cleaned.match(/\{[\s\S]*\}/);
        if (jm) {
          const parsed = JSON.parse(jm[0]);
          if (parsed.title) setTitle(parsed.title);
          if (parsed.materials) setMaterials(parsed.materials);
          if (parsed.constraints) setConstraints(parsed.constraints);
          if (parsed.brief) setBrief(parsed.brief);
          if (parsed.imagePrompt) setReadyPrompt(parsed.imagePrompt);
          setAnalyzeStatusMsg('已按当前品类与设计方向完成 AI 美化、工艺优化与提示词生成');
        } else if (raw) {
          setBrief(raw);
        }
      } else if (raw) {
        setReadyPrompt(raw.replace(/^提示词[：:]\s*/, '').replace(/^["「]|["」]$/g, ''));
        setAnalyzeStatusMsg('已生成专属生图提示词，设计师接单后进工作台可一键直出图');
      }
    } catch {
      const fallbackPrompt = `${customDynasty || '馆藏'}${artName}灵感「${category}」高端文创产品，${brief.trim() ? `${brief.trim()}，` : ''}采用${materials}工艺，严格保留原器经典轮廓与核心纹样比例，博物馆级商业静物棚拍，暖米白石材展台，柔光箱漫反射主光，细腻釉面/金属质感，8K超清细节`;
      setReadyPrompt(fallbackPrompt);
      setAnalyzeStatusMsg('已按当前品类与材质生成标准生图提示词');
    } finally {
      setPolishingBrief(false);
    }
  };

  const runArtifactAiAutofill = async (url: string, filename = '', dataUrl?: string) => {
    setAnalyzingArtifact(true);
    setAnalyzeStatusMsg('AI 正在识别文物器型、朝代与工艺并自动填写表单...');
    try {
      const res = await api.aiAnalyzeArtifact({
        imageUrl: url.startsWith('blob:') ? '' : url,
        imageDataUrl: dataUrl,
        filename,
      });
      const a = res.analysis;
      if (a) {
        if (a.artifactName) setCustomArtifactName(a.artifactName);
        if (a.museum) setCustomMuseumName(a.museum);
        if (a.dynasty) setCustomDynasty(a.dynasty);
        if (a.title) setTitle(a.title);
        if (a.category) {
          setCategory(a.category);
          setCustomCategories((prev) => (prev.includes(a.category!) ? prev : [...prev, a.category!]));
        }
        if (a.materials) setMaterials(a.materials);
        if (a.constraints) setConstraints(a.constraints);
        if (a.brief) setBrief(a.brief);
        if (a.imagePrompt) setReadyPrompt(a.imagePrompt);
        if (Array.isArray(a.colorPalette) && a.colorPalette.length > 0) {
          setCustomColorPalette(a.colorPalette);
        }
        setAnalyzeStatusMsg(`已由 ${res.modelUsed} 自动识别并填好全部项目字段与生图提示词（可随时微调）`);
      }
    } catch (err) {
      setAnalyzeStatusMsg(err instanceof Error ? `识图未完成：${err.message}` : '识图失败，可手动填写');
    } finally {
      setAnalyzingArtifact(false);
    }
  };

  const assignableDesigners = designers.filter((d) => d.status === 'active');
  const defaultAssigneeId =
    assignableDesigners.find((d) => d.role === 'designer')?.id ??
    assignableDesigners[0]?.id ??
    designers[0]?.id ??
    'd-01';

  // Form state
  const [presetIdx, setPresetIdx] = useState(0);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('冰箱贴 / 金属文创');
  const [customCategories, setCustomCategories] = useState<string[]>([
    '冰箱贴 / 金属文创',
    '饰品 / 鎏金耳饰',
    '礼盒包装 / 艺术字',
    '茶具器物 / 陶瓷摆件',
    '国风文具 / 书签折扇',
  ]);
  const [addingCustomCat, setAddingCustomCat] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');
  const [materials, setMaterials] = useState('仿古镀金锌合金、半透冷珐琅');
  const [constraints, setConstraints] = useState('外径 68mm，保留核心纹样比例；需输出 Ai 矢量线稿与 PS 分层稿');
  const [brief, setBrief] = useState('');
  const [assigneeIds, setAssigneeIds] = useState<string[]>([defaultAssigneeId]);
  const [priority, setPriority] = useState<'高' | '中' | '普通'>('高');
  const [authScope, setAuthScope] = useState<'project_only' | 'enterprise_shared'>('project_only');
  const [visibilityScope, setVisibilityScope] = useState<ProjectVisibilityScope>('group_shared');
  const [dueDate, setDueDate] = useState('2026-12-22');
  const [startStageMode, setStartStageMode] = useState<'auto' | 'lineart' | 'concept' | 'deepen'>('auto');

  const isLead = currentRole === 'lead';
  const isReviewer = currentRole === 'reviewer';
  const canSeeAll = isLead || isReviewer;
  const getDesigner = (id: string) => designers.find((d) => d.id === id) ?? designers[0];
  const getTaskAssigneeIds = (t: DesignTask): string[] => {
    const raw = Array.isArray(t.assigneeIds) && t.assigneeIds.length > 0 ? t.assigneeIds : [t.assigneeId];
    return Array.from(new Set(raw.filter(Boolean)));
  };
  const toggleFormAssignee = (id: string) => {
    setAssigneeIds((prev) => {
      if (prev.includes(id)) {
        // Non-lead creator always remains primary owner; keep at least 1 assignee
        if (!isLead && id === currentDesignerId) return prev;
        if (prev.length <= 1) return prev;
        return prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  };
  const allGroups = Array.from(new Set([...groups, ...designers.map((d) => d.group)]));

  const filteredTasks = tasks.filter((t) => {
    const taskIds = getTaskAssigneeIds(t);
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    if (onlyMine && !taskIds.includes(currentDesignerId)) return false;
    if (canSeeAll && !onlyMine && designerFilter !== 'all' && !taskIds.includes(designerFilter)) return false;
    if (canSeeAll && groupFilter !== 'all' && !taskIds.some((id) => getDesigner(id)?.group === groupFilter)) return false;
    if (searchText.trim()) {
      const q = searchText.trim().toLowerCase();
      const memberNames = taskIds.map((id) => getDesigner(id)?.name || '').join(' ');
      if (!`${t.title} ${t.museum} ${t.artifactName} ${t.code} ${t.category} ${memberNames}`.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  const openCreateModal = () => {
    setEditingTaskId(null);
    setPresetIdx(0);
    setTitle('');
    setCategory('冰箱贴 / 金属文创');
    setMaterials('仿古镀金锌合金、半透冷珐琅');
    setConstraints('外径 68mm，保留核心纹样比例；需输出 Ai 矢量线稿与 PS 分层稿');
    setBrief('');
    setAssigneeIds([isLead ? defaultAssigneeId : currentDesignerId || defaultAssigneeId]);
    setPriority('高');
    setAuthScope('project_only');
    setVisibilityScope('group_shared');
    setDueDate('2026-12-22');
    setMeetingNotesFile('');
    setMeetingNotesUrl('');
    setCustomArtifactUrl(null);
    setCustomArtifactName('');
    setCustomDynasty('');
    setCustomColorPalette(null);
    setReadyPrompt('');
    setAnalyzeStatusMsg('');
    setAddingCustomCat(false);
    setNewCatInput('');
    setShowCreateDrawer(true);
  };

  const openEditModal = (t: DesignTask) => {
    setEditingTaskId(t.id);
    setTitle(t.title);
    setCategory(t.category);
    if (!customCategories.includes(t.category)) {
      setCustomCategories((prev) => [...prev, t.category]);
    }
    setAddingCustomCat(false);
    setNewCatInput('');
    setMaterials(t.materials.join('、'));
    setConstraints(t.constraints);
    setBrief(t.brief);
    setAssigneeIds(getTaskAssigneeIds(t));
    setPriority(t.priority);
    setAuthScope(t.authScope);
    setVisibilityScope(t.visibilityScope || (t.authScope === 'enterprise_shared' ? 'public_shared' : 'group_shared'));
    setDueDate(t.dueDate);
    setMeetingNotesFile(t.meetingNotesFile || '');
    setMeetingNotesUrl(t.meetingNotesUrl || '');
    setCustomArtifactUrl(t.artifactImage);
    setCustomArtifactName(t.artifactName);
    setCustomMuseumName(t.museum);
    setShowCreateDrawer(true);
  };

  const handleDispatchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedAssigneeIds =
      assigneeIds.length > 0 ? assigneeIds : [isLead ? defaultAssigneeId : currentDesignerId || defaultAssigneeId];
    const primaryAssigneeId = resolvedAssigneeIds[0];
    if (editingTaskId) {
      const target = tasks.find((t) => t.id === editingTaskId);
      if (target) {
        onUpdateTask({
          ...target,
          title: title.trim() || target.title,
          category,
          materials: materials.split(/[、,，]/).map((s) => s.trim()).filter(Boolean),
          constraints,
          brief: brief.trim() || target.brief,
          assigneeId: primaryAssigneeId,
          assigneeIds: resolvedAssigneeIds,
          ownerGroup: getDesigner(primaryAssigneeId)?.group || target.ownerGroup,
          visibilityScope,
          priority,
          authScope,
          dueDate,
          artifactImage: customArtifactUrl || target.artifactImage,
          artifactFileName: customArtifactUrl
            ? customArtifactName.trim() || target.artifactFileName
            : target.artifactFileName,
          meetingNotesFile: meetingNotesFile || undefined,
          meetingNotesUrl: meetingNotesUrl || undefined,
        });
      }
      setShowCreateDrawer(false);
      setEditingTaskId(null);
      return;
    }
    const preset = PROTOTYPE_PRESETS[presetIdx];
    const finalArtifactImg = customArtifactUrl || preset.artifactImage;
    const finalArtifactName = customArtifactName.trim() || preset.name;
    const finalMuseum = customArtifactUrl ? customMuseumName : preset.museum;
    const nextNum = 41 + tasks.length;
    const finalTitle = title.trim() || `${finalArtifactName.slice(0, 8)} · ${category.split('/')[0].trim()}`;
    const workflowPreset = getCategoryWorkflowPreset(category, finalTitle);
    const initialStage: DesignStage =
      startStageMode === 'auto' ? workflowPreset.recommendedStartStage : startStageMode;
    const newTask: DesignTask = {
      id: `task-${Date.now()}`,
      code: `BY-2026-0${nextNum}`,
      title: finalTitle,
      museum: finalMuseum,
      artifactName: finalArtifactName,
      dynasty: customDynasty || preset.dynasty,
      authScope,
      category,
      materials: materials.split(/[、,，]/).map((s) => s.trim()).filter(Boolean),
      constraints,
      brief:
        brief.trim() ||
        `基于「${finalArtifactName}」提取核心器型与装饰纹样，结合 ${materials} 完成线稿、概念方案与多视角深化出图。`,
      meetingNotesFile: meetingNotesFile || undefined,
      meetingNotesUrl: meetingNotesUrl || undefined,
      assigneeId: primaryAssigneeId,
      assigneeIds: resolvedAssigneeIds,
      ownerGroup: getDesigner(primaryAssigneeId)?.group || '文创综合组',
      visibilityScope,
      dispatchedBy: currentUserName,
      dispatchedAt: '刚刚',
      dueDate,
      priority,
      status: 'pending',
      stage: initialStage,
      artifactImage: finalArtifactImg,
      artifactFileName: customArtifactUrl ? `${finalArtifactName}.png` : undefined,
      defaultArtifactImage: finalArtifactImg,
      lineartImage: customArtifactUrl ? '' : preset.lineartImage,
      concepts: [
        {
          id: `c-${Date.now()}`,
          title: customArtifactUrl ? '项目原图与初始方向' : '初始参考方向',
          styleTag: category,
          image: customArtifactUrl || preset.defaultConcept,
          modelId: workflowPreset.recommendedModel,
          prompt:
            readyPrompt.trim() ||
            `${finalArtifactName}灵感文创，${category}，材质：${materials}，博物馆文创高端棚拍`,
          seed: Math.floor(10000000 + Math.random() * 89999999),
          aspectRatio: '1:1',
          createdAt: '刚刚',
          isMaster: true,
        },
      ],
      consistency: {
        locked: false,
        masterConceptId: '',
        silhouette: '选定主方案后自动提取器型轮廓约束',
        motifPlacement: `保留 ${finalArtifactName} 核心纹样排布`,
        colorPalette:
          customColorPalette && customColorPalette.length > 0
            ? customColorPalette
            : [
                { name: '主釉色', hex: '#4E7D75' },
                { name: '仿古金', hex: '#B89352' },
              ],
        materialFinish: materials,
        immutableElements: ['文物核心纹样比例不可变形', '预留 PS/Ai 精修分层'],
        seedLock: Math.floor(10000000 + Math.random() * 89999999),
        refWeight: 0.85,
      },
      multiviewImage: customArtifactUrl || preset.multiview,
      packagingImage: customArtifactUrl || preset.packaging,
      inpaintBeforeImage: customArtifactUrl || preset.defaultConcept,
      inpaintAfterImage: customArtifactUrl || preset.defaultConcept,
      versions: [],
      baselineLineartHours: 4.0,
      actualLineartHours: 0.8,
      baselineDeepenHours: 8.0,
      actualDeepenHours: 2.5,
    };
    onCreateTask(newTask);
    setShowCreateDrawer(false);
    setTitle('');
    setBrief('');
    setMeetingNotesFile('');
    setMeetingNotesUrl('');
    if (!isLead) {
      window.setTimeout(() => onOpenInWorkbench(newTask.id), 120);
    }
  };

  return (
    <div className="w-full px-6 md:px-8 xl:px-10 2xl:px-12 py-8 space-y-7">
      {/* Editorial Studio Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#1C1917]/[0.065]">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.2em] uppercase text-[#B08948] mb-1.5">
            <span className="w-5 h-[1.5px] bg-[#B08948]/70 rounded-full" />
            PROJECT ARCHIVE
          </div>
          <h1 className="text-[30px] font-serif-cn font-semibold tracking-tight text-[#1A1816] leading-tight">
            {isLead ? '项目与任务' : isReviewer ? '待审阅项目' : '我的设计项目'}
          </h1>
          <p className="text-[13px] text-[#7A756D] mt-1.5">
            {isLead
              ? `共 ${tasks.length} 个在档文创项目 · 支持立项建档、任务转派与进度追踪`
              : isReviewer
                ? `共 ${tasks.length} 个在档项目 · 只读审阅模式，可进入画布扎图钉批注`
                : `当前展示派发给你的 ${tasks.length} 个文创项目`}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          <div className="hidden 2xl:flex items-center gap-3.5 px-3.5 py-2 rounded-2xl bg-white/75 border border-[#1C1917]/[0.06] text-xs text-[#6E6A63] whitespace-nowrap shrink-0">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-[#C49340]" />
              进行中 <strong className="font-mono text-[#1A1816]">{tasks.filter((t) => t.status === 'in_progress').length}</strong>
            </span>
            <span className="w-px h-3.5 bg-[#1C1917]/10" />
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-[#949895]" />
              待开始 <strong className="font-mono text-[#1A1816]">{tasks.filter((t) => t.status === 'pending').length}</strong>
            </span>
            <span className="w-px h-3.5 bg-[#1C1917]/10" />
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-[#135B56]" />
              已交付 <strong className="font-mono text-[#1A1816]">{tasks.filter((t) => t.status === 'completed').length}</strong>
            </span>
          </div>

          {isLead && (
            <button
              type="button"
              onClick={() => {
                setShowTrashDrawer(true);
                void loadTrashedTasks();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#1C1917]/[0.1] bg-white hover:border-[#135B56]/40 hover:text-[#135B56] text-xs font-medium text-[#5C5954] cursor-pointer transition-colors whitespace-nowrap shrink-0"
              title="误删项目可在此一键恢复"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              回收站
              {trashedItems.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-[#FEF2F2] text-[#B91C1C] text-[10px] font-semibold">
                  {trashedItems.length}
                </span>
              )}
            </button>
          )}

          {isLead &&
            onClearSampleData &&
            tasks.some((t) => ['task-01', 'task-02', 'task-03', 'task-04'].includes(t.id)) && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('确认清空初始预置的 4 个参考项目与 6 条参考知识库条目，仅保留真实新建的项目与数据？')) {
                    onClearSampleData();
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#1C1917]/[0.1] bg-white hover:border-[#B91C1C]/40 hover:text-[#B91C1C] text-xs font-medium text-[#5C5954] cursor-pointer transition-colors whitespace-nowrap shrink-0"
                title="清空初始预置参考条目，保留真实新建项目"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                清空预置参考
              </button>
            )}

          <div className="inline-flex p-1 rounded-xl bg-[#EFECE5] border border-[#1C1917]/[0.06] text-xs shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('projects')}
              className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer transition-all ${
                viewMode === 'projects' ? 'bg-white text-[#1A1816] shadow-2xs' : 'text-[#656A67] hover:text-[#1A1816]'
              }`}
            >
              项目列表
            </button>
            <button
              type="button"
              onClick={() => setViewMode('outcomes')}
              className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer transition-all ${
                viewMode === 'outcomes' ? 'bg-white text-[#135B56] shadow-2xs' : 'text-[#656A67] hover:text-[#1A1816]'
              }`}
            >
              跨项目成果总览
            </button>
          </div>

          {!isReviewer && (
            <button
              onClick={openCreateModal}
              className="studio-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" />
              {isLead ? '新建项目并派发' : '自建项目直接开画'}
            </button>
          )}
        </div>
      </div>

      {viewMode === 'outcomes' ? (
        <OutcomesGalleryView
          tasks={tasks}
          designers={designers}
          groups={groups}
          currentRole={currentRole}
          currentUserName={currentUserName}
          onOpenInWorkbench={(tid) => onOpenInWorkbench(tid)}
          onArchiveToKnowledge={onArchiveToKnowledge}
          onNotify={onNotify}
        />
      ) : (
        <>

      {/* Frosted Editorial Filter Command Bar */}
      <div className="studio-toolbar rounded-2xl p-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Status Segmented Rail */}
        <div className="inline-flex items-center gap-1 bg-[#EFECE5]/90 p-1 rounded-xl">
          {(
            [
              { id: 'all', label: '全部', count: tasks.length },
              { id: 'pending', label: '待开始', count: tasks.filter((t) => t.status === 'pending').length },
              { id: 'in_progress', label: '进行中', count: tasks.filter((t) => t.status === 'in_progress').length },
              { id: 'completed', label: '已完成', count: tasks.filter((t) => t.status === 'completed').length },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                statusFilter === tab.id
                  ? 'bg-white text-[#1A1816] shadow-[0_1px_3px_rgba(28,25,23,0.08)]'
                  : 'text-[#6E6A63] hover:text-[#1A1816]'
              }`}
            >
              {tab.label}
              <span
                className={`text-[11px] font-mono ${
                  statusFilter === tab.id ? 'text-[#135B56] font-semibold' : 'text-[#8C877E]'
                }`}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* Group + Designer + Search */}
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {canSeeAll && (
            <>
              <StudioSelect
                value={groupFilter}
                onChange={(val) => setGroupFilter(val)}
                className="min-w-[128px]"
                options={[
                  { value: 'all', label: '全部设计组' },
                  ...allGroups.map((g) => ({ value: g, label: g })),
                ]}
              />

              <StudioSelect
                value={designerFilter}
                onChange={(val) => {
                  setOnlyMine(false);
                  setDesignerFilter(val);
                }}
                className="min-w-[140px]"
                options={[
                  { value: 'all', label: '全部设计师' },
                  ...designers.map((d) => {
                    const inProg = tasks.filter(
                      (t) => t.assigneeId === d.id && t.status === 'in_progress'
                    ).length;
                    const pend = tasks.filter(
                      (t) => t.assigneeId === d.id && t.status === 'pending'
                    ).length;
                    return {
                      value: d.id,
                      label: d.name,
                      avatar: d.avatarInitials,
                      sublabel:
                        inProg > 0
                          ? `${d.group} · ${inProg} 进行中`
                          : pend > 0
                            ? `${d.group} · ${pend} 待开始`
                            : d.group,
                    };
                  }),
                ]}
              />
            </>
          )}

          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#8C877E] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="搜索项目、文物或博物馆..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-white border border-[#1C1917]/[0.08] text-xs placeholder:text-[#9C978E] focus:outline-none focus:border-[#135B56] shadow-[0_1px_2px_rgba(28,25,23,0.02)]"
            />
          </div>
        </div>
      </div>

      {/* Museum Gallery Project Cards */}
      <div className="grid grid-cols-1 xl:grid-cols-2 min-[1920px]:grid-cols-3 gap-6">
        {filteredTasks.map((task) => {
          const taskAssigneeIds = getTaskAssigneeIds(task);
          const assignedMembers = taskAssigneeIds
            .map((id) => designers.find((d) => d.id === id))
            .filter((d): d is PilotDesigner => Boolean(d));
          const membersList = assignedMembers.length > 0 ? assignedMembers : [getDesigner(task.assigneeId)];
          const stageInfo = STAGE_META[task.stage];

          return (
            <div
              key={task.id}
              className="group studio-card studio-card-hover rounded-[22px] overflow-hidden flex flex-col"
            >
              <div className="p-6 flex gap-5">
                {/* Large Crisp Museum Artwork Cover */}
                <div
                  onClick={() => onOpenInWorkbench(task.id)}
                  className="relative w-40 h-40 rounded-2xl overflow-hidden bg-[#F2EFE9] shrink-0 cursor-pointer ring-1 ring-black/[0.06]"
                >
                  <img
                    src={task.concepts[0]?.image || task.artifactImage}
                    alt={task.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
                  />
                  {task.authScope === 'project_only' && (
                    <span
                      title="馆方项目授权素材"
                      className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#1A1D1C]/65 backdrop-blur-md text-white/95"
                    >
                      <Shield className="w-2.5 h-2.5 text-[#DFC082]" /> 馆方授权
                    </span>
                  )}
                </div>

                {/* Clean Editorial Info */}
                <div className="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] text-[#8E9390] font-medium tracking-wide truncate inline-flex items-center gap-1.5">
                        <span className="truncate">{task.museum} · {task.category}</span>
                        {(() => {
                          const vScope = task.visibilityScope || (task.authScope === 'enterprise_shared' ? 'public_shared' : 'group_shared');
                          const gName = task.ownerGroup || membersList[0]?.group || '';
                          return (
                            <span
                              title={
                                vScope === 'public_shared'
                                  ? '全员公共共享（跨组只读可参考）'
                                  : vScope === 'assignees_only'
                                    ? '仅指派协作者与主管可见（同组隔离）'
                                    : `组内共享 · 跨组隔离（仅「${gName || '本组'}」可见）`
                              }
                              className={`shrink-0 px-1.5 py-0.2 rounded-full text-[10px] font-medium border ${
                                vScope === 'public_shared'
                                  ? 'bg-[#EEF2FF] text-[#3730A3] border-[#C7D2FE]'
                                  : vScope === 'assignees_only'
                                    ? 'bg-[#F5F5F4] text-[#57534E] border-black/10'
                                    : 'bg-[#E9F3F1] text-[#135B56] border-[#135B56]/20'
                              }`}
                            >
                              {vScope === 'public_shared'
                                ? '公共共享'
                                : vScope === 'assignees_only'
                                  ? '仅协作者'
                                  : `组内共享${gName ? `·${gName}` : ''}`}
                            </span>
                          );
                        })()}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {task.meetingNotesFile && task.meetingNotesUrl && (
                          <a
                            href={task.meetingNotesUrl}
                            target="_blank"
                            rel="noreferrer"
                            download={task.meetingNotesFile}
                            onClick={(e) => e.stopPropagation()}
                            title={`下载会议纪要：${task.meetingNotesFile}`}
                            className="inline-flex items-center gap-1 text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-[#E9F3F1] text-[#135B56] border border-[#135B56]/20 hover:bg-[#D4EAE6] transition-colors"
                          >
                            <Paperclip className="w-2.5 h-2.5" />
                            会议纪要
                          </a>
                        )}
                        {(task.revisionNotes || []).filter((r) => !r.resolved).length > 0 && (
                          <button
                            type="button"
                            onClick={() => onOpenInWorkbench(task.id)}
                            title="点击进入工作台查看并按意见一键改稿"
                            className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#B45309] border border-[#F59E0B]/30 hover:bg-[#FDE68A] transition-colors cursor-pointer"
                          >
                            <MessageSquare className="w-2.5 h-2.5" />
                            {(task.revisionNotes || []).filter((r) => !r.resolved).length} 条意见待改
                          </button>
                        )}
                        <button
                          disabled={isReviewer}
                          onClick={() =>
                            !isReviewer &&
                            onUpdateTaskStatus(
                              task.id,
                              task.status === 'pending'
                                ? 'in_progress'
                                : task.status === 'in_progress'
                                  ? 'completed'
                                  : 'in_progress'
                            )
                          }
                          className={`shrink-0 inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full cursor-pointer transition-colors ${
                            task.status === 'completed'
                              ? 'bg-[#E9F3F1] text-[#135B56]'
                              : task.status === 'in_progress'
                                ? 'bg-[#FBF5E8] text-[#A67C35]'
                                : 'bg-[#F2F0EB] text-[#656A67]'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              task.status === 'completed'
                                ? 'bg-[#135B56]'
                                : task.status === 'in_progress'
                                  ? 'bg-[#C49340]'
                                  : 'bg-[#949895]'
                            }`}
                          />
                          {task.status === 'completed'
                            ? '已完成'
                            : task.status === 'in_progress'
                              ? '进行中'
                              : '待开始'}
                        </button>
                      </div>
                    </div>

                    <h3
                      onClick={() => onOpenInWorkbench(task.id)}
                      className="text-[17px] font-serif-cn font-semibold text-[#1A1D1C] group-hover:text-[#135B56] transition-colors leading-snug cursor-pointer line-clamp-1"
                    >
                      {task.title}
                    </h3>

                    <p className="text-xs text-[#656A67] line-clamp-2 mt-2 leading-relaxed">
                      {task.brief}
                    </p>
                  </div>

                  {/* Progress Bar (only shown once started; pending tasks show clean not-started state) */}
                  {task.status === 'pending' ? (
                    <div className="pt-4 text-[11px] text-[#8E9390]">
                      尚未开始 · 点击「开始设计」进入工作台启动
                    </div>
                  ) : (
                    <div className="pt-4 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#545956] font-medium">
                          {task.status === 'completed'
                            ? '全部设计阶段已完成'
                            : `当前阶段：${stageInfo.label}`}
                        </span>
                        <span className="text-[#8E9390] font-mono">
                          {task.status === 'completed' ? '4/4' : `${stageInfo.idx}/4`}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(['lineart', 'concept', 'deepen', 'archive'] as DesignStage[]).map((st, idx) => {
                          const filled = task.status === 'completed' || idx < stageInfo.idx;
                          return (
                            <button
                              key={st}
                              title={`跳转至：${STAGE_META[st].label}`}
                              onClick={() => onOpenInWorkbench(task.id, st)}
                              className={`h-1.5 rounded-full transition-colors cursor-pointer ${
                                filled ? 'bg-[#135B56]' : 'bg-[#EAE6DD] hover:bg-[#D5D0C5]'
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Clean Quiet Footer */}
              <div className="px-6 py-3.5 bg-[#FAF8F4]/90 border-t border-[#1C1917]/[0.055] flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-xs min-w-0">
                  <div
                    className="flex items-center gap-2 min-w-0"
                    title={`参与设计师：${membersList.map((m, idx) => `${m.name}${idx === 0 ? '（主负责）' : '（协作）'}`).join('、')}`}
                  >
                    <div className="flex items-center -space-x-1.5 shrink-0">
                      {membersList.slice(0, 3).map((m, idx) => (
                        <span
                          key={m.id}
                          className={`w-6 h-6 rounded-full text-[#FAF8F4] text-[10.5px] font-medium flex items-center justify-center ring-2 ring-[#FAF8F4] ${
                            idx === 0
                              ? 'bg-gradient-to-br from-[#2B3533] to-[#1A201F]'
                              : idx === 1
                                ? 'bg-[#135B56]'
                                : 'bg-[#7C5A2C]'
                          }`}
                        >
                          {m.avatarInitials}
                        </span>
                      ))}
                      {membersList.length > 3 && (
                        <span className="w-6 h-6 rounded-full bg-[#E6E2D9] text-[#545956] text-[10px] font-semibold flex items-center justify-center ring-2 ring-[#FAF8F4]">
                          +{membersList.length - 3}
                        </span>
                      )}
                    </div>
                    <span className="font-medium text-[#1A1816] truncate">
                      {membersList.length <= 2
                        ? membersList.map((m) => m.name).join('、')
                        : `${membersList[0].name}、${membersList[1].name} 等 ${membersList.length} 人`}
                    </span>
                    {membersList.length > 1 && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-[#E9F3F1] text-[#135B56] shrink-0">
                        <Users className="w-2.5 h-2.5" />
                        {membersList.length}人同画布
                      </span>
                    )}
                  </div>

                  <span className="text-[#8E9390] hidden sm:inline-flex items-center gap-1 text-[11px] font-mono shrink-0">
                    <Clock className="w-3 h-3" /> {task.dueDate}
                  </span>

                  {!isReviewer && isLead && (
                    <div className="inline-flex items-center gap-2.5 opacity-70 group-hover:opacity-100 transition-opacity shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (reassigningTaskId === task.id) {
                            setReassigningTaskId(null);
                          } else {
                            setReassigningTaskId(task.id);
                            setReassignDraftIds(taskAssigneeIds);
                          }
                        }}
                        className={`inline-flex items-center gap-1 text-[11px] transition-colors cursor-pointer ${
                          reassigningTaskId === task.id
                            ? 'text-[#135B56] font-semibold'
                            : 'text-[#656A67] hover:text-[#1A1D1C]'
                        }`}
                      >
                        <UserRoundPen className="w-3.5 h-3.5" /> 协作分配
                      </button>
                      <button
                        title="修改项目信息"
                        onClick={() => openEditModal(task)}
                        className="text-[#8E9390] hover:text-[#135B56] transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteTaskId === task.id ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] whitespace-nowrap">
                          <button
                            onClick={() => {
                              onDeleteTask(task.id);
                              setConfirmDeleteTaskId(null);
                              window.setTimeout(() => void loadTrashedTasks(), 350);
                            }}
                            className="text-[#B91C1C] font-medium hover:underline cursor-pointer"
                          >
                            移入回收站
                          </button>
                          <button
                            onClick={() => setConfirmDeleteTaskId(null)}
                            className="text-[#8E9390] hover:text-[#1A1D1C] cursor-pointer"
                          >
                            取消
                          </button>
                        </span>
                      ) : (
                        <button
                          title="移入回收站（误删可随时恢复）"
                          onClick={() => setConfirmDeleteTaskId(task.id)}
                          className="text-[#8E9390] hover:text-[#B91C1C] transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <button
                  onClick={() => onOpenInWorkbench(task.id)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#135B56] hover:bg-[#E9F3F1] px-3.5 py-1.5 rounded-xl transition-colors cursor-pointer shrink-0"
                >
                  {isReviewer
                    ? '进入只读审阅'
                    : !isLead && !taskAssigneeIds.includes(currentDesignerId)
                      ? '只读参考画布'
                      : task.status === 'pending'
                        ? '开始设计'
                        : '进入工作台'}
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Inline Multi-Designer Collaborator Picker Panel (Lead Only) */}
              {!isReviewer && isLead && reassigningTaskId === task.id && (
                <div className="px-6 py-3.5 bg-[#F4F8F7] border-t border-[#135B56]/15 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-[#135B56] inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5" />
                      多选设计师进入同一画布协作（已选 {reassignDraftIds.length} 人，首位为主负责）
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setReassigningTaskId(null)}
                        className="px-2.5 py-1 rounded-lg text-[#656A67] hover:bg-black/[0.05] cursor-pointer"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        disabled={reassignDraftIds.length === 0}
                        onClick={() => {
                          onReassignTask(task.id, reassignDraftIds);
                          setReassigningTaskId(null);
                        }}
                        className="px-3 py-1 rounded-lg bg-[#135B56] text-white font-medium hover:bg-[#0E4A45] disabled:opacity-40 cursor-pointer"
                      >
                        保存协作名单
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {assignableDesigners.map((d) => {
                      const idx = reassignDraftIds.indexOf(d.id);
                      const checked = idx >= 0;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => {
                            setReassignDraftIds((prev) => {
                              if (prev.includes(d.id)) {
                                if (prev.length <= 1) return prev;
                                return prev.filter((x) => x !== d.id);
                              }
                              return [...prev, d.id];
                            });
                          }}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] border transition-all cursor-pointer ${
                            checked
                              ? 'bg-[#135B56] text-white border-[#135B56] shadow-xs'
                              : 'bg-white text-[#4A4F4D] border-black/[0.09] hover:border-[#135B56]/40'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded-full text-[9.5px] font-semibold flex items-center justify-center ${
                              checked ? 'bg-white/20 text-white' : 'bg-[#EAE6DD] text-[#2B3533]'
                            }`}
                          >
                            {checked ? <Check className="w-2.5 h-2.5" /> : d.avatarInitials.slice(0, 1)}
                          </span>
                          <span className="font-medium">{d.name}</span>
                          <span className={`text-[10px] ${checked ? 'text-white/80' : 'text-[#8E9390]'}`}>
                            {idx === 0 ? '主负责' : checked ? '协作' : d.group}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {filteredTasks.length === 0 && (
        <div className="bg-white rounded-2xl border border-black/[0.06] py-16 text-center space-y-2.5">
          <div className="text-sm font-medium text-[#111318]">
            {tasks.length === 0 ? '暂无文创设计项目' : '当前筛选条件下暂无匹配项目'}
          </div>
          <p className="text-xs text-[#868C98]">
            {tasks.length === 0
              ? isLead
                ? '点击右上角「新建项目并派发」创建第一个文创任务'
                : '当前尚未有派发给你的项目'
              : '可以切换状态标签或清空搜索关键词后重试'}
          </p>
          {tasks.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setGroupFilter('all');
                setDesignerFilter('all');
                setSearchText('');
              }}
              className="mt-1 inline-flex items-center px-3.5 py-1.5 rounded-xl bg-[#F5F6F8] hover:bg-[#ECEEF2] text-xs font-medium text-[#111318] cursor-pointer"
            >
              重置筛选
            </button>
          )}
        </div>
      )}
        </>
      )}

      {/* Sleek Slide-Over Create & Dispatch Drawer */}
      {showCreateDrawer && (
        <div
          className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex justify-end"
          onClick={() => setShowCreateDrawer(false)}
        >
          <div
            className="bg-white w-full max-w-xl h-full overflow-y-auto shadow-2xl flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="px-6 py-5 border-b border-black/[0.06] flex items-center justify-between sticky top-0 bg-white z-10">
                <div>
                  <h2 className="text-base font-semibold text-[#111318]">
                    {editingTaskId ? '修改文创项目信息' : '新建文创项目并派发'}
                  </h2>
                  <p className="text-xs text-[#868C98] mt-0.5">
                    文物原型与工艺要求将自动同步至设计师工作台
                  </p>
                </div>
                <button
                  onClick={() => setShowCreateDrawer(false)}
                  className="p-1.5 rounded-lg text-[#868C98] hover:bg-[#F5F6F8] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form id="create-task-form" onSubmit={handleDispatchSubmit} className="p-6 space-y-5">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-medium text-[#111318]">选择或上传文物原型图</label>
                    <label className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F5F5B] hover:underline cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      上传本地文物图
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            const fallbackName = f.name.replace(/\.[^.]+$/, '');
                            setCustomArtifactName(fallbackName);
                            try {
                              const uploaded = await api.uploadFile(f);
                              setCustomArtifactUrl(uploaded.url);
                              void runArtifactAiAutofill(uploaded.url, f.name);
                            } catch {
                              const dataUrl = await new Promise<string>((resolve) => {
                                const r = new FileReader();
                                r.onload = () => resolve(String(r.result || ''));
                                r.readAsDataURL(f);
                              });
                              setCustomArtifactUrl(dataUrl);
                              void runArtifactAiAutofill('', f.name, dataUrl);
                            }
                          }
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  {customArtifactUrl && (
                    <div className="mb-3 p-2.5 rounded-xl border border-[#0F5F5B] bg-[#EBF5F4]/40 flex items-center gap-3">
                      <button
                        type="button"
                        title="点击查看上传原图"
                        onClick={() =>
                          setPreviewLightbox({
                            src: customArtifactUrl,
                            title: customArtifactName || '已上传文物原图',
                          })
                        }
                        className="relative w-16 h-16 rounded-lg overflow-hidden shrink-0 bg-white border border-black/[0.08] cursor-zoom-in group"
                      >
                        <img
                          src={customArtifactUrl}
                          alt="已上传文物原图"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                          <Eye className="w-4 h-4" />
                        </span>
                      </button>
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <input
                          type="text"
                          value={customArtifactName}
                          onChange={(e) => setCustomArtifactName(e.target.value)}
                          placeholder="输入文物名称"
                          className="w-full px-2 py-1 rounded-lg border border-black/[0.1] bg-white text-xs"
                        />
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={customMuseumName}
                            onChange={(e) => setCustomMuseumName(e.target.value)}
                            placeholder="所属博物馆"
                            className="flex-1 px-2 py-1 rounded-lg border border-black/[0.1] bg-white text-[11px]"
                          />
                          <button
                            type="button"
                            disabled={analyzingArtifact}
                            onClick={() =>
                              void runArtifactAiAutofill(
                                customArtifactUrl,
                                customArtifactName,
                                customArtifactUrl.startsWith('data:image/') ? customArtifactUrl : undefined
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2563EB] hover:underline shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <Sparkles className="w-3 h-3" />
                            {analyzingArtifact ? '识别中...' : 'AI 识图填表'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewLightbox({
                                src: customArtifactUrl,
                                title: customArtifactName || '已上传文物原图',
                              })
                            }
                            className="text-[11px] font-medium text-[#0F5F5B] hover:underline shrink-0 cursor-pointer"
                          >
                            看原图
                          </button>
                        </div>
                        {analyzeStatusMsg && (
                          <div className="text-[10.5px] text-[#0F5F5B] leading-snug pt-0.5">
                            {analyzeStatusMsg}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomArtifactUrl(null);
                          setCustomArtifactName('');
                        }}
                        className="p-1 text-[#868C98] hover:text-[#B91C1C] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {!editingTaskId && (
                    <div className="grid grid-cols-3 gap-2.5">
                      {PROTOTYPE_PRESETS.map((p, i) => (
                        <button
                          type="button"
                          key={p.name}
                          onClick={() => {
                            setPresetIdx(i);
                            setCustomArtifactUrl(null);
                          }}
                          className={`text-left p-2 rounded-xl border transition-all cursor-pointer ${
                            !customArtifactUrl && presetIdx === i
                              ? 'border-[#0F5F5B] bg-[#EBF5F4]/50 ring-1 ring-[#0F5F5B]'
                              : 'border-black/[0.08] hover:border-black/20'
                          }`}
                        >
                          <img
                            src={p.artifactImage}
                            alt={p.name}
                            className="w-full h-20 object-cover rounded-lg mb-1.5"
                          />
                          <div className="text-[11px] font-medium text-[#111318] truncate">{p.name}</div>
                          <div className="text-[10px] text-[#868C98] truncate">{p.museum}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#111318] mb-1.5">项目名称</label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="例：青瓷莲瓣纹 · 金属书签"
                      className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs focus:outline-none focus:border-[#0F5F5B]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-[#111318]">文创品类</label>
                      {!addingCustomCat && (
                        <button
                          type="button"
                          onClick={() => {
                            setAddingCustomCat(true);
                            setNewCatInput('');
                          }}
                          className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#0F5F5B] hover:underline cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          自定义品类
                        </button>
                      )}
                    </div>
                    {addingCustomCat ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          autoFocus
                          value={newCatInput}
                          onChange={(e) => setNewCatInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const clean = newCatInput.trim();
                              if (clean) {
                                if (!customCategories.includes(clean)) {
                                  setCustomCategories((prev) => [...prev, clean]);
                                }
                                handleCategoryChange(clean);
                              }
                              setAddingCustomCat(false);
                            } else if (e.key === 'Escape') {
                              setAddingCustomCat(false);
                            }
                          }}
                          placeholder="如：丝巾 / 香薰蜡烛"
                          className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border border-[#0F5F5B] text-xs focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const clean = newCatInput.trim();
                            if (clean) {
                              if (!customCategories.includes(clean)) {
                                setCustomCategories((prev) => [...prev, clean]);
                              }
                              setCategory(clean);
                            }
                            setAddingCustomCat(false);
                          }}
                          className="px-2.5 py-2 rounded-xl bg-[#0F5F5B] text-white text-xs font-medium cursor-pointer shrink-0"
                        >
                          确定
                        </button>
                        <button
                          type="button"
                          onClick={() => setAddingCustomCat(false)}
                          className="p-2 rounded-xl border border-black/[0.1] text-[#868C98] hover:text-[#111318] cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <StudioSelect
                        value={category}
                        onChange={(val) => handleCategoryChange(val)}
                        className="w-full"
                        options={customCategories.map((c) => ({ value: c, label: c }))}
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-[#111318] mb-1.5">材质与工艺</label>
                    <input
                      type="text"
                      value={materials}
                      onChange={(e) => setMaterials(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs focus:outline-none focus:border-[#0F5F5B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#111318] mb-1.5">素材授权范围</label>
                    <StudioSelect
                      value={authScope}
                      onChange={(val) => setAuthScope(val as 'project_only' | 'enterprise_shared')}
                      className="w-full"
                      options={[
                        { value: 'project_only', label: '馆方项目授权', sublabel: '仅本项目成员可见' },
                        { value: 'enterprise_shared', label: '企业公共授权', sublabel: '全员可检索复用' },
                      ]}
                    />
                  </div>
                </div>

                {!editingTaskId && (
                  <div>
                    <label className="block text-xs font-medium text-[#111318] mb-1.5">
                      起步流程（支持跳过线稿直接出图或深化）
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(
                        [
                          { id: 'auto', label: '智能按品类', sub: getCategoryWorkflowPreset(category, title).label.replace('专项流程', '').replace('全流程', '') },
                          { id: 'lineart', label: '01 线稿起步', sub: '标准全四阶段' },
                          { id: 'concept', label: '02 概念起步', sub: '跳过线稿直出' },
                          { id: 'deepen', label: '03 深化起步', sub: '成图直接精修' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setStartStageMode(opt.id)}
                          className={`text-left px-2.5 py-2 rounded-xl border transition-all cursor-pointer ${
                            startStageMode === opt.id
                              ? 'border-[#135B56] bg-[#E9F3F1] text-[#135B56]'
                              : 'border-black/[0.08] bg-white hover:border-black/20 text-[#525866]'
                          }`}
                        >
                          <div className="text-[11px] font-semibold">{opt.label}</div>
                          <div className="text-[10px] opacity-75 truncate mt-0.5">{opt.sub}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1.5">尺寸与交付要求</label>
                  <input
                    type="text"
                    value={constraints}
                    onChange={(e) => setConstraints(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs focus:outline-none focus:border-[#0F5F5B]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-medium text-[#111318]">设计方向说明</label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={polishingBrief}
                        onClick={() => void handleAiOptimizeBriefAndPrompt('polish_all')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#E9F3F1] hover:bg-[#DCECE9] text-[#135B56] text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {polishingBrief ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Wand2 className="w-3 h-3" />
                        )}
                        AI 美化并联动优化
                      </button>
                      <button
                        type="button"
                        disabled={polishingBrief}
                        onClick={() => void handleAiOptimizeBriefAndPrompt('prompt_only')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#2563EB] text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className="w-3 h-3" />
                        生成生图提示词
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={3}
                    value={brief}
                    onChange={(e) => setBrief(e.target.value)}
                    placeholder="随手输入你的想法（如：想做成青花瓷便携茶具送礼），点右上角「AI 美化并联动优化」自动润色方向、匹配材质尺寸并生成提示词..."
                    className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs focus:outline-none focus:border-[#0F5F5B]"
                  />
                </div>

                <div className="rounded-xl border border-[#135B56]/20 bg-[#F7FAF9] p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[#135B56]">
                      <Sparkles className="w-3.5 h-3.5" />
                      立项生图提示词（设计师接单后可直接一键出图）
                    </span>
                    {readyPrompt && (
                      <span className="text-[10px] text-[#0F5F5B] bg-white px-2 py-0.5 rounded-full border border-[#135B56]/15">
                        已就绪
                      </span>
                    )}
                  </div>
                  <textarea
                    rows={2}
                    value={readyPrompt}
                    onChange={(e) => setReadyPrompt(e.target.value)}
                    placeholder="上传文物图自动识别、或点上方「生成生图提示词」自动生成；派发后设计师进工作台无需重写即可一键出图..."
                    className="w-full px-2.5 py-2 rounded-lg border border-black/[0.08] bg-white text-[11.5px] text-[#171717] focus:outline-none focus:border-[#135B56] leading-relaxed"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#111318] mb-1.5">会议纪要 / 设计要求附件（选填 · 原文件存档与下载）</label>
                  <label className="flex items-center justify-between px-3 py-2.5 rounded-xl border border-dashed border-black/[0.15] hover:border-[#0F5F5B] bg-[#FAFBFD] text-xs text-[#525866] cursor-pointer transition-colors">
                    <span className="flex items-center gap-2 truncate">
                      <Paperclip className="w-3.5 h-3.5 text-[#0F5F5B] shrink-0" />
                      {uploadingMeetingFile
                        ? '正在上传附件至服务器...'
                        : meetingNotesFile || '上传立项会议纪要 / 馆方设计要求文档（PDF / Word / TXT / 图片）'}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx,.txt,.md,.png,.jpg,.jpeg,.webp"
                      className="hidden"
                      disabled={uploadingMeetingFile}
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        setUploadingMeetingFile(true);
                        try {
                          const uploaded = await api.uploadFile(f);
                          setMeetingNotesFile(f.name);
                          setMeetingNotesUrl(uploaded.url);
                          onNotify?.(`已上传会议纪要附件「${f.name}」`);
                        } catch (err) {
                          onNotify?.(err instanceof Error ? `附件上传失败：${err.message}` : '附件上传失败');
                        } finally {
                          setUploadingMeetingFile(false);
                        }
                      }}
                    />
                    <span className="text-[11px] font-medium text-[#0F5F5B] shrink-0 ml-2">
                      {uploadingMeetingFile ? '上传中...' : '选择文件'}
                    </span>
                  </label>
                  {meetingNotesFile && (
                    <div className="mt-1.5 flex items-center gap-3 text-[11px]">
                      {meetingNotesUrl ? (
                        <a
                          href={meetingNotesUrl}
                          download={meetingNotesFile}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#0F5F5B] font-medium hover:underline"
                        >
                          下载 / 查看已上传附件 ↗
                        </a>
                      ) : (
                        <span className="text-[#9A6E26]">历史记录仅含文件名，请重新选择文件上传</span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setMeetingNotesFile('');
                          setMeetingNotesUrl('');
                        }}
                        className="text-[#868C98] hover:text-[#B91C1C] cursor-pointer"
                      >
                        移除附件
                      </button>
                    </div>
                  )}
                </div>

                <div className="pt-2.5 border-t border-black/[0.06] space-y-3">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-[#111318] inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#135B56]" />
                        {isLead ? '指派负责与协作设计师（可多选，共同进入同一画布）' : '协作设计师（可勾选同事共同进入画布）'}
                      </label>
                      <span className="text-[11px] text-[#135B56] font-medium">
                        已选 {assigneeIds.length} 人
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 p-2.5 rounded-xl border border-black/[0.08] bg-[#FAF9F6]">
                      {assignableDesigners.map((d) => {
                        const idx = assigneeIds.indexOf(d.id);
                        const checked = idx >= 0;
                        const lockedSelf = !isLead && d.id === currentDesignerId;
                        return (
                          <button
                            key={d.id}
                            type="button"
                            disabled={lockedSelf}
                            onClick={() => toggleFormAssignee(d.id)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11.5px] border transition-all ${
                              checked
                                ? 'bg-[#135B56] text-white border-[#135B56] shadow-xs'
                                : 'bg-white text-[#4A4F4D] border-black/[0.09] hover:border-[#135B56]/40'
                            } ${lockedSelf ? 'opacity-90 cursor-default' : 'cursor-pointer'}`}
                          >
                            <span
                              className={`w-4 h-4 rounded-full text-[9.5px] font-semibold flex items-center justify-center ${
                                checked ? 'bg-white/20 text-white' : 'bg-[#EAE6DD] text-[#2B3533]'
                              }`}
                            >
                              {checked ? <Check className="w-2.5 h-2.5" /> : d.avatarInitials.slice(0, 1)}
                            </span>
                            <span className="font-medium">{d.name}</span>
                            <span className={`text-[10px] ${checked ? 'text-white/80' : 'text-[#8E9390]'}`}>
                              {idx === 0 ? '主负责' : checked ? '协作' : d.group}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#111318] mb-1.5">
                      组织架构可见权限（组级隔离）
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'group_shared', title: '组内共享', desc: '本组可见 · 跨组隔离' },
                          { id: 'public_shared', title: '公共共享', desc: '全公司只读可参考' },
                          { id: 'assignees_only', title: '仅协作者', desc: '仅勾选成员与主管可见' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setVisibilityScope(opt.id)}
                          className={`px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                            visibilityScope === opt.id
                              ? 'bg-[#E9F3F1] border-[#135B56] text-[#135B56]'
                              : 'bg-white border-black/[0.09] text-[#4A4F4D] hover:border-[#135B56]/40'
                          }`}
                        >
                          <div className="text-[11.5px] font-semibold">{opt.title}</div>
                          <div className="text-[10px] opacity-75 mt-0.5">{opt.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#111318] mb-1.5">优先级</label>
                      <StudioSelect
                        value={priority}
                        onChange={(val) => setPriority(val as '高' | '中' | '普通')}
                        className="w-full"
                        options={[
                          { value: '高', label: '高优先级' },
                          { value: '中', label: '中优先级' },
                          { value: '普通', label: '普通' },
                        ]}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#111318] mb-1.5">交付日期</label>
                      <input
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-xl border border-black/[0.1] text-xs bg-white"
                      />
                    </div>
                  </div>
                </div>
              </form>
            </div>

            <div className="px-6 py-4 border-t border-black/[0.06] bg-[#FAFBFD] flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowCreateDrawer(false)}
                className="px-4 py-2 rounded-xl border border-black/[0.1] text-xs font-medium text-[#525866] hover:bg-white cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                form="create-task-form"
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0F5F5B] hover:bg-[#0B4A47] text-white text-xs font-medium cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {editingTaskId ? '保存修改' : isLead ? '建档并派发' : '建档并开始创作'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Project Recycle Bin Drawer (Zero Accidental Data Loss!) */}
      {showTrashDrawer && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex justify-end"
          onClick={() => setShowTrashDrawer(false)}
        >
          <div
            className="w-full max-w-[460px] bg-white h-full shadow-2xl flex flex-col border-l border-black/[0.08]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-black/[0.07] flex items-center justify-between">
              <div>
                <div className="text-[14px] font-semibold text-[#171717] flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-[#135B56]" />
                  项目回收站（误删可一键恢复）
                </div>
                <p className="text-[11px] text-[#6B7280] mt-0.5">
                  删除的项目会先移入此处，完整保留所有图稿、分层版本、审核批注与打样工艺单
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTrashDrawer(false)}
                className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#171717] hover:bg-[#F4F4F5] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loadingTrash ? (
                <div className="py-12 text-center text-xs text-[#8C877E] flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  正在读取回收站...
                </div>
              ) : trashedItems.length === 0 ? (
                <div className="py-14 text-center space-y-1.5">
                  <div className="text-xs font-medium text-[#525252]">回收站为空</div>
                  <div className="text-[11px] text-[#9CA3AF]">
                    误删任何项目时都会先安全暂存到这里，随时可恢复
                  </div>
                </div>
              ) : (
                trashedItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-black/[0.08] bg-[#FAFAFA] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#171717] truncate">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-[#6B7280] mt-0.5">
                          {item.code} · {item.museum} · {item.category}
                        </div>
                        <div className="text-[10.5px] text-[#9CA3AF] mt-1">
                          删除人：{item.deletedBy} · 删除时间：{item.deletedAt}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-black/[0.05]">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!window.confirm(`确认彻底永久删除「${item.title}」？此操作不可撤销！`)) return;
                          try {
                            await api.permanentDeleteTask(item.id);
                            setTrashedItems((prev) => prev.filter((x) => x.id !== item.id));
                          } catch {
                            // ignore
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                      >
                        彻底删除
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await api.restoreTask(item.id);
                            setTrashedItems((prev) => prev.filter((x) => x.id !== item.id));
                            onRestoreTask?.(res.task);
                          } catch {
                            // ignore
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0B4A47] text-white text-[11.5px] font-medium transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        一键恢复项目
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {previewLightbox && (
        <ImageLightbox
          src={previewLightbox.src}
          title={previewLightbox.title}
          subtitle="文物原图全屏预览"
          onClose={() => setPreviewLightbox(null)}
        />
      )}
    </div>
  );
};
