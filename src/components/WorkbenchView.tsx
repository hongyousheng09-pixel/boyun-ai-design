import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Box,
  Film,
  Paintbrush,
  Pencil,
  Sun,
  Type,
  Upload,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import type {
  AIModelConfig,
  DesignStage,
  DesignTask,
  KnowledgeAsset,
  ModelId,
  PilotDesigner,
  StageRoutingRule,
  UserRole,
} from '../types';
import {
  createQuickStudioTask,
  type QuickToolKey,
} from '../utils/workflowPresets';
import { FreeformCanvasWorkspace } from './FreeformCanvasWorkspace';
import type { StudioToolMode } from '../types';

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
  currentUserRole?: UserRole;
  existingKnowledge: KnowledgeAsset[];
  externalOpenToolRequest?: { kind: 'canva'; nonce: number } | null;
  onClearExternalToolRequest?: () => void;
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

const STAGES: { id: DesignStage; num: string; title: string }[] = [
  { id: 'lineart', num: '01', title: '线稿' },
  { id: 'concept', num: '02', title: '概念' },
  { id: 'deepen', num: '03', title: '深化' },
  { id: 'archive', num: '04', title: '定稿' },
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
  currentUserRole,
  existingKnowledge,
  externalOpenToolRequest,
  onClearExternalToolRequest,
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
  const [quickInitialTool, setQuickInitialTool] = useState<StudioToolMode | undefined>(undefined);
  const [uploadingQuick, setUploadingQuick] = useState(false);
  const quickUploadInputRef = useRef<HTMLInputElement | null>(null);
  const isQuickMode = Boolean(quickTask);

  const task =
    quickTask ??
    tasks.find((t) => t.id === activeTaskId) ??
    tasks[0] ??
    createQuickStudioTask(
      currentUserId || designers[0]?.id || 'd-00',
      currentUserName || designers[0]?.name || '设计师'
    );

  const assignee: PilotDesigner =
    designers.find((d) => d.id === task.assigneeId) ??
    designers[0] ?? {
      id: 'd-00',
      name: currentUserName || '设计师',
      email: '',
      password: '',
      role: 'designer',
      status: 'active',
      group: '设计部',
      avatarInitials: '设',
      specialty: '',
      software: ['Photoshop', 'Illustrator'],
      activeTasks: 0,
      completedTasks: 0,
      avgLineartHours: 0.8,
      avgDeepenHours: 2.0,
      knowledgeContributions: 0,
    };

  const handleUpdateTask = (updated: DesignTask) => {
    if (quickTask) {
      setQuickTask(updated);
    } else {
      onUpdateTaskProp(updated);
    }
  };

  const handleDirectUploadAndStart = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingQuick(true);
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
      const baseName = file.name.replace(/\.[^.]+$/, '') || '自定义文创图稿';
      const baseQuick = createQuickStudioTask(
        currentUserId || designers[0]?.id || 'd-00',
        currentUserName || designers[0]?.name || '设计师'
      );
      const uploadedTask: DesignTask = {
        ...baseQuick,
        title: `${baseName} · 自由创作`,
        artifactName: baseName,
        artifactImage: imageUrl,
        lineartImage: '',
        multiviewImage: '',
        packagingImage: '',
        inpaintBeforeImage: '',
        inpaintAfterImage: '',
        concepts: [
          {
            id: `c-upload-${Date.now()}`,
            title: `${baseName}（上传原图）`,
            image: imageUrl,
            modelId: 'liblib',
            prompt: `基于本地上传图片「${baseName}」开展文创深化设计`,
            seed: Math.floor(10000000 + Math.random() * 89999999),
            aspectRatio: '1:1',
            isMaster: true,
            createdAt: '刚刚',
            styleTag: '本地上传原图',
          },
        ],
        consistency: {
          ...baseQuick.consistency,
          masterConceptId: `c-upload-${Date.now()}`,
        },
      };
      // Ensure masterConceptId matches concept id exactly
      uploadedTask.consistency.masterConceptId = uploadedTask.concepts[0].id;
      setQuickTask(uploadedTask);
      setQuickInitialTool(undefined);
      onNotify(`已载入「${baseName}」，可直接点击右侧图层改图或输入「走全流程」逐步推进`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '上传图片失败，请重试');
    } finally {
      setUploadingQuick(false);
    }
  };

  const handleLaunchQuickTool = (toolKey: QuickToolKey) => {
    const fresh = createQuickStudioTask(
      currentUserId || designers[0]?.id || 'd-00',
      currentUserName || designers[0]?.name || '设计师'
    );
    setQuickTask(fresh);
    const map: Record<QuickToolKey, StudioToolMode> = {
      lineart: 'lineart',
      typography: 'typography',
      lighting: 'lighting',
      inpaint: 'inpaint',
      '3d': '3d',
      video: 'video',
    };
    setQuickInitialTool(map[toolKey]);
    onNotify('已进入免立项自由画布，直接拖入图片或输入想法即可开始创作');
  };

  const handleArchiveQuickToProject = (targetTaskId: string) => {
    const target = tasks.find((t) => t.id === targetTaskId);
    if (!target || !quickTask) return;
    const latestConcept = quickTask.concepts[0];
    if (latestConcept) {
      onUpdateTaskProp({
        ...target,
        concepts: [latestConcept, ...target.concepts],
      });
    }
    setQuickTask(null);
    setQuickInitialTool(undefined);
    onEnterProject(target.id, 'concept');
    onNotify(`已将自由创作成果归档至项目「${target.title}」`);
  };

  // ==================== HUB VIEW: CLEAN WORKSPACE GALLERY ====================
  if (viewMode === 'hub' && !isQuickMode) {
    const stageNameMap: Record<DesignStage, string> = {
      lineart: '线稿提取',
      concept: '概念生成',
      deepen: '深化出图',
      archive: '已定稿',
    };

    const quickTools: { id: QuickToolKey; title: string; sub: string; icon: React.ReactNode; accent: string }[] = [
      { id: 'lineart', title: '快速提线稿', sub: '拖图即提透明底线稿', icon: <Pencil className="w-4 h-4" />, accent: '#135B56' },
      { id: 'typography', title: '国风艺术字', sub: '12 字体 × 8 金石质感', icon: <Type className="w-4 h-4" />, accent: '#6E49B8' },
      { id: 'lighting', title: '多图融图打光', sub: '主体 + 场景联合布光', icon: <Sun className="w-4 h-4" />, accent: '#A97C36' },
      { id: 'inpaint', title: '涂抹改局部', sub: '画笔涂抹精准换釉色', icon: <Paintbrush className="w-4 h-4" />, accent: '#135B56' },
      { id: '3d', title: '3D 建模预演', sub: '实时旋转与导出模型', icon: <Box className="w-4 h-4" />, accent: '#8E6D3B' },
      { id: 'video', title: '图生短视频', sub: '文创运镜与光影展示', icon: <Film className="w-4 h-4" />, accent: '#5D45A0' },
    ];

    return (
      <div className="w-full px-6 md:px-8 xl:px-10 2xl:px-12 py-8 space-y-7">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#1C1917]/[0.065]">
          <div>
            <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#B08948] mb-1.5">
              <span className="w-5 h-[1.5px] bg-[#B08948]/70 rounded-full" />
              Design Studio
            </div>
            <h1 className="font-serif-cn text-[30px] font-semibold tracking-tight text-[#1A1816] leading-tight">
              AI 设计工作台
            </h1>
            <p className="text-[13px] text-[#7A756D] mt-1.5">
              进入任意文创项目即可在同一块大画布中连续完成提线稿、生概念、涂抹改图、三视图、包装与独立 PSD 导出
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
            <input
              ref={quickUploadInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={handleDirectUploadAndStart}
            />
            <button
              type="button"
              disabled={uploadingQuick}
              onClick={() => quickUploadInputRef.current?.click()}
              className="studio-btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploadingQuick ? '正在载入画布...' : '上传图片直接开始创作'}
            </button>
            <div className="inline-flex items-center gap-2 text-xs text-[#5C5954] bg-white/90 border border-[#1C1917]/[0.08] px-3.5 py-2 rounded-xl shadow-[0_2px_8px_rgba(28,25,23,0.03)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#135B56]" />
              共 {tasks.length} 个项目画布
            </div>
          </div>
        </div>

        {/* Quick Single-Point Tools */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#1A1816]">
              <Zap className="w-3.5 h-3.5 text-[#B08948]" />
              免立项快捷入口
            </div>
            <span className="text-[11px] text-[#8C877E]">随手上传本地图直接创作，满意后再一键归档至项目或知识库</span>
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

        {/* Project Canvases */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-[#1A1816]">我的项目画布（{tasks.length}）</div>
            <span className="text-[11px] text-[#8C877E]">点击任意项目卡片进入沉浸式连续设计画布</span>
          </div>
          {tasks.length === 0 ? (
            <div className="studio-card rounded-2xl p-10 text-center space-y-2">
              <div className="text-sm font-semibold text-[#1A1816]">当前暂无进行中的立项任务</div>
              <p className="text-xs text-[#8C877E]">
                你可以直接使用上方的「免立项快捷入口」自由创作，或前往「项目与任务」新建正式文创项目。
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-6">
              {tasks.map((t) => {
                const taskIds = Array.from(
                  new Set((Array.isArray(t.assigneeIds) && t.assigneeIds.length > 0 ? t.assigneeIds : [t.assigneeId]).filter(Boolean))
                );
                const members = taskIds
                  .map((id) => designers.find((d) => d.id === id))
                  .filter((d): d is PilotDesigner => Boolean(d));
                const owner = members[0] ?? designers[0];
                const master = t.concepts.find((c) => c.id === t.consistency.masterConceptId) || t.concepts.find((c) => c.isMaster) || t.concepts[0];
                const cover = master?.image || t.artifactImage;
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
                          打开画布 <ArrowRight className="w-3.5 h-3.5 text-[#135B56]" />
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

                      <div
                        className="flex items-center justify-between pt-3 border-t border-[#1C1917]/[0.06] text-[11px]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span
                          className="flex items-center gap-2 text-[#5C5954] font-medium min-w-0"
                          title={`参与设计师：${members.map((m) => m.name).join('、') || owner?.name || '设计师'}`}
                        >
                          <span className="flex items-center -space-x-1.5 shrink-0">
                            {(members.length > 0 ? members : [owner]).slice(0, 3).map((m, idx) => (
                              <span
                                key={m?.id || idx}
                                className={`w-6 h-6 rounded-full text-[#FAF8F4] text-[10px] font-semibold flex items-center justify-center ring-2 ring-white ${
                                  idx === 0
                                    ? 'bg-gradient-to-br from-[#2B3533] to-[#1A201F]'
                                    : idx === 1
                                      ? 'bg-[#135B56]'
                                      : 'bg-[#7C5A2C]'
                                }`}
                              >
                                {m?.avatarInitials || '设'}
                              </span>
                            ))}
                          </span>
                          <span className="truncate">
                            {members.length > 1
                              ? `${members[0].name}等${members.length}人协作`
                              : owner?.name || '设计师'}
                          </span>
                        </span>
                        <div className="flex items-center gap-1 bg-[#F5F3EE] p-0.5 rounded-lg">
                          {STAGES.map((st) => (
                            <button
                              key={st.id}
                              type="button"
                              title={`打开画布 · ${st.title}`}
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

  // ==================== FREEFORM INFINITE CULTURAL-CREATIVE CANVAS WORKSPACE ====================
  return (
    <FreeformCanvasWorkspace
      key={task.id}
      task={task}
      tasks={tasks}
      isQuickMode={isQuickMode}
      initialStage={activeStage}
      initialTool={quickInitialTool}
      externalOpenToolRequest={externalOpenToolRequest}
      onClearExternalToolRequest={onClearExternalToolRequest}
      models={models}
      routingRules={routingRules}
      assignee={assignee}
      designers={designers}
      currentUserId={currentUserId}
      currentUserName={currentUserName || assignee.name}
      currentUserRole={currentUserRole}
      existingKnowledge={existingKnowledge}
      reusedPromptBanner={reusedPromptBanner}
      onClearReusedBanner={onClearReusedBanner}
      onBackToHub={() => {
        if (isQuickMode) {
          setQuickTask(null);
          setQuickInitialTool(undefined);
        }
        onBackToHub();
      }}
      onChangeStage={onChangeStage}
      onUpdateTask={handleUpdateTask}
      onArchiveQuickToProject={handleArchiveQuickToProject}
      onArchiveToKnowledge={onArchiveToKnowledge}
      onJumpToKnowledge={onJumpToKnowledge}
      onJumpToModels={onJumpToModels}
      onAiCallCompleted={onAiCallCompleted}
      onNotify={onNotify}
    />
  );
};
