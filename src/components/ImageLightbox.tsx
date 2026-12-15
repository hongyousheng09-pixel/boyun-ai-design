import React, { useEffect, useRef, useState } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw, Download, Move } from 'lucide-react';

interface ImageLightboxProps {
  src: string;
  title?: string;
  subtitle?: string;
  onClose: () => void;
}

export const ImageLightbox: React.FC<ImageLightboxProps> = ({
  src,
  title,
  subtitle,
  onClose,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const [dragging, setDragging] = useState(false);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origTx: number;
    origTy: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const clampPan = (nextTx: number, nextTy: number, nextScale: number) => {
    const el = stageRef.current;
    if (!el || nextScale <= 1) return { x: 0, y: 0 };
    const maxX = (el.clientWidth * (nextScale - 1)) / 2;
    const maxY = (el.clientHeight * (nextScale - 1)) / 2;
    return {
      x: Math.max(-maxX, Math.min(maxX, nextTx)),
      y: Math.max(-maxY, Math.min(maxY, nextTy)),
    };
  };

  const zoomAtPoint = (nextScale: number, clientX?: number, clientY?: number) => {
    const clampedScale = Math.max(1, Math.min(4.5, Number(nextScale.toFixed(2))));
    if (clampedScale === 1) {
      setScale(1);
      setTx(0);
      setTy(0);
      return;
    }
    const el = stageRef.current;
    if (!el || clientX === undefined || clientY === undefined) {
      const c = clampPan(tx * (clampedScale / scale), ty * (clampedScale / scale), clampedScale);
      setScale(clampedScale);
      setTx(c.x);
      setTy(c.y);
      return;
    }
    const rect = el.getBoundingClientRect();
    const cx = clientX - (rect.left + rect.width / 2);
    const cy = clientY - (rect.top + rect.height / 2);
    const ratio = clampedScale / scale;
    const c = clampPan(cx - (cx - tx) * ratio, cy - (cy - ty) * ratio, clampedScale);
    setScale(clampedScale);
    setTx(c.x);
    setTy(c.y);
  };

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = src;
    a.download = `${(title || '原图').replace(/\s+/g, '_')}.png`;
    a.click();
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/86 backdrop-blur-sm flex flex-col select-none"
      onClick={onClose}
    >
      {/* Top Bar */}
      <div
        className="h-14 px-6 flex items-center justify-between text-white shrink-0 border-b border-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <div className="text-sm font-medium truncate">{title || '原图预览'}</div>
          {subtitle && <div className="text-[11px] text-white/60 truncate">{subtitle}</div>}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            title="缩小"
            disabled={scale <= 1}
            onClick={() => zoomAtPoint(scale - 0.5)}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white cursor-pointer transition-colors"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono px-2 min-w-[52px] text-center text-white/90">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            title="放大"
            disabled={scale >= 4.5}
            onClick={() => zoomAtPoint(scale + 0.5)}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-35 text-white cursor-pointer transition-colors"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="重置 100%"
            onClick={() => zoomAtPoint(1)}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            title="下载原图"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 ml-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-medium text-white cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            下载原图
          </button>
          <button
            type="button"
            title="关闭 (Esc)"
            onClick={onClose}
            className="p-2 ml-1 rounded-lg bg-white/10 hover:bg-white/25 text-white cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Click-to-Zoom & Drag-to-Pan Stage */}
      <div
        ref={stageRef}
        onWheel={(e) => {
          e.preventDefault();
          e.stopPropagation();
          zoomAtPoint(scale * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX, e.clientY);
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            origTx: tx,
            origTy: ty,
            moved: false,
          };
          if (scale > 1) setDragging(true);
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d) return;
          const dx = e.clientX - d.startX;
          const dy = e.clientY - d.startY;
          if (Math.hypot(dx, dy) > 4) d.moved = true;
          if (scale > 1 && d.moved) {
            const c = clampPan(d.origTx + dx, d.origTy + dy, scale);
            setTx(c.x);
            setTy(c.y);
          }
        }}
        onPointerUp={(e) => {
          const d = dragRef.current;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
          setDragging(false);
          dragRef.current = null;
          if (d && !d.moved) {
            if (scale <= 1.05) {
              zoomAtPoint(2.2, e.clientX, e.clientY);
            } else if (scale < 3.2) {
              zoomAtPoint(3.4, e.clientX, e.clientY);
            } else {
              zoomAtPoint(1);
            }
          }
        }}
        onClick={(e) => e.stopPropagation()}
        className={`relative flex-1 overflow-hidden flex items-center justify-center p-6 touch-none ${
          scale > 1 ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
        }`}
      >
        <img
          src={src}
          alt={title || '原图预览'}
          draggable={false}
          style={{
            transform: `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`,
            transition: dragging ? 'none' : 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
            transformOrigin: 'center center',
          }}
          className="max-w-[90vw] max-h-[82vh] object-contain rounded-xl shadow-2xl pointer-events-none"
        />
        <div className="absolute bottom-5 left-1/2 -translate-x-1/2 pointer-events-none inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md text-[11px] text-white/80">
          {scale > 1 ? (
            <>
              <Move className="w-3 h-3 text-[#DFC082]" /> 按住拖动查看细节 · 滚轮缩放 · Esc 关闭
            </>
          ) : (
            <>
              <ZoomIn className="w-3 h-3 text-[#DFC082]" /> 点击任意处聚焦放大 · 支持滚轮无级缩放 · Esc 关闭
            </>
          )}
        </div>
      </div>
    </div>
  );
};
