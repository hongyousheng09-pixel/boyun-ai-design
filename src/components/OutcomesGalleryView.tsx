import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookmarkPlus,
  Check,
  Columns2,
  Download,
  Eye,
  Loader2,
  Package,
  Search,
  Star,
  X,
} from 'lucide-react';
import type { DesignTask, KnowledgeAsset, PilotDesigner, UserRole } from '../types';
import { StudioSelect } from './StudioSelect';
import { ImageLightbox } from './ImageLightbox';
import { buildZipBlob, fetchImageAsBytes, triggerBlobDownload } from '../utils/zipBuilder';

export interface OutcomeItem {
  id: string;
  taskId: string;
  taskTitle: string;
  taskCode: string;
  museum: string;
  dynasty: string;
  category: string;
  assigneeId: string;
  assigneeIds: string[];
  designerName: string;
  group: string;
  groups: string[];
  stageLabel: '文物原图' | '白描线稿' | '概念方案' | '三视图/深化' | '包装图' | '历史版本';
  stageKey: 'artifact' | 'lineart' | 'concept' | 'deepen' | 'packaging' | 'version';
  title: string;
  image: string;
  referenceImage?: string;
  prompt?: string;
  modelId?: string;
  isMaster?: boolean;
  createdAt?: string;
}

interface OutcomesGalleryViewProps {
  tasks: DesignTask[];
  designers: PilotDesigner[];
  groups: string[];
  currentRole: UserRole;
  currentUserName: string;
  onOpenInWorkbench: (taskId: string) => void;
  onArchiveToKnowledge?: (asset: KnowledgeAsset) => void;
  onNotify?: (msg: string) => void;
}

