import React, { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Columns2,
  Loader2,
  Maximize2,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api } from '../../api';
import type { ConceptVariant, DesignTask, ModelId } from '../../types';

export interface AbDirectionSpec {
  slot: 'A' | 'B' | 'C';
  badge: string;
  subtitle: string;
  audience: string;
  directionPrompt: string;
  accentBg: string;
  accentText: string;
}

interface AbSlotState {
  slot: 'A' | 'B' | 'C';
  loading: boolean;
  error?: string;
  variant?: ConceptVariant;
  referenceConditioned?: boolean;
}

interface AbComparePanelProps {
  task: DesignTask;
  modelId: ModelId;
  modelVersion?: string;
  referenceImageUrl: string;
  styleRefImageUrl?: string;
  lockedMasterUrl: string;
  reviewOnlyMode: boolean;
  autoRunNonce?: number;
  customTheme?: string;
  onSelectMaster: (variant: ConceptVariant) => void;
  onSaveVariantsToTask: (variants: ConceptVariant[]) => void;
  onArchiveVariant: (variant: ConceptVariant) => void;
  onSupervisorRecommend?: (slot: 'A' | 'B' | 'C', title: string, comment: string) => void;
  onOpenLightbox: (src: string, title: string) => void;
  onNotify: (msg: string) => void;
  onAiCallCompleted?: () => void;
}

const ANTI_UI_RULE =
  '；严格输出纯产品摄影级文创实拍图，画面中严禁出现任何UI界面、文字标签、水印、按钮、流程图表或宣传海报排版';

function buildDefaultDirections(task: DesignTask, customTheme?: string): AbDirectionSpec[] {
  const mat = task.materials?.join('、') || '传统精工材质';
  const themeNote = customTheme?.trim() ? `（特别主题要求：${customTheme.trim()}）` : '';
  return [
    {
      slot: 'A',
      badge: '方案 A · 典藏复刻',
      subtitle: '忠实还原文物器型与经典纹样',
      audience: '政务礼赠 / 馆藏高端纪念',
      directionPrompt: `以博物馆典藏复刻级工艺忠实保留参考文物「${task.artifactName}」的经典器型比例、核心装饰纹样与历史釉色，材质：${mat}，庄重典雅、精工细作${themeNote}`,
      accentBg: 'bg-[#FEF3C7]',
      accentText: 'text-[#92400E]',
    },
    {
      slot: 'B',
      badge: '方案 B · 新中式雅致',
      subtitle: '现代极简器型 + 经典纹样转译（主推）',
      audience: '主力文创客群 / 高复购爆款',
      directionPrompt: `提炼参考文物「${task.artifactName}」最具辨识度的核心纹样与轮廓韵律，转译为更符合现代家居与日常使用的「${task.category}」极简新中式文创成品，材质：${mat}，低饱和温润高级感与克制哑光金属点缀${themeNote}`,
      accentBg: 'bg-[#E9F3F1]',
      accentText: 'text-[#135B56]',
    },
    {
      slot: 'C',
      badge: '方案 C · 当代轻奢破圈',
      subtitle: '几何解构 + 材质碰撞创意衍生',
      audience: '年轻潮玩 / 社媒传播联名',
      directionPrompt: `以当代轻奢与时尚解构手法重新演绎参考文物「${task.artifactName}」的标志性文化符号，打造极具设计感与辨识度的「${task.category}」创意文创单品，强调材质质感对比（如釉面与拉丝古金/半透玉质碰撞），现代美术馆级光影${themeNote}`,
      accentBg: 'bg-[#EFF6FF]',
      accentText: 'text-[#1D4ED8]',
    },
  ];
}

