import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Gauge,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { AIModelConfig, ModelId } from '../types';
import { api, type AvailableModelGroup, type AvailableModelOption } from '../api';
import { ModelBrandIcon } from './ModelBrandIcon';

export type ThinkingEffort = 'Low' | 'Medium' | 'High' | 'Extra High';

const THINKING_LEVELS: ThinkingEffort[] = ['Low', 'Medium', 'High', 'Extra High'];

interface WorkbenchModelSwitcherProps {
  models: AIModelConfig[];
  selectedModelId: ModelId;
  selectedModelVersion: string;
  thinkingEffort: ThinkingEffort;
  isAutoRouted?: boolean;
  autoRouteReason?: string;
  onResetAutoRoute?: () => void;
  onSelectModel: (
    providerId: ModelId,
    modelVersion: string,
    displayLabel: string,
    effort: ThinkingEffort
  ) => void;
  onOpenModelCenter: () => void;
}

export const WorkbenchModelSwitcher: React.FC<WorkbenchModelSwitcherProps> = ({
  models,
  selectedModelId,
  selectedModelVersion,
  thinkingEffort,
  isAutoRouted = true,
  autoRouteReason,
  onResetAutoRoute,
  onSelectModel,
  onOpenModelCenter,
}) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [groups, setGroups] = useState<AvailableModelGroup[]>([]);
  const [query, setQuery] = useState('');
  const [hoveredItem, setHoveredItem] = useState<{
    item: AvailableModelOption;
    top: number;
  } | null>(null);
  const [pos, setPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
  }>({
    top: 56,
    left: 16,
    width: 286,
  });

  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const subRef = useRef<HTMLDivElement | null>(null);

  const loadAvailable = async () => {
    setLoading(true);
    try {
      const res = await api.getAvailableModels();
      setGroups(res.groups || []);
    } catch {
      setGroups(
        models
          .filter((m) => m.enabled)
          .map((m) => ({
            providerId: m.id,
            providerName: m.name,
            hasKey: Boolean(m.apiConfig.apiKey || m.apiConfig.personalApiKey),
            liveCount: 0,
            items: [
              {
                providerId: m.id,
                providerName: m.name,
                monogram: m.monogram || m.shortName.slice(0, 2),
                accentColor: m.accentColor,
                modelVersion: m.apiConfig.modelVersion || m.id,
                label: m.name,
                tier: 'High',
                hasKey: Boolean(m.apiConfig.apiKey || m.apiConfig.personalApiKey),
                keySource: 'none',
                isLive: false,
                isNew: false,
              },
            ],
          }))
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAvailable();
  }, [
    models.length,
    models
      .map(
        (m) =>
          `${m.id}:${m.enabled}:${Boolean(m.apiConfig.apiKey)}:${Boolean(
            m.apiConfig.personalApiKey
          )}`
      )
      .join(','),
  ]);

  const allItems = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  const exactMatchItem: AvailableModelOption | undefined = useMemo(() => {
    if (!selectedModelVersion) return undefined;
    return allItems.find(
      (it) => it.providerId === selectedModelId && it.modelVersion === selectedModelVersion
    );
  }, [allItems, selectedModelId, selectedModelVersion]);

  const currentItem: AvailableModelOption | undefined = useMemo(() => {
    return (
      exactMatchItem ||
      allItems.find((it) => it.providerId === selectedModelId) ||
      allItems[0]
    );
  }, [exactMatchItem, allItems, selectedModelId]);

  const currentFallbackModel = models.find((m) => m.id === selectedModelId) ?? models[0];

  const updatePopoverPosition = () => {
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = 292;
    const estHeight = 420;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < estHeight && spaceAbove > spaceBelow;
    // Align to button's left edge when on left half of screen, right edge when on right half
    const preferredLeft = rect.left < window.innerWidth / 2 ? rect.left : rect.right - menuWidth;
    const left = Math.max(12, Math.min(preferredLeft, window.innerWidth - menuWidth - 12));
    if (openUpward) {
      setPos({
        bottom: Math.max(12, window.innerHeight - rect.top + 8),
        left,
        width: menuWidth,
      });
    } else {
      setPos({
        top: Math.max(12, Math.min(rect.bottom + 8, window.innerHeight - 240)),
        left,
        width: menuWidth,
      });
    }
  };

  useEffect(() => {
    if (!open) {
      setHoveredItem(null);
      return;
    }
    updatePopoverPosition();
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popRef.current &&
        !popRef.current.contains(target) &&
        (!subRef.current || !subRef.current.contains(target)) &&
        btnRef.current &&
        !btnRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onEsc);
    window.addEventListener('resize', updatePopoverPosition);
    return () => {
      window.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onEsc);
      window.removeEventListener('resize', updatePopoverPosition);
    };
  }, [open]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allItems
      .filter(
        (it) =>
          !q ||
          it.label.toLowerCase().includes(q) ||
          it.modelVersion.toLowerCase().includes(q) ||
          it.providerName.toLowerCase().includes(q)
      )
      .sort((a, b) => Number(b.hasKey) - Number(a.hasKey));
  }, [allItems, query]);

  const currentProviderHasKey = useMemo(() => {
    if (exactMatchItem) return exactMatchItem.hasKey;
    if (currentItem) return currentItem.hasKey;
    const m = models.find((x) => x.id === selectedModelId);
    return Boolean(m && (m.apiConfig.apiKey?.trim() || m.apiConfig.personalApiKey?.trim()));
  }, [exactMatchItem, currentItem, models, selectedModelId]);

  const activeLabel =
    exactMatchItem?.label ||
    (selectedModelVersion ? selectedModelVersion : currentItem?.label) ||
    currentFallbackModel?.name ||
    '选择模型';

  const inferProviderForCustomId = (rawId: string): ModelId => {
    const s = rawId.toLowerCase();
    if (/gpt|o[1345]|openai|chatgpt|sora/.test(s)) return 'chatgpt';
    if (/gemini|imagen|veo/.test(s)) return 'gemini';
    if (/claude/.test(s)) return 'claude';
    if (/deepseek/.test(s)) return 'deepseek';
    if (/seedream|jimeng/.test(s)) return 'jimeng';
    if (/doubao/.test(s)) return 'doubao';
    if (/flux/.test(s)) return 'flux';
    if (/kling/.test(s)) return 'kling';
    if (/wanx|qwen/.test(s)) return 'wanxiang';
    if (/liblib/.test(s)) return 'liblib';
    if (/roco/.test(s)) return 'roco';
    return selectedModelId;
  };

  // Position the cascading Thinking Depth submenu cleanly on the right if room, else left!
  const subWidth = 172;
  const placeSubOnRight = pos.left + pos.width + 8 + subWidth < window.innerWidth - 10;
  const subLeft = placeSubOnRight ? pos.left + pos.width + 6 : Math.max(10, pos.left - subWidth - 6);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) {
            updatePopoverPosition();
            loadAvailable();
          }
        }}
        title={
          isAutoRouted
            ? `已按「${autoRouteReason || '当前环节'}」自动匹配最适模型（点击可手动指定并锁定）`
            : '已锁定你手动选择的模型，后续不会自动切换（点此可更换或恢复自动）'
        }
        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs transition-all cursor-pointer select-none ${
          open
            ? 'border-[#135B56] bg-white shadow-[0_4px_14px_rgba(19,91,86,0.12)]'
            : 'border-[#1C1917]/[0.1] bg-white/95 hover:border-[#135B56]/45 hover:bg-white'
        }`}
      >
        <span className={currentProviderHasKey ? '' : 'grayscale opacity-65'}>
          <ModelBrandIcon
            providerId={selectedModelId}
            label={activeLabel}
            endpoint={currentFallbackModel?.apiConfig?.endpoint}
            size={17}
          />
        </span>
        <span
          className={`font-medium max-w-[132px] truncate ${
            currentProviderHasKey ? 'text-[#1A1816]' : 'text-[#7A756D]'
          }`}
        >
          {activeLabel}
        </span>
        <span className="text-[11px] text-[#8C877E] font-normal shrink-0">{thinkingEffort}</span>
        {isAutoRouted ? (
          <span className="px-1.5 py-0.2 rounded-full bg-[#E9F3F1] text-[#135B56] text-[9.5px] font-medium shrink-0">
            自动
          </span>
        ) : (
          <span className="px-1.5 py-0.2 rounded-full bg-[#F4F4F5] text-[#525252] text-[9.5px] font-medium shrink-0">
            已锁定
          </span>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#7A756D] transition-transform shrink-0 ${
            open ? 'rotate-180 text-[#135B56]' : ''
          }`}
        />
      </button>

      {open &&
        createPortal(
          <>
            {/* Primary Light Warm Museum-Paper Popover */}
            <div
              ref={popRef}
              style={{
                ...(pos.bottom !== undefined ? { bottom: pos.bottom } : { top: pos.top }),
                left: pos.left,
                width: pos.width,
                maxHeight: 'min(440px, calc(100vh - 28px))',
              }}
              className="fixed z-[9998] flex flex-col rounded-2xl bg-white/98 text-[#171717] border border-black/[0.1] shadow-[0_18px_48px_rgba(0,0,0,0.14)] overflow-hidden backdrop-blur-xl"
            >
              {/* Header */}
              <div className="px-3.5 pt-2.5 pb-2 flex items-center justify-between gap-2 border-b border-[#1C1917]/[0.06]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[11.5px] font-medium text-[#8C877E] shrink-0">模型</span>
                  {isAutoRouted && autoRouteReason ? (
                    <span className="text-[10.5px] text-[#135B56] bg-[#E9F3F1] px-1.5 py-0.5 rounded-md truncate">
                      按「{autoRouteReason}」自动匹配
                    </span>
                  ) : !isAutoRouted && onResetAutoRoute ? (
                    <button
                      type="button"
                      onClick={() => {
                        onResetAutoRoute();
                        setOpen(false);
                      }}
                      className="text-[10.5px] text-[#135B56] hover:underline cursor-pointer truncate"
                    >
                      恢复自动匹配
                    </button>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={loadAvailable}
                  disabled={loading}
                  title="刷新可用模型列表"
                  className="inline-flex items-center gap-1 text-[10.5px] text-[#8C877E] hover:text-[#135B56] cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {/* Search input only when many models returned */}
              {allItems.length > 9 && (
                <div className="px-2.5 py-2 border-b border-[#1C1917]/[0.06]">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#9C968E] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="筛选模型..."
                      className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[#F4F1EA] border border-[#1C1917]/[0.06] text-xs text-[#1A1816] placeholder:text-[#9C968E] focus:outline-none focus:border-[#135B56]"
                    />
                  </div>
                </div>
              )}

              {/* Clean Single-Line Model List */}
              <div className="max-h-[340px] overflow-y-auto py-1.5 px-1.5 space-y-0.5">
                {filteredItems.length === 0 ? (
                  <div className="p-2 text-center space-y-2">
                    <div className="text-xs text-[#8C877E]">列表中暂无此模型</div>
                    {query.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          const customId = query.trim();
                          const inferredProvider = inferProviderForCustomId(customId);
                          onSelectModel(inferredProvider, customId, customId, thinkingEffort);
                          setQuery('');
                          setOpen(false);
                        }}
                        className="w-full px-2.5 py-2 rounded-xl bg-[#E9F3F1] hover:bg-[#DCECE9] text-[#135B56] text-xs font-medium cursor-pointer transition-colors truncate"
                      >
                        直接使用新模型「{query.trim()}」
                      </button>
                    )}
                  </div>
                ) : (
                  filteredItems.map((item) => {
                    const isAvailable = Boolean(item.hasKey);
                    const isSelected =
                      isAvailable &&
                      item.providerId === selectedModelId &&
                      (selectedModelVersion
                        ? item.modelVersion === selectedModelVersion
                        : currentItem?.modelVersion === item.modelVersion);
                    const isHovered =
                      isAvailable &&
                      hoveredItem?.item.providerId === item.providerId &&
                      hoveredItem?.item.modelVersion === item.modelVersion;
                    const displayEffort = isSelected ? thinkingEffort : item.tier;

                    return (
                      <button
                        key={`${item.providerId}::${item.modelVersion}`}
                        type="button"
                        disabled={!isAvailable}
                        title={
                          isAvailable
                            ? `${item.label}（已接入 Key，可切换并选择思考强度）`
                            : `${item.label} 未配置 API Key，暂不可用 · 请前往「模型中心」配置后启用`
                        }
                        onMouseEnter={(e) => {
                          if (!isAvailable) {
                            setHoveredItem(null);
                            return;
                          }
                          const r = e.currentTarget.getBoundingClientRect();
                          setHoveredItem({
                            item,
                            top: Math.max(12, Math.min(r.top - 8, window.innerHeight - 210)),
                          });
                        }}
                        onClick={() => {
                          if (!isAvailable) return;
                          const nextEffort = (
                            THINKING_LEVELS.includes(item.tier as ThinkingEffort)
                              ? (item.tier as ThinkingEffort)
                              : thinkingEffort
                          ) as ThinkingEffort;
                          onSelectModel(
                            item.providerId,
                            item.modelVersion,
                            item.label,
                            isSelected ? thinkingEffort : nextEffort
                          );
                          setOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors ${
                          !isAvailable
                            ? 'opacity-45 grayscale text-[#9CA3AF] cursor-not-allowed'
                            : isSelected
                              ? 'bg-[#E9F3F1] text-[#135B56] cursor-pointer'
                              : isHovered
                                ? 'bg-[#F3F0E9] text-[#1A1816] cursor-pointer'
                                : 'text-[#1A1816] hover:bg-[#F3F0E9] cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <ModelBrandIcon
                            providerId={item.providerId}
                            label={item.label}
                            endpoint={models.find((m) => m.id === item.providerId)?.apiConfig?.endpoint}
                            size={17}
                          />
                          <span
                            className={`text-[12.5px] truncate ${
                              !isAvailable
                                ? 'font-normal text-[#9CA3AF]'
                                : isSelected
                                  ? 'font-semibold text-[#135B56]'
                                  : 'font-medium text-[#1A1816]'
                            }`}
                          >
                            {item.label}
                          </span>
                          {isAvailable && (
                            <span className="text-[11px] text-[#8C877E] shrink-0">{displayEffort}</span>
                          )}
                          {isAvailable && item.isNew && (
                            <span className="px-1.5 py-0.2 rounded-full bg-[#EFECE5] text-[#5C5954] text-[9.5px] font-medium shrink-0">
                              新
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {isAvailable ? (
                            <>
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="已接入 Key" />
                              {isSelected && !isHovered ? (
                                <Check className="w-3.5 h-3.5 text-[#135B56]" />
                              ) : (
                                <ChevronRight className="w-3.5 h-3.5 text-[#A59F95]" />
                              )}
                            </>
                          ) : (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/[0.05] text-[#9CA3AF]">
                              未配 Key
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Minimal Footer */}
              <div className="border-t border-[#1C1917]/[0.07] p-1.5 bg-[#F7F5EF]/80">
                <button
                  type="button"
                  onMouseEnter={() => setHoveredItem(null)}
                  onClick={() => {
                    setOpen(false);
                    onOpenModelCenter();
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs text-[#5C5954] hover:text-[#1A1816] hover:bg-[#EFECE5]/80 cursor-pointer transition-colors"
                >
                  <span className="inline-flex items-center gap-2 font-medium">
                    <Gauge className="w-3.5 h-3.5 text-[#135B56]" />
                    配置 Key 与查看用量
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-[#A59F95]" />
                </button>
              </div>
            </div>

            {/* Secondary Cascading Popover: 思考深度 (Low / Medium / High / Extra High) */}
            {hoveredItem && (
              <div
                ref={subRef}
                style={{
                  top: Math.max(12, Math.min(hoveredItem.top, window.innerHeight - 210)),
                  left: subLeft,
                  width: subWidth,
                }}
                className="fixed z-[9999] rounded-2xl bg-white/98 text-[#171717] border border-black/[0.1] shadow-[0_18px_48px_rgba(0,0,0,0.14)] overflow-hidden backdrop-blur-xl"
              >
                <div className="px-3.5 pt-2.5 pb-1.5 border-b border-[#1C1917]/[0.06] flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[#8C877E]">思考深度</span>
                </div>
                <div className="p-1.5 space-y-0.5">
                  {THINKING_LEVELS.map((level) => {
                    const isSameModel =
                      hoveredItem.item.providerId === selectedModelId &&
                      (selectedModelVersion
                        ? hoveredItem.item.modelVersion === selectedModelVersion
                        : currentItem?.modelVersion === hoveredItem.item.modelVersion);
                    const checked = isSameModel && thinkingEffort === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        onClick={() => {
                          onSelectModel(
                            hoveredItem.item.providerId,
                            hoveredItem.item.modelVersion,
                            hoveredItem.item.label,
                            level
                          );
                          setOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[#E9F3F1] text-[#135B56] font-semibold'
                            : 'text-[#1A1816] hover:bg-[#F3F0E9]'
                        }`}
                      >
                        <span>{level}</span>
                        {checked && <Check className="w-3.5 h-3.5 text-[#135B56]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>,
          document.body
        )}
    </>
  );
};
