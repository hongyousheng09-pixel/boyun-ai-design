import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  Search,
  Sparkles,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import type { KnowledgeAsset, KnowledgeType } from '../../types';
import { rankItemsByVisualSimilarity, type VisualMatchDetail } from '../../utils/visualSimilarity';

export type KnowledgeImportMode = 'all' | 'image_only' | 'prompt_only';

interface KnowledgePickerDrawerProps {
  open: boolean;
  assets: KnowledgeAsset[];
  currentTaskTitle: string;
  currentCanvasImage?: string;
  onClose: () => void;
  onImport: (asset: KnowledgeAsset, mode: KnowledgeImportMode) => void;
  onOpenFullKnowledge: () => void;
}

const TYPE_LABELS: Record<'all' | KnowledgeType, string> = {
  all: '全部',
  artifact: '文物素材',
  case: '设计成品',
  prompt: '提示词库',
  concept_note: '设计理念',
};

export const KnowledgePickerDrawer: React.FC<KnowledgePickerDrawerProps> = ({
  open,
  assets,
  currentTaskTitle,
  currentCanvasImage,
  onClose,
  onImport,
  onOpenFullKnowledge,
}) => {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | KnowledgeType>('all');
  const [museumFilter, setMuseumFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [similarQueryImg, setSimilarQueryImg] = useState<{ url: string; label: string } | null>(null);
  const [visualScores, setVisualScores] = useState<Record<string, VisualMatchDetail>>({});
  const [visualScoring, setVisualScoring] = useState(false);
  const imgSearchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open || !similarQueryImg?.url) {
      setVisualScores({});
      setVisualScoring(false);
      return;
    }
    let cancelled = false;
    setVisualScoring(true);
    rankItemsByVisualSimilarity(similarQueryImg.url, assets)
      .then((scores) => {
        if (!cancelled) setVisualScores(scores);
      })
      .finally(() => {
        if (!cancelled) setVisualScoring(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, similarQueryImg?.url, assets]);

  const museums = useMemo(
    () => Array.from(new Set(assets.map((a) => a.museum).filter(Boolean))),
    [assets]
  );

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    assets.forEach((a) => {
      (a.tags || []).forEach((t) => counts.set(t, (counts.get(t) || 0) + 1));
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14)
      .map(([t]) => t);
  }, [assets]);

  const filteredAssets = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = assets.filter((a) => {
      if (typeFilter !== 'all' && a.type !== typeFilter) return false;
      if (museumFilter !== 'all' && a.museum !== museumFilter) return false;
      if (tagFilter !== 'all' && !(a.tags || []).includes(tagFilter)) return false;
      if (q) {
        const hay = [
          a.title,
          a.museum,
          a.dynasty,
          a.category,
          a.designPhilosophy,
          a.prompt,
          ...(a.tags || []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (similarQueryImg) {
      return [...list].sort((a, b) => {
        const sA = visualScores[a.id]?.score ?? 0;
        const sB = visualScores[b.id]?.score ?? 0;
        if (sB !== sA) return sB - sA;
        return (b.reuseCount || 0) - (a.reuseCount || 0);
      });
    }

    return list;
  }, [assets, query, typeFilter, museumFilter, tagFilter, similarQueryImg, visualScores]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px] flex justify-end"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[520px] bg-white h-full shadow-2xl flex flex-col border-l border-black/[0.08]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-black/[0.07] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#135B56]" />
              <h3 className="text-[14px] font-semibold text-[#171717]">
                知识库检索与复用（FR-05）
              </h3>
            </div>
            <p className="text-[11px] text-[#6B7280] mt-0.5 truncate">
              选中后直接将成品图、参考图与提示词引入当前任务「{currentTaskTitle}」
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFullKnowledge();
              }}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-[#525252] hover:bg-[#F4F4F5] transition-colors cursor-pointer"
            >
              打开完整库
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#171717] hover:bg-[#F4F4F5] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search + Similar Image Search + Multi-Dimensional Filters */}
        <div className="px-5 py-3 border-b border-black/[0.06] bg-[#FAFAFA] space-y-2.5">
          {/* Text Search + Visual Search Triggers */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜文物、馆别、文化元素、材质、风格或提示词..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-black/[0.09] text-[12px] text-[#171717] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#135B56]"
              />
            </div>
            <input
              ref={imgSearchInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                  setSimilarQueryImg({
                    url: String(reader.result || ''),
                    label: file.name.replace(/\.[^.]+$/, ''),
                  });
                };
                reader.readAsDataURL(file);
              }}
            />
            <button
              type="button"
              onClick={() => imgSearchInputRef.current?.click()}
              title="上传本地图片进行相似图片检索"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-black/[0.09] hover:border-[#135B56]/40 text-[11.5px] font-medium text-[#374151] transition-colors cursor-pointer shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-[#135B56]" />
              以图搜图
            </button>
            {currentCanvasImage && (
              <button
                type="button"
                onClick={() =>
                  setSimilarQueryImg({
                    url: currentCanvasImage,
                    label: currentTaskTitle,
                  })
                }
                title="按当前画布主图检索相似成品与参考图"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#E9F3F1] hover:bg-[#DCECE9] text-[11.5px] font-medium text-[#135B56] transition-colors cursor-pointer shrink-0"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                搜相似
              </button>
            )}
          </div>

          {/* Active Visual Search Banner */}
          {similarQueryImg && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#E9F3F1] border border-[#135B56]/20">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={similarQueryImg.url}
                  alt="相似检索图"
                  className="w-7 h-7 rounded-md object-cover border border-black/[0.08] shrink-0"
                />
                <span className="text-[11px] font-medium text-[#135B56] truncate">
                  相似图片检索已开启 · 已按视觉与纹样匹配度排序（{similarQueryImg.label}）
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSimilarQueryImg(null)}
                className="text-[#135B56] hover:text-[#0B4A47] p-0.5 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Type + Museum Row */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 flex-wrap">
              {(Object.keys(TYPE_LABELS) as ('all' | KnowledgeType)[]).map((tk) => (
                <button
                  key={tk}
                  type="button"
                  onClick={() => setTypeFilter(tk)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    typeFilter === tk
                      ? 'bg-[#171717] text-white'
                      : 'bg-white text-[#525252] border border-black/[0.07] hover:bg-[#F4F4F5]'
                  }`}
                >
                  {TYPE_LABELS[tk]}
                </button>
              ))}
            </div>
            <select
              value={museumFilter}
              onChange={(e) => setMuseumFilter(e.target.value)}
              className="px-2 py-1 rounded-lg bg-white border border-black/[0.09] text-[11px] text-[#374151] focus:outline-none focus:border-[#135B56]"
            >
              <option value="all">全部馆别</option>
              {museums.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {/* Cultural Element / Material / Style Tag Pills */}
          {allTags.length > 0 && (
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              <Tag className="w-3 h-3 text-[#9CA3AF] shrink-0 mr-0.5" />
              <button
                type="button"
                onClick={() => setTagFilter('all')}
                className={`px-2 py-0.5 rounded-full text-[10.5px] shrink-0 cursor-pointer ${
                  tagFilter === 'all'
                    ? 'bg-[#135B56] text-white font-medium'
                    : 'bg-white text-[#6B7280] border border-black/[0.07] hover:text-[#171717]'
                }`}
              >
                全部标签
              </button>
              {allTags.map((tg) => (
                <button
                  key={tg}
                  type="button"
                  onClick={() => setTagFilter(tagFilter === tg ? 'all' : tg)}
                  className={`px-2 py-0.5 rounded-full text-[10.5px] shrink-0 cursor-pointer ${
                    tagFilter === tg
                      ? 'bg-[#135B56] text-white font-medium'
                      : 'bg-white text-[#6B7280] border border-black/[0.07] hover:text-[#171717]'
                  }`}
                >
                  #{tg}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Asset Cards List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {filteredAssets.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#8C877E]">
              未找到匹配的知识库资产，可放宽筛选标签或清空关键词重试
            </div>
          ) : (
            filteredAssets.map((asset) => (
              <div
                key={asset.id}
                className="rounded-2xl border border-black/[0.08] bg-white hover:border-[#135B56]/35 transition-colors p-3 space-y-2.5"
              >
                <div className="flex items-start gap-3">
                  <img
                    src={asset.image}
                    alt={asset.title}
                    className="w-20 h-20 rounded-xl object-cover bg-[#F4F4F5] border border-black/[0.06] shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-1.5 py-0.5 rounded bg-[#F4F4F5] text-[10px] font-medium text-[#525252]">
                        {TYPE_LABELS[asset.type]}
                      </span>
                      {similarQueryImg && (
                        visualScoring ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#E9F3F1] text-[#135B56] text-[10px]">
                            <Loader2 className="w-2.5 h-2.5 animate-spin" />
                            计算中
                          </span>
                        ) : visualScores[asset.id] ? (
                          <span
                            title={`色系 ${visualScores[asset.id].colorScore}% · 轮廓纹样 ${visualScores[asset.id].structureScore}%`}
                            className="px-1.5 py-0.5 rounded bg-[#135B56] text-white text-[10px] font-semibold"
                          >
                            相似 {visualScores[asset.id].score}%
                          </span>
                        ) : null
                      )}
                      <span className="text-[10.5px] text-[#6B7280] truncate">
                        {asset.museum} · {asset.category}
                      </span>
                    </div>
                    <div className="text-[13px] font-semibold text-[#171717] line-clamp-1">
                      {asset.title}
                    </div>
                    <p className="text-[11px] text-[#6B7280] line-clamp-2 leading-relaxed">
                      {asset.prompt || asset.designPhilosophy}
                    </p>
                    {asset.tags && asset.tags.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap pt-0.5">
                        {asset.tags.slice(0, 4).map((t) => (
                          <span
                            key={t}
                            className="text-[10px] text-[#7A756D] bg-[#F7F5EF] px-1.5 py-0.2 rounded"
                          >
                            #{t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* FR-05 Direct Structured Import Actions */}
                <div className="pt-2 border-t border-black/[0.05] flex items-center justify-between gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onImport(asset, 'all')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#171717] hover:bg-[#262626] text-white text-[11.5px] font-medium transition-colors cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    整套引入当前任务（成品图 + 参考图 + 提示词）
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onImport(asset, 'image_only')}
                      className="px-2 py-1.5 rounded-lg bg-[#F4F4F5] hover:bg-[#E9F3F1] hover:text-[#135B56] text-[11px] font-medium text-[#525252] transition-colors cursor-pointer"
                    >
                      仅引参考图
                    </button>
                    {asset.prompt && (
                      <button
                        type="button"
                        onClick={() => onImport(asset, 'prompt_only')}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#F4F4F5] hover:bg-[#EFF6FF] hover:text-[#2563EB] text-[11px] font-medium text-[#525252] transition-colors cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        仅引提示词
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
