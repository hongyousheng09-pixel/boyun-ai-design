import React, { useEffect, useRef, useState } from 'react';
import { X, Download, Layers, PenTool, CheckCircle2, Eye, EyeOff, Loader2 } from 'lucide-react';
import type { DesignTask } from '../types';
import { buildMultiLayerPsdBuffer, preparePsdLayers, composeLayers, layerKey, type PsdLayerSelection } from '../utils/psdExporter';

interface PsAiExportModalProps {
  mode: 'illustrator' | 'photoshop' | 'bundle';
  task?: DesignTask;
  projectTitle: string;
  previewImage: string;
  onClose: () => void;
  onConfirmExport: (message: string) => void;
}

const PSD_LAYER_ITEMS: {
  id: keyof PsdLayerSelection;
  name: string;
  tag: string;
  defaultNote: string;
}[] = [
  { id: 'annotation', name: '06_色卡与尺寸工艺标注层', tag: '透明顶层 · 可一键隐藏', defaultNote: '含标准色卡 Hex 与约束尺寸' },
  { id: 'lineart', name: '05_透明提取线稿（正片叠底）', tag: 'Multiply · 45%', defaultNote: '已自动去白底转透明黑线' },
  { id: 'inpaint', name: '04_局部重绘配色版（切换对比）', tag: '独立图层 · 默认隐藏', defaultNote: 'PS 图层栏点眼睛即可切配色' },
  { id: 'master', name: '03_定稿主方案（精修主图层）', tag: '正常 · 100%', defaultNote: '当前项目定稿高清主图' },
  { id: 'multiview', name: '02_多视角参考图', tag: '独立图层 · 默认隐藏', defaultNote: '正/侧/背/拆解工程比例参考' },
  { id: 'artifact', name: '01_文物原型考据底图（参考）', tag: '独立图层 · 默认隐藏', defaultNote: '原始馆藏文物对照底图' },
];

const RESOLUTION_PRESETS = [
  { id: '1.5k', label: '1.5K 快速修图', px: 1536, dpi: 300, desc: '1536 × 1536 px · 300 DPI' },
  { id: '2k', label: '2K 标准分层（推荐）', px: 2048, dpi: 300, desc: '2048 × 2048 px · 300 DPI' },
  { id: '3k', label: '3K 印刷打样级', px: 3072, dpi: 300, desc: '3072 × 3072 px · 300 DPI' },
] as const;

