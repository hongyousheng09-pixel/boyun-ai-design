import { writePsd, type Layer, type Psd } from 'ag-psd';

export interface LineartProcessOptions {
  /** Luminance threshold (80..235): darker pixels become ink (or edge sensitivity in edge mode) */
  threshold: number;
  /** Minimum connected pixel count to keep (removes speckles & pinholes) */
  speckleSize: number;
  /** -1 = thin, 0 = original, 1 = bold, 2 = craft bold */
  strokeWeight: -1 | 0 | 1 | 2;
  /** Vector path simplification tolerance in px (0.5..3.0) */
  simplify: number;
  /** Hex color for exported ink */
  inkColor?: string;
  /** Max pixel dimension for processing */
  maxSize?: number;
  /** Allow high-quality supersampling up to maxSize (e.g., 2048/3072px) when source image is smaller */
  allowUpscale?: boolean;
  /** 'smooth' preserves 256-level anti-aliased alpha for silky PS/Procreate lines; 'binary' produces crisp 1-bit craft lines */
  renderMode?: 'smooth' | 'binary';
  /** Skip heavy vector contour tracing when only raster PNG/PSD is needed */
  skipSvg?: boolean;
  /** 'auto' auto-detects color photos and uses Sobel edge extraction instead of naive dark-fill thresholding */
  mode?: 'auto' | 'ink' | 'edge';
}

export interface LineartProcessResult {
  width: number;
  height: number;
  transparentDataUrl: string;
  transparentCanvas: HTMLCanvasElement;
  svgString: string;
  pathCount: number;
  anchorCount: number;
  /** True when the input image looks like a full-color / shaded photograph rather than B&W lineart */
  detectedPhoto: boolean;
  /** Actual extraction mode applied */
  effectiveMode: 'ink' | 'edge';
}

type Pt = { x: number; y: number };

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('无法加载线稿图像，请检查图片地址或重新上传'));
    img.src = src;
  });
}

function parseHexRgb(hex = '#141414'): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 20,
      parseInt(clean.slice(2, 4), 16) || 20,
      parseInt(clean.slice(4, 6), 16) || 20,
    ];
  }
  return [20, 20, 20];
}

function morphOp(src: Uint8Array, w: number, h: number, mode: 'dilate' | 'erode'): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(w * h);
  if (mode === 'dilate') {
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - 1);
      const y1 = Math.min(h - 1, y + 1);
      for (let x = 0; x < w; x++) {
        if (src[y * w + x]) {
          out[y * w + x] = 1;
          continue;
        }
        // 4-neighbor cross dilation preserves clean corners without bloating diagonally
        if (
          src[y0 * w + x] ||
          src[y1 * w + x] ||
          (x > 0 && src[y * w + x - 1]) ||
          (x + 1 < w && src[y * w + x + 1])
        ) {
          out[y * w + x] = 1;
        }
      }
    }
  } else {
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (
          src[idx] &&
          src[idx - 1] &&
          src[idx + 1] &&
          src[idx - w] &&
          src[idx + w]
        ) {
          out[idx] = 1;
        }
      }
    }
  }
  return out;
}

