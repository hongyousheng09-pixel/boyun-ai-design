import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Gauge,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import type { AIModelConfig, ModelId } from '../types';
import { api, type AvailableModelGroup, type AvailableModelOption } from '../api';

interface WorkbenchModelSwitcherProps {
  models: AIModelConfig[];
  selectedModelId: ModelId;
  selectedModelVersion: string;
  onSelectModel: (providerId: ModelId, modelVersion: string, displayLabel: string) => void;
  onOpenModelCenter: () => void;
  compact?: boolean;
}

export const WorkbenchModelSwitcher: React.FC<WorkbenchModelSwitcherProps> = ({
  models,
  selectedModelId,
  selectedModelVersion,
  onSelectModel,
  onOpenModelCenter,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [groups, setGroups] = useState<AvailableModelGroup[]>([]);
  const [query, setQuery] = useState('');
  const [onlyConnected, setOnlyConnected] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number }>({
    top: 56,
    left: 16,
    width: 316,
  });

  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  const loadAvailable = async () => {
    setLoading(true);
    try {
      const res = await api.getAvailableModels();
      setGroups(res.groups || []);
    } catch {
      // Fallback to props models if endpoint temporarily unreachable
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
                monogram: m.monogram || m.shortName.slice(0, 3),
                accentColor: m.accentColor,
                modelVersion: m.apiConfig.modelVersion || m.id,
                label: m.apiConfig.modelVersion
                  ? `${m.shortName} · ${m.apiConfig.modelVersion}`
                  : m.name,
                tier: 'Default',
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

  // Load once on mount and whenever enabled models list changes
  useEffect(() => {
    loadAvailable();
  }, [models.length, models.map((m) => `${m.id}:${m.enabled}:${Boolean(m.apiConfig.apiKey)}:${Boolean(m.apiConfig.personalApiKey)}`).join(',')]);

  const allItems = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const anyConnected = useMemo(() => groups.some((g) => g.hasKey), [groups]);

  const currentItem: AvailableModelOption | undefined = useMemo(() => {
    return (
      allItems.find(
        (it) =>
          it.providerId === selectedModelId &&
          (!selectedModelVersion || it.modelVersion === selectedModelVersion)
      ) ||
      allItems.find((it) => it.providerId === selectedModelId) ||
      allItems[0]
    );
  }, [allItems, selectedModelId, selectedModelVersion]);

  const currentFallbackModel = models.find((m) => m.id === selectedModelId) ?? models[0];

  const updatePopoverPosition = () => {
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = 326;
    const left = Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12));
    setPos({
      top: rect.bottom + 8,
      left,
      width: menuWidth,
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePopoverPosition();
    const onOutside = (e: MouseEvent) => {
      if (
        popRef.current &&
        !popRef.current.contains(e.target as Node) &&
        btnRef.current &&
        !btnRef.current.contains(e.target as Node)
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

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groups
      .filter((g) => (!onlyConnected || g.hasKey))
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (it) =>
            !q ||
            it.label.toLowerCase().includes(q) ||
            it.modelVersion.toLowerCase().includes(q) ||
            it.providerName.toLowerCase().includes(q)
        ),
      }))
      .filter((g) => g.items.length > 0);
  }, [groups, query, onlyConnected]);

  const activeColor = currentItem?.accentColor || currentFallbackModel?.accentColor || '#135B56';
  const activeMonogram =
    currentItem?.monogram ||
    currentFallbackModel?.monogram ||
    currentFallbackModel?.shortName?.slice(0, 3) ||
    'AI';
  const activeLabel = currentItem?.label || currentFallbackModel?.name || '选择模型';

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
        title="点击快速切换当前工作台使用的 AI 模型"
        className={`inline-flex items-center gap-2 rounded-xl border transition-all cursor-pointer select-none ${
          open
            ? 'border-[#135B56] bg-white shadow-[0_4px_14px_rgba(19,91,86,0.14)]'
            : 'border-[#1C1917]/[0.1] bg-white/95 hover:border-[#135B56]/45 hover:bg-white'
        } ${compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-1.5 text-xs'}`}
      >
        <span
          className="w-5 h-5 rounded-md text-white text-[9px] font-bold flex items-center justify-center shrink-0"
          style={{ backgroundColor: activeColor }}
        >
          {activeMonogram}
        </span>
        <span className="font-medium text-[#1A1816] max-w-[148px] truncate">{activeLabel}</span>
        {currentItem?.hasKey && (
          <span
            className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
            title="已配置有效 API Key"
          />
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#7A756D] transition-transform shrink-0 ${
            open ? 'rotate-180 text-[#135B56]' : ''
          }`}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={popRef}
            style={{ top: pos.top, left: pos.left, width: pos.width }}
            className="fixed z-[9999] rounded-2xl bg-[#191C1B] text-[#F5F3EE] border border-white/[0.1] shadow-[0_20px_60px_rgba(0,0,0,0.42)] overflow-hidden backdrop-blur-xl animate-in fade-in zoom-in-95 duration-100"
          >
            {/* Header */}
            <div className="px-3.5 pt-3 pb-2 flex items-center justify-between border-b border-white/[0.07]">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold tracking-wide text-white/65">模型</span>
                {anyConnected && (
                  <button
                    type="button"
                    onClick={() => setOnlyConnected((v) => !v)}
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-medium cursor-pointer transition-colors ${
                      onlyConnected
                        ? 'bg-[#135B56] text-white'
                        : 'bg-white/[0.07] text-white/60 hover:text-white'
                    }`}
                  >
                    仅看已接 Key
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={loadAvailable}
                disabled={loading}
                title="从已配置的 API Key 实时刷新可用模型列表"
                className="inline-flex items-center gap-1 text-[10px] text-white/55 hover:text-white cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                {loading ? '同步中' : '刷新列表'}
              </button>
            </div>

            {/* Search bar (handy when Key returns many models) */}
            {allItems.length > 6 && (
              <div className="px-3 py-2 border-b border-white/[0.06]">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-white/40 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="搜索可用模型名..."
                    className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#4DB6AC]"
                  />
                </div>
              </div>
            )}

            {/* Available Models List */}
            <div className="max-h-[340px] overflow-y-auto py-1.5 px-1.5 space-y-1">
              {filteredGroups.length === 0 ? (
                <div className="py-6 text-center text-xs text-white/45">
                  未找到匹配的可用模型
                </div>
              ) : (
                filteredGroups.map((group) => (
                  <div key={group.providerId} className="space-y-0.5">
                    {group.items.map((item) => {
                      const isSelected =
                        item.providerId === selectedModelId &&
                        (selectedModelVersion
                          ? item.modelVersion === selectedModelVersion
                          : currentItem?.modelVersion === item.modelVersion);
                      return (
                        <button
                          key={`${item.providerId}::${item.modelVersion}`}
                          type="button"
                          onClick={() => {
                            onSelectModel(item.providerId, item.modelVersion, item.label);
                            setOpen(false);
                          }}
                          className={`group w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-white/[0.12] text-white'
                              : 'text-white/85 hover:bg-white/[0.07]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-6 h-6 rounded-lg text-white text-[9px] font-bold flex items-center justify-center shrink-0 shadow-xs"
                              style={{ backgroundColor: item.accentColor }}
                            >
                              {item.monogram}
                            </span>
                            <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`text-[12.5px] truncate max-w-[168px] ${
                                  isSelected ? 'font-semibold text-white' : 'font-medium text-white/90'
                                }`}
                              >
                                {item.label}
                              </span>
                              <span className="text-[11px] text-white/45 shrink-0">{item.tier}</span>
                              {item.isNew && (
                                <span className="px-1.5 py-0.2 rounded-full bg-white/[0.12] text-white/80 text-[9.5px] font-medium">
                                  新
                                </span>
                              )}
                              {item.isLive && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 text-[9.5px]">
                                  <Sparkles className="w-2.5 h-2.5" /> 实时
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {item.hasKey ? (
                              <span
                                className="w-1.5 h-1.5 rounded-full bg-emerald-400"
                                title="已连接 API Key"
                              />
                            ) : (
                              <span className="text-[9.5px] text-white/30">未绑Key</span>
                            )}
                            {isSelected ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-white/25 group-hover:text-white/60 transition-colors" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>

            {/* Footer: View Usage & Manage Keys (just like "查看用量 >") */}
            <div className="border-t border-white/[0.08] p-1.5 bg-black/20">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenModelCenter();
                }}
                className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs text-white/75 hover:text-white hover:bg-white/[0.07] cursor-pointer transition-colors"
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <Gauge className="w-3.5 h-3.5 text-[#D4B475]" />
                  查看用量与配置 Key
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-white/40" />
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