export const PsAiExportModal: React.FC<PsAiExportModalProps> = ({
  mode,
  task,
  projectTitle,
  previewImage,
  onClose,
  onConfirmExport,
}) => {
  const [selectedLayers, setSelectedLayers] = useState<PsdLayerSelection>({
    annotation: true,
    lineart: Boolean(task?.concepts.find((concept) => concept.image === previewImage)?.demoLayers),
    inpaint: false,
    master: true,
    multiview: false,
    artifact: false,
  });
  const [resId, setResId] = useState<'1.5k' | '2k' | '3k'>('2k');
  const [exporting, setExporting] = useState(false);

  const previewRef = useRef<HTMLCanvasElement>(null);
  const [stack, setStack] = useState<Awaited<ReturnType<typeof preparePsdLayers>>>([]);
  const [previewError, setPreviewError] = useState('');
  useEffect(() => {
    if (mode === 'illustrator') return;
    let active = true;
    setStack([]);
    setPreviewError('');
    preparePsdLayers({ task, projectTitle, previewImage, sizePx: 512 })
      .then((layers) => { if (active) setStack(layers); })
      .catch((error: Error) => { if (active) setPreviewError(error.message); });
    return () => { active = false; };
  }, [task, projectTitle, previewImage, mode]);
  useEffect(() => {
    const context = previewRef.current?.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, 512, 512);
    context.drawImage(composeLayers(stack, 512, selectedLayers), 0, 0);
  }, [stack, selectedLayers]);

  const selectedRes = RESOLUTION_PRESETS.find((r) => r.id === resId) ?? RESOLUTION_PRESETS[1];

  const toggleLayer = (id: keyof PsdLayerSelection) => {
    setSelectedLayers((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const imageToDataUrl = (src: string, targetSize: number): Promise<string> =>
    new Promise((resolve) => {
      if (!src) return resolve('');
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve('');
        const sc = Math.min(targetSize / img.naturalWidth, targetSize / img.naturalHeight);
        const dw = img.naturalWidth * sc;
        const dh = img.naturalHeight * sc;
        ctx.drawImage(img, (targetSize - dw) / 2, (targetSize - dh) / 2, dw, dh);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => resolve('');
      img.src = src;
    });

  const handleDownload = async () => {
    setExporting(true);
    try {
      const safeName = (task?.code ? `${task.code}_` : '') + projectTitle.slice(0, 14).replace(/[\\/:*?"<>|]/g, '_');

      if (mode === 'illustrator') {
        const size = selectedRes.px;
        const [lineartUrl, masterUrl, artifactUrl] = await Promise.all([
          imageToDataUrl(task?.lineartImage || previewImage, size),
          imageToDataUrl(previewImage, size),
          imageToDataUrl(task?.artifactImage || '', size),
        ]);
        const swatchesSvg = (task?.consistency?.colorPalette || [])
          .map(
            (sw, i) => `
    <g id="Swatch_${i + 1}_${sw.name}">
      <rect x="${60 + i * 240}" y="${size - 120}" width="52" height="52" fill="${sw.hex}" stroke="#222" stroke-width="2" />
      <text x="${124 + i * 240}" y="${size - 96}" font-family="Microsoft YaHei, sans-serif" font-size="24" fill="#1A1816">${sw.name}</text>
      <text x="${124 + i * 240}" y="${size - 68}" font-family="monospace" font-size="20" fill="#6E6A63">${sw.hex}</text>
    </g>`
          )
          .join('');

        const svgContent = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <title>${projectTitle} (${size}x${size} · ${selectedRes.dpi}DPI · RGB)</title>
  ${artifactUrl ? `<g id="01_文物原型考据层" opacity="0.25"><image width="${size}" height="${size}" href="${artifactUrl}" /></g>` : ''}
  ${masterUrl ? `<g id="02_定稿主方案参考层"><image width="${size}" height="${size}" href="${masterUrl}" /></g>` : ''}
  ${lineartUrl ? `<g id="03_位图线稿参考层" style="mix-blend-mode:multiply"><image width="${size}" height="${size}" href="${lineartUrl}" /></g>` : ''}
  <g id="04_锁定色卡与印刷规范层">${swatchesSvg}
  </g>
  <g id="05_画板裁切与定位基准线" fill="none" stroke="#135B56" stroke-width="3" stroke-opacity="0.45">
    <rect x="48" y="48" width="${size - 96}" height="${size - 96}" stroke-dasharray="22 14" />
  </g>
</svg>`;
        const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeName}_${size}px_Ai多图层矢量画板.svg`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        onConfirmExport(`已导出真实多图层 Illustrator 矢量画板 .SVG（含位图参考及矢量标记，${size}×${size}px）`);
      } else {
        // REAL multi-layer Adobe Photoshop .PSD binary!
        const { buffer, layerCount, width, height } = await buildMultiLayerPsdBuffer({
          task,
          projectTitle,
          previewImage,
          sizePx: selectedRes.px,
          dpi: selectedRes.dpi,
          layers: selectedLayers,
        });
        const blob = new Blob([buffer], { type: 'image/vnd.adobe.photoshop' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${safeName}_${width}px_真分层精修稿.psd`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        onConfirmExport(
          `已导出真实多图层 .PSD 文件（共 ${layerCount} 个独立图层 · ${width}×${height}px · ${selectedRes.dpi} DPI），可直接拖入 Photoshop 分层编辑`
        );
      }
      onClose();
    } catch (err) {
      onConfirmExport(err instanceof Error ? `导出失败：${err.message}` : '导出失败，请重试');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[3px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-black/[0.08] w-full max-w-3xl max-h-[92vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-black/[0.06] flex items-center justify-between">
          <div className="flex items-center gap-3">
            {mode === 'illustrator' ? (
              <span className="w-8 h-8 rounded-xl bg-[#330000] text-[#FF9A00] font-bold text-xs flex items-center justify-center">
                Ai
              </span>
            ) : (
              <span className="w-8 h-8 rounded-xl bg-[#001E36] text-[#31A8FF] font-bold text-xs flex items-center justify-center">
                Ps
              </span>
            )}
            <div>
              <h3 className="text-sm font-semibold text-[#111318]">
                {mode === 'illustrator'
                  ? '导出多图层矢量画板至 Adobe Illustrator (.SVG)'
                  : '导出真实多图层 Photoshop 源文件 (.PSD)'}
              </h3>
              <p className="text-[11px] text-[#868C98]">{projectTitle}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#F5F6F8] text-[#868C98] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Preview + Resolution Selector */}
          <div className="space-y-3.5">
            <div className="rounded-xl border border-black/[0.07] overflow-hidden bg-checkerboard aspect-square flex items-center justify-center relative">
              {mode === 'illustrator' ? <img src={previewImage} alt="画板参考图" className="w-full h-full object-contain" /> :
                <canvas ref={previewRef} width={512} height={512} aria-label="可见图层合成预览" className="w-full h-full" />}
              {previewError && <span role="alert" className="absolute bg-white p-2 text-xs">{previewError}</span>}
              <span className="absolute bottom-2.5 right-2.5 text-[10px] font-mono font-medium px-2 py-0.5 rounded-md bg-black/75 text-white">
                {mode === 'illustrator' ? '.SVG 多图层' : '.PSD 真分层'} · {selectedRes.px}px
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div>
                <label className="block text-[11px] font-medium text-[#525866] mb-1">
                  画布像素与印刷分辨率
                </label>
                <div className="space-y-1.5">
                  {RESOLUTION_PRESETS.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setResId(r.id)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left cursor-pointer transition-all ${
                        resId === r.id
                          ? 'border-[#0F5F5B] bg-[#EBF5F4]/60 text-[#0F5F5B]'
                          : 'border-black/[0.08] text-[#525866] hover:bg-[#F5F6F8]'
                      }`}
                    >
                      <span className="font-medium text-xs">{r.label}</span>
                      <span className="font-mono text-[10px] opacity-80">{r.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[11px] text-[#5C5954]">RGB 屏幕稿 · 印刷色彩请在专业软件中校样</p>
              </div>
            </div>
          </div>

          {/* Right Column */}
          <div className="flex flex-col justify-between space-y-4">
            {mode === 'illustrator' ? (
              <div className="space-y-3">
                <div className="text-xs font-semibold text-[#111318] flex items-center gap-1.5">
                  <PenTool className="w-3.5 h-3.5 text-[#0F5F5B]" /> Illustrator 原生多图层结构
                </div>
                <div className="space-y-2 text-xs bg-[#F7F8FA] p-4 rounded-xl">
                  <div className="flex items-center justify-between">
                    <span className="text-[#525866]">画板尺寸</span>
                    <span className="font-mono font-semibold text-[#111318]">
                      {selectedRes.px} × {selectedRes.px} px
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[#525866]">包含独立图层组</span>
                    <span className="text-[#0F5F5B] inline-flex items-center gap-1 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" /> 按已有素材分组
                    </span>
                  </div>
                  <ul className="pt-2 border-t border-black/[0.06] space-y-1 text-[11px] text-[#525866]">
                    <li>· 01_文物原型考据层（25% 透明底图）</li>
                    <li>· 02_定稿主方案参考层</li>
                    <li>· 03_位图线稿参考层（正片叠底）</li>
                    <li>· 04_锁定色卡与印刷规范层（原生矢量色块）</li>
                    <li>· 05_画板裁切与定位基准线（矢量虚线）</li>
                  </ul>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-[#111318] flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#0F5F5B]" /> 真实 PSD 图层写入清单
                  </div>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#E9F3F1] text-[#135B56]">
                    标准 8BPS 多图层
                  </span>
                </div>
                <p className="text-[11px] text-[#7A756D]">
                  眼睛切换预览和 PSD 的初始可见性。隐藏层随文件保留。照片按整图保存；本地制样的底板与纹样可分别编辑。
                </p>
                <div className="space-y-1.5">
                  {PSD_LAYER_ITEMS.filter((item) => stack.some((layer) => layerKey(layer) === item.id)).map((layer) => {
                    const active = selectedLayers[layer.id];
                    return (
                      <button
                        type="button"
                        key={layer.id}
                        aria-pressed={active}
                        onClick={() => toggleLayer(layer.id)}
                        className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between transition-all cursor-pointer ${
                          active
                            ? 'bg-[#F7F8FA] border-black/[0.08] text-[#111318]'
                            : 'bg-white border-dashed border-black/[0.08] text-[#868C98] opacity-55'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          {active ? (
                            <Eye className="w-3.5 h-3.5 text-[#0F5F5B] shrink-0" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-[#868C98] shrink-0" />
                          )}
                          <span className="truncate font-medium">{stack.find((entry) => layerKey(entry) === layer.id)?.name}</span>
                        </span>
                        <span className="text-[10px] text-[#868C98] shrink-0 ml-2">{active ? '可见' : '已隐藏'}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-black/[0.06]">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl border border-black/[0.08] text-xs text-[#525866] hover:bg-[#F5F6F8] cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                disabled={exporting || (mode !== 'illustrator' && !stack.length)}
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F5F5B] hover:bg-[#0B4A47] text-white text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                {exporting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                {exporting
                  ? '正在编码真实多图层文件...'
                  : mode === 'illustrator'
                    ? `导出多图层 .SVG`
                    : `导出真实多图层 .PSD`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
