import React, { useEffect, useState } from 'react';
import {
  Search,
  ImagePlus,
  Shield,
  Globe,
  Users,
  Lock,
  Sparkles,
  Copy,
  ArrowUpRight,
  X,
  Plus,
  Check,
  Star,
  Pencil,
  Upload,
  AlertCircle,
  Trash2,
  Eye,
  Loader2,
} from 'lucide-react';
import type { AIModelConfig, KnowledgeAsset, KnowledgeType, PermissionScope, UserRole } from '../types';
import { ImageLightbox } from './ImageLightbox';
import { StudioSelect } from './StudioSelect';
import { api } from '../api';
import { rankItemsByVisualSimilarity, type VisualMatchDetail } from '../utils/visualSimilarity';

interface KnowledgeBaseViewProps {
  assets: KnowledgeAsset[];
  pendingCount: number;
  onPendingCount: (count: number) => void;
  totalAssetCount: number;
  currentRole: UserRole;
  currentDesignerName: string;
  currentDesignerGroup: string;
  models: AIModelConfig[];
  onReuseAsset: (asset: KnowledgeAsset) => void;
  onAddExternalAsset: (asset: KnowledgeAsset) => void;
  onUpdateAsset: (updated: KnowledgeAsset) => void;
  onApproveAsset?: (assetId: string) => Promise<boolean>;
  onDeleteAsset: (assetId: string) => void;
  onNotify: (msg: string) => void;
}

const TYPE_META: Record<KnowledgeType, string> = {
  artifact: '文物素材',
  case: '设计案例',
  prompt: '提示词库',
  concept_note: '设计理念',
};

const SCOPE_META: Record<PermissionScope, { label: string; colorClass: string; icon: React.ReactNode }> = {
  enterprise: {
    label: '全员共享',
    colorClass: 'bg-[#EBF5F4] text-[#0F5F5B]',
    icon: <Globe className="w-3 h-3" />,
  },
  department: {
    label: '部门共享',
    colorClass: 'bg-[#EFF6FF] text-[#2563EB]',
    icon: <Users className="w-3 h-3" />,
  },
  restricted: {
    label: '馆方受限',
    colorClass: 'bg-[#FEF2F2] text-[#B91C1C]',
    icon: <Shield className="w-3 h-3" />,
  },
  personal: {
    label: '个人草稿',
    colorClass: 'bg-[#F2F3F6] text-[#525866]',
    icon: <Lock className="w-3 h-3" />,
  },
};