function removeSmallComponents(mask: Uint8Array, w: number, h: number, minArea: number, targetVal: 0 | 1) {
  if (minArea <= 1) return;
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  const members: number[] = [];

  for (let start = 0; start < w * h; start++) {
    if (visited[start] || mask[start] !== targetVal) continue;
    let qHead = 0;
    let qTail = 0;
    queue[qTail++] = start;
    visited[start] = 1;
    members.length = 0;
    let touchesBorder = false;

    while (qHead < qTail) {
      const cur = queue[qHead++];
      members.push(cur);
      const x = cur % w;
      const y = (cur - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touchesBorder = true;

      if (x > 0) {
        const n = cur - 1;
        if (!visited[n] && mask[n] === targetVal) {
          visited[n] = 1;
          queue[qTail++] = n;
        }
      }
      if (x + 1 < w) {
        const n = cur + 1;
        if (!visited[n] && mask[n] === targetVal) {
          visited[n] = 1;
          queue[qTail++] = n;
        }
      }
      if (y > 0) {
        const n = cur - w;
        if (!visited[n] && mask[n] === targetVal) {
          visited[n] = 1;
          queue[qTail++] = n;
        }
      }
      if (y + 1 < h) {
        const n = cur + w;
        if (!visited[n] && mask[n] === targetVal) {
          visited[n] = 1;
          queue[qTail++] = n;
        }
      }
    }

    // Never erase the outer background when filling tiny white pinholes
    if (targetVal === 0 && touchesBorder) continue;
    if (members.length < minArea) {
      const flip = targetVal === 1 ? 0 : 1;
      for (let i = 0; i < members.length; i++) {
        mask[members[i]] = flip;
      }
    }
  }
}

/**
 * Watertight directed pixel-boundary loop tracer.
 * Guarantees 100% closed polygons with consistent orientation for SVG evenodd fill.
 */
function extractClosedLoops(mask: Uint8Array, w: number, h: number): Pt[][] {
  const stride = w + 1;
  // Adjacency map: startVertexKey -> array of endVertexKeys
  const outEdges = new Map<number, number[]>();

  const addEdge = (x1: number, y1: number, x2: number, y2: number) => {
    const k1 = y1 * stride + x1;
    const k2 = y2 * stride + x2;
    const list = outEdges.get(k1);
    if (list) list.push(k2);
    else outEdges.set(k1, [k2]);
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      if (y === 0 || !mask[(y - 1) * w + x]) addEdge(x, y, x + 1, y);
      if (x + 1 === w || !mask[y * w + x + 1]) addEdge(x + 1, y, x + 1, y + 1);
      if (y + 1 === h || !mask[(y + 1) * w + x]) addEdge(x + 1, y + 1, x, y + 1);
      if (x === 0 || !mask[y * w + x - 1]) addEdge(x, y + 1, x, y);
    }
  }

  const loops: Pt[][] = [];
  const decode = (k: number): Pt => ({ x: k % stride, y: Math.floor(k / stride) });

  for (const [startKey, list] of outEdges.entries()) {
    while (list.length > 0) {
      const loop: Pt[] = [];
      let cur = startKey;
      let prevDx = 0;
      let prevDy = 0;
      let guard = 0;
      const maxSteps = w * h * 4 + 16;

      while (guard++ < maxSteps) {
        const nextList = outEdges.get(cur);
        if (!nextList || nextList.length === 0) break;

        let pickIdx = 0;
        if (nextList.length > 1 && (prevDx !== 0 || prevDy !== 0)) {
          // Prefer turning right at checkerboard saddles so outer/inner contours never cross
          const curPt = decode(cur);
          const rightDx = -prevDy;
          const rightDy = prevDx;
          const idx = nextList.findIndex((cand) => {
            const cp = decode(cand);
            return cp.x - curPt.x === rightDx && cp.y - curPt.y === rightDy;
          });
          if (idx >= 0) pickIdx = idx;
        }

        const next = nextList.splice(pickIdx, 1)[0];
        const pCur = decode(cur);
        const pNext = decode(next);
        loop.push(pCur);
        prevDx = pNext.x - pCur.x;
        prevDy = pNext.y - pCur.y;
        cur = next;
        if (cur === startKey) break;
      }

      if (loop.length >= 4) {
        loops.push(loop);
      }
    }
  }

  return loops;
}

function collapseCollinear(pts: Pt[]): Pt[] {
  const n = pts.length;
  if (n <= 3) return pts;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const cur = pts[i];
    const next = pts[(i + 1) % n];
    const cross = (cur.x - prev.x) * (next.y - cur.y) - (cur.y - prev.y) * (next.x - cur.x);
    if (Math.abs(cross) > 1e-6) {
      out.push(cur);
    }
  }
  return out.length >= 3 ? out : pts;
}

function chaikinClosed(pts: Pt[]): Pt[] {
  const n = pts.length;
  if (n < 3) return pts;
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    out.push(
      { x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y },
      { x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y }
    );
  }
  return out;
}

function pointLineDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function rdpOpen(pts: Pt[], eps: number): Pt[] {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let maxIdx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = pointLineDist(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }
  if (maxDist > eps) {
    const left = rdpOpen(pts.slice(0, maxIdx + 1), eps);
    const right = rdpOpen(pts.slice(maxIdx), eps);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

function simplifyClosedPolygon(pts: Pt[], eps: number): Pt[] {
  const n = pts.length;
  if (n <= 4) return pts;
  // Split at the two farthest vertices to avoid arbitrary seam kinks
  let maxD = -1;
  let splitIdx = 1;
  for (let i = 1; i < n; i++) {
    const d = (pts[i].x - pts[0].x) ** 2 + (pts[i].y - pts[0].y) ** 2;
    if (d > maxD) {
      maxD = d;
      splitIdx = i;
    }
  }
  const half1 = rdpOpen(pts.slice(0, splitIdx + 1), eps);
  const half2 = rdpOpen([...pts.slice(splitIdx), pts[0]], eps);
  const merged = [...half1.slice(0, -1), ...half2.slice(0, -1)];
  return merged.length >= 3 ? merged : pts.slice(0, 3);
}

function fmt(n: number): string {
  return Number(n.toFixed(2)).toString();
}

function polygonToSmoothSvgSubpath(pts: Pt[]): string {
  const n = pts.length;
  if (n < 3) return '';
  const last = pts[n - 1];
  const first = pts[0];
  const mx0 = (last.x + first.x) / 2;
  const my0 = (last.y + first.y) / 2;
  const parts: string[] = [`M${fmt(mx0)} ${fmt(my0)}`];
  for (let i = 0; i < n; i++) {
    const cur = pts[i];
    const nxt = pts[(i + 1) % n];
    const mx = (cur.x + nxt.x) / 2;
    const my = (cur.y + nxt.y) / 2;
    parts.push(`Q${fmt(cur.x)} ${fmt(cur.y)} ${fmt(mx)} ${fmt(my)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

export async function processLineartForExport(
  imageSrc: string,
  options: LineartProcessOptions
): Promise<LineartProcessResult> {
  const img = await loadImageElement(imageSrc);
  const maxDim = options.maxSize || 1024;
  const nw = img.naturalWidth || 1024;
  const nh = img.naturalHeight || 1024;
  const longest = Math.max(nw, nh);
  const scale = options.allowUpscale ? maxDim / longest : Math.min(1, maxDim / longest);
  const w = Math.max(64, Math.round(nw * scale));
  const h = Math.max(64, Math.round(nh * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const wctx = work.getContext('2d', { willReadFrequently: true })!;
  wctx.imageSmoothingEnabled = true;
  wctx.imageSmoothingQuality = 'high';
  // Fill pure white first so any transparent pixels are treated as background
  wctx.fillStyle = '#FFFFFF';
  wctx.fillRect(0, 0, w, h);
  wctx.drawImage(img, 0, 0, w, h);
  const srcData = wctx.getImageData(0, 0, w, h).data;

  // Luminance buffer + auto-detect whether source is a shaded/color photo vs. clean B&W lineart
  const totalPx = w * h;
  const luma = new Float32Array(totalPx);
  let coloredCount = 0;
  let midtoneCount = 0;
  const sampleStep = Math.max(1, Math.floor(totalPx / 16000));
  let sampled = 0;

  for (let i = 0; i < totalPx; i++) {
    const p = i * 4;
    const r = srcData[p];
    const g = srcData[p + 1];
    const b = srcData[p + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    luma[i] = lum;
    if (i % sampleStep === 0) {
      sampled++;
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      if (chroma > 22) coloredCount++;
      if (lum > 110 && lum < 232) midtoneCount++;
    }
  }

  // When upscaling B&W lineart, apply subtle 3x3 unsharp mask to restore crisp hairlines without ringing
  let procLuma = luma;
  if (scale > 1.08) {
    const sharp = new Float32Array(totalPx);
    sharp.set(luma);
    const amount = Math.min(0.85, (scale - 1) * 0.45);
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const i = row + x;
        const blur =
          (luma[i - w - 1] + 2 * luma[i - w] + luma[i - w + 1] +
            2 * luma[i - 1] + 4 * luma[i] + 2 * luma[i + 1] +
            luma[i + w - 1] + 2 * luma[i + w] + luma[i + w + 1]) / 16;
        const val = luma[i] + amount * (luma[i] - blur);
        sharp[i] = val < 0 ? 0 : val > 255 ? 255 : val;
      }
    }
    procLuma = sharp;
  }

  const detectedPhoto =
    sampled > 0 && (coloredCount / sampled > 0.08 || midtoneCount / sampled > 0.45);
  const effectiveMode: 'ink' | 'edge' =
    options.mode === 'ink'
      ? 'ink'
      : options.mode === 'edge' || detectedPhoto
        ? 'edge'
        : 'ink';

  let mask: Uint8Array<ArrayBuffer> = new Uint8Array(totalPx);
  const thr = options.threshold;
  const renderMode = options.renderMode || 'smooth';

  if (effectiveMode === 'edge') {
    // 3x3 Gaussian blur to suppress sensor grain & soft shadows, then Sobel edge magnitude
    const blurred = new Float32Array(totalPx);
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const i = row + x;
        blurred[i] =
          (procLuma[i - w - 1] + 2 * procLuma[i - w] + procLuma[i - w + 1] +
            2 * procLuma[i - 1] + 4 * procLuma[i] + 2 * procLuma[i + 1] +
            procLuma[i + w - 1] + 2 * procLuma[i + w] + procLuma[i + w + 1]) / 16;
      }
    }
    // Map threshold slider (85..235) inversely to edge cutoff: higher slider = more delicate detail lines
    const edgeCut = Math.max(18, Math.round((255 - thr) * 0.72));
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const i = row + x;
        const gx =
          -blurred[i - w - 1] + blurred[i - w + 1] -
          2 * blurred[i - 1] + 2 * blurred[i + 1] -
          blurred[i + w - 1] + blurred[i + w + 1];
        const gy =
          -blurred[i - w - 1] - 2 * blurred[i - w] - blurred[i - w + 1] +
          blurred[i + w - 1] + 2 * blurred[i + w] + blurred[i + w + 1];
        const mag = Math.hypot(gx, gy) * 0.25;
        mask[i] = mag >= edgeCut ? 1 : 0;
      }
    }
  } else {
    for (let i = 0; i < totalPx; i++) {
      mask[i] = procLuma[i] < thr ? 1 : 0;
    }
  }

  // Remove isolated dust speckles & tiny white pinholes
  if (options.speckleSize > 1 && (renderMode === 'binary' || !options.skipSvg)) {
    const scaledSpeckle = Math.max(2, Math.round(options.speckleSize * Math.max(1, scale * scale * 0.5)));
    removeSmallComponents(mask, w, h, scaledSpeckle, 1);
    removeSmallComponents(mask, w, h, Math.max(2, Math.floor(scaledSpeckle * 0.45)), 0);
  }

  // Morphological stroke weight adjustment
  if (options.strokeWeight === -1) {
    mask = morphOp(mask, w, h, 'erode');
  } else if (options.strokeWeight === 1) {
    mask = morphOp(mask, w, h, 'dilate');
  } else if (options.strokeWeight === 2) {
    mask = morphOp(morphOp(mask, w, h, 'dilate'), w, h, 'dilate');
  }

  // Render crisp transparent-background PNG canvas
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const octx = outCanvas.getContext('2d')!;
  const outImg = octx.createImageData(w, h);
  const od = outImg.data;
  const [inkR, inkG, inkB] = parseHexRgb(options.inkColor || '#141414');

  if (renderMode === 'smooth' && effectiveMode === 'ink' && options.strokeWeight === 0) {
    // True 256-level smooth luminance-to-alpha transparency (zero stair-stepping on dense jewelry filigree!)
    const whiteCut = Math.min(250, Math.max(140, thr + 34));
    const blackCut = Math.max(25, thr - 75);
    const span = Math.max(24, whiteCut - blackCut);
    for (let i = 0; i < totalPx; i++) {
      const p = i * 4;
      const lum = procLuma[i];
      if (lum >= whiteCut) {
        od[p + 3] = 0;
      } else {
        const t = Math.max(0, Math.min(1, (whiteCut - lum) / span));
        // Gentle S-curve keeps crisp dense black cores while preserving feathery anti-aliased edges
        const curved = t * t * (3 - 2 * t);
        const alpha = Math.round(curved * 255);
        od[p] = inkR;
        od[p + 1] = inkG;
        od[p + 2] = inkB;
        od[p + 3] = alpha;
      }
    }
  } else {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const p = i * 4;
        if (mask[i]) {
          const darkStrength = Math.max(0, Math.min(1, (thr - procLuma[i]) / Math.max(28, thr * 0.35)));
          const isInterior =
            x > 0 && x + 1 < w && y > 0 && y + 1 < h &&
            mask[i - 1] && mask[i + 1] && mask[i - w] && mask[i + w];
          const alpha = isInterior ? 255 : Math.round(Math.max(185, 130 + darkStrength * 125));
          od[p] = inkR;
          od[p + 1] = inkG;
          od[p + 2] = inkB;
          od[p + 3] = alpha;
        } else {
          od[p + 3] = 0;
        }
      }
    }
  }
  octx.putImageData(outImg, 0, 0);

  let svgString = '';
  let pathCount = 0;
  let anchorCount = 0;
  if (!options.skipSvg) {
    // Trace clean closed vector contours -> Chaikin smooth -> Douglas-Peucker simplify -> Quadratic SVG
    const rawLoops = extractClosedLoops(mask, w, h);
    const subpaths: string[] = [];

    for (const loop of rawLoops) {
      const reduced = collapseCollinear(loop);
      if (reduced.length < 3) continue;
      const smoothed = chaikinClosed(reduced);
      const simplified = simplifyClosedPolygon(smoothed, Math.max(0.35, options.simplify));
      if (simplified.length < 3) continue;
      subpaths.push(polygonToSmoothSvgSubpath(simplified));
      anchorCount += simplified.length;
    }

    pathCount = subpaths.length;
    const inkHex = options.inkColor || '#141414';
    const combinedD = subpaths.join(' ');
    svgString = [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`,
      `  <!-- 博韵云创 · 精修闭合矢量线稿（可直接导入 Adobe Illustrator 编辑路径 / 金属腐蚀 / 烫金制版） -->`,
      `  <g id="Boyun_Vector_Lineart">`,
      combinedD
        ? `    <path d="${combinedD}" fill="${inkHex}" fill-rule="evenodd" />`
        : `    <!-- 未检测到线稿路径，请调高阈值 -->`,
      `  </g>`,
      `</svg>`,
    ].join('\n');
  }

  return {
    width: w,
    height: h,
    transparentDataUrl: options.skipSvg ? '' : outCanvas.toDataURL('image/png'),
    transparentCanvas: outCanvas,
    svgString,
    pathCount,
    anchorCount,
    detectedPhoto,
    effectiveMode,
  };
}

/**
 * Build a true 300 DPI multi-layer PSD tailored for Photoshop & Procreate hand-coloring:
 * - Bottom: 白色底衬层
 * - Optional: 原图参考层 (35% opacity)
 * - Middle: 铺色上色层 (empty transparent layer ready to paint)
 * - Top: 精修透明线稿（正片叠底 Multiply）
 */
export async function buildLineartMultiplyPsd(options: {
  lineartCanvas: HTMLCanvasElement;
  originalImageSrc?: string;
  includeOriginalRef: boolean;
  dpi?: number;
}): Promise<ArrayBuffer> {
  const w = options.lineartCanvas.width;
  const h = options.lineartCanvas.height;
  const dpi = options.dpi || 300;

  const whiteBg = document.createElement('canvas');
  whiteBg.width = w;
  whiteBg.height = h;
  const wbCtx = whiteBg.getContext('2d')!;
  wbCtx.fillStyle = '#FFFFFF';
  wbCtx.fillRect(0, 0, w, h);

  const emptyPaintLayer = document.createElement('canvas');
  emptyPaintLayer.width = w;
  emptyPaintLayer.height = h;

  const children: Layer[] = [
    {
      name: '01_白色画布底衬',
      canvas: whiteBg,
      left: 0,
      top: 0,
      opacity: 1,
      blendMode: 'normal',
    },
  ];

  if (options.includeOriginalRef && options.originalImageSrc) {
    try {
      const refImg = await loadImageElement(options.originalImageSrc);
      const refCvs = document.createElement('canvas');
      refCvs.width = w;
      refCvs.height = h;
      const rctx = refCvs.getContext('2d')!;
      rctx.drawImage(refImg, 0, 0, w, h);
      children.push({
        name: '02_文物原图参考（可隐藏）',
        canvas: refCvs,
        left: 0,
        top: 0,
        opacity: 0.35,
        blendMode: 'normal',
        hidden: true,
      });
    } catch {
      // skip optional reference layer if unavailable
    }
  }

  children.push(
    {
      name: '03_平涂铺色层（在此上色）',
      canvas: emptyPaintLayer,
      left: 0,
      top: 0,
      opacity: 1,
      blendMode: 'normal',
    },
    {
      name: '04_精修透明线稿（正片叠底）',
      canvas: options.lineartCanvas,
      left: 0,
      top: 0,
      opacity: 1,
      blendMode: 'multiply',
    }
  );

  // Composite preview
  const composite = document.createElement('canvas');
  composite.width = w;
  composite.height = h;
  const cctx = composite.getContext('2d')!;
  cctx.fillStyle = '#FFFFFF';
  cctx.fillRect(0, 0, w, h);
  cctx.globalCompositeOperation = 'multiply';
  cctx.drawImage(options.lineartCanvas, 0, 0);

  const psd: Psd = {
    width: w,
    height: h,
    channels: 3,
    bitsPerChannel: 8,
    colorMode: 3,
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

  return writePsd(psd, { generateThumbnail: true });
}
