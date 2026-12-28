import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Columns2,
  Download,
  Eraser,
  FileCode2,
  Layers,
  Loader2,
  PenTool,
  PlusCircle,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  buildLineartMultiplyPsd,
  processLineartForExport,
  type LineartProcessResult,
} from '../../utils/lineartVectorizer';
import { triggerBlobDownload } from '../../utils/zipBuilder';

interface LineartExportModalProps {
  sourceImageUrl: string;
  originalRefUrl?: string;
  sourceTitle: string;
  isLineartSource?: boolean;
  reviewOnlyMode?: boolean;
  onTriggerAiLineart?: () => void;
  onAddCleanLineartToCanvas: (transparentDataUrl: string, title: string) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const LineartExportModal: React.FC<LineartExportModalProps> = ({
  sourceImageUrl,
  originalRefUrl,
  sourceTitle,
  isLineartSource = true,
  reviewOnlyMode = false,
  onTriggerAiLineart,
  onAddCleanLineartToCanvas,
  onClose,
  onNotify,
}) => {
  const [extractMode, setExtractMode] = useState<'auto' | 'ink' | 'edge'>(
    isLineartSource ? 'auto' : 'edge'
  );
  const [threshold, setThreshold] = useState<number>(isLineartSource ? 185 : 195);
  const [speckleSize, setSpeckleSize] = useState<number>(6);
  const [strokeWeight, setStrokeWeight] = useState<-1 | 0 | 1 | 2>(0);
  const [simplify, setSimplify] = useState<number>(1.2);
  const [inkColor, setInkColor] = useState<string>('#141414');
  const [exportResolution, setExportResolution] = useState<0 | 2048 | 3072>(3072);
  const [renderMode, setRenderMode] = useState<'smooth' | 'binary'>('smooth');
  const [exportingSvg, setExportingSvg] = useState<boolean>(false);
  const [previewBg, setPreviewBg] = useState<'checker' | 'white' | 'paper'>('checker');
  const [viewMode, setViewMode] = useState<'png' | 'svg'>('png');
  const [includeRefLayer, setIncludeRefLayer] = useState<boolean>(Boolean(originalRefUrl));

  const [processing, setProcessing] = useState<boolean>(true);
  const [exportingPsd, setExportingPsd] = useState<boolean>(false);
  const [result, setResult] = useState<LineartProcessResult | null>(null);
  const [errorText, setErrorText] = useState<string>('');
  // Local eraser/brush touch-up strokes (normalized 0..1 coordinates so HD export stays crisp)
  const [touchTool, setTouchTool] = useState<'none' | 'erase' | 'draw'>('none');
  const [brushSizePct, setBrushSizePct] = useState<number>(2.2);
  const [strokes, setStrokes] = useState<{ tool: 'erase' | 'draw'; size: number; pts: { x: number; y: number }[] }[]>([]);
  const drawingStrokeRef = useRef<{ tool: 'erase' | 'draw'; size: number; pts: { x: number; y: number }[] } | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  // Before/after split compare with original reference photo
  const [showCompare, setShowCompare] = useState<boolean>(false);
  const [compareSplit, setCompareSplit] = useState<number>(50);

  useEffect(() => {
    let cancelled = false;
    setProcessing(true);
    setErrorText('');
    const timer = window.setTimeout(() => {
      processLineartForExport(sourceImageUrl, {
        threshold,
        speckleSize,
        strokeWeight,
        simplify,
        inkColor,
        maxSize: 1200,
        renderMode,
        skipSvg: viewMode === 'png',
        mode: extractMode,
      })
        .then((res) => {
          if (!cancelled) setResult(res);
        })
        .catch((err) => {
          if (!cancelled) setErrorText(err instanceof Error ? err.message : '线稿处理失败');
        })
        .finally(() => {
          if (!cancelled) setProcessing(false);
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [sourceImageUrl, threshold, speckleSize, strokeWeight, simplify, inkColor, extractMode, renderMode, viewMode]);

  const safeBaseName = (sourceTitle || '文创线稿').replace(/[\\/:*?"<>|]/g, '_').slice(0, 22);

  const bakeStrokesOntoCanvas = (srcCanvas: HTMLCanvasElement, list = strokes): HTMLCanvasElement => {
    const out = document.createElement('canvas');
    out.width = srcCanvas.width;
    out.height = srcCanvas.height;
    const ctx = out.getContext('2d');
    if (!ctx) return srcCanvas;
    ctx.drawImage(srcCanvas, 0, 0);
    for (const s of list) {
      if (s.pts.length === 0) continue;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(1, (s.size / 100) * Math.max(out.width, out.height));
      if (s.tool === 'erase') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = 'rgba(0,0,0,1)';
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = inkColor;
      }
      ctx.beginPath();
      ctx.moveTo(s.pts[0].x * out.width, s.pts[0].y * out.height);
      for (let i = 1; i < s.pts.length; i++) {
        ctx.lineTo(s.pts[i].x * out.width, s.pts[i].y * out.height);
      }
      if (s.pts.length === 1) {
        ctx.lineTo(s.pts[0].x * out.width + 0.1, s.pts[0].y * out.height + 0.1);
      }
      ctx.stroke();
      ctx.restore();
    }
    return out;
  };

  // Repaint interactive preview canvas whenever lineart result or touch-up strokes change
  useEffect(() => {
    if (viewMode !== 'png' || !result?.transparentCanvas || !previewCanvasRef.current) return;
    const baked = bakeStrokesOntoCanvas(result.transparentCanvas);
    const dst = previewCanvasRef.current;
    if (dst.width !== baked.width) dst.width = baked.width;
    if (dst.height !== baked.height) dst.height = baked.height;
    const ctx = dst.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, dst.width, dst.height);
      ctx.drawImage(baked, 0, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, strokes, viewMode, inkColor]);

  const handleDownloadTransparentPng = async () => {
    try {
      const targetPx = exportResolution || 4096;
      const hd = await processLineartForExport(sourceImageUrl, {
        threshold,
        speckleSize,
        strokeWeight,
        simplify,
        inkColor,
        maxSize: targetPx,
        allowUpscale: exportResolution > 0,
        renderMode,
        skipSvg: true,
        mode: extractMode,
      });
      const finalCanvas = strokes.length > 0 ? bakeStrokesOntoCanvas(hd.transparentCanvas) : hd.transparentCanvas;
      const blob = await new Promise<Blob | null>((resolve) =>
        finalCanvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (!blob) throw new Error('PNG 编码失败');
      triggerBlobDownload(blob, `${safeBaseName}_透明底线稿_${hd.width}px.png`);
      onNotify(`已导出高清透明底 PNG（${hd.width}×${hd.height}px），可直接导入 Procreate / Photoshop 铺色精修`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '导出 PNG 失败');
    }
  };

  const handleDownloadMultiplyPsd = async () => {
    setExportingPsd(true);
    try {
      const targetPx = exportResolution || 4096;
      const hd = await processLineartForExport(sourceImageUrl, {
        threshold,
        speckleSize,
        strokeWeight,
        simplify,
        inkColor,
        maxSize: targetPx,
        allowUpscale: exportResolution > 0,
        renderMode,
        skipSvg: true,
        mode: extractMode,
      });
      const finalCanvas = strokes.length > 0 ? bakeStrokesOntoCanvas(hd.transparentCanvas) : hd.transparentCanvas;
      const buf = await buildLineartMultiplyPsd({
        lineartCanvas: finalCanvas,
        originalImageSrc: originalRefUrl,
        includeOriginalRef: includeRefLayer,
        dpi: 300,
      });
      triggerBlobDownload(
        new Blob([buf], { type: 'application/octet-stream' }),
        `${safeBaseName}_正片叠底分层线稿_${hd.width}px.psd`
      );
      onNotify(`已导出 300DPI 分层 PSD（${hd.width}×${hd.height}px · 顶层正片叠底线稿 + 空白铺色层 + 白色底衬）`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '导出分层 PSD 失败');
    } finally {
      setExportingPsd(false);
    }
  };

  const handleDownloadVectorSvg = async () => {
    setExportingSvg(true);
    try {
      // Trace at 2K supersampled resolution with tighter curve fidelity so fine filigree stays razor-sharp
      const hdSvg = await processLineartForExport(sourceImageUrl, {
        threshold,
        speckleSize,
        strokeWeight,
        simplify: Math.min(simplify, 0.85),
        inkColor,
        maxSize: 2048,
        allowUpscale: true,
        renderMode: 'binary',
        skipSvg: false,
        mode: extractMode,
      });
      if (!hdSvg.svgString) throw new Error('未能提取有效矢量路径，请调高去灰底阈值后重试');
      triggerBlobDownload(
        new Blob([hdSvg.svgString], { type: 'image/svg+xml;charset=utf-8' }),
        `${safeBaseName}_高清闭合矢量线稿.svg`
      );
      onNotify(
        `已导出 2K 超采样闭合矢量 SVG（${hdSvg.pathCount} 条路径 / ${hdSvg.anchorCount} 个锚点），可直接拖入 Illustrator 精细制版`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '导出矢量 SVG 失败');
    } finally {
      setExportingSvg(false);
    }
  };

  const bgStyle: React.CSSProperties =
    previewBg === 'checker'
      ? {
          backgroundColor: '#EAE8E2',
          backgroundImage:
            'linear-gradient(45deg, #D8D5CD 25%, transparent 25%), linear-gradient(-45deg, #D8D5CD 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #D8D5CD 75%), linear-gradient(-45deg, transparent 75%, #D8D5CD 75%)',
          backgroundSize: '18px 18px',
          backgroundPosition: '0 0, 0 9px, 9px -9px, -9px 0',
        }
      : previewBg === 'paper'
        ? { backgroundColor: '#F6F1E5' }
        : { backgroundColor: '#FFFFFF' };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[1060px] max-h-[90vh] bg-white rounded-lg shadow-2xl border border-black/10 overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="h-12 px-5 border-b border-black/[0.08] flex items-center justify-between bg-[#F7F8FA] shrink-0">
          <div className="flex items-center gap-2">
            <PenTool className="w-4 h-4 text-[#2563EB]" />
            <span className="text-sm font-bold text-[#1D2129]">线稿去噪精修与生产导出工坊</span>
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#EFF6FF] text-[#2563EB] font-medium">
              PS / Procreate 铺色 + Illustrator 矢量工艺双适配
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-black/5 text-[#4E5969] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Main Split */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1fr_340px]">
          {/* Left Preview Stage */}
          <div className="p-5 bg-[#EFECE6] flex flex-col min-h-0">
            {(result?.detectedPhoto || !isLineartSource) && (
              <div className="mb-3 px-3.5 py-2 rounded-md bg-[#FEF9EC] border border-[#E6C57A]/60 flex items-center justify-between gap-3 text-[11.5px] text-[#7A5416]">
                <span>
                  检测到当前选中图为<strong>彩色/实拍图</strong>，已自动切换为<strong>轮廓提线模式</strong>防止暗部阴影发黑；如需更精细的工笔白描线条，建议先走 AI 提线稿再精修。
                </span>
                {onTriggerAiLineart && !reviewOnlyMode && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onTriggerAiLineart();
                    }}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-semibold cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    先 AI 提取白描线稿
                  </button>
                )}
              </div>
            )}
            <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
              <div className="inline-flex items-center gap-1 bg-white p-1 rounded-md border border-black/[0.07] text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('png')}
                  className={`px-3 py-1 rounded-lg font-medium cursor-pointer ${
                    viewMode === 'png' ? 'bg-[#2563EB] text-white' : 'text-[#4E5969] hover:bg-black/5'
                  }`}
                >
                  透明底位图预览（PS/Procreate）
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('svg')}
                  className={`px-3 py-1 rounded-lg font-medium cursor-pointer ${
                    viewMode === 'svg' ? 'bg-[#2563EB] text-white' : 'text-[#4E5969] hover:bg-black/5'
                  }`}
                >
                  矢量路径预览（Illustrator）
                </button>
              </div>

              <div className="inline-flex flex-wrap items-center gap-1 text-[11px] bg-white px-2 py-1 rounded-md border border-black/[0.07]">
                {originalRefUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowCompare((v) => !v);
                      setTouchTool('none');
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md cursor-pointer mr-1 ${
                      showCompare ? 'bg-[#2563EB] text-white font-medium' : 'text-[#4E5969] hover:bg-black/5'
                    }`}
                  >
                    <Columns2 className="w-3 h-3" />
                    对照原图
                  </button>
                )}
                {viewMode === 'png' && !showCompare && (
                  <>
                    <button
                      type="button"
                      onClick={() => setTouchTool((t) => (t === 'erase' ? 'none' : 'erase'))}
                      title="局部擦除多余噪点或背景线"
                      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md cursor-pointer ${
                        touchTool === 'erase' ? 'bg-[#B91C1C] text-white font-medium' : 'text-[#4E5969] hover:bg-black/5'
                      }`}
                    >
                      <Eraser className="w-3 h-3" />
                      擦除
                    </button>
                    <button
                      type="button"
                      onClick={() => setTouchTool((t) => (t === 'draw' ? 'none' : 'draw'))}
                      title="局部补画断线"
                      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md cursor-pointer ${
                        touchTool === 'draw' ? 'bg-[#2563EB] text-white font-medium' : 'text-[#4E5969] hover:bg-black/5'
                      }`}
                    >
                      <PenTool className="w-3 h-3" />
                      补线
                    </button>
                    {touchTool !== 'none' && (
                      <input
                        type="range"
                        min={0.6}
                        max={8}
                        step={0.2}
                        value={brushSizePct}
                        onChange={(e) => setBrushSizePct(Number(e.target.value))}
                        title={`笔刷粗细 ${brushSizePct.toFixed(1)}%`}
                        className="w-14 accent-[#2563EB]"
                      />
                    )}
                    {strokes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                        title="撤销上一笔"
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[#4E5969] hover:bg-black/5 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        撤笔
                      </button>
                    )}
                    <span className="w-px h-3.5 bg-black/10 mx-1" />
                  </>
                )}
                <span className="text-[#64748B] mr-1">底衬：</span>
                {(
                  [
                    { id: 'checker', label: '透明格' },
                    { id: 'white', label: '纯白' },
                    { id: 'paper', label: '宣纸' },
                  ] as const
                ).map((bg) => (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => setPreviewBg(bg.id)}
                    className={`px-2 py-0.5 rounded-md cursor-pointer ${
                      previewBg === bg.id
                        ? 'bg-[#1D2129] text-white font-medium'
                        : 'text-[#4E5969] hover:bg-black/5'
                    }`}
                  >
                    {bg.label}
                  </button>
                ))}
              </div>
            </div>

            <div
              style={bgStyle}
              className="flex-1 min-h-[340px] rounded-lg border border-black/10 shadow-inner flex items-center justify-center relative overflow-hidden p-4"
            >
              {processing && (
                <div className="absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/95 text-[#2563EB] text-[11px] font-medium shadow">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  实时去噪与矢量化中...
                </div>
              )}
              {errorText ? (
                <div className="text-xs text-[#B91C1C] bg-white px-4 py-3 rounded-md shadow">
                  {errorText}
                </div>
              ) : result ? (
                viewMode === 'png' ? (
                  <div className="relative inline-flex items-center justify-center max-w-full max-h-[520px] select-none">
                    {showCompare && originalRefUrl && (
                      <img
                        src={originalRefUrl}
                        alt="原图对照"
                        draggable={false}
                        className="max-w-full max-h-[520px] object-contain pointer-events-none"
                      />
                    )}
                    <canvas
                      ref={previewCanvasRef}
                      onPointerDown={(e) => {
                        if (touchTool === 'none' || showCompare || !previewCanvasRef.current) return;
                        e.currentTarget.setPointerCapture(e.pointerId);
                        const rect = previewCanvasRef.current.getBoundingClientRect();
                        const pt = {
                          x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
                          y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
                        };
                        drawingStrokeRef.current = { tool: touchTool, size: brushSizePct, pts: [pt] };
                        setStrokes((prev) => [...prev, drawingStrokeRef.current!]);
                      }}
                      onPointerMove={(e) => {
                        if (!drawingStrokeRef.current || !previewCanvasRef.current) return;
                        const rect = previewCanvasRef.current.getBoundingClientRect();
                        const pt = {
                          x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
                          y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
                        };
                        drawingStrokeRef.current.pts.push(pt);
                        setStrokes((prev) => [...prev.slice(0, -1), { ...drawingStrokeRef.current! }]);
                      }}
                      onPointerUp={() => {
                        drawingStrokeRef.current = null;
                      }}
                      style={
                        showCompare && originalRefUrl
                          ? { clipPath: `inset(0 0 0 ${compareSplit}%)` }
                          : undefined
                      }
                      className={`max-w-full max-h-[520px] object-contain ${
                        showCompare && originalRefUrl ? 'absolute inset-0 w-full h-full pointer-events-none bg-white/95' : ''
                      } ${touchTool !== 'none' && !showCompare ? 'cursor-crosshair' : ''}`}
                    />
                    {showCompare && originalRefUrl && (
                      <>
                        <div
                          style={{ left: `${compareSplit}%` }}
                          className="absolute inset-y-0 w-0.5 bg-[#2563EB] shadow pointer-events-none"
                        />
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={compareSplit}
                          onChange={(e) => setCompareSplit(Number(e.target.value))}
                          className="absolute inset-x-0 bottom-3 mx-auto w-56 accent-[#2563EB] cursor-ew-resize"
                        />
                      </>
                    )}
                  </div>
                ) : (
                  <div
                    className="w-full h-full max-h-[520px] flex items-center justify-center [&>svg]:max-w-full [&>svg]:max-h-[500px] [&>svg]:w-auto [&>svg]:h-auto"
                    dangerouslySetInnerHTML={{ __html: result.svgString }}
                  />
                )
              ) : null}
            </div>

            {result && (
              <div className="mt-2.5 flex items-center justify-between text-[11px] text-[#4E5969] px-1">
                <span>
                  闭合矢量路径 <strong className="text-[#1D2129]">{result.pathCount}</strong> 条 · 简化后锚点{' '}
                  <strong className="text-[#1D2129]">{result.anchorCount}</strong> 个
                </span>
                <span className="text-[#64748B]">
                  {result.anchorCount > 4500
                    ? '提示：锚点较多，建议调大「去噪点」或「矢量简化」再进 AI'
                    : '路径干净，适合直接导入 Illustrator 调工艺线宽'}
                </span>
              </div>
            )}
          </div>

          {/* Right Controls & Multi-Format Export */}
          <div className="p-5 border-l border-black/[0.07] bg-white overflow-y-auto flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#1D2129]">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#2563EB]" />
                线稿清洗与矢量化参数
              </div>

              {/* Quick Craft Presets */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setThreshold(188);
                    setSpeckleSize(5);
                    setStrokeWeight(0);
                    setSimplify(1.0);
                  }}
                  className="px-2.5 py-1.5 rounded-md border border-black/10 hover:border-[#2563EB] text-left cursor-pointer"
                >
                  <div className="text-[11px] font-semibold text-[#1D2129]">PS / Procreate 精修</div>
                  <div className="text-[10px] text-[#64748B]">保细节 · 柔和防锯齿</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setThreshold(175);
                    setSpeckleSize(10);
                    setStrokeWeight(1);
                    setSimplify(1.8);
                  }}
                  className="px-2.5 py-1.5 rounded-md border border-black/10 hover:border-[#2563EB] text-left cursor-pointer"
                >
                  <div className="text-[11px] font-semibold text-[#1D2129]">金属 / 烫金矢量制版</div>
                  <div className="text-[10px] text-[#64748B]">加粗防断线 · 极简锚点</div>
                </button>
              </div>

              {/* Extraction Mode Switch */}
              <div className="space-y-1">
                <div className="text-xs text-[#4E5969] font-medium">识别模式</div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'auto', label: '自动识别' },
                      { id: 'edge', label: '彩图轮廓提线' },
                      { id: 'ink', label: '白描线稿提纯' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setExtractMode(m.id)}
                      className={`py-1.5 rounded-lg text-[10.5px] font-medium border cursor-pointer ${
                        extractMode === m.id
                          ? 'bg-[#2563EB] text-white border-[#2563EB]'
                          : 'bg-[#F7F8FA] text-[#4E5969] border-black/10 hover:border-[#2563EB]/40'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Threshold */}
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#4E5969] font-medium">
                    {result?.effectiveMode === 'edge' ? '轮廓灵敏度（越高细节越多）' : '去灰底阈值（保留墨线）'}
                  </span>
                  <span className="font-mono text-[#2563EB]">{threshold}</span>
                </div>
                <input
                  type="range"
                  min={85}
                  max={235}
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value))}
                  className="w-full accent-[#2563EB] cursor-pointer"
                />
              </div>

              {/* Speckle Removal */}
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#4E5969] font-medium">清除孤立噪点（像素）</span>
                  <span className="font-mono text-[#2563EB]">{speckleSize} px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={24}
                  value={speckleSize}
                  onChange={(e) => setSpeckleSize(Number(e.target.value))}
                  className="w-full accent-[#2563EB] cursor-pointer"
                />
              </div>

              {/* Stroke Weight */}
              <div className="space-y-1.5">
                <div className="text-xs text-[#4E5969] font-medium">线条粗细调节</div>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { v: -1, label: '变细' },
                      { v: 0, label: '原粗' },
                      { v: 1, label: '加粗' },
                      { v: 2, label: '工艺粗' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.v}
                      type="button"
                      onClick={() => setStrokeWeight(item.v)}
                      className={`py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                        strokeWeight === item.v
                          ? 'bg-[#2563EB] text-white border-[#2563EB]'
                          : 'bg-[#F7F8FA] text-[#4E5969] border-black/10 hover:border-[#2563EB]/40'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Simplify */}
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#4E5969] font-medium">SVG 路径平滑简化</span>
                  <span className="font-mono text-[#2563EB]">{simplify.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={3.0}
                  step={0.1}
                  value={simplify}
                  onChange={(e) => setSimplify(Number(e.target.value))}
                  className="w-full accent-[#2563EB] cursor-pointer"
                />
              </div>

              {/* Ink Color */}
              <div className="flex items-center justify-between">
                <span className="text-xs text-[#4E5969] font-medium">线稿墨色</span>
                <div className="flex items-center gap-1.5">
                  {[
                    { hex: '#141414', label: '纯黑墨' },
                    { hex: '#2563EB', label: '松烟青' },
                    { hex: '#8A5A2B', label: '古金线' },
                    { hex: '#9E2A22', label: '朱砂稿' },
                  ].map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      title={c.label}
                      onClick={() => setInkColor(c.hex)}
                      style={{ backgroundColor: c.hex }}
                      className={`w-5 h-5 rounded-full flex items-center justify-center cursor-pointer ring-2 ${
                        inkColor === c.hex ? 'ring-[#2563EB] ring-offset-1' : 'ring-transparent'
                      }`}
                    >
                      {inkColor === c.hex && <Check className="w-3 h-3 text-white" />}
                    </button>
                  ))}
                </div>
              </div>

              {/* Export Resolution & Edge Anti-Aliasing Controls */}
              <div className="space-y-1.5 pt-1 border-t border-black/[0.06]">
                <div className="text-xs text-[#4E5969] font-medium">导出分辨率（自动超清锐化）</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { val: 3072 as const, label: '3K 印刷级', sub: '3072px' },
                    { val: 2048 as const, label: '2K 高清', sub: '2048px' },
                    { val: 0 as const, label: '原图尺寸', sub: '不缩放' },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setExportResolution(opt.val)}
                      className={`py-1.5 px-1.5 rounded-md border text-center cursor-pointer transition-colors ${
                        exportResolution === opt.val
                          ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]'
                          : 'border-black/10 bg-white text-[#4E5969] hover:border-[#2563EB]/40'
                      }`}
                    >
                      <div className="text-[11px] font-semibold leading-tight">{opt.label}</div>
                      <div className="text-[9.5px] opacity-75 font-mono">{opt.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs text-[#4E5969] font-medium">透明底边缘模式</div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRenderMode('smooth')}
                    className={`py-1.5 px-2 rounded-md border text-left cursor-pointer ${
                      renderMode === 'smooth'
                        ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]'
                        : 'border-black/10 bg-white text-[#4E5969]'
                    }`}
                  >
                    <div className="text-[11px] font-semibold">柔滑抗锯齿（推荐）</div>
                    <div className="text-[9.5px] opacity-75">细密纹样无锯齿断线</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenderMode('binary')}
                    className={`py-1.5 px-2 rounded-md border text-left cursor-pointer ${
                      renderMode === 'binary'
                        ? 'border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]'
                        : 'border-black/10 bg-white text-[#4E5969]'
                    }`}
                  >
                    <div className="text-[11px] font-semibold">硬边纯黑白</div>
                    <div className="text-[9.5px] opacity-75">适合金属腐蚀/烫金版</div>
                  </button>
                </div>
              </div>

              {originalRefUrl && (
                <label className="flex items-center gap-2 text-xs text-[#4E5969] pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeRefLayer}
                    onChange={(e) => setIncludeRefLayer(e.target.checked)}
                    className="accent-[#2563EB]"
                  />
                  <span>导出 PSD 时附带隐藏的「文物原图参考层」</span>
                </label>
              )}
            </div>

            {/* Action Export Buttons */}
            <div className="space-y-2 pt-3 border-t border-black/[0.07]">
              <button
                type="button"
                disabled={!result || processing || exportingSvg}
                onClick={() => void handleDownloadVectorSvg()}
                className="w-full py-2.5 px-3 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
              >
                {exportingSvg ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileCode2 className="w-4 h-4" />}
                {exportingSvg ? '正在 2K 超采样提取矢量路径...' : '导出高清闭合矢量 .SVG（进 Illustrator 改路径/制版）'}
              </button>

              <button
                type="button"
                disabled={!result || processing || exportingPsd}
                onClick={() => void handleDownloadMultiplyPsd()}
                className="w-full py-2.5 px-3 rounded-md bg-[#1D2129] hover:bg-black text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
              >
                {exportingPsd ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
                导出分层正片叠底 .PSD（进 PS / Procreate 铺色）
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!result || processing}
                  onClick={() => void handleDownloadTransparentPng()}
                  className="py-2 px-2.5 rounded-md border border-black/15 hover:border-[#2563EB] text-[#1D2129] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  <Download className="w-3.5 h-3.5 text-[#2563EB]" />
                  透明底 PNG
                </button>
                <button
                  type="button"
                  disabled={!result || processing || reviewOnlyMode}
                  onClick={() => {
                    if (!result) return;
                    const finalUrl =
                      strokes.length > 0 && result.transparentCanvas
                        ? bakeStrokesOntoCanvas(result.transparentCanvas).toDataURL('image/png')
                        : result.transparentDataUrl;
                    onAddCleanLineartToCanvas(finalUrl, `${sourceTitle} · 精修透明线稿`);
                    onClose();
                  }}
                  className="py-2 px-2.5 rounded-md bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#2563EB] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  写回画布
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