export const OutcomesGalleryView: React.FC<OutcomesGalleryViewProps> = ({
  tasks,
  designers,
  groups,
  currentRole,
  currentUserName,
  onOpenInWorkbench,
  onArchiveToKnowledge,
  onNotify,
}) => {
  const canSeeAll = currentRole === 'lead' || currentRole === 'reviewer';
  const isReviewer = currentRole === 'reviewer';
  const [search, setSearch] = useState('');
  const [taskFilter, setTaskFilter] = useState('all');
  const [groupFilter, setGroupFilter] = useState('all');
  const [designerFilter, setDesignerFilter] = useState('all');
  const [stageFilter, setStageFilter] = useState<'all' | OutcomeItem['stageKey']>('all');
  const [onlyMaster, setOnlyMaster] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [packingZip, setPackingZip] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [lightbox, setLightbox] = useState<{ src: string; title: string; subtitle?: string } | null>(null);

  const allItems = useMemo<OutcomeItem[]>(() => {
    const out: OutcomeItem[] = [];
    const getDesigner = (id: string) => designers.find((d) => d.id === id);
    for (const t of tasks) {
      const taskAssigneeIds = Array.from(
        new Set((Array.isArray(t.assigneeIds) && t.assigneeIds.length > 0 ? t.assigneeIds : [t.assigneeId]).filter(Boolean))
      );
      const members = taskAssigneeIds
        .map((id) => getDesigner(id))
        .filter((m): m is PilotDesigner => Boolean(m));
      const d = members[0] || getDesigner(t.assigneeId);
      const designerName = members.length > 1 ? members.map((m) => m.name).join('、') : d?.name || '设计师';
      const group = d?.group || '设计部';
      const memberGroups = Array.from(new Set(members.map((m) => m.group).filter(Boolean)));
      const seen = new Set<string>();
      const pushUnique = (item: Omit<OutcomeItem, 'assigneeIds' | 'groups'>) => {
        if (!item.image || seen.has(`${item.stageKey}:${item.image}`)) return;
        seen.add(`${item.stageKey}:${item.image}`);
        out.push({ ...item, assigneeIds: taskAssigneeIds, groups: memberGroups.length > 0 ? memberGroups : [group] });
      };
      if (t.artifactImage) {
        pushUnique({
          id: `${t.id}-artifact`,
          taskId: t.id,
          taskTitle: t.title,
          taskCode: t.code,
          museum: t.museum,
          dynasty: t.dynasty,
          category: t.category,
          assigneeId: t.assigneeId,
          designerName,
          group,
          stageLabel: '文物原图',
          stageKey: 'artifact',
          title: t.artifactName || '文物原图',
          image: t.artifactImage,
          createdAt: t.dispatchedAt,
        });
      }
      if (t.lineartImage) {
        pushUnique({
          id: `${t.id}-lineart`,
          taskId: t.id,
          taskTitle: t.title,
          taskCode: t.code,
          museum: t.museum,
          dynasty: t.dynasty,
          category: t.category,
          assigneeId: t.assigneeId,
          designerName,
          group,
          stageLabel: '白描线稿',
          stageKey: 'lineart',
          title: `${t.artifactName || t.title} · 线稿`,
          image: t.lineartImage,
          referenceImage: t.artifactImage,
        });
      }
      for (const c of t.concepts || []) {
        pushUnique({
          id: `${t.id}-c-${c.id}`,
          taskId: t.id,
          taskTitle: t.title,
          taskCode: t.code,
          museum: t.museum,
          dynasty: t.dynasty,
          category: t.category,
          assigneeId: t.assigneeId,
          designerName,
          group,
          stageLabel: '概念方案',
          stageKey: 'concept',
          title: c.title || '概念方案',
          image: c.image,
          referenceImage: t.artifactImage,
          prompt: c.prompt,
          modelId: c.modelId,
          isMaster: Boolean(c.isMaster),
          createdAt: c.createdAt,
        });
      }
      if (t.multiviewImage) {
        pushUnique({
          id: `${t.id}-mv`,
          taskId: t.id,
          taskTitle: t.title,
          taskCode: t.code,
          museum: t.museum,
          dynasty: t.dynasty,
          category: t.category,
          assigneeId: t.assigneeId,
          designerName,
          group,
          stageLabel: '三视图/深化',
          stageKey: 'deepen',
          title: `${t.title} · 多视角三视图`,
          image: t.multiviewImage,
          referenceImage: t.artifactImage,
        });
      }
      if (t.packagingImage) {
        pushUnique({
          id: `${t.id}-pkg`,
          taskId: t.id,
          taskTitle: t.title,
          taskCode: t.code,
          museum: t.museum,
          dynasty: t.dynasty,
          category: t.category,
          assigneeId: t.assigneeId,
          designerName,
          group,
          stageLabel: '包装图',
          stageKey: 'packaging',
          title: `${t.title} · 配套礼盒包装`,
          image: t.packagingImage,
          referenceImage: t.artifactImage,
        });
      }
      for (const v of t.versions || []) {
        pushUnique({
          id: `${t.id}-v-${v.id}`,
          taskId: t.id,
          taskTitle: t.title,
          taskCode: t.code,
          museum: t.museum,
          dynasty: t.dynasty,
          category: t.category,
          assigneeId: t.assigneeId,
          designerName,
          group,
          stageLabel: '历史版本',
          stageKey: 'version',
          title: `${v.version} · ${v.title}`,
          image: v.image,
          referenceImage: t.artifactImage,
          modelId: v.modelId,
          createdAt: v.timestamp,
        });
      }
    }
    return out;
  }, [tasks, designers]);

  const filtered = useMemo(() => {
    return allItems.filter((it) => {
      if (taskFilter !== 'all' && it.taskId !== taskFilter) return false;
      if (canSeeAll && groupFilter !== 'all' && !it.groups.includes(groupFilter)) return false;
      if (canSeeAll && designerFilter !== 'all' && !it.assigneeIds.includes(designerFilter)) return false;
      if (stageFilter !== 'all' && it.stageKey !== stageFilter) return false;
      if (onlyMaster && !it.isMaster) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${it.title} ${it.taskTitle} ${it.museum} ${it.designerName} ${it.group} ${it.stageLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allItems, taskFilter, canSeeAll, groupFilter, designerFilter, stageFilter, onlyMaster, search]);

  const selectedItems = useMemo(
    () => allItems.filter((it) => selectedIds.includes(it.id)),
    [allItems, selectedIds]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBatchExportZip = async () => {
    const targets = selectedItems.length > 0 ? selectedItems : filtered.slice(0, 30);
    if (targets.length === 0) return;
    setPackingZip(true);
    try {
      const entries: { name: string; data: Uint8Array | string }[] = [];
      const manifest: string[] = [
        '# 博韵云创 · 跨项目成果批量导出清单',
        `导出时间：${new Date().toLocaleString()}`,
        `成果数量：${targets.length} 张`,
        '',
      ];
      let idx = 1;
      for (const it of targets) {
        const bytes = await fetchImageAsBytes(it.image);
        const safeName = `${String(idx).padStart(2, '0')}_${it.taskCode}_${it.stageLabel}_${it.title}`
          .replace(/[\\/:*?"<>|\s]+/g, '_')
          .slice(0, 80);
        if (bytes) {
          entries.push({ name: `${safeName}.png`, data: bytes });
        }
        manifest.push(`${idx}. [${it.stageLabel}] ${it.title} — 项目：${it.taskTitle} / 设计师：${it.designerName}（${it.group}）`);
        idx++;
      }
      entries.push({ name: '成果清单.md', data: manifest.join('\n') });
      const blob = buildZipBlob(entries);
      triggerBlobDownload(blob, `博韵云创_成果汇总_${targets.length}张.zip`);
      onNotify?.(`已批量打包导出 ${targets.length} 份成果（ZIP）`);
    } catch (err) {
      onNotify?.(err instanceof Error ? `批量导出失败：${err.message}` : '批量导出失败');
    } finally {
      setPackingZip(false);
    }
  };

  const handleDownloadOne = async (it: OutcomeItem) => {
    const bytes = await fetchImageAsBytes(it.image);
    if (!bytes) {
      window.open(it.image, '_blank');
      return;
    }
    const safe = `${it.taskCode}_${it.title}`.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 72);
    triggerBlobDownload(new Blob([bytes.slice().buffer], { type: 'image/png' }), `${safe}.png`);
  };

  const allGroups = Array.from(new Set([...groups, ...designers.map((d) => d.group)].filter(Boolean)));

  return (
    <div className="space-y-4">
      {/* Filter & Batch Action Bar */}
      <div className="studio-toolbar rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#8C877E] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜成果名、项目、馆别、设计师..."
              className="pl-8 pr-3 py-1.5 rounded-xl bg-white border border-black/[0.08] text-xs outline-none focus:border-[#135B56] w-52"
            />
          </div>
          <StudioSelect
            value={taskFilter}
            onChange={setTaskFilter}
            className="min-w-[140px]"
            options={[
              { value: 'all', label: '全部项目' },
              ...tasks.map((t) => ({ value: t.id, label: t.title.slice(0, 14) })),
            ]}
          />
          {canSeeAll && (
            <>
              <StudioSelect
                value={groupFilter}
                onChange={setGroupFilter}
                className="min-w-[116px]"
                options={[
                  { value: 'all', label: '全部设计部' },
                  ...allGroups.map((g) => ({ value: g, label: g })),
                ]}
              />
              <StudioSelect
                value={designerFilter}
                onChange={setDesignerFilter}
                className="min-w-[112px]"
                options={[
                  { value: 'all', label: '全部设计师' },
                  ...designers.filter((d) => d.role !== 'reviewer').map((d) => ({ value: d.id, label: d.name })),
                ]}
              />
            </>
          )}
          <StudioSelect
            value={stageFilter}
            onChange={(v) => setStageFilter(v as 'all' | OutcomeItem['stageKey'])}
            className="min-w-[112px]"
            options={[
              { value: 'all', label: '全部阶段' },
              { value: 'artifact', label: '文物原图' },
              { value: 'lineart', label: '白描线稿' },
              { value: 'concept', label: '概念方案' },
              { value: 'deepen', label: '三视图/深化' },
              { value: 'packaging', label: '包装图' },
              { value: 'version', label: '历史版本' },
            ]}
          />
          <button
            type="button"
            onClick={() => setOnlyMaster((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer transition-colors ${
              onlyMaster
                ? 'bg-[#FEF6E7] text-[#A67C35] border-[#C49340]/40'
                : 'bg-white text-[#5C5954] border-black/[0.08] hover:border-[#C49340]/40'
            }`}
          >
            <Star className={`w-3 h-3 ${onlyMaster ? 'fill-[#C49340]' : ''}`} />
            仅看主方案
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[#7A756D]">
            共 {filtered.length} 份{selectedIds.length > 0 ? ` · 已选 ${selectedIds.length}` : ''}
          </span>
          {selectedIds.length >= 2 && selectedIds.length <= 4 && (
            <button
              type="button"
              onClick={() => setCompareOpen(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#E9F3F1] hover:bg-[#D4EAE6] text-[#135B56] text-xs font-semibold cursor-pointer"
            >
              <Columns2 className="w-3.5 h-3.5" />
              同屏对照 ({selectedIds.length})
            </button>
          )}
          <button
            type="button"
            disabled={packingZip || filtered.length === 0}
            onClick={() => void handleBatchExportZip()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#135B56] hover:bg-[#0F4945] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            {packingZip ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Package className="w-3.5 h-3.5" />}
            {selectedIds.length > 0 ? `批量导出 (${selectedIds.length})` : '批量导出 ZIP'}
          </button>
        </div>
      </div>

      {/* Outcomes Grid */}
      {filtered.length === 0 ? (
        <div className="studio-card rounded-2xl py-16 text-center text-xs text-[#8C877E]">
          当前筛选条件下暂无成果图稿，可放宽筛选条件或进入工作台生成。
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {filtered.map((it) => {
            const checked = selectedIds.includes(it.id);
            return (
              <div
                key={it.id}
                className={`studio-card rounded-2xl overflow-hidden flex flex-col border transition-all group ${
                  checked ? 'border-[#135B56] ring-2 ring-[#135B56]/20' : 'border-black/[0.06]'
                }`}
              >
                <div className="relative aspect-square bg-[#F2F0EB] overflow-hidden">
                  <img
                    src={it.image}
                    alt={it.title}
                    loading="lazy"
                    onClick={() =>
                      setLightbox({
                        src: it.image,
                        title: it.title,
                        subtitle: `${it.taskTitle} · ${it.designerName}（${it.group}）`,
                      })
                    }
                    className="w-full h-full object-cover cursor-zoom-in group-hover:scale-[1.03] transition-transform duration-300"
                  />
                  <button
                    type="button"
                    onClick={() => toggleSelect(it.id)}
                    title={checked ? '取消选择' : '勾选以对照或批量导出'}
                    className={`absolute top-2.5 left-2.5 w-5 h-5 rounded-md flex items-center justify-center border cursor-pointer transition-colors ${
                      checked
                        ? 'bg-[#135B56] border-[#135B56] text-white'
                        : 'bg-white/90 border-black/20 text-transparent hover:border-[#135B56]'
                    }`}
                  >
                    <Check className="w-3 h-3" />
                  </button>
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1">
                    {it.isMaster && (
                      <span className="px-1.5 py-0.5 rounded-md bg-[#FEF6E7]/95 text-[#A67C35] text-[10px] font-semibold">
                        主方案
                      </span>
                    )}
                    <span className="px-1.5 py-0.5 rounded-md bg-black/60 text-white text-[10px] backdrop-blur-xs">
                      {it.stageLabel}
                    </span>
                  </div>
                </div>
                <div className="p-3 space-y-1.5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="text-xs font-semibold text-[#1A1816] line-clamp-1" title={it.title}>
                      {it.title}
                    </div>
                    <div className="text-[10.5px] text-[#7A756D] line-clamp-1 mt-0.5">
                      {it.taskTitle} · {it.designerName}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-black/[0.05] text-[11px]">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setLightbox({ src: it.image, title: it.title, subtitle: it.taskTitle })}
                        title="预览大图"
                        className="p-1 rounded hover:bg-black/5 text-[#5C5954] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownloadOne(it)}
                        title="下载原图"
                        className="p-1 rounded hover:bg-black/5 text-[#5C5954] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      {!isReviewer && onArchiveToKnowledge && (
                        <button
                          type="button"
                          onClick={() => {
                            onArchiveToKnowledge({
                              id: `ka-out-${Date.now()}`,
                              type: it.stageKey === 'artifact' ? 'artifact' : 'case',
                              title: it.title,
                              museum: it.museum,
                              dynasty: it.dynasty,
                              category: it.category,
                              image: it.image,
                              referenceImage: it.referenceImage,
                              prompt: it.prompt,
                              modelId: it.modelId,
                              sourceTaskId: it.taskId,
                              sourceTaskTitle: it.taskTitle,
                              version: it.stageLabel,
                              designPhilosophy: `源自项目「${it.taskTitle}」(${it.stageLabel})`,
                              author: currentUserName,
                              department: it.group,
                              scope: 'department',
                              tags: [it.dynasty, it.category, it.stageLabel].filter(Boolean),
                              reuseCount: 0,
                              createdAt: new Date().toISOString().slice(0, 10),
                            });
                          }}
                          title="一键收藏入知识库"
                          className="p-1 rounded hover:bg-black/5 text-[#B08948] cursor-pointer"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenInWorkbench(it.taskId)}
                      className="inline-flex items-center gap-0.5 text-[#135B56] font-medium hover:underline cursor-pointer"
                    >
                      去画布 <ArrowUpRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Side-by-Side 2-4 Image Compare Modal */}
      {compareOpen && selectedItems.length >= 2 && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setCompareOpen(false)}
        >
          <div
            className="w-full max-w-[1200px] max-h-[90vh] bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-12 px-5 border-b border-black/[0.08] flex items-center justify-between bg-[#FAF9F6]">
              <span className="text-sm font-bold text-[#1A1816] flex items-center gap-1.5">
                <Columns2 className="w-4 h-4 text-[#135B56]" />
                跨项目成果同屏对照（{selectedItems.length} 张）
              </span>
              <button
                type="button"
                onClick={() => setCompareOpen(false)}
                className="p-1 rounded-lg hover:bg-black/5 text-[#5C5954] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              className={`p-5 overflow-auto grid gap-4 ${
                selectedItems.length === 2
                  ? 'grid-cols-2'
                  : selectedItems.length === 3
                    ? 'grid-cols-3'
                    : 'grid-cols-2 lg:grid-cols-4'
              }`}
            >
              {selectedItems.slice(0, 4).map((it) => (
                <div key={it.id} className="rounded-xl border border-black/[0.08] overflow-hidden bg-[#FAF9F6]">
                  <img src={it.image} alt={it.title} className="w-full aspect-square object-contain bg-white" />
                  <div className="p-3 space-y-1 text-xs">
                    <div className="font-semibold text-[#1A1816]">{it.title}</div>
                    <div className="text-[11px] text-[#7A756D]">
                      {it.taskTitle} · {it.stageLabel} · {it.designerName}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {lightbox && (
        <ImageLightbox
          src={lightbox.src}
          title={lightbox.title}
          subtitle={lightbox.subtitle}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
};
