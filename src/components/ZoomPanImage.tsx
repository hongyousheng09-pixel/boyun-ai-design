import React, { useEffect, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Move } from 'lucide-react';

interface ZoomPanImageProps {
  src: string;
  alt: string;
  maxHeightClass?: string;
  objectFit?: 'contain' | 'cover';
  externalZoomTrigger?: number; // increment or toggle from outside if needed
  onScaleChange?: (scale: number) => void;
}

export const ZoomPanImage: React.FC<ZoomPanImageProps> = ({
  src,
  alt,
  maxHeightClass = 'h-[480px]',
  objectFit = 'contain',
  onScaleChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const [dragging, setDragging] = useState(false);

  const dragStartRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origTx: number;
    origTy: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    setScale(1);
    setTx(0);
    setTy(0);
  }, [src]);

  useEffect(() => {
    onScaleChange?.(scale);
  }, [scale, onScaleChange]);

  const clampPan = (nextTx: number, nextTy: number, nextScale: number) => {
    const el = containerRef.current;
    if (!el || nextScale <= 1) return { x: 0, y: 0 };
    const maxX = (el.clientWidth * (nextScale - 1)) / 2;
    const maxY = (el.clientHeight * (nextScale - 1)) / 2;
    return {
      x: Math.max(-maxX, Math.min(maxX, nextTx)),
      y: Math.max(-maxY, Math.min(maxY, nextTy)),
    };
  };

  /** Zoom centered on a specific viewport point (clientX, clientY) */
  const zoomAtPoint = (nextScale: number, clientX?: number, clientY?: number) => {
    const clampedScale = Math.max(1, Math.min(4.5, Number(nextScale.toFixed(2))));
    if (clampedScale === 1) {
      setScale(1);
      setTx(0);
      setTy(0);
      return;
    }
    const el = containerRef.current;
    if (!el || clientX === undefined || clientY === undefined) {
      const clamped = clampPan(tx * (clampedScale / scale), ty * (clampedScale / scale), clampedScale);
      setScale(clampedScale);
      setTx(clamped.x);
      setTy(clamped.y);
      return;
    }
    const rect = el.getBoundingClientRect();
    // Offset of cursor relative to container center
    const cx = clientX - (rect.left + rect.width / 2);
    const cy = clientY - (rect.top + rect.height / 2);

    // Keep the exact image pixel under (cx, cy) stationary!
    const ratio = clampedScale / scale;
    const rawTx = cx - (cx - tx) * ratio;
    const rawTy = cy - (cy - ty) * ratio;
    const clamped = clampPan(rawTx, rawTy, clampedScale);
    setScale(clampedScale);
    setTx(clamped.x);
    setTy(clamped.y);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
    zoomAtPoint(scale * factor, e.clientX, e.clientY);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origTx: tx,
      origTy: ty,
      moved: false,
    };
    if (scale > 1) setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStartRef.current;
    if (!ds) return;
    const dx = e.clientX - ds.startX;
    const dy = e.clientY - ds.startY;
    if (Math.hypot(dx, dy) > 4) {
      ds.moved = true;
    }
    if (scale > 1 && ds.moved) {
      const clamped = clampPan(ds.origTx + dx, ds.origTy + dy, scale);
      setTx(clamped.x);
      setTy(clamped.y);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const ds = dragStartRef.current;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
    dragStartRef.current = null;

    // Pure click (not a drag): zoom in at clicked point, or reset if already zoomed
    if (ds && !ds.moved) {
      if (scale <= 1.05) {
        zoomAtPoint(2.2, e.clientX, e.clientY);
      } else if (scale < 3.2) {
        zoomAtPoint(3.4, e.clientX, e.clientY);
      } else {
        zoomAtPoint(1);
      }
    }
  };

  return (
    <div className="relative select-none">
      {/* Floating Zoom & Pan Control Pill */}
      <div className="absolute top-3 right-3 z-20 inline-flex items-center gap-1 bg-white/92 backdrop-blur-md px-2 py-1 rounded-xl border border-[#1C1917]/[0.08] shadow-[0_4px_14px_rgba(28,25,23,0.1)] text-[11px]">
        <button
          type="button"
          title="缩小"
          disabled={scale <= 1}
          onClick={(e) => {
            e.stopPropagation();
            zoomAtPoint(scale - 0.6);
          }}
          className="p-1 rounded-lg text-[#5C5954] hover:text-[#1A1816] hover:bg-[#F2EFE8] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <span className="font-mono font-semibold text-[#135B56] w-11 text-center">
          {Math.round(scale * 100)}%
        </span>
        <button
          type="button"
          title="放大"
          disabled={scale >= 4.5}
          onClick={(e) => {
            e.stopPropagation();
            zoomAtPoint(scale + 0.6);
          }}
          className="p-1 rounded-lg text-[#5C5954] hover:text-[#1A1816] hover:bg-[#F2EFE8] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        {scale > 1 && (
          <button
            type="button"
            title="还原 100%"
            onClick={(e) => {
              e.stopPropagation();
              zoomAtPoint(1);
            }}
            className="inline-flex items-center gap-0.5 pl-1.5 pr-1 py-0.5 ml-0.5 border-l border-[#1C1917]/[0.08] text-[#5C5954] hover:text-[#135B56] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" /> 还原
          </button>
        )}
      </div>

      {/* Subtle Interaction Hint */}
      <div className="absolute bottom-3 left-3 z-20 pointer-events-none inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1A1816]/60 backdrop-blur-md text-[10.5px] text-white/90">
        {scale > 1 ? (
          <>
            <Move className="w-3 h-3 text-[#DFC082]" /> 按住拖动查看细节 · 滚轮缩放 · 点击继续放大/还原
          </>
        ) : (
          <>
            <ZoomIn className="w-3 h-3 text-[#DFC082]" /> 点击图片任意位置即可局部聚焦放大 · 支持滚轮缩放
          </>
        )}
      </div>

      {/* Interactive Zoom/Pan Viewport */}
      <div
        ref={containerRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          setDragging(false);
          dragStartRef.current = null;
        }}
        className={`relative w-full ${maxHeightClass} rounded-xl overflow-hidden bg-[#FAF8F4] touch-none flex items-center justify-center ${
          scale > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
        }`}
      >
        <img
          src={src}
          alt={alt}
          draggable={false}
          style={{
            transform: `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`,
            transition: dragging ? 'none' : 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
            transformOrigin: 'center center',
          }}
          className={`w-full h-full ${objectFit === 'cover' ? 'object-cover' : 'object-contain'} pointer-events-none select-none`}
        />
      </div>
    </div>
  );
};
