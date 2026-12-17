import { writePsd, type Layer, type Psd } from 'ag-psd';
import type { DesignTask } from '../types';

export interface PsdLayerSelection {
  artifact: boolean;
  master: boolean;
  multiview: boolean;
  inpaint: boolean;
  lineart: boolean;
  annotation: boolean;
}

export interface PsdBuildOptions {
  task?: DesignTask;
  projectTitle: string;
  previewImage: string;
  sizePx?: number;
  dpi?: number;
  layers?: PsdLayerSelection;
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`无法加载图层图片：${src}`));
    img.src = src;
  });
}

async function renderImageToLayerCanvas(
  src: string,
  size: number,
  mode: 'contain' | 'cover' = 'contain',
  transparentWhiteBg = false
): Promise<HTMLCanvasElement | null> {
  if (!src) return null;
  try {
    const img = await loadImg(src);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const iw = img.naturalWidth || size;
    const ih = img.naturalHeight || size;
    const scale =
      mode === 'cover' ? Math.max(size / iw, size / ih) : Math.min(size / iw, size / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (size - dw) / 2;
    const dy = (size - dh) / 2;
    ctx.drawImage(img, dx, dy, dw, dh);

    if (transparentWhiteBg) {
      const imgData = ctx.getImageData(0, 0, size, size);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (lum > 235) {
          d[i + 3] = 0;
        } else {
          // Pure dark ink with smooth alpha edge
          const alpha = Math.min(255, Math.round((245 - lum) * 1.45));
          d[i] = 24;
          d[i + 1] = 28;
          d[i + 2] = 27;
          d[i + 3] = Math.round(alpha * d[i + 3] / 255);
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }

    return canvas;
  } catch {
    throw new Error('图层素材读取失败，请检查图片后重试');
  }
}

function renderAnnotationOverlayCanvas(
  size: number,
  projectTitle: string,
  task?: DesignTask
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const pad = Math.round(size * 0.035);
  const scale = size / 2048;

  // Crop / Safe-zone dashed frame
  ctx.save();
  ctx.strokeStyle = 'rgba(19, 91, 86, 0.45)';
  ctx.lineWidth = Math.max(2, Math.round(2.5 * scale));
  ctx.setLineDash([Math.round(18 * scale), Math.round(12 * scale)]);
  ctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);
  ctx.restore();

  // Top specification header strip
  const topBarH = Math.round(88 * scale);
  ctx.fillStyle = 'rgba(26, 24, 22, 0.84)';
  ctx.fillRect(pad, pad, size - pad * 2, topBarH);
  ctx.fillStyle = '#F7F5F0';
  ctx.font = `600 ${Math.round(28 * scale)}px "Microsoft YaHei", sans-serif`;
  const headerText = task
    ? `${task.code}  |  ${task.title}  ·  ${task.museum}`
    : `${projectTitle}  |  博韵云创 AI 设计平台`;
  ctx.fillText(headerText, pad + Math.round(26 * scale), pad + Math.round(54 * scale));

  // Bottom color palette swatches & constraints strip
  const botBarH = Math.round(140 * scale);
  const botY = size - pad - botBarH;
  ctx.fillStyle = 'rgba(252, 251, 248, 0.92)';
  ctx.fillRect(pad, botY, size - pad * 2, botBarH);
  ctx.strokeStyle = 'rgba(28, 25, 23, 0.14)';
  ctx.lineWidth = Math.max(1, Math.round(2 * scale));
  ctx.strokeRect(pad, botY, size - pad * 2, botBarH);

  const swatches = task?.consistency?.colorPalette?.length
    ? task.consistency.colorPalette
    : [
        { name: '主釉色', hex: '#7FA59B' },
        { name: '仿古金', hex: '#B89352' },
        { name: '宣纸白', hex: '#F3EFE6' },
      ];

  let sx = pad + Math.round(28 * scale);
  const swY = botY + Math.round(24 * scale);
  const swSize = Math.round(42 * scale);

  for (const sw of swatches.slice(0, 5)) {
    ctx.fillStyle = sw.hex;
    ctx.fillRect(sx, swY, swSize, swSize);
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.strokeRect(sx, swY, swSize, swSize);

    ctx.fillStyle = '#1A1816';
    ctx.font = `600 ${Math.round(22 * scale)}px "Microsoft YaHei", sans-serif`;
    ctx.fillText(sw.name, sx + swSize + Math.round(14 * scale), swY + Math.round(19 * scale));

    ctx.fillStyle = '#6E6A63';
    ctx.font = `400 ${Math.round(18 * scale)}px monospace`;
    ctx.fillText(sw.hex, sx + swSize + Math.round(14 * scale), swY + Math.round(41 * scale));

    sx += Math.round(280 * scale);
  }

  // Constraints line
  const constraintsText = task?.constraints
    ? `工艺与尺寸约束：${task.constraints}`
    : '分层说明：本 PSD 含透明线稿层、定稿主层、重绘配色层、三视图参考层与本标注层，可在 Photoshop 图层面板独立编辑。';
  ctx.fillStyle = '#4B4843';
  ctx.font = `400 ${Math.round(22 * scale)}px "Microsoft YaHei", sans-serif`;
  ctx.fillText(constraintsText.slice(0, 82), pad + Math.round(28 * scale), botY + Math.round(112 * scale));

  return canvas;
}

/**
 * Generates a 100% genuine multi-layer Adobe Photoshop .PSD binary buffer using ag-psd.
 * Opens directly in Adobe Photoshop with individually toggleable & editable named layers.
 */
export async function preparePsdLayers(options: PsdBuildOptions) {
  const size = options.sizePx || 2048;
  const task = options.task;
  const masterSrc =
    options.previewImage ||
    task?.concepts?.find((c) => c.isMaster)?.image ||
    task?.concepts?.[0]?.image ||
    task?.artifactImage ||
    '';

  const demo = task?.concepts.find((concept) => concept.image === masterSrc)?.demoLayers;
  const artifactSrc = task?.artifactImage || '';
  const multiviewSrc = task?.multiviewImage || '';
  const inpaintSrc = task?.inpaintAfterImage || '';
  const lineartSrc = task?.lineartImage || '';

  // Render all enabled layers in parallel
  const [artifactCvs, masterCvs, multiviewCvs, inpaintCvs, lineartCvs] = await Promise.all([
    artifactSrc ? renderImageToLayerCanvas(artifactSrc, size, 'contain', false) : Promise.resolve(null),
    masterSrc ? renderImageToLayerCanvas(demo?.base || masterSrc, size, 'contain', false) : Promise.resolve(null),
    multiviewSrc ? renderImageToLayerCanvas(multiviewSrc, size, 'contain', false) : Promise.resolve(null),
    inpaintSrc ? renderImageToLayerCanvas(inpaintSrc, size, 'contain', false) : Promise.resolve(null),
    (demo || lineartSrc) ? renderImageToLayerCanvas(demo?.motif || lineartSrc, size, 'contain', !demo) : Promise.resolve(null),
  ]);

  if (masterCvs && inpaintCvs && masterSrc.startsWith('/assets/studies/') &&
      masterSrc.endsWith('-main.webp') && inpaintSrc === masterSrc.replace('-main.webp', '-accent.webp')) {
    keepChangedPixels(masterCvs, inpaintCvs);
  }
  const annotationCvs = renderAnnotationOverlayCanvas(size, options.projectTitle, task);

  // Build bottom-to-top Photoshop Layer stack
  const children: Layer[] = [];

  if (artifactCvs) {
    children.push({
      name: '01_文物原型考据底图（参考）',
      canvas: artifactCvs,
      left: 0,
      top: 0,
      opacity: 1,
      blendMode: 'normal',
      hidden: true, // Hidden by default so designer toggles on when referencing
    });
  }

  if (multiviewCvs) {
    children.push({
      name: multiviewSrc.endsWith('-sketch.webp') ? '02_主方案构图草图' : '02_同源四视角与结构工程参考',
      canvas: multiviewCvs,
      left: 0,
      top: 0,
      opacity: 1,
      blendMode: 'normal',
      hidden: true,
    });
  }

  if (masterCvs) {
    children.push({
      name: demo ? '03_色卡底板' : '03_定稿主方案（精修主图层）',
      canvas: masterCvs,
      left: 0,
      top: 0,
      opacity: 1,
      blendMode: 'normal',
      hidden: false,
    });
  }

  if (inpaintCvs) {
    children.push({
      name: '04_局部重绘配色版（切换对比）',
      canvas: inpaintCvs,
      left: 0,
      top: 0,
      opacity: 1,
      blendMode: 'normal',
      hidden: true,
    });
  }

  if (lineartCvs) {
    children.push({
      name: demo ? '05_独立纹样' : '05_透明提取线稿（正片叠底）',
      canvas: lineartCvs,
      left: 0,
      top: 0,
      opacity: demo ? 1 : 0.45,
      blendMode: demo ? 'normal' : 'multiply',
      hidden: !demo,
    });
  }

  if (annotationCvs) {
    children.push({
      name: '06_色卡与尺寸工艺标注层',
      canvas: annotationCvs,
      left: 0,
      top: 0,
      opacity: 1,
      blendMode: 'normal',
      hidden: false,
    });
  }

  return children;
}

// Both images come from the same lossless source. Only changed pixels belong
// on the color layer, so hiding it reveals the original finish underneath.
function keepChangedPixels(base: HTMLCanvasElement, overlay: HTMLCanvasElement) {
  const { width, height } = base;
  const context = overlay.getContext('2d')!;
  const layer = context.getImageData(0, 0, width, height);
  const before = base.getContext('2d')!.getImageData(0, 0, width, height);
  const source = new Uint32Array(before.data.buffer);
  const result = new Uint32Array(layer.data.buffer);
  for (let i = 0; i < result.length; i++) {
    if (result[i] === source[i]) result[i] = 0;
  }
  context.putImageData(layer, 0, 0);
}

export async function colorStudyPsd(main: string, accent: string, layerName: string, useAccent: boolean) {
  const [source, adjusted] = await Promise.all([loadImg(main), loadImg(accent)]);
  const { naturalWidth: width, naturalHeight: height } = source;
  if (adjusted.naturalWidth !== width || adjusted.naturalHeight !== height) throw new Error('配色图尺寸不一致');
  function draw(image: HTMLImageElement) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')!.drawImage(image, 0, 0);
    return canvas;
  }
  const base = draw(source);
  const overlay = draw(adjusted);
  keepChangedPixels(base, overlay);
  const buffer = writePsd({
    width, height, canvas: useAccent ? draw(adjusted) : base,
    children: [
      { name: '产品原稿', canvas: base },
      { name: layerName, canvas: overlay, hidden: !useAccent },
    ],
  });
  return new Uint8Array(buffer);
}