export const AbComparePanel: React.FC<AbComparePanelProps> = ({
  task,
  modelId,
  modelVersion,
  referenceImageUrl,
  styleRefImageUrl,
  lockedMasterUrl,
  reviewOnlyMode,
  autoRunNonce = 0,
  customTheme = '',
  onSelectMaster,
  onSaveVariantsToTask,
  onArchiveVariant,
  onSupervisorRecommend,
  onOpenLightbox,
  onNotify,
  onAiCallCompleted,
}) => {
  const [directions, setDirections] = useState<AbDirectionSpec[]>(() =>
    buildDefaultDirections(task, customTheme)
  );
  const [themeInput, setThemeInput] = useState(customTheme);
  const [editingPrompts, setEditingPrompts] = useState(false);
  const [compareSlot, setCompareSlot] = useState<'A' | 'B' | 'C' | null>(null);
  const [compareSplit, setCompareSplit] = useState(50);

  // Hydrate initial slots from any previously generated A/B/C concepts in task.concepts
  const [slots, setSlots] = useState<Record<'A' | 'B' | 'C', AbSlotState>>(() => {
    const existing = task.concepts || [];
    const findSlot = (letter: 'A' | 'B' | 'C', fallbackIdx: number) =>
      existing.find((c) => c.title.includes(`方案 ${letter}`) || c.styleTag.includes(`方案 ${letter}`)) ||
      (existing.length >= 3 ? existing[fallbackIdx] : undefined);
    return {
      A: { slot: 'A', loading: false, variant: findSlot('A', 0) },
      B: { slot: 'B', loading: false, variant: findSlot('B', 1) },
      C: { slot: 'C', loading: false, variant: findSlot('C', 2) },
    };
  });

  useEffect(() => {
    setDirections(buildDefaultDirections(task, customTheme));
    setThemeInput(customTheme);
    const existing = task.concepts || [];
    const findSlot = (letter: 'A' | 'B' | 'C', fallbackIdx: number) =>
      existing.find((c) => c.title.includes(`方案 ${letter}`) || c.styleTag.includes(`方案 ${letter}`)) ||
      (existing.length >= 3 ? existing[fallbackIdx] : undefined);
    setSlots({
      A: { slot: 'A', loading: false, variant: findSlot('A', 0) },
      B: { slot: 'B', loading: false, variant: findSlot('B', 1) },
      C: { slot: 'C', loading: false, variant: findSlot('C', 2) },
    });
  }, [task.id]);

  const generateSingleSlot = async (
    spec: AbDirectionSpec,
    overrideTheme?: string
  ): Promise<ConceptVariant | null> => {
    if (reviewOnlyMode) {
      onNotify('当前为审阅防误改模式，如需重新生图请先点顶部「切换编辑」');
      return null;
    }
    setSlots((prev) => ({
      ...prev,
      [spec.slot]: { ...prev[spec.slot], loading: true, error: undefined },
    }));

    const paletteStr =
      task.consistency?.colorPalette?.map((c) => `${c.name}(${c.hex})`).join('、') || '原器主色';
    const extraTheme = (overrideTheme ?? themeInput).trim();
    const prompt = [
      `严格锚定参考文物原图「${task.artifactName}」（${task.dynasty || ''} · ${task.museum}）的核心造型基因与标志性纹样，锁定色卡参考：${paletteStr}`,
      spec.directionPrompt,
      extraTheme ? `补充创意方向：${extraTheme}` : '',
      `暖米白石材展台自然柔光商业棚拍，8K 超清材质细节，构图干净居中`,
      ANTI_UI_RULE,
    ]
      .filter(Boolean)
      .join('；');

    try {
      const res = await api.aiGenerate({
        taskId: task.id,
        modelId,
        modelVersion: modelVersion || undefined,
        prompt,
        styleTag: spec.badge,
        referenceImageUrl: referenceImageUrl || task.artifactImage,
        styleRefImageUrl: styleRefImageUrl || '',
        fallbackImage: task.artifactImage,
      });

      if (res.executionMode === 'live_error' || !res.variant?.image) {
        const errText = res.errorMessage || res.notice || '云端生图失败或超时';
        setSlots((prev) => ({
          ...prev,
          [spec.slot]: { ...prev[spec.slot], loading: false, error: errText },
        }));
        return null;
      }

      const labeledVariant: ConceptVariant = {
        ...res.variant,
        title: `${spec.badge} · ${task.title.slice(0, 10)}`,
        styleTag: spec.badge,
        notes: `${spec.subtitle}｜${spec.audience}${res.referenceConditioned ? ' · 像素锚定文物原图' : ''}`,
      };
      setSlots((prev) => ({
        ...prev,
        [spec.slot]: {
          slot: spec.slot,
          loading: false,
          variant: labeledVariant,
          referenceConditioned: res.referenceConditioned,
        },
      }));
      return labeledVariant;
    } catch (err) {
      const errText = err instanceof Error ? err.message : '生图请求异常';
      setSlots((prev) => ({
        ...prev,
        [spec.slot]: { ...prev[spec.slot], loading: false, error: errText },
      }));
      return null;
    }
  };

  const generateAllThree = async (overrideTheme?: string) => {
    if (reviewOnlyMode) {
      onNotify('当前为审阅防误改模式，如需重新生图请先点顶部「切换编辑」');
      return;
    }
    const specs =
      overrideTheme !== undefined ? buildDefaultDirections(task, overrideTheme) : directions;
    if (overrideTheme !== undefined) setDirections(specs);

    onNotify('正在以文物原图像素为基准，依次错峰生成 A → B → C 三个差异化文创方案（避免触发上游频控）...');
    const okVariants: ConceptVariant[] = [];
    for (let i = 0; i < specs.length; i++) {
      const sp = specs[i];
      const v = await generateSingleSlot(sp, overrideTheme);
      if (v) {
        okVariants.push(v);
        onSaveVariantsToTask([v]);
      }
      if (i < specs.length - 1) {
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
    if (okVariants.length > 0) {
      onAiCallCompleted?.();
      onNotify(`A / B / C 多方案生成完成（成功 ${okVariants.length}/3），可直接同屏比选并一键锁定主基准`);
    } else {
      onNotify('本轮触发上游频控或超时，请稍等 20~30 秒后点击卡片上的「重试此方案」');
    }
  };

  // Auto-trigger parallel generation when launched directly from chat / toolbar with a fresh nonce
  const lastRunNonceRef = React.useRef<number>(0);
  useEffect(() => {
    if (autoRunNonce > 0 && autoRunNonce !== lastRunNonceRef.current) {
      lastRunNonceRef.current = autoRunNonce;
      void generateAllThree(customTheme || undefined);
    }
  }, [autoRunNonce]);

  const anyLoading = slots.A.loading || slots.B.loading || slots.C.loading;

  return (
    <div className="space-y-4">
      {/* Top Studio Control Header */}
      <div className="bg-white rounded-2xl border border-black/[0.08] p-4 space-y-3 shadow-[0_2px_10px_rgba(0,0,0,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {referenceImageUrl && (
              <button
                type="button"
                onClick={() => onOpenLightbox(referenceImageUrl, `基准文物原图 · ${task.artifactName}`)}
                className="relative w-12 h-12 rounded-xl overflow-hidden border border-black/[0.1] shrink-0 group cursor-pointer"
                title="点击放大查看文物原图"
              >
                <img
                  src={referenceImageUrl}
                  alt={task.artifactName}
                  className="w-full h-full object-cover"
                />
                <span className="absolute inset-x-0 bottom-0 bg-black/60 text-white text-[9px] text-center py-0.5">
                  原图基准
                </span>
              </button>
            )}
            <div className="min-w-0">
              <div className="text-[14px] font-semibold text-[#171717] flex items-center gap-2">
                <span>A / B / C 多方案同屏比稿</span>
                <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-[#E9F3F1] text-[#135B56]">
                  像素锚定「{task.artifactName}」
                </span>
              </div>
              <p className="text-[11.5px] text-[#6B7280] mt-0.5">
                并行生成「典藏复刻 / 新中式雅致 / 当代轻奢」三个方向，选定后一键锁定为主基准并进入三视图/拆分图/包装深化
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setEditingPrompts((v) => !v)}
              className="px-3 py-1.5 rounded-xl border border-black/[0.1] bg-white hover:bg-[#F7F7F8] text-[12px] text-[#374151] font-medium cursor-pointer whitespace-nowrap"
            >
              {editingPrompts ? '收起方向微调' : '自定义 3 个方向'}
            </button>
            {!reviewOnlyMode && (
              <button
                type="button"
                disabled={anyLoading}
                onClick={() => void generateAllThree()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#135B56] hover:bg-[#0B4A47] text-white text-[12px] font-medium cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {anyLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {anyLoading ? '正在并行生成 3 方案...' : '一键并行生成 A/B/C'}
              </button>
            )}
          </div>
        </div>

        {/* Optional Quick Theme Input (e.g. "分别按 粉青 / 天青 / 鎏金黑 配色") */}
        {!reviewOnlyMode && (
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={themeInput}
              onChange={(e) => setThemeInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !anyLoading) {
                  e.preventDefault();
                  void generateAllThree(themeInput);
                }
              }}
              placeholder="可选：补充整体比稿方向（如「做矮胖器型」「偏年轻国潮」「适合轻巧伴手礼」），按 Enter 并行出 3 稿..."
              className="flex-1 text-[12px] px-3 py-1.5 rounded-xl bg-[#F7F7F8] border border-black/[0.08] outline-none focus:bg-white focus:border-[#135B56]/45"
            />
          </div>
        )}

        {/* Collapsible Individual A/B/C Direction Prompt Editors */}
        {editingPrompts && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-2 border-t border-black/[0.06]">
            {directions.map((dir, idx) => (
              <div key={dir.slot} className="space-y-1">
                <div className="text-[11px] font-semibold text-[#374151]">{dir.badge}</div>
                <textarea
                  rows={3}
                  value={dir.directionPrompt}
                  onChange={(e) =>
                    setDirections((prev) =>
                      prev.map((d, i) => (i === idx ? { ...d, directionPrompt: e.target.value } : d))
                    )
                  }
                  className="w-full text-[11px] px-2.5 py-1.5 rounded-xl bg-[#FAFAFB] border border-black/[0.09] outline-none focus:bg-white focus:border-[#135B56] resize-none leading-relaxed"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3-Column Side-by-Side Studio Comparison Board */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {directions.map((dir) => {
          const st = slots[dir.slot];
          const variant = st.variant;
          const isLockedMaster = Boolean(variant && lockedMasterUrl === variant.image);
          const isComparing = compareSlot === dir.slot;

          return (
            <div
              key={dir.slot}
              className={`bg-white rounded-2xl border overflow-hidden flex flex-col transition-all ${
                isLockedMaster
                  ? 'border-[#135B56] ring-2 ring-[#135B56]/20 shadow-[0_8px_24px_rgba(19,91,86,0.12)]'
                  : 'border-black/[0.08] shadow-[0_2px_10px_rgba(0,0,0,0.04)]'
              }`}
            >
              {/* Card Header */}
              <div className="px-3.5 py-2.5 border-b border-black/[0.06] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${dir.accentBg} ${dir.accentText}`}
                    >
                      {dir.badge}
                    </span>
                    {isLockedMaster && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-[#135B56] text-white text-[10px] font-medium">
                        <Check className="w-2.5 h-2.5" />
                        主基准
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#6B7280] mt-1 truncate">{dir.subtitle}</div>
                </div>
                {!reviewOnlyMode && (
                  <button
                    type="button"
                    disabled={st.loading}
                    title={`仅重新生成 ${dir.badge}`}
                    onClick={async () => {
                      const v = await generateSingleSlot(dir);
                      if (v) {
                        onSaveVariantsToTask([v]);
                        onAiCallCompleted?.();
                        onNotify(`已单独重新生成「${dir.badge}」`);
                      }
                    }}
                    className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#135B56] hover:bg-[#E9F3F1]/70 transition-colors cursor-pointer disabled:opacity-40 shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${st.loading ? 'animate-spin' : ''}`} />
                  </button>
                )}
              </div>

              {/* Image Preview Stage */}
              <div className="relative aspect-square bg-[#F5F5F6] overflow-hidden group">
                {st.loading ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-6 text-center">
                    <Loader2 className="w-6 h-6 animate-spin text-[#135B56]" />
                    <div className="text-[12px] font-medium text-[#171717]">
                      正在锚定文物原图生成 {dir.badge}...
                    </div>
                    <div className="text-[11px] text-[#9CA3AF] leading-relaxed">
                      保持「{task.artifactName}」造型与纹样一致性，通常需 25~45 秒
                    </div>
                  </div>
                ) : st.error ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-5 text-center">
                    <div className="text-[12px] font-medium text-[#B91C1C]">本方案生成未成功</div>
                    <div className="text-[11px] text-[#6B7280] line-clamp-3">{st.error}</div>
                    {!reviewOnlyMode && (
                      <button
                        type="button"
                        onClick={() => void generateSingleSlot(dir)}
                        className="px-3 py-1 rounded-lg bg-[#171717] text-white text-[11.5px] font-medium cursor-pointer"
                      >
                        重试此方案
                      </button>
                    )}
                  </div>
                ) : variant?.image ? (
                  <>
                    {isComparing && referenceImageUrl ? (
                      <div className="relative w-full h-full select-none">
                        <img
                          src={variant.image}
                          alt={dir.badge}
                          className="w-full h-full object-cover"
                        />
                        <div
                          className="absolute inset-0 overflow-hidden"
                          style={{ clipPath: `inset(0 ${100 - compareSplit}% 0 0)` }}
                        >
                          <img
                            src={referenceImageUrl}
                            alt="文物原图"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div
                          className="absolute inset-y-0 w-0.5 bg-white shadow"
                          style={{ left: `${compareSplit}%` }}
                        />
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={compareSplit}
                          onChange={(e) => setCompareSplit(Number(e.target.value))}
                          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
                        />
                        <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-black/60 text-white text-[10px]">
                          左：文物原图
                        </span>
                        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/60 text-white text-[10px]">
                          右：{dir.slot} 方案
                        </span>
                      </div>
                    ) : (
                      <img
                        src={variant.image}
                        alt={dir.badge}
                        onClick={() => onOpenLightbox(variant.image, `${dir.badge} · ${task.title}`)}
                        className="w-full h-full object-cover cursor-zoom-in transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    )}

                    {/* Floating Quick Hover Controls */}
                    <div className="absolute top-2.5 right-2.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      {referenceImageUrl && (
                        <button
                          type="button"
                          onClick={() => setCompareSlot(isComparing ? null : dir.slot)}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-medium backdrop-blur-md cursor-pointer ${
                            isComparing
                              ? 'bg-[#171717] text-white'
                              : 'bg-white/90 text-[#171717] hover:bg-white shadow-sm'
                          }`}
                        >
                          <Columns2 className="w-3 h-3" />
                          {isComparing ? '退出对照' : '对照原图'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenLightbox(variant.image, `${dir.badge} · ${task.title}`)}
                        className="p-1.5 rounded-lg bg-white/90 hover:bg-white text-[#171717] shadow-sm cursor-pointer"
                        title="全屏放大查看细节"
                      >
                        <Maximize2 className="w-3 h-3" />
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center">
                    <Sparkles className="w-5 h-5 text-[#9CA3AF]" />
                    <div className="text-[12px] text-[#6B7280]">尚未生成 {dir.badge}</div>
                    {!reviewOnlyMode && (
                      <button
                        type="button"
                        onClick={async () => {
                          const v = await generateSingleSlot(dir);
                          if (v) {
                            onSaveVariantsToTask([v]);
                            onAiCallCompleted?.();
                          }
                        }}
                        className="px-3 py-1 rounded-lg bg-white border border-black/[0.12] hover:border-[#135B56] hover:text-[#135B56] text-[11.5px] font-medium text-[#374151] cursor-pointer"
                      >
                        生成此方案
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Card Footer Actions */}
              <div className="p-3 border-t border-black/[0.06] space-y-2 mt-auto">
                <div className="text-[11px] text-[#6B7280] flex items-center justify-between gap-2">
                  <span className="truncate">客群：{dir.audience}</span>
                  {st.referenceConditioned && (
                    <span className="text-[10px] text-[#135B56] shrink-0">✓ 像素锚定</span>
                  )}
                </div>

                {variant?.image && !st.error && !st.loading && (
                  <div className="flex items-center gap-1.5">
                    {reviewOnlyMode ? (
                      <button
                        type="button"
                        onClick={() =>
                          onSupervisorRecommend?.(
                            dir.slot,
                            dir.badge,
                            `主管比稿选定「${dir.badge}（${dir.subtitle}）」作为主推方向，请按此方案锁定主基准并继续深化三视图与包装。`
                          )
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-[11.5px] font-medium cursor-pointer whitespace-nowrap"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        主管选定此方案并留言
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectMaster(variant)}
                        className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-[11.5px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                          isLockedMaster
                            ? 'bg-[#E9F3F1] text-[#135B56] hover:bg-[#DCECE9]'
                            : 'bg-[#171717] hover:bg-[#333333] text-white'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {isLockedMaster ? '已锁为主基准 · 去深化' : '选定为主基准并深化'}
                      </button>
                    )}
                    <button
                      type="button"
                      title="沉淀此方案至团队知识库"
                      onClick={() => onArchiveVariant(variant)}
                      className="p-2 rounded-xl border border-black/[0.1] hover:border-[#135B56]/40 hover:text-[#135B56] text-[#6B7280] cursor-pointer shrink-0"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
