import React, { useMemo, useRef, useState } from 'react';
import {
  X,
  Upload,
  Search,
  Check,
  Trash2,
  PlusCircle,
  Layers,
  Loader2,
  Pencil,
  FileImage,
} from 'lucide-react';
import type {
  DesignTask,
  ReferenceMaterial,
  ReferenceMaterialType,
  ReferenceViewAngle,
} from '../../types';
import { api } from '../../api';

export const MATERIAL_TYPE_LABELS: Record<ReferenceMaterialType, string> = {
  artifact_photo: '文物照片',
  motif_detail: '局部纹样',
  hand_sketch: '手绘线稿',
  material_ref: '材质参考',
};

export const VIEW_ANGLE_LABELS: Record<ReferenceViewAngle, string> = {
  front: '正面',
  side: '侧面',
  back: '背面',
  top: '俯视',
  motif_detail: '纹样细节',
  other: '其他视角',
};

interface ReferenceMaterialDrawerProps {
  task: DesignTask;
  currentUserName: string;
  isReviewer?: boolean;
  onUpdateTask: (updated: DesignTask) => void;
  onImportToCanvas: (items: ReferenceMaterial[]) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const ReferenceMaterialDrawer: React.FC<ReferenceMaterialDrawerProps> = ({
  task,
  currentUserName,
  isReviewer = false,
  onUpdateTask,
  onImportToCanvas,
  onClose,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ReferenceMaterialType>('all');
  const [angleFilter, setAngleFilter] = useState<'all' | ReferenceViewAngle>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Default batch upload metadata
  const [batchType, setBatchType] = useState<ReferenceMaterialType>('artifact_photo');
  const [batchAngle, setBatchAngle] = useState<ReferenceViewAngle>('front');
  const [batchSource, setBatchSource] = useState<string>(task.museum || '馆方提供原图');
  const [batchUsageNote, setBatchUsageNote] = useState<string>('');

  // Ensure existing project's main artifact image is visible even if referenceMaterials hasn't been initialized yet
  const materials: ReferenceMaterial[] = useMemo(() => {
    const stored = task.referenceMaterials || [];
    if (stored.length > 0) return stored;
    const base: ReferenceMaterial[] = [];
    if (task.artifactImage) {
      base.push({
        id: `ref-main-${task.id}`,
        name: task.artifactName || '项目主文物原型图',
        url: task.artifactImage,
        originalFileName: task.artifactFileName || '文物主图.jpg',
        materialType: 'artifact_photo',
        viewAngle: 'front',
        source: task.museum || '馆藏文物原件',
        usageNote: '项目立项主参考原图，保留核心器型与主纹样',
        uploadedBy: task.dispatchedBy || '设计主管',
        uploadedAt: task.dispatchedAt || '立项导入',
      });
    }
    if (task.sketchImage?.url) {
      base.push({
        id: `ref-sketch-${task.id}`,
        name: task.sketchImage.name || '手绘参考线稿',
        url: task.sketchImage.url,
        originalFileName: task.sketchImage.name,
        materialType: 'hand_sketch',
        viewAngle: 'motif_detail',
        source: '设计师手绘参考',
        usageNote: '手绘线稿底稿参考',
        uploadedBy: currentUserName,
        uploadedAt: task.dispatchedAt || '立项导入',
      });
    }
    return base;
  }, [task, currentUserName]);

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return materials.filter((item) => {
      if (typeFilter !== 'all' && item.materialType !== typeFilter) return false;
      if (angleFilter !== 'all' && item.viewAngle !== angleFilter) return false;
      if (q) {
        const hay = `${item.name} ${item.source} ${item.usageNote} ${item.originalFileName || ''} ${
          MATERIAL_TYPE_LABELS[item.materialType]
        } ${VIEW_ANGLE_LABELS[item.viewAngle]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [materials, searchText, typeFilter, angleFilter]);

  const persistMaterials = (next: ReferenceMaterial[]) => {
    onUpdateTask({ ...task, referenceMaterials: next });
  };

  const handleBatchFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (isReviewer) {
      onNotify('审核只读角色不可上传素材');
      return;
    }
    setUploading(true);
    try {
      const files = Array.from(fileList).slice(0, 20);
      const added: ReferenceMaterial[] = [];
      for (const file of files) {
        const uploaded = await api.uploadFile(file);
        const baseName = file.name.replace(/\.[^.]+$/, '');
        added.push({
          id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: baseName || '文物参考图',
          url: uploaded.url,
          originalFileName: file.name,
          materialType: batchType,
          viewAngle: batchAngle,
          source: batchSource.trim() || task.museum || '馆方提供原图',
          usageNote: batchUsageNote.trim() || '用于器型轮廓与纹样细节核对',
          uploadedBy: currentUserName,
          uploadedAt: new Date().toLocaleString('zh-CN', { hour12: false }).slice(5, 16),
        });
      }
      const next = [...added, ...materials];
      persistMaterials(next);
      onNotify(`已批量入库 ${added.length} 份参考素材（保留原文件并生成预览）`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '批量上传参考素材失败');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateItemField = (id: string, patch: Partial<ReferenceMaterial>) => {
    const next = materials.map((m) => (m.id === id ? { ...m, ...patch } : m));
    persistMaterials(next);
  };

  const deleteItem = (id: string) => {
    const next = materials.filter((m) => m.id !== id);
    persistMaterials(next);
    setSelectedIds((prev) => prev.filter((x) => x !== id));
    onNotify('已从项目参考素材库移除该项');
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleImportSelected = () => {
    const picked = materials.filter((m) => selectedIds.includes(m.id));
    if (picked.length === 0) return;
    onImportToCanvas(picked);
    setSelectedIds([]);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-[2px]" onClick={onClose}>
      <div
        className="w-full max-w-[600px] h-full bg-[#FBF9F5] shadow-2xl border-l border-[#1C1917]/10 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#1C1917]/[0.08] bg-white flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#135B56]" />
              <h3 className="text-[15px] font-semibold text-[#1A1D1C]">项目参考素材库</h3>
              <span className="px-2 py-0.5 rounded-full text-[11px] bg-[#135B56]/10 text-[#135B56] font-medium">
                {materials.length} 份
              </span>
            </div>
            <p className="text-[11.5px] text-[#6E7370] mt-0.5">
              批量上传文物照片/局部纹样/手绘线稿，标注来源、使用说明与正/侧/细节视角，随时检索带入画布
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-black/5 flex items-center justify-center text-[#5C5954] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Batch Upload Bar */}
        {!isReviewer && (
          <div className="px-5 py-3.5 bg-[#F5F2EB] border-b border-[#1C1917]/[0.08] space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <label className="block text-[10.5px] text-[#6E7370] mb-1">默认素材类型</label>
                <select
                  value={batchType}
                  onChange={(e) => setBatchType(e.target.value as ReferenceMaterialType)}
                  className="w-full px-2 py-1.5 rounded-lg bg-white border border-[#1C1917]/12 text-xs text-[#1A1D1C]"
                >
                  {(Object.keys(MATERIAL_TYPE_LABELS) as ReferenceMaterialType[]).map((k) => (
                    <option key={k} value={k}>
                      {MATERIAL_TYPE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10.5px] text-[#6E7370] mb-1">默认视角标记</label>
                <select
                  value={batchAngle}
                  onChange={(e) => setBatchAngle(e.target.value as ReferenceViewAngle)}
                  className="w-full px-2 py-1.5 rounded-lg bg-white border border-[#1C1917]/12 text-xs text-[#1A1D1C]"
                >
                  {(Object.keys(VIEW_ANGLE_LABELS) as ReferenceViewAngle[]).map((k) => (
                    <option key={k} value={k}>
                      {VIEW_ANGLE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-[10.5px] text-[#6E7370] mb-1">文物来源标注</label>
                <input
                  value={batchSource}
                  onChange={(e) => setBatchSource(e.target.value)}
                  placeholder="如：浙江省博物馆馆藏高清原拍"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-[#1C1917]/12 text-xs text-[#1A1D1C]"
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                value={batchUsageNote}
                onChange={(e) => setBatchUsageNote(e.target.value)}
                placeholder="使用说明（选填，如：仅提取口沿云雷纹，不可改变主釉色）"
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#1C1917]/12 text-xs text-[#1A1D1C]"
              />
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => void handleBatchFiles(e.target.files)}
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0D4642] text-white text-xs font-medium cursor-pointer shrink-0 disabled:opacity-60"
              >
                {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                {uploading ? '上传中...' : '批量上传参考图'}
              </button>
            </div>
          </div>
        )}

        {/* Filter & Search Bar */}
        <div className="px-5 py-3 bg-white border-b border-[#1C1917]/[0.07] space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#868B87] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="按素材名称、原文件名、文物来源或使用说明检索..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#F5F3EE] border border-transparent focus:border-[#135B56]/40 focus:bg-white text-xs text-[#1A1D1C] outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10.5px] text-[#868B87]">类型:</span>
            <button
              type="button"
              onClick={() => setTypeFilter('all')}
              className={`px-2 py-0.5 rounded-md text-[11px] cursor-pointer ${
                typeFilter === 'all' ? 'bg-[#135B56] text-white' : 'bg-[#F2EFE9] text-[#5C5954] hover:bg-[#E7E3DA]'
              }`}
            >
              全部
            </button>
            {(Object.keys(MATERIAL_TYPE_LABELS) as ReferenceMaterialType[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTypeFilter(k)}
                className={`px-2 py-0.5 rounded-md text-[11px] cursor-pointer ${
                  typeFilter === k ? 'bg-[#135B56] text-white' : 'bg-[#F2EFE9] text-[#5C5954] hover:bg-[#E7E3DA]'
                }`}
              >
                {MATERIAL_TYPE_LABELS[k]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10.5px] text-[#868B87]">视角:</span>
            <button
              type="button"
              onClick={() => setAngleFilter('all')}
              className={`px-2 py-0.5 rounded-md text-[11px] cursor-pointer ${
                angleFilter === 'all' ? 'bg-[#9A6B2F] text-white' : 'bg-[#F2EFE9] text-[#5C5954] hover:bg-[#E7E3DA]'
              }`}
            >
              全部视角
            </button>
            {(Object.keys(VIEW_ANGLE_LABELS) as ReferenceViewAngle[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setAngleFilter(k)}
                className={`px-2 py-0.5 rounded-md text-[11px] cursor-pointer ${
                  angleFilter === k ? 'bg-[#9A6B2F] text-white' : 'bg-[#F2EFE9] text-[#5C5954] hover:bg-[#E7E3DA]'
                }`}
              >
                {VIEW_ANGLE_LABELS[k]}
              </button>
            ))}
          </div>
        </div>

        {/* Material List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {filtered.length === 0 ? (
            <div className="py-16 text-center text-xs text-[#868B87]">
              <FileImage className="w-8 h-8 mx-auto mb-2 opacity-40" />
              暂无符合筛选条件的项目参考素材
            </div>
          ) : (
            filtered.map((item) => {
              const checked = selectedIds.includes(item.id);
              const isEditing = editingId === item.id;
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-3 bg-white transition-all ${
                    checked ? 'border-[#135B56] ring-1 ring-[#135B56]/20' : 'border-[#1C1917]/10'
                  }`}
                >
                  <div className="flex gap-3">
                    {/* Thumbnail + Checkbox */}
                    <div
                      className="relative w-24 h-24 rounded-lg overflow-hidden bg-[#F2EFE9] shrink-0 cursor-pointer border border-black/5"
                      onClick={() => toggleSelect(item.id)}
                    >
                      <img src={item.url} alt={item.name} className="w-full h-full object-cover" />
                      <div
                        className={`absolute top-1.5 left-1.5 w-5 h-5 rounded-md flex items-center justify-center border ${
                          checked
                            ? 'bg-[#135B56] border-[#135B56] text-white'
                            : 'bg-white/90 border-black/20 text-transparent'
                        }`}
                      >
                        <Check className="w-3 h-3" />
                      </div>
                    </div>

                    {/* Metadata */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-[#1A1D1C] truncate">{item.name}</div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            <span className="px-1.5 py-0.5 rounded bg-[#135B56]/10 text-[#135B56] text-[10.5px] font-medium">
                              {MATERIAL_TYPE_LABELS[item.materialType]}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-[#9A6B2F]/12 text-[#855921] text-[10.5px] font-medium">
                              视角：{VIEW_ANGLE_LABELS[item.viewAngle]}
                            </span>
                            {item.originalFileName && (
                              <span className="text-[10.5px] text-[#868B87] truncate max-w-[160px]" title={item.originalFileName}>
                                原件：{item.originalFileName}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {!isReviewer && (
                            <button
                              type="button"
                              onClick={() => setEditingId(isEditing ? null : item.id)}
                              className="p-1.5 rounded-lg hover:bg-black/5 text-[#5C5954] cursor-pointer"
                              title="编辑来源与视角标注"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onImportToCanvas([item])}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#135B56]/10 hover:bg-[#135B56] text-[#135B56] hover:text-white text-[11px] font-medium cursor-pointer transition-colors"
                          >
                            <PlusCircle className="w-3 h-3" /> 带入画布
                          </button>
                          {!isReviewer && (
                            <button
                              type="button"
                              onClick={() => deleteItem(item.id)}
                              className="p-1.5 rounded-lg hover:bg-red-50 text-[#868B87] hover:text-red-600 cursor-pointer"
                              title="移除素材"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="mt-2 text-[11.5px] text-[#4E5452] space-y-0.5">
                        <div>
                          <span className="text-[#868B87]">来源：</span>
                          {item.source || '未填写'}
                        </div>
                        <div>
                          <span className="text-[#868B87]">说明：</span>
                          {item.usageNote || '无特殊使用说明'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Inline Editor */}
                  {isEditing && !isReviewer && (
                    <div className="mt-3 pt-3 border-t border-black/[0.06] grid grid-cols-2 gap-2">
                      <input
                        value={item.name}
                        onChange={(e) => updateItemField(item.id, { name: e.target.value })}
                        placeholder="素材名称"
                        className="px-2.5 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                      />
                      <input
                        value={item.source}
                        onChange={(e) => updateItemField(item.id, { source: e.target.value })}
                        placeholder="文物来源"
                        className="px-2.5 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                      />
                      <select
                        value={item.materialType}
                        onChange={(e) =>
                          updateItemField(item.id, { materialType: e.target.value as ReferenceMaterialType })
                        }
                        className="px-2 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                      >
                        {(Object.keys(MATERIAL_TYPE_LABELS) as ReferenceMaterialType[]).map((k) => (
                          <option key={k} value={k}>
                            {MATERIAL_TYPE_LABELS[k]}
                          </option>
                        ))}
                      </select>
                      <select
                        value={item.viewAngle}
                        onChange={(e) =>
                          updateItemField(item.id, { viewAngle: e.target.value as ReferenceViewAngle })
                        }
                        className="px-2 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                      >
                        {(Object.keys(VIEW_ANGLE_LABELS) as ReferenceViewAngle[]).map((k) => (
                          <option key={k} value={k}>
                            视角：{VIEW_ANGLE_LABELS[k]}
                          </option>
                        ))}
                      </select>
                      <input
                        value={item.usageNote}
                        onChange={(e) => updateItemField(item.id, { usageNote: e.target.value })}
                        placeholder="使用说明（如：提取主体纹样，保留原始比例）"
                        className="col-span-2 px-2.5 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                      />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer Action Bar */}
        <div className="px-5 py-3 bg-white border-t border-[#1C1917]/[0.08] flex items-center justify-between">
          <div className="text-xs text-[#6E7370]">
            已选 <span className="font-semibold text-[#135B56]">{selectedIds.length}</span> 份素材
          </div>
          <div className="flex items-center gap-2">
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-3 py-1.5 rounded-lg text-xs text-[#5C5954] hover:bg-black/5 cursor-pointer"
              >
                清空勾选
              </button>
            )}
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={handleImportSelected}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0D4642] text-white text-xs font-medium cursor-pointer disabled:opacity-45"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              带入选中素材到画布（{selectedIds.length}）
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
