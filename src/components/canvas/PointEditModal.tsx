import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Loader2, Move, RotateCcw, Sparkles, Target, X, ZoomIn, ZoomOut } from 'lucide-react';
import { api } from '../../api';
import type { ModelId } from '../../types';

interface DetectedPart {
  id: string;
  name: string;
  kind: 'object' | 'detail';
  box: { x: number; y: number; w: number; h: number };
}

export interface PointEditSubmitPayload {
  prompt: string;
  keepPrompt?: string;
  regionLabel: string;
  title: string;
  rawInstruction: string;
}

interface PointEditModalProps {
  taskId: string;
  sourceImageUrl: string;
  sourceTitle: string;
  modelId: ModelId;
  modelVersion?: string;
  initialInstruction?: string;
  onSubmitEdit: (payload: PointEditSubmitPayload) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
  onAiCallCompleted?: () => void;
}

const CACHE_KEY = 'boyun_detected_parts_cache';

function loadCachedParts(url: string): DetectedPart[] {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) || {};
    return Array.isArray(map[url]) ? map[url] : [];
  } catch {
    return [];
  }
}

function saveCachedParts(url: string, parts: DetectedPart[]) {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    const map = raw ? JSON.parse(raw) || {} : {};
    map[url] = parts;
    const keys = Object.keys(map);
    if (keys.length > 40) delete map[keys[0]];
    localStorage.setItem(CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export const PointEditModal: React.FC<PointEditModalProps> = ({
  taskId,
  sourceImageUrl,
  sourceTitle,
  modelId,
  modelVersion,
  initialInstruction = '',
  onSubmitEdit,
  onClose,
  onNotify,
  onAiCallCompleted,
}) => {
  const [parts, setParts] = useState<DetectedPart[]>(() => loadCachedParts(sourceImageUrl));
  const [selectedPart, setSelectedPart] = useState<DetectedPart | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [clickProbe, setClickProbe] = useState<{ x: number; y: number } | null>(null);
  const [instruction, setInstruction] = useState(initialInstruction);
  const [keepText, setKeepText] = useState('');

  // Smooth zoom (50% - 450%) & drag-to-pan so designers can inspect tiny patterns and click accurately
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    moved: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef(false);

  const clampZoom = (z: number) => Math.max(0.5, Math.min(4.5, Number(z.toFixed(2))));

  const zoomAtPoint = (nextZoomRaw: number, clientX?: number, clientY?: number) => {
    const nextZoom = clampZoom(nextZoomRaw);
    if (nextZoom <= 1.01 && nextZoom >= 0.99) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }
    const stage = stageRef.current;
    if (!stage || clientX === undefined || clientY === undefined) {
      setZoom(nextZoom);
      if (nextZoom <= 1) setPan({ x: 0, y: 0 });
      return;
    }
    const rect = stage.getBoundingClientRect();
    const cx = clientX - (rect.left + rect.width / 2);
    const cy = clientY - (rect.top + rect.height / 2);
    const ratio = nextZoom / zoom;
    setZoom(nextZoom);
    if (nextZoom <= 1) {
      setPan({ x: 0, y: 0 });
    } else {
      setPan((prev) => ({
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      }));
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoom((z) => clampZoom(z + 0.35));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom((z) => {
          const nz = clampZoom(z - 0.35);
          if (nz <= 1) setPan({ x: 0, y: 0 });
          return nz;
        });
      } else if (e.key === '0') {
        e.preventDefault();
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleImageClick = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (detecting) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));

    // Check cached parts first (0 API calls!)
    if (parts.length > 0) {
      const hits = parts
        .filter((p) => xPct >= p.box.x - 1.5 && xPct <= p.box.x + p.box.w + 1.5 && yPct >= p.box.y - 1.5 && yPct <= p.box.y + p.box.h + 1.5)
        .sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h);
      if (hits.length > 0) {
        setSelectedPart(hits[0]);
        return;
      }
    }

    setClickProbe({ x: xPct, y: yPct });
    setDetecting(true);
    try {
      const res = await api.aiDetectParts({
        taskId,
        imageUrl: sourceImageUrl,
        clickPoint: { x: Math.round(xPct * 10), y: Math.round(yPct * 10) },
        modelId,
        modelVersion,
      });
      onAiCallCompleted?.();
      if (res.parts?.length) {
        setParts(res.parts);
        saveCachedParts(sourceImageUrl, res.parts);
        const picked = res.clickedPart || res.parts[0];
        setSelectedPart(picked);
        onNotify(`已自动识别并选中「${picked.name}」（全图共 ${res.parts.length} 个独立器物，已缓存免重复识别）`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? `识别失败：${err.message}` : '识别失败');
    } finally {
      setDetecting(false);
      setClickProbe(null);
    }
  };

  const handleRunEdit = () => {
    const clean = instruction.trim();
    if (!clean) return;
    const regionLabel = selectedPart?.name || '画面指定主体';
    const boxHint = selectedPart
      ? `（位于画面水平 ${Math.round(selectedPart.box.x)}%~${Math.round(selectedPart.box.x + selectedPart.box.w)}%、垂直 ${Math.round(selectedPart.box.y)}%~${Math.round(selectedPart.box.y + selectedPart.box.h)}%）`
      : '';
    const prompt =
      `【重点局部精修指令】请对画面中的「${regionLabel}」${boxHint}进行清晰、直观的视觉改造：${clean}。` +
      `务必让「${regionLabel}」的材质、色彩或器型样式发生明确可见的变化，与原图形成清晰区别，且光影透视自然融入场景。` +
      `${keepText.trim() ? `必须保留不变：${keepText.trim()}。` : '未选中的其余器物与桌面背景构图保持基本一致。'}` +
      `严格禁止出现任何文字、标签或水印。`;

    // Non-blocking handoff: immediately close modal and spawn a live draggable loading card on the canvas!
    onSubmitEdit({
      prompt,
      keepPrompt: keepText.trim() || undefined,
      regionLabel,
      title: `${sourceTitle.slice(0, 12)} · 改「${regionLabel}」`,
      rawInstruction: clean,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[920px] max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-black/10 overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-12 px-4 border-b border-black/[0.07] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[#2563EB]/10 text-[#1D4ED8] text-xs font-semibold shrink-0">
              <Target className="w-3.5 h-3.5" />
              指哪改哪 · AI 自动识物局部精修
            </span>
            <span className="text-xs text-[#6B7280] truncate hidden sm:inline">
              滚轮缩放细节 · 拖拽平移 · 单击选中器物
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <div className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded-lg bg-[#F4F3EF] border border-black/[0.08]">
              <button
                type="button"
                title="缩小 (-)"
                disabled={zoom <= 0.5}
                onClick={() => zoomAtPoint(zoom - 0.35)}
                className="w-6 h-6 rounded hover:bg-white flex items-center justify-center text-[#545956] disabled:opacity-35 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="重置 100% (0)"
                onClick={() => zoomAtPoint(1)}
                className="px-1.5 h-6 rounded hover:bg-white text-[11px] font-mono font-semibold text-[#1A1D1C] min-w-[44px] cursor-pointer"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                title="放大 (+)"
                disabled={zoom >= 4.5}
                onClick={() => zoomAtPoint(zoom + 0.35)}
                className="w-6 h-6 rounded hover:bg-white flex items-center justify-center text-[#545956] disabled:opacity-35 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
                <button
                  type="button"
                  title="复位居中"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="w-6 h-6 rounded hover:bg-white flex items-center justify-center text-[#135B56] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-lg hover:bg-black/5 flex items-center justify-center text-[#6B7280] cursor-pointer ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Detected part pills */}
        {parts.length > 0 && (
          <div className="px-4 py-2 bg-[#EFF6FF]/75 border-b border-[#2563EB]/15 flex items-center gap-1.5 overflow-x-auto">
            <span className="text-[11px] font-medium text-[#1D4ED8] shrink-0">已识别部位（点击切换）：</span>
            {parts.map((p) => {
              const active = selectedPart?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPart(p)}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium cursor-pointer shrink-0 transition-all ${
                    active ? 'bg-[#2563EB] text-white shadow-xs' : 'bg-white text-[#1D4ED8] border border-[#2563EB]/25 hover:bg-[#DBEAFE]'
                  }`}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
        )}

        {/* Interactive Zoomable & Pannable Image Stage */}
        <div
          ref={stageRef}
          onWheel={(e) => {
            e.preventDefault();
            e.stopPropagation();
            zoomAtPoint(zoom * (e.deltaY < 0 ? 1.18 : 1 / 1.18), e.clientX, e.clientY);
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 && e.button !== 1) return;
            dragRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              origPanX: pan.x,
              origPanY: pan.y,
              moved: false,
            };
          }}
          onPointerMove={(e) => {
            const d = dragRef.current;
            if (!d) return;
            const dx = e.clientX - d.startX;
            const dy = e.clientY - d.startY;
            if (!d.moved && Math.hypot(dx, dy) >= 5) {
              d.moved = true;
              setIsPanning(true);
            }
            if (d.moved) {
              setPan({ x: d.origPanX + dx, y: d.origPanY + dy });
            }
          }}
          onPointerUp={() => {
            if (dragRef.current?.moved) {
              suppressNextClickRef.current = true;
              setTimeout(() => {
                suppressNextClickRef.current = false;
              }, 80);
            }
            dragRef.current = null;
            setIsPanning(false);
          }}
          onPointerLeave={() => {
            dragRef.current = null;
            setIsPanning(false);
          }}
          className={`relative flex-1 min-h-0 bg-[#ECEAE4] flex items-center justify-center p-5 overflow-hidden select-none ${
            isPanning ? 'cursor-grabbing' : ''
          }`}
        >
          <div
            onClick={(e) => void handleImageClick(e)}
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
            className={`relative inline-block max-h-[54vh] select-none rounded-xl overflow-hidden shadow-lg ring-1 ring-black/10 transition-transform duration-75 ${
              isPanning ? 'cursor-grabbing' : 'cursor-crosshair'
            }`}
          >
            <img
              src={sourceImageUrl}
              alt={sourceTitle}
              draggable={false}
              className="max-h-[54vh] max-w-full w-auto h-auto block"
            />
            {parts.map((p) => {
              const isSel = selectedPart?.id === p.id;
              return (
                <div
                  key={p.id}
                  onClick={(e) => {
                    if (suppressNextClickRef.current) return;
                    e.stopPropagation();
                    setSelectedPart(p);
                  }}
                  style={{
                    left: `${p.box.x}%`,
                    top: `${p.box.y}%`,
                    width: `${p.box.w}%`,
                    height: `${p.box.h}%`,
                  }}
                  className={`absolute rounded-lg transition-all cursor-pointer ${
                    isSel
                      ? 'border-2 border-[#2563EB] bg-[#2563EB]/12 shadow-[0_0_0_2px_rgba(255,255,255,0.85)]'
                      : 'border border-dashed border-[#2563EB]/45 hover:border-[#2563EB] hover:bg-[#2563EB]/8'
                  }`}
                >
                  <span
                    className={`absolute -top-5 left-0 px-1.5 py-0.5 rounded text-[10px] font-medium whitespace-nowrap ${
                      isSel ? 'bg-[#2563EB] text-white' : 'bg-white/90 text-[#1D4ED8] border border-[#2563EB]/30'
                    }`}
                  >
                    {p.name}
                  </span>
                </div>
              );
            })}

            {detecting && clickProbe && (
              <div
                style={{ left: `${clickProbe.x}%`, top: `${clickProbe.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 px-3 py-1.5 rounded-full bg-black/80 text-white text-xs flex items-center gap-1.5 shadow-lg pointer-events-none"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                AI 正在识别你点击的物体...
              </div>
            )}
          </div>

          {zoom > 1.05 && (
            <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-black/65 text-white text-[11px] flex items-center gap-1.5 pointer-events-none backdrop-blur-xs">
              <Move className="w-3 h-3" />
              拖动画面可平移 · 滚轮缩放 ({Math.round(zoom * 100)}%)
            </div>
          )}
        </div>

        {/* Bottom Instruction Composer */}
        <div className="p-4 bg-white border-t border-black/[0.08] space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="px-2 py-0.5 rounded-md bg-[#EFF6FF] text-[#1D4ED8] font-semibold">
              当前目标：{selectedPart ? selectedPart.name : '整图 / 点击上方画面选中具体器物'}
            </span>
            {['改汝窑天青釉', '描金纹样更立体', '材质改古法鎏金', '背景调更干净柔光'].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setInstruction((prev) => (prev ? `${prev}，${chip}` : chip))}
                className="px-2 py-0.5 rounded-full bg-[#F4F4F5] hover:bg-[#E5E7EB] text-[#374151] cursor-pointer"
              >
                + {chip}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleRunEdit();
              }}
              placeholder={
                selectedPart
                  ? `描述把「${selectedPart.name}」怎么改（如：改成古法鎏金青铜 / 换成釉里红花纹）...`
                  : '先点击上方画面选中具体器物，再输入修改要求（如：把主器改成古法鎏金）...'
              }
              className="flex-1 h-10 px-3.5 rounded-xl border border-black/15 text-sm outline-none focus:border-[#2563EB]"
            />
            <input
              type="text"
              value={keepText}
              onChange={(e) => setKeepText(e.target.value)}
              placeholder="保持不变（选填，默认保留其余器物）"
              className="w-[220px] hidden sm:block h-10 px-3 rounded-xl border border-black/10 bg-[#FAF9F6] text-xs outline-none focus:border-[#2563EB]"
            />
            <button
              type="button"
              disabled={!instruction.trim()}
              onClick={handleRunEdit}
              className="h-10 px-4 rounded-xl bg-[#135B56] hover:bg-[#0F4945] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 shrink-0"
            >
              <Sparkles className="w-4 h-4" />
              提交并在画布精修
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