const layerKeys: (keyof PsdLayerSelection)[] = ['artifact', 'multiview', 'master', 'inpaint', 'lineart', 'annotation'];

export function layerKey(layer: Layer) {
  return layerKeys[Number(layer.name?.slice(0, 2)) - 1];
}

export function composeLayers(children: Layer[], size: number, visibility?: PsdLayerSelection) {
  const composite = document.createElement('canvas');
  composite.width = composite.height = size;
  const cctx = composite.getContext('2d')!;
  for (const layer of children) {
    if ((visibility ? visibility[layerKey(layer)] : !layer.hidden) && layer.canvas) {
      cctx.save();
      cctx.globalAlpha = layer.opacity ?? 1;
      if (layer.blendMode === 'multiply') cctx.globalCompositeOperation = 'multiply';
      cctx.drawImage(layer.canvas, layer.left || 0, layer.top || 0);
      cctx.restore();
    }
  }

  return composite;
}

export async function buildMultiLayerPsdBuffer(options: PsdBuildOptions) {
  const size = options.sizePx || 2048;
  const dpi = options.dpi || 300;
  const children = await preparePsdLayers(options);
  for (const layer of children) {
    if (options.layers) layer.hidden = !options.layers[layerKey(layer)];
  }
  const composite = composeLayers(children, size);
  const psd: Psd = {
    width: size,
    height: size,
    channels: 3,
    bitsPerChannel: 8,
    colorMode: 3, // RGB
    canvas: composite,
    imageResources: {
      resolutionInfo: {
        horizontalResolution: dpi,
        horizontalResolutionUnit: 'PPI',
        widthUnit: 'Inches',
        verticalResolution: dpi,
        verticalResolutionUnit: 'PPI',
        heightUnit: 'Inches',
      },
    },
    children,
  };

  const buffer = writePsd(psd, { generateThumbnail: true });
  return {
    buffer,
    layerCount: children.length,
    width: size,
    height: size,
  };
}
