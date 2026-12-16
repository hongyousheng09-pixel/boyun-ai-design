import React, { useMemo, useState } from 'react';
import { X, Download, Layers, PenTool, CheckCircle2, Loader2, CheckSquare, Square } from 'lucide-react';
import { StudioSelect } from './StudioSelect';
import type { DesignTask } from '../types';
import { buildSingleImagePsdBuffer } from '../utils/psdExporter';
import { buildZipBlob, triggerBlobDownload } from '../utils/zipBuilder';

interface PsAiExportModalProps {
  mode: 'illustrator' | 'photoshop' | 'bundle';
  task?: DesignTask;
  projectTitle: string;
  previewImage: string;
  onClose: () => void;
  onConfirmExport: (message: string) => void;
}

interface SheetOption {
  id: string;
  filePrefix: string;
  title: string;
  subtitle: string;
  imageSrc: string;
  isLineart?: boolean;
}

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
  const availableSheets: SheetOption[] = useMemo(() => {
    const masterImg =
      previewImage ||
      task?.concepts?.find((c) => c.isMaster)?.image ||
      task?.concepts?.[0]?.image ||
      task?.artifactImage ||
      '';
    const list: SheetOption[] = [];
    if (masterImg) {
      list.push({
        id: 'master',
        filePrefix: '01_定稿主方案',
        title: '定稿主方案精修稿',
        subtitle: '纯白背景 + 高清主图层（独立 PSD）',
        imageSrc: masterImg,
      });
    }
    if (task?.lineartImage) {
      list.push({
        id: 'lineart',
        filePrefix: '02_透明抠底线稿',
        title: '透明抠底线稿',
        subtitle: '自动去白底透明黑线层（独立 PSD）',
        imageSrc: task.lineartImage,
        isLineart: true,
      });
    }
    if (task?.inpaintAfterImage) {
      list.push({
        id: 'inpaint',
        filePrefix: '03_局部重绘配色稿',
        title: '局部重绘配色稿',
        subtitle: '局部改釉/改材独立成品（独立 PSD）',
        imageSrc: task.inpaintAfterImage,
      });
    }
    if (task?.multiviewImage) {
      list.push({
        id: 'multiview',
        filePrefix: '04_同源四视角工程图',
        title: '同源四视角工程图',
        subtitle: '正/侧/背/拆解工程比例图（独立 PSD）',
        imageSrc: task.multiviewImage,
      });
    }
    if (task?.packagingImage) {
      list.push({
        id: 'packaging',
        filePrefix: '05_包装延伸效果图',
        title: '包装延伸效果图',
        subtitle: '礼盒包装与工艺陈列图（独立 PSD）',
        imageSrc: task.packagingImage,
      });
    }
    if (task?.artifactImage && task.artifactImage !== masterImg) {
      list.push({
        id: 'artifact',
        filePrefix: '06_文物原型考据图',
        title: '文物原型考据图',
        subtitle: '原始馆藏文物高清对照图（独立 PSD）',
        imageSrc: task.artifactImage,
      });
    }
    return list;
  }, [task, previewImage]);

  const [selectedIds, setSelectedIds] = useState<string[]>(() => availableSheets.map((s) => s.id));
  const [focusedSheetId, setFocusedSheetId] = useState<string>(() => availableSheets[0]?.id || 'master');
  const [includeAnnotation, setIncludeAnnotation] = useState(true);
  const [resId, setResId] = useState<'1.5k' | '2k' | '3k'>('2k');
  const [colorMode, setColorMode] = useState<'RGB' | 'CMYK'>(mode === 'illustrator' ? 'CMYK' : 'RGB');
  const [exporting, setExporting] = useState(false);
  const [singleExportingId, setSingleExportingId] = useState<string | null>(null);

  const selectedRes = RESOLUTION_PRESETS.find((r) => r.id === resId) ?? RESOLUTION_PRESETS[1];
  const focusedSheet = availableSheets.find((s) => s.id === focusedSheetId) ?? availableSheets[0];

  const toggleSheet = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const safePrefix =
    (task?.code ? `${task.code}_` : '') + projectTitle.slice(0, 14).replace(/[\\/:*?"<>|]/g, '_');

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

  const handleDownloadOnePsd = async (sheet: SheetOption) => {
    setSingleExportingId(sheet.id);
    try {
      const res = await buildSingleImagePsdBuffer({
        imageSrc: sheet.imageSrc,
        layerTitle: sheet.title,
        projectTitle,
        task,
        sizePx: selectedRes.px,
        dpi: selectedRes.dpi,
        isLineart: sheet.isLineart,
        includeAnnotation,
      });
      const blob = new Blob([res.buffer], { type: 'image/vnd.adobe.photoshop' });
      triggerBlobDownload(blob, `${safePrefix}_${sheet.filePrefix}_${res.width}px.psd`);
      onConfirmExport(`已单独导出「${sheet.title}」独立分层 .PSD（共 ${res.layerCount} 个图层，画面无叠加）`);
    } catch (err) {
      onConfirmExport(err instanceof Error ? `导出失败：${err.message}` : '导出失败，请重试');
    } finally {
      setSingleExportingId(null);
    }
  };

  const handleDownload = async () => {
    setExporting(true);
    try {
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
  <title>${projectTitle} (${size}x${size} · ${selectedRes.dpi}DPI · ${colorMode})</title>
  ${artifactUrl ? `<g id="01_文物原型考据层" opacity="0.25"><image width="${size}" height="${size}" href="${artifactUrl}" /></g>` : ''}
  ${masterUrl ? `<g id="02_定稿主方案参考层"><image width="${size}" height="${size}" href="${masterUrl}" /></g>` : ''}
  ${lineartUrl ? `<g id="03_AI提取线稿矢量描摹层" style="mix-blend-mode:multiply"><image width="${size}" height="${size}" href="${lineartUrl}" /></g>` : ''}
  <g id="04_锁定色卡与印刷规范层">${swatchesSvg}
  </g>
  <g id="05_画板裁切与定位基准线" fill="none" stroke="#135B56" stroke-width="3" stroke-opacity="0.45">
    <rect x="48" y="48" width="${size - 96}" height="${size - 96}" stroke-dasharray="22 14" />
  </g>
</svg>`;
        const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
        triggerBlobDownload(blob, `${safePrefix}_${size}px_Ai多图层矢量画板.svg`);
        onConfirmExport(`已导出真实多图层 Illustrator 矢量画板 .SVG（含 5 组独立图层，${size}×${size}px）`);
      } else {
        const chosen = availableSheets.filter((s) => selectedIds.includes(s.id));
        if (chosen.length === 0) {
          onConfirmExport('请至少勾选 1 张需要导出的图纸');
          return;
        }
        if (chosen.length === 1) {
          const sheet = chosen[0];
          const res = await buildSingleImagePsdBuffer({
            imageSrc: sheet.imageSrc,
            layerTitle: sheet.title,
            projectTitle,
            task,
            sizePx: selectedRes.px,
            dpi: selectedRes.dpi,
            isLineart: sheet.isLineart,
            includeAnnotation,
          });
          const blob = new Blob([res.buffer], { type: 'image/vnd.adobe.photoshop' });
          triggerBlobDownload(blob, `${safePrefix}_${sheet.filePrefix}_${res.width}px.psd`);
          onConfirmExport(
            `已导出独立分层 .PSD「${sheet.title}」（${res.layerCount} 个独立图层 · ${res.width}×${res.height}px），打开互不叠加`
          );
        } else {
          const entries: { name: string; data: Uint8Array }[] = [];
          for (const sheet of chosen) {
            const res = await buildSingleImagePsdBuffer({
              imageSrc: sheet.imageSrc,
              layerTitle: sheet.title,
              projectTitle,
              task,
              sizePx: selectedRes.px,
              dpi: selectedRes.dpi,
              isLineart: sheet.isLineart,
              includeAnnotation,
            });
            entries.push({
              name: `${sheet.filePrefix}_${res.width}px.psd`,
              data: new Uint8Array(res.buffer),
            });
          }
          const zipBlob = buildZipBlob(entries);
          triggerBlobDownload(zipBlob, `${safePrefix}_独立PSD分层套包(${entries.length}份).zip`);
          onConfirmExport(
            `已按「一图一 PSD」导出 ${entries.length} 份独立分层 .PSD（已打包 .ZIP · ${selectedRes.px}px · 300 DPI），每份打开干净无叠加`
          );
        }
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
        className="bg-white rounded-2xl border border-black/[0.08] w-full max-w-2xl overflow-hidden shadow-2xl"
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
                  : '导出独立分层 Photoshop 源文件（一图一 PSD）'}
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
          {/* Left: Preview + Resolution Selector */}
          <div className="space-y-3.5">
            <div className="rounded-xl border border-black/[0.07] overflow-hidden bg-checkerboard aspect-square flex items-center justify-center relative">
              <img
                src={focusedSheet?.imageSrc || previewImage}
                alt="导出预览"
                className="w-full h-full object-contain p-3"
              />
              <span className="absolute bottom-2.5 right-2.5 text-[10px] font-mono font-medium px-2 py-0.5 rounded-md bg-black/75 text-white">
                {mode === 'illustrator' ? '.SVG 多图层' : `${focusedSheet?.title || '独立 PSD'} · ${selectedRes.px}px`}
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
                <label className="block text-[11px] font-medium text-[#5C5954] mb-1.5">色彩规范标签</label>
                <StudioSelect
                  value={colorMode}
                  onChange={(v) => setColorMode(v as 'RGB' | 'CMYK')}
                  size="sm"
                  options={[
                    { value: 'RGB', label: 'sRGB', sublabel: 'Photoshop 屏幕精修与光影调整' },
                    { value: 'CMYK', label: 'CMYK', sublabel: '礼盒印刷 / 专色打样参考' },
                  ]}
                />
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
                      <CheckCircle2 className="w-3.5 h-3.5" /> 5 组可独立开关
                    </span>
                  </div>
                  <ul className="pt-2 border-t border-black/[0.06] space-y-1 text-[11px] text-[#525866]">
                    <li>· 01_文物原型考据层（25% 透明底图）</li>
                    <li>· 02_定稿主方案参考层</li>
                    <li>· 03_AI提取线稿矢量描摹层（正片叠底）</li>
                    <li>· 04_锁定色卡与印刷规范层（原生矢量色块）</li>
                    <li>· 05_画板裁切与定位基准线（矢量虚线）</li>
                  </ul>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-[#111318] flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#0F5F5B]" /> 每张图各自独立生成 PSD
                  </div>
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#E9F3F1] text-[#135B56]">
                    不叠加 · 独立分层
                  </span>
                </div>
                <p className="text-[11px] text-[#7A756D]">
                  不同构图的图纸不再堆叠在同一画布中，勾选的每张图都会生成独立的 `.psd`（含背景层 + 独立主体/透明线稿层），也可点击右侧单独下载单份：
                </p>
                <div className="space-y-1.5 max-h-[250px] overflow-y-auto pr-0.5">
                  {availableSheets.map((sheet) => {
                    const checked = selectedIds.includes(sheet.id);
                    const isFocused = focusedSheet?.id === sheet.id;
                    return (
                      <div
                        key={sheet.id}
                        onMouseEnter={() => setFocusedSheetId(sheet.id)}
                        className={`px-2.5 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 transition-all ${
                          checked
                            ? isFocused
                              ? 'bg-[#EBF5F4]/55 border-[#0F5F5B]/40 text-[#111318]'
                              : 'bg-[#F7F8FA] border-black/[0.08] text-[#111318]'
                            : 'bg-white border-dashed border-black/[0.08] text-[#868C98] opacity-60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleSheet(sheet.id)}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          {checked ? (
                            <CheckSquare className="w-3.5 h-3.5 text-[#0F5F5B] shrink-0" />
                          ) : (
                            <Square className="w-3.5 h-3.5 text-[#9CA3AF] shrink-0" />
                          )}
                          <img
                            src={sheet.imageSrc}
                            alt={sheet.title}
                            className="w-7 h-7 rounded-md object-cover border border-black/[0.08] shrink-0 bg-white"
                          />
                          <div className="min-w-0">
                            <div className="truncate font-medium text-[11.5px]">{sheet.title}</div>
                            <div className="truncate text-[10px] text-[#868C98]">{sheet.subtitle}</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          disabled={singleExportingId === sheet.id || exporting}
                          onClick={() => handleDownloadOnePsd(sheet)}
                          title="仅下载这一张的独立 PSD"
                          className="px-2 py-1 rounded-lg border border-black/[0.09] bg-white hover:border-[#0F5F5B] hover:text-[#0F5F5B] text-[10px] font-medium text-[#525866] shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          {singleExportingId === sheet.id ? '生成中' : '单下 PSD'}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <label className="flex items-center gap-2 text-[11px] text-[#5C5954] pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeAnnotation}
                    onChange={(e) => setIncludeAnnotation(e.target.checked)}
                    className="accent-[#0F5F5B] rounded"
                  />
                  每份 PSD 附带色卡与工艺尺寸标注层（默认隐藏，PS 内按需点开）
                </label>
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
                disabled={exporting || (mode !== 'illustrator' && selectedIds.length === 0)}
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F5F5B] hover:bg-[#0B4A47] text-white text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                {exporting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                {exporting
                  ? '正在编码独立分层文件...'
                  : mode === 'illustrator'
                    ? '导出多图层 .SVG'
                    : selectedIds.length <= 1
                      ? '导出独立 .PSD'
                      : `打包导出 ${selectedIds.length} 份独立 .PSD`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
