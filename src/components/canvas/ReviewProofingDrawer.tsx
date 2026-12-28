import React, { useMemo, useRef, useState } from 'react';
import {
  X,
  Upload,
  CheckCircle2,
  Star,
  Columns2,
  PackageCheck,
  MessageSquare,
  Factory,
  Trash2,
  Loader2,
  Building2,
  Landmark,
  ShieldCheck,
  Plus,
} from 'lucide-react';
import type {
  DesignTask,
  FormalAssetKind,
  FormalDesignVersion,
  RevisionNote,
  SampleRecord,
} from '../../types';
import type { CanvasNode } from './types';
import { api } from '../../api';
import { buildZipBlob } from '../../utils/zipBuilder';

const ASSET_KIND_LABELS: Record<FormalAssetKind, string> = {
  product_render: '人工精修产品图',
  multiview: '三视图',
  material_spec: '材质说明图',
  exploded_parts: '组件拆分图',
  packaging: '包装示意图',
};

const DECISION_META: Record<
  NonNullable<RevisionNote['decision']>,
  { label: string; cls: string }
> = {
  approved: { label: '评审通过', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  revision_required: { label: '需按意见修改', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  pending: { label: '待确认', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};

interface ReviewProofingDrawerProps {
  task: DesignTask;
  canvasNodes: CanvasNode[];
  currentUserName: string;
  isReviewer?: boolean;
  onUpdateTask: (updated: DesignTask) => void;
  onCompareImages: (pair: { title: string; imageUrl: string; badge?: string }[]) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const ReviewProofingDrawer: React.FC<ReviewProofingDrawerProps> = ({
  task,
  canvasNodes,
  currentUserName,
  isReviewer = false,
  onUpdateTask,
  onCompareImages,
  onClose,
  onNotify,
}) => {
  const [tab, setTab] = useState<'versions' | 'reviews' | 'proofing'>('versions');

  // --- Tab 1: Formal Design Versions ---
  const formalUploadRef = useRef<HTMLInputElement | null>(null);
  const [formalKind, setFormalKind] = useState<FormalAssetKind>('product_render');
  const [formalVersionLabel, setFormalVersionLabel] = useState<string>(
    `V${(task.formalVersions?.length || 0) + 1}.0`
  );
  const [formalTitle, setFormalTitle] = useState<string>('');
  const [formalNotes, setFormalNotes] = useState<string>('');
  const [uploadingFormal, setUploadingFormal] = useState(false);
  const [pickedFormalIds, setPickedFormalIds] = useState<string[]>([]);
  const [packingFormal, setPackingFormal] = useState(false);

  // --- Tab 2: Structured Review Records (Company / Museum) ---
  const [orgFilter, setOrgFilter] = useState<'all' | 'company' | 'museum'>('all');
  const [newRevOrg, setNewRevOrg] = useState<'company' | 'museum'>('company');
  const [newRevStage, setNewRevStage] = useState<NonNullable<RevisionNote['reviewStage']>>('公司初审');
  const [newRevDecision, setNewRevDecision] = useState<NonNullable<RevisionNote['decision']>>('revision_required');
  const [newRevAssetUrl, setNewRevAssetUrl] = useState<string>('');
  const [newRevContent, setNewRevContent] = useState<string>('');

  // --- Tab 3: Factory Proofing Rounds ---
  const sampleUploadRef = useRef<HTMLInputElement | null>(null);
  const [sampleRound, setSampleRound] = useState<SampleRecord['round']>('首次打样');
  const [sampleFactory, setSampleFactory] = useState<string>('');
  const [sampleLinkedDesignUrl, setSampleLinkedDesignUrl] = useState<string>('');
  const [samplePhotoUrl, setSamplePhotoUrl] = useState<string>('');
  const [sampleColorCheck, setSampleColorCheck] = useState<'合格' | '有色差'>('合格');
  const [sampleStructureCheck, setSampleStructureCheck] = useState<'合格' | '需调整'>('合格');
  const [sampleCraftCheck, setSampleCraftCheck] = useState<'合格' | '有瑕疵'>('合格');
  const [sampleFeedback, setSampleFeedback] = useState<string>('');
  const [uploadingSamplePhoto, setUploadingSamplePhoto] = useState(false);

  const formalVersions = task.formalVersions || [];
  const revisionNotes = task.revisionNotes || [];
  const sampleRecords = task.sampleRecords || [];

  const canvasImageChoices = useMemo(
    () =>
      canvasNodes
        .filter((n) => n.imageUrl && !n.loading)
        .map((n) => ({ id: n.id, title: n.title, badge: n.badge, imageUrl: n.imageUrl! })),
    [canvasNodes]
  );

  const allLinkableArtwork = useMemo(() => {
    const out: { key: string; label: string; imageUrl: string }[] = [];
    for (const fv of formalVersions) {
      out.push({
        key: `fv:${fv.id}`,
        label: `[正式稿 ${fv.versionLabel}] ${fv.title}`,
        imageUrl: fv.imageUrl,
      });
    }
    for (const c of canvasImageChoices) {
      out.push({
        key: `cn:${c.id}`,
        label: `[画布 · ${c.badge}] ${c.title}`,
        imageUrl: c.imageUrl,
      });
    }
    return out;
  }, [formalVersions, canvasImageChoices]);

  const nowTime = () => new Date().toLocaleString('zh-CN', { hour12: false }).slice(5, 16);

  // --- Handlers: Tab 1 ---
  const handleUploadFormalFile = async (file: File | undefined) => {
    if (!file || isReviewer) return;
    setUploadingFormal(true);
    try {
      const uploaded = await api.uploadFile(file);
      const nextVer: FormalDesignVersion = {
        id: `fv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        versionLabel: formalVersionLabel.trim() || `V${formalVersions.length + 1}.0`,
        title: formalTitle.trim() || file.name.replace(/\.[^.]+$/, ''),
        assetKind: formalKind,
        imageUrl: uploaded.url,
        fileName: file.name,
        notes: formalNotes.trim() || '人工精修回传正式稿',
        isCurrentSubmission: formalVersions.length === 0,
        uploadedBy: currentUserName,
        uploadedAt: nowTime(),
      };
      const updatedList = [nextVer, ...formalVersions];
      onUpdateTask({ ...task, formalVersions: updatedList });
      setFormalVersionLabel(`V${updatedList.length + 1}.0`);
      setFormalTitle('');
      setFormalNotes('');
      onNotify(`已回传正式设计稿「${nextVer.versionLabel} · ${nextVer.title}」`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '回传正式稿失败');
    } finally {
      setUploadingFormal(false);
      if (formalUploadRef.current) formalUploadRef.current.value = '';
    }
  };

  const handleImportCanvasNodeAsFormal = (nodeId: string) => {
    const picked = canvasImageChoices.find((c) => c.id === nodeId);
    if (!picked || isReviewer) return;
    const nextVer: FormalDesignVersion = {
      id: `fv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      versionLabel: formalVersionLabel.trim() || `V${formalVersions.length + 1}.0`,
      title: formalTitle.trim() || picked.title,
      assetKind: formalKind,
      imageUrl: picked.imageUrl,
      notes: formalNotes.trim() || `从画布「${picked.badge}」转为正式版本留档`,
      isCurrentSubmission: formalVersions.length === 0,
      uploadedBy: currentUserName,
      uploadedAt: nowTime(),
    };
    const updatedList = [nextVer, ...formalVersions];
    onUpdateTask({ ...task, formalVersions: updatedList });
    setFormalVersionLabel(`V${updatedList.length + 1}.0`);
    setFormalTitle('');
    setFormalNotes('');
    onNotify(`已将「${picked.title}」存为正式稿 ${nextVer.versionLabel}`);
  };

  const toggleSubmissionMark = (id: string) => {
    if (isReviewer) return;
    const next = formalVersions.map((v) => ({
      ...v,
      isCurrentSubmission: v.id === id ? !v.isCurrentSubmission : v.isCurrentSubmission,
    }));
    onUpdateTask({ ...task, formalVersions: next });
    onNotify('已更新本轮送审版标识');
  };

  const handleExportFormalPackage = async () => {
    const targets =
      pickedFormalIds.length > 0
        ? formalVersions.filter((v) => pickedFormalIds.includes(v.id))
        : formalVersions.filter((v) => v.isCurrentSubmission).length > 0
          ? formalVersions.filter((v) => v.isCurrentSubmission)
          : formalVersions;
    if (targets.length === 0) {
      onNotify('请先回传或勾选至少 1 份正式设计稿');
      return;
    }
    setPackingFormal(true);
    try {
      const clean = (s: string) =>
        s.replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 42) || '未命名';
      const entries: { name: string; data: Uint8Array }[] = [];
      for (const fv of targets) {
        const resp = await fetch(fv.imageUrl, { credentials: 'include' });
        if (!resp.ok) continue;
        const buf = new Uint8Array(await resp.arrayBuffer());
        const extMatch = fv.imageUrl.match(/\.(png|jpg|jpeg|webp|pdf)(\?|$)/i);
        const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : '.png';
        const fileName = `${clean(task.title)}_${clean(fv.versionLabel)}_${clean(
          ASSET_KIND_LABELS[fv.assetKind]
        )}_${clean(fv.title)}${ext}`;
        entries.push({ name: fileName, data: buf });
      }
      const summaryLines = [
        `# ${task.title} · 送审图包清单`,
        `- 项目编号：${task.code}`,
        `- 合作馆方：${task.museum}`,
        `- 打包时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`,
        '',
        '## 包含正式稿件',
        ...targets.map(
          (fv, i) =>
            `${i + 1}. [${fv.versionLabel}] ${ASSET_KIND_LABELS[fv.assetKind]} - ${fv.title}${
              fv.isCurrentSubmission ? '（本轮送审版）' : ''
            }｜说明：${fv.notes || '无'}`
        ),
        '',
        '## 近期评审结论摘录',
        ...(revisionNotes.length > 0
          ? revisionNotes.slice(0, 10).map((r, i) => {
              const org =
                r.reviewerOrg === 'museum' || /博物馆/.test(r.reviewStage || r.source || '')
                  ? '馆方'
                  : '公司';
              const dec = DECISION_META[r.decision || (r.resolved ? 'approved' : 'revision_required')].label;
              return `${i + 1}. [${org} · ${r.reviewStage || r.source}] (${dec}) ${r.content}`;
            })
          : ['暂无评审记录']),
      ];
      entries.push({
        name: `${clean(task.title)}_送审说明清单.md`,
        data: new TextEncoder().encode(summaryLines.join('\n')),
      });

      const zipBlob = buildZipBlob(entries);
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      const verTag = targets[0]?.versionLabel || 'V1.0';
      a.download = `${clean(task.title)}_${clean(verTag)}_送审图包.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2500);
      onNotify(`已按品名与版本导出送审图包（含 ${targets.length} 份正式图稿及说明清单）`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '打包送审图包失败');
    } finally {
      setPackingFormal(false);
    }
  };

  // --- Handlers: Tab 2 ---
  const filteredReviews = useMemo(() => {
    return revisionNotes.filter((r) => {
      if (orgFilter === 'all') return true;
      const isMuseum =
        r.reviewerOrg === 'museum' || /博物馆|馆方/.test(`${r.reviewStage || ''} ${r.source || ''}`);
      return orgFilter === 'museum' ? isMuseum : !isMuseum;
    });
  }, [revisionNotes, orgFilter]);

  const handleAddReview = () => {
    if (!newRevContent.trim()) {
      onNotify('请填写评审意见内容');
      return;
    }
    const linked = allLinkableArtwork.find((a) => a.imageUrl === newRevAssetUrl);
    const note: RevisionNote = {
      id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      source: newRevOrg === 'museum' ? '馆方评审' : '公司评审',
      reviewerOrg: newRevOrg,
      reviewStage: newRevStage,
      decision: newRevDecision,
      author: currentUserName,
      createdAt: nowTime(),
      content: newRevContent.trim(),
      versionRef: formalVersions.find((v) => v.isCurrentSubmission)?.versionLabel || '当前版本',
      boundAssetTitle: linked?.label || '',
      boundImageUrl: linked?.imageUrl || '',
      resolved: newRevDecision === 'approved',
    };
    onUpdateTask({ ...task, revisionNotes: [note, ...revisionNotes] });
    setNewRevContent('');
    onNotify(`已登记「${newRevOrg === 'museum' ? '博物馆馆方' : '公司内部'} · ${newRevStage}」评审记录`);
  };

  // --- Handlers: Tab 3 ---
  const handleUploadSamplePhoto = async (file: File | undefined) => {
    if (!file || isReviewer) return;
    setUploadingSamplePhoto(true);
    try {
      const uploaded = await api.uploadFile(file);
      setSamplePhotoUrl(uploaded.url);
      onNotify('已上传工厂样品实拍照片');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '上传样品照片失败');
    } finally {
      setUploadingSamplePhoto(false);
      if (sampleUploadRef.current) sampleUploadRef.current.value = '';
    }
  };

  const handleAddSampleRecord = () => {
    if (!sampleFeedback.trim() && !samplePhotoUrl) {
      onNotify('请上传工厂样品照片或填写打样修改意见');
      return;
    }
    const rec: SampleRecord = {
      id: `smp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      round: sampleRound,
      photoUrl: samplePhotoUrl || undefined,
      linkedProofingImageUrl: sampleLinkedDesignUrl || formalVersions[0]?.imageUrl || undefined,
      feedback: sampleFeedback.trim() || '已收到本轮工厂打样实物，待核验',
      status:
        sampleColorCheck === '合格' && sampleStructureCheck === '合格' && sampleCraftCheck === '合格'
          ? '已确认'
          : '需修改',
      isFinalConfirmed: false,
      linkedVersion: formalVersions.find((v) => v.isCurrentSubmission)?.versionLabel || '当前送审版',
      colorCheck: sampleColorCheck,
      structureCheck: sampleStructureCheck,
      craftCheck: sampleCraftCheck,
      factoryName: sampleFactory.trim() || '合作打样厂',
      confirmedBy: currentUserName,
      createdAt: nowTime(),
    };
    onUpdateTask({ ...task, sampleRecords: [rec, ...sampleRecords] });
    setSamplePhotoUrl('');
    setSampleFeedback('');
    onNotify(`已登记「${rec.round}」打样记录`);
  };

  const markFinalConfirmedSample = (id: string) => {
    if (isReviewer) return;
    const next = sampleRecords.map((s) => ({
      ...s,
      isFinalConfirmed: s.id === id,
      status: s.id === id ? ('已确认' as const) : s.status,
      confirmedBy: s.id === id ? currentUserName : s.confirmedBy,
    }));
    onUpdateTask({ ...task, sampleRecords: next });
    onNotify('已锁定标记为本项目「最终确认样品」');
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-[2px]" onClick={onClose}>
      <div
        className="w-full max-w-[660px] h-full bg-[#FBF9F5] shadow-2xl border-l border-[#1C1917]/10 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#1C1917]/[0.08] bg-white flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-[#135B56]" />
              <h3 className="text-[15px] font-semibold text-[#1A1D1C]">审稿版本与打样台账</h3>
              {sampleRecords.some((s) => s.isFinalConfirmed) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                  <ShieldCheck className="w-3 h-3" /> 已最终定样
                </span>
              )}
            </div>
            <p className="text-[11.5px] text-[#6E7370] mt-0.5">
              管理人工精修正式稿与送审版、公司/馆方评审结论、多轮工厂打样实拍及最终确认样品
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

        {/* Sub-Tabs */}
        <div className="px-5 pt-2.5 bg-white border-b border-[#1C1917]/[0.08] flex items-center gap-2">
          {[
            { id: 'versions' as const, label: '正式稿与送审版', count: formalVersions.length },
            { id: 'reviews' as const, label: '公司/馆方评审', count: revisionNotes.length },
            { id: 'proofing' as const, label: '打样轮次与定样', count: sampleRecords.length },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                tab === t.id
                  ? 'border-[#135B56] text-[#135B56]'
                  : 'border-transparent text-[#6E7370] hover:text-[#1A1D1C]'
              }`}
            >
              {t.label}
              <span className="px-1.5 py-0.2 rounded-full bg-black/[0.06] text-[10.5px]">{t.count}</span>
            </button>
          ))}
        </div>

        {/* ==================== TAB 1: FORMAL VERSIONS ==================== */}
        {tab === 'versions' && (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {!isReviewer && (
              <div className="rounded-xl bg-white border border-[#1C1917]/10 p-3.5 space-y-2.5">
                <div className="text-xs font-semibold text-[#1A1D1C]">回传人工精修正式设计稿</div>
                <div className="grid grid-cols-3 gap-2">
                  <input
                    value={formalVersionLabel}
                    onChange={(e) => setFormalVersionLabel(e.target.value)}
                    placeholder="版本号（如 V2.0）"
                    className="px-2.5 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                  />
                  <select
                    value={formalKind}
                    onChange={(e) => setFormalKind(e.target.value as FormalAssetKind)}
                    className="px-2 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                  >
                    {(Object.keys(ASSET_KIND_LABELS) as FormalAssetKind[]).map((k) => (
                      <option key={k} value={k}>
                        {ASSET_KIND_LABELS[k]}
                      </option>
                    ))}
                  </select>
                  <input
                    value={formalTitle}
                    onChange={(e) => setFormalTitle(e.target.value)}
                    placeholder="稿件标题（选填）"
                    className="px-2.5 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                  />
                </div>
                <input
                  value={formalNotes}
                  onChange={(e) => setFormalNotes(e.target.value)}
                  placeholder="本版修订说明（如：调整耳饰鎏金厚度至 1.8mm，补充组件拆分结构）"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={formalUploadRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    className="hidden"
                    onChange={(e) => void handleUploadFormalFile(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    disabled={uploadingFormal}
                    onClick={() => formalUploadRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0D4642] text-white text-xs font-medium cursor-pointer"
                  >
                    {uploadingFormal ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    上传本地精修稿
                  </button>
                  {canvasImageChoices.length > 0 && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) {
                          handleImportCanvasNodeAsFormal(e.target.value);
                          e.target.value = '';
                        }
                      }}
                      className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg bg-[#F5F2EB] border border-black/10 text-xs text-[#1A1D1C]"
                    >
                      <option value="">或直接从当前画布卡片选入为正式稿...</option>
                      {canvasImageChoices.map((c) => (
                        <option key={c.id} value={c.id}>
                          [{c.badge}] {c.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            )}

            {/* Action bar for compare + export */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[#6E7370]">
                共保留 <b className="text-[#1A1D1C]">{formalVersions.length}</b> 个历次版本，勾选 2 张可并排比较
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pickedFormalIds.length < 2}
                  onClick={() => {
                    const pair = formalVersions
                      .filter((v) => pickedFormalIds.includes(v.id))
                      .slice(0, 4)
                      .map((v) => ({
                        title: `${v.versionLabel} · ${v.title}`,
                        imageUrl: v.imageUrl,
                        badge: v.isCurrentSubmission ? '本轮送审版' : ASSET_KIND_LABELS[v.assetKind],
                      }));
                    onCompareImages(pair);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-black/12 text-xs text-[#1A1D1C] hover:bg-black/5 cursor-pointer disabled:opacity-40"
                >
                  <Columns2 className="w-3.5 h-3.5" /> 并排比较 ({pickedFormalIds.length})
                </button>
                <button
                  type="button"
                  disabled={packingFormal || formalVersions.length === 0}
                  onClick={() => void handleExportFormalPackage()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#9A6B2F] hover:bg-[#7F5623] text-white text-xs font-medium cursor-pointer disabled:opacity-40"
                >
                  {packingFormal ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <PackageCheck className="w-3.5 h-3.5" />
                  )}
                  导出送审图包 (.ZIP)
                </button>
              </div>
            </div>

            {formalVersions.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#868B87] bg-white rounded-xl border border-dashed border-black/15">
                尚未登记正式设计稿版本，可点击上方上传人工精修稿或从画布直接选入
              </div>
            ) : (
              <div className="space-y-2.5">
                {formalVersions.map((fv) => {
                  const checked = pickedFormalIds.includes(fv.id);
                  return (
                    <div
                      key={fv.id}
                      className={`rounded-xl border p-3 bg-white flex gap-3 ${
                        fv.isCurrentSubmission
                          ? 'border-[#135B56] bg-[#F4FAF8]'
                          : 'border-[#1C1917]/10'
                      }`}
                    >
                      <div
                        className="relative w-20 h-20 rounded-lg overflow-hidden bg-[#F2EFE9] shrink-0 cursor-pointer border border-black/5"
                        onClick={() =>
                          setPickedFormalIds((prev) =>
                            prev.includes(fv.id) ? prev.filter((x) => x !== fv.id) : [...prev, fv.id]
                          )
                        }
                      >
                        <img src={fv.imageUrl} alt={fv.title} className="w-full h-full object-cover" />
                        <div
                          className={`absolute top-1 left-1 w-4 h-4 rounded flex items-center justify-center text-[10px] border ${
                            checked
                              ? 'bg-[#135B56] border-[#135B56] text-white'
                              : 'bg-white/90 border-black/25 text-transparent'
                          }`}
                        >
                          ✓
                        </div>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-1.5 py-0.5 rounded bg-[#1A1D1C] text-white text-[10.5px] font-mono">
                                {fv.versionLabel}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-black/[0.06] text-[#4E5452] text-[10.5px]">
                                {ASSET_KIND_LABELS[fv.assetKind]}
                              </span>
                              {fv.isCurrentSubmission && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#135B56] text-white text-[10.5px] font-medium">
                                  <Star className="w-2.5 h-2.5 fill-current" /> 本轮送审版
                                </span>
                              )}
                            </div>
                            <div className="text-[13px] font-semibold text-[#1A1D1C] mt-1">{fv.title}</div>
                          </div>
                          {!isReviewer && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => toggleSubmissionMark(fv.id)}
                                className={`px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                                  fv.isCurrentSubmission
                                    ? 'bg-[#135B56]/12 text-[#135B56]'
                                    : 'bg-black/[0.05] text-[#5C5954] hover:bg-[#135B56]/10 hover:text-[#135B56]'
                                }`}
                              >
                                {fv.isCurrentSubmission ? '取消送审标记' : '标为本轮送审版'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateTask({
                                    ...task,
                                    formalVersions: formalVersions.filter((x) => x.id !== fv.id),
                                  })
                                }
                                className="p-1.5 rounded-lg hover:bg-red-50 text-[#868B87] hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                        <p className="text-[11.5px] text-[#5C5954] mt-1">{fv.notes}</p>
                        <div className="text-[10.5px] text-[#868B87] mt-1">
                          {fv.uploadedBy} · {fv.uploadedAt}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 2: COMPANY / MUSEUM REVIEWS ==================== */}
        {tab === 'reviews' && (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            <div className="rounded-xl bg-white border border-[#1C1917]/10 p-3.5 space-y-2.5">
              <div className="text-xs font-semibold text-[#1A1D1C] flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-[#135B56]" />
                登记公司或馆方评审意见与结论
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={newRevOrg}
                  onChange={(e) => {
                    const org = e.target.value as 'company' | 'museum';
                    setNewRevOrg(org);
                    setNewRevStage(org === 'museum' ? '博物馆初审' : '公司初审');
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                >
                  <option value="company">公司内部评审</option>
                  <option value="museum">博物馆馆方评审</option>
                </select>
                <select
                  value={newRevStage}
                  onChange={(e) =>
                    setNewRevStage(e.target.value as NonNullable<RevisionNote['reviewStage']>)
                  }
                  className="px-2 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                >
                  <option value="公司初审">公司初审</option>
                  <option value="公司二审">公司二审</option>
                  <option value="博物馆初审">博物馆初审</option>
                  <option value="博物馆终审">博物馆终审</option>
                </select>
                <select
                  value={newRevDecision}
                  onChange={(e) =>
                    setNewRevDecision(e.target.value as NonNullable<RevisionNote['decision']>)
                  }
                  className="px-2 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                >
                  <option value="revision_required">结论：需按意见修改</option>
                  <option value="approved">结论：评审通过</option>
                  <option value="pending">结论：待复核确认</option>
                </select>
              </div>
              <select
                value={newRevAssetUrl}
                onChange={(e) => setNewRevAssetUrl(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
              >
                <option value="">关联对应图稿（选填）</option>
                {allLinkableArtwork.map((a) => (
                  <option key={a.key} value={a.imageUrl}>
                    {a.label}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <input
                  value={newRevContent}
                  onChange={(e) => setNewRevContent(e.target.value)}
                  placeholder="填写具体评审意见（如：馆方要求底部纹样与原器保持对称，包装减少烫金面积）"
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddReview}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0D4642] text-white text-xs font-medium cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> 登记记录
                </button>
              </div>
            </div>

            {/* Filter pills */}
            <div className="flex items-center gap-1.5">
              {[
                { id: 'all' as const, label: '全部评审' },
                { id: 'company' as const, label: '公司内部评审', icon: Building2 },
                { id: 'museum' as const, label: '博物馆馆方评审', icon: Landmark },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setOrgFilter(f.id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs cursor-pointer ${
                    orgFilter === f.id
                      ? 'bg-[#135B56] text-white'
                      : 'bg-white border border-black/10 text-[#5C5954]'
                  }`}
                >
                  {f.icon && <f.icon className="w-3 h-3" />}
                  {f.label}
                </button>
              ))}
            </div>

            {filteredReviews.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#868B87] bg-white rounded-xl border border-dashed border-black/15">
                暂无评审记录（画布上扎钉批注也会自动同步汇总到此）
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredReviews.map((r) => {
                  const isMuseum =
                    r.reviewerOrg === 'museum' ||
                    /博物馆|馆方/.test(`${r.reviewStage || ''} ${r.source || ''}`);
                  const decKey: NonNullable<RevisionNote['decision']> =
                    r.decision || (r.resolved ? 'approved' : 'revision_required');
                  const decMeta = DECISION_META[decKey];
                  return (
                    <div
                      key={r.id}
                      className="rounded-xl bg-white border border-[#1C1917]/10 p-3 flex gap-3 items-start"
                    >
                      {r.boundImageUrl && (
                        <img
                          src={r.boundImageUrl}
                          alt="关联图稿"
                          className="w-14 h-14 rounded-lg object-cover border border-black/10 shrink-0"
                        />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10.5px] font-medium ${
                                isMuseum
                                  ? 'bg-[#9A6B2F]/12 text-[#855921]'
                                  : 'bg-[#135B56]/10 text-[#135B56]'
                              }`}
                            >
                              {isMuseum ? <Landmark className="w-3 h-3" /> : <Building2 className="w-3 h-3" />}
                              {isMuseum ? '馆方' : '公司'} · {r.reviewStage || r.source}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded border text-[10.5px] ${decMeta.cls}`}>
                              {decMeta.label}
                            </span>
                            {r.resolved && (
                              <span className="text-[10.5px] text-emerald-700 font-medium">✓ 已闭环</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateTask({
                                  ...task,
                                  revisionNotes: revisionNotes.map((x) =>
                                    x.id === r.id ? { ...x, resolved: !x.resolved } : x
                                  ),
                                })
                              }
                              className="px-2 py-0.5 rounded text-[11px] bg-black/[0.05] hover:bg-emerald-50 hover:text-emerald-700 text-[#5C5954] cursor-pointer"
                            >
                              {r.resolved ? '重新打开' : '标记已改完'}
                            </button>
                            {!isReviewer && (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateTask({
                                    ...task,
                                    revisionNotes: revisionNotes.filter((x) => x.id !== r.id),
                                  })
                                }
                                className="p-1 rounded hover:bg-red-50 text-[#868B87] hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-[#1A1D1C] mt-1.5 leading-relaxed">{r.content}</p>
                        <div className="text-[10.5px] text-[#868B87] mt-1 flex flex-wrap gap-2">
                          {r.boundAssetTitle && <span>对应图稿：{r.boundAssetTitle}</span>}
                          <span>登记人：{r.author || '评审人员'}</span>
                          {r.createdAt && <span>{r.createdAt}</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: FACTORY PROOFING ROUNDS ==================== */}
        {tab === 'proofing' && (
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {!isReviewer && (
              <div className="rounded-xl bg-white border border-[#1C1917]/10 p-3.5 space-y-2.5">
                <div className="text-xs font-semibold text-[#1A1D1C] flex items-center gap-1.5">
                  <Factory className="w-3.5 h-3.5 text-[#135B56]" />
                  新增打样轮次与工厂样品照片
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={sampleRound}
                    onChange={(e) => setSampleRound(e.target.value as SampleRecord['round'])}
                    className="px-2 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                  >
                    <option value="首次打样">首次打样（首样）</option>
                    <option value="二次打样">二次打样（复样）</option>
                    <option value="终审样品">终审样品（产前大货样）</option>
                  </select>
                  <input
                    value={sampleFactory}
                    onChange={(e) => setSampleFactory(e.target.value)}
                    placeholder="打样工厂名称（选填）"
                    className="px-2.5 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                  />
                </div>
                <select
                  value={sampleLinkedDesignUrl}
                  onChange={(e) => setSampleLinkedDesignUrl(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                >
                  <option value="">关联本轮打样设计图（选填）</option>
                  {allLinkableArtwork.map((a) => (
                    <option key={a.key} value={a.imageUrl}>
                      {a.label}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={sampleColorCheck}
                    onChange={(e) => setSampleColorCheck(e.target.value as '合格' | '有色差')}
                    className="px-2 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                  >
                    <option value="合格">色差核验：合格</option>
                    <option value="有色差">色差核验：有色差</option>
                  </select>
                  <select
                    value={sampleStructureCheck}
                    onChange={(e) => setSampleStructureCheck(e.target.value as '合格' | '需调整')}
                    className="px-2 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                  >
                    <option value="合格">结构尺寸：合格</option>
                    <option value="需调整">结构尺寸：需调整</option>
                  </select>
                  <select
                    value={sampleCraftCheck}
                    onChange={(e) => setSampleCraftCheck(e.target.value as '合格' | '有瑕疵')}
                    className="px-2 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                  >
                    <option value="合格">表面工艺：合格</option>
                    <option value="有瑕疵">表面工艺：有瑕疵</option>
                  </select>
                </div>
                <input
                  value={sampleFeedback}
                  onChange={(e) => setSampleFeedback(e.target.value)}
                  placeholder="填写工厂样品核查与修改意见（如：冷珐琅绿色偏深 10%，需改用 Pantone 5483C 重打）"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#FAF8F4] border border-black/10 text-xs"
                />
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      ref={sampleUploadRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => void handleUploadSamplePhoto(e.target.files?.[0])}
                    />
                    <button
                      type="button"
                      disabled={uploadingSamplePhoto}
                      onClick={() => sampleUploadRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F2EFE9] hover:bg-[#E7E3DA] text-[#1A1D1C] text-xs font-medium cursor-pointer"
                    >
                      {uploadingSamplePhoto ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      {samplePhotoUrl ? '重新上传样品照' : '上传工厂样品照片'}
                    </button>
                    {samplePhotoUrl && (
                      <img
                        src={samplePhotoUrl}
                        alt="待保存样品"
                        className="w-8 h-8 rounded object-cover border border-black/15"
                      />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleAddSampleRecord}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#135B56] hover:bg-[#0D4642] text-white text-xs font-medium cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> 保存打样轮次
                  </button>
                </div>
              </div>
            )}

            {sampleRecords.length === 0 ? (
              <div className="py-12 text-center text-xs text-[#868B87] bg-white rounded-xl border border-dashed border-black/15">
                暂无工厂打样记录，可在上方按首次/二次/终审轮次关联打样图与工厂样品实拍图
              </div>
            ) : (
              <div className="space-y-3">
                {sampleRecords.map((rec) => (
                  <div
                    key={rec.id}
                    className={`rounded-xl border p-3.5 bg-white space-y-2.5 ${
                      rec.isFinalConfirmed
                        ? 'border-emerald-500 ring-1 ring-emerald-500/20 bg-emerald-50/30'
                        : 'border-[#1C1917]/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-[#1A1D1C] text-white text-[10.5px] font-medium">
                          {rec.round}
                        </span>
                        {rec.isFinalConfirmed ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 text-white text-[10.5px] font-medium">
                            <CheckCircle2 className="w-3 h-3" /> 最终确认样品
                          </span>
                        ) : (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10.5px] ${
                              rec.status === '已确认'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-800'
                            }`}
                          >
                            {rec.status}
                          </span>
                        )}
                        {rec.factoryName && (
                          <span className="text-[11px] text-[#6E7370]">工厂：{rec.factoryName}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        {rec.photoUrl && rec.linkedProofingImageUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              onCompareImages([
                                { title: `${rec.round} · 原打样设计图`, imageUrl: rec.linkedProofingImageUrl!, badge: '设计稿' },
                                { title: `${rec.round} · 工厂样品实物`, imageUrl: rec.photoUrl!, badge: '实物样' },
                              ])
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F2EFE9] hover:bg-[#E7E3DA] text-[11px] text-[#1A1D1C] cursor-pointer"
                          >
                            <Columns2 className="w-3 h-3" /> 并排核对
                          </button>
                        )}
                        {!isReviewer && !rec.isFinalConfirmed && (
                          <button
                            type="button"
                            onClick={() => markFinalConfirmedSample(rec.id)}
                            className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-[11px] font-medium cursor-pointer transition-colors"
                          >
                            设为最终确认样品
                          </button>
                        )}
                        {!isReviewer && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateTask({
                                ...task,
                                sampleRecords: sampleRecords.filter((x) => x.id !== rec.id),
                              })
                            }
                            className="p-1 rounded hover:bg-red-50 text-[#868B87] hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex gap-3">
                      {rec.linkedProofingImageUrl && (
                        <div className="text-center">
                          <img
                            src={rec.linkedProofingImageUrl}
                            alt="打样设计图"
                            className="w-20 h-20 rounded-lg object-cover border border-black/10"
                          />
                          <div className="text-[10px] text-[#868B87] mt-0.5">打样设计图</div>
                        </div>
                      )}
                      {rec.photoUrl && (
                        <div className="text-center">
                          <img
                            src={rec.photoUrl}
                            alt="工厂样品照"
                            className="w-20 h-20 rounded-lg object-cover border border-black/10"
                          />
                          <div className="text-[10px] text-[#868B87] mt-0.5">工厂实物照</div>
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap gap-1.5 text-[10.5px] mb-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-black/[0.05]">
                            色差：{rec.colorCheck || '合格'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-black/[0.05]">
                            结构：{rec.structureCheck || '合格'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-black/[0.05]">
                            工艺：{rec.craftCheck || '合格'}
                          </span>
                        </div>
                        <p className="text-xs text-[#1A1D1C] leading-relaxed">{rec.feedback}</p>
                        <div className="text-[10.5px] text-[#868B87] mt-1">
                          对应版本：{rec.linkedVersion} · {rec.confirmedBy || '设计师'} · {rec.createdAt}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
