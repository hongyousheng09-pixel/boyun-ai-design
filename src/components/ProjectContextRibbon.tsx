import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  History,
  MessageSquareWarning,
  RotateCcw,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { ConceptVariant, DesignStage, DesignTask, RevisionNote } from '../types';

interface ProjectContextRibbonProps {
  task: DesignTask;
  activeStage: DesignStage;
  masterConcept?: ConceptVariant;
  inpaintPreviewUrl?: string;
  activePrompt: string;
  revisionNotes: RevisionNote[];
  onChangeStage: (stage: DesignStage) => void;
  onOpenProjectBrief: () => void;
  onApplyRevisionToCurrentStep: (note: RevisionNote) => void;
  onToggleRevisionResolved: (noteId: string) => void;
  onRollbackVersion?: (versionId: string) => void;
  onPreviewImage: (src: string, title: string) => void;
}

export const ProjectContextRibbon: React.FC<ProjectContextRibbonProps> = ({
  task,
  activeStage,
  masterConcept,
  inpaintPreviewUrl,
  activePrompt,
  revisionNotes,
  onChangeStage,
  onOpenProjectBrief,
  onApplyRevisionToCurrentStep,
  onToggleRevisionResolved,
  onRollbackVersion,
  onPreviewImage,
}) => {
  const [openPanel, setOpenPanel] = useState<'revisions' | 'versions' | 'prompt' | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openPanel) return;
    const onOutside = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenPanel(null);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPanel(null);
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
    };
  }, [openPanel]);

  const unresolvedNotes = revisionNotes.filter((n) => !n.resolved);
  const masterImg = masterConcept?.image || task.concepts?.[0]?.image || '';
  const deepenImg = inpaintPreviewUrl || task.inpaintAfterImage || task.multiviewImage || task.packagingImage || '';

  const lineageNodes: {
    id: string;
    label: string;
    stage: DesignStage;
    img: string;
    ready: boolean;
    hint: string;
  }[] = [
    {
      id: 'artifact',
      label: '文物原型',
      stage: 'lineart',
      img: task.artifactImage,
      ready: Boolean(task.artifactImage),
      hint: `${task.artifactName}（${task.museum}）`,
    },
    {
      id: 'lineart',
      label: '01 线稿',
      stage: 'lineart',
      img: task.lineartImage,
      ready: Boolean(task.lineartImage),
      hint: '01 步提取的轮廓线稿与特征标注',
    },
    {
      id: 'master',
      label: '02 主方案',
      stage: 'concept',
      img: masterImg,
      ready: Boolean(masterImg),
      hint: masterConcept ? `主方案：${masterConcept.title}` : '02 步概念主方案',
    },
    {
      id: 'deepen',
      label: '03 深化稿',
      stage: 'deepen',
      img: deepenImg,
      ready: Boolean(deepenImg),
      hint: '03 步三视图 / 局部重绘 / 包装延伸成果',
    },
  ];

  const latestVersion = task.versions?.[0];

  return (
    <div
      ref={barRef}
      className="relative shrink-0 bg-[#F7F5EF]/95 border-b border-[#1C1917]/[0.07] px-5 py-1.5 flex items-center justify-between gap-3 z-10 text-xs"
    >
      {/* Left: Cultural Context Anchor + Locked Color Palette */}
      <button
        type="button"
        onClick={onOpenProjectBrief}
        title="点击查看完整项目任务书、文化背景与工艺规范"
        className="flex items-center gap-2.5 min-w-0 max-w-[300px] xl:max-w-[360px] px-2.5 py-1 rounded-xl hover:bg-white/80 transition-colors text-left cursor-pointer group"
      >
        <FileText className="w-3.5 h-3.5 text-[#135B56] shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[11px] text-[#5C5954] truncate">
            <span className="font-semibold text-[#1A1816] truncate">{task.museum}</span>
            <span className="text-[#C7C1B7]">·</span>
            <span className="shrink-0">{task.dynasty}</span>
            <span className="text-[#C7C1B7]">·</span>
            <span className="truncate text-[#6E6A63]">{task.artifactName}</span>
          </div>
        </div>
        {task.consistency?.colorPalette?.length > 0 && (
          <div className="hidden 2xl:flex items-center -space-x-1 shrink-0" title="已锁定项目标准色卡">
            {task.consistency.colorPalette.slice(0, 4).map((sw) => (
              <span
                key={sw.name}
                title={`${sw.name} (${sw.hex})`}
                className="w-3.5 h-3.5 rounded-full border border-white shadow-xs"
                style={{ backgroundColor: sw.hex }}
              />
            ))}
          </div>
        )}
      </button>

      {/* Center: Live Cross-Stage Asset Lineage Chain */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {lineageNodes.map((node, idx) => {
          const isCurrentStageNode =
            (activeStage === 'lineart' && node.id === 'lineart') ||
            (activeStage === 'concept' && node.id === 'master') ||
            (activeStage === 'deepen' && node.id === 'deepen');
          return (
            <React.Fragment key={node.id}>
              {idx > 0 && <ArrowRight className="w-3 h-3 text-[#C7C1B7] shrink-0" />}
              <button
                type="button"
                onClick={() => {
                  if (activeStage === node.stage && node.img) {
                    onPreviewImage(node.img, `${node.label} · ${node.hint}`);
                  } else {
                    onChangeStage(node.stage);
                  }
                }}
                title={`${node.hint}（点击切换环节或放大查看）`}
                className={`inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-lg border text-[11px] transition-all cursor-pointer shrink-0 ${
                  isCurrentStageNode
                    ? 'bg-white border-[#135B56]/40 text-[#135B56] font-semibold shadow-[0_1px_3px_rgba(19,91,86,0.08)]'
                    : node.ready
                      ? 'bg-white/70 border-[#1C1917]/[0.07] text-[#4B4843] hover:bg-white hover:border-[#135B56]/30'
                      : 'bg-transparent border-dashed border-[#1C1917]/[0.12] text-[#9C968E] hover:bg-white/60'
                }`}
              >
                {node.ready ? (
                  <img
                    src={node.img}
                    alt={node.label}
                    className="w-5 h-5 rounded-md object-cover border border-black/[0.06] bg-white shrink-0"
                  />
                ) : (
                  <span className="w-5 h-5 rounded-md bg-[#EFECE5] flex items-center justify-center text-[9px] text-[#9C968E] shrink-0">
                    待
                  </span>
                )}
                <span>{node.label}</span>
              </button>
            </React.Fragment>
          );
        })}
      </div>

      {/* Right: Shared Prompt Context + Unresolved Revisions + Version History */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Active Prompt Pill */}
        <button
          type="button"
          onClick={() => setOpenPanel((p) => (p === 'prompt' ? null : 'prompt'))}
          title="查看/核对当前项目贯穿各环节的主提示词与工艺约束"
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
            openPanel === 'prompt'
              ? 'bg-[#E9F3F1] border-[#135B56]/40 text-[#135B56]'
              : 'bg-white/80 border-[#1C1917]/[0.08] text-[#5C5954] hover:bg-white hover:text-[#1A1816]'
          }`}
        >
          <Sparkles className="w-3 h-3 text-[#135B56]" />
          <span className="hidden lg:inline">项目提示词</span>
        </button>

        {/* Unresolved Revision Notes Pill (Directly Actionable on ANY Stage!) */}
        <button
          type="button"
          onClick={() => setOpenPanel((p) => (p === 'revisions' ? null : 'revisions'))}
          title="查看馆方与内部修改意见，可一键带入当前环节提示词直接修改"
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
            unresolvedNotes.length > 0
              ? openPanel === 'revisions'
                ? 'bg-[#FEF3C7] border-[#D97706]/50 text-[#92400E]'
                : 'bg-[#FFFBEB] border-[#F59E0B]/40 text-[#B45309] hover:bg-[#FEF3C7]'
              : 'bg-white/80 border-[#1C1917]/[0.08] text-[#5C5954] hover:bg-white'
          }`}
        >
          {unresolvedNotes.length > 0 ? (
            <MessageSquareWarning className="w-3 h-3 text-[#D97706]" />
          ) : (
            <CheckCircle2 className="w-3 h-3 text-[#135B56]" />
          )}
          <span>
            {unresolvedNotes.length > 0 ? `待改意见 ${unresolvedNotes.length}` : '意见已清'}
          </span>
        </button>

        {/* Version History Pill */}
        <button
          type="button"
          onClick={() => setOpenPanel((p) => (p === 'versions' ? null : 'versions'))}
          title="随时查看当前项目全阶段修改历史并支持一键回退"
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
            openPanel === 'versions'
              ? 'bg-[#E9F3F1] border-[#135B56]/40 text-[#135B56]'
              : 'bg-white/80 border-[#1C1917]/[0.08] text-[#5C5954] hover:bg-white hover:text-[#1A1816]'
          }`}
        >
          <History className="w-3 h-3 text-[#135B56]" />
          <span className="font-mono">{latestVersion?.version || 'v1.0'}</span>
          <span className="hidden xl:inline text-[#8C877E]">({task.versions?.length || 0})</span>
        </button>
      </div>

      {/* Floating Contextual Popover Panel */}
      {openPanel === 'prompt' && (
        <div className="absolute right-5 top-full mt-1.5 w-[420px] rounded-2xl bg-[#FCFBF8] border border-[#1C1917]/[0.1] shadow-[0_18px_48px_rgba(28,25,23,0.14)] p-4 z-50 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-[#1A1816] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#135B56]" /> 当前项目共享上下文
            </div>
            <span className="text-[10.5px] text-[#135B56] bg-[#E9F3F1] px-2 py-0.5 rounded-full">
              跨环节自动保留
            </span>
          </div>
          <div className="space-y-1.5">
            <div className="text-[10.5px] font-medium text-[#8C877E]">当前主设计提示词</div>
            <div className="p-2.5 rounded-xl bg-[#F4F1EA] text-[11.5px] text-[#1A1816] leading-relaxed max-h-28 overflow-y-auto">
              {activePrompt || '暂未录入提示词'}
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-[10.5px] font-medium text-[#8C877E]">锁定工艺与材质约束</div>
            <div className="text-[11.5px] text-[#4B4843] leading-relaxed">
              {task.constraints || '暂无特殊工艺约束'}
            </div>
            {task.materials?.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {task.materials.map((m) => (
                  <span
                    key={m}
                    className="px-2 py-0.5 rounded-md bg-white border border-[#1C1917]/[0.08] text-[10.5px] text-[#5C5954]"
                  >
                    {m}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {openPanel === 'revisions' && (
        <div className="absolute right-5 top-full mt-1.5 w-[440px] rounded-2xl bg-[#FCFBF8] border border-[#1C1917]/[0.1] shadow-[0_18px_48px_rgba(28,25,23,0.14)] p-4 z-50 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-[#1A1816] flex items-center gap-1.5">
              <MessageSquareWarning className="w-3.5 h-3.5 text-[#D97706]" />
              项目修改意见（带入当前环节直接返工）
            </div>
            <button
              type="button"
              onClick={() => {
                setOpenPanel(null);
                onChangeStage('archive');
              }}
              className="text-[11px] text-[#135B56] hover:underline cursor-pointer"
            >
              管理全部意见
            </button>
          </div>
          {revisionNotes.length === 0 ? (
            <div className="py-5 text-center text-xs text-[#8C877E]">当前暂无修改意见</div>
          ) : (
            <div className="space-y-2 max-h-[280px] overflow-y-auto pr-0.5">
              {revisionNotes.map((note) => (
                <div
                  key={note.id}
                  className={`p-2.5 rounded-xl border text-xs space-y-2 ${
                    note.resolved
                      ? 'bg-[#F7F5EF]/60 border-[#1C1917]/[0.05] opacity-65'
                      : 'bg-white border-[#F59E0B]/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-[#EFECE5] text-[10px] font-medium text-[#5C5954]">
                          {note.source}
                        </span>
                        <span className="text-[10px] font-mono text-[#8C877E]">{note.versionRef}</span>
                      </div>
                      <p className={`text-[11.5px] leading-relaxed ${note.resolved ? 'line-through text-[#8C877E]' : 'text-[#1A1816]'}`}>
                        {note.content}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-1.5">
                    {!note.resolved && (
                      <button
                        type="button"
                        onClick={() => {
                          onApplyRevisionToCurrentStep(note);
                          setOpenPanel(null);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E9F3F1] hover:bg-[#DCECE9] text-[#135B56] text-[11px] font-medium cursor-pointer transition-colors"
                      >
                        <Wand2 className="w-3 h-3" />
                        带入当前步骤修改
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleRevisionResolved(note.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#1C1917]/[0.09] bg-white hover:bg-[#F4F1EA] text-[11px] text-[#5C5954] cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                      {note.resolved ? '重新打开' : '标为已改'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {openPanel === 'versions' && (
        <div className="absolute right-5 top-full mt-1.5 w-[420px] rounded-2xl bg-[#FCFBF8] border border-[#1C1917]/[0.1] shadow-[0_18px_48px_rgba(28,25,23,0.14)] p-4 z-50 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-[#1A1816] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#135B56]" />
              项目阶段成果与修改历史（{task.versions?.length || 0}）
            </div>
            <button
              type="button"
              onClick={() => {
                setOpenPanel(null);
                onChangeStage('archive');
              }}
              className="text-[11px] text-[#135B56] hover:underline cursor-pointer"
            >
              前往导出对比
            </button>
          </div>
          {!task.versions || task.versions.length === 0 ? (
            <div className="py-5 text-center text-xs text-[#8C877E]">暂无历史版本快照</div>
          ) : (
            <div className="space-y-2 max-h-[280px] overflow-y-auto pr-0.5">
              {task.versions.map((ver) => (
                <div
                  key={ver.id}
                  className="p-2 rounded-xl bg-white border border-[#1C1917]/[0.07] flex items-center gap-2.5"
                >
                  <img
                    src={ver.image}
                    alt={ver.title}
                    onClick={() => onPreviewImage(ver.image, `${ver.version} · ${ver.title}`)}
                    className="w-11 h-11 rounded-lg object-cover border border-black/[0.06] shrink-0 cursor-zoom-in"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[11px] font-semibold text-[#135B56]">{ver.version}</span>
                      <span className="text-[11.5px] font-medium text-[#1A1816] truncate">{ver.title}</span>
                    </div>
                    <div className="text-[10.5px] text-[#8C877E] truncate mt-0.5">{ver.note}</div>
                  </div>
                  {onRollbackVersion && (
                    <button
                      type="button"
                      onClick={() => {
                        onRollbackVersion(ver.id);
                        setOpenPanel(null);
                      }}
                      title="回退恢复到此版本"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#1C1917]/[0.09] hover:border-[#135B56] hover:text-[#135B56] text-[10.5px] text-[#5C5954] shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      回退
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