export const KnowledgeBaseView: React.FC<KnowledgeBaseViewProps> = ({
  assets,
  totalAssetCount,
  pendingCount,
  onPendingCount,
  currentRole,
  currentDesignerName,
  currentDesignerGroup,
  models,
  onReuseAsset,
  onAddExternalAsset,
  onUpdateAsset,
  onApproveAsset,
  onDeleteAsset,
  onNotify,
}) => {
  const [review, setReview] = useState<'all' | 'pending'>('all');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | KnowledgeType>('all');
  const [museumFilter, setMuseumFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [dynastyFilter, setDynastyFilter] = useState<string>('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | PermissionScope>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [serverFiltered, setServerFiltered] = useState<KnowledgeAsset[] | null>(null);
  const [visualSearchActive, setVisualSearchActive] = useState(false);
  const [visualQueryImg, setVisualQueryImg] = useState<string | null>(null);
  const [visualScores, setVisualScores] = useState<Record<string, VisualMatchDetail>>({});
  const [visualSearching, setVisualSearching] = useState(false);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);

  // Edit mode inside detail modal
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editPhilosophy, setEditPhilosophy] = useState('');
  const [editScope, setEditScope] = useState<PermissionScope>('enterprise');

  // External upload state (with real image picker)
  const [extType, setExtType] = useState<KnowledgeType>('case');
  const [extTitle, setExtTitle] = useState('');
  const [extMuseum, setExtMuseum] = useState('浙江省博物馆');
  const [extCategory, setExtCategory] = useState('饰品 / 珐琅胸针');
  const [extPrompt, setExtPrompt] = useState('');
  const [extPhilosophy, setExtPhilosophy] = useState('');
  const [extScope, setExtScope] = useState<PermissionScope>('department');
  const [extImagePreview, setExtImagePreview] = useState<string | null>(null);
  const [extSourceUrl, setExtSourceUrl] = useState('');
  const [extSourceLabel, setExtSourceLabel] = useState('');
  const [extApplicableScene, setExtApplicableScene] = useState('');
  const [extDynasty, setExtDynasty] = useState('');
  const [lightbox, setLightbox] = useState<{ src: string; title: string; subtitle?: string } | null>(null);

  // External Public Museum Open-Access Search (with source URL attribution)
  const [kbTab, setKbTab] = useState<'internal' | 'external'>('internal');
  const [extSearchQuery, setExtSearchQuery] = useState('');
  const [extSearching, setExtSearching] = useState(false);
  const [extSearchWarning, setExtSearchWarning] = useState('');
  const [extTranslatedQuery, setExtTranslatedQuery] = useState('');
  const [extResults, setExtResults] = useState<
    {
      id: string;
      title: string;
      museum: string;
      dynasty: string;
      category: string;
      medium: string;
      image: string;
      sourceUrl: string;
      sourceLabel: string;
      license: string;
    }[]
  >([]);
  const [extPortals, setExtPortals] = useState<
    { name: string; url: string; region: string; note: string }[]
  >([]);
  const [importingExtId, setImportingExtId] = useState<string | null>(null);

  const runExternalSearch = async (overrideQ?: string) => {
    const q = (overrideQ ?? extSearchQuery).trim();
    setExtSearching(true);
    setExtSearchWarning('');
    try {
      const res = await api.searchExternalMuseums(q);
      setExtResults(res.items || []);
      setExtTranslatedQuery(res.translatedQuery || '');
      setExtSearchWarning(res.warning || '');
      if (res.portals?.length) setExtPortals(res.portals);
    } catch (err) {
      setExtSearchWarning(err instanceof Error ? err.message : '外网公开馆藏检索失败');
    } finally {
      setExtSearching(false);
    }
  };

  useEffect(() => {
    if (kbTab === 'external' && extPortals.length === 0) {
      api.searchExternalMuseums('').then((r) => {
        if (r.portals?.length) setExtPortals(r.portals);
      }).catch(() => {});
    }
  }, [kbTab, extPortals.length]);

  const handleImportExternalResult = async (item: (typeof extResults)[number]) => {
    setImportingExtId(item.id);
    try {
      const saved = await api.importExternalMuseumImage(item.image);
      const newAsset: KnowledgeAsset = {
        id: `kb-ext-${Date.now()}`,
        type: 'artifact',
        title: item.title,
        museum: item.museum,
        dynasty: item.dynasty,
        category: item.category || '文物素材',
        tags: ['文物素材', '外部公开馆藏', item.dynasty].filter(Boolean).slice(0, 4),
        image: saved.url,
        paramsSummary: item.medium || '公开馆藏导入',
        designPhilosophy: `来源：${item.sourceLabel}${item.medium ? `；材质/工艺：${item.medium}` : ''}。`,
        author: currentDesignerName,
        department: currentDesignerGroup,
        scope: 'personal',
        authNote: `${item.license}（默认暂存为个人草稿，经人工核验授权后再改为部门/全员共享）`,
        sourceUrl: item.sourceUrl,
        sourceLabel: item.sourceLabel,
        createdAt: '刚刚',
        reuseCount: 0,
      };
      onAddExternalAsset(newAsset);
      onNotify(`已下载「${item.title}」并保留官方来源链接入库（暂存为个人草稿，待人工核验）`);
    } catch (err) {
      onNotify(err instanceof Error ? `导入失败：${err.message}` : '外部图片导入失败');
    } finally {
      setImportingExtId(null);
    }
  };

  const selectedAsset = assets.find((a) => a.id === selectedAssetId) ?? serverFiltered?.find((a) => a.id === selectedAssetId) ?? null;
  const allMuseums = Array.from(new Set(assets.map((a) => a.museum).filter(Boolean)));
  const allCategories = Array.from(new Set(assets.map((a) => a.category).filter(Boolean)));
  const allDynasties = Array.from(new Set(assets.map((a) => a.dynasty).filter((d): d is string => Boolean(d))));
  const allTags = Array.from(new Set(assets.flatMap((a) => a.tags))).slice(0, 14);
  const isReviewer = currentRole === 'reviewer';

  useEffect(() => {
    if (!visualSearchActive || !visualQueryImg) {
      setVisualScores({});
      setVisualSearching(false);
      return;
    }
    let cancelled = false;
    setVisualSearching(true);
    rankItemsByVisualSimilarity(visualQueryImg, assets)
      .then((scores) => {
        if (!cancelled) setVisualScores(scores);
      })
      .finally(() => {
        if (!cancelled) setVisualSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visualSearchActive, visualQueryImg, assets]);

  // Server-side RBAC-filtered knowledge search whenever filters or query are active
  useEffect(() => {
    const hasFilter =
      Boolean(query.trim()) ||
      typeFilter !== 'all' ||
      museumFilter !== 'all' ||
      categoryFilter !== 'all' ||
      dynastyFilter !== 'all' ||
      scopeFilter !== 'all' ||
      tagFilter !== 'all';
    if (!hasFilter && currentRole !== 'lead') {
      setServerFiltered(null);
      return;
    }
    let cancelled = false;
    const t = window.setTimeout(() => {
      void api
        .searchKnowledge({
          review: currentRole === 'lead' ? review : undefined,
          q: query.trim() || undefined,
          type: typeFilter,
          museum: museumFilter,
          category: categoryFilter,
          dynasty: dynastyFilter,
          scope: scopeFilter,
          tag: tagFilter,
        })
        .then((res) => {
          if (cancelled) return;
          setServerFiltered(res.assets);
          if (currentRole === 'lead') onPendingCount(res.pendingCount ?? 0);
        })
        .catch(() => {
          if (!cancelled) setServerFiltered(null);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [query, typeFilter, museumFilter, categoryFilter, dynastyFilter, scopeFilter, tagFilter, review, currentRole, assets, onPendingCount]);

  const filteredAssets = (serverFiltered ?? assets)
    .filter((a) => {
      if (review === 'pending' && a.pendingEnterpriseReview !== true) return false;
      if (typeFilter !== 'all' && a.type !== typeFilter) return false;
      if (scopeFilter !== 'all' && a.scope !== scopeFilter) return false;
      if (museumFilter !== 'all' && a.museum !== museumFilter) return false;
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      if (dynastyFilter !== 'all' && (a.dynasty || '') !== dynastyFilter) return false;
      if (tagFilter !== 'all' && !a.tags.includes(tagFilter)) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const hay = `${a.title} ${a.museum} ${a.dynasty ?? ''} ${a.category} ${a.tags.join(' ')} ${a.designPhilosophy} ${a.prompt ?? ''} ${a.applicableScene ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (visualSearchActive) {
        const scoreA = visualScores[a.id]?.score ?? 0;
        const scoreB = visualScores[b.id]?.score ?? 0;
        if (scoreB !== scoreA) return scoreB - scoreA;
      }
      return b.reuseCount - a.reuseCount;
    });

  // Dedupe check for external upload
  const duplicateMatch =
    extTitle.trim().length >= 3
      ? assets.find(
          (a) =>
            a.title.toLowerCase().includes(extTitle.trim().slice(0, 4).toLowerCase()) ||
            (a.museum === extMuseum && a.category === extCategory)
        )
      : undefined;

  const openDetail = (asset: KnowledgeAsset) => {
    setSelectedAssetId(asset.id);
    setEditing(false);
    setConfirmDeleteId(null);
    setEditTitle(asset.title);
    setEditPhilosophy(asset.designPhilosophy);
    setEditScope(asset.scope);
  };

  const handleSaveEdit = () => {
    if (!selectedAsset) return;
    onUpdateAsset({
      ...selectedAsset,
      title: editTitle.trim() || selectedAsset.title,
      designPhilosophy: editPhilosophy.trim() || selectedAsset.designPhilosophy,
      scope: editScope,
    });
    setEditing(false);
    onNotify('已更新知识库案例内容与共享权限');
  };

  const handleToggleRecommended = () => {
    if (!selectedAsset) return;
    const next = !selectedAsset.recommended;
    onUpdateAsset({ ...selectedAsset, recommended: next });
    onNotify(next ? '已设为团队精选推荐案例' : '已取消精选推荐');
  };

  const handleCopyPrompt = (text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 1500);
    onNotify('已复制提示词');
  };

  const handleExternalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const newAsset: KnowledgeAsset = {
      id: `kb-ext-${Date.now()}`,
      type: extType,
      title: extTitle.trim() || '历史文创成品入库案例',
      museum: extMuseum,
      dynasty: extDynasty.trim() || '未注明',
      category: extCategory,
      tags: [TYPE_META[extType], extCategory.split('/')[0].trim()],
      image: extImagePreview || '/assets/concept_celadon_a.jpg',
      prompt: extPrompt.trim() || '已登记工艺与视觉要点',
      modelId: 'liblib',
      paramsSummary: '外部成品上传',
      designPhilosophy: extPhilosophy.trim() || '团队历史优秀文创成品，沉淀供全体设计师复用。',
      applicableScene: extApplicableScene.trim() || undefined,
      author: currentDesignerName,
      department: currentDesignerGroup,
      scope: extScope,
      sourceUrl: extSourceUrl.trim() || undefined,
      sourceLabel: extSourceLabel.trim() || undefined,
      authNote: extSourceUrl.trim() ? '外部来源素材，引用或商用前须人工核验授权范围。' : undefined,
      createdAt: '刚刚',
      reuseCount: 0,
    };
    onAddExternalAsset(newAsset);
    setShowUploadModal(false);
    setExtTitle('');
    setExtPrompt('');
    setExtPhilosophy('');
    setExtSourceUrl('');
    setExtSourceLabel('');
    setExtApplicableScene('');
    setExtDynasty('');
    setExtImagePreview(null);
  };

  return (
    <div className="w-full px-6 md:px-8 xl:px-10 2xl:px-12 py-8 space-y-6">
      {/* Editorial Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#1C1917]/[0.065]">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.2em] uppercase text-[#B08948] mb-1.5">
            <span className="w-5 h-[1.5px] bg-[#B08948]/70 rounded-full" />
            CURATED KNOWLEDGE BASE
          </div>
          <h1 className="text-[30px] font-serif-cn font-semibold tracking-tight text-[#1A1816] leading-tight">
            设计知识库
          </h1>
          <p className="text-[13px] text-[#7A756D] mt-1.5">
            {currentRole === 'lead'
              ? `全部可见 ${assets.length} 份文创知识资产 · 支持以图搜图、标签筛选与一键复用`
              : `按「${currentDesignerName} · ${currentDesignerGroup}」权限显示 ${assets.length} / ${totalAssetCount} 份资产`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-xl bg-[#EFECE5] border border-[#1C1917]/[0.06] text-xs">
            <button
              type="button"
              onClick={() => setKbTab('internal')}
              className={`px-3.5 py-1.5 rounded-lg font-medium cursor-pointer transition-all ${
                kbTab === 'internal' ? 'bg-white text-[#135B56] shadow-2xs' : 'text-[#656A67] hover:text-[#1A1816]'
              }`}
            >
              企业内部知识库 ({assets.length})
            </button>
            <button
              type="button"
              onClick={() => setKbTab('external')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-medium cursor-pointer transition-all ${
                kbTab === 'external' ? 'bg-white text-[#135B56] shadow-2xs' : 'text-[#656A67] hover:text-[#1A1816]'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              公开博物馆检索（含来源）
            </button>
          </div>
          {!isReviewer && (
            <button
              onClick={() => setShowUploadModal(true)}
              className="studio-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-medium cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              上传外部成品
            </button>
          )}
        </div>
      </div>

      {kbTab === 'external' ? (
        <div className="space-y-5">
          {/* External Public Museum Search Bar */}
          <div className="studio-toolbar rounded-2xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#8C877E] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={extSearchQuery}
                  onChange={(e) => setExtSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void runExternalSearch();
                  }}
                  placeholder="输入中文或英文文物关键词（如：青铜器、博山炉、青瓷、青花瓷、龙纹、玉器、茶具、景泰蓝）..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-[#1C1917]/[0.08] text-xs focus:outline-none focus:border-[#135B56]"
                />
              </div>
              <button
                type="button"
                disabled={extSearching || !extSearchQuery.trim()}
                onClick={() => void runExternalSearch()}
                className="studio-btn-primary inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                {extSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Globe className="w-4 h-4" />}
                {extSearching ? '检索公开馆藏中...' : '检索 CC0 公开馆藏'}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-[#7A756D]">快捷检索：</span>
              {['青铜器', '青瓷', '青花瓷', '博山炉', '龙纹', '玉器', '唐三彩', '景泰蓝', '茶具'].map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => {
                    setExtSearchQuery(kw);
                    void runExternalSearch(kw);
                  }}
                  className="px-2.5 py-0.5 rounded-full bg-white border border-black/[0.08] hover:border-[#135B56] hover:text-[#135B56] text-[#545956] cursor-pointer"
                >
                  {kw}
                </button>
              ))}
              {extTranslatedQuery && (
                <span className="ml-auto text-[10.5px] text-[#8C877E] font-mono">
                  映射馆藏词：{extTranslatedQuery}
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#9A6E26] bg-[#FEF6E7] border border-[#B08948]/20 rounded-xl px-3 py-2 flex items-center gap-2">
              <Shield className="w-3.5 h-3.5 shrink-0" />
              <span>所有外部检索结果均强制保留官方来源网址与版权说明；一键入库默认先存为「个人草稿」，经人工核验后方可共享给团队。</span>
            </div>
          </div>

          {extSearchWarning && (
            <div className="rounded-2xl bg-white border border-[#1C1917]/[0.08] p-5 text-xs text-[#6E6A63] flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#B08948] shrink-0 mt-0.5" />
              <span>{extSearchWarning}</span>
            </div>
          )}

          {extResults.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {extResults.map((item) => (
                <div key={item.id} className="studio-card rounded-2xl overflow-hidden flex flex-col">
                  <div className="relative aspect-[4/3] bg-[#EFECE5] overflow-hidden">
                    <img
                      src={item.image}
                      alt={item.title}
                      loading="lazy"
                      className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-300 cursor-pointer"
                      onClick={() => setLightbox({ src: item.image, title: item.title, subtitle: `${item.museum} · ${item.dynasty}` })}
                    />
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/65 text-white text-[10px] backdrop-blur-xs">
                      {item.sourceLabel.includes('Met') ? 'The Met · CC0' : 'Cleveland · CC0'}
                    </span>
                  </div>
                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-semibold text-[#1A1816] line-clamp-2 leading-snug">{item.title}</h3>
                      <div className="text-[10.5px] text-[#7A756D] mt-1 truncate">{item.dynasty} · {item.category}</div>
                      {item.medium && <div className="text-[10px] text-[#8C877E] truncate mt-0.5">{item.medium}</div>}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/[0.05]">
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-[11px] text-[#545956] hover:text-[#135B56] hover:underline"
                      >
                        官方来源 <ArrowUpRight className="w-3 h-3" />
                      </a>
                      {!isReviewer && (
                        <button
                          type="button"
                          disabled={importingExtId === item.id}
                          onClick={() => void handleImportExternalResult(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E9F3F1] hover:bg-[#135B56] text-[#135B56] hover:text-white text-[11px] font-semibold cursor-pointer transition-colors disabled:opacity-50"
                        >
                          {importingExtId === item.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                          入库留痕
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Official Museum Portals (including Chinese domestic official portals!) */}
          <div className="studio-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#1A1816]">权威官方数字文物库直达入口</h2>
              <span className="text-[11px] text-[#8C877E]">查找参考图后，点右上角「上传外部成品」并粘贴来源网址即可留痕入库</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {extPortals.map((pt) => (
                <a
                  key={pt.url}
                  href={pt.url}
                  target="_blank"
                  rel="noreferrer"
                  className="p-3.5 rounded-xl bg-[#FAF8F4] hover:bg-[#E9F3F1]/60 border border-[#1C1917]/[0.07] hover:border-[#135B56]/35 flex items-start justify-between gap-2 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-[#1A1816] truncate">{pt.name}</span>
                      <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-white border border-black/[0.08] text-[#135B56] shrink-0">
                        {pt.region}
                      </span>
                    </div>
                    <p className="text-[10.5px] text-[#7A756D] mt-1">{pt.note}</p>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#8C877E] shrink-0 mt-0.5" />
                </a>
              ))}
            </div>
          </div>
        </div>
      ) : (
      <>
      {/* Cohesive Frosted Curatorial Command Deck */}
      <div className="studio-toolbar rounded-2xl p-3.5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#8C877E] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索博物馆、文物原型、材质、纹样或模型..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-[#1C1917]/[0.08] text-xs placeholder:text-[#9C978E] focus:outline-none focus:border-[#135B56]"
            />
          </div>

          <label
            className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-medium border transition-all cursor-pointer shrink-0 ${
              visualSearchActive
                ? 'bg-[#135B56] text-white border-[#135B56]'
                : 'bg-white text-[#1A1816] border-[#1C1917]/[0.08] hover:border-[#135B56]/40 hover:text-[#135B56]'
            }`}
          >
            {visualSearching ? (
              <Loader2 className="w-4 h-4 text-[#135B56] animate-spin" />
            ) : visualQueryImg ? (
              <img src={visualQueryImg} alt="检索图" className="w-4 h-4 rounded object-cover" />
            ) : (
              <ImagePlus className="w-4 h-4 text-[#135B56]" />
            )}
            <span>
              {visualSearching
                ? '正在提取色系与纹样特征...'
                : visualSearchActive
                  ? '以图搜图已匹配（点此换图）'
                  : '上传图片以图搜图'}
            </span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) {
                  if (visualQueryImg && visualQueryImg.startsWith('blob:')) {
                    URL.revokeObjectURL(visualQueryImg);
                  }
                  const blobUrl = URL.createObjectURL(f);
                  setVisualQueryImg(blobUrl);
                  setVisualSearchActive(true);
                  onNotify(`已提取「${f.name}」色系与轮廓特征，按真实视觉相似度重排结果`);
                }
              }}
            />
          </label>
          {visualSearchActive && (
            <div className="flex items-center gap-1.5 shrink-0">
              {visualQueryImg && (
                <button
                  type="button"
                  onClick={() =>
                    setLightbox({
                      src: visualQueryImg,
                      title: '以图搜图 · 上传原图',
                      subtitle: '正在按该图的器型与纹样特征匹配知识库',
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl bg-white border border-[#135B56]/35 text-xs font-medium text-[#135B56] hover:bg-[#E9F3F1] cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  查看原图
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setVisualSearchActive(false);
                  setVisualQueryImg(null);
                }}
                className="px-3 py-2.5 rounded-xl bg-white border border-[#1C1917]/[0.08] text-xs text-[#5C5954] hover:text-[#1A1816] cursor-pointer"
              >
                清除
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {currentRole === 'lead' && (
            <div role="group" aria-label="审核状态" className="inline-flex gap-1 rounded-xl bg-[#EFECE5] p-1">
              {(['all', 'pending'] as const).map((value) => (
                <button key={value} type="button" aria-pressed={review === value} onClick={() => setReview(value)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${review === value ? 'bg-white text-[#135B56] shadow-sm' : 'text-[#6E6A63]'}`}>
                  {value === 'all' ? '全部' : `待审核 (${pendingCount})`}
                </button>
              ))}
            </div>
          )}
          <div className="inline-flex items-center gap-1 bg-[#EFECE5]/90 p-1 rounded-xl">
            {(
              [
                { id: 'all', label: `全部 (${assets.length})` },
                { id: 'artifact', label: '文物素材' },
                { id: 'case', label: '设计案例' },
                { id: 'prompt', label: '提示词库' },
                { id: 'concept_note', label: '设计理念' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setTypeFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-all ${
                  typeFilter === tab.id
                    ? 'bg-white text-[#1A1816] shadow-[0_1px_3px_rgba(28,25,23,0.08)]'
                    : 'text-[#6E6A63] hover:text-[#1A1816]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StudioSelect
              value={museumFilter}
              onChange={(val) => setMuseumFilter(val)}
              className="min-w-[126px]"
              options={[
                { value: 'all', label: '全部馆别' },
                ...allMuseums.map((m) => ({ value: m, label: m })),
              ]}
            />

            <StudioSelect
              value={categoryFilter}
              onChange={(val) => setCategoryFilter(val)}
              className="min-w-[122px]"
              options={[
                { value: 'all', label: '全部品类/类型' },
                ...allCategories.map((c) => ({ value: c, label: c })),
              ]}
            />

            <StudioSelect
              value={dynastyFilter}
              onChange={(val) => setDynastyFilter(val)}
              className="min-w-[116px]"
              options={[
                { value: 'all', label: '全部朝代/风格' },
                ...allDynasties.map((d) => ({ value: d, label: d })),
              ]}
            />

            <StudioSelect
              value={scopeFilter}
              onChange={(val) => setScopeFilter(val as 'all' | PermissionScope)}
              className="min-w-[112px]"
              options={[
                { value: 'all', label: '全部权限' },
                { value: 'enterprise', label: '全员共享' },
                { value: 'department', label: '部门共享' },
                { value: 'restricted', label: '馆方受限' },
                { value: 'personal', label: '个人草稿' },
              ]}
            />
          </div>
        </div>

        {/* Cultural Element / Material / Style Tag Filter Strip (PRD 3.2) */}
        {allTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#1C1917]/[0.055]">
            <span className="text-[11px] text-[#8C877E] mr-1">纹样与材质标签：</span>
            <button
              type="button"
              onClick={() => setTagFilter('all')}
              className={`px-2.5 py-1 rounded-full text-[11px] cursor-pointer transition-all ${
                tagFilter === 'all'
                  ? 'bg-[#135B56] text-white font-medium shadow-[0_1px_4px_rgba(19,91,86,0.22)]'
                  : 'bg-[#FAF8F4] border border-[#1C1917]/[0.07] text-[#5C5954] hover:border-[#135B56]/35'
              }`}
            >
              全部标签
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter(tagFilter === tag ? 'all' : tag)}
                className={`px-2.5 py-1 rounded-full text-[11px] cursor-pointer transition-all ${
                  tagFilter === tag
                    ? 'bg-[#135B56] text-white font-medium shadow-[0_1px_4px_rgba(19,91,86,0.22)]'
                    : 'bg-[#FAF8F4] border border-[#1C1917]/[0.07] text-[#5C5954] hover:border-[#135B56]/40 hover:text-[#135B56]'
                }`}
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Museum Curatorial Wall Grid (Fluid up to 4 columns on 2K/Wide monitors) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-6">
        {filteredAssets.map((asset) => {
          const scopeInfo = SCOPE_META[asset.scope];
          const modelInfo = asset.modelId ? models.find((m) => m.id === asset.modelId) : null;
          const matchDetail = visualSearchActive ? visualScores[asset.id] : undefined;
          const similarityScore = matchDetail ? matchDetail.score : null;

          return (
            <div
              key={asset.id}
              onClick={() => openDetail(asset)}
              className="group studio-card studio-card-hover rounded-[22px] overflow-hidden flex flex-col cursor-pointer"
            >
              <div className="relative aspect-[4/3] bg-[#EFECE5] overflow-hidden">
                <img
                  src={asset.image}
                  alt={asset.title}
                  className="w-full h-full object-cover group-hover:scale-[1.05] transition-transform duration-700 ease-out"
                />

                <div className="absolute top-3 left-3 flex items-center gap-1.5">
                  <span className="text-[10px] font-medium px-2.5 py-0.5 rounded-lg bg-[#1A1816]/68 backdrop-blur-md text-[#FAF8F4] tracking-wide">
                    {TYPE_META[asset.type]}
                  </span>
                  {modelInfo && (
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-lg bg-white/92 backdrop-blur-md text-[#1A1816] shadow-2xs">
                      {modelInfo.shortName}
                    </span>
                  )}
                </div>

                {similarityScore !== null ? (
                  <span
                    title={
                      matchDetail
                        ? `色系匹配 ${matchDetail.colorScore}% · 轮廓纹样 ${matchDetail.structureScore}%`
                        : undefined
                    }
                    className="absolute top-3 right-3 text-[10px] font-semibold px-2.5 py-0.5 rounded-lg bg-[#135B56] text-white shadow-sm"
                  >
                    视觉相似 {similarityScore}%
                  </span>
                ) : asset.pendingEnterpriseReview ? (
                  <span className="absolute top-3 right-3 text-[10px] font-semibold px-2.5 py-0.5 rounded-lg bg-[#FEF3C7] text-[#B45309] border border-[#F59E0B]/40 shadow-2xs">
                    待主管确认全员
                  </span>
                ) : asset.recommended ? (
                  <span className="absolute top-3 right-3 inline-flex items-center gap-1 text-[10px] font-medium px-2.5 py-0.5 rounded-lg bg-white/92 backdrop-blur-md text-[#A67B35] shadow-2xs">
                    <Star className="w-2.5 h-2.5 fill-[#B08948] text-[#B08948]" /> 精选
                  </span>
                ) : null}

                {!isReviewer && (
                  <div className="absolute inset-x-0 bottom-0 p-3.5 bg-gradient-to-t from-[#1A1816]/65 via-[#1A1816]/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex justify-end">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReuseAsset(asset);
                      }}
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-white/95 text-[#1A1816] text-xs font-semibold shadow-lg hover:bg-[#135B56] hover:text-white transition-colors cursor-pointer"
                    >
                      引入当前任务 <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="p-4.5 flex-1 flex flex-col justify-between space-y-3.5">
                <div>
                  <h3 className="font-serif-cn text-[15.5px] font-semibold text-[#1A1816] group-hover:text-[#135B56] transition-colors line-clamp-1">
                    {asset.title}
                  </h3>
                  <p className="text-xs text-[#6E6A63] line-clamp-2 mt-1.5 leading-relaxed">
                    {asset.designPhilosophy}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#1C1917]/[0.055] text-[11px]">
                  <span className="text-[#8C877E] truncate">
                    {asset.author} · {asset.museum}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-medium ${scopeInfo.colorClass}`}>
                      {scopeInfo.icon} {scopeInfo.label}
                    </span>
                    <span className="text-[#8C877E] font-mono">{asset.reuseCount} 次</span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      </>
      )}

      {/* Detail & Governance Modal (Recommend / Edit / Reuse) */}
      {selectedAsset && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[3px] flex items-center justify-center p-4"
          onClick={() => setSelectedAssetId(null)}
        >
          <div
            className="bg-white rounded-2xl border border-black/[0.08] w-full max-w-3xl max-h-[88vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between sticky top-0 bg-white z-10">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium px-2.5 py-0.5 rounded-md bg-[#F2F3F6] text-[#111318]">
                  {TYPE_META[selectedAsset.type]}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-medium px-2.5 py-0.5 rounded-md ${
                    SCOPE_META[selectedAsset.scope].colorClass
                  }`}
                >
                  {SCOPE_META[selectedAsset.scope].icon} {SCOPE_META[selectedAsset.scope].label}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {currentRole === 'lead' && selectedAsset.pendingEnterpriseReview && onApproveAsset && (
                  <button
                    onClick={async () => {
                      if (await onApproveAsset(selectedAsset.id)) setSelectedAssetId(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#135B56] hover:bg-[#0F4945] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    批准发布全员
                  </button>
                )}
                {currentRole === 'lead' && (
                  <button
                    onClick={handleToggleRecommended}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                      selectedAsset.recommended
                        ? 'bg-[#FEF6E7] text-[#A97C36]'
                        : 'bg-[#F5F6F8] text-[#525866] hover:text-[#111318]'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${selectedAsset.recommended ? 'fill-[#A97C36]' : ''}`} />
                    {selectedAsset.recommended ? '已精选' : '设为精选'}
                  </button>
                )}
                {!isReviewer && (currentRole === 'lead' || selectedAsset.author === currentDesignerName) && (
                  <>
                    <button
                      onClick={() => setEditing((v) => !v)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F5F6F8] hover:bg-[#ECEEF2] text-xs font-medium text-[#525866] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      {editing ? '取消编辑' : '编辑更新'}
                    </button>
                    {confirmDeleteId === selectedAsset.id ? (
                      <button
                        onClick={() => {
                          onDeleteAsset(selectedAsset.id);
                          setSelectedAssetId(null);
                          setConfirmDeleteId(null);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#B91C1C] text-white text-xs font-medium cursor-pointer"
                      >
                        确认删除
                      </button>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteId(selectedAsset.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F5F6F8] hover:bg-[#FEF2F2] hover:text-[#B91C1C] text-xs font-medium text-[#525866] cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        删除
                      </button>
                    )}
                  </>
                )}
                <button
                  onClick={() => setSelectedAssetId(null)}
                  className="p-1.5 rounded-lg hover:bg-[#F5F6F8] text-[#868C98] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
              <div className="space-y-3">
                <div className="relative group">
                  <img
                    src={selectedAsset.image}
                    alt={selectedAsset.title}
                    onClick={() =>
                      setLightbox({
                        src: selectedAsset.image,
                        title: selectedAsset.title,
                        subtitle: `${selectedAsset.museum} · 原图查看`,
                      })
                    }
                    className="w-full aspect-square object-cover rounded-xl bg-[#F2F3F6] cursor-zoom-in"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setLightbox({
                        src: selectedAsset.image,
                        title: selectedAsset.title,
                        subtitle: `${selectedAsset.museum} · 原图查看`,
                      })
                    }
                    className="absolute bottom-3 right-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/65 hover:bg-black/80 text-white text-[11px] font-medium backdrop-blur-md cursor-pointer"
                  >
                    <Eye className="w-3 h-3" /> 查看原图
                  </button>
                </div>
                {selectedAsset.referenceImage && (
                  <button
                    type="button"
                    onClick={() =>
                      setLightbox({
                        src: selectedAsset.referenceImage!,
                        title: `${selectedAsset.title} · 关联参考原图`,
                      })
                    }
                    className="w-full flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#F7F8FA] hover:bg-[#EFF2F5] text-left cursor-pointer transition-colors"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <img
                        src={selectedAsset.referenceImage}
                        alt="关联参考"
                        className="w-11 h-11 rounded-lg object-cover shrink-0"
                      />
                      <div className="text-[11px] text-[#525866]">
                        <div className="font-medium text-[#111318]">关联参考图</div>
                        <div className="text-[#868C98]">点击查看大图 · 复用时自动载入</div>
                      </div>
                    </span>
                    <Eye className="w-3.5 h-3.5 text-[#0F5F5B] shrink-0" />
                  </button>
                )}
              </div>

              <div className="space-y-4">
                {editing ? (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-[#525866] mb-1">标题</label>
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-black/[0.12] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#525866] mb-1">设计理念</label>
                      <textarea
                        rows={4}
                        value={editPhilosophy}
                        onChange={(e) => setEditPhilosophy(e.target.value)}
                        className="w-full p-3 rounded-xl border border-black/[0.12] text-xs leading-relaxed"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#525866] mb-1">共享权限</label>
                      <StudioSelect
                        value={editScope}
                        onChange={(val) => setEditScope(val as PermissionScope)}
                        className="w-full"
                        options={[
                          { value: 'enterprise', label: '全员共享' },
                          { value: 'department', label: '部门共享' },
                          { value: 'restricted', label: '馆方受限' },
                          { value: 'personal', label: '个人草稿' },
                        ]}
                      />
                    </div>
                    <button
                      onClick={handleSaveEdit}
                      className="w-full py-2.5 rounded-xl bg-[#0F5F5B] text-white text-xs font-medium cursor-pointer"
                    >
                      保存更新
                    </button>
                  </div>
                ) : (
                  <>
                    <div>
                      <h2 className="text-lg font-semibold text-[#111318] leading-snug">
                        {selectedAsset.title}
                      </h2>
                      <div className="text-xs text-[#868C98] mt-1">
                        {selectedAsset.museum}
                        {selectedAsset.dynasty ? ` · ${selectedAsset.dynasty}` : ''}
                        {selectedAsset.category ? ` · ${selectedAsset.category}` : ''}
                        {' · '}
                        {selectedAsset.author}（{selectedAsset.department}）
                      </div>
                      {(selectedAsset.sourceTaskTitle || selectedAsset.applicableScene || selectedAsset.version) && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {selectedAsset.sourceTaskTitle && (
                            <span className="px-2 py-0.5 rounded-md bg-[#F2F3F6] text-[10.5px] text-[#525866]">
                              来源项目：{selectedAsset.sourceTaskTitle}
                            </span>
                          )}
                          {selectedAsset.version && (
                            <span className="px-2 py-0.5 rounded-md bg-[#F2F3F6] text-[10.5px] text-[#525866]">
                              版本/阶段：{selectedAsset.version}
                            </span>
                          )}
                          {selectedAsset.applicableScene && (
                            <span className="px-2 py-0.5 rounded-md bg-[#E9F3F1] text-[10.5px] text-[#135B56]">
                              适用场景：{selectedAsset.applicableScene}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {selectedAsset.authNote && (
                      <div className="p-3 rounded-xl bg-[#FEF2F2] text-xs text-[#B91C1C] flex items-start gap-2">
                        <Shield className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{selectedAsset.authNote}</span>
                      </div>
                    )}

                    {(selectedAsset.sourceUrl || selectedAsset.sourceLabel) && (
                      <div className="p-3 rounded-xl bg-[#E9F3F1]/70 border border-[#135B56]/15 text-xs flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10.5px] font-semibold text-[#135B56]">外部素材来源留痕（供人工核验）</div>
                          <div className="text-[#1A1816] truncate mt-0.5">
                            {selectedAsset.sourceLabel || selectedAsset.sourceUrl}
                          </div>
                        </div>
                        {selectedAsset.sourceUrl && (
                          <a
                            href={selectedAsset.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#135B56]/25 text-[#135B56] text-[11px] font-medium hover:bg-[#135B56] hover:text-white shrink-0 transition-colors"
                          >
                            核验原链接 <ArrowUpRight className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    )}

                    <div>
                      <div className="text-xs font-medium text-[#868C98] mb-1.5">设计理念</div>
                      <p className="text-xs text-[#111318] leading-relaxed bg-[#F7F8FA] p-3.5 rounded-xl">
                        {selectedAsset.designPhilosophy}
                      </p>
                    </div>

                    {selectedAsset.prompt && (
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs font-medium text-[#868C98]">提示词与参数</span>
                          <button
                            onClick={() => handleCopyPrompt(selectedAsset.prompt!)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F5F5B] hover:underline cursor-pointer"
                          >
                            {copiedPrompt ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            {copiedPrompt ? '已复制' : '复制'}
                          </button>
                        </div>
                        <div className="p-3.5 rounded-xl bg-[#111318] text-[#F5F6F8] text-xs leading-relaxed font-mono">
                          {selectedAsset.prompt}
                        </div>
                        {selectedAsset.negativePrompt && (
                          <div className="mt-2 p-2.5 rounded-xl bg-[#FEF2F2]/70 border border-[#EF4444]/15 text-[11px] text-[#991B1B]">
                            <span className="font-semibold">反向提示词：</span>
                            {selectedAsset.negativePrompt}
                          </div>
                        )}
                        {selectedAsset.paramsSummary && (
                          <div className="text-[11px] text-[#0F5F5B] mt-2 font-medium">
                            {selectedAsset.paramsSummary}
                          </div>
                        )}
                      </div>
                    )}

                    {!isReviewer && (
                      <button
                        onClick={() => {
                          onReuseAsset(selectedAsset);
                          setSelectedAssetId(null);
                        }}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F5F5B] hover:bg-[#0B4A47] text-white text-xs font-medium cursor-pointer transition-colors"
                      >
                        <Sparkles className="w-4 h-4" />
                        引入当前设计任务（成品图 + 参考图 + 提示词）
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upload External Asset Modal (Real Image Picker + Deduplication Warning) */}
      {showUploadModal && (
        <div
          className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[3px] flex items-center justify-center p-4"
          onClick={() => setShowUploadModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-black/[0.08] w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#111318]">上传外部成品入库</h3>
              <button
                onClick={() => setShowUploadModal(false)}
                className="p-1 rounded-lg hover:bg-[#F5F6F8] text-[#868C98] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleExternalSubmit} className="p-6 space-y-4">
              {/* Real Local Image Upload */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-[#525866]">成品图片（支持本地上传）</label>
                  {extImagePreview && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            src: extImagePreview,
                            title: extTitle || '已上传外部成品原图',
                          })
                        }
                        className="text-[#0F5F5B] font-medium hover:underline cursor-pointer"
                      >
                        查看原图
                      </button>
                      <button
                        type="button"
                        onClick={() => setExtImagePreview(null)}
                        className="text-[#868C98] hover:text-[#B91C1C] cursor-pointer"
                      >
                        移除重选
                      </button>
                    </div>
                  )}
                </div>
                <label className="block rounded-xl border border-dashed border-black/[0.15] hover:border-[#0F5F5B] bg-[#FAFBFD] p-4 text-center cursor-pointer transition-colors">
                  {extImagePreview ? (
                    <img
                      src={extImagePreview}
                      alt="上传预览"
                      className="w-full h-36 object-cover rounded-lg"
                    />
                  ) : (
                    <div className="py-3 space-y-1">
                      <Upload className="w-5 h-5 text-[#0F5F5B] mx-auto" />
                      <div className="text-xs font-medium text-[#111318]">点击选择本地 PNG / JPG 成品图</div>
                      <div className="text-[11px] text-[#868C98]">支持历史 PS / Ai 导出成品补录入库</div>
                    </div>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        try {
                          const uploaded = await api.uploadFile(f);
                          setExtImagePreview(uploaded.url);
                        } catch {
                          setExtImagePreview(URL.createObjectURL(f));
                        }
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#525866] mb-1">案例名称</label>
                <input
                  type="text"
                  required
                  value={extTitle}
                  onChange={(e) => setExtTitle(e.target.value)}
                  placeholder="例：宋代缠枝牡丹纹 · 鎏金书签"
                  className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs"
                />
              </div>

              {duplicateMatch && (
                <div className="p-3 rounded-xl bg-[#FEF6E7] text-xs text-[#9A6E26] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    去重提醒：库内已有相似资产「{duplicateMatch.title}」，建议核对避免重复收录。
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">关联博物馆</label>
                  <input
                    type="text"
                    value={extMuseum}
                    onChange={(e) => setExtMuseum(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">文创品类</label>
                  <input
                    type="text"
                    value={extCategory}
                    onChange={(e) => setExtCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#525866] mb-1">提示词 / 工具说明（选填）</label>
                <textarea
                  rows={2}
                  value={extPrompt}
                  onChange={(e) => setExtPrompt(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">来源说明（选填）</label>
                  <input
                    type="text"
                    value={extSourceLabel}
                    onChange={(e) => setExtSourceLabel(e.target.value)}
                    placeholder="如：故宫数字文物库 / 馆方原件"
                    className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">外部来源网址（选填留痕）</label>
                  <input
                    type="url"
                    value={extSourceUrl}
                    onChange={(e) => setExtSourceUrl(e.target.value)}
                    placeholder="https://digicol.dpm.org.cn/..."
                    className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#525866] mb-1">设计理念</label>
                <textarea
                  rows={2}
                  value={extPhilosophy}
                  onChange={(e) => setExtPhilosophy(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-black/[0.1] text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">朝代 / 风格（选填）</label>
                  <input
                    type="text"
                    value={extDynasty}
                    onChange={(e) => setExtDynasty(e.target.value)}
                    placeholder="如：西汉 / 宋式极简"
                    className="w-full px-3 py-2 rounded-xl border border-black/[0.12] text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">适用场景（选填）</label>
                  <input
                    type="text"
                    value={extApplicableScene}
                    onChange={(e) => setExtApplicableScene(e.target.value)}
                    placeholder="如：书房雅器、伴手礼赠"
                    className="w-full px-3 py-2 rounded-xl border border-black/[0.12] text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">资产类型</label>
                  <StudioSelect
                    value={extType}
                    onChange={(val) => setExtType(val as KnowledgeType)}
                    className="w-full"
                    options={[
                      { value: 'case', label: '设计案例' },
                      { value: 'artifact', label: '馆藏素材' },
                      { value: 'prompt', label: '提示词' },
                      { value: 'concept_note', label: '理念复盘' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#525866] mb-1">共享权限</label>
                  <StudioSelect
                    value={extScope}
                    onChange={(val) => setExtScope(val as PermissionScope)}
                    className="w-full"
                    options={[
                      { value: 'enterprise', label: currentRole === 'lead' ? '全员共享' : '申请全员共享（待主管确认）' },
                      { value: 'department', label: '部门共享' },
                      { value: 'restricted', label: '馆方受限授权' },
                      { value: 'personal', label: '个人草稿' },
                    ]}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                  className="px-3.5 py-2 rounded-xl border border-black/[0.1] text-xs text-[#525866] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#0F5F5B] text-white text-xs font-medium cursor-pointer"
                >
                  确认入库
                </button>
              </div>
            </form>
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
